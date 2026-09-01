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

/* 1. 文件面板结构：按钮并排、无版本管理卡片 */
await page.click('.nav-item:has-text("文件")');
await page.waitForTimeout(500);
const panel = await page.evaluate(() => {
  const cardTitles = [...document.querySelectorAll(".panel-scroll .ant-card .ant-card-head-title")].map((e) => e.textContent);
  const openBtn = [...document.querySelectorAll(".panel-scroll button")].find((e) => (e.innerText || "").includes("打开文件"));
  const saveBtn = [...document.querySelectorAll(".panel-scroll button")].find((e) => (e.innerText || "").includes("保存文件"));
  const openRect = openBtn ? openBtn.getBoundingClientRect() : null;
  const saveRect = saveBtn ? saveBtn.getBoundingClientRect() : null;
  const viewportText = document.getElementById("viewport3d") ? document.getElementById("viewport3d").innerText : "";
  return {
    cardTitles,
    sideBySide: !!(openRect && saveRect && Math.abs(openRect.top - saveRect.top) < 2),
    noVersionCard: !cardTitles.includes("版本管理"),
    noOverlayText: !viewportText.includes("已导入模型") && !viewportText.includes("返回示例场景") && !viewportText.includes("拖拽旋转"),
    fileButtons: [...document.querySelectorAll(".panel-scroll button")].map((e) => (e.innerText || "").trim()).filter((t) => t === "打开文件" || t === "保存文件"),
  };
});

/* 2. 制造当前状态差异：替换硬垫 #1 -> 木质 */
await page.evaluate(() => window.__POC_APP__.replaceImportedModel("Component_25738004#1", "lib-wood-chair"));
await page.waitForTimeout(3500);

/* 3. 点击保存文件，捕获 GLB 下载 */
const dlPath = path.join(os.tmpdir(), "saved_copy.glb");
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.click('button:has-text("保存文件")'),
]);
await download.saveAs(dlPath);
const st = fs.statSync(dlPath);
const fd = fs.openSync(dlPath, "r");
const head = Buffer.alloc(8);
fs.readSync(fd, head, 0, 8, 0);
fs.closeSync(fd);
const isGlb = head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46;

/* 4. 重新打开副本：应自动套用默认视角（效果图角度），且尺寸不重复缩放 */
await page.setInputFiles(".glb-upload input[type=file]", dlPath);
let imported = false;
for (let i = 0; i < 60; i++) {
  const nm = await page.evaluate(() => window.__POC_APP__.getState().importedModel && window.__POC_APP__.getState().importedModel.name);
  if (nm && nm === "saved_copy.glb") { imported = true; break; }
  await page.waitForTimeout(500);
}
await page.waitForTimeout(2500);

const after = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  const st2 = window.__POC_APP__.getState();
  const cat = window.__POC_APP__.buildModelCatalog();
  const wood = cat.find((c) => c.key === "家具_座椅组合_木质椅子");
  let woodSize = null;
  if (wood && wood.instances.length) {
    const box = new THREE.Box3().setFromObject(wood.instances[0].group);
    const s = box.getSize(new THREE.Vector3());
    woodSize = [s.x, s.z].map((v) => +(v * 1000).toFixed(0));
  }
  return {
    mode: st2.renderMode,
    importedName: st2.importedModel ? st2.importedModel.name : null,
    importedScene: st2.importedScene,
    eye: api.camera.position.toArray().map((v) => +v.toFixed(4)),
    target: api.controls.target.toArray().map((v) => +v.toFixed(4)),
    up: api.camera.up.toArray().map((v) => +v.toFixed(4)),
    fov: +api.camera.fov.toFixed(4),
    woodSizeMM: woodSize,
    woodCount: wood ? wood.instances.length : 0,
  };
});

const CAM = { eye: [-7.437222, 1.662304, -5.601454], target: [43.744504, 1.662304, -6.319045], up: [0, 1, 0], fov: 51.1615 };
const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) < tol);
const cameraMatch = after.eye && near(after.eye, CAM.eye, 0.01) && near(after.target, CAM.target, 0.01)
  && near(after.up, CAM.up, 0.001) && Math.abs(after.fov - CAM.fov) < 0.01;

const report = {
  panel,
  download: { name: download.suggestedFilename(), bytes: st.size, isGlb },
  reopened: { imported, ...after, cameraMatch },
  errors: errors.slice(0, 8),
};
console.log(JSON.stringify(report, null, 2));
fs.rmSync(dlPath, { force: true });
await browser.close();
