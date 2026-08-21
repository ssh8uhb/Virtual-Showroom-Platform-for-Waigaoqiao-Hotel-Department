import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(2200);

await page.click('.ant-menu-item:has-text("墙顶地")');
await page.waitForTimeout(300);
await page.evaluate(() => window.__POC_APP__.selectSurface("wall"));
await page.waitForTimeout(300);

const info = await page.evaluate(() => {
  const cards = [...document.querySelectorAll(".surface-card")];
  const wall = cards.find((c) => c.textContent.includes("墙面 ·"));
  const inputs = [...document.querySelectorAll("input")].map((i) => i.placeholder).filter(Boolean);
  return {
    cardCount: cards.length,
    wallTitle: wall ? wall.querySelector(".ant-card-head-title")?.textContent : null,
    sendButtons: [...document.querySelectorAll("button")].filter((b) => b.textContent.includes("发送")).length,
    wallHtml: wall ? wall.innerHTML.slice(0, 2200) : null,
    commentCount: document.querySelectorAll(".ant-comment").length,
    placeholders: inputs,
    hasCommentComp: !!window.antd.Comment,
  };
});
console.log(JSON.stringify(info, null, 2));
await browser.close();
