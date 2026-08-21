import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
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

const r = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  const rect = api.renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(0, 0);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, api.camera);
  const hits = ray.intersectObjects(api.gltfRoot.children, true);
  let node = hits.length ? hits[0].object : null;
  while (node && !node.userData.isComponent) node = node.parent;
  if (!node) return null;
  window.__POC_APP__.selectImportedComponent(node.userData.instanceId);
  return { id: node.userData.instanceId, name: node.userData.name, def: node.userData.definitionName, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
});
await page.waitForTimeout(300);
await page.screenshot({ path: `${dir}/repv_00_before.png` });
const rep = await page.evaluate((id) => window.__POC_APP__.replaceImportedComponent(id, "table-coffee"), r.id);
await page.waitForTimeout(400);
const dims = await page.evaluate((id) => {
  const api = window.__POC_APP__.threeApi;
  const st = window.__POC_APP__.getState();
  api.scene.updateMatrixWorld(true);
  const repGroup = st.importedReplacements[id] && st.importedReplacements[id].group;
  const orig = st.importedComponents.get(id).group;
  const box = new THREE.Box3().setFromObject(repGroup);
  const size = box.getSize(new THREE.Vector3());
  const comp = window.POC.data.getComponent("table-coffee");
  const m = window.POC.data.getSize(comp, "M");
  return {
    replaceSize: [size.x, size.y, size.z].map((v) => +v.toFixed(3)),
    expected: [m.L, m.H, m.W].map((v) => +v.toFixed(3)),
    origHidden: orig.visible === false,
  };
}, r.id);
await page.screenshot({ path: `${dir}/repv_01_table.png` });
await page.evaluate((id) => window.__POC_APP__.replaceImportedComponent(id, "sofa-3"), r.id);
await page.waitForTimeout(400);
await page.screenshot({ path: `${dir}/repv_02_sofa.png` });
await page.evaluate((id) => window.__POC_APP__.restoreImportedComponent(id), r.id);
await page.waitForTimeout(300);
console.log(JSON.stringify({ r, dims }, null, 2));
await browser.close();
