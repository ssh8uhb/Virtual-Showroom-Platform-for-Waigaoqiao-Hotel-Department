import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";
const libGlb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/构件库/家具_座椅组合_软垫椅子.glb";
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "poc-mod-file-"));
const browser = await chromium.launchPersistentContext(userDataDir, {
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });

await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(1000);
await page.click('.nav-item:has-text("文件")');
await page.setInputFiles(".t001-upload input[type=file]", glb);
for (let i = 0; i < 120; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);

const report = {};

/* 硬垫椅子 → 实例 1 → 替换 → 抽屉 */
await page.click('.nav-item:has-text("模型")');
await page.waitForTimeout(400);
report.cardImgs = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll(".panel-scroll .ant-card img")];
  return imgs.map((e) => ({
    src: decodeURIComponent(e.src).split("/").pop(),
    loaded: e.naturalWidth > 0,
  }));
});
await page.click('.panel-scroll .ant-card:has-text("家具_桌椅组合_硬垫椅子")');
await page.waitForTimeout(500);
await page.locator('.panel-scroll .ant-card', { hasText: /实例 1\/20/ }).first().locator("button", { hasText: /替\s*换/ }).click();
await page.waitForTimeout(500);

/* 点击未缓存的软垫椅子 → 触发文件选择 */
await page.click('.ant-drawer [data-lib-id="lib-soft-chair"]');
await page.waitForTimeout(600);
report.pickerShown = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  return { pending: st.libPendingId, status: st.libStatus["lib-soft-chair"] };
});

/* 选择构件库 GLB 文件 */
await page.setInputFiles("#lib-glb-upload", libGlb);
await page.waitForTimeout(3500);
report.replaced = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const cat = window.__POC_APP__.buildModelCatalog();
  const hard = cat.find((c) => c.key === "家具_桌椅组合_硬垫椅子");
  const inst = hard.instances[0];
  const rep = st.importedModelReplacements[inst.instanceId];
  return {
    applied: rep ? rep.libId : null,
    cached: st.libStatus["lib-soft-chair"],
    origHidden: st.importedComponents.get(inst.instanceId).group.visible === false,
    tagShown: document.body.innerText.includes("已替换：软垫椅子"),
  };
});
report.errors = errors.slice(0, 8);
console.log(JSON.stringify(report, null, 2));
await browser.close();
fs.rmSync(userDataDir, { recursive: true, force: true });
