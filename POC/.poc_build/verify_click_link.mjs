import { chromium } from "playwright";

const url = "http://127.0.0.1:8321/%E6%BC%94%E7%A4%BA/index.html";
const dir = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });
const errors = [];
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });
const picks = [];
page.on("console", (m) => { if (m.text().startsWith("DEBUGPICK")) picks.push(m.text()); });

await page.goto(url, { waitUntil: "load" });
for (let i = 0; i < 120; i++) {
  const mode = await page.evaluate(() => window.__POC_APP__.getState().renderMode);
  if (mode === "imported") break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1200);

const report = {};

/* 多角度扫描：在候选实例的表面顶点采样，命中自校验后返回可点击屏幕点 */
async function findAndClick(instanceIds, angles, maxInstances = 12) {
  const pt = await page.evaluate(({ ids, angs, max }) => {
    const api = window.__POC_APP__.threeApi;
    const st = window.__POC_APP__.getState();
    const rect = api.renderer.domElement.getBoundingClientRect();
    const raycaster = new THREE.Raycaster();
    raycaster.near = 0.05;
    const resolveTop = (obj) => {
      let n = obj;
      while (n && !n.userData.isComponent) n = n.parent;
      while (n && n.parent && n.parent.userData.isComponent) n = n.parent;
      return n;
    };
    const v3 = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (const a of angs) {
      api.camera.position.set(a.pos[0], a.pos[1], a.pos[2]);
      api.camera.lookAt(a.target[0], a.target[1], a.target[2]);
      api.camera.updateProjectionMatrix();
      api.camera.updateMatrixWorld(true);
      for (const instId of ids.slice(0, max)) {
        const info = st.importedComponents.get(instId);
        if (!info) continue;
        const pts = [];
        info.group.traverse((o) => {
          if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
          const pos = o.geometry.attributes.position;
          const step = Math.max(1, Math.floor(pos.count / 50));
          for (let n = 0; n < pos.count; n += step) {
            v3.fromBufferAttribute(pos, n).applyMatrix4(o.matrixWorld);
            pts.push(v3.clone());
          }
        });
        // 补充包围盒顶面网格点，覆盖几何顶点稀疏的扁平构件（如地板）
        const box = new THREE.Box3().setFromObject(info.group);
        const bsz = box.getSize(new THREE.Vector3());
        for (let gx = 0; gx <= 4; gx++) for (let gz = 0; gz <= 4; gz++) {
          pts.push(new THREE.Vector3(
            box.min.x + bsz.x * gx / 4, box.min.y + 0.02, box.min.z + bsz.z * gz / 4));
        }
        for (const sp of pts) {
          p.copy(sp).project(api.camera);
          if (p.z > 1 || p.z < -1) continue;
          const x = rect.left + (p.x + 1) / 2 * rect.width;
          const y = rect.top + (1 - p.y) / 2 * rect.height;
          if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
          const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
          raycaster.setFromCamera(ndc, api.camera);
          const hits = raycaster.intersectObjects(api.gltfRoot.children, true);
          if (!hits.length) continue;
          const top = resolveTop(hits[0].object);
          if (top && top.userData.instanceId === instId) {
            // MouseEvent.clientX/Y 是整数：用取整坐标重新验证后再派发
            const ix = Math.round(x), iy = Math.round(y);
            const ndc2 = new THREE.Vector2(((ix - rect.left) / rect.width) * 2 - 1, -((iy - rect.top) / rect.height) * 2 + 1);
            raycaster.setFromCamera(ndc2, api.camera);
            const hits2 = raycaster.intersectObjects(api.gltfRoot.children, true);
            const top2 = hits2.length ? resolveTop(hits2[0].object) : null;
            if (!top2 || top2.userData.instanceId !== instId) continue;
            // 在同一任务内派发合成点击，避免相机在渲染帧中被 OrbitControls 拉回
            api.renderer.domElement.dispatchEvent(new MouseEvent("click", {
              clientX: ix, clientY: iy, bubbles: true, cancelable: true, view: window,
            }));
            return { instId, x: ix, y: iy, reHit: top2.userData.instanceId };
          }
        }
      }
    }
    return null;
  }, { ids: instanceIds, angs: angles, max: maxInstances });
  await page.waitForTimeout(600);
  return pt;
}

const ANG_DEFAULT = { pos: [-7.44, 1.66, -5.6], target: [43.7, 1.66, -6.32] };
const ANG_DINING = { pos: [4, 2.6, -1], target: [-1.7, 1, -7.9] };
const ANG_TOP = { pos: [-1.7, 14, -7.9], target: [-1.7, 0, -7.9] };
const ANG_LAMP = { pos: [-1.7, 1.8, -4.8], target: [-1.7, 3.4, -7.9] };

const catInstances = await page.evaluate(() => {
  const cat = window.__POC_APP__.buildModelCatalog();
  const fin = window.__POC_APP__.buildFinishCatalog();
  const ids = (entry) => entry.instances.map((x) => x.instanceId);
  return {
    chairs: ids(cat.find((c) => c.key === "家具_桌椅组合_硬垫椅子")),
    floors: ids(fin.find((c) => c.defName === "墙顶地_地面_拼花地板")),
    lamps: ids(cat.find((c) => c.key === "lamp")),
  };
});

/* 1. 点击硬垫椅子实例 → 模型面板二级 + 选中卡片 + 卡片可见 */
report.modelClick = await (async () => {
  const clicked = await findAndClick(catInstances.chairs, [ANG_DEFAULT, ANG_DINING, ANG_TOP]);
  if (!clicked) return { ok: false, reason: "no clickable chair" };
  report.clickInfo = { clicked };
  return page.evaluate((instId) => {
    const st = window.__POC_APP__.getState();
    const sel = st.importedSelection;
    const card = document.querySelector(".panel-scroll .pl-card.selected");
    const panel = document.querySelector(".panel-scroll");
    let visible = false;
    if (card && panel) {
      const cr = card.getBoundingClientRect(), pr = panel.getBoundingClientRect();
      visible = cr.top >= pr.top - 2 && cr.bottom <= pr.bottom + 2;
    }
    return {
      ok: true,
      tool: st.activeTool,
      selOk: sel && sel.type === "component" && sel.instanceId === instId,
      defName: st.modelNav.defName,
      level: st.modelNav.level,
      cardSelected: !!card,
      cardId: card ? card.id : null,
      visible,
    };
  }, clicked.instId);
})();

/* 2. 点击拼花地板实例 → 材质面板二级 + 选中卡片 */
report.finishClick = await (async () => {
  const clicked = await findAndClick(catInstances.floors, [ANG_DEFAULT, ANG_TOP, ANG_DINING]);
  if (!clicked) return { ok: false, reason: "no clickable floor" };
  report.clickInfo.finish = clicked;
  return page.evaluate((instId) => {
    const st = window.__POC_APP__.getState();
    const sel = st.importedSelection;
    return {
      ok: true,
      tool: st.activeTool,
      selOk: sel && sel.type === "component" && sel.instanceId === instId,
      finishNav: st.finishNav,
      modelNav: st.modelNav,
      cardSelected: !!document.querySelector(".panel-scroll .pl-card.selected"),
    };
  }, clicked.instId);
})();

/* 3. 点击灯具实例 → 模型面板“灯具”二级 + 汇总卡片选中 */
report.lampClick = await (async () => {
  const clicked = await findAndClick(catInstances.lamps, [ANG_LAMP, ANG_TOP], 10);
  if (!clicked) return { ok: false, reason: "no clickable lamp" };
  report.clickInfo.lamp = clicked;
  return page.evaluate(() => {
    const st = window.__POC_APP__.getState();
    return {
      ok: true,
      tool: st.activeTool,
      defName: st.modelNav.defName,
      level: st.modelNav.level,
      cardSelected: !!document.querySelector(".panel-scroll .pl-card.selected"),
      showsLamp: document.querySelector(".panel-scroll").innerText.includes("灯具"),
    };
  });
})();

/* 4. 点击库外组件 → 无任何反应 */
report.noReaction = await (async () => {
  const targets = await page.evaluate(() => {
    const st = window.__POC_APP__.getState();
    const finIds = new Set(window.__POC_APP__.buildFinishCatalog().flatMap((c) => c.instances.map((x) => x.instanceId)));
    const modIds = new Set(window.__POC_APP__.buildModelCatalog().flatMap((c) => c.instances.map((x) => x.instanceId)));
    const pref = [], rest = [];
    for (const info of st.importedComponents.values()) {
      if (finIds.has(info.instanceId) || modIds.has(info.instanceId)) continue;
      const def = info.definitionName || info.name;
      (def.startsWith("组#") || def.startsWith("组件#") || def.includes("3d66") ? pref : rest).push(info.instanceId);
    }
    return [...pref, ...rest.slice(0, 10)];
  });
  if (!targets.length) return { ok: false, reason: "no non-catalog instance" };
  const before = await page.evaluate(() => {
    const st = window.__POC_APP__.getState();
    return JSON.stringify({ tool: st.activeTool, sel: st.importedSelection, nav: st.modelNav });
  });
  const clicked = await findAndClick(targets, [ANG_TOP], 250);
  if (!clicked) return { ok: false, reason: "no clickable non-catalog point" };
  const after = await page.evaluate((instId) => {
    const st = window.__POC_APP__.getState();
    const info = st.importedComponents.get(instId);
    let lit = 0;
    info.group.traverse((o) => {
      if (o.isMesh && o.material && o.material.emissive && o.material.emissiveIntensity > 0.1
        && (o.material.emissive.r + o.material.emissive.g + o.material.emissive.b) > 0.1) lit++;
    });
    return JSON.stringify({ tool: st.activeTool, sel: st.importedSelection, nav: st.modelNav }) + "|LIT:" + lit;
  }, clicked.instId);
  const [statePart, litPart] = after.split("|LIT:");
  return {
    ok: true,
    unchanged: before === statePart,
    notHighlighted: litPart === "0",
  };
})();

report.errors = errors.slice(0, 8);
report.picks = picks;
console.log(JSON.stringify(report, null, 2));
await browser.close();
