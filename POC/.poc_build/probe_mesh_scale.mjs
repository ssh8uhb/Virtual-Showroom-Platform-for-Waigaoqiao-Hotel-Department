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
  const def = "家具_桌椅组合_硬垫椅子";
  const e = cat.find((c) => c.key === def);
  const rep = e.instances[0];
  rep.group.updateWorldMatrix(true, true);
  const meshes = [];
  rep.group.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  const m = meshes[0];
  const g = m.geometry.attributes.position;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < g.count; i += 10) {
    v.fromBufferAttribute(g, i);
    minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
    minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
  }
  const rawBox = { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
  const mat = m.matrixWorld.elements;
  const sX = Math.hypot(mat[0], mat[1], mat[2]);
  const sY = Math.hypot(mat[4], mat[5], mat[6]);
  const sZ = Math.hypot(mat[8], mat[9], mat[10]);
  const t = [mat[12], mat[13], mat[14]];
  const worldBox = new THREE.Box3().setFromObject(rep.group);
  return {
    meshCount: meshes.length,
    meshName: m.name,
    rawBox,
    rawSpanMM: [maxX - minX, maxY - minY, maxZ - minZ].map((v) => +(v * 1000).toFixed(1)),
    matrixScale: [sX, sY, sZ],
    matrixTrans: t,
    worldBoxMM: {
      min: worldBox.min.toArray().map((v) => +(v * 1000).toFixed(1)),
      max: worldBox.max.toArray().map((v) => +(v * 1000).toFixed(1)),
    },
  };
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
