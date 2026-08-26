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
  const cat = window.__POC_APP__.buildFinishCatalog();
  return cat.map((c) => ({
    defName: c.defName,
    category: c.category,
    replaceable: c.replaceable,
    unitPrice: c.unitPrice,
    totalArea: +c.totalArea.toFixed(2),
    instances: c.instances.map((x) => ({
      instanceId: x.instanceId,
      area: +(window.__POC_APP__.getState().finishAreas[x.instanceId] || 0).toFixed(2),
    })),
  }));
});

/* 2. 打开材质面板 → 一级列表 */
await page.click('.nav-item:has-text("材质")');
await page.waitForTimeout(400);
report.level1 = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  const cardImgs = [...document.querySelectorAll(".panel-scroll .ant-card img")].map((e) => ({
    src: decodeURIComponent(e.src),
    w: e.getBoundingClientRect().width,
    h: e.getBoundingClientRect().height,
    loaded: e.naturalWidth > 0,
  }));
  return {
    tabs: [...document.querySelectorAll(".panel-scroll .ant-radio-button-wrapper")].map((e) => e.textContent.trim()),
    cardNames: [...document.querySelectorAll(".panel-scroll .ant-card")].map((e) => (e.innerText || "").split("\n")[0]).filter(Boolean),
    hasFloor: text.includes("墙顶地_地面_拼花地板"),
    hasMarble: text.includes("墙顶地_地面_大理石"),
    hasCeiling: text.includes("中岛天花"),
    areaText: text.includes("面积总计"),
    cardImgs,
    marbleImg: cardImgs.some((e) => e.src.includes("大理石.png") && e.loaded),
    parquetImg: cardImgs.some((e) => e.src.includes("拼花地板.png") && e.loaded),
  };
});
await page.screenshot({ path: `${dir}/finish_01_list.png` });

/* 3. 过滤：地面 */
await page.locator('.panel-scroll .ant-radio-button-wrapper', { hasText: /地\s*面/ }).click();
await page.waitForTimeout(300);
report.filter = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  return {
    noCeiling: !text.includes("中岛天花"),
    hasFloor: text.includes("拼花地板"),
  };
});

/* 4. 点击拼花地板卡片 → 二级 */
await page.click('.panel-scroll .ant-card:has-text("墙顶地_地面_拼花地板")');
await page.waitForTimeout(500);
report.level2 = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  const imgs = [...document.querySelectorAll(".panel-scroll .ant-card img")].map((e) => ({
    src: decodeURIComponent(e.src).split("/").pop(),
    w: Math.round(e.getBoundingClientRect().width),
    h: Math.round(e.getBoundingClientRect().height),
    loaded: e.naturalWidth > 0,
  }));
  return {
    hasBack: text.includes("返回"),
    hasBreadcrumb: text.includes("地面 / 墙顶地_地面_拼花地板"),
    instanceCards: [...document.querySelectorAll(".panel-scroll .ant-card")].filter((e) => e.innerText.includes("实例 1/2") || e.innerText.includes("实例 2/2")).length,
    hasReplaceBtns: [...document.querySelectorAll(".panel-scroll button")].filter((e) => /替\s*换/.test(e.innerText)).length,
    hasUnitPrice: text.includes("单价：¥"),
    imgs,
    parquetImg: imgs.some((e) => e.src.includes("拼花地板.png") && e.loaded),
    smallEnough: imgs.every((e) => e.w <= 90 && e.h <= 70),
  };
});
await page.screenshot({ path: `${dir}/finish_02_detail.png` });

/* 5. 第一个实例 → 替换 → 抽屉 */
const instCard = page.locator('.panel-scroll .ant-card', { hasText: /实例 1\/2/ }).first();
await instCard.locator("button", { hasText: /替\s*换/ }).click();
await page.waitForTimeout(600);
report.drawer = await page.evaluate(() => {
  const d = document.querySelector(".ant-drawer");
  if (!d) return { open: false };
  const text = d.innerText;
  return {
    open: true,
    title: (document.querySelector(".ant-drawer-title") || {}).innerText || "",
    materialNames: ["胡桃木拼花地板", "浅灰色大理石瓷砖", "米灰色仿古地砖", "浅灰色木纹地板", "灰色大理石纹地砖", "灰色仿古地砖"].filter((n) => text.includes(n)),
    priceText: text.includes("¥") && text.includes("/㎡"),
    imgCount: d.querySelectorAll("img").length,
  };
});
await page.screenshot({ path: `${dir}/finish_03_drawer.png` });

/* 6. 选择「胡桃木拼花地板」→ 替换生效 */
await page.click('.ant-drawer [data-material-id="floor-herringbone-walnut"]');
await page.waitForTimeout(800);
console.log("STEP6 state:", JSON.stringify(await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  return {
    apps: st.importedInstanceMaterialApps,
    drawerOpen: !!document.querySelector(".ant-drawer-open"),
    toasts: [...document.querySelectorAll(".ant-message")].map((e) => e.innerText),
    bodyTail: document.body.innerText.slice(-400),
  };
}), null, 2));
report.replaced = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const cat = window.__POC_APP__.buildFinishCatalog();
  const floor = cat.find((c) => c.defName === "墙顶地_地面_拼花地板");
  const inst = floor.instances[0];
  const applied = st.importedInstanceMaterialApps[inst.instanceId];
  let mapSet = false;
  inst.group.traverse((o) => {
    if (o.isMesh && o.material && o.material.map) mapSet = true;
  });
  const drawerClosed = !document.querySelector(".ant-drawer");
  const drawerClosedProper = !document.querySelector(".ant-drawer-open");
  const panelText = document.querySelector(".panel-scroll").innerText;
  return {
    applied,
    mapSet,
    drawerClosed: drawerClosedProper,
    drawerDomKept: drawerClosed === false,
    tagShown: panelText.includes("已替换：胡桃木拼花地板"),
  };
});
await page.screenshot({ path: `${dir}/finish_04_replaced.png` });

/* 7. 恢复 */
await page.locator('.panel-scroll .ant-card', { hasText: /实例 1\/2/ }).locator("button", { hasText: /恢\s*复/ }).click();
await page.waitForTimeout(400);
report.restored = await page.evaluate(() => {
  const st = window.__POC_APP__.getState();
  const cat = window.__POC_APP__.buildFinishCatalog();
  const floor = cat.find((c) => c.defName === "墙顶地_地面_拼花地板");
  const inst = floor.instances[0];
  const other = floor.instances[1];
  const mapSrcOf = (info) => {
    let src = null;
    info.group.traverse((o) => {
      if (!src && o.isMesh && o.material && o.material.map && o.material.map.image) src = o.material.map.image.src;
    });
    return src;
  };
  const srcA = mapSrcOf(inst);
  const srcB = mapSrcOf(other);
  const mapRestored = !srcA || srcA === srcB; // 与未替换的实例 2 贴图一致（同定义共享原贴图）
  const text = document.querySelector(".panel-scroll").innerText;
  return {
    appCleared: !st.importedInstanceMaterialApps[inst.instanceId],
    mapRestored,
    tagGone: !text.includes("已替换：胡桃木拼花地板"),
  };
});

/* 8. 返回一级 + 非替换项提示 */
await page.locator('.panel-scroll button', { hasText: /返\s*回/ }).click();
await page.waitForTimeout(300);
await page.locator('.panel-scroll .ant-radio-button-wrapper', { hasText: /全\s*部/ }).click();
await page.waitForTimeout(300);
await page.click('.panel-scroll .ant-card:has-text("中岛天花")');
await page.waitForTimeout(400);
report.nonReplaceable = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  return {
    warning: text.includes("不在 POC 材质替换范围内"),
    disabledBtn: [...document.querySelectorAll(".panel-scroll button")].filter((e) => e.innerText.trim() === "替换" && e.disabled).length,
  };
});

report.errors = errors.slice(0, 8);
console.log(JSON.stringify(report, null, 2));
await browser.close();
