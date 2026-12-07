# 外高桥造船酒店内装智能可视化平台 · POC

面向邮轮酒店内装设计的浏览器端智能可视化原型。项目将 SketchUp 模型转换为 glTF/GLB，通过 Three.js / WebGL 在浏览器中实时展示，并支持构件与材质替换、方案截图、清单导出和二维图导出。

![主界面](POC/演示/预览/01_主界面_AntD.png)

## 当前能力

- SketchUp 模型转换后在浏览器中实时渲染
- 构件、材质两级面板与在线替换
- 虚拟组件展示与替换范围区分
- 相机视角调整、渲染出图与方案截图
- 构件/材质清单及二维 DXF 导出
- 本地 `file://` 运行与 IndexedDB 模型缓存
- 桌面端与平板端响应式界面

## 快速开始

### 直接打开

双击 `POC/演示/index.html`。首次加载本地模型时，需要按浏览器提示选择一次模型文件；随后会缓存到 IndexedDB。

### 本地服务

推荐使用本地 HTTP 服务运行：

```powershell
node POC/.poc_build/serve_demo.mjs
```

也可以双击 `POC/启动演示.bat`。

## 目录结构

```text
POC/演示/                 前端页面、渲染逻辑与模型资源
POC/.poc_build/           模型转换、本地服务与回归验证脚本
POC/文档/                 架构图、数据流图与项目说明
FIles/                    需求资料、原始模型、材质与参考图片
tools/                    仓库辅助工具
```

核心说明文档：

- [POC 方案说明](POC/POC方案说明.md)
- [UI/UX 设计规范](POC/UI_UX设计规范.md)
- [SketchUp 模型导出规范](POC/SketchUp模型导出规范.md)
- [构件命名规范](POC/构件命名规范.md)

## 模型与 Git LFS

仓库使用 Git LFS 管理 `.skp`、`.glb`、`.3dm`、`.pptx` 和 `.mp4` 文件。克隆仓库前请先安装 Git LFS：

```bash
git lfs install
git clone https://github.com/ssh8uhb/Virtual-Showroom-Platform-for-Waigaoqiao-Hotel-Department.git
```

如果已克隆但缺少大文件，执行：

```bash
git lfs pull
```

## 验证

涉及界面、模型加载、构件/材质替换的修改，应运行 `POC/.poc_build/verify_*.mjs` 中对应的 Playwright 回归脚本，确认交互正常且浏览器控制台无报错。

## 需求与问题

功能需求、缺陷和改进建议统一记录在 [GitHub Issues](https://github.com/ssh8uhb/Virtual-Showroom-Platform-for-Waigaoqiao-Hotel-Department/issues)。

## 安全说明

API Key、Token、密码和私钥等敏感信息不得写入代码、提交信息或文档。本地配置请放入不入库的 `.env`，提交前运行：

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File tools/scan-secrets.ps1
```