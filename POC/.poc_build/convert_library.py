# -*- coding: utf-8 -*-
"""把 构件库模型/*.skp 批量转换为节点化 GLB，供导入模型的“模型替换”使用。

输出到 POC/演示/models/构件库/<名称>.glb（应用内 ×0.001 即为米制）。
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

SRC_DIR = os.path.join(PROJECT, "FIles", "测试模型", "构件库模型")
OUT_DIR = os.path.join(POC_DIR, "演示", "models", "构件库")


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    from openskp import SkpFile
    from openskp.export import glb_nodes

    results = []
    for fn in sorted(os.listdir(SRC_DIR)):
        if not fn.lower().endswith(".skp"):
            continue
        src = os.path.join(SRC_DIR, fn)
        out = os.path.join(OUT_DIR, os.path.splitext(fn)[0] + ".glb")
        t0 = time.time()
        skp = SkpFile.open(src)
        model = skp.parse()
        stats = glb_nodes.export(skp, out)
        stats["file"] = fn
        stats["seconds"] = round(time.time() - t0, 1)
        results.append(stats)
        print(json.dumps(stats, ensure_ascii=False))
    with open(os.path.join(OUT_DIR, "_构件库清单.json"), "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
