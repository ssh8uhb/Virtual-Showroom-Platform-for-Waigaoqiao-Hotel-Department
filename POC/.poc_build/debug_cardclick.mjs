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
await page.waitForTimeout(300);
await page.locator("button", { hasText: "软垫椅子" }).first().click();
await page.waitForTimeout(500);
console.log("after card click nav:", await page.evaluate(() => window.__POC_APP__.importedPanelNav()));
const before = await page.evaluate(() => document.querySelector(".panel-scroll").innerText.slice(0, 400));
console.log("LEVEL2 TEXT:", JSON.stringify(before));
const cardCount = await page.locator(".imported-curr-card").count();
console.log("curr-card count:", cardCount);
await page.click(".imported-curr-card");
await page.waitForTimeout(400);
const after = await page.evaluate(() => document.querySelector(".panel-scroll").innerText.slice(0, 700));
console.log("AFTER CLICK:", JSON.stringify(after));
console.log("errors:", errors.slice(0, 4));
await browser.close();
