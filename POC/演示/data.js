/* ============================================================
 * POC 演示数据层
 * 模拟“多源构件数据库”：每个构件包含
 *   1) 布置规则  2) 多格式模型(此处以几何类型+尺寸序列简化)
 *   3) 二维表达(与尺寸序列映射)  4) 贴图关联  5) 算量算价
 * ============================================================ */
window.POC = window.POC || {};
const DATA = (window.POC.data = {});

DATA.categories = [
  { id: "furniture", name: "家具", icon: "🛋️" },
  { id: "sanitary", name: "洁具", icon: "🚿" },
  { id: "soft", name: "软装", icon: "🧸" },
  { id: "finish", name: "墙顶地", icon: "🧱" },
];

/* ---------------- 贴图库（与构件库关联） ---------------- */
DATA.texLibrary = {
  walnut:   { name: "胡桃木饰面", kind: "wood",   base: "#8A6246", line: "#6E4B34" },
  oak:      { name: "浅橡木",     kind: "wood",   base: "#C9A876", line: "#B08D5B" },
  linen:    { name: "亚麻布艺",   kind: "fabric", base: "#CBBFAE", line: "#B8AC99" },
  grey:     { name: "高级灰布艺", kind: "fabric", base: "#8C9098", line: "#7B808A" },
  navy:     { name: "藏青绒面",   kind: "fabric", base: "#2F3B52", line: "#273249" },
  marble:   { name: "爵士白大理石", kind: "stone", base: "#E8E4DC", line: "#C9C2B4" },
  tile:     { name: "釉面瓷砖",   kind: "stone",  base: "#E4E1D8", line: "#CFCAC0" },
  carpet:   { name: "满铺地毯",   kind: "fabric", base: "#8E7E6C", line: "#7D6F5F" },
  steel:    { name: "拉丝不锈钢", kind: "metal",  base: "#AEB4BA", line: "#98A0A8" },
  white:    { name: "哑光白漆",   kind: "paint",  base: "#F0EEE9", line: "#E0DDD5" },
  wallpaper:{ name: "米色墙纸",   kind: "paint",  base: "#E5DCCB", line: "#D5CCBA" },
  paint:    { name: "乳胶漆",     kind: "paint",  base: "#E9E6DF", line: "#DCD8D0" },
  teak:     { name: "柚木",       kind: "wood",   base: "#9A6B45", line: "#7E5636" },
};

/* ---------------- 材质替换（POC） ----------------
 * materialReplaceList: 对应《材质替换列表.txt》，按 SU 组件定义名匹配，
 *   仅列表内的墙顶地构件在 POC 阶段提供材质替换。
 * finishUnitPrice:     墙顶地构件单价草拟（元/㎡），后续由客户定价替换。
 * groundMaterials:     取自「FIles/意向图片/材质库/地面」的可替换地面材质，
 *   图片已复制到 POC/演示/材质库/地面/，保证双击 index.html 也能加载。
 */
DATA.materialReplaceList = [
  "墙顶地_地面_拼花地板",
  "墙顶地_地面_大理石",
];

DATA.finishUnitPrice = {
  "墙顶地_地面_拼花地板": 288,
  "墙顶地_地面_大理石": 368,
  "中岛天花": 198,
};

/* 材质面板卡片图片：当前材质贴图（取代 3D 构件缩略图）。
 * 图片取自「FIles/意向图片/材质库/地面」，已复制到 POC/演示/材质库/地面/；
 * 未列出的构件（如中岛天花）暂用 3D 缩略图兜底。 */
DATA.finishTextures = {
  "墙顶地_地面_大理石": "材质库/地面/大理石.png",
  "墙顶地_地面_拼花地板": "材质库/地面/拼花地板.png",
};

DATA.groundMaterials = [
  { id: "floor-herringbone-walnut", file: "材质库/地面/04f1813c1fd1d988823a8b5ecdd4c88c.jpeg", name: "胡桃木拼花地板", kind: "wood",  price: 328, desc: "深色实木拼花 · 哑光" },
  { id: "floor-grey-oak",            file: "材质库/地面/af28536ba6a320fe9151219712c919d3.jpeg", name: "浅灰色木纹地板", kind: "wood",  price: 228, desc: "灰橡木纹 · 哑光" },
  { id: "floor-marble-light",        file: "材质库/地面/5b6e65dbe50b372d89a570ac87a338ba.jpeg", name: "浅灰色大理石瓷砖", kind: "stone", price: 268, desc: "云灰石纹理 · 柔光" },
  { id: "floor-marble-grey",         file: "材质库/地面/9485c0171d3c18edb0a983c17757b1e3.jpeg", name: "灰色大理石纹地砖", kind: "stone", price: 298, desc: "连纹大理石 · 哑光" },
  { id: "floor-tile-beige",          file: "材质库/地面/016c26e9700f508e23c3e67000ced237.jpg",  name: "米灰色仿古地砖", kind: "stone", price: 168, desc: "仿石灰岩纹理 · 哑光" },
  { id: "floor-tile-grey",           file: "材质库/地面/8f835f6bb93b59c4c796ddd7c6659c1e.jpeg", name: "灰色仿古地砖", kind: "stone", price: 158, desc: "水泥质感方砖 · 哑光" },
].map((g) => Object.assign({}, g, {
  img: (window.POC_GROUND_TEXTURES || {})[g.id] || g.file,
}));

/* ---------------- 模型替换（POC） ----------------
 * modelReplaceList: 对应《模型替换列表.txt》，仅列表内的构件在 POC 阶段提供模型替换。
 * libraryModels:    构件库模型（FIles/测试模型/构件库模型）——已由
 *   convert_library.py 转成 GLB（毫米/Y-up），应用内 ×0.001 即米制；
 *   缩略图为同名 .jpg，已复制到 POC/演示/models/构件库/。
 * virtualModels:    模型替换列表以外的家具，虚拟命名（灯具/柜子），仅展示不替换，
 *   图片取自 FIles/测试模型/虚拟组件。
 */
DATA.modelReplaceList = [
  "家具_座椅组合_软垫椅子",
  "家具_桌椅组合_硬垫椅子",
  "家具_座椅组合_木质椅子",
];

DATA.libraryModels = [
  { id: "lib-soft-chair", defName: "家具_座椅组合_软垫椅子", name: "软垫椅子", cat: "seat", catName: "座椅组合",
    glb: "models/构件库/家具_座椅组合_软垫椅子.glb", thumb: "models/构件库/家具_座椅组合_软垫椅子.jpg",
    price: 680, unit: "件", desc: "布艺软垫餐椅 · 座面柔软" },
  { id: "lib-hard-chair", defName: "家具_桌椅组合_硬垫椅子", name: "硬垫椅子", cat: "seat", catName: "座椅组合",
    glb: "models/构件库/家具_桌椅组合_硬垫椅子.glb", thumb: "models/构件库/家具_桌椅组合_硬垫椅子.jpg",
    price: 520, unit: "件", desc: "硬质坐垫餐椅 · 简约耐用" },
  { id: "lib-wood-chair", defName: "家具_座椅组合_木质椅子", name: "木质椅子", cat: "seat", catName: "座椅组合",
    glb: "models/构件库/家具_座椅组合_木质椅子.glb", thumb: "models/构件库/家具_座椅组合_木质椅子.jpg",
    price: 420, unit: "件", desc: "全实木餐椅 · 自然质感" },
];

DATA.virtualModels = [
  { id: "virt-lamp", cat: "lamp", catName: "灯具", name: "灯具", thumb: "models/虚拟组件/灯具_001.jpg", desc: "床头吊灯组合 · 虚拟组件" },
  { id: "virt-cabinet", cat: "cabinet", catName: "柜子", name: "柜子", thumb: "models/虚拟组件/柜子_001.jpg", desc: "取餐台/柜类 · 虚拟组件" },
];

/* ---------------- 构件库 ---------------- */
/* sizeSeries: 尺寸序列（key 为 S/M/L）
 * model.type 对应 render3d.js 中的几何生成函数
 * draw2D.symbol 对应 plan2d.js 中的二维图块
 * placement: wallHug 贴墙方向, clear 前后左右净距要求(米)
 * cost: 单位/材料/人工/运输/计算规则 */
DATA.components = [
  {
    id: "bed-king", name: "双人床", sub: "家具 · 床", cat: "furniture", icon: "🛏️",
    model: { type: "bed", headColor: "#7A6A5D", bodyColor: "#E7E2D8", accent: "#9FB3C8" },
    draw2D: { symbol: "bed" },
    textures: ["linen", "navy", "grey"],
    sizeSeries: {
      S: { name: "1.5m 双人", L: 2.0, W: 1.5, H: 0.5, pillow: 0.08 },
      M: { name: "1.8m 加大", L: 2.0, W: 1.8, H: 0.5, pillow: 0.08 },
      L: { name: "2.0m 特大", L: 2.2, W: 2.0, H: 0.55, pillow: 0.08 },
    },
    placement: { wallHug: "back", clear: { front: 0.7, back: 0.05, left: 0.05, right: 0.05 } },
    cost: { unit: "件", material: 5200, labor: 800, transport: 260, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "bed-single", name: "单人床", sub: "家具 · 床", cat: "furniture", icon: "🛌",
    model: { type: "bed", headColor: "#6B7A8F", bodyColor: "#E9E4DA", accent: "#C9B9A8" },
    draw2D: { symbol: "bed" },
    textures: ["linen", "grey"],
    sizeSeries: {
      S: { name: "0.9m 标准", L: 2.0, W: 0.9, H: 0.45, pillow: 0.08 },
      M: { name: "1.0m 加宽", L: 2.0, W: 1.0, H: 0.45, pillow: 0.08 },
      L: { name: "1.2m 宽床", L: 2.1, W: 1.2, H: 0.5, pillow: 0.08 },
    },
    placement: { wallHug: "back", clear: { front: 0.6, back: 0.05, left: 0.08, right: 0.08 } },
    cost: { unit: "件", material: 2800, labor: 500, transport: 180, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "sofa-2", name: "双人沙发", sub: "家具 · 沙发", cat: "furniture", icon: "🛋️",
    model: { type: "sofa", seat: "#8B93A3", cushion: "#A9B2C0", wood: "#6E5640" },
    draw2D: { symbol: "sofa" },
    textures: ["grey", "linen", "navy"],
    sizeSeries: {
      S: { name: "1.4m 紧凑", L: 1.4, W: 0.82, H: 0.82 },
      M: { name: "1.6m 标准", L: 1.6, W: 0.85, H: 0.84 },
      L: { name: "1.8m 加长", L: 1.8, W: 0.88, H: 0.86 },
    },
    placement: { wallHug: "back", clear: { front: 0.4, back: 0.05, left: 0.2, right: 0.2 } },
    cost: { unit: "件", material: 3600, labor: 500, transport: 220, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "sofa-3", name: "三人沙发", sub: "家具 · 沙发", cat: "furniture", icon: "🛋️",
    model: { type: "sofa", seat: "#5E7187", cushion: "#7A8DA3", wood: "#6E5640" },
    draw2D: { symbol: "sofa" },
    textures: ["navy", "grey", "linen"],
    sizeSeries: {
      S: { name: "1.9m 紧凑", L: 1.9, W: 0.88, H: 0.85 },
      M: { name: "2.1m 标准", L: 2.1, W: 0.9, H: 0.86 },
      L: { name: "2.4m 加长", L: 2.4, W: 0.95, H: 0.88 },
    },
    placement: { wallHug: "back", clear: { front: 0.6, back: 0.05, left: 0.2, right: 0.2 } },
    cost: { unit: "件", material: 5200, labor: 700, transport: 320, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "sofa-corner", name: "转角沙发", sub: "家具 · 沙发", cat: "furniture", icon: "🛋️",
    model: { type: "sofaCorner", seat: "#7C6E5E", cushion: "#96887A", wood: "#5B4B3B" },
    draw2D: { symbol: "sofaCorner" },
    textures: ["linen", "grey"],
    sizeSeries: {
      S: { name: "2.2×1.4m", L: 2.2, W: 1.4, H: 0.86 },
      M: { name: "2.6×1.6m", L: 2.6, W: 1.6, H: 0.88 },
      L: { name: "3.0×1.8m", L: 3.0, W: 1.8, H: 0.9 },
    },
    placement: { wallHug: null, clear: { front: 0.4, back: 0.15, left: 0.15, right: 0.15 } },
    cost: { unit: "件", material: 7800, labor: 1000, transport: 480, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "table-coffee", name: "茶几", sub: "家具 · 桌几", cat: "furniture", icon: "🪑",
    model: { type: "table", top: "#C9A876", leg: "#5B4B3B", h: 0.42 },
    draw2D: { symbol: "table" },
    textures: ["oak", "walnut", "marble"],
    sizeSeries: {
      S: { name: "0.9×0.5m", L: 0.9, W: 0.5, H: 0.42 },
      M: { name: "1.1×0.6m", L: 1.1, W: 0.6, H: 0.42 },
      L: { name: "1.3×0.7m", L: 1.3, W: 0.7, H: 0.44 },
    },
    placement: { wallHug: null, clear: { front: 0.4, back: 0.15, left: 0.15, right: 0.15 } },
    cost: { unit: "件", material: 1200, labor: 300, transport: 120, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "desk", name: "书桌", sub: "家具 · 桌几", cat: "furniture", icon: "🖥️",
    model: { type: "desk", top: "#A98D63", leg: "#4F4338", drawer: "#8C7655" },
    draw2D: { symbol: "table" },
    textures: ["oak", "walnut"],
    sizeSeries: {
      S: { name: "0.9×0.45m", L: 0.9, W: 0.45, H: 0.75 },
      M: { name: "1.0×0.5m", L: 1.0, W: 0.5, H: 0.75 },
      L: { name: "1.2×0.55m", L: 1.2, W: 0.55, H: 0.75 },
    },
    placement: { wallHug: "back", clear: { front: 0.2, back: 0.05, left: 0.2, right: 0.2 } },
    cost: { unit: "件", material: 1500, labor: 350, transport: 140, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "chair", name: "休闲椅", sub: "家具 · 座椅", cat: "furniture", icon: "💺",
    model: { type: "chair", seat: "#B7A18B", back: "#A18B75", leg: "#4F4338" },
    draw2D: { symbol: "chair" },
    textures: ["linen", "grey"],
    sizeSeries: {
      S: { name: "0.62×0.66m", L: 0.62, W: 0.66, H: 0.85 },
      M: { name: "0.7×0.75m", L: 0.7, W: 0.75, H: 0.87 },
      L: { name: "0.78×0.84m", L: 0.78, W: 0.84, H: 0.9 },
    },
    placement: { wallHug: null, clear: { front: 0.2, back: 0.1, left: 0.15, right: 0.15 } },
    cost: { unit: "件", material: 900, labor: 200, transport: 90, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "wardrobe", name: "衣柜", sub: "家具 · 收纳", cat: "furniture", icon: "🚪",
    model: { type: "wardrobe", body: "#B89A72", door: "#C7A97F", handle: "#8E765A" },
    draw2D: { symbol: "wardrobe" },
    textures: ["oak", "walnut"],
    sizeSeries: {
      S: { name: "1.0m 两门", L: 1.0, W: 0.6, H: 2.2 },
      M: { name: "1.2m 三门", L: 1.2, W: 0.6, H: 2.2 },
      L: { name: "1.5m 四门", L: 1.5, W: 0.62, H: 2.2 },
    },
    placement: { wallHug: "back", clear: { front: 0.8, back: 0.05, left: 0.1, right: 0.1 } },
    cost: { unit: "件", material: 4300, labor: 900, transport: 300, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "nightstand", name: "床头柜", sub: "家具 · 收纳", cat: "furniture", icon: "🗄️",
    model: { type: "nightstand", body: "#A98D63", top: "#BFa47A", leg: "#5B4B3B" },
    draw2D: { symbol: "table" },
    textures: ["oak", "walnut"],
    sizeSeries: {
      S: { name: "0.42×0.38m", L: 0.42, W: 0.38, H: 0.5 },
      M: { name: "0.48×0.42m", L: 0.48, W: 0.42, H: 0.52 },
      L: { name: "0.55×0.46m", L: 0.55, W: 0.46, H: 0.55 },
    },
    placement: { wallHug: null, clear: { front: 0.35, back: 0.05, left: 0.1, right: 0.1 } },
    cost: { unit: "件", material: 700, labor: 150, transport: 80, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "tv-console", name: "电视柜", sub: "家具 · 影音", cat: "furniture", icon: "📺",
    model: { type: "tvConsole", body: "#6E5640", top: "#8C7655", tv: "#1F2937", tvFrame: "#111827" },
    draw2D: { symbol: "tvConsole" },
    textures: ["walnut", "oak"],
    sizeSeries: {
      S: { name: "1.2m 配55寸", L: 1.2, W: 0.4, H: 0.42 },
      M: { name: "1.5m 配65寸", L: 1.5, W: 0.42, H: 0.44 },
      L: { name: "1.8m 配75寸", L: 1.8, W: 0.45, H: 0.46 },
    },
    placement: { wallHug: "back", clear: { front: 0.6, back: 0.05, left: 0.15, right: 0.15 } },
    cost: { unit: "件", material: 2400, labor: 400, transport: 180, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "toilet", name: "坐便器", sub: "洁具 · 卫浴", cat: "sanitary", icon: "🚽",
    model: { type: "toilet", body: "#F1F0EC", seat: "#E3E1DA", tank: "#E8E6E0" },
    draw2D: { symbol: "toilet" },
    textures: ["white", "tile"],
    sizeSeries: {
      S: { name: "紧凑型", L: 0.62, W: 0.34, H: 0.76 },
      M: { name: "标准型", L: 0.7, W: 0.38, H: 0.78 },
      L: { name: "舒适型", L: 0.76, W: 0.4, H: 0.8 },
    },
    placement: { wallHug: "back", clear: { front: 0.6, back: 0.05, left: 0.2, right: 0.2 } },
    cost: { unit: "套", material: 1800, labor: 400, transport: 150, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "basin", name: "洗手盆", sub: "洁具 · 卫浴", cat: "sanitary", icon: "🚰",
    model: { type: "basin", body: "#EDEAE4", rim: "#E0DCD4", leg: "#C9C2B4" },
    draw2D: { symbol: "basin" },
    textures: ["white", "marble"],
    sizeSeries: {
      S: { name: "0.45m 单盆", L: 0.45, W: 0.42, H: 0.82 },
      M: { name: "0.55m 单盆", L: 0.55, W: 0.46, H: 0.82 },
      L: { name: "0.8m 双盆", L: 0.8, W: 0.48, H: 0.84 },
    },
    placement: { wallHug: "back", clear: { front: 0.7, back: 0.05, left: 0.2, right: 0.2 } },
    cost: { unit: "套", material: 1400, labor: 350, transport: 130, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "shower", name: "淋浴房", sub: "洁具 · 卫浴", cat: "sanitary", icon: "🚿",
    model: { type: "shower", glass: "#BFE3E8", frame: "#9AA7B0", base: "#E4E1D8" },
    draw2D: { symbol: "shower" },
    textures: ["white", "tile"],
    sizeSeries: {
      S: { name: "0.8×0.8m", L: 0.8, W: 0.8, H: 2.0 },
      M: { name: "0.9×0.9m", L: 0.9, W: 0.9, H: 2.0 },
      L: { name: "1.0×1.0m", L: 1.0, W: 1.0, H: 2.0 },
    },
    placement: { wallHug: "back", clear: { front: 0.4, back: 0.05, left: 0.1, right: 0.1 } },
    cost: { unit: "套", material: 3200, labor: 800, transport: 200, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "bathtub", name: "浴缸", sub: "洁具 · 卫浴", cat: "sanitary", icon: "🛁",
    model: { type: "bathtub", body: "#F3F1EC", inner: "#E4E1DA", rim: "#DCD8CF" },
    draw2D: { symbol: "bathtub" },
    textures: ["white", "marble"],
    sizeSeries: {
      S: { name: "1.5m 坐泡", L: 1.5, W: 0.72, H: 0.6 },
      M: { name: "1.6m 标准", L: 1.6, W: 0.75, H: 0.6 },
      L: { name: "1.7m 加长", L: 1.7, W: 0.78, H: 0.62 },
    },
    placement: { wallHug: "back", clear: { front: 0.7, back: 0.05, left: 0.25, right: 0.25 } },
    cost: { unit: "套", material: 4600, labor: 700, transport: 300, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "rug", name: "地毯", sub: "软装 · 地面织物", cat: "soft", icon: "🧶",
    model: { type: "rug", color: "#9C8B77", border: "#7E6F5D" },
    draw2D: { symbol: "rug" },
    textures: ["carpet"],
    sizeSeries: {
      S: { name: "1.6×1.2m", L: 1.6, W: 1.2, H: 0.02 },
      M: { name: "2.0×1.4m", L: 2.0, W: 1.4, H: 0.02 },
      L: { name: "2.4×1.7m", L: 2.4, W: 1.7, H: 0.02 },
    },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "㎡", material: 320, labor: 60, transport: 30, calc: "area" },
    priceVersion: "2026-Q3",
  },
  {
    id: "curtain", name: "遮光窗帘", sub: "软装 · 窗帘", cat: "soft", icon: "🪟",
    model: { type: "curtain", color: "#B39B82", sheer: "#D8CFC0" },
    draw2D: { symbol: "curtain" },
    textures: ["linen"],
    sizeSeries: {
      S: { name: "窗宽1.5m", L: 1.5, W: 0.12, H: 2.1 },
      M: { name: "窗宽2.0m", L: 2.0, W: 0.14, H: 2.1 },
      L: { name: "窗宽2.5m", L: 2.5, W: 0.16, H: 2.2 },
    },
    placement: { wallHug: "back", clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "m", material: 380, labor: 120, transport: 40, calc: "length" },
    priceVersion: "2026-Q3",
  },
  {
    id: "lamp-floor", name: "落地灯", sub: "软装 · 灯具", cat: "soft", icon: "💡",
    model: { type: "lampFloor", pole: "#6B5E4F", shade: "#D8C6A8", glow: "#FFE9B8" },
    draw2D: { symbol: "circle" },
    textures: ["white"],
    sizeSeries: {
      S: { name: "H1.5m", L: 0.35, W: 0.35, H: 1.5 },
      M: { name: "H1.6m", L: 0.38, W: 0.38, H: 1.6 },
      L: { name: "H1.75m", L: 0.4, W: 0.4, H: 1.75 },
    },
    placement: { wallHug: null, clear: { front: 0.2, back: 0.2, left: 0.2, right: 0.2 } },
    cost: { unit: "盏", material: 850, labor: 150, transport: 80, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "lamp-pendant", name: "吊灯", sub: "软装 · 灯具", cat: "soft", icon: "🏮",
    model: { type: "lampPendant", shade: "#D9C6A0", rod: "#8A7A64", glow: "#FFF3D6" },
    draw2D: { symbol: "circle" },
    textures: ["white"],
    sizeSeries: {
      S: { name: "Φ0.35m", L: 0.35, W: 0.35, H: 0.55 },
      M: { name: "Φ0.45m", L: 0.45, W: 0.45, H: 0.6 },
      L: { name: "Φ0.6m", L: 0.6, W: 0.6, H: 0.65 },
    },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "盏", material: 1200, labor: 250, transport: 100, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "picture", name: "装饰画", sub: "软装 · 陈设", cat: "soft", icon: "🖼️",
    model: { type: "picture", frame: "#4F4338", canvas: "#C8C2B4", art: "#8B9DAF" },
    draw2D: { symbol: "picture" },
    textures: ["white"],
    sizeSeries: {
      S: { name: "0.6×0.45m", L: 0.6, W: 0.05, H: 0.45 },
      M: { name: "0.8×0.6m", L: 0.8, W: 0.05, H: 0.6 },
      L: { name: "1.0×0.7m", L: 1.0, W: 0.06, H: 0.7 },
    },
    placement: { wallHug: "back", clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "幅", material: 680, labor: 100, transport: 60, calc: "count" },
    priceVersion: "2026-Q3",
  },
  {
    id: "plant", name: "绿植", sub: "软装 · 陈设", cat: "soft", icon: "🪴",
    model: { type: "plant", pot: "#8C7662", leaf: "#4F7A4E", leaf2: "#5F8F5A" },
    draw2D: { symbol: "circle" },
    textures: ["white"],
    sizeSeries: {
      S: { name: "小盆栽", L: 0.3, W: 0.3, H: 0.8 },
      M: { name: "中盆栽", L: 0.38, W: 0.38, H: 1.0 },
      L: { name: "大盆栽", L: 0.5, W: 0.5, H: 1.3 },
    },
    placement: { wallHug: null, clear: { front: 0.15, back: 0.15, left: 0.15, right: 0.15 } },
    cost: { unit: "盆", material: 420, labor: 60, transport: 50, calc: "count" },
    priceVersion: "2026-Q3",
  },
  /* ---- 墙顶地（贴面材质，applyTo 指定作用面） ---- */
  {
    id: "floor-wood", name: "木地板", sub: "墙顶地 · 地面", cat: "finish", icon: "🟫",
    model: { type: "finish", applyTo: "floor", tex: "oak" },
    draw2D: { symbol: "finish" },
    textures: ["oak", "walnut", "teak"],
    sizeSeries: { S: { name: "标准铺装", L: 0, W: 0, H: 0 } },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "㎡", material: 260, labor: 80, transport: 30, calc: "area" },
    priceVersion: "2026-Q3",
  },
  {
    id: "floor-carpet", name: "满铺地毯", sub: "墙顶地 · 地面", cat: "finish", icon: "🧱",
    model: { type: "finish", applyTo: "floor", tex: "carpet" },
    draw2D: { symbol: "finish" },
    textures: ["carpet"],
    sizeSeries: { S: { name: "标准铺装", L: 0, W: 0, H: 0 } },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "㎡", material: 340, labor: 90, transport: 35, calc: "area" },
    priceVersion: "2026-Q3",
  },
  {
    id: "floor-marble", name: "大理石地面", sub: "墙顶地 · 地面", cat: "finish", icon: "⬜",
    model: { type: "finish", applyTo: "floor", tex: "marble" },
    draw2D: { symbol: "finish" },
    textures: ["marble", "tile"],
    sizeSeries: { S: { name: "标准铺装", L: 0, W: 0, H: 0 } },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "㎡", material: 520, labor: 120, transport: 60, calc: "area" },
    priceVersion: "2026-Q3",
  },
  {
    id: "wall-wallpaper", name: "墙纸", sub: "墙顶地 · 墙面", cat: "finish", icon: "🧻",
    model: { type: "finish", applyTo: "wall", tex: "wallpaper" },
    draw2D: { symbol: "finish" },
    textures: ["wallpaper", "white"],
    sizeSeries: { S: { name: "标准铺装", L: 0, W: 0, H: 0 } },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "㎡", material: 160, labor: 60, transport: 20, calc: "area" },
    priceVersion: "2026-Q3",
  },
  {
    id: "wall-wood", name: "木饰面墙板", sub: "墙顶地 · 墙面", cat: "finish", icon: "🟨",
    model: { type: "finish", applyTo: "wall", tex: "walnut" },
    draw2D: { symbol: "finish" },
    textures: ["walnut", "oak", "teak"],
    sizeSeries: { S: { name: "标准铺装", L: 0, W: 0, H: 0 } },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "㎡", material: 380, labor: 110, transport: 40, calc: "area" },
    priceVersion: "2026-Q3",
  },
  {
    id: "ceiling-paint", name: "乳胶漆顶面", sub: "墙顶地 · 顶面", cat: "finish", icon: "⬜",
    model: { type: "finish", applyTo: "ceiling", tex: "paint" },
    draw2D: { symbol: "finish" },
    textures: ["paint", "white"],
    sizeSeries: { S: { name: "标准做法", L: 0, W: 0, H: 0 } },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "㎡", material: 120, labor: 50, transport: 15, calc: "area" },
    priceVersion: "2026-Q3",
  },
  {
    id: "ceiling-wood", name: "木格栅吊顶", sub: "墙顶地 · 顶面", cat: "finish", icon: "🟫",
    model: { type: "finish", applyTo: "ceiling", tex: "teak" },
    draw2D: { symbol: "finish" },
    textures: ["teak", "walnut"],
    sizeSeries: { S: { name: "标准做法", L: 0, W: 0, H: 0 } },
    placement: { wallHug: null, clear: { front: 0, back: 0, left: 0, right: 0 } },
    cost: { unit: "㎡", material: 460, labor: 160, transport: 45, calc: "area" },
    priceVersion: "2026-Q3",
  },
];

DATA.byId = Object.fromEntries(DATA.components.map((c) => [c.id, c]));

DATA.getComponent = (id) => DATA.byId[id];
DATA.getSize = (comp, series) => comp.sizeSeries[series] || comp.sizeSeries.M || comp.sizeSeries.S;

/* ---------------- 示例场景 ---------------- */
DATA.scenes = {
  cabin: {
    id: "cabin-a301",
    name: "标准邮轮客房（双人舱）",
    ship: "外高桥 × 邮轮项目 · 样板舱段 A-301",
    room: {
      length: 6.2, width: 3.6, height: 2.5,
      window: { wall: "zmax", x: 2.2, w: 2.0, h: 1.15, sill: 0.85 },
      door: { wall: "xmax", z: 1.1, w: 0.85, h: 2.05 },
    },
    finishes: {
      floor: "floor-wood",
      wall: "wall-wallpaper",
      ceiling: "ceiling-paint",
    },
    items: [
      { id: "it-01", componentId: "bed-king", sizeSeries: "M", pos: { x: 1.0, y: 0, z: 1.0 }, rotY: 90, note: "床头靠左墙" },
      { id: "it-02", componentId: "nightstand", sizeSeries: "M", pos: { x: 0.45, y: 0, z: 2.25 }, rotY: 0, note: "床边" },
      { id: "it-03", componentId: "wardrobe", sizeSeries: "M", pos: { x: 0.55, y: 0, z: 5.6 }, rotY: 180, note: "靠后墙" },
      { id: "it-04", componentId: "sofa-2", sizeSeries: "M", pos: { x: 2.8, y: 0, z: 3.2 }, rotY: 270, note: "靠右墙" },
      { id: "it-05", componentId: "table-coffee", sizeSeries: "M", pos: { x: 1.3, y: 0, z: 2.85 }, rotY: 0, note: "沙发前" },
      { id: "it-06", componentId: "desk", sizeSeries: "M", pos: { x: 2.5, y: 0, z: 5.7 }, rotY: 180, note: "靠窗" },
      { id: "it-07", componentId: "chair", sizeSeries: "M", pos: { x: 2.5, y: 0, z: 4.6 }, rotY: 0, note: "" },
      { id: "it-08", componentId: "tv-console", sizeSeries: "M", pos: { x: 0.75, y: 0, z: 3.8 }, rotY: 90, note: "电视朝沙发" },
      { id: "it-09", componentId: "rug", sizeSeries: "M", pos: { x: 2.2, y: 0.001, z: 3.0 }, rotY: 0, note: "" },
      { id: "it-10", componentId: "curtain", sizeSeries: "M", pos: { x: 2.2, y: 0, z: 6.2 }, rotY: 0, note: "窗边" },
      { id: "it-11", componentId: "lamp-pendant", sizeSeries: "M", pos: { x: 1.8, y: 2.5, z: 3.0 }, rotY: 0, note: "吊顶" },
      { id: "it-12", componentId: "picture", sizeSeries: "M", pos: { x: 0.025, y: 1.35, z: 2.2 }, rotY: 0, note: "墙面装饰" },
      { id: "it-13", componentId: "plant", sizeSeries: "M", pos: { x: 3.25, y: 0, z: 0.4 }, rotY: 0, note: "" },
    ],
    version: 3,
    status: "pending",
  },
  suite: {
    id: "suite-b202",
    name: "豪华套房（带卫浴）",
    ship: "外高桥 × 邮轮项目 · 样板舱段 B-202",
    room: {
      length: 6.8, width: 4.6, height: 2.6,
      window: { wall: "zmax", x: 2.4, w: 2.4, h: 1.2, sill: 0.9 },
      door: { wall: "xmax", z: 0.8, w: 0.9, h: 2.05 },
    },
    finishes: {
      floor: "floor-carpet",
      wall: "wall-wood",
      ceiling: "ceiling-wood",
    },
    items: [
      { id: "it-01", componentId: "bed-king", sizeSeries: "L", pos: { x: 1.1, y: 0, z: 1.1 }, rotY: 90, note: "" },
      { id: "it-02", componentId: "nightstand", sizeSeries: "M", pos: { x: 0.5, y: 0, z: 2.4 }, rotY: 0, note: "" },
      { id: "it-03", componentId: "sofa-corner", sizeSeries: "M", pos: { x: 3.1, y: 0, z: 5.3 }, rotY: 180, note: "" },
      { id: "it-04", componentId: "table-coffee", sizeSeries: "L", pos: { x: 2.95, y: 0, z: 2.7 }, rotY: 0, note: "" },
      { id: "it-05", componentId: "wardrobe", sizeSeries: "L", pos: { x: 0.55, y: 0, z: 6.05 }, rotY: 180, note: "" },
      { id: "it-06", componentId: "bathtub", sizeSeries: "M", pos: { x: 3.8, y: 0, z: 0.8 }, rotY: 270, note: "" },
      { id: "it-07", componentId: "basin", sizeSeries: "M", pos: { x: 4.325, y: 0, z: 1.8 }, rotY: 270, note: "" },
      { id: "it-08", componentId: "toilet", sizeSeries: "M", pos: { x: 4.25, y: 0, z: 2.6 }, rotY: 270, note: "" },
      { id: "it-09", componentId: "shower", sizeSeries: "M", pos: { x: 4.15, y: 0, z: 3.45 }, rotY: 270, note: "" },
      { id: "it-10", componentId: "rug", sizeSeries: "L", pos: { x: 2.5, y: 0.001, z: 4.9 }, rotY: 0, note: "" },
      { id: "it-11", componentId: "curtain", sizeSeries: "L", pos: { x: 2.4, y: 0, z: 6.8 }, rotY: 0, note: "" },
      { id: "it-12", componentId: "lamp-pendant", sizeSeries: "L", pos: { x: 3.3, y: 2.6, z: 3.1 }, rotY: 0, note: "" },
      { id: "it-13", componentId: "plant", sizeSeries: "L", pos: { x: 4.35, y: 0, z: 6.55 }, rotY: 0, note: "" },
    ],
    version: 2,
    status: "pending",
  },
};

/* ---------------- 工具 ---------------- */
DATA.clone = (o) => JSON.parse(JSON.stringify(o));


DATA.findItem = (scene, id) => scene.items.find((it) => it.id === id);
DATA.nextItemId = (scene) => {
  let n = scene.items.length + 1;
  while (scene.items.some((it) => it.id === `it-${String(n).padStart(2, "0")}`)) n++;
  return `it-${String(n).padStart(2, "0")}`;
};

/* 场景对象转模型元数据（模拟 SU/Rhino 解析后的元数据索引） */
DATA.buildMetadata = (scene) => ({
  sceneId: scene.id,
  itemCount: scene.items.length,
  componentTypes: [...new Set(scene.items.map((it) => DATA.getComponent(it.componentId).name))],
  boundingBox: {
    length: scene.room.length,
    width: scene.room.width,
    height: scene.room.height,
  },
  sourceFormats: ["skp", "3dm", "gltf"],
});
