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

// 4:3 视口下的效果图角度（A：eye=bd）
await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  api.applySceneCamera({
    eye: [13.0644, 1.4870, -5.7944],
    target: [7.1544, 1.4870, -5.7946],
    up: [0, 1, 0],
    fov: 51.1615,
  });
  api.renderer.render(api.scene, api.camera);
});
await page.waitForTimeout(400);
await page.screenshot({ path: `${dir}/cam43_A_效果图角度.png` });

// 反向（B）
await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  api.applySceneCamera({
    eye: [7.1544, 1.4870, -5.7946],
    target: [13.0644, 1.4870, -5.7944],
    up: [0, 1, 0],
    fov: 51.1615,
  });
  api.renderer.render(api.scene, api.camera);
});
await page.waitForTimeout(400);
await page.screenshot({ path: `${dir}/cam43_B_效果图角度.png` });
console.log("done");
await browser.close();
