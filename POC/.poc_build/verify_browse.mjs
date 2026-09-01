import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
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
await page.waitForTimeout(1500);

await page.click('.nav-item:has-text("浏览")');
await page.waitForTimeout(500);

const panel = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  return {
    hasWalk: text.includes("人视漫游"),
    hasDrone: text.includes("无人机视角"),
    hasReset: text.includes("重置视角"),
    noLabelSwitch: !text.includes("显示构件标签"),
    noAlerts: !text.includes("视角操作") && !text.includes("展示模式") && !text.includes("3D 场景中点击"),
  };
});

/* 移动相机后点重置视角 -> 应回到打开时的默认视角 */
await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  api.camera.position.set(5, 5, 5);
  api.controls.target.set(0, 0, 0);
  api.controls.update();
});
await page.click('button:has-text("重置视角")');
await page.waitForTimeout(400);
const resetCam = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  return {
    eye: api.camera.position.toArray().map((v) => +v.toFixed(3)),
    target: api.controls.target.toArray().map((v) => +v.toFixed(3)),
    fov: +api.camera.fov.toFixed(3),
    scene: window.__POC_APP__.getState().importedScene,
  };
});
const CAM = { eye: [-7.437222, 1.662304, -5.601454], target: [43.744504, 1.662304, -6.319045], fov: 51.1615 };
const resetOk = resetCam.eye.every((v, i) => Math.abs(v - CAM.eye[i]) < 0.01)
  && resetCam.target.every((v, i) => Math.abs(v - CAM.target[i]) < 0.01)
  && Math.abs(resetCam.fov - CAM.fov) < 0.01;

/* 人视漫游：视角高度固定 1.7m（含持续锁定） */
await page.click('.ant-radio-button-wrapper:has-text("人视漫游")');
await page.waitForTimeout(400);
const walk1 = await page.evaluate(() => ({
  mode: window.__POC_APP__.getState().viewMode,
  y: +window.__POC_APP__.threeApi.camera.position.y.toFixed(3),
}));
// 人为改变高度后等待若干帧，应被钳制回 1.7
await page.evaluate(() => { window.__POC_APP__.threeApi.camera.position.y = 8; });
await page.waitForTimeout(600);
const walk2 = await page.evaluate(() => +window.__POC_APP__.threeApi.camera.position.y.toFixed(3));

/* 无人机视角：保留（模式切换，不强制高度） */
await page.click('.ant-radio-button-wrapper:has-text("无人机视角")');
await page.waitForTimeout(300);
const drone = await page.evaluate(() => {
  const checked = [...document.querySelectorAll(".ant-radio-button-wrapper")].map((e) => ({
    text: e.innerText,
    checked: e.className.includes("ant-radio-button-wrapper-checked"),
  }));
  return { mode: window.__POC_APP__.getState().viewMode, checked };
});

const report = {
  panel,
  reset: { resetOk, ...resetCam },
  walk: { mode: walk1.mode, yAfterClick: walk1.y, yAfterClamp: walk2, lockOk: walk1.y === 1.7 && walk2 === 1.7 },
  droneMode: drone,
  errors: errors.slice(0, 8),
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
