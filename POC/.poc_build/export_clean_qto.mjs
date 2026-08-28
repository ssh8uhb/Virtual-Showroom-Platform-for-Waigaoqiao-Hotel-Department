import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const outFile = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/导出文件/Test_001_算量算价清单.xlsx";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  acceptDownloads: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 120; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);
for (let i = 0; i < 3; i++) {
  await page.click('.nav-item:has-text("导出")');
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => window.__POC_APP__.getState().activeTool);
  if (st === "export") break;
}
const dlPath = path.join(os.tmpdir(), "qto_clean.xlsx");
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.click('button:has-text("算量算价清单")'),
]);
await download.saveAs(dlPath);
await page.waitForTimeout(800);
fs.copyFileSync(dlPath, outFile);
console.log("saved:", fs.existsSync(outFile), fs.statSync(outFile).size, "bytes");
fs.rmSync(dlPath, { force: true });
await browser.close();
