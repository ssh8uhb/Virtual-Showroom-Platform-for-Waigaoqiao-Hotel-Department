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
await page.waitForTimeout(1500);

const result = await page.evaluate(() => {
  const api = window.__POC_APP__;
  const cat = api.buildModelCatalog();
  const PLAN_SEAT_DEFS = ["家具_座椅组合_软垫椅子", "家具_桌椅组合_硬垫椅子", "家具_座椅组合_木质椅子"];
  const out = {};
  for (const def of PLAN_SEAT_DEFS) {
    const e = cat.find((c) => c.key === def);
    if (!e || !e.instances.length) continue;
    const rep = e.instances[0];
    const v = new THREE.Vector3();
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
    rep.group.updateWorldMatrix(true, false);
    rep.group.matrixWorld.decompose(pos, quat, scl);
    const scaleMM = [scl.x * 1000, scl.y * 1000, scl.z * 1000].map((v) => +v.toFixed(3));
    const localPts = [];
    const mInv = new THREE.Matrix4().copy(rep.group.matrixWorld).invert();
    rep.group.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const attr = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(attr.count / 3000));
      for (let n = 0; n < attr.count; n += step) {
        v.fromBufferAttribute(attr, n);
        v.applyMatrix4(o.matrixWorld).applyMatrix4(mInv);
        if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) localPts.push([v.x, v.z]);
      }
    });
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of localPts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }
    const bbox = {
      minX: +(minX * 1000).toFixed(1),
      maxX: +(maxX * 1000).toFixed(1),
      minZ: +(minZ * 1000).toFixed(1),
      maxZ: +(maxZ * 1000).toFixed(1),
    };
    // child node summary (component sub-structure)
    const children = [];
    const boxOf = (root, world) => {
      const box = new THREE.Box3();
      const v2 = new THREE.Vector3();
      root.traverse((o) => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        const attr = o.geometry.attributes.position;
        const step = Math.max(1, Math.floor(attr.count / 2000));
        for (let n = 0; n < attr.count; n += step) {
          v2.fromBufferAttribute(attr, n);
          v2.applyMatrix4(world ? o.matrixWorld : o.matrixWorld.clone().multiply(mInv));
          box.expandByPoint(v2);
        }
      });
      return box;
    };
    rep.group.traverse((o) => {
      if (o.parent === rep.group && o.name) {
        const cb = boxOf(o, false);
        const sz = cb.getSize(new THREE.Vector3());
        const ctr = cb.getCenter(new THREE.Vector3());
        const lp = new THREE.Vector3().copy(ctr).applyMatrix4(mInv);
        const wb = boxOf(o, true);
        const wc = wb.getCenter(new THREE.Vector3());
        children.push({
          name: o.name,
          worldCenterMM: [wc.x * 1000, wc.z * 1000].map((v) => +v.toFixed(1)),
          localCenterMM: [lp.x * 1000, lp.z * 1000].map((v) => +v.toFixed(1)),
        });
      }
    });
    const yawOf = (g) => {
      g.updateWorldMatrix(true, false);
      const q = new THREE.Quaternion();
      g.matrixWorld.decompose(new THREE.Vector3(), q, new THREE.Vector3());
      return new THREE.Euler().setFromQuaternion(q, "YXZ").y;
    };
    out[def] = {
      localBBoxMM: bbox,
      scaleMM,
      worldPosMM: [pos.x * 1000, pos.y * 1000, pos.z * 1000].map((v) => +v.toFixed(1)),
      childNames: children.slice(0, 12),
      repYawDeg: +((yawOf(rep.group) * 180) / Math.PI).toFixed(2),
      instances: e.instances.map((inst) => ({
        id: inst.instanceId,
        yawDeg: +((yawOf(inst.group) * 180) / Math.PI).toFixed(2),
      })),
    };
  }
  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
