import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  acceptDownloads: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 120; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);

const report = {};
await page.click('.nav-item:has-text("文件")');
await page.waitForTimeout(400);
report.panel = await page.evaluate(() => ({
  buttons: [...document.querySelectorAll(".panel-scroll button")].map((e) => e.innerText.trim()).filter(Boolean),
  onlyTwo: [...document.querySelectorAll(".panel-scroll button")].map((e) => e.innerText.trim()).filter(Boolean).length === 2,
}));

const dlPath = path.join(os.tmpdir(), "test001_plan.dxf");
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.click('button:has-text("CAD平面图")'),
]);
await download.saveAs(dlPath);
report.fileName = download.suggestedFilename();
const dxf = fs.readFileSync(dlPath, "utf8").replace(/\r\n/g, "\n");
fs.copyFileSync(dlPath, path.join(dir, "Test_001_平面图.dxf"));

/* 算量算价清单 → Excel(xlsx) 下载 */
const qtoPath = path.join(os.tmpdir(), "test001_qto.xlsx");
const [dl2] = await Promise.all([
  page.waitForEvent("download"),
  page.click('button:has-text("算量算价清单")'),
]);
await dl2.saveAs(qtoPath);
const qtoBuf = fs.readFileSync(qtoPath);
report.qto = {
  fileName: dl2.suggestedFilename(),
  isXlsx: qtoBuf[0] === 0x50 && qtoBuf[1] === 0x4b && qtoBuf[2] === 0x03 && qtoBuf[3] === 0x04,
  size: qtoBuf.length,
};
fs.rmSync(qtoPath, { force: true });

/* 结构统计 */
const entitiesStart = dxf.indexOf("SECTION\n  2\nENTITIES");
const entitiesEnd = dxf.indexOf("ENDSEC", entitiesStart);
const entities = dxf.slice(entitiesStart, entitiesEnd);
const insertCount = (entities.match(/\n  0\nINSERT\n/g) || []).length;
const entityPolylines = (entities.match(/\n  0\nLWPOLYLINE\n/g) || []).length;
const blockNames = [...dxf.matchAll(/\n  0\nBLOCK\n(?:.|\n)*?\n  2\n([^\n]+)\n(?:.|\n)*?\n  0\nENDBLK\n/g)]
  .map((m) => m[1]).filter((n) => !n.startsWith("*"));
const blockLineCounts = {};
for (const m of dxf.matchAll(/\n  0\nBLOCK\n(?:.|\n)*?\n  2\n([^\n]+)\n(?:.|\n)*?\n  0\nENDBLK\n/g)) {
  const name = m[1];
  if (name.startsWith("*")) continue;
  blockLineCounts[name] = (m[0].match(/\n  0\nLINE\n/g) || []).length;
}
const insUnits = /9\n\$INSUNITS\n 70\n(\d+)/.exec(dxf);

report.structure = {
  hasHeader: dxf.includes("AC1015"),
  hasEof: dxf.includes("  0\nEOF"),
  insUnits: insUnits ? +insUnits[1] : null,
  blockNames,
  blockLineCounts,
  insertCount,
  entityPolylines,
  hasGroundLayer: dxf.includes("GROUND"),
};

/* 坐标与 manifest 一致性：硬垫椅子第一个实例、拼花地板第一个实例 */
report.coords = await page.evaluate(() => {
  const m = null; // 无需 manifest，直接读取场景世界坐标（mm）
  const api = window.__POC_APP__.threeApi;
  const st = window.__POC_APP__.getState();
  api.gltfRoot.updateWorldMatrix(true, false);
  const cat = window.__POC_APP__.buildModelCatalog();
  const fin = window.__POC_APP__.buildFinishCatalog();
  const chair = cat.find((c) => c.key === "家具_桌椅组合_硬垫椅子").instances[0];
  const floor = fin.find((c) => c.defName === "墙顶地_地面_拼花地板").instances[0];
  const wp = new THREE.Vector3();
  chair.group.matrixWorld.decompose(wp, new THREE.Quaternion(), new THREE.Vector3());
  const box = new THREE.Box3().setFromObject(floor.group);
  return {
    chair: { x: +(wp.x * 1000).toFixed(2), z: +(wp.z * 1000).toFixed(2) },
    floorBox: {
      minX: +(box.min.x * 1000).toFixed(1), minZ: +(box.min.z * 1000).toFixed(1),
      maxX: +(box.max.x * 1000).toFixed(1), maxZ: +(box.max.z * 1000).toFixed(1),
    },
  };
});

/* DXF 中解析 INSERT 坐标（块名 → 位置列表） */
const inserts = {};
const entSection = dxf.slice(dxf.indexOf("SECTION\n  2\nENTITIES") + 1, dxf.indexOf("ENDSEC", dxf.indexOf("SECTION\n  2\nENTITIES")));
const insertChunks = entSection.split("\n  0\nINSERT\n").slice(1);
for (const ch of insertChunks) {
  const name = /\n  2\n([^\n]+)\n/.exec(ch);
  const x = /\n 10\n([^\n]+)\n/.exec(ch);
  const y = /\n 20\n([^\n]+)\n/.exec(ch);
  const rot = /\n 50\n([^\n]+?)(?=\n|$)/.exec(ch);
  if (name && x && y) {
    (inserts[name[1]] = inserts[name[1]] || []).push({ x: +x[1], y: +y[1], rot: rot ? +rot[1] : null });
  }
}
report.inserts = Object.fromEntries(Object.entries(inserts).map(([k, v]) => [k, v.length]));
const chairInserts = inserts["CHAIR-HARD"] || [];
if (chairInserts.length) {
  const first = chairInserts[0];
  report.coordMatch = Math.abs(first.x - report.coords.chair.x) < 1 && Math.abs(first.y - report.coords.chair.z) < 1;
  report.rotMatch = first.rot != null && Math.abs(first.rot - 270.1) < 0.5;
} else {
  report.coordMatch = false;
  report.rotMatch = false;
}
report.blockLinesOk = report.structure.blockLineCounts["CHAIR-SOFT"] > 200
  && report.structure.blockLineCounts["CHAIR-HARD"] > 200
  && report.structure.blockLineCounts["CHAIR-WOOD"] > 50;

/* 地面轮廓包围盒与场景一致 */
const floorPolylines = entSection.split("\n  0\nLWPOLYLINE\n").slice(1).filter((c) => c.includes("GROUND"));
report.floorCount = floorPolylines.length;
const fp = floorPolylines[0];
if (fp) {
  const xs = [], ys = [];
  const verts = [...fp.matchAll(/\n 10\n([^\n]+)\n 20\n([^\n]+)\n/g)];
  for (const vm of verts) { xs.push(+vm[1]); ys.push(+vm[2]); }
  const loX = Math.min(...xs), hiX = Math.max(...xs), loY = Math.min(...ys), hiY = Math.max(...ys);
  report.floorBoxMatch = Math.abs(loX - report.coords.floorBox.minX) < 5
    && Math.abs(hiX - report.coords.floorBox.maxX) < 5
    && Math.abs(loY - report.coords.floorBox.minZ) < 5
    && Math.abs(hiY - report.coords.floorBox.maxZ) < 5;
}

report.errors = errors.slice(0, 8);
console.log(JSON.stringify(report, null, 2));
fs.rmSync(dlPath, { force: true });
await browser.close();
