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
  const threeApi = api.threeApi;
  threeApi.gltfRoot.updateWorldMatrix(true, false);
  const v = new THREE.Vector3();
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
  const hull = (pts) => {
    const P = pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (P.length < 3) return P;
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of P) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  };
  const samplePts = (group, local) => {
    group.updateWorldMatrix(true, false);
    group.matrixWorld.decompose(pos, quat, new THREE.Vector3());
    const qInv = quat.clone().invert();
    const pts = [];
    group.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const attr = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(attr.count / 400));
      for (let n = 0; n < attr.count; n += step) {
        v.fromBufferAttribute(attr, n);
        if (local) v.applyMatrix4(o.matrixWorld).sub(pos).applyQuaternion(qInv);
        else v.applyMatrix4(o.matrixWorld);
        pts.push([v.x * 1000, v.z * 1000]);
      }
    });
    return hull(pts);
  };
  const summarize = (pts) => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { n: pts.length, minX: +Math.min(...xs).toFixed(1), maxX: +Math.max(...xs).toFixed(1), minY: +Math.min(...ys).toFixed(1), maxY: +Math.max(...ys).toFixed(1) };
  };
  const cat = api.buildModelCatalog();
  const fin = api.buildFinishCatalog();
  const PLAN_FLOOR_DEFS = ["墙顶地_地面_拼花地板", "墙顶地_地面_大理石"];
  const PLAN_SEAT_DEFS = ["家具_座椅组合_软垫椅子", "家具_桌椅组合_硬垫椅子", "家具_座椅组合_木质椅子"];
  const floors = [];
  for (const def of PLAN_FLOOR_DEFS) {
    const e = fin.find((c) => c.defName === def);
    if (!e) continue;
    for (const inst of e.instances) floors.push({ name: def, ...summarize(samplePts(inst.group, false)) });
  }
  const blocks = [], inserts = [];
  for (const def of PLAN_SEAT_DEFS) {
    const e = cat.find((c) => c.key === def);
    if (!e || !e.instances.length) continue;
    const rep = e.instances[0];
    blocks.push({ name: def, ...summarize(samplePts(rep.group, true)) });
    for (const inst of e.instances) {
      const wp = new THREE.Vector3();
      inst.group.updateWorldMatrix(true, false);
      inst.group.matrixWorld.decompose(wp, new THREE.Quaternion(), new THREE.Vector3());
      inserts.push({ block: def, x: +((wp.x * 1000).toFixed(1)), y: +((wp.z * 1000).toFixed(1)) });
    }
  }
  return { floors, blocks, insertCounts: Object.fromEntries(inserts.map((i) => [i.block, 1]).reduce((m, e) => m.set(e, (m.get(e) || 0) + 1), new Map())) };
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
