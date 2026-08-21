import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });

const t0 = Date.now();
await page.goto(url, { waitUntil: "load" });
let mode = "builtin";
for (let i = 0; i < 100; i++) {
  mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);
const info = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const api = window.__POC_APP__.threeApi;
  return {
    mode: st.renderMode,
    name: st.importedModel && st.importedModel.name,
    nodes: st.importedModel && st.importedModel.nodes,
    scene: st.importedScene,
    cam: api ? {
      pos: [api.camera.position.x, api.camera.position.y, api.camera.position.z].map((v) => +v.toFixed(2)),
      target: [api.controls.target.x, api.controls.target.y, api.controls.target.z].map((v) => +v.toFixed(2)),
      fov: +api.camera.fov.toFixed(1),
    } : null,
  };
});
await page.screenshot({ path: `${dir}/autoload_http.png` });
console.log(JSON.stringify({ ms: Date.now() - t0, info, errors: errors.slice(0, 5) }, null, 2));
await browser.close();
