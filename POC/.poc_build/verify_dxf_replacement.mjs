import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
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

async function exportDxf() {
  for (let i = 0; i < 3; i++) {
    await page.click('.nav-item:has-text("导出")');
    await page.waitForTimeout(600);
    const st = await page.evaluate(() => window.__POC_APP__.getState().activeTool);
    if (st === "export") break;
  }
  const btns = await page.evaluate(() => [...document.querySelectorAll(".panel-scroll button")].map((e) => e.innerText.trim()).filter(Boolean));
  if (!btns.some((t) => t.includes("CAD"))) {
    throw new Error("导出面板按钮异常: " + JSON.stringify(btns));
  }
  const dlPath = path.join(os.tmpdir(), `plan_${Date.now()}.dxf`);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.click('button:has-text("CAD")'),
  ]);
  await download.saveAs(dlPath);
  const dxf = fs.readFileSync(dlPath, "utf8").replace(/\r\n/g, "\n");
  fs.rmSync(dlPath, { force: true });
  return dxf;
}

function summarize(dxf) {
  const es = dxf.indexOf("SECTION\n  2\nENTITIES");
  const ee = dxf.indexOf("ENDSEC", es);
  const ents = dxf.slice(es, ee);
  const inserts = {};
  for (const ch of ents.split("\n  0\nINSERT\n").slice(1)) {
    const name = /\n  2\n([^\n]+)\n/.exec(ch);
    const x = /\n 10\n([^\n]+?)(?=\n|$)/.exec(ch);
    const y = /\n 20\n([^\n]+?)(?=\n|$)/.exec(ch);
    const rot = /\n 50\n([^\n]+?)(?=\n|$)/.exec(ch);
    if (name) {
      (inserts[name[1]] = inserts[name[1]] || []).push({
        x: x ? +x[1] : null,
        y: y ? +y[1] : null,
        rot: rot ? +rot[1] : null,
      });
    }
  }
  return Object.fromEntries(Object.entries(inserts).map(([k, v]) => [k, v]));
}

const before = summarize(await exportDxf());

// 替换硬垫椅子 #1 -> 木质椅子
await page.evaluate(() => window.__POC_APP__.replaceImportedModel("Component_25738004#1", "lib-wood-chair"));
await page.waitForTimeout(3000);

const repInfo = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const rep = st.importedModelReplacements["Component_25738004#1"];
  if (!rep) return null;
  const box = new THREE.Box3().setFromObject(rep.group);
  const ctr = box.getCenter(new THREE.Vector3());
  const q = new THREE.Quaternion();
  rep.group.matrixWorld.decompose(new THREE.Vector3(), q, new THREE.Vector3());
  const yawDeg = (new THREE.Euler().setFromQuaternion(q, "YXZ").y * 180) / Math.PI;
  return {
    libId: rep.libId,
    centerMM: [ctr.x * 1000, ctr.z * 1000].map((v) => +v.toFixed(1)),
    yawDeg: +yawDeg.toFixed(2),
  };
});

const after = summarize(await exportDxf());

const report = {
  before: {
    soft: before["CHAIR-SOFT"] ? before["CHAIR-SOFT"].length : 0,
    hard: before["CHAIR-HARD"] ? before["CHAIR-HARD"].length : 0,
    wood: before["CHAIR-WOOD"] ? before["CHAIR-WOOD"].length : 0,
    firstHard: before["CHAIR-HARD"] ? before["CHAIR-HARD"][0] : null,
  },
  repInfo,
  after: {
    soft: after["CHAIR-SOFT"] ? after["CHAIR-SOFT"].length : 0,
    hard: after["CHAIR-HARD"] ? after["CHAIR-HARD"].length : 0,
    wood: after["CHAIR-WOOD"] ? after["CHAIR-WOOD"].length : 0,
    woodInserts: after["CHAIR-WOOD"] || [],
  },
  errors: errors.slice(0, 8),
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
