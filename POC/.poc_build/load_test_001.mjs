import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(1500);

const t0 = Date.now();
await page.click('.nav-item:has-text("文件")');
await page.waitForTimeout(200);
await page.setInputFiles(".t001-upload input[type=file]", glb);
await page.waitForTimeout(500);
const t1 = Date.now();
// wait until renderMode is imported
let imported = null;
for (let i = 0; i < 120; i++) {
  imported = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (imported === "imported") break;
  await page.waitForTimeout(500);
}
const t2 = Date.now();
await page.waitForTimeout(2000);
const info = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const api = window.__POC_APP__.threeApi;
  const c = api.camera;
  return {
    mode: st.renderMode,
    name: st.importedModel && st.importedModel.name,
    nodes: st.importedModel && st.importedModel.nodes,
    bytes: st.importedModel && st.importedModel.bytes,
    scene: st.importedScene,
    cam: {
      pos: [c.position.x, c.position.y, c.position.z].map((v) => +v.toFixed(4)),
      target: [api.controls.target.x, api.controls.target.y, api.controls.target.z].map((v) => +v.toFixed(4)),
      fov: +c.fov.toFixed(2),
    },
    hasCanvas: !!document.getElementById("threeCanvas"),
    webglOk: !!api && !!api.renderer.getContext(),
    msg: document.body.innerText.includes("加载完成"),
  };
});
await page.screenshot({ path: `${dir}/t001_loaded.png` });

// orbit drag test
const rect = await page.evaluate(() => {
  const r = document.getElementById("threeCanvas").getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.mouse.move(rect.x, rect.y);
await page.mouse.down();
await page.mouse.move(rect.x + 120, rect.y + 80, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(600);
const cam = await page.evaluate(() => {
  const c = window.__POC_APP__.threeApi.camera;
  return {
    pos: [c.position.x, c.position.y, c.position.z].map((v) => +v.toFixed(3)),
    target: [window.__POC_APP__.threeApi.controls.target.x, window.__POC_APP__.threeApi.controls.target.y, window.__POC_APP__.threeApi.controls.target.z].map((v) => +v.toFixed(3)),
  };
});
await page.screenshot({ path: `${dir}/t001_orbited.png` });

console.log(JSON.stringify({
  t_feed_ms: t1 - t0,
  t_imported_ms: t2 - t0,
  info,
  cam,
  errors: errors.slice(0, 5),
}, null, 2));
await browser.close();
