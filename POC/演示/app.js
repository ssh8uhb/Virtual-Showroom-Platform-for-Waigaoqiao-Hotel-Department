/* ============================================================
 * POC 应用主逻辑（Ant Design B 端风格）
 * 布局：左侧导航菜单 + 顶部面包屑/用户信息 + 右侧内容区
 * 工具：文件 / 浏览模式 / 墙顶地 / 构件 / 灯光 / 渲染出图 / 导出
 * ============================================================ */
(() => {
  const D = POC.data;
  const React = window.React;
  const ReactDOM = window.ReactDOM;
  const antd = window.antd;
  const I = window.icons || window["@ant-design/icons"] || {};
  const THREE = window.THREE || null;
  const {
    Layout, Menu, Breadcrumb, Button, Card, Tag, Space, Input, Switch, Slider,
    Radio, List, Table, Modal, Timeline, Upload, message, Avatar, Dropdown,
    Statistic, Empty, Tooltip, Alert, Comment, Spin, Drawer,
  } = antd;
  const { useState, useEffect } = React;
  const h = React.createElement;

  const MENU_ITEMS = [
    { key: "file", icon: "FileOutlined", label: "文件" },
    { key: "view", icon: "EyeOutlined", label: "浏览" },
    { key: "finish", icon: "BgColorsOutlined", label: "材质" },
    { key: "component", icon: "AppstoreOutlined", label: "模型" },
    { key: "light", icon: "BulbOutlined", label: "灯光" },
    { key: "render", icon: "CameraOutlined", label: "拍照" },
    { key: "export", icon: "DownloadOutlined", label: "导出" },
  ];
  const PANEL_TITLES = {
    file: "文件",
    view: "切换浏览模式",
    finish: "材质替换",
    component: "模型替换",
    light: "调整光源 / 灯光",
    render: "渲染出图",
    export: "导出清单 / 二维图纸",
  };

  /* ================= 核心状态 ================= */
  const state = {
    scene: D.clone(D.scenes.cabin),
    selectedId: null,
    selectedSurface: null,
    activeTool: null,
    renderMode: "builtin", // builtin | imported
    importedModel: null, // { name, bytes, nodes }
    importedSelection: null, // { name }
    importedScene: null, // SU 场景名（起始视角）
    importedComponents: null, // Map<instanceId, {group,name,definitionName,layer}>
    importedMaterialMeshes: null, // Map<materialGroupId, Set<mesh>>
    importedReplacements: {}, // instanceId -> {libraryId, group}
    importedHidden: {}, // instanceId -> true
    importedMaterialApps: {}, // materialGroupId -> texId
    finishNav: { level: "list", filter: "all", defName: null, instanceId: null, drawer: false }, // 材质面板两级导航
    finishCatalog: null, // 墙顶地构件目录（按定义名合并）
    finishAreas: {}, // instanceId -> 面积(㎡)
    thumbCache: new Map(), // 缩略图缓存 key -> dataURL
    importedInstanceMaterialApps: {}, // instanceId -> groundMaterialId（按实例贴图替换）
    modelNav: { level: "list", filter: "all", defName: null, instanceId: null, drawer: false }, // 模型面板两级导航
    modelCatalog: null, // 家具构件目录（可替换按定义名，虚拟按类别聚合）
    libModelCache: {}, // libId -> THREE.Group（已解析的构件库 GLB 场景）
    libStatus: {}, // libId -> "loading" | "ready" | "missing"
    libPendingId: null, // file:// 下等待用户选择构件库文件的 libId
    importedModelReplacements: {}, // instanceId -> {libId, group}
    snapshots: [],
    comments: [],
    logs: [],
    renderShots: [],
    lights: { ambient: { on: true, lux: 320, kelvin: 4200 }, lamps: [] },
    viewMode: "drone",
    hoverBubble: null,
    planOpen: false,
    keys: new Set(),
    syncUser: "设计师",
    sid: Math.random().toString(36).slice(2),
  };
  /* 启动期间用不透明加载遮罩盖住内置 Canvas 场景，避免自动加载真实模型时“闪一下” */
  let bootPending = true;

  /* 真实模型 Test_001 的预设相机：取自 SU 场景“场景号4”（餐厅视角）。
     模型转换时已排除巨型板件（组#33/组#22，DWG 底图类大面），
     避免遮挡地面层视线。单位为米，Y-up，与 GLB ×0.001 缩放后的坐标一致。 */
  const SU_TEST001_CAMERA = {
    scene: "场景号4",
    eye: [-7.437222, 1.662304, -5.601454],
    target: [43.744504, 1.662304, -6.319045],
    up: [0, 1, 0],
    fov: 51.1615,
  };
  const SU_TEST001_SCALE = 0.001; // openskp 导出的 GLB 为毫米，这里换算为米

  function isTest001(fileName) {
    return /test[_\- ]?001/i.test(fileName || "");
  }

  /* ============ 真实模型默认加载（IndexedDB 缓存 + http 自动获取） ============ */
  const TEST001_GLB = "models/Test_001.glb";
  const IDB_NAME = "poc-model-cache";
  const IDB_STORE = "glb";
  const IDB_KEY = "Test_001.glb";

  function idbReq(mode, fn) {
    return new Promise((resolve, reject) => {
      let req;
      try {
        req = indexedDB.open(IDB_NAME, 1);
      } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, mode);
        const store = tx.objectStore(IDB_STORE);
        const r = fn(store);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
        tx.onerror = () => reject(tx.error);
        tx.oncomplete = () => db.close();
      };
      req.onerror = () => reject(req.error);
    });
  }
  const idbPut = (key, value) => idbReq("readwrite", (s) => s.put(value, key));
  const idbGet = (key) => idbReq("readonly", (s) => s.get(key));

  async function autoLoadTest001() {
    // http/https（启动演示.bat 或部署后）：直接自动获取
    if (location.protocol === "http:" || location.protocol === "https:") {
      try {
        const resp = await fetch(TEST001_GLB);
        if (resp.ok) {
          const buf = await resp.arrayBuffer();
          importGlb(buf, "Test_001.glb");
          return;
        }
      } catch (e) { /* 回退 IndexedDB */ }
    }
    // file:// 直接双击打开：从 IndexedDB 缓存自动加载（首次需手动选一次）
    try {
      const buf = await idbGet(IDB_KEY);
      if (buf && buf.byteLength > 0) {
        importGlb(buf, "Test_001.glb");
        return;
      }
    } catch (e) { /* 无缓存，保持内置场景 */ }
    bootPending = false;
    uiTick();
  }

  async function cacheTest001IfNeeded(arrayBuffer) {
    try {
      const old = await idbGet(IDB_KEY);
      if (old && old.byteLength === arrayBuffer.byteLength) return;
      await idbPut(IDB_KEY, arrayBuffer);
      log("真实模型已缓存到本地，下次打开将自动加载");
    } catch (e) { /* 缓存失败不影响演示 */ }
  }

  /* ================= 导入模型：构件级选择 / 材质选择 / 实时替换 ================= */
  let importedHighlighted = [];

  function postProcessImportedScene(root) {
    // GLTFLoader 会按 glTF mesh 索引缓存 Mesh 对象：多个实例节点引用同一
    // 共享网格时是同一个对象（材质共享导致“连坐”）。先把重复出现的 Mesh
    // 替换为独立副本（几何可共享，材质必须独立）。
    const seenMeshes = new Set();
    (function dedup(node) {
      for (let i = 0; i < node.children.length; i++) {
        const c = node.children[i];
        if (c.isMesh && seenMeshes.has(c)) {
          const cloneMat = (m) => (Array.isArray(m) ? m.map((x) => x.clone()) : (m ? m.clone() : m));
          const fresh = new THREE.Mesh(c.geometry, cloneMat(c.material));
          fresh.name = c.name;
          node.children[i] = fresh;
          dedup(fresh);
        } else {
          if (c.isMesh) seenMeshes.add(c);
          dedup(c);
        }
      }
    })(root);

    const components = new Map();
    const materialMeshes = new Map();
    root.traverse((o) => {
      if (!o.name) return;
      if (o.name.startsWith("__mat@@")) {
        const parts = o.name.split("@@");
        const gid = parseInt(parts[1], 10);
        o.userData.materialGroupId = Number.isFinite(gid) ? gid : -1;
      } else if (o.name.indexOf("@@") > 0) {
        const parts = o.name.split("@@");
        if (parts.length >= 4) {
          o.userData.isComponent = true;
          o.userData.instanceId = parts[1];
          o.userData.name = parts[0];
          o.userData.definitionName = parts[2];
          o.userData.layer = parts[3];
          components.set(parts[1], {
            group: o, instanceId: parts[1], name: parts[0], definitionName: parts[2], layer: parts[3],
          });
        }
      }
    });
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
      else if (o.material) o.material = o.material.clone();
      o.userData.origColor = o.material && o.material.color ? o.material.color.clone() : null;
      o.userData.origRoughness = o.material ? o.material.roughness : undefined;
      o.userData.origEmissive = o.material && o.material.emissive ? o.material.emissive.clone() : null;
      o.userData.origEmissiveIntensity = o.material ? o.material.emissiveIntensity : undefined;
      let p = o.parent;
      while (p && !p.userData.isComponent) p = p.parent;
      if (p) o.userData.componentInstanceId = p.userData.instanceId;
      const gid = o.userData.materialGroupId;
      if (gid !== undefined) {
        if (!materialMeshes.has(gid)) materialMeshes.set(gid, new Set());
        materialMeshes.get(gid).add(o);
      }
    });
    state.importedComponents = components;
    state.importedMaterialMeshes = materialMeshes;
  }

  function clearImportedHighlight() {
    for (const m of importedHighlighted) {
      const mats = Array.isArray(m.material) ? m.material : (m.material ? [m.material] : []);
      for (const mat of mats) {
        if (mat.emissive && m.userData.origEmissive) mat.emissive.copy(m.userData.origEmissive);
        if (mat.emissiveIntensity !== undefined && m.userData.origEmissiveIntensity !== undefined) {
          mat.emissiveIntensity = m.userData.origEmissiveIntensity;
        }
      }
    }
    importedHighlighted = [];
  }

  function highlightImportedMeshes(list) {
    clearImportedHighlight();
    for (const m of list || []) {
      const mats = Array.isArray(m.material) ? m.material : (m.material ? [m.material] : []);
      for (const mat of mats) {
        if (mat.emissive) { mat.emissive.set(0x1890FF); mat.emissiveIntensity = 0.4; }
      }
      importedHighlighted.push(m);
    }
  }

  function clearImportedSelection() {
    clearImportedHighlight();
    state.importedSelection = null;
    uiTick();
  }

  function selectImportedComponent(instanceId) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info || !threeApi) return;
    const def = info.definitionName || info.name;
    // 统一路由：墙顶地 → 材质面板二级；家具/虚拟组件 → 模型面板二级；
    // 不在任何面板中的构件 → 无任何反应（不打开面板、不高亮、不改变当前状态）。
    if (isFinishDefName(def)) {
      const meshes = [];
      info.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
      highlightImportedMeshes(meshes);
      state.importedSelection = { type: "component", instanceId, name: info.name, definitionName: info.definitionName, layer: info.layer };
      openTool("finish", true);
      state.finishNav = { level: "detail", filter: state.finishNav ? state.finishNav.filter : "all", defName: def, instanceId, drawer: false };
      log(`选中墙顶地构件：${def}（${info.name}）`);
      uiTick();
      return;
    }
    const cat = modelCategoryOf(def) || modelCategoryOf(info.name);
    if (cat) {
      const entry = buildModelCatalog().find((c) => c.instances.some((x) => x.instanceId === instanceId));
      const meshes = [];
      info.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
      highlightImportedMeshes(meshes);
      state.importedSelection = { type: "component", instanceId, name: info.name, definitionName: info.definitionName, layer: info.layer };
      openTool("component", true);
      state.modelNav = { level: "detail", filter: state.modelNav ? state.modelNav.filter : "all", defName: entry ? entry.key : cat, instanceId, drawer: false };
      log(`选中家具构件：${def}（${info.name}）`);
      uiTick();
      return;
    }
    // 库外构件：无反应
  }

  function selectImportedMaterial(materialGroupId, hitMesh) {
    if (!threeApi) return;
    const set = state.importedMaterialMeshes && state.importedMaterialMeshes.get(materialGroupId);
    if (!set) return;
    const name = hitMesh && hitMesh.material && hitMesh.material.name ? hitMesh.material.name : `材质 #${materialGroupId}`;
    highlightImportedMeshes([...set]);
    state.importedSelection = { type: "material", materialGroupId, materialName: name };
    openTool("finish", true);
    log(`选中导入材质：${name}`);
    uiTick();
  }

  function importedCategoryOf(text) {
    if (/地板|地面|墙面|墙纸|壁纸|吊顶|天花|顶面|饰面|瓷砖/.test(text)) return "finish";
    if (/马桶|坐便|洗手|洗脸|洁具|淋浴|浴缸|蹲便|小便|水龙头|台盆/.test(text)) return "sanitary";
    if (/灯|窗帘|地毯|装饰画|绿植|植物|抱枕|花艺|饰品/.test(text)) return "soft";
    if (/桌|椅|床|柜|沙发|凳|台|茶几|架/.test(text)) return "furniture";
    return null;
  }

  function importedCandidates(text) {
    const out = [];
    const push = (ids) => ids.forEach((id) => {
      const c = D.getComponent(id);
      if (c && c.cat !== "finish" && !out.some((x) => x.id === id)) out.push(c);
    });
    if (/沙发/.test(text)) push(["sofa-2", "sofa-3", "sofa-corner"]);
    if (/床/.test(text)) push(["bed-king", "bed-single"]);
    if (/茶几/.test(text)) push(["table-coffee"]);
    if (/书桌|写字台|办公桌/.test(text)) push(["desk"]);
    if (/餐桌|餐台|取餐台|圆桌/.test(text)) push(["table-coffee", "desk"]);
    if (/休闲椅|餐椅|椅子|座椅|凳/.test(text)) push(["chair"]);
    if (/床头柜/.test(text)) push(["nightstand"]);
    if (/电视柜|电视/.test(text)) push(["tv-console"]);
    if (/衣柜|储物柜|边柜|柜/.test(text)) push(["wardrobe", "tv-console", "nightstand"]);
    if (/马桶|坐便/.test(text)) push(["toilet"]);
    if (/洗手|洗脸|台盆|盆/.test(text)) push(["basin"]);
    if (/淋浴/.test(text)) push(["shower"]);
    if (/浴缸/.test(text)) push(["bathtub"]);
    if (/地毯/.test(text)) push(["rug"]);
    if (/窗帘/.test(text)) push(["curtain"]);
    if (/吊灯/.test(text)) push(["lamp-pendant"]);
    if (/落地灯|台灯/.test(text)) push(["lamp-floor"]);
    if (/装饰画|画/.test(text)) push(["picture"]);
    if (/绿植|植物|盆栽/.test(text)) push(["plant"]);
    if (!out.length) {
      const cat = importedCategoryOf(text);
      if (cat && cat !== "finish") out.push(...D.components.filter((c) => c.cat === cat && c.cat !== "finish"));
    }
    return out;
  }

  function makeLibraryShape(comp) {
    const g = new THREE.Group();
    const size = D.getSize(comp, "M");
    const L = size.L, W = size.W, H = size.H;
    const tex = D.texLibrary[(comp.textures && comp.textures[0]) || "grey"];
    const body = new THREE.MeshLambertMaterial({ color: tex ? tex.base : "#CCCCCC" });
    const accent = new THREE.MeshLambertMaterial({ color: "#8C9098" });
    const wood = new THREE.MeshLambertMaterial({ color: "#8A6246" });
    const dark = new THREE.MeshLambertMaterial({ color: "#4E5969" });
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    const cyl = (r, h, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    const type = comp.model.type;
    if (type === "bed") {
      box(L, H * 0.6, W, body, 0, H * 0.3, 0);
      box(L * 0.9, 0.08, W * 0.8, accent, 0, H * 0.62, 0);
      box(0.12, H * 0.9, W, wood, -L / 2 + 0.06, H * 0.45, 0);
      box(L, 0.1, W, wood, 0, H * 0.08, 0);
    } else if (type === "sofa" || type === "sofaCorner") {
      box(L, H * 0.45, W, body, 0, H * 0.23, 0);
      box(L, H * 0.55, 0.12, accent, 0, H * 0.5, -W / 2 + 0.06);
      box(0.12, H * 0.5, W, accent, -L / 2 + 0.06, H * 0.25, 0);
      box(0.12, H * 0.5, W, accent, L / 2 - 0.06, H * 0.25, 0);
    } else if (type === "chair") {
      box(W * 0.7, 0.06, W * 0.7, body, 0, H * 0.42, 0);
      box(W * 0.7, H * 0.45, 0.06, accent, 0, H * 0.7, -W * 0.35 + 0.03);
      box(0.05, H * 0.42, 0.05, dark, -W * 0.3, H * 0.21, -W * 0.3);
      box(0.05, H * 0.42, 0.05, dark, W * 0.3, H * 0.21, -W * 0.3);
      box(0.05, H * 0.42, 0.05, dark, -W * 0.3, H * 0.21, W * 0.3);
      box(0.05, H * 0.42, 0.05, dark, W * 0.3, H * 0.21, W * 0.3);
    } else if (type === "table" || type === "desk" || type === "tvConsole") {
      box(L, 0.06, W, body, 0, H - 0.03, 0);
      box(0.05, H, 0.05, dark, -L / 2 + 0.05, H / 2, -W / 2 + 0.05);
      box(0.05, H, 0.05, dark, L / 2 - 0.05, H / 2, -W / 2 + 0.05);
      box(0.05, H, 0.05, dark, -L / 2 + 0.05, H / 2, W / 2 - 0.05);
      box(0.05, H, 0.05, dark, L / 2 - 0.05, H / 2, W / 2 - 0.05);
    } else if (type === "wardrobe" || type === "nightstand") {
      box(L, H, W, body, 0, H / 2, 0);
      box(L * 0.92, 0.03, W * 0.92, wood, 0, H * 0.55, 0);
    } else if (type === "toilet") {
      box(W * 0.7, H * 0.35, W * 0.5, body, 0, H * 0.18, -W * 0.15);
      box(W * 0.55, H * 0.7, W * 0.28, body, 0, H * 0.6, W * 0.2);
      cyl(W * 0.16, H * 0.35, accent, 0, H * 0.5, -W * 0.05);
    } else if (type === "basin") {
      box(W * 0.75, H * 0.1, W * 0.75, body, 0, H - 0.05, 0);
      box(W * 0.55, H * 0.7, W * 0.5, wood, 0, H * 0.45, 0);
    } else if (type === "shower") {
      box(W, 0.08, W, body, 0, 0.04, 0);
      box(0.05, H, W, accent, -W / 2, H / 2, 0);
      box(W, H, 0.05, accent, 0, H / 2, -W / 2);
      box(W, H, 0.05, accent, 0, H / 2, W / 2);
    } else if (type === "bathtub") {
      box(L, H * 0.5, W, body, 0, H * 0.25, 0);
      box(L * 0.8, H * 0.08, W * 0.8, accent, 0, H * 0.55, 0);
    } else if (type === "rug") {
      box(L, 0.02, W, body, 0, 0.01, 0);
    } else if (type === "curtain") {
      box(0.06, H, W, body, -L / 2, H / 2, 0);
      box(0.06, H, W, body, L / 2, H / 2, 0);
      box(0.06, H, 0.06, accent, 0, H / 2, W / 2);
    } else if (type === "lampPendant") {
      cyl(0.01, H * 0.8, dark, 0, H * 0.4, 0);
      cyl(W * 0.3, H * 0.2, body, 0, H * 0.88, 0);
    } else if (type === "lampFloor") {
      cyl(0.03, H * 0.85, dark, 0, H * 0.42, 0);
      box(W * 0.35, 0.06, W * 0.35, body, 0, H * 0.88, 0);
    } else if (type === "picture") {
      box(W, H, 0.05, body, 0, H / 2, 0);
    } else if (type === "plant") {
      cyl(W * 0.3, H * 0.25, dark, 0, H * 0.12, 0);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(H * 0.32, 12, 10), accent);
      leaf.position.set(0, H * 0.55, 0);
      g.add(leaf);
    } else {
      box(L, H, W, body, 0, H / 2, 0);
    }
    return g;
  }

  function replaceImportedComponent(instanceId, libraryId) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    const comp = D.getComponent(libraryId);
    if (!info || !comp || !threeApi) { toast("替换失败", "请先选中构件", "err"); return; }
    const prev = state.importedReplacements[instanceId];
    if (prev) { threeApi.scene.remove(prev.group); delete state.importedReplacements[instanceId]; }
    threeApi.scene.updateMatrixWorld(true);
    const m = info.group.matrixWorld;
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = new THREE.Vector3();
    m.decompose(pos, quat, scale);
    const group = makeLibraryShape(comp);
    group.position.copy(pos);
    group.quaternion.copy(quat);
    group.scale.set(1, 1, 1); // 不继承原构件缩放：构件库尺寸已是真实米制尺寸
    info.group.visible = false;
    threeApi.scene.add(group);
    state.importedReplacements[instanceId] = { libraryId, group };
    toast("构件已替换", `${info.name} → ${comp.name}`, "success");
    log(`导入构件替换：${info.name} → ${comp.name}（${comp.id}）`);
    uiTick();
  }

  function restoreImportedComponent(instanceId) {
    const rep = state.importedReplacements[instanceId];
    if (!rep || !threeApi) return;
    threeApi.scene.remove(rep.group);
    delete state.importedReplacements[instanceId];
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (info) info.group.visible = !state.importedHidden[instanceId];
    toast("已还原构件", "", "success");
    log(`还原导入构件：${instanceId}`);
    uiTick();
  }

  function toggleImportedComponentHidden(instanceId) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info) return;
    const h = !state.importedHidden[instanceId];
    state.importedHidden[instanceId] = h;
    info.group.visible = !h;
    log(h ? `隐藏导入构件：${info.name}` : `恢复显示导入构件：${info.name}`);
    uiTick();
  }

  function applyImportedMaterial(materialGroupId, texId) {
    const set = state.importedMaterialMeshes && state.importedMaterialMeshes.get(materialGroupId);
    const tex = D.texLibrary[texId];
    if (!set || !tex) return;
    const rough = { wood: 0.65, stone: 0.45, fabric: 0.9, metal: 0.35, paint: 0.85 }[tex.kind] || 0.8;
    for (const m of set) {
      const mats = Array.isArray(m.material) ? m.material : (m.material ? [m.material] : []);
      for (const mat of mats) {
        mat.color.set(tex.base);
        mat.roughness = rough;
      }
    }
    state.importedMaterialApps[materialGroupId] = texId;
    const name = state.importedSelection && state.importedSelection.type === "material" ? state.importedSelection.materialName : `材质 #${materialGroupId}`;
    log(`导入材质替换：${name} → ${tex.name}`);
    uiTick();
  }

  function restoreImportedMaterial(materialGroupId) {
    const set = state.importedMaterialMeshes && state.importedMaterialMeshes.get(materialGroupId);
    if (!set) return;
    for (const m of set) {
      const mats = Array.isArray(m.material) ? m.material : (m.material ? [m.material] : []);
      for (const mat of mats) {
        if (m.userData.origColor) mat.color.copy(m.userData.origColor);
        if (m.userData.origRoughness !== undefined) mat.roughness = m.userData.origRoughness;
      }
    }
    delete state.importedMaterialApps[materialGroupId];
    uiTick();
  }

  /* ================= 材质面板：墙顶地目录 / 面积 / 缩略图 / 按实例替换贴图 ================= */
  function isFinishDefName(n) {
    if (!n) return false;
    return n.indexOf("墙顶地") === 0 || /天花|顶棚|墙面|吊顶/.test(n);
  }
  function finishCategoryOf(n) {
    const m = /^墙顶地_(墙面|地面|顶棚|顶面)/.exec(n || "");
    if (m) return { 墙面: "wall", 地面: "floor", 顶棚: "ceiling", 顶面: "ceiling" }[m[1]] || "floor";
    if (/天花|顶棚|吊顶/.test(n)) return "ceiling";
    if (/墙面/.test(n)) return "wall";
    return "floor";
  }
  function finishCategoryName(c) {
    return ({ wall: "墙面", floor: "地面", ceiling: "顶棚" })[c] || "其它";
  }

  const _tvA = new THREE.Vector3(), _tvB = new THREE.Vector3(), _tvC = new THREE.Vector3(),
    _tvE1 = new THREE.Vector3(), _tvE2 = new THREE.Vector3();
  function meshAreaWorld(mesh) {
    const geo = mesh.geometry;
    if (!geo || !geo.attributes || !geo.attributes.position) return 0;
    mesh.updateWorldMatrix(true, false);
    const pos = geo.attributes.position;
    const idx = geo.index;
    const N = idx ? idx.count : pos.count;
    const i3 = (n) => (idx ? idx.getX(n) : n);
    const m = mesh.matrixWorld;
    let area = 0;
    for (let i = 0; i + 2 < N; i += 3) {
      _tvA.fromBufferAttribute(pos, i3(i)).applyMatrix4(m);
      _tvB.fromBufferAttribute(pos, i3(i + 1)).applyMatrix4(m);
      _tvC.fromBufferAttribute(pos, i3(i + 2)).applyMatrix4(m);
      _tvE1.subVectors(_tvB, _tvA);
      _tvE2.subVectors(_tvC, _tvA);
      area += _tvE1.cross(_tvE2).length() * 0.5;
    }
    return area;
  }
  function computeInstanceArea(instanceId) {
    if (state.finishAreas[instanceId] !== undefined) return state.finishAreas[instanceId];
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info) return 0;
    let total = 0;
    info.group.traverse((o) => { if (o.isMesh) total += meshAreaWorld(o); });
    state.finishAreas[instanceId] = total;
    return total;
  }
  function buildFinishCatalog() {
    if (state.finishCatalog) return state.finishCatalog;
    if (threeApi) threeApi.gltfRoot.updateWorldMatrix(true, false);
    const byDef = new Map();
    if (state.importedComponents) {
      for (const info of state.importedComponents.values()) {
        const def = info.definitionName || info.name;
        if (!isFinishDefName(def)) continue;
        if (!byDef.has(def)) {
          byDef.set(def, {
            defName: def,
            category: finishCategoryOf(def),
            replaceable: (D.materialReplaceList || []).indexOf(def) >= 0,
            unitPrice: (D.finishUnitPrice || {})[def] || 0,
            instances: [],
            totalArea: 0,
          });
        }
        byDef.get(def).instances.push(info);
      }
    }
    const list = [...byDef.values()];
    for (const c of list) {
      let total = 0;
      for (const inst of c.instances) total += computeInstanceArea(inst.instanceId);
      c.totalArea = total;
    }
    state.finishCatalog = list;
    return list;
  }

  /* 缩略图：复用一套离屏 Renderer，按包围盒取景渲染构件 PNG */
  const _thumb = { renderer: null, scene: null, camera: null, a: null, d: null };
  function ensureThumbRenderer() {
    if (_thumb.renderer) return _thumb.renderer;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(1);
    _thumb.scene = new THREE.Scene();
    _thumb.scene.background = new THREE.Color(0xF5F7FA);
    _thumb.a = new THREE.AmbientLight(0xffffff, 0.75);
    _thumb.d = new THREE.DirectionalLight(0xffffff, 1.0);
    _thumb.d.position.set(5, 10, 7);
    _thumb.scene.add(_thumb.a, _thumb.d);
    _thumb.camera = new THREE.PerspectiveCamera(42, 1, 0.01, 1000);
    _thumb.renderer = r;
    return r;
  }
  function buildThumbObject(group) {
    const g = new THREE.Group();
    group.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const mesh = new THREE.Mesh(o.geometry, Array.isArray(o.material) ? o.material : (o.material || undefined));
      mesh.applyMatrix4(o.matrixWorld);
      g.add(mesh);
    });
    return g;
  }
  function renderObjectThumb(key, group, w, h) {
    if (state.thumbCache.has(key)) return state.thumbCache.get(key);
    if (!THREE || !group || !threeApi) return null;
    try {
      const r = ensureThumbRenderer();
      const obj = buildThumbObject(group);
      const box = new THREE.Box3().setFromObject(obj);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.01);
      // 沿“最小尺寸轴”取景：扁平的地板/墙面从正面看，而不是看侧边细线
      const axis = size.x <= size.y && size.x <= size.z ? "x" : size.y <= size.z ? "y" : "z";
      const dirs = {
        x: new THREE.Vector3(1, 0.12, 0.3),
        y: new THREE.Vector3(0.25, 1, 0.3),
        z: new THREE.Vector3(0.25, 0.12, 1),
      };
      const dist = maxDim * (axis === "y" ? 1.8 : 2.4);
      const cam = _thumb.camera;
      cam.aspect = w / h;
      cam.fov = 42;
      cam.near = Math.max(0.001, maxDim / 200);
      cam.far = maxDim * 20;
      cam.position.copy(center).add(dirs[axis].clone().multiplyScalar(dist));
      cam.lookAt(center);
      cam.updateProjectionMatrix();
      _thumb.scene.add(obj);
      r.setSize(w, h, false);
      r.render(_thumb.scene, cam);
      let url = null;
      try { url = r.domElement.toDataURL("image/png"); } catch (e) { url = null; }
      _thumb.scene.remove(obj);
      if (url) state.thumbCache.set(key, url);
      return url;
    } catch (e) {
      return null;
    }
  }

  function FinishThumb({ thumbKey, group, width = 132, height = 92 }) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
      let alive = true;
      const cached = state.thumbCache.get(thumbKey);
      if (cached) { setUrl(cached); return; }
      const timer = setTimeout(() => {
        const u = renderObjectThumb(thumbKey, group, width, height);
        if (alive) setUrl(u);
      }, 30);
      return () => { alive = false; clearTimeout(timer); };
    }, [thumbKey, group, width, height]);
    return h("div", {
      style: {
        width, height, flex: "none", background: "#F0F2F5", border: "1px solid #E5E6EB",
        borderRadius: 4, overflow: "hidden", display: "flex", alignItems: "center",
        justifyContent: "center",
      },
    },
      url
        ? h("img", { src: url, alt: thumbKey, style: { width: "100%", height: "100%", objectFit: "cover", display: "block" } })
        : h(Spin, { size: "small" })
    );
  }

  /* 卡片图片：优先显示材质贴图（当前材质或已替换材质），无贴图时退回 3D 缩略图 */
  function finishImageSrc(defName, instanceId) {
    if (instanceId && state.importedInstanceMaterialApps[instanceId]) {
      const g = (D.groundMaterials || []).find((x) => x.id === state.importedInstanceMaterialApps[instanceId]);
      if (g) return g.img || g.file;
    }
    return (D.finishTextures || {})[defName] || null;
  }
  function FinishImage({ defName, instanceId, width = 88, height = 66, thumbGroup, thumbKey }) {
    const src = finishImageSrc(defName, instanceId);
    if (src) {
      return h("div", {
        style: {
          width, height, flex: "none", background: "#F0F2F5", border: "1px solid #E5E6EB",
          borderRadius: 4, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center",
        },
      },
        h("img", { src, alt: defName, style: { width: "100%", height: "100%", objectFit: "cover", display: "block" } })
      );
    }
    return h(FinishThumb, { thumbKey: thumbKey || `def:${defName}@${width}x${height}`, group: thumbGroup, width, height });
  }

  const importedTexCache = {};
  function textureForMaterial(id) {
    if (importedTexCache[id]) return Promise.resolve(importedTexCache[id]);
    const g = (D.groundMaterials || []).find((x) => x.id === id);
    if (!g) return Promise.reject(new Error("材质不存在"));
    return new Promise((resolve, reject) => {
      new THREE.TextureLoader().load(g.img || g.file, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.encoding = THREE.sRGBEncoding;
        t.needsUpdate = true;
        importedTexCache[id] = t;
        resolve(t);
      }, undefined, () => reject(new Error("贴图加载失败：" + (g.name || id))));
    });
  }
  async function applyInstanceMaterialTexture(instanceId, materialId) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info || !threeApi) return;
    const tex = await textureForMaterial(materialId);
    const g = (D.groundMaterials || []).find((x) => x.id === materialId);
    const rough = ({ wood: 0.7, stone: 0.45 })[g && g.kind] || 0.7;
    const meshes = [];
    info.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const m of meshes) {
      const mats = Array.isArray(m.material) ? m.material : (m.material ? [m.material] : []);
      for (const mat of mats) {
        if (m.userData.origMap === undefined) m.userData.origMap = mat.map || null;
        if (m.userData.origColor === undefined) m.userData.origColor = mat.color ? mat.color.clone() : null;
        if (m.userData.origRoughness === undefined) m.userData.origRoughness = mat.roughness;
        mat.map = tex;
        if (mat.color) mat.color.set(0xffffff);
        mat.roughness = rough;
        mat.needsUpdate = true;
      }
    }
    state.importedInstanceMaterialApps[instanceId] = materialId;
    log(`材质替换：${info.definitionName || info.name}（${info.name}）→ ${g ? g.name : materialId}`);
    uiTick();
  }
  function restoreInstanceMaterialTexture(instanceId) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info) return;
    info.group.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      for (const mat of mats) {
        if (o.userData.origMap !== undefined) {
          mat.map = o.userData.origMap;
          o.userData.origMap = undefined;
        }
        if (o.userData.origColor) mat.color.copy(o.userData.origColor);
        if (o.userData.origRoughness !== undefined) mat.roughness = o.userData.origRoughness;
        mat.needsUpdate = true;
      }
    });
    delete state.importedInstanceMaterialApps[instanceId];
    uiTick();
  }

  function openFinishDetail(defName) {
    state.finishNav = { ...state.finishNav, level: "detail", defName, drawer: false };
    uiTick();
  }
  function openFinishDrawer(instanceId) {
    state.finishNav = { ...state.finishNav, instanceId, drawer: true };
    uiTick();
  }
  function doReplace(instanceId, materialId) {
    applyInstanceMaterialTexture(instanceId, materialId).then(() => {
      state.finishNav = { ...state.finishNav, drawer: false };
      const g = (D.groundMaterials || []).find((x) => x.id === materialId);
      toast("材质替换成功", `已应用：${g ? g.name : materialId}`);
      uiTick();
    }).catch((e) => {
      toast("材质替换失败", e.message || String(e), "err");
    });
  }

  /* ================= 模型面板：家具目录 / 构件库 GLB / 按实例替换 ================= */
  function modelCategoryOf(def) {
    if (!def) return null;
    if ((D.modelReplaceList || []).indexOf(def) >= 0) return "seat";
    if (/灯/.test(def)) return "lamp";
    if (/柜|橱|台|取餐/.test(def)) return "cabinet";
    return null;
  }
  function modelCategoryName(cat) {
    return ({ seat: "座椅组合", lamp: "灯具", cabinet: "柜子" })[cat] || "其它";
  }
  function libModelById(id) {
    return (D.libraryModels || []).find((m) => m.id === id) || null;
  }
  function libModelByDef(defName) {
    return (D.libraryModels || []).find((m) => m.defName === defName) || null;
  }
  function virtualModelByCat(cat) {
    return (D.virtualModels || []).find((v) => v.cat === cat) || null;
  }
  function buildModelCatalog() {
    if (state.modelCatalog) return state.modelCatalog;
    const byKey = new Map();
    if (state.importedComponents) {
      for (const info of state.importedComponents.values()) {
        const def = info.definitionName || info.name;
        const cat = modelCategoryOf(def) || modelCategoryOf(info.name);
        if (!cat) continue;
        const key = cat === "seat" ? def : cat;
        if (!byKey.has(key)) {
          const lib = cat === "seat" ? libModelByDef(def) : null;
          const virt = cat === "seat" ? null : virtualModelByCat(cat);
          byKey.set(key, {
            key, cat, defs: [], instances: [],
            replaceable: cat === "seat",
            libId: lib ? lib.id : null,
            displayName: cat === "seat" ? def : (virt ? virt.name : modelCategoryName(cat)),
            thumb: lib ? lib.thumb : (virt ? virt.thumb : null),
            unitPrice: lib ? lib.price : 0,
            totalCount: 0,
          });
        }
        const e = byKey.get(key);
        if (e.defs.indexOf(def) < 0) e.defs.push(def);
        e.instances.push(info);
      }
    }
    const list = [...byKey.values()];
    for (const c of list) c.totalCount = c.instances.length;
    state.modelCatalog = list;
    return list;
  }

  function ModelImage({ src, width = 88, height = 66 }) {
    return h("div", {
      style: {
        width, height, flex: "none", background: "#F0F2F5", border: "1px solid #E5E6EB",
        borderRadius: 4, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center",
      },
    },
      src
        ? h("img", { src, alt: "", style: { width: "100%", height: "100%", objectFit: "cover", display: "block" } })
        : h("span", { style: { fontSize: 11, color: "#86909C" } }, "无图")
    );
  }

  const libLoadPromises = {};
  let libFileInput = null;
  function ensureLibFileInput() {
    if (libFileInput) return libFileInput;
    libFileInput = document.createElement("input");
    libFileInput.type = "file";
    libFileInput.accept = ".glb";
    libFileInput.id = "lib-glb-upload";
    libFileInput.style.display = "none";
    document.body.appendChild(libFileInput);
    libFileInput.addEventListener("change", () => {
      const f = libFileInput.files && libFileInput.files[0];
      const libId = state.libPendingId;
      libFileInput.value = "";
      state.libPendingId = null;
      if (!f || !libId) return;
      const lib = libModelById(libId);
      if (!lib) return;
      if (!/\.glb$/i.test(f.name)) { toast("仅支持 .glb 文件", "请选择 models/构件库 下的构件文件", "err"); return; }
      f.arrayBuffer().then((buf) => {
        idbPut("lib:" + lib.id, buf).catch(() => {});
        return parseLibraryGlb(buf, lib);
      }).then((scene) => {
        state.libModelCache[libId] = scene;
        state.libStatus[libId] = "ready";
        const instId = state.modelNav && state.modelNav.instanceId;
        if (instId) doModelReplaceInner(instId, libId);
        uiTick();
      }).catch((e) => {
        toast("构件库模型加载失败", e.message || String(e), "err");
        state.libStatus[libId] = "missing";
        uiTick();
      });
    });
    return libFileInput;
  }
  function parseLibraryGlb(arrayBuffer, lib) {
    return new Promise((resolve, reject) => {
      new THREE.GLTFLoader().parse(arrayBuffer, "",
        (gltf) => resolve(gltf.scene),
        (e) => reject(e || new Error("GLB 解析失败")));
    });
  }
  function ensureLibraryScene(libId) {
    if (state.libModelCache[libId]) return Promise.resolve(state.libModelCache[libId]);
    if (libLoadPromises[libId]) return libLoadPromises[libId];
    const lib = libModelById(libId);
    if (!lib) return Promise.reject(new Error("构件库不存在"));
    state.libStatus[libId] = "loading";
    uiTick();
    const load = async () => {
      const tryIdb = async () => {
        try {
          const buf = await idbGet("lib:" + lib.id);
          if (buf && buf.byteLength > 0) return await parseLibraryGlb(buf, lib);
        } catch (e) { /* 无缓存 */ }
        return null;
      };
      if (location.protocol === "http:" || location.protocol === "https:") {
        try {
          const resp = await fetch(lib.glb);
          if (!resp.ok) throw new Error("HTTP " + resp.status);
          const buf = await resp.arrayBuffer();
          idbPut("lib:" + lib.id, buf).catch(() => {});
          return await parseLibraryGlb(buf, lib);
        } catch (e) {
          const cached = await tryIdb();
          if (cached) return cached;
          throw e;
        }
      }
      const cached = await tryIdb();
      if (cached) return cached;
      const err = new Error("构件库模型未缓存");
      err.needFile = true;
      err.libId = libId;
      throw err;
    };
    const p = load().then((scene) => {
      state.libModelCache[libId] = scene;
      state.libStatus[libId] = "ready";
      uiTick();
      return scene;
    }).catch((e) => {
      if (e && e.needFile) state.libStatus[libId] = "missing";
      uiTick();
      throw e;
    });
    libLoadPromises[libId] = p;
    p.then(() => { delete libLoadPromises[libId]; }, () => { delete libLoadPromises[libId]; });
    return p;
  }
  function applyLibraryReplacement(instanceId, libId, scene) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info || !threeApi) return;
    if (state.importedModelReplacements[instanceId]) {
      threeApi.scene.remove(state.importedModelReplacements[instanceId].group);
      delete state.importedModelReplacements[instanceId];
    }
    threeApi.gltfRoot.updateWorldMatrix(true, false);
    // 方向与位置基准：原构件的旋转 + 世界包围盒“底面中心”
    const origBox = new THREE.Box3().setFromObject(info.group);
    const origCenter = origBox.getCenter(new THREE.Vector3());
    const basePos = new THREE.Vector3(origCenter.x, origBox.min.y, origCenter.z);
    const quat = new THREE.Quaternion();
    const origScale = new THREE.Vector3();
    info.group.matrixWorld.decompose(new THREE.Vector3(), quat, origScale);
    // 抵消导出管线的 ROOT_MATRIX 旋转（SU Z-up → GLB Y-up，绕 X 轴 -90°）：
    // 原实例 matrixWorld 的旋转已包含该变换，而构件库 GLB 自身也烘焙了同一变换，
    // 直接用 matrixWorld 旋转会双重叠加 90°。由于库件内部已应用 ROOT_MATRIX，
    // 组旋转在其“外层”，需右乘 ROOT^{-1} 才能让最终朝向与原实例一致。
    const rootInv = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    quat.multiply(rootInv);
    // 库件 GLB 为毫米几何（×0.001 即米），与 SU 模型 1:1，不做比例适配。
    // 原实例矩阵缩放（含导出管线 ×25.4）换算回米制倍数：scale/25.4
    // （正常实例 scale≈0.0254 → 0.001；被整体放大/缩小的实例自动继承倍数）。
    const inner = scene.clone(true);
    // 库件局部原点不在底面中心：先平移到局部原点，避免旋转后整体位移
    const lbox = new THREE.Box3();
    lbox.setFromObject(scene);
    inner.position.sub(new THREE.Vector3(
      (lbox.min.x + lbox.max.x) / 2, lbox.min.y, (lbox.min.z + lbox.max.z) / 2));
    const group = new THREE.Group();
    group.add(inner);
    group.position.copy(basePos);
    group.quaternion.copy(quat);
    group.scale.set(
      origScale.x / 25.4, origScale.y / 25.4, origScale.z / 25.4);
    threeApi.scene.add(group);
    group.updateMatrixWorld(true);
    info.group.visible = false;
    state.importedModelReplacements[instanceId] = { libId, group };
    const lib = libModelById(libId);
    log(`模型替换：${info.definitionName || info.name}（${info.name}）→ ${lib ? lib.name : libId}`);
  }
  function doModelReplaceInner(instanceId, libId) {
    const scene = state.libModelCache[libId];
    if (!scene) return;
    applyLibraryReplacement(instanceId, libId, scene);
    state.modelNav = { ...state.modelNav, drawer: false };
    const lib = libModelById(libId);
    toast("模型替换成功", `已应用：${lib ? lib.name : libId}`);
    uiTick();
  }
  function doModelReplace(instanceId, libId) {
    ensureLibraryScene(libId).then(() => {
      doModelReplaceInner(instanceId, libId);
    }).catch((e) => {
      if (e && e.needFile) {
        state.libPendingId = libId;
        ensureLibFileInput().click();
        toast("请选择构件库文件", "file:// 下首次替换需选择对应 .glb（将缓存到本地）", "warn");
      } else {
        toast("模型替换失败", e.message || String(e), "err");
      }
    });
  }
  function restoreImportedModel(instanceId) {
    const rep = state.importedModelReplacements[instanceId];
    if (!rep || !threeApi) return;
    threeApi.scene.remove(rep.group);
    delete state.importedModelReplacements[instanceId];
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (info) info.group.visible = !state.importedHidden[instanceId];
    toast("已还原构件", "", "success");
    uiTick();
  }
  function openModelDetail(key) {
    state.modelNav = { ...state.modelNav, level: "detail", defName: key, drawer: false };
    uiTick();
  }
  function openModelDrawer(instanceId) {
    state.modelNav = { ...state.modelNav, instanceId, drawer: true };
    uiTick();
  }

  const bc = "BroadcastChannel" in window ? new BroadcastChannel("poc-covisual") : null;
  let renderer = null;
  let coreReady = false;
  let uiTick = () => {};
  const fmtMoney = (n) => "¥" + Math.round(n).toLocaleString("zh-CN");
  const nowTime = () => new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });

  function toast(title, sub = "", kind = "") {
    const content = sub ? `${title}：${sub}` : title;
    if (kind === "err") message.error(content, 3);
    else if (kind === "warn") message.warning(content, 3);
    else message.success(content, 3);
  }

  function log(text, user = state.syncUser) {
    state.logs.unshift({ time: nowTime(), user, text });
  }

  function sendSync(msg) {
    if (bc) bc.postMessage({ ...msg, from: state.syncUser, sid: state.sid });
  }

  /* ================= 布置规则引擎 ================= */
  const FLOATING = new Set(["picture", "curtain", "lampPendant"]);
  const EXEMPT_COLLISION = new Set(["rug", "picture", "curtain", "lampPendant"]);

  function footprint(it) {
    const comp = D.getComponent(it.componentId);
    if (comp.model.type === "finish") return null;
    const size = D.getSize(comp, it.sizeSeries);
    const W = comp.draw2D.symbol === "curtain" ? size.L : size.W;
    const L = comp.draw2D.symbol === "curtain" ? size.W : size.L;
    const a = ((it.rotY || 0) * Math.PI) / 180;
    const hx = Math.abs((W / 2) * Math.cos(a)) + Math.abs((L / 2) * Math.sin(a));
    const hz = Math.abs((W / 2) * Math.sin(a)) + Math.abs((L / 2) * Math.cos(a));
    return { minX: it.pos.x - hx, maxX: it.pos.x + hx, minZ: it.pos.z - hz, maxZ: it.pos.z + hz, hx, hz };
  }

  function validateItem(it, room) {
    const comp = D.getComponent(it.componentId);
    const messages = [];
    let level = "ok";
    const push = (lvl, msg) => {
      messages.push({ level: lvl, msg });
      if (lvl === "error") level = "error";
      else if (lvl === "warning" && level !== "error") level = "warning";
    };
    if (comp.model.type === "finish") return { status: "ok", messages: [] };
    const fp = footprint(it);
    const tol = comp.placement.wallHug ? 0.18 : 0.02;
    if (fp.minX < -tol || fp.maxX > room.width + tol) push("error", "超出房间宽度范围（X 方向）");
    if (fp.minZ < -tol || fp.maxZ > room.length + tol) push("error", "超出房间长度范围（Z 方向）");
    if (comp.placement.wallHug && !FLOATING.has(comp.model.type)) {
      const a = ((it.rotY || 0) * Math.PI) / 180;
      const nx = -Math.sin(a), nz = -Math.cos(a);
      let backEdge, wallCoord;
      if (Math.abs(nx) > Math.abs(nz)) {
        backEdge = nx > 0 ? fp.maxX : fp.minX;
        wallCoord = nx > 0 ? room.width : 0;
      } else {
        backEdge = nz > 0 ? fp.maxZ : fp.minZ;
        wallCoord = nz > 0 ? room.length : 0;
      }
      if (Math.abs(backEdge - wallCoord) > 0.13) push("warning", `按规则需贴墙（${comp.placement.wallHug}侧），当前距墙 ${Math.abs(backEdge - wallCoord).toFixed(2)}m`);
    }
    for (const other of state.scene.items) {
      if (other.id === it.id) continue;
      const oc = D.getComponent(other.componentId);
      if (oc.model.type === "finish") continue;
      const ofp = footprint(other);
      if (!ofp) continue;
      const ox = Math.max(0, Math.max(fp.minX - ofp.maxX, ofp.minX - fp.maxX));
      const oz = Math.max(0, Math.max(fp.minZ - ofp.maxZ, ofp.minZ - fp.maxZ));
      const overlap = !(ox > 0 || oz > 0);
      if (overlap && !EXEMPT_COLLISION.has(comp.model.type) && !EXEMPT_COLLISION.has(oc.model.type)) {
        push("error", `与“${oc.name}”发生碰撞`);
      }
      if (overlap) continue;
      if (EXEMPT_COLLISION.has(oc.model.type)) continue;
      const a = ((it.rotY || 0) * Math.PI) / 180;
      const front = [Math.sin(a), Math.cos(a)];
      const right = [Math.cos(a), -Math.sin(a)];
      const dx = other.pos.x - it.pos.x, dz = other.pos.z - it.pos.z;
      const clear = comp.placement.clear || {};
      const checks = [
        { dir: front, req: clear.front, name: "前方" },
        { dir: [-front[0], -front[1]], req: clear.back, name: "后方" },
        { dir: [-right[0], -right[1]], req: clear.left, name: "左侧" },
        { dir: right, req: clear.right, name: "右侧" },
      ];
      for (const ch of checks) {
        if (!ch.req) continue;
        const dot = dx * ch.dir[0] + dz * ch.dir[1];
        if (dot <= 0) continue;
        const dirIsX = Math.abs(ch.dir[0]) > Math.abs(ch.dir[1]);
        const lateralInside = dirIsX
          ? other.pos.z >= fp.minZ && other.pos.z <= fp.maxZ
          : other.pos.x >= fp.minX && other.pos.x <= fp.maxX;
        if (!lateralInside) continue;
        const gap = dirIsX ? ox : oz;
        if (gap < ch.req - 0.005) {
          push("warning", `${ch.name}空间不足：需 ${ch.req.toFixed(2)}m，实际 ${gap.toFixed(2)}m（邻近“${oc.name}”）`);
        }
      }
    }
    return { status: level, messages };
  }

  function snapToWall(it) {
    const comp = D.getComponent(it.componentId);
    if (!comp.placement.wallHug || FLOATING.has(comp.model.type)) return;
    const room = state.scene.room;
    const fp = footprint(it);
    const a = ((it.rotY || 0) * Math.PI) / 180;
    const nx = -Math.sin(a), nz = -Math.cos(a);
    if (Math.abs(nx) > Math.abs(nz)) {
      if (nx > 0) it.pos.x = room.width - fp.hx - 0.02;
      else it.pos.x = fp.hx + 0.02;
    } else {
      if (nz > 0) it.pos.z = room.length - fp.hz - 0.02;
      else it.pos.z = fp.hz + 0.02;
    }
  }

  /* ================= 灯光 ================= */
  function buildLights() {
    state.lights = { ambient: { on: true, lux: 320, kelvin: 4200 }, lamps: [] };
    for (const it of state.scene.items) {
      const comp = D.getComponent(it.componentId);
      if (comp.model.type === "lampPendant" || comp.model.type === "lampFloor") {
        state.lights.lamps.push({
          id: it.id, name: comp.name, on: true, lux: 240, kelvin: 3500,
          pos: [it.pos.x, it.pos.y, it.pos.z],
        });
      }
    }
    applyLights();
  }

  function applyLights() {
    if (!renderer) return;
    const amb = state.lights.ambient;
    renderer.setLights({
      ambient: { on: amb.on, lux: amb.lux, kelvin: amb.kelvin },
      lamps: state.lights.lamps.map((l) => ({ on: l.on, lux: l.lux, kelvin: l.kelvin, pos: l.pos })),
    });
  }

  function setLight(id, field, value) {
    const target = id === "ambient" ? state.lights.ambient : state.lights.lamps.find((l) => l.id === id);
    if (!target) return;
    target[field] = value;
    if (field === "on") {
      log(`灯光开关：${id === "ambient" ? "环境光" : (D.getComponent(id)?.name || id)} ${value ? "开" : "关"}`);
      sendSync({ type: "light", id, field, value, from: state.syncUser });
    }
    applyLights();
    if (id === "ambient") applyThreeLights();
    uiTick();
  }

  /* ================= 构件替换 ================= */
  function replaceItem(itemId, componentId, sizeSeries) {
    const it = D.findItem(state.scene, itemId);
    if (!it) return;
    const old = D.getComponent(it.componentId);
    const nc = D.getComponent(componentId);
    const keep = sizeSeries || (nc.sizeSeries[it.sizeSeries] ? it.sizeSeries : Object.keys(nc.sizeSeries)[0]);
    it.componentId = componentId;
    it.sizeSeries = keep;
    it.texture = null;
    snapToWall(it);
    toast("构件已实时替换", `${old.name} → ${nc.name}（${nc.sizeSeries[keep].name}）`);
    log(`替换构件：${old.name} → ${nc.name}（${nc.sizeSeries[keep].name}）`);
    sendSync({ type: "replace", itemId, componentId, sizeSeries: keep, from: state.syncUser });
    refresh();
    uiTick();
  }

  function applyFinish(c) {
    const target = c.model.applyTo;
    const oldId = state.scene.finishes[target];
    state.scene.finishes[target] = c.id;
    const names = { floor: "地面", wall: "墙面", ceiling: "顶面" };
    toast("已替换" + names[target] + "材料", `${D.getComponent(oldId).name} → ${c.name}`);
    log(`替换${names[target]}材料：${D.getComponent(oldId).name} → ${c.name}`);
    sendSync({ type: "finish", target, id: c.id, from: state.syncUser });
    refresh();
    uiTick();
  }

  /* ================= 评论 ================= */
  function addComment(target, text) {
    if (!text.trim()) return;
    state.comments.push({ target, user: state.syncUser, time: nowTime(), text: text.trim() });
    log(`发表批注：${text}`);
    sendSync({ type: "comment", target, text, from: state.syncUser });
    uiTick();
  }

  function commentsFor(target) {
    return state.comments.filter((c) => c.target === target);
  }

  /* ================= 面板开关 ================= */
  function openTool(tool, force = false) {
    if (state.activeTool === tool && !force) { closePanel(); return; }
    state.activeTool = tool;
    if (tool === "finish" && state.renderMode === "imported") {
      // 从导航打开材质面板时回到一级列表
      state.finishNav = { level: "list", filter: "all", defName: null, instanceId: null, drawer: false };
    }
    if (tool === "component" && state.renderMode === "imported") {
      // 从导航打开模型面板时回到一级列表
      state.modelNav = { level: "list", filter: "all", defName: null, instanceId: null, drawer: false };
    }
    if (threeApi) threeApi.resize();
    uiTick();
  }

  function closePanel() {
    state.activeTool = null;
    if (threeApi) threeApi.resize();
    uiTick();
  }

  /* ================= 浏览模式 ================= */
  function enterViewMode(mode) {
    if (state.renderMode === "imported" && mode === "walk") {
      toast("展示模式不支持人视漫游", "已导入模型请使用拖拽/缩放浏览", "warn");
      return;
    }
    state.viewMode = mode;
    if (mode === "walk") {
      const r = state.scene.room;
      renderer.target = [r.width / 2, 1.55, r.length / 2];
      renderer.yaw = 90;
      renderer.pitch = 0;
      renderer.dist = 0.18;
      toast("已进入人视漫游", "W/A/S/D 移动，鼠标拖拽转头，滚轮缩放");
    } else {
      const r = state.scene.room;
      renderer.target = [r.width / 2, r.height * 0.72, r.length / 2];
      renderer.yaw = -34;
      renderer.pitch = -52;
      renderer.dist = Math.max(r.width, r.length) * 1.45;
      toast("已切换无人机悬浮视角", "拖拽旋转、滚轮缩放查看全屋");
    }
    log(`切换浏览模式：${mode === "walk" ? "人视漫游" : "无人机视角"}`);
    uiTick();
  }

  /* ================= 算量算价 ================= */
  function computeQTO() {
    const room = state.scene.room;
    const rows = [];
    const win = room.window, dr = room.door;
    const floorArea = room.length * room.width;
    const wallArea = Math.max(0, 2 * (room.length + room.width) * room.height - win.w * win.h - dr.w * dr.h);
    for (const [key, label] of [["floor", "地面"], ["wall", "墙面"], ["ceiling", "顶面"]]) {
      const comp = D.getComponent(state.scene.finishes[key]);
      const qty = key === "wall" ? wallArea : floorArea;
      rows.push({
        key: "f-" + key, label: `${comp.name}（${label}）`, spec: "按展开面积", unit: "㎡", qty,
        price: comp.cost.material + comp.cost.labor + comp.cost.transport, cost: comp.cost,
      });
    }
    state.scene.items.forEach((it) => {
      const comp = D.getComponent(it.componentId);
      if (comp.model.type === "finish") return;
      const size = D.getSize(comp, it.sizeSeries);
      let qty = 1, unit = comp.cost.unit;
      if (comp.cost.calc === "area") qty = Math.round(size.L * size.W * 100) / 100;
      if (comp.cost.calc === "length") qty = size.L;
      rows.push({
        key: it.id, label: `${comp.name}（${size.name}）`, spec: `${size.L.toFixed(2)}×${size.W.toFixed(2)}×${size.H.toFixed(2)}m`,
        unit, qty, price: comp.cost.material + comp.cost.labor + comp.cost.transport, cost: comp.cost,
      });
    });
    const totals = rows.reduce((acc, r) => {
      acc.material += Math.round(r.cost.material * r.qty);
      acc.labor += Math.round(r.cost.labor * r.qty);
      acc.transport += Math.round(r.cost.transport * r.qty);
      return acc;
    }, { material: 0, labor: 0, transport: 0 });
    totals.total = totals.material + totals.labor + totals.transport;
    return { rows, totals };
  }

  /* ================= 版本 ================= */
  function saveSnapshot(image, renderComment) {
    const v = state.scene.version;
    state.snapshots.push({
      version: v, time: nowTime(), operator: state.syncUser, status: state.scene.status,
      scene: D.clone(state.scene), image: image || null, renderComment: renderComment || null,
      changeSummary: v === 1 ? "初始版本" : `相对 v${v - 1} 有 ${countDiff(v - 1)} 处变更`,
    });
    state.scene.version = v + 1;
    log(`保存版本快照 v${v}`);
    sendSync({ type: "version", version: v, from: state.syncUser });
    uiTick();
    return v;
  }

  function countDiff(prevV) {
    const prev = state.snapshots.find((s) => s.version === prevV);
    if (!prev) return 0;
    const a = new Map(prev.scene.items.map((it) => [it.id, itemSignature(it)]));
    const b = new Map(state.scene.items.map((it) => [it.id, itemSignature(it)]));
    let n = 0;
    for (const [id, sig] of a) if (b.get(id) !== sig) n++;
    for (const [id] of b) if (!a.has(id)) n++;
    return n;
  }

  function itemSignature(it) {
    return `${it.componentId}|${it.sizeSeries}|${it.pos.x.toFixed(2)}|${it.pos.z.toFixed(2)}|${it.rotY}`;
  }

  function restoreSnapshot(s) {
    if (state.renderMode === "imported") backToBuiltin();
    state.scene = D.clone(s.scene);
    state.selectedId = null;
    state.selectedSurface = null;
    renderer.setScene(state.scene);
    buildLights();
    toast("已恢复到版本快照", `v${s.version}（${s.changeSummary}）`);
    log(`恢复版本 v${s.version}`);
    sendSync({ type: "restore", version: s.version, from: state.syncUser });
    refresh();
    uiTick();
  }

  function diffSnapshot(s) {
    const a = new Map(s.scene.items.map((it) => [it.id, itemSignature(it)]));
    const b = new Map(state.scene.items.map((it) => [it.id, itemSignature(it)]));
    const changed = [];
    for (const [id, sig] of a) {
      if (b.get(id) !== sig) changed.push(D.getComponent(D.findItem(s.scene, id).componentId).name);
    }
    for (const [id] of b) if (!a.has(id)) changed.push("新增构件");
    const msg = changed.length ? `与当前场景相比，v${s.version} 有 ${changed.length} 处差异：${[...new Set(changed)].join("、")}` : "与当前场景一致";
    message.info(msg, 4);
    log(`对比版本 v${s.version}：${changed.length} 处差异`);
  }

  function confirmSnapshot(s) {
    s.status = "confirmed";
    state.scene.status = "confirmed";
    toast("版本已确认", `v${s.version} 已标记为确认`);
    log(`确认版本 v${s.version}`, "李总（船东）");
    uiTick();
  }

  function confirmVersion() {
    state.scene.status = "confirmed";
    toast("版本已确认", "船东确认后，可一键输出二维图纸与算量算价清单");
    log("船东确认本版方案，状态 → 已确认", "李总（船东）");
    sendSync({ type: "confirm", from: state.syncUser });
    uiTick();
  }

  /* ================= 导入 ================= */
  function loadScene(key) {
    if (state.renderMode === "imported") backToBuiltin();
    toast("模型解析中…", `${key === "cabin" ? "标准客房" : "豪华套房"} · 解析 SU/Rhino 几何与材质`, "warn");
    setTimeout(() => {
      toast("格式转换完成", "已生成统一渲染适配模型 + 构件元数据索引", "warn");
      setTimeout(() => {
        state.scene = D.clone(D.scenes[key]);
        state.selectedId = null;
        state.selectedSurface = null;
        state.snapshots = [];
        state.renderShots = [];
        renderer.setScene(state.scene);
        buildLights();
        log(`导入场景：${state.scene.name}（${state.scene.ship}）`);
        toast("场景加载完成", state.scene.name);
        refresh();
        uiTick();
      }, 900);
    }, 900);
  }

  function importSceneJson(json) {
    if (state.renderMode === "imported") backToBuiltin();
    if (!json || !json.room || !Array.isArray(json.items)) {
      toast("场景结构不正确", "需要 { room, items, finishes } 字段", "err");
      return;
    }
    json.finishes = json.finishes || state.scene.finishes;
    json.items.forEach((it) => {
      if (!D.getComponent(it.componentId)) {
        const first = D.components.find((c) => c.cat !== "finish");
        it.componentId = first.id;
        it.sizeSeries = "M";
      }
      it.sizeSeries = it.sizeSeries || "M";
      it.pos = { x: it.pos.x, y: 0, z: it.pos.z };
    });
    state.scene = { ...D.clone(D.scenes.cabin), ...json, version: 1, status: "pending" };
    state.selectedId = null;
    state.selectedSurface = null;
    state.snapshots = [];
    renderer.setScene(state.scene);
    buildLights();
    log(`导入本地场景：${json.name || "未命名场景"}`);
    toast("本地场景导入成功", `${state.scene.items.length} 个构件已加载`);
    refresh();
    uiTick();
  }

  /* ================= 导出 ================= */
  function exportCSV() {
    const { rows } = computeQTO();
    const head = ["序号", "构件", "规格", "单位", "数量", "单价(元)", "合价(元)"];
    const lines = [head.join(",")];
    rows.forEach((r, i) => {
      lines.push([i + 1, `"${r.label}"`, `"${r.spec}"`, r.unit, r.qty, r.price, Math.round(r.price * r.qty * 100) / 100].join(","));
    });
    download(new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" }), `${state.scene.id}_算量算价清单.csv`);
    log("导出算量算价清单 CSV");
    toast("清单已导出", "CSV 文件已下载，可导入 Excel");
  }

  /* ================= 算量算价清单（Excel，导入模型模式） ================= */
  function exportQtoXlsx() {
    if (!threeApi || !state.importedComponents || !window.XLSX) {
      toast("请先加载模型", "导入 Test_001 后可导出算量算价清单", "warn");
      return;
    }
    const rows = [];
    const push = (...cells) => rows.push(cells);
    push("外高桥造船酒店内装项目 · 算量算价清单（POC 草拟数据）");
    push("模型：Test_001.glb", "导出时间：" + nowTime());
    push("");
    push("序号", "类别", "名称", "规格", "数量", "单位", "单价(元)", "合价(元)", "备注");

    const catalog = buildModelCatalog();
    const finish = buildFinishCatalog();
    const bboxOf = (group) => {
      group.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(group);
      const s = box.getSize(new THREE.Vector3());
      return { L: s.x * 1000, W: s.z * 1000, H: s.y * 1000 };
    };
    const floorAreaOf = (group) => {
      group.updateWorldMatrix(true, true);
      const v = new THREE.Vector3();
      const pts = [];
      group.traverse((o) => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        const attr = o.geometry.attributes.position;
        const step = Math.max(1, Math.floor(attr.count / 400));
        for (let n = 0; n < attr.count; n += step) {
          v.fromBufferAttribute(attr, n);
          v.applyMatrix4(o.matrixWorld);
          pts.push([v.x * 1000, v.z * 1000]);
        }
      });
      const hull = POC.dxf.convexHull2D(pts);
      let area = 0;
      for (let i = 0; i < hull.length; i++) {
        const a = hull[i], b = hull[(i + 1) % hull.length];
        area += a[0] * b[1] - b[0] * a[1];
      }
      return Math.abs(area) / 2 / 1e6;
    };

    let seq = 0, modelTotal = 0;
    const curCounts = {}, reps = {};
    for (const def of D.modelReplaceList) {
      const e = catalog.find((c) => c.key === def);
      if (!e) continue;
      for (const inst of e.instances) {
        const rep = state.importedModelReplacements[inst.instanceId];
        const lib = rep ? libModelById(rep.libId) : null;
        const cur = lib && lib.defName ? lib.defName : def;
        curCounts[cur] = (curCounts[cur] || 0) + 1;
        if (!reps[cur]) reps[cur] = rep && rep.group ? rep.group : inst.group;
      }
    }
    for (const def of D.modelReplaceList) {
      const lib = libModelByDef(def);
      const qty = curCounts[def] || 0;
      const size = reps[def] ? bboxOf(reps[def]) : null;
      const spec = size ? `${size.L.toFixed(0)}×${size.W.toFixed(0)}×${size.H.toFixed(0)} mm` : "—";
      const price = lib ? lib.price : 0;
      const amount = Math.round(price * qty);
      modelTotal += amount;
      seq++;
      push(seq, "模型", def, spec, qty, lib ? lib.unit : "件", price, amount, lib ? lib.desc : "");
    }
    push("", "模型小计", "", "", "", "", "", modelTotal, "");

    let finishTotal = 0;
    for (const def of D.materialReplaceList) {
      const e = finish.find((c) => c.defName === def);
      if (!e) continue;
      let area = 0, price = D.finishUnitPrice[def] || 0;
      const matNames = [];
      for (const inst of e.instances) {
        area += floorAreaOf(inst.group);
        const applied = state.importedInstanceMaterialApps[inst.instanceId];
        const g = applied ? (D.groundMaterials || []).find((x) => x.id === applied) : null;
        if (g) {
          price = g.price;
          if (matNames.indexOf(g.name) < 0) matNames.push(g.name);
        }
      }
      const s = e.instances.length ? bboxOf(e.instances[0].group) : null;
      const spec = s ? `${(s.L / 1000).toFixed(2)}×${(s.W / 1000).toFixed(2)} m` : "—";
      const amount = Math.round(area * price);
      finishTotal += amount;
      seq++;
      push(seq, "材质", def, spec, Math.round(area * 100) / 100, "㎡", price, amount, matNames.length ? "当前材质：" + matNames.join("、") : "默认材质");
    }
    push("", "材质小计", "", "", "", "", "", finishTotal, "");
    push("");
    push("", "合计", "", "", "", "", "", modelTotal + finishTotal, "");

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [{ wch: 6 }, { wch: 10 }, { wch: 34 }, { wch: 26 }, { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 12 }, { wch: 28 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "算量算价清单");
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    if (location.protocol === "http:" || location.protocol === "https:") {
      fetch("api/export-qto-save", { method: "POST", body: out })
        .then(() => log("算量算价清单已保存到导出文件目录"))
        .catch(() => {});
    }
    download(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "Test_001_算量算价清单.xlsx");
    log(`导出算量算价清单：模型 ${modelTotal} 元 + 材质 ${finishTotal} 元`);
    toast("清单已导出", "Test_001_算量算价清单.xlsx");
  }

  function exportQTO() {
    if (state.renderMode === "imported") return exportQtoXlsx();
    return exportCSV();
  }

  function exportPlanPng() {
    const cv = document.getElementById("planCanvas");
    if (!cv) return;
    const a = document.createElement("a");
    a.href = cv.toDataURL("image/png");
    a.download = `${state.scene.id}_平面布置图.png`;
    a.click();
    log("导出二维平面图 PNG");
    toast("二维图已导出", "PNG 已下载（生产环境输出 DWG）");
  }

  /* ================= CAD 平面图（浏览器生成 DXF） ================= */
  const PLAN_FLOOR_DEFS = ["墙顶地_地面_拼花地板", "墙顶地_地面_大理石"];
  const PLAN_SEAT_DEFS = ["家具_座椅组合_软垫椅子", "家具_桌椅组合_硬垫椅子", "家具_座椅组合_木质椅子"];

  function collectPlanData() {
    if (!threeApi || !state.importedComponents) return null;
    threeApi.gltfRoot.updateWorldMatrix(true, false);
    const v = new THREE.Vector3();
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
    const samplePts = (group, local) => {
      group.updateWorldMatrix(true, false);
      group.matrixWorld.decompose(pos, quat, new THREE.Vector3());
      const qInv = quat.clone().invert();
      const pts = [];
      group.traverse((o) => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        const attr = o.geometry.attributes.position;
        const step = Math.max(1, Math.floor(attr.count / 400));
        for (let n = 0; n < attr.count; n += step) {
          v.fromBufferAttribute(attr, n);
          if (local) v.applyMatrix4(o.matrixWorld).sub(pos).applyQuaternion(qInv);
          else v.applyMatrix4(o.matrixWorld);
          pts.push([v.x * 1000, v.z * 1000]);
        }
      });
      return POC.dxf.convexHull2D(pts);
    };
    const yawOf = (group) => {
      group.updateWorldMatrix(true, false);
      const q = new THREE.Quaternion();
      group.matrixWorld.decompose(new THREE.Vector3(), q, new THREE.Vector3());
      return new THREE.Euler().setFromQuaternion(q, "YXZ").y;
    };

    const floors = [];
    const finish = buildFinishCatalog();
    for (const def of PLAN_FLOOR_DEFS) {
      const e = finish.find((c) => c.defName === def);
      if (!e) continue;
      for (const inst of e.instances) {
        floors.push({ name: def, outline: samplePts(inst.group, false) });
      }
    }

    const blocks = [], inserts = [];
    const catalog = buildModelCatalog();
    const dwgBlocks = window.POC_DWG_BLOCKS || {};
    const SEAT_BLOCK_KEYS = {
      "家具_座椅组合_软垫椅子": "CHAIR-SOFT",
      "家具_桌椅组合_硬垫椅子": "CHAIR-HARD",
      "家具_座椅组合_木质椅子": "CHAIR-WOOD",
    };
    for (const def of PLAN_SEAT_DEFS) {
      const e = catalog.find((c) => c.key === def);
      if (!e || !e.instances.length) continue;
      const src = dwgBlocks[SEAT_BLOCK_KEYS[def]];
      if (src && Array.isArray(src.segs) && src.segs.length) {
        blocks.push({ name: def, segs: src.segs });
      } else {
        blocks.push({ name: def, outline: samplePts(e.instances[0].group, true) });
      }
      for (const inst of e.instances) {
        const rep = state.importedModelReplacements[inst.instanceId];
        let curGroup = inst.group;
        let curName = def;
        if (rep && rep.group) {
          curGroup = rep.group;
          const lib = libModelById(rep.libId);
          if (lib && SEAT_BLOCK_KEYS[lib.defName]) curName = lib.defName;
        }
        curGroup.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(curGroup);
        const center = box.getCenter(new THREE.Vector3());
        const yawDeg = (yawOf(curGroup) * 180) / Math.PI;
        const rot = (((180 - yawDeg) % 360) + 360) % 360;
        let x = center.x * 1000;
        let y = center.z * 1000;
        const blk = dwgBlocks[SEAT_BLOCK_KEYS[curName]];
        if (blk && blk.blockCenter) {
          const rad = (rot * Math.PI) / 180;
          const cr = Math.cos(rad), sr = Math.sin(rad);
          x -= blk.blockCenter[0] * cr - blk.blockCenter[1] * sr;
          y -= blk.blockCenter[0] * sr + blk.blockCenter[1] * cr;
        }
        inserts.push({
          block: curName,
          x,
          y,
          rot,
        });
      }
    }
    return { floors, blocks, inserts };
  }

  function exportPlanDxf() {
    if (state.renderMode !== "imported" || !threeApi || !state.importedComponents) {
      toast("请先加载模型", "导入 Test_001 后可导出 CAD 平面图", "warn");
      return;
    }
    try {
      const data = collectPlanData();
      if (!data || (!data.floors.length && !data.inserts.length)) {
        toast("无可用构件", "当前模型没有可导出的地面/家具构件", "warn");
        return;
      }
      const text = POC.dxf.buildPlanDXF(data);
      // 通过本地服务同时保存到 POC/演示/导出文件（file:// 下跳过，仅下载）
      if (location.protocol === "http:" || location.protocol === "https:") {
        fetch("api/export-dxf-save", { method: "POST", body: text })
          .then(() => log("CAD 平面图已保存到导出文件目录"))
          .catch(() => {});
      }
      download(new Blob([text], { type: "application/dxf" }), "Test_001_平面图.dxf");
      log(`导出 CAD 平面图：地面 ${data.floors.length} 块，家具 ${data.inserts.length} 个`);
      toast("CAD 平面图已生成", "Test_001_平面图.dxf");
    } catch (e) {
      toast("导出失败", e.message || String(e), "err");
    }
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function openPlan() {
    state.planOpen = true;
    uiTick();
    setTimeout(() => {
      const cv = document.getElementById("planCanvas");
      if (cv) POC.plan2d.draw(cv, state.scene);
    }, 120);
  }

  function closePlan() {
    state.planOpen = false;
    uiTick();
  }

  /* ================= Three.js 渲染后端（SketchUp 模型展示层） ================= */
  let threeApi = null;

  function kelvinRGB(kelvin) {
    const k = Math.max(1000, Math.min(12000, kelvin)) / 100;
    let r, g, b;
    if (k <= 66) {
      r = 255;
      g = Math.min(255, 99.47 * Math.log(k) - 161.12);
      b = k <= 19 ? 0 : Math.min(255, 138.52 * Math.log(k - 10) - 305.04);
    } else {
      r = Math.min(255, 329.7 * Math.pow(k - 60, -0.133));
      g = Math.min(255, 288.12 * Math.pow(k - 60, -0.1155));
      b = 255;
    }
    return { r: Math.max(0, Math.round(r)), g: Math.max(0, Math.round(g)), b: Math.max(0, Math.round(b)) };
  }

  function initThree() {
    if (threeApi) return threeApi;
    if (!THREE) { toast("Three.js 未加载", "请确认 POC/演示/lib/ 目录完整", "err"); return null; }
    const container = document.getElementById("viewport3d");
    if (!container) return null;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.domElement.id = "threeCanvas";
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;z-index:5;";
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xEEF2F7);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10000);
    camera.position.set(5, 4, 6);
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    const dir = new THREE.DirectionalLight(0xffffff, 1.0);
    dir.position.set(5, 10, 7);
    scene.add(ambient, dir);
    const gltfRoot = new THREE.Group();
    scene.add(gltfRoot);
    const raycaster = new THREE.Raycaster();
    raycaster.near = 0.05; // 跳过相机近处的退化命中（如正对相机的平板构件）
    const mouse = new THREE.Vector2();

    function fitCamera(obj) {
      const box = new THREE.Box3().setFromObject(obj);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.01);
      const dirVec = new THREE.Vector3(0.8, 0.6, 1).normalize();
      camera.position.copy(center).addScaledVector(dirVec, maxDim * 1.9);
      camera.near = Math.max(0.001, maxDim / 1000);
      camera.far = maxDim * 200;
      camera.updateProjectionMatrix();
      controls.target.copy(center);
      controls.update();
    }

    function applySceneCamera(preset) {
      if (!preset) return;
      camera.position.set(preset.eye[0], preset.eye[1], preset.eye[2]);
      camera.up.set(preset.up[0], preset.up[1], preset.up[2]);
      camera.fov = preset.fov || 50;
      camera.near = 0.01;
      camera.far = 1000;
      camera.updateProjectionMatrix();
      controls.target.set(preset.target[0], preset.target[1], preset.target[2]);
      controls.update();
    }

    function onPointer(e) {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(gltfRoot.children, true);
      if (!hits.length) { clearImportedSelection(); return; }
      const hit = hits[0].object;
      // 统一路由：沿父链找组件实例节点 → 按构件类型打开对应面板二级
      let node = hit;
      while (node && node !== gltfRoot && !node.userData.isComponent) node = node.parent;
      // 嵌套实例（如桌椅组合内部的 Circle/Table 子件）向上取最外层放置实例
      while (node && node.parent && node.parent !== gltfRoot && node.parent.userData.isComponent) node = node.parent;
      if (!node || node === gltfRoot || !node.userData.instanceId) {
        // 旧版平铺 GLB（无组件节点）：退回按节点名选择
        clearImportedHighlight();
        highlightImportedMeshes([hit]);
        state.importedSelection = { type: "node", name: hit.name || "未命名构件" };
        uiTick();
        return;
      }
      selectImportedComponent(node.userData.instanceId);
    }
    renderer.domElement.addEventListener("click", onPointer);

    function onResize() {
      const w = container.clientWidth || 1, h = container.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
    window.addEventListener("resize", onResize);
    onResize();

    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });

    threeApi = {
      renderer, scene, camera, controls, gltfRoot, ambient, dir,
      fitCamera, applySceneCamera, resize: onResize,
      dispose() {
        renderer.setAnimationLoop(null);
        window.removeEventListener("resize", onResize);
        renderer.domElement.removeEventListener("click", onPointer);
        controls.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      },
    };
    return threeApi;
  }

  function clearGltf() {
    if (!threeApi) return;
    threeApi.gltfRoot.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (m.map) m.map.dispose();
          if (m.normalMap) m.normalMap.dispose();
          if (m.roughnessMap) m.roughnessMap.dispose();
          if (m.metalnessMap) m.metalnessMap.dispose();
          m.dispose();
        });
      }
    });
    while (threeApi.gltfRoot.children.length) threeApi.gltfRoot.remove(threeApi.gltfRoot.children[0]);
    clearImportedHighlight();
    state.importedSelection = null;
    state.importedComponents = null;
    state.importedMaterialMeshes = null;
    state.importedReplacements = {};
    state.importedHidden = {};
    state.importedMaterialApps = {};
    state.finishCatalog = null;
    state.finishAreas = {};
    state.thumbCache.clear();
    state.importedInstanceMaterialApps = {};
    state.finishNav = { level: "list", filter: "all", defName: null, instanceId: null, drawer: false };
    state.modelCatalog = null;
    state.modelNav = { level: "list", filter: "all", defName: null, instanceId: null, drawer: false };
    state.libModelCache = {};
    state.libStatus = {};
    state.importedModelReplacements = {};
  }

  function importGlb(arrayBuffer, fileName, opts) {
    if (!/\.glb$/i.test(fileName || "")) {
      toast("仅支持 .glb 文件", "请使用 SketchUp 导出 glTF(.glb) 格式", "err");
      return;
    }
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length < 4 || bytes[0] !== 0x67 || bytes[1] !== 0x6c || bytes[2] !== 0x54 || bytes[3] !== 0x46) {
      toast("GLB 解析失败", "文件不是有效的 glTF 二进制(.glb)", "err");
      return;
    }
    const api = initThree();
    if (!api) return;
    const o = opts || {};
    const isT001 = isTest001(fileName);
    const preset = o.camera || (isT001 ? SU_TEST001_CAMERA : null);
    const scale = o.scale !== undefined ? o.scale : (isT001 ? SU_TEST001_SCALE : 1);
    bootPending = false;
    clearGltf();
    state.renderMode = "imported";
    state.importedModel = { name: fileName, bytes: arrayBuffer.byteLength, nodes: 0 };
    state.importedSelection = null;
    state.importedScene = preset ? preset.scene : null;
    state.viewMode = "drone";
    uiTick();
    toast("正在加载 SketchUp 模型…", isT001 ? `${fileName}（将套用起始视角：${preset.scene}）` : fileName, "warn");
    const loader = new THREE.GLTFLoader();
    try {
      loader.parse(arrayBuffer, "", (gltf) => {
        api.gltfRoot.add(gltf.scene);
        if (scale !== 1) api.gltfRoot.scale.setScalar(scale);
        postProcessImportedScene(gltf.scene);
        state.finishCatalog = null;
        state.finishAreas = {};
        state.thumbCache.clear();
        state.importedInstanceMaterialApps = {};
        state.finishNav = { level: "list", filter: "all", defName: null, instanceId: null, drawer: false };
        state.modelCatalog = null;
        state.modelNav = { level: "list", filter: "all", defName: null, instanceId: null, drawer: false };
        state.libModelCache = {};
        state.libStatus = {};
        state.importedModelReplacements = {};
        if (preset) {
          api.applySceneCamera(preset);
          state.importedScene = preset.scene;
        } else {
          api.fitCamera(api.gltfRoot);
        }
        const count = (() => {
          let n = 0;
          gltf.scene.traverse(() => n++);
          return n;
        })();
        state.importedModel = { name: fileName, bytes: arrayBuffer.byteLength, nodes: count };
        toast("SketchUp 模型加载完成", `${fileName}（展示模式）`);
        log(`导入 SketchUp 模型：${fileName}`);
        if (isT001 && arrayBuffer.byteLength > 50 * 1024 * 1024
            && location.protocol !== "http:" && location.protocol !== "https:") {
          cacheTest001IfNeeded(arrayBuffer);
        }
        api.resize();
        uiTick();
      }, () => {
        toast("GLB 解析失败", "文件可能损坏或格式不正确", "err");
        backToBuiltin();
      });
    } catch (e) {
      toast("GLB 解析失败", "文件可能损坏或格式不正确", "err");
      backToBuiltin();
    }
  }

  function backToBuiltin() {
    if (threeApi) {
      threeApi.dispose();
      threeApi = null;
    }
    state.renderMode = "builtin";
    state.importedModel = null;
    state.importedSelection = null;
    state.importedScene = null;
    state.importedComponents = null;
    state.importedMaterialMeshes = null;
    state.importedReplacements = {};
    state.importedHidden = {};
    state.importedMaterialApps = {};
    state.viewMode = "drone";
    if (renderer) { renderer._resize(); renderer.update(); }
    log("返回内置示例场景");
    uiTick();
  }

  function applyThreeLights() {
    if (!threeApi) return;
    const amb = state.lights.ambient;
    const rgb = kelvinRGB(amb.kelvin);
    const color = new THREE.Color(rgb.r / 255, rgb.g / 255, rgb.b / 255);
    const k = amb.on ? Math.min(1, amb.lux / 500) : 0;
    threeApi.ambient.intensity = 0.15 + 0.75 * k;
    threeApi.dir.intensity = 0.35 + 0.9 * k;
    threeApi.ambient.color.copy(color);
    threeApi.dir.color.copy(color);
  }

  function captureActiveCanvas() {
    if (state.renderMode === "imported" && threeApi) return threeApi.renderer.domElement.toDataURL("image/png");
    return renderer.canvas.toDataURL("image/png");
  }

  /* ================= 渲染刷新 ================= */
  function refresh() {
    if (!renderer) return;
    renderer._rebuild();
    if (state.planOpen) {
      const cv = document.getElementById("planCanvas");
      if (cv) POC.plan2d.draw(cv, state.scene);
    }
  }

  /* ================= 3D 交互 ================= */
  function showBubble(id, mx, my) {
    if (!id) { state.hoverBubble = null; uiTick(); return; }
    let bubble = null;
    if (id.startsWith("__")) {
      const surface = id.slice(2);
      const names = { floor: "地面", wall: "墙面", ceiling: "顶面" };
      const comp = D.getComponent(state.scene.finishes[surface]);
      bubble = {
        name: `${names[surface]} · ${comp.name}`,
        sub: "点击可在“墙顶地”面板中替换材料或添加评论",
        rule: null, x: mx, y: my,
      };
    } else {
      const it = D.findItem(state.scene, id);
      if (!it) { state.hoverBubble = null; uiTick(); return; }
      const comp = D.getComponent(it.componentId);
      const size = D.getSize(comp, it.sizeSeries);
      const vr = validateItem(it, state.scene.room);
      bubble = {
        name: `${comp.icon} ${comp.name}`,
        sub: `${comp.sub} · ${size.name} · ${fmtMoney(comp.cost.material + comp.cost.labor + comp.cost.transport)}`,
        rule: vr.status === "ok" ? "✓ 规则校验通过" : `${vr.messages.length} 条规则提示`,
        ruleCls: vr.status === "ok" ? "ok" : vr.status,
        x: mx, y: my,
      };
    }
    state.hoverBubble = bubble;
    uiTick();
  }

  function initCore() {
    if (coreReady) return;
    coreReady = true;
    const canvas = document.getElementById("glCanvas");
    renderer = new POC.Renderer(canvas);
    renderer.setScene(state.scene);

    renderer.onPick = (id) => {
      if (id && id.startsWith("__")) {
        const surface = id.slice(2);
        state.selectedId = null;
        state.selectedSurface = surface;
        renderer.select(null);
        renderer.setSelectedSurface(surface);
        openTool("finish", true);
        sendSync({ type: "selectSurface", surface, from: state.syncUser });
      } else {
        state.selectedId = id;
        state.selectedSurface = null;
        renderer.select(id);
        renderer.setSelectedSurface(null);
        if (id) openTool("component", true);
        sendSync({ type: "select", itemId: id, from: state.syncUser });
      }
    };
    renderer.onHover = (id, mx, my) => showBubble(id, mx, my);
    renderer.onMove = (itemId, hit) => {
      const it = D.findItem(state.scene, itemId);
      if (!it) return;
      const comp = D.getComponent(it.componentId);
      const fp = footprint(it);
      it.pos.x = Math.max(fp.hx - 0.06, Math.min(state.scene.room.width - fp.hx + 0.06, hit[0]));
      it.pos.z = Math.max(fp.hz - 0.06, Math.min(state.scene.room.length - fp.hz + 0.06, hit[2]));
      renderer._rebuild();
    };

    canvas.addEventListener("mousedown", (e) => renderer.onMouseDown(e));
    canvas.addEventListener("mousemove", (e) => renderer.onMouseMove(e));
    canvas.addEventListener("mouseup", (e) => renderer.onMouseUp(e));
    canvas.addEventListener("mouseleave", () => { state.hoverBubble = null; uiTick(); });
    canvas.addEventListener("wheel", (e) => renderer.onWheel(e), { passive: false });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        state.keys.add(k);
        if (state.viewMode === "walk") e.preventDefault();
      }
      if (e.key === "Escape") closePanel();
    });
    window.addEventListener("keyup", (e) => state.keys.delete(e.key.toLowerCase()));

    if (bc) bc.onmessage = (e) => {
      const m = e.data;
      if (!m || m.sid === state.sid) return;
      if (m.type === "select") {
        state.selectedId = m.itemId;
        renderer.select(m.itemId);
        renderer.setSelectedSurface(null);
      } else if (m.type === "selectSurface") {
        state.selectedSurface = m.surface;
        renderer.select(null);
        renderer.setSelectedSurface(m.surface);
      } else if (m.type === "replace") {
        const it = D.findItem(state.scene, m.itemId);
        if (it) {
          it.componentId = m.componentId;
          it.sizeSeries = m.sizeSeries;
          it.texture = null;
          snapToWall(it);
          refresh();
        }
      } else if (m.type === "remove") {
        state.scene.items = state.scene.items.filter((x) => x.id !== m.itemId);
        refresh();
      } else if (m.type === "finish") {
        state.scene.finishes[m.target] = m.id;
        refresh();
      } else if (m.type === "restore") {
        const s = state.snapshots.find((x) => x.version === m.version);
        if (s) restoreSnapshot(s);
      } else if (m.type === "comment") {
        state.comments.push({ target: m.target, user: m.from, time: nowTime(), text: m.text });
      } else if (m.type === "light") {
        setLight(m.id, m.field, m.value);
      } else if (m.type === "version" || m.type === "confirm") {
        log(`收到协作消息：${m.type === "version" ? "对方保存版本 v" + m.version : "对方确认版本"}`, m.from);
      }
      uiTick();
    };

    buildLights();
    log(`已加载场景：${state.scene.name}`, "系统");
    log("李总（船东）加入会议", "系统");
    refresh();
    uiTick();

    let last = performance.now();
    function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (state.renderMode !== "imported") {
        if (state.viewMode === "walk") updateWalk(dt);
        renderer.update();
      }
      requestAnimationFrame(loop);
    }
    loop(performance.now());
  }

  function updateWalk(dt) {
    const yaw = (renderer.yaw * Math.PI) / 180;
    const fwd = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    let dx = 0, dz = 0;
    if (state.keys.has("w") || state.keys.has("arrowup")) { dx += fwd[0]; dz += fwd[2]; }
    if (state.keys.has("s") || state.keys.has("arrowdown")) { dx -= fwd[0]; dz -= fwd[2]; }
    if (state.keys.has("d") || state.keys.has("arrowright")) { dx += right[0]; dz += right[2]; }
    if (state.keys.has("a") || state.keys.has("arrowleft")) { dx -= right[0]; dz -= right[2]; }
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const speed = 1.6 * dt;
    const r = state.scene.room;
    renderer.target[0] = Math.max(0.35, Math.min(r.width - 0.35, renderer.target[0] + (dx / len) * speed));
    renderer.target[2] = Math.max(0.35, Math.min(r.length - 0.35, renderer.target[2] + (dz / len) * speed));
  }

  /* ================= React UI ================= */
  function CommentList({ target, placeholder }) {
    const [text, setText] = useState("");
    const list = commentsFor(target);
    return h("div", {},
      list.map((c) => h(Comment, {
        key: `${c.time}-${c.user}-${c.text}`,
        author: c.user,
        datetime: c.time,
        content: h("p", { style: { margin: 0, fontSize: 13, color: "#4E5969" } }, c.text),
        style: { padding: "4px 0" },
      })),
      h(Space, { style: { width: "100%", marginTop: 8 } },
        h(Input, {
          size: "small", placeholder, value: text,
          onChange: (e) => setText(e.target.value),
          onPressEnter: () => { addComment(target, text); setText(""); },
        }),
        h(Button, { size: "small", type: "primary", onClick: () => { addComment(target, text); setText(""); } }, "发送")
      )
    );
  }

  function FilePanel() {
    const readJson = (file) => {
      const rd = new FileReader();
      rd.onload = () => {
        try { importSceneJson(JSON.parse(rd.result)); } catch { toast("场景文件解析失败", "请提供符合 POC 场景结构的 JSON", "err"); }
      };
      rd.readAsText(file);
    };
    const versions = [...state.snapshots].reverse();
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
      h(Card, { size: "small", title: "导入模型" },
        h(Space, { direction: "vertical", style: { width: "100%" } },
          h(Button, { block: true, icon: h(I.HomeOutlined), onClick: () => loadScene("cabin") }, "标准邮轮客房（双人舱）— A-301"),
          h(Button, { block: true, icon: h(I.HomeOutlined), onClick: () => loadScene("suite") }, "豪华套房（带卫浴）— B-202"),
          h(Upload, {
            showUploadList: false,
            customRequest: ({ file, onSuccess }) => { readJson(file); onSuccess && onSuccess(); },
          }, h(Button, { block: true, icon: h(I.UploadOutlined) }, "导入本地场景 JSON"))
          ,
          h(Upload, {
            className: "glb-upload",
            showUploadList: false,
            accept: ".glb",
            customRequest: ({ file, onSuccess }) => {
              const rd = new FileReader();
              rd.onload = () => { importGlb(rd.result, file.name); onSuccess && onSuccess(); };
              rd.readAsArrayBuffer(file);
            },
          }, h(Button, { block: true, icon: h(I.ImportOutlined), type: "primary" }, "导入 SketchUp 模型(.glb)")),
          h(Upload, {
            className: "t001-upload",
            showUploadList: false,
            accept: ".glb",
            customRequest: ({ file, onSuccess }) => {
              const rd = new FileReader();
              rd.onload = () => { importGlb(rd.result, file.name); onSuccess && onSuccess(); };
              rd.readAsArrayBuffer(file);
            },
          }, h(Button, { block: true, icon: h(I.PictureOutlined) }, "预置：Test_001（效果图角度）")),
          h("div", { style: { fontSize: 12, color: "#86909C", lineHeight: 1.5 } },
            "预置模型请选择 POC/演示/models/Test_001.glb，加载后自动套用 SU 场景「效果图角度」作为起始视角。")
        )
      ),
      h(Card, { size: "small", title: "版本管理" },
        h(Space, { style: { marginBottom: 12 } },
          h(Button, { type: "primary", icon: h(I.SaveOutlined), onClick: () => saveSnapshot() }, "保存快照"),
          h(Button, { icon: h(I.CheckCircleOutlined), onClick: confirmVersion }, "确认版本")
        ),
        versions.length === 0
          ? h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "暂无版本快照" })
          : versions.map((s) => h(Card, {
            key: s.version, size: "small",
            style: { marginBottom: 8, background: "#FAFAFA" },
            title: h(Space, { size: 8 },
              h("span", null, `v${s.version}`),
              h(Tag, { color: s.status === "confirmed" ? "green" : "orange" }, s.status === "confirmed" ? "已确认" : "待确认"),
              s.image ? h(Tooltip, { title: "含渲染截图" }, h(I.PictureOutlined)) : null
            ),
            extra: h(Space, { size: 4 },
              h(Button, { size: "small", onClick: () => restoreSnapshot(s) }, "恢复"),
              h(Button, { size: "small", onClick: () => diffSnapshot(s) }, "对比"),
              h(Button, { size: "small", type: "primary", ghost: true, onClick: () => confirmSnapshot(s) }, "确认")
            ),
          },
            h("div", { style: { fontSize: 12, color: "#86909C" } },
              `${s.time} · ${s.operator} · ${s.changeSummary}`,
              s.image ? h("img", { src: s.image, style: { width: "100%", marginTop: 8, borderRadius: 4, maxHeight: 120, objectFit: "cover" } }) : null,
              s.renderComment ? h("div", { style: { marginTop: 6, color: "#4E5969" } }, `评论：${s.renderComment}`) : null
            )
          ))
      ),
      h(Card, { size: "small", title: "操作历史" },
        h(Timeline, { style: { marginTop: 8 } },
          state.logs.slice(0, 20).map((l, i) => h(Timeline.Item, { key: i, color: i === 0 ? "blue" : "gray" },
            h("span", { style: { fontSize: 12 } }, h("b", { style: { color: "#4E5969" } }, `${l.user}：`), l.text, h("span", { style: { color: "#86909C", marginLeft: 8 } }, l.time))
          ))
        )
      )
    );
  }

  function ViewPanel() {
    const walk = state.viewMode === "walk";
    const imported = state.renderMode === "imported";
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
      h(Card, { size: "small", title: "浏览模式" },
        h(Radio.Group, {
          value: state.viewMode, optionType: "button", buttonStyle: "solid",
          onChange: (e) => enterViewMode(e.target.value),
        },
          h(Radio.Button, { value: "walk", disabled: imported }, "人视漫游"),
          h(Radio.Button, { value: "drone" }, "无人机视角")
        ),
        h(Space, { style: { marginTop: 12, width: "100%", justifyContent: "space-between" } },
          h(Button, {
            icon: h(I.ReloadOutlined),
            onClick: () => {
              if (imported && threeApi) threeApi.fitCamera(threeApi.gltfRoot);
              else renderer.setPreset("reset");
            },
          }, "重置视角"),
          h(Space, { size: 8 },
            h("span", { style: { fontSize: 13, color: "#4E5969" } }, "显示构件标签"),
            h(Switch, { checked: renderer.showLabels, onChange: (v) => { renderer.setShowLabels(v); uiTick(); } })
          )
        )
      ),
      h(Alert, {
        type: "info", showIcon: true,
        message: walk ? "漫游操作" : "视角操作",
        description: imported
          ? "已导入模型使用拖拽旋转、滚轮缩放、右键/Shift 平移（Orbit 控制）"
          : walk
          ? "W/A/S/D 键移动 · 鼠标拖拽转头 · 滚轮缩放"
          : "鼠标拖拽旋转 · 滚轮缩放 · Shift+拖拽平移",
      }),
      imported
        ? h(Alert, { type: "warning", showIcon: true, message: "展示模式", description: "已导入 SketchUp 模型为整体展示，不参与构件替换与算量；点选模型节点可查看名称。" })
        : null,
      h(Alert, { type: "success", showIcon: true, message: "3D 场景中点击构件 / 墙面 / 地面 / 顶面可选中并自动弹出对应面板" })
    );
  }

  function FinishPanel() {
    const imported = state.renderMode === "imported";
    const selId = state.importedSelection && state.importedSelection.type === "component" ? state.importedSelection.instanceId : null;
    const finishNav = state.finishNav || { level: "list", filter: "all", defName: null, instanceId: null, drawer: false };
    useEffect(() => {
      if (!selId) return;
      const card = document.querySelector(".panel-scroll .pl-card.selected");
      if (card) card.scrollIntoView({ block: "nearest" });
    }, [selId, finishNav.level, finishNav.defName]);
    if (imported) {
      const nav = finishNav;
      const catalog = buildFinishCatalog();
      const FILTERS = [
        { key: "all", label: "全部" },
        { key: "wall", label: "墙面" },
        { key: "floor", label: "地面" },
        { key: "ceiling", label: "顶棚" },
      ];
      const backToList = (filter) => {
        state.finishNav = { level: "list", filter: filter || "all", defName: null, instanceId: null, drawer: false };
        uiTick();
      };
      const panelBody =
        nav.level !== "detail"
          ? h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
              h(Radio.Group, {
                size: "small", value: nav.filter,
                onChange: (e) => { state.finishNav = { ...state.finishNav, filter: e.target.value }; uiTick(); },
                style: { display: "flex", width: "100%" },
              },
                FILTERS.map((f) => h(Radio.Button, { key: f.key, value: f.key, style: { flex: 1, textAlign: "center" } }, f.label))
              ),
              catalog.length === 0
                ? h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "当前模型暂无墙顶地构件" })
                : h("div", { style: { display: "flex", flexDirection: "column", gap: 10 } },
                    catalog
                      .filter((c) => nav.filter === "all" || c.category === nav.filter)
                      .map((c) => {
                        const replacedCount = c.instances.filter((x) => state.importedInstanceMaterialApps[x.instanceId]).length;
                        return h(Card, {
                          key: c.defName, size: "small", hoverable: true, className: "pl-card",
                          onClick: () => openFinishDetail(c.defName),
                          style: { cursor: "pointer" },
                        },
                          h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
                            h(FinishImage, { defName: c.defName, width: 88, height: 66, thumbGroup: c.instances[0].group, thumbKey: `def:${c.defName}` }),
                            h("div", { style: { flex: 1, minWidth: 0 } },
                              h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
                                h("span", { style: { fontWeight: 600, fontSize: 13, color: "#1D2129", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, c.defName),
                                c.replaceable
                                  ? h(Tag, { color: "blue", style: { flex: "none" } }, "可替换")
                                  : h(Tag, { style: { flex: "none" } }, "暂不替换")
                              ),
                              h("div", { style: { fontSize: 12, color: "#4E5969", marginTop: 4 } },
                                `${finishCategoryName(c.category)} · ${c.instances.length} 个实例${replacedCount ? ` · ${replacedCount} 个已替换` : ""}`),
                              h("div", { style: { fontSize: 12, color: "#86909C" } },
                                `面积总计：${c.totalArea.toFixed(1)}㎡ · 单价：${c.unitPrice ? fmtMoney(c.unitPrice) + "/㎡" : "—"}`)
                            )
                          )
                        );
                      })
                  )
            )
          : (() => {
              const def = catalog.find((c) => c.defName === nav.defName);
              if (!def) { backToList(); return null; }
              return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
                h("div", { style: { display: "flex", alignItems: "center", gap: 6 } },
                  h(Button, { size: "small", type: "text", icon: h(I.ArrowLeftOutlined), onClick: () => backToList(nav.filter) }, "返回"),
                  h("span", { style: { fontSize: 12, color: "#86909C", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                    `${finishCategoryName(def.category)} / ${def.defName}`)
                ),
                h(Card, { size: "small", className: "pl-card" },
                  h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
                    h(FinishImage, { defName: def.defName, width: 72, height: 54, thumbGroup: def.instances[0].group, thumbKey: `def:${def.defName}` }),
                    h("div", { style: { flex: 1, minWidth: 0 } },
                      h("div", { style: { fontWeight: 600, fontSize: 13, color: "#1D2129" } }, def.defName),
                      h("div", { style: { fontSize: 12, color: "#86909C" } },
                        `${finishCategoryName(def.category)} · ${def.instances.length} 个实例`),
                      h("div", { style: { fontSize: 12, color: "#4E5969" } },
                        def.replaceable ? `单价：${fmtMoney(def.unitPrice)}/㎡` : "POC 阶段暂不替换")
                    )
                  )
                ),
                h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, `同名实例（${def.instances.length}）`),
                def.instances.map((inst, i) => {
                  const applied = state.importedInstanceMaterialApps[inst.instanceId];
                  const appliedMat = applied && D.groundMaterials.find((g) => g.id === applied);
                  const area = state.finishAreas[inst.instanceId] || 0;
                  const cardSel = selId === inst.instanceId;
                  return h(Card, {
                    key: inst.instanceId, size: "small", className: "pl-card" + (cardSel ? " selected" : ""),
                    id: `inst-card-${inst.instanceId}`, style: { marginBottom: 0 },
                  },
                    h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
                      h(FinishImage, { defName: def.defName, instanceId: inst.instanceId, width: 60, height: 45, thumbGroup: inst.group, thumbKey: `inst:${inst.instanceId}` }),
                      h("div", { style: { flex: 1, minWidth: 0 } },
                        h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } },
                          `实例 ${i + 1}/${def.instances.length}`,
                          appliedMat ? h(Tag, { color: "green", style: { marginLeft: 6 } }, `已替换：${appliedMat.name}`) : null
                        ),
                        h("div", { style: { fontSize: 12, color: "#4E5969" } },
                          `面积：${area.toFixed(1)}㎡ · 单价：${def.unitPrice ? fmtMoney(def.unitPrice) + "/㎡" : "—"}`),
                        h("div", { style: { fontSize: 12, color: "#86909C" } }, `实例名：${inst.name}`)
                      ),
                      h("div", { style: { display: "flex", flexDirection: "column", gap: 6, flex: "none" } },
                        h(Button, {
                          size: "small", type: applied ? "default" : "primary", disabled: !def.replaceable,
                          onClick: () => openFinishDrawer(inst.instanceId),
                        }, applied ? "换一个" : "替换"),
                        applied ? h(Button, { size: "small", onClick: () => restoreInstanceMaterialTexture(inst.instanceId) }, "恢复") : null
                      )
                    )
                  );
                }),
                def.replaceable
                  ? null
                  : h(Alert, { type: "warning", showIcon: true, message: "该构件不在 POC 材质替换范围内", description: "材质替换仅针对《材质替换列表.txt》中的构件。" })
              );
            })();
      return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
        panelBody,
        h(Drawer, {
          title: nav.defName ? `选择地面材质 · ${nav.defName}` : "选择地面材质",
          placement: "right", width: 336, open: !!nav.drawer,
          onClose: () => { state.finishNav = { ...state.finishNav, drawer: false }; uiTick(); },
        },
          h("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 } },
            D.groundMaterials.map((g) => {
              const active = nav.instanceId && state.importedInstanceMaterialApps[nav.instanceId] === g.id;
              return h("div", {
                key: g.id,
                "data-material-id": g.id,
                onClick: () => doReplace(nav.instanceId, g.id),
                style: {
                  cursor: "pointer", background: "#FFFFFF",
                  border: active ? "1px solid #1890FF" : "1px solid #E5E6EB",
                  borderRadius: 4, padding: 6, boxShadow: "0 1px 4px rgba(0,0,0,0.04)",
                },
              },
                h("img", { src: g.img || g.file, alt: g.name, style: { width: "100%", height: 74, objectFit: "cover", borderRadius: 3, display: "block", background: "#F0F2F5" } }),
                h("div", { style: { fontSize: 12, fontWeight: 600, color: "#1D2129", marginTop: 6 } }, g.name),
                h("div", { style: { fontSize: 11, color: "#86909C" } }, g.desc),
                h("div", { style: { fontSize: 12, color: active ? "#1890FF" : "#4E5969", marginTop: 2 } }, `${fmtMoney(g.price)}/㎡`)
              );
            })
          )
        )
      );
    }
    const keys = [
      ["floor", "地面", "⬜"],
      ["wall", "墙面", "🧱"],
      ["ceiling", "顶面", "⬆️"],
    ];
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
      keys.map(([key, name, icon]) => {
        const cur = D.getComponent(state.scene.finishes[key]);
        const alts = D.components.filter((c) => c.cat === "finish" && c.model.applyTo === key);
        const sel = state.selectedSurface === key;
        return h(Card, {
          key, size: "small",
          className: sel ? "surface-card selected" : "surface-card",
          title: h(Space, { size: 6 }, h("span", null, icon), h("span", null, `${name} · ${cur.name}`)),
          extra: h(Tag, { color: "blue" }, `${fmtMoney(cur.cost.material + cur.cost.labor + cur.cost.transport)}/㎡`),
        },
          h("div", { style: { fontSize: 12, color: "#86909C", marginBottom: 8 } },
            `贴图：${D.texLibrary[cur.model.tex].name} · 当前做法：${cur.name}`),
          h(Radio.Group, {
            value: cur.id,
            onChange: (e) => applyFinish(D.getComponent(e.target.value)),
            style: { width: "100%", marginBottom: 12 },
          },
            alts.map((c) => h(Radio.Button, { key: c.id, value: c.id, style: { width: "33.33%", textAlign: "center" } }, c.name))
          ),
          h(CommentList, { target: `surface:${key}`, placeholder: `给“${name}”添加评论…` })
        );
      })
    );
  }

  function ComponentPanel() {
    const imported = state.renderMode === "imported";
    const selId = state.importedSelection && state.importedSelection.type === "component" ? state.importedSelection.instanceId : null;
    const modelNav = state.modelNav || { level: "list", filter: "all", defName: null, instanceId: null, drawer: false };
    useEffect(() => {
      if (!selId) return;
      const card = document.querySelector(".panel-scroll .pl-card.selected");
      if (card) card.scrollIntoView({ block: "nearest" });
    }, [selId, modelNav.level, modelNav.defName]);
    if (imported) {
      const nav = modelNav;
      const catalog = buildModelCatalog();
      const FILTERS = [
        { key: "all", label: "全部" },
        { key: "seat", label: "座椅组合" },
        { key: "lamp", label: "灯具" },
        { key: "cabinet", label: "柜子" },
      ];
      const backToList = (filter) => {
        state.modelNav = { level: "list", filter: filter || "all", defName: null, instanceId: null, drawer: false };
        uiTick();
      };
      const panelBody =
        nav.level !== "detail"
          ? h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
              h(Radio.Group, {
                size: "small", value: nav.filter,
                onChange: (e) => { state.modelNav = { ...state.modelNav, filter: e.target.value }; uiTick(); },
                style: { display: "flex", width: "100%" },
              },
                FILTERS.map((f) => h(Radio.Button, { key: f.key, value: f.key, style: { flex: 1, textAlign: "center" } }, f.label))
              ),
              catalog.length === 0
                ? h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "当前模型暂无家具构件" })
                : h("div", { style: { display: "flex", flexDirection: "column", gap: 10 } },
                    catalog
                      .filter((c) => nav.filter === "all" || c.cat === nav.filter)
                      .map((c) => {
                        const replacedCount = c.instances.filter((x) => state.importedModelReplacements[x.instanceId]).length;
                        return h(Card, {
                          key: c.key, size: "small", hoverable: true, className: "pl-card",
                          onClick: () => openModelDetail(c.key),
                          style: { cursor: "pointer" },
                        },
                          h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
                            h(ModelImage, { src: c.thumb, width: 88, height: 66 }),
                            h("div", { style: { flex: 1, minWidth: 0 } },
                              h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
                                h("span", { style: { fontWeight: 600, fontSize: 13, color: "#1D2129", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, c.displayName),
                                c.replaceable
                                  ? h(Tag, { color: "blue", style: { flex: "none" } }, "可替换")
                                  : h(Tag, { style: { flex: "none" } }, "虚拟组件")
                              ),
                              h("div", { style: { fontSize: 12, color: "#4E5969", marginTop: 4 } },
                                c.replaceable
                                  ? (replacedCount ? `${replacedCount} 个已替换` : "可替换")
                                  : `${c.defs.length} 种定义 · 共 ${c.totalCount} 件`),
                              h("div", { style: { fontSize: 12, color: "#86909C" } },
                                `数量总计：${c.totalCount} 件${c.unitPrice ? ` · 单价：${fmtMoney(c.unitPrice)}/件` : ""}`)
                            )
                          )
                        );
                      })
                  )
            )
          : (() => {
              const entry = catalog.find((c) => c.key === nav.defName);
              if (!entry) { backToList(); return null; }
              return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
                h("div", { style: { display: "flex", alignItems: "center", gap: 6 } },
                  h(Button, { size: "small", type: "text", icon: h(I.ArrowLeftOutlined), onClick: () => backToList(nav.filter) }, "返回"),
                  h("span", { style: { fontSize: 12, color: "#86909C", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                    `${modelCategoryName(entry.cat)} / ${entry.displayName}`)
                ),
                h(Card, { size: "small", className: "pl-card" },
                  h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
                    h(ModelImage, { src: entry.thumb, width: 72, height: 54 }),
                    h("div", { style: { flex: 1, minWidth: 0 } },
                      h("div", { style: { fontWeight: 600, fontSize: 13, color: "#1D2129" } }, entry.displayName),
                      h("div", { style: { fontSize: 12, color: "#86909C" } },
                        `${modelCategoryName(entry.cat)} · ${entry.totalCount} 个实例`),
                      h("div", { style: { fontSize: 12, color: "#4E5969" } },
                        entry.replaceable ? `单价：${fmtMoney(entry.unitPrice)}/件` : "POC 阶段虚拟组件暂不替换")
                    )
                  )
                ),
                h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } },
                  entry.replaceable ? `同名实例（${entry.instances.length}）` : "虚拟组件说明"),
                entry.replaceable
                  ? entry.instances.map((inst, i) => {
                      const replaced = state.importedModelReplacements[inst.instanceId];
                      const replacedLib = replaced && libModelById(replaced.libId);
                      const cardSel = selId === inst.instanceId;
                      return h(Card, {
                        key: inst.instanceId, size: "small", className: "pl-card" + (cardSel ? " selected" : ""),
                        id: `inst-card-${inst.instanceId}`, style: { marginBottom: 0 },
                      },
                        h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
                          h(ModelImage, { src: entry.thumb, width: 60, height: 45 }),
                          h("div", { style: { flex: 1, minWidth: 0 } },
                            h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } },
                              `实例 ${i + 1}/${entry.instances.length}`,
                              replacedLib ? h(Tag, { color: "green", style: { marginLeft: 6 } }, `已替换：${replacedLib.name}`) : null
                            ),
                            h("div", { style: { fontSize: 12, color: "#4E5969" } }, `单价：${fmtMoney(entry.unitPrice)}/件`),
                            h("div", { style: { fontSize: 12, color: "#86909C" } }, `实例名：${inst.name}`)
                          ),
                          h("div", { style: { display: "flex", flexDirection: "column", gap: 6, flex: "none" } },
                            h(Button, {
                              size: "small", type: replaced ? "default" : "primary",
                              onClick: () => openModelDrawer(inst.instanceId),
                            }, replaced ? "换一个" : "替换"),
                            replaced ? h(Button, { size: "small", onClick: () => restoreImportedModel(inst.instanceId) }, "恢复") : null
                          )
                        )
                      );
                    })
                  : (() => {
                      const cardSel = selId && entry.instances.some((x) => x.instanceId === selId);
                      return h(Card, {
                        size: "small", className: "pl-card" + (cardSel ? " selected" : ""),
                        id: cardSel ? `inst-card-${selId}` : `inst-card-${entry.instances[0].instanceId}`,
                      },
                      h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
                        h(ModelImage, { src: entry.thumb, width: 60, height: 45 }),
                        h("div", { style: { flex: 1, minWidth: 0 } },
                          h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, entry.displayName),
                          h("div", { style: { fontSize: 12, color: "#86909C" } }, `聚合 ${entry.defs.length} 种定义 · 共 ${entry.totalCount} 个实例`)
                        )
                      )
                      );
                    })(),
                entry.replaceable
                  ? null
                  : h(Alert, { type: "warning", showIcon: true, message: "该组件不在 POC 模型替换范围内", description: "模型替换仅针对《模型替换列表.txt》中的构件；虚拟组件仅作展示。" })
              );
            })();
      return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
        panelBody,
        h(Drawer, {
          title: nav.defName ? `选择替换模型 · ${nav.defName}` : "选择替换模型",
          placement: "right", width: 340, open: !!nav.drawer,
          onClose: () => { state.modelNav = { ...state.modelNav, drawer: false }; uiTick(); },
        },
          h("div", { style: { display: "flex", flexDirection: "column", gap: 10 } },
            D.libraryModels.map((lib) => {
              const rep = nav.instanceId && state.importedModelReplacements[nav.instanceId];
              const active = rep && rep.libId === lib.id;
              return h("div", {
                key: lib.id,
                "data-lib-id": lib.id,
                onClick: () => doModelReplace(nav.instanceId, lib.id),
                style: {
                  cursor: "pointer", background: "#FFFFFF",
                  border: active ? "1px solid #1890FF" : "1px solid #E5E6EB",
                  borderRadius: 4, padding: 8, boxShadow: "0 1px 4px rgba(0,0,0,0.04)",
                  display: "flex", gap: 10, alignItems: "center",
                },
              },
                h(ModelImage, { src: lib.thumb, width: 64, height: 48 }),
                h("div", { style: { flex: 1, minWidth: 0 } },
                  h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, lib.name),
                  h("div", { style: { fontSize: 11, color: "#86909C" } }, lib.desc),
                  h("div", { style: { fontSize: 12, color: "#1890FF", marginTop: 2 } }, `${fmtMoney(lib.price)}/件`),
                ),
                h(Button, {
                  size: "small", type: "primary", ghost: true,
                  loading: state.libStatus[lib.id] === "loading",
                  onClick: (e) => { e.stopPropagation(); doModelReplace(nav.instanceId, lib.id); },
                }, "替换")
              );
            })
          )
        )
      );
    }
    const [search, setSearch] = useState("");
    const [moveMode, setMoveMode] = useState(false);
    const [subOpen, setSubOpen] = useState({});
    const q = search.trim().toLowerCase();
    const items = state.scene.items
      .filter((it) => D.getComponent(it.componentId).model.type !== "finish")
      .filter((it) => !q || D.getComponent(it.componentId).name.toLowerCase().includes(q));
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
      h(Card, { size: "small" },
        h(Space, { style: { width: "100%", justifyContent: "space-between", marginBottom: 10 } },
          h(Radio.Group, {
            value: moveMode ? "move" : "select",
            size: "small",
            onChange: (e) => {
              const mv = e.target.value === "move";
              setMoveMode(mv);
              renderer.setMode(mv ? "move" : "select");
              if (mv) toast("移动模式", "在场景中拖拽构件调整位置，规则实时校验", "warn");
            },
          },
            h(Radio.Button, { value: "select" }, "选择"),
            h(Radio.Button, { value: "move" }, "移动")
          ),
          h(Tag, { color: state.scene.items.filter((it) => validateItem(it, state.scene.room).status !== "ok").length > 0 ? "orange" : "green" },
            state.scene.items.filter((it) => validateItem(it, state.scene.room).status !== "ok").length > 0 ? "有规则提示" : "规则全部通过")
        ),
        h(Input.Search, {
          placeholder: "搜索当前模型中的构件…", allowClear: true, size: "small",
          onChange: (e) => setSearch(e.target.value),
        })
      ),
      h(List, {
        dataSource: items,
        split: false,
        renderItem: (it) => {
          const comp = D.getComponent(it.componentId);
          const size = D.getSize(comp, it.sizeSeries);
          const vr = validateItem(it, state.scene.room);
          const alts = D.components.filter((c) => c.cat !== "finish" && c.id !== comp.id && c.sub === comp.sub);
          const open = !!subOpen[it.id];
          const tagColor = vr.status === "ok" ? "green" : vr.status === "warn" ? "orange" : "red";
          return h(List.Item, {
            key: it.id,
            className: `comp-item ${state.selectedId === it.id ? "selected" : ""}`,
            style: {
              border: "1px solid #E5E6EB", borderRadius: 4, padding: "12px 12px 4px",
              marginBottom: 10, flexDirection: "column", alignItems: "stretch", display: "flex",
            },
          },
            h("div", { style: { display: "flex", gap: 12, alignItems: "flex-start", width: "100%" } },
              h(Avatar, { shape: "square", size: 44, style: { background: "#F0F5FF", color: "#1890FF", fontSize: 20 } }, comp.icon),
              h("div", { style: { flex: 1, minWidth: 0 } },
                h("div", { style: { fontWeight: 600, color: "#1D2129", fontSize: 14 } },
                  comp.name,
                  h(Tag, { color: tagColor, style: { marginLeft: 8 } }, vr.status === "ok" ? "规则通过" : `${vr.messages.length} 条提示`)
                ),
                h("div", { style: { fontSize: 12, color: "#4E5969" } }, `${comp.sub} · ${size.name}`),
                h("div", { style: { fontSize: 12, color: "#86909C" } },
                  `${fmtMoney(comp.cost.material + comp.cost.labor + comp.cost.transport)}/${comp.cost.unit} · 贴墙${comp.placement.wallHug || "—"}`)
              ),
              h(Button, { size: "small", onClick: () => setSubOpen((s) => ({ ...s, [it.id]: !open })) },
                open ? "收起" : "可替换")
            ),
            open
              ? h("div", { style: { margin: "8px 0 0 56px" } },
                alts.length === 0
                  ? h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "暂无同类可替换构件" })
                  : h(List, {
                    size: "small", dataSource: alts, split: true,
                    renderItem: (c) => h(List.Item, {
                      style: { padding: "6px 4px" },
                      actions: [h(Button, { size: "small", type: "primary", ghost: true, onClick: () => replaceItem(it.id, c.id) }, "替换")],
                    },
                      h(Space, { size: 8 },
                        h("span", { style: { fontSize: 15 } }, c.icon),
                        h("div", null,
                          h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, c.name),
                          h("div", { style: { fontSize: 12, color: "#86909C" } },
                            `${Object.keys(c.sizeSeries).map((k) => c.sizeSeries[k].name).join(" / ")} · ${fmtMoney(c.cost.material + c.cost.labor + c.cost.transport)}`)
                        )
                      )
                    )
                  })
              )
              : null,
            h(CommentList, { target: `item:${it.id}`, placeholder: `给“${comp.name}”添加评论…` })
          );
        },
      })
    );
  }

  function LightPanel() {
    const amb = state.lights.ambient;
    const imported = state.renderMode === "imported";
    const LampRow = ({ lamp, ambient }) => {
      const [lux, setLux] = useState(lamp.lux);
      const [kelvin, setKelvin] = useState(lamp.kelvin);
      const [on, setOn] = useState(lamp.on);
      return h(Card, { size: "small", style: { marginBottom: 12 }, title: ambient ? "☀️ 环境光（自然光 + 基础照明）" : `💡 ${lamp.name}` },
        h(Space, { direction: "vertical", style: { width: "100%" } },
          h(Space, { style: { justifyContent: "space-between", width: "100%" } },
            h("span", { style: { fontSize: 13, color: "#4E5969" } }, "开关"),
            h(Switch, { checked: on, onChange: (v) => { setOn(v); setLight(ambient ? "ambient" : lamp.id, "on", v); } })
          ),
          h("div", { style: { display: "flex", alignItems: "center", gap: 8, width: "100%" } },
            h("span", { style: { width: 44, fontSize: 12, color: "#4E5969" } }, "照度"),
            h(Slider, {
              style: { flex: 1, minWidth: 0 }, min: 0, max: ambient ? 800 : 500, value: lux,
              onChange: (v) => { setLux(v); setLight(ambient ? "ambient" : lamp.id, "lux", v); },
            }),
            h("span", { style: { width: 60, textAlign: "right", fontSize: 12, color: "#1D2129" } }, `${lux} lx`)
          ),
          h("div", { style: { display: "flex", alignItems: "center", gap: 8, width: "100%" } },
            h("span", { style: { width: 44, fontSize: 12, color: "#4E5969" } }, "色温"),
            h(Slider, {
              style: { flex: 1, minWidth: 0 }, min: 2700, max: 6500, step: 100, value: kelvin,
              onChange: (v) => { setKelvin(v); setLight(ambient ? "ambient" : lamp.id, "kelvin", v); },
            }),
            h("span", { style: { width: 60, textAlign: "right", fontSize: 12, color: "#1D2129" } }, `${kelvin} K`)
          )
        )
      );
    };
    return h("div", null,
      h(LampRow, { lamp: amb, ambient: true }),
      imported
        ? null
        : h("div", null,
          h("div", { style: { fontSize: 14, fontWeight: 600, color: "#1D2129", margin: "4px 0 12px" } },
            `场景灯具（${state.lights.lamps.length}）`),
          state.lights.lamps.length === 0
            ? h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "当前场景暂无灯具" })
            : state.lights.lamps.map((l) => h(LampRow, { key: l.id, lamp: l, ambient: false }))
        )
    );
  }

  function RenderPanel() {
    const [shot, setShot] = useState(null);
    const [comment, setComment] = useState("");
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
      h(Card, { size: "small", title: "实时渲染截图" },
        h(Button, {
          type: "primary", block: true, icon: h(I.CameraOutlined), style: { marginBottom: 12 },
          onClick: () => setShot(captureActiveCanvas()),
        }, "截取当前渲染画面"),
        shot
          ? h("div", null,
            h("img", { src: shot, style: { width: "100%", borderRadius: 4, border: "1px solid #E5E6EB" } }),
            h(Input, { style: { marginTop: 10 }, placeholder: "对这张图添加评论…", value: comment, onChange: (e) => setComment(e.target.value) }),
            h(Button, {
              type: "primary", block: true, style: { marginTop: 8 },
              onClick: () => {
                const v = saveSnapshot(shot, comment.trim());
                state.renderShots.push({ dataUrl: shot, comment: comment.trim(), time: nowTime(), version: v });
                setShot(null);
                setComment("");
                uiTick();
              },
            }, "保存到选中的版本")
          )
          : h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "尚未截图" })
      ),
      h(Card, { size: "small", title: `已保存的渲染图（${state.renderShots.length}）` },
        state.renderShots.length === 0
          ? h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "暂无已保存的渲染图" })
          : state.renderShots.map((s, i) => h(Space, { key: i, style: { width: "100%", marginBottom: 10 } },
            h("img", { src: s.dataUrl, style: { width: 72, height: 48, objectFit: "cover", borderRadius: 4, border: "1px solid #E5E6EB" } }),
            h("div", { style: { flex: 1 } },
              h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, `v${s.version} · ${s.time}`),
              h("div", { style: { fontSize: 12, color: "#86909C" } }, s.comment || "无评论")
            )
          ))
      )
    );
  }

  function ExportPanel() {
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
      h(Card, { size: "small" },
        h(Space, { direction: "vertical", style: { width: "100%" } },
          h(Button, { type: "primary", block: true, icon: h(I.FileTextOutlined), onClick: exportPlanDxf }, "CAD平面图"),
          h(Button, { block: true, icon: h(I.FileExcelOutlined), onClick: exportQTO }, "算量算价清单")
        )
      )
    );
  }

  const PANELS = {
    file: FilePanel,
    view: ViewPanel,
    finish: FinishPanel,
    component: ComponentPanel,
    light: LightPanel,
    render: RenderPanel,
    export: ExportPanel,
  };

  function App() {
    const [, force] = useState(0);
    useEffect(() => {
      uiTick = () => force((x) => x + 1);
      initCore();
      return () => { uiTick = () => {}; };
    }, []);

    const active = state.activeTool;
    const PanelComp = active ? PANELS[active] : null;
    const bubble = state.hoverBubble;
    const scene = state.scene;

    return h(React.Fragment, null,
      h(Layout, { style: { minHeight: "100vh", background: "#F0F2F5" } },
        h(Layout.Header, {
          style: {
            background: "#FFFFFF", height: 56, lineHeight: "56px", padding: "0 16px",
            borderBottom: "1px solid #E5E6EB", display: "flex", alignItems: "center", gap: 12,
          },
        },
          h("span", { style: { fontWeight: 600, fontSize: 16, color: "#1D2129", whiteSpace: "nowrap", marginRight: 8 } }, "室内设计平台"),
          h(Breadcrumb, { style: { flex: 1 } },
            h(Breadcrumb.Item, null, "项目"),
            h(Breadcrumb.Item, null, "样舱段 A-301"),
            h(Breadcrumb.Item, null,
              state.renderMode === "imported" && state.importedModel ? `导入模型 · ${state.importedModel.name}` : scene.name)
          ),
          h(Dropdown, {
            overlay: h(Menu, null,
              h(Menu.Item, { disabled: true }, "当前身份：设计师"),
              h(Menu.Item, { disabled: true }, "在线人员：李总（船东）、张工")
            ),
          },
            h(Space, { style: { cursor: "pointer" } },
              h(Avatar, { size: 30, style: { background: "#1890FF" } }, "我"),
              h("span", { style: { color: "#1D2129" } }, "设计师"),
              h(I.DownOutlined, { style: { fontSize: 10, color: "#86909C" } })
            )
          )
        ),
        h(Layout, { style: { background: "#F5F7FA", flex: 1, minHeight: 0 } },
          h(Layout.Sider, {
            width: 84, theme: "light",
            style: { background: "#FFFFFF", borderRight: "1px solid #E5E6EB" },
          },
            h("div", { style: { height: "100%", padding: "12px 8px", display: "flex", flexDirection: "column", gap: 6 } },
              MENU_ITEMS.map((m) => h(Button, {
                key: m.key, className: "nav-item", block: true,
                type: active === m.key ? "primary" : "text",
                onClick: () => openTool(m.key),
                style: { height: 58, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, padding: "4px 0", borderRadius: 4 },
              },
                h(I[m.icon], { style: { fontSize: 18 } }),
                h("span", { style: { fontSize: 11, lineHeight: 1.2 } }, m.label)
              ))
            )
          ),
          h(Layout.Content, { style: { padding: 16, display: "flex", minHeight: 0 } },
            PanelComp
              ? h("div", {
                className: "panel-scroll",
                style: {
                  width: 384, flex: "none", marginRight: 16, background: "#FFFFFF",
                  border: "1px solid #E5E6EB", borderRadius: 4, overflowY: "auto",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
                },
              },
                h("div", {
                  style: {
                    position: "sticky", top: 0, zIndex: 2, height: 48, padding: "0 16px",
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    background: "#FFFFFF", borderBottom: "1px solid #E5E6EB",
                  },
                },
                  h("span", { style: { fontWeight: 600, fontSize: 15, color: "#1D2129" } }, PANEL_TITLES[active]),
                  h(Button, { type: "text", icon: h(I.CloseOutlined), onClick: closePanel })
                ),
                h("div", { style: { padding: 16 } }, h(PanelComp))
              )
              : null,
            h("div", {
              id: "viewport3d",
              style: {
                position: "relative", flex: 1, height: "calc(100vh - 88px)",
                background: "#FFFFFF", border: "1px solid #E5E6EB", borderRadius: 4,
                overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
              },
            },
              h("canvas", {
                id: "glCanvas",
                style: {
                  display: state.renderMode === "imported" ? "none" : "block",
                  width: "100%", height: "100%",
                },
              }),
              bootPending && state.renderMode !== "imported"
                ? h("div", {
                  style: {
                    position: "absolute", inset: 0, zIndex: 6,
                    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                    gap: 14, background: "#F0F2F5",
                  },
                },
                  h(Spin, { size: "large" }),
                  h("div", { style: { color: "#86909C", fontSize: 13 } }, "正在加载真实模型 Test_001…"))
                : null,
              state.renderMode === "builtin" && state.viewMode === "walk"
                ? h(Tag, { color: "blue", style: { position: "absolute", top: 12, left: 12, zIndex: 7 } },
                  "🚶 人视漫游中 · WASD 移动 / 拖拽转头")
                : null,
              state.importedModel
                ? h("div", {
                  style: { position: "absolute", top: 12, left: 12, zIndex: 7, display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" },
                },
                  h(Tag, { color: "blue" },
                    `已导入模型：${state.importedModel.name}（展示模式${state.importedScene ? ` · 起始视角：${state.importedScene}` : ""}）`),
                  h(Button, { size: "small", icon: h(I.UndoOutlined), onClick: backToBuiltin }, "返回示例场景")
                )
                : null,
              state.importedSelection
                ? h(Tag, { color: "geekblue", style: { position: "absolute", left: 12, bottom: 44, zIndex: 7 } },
                  state.importedSelection.type === "node"
                    ? `选中节点：${state.importedSelection.name}`
                    : state.importedSelection.type === "component"
                    ? `选中构件：${state.importedSelection.name}${state.importedSelection.definitionName && state.importedSelection.definitionName !== state.importedSelection.name ? `（${state.importedSelection.definitionName}）` : ""}`
                    : `选中材质：${state.importedSelection.materialName}`)
                : null,
              h("div", { id: "viewHint" },
                state.renderMode === "imported"
                  ? "拖拽旋转 · 滚轮缩放 · Shift/右键平移 · 点击构件/墙顶地，可在对应面板中替换"
                  : "拖拽旋转 · 滚轮缩放 · Shift+拖拽平移 · 点击构件/墙面查看与替换"),
              bubble
                ? h("div", {
                  id: "itemBubble",
                  style: { left: bubble.x, top: bubble.y, position: "absolute" },
                },
                  h("div", { className: "b-name" }, bubble.name),
                  h("div", { className: "b-sub" }, bubble.sub),
                  bubble.rule ? h("div", { className: `b-rule ${bubble.ruleCls}` }, bubble.rule) : null
                )
                : null
            )
          )
        )
      ),
      h(Modal, {
        open: state.planOpen, onCancel: closePlan, width: "74%",
        title: "二维平面布置图（自动生成，1:50 示意）",
        footer: h(Space, null,
          h(Button, { type: "primary", icon: h(I.DownloadOutlined), onClick: exportPlanPng }, "导出 PNG"),
          h(Button, { onClick: closePlan }, "关闭")
        ),
      },
        h("canvas", { id: "planCanvas", style: { width: "100%", height: "70vh" } })
      )
    );
  }

  ReactDOM.render(h(App), document.getElementById("root"));

  /* 打开页面后自动加载真实模型 Test_001（等待界面就绪） */
  setTimeout(autoLoadTest001, 500);

  /* ================= 调试/演示句柄 ================= */
  window.__POC_APP__ = {
    get renderer() { return renderer; },
    getState: () => state,
    openTool,
    closePanel,
    selectItem: (id) => {
      state.selectedId = id;
      state.selectedSurface = null;
      if (renderer) { renderer.select(id); renderer.setSelectedSurface(null); }
      openTool("component", true);
    },
    selectSurface: (s) => {
      state.selectedSurface = s;
      if (renderer) { renderer.select(null); renderer.setSelectedSurface(s); }
      openTool("finish", true);
    },
    replaceItem,
    applyFinish: (cid) => applyFinish(D.getComponent(cid)),
    confirm: confirmVersion,
    snapshot: saveSnapshot,
    importGlb: (arrayBuffer, fileName, opts) => importGlb(arrayBuffer, fileName, opts),
    loadTest001: () => {
      const input = document.querySelector(".t001-upload input[type=file]");
      if (input) input.click();
    },
    selectImportedComponent: (instanceId) => selectImportedComponent(instanceId),
    replaceImportedComponent: (instanceId, libraryId) => replaceImportedComponent(instanceId, libraryId),
    restoreImportedComponent: (instanceId) => restoreImportedComponent(instanceId),
    toggleImportedComponentHidden: (instanceId) => toggleImportedComponentHidden(instanceId),
    selectImportedMaterial: (materialGroupId, mesh) => selectImportedMaterial(materialGroupId, mesh),
    applyImportedMaterial: (materialGroupId, texId) => applyImportedMaterial(materialGroupId, texId),
    restoreImportedMaterial: (materialGroupId) => restoreImportedMaterial(materialGroupId),
    buildFinishCatalog: () => buildFinishCatalog(),
    applyInstanceMaterialTexture: (instanceId, materialId) => applyInstanceMaterialTexture(instanceId, materialId),
    restoreInstanceMaterialTexture: (instanceId) => restoreInstanceMaterialTexture(instanceId),
    openFinishDetail: (defName) => openFinishDetail(defName),
    buildModelCatalog: () => buildModelCatalog(),
    replaceImportedModel: (instanceId, libId) => doModelReplace(instanceId, libId),
    restoreImportedModel: (instanceId) => restoreImportedModel(instanceId),
    openModelDetail: (key) => openModelDetail(key),
    findImportedInstances: (kw) => {
      const out = [];
      if (!state.importedComponents) return out;
      state.importedComponents.forEach((info, id) => {
        if (!kw || `${info.name} ${info.definitionName}`.includes(kw)) {
          out.push({ instanceId: id, name: info.name, definitionName: info.definitionName, layer: info.layer });
        }
      });
      return out.slice(0, 50);
    },
    importedState: () => ({
      selection: state.importedSelection,
      replacements: Object.keys(state.importedReplacements),
      hidden: Object.keys(state.importedHidden),
      materialApps: state.importedMaterialApps,
      componentCount: state.importedComponents ? state.importedComponents.size : 0,
      materialGroupCount: state.importedMaterialMeshes ? state.importedMaterialMeshes.size : 0,
    }),
    backToBuiltin,
    get threeApi() { return threeApi; },
    screenPosOf: (id) => {
      const it = D.findItem(state.scene, id);
      if (!it || !renderer) return null;
      const comp = D.getComponent(it.componentId);
      const size = D.getSize(comp, it.sizeSeries);
      const top = renderer.project([it.pos.x, it.pos.y + size.H / 2, it.pos.z]);
      const r = renderer.canvas.getBoundingClientRect();
      return { x: r.left + top.x / renderer.dpr, y: r.top + top.y / renderer.dpr };
    },
    surfaceScreenPos: (surface) => {
      const r = state.scene.room;
      const pt = surface === "floor" ? [3.1, 0.02, 4.6]
        : surface === "ceiling" ? [r.width * 0.83, r.height - 0.02, r.length * 0.93]
        : [r.width * 0.83, r.height * 0.5, 0.02];
      const top = renderer.project(pt);
      const rect = renderer.canvas.getBoundingClientRect();
      return { x: rect.left + top.x / renderer.dpr, y: rect.top + top.y / renderer.dpr };
    },
  };
})();
