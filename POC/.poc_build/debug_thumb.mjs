import { chromium } from "playwright";
import fs from "node:fs";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 100; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);

// 主视图截图（未打开面板，纯 3D）
await page.screenshot({ path: "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/thumb_main_view.png" });

// 用应用内真实的缩略图渲染逻辑生成软垫椅子缩略图
const dataUrl = await page.evaluate(async () => {
  const info = window.__POC_APP__.findImportedInstances("家具_座椅组合_软垫椅子")[0];
  const url = await window.__POC_APP__.renderThumbnail(info.instanceId);
  return { url, stats: window.__lastThumbStats };
});
fs.writeFileSync("D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/thumb_softchair.png", Buffer.from(dataUrl.url.split(",")[1], "base64"));
console.log(JSON.stringify(dataUrl.stats, null, 2));
await browser.close();
