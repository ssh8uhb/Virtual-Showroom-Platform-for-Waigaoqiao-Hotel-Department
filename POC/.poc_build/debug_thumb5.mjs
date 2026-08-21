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
  const cam = api.camera.clone();
  // 隐藏其它构件（与应用逻辑一致）
  const hidden = [];
  let objVisibleBefore = obj.visible;
  api.gltfRoot.traverse((o) => {
    if (o !== obj && o.userData.isComponent && o.visible) {
      o.visible = false;
      hidden.push(o);
    }
  });
  let objVisibleAfter = obj.visible;
  let parentVisible = obj.parent ? obj.parent.visible : null;
  let objWorldVisible = true;
  let p = obj;
  while (p) { if (!p.visible) objWorldVisible = false; p = p.parent; }
  const rt = new THREE.WebGLRenderTarget(128, 106);
  let culledDisabled = 0;
  obj.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; culledDisabled++; } });
  api.renderer.setRenderTarget(rt);
  api.renderer.render(api.scene, cam);
  api.renderer.setRenderTarget(null);
  obj.traverse((o) => { if (o.isMesh) o.frustumCulled = true; });
  hidden.forEach((o) => { o.visible = true; });
  const px = new Uint8Array(128 * 106 * 4);
  api.renderer.readRenderTargetPixels(rt, 0, 0, 128, 106, px);
  let nonBg = 0;
  for (let i = 0; i < px.length; i += 4) {
    const d = Math.abs(px[i] - 238) + Math.abs(px[i + 1] - 242) + Math.abs(px[i + 2] - 247);
    if (d > 60) nonBg++;
  }
  let meshCount = 0;
  const meshInfo = [];
  obj.traverse((o) => {
    if (!o.isMesh) return;
    meshCount++;
    if (meshInfo.length < 6) {
      const g = o.geometry;
      meshInfo.push({
        name: o.name,
        posCount: g.attributes.position ? g.attributes.position.count : 0,
        idxCount: g.index ? g.index.count : 0,
        mat: o.material && o.material.type,
        matVisible: o.material ? o.material.visible : null,
        transparent: o.material ? o.material.transparent : null,
        opacity: o.material ? o.material.opacity : null,
        doubleSide: o.material ? (o.material.side === THREE.DoubleSide) : null,
      });
    }
  });
  return { nonBg, hiddenCount: hidden.length, objName: obj.name, meshCount, meshInfo };
});
console.log(JSON.stringify(r, null, 2));
await browser.close();
