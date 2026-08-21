import { chromium } from "playwright";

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

const r = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  const info = window.__POC_APP__.findImportedInstances("家具_座椅组合_软垫椅子")[0];
  const obj = window.__POC_APP__.getState().importedComponents.get(info.instanceId).group;
  api.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.01);
  const dist = maxDim * 1.9;
  const cam = new THREE.PerspectiveCamera(40, 128 / 106, 0.001, 10000);
  cam.position.copy(center).add(new THREE.Vector3(0.8, 0.7, 1.1).normalize().multiplyScalar(dist));
  cam.near = 0.001;
  cam.far = dist * 100;
  cam.lookAt(center);
  cam.updateProjectionMatrix();
  const rt = new THREE.WebGLRenderTarget(128, 106);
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
  return { nonBg, center: center.toArray().map((v) => +v.toFixed(3)), size: size.toArray().map((v) => +v.toFixed(3)), dist: +dist.toFixed(3), camPos: cam.position.toArray().map((v) => +v.toFixed(3)) };
});
console.log(JSON.stringify(r, null, 2));
await browser.close();
