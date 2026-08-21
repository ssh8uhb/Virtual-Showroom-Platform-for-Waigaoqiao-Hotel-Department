/* ============================================================
 * 三转二：二维平面布置图自动生成
 * 原理：遍历确认后的三维场景 → 从构件库提取“二维表达(图块)”
 *       → 按尺寸序列与位置朝向在底图上排布 → 生成标注与图例
 * 生产环境输出 DWG；本 POC 先以 SVG/Canvas 表达同一套映射关系
 * ============================================================ */
window.POC = window.POC || {};

POC.plan2d = {
  /* 右下角平面缩略图 */
  drawMini(canvas, scene) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.scale(dpr, dpr);
    const W = rect.width, H = rect.height;
    const room = scene.room;
    const scale = Math.min((W - 10) / room.length, (H - 10) / room.width);
    const ox = (W - room.length * scale) / 2;
    const oy = (H - room.width * scale) / 2;
    const P = (x, z) => [ox + x * scale, oy + z * scale];
    ctx.fillStyle = "#F7F5F0";
    ctx.fillRect(0, 0, W, H);
    const fl = POC.data.getComponent(scene.finishes.floor).model.tex;
    ctx.fillStyle = POC.data.texLibrary[fl].base;
    ctx.fillRect(ox, oy, room.length * scale, room.width * scale);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(ox, oy, room.length * scale, room.width * scale);
    const win = room.window;
    const [wx1, wy1] = P(win.x - win.w / 2, room.length);
    const [wx2] = P(win.x + win.w / 2, room.length);
    ctx.strokeStyle = "#0E7490";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wx1, wy1);
    ctx.lineTo(wx2, wy1);
    ctx.stroke();
    const dr = room.door;
    const [dx1, dy1] = P(room.length, dr.z - dr.w / 2);
    const [dx2, dy2] = P(room.length, dr.z + dr.w / 2);
    ctx.strokeStyle = "#7C6B55";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(dx1, dy1);
    ctx.lineTo(dx2, dy2);
    ctx.stroke();
    for (const it of scene.items) {
      const comp = POC.data.getComponent(it.componentId);
      if (comp.model.type === "finish") continue;
      const size = POC.data.getSize(comp, it.sizeSeries);
      const hW = (comp.draw2D.symbol === "curtain" ? size.L : size.W) / 2;
      const hL = (comp.draw2D.symbol === "curtain" ? size.W : size.L) / 2;
      const rot = ((it.rotY || 0) * Math.PI) / 180;
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const corners = [[-hW, -hL], [hW, -hL], [hW, hL], [-hW, hL]].map(([lx, lz]) => {
        const wx = it.pos.x + lx * cos + lz * sin;
        const wz = it.pos.z - lx * sin + lz * cos;
        return P(wx, wz);
      });
      ctx.fillStyle = comp.cat === "furniture"
        ? "rgba(120,90,50,.5)"
        : comp.cat === "sanitary" ? "rgba(14,116,144,.55)" : "rgba(100,120,140,.5)";
      ctx.strokeStyle = "rgba(30,41,59,.85)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(corners[0][0], corners[0][1]);
      for (let j = 1; j < 4; j++) ctx.lineTo(corners[j][0], corners[j][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  },

  draw(canvas, scene) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.scale(dpr, dpr);
    const W = rect.width, H = rect.height;
    ctx.fillStyle = "#F7F5F0";
    ctx.fillRect(0, 0, W, H);

    const room = scene.room;
    const scale = Math.min((W - 240) / room.width, (H - 180) / room.length);
    const ox = 90 + (W - 240 - room.width * scale) / 2;
    const oy = 80 + (H - 180 - room.length * scale) / 2;
    const P = (x, z) => [ox + x * scale, oy + z * scale];
    const mm = (m) => Math.round(m * 1000);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    /* 墙体：外轮廓 + 内轮廓 */
    const tWall = Math.max(2.5, scale * 0.07);
    ctx.strokeStyle = "#2F2F2F";
    ctx.lineWidth = tWall;
    ctx.strokeRect(ox, oy, room.length * scale, room.width * scale);
    ctx.strokeStyle = "#555";
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + tWall / 2, oy + tWall / 2, room.length * scale - tWall, room.width * scale - tWall);

    /* 窗（zmax 墙） */
    const win = room.window;
    const [wx1, wy1] = P(win.x - win.w / 2, room.length);
    const [wx2, wy2] = P(win.x + win.w / 2, room.length);
    ctx.strokeStyle = "#0E7490";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wx1, wy1 - tWall / 2);
    ctx.lineTo(wx2, wy2 - tWall / 2);
    ctx.moveTo(wx1, wy1 + tWall / 2);
    ctx.lineTo(wx2, wy2 + tWall / 2);
    ctx.stroke();
    ctx.fillStyle = "#0E7490";
    ctx.font = "11px 'Microsoft YaHei'";
    ctx.fillText("窗 C-1", (wx1 + wx2) / 2, wy1 - 10);

    /* 门（xmax 墙） */
    const dr = room.door;
    const [dx1, dy1] = P(room.length, dr.z - dr.w / 2);
    const [dx2, dy2] = P(room.length, dr.z + dr.w / 2);
    ctx.strokeStyle = "#7C6B55";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(dx1, dy1);
    ctx.lineTo(dx2, dy2);
    ctx.stroke();
    ctx.strokeStyle = "#9C8B77";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(dx1, dy1);
    ctx.quadraticCurveTo(dx1 - dr.w * scale, dy1, dx1 - dr.w * scale, dy1 + dr.w * scale * 0.4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#7C6B55";
    ctx.fillText("门 M-1", dx1 + 12, (dy1 + dy2) / 2 + 4);

    /* 构件二维表达 */
    const legend = [];
    scene.items.forEach((it, i) => {
      const comp = POC.data.getComponent(it.componentId);
      if (comp.model.type === "finish") return;
      const size = POC.data.getSize(comp, it.sizeSeries);
      const rot = (it.rotY || 0) * Math.PI / 180;
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const cx = it.pos.x, cz = it.pos.z;
      // 窗帘在模型中沿局部 X 展开（宽=span），其余构件局部 X=宽、局部 Z=长
      const hW = (comp.draw2D.symbol === "curtain" ? size.L : size.W) / 2;
      const hL = (comp.draw2D.symbol === "curtain" ? size.W : size.L) / 2;
      // 局部矩形四个角（局部 X=宽度, Z=长度）→ 世界
      const corners = [[-hW, -hL], [hW, -hL], [hW, hL], [-hW, hL]].map(([lx, lz]) => {
        const wx = cx + lx * cos + lz * sin;
        const wz = cz - lx * sin + lz * cos;
        return P(wx, wz);
      });
      const label = `F${String(i + 1).padStart(2, "0")}`;
      legend.push({ label, name: comp.name, spec: size.name, comp });

      ctx.save();
      const px = corners.map(([x]) => x);
      const py = corners.map(([, y]) => y);
      const minX = Math.min(...px), maxX = Math.max(...px);
      const minY = Math.min(...py), maxY = Math.max(...py);
      ctx.fillStyle = comp.cat === "furniture" ? "#E8E0CE" : comp.cat === "sanitary" ? "#DCE8F2" : "#EFE3D6";
      ctx.strokeStyle = "#4A4A4A";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(corners[0][0], corners[0][1]);
      for (let j = 1; j < 4; j++) ctx.lineTo(corners[j][0], corners[j][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      this._symbol(ctx, comp, size, corners, minX, maxX, minY, maxY, scale);
      ctx.fillStyle = "#333";
      ctx.font = "bold 11px 'Microsoft YaHei'";
      ctx.fillText(label, (minX + maxX) / 2, maxY + 14);
      ctx.restore();
    });

    /* 尺寸标注：房间总长/总宽 */
    this._dim(ctx, P(0, room.length), P(room.width, room.length), "X", 1);
    this._dim(ctx, P(0, 0), P(0, room.length), "Y", 0);
    ctx.fillStyle = "#222";
    ctx.font = "bold 12px 'Microsoft YaHei'";
    ctx.textAlign = "center";
    const [tx, ty] = P(room.width / 2, room.length);
    ctx.fillText(`${mm(room.width)}`, tx, ty + 42);
    const [lxx, lyy] = P(0, room.length / 2);
    ctx.fillText(`${mm(room.length)}`, lxx - 42, lyy + 4);
    ctx.textAlign = "left";

    /* 图名/比例/指北针 */
    ctx.fillStyle = "#111";
    ctx.font = "bold 18px 'Microsoft YaHei'";
    ctx.textAlign = "center";
    ctx.fillText(`平面布置图（自动生成示意）`, W / 2, 30);
    ctx.font = "12px 'Microsoft YaHei'";
    ctx.fillStyle = "#555";
    ctx.fillText(`${scene.name} · ${scene.ship} · 比例 1:50 · 图纸编号 ${scene.id}-PL-01`, W / 2, 52);
    ctx.textAlign = "left";
    ctx.font = "12px 'Microsoft YaHei'";
    ctx.fillStyle = "#333";
    ctx.fillText("N", W - 60, oy + room.width * scale - 24);
    ctx.beginPath();
    ctx.moveTo(W - 60, oy + room.width * scale);
    ctx.lineTo(W - 66, oy + room.width * scale + 14);
    ctx.lineTo(W - 54, oy + room.width * scale + 14);
    ctx.closePath();
    ctx.fillStyle = "#C2410C";
    ctx.fill();

    /* 图例 */
    const lx0 = ox + room.length * scale + 28;
    const ly0 = oy;
    ctx.fillStyle = "#333";
    ctx.font = "bold 13px 'Microsoft YaHei'";
    ctx.fillText("图例 / 材料做法", lx0, ly0);
    ctx.font = "11px 'Microsoft YaHei'";
    let lgy = ly0 + 22;
    for (const fk of ["floor", "wall", "ceiling"]) {
      const comp = POC.data.getComponent(scene.finishes[fk]);
      ctx.fillStyle = comp.model.tex ? POC.data.texLibrary[comp.model.tex].base : "#DDD";
      ctx.fillRect(lx0, lgy - 10, 16, 16);
      ctx.strokeStyle = "#666";
      ctx.strokeRect(lx0, lgy - 10, 16, 16);
      ctx.fillStyle = "#333";
      const role = fk === "floor" ? "地面" : fk === "wall" ? "墙面" : "顶面";
      ctx.fillText(`${role}：${comp.name}`, lx0 + 22, lgy);
      lgy += 20;
    }
    lgy += 8;
    for (const lg of legend) {
      ctx.fillStyle = "#333";
      ctx.fillText(`${lg.label} ${lg.name} ${lg.spec}`, lx0, lgy);
      lgy += 17;
    }
    ctx.restore();
  },

  _symbol(ctx, comp, size, corners, minX, maxX, minY, maxY, scale) {
    const sym = comp.draw2D.symbol;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    ctx.strokeStyle = "#555";
    ctx.fillStyle = "rgba(90,90,90,.25)";
    ctx.lineWidth = 1.2;
    if (sym === "bed") {
      const px1 = minX + (maxX - minX) * 0.25, px2 = minX + (maxX - minX) * 0.75;
      ctx.fillRect(minX + 2, minY + 2, maxX - minX - 4, (maxY - minY) * 0.28);
      ctx.fillRect(px1 - 6, minY + (maxY - minY) * 0.3, 12, (maxY - minY) * 0.16);
      ctx.fillRect(px2 - 6, minY + (maxY - minY) * 0.3, 12, (maxY - minY) * 0.16);
    } else if (sym === "sofa") {
      ctx.strokeRect(minX + 2, minY + 2, maxX - minX - 4, maxY - minY - 4);
      ctx.beginPath();
      ctx.moveTo(minX + 2, minY + (maxY - minY) * 0.22);
      ctx.lineTo(maxX - 2, minY + (maxY - minY) * 0.22);
      ctx.stroke();
    } else if (sym === "sofaCorner") {
      ctx.beginPath();
      ctx.moveTo(minX + 3, minY + 3);
      ctx.lineTo(maxX - 3, minY + 3);
      ctx.lineTo(maxX - 3, maxY - 3);
      ctx.lineTo(minX + 3, maxY - 3);
      ctx.closePath();
      ctx.stroke();
    } else if (sym === "table") {
      ctx.beginPath();
      ctx.moveTo(minX, minY); ctx.lineTo(maxX, maxY);
      ctx.moveTo(maxX, minY); ctx.lineTo(minX, maxY);
      ctx.stroke();
    } else if (sym === "wardrobe") {
      ctx.beginPath();
      ctx.moveTo(cx, minY + 2); ctx.lineTo(cx, maxY - 2);
      ctx.stroke();
    } else if (sym === "toilet" || sym === "basin") {
      ctx.beginPath();
      ctx.ellipse(cx, maxY - (maxY - minY) * 0.35, (maxX - minX) * 0.32, (maxY - minY) * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (sym === "shower") {
      ctx.beginPath();
      ctx.moveTo(minX + 3, minY + 3); ctx.lineTo(maxX - 3, maxY - 3);
      ctx.moveTo(maxX - 3, minY + 3); ctx.lineTo(minX + 3, maxY - 3);
      ctx.stroke();
    } else if (sym === "bathtub") {
      ctx.beginPath();
      ctx.ellipse(cx, cy, (maxX - minX) * 0.38, (maxY - minY) * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (sym === "rug") {
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(minX + 2, minY + 2, maxX - minX - 4, maxY - minY - 4);
      ctx.setLineDash([]);
    } else if (sym === "curtain") {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(minX + 4, minY + 2); ctx.lineTo(maxX - 4, minY + 2);
      ctx.stroke();
    } else if (sym === "circle") {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(3, (maxX - minX) / 2 - 2), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (sym === "picture") {
      ctx.strokeRect(minX + 2, minY + 2, maxX - minX - 4, maxY - minY - 4);
    } else if (sym === "tvConsole") {
      ctx.strokeRect(minX + 2, minY + 2, maxX - minX - 4, maxY - minY - 4);
      ctx.beginPath();
      ctx.moveTo(cx, minY + 2); ctx.lineTo(cx, maxY - 2);
      ctx.stroke();
    }
  },

  _dim(ctx, p1, p2, axis, off) {
    ctx.strokeStyle = "#888";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#333";
    ctx.font = "11px 'Microsoft YaHei'";
    const offPx = 26;
    if (axis === "X") {
      const y = p1[1] + offPx;
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p1[0], y);
      ctx.moveTo(p2[0], p2[1]); ctx.lineTo(p2[0], y);
      ctx.moveTo(p1[0], y); ctx.lineTo(p2[0], y);
      ctx.moveTo(p1[0], y - 4); ctx.lineTo(p1[0], y + 4);
      ctx.moveTo(p2[0], y - 4); ctx.lineTo(p2[0], y + 4);
      ctx.stroke();
    } else {
      const x = p1[0] - offPx;
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]); ctx.lineTo(x, p1[1]);
      ctx.moveTo(p2[0], p2[1]); ctx.lineTo(x, p2[1]);
      ctx.moveTo(x, p1[1]); ctx.lineTo(x, p2[1]);
      ctx.moveTo(x - 4, p1[1]); ctx.lineTo(x + 4, p1[1]);
      ctx.moveTo(x - 4, p2[1]); ctx.lineTo(x + 4, p2[1]);
      ctx.stroke();
    }
  },
};
