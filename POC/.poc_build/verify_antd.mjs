import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const out = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  acceptDownloads: true,
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(2500);

const report = { errors };

/* 1. AntD 加载 + 左侧菜单 */
report.antd = await page.evaluate(() => ({
  hasAntd: !!window.antd,
  hasReact: !!window.React,
  menuItems: document.querySelectorAll(".nav-item").length,
  navLabels: [...document.querySelectorAll(".nav-item span")].map((s) => s.textContent.trim()).filter(Boolean),
  sider: !!document.querySelector(".ant-layout-sider"),
  header: !!document.querySelector(".ant-layout-header"),
}));
report.headerInfo = await page.evaluate(() => {
  const h = document.querySelector(".ant-layout-header");
  const hr = h.getBoundingClientRect();
  const sider = document.querySelector(".ant-layout-sider").getBoundingClientRect();
  const t = h.innerText;
  return {
    title: t.includes("室内设计平台"),
    noStatusTags: !t.includes("待确认") && !t.includes("v3"),
    fullWidth: hr.width >= 1439 && hr.left <= 1,
    siderBelowHeader: sider.top >= hr.bottom - 1,
  };
});
report.siderInfo = await page.evaluate(() => {
  const t = document.querySelector(".ant-layout-sider").innerText;
  return {
    noAvatars: !t.includes("李总") && !t.includes("张工") && !t.includes("会议同步"),
    noMiniToggle: !t.includes("平面位置") && !document.querySelector(".ant-layout-sider .ant-switch"),
  };
});

/* 2. 文件面板 */
await page.click('.nav-item:has-text("文件")');
await page.waitForTimeout(300);
report.filePanel = await page.evaluate(() => ({
  cards: document.querySelectorAll(".panel-scroll .ant-card").length,
  title: document.querySelector(".panel-scroll .ant-card-title, .panel-scroll > div > div > span")?.textContent || "",
  cardTitles: [...document.querySelectorAll(".panel-scroll .ant-card .ant-card-head-title")].map((e) => e.textContent),
}));
await page.evaluate(() => window.__POC_APP__.snapshot());
await page.waitForTimeout(200);
report.snapshots = await page.evaluate(() => window.__POC_APP__.getState().snapshots.length);
await page.evaluate(() => window.__POC_APP__.confirm());
report.statusConfirmed = await page.evaluate(() => window.__POC_APP__.getState().scene.status === "confirmed");
await page.screenshot({ path: `${out}/antd_01_file.png` });

/* 3. 浏览模式 */
await page.click('.nav-item:has-text("浏览")');
await page.waitForTimeout(200);
await page.click('.ant-radio-button-wrapper:has-text("人视漫游")');
await page.waitForTimeout(200);
report.walk = await page.evaluate(() => ({
  mode: window.__POC_APP__.getState().viewMode,
  badge: document.body.innerText.includes("人视漫游中"),
}));
await page.click('.ant-radio-button-wrapper:has-text("无人机视角")');
report.drone = await page.evaluate(() => window.__POC_APP__.getState().viewMode);

/* 4. 墙顶地 */
await page.click('.nav-item:has-text("材质")');
await page.waitForTimeout(200);
report.finishCards = await page.$$eval(".surface-card", (els) => els.length);
await page.evaluate(() => window.__POC_APP__.applyFinish("floor-marble"));
await page.waitForTimeout(200);
report.floorAfter = await page.evaluate(() => window.__POC_APP__.getState().scene.finishes.floor);
await page.evaluate(() => window.__POC_APP__.selectSurface("wall"));
await page.waitForTimeout(200);
report.surfaceAuto = await page.evaluate(() => ({
  tool: window.__POC_APP__.getState().activeTool,
  surface: window.__POC_APP__.getState().selectedSurface,
  selectedClass: !!document.querySelector('.surface-card.selected'),
}));
await page.fill('.surface-card:has-text("墙面") input[placeholder*="墙面"]', "墙面建议换成木饰面试试");
await page.locator('.surface-card:has-text("墙面")').locator("button", { hasText: /发.?送/ }).click();
await page.waitForTimeout(200);
report.wallComments = await page.$$eval('.surface-card:has-text("墙面") .ant-comment', (els) => els.length);
await page.screenshot({ path: `${out}/antd_02_finish.png` });

/* 5. 构件 */
await page.evaluate(() => window.__POC_APP__.selectItem("it-04"));
await page.waitForTimeout(200);
report.compAuto = await page.evaluate(() => ({
  tool: window.__POC_APP__.getState().activeTool,
  selected: window.__POC_APP__.getState().selectedId,
  selectedClass: !!document.querySelector(".comp-item.selected"),
}));
report.compItems = await page.$$eval(".comp-item", (els) => els.length);
await page.click('.comp-item:has-text("双人沙发") button:has-text("可替换")');
await page.waitForTimeout(200);
report.altItems = await page.$$eval('.comp-item:has-text("双人沙发") .ant-list-item', (els) => els.length);
await page.locator('.comp-item:has-text("双人沙发") .ant-list-item').locator("button", { hasText: /替.?换/ }).first().click();
await page.waitForTimeout(300);
report.afterReplace = await page.evaluate(() => {
  const it = window.__POC_APP__.getState().scene.items.find((x) => x.id === "it-04");
  return it.componentId;
});
await page.fill('.comp-item:has-text("三人沙发") input[placeholder*="三人沙发"]', "这个效果不错，请确认");
await page.locator('.comp-item:has-text("三人沙发")').locator("button", { hasText: /发.?送/ }).click();
report.itemComments = await page.$$eval('.comp-item:has-text("三人沙发") .ant-comment', (els) => els.length);
await page.screenshot({ path: `${out}/antd_03_component.png` });

/* 6. 灯光 */
await page.click('.nav-item:has-text("灯光")');
await page.waitForTimeout(200);
report.lightCards = await page.$$eval(".surface-card, .ant-card", (els) => els.length);
await page.click('.ant-card:has-text("环境光") .ant-switch');
await page.waitForTimeout(150);
report.ambientOn = await page.evaluate(() => window.__POC_APP__.getState().lights.ambient.on);
await page.screenshot({ path: `${out}/antd_04_light.png` });

/* 7. 渲染出图 */
await page.click('.nav-item:has-text("拍照")');
const [shotDl] = await Promise.all([
  page.waitForEvent("download"),
  page.click('.panel-scroll button:has-text("拍照")'),
]);
const shotName = shotDl.suggestedFilename();
const shotPath = path.join(os.tmpdir(), shotName);
await shotDl.saveAs(shotPath);
report.shot = { name: shotName, bytes: fs.statSync(shotPath).size, isPng: shotName.endsWith(".png") };
fs.rmSync(shotPath, { force: true });

/* 8. 导出 */
await page.click('.nav-item:has-text("导出")');
await page.waitForTimeout(300);
report.exportPanel = await page.evaluate(() => {
  const text = document.querySelector(".panel-scroll").innerText;
  return {
    buttons: [...document.querySelectorAll(".panel-scroll button")].map((e) => e.innerText.trim()),
    hasCad: text.includes("CAD平面图"),
    hasQto: text.includes("算量算价清单"),
    onlyTwo: document.querySelectorAll(".panel-scroll button").length === 2,
  };
});
await page.screenshot({ path: `${out}/antd_05_export.png` });

/* 9. 3D 面点选（俯视） */
await page.evaluate(() => window.__POC_APP__.renderer.setPreset("top"));
await page.waitForTimeout(200);
const floorPt = await page.evaluate(() => window.__POC_APP__.surfaceScreenPos("floor"));
await page.mouse.click(floorPt.x, floorPt.y);
await page.waitForTimeout(250);
report.floorPick = await page.evaluate(() => ({
  surface: window.__POC_APP__.getState().selectedSurface,
  tool: window.__POC_APP__.getState().activeTool,
}));
await page.evaluate(() => window.__POC_APP__.renderer.setPreset("reset"));

/* 10. 拖拽移动 */
await page.evaluate(() => window.__POC_APP__.openTool("component", true));
await page.click('.ant-radio-button-wrapper:has-text("移动")');
const sofaPt = await page.evaluate(() => window.__POC_APP__.screenPosOf("it-04"));
await page.mouse.move(sofaPt.x, sofaPt.y);
await page.mouse.down();
await page.mouse.move(sofaPt.x + 70, sofaPt.y + 30, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(250);
report.afterDrag = await page.evaluate(() => {
  const it = window.__POC_APP__.getState().scene.items.find((x) => x.id === "it-04");
  return { x: +it.pos.x.toFixed(2), z: +it.pos.z.toFixed(2) };
});

/* 11. 平面位置缩略图已移除 */
report.miniAbsent = await page.evaluate(() =>
  !document.getElementById("miniCanvas") && !document.body.innerText.includes("平面位置")
);

/* 12. 双标签同步 */
const p2 = await ctx.newPage();
p2.on("pageerror", (e) => errors.push("P2: " + e.message));
await p2.goto(url, { waitUntil: "load" });
await p2.waitForTimeout(1500);
await page.evaluate(() => window.__POC_APP__.replaceItem("it-04", "sofa-3", "M"));
await p2.waitForTimeout(700);
report.syncSofa = await p2.evaluate(() => {
  const it = window.__POC_APP__.getState().scene.items.find((x) => x.id === "it-04");
  return it.componentId;
});

await page.screenshot({ path: `${out}/antd_06_final.png` });
console.log(JSON.stringify(report, null, 2));
await browser.close();
