import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 120; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);

const dump = await page.evaluate(() => {
  const navs = [...document.querySelectorAll(".nav-item")].map((e) => ({
    text: (e.innerText || "").trim(),
    cls: e.className,
  }));
  const active = window.__POC_APP__.getState().activeTool;
  return { navs, active };
});
console.log(JSON.stringify(dump, null, 2));
await page.click('.nav-item:has-text("导出")');
await page.waitForTimeout(800);
const after = await page.evaluate(() => {
  const btns = [...document.querySelectorAll(".panel-scroll button")].map((e) => (e.innerText || "").trim());
  const panels = [...document.querySelectorAll(".panel-scroll")].map((e) => e.className + "|" + (e.innerText || "").slice(0, 80));
  return { active: window.__POC_APP__.getState().activeTool, btns, panels };
});
console.log(JSON.stringify(after, null, 2));
await browser.close();
