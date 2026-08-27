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
  const fin = api.buildFinishCatalog();
  const out = [];
  for (const def of ["墙顶地_地面_拼花地板", "墙顶地_地面_大理石"]) {
    const e = fin.find((c) => c.defName === def);
    if (!e) continue;
    for (const inst of e.instances) {
      inst.group.updateWorldMatrix(true, true);
      let meshCount = 0, verts = 0;
      const v = new THREE.Vector3();
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      inst.group.traverse((o) => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        meshCount++;
        const attr = o.geometry.attributes.position;
        verts += attr.count;
        for (let n = 0; n < attr.count; n++) {
          v.fromBufferAttribute(attr, n);
          v.applyMatrix4(o.matrixWorld);
          minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
          minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
        }
      });
      out.push({
        def,
        id: inst.instanceId,
        meshCount,
        verts,
        bboxMM: [minX * 1000, minZ * 1000, maxX * 1000, maxZ * 1000].map((x) => +x.toFixed(1)),
      });
    }
  }
  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
