/* ============================================================
 * 浏览器端 DXF（AutoCAD R2000 / AC1015）生成器
 * 输入：地面轮廓（俯视凸包，mm）+ 图块定义 + 图块插入
 * 静态脚手架来自 openskp/export/dxf.py（已验证可被桌面 AutoCAD 打开）
 * ============================================================ */
(function () {
  const S = window.POC_DXF_STATIC;
  if (!S) { console.error("dxf_static.js 未加载"); return; }

  const fmt = (n) => {
    const s = (+n).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    return s || "0";
  };

  /* 构件定义名 -> ASCII 图块名（中文名在 ANSI_1252 DXF 下会乱码，使用 ASCII 映射） */
  const BLOCK_NAME_MAP = {
    "家具_座椅组合_软垫椅子": "CHAIR-SOFT",
    "家具_桌椅组合_硬垫椅子": "CHAIR-HARD",
    "家具_座椅组合_木质椅子": "CHAIR-WOOD",
  };
  const blockName = (n) => BLOCK_NAME_MAP[n] || ("BLK-" + String(n).length);
  const GROUND_LAYER = "GROUND";

  /* Andrew 单调链凸包（俯视 2D 点集） */
  function convexHull2D(pts) {
    const P = pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (P.length < 3) return P;
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of P) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  /* 组装完整 DXF 文本 */
  function buildPlanDXF(data) {
    let handle = 0x691;
    const next = () => (handle++).toString(16).toUpperCase();

    const L = [];
    // ---- HEADER + CLASSES + TABLES 开头 ----
    L.push(...S.A);
    // 单位改为毫米
    const insIdx = L.indexOf("$INSUNITS");
    if (insIdx >= 0) L[insIdx + 2] = "4";
    // 自定义图层（LAYER 表数量 = 内置 0/Defpoints + 自定义）
    const customLayers = [{ name: GROUND_LAYER, aci: 1 }];
    const layerHandles = customLayers.map(() => next());
    L.push(String(customLayers.length + 2));
    L.push(...S.B);
    customLayers.forEach((l, i) => {
      L.push(
        "  0", "LAYER", "  5", layerHandles[i], "330", "1",
        "100", "AcDbSymbolTableRecord", "100", "AcDbLayerTableRecord",
        "  2", l.name, " 70", "0", " 62", String(l.aci), "  6", "Continuous",
        "370", "-3", "390", "13"
      );
    });

    // ---- C 段：其余 TABLES + BLOCKS（Model/Paper Space） ----
    const cEndsec = S.C.lastIndexOf("ENDSEC");
    const endtabIdx = S.C.lastIndexOf("ENDTAB", cEndsec); // BLOCK_RECORD 表的 ENDTAB
    // ENDTAB 前有一个组码 0（记录结束符），保留给 cRight，避免插入后出现重复的 0
    const cLeft = S.C.slice(0, endtabIdx - 1).slice();
    const cRight = S.C.slice(endtabIdx - 1);
    // BLOCK_RECORD 表数量 2 -> 2 + 自定义块数
    const brIdx = cLeft.indexOf("BLOCK_RECORD");
    if (brIdx >= 0) {
      const seventy = cLeft.indexOf(" 70", brIdx);
      if (seventy >= 0) cLeft[seventy + 1] = String(2 + data.blocks.length);
    }
    // 自定义块记录
    const recHandles = data.blocks.map(() => next());
    const recPart = [];
    data.blocks.forEach((b, i) => {
      recPart.push(
        "  0", "BLOCK_RECORD", "  5", recHandles[i], "330", "9",
        "100", "AcDbSymbolTableRecord", "100", "AcDbBlockTableRecord",
        "  2", blockName(b.name), "340", "0", " 70", "0"
      );
    });
    // 自定义块定义（插到 C 段 BLOCKS 区末尾 ENDSEC 之前）
    const blkPart = [];
    data.blocks.forEach((b, i) => {
      const blkHandle = next();
      const endblkHandle = next();
      blkPart.push(
        "  0", "BLOCK", "  5", blkHandle, "330", recHandles[i],
        "100", "AcDbEntity", "  8", "0", "100", "AcDbBlockBegin",
        "  2", blockName(b.name), " 70", "0", " 10", "0.0", " 20", "0.0", " 30", "0.0",
        "  3", blockName(b.name), "  1", ""
      );
      if (Array.isArray(b.segs) && b.segs.length) {
        for (const s of b.segs) {
          blkPart.push(
            "  0", "LINE", "  5", next(), "330", recHandles[i],
            "100", "AcDbEntity", "  8", "0", "100", "AcDbLine",
            " 10", fmt(s[0]), " 20", fmt(s[1]), " 30", "0.0",
            " 11", fmt(s[2]), " 21", fmt(s[3]), " 31", "0.0"
          );
        }
      } else if (Array.isArray(b.outline) && b.outline.length) {
        const polyHandle = next();
        blkPart.push(
          "  0", "LWPOLYLINE", "  5", polyHandle, "330", recHandles[i],
          "100", "AcDbEntity", "  8", "0", "100", "AcDbPolyline",
          " 90", String(b.outline.length), " 70", "1"
        );
        for (const pt of b.outline) blkPart.push(" 10", fmt(pt[0]), " 20", fmt(pt[1]));
      }
      blkPart.push(
        "  0", "ENDBLK", "  5", endblkHandle, "330", recHandles[i],
        "100", "AcDbEntity", "  8", "0", "100", "AcDbBlockEnd"
      );
    });

    // ---- ENTITIES ----
    const ents = ["  0", "SECTION", "  2", "ENTITIES"];
    for (const f of data.floors) {
      ents.push(
        "  0", "LWPOLYLINE", "  5", next(), "330", "17",
        "100", "AcDbEntity", "  8", GROUND_LAYER, "100", "AcDbPolyline",
        " 90", String(f.outline.length), " 70", "1"
      );
      for (const pt of f.outline) ents.push(" 10", fmt(pt[0]), " 20", fmt(pt[1]));
    }
    for (const ins of data.inserts) {
      ents.push(
        "  0", "INSERT", "  5", next(), "330", "17",
        "100", "AcDbEntity", "  8", "0", "100", "AcDbBlockReference",
        "  2", blockName(ins.block), " 10", fmt(ins.x), " 20", fmt(ins.y), " 30", "0.0",
        " 50", fmt(ins.rot)
      );
    }
    ents.push("  0", "ENDSEC");

    // ---- 拼装 ----
    const out = [
      ...L,
      ...cLeft, ...recPart, ...cRight.slice(0, -2),
      ...blkPart, "  0", "ENDSEC",
      ...ents,
      ...S.O,
      "  0", "EOF",
    ];
    return (out.join("\r\n") + "\r\n").replace("__HANDSEED__", handle.toString(16).toUpperCase());
  }

  window.POC = window.POC || {};
  window.POC.dxf = { buildPlanDXF, convexHull2D, fmt };
})();
