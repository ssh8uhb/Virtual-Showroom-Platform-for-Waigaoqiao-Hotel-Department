// 本地静态服务：为 POC/演示 提供 http 访问（解决 file:// 下无法自动加载大模型的问题）
// 用法：node serve_demo.mjs [port]；启动后自动打开默认浏览器
import http from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { exec } from "node:child_process";
import { dirname } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."); // POC 目录
const WEB_ROOT = normalize(join(ROOT, "演示"));
const PORT = Number(process.argv[2] || process.env.PORT || 8321);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    let pathname = decodeURIComponent(url.pathname);
    pathname = pathname.replace(/^\/+/, "");
    if (pathname === "favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (pathname.endsWith("/")) pathname += "index.html";
    const file = normalize(join(ROOT, pathname));
    if (!file.startsWith(WEB_ROOT)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    const st = await stat(file);
    if (!st.isFile()) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
      "Content-Length": st.size,
      "Cache-Control": "no-cache",
    });
    createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(404);
    res.end("Not Found");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  const index = `http://127.0.0.1:${PORT}/${encodeURIComponent("演示")}/index.html`;
  console.log("POC 演示服务已启动: " + index);
  console.log("按 Ctrl+C 停止服务");
  // Windows 下自动打开默认浏览器
  exec(`start "" "${index}"`, (err) => {
    if (err) console.error("自动打开浏览器失败，请手动访问上面的地址");
  });
});
