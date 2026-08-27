import json
import math
import os

import ezdxf
from ezdxf import path as ezpath


SRC_DIR = r"FIles\测试模型\构件库模型"
OUT_JS = r"POC\演示\dwg_blocks.js"

BLOCK_CENTERS = {
    "CHAIR-SOFT": (-200.3, 977.3),
    "CHAIR-HARD": (-253.5, 970.1),
    "CHAIR-WOOD": (-457.2, 906.7),
}

FILES = {
    "CHAIR-SOFT": "家具_座椅组合_软垫椅子.dxf",
    "CHAIR-HARD": "家具_座椅组合_硬垫椅子.dxf",
    "CHAIR-WOOD": "家具_座椅组合_木质椅子.dxf",
}


def tessellate_arc(cx, cy, r, a0, a1, steps=24):
    if a1 < a0:
        a1 += 360.0
    n = max(2, int(math.ceil((a1 - a0) / 360.0 * steps)))
    pts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return [(p0, p1) for p0, p1 in zip(pts, pts[1:])]


def tessellate_ellipse(e, steps=48):
    center = e.dxf.center
    major = e.dxf.major_axis
    ratio = e.dxf.ratio
    # minor axis = major rotated 90 deg CCW, scaled by ratio
    minor = (-major.y * ratio, major.x * ratio)
    a0 = e.dxf.start_param
    a1 = e.dxf.end_param
    if a1 < a0:
        a1 += math.tau
    n = max(2, int(math.ceil((a1 - a0) / math.tau * steps)))
    pts = []
    for i in range(n + 1):
        t = a0 + (a1 - a0) * i / n
        pts.append(
            (
                center.x + major.x * math.cos(t) + minor[0] * math.sin(t),
                center.y + major.y * math.cos(t) + minor[1] * math.sin(t),
            )
        )
    return [(p0, p1) for p0, p1 in zip(pts, pts[1:])]


def flatten_spline(e, sagitta=0.5):
    try:
        pts = list(e.flattening(sagitta))
        return [((a.x, a.y), (b.x, b.y)) for a, b in zip(pts, pts[1:])]
    except Exception:
        pts = list(e.control_points)
        return [((a.x, a.y), (b.x, b.y)) for a, b in zip(pts, pts[1:])]


def entity_segs(e):
    """Return 2D line segments for a single entity (in its own coordinate frame)."""
    t = e.dxftype()
    if t == "LINE":
        return [((e.dxf.start.x, e.dxf.start.y), (e.dxf.end.x, e.dxf.end.y))]
    if t == "LWPOLYLINE":
        pts = list(e.get_points("xy"))
        out = []
        for a, b in zip(pts, pts[1:]):
            out.append((a, b))
        if e.closed and len(pts) > 2:
            out.append((pts[-1], pts[0]))
        return out
    if t == "CIRCLE":
        return tessellate_arc(e.dxf.center.x, e.dxf.center.y, e.dxf.radius, 0, 360, 32)
    if t == "ARC":
        return tessellate_arc(e.dxf.center.x, e.dxf.center.y, e.dxf.radius, e.dxf.start_angle, e.dxf.end_angle, 24)
    if t == "ELLIPSE":
        return tessellate_ellipse(e, 48)
    if t == "SPLINE":
        return flatten_spline(e, 0.5)
    return []


def transform_segs(segs, cx, cy, rot_deg=0.0, sx=1.0, sy=1.0):
    """Rotate/scale/translate 2D segments."""
    r = math.radians(rot_deg)
    cr, sr = math.cos(r), math.sin(r)
    out = []
    for (x1, y1), (x2, y2) in segs:
        px1, py1 = x1 * sx, y1 * sy
        px2, py2 = x2 * sx, y2 * sy
        out.append(
            (
                (cx + px1 * cr - py1 * sr, cy + px1 * sr + py1 * cr),
                (cx + px2 * cr - py2 * sr, cy + px2 * sr + py2 * cr),
            )
        )
    return out


def expand_inserts(doc, msp, depth=0):
    """Flatten modelspace content: expand INSERT entities recursively."""
    segs = []
    for e in msp:
        if e.dxftype() == "INSERT":
            blk = doc.blocks.get(e.dxf.name)
            if blk is None:
                continue
            rot = e.dxf.get("rotation", 0.0)
            sx = e.dxf.get("xscale", 1.0)
            sy = e.dxf.get("yscale", 1.0)
            cx, cy = e.dxf.insert.x, e.dxf.insert.y
            inner = expand_inserts(doc, blk, depth + 1)
            segs.extend(transform_segs(inner, cx, cy, rot, sx, sy))
        else:
            segs.extend(entity_segs(e))
    return segs


def main():
    data = {}
    for key, fname in FILES.items():
        doc = ezdxf.readfile(os.path.join(SRC_DIR, fname))
        segs = expand_inserts(doc, doc.modelspace())
        xs = [v for s in segs for v in (s[0][0], s[1][0])]
        ys = [v for s in segs for v in (s[0][1], s[1][1])]
        cx = (min(xs) + max(xs)) / 2
        cy = (min(ys) + max(ys)) / 2
        bx, bz = BLOCK_CENTERS[key]
        rel = [
            [round(s[0][0] - cx + bx, 3), round(s[0][1] - cy + bz, 3), round(s[1][0] - cx + bx, 3), round(s[1][1] - cy + bz, 3)]
            for s in segs
        ]
        data[key] = {
            "segCount": len(rel),
            "dwgCenter": [round(cx, 1), round(cy, 1)],
            "blockCenter": [bx, bz],
            "bboxMM": [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)],
            "segs": rel,
        }
        print(key, "segs:", len(rel), "bbox:", data[key]["bboxMM"], "center:", data[key]["dwgCenter"])

    js_lines = ["/* 由 extract_dwg_blocks.py 从用户 DXF 图块生成，请勿手改 */", "window.POC_DWG_BLOCKS = " + json.dumps(data, ensure_ascii=False) + ";"]
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("\n".join(js_lines))
    print("written:", OUT_JS, os.path.getsize(OUT_JS), "bytes")


if __name__ == "__main__":
    main()
