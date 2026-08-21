import { chromium } from "playwright";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const p1 = await browser.newPage();
const p2 = await browser.newPage();
const html = (body) => `<html><body>${body}</body></html>`;
const f1 = "file:///C:/Users/lenovo/.codex/visualizations/2026/08/17/01a00ea2-bd14-7671-aeb7-53d521d994e1/poc/bc_a.html";
const f2 = "file:///C:/Users/lenovo/.codex/visualizations/2026/08/17/01a00ea2-bd14-7671-aeb7-53d521d994e1/poc/bc_b.html";
await import("node:fs/promises").then((fs) => Promise.all([
  fs.writeFile("C:/Users/lenovo/.codex/visualizations/2026/08/17/01a00ea2-bd14-7671-aeb7-53d521d994e1/poc/bc_a.html", html("A")),
  fs.writeFile("C:/Users/lenovo/.codex/visualizations/2026/08/17/01a00ea2-bd14-7671-aeb7-53d521d994e1/poc/bc_b.html", html("B")),
]));
// 写权限：可视化目录当前可写（本轮权限包含该根目录）
await p1.goto(f1);
await p2.goto(f2);
await p2.evaluate(() => {
  window.__r = [];
  const c = new BroadcastChannel("t");
  c.onmessage = (e) => window.__r.push(e.data);
});
const r1 = await p1.evaluate(() => {
  try { new BroadcastChannel("t").postMessage("hello"); return "posted"; } catch (e) { return "ERR:" + e.message; }
});
await p2.waitForTimeout(500);
const r2 = await p2.evaluate(() => window.__r);
console.log(JSON.stringify({ r1, r2 }));
await browser.close();
