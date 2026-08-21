import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(1200);
await page.click('.nav-item:has-text("文件")');
await page.setInputFiles(".t001-upload input[type=file]", glb);
for (let i = 0; i < 100; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);

const iso = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const target = window.__POC_APP__.findImportedInstances("取餐台")[0];
  window.__POC_APP__.selectImportedComponent(target.instanceId);
  const sel = st.importedSelection;
  const info = st.importedComponents.get(sel.instanceId);
  const groupMeshes = [];
  info.group.traverse((o) => { if (o.isMesh) groupMeshes.push(o); });
  const lit = (m) => {
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    return mats.some((x) => x.emissive && x.emissive.b > 0.5 && x.emissive.g > 0.5 && x.emissive.r < 0.3);
  };
  const offenders = [];
  for (const v of st.importedComponents.values()) {
    if (v.instanceId === sel.instanceId) continue;
    let n = 0;
    v.group.traverse((o) => { if (o.isMesh && lit(o)) n++; });
    if (n > 0) offenders.push({ id: v.instanceId, name: v.name, def: v.definitionName, lit: n });
  }
  offenders.sort((a, b) => b.lit - a.lit);
  const targetSet = new Set(groupMeshes);
  const offenderDetail = [];
  for (const v of st.importedComponents.values()) {
    if (v.instanceId === sel.instanceId) continue;
    let shared = 0, foreign = 0;
    v.group.traverse((o) => {
      if (o.isMesh && lit(o)) {
        if (targetSet.has(o)) shared++; else foreign++;
      }
    });
    if (shared + foreign > 0) {
      offenderDetail.push({ id: v.instanceId, name: v.name, def: v.definitionName, shared, foreign });
    }
  }
  offenderDetail.sort((a, b) => (b.shared + b.foreign) - (a.shared + a.foreign));
  // 检查一个未被点亮的实例网格，其材质是否与目标组内网格共享
  let other = null;
  for (const v of st.importedComponents.values()) {
    if (v.instanceId === sel.instanceId) continue;
    v.group.traverse((o) => { if (o.isMesh && !other) other = o; });
    if (other) break;
  }
  const matOf = (m) => (Array.isArray(m.material) ? m.material : [m.material])[0];
  const shareMap = {};
  groupMeshes.forEach((m, i) => { if (i < 5) shareMap[i] = matOf(m) === matOf(other); });
  // 目标组与“同定义其他实例”的对象/材质身份对比
  const twins = [];
  const sameGroupEntries = [];
  for (const v of st.importedComponents.values()) {
    if (v.instanceId === sel.instanceId) continue;
    if (v.group === info.group) {
      sameGroupEntries.push({ id: v.instanceId, name: v.name, def: v.definitionName });
    }
    if (v.definitionName !== info.definitionName && v.name !== info.name) continue;
    let m2 = null;
    v.group.traverse((o) => { if (o.isMesh && !m2) m2 = o; });
    if (m2) {
      twins.push({
        id: v.instanceId,
        sameGroupObj: v.group === info.group,
        groupName: v.group.name,
        sameMeshObj: m2 === groupMeshes[0],
        sameMat: matOf(m2) === matOf(groupMeshes[0]),
        lit: lit(m2),
        meshName: m2.name,
      });
    }
  }
  return {
    targetUid: sel.instanceId,
    groupMeshCount: groupMeshes.length,
    groupLit: groupMeshes.filter(lit).length,
    otherUid: other && other.userData.componentInstanceId,
    otherLit: other ? lit(other) : null,
    firstGroupMeshUid: groupMeshes[0] && groupMeshes[0].userData.componentInstanceId,
    shareWithOther: Object.values(shareMap),
    twins,
    sameGroupEntries,
    offenders: offenders.slice(0, 10),
    totalOffenderMeshes: offenders.reduce((s, o) => s + o.lit, 0),
    offenderDetail: offenderDetail.slice(0, 6),
  };
});
console.log(JSON.stringify(iso, null, 2));
await browser.close();
