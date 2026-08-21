import { chromium } from "playwright";

const files = [
  "preview_cov.png",
  "preview_demo.png",
  "preview_acc.png",
];
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/outputs/01a00ea2-bd14-7671-aeb7-53d521d994e1";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
const out = [];
for (const f of files) {
  await page.goto(`file:///${dir}/${f}`);
  const stats = await page.evaluate(() => {
    const img = document.querySelector("img") || document.body.firstElementChild;
    const cv = document.createElement("canvas");
    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    const ctx = cv.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let nonWhite = 0, n = 0;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 64) {
      n++;
      colors.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
      if (!(d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245)) nonWhite++;
    }
    return { w: cv.width, h: cv.height, colors: colors.size, nonWhiteRatio: +(nonWhite / n).toFixed(3) };
  });
  out.push({ f, ...stats });
}
console.log(JSON.stringify(out, null, 2));
await browser.close();
