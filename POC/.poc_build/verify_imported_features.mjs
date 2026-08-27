import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "poc-feat-"));
const browser = await chromium.launchPersistentContext(userDataDir, {
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });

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

const report = {};
report.base = await page.evaluate(() => {
  const st = window.__POC_APP__.importedState();
  const found = window.__POC_APP__.findImportedInstances("取餐台");
  return { ...st, foundQt: found.length, sample: found[0] || null };
});

/* 1. 选择构件（取餐台 -> 应匹配餐桌/茶几类候选） */
const instId = report.base.sample.instanceId;
await page.evaluate((id) => window.__POC_APP__.selectImportedComponent(id), instId);
await page.waitForTimeout(300);
report.selected = await page.evaluate(() => ({
  sel: window.__POC_APP__.getState().importedSelection,
  panelShowsCabinet: document.body.innerText.includes("柜子"),
  panelShowsVirtual: document.body.innerText.includes("虚拟组件"),
}));
await page.screenshot({ path: `${dir}/feat_01_selected.png` });

/* 2. 高亮隔离：选择叶子构件 A，另一个叶子构件 B 不应被点亮（无连坐） */
report.highlight = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const lit = (m) => {
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    return mats.some((x) => x.emissive && x.emissive.b > 0.5 && x.emissive.g > 0.5 && x.emissive.r < 0.3);
  };
  const all = window.__POC_APP__.findImportedInstances("");
  const a = all.find((x) => x.name.startsWith("Rectangle2106835148"));
  const b = all.find((x) => x.name.startsWith("Rectangle005"));
  window.__POC_APP__.selectImportedComponent(a.instanceId);
  const infoA = st.importedComponents.get(a.instanceId);
  const infoB = st.importedComponents.get(b.instanceId);
  let aMeshes = 0, aLit = 0, bMeshes = 0, bLit = 0;
  infoA.group.traverse((o) => { if (o.isMesh) { aMeshes++; if (lit(o)) aLit++; } });
  infoB.group.traverse((o) => { if (o.isMesh) { bMeshes++; if (lit(o)) bLit++; } });
  return { aMeshes, aLit, bMeshes, bLit };
});

/* 3. 替换为茶几 */
await page.evaluate((id) => window.__POC_APP__.replaceImportedComponent(id, "table-coffee"), instId);
await page.waitForTimeout(300);
report.replaced = await page.evaluate((id) => {
  const st = window.__POC_APP__.getState();
  const info = st.importedComponents.get(id);
  return {
    replaced: !!st.importedReplacements[id],
    libId: st.importedReplacements[id] && st.importedReplacements[id].libraryId,
    originalHidden: info.group.visible === false,
  };
}, instId);
await page.screenshot({ path: `${dir}/feat_02_replaced.png` });

/* 4. 还原 */
await page.evaluate((id) => window.__POC_APP__.restoreImportedComponent(id), instId);
await page.waitForTimeout(200);
report.restored = await page.evaluate((id) => {
  const st = window.__POC_APP__.getState();
  const info = st.importedComponents.get(id);
  return { replaced: !!st.importedReplacements[id], visible: info.group.visible };
}, instId);

/* 5. 隐藏/恢复 */
await page.evaluate((id) => window.__POC_APP__.toggleImportedComponentHidden(id), instId);
await page.waitForTimeout(200);
report.hidden = await page.evaluate((id) => {
  const st = window.__POC_APP__.getState();
  return { hidden: !!st.importedHidden[id], visible: st.importedComponents.get(id).group.visible };
}, instId);
await page.evaluate((id) => window.__POC_APP__.toggleImportedComponentHidden(id), instId);
await page.waitForTimeout(200);

/* 6. 材质级选择 + 换色 */
report.material = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const first = st.importedComponents.values().next().value;
  let mesh = null;
  first.group.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const gid = mesh.userData.materialGroupId;
  window.__POC_APP__.selectImportedMaterial(gid, mesh);
  const sel = st.importedSelection;
  const before = mesh.material.color.getHexString();
  window.__POC_APP__.applyImportedMaterial(gid, "oak");
  const after = mesh.material.color.getHexString();
  const oak = st.importedMaterialApps[gid];
  window.__POC_APP__.restoreImportedMaterial(gid);
  const restored = mesh.material.color.getHexString();
  return { selType: sel && sel.type, gid, before, after, oak, restored, appliedCount: Object.keys(st.importedMaterialApps).length };
});
await page.screenshot({ path: `${dir}/feat_03_material.png` });

/* 7. 真实点击：目录构件 → 二级+选中卡片；库外构件 → 无反应 */
await page.evaluate(() => window.__POC_APP__.closePanel());
await page.waitForTimeout(200);
const pt = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  const rect = api.renderer.domElement.getBoundingClientRect();
  const ray = new THREE.Raycaster();
  ray.near = 0.05;
  const resolveTop = (obj) => {
    let n = obj;
    while (n && !n.userData.isComponent) n = n.parent;
    while (n && n.parent && n.parent.userData.isComponent) n = n.parent;
    return n;
  };
  const v3 = new THREE.Vector3(), p = new THREE.Vector3();
  const cat = window.__POC_APP__.buildModelCatalog();
  const chairs = cat.find((c) => c.key === "家具_桌椅组合_硬垫椅子").instances.map((x) => x.instanceId);
  const st = window.__POC_APP__.getState();
  for (const instId of chairs) {
    const info = st.importedComponents.get(instId);
    const pts = [];
    info.group.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const pos = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 50));
      for (let n = 0; n < pos.count; n += step) {
        v3.fromBufferAttribute(pos, n).applyMatrix4(o.matrixWorld);
        pts.push(v3.clone());
      }
    });
    for (const sp of pts) {
      p.copy(sp).project(api.camera);
      if (p.z > 1 || p.z < -1) continue;
      const x = rect.left + (p.x + 1) / 2 * rect.width;
      const y = rect.top + (1 - p.y) / 2 * rect.height;
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
      const ix = Math.round(x), iy = Math.round(y);
      const ndc = new THREE.Vector2(((ix - rect.left) / rect.width) * 2 - 1, -((iy - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, api.camera);
      const hits = ray.intersectObjects(api.gltfRoot.children, true);
      if (!hits.length) continue;
      const top = resolveTop(hits[0].object);
      if (top && top.userData.instanceId === instId) return { x: ix, y: iy, expectId: instId };
    }
  }
  return null;
});
if (pt && pt.expectId) {
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(400);
  report.clickSelect = await page.evaluate((id) => {
    const st = window.__POC_APP__.getState();
    const sel = st.importedSelection;
    const card = document.querySelector(".panel-scroll .pl-card.selected");
    return sel && sel.type === "component" && sel.instanceId === id
      ? { ok: true, name: sel.name, definitionName: sel.definitionName, instanceId: sel.instanceId,
          detail: st.modelNav.level === "detail", cardSelected: !!card }
      : { ok: false, sel, nav: st.modelNav };
  }, pt.expectId);
} else {
  report.clickSelect = { ok: false, reason: "no clickable catalog chair", pt };
}

report.errors = errors.slice(0, 8);
console.log(JSON.stringify(report, null, 2));
await browser.close();
fs.rmSync(userDataDir, { recursive: true, force: true });
