import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const p1 = await browser.newPage({ viewport: { width: 1440, height: 860 } });
const p2 = await browser.newPage({ viewport: { width: 1440, height: 860 } });
p2.on("pageerror", (e) => console.log("P2 PAGEERROR:", e.message));
for (const p of [p1, p2]) {
  await p.goto(url, { waitUntil: "load" });
  await p.waitForTimeout(1800);
}

// p2 挂一个独立的监听
await p2.evaluate(() => {
  window.__seen = [];
  window.__bcProbe = new BroadcastChannel("poc-covisual");
  window.__bcProbe.onmessage = (e) => window.__seen.push({ type: e.data.type, comp: e.data.componentId });
});

console.log("p2 app ready:", await p2.evaluate(() => !!window.__POC_APP__));
await p1.evaluate(() => new BroadcastChannel("poc-covisual").postMessage({ type: "manual-test" }));
await p2.waitForTimeout(400);
console.log("after manual post:", JSON.stringify(await p2.evaluate(() => window.__seen)));
await p1.evaluate(() => window.__bcProbe = new BroadcastChannel("poc-covisual"));
await p1.evaluate(() => { window.__bcProbe.onmessage = (e) => window.__p1seen = (window.__p1seen || 0) + 1; });
await p1.evaluate(() => window.__POC_APP__.replaceItem("it-04", "sofa-3", "M"));
await p2.waitForTimeout(1000);

const res = await p2.evaluate(() => ({
  seen: window.__seen,
  sofa: window.__POC_APP__.getState().scene.items.find((x) => x.id === "it-04").componentId,
  hasBc: "BroadcastChannel" in window,
}));
console.log(JSON.stringify(res, null, 2));
console.log("p1 seen:", await p1.evaluate(() => window.__p1seen || 0));
await browser.close();
