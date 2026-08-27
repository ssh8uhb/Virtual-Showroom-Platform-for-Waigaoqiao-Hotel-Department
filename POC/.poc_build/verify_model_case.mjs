import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 120; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);

/* 用户场景：家具_座椅组合_木质椅子 → 家具_桌椅组合_硬垫椅子 */
const out = await page.evaluate(async () => {
  const st = window.__POC_APP__.getState();
  const cat = window.__POC_APP__.buildModelCatalog();
  const wood = cat.find((c) => c.key === "家具_座椅组合_木质椅子");
  const inst = wood.instances[0];
  const info = st.importedComponents.get(inst.instanceId);
  const origBox = new THREE.Box3().setFromObject(info.group);
  const origSize = origBox.getSize(new THREE.Vector3());
  const origBase = new THREE.Vector3();
  origBase.copy(origBox.getCenter(new THREE.Vector3()));
  origBase.y = origBox.min.y;

  await window.__POC_APP__.replaceImportedModel(inst.instanceId, "lib-hard-chair");
  // 等待 GLB 加载并替换完成
  for (let i = 0; i < 40; i++) {
    if (st.importedModelReplacements[inst.instanceId]) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const rep = st.importedModelReplacements[inst.instanceId];
  if (!rep) return { ok: false };
  const gb = new THREE.Box3().setFromObject(rep.group);
  const gs = gb.getSize(new THREE.Vector3());
  return {
    ok: true,
    origSize: origSize.toArray().map((v) => +v.toFixed(2)),
    repSize: gs.toArray().map((v) => +v.toFixed(2)),
    repPos: rep.group.position.toArray().map((v) => +v.toFixed(3)),
    origBase: origBase.toArray().map((v) => +v.toFixed(3)),
    posMatch: Math.abs(rep.group.position.x - origBase.x) < 0.01
      && Math.abs(rep.group.position.y - origBase.y) < 0.01
      && Math.abs(rep.group.position.z - origBase.z) < 0.01,
  };
});
console.log(JSON.stringify(out, null, 2));
await browser.close();
