import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(1200);
await page.click('.nav-item:has-text("文件")');
await page.setInputFiles(".t001-upload input[type=file]", glb);
for (let i = 0; i < 100; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);

// 先进入材质选择再关闭面板
await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const first = st.importedComponents.values().next().value;
  let mesh = null;
  first.group.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  window.__POC_APP__.selectImportedMaterial(mesh.userData.materialGroupId, mesh);
});
await page.waitForTimeout(200);
await page.evaluate(() => window.__POC_APP__.closePanel());
await page.waitForTimeout(200);
const before = await page.evaluate(() => ({
  activeTool: window.__POC_APP__.getState().activeTool,
  sel: window.__POC_APP__.getState().importedSelection,
}));

// 计算取餐台第一个网格中心并点击
const pt = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  api.scene.updateMatrixWorld(true);
  const info = window.__POC_APP__.findImportedInstances("取餐台")[0];
  const group = window.__POC_APP__.getState().importedComponents.get(info.instanceId).group;
  const rect = api.renderer.domElement.getBoundingClientRect();
  let best = null;
  group.traverse((o) => {
    if (!o.isMesh || best) return;
    o.geometry.computeBoundingBox();
    const center = o.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld);
    const v = center.clone().project(api.camera);
    const x = rect.left + (v.x + 1) / 2 * rect.width;
    const y = rect.top + (1 - v.y) / 2 * rect.height;
    if (v.z < 1 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      best = { x, y, meshName: o.name, depth: v.z };
    }
  });
  return best;
});
console.log("pt", JSON.stringify(pt));
await page.mouse.click(pt.x, pt.y);
await page.waitForTimeout(400);
const after = await page.evaluate(() => ({
  activeTool: window.__POC_APP__.getState().activeTool,
  sel: window.__POC_APP__.getState().importedSelection,
}));
console.log(JSON.stringify({ before, pt, after }, null, 2));
await browser.close();
