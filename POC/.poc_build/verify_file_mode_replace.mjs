import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const glb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001.glb";
const libGlb = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/构件库/家具_桌椅组合_硬垫椅子.glb";
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "poc-filemode-"));

const browser = await chromium.launchPersistentContext(userDataDir, {
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  viewport: { width: 1440, height: 860 },
});
const page = await browser.newPage();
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

const chair = await page.evaluate(() => window.__POC_APP__.findImportedInstances("家具_座椅组合_软垫椅子")[0]);
let chooserHandled = false;
page.on("filechooser", async (fc) => {
  chooserHandled = true;
  await fc.setFiles(libGlb);
});
await page.evaluate(({ id, file }) => window.__POC_APP__.replaceImportedComponentWithModel(id, file),
  { id: chair.instanceId, file: "家具_桌椅组合_硬垫椅子.glb" });
for (let i = 0; i < 60; i++) {
  const ok = await page.evaluate((id) => !!window.__POC_APP__.getState().importedReplacements[id], chair.instanceId);
  if (ok) break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(500);
const report = await page.evaluate((id) => {
  const st = window.__POC_APP__.getState();
  const rep = st.importedReplacements[id];
  const info = st.importedComponents.get(id);
  return {
    replaced: !!rep,
    libId: rep && rep.libraryId,
    origHidden: info.group.visible === false,
  };
}, chair.instanceId);
report.chooserHandled = chooserHandled;
console.log(JSON.stringify(report, null, 2));
await browser.close();
fs.rmSync(userDataDir, { recursive: true, force: true });
