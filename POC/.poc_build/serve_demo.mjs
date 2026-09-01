// 本地静态服务：为 POC/演示 提供 http 访问（解决 file:// 下无法自动加载大模型的问题）
// 用法：node serve_demo.mjs [port]；启动后自动打开默认浏览器
import http from "node:http";
import { createReadStream, writeFileSync, mkdirSync } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { exec } from "node:child_process";
import { dirname } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."); // POC 目录
const WEB_ROOT = normalize(join(ROOT, "演示"));
const PREFERRED_PORT = Number(process.argv[2] || process.env.PORT || 8321);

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
    // 保存 CAD 平面图到 POC/演示/导出文件（浏览器端生成的 DXF 文本）
    if (req.method === "POST" && url.pathname.endsWith("/api/export-dxf-save")) {
      let body = "";
      req.on("data", (c) => {
        body += c;
        if (body.length > 30 * 1024 * 1024) req.destroy();
      });
      req.on("end", () => {
        const outDir = join(WEB_ROOT, "导出文件");
        mkdirSync(outDir, { recursive: true });
        writeFileSync(join(outDir, "Test_001_平面图.dxf"), body, "utf8");
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("ok");
      });
      return;
    }
    if (req.method === "POST" && url.pathname.endsWith("/api/export-qto-save")) {
      const chunks = [];
      let total = 0;
      req.on("data", (c) => {
        chunks.push(c);
        total += c.length;
        if (total > 30 * 1024 * 1024) req.destroy();
      });
      req.on("end", () => {
        const outDir = join(WEB_ROOT, "导出文件");
        mkdirSync(outDir, { recursive: true });
        writeFileSync(join(outDir, "Test_001_算量算价清单.xlsx"), Buffer.concat(chunks));
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("ok");
      });
      return;
    }
    if (req.method === "POST" && url.pathname.endsWith("/api/export-shot-save")) {
      let name = (url.searchParams.get("name") || "截图.png").replace(/[^\w.\-\u4e00-\u9fa5]/g, "_");
      if (!/\.png$/i.test(name)) name += ".png";
      const chunks = [];
      let total = 0;
      req.on("data", (c) => {
        chunks.push(c);
        total += c.length;
        if (total > 30 * 1024 * 1024) req.destroy();
      });
      req.on("end", () => {
        const outDir = join(WEB_ROOT, "导出文件");
        mkdirSync(outDir, { recursive: true });
        writeFileSync(join(outDir, name), Buffer.concat(chunks));
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("ok");
      });
      return;
    }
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

server.on("listening", () => {
  const addr = server.address();
  const port = addr && addr.port;
  const index = `http://127.0.0.1:${port}/${encodeURIComponent("演示")}/index.html`;
  console.log("POC 演示服务已启动: " + index);
  console.log("按 Ctrl+C 停止服务");
  exec(`start "" "${index}"`, (err) => {
    if (err) console.error("自动打开浏览器失败，请手动访问上面的地址");
  });
});

function start(port) {
  server.removeAllListeners("error");
  server.on("error", (err) => {
    if (err.code === "EADDRINUSE" && port < PREFERRED_PORT + 10) {
      console.log(`端口 ${port} 被占用，自动改用 ${port + 1} ...`);
      start(port + 1);
    } else {
      console.error("本地服务启动失败:", err.message);
      process.exit(1);
    }
  });
  server.listen(port, "127.0.0.1");
}

start(PREFERRED_PORT);
