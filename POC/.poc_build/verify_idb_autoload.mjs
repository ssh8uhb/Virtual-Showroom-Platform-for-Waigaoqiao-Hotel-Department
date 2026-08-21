import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "poc-idb-test-"));

const browser = await chromium.launchPersistentContext(userDataDir, {
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});

/* 第一次：手动导入，验证写入 IndexedDB */
const page1 = await browser.newPage();
await page1.goto(url, { waitUntil: "load" });
await page1.waitForTimeout(1500);
await page1.click('.nav-item:has-text("文件")');
await page1.waitForTimeout(200);
await page1.setInputFiles(".t001-upload input[type=file]", glb);
for (let i = 0; i < 80; i++) {
  const mode = await page1.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page1.waitForTimeout(500);
}
await page1.waitForTimeout(12000); // 等待 210MB 写入 IndexedDB
const cacheInfo = await page1.evaluate(() => new Promise((resolve) => {
  const req = indexedDB.open("poc-model-cache", 1);
  req.onerror = () => resolve({ error: "open failed" });
  req.onsuccess = () => {
    const db = req.result;
    const tx = db.transaction("glb", "readonly");
    const r = tx.objectStore("glb").get("Test_001.glb");
    r.onsuccess = () => resolve({ cachedBytes: r.result ? r.result.byteLength : 0 });
    r.onerror = () => resolve({ error: "get failed" });
  };
}));
console.log("after first import, IDB:", JSON.stringify(cacheInfo));
await page1.close();

/* 第二次：重新打开同一上下文，应自动从 IndexedDB 加载 */
const page2 = await browser.newPage();
await page2.goto(url, { waitUntil: "load" });
let mode = "builtin";
for (let i = 0; i < 120; i++) {
  mode = await page2.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page2.waitForTimeout(500);
}
await page2.waitForTimeout(1500);
const info = await page2.evaluate(() => {
  const st = window.__POC_APP__.getState();
  return {
    mode: st.renderMode,
    name: st.importedModel && st.importedModel.name,
    scene: st.importedScene,
    tag: document.body.innerText.includes("已导入模型"),
  };
});
console.log("second open:", JSON.stringify(info));
await page2.screenshot({ path: "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/autoload_idb.png" });

await browser.close();
fs.rmSync(userDataDir, { recursive: true, force: true });
