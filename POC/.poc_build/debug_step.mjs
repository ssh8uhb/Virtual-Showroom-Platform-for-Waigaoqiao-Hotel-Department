import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE:", m.text()); });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(1800);

// 打开导出面板（模拟第8步之后）
await page.click('.tool[data-tool="export"]');
await page.waitForTimeout(200);
const before = await page.evaluate(() => ({
  tool: window.__POC_APP__.getState().activeTool,
  canvasRect: window.__POC_APP__.renderer.canvas.getBoundingClientRect().toJSON(),
}));
console.log("before floor click:", JSON.stringify(before));

const floorPt = await page.evaluate(() => window.__POC_APP__.surfaceScreenPos("floor"));
console.log("floorPt:", JSON.stringify(floorPt));
await page.mouse.click(floorPt.x, floorPt.y);
await page.waitForTimeout(300);
const after = await page.evaluate(() => ({
  tool: window.__POC_APP__.getState().activeTool,
  surface: window.__POC_APP__.getState().selectedSurface,
  selectedId: window.__POC_APP__.getState().selectedId,
  panelHidden: document.querySelector("#panelHost").classList.contains("hidden"),
  panelTitle: document.querySelector("#panelTitle").textContent,
}));
console.log("after floor click:", JSON.stringify(after));

await page.click('.tool[data-tool="component"]');
await page.waitForTimeout(300);
const afterTool = await page.evaluate(() => ({
  tool: window.__POC_APP__.getState().activeTool,
  panelHidden: document.querySelector("#panelHost").classList.contains("hidden"),
  modeMoveVisible: (() => {
    const el = document.querySelector("#modeMove");
    return el ? !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) : "missing";
  })(),
}));
console.log("after component tool:", JSON.stringify(afterTool));
await browser.close();
