import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 100; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);
await page.click('.nav-item:has-text("模型")');
await page.waitForTimeout(800);
const info = await page.evaluate(() => {
  const panel = document.querySelector(".panel-scroll");
  return {
    activeTool: window.__POC_APP__.getState().activeTool,
    nav: window.__POC_APP__.importedPanelNav(),
    catalogCount: window.__POC_APP__.importedCatalogSummary().length,
    panelText: panel ? panel.innerText.slice(0, 600) : "NO PANEL",
  };
});
console.log(JSON.stringify({ info, errors: errors.slice(0, 5) }, null, 2));
await page.screenshot({ path: "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/debug_panel.png" });
await browser.close();
