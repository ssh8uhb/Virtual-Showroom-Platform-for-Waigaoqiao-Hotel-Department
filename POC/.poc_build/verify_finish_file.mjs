import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "poc-fin-file-"));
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

/* 打开材质面板 → 拼花地板 → 实例 1 → 替换为浅灰色木纹地板 */
const report = {};
await page.click('.nav-item:has-text("材质")');
await page.waitForTimeout(400);
report.cardImgs = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll(".panel-scroll .ant-card img")];
  return imgs.map((e) => ({
    src: decodeURIComponent(e.src).split("/").pop(),
    loaded: e.naturalWidth > 0,
    w: Math.round(e.getBoundingClientRect().width),
    h: Math.round(e.getBoundingClientRect().height),
  }));
});
await page.click('.panel-scroll .ant-card:has-text("墙顶地_地面_拼花地板")');
await page.waitForTimeout(600);
await page.locator('.panel-scroll .ant-card', { hasText: /实例 1\/2/ }).first().locator("button", { hasText: /替\s*换/ }).click();
await page.waitForTimeout(600);
await page.click('.ant-drawer [data-material-id="floor-grey-oak"]');
await page.waitForTimeout(1000);

const replaced = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const cat = window.__POC_APP__.buildFinishCatalog();
  const floor = cat.find((c) => c.defName === "墙顶地_地面_拼花地板");
  const inst = floor.instances[0];
  let src = null;
  inst.group.traverse((o) => {
    if (!src && o.isMesh && o.material && o.material.map && o.material.map.image) src = o.material.map.image.src;
  });
  return {
    applied: st.importedInstanceMaterialApps[inst.instanceId],
    textureSrc: src,
    tagShown: document.body.innerText.includes("已替换：浅灰色木纹地板"),
  };
});
Object.assign(report, replaced);
report.errors = errors.slice(0, 6);
console.log(JSON.stringify(report, null, 2));
await browser.close();
fs.rmSync(userDataDir, { recursive: true, force: true });
