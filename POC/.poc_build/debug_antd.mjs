import { chromium } from "playwright";

const url = "file:///D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/%E6%BC%94%E7%A4%BA/index.html";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE:", m.text().slice(0, 500)); });
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(3000);
const info = await page.evaluate(() => ({
  react: !!window.React,
  reactDom: !!window.ReactDOM,
  antd: !!window.antd,
  icons: !!(window["@ant-design/icons"] && window["@ant-design/icons"].FileOutlined),
  rootHtml: document.getElementById("root")?.innerHTML.slice(0, 400) || "EMPTY",
  menuCount: document.querySelectorAll(".ant-menu-item").length,
  bodyText: document.body.innerText.slice(0, 200),
}));
console.log(JSON.stringify(info, null, 2));
await browser.close();
