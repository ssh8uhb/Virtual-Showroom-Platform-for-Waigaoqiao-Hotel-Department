import { chromium } from "playwright";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const good = `${dir}/test_model.glb`;
const bad = `${dir}/bad_model.glb`;
const txt = `${dir}/notes.txt`;
await fs.writeFile(bad, Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]));
await fs.writeFile(txt, "not a glb file");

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
await page.waitForTimeout(2200);

const report = { errors };

/* 1. 导入合法 .glb */
await page.click('.nav-item:has-text("文件")');
await page.waitForTimeout(300);
await page.setInputFiles(".glb-upload input[type=file]", good);
await page.waitForTimeout(1600);
report.imported = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  return {
    mode: st.renderMode,
    name: st.importedModel && st.importedModel.name,
    nodes: st.importedModel && st.importedModel.nodes,
    hasThreeCanvas: !!document.getElementById("threeCanvas"),
    glCanvasHidden: getComputedStyle(document.getElementById("glCanvas")).display === "none",
    tagShown: document.body.innerText.includes("展示模式"),
  };
});
report.captureLen = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  return api ? api.renderer.domElement.toDataURL("image/png").length : 0;
});
await page.screenshot({ path: `${dir}/glb_01_imported.png` });

/* 2. 点选模型节点（Raycaster） */
const rect = await page.evaluate(() => {
  const r = document.getElementById("threeCanvas").getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.mouse.click(rect.x, rect.y);
await page.waitForTimeout(300);
report.raycast = await page.evaluate(() => window.__POC_APP__.getState().importedSelection);
await page.screenshot({ path: `${dir}/glb_02_selected.png` });

/* 3. 拍照：截图下载（file:// 下为浏览器下载） */
await page.click('.nav-item:has-text("拍照")');
const [shotDl] = await Promise.all([
  page.waitForEvent("download"),
  page.click('.panel-scroll button:has-text("拍照")'),
]);
const shotName = shotDl.suggestedFilename();
const shotPath = path.join(os.tmpdir(), shotName);
await shotDl.saveAs(shotPath);
const shotStat = await fs.stat(shotPath);
report.shot = { name: shotName, bytes: shotStat.size, isPng: shotName.endsWith(".png") };
await fs.rm(shotPath, { force: true });

/* 4. 浏览面板：人视漫游应禁用 */
await page.click('.nav-item:has-text("浏览")');
report.walkDisabled = await page.evaluate(() => {
  const rb = [...document.querySelectorAll(".ant-radio-button-wrapper")].find((e) => e.textContent.includes("人视漫游"));
  return rb ? rb.className.includes("ant-radio-button-wrapper-disabled") : null;
});
report.lightImported = await page.evaluate(() => {
  window.__POC_APP__.openTool("light", true);
  return document.body.innerText.includes("环境光") && !document.body.innerText.includes("展示模式仅支持环境光");
});

/* 5. 返回内置场景 */
await page.evaluate(() => window.__POC_APP__.backToBuiltin());
await page.waitForTimeout(400);
report.backToBuiltin = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  return {
    mode: st.renderMode,
    importedModel: st.importedModel,
    threeCanvasRemoved: !document.getElementById("threeCanvas"),
    glCanvasVisible: getComputedStyle(document.getElementById("glCanvas")).display === "block",
  };
});

/* 6. 损坏 .glb → 报错并保持内置 */
await page.click('.nav-item:has-text("文件")');
await page.setInputFiles(".glb-upload input[type=file]", bad);
await page.waitForTimeout(800);
report.badFile = await page.evaluate(() => ({
  mode: window.__POC_APP__.getState().renderMode,
  errShown: document.body.innerText.includes("GLB 解析失败"),
}));

/* 7. 非 .glb → 拒绝 */
await page.setInputFiles(".glb-upload input[type=file]", txt);
await page.waitForTimeout(500);
report.nonGlb = await page.evaluate(() => ({
  mode: window.__POC_APP__.getState().renderMode,
  errShown: document.body.innerText.includes("仅支持 .glb 文件"),
}));

console.log(JSON.stringify(report, null, 2));
await browser.close();
