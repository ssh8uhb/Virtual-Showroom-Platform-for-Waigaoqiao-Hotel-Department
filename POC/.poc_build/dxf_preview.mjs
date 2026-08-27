import fs from "node:fs";

const path = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/导出文件/Test_001_平面图.dxf";
const outSvg = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/dxf_preview.svg";
const dxf = fs.readFileSync(path, "utf8").replace(/\r\n/g, "\n");

/* 解析 BLOCKS 段的块定义（块名 → 多段线点集） */
function blockDefs(text) {
  const blocks = {};
  const blkStart = text.indexOf("SECTION\n  2\nBLOCKS");
  const blkEnd = text.indexOf("ENDSEC", blkStart);
  const section = text.slice(blkStart, blkEnd);
  const parts = section.split("\n  0\nBLOCK\n").slice(1);
  for (const part of parts) {
    const name = /\n  2\n([^\n]+)/.exec(part);
    const poly = part.indexOf("LWPOLYLINE");
    if (!name || poly < 0) continue;
    const pts = [...part.slice(poly).matchAll(/\n 10\n([^\n]+)\n 20\n([^\n]+)\n/g)].map((m) => [+m[1], +m[2]]);
    blocks[name[1]] = pts;
  }
  return blocks;
}

/* 解析 ENTITIES 段的地面多段线与 INSERT */
function entities(text) {
  const s = text.indexOf("SECTION\n  2\nENTITIES");
  const e = text.indexOf("ENDSEC", s);
  const section = text.slice(s, e);
  const floors = [], inserts = [];
  for (const ch of section.split("\n  0\nLWPOLYLINE\n").slice(1)) {
    if (!ch.includes("GROUND")) continue;
    const pts = [...ch.matchAll(/\n 10\n([^\n]+)\n 20\n([^\n]+)\n/g)].map((m) => [+m[1], +m[2]]);
    if (pts.length) floors.push(pts);
  }
  for (const ch of section.split("\n  0\nINSERT\n").slice(1)) {
    const name = /\n  2\n([^\n]+)/.exec(ch);
    const x = /\n 10\n([^\n]+)/.exec(ch);
    const y = /\n 20\n([^\n]+)/.exec(ch);
    const rot = /\n 50\n([^\n]+)/.exec(ch);
    if (name && x && y) inserts.push({ name: name[1], x: +x[1], y: +y[1], rot: rot ? +rot[1] : 0 });
  }
  return { floors, inserts };
}

const blocks = blockDefs(dxf);
const { floors, inserts } = entities(dxf);

/* 计算范围 */
const xs = [], ys = [];
for (const f of floors) for (const p of f) { xs.push(p[0]); ys.push(p[1]); }
for (const i of inserts) {
  const b = blocks[i.name];
  if (!b) continue;
  const rad = (i.rot * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  for (const p of b) {
    xs.push(i.x + p[0] * cos - p[1] * sin);
    ys.push(i.y + p[0] * sin + p[1] * cos);
  }
}
const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
const W = maxX - minX || 1, H = maxY - minY || 1;
const scale = Math.min(1600 / W, 900 / H);
const tx = (x) => (x - minX) * scale + 20;
const ty = (y) => (maxY - y) * scale + 20;

const pathOf = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${tx(p[0]).toFixed(1)} ${ty(p[1]).toFixed(1)}`).join(" ") + " Z";
const localPath = (pts, rot) => {
  const rad = (rot * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  return pts.map((p, i) => {
    const x = p[0] * cos - p[1] * sin, y = p[0] * sin + p[1] * cos;
    return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ") + " Z";
};
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${(W * scale + 40).toFixed(0)}" height="${(H * scale + 40).toFixed(0)}" viewBox="0 0 ${(W * scale + 40).toFixed(0)} ${(H * scale + 40).toFixed(0)}">`;
svg += `<rect width="100%" height="100%" fill="#FAFAFA"/>`;
for (const f of floors) svg += `<path d="${pathOf(f)}" fill="rgba(24,144,255,0.18)" stroke="#1890FF" stroke-width="2"/>`;
for (const i of inserts) {
  const b = blocks[i.name];
  if (!b) continue;
  svg += `<g transform="translate(${tx(i.x).toFixed(1)} ${ty(i.y).toFixed(1)}) scale(${scale.toFixed(4)})"><path d="${localPath(b, -i.rot)}" fill="rgba(82,196,26,0.22)" stroke="#52C41A" stroke-width="1.5"/></g>`;
}
svg += "</svg>";
fs.writeFileSync(outSvg, svg, "utf8");
console.log(JSON.stringify({ blocks: Object.keys(blocks), floors: floors.length, inserts: inserts.length, bounds: [minX, minY, maxX, maxY] }, null, 2));
