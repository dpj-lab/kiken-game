/* =========================================================
 * 3D防災教材「地震からにげろ！通学路編」（stage-id: tsugakuro）
 *  第1部：子ども編（100cm／下校中の地震直後・45秒で さくら公園へ）
 *  第2部：おとな編（170cm／地震の前の明るい通学路で 7つの事前対策）
 *  第3部：検証ラン（100cm／対策の成果をビフォー・アフターで比較）
 *  共通エンジン（3d/core/）＋ ステージ定義（world.js / data.js / textures.js）
 * ========================================================= */
import {
  THREE, $, params, SPEED, LQ, IS_TOUCH, LOW_POWER, EYE, createRenderer, renderScaler, precompile,
  ease, tweens, tween, wait, anim, stepTweens, anyMovingTween, fallers, setFallScene, drop, updateFallers,
  shapes, disposeTree, lookAngles, angleDelta, createShaker, ringCanvasTexture, headOn, slideAround, barelyMoved, onTop,
} from "../core/engine.js?v=20261222";
import { createInput } from "../core/input.js?v=20261222";
import { createUI, makeFuri, plain, yen, arrowFor, createMinimap } from "../core/ui.js?v=20261222";
import { recStore, costSummary, renderStory, renderGameOver, renderMeasureList, fmtSec as fmtSecRaw } from "../core/flow.js?v=20261222";
import { gateOnLoad, tryUnlock } from "../core/lock.js?v=20261222";
import * as SND from "../audio3d.js?v=20261222";
import { svg, injectSprite, iconTokens, drawIcon } from "../icons.js?v=20261222";
import { skyTexture } from "./textures.js?v=20261222";
import * as TX from "../textures.js?v=20261222";
import { ITEMS, DUMMY, TIME_LIMIT, TIMEOUT, HAZARDS, TRIPS, MEASURES, STORY } from "./data.js?v=20261222";
import * as W from "./world.js?v=20261222";

const STAGE_ID = "tsugakuro";
injectSprite();
const furi = makeFuri(iconTokens);
const fmtSec = (s) => fmtSecRaw(furi, s);
const { PR, Z } = W;

/* ---------------------------------------------------------
 * 描画の準備
 * --------------------------------------------------------- */
const canvas = $("c3d");
const renderer = createRenderer(canvas);
const setRenderScale = renderScaler(renderer);
let shadowDirty = 4;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x9a8778, 25, 85);
scene.background = new THREE.Color(0x9a8778);
const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 160);
camera.rotation.order = "YXZ";
scene.add(camera);
setFallScene(scene, () => SND.playTap(0.12 + Math.random() * 0.15));
const S = shapes(scene);
const M = W.makeMaterials();

// 環境マップ（屋外の空と地面のやわらかな映り込み）。映り込みが見える素材だけに適用
const ENV_MATS = [];
(function makeEnvironment() {
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.82, 0.95).multiplyScalar(1.6), side: THREE.BackSide }));
  es.add(sky);
  const gnd = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x4f4a44 }));
  gnd.rotation.x = -Math.PI / 2;
  es.add(gnd);
  const env = pm.fromScene(es, 0.04).texture;
  pm.dispose();
  for (const [m, k] of W.envMaterials(M)) {
    m.envMap = env;
    m.envMapIntensity = k;
    m.userData.envBase = k;
    ENV_MATS.push(m);
  }
})();
const SHARED_MATS = new Set(Object.values(M).flatMap((v) => (Array.isArray(v) ? v : [v])));

/* ---------------------------------------------------------
 * 世界の状態
 * --------------------------------------------------------- */
const R = {};
const L = {};
const world = { part: 1, measures: new Set() };
const has = (id) => world.measures.has(id);
const isQuake = () => world.part === 1 || world.part === 3;
const isPractice = () => world.part === 0;

let state = "title"; // title | lock | partintro | intro | play | action | trip | dead | exit | clear | confirm
let gen = 0;
let timeScale = 1;
let startTime = 0;
let elapsed = 0;
let timerOn = false;
let aftershockDone = false;
let heartAcc = 0;
let eavesT = 0;
let hintsShown = false;
let blackout = false;
const eq = { helmet: false, towel: false, whistle: false };
const prep = new Set(); // 第3部：事前に準備して最初から装備している物
const held = [];
const MAX_HOLD = 2;
let run = { injuries: 0 };
let attempt = { picks: 0, dummy: false, trips: 0, lost: 0 };
const remaining = () => Math.max(0, TIME_LIMIT - elapsed);
const rec = recStore(`kiken3d-${STAGE_ID}-v1`);

const player = { x: W.SPAWN.x, z: W.SPAWN.z, yaw: 0, pitch: 0, view: "child", eye: EYE.child, crouch: 0, bob: 0, roll: 0 };
const shaker = createShaker();
const { ui, toast, guide, layoutVars, showHints, hideHints, ripple, flash, runGauge, exitDir } = createUI(furi);

/* ---------------------------------------------------------
 * アイテム（3Dモデル）
 * --------------------------------------------------------- */
// アイテムは分散配置：ホイッスル＝スタートの後ろ（ふりかえると見える）、ハンカチ＝生垣の手前、ヘルメット＝曲がり角の奥
const ITEM_POS = { whistle: [-1.9, 2.55], towel: [2.1, -4.4], helmet: [-2.0, -20.2], dummy: [0.85, -9.9] };
function buildItems() {
  const { B, cyl } = S;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.5, ...o });
  // 通学ヘルメット（白・つば・あごひも）
  const hm = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0xf4f4f0, roughness: 0.3 }));
  dome.castShadow = true;
  hm.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.17, 0.02, 18), std({ color: 0xe8e8e2 }));
  hm.add(brim);
  B(0.3, 0.012, 0.02, std({ color: 0x2f5f9e }), 0, 0.06, 0.13, hm, { cast: false });
  hm.position.set(ITEM_POS.helmet[0], 0.065, ITEM_POS.helmet[1]); // 傾けて置くので、つばのふちが地面に着く高さ
  hm.rotation.set(0.25, 0.6, 0.15);
  scene.add(hm);
  R.helmet = hm;
  // ハンカチ（たたんだ布・チェック柄）
  const tw = new THREE.Group();
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const cx = cv.getContext("2d");
  cx.fillStyle = "#f3d6de";
  cx.fillRect(0, 0, 64, 64);
  cx.fillStyle = "rgba(200,80,110,0.45)";
  for (let i = 0; i < 64; i += 16) { cx.fillRect(i, 0, 6, 64); cx.fillRect(0, i, 64, 6); }
  const ttex = new THREE.CanvasTexture(cv);
  ttex.colorSpace = THREE.SRGBColorSpace;
  B(0.22, 0.03, 0.22, std({ map: ttex, roughness: 0.95 }), 0, 0, 0, tw);
  tw.position.set(ITEM_POS.towel[0], 0.005, ITEM_POS.towel[1]);
  tw.rotation.y = 0.4;
  scene.add(tw);
  R.towel = tw;
  // 防災ホイッスル（オレンジ・ひも）
  const wh = new THREE.Group();
  B(0.11, 0.035, 0.035, std({ color: 0xf07a1e, roughness: 0.35 }), 0, 0, 0, wh);
  cyl(0.03, 0.03, 0.035, std({ color: 0xf07a1e, roughness: 0.35 }), 0.06, 0, 0, wh, 12);
  const lan = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.006, 6, 20), std({ color: 0x2f5f9e }));
  lan.rotation.x = Math.PI / 2;
  lan.position.set(-0.13, 0.01, 0);
  wh.add(lan);
  wh.position.set(ITEM_POS.whistle[0], 0.01, ITEM_POS.whistle[1]);
  wh.rotation.y = 1.2;
  scene.add(wh);
  R.whistle = wh;
  // 誘惑ダミー：お気に入りのキーホルダー（光る星のチャーム）
  const kc = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 6, 16), std({ color: 0xd8d8d8, metalness: 0.8, roughness: 0.25 }));
  ring.rotation.x = Math.PI / 2;
  kc.add(ring);
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.03 : 0.07;
    const a = (i / 10) * Math.PI * 2;
    if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const sm = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.015, bevelEnabled: false }), std({ color: 0xffd34d, emissive: 0x6a4a00, emissiveIntensity: 0.8, roughness: 0.3 }));
  sm.rotation.x = -Math.PI / 2;
  sm.position.set(0.09, 0, 0);
  kc.add(sm);
  kc.position.set(ITEM_POS.dummy[0], 0.01, ITEM_POS.dummy[1]);
  scene.add(kc);
  R.dummy = kc;
}

/* ---------------------------------------------------------
 * マーカー（アイテム・対策ポイント）
 * --------------------------------------------------------- */
const markerTex = {};
const getTex = (key, make) => (markerTex[key] ||= make());
const markers = [];
function addMarker(tex, pos, { follow = null, dy = 0.4, kind, id, size = 0.26 } = {}) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.scale.setScalar(size);
  s.renderOrder = 10;
  if (pos) s.position.set(...pos);
  scene.add(s);
  markers.push({ sprite: s, follow, dy, kind, id, size });
}
function updateMarkers(t) {
  for (const m of markers) {
    if (m.follow) {
      const p = m.follow.getWorldPosition(new THREE.Vector3());
      m.sprite.position.set(p.x, p.y + m.dy + Math.sin(t * 3) * 0.03, p.z);
    }
    if (m.kind === "item") m.sprite.visible = m.follow.visible && (m.id === "dummy" ? !attempt.dummy : !eq[m.id]) && (state === "play" || state === "action" || state === "trip");
    if (m.kind === "measure") {
      const done = has(m.id);
      const sp = m.sprite;
      // 目に近いときは小さく（見かけの大きさの上限）。真正面で画面をふさがないように
      const cap = sp.position.distanceTo(camera.position) * 0.11;
      if (!done) {
        m.doneAt = null;
        sp.visible = true;
        sp.material.opacity = 1;
        sp.material.map = getTex("wrench", () => TX.iconMarkerTexture("wrench", "rgba(31, 78, 71, 0.95)"));
        sp.scale.setScalar(Math.min(cap, m.size + Math.sin(t * 4) * 0.03));
      } else {
        // 対策済み：✓ を約2秒見せてから消す（その場所に ✓ が浮いたまま残らないように。進み具合はミニマップと上の表示で分かる）
        // 数え始めは、対策の動きが終わってから
        const acting = state === "action" && curAction && curAction.type === "measure" && curAction.id === m.id;
        if (m.doneAt == null || acting) m.doneAt = state === "play" || acting ? t : t - 10;
        const age = t - m.doneAt;
        const fade = age < 2 ? 1 : Math.max(0, 1 - (age - 2) / 0.6);
        sp.material.map = getTex("ok", TX.okMarkerTexture);
        sp.material.opacity = fade;
        sp.visible = fade > 0.01;
        sp.scale.setScalar(Math.min(cap, 0.2));
      }
    }
  }
}

/* ---------------------------------------------------------
 * 直接タップ：見えない当たり判定と「今タップできる」リング
 * --------------------------------------------------------- */
const TAP_RANGE = 2.6;
const tapProxies = [];
const tapRings = [];
const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
const ringTex = ringCanvasTexture();
function addProxy(target, geo, parent, pos, ringAt, ringSize = 0.5, ring = true) {
  const m = new THREE.Mesh(geo, proxyMat);
  m.position.set(...pos);
  (parent || scene).add(m);
  m.userData.tapTarget = target;
  tapProxies.push({ mesh: m, target });
  if (!ring) return;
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
  if (isQuake()) {
    for (const id of Object.keys(ITEMS)) addProxy({ type: "item", id }, sphere(0.34), R[id], [0, 0.08, 0], null, 0.5);
    addProxy({ type: "dummy", id: "dummy" }, sphere(0.3), R.dummy, [0, 0.05, 0], null, 0.45);
    addProxy({ type: "check" }, box(0.7, 2.4, 1.4), null, [2.55, 1.2, -16.6], [2.3, 1.0, -16.8], 0.8);
  }
  if (world.part === 2) {
    const M2 = {
      hedge: [box(0.9, 1.4, 5.6), [3.0, 0.7, -7.0]],
      wall: [box(0.5, 2.4, 6.2), [-2.78, 1.2, -6.5]],
      clutter: [box(1.3, 1.2, 1.3), [-2.0, 0.6, -2.1]],
      vending: [box(1.3, 2.0, 1.1), [6.0, 1.0, -16.4]],
      wire: [box(1.0, 3.5, 1.0), [2.25, 1.75, -11.6]],
      eaves: [box(3.4, 1.4, 5.0), [10.5, 3.4, -18.5]],
      corner: [box(0.6, 2.6, 1.2), [2.55, 1.3, -15.6]],
    };
    for (const m of MEASURES) addProxy({ type: "measure", id: m.id }, M2[m.id][0], null, M2[m.id][1], W.MPOINT[m.id].marker, 0.7);
    addProxy({ type: "measure", id: "clutter" }, box(1.0, 1.3, 1.0), null, [12.9, 0.6, -16.5], null, 0.7, false);
  }
}
function actionFor(t) {
  if (!t) return null;
  if (t.type === "item") return R[t.id] && R[t.id].visible && !eq[t.id] ? { type: "item", id: t.id } : null;
  if (t.type === "dummy") return R.dummy && R.dummy.visible && !attempt.dummy ? { type: "dummy", id: "dummy" } : null;
  if (t.type === "check") return hazardActive("corner") ? { type: "check" } : null;
  if (t.type === "measure") return world.part === 2 && !has(t.id) ? { type: "measure", id: t.id } : null;
  return null;
}
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
function targetDistance(t) {
  if (t.type === "measure") return Math.min(...W.MPOINT[t.id].at.map(([x, z]) => dist2(player.x, player.z, x, z)));
  if (t.type === "check") return dist2(player.x, player.z, 1.2, -17.6);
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
  const wall = _ray.intersectObjects(R.occluders || [], false)[0];
  const h = hits[0];
  if (wall && wall.distance < h.distance - 0.3) return null; // 建物・塀の向こうは反応しない
  return h.object.userData.tapTarget;
}
function handleTap(cx, cy) {
  if (state !== "play") return;
  const t = pickTarget(cx, cy);
  if (!t) return;
  const a = actionFor(t);
  if (!a) {
    if (t.type === "measure" && has(t.id)) toast("ここはもう{対策|たいさく}{済|ず}みです。", true, 1600);
    return;
  }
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
const tidy = () => has("clutter");
function obstacles() {
  const list = W.FURN.slice();
  if (isQuake()) {
    if (!tidy()) W.TRIP_OBST.forEach((o, i) => list.push([...o.slice(0, 4), "trip", i]));
    if (has("wire")) list.push(W.WIRE_CONES);
  } else {
    list.push(...W.CLUTTER_CALM);
  }
  return list;
}
/** その場所に立てない理由：null | "area" | "furn" | { trip: 番号 } */
function blockedBy(x, z) {
  if (!W.AREAS.some(([x1, x2, z1, z2]) => x >= x1 && x <= x2 && z >= z1 && z <= z2)) return "area";
  for (const o of obstacles()) {
    const [x1, x2, z1, z2] = o;
    if (x > x1 - PR && x < x2 + PR && z > z1 - PR && z < z2 + PR) return o[4] === "trip" ? { trip: o[5] } : "furn";
  }
  return null;
}
const walkable = (x, z) => blockedBy(x, z) === null;

/* ---------------------------------------------------------
 * 世界の作り直し
 * --------------------------------------------------------- */
function resetWorld() {
  gen++;
  tweens.length = 0;
  fallers.length = 0;
  markers.length = 0;
  shaker.amount = 0;
  shadowDirty = 4;
  timeScale = 1;
  blackout = false;
  SND.stopRumble();
  for (const o of [...scene.children]) {
    if (o === camera) continue;
    scene.remove(o);
    disposeTree(o, SHARED_MATS, (t) => t === ringTex || Object.values(markerTex).includes(t));
  }
  for (const k of Object.keys(R)) delete R[k];
  for (const k of Object.keys(L)) delete L[k];

  const mode = isQuake() ? "dusk" : "day";
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), new THREE.MeshBasicMaterial({ map: skyTexture(mode), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
  R.sky = sky;
  const fogC = new THREE.Color(mode === "dusk" ? 0x9a8778 : 0xcdd6dc);
  scene.fog.color.copy(fogC);
  scene.background.copy(fogC);
  scene.fog.near = mode === "dusk" ? 25 : 40;
  scene.fog.far = mode === "dusk" ? 85 : 130;
  R.fogBase = { color: fogC.clone(), near: scene.fog.near, far: scene.fog.far };

  W.buildWorld({ scene, M, S, R, part: world.part, has });
  buildItems();
  W.buildLights(scene, L, mode, LOW_POWER);
  M.lampOn.emissiveIntensity = mode === "dusk" ? 1.6 : 0.15;
  for (const m of ENV_MATS) m.envMapIntensity = m.userData.envBase * (mode === "dusk" ? 0.7 : 1);
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 0.09) o.castShadow = false;
  });

  elapsed = 0;
  timerOn = false;
  aftershockDone = false;
  heartAcc = 0;
  eavesT = 0;
  attempt = { picks: 0, dummy: false, trips: 0, lost: 0 };
  held.length = 0;
  prep.clear();
  Object.assign(eq, { helmet: false, towel: false, whistle: false });
  R.cornerChecked = false;
  R.cornerPassed = false;
  R.eavesHit = false;
  R.tripCool = {};
  R.stepOn = {};
  R.towelNoted = false;
  $("smoke").style.opacity = 0;
  $("pulse").classList.remove("is-on");
  $("hud-timer").classList.remove("is-danger", "is-warn");
  $("telop").hidden = true;
  hideHints();

  // 落下エリアの予兆（パラパラ落ちる砂・瓦のかけら）
  if (isQuake()) {
    const n = 70;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = Z.eaves.x1 + Math.random() * (Z.eaves.x2 - Z.eaves.x1);
      pos[i * 3 + 1] = Math.random() * 3.2;
      pos[i * 3 + 2] = -20.9 + Math.random() * 4.8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    R.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcbbca4, size: 0.05, transparent: true, opacity: 0, depthWrite: false }));
    scene.add(R.dust);
    // 舞い上がる砂ぼこり（塀がくずれた所から）
    const m2 = 90;
    const p2 = new Float32Array(m2 * 3);
    for (let i = 0; i < m2; i++) {
      p2[i * 3] = -2.6 + Math.random() * 3.5;
      p2[i * 3 + 1] = Math.random() * 2.2;
      p2[i * 3 + 2] = 3 - Math.random() * 8;
    }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute("position", new THREE.BufferAttribute(p2, 3));
    R.puff = new THREE.Points(g2, new THREE.PointsMaterial({ color: 0xd8cbb4, size: 0.12, transparent: true, opacity: 0, depthWrite: false }));
    scene.add(R.puff);
  }

  // 第3部：おとな編の対策を最初から反映
  if (world.part === 3) {
    for (const m of MEASURES) if (has(m.id)) MEASURE_FX[m.id](false);
    if (has("eaves")) { eq.helmet = true; prep.add("helmet"); R.helmet.visible = false; }
    if (has("corner")) { eq.whistle = true; prep.add("whistle"); R.whistle.visible = false; }
  }
  if (isQuake()) {
    for (const id of [...Object.keys(ITEMS), "dummy"]) {
      const icon = id === "dummy" ? DUMMY.icon : ITEMS[id].icon;
      addMarker(getTex("item-" + id, () => TX.iconMarkerTexture(icon, "rgba(228, 111, 46, 0.95)")), null, { follow: R[id], kind: "item", id, dy: 0.42, size: 0.26 });
    }
  } else {
    for (const id of ["helmet", "towel", "whistle", "dummy"]) R[id].visible = false;
    if (world.part === 2) for (const m of MEASURES) addMarker(null, W.MPOINT[m.id].marker, { kind: "measure", id: m.id, size: 0.34 });
  }
  practice = { moved: 0, looked: 0 };
  lastPractice = "";
  buildTapTargets();

  player.x = W.SPAWN.x;
  player.z = W.SPAWN.z;
  player.view = world.part === 2 ? "adult" : "child";
  player.eye = EYE[player.view];
  player.crouch = 0;
  player.roll = 0;
  player.bob = 0;
  const a = lookAngles(player.x, player.z, player.eye, ...W.SPAWN.look);
  player.yaw = a.yaw;
  player.pitch = a.pitch;
  $("fade").classList.remove("is-on");
  $("hurt").classList.remove("is-on");
  $("head-guard").hidden = true;
  lastAction = "";
  guide.reset();
  renderEyeBtn();
}

/* ---------------------------------------------------------
 * 事前対策の見た目の変化（第2部はアニメ付き、第3部は animate=false で即反映）
 * --------------------------------------------------------- */
const MEASURE_FX = {
  // 1) 生垣の枝を剪定（目の高さの枝がなくなる）
  async hedge(animate) {
    const br = R.branches;
    if (animate) SND.playClick();
    await anim(animate, 0.9, (k) => { for (const b of br.children) b.scale.x = Math.max(0.001, 1 - k); }, ease.inOut);
    br.visible = false;
    R.hedge.material = M.hedgeTrim;
    if (animate) SND.playClick();
    await anim(animate, 0.5, (k) => { R.hedge.scale.x = 1 - 0.15 * k; R.hedge.position.x = 2.985 + 0.055 * k; });
  },
  // 2) ブロック塀を低くしてフェンスに
  async wall(animate) {
    const wt = R.wallTall;
    await anim(animate, 1.0, (k) => { wt.scale.y = Math.max(0.27, 1 - 0.73 * k); }, ease.inOut);
    R.crack.visible = false;
    const f = new THREE.Group();
    const { BB } = S;
    for (let z = -9.5; z <= -3.5; z += 1.5) BB(M.darkMetal, -0.04, 0.04, 0.6, 1.8, z - 0.03, z + 0.03, f);
    BB(M.darkMetal, -0.03, 0.03, 1.75, 1.8, -9.6, -3.4, f);
    BB(M.darkMetal, -0.03, 0.03, 0.62, 0.66, -9.6, -3.4, f);
    for (let z = -9.55; z <= -3.45; z += 0.12) BB(M.metal, -0.01, 0.01, 0.62, 1.76, z - 0.006, z + 0.006, f, { cast: false });
    f.position.set(-2.78, 0, 0);
    scene.add(f);
    if (animate) { f.scale.y = 0.001; SND.playClick(); }
    await anim(animate, 0.6, (k) => { f.scale.y = Math.max(0.001, k); }, ease.out);
  },
  // 3) 自転車・プランター・A型看板を片づけ、安全ルートの目印
  async clutter(animate) {
    if (world.part === 2) {
      const b = R.bike;
      const p0 = b.position.clone();
      const r0 = b.rotation.y;
      if (animate) SND.playTap(0.3);
      await anim(animate, 0.7, (k) => { b.position.set(p0.x + (-2.28 - p0.x) * k, 0, p0.z + (-1.4 - p0.z) * k); b.rotation.y = r0 + (Math.PI / 2 - r0) * k; });
      const pl = R.planter;
      const q0 = pl.position.clone();
      await anim(animate, 0.5, (k) => { pl.position.set(q0.x + (3.4 - q0.x) * k, Math.sin(k * Math.PI) * 0.2, q0.z); });
      for (const g of R.aboards) {
        const a0 = g.position.clone();
        if (animate) SND.playTap(0.2);
        await anim(animate, 0.4, (k) => { g.position.z = a0.z + ((a0.z > -18.5 ? -16.15 : -20.9) - a0.z) * k; });
      }
    }
    routeArrows([[0.2, -1.2, 0], [0.4, -3.4, 0], [7.2, -18.6, -Math.PI / 2], [13.8, -18.2, -Math.PI / 2]], animate);
  },
  // 4) 自動販売機の固定確認＋「前に立たない」安全ライン
  async vending(animate) {
    const { BB } = S;
    const g = new THREE.Group();
    scene.add(g);
    for (const x of [5.6, 6.4]) BB(M.metal, x - 0.05, x + 0.05, 1.7, 1.95, -16.05, -15.95, g); // 壁との固定金具
    const line = BB(M.yellow, 4.9, 7.1, 0, 0.006, -18.06, -17.94, g, { cast: false });
    for (const x of [4.9, 7.1]) BB(M.yellow, x - 0.06, x + 0.06, 0, 0.006, -18.0, -16.9, g, { cast: false });
    if (animate) { g.scale.setScalar(0.001); SND.playClick(); }
    await anim(animate, 0.5, (k) => g.scale.setScalar(Math.max(0.001, k)), ease.out);
    void line;
  },
  // 5) 電線：下見で「近づかない」目印（第3部はコーンと立入禁止テープで囲う）
  async wire(animate) {
    const { B, cyl } = S;
    const g = new THREE.Group();
    scene.add(g);
    const sign = new THREE.Group();
    sign.position.set(2.5, 0, -10.2);
    g.add(sign);
    cyl(0.03, 0.03, 1.6, M.darkMetal, 0, 0, 0, sign, 8);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), M.cautionWire);
    sp.position.set(0, 1.6, 0);
    sp.rotation.y = -Math.PI / 2;
    sign.add(sp);
    if (isQuake()) {
      const [x1, x2, z1, z2] = W.WIRE_CONES;
      const cones = [[x1 + 0.1, z1 + 0.1], [x1 + 0.1, (z1 + z2) / 2], [x1 + 0.1, z2 - 0.1], [(x1 + x2) / 2, z1 + 0.1], [(x1 + x2) / 2, z2 - 0.1]];
      for (const [x, z] of cones) {
        cyl(0.03, 0.16, 0.6, M.orange, x, 0, z, g, 10);
        B(0.34, 0.03, 0.34, M.rubber, x, 0, z, g, { cast: false });
      }
      const tape = (ax, az, bx, bz) => {
        const len = Math.hypot(bx - ax, bz - az);
        const t = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.07), M.tape);
        t.position.set((ax + bx) / 2, 0.55, (az + bz) / 2);
        t.rotation.y = -Math.atan2(bz - az, bx - ax);
        g.add(t);
      };
      tape(x1 + 0.1, z1 + 0.1, x1 + 0.1, z2 - 0.1);
      tape(x1 + 0.1, z1 + 0.1, (x1 + x2) / 2, z1 + 0.1);
      tape(x1 + 0.1, z2 - 0.1, (x1 + x2) / 2, z2 - 0.1);
    }
    routeArrows([[-0.7, -10.3, 0], [-0.7, -12.9, 0]], animate);
    if (animate) { g.scale.setScalar(0.001); SND.playClick(); }
    await anim(animate, 0.5, (k) => g.scale.setScalar(Math.max(0.001, k)), ease.out);
  },
  // 6) 通学ヘルメットを準備（かばんへ）
  async eaves(animate) {
    if (!animate) return;
    await flyToBag(R.helmetDemo || makeDemo("helmet"));
  },
  // 7) 防災ホイッスルを常備＋公園の目印（角の塀に案内板）
  async corner(animate) {
    const g = new THREE.Group();
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.44), M.parkArrow);
    p.position.set(2.69, 1.75, -14.4);
    p.rotation.y = -Math.PI / 2;
    g.add(p);
    scene.add(g);
    if (animate) {
      g.scale.setScalar(0.001);
      SND.playClick();
      await anim(true, 0.5, (k) => g.scale.setScalar(Math.max(0.001, k)), ease.out);
      await flyToBag(makeDemo("whistle"));
    }
  },
};
/** 地面の緑の矢印（安全ルートの目印） */
function routeArrows(list, animate) {
  for (const [x, z, rot] of list) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), M.route);
    m.rotation.set(-Math.PI / 2, 0, rot);
    m.position.set(x, 0.012, z);
    m.renderOrder = 2;
    scene.add(m);
    if (animate) {
      m.scale.setScalar(0.001);
      tween(0.4, (k) => m.scale.setScalar(Math.max(0.001, k)), ease.out);
    }
  }
}
/** 第2部：準備したグッズをその場に出して、かばんへ入れる演出 */
function makeDemo(id) {
  const src = R[id];
  const o = src.clone();
  o.visible = true;
  scene.add(o);
  const f = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  o.position.set(player.x + f.x * 0.9, player.eye - 0.25, player.z + f.z * 0.9);
  o.scale.setScalar(1.6);
  return o;
}
async function flyToBag(o) {
  const p0 = o.position.clone();
  SND.playPickup();
  await tween(0.5, (k) => { o.rotation.y += 0.15; o.position.y = p0.y + Math.sin(k * Math.PI) * 0.15; });
  await tween(0.45, (k) => {
    o.position.set(p0.x + (player.x - p0.x) * k, p0.y - 0.5 * k, p0.z + (player.z - p0.z) * k);
    o.scale.setScalar(1.6 * (1 - k * 0.9));
  });
  o.visible = false;
}

/* ---------------------------------------------------------
 * UI（HUD）
 * --------------------------------------------------------- */
function renderHUD() {
  const p2 = world.part === 2;
  const pr = isPractice();
  const labels = {
    1: `<b>第1部</b><span>{子|こ}ども{編|へん}</span><small>[[i:child]] 100cm</small>`,
    2: `<b>第2部</b><span>おとな{編|へん}</span><small>[[i:adult]] ${player.view === "adult" ? "170cm" : "100cm"}</small>`,
    3: `<b>第3部</b><span>{検証|けんしょう}ラン</span><small>[[i:child]] 100cm</small>`,
    0: `<b>れんしゅう</b><span>オリエンテーション</span><small>[[i:child]] 100cm</small>`,
  };
  $("hud-part").innerHTML = furi(labels[world.part]);
  $("hud-part").dataset.part = world.part;
  $("hud-equip").hidden = p2 || pr;
  $("hud-stat").hidden = p2 || pr;
  $("hud-trip").hidden = p2 || pr;
  $("hud-timer").hidden = p2 || pr;
  $("hud-practice").hidden = !pr;
  if (pr) renderPractice();
  $("hud-prep").hidden = !p2;
  $("btn-test").hidden = !p2;
  $("btn-eye").hidden = !p2;
  document.body.classList.toggle("is-part2", p2);
  requestAnimationFrame(layoutVars);
  const ul = $("equip-list");
  ul.innerHTML = "";
  for (const id of prep) {
    const li = document.createElement("li");
    li.className = "is-on is-prep";
    li.dataset.item = id;
    li.title = `${plain(ITEMS[id].name)}（事前に準備）`;
    li.innerHTML = `<span class="eq-icon">${svg(ITEMS[id].icon)}</span><span class="eq-name">${furi("{準備|じゅんび}{済|ず}み")}</span>`;
    ul.appendChild(li);
  }
  for (let i = 0; i < MAX_HOLD; i++) {
    const id = held[i];
    const li = document.createElement("li");
    if (id) {
      const it = ITEMS[id];
      li.className = "is-on";
      li.dataset.item = id;
      li.title = plain(it.name);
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
    li.title = "キーホルダー（役に立たない）";
    li.innerHTML = `<span class="eq-icon">${svg(DUMMY.icon)}</span><span class="eq-name">${furi("{役|やく}に{立|た}たない")}</span>`;
    ul.appendChild(li);
  }
  $("hud-hurt").textContent = run.injuries;
  $("hud-trips").textContent = attempt.trips;
  const c = costSummary(MEASURES, world.measures);
  $("prep-count").textContent = c.count;
  $("prep-cost").textContent = yen(c.total);
  $("prep-zero").textContent = c.zero;
}
function renderEyeBtn() {
  const b = $("btn-eye");
  const child = player.view === "child";
  b.setAttribute("aria-pressed", child ? "true" : "false");
  b.innerHTML = `${svg(child ? "child" : "adult")}<span class="eye-label">${child ? "子ども目線 100cm" : "おとな目線 170cm"}</span>`;
}
function toggleEye() {
  if (world.part !== 2 || (state !== "play" && state !== "action")) return;
  player.view = player.view === "adult" ? "child" : "adult";
  SND.playSelect();
  renderEyeBtn();
  renderHUD();
  toast(player.view === "child"
    ? "[[i:child]]<span>{子|こ}どもの{目|め}の{高|たか}さ（100cm）です。{生垣|いけがき}の{枝|えだ}や{看板|かんばん}が、ちょうど{顔|かお}の{前|まえ}に{来|き}ます。</span>"
    : "[[i:adult]]<span>おとなの{目|め}の{高|たか}さ（170cm）です。{枝|えだ}や{看板|かんばん}は{腰|こし}の{高|たか}さで、{気|き}づきにくくなります。</span>", false, 3600);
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
const minimap = createMinimap($("minimap"), { bounds: W.MAP_BOUNDS, maxPx: 150, drawBase: W.drawMapBase });
function drawMinimap() {
  minimap.draw(player, ({ ctx, map, mx, mz }) => {
    if (world.part !== 2) return;
    for (const m of MEASURES) {
      const [px, pz] = W.MPOINT[m.id].map;
      const done = has(m.id);
      ctx.beginPath();
      ctx.arc(mx(px), mz(pz), Math.max(4, map.s * 0.95), 0, Math.PI * 2);
      ctx.fillStyle = done ? "#2e9f7c" : "#e46f2e";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawIcon(ctx, done ? "check" : "wrench", mx(px), mz(pz), Math.max(6, map.s * 1.2), "#fff", 3);
    }
  });
}

function updateExitDir() {
  const show = (isQuake() || isPractice()) && (state === "play" || state === "action" || state === "trip");
  if (!show) { exitDir(false); return; }
  const beforeCorner = player.x < 2.6 && player.z > -17.2;
  const tx = beforeCorner ? 0.6 : 16.8;
  const tz = -18.5;
  const dx = tx - player.x;
  const dz = tz - player.z;
  const dist = Math.max(0, Math.round(Math.hypot(dx, dz) + (beforeCorner ? 16.2 : 0)));
  const arrow = arrowFor(angleDelta(player.yaw, Math.atan2(-dx, -dz)));
  exitDir(true, arrow, `${furi("さくら{公園|こうえん}")} <b>EXIT</b>`, dist);
}

/* ---------------------------------------------------------
 * 地震の演出（第1部・第3部）
 * --------------------------------------------------------- */
function setLamps(level) {
  M.lampOn.emissiveIntensity = 1.6 * level;
  M.lampOn.color.setScalar(0.4 + 0.6 * level);
  for (const p of L.street) p.intensity = L.base.street * level;
}
async function quakeIntro({ quick = false } = {}) {
  const g = gen;
  state = "intro";
  showPlayUI(true);
  ui.act.hidden = true;
  guide(null);
  timeScale = quick ? 5 : 1;
  // 地震前の位置に戻し、揺れの中で倒れていく
  const finals = [];
  const keep = (o, f) => { if (o) { finals.push([o, o.position.clone(), o.rotation.clone()]); f(o); } };
  if (!tidy()) {
    keep(R.bike, (o) => { o.position.set(-2.15, 0, -2.1); o.rotation.set(0, 0.35, 0); });
    keep(R.planter, (o) => { o.position.set(2.2, 0, -2.1); o.rotation.set(0, 0, 0); });
    keep(R.aboards[0], (o) => { o.children[0].rotation.x = 0; o.children[0].position.y = 0; });
    keep(R.noboriA, (o) => { o.rotation.z = 0; o.position.set(12.85, 0, -20.6); });
  }
  const lean0 = R.leanPole.rotation.z;
  R.leanPole.rotation.z = 0.07;
  if (R.droopWire) R.droopWire.visible = false;
  R.stepMeshes.forEach((s) => { s.userData.y = s.position.y; s.position.y = -0.12; });
  if (!quick) {
    $("eew").hidden = false;
    SND.playAlarm(5);
    await wait(2.4);
  }
  SND.startRumble();
  $("quake-msg").hidden = false;
  await tween(1.4, (k) => { shaker.amount = 0.25 + k * 0.95; SND.setRumble(0.3 + k * 0.7); }, ease.linear);
  $("eew").hidden = true;
  // 街灯のチカチカ → 停電
  let flicker = true;
  (async () => {
    while (flicker && g === gen) {
      setLamps(blackout ? 0 : Math.random() < 0.5 ? 1 : 0.1);
      await wait(0.06 + Math.random() * 0.15);
    }
  })();
  // 塀の一部がくずれて砂ぼこり
  R.fallBlocks.forEach((b, i) => {
    wait(i * 0.12).then(() => {
      if (g !== gen) return;
      drop(b, { vel: new THREE.Vector3(0.8 + Math.random(), 0.5, (Math.random() - 0.5) * 0.6), ang: new THREE.Vector3(Math.random() * 5, Math.random() * 3, Math.random() * 5), floorY: 0, restY: 0.075, restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * 3, 0)) });
    });
  });
  tween(2.5, (k) => { R.puff.material.opacity = Math.sin(k * Math.PI) * 0.55; });
  // 自転車・プランター・看板が倒れる
  for (const [o, p, r] of finals) {
    const p0 = o.position.clone();
    const r0 = o.rotation.clone();
    const c0 = o.children[0] ? { rx: o.children[0].rotation.x, y: o.children[0].position.y } : null;
    wait(0.3 + Math.random() * 0.8).then(() => tween(0.7, (k) => {
      o.position.lerpVectors(p0, p, k);
      o.rotation.set(r0.x + (r.x - r0.x) * k, r0.y + (r.y - r0.y) * k, r0.z + (r.z - r0.z) * k);
      if (o === R.aboards[0] && c0 && o.userData.fallen) { o.children[0].rotation.x = o.userData.fallen.rx * k; o.children[0].position.y = o.userData.fallen.y * k; }
    }, ease.in).then(() => SND.playThud(0.25)));
  }
  // 電柱が傾き、電線が垂れ下がって火花
  tween(2.0, (k) => { R.leanPole.rotation.z = 0.07 + (lean0 - 0.07) * k; }, ease.out);
  wait(1.6).then(() => {
    if (g !== gen) return;
    if (R.droopWire) R.droopWire.visible = true;
    SND.playZap(0.35);
    R.sparkOn = true;
  });
  // 歩道ブロック・側溝のフタがめくれる
  R.stepMeshes.forEach((s) => tween(1.2, (k) => { s.position.y = -0.12 + (s.userData.y + 0.12) * k; }));
  // 商店街：看板がゆれ、瓦が数枚落ちる
  R.eavesTiles.filter((_, i) => i % 4 === 1).forEach((t) => {
    drop(t, { vel: new THREE.Vector3((Math.random() - 0.5), 0.3, (Math.random() - 0.5) * 2), ang: new THREE.Vector3(4, 2, 3), floorY: 0, restY: 0.03, restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * 3, 0)) });
  });
  // 自動販売機がグラグラ
  if (!has("vending")) R.wobVend = true;
  await wait(1.0);
  blackout = true;
  SND.playClick();
  tween(1.2, (k) => { L.hemi.intensity = L.base.hemi * (1 - 0.25 * k); });
  await wait(2.2);
  await tween(2.4, (k) => { shaker.amount = 1.2 * (1 - k); SND.setRumble(1 - k); }, ease.out);
  shaker.amount = 0;
  SND.stopRumble();
  flicker = false;
  await wait(0.2);
  setLamps(0);
  // 地震のあとの砂ぼこり（少しもやがかかる）
  scene.fog.near = 16;
  scene.fog.far = 60;
  scene.fog.color.set(0xa3927f);
  scene.background.copy(scene.fog.color);
  R.fogBase = { color: scene.fog.color.clone(), near: 16, far: 60 };
  $("quake-msg").hidden = true;
  await wait(0.3);
  if (g !== gen) return;
  timeScale = 1;
  if (quick) startPlay();
  else showStory(world.part);
}

/* ---------------------------------------------------------
 * 危険の判定
 * --------------------------------------------------------- */
const inRect = (r, x, z) => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2;
function inZone(id, x, z) {
  if (id === "wire") return dist2(x, z, Z.wire.x, Z.wire.z) < Z.wire.r;
  return inRect(Z[id], x, z);
}
function hazardActive(id) {
  if (!isQuake()) return false;
  switch (id) {
    case "branch": return !has("hedge");
    case "wall": return !has("wall");
    case "vending": return !has("vending");
    case "wire": return !has("wire");
    case "eaves": return !eq.helmet;
    case "corner": return !eq.whistle && !R.cornerChecked;
    default: return false;
  }
}
const EAVES_CYCLE = 3.6;
const EAVES_DANGER = 1.4;
const eavesDanger = () => eavesT % EAVES_CYCLE < EAVES_DANGER;
function checkHazards() {
  const { x, z } = player;
  for (const id of ["branch", "wall", "wire", "vending", "corner", "eaves"]) {
    if (!hazardActive(id) || !inZone(id, x, z)) continue;
    if (id === "eaves" && !eavesDanger()) continue; // 予兆が止んだすきなら通れる
    die(id);
    return;
  }
  // 笛で知らせながら角を通過
  if (eq.whistle && !R.cornerChecked && !R.cornerPassed && inZone("corner", x, z)) {
    R.cornerPassed = true;
    SND.playWhistle();
    toast("[[i:whistle]]<span>ピピーッ！ {笛|ふえ}で{知|し}らせながら、{素早|すばや}く{曲|ま}がり{角|かど}を{通過|つうか}！</span>", true, 3000);
  }
  // ヘルメットで頭を守って通る（瓦が当たる）
  if (eq.helmet && !R.eavesHit && inZone("eaves", x, z)) {
    R.eavesHit = true;
    helmetGuard();
  }
  $("head-guard").hidden = !(eq.helmet && x > Z.eaves.x1 - 1.2 && x < Z.eaves.x2 + 0.8);
  // 足元の段差（踏むと転ぶ）
  W.STEP_TRAPS.forEach((t, i) => {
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
function warnings() {
  const { x, z } = player;
  if (hazardActive("corner") && z < -14.2 && x < 2.6) return [HAZARDS.corner.warn, true];
  if (hazardActive("wire") && dist2(x, z, Z.wire.x, Z.wire.z) < 3.2) return [HAZARDS.wire.warn, true];
  if (hazardActive("wall") && x < -0.2 && z < -2.8 && z > -10.2) return [HAZARDS.wall.warn, true];
  if (hazardActive("branch") && x > 0.3 && z < -4.6 && z > -9.4) return [HAZARDS.branch.warn, true];
  if (hazardActive("vending") && x > 4.0 && x < 8.0 && z > -18.9) return [HAZARDS.vending.warn, true];
  if (hazardActive("eaves") && x > Z.eaves.x1 - 1.8 && x < Z.eaves.x2) return eavesDanger() ? [HAZARDS.eaves.warn, true] : [HAZARDS.eaves.go, false];
  if (!tidy()) for (const o of W.TRIP_OBST) if (nearRect(o, x, z, 1.0)) return [TRIPS[o[4]].warn, true];
  for (const t of W.STEP_TRAPS) if (nearRect(t, x, z, 0.9)) return [TRIPS[t[4]].warn, true];
  return null;
}
function speedFactor() {
  if (!isQuake()) return 1;
  return remaining() <= 25 && !eq.towel ? 0.85 : 1; // 砂ぼこりで少し遅くなる（ハンカチで防げる）
}

/** つまずき・足止め（ケガではなくタイムロス） */
async function trip(kind) {
  if (state !== "play") return;
  const g = gen;
  const t = TRIPS[kind];
  state = "trip";
  attempt.trips++;
  attempt.lost += t.loss;
  const STUMBLE = 0.75; // この間も時間は進む
  elapsed += Math.max(0, t.loss - STUMBLE);
  input.stop();
  ui.act.hidden = true;
  SND.playThud(0.35);
  flash("pulse");
  toast(`[[i:${t.icon}]]<span>${t.msg}</span>`, false, 2200);
  renderHUD();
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
  const g = gen;
  const t = R.fallTile;
  t.visible = true;
  t.position.set(player.x + 0.1, 3.3, player.z - 0.2);
  drop(t, { vel: new THREE.Vector3(0.4, 0, 0.2), ang: new THREE.Vector3(3, 1, 4), floorY: 0, restY: 0.03, restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 1, 0)) });
  await wait(0.5);
  if (g !== gen) return;
  SND.playThud(0.3);
  toast("[[i:helmet]]<span>コツン！ {瓦|かわら}が{落|お}ちてきたが、ヘルメットで{頭|あたま}を{守|まも}れました。</span>", true, 3000);
}

/* ケガ（ゲームオーバー）の演出 */
const DEATH = {
  async timeout() {
    SND.startRumble();
    SND.setRumble(1);
    shaker.amount = 1.1;
    $("smoke").style.opacity = 0.95;
    await tween(1.0, (k) => { player.crouch = 0.4 * k; scene.fog.far = 8 - 5 * k; scene.fog.near = 0.3; });
    SND.stopRumble();
  },
  async branch() {
    SND.playCrunch();
    turnTo([player.x + 1.2, 1.0, player.z], 0.15);
    await tween(0.35, (k) => { player.pitch += 0.02; player.roll = -0.3 * k; player.crouch = 0.3 * k; }, ease.out);
  },
  async wall() {
    const p = R.wallPivot;
    turnTo([-2.6, 1.6, player.z - 0.5], 0.3);
    SND.playThud(0.5);
    await tween(0.6, (k) => { p.rotation.z = -1.25 * k; }, ease.in);
    SND.playThud(0.9);
    shaker.amount = 0.6;
    R.puff.position.set(0, 0, -7.5);
    R.puff.material.opacity = 0.7;
    tween(0.4, (k) => { player.crouch = 0.55 * k; player.roll = 0.3 * k; });
  },
  async vending() {
    const p = R.vendPivot;
    turnTo([6.0, 1.2, -16.4], 0.3);
    await tween(0.65, (k) => { p.rotation.x = -1.35 * k; }, ease.in);
    SND.playThud(0.9);
    shaker.amount = 0.6;
    tween(0.4, (k) => { player.crouch = 0.55 * k; player.roll = -0.3 * k; });
  },
  async wire() {
    SND.playZap(0.6);
    L.spark.intensity = 30;
    flash("pulse");
    await tween(0.5, (k) => { shaker.amount = 0.5 * (1 - k); player.crouch = 0.4 * k; });
    SND.playZap(0.5);
  },
  async eaves() {
    const t = R.fallTile;
    t.visible = true;
    const p0 = new THREE.Vector3(player.x, 3.4, player.z - 0.3);
    const tgt = new THREE.Vector3(player.x, player.eye + 0.1, player.z);
    turnTo([player.x, 3.2, player.z - 0.8], 0.25);
    await tween(0.4, (k) => { t.position.lerpVectors(p0, tgt, k); t.rotation.x = 4 * k; }, ease.in);
    t.visible = false;
    SND.playShatter(0.5);
    tween(0.35, (k) => { player.crouch = 0.5 * k; player.roll = -0.25 * k; });
  },
  async corner() {
    const b = R.bike.clone();
    scene.add(b);
    b.visible = true;
    b.rotation.set(0, -Math.PI / 2, 0);
    const p0 = new THREE.Vector3(player.x + 6, 0, player.z);
    turnTo([player.x + 4, 0.8, player.z], 0.25);
    SND.playWarn();
    await tween(0.55, (k) => { b.position.set(p0.x + (player.x + 0.6 - p0.x) * k, 0, player.z); }, ease.in);
    SND.playThud(0.8);
    tween(0.4, (k) => { player.crouch = 0.55 * k; player.roll = 0.35 * k; player.pitch = -0.3 * k; });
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
  run.injuries++;
  renderHUD();
  await DEATH[id]();
  if (g !== gen) return;
  flash("hurt");
  SND.playHurt();
  await wait(0.9);
  if (g !== gen) return;
  shaker.amount = 0;
  const h = id === "timeout" ? TIMEOUT : HAZARDS[id];
  const mono = id === "timeout" && attempt.dummy;
  renderGameOver(furi, { icon: mono ? DUMMY.icon : h.icon, name: h.name, why: h.why, hint: h.hint, mono: mono ? { title: TIMEOUT.dummyTitle, why: TIMEOUT.dummyWhy } : null });
  $("gameover").dataset.hazard = id;
  showPlayUI(false);
  setTimeout(() => $("btn-retry").focus({ preventScroll: true }), 60);
}

/* ---------------------------------------------------------
 * アクション（拾う・安全確認・対策する）
 * --------------------------------------------------------- */
let curAction = null;
let lastAction = "";
function findAction() {
  if (state !== "play") return null;
  const { x, z } = player;
  if (isQuake()) {
    let best = null;
    for (const id of [...Object.keys(ITEMS), "dummy"]) {
      const o = R[id];
      if (!o || !o.visible || (id === "dummy" ? attempt.dummy : eq[id])) continue;
      const d = dist2(x, z, o.position.x, o.position.z);
      if (d < 1.05 && (!best || d < best.d)) best = { type: id === "dummy" ? "dummy" : "item", id, d };
    }
    if (best) return best;
    if (hazardActive("corner") && z < -14.6 && x < 2.4) return { type: "check" };
    return null;
  }
  if (world.part !== 2) return null;
  let best = null;
  for (const m of MEASURES) {
    if (has(m.id)) continue; // 対策済みの場所では案内カードを出さない（押せないボタンが出たまま残らないように）
    const p = W.MPOINT[m.id];
    for (const [ax, az] of p.at) {
      const d = dist2(x, z, ax, az);
      if (d < p.r && (!best || d < best.d)) best = { type: "measure", id: m.id, d };
    }
  }
  return best;
}
function setBtn(el, html) { el.innerHTML = html; }
function updateAction() {
  const a = findAction();
  const key = a ? `${a.type}:${a.id || ""}` : "";
  curAction = a; // キーが同じでも常に最新にする（拾った直後の古い対象を残さない）
  if (key === lastAction) return;
  lastAction = key;
  const info = $("act-info");
  const btn = ui.actBtn;
  btn.disabled = false;
  btn.className = "btn act-btn";
  info.hidden = true;
  if (!a) {
    ui.act.hidden = true;
    return;
  }
  ui.act.hidden = false;
  if (a.type === "item") {
    const it = ITEMS[a.id];
    setBtn(btn, `${svg(it.icon)}拾う<small>${plain(it.name)}</small>`);
    btn.classList.add("is-item");
  } else if (a.type === "dummy") {
    setBtn(btn, `${svg(DUMMY.icon)}拾う<small>${DUMMY.plain}</small>`);
    btn.classList.add("is-item");
  } else if (a.type === "check") {
    setBtn(btn, `${svg("eye")}止まって安全確認<small>約2秒</small>`);
    btn.classList.add("is-clear");
  } else {
    const m = MEASURES.find((mm) => mm.id === a.id);
    info.hidden = false;
    $("act-place").innerHTML = `${svg(m.icon)}<span>${furi(m.place)}</span>`;
    $("act-name").innerHTML = furi(m.name);
    $("act-cost").innerHTML = m.cost === 0
      ? furi("[[i:yen]]<span>{費用|ひよう}の{目安|めやす} <b>0{円|えん}</b></span> <span class=\"tag-zero\">{今日|きょう}からできる</span>")
      : furi(`[[i:yen]]<span>{費用|ひよう}の{目安|めやす} <b>${yen(m.cost)}{円|えん}</b></span>`);
    $("act-desc").innerHTML = furi(m.desc);
    setBtn(btn, `${svg("wrench")}対策する`);
    btn.classList.add("is-measure");
  }
}
const gaugeOpts = (g) => ({ moveActive: () => input.moveActive(), alive: () => g === gen && state === "action" });
async function doAction() {
  const a = curAction;
  if (!a || state !== "play") return;
  const g = gen;
  SND.playSelect();
  if (a.type === "item") {
    state = "action";
    const it = ITEMS[a.id];
    const r = await runGauge(1.6, `[[i:${it.icon}]]${it.name}を{手|て}に{取|と}っています…`, gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled" && state === "action") { state = "play"; lastAction = ""; } return; }
    ui.act.hidden = true;
    const o = R[a.id];
    if (o.userData.baseScale == null) o.userData.baseScale = o.scale.x;
    const p0 = o.getWorldPosition(new THREE.Vector3());
    const s0 = o.scale.x;
    await tween(0.35, (k) => {
      const ty = player.eye - 0.3;
      o.position.set(p0.x + (player.x - p0.x) * k, p0.y + (ty - p0.y) * k + Math.sin(k * Math.PI) * 0.25, p0.z + (player.z - p0.z) * k);
      o.scale.setScalar(s0 * (1 - k * 0.85));
    });
    if (g !== gen || state !== "action") return;
    o.visible = false;
    let dropped = null;
    if (held.length >= MAX_HOLD) {
      dropped = held.shift();
      putDown(dropped, player.x, player.z);
    }
    held.push(a.id);
    eq[a.id] = true;
    attempt.picks++;
    SND.playSuccess();
    if (dropped) toast(`[[i:bag]]{持|も}てるのは2つまで。${ITEMS[dropped].name}を{置|お}いて、${it.name}に{持|も}ち{替|か}えました。`, false, 3400);
    else toast(it.got, true, 3000);
    renderHUD();
    const li = document.querySelector(`#equip-list li[data-item="${a.id}"]:not(.is-prep)`);
    if (li) li.classList.add("is-new");
    state = "play";
    lastAction = "";
  } else if (a.type === "dummy") {
    state = "action";
    const r = await runGauge(3.0, `[[i:${DUMMY.icon}]]${DUMMY.name}を{拾|ひろ}っています…`, gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled" && state === "action") { state = "play"; lastAction = ""; } return; }
    ui.act.hidden = true;
    R.dummy.visible = false;
    attempt.dummy = true;
    SND.playWarn();
    toast(DUMMY.got, false, 3800);
    renderHUD();
    state = "play";
    lastAction = "";
  } else if (a.type === "check") {
    state = "action";
    turnTo([6, 1.2, -18.4], 0.6);
    // 確認している間に、角の先へ瓦が落ちてくる（止まったから無事）
    const t = R.fallTile;
    wait(0.9).then(() => {
      if (g !== gen || state !== "action") return;
      t.visible = true;
      t.position.set(3.6, 3.4, -17.4);
      drop(t, { vel: new THREE.Vector3(0.2, 0, -0.1), ang: new THREE.Vector3(3, 1, 4), floorY: 0, restY: 0.03, restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.7, 0)) });
      wait(0.55).then(() => g === gen && SND.playShatter(0.3));
    });
    const r = await runGauge(1.9, "[[i:eye]]{左右|さゆう}と{上|うえ}をよく{見|み}て、{安全|あんぜん}{確認|かくにん}しています…", gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled" && state === "action") { state = "play"; lastAction = ""; } return; }
    ui.act.hidden = true;
    R.cornerChecked = true;
    SND.playChime();
    toast("{瓦|かわら}が{落|お}ちてきた！ {止|と}まって{確認|かくにん}したので{無事|ぶじ}。{今|いま}なら{安全|あんぜん}に{曲|ま}がれる！", true, 3000);
    state = "play";
    lastAction = "";
  } else if (a.type === "measure" && !has(a.id)) {
    state = "action";
    ui.act.hidden = true;
    const m = MEASURES.find((mm) => mm.id === a.id);
    world.measures.add(a.id);
    renderHUD();
    await MEASURE_FX[a.id](true);
    if (g !== gen) return;
    SND.playSuccess();
    toast(`{対策|たいさく}{完了|かんりょう}！ ${m.done}`, true, 3200);
    state = "play";
    lastAction = "";
    if (world.measures.size === MEASURES.length) $("btn-test").classList.add("is-ready");
  }
}
function putDown(id, x, z) {
  shadowDirty = Math.max(shadowDirty, 2);
  const o = R[id];
  o.visible = true;
  o.scale.setScalar(o.userData.baseScale || 1);
  o.position.set(x, 0.02, z);
  eq[id] = false;
}

/* ---------------------------------------------------------
 * ゴール（公園の入口を通る）・クリア・結果
 * --------------------------------------------------------- */
async function reachPark() {
  const g = gen;
  state = "exit";
  timerOn = false;
  ui.act.hidden = true;
  guide("{一時|いちじ}{避難|ひなん}{場所|ばしょ}に{着|つ}いた！");
  input.stop();
  SND.playChime();
  await turnTo([22, 1.2, -18.5], 0.5);
  if (g !== gen) return;
  const x0 = player.x;
  const z0 = player.z;
  $("fade").classList.add("is-on");
  await tween(1.1, (k) => { player.x = x0 + 2.2 * k; player.z = z0 + (-18.5 - z0) * k; player.bob += 0.15; }, ease.linear);
  if (g !== gen) return;
  showClear();
}
function showClear() {
  state = "clear";
  SND.playFanfare();
  showPlayUI(false);
  const sec = isPractice() ? (performance.now() - startTime) / 1000 : elapsed;
  const r = { time: sec, left: remaining(), injuries: run.injuries, trips: attempt.trips, lost: attempt.lost, picks: attempt.picks, dummy: attempt.dummy, at: Date.now() };
  const ko = furi("{個|こ}");
  const kai = furi("{回|かい}");
  if (isPractice()) {
    $("c0-time").innerHTML = fmtSec(sec);
    $("clear0").hidden = false;
    $("clear0").scrollTop = 0;
    return;
  }
  if (world.part === 1) {
    rec.save({ p1: r });
    $("c1-time").innerHTML = fmtSec(sec);
    $("c1-left").innerHTML = fmtSec(r.left);
    $("c1-hurt").innerHTML = `${run.injuries}<small>${kai}</small>`;
    $("c1-trips").innerHTML = `${r.trips}<small>${kai}</small>`;
    $("c1-items").innerHTML = `${r.picks}<small>${ko}</small>`;
    const dn = $("c1-dummy");
    dn.hidden = !r.dummy;
    if (r.dummy) dn.innerHTML = furi("[[i:keychain]]<span>キーホルダーを{拾|ひろ}って{時間|じかん}をロスしました。<b>モノより{命|いのち}！</b> {道|みち}に{落|お}ちた{物|もの}を{拾|ひろ}っていると{余震|よしん}に{巻|ま}き{込|こ}まれるよ！</span>");
    $("clear1").hidden = false;
    $("clear1").scrollTop = 0;
  } else {
    showResult(rec.save({ p3: { ...r, measures: [...world.measures] } }));
  }
}
function showResult(recd) {
  const { p1, p3 } = recd;
  const kai = furi("{回|かい}");
  const ko = furi("{個|こ}");
  const na = "<span class=\"na\">きろくなし</span>";
  const dummyMark = (p) => (p.dummy ? `<small class="ba-dummy" title="キーホルダー">＋${svg("keychain")}</small>` : "");
  $("ba-t1").innerHTML = p1 ? fmtSec(p1.time) : na;
  $("ba-t3").innerHTML = fmtSec(p3.time);
  $("ba-l1").innerHTML = p1 ? fmtSec(p1.left) : na;
  $("ba-l3").innerHTML = fmtSec(p3.left);
  $("ba-h1").innerHTML = p1 ? `${p1.injuries}<small>${kai}</small>` : na;
  $("ba-h3").innerHTML = `${p3.injuries}<small>${kai}</small>`;
  $("ba-r1").innerHTML = p1 ? `${p1.trips}<small>${kai}</small>` : na;
  $("ba-r3").innerHTML = `${p3.trips}<small>${kai}</small>`;
  $("ba-i1").innerHTML = p1 ? `${p1.picks}<small>${ko}</small>${dummyMark(p1)}` : na;
  $("ba-i3").innerHTML = `${p3.picks}<small>${ko}</small>${dummyMark(p3)}`;
  const msgs = [];
  if (p1) {
    const dt = p1.time - p3.time;
    if (dt > 0.5) msgs.push(`{避難|ひなん}が<b>${dt.toFixed(1)}{秒|びょう}</b>{早|はや}くなりました。`);
    else if (dt < -0.5) msgs.push(`{避難|ひなん}は${(-dt).toFixed(1)}{秒|びょう}{遅|おそ}くなりました。`);
    else msgs.push("{避難|ひなん}タイムはほぼ{同|おな}じです。");
    const dh = p1.injuries - p3.injuries;
    if (dh > 0) msgs.push(`ケガが<b>${dh}{回|かい}</b>{減|へ}りました。`);
    else if (p3.injuries === 0) msgs.push("ケガは0{回|かい}でした。");
    const dr = p1.trips - p3.trips;
    if (dr > 0) msgs.push(`つまずきが<b>${dr}{回|かい}</b>{減|へ}りました。`);
    msgs.push(`<br>{対策|たいさく}なし：アイテムを<b>${p1.picks}{個|こ}</b>{探|さが}して${p1.left < 10 ? "ギリギリ" : "{避難|ひなん}"} → {対策|たいさく}あり：<b>${p3.picks}{個|こ}</b>${p3.picks === 0 ? "で{迷|まよ}わず{避難|ひなん}！" : ""}`);
  } else {
    msgs.push("{第1部|だいいちぶ}を{遊|あそ}ぶと「{対策|たいさく}まえ」と{比較|ひかく}できます。");
  }
  $("ba-diff").innerHTML = furi(msgs.join(" "));
  const ids = new Set(p3.measures);
  const c = costSummary(MEASURES, ids);
  $("rs-lead").innerHTML = furi(c.count === MEASURES.length
    ? "7つすべての{対策|たいさく}で、{子|こ}ども{目線|めせん}でも{迷|まよ}わず{安全|あんぜん}に{避難|ひなん}できました！"
    : `${c.count}つの{対策|たいさく}で、{安全|あんぜん}な{場所|ばしょ}が{増|ふ}えました。{残|のこ}りの{対策|たいさく}も{試|ため}してみよう。`);
  $("rs-cost").innerHTML = furi(`[[i:yen]] かかった{費用|ひよう}の{目安|めやす}：<b>{合計|ごうけい}${yen(c.total)}{円|えん}</b>（うち0{円|えん}{対策|たいさく} <b>${c.zero}{件|けん}</b>）`);
  renderMeasureList(furi, MEASURES, ids);
  $("result").hidden = false;
  $("result").scrollTop = 0;
}

/* ---------------------------------------------------------
 * パートの開始
 * --------------------------------------------------------- */
function hideOverlays() {
  for (const id of ["intro", "partintro", "gameover", "confirm", "clear0", "clear1", "result", "eew", "quake-msg"]) $(id).hidden = true;
}
function startPart(part, { retry = false } = {}) {
  hideOverlays();
  world.part = part;
  if (part !== 3) world.measures = new Set();
  if (!retry) run = { injuries: 0 };
  resetWorld();
  renderHUD();
  if (isQuake()) {
    showPlayUI(false);
    quakeIntro({ quick: retry });
  } else {
    showStory(part);
  }
}
function showStory(part) {
  state = "partintro";
  showPlayUI(false);
  const extra = [];
  if (part === 3) {
    const c = costSummary(MEASURES, world.measures);
    extra.push(["check", `{今回|こんかい}の{対策|たいさく}：<b>${c.count} / ${MEASURES.length}</b>　${MEASURES.map((m) => `<span class="pi-m ${has(m.id) ? "on" : ""}" title="${plain(m.place)}">${svg(m.icon)}</span>`).join("")}`]);
  }
  renderStory(furi, part, STORY[part], extra);
}
function startPlay() {
  hideOverlays();
  state = "play";
  startTime = performance.now();
  elapsed = 0;
  showPlayUI(true);
  if (isPractice()) {
    showHints();
    hintsShown = true;
    toast("まだ{地震|じしん}は{来|き}ていません。{安心|あんしん}して{練習|れんしゅう}しよう。", false, 3200);
    return;
  }
  if (!isQuake()) {
    $("btn-test").classList.remove("is-ready");
    toast("{地震|じしん}の{前|まえ}の{明|あか}るい{通学路|つうがくろ}です。[[i:wrench]]マークの{場所|ばしょ}を{見回|みまわ}って{対策|たいさく}しよう。", false, 3600);
    return;
  }
  timerOn = true;
  lastTimerText = "";
  updateTimerHUD();
  if (world.part === 1) {
    toast("{急|いそ}げ！ {残|のこ}り45{秒|びょう}。{持|も}てるアイテムは2つまで。", false, 3000);
    if (!hintsShown) { hintsShown = true; showHints(); }
  } else {
    const n = world.measures.size;
    toast(n ? `{対策|たいさく}した${n}か{所|しょ}は{安全|あんぜん}になったかな？ さくら{公園|こうえん}へ{急|いそ}ごう。` : "{対策|たいさく}なしの{通学路|つうがくろ}です。{第1部|だいいちぶ}と{同|おな}じ{危険|きけん}が{残|のこ}っています。", false, 3200);
  }
}

/* れんしゅう */
let practice = { moved: 0, looked: 0 };
const PRACTICE_STEPS = [["move", "{移動|いどう}"], ["hand", "{見回|みまわ}す"], ["map", "{公園|こうえん}へ"], ["park", "{公園|こうえん}に{入|はい}る"]];
const practiceDone = () => [practice.moved > 1.0, practice.looked > 0.6, player.x > 2.8, state === "exit" || state === "clear"];
function practiceStep() {
  const d = practiceDone();
  if (!d[0]) return 0;
  if (!d[1]) return 1;
  if (!d[2]) return 2;
  return 3;
}
let lastPractice = "";
function renderPractice() {
  const d = practiceDone();
  const cur = practiceStep();
  const key = d.join() + cur;
  if (key === lastPractice) return;
  const prev = lastPractice;
  lastPractice = key;
  $("practice-list").innerHTML = PRACTICE_STEPS.map(([ic, t], i) =>
    `<li class="${d[i] ? "is-done" : i === cur ? "is-cur" : ""}"><span class="ps-ic">${svg(d[i] ? "check" : ic)}</span><span class="ps-t">${furi(t)}</span></li>`).join("");
  if (prev && state === "play") {
    const was = prev.split(",").map((v) => v.startsWith("true"));
    if (d[0] && !was[0]) { SND.playChime(); toast("できました！ パッドで{歩|ある}けました。", true, 1800); }
    else if (d[1] && !was[1]) { SND.playChime(); toast("できました！ まわりを{見回|みまわ}せました。", true, 1800); }
  }
}
function defaultGuide() {
  if (isPractice()) {
    return [
      "{練習|れんしゅう} 1／4：{左下|ひだりした}のパッドを{動|うご}かして{歩|ある}いてみよう",
      "{練習|れんしゅう} 2／4：{画面|がめん}をドラッグして、まわりを{見回|みまわ}してみよう",
      "{練習|れんしゅう} 3／4：{右上|みぎうえ}の{地図|ちず}と「さくら{公園|こうえん} EXIT」の{案内|あんない}を{見|み}ながら{進|すす}もう",
      "{練習|れんしゅう} 4／4：{商店街|しょうてんがい}の{先|さき}の、{公園|こうえん}の{入口|いりぐち}を{通|とお}ろう",
    ][practiceStep()];
  }
  if (world.part === 2) {
    return world.measures.size >= MEASURES.length
      ? "7つすべて{対策|たいさく}できました。「じゅんび{完了|かんりょう}！{地震|じしん}テストを{開始|かいし}」を{押|お}そう。"
      : "[[i:wrench]]マークの{場所|ばしょ}へ{歩|ある}いて{対策|たいさく}しよう（{時間|じかん}{制限|せいげん}なし）";
  }
  if (player.x > 12) return "さくら{公園|こうえん}はもうすぐ！";
  if (player.x > 2.6) return "{商店街|しょうてんがい}を{通|とお}って、さくら{公園|こうえん}へ{急|いそ}ごう。";
  if (player.z > -1) return world.part === 1 ? "さくら{公園|こうえん}（EXIT）へ{急|いそ}ごう。{持|も}てるアイテムは2つまで。" : "さくら{公園|こうえん}（EXIT）へ{急|いそ}ごう。";
  return "{道|みち}の{真|ま}ん{中|なか}{寄|よ}りを、{障害物|しょうがいぶつ}をよけて{進|すす}もう。";
}
function tryStartTest() {
  if (state !== "play" || world.part !== 2) return;
  const left = MEASURES.filter((m) => !has(m.id));
  if (!left.length) { goPart3(); return; }
  state = "confirm";
  input.stop();
  $("cf-text").innerHTML = furi(`まだ{対策|たいさく}していない{場所|ばしょ}が<b>${left.length}か{所|しょ}</b>あります（${left.map((m) => m.place).join("・")}）。{対策|たいさく}していない{場所|ばしょ}は、{危険|きけん}や{障害物|しょうがいぶつ}がそのまま{残|のこ}ります。`);
  $("confirm").hidden = false;
}
function goPart3() {
  rec.save({ measures: [...world.measures] });
  startPart(3);
}

/* ---------------------------------------------------------
 * 入力
 * --------------------------------------------------------- */
const input = createInput({
  canvas, pad: $("pad"), knob: $("pad-knob"),
  canMove: () => state === "play" || state === "intro" || state === "action",
  onLook(dx, dy) {
    const sens = (IS_TOUCH ? 0.006 : 0.0045) * (68 / camera.fov);
    player.yaw += dx * sens;
    player.pitch = THREE.MathUtils.clamp(player.pitch + dy * sens, -1.2, 1.2);
    if (Math.abs(dx) + Math.abs(dy) > 2) {
      $("look-hint").classList.add("is-used");
      if (!$("hint-look").hidden) hideHints("hint-look");
      if (isPractice()) { practice.looked += Math.abs(dx) * sens; renderPractice(); }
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

function turnTo(target, dur = 0.8) {
  const y0 = player.yaw;
  const p0 = player.pitch;
  const a = lookAngles(player.x, player.z, player.eye, ...target);
  const dy = angleDelta(y0, a.yaw);
  return tween(dur, (k) => { player.yaw = y0 + dy * k; player.pitch = p0 + (a.pitch - p0) * k; });
}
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
function updateMovement(dt) {
  const m = input.read(dt);
  if (m.turn) player.yaw += m.turn * 1.9 * dt;
  if (m.mag < 0.01) return;
  const speed = (world.part === 2 ? W.SPEED_ADULT : W.SPEED_CHILD) * m.mag * speedFactor();
  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  const dx = (-sy * m.f + cy * m.s) * speed * dt;
  const dz = (-cy * m.f - sy * m.s) * speed * dt;
  const x0 = player.x;
  const z0 = player.z;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.04));
  for (let i = 0; i < steps; i++) {
    const px = player.x;
    const pz = player.z;
    const bx = blockedBy(player.x + dx / steps, player.z);
    if (!bx) player.x += dx / steps;
    const bz = blockedBy(player.x, player.z + dz / steps);
    if (!bz) player.z += dz / steps;
    const hit = (bx && bx.trip != null && bx) || (bz && bz.trip != null && bz);
    if (!hit) continue;
    const o = W.TRIP_OBST[hit.trip];
    // 倒れた物に真正面から乗り越えようとしたときだけ つまずく。かすめた・横をすり抜けるときはセーフ
    if (isQuake() && headOn(o, px, pz, dx, dz)) {
      const cool = R.tripCool[hit.trip] || -1;
      if (elapsed > cool) {
        R.tripCool[hit.trip] = elapsed + 2.5;
        trip(o[4]);
        return;
      }
    } else if (barelyMoved(px, pz, player.x, player.z, dx / steps, dz / steps)) {
      // 角に引っかかって止まった：角をまわりこむ
      const to = slideAround(o, px, pz, dx / steps, dz / steps, blockedBy);
      if (to) [player.x, player.z] = to;
    }
  }
  const moved = Math.hypot(player.x - x0, player.z - z0);
  if (moved > 0.15 * dt && !$("hint-move").hidden) hideHints("hint-move");
  if (isPractice()) { practice.moved += moved; renderPractice(); }
  player.bob += moved * 8;
  stepAcc += moved;
  if (stepAcc > 0.6) { stepAcc = 0; SND.playStep(); }
  // ゴール：公園の入口を通った
  if ((isQuake() || isPractice()) && player.x > W.GOAL_X && state === "play") reachPark();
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
$("btn-eye").addEventListener("click", toggleEye);
$("btn-sound3d").addEventListener("click", (e) => {
  const on = !SND.isSoundEnabled();
  SND.setSoundEnabled(on);
  e.currentTarget.innerHTML = svg(on ? "sound" : "mute");
  e.currentTarget.setAttribute("aria-pressed", on ? "true" : "false");
});
const go = (p) => () => { SND.initAudio(); startPart(p); };
$("btn-part1").addEventListener("click", go(1));
$("btn-part2").addEventListener("click", go(2));
$("btn-part0").addEventListener("click", go(0));
$("btn-0to1").addEventListener("click", go(1));
$("btn-0again").addEventListener("click", go(0));
$("pi-start").addEventListener("click", () => { SND.initAudio(); startPlay(); });
$("btn-retry").addEventListener("click", () => { SND.initAudio(); startPart(world.part, { retry: true }); });
$("btn-to-part2").addEventListener("click", () => startPart(2));
$("btn-test").addEventListener("click", tryStartTest);
$("cf-go").addEventListener("click", () => { $("confirm").hidden = true; goPart3(); });
$("cf-back").addEventListener("click", () => { $("confirm").hidden = true; state = "play"; });
$("btn-again").addEventListener("click", showTitle);

/* ---- 合言葉（講義導入校・体験者向けステージ） ---- */
function setLocked(locked) {
  $("lock-panel").hidden = !locked;
  $("intro-actions").hidden = locked;
  $("intro").dataset.locked = locked ? "1" : "";
}
$("lock-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const inp = $("lock-code");
  const ok = await tryUnlock(STAGE_ID, inp.value);
  if (ok) {
    SND.initAudio();
    SND.playChime();
    setLocked(false);
    $("lock-msg").hidden = true;
    state = "title";
    setTimeout(() => $("btn-part1").focus({ preventScroll: true }), 60);
  } else {
    SND.initAudio();
    SND.playNope();
    $("lock-msg").hidden = false;
    inp.select();
  }
});

function showTitle() {
  hideOverlays();
  world.part = 1;
  world.measures = new Set();
  resetWorld();
  state = "title";
  showPlayUI(false);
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
  minimap.size();
  layoutVars();
}
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", () => setTimeout(resize, 200));

const clock = new THREE.Clock();
let titleSpin = 0;
function loop() {
  const dt = Math.min(0.05, clock.getDelta()) * SPEED * timeScale;
  if (stepTweens(dt)) shadowDirty = Math.max(shadowDirty, 2);
  updateFallers(dt);
  updateWobbles(dt);
  updateTimer(dt);
  updateEaves(dt);
  updateSparks(dt);
  if (state === "title" || state === "lock" || (state === "partintro" && (world.part === 2 || isPractice()))) {
    titleSpin += dt;
    player.yaw = Math.sin(titleSpin * 0.25) * 0.35 + 0.05;
    player.pitch = -0.02;
  }
  if (state === "play") {
    updateMovement(dt);
    if (isQuake() && state === "play") {
      checkHazards();
      if (state === "play") {
        const w = warnings();
        guide(w ? w[0] : defaultGuide(), w ? w[1] : false);
      }
    } else if (state === "play") {
      guide(defaultGuide());
    }
    updateAction();
  } else if (state !== "action") {
    if (!ui.act.hidden && state !== "confirm") ui.act.hidden = true;
  }
  const target = EYE[player.view] - player.crouch;
  player.eye += (target - player.eye) * Math.min(1, dt * 6);
  updateExitDir();
  drawMinimap();
  shaker.apply(camera, player, 0, dt);
  const tt = performance.now() / 1000;
  updateMarkers(tt);
  updateTapRings(tt);
  const covered = !$("clear0").hidden || !$("clear1").hidden || !$("result").hidden;
  setRenderScale(state === "title" || state === "lock" || state === "partintro" ? 0.6 : 1);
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

/* 地震の揺れに合わせた小さな動き（自販機・生垣の枝・アーチ看板） */
let wobT = 0;
function updateWobbles(dt) {
  wobT += dt;
  const sh = shaker.amount;
  if (R.vendPivot && R.wobVend && state !== "dead") {
    const amp = isQuake() && !has("vending") ? 0.012 + sh * 0.05 + (eavesDanger() && timerOn ? 0.01 : 0) : 0;
    R.vendPivot.rotation.x = -Math.abs(Math.sin(wobT * 7.3)) * amp;
  }
  if (R.branches && R.branches.visible) R.branches.rotation.z = Math.sin(wobT * 9) * 0.02 * sh;
  if (R.archSign) R.archSign.rotation.x = Math.sin(wobT * 3.1) * (0.04 + sh * 0.25 + (isQuake() && timerOn && eavesDanger() && !eq.helmet ? 0.12 : 0));
}

/* 45秒カウントダウン・砂ぼこり・余震・心拍 */
let lastTimerText = "";
function updateTimerHUD() {
  const rem = remaining();
  const txt = String(Math.ceil(rem - 1e-6));
  if (txt !== lastTimerText) { lastTimerText = txt; $("hud-time").textContent = txt; }
  const t = $("hud-timer");
  t.classList.toggle("is-warn", rem <= 25 && rem > 10);
  t.classList.toggle("is-danger", rem <= 10);
}
const DUST = new THREE.Color(0xb3a48d);
function updateTimer(dt) {
  if (!timerOn || !(state === "play" || state === "action" || state === "trip")) return;
  elapsed += dt;
  const rem = remaining();
  updateTimerHUD();
  // 残り25秒から砂ぼこりのもやが濃くなる（ハンカチがあれば視界・速さを保てる）
  const k = Math.min(1, Math.max(0, (25 - rem) / 25));
  if (k > 0) {
    const b = R.fogBase;
    const towel = eq.towel ? 0.55 : 1;
    scene.fog.color.lerpColors(b.color, DUST, k * 0.8);
    scene.background.copy(scene.fog.color);
    scene.fog.near = b.near - (b.near - 3) * k * towel;
    scene.fog.far = b.far - (b.far - 16) * k * towel;
    $("smoke").style.opacity = (k * 0.6 * towel).toFixed(3);
    if (!R.towelNoted && rem <= 24) {
      R.towelNoted = true;
      toast(eq.towel
        ? "[[i:towel]]<span>{砂|すな}ぼこりが{濃|こ}くなってきた。ハンカチで{口|くち}と{鼻|はな}を{守|まも}っているので{平気|へいき}！</span>"
        : "[[i:smoke]]<span>{砂|すな}ぼこりが{濃|こ}くなってきた！ {息|いき}がしにくく、{歩|ある}くのが{少|すこ}し{遅|おそ}くなる…</span>", !!eq.towel, 3000);
    }
  }
  if (!aftershockDone && rem <= 20) { aftershockDone = true; aftershock(); }
  if (rem <= 10) {
    heartAcc += dt;
    if (heartAcc >= 0.9) { heartAcc = 0; SND.playHeart(); flash("pulse"); }
  }
  if (rem <= 0) die("timeout");
}
async function aftershock() {
  const g = gen;
  SND.startRumble();
  SND.setRumble(0.5);
  const tel = $("telop");
  tel.innerHTML = furi("ガタガタッ！ {余震|よしん}が{近|ちか}づいている。{急|いそ}いで！");
  tel.hidden = false;
  await tween(1.4, (k) => { shaker.amount = 0.5 * (1 - k * k); }, ease.linear);
  if (g !== gen) return;
  shaker.amount = 0;
  SND.stopRumble();
  await wait(1.2);
  if (g !== gen) return;
  tel.hidden = true;
}
/* 落下エリアの予兆（パラパラ → しずか のくり返し） */
let lastDanger = false;
function updateEaves(dt) {
  if (!R.dust) return;
  const active = timerOn && (state === "play" || state === "action" || state === "trip");
  if (active) eavesT += dt;
  const danger = active && eavesDanger() && !eq.helmet;
  R.dust.material.opacity += ((danger ? 0.95 : 0) - R.dust.material.opacity) * Math.min(1, dt * 10);
  if (R.dust.material.opacity > 0.02) {
    const pos = R.dust.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * (1.4 + (i % 5) * 0.35);
      if (y < 0) y = 3.2;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }
  if (danger && !lastDanger && player.x > 5) SND.playTap(0.14);
  lastDanger = danger;
  if (R.eavesTiles) {
    R.eavesTiles.forEach((o, i) => {
      if (o.parent === scene) return;
      o.rotation.x = danger ? Math.sin(wobT * 34 + i) * 0.08 : o.rotation.x * 0.8;
    });
  }
}
/* 電線の火花 */
function updateSparks(dt) {
  if (!R.sparks || !R.sparkOn) { if (L.spark) L.spark.intensity = 0; return; }
  const pos = R.sparks.geometry.attributes.position;
  const v = R.sparks.userData.v;
  const life = R.sparks.userData.life;
  const burst = Math.random() < 0.08;
  for (let i = 0; i < pos.count; i++) {
    life[i] -= dt;
    if (life[i] <= 0) {
      if (!burst && Math.random() > 0.05) { pos.setXYZ(i, 0, -50, 0); continue; }
      life[i] = 0.25 + Math.random() * 0.3;
      pos.setXYZ(i, Z.wire.x - 0.3, 0.05, Z.wire.z - 0.05);
      v[i].set((Math.random() - 0.5) * 2.2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2.2);
    }
    v[i].y -= 9.8 * dt;
    pos.setXYZ(i, pos.getX(i) + v[i].x * dt, Math.max(0.01, pos.getY(i) + v[i].y * dt), pos.getZ(i) + v[i].z * dt);
  }
  pos.needsUpdate = true;
  if (state !== "dead") L.spark.intensity = burst ? 6 + Math.random() * 8 : L.spark.intensity * 0.85;
  if (burst && Math.random() < 0.3 && dist2(player.x, player.z, Z.wire.x, Z.wire.z) < 9 && (state === "play" || state === "intro")) SND.playZap(0.12);
}

/* ---------------------------------------------------------
 * 起動
 * --------------------------------------------------------- */
// 看板の文字に Noto Sans JP を使うため、フォントの読み込みを少しだけ待つ（最大1.5秒）
try {
  await Promise.race([document.fonts.load('700 40px "Noto Sans JP"'), new Promise((r) => setTimeout(r, 1500))]);
} catch { /* 古いブラウザ */ }
resetWorld();
resize();
await precompile(renderer, scene, camera);
loop();
window.__g3dReady = true;
window.__g3d = {
  get state() { return state; },
  world, player, eq, R, L, scene, renderer, M, camera, tapProxies, TAP_RANGE, held, prep,
  pick(x, y) { const t = pickTarget(x, y); return t ? { ...t, can: !!actionFor(t), dist: targetDistance(t) } : null; },
  screenOf(type, id) { const p = tapProxies.find((q) => q.target.type === type && q.target.id === id); if (!p) return null; const v = p.mesh.getWorldPosition(new THREE.Vector3()).project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, z: v.z, dist: targetDistance(p.target) }; },
  lookAt(x, y, z) { const a = lookAngles(player.x, player.z, player.eye, x, y, z); player.yaw = a.yaw; player.pitch = a.pitch; },
  startPart, startPlay, doAction, tryStartTest, toggleEye, turnAround,
  get elapsed() { return elapsed; }, set elapsed(v) { elapsed = v; },
  get remaining() { return remaining(); }, get attempt() { return attempt; },
  get eavesPhase() { return eavesT % EAVES_CYCLE; }, get timerOn() { return timerOn; },
  get action() { return curAction; }, get injuries() { return run.injuries; },
  mapPixel(x, z) { const d = Math.min(2, window.devicePixelRatio || 1); const p = minimap.ctx.getImageData(Math.round(minimap.mx(x) * d), Math.round(minimap.mz(z) * d), 1, 1).data; return [p[0], p[1], p[2], p[3]]; },
  teleport(x, z) { player.x = x; player.z = z; },
  walkable, blockedBy, loadRec: rec.load, markers, hazardActive,
};
$("loading").classList.add("is-done");
setTimeout(() => ($("loading").hidden = true), 500);

const gate = await gateOnLoad(STAGE_ID, params);
const startParam = parseInt(params.get("part"), 10);
if (gate === "locked") {
  showTitle();
  setLocked(true);
  state = "lock";
  setTimeout(() => $("lock-code").focus({ preventScroll: true }), 200);
} else {
  setLocked(false);
  if (gate === "code") toast("{合言葉|あいことば}を{確認|かくにん}しました。{通学路|つうがくろ}{編|へん}を{遊|あそ}べます。", true, 3000);
  if ([0, 1, 2, 3].includes(startParam)) {
    if (startParam === 3) world.measures = new Set(rec.load().measures || []);
    startPart(startParam);
  } else {
    showTitle();
  }
}
void LQ;
