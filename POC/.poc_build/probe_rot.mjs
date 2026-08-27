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

/* 三个库件分别替换到对应的场景实例，检查竖直高度与位置 */
const cases = [
  { def: "家具_座椅组合_木质椅子", lib: "lib-hard-chair", label: "木质→硬垫" },
  { def: "家具_桌椅组合_硬垫椅子", lib: "lib-soft-chair", label: "硬垫→软垫" },
  { def: "家具_座椅组合_软垫椅子", lib: "lib-wood-chair", label: "软垫→木质" },
];
const results = {};
for (const c of cases) {
  results[c.label] = await page.evaluate(async (c) => {
    const st = window.__POC_APP__.getState();
    const cat = window.__POC_APP__.buildModelCatalog();
    const entry = cat.find((x) => x.key === c.def);
    const inst = entry.instances[0];
    const info = st.importedComponents.get(inst.instanceId);
    const ob = new THREE.Box3().setFromObject(info.group);
    const origSize = ob.getSize(new THREE.Vector3());
    const base = new THREE.Vector3();
    base.copy(ob.getCenter(new THREE.Vector3()));
    base.y = ob.min.y;

    await window.__POC_APP__.replaceImportedModel(inst.instanceId, c.lib);
    for (let i = 0; i < 40; i++) {
      if (st.importedModelReplacements[inst.instanceId]) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    const rep = st.importedModelReplacements[inst.instanceId];
    if (!rep) return { ok: false };
    const gb = new THREE.Box3().setFromObject(rep.group);
    const gs = gb.getSize(new THREE.Vector3());
    const p = rep.group.position;
    // 朝向比对：库件内部 ROOT 后 SU-Z→GLB-Y；替换件组旋转 q 应用后，
    // 世界“向上”应为 +Y；水平长轴方向应与原实例的 SU-X 一致
    const q = rep.group.quaternion.clone();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const suX = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const origQuat = new THREE.Quaternion();
    info.group.matrixWorld.decompose(new THREE.Vector3(), origQuat, new THREE.Vector3());
    const origSuX = new THREE.Vector3(1, 0, 0).applyQuaternion(origQuat); // 原实例世界 X（含 ROOT）
    await window.__POC_APP__.restoreImportedModel(inst.instanceId);
    return {
      ok: true,
      origH: +origSize.y.toFixed(2),
      repDims: gs.toArray().map((v) => +v.toFixed(2)),
      repHeight: +gs.y.toFixed(2),
      posMatch: Math.abs(p.x - base.x) < 0.01 && Math.abs(p.y - base.y) < 0.01 && Math.abs(p.z - base.z) < 0.01,
      upright: gs.y < 1.5 && gs.y > 0.5, // 竖直高度应为桌椅高度(~0.9m)，侧躺则为 2m+
      upDir: up.toArray().map((v) => +v.toFixed(2)),
      upIsVertical: Math.abs(up.y) > 0.98,
      xDir: suX.toArray().map((v) => +v.toFixed(2)),
      origXDir: origSuX.toArray().map((v) => +v.toFixed(2)),
    };
  }, c);
}
console.log(JSON.stringify(results, null, 2));
await browser.close();
