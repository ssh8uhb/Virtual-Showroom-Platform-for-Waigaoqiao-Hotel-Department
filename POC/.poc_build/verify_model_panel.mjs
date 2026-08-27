import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });

await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 120; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);

const report = {};

/* 1. 目录数据（API 层） */
report.catalog = await page.evaluate(() => {
  const cat = window.__POC_APP__.buildModelCatalog();
  return cat.map((c) => ({
    key: c.key, cat: c.cat, replaceable: c.replaceable,
    displayName: c.displayName, count: c.totalCount, defs: c.defs.length,
    unitPrice: c.unitPrice, thumb: c.thumb,
  }));
});

/* 2. 打开模型面板 → 一级列表 */
await page.click('.nav-item:has-text("模型")');
await page.waitForTimeout(500);
report.level1 = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  const imgs = [...document.querySelectorAll(".panel-scroll .ant-card img")].map((e) => ({
    src: decodeURIComponent(e.src).split("/").pop(),
    loaded: e.naturalWidth > 0,
    w: Math.round(e.getBoundingClientRect().width),
    h: Math.round(e.getBoundingClientRect().height),
  }));
  return {
    tabs: [...document.querySelectorAll(".panel-scroll .ant-radio-button-wrapper")].map((e) => e.textContent.trim()),
    hasSoft: text.includes("家具_座椅组合_软垫椅子"),
    hasHard: text.includes("家具_桌椅组合_硬垫椅子"),
    hasWood: text.includes("家具_座椅组合_木质椅子"),
    hasLamp: text.includes("灯具"),
    hasCabinet: text.includes("柜子"),
    countText: text.includes("数量总计"),
    imgs,
    libImgLoaded: imgs.some((e) => e.src.includes("软垫椅子.jpg") && e.loaded),
    lampImgLoaded: imgs.some((e) => e.src.includes("灯具_001.jpg") && e.loaded),
  };
});
await page.screenshot({ path: `${dir}/model_01_list.png` });

/* 3. 过滤：座椅组合 */
await page.locator('.panel-scroll .ant-radio-button-wrapper', { hasText: /座\s*椅/ }).click();
await page.waitForTimeout(300);
report.filter = await page.evaluate(() => {
  const cards = [...document.querySelectorAll(".panel-scroll .ant-card")].map((e) => e.innerText);
  const cardText = cards.join("\n");
  return {
    noLampCard: !cardText.includes("灯具"),
    noCabinetCard: !cardText.includes("柜子"),
    seatCards: cards.filter((c) => c.includes("座椅组合")).length,
  };
});

/* 4. 硬垫椅子 → 二级 */
await page.click('.panel-scroll .ant-card:has-text("家具_桌椅组合_硬垫椅子")');
await page.waitForTimeout(500);
report.level2 = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  const cards = [...document.querySelectorAll(".panel-scroll .ant-card")];
  return {
    hasBack: text.includes("返回"),
    breadcrumb: text.includes("座椅组合 / 家具_桌椅组合_硬垫椅子"),
    instanceCards: cards.filter((e) => /实例 \d+\/20/.test(e.innerText)).length,
    replaceBtns: [...document.querySelectorAll(".panel-scroll button")].filter((e) => /替\s*换/.test(e.innerText)).length,
    hasPrice: text.includes("单价：¥"),
  };
});
await page.screenshot({ path: `${dir}/model_02_detail.png` });

/* 5. 实例 1 → 替换 → 抽屉 */
const instCard = page.locator('.panel-scroll .ant-card', { hasText: /实例 1\/20/ }).first();
await instCard.locator("button", { hasText: /替\s*换/ }).click();
await page.waitForTimeout(600);
report.drawer = await page.evaluate(() => {
  const d = document.querySelector(".ant-drawer");
  if (!d) return { open: false };
  const text = d.innerText;
  return {
    open: true,
    title: (document.querySelector(".ant-drawer-title") || {}).innerText || "",
    options: ["软垫椅子", "硬垫椅子", "木质椅子"].filter((n) => text.includes(n)),
    priceText: text.includes("¥") && text.includes("/件"),
    imgCount: d.querySelectorAll("img").length,
  };
});
await page.screenshot({ path: `${dir}/model_03_drawer.png` });

/* 6. 选择「软垫椅子」→ 真实 GLB 替换 */
await page.click('.ant-drawer [data-lib-id="lib-soft-chair"]');
await page.waitForTimeout(3000);
report.replaced = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const cat = window.__POC_APP__.buildModelCatalog();
  const hard = cat.find((c) => c.key === "家具_桌椅组合_硬垫椅子");
  const inst = hard.instances[0];
  const rep = st.importedModelReplacements[inst.instanceId];
  const panelText = document.querySelector(".panel-scroll").innerText;
  let origHidden = false;
  const info = st.importedComponents.get(inst.instanceId);
  origHidden = info.group.visible === false;
  let repSize = null;
  let repPos = null;
  let origBase = null;
  if (rep) {
    const box = new THREE.Box3().setFromObject(rep.group);
    const sz = box.getSize(new THREE.Vector3());
    repSize = { w: +sz.x.toFixed(2), h: +sz.y.toFixed(2), d: +sz.z.toFixed(2) };
    repPos = { x: +rep.group.position.x.toFixed(3), y: +rep.group.position.y.toFixed(3), z: +rep.group.position.z.toFixed(3) };
    const ob = new THREE.Box3().setFromObject(info.group);
    const c = ob.getCenter(new THREE.Vector3());
    origBase = { x: +c.x.toFixed(3), y: +ob.min.y.toFixed(3), z: +c.z.toFixed(3) };
  }
  return {
    applied: rep ? rep.libId : null,
    origHidden,
    repSize,
    repPos,
    origBase,
    drawerClosed: !document.querySelector(".ant-drawer-open"),
    tagShown: panelText.includes("已替换：软垫椅子"),
  };
});
await page.screenshot({ path: `${dir}/model_04_replaced.png` });

/* 7. 恢复 */
await page.locator('.panel-scroll .ant-card', { hasText: /实例 1\/20/ }).locator("button", { hasText: /恢\s*复/ }).click();
await page.waitForTimeout(400);
report.restored = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const cat = window.__POC_APP__.buildModelCatalog();
  const hard = cat.find((c) => c.key === "家具_桌椅组合_硬垫椅子");
  const inst = hard.instances[0];
  return {
    appCleared: !st.importedModelReplacements[inst.instanceId],
    visible: st.importedComponents.get(inst.instanceId).group.visible,
    tagGone: !document.querySelector(".panel-scroll").innerText.includes("已替换：软垫椅子"),
  };
});

/* 8. 虚拟组件（灯具）→ 二级提示，无替换按钮 */
await page.locator('.panel-scroll button', { hasText: /返\s*回/ }).click();
await page.waitForTimeout(300);
console.log("AFTER BACK:", JSON.stringify(await page.evaluate(() => ({
  nav: window.__POC_APP__.getState().modelNav,
  text: document.querySelector(".panel-scroll").innerText.slice(0, 300),
})), null, 2));
await page.locator('.panel-scroll .ant-radio-button-wrapper', { hasText: /全\s*部/ }).click();
await page.waitForTimeout(300);
console.log("AFTER ALL:", JSON.stringify(await page.evaluate(() => ({
  nav: window.__POC_APP__.getState().modelNav,
  text: document.querySelector(".panel-scroll").innerText.slice(0, 400),
})), null, 2));
await page.click('.panel-scroll .ant-card:has-text("灯具")');
await page.waitForTimeout(400);
report.virtual = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  return {
    warning: text.includes("不在 POC 模型替换范围内"),
    virtualNote: text.includes("虚拟组件说明"),
    replaceBtns: [...document.querySelectorAll(".panel-scroll button")].filter((e) => /替\s*换/.test(e.innerText)).length,
  };
});

report.errors = errors.slice(0, 8);
console.log(JSON.stringify(report, null, 2));
await browser.close();
