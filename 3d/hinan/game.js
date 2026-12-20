/* =========================================================
 * 3D防災教材 番外編「地震からにげろ！完全避難チャレンジ」（stage-id: hinan）
 *  高難度タイムアタック専用：100cm 目線で4つのエリアを連続で脱出（通し120秒・装備は2つまで）
 *   AREA 1 マンション5階の自室 → AREA 2 停電マンション → AREA 3 余震の通学路・商店街 → AREA 4 学校・体育館（避難所）
 *  CLAUDE.md の3部構成の例外（第2部・第3部はない）。共通エンジン（3d/core/）＋ ステージ定義（world.js / data.js / textures.js）
 *  出口を通るたびに次のエリアの3Dシーンへ作り直す（1エリア分だけを持つので iPad・スマホでも軽い）
 * ========================================================= */
import {
  THREE, $, params, SPEED, LQ, IS_TOUCH, LOW_POWER, EYE, createRenderer, renderScaler, precompile,
  ease, tweens, tween, wait, stepTweens, anyMovingTween, fallers, setFallScene, drop, updateFallers,
  shapes, disposeTree, lookAngles, angleDelta, createShaker, ringCanvasTexture, headOn, slideAround, barelyMoved, onTop,
} from "../core/engine.js?v=20261222";
import { createInput } from "../core/input.js?v=20261222";
import { createUI, makeFuri, plain, arrowFor, createMinimap } from "../core/ui.js?v=20261222";
import { recStore } from "../core/flow.js?v=20261222";
import { gateOnLoad, tryUnlock } from "../core/lock.js?v=20261222";
import * as SND from "../audio3d.js?v=20261222";
import { svg, injectSprite, iconTokens } from "../icons.js?v=20261222";
import * as TX from "../textures.js?v=20261222";
import { PASSCODE_ENABLED } from "./config.js?v=20261222";
import {
  TIME_LIMIT, MAX_HOLD, PICK_SEC, TRIP_LOSS, AREAS_INFO, ITEMS, ITEM_ORDER, DUMMY, HAZARDS, TIMEOUT, TRIPS, RANKS, rankOf, RANK_MSG,
} from "./data.js?v=20261222";
import * as W from "./world.js?v=20261222";

const STAGE_ID = "hinan";
injectSprite();
const furi = makeFuri(iconTokens);
const { PR, AREA, CYCLE } = W;
const fmt = (s) => Math.max(0, s).toFixed(1);
const SEC = () => furi("{秒|びょう}");

/* ---------------------------------------------------------
 * 描画の準備
 * --------------------------------------------------------- */
const canvas = $("c3d");
const renderer = createRenderer(canvas);
const setRenderScale = renderScaler(renderer);
let shadowDirty = 4;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x9a8778, 20, 80);
scene.background = new THREE.Color(0x9a8778);
const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 160);
camera.rotation.order = "YXZ";
scene.add(camera);
setFallScene(scene, () => SND.playTap(0.12 + Math.random() * 0.15));
const S = shapes(scene);
const M = W.makeMaterials();

// 懐中電灯（カメラに付けたスポットライト。ライトの数を変えないよう、常に置いて強さだけ変える）
const flash = new THREE.SpotLight(0xfff2dc, 0, 16, 0.5, 0.45, 1.5);
flash.position.set(0.12, -0.18, 0);
flash.target.position.set(0, -0.7, -4);
camera.add(flash);
camera.add(flash.target);

const ENV_MATS = [];
(function makeEnvironment() {
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene();
  es.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 0.78, 0.75).multiplyScalar(1.4), side: THREE.BackSide })));
  const gnd = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x4f4a44 }));
  gnd.rotation.x = -Math.PI / 2;
  es.add(gnd);
  const env = pm.fromScene(es, 0.04).texture;
  pm.dispose();
  for (const [m, k] of W.envMaterials(M)) {
    m.envMap = env;
    m.envMapIntensity = k;
    ENV_MATS.push(m);
  }
})();
const SHARED_MATS = new Set(Object.values(M).flatMap((v) => (Array.isArray(v) ? v : [v])));

/* ---------------------------------------------------------
 * 状態
 * --------------------------------------------------------- */
const R = {};
const L = {};
const world = { area: 1, practice: false };
let state = "title"; // title | lock | intro | trans | play | action | trip | dead | exit | clear | pclear
let gen = 0;
let timeScale = 1;
let elapsed = 0; // 通しの経過時間（4エリア合計）
let timerOn = false;
let cycT = 0; // 周期的な危険（看板・吊り照明）の時計
let heartAcc = 0;
let hintsShown = false;
let doorOpen = false;
let unlocked = false;
let aftershockDone = false;
const eq = { flashlight: false, helmet: false, shoes: false, towel: false };
const held = [];
let run = newRun();
let attempt = { trips: 0, picks: 0, dummy: false, lost: 0 };
const remaining = () => Math.max(0, TIME_LIMIT - elapsed);
const rec = recStore(`kiken3d-${STAGE_ID}-v1`);
const player = { x: 0, z: 0, yaw: 0, pitch: 0, eye: EYE.child, crouch: 0, bob: 0, roll: 0 };
const shaker = createShaker();
const { ui, toast, guide, layoutVars, showHints, hideHints, ripple, flash: flashEl, runGauge, exitDir } = createUI(furi);
const def = () => AREA[world.area];

function newRun() {
  return { misses: 0, splits: [], snap: null, startedAt: Date.now(), partial: false };
}
/** エリア開始時の状態（「このエリアからやり直す」で戻す） */
function takeSnap() {
  run.snap = { area: world.area, elapsed, held: [...held], attempt: { ...attempt }, aftershockDone, splits: [...run.splits] };
}

/* ---------------------------------------------------------
 * アイテム（AREA 1 に配置。3Dモデル）
 * --------------------------------------------------------- */
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.5, ...o });
function buildItems() {
  const { B, cyl } = S;
  const P = def().items;
  const place = (o, id, rotY = 0) => {
    o.position.set(P[id][0], P[id][2], P[id][1]);
    o.rotation.y = rotY;
    scene.add(o);
    R[id] = o;
  };
  // LED懐中電灯（黒い本体・銀の頭・ほんのり光るレンズ）
  const fl = new THREE.Group();
  const body = cyl(0.028, 0.028, 0.2, std({ color: 0x1d2226, roughness: 0.35, metalness: 0.4 }), 0, 0, 0, fl, 12);
  body.rotation.z = Math.PI / 2;
  body.position.set(0, 0.035, 0);
  const head = cyl(0.045, 0.032, 0.06, std({ color: 0xb8bcc0, metalness: 0.8, roughness: 0.3 }), 0, 0, 0, fl, 14);
  head.rotation.z = Math.PI / 2;
  head.position.set(0.12, 0.04, 0);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.04, 14), std({ color: 0xfff3c8, emissive: 0xffe9a8, emissiveIntensity: 0.9 }));
  lens.rotation.y = Math.PI / 2;
  lens.position.set(0.151, 0.04, 0);
  fl.add(lens);
  place(fl, "flashlight", 0.4);
  // ヘルメット（白・つば・あごひも）
  const hm = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0xf4f4f0, roughness: 0.3 }));
  dome.castShadow = true;
  hm.add(dome);
  hm.add(new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.17, 0.02, 18), std({ color: 0xe8e8e2 })));
  B(0.3, 0.012, 0.02, std({ color: 0x2f5f9e }), 0, 0.06, 0.13, hm, { cast: false });
  place(hm, "helmet", 0.6);
  hm.rotation.set(0.15, 0.6, 0.1);
  // 運動ぐつ（2足）
  const sh = new THREE.Group();
  for (const dx of [-0.07, 0.07]) {
    const sole = B(0.1, 0.03, 0.25, std({ color: 0xf2f2ee }), dx, 0, 0, sh);
    sole.castShadow = false;
    B(0.09, 0.07, 0.17, std({ color: 0x2f6fbe, roughness: 0.7 }), dx, 0.03, 0.03, sh);
    B(0.088, 0.03, 0.06, std({ color: 0xf2f2ee }), dx, 0.1, 0.07, sh, { cast: false });
  }
  place(sh, "shoes", -0.5);
  // ハンカチ・タオル（たたんだ布）
  const tw = new THREE.Group();
  B(0.26, 0.04, 0.2, std({ map: TX.fabricMaps("#9fc3e0", 2).map, roughness: 0.95 }), 0, 0, 0, tw);
  B(0.26, 0.012, 0.2, std({ color: 0xffffff, roughness: 0.95 }), 0, 0.04, 0, tw, { cast: false });
  place(tw, "towel", 0.3);
  // 誘惑ダミー：光るゲーム機
  const gm = new THREE.Group();
  B(0.24, 0.025, 0.11, std({ color: 0x2b2f3a, roughness: 0.3 }), 0, 0, 0, gm);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.07), std({ color: 0x7ad0ff, emissive: 0x5ac8ff, emissiveIntensity: 1.6 }));
  scr.rotation.x = -Math.PI / 2;
  scr.position.set(0, 0.027, 0);
  gm.add(scr);
  for (const dx of [-0.09, 0.09]) B(0.03, 0.006, 0.03, std({ color: dx < 0 ? 0xe04848 : 0x48a8e0 }), dx, 0.025, 0, gm, { cast: false });
  place(gm, "dummy", 0.25);
}

/* ---------------------------------------------------------
 * マーカー（アイテムの上のアイコン）
 * --------------------------------------------------------- */
const markerTex = {};
const getTex = (key, make) => (markerTex[key] ||= make());
const markers = [];
function addMarker(tex, follow, id) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.scale.setScalar(0.26);
  s.renderOrder = 10;
  scene.add(s);
  markers.push({ sprite: s, follow, id });
}
function updateMarkers(t) {
  const on = state === "play" || state === "action" || state === "trip";
  for (const m of markers) {
    const p = m.follow.getWorldPosition(new THREE.Vector3());
    m.sprite.position.set(p.x, p.y + 0.42 + Math.sin(t * 3) * 0.03, p.z);
    m.sprite.visible = on && m.follow.visible && (m.id === "dummy" ? !attempt.dummy : !eq[m.id]);
  }
}

/* ---------------------------------------------------------
 * 直接タップ（見えない当たり判定・光るリング）
 * --------------------------------------------------------- */
const TAP_RANGE = 2.6;
const tapProxies = [];
const tapRings = [];
const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
const ringTex = ringCanvasTexture();
function addProxy(target, geo, parent, pos, ringAt, ringSize = 0.5) {
  const m = new THREE.Mesh(geo, proxyMat);
  m.position.set(...pos);
  (parent || scene).add(m);
  m.userData.tapTarget = target;
  tapProxies.push({ mesh: m, target });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, transparent: true, depthWrite: false, depthTest: false, fog: false, opacity: 0 }));
  sp.renderOrder = 9;
  sp.scale.setScalar(ringSize);
  sp.visible = false;
  scene.add(sp);
  tapRings.push({ sprite: sp, target, base: ringSize, at: ringAt, proxy: m });
}
function buildTapTargets() {
  tapProxies.length = 0;
  tapRings.length = 0;
  const sphere = (r) => new THREE.SphereGeometry(r, 12, 8);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  if (world.area === 1) {
    for (const id of ITEM_ORDER) addProxy({ type: "item", id }, sphere(0.32), R[id], [0, 0.08, 0], null, 0.5);
    addProxy({ type: "dummy", id: "dummy" }, sphere(0.28), R.dummy, [0, 0.05, 0], null, 0.45);
    addProxy({ type: "door" }, box(1.1, 2.1, 0.5), null, [2.0, 1.05, -12.0], [2.0, 1.0, -11.9], 0.8);
  }
  if (world.area === 2) addProxy({ type: "unlock" }, box(0.5, 0.7, 0.7), null, [2.85, -6.6 + 1.15, -30.6], [2.9, -6.6 + 1.15, -30.6], 0.6);
}
function actionFor(t) {
  if (!t) return null;
  if (t.type === "item") return R[t.id] && R[t.id].visible && !eq[t.id] ? { type: "item", id: t.id } : null;
  if (t.type === "dummy") return R.dummy && R.dummy.visible && !attempt.dummy ? { type: "dummy", id: "dummy" } : null;
  if (t.type === "door") return world.area === 1 && !doorOpen ? { type: "door" } : null;
  if (t.type === "unlock") return world.area === 2 && !unlocked ? { type: "unlock" } : null;
  return null;
}
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
function targetDistance(t) {
  if (t.type === "door") return dist2(player.x, player.z, ...def().door.at);
  if (t.type === "unlock") return dist2(player.x, player.z, ...def().panel.at);
  const p = tapProxies.find((q) => q.target.type === t.type && q.target.id === t.id);
  if (!p) return Infinity;
  const w = p.mesh.getWorldPosition(new THREE.Vector3());
  return dist2(player.x, player.z, w.x, w.z);
}
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
function pickTarget(cx, cy) {
  const r = canvas.getBoundingClientRect();
  _ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  _ray.setFromCamera(_ndc, camera);
  _ray.far = 30;
  const hits = _ray.intersectObjects(tapProxies.map((p) => p.mesh), false);
  if (!hits.length) return null;
  // 壁などにさえぎられた物は反応させない（見えている物だけ）
  const solid = _ray.intersectObjects(R.occluders || [], false)[0];
  if (solid && solid.distance < hits[0].distance - 0.3) return null;
  return hits[0].object.userData.tapTarget;
}
function handleTap(cx, cy) {
  if (state !== "play") return;
  const t = pickTarget(cx, cy);
  if (!t) return;
  const a = actionFor(t);
  if (!a) return;
  if (targetDistance(t) > TAP_RANGE) {
    ripple(cx, cy, true);
    SND.playNope();
    toast("もう{少|すこ}し{近|ちか}づこう！", false, 1500);
    return;
  }
  ripple(cx, cy);
  curAction = a;
  doAction();
}
function updateTapRings(t) {
  const active = state === "play";
  for (const r of tapRings) {
    const a = active && actionFor(r.target);
    const near = a && targetDistance(r.target) <= TAP_RANGE;
    const sp = r.sprite;
    if (!near) {
      if (sp.visible) { sp.material.opacity *= 0.8; if (sp.material.opacity < 0.03) sp.visible = false; }
      continue;
    }
    sp.visible = true;
    if (r.at) sp.position.set(...r.at);
    else r.proxy.getWorldPosition(sp.position);
    const k = 0.5 + 0.5 * Math.sin(t * 4);
    sp.material.opacity = 0.55 + 0.35 * k;
    sp.scale.setScalar(r.base * (0.92 + 0.16 * k));
  }
}

/* ---------------------------------------------------------
 * 当たり判定
 * --------------------------------------------------------- */
function walkAreas() {
  const d = def();
  const list = d.areas.slice();
  if ((world.area === 1 && doorOpen) || (world.area === 2 && unlocked)) list.push(d.doorPass);
  return list;
}
function obstacles() {
  const d = def();
  const list = d.furn.slice();
  if (world.area === 1 && !doorOpen) list.push(d.doorBlock);
  d.trips.forEach((o, i) => list.push([...o.slice(0, 4), "trip", i]));
  return list;
}
/** その場所に立てない理由：null | "area" | "furn" | { trip: 番号 } */
function blockedBy(x, z) {
  if (!walkAreas().some(([x1, x2, z1, z2]) => x >= x1 && x <= x2 && z >= z1 && z <= z2)) return "area";
  for (const o of obstacles()) {
    const [x1, x2, z1, z2] = o;
    if (x > x1 - PR && x < x2 + PR && z > z1 - PR && z < z2 + PR) return o[4] === "trip" ? { trip: o[5] } : "furn";
  }
  return null;
}
const walkable = (x, z) => blockedBy(x, z) === null;

/* ---------------------------------------------------------
 * エリアの作り直し（出口を通るたびに次のエリアへ）
 * --------------------------------------------------------- */
const minimaps = {};
let minimap = null;
const FOG = { 1: [0x6e6470, 12, 40], 2: [0x4a4a5c, 8, 40], 3: [0x9a8778, 22, 85], 4: [0x9a8778, 22, 85] };
function resetWorld(area) {
  gen++;
  world.area = area;
  tweens.length = 0;
  fallers.length = 0;
  markers.length = 0;
  shaker.amount = 0;
  shadowDirty = 4;
  timeScale = 1;
  SND.stopRumble();
  for (const o of [...scene.children]) {
    if (o === camera) continue;
    scene.remove(o);
    disposeTree(o, SHARED_MATS, (t) => t === ringTex || Object.values(markerTex).includes(t));
  }
  for (const k of Object.keys(R)) delete R[k];
  for (const k of Object.keys(L)) delete L[k];
  const [fc, fn, ff] = FOG[area];
  scene.fog.color.set(fc);
  scene.background.set(fc);
  scene.fog.near = fn;
  scene.fog.far = ff;
  R.fogBase = { color: scene.fog.color.clone(), near: fn, far: ff };

  W.buildArea({ scene, M, S, R, area });
  W.buildLights(area, scene, L, LOW_POWER);
  if (area === 1) buildItems();
  // 直接タップを壁でさえぎる（大きな箱だけ）
  R.occluders = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.geometry.type !== "BoxGeometry") return;
    const p = o.geometry.parameters;
    if (p.height > 1.5 && Math.max(p.width, p.depth) > 0.5) R.occluders.push(o);
    if (o.castShadow) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 0.09) o.castShadow = false;
    }
  });
  doorOpen = false;
  unlocked = false;
  cycT = 0;
  heartAcc = 0;
  R.tripCool = {};
  R.stepOn = {};
  R.noted = {};
  if (area === 1) {
    for (const id of ITEM_ORDER) {
      if (eq[id]) R[id].visible = false;
      addMarker(getTex("item-" + id, () => TX.iconMarkerTexture(ITEMS[id].icon, "rgba(228, 111, 46, 0.95)")), R[id], id);
    }
    if (attempt.dummy) R.dummy.visible = false;
    addMarker(getTex("item-dummy", () => TX.iconMarkerTexture(DUMMY.icon, "rgba(228, 111, 46, 0.95)")), R.dummy, "dummy");
  }
  // 砂ぼこり（AREA 3：倒壊した家のまわり）
  if (area === 3) {
    const n = 120;
    const pos = new Float32Array(n * 3);
    const z = AREA[3].zones.dust;
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -3 + Math.random() * 6;
      pos[i * 3 + 1] = Math.random() * 2.6;
      pos[i * 3 + 2] = z.z1 + Math.random() * (z.z2 - z.z1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    R.puff = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xd8cbb4, size: 0.13, transparent: true, opacity: 0.55, depthWrite: false }));
    scene.add(R.puff);
  }
  buildTapTargets();
  minimap = minimaps[area];
  minimap.size();
  const d = def();
  player.x = d.spawn.x;
  player.z = d.spawn.z;
  player.eye = EYE.child;
  player.crouch = 0;
  player.roll = 0;
  player.bob = 0;
  const a = lookAngles(player.x, player.z, player.eye + W.floorY(area, player.z), ...d.spawn.look);
  player.yaw = a.yaw;
  player.pitch = a.pitch;
  $("smoke").style.opacity = 0;
  $("pulse").classList.remove("is-on");
  $("telop").hidden = true;
  $("fade").classList.remove("is-on");
  $("hurt").classList.remove("is-on");
  $("head-guard").hidden = true;
  lastAction = "";
  guide.reset();
  exitDir.reset();
}

/* ---------------------------------------------------------
 * UI（HUD）
 * --------------------------------------------------------- */
function renderArea() {
  const n = world.area;
  const pips = [1, 2, 3, 4].map((i) => `<i class="${i < n ? "is-done" : i === n ? "is-cur" : ""}"></i>`).join("");
  $("hud-area").innerHTML = world.practice
    ? `<b>操作確認</b><span class="area-name"><span>${furi("{危険|きけん}・{時間|じかん}{制限|せいげん}なし")}</span></span>`
    : `<b>AREA ${n}<small>/4</small></b><span class="area-pips" aria-hidden="true">${pips}</span><span class="area-name"><span>${furi(AREAS_INFO[n - 1].short)}</span></span>`;
  $("hud-area").dataset.area = n;
}
function renderHUD() {
  const pr = world.practice;
  renderArea();
  $("hud-timer").hidden = pr;
  $("hud-stat").hidden = pr;
  $("hud-trip").hidden = pr;
  $("hud-practice").hidden = !pr;
  if (pr) renderPractice();
  const ul = $("equip-list");
  ul.innerHTML = "";
  for (let i = 0; i < MAX_HOLD; i++) {
    const id = held[i];
    const li = document.createElement("li");
    if (id) {
      const it = ITEMS[id];
      li.className = "is-on";
      li.dataset.item = id;
      li.title = it.plain;
      li.innerHTML = `<span class="eq-icon">${svg(it.icon)}</span><span class="eq-name">${furi(it.name)}</span>`;
    } else {
      li.className = "is-empty";
      li.innerHTML = `<span class="eq-icon">${svg("bag")}</span><span class="eq-name">${furi("{空|あ}き")}</span>`;
    }
    ul.appendChild(li);
  }
  if (attempt.dummy) {
    const li = document.createElement("li");
    li.className = "is-dummy";
    li.title = "ゲーム機（役に立たない）";
    li.innerHTML = `<span class="eq-icon">${svg(DUMMY.icon)}</span><span class="eq-name">${furi("{役|やく}に{立|た}たない")}</span>`;
    ul.appendChild(li);
  }
  $("hud-miss").textContent = run.misses;
  $("hud-trips").textContent = attempt.trips;
  requestAnimationFrame(layoutVars);
}
function showPlayUI(on) {
  $("hud").hidden = !on;
  $("pad").hidden = !on;
  $("look-hint").hidden = !on;
  $("minimap").hidden = !on;
  $("btn-turn").hidden = !on;
  if (!on) {
    canvas.classList.remove("is-hover");
    exitDir(false);
    hideHints();
    ui.act.hidden = true;
    guide(null);
  }
  renderHUD();
}
function drawMinimap() {
  if (minimap) minimap.draw(player);
}
/** 方向ガイド：安全ルート（折れ線）の次の点へ。距離は残りのルートの長さ */
function updateExitDir() {
  const show = state === "play" || state === "action" || state === "trip";
  if (!show) { exitDir(false); return; }
  const rt = def().route;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < rt.length - 1; i++) {
    const [ax, az] = rt[i];
    const [bx, bz] = rt[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const k = Math.max(0, Math.min(1, ((player.x - ax) * vx + (player.z - az) * vz) / (vx * vx + vz * vz || 1)));
    const d = dist2(player.x, player.z, ax + vx * k, az + vz * k);
    if (d < bd - 0.01) { bd = d; best = i; }
  }
  let [tx, tz] = rt[best + 1];
  if (dist2(player.x, player.z, tx, tz) < 0.6 && rt[best + 2]) [tx, tz] = rt[best + 2];
  let dist = dist2(player.x, player.z, tx, tz);
  const ti = rt.findIndex((p) => p[0] === tx && p[1] === tz);
  for (let i = ti; i < rt.length - 1; i++) dist += dist2(...rt[i], ...rt[i + 1]);
  const arrow = arrowFor(angleDelta(player.yaw, Math.atan2(-(tx - player.x), -(tz - player.z))));
  exitDir(true, arrow, `${furi(def().exitLabel)} <b>EXIT</b>`, Math.max(0, Math.round(dist)));
}

/* ---------------------------------------------------------
 * 地震の演出（スタート時）
 * --------------------------------------------------------- */
async function quakeIntro({ quick = false } = {}) {
  const g = gen;
  state = "intro";
  showPlayUI(true);
  ui.act.hidden = true;
  if (!quick) {
    $("eew").hidden = false;
    SND.playAlarm(4);
    await wait(1.6);
    if (g !== gen) return;
  }
  SND.startRumble();
  $("quake-msg").hidden = false;
  await tween(quick ? 0.4 : 0.9, (k) => { shaker.amount = 0.3 + k * 0.9; SND.setRumble(0.3 + k * 0.7); }, ease.linear);
  if (g !== gen) return;
  $("eew").hidden = true;
  SND.playShatter(0.5);
  wait(0.3).then(() => g === gen && SND.playThud(0.4));
  await wait(quick ? 0.3 : 0.9);
  await tween(quick ? 0.5 : 1.1, (k) => { shaker.amount = 1.2 * (1 - k); SND.setRumble(1 - k); }, ease.out);
  shaker.amount = 0;
  SND.stopRumble();
  $("quake-msg").hidden = true;
  if (g !== gen) return;
  await enterArea(1, { first: true });
}

/** エリアの切り替え（AREA n/4 の表示 → 次のシーンを作る → プレイ再開） */
async function enterArea(n, { first = false, retry = false } = {}) {
  state = "trans";
  timerOn = false;
  input.stop();
  ui.act.hidden = true;
  const info = AREAS_INFO[n - 1];
  $("at-num").textContent = n;
  $("at-name").innerHTML = `<span>${furi(info.name)}</span>`;
  $("at-icon").innerHTML = svg(info.icon, "", 28);
  $("at-pips").innerHTML = [1, 2, 3, 4].map((i) => `<i class="${i < n ? "is-done" : i === n ? "is-cur" : ""}"></i>`).join("");
  const prev = run.splits[n - 2];
  $("at-sub").innerHTML = retry
    ? furi("このエリアからやり{直|なお}し")
    : prev != null ? furi(`AREA ${n - 1} クリア <b>${fmt(prev)}</b>{秒|びょう}`) : furi(`{制限|せいげん}{時間|じかん} <b>${TIME_LIMIT}</b>{秒|びょう}・{装備|そうび}は2つまで`);
  $("at-time").innerHTML = `${svg("timer")}<span>${furi("{残|のこ}り")} <b>${fmt(remaining())}</b>${SEC()}</span>`;
  const el = $("area-trans");
  el.hidden = false;
  el.classList.remove("is-out");
  void el.offsetWidth;
  if (!first) SND.playChime();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  resetWorld(n);
  takeSnap();
  renderHUD();
  showPlayUI(true);
  await precompile(renderer, scene, camera);
  const g = gen;
  await wait(0.7);
  if (g !== gen) return;
  el.classList.add("is-out");
  setTimeout(() => { if (g === gen) el.hidden = true; }, 260);
  startPlay();
}
function startPlay() {
  state = "play";
  timerOn = !world.practice;
  lastTimerText = "";
  updateTimerHUD();
  if (world.practice) {
    showHints();
    toast("{操作|そうさ}{確認|かくにん}です。{危険|きけん}は{起|お}きません。", false, 3000);
    return;
  }
  const n = world.area;
  if (n === 1) {
    if (!hintsShown) { hintsShown = true; showHints(); }
    toast("{急|いそ}げ！ {持|も}ち{出|だ}せる{装備|そうび}は2つまで。", false, 2600);
  } else if (n === 2) {
    toast(eq.flashlight ? "[[i:flashlight]]<span>{停電|ていでん}のマンション。{懐中電灯|かいちゅうでんとう}で{階段|かいだん}を{照|て}らそう。</span>" : "{停電|ていでん}のマンション。{非常階段|ひじょうかいだん}は{真|ま}っ{暗|くら}だ…{足元|あしもと}に{注意|ちゅうい}。", !!eq.flashlight, 2800);
  } else if (n === 3) {
    toast("{外|そと}に{出|で}た！ {余震|よしん}の{中|なか}、{学校|がっこう}の{校門|こうもん}をめざせ。", false, 2600);
  } else {
    toast("{校門|こうもん}を{抜|ぬ}けた！ {体育館|たいいくかん}の{避難所|ひなんじょ}{受付|うけつけ}まで{走|はし}れ。", false, 2600);
  }
}

/* ---------------------------------------------------------
 * 危険の判定
 * --------------------------------------------------------- */
const inRect = (r, x, z) => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2;
const inZone = (z, x, zz) => (Array.isArray(z) ? z.some((r) => inRect(r, x, zz)) : z.r ? dist2(x, zz, z.x, z.z) < z.r : inRect(z, x, zz));
const Zn = () => def().zones;
/** 中心が範囲のふちから d 以上内側にあるか（範囲のつなぎ目は内側として扱う）：床の物は真上を通ったときだけ */
const deepIn = (zone, x, z, d) => [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]].every(([a, b]) => inZone(zone, x + a, z + b));
const cyc = () => CYCLE[world.area];
const cycleDanger = () => (cyc() ? cycT % cyc().cycle < cyc().danger : false);
function checkHazards() {
  if (world.practice) return;
  const { x, z } = player;
  const zs = Zn();
  const a = world.area;
  const once = (key, fn) => { if (!R.noted[key]) { R.noted[key] = true; fn(); } };
  if (a === 1) {
    if (inZone(zs.shelf, x, z)) return die("shelf");
    if (deepIn(zs.glass1, x, z, W.GLASS_INSET)) {
      if (!eq.shoes) return die("glass1");
      once("glass1", () => { SND.playCrunch(); toast("[[i:shoe]]<span>ジャリッ…{運動|うんどう}ぐつでガラスの{上|うえ}を{安全|あんぜん}に{通過|つうか}！</span>", true, 2400); });
    }
  } else if (a === 2) {
    if (inZone(zs.elevator, x, z)) return die("elevator");
  } else if (a === 3) {
    for (const id of ["wall", "branch", "wire"]) if (inZone(zs[id], x, z)) return die(id);
    if (inZone(zs.sign, x, z)) {
      if (!eq.helmet && cycleDanger()) return die("sign");
      if (eq.helmet) once("sign", () => helmetGuard());
    }
    if (inZone(zs.rubble, x, z)) once("rubble", () => toast(eq.shoes ? "[[i:shoe]]<span>{運動|うんどう}ぐつで、がれきの{上|うえ}もスイスイ{進|すす}める！</span>" : "[[i:blocks]]<span>がれきで{足|あし}が{取|と}られて{遅|おそ}くなる…</span>", !!eq.shoes, 2400));
    else if (inZone(zs.dust, x, z)) once("dust", () => toast(eq.towel ? "[[i:towel]]<span>タオルで{口|くち}と{鼻|はな}を{守|まも}って、{砂|すな}ぼこりの{中|なか}を{進|すす}む！</span>" : "[[i:smoke]]<span>{砂|すな}ぼこりで{息|いき}がしにくい…{遅|おそ}くなる</span>", !!eq.towel, 2400));
  } else if (a === 4) {
    if (deepIn(zs.glass4, x, z, W.GLASS_INSET)) {
      if (!eq.shoes) return die("glass4");
      once("glass4", () => { SND.playCrunch(); toast("[[i:shoe]]<span>{運動|うんどう}ぐつでガラスの{上|うえ}を{一直線|いっちょくせん}！</span>", true, 2400); });
    }
    if (inZone(zs.blocks, x, z)) return die("blocks");
    if (inZone(zs.rubble, x, z)) once("rubble", () => toast(eq.shoes ? "[[i:shoe]]<span>{運動|うんどう}ぐつで、がれきの{上|うえ}もスイスイ！</span>" : "[[i:blocks]]<span>がれきで{足|あし}が{取|と}られて{遅|おそ}くなる…</span>", !!eq.shoes, 2200));
    if (inZone(zs.gym, x, z)) {
      if (!eq.helmet && cycleDanger()) return die("gym");
      if (eq.helmet) once("gym", () => helmetGuard());
    }
  }
  $("head-guard").hidden = !(eq.helmet && ((a === 3 && z < -27.5 && z > -33) || (a === 4 && z < -18 && z > -25)));
  // 足元の段差（踏むと つまずく）
  def().steps.forEach((t, i) => {
    const on = onTop(t, x, z, W.STEP_INSET); // 真上を通ったときだけ（ふちを踏んだだけではセーフ）
    if (on && !R.stepOn[i]) { R.stepOn[i] = true; trip(t[4]); }
    else if (!on && R.stepOn[i] && state === "play") R.stepOn[i] = false;
  });
}
function nearRect(r, x, z, d) {
  const dx = Math.max(r[0] - x, 0, x - r[1]);
  const dz = Math.max(r[2] - z, 0, z - r[3]);
  return Math.hypot(dx, dz) < d;
}
function nearZone(zn, x, z, d) {
  if (Array.isArray(zn)) return zn.some((r) => nearZone(r, x, z, d));
  if (zn.r) return dist2(x, z, zn.x, zn.z) < zn.r + d;
  return nearRect([zn.x1, zn.x2, zn.z1, zn.z2], x, z, d);
}
function warnings() {
  if (world.practice) return null;
  const { x, z } = player;
  const zs = Zn();
  const a = world.area;
  const dark = a === 2 && z < -11 && !eq.flashlight;
  if (a === 1) {
    if (nearZone(zs.shelf, x, z, 0.8)) return [HAZARDS.shelf.warn, true];
    if (!eq.shoes && nearZone(zs.glass1, x, z, 0.9)) return [HAZARDS.glass1.warn, true];
  }
  if (a === 2 && nearZone(zs.elevator, x, z, 0.5)) return [HAZARDS.elevator.warn, true];
  if (a === 3) {
    if (nearZone(zs.wall, x, z, 0.8)) return [HAZARDS.wall.warn, true];
    if (nearZone(zs.branch, x, z, 0.7)) return [HAZARDS.branch.warn, true];
    if (nearZone(zs.wire, x, z, 1.6)) return [HAZARDS.wire.warn, true];
    if (!eq.helmet && nearZone(zs.sign, x, z, 2.2) && z > zs.sign.z1) return cycleDanger() ? [HAZARDS.sign.warn, true] : [HAZARDS.sign.go, false];
  }
  if (a === 4) {
    if (!eq.shoes && nearZone(zs.glass4, x, z, 0.9)) return [HAZARDS.glass4.warn, true];
    if (nearZone(zs.blocks, x, z, 0.7)) return [HAZARDS.blocks.warn, true];
    if (!eq.helmet && nearZone(zs.gym, x, z, 2.5) && z > zs.gym.z1) return cycleDanger() ? [HAZARDS.gym.warn, true] : [HAZARDS.gym.go, false];
  }
  if (!dark) {
    for (const o of def().trips) if (nearRect(o, x, z, 0.9)) return [TRIPS[o[4]].warn, true];
    for (const t of def().steps) if (nearRect(t, x, z, 0.8)) return [TRIPS[t[4]].warn, true];
  }
  return null;
}
/** 移動速度の係数（がれき：運動ぐつ／砂ぼこり：タオル） */
function speedFactor() {
  if (world.practice) return 1;
  const { x, z } = player;
  const zs = Zn();
  let k = 1;
  if (zs.rubble && inZone(zs.rubble, x, z) && !eq.shoes) k *= 0.55;
  if (zs.dust && inZone(zs.dust, x, z) && !eq.towel) k *= 0.7;
  if (world.area >= 3 && remaining() <= 60 && !eq.towel) k *= 0.8;
  return k;
}

/** つまずき（ケガではなく −2.5秒のタイムロス） */
async function trip(kind) {
  if (state !== "play" || world.practice) return;
  const g = gen;
  const t = TRIPS[kind];
  state = "trip";
  attempt.trips++;
  attempt.lost += TRIP_LOSS;
  const STUMBLE = 0.75; // この間も時間は進む
  elapsed += Math.max(0, TRIP_LOSS - STUMBLE);
  input.stop();
  ui.act.hidden = true;
  SND.playThud(0.35);
  flashEl("pulse");
  toast(`[[i:${t.icon}]]<span>${t.msg}</span>`, false, 2200);
  renderHUD();
  $("hud-timer").classList.remove("is-loss");
  void $("hud-timer").offsetWidth;
  $("hud-timer").classList.add("is-loss");
  const p0 = player.pitch;
  shaker.amount = 0.35;
  await tween(STUMBLE, (k) => {
    const s = Math.sin(k * Math.PI);
    player.crouch = 0.35 * s;
    player.pitch = p0 - 0.5 * s;
    player.roll = 0.12 * s;
  });
  if (g !== gen) return;
  shaker.amount = 0;
  player.roll = 0;
  if (state === "trip") state = "play";
  lastAction = "";
}
async function helmetGuard() {
  SND.playThud(0.3);
  toast("[[i:helmet]]<span>ゴツン！ {落|お}ちてきた{物|もの}を、ヘルメットで{防|ふせ}いだ！</span>", true, 2600);
}

/* ケガ（ミス）の演出 */
function turnTo(target, dur = 0.8) {
  const y0 = player.yaw;
  const p0 = player.pitch;
  const fy = W.floorY(world.area, player.z);
  const a = lookAngles(player.x, player.z, player.eye + fy, ...target);
  const dy = angleDelta(y0, a.yaw);
  return tween(dur, (k) => { player.yaw = y0 + dy * k; player.pitch = p0 + (a.pitch - p0) * k; });
}
const fall = (k) => tween(0.4, (t) => { player.crouch = 0.5 * t; player.roll = k * t; });
const DEATH = {
  async timeout() {
    SND.startRumble();
    SND.setRumble(1);
    shaker.amount = 1.1;
    $("smoke").style.opacity = 0.9;
    await tween(1.0, (k) => { player.crouch = 0.4 * k; });
    SND.stopRumble();
  },
  async shelf() {
    turnTo([-3, 1.4, player.z], 0.3);
    SND.playThud(0.4);
    await tween(0.6, (k) => { R.shelfPivot.rotation.z = -1.35 * k; }, ease.in);
    SND.playThud(0.9);
    shaker.amount = 0.6;
    await fall(0.3);
  },
  async glass1() {
    SND.playShatter(0.6);
    turnTo([player.x, 0, player.z - 0.6], 0.3);
    await fall(-0.2);
  },
  async glass4() { return DEATH.glass1(); },
  async elevator() {
    turnTo([player.x - 3, 1.0, player.z], 0.4);
    SND.playDoor();
    const d0 = R.elvDoors.map((d) => d.position.z);
    await tween(0.9, (k) => { R.elvDoors[0].position.z = d0[0] + (-9.125 - d0[0]) * k; R.elvDoors[1].position.z = d0[1] + (-9.675 - d0[1]) * k; });
    SND.playThud(0.5);
    shaker.amount = 0.5;
    await tween(0.5, (k) => { M.cabinLight.emissiveIntensity = 1.8 * (1 - k); if (L.cab) L.cab.intensity = 9 * (1 - k); });
    shaker.amount = 0;
  },
  async wall() {
    turnTo([-2.6, 1.4, player.z - 0.4], 0.3);
    SND.playThud(0.5);
    await tween(0.6, (k) => { R.wallPivot.rotation.z = -1.25 * k; }, ease.in);
    SND.playThud(0.9);
    shaker.amount = 0.6;
    await fall(0.3);
  },
  async branch() {
    SND.playCrunch();
    turnTo([player.x + 1.2, 1.0, player.z], 0.15);
    await tween(0.35, (k) => { player.roll = -0.3 * k; player.crouch = 0.3 * k; }, ease.out);
  },
  async wire() {
    SND.playZap(0.6);
    flashEl("pulse");
    await tween(0.5, (k) => { shaker.amount = 0.5 * (1 - k); player.crouch = 0.4 * k; });
    SND.playZap(0.5);
  },
  async sign() {
    const s = R.signs.reduce((b, o) => (Math.abs(o.position.z - player.z) < Math.abs(b.position.z - player.z) ? o : b), R.signs[0]);
    turnTo([player.x, 3.4, player.z - 0.5], 0.25);
    const p0 = s.position.clone();
    const tgt = new THREE.Vector3(player.x + (p0.x > 0 ? 0.95 : -0.95), player.eye + 0.5, player.z);
    await tween(0.45, (k) => { s.position.lerpVectors(p0, tgt, k); s.rotation.z = 0.8 * k; }, ease.in);
    SND.playThud(0.9);
    shaker.amount = 0.5;
    await fall(-0.25);
  },
  async blocks() {
    turnTo([5.2, 2.0, player.z], 0.25);
    R.fallBlocks.forEach((b, i) => wait(i * 0.08).then(() => drop(b, { vel: new THREE.Vector3(-1.2 - Math.random(), 0.6, (Math.random() - 0.5)), ang: new THREE.Vector3(3, 2, 4), floorY: 0, restY: 0.1, restQuat: new THREE.Quaternion() })));
    await tween(0.5, (k) => { R.blockPivot.rotation.z = 0.5 * k; }, ease.in);
    SND.playThud(0.8);
    await fall(0.3);
  },
  async gym() {
    turnTo([player.x, 5, player.z - 0.8], 0.25);
    const gl = R.goal;
    const p0 = gl.position.clone();
    await tween(0.55, (k) => { gl.position.set(p0.x + (player.x - p0.x) * k, p0.y - 3.2 * k * k, p0.z + (player.z - 0.6 - p0.z) * k); gl.rotation.x = 0.5 * k; }, ease.in);
    SND.playShatter(0.6);
    SND.playThud(1);
    shaker.amount = 0.7;
    await fall(-0.3);
  },
};
async function die(id) {
  if (state !== "play" && state !== "action" && state !== "trip") return;
  const g = gen;
  state = "dead";
  timerOn = false;
  input.stop();
  ui.act.hidden = true;
  $("gauge").hidden = true;
  guide(null);
  $("head-guard").hidden = true;
  run.misses++;
  renderHUD();
  await DEATH[id]();
  if (g !== gen) return;
  flashEl("hurt");
  SND.playHurt();
  await wait(0.8);
  if (g !== gen) return;
  shaker.amount = 0;
  showGameOver(id);
}
function showGameOver(id) {
  const mono = id === "timeout" && attempt.dummy;
  const h = id === "timeout" ? TIMEOUT : HAZARDS[id];
  const info = AREAS_INFO[world.area - 1];
  $("go-icon").innerHTML = svg(mono ? DUMMY.icon : h.icon);
  $("go-area").innerHTML = `<span>AREA ${world.area}/4 ${furi(info.name)}</span>`;
  $("go-name").innerHTML = furi(mono ? TIMEOUT.monoName : h.name);
  $("go-hint").innerHTML = furi(mono ? TIMEOUT.monoLesson : h.lesson);
  $("go-miss").textContent = run.misses;
  $("gameover").dataset.hazard = id;
  $("gameover").hidden = false;
  showPlayUI(false);
  setTimeout(() => $("btn-retry-area").focus({ preventScroll: true }), 60);
}

/* ---------------------------------------------------------
 * アクション（拾う・ドアをこじ開ける・手動で解錠する）
 * --------------------------------------------------------- */
let curAction = null;
let lastAction = "";
function findAction() {
  if (state !== "play") return null;
  const { x, z } = player;
  if (world.area === 1) {
    let best = null;
    for (const id of [...ITEM_ORDER, "dummy"]) {
      const o = R[id];
      if (!o || !o.visible || (id === "dummy" ? attempt.dummy : eq[id])) continue;
      const d = dist2(x, z, o.position.x, o.position.z);
      if (d < 1.05 && (!best || d < best.d)) best = { type: id === "dummy" ? "dummy" : "item", id, d };
    }
    // 玄関ドアと靴箱の上の懐中電灯は近いので、より近いほうを出す
    const dd = dist2(x, z, ...def().door.at);
    if (!doorOpen && dd < def().door.r && (!best || dd < best.d)) return { type: "door", d: dd };
    if (best) return best;
  }
  if (world.area === 2 && !unlocked && dist2(x, z, ...def().panel.at) < def().panel.r) return { type: "unlock" };
  return null;
}
function updateAction() {
  const a = findAction();
  const key = a ? `${a.type}:${a.id || ""}` : "";
  curAction = a;
  if (key === lastAction) return;
  lastAction = key;
  const btn = ui.actBtn;
  btn.disabled = false;
  btn.className = "btn act-btn";
  $("act-info").hidden = true;
  if (!a) { ui.act.hidden = true; return; }
  ui.act.hidden = false;
  if (a.type === "item") {
    const it = ITEMS[a.id];
    const full = held.length >= MAX_HOLD;
    btn.innerHTML = `${svg(it.icon)}${full ? "持ちかえる" : "拾う"}<small>${it.plain}</small>`;
    btn.classList.add("is-item");
  } else if (a.type === "dummy") {
    btn.innerHTML = `${svg(DUMMY.icon)}拾う<small>${DUMMY.plain}</small>`;
    btn.classList.add("is-item");
  } else if (a.type === "door") {
    btn.innerHTML = `${svg("door")}ドアをこじ開ける<small>約2秒</small>`;
    btn.classList.add("is-door");
  } else {
    btn.innerHTML = `${svg("pushbtn")}手動で解錠する<small>約2秒</small>`;
    btn.classList.add("is-door");
  }
}
const gaugeOpts = (g) => ({ moveActive: () => input.moveActive(), alive: () => g === gen && state === "action" });
const backToPlay = () => { if (state === "action") { state = "play"; lastAction = ""; } };
async function doAction() {
  const a = curAction;
  if (!a || state !== "play") return;
  const g = gen;
  SND.playSelect();
  state = "action";
  if (a.type === "item") {
    const it = ITEMS[a.id];
    const r = await runGauge(PICK_SEC, `[[i:${it.icon}]]${it.name}を{手|て}に{取|と}っています…`, gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled") backToPlay(); return; }
    ui.act.hidden = true;
    const o = R[a.id];
    if (o.userData.baseScale == null) o.userData.baseScale = o.scale.x;
    const p0 = o.getWorldPosition(new THREE.Vector3());
    const s0 = o.scale.x;
    await tween(0.3, (k) => {
      o.position.set(p0.x + (player.x - p0.x) * k, p0.y + (player.eye - 0.3 - p0.y) * k + Math.sin(k * Math.PI) * 0.25, p0.z + (player.z - p0.z) * k);
      o.scale.setScalar(s0 * (1 - k * 0.85));
    });
    if (g !== gen || state !== "action") return;
    o.visible = false;
    let dropped = null;
    if (held.length >= MAX_HOLD) {
      dropped = held.shift();
      putDown(dropped);
    }
    held.push(a.id);
    eq[a.id] = true;
    attempt.picks++;
    SND.playSuccess();
    if (dropped) toast(`[[i:bag]]<span>{持|も}てるのは2つまで。${ITEMS[dropped].name}を{置|お}いて、${it.name}に{持|も}ち{替|か}えた。</span>`, false, 3200);
    else toast(it.got, true, 2800);
    renderHUD();
    const li = document.querySelector(`#equip-list li[data-item="${a.id}"]`);
    if (li) li.classList.add("is-new");
    if (world.practice) practice.picked = true;
    backToPlay();
  } else if (a.type === "dummy") {
    const r = await runGauge(3.0, `[[i:${DUMMY.icon}]]${DUMMY.name}を{拾|ひろ}っています…`, gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled") backToPlay(); return; }
    ui.act.hidden = true;
    R.dummy.visible = false;
    attempt.dummy = true;
    SND.playWarn();
    toast(DUMMY.got, false, 3600);
    renderHUD();
    backToPlay();
  } else if (a.type === "door") {
    turnTo([2.0, 1.0, -12.5], 0.4);
    const r = await runGauge(PICK_SEC, "[[i:door]]ゆがんだドアを{力|ちから}いっぱい{押|お}し{開|あ}けています…", gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled") backToPlay(); return; }
    ui.act.hidden = true;
    SND.playDoor();
    const r0 = R.doorPivot.rotation.y;
    doorOpen = true;
    tween(0.5, (k) => { R.doorPivot.rotation.y = r0 + (1.5 - r0) * k; R.doorPivot.rotation.z = 0.012 * (1 - k); }, ease.out);
    toast("ドアが{開|あ}いた！ {外|そと}へ{出|で}よう。", true, 1800);
    if (world.practice) practice.door = true;
    backToPlay();
  } else if (a.type === "unlock") {
    turnTo([2.98, -5.6, -30.6], 0.35);
    const r = await runGauge(PICK_SEC, "[[i:pushbtn]]{非常用|ひじょうよう}の{手動|しゅどう}{解錠|かいじょう}ボタンを{操作|そうさ}しています…", gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled") backToPlay(); return; }
    ui.act.hidden = true;
    unlocked = true;
    SND.playChime();
    R.unlockLamp.material.color.set(0x30ff70);
    R.unlockLamp.material.emissive.set(0x20ff60);
    if (L.unlock) L.unlock.color.set(0x40ff80);
    for (const d of R.autoDoors) {
      const x0 = d.userData.x0;
      tween(0.7, (k) => { d.position.x = x0 + Math.sign(x0) * 0.95 * k; }, ease.out);
    }
    toast("[[i:unlock]]<span>カチッ！ {自動|じどう}ドアの{鍵|かぎ}が{外|はず}れた。{手|て}で{開|あ}けて{外|そと}へ！</span>", true, 2600);
    backToPlay();
  } else {
    backToPlay();
  }
}
function putDown(id) {
  shadowDirty = Math.max(shadowDirty, 2);
  const o = R[id];
  o.visible = true;
  o.scale.setScalar(o.userData.baseScale || 1);
  const f = { x: -Math.sin(player.yaw) * 0.45, z: -Math.cos(player.yaw) * 0.45 };
  const x = walkable(player.x + f.x, player.z + f.z) ? player.x + f.x : player.x;
  const z = walkable(player.x + f.x, player.z + f.z) ? player.z + f.z : player.z;
  o.position.set(x, 0.03, z);
  eq[id] = false;
}

/* ---------------------------------------------------------
 * エリアの出口・クリア・リザルト
 * --------------------------------------------------------- */
async function finishArea() {
  if (state !== "play") return;
  const g = gen;
  state = "exit";
  timerOn = false;
  ui.act.hidden = true;
  input.stop();
  if (world.practice) {
    SND.playChime();
    showPracticeClear();
    return;
  }
  const split = elapsed - run.snap.elapsed;
  run.splits[world.area - 1] = split;
  if (world.area === 4) {
    SND.playChime();
    guide("{避難所|ひなんじょ}に{着|つ}いた！");
    $("fade").classList.add("is-on");
    await tween(0.9, (k) => { player.z -= 0.03; player.bob += 0.12; void k; }, ease.linear);
    if (g !== gen) return;
    showClear();
    return;
  }
  await enterArea(world.area + 1);
}
function showClear() {
  state = "clear";
  SND.playFanfare();
  showPlayUI(false);
  const time = elapsed;
  const rank = rankOf(time, run.misses);
  const prev = rec.load();
  const partial = run.partial;
  const isBest = !partial && (!prev.best || time < prev.best.time - 1e-6);
  const bestRank = !prev.bestRank || RANKS.indexOf(rank) > RANKS.indexOf(prev.bestRank) ? rank : prev.bestRank;
  const r = { time, rank, splits: run.splits.slice(), items: held.slice(), misses: run.misses, trips: attempt.trips, dummy: attempt.dummy, at: Date.now() };
  if (!partial) rec.save({ last: r, best: isBest ? r : prev.best, bestRank, plays: (prev.plays || 0) + 1 });
  $("rc-rank").textContent = rank;
  $("rc-rankbox").dataset.rank = rank;
  $("rc-msg").innerHTML = `<span>${furi(partial ? "{途中|とちゅう}のエリアからの{練習|れんしゅう}です（{記録|きろく}は{保存|ほぞん}しません）。{挑戦|ちょうせん}スタートで AREA 1 から{通|とお}しで{挑|いど}もう！" : RANK_MSG[rank])}</span>`;
  $("rc-time").innerHTML = `${fmt(time)}<small>${SEC()}</small>`;
  $("rc-best").hidden = !isBest;
  $("rc-prev").innerHTML = !isBest && prev.best ? `<span>${furi("{自己|じこ}ベスト")} ${fmt(prev.best.time)}${SEC()}</span>` : isBest && prev.best ? `<span>${furi("{前回|ぜんかい}のベスト")} ${fmt(prev.best.time)}${SEC()}</span>` : "";
  const done = r.splits.filter((v) => v != null);
  const mx = Math.max(...done, 1);
  $("rc-splits").innerHTML = AREAS_INFO.map((a, i) => {
    const v = r.splits[i];
    const bar = v == null ? "" : `<i style="width:${Math.max(6, (v / mx) * 100).toFixed(0)}%"></i>`;
    return `<li><span class="sp-n">AREA ${i + 1}</span><span class="sp-name"><span>${furi(a.short)}</span></span><span class="sp-bar">${bar}</span><b class="sp-t">${v == null ? "—" : `${fmt(v)}<small>${SEC()}</small>`}</b></li>`;
  }).join("");
  $("rc-items").innerHTML = r.items.length
    ? r.items.map((id) => `<span class="rc-item">${svg(ITEMS[id].icon)}<span>${furi(ITEMS[id].name)}</span></span>`).join("") + (r.dummy ? `<span class="rc-item is-dummy">${svg(DUMMY.icon)}<span>${furi(DUMMY.name)}</span></span>` : "")
    : `<span class="rc-item is-none"><span>${furi("なし（{装備|そうび}なしで{突破|とっぱ}！）")}</span></span>`;
  $("rc-miss").innerHTML = `${r.misses}<small>${furi("{回|かい}")}</small>`;
  $("rc-trips").innerHTML = `${r.trips}<small>${furi("{回|かい}")}</small>`;
  $("rc-date").textContent = new Date(r.at).toLocaleDateString("ja-JP");
  $("result").hidden = false;
  $("result").scrollTop = 0;
  setTimeout(() => $("btn-again").focus({ preventScroll: true }), 80);
}

/* ---------------------------------------------------------
 * 開始・リトライ
 * --------------------------------------------------------- */
function hideOverlays() {
  for (const id of ["intro", "gameover", "clear0", "result", "eew", "quake-msg"]) $(id).hidden = true;
}
function clearGear() {
  held.length = 0;
  Object.assign(eq, { flashlight: false, helmet: false, shoes: false, towel: false });
}
/** 挑戦スタート（最初から）。quick：地震の前ぶれ（警報）を省く */
function startChallenge({ quick = false } = {}) {
  SND.initAudio();
  hideOverlays();
  world.practice = false;
  run = newRun();
  attempt = { trips: 0, picks: 0, dummy: false, lost: 0 };
  elapsed = 0;
  aftershockDone = false;
  clearGear();
  resetWorld(1);
  takeSnap();
  quakeIntro({ quick });
}
/** このエリアからやり直す（エリア開始時の残り時間・装備・つまずきに戻す。ミスは数えたまま） */
function retryArea() {
  SND.initAudio();
  hideOverlays();
  const s = run.snap;
  elapsed = s.elapsed;
  attempt = { ...s.attempt };
  aftershockDone = s.aftershockDone;
  run.splits = [...s.splits];
  clearGear();
  for (const id of s.held) { held.push(id); eq[id] = true; }
  enterArea(s.area, { retry: true });
}
/** 講義・テスト用：任意のエリアから（?area=2&items=shoes,towel） */
function startAt(n, items = []) {
  SND.initAudio();
  hideOverlays();
  world.practice = false;
  run = newRun();
  run.partial = n > 1; // 途中のエリアからの練習：記録（自己ベスト）は保存しない
  attempt = { trips: 0, picks: 0, dummy: false, lost: 0 };
  elapsed = 0;
  aftershockDone = false;
  clearGear();
  for (const id of items.filter((i) => ITEMS[i]).slice(0, MAX_HOLD)) { held.push(id); eq[id] = true; }
  enterArea(n, { first: true });
}

/* 操作確認（任意） */
let practice = { moved: 0, looked: 0, picked: false, door: false };
const PRACTICE_STEPS = [["move", "{移動|いどう}"], ["hand", "{見回|みまわ}す"], ["bag", "{拾|ひろ}う"], ["door", "ドア"]];
const practiceDone = () => [practice.moved > 1.0, practice.looked > 0.6, practice.picked, practice.door];
let lastPractice = "";
function renderPractice() {
  const d = practiceDone();
  const cur = d.indexOf(false);
  const key = d.join() + cur;
  if (key === lastPractice) return;
  const prev = lastPractice;
  lastPractice = key;
  $("practice-list").innerHTML = PRACTICE_STEPS.map(([ic, t], i) => `<li class="${d[i] ? "is-done" : i === cur ? "is-cur" : ""}"><span class="ps-ic">${svg(d[i] ? "check" : ic)}</span><span class="ps-t">${furi(t)}</span></li>`).join("");
  if (prev && state === "play") {
    const was = prev.split(",").map((v) => v.startsWith("true"));
    if (d[0] && !was[0]) { SND.playChime(); toast("できました！ パッドで{歩|ある}けました。", true, 1600); }
    else if (d[1] && !was[1]) { SND.playChime(); toast("できました！ まわりを{見回|みまわ}せました。", true, 1600); }
  }
}
function startPractice() {
  SND.initAudio();
  hideOverlays();
  world.practice = true;
  practice = { moved: 0, looked: 0, picked: false, door: false };
  lastPractice = "";
  elapsed = 0;
  attempt = { trips: 0, picks: 0, dummy: false, lost: 0 };
  run = newRun();
  clearGear();
  resetWorld(1);
  takeSnap();
  renderHUD();
  showPlayUI(true);
  startPlay();
}
function showPracticeClear() {
  state = "pclear";
  showPlayUI(false);
  world.practice = false;
  $("clear0").hidden = false;
  $("clear0").scrollTop = 0;
  setTimeout(() => $("btn-0to1").focus({ preventScroll: true }), 60);
}
function defaultGuide() {
  if (world.practice) {
    const cur = practiceDone().indexOf(false);
    return [
      "{操作|そうさ}{確認|かくにん} 1／4：{左下|ひだりした}のパッドで{歩|ある}いてみよう",
      "{操作|そうさ}{確認|かくにん} 2／4：{画面|がめん}をドラッグして{見回|みまわ}そう",
      "{操作|そうさ}{確認|かくにん} 3／4：オレンジの{目印|めじるし}のアイテムをタップして{拾|ひろ}おう",
      "{操作|そうさ}{確認|かくにん} 4／4：{玄関|げんかん}のドアを{開|あ}けて{外|そと}へ",
    ][cur < 0 ? 3 : cur];
  }
  const a = world.area;
  const { z } = player;
  if (a === 1) return doorOpen ? "{外|そと}へ{出|で}よう！" : "{持|も}ち{出|だ}す{装備|そうび}は2つまで。{玄関|げんかん}のドアへ{急|いそ}げ！";
  if (a === 2) {
    if (z > -10.8) return "{非常階段|ひじょうかいだん}（EXIT）で1{階|かい}へ{下|お}りよう";
    if (z > -26) return eq.flashlight ? "{懐中電灯|かいちゅうでんとう}で{足元|あしもと}を{照|て}らして{下|お}りよう" : "{真|ま}っ{暗|くら}…{壁|かべ}ぞいに{足元|あしもと}に{気|き}をつけて{下|お}りよう";
    return unlocked ? "{自動|じどう}ドアから{外|そと}へ！" : "1{階|かい}エントランス。{自動|じどう}ドアから{外|そと}へ";
  }
  if (a === 3) return z > -24 ? "{道|みち}の{危険|きけん}を{見|み}きわめて{進|すす}もう" : "{商店街|しょうてんがい}を{抜|ぬ}けて{校門|こうもん}へ！";
  return z > -12 ? "{体育館|たいいくかん}の{入口|いりぐち}へ！" : "{奥|おく}の{避難所|ひなんじょ}{受付|うけつけ}（SAFE ZONE）へ！";
}

/* ---------------------------------------------------------
 * 入力
 * --------------------------------------------------------- */
const input = createInput({
  canvas, pad: $("pad"), knob: $("pad-knob"),
  canMove: () => state === "play" || state === "intro" || state === "action" || state === "trans",
  onLook(dx, dy) {
    const sens = (IS_TOUCH ? 0.006 : 0.0045) * (68 / camera.fov);
    player.yaw += dx * sens;
    player.pitch = THREE.MathUtils.clamp(player.pitch + dy * sens, -1.2, 1.2);
    if (Math.abs(dx) + Math.abs(dy) > 2) {
      $("look-hint").classList.add("is-used");
      if (!$("hint-look").hidden) hideHints("hint-look");
      if (world.practice) { practice.looked += Math.abs(dx) * sens; renderPractice(); }
    }
  },
  onTap: handleTap,
  onHover(x, y) {
    const now = performance.now();
    if (now - hoverAt < 50) return;
    hoverAt = now;
    const t = state === "play" ? pickTarget(x, y) : null;
    canvas.classList.toggle("is-hover", !!(t && actionFor(t)));
  },
  onActionKey() {
    if (state === "play" && curAction) { doAction(); return true; }
    return false;
  },
  onTurnKey() { if (state === "play") turnAround(); },
});
let hoverAt = 0;
let turning = false;
async function turnAround() {
  if (state !== "play" || turning) return;
  turning = true;
  SND.playSelect();
  const y0 = player.yaw;
  await tween(0.38, (k) => { player.yaw = y0 + Math.PI * k; }, ease.inOut);
  turning = false;
}

let stepAcc = 0;
let bumpAt = -9;
function updateMovement(dt) {
  const m = input.read(dt);
  if (m.turn) player.yaw += m.turn * 1.9 * dt;
  if (m.mag < 0.01) return;
  const speed = W.SPEED * m.mag * speedFactor();
  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  const dx = (-sy * m.f + cy * m.s) * speed * dt;
  const dz = (-cy * m.f - sy * m.s) * speed * dt;
  const x0 = player.x;
  const z0 = player.z;
  for (const k in R.tripCool) if (R.tripCool[k] && !nearRect(def().trips[k], x0, z0, PR + 0.35)) R.tripCool[k] = false;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.04));
  for (let i = 0; i < steps; i++) {
    const px = player.x;
    const pz = player.z;
    const bx = blockedBy(player.x + dx / steps, player.z);
    if (!bx) player.x += dx / steps;
    const bz = blockedBy(player.x, player.z + dz / steps);
    if (!bz) player.z += dz / steps;
    const hit = (bx && bx.trip != null && bx) || (bz && bz.trip != null && bz);
    if (hit) {
      const o = def().trips[hit.trip];
      // 真正面から乗り越えようとしたときだけ つまずく。かすめた・横をすり抜けるときはセーフ
      if (!world.practice && !R.tripCool[hit.trip] && headOn(o, px, pz, dx, dz)) {
        // 一度つまずいた物は、いったん離れるまで再びつまずかない（押しつけたままの連続つまずきを防ぐ）
        R.tripCool[hit.trip] = true;
        trip(o[4]);
        return;
      }
      if (barelyMoved(px, pz, player.x, player.z, dx / steps, dz / steps)) {
        // 角に引っかかって止まった：角をまわりこむ
        const to = slideAround(o, px, pz, dx / steps, dz / steps, blockedBy);
        if (to) [player.x, player.z] = to;
      }
    }
    // 停電で開かない自動ドアに突っ込んだ
    if (world.area === 2 && !unlocked && bz && dz < 0 && player.z < def().autoDoorZ + 0.12 && Math.abs(player.x) < 1.15) {
      if (elapsed - bumpAt > 2.2) {
        bumpAt = elapsed;
        SND.playThud(0.45);
        shaker.amount = 0.25;
        wait(0.25).then(() => { if (state === "play") shaker.amount = 0; });
        toast("[[i:door]]<span>ゴンッ！ {停電|ていでん}で{自動|じどう}ドアが{開|ひら}かない！ ドアのまわりをよく{見|み}て、{開|あ}ける{方法|ほうほう}を{探|さが}そう</span>", false, 3600);
        player.z = Math.min(player.z + 0.25, -30.6);
      }
      break;
    }
  }
  const moved = Math.hypot(player.x - x0, player.z - z0);
  if (moved > 0.15 * dt && !$("hint-move").hidden) hideHints("hint-move");
  if (world.practice) { practice.moved += moved; renderPractice(); }
  player.bob += moved * 8;
  stepAcc += moved;
  if (stepAcc > 0.6) { stepAcc = 0; SND.playStep(); }
  if (player.z < def().exitZ && state === "play") finishArea();
}

/* ---------------------------------------------------------
 * ボタン
 * --------------------------------------------------------- */
ui.actBtn.addEventListener("click", (e) => {
  const r = ui.actBtn.getBoundingClientRect();
  ripple(e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2);
  doAction();
});
$("btn-turn").addEventListener("click", (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  ripple(r.left + r.width / 2, r.top + r.height / 2);
  turnAround();
});
$("btn-sound3d").addEventListener("click", (e) => {
  const on = !SND.isSoundEnabled();
  SND.setSoundEnabled(on);
  e.currentTarget.innerHTML = svg(on ? "sound" : "mute");
  e.currentTarget.setAttribute("aria-pressed", on ? "true" : "false");
});
$("btn-start").addEventListener("click", () => startChallenge());
$("btn-practice").addEventListener("click", startPractice);
$("btn-0to1").addEventListener("click", () => startChallenge());
$("btn-0again").addEventListener("click", startPractice);
$("btn-retry-area").addEventListener("click", retryArea);
$("btn-retry-all").addEventListener("click", () => startChallenge({ quick: true }));
$("btn-again").addEventListener("click", () => startChallenge({ quick: true }));

/* ---- 合言葉（config.js の PASSCODE_ENABLED が true のときだけ） ---- */
function setLocked(locked) {
  $("lock-panel").hidden = !locked;
  $("intro-actions").hidden = locked;
  $("intro").dataset.locked = locked ? "1" : "";
}
$("lock-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const inp = $("lock-code");
  SND.initAudio();
  if (await tryUnlock(STAGE_ID, inp.value)) {
    SND.playChime();
    setLocked(false);
    $("lock-msg").hidden = true;
    state = "title";
    setTimeout(() => $("btn-start").focus({ preventScroll: true }), 60);
  } else {
    SND.playNope();
    $("lock-msg").hidden = false;
    inp.select();
  }
});

function renderRecord() {
  const r = rec.load();
  const el = $("intro-record");
  if (!r.best) {
    el.innerHTML = `<span class="ir-item ir-none">${svg("stopwatch")}<span>${furi("まだ{記録|きろく}がありません。{最初|さいしょ}の{挑戦|ちょうせん}で{自己|じこ}ベストを{作|つく}ろう！")}</span></span>`;
    return;
  }
  el.innerHTML = `<span class="ir-item">${svg("stopwatch")}<span>${furi("{自己|じこ}ベスト")}</span><b id="ir-best">${fmt(r.best.time)}<small>${SEC()}</small></b></span>`
    + `<span class="ir-item">${svg("crown")}<span>${furi("{最高|さいこう}ランク")}</span><b class="ir-rank" id="ir-rank" data-rank="${r.bestRank}">${r.bestRank}</b></span>`;
}
function showTitle() {
  hideOverlays();
  world.practice = false;
  clearGear();
  attempt = { trips: 0, picks: 0, dummy: false, lost: 0 };
  resetWorld(1);
  state = "title";
  showPlayUI(false);
  renderRecord();
  $("intro").hidden = false;
  $("intro").scrollTop = 0;
}

/* ---------------------------------------------------------
 * リサイズ・ループ
 * --------------------------------------------------------- */
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 80 : w / h < 1.2 ? 74 : 66;
  camera.updateProjectionMatrix();
  if (minimap) minimap.size();
  layoutVars();
}
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", () => setTimeout(resize, 200));

const clock = new THREE.Clock();
let titleSpin = 0;
const DARK = new THREE.Color(0x020304);
const DUST = new THREE.Color(0xb3a48d);
function updateEnvironment(dt) {
  const a = world.area;
  const live = state === "play" || state === "action" || state === "trip" || state === "dead";
  // AREA 2：階段室・1階は停電で真っ暗（懐中電灯で照らせる）
  if (a === 2 && L.hemi) {
    const inStairs = player.z < -10.9;
    const k = inStairs ? 1 : 0;
    R.dark = (R.dark ?? 0) + (k - (R.dark ?? 0)) * Math.min(1, dt * 4);
    const d = R.dark;
    const light = eq.flashlight;
    const b = R.fogBase;
    scene.fog.color.lerpColors(b.color, DARK, d);
    scene.background.copy(scene.fog.color);
    scene.fog.near = b.near + ((light ? 1.2 : 0.3) - b.near) * d;
    scene.fog.far = b.far + ((light ? 12 : 3.8) - b.far) * d;
    L.hemi.intensity = L.base.hemi * (1 - d * (light ? 0.8 : 0.86));
    L.sun.intensity = L.base.sun * (1 - d);
    flash.intensity = light ? 20 + 6 * d : 2.4 * d; // なしでも、目が慣れて足元1mほどだけ ぼんやり見える
  } else {
    flash.intensity = 0;
  }
  // AREA 3・4：残り60秒からの砂ぼこり（タオルで視界・速さを保てる）
  if ((a === 3 || a === 4) && R.fogBase && !world.practice) {
    const b = R.fogBase;
    const zs = Zn();
    const inDust = zs.dust && inZone(zs.dust, player.x, player.z);
    const k = Math.min(1, Math.max(0, (60 - remaining()) / 40)) * 0.8 + (inDust ? 0.5 : 0);
    const towel = eq.towel ? 0.5 : 1;
    const kk = Math.min(1, k) * towel;
    scene.fog.color.lerpColors(b.color, DUST, Math.min(1, k) * 0.8);
    scene.background.copy(scene.fog.color);
    scene.fog.near = b.near - (b.near - 3) * kk;
    scene.fog.far = b.far - (b.far - 18) * kk;
    $("smoke").style.opacity = live ? (kk * 0.5).toFixed(3) : 0;
  }
  // 周期的な危険（看板・吊り照明）の揺れ
  if (live && timerOn) cycT += dt;
  const danger = cycleDanger() && timerOn && !eq.helmet;
  const t = performance.now() / 1000;
  if (R.signs) R.signs.forEach((s, i) => { if (state !== "dead") s.rotation.x = danger ? Math.sin(t * 30 + i) * 0.12 : s.rotation.x * 0.85; });
  if (R.gymLamps) {
    for (const g of R.gymLamps) {
      const amp = danger ? 0.22 : 0.02 + shaker.amount * 0.1;
      g.rotation.z = Math.sin(t * 5 + g.userData.ph) * amp;
      g.rotation.x = Math.cos(t * 4.3 + g.userData.ph) * amp * 0.6;
    }
    if (R.goal && state !== "dead") R.goal.rotation.x = danger ? Math.sin(t * 7) * 0.08 : R.goal.rotation.x * 0.9;
  }
  if (R.dust) {
    R.dust.material.opacity += ((danger ? 0.9 : 0) - R.dust.material.opacity) * Math.min(1, dt * 10);
    if (R.dust.material.opacity > 0.02) {
      const pos = R.dust.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - dt * (1.6 + (i % 5) * 0.4);
        if (y < 0) y = R.dust.userData.top;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
  }
  if (danger && !R.wasDanger && ((a === 3 && player.z < -24) || (a === 4 && player.z < -14))) SND.playTap(0.16);
  R.wasDanger = danger;
  if (R.puff) {
    const pos = R.puff.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + dt * 0.25;
      if (y > 2.6) y = 0;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }
  if (R.branches) R.branches.rotation.z = Math.sin(t * 9) * 0.015 * (shaker.amount + 0.2);
  if (R.shelfPivot && state !== "dead" && !world.practice) R.shelfPivot.rotation.z = -Math.abs(Math.sin(t * 6)) * (0.012 + shaker.amount * 0.05);
  if (R.wallPivot && state !== "dead") R.wallPivot.rotation.z = -Math.abs(Math.sin(t * 5)) * 0.006 * (1 + shaker.amount * 4);
  updateSparks(dt);
}
function updateSparks(dt) {
  if (!R.sparks) return;
  const zw = AREA[3].zones.wire;
  const pos = R.sparks.geometry.attributes.position;
  const v = R.sparks.userData.v;
  const life = R.sparks.userData.life;
  const burst = Math.random() < 0.08;
  for (let i = 0; i < pos.count; i++) {
    life[i] -= dt;
    if (life[i] <= 0) {
      if (!burst && Math.random() > 0.05) { pos.setXYZ(i, 0, -50, 0); continue; }
      life[i] = 0.25 + Math.random() * 0.3;
      pos.setXYZ(i, zw.x - 0.3, 0.05, zw.z - 0.1);
      v[i].set((Math.random() - 0.5) * 2.2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2.2);
    }
    v[i].y -= 9.8 * dt;
    pos.setXYZ(i, pos.getX(i) + v[i].x * dt, Math.max(0.01, pos.getY(i) + v[i].y * dt), pos.getZ(i) + v[i].z * dt);
  }
  pos.needsUpdate = true;
  if (burst && Math.random() < 0.3 && dist2(player.x, player.z, zw.x, zw.z) < 9 && state === "play") SND.playZap(0.12);
}

function loop() {
  const dt = Math.min(0.05, clock.getDelta()) * SPEED * timeScale;
  if (stepTweens(dt)) shadowDirty = Math.max(shadowDirty, 2);
  updateFallers(dt);
  updateTimer(dt);
  updateEnvironment(dt);
  if (state === "title" || state === "lock") {
    titleSpin += dt;
    player.yaw = Math.sin(titleSpin * 0.25) * 0.4;
    player.pitch = -0.05;
  }
  if (state === "play") {
    updateMovement(dt);
    if (state === "play") checkHazards();
    if (state === "play") {
      const w = warnings();
      guide(w ? w[0] : defaultGuide(), w ? w[1] : false);
    }
    updateAction();
  } else if (state !== "action" && !ui.act.hidden) {
    ui.act.hidden = true;
  }
  player.eye += (EYE.child - player.crouch - player.eye) * Math.min(1, dt * 6);
  updateExitDir();
  drawMinimap();
  shaker.apply(camera, player, W.floorY(world.area, player.z), dt);
  const tt = performance.now() / 1000;
  updateMarkers(tt);
  updateTapRings(tt);
  const covered = !$("clear0").hidden || !$("result").hidden || (!$("area-trans").hidden && !$("area-trans").classList.contains("is-out"));
  setRenderScale(state === "title" || state === "lock" ? 0.6 : 1);
  if (!covered) {
    const moving = fallers.length > 0 || shaker.amount > 0.001 || anyMovingTween();
    if (moving || shadowDirty > 0) {
      renderer.shadowMap.needsUpdate = true;
      if (!moving) shadowDirty--;
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
}

/* 120秒カウントダウン・余震・心拍 */
let lastTimerText = "";
function updateTimerHUD() {
  const rem = remaining();
  const txt = fmt(rem);
  if (txt !== lastTimerText) { lastTimerText = txt; $("hud-time").textContent = txt; }
  const t = $("hud-timer");
  t.classList.toggle("is-warn", rem <= 30 && rem > 10);
  t.classList.toggle("is-danger", rem <= 10);
}
function updateTimer(dt) {
  if (!timerOn || !(state === "play" || state === "action" || state === "trip")) return;
  elapsed += dt;
  const rem = remaining();
  updateTimerHUD();
  if (!aftershockDone && world.area >= 3 && rem <= 60) { aftershockDone = true; aftershock(); }
  if (rem <= 10) {
    heartAcc += dt;
    if (heartAcc >= 0.9) { heartAcc = 0; SND.playHeart(); flashEl("pulse"); }
  }
  if (rem <= 0) die("timeout");
}
async function aftershock() {
  const g = gen;
  SND.startRumble();
  SND.setRumble(0.6);
  const tel = $("telop");
  tel.innerHTML = furi(eq.towel ? "ガタガタッ！ {余震|よしん}だ！ {砂|すな}ぼこりが{濃|こ}くなる。タオルで{口|くち}を{守|まも}れ！" : "ガタガタッ！ {余震|よしん}だ！ {砂|すな}ぼこりで{息|いき}が{苦|くる}しい…{急|いそ}げ！");
  tel.hidden = false;
  await tween(1.5, (k) => { shaker.amount = 0.6 * (1 - k * k); }, ease.linear);
  if (g !== gen) return;
  shaker.amount = 0;
  SND.stopRumble();
  await wait(1.0);
  if (g !== gen) return;
  tel.hidden = true;
}

/* ---------------------------------------------------------
 * 起動
 * --------------------------------------------------------- */
try {
  await Promise.race([document.fonts.load('700 40px "Noto Sans JP"'), new Promise((r) => setTimeout(r, 1500))]);
} catch { /* 古いブラウザ */ }
for (const n of [1, 2, 3, 4]) minimaps[n] = createMinimap($("minimap"), { bounds: AREA[n].bounds, maxPx: 150, drawBase: W.drawMapBase(n) });
resetWorld(1);
resize();
await precompile(renderer, scene, camera);
loop();
window.__g3dReady = true;
window.__g3d = {
  get state() { return state; }, get area() { return world.area; }, world, player, eq, held, R, L, scene, renderer, camera, tapProxies, TAP_RANGE, AREA, CYCLE,
  pick(x, y) { const t = pickTarget(x, y); return t ? { ...t, can: !!actionFor(t), dist: targetDistance(t) } : null; },
  screenOf(type, id) { const p = tapProxies.find((q) => q.target.type === type && (id == null || q.target.id === id)); if (!p) return null; const v = p.mesh.getWorldPosition(new THREE.Vector3()).project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, z: v.z, dist: targetDistance(p.target) }; },
  lookAt(x, y, z) { const a = lookAngles(player.x, player.z, player.eye + W.floorY(world.area, player.z), x, y, z); player.yaw = a.yaw; player.pitch = a.pitch; },
  startChallenge, startPractice, startAt, retryArea, doAction, turnAround, showTitle,
  get elapsed() { return elapsed; }, set elapsed(v) { elapsed = v; },
  get remaining() { return remaining(); }, get attempt() { return attempt; }, get run() { return run; },
  get phase() { return cyc() ? cycT % cyc().cycle : 0; }, get danger() { return cycleDanger(); }, get timerOn() { return timerOn; },
  get action() { return curAction; }, get doorOpen() { return doorOpen; }, get unlocked() { return unlocked; },
  get speedFactor() { return speedFactor(); }, get flashIntensity() { return flash.intensity; }, get fogFar() { return scene.fog.far; },
  teleport(x, z) { player.x = x; player.z = z; },
  walkable, blockedBy, loadRec: rec.load, passcodeEnabled: PASSCODE_ENABLED,
};
$("loading").classList.add("is-done");
setTimeout(() => ($("loading").hidden = true), 500);

const gate = await gateOnLoad(STAGE_ID, params);
const areaParam = parseInt(params.get("area"), 10);
if (gate === "locked") {
  showTitle();
  setLocked(true);
  state = "lock";
  setTimeout(() => $("lock-code").focus({ preventScroll: true }), 200);
} else {
  setLocked(false);
  if (gate === "code") toast("{合言葉|あいことば}を{確認|かくにん}しました。{完全避難|かんぜんひなん}チャレンジを{遊|あそ}べます。", true, 3000);
  if ([1, 2, 3, 4].includes(areaParam)) startAt(areaParam, (params.get("items") || "").split(","));
  else showTitle();
}
void LQ; void plain; void drop;
