import { chromium } from "playwright";
import fs from "node:fs";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 100; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);

const result = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  const rt = new THREE.WebGLRenderTarget(128, 106);
  const cam = api.camera.clone();
  api.renderer.setRenderTarget(rt);
  api.renderer.render(api.scene, cam);
  api.renderer.setRenderTarget(null);
  const px = new Uint8Array(128 * 106 * 4);
  api.renderer.readRenderTargetPixels(rt, 0, 0, 128, 106, px);
  let nonBg = 0;
  for (let i = 0; i < px.length; i += 4) {
    const d = Math.abs(px[i] - 238) + Math.abs(px[i + 1] - 242) + Math.abs(px[i + 2] - 247);
    if (d > 60) nonBg++;
  }
  return { nonBg, total: 128 * 106, camPos: cam.position.toArray() };
});
console.log(JSON.stringify(result));
await browser.close();
