import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const p = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/outputs/01a00ea2-bd14-7671-aeb7-53d521d994e1/POC范围与功能项对照表.xlsx";
const wb = await SpreadsheetFile.importXlsx(await FileBlob.load(p));

const cov = wb.worksheets.getItem("范围对照表");
console.log("--- 范围对照表 A4:J13 关键行 ---");
const head = cov.getRange("A4:J5").values;
console.log(head.map((r) => r.join(" | ")).join("\n"));

console.log("--- 覆盖统计（公式） ---");
const stats = cov.getRange("A15:C19").values;
console.log(stats.map((r) => r.join(" | ")).join("\n"));

const errs = await wb.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
  options: { useRegex: true, maxResults: 30 },
  summary: "formula error scan",
});
console.log("--- 公式错误扫描 ---");
console.log(errs.ndjson || "(无)");

const demo = wb.worksheets.getItem("演示主线");
console.log("--- 演示主线 行数 ---", demo.getUsedRange().rowCount);
const acc = wb.worksheets.getItem("验收清单");
console.log("--- 验收清单 行数 ---", acc.getUsedRange().rowCount);
