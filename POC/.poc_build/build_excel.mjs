import fs from "node:fs/promises";
import path from "node:path";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const threadId = "01a00ea2-bd14-7671-aeb7-53d521d994e1";
const outDir = path.resolve(`outputs/${threadId}`);
await fs.mkdir(outDir, { recursive: true });

const wb = Workbook.create();
const cov = wb.worksheets.add("范围对照表");
const demo = wb.worksheets.add("演示主线");
const acc = wb.worksheets.add("验收清单");

/* ---------------- Sheet 1: 范围对照表 ---------------- */
cov.getRange("A1:J1").merge();
cov.getRange("A1").values = [["邮轮酒店内装智能可视化平台 · POC 范围与功能项对照表"]];
cov.getRange("A1").format = { font: { bold: true, size: 16, color: "#0F172A" }, fill: "#E0F2FE" };
cov.getRange("A2:J2").merge();
cov.getRange("A2").values = [["版本 V0.1 ｜ 2026-08-17 ｜ 对应《【需求分析】外高桥造船酒店内装项目.xlsx》5 大场景 / 8 个功能项 ｜ POC 交付物：POC/演示/（可运行原型）+ POC/POC方案说明.md"]];
cov.getRange("A2").format = { font: { color: "#475569", size: 10 } };

cov.getRange("A4:J4").values = [[
  "序号", "业务场景", "功能项", "专业", "需求要点",
  "POC 覆盖级别", "POC 实现方式", "生产实现方案", "当前状态", "备注",
]];
cov.getRange("A4:J4").format = {
  fill: "#155E75", font: { bold: true, color: "#FFFFFF", size: 11 },
  borders: { preset: "all", style: "thin", color: "#94A3B8" },
  horizontalAlignment: "center", verticalAlignment: "center",
};
cov.getRange("A4:J4").format.rowHeight = 26;

const rows = [
  [1, "1 三维模型导入与实时渲染", "模型解析与格式转换", "三维图形",
    "支持 SU(.skp)/Rhino(.3dm) 上传；转换为统一渲染格式并保留材质、贴图、层级；建立构件元数据索引（构件ID/类型/位置）",
    "模拟",
    "内置标准客房/豪华套房演示场景；支持导入场景 JSON，模拟“上传→解析→统一转换→生成元数据索引”全流程",
    "Rhino 官方 API / SketchUp SDK / Assimp 转换服务 → glTF 统一格式 + 元数据索引",
    "已完成", "真实格式转换需接入客户模型样例验证"],
  [2, "1 三维模型导入与实时渲染", "实时渲染引擎集成", "三维图形",
    "实时渲染与可视化展示；支持漫游、缩放、视角切换；多用户同步查看",
    "简化",
    "浏览器 Canvas 自研渲染器：人视/俯视、拖拽旋转、滚轮缩放、点选构件、移动模式拖拽",
    "UE5 + Pixel Streaming 云端实时渲染（视频流），交互协议复用",
    "已完成", "POC 验证交互与数据链路，渲染画质以生产引擎为准"],
  [3, "2 构件数据库建设", "构件库管理", "数据库",
    "多源构件库（墙顶地/家具/洁具/软装）；每条构件含布置规则、多格式模型、二维表达、贴图、算量算价；分类检索与版本管理",
    "完整演示",
    "28 条构件，五维数据模型（布置规则/尺寸序列模型/二维表达映射/贴图关联/算量算价）与生产结构同构",
    "构件库微服务 + PostgreSQL(JSONB) + 对象存储(glTF/贴图)",
    "已完成", "数据模型可平滑迁移至生产库"],
  [4, "2 构件数据库建设", "贴图库管理", "数据库",
    "贴图分类（木纹/石材/布艺/金属等）；多分辨率；属性记录；与构件库关联支持动态替换",
    "演示",
    "贴图库 12 类材质；构件贴图可替换；墙顶地材料一键更换并实时渲染",
    "贴图资源服务 + 元数据索引（漫反射/法线/粗糙度）",
    "已完成", "生产需补充真实材质资产库"],
  [5, "2 构件数据库建设", "算价库管理", "数据库",
    "构件价格表（材料/人工/运输）；工程量计算规则；价格版本管理与区域差异",
    "演示",
    "三费构成单价 + 数量/面积/体积/长度四类计算规则 + 价格版本号（2026-Q3）",
    "算价服务 + 价格版本表 + 区域配置",
    "已完成", "价格数据为演示样例，需客户确认口径"],
  [6, "3 在线协作与实时替换", "实时构件替换引擎", "前端",
    "构件库面板点击替换；自动应用布置规则（贴墙/间距/碰撞）；实时渲染更新；多用户同步",
    "完整演示",
    "点选构件 → 构件库/同类替换 → 自动贴墙落位 → 渲染即时更新 → 属性/清单/总价联动；碰撞与净距实时校验",
    "前端交互 + 渲染引擎动态加载 + 规则引擎（碰撞检测/间距校验）",
    "已完成", "规则引擎为核心差异化能力"],
  [7, "3 在线协作与实时替换", "在线协作与版本管理", "前端",
    "替换操作记录；版本快照（待确认/已确认）；版本对比；在线批注评论",
    "演示",
    "多标签页实时同步（BroadcastChannel 模拟会议同屏）；版本快照/恢复/对比；批注与操作日志",
    "WebSocket 状态同步 + 版本快照 + 确认状态机",
    "已完成", "双标签页可演示设计师+船东同屏"],
  [8, "4 二维图纸自动生成", "二维表达映射与图纸生成", "CAD",
    "二维表达与三维尺寸序列映射；外围条件图纸对位；自动排布与尺寸标注；输出 DWG",
    "简化",
    "遍历确认后场景，按构件二维表达+尺寸序列映射自动排布平面图（窗/门/图例/尺寸标注），导出 PNG",
    "二维表达库（图块）+ 自动排布引擎 → DWG（dxf 库/AutoCAD .NET）",
    "已完成", "底图对位需用真实舱段图纸验证"],
  [9, "5 算量算价清单生成", "工程量计算与清单生成", "后端",
    "自动统计数量/面积/体积；关联算价库计算材料/人工/总价；输出标准化清单",
    "完整演示",
    "实时统计构件数量/面积/长度并联动单价，分项与总价即时更新，导出 CSV（可导入 Excel）",
    "算量规则引擎 + 清单模板（Excel 输出）",
    "已完成", "计算规则与生产一致"],
];
cov.getRange(`A5:J${5 + rows.length - 1}`).values = rows;
cov.getRange(`A5:J${5 + rows.length - 1}`).format = {
  borders: { preset: "all", style: "thin", color: "#CBD5E1" },
  verticalAlignment: "top", wrapText: true,
};
cov.getRange(`A5:A${5 + rows.length - 1}`).format = { horizontalAlignment: "center" };
cov.getRange(`D5:D${5 + rows.length - 1}`).format = { horizontalAlignment: "center" };
cov.getRange(`F5:F${5 + rows.length - 1}`).format = { horizontalAlignment: "center", font: { bold: true } };
cov.getRange(`I5:I${5 + rows.length - 1}`).format = { horizontalAlignment: "center" };
cov.getRange(`A5:J${5 + rows.length - 1}`).format.rowHeight = 58;

/* 覆盖级别条件着色 */
const lvl = cov.getRange(`F5:F${5 + rows.length - 1}`);
lvl.conditionalFormats.add("containsText", {
  text: "完整演示",
  format: { fill: "#DCFCE7", font: { color: "#166534", bold: true } },
});
lvl.conditionalFormats.add("containsText", {
  text: "演示",
  format: { fill: "#DBEAFE", font: { color: "#1E40AF", bold: true } },
});
lvl.conditionalFormats.add("containsText", {
  text: "简化",
  format: { fill: "#FEF3C7", font: { color: "#92400E", bold: true } },
});
lvl.conditionalFormats.add("containsText", {
  text: "模拟",
  format: { fill: "#FEE2E2", font: { color: "#991B1B", bold: true } },
});

/* 覆盖统计（公式驱动） */
const sumRow = 5 + rows.length + 1;
cov.getRange(`A${sumRow}:B${sumRow}`).merge();
cov.getRange(`A${sumRow}`).values = [["覆盖统计"]];
cov.getRange(`A${sumRow}`).format = { font: { bold: true, size: 12 }, fill: "#F1F5F9" };
const stats = [
  ["完整演示（可直接演示核心价值）", `=COUNTIF($F$5:$F$13,"完整演示")`, "#166534"],
  ["演示（覆盖功能，深度待生产迭代）", `=COUNTIF($F$5:$F$13,"演示")`, "#1E40AF"],
  ["简化（验证路径，生产替换）", `=COUNTIF($F$5:$F$13,"简化")`, "#92400E"],
  ["模拟（验证流程，生产接入真实服务）", `=COUNTIF($F$5:$F$13,"模拟")`, "#991B1B"],
  ["功能项合计", "=COUNTA($C$5:$C$13)", "#0F172A"],
];
stats.forEach((s, i) => {
  const r = sumRow + 1 + i;
  cov.getRange(`A${r}:C${r}`).merge();
  cov.getRange(`A${r}`).values = [[s[0]]];
  cov.getRange(`B${r}`).formulas = [[s[1]]];
  cov.getRange(`B${r}`).format = { horizontalAlignment: "center", font: { bold: true, color: s[2] } };
  cov.getRange(`A${r}`).format = { font: { color: "#475569" }, fill: "#F8FAFC", borders: { preset: "bottom", style: "thin", color: "#E2E8F0" } };
});

cov.getRange("A:J").format.autofitColumns();
for (const [col, w] of [["A", 6], ["B", 22], ["C", 22], ["D", 9], ["E", 46], ["F", 13], ["G", 46], ["H", 40], ["I", 10], ["J", 24]]) {
  cov.getRange(`${col}:${col}`).format.columnWidth = w;
}
cov.freezePanes.freezeRows(4);
cov.freezePanes.freezeColumns(1);
cov.showGridLines = false;

/* ---------------- Sheet 2: 演示主线 ---------------- */
demo.getRange("A1:E1").merge();
demo.getRange("A1").values = [["POC 客户演示主线（约 15 分钟）"]];
demo.getRange("A1").format = { font: { bold: true, size: 16, color: "#0F172A" }, fill: "#E0F2FE" };
demo.getRange("A3:E3").values = [["步骤", "时间", "演示内容", "操作要点", "演示价值"]];
demo.getRange("A3:E3").format = {
  fill: "#155E75", font: { bold: true, color: "#FFFFFF" },
  borders: { preset: "all", style: "thin", color: "#94A3B8" }, horizontalAlignment: "center",
};
const demoRows = [
  [1, "1'", "场景加载与漫游", "打开标准邮轮客房，切换人视/俯视，拖拽旋转、滚轮缩放", "线上看效果的基础体验"],
  [2, "2'", "构件库浏览", "按 家具/洁具/软装/墙顶地 分类与搜索，展示尺寸序列和价格", "多源构件库可检索、可预览"],
  [3, "2'", "构件属性与布置规则", "点选沙发，查看规格、贴图、单价与前后左右净距规则，校验 ✓", "规则驱动布置的数据模型"],
  [4, "3'", "实时替换", "双人沙发→三人沙发、换床尺寸序列，画面/清单/总价即时联动", "会议中实时修改展示确认"],
  [5, "2'", "规则引擎与移动拖拽", "移动模式拖拽制造碰撞/净距不足，界面给出红黄提示", "线上改布置并自动校验"],
  [6, "1'", "墙顶地材质替换", "一键更换地面/墙面/顶面材料，贴图库联动", "贴图库与构件库关联"],
  [7, "2'", "版本与确认", "保存快照→对比差异→船东批注→确认版本（待确认→已确认）", "确认流程与变更留痕"],
  [8, "2'", "自动出图出量", "生成二维平面布置图（1:50 示意）并导出清单 CSV", "三转二 + 算量算价闭环"],
  [9, "1'", "会议协同", "双标签页模拟设计师+船东同屏，一端替换另一端实时同步", "多端在线协作形态"],
];
demo.getRange("A4:E12").values = demoRows;
demo.getRange("A4:E12").format = {
  borders: { preset: "all", style: "thin", color: "#CBD5E1" }, verticalAlignment: "top", wrapText: true,
};
demo.getRange("A4:A12").format = { horizontalAlignment: "center" };
demo.getRange("B4:B12").format = { horizontalAlignment: "center" };
demo.getRange("A4:E12").format.rowHeight = 30;
demo.getRange("A:E").format.autofitColumns();
for (const [col, w] of [["A", 7], ["B", 7], ["C", 28], ["D", 48], ["E", 32]]) demo.getRange(`${col}:${col}`).format.columnWidth = w;
demo.freezePanes.freezeRows(3);
demo.showGridLines = false;

/* ---------------- Sheet 3: 验收清单 ---------------- */
acc.getRange("A1:E1").merge();
acc.getRange("A1").values = [["POC 目标与验收标准"]];
acc.getRange("A1").format = { font: { bold: true, size: 16, color: "#0F172A" }, fill: "#E0F2FE" };
acc.getRange("A3:E3").values = [["#", "POC 目标", "验收标准", "当前状态", "验证方式"]];
acc.getRange("A3:E3").format = {
  fill: "#155E75", font: { bold: true, color: "#FFFFFF" },
  borders: { preset: "all", style: "thin", color: "#94A3B8" }, horizontalAlignment: "center",
};
const accRows = [
  [1, "业务闭环可演示", "场景加载→构件替换→规则校验→版本确认→二维图→清单一键走通", "已验证", "浏览器自动化回归通过（Playwright）"],
  [2, "构件多维数据模型可行", "同一构件同时支撑三维表达、二维表达、贴图、布置规则、算量算价", "已验证", "28 条构件五维数据结构 + 示例 JSON"],
  [3, "实时替换体验", "替换后渲染画面、属性、清单、总价即时联动更新", "已验证", "自动化验证替换后清单项与总价变化"],
  [4, "布置规则可执行", "替换自动贴墙；碰撞、净距不足可检测并提示", "已验证", "两场景默认校验全绿；拖拽制造冲突可提示"],
  [5, "在线协作形态可见", "多标签页同步、版本快照/确认、批注可记录", "已验证", "双标签页同步测试通过（替换/批注互通）"],
  [6, "三转二与算量路径清晰", "二维图从确认后模型自动生成；清单可导出", "已验证", "平面图生成与 CSV 导出功能验证通过"],
];
acc.getRange("A4:E9").values = accRows;
acc.getRange("A4:E9").format = {
  borders: { preset: "all", style: "thin", color: "#CBD5E1" }, verticalAlignment: "top", wrapText: true,
};
acc.getRange("A4:A9").format = { horizontalAlignment: "center" };
acc.getRange("D4:D9").format = { horizontalAlignment: "center", font: { bold: true, color: "#166534" } };
acc.getRange("A4:E9").format.rowHeight = 34;
acc.getRange("A:E").format.autofitColumns();
for (const [col, w] of [["A", 6], ["B", 24], ["C", 46], ["D", 12], ["E", 44]]) acc.getRange(`${col}:${col}`).format.columnWidth = w;
acc.freezePanes.freezeRows(3);
acc.showGridLines = false;

/* 渲染预览 */
const render = await wb.render({ sheetName: "范围对照表", autoCrop: "all", scale: 1.2, format: "png" });
await fs.writeFile(`${outDir}/preview_cov.png`, new Uint8Array(await render.arrayBuffer()));
const render2 = await wb.render({ sheetName: "演示主线", autoCrop: "all", scale: 1.2, format: "png" });
await fs.writeFile(`${outDir}/preview_demo.png`, new Uint8Array(await render2.arrayBuffer()));
const render3 = await wb.render({ sheetName: "验收清单", autoCrop: "all", scale: 1.2, format: "png" });
await fs.writeFile(`${outDir}/preview_acc.png`, new Uint8Array(await render3.arrayBuffer()));

const xlsx = await SpreadsheetFile.exportXlsx(wb);
await xlsx.save(`${outDir}/POC范围与功能项对照表.xlsx`);
console.log("saved to", `${outDir}/POC范围与功能项对照表.xlsx`);
