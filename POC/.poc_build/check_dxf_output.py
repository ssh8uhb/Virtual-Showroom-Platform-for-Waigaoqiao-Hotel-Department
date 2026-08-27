import ezdxf
from ezdxf import bbox


def main():
    p = r"POC\演示\导出文件\Test_001_平面图.dxf"
    doc = ezdxf.readfile(p)
    auditor = doc.audit()
    print("audit errors:", len(auditor.errors), "fixes:", len(auditor.fixes))
    print("version:", doc.dxfversion, "INSUNITS:", doc.header.get("$INSUNITS"))
    for b in doc.blocks:
        if b.name.startswith("*"):
            continue
        ents = list(b)
        bb = bbox.extents(ents)
        print(
            "BLOCK",
            b.name,
            "n",
            len(ents),
            "bbox",
            (
                round(bb.extmin.x, 1),
                round(bb.extmin.y, 1),
                round(bb.extmax.x, 1),
                round(bb.extmax.y, 1),
            ),
        )
    msp = doc.modelspace()
    for e in msp:
        if e.dxftype() == "LWPOLYLINE":
            pts = list(e.get_points("xy"))
            xs = [p[0] for p in pts]
            ys = [p[1] for p in pts]
            print(
                "FLOOR poly n",
                len(pts),
                "bbox",
                (round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)),
            )
    inserts = [e for e in msp if e.dxftype() == "INSERT"]
    print("inserts:", len(inserts))
    for e in inserts[:3]:
        print("  INSERT", e.dxf.name, tuple(round(v, 1) for v in e.dxf.insert), "rot", e.dxf.get("rotation"))


if __name__ == "__main__":
    main()
