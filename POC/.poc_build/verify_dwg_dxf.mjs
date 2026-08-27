import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const outFile = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/导出文件/Test_001_平面图.dxf";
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
await page.waitForTimeout(1500);

await page.click('.nav-item:has-text("导出")');
await page.waitForTimeout(400);

const dlPath = path.join(os.tmpdir(), "test001_plan.dxf");
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.click('button:has-text("CAD平面图")'),
]);
await download.saveAs(dlPath);
await page.waitForTimeout(800);

const dxf = fs.readFileSync(dlPath, "utf8").replace(/\r\n/g, "\n");
fs.copyFileSync(dlPath, outFile);
fs.copyFileSync(dlPath, "POC/.poc_build/Test_001_平面图.dxf");

const entitiesStart = dxf.indexOf("SECTION\n  2\nENTITIES");
const entitiesEnd = dxf.indexOf("ENDSEC", entitiesStart);
const entities = dxf.slice(entitiesStart, entitiesEnd);
const insertCount = (entities.match(/\n  0\nINSERT\n/g) || []).length;
const entityPolylines = (entities.match(/\n  0\nLWPOLYLINE\n/g) || []).length;
const blockNames = [...dxf.matchAll(/\n  0\nBLOCK\n(?:.|\n)*?\n  2\n([^\n]+)\n(?:.|\n)*?\n  0\nENDBLK\n/g)]
  .map((m) => m[1]).filter((n) => !n.startsWith("*"));

// block LINE entity counts
const blockLineCounts = {};
for (const m of dxf.matchAll(/\n  0\nBLOCK\n(?:.|\n)*?\n  2\n([^\n]+)\n(?:.|\n)*?\n  0\nENDBLK\n/g)) {
  const name = m[1];
  if (name.startsWith("*")) continue;
  blockLineCounts[name] = (m[0].match(/\n  0\nLINE\n/g) || []).length;
}

const inserts = {};
const insertChunks = entities.split("\n  0\nINSERT\n").slice(1);
for (const ch of insertChunks) {
  const name = /\n  2\n([^\n]+)\n/.exec(ch);
  const x = /\n 10\n([^\n]+)\n/.exec(ch);
  const y = /\n 20\n([^\n]+)\n/.exec(ch);
  const rot = /\n 50\n([^\n]+?)(?=\n|$)/.exec(ch);
  if (name && x && y) {
    (inserts[name[1]] = inserts[name[1]] || []).push({
      x: +x[1], y: +y[1], rot: rot ? +rot[1] : null,
    });
  }
}

const report = {
  fileName: download.suggestedFilename(),
  hasHeader: dxf.includes("AC1015"),
  hasEof: dxf.includes("  0\nEOF"),
  blockNames,
  blockLineCounts,
  insertCount,
  insertCounts: Object.fromEntries(Object.entries(inserts).map(([k, v]) => [k, v.length])),
  firstHardInsert: inserts["CHAIR-HARD"]?.[0],
  entityPolylines,
  savedToExportDir: fs.existsSync(outFile),
  errors: errors.slice(0, 8),
};
console.log(JSON.stringify(report, null, 2));
fs.rmSync(dlPath, { force: true });
await browser.close();
