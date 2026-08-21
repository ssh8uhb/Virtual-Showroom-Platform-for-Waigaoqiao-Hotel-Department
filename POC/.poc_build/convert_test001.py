# -*- coding: utf-8 -*-
"""Test_001.skp -> 带贴图 GLB + 效果图角度相机 转换脚本。

使用本地打补丁后的 openskp（POC/.poc_build/openskp_patched），
不修改 site-packages。GLB 输出为 openskp 的毫米/ Y-up 坐标，
相机同时输出 SU 原始(Z-up, mm) 与 Three.js(Y-up, m) 两套。
"""
from __future__ import annotations

import io
import json
import os
import struct
import sys
import time
import zipfile

BUILD_DIR = os.path.dirname(os.path.abspath(__file__))      # POC/.poc_build
POC_DIR = os.path.dirname(BUILD_DIR)                        # POC
PROJECT = os.path.dirname(POC_DIR)                          # 项目根
sys.path.insert(0, os.path.join(BUILD_DIR, "openskp_patched"))

SRC = os.path.join(PROJECT, "FIles", "测试模型", "Test_001.skp")
MODELS = os.path.join(POC_DIR, "演示", "models")
OUT_GLB = os.path.join(MODELS, "Test_001.glb")
OUT_CAM = os.path.join(MODELS, "Test_001_camera.json")
LOG = os.path.join(BUILD_DIR, "convert_test001.log")


def log(msg: str) -> None:
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(msg + "\n")


def extract_camera(skp_path: str, page_name: str = "效果图角度") -> dict:
    """从 model.dat 的页面 TLV 记录中提取指定场景的相机参数（SU 坐标, mm）。"""
    with open(skp_path, "rb") as f:
        head = f.read(4096)
    pk = head.find(b"PK\x03\x04")
    with open(skp_path, "rb") as f:
        f.seek(pk)
        data = f.read()
    zf = zipfile.ZipFile(io.BytesIO(data))
    model_dat = zf.read("model.dat")

    def u32(pos: int) -> int:
        return struct.unpack("<I", model_dat[pos:pos + 4])[0]

    def f64(pos: int) -> float:
        return struct.unpack("<d", model_dat[pos:pos + 8])[0]

    def read_tlv(pos: int, end: int):
        out = []
        while pos + 6 <= end:
            tag = model_dat[pos:pos + 2]
            size = u32(pos + 2)
            if pos + 6 + size > end or size > 10_000_000:
                break
            out.append((tag, pos + 6, size))
            pos += 6 + size
        return out

    # 搜索页面名（UTF-8），向前找 5371 记录头
    pat = page_name.encode("utf-8")
    idx = 0
    found = None
    while True:
        idx = model_dat.find(pat, idx)
        if idx < 0:
            break
        # 页面名位于 53 71 <len:4> <name> 的 payload 中
        pos = idx - 6
        if pos >= 0 and model_dat[pos:pos + 2] == b"\x53\x71":
            ln = u32(pos + 2)
            if ln == len(pat):
                found = pos
                break
        # 也可能是 556F <len> <name>（嵌套名），继续向后找 5371 记录头
        p2 = idx
        while p2 >= 0 and p2 > idx - 200:
            if model_dat[p2:p2 + 2] == b"\x53\x71" and u32(p2 + 2) == len(pat) \
                    and model_dat[p2 + 6:p2 + 6 + len(pat)] == pat:
                found = p2
                break
            p2 -= 1
        if found is not None:
            break
        idx += 1
    if found is None:
        raise RuntimeError(f"未找到页面: {page_name}")

    q = found + 6 + len(pat)
    end = min(len(model_dat), q + 200_000)
    while q + 6 <= end:
        tag = model_dat[q:q + 2]
        sz = u32(q + 2)
        if tag == b"\x53\x71":
            break
        if tag == b"\x48\x71":
            for t, p, s in read_tlv(q + 6, q + 6 + sz):
                if t == b"\x4a\x71":
                    # 4A71 -> BC34 -> BD34(eye) BE34(target) BF34(up) C434(fov)
                    for t2, p2, s2 in read_tlv(p, p + s):
                        if t2 == b"\xbc\x34":
                            kids = read_tlv(p2, p2 + s2)
                            cam = {}
                            for kt, kp, ks in kids:
                                if ks == 24:
                                    cam[kt.hex()] = [f64(kp), f64(kp + 8), f64(kp + 16)]
                                elif ks == 8:
                                    cam[kt.hex()] = f64(kp)
                            eye = cam.get("bd34")
                            target = cam.get("be34")
                            up = cam.get("bf34")
                            fov = cam.get("c434")
                            if not (eye and target and up and fov):
                                raise RuntimeError("相机字段缺失")
                            return {
                                "page": page_name,
                                "source_units": "mm",
                                "coordinate_system": "z-up(sketchup)",
                                "eye_mm": eye,
                                "target_mm": target,
                                "up": up,
                                "fov_deg": fov,
                            }
        q += 6 + sz
    raise RuntimeError(f"页面 {page_name} 未找到相机块")


def z_up_to_y_up(p):
    return (p[0], p[2], -p[1])


def inches_to_mm(p):
    return tuple(v * 25.4 for v in p)


def main() -> None:
    import argparse
    parser = argparse.ArgumentParser(description="Test_001.skp -> GLB 转换")
    parser.add_argument("--flat", action="store_true", help="使用旧版平铺导出（默认节点化导出）")
    parser.add_argument("--skip-def", action="append", default=[], help="排除的定义名（可重复）")
    parser.add_argument("--src", default=SRC, help="源 .skp 路径（默认 Test_001.skp）")
    args = parser.parse_args()
    t0 = time.time()
    log(f"start {time.strftime('%Y-%m-%d %H:%M:%S')}")

    cam = extract_camera(args.src, "效果图角度")
    # SketchUp 二进制内的相机数据使用其内部单位（英寸），需换算为毫米
    cam["eye_mm"] = inches_to_mm(cam["eye_mm"])
    cam["target_mm"] = inches_to_mm(cam["target_mm"])
    cam["source_units"] = "inches -> mm (SU 内部英寸换算)"
    eye = z_up_to_y_up(cam["eye_mm"])
    target = z_up_to_y_up(cam["target_mm"])
    up = z_up_to_y_up(cam["up"])
    cam["eye_m"] = [round(v / 1000.0, 9) for v in eye]
    cam["target_m"] = [round(v / 1000.0, 9) for v in target]
    cam["up_m"] = [round(v, 9) for v in up]
    with open(OUT_CAM, "w", encoding="utf-8") as f:
        json.dump(cam, f, ensure_ascii=False, indent=2)
    log(f"camera -> {OUT_CAM}")

    from openskp import SkpFile
    skp = SkpFile.open(args.src)
    model = skp.parse()
    log(f"parsed in {time.time() - t0:.1f}s ({model.version}, {model.units})")
    if args.flat:
        from openskp.export import glb
        glb.export(skp, OUT_GLB)
        stats = {}
    else:
        from openskp.export import glb_nodes
        stats = glb_nodes.export(skp, OUT_GLB, skip_defs=args.skip_def)
        log(f"node-gltf stats: {json.dumps(stats, ensure_ascii=False)}")
    size = os.path.getsize(OUT_GLB)
    log(f"glb -> {OUT_GLB} ({size/1024/1024:.1f} MB) in {time.time()-t0:.1f}s" + (f" stats={stats}" if stats else ""))
    print(json.dumps({"camera": cam, "glb": OUT_GLB, "glb_mb": round(size/1024/1024, 1),
                      "seconds": round(time.time() - t0, 1), "stats": stats}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
