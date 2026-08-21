import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 100; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);

const report = {};
report.names = await page.evaluate(() => {
  const find = (kw) => window.__POC_APP__.findImportedInstances(kw).length;
  return {
    软垫椅子: find("家具_座椅组合_软垫椅子"),
    硬垫椅子: find("家具_桌椅组合_硬垫椅子"),
    拼花地板: find("墙顶地_地面_拼花地板"),
    大理石: find("墙顶地_地面_大理石"),
    木质椅子: find("家具_座椅组合_木质椅子"),
    取餐台: find("取餐台"),
  };
});

/* 1. 模型替换：软垫椅子 -> 构件库硬垫椅子.glb */
const chair = await page.evaluate(() => window.__POC_APP__.findImportedInstances("家具_座椅组合_软垫椅子")[0]);
await page.evaluate((id) => window.__POC_APP__.selectImportedComponent(id), chair.instanceId);
await page.waitForTimeout(300);
report.modelPanel = await page.evaluate(() => ({
  level2: document.body.innerText.includes("当前构件") && document.body.innerText.includes("尺寸序列"),
}));
await page.click(".imported-curr-card");
await page.waitForTimeout(200);
report.modelPanel.replaceList = await page.evaluate(() => document.body.innerText.includes("同类构件库替换"));
await page.evaluate(({ id, file }) => window.__POC_APP__.replaceImportedComponentWithModel(id, file),
  { id: chair.instanceId, file: "家具_桌椅组合_硬垫椅子.glb" });
for (let i = 0; i < 60; i++) {
  const ok = await page.evaluate((id) => !!window.__POC_APP__.getState().importedReplacements[id], chair.instanceId);
  if (ok) break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(800);
report.modelReplaced = await page.evaluate((id) => {
  const api = window.__POC_APP__.threeApi;
  const st = window.__POC_APP__.getState();
  const rep = st.importedReplacements[id];
  const info = st.importedComponents.get(id);
  let size = null;
  let align = null;
  if (rep && rep.group) {
    api.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rep.group);
    size = box.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3));
    const cb = new THREE.Box3().setFromObject(info.group);
    align = {
      compBottomCenter: [((cb.min.x + cb.max.x) / 2), cb.min.y, ((cb.min.z + cb.max.z) / 2)].map((v) => +v.toFixed(3)),
      repBottomCenter: [((box.min.x + box.max.x) / 2), box.min.y, ((box.min.z + box.max.z) / 2)].map((v) => +v.toFixed(3)),
    };
  }
  return {
    replaced: !!rep,
    isModel: rep && rep.model,
    origHidden: info.group.visible === false,
    size,
    align,
    children: rep && rep.group ? rep.group.children.length : 0,
  };
}, chair.instanceId);
await page.screenshot({ path: `${dir}/renamed_01_model_replace.png` });

await page.evaluate((id) => window.__POC_APP__.restoreImportedComponent(id), chair.instanceId);
await page.waitForTimeout(300);
report.modelRestored = await page.evaluate((id) => {
  const st = window.__POC_APP__.getState();
  return { replaced: !!st.importedReplacements[id], visible: st.importedComponents.get(id).group.visible };
}, chair.instanceId);

/* 2. 材质替换：拼花地板 -> 浅橡木 */
const floor = await page.evaluate(() => window.__POC_APP__.findImportedInstances("墙顶地_地面_拼花地板")[0]);
await page.evaluate((id) => window.__POC_APP__.selectImportedComponent(id), floor.instanceId);
await page.waitForTimeout(300);
report.materialPanel = await page.evaluate(() => ({
  title: document.body.innerText.includes("材质替换（不换模型）"),
  hasOak: document.body.innerText.includes("浅橡木"),
}));
report.materialApplied = await page.evaluate((id) => {
  const st = window.__POC_APP__.getState();
  const info = st.importedComponents.get(id);
  let mesh = null;
  info.group.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const before = mesh.material.color.getHexString();
  window.__POC_APP__.applyImportedComponentMaterial(id, "oak");
  const after = mesh.material.color.getHexString();
  const app = st.importedCompMaterialApps[id];
  window.__POC_APP__.restoreImportedComponentMaterial(id);
  const restored = mesh.material.color.getHexString();
  return { before, after, app, restored, oak: window.POC.data.texLibrary.oak.base };
}, floor.instanceId);
await page.screenshot({ path: `${dir}/renamed_02_material.png` });

report.errors = errors.slice(0, 8);
console.log(JSON.stringify(report, null, 2));
await browser.close();
