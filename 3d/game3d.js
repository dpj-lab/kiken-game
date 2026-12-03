/* =========================================================
 * 3D避難モード「地震からにげろ！おうち防災RPG」
 *  第1部：子ども編（100cm／地震直後に逃げる）
 *  第2部：おとな編（170cm／地震の前にじっくり対策）
 *  第3部：検証ラン（100cm／対策の成果を体感）
 * Three.js（CDN / ES Modules）・ビルド不要
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import * as TX from "./textures.js?v=20261205";
import * as SND from "./audio3d.js?v=20261205";
import { ITEMS, HAZARDS, MEASURES, DUMMY, TIME_LIMIT, TIMEOUT, STORY, furi, plain } from "./hazards3d.js?v=20261205";
import { svg, injectSprite, drawIcon } from "./icons.js?v=20261205";

injectSprite();

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SPEED = Math.min(10, Math.max(0.2, parseFloat(params.get("speed")) || 1)); // テスト用の時間倍率
const IS_TOUCH = matchMedia("(pointer: coarse)").matches;
const LOW_POWER = IS_TOUCH || Math.min(screen.width, screen.height) < 700;

const EYE = { adult: 1.58, child: 0.92 }; // 目の高さ（身長170cm／100cm相当）
const STEP_Z = -5.0; // 上がり框（玄関の段差）
const GENKAN_Y = -0.2;
const PR = 0.2; // プレイヤーの当たり判定の半径

/* ---------------------------------------------------------
 * レンダラー・シーン
 * --------------------------------------------------------- */
const canvas = $("c3d");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  window.__g3dFail?.("お使いの端末・ブラウザでは3D表示（WebGL）が使えないようです。2D版をお楽しみください。");
  throw e;
}
const LQ = params.has("lq"); // テスト用：低画質（影なし・低解像度）
renderer.setPixelRatio(LQ ? 0.5 : Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = !LQ;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// 影は「何かが動いているとき」だけ描き直す（歩いているだけなら影は変わらない）
renderer.shadowMap.autoUpdate = false;
let shadowDirty = 4;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const FOG_DAY = new THREE.Color(0x3a2f25);
const FOG_DARK = new THREE.Color(0x120e0b);
scene.background = FOG_DAY.clone();
scene.fog = new THREE.Fog(FOG_DAY.clone(), 4.5, 15);

const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 40);
camera.rotation.order = "YXZ";
scene.add(camera);

/* ---------------------------------------------------------
 * マテリアル
 * --------------------------------------------------------- */
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, ...o });
const M = {
  wall: std({ ...TX.wallMaps(), bumpScale: 0.5, roughness: 0.93 }),
  wallHall: std({ ...TX.wallMaps([236, 229, 216]), bumpScale: 0.5, roughness: 0.93 }),
  // 天井：床・壁からの照り返しを少しの自己発光で表現（停電時は消える）
  ceiling: std({ ...TX.wallMaps([245, 243, 238]), bumpScale: 0.25, roughness: 0.96, emissive: 0x5a544b, emissiveIntensity: 1 }),
  baseboard: std({ color: 0x6b4a33, roughness: 0.6 }),
  trim: std({ ...TX.woodMaps(32, 70, 4), bumpScale: 0.6, roughness: 0.55 }),
  woodLight: std({ ...TX.woodMaps(34, 64, 5), bumpScale: 0.8, roughness: 0.55 }),
  woodMid: std({ ...TX.woodMaps(26, 46, 6), bumpScale: 0.8, roughness: 0.5 }),
  woodDark: std({ ...TX.woodMaps(20, 30, 7), bumpScale: 0.8, roughness: 0.45 }),
  white: std({ color: 0xf3efe8, roughness: 0.5 }),
  ceramic: std({ color: 0xf7f3ea, roughness: 0.25 }),
  black: std({ color: 0x15161a, roughness: 0.45 }),
  screen: std({ color: 0x0b0d12, roughness: 0.12, metalness: 0.4 }),
  metal: std({ color: 0xb9b6ae, roughness: 0.3, metalness: 0.85 }),
  darkMetal: std({ color: 0x4a4845, roughness: 0.35, metalness: 0.8 }),
  alu: std({ color: 0xa39a8c, roughness: 0.4, metalness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0xd6e8ef, roughness: 0.03, metalness: 0.55, transparent: true, opacity: 0.2, depthWrite: false, envMapIntensity: 1.6,
  }),
  sofa: std({ ...TX.fabricMaps("#7d8f86", 6), bumpScale: 1.2, roughness: 0.95 }),
  sofaDark: std({ ...TX.fabricMaps("#66776f", 6), bumpScale: 1.2, roughness: 0.95 }),
  cushion: std({ ...TX.fabricMaps("#d9b38c", 5), bumpScale: 1.2, roughness: 0.95 }),
  curtain: std({ ...TX.fabricMaps("#ddcfb3", 3), bumpScale: 0.8, roughness: 0.95, side: THREE.DoubleSide }),
  rug: std({ ...TX.rugMaps(), bumpScale: 1.5, roughness: 1 }),
  floor: std({ map: TX.floorMaps().map, bumpMap: TX.floorMaps().bumpMap, bumpScale: 0.9, roughness: 0.55, metalness: 0 }),
  pages: std({ color: 0xefe6d2, roughness: 0.9 }),
  leaf: std({ color: 0x4f7a4a, roughness: 0.8, side: THREE.DoubleSide }),
  pot: std({ color: 0xc4b6a2, roughness: 0.7 }),
  tile: std({ map: TX.tileMaps().map, bumpMap: TX.tileMaps().bumpMap, bumpScale: 1.2, roughness: 0.7 }),
  door: std({ ...TX.woodMaps(24, 36, 9), bumpScale: 0.7, roughness: 0.42 }),
  roomDoor: std({ ...TX.woodMaps(33, 72, 10), bumpScale: 0.6, roughness: 0.5 }),
  coffee: std({ color: 0x3b2314, roughness: 0.2 }),
  lampOn: new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffe2b0, emissiveIntensity: 1.6 }),
  shadeFabric: std({ color: 0xe9dcc4, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x3a2a10, emissiveIntensity: 0.5 }),
  shard: new THREE.MeshStandardMaterial({
    color: 0xe6f6ff, roughness: 0.02, metalness: 0.5, transparent: true, opacity: 0.85,
    emissive: 0x6b8fa3, emissiveIntensity: 0.35, side: THREE.DoubleSide,
  }),
  frosted: new THREE.MeshStandardMaterial({ map: TX.frostedTexture(), emissive: 0xffe8c2, emissiveIntensity: 0.28, roughness: 0.4 }),
  plasticClear: new THREE.MeshStandardMaterial({ color: 0xe9eef0, roughness: 0.3, transparent: true, opacity: 0.8 }),
  rubber: std({ color: 0x2c2c2c, roughness: 0.9 }),
};
// 廊下の床：板の向きを90°回転（画像はキャッシュを共有）
M.floorHall = M.floor.clone();
for (const k of ["map", "bumpMap"]) {
  const t = M.floor[k].clone();
  t.center.set(0.5, 0.5);
  t.rotation = Math.PI / 2;
  t.userData = { cached: true };
  t.needsUpdate = true;
  M.floorHall[k] = t;
}
M.contact = new THREE.MeshBasicMaterial({ map: TX.contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
M.ao = new THREE.MeshBasicMaterial({ map: TX.aoStripTexture(), transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

/* ---------------------------------------------------------
 * 環境マップ（PMREM）：室内の柔らかな映り込み
 * --------------------------------------------------------- */
const ENV_BASE = 0.55;
const ENV_MATS = [];
(function makeEnvironment() {
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene();
  const basic = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.BackSide });
  const room = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 14), basic(0x9c8f80));
  room.position.y = 2.5;
  es.add(room);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(10, 14), new THREE.MeshBasicMaterial({ color: 0x5e4836 }));
  fl.rotation.x = -Math.PI / 2;
  fl.position.y = 0.01;
  es.add(fl);
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.84, 0.62).multiplyScalar(7) }));
  lamp.rotation.x = Math.PI / 2;
  lamp.position.set(0, 4.95, 0);
  es.add(lamp);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.78, 0.88, 1).multiplyScalar(5) }));
  win.rotation.y = -Math.PI / 2;
  win.position.set(4.95, 2.3, 0);
  es.add(win);
  // 映り込みが見える素材（ガラス・金属・床・木部・陶器など）にだけ環境マップを使う。
  // マットな壁・天井・布は半球光で十分なので、描画負荷を抑えるために対象外にする。
  const env = pm.fromScene(es, 0.04).texture;
  pm.dispose();
  const list = [
    [M.glass, 1.6], [M.metal, 1.0], [M.darkMetal, 0.9], [M.alu, 1.0], [M.screen, 1.2], [M.ceramic, 0.8], [M.white, 0.5],
    [M.floor, 0.7], [M.floorHall, 0.7], [M.tile, 0.5], [M.woodLight, 0.6], [M.woodMid, 0.6], [M.woodDark, 0.7], [M.trim, 0.5],
    [M.door, 0.7], [M.roomDoor, 0.6], [M.plasticClear, 0.8], [M.black, 0.6],
  ];
  for (const [m, k] of list) {
    m.envMap = env;
    m.envMapIntensity = k * ENV_BASE * 1.6;
    m.userData.envBase = m.envMapIntensity;
  }
  ENV_MATS.push(...list.map(([m]) => m));
})();

const bookPalette = [0x7a3b2e, 0x2f4f6f, 0xb8902a, 0x4c6b4a, 0xd8cfc0, 0x6f4f78, 0xa6582f, 0x30343a, 0x8e2f3a, 0x5f7f99, 0xe1d3b1, 0x3f5f5a];
const bookMats = bookPalette.map((c) => std({ color: c, roughness: 0.72 }));
// 本：背表紙（+x 面）に帯・タイトル線のテクスチャ、上面は紙の色
const spineMats = Array.from({ length: 24 }, (_, i) => std({ map: TX.spineTexture(i), roughness: 0.68 }));
const bookMaterialSet = spineMats.map((sp, i) => [sp, bookMats[i % 12], M.pages, bookMats[i % 12], bookMats[i % 12], bookMats[i % 12]]);

/* ---------------------------------------------------------
 * ジオメトリ ヘルパー
 * --------------------------------------------------------- */
/** BoxGeometry の UV を実寸（1m = テクスチャ1枚）に合わせる */
function worldUV(geo, w, h, d, scale = 1) {
  const uv = geo.attributes.uv;
  // 面の順：+x, -x, +y, -y, +z, -z（各4頂点）
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0] / scale, uv.getY(i) * dims[f][1] / scale);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/** 底面基準で箱を置く */
function B(w, h, d, mat, x, y, z, parent = scene, { cast = true, receive = true, uvScale = 1 } = {}) {
  const geo = worldUV(new THREE.BoxGeometry(w, h, d), w, h, d, uvScale);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/** 範囲指定で箱を置く */
function BB(mat, x1, x2, y1, y2, z1, z2, parent = scene, opts) {
  return B(x2 - x1, y2 - y1, z2 - z1, mat, (x1 + x2) / 2, y1, (z1 + z2) / 2, parent, opts);
}

function cyl(rt, rb, h, mat, x, y, z, parent = scene, seg = 24, opts = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, opts.open || false), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function plane(w, h, mat, parent = scene) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function floorPlane(x1, x2, z1, z2, y, mat, texMeters) {
  const w = x2 - x1;
  const d = z2 - z1;
  const geo = new THREE.PlaneGeometry(w, d);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / texMeters, uv.getY(i) * d / texMeters);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

function ceilingPlane(x1, x2, z1, z2, y) {
  const m = floorPlane(x1, x2, z1, z2, y, M.ceiling, 1.5);
  m.rotation.x = Math.PI / 2;
  m.receiveShadow = false;
  return m;
}

/** 壁に沿った巾木 */
function baseboard(x1, x2, z1, z2, y = 0) {
  return BB(M.baseboard, x1, x2, y, y + 0.07, z1, z2, scene, { cast: false });
}

/** 壁スイッチ */
function lightSwitch(x, y, z, rotY) {
  const g = new THREE.Group();
  B(0.07, 0.11, 0.012, M.white, 0, -0.055, 0, g, { cast: false });
  B(0.03, 0.05, 0.01, std({ color: 0xe6e0d4 }), 0, -0.025, 0.008, g, { cast: false });
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  scene.add(g);
}

/** レバー式ドアノブ */
function leverHandle(parent, x, y, z, dir = 1, mat = M.metal) {
  const g = new THREE.Group();
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 20), mat);
  rose.rotation.x = Math.PI / 2;
  g.add(rose);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 10), mat);
  neck.rotation.x = Math.PI / 2;
  neck.position.z = 0.03;
  g.add(neck);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.018), mat);
  lever.position.set(-0.05 * dir, 0, 0.055);
  lever.castShadow = true;
  g.add(lever);
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

/* ---------------------------------------------------------
 * 部屋の構築
 * --------------------------------------------------------- */
const R = {}; // シーン内の参照（パートごとに作り直す）
/** いま遊んでいる世界：part 1=子ども編 2=おとな編 3=検証ラン／measures=実施した事前対策 */
const world = { part: 1, measures: new Set() };
const has = (id) => world.measures.has(id);
const isQuake = () => world.part === 1 || world.part === 3; // 0=れんしゅう（地震なし）
const isPractice = () => world.part === 0;

function buildShell() {
  // 床
  floorPlane(-2.4, 2.4, 0, 6, 0, M.floor, 1.25);
  // 廊下は板の向きを90°回転（テクスチャはキャッシュを共有し、回転だけ別にする）
  floorPlane(-0.65, 0.65, STEP_Z, 0.05, 0, M.floorHall, 1.25);
  floorPlane(-0.95, 0.95, -6.6, STEP_Z, GENKAN_Y, M.tile, 0.9);
  // 上がり框（段差の木）
  BB(M.woodMid, -0.95, 0.95, GENKAN_Y, 0.004, STEP_Z - 0.06, STEP_Z + 0.04);

  // 天井
  ceilingPlane(-2.4, 2.4, 0, 6, 2.4);
  ceilingPlane(-0.65, 0.65, STEP_Z, 0, 2.4);
  ceilingPlane(-0.95, 0.95, -6.6, STEP_Z, 2.4);

  const W = M.wall;
  const WH = M.wallHall;
  // --- リビング ---
  BB(W, -2.5, -2.4, 0, 2.4, 0, 6);
  BB(W, -2.5, 2.5, 0, 2.4, 6, 6.1);
  BB(W, 2.4, 2.5, 0, 2.4, -0.1, 0.6);
  BB(W, 2.4, 2.5, 0, 2.4, 2.4, 6.1);
  BB(W, 2.4, 2.5, 0, 0.35, 0.6, 2.4);
  BB(W, 2.4, 2.5, 2.1, 2.4, 0.6, 2.4);
  BB(W, -2.5, -0.65, 0, 2.4, -0.1, 0);
  BB(W, 0.65, 2.5, 0, 2.4, -0.1, 0);
  BB(W, -0.65, 0.65, 2.05, 2.4, -0.1, 0);
  // --- 廊下 ---
  BB(WH, -0.75, -0.65, 0, 2.4, STEP_Z, -0.1);
  BB(WH, 0.65, 0.75, 0, 2.4, STEP_Z, -0.1);
  // --- 玄関 ---
  BB(WH, -1.05, -0.95, GENKAN_Y, 2.4, -6.6, STEP_Z + 0.1);
  BB(WH, 0.95, 1.05, GENKAN_Y, 2.4, -6.6, STEP_Z + 0.1);
  BB(WH, -0.95, -0.75, GENKAN_Y, 2.4, STEP_Z, STEP_Z + 0.1);
  BB(WH, 0.75, 0.95, GENKAN_Y, 2.4, STEP_Z, STEP_Z + 0.1);
  BB(WH, -0.75, -0.65, GENKAN_Y, 0, STEP_Z, STEP_Z + 0.1);
  BB(WH, 0.65, 0.75, GENKAN_Y, 0, STEP_Z, STEP_Z + 0.1);
  BB(WH, -1.05, -0.45, GENKAN_Y, 2.4, -6.7, -6.6);
  BB(WH, 0.45, 1.05, GENKAN_Y, 2.4, -6.7, -6.6);
  BB(WH, -0.45, 0.45, 1.85, 2.4, -6.7, -6.6);

  // 巾木
  baseboard(-2.4, -2.388, 0, 6);
  baseboard(-2.4, 2.4, 5.988, 6);
  baseboard(2.388, 2.4, 2.4, 6);
  baseboard(2.388, 2.4, 0, 0.6);
  baseboard(-2.4, -0.65, 0, 0.012);
  baseboard(0.65, 2.4, 0, 0.012);
  baseboard(-0.65, -0.638, STEP_Z, 0);
  baseboard(0.638, 0.65, STEP_Z, 0);
  baseboard(-0.95, -0.938, -6.6, STEP_Z, GENKAN_Y);
  baseboard(0.938, 0.95, -6.6, STEP_Z, GENKAN_Y);

  // リビング → 廊下 の入口枠
  BB(M.trim, -0.7, -0.62, 0, 2.08, -0.12, 0.02);
  BB(M.trim, 0.62, 0.7, 0, 2.08, -0.12, 0.02);
  BB(M.trim, -0.7, 0.7, 2.02, 2.08, -0.12, 0.02);
  // 廻り縁（天井との境目）
  BB(M.trim, -2.4, 2.4, 2.37, 2.4, 0, 0.025, scene, { cast: false });
  BB(M.trim, -2.4, -2.375, 2.37, 2.4, 0, 6, scene, { cast: false });
  BB(M.trim, 2.375, 2.4, 2.37, 2.4, 0, 6, scene, { cast: false });

  lightSwitch(0.82, 1.25, 0.012, 0);
  lightSwitch(-0.638, 1.25, -0.4, Math.PI / 2);
}

function buildLiving() {
  // ---- ラグ・ローテーブル・マグカップ ----
  const rug = floorPlane(-0.2, 1.8, 3.7, 5.1, 0.006, M.rug, 2);
  rug.material = M.rug;
  const table = new THREE.Group();
  table.position.set(0.8, 0, 4.4);
  scene.add(table);
  B(0.95, 0.045, 0.55, M.woodLight, 0, 0.34, 0, table);
  B(0.85, 0.02, 0.45, M.woodLight, 0, 0.1, 0, table);
  for (const [lx, lz] of [[-0.42, -0.22], [0.42, -0.22], [-0.42, 0.22], [0.42, 0.22]]) {
    B(0.045, 0.34, 0.045, M.woodMid, lx, 0, lz, table);
  }
  // 雑誌とリモコン
  B(0.22, 0.01, 0.3, std({ color: 0x8aa7b8 }), -0.2, 0.385, 0.05, table).rotation.y = 0.2;
  B(0.05, 0.02, 0.17, M.black, 0.15, 0.385, 0.12, table).rotation.y = -0.4;
  // マグ
  const mug = new THREE.Group();
  cyl(0.04, 0.036, 0.09, M.ceramic, 0, 0, 0, mug, 20);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.036, 20), M.coffee);
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = 0.08;
  mug.add(coffee);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 8, 16, Math.PI), M.ceramic);
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.04, 0.045, 0);
  handle.castShadow = true;
  mug.add(handle);
  mug.position.set(1.15, 0.385, 4.28);
  scene.add(mug);
  R.mug = mug;
  // 誘惑ダミー：お気に入りのゲーム機（光る画面で目立つ）
  const gm = new THREE.Group();
  B(0.2, 0.025, 0.09, std({ color: 0xe8e8ee, roughness: 0.35 }), 0, 0, 0, gm);
  const gscr = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.06), new THREE.MeshBasicMaterial({ color: 0x7fd3ff }));
  gscr.rotation.x = -Math.PI / 2;
  gscr.position.y = 0.027;
  gm.add(gscr);
  for (const sx of [-0.075, 0.075]) cyl(0.012, 0.012, 0.006, std({ color: sx < 0 ? 0x3a7bd5 : 0xe0533d }), sx, 0.025, 0, gm, 10);
  gm.position.set(0.55, 0.385, 4.3);
  gm.rotation.y = 0.35;
  scene.add(gm);
  R.dummy = gm;

  // ---- ソファ（奥の壁ぎわ） ----
  const sofa = new THREE.Group();
  sofa.position.set(0.7, 0, 5.62);
  scene.add(sofa);
  B(2.1, 0.3, 0.78, M.sofaDark, 0, 0.08, 0, sofa);
  B(2.1, 0.5, 0.2, M.sofaDark, 0, 0.38, 0.29, sofa);
  for (const sx of [-0.5, 0.5]) {
    B(0.98, 0.14, 0.58, M.sofa, sx, 0.38, -0.08, sofa);
    const back = B(0.96, 0.42, 0.16, M.sofa, sx, 0.5, 0.16, sofa);
    back.rotation.x = -0.12;
  }
  for (const ax of [-1.12, 1.12]) B(0.18, 0.56, 0.8, M.sofaDark, ax, 0.08, 0, sofa);
  for (const [lx, lz] of [[-1.1, -0.33], [1.1, -0.33], [-1.1, 0.33], [1.1, 0.33]]) {
    cyl(0.022, 0.018, 0.08, M.woodDark, lx, 0, lz, sofa, 10);
  }
  // クッション（装備アイテム：頭を守る）
  const cushion = new THREE.Group();
  const pillow = B(0.4, 0.36, 0.13, M.cushion, 0, -0.18, 0, cushion);
  pillow.rotation.set(-0.25, 0.3, 0.12);
  cushion.position.set(2.08, 0.25, 5.62); // 部屋の奥（ソファの向こうの角）の床
  pillow.rotation.set(-1.2, 0.5, 0.1);
  scene.add(cushion);
  R.cushion = cushion;

  // ---- テレビ台とテレビ（左の壁ぎわ） ----
  const tvb = new THREE.Group();
  tvb.position.set(-2.16, 0, 4.6);
  scene.add(tvb);
  B(0.42, 0.42, 1.6, M.woodMid, 0, 0.04, 0, tvb);
  B(0.38, 0.04, 1.56, M.black, 0, 0, 0, tvb, { cast: false });
  for (const dz of [-0.4, 0.4]) {
    B(0.012, 0.3, 0.74, M.woodLight, 0.213, 0.1, dz, tvb);
    B(0.02, 0.018, 0.16, M.darkMetal, 0.225, 0.33, dz, tvb);
  }
  const tv = new THREE.Group();
  tv.position.set(-2.16, 0.46, 4.6);
  scene.add(tv);
  B(0.18, 0.012, 0.32, M.black, 0, 0, 0, tv);
  B(0.04, 0.1, 0.06, M.black, 0, 0.012, 0, tv);
  const bezel = B(0.045, 0.66, 1.14, M.black, 0, 0.1, 0, tv);
  bezel.name = "bezel";
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.6), M.screen);
  scr.rotation.y = Math.PI / 2;
  scr.position.set(0.024, 0.43, 0);
  tv.add(scr);
  B(0.03, 0.012, 0.012, std({ color: 0x46c0ff, emissive: 0x46c0ff, emissiveIntensity: 1 }), 0.024, 0.11, 0.5, tv, { cast: false });
  R.tv = tv;
  // スピーカーと小物
  B(0.1, 0.22, 0.1, M.black, 0, 0.46, 5.32 - 4.6, tvb);
  // 懐中電灯（装備アイテム：テレビ台の上）
  const fl = new THREE.Group();
  const flBody = cyl(0.026, 0.026, 0.2, std({ color: 0xf2b630, roughness: 0.4 }), 0, -0.1, 0, fl, 16);
  flBody.rotation.x = 0;
  cyl(0.04, 0.03, 0.06, M.black, 0, 0.1, 0, fl, 16);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.036, 16), new THREE.MeshStandardMaterial({ color: 0xfff6cc, emissive: 0xfff0b0, emissiveIntensity: 0.6 }));
  lens.rotation.x = -Math.PI / 2;
  lens.position.y = 0.161;
  fl.add(lens);
  fl.rotation.x = Math.PI / 2;
  fl.rotation.z = 0.3;
  fl.position.set(-2.1, 0.5, 3.98);
  scene.add(fl);
  R.flashlight = fl;

  // ---- 本棚（ハザード1） ----
  const pivot = new THREE.Group();
  pivot.position.set(-2.08, 0, 2.6);
  scene.add(pivot);
  const shelf = new THREE.Group();
  pivot.add(shelf);
  const SW = 0.9;
  const SH = 1.9;
  const SD = 0.32;
  // 本棚は +x 向き。ローカル x は -SD..0
  BB(M.woodMid, -SD, 0, 0, SH, -SW / 2, -SW / 2 + 0.022, shelf);
  BB(M.woodMid, -SD, 0, 0, SH, SW / 2 - 0.022, SW / 2, shelf);
  BB(M.woodMid, -SD, 0, SH - 0.024, SH, -SW / 2, SW / 2, shelf);
  BB(M.woodMid, -SD, -SD + 0.008, 0, SH, -SW / 2, SW / 2, shelf);
  BB(M.woodDark, -SD, -0.012, 0, 0.07, -SW / 2 + 0.022, SW / 2 - 0.022, shelf);
  const shelfYs = [0.07, 0.43, 0.79, 1.15, 1.51];
  shelfYs.forEach((y) => BB(M.woodMid, -SD + 0.008, -0.005, y, y + 0.022, -SW / 2 + 0.022, SW / 2 - 0.022, shelf));
  R.books = [];
  let seed = 3;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  shelfYs.forEach((y, row) => {
    let z = -SW / 2 + 0.03;
    const end = SW / 2 - 0.03;
    while (z < end - 0.03) {
      if (rnd() < 0.08 && row > 0) { z += 0.06; continue; }
      const t = 0.022 + rnd() * 0.035;
      if (z + t > end) break;
      const h = 0.2 + rnd() * 0.12;
      const d = 0.17 + rnd() * 0.08;
      const book = new THREE.Mesh(new THREE.BoxGeometry(d, h, t), bookMaterialSet[Math.floor(rnd() * bookMaterialSet.length)]);
      book.position.set(-0.02 - d / 2, y + 0.022 + h / 2, z + t / 2);
      book.castShadow = false;
      book.receiveShadow = true;
      shelf.add(book);
      book.userData = { t, h, d, row };
      if (rnd() < 0.12) book.rotation.x = (rnd() - 0.5) * 0.25;
      R.books.push(book);
      z += t + 0.003;
    }
  });
  // 一番上に箱と置物
  B(0.25, 0.18, 0.34, std({ map: TX.cardboardTexture(4) }), -0.16, SH, -0.15, shelf);
  cyl(0.05, 0.05, 0.16, M.ceramic, -0.15, SH, 0.25, shelf, 16);
  R.shelfPivot = pivot;

  // ---- 窓（右の壁、ハザード2） ----
  const win = new THREE.Group();
  scene.add(win);
  R.glassMat = M.glass.clone(); // 飛散防止フィルムで色が変わる
  R.win = win;
  const wx = 2.42;
  BB(M.alu, wx - 0.05, wx + 0.03, 0.33, 0.37, 0.58, 2.42, win); // 下枠
  BB(M.alu, wx - 0.05, wx + 0.03, 2.08, 2.12, 0.58, 2.42, win); // 上枠
  BB(M.alu, wx - 0.05, wx + 0.03, 0.33, 2.12, 0.58, 0.62, win);
  BB(M.alu, wx - 0.05, wx + 0.03, 0.33, 2.12, 2.38, 2.42, win);
  // 2枚の引き違い窓
  for (const [z1, z2, off] of [[0.62, 1.55, -0.02], [1.45, 2.38, 0.02]]) {
    const xx = wx + off;
    BB(M.alu, xx - 0.02, xx + 0.02, 0.37, 0.41, z1, z2, win);
    BB(M.alu, xx - 0.02, xx + 0.02, 2.04, 2.08, z1, z2, win);
    BB(M.alu, xx - 0.02, xx + 0.02, 0.37, 2.08, z1, z1 + 0.04, win);
    BB(M.alu, xx - 0.02, xx + 0.02, 0.37, 2.08, z2 - 0.04, z2, win);
    const g = plane(z2 - z1 - 0.08, 1.63, R.glassMat, win);
    g.rotation.y = -Math.PI / 2;
    g.position.set(xx, 1.225, (z1 + z2) / 2);
    g.receiveShadow = false;
  }
  // クレセント錠
  B(0.03, 0.05, 0.03, M.metal, wx - 0.04, 1.2, 1.5, win);
  // ヒビ
  const crack = plane(0.93, 1.63, new THREE.MeshBasicMaterial({ map: TX.crackTexture(), transparent: true, opacity: 0, depthWrite: false }), win);
  crack.rotation.y = -Math.PI / 2;
  crack.position.set(wx - 0.035, 1.225, 1.0);
  R.crack = crack;
  // 外の景色
  const outside = plane(9, 4.2, new THREE.MeshBasicMaterial({ map: TX.outsideTexture(), fog: false }));
  outside.rotation.y = -Math.PI / 2;
  outside.position.set(6, 1.4, 1.5);
  R.outsideWin = outside;
  // カーテンレールとカーテン
  BB(M.alu, wx - 0.12, wx - 0.08, 2.16, 2.2, 0.3, 2.7);
  // ドレープ（ひだ）が下にいくほど深くなるカーテン
  const curtainGeo = new THREE.PlaneGeometry(0.46, 1.95, 48, 10);
  const pos = curtainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const v = 1 - (pos.getY(i) + 0.975) / 1.95; // 上0 → 下1
    pos.setZ(i, Math.sin(x * 42) * (0.022 + 0.026 * v) + Math.sin(x * 13 + 1) * 0.006);
    pos.setX(i, x * (1 + 0.08 * v));
  }
  curtainGeo.computeVertexNormals();
  for (const cz of [0.42, 2.58]) {
    const c = new THREE.Mesh(curtainGeo, M.curtain);
    c.rotation.y = -Math.PI / 2;
    c.position.set(wx - 0.1, 1.17, cz);
    c.castShadow = true;
    c.receiveShadow = true;
    scene.add(c);
  }

  // ---- ガラス片（揺れで出現） ----
  R.shards = [];
  const shardGeos = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Shape();
    const r = 0.03 + i * 0.012;
    s.moveTo(0, r);
    s.lineTo(r * (0.6 + Math.random() * 0.5), -r * 0.6);
    s.lineTo(-r * (0.5 + Math.random() * 0.6), -r * (0.3 + Math.random() * 0.5));
    s.closePath();
    shardGeos.push(new THREE.ShapeGeometry(s));
  }
  const SHARDS = isQuake() && !has("window") ? 120 : 0;
  for (let i = 0; i < SHARDS; i++) {
    const m = new THREE.Mesh(shardGeos[i % shardGeos.length], M.shard);
    m.visible = false;
    // 窓からリビングの中ほどまで（危険エリア x>-0.75, 0.35<z<2.35）
    let tx;
    let tz;
    do {
      tx = 2.3 - Math.pow(Math.random(), 0.75) * 2.72;
      tz = 0.45 + Math.random() * 1.8;
    } while (tx < 0.2 && tz < 0.95); // 廊下入口わきの壁ぎわにはガラスを置かない
    m.userData.target = new THREE.Vector3(tx, 0.004 + Math.random() * 0.004, tz);
    m.userData.start = new THREE.Vector3(2.38, 0.5 + Math.random() * 1.5, 0.7 + Math.random() * 1.6);
    scene.add(m);
    R.shards.push(m);
  }
  // キラキラ（暗い中でも危険が分かるように）
  const sparkGeo = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < Math.min(60, SHARDS); i++) {
    const t = R.shards[i].userData.target;
    sp.push(t.x, 0.02, t.z);
  }
  sparkGeo.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
  const sparkTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(200,235,255,0.7)");
    g.addColorStop(1, "rgba(200,235,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  R.sparkle = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
    size: 0.07, map: sparkTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
  }));
  scene.add(R.sparkle);

  // ---- スリッパ ----
  const slippers = new THREE.Group();
  const sMat = std({ color: 0x9c6b8e, roughness: 0.9 });
  for (const sx of [-0.07, 0.07]) {
    const sole = B(0.1, 0.025, 0.26, std({ color: 0xe8dccb }), sx, 0, 0, slippers);
    sole.rotation.y = sx * 0.6;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.12, 16, 1, true, -Math.PI / 2, Math.PI), sMat);
    top.rotation.set(Math.PI / 2, 0, 0);
    top.position.set(sx, 0.025, -0.06);
    top.castShadow = true;
    slippers.add(top);
  }
  slippers.position.set(2.12, 0, 2.85); // 窓ぎわの奥
  slippers.rotation.y = 0.5;
  scene.add(slippers);
  R.slippers = slippers;

  // ---- 天井照明（リビング） ----
  const ceilLamp = new THREE.Group();
  cyl(0.3, 0.3, 0.03, M.white, 0, 0, 0, ceilLamp, 32, { cast: false });
  const diffuser = new THREE.Mesh(new THREE.SphereGeometry(0.29, 32, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.lampOn.clone());
  diffuser.scale.y = 0.18;
  ceilLamp.add(diffuser);
  ceilLamp.position.set(0, 2.37, 3);
  scene.add(ceilLamp);
  R.livingLampMat = diffuser.material;

  // ---- 観葉植物 ----
  const plant = new THREE.Group();
  plant.position.set(-2.0, 0, 0.45);
  scene.add(plant);
  cyl(0.15, 0.12, 0.34, M.pot, 0, 0, 0, plant, 20);
  cyl(0.14, 0.14, 0.01, std({ color: 0x3a2a1c }), 0, 0.32, 0, plant, 20, { cast: false });
  const leafGeo = new THREE.SphereGeometry(0.09, 10, 6);
  leafGeo.scale(0.45, 0.08, 1.4);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const l = new THREE.Mesh(leafGeo, M.leaf);
    const hgt = 0.45 + (i % 4) * 0.12;
    l.position.set(Math.cos(a) * 0.12, hgt, Math.sin(a) * 0.12);
    l.rotation.set(0.5 + (i % 3) * 0.2, -a + Math.PI / 2, 0);
    l.castShadow = true;
    plant.add(l);
    cyl(0.005, 0.006, hgt - 0.32, M.leaf, Math.cos(a) * 0.06, 0.32, Math.sin(a) * 0.06, plant, 4);
  }

  // ---- 壁時計（前の壁） ----
  const clock = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 32), M.woodMid);
  face.rotation.x = Math.PI / 2;
  clock.add(face);
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.14, 32), M.white);
  dial.position.z = 0.016;
  clock.add(dial);
  for (let i = 0; i < 12; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.008, i % 3 === 0 ? 0.03 : 0.015, 0.002), M.black);
    const a = (i / 12) * Math.PI * 2;
    t.position.set(Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0.018);
    t.rotation.z = -a;
    clock.add(t);
  }
  const hh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.003), M.black);
  hh.geometry.translate(0, 0.035, 0);
  hh.rotation.z = -2.1;
  hh.position.z = 0.02;
  const mh = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.11, 0.003), M.black);
  mh.geometry.translate(0, 0.055, 0);
  mh.rotation.z = 0.6;
  mh.position.z = 0.022;
  clock.add(hh, mh);
  clock.position.set(-1.5, 1.85, 0.02);
  scene.add(clock);
  R.clock = clock;

  // ---- 額縁（右の壁） ----
  const frame = new THREE.Group();
  B(0.03, 0.45, 0.6, M.woodDark, 0, -0.225, 0, frame);
  const pic = plane(0.52, 0.37, std({ map: TX.pictureTexture(2), roughness: 0.5 }), frame);
  pic.rotation.y = -Math.PI / 2;
  pic.position.x = -0.016;
  frame.position.set(2.385, 1.55, 4.3);
  scene.add(frame);
  R.frame = frame;
}

function roomDoor(x, z, side) {
  // side: 1 = 左の壁（+x 向き）, -1 = 右の壁（-x 向き）
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  scene.add(g);
  // ローカル：+z が廊下側、x が幅方向
  BB(M.trim, -0.42, -0.38, 0, 2.05, -0.01, 0.025, g);
  BB(M.trim, 0.38, 0.42, 0, 2.05, -0.01, 0.025, g);
  BB(M.trim, -0.42, 0.42, 2.01, 2.05, -0.01, 0.025, g);
  BB(M.roomDoor, -0.38, 0.38, 0, 2.01, -0.01, 0.012, g);
  // パネル装飾
  BB(M.trim, -0.3, 0.3, 1.1, 1.85, 0.012, 0.018, g, { cast: false });
  BB(M.trim, -0.3, 0.3, 0.15, 0.9, 0.012, 0.018, g, { cast: false });
  leverHandle(g, 0.3, 0.95, 0.018, 1);
}

function buildHallway() {
  roomDoor(-0.64, -1.55, 1);
  roomDoor(0.64, -3.25, -1);
  // 廊下の小さな額
  const f = new THREE.Group();
  B(0.32, 0.4, 0.025, M.woodLight, 0, -0.2, 0, f);
  const p = plane(0.26, 0.34, std({ map: TX.pictureTexture(5) }), f);
  p.position.z = 0.014;
  f.position.set(0.635, 1.7, -0.95);
  f.rotation.y = -Math.PI / 2;
  scene.add(f);
  // 廊下の天井照明
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.lampOn.clone());
  dome.scale.y = 0.5;
  dome.position.set(0, 2.4, -2.4);
  scene.add(dome);
  R.hallLampMat = dome.material;

  // ---- 段ボール・荷物（ハザード3） ----
  const cb = [1, 2, 3].map((s) => std({ map: TX.cardboardTexture(s), roughness: 0.9 }));
  // ジグザグに置かれた荷物（明かりがあれば、よけて通れる）
  const boxA = B(0.46, 0.36, 0.42, cb[0], -0.4, 0, -2.05);
  const boxB = B(0.38, 0.28, 0.34, cb[1], -0.4, 0.36, -2.07);
  boxB.rotation.y = 0.08;
  const boxC = B(0.42, 0.3, 0.36, cb[2], 0.38, 0, -3.0);
  boxC.rotation.y = -0.06;
  // 紙袋
  const bag = new THREE.Group();
  B(0.28, 0.32, 0.14, std({ color: 0xb08a5a, roughness: 0.95 }), 0, 0, 0, bag);
  const hgeo = new THREE.TorusGeometry(0.06, 0.006, 6, 12, Math.PI);
  for (const hz of [-0.04, 0.04]) {
    const h = new THREE.Mesh(hgeo, std({ color: 0x8a6a40 }));
    h.position.set(0, 0.32, hz);
    bag.add(h);
  }
  bag.position.set(-0.45, 0, -3.9);
  bag.rotation.y = Math.PI / 2;
  scene.add(bag);
  R.boxes = [boxA, boxB, boxC, bag];
  // 当たり判定（x1, x2, z1, z2）
  R.boxObst = [[-0.63, -0.17, -2.26, -1.84], [-0.61, -0.23, -1.77, -1.43], [0.17, 0.59, -3.18, -2.82], [-0.53, -0.37, -4.04, -3.76]];
}

function buildGenkan() {
  const Y = GENKAN_Y;
  // ---- 靴箱 ----
  const cab = new THREE.Group();
  cab.position.set(0.775, Y, -5.72);
  scene.add(cab);
  B(0.35, 0.92, 1.24, M.woodLight, 0, 0.1, 0, cab);
  B(0.33, 0.1, 1.2, M.black, 0.005, 0, 0, cab, { cast: false });
  B(0.37, 0.03, 1.27, M.woodMid, -0.01, 1.02, 0, cab);
  for (const dz of [-0.41, 0, 0.41]) {
    BB(M.woodLight, -0.182, -0.175, 0.12, 1.0, dz - 0.2, dz + 0.2, cab, { cast: false });
    BB(M.darkMetal, -0.195, -0.182, 0.86, 0.94, dz + 0.15, dz + 0.165, cab);
  }
  const topY = Y + 1.05;
  // 靴箱の上の小物
  const vase = new THREE.Group();
  const lathe = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0), new THREE.Vector2(0.05, 0), new THREE.Vector2(0.075, 0.06),
    new THREE.Vector2(0.06, 0.16), new THREE.Vector2(0.03, 0.22), new THREE.Vector2(0.038, 0.25),
  ], 20);
  const vm = new THREE.Mesh(lathe, std({ color: 0x3f6f8f, roughness: 0.2, metalness: 0.1 }));
  vm.castShadow = true;
  vase.add(vm);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    const stem = cyl(0.004, 0.004, 0.24, M.leaf, Math.cos(a) * 0.015, 0.2, Math.sin(a) * 0.015, vase, 4);
    stem.rotation.set(Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), std({ color: [0xf2c14e, 0xe86f68, 0xf7f0e6][i % 3] }));
    fl.position.set(Math.cos(a) * 0.07, 0.44, Math.sin(a) * 0.07);
    fl.castShadow = true;
    vase.add(fl);
  }
  vase.position.set(0.76, topY, -5.3);
  scene.add(vase);
  const photo = new THREE.Group();
  B(0.02, 0.18, 0.14, M.woodDark, 0, 0, 0, photo);
  const pp = plane(0.11, 0.14, std({ map: TX.pictureTexture(8) }), photo);
  pp.rotation.y = -Math.PI / 2;
  pp.position.set(-0.011, 0.09, 0);
  photo.position.set(0.82, topY, -5.75);
  photo.rotation.z = 0.12;
  scene.add(photo);
  const daruma = new THREE.Group();
  const db = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), std({ color: 0xc0392b, roughness: 0.35 }));
  db.scale.y = 1.15;
  db.position.y = 0.065;
  db.castShadow = true;
  daruma.add(db);
  const dface = new THREE.Mesh(new THREE.CircleGeometry(0.035, 16), std({ color: 0xf5e6d0 }));
  dface.position.set(-0.058, 0.08, 0);
  dface.rotation.y = -Math.PI / 2;
  daruma.add(dface);
  daruma.position.set(0.76, topY, -6.05);
  scene.add(daruma);
  const tray = B(0.12, 0.02, 0.16, M.woodDark, 0.72, topY, -5.55);
  R.cabItems = [vase, photo, daruma, tray];
  R.vase = vase;
  R.daruma = daruma;
  R.photo = photo;

  // ---- 玄関の高い飾り棚（頭上の小物） ----
  const ws = new THREE.Group();
  BB(M.woodMid, -0.95, -0.72, 1.55, 1.58, -5.6, -5.15, ws);
  BB(M.darkMetal, -0.95, -0.93, 1.45, 1.55, -5.55, -5.53, ws);
  BB(M.darkMetal, -0.95, -0.93, 1.45, 1.55, -5.22, -5.2, ws);
  scene.add(ws);
  const hbox = new THREE.Group();
  B(0.2, 0.16, 0.24, std({ map: TX.cardboardTexture(6), roughness: 0.9 }), 0, 0, 0, hbox);
  hbox.position.set(-0.83, 1.58, -5.27);
  scene.add(hbox);
  const radio = new THREE.Group();
  B(0.12, 0.12, 0.2, std({ color: 0xc8553d, roughness: 0.5 }), 0, 0, 0, radio);
  cyl(0.035, 0.035, 0.01, M.black, 0, 0.12, 0.04, radio, 12);
  radio.position.set(-0.8, 1.58, -5.5);
  scene.add(radio);
  R.highItems = [vase, daruma, photo, hbox, radio];

  // ---- 壁掛けの鏡 ----
  const mirror = new THREE.Group();
  B(0.03, 0.75, 0.5, M.woodDark, 0, -0.75, 0, mirror);
  const glass = plane(0.44, 0.69, std({ color: 0x8c9ea6, roughness: 0.12, metalness: 0.35, emissive: 0x1c2428 }), mirror);
  glass.rotation.y = Math.PI / 2;
  glass.position.set(0.016, -0.375, 0);
  // 吊りひも
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.2), M.black);
  cord.position.set(0, 0.08, 0);
  cord.rotation.x = 0.0;
  mirror.add(cord);
  mirror.position.set(-0.93, 1.6, -5.85);
  scene.add(mirror);
  R.mirror = mirror;

  // ---- 吊り下げ照明（ペンダントライト） ----
  const pend = new THREE.Group();
  pend.position.set(0, 2.4, -5.0);
  scene.add(pend);
  const pcord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.6, 6), M.black);
  pcord.position.y = -0.3;
  pend.add(pcord);
  const shadeGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.03, 0), new THREE.Vector2(0.06, -0.02), new THREE.Vector2(0.15, -0.16), new THREE.Vector2(0.17, -0.2),
  ], 28);
  const shade = new THREE.Mesh(shadeGeo, M.shadeFabric);
  shade.position.y = -0.6;
  shade.castShadow = true;
  pend.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), M.lampOn.clone());
  bulb.position.y = -0.72;
  pend.add(bulb);
  B(0.1, 0.02, 0.1, M.white, 0, 2.38, -5.0, scene, { cast: false });
  R.pendant = pend;
  R.pendBulbMat = bulb.material;

  // ---- 玄関ドア ----
  BB(M.woodDark, -0.5, -0.45, Y, 1.9, -6.62, -6.55);
  BB(M.woodDark, 0.45, 0.5, Y, 1.9, -6.62, -6.55);
  BB(M.woodDark, -0.5, 0.5, 1.85, 1.9, -6.62, -6.55);
  const door = new THREE.Group();
  door.position.set(-0.45, Y, -6.62);
  scene.add(door);
  // ローカル x: 0..0.9
  const leaf = new THREE.Group();
  door.add(leaf);
  BB(M.door, 0, 0.9, 0, 2.05, -0.025, 0.025, leaf);
  // 縦長のくもりガラス
  BB(M.frosted, 0.12, 0.24, 0.45, 1.75, 0.02, 0.03, leaf, { cast: false });
  BB(M.darkMetal, 0.11, 0.25, 0.44, 0.45, 0.02, 0.034, leaf, { cast: false });
  BB(M.darkMetal, 0.11, 0.25, 1.75, 1.76, 0.02, 0.034, leaf, { cast: false });
  // 横の溝（デザイン）
  for (const gy of [0.4, 0.8, 1.2, 1.6]) BB(M.woodDark, 0.32, 0.86, gy, gy + 0.012, 0.024, 0.028, leaf, { cast: false });
  R.doorHandle = leverHandle(leaf, 0.8, 0.95, 0.025, 1, M.darkMetal);
  // サムターン・ドアスコープ・ドアチェーン
  const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 16), M.darkMetal);
  thumb.rotation.x = Math.PI / 2;
  thumb.position.set(0.8, 1.2, 0.03);
  leaf.add(thumb);
  B(0.008, 0.04, 0.012, M.darkMetal, 0.8, 1.18, 0.04, leaf);
  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.015, 12), M.metal);
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0.55, 1.45, 0.03);
  leaf.add(scope);
  for (let i = 0; i < 6; i++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.0025, 4, 8), M.metal);
    link.position.set(0.62 + i * 0.016, 1.3 - Math.sin((i / 5) * Math.PI) * 0.04, 0.035);
    link.rotation.y = i % 2 ? Math.PI / 2 : 0;
    leaf.add(link);
  }
  R.door = door;
  // 非常口風の「EXIT／げんかん」サインと緑の目印（停電中も光る）
  const sc2 = document.createElement("canvas");
  sc2.width = 512;
  sc2.height = 192;
  const sx2 = sc2.getContext("2d");
  sx2.fillStyle = "#11a84e";
  sx2.fillRect(0, 0, 512, 192);
  sx2.strokeStyle = "#fff";
  sx2.lineWidth = 10;
  sx2.strokeRect(8, 8, 496, 176);
  sx2.fillStyle = "#fff";
  sx2.textAlign = "center";
  sx2.textBaseline = "middle";
  drawIcon(sx2, "exit", 118, 80, 84, "#fff", 2.6);
  sx2.font = "bold 92px 'Noto Sans JP', sans-serif";
  sx2.fillText("EXIT", 300, 82);
  sx2.font = "bold 46px 'Noto Sans JP', sans-serif";
  sx2.fillText("非常口・玄関", 256, 152);
  const stx = new THREE.CanvasTexture(sc2);
  stx.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.25), new THREE.MeshBasicMaterial({ map: stx, fog: false }));
  sign.position.set(0, 2.12, -6.595);
  scene.add(sign);
  R.exitSign = sign;
  const glow = new THREE.MeshBasicMaterial({ color: 0x35e07a, fog: false });
  for (const gx of [-0.53, 0.53]) BB(glow, gx - 0.012, gx + 0.012, Y + 0.05, 1.88, -6.6, -6.585, scene, { cast: false });
  // 床の矢印（ドアへ）
  const arrowC = document.createElement("canvas");
  arrowC.width = arrowC.height = 128;
  const ax = arrowC.getContext("2d");
  ax.fillStyle = "rgba(53,224,122,0.9)";
  ax.beginPath();
  ax.moveTo(64, 8); ax.lineTo(116, 64); ax.lineTo(84, 64); ax.lineTo(84, 120); ax.lineTo(44, 120); ax.lineTo(44, 64); ax.lineTo(12, 64);
  ax.closePath();
  ax.fill();
  const atx = new THREE.CanvasTexture(arrowC);
  const arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.35), new THREE.MeshBasicMaterial({ map: atx, transparent: true, depthWrite: false, fog: false }));
  arrow.rotation.x = -Math.PI / 2;
  arrow.position.set(0, Y + 0.006, -5.75);
  scene.add(arrow);

  // 玄関の外（ドアが開くと見える）
  floorPlane(-2, 2, -10, -6.62, Y - 0.05, new THREE.MeshBasicMaterial({ color: 0xb8b0a5, fog: false }), 1);
  const outDoor = plane(8, 4, new THREE.MeshBasicMaterial({ map: TX.outsideTexture(), fog: false }));
  outDoor.position.set(0, 1.2, -9.5);

  // ---- 傘立て ----
  const us = new THREE.Group();
  const usBody = new THREE.Group();
  us.add(usBody);
  cyl(0.11, 0.1, 0.42, std({ color: 0x5c6e7a, roughness: 0.35, metalness: 0.5 }), 0, 0, 0, usBody, 20, { open: true });
  cyl(0.1, 0.1, 0.01, M.rubber, 0, 0, 0, usBody, 20);
  const umbCols = [0x1f3b57, 0xb23a48, 0x2d6a4f];
  umbCols.forEach((c, i) => {
    const u = new THREE.Group();
    const a = (i / 3) * Math.PI * 2;
    cyl(0.03, 0.006, 0.75, std({ color: c, roughness: 0.6 }), 0, 0.05, 0, u, 10);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 12, Math.PI), M.woodDark);
    hook.position.set(0.035, 0.85, 0);
    hook.rotation.z = Math.PI;
    u.add(hook);
    cyl(0.008, 0.008, 0.07, M.woodDark, 0, 0.8, 0, u, 8);
    u.position.set(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04);
    u.rotation.set(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12);
    usBody.add(u);
  });
  us.position.set(-0.75, Y, -6.38);
  scene.add(us);
  R.umbrella = us;

  // ---- 収納ケース ----
  const sc = new THREE.Group();
  B(0.42, 0.55, 0.36, M.white, 0, 0, 0, sc);
  for (let i = 0; i < 3; i++) {
    BB(M.plasticClear, -0.2, 0.2, 0.03 + i * 0.175, 0.19 + i * 0.175, 0.18, 0.186, sc, { cast: false });
    BB(M.white, -0.06, 0.06, 0.15 + i * 0.175, 0.17 + i * 0.175, 0.186, 0.196, sc, { cast: false });
  }
  sc.position.set(-0.68, Y, -5.85);
  sc.rotation.y = Math.PI / 2;
  scene.add(sc);
  R.storage = sc;

  // ---- 靴（たたきの上） ----
  const shoeMat = [std({ color: 0xf0f0f0 }), std({ color: 0x3b3b3b })];
  [[0.2, -5.3, 0.2, 0], [0.32, -5.34, -0.1, 0], [-0.35, -5.4, 0.5, 1], [-0.22, -5.45, 0.4, 1]].forEach(([x, z, r, m]) => {
    const s = new THREE.Group();
    B(0.1, 0.035, 0.26, M.rubber, 0, 0, 0, s);
    B(0.09, 0.06, 0.2, shoeMat[m], 0, 0.035, 0.02, s);
    s.position.set(x, Y, z);
    s.rotation.y = r;
    scene.add(s);
  });
}

/* ---------------------------------------------------------
 * ライト
 * --------------------------------------------------------- */
const L = {};
/* ---------------------------------------------------------
 * 仕上げのディテール：接地影・壁際の陰影（簡易AO）・廻り縁
 * --------------------------------------------------------- */
function contactShadow(x, z, w, d, y = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.contact);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y + 0.004, z);
  m.renderOrder = 1;
  scene.add(m);
  return m;
}
function flipV(geo) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  uv.needsUpdate = true;
}
/** 壁際の陰影：(x1,z1)→(x2,z2) の壁に沿って、内向き法線 (nx,nz) 側へ帯を貼る */
function aoStrip(x1, z1, x2, z2, nx, nz, y0, top = false, h = 0.32) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  // 壁面（縦）の帯
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(len, h), M.ao);
  wall.position.set((x1 + x2) / 2 + nx * 0.003, top ? y0 - h / 2 : y0 + h / 2, (z1 + z2) / 2 + nz * 0.003);
  wall.rotation.y = Math.atan2(nx, nz);
  if (!top) flipV(wall.geometry); // 下（床側）が濃くなるように
  scene.add(wall);
  // 床（または天井）側の帯
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(len, h * 0.8), M.ao);
  fl.rotation.order = "YXZ";
  fl.rotation.y = Math.atan2(nx, nz);
  fl.rotation.x = top ? Math.PI / 2 : -Math.PI / 2;
  fl.position.set((x1 + x2) / 2 + nx * h * 0.4, top ? y0 - 0.003 : y0 + 0.003, (z1 + z2) / 2 + nz * h * 0.4);
  if (top) flipV(fl.geometry); // 壁側が濃くなるように
  scene.add(fl);
}
function buildDetails() {
  // 家具の接地影
  contactShadow(0.7, 5.6, 2.5, 1.1);
  contactShadow(0.8, 4.4, 1.25, 0.85);
  contactShadow(-2.12, 4.6, 0.7, 1.9);
  contactShadow(-2.2, 2.6, 0.7, 1.2);
  contactShadow(-2.0, 0.45, 0.55, 0.55);
  contactShadow(0.78, -5.72, 0.55, 1.45, GENKAN_Y);
  contactShadow(2.0, 1.5, 0.5, 2.0); // 窓下
  // 壁際の陰影（床側）
  const A = [
    [-2.4, 0, -2.4, 6, 1, 0], [-2.4, 6, 2.4, 6, 0, -1], [2.4, 6, 2.4, 2.42, -1, 0], [2.4, 0.58, 2.4, 0, -1, 0],
    [-2.4, 0, -0.65, 0, 0, 1], [0.65, 0, 2.4, 0, 0, 1],
    [-0.65, 0, -0.65, STEP_Z, 1, 0], [0.65, 0, 0.65, STEP_Z, -1, 0],
  ];
  for (const [x1, z1, x2, z2, nx, nz] of A) aoStrip(x1, z1, x2, z2, nx, nz, 0);
  for (const [x1, z1, x2, z2, nx, nz] of [[-0.95, STEP_Z, -0.95, -6.6, 1, 0], [0.95, STEP_Z, 0.95, -6.6, -1, 0], [-0.95, -6.6, 0.95, -6.6, 0, 1]]) {
    aoStrip(x1, z1, x2, z2, nx, nz, GENKAN_Y);
  }
  // 天井側の陰影
  for (const [x1, z1, x2, z2, nx, nz] of [...A, [-0.95, STEP_Z, -0.95, -6.6, 1, 0], [0.95, STEP_Z, 0.95, -6.6, -1, 0]]) {
    aoStrip(x1, z1, x2, z2, nx, nz, 2.4, true, 0.22);
  }
  // 廊下・玄関の廻り縁
  BB(M.trim, -0.65, -0.625, 2.37, 2.4, STEP_Z, 0, scene, { cast: false });
  BB(M.trim, 0.625, 0.65, 2.37, 2.4, STEP_Z, 0, scene, { cast: false });
  BB(M.trim, -0.95, -0.925, 2.37, 2.4, -6.6, STEP_Z, scene, { cast: false });
  BB(M.trim, 0.925, 0.95, 2.37, 2.4, -6.6, STEP_Z, scene, { cast: false });
  BB(M.trim, -2.4, 2.4, 2.37, 2.4, 5.975, 6, scene, { cast: false });
}

function buildLights() {
  // 窓からの自然光（やや寒色）＋天井照明（暖色）の組み合わせ
  L.hemi = new THREE.HemisphereLight(0xe6eef8, 0x8c7a66, 0.6);
  scene.add(L.hemi);

  L.living = new THREE.SpotLight(0xffd6a0, 30, 0, 1.2, 0.75, 2);
  L.living.position.set(0, 2.34, 3);
  L.living.target.position.set(0, 0, 3);
  L.living.castShadow = true;
  L.living.shadow.mapSize.set(1024, 1024);
  L.living.shadow.bias = -0.0004;
  L.living.shadow.normalBias = 0.02;
  L.living.shadow.camera.near = 0.2;
  L.living.shadow.camera.far = 8;
  scene.add(L.living, L.living.target);

  L.sun = new THREE.DirectionalLight(0xe8f0ff, 1.9);
  L.sun.position.set(7, 3.4, 0.6);
  L.sun.target.position.set(0, 0, 1.9);
  L.sun.castShadow = true;
  L.sun.shadow.mapSize.set(1024, 1024);
  Object.assign(L.sun.shadow.camera, { left: -3.5, right: 3.5, top: 3, bottom: -3, near: 2, far: 14 });
  L.sun.shadow.bias = -0.0006;
  L.sun.shadow.normalBias = 0.03;
  scene.add(L.sun, L.sun.target);

  // 天井・壁上部を照らす補助光（照明器具からの拡散光）
  L.livingFill = new THREE.PointLight(0xffdfb4, 4.2, 0, 2);
  L.livingFill.position.set(0, 2.0, 3);
  scene.add(L.livingFill);
  L.hallFill = new THREE.PointLight(0xffe2bc, 1.6, 0, 2);
  L.hallFill.position.set(0, 2.1, -2.4);
  scene.add(L.hallFill);

  L.hall = new THREE.SpotLight(0xffdcae, 16, 0, 1.25, 0.8, 2);
  L.hall.position.set(0, 2.34, -2.4);
  L.hall.target.position.set(0, 0, -2.5);
  L.hall.castShadow = !LOW_POWER;
  L.hall.shadow.mapSize.set(512, 512);
  L.hall.shadow.bias = -0.0005;
  scene.add(L.hall, L.hall.target);

  L.genkan = new THREE.PointLight(0xffd29a, 3.2, 0, 2);
  L.genkan.position.set(0, 1.62, -5.05);
  scene.add(L.genkan);

  L.doorGlow = new THREE.PointLight(0xd6e4ff, 0.6, 0, 2);
  L.doorGlow.position.set(0, 1.2, -6.35);
  scene.add(L.doorGlow);

  L.outside = new THREE.PointLight(0xfff4de, 0, 0, 1.4);
  L.outside.position.set(0, 1.8, -7.4);
  scene.add(L.outside);

  // 懐中電灯（カメラに追従）
  L.flash = new THREE.SpotLight(0xfff6e0, 0, 12, 0.48, 0.5, 1.4);
  L.flash.position.set(0.12, -0.2, 0.05);
  L.flash.target.position.set(0, -0.55, -2);
  camera.add(L.flash, L.flash.target);

  // 足元センサーライト（第3部で対策済みのとき点灯）。ライト数を一定に保つため常に作っておく
  L.sensors = [-1.2, -2.4, -3.6, -4.6].map((z, i) => {
    const pl = new THREE.PointLight(0xfff0d0, 0, 3.2, 1.6);
    pl.position.set(i % 2 ? 0.45 : -0.45, 0.35, z);
    scene.add(pl);
    return pl;
  });

  L.base = { hemi: 0.6, living: 30, sun: 1.9, hall: 16, genkan: 3.2 };
}

/** 明るさ（0〜1）を照明に反映 */
const lightLevel = { living: 1, hall: 1, genkan: 1, hemi: 1 };
function applyLights() {
  L.living.intensity = L.base.living * lightLevel.living;
  L.livingFill.intensity = 4.2 * lightLevel.living;
  M.ceiling.emissiveIntensity = Math.max(lightLevel.living, lightLevel.hall) * 0.9;
  // 停電時は環境光（映り込み）も落とし、懐中電灯・センサーライトが映えるように
  const envK = 0.12 + 0.88 * Math.min(1, lightLevel.hemi);
  for (const m of ENV_MATS) m.envMapIntensity = m.userData.envBase * envK;
  L.hallFill.intensity = 1.6 * lightLevel.hall;
  L.hall.intensity = L.base.hall * lightLevel.hall;
  L.genkan.intensity = L.base.genkan * lightLevel.genkan;
  L.hemi.intensity = L.base.hemi * lightLevel.hemi;
  R.livingLampMat.emissiveIntensity = 1.6 * lightLevel.living;
  R.livingLampMat.color.setScalar(0.35 + 0.65 * lightLevel.living);
  R.hallLampMat.emissiveIntensity = 1.6 * lightLevel.hall;
  R.hallLampMat.color.setScalar(0.35 + 0.65 * lightLevel.hall);
  R.pendBulbMat.emissiveIntensity = 1.6 * lightLevel.genkan;
  M.shadeFabric.emissiveIntensity = 0.5 * lightLevel.genkan;
}

/* ---------------------------------------------------------
 * 時間・トゥイーン・落下物
 * --------------------------------------------------------- */
const tweens = [];
const ease = {
  linear: (k) => k,
  inOut: (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  out: (k) => 1 - Math.pow(1 - k, 3),
  in: (k) => k * k * k,
};
function tween(dur, fn, e = ease.inOut) {
  return new Promise((res) => tweens.push({ t: 0, dur: Math.max(0.0001, dur), fn, e, res }));
}
// 待ち時間だけのトゥイーン（見た目は動かない＝影の再計算はいらない）
const wait = (sec) => new Promise((res) => tweens.push({ t: 0, dur: Math.max(0.0001, sec), fn: () => {}, e: ease.linear, res, idle: true }));

const fallers = [];
function drop(obj, { vel, ang = new THREE.Vector3(), floorY = 0, restY = 0.02, restQuat = null, onLand = null, bounce = 0.25, sound = "tap" }) {
  if (obj.parent !== scene) scene.attach(obj);
  fallers.push({ obj, vel: vel.clone(), ang: ang.clone(), floorY, restY, restQuat, onLand, bounce, sound, landed: false, settle: null });
}
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
function updateFallers(dt) {
  for (let i = fallers.length - 1; i >= 0; i--) {
    const f = fallers[i];
    const o = f.obj;
    if (f.settle) {
      f.settle.t += dt / 0.25;
      const k = Math.min(1, f.settle.t);
      o.quaternion.slerpQuaternions(f.settle.q0, f.restQuat, ease.out(k));
      o.position.y = THREE.MathUtils.lerp(f.settle.y0, f.floorY + f.restY, k);
      if (k >= 1) fallers.splice(i, 1);
      continue;
    }
    f.vel.y -= 9.8 * dt;
    o.position.addScaledVector(f.vel, dt);
    _e.set(f.ang.x * dt, f.ang.y * dt, f.ang.z * dt);
    _q.setFromEuler(_e);
    o.quaternion.premultiply(_q);
    const minY = f.floorY + f.restY;
    if (o.position.y <= minY) {
      o.position.y = minY;
      if (!f.landed) {
        f.landed = true;
        if (f.sound === "tap") SND.playTap(0.12 + Math.random() * 0.15);
        if (f.onLand && f.onLand(o) === "remove") {
          fallers.splice(i, 1);
          continue;
        }
      }
      if (Math.abs(f.vel.y) > 1.0) {
        f.vel.y = -f.vel.y * f.bounce;
        f.vel.x *= 0.5;
        f.vel.z *= 0.5;
        f.ang.multiplyScalar(0.5);
      } else if (f.restQuat) {
        f.settle = { t: 0, q0: o.quaternion.clone(), y0: o.position.y };
      } else {
        fallers.splice(i, 1);
      }
    }
  }
}

/** 割れ物を砕く（破片をばらまく） */
function shatter(pos, color, count = 9, floorY = 0) {
  const mat = std({ color, roughness: 0.3 });
  for (let i = 0; i < count; i++) {
    const g = new THREE.TetrahedronGeometry(0.015 + Math.random() * 0.02);
    g.scale(1, 0.35, 1);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.position.copy(pos);
    m.position.y = floorY + 0.01;
    scene.add(m);
    const a = Math.random() * Math.PI * 2;
    const sp = 0.6 + Math.random() * 1.3;
    drop(m, {
      vel: new THREE.Vector3(Math.cos(a) * sp, 1 + Math.random() * 1.2, Math.sin(a) * sp),
      ang: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
      floorY, restY: 0.004, bounce: 0.2, sound: "none",
      restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * 6, 0)),
    });
  }
  SND.playShatter(0.3);
}

/* ---------------------------------------------------------
 * プレイヤー・カメラ
 * --------------------------------------------------------- */
const player = {
  x: -0.45, z: 4.85,
  yaw: 0, pitch: -0.05,
  view: "adult", eye: EYE.adult, crouch: 0, bob: 0, roll: 0,
};
let shake = 0; // 揺れの強さ 0〜1.2
let shakeTime = 0;
const phases = Array.from({ length: 8 }, () => Math.random() * 100);

function floorAt(z) {
  if (z > STEP_Z + 0.12) return 0;
  if (z < STEP_Z - 0.12) return GENKAN_Y;
  return THREE.MathUtils.lerp(GENKAN_Y, 0, (z - (STEP_Z - 0.12)) / 0.24);
}

function lookAngles(x, z, eyeY, tx, ty, tz) {
  const dx = tx - x;
  const dz = tz - z;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(ty - eyeY, Math.hypot(dx, dz));
  return { yaw, pitch: THREE.MathUtils.clamp(pitch, -1.2, 1.2) };
}
function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function turnTo(target, dur = 0.8) {
  const y0 = player.yaw;
  const p0 = player.pitch;
  const eyeY = floorAt(player.z) + EYE[player.view];
  const a = lookAngles(player.x, player.z, eyeY, ...target);
  const dy = angleDelta(y0, a.yaw);
  return tween(dur, (k) => {
    player.yaw = y0 + dy * k;
    player.pitch = p0 + (a.pitch - p0) * k;
  });
}

function updateCamera(dt) {
  const target = EYE[player.view] - player.crouch;
  player.eye += (target - player.eye) * Math.min(1, dt * 6);
  shakeTime += dt;
  const t = shakeTime;
  const s = shake;
  const ox = s * 0.06 * (Math.sin(t * 13.1 + phases[0]) * 0.6 + Math.sin(t * 29.7 + phases[1]) * 0.4);
  const oz = s * 0.06 * (Math.sin(t * 11.3 + phases[2]) * 0.6 + Math.sin(t * 23.9 + phases[3]) * 0.4);
  const oy = s * 0.025 * Math.sin(t * 17.7 + phases[4]);
  const bob = Math.sin(player.bob) * 0.022;
  camera.position.set(player.x + ox, floorAt(player.z) + player.eye + oy + bob, player.z + oz);
  camera.rotation.set(
    player.pitch + s * 0.03 * Math.sin(t * 15.3 + phases[5]),
    player.yaw + s * 0.03 * Math.sin(t * 12.1 + phases[6]),
    player.roll + s * 0.04 * Math.sin(t * 9.7 + phases[7]),
  );
}

/* 揺れに合わせて家具をガタガタさせる */
const wobblers = [];
function addWobble(obj, amp, axis = "z", freq = 9) {
  wobblers.push({ obj, amp, axis, freq, base: obj.rotation[axis], ph: Math.random() * 10 });
}
let pendSwing = { amp: 0, t: 0 };
function updateWobble(dt) {
  for (const w of wobblers) {
    if (w.disabled) continue;
    w.obj.rotation[w.axis] = w.base + Math.sin(shakeTime * w.freq + w.ph) * w.amp * shake;
  }
  pendSwing.t += dt;
  pendSwing.amp = Math.max(pendSwing.amp * Math.exp(-dt * 0.25), shake * 0.35);
  R.pendant.rotation.z = Math.sin(pendSwing.t * 3.4) * pendSwing.amp;
  R.pendant.rotation.x = Math.cos(pendSwing.t * 2.9) * pendSwing.amp * 0.6;
}

/* ---------------------------------------------------------
 * 当たり判定（歩ける範囲・家具）
 * --------------------------------------------------------- */
const AREAS = [
  [-2.4 + PR, 2.4 - PR, PR, 6 - PR], // リビング
  [-0.65 + PR, 0.65 - PR, STEP_Z - PR - 0.02, PR + 0.02], // 廊下
  [-0.95 + PR, 0.95 - PR, -6.42, STEP_Z - PR], // 玄関（土間）
];
const FURN = [
  [0.3, 1.3, 4.1, 4.7], // ローテーブル
  [-0.42, 1.82, 5.2, 6], // ソファ
  [-2.4, -1.94, 3.8, 5.4], // テレビ台
  [-2.4, -2.06, 2.14, 3.06], // 本棚
  [-2.17, -1.83, 0.28, 0.62], // 観葉植物
  [0.58, 0.95, -6.36, -5.08], // 靴箱
];
/** 動かせる箱（廊下の荷物）の当たり判定：[x1, x2, z1, z2, 箱の番号] */
function boxObstacles() {
  if (!R.boxObst || R.boxesGone) return [];
  // 地震前は上の段ボール（1番）は箱Aの上に積んであるので、床の当たり判定はなし
  return R.boxObst.map((b, i) => [...b, i]).filter((b) => !R.boxMoved[b[4]] && (isQuake() || b[4] !== 1));
}
function obstacles() {
  const list = FURN.slice();
  list.push(...boxObstacles());
  if ((world.part === 2 || isPractice()) && R.doorObst) list.push(...R.doorObst);
  return list;
}
/** その場所に立てない理由：null（立てる）| "area" | "furn" | "box" */
function blockedBy(x, z) {
  if (!AREAS.some(([x1, x2, z1, z2]) => x >= x1 && x <= x2 && z >= z1 && z <= z2)) return "area";
  for (const o of obstacles()) {
    const [x1, x2, z1, z2] = o;
    if (x > x1 - PR && x < x2 + PR && z > z1 - PR && z < z2 + PR) return o.length > 4 ? "box" : "furn";
  }
  return null;
}
const walkable = (x, z) => blockedBy(x, z) === null;
/** 点から箱（の手前）までの距離 */
function nearestBox(x, z) {
  let best = null;
  for (const b of boxObstacles()) {
    const dx = Math.max(b[0] - x, 0, x - b[1]);
    const dz = Math.max(b[2] - z, 0, z - b[3]);
    const d = Math.hypot(dx, dz);
    if (!best || d < best.d) best = { i: b[4], d };
  }
  return best;
}

/* ---------------------------------------------------------
 * ゲーム状態
 * --------------------------------------------------------- */
let state = "title"; // title | partintro | intro | play | action | dead | exit | clear | confirm
let gen = 0; // 世界を作り直すたびに増える（古い非同期処理を止める）
let timeScale = 1;
let startTime = 0;
let blackout = false;
const eq = { slippers: false, flashlight: false, cushion: false };
let run = { injuries: 0 }; // いま遊んでいるパートのケガ回数
let attempt = { picks: 0, dummy: false }; // 1回の挑戦で拾った数・ダミーを拾ったか
const held = []; // 持っているアイテム（古い順・最大2つ）
const MAX_HOLD = 2;
let elapsed = 0; // 避難開始からの経過（ゲーム内の秒）
let timerOn = false;
let aftershockDone = false;
let heartAcc = 0;
let headT = 0; // 落下物の予兆サイクル
let hintsShown = false; // 初回の操作ヒント（ページを開いてから1回だけ）
const remaining = () => Math.max(0, TIME_LIMIT - elapsed);
const REC_KEY = "kiken3d-rpg-v1";
function loadRec() {
  try {
    return JSON.parse(localStorage.getItem(REC_KEY)) || {};
  } catch {
    return {};
  }
}
function saveRec(patch) {
  const r = { ...loadRec(), ...patch };
  try {
    localStorage.setItem(REC_KEY, JSON.stringify(r));
  } catch {
    /* プライベートモードなど */
  }
  return r;
}

const anim = (animate, dur, fn, e) => {
  if (animate) return tween(dur, fn, e);
  fn(1);
  return Promise.resolve();
};

/* ---------------------------------------------------------
 * 事前対策（第2部で実行 → 第3部では最初から反映）
 * --------------------------------------------------------- */
const MEASURE_FX = {
  // 1) 本棚に転倒防止金具
  async shelf(animate) {
    const g = new THREE.Group();
    const mat = std({ color: 0xd9dde0, roughness: 0.25, metalness: 0.9, emissive: 0x334455, emissiveIntensity: 0.25 });
    for (const z of [-0.33, 0.33]) {
      const b = new THREE.Group();
      BB(mat, 0, 0.018, 0, 0.2, -0.04, 0.04, b); // 壁側
      BB(mat, 0, 0.2, -0.004, 0.012, -0.04, 0.04, b); // 天板側
      for (const [sx, sy] of [[0.019, 0.14], [0.13, 0.013]]) {
        const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 10), M.darkMetal);
        if (sy > 0.1) sc.rotation.z = Math.PI / 2;
        sc.position.set(sx, sy, 0);
        b.add(sc);
      }
      b.position.set(-2.4, 1.9, 2.6 + z);
      g.add(b);
      if (animate) b.scale.setScalar(0.001);
    }
    scene.add(g);
    R.brackets = g;
    for (const b of g.children) {
      if (animate) SND.playClick();
      await anim(animate, 0.35, (k) => b.scale.setScalar(Math.max(0.001, k)), ease.out);
    }
  },
  // 2) 窓に飛散防止フィルム＋スリッパを定位置へ
  async window(animate) {
    const c0 = R.glassMat.color.clone();
    const c1 = new THREE.Color(0x9fd6ee);
    await anim(animate, 0.9, (k) => {
      R.glassMat.color.lerpColors(c0, c1, k);
      R.glassMat.opacity = 0.16 + 0.2 * k;
    });
    // スリッパの定位置（ソファの横）に小さなマット
    const mat = floorPlane(-1.05, -0.65, 4.85, 5.15, 0.005, std({ color: 0x8fb8a8, roughness: 1 }), 1);
    R.slipperMat = mat;
    const s = R.slippers;
    const p0 = s.position.clone();
    const r0 = s.rotation.y;
    await anim(animate, 1.0, (k) => {
      s.position.set(p0.x + (-0.85 - p0.x) * k, Math.sin(k * Math.PI) * 0.5, p0.z + (5.0 - p0.z) * k);
      s.rotation.y = r0 + (Math.PI - r0) * k;
    });
  },
  // 3) 廊下の荷物を片づけ＋足元センサーライト
  async hall(animate) {
    R.boxesGone = true;
    for (const o of R.boxes) {
      const p0 = o.position.clone();
      if (animate) SND.playTap(0.2);
      await anim(animate, 0.4, (k) => {
        o.position.set(p0.x + (0.62 - p0.x) * k, p0.y + Math.sin(k * Math.PI) * 0.3, p0.z + (-3.25 - p0.z) * k);
        o.scale.setScalar(Math.max(0.001, 1 - k));
      });
      o.visible = false;
    }
    R.sensorMats = [];
    const fixtures = [];
    L.sensors.forEach((pl) => {
      const f = new THREE.Group();
      const side = pl.position.x < 0 ? -1 : 1;
      B(0.025, 0.1, 0.13, M.white, 0, -0.05, 0, f, { cast: false });
      const lm = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xffe6a8, emissiveIntensity: 0.25 });
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.05), lm);
      lens.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      lens.position.set(-side * 0.014, 0, 0);
      f.add(lens);
      f.position.set(side * 0.636, 0.32, pl.position.z);
      scene.add(f);
      R.sensorMats.push(lm);
      fixtures.push(f);
      if (animate) f.scale.setScalar(0.001);
    });
    for (const f of fixtures) {
      if (animate) SND.playClick();
      await anim(animate, 0.25, (k) => f.scale.setScalar(Math.max(0.001, k)), ease.out);
    }
  },
  // 4) 高い所の小物を低い位置へ
  async high(animate) {
    const Y = GENKAN_Y;
    const dest = [
      [R.vase, -0.82, Y, -5.2, 0],
      [R.daruma, -0.82, Y, -5.4, 0],
      [R.photo, -0.8, Y + 0.012, -5.6, Math.PI / 2],
      [R.highItems[3], 0.45, Y, -5.3, 0],
      [R.highItems[4], 0.45, Y + 0.16, -5.3, 0],
    ];
    for (const [o, x, y, z, rz] of dest) {
      const p0 = o.position.clone();
      const r0 = o.rotation.z;
      if (animate) SND.playTap(0.25);
      await anim(animate, 0.5, (k) => {
        o.position.set(p0.x + (x - p0.x) * k, p0.y + (y - p0.y) * k + Math.sin(k * Math.PI) * 0.15, p0.z + (z - p0.z) * k);
        o.rotation.z = r0 + (rz - r0) * k;
      });
    }
  },
  // 5) 玄関ドアの前を整理
  async door(animate) {
    R.doorObst = [];
    const us = R.umbrella;
    const sc = R.storage;
    const u0 = us.position.clone();
    if (animate) SND.playTap(0.3);
    await anim(animate, 0.7, (k) => {
      us.position.set(u0.x + (0.79 - u0.x) * k, GENKAN_Y + Math.sin(k * Math.PI) * 0.15, u0.z + (-6.48 - u0.z) * k);
    });
    const s0 = sc.position.clone();
    if (animate) SND.playTap(0.3);
    await anim(animate, 0.8, (k) => {
      sc.position.set(s0.x + (0 - s0.x) * k, GENKAN_Y + Math.sin(k * Math.PI) * 0.2, s0.z + (-4.6 - s0.z) * k);
      sc.scale.setScalar(Math.max(0.001, 1 - k));
    });
    sc.visible = false;
  },
};

/* 第2部：対策ポイント */
const MPOINT = {
  shelf: { at: [-1.6, 2.6], r: 1.35, marker: [-1.95, 2.3, 2.6], map: [-2.1, 2.6] },
  window: { at: [1.8, 1.5], r: 1.4, marker: [2.1, 1.75, 1.5], map: [2.1, 1.5] },
  hall: { at: [0, -2.4], r: 1.75, marker: [0, 1.05, -2.6], map: [0, -2.5] },
  high: { at: [0, -5.35], r: 1.0, marker: [-0.3, 1.95, -5.4], map: [0.55, -5.5] },
  door: { at: [0, -6.1], r: 0.75, marker: [-0.2, 1.15, -6.25], map: [-0.55, -6.25] },
};

/* ---------------------------------------------------------
 * マーカー（アイテム・対策ポイント）
 * --------------------------------------------------------- */
const markerTex = {};
function getTex(key, make) {
  if (!markerTex[key]) markerTex[key] = make();
  return markerTex[key];
}
const markers = []; // { sprite, follow?, base, kind, id }
function addMarker(tex, pos, { follow = null, dy = 0.35, kind, id, size = 0.26 } = {}) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.scale.setScalar(size);
  s.renderOrder = 10;
  if (pos) s.position.set(...pos);
  scene.add(s);
  const m = { sprite: s, follow, dy, kind, id, size };
  markers.push(m);
  return m;
}
function updateMarkers(t) {
  for (const m of markers) {
    if (m.follow) {
      const p = m.follow.getWorldPosition(new THREE.Vector3());
      m.sprite.position.set(p.x, p.y + m.dy + Math.sin(t * 3) * 0.03, p.z);
    }
    if (m.kind === "item") m.sprite.visible = m.follow.visible && (m.id === "dummy" ? !attempt.dummy : !eq[m.id]) && (state === "play" || state === "action");
    if (m.kind === "measure") {
      const done = has(m.id);
      m.sprite.material.map = done ? getTex("ok", TX.okMarkerTexture) : getTex("wrench", () => TX.iconMarkerTexture("wrench", "rgba(31, 78, 71, 0.95)"));
      m.sprite.scale.setScalar(done ? 0.17 : m.size + Math.sin(t * 4) * 0.025);
    }
  }
}

/* ---------------------------------------------------------
 * 3D空間の直接タップ：見えない当たり判定（ヒットボックス）と「今タップできる」リング
 * --------------------------------------------------------- */
const TAP_RANGE = 2.6; // そのまま実行できる距離（m）
const tapProxies = []; // { mesh, target: { type, id } }
const tapRings = []; // { sprite, target, base }
let shellCount = 0; // 壁・床などの建物（タップの遮へい判定用）
const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
function ringTexture() {
  return getTex("tap-ring", () => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(64, 64, 34, 64, 64, 62);
    g.addColorStop(0, "rgba(255,210,140,0)");
    g.addColorStop(0.55, "rgba(255,230,180,0.95)");
    g.addColorStop(0.75, "rgba(255,180,90,0.55)");
    g.addColorStop(1, "rgba(255,180,90,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}
/** 見た目よりひと回り大きい透明な当たり判定を作る */
function addProxy(target, geo, parent, pos, ringAt, ringSize = 0.5, ring = true) {
  const m = new THREE.Mesh(geo, proxyMat);
  m.position.set(...pos);
  (parent || scene).add(m);
  m.userData.tapTarget = target;
  tapProxies.push({ mesh: m, target });
  if (!ring) return;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(), transparent: true, depthWrite: false, depthTest: false, fog: false, opacity: 0 }));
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
    // アイテム（小さいので大きめの球）
    addProxy({ type: "item", id: "slippers" }, sphere(0.36), R.slippers, [0, 0.08, 0], null, 0.55);
    addProxy({ type: "item", id: "flashlight" }, sphere(0.32), R.flashlight, [0, 0, 0], null, 0.5);
    addProxy({ type: "item", id: "cushion" }, sphere(0.38), R.cushion, [0, 0, 0], null, 0.6);
    addProxy({ type: "dummy", id: "dummy" }, sphere(0.3), R.dummy, [0, 0.03, 0], null, 0.45);
    // 暗い廊下の荷物（箱ごと）
    R.boxes.forEach((o, i) => addProxy({ type: "box", id: i }, box(0.6, 0.6, 0.6), o, [0, 0.15, 0], null, 0.7));
    // 玄関ドア前の傘立て・荷物／玄関ドア
    addProxy({ type: "clear" }, box(1.5, 1.0, 0.7), null, [0, GENKAN_Y + 0.45, -6.2], [0, GENKAN_Y + 0.5, -6.15], 0.9);
  }
  if (isQuake() || isPractice()) {
    addProxy({ type: "door" }, box(1.0, 2.1, 0.2), null, [0, GENKAN_Y + 1.05, -6.55], [0.2, GENKAN_Y + 1.0, -6.45], 0.8);
  }
  if (world.part === 2) {
    const M2 = {
      shelf: [box(0.5, 2.0, 1.1), [-2.22, 1.0, 2.6]],
      window: [box(0.3, 1.9, 2.0), [2.32, 1.25, 1.5]],
      hall: [box(1.3, 1.0, 2.6), [0, 0.5, -2.8]],
      high: [box(0.4, 0.55, 0.65), [-0.8, GENKAN_Y + 1.85, -5.38]], // 壁の高い棚（靴箱の上は下で追加）
      door: [box(1.5, 1.1, 0.8), [-0.2, GENKAN_Y + 0.55, -6.05]],
    };
    for (const m of MEASURES) addProxy({ type: "measure", id: m.id }, M2[m.id][0], null, M2[m.id][1], MPOINT[m.id].marker, 0.7);
    // 高い所の小物：靴箱の上も（ドアの前をふさがないよう、靴箱の上だけの細い箱）
    addProxy({ type: "measure", id: "high" }, box(0.5, 0.6, 1.3), null, [0.75, GENKAN_Y + 1.25, -5.7], null, 0.7, false);
  }
}
/** その対象に、いま実行できるアクション（距離は問わない）。できないときは null */
function actionFor(t) {
  if (!t) return null;
  if (t.type === "item") return R[t.id] && R[t.id].visible && !eq[t.id] ? { type: "item", id: t.id } : null;
  if (t.type === "dummy") return R.dummy && R.dummy.visible && !attempt.dummy ? { type: "dummy", id: "dummy" } : null;
  if (t.type === "box") return hazardActive("hall") && !R.boxMoved[t.id] && R.boxes[t.id].visible ? { type: "box", id: t.id } : null;
  if (t.type === "clear") return isQuake() && !has("door") && !R.doorCleared ? { type: "clear" } : null;
  if (t.type === "door") return isPractice() || has("door") || R.doorCleared ? { type: "door" } : null;
  if (t.type === "measure") return world.part === 2 && !has(t.id) ? { type: "measure", id: t.id } : null;
  return null;
}
/** プレイヤーから対象までの水平距離 */
function targetDistance(t) {
  const p = tapProxies.find((q) => q.target.type === t.type && q.target.id === t.id);
  if (!p) return Infinity;
  const w = p.mesh.getWorldPosition(new THREE.Vector3());
  if (t.type === "measure") {
    const [mx2, mz2] = MPOINT[t.id].at;
    return Math.min(dist2(player.x, player.z, mx2, mz2), dist2(player.x, player.z, w.x, w.z));
  }
  return dist2(player.x, player.z, w.x, w.z);
}
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
/** 画面座標の先にある「タップできる対象」（壁の向こうは除く） */
function pickTarget(cx, cy) {
  const r = canvas.getBoundingClientRect();
  _ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  _ray.setFromCamera(_ndc, camera);
  _ray.far = 14;
  const hits = _ray.intersectObjects(tapProxies.map((p) => p.mesh), false);
  if (!hits.length) return null;
  // 建物（壁・床・天井）にさえぎられていないか
  const shell = scene.children.slice(0, shellCount).filter((o) => o.isMesh);
  const wall = _ray.intersectObjects(shell, false)[0];
  for (const h of hits) {
    if (wall && wall.distance < h.distance - 0.15) return null;
    return h.object.userData.tapTarget;
  }
  return null;
}
function ripple(x, y, far = false) {
  const d = document.createElement("span");
  d.className = "ripple" + (far ? " is-far" : "");
  d.style.left = `${x}px`;
  d.style.top = `${y}px`;
  $("ripples").appendChild(d);
  setTimeout(() => d.remove(), 650);
}
/** 3D画面のタップ */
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
/** 近くの操作できる対象を、ほんのり光るリングで知らせる */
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
 * 世界の作り直し（パート切り替え・リトライ）
 * --------------------------------------------------------- */
const SHARED_MATS = new Set([...Object.values(M), ...bookMats, ...spineMats]);
function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    const mats = c.material ? (Array.isArray(c.material) ? c.material : [c.material]) : [];
    for (const m of mats) {
      if (SHARED_MATS.has(m)) continue;
      for (const k of ["map", "bumpMap", "roughnessMap"]) {
        const t = m[k];
        if (t && !t.userData?.cached && !Object.values(markerTex).includes(t)) t.dispose();
      }
      m.dispose();
    }
    if (c.isLight && c.shadow && c.shadow.map) c.shadow.map.dispose();
  });
}

function resetWorld() {
  gen++;
  tweens.length = 0;
  fallers.length = 0;
  wobblers.length = 0;
  markers.length = 0;
  pendSwing = { amp: 0, t: 0 };
  shake = 0;
  shadowDirty = 4;
  timeScale = 1;
  blackout = false;
  SND.stopRumble();
  for (const o of [...scene.children]) {
    if (o === camera) continue;
    scene.remove(o);
    disposeTree(o);
  }
  for (const c of [...camera.children]) camera.remove(c);
  for (const k of Object.keys(R)) delete R[k];
  for (const k of Object.keys(L)) delete L[k];
  scene.fog.color.copy(FOG_DAY);
  scene.background.copy(FOG_DAY);
  Object.assign(lightLevel, { living: 1, hall: 1, genkan: 1, hemi: 1 });

  const before = scene.children.length;
  buildShell();
  shellCount = scene.children.length; // ここまでが建物（壁・床・天井）
  void before;
  buildLiving();
  buildHallway();
  buildGenkan();
  buildDetails();
  buildLights();
  applyLights();
  // 小さな物は影を落とさない（シャドウ計算の負荷を減らす）
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 0.09) o.castShadow = false;
  });
  R.doorObst = [[-0.86, -0.5, -6.06, -5.64], [-0.87, -0.63, -6.5, -6.26]]; // 第2部の収納ケース・傘立て
  R.doorCleared = false;
  R.headFell = false;
  R.boxMoved = [false, false, false, false];
  elapsed = 0;
  timerOn = false;
  aftershockDone = false;
  heartAcc = 0;
  headT = 0;
  attempt = { picks: 0, dummy: false };
  held.length = 0;
  scene.fog.near = 4.5;
  scene.fog.far = 15;
  $("smoke").style.opacity = 0;
  $("pulse").classList.remove("is-on");
  $("hud-timer").classList.remove("is-danger", "is-warn");
  $("telop").hidden = true;
  hideHints();
  // 落下物の予兆（パラパラ落ちるほこり）
  if (isQuake() && !has("high")) {
    const n = 60;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = -0.9 + Math.random() * 1.8;
      pos[i * 3 + 1] = Math.random() * 1.8;
      pos[i * 3 + 2] = -5.6 + Math.random() * 1.0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    R.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xd8cbb4, size: 0.035, transparent: true, opacity: 0, depthWrite: false }));
    scene.add(R.dust);
  }

  // 第3部：おとな編の対策を最初から反映
  if (world.part === 3) for (const m of MEASURES) if (has(m.id)) MEASURE_FX[m.id](false);

  Object.assign(eq, { slippers: false, flashlight: false, cushion: false });
  if (isQuake()) {
    for (const id of [...Object.keys(ITEMS), "dummy"]) {
      const icon = id === "dummy" ? DUMMY.icon : ITEMS[id].icon;
      addMarker(getTex("item-" + id, () => TX.iconMarkerTexture(icon, "rgba(228, 111, 46, 0.95)")), null, {
        follow: R[id], kind: "item", id, dy: id === "cushion" ? 0.32 : id === "dummy" ? 0.3 : 0.42, size: 0.24,
      });
    }
  } else if (world.part === 2) {
    for (const m of MEASURES) addMarker(null, MPOINT[m.id].marker, { kind: "measure", id: m.id, size: 0.3 });
  }
  if (isPractice()) R.doorCleared = true; // れんしゅう：ドアの前はすっきり
  practice = { moved: 0, looked: 0, hall: false };
  lastPractice = "";

  buildTapTargets();
  player.x = -0.45;
  player.z = 4.85;
  player.view = world.part === 2 ? "adult" : "child";
  player.eye = EYE[player.view];
  player.crouch = 0;
  player.roll = 0;
  player.bob = 0;
  const a = lookAngles(player.x, player.z, player.eye, 0.4, world.part === 2 ? 1.2 : 0.9, 2.0);
  player.yaw = a.yaw;
  player.pitch = a.pitch;
  $("fade").classList.remove("is-on");
  $("hurt").classList.remove("is-on");
  $("head-guard").hidden = true;
  lastAction = "";
  lastGuide = "";
}

/* ---------------------------------------------------------
 * UI
 * --------------------------------------------------------- */
const ui = {
  guide: $("guide"),
  toast: $("toast3d"),
  act: $("act"),
  actBtn: $("act-btn"),
};
let toastTimer = 0;
function toast(msg, good = false, ms = 2800) {
  const m = String(msg);
  ui.toast.innerHTML = (m.startsWith("[[i:") ? "" : svg(good ? "check" : "info")) + `<span>${furi(m)}</span>`;
  ui.toast.classList.toggle("is-good", good);
  ui.toast.classList.add("is-show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove("is-show"), ms);
}
let lastGuide = "";
/** HUD とガイドの実際の下端を CSS 変数に（画面幅で HUD が折り返しても重ならない） */
function layoutVars() {
  const root = document.documentElement.style;
  const hud = $("hud");
  const hb = hud.hidden ? 0 : hud.getBoundingClientRect().bottom;
  root.setProperty("--hud-b", `${Math.round(hb || 56)}px`);
  const dir = $("exit-dir");
  const db = dir.hidden ? hb : dir.getBoundingClientRect().bottom;
  root.setProperty("--dir-b", `${Math.round(Math.max(db, hb))}px`);
  const gb = ui.guide.hidden ? db + 4 : ui.guide.getBoundingClientRect().bottom;
  root.setProperty("--guide-b", `${Math.round(Math.max(gb, db, hb))}px`);
}

/* ---------------------------------------------------------
 * ミニマップ（右上の簡易間取り図）
 * --------------------------------------------------------- */
const mapCv = $("minimap");
const mapCtx = mapCv.getContext("2d");
const MAP = { s: 14, w: 80, h: 200, pad: 6, top: 16 };
function sizeMinimap() {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const sc = Math.max(7, Math.min(vw < 560 ? 10 : 15, (vh * 0.3) / 13, (vw * 0.17) / 4.8));
  MAP.s = sc;
  MAP.w = Math.round(4.8 * sc + MAP.pad * 2);
  MAP.h = Math.round(12.6 * sc + MAP.top + MAP.pad);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  mapCv.width = MAP.w * dpr;
  mapCv.height = MAP.h * dpr;
  mapCv.style.width = `${MAP.w}px`;
  mapCv.style.height = `${MAP.h}px`;
  mapCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  document.documentElement.style.setProperty("--map-w", `${MAP.w}px`);
  document.documentElement.style.setProperty("--map-h", `${MAP.h}px`);
  document.body.classList.toggle("is-narrow", vw < 760);
}
const mx = (x) => MAP.pad + (x + 2.4) * MAP.s;
const mz = (z) => MAP.top + (z + 6.6) * MAP.s;
function rectM(x1, x2, z1, z2) {
  mapCtx.fillRect(mx(x1), mz(z1), (x2 - x1) * MAP.s, (z2 - z1) * MAP.s);
  mapCtx.strokeRect(mx(x1), mz(z1), (x2 - x1) * MAP.s, (z2 - z1) * MAP.s);
}
function drawMinimap() {
  if (mapCv.hidden) return;
  const c = mapCtx;
  const S = MAP.s;
  c.clearRect(0, 0, MAP.w, MAP.h);
  c.fillStyle = "rgba(36, 28, 22, 0.72)";
  c.beginPath();
  if (c.roundRect) c.roundRect(0, 0, MAP.w, MAP.h, 10);
  else c.rect(0, 0, MAP.w, MAP.h); // 古い Safari（iPadOS 15 以前）向け
  c.fill();
  // 部屋
  c.lineWidth = 1.5;
  c.strokeStyle = "rgba(255,255,255,0.7)";
  c.fillStyle = "rgba(246, 233, 216, 0.22)";
  rectM(-2.4, 2.4, 0, 6);
  rectM(-0.65, 0.65, -5, 0);
  rectM(-0.95, 0.95, -6.6, -5);
  // 出入口（つながりを強調）
  c.fillStyle = "rgba(246, 233, 216, 0.22)";
  c.fillRect(mx(-0.62), mz(-0.1), 1.24 * S, 0.2 * S);
  // 玄関ドア（EXIT）
  c.fillStyle = "#35e07a";
  c.fillRect(mx(-0.45), mz(-6.6) - 3, 0.9 * S, 5);
  c.font = `bold ${Math.max(9, Math.round(S * 0.72))}px sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillText("EXIT", mx(0), mz(-6.6) - 5);
  // 部屋の名前
  if (S >= 9) {
    c.fillStyle = "rgba(255,255,255,0.75)";
    c.font = `bold ${Math.max(8, Math.round(S * 0.55))}px sans-serif`;
    c.fillText("リビング", mx(0), mz(3.2));
    c.fillText("げんかん", mx(0), mz(-5.7));
    c.save();
    c.translate(mx(0), mz(-2.5));
    c.rotate(-Math.PI / 2);
    c.fillText("ろうか", 0, 4);
    c.restore();
  }
  // 第2部：対策ポイント
  if (world.part === 2) {
    for (const m of MEASURES) {
      const [px, pz] = MPOINT[m.id].map;
      const done = has(m.id);
      c.beginPath();
      c.arc(mx(px), mz(pz), Math.max(4, S * 0.32), 0, Math.PI * 2);
      c.fillStyle = done ? "#2e9f7c" : "#e46f2e";
      c.fill();
      c.strokeStyle = "#fff";
      c.lineWidth = 1.5;
      c.stroke();
      drawIcon(c, done ? "check" : "wrench", mx(px), mz(pz), Math.max(6, S * 0.42), "#fff", 3);
    }
  }
  // プレイヤー（向きつき矢印）
  const px = mx(player.x);
  const pz = mz(player.z);
  c.save();
  c.translate(px, pz);
  c.rotate(-player.yaw);
  const r = Math.max(5, S * 0.45);
  c.beginPath();
  c.moveTo(0, -r * 1.3);
  c.lineTo(r * 0.85, r * 0.8);
  c.lineTo(0, r * 0.35);
  c.lineTo(-r * 0.85, r * 0.8);
  c.closePath();
  c.fillStyle = "#ffd36e";
  c.fill();
  c.strokeStyle = "#5a3200";
  c.lineWidth = 1.5;
  c.stroke();
  c.restore();
}

/* 玄関（EXIT）の方向ガイド */
let lastDir = "";
function updateExitDir() {
  const el = $("exit-dir");
  const show = (isQuake() || isPractice()) && (state === "play" || state === "action");
  if (!show) {
    if (!el.hidden) { el.hidden = true; lastDir = ""; layoutVars(); }
    return;
  }
  const inLiving = player.z > 0.25;
  const tx = 0;
  const tz = inLiving ? -0.2 : -6.45;
  const dx = tx - player.x;
  const dz = tz - player.z;
  let dist = Math.hypot(dx, dz) + (inLiving ? 6.3 : 0);
  const d = angleDelta(player.yaw, Math.atan2(-dx, -dz));
  let arrow;
  if (Math.abs(d) < 0.45) arrow = "up";
  else if (Math.abs(d) > 2.5) arrow = "down";
  else arrow = d > 0 ? "left" : "right";
  dist = Math.max(0, Math.round(dist));
  const key = `${arrow}${dist}`;
  if (key === lastDir) return;
  lastDir = key;
  const ar = `<span class="ed-arrow">${svg(arrow)}</span>`;
  const body = `<span>${furi("{玄関|げんかん}")} <b>EXIT</b></span> <small>あと${dist}m${arrow === "down" ? furi("（{後|うし}ろ）") : ""}</small>`;
  el.innerHTML = arrow === "right" ? `${body}${ar}` : `${ar}${body}`;
  el.dataset.dir = arrow;
  if (el.hidden) { el.hidden = false; layoutVars(); }
}

/* 初回だけの操作ヒント */
function showHints() {
  $("hint-move").hidden = false;
  $("hint-look").hidden = false;
  $("hint-move").classList.remove("is-out");
  $("hint-look").classList.remove("is-out");
}
function hideHints(which) {
  for (const id of which ? [which] : ["hint-move", "hint-look"]) {
    const el = $(id);
    if (el.hidden) continue;
    if (!which) { el.hidden = true; continue; }
    el.classList.add("is-out");
    setTimeout(() => { el.hidden = true; }, 500);
  }
}
function guide(msg, warn = false) {
  const key = (msg || "") + warn;
  if (key === lastGuide) return;
  lastGuide = key;
  if (!msg) {
    ui.guide.hidden = true;
    return;
  }
  ui.guide.hidden = false;
  const m = String(msg);
  ui.guide.innerHTML = (m.startsWith("[[i:") ? "" : svg(warn ? "warn" : "route")) + `<span>${furi(m)}</span>`;
  ui.guide.classList.toggle("is-warn", warn);
  layoutVars();
}
const yen = (n) => n.toLocaleString("ja-JP");
function costSummary(ids) {
  const list = MEASURES.filter((m) => ids.has(m.id));
  return { count: list.length, total: list.reduce((a, m) => a + m.cost, 0), zero: list.filter((m) => m.cost === 0).length };
}
function fmtClock(sec) {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
const fmtSec = (sec) => `${sec.toFixed(1)}<small>${furi("{秒|びょう}")}</small>`;

function renderHUD() {
  const p2 = world.part === 2;
  const pr = isPractice();
  const labels = {
    1: `<b>第1部</b><span>{子|こ}ども{編|へん}</span><small>[[i:child]] 100cm</small>`,
    2: `<b>第2部</b><span>おとな{編|へん}</span><small>[[i:adult]] 170cm</small>`,
    3: `<b>第3部</b><span>{検証|けんしょう}ラン</span><small>[[i:child]] 100cm</small>`,
    0: `<b>れんしゅう</b><span>オリエンテーション</span><small>[[i:child]] 100cm</small>`,
  };
  $("hud-part").innerHTML = furi(labels[world.part]);
  $("hud-part").dataset.part = world.part;
  $("hud-equip").hidden = p2 || pr;
  $("hud-stat").hidden = p2 || pr;
  $("hud-timer").hidden = p2 || pr;
  $("hud-practice").hidden = !pr;
  if (pr) renderPractice();
  $("hud-prep").hidden = !p2;
  $("btn-test").hidden = !p2;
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
    li.title = "ゲーム機（役に立たない）";
    li.innerHTML = `<span class="eq-icon">${svg(DUMMY.icon)}</span><span class="eq-name">${furi("{役|やく}に{立|た}たない")}</span>`;
    ul.appendChild(li);
  }
  $("hud-hurt").textContent = run.injuries;
  const c = costSummary(world.measures);
  $("prep-count").textContent = c.count;
  $("prep-cost").textContent = yen(c.total);
  $("prep-zero").textContent = c.zero;
}

function showPlayUI(on) {
  $("hud").hidden = !on;
  $("pad").hidden = !on;
  $("look-hint").hidden = !on;
  $("minimap").hidden = !on;
  $("btn-turn").hidden = !on;
  if (!on) {
    canvas.classList.remove("is-hover");
    $("exit-dir").hidden = true;
    lastDir = "";
    hideHints();
  }
  if (!on) {
    ui.act.hidden = true;
    guide(null);
  }
  renderHUD();
}

function hurtFlash() {
  const h = $("hurt");
  h.classList.remove("is-on");
  void h.offsetWidth;
  h.classList.add("is-on");
}

/* ---------------------------------------------------------
 * 地震の演出（第1部・第3部）
 * --------------------------------------------------------- */
async function quakeIntro({ quick = false } = {}) {
  const g = gen;
  state = "intro";
  showPlayUI(true);
  ui.act.hidden = true;
  guide(null);
  timeScale = quick ? 5 : 1; // リトライ時は短い揺れだけ
  if (!quick) {
    $("eew").hidden = false;
    SND.playAlarm(5);
    await wait(2.4);
  }
  SND.startRumble();
  $("quake-msg").hidden = false;
  await tween(1.4, (k) => { shake = 0.25 + k * 0.95; SND.setRumble(0.3 + k * 0.7); }, ease.linear);
  $("eew").hidden = true;

  // ---- 照明のチカチカ ----
  let flicker = true;
  (async () => {
    while (flicker && g === gen) {
      const on = Math.random() < 0.55;
      const base = blackout ? 0.06 : 1;
      lightLevel.living = blackout ? (Math.random() < 0.1 ? 0.2 : 0) : on ? base : 0.15;
      lightLevel.hall = on ? base : 0.05;
      lightLevel.genkan = on ? base : 0.05;
      applyLights();
      await wait(0.05 + Math.random() * 0.15);
    }
  })();

  // マグカップが落ちる
  drop(R.mug, {
    vel: new THREE.Vector3(0.5, 0.6, -0.2), ang: new THREE.Vector3(3, 1, 6), floorY: 0.006, restY: 0.04, sound: "none",
    onLand: (o) => {
      o.visible = false;
      shatter(o.position, 0xf7f3ea, 9, 0.006);
      const spill = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), new THREE.MeshStandardMaterial({ color: 0x2a170c, roughness: 0.1, transparent: true, opacity: 0.85 }));
      spill.rotation.x = -Math.PI / 2;
      spill.scale.set(1.3, 0.8, 1);
      spill.position.set(o.position.x, 0.009, o.position.z);
      scene.add(spill);
      return "remove";
    },
  });

  // 本が落ちる（金具で固定していても、少しは落ちる）
  const books = R.books.filter((b) => b.userData.row >= 1);
  const falling = has("shelf") ? books.filter((_, i) => i % 9 === 0) : books.filter((_, i) => i % 3 !== 1);
  (async () => {
    for (const b of falling) {
      if (g !== gen) return;
      const ud = b.userData;
      const yaw = Math.random() * Math.PI * 2;
      const rq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0))
        .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)));
      drop(b, {
        vel: new THREE.Vector3(0.6 + Math.random() * 1.2, 0.2 + Math.random() * 0.5, (Math.random() - 0.5) * 0.6),
        ang: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 4, -2 - Math.random() * 6),
        floorY: 0, restY: ud.t / 2, restQuat: rq,
      });
      await wait(0.03 + Math.random() * 0.09);
    }
  })();

  // 本棚が傾く（未対策のとき）
  const sp = R.shelfPivot;
  if (!has("shelf")) tween(2.2, (k) => { sp.rotation.z = -0.17 * k; }, ease.out).then(() => addWobble(sp, 0.035, "z", 8));
  else addWobble(sp, 0.006, "z", 10);
  await wait(0.8);

  // 窓ガラスが割れる（フィルムがあれば飛び散らない）
  SND.playShatter(has("window") ? 0.22 : 0.5);
  tween(0.3, (k) => { R.crack.material.opacity = k * (has("window") ? 0.55 : 1); });
  R.shards.forEach((s, i) => {
    s.visible = true;
    s.rotation.order = "YXZ";
    const st = s.userData.start;
    const tg = s.userData.target;
    const rx = Math.random() * 6;
    const ry = Math.random() * 6;
    const d = 0.5 + Math.random() * 0.7;
    wait(i * 0.005).then(() => tween(d, (k) => {
      s.position.set(st.x + (tg.x - st.x) * k, st.y + (tg.y - st.y) * k * k + Math.sin(k * Math.PI) * 0.25, st.z + (tg.z - st.z) * k);
      s.rotation.set(-Math.PI / 2 + rx * (1 - k), ry * (1 - k) + i, 0);
    }, ease.linear));
  });
  if (R.shards.length) tween(1.5, (k) => { R.sparkle.material.opacity = k * 0.95; });
  await wait(0.7);

  // 停電
  blackout = true;
  SND.playClick();
  tween(1.2, (k) => {
    lightLevel.hemi = 1 - k * 0.78;
    L.sun.intensity = L.base.sun * (1 - k * 0.65);
    scene.fog.color.lerpColors(FOG_DAY, FOG_DARK, k);
    scene.background.copy(scene.fog.color);
  });

  // 廊下：上の段ボールが崩れ落ちる
  if (!has("hall")) {
    const bb = R.boxes[1];
    const b0 = bb.position.clone();
    tween(0.6, (k) => {
      bb.position.set(b0.x + (-0.42 - b0.x) * k, b0.y - (b0.y - 0.0) * ease.in(k), b0.z + (-1.6 - b0.z) * k);
      bb.rotation.set(0, 0.08 + 0.5 * k, 0);
    }, ease.linear).then(() => SND.playTap(0.25));
  }

  // 玄関：傘立てが倒れ、収納ケースがドアの前へすべる（未整理のとき）
  if (!has("door")) {
    const us = R.umbrella;
    const u0 = us.position.clone();
    tween(0.9, (k) => {
      us.position.set(u0.x + (-0.1 - u0.x) * k, GENKAN_Y + 0.11 * k, u0.z + (-6.32 - u0.z) * k);
      us.rotation.z = -Math.PI / 2 * ease.in(k);
    }, ease.linear).then(() => SND.playThud(0.35));
    const sc = R.storage;
    const s0 = sc.position.clone();
    tween(1.6, (k) => {
      sc.position.set(s0.x + (0.18 - s0.x) * k, GENKAN_Y, s0.z + (-6.15 - s0.z) * k);
      sc.rotation.y = Math.PI / 2 - 0.9 * k;
    });
  }
  // 高い所の小物がグラグラ（未対策のとき）
  if (!has("high")) {
    const ph = R.photo;
    tween(0.4, (k) => { ph.rotation.z = 0.12 + (Math.PI / 2 - 0.12) * ease.in(k); ph.position.y = GENKAN_Y + 1.05 + 0.01; });
    for (const o of R.highItems) if (o !== ph) addWobble(o, 0.14, "x", 11);
  }
  addWobble(R.mirror, 0.15, "z", 6);
  addWobble(R.tv, 0.06, "x", 7);
  addWobble(R.frame, 0.12, "x", 5);
  addWobble(R.clock, 0.15, "z", 6);

  await wait(2.2);
  await tween(2.4, (k) => { shake = 1.2 * (1 - k); SND.setRumble(1 - k); }, ease.out);
  shake = 0;
  SND.stopRumble();
  flicker = false;
  await wait(0.2);
  lightLevel.living = 0;
  lightLevel.hall = 0.025;
  lightLevel.genkan = 0.04;
  applyLights();
  R.mirror.rotation.z = 0.18;
  R.frame.rotation.x = 0.1;
  R.clock.rotation.z = 0.25;
  $("quake-msg").hidden = true;
  await wait(0.3);
  if (g !== gen) return;
  timeScale = 1;
  if (quick) startPlay();
  else showStory(world.part); // 揺れがおさまった → ストーリー＆ゴール案内 → スタートで45秒開始
  // 停電後もときどき廊下の照明がチカチカ
  (async () => {
    while (g === gen) {
      await wait(2 + Math.random() * 4);
      if (g !== gen || state !== "play") continue;
      lightLevel.hall = 0.5;
      applyLights();
      await wait(0.06);
      lightLevel.hall = 0.025;
      applyLights();
    }
  })();
}

/* ---------------------------------------------------------
 * 危険の判定（第1部・第3部）
 * --------------------------------------------------------- */
function inZone(id, x, z) {
  switch (id) {
    case "shelf": return x < -1.0 && z > 1.75 && z < 3.45;
    // ガラス片：窓からリビング中ほどまで（廊下入口の左わき＝壁ぎわは安全）
    case "glass": return x > -0.5 && z > 0.35 && z < 2.35 && !(x < 0.15 && z < 0.85);
    // ガラスと本棚のあいだのせまいすきま〜廊下入口わきの壁ぎわ（ゆっくりなら安全）
    case "lane": return (x >= -1.0 && x <= -0.5 && z > 0.35 && z < 2.35) || (x > -0.5 && x < 0.15 && z > 0.35 && z < 0.85);
    case "hall": return z < -1.1 && z > -4.3;
    case "high": return z < -4.6 && z > -5.6;
    case "door": return z < -6.05;
    default: return false;
  }
}
function hazardActive(id) {
  switch (id) {
    case "shelf": return !has("shelf");
    case "glass": return !has("window") && !eq.slippers;
    case "hall": return !has("hall") && !eq.flashlight;
    case "high": return !has("high") && !eq.cushion;
    case "door": return !has("door") && !R.doorCleared;
    default: return false;
  }
}
/** 落下物の予兆サイクル：パラパラ（危険）1.4秒 → しずか（すきま）2.2秒 */
const HEAD_CYCLE = 3.6;
const HEAD_DANGER = 1.4;
const headDanger = () => headT % HEAD_CYCLE < HEAD_DANGER;
function checkHazards() {
  const { x, z } = player;
  for (const id of ["shelf", "glass", "high", "door"]) {
    if (!hazardActive(id) || !inZone(id, x, z)) continue;
    if (id === "high" && !headDanger()) continue; // パラパラが止んだすきなら通れる
    die(id);
    return;
  }
  // クッションで頭を守って通る（余震で物が落ちてくる）
  if (!has("high") && eq.cushion && inZone("high", x, z) && !R.headFell) {
    R.headFell = true;
    cushionGuard();
  }
  $("head-guard").hidden = !(eq.cushion && !has("high") && z < -3.9 && z > -5.8);
}
/** 警告メッセージ：[文言, 注意色か] */
function warnings() {
  const { x, z } = player;
  if (hazardActive("glass") && inZone("lane", x, z)) return [HAZARDS.glass.lane, false];
  if (hazardActive("shelf") && x < -0.6 && z > 1.4 && z < 3.8) return [HAZARDS.shelf.warn, true];
  if (hazardActive("glass") && x > -1.3 && z > 0.0 && z < 2.8) return [HAZARDS.glass.warn, true];
  if (hazardActive("hall") && z < 0.1 && z > -4.4) {
    const nb = nearestBox(x, z);
    if (nb && nb.d < 0.75) return [HAZARDS.hall.near, true];
    return [HAZARDS.hall.warn, true];
  }
  if (hazardActive("high") && z < -3.6 && z > -5.6) return headDanger() ? [HAZARDS.high.warn, true] : [HAZARDS.high.go, false];
  if (hazardActive("door") && z < -5.4) return [HAZARDS.door.warn, true];
  return null;
}
/** 歩く速さの倍率（自力回避ルートはゆっくり） */
function speedFactor() {
  if (!isQuake()) return 1;
  if (hazardActive("glass") && inZone("lane", player.x, player.z)) return 0.5;
  if (hazardActive("hall") && inZone("hall", player.x, player.z)) return 0.5;
  return 1;
}

async function cushionGuard() {
  const g = gen;
  shake = 0.35;
  SND.startRumble();
  SND.setRumble(0.35);
  pendSwing.amp = 0.4;
  const v = R.vase;
  drop(v, {
    vel: new THREE.Vector3(-0.9, 0.4, 0.2), ang: new THREE.Vector3(2, 0, 5), floorY: GENKAN_Y, restY: 0.05, sound: "none",
    onLand: (o) => { o.visible = false; shatter(o.position, 0x3f6f8f, 12, GENKAN_Y); return "remove"; },
  });
  drop(R.highItems[3], {
    vel: new THREE.Vector3(0.6, 0.2, 0.1), ang: new THREE.Vector3(3, 1, 2), floorY: GENKAN_Y, restY: 0.08,
    restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.6, 0)),
  });
  await wait(0.35);
  SND.playThud(0.4);
  toast("ゴツン！ {余震|よしん}で{物|もの}が{落|お}ちてきたが、クッションで{頭|あたま}を{守|まも}れました。", true, 3200);
  await wait(1.2);
  if (g !== gen) return;
  shake = 0;
  SND.stopRumble();
}

/* ケガ（ゲームオーバー）の演出 */
const DEATH = {
  // 時間切れ：大きな余震とけむり
  async timeout() {
    SND.startRumble();
    SND.setRumble(1);
    shake = 1.1;
    $("smoke").style.opacity = 0.95;
    turnTo([player.x, 1.6, player.z - 1], 0.5);
    await tween(1.0, (k) => { player.crouch = 0.4 * k; scene.fog.far = 3 - 1.5 * k; scene.fog.near = 0.3; });
    SND.stopRumble();
  },
  async shelf() {
    const p = R.shelfPivot;
    wobblers.forEach((w) => { if (w.obj === p) w.disabled = true; });
    turnTo([-2.0, 1.3, 2.6], 0.3);
    const r0 = p.rotation.z;
    await tween(0.55, (k) => { p.rotation.z = r0 + (-Math.PI / 2 + 0.25 - r0) * k; }, ease.in);
    SND.playThud(0.9);
    shake = 0.6;
    tween(0.4, (k) => { player.crouch = 0.55 * k; player.roll = 0.3 * k; });
  },
  async glass() {
    SND.playCrunch();
    await wait(0.12);
    SND.playCrunch();
    tween(0.4, (k) => { player.crouch = 0.3 * k; player.pitch += (-1.0 - player.pitch) * k * 0.3; });
    await wait(0.2);
  },
  async hall() {
    SND.playTap(0.4);
    await tween(0.45, (k) => { player.pitch = -0.2 - 1.0 * k; player.crouch = 0.6 * k; player.roll = 0.35 * k; }, ease.in);
    SND.playThud(0.6);
  },
  async high() {
    const v = R.vase;
    scene.attach(v);
    const p0 = v.position.clone();
    const tgt = new THREE.Vector3(player.x, floorAt(player.z) + player.eye + 0.1, player.z);
    turnTo([p0.x, p0.y, p0.z], 0.25);
    await tween(0.4, (k) => { v.position.lerpVectors(p0, tgt, k); v.rotation.x = 4 * k; }, ease.in);
    v.visible = false;
    shatter(tgt, 0x3f6f8f, 12, GENKAN_Y);
    tween(0.35, (k) => { player.crouch = 0.5 * k; player.roll = -0.25 * k; });
  },
  async door() {
    SND.playTap(0.4);
    await tween(0.45, (k) => { player.pitch = -0.2 - 1.0 * k; player.crouch = 0.55 * k; player.roll = -0.35 * k; }, ease.in);
    SND.playThud(0.6);
  },
};

async function die(id) {
  if (state !== "play" && state !== "action") return;
  const g = gen;
  state = "dead";
  timerOn = false;
  stopInput();
  ui.act.hidden = true;
  $("gauge").hidden = true;
  guide(null);
  $("head-guard").hidden = true;
  run.injuries++;
  renderHUD();
  await DEATH[id]();
  if (g !== gen) return;
  hurtFlash();
  SND.playHurt();
  await wait(0.9);
  if (g !== gen) return;
  shake = 0;
  showGameOver(id);
}

function showGameOver(id) {
  const h = id === "timeout" ? TIMEOUT : HAZARDS[id];
  const mono = id === "timeout" && attempt.dummy; // ダミーを拾って時間切れ →「モノより いのち！」
  $("go-icon").innerHTML = svg(mono ? DUMMY.icon : h.icon);
  $("go-name").innerHTML = furi(h.name);
  $("go-why").innerHTML = furi(h.why);
  $("go-hint").innerHTML = furi(h.hint);
  const mb = $("go-mono");
  mb.hidden = !mono;
  if (mono) mb.innerHTML = `<b>${furi(TIMEOUT.dummyTitle)}</b>${furi(TIMEOUT.dummyWhy)}`;
  $("gameover").dataset.mono = mono ? "1" : "";
  $("gameover").hidden = false;
  $("gameover").dataset.hazard = id;
  showPlayUI(false);
  setTimeout(() => $("btn-retry").focus({ preventScroll: true }), 60);
}

/* ---------------------------------------------------------
 * アクション（ひろう・どかす・ドアをあける・対策する）
 * --------------------------------------------------------- */
let curAction = null;
let lastAction = "";
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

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
    // まっくらな廊下：荷物の手前で「どかす」
    if (hazardActive("hall") && z < -0.8 && z > -4.4) {
      const nb = nearestBox(x, z);
      if (nb && nb.d < 0.7) return { type: "box", id: nb.i };
    }
    if (!has("door") && !R.doorCleared && z < -5.62) return { type: "clear" };
    if ((has("door") || R.doorCleared) && z < -5.62) return { type: "door" };
    return null;
  }
  if (isPractice()) return z < -5.62 ? { type: "door" } : null;
  let best = null;
  for (const m of MEASURES) {
    const p = MPOINT[m.id];
    const d = dist2(x, z, p.at[0], p.at[1]);
    if (d < p.r && (!best || d < best.d)) best = { type: "measure", id: m.id, d };
  }
  return best;
}

/** 移動の入力があるか（パッドを倒している・移動キーを押している） */
function moveInputActive() {
  return Math.hypot(joy.x, joy.y) > 0.3 || keys.has("f") || keys.has("b") || keys.has("l") || keys.has("r");
}
/**
 * 動作ゲージ（1タップで進む円ゲージ。この間も残り時間は減る）
 * 途中で移動の操作をすると中止。ケガ・時間切れ・中止のときは false
 */
async function runGauge(sec, label) {
  const g = gen;
  ui.act.hidden = false;
  $("act-info").hidden = true;
  ui.actBtn.hidden = true;
  $("gauge").hidden = false;
  $("gauge-label").innerHTML = furi(String(label).replace(/^((?:\[\[i:[a-z]+\]\])?)([\s\S]*)$/, "$1<span>$2</span>"));
  const arc = $("gauge-arc");
  const LEN = 138.2;
  arc.setAttribute("stroke-dashoffset", LEN);
  // 押した直後の移動入力はキャンセル扱いにしない（パッドに触れたままボタンを押した場合など）
  const startedMoving = moveInputActive();
  let cancelled = false;
  await new Promise((resolve) => {
    const tw = {
      t: 0, dur: Math.max(0.0001, sec), e: ease.linear, res: resolve,
      fn: (k) => {
        arc.setAttribute("stroke-dashoffset", (LEN * (1 - k)).toFixed(1));
        if (moveInputActive() && (!startedMoving || tw.t > 0.25)) {
          cancelled = true;
          const i = tweens.indexOf(tw);
          if (i >= 0) tweens.splice(i, 1);
          resolve();
        }
      },
    };
    tweens.push(tw);
  });
  if (g !== gen) return false;
  $("gauge").hidden = true;
  ui.actBtn.hidden = false;
  if (cancelled && state === "action") {
    state = "play";
    lastAction = "";
    toast("{動|うご}いたので{中止|ちゅうし}しました", false, 1500);
    return false;
  }
  return state === "action";
}

const ITEM_FLOOR_Y = { slippers: 0, flashlight: 0.04, cushion: 0.25 };
/** アイテムを床に置く（持ちかえのとき） */
function putDown(id, x, z) {
  shadowDirty = Math.max(shadowDirty, 2);
  const o = R[id];
  o.visible = true;
  o.scale.setScalar(o.userData.baseScale || 1);
  o.position.set(x, floorAt(z) + ITEM_FLOOR_Y[id], z);
  eq[id] = false;
  if (id === "flashlight") L.flash.intensity = 0;
}
/* ボタン内のふりがな（ruby）が flex の gap で離れないよう、ラベルを1つの span にまとめる */
function wrapLabel(el) {
  if (el.children.length === 1 && el.firstElementChild.classList.contains("btn-label") && el.childNodes.length === 1) return;
  const span = document.createElement("span");
  span.className = "btn-label";
  while (el.firstChild) span.appendChild(el.firstChild);
  el.appendChild(span);
}
function setBtn(el, html) {
  el.innerHTML = html;
}


function updateAction() {
  const a = findAction();
  const key = a ? `${a.type}:${a.id || ""}:${a.type === "measure" ? has(a.id) : ""}` : "";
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
    setBtn(btn, `${svg(DUMMY.icon)}拾う<small>${plain(DUMMY.name)}</small>`);
    btn.classList.add("is-item");
  } else if (a.type === "box") {
    setBtn(btn, `${svg("box")}どかす<small>荷物</small>`);
    btn.classList.add("is-clear");
  } else if (a.type === "clear") {
    setBtn(btn, `${svg("umbrella")}どかす<small>傘立て・荷物</small>`);
    btn.classList.add("is-clear");
  } else if (a.type === "door") {
    setBtn(btn, `${svg("exit")}ドアを開けて外へ`);
    btn.classList.add("is-door");
  } else {
    const m = MEASURES.find((mm) => mm.id === a.id);
    const done = has(a.id);
    info.hidden = false;
    $("act-place").innerHTML = `${svg(m.icon)}<span>${furi(m.place)}</span>`;
    $("act-name").innerHTML = furi(m.name);
    $("act-cost").innerHTML = m.cost === 0
      ? furi("[[i:yen]]<span>{費用|ひよう}の{目安|めやす} <b>0{円|えん}</b></span> <span class=\"tag-zero\">{今日|きょう}からできる</span>")
      : furi(`[[i:yen]]<span>{費用|ひよう}の{目安|めやす} <b>${yen(m.cost)}{円|えん}</b></span>`);
    $("act-desc").innerHTML = furi(m.desc);
    if (done) {
      setBtn(btn, `${svg("check")}対策済み`);
      btn.disabled = true;
      btn.classList.add("is-done");
    } else {
      setBtn(btn, `${svg("wrench")}対策する`);
      btn.classList.add("is-measure");
    }
  }
}

async function doAction() {
  const a = curAction;
  if (!a || state !== "play") return;
  const g = gen;
  SND.playSelect();
  if (a.type === "item") {
    state = "action";
    const it = ITEMS[a.id];
    if (!(await runGauge(1.6, `[[i:${it.icon}]]${it.name}を{手|て}に{取|と}っています…`))) return;
    ui.act.hidden = true;
    const o = R[a.id];
    if (o.userData.baseScale == null) o.userData.baseScale = o.scale.x;
    const p0 = o.getWorldPosition(new THREE.Vector3());
    scene.attach(o);
    const s0 = o.scale.x;
    await tween(0.4, (k) => {
      const ty = floorAt(player.z) + player.eye - 0.3;
      o.position.set(p0.x + (player.x - p0.x) * k, p0.y + (ty - p0.y) * k + Math.sin(k * Math.PI) * 0.25, p0.z + (player.z - p0.z) * k);
      o.scale.setScalar(s0 * (1 - k * 0.85));
    });
    if (g !== gen || state !== "action") return;
    o.visible = false;
    // もてるのは2つまで：いちばん古い物を床に置いて持ちかえ
    let dropped = null;
    if (held.length >= MAX_HOLD) {
      dropped = held.shift();
      putDown(dropped, player.x, player.z);
    }
    held.push(a.id);
    eq[a.id] = true;
    attempt.picks++;
    if (a.id === "flashlight") {
      SND.playClick();
      tween(0.3, (k) => { L.flash.intensity = 16 * k; }, ease.out);
    }
    SND.playSuccess();
    if (dropped) {
      toast(`[[i:bag]]{持|も}てるのは2つまで。${ITEMS[dropped].name}を{置|お}いて、${it.name}に{持|も}ち{替|か}えました。`, false, 3400);
    } else {
      toast(it.got, true, 3000);
    }
    renderHUD();
    const li = document.querySelector(`#equip-list li[data-item="${a.id}"]`);
    if (li) li.classList.add("is-new");
    state = "play";
    lastAction = "";
  } else if (a.type === "dummy") {
    // 誘惑ダミー：時間だけ大きく消費（もちもの枠は使わない）
    state = "action";
    if (!(await runGauge(3.0, `[[i:${DUMMY.icon}]]${DUMMY.name}を{拾|ひろ}っています…`))) return;
    ui.act.hidden = true;
    R.dummy.visible = false;
    attempt.dummy = true;
    SND.playWarn();
    toast(DUMMY.got, false, 3800);
    renderHUD();
    state = "play";
    lastAction = "";
  } else if (a.type === "box") {
    state = "action";
    if (!(await runGauge(1.5, "[[i:box]]{荷物|にもつ}をどかしています…"))) return;
    ui.act.hidden = true;
    const i = a.id;
    R.boxMoved[i] = true;
    const o = R.boxes[i];
    const p0 = o.position.clone();
    SND.playTap(0.3);
    await tween(0.35, (k) => {
      o.position.set(p0.x + ((p0.x < 0 ? -0.62 : 0.62) - p0.x) * k, p0.y, p0.z);
      o.scale.setScalar(Math.max(0.001, 1 - k * 0.9));
    });
    o.visible = false;
    if (g !== gen) return;
    toast("{荷物|にもつ}をどかしました。ゆっくり{進|すす}もう。", true, 2000);
    state = "play";
    lastAction = "";
  } else if (a.type === "clear") {
    state = "action";
    if (!(await runGauge(1.5, "[[i:umbrella]]{傘立|かさた}てと{荷物|にもつ}をどかしています…"))) return;
    ui.act.hidden = true;
    const us = R.umbrella;
    const sc = R.storage;
    const u0 = us.position.clone();
    const ur = us.rotation.clone();
    const s0 = sc.position.clone();
    const sr = sc.rotation.clone();
    await tween(0.5, (k) => {
      us.position.set(u0.x + (0.79 - u0.x) * k, GENKAN_Y + Math.sin(k * Math.PI) * 0.15, u0.z + (-6.48 - u0.z) * k);
      us.rotation.set(ur.x * (1 - k), ur.y * (1 - k), ur.z * (1 - k));
      sc.position.set(s0.x + (-0.72 - s0.x) * k, GENKAN_Y, s0.z + (-5.6 - s0.z) * k);
      sc.rotation.set(0, sr.y + (Math.PI / 2 - sr.y) * k, 0);
    });
    if (g !== gen || state !== "action") return;
    SND.playTap(0.3);
    R.doorCleared = true;
    SND.playChime();
    toast("ドアの{前|まえ}を{片|かた}づけました。これでドアを{開|あ}けられます。", true, 2600);
    state = "play";
    lastAction = "";
  } else if (a.type === "door") {
    exitHouse();
  } else if (a.type === "measure" && !has(a.id)) {
    state = "action";
    ui.act.hidden = true;
    const m = MEASURES.find((mm) => mm.id === a.id);
    world.measures.add(a.id);
    renderHUD();
    await MEASURE_FX[a.id](true);
    if (g !== gen) return;
    SND.playSuccess();
    toast(`{対策|たいさく}{完了|かんりょう}！ ${m.done}`, true, 3000);
    state = "play";
    lastAction = "";
    if (world.measures.size === MEASURES.length) {
      guide("5つすべて{対策|たいさく}できました。「{準備|じゅんび}{完了|かんりょう}！{地震|じしん}テストを{開始|かいし}」を{押|お}そう。");
      $("btn-test").classList.add("is-ready");
    }
  }
}

async function exitHouse() {
  const g = gen;
  state = "exit";
  timerOn = false; // ドアを開けた時点でゴール
  ui.act.hidden = true;
  guide("{外|そと}へ{避難|ひなん}しよう！");
  stopInput();
  await turnTo([0.3, 1.0, -6.6], 0.5);
  const hd = R.doorHandle;
  await tween(0.25, (k) => { hd.rotation.z = 0.5 * k; });
  SND.playDoor();
  const d = R.door;
  tween(0.25, (k) => { hd.rotation.z = 0.5 * (1 - k); });
  await tween(1.1, (k) => {
    d.rotation.y = 1.45 * k;
    L.outside.intensity = 9 * k;
    L.doorGlow.intensity = 0.6 + 2 * k;
  });
  if (g !== gen) return;
  const x0 = player.x;
  const z0 = player.z;
  $("fade").classList.add("is-on");
  await tween(1.1, (k) => {
    player.z = z0 + (-7.6 - z0) * k;
    player.x = x0 * (1 - k);
    player.bob += 0.15;
  }, ease.linear);
  if (g !== gen) return;
  showClear();
}

/* ---------------------------------------------------------
 * クリア・結果
 * --------------------------------------------------------- */
function showClear() {
  state = "clear";
  SND.playFanfare();
  showPlayUI(false);
  const sec = isPractice() ? (performance.now() - startTime) / 1000 : elapsed;
  const r = { time: sec, left: remaining(), injuries: run.injuries, picks: attempt.picks, dummy: attempt.dummy, at: Date.now() };
  const ko = furi("{個|こ}");
  if (isPractice()) {
    $("c0-time").innerHTML = fmtSec(sec);
    $("clear0").hidden = false;
    $("clear0").scrollTop = 0;
    return;
  }
  if (world.part === 1) {
    saveRec({ p1: r });
    $("c1-time").innerHTML = fmtSec(sec);
    $("c1-left").innerHTML = fmtSec(r.left);
    $("c1-hurt").innerHTML = `${run.injuries}<small>${furi("{回|かい}")}</small>`;
    $("c1-items").innerHTML = `${r.picks}<small>${ko}</small>`;
    const dn = $("c1-dummy");
    dn.hidden = !r.dummy;
    if (r.dummy) dn.innerHTML = furi("[[i:game]]<span>ゲーム{機|き}を{拾|ひろ}って{時間|じかん}をロスしました。{次|つぎ}は<b>モノより{命|いのち}</b>で{逃|に}げよう。</span>");
    $("clear1").hidden = false;
    $("clear1").scrollTop = 0;
  } else {
    const rec = saveRec({ p3: { ...r, measures: [...world.measures] } });
    showResult(rec);
  }
}

function showResult(rec) {
  const p1 = rec.p1;
  const p3 = rec.p3;
  const kai = furi("{回|かい}");
  $("ba-t1").innerHTML = p1 ? fmtSec(p1.time) : "<span class=\"na\">きろくなし</span>";
  $("ba-t3").innerHTML = fmtSec(p3.time);
  $("ba-h1").innerHTML = p1 ? `${p1.injuries}<small>${kai}</small>` : "<span class=\"na\">きろくなし</span>";
  $("ba-h3").innerHTML = `${p3.injuries}<small>${kai}</small>`;
  const ko = furi("{個|こ}");
  const na = "<span class=\"na\">きろくなし</span>";
  $("ba-l1").innerHTML = p1 && p1.left != null ? fmtSec(p1.left) : na;
  $("ba-l3").innerHTML = fmtSec(p3.left ?? 0);
  $("ba-i1").innerHTML = p1 && p1.picks != null ? `${p1.picks}<small>${ko}</small>${p1.dummy ? `<small class="ba-dummy" title="ゲーム機">＋${svg("game")}</small>` : ""}` : na;
  $("ba-i3").innerHTML = `${p3.picks ?? 0}<small>${ko}</small>${p3.dummy ? `<small class="ba-dummy" title="ゲーム機">＋${svg("game")}</small>` : ""}`;
  const msgs = [];
  if (p1) {
    const dt = p1.time - p3.time;
    if (dt > 0.5) msgs.push(`{脱出|だっしゅつ}が<b>${dt.toFixed(1)}{秒|びょう}</b>{早|はや}くなりました。`);
    else if (dt < -0.5) msgs.push(`{脱出|だっしゅつ}は${(-dt).toFixed(1)}{秒|びょう}{遅|おそ}くなりました。`);
    else msgs.push("{脱出|だっしゅつ}タイムはほぼ{同|おな}じです。");
    const dh = p1.injuries - p3.injuries;
    if (dh > 0) msgs.push(`ケガが<b>${dh}{回|かい}</b>{減|へ}りました。`);
    else if (p3.injuries === 0) msgs.push("ケガは0{回|かい}でした。");
    if (p1.picks != null) {
      msgs.push(`<br>{対策|たいさく}なし：アイテムを<b>${p1.picks}{個|こ}</b>{探|さが}して${p1.left < 10 ? "ギリギリ" : "{脱出|だっしゅつ}"} → {対策|たいさく}あり：<b>${p3.picks ?? 0}{個|こ}</b>${(p3.picks ?? 0) === 0 ? "で{即|そく}{脱出|だっしゅつ}！" : ""}`);
    }
  } else {
    msgs.push("{第1部|だいいちぶ}を{遊|あそ}ぶと「{対策|たいさく}まえ」と{比較|ひかく}できます。");
  }
  $("ba-diff").innerHTML = furi(msgs.join(" "));
  const ids = new Set(p3.measures);
  const c = costSummary(ids);
  $("rs-lead").innerHTML = furi(c.count === 5
    ? "5つすべての{対策|たいさく}で、{安全|あんぜん}に{避難|ひなん}できました！"
    : `${c.count}つの{対策|たいさく}で、{安全|あんぜん}な{場所|ばしょ}が{増|ふ}えました。{残|のこ}りの{対策|たいさく}も{試|ため}してみよう。`);
  $("rs-cost").innerHTML = furi(`[[i:yen]] かかった{費用|ひよう}の{目安|めやす}：<b>{合計|ごうけい}${yen(c.total)}{円|えん}</b>（うち0{円|えん}{対策|たいさく} <b>${c.zero}{件|けん}</b>）`);
  const ul = $("rs-list");
  ul.innerHTML = "";
  for (const m of MEASURES) {
    const done = ids.has(m.id);
    const li = document.createElement("li");
    li.className = done ? "is-done" : "is-todo";
    li.innerHTML = `
      <span class="rs-mark">${svg(done ? "check" : "warn")}</span>
      <span class="rs-body">
        <span class="rs-place">${svg(m.icon)}<span>${furi(m.place)}</span></span>
        <span class="rs-name">${furi(m.name)}</span>
        <span class="rs-effect">${furi(done ? m.effect : "まだ{対策|たいさく}していません（{危険|きけん}が{残|のこ}ったまま）")}</span>
      </span>
      <span class="rs-cost-one">${m.cost === 0 ? furi("0{円|えん}<small>{今日|きょう}からできる</small>") : furi(yen(m.cost) + "{円|えん}")}</span>`;
    ul.appendChild(li);
  }
  $("result").hidden = false;
  $("result").scrollTop = 0;
}

/* ---------------------------------------------------------
 * パートの開始
 * --------------------------------------------------------- */
function hideOverlays() {
  for (const id of ["intro", "partintro", "gameover", "confirm", "clear0", "clear1", "result", "eew", "quake-msg"]) $(id).hidden = true;
}

/**
 * パートの開始
 *  第1部・第3部：地震の演出 → ストーリー＆ゴール案内カード →「わかった！スタート」で45秒カウントダウン
 *  第2部：ストーリー＆ゴール案内カード → スタート（時間制限なし）
 *  リトライ：短い揺れだけ → すぐ再開（カードは出さない）
 */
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
  const d = STORY[part];
  $("partintro").dataset.part = part;
  $("pi-badge").innerHTML = furi(d.badge);
  $("pi-title").innerHTML = furi(d.title);
  $("pi-eye").innerHTML = `${svg(d.eye[0])}<span>${furi(d.eye[1])}</span>`;
  $("pi-story").innerHTML = furi(d.story);
  const ul = $("pi-list");
  ul.innerHTML = "";
  const list = d.goal.slice();
  if (part === 3) {
    const c = costSummary(world.measures);
    list.push(["check", `{今回|こんかい}の{対策|たいさく}：<b>${c.count} / 5</b>　${MEASURES.map((m) => `<span class="pi-m ${has(m.id) ? "on" : ""}" title="${plain(m.place)}">${svg(m.icon)}</span>`).join("")}`]);
  }
  for (const t of list) {
    const li = document.createElement("li");
    li.innerHTML = `${svg(t[0])}<span>${furi(t[1])}</span>`;
    ul.appendChild(li);
  }
  $("pi-rule").hidden = !d.rule;
  $("pi-rule").innerHTML = d.rule ? `${svg(d.rule[0])}<span>${furi(d.rule[1])}</span>` : "";
  $("partintro").hidden = false;
  $("partintro").scrollTop = 0;
  setTimeout(() => $("pi-start").focus({ preventScroll: true }), 60);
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
    toast("{地震|じしん}の{前|まえ}の{部屋|へや}です。[[i:wrench]]マークの{場所|ばしょ}を{見回|みまわ}って{対策|たいさく}しよう。", false, 3600);
    return;
  }
  timerOn = true;
  lastTimerText = "";
  updateTimerHUD();
  if (world.part === 1) {
    toast("{急|いそ}げ！ {残|のこ}り45{秒|びょう}。{持|も}てるアイテムは2つまで。", false, 3000);
    if (!hintsShown) {
      hintsShown = true;
      showHints();
    }
  } else {
    const n = world.measures.size;
    toast(n ? `{対策|たいさく}した${n}か{所|しょ}は{安全|あんぜん}になったかな？ {玄関|げんかん}へ{急|いそ}ごう。` : "{対策|たいさく}なしの{部屋|へや}です。{第1部|だいいちぶ}と{同|おな}じ{危険|きけん}が{残|のこ}っています。", false, 3200);
  }
}

/* ---------------------------------------------------------
 * れんしゅう（オリエンテーション）：地震なし・時間制限なし・ゴールするだけ
 * --------------------------------------------------------- */
let practice = { moved: 0, looked: 0, hall: false };
const PRACTICE_STEPS = [
  ["move", "{移動|いどう}"],
  ["hand", "{見回|みまわ}す"],
  ["map", "{玄関|げんかん}へ"],
  ["door", "ドアを{開|あ}ける"],
];
function practiceDone() {
  return [practice.moved > 1.0, practice.looked > 0.6, practice.hall || player.z < -5.4, state === "exit" || state === "clear"];
}
/** いま取り組む手順（0〜3） */
function practiceStep() {
  const d = practiceDone();
  if (!d[0]) return 0;
  if (!d[1]) return 1;
  if (player.z > -5.62) return 2;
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
  const ul = $("practice-list");
  ul.innerHTML = PRACTICE_STEPS.map(([ic, t], i) =>
    `<li class="${d[i] ? "is-done" : i === cur ? "is-cur" : ""}"><span class="ps-ic">${svg(d[i] ? "check" : ic)}</span><span class="ps-t">${furi(t)}</span></li>`).join("");
  if (prev && state === "play") {
    const was = prev.split(",").map((v) => v.startsWith("true"));
    if (d[0] && !was[0]) { SND.playChime(); toast("できました！ パッドで{歩|ある}けました。", true, 1800); }
    else if (d[1] && !was[1]) { SND.playChime(); toast("できました！ まわりを{見回|みまわ}せました。", true, 1800); }
  }
}

function defaultGuide() {
  if (isPractice()) {
    const st = practiceStep();
    return [
      "{練習|れんしゅう} 1／4：{左下|ひだりした}のパッドを{動|うご}かして{歩|ある}いてみよう",
      "{練習|れんしゅう} 2／4：{画面|がめん}をドラッグして、まわりを{見回|みまわ}してみよう",
      "{練習|れんしゅう} 3／4：{右上|みぎうえ}の{地図|ちず}と「{玄関|げんかん} EXIT」の{案内|あんない}を{見|み}ながら{進|すす}もう",
      "{練習|れんしゅう} 4／4：ドアの{前|まえ}のボタンで、ドアを{開|あ}けよう",
    ][st];
  }
  if (world.part === 2) {
    const n = world.measures.size;
    return n >= 5
      ? "5つすべて{対策|たいさく}できました。「{準備|じゅんび}{完了|かんりょう}！{地震|じしん}テストを{開始|かいし}」を{押|お}そう。"
      : "[[i:wrench]]マークの{場所|ばしょ}へ{歩|ある}いて{対策|たいさく}しよう（{時間|じかん}{制限|せいげん}なし）";
  }
  if (player.z < -5.4) return "ドアを{開|あ}けて{外|そと}へ！";
  if (player.z > 0.3) return world.part === 1 ? "{玄関|げんかん}（EXIT）へ{急|いそ}ごう。{持|も}てるアイテムは2つまで。" : "{玄関|げんかん}（EXIT）へ{急|いそ}ごう。";
  return "{廊下|ろうか}を{通|とお}って{玄関|げんかん}へ{急|いそ}ごう。";
}

function tryStartTest() {
  if (state !== "play" || world.part !== 2) return;
  const left = MEASURES.filter((m) => !has(m.id));
  if (!left.length) {
    goPart3();
    return;
  }
  state = "confirm";
  stopInput();
  $("cf-text").innerHTML = furi(`まだ{対策|たいさく}していない{場所|ばしょ}が<b>${left.length}か{所|しょ}</b>あります（${left.map((m) => m.place).join("・")}）。{対策|たいさく}していない{場所|ばしょ}は、{危険|きけん}がそのまま{残|のこ}ります。`);
  $("confirm").hidden = false;
}
function goPart3() {
  saveRec({ measures: [...world.measures] });
  startPart(3);
}

/* ---------------------------------------------------------
 * 入力：移動パッド・キーボード・ドラッグで見回し
 * --------------------------------------------------------- */
const joy = { x: 0, y: 0, id: null };
const keys = new Set();
const pad = $("pad");
const knob = $("pad-knob");
function padMove(e) {
  const r = pad.getBoundingClientRect();
  const max = r.width * 0.36;
  let dx = e.clientX - (r.left + r.width / 2);
  let dy = e.clientY - (r.top + r.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > max) {
    dx *= max / len;
    dy *= max / len;
  }
  knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  const nx = dx / max;
  const ny = -dy / max;
  const m = Math.hypot(nx, ny);
  joy.x = m < 0.15 ? 0 : nx;
  joy.y = m < 0.15 ? 0 : ny;
}
function padEnd(e) {
  if (joy.id !== e.pointerId) return;
  joy.id = null;
  joy.x = joy.y = 0;
  knob.style.transform = "";
  pad.classList.remove("is-active");
}
pad.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  if (joy.id != null) return;
  joy.id = e.pointerId;
  pad.setPointerCapture?.(e.pointerId);
  pad.classList.add("is-active");
  padMove(e);
});
pad.addEventListener("pointermove", (e) => { if (joy.id === e.pointerId) padMove(e); });
pad.addEventListener("pointerup", padEnd);
pad.addEventListener("pointercancel", padEnd);
pad.addEventListener("lostpointercapture", padEnd);
function stopInput() {
  moveVec.f = moveVec.s = 0;
  joy.x = joy.y = 0;
  joy.id = null;
  knob.style.transform = "";
  pad.classList.remove("is-active");
  keys.clear();
}

/*
 * 画面のドラッグ（見回し）とタップ（3D上の対象を直接操作）
 *  - 指・マウスごとに pointerId で別々に管理（左手でパッド、右手で見回しを同時に）
 *  - 12px 未満の移動・350ms 以内で離したら「タップ」。それ以外は見回しのドラッグ
 *  - 6px 動くまでは視点を回さない（タップで画面がぶれないように）
 */
const TAP_MOVE = 12;
const TAP_TIME = 350;
const LOOK_DEAD = 6;
const touches = new Map(); // pointerId → { sx, sy, x, y, t, moved, look }
let lookId = null;
canvas.addEventListener("pointerdown", (e) => {
  // 時間は「入力が起きた時刻」（event.timeStamp）で測る。描画が重い端末でも判定がぶれない
  touches.set(e.pointerId, { sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, t: e.timeStamp, moved: 0, look: false });
  if (lookId === null) lookId = e.pointerId;
  try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 取り込めないポインタはそのまま */ }
});
canvas.addEventListener("pointermove", (e) => {
  const p = touches.get(e.pointerId);
  if (!p) {
    // マウスを動かしているだけ（押していない）：操作できる対象の上ならカーソルを指の形に
    if (e.pointerType === "mouse") updateHover(e.clientX, e.clientY);
    return;
  }
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
  if (e.pointerId !== lookId) return;
  if (!p.look && p.moved < LOOK_DEAD) return;
  p.look = true;
  if (state === "play" || state === "intro" || state === "action") {
    const sens = (IS_TOUCH ? 0.006 : 0.0045) * (68 / camera.fov);
    player.yaw += dx * sens;
    player.pitch = THREE.MathUtils.clamp(player.pitch + dy * sens, -1.2, 1.2);
    if (Math.abs(dx) + Math.abs(dy) > 2) {
      $("look-hint").classList.add("is-used");
      if (!$("hint-look").hidden) hideHints("hint-look");
      if (isPractice()) {
        practice.looked += Math.abs(dx) * sens;
        renderPractice();
      }
    }
  }
});
function endPointer(e, cancelled) {
  const p = touches.get(e.pointerId);
  if (!p) return;
  touches.delete(e.pointerId);
  if (lookId === e.pointerId) lookId = touches.size ? touches.keys().next().value : null;
  p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
  const isTap = !cancelled && p.moved < TAP_MOVE && e.timeStamp - p.t <= TAP_TIME;
  if (isTap) handleTap(e.clientX, e.clientY);
}
canvas.addEventListener("pointerup", (e) => endPointer(e, false));
canvas.addEventListener("pointercancel", (e) => endPointer(e, true));
canvas.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") canvas.classList.remove("is-hover"); });
let hoverAt = 0;
function updateHover(x, y) {
  const now = performance.now();
  if (now - hoverAt < 50) return; // 間引き
  hoverAt = now;
  const t = state === "play" ? pickTarget(x, y) : null;
  canvas.classList.toggle("is-hover", !!(t && actionFor(t)));
}

const KEYMAP = {
  w: "f", arrowup: "f", s: "b", arrowdown: "b", a: "l", d: "r", arrowleft: "tl", arrowright: "tr", q: "tl", e: "tr",
};
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if ((k === "enter" || k === " " || k === "f") && state === "play" && curAction && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault();
    doAction();
    return;
  }
  if (k === "r" && state === "play") {
    turnAround();
    return;
  }
  if (KEYMAP[k] && (state === "play" || state === "action")) {
    keys.add(KEYMAP[k]);
    if (k.startsWith("arrow")) e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => { const v = KEYMAP[e.key.toLowerCase()]; if (v) keys.delete(v); });
window.addEventListener("blur", () => keys.clear());
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault());

let stepAcc = 0;
const moveVec = { f: 0, s: 0 };
function updateMovement(dt) {
  const turn = (keys.has("tl") ? 1 : 0) - (keys.has("tr") ? 1 : 0);
  if (turn) player.yaw += turn * 1.9 * dt;
  // パッドの傾き（斜めもOK）を少しなめらかに追従させる
  const tf = THREE.MathUtils.clamp(joy.y + (keys.has("f") ? 1 : 0) - (keys.has("b") ? 1 : 0), -1, 1);
  const ts = THREE.MathUtils.clamp(joy.x + (keys.has("r") ? 1 : 0) - (keys.has("l") ? 1 : 0), -1, 1);
  const kk = Math.min(1, dt * 14);
  moveVec.f += (tf - moveVec.f) * kk;
  moveVec.s += (ts - moveVec.s) * kk;
  if (Math.abs(tf) + Math.abs(ts) < 0.01 && Math.hypot(moveVec.f, moveVec.s) < 0.08) { moveVec.f = moveVec.s = 0; }
  let f = moveVec.f;
  let s = moveVec.s;
  const mag = Math.min(1, Math.hypot(f, s));
  if (mag < 0.01) return;
  const n = Math.hypot(f, s);
  f /= n;
  s /= n;
  const speed = (world.part === 2 ? 1.8 : 1.5) * mag * speedFactor();
  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  const dx = (-sy * f + cy * s) * speed * dt;
  const dz = (-cy * f - sy * s) * speed * dt;
  const x0 = player.x;
  const z0 = player.z;
  // 速く動いても家具をすり抜けないよう、細かく分けて判定する
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.04));
  const darkHall = isQuake() && hazardActive("hall");
  for (let i = 0; i < steps; i++) {
    const bx = blockedBy(player.x + dx / steps, player.z);
    if (!bx) player.x += dx / steps;
    const bz = blockedBy(player.x, player.z + dz / steps);
    if (!bz) player.z += dz / steps;
    // まっくらな廊下で荷物にぶつかる → 転んでケガ
    if (darkHall && (bx === "box" || bz === "box")) {
      die("hall");
      return;
    }
  }
  const moved = Math.hypot(player.x - x0, player.z - z0);
  if (moved > 0.15 * dt && !$("hint-move").hidden) hideHints("hint-move");
  if (isPractice()) {
    practice.moved += moved;
    if (player.z < -0.3) practice.hall = true;
    renderPractice();
  }
  player.bob += moved * 9;
  stepAcc += moved;
  if (stepAcc > 0.5) {
    stepAcc = 0;
    if (isQuake() && R.shards.length && inZone("glass", player.x, player.z)) SND.playCrunch();
    else SND.playStep();
  }
}

/* センサーライト（第3部・廊下を対策済み） */
function updateSensors(dt) {
  if (!L.sensors) return;
  const active = world.part === 3 && has("hall") && blackout;
  L.sensors.forEach((pl, i) => {
    const near = active && Math.abs(player.z - pl.position.z) < 2.6 && player.z < 1.2;
    const tgt = near ? 2.2 : 0;
    pl.intensity += (tgt - pl.intensity) * Math.min(1, dt * 6);
    if (R.sensorMats && R.sensorMats[i]) R.sensorMats[i].emissiveIntensity = 0.25 + pl.intensity * 0.9;
  });
}

/* ふりかえる（その場で180°向きを変える） */
let turning = false;
async function turnAround() {
  if (state !== "play" || turning) return;
  turning = true;
  SND.playSelect();
  const y0 = player.yaw;
  await tween(0.38, (k) => { player.yaw = y0 + Math.PI * k; }, ease.inOut);
  turning = false;
}
$("btn-turn").addEventListener("click", (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  ripple(r.left + r.width / 2, r.top + r.height / 2);
  turnAround();
});

/* ---------------------------------------------------------
 * ふりがな ON／OFF（初期値 OFF・端末に保存）
 * --------------------------------------------------------- */
function setFuri(on) {
  document.documentElement.classList.toggle("furi-on", on);
  document.querySelectorAll(".furi-toggle").forEach((b) => {
    b.setAttribute("aria-checked", on ? "true" : "false");
    const st = b.querySelector(".ft-state");
    if (st) st.textContent = on ? "ON" : "OFF";
  });
  try { localStorage.setItem("kiken3d-furi", on ? "1" : "0"); } catch { /* 保存できない環境 */ }
  requestAnimationFrame(layoutVars);
}
document.querySelectorAll(".furi-toggle").forEach((b) =>
  b.addEventListener("click", () => setFuri(!document.documentElement.classList.contains("furi-on"))));
setFuri(document.documentElement.classList.contains("furi-on"));

/* ---------------------------------------------------------
 * ボタン
 * --------------------------------------------------------- */
ui.actBtn.addEventListener("click", (e) => {
  const r = ui.actBtn.getBoundingClientRect();
  ripple(e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2);
  doAction();
});
$("btn-sound3d").addEventListener("click", (e) => {
  const on = !SND.isSoundEnabled();
  SND.setSoundEnabled(on);
  e.currentTarget.innerHTML = svg(on ? "sound" : "mute");
  e.currentTarget.setAttribute("aria-pressed", on ? "true" : "false");
});
$("btn-part1").addEventListener("click", () => { SND.initAudio(); startPart(1); });
$("btn-part2").addEventListener("click", () => { SND.initAudio(); startPart(2); });
$("btn-part0").addEventListener("click", () => { SND.initAudio(); startPart(0); });
$("btn-0to1").addEventListener("click", () => { SND.initAudio(); startPart(1); });
$("btn-0again").addEventListener("click", () => { SND.initAudio(); startPart(0); });
$("pi-start").addEventListener("click", () => { SND.initAudio(); startPlay(); });
$("btn-retry").addEventListener("click", () => { SND.initAudio(); startPart(world.part, { retry: true }); });
$("btn-to-part2").addEventListener("click", () => startPart(2));
$("btn-test").addEventListener("click", tryStartTest);
$("cf-go").addEventListener("click", () => { $("confirm").hidden = true; goPart3(); });
$("cf-back").addEventListener("click", () => { $("confirm").hidden = true; state = "play"; });
$("btn-again").addEventListener("click", showTitle);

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
/** ぼかした背景として見せている間（タイトル・案内カード）は解像度を下げて描画負荷を抑える */
const BASE_PR = LQ ? 0.5 : Math.min(window.devicePixelRatio || 1, 2);
let renderScale = 1;
function setRenderScale(k) {
  if (k === renderScale) return;
  renderScale = k;
  renderer.setPixelRatio(BASE_PR * k);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 80 : w / h < 1.2 ? 74 : 66;
  camera.updateProjectionMatrix();
  sizeMinimap();
  layoutVars();
}
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", () => setTimeout(resize, 200));

const clock = new THREE.Clock();
let titleSpin = 0;
let lastSec = -1;
function loop() {
  const dt = Math.min(0.05, clock.getDelta()) * SPEED * timeScale;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    if (!tw) continue;
    tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    tw.fn(tw.e(k));
    if (k >= 1) {
      const idx = tweens.indexOf(tw);
      if (idx >= 0) tweens.splice(idx, 1);
      if (!tw.idle) shadowDirty = Math.max(shadowDirty, 2); // 動き終わりの状態でも影を描き直す
      tw.res();
    }
  }
  updateFallers(dt);
  updateWobble(dt);
  updateTimer(dt);
  updateHeadCycle(dt);
  if (state === "title" || (state === "partintro" && (world.part === 2 || isPractice()))) {
    titleSpin += dt;
    player.yaw = Math.sin(titleSpin * 0.25) * 0.5 + 0.1;
    player.pitch = -0.08;
  }
  if (state === "play") {
    updateMovement(dt);
    if (isQuake()) {
      checkHazards();
      if (state === "play") {
        const w = warnings();
        guide(w ? w[0] : defaultGuide(), w ? w[1] : false);
      }
    } else {
      guide(defaultGuide());
    }
    updateAction();
  } else if (state !== "action") {
    if (!ui.act.hidden && state !== "confirm") ui.act.hidden = true;
  }
  updateSensors(dt);
  updateExitDir();
  drawMinimap();
  updateCamera(dt);
  const tt = performance.now() / 1000;
  updateMarkers(tt);
  updateTapRings(tt);
  if (R.sparkle && R.sparkle.material.opacity > 0) R.sparkle.material.size = 0.05 + Math.abs(Math.sin(tt * 3)) * 0.05;
  // 不透明なクリア／結果画面で3Dが完全に隠れている間は描画しない
  const covered = !$("clear0").hidden || !$("clear1").hidden || !$("result").hidden;
  setRenderScale(state === "title" || state === "partintro" ? 0.6 : 1);
  if (covered) {
    requestAnimationFrame(loop);
    return;
  }
  const moving = fallers.length > 0 || shake > 0.001 || pendSwing.amp > 0.003 || tweens.some((t) => !t.idle) || (R.dust && R.dust.material.opacity > 0.02);
  if (moving || shadowDirty > 0) {
    renderer.shadowMap.needsUpdate = true;
    if (!moving) shadowDirty--;
  }
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

/* ---------------------------------------------------------
 * 45秒カウントダウンと「急ぐ理由」の演出
 * --------------------------------------------------------- */
const SMOKE = new THREE.Color(0x6e6a64);
let lastTimerText = "";
function updateTimerHUD() {
  const rem = remaining();
  const txt = String(Math.ceil(rem - 1e-6));
  if (txt !== lastTimerText) {
    lastTimerText = txt;
    $("hud-time").textContent = txt;
  }
  const t = $("hud-timer");
  t.classList.toggle("is-warn", rem <= 25 && rem > 10);
  t.classList.toggle("is-danger", rem <= 10);
}
function updateTimer(dt) {
  if (!timerOn || !(state === "play" || state === "action")) return;
  elapsed += dt;
  const rem = remaining();
  updateTimerHUD();
  // のこり25秒から、けむりのもやが少しずつ濃くなる
  const k = Math.min(1, Math.max(0, (25 - rem) / 25));
  if (k > 0) {
    scene.fog.color.lerpColors(FOG_DARK, SMOKE, k * 0.85);
    scene.background.copy(scene.fog.color);
    scene.fog.near = 4.5 - 3.3 * k;
    scene.fog.far = 15 - 9.5 * k;
    $("smoke").style.opacity = (k * 0.72).toFixed(3);
  }
  // のこり20秒：小さな余震
  if (!aftershockDone && rem <= 20) {
    aftershockDone = true;
    aftershock();
  }
  // のこり10秒以下：心拍と赤いパルス
  if (rem <= 10) {
    heartAcc += dt;
    if (heartAcc >= 0.9) {
      heartAcc = 0;
      SND.playHeart();
      const p = $("pulse");
      p.classList.remove("is-on");
      void p.offsetWidth;
      p.classList.add("is-on");
    }
  }
  if (rem <= 0) die("timeout");
}
async function aftershock() {
  const g = gen;
  SND.startRumble();
  SND.setRumble(0.5);
  pendSwing.amp = 0.35;
  const tel = $("telop");
  tel.innerHTML = furi("ガタガタッ！ {余震|よしん}が{近|ちか}づいている。{急|いそ}いで！");
  tel.hidden = false;
  await tween(1.4, (k) => { shake = 0.5 * (1 - k * k); }, ease.linear);
  if (g !== gen) return;
  shake = 0;
  SND.stopRumble();
  await wait(1.2);
  if (g !== gen) return;
  tel.hidden = true;
}

/* 落下物エリアの予兆（パラパラ → しずか のくり返し） */
let lastDanger = false;
function updateHeadCycle(dt) {
  if (!R.dust) return;
  const active = timerOn && (state === "play" || state === "action");
  if (active) headT += dt;
  const danger = active && headDanger();
  R.dust.material.opacity += ((danger ? 0.95 : 0) - R.dust.material.opacity) * Math.min(1, dt * 10);
  if (R.dust.material.opacity > 0.02) {
    const pos = R.dust.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * (1.2 + (i % 5) * 0.3);
      if (y < GENKAN_Y) y = 1.9;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }
  if (danger && !lastDanger && Math.abs(player.z + 5) < 2.5) SND.playTap(0.12);
  lastDanger = danger;
  // パラパラの間は高い所の小物がカタカタ
  if (R.highItems) {
    const tt = performance.now() / 1000;
    R.highItems.forEach((o, i) => {
      if (o.parent !== scene || !o.visible || o.position.y < 0.3) return;
      o.rotation.x = danger ? Math.sin(tt * 34 + i) * 0.07 : o.rotation.x * 0.8;
    });
  }
}

/* ---------------------------------------------------------
 * 起動
 * --------------------------------------------------------- */
resetWorld();
resize();
// シェーダーを先にまとめてコンパイル（対応GPUでは並列で行われ、最初の操作時のカクつきを防ぐ）
try {
  if (renderer.extensions.has("KHR_parallel_shader_compile")) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);
} catch { /* 非対応環境はそのまま */ }
loop();
window.__g3dReady = true;
// テスト・デバッグ用
window.__g3d = {
  get state() { return state; },
  world, player, eq, R, L, scene, renderer, M, camera, tapProxies, TAP_RANGE,
  pick(x, y) { const t = pickTarget(x, y); return t ? { ...t, can: !!actionFor(t), dist: targetDistance(t) } : null; },
  screenOf(type, id) { const p = tapProxies.find((q) => q.target.type === type && q.target.id === id); if (!p) return null; const v = p.mesh.getWorldPosition(new THREE.Vector3()).project(camera); const r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, z: v.z, dist: targetDistance(p.target) }; },
  lookAt(x, y, z) { const a = lookAngles(player.x, player.z, floorAt(player.z) + player.eye, x, y, z); player.yaw = a.yaw; player.pitch = a.pitch; },
  startPart, startPlay, doAction, tryStartTest,
  get elapsed() { return elapsed; }, set elapsed(v) { elapsed = v; },
  get remaining() { return remaining(); }, held, get attempt() { return attempt; }, nearestBox,
  get headPhase() { return headT % HEAD_CYCLE; }, get timerOn() { return timerOn; },
  mapColors(x, z, r = 5) { const d = Math.min(2, window.devicePixelRatio || 1); const cx = Math.round(mx(x) * d), cy = Math.round(mz(z) * d); const px = mapCtx.getImageData(cx - r, cy - r, r * 2 + 1, r * 2 + 1).data; let orange = 0, green = 0; for (let i = 0; i < px.length; i += 4) { const [R, G, B] = [px[i], px[i + 1], px[i + 2]]; if (R > 200 && G > 80 && G < 150 && B < 90) orange++; if (G > 140 && R < 110 && B > 100 && B < 160) green++; } return { orange, green }; },
  mapPixel(x, z) { const d = Math.min(2, window.devicePixelRatio || 1); const p = mapCtx.getImageData(Math.round(mx(x) * d), Math.round(mz(z) * d), 1, 1).data; return [p[0], p[1], p[2], p[3]]; },
  get action() { return curAction; },
  get injuries() { return run.injuries; },
  teleport(x, z) { player.x = x; player.z = z; },
  walkable, loadRec,
};
$("loading").classList.add("is-done");
setTimeout(() => ($("loading").hidden = true), 500);
const startParam = parseInt(params.get("part"), 10);
if ([0, 1, 2, 3].includes(startParam)) {
  if (startParam === 3) world.measures = new Set(loadRec().measures || []);
  startPart(startParam);
} else {
  showTitle();
}
