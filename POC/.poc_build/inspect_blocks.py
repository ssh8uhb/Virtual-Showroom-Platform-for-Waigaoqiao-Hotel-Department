import os
import sys

import ezdxf
from ezdxf import bbox


def main():
    names = ["家具_座椅组合_木质椅子", "家具_座椅组合_硬垫椅子", "家具_座椅组合_软垫椅子"]
    for name in names:
        p = os.path.join(r"FIles\测试模型\构件库模型", name + ".dxf")
        doc = ezdxf.readfile(p)
        print("=====", name, "| ver:", doc.dxfversion, "| enc:", doc.encoding, "| INSUNITS:", doc.header.get("$INSUNITS", None))
        print(" layers:", [l.dxf.name for l in doc.layers])
        for b in doc.blocks:
            if b.name.startswith("*"):
                continue
            ents = list(b)
            bb = bbox.extents(ents) if ents else None
            print(
                " BLOCK",
                repr(b.name),
                "base",
                tuple(b.block.dxf.base_point),
                "n",
                len(ents),
                "bbox",
                (tuple(bb.extmin), tuple(bb.extmax)) if bb else None,
            )
            types = {}
            for e in ents:
                types[e.dxftype()] = types.get(e.dxftype(), 0) + 1
            print("   types:", types)
        msp = list(doc.modelspace())
        bb = bbox.extents(msp) if msp else None
        print(" msp n", len(msp), "bbox", (tuple(bb.extmin), tuple(bb.extmax)) if bb else None)
        types = {}
        for e in msp:
            types[e.dxftype()] = types.get(e.dxftype(), 0) + 1
        print(" msp types:", types)
        for e in msp:
            if e.dxftype() == "INSERT":
                print("   INSERT ->", e.dxf.name, tuple(e.dxf.insert), "rot", e.dxf.get("rotation", 0))


if __name__ == "__main__":
    main()
