import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(1500);
await page.click('.nav-item:has-text("文件")');
await page.waitForTimeout(200);
await page.setInputFiles(".t001-upload input[type=file]", glb);
await page.waitForTimeout(4000);

// SU 页面相机（已换算为 Y-up 米制：SU (x,y,z) -> (x, z, -y)，eye=bd34）
const variants = [
  { name: "p2_场景号2", eye: [-4.075, 14.778, -1.107], target: [-0.323, 1.205, -4.515], up: [0, 1, 0], fov: 64.13 },
  { name: "p3_niaokan", eye: [-7.019, 1.518, -11.59], target: [0.48, 1.518, -4.869], up: [0, 1, 0], fov: 64.13 },
  { name: "p4_场景号3", eye: [-7.208, 1.283, -0.233], target: [-4.548, 1.283, -2.6], up: [0, 1, 0], fov: 64.13 },
  { name: "p5_场景号4", eye: [-7.437, 1.662, -5.601], target: [43.745, 1.662, -6.319], up: [0, 1, 0], fov: 51.16 },
  { name: "p6_效果图角度", eye: [13.0644, 1.4870, -5.7944], target: [7.1544, 1.4870, -5.7946], up: [0, 1, 0], fov: 51.1615 },
  { name: "p7_倒过来看", eye: [-9.261, 1.596, -5.35], target: [1.032, 1.596, -5.336], up: [0, 1, 0], fov: 59.03 },
];

for (const v of variants) {
  await page.evaluate((p) => {
    window.__POC_APP__.threeApi.applySceneCamera(p);
    window.__POC_APP__.threeApi.renderer.render(window.__POC_APP__.threeApi.scene, window.__POC_APP__.threeApi.camera);
  }, v);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/cam_${v.name}.png` });
}
console.log("done", variants.map((v) => v.name).join(", "));
await browser.close();
