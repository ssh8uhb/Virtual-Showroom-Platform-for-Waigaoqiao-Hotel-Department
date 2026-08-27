# -*- coding: utf-8 -*-
"""构件库模型 .skp -> 节点化 GLB 转换。

与 convert_test001.py 相同的 openskp_patched 管线（英寸->毫米 + Z-up->Y-up），
但跳过相机提取（构件文件无场景页）。输出到 POC/演示/models/构件库/。
"""
from __future__ import annotations

import json
import os
import sys
import time

BUILD_DIR = os.path.dirname(os.path.abspath(__file__))
POC_DIR = os.path.dirname(BUILD_DIR)
PROJECT = os.path.dirname(POC_DIR)
sys.path.insert(0, os.path.join(BUILD_DIR, "openskp_patched"))

LIB_DIR = os.path.join(PROJECT, "FIles", "测试模型", "构件库模型")
OUT_DIR = os.path.join(POC_DIR, "演示", "models", "构件库")

ITEMS = [
    "家具_座椅组合_软垫椅子",
    "家具_桌椅组合_硬垫椅子",
    "家具_座椅组合_木质椅子",
]


def main() -> None:
    from openskp import SkpFile
    from openskp.export import glb_nodes

    os.makedirs(OUT_DIR, exist_ok=True)
    results = []
    for name in ITEMS:
        src = os.path.join(LIB_DIR, name + ".skp")
        out = os.path.join(OUT_DIR, name + ".glb")
        t0 = time.time()
        skp = SkpFile.open(src)
        model = skp.parse()
        stats = glb_nodes.export(skp, out)
        size = os.path.getsize(out)
        results.append({
            "name": name,
            "src": src,
            "glb": out,
            "mb": round(size / 1024 / 1024, 2),
            "seconds": round(time.time() - t0, 1),
            "stats": stats,
            "units": getattr(model, "units", None),
            "version": getattr(model, "version", None),
        })
        print(json.dumps(results[-1], ensure_ascii=False, indent=2))
    print(json.dumps({"done": len(results), "out_dir": OUT_DIR}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
