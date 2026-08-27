# -*- coding: utf-8 -*-
"""从 openskp 的 dxf.py 提取已验证的 AC1015 静态脚手架，生成 POC/演示/dxf_static.js。"""
import json
import os
import sys

BUILD_DIR = os.path.dirname(os.path.abspath(__file__))
POC_DIR = os.path.dirname(BUILD_DIR)
sys.path.insert(0, os.path.join(BUILD_DIR, "openskp_patched"))

from openskp.export.dxf import _HEADER_STATIC_A, _HEADER_STATIC_B, _HEADER_STATIC_C, _OBJECTS_STATIC

out = os.path.join(POC_DIR, "演示", "dxf_static.js")
js = (
    "/* 自动生成：openskp/export/dxf.py 中已验证的 AC1015 DXF 静态脚手架。勿手改。 */\n"
    "window.POC_DXF_STATIC = {\n"
    f"  A: {json.dumps(_HEADER_STATIC_A, ensure_ascii=False)},\n"
    f"  B: {json.dumps(_HEADER_STATIC_B, ensure_ascii=False)},\n"
    f"  C: {json.dumps(_HEADER_STATIC_C, ensure_ascii=False)},\n"
    f"  O: {json.dumps(_OBJECTS_STATIC, ensure_ascii=False)},\n"
    "};\n"
)
with open(out, "w", encoding="utf-8") as f:
    f.write(js)
print("written:", out, len(js), "bytes")
