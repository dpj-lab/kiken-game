/* =========================================================
 * 3D防災・安全学習教材「地震からにげろ！保育室編」（stage-id: hoikushitsu）
 *  第1部：子ども編（100cm／保育中の地震直後・45秒で 園庭へ）
 *  第2部：おとな編（170cm／地震の前の保育室を点検し、7つの指摘リスクを是正）
 *  第3部：検証ラン（100cm／是正の成果をビフォー・アフターで比較）
 *  共通エンジン（3d/core/）＋ ステージ定義（world.js / data.js / textures.js）
 * ========================================================= */
import {
  THREE, $, params, SPEED, LQ, IS_TOUCH, LOW_POWER, EYE, createRenderer, renderScaler, precompile,
  ease, tweens, tween, wait, anim, stepTweens, anyMovingTween, fallers, setFallScene, drop, updateFallers,
  shapes, disposeTree, lookAngles, angleDelta, createShaker, ringCanvasTexture, headOn, slideAround, barelyMoved, onTop,
} from "../core/engine.js?v=20261222";
import { createInput } from "../core/input.js?v=20261222";
import { createUI, makeFuri, plain, yen, arrowFor, createMinimap } from "../core/ui.js?v=20261222";
import { recStore, costSummary, renderStory, renderGameOver, fmtSec as fmtSecRaw } from "../core/flow.js?v=20261222";
import { gateOnLoad, tryUnlock } from "../core/lock.js?v=20261222";
import * as SND from "../audio3d.js?v=20261222";
import { svg, injectSprite, iconTokens, drawIcon } from "../icons.js?v=20261222";
import * as TX from "../textures.js?v=20261222";
import { ITEMS, DUMMY, TIME_LIMIT, TIMEOUT, HAZARDS, TRIPS, MEASURES, STORY } from "./data.js?v=20261222";
import * as W from "./world.js?v=20261222";

const STAGE_ID = "hoikushitsu";
injectSprite();
const furi = makeFuri(iconTokens);
const fmtSec = (s) => fmtSecRaw(furi, s);
const { PR, Z, WAGON } = W;
const ZERO_TOTAL = MEASURES.filter((m) => m.cost === 0).length;

/* ---------------------------------------------------------
 * 描画の準備
 * --------------------------------------------------------- */
const canvas = $("c3d");
const renderer = createRenderer(canvas);
const setRenderScale = renderScaler(renderer);
let shadowDirty = 4;
const scene = new THREE.Scene();
const FOG_DAY = 0xd8dde0;
scene.fog = new THREE.Fog(FOG_DAY, 30, 110);
scene.background = new THREE.Color(FOG_DAY);
const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 160);
camera.rotation.order = "YXZ";
scene.add(camera);
setFallScene(scene, () => SND.playTap(0.12 + Math.random() * 0.15));
const S = shapes(scene);
const M = W.makeMaterials();

// 環境マップ（明るい室内のやわらかな映り込み）。映り込みが見える素材だけに適用
const ENV_MATS = [];
(function makeEnvironment() {
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 6, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.92, 0.86).multiplyScalar(1.2), side: THREE.BackSide }));
  room.position.y = 2.5;
  es.add(room);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.9, 1).multiplyScalar(2.2), side: THREE.DoubleSide }));
  win.position.set(9.8, 2, 0);
  win.rotation.y = Math.PI / 2;
  es.add(win);
  const gnd = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ color: 0x8a7459 }));
  gnd.rotation.x = -Math.PI / 2;
  gnd.position.y = -0.4;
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
let warnDone = false;
let heartAcc = 0;
let boxT = 0;
let wagonT = 0;
let fireLevel = 0;
let hintsShown = false;
const eq = { hood: false, uwabaki: false, towel: false };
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
 *  タオル＝スタートの後ろの棚（ふりかえると見える）、うわばき＝西のくつ箱の前、
 *  防災ずきん＝午睡コーナーの入口のいす、誘惑ダミー＝工作の机
 * --------------------------------------------------------- */
const ITEM_POS = W.ITEM_POS;
function canvasTex(draw, size = 64) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  draw(cv.getContext("2d"), size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function buildItems() {
  const { B, cyl } = S;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o });
  // 防災ずきん（キルティングの頭巾：ドーム＋肩までのたれ）
  const hood = new THREE.Group();
  const quilt = std({
    map: canvasTex((c, n) => {
      c.fillStyle = "#d8443a";
      c.fillRect(0, 0, n, n);
      c.strokeStyle = "rgba(255,255,255,0.35)";
      c.lineWidth = 2;
      for (let i = -n; i < n * 2; i += 12) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + n, n); c.stroke(); c.beginPath(); c.moveTo(i + n, 0); c.lineTo(i, n); c.stroke(); }
    }),
    roughness: 0.95,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), quilt);
  dome.castShadow = true;
  hood.add(dome);
  const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.17, 0.12, 18, 1, true, Math.PI * 0.2, Math.PI * 1.6), quilt);
  flap.material.side = THREE.DoubleSide;
  flap.position.y = -0.06;
  hood.add(flap);
  B(0.2, 0.012, 0.02, std({ color: 0xf4f0e6 }), 0, -0.12, 0.12, hood, { cast: false });
  hood.position.set(ITEM_POS.hood[0], ITEM_POS.hood[2] + 0.12, ITEM_POS.hood[1]);
  hood.rotation.y = 1.2;
  scene.add(hood);
  R.hood = hood;
  // うわばき（白い上ばき・つま先がゴム色）
  const uw = new THREE.Group();
  const white = std({ color: 0xf6f4ee, roughness: 0.8 });
  const toe = std({ color: 0x3f7cc4, roughness: 0.6 });
  for (const dx of [-0.055, 0.055]) {
    const s = new THREE.Group();
    s.position.x = dx;
    B(0.075, 0.02, 0.19, std({ color: 0xc9c3b6 }), 0, 0, 0, s, { cast: false });
    B(0.07, 0.045, 0.12, white, 0, 0.02, -0.03, s);
    const t = new THREE.Mesh(new THREE.SphereGeometry(0.037, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), toe);
    t.position.set(0, 0.02, 0.055);
    t.scale.set(1, 0.9, 1.2);
    s.add(t);
    uw.add(s);
  }
  uw.position.set(ITEM_POS.uwabaki[0], 0.005, ITEM_POS.uwabaki[1]);
  uw.rotation.y = -0.4;
  scene.add(uw);
  R.uwabaki = uw;
  // ハンカチ（たたんだ布・チェック柄）
  const tw = new THREE.Group();
  const ttex = canvasTex((c, n) => {
    c.fillStyle = "#cfe3f2";
    c.fillRect(0, 0, n, n);
    c.fillStyle = "rgba(60,120,180,0.45)";
    for (let i = 0; i < n; i += 16) { c.fillRect(i, 0, 6, n); c.fillRect(0, i, n, 6); }
  });
  B(0.22, 0.03, 0.22, std({ map: ttex, roughness: 0.95 }), 0, 0, 0, tw);
  tw.position.set(ITEM_POS.towel[0], ITEM_POS.towel[2], ITEM_POS.towel[1]);
  tw.rotation.y = 0.4;
  scene.add(tw);
  R.towel = tw;
  // 誘惑ダミー：つくったばかりの工作（牛乳パックのロボット）
  const cr = new THREE.Group();
  const paper = (col) => std({ color: col, roughness: 0.85 });
  B(0.14, 0.16, 0.1, paper(0xf2c94c), 0, 0, 0, cr);
  B(0.1, 0.09, 0.09, paper(0x6fb3e0), 0, 0.16, 0, cr);
  for (const dx of [-0.025, 0.025]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), std({ color: 0x222222 }));
    e.position.set(dx, 0.215, 0.046);
    cr.add(e);
  }
  cyl(0.004, 0.004, 0.06, std({ color: 0xd8443a }), 0, 0.25, 0, cr, 6, { cast: false });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), std({ color: 0xd8443a, emissive: 0x401010 }));
  ball.position.y = 0.315;
  cr.add(ball);
  for (const dx of [-0.085, 0.085]) B(0.03, 0.1, 0.03, paper(0xe88aa6), dx, 0.04, 0, cr);
  cr.position.set(ITEM_POS.dummy[0], ITEM_POS.dummy[2], ITEM_POS.dummy[1]);
  cr.rotation.y = 0.9;
  scene.add(cr);
  R.dummy = cr;
  for (const id of ["hood", "uwabaki", "towel", "dummy"]) R[id].userData.home = R[id].position.clone();
}

/* ---------------------------------------------------------
 * マーカー（アイテム・点検ポイント）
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
        sp.material.map = getTex("clip", () => TX.iconMarkerTexture("clipboard", "rgba(228, 111, 46, 0.95)"));
        sp.scale.setScalar(Math.min(cap, m.size + Math.sin(t * 4) * 0.03));
      } else {
        // 是正済み：✓ を約2秒見せてから消す（その場所に ✓ が浮いたまま残らないように。進み具合はミニマップと上の表示で分かる）
        // 数え始めは、是正の動きが終わってから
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
const CLEAR_AT = [9.6, -11.4];
function buildTapTargets() {
  tapProxies.length = 0;
  tapRings.length = 0;
  const sphere = (r) => new THREE.SphereGeometry(r, 12, 8);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  if (isQuake()) {
    for (const id of Object.keys(ITEMS)) addProxy({ type: "item", id }, sphere(0.32), R[id], [0, 0.06, 0], null, 0.5);
    addProxy({ type: "dummy", id: "dummy" }, sphere(0.3), R.dummy, [0, 0.12, 0], null, 0.45);
    addProxy({ type: "clear" }, box(2.0, 1.4, 2.6), null, [11.5, 0.7, -11.5], [10.8, 0.8, -11.4], 0.8);
  }
  if (world.part === 2) {
    const M2 = {
      curtain: [box(0.5, 2.2, 3.8), [4.7, 1.1, 3.2]],
      exit: [box(2.0, 1.4, 2.6), [11.5, 0.7, -11.5]],
      shelf: [box(0.7, 1.7, 5.0), [-4.7, 0.85, -3.0]],
      high: [box(2.1, 0.9, 0.7), [0, 0.45, -2.5]],
      window: [box(0.4, 2.1, 6.8), [4.85, 1.05, -4.0]],
      nap: [box(0.5, 1.3, 2.0), [-1.72, 0.65, -7.1]],
      toys: [box(3.6, 0.4, 1.0), [-1.5, 0.2, 0.95]],
    };
    for (const m of MEASURES) addProxy({ type: "measure", id: m.id }, M2[m.id][0], null, M2[m.id][1], W.MPOINT[m.id].marker, 0.7);
    // 2つの物が1つの是正になっている所（ロッカーの上の箱・ワゴン・ブラインドのヒモ）
    addProxy({ type: "measure", id: "high" }, box(3.0, 0.6, 0.6), null, [5.1, 2.1, -12.6], null, 0.7, false);
    addProxy({ type: "measure", id: "window" }, box(0.8, 1.0, 0.6), null, [1.0, 0.5, -4.5], null, 0.7, false);
    addProxy({ type: "measure", id: "nap" }, box(0.4, 1.3, 0.3), null, [-0.85, 1.35, -9.85], null, 0.7, false);
  }
}
function actionFor(t) {
  if (!t) return null;
  if (t.type === "item") return R[t.id] && R[t.id].visible && !eq[t.id] ? { type: "item", id: t.id } : null;
  if (t.type === "dummy") return R.dummy && R.dummy.visible && !attempt.dummy ? { type: "dummy", id: "dummy" } : null;
  if (t.type === "clear") return hazardActive("exit") ? { type: "clear" } : null;
  if (t.type === "measure") return world.part === 2 && !has(t.id) ? { type: "measure", id: t.id } : null;
  return null;
}
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
function targetDistance(t) {
  if (t.type === "measure") return Math.min(...W.MPOINT[t.id].at.map(([x, z]) => dist2(player.x, player.z, x, z)));
  if (t.type === "clear") return dist2(player.x, player.z, CLEAR_AT[0], CLEAR_AT[1]);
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
  if (wall && wall.distance < h.distance - 0.3) return null; // 壁・棚の向こうは反応しない
  return h.object.userData.tapTarget;
}
function handleTap(cx, cy) {
  if (state !== "play") return;
  const t = pickTarget(cx, cy);
  if (!t) return;
  const a = actionFor(t);
  if (!a) {
    if (t.type === "measure" && has(t.id)) toast("ここはもう{是正|ぜせい}{済|ず}みです。", true, 1600);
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
const wagonMoving = () => isQuake() && !has("window");
function obstacles() {
  const list = W.FURN.slice();
  if (!has("shelf") || !isQuake()) {
    if (R.brokenChair && R.brokenChair.visible) list.push(W.BROKEN_CHAIR);
  }
  if (!wagonMoving()) list.push(W.WAGON_PARK);
  if (!has("nap") || !isQuake()) {
    if (R.futons && R.futons.visible) W.TRIP_OBST.forEach((o, i) => list.push(isQuake() ? [...o.slice(0, 4), "trip", i] : o.slice(0, 4)));
  }
  if (R.exitBoxes && R.exitBoxes.visible) {
    if (!isQuake()) list.push(...W.EXIT_CALM);
    else if (R.exitCleared) list.push(...W.EXIT_SIDE);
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
  SND.stopRumble();
  for (const o of [...scene.children]) {
    if (o === camera) continue;
    scene.remove(o);
    disposeTree(o, SHARED_MATS, (t) => t === ringTex || Object.values(markerTex).includes(t));
  }
  for (const k of Object.keys(R)) delete R[k];
  for (const k of Object.keys(L)) delete L[k];

  const quake = isQuake();
  const fogC = new THREE.Color(FOG_DAY);
  scene.fog.color.copy(fogC);
  scene.background.copy(fogC);
  scene.fog.near = 30;
  scene.fog.far = 110;
  R.fogBase = { color: fogC.clone(), near: 30, far: 110 };

  W.buildWorld({ scene, M, S, R, part: world.part, has });
  buildItems();
  W.buildLights(scene, L, quake ? "quake" : "calm", LOW_POWER);
  setLamps(1);
  for (const m of ENV_MATS) m.envMapIntensity = m.userData.envBase;
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 0.09) o.castShadow = false;
  });

  elapsed = 0;
  timerOn = false;
  aftershockDone = false;
  warnDone = false;
  heartAcc = 0;
  boxT = 0;
  wagonT = 0;
  fireLevel = 0;
  attempt = { picks: 0, dummy: false, trips: 0, lost: 0 };
  held.length = 0;
  Object.assign(eq, { hood: false, uwabaki: false, towel: false });
  R.exitCleared = false;
  R.hoodHit = false;
  R.tripCool = {};
  R.stepOn = {};
  R.smokeNoted = false;
  R.wagonX = WAGON.park[0];
  R.wagonV = 0;
  $("smoke").style.opacity = 0;
  $("pulse").classList.remove("is-on");
  $("hud-timer").classList.remove("is-danger", "is-warn");
  $("telop").hidden = true;
  hideHints();

  // 落下の予兆（廊下のロッカーの上からパラパラ落ちるほこり）
  if (quake && hazardOn("box")) {
    const n = 60;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = 3.7 + Math.random() * 2.8;
      pos[i * 3 + 1] = Math.random() * 2.4;
      pos[i * 3 + 2] = -12.7 + Math.random() * 2.3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    R.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xd9cfbd, size: 0.045, transparent: true, opacity: 0, depthWrite: false }));
    scene.add(R.dust);
  }
  if (wagonMoving()) {
    R.wagonX = WAGON.x1;
    R.wagon.position.x = WAGON.x1;
  }
  if (quake) {
    for (const id of [...Object.keys(ITEMS), "dummy"]) {
      const icon = id === "dummy" ? DUMMY.icon : ITEMS[id].icon;
      addMarker(getTex("item-" + id, () => TX.iconMarkerTexture(icon, "rgba(228, 111, 46, 0.95)")), null, { follow: R[id], kind: "item", id, dy: 0.42, size: 0.26 });
    }
  } else {
    for (const id of ["hood", "uwabaki", "towel", "dummy"]) R[id].visible = false;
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
 * 是正（第2部）の見た目の変化。第3部は world.js が是正後の状態で組み立てる
 * --------------------------------------------------------- */
const pop = (o, animate, dur = 0.5) => {
  o.visible = true;
  if (!animate) return Promise.resolve();
  const s0 = o.scale.clone();
  o.scale.setScalar(0.001);
  return tween(dur, (k) => o.scale.set(Math.max(0.001, s0.x * k), Math.max(0.001, s0.y * k), Math.max(0.001, s0.z * k)), ease.out);
};
const vanish = async (o, animate, dur = 0.45) => {
  if (!o) return;
  if (animate) await tween(dur, (k) => o.scale.setScalar(Math.max(0.001, 1 - k)), ease.in);
  o.visible = false;
};
const MEASURE_FX = {
  // 1) 防炎カーテン・防炎マットへ交換（防炎ラベルが付く）
  async curtain(animate) {
    if (animate) SND.playClick();
    await anim(animate, 0.5, (k) => { for (const c of R.curtains) c.scale.y = Math.max(0.02, 1 - k); });
    for (const c of R.curtains) c.material = M.curtainFR;
    R.rug.material = M.frMat;
    await anim(animate, 0.6, (k) => { for (const c of R.curtains) c.scale.y = Math.max(0.02, k); }, ease.out);
    if (animate) SND.playClick();
    await pop(R.frLabels, animate);
  },
  // 2) 非常口・消火器の前の荷物を撤去し、「物を置かない」床表示
  async exit(animate) {
    const items = [...R.boxList, R.stroller];
    for (const o of items) {
      if (animate) SND.playTap(0.25);
      const p0 = o.position.clone();
      await anim(animate, 0.22, (k) => { o.position.set(p0.x + 3 * k, p0.y + Math.sin(k * Math.PI) * 0.3, p0.z); o.scale.setScalar(Math.max(0.001, 1 - k)); });
      o.visible = false;
    }
    R.exitBoxes.visible = false;
    await pop(R.keepClear, animate);
  },
  // 3) 絵本棚・ロッカーを天井への突っ張り棒（工具不要）で固定、角の割れたいすを撤去
  async shelf(animate) {
    if (animate) SND.playClick();
    await vanish(R.brokenChair, animate);
    R.antiTip.visible = true;
    if (!animate) return;
    for (const { p, up } of R.antiTipPoles) { p.scale.setScalar(0.001); up.position.y = -0.16; }
    // 1本ずつ立てて、つまみを回しながら天井まで伸ばす
    for (const { p, up, knob } of R.antiTipPoles) {
      SND.playTap(0.25);
      await tween(0.25, (k) => p.scale.setScalar(Math.max(0.001, k)), ease.out);
      await tween(0.45, (k) => { up.position.y = -0.16 * (1 - k); knob.rotation.y = k * Math.PI * 3; }, ease.out);
      SND.playClick();
    }
  },
  // 4) 重いケースを下段へ、消毒液・ハサミを鍵付きの高所の棚へ
  async high(animate) {
    const b = R.bottles;
    const p0 = b.position.clone();
    if (animate) SND.playTap(0.25);
    await anim(animate, 0.7, (k) => { b.position.set(p0.x + (-4.8 - p0.x) * k, p0.y + (1.8 - p0.y) * k + Math.sin(k * Math.PI) * 0.4, p0.z + (-3.2 - p0.z) * k); b.scale.setScalar(Math.max(0.001, 1 - 0.7 * k)); });
    b.visible = false;
    await pop(R.cabinetItems, animate, 0.3);
    if (animate) SND.playClick();
    for (const c of R.cases) {
      const y0 = c.position.y;
      if (animate) SND.playTap(0.2);
      await anim(animate, 0.3, (k) => { c.position.y = y0 + (0.04 - y0) * k; }, ease.inOut);
    }
  },
  // 5) 窓に飛散防止フィルム＋ワゴンのキャスターをロック
  async window(animate) {
    if (animate) SND.playClick();
    for (const p of R.panes) {
      await anim(animate, 0.18, (k) => { p.material = k > 0.5 ? M.glassFilm : M.glass; });
      p.material = M.glassFilm;
    }
    await pop(R.film, animate);
    await pop(R.stoppers, animate, 0.3);
    if (animate) SND.playClick();
  },
  // 6) ブラインドのヒモを高所クリップで巻き上げ、布団をたたみ、衝立を低くする
  async nap(animate) {
    if (animate) SND.playClick();
    R.cordLong.visible = false;
    await pop(R.cordShort, animate, 0.3);
    await vanish(R.futons, animate, 0.5);
    await pop(R.futonStack, animate, 0.4);
    await anim(animate, 0.5, (k) => { R.partitionBody.scale.y = 1 - 0.5 * k; });
  },
  // 7) 小さな玩具を点検・回収し、避難動線に緑の矢印
  async toys(animate) {
    for (const g of R.toyGroups) await vanish(g, animate, 0.4);
    if (animate) SND.playTap(0.3);
    await pop(R.toyBoxItems, animate, 0.3);
    await pop(R.toyArrows, animate, 0.4);
  },
};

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
    li.title = "工作（役に立たない）";
    li.innerHTML = `<span class="eq-icon">${svg(DUMMY.icon)}</span><span class="eq-name">${furi("{役|やく}に{立|た}たない")}</span>`;
    ul.appendChild(li);
  }
  $("hud-hurt").textContent = run.injuries;
  $("hud-trips").textContent = attempt.trips;
  const c = costSummary(MEASURES, world.measures);
  $("prep-left").textContent = MEASURES.length - c.count;
  $("prep-cost").textContent = yen(c.total);
  $("prep-zero").textContent = c.zero;
  $("hud-prep").classList.toggle("is-clear", c.count === MEASURES.length);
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
    ? "[[i:child]]<span>{子|こ}どもの{目|め}の{高|たか}さ（100cm）です。{絵本棚|えほんだな}やロッカーは{見上|みあ}げるほど{高|たか}く、{衝立|ついたて}の{向|む}こうは{見|み}えません。</span>"
    : "[[i:adult]]<span>おとなの{目|め}の{高|たか}さ（170cm）です。{床|ゆか}の{小物|こもの}やヒモの{高|たか}さは、{見落|みお}としやすくなります。</span>", false, 3600);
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
      drawIcon(ctx, done ? "check" : "clipboard", mx(px), mz(pz), Math.max(6, map.s * 1.2), "#fff", 3);
    }
  });
}

function updateExitDir() {
  const show = (isQuake() || isPractice()) && (state === "play" || state === "action" || state === "trip");
  if (!show) { exitDir(false); return; }
  const inRoom = player.z > -10.1;
  const tx = inRoom ? 0.5 : 13.6;
  const tz = inRoom ? -10.1 : -11.5;
  const dx = tx - player.x;
  const dz = tz - player.z;
  const dist = Math.max(0, Math.round(Math.hypot(dx, dz) + (inRoom ? 13.3 : 0)));
  const arrow = arrowFor(angleDelta(player.yaw, Math.atan2(-dx, -dz)));
  exitDir(true, arrow, `${furi("{園庭|えんてい}")} <b>EXIT</b>`, dist);
}

/* ---------------------------------------------------------
 * 地震の演出（第1部・第3部）
 * --------------------------------------------------------- */
function setLamps(level) {
  M.lampOn.emissiveIntensity = 1.4 * level;
  M.lampOn.color.setScalar(0.45 + 0.55 * level);
  M.ceiling.emissiveIntensity = 0.25 + 0.75 * level;
  if (L.ceil) for (const p of L.ceil) p.intensity = p.userData.base * level;
}
async function quakeIntro({ quick = false } = {}) {
  const g = gen;
  state = "intro";
  showPlayUI(true);
  ui.act.hidden = true;
  guide(null);
  timeScale = quick ? 5 : 1;
  // 地震前の姿に戻し、揺れの中で崩れていく
  const exitItems = R.exitBoxes.visible ? [...R.boxList, R.stroller] : [];
  for (const o of exitItems) {
    const c = o.userData.calm;
    o.position.copy(c.p);
    o.rotation.set(0, 0, 0);
  }
  if (R.spill) R.spill.visible = false;
  if (R.shards) R.shards.visible = false;
  if (!quick) {
    $("eew").hidden = false;
    SND.playAlarm(5);
    await wait(2.4);
  }
  SND.startRumble();
  $("quake-msg").hidden = false;
  await tween(1.4, (k) => { shaker.amount = 0.25 + k * 0.95; SND.setRumble(0.3 + k * 0.7); }, ease.linear);
  $("eew").hidden = true;
  // 照明がチカチカ → 停電
  let flicker = true;
  (async () => {
    while (flicker && g === gen) {
      setLamps(Math.random() < 0.5 ? 1 : 0.1);
      await wait(0.06 + Math.random() * 0.15);
    }
  })();
  // 消毒液・ハサミが床へ／窓ガラスが割れる／非常口の前の荷物が崩れる
  wait(0.6).then(() => {
    if (g !== gen || !R.spill) return;
    R.spill.visible = true;
    SND.playShatter(0.25);
  });
  wait(1.2).then(() => {
    if (g !== gen || !R.shards) return;
    R.shards.visible = true;
    SND.playShatter(0.6);
  });
  for (const o of exitItems) {
    const c = o.userData.calm;
    const k2 = o.userData.collapsed;
    wait(0.3 + Math.random() * 0.9).then(() => tween(0.6, (k) => {
      o.position.lerpVectors(c.p, k2.p, k);
      o.rotation.set(0, k2.r * k, (o === R.stroller ? -0.35 : k2.tilt) * k);
    }, ease.in).then(() => g === gen && SND.playThud(0.2)));
  }
  // コンセントから火花 → カーテンに燃え移る
  if (R.fire) {
    wait(1.6).then(async () => {
      if (g !== gen) return;
      SND.playZap(0.4);
      await tween(2.4, (k) => { fireLevel = 0.15 + 0.6 * k; }, ease.in);
    });
  }
  await wait(1.0);
  SND.playClick();
  await wait(2.2);
  await tween(2.4, (k) => { shaker.amount = 1.2 * (1 - k); SND.setRumble(1 - k); }, ease.out);
  shaker.amount = 0;
  SND.stopRumble();
  flicker = false;
  await wait(0.2);
  setLamps(0);
  $("quake-msg").hidden = true;
  // 園内放送
  const tel = $("telop");
  tel.innerHTML = furi("[[i:sound]]<span>{放送|ほうそう}：まもなく{大|おお}きな{余震|よしん}が{来|き}ます。{園庭|えんてい}へ{避難|ひなん}してください！</span>");
  tel.hidden = false;
  SND.playChime();
  await wait(quick ? 0.4 : 1.6);
  if (g !== gen) return;
  timeScale = 1;
  if (quick) startPlay();
  else showStory(world.part);
  wait(2.4).then(() => { if (g === gen && !aftershockDone) tel.hidden = true; });
}

/* ---------------------------------------------------------
 * 危険の判定
 * --------------------------------------------------------- */
const inRect = (r, x, z) => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2;
/** 是正していなければ危険が起きる（装備・行動は別） */
function hazardOn(id) {
  if (!isQuake()) return false;
  switch (id) {
    case "fire": return !has("curtain");
    case "shelf": return !has("shelf");
    case "spill": return !has("high");
    case "box": return !has("high");
    case "glass": return !has("window");
    case "wagon": return !has("window");
    case "exit": return !has("exit");
    default: return false;
  }
}
function hazardActive(id) {
  if (!hazardOn(id)) return false;
  if (id === "glass") return !eq.uwabaki;
  if (id === "box") return !eq.hood;
  if (id === "exit") return !R.exitCleared;
  return true;
}
const BOX_CYCLE = 3.6;
const BOX_DANGER = 1.4;
const boxDanger = () => boxT % BOX_CYCLE < BOX_DANGER;
const wagonHit = (x, z) => Math.abs(x - R.wagonX) < WAGON.hw + PR && Math.abs(z - WAGON.z) < WAGON.hd + PR;
/** 床の危険は、真上を通ろうとしたときだけ（横を通った・足が少しかかっただけならセーフ） */
const glassRect = [Z.glass.x1, Z.glass.x2, Z.glass.z1, Z.glass.z2];
const onGlass = (x, z) => onTop(glassRect, x, z, W.GLASS_INSET);
const onPile = (x, z) => W.EXIT_PILE.some((b) => W.onBox(b, x, z, W.PILE_MARGIN));
function inHazard(id, x, z) {
  if (id === "spill") return W.onSpill(x, z);
  if (id === "glass") return onGlass(x, z);
  if (id === "exit") return onPile(x, z);
  return inRect(Z[id], x, z);
}
function checkHazards() {
  const { x, z } = player;
  for (const id of ["fire", "shelf", "spill", "glass", "wagon", "box", "exit"]) {
    if (!hazardActive(id)) continue;
    if (id === "wagon") { if (wagonHit(x, z)) { die(id); return; } continue; }
    if (!inHazard(id, x, z)) continue;
    if (id === "box" && !boxDanger()) continue; // 揺れが止んだすきなら通れる
    die(id);
    return;
  }
  // 防災ずきんで頭を守って通る（ケースが落ちてくる）
  if (hazardOn("box") && eq.hood && !R.hoodHit && inRect(Z.box, x, z)) {
    R.hoodHit = true;
    hoodGuard();
  }
  // うわばきでガラスの上を通る
  if (hazardOn("glass") && eq.uwabaki && !R.glassNoted && onGlass(x, z)) {
    R.glassNoted = true;
    SND.playCrunch();
    toast("[[i:shoe]]<span>ジャリッ… うわばきをはいているので、ガラスの{上|うえ}も{歩|ある}けた！</span>", true, 2600);
  }
  $("head-guard").hidden = !(eq.hood && hazardOn("box") && x > Z.box.x1 - 1.2 && x < Z.box.x2 + 0.8 && z < -9.9);
  // 床の小物（踏むと転ぶ）
  if (!has("toys")) {
    W.STEP_TRAPS.forEach((t, i) => {
      const on = onTop(t, x, z, W.STEP_INSET); // 真上を通ったときだけ（ふちを踏んだだけではセーフ）
      if (on && !R.stepOn[i]) { R.stepOn[i] = true; trip(t[4]); }
      else if (!on && R.stepOn[i] && state === "play") R.stepOn[i] = false;
    });
  }
}
function nearRect(r, x, z, d) {
  const dx = Math.max(r[0] - x, 0, x - r[1]);
  const dz = Math.max(r[2] - z, 0, z - r[3]);
  return Math.hypot(dx, dz) < d;
}
const nearZ = (id, x, z, d) => nearRect([Z[id].x1, Z[id].x2, Z[id].z1, Z[id].z2], x, z, d);
function warnings() {
  const { x, z } = player;
  if (hazardActive("exit") && z < -10 && x > 7.6) return [HAZARDS.exit.warn, true];
  if (hazardActive("box") && z < -10 && x > Z.box.x1 - 1.8 && x < Z.box.x2) return boxDanger() ? [HAZARDS.box.warn, true] : [HAZARDS.box.go, false];
  if (hazardActive("wagon") && z < -3.2 && z > -5.9 && x > -2.8 && x < 1.7) {
    const away = Math.abs(R.wagonX - x) > 1.0 && Math.sign(R.wagonX - x) === Math.sign(R.wagonV || 1);
    return away ? [HAZARDS.wagon.go, false] : [HAZARDS.wagon.warn, true];
  }
  if (hazardActive("fire") && nearZ("fire", x, z, 1.4)) return [HAZARDS.fire.warn, true];
  if (hazardActive("glass") && nearZ("glass", x, z, 1.0)) return [HAZARDS.glass.warn, true];
  if (hazardActive("spill") && nearZ("spill", x, z, 0.9)) return [HAZARDS.spill.warn, true];
  if (hazardActive("shelf") && nearZ("shelf", x, z, 1.0)) return [HAZARDS.shelf.warn, true];
  if (isQuake() && !has("nap")) for (const o of W.TRIP_OBST) if (nearRect(o, x, z, 1.0)) return [TRIPS[o[4]].warn, true];
  if (isQuake() && !has("toys")) for (const t of W.STEP_TRAPS) if (nearRect(t, x, z, 0.9)) return [TRIPS[t[4]].warn, true];
  return null;
}
function speedFactor() {
  if (!isQuake()) return 1;
  return remaining() <= 25 && !eq.towel && hazardOn("fire") ? 0.85 : 1; // けむりで少し遅くなる（ハンカチで防げる）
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

async function hoodGuard() {
  const g = gen;
  const c = R.fallCase;
  c.visible = true;
  c.position.set(player.x + 0.15, 2.3, player.z - 0.3);
  drop(c, { vel: new THREE.Vector3(0.3, 0, 0.3), ang: new THREE.Vector3(2, 1, 3), floorY: 0, restY: 0.0, restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.8, 0)) });
  await wait(0.45);
  if (g !== gen) return;
  SND.playThud(0.4);
  toast("[[i:hood]]<span>ゴツン！ {箱|はこ}が{落|お}ちてきたが、{防災|ぼうさい}ずきんで{頭|あたま}を{守|まも}れました。</span>", true, 3000);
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
  async fire() {
    SND.playZap(0.3);
    turnTo([3.9, 1.0, 3.2], 0.25);
    await tween(0.5, (k) => { fireLevel = Math.min(1.4, fireLevel + 0.03); L.fire.intensity = 30 * k; player.crouch = 0.35 * k; player.roll = -0.2 * k; }, ease.out);
  },
  async shelf() {
    const p = player.z > -2.7 ? R.shelfPivot : R.lockerPivot;
    turnTo([-4.6, 1.4, p.position.z], 0.3);
    SND.playThud(0.4);
    await tween(0.65, (k) => { p.rotation.z = -1.25 * k; }, ease.in);
    SND.playThud(0.9);
    shaker.amount = 0.6;
    tween(0.4, (k) => { player.crouch = 0.55 * k; player.roll = 0.3 * k; });
  },
  async spill() {
    SND.playShatter(0.2);
    await tween(0.45, (k) => { player.pitch += 0.04; player.crouch = 0.55 * k; player.roll = 0.35 * k; }, ease.in);
    SND.playThud(0.7);
  },
  async glass() {
    SND.playShatter(0.5);
    SND.playCrunch();
    await tween(0.4, (k) => { player.pitch -= 0.03; player.crouch = 0.4 * k; player.roll = -0.2 * k; }, ease.out);
  },
  async wagon() {
    const w = R.wagon;
    const x0 = w.position.x;
    const dir = Math.sign(player.x - x0) || 1;
    turnTo([x0, 0.6, WAGON.z], 0.2);
    await tween(0.3, (k) => { w.position.x = x0 + (player.x - dir * 0.3 - x0) * k; }, ease.in);
    SND.playThud(0.9);
    shaker.amount = 0.5;
    tween(0.4, (k) => { player.crouch = 0.5 * k; player.roll = 0.35 * dir * k; });
  },
  async box() {
    const c = R.fallCase;
    c.visible = true;
    const p0 = new THREE.Vector3(player.x, 2.3, player.z - 0.4);
    const tgt = new THREE.Vector3(player.x, player.eye + 0.1, player.z);
    turnTo([player.x, 2.4, -12.6], 0.25);
    await tween(0.4, (k) => { c.position.lerpVectors(p0, tgt, k); c.rotation.x = 2 * k; }, ease.in);
    c.visible = false;
    SND.playThud(0.9);
    tween(0.35, (k) => { player.crouch = 0.5 * k; player.roll = -0.25 * k; });
  },
  async exit() {
    turnTo([12.0, 0.6, -11.4], 0.25);
    const list = R.boxList.slice(0, 3);
    await tween(0.45, (k) => { list.forEach((b, i) => { b.rotation.z = (i % 2 ? 1 : -1) * 1.2 * k; b.position.x -= 0.02; }); }, ease.in);
    SND.playThud(0.8);
    tween(0.4, (k) => { player.crouch = 0.55 * k; player.roll = 0.3 * k; });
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
 * アクション（拾う・荷物をどかす・是正する）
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
    if (hazardActive("exit") && z < -10.1 && x > 8.4 && x < Z.exit.x1 + 0.5) return { type: "clear" }; // 荷物の手前（荷物の上はアウト）
    return null;
  }
  if (world.part !== 2) return null;
  let best = null;
  for (const m of MEASURES) {
    if (has(m.id)) continue; // 是正済みの場所では案内カードを出さない（押せないボタンが出たまま残らないように）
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
  } else if (a.type === "clear") {
    setBtn(btn, `${svg("box")}荷物をどかす<small>約2秒</small>`);
    btn.classList.add("is-clear");
  } else {
    const m = MEASURES.find((mm) => mm.id === a.id);
    info.hidden = false;
    $("act-badge").innerHTML = `${svg("clipboard")}<span>${m.badge}</span>`;
    $("act-place").innerHTML = `${svg(m.icon)}<span>${furi(m.place)}</span>`;
    $("act-name").innerHTML = furi(m.name);
    const note = m.costNote ? `<small>（${m.costNote}）</small>` : "";
    $("act-cost").innerHTML = m.cost === 0
      ? furi("[[i:yen]]<span>{費用|ひよう}の{目安|めやす} <b>0{円|えん}</b></span> <span class=\"tag-zero\">{今日|きょう}からできる</span>")
      : furi(`[[i:yen]]<span>{費用|ひよう}の{目安|めやす} <b>${yen(m.cost)}{円|えん}</b>${note}</span>`);
    $("act-desc").innerHTML = furi(m.comment);
    setBtn(btn, `${svg("wrench")}是正する`);
    btn.classList.add("is-measure");
  }
}
const gaugeOpts = (g) => ({ moveActive: () => input.moveActive(), alive: () => g === gen && state === "action" });
async function doAction() {
  const a = curAction;
  if (!a || state !== "play") return;
  if (a.type === "item" && eq[a.id]) return; // 二重取得の防止
  const g = gen;
  SND.playSelect();
  if (a.type === "item") {
    state = "action";
    const it = ITEMS[a.id];
    const r = await runGauge(1.8, `[[i:${it.icon}]]${it.name}を{手|て}に{取|と}っています…`, gaugeOpts(g));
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
    const li = document.querySelector(`#equip-list li[data-item="${a.id}"]`);
    if (li) li.classList.add("is-new");
    state = "play";
    lastAction = "";
  } else if (a.type === "dummy") {
    state = "action";
    const r = await runGauge(3.0, `[[i:${DUMMY.icon}]]${DUMMY.name}を{取|と}りに{戻|もど}っています…`, gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled" && state === "action") { state = "play"; lastAction = ""; } return; }
    ui.act.hidden = true;
    R.dummy.visible = false;
    attempt.dummy = true;
    SND.playWarn();
    toast(DUMMY.got, false, 3800);
    renderHUD();
    state = "play";
    lastAction = "";
  } else if (a.type === "clear") {
    state = "action";
    turnTo([11.6, 0.5, -11.4], 0.5);
    const r = await runGauge(2.0, "[[i:box]]{崩|くず}れた{荷物|にもつ}をどかして、{非常口|ひじょうぐち}への{道|みち}を{開|ひら}いています…", gaugeOpts(g));
    if (r !== "done") { if (r === "cancelled" && state === "action") { state = "play"; lastAction = ""; } return; }
    ui.act.hidden = true;
    R.exitCleared = true;
    for (const o of [...R.boxList, R.stroller]) {
      const p0 = o.position.clone();
      const r0 = o.rotation.clone();
      const s = o.userData.side;
      tween(0.45, (k) => {
        o.position.lerpVectors(p0, s.p, k);
        o.rotation.set(0, r0.y * (1 - k), r0.z * (1 - k));
      });
    }
    SND.playThud(0.3);
    SND.playSuccess();
    toast("[[i:exit]]<span>{非常口|ひじょうぐち}への{道|みち}が{開|ひら}いた！ {園庭|えんてい}へ{急|いそ}ごう。</span>", true, 2600);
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
    toast(`{是正|ぜせい}{完了|かんりょう}！ ${m.done} <span class="toast-risk">{指摘|してき}リスク {残|のこ}り${MEASURES.length - world.measures.size}{件|けん}</span>`, true, 3400);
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
 * ゴール（非常口を通って園庭へ）・クリア・結果
 * --------------------------------------------------------- */
async function reachGarden() {
  const g = gen;
  state = "exit";
  timerOn = false;
  ui.act.hidden = true;
  guide("{園庭|えんてい}（{一時|いちじ}{避難|ひなん}{場所|ばしょ}）に{着|つ}いた！");
  input.stop();
  SND.playDoor();
  for (const d of R.exitDoors) tween(0.5, (k) => { d.pv.rotation.y = d.s * 1.3 * k; });
  await turnTo([20, 1.2, -11.5], 0.5);
  if (g !== gen) return;
  SND.playChime();
  const x0 = player.x;
  const z0 = player.z;
  $("fade").classList.add("is-on");
  await tween(1.1, (k) => { player.x = x0 + 2.4 * k; player.z = z0 + (-11.5 - z0) * k; player.bob += 0.15; }, ease.linear);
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
    if (r.dummy) dn.innerHTML = furi(`[[i:craft]]<span>${DUMMY.note}</span>`);
    $("clear1").hidden = false;
    $("clear1").scrollTop = 0;
  } else {
    showResult(rec.save({ p3: { ...r, measures: [...world.measures] } }));
  }
}
function renderMeasureList(ids) {
  const ul = $("rs-list");
  ul.innerHTML = "";
  for (const m of MEASURES) {
    const done = ids.has(m.id);
    const li = document.createElement("li");
    li.className = done ? "is-done" : "is-todo";
    li.innerHTML = `
      <span class="rs-mark">${svg(done ? "check" : "warn")}</span>
      <span class="rs-body">
        <span class="rs-badge">${svg("clipboard")}<span>${m.badge}</span></span>
        <span class="rs-place">${svg(m.icon)}<span>${furi(m.place)}</span></span>
        <span class="rs-name">${furi(m.name)}</span>
        <span class="rs-effect">${furi(done ? m.effect : "まだ{是正|ぜせい}していません（{指摘|してき}リスクと{危険|きけん}が{残|のこ}ったまま）")}</span>
      </span>
      <span class="rs-cost-one">${m.cost === 0 ? furi("0{円|えん}<small>{今日|きょう}からできる</small>") : furi(yen(m.cost) + "{円|えん}")}</span>`;
    li.title = plain(m.place);
    ul.appendChild(li);
  }
}
function showResult(recd) {
  const { p1, p3 } = recd;
  const kai = furi("{回|かい}");
  const ko = furi("{個|こ}");
  const ken = furi("{件|けん}");
  const en = furi("{円|えん}");
  const na = "<span class=\"na\">きろくなし</span>";
  const dummyMark = (p) => (p.dummy ? `<small class="ba-dummy" title="工作">＋${svg("craft")}</small>` : "");
  const ids = new Set(p3.measures);
  const c = costSummary(MEASURES, ids);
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
  $("ba-k1").innerHTML = `${MEASURES.length}<small>${ken}</small>`;
  $("ba-k3").innerHTML = `${MEASURES.length - c.count}<small>${ken}</small>`;
  $("ba-c1").innerHTML = `0<small>${en}</small>`;
  $("ba-c3").innerHTML = `${yen(c.total)}<small>${en}</small>`;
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
    msgs.push(`<br>{是正|ぜせい}なし：アイテムを<b>${p1.picks}{個|こ}</b>{探|さが}して${p1.left < 10 ? "ギリギリ" : "{避難|ひなん}"} → {是正|ぜせい}あり：<b>${p3.picks}{個|こ}</b>${p3.picks === 0 ? "で{迷|まよ}わず{避難|ひなん}！" : ""}`);
  } else {
    msgs.push("{第1部|だいいちぶ}を{遊|あそ}ぶと「{是正|ぜせい}まえ」と{比較|ひかく}できます。");
  }
  msgs.push(`<br>{指摘|してき}リスク：<b>${MEASURES.length}{件|けん} → ${MEASURES.length - c.count}{件|けん}</b>（${c.count}{件|けん}{解消|かいしょう}）`);
  $("ba-diff").innerHTML = furi(msgs.join(" "));
  $("rs-lead").innerHTML = furi(c.count === MEASURES.length
    ? "7つの{指摘|してき}リスクをすべて{是正|ぜせい}し、{子|こ}ども{目線|めせん}でも{迷|まよ}わず{安全|あんぜん}に{園庭|えんてい}へ{避難|ひなん}できました！"
    : `${c.count}つの{是正|ぜせい}で、{安全|あんぜん}な{場所|ばしょ}が{増|ふ}えました。{残|のこ}り${MEASURES.length - c.count}{件|けん}の{指摘|してき}リスクも{是正|ぜせい}してみよう。`);
  $("rs-cost").innerHTML = furi(`[[i:yen]] {是正|ぜせい}{費用|ひよう}の{目安|めやす}：<b>{合計|ごうけい}${yen(c.total)}{円|えん}</b>（うち0{円|えん}{対策|たいさく} <b>${c.zero}/${ZERO_TOTAL}{件|けん}</b>）`);
  renderMeasureList(ids);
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
  $("telop").hidden = true;
  const extra = [];
  if (part === 3) {
    const c = costSummary(MEASURES, world.measures);
    extra.push(["clipboard", `{今回|こんかい}の{是正|ぜせい}：<b>${c.count} / ${MEASURES.length}</b>　${MEASURES.map((m) => `<span class="pi-m ${has(m.id) ? "on" : ""}" title="${plain(m.place)}">${svg(m.icon)}</span>`).join("")}`]);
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
    toast("{地震|じしん}の{前|まえ}の{明|あか}るい{保育室|ほいくしつ}です。[[i:clipboard]]マークの{場所|ばしょ}を{点検|てんけん}して{是正|ぜせい}しよう。", false, 3600);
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
    toast(n ? `{是正|ぜせい}した${n}か{所|しょ}は{安全|あんぜん}になったかな？ {園庭|えんてい}へ{急|いそ}ごう。` : "{是正|ぜせい}なしの{保育室|ほいくしつ}です。{第1部|だいいちぶ}と{同|おな}じ{危険|きけん}が{残|のこ}っています。", false, 3200);
  }
}

/* れんしゅう */
let practice = { moved: 0, looked: 0 };
const PRACTICE_STEPS = [["move", "{移動|いどう}"], ["hand", "{見回|みまわ}す"], ["door", "{廊下|ろうか}へ"], ["garden", "{園庭|えんてい}へ{出|で}る"]];
const practiceDone = () => [practice.moved > 1.0, practice.looked > 0.6, player.z < -10.1, state === "exit" || state === "clear"];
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
    else if (d[2] && !was[2]) { SND.playChime(); toast("{廊下|ろうか}に{出|で}ました。{奥|おく}の{非常口|ひじょうぐち}へ{進|すす}もう。", true, 2000); }
  }
}
function defaultGuide() {
  if (isPractice()) {
    return [
      "{練習|れんしゅう} 1／4：{左下|ひだりした}のパッドを{動|うご}かして{歩|ある}いてみよう",
      "{練習|れんしゅう} 2／4：{画面|がめん}をドラッグして、まわりを{見回|みまわ}してみよう",
      "{練習|れんしゅう} 3／4：{右上|みぎうえ}の{地図|ちず}と「{園庭|えんてい} EXIT」の{案内|あんない}を{見|み}て、{北|きた}の{戸|と}から{廊下|ろうか}へ",
      "{練習|れんしゅう} 4／4：{廊下|ろうか}の{奥|おく}の{非常口|ひじょうぐち}を{通|とお}って{園庭|えんてい}へ{出|で}よう",
    ][practiceStep()];
  }
  if (world.part === 2) {
    return world.measures.size >= MEASURES.length
      ? "7つすべて{是正|ぜせい}できました。「{点検|てんけん}{完了|かんりょう}！{地震|じしん}テストを{開始|かいし}」を{押|お}そう。"
      : "[[i:clipboard]]マークの{場所|ばしょ}へ{歩|ある}いて{点検|てんけん}・{是正|ぜせい}しよう（{時間|じかん}{制限|せいげん}なし）";
  }
  if (player.x > 10.5 && player.z < -10) return "{非常口|ひじょうぐち}はもうすぐ！ {園庭|えんてい}へ{出|で}よう。";
  if (player.z < -10) return "{廊下|ろうか}の{奥|おく}の{非常口|ひじょうぐち}（{緑|みどり}のマーク）へ{急|いそ}ごう。";
  if (player.z > 1.5) return world.part === 1 ? "{北|きた}の{戸|と}から{廊下|ろうか}へ{出|で}て、{園庭|えんてい}（EXIT）へ{急|いそ}ごう。{持|も}てるアイテムは2つまで。" : "{北|きた}の{戸|と}から{廊下|ろうか}へ{出|で}て、{園庭|えんてい}（EXIT）へ{急|いそ}ごう。";
  return "{危|あぶ}ない{物|もの}から{離|はな}れて、{北|きた}の{戸|と}へ{進|すす}もう。";
}
function tryStartTest() {
  if (state !== "play" || world.part !== 2) return;
  const left = MEASURES.filter((m) => !has(m.id));
  if (!left.length) { goPart3(); return; }
  state = "confirm";
  input.stop();
  $("cf-text").innerHTML = furi(`まだ{是正|ぜせい}していない{指摘|してき}リスクが<b>${left.length}{件|けん}</b>あります（${left.map((m) => m.place).join("・")}）。{是正|ぜせい}していない{場所|ばしょ}は、{危険|きけん}や{障害物|しょうがいぶつ}がそのまま{残|のこ}ります。`);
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
  const speed = (world.part === 2 && player.view === "adult" ? W.SPEED_ADULT : W.SPEED_CHILD) * m.mag * speedFactor();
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
    // 布団・ヒモを真正面から乗り越えようとしたときだけ つまずく。かすめた・横をすり抜けるときはセーフ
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
  // ゴール：非常口を通った
  if ((isQuake() || isPractice()) && player.x > W.GOAL_X && state === "play") reachGarden();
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
  updateBoxes(dt);
  updateFire(dt);
  if (state === "title" || state === "lock" || (state === "partintro" && (world.part === 2 || isPractice()))) {
    titleSpin += dt;
    player.yaw = Math.sin(titleSpin * 0.25) * 0.35 + 0.05;
    player.pitch = -0.04;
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
    const moving = fallers.length > 0 || shaker.amount > 0.001 || anyMovingTween() || (wagonMoving() && R.wagonV !== 0);
    if (moving || shadowDirty > 0) {
      renderer.shadowMap.needsUpdate = true;
      if (!moving) shadowDirty--;
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
}

/* 地震の揺れに合わせた小さな動き（棚・ロッカー・ワゴン） */
let wobT = 0;
function updateWobbles(dt) {
  wobT += dt;
  const sh = shaker.amount;
  const quakeOn = isQuake() && (state === "intro" || state === "play" || state === "action" || state === "trip");
  if (R.shelfPivot && hazardOn("shelf") && state !== "dead") {
    const amp = quakeOn ? 0.01 + sh * 0.05 : 0;
    R.shelfPivot.rotation.z = -Math.abs(Math.sin(wobT * 6.1)) * amp;
    R.lockerPivot.rotation.z = -Math.abs(Math.sin(wobT * 5.3 + 1)) * amp;
  }
  // ワゴン：揺れで床を往復する（ストッパーなし）
  if (R.wagon && wagonMoving() && state !== "dead") {
    if (quakeOn && state !== "intro" || (state === "intro" && sh > 0.3)) wagonT += dt;
    const mid = (WAGON.x1 + WAGON.x2) / 2;
    const amp = (WAGON.x2 - WAGON.x1) / 2;
    const ph = (wagonT / WAGON.period) * Math.PI * 2;
    const nx = mid - amp * Math.cos(ph);
    R.wagonV = dt > 0 ? (nx - R.wagonX) / dt : 0;
    if (Math.abs(nx - R.wagonX) < 1e-6) R.wagonV = 0;
    R.wagonX = nx;
    R.wagon.position.x = nx;
    R.wagon.rotation.y = Math.sin(ph * 2) * 0.06;
    if (quakeOn && Math.abs(nx - WAGON.x2) < 0.01 && !R.wagonBump) { R.wagonBump = true; if (state === "play") SND.playThud(0.12); }
    if (Math.abs(nx - WAGON.x2) > 0.2) R.wagonBump = false;
  }
}

/* 45秒カウントダウン・けむり・余震・心拍 */
let lastTimerText = "";
function updateTimerHUD() {
  const rem = remaining();
  const txt = String(Math.ceil(rem - 1e-6));
  if (txt !== lastTimerText) { lastTimerText = txt; $("hud-time").textContent = txt; }
  const t = $("hud-timer");
  t.classList.toggle("is-warn", rem <= 25 && rem > 10);
  t.classList.toggle("is-danger", rem <= 10);
}
const SMOKE = new THREE.Color(0x8a847c);
function updateTimer(dt) {
  if (!timerOn || !(state === "play" || state === "action" || state === "trip")) return;
  elapsed += dt;
  const rem = remaining();
  updateTimerHUD();
  // 残り25秒から けむり・粉じんが濃くなる（ハンカチがあれば視界・速さを保てる）
  const k = Math.min(1, Math.max(0, (25 - rem) / 25));
  if (k > 0) {
    const b = R.fogBase;
    const fire = hazardOn("fire") ? 1 : 0.35; // 防炎品なら けむりは出ない（粉じんだけ）
    const towel = eq.towel ? 0.55 : 1;
    const kk = k * fire;
    scene.fog.color.lerpColors(b.color, SMOKE, kk * 0.8);
    scene.background.copy(scene.fog.color);
    scene.fog.near = b.near - (b.near - 2.5) * kk * towel;
    scene.fog.far = b.far - (b.far - 14) * kk * towel;
    $("smoke").style.opacity = (kk * 0.6 * towel).toFixed(3);
    if (!R.smokeNoted && rem <= 24) {
      R.smokeNoted = true;
      if (hazardOn("fire")) {
        toast(eq.towel
          ? "[[i:towel]]<span>けむりが{濃|こ}くなってきた。ハンカチで{口|くち}と{鼻|はな}を{守|まも}っているので{平気|へいき}！</span>"
          : "[[i:smoke]]<span>けむりが{濃|こ}くなってきた！ {息|いき}がしにくく、{歩|ある}くのが{少|すこ}し{遅|おそ}くなる…</span>", !!eq.towel, 3000);
      }
    }
  }
  if (!aftershockDone && rem <= 20) { aftershockDone = true; aftershock(); }
  if (!warnDone && rem <= 10) {
    warnDone = true;
    const tel = $("telop");
    tel.innerHTML = furi("[[i:warn]]<span>{放送|ほうそう}：{大|おお}きな{余震|よしん}まで あと10{秒|びょう}！</span>");
    tel.hidden = false;
    SND.playWarn();
    const g = gen;
    wait(2.4).then(() => { if (g === gen) tel.hidden = true; });
  }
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
  tel.innerHTML = furi("ガタガタッ！ {小|ちい}さな{余震|よしん}。{大|おお}きな{余震|よしん}が{近|ちか}づいている。{急|いそ}いで！");
  tel.hidden = false;
  await tween(1.4, (k) => { shaker.amount = 0.5 * (1 - k * k); }, ease.linear);
  if (g !== gen) return;
  shaker.amount = 0;
  SND.stopRumble();
  await wait(1.2);
  if (g !== gen) return;
  tel.hidden = true;
}
/* 廊下のロッカーの上の箱：ガタガタ → しずか のくり返し */
let lastDanger = false;
function updateBoxes(dt) {
  const active = timerOn && (state === "play" || state === "action" || state === "trip");
  if (active) boxT += dt;
  if (!R.dust) return;
  const danger = active && boxDanger() && hazardActive("box");
  R.dust.material.opacity += ((danger ? 0.9 : 0) - R.dust.material.opacity) * Math.min(1, dt * 10);
  if (R.dust.material.opacity > 0.02) {
    const pos = R.dust.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * (1.2 + (i % 5) * 0.3);
      if (y < 0) y = 2.4;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }
  if (danger && !lastDanger && player.z < -9.5) SND.playTap(0.16);
  lastDanger = danger;
  const shakeOn = active && boxDanger() && hazardOn("box");
  R.cases.forEach((c, i) => {
    c.rotation.z = shakeOn ? Math.sin(wobT * 31 + i) * 0.06 : c.rotation.z * 0.8;
    c.position.x = c.userData.x0 ?? (c.userData.x0 = c.position.x);
    if (shakeOn) c.position.x += Math.sin(wobT * 23 + i * 2) * 0.015;
  });
}
/* 炎とけむり */
function updateFire(dt) {
  if (!R.fire) { if (L.fire) L.fire.intensity = 0; return; }
  const t = performance.now() / 1000;
  if (timerOn && state === "play") fireLevel = Math.min(1, fireLevel + dt * 0.012);
  for (const s of R.fire) {
    const f = s.userData;
    const k = fireLevel * f.size * (0.82 + 0.3 * Math.sin(t * 9 + f.ph) + 0.12 * Math.sin(t * 23 + f.ph * 2));
    s.scale.set(Math.max(0.001, k * 0.8), Math.max(0.001, k * 1.25), 1);
    s.position.y = f.base[1] + k * 0.5;
  }
  if (state !== "dead") L.fire.intensity = fireLevel * (9 + Math.sin(t * 17) * 2 + Math.random() * 2.5);
  if (R.smoke) {
    R.smoke.material.opacity = Math.min(0.7, fireLevel * 0.55);
    const pos = R.smoke.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + dt * (0.15 + (i % 4) * 0.05);
      let x = pos.getX(i) - dt * 0.12;
      if (y > 2.6) { y = 0.6 + Math.random() * 0.6; x = 2.4 + Math.random() * 2.4; }
      pos.setXYZ(i, x, y, pos.getZ(i));
    }
    pos.needsUpdate = true;
  }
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
  world, player, eq, R, L, scene, renderer, M, camera, tapProxies, TAP_RANGE, held,
  pick(x, y) { const t = pickTarget(x, y); return t ? { ...t, can: !!actionFor(t), dist: targetDistance(t) } : null; },
  screenOf(type, id) { const p = tapProxies.find((q) => q.target.type === type && q.target.id === id); if (!p) return null; const v = p.mesh.getWorldPosition(new THREE.Vector3()).project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, z: v.z, dist: targetDistance(p.target) }; },
  lookAt(x, y, z) { const a = lookAngles(player.x, player.z, player.eye, x, y, z); player.yaw = a.yaw; player.pitch = a.pitch; },
  startPart, startPlay, doAction, tryStartTest, toggleEye, turnAround,
  get elapsed() { return elapsed; }, set elapsed(v) { elapsed = v; },
  get remaining() { return remaining(); }, get attempt() { return attempt; },
  get boxPhase() { return boxT % BOX_CYCLE; }, get timerOn() { return timerOn; },
  get wagonX() { return R.wagonX; }, get wagonV() { return R.wagonV; },
  get action() { return curAction; }, get injuries() { return run.injuries; },
  get fireLevel() { return fireLevel; },
  mapPixel(x, z) { const d = Math.min(2, window.devicePixelRatio || 1); const p = minimap.ctx.getImageData(Math.round(minimap.mx(x) * d), Math.round(minimap.mz(z) * d), 1, 1).data; return [p[0], p[1], p[2], p[3]]; },
  teleport(x, z) { player.x = x; player.z = z; },
  walkable, blockedBy, loadRec: rec.load, markers, hazardActive, hazardOn, inHazard,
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
  if (gate === "code") toast("{合言葉|あいことば}を{確認|かくにん}しました。{保育室|ほいくしつ}{編|へん}を{遊|あそ}べます。", true, 3000);
  if ([0, 1, 2, 3].includes(startParam)) {
    if (startParam === 3) world.measures = new Set(rec.load().measures || []);
    startPart(startParam);
  } else {
    showTitle();
  }
}
void LQ;
