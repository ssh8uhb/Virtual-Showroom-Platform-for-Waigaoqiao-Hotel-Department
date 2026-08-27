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
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 120; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);

const report = {};
await page.click('.nav-item:has-text("灯光")');
await page.waitForTimeout(500);
report.panel = await page.evaluate(() => ({
  sliderCount: document.querySelectorAll(".panel-scroll .ant-slider").length,
  switchCount: document.querySelectorAll(".panel-scroll .ant-switch").length,
  blueTextGone: !document.querySelector(".panel-scroll").innerText.includes("展示模式仅支持环境光"),
}));

/* 开关：关 → 再开 */
const sw = page.locator(".panel-scroll .ant-switch").first();
await sw.click();
await page.waitForTimeout(300);
report.off = await page.evaluate(() => ({
  on: window.__POC_APP__.getState().lights.ambient.on,
  uiOff: !document.querySelector(".panel-scroll .ant-switch").className.includes("ant-switch-checked"),
}));
await sw.click();
await page.waitForTimeout(300);
report.on = await page.evaluate(() => ({
  on: window.__POC_APP__.getState().lights.ambient.on,
  uiOn: document.querySelector(".panel-scroll .ant-switch").className.includes("ant-switch-checked"),
}));

/* 照度滑块 → three.js 强度 */
const luxBefore = await page.evaluate(() => window.__POC_APP__.threeApi.ambient.intensity);
const sliders = page.locator(".panel-scroll .ant-slider");
const luxBox = await sliders.nth(0).boundingBox();
if (luxBox) {
  const y = luxBox.y + luxBox.height / 2;
  await page.mouse.move(luxBox.x + luxBox.width * (320 / 800), y);
  await page.mouse.down();
  await page.mouse.move(luxBox.x + luxBox.width * 0.75, y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}
report.lux = await page.evaluate((before) => ({
  before: +before.toFixed(3),
  after: +window.__POC_APP__.threeApi.ambient.intensity.toFixed(3),
  stateLux: window.__POC_APP__.getState().lights.ambient.lux,
  changed: Math.abs(window.__POC_APP__.threeApi.ambient.intensity - before) > 0.01,
}), luxBefore);

/* 色温滑块 → three.js 颜色 */
const kBox = await sliders.nth(1).boundingBox();
if (kBox) {
  const y = kBox.y + kBox.height / 2;
  await page.mouse.move(kBox.x + kBox.width * ((4200 - 2700) / (6500 - 2700)), y);
  await page.mouse.down();
  await page.mouse.move(kBox.x + kBox.width, y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}
report.kelvin = await page.evaluate(() => ({
  color: window.__POC_APP__.threeApi.ambient.color.getHexString(),
  stateKelvin: window.__POC_APP__.getState().lights.ambient.kelvin,
}));

report.errors = errors.slice(0, 8);
report.sliderGeom = await page.evaluate(() => {
  const root = document.querySelector(".panel-scroll .ant-slider");
  const track = document.querySelector(".panel-scroll .ant-slider-track");
  const rail = document.querySelector(".panel-scroll .ant-slider-rail");
  const handle = document.querySelector(".panel-scroll .ant-slider-handle");
  const r = (el) => el ? el.getBoundingClientRect() : null;
  const rr0 = r(root), rt = r(track), rr = r(rail), rh = r(handle);
  return {
    root: rr0 ? { w: +rr0.width.toFixed(1), h: +rr0.height.toFixed(1) } : null,
    track: rt ? { w: +rt.width.toFixed(1), h: +rt.height.toFixed(1) } : null,
    rail: rr ? { w: +rr.width.toFixed(1), h: +rr.height.toFixed(1) } : null,
    handle: rh ? { w: +rh.width.toFixed(1), h: +rh.height.toFixed(1) } : null,
  };
});
console.log(JSON.stringify(report, null, 2));
await page.screenshot({ path: `${dir}/light_panel.png` });
await browser.close();
