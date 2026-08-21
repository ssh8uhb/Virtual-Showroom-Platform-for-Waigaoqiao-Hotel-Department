import { chromium } from "playwright";
import fs from "node:fs";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 100; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);

const out = await page.evaluate(() => {
  const info = window.__POC_APP__.findImportedInstances("家具_座椅组合_软垫椅子")[0];
  const group = window.__POC_APP__.getState().importedComponents.get(info.instanceId).group;
  const clone = group.clone(true);
  clone.traverse((o) => { if (o.material) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); });
  const scene = new THREE.Scene();
  scene.add(clone);
  scene.updateMatrixWorld(true);

  // 1) 每个网格在世界空间（克隆体帧内）的实际尺寸
  const worldSizes = [];
  clone.traverse((o) => {
    if (!o.isMesh) return;
    const b = new THREE.Box3().setFromObject(o);
    const s = b.getSize(new THREE.Vector3());
    worldSizes.push({ n: o.name, s: [s.x, s.y, s.z].map((v) => +v.toFixed(1)), vis: o.visible });
  });
  worldSizes.sort((a, b) => Math.max(...b.s) - Math.max(...a.s));

  // 2) 总包围盒
  const box = new THREE.Box3().setFromObject(clone);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  clone.position.sub(center);
  scene.updateMatrixWorld(true);

  // 3) 渲染对照盒（48×18×37 @ 原点）+ 克隆体，分别截图
  function renderWith(obj) {
    const r = new THREE.WebGLRenderer({ antialias: false });
    r.setSize(128, 106, false);
    const sc = new THREE.Scene();
    sc.background = new THREE.Color(0xF5F7FA);
    sc.add(new THREE.AmbientLight(0xffffff, 0.9));
    const cam = new THREE.PerspectiveCamera(40, 128 / 106, 0.01, 10000);
    sc.add(obj);
    const maxDim = Math.max(size.x, size.y, size.z, 0.01);
    const dist = maxDim * 1.9;
    cam.position.copy(new THREE.Vector3(0.8, 0.7, 1.1).normalize().multiplyScalar(dist));
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    r.render(sc, cam);
    const url = r.domElement.toDataURL("image/png");
    r.dispose();
    return url;
  }
  const control = new THREE.Mesh(
    new THREE.BoxGeometry(size.x, size.y, size.z),
    new THREE.MeshLambertMaterial({ color: 0x1890ff })
  );
  return {
    bboxSize: [size.x, size.y, size.z].map((v) => +v.toFixed(1)),
    center: center.toArray().map((v) => +v.toFixed(1)),
    topWorldMeshes: worldSizes.slice(0, 10),
    controlUrl: renderWith(control),
    cloneUrl: renderWith(clone),
  };
});

const b64 = (u) => Buffer.from(u.split(",")[1], "base64");
fs.writeFileSync("D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/thumb_control.png", b64(out.controlUrl));
fs.writeFileSync("D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/thumb_clone2.png", b64(out.cloneUrl));
console.log(JSON.stringify({ bboxSize: out.bboxSize, center: out.center, topWorldMeshes: out.topWorldMeshes }, null, 2));
await browser.close();
