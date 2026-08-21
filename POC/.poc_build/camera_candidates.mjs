import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(1500);
await page.click('.nav-item:has-text("文件")');
await page.waitForTimeout(200);
await page.setInputFiles(".t001-upload input[type=file]", glb);
await page.waitForTimeout(4000);

// 候选视角：站在室内、看到桌椅墙面、避免大板遮挡
const candidates = [
  { name: "C1_push_down", eye: [11.8, 1.75, -5.79], target: [8.8, 1.05, -5.79], up: [0, 1, 0], fov: 50 },
  { name: "C2_closer", eye: [10.8, 1.65, -5.79], target: [9.2, 1.0, -5.79], up: [0, 1, 0], fov: 45 },
  { name: "C3_tilt_down", eye: [13.06, 1.49, -5.79], target: [7.15, 0.85, -5.79], up: [0, 1, 0], fov: 51.16 },
  { name: "C5_diag", eye: [10.6, 1.58, -5.2], target: [9.2, 1.28, -5.9], up: [0, 1, 0], fov: 46 },
  { name: "C6_straight", eye: [11.2, 1.55, -5.79], target: [9.0, 1.25, -5.79], up: [0, 1, 0], fov: 45 },
];

for (const v of candidates) {
  await page.evaluate((p) => {
    const api = window.__POC_APP__.threeApi;
    api.applySceneCamera(p);
    api.renderer.render(api.scene, api.camera);
  }, v);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/cand_${v.name}.png` });
}
console.log("done");
await browser.close();
