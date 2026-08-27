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
  const defs = ["家具_座椅组合_软垫椅子", "家具_桌椅组合_硬垫椅子", "家具_座椅组合_木质椅子"];
  const out = {};
  for (const def of defs) {
    const e = cat.find((c) => c.key === def);
    if (!e || !e.instances.length) continue;
    const items = e.instances.map((inst) => {
      inst.group.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(inst.group);
      const sz = box.getSize(new THREE.Vector3());
      const ctr = box.getCenter(new THREE.Vector3());
      const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
      inst.group.matrixWorld.decompose(pos, quat, scl);
      const yaw = new THREE.Euler().setFromQuaternion(quat, "YXZ").y;
      return {
        id: inst.instanceId,
        sizeMM: [sz.x, sz.z].map((v) => +(v * 1000).toFixed(1)),
        centerMM: [ctr.x, ctr.z].map((v) => +(v * 1000).toFixed(1)),
        posMM: [pos.x, pos.z].map((v) => +(v * 1000).toFixed(1)),
        yawDeg: +((yaw * 180) / Math.PI).toFixed(2),
        scale: [scl.x, scl.y, scl.z].map((v) => +v.toFixed(5)),
      };
    });
    const rep = items[0];
    const rRep = (180 - rep.yawDeg) * (Math.PI / 180);
    const offset = [rep.centerMM[0] - rep.posMM[0], rep.centerMM[1] - rep.posMM[1]];
    const cos = Math.cos(-rRep), sin = Math.sin(-rRep);
    const blockCenter = [offset[0] * cos - offset[1] * sin, offset[0] * sin + offset[1] * cos];
    out[def] = {
      items,
      repBlockCenterMM: blockCenter.map((v) => +v.toFixed(1)),
    };
  }
  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
