import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });
await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 100; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);

const report = {};

/* 1. 模型面板一级：分类分组 */
await page.click('.nav-item:has-text("模型")');
await page.waitForTimeout(300);
report.level1 = await page.evaluate(() => {
  const body = document.body.innerText;
  return {
    hasChairGroup: body.includes("桌椅组合"),
    hasSoftChair: body.includes("软垫椅子"),
    hasHardChair: body.includes("硬垫椅子"),
    noOtherGroup: !body.includes("其它家具"),
    noBedGroup: !body.includes("床 · "),
    noFinishGroup: !body.includes("地面 · "),
    catalog: window.__POC_APP__.importedCatalogSummary().slice(0, 6),
  };
});

/* 2. 搜索过滤 */
await page.fill('input[placeholder*="搜索构件"]', "软垫");
await page.waitForTimeout(300);
report.search = await page.evaluate(() => {
  const body = document.body.innerText;
  const cards = [...document.querySelectorAll(".ant-btn")].filter((b) => b.textContent.includes("软垫椅子")).length;
  return { onlySoft: body.includes("软垫椅子") && !body.includes("硬垫椅子"), cards };
});
await page.fill('input[placeholder*="搜索构件"]', "");

/* 3. 进入二级：软垫椅子 */
await page.locator("button", { hasText: "软垫椅子" }).first().click();
await page.waitForTimeout(400);
report.level2 = await page.evaluate(() => ({
  nav: window.__POC_APP__.importedPanelNav(),
  breadcrumb: document.body.innerText.includes("桌椅组合") && document.body.innerText.includes("软垫椅子"),
  hasInfo: document.body.innerText.includes("实测尺寸") && document.body.innerText.includes("单价"),
  hasSize: document.body.innerText.includes("尺寸序列") && document.body.innerText.includes("1.8m 紧凑"),
  hasInstances: document.body.innerText.includes("实例："),
}));
await page.screenshot({ path: `${dir}/mp_01_level2.png` });

/* 4. 点卡片 → 同类替换 → 选硬垫椅子 */
await page.click(".imported-curr-card");
await page.waitForTimeout(300);
report.replaceList = await page.evaluate(() => ({
  title: document.body.innerText.includes("同类构件库替换"),
  hasThree: ["软垫椅子", "硬垫椅子", "木质椅子"].every((n) => document.body.innerText.includes(n)),
}));
await page.locator("li", { hasText: "硬垫椅子" }).locator("button").filter({ hasText: "替" }).first().click();
for (let i = 0; i < 60; i++) {
  const ok = await page.evaluate(() => {
    const st = window.__POC_APP__.getState();
    const sel = st.importedSelection;
    return sel && !!st.importedReplacements[sel.instanceId];
  });
  if (ok) break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(800);
report.replaced = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  const st = window.__POC_APP__.getState();
  const sel = st.importedSelection;
  const rep = st.importedReplacements[sel.instanceId];
  const info = st.importedComponents.get(sel.instanceId);
  let align = null, scale = null;
  if (rep && rep.group) {
    api.scene.updateMatrixWorld(true);
    const rb = new THREE.Box3().setFromObject(rep.group);
    const cb = new THREE.Box3().setFromObject(info.group);
    align = {
      comp: [((cb.min.x + cb.max.x) / 2), cb.min.y, ((cb.min.z + cb.max.z) / 2)].map((v) => +v.toFixed(3)),
      rep: [((rb.min.x + rb.max.x) / 2), rb.min.y, ((rb.min.z + rb.max.z) / 2)].map((v) => +v.toFixed(3)),
    };
    scale = rep.group.scale.x;
  }
  return {
    model: rep && rep.model,
    specKey: rep && rep.specKey,
    origHidden: info.group.visible === false,
    align, scale,
    tagShown: document.body.innerText.includes("已替换为 家具_桌椅组合_硬垫椅子"),
  };
});
await page.screenshot({ path: `${dir}/mp_02_replaced.png` });

/* 5. 尺寸切换 S：缩放比例 = 1.8/2.1，价格 1400 */
await page.locator("button", { hasText: "S · 1.8m 紧凑" }).first().click();
await page.waitForTimeout(400);
report.sizeS = await page.evaluate(() => {
  const api = window.__POC_APP__.threeApi;
  const st = window.__POC_APP__.getState();
  const sel = st.importedSelection;
  const rep = st.importedReplacements[sel.instanceId];
  return {
    scale: rep && +rep.group.scale.x.toFixed(5),
    expected: +(0.001 * 1.8 / 2.1).toFixed(5),
    sizeKey: st.importedSizes[sel.instanceId],
    priceShown: document.body.innerText.includes("¥1,400"),
  };
});

/* 6. 还原 */
await page.locator("button").filter({ hasText: "还" }).first().click();
await page.waitForTimeout(300);
report.restored = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const sel = st.importedSelection;
  return { replaced: !!st.importedReplacements[sel.instanceId], visible: st.importedComponents.get(sel.instanceId).group.visible };
});

/* 7. 材质面板两级 */
await page.click('.nav-item:has-text("材质")');
await page.waitForTimeout(300);
report.finishLevel1 = await page.evaluate(() => {
  const body = document.body.innerText;
  return { hasParquet: body.includes("拼花地板"), hasMarble: body.includes("大理石"), hasX2: body.includes("×2") };
});
await page.locator("button", { hasText: "拼花地板" }).first().click();
await page.waitForTimeout(400);
report.finishLevel2 = await page.evaluate(() => ({
  nav: window.__POC_APP__.importedPanelNav(),
  hasSwatches: document.body.innerText.includes("材质替换（不换模型）") && document.body.innerText.includes("浅橡木"),
}));
await page.locator("button", { hasText: "浅橡木" }).first().click();
await page.waitForTimeout(300);
report.materialApplied = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const sel = st.importedSelection;
  const info = st.importedComponents.get(sel.instanceId);
  let mesh = null;
  info.group.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  return {
    app: st.importedCompMaterialApps[sel.instanceId],
    color: mesh.material.color.getHexString(),
    oak: "#C9A876",
  };
});
await page.screenshot({ path: `${dir}/mp_03_material.png` });

report.errors = errors.slice(0, 8);
console.log(JSON.stringify(report, null, 2));
await browser.close();
