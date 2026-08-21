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
    Statistic, Empty, Tooltip, Alert, Comment, Spin,
  } = antd;
  const { useState, useEffect, useRef } = React;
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
    finish: "替换墙顶地贴图",
    component: "替换构件",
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
    importedCompMaterialApps: {}, // instanceId -> texId（组件级材质替换）
    importedSizes: {}, // instanceId -> sizeKey (S/M/L)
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

  /* 真实模型 Test_001 的预设相机：取自 SU 场景“效果图角度”，
     因模型中央有大型水平板件，原相机平视会被板边遮挡，
     故在提取值基础上向餐桌方向推进并略微俯视（仍在同一侧室内）。
     单位为米，Y-up，与 GLB ×0.001 缩放后的坐标一致。 */
  const SU_TEST001_CAMERA = {
    scene: "效果图角度",
    eye: [10.6, 1.58, -5.2],
    target: [9.2, 1.28, -5.9],
    up: [0, 1, 0],
    fov: 46,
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

  /* 客户提供的“待替换对象”清单（构件名称.txt）：
     - 模型替换：直接替换组件（构件库模型见 POC/演示/models/构件库/）
     - 材质替换：不换模型，只改该组件材质 */
  const MODEL_REPLACE_LIST = [
    { key: "家具_座椅组合_软垫椅子", file: "家具_座椅组合_软垫椅子.glb", name: "软垫椅子" },
    { key: "家具_桌椅组合_硬垫椅子", file: "家具_桌椅组合_硬垫椅子.glb", name: "硬垫椅子" },
    { key: "家具_座椅组合_木质椅子", file: "家具_座椅组合_木质椅子.glb", name: "木质椅子" },
  ];
  const MATERIAL_REPLACE_LIST = [
    { key: "墙顶地_地面_拼花地板", textures: ["oak", "walnut", "teak", "carpet"], name: "拼花地板" },
    { key: "墙顶地_地面_大理石", textures: ["marble", "tile", "white", "paint"], name: "大理石地面" },
  ];

  function matchImportedRule(info) {
    const text = `${info.name || ""} ${info.definitionName || ""}`;
    const mr = MODEL_REPLACE_LIST.find((r) => text.includes(r.key));
    if (mr) return { type: "model", rule: mr };
    const mt = MATERIAL_REPLACE_LIST.find((r) => text.includes(r.key));
    if (mt) return { type: "material", rule: mt };
    return null;
  }

  let libFileInput = null;
  function pickLibraryModelFile(filename) {
    return new Promise((resolve, reject) => {
      if (!libFileInput) {
        libFileInput = document.createElement("input");
        libFileInput.type = "file";
        libFileInput.accept = ".glb";
        libFileInput.style.display = "none";
        document.body.appendChild(libFileInput);
      }
      const onChange = () => {
        const f = libFileInput.files && libFileInput.files[0];
        libFileInput.value = "";
        if (!f) { reject(new Error("未选择文件")); return; }
        const rd = new FileReader();
        rd.onload = async () => {
          try { await idbPut(f.name, rd.result); } catch (e) { /* 缓存失败不影响本次 */ }
          resolve(rd.result);
        };
        rd.onerror = () => reject(new Error("文件读取失败"));
        rd.readAsArrayBuffer(f);
      };
      libFileInput.onchange = onChange;
      toast("请选择构件库模型文件", filename, "warn");
      libFileInput.click();
    });
  }

  async function loadLibraryModel(filename) {
    if (location.protocol === "http:" || location.protocol === "https:") {
      const resp = await fetch(`models/${encodeURIComponent("构件库")}/${encodeURIComponent(filename)}`);
      if (resp.ok) return await resp.arrayBuffer();
    } else {
      const cached = await idbGet(filename);
      if (cached && cached.byteLength > 0) return cached;
      return await pickLibraryModelFile(filename);
    }
    throw new Error("构件库模型获取失败");
  }

  function replaceImportedComponentWithModel(instanceId, filename) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info || !threeApi) { toast("替换失败", "请先选中构件", "err"); return; }
    toast("正在加载替换模型…", filename, "warn");
    loadLibraryModel(filename).then((buf) => {
      const loader = new THREE.GLTFLoader();
      loader.parse(buf, "", (gltf) => {
        const prev = state.importedReplacements[instanceId];
        if (prev) { threeApi.scene.remove(prev.group); }
        threeApi.scene.updateMatrixWorld(true);
        const m = info.group.matrixWorld;
        const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = new THREE.Vector3();
        m.decompose(pos, quat, scale);
        const group = new THREE.Group();
        group.scale.setScalar(0.001); // 构件库 GLB 内部为毫米
        group.add(gltf.scene);
        group.position.copy(pos);
        group.quaternion.copy(quat);
        info.group.visible = false;
        threeApi.scene.add(group);
        alignReplacementToComponent(group, info.group);
        const specKey = (MODEL_REPLACE_LIST.find((r) => r.file === filename) || {}).key || null;
        state.importedReplacements[instanceId] = { libraryId: filename, group, model: true, specKey };
        toast("构件已替换", `${info.name || info.definitionName} → ${filename}`, "success");
        log(`导入模型替换：${info.name || info.definitionName} → ${filename}`);
        uiTick();
      }, () => {
        toast("替换模型解析失败", filename, "err");
      });
    }).catch((e) => {
      toast("替换模型加载失败", e && e.message ? e.message : filename, "err");
    });
  }

  /* 把替换件整体平移，使其世界包围盒的“底部中心”对齐到原构件的“底部中心”，
     避免构件库模型自身原点偏移导致错位/悬浮。 */
  function alignReplacementToComponent(repGroup, compGroup) {
    if (!threeApi) return;
    threeApi.scene.updateMatrixWorld(true);
    const cb = new THREE.Box3().setFromObject(compGroup);
    const rb = new THREE.Box3().setFromObject(repGroup);
    const delta = new THREE.Vector3(
      (cb.min.x + cb.max.x - rb.min.x - rb.max.x) / 2,
      cb.min.y - rb.min.y,
      (cb.min.z + cb.max.z - rb.min.z - rb.max.z) / 2
    );
    repGroup.position.add(delta);
    threeApi.scene.updateMatrixWorld(true);
  }

  function applyImportedComponentMaterial(instanceId, texId) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    const tex = D.texLibrary[texId];
    if (!info || !tex) return;
    const rough = { wood: 0.65, stone: 0.45, fabric: 0.9, metal: 0.35, paint: 0.85 }[tex.kind] || 0.8;
    info.group.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      for (const mat of mats) {
        mat.color.set(tex.base);
        mat.roughness = rough;
      }
    });
    state.importedCompMaterialApps[instanceId] = texId;
    log(`组件材质替换：${info.name || info.definitionName} → ${tex.name}`);
    uiTick();
  }

  function restoreImportedComponentMaterial(instanceId) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info) return;
    info.group.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      for (const mat of mats) {
        if (o.userData.origColor) mat.color.copy(o.userData.origColor);
        if (o.userData.origRoughness !== undefined) mat.roughness = o.userData.origRoughness;
      }
    });
    delete state.importedCompMaterialApps[instanceId];
    uiTick();
  }

  /* 同类构件库替换候选（二级卡片点击） */
  function sameTypeCandidates(type, text) {
    if (type === "桌椅组合") {
      return MODEL_REPLACE_LIST.map((r) => ({
        kind: "model",
        display: r.name,
        file: r.file,
        key: r.key,
        spec: D.getLibrarySpec(r.key),
      }));
    }
    const out = importedCandidates(text).map((c) => ({
      kind: "lib",
      display: c.name,
      id: c.id,
      comp: c,
      spec: null,
    }));
    // 同类型构件库模型补充（家具类）
    if (type === "地面") {
      return Object.keys(D.librarySpecs).filter((k) => D.librarySpecs[k].kind === "material").map((k) => ({
        kind: "material",
        display: D.librarySpecs[k].name,
        key: k,
        spec: D.librarySpecs[k],
      }));
    }
    return out;
  }

  /* 尺寸序列切换：替换件等比缩放 + 价格联动 */
  function switchImportedSize(instanceId, sizeKey) {
    const info = state.importedComponents && state.importedComponents.get(instanceId);
    if (!info) return;
    const rep = state.importedReplacements[instanceId];
    const spec = (rep && rep.specKey && D.getLibrarySpec(rep.specKey)) || D.getLibrarySpec(info.definitionName);
    if (!spec || !spec.sizeSeries[sizeKey]) return;
    state.importedSizes[instanceId] = sizeKey;
    const base = spec.sizeSeries.M || spec.sizeSeries[sizeKey];
    const target = spec.sizeSeries[sizeKey];
    if (rep && rep.group && base && base.L) {
      const ratio = target.L / base.L;
      const baseScale = rep.model ? 0.001 : 1;
      rep.group.scale.setScalar(baseScale * ratio);
      threeApi && threeApi.scene.updateMatrixWorld(true);
    }
    log(`尺寸切换：${info.name || info.definitionName} → ${sizeKey}（${target.name}）`);
    uiTick();
  }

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
    buildImportedCatalog();
  }

  /* ============ 构件目录（一级列表数据） ============ */
  let importedCatalog = null; // Map<defKey, {defKey,name,type,count,instances,rule}>
  let importedNav = { level: 1, defKey: null, instanceIndex: 0 };

  const IMPORTED_TYPE_RULES = [
    { key: "桌椅组合", re: /椅|凳/ },
    { key: "沙发", re: /沙发/ },
    { key: "台面", re: /台|桌|茶几/ },
    { key: "柜类", re: /柜/ },
    { key: "灯具", re: /灯/ },
    { key: "床", re: /床/ },
    { key: "洁具", re: /马桶|洗手|淋浴|浴缸|洁具|盆|便/ },
    { key: "地面", re: /地面|地板|大理石|墙|顶|天花|饰面/ },
    { key: "软装", re: /窗帘|地毯|装饰画|画|绿植|植|花|饰/ },
  ];

  function classifyImportedComponent(text) {
    for (const t of IMPORTED_TYPE_RULES) {
      if (t.re.test(text)) return t.key;
    }
    return "其它家具";
  }

  function buildImportedCatalog() {
    importedCatalog = new Map();
    if (!state.importedComponents) return;
    state.importedComponents.forEach((info, instanceId) => {
      // POC 范围：仅《构件名称.txt》中提及的构件/材质可替换，其余不列入目录
      const rule = matchImportedRule(info);
      if (!rule) return;
      const defKey = info.definitionName || info.name || "未命名";
      let entry = importedCatalog.get(defKey);
      if (!entry) {
        const text = `${info.name} ${info.definitionName}`;
        entry = {
          defKey,
          name: info.definitionName || info.name,
          type: classifyImportedComponent(text),
          count: 0,
          instances: [],
          rule,
        };
        importedCatalog.set(defKey, entry);
      }
      entry.count++;
      entry.instances.push({ instanceId, group: info.group, layer: info.layer, name: info.name });
    });
  }

  function catalogEntryByInstanceId(instanceId) {
    if (!importedCatalog) return null;
    for (const entry of importedCatalog.values()) {
      const idx = entry.instances.findIndex((it) => it.instanceId === instanceId);
      if (idx >= 0) return { entry, index: idx };
    }
    return null;
  }

  function syncImportedNav(instanceId) {
    const hit = catalogEntryByInstanceId(instanceId);
    if (hit) {
      importedNav = { level: 2, defKey: hit.entry.defKey, instanceIndex: hit.index };
    } else {
      importedNav = { level: 1, defKey: null, instanceIndex: 0 };
    }
  }

  /* ============ 缩略图（离屏渲染 + 懒加载队列） ============ */
  let thumbRenderer = null;
  const thumbCache = new Map();
  const thumbQueue = [];
  let thumbBusy = false;

  function ensureThumbRenderer() {
    if (thumbRenderer) return thumbRenderer;
    thumbRenderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
    thumbRenderer.setSize(128, 106, false);
    thumbRenderer.setPixelRatio(1);
    thumbRenderer.outputEncoding = THREE.sRGBEncoding;
    return thumbRenderer;
  }

  function renderObjectThumbnail(obj) {
    return new Promise((resolve) => {
      try {
        if (!threeApi) { resolve(""); return; }
        // 用主渲染器渲染到离屏 RenderTarget（避免第二个 WebGL 上下文渲染异常）
        const r = threeApi.renderer;
        // 直接渲染主场景中的该构件（临时隐藏其它构件），
        // 避免克隆体丢失坐标/缩放信息导致缩略图失真。
        threeApi.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.01);
        const dist = maxDim * 1.9;
        const hidden = [];
        threeApi.gltfRoot.traverse((o) => {
          if (o !== obj && o.userData.isComponent && o.visible) {
            o.visible = false;
            hidden.push(o);
          }
        });
        const rt = new THREE.WebGLRenderTarget(128, 106);
        const cam = new THREE.PerspectiveCamera(40, 128 / 106, 0.001, 10000);
        cam.position.copy(center).add(new THREE.Vector3(0.8, 0.7, 1.1).normalize().multiplyScalar(dist));
        cam.near = 0.001;
        cam.far = dist * 100;
        cam.lookAt(center);
        cam.updateProjectionMatrix();
        r.setRenderTarget(rt);
        r.setClearColor(0xF5F7FA, 1);
        r.clear();
        r.render(threeApi.scene, cam);
        r.setRenderTarget(null);
        hidden.forEach((o) => { o.visible = true; });
        // readRenderTargetPixels 自下而上，需翻转
        const w = 128, h = 106;
        const pixels = new Uint8Array(w * h * 4);
        r.readRenderTargetPixels(rt, 0, 0, w, h, pixels);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        const img = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) {
          img.data.set(pixels.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
        }
        ctx.putImageData(img, 0, 0);
        rt.dispose();
        resolve(canvas.toDataURL("image/png"));
      } catch (e) {
        threeApi && threeApi.gltfRoot.traverse((o) => { if (o.userData.isComponent) o.visible = true; });
        resolve("");
      }
    });
  }

  function requestThumbnail(obj, key, cb) {
    if (!obj) { cb && cb(""); return; }
    if (thumbCache.has(key)) { cb && cb(thumbCache.get(key)); return; }
    thumbQueue.push({ obj, key, cb });
    processThumbQueue();
  }

  function processThumbQueue() {
    if (thumbBusy) return;
    const job = thumbQueue.shift();
    if (!job) { thumbBusy = false; return; }
    thumbBusy = true;
    renderObjectThumbnail(job.obj).then((url) => {
      thumbCache.set(job.key, url);
      job.cb && job.cb(url);
      thumbBusy = false;
      setTimeout(processThumbQueue, 16);
    });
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
    const meshes = [];
    info.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
    highlightImportedMeshes(meshes);
    state.importedSelection = { type: "component", instanceId, name: info.name, definitionName: info.definitionName, layer: info.layer };
    syncImportedNav(instanceId);
    const type = classifyImportedComponent(`${info.name} ${info.definitionName}`);
    const isFinish = type === "地面" || (info.definitionName || "").includes("墙顶地");
    const inScope = importedNav.level === 2 && importedNav.defKey;
    if (!inScope) {
      // POC 范围外：仅提示，不提供替换
      state.importedSelection.outOfScope = true;
      toast("该构件不在替换范围", "POC 仅支持《构件名称.txt》中的构件/材质替换", "info");
    } else {
      state.importedSelection.outOfScope = false;
    }
    openTool(isFinish ? "finish" : "component", true);
    log(`选中导入构件：${info.name}${info.definitionName && info.definitionName !== info.name ? `（${info.definitionName}）` : ""}`);
    uiTick();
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

  function makeLibraryShape(comp, sizeKey) {
    const g = new THREE.Group();
    const size = D.getSize(comp, sizeKey || "M");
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
    const sizeKey = state.importedSizes[instanceId] || "M";
    const group = makeLibraryShape(comp, sizeKey);
    group.position.copy(pos);
    group.quaternion.copy(quat);
    group.scale.set(1, 1, 1); // 不继承原构件缩放：构件库尺寸已是真实米制尺寸
    info.group.visible = false;
    threeApi.scene.add(group);
    alignReplacementToComponent(group, info.group);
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
    if (state.renderMode === "imported" && (tool === "component" || tool === "finish") && !force) {
      // 通过导航打开：没有 3D 选中时回到一级列表
      if (!state.importedSelection || state.importedSelection.type !== "component") {
        importedNav = { level: 1, defKey: null, instanceIndex: 0 };
      } else {
        syncImportedNav(state.importedSelection.instanceId);
      }
    }
    state.activeTool = tool;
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
      // 选中最近的组件实例节点（地面/墙顶地构件自动进入材质面板）
      let node = hit;
      while (node && node !== gltfRoot && !node.userData.isComponent) node = node.parent;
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
    state.importedCompMaterialApps = {};
    state.importedSizes = {};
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
    state.importedCompMaterialApps = {};
    state.importedSizes = {};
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

  /* ============ 导入模型：构件目录两级面板（模型/材质） ============ */
  function ImportedThumb({ obj, cacheKey, w = 96, height = 80, radius = 4 }) {
    const [url, setUrl] = useState(null);
    const ref = useRef(null);
    useEffect(() => {
      if (!obj) return;
      if (thumbCache.has(cacheKey)) { setUrl(thumbCache.get(cacheKey)); return; }
      const el = ref.current;
      if (!el) { requestThumbnail(obj, cacheKey, setUrl); return; }
      const io = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) {
          io.disconnect();
          requestThumbnail(obj, cacheKey, setUrl);
        }
      }, { rootMargin: "300px" });
      io.observe(el);
      return () => io.disconnect();
    }, [obj, cacheKey]);
    return h("div", {
      ref,
      style: {
        width: w, height, borderRadius: radius, overflow: "hidden",
        background: "#F0F2F5", display: "flex", alignItems: "center", justifyContent: "center",
        border: "1px solid #E5E6EB", flex: "none",
      },
    },
      url
        ? h("img", { src: url, style: { width: "100%", height: "100%", objectFit: "cover" } })
        : h("span", { style: { fontSize: 22, opacity: 0.35 } }, "🧩")
    );
  }

  function importedEntryBbox(entry, instanceIndex) {
    const inst = entry && entry.instances[instanceIndex];
    if (!inst || !threeApi) return null;
    const box = new THREE.Box3().setFromObject(inst.group);
    const size = box.getSize(new THREE.Vector3());
    return {
      L: +size.x.toFixed(2), W: +size.z.toFixed(2), H: +size.y.toFixed(2),
      area: +(size.x * size.z).toFixed(2),
    };
  }

  function ImportedInstanceChips({ entry }) {
    if (!entry || entry.instances.length <= 1) return null;
    return h("div", { style: { display: "flex", alignItems: "center", gap: 6, marginTop: 8, flexWrap: "wrap" } },
      h("span", { style: { fontSize: 12, color: "#86909C" } }, "实例："),
      entry.instances.map((inst, i) => h(Button, {
        key: inst.instanceId,
        size: "small",
        type: importedNav.instanceIndex === i ? "primary" : "default",
        onClick: () => selectImportedComponent(inst.instanceId),
      }, `${i + 1}`))
    );
  }

  function ImportedInfoCard({ entry, spec }) {
    const inst = entry.instances[importedNav.instanceIndex];
    spec = spec || D.getLibrarySpec(entry.defKey);
    const sizeKey = inst ? (state.importedSizes[inst.instanceId] || "M") : "M";
    const bbox = importedEntryBbox(entry, importedNav.instanceIndex);
    const price = spec && spec.sizeSeries[sizeKey] ? spec.sizeSeries[sizeKey].price : null;
    const unit = spec ? spec.unit : "件";
    const rows = [
      ["类型", entry.type],
      ["数量", `${entry.count} 个实例`],
      ["图层", inst ? inst.layer : "—"],
      ["实测尺寸", bbox ? `${bbox.L}×${bbox.W}×${bbox.H} m` : "—"],
      ["铺装面积", spec && spec.kind === "material" && bbox ? `${bbox.area} ㎡` : null],
      ["单价", price ? `${fmtMoney(price)}/${unit}` : "—（未定价）"],
    ].filter((r) => r[1] !== null);
    return h(Card, { size: "small", title: "构件信息" },
      h("div", { style: { display: "flex", flexDirection: "column", gap: 6 } },
        rows.map(([k, v]) => h("div", { key: k, style: { display: "flex", justifyContent: "space-between", fontSize: 12 } },
          h("span", { style: { color: "#86909C" } }, k),
          h("span", { style: { color: "#1D2129", fontWeight: 600 } }, v)
        ))
      )
    );
  }

  function ImportedSizeSeriesCard({ entry, spec }) {
    const inst = entry.instances[importedNav.instanceIndex];
    spec = spec || D.getLibrarySpec(entry.defKey);
    if (!spec || !spec.sizeSeries) return null;
    const sizeKey = inst ? (state.importedSizes[inst.instanceId] || "M") : "M";
    return h(Card, { size: "small", title: "尺寸序列" },
      h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
        Object.keys(spec.sizeSeries).map((k) => {
          const s = spec.sizeSeries[k];
          const active = sizeKey === k;
          return h(Button, {
            key: k,
            size: "small",
            type: active ? "primary" : "default",
            onClick: () => inst && switchImportedSize(inst.instanceId, k),
          }, `${k} · ${s.name}${s.price ? ` · ${fmtMoney(s.price)}` : ""}`);
        })
      ),
      h("div", { style: { fontSize: 12, color: "#86909C", marginTop: 8 } },
        "切换尺寸后，已放置的替换件将按比例缩放；价格同步更新。")
    );
  }

  function ImportedModelPanel() {
    const [search, setSearch] = useState("");
    const [showReplace, setShowReplace] = useState(false);
    if (!importedCatalog) return h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "暂无构件目录" });
    const q = search.trim();
    const allEntries = [...importedCatalog.values()].filter((e) => e.type !== "地面")
      .filter((e) => !q || `${e.name} ${e.defKey} ${e.type}`.toLowerCase().includes(q.toLowerCase()));
    const groups = [];
    const order = ["桌椅组合", "沙发", "台面", "柜类", "灯具", "床", "洁具", "软装", "其它家具"];
    for (const t of order) {
      const items = allEntries.filter((e) => e.type === t);
      if (items.length) groups.push([t, items]);
    }
    const rest = allEntries.filter((e) => !order.includes(e.type));
    if (rest.length) groups.push(["其它", rest]);

    if (importedNav.level === 2 && importedNav.defKey) {
      const entry = importedCatalog.get(importedNav.defKey);
      if (entry && entry.type !== "地面") {
        const inst = entry.instances[importedNav.instanceIndex];
        const rep = inst ? state.importedReplacements[inst.instanceId] : null;
        const hidden = inst ? !!state.importedHidden[inst.instanceId] : false;
        const spec = (rep && rep.specKey && D.getLibrarySpec(rep.specKey)) || D.getLibrarySpec(entry.defKey) || null;
        const cands = sameTypeCandidates(entry.type, `${entry.name} ${entry.defKey}`);
        return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
          h(Space, { size: 8 },
            h(Button, { size: "small", icon: h(I.UndoOutlined, null), onClick: () => { importedNav = { level: 1, defKey: null, instanceIndex: 0 }; uiTick(); } }, "返回"),
            h(Breadcrumb, {
              items: [
                { title: "构件库" },
                { title: entry.type },
                { title: entry.name },
              ],
            })
          ),
          h(Card, {
            size: "small",
            className: "imported-curr-card",
            onClick: () => setShowReplace(!showReplace),
            style: { cursor: "pointer", borderColor: showReplace ? "#1890FF" : "#E5E6EB" },
            title: h(Space, { size: 8 },
              h("span", null, "当前构件"),
              rep ? h(Tag, { color: "green" }, `已替换为 ${(rep.libraryId || "").replace(/\.glb$/, "")}`) : null,
              hidden ? h(Tag, { color: "orange" }, "已隐藏") : null
            ),
            extra: h(Tag, { color: "blue" }, `${entry.count} 个实例`),
          },
            h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
              h(ImportedThumb, { obj: inst && inst.group, cacheKey: `inst:${inst ? inst.instanceId : entry.defKey}`, w: 110, h: 90 }),
              h("div", { style: { flex: 1, minWidth: 0 } },
                h("div", { style: { fontWeight: 600, fontSize: 15, color: "#1D2129" } }, entry.name),
                h("div", { style: { fontSize: 12, color: "#4E5969", marginTop: 2 } }, `定义：${entry.defKey}`),
                h("div", { style: { fontSize: 12, color: "#86909C", marginTop: 2 } }, `点击卡片可切换同类构件库替换方案`),
                h(ImportedInstanceChips, { entry })
              )
            )
          ),
          showReplace
            ? h(Card, { size: "small", title: "同类构件库替换" },
              cands.length === 0
                ? h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "暂无同类替换方案" })
                : h(List, {
                  size: "small", dataSource: cands, split: true,
                  renderItem: (c) => {
                    const replaced = rep && (rep.libraryId === c.file || rep.libraryId === c.id);
                    return h(List.Item, {
                      style: { padding: "6px 4px" },
                      actions: [h(Button, {
                        size: "small", type: replaced ? "default" : "primary", ghost: !replaced,
                        onClick: () => {
                          if (c.kind === "model") replaceImportedComponentWithModel(inst.instanceId, c.file);
                          else if (c.kind === "lib") replaceImportedComponent(inst.instanceId, c.id);
                          setShowReplace(false);
                        },
                      }, replaced ? "已替换 ✓" : "替换")],
                    },
                      h(Space, { size: 8 },
                        h("span", { style: { fontSize: 15 } }, c.kind === "model" ? "🪑" : "🧩"),
                        h("div", null,
                          h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, c.display),
                          h("div", { style: { fontSize: 12, color: "#86909C" } },
                            c.spec && c.spec.sizeSeries
                              ? Object.keys(c.spec.sizeSeries).map((k) => c.spec.sizeSeries[k].name).join(" / ")
                              : (c.comp ? c.comp.sub : c.key || c.file || ""))
                        )
                      )
                    );
                  },
                })
            )
            : null,
          h(ImportedInfoCard, { entry, spec }),
          h(ImportedSizeSeriesCard, { entry, spec }),
          h(Card, { size: "small", title: "操作" },
            h(Space, { wrap: true },
              h(Button, { size: "small", onClick: () => inst && toggleImportedComponentHidden(inst.instanceId) },
                hidden ? "恢复显示" : "隐藏构件"),
              rep ? h(Button, { size: "small", type: "primary", ghost: true, onClick: () => inst && restoreImportedComponent(inst.instanceId) }, "还原") : null
            )
          )
        );
      }
    }

    // 一级：分类分组卡片
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
      state.importedSelection && state.importedSelection.outOfScope
        ? h(Alert, {
          type: "info", showIcon: true,
          message: `已选中：${state.importedSelection.name}（不在替换范围）`,
          description: "POC 仅支持《构件名称.txt》中提及的构件/材质替换，该构件仅可查看。",
        })
        : null,
      h(Input.Search, {
        placeholder: "搜索构件（名称/种类）…", allowClear: true, size: "small",
        onChange: (e) => setSearch(e.target.value),
      }),
      h("div", { style: { fontSize: 13, color: "#86909C" } }, `共 ${allEntries.length} 类构件（${allEntries.reduce((s, e) => s + e.count, 0)} 个实例）`),
      groups.map(([type, items]) => h("div", { key: type },
        h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129", margin: "8px 0 6px" } },
          `${type} · ${items.length} 类`),
        h("div", { style: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 } },
          items.map((e) => h(Button, {
            key: e.defKey,
            style: {
              height: "auto", padding: 8, flexDirection: "column", alignItems: "stretch",
              textAlign: "left", display: "flex",
            },
            onClick: () => {
              importedNav = { level: 2, defKey: e.defKey, instanceIndex: 0 };
              selectImportedComponent(e.instances[0].instanceId);
            },
          },
            h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 } },
              h("span", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, e.name),
              h(Tag, { color: "blue", style: { margin: 0 } }, `×${e.count}`)
            ),
            h(ImportedThumb, { obj: e.instances[0].group, cacheKey: `def:${e.defKey}` })
          ))
        )
      ))
    );
  }

  function ImportedFinishPanel() {
    const [showTargets, setShowTargets] = useState(false);
    if (!importedCatalog) return h(Empty, { image: Empty.PRESENTED_IMAGE_SIMPLE, description: "暂无构件目录" });
    const entries = [...importedCatalog.values()].filter((e) => e.type === "地面");
    if (importedNav.level === 2 && importedNav.defKey) {
      const entry = importedCatalog.get(importedNav.defKey);
      if (entry && entry.type === "地面") {
        const inst = entry.instances[importedNav.instanceIndex];
        const applied = inst ? state.importedCompMaterialApps[inst.instanceId] : null;
        const rule = entry.rule && entry.rule.type === "material" ? entry.rule.rule : null;
        const texKeys = rule && rule.textures ? rule.textures : ["oak", "marble", "carpet", "paint"];
        const otherFloors = entries.filter((e) => e.defKey !== entry.defKey);
        return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
          h(Space, { size: 8 },
            h(Button, { size: "small", icon: h(I.UndoOutlined, null), onClick: () => { importedNav = { level: 1, defKey: null, instanceIndex: 0 }; uiTick(); } }, "返回"),
            h(Breadcrumb, { items: [{ title: "材质库" }, { title: entry.type }, { title: entry.name }] })
          ),
          h(Card, {
            size: "small",
            onClick: () => setShowTargets(!showTargets),
            style: { cursor: "pointer", borderColor: showTargets ? "#1890FF" : "#E5E6EB" },
            title: "当前构件",
            extra: h(Tag, { color: "blue" }, `${entry.count} 个实例`),
          },
            h("div", { style: { display: "flex", gap: 12, alignItems: "center" } },
              h(ImportedThumb, { obj: inst && inst.group, cacheKey: `inst:${inst ? inst.instanceId : entry.defKey}`, w: 110, h: 90 }),
              h("div", { style: { flex: 1, minWidth: 0 } },
                h("div", { style: { fontWeight: 600, fontSize: 15, color: "#1D2129" } }, entry.name),
                h("div", { style: { fontSize: 12, color: "#86909C", marginTop: 2 } }, "点击卡片可切换其它同类材质构件"),
                h(ImportedInstanceChips, { entry })
              )
            )
          ),
          showTargets && otherFloors.length
            ? h(Card, { size: "small", title: "其它同类材质构件" },
              h(List, {
                size: "small", dataSource: otherFloors, split: true,
                renderItem: (e) => h(List.Item, {
                  style: { padding: "6px 4px" },
                  actions: [h(Button, { size: "small", type: "primary", ghost: true, onClick: () => {
                    importedNav = { level: 2, defKey: e.defKey, instanceIndex: 0 };
                    selectImportedComponent(e.instances[0].instanceId);
                  } }, "查看")],
                },
                  h(Space, { size: 8 },
                    h(ImportedThumb, { obj: e.instances[0].group, cacheKey: `def:${e.defKey}`, w: 64, h: 52 }),
                    h("div", null,
                      h("div", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, e.name),
                      h("div", { style: { fontSize: 12, color: "#86909C" } }, `×${e.count} 实例`)
                    )
                  )
                ),
              })
            )
            : null,
          h(ImportedInfoCard, { entry }),
          h(Card, { size: "small", title: "材质替换（不换模型）" },
            h("div", { style: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 } },
              texKeys.map((k) => {
                const t = D.texLibrary[k];
                if (!t) return null;
                const active = applied === k;
                return h(Button, {
                  key: k,
                  size: "small",
                  style: {
                    height: "auto", padding: "8px 4px", flexDirection: "column",
                    borderColor: active ? "#1890FF" : "#E5E6EB",
                    color: active ? "#1890FF" : "#4E5969",
                    background: active ? "#F0F5FF" : "#FFFFFF",
                  },
                  onClick: () => inst && applyImportedComponentMaterial(inst.instanceId, k),
                },
                  h("span", { style: { display: "block", width: 28, height: 18, borderRadius: 2, background: t.base, border: "1px solid #E5E6EB", marginBottom: 4 } }),
                  h("span", { style: { fontSize: 11, lineHeight: 1.2 } }, t.name)
                );
              })
            ),
            applied ? h(Space, { style: { marginTop: 12 } },
              h(Tag, { color: "blue" }, `已替换：${D.texLibrary[applied].name}`),
              h(Button, { size: "small", onClick: () => inst && restoreImportedComponentMaterial(inst.instanceId) }, "恢复原色")
            ) : null
          )
        );
      }
    }
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 12 } },
      h("div", { style: { fontSize: 13, color: "#86909C" } }, `共 ${entries.length} 类地面/墙顶地构件（${entries.reduce((s, e) => s + e.count, 0)} 个实例）`),
      h("div", { style: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 } },
        entries.map((e) => h(Button, {
          key: e.defKey,
          style: { height: "auto", padding: 8, flexDirection: "column", alignItems: "stretch", textAlign: "left", display: "flex" },
          onClick: () => {
            importedNav = { level: 2, defKey: e.defKey, instanceIndex: 0 };
            selectImportedComponent(e.instances[0].instanceId);
          },
        },
          h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 } },
            h("span", { style: { fontSize: 13, fontWeight: 600, color: "#1D2129" } }, e.name),
            h(Tag, { color: "blue", style: { margin: 0 } }, `×${e.count}`)
          ),
          h(ImportedThumb, { obj: e.instances[0].group, cacheKey: `def:${e.defKey}` })
        ))
      )
    );
  }

  function FinishPanel() {
    const imported = state.renderMode === "imported";
    if (imported) return h(ImportedFinishPanel);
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
    if (imported) return h(ImportedModelPanel);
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
      return h(Card, { size: "small", style: { marginBottom: 12 }, title: ambient ? "☀️ 环境光（自然光 + 基础照明）" : `💡 ${lamp.name}` },
        h(Space, { direction: "vertical", style: { width: "100%" } },
          h(Space, { style: { justifyContent: "space-between", width: "100%" } },
            h("span", { style: { fontSize: 13, color: "#4E5969" } }, "开关"),
            h(Switch, { checked: lamp.on, onChange: (v) => setLight(ambient ? "ambient" : lamp.id, "on", v) })
          ),
          h(Space, { style: { width: "100%" } },
            h("span", { style: { width: 44, fontSize: 12, color: "#4E5969" } }, "照度"),
            h(Slider, {
              style: { flex: 1 }, min: 0, max: ambient ? 800 : 500, value: lux,
              onChange: (v) => { setLux(v); setLight(ambient ? "ambient" : lamp.id, "lux", v); },
            }),
            h("span", { style: { width: 60, textAlign: "right", fontSize: 12, color: "#1D2129" } }, `${lux} lx`)
          ),
          h(Space, { style: { width: "100%" } },
            h("span", { style: { width: 44, fontSize: 12, color: "#4E5969" } }, "色温"),
            h(Slider, {
              style: { flex: 1 }, min: 2700, max: 6500, step: 100, value: kelvin,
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
        ? h(Alert, { type: "info", showIcon: true, message: "展示模式仅支持环境光", description: "已导入模型的灯光由模型自带，暂不在面板中调节。" })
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
    const { rows, totals } = computeQTO();
    const imported = state.renderMode === "imported";
    const columns = [
      { title: "编号", dataIndex: "no", width: 48 },
      { title: "构件", dataIndex: "label" },
      { title: "规格", dataIndex: "spec" },
      { title: "单位", dataIndex: "unit", width: 56 },
      { title: "数量", dataIndex: "qtyTxt", width: 70 },
      { title: "单价(元)", dataIndex: "priceTxt", width: 90 },
      { title: "合价(元)", dataIndex: "amountTxt", width: 96 },
    ];
    const data = rows.map((r, i) => ({
      key: r.key, no: i + 1, label: r.label, spec: r.spec, unit: r.unit,
      qtyTxt: r.qty.toFixed(r.unit === "㎡" ? 1 : r.unit === "m" ? 2 : 0),
      priceTxt: fmtMoney(r.price),
      amountTxt: fmtMoney(r.price * r.qty),
    }));
    return h("div", { style: { display: "flex", flexDirection: "column", gap: 16 } },
      imported
        ? h(Alert, { type: "warning", showIcon: true, message: "展示模式", description: "当前清单与二维图纸为内置示例数据，导入模型暂未映射构件库。" })
        : null,
      h(Card, { size: "small", title: "输出操作" },
        h(Space, { wrap: true },
          h(Button, { icon: h(I.SaveOutlined), onClick: () => saveSnapshot() }, "存档当前模型"),
          h(Button, { type: "primary", icon: h(I.FileExcelOutlined), onClick: exportCSV }, "导出算量算价清单"),
          h(Button, { icon: h(I.FileTextOutlined), onClick: openPlan }, "生成二维图纸")
        )
      ),
      h(Card, { size: "small", title: "算量算价汇总" },
        h("div", { style: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 } },
          h(Statistic, { title: "构件/材料项数", value: rows.length, suffix: "项" }),
          h(Statistic, { title: "清单总价", value: totals.total, precision: 0, prefix: "¥" }),
          h(Statistic, { title: "其中材料费", value: totals.material, precision: 0, prefix: "¥" }),
          h(Statistic, { title: "人工 + 运输", value: totals.labor + totals.transport, precision: 0, prefix: "¥" })
        )
      ),
      h(Card, { size: "small", title: imported ? "算量算价清单（示例数据）" : "算量算价清单" },
        h(Table, {
          size: "small", columns, dataSource: data, rowClassName: (_, i) => (i % 2 ? "antd-zebra" : ""),
          pagination: { pageSize: 8, position: ["bottomRight"], showTotal: (t) => `共 ${t} 项` },
          scroll: { x: 640 },
        })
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
            h(Breadcrumb.Item, null, scene.name)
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
                  ? "拖拽旋转 · 滚轮缩放 · Shift/右键平移 · 点击构件选中并替换；先打开“材质”面板再点击可选中整面材质"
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
    replaceImportedComponentWithModel: (instanceId, filename) => replaceImportedComponentWithModel(instanceId, filename),
    restoreImportedComponent: (instanceId) => restoreImportedComponent(instanceId),
    toggleImportedComponentHidden: (instanceId) => toggleImportedComponentHidden(instanceId),
    switchImportedSize: (instanceId, sizeKey) => switchImportedSize(instanceId, sizeKey),
    selectImportedMaterial: (materialGroupId, mesh) => selectImportedMaterial(materialGroupId, mesh),
    applyImportedMaterial: (materialGroupId, texId) => applyImportedMaterial(materialGroupId, texId),
    restoreImportedMaterial: (materialGroupId) => restoreImportedMaterial(materialGroupId),
    applyImportedComponentMaterial: (instanceId, texId) => applyImportedComponentMaterial(instanceId, texId),
    restoreImportedComponentMaterial: (instanceId) => restoreImportedComponentMaterial(instanceId),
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
      compMaterialApps: state.importedCompMaterialApps,
      componentCount: state.importedComponents ? state.importedComponents.size : 0,
      materialGroupCount: state.importedMaterialMeshes ? state.importedMaterialMeshes.size : 0,
    }),
    importedPanelNav: () => ({ ...importedNav }),
    importedCatalogSummary: () => !importedCatalog ? [] : [...importedCatalog.values()].map((e) => ({
      name: e.name, defKey: e.defKey, type: e.type, count: e.count,
    })),
    renderThumbnail: async (instanceId) => {
      const info = state.importedComponents && state.importedComponents.get(instanceId);
      if (!info) return "";
      return await renderObjectThumbnail(info.group);
    },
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
