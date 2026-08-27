import math

import ezdxf
from PIL import Image, ImageDraw


def entity_segs_2d(e, transform=None):
    segs = []
    if e.dxftype() == "LINE":
        p1 = (e.dxf.start.x, e.dxf.start.y)
        p2 = (e.dxf.end.x, e.dxf.end.y)
        segs.append((p1, p2))
    elif e.dxftype() == "LWPOLYLINE":
        pts = list(e.get_points("xy"))
        for a, b in zip(pts, pts[1:]):
            segs.append((a, b))
        if e.closed and len(pts) > 2:
            segs.append((pts[-1], pts[0]))
    elif e.dxftype() == "CIRCLE":
        c = e.dxf.center
        r = e.dxf.radius
        pts = [(c.x + r * math.cos(t), c.y + r * math.sin(t)) for t in (i * math.tau / 32 for i in range(33))]
        for a, b in zip(pts, pts[1:]):
            segs.append((a, b))
    if transform:
        out = []
        for (x1, y1), (x2, y2) in segs:
            out.append((transform(x1, y1), transform(x2, y2)))
        segs = out
    return segs


def insert_transform(e):
    rot = math.radians(e.dxf.get("rotation", 0.0))
    cr, sr = math.cos(rot), math.sin(rot)
    cx, cy = e.dxf.insert.x, e.dxf.insert.y

    def tf(x, y):
        return (cx + x * cr - y * sr, cy + x * sr + y * cr)

    return tf


def main():
    p = r"POC\演示\导出文件\Test_001_平面图.dxf"
    doc = ezdxf.readfile(p)
    msp = doc.modelspace()
    segs = []
    for e in msp:
        if e.dxftype() == "INSERT":
            blk = doc.blocks.get(e.dxf.name)
            if blk is None:
                continue
            tf = insert_transform(e)
            for be in blk:
                segs.extend(entity_segs_2d(be, tf))
        else:
            segs.extend(entity_segs_2d(e))

    xs = [v for s in segs for v in (s[0][0], s[1][0])]
    ys = [v for s in segs for v in (s[0][1], s[1][1])]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    pad = 600
    scale = 2000 / max(maxx - minx, maxy - miny)
    ox, oy = minx - pad, maxy + pad

    def tr(p):
        return ((p[0] - ox) * scale, (oy - p[1]) * scale)

    w = int((maxx - minx + 2 * pad) * scale)
    h = int((maxy - miny + 2 * pad) * scale)
    img = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(img)
    for a, b in segs:
        d.line([tr(a), tr(b)], fill=(30, 33, 41), width=2)
    img.save(r"POC\.poc_build\plan_preview.png")
    print("saved", w, "x", h, "segs", len(segs))


if __name__ == "__main__":
    main()
