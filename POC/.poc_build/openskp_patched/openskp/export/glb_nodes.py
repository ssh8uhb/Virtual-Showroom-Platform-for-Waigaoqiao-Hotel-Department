"""节点化 GLB 导出器（自定义实现，保留 SketchUp 组件实例层级）。

与 openskp 自带的平铺导出（glb.py，把所有实例烘焙成世界坐标网格）不同：
  1. 每个“定义”的几何在**局部坐标**下三角化一次，按“颜色+双面+贴图”分组
     生成共享网格（一个定义实例化 N 次只存一份几何）；
  2. 递归遍历实例，生成节点树：实例节点 = 实例名 + 完整变换矩阵 + 子节点，
     叶节点引用定义网格；
  3. 同名实例追加全局序号（``取餐台1#1`` / ``Component233#12``），
     保证每个放置实例可独立选择；
  4. 跳过 hidden 实例，支持按定义名/图层排除（默认空）；
  5. 导出 ``.glb``（glTF 2.0 二进制）+ 实例清单 JSON（世界矩阵 / 包围盒）。

坐标约定：几何与实例矩阵保持 SketchUp 内部单位（英寸，Z-up），根节点矩阵
统一做“×25.4 转毫米 + (x,y,z)->(x,z,-y) 转 Y-up”，应用内再 ×0.001 即米制。
"""

from __future__ import annotations

import json
import os
import struct
import time
from typing import Any, Dict, List, Optional, Set, Tuple

from .. import _core
from .. import scene as _scene_mod

# openskp 的紧凑矩阵：3x3 行主序 (0-8) + 平移 (9-11) + 统一缩放 (12)
ROOT_MATRIX = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, -1.0, 0.0, 0.0, 0.0, 0.0, 25.4]  # Y-up + ×25.4
IDENTITY = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]


def to_gltf_matrix(m13: List[float]) -> List[float]:
    """13 元素紧凑矩阵 -> glTF 列主序 16 元素（把统一缩放折入 3x3）。"""
    s = m13[12] if len(m13) > 12 else 1.0
    return [
        m13[0] * s, m13[3] * s, m13[6] * s, 0.0,
        m13[1] * s, m13[4] * s, m13[7] * s, 0.0,
        m13[2] * s, m13[5] * s, m13[8] * s, 0.0,
        m13[9], m13[10], m13[11], 1.0,
    ]


def xform_point(p: Tuple[float, float, float], m13: List[float]) -> Tuple[float, float, float]:
    s = m13[12] if len(m13) > 12 else 1.0
    x, y, z = p
    return (
        s * (m13[0] * x + m13[1] * y + m13[2] * z) + m13[9],
        s * (m13[3] * x + m13[4] * y + m13[5] * z) + m13[10],
        s * (m13[6] * x + m13[7] * y + m13[8] * z) + m13[11],
    )


class GlbBuilder:
    def __init__(self) -> None:
        self.nodes: List[Dict[str, Any]] = []
        self.meshes: List[Dict[str, Any]] = []
        self.materials: List[Dict[str, Any]] = []
        self.images: List[Dict[str, Any]] = []
        self.textures: List[Dict[str, Any]] = []
        self.buffer_views: List[Dict[str, Any]] = []
        self.accessors: List[Dict[str, Any]] = []
        self.bin = bytearray()
        self._mat_key_to_idx: Dict[Tuple[Any, ...], int] = {}
        self._def_mesh_to_gltf: Dict[Tuple[Any, int], int] = {}

    def _add_bin(self, data: bytes, target: int) -> int:
        while len(self.bin) % 4:
            self.bin.append(0)
        offset = len(self.bin)
        self.bin.extend(data)
        self.buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target})
        return offset

    def _add_accessor(self, offset: int, count: int, comp_type: int, acc_type: str,
                      minv: Optional[List[float]] = None, maxv: Optional[List[float]] = None) -> int:
        bv = len(self.buffer_views) - 1
        acc: Dict[str, Any] = {"bufferView": bv, "componentType": comp_type, "count": count, "type": acc_type}
        if minv is not None:
            acc["min"] = minv
        if maxv is not None:
            acc["max"] = maxv
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def add_float_accessor(self, values: List[float], acc_type: str,
                           minv: Optional[List[float]] = None, maxv: Optional[List[float]] = None) -> int:
        if not values:
            raise ValueError("empty float accessor")
        off = self._add_bin(struct.pack(f"<{len(values)}f", *values), 34962)
        comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc_type]
        return self._add_accessor(off, len(values) // comps, 5126, acc_type, minv, maxv)

    def add_index_accessor(self, values: List[int]) -> int:
        off = self._add_bin(struct.pack(f"<{len(values)}I", *values), 34963)
        return self._add_accessor(off, len(values), 5125, "SCALAR")

    def add_image(self, data: bytes) -> int:
        mime = "image/png"
        if data[:3] == b"\xff\xd8\xff":
            mime = "image/jpeg"
        off = self._add_bin(data, 34963)
        bv = len(self.buffer_views) - 1
        self.images.append({"bufferView": bv, "mimeType": mime})
        self.textures.append({"sampler": 0, "source": len(self.images) - 1})
        return len(self.images) - 1

    def material_index(self, color: Tuple[int, int, int], double_sided: bool,
                       mat: Optional[Dict[str, Any]]) -> int:
        tex = mat.get("texture") if mat else None
        tex_key = mat.get("name") if (tex and tex.get("data")) else None
        key = (color, double_sided, tex_key)
        if key in self._mat_key_to_idx:
            return self._mat_key_to_idx[key]
        idx = len(self.materials)
        r, g, b = color
        mat_dict: Dict[str, Any] = {
            "name": (mat.get("name") or f"材质#{idx}") if mat else f"材质#{idx}",
            "pbrMetallicRoughness": {
                "baseColorFactor": [r / 255, g / 255, b / 255, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.9,
            }
        }
        if double_sided:
            mat_dict["doubleSided"] = True
        if tex and tex.get("data"):
            self.add_image(tex["data"])
            mat_dict["pbrMetallicRoughness"]["baseColorTexture"] = {"index": len(self.textures) - 1}
            mat_dict["pbrMetallicRoughness"]["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
            mat_dict["textureData"] = {"filename": tex.get("filename", "")}
        self.materials.append(mat_dict)
        self._mat_key_to_idx[key] = idx
        return idx

    def add_mesh(self, def_id: Any, mat_idx: int, positions: List[float], normals: List[float],
                 uvs: List[float], indices: List[int]) -> int:
        key = (def_id, mat_idx)
        if key in self._def_mesh_to_gltf:
            return self._def_mesh_to_gltf[key]
        n_verts = len(positions) // 3
        pos_min = [min(positions[i * 3 + k] for i in range(n_verts)) for k in range(3)]
        pos_max = [max(positions[i * 3 + k] for i in range(n_verts)) for k in range(3)]
        pos_acc = self.add_float_accessor(positions, "VEC3", pos_min, pos_max)
        nrm_acc = self.add_float_accessor(normals, "VEC3")
        uv_acc = self.add_float_accessor(uvs, "VEC2")
        idx_acc = self.add_index_accessor(indices)
        self.meshes.append({
            "primitives": [{
                "attributes": {"POSITION": pos_acc, "NORMAL": nrm_acc, "TEXCOORD_0": uv_acc},
                "indices": idx_acc,
                "material": mat_idx,
            }]
        })
        idx = len(self.meshes) - 1
        self._def_mesh_to_gltf[key] = idx
        return idx

    def add_node(self, name: str, matrix: Optional[List[float]] = None,
                 mesh: Optional[int] = None, children: Optional[List[int]] = None) -> int:
        node: Dict[str, Any] = {"name": name}
        if matrix is not None and matrix != IDENTITY:
            node["matrix"] = to_gltf_matrix(matrix)
        if mesh is not None:
            node["mesh"] = mesh
        if children:
            node["children"] = children
        self.nodes.append(node)
        return len(self.nodes) - 1

    def to_glb(self, path: str) -> None:
        while len(self.bin) % 4:
            self.bin.append(0)
        gltf = {
            "asset": {"version": "2.0", "generator": "openskp-patched/glb_nodes"},
            "scene": 0,
            "scenes": [{"nodes": [0]}],
            "nodes": self.nodes,
            "meshes": self.meshes,
            "materials": self.materials,
            "textures": self.textures,
            "images": self.images,
            "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
            "bufferViews": self.buffer_views,
            "accessors": self.accessors,
            "buffers": [{"byteLength": len(self.bin)}],
        }
        json_chunk = json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        while len(json_chunk) % 4:
            json_chunk += b" "
        with open(path, "wb") as f:
            f.write(b"glTF")
            f.write(struct.pack("<II", 2, 12 + 8 + len(json_chunk) + 8 + len(self.bin)))
            f.write(struct.pack("<II", len(json_chunk), 0x4E4F534A))
            f.write(json_chunk)
            f.write(struct.pack("<II", len(self.bin), 0x004E4942))
            f.write(bytes(self.bin))


def _add_face_side(
    groups: Dict[Tuple[Any, ...], Dict[str, Any]],
    builder: Any,
    triangles: List[List[int]],
    fn: Tuple[float, float, float],
    color: Tuple[int, int, int],
    double_sided: bool,
    reverse: bool,
    mat: Optional[Dict[str, Any]],
    uv_transform: Optional[Tuple[float, ...]],
    xr: Tuple[float, float, float],
    yr: Tuple[float, float, float],
) -> None:
    tex = mat.get("texture") if mat else None
    tex_key = mat.get("name") if (tex and tex.get("data")) else None
    key = (color, double_sided, tex_key)
    group = groups.get(key)
    if group is None:
        group = {
            "color": color,
            "double_sided": double_sided,
            "mat": mat,
            "verts": [],
            "uvs": [],
            "normals": [],
            "faces": [],
            "vmap": {},
        }
        groups[key] = group
    tile_w = tex.get("x_scale") if tex else None
    tile_h = tex.get("y_scale") if tex else None
    tile_w = tile_w if tile_w and tile_w > 1e-9 else 1.0
    tile_h = tile_h if tile_h and tile_h > 1e-9 else 1.0
    side_normal = (-fn[0], -fn[1], -fn[2]) if reverse else fn
    nl = (side_normal[0] ** 2 + side_normal[1] ** 2 + side_normal[2] ** 2) ** 0.5
    side_normal = (side_normal[0] / nl, side_normal[1] / nl, side_normal[2] / nl) if nl > 1e-9 else (0.0, 0.0, 1.0)
    face_map: Dict[int, int] = {}
    for tri in triangles:
        tri_ids = list(tri)
        if reverse:
            tri_ids[1], tri_ids[2] = tri_ids[2], tri_ids[1]
        face_idx: List[int] = []
        for v_id in tri_ids:
            if v_id not in builder.vertices:
                continue
            idx = face_map.get(v_id)
            if idx is None:
                p = builder.vertices[v_id]
                u, v = _scene_mod._compute_face_uv(p, xr, yr, uv_transform, tile_w, tile_h)
                vkey = (v_id, round(u, 9), round(v, 9))
                idx = group["vmap"].get(vkey)
                if idx is None:
                    group["verts"].append(p)
                    group["uvs"].append((u, v))
                    group["normals"].append(side_normal)
                    idx = len(group["verts"]) - 1
                    group["vmap"][vkey] = idx
            face_idx.append(idx)
        if len(face_idx) == 3:
            group["faces"].append(face_idx)


def _build_def_meshes(parsed: Dict[str, Any], builder: Any,
                      fallback_layer: str, glb: GlbBuilder) -> List[int]:
    """某定义局部坐标下的共享网格，返回 gltf mesh 索引列表（可按材料分组多个）。"""
    materials = parsed["materials"]
    materials_by_folder = parsed.get("materials_by_folder", {})
    material_id_to_name = parsed.get("material_id_to_name", {})
    fallback = parsed["layer_colors"].get(fallback_layer, (136, 136, 136))
    groups: Dict[Tuple[Any, ...], Dict[str, Any]] = {}
    for f_id, f_data in builder.faces.items():
        front_mat = _scene_mod._resolve_material(f_data.get("material_id"), material_id_to_name,
                                                 materials, materials_by_folder)
        back_mat = _scene_mod._resolve_material(f_data.get("back_material_id"), material_id_to_name,
                                                materials, materials_by_folder)
        front_color = _scene_mod._resolve_color(front_mat) or fallback
        back_color = _scene_mod._resolve_color(back_mat) or fallback
        loops = []
        for loop in f_data["loops"]:
            lv = _scene_mod._reconstruct_loop_vertices(loop, builder.edges)
            if lv:
                loops.append(lv)
        if not loops:
            continue
        try:
            triangles = _core.triangulate_face_3d(builder.vertices, loops, f_data["normal"])
        except Exception:
            continue
        fn = f_data["normal"]
        xr, yr = _scene_mod._face_uv_basis(fn)
        if front_color == back_color:
            _add_face_side(groups, builder, triangles, fn, front_color, True, False, front_mat,
                           f_data.get("uv_transform"), xr, yr)
        else:
            _add_face_side(groups, builder, triangles, fn, front_color, False, False, front_mat,
                           f_data.get("uv_transform"), xr, yr)
            _add_face_side(groups, builder, triangles, fn, back_color, False, True, back_mat,
                           f_data.get("uv_transform_back"), xr, yr)
    mesh_indices: List[Tuple[int, int]] = []
    for (color, double_sided, _tk), group in groups.items():
        if not group["faces"]:
            continue
        positions: List[float] = []
        normals: List[float] = []
        uvs: List[float] = []
        for i, v in enumerate(group["verts"]):
            positions.extend([v[0], v[1], v[2]])
            normals.extend(group["normals"][i])
            uvs.extend(group["uvs"][i])
        indices: List[int] = []
        for tri in group["faces"]:
            indices.extend(tri)
        mat_idx = glb.material_index(color, double_sided, group["mat"])
        mesh_idx = glb.add_mesh(id(builder), mat_idx, positions, normals, uvs, indices)
        mesh_indices.append((mesh_idx, mat_idx))
    return mesh_indices


def export(
    skp_file,
    output_path: str,
    *,
    skip_defs: Optional[List[str]] = None,
    skip_layers: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """导出节点化 GLB（要求 ``skp_file`` 已 parse）。返回统计信息。"""
    t0 = time.monotonic()
    parsed = skp_file._parsed
    defs_dict = parsed["defs_dict"]
    layer_id_to_name = parsed["layer_id_to_name"]
    skip_defs = set(skip_defs or [])
    skip_layers = set(skip_layers or [])

    glb = GlbBuilder()
    root_idx = glb.add_node("ROOT_MODEL", ROOT_MATRIX)
    manifest: List[Dict[str, Any]] = []
    name_counter: Dict[str, int] = {}
    stats = {"instances": 0, "skippedHidden": 0, "skippedDefs": 0}

    root_def_id = None
    for did, d in defs_dict.items():
        if str(did) == "ROOT" or d.get("name") in ("ROOT_MODEL", "ROOT"):
            root_def_id = did
            break
    if root_def_id is None:
        root_def_id = "ROOT"

    def local_bbox(builder: Any) -> Tuple[List[float], List[float]]:
        if not builder.vertices:
            return [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
        xs = [v[0] for v in builder.vertices.values()]
        ys = [v[1] for v in builder.vertices.values()]
        zs = [v[2] for v in builder.vertices.values()]
        return [min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)]

    def transform_bbox(lo: List[float], hi: List[float], m: List[float]) -> Tuple[List[float], List[float]]:
        pts = []
        for cx in (lo[0], hi[0]):
            for cy in (lo[1], hi[1]):
                for cz in (lo[2], hi[2]):
                    pts.append(xform_point((cx, cy, cz), m))
        return [min(p[k] for p in pts) for k in range(3)], [max(p[k] for p in pts) for k in range(3)]

    def make_instance_node(
        inst: Dict[str, Any],
        parent_matrix: List[float],
        parent_world: List[float],
        parent_layer: str,
        active: Set[Any],
    ) -> Optional[int]:
        if inst.get("hidden"):
            stats["skippedHidden"] += 1
            return None
        ref_idx = inst["ref_idx"]
        child_def = defs_dict.get(ref_idx)
        if child_def is None:
            return None
        dname = child_def.get("name", "") or ""
        if dname in skip_defs:
            stats["skippedDefs"] += 1
            return None
        layer = parent_layer
        lid = inst.get("layer_id")
        if lid is not None:
            layer = layer_id_to_name.get(lid, parent_layer)
        if layer in skip_layers:
            return None
        inst_matrix = inst.get("matrix") or IDENTITY
        # 节点矩阵 = 实例自身的【局部】矩阵：glTF 渲染时会按层级自动合成父级变换。
        # 若传入“父×子”的合成矩阵，嵌套实例会被父级变换重复叠加（双重应用），
        # 导致深层构件飞散到数百米外（实测总包围盒 945m，平铺导出仅 51m）。
        node_matrix = inst_matrix
        world_matrix = _core.multiply_matrices(parent_world, inst_matrix)
        raw_name = inst.get("name") or f"Component_{ref_idx}"
        name_counter[raw_name] = name_counter.get(raw_name, 0) + 1
        instance_id = f"{raw_name}#{name_counter[raw_name]}"

        child_nodes: List[int] = []
        def_meshes = _build_def_meshes(parsed, child_def["builder"], layer, glb)
        for mesh_idx, mat_idx in def_meshes:
            child_nodes.append(glb.add_node(f"__mat@@{mat_idx}@@{mesh_idx}", mesh=mesh_idx))

        if ref_idx not in active:
            active.add(ref_idx)
            for sub in child_def["builder"].instances:
                cn = make_instance_node(sub, node_matrix, world_matrix, layer, active)
                if cn is not None:
                    child_nodes.append(cn)
            active.discard(ref_idx)

        stats["instances"] += 1
        node_name = f"{raw_name}@@{instance_id}@@{dname}@@{layer}"
        node_idx = glb.add_node(node_name, node_matrix, children=child_nodes or None)
        lo, hi = local_bbox(child_def["builder"])
        wlo, whi = transform_bbox(lo, hi, world_matrix)
        manifest.append({
            "instanceId": instance_id,
            "name": raw_name,
            "definitionName": dname,
            "layer": layer,
            "matrix": [round(x, 4) for x in to_gltf_matrix(world_matrix)],
            "bboxMinMm": [round(x, 1) for x in wlo],
            "bboxMaxMm": [round(x, 1) for x in whi],
        })
        return node_idx

    root_children: List[int] = []
    root_def = defs_dict.get(root_def_id)
    if root_def is not None:
        for inst in root_def["builder"].instances:
            cn = make_instance_node(inst, IDENTITY, ROOT_MATRIX, "Layer0", {root_def_id})
            if cn is not None:
                root_children.append(cn)
    glb.nodes[root_idx]["children"] = root_children

    out_dir = os.path.dirname(os.path.abspath(output_path))
    os.makedirs(out_dir, exist_ok=True)
    glb.to_glb(output_path)
    stem = os.path.splitext(os.path.basename(output_path))[0]
    with open(os.path.join(out_dir, f"{stem}_manifest.json"), "w", encoding="utf-8") as f:
        json.dump({
            "instances": manifest,
            "stats": {
                **stats,
                "nodes": len(glb.nodes),
                "meshes": len(glb.meshes),
                "materials": len(glb.materials),
                "textures": len(glb.images),
                "seconds": round(time.monotonic() - t0, 1),
            },
        }, f, ensure_ascii=False, indent=2)
    return {
        **stats,
        "nodes": len(glb.nodes),
        "meshes": len(glb.meshes),
        "materials": len(glb.materials),
        "textures": len(glb.images),
        "bytes": os.path.getsize(output_path),
        "seconds": round(time.monotonic() - t0, 1),
    }
