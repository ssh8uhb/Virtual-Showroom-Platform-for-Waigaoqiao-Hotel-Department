import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const exportDir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/导出文件";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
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

await page.click('.nav-item:has-text("拍照")');
await page.waitForTimeout(500);

/* 面板只应有一个“拍照”按钮 */
const panel = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  const buttons = [...document.querySelectorAll(".panel-scroll button")].map((e) => (e.innerText || "").trim()).filter(Boolean);
  return {
    buttons,
    onlyShotButton: buttons.length === 1 && buttons[0] === "拍照",
    noExtras: !text.includes("评论") && !text.includes("保存到选中的版本") && !text.includes("已保存的渲染图"),
  };
});

const before = new Set(fs.readdirSync(exportDir).filter((f) => f.startsWith("截图_")));
await page.click('.panel-scroll button:has-text("拍照")');
await page.waitForTimeout(1200);

const saved = fs.readdirSync(exportDir).filter((f) => f.startsWith("截图_") && !before.has(f));
const savedInfo = saved.map((f) => ({ name: f, size: fs.statSync(path.join(exportDir, f)).size }));
for (const f of saved) fs.rmSync(path.join(exportDir, f), { force: true });

const report = {
  panel,
  savedFiles: savedInfo,
  errors: errors.slice(0, 8),
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
