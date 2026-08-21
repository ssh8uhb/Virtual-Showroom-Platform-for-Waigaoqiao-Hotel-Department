/* ============================================================
 * POC 实时渲染引擎（浏览器 Canvas 简化实现）
 * 生产环境将替换为 UE5 Pixel Streaming / 云端实时渲染；
 * 本实现保留一致的交互：漫游、缩放、点选、拖拽、实时更新。
 * ============================================================ */
window.POC = window.POC || {};

const V3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
};

function rotY(v, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}
function rotX(v, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * k));
  const b = Math.min(255, Math.round((n & 255) * k));
  return `rgb(${r},${g},${b})`;
}

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.scene = null;
    this.target = [2.75, 1.25, 1.6];
    this.yaw = -34;
    this.pitch = -21;
    this.dist = 9.5;
    this.fov = 1.15;
    this.selectedId = null;
    this.selectedSurface = null;
    this.hoverId = null;
    this.mode = "select"; // select | move
    this.showLabels = true;
    this.dragging = null; // {mode:'orbit'|'pan', x,y}
    this.moveItemId = null;
    this.onPick = null;
    this.onMove = null;
    this.onHover = null;
    this.onViewChange = null;
    this.faceCache = [];
    this._resize();
    window.addEventListener("resize", () => this._resize());
  }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.dpr = dpr;
  }

  setScene(scene) {
    this.scene = scene;
    const c = scene.room;
    this.target = [c.width / 2, c.height * 0.45, c.length / 2];
    this.dist = Math.hypot(c.width, c.length) * 1.25;
    this.select(null);
    this._resize();
  }

  setPreset(name) {
    if (name === "top") {
      this.yaw = 0; this.pitch = -89.4;
      const c = this.scene.room;
      this.target = [c.width / 2, 0, c.length / 2];
      this.dist = Math.max(c.width, c.length) * 2.4;
    } else if (name === "reset" || name === "perspective") {
      const c = this.scene.room;
      this.target = [c.width / 2, c.height * 0.45, c.length / 2];
      this.dist = Math.hypot(c.width, c.length) * 1.25;
      this.yaw = -34; this.pitch = -21;
    }
    if (this.onViewChange) this.onViewChange(name);
  }

  select(id) {
    this.selectedId = id;
    this._rebuild();
  }
  setSelectedSurface(part) {
    this.selectedSurface = part;
  }
  setLights(lights) {
    this.lights = lights;
  }
  setMode(m) { this.mode = m; this.moveItemId = null; }
  setShowLabels(v) { this.showLabels = v; }
  setHover(id) { this.hoverId = id; }

  /* ---------- 世界坐标 -> 屏幕坐标 ---------- */
  project(p) {
    const t = this.target;
    let v = V3.sub(p, t);
    v = rotY(v, -this.yaw);
    v = rotX(v, -this.pitch);
    v[2] += this.dist;
    const f = this.canvas.height * this.fov;
    return { x: this.canvas.width / 2 + (f * v[0]) / v[2], y: this.canvas.height / 2 - (f * v[1]) / v[2], z: v[2] };
  }

  /* 屏幕点 -> 世界平面 y=0 上的交点 */
  unprojectToFloor(sx, sy) {
    const t = this.target;
    const f = this.canvas.height * this.fov;
    // 与 project() 严格互逆：p = t + R^-1·(q - (0,0,dist))，q = k*q0
    const q0 = [(sx - this.canvas.width / 2) / f, (this.canvas.height / 2 - sy) / f, 1];
    const q0w = rotY(rotX(q0, this.pitch), this.yaw);
    const off = rotY(rotX([0, 0, this.dist], this.pitch), this.yaw);
    if (Math.abs(q0w[1]) < 1e-6) return null;
    const k = (off[1] - t[1]) / q0w[1];
    if (k <= 0) return null;
    return [
      t[0] + q0w[0] * k - off[0],
      t[1] + q0w[1] * k - off[1],
      t[2] + q0w[2] * k - off[2],
    ];
  }

  /* ---------- 场景几何 ---------- */
  _boxFaces(pts, color) {
    const f = [];
    const idx = [
      [0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3],
      [1, 5, 6, 2], [0, 1, 5, 4], [3, 2, 6, 7],
    ];
    const tri = [
      [0, 1, 2], [2, 3, 0],
    ];
    for (const q of idx) {
      const a = pts[q[0]], b = pts[q[1]], c = pts[q[2]], d = pts[q[3]];
      const n = V3.norm(cross3(V3.sub(b, a), V3.sub(c, a)));
      f.push({ pts: [a, b, c, d], tri: tri.map((t) => [q[t[0]], q[t[1]], q[t[2]]].map((i) => pts[i])), normal: n, color });
    }
    return f;
  }

  _addBox(faces, cx, cy, cz, hx, hy, hz, color) {
    const p = [
      [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
    ];
    faces.push(...this._boxFaces(p, color));
  }

  _itemLocalBoxes(it) {
    const comp = POC.data.getComponent(it.componentId);
    const size = POC.data.getSize(comp, it.sizeSeries);
    const m = comp.model;
    const W = size.W, L = size.L, H = size.H;
    const out = [];
    const add = (cx, cy, cz, hx, hy, hz, color) => out.push({ c: [cx, cy, cz], h: [hx, hy, hz], color });
    switch (m.type) {
      case "bed": {
        const bodyH = H * 0.42;
        add(0, bodyH / 2, 0, W / 2, bodyH / 2, L / 2, m.bodyColor);
        add(0, H * 0.82, 0, W / 2 - 0.05, H * 0.12, L / 2 - 0.05, m.accent || m.bodyColor);
        add(0, H * 0.45, -L / 2 - 0.03, W / 2 + 0.01, H * 0.45, 0.08, m.headColor);
        const pw = W * 0.42, pd = size.pillow || 0.08;
        add(-W * 0.26, H * 0.62, -L / 2 + pd, pw / 2, H * 0.08, pd, "#F5F2EB");
        add(W * 0.26, H * 0.62, -L / 2 + pd, pw / 2, H * 0.08, pd, "#F5F2EB");
        add(0, H * 0.55, 0, W / 2 - 0.12, H * 0.06, L / 2 - 0.15, "#E9E2D4");
        break;
      }
      case "sofa": {
        add(0, H * 0.28, 0, W / 2, H * 0.28, L / 2, m.seat);
        add(0, H * 0.62, -L / 2 + 0.08, W / 2, H * 0.2, 0.1, m.cushion);
        add(-W / 2 - 0.05, H * 0.42, 0.05, 0.09, H * 0.42, L / 2 - 0.12, m.seat);
        add(W / 2 + 0.05, H * 0.42, 0.05, 0.09, H * 0.42, L / 2 - 0.12, m.seat);
        add(0, H * 0.12, 0, W / 2 - 0.06, H * 0.12, L / 2 - 0.08, m.wood || "#5B4B3B");
        break;
      }
      case "sofaCorner": {
        add(0, H * 0.3, -L / 4, W / 2, H * 0.3, L / 4, m.seat);
        add(0, H * 0.3, L / 4, W / 4, H * 0.3, L / 4, m.seat);
        add(W / 4, H * 0.3, 0, W / 4, H * 0.3, L / 4, m.seat);
        add(0, H * 0.62, -L / 2 + 0.08, W / 2 - 0.08, H * 0.2, 0.1, m.cushion);
        add(-W / 2 - 0.04, H * 0.45, -L / 4, 0.09, H * 0.45, L / 4, m.seat);
        break;
      }
      case "table": {
        add(0, m.h - 0.02, 0, W / 2, 0.03, L / 2, m.top);
        const e = 0.05;
        for (const sx of [-1, 1]) for (const sz of [-1, 1])
          add(sx * (W / 2 - e), (m.h - 0.03) / 2, sz * (L / 2 - e), 0.025, (m.h - 0.03) / 2, 0.025, m.leg);
        break;
      }
      case "desk": {
        add(0, m.h - 0.02, 0, W / 2, 0.025, L / 2, m.top);
        add(-W / 2 + 0.03, (m.h - 0.03) / 2, 0, 0.025, (m.h - 0.03) / 2, L / 2 - 0.05, m.leg);
        add(W / 2 - 0.03, (m.h - 0.03) / 2, 0, 0.025, (m.h - 0.03) / 2, L / 2 - 0.05, m.leg);
        add(0, m.h * 0.42, L / 2 - 0.03, W / 2 - 0.08, m.h * 0.16, 0.03, m.drawer);
        break;
      }
      case "chair": {
        add(0, H * 0.24, 0, W / 2 - 0.03, 0.05, L / 2 - 0.05, m.seat);
        add(0, H * 0.6, -L / 2 + 0.05, W / 2 - 0.04, H * 0.4, 0.05, m.back);
        const e = 0.05;
        for (const sx of [-1, 1]) for (const sz of [-1, 1])
          add(sx * (W / 2 - 0.1), 0.2, sz * (L / 2 - 0.08), 0.018, 0.2, 0.018, m.leg);
        break;
      }
      case "wardrobe": {
        add(0, H / 2, 0, W / 2, H / 2, L / 2, m.body);
        add(0, H / 2, L / 2 + 0.01, W / 2 - 0.03, H / 2 - 0.03, 0.02, m.door);
        add(-W * 0.22, H / 2, L / 2 + 0.045, 0.015, H * 0.18, 0.01, m.handle);
        add(W * 0.22, H / 2, L / 2 + 0.045, 0.015, H * 0.18, 0.01, m.handle);
        break;
      }
      case "nightstand": {
        add(0, H / 2, 0, W / 2, H / 2, L / 2, m.body);
        add(0, H - 0.015, 0, W / 2 + 0.01, 0.015, L / 2 + 0.01, m.top);
        add(0, H * 0.48, L / 2 - 0.02, W * 0.18, H * 0.1, 0.02, m.leg || m.body);
        break;
      }
      case "tvConsole": {
        add(0, H / 2, 0, W / 2, H / 2, L / 2, m.body);
        add(0, H - 0.01, 0, W / 2 + 0.015, 0.01, L / 2 + 0.015, m.top);
        const tvH = H * 1.7, tvW = W * 0.72, tvT = 0.05;
        add(0, H + tvH / 2 - 0.06, -L / 2 + tvT / 2, tvW / 2, tvH / 2, tvT / 2, m.tv);
        add(0, H + tvH * 0.95, -L / 2 + tvT / 2, tvW * 0.52, tvH * 0.18, tvT / 2 + 0.01, m.tvFrame);
        break;
      }
      case "toilet": {
        add(0, H * 0.3, L * 0.18, W / 2, H * 0.3, L * 0.28, m.body);
        add(0, H * 0.62, -L / 2 + 0.09, W / 2 + 0.02, H * 0.32, 0.1, m.tank);
        add(0, H * 0.52, L * 0.06, W / 2 - 0.06, 0.04, L * 0.16, m.seat);
        add(0, H * 0.44, L * 0.2, W / 2 - 0.02, H * 0.14, L * 0.2, m.body);
        break;
      }
      case "basin": {
        add(0, H * 0.45, 0, W / 2, H * 0.45, L / 2, m.body);
        add(0, H - 0.03, 0, W / 2 - 0.03, 0.03, L / 2 - 0.03, m.rim);
        add(0, H * 0.32, 0, W * 0.2, H * 0.32, L * 0.16, m.leg);
        add(0, H - 0.05, -L / 4, W * 0.12, 0.05, L * 0.22, "#BBD3E0");
        break;
      }
      case "shower": {
        add(0, 0.02, 0, W / 2, 0.02, L / 2, m.base);
        add(0, H / 2, -L / 2 + 0.02, W / 2, H / 2, 0.02, m.glass);
        add(-W / 2 + 0.02, H / 2, 0, 0.02, H / 2, L / 2, m.glass);
        add(W / 2 - 0.02, H / 2, 0, 0.02, H / 2, L / 2, m.glass);
        add(0, H - 0.01, 0, W / 2 - 0.04, 0.01, L / 2 - 0.04, m.frame);
        break;
      }
      case "bathtub": {
        add(0, H * 0.45, 0, W / 2, H * 0.45, L / 2, m.body);
        add(0, H - 0.04, 0, W / 2 + 0.02, 0.04, L / 2 + 0.02, m.rim);
        add(0, H * 0.38, 0, W / 2 - 0.12, H * 0.34, L / 2 - 0.12, m.inner);
        break;
      }
      case "rug": {
        add(0, H / 2, 0, W / 2, H / 2, L / 2, m.color);
        add(0, H / 2 + 0.002, 0, W / 2 - 0.08, 0.002, L / 2 - 0.08, m.border);
        break;
      }
      case "curtain": {
        const span = L;
        const panels = 3;
        for (let i = 0; i < panels; i++) {
          const px = -span / 2 + ((i + 0.5) * span) / panels;
          add(px, H / 2, 0, span / panels / 2 - 0.02, H / 2, 0.035, i % 2 ? m.color : m.sheer);
        }
        add(0, H - 0.03, 0, span / 2 + 0.04, 0.035, 0.05, "#6B5B4B");
        break;
      }
      case "lampFloor": {
        add(0, 0.015, 0, 0.16, 0.015, 0.16, "#3D3A36");
        add(0, H * 0.55, 0, 0.02, H * 0.55, 0.02, m.pole);
        add(0, H * 0.86, 0, W / 2, H * 0.14, W / 2, m.shade);
        add(0, H * 0.86, 0, W / 2 - 0.03, H * 0.1, W / 2 - 0.03, m.glow);
        break;
      }
      case "lampPendant": {
        add(0, -H * 0.62, 0, 0.015, H * 0.62, 0.015, m.rod);
        add(0, -H, 0, W / 2, H * 0.38, W / 2, m.shade);
        add(0, -H * 0.92, 0, W / 2 - 0.04, H * 0.28, W / 2 - 0.04, m.glow);
        break;
      }
      case "picture": {
        add(0, 0, 0, W / 2, H / 2, 0.012, m.frame);
        add(0, 0, 0.012, W / 2 - 0.04, H / 2 - 0.04, 0.006, m.canvas);
        add(0, -H * 0.2, 0.018, W * 0.12, H * 0.18, 0.004, m.art);
        break;
      }
      case "plant": {
        add(0, 0.18, 0, W * 0.32, 0.18, W * 0.32, m.pot);
        add(0, 0.52, 0, W * 0.2, 0.16, W * 0.2, "#6E5844");
        add(0, 0.85, 0, W * 0.5, 0.3, W * 0.5, m.leaf);
        add(0, 1.1, 0, W * 0.34, 0.22, W * 0.34, m.leaf2);
        break;
      }
      case "finish":
        break;
    }
    return out;
  }

  _itemFaces(it) {
    const comp = POC.data.getComponent(it.componentId);
    if (comp.model.type === "finish") return [];
    const faces = [];
    const boxes = this._itemLocalBoxes(it);
    for (const b of boxes) {
      const c = rotY(b.c, it.rotY || 0);
      const cx = it.pos.x + c[0], cy = it.pos.y + c[1], cz = it.pos.z + c[2];
      // 旋转后的半长
      const a = ((it.rotY || 0) * Math.PI) / 180;
      const hx = Math.abs(b.h[0] * Math.cos(a)) + Math.abs(b.h[2] * Math.sin(a));
      const hz = Math.abs(b.h[0] * Math.sin(a)) + Math.abs(b.h[2] * Math.cos(a));
      this._addBox(faces, cx, cy, cz, hx, b.h[1], hz, b.color);
    }
    return faces;
  }

  _roomFaces() {
    const c = this.scene.room;
    const fl = POC.data.getComponent(this.scene.finishes.floor).model.tex;
    const wl = POC.data.getComponent(this.scene.finishes.wall).model.tex;
    const cl = POC.data.getComponent(this.scene.finishes.ceiling).model.tex;
    const faces = [];
    const L = c.length, W = c.width, H = c.height;
    faces.push(
      ...this._boxFaces(boxPts(W / 2, -0.01, L / 2, W / 2, 0.01, L / 2), POC.data.texLibrary[fl].base).map((x) => (x.isRoom = true, x.roomPart = "floor", x)),
      ...this._boxFaces(boxPts(W / 2, H + 0.01, L / 2, W / 2, 0.01, L / 2), POC.data.texLibrary[cl].base).map((x) => (x.isRoom = true, x.roomPart = "ceiling", x)),
      ...this._boxFaces(boxPts(W / 2, H / 2, 0, W / 2, H / 2, 0.01), POC.data.texLibrary[wl].base).map((x) => (x.isRoom = true, x.roomPart = "wall", x)),
      ...this._boxFaces(boxPts(W / 2, H / 2, L, W / 2, H / 2, 0.01), POC.data.texLibrary[wl].base).map((x) => (x.isRoom = true, x.roomPart = "wall", x)),
      ...this._boxFaces(boxPts(0, H / 2, L / 2, 0.01, H / 2, L / 2), POC.data.texLibrary[wl].base).map((x) => (x.isRoom = true, x.roomPart = "wall", x)),
      ...this._boxFaces(boxPts(W, H / 2, L / 2, 0.01, H / 2, L / 2), POC.data.texLibrary[wl].base).map((x) => (x.isRoom = true, x.roomPart = "wall", x)),
    );
    // 窗（zmax 墙）：亮色窗面 + 窗台
    const win = c.window;
    const wx = win.x, ww = win.w, wh = win.h, ws = win.sill;
    this._addBox(faces, wx, ws + wh / 2, L + 0.012, ww / 2, wh / 2, 0.006, "#9FC9DE");
    this._addBox(faces, wx, ws - 0.02, L + 0.012, ww / 2 + 0.04, 0.02, 0.02, "#D8D3C8");
    // 门（xmax 墙）
    const dr = c.door;
    this._addBox(faces, W + 0.012, dr.h / 2, dr.z, 0.005, dr.h / 2, dr.w / 2, "#7C6B55");
    return faces;
  }

  _rebuild() {
    if (!this.scene) return;
    const faces = [];
    faces.push(...this._roomFaces());
    for (const it of this.scene.items) {
      const fs = this._itemFaces(it);
      fs.forEach((f) => { f.itemId = it.id; f.isRoom = false; });
      faces.push(...fs);
    }
    this.faceCache = faces;
  }

  _roomTex() {
    return {
      floor: this.scene.finishes.floor,
      wall: this.scene.finishes.wall,
      ceiling: this.scene.finishes.ceiling,
    };
  }

  /* ---------- 绘制 ---------- */
  render() {
    const ctx = this.ctx;
    const c = this.scene ? this.scene.room : null;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
    // 背景
    const g = ctx.createLinearGradient(0, 0, 0, this.canvas.height / this.dpr);
    g.addColorStop(0, "#EEF2F7");
    g.addColorStop(1, "#F8FAFD");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.canvas.width / this.dpr, this.canvas.height / this.dpr);
    if (!this.scene) { ctx.restore(); return; }

    const light = V3.norm([0.5, 0.75, 0.35]);
    // 相机空间 z 升序 = 先画远处
    const visible = this.faceCache
      .map((f) => {
        const sp = f.pts.map((p) => this.project(p));
        const avgZ = sp.reduce((s, q) => s + q.z, 0) / 4;
        return { f, sp, avgZ };
      })
      .filter((o) => o.avgZ > 0.1)
      .sort((a, b) => a.avgZ - b.avgZ);

    for (const { f, sp } of visible) {
      const k = 0.5 + 0.5 * Math.max(0, V3.dot(f.normal, light));
      const amb = this.lights
        ? (this.lights.ambient.on ? 0.42 + 0.58 * Math.min(1, this.lights.ambient.lux / 500) : 0.16)
        : 0.85;
      const kk = Math.min(1.05, k * amb);
      const isSel = f.itemId === this.selectedId;
      const isSurfSel = f.isRoom && f.roomPart === this.selectedSurface;
      const isHov = f.itemId === this.hoverId && !isSel;
      ctx.beginPath();
      ctx.moveTo(sp[0].x, sp[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(sp[i].x, sp[i].y);
      ctx.closePath();
      let patterned = false;
      if (f.isRoom) {
        const texKey = f.roomPart === "floor" ? this._roomTex().floor : f.roomPart === "ceiling" ? this._roomTex().ceiling : this._roomTex().wall;
        const tex = POC.data.texLibrary[texKey];
        if (tex && tex.kind !== "paint") {
          const pat = this._makePattern(tex);
          if (pat) {
            ctx.fillStyle = pat;
            ctx.fill();
            ctx.fillStyle = `rgba(8,14,26,${0.42 * (1 - kk)})`;
            ctx.fill();
            patterned = true;
          }
        }
      }
      if (!patterned) {
        ctx.fillStyle = shade(f.color, kk);
        ctx.fill();
      }
      ctx.strokeStyle = isSel || isSurfSel ? "#38BDF8" : isHov ? "rgba(56,189,248,.65)" : "rgba(15,23,42,.35)";
      ctx.lineWidth = isSel || isSurfSel ? 2.4 : isHov ? 1.6 : 0.6;
      ctx.stroke();
      if (isSel || isSurfSel) {
        ctx.fillStyle = "rgba(56,189,248,.12)";
        ctx.fill();
      }
    }

    if (this.lights) this._drawLighting();
    if (this.showLabels) this._drawLabels(visible);
    ctx.restore();
  }

  _drawLighting() {
    const ctx = this.ctx;
    const W = this.canvas.width / this.dpr, H = this.canvas.height / this.dpr;
    const amb = this.lights.ambient;
    if (amb.on) {
      const rgb = kelvinRGB(amb.kelvin);
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.055)`;
      ctx.fillRect(0, 0, W, H);
      const dim = Math.max(0, 1 - amb.lux / 500);
      if (dim > 0.01) {
        ctx.fillStyle = `rgba(0,0,0,${(0.3 * dim).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }
    } else {
      ctx.fillStyle = "rgba(2,6,14,.55)";
      ctx.fillRect(0, 0, W, H);
    }
    for (const lamp of this.lights.lamps) {
      if (!lamp.on) continue;
      const p = this.project(lamp.pos);
      if (p.z <= 0.2) continue;
      const rgb = kelvinRGB(lamp.kelvin);
      const radius = 36 + 95 * Math.min(1, lamp.lux / 400);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      g.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.32)`);
      g.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _patternCache = {};
  _makePattern(tex) {
    if (this._patternCache[tex.name]) return this._patternCache[tex.name];
    const cv = document.createElement("canvas");
    cv.width = 64; cv.height = 64;
    const g = cv.getContext("2d");
    g.fillStyle = tex.base;
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = tex.line;
    if (tex.kind === "wood") {
      g.lineWidth = 2;
      for (let y = 4; y < 64; y += 12) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(64, y + (y % 24 === 0 ? 6 : -3)); g.stroke();
      }
    } else if (tex.kind === "stone") {
      g.lineWidth = 1;
      g.strokeRect(0.5, 0.5, 31, 31); g.strokeRect(32.5, 0.5, 31, 31);
      g.strokeRect(0.5, 32.5, 31, 31); g.strokeRect(32.5, 32.5, 31, 31);
    } else if (tex.kind === "fabric") {
      for (let i = 0; i < 240; i++) {
        g.fillStyle = `rgba(120,110,100,${0.08 + Math.random() * 0.12})`;
        g.fillRect(Math.random() * 64, Math.random() * 64, 1.5, 1.5);
      }
    }
    this._patternCache[tex.name] = g.createPattern(cv, "repeat");
    return this._patternCache[tex.name];
  }

  _drawLabels(visible) {
    const ctx = this.ctx;
    const comps = new Map(this.scene.items.map((it) => [it.id, it]));
    const centers = [];
    for (const it of this.scene.items) {
      const comp = POC.data.getComponent(it.componentId);
      const size = POC.data.getSize(comp, it.sizeSeries);
      const labelH = comp.model.type === "lampPendant" ? 0 : comp.model.type === "finish" ? 0.3 : size.H;
      const top = this.project([it.pos.x, it.pos.y + labelH, it.pos.z]);
      if (top.z > 0.2) centers.push({ it, comp, top });
    }
    centers.sort((a, b) => b.top.z - a.top.z);
    ctx.font = "11px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    for (const { it, comp, top } of centers) {
      const isSel = it.id === this.selectedId;
      const isHov = it.id === this.hoverId;
      const label = `${comp.name}${comp.sizeSeries[it.sizeSeries] ? "·" + comp.sizeSeries[it.sizeSeries].name : ""}`;
      const w = Math.min(150, ctx.measureText(label).width + 14);
      const y = Math.max(18, top.y - 8);
      ctx.fillStyle = isSel ? "rgba(56,189,248,.95)" : isHov ? "rgba(56,189,248,.7)" : "rgba(15,23,42,.62)";
      ctx.beginPath();
      ctx.roundRect(top.x - w / 2, y - 14, w, 18, 5);
      ctx.fill();
      ctx.strokeStyle = isSel ? "#38BDF8" : "rgba(148,163,184,.5)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#E2E8F0";
      ctx.fillText(label, top.x, y);
      ctx.strokeStyle = "rgba(148,163,184,.6)";
      ctx.beginPath();
      ctx.moveTo(top.x, y - 14);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
    }
  }

  /* ---------- 交互 ---------- */
  _pick(mx, my) {
    const dpr = this.dpr;
    const sx = mx * dpr, sy = my * dpr;
    let best = null, bestZ = Infinity;
    const triHit = (p0, p1, p2) => {
      const v0x = p1.x - p0.x, v0y = p1.y - p0.y;
      const v1x = p2.x - p0.x, v1y = p2.y - p0.y;
      const v2x = sx - p0.x, v2y = sy - p0.y;
      const den = v0x * v1y - v0y * v1x;
      if (Math.abs(den) < 1e-9) return false;
      const a = (v2x * v1y - v2y * v1x) / den;
      const b = (v0x * v2y - v0y * v2x) / den;
      return a >= 0 && b >= 0 && a + b <= 1;
    };
    for (const f of this.faceCache) {
      if (f.itemId == null) continue;
      const sp = f.pts.map((p) => this.project(p));
      if (sp.some((q) => q.z <= 0.1)) continue;
      for (const t of f.tri) {
        const t0 = this.project(t[0]), t1 = this.project(t[1]), t2 = this.project(t[2]);
        if (triHit(t0, t1, t2)) {
          const z = (t0.z + t1.z + t2.z) / 3;
          if (z < bestZ) { bestZ = z; best = f.itemId; }
          break;
        }
      }
    }
    // 未命中构件时，允许点选墙面/地面/顶面
    if (best == null) {
      for (const f of this.faceCache) {
        if (!f.isRoom || !f.roomPart) continue;
        const sp = f.pts.map((p) => this.project(p));
        if (sp.some((q) => q.z <= 0.1)) continue;
        for (const t of f.tri) {
          const t0 = this.project(t[0]), t1 = this.project(t[1]), t2 = this.project(t[2]);
          if (triHit(t0, t1, t2)) {
            const z = (t0.z + t1.z + t2.z) / 3;
            if (z < bestZ) { bestZ = z; best = `__${f.roomPart}`; }
            break;
          }
        }
      }
    }
    return best;
  }

  onMouseDown(e) {
    const r = this.canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    this._down = { mx, my, yaw: this.yaw, pitch: this.pitch, dist: this.dist, target: [...this.target] };
    if (this.mode === "move" && e.button === 0) {
      const id = this._pick(mx, my);
      if (id) {
        this.moveItemId = id;
        this.select(id);
        this.dragging = { mode: "move", mx, my };
        this.canvas.style.cursor = "grabbing";
        return;
      }
    }
    this.dragging = { mode: e.button === 2 || e.shiftKey ? "pan" : "orbit", mx, my };
    this.canvas.classList.add("dragging");
  }

  onMouseMove(e) {
    const r = this.canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (!this.dragging) {
      const id = this._pick(mx, my);
      if (id !== this.hoverId) {
        this.hoverId = id;
        if (this.onHover) this.onHover(id, mx, my);
      }
      return;
    }
    const d = this._down;
    const dx = mx - d.mx, dy = my - d.my;
    if (this.dragging.mode === "orbit") {
      this.yaw = d.yaw - dx * 0.35;
      this.pitch = Math.max(-88, Math.min(28, d.pitch + dy * 0.25));
    } else if (this.dragging.mode === "pan") {
      const k = this.dist / 900;
      const right = rotY([1, 0, 0], this.yaw);
      const up = rotY(rotX([0, 1, 0], this.pitch), this.yaw);
      this.target = [
        d.target[0] - right[0] * dx * k - up[0] * dy * k,
        d.target[1] - right[1] * dx * k - up[1] * dy * k,
        d.target[2] - right[2] * dx * k - up[2] * dy * k,
      ];
    } else if (this.dragging.mode === "move" && this.moveItemId) {
      const hit = this.unprojectToFloor(mx, my);
      if (hit && this.onMove) this.onMove(this.moveItemId, hit);
    }
  }

  onMouseUp(e) {
    const r = this.canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (this.dragging && this.dragging.mode === "orbit" && this.mode === "select" &&
        Math.abs(mx - this._down.mx) < 4 && Math.abs(my - this._down.my) < 4) {
      const id = this._pick(mx, my);
      if (this.onPick) this.onPick(id);
    }
    this.dragging = null;
    this.moveItemId = null;
    this.canvas.classList.remove("dragging");
    this.canvas.style.cursor = "";
  }

  onWheel(e) {
    e.preventDefault();
    this.dist = Math.max(2.5, Math.min(45, this.dist * (1 + e.deltaY * 0.0012)));
  }

  update() {
    this.render();
  }
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function kelvinRGB(kelvin) {
  const k = Math.max(1000, Math.min(12000, kelvin)) / 100;
  let r, g, b;
  if (k <= 66) {
    r = 255;
    g = Math.min(255, 99.47 * Math.log(k) - 161.12);
    b = k <= 19 ? 0 : Math.min(255, 138.52 * Math.log(k - 10) - 305.04);
  } else {
    r = Math.min(255, 329.7 * Math.pow(k - 60, -0.133));
    g = Math.min(255, 288.12 * Math.pow(k - 60, -0.1155));
    b = 255;
  }
  return { r: Math.max(0, Math.round(r)), g: Math.max(0, Math.round(g)), b: Math.max(0, Math.round(b)) };
}

function boxPts(cx, cy, cz, hx, hy, hz) {
  return [
    [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
    [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
    [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
    [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz],
  ];
}

POC.Renderer = Renderer;
