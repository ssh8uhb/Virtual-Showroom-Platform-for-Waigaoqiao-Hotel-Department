import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const out = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(2000);

const report = { errors };

/* 1. 工具栏：7 个按钮竖排 */
report.toolbar = await page.evaluate(() => {
  const tools = [...document.querySelectorAll(".tool")];
  const rects = tools.map((t) => t.getBoundingClientRect());
  return {
    count: tools.length,
    sameX: rects.every((r) => Math.abs(r.x - rects[0].x) < 2),
    increasingY: rects.every((r, i) => i === 0 || r.y > rects[i - 1].y),
    labels: tools.map((t) => t.dataset.tool),
  };
});

/* 2. 文件面板：打开/关闭 + 版本 */
await page.click('.tool[data-tool="file"]');
await page.waitForTimeout(250);
report.filePanel = await page.evaluate(() => ({
  open: !document.querySelector("#panelHost").classList.contains("hidden"),
  title: document.querySelector("#panelTitle").textContent,
  hasVersion: !!document.querySelector("#verList"),
}));
await page.evaluate(() => window.__POC_APP__.snapshot());
await page.waitForTimeout(250);
report.versionCards = await page.$$eval("#verList .ver-card", (els) => els.length);
await page.evaluate(() => window.__POC_APP__.confirm());
report.statusPill = await page.textContent("#statusPill");
await page.screenshot({ path: `${out}/ui_01_file.png` });
await page.click(".panel-close");

/* 3. 浏览模式：人视漫游 / 无人机 */
await page.click('.tool[data-tool="view"]');
await page.click("#btnWalk");
await page.waitForTimeout(300);
report.walkMode = await page.evaluate(() => ({
  mode: window.__POC_APP__.getState().viewMode,
  badge: document.querySelector("#modeBadge").textContent,
}));
await page.click("#btnDrone");
report.droneMode = await page.evaluate(() => window.__POC_APP__.getState().viewMode);
await page.click(".panel-close");

/* 4. 墙顶地面板：3 卡片 + 换材料 + 面选择自动弹面板 + 评论 */
await page.click('.tool[data-tool="finish"]');
report.finishCards = await page.$$eval(".card[data-surface]", (els) => els.length);
await page.evaluate(() => window.__POC_APP__.applyFinish("floor-marble"));
report.floorAfter = await page.evaluate(() => window.__POC_APP__.getState().scene.finishes.floor);
await page.evaluate(() => window.__POC_APP__.selectSurface("wall"));
await page.waitForTimeout(200);
report.surfaceAuto = await page.evaluate(() => ({
  tool: window.__POC_APP__.getState().activeTool,
  surface: window.__POC_APP__.getState().selectedSurface,
  selectedCard: !!document.querySelector('.card[data-surface="wall"].selected'),
}));
await page.fill('.card[data-surface="wall"] .c-input', "墙面建议换成木饰面试试");
await page.click('.card[data-surface="wall"] .c-send');
await page.waitForTimeout(200);
report.wallComments = await page.$$eval('.card[data-surface="wall"] .comment-item', (els) => els.length);
await page.screenshot({ path: `${out}/ui_02_finish.png` });
await page.click(".panel-close");

/* 5. 构件面板：卡片数 + 替换 + 评论 */
await page.evaluate(() => window.__POC_APP__.selectItem("it-04"));
await page.waitForTimeout(200);
report.compAuto = await page.evaluate(() => ({
  tool: window.__POC_APP__.getState().activeTool,
  selected: window.__POC_APP__.getState().selectedId,
  selectedCard: !!document.querySelector('.card[data-item="it-04"].selected'),
}));
report.compCards = await page.$$eval('.card[data-item]', (els) => els.length);
await page.click('.card[data-item="it-04"] [data-alt-toggle]');
await page.click('.card[data-item="it-04"] [data-replace="it-04"]');
await page.waitForTimeout(300);
report.afterReplace = await page.evaluate(() => {
  const it = window.__POC_APP__.getState().scene.items.find((x) => x.id === "it-04");
  return it.componentId;
});
await page.fill('.card[data-item="it-04"] .c-input', "三人沙发效果不错");
await page.click('.card[data-item="it-04"] .c-send');
report.itemComments = await page.$$eval('.card[data-item="it-04"] .comment-item', (els) => els.length);
await page.screenshot({ path: `${out}/ui_03_component.png` });
await page.click(".panel-close");

/* 6. 灯光面板 */
await page.click('.tool[data-tool="light"]');
report.lightRows = await page.$$eval(".light-row", (els) => els.length);
await page.click('.switch[data-light="ambient"]');
await page.waitForTimeout(150);
report.ambientAfter = await page.evaluate(() => window.__POC_APP__.getState().lights.ambient);
await page.screenshot({ path: `${out}/ui_04_light.png` });
await page.click(".panel-close");

/* 7. 渲染出图 */
await page.click('.tool[data-tool="render"]');
await page.click("#btnShot");
await page.waitForTimeout(400);
report.shotPreview = await page.evaluate(() => {
  const pv = document.querySelector("#shotPreview");
  return !pv.classList.contains("hidden") && !!pv.querySelector("img");
});
await page.fill("#shotComment", "本版三人沙发方案，请船东确认");
await page.click("#btnShotSave");
await page.waitForTimeout(300);
report.renderShots = await page.evaluate(() => window.__POC_APP__.getState().renderShots.length);
report.snapshotWithImage = await page.evaluate(() => {
  const s = window.__POC_APP__.getState().snapshots[window.__POC_APP__.getState().snapshots.length - 1];
  return !!(s && s.image);
});
await page.screenshot({ path: `${out}/ui_05_render.png` });
await page.click(".panel-close");

/* 8. 导出面板：清单 + 二维图 */
await page.click('.tool[data-tool="export"]');
report.qto = await page.evaluate(() => ({
  rows: document.querySelectorAll(".qto-table tbody tr").length,
  totalText: document.querySelector(".qto-table tfoot td").textContent.trim().slice(0, 30),
}));
await page.click("#btnPlanOpen");
await page.waitForTimeout(700);
report.plan = await page.evaluate(() => {
  const cv = document.querySelector("#planCanvas");
  const ctx = cv.getContext("2d");
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  let minX = 1e9, minY = 1e9, maxX = 0, maxY = 0, nonWhite = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) {
    n++;
    if (!(d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 235)) {
      nonWhite++;
      const px = (i / 4) % cv.width, py = Math.floor(i / 4 / cv.width);
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  return { w: cv.width, h: cv.height, ratio: +(nonWhite / n).toFixed(3), bbox: { minX, minY, maxX, maxY } };
});
await page.screenshot({ path: `${out}/ui_06_export_plan.png` });
await page.click("#btnPlanClose");

/* 9. 3D 面点选：俯视视角下点击地面，自动打开墙顶地面板 */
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

/* 10. 拖拽（构件面板移动模式） */
await page.click('.tool[data-tool="component"]');
await page.click("#modeMove");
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

/* 11. 迷你平面图 */
report.mini = await page.evaluate(() => {
  const cv = document.querySelector("#miniCanvas");
  const ctx = cv.getContext("2d");
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  let nonWhite = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) {
    n++;
    if (!(d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 235)) nonWhite++;
  }
  return { w: cv.width, h: cv.height, ratio: +(nonWhite / n).toFixed(3) };
});

await page.screenshot({ path: `${out}/ui_07_final.png` });
console.log(JSON.stringify(report, null, 2));
await browser.close();
