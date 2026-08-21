import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "poc-noflash-"));
const browser = await chromium.launchPersistentContext(userDataDir, {
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
await page.goto(url, { waitUntil: "domcontentloaded" });
// 立即检查：加载遮罩应可见（盖住内置场景，避免闪烁）
const early = await page.evaluate(() => {
  const gl = document.getElementById("glCanvas");
  return {
    overlay: document.body.innerText.includes("正在加载真实模型"),
  };
});
await page.screenshot({ path: "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/noflash_early.png" });
await page.waitForTimeout(2500); // 等 autoLoad 判定无缓存
const later = await page.evaluate(() => {
  const gl = document.getElementById("glCanvas");
  return {
    glDisplay: gl ? getComputedStyle(gl).display : "missing",
    overlayGone: !document.body.innerText.includes("正在加载真实模型"),
    mode: window.__POC_APP__.getState().renderMode,
  };
});
console.log(JSON.stringify({ early, later }, null, 2));
await browser.close();
fs.rmSync(userDataDir, { recursive: true, force: true });
