import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const XLSX = require("../演示/lib/xlsx.full.min.js");

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  acceptDownloads: true,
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

async function exportQto() {
  for (let i = 0; i < 3; i++) {
    await page.click('.nav-item:has-text("导出")');
    await page.waitForTimeout(600);
    const st = await page.evaluate(() => window.__POC_APP__.getState().activeTool);
    if (st === "export") break;
  }
  const dlPath = path.join(os.tmpdir(), `qto_${Date.now()}.xlsx`);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.click('button:has-text("算量算价清单")'),
  ]);
  await download.saveAs(dlPath);
  const buf = fs.readFileSync(dlPath);
  fs.rmSync(dlPath, { force: true });
  const wb = XLSX.read(buf, { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1 });
}

function findRows(rows, name) {
  return rows.filter((r) => r[2] === name);
}

const before = await exportQto();
const beforeSummary = {
  sheets: null,
  soft: findRows(before, "家具_座椅组合_软垫椅子")[0],
  hard: findRows(before, "家具_桌椅组合_硬垫椅子")[0],
  wood: findRows(before, "家具_座椅组合_木质椅子")[0],
  pinhua: findRows(before, "墙顶地_地面_拼花地板")[0],
  marble: findRows(before, "墙顶地_地面_大理石")[0],
  totalRow: before.find((r) => r[1] === "合计"),
};

// 通过真实面板 UI 替换：硬垫 #1 -> 木质；拼花地板实例1 -> 胡桃木拼花地板(328元/㎡)
await page.click('.nav-item:has-text("模型")');
await page.waitForTimeout(500);
await page.click('.panel-scroll .ant-card:has-text("家具_桌椅组合_硬垫椅子")');
await page.waitForTimeout(600);
const hardInst = page.locator('.panel-scroll .ant-card', { hasText: /实例 1\/20/ }).first();
await hardInst.locator("button", { hasText: /替\s*换/ }).click();
await page.waitForTimeout(700);
await page.click('.ant-drawer [data-lib-id="lib-wood-chair"]');
await page.waitForTimeout(1800);

await page.click('.nav-item:has-text("材质")');
await page.waitForTimeout(500);
await page.click('.panel-scroll .ant-card:has-text("墙顶地_地面_拼花地板")');
await page.waitForTimeout(600);
const finInst = page.locator('.panel-scroll .ant-card', { hasText: /实例 1\/2/ }).first();
await finInst.locator("button", { hasText: /替\s*换/ }).click();
await page.waitForTimeout(700);
await page.click('.ant-drawer [data-material-id="floor-herringbone-walnut"]');
await page.waitForTimeout(1800);

const after = await exportQto();
const afterSummary = {
  soft: findRows(after, "家具_座椅组合_软垫椅子")[0],
  hard: findRows(after, "家具_桌椅组合_硬垫椅子")[0],
  wood: findRows(after, "家具_座椅组合_木质椅子")[0],
  pinhua: findRows(after, "墙顶地_地面_拼花地板")[0],
  totalRow: after.find((r) => r[1] === "合计"),
};

const report = {
  before: {
    modelRows: before.filter((r) => r[1] === "模型").length,
    materialRows: before.filter((r) => r[1] === "材质").length,
    categories: [...new Set(before.filter((r) => r[1] && (r[1] === "模型" || r[1] === "材质")).map((r) => r[1]))],
    soft: beforeSummary.soft && { qty: beforeSummary.soft[4], price: beforeSummary.soft[6], amount: beforeSummary.soft[7] },
    hard: beforeSummary.hard && { qty: beforeSummary.hard[4], price: beforeSummary.hard[6], amount: beforeSummary.hard[7] },
    wood: beforeSummary.wood && { qty: beforeSummary.wood[4], price: beforeSummary.wood[6], amount: beforeSummary.wood[7] },
    pinhua: beforeSummary.pinhua && { qty: beforeSummary.pinhua[4], unit: beforeSummary.pinhua[5], price: beforeSummary.pinhua[6], amount: beforeSummary.pinhua[7], spec: beforeSummary.pinhua[3] },
    marble: beforeSummary.marble && { qty: beforeSummary.marble[4], price: beforeSummary.marble[6] },
    total: beforeSummary.totalRow && beforeSummary.totalRow[7],
  },
  after: {
    hard: afterSummary.hard && { qty: afterSummary.hard[4] },
    wood: afterSummary.wood && { qty: afterSummary.wood[4] },
    pinhua: afterSummary.pinhua && { price: afterSummary.pinhua[6], remark: afterSummary.pinhua[8] },
    total: afterSummary.totalRow && afterSummary.totalRow[7],
  },
  savedToExportDir: fs.existsSync("D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/导出文件/Test_001_算量算价清单.xlsx"),
  errors: errors.slice(0, 8),
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
