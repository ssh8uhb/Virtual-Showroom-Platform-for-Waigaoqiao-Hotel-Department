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
  const out = {};
  for (const c of cat) {
    if (!/椅子|座椅|桌椅/.test(c.key)) continue;
    const boxes = c.instances.map((inst) => {
      const b = new THREE.Box3().setFromObject(inst.group);
      const size = b.getSize(new THREE.Vector3());
      const center = b.getCenter(new THREE.Vector3());
      return {
        sizeMM: [size.x * 1000, size.y * 1000, size.z * 1000].map((v) => +v.toFixed(1)),
        centerMM: [center.x * 1000, center.y * 1000, center.z * 1000].map((v) => +v.toFixed(1)),
        instanceId: inst.instanceId,
      };
    });
    out[c.key] = { count: c.instances.length, first: boxes[0], all: boxes };
  }
  return out;
});
console.log(JSON.stringify(result, null, 2));
await browser.close();
