/* 把「材质库/地面」的 6 张贴图缩放为 data URL，生成 POC/演示/材质库/地面/textures.js
 * 目的：file:// 双击打开时 Three.js TextureLoader 无法加载本地文件（CORS），
 * 转成 data URL 后 http / file 均可用，且不污染 WebGL canvas（拍照不受影响）。
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const SRC = "D:/Work/Project/20260807_外高桥造船酒店内装项目/FIles/意向图片/材质库/地面";
const OUT_DIR = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/材质库/地面";
const MAP = [
  { id: "floor-herringbone-walnut", file: "04f1813c1fd1d988823a8b5ecdd4c88c.jpeg" },
  { id: "floor-grey-oak",           file: "af28536ba6a320fe9151219712c919d3.jpeg" },
  { id: "floor-marble-light",       file: "5b6e65dbe50b372d89a570ac87a338ba.jpeg" },
  { id: "floor-marble-grey",        file: "9485c0171d3c18edb0a983c17757b1e3.jpeg" },
  { id: "floor-tile-beige",         file: "016c26e9700f508e23c3e67000ced237.jpg" },
  { id: "floor-tile-grey",          file: "8f835f6bb93b59c4c796ddd7c6659c1e.jpeg" },
];

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
const entries = [];
for (const { id, file } of MAP) {
  const abs = path.join(SRC, file);
  if (!fs.existsSync(abs)) { console.error("缺少图片:", abs); process.exit(1); }
  const raw = fs.readFileSync(abs);
  const mime = file.toLowerCase().endsWith(".jpg") ? "image/jpeg" : "image/jpeg";
  const srcUrl = `data:${mime};base64,${raw.toString("base64")}`;
  const dataUrl = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("load fail")); });
    const MAX = 768;
    const scale = Math.min(MAX / img.naturalWidth, MAX / img.naturalHeight, 1);
    const w = Math.max(2, Math.round(img.naturalWidth * scale));
    const h = Math.max(2, Math.round(img.naturalHeight * scale));
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    return cv.toDataURL("image/jpeg", 0.82);
  }, srcUrl);
  entries.push({ id, dataUrl, file });
  console.log(`${id} <= ${file} (${Math.round(dataUrl.length / 1024)}KB)`);
}
await browser.close();

const lines = [
  "/* 自动生成：地面材质贴图（data URL，file:// 与 http 均可用）。勿手改。 */",
  "window.POC_GROUND_TEXTURES = {",
  ...entries.map((e) => `  ${JSON.stringify(e.id)}: ${JSON.stringify(e.dataUrl)},`),
  "};",
  "",
];
fs.writeFileSync(path.join(OUT_DIR, "textures.js"), lines.join("\n"), "utf8");
console.log("written:", path.join(OUT_DIR, "textures.js"));
