/* =========================================================
 * 3D避難モード「地震発生！リビングから玄関へ逃げろ」
 * Three.js（CDN / ES Modules）・ビルド不要
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import * as TX from "./textures.js";
import * as SND from "./audio3d.js";
import { HAZARDS } from "./hazards3d.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SPEED = Math.min(10, Math.max(0.2, parseFloat(params.get("speed")) || 1)); // テスト用の時間倍率
const IS_TOUCH = matchMedia("(pointer: coarse)").matches;
const LOW_POWER = IS_TOUCH || Math.min(screen.width, screen.height) < 700;

const EYE = { adult: 1.58, child: 0.92 }; // 目の高さ（身長170cm／100cm相当）
const STEP_Z = -5.0; // 上がり框（玄関の段差）
const GENKAN_Y = -0.2;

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
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW_POWER ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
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
  wall: std({ map: TX.wallTexture([1, 1]), roughness: 0.92 }),
  wallHall: std({ map: TX.wallTexture([1, 1], [236, 229, 216]), roughness: 0.92 }),
  ceiling: std({ map: TX.ceilingTexture([1, 1]), roughness: 0.95 }),
  baseboard: std({ color: 0x6b4a33, roughness: 0.6 }),
  trim: std({ map: TX.woodFurnitureTexture(32, 70, 4), roughness: 0.55 }),
  woodLight: std({ map: TX.woodFurnitureTexture(34, 64, 5), roughness: 0.55 }),
  woodMid: std({ map: TX.woodFurnitureTexture(26, 46, 6), roughness: 0.5 }),
  woodDark: std({ map: TX.woodFurnitureTexture(20, 30, 7), roughness: 0.5 }),
  white: std({ color: 0xf3efe8, roughness: 0.5 }),
  ceramic: std({ color: 0xf7f3ea, roughness: 0.25 }),
  black: std({ color: 0x15161a, roughness: 0.45 }),
  screen: std({ color: 0x0b0d12, roughness: 0.12, metalness: 0.4 }),
  metal: std({ color: 0xb9b6ae, roughness: 0.3, metalness: 0.85 }),
  darkMetal: std({ color: 0x4a4845, roughness: 0.35, metalness: 0.8 }),
  alu: std({ color: 0xa39a8c, roughness: 0.4, metalness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0xcfe3ea, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false,
  }),
  sofa: std({ map: TX.fabricTexture("#7d8f86"), roughness: 0.95 }),
  sofaDark: std({ map: TX.fabricTexture("#66776f"), roughness: 0.95 }),
  cushion: std({ map: TX.fabricTexture("#d9b38c"), roughness: 0.95 }),
  curtain: std({ map: TX.fabricTexture("#d8c7a6"), roughness: 0.95, side: THREE.DoubleSide }),
  rug: std({ map: TX.rugTexture(), roughness: 1 }),
  leaf: std({ color: 0x4f7a4a, roughness: 0.8, side: THREE.DoubleSide }),
  pot: std({ color: 0xc4b6a2, roughness: 0.7 }),
  tile: std({ map: TX.tileTexture([1, 1]), roughness: 0.6 }),
  door: std({ map: TX.woodFurnitureTexture(24, 36, 9), roughness: 0.45 }),
  roomDoor: std({ map: TX.woodFurnitureTexture(33, 72, 10), roughness: 0.5 }),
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
const bookPalette = [0x7a3b2e, 0x2f4f6f, 0xc9a227, 0x4c6b4a, 0xd8cfc0, 0x8a5a83, 0xb65f3a, 0x30343a, 0x9b2f3a, 0x5f7f99, 0xe1d3b1];
const bookMats = bookPalette.map((c) => std({ color: c, roughness: 0.7 }));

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
const R = {}; // シーン内の参照

function buildShell() {
  // 床
  floorPlane(-2.4, 2.4, 0, 6, 0, std({ map: TX.woodFloorTexture([1, 1]), roughness: 0.5 }), 1.25);
  const hallTex = TX.woodFloorTexture([1, 1]);
  hallTex.center.set(0.5, 0.5);
  hallTex.rotation = Math.PI / 2;
  floorPlane(-0.65, 0.65, STEP_Z, 0.05, 0, std({ map: hallTex, roughness: 0.5 }), 1.25);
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
  const pillow = B(0.38, 0.34, 0.12, M.cushion, -0.75, 0.52, 0.02, sofa);
  pillow.rotation.set(-0.25, 0.3, 0.12);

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
  cyl(0.05, 0.06, 0.16, M.pot, 0.05, 0.46, -0.65, tvb, 16);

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
      const mat = bookMats[Math.floor(rnd() * bookMats.length)];
      const book = B(d, h, t, mat, -0.02 - d / 2, y + 0.022, z + t / 2, shelf);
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
    const g = plane(z2 - z1 - 0.08, 1.63, M.glass, win);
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
  const curtainGeo = new THREE.PlaneGeometry(0.42, 1.95, 16, 1);
  const pos = curtainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 38) * 0.03);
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
  for (let i = 0; i < 70; i++) {
    const m = new THREE.Mesh(shardGeos[i % shardGeos.length], M.shard);
    m.visible = false;
    const spread = Math.pow(Math.random(), 0.8);
    m.userData.target = new THREE.Vector3(
      2.3 - spread * 2.5,
      0.004 + Math.random() * 0.004,
      0.5 + Math.random() * 1.9 + (Math.random() - 0.5) * spread * 0.6,
    );
    m.userData.start = new THREE.Vector3(2.38, 0.5 + Math.random() * 1.5, 0.7 + Math.random() * 1.6);
    scene.add(m);
    R.shards.push(m);
  }
  // キラキラ（暗い中でも危険が分かるように）
  const sparkGeo = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 40; i++) {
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
  slippers.position.set(-0.05, 0, 3.15);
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
  const boxA = B(0.46, 0.36, 0.42, cb[0], -0.15, 0, -2.2);
  const boxB = B(0.38, 0.28, 0.34, cb[1], -0.12, 0.36, -2.22);
  boxB.rotation.y = 0.2;
  const boxC = B(0.42, 0.3, 0.36, cb[2], 0.28, 0, -2.68);
  boxC.rotation.y = -0.35;
  // 紙袋
  const bag = new THREE.Group();
  B(0.28, 0.32, 0.14, std({ color: 0xb08a5a, roughness: 0.95 }), 0, 0, 0, bag);
  const hgeo = new THREE.TorusGeometry(0.06, 0.006, 6, 12, Math.PI);
  for (const hz of [-0.04, 0.04]) {
    const h = new THREE.Mesh(hgeo, std({ color: 0x8a6a40 }));
    h.position.set(0, 0.32, hz);
    bag.add(h);
  }
  bag.position.set(0.4, 0, -1.9);
  bag.rotation.y = 0.4;
  scene.add(bag);
  R.boxes = [boxA, boxB, boxC, bag];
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
function buildLights() {
  L.hemi = new THREE.HemisphereLight(0xfff1e0, 0x5a4636, 0.75);
  scene.add(L.hemi);

  L.living = new THREE.SpotLight(0xffd9a8, 34, 0, 1.2, 0.7, 2);
  L.living.position.set(0, 2.34, 3);
  L.living.target.position.set(0, 0, 3);
  L.living.castShadow = true;
  L.living.shadow.mapSize.set(LOW_POWER ? 1024 : 2048, LOW_POWER ? 1024 : 2048);
  L.living.shadow.bias = -0.0004;
  L.living.shadow.normalBias = 0.02;
  L.living.shadow.camera.near = 0.2;
  L.living.shadow.camera.far = 8;
  scene.add(L.living, L.living.target);

  L.sun = new THREE.DirectionalLight(0xffc48a, 2.2);
  L.sun.position.set(7, 3.4, 0.6);
  L.sun.target.position.set(0, 0, 1.9);
  L.sun.castShadow = true;
  L.sun.shadow.mapSize.set(1024, 1024);
  Object.assign(L.sun.shadow.camera, { left: -3.5, right: 3.5, top: 3, bottom: -3, near: 2, far: 14 });
  L.sun.shadow.bias = -0.0006;
  L.sun.shadow.normalBias = 0.03;
  scene.add(L.sun, L.sun.target);

  // 天井・壁上部を照らす補助光（照明器具からの拡散光）
  L.livingFill = new THREE.PointLight(0xffe2bc, 5, 0, 2);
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
  L.flash = new THREE.SpotLight(0xfff6e0, 0, 12, 0.42, 0.55, 1.5);
  L.flash.position.set(0.12, -0.25, 0.05);
  L.flash.target.position.set(0, -0.6, -2);
  camera.add(L.flash, L.flash.target);

  L.base = { hemi: 0.75, living: 34, sun: 2.2, hall: 16, genkan: 3.2 };
}

/** 明るさ（0〜1）を照明に反映 */
const lightLevel = { living: 1, hall: 1, genkan: 1, hemi: 1 };
function applyLights() {
  L.living.intensity = L.base.living * lightLevel.living;
  L.livingFill.intensity = 5 * lightLevel.living;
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
 * ハザード（当たり判定・マーカー）
 * --------------------------------------------------------- */
const HZ = [
  { boxes: [[-2.2, 0.95, 2.6, 0.6, 1.95, 1.05], [-1.2, 0.2, 2.6, 2.0, 0.45, 1.0]], marker: [-1.95, 2.12, 2.6], okPos: [-1.1, 0.65, 2.6] },
  { boxes: [[1.0, 0.12, 1.4, 2.8, 0.3, 2.3], [2.3, 1.2, 1.5, 0.25, 1.8, 1.9]], marker: [1.25, 0.55, 1.35], okPos: [1.6, 0.35, 1.3] },
  { boxes: [[0, 0.35, -2.4, 1.3, 0.75, 1.1]], marker: [0, 0.98, -2.35], okPos: [-0.42, 0.95, -2.3] },
  { boxes: [[0.35, 1.25, -5.4, 1.3, 1.5, 1.8]], marker: [0.42, 1.48, -5.55], okPos: [0.55, 1.35, -5.6] },
  { boxes: [[0, 0.6, -6.35, 1.6, 1.7, 0.6]], marker: [0, 1.55, -6.3], okPos: [-0.7, 0.75, -5.6] },
];
const proxies = [];
const proxyMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
const markerTex = { warn: TX.warnMarkerTexture(), ok: TX.okMarkerTexture() };
function buildHazards() {
  HZ.forEach((h, i) => {
    h.boxes.forEach(([x, y, z, w, hh, d]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), proxyMat);
      m.position.set(x, y, z);
      m.userData.hazard = i;
      scene.add(m);
      proxies.push(m);
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex.warn, depthTest: false, transparent: true, fog: false }));
    s.position.set(...h.marker);
    s.scale.setScalar(0.26);
    s.renderOrder = 10;
    s.visible = false;
    s.userData.hazard = i;
    scene.add(s);
    h.sprite = s;
    proxies.push(s);
  });
}

/* 床の移動マーカー */
let floorMarker;
function buildFloorMarker() {
  floorMarker = new THREE.Group();
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, 0.75),
    new THREE.MeshBasicMaterial({ map: TX.floorMarkerTexture(), transparent: true, depthWrite: false, fog: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 5;
  m.userData.floorMarker = true;
  floorMarker.add(m);
  floorMarker.visible = false;
  floorMarker.userData.mesh = m;
  scene.add(floorMarker);
}

/* ---------------------------------------------------------
 * ルート（一本道のウェイポイント）
 * --------------------------------------------------------- */
const WP = [
  { x: -0.45, z: 4.85, look: [0.4, 1.1, 2.0] },
  { x: 0.8, z: 3.4, hazard: 0, look: [-2.1, 1.1, 2.6] },
  { x: 0.5, z: 2.6, hazard: 1, look: [1.3, 0.2, 1.3] },
  { x: 0.0, z: -0.85, hazard: 2, look: [0, 0.3, -2.4], via: [[0.12, 0.4]] },
  { x: 0.0, z: -3.55, hazard: 3, look: [0.5, 1.15, -5.5] },
  { x: 0.0, z: -4.78, hazard: 4, look: [0, 0.75, -6.5] },
  { x: 0.0, z: -6.1, final: true },
];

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
const wait = (sec) => tween(sec, () => {}, ease.linear);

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
  x: WP[0].x, z: WP[0].z,
  yaw: 0, pitch: -0.05,
  view: "adult", eye: EYE.adult, crouch: 0, bob: 0,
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
    s * 0.04 * Math.sin(t * 9.7 + phases[7]),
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
 * UI
 * --------------------------------------------------------- */
const ui = {
  guide: $("guide"),
  forward: $("btn-forward"),
  toast: $("toast3d"),
  modal: $("modal3d"),
  badges: $("badges"),
  chips: $("hud-chips"),
};
let toastTimer = 0;
function toast(msg, good = false, ms = 2600) {
  ui.toast.textContent = msg;
  ui.toast.classList.toggle("is-good", good);
  ui.toast.classList.add("is-show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove("is-show"), ms);
}
function guide(msg, warn = false) {
  if (!msg) {
    ui.guide.hidden = true;
    return;
  }
  ui.guide.hidden = false;
  ui.guide.textContent = msg;
  ui.guide.classList.toggle("is-warn", warn);
}
function addBadge(text) {
  const b = document.createElement("span");
  b.className = "badge";
  b.textContent = text;
  ui.badges.appendChild(b);
}
function renderChips() {
  ui.chips.innerHTML = "";
  HAZARDS.forEach((h, i) => {
    const li = document.createElement("li");
    li.textContent = h.icon;
    li.title = h.title;
    if (resolved.has(i)) li.classList.add("is-done");
    else if (currentHazard() === i) li.classList.add("is-current");
    ui.chips.appendChild(li);
  });
  $("resolved-count").textContent = resolved.size;
}

/* ---------------------------------------------------------
 * ゲーム状態
 * --------------------------------------------------------- */
let state = "title"; // title | intro | play | moving | modal | action | clear
let wpIndex = 0;
const resolved = new Set();
const resolvedLog = [];
let startTime = 0;
let slippersOn = false;

function currentHazard() {
  const h = WP[wpIndex].hazard;
  return h != null && !resolved.has(h) ? h : null;
}

function updateMarkers() {
  const ch = state === "play" || state === "modal" ? currentHazard() : null;
  HZ.forEach((h, i) => {
    const done = resolved.has(i);
    h.sprite.visible = i === ch || done;
    if (done && h.sprite.material.map !== markerTex.ok) {
      h.sprite.material.map = markerTex.ok;
      h.sprite.material.depthTest = true;
      h.sprite.material.needsUpdate = true;
      h.sprite.position.set(...h.okPos);
    }
  });
  const showFloor = state === "play" && ch == null && wpIndex < WP.length - 1;
  floorMarker.visible = showFloor;
  if (showFloor) {
    const n = WP[wpIndex + 1];
    floorMarker.position.set(n.x, floorAt(n.z) + 0.012, n.z);
    floorMarker.rotation.y = Math.atan2(-(n.x - player.x), -(n.z - player.z));
  }
}

function updateControls() {
  const f = ui.forward;
  f.classList.remove("is-inspect");
  if (state !== "play") {
    f.disabled = true;
    updateMarkers();
    return;
  }
  f.disabled = false;
  const ch = currentHazard();
  if (ch != null) {
    f.textContent = "⚠ 目の前の危険をしらべる";
    f.classList.add("is-inspect");
    guide(`⚠ ${HAZARDS[ch].catch}「！」をタップしてしらべよう`, true);
  } else {
    f.textContent = "前へ進む ▲";
    guide(wpIndex === 0 ? "揺れがおさまった！ 玄関へ避難しよう。光るマーカーか「前へ進む」で移動" : "光るマーカーをタップするか「前へ進む」で進もう");
  }
  renderChips();
  updateMarkers();
}

function setView(v) {
  player.view = v;
  document.querySelectorAll(".view-btn").forEach((b) => {
    const on = b.dataset.view === v;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
  $("m-kodomo-sec").classList.toggle("is-emph", v === "child");
  if (state === "play" || state === "moving") {
    toast(v === "child" ? "👧 子ども目線（100cm）に切りかえたよ。見え方のちがいに注目！" : "🧑 大人目線（170cm）に切りかえたよ", false, 2000);
  }
}

/* ---------------------------------------------------------
 * 移動
 * --------------------------------------------------------- */
async function moveTo(i, { speed = 1.35, keepState = false } = {}) {
  if (!keepState) {
    state = "moving";
    updateControls();
  }
  const to = WP[i];
  const pts = [...(to.via || []).map(([x, z]) => ({ x, z })), { x: to.x, z: to.z }];
  let stepAcc = 0;
  for (const p of pts) {
    const x0 = player.x;
    const z0 = player.z;
    const dist = Math.hypot(p.x - x0, p.z - z0);
    if (dist < 0.01) continue;
    const yaw0 = player.yaw;
    const p0 = player.pitch;
    const dy = angleDelta(yaw0, Math.atan2(-(p.x - x0), -(p.z - z0)));
    let last = 0;
    await tween(dist / speed, (k) => {
      player.x = x0 + (p.x - x0) * k;
      player.z = z0 + (p.z - z0) * k;
      const tk = Math.min(1, k * 3);
      player.yaw = yaw0 + dy * ease.inOut(tk);
      player.pitch = p0 + (-0.12 - p0) * ease.inOut(tk);
      const d = (k - last) * dist;
      last = k;
      player.bob += d * 9;
      stepAcc += d;
      if (stepAcc > 0.55) {
        stepAcc = 0;
        const onGlass = player.x > -0.4 && player.z > 0.3 && player.z < 2.5;
        if (onGlass) SND.playCrunch();
        else SND.playStep();
      }
    }, ease.linear);
  }
  player.bob = 0;
  wpIndex = i;
  if (to.look) await turnTo(to.look, 0.7);
  if (to.final || keepState) return;
  state = "play";
  if (currentHazard() != null) SND.playWarn();
  updateControls();
}

function forward() {
  if (state !== "play") return;
  const ch = currentHazard();
  if (ch != null) {
    openHazard(ch);
    return;
  }
  if (wpIndex < WP.length - 1) moveTo(wpIndex + 1);
}

/* ---------------------------------------------------------
 * 危険の解説
 * --------------------------------------------------------- */
function openHazard(i) {
  const h = HAZARDS[i];
  state = "modal";
  $("m-no").textContent = i + 1;
  $("m-area").textContent = h.area;
  $("m-icon").textContent = h.icon;
  $("m-title").textContent = h.title;
  $("m-catch").textContent = h.catch;
  $("m-why").textContent = h.why;
  $("m-kodomo").textContent = h.kodomo;
  $("m-how").textContent = h.how;
  const ul = $("m-prevent");
  ul.innerHTML = "";
  h.prevent.forEach((p) => {
    const li = document.createElement("li");
    li.textContent = p;
    ul.appendChild(li);
  });
  $("m-action").textContent = `${h.actionLabel} ▶`;
  $("m-action").dataset.hazard = i;
  ui.modal.hidden = false;
  ui.modal.querySelector(".modal3d-body").scrollTop = 0;
  guide(null);
  SND.playChime();
  setTimeout(() => $("m-action").focus({ preventScroll: true }), 50);
}

async function doAction() {
  const i = Number($("m-action").dataset.hazard);
  ui.modal.hidden = true;
  state = "action";
  updateControls();
  await ACTIONS[i]();
  resolved.add(i);
  resolvedLog.push(i);
  SND.playChime();
  toast(`✅ ${HAZARDS[i].result}`, true, 3200);
  renderChips();
  if (i === 4) {
    await exitHouse();
    return;
  }
  state = "play";
  updateControls();
}

const ACTIONS = [
  // 1) 本棚：はなれて進むと、余震で倒れる
  async () => {
    guide("本棚の高さ以上、はなれた所を通ろう…");
    await wait(0.6);
    shake = 0.45;
    SND.startRumble();
    SND.setRumble(0.4);
    await wait(0.5);
    const p = R.shelfPivot;
    const r0 = p.rotation.z;
    wobblers.forEach((w) => { if (w.obj === p) w.disabled = true; });
    await tween(1.0, (k) => { p.rotation.z = r0 + (-Math.PI / 2 - r0) * k; }, ease.in);
    SND.playThud(0.8);
    shake = 0.9;
    await tween(0.25, (k) => { p.rotation.z = -Math.PI / 2 + Math.sin(k * Math.PI) * 0.05; }, ease.linear);
    p.rotation.z = -Math.PI / 2;
    turnTo([-1.1, 0.1, 2.6], 0.6);
    await wait(0.4);
    shake = 0;
    SND.stopRumble();
    await wait(0.3);
  },
  // 2) ガラス片：スリッパをはく
  async () => {
    const s = R.slippers;
    await turnTo([s.position.x, 0, s.position.z], 0.6);
    const start = s.position.clone();
    await tween(0.8, (k) => {
      s.position.set(
        start.x + (player.x - start.x) * k,
        start.y + Math.sin(k * Math.PI) * 0.4,
        start.z + (player.z - start.z) * k,
      );
      s.scale.setScalar(1 - k * 0.7);
    });
    s.visible = false;
    slippersOn = true;
    SND.playClick();
    addBadge("🩴 スリッパ着用");
    await turnTo([0.1, 0.4, 0], 0.6);
  },
  // 3) 段ボール：懐中電灯で照らしてよける
  async () => {
    SND.playClick();
    await tween(0.3, (k) => { L.flash.intensity = 18 * k; }, ease.out);
    addBadge("🔦 懐中電灯ON");
    await wait(0.5);
    const [a, b, c, bag] = R.boxes;
    const moves = [
      [a, -0.42, 0.18, -2.05, 0],
      [b, -0.42, 0.36 + 0.14, -2.05, 0.05],
      [c, -0.43, 0.15, -2.55, 0],
      [bag, -0.5, 0, -2.95, Math.PI / 2],
    ];
    for (const [o, x, y, z, ry] of moves) {
      const p0 = o.position.clone();
      const r0 = o.rotation.clone();
      SND.playTap(0.2);
      await tween(0.45, (k) => {
        o.position.set(p0.x + (x - p0.x) * k, p0.y + (y - p0.y) * k + Math.sin(k * Math.PI) * 0.1, p0.z + (z - p0.z) * k);
        o.rotation.set(r0.x * (1 - k), r0.y + (ry - r0.y) * k, r0.z * (1 - k));
      });
    }
    await wait(0.2);
  },
  // 4) 頭上：頭を守って通る（余震で花びんが落ちる）
  async () => {
    $("head-guard").hidden = false;
    player.crouch = 0.12;
    shake = 0.35;
    SND.startRumble();
    SND.setRumble(0.3);
    pendSwing.amp = 0.4;
    const mv = moveTo(5, { speed: 1.5, keepState: true });
    await wait(0.5);
    // 花びんが落ちて割れる
    const v = R.vase;
    drop(v, {
      vel: new THREE.Vector3(-0.9, 0.5, 0.3), ang: new THREE.Vector3(2, 0, 5), floorY: GENKAN_Y, restY: 0.05, sound: "none",
      onLand: (o) => { o.visible = false; shatter(o.position, 0x3f6f8f, 12, GENKAN_Y); return "remove"; },
    });
    const daruma = R.cabItems[2];
    drop(daruma, {
      vel: new THREE.Vector3(-0.6, 0.3, -0.2), ang: new THREE.Vector3(4, 1, 3), floorY: GENKAN_Y, restY: 0.06,
      restQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 1, Math.PI / 2)),
    });
    // 鏡がずれる
    const m = R.mirror;
    tween(0.4, (k) => { m.rotation.x = 0.25 * k; }, ease.out);
    await mv;
    shake = 0;
    SND.stopRumble();
    $("head-guard").hidden = true;
    player.crouch = 0;
    await wait(0.4);
  },
  // 5) ドア：物をどけて開ける
  async () => {
    const us = R.umbrella;
    const sc = R.storage;
    const u0 = us.position.clone();
    const ur = us.rotation.clone();
    await tween(0.8, (k) => {
      us.position.set(u0.x + (-0.75 - u0.x) * k, GENKAN_Y + Math.sin(k * Math.PI) * 0.15, u0.z + (-5.35 - u0.z) * k);
      us.rotation.set(ur.x * (1 - k), ur.y * (1 - k), ur.z * (1 - k));
    });
    SND.playTap(0.3);
    const s0 = sc.position.clone();
    const sr = sc.rotation.clone();
    await tween(0.7, (k) => {
      sc.position.set(s0.x + (-0.7 - s0.x) * k, GENKAN_Y, s0.z + (-5.85 - s0.z) * k);
      sc.rotation.set(sr.x * (1 - k), sr.y + (Math.PI / 2 - sr.y) * k, sr.z * (1 - k));
    });
    SND.playTap(0.3);
    await turnTo([0.3, 1.0, -6.6], 0.5);
    // レバーを下げてドアを開ける
    const hd = R.doorHandle;
    await tween(0.25, (k) => { hd.rotation.z = 0.5 * k; });
    SND.playDoor();
    const d = R.door;
    tween(0.25, (k) => { hd.rotation.z = 0.5 * (1 - k); });
    await tween(1.3, (k) => {
      d.rotation.y = 1.45 * k;
      L.outside.intensity = 9 * k;
      L.doorGlow.intensity = 0.6 + 2 * k;
    });
  },
];

async function exitHouse() {
  state = "moving";
  updateControls();
  guide("外へ避難しよう！");
  await moveTo(6, { speed: 1.4 });
  $("fade").classList.add("is-on");
  const x0 = player.x;
  const z0 = player.z;
  await tween(1.0, (k) => {
    player.z = z0 + (-7.6 - z0) * k;
    player.x = x0 * (1 - k);
  }, ease.linear);
  showClear();
}

/* ---------------------------------------------------------
 * 地震の導入演出
 * --------------------------------------------------------- */
async function quakeIntro() {
  state = "intro";
  $("hud").hidden = false;
  $("controls").hidden = false;
  renderChips();
  updateControls();
  guide(null);
  $("eew").hidden = false;
  SND.playAlarm(5);
  await wait(2.4);
  SND.startRumble();
  $("quake-msg").hidden = false;
  // 揺れを強めていく
  await tween(1.4, (k) => { shake = 0.25 + k * 0.95; SND.setRumble(0.3 + k * 0.7); }, ease.linear);
  $("eew").hidden = true;

  // ---- 揺れの最中の出来事 ----
  let flicker = true;
  let blackout = false;
  (async () => {
    while (flicker) {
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

  // 本が落ちる
  const books = R.books.filter((b) => b.userData.row >= 1);
  const falling = books.filter((_, i) => i % 3 !== 1);
  (async () => {
    for (const b of falling) {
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

  // 本棚が傾く
  const sp = R.shelfPivot;
  tween(2.2, (k) => { sp.rotation.z = -0.17 * k; }, ease.out).then(() => addWobble(sp, 0.035, "z", 8));
  await wait(0.8);

  // 窓ガラスが割れる
  SND.playShatter(0.5);
  tween(0.3, (k) => { R.crack.material.opacity = k; });
  R.shards.forEach((s, i) => {
    s.visible = true;
    s.rotation.order = "YXZ";
    const st = s.userData.start;
    const tg = s.userData.target;
    const rx = Math.random() * 6;
    const ry = Math.random() * 6;
    const d = 0.5 + Math.random() * 0.7;
    wait(i * 0.006).then(() => tween(d, (k) => {
      s.position.set(st.x + (tg.x - st.x) * k, st.y + (tg.y - st.y) * k * k + Math.sin(k * Math.PI) * 0.25, st.z + (tg.z - st.z) * k);
      s.rotation.set(-Math.PI / 2 + rx * (1 - k), ry * (1 - k) + i, 0);
    }, ease.linear));
  });
  tween(1.5, (k) => { R.sparkle.material.opacity = k * 0.9; });
  await wait(0.7);

  // 停電（半停電）
  blackout = true;
  SND.playClick();
  tween(1.2, (k) => {
    lightLevel.hemi = 1 - k * 0.78;
    L.sun.intensity = L.base.sun * (1 - k * 0.55);
    scene.fog.color.lerpColors(FOG_DAY, FOG_DARK, k);
    scene.background.copy(scene.fog.color);
  });

  // 廊下の段ボールが崩れる
  const bb = R.boxes[1];
  const b0 = bb.position.clone();
  tween(0.6, (k) => {
    bb.position.set(b0.x + 0.35 * k, b0.y - (b0.y - 0.14) * ease.in(k), b0.z + 0.12 * k);
    bb.rotation.set(0, 0.2 + 0.8 * k, 0);
  }, ease.linear).then(() => SND.playTap(0.25));
  const bc = R.boxes[2];
  const c0 = bc.position.clone();
  tween(0.8, (k) => { bc.position.x = c0.x - 0.1 * k; bc.rotation.y = -0.35 - 0.5 * k; });

  // 玄関：傘立てが倒れ、収納ケースがドアの前へすべる
  const us = R.umbrella;
  const u0 = us.position.clone();
  tween(0.9, (k) => {
    us.position.set(u0.x + (-0.1 - u0.x) * k, GENKAN_Y + 0.11 * k, u0.z + (-6.42 - u0.z) * k);
    us.rotation.z = -Math.PI / 2 * ease.in(k);
  }, ease.linear).then(() => SND.playThud(0.35));
  const sc = R.storage;
  const s0 = sc.position.clone();
  tween(1.6, (k) => {
    sc.position.set(s0.x + (0.18 - s0.x) * k, GENKAN_Y, s0.z + (-6.25 - s0.z) * k);
    sc.rotation.y = Math.PI / 2 - 0.9 * k;
  });
  // 写真立てが倒れる
  const ph = R.cabItems[1];
  tween(0.4, (k) => { ph.rotation.z = 0.12 + (Math.PI / 2 - 0.12) * ease.in(k); ph.position.y = GENKAN_Y + 1.05 + 0.01; });
  // 鏡が傾く
  addWobble(R.mirror, 0.15, "z", 6);
  addWobble(R.tv, 0.06, "x", 7);
  addWobble(R.frame, 0.12, "x", 5);
  addWobble(R.clock, 0.15, "z", 6);
  R.cabItems.forEach((o) => { if (o !== ph) addWobble(o, 0.12, "x", 11); });

  await wait(2.2);
  // 揺れがおさまっていく
  await tween(2.4, (k) => { shake = 1.2 * (1 - k); SND.setRumble(1 - k); }, ease.out);
  shake = 0;
  SND.stopRumble();
  flicker = false;
  await wait(0.2);
  lightLevel.living = 0;
  lightLevel.hall = 0.025;
  lightLevel.genkan = 0.04;
  applyLights();
  // 傾いたまま止まる
  R.mirror.rotation.z = 0.18;
  R.frame.rotation.x = 0.1;
  R.clock.rotation.z = 0.25;
  $("quake-msg").hidden = true;
  await wait(0.4);
  startTime = performance.now();
  state = "play";
  updateControls();
  toast("停電で家の中がうす暗い…。危険に気をつけて玄関へ！", false, 3200);
  // 停電後もときどき廊下の照明がチカチカ
  (async () => {
    while (state !== "clear") {
      await wait(2 + Math.random() * 4);
      if (resolved.has(2)) continue;
      lightLevel.hall = 0.5;
      applyLights();
      await wait(0.06);
      lightLevel.hall = 0.025;
      applyLights();
    }
  })();
}

/* ---------------------------------------------------------
 * クリア
 * --------------------------------------------------------- */
function showClear() {
  state = "clear";
  SND.playFanfare();
  $("hud").hidden = true;
  $("controls").hidden = true;
  guide(null);
  ui.badges.innerHTML = "";
  const sec = Math.round((performance.now() - startTime) / 1000);
  $("clear3d-stats").textContent = `避難にかかった時間：${Math.floor(sec / 60)}分${sec % 60}秒 ／ 視点：${player.view === "child" ? "子ども（100cm）" : "大人（170cm）"}`;
  const ol = $("review3d");
  ol.innerHTML = "";
  resolvedLog.forEach((i) => {
    const h = HAZARDS[i];
    const li = document.createElement("li");
    li.innerHTML = `
      <span class="rv-icon" aria-hidden="true"></span>
      <h4 class="rv-title"><small></small><span></span></h4>
      <p class="rv-how"></p>
      <ul class="rv-prevent"></ul>`;
    li.querySelector(".rv-icon").textContent = h.icon;
    li.querySelector(".rv-title small").textContent = `${i + 1}・${h.area}`;
    li.querySelector(".rv-title span").textContent = h.title;
    li.querySelector(".rv-how").textContent = h.how;
    const ul = li.querySelector(".rv-prevent");
    h.prevent.forEach((p) => {
      const pl = document.createElement("li");
      const lab = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      lab.append(cb, document.createTextNode(p));
      pl.appendChild(lab);
      ul.appendChild(pl);
    });
    ol.appendChild(li);
  });
  $("clear3d").hidden = false;
  $("clear3d").scrollTop = 0;
}

/* ---------------------------------------------------------
 * 入力（ドラッグで見回し・タップで選択）
 * --------------------------------------------------------- */
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  if (drag) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0 };
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  if (state === "play" || state === "moving" || state === "intro" || state === "action") {
    const sens = (IS_TOUCH ? 0.0055 : 0.0045) * (68 / camera.fov);
    player.yaw += dx * sens;
    player.pitch = THREE.MathUtils.clamp(player.pitch + dy * sens, -1.25, 1.25);
  }
});
function endDrag(e) {
  if (!drag || drag.id !== e.pointerId) return;
  const isTap = drag.moved < 12 && performance.now() - drag.t < 600;
  const { sx, sy } = drag;
  drag = null;
  if (isTap) handleTap(sx, sy);
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", (e) => { if (drag && drag.id === e.pointerId) drag = null; });

function handleTap(cx, cy) {
  if (state !== "play") return;
  const rect = canvas.getBoundingClientRect();
  ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const targets = [...proxies];
  if (floorMarker.visible) targets.push(floorMarker.userData.mesh);
  const hits = raycaster.intersectObjects(targets, false);
  // マーカー優先
  const ch = currentHazard();
  const hit = hits.find((h) => h.object.userData.floorMarker || (h.object.userData.hazard === ch && ch != null)) || hits[0];
  if (!hit) return;
  const ud = hit.object.userData;
  if (ud.floorMarker) {
    moveTo(wpIndex + 1);
    return;
  }
  const hi = ud.hazard;
  if (hi === ch) {
    openHazard(hi);
  } else if (resolved.has(hi)) {
    toast(`✓ 確認ずみ：${HAZARDS[hi].title}`, true, 1800);
  } else if (hit.object.isSprite || hit.distance < 6) {
    toast("もっと近づいてから、しらべよう", false, 1600);
  }
}

window.addEventListener("keydown", (e) => {
  if (state === "modal" && e.key === "Escape") return;
  if (state !== "play" && state !== "moving") return;
  const k = e.key;
  if (k === "ArrowLeft" || k === "a") player.yaw += 0.12;
  else if (k === "ArrowRight" || k === "d") player.yaw -= 0.12;
  else if (k === "ArrowDown" || k === "s") player.pitch = Math.max(-1.25, player.pitch - 0.1);
  else if (k === "ArrowUp" || k === "w") forward();
  else if (k === "c") setView(player.view === "adult" ? "child" : "adult");
});
// iOS のピンチズームを抑止
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault());

/* ---------------------------------------------------------
 * ボタン
 * --------------------------------------------------------- */
ui.forward.addEventListener("click", forward);
$("m-action").addEventListener("click", doAction);
document.querySelectorAll(".view-btn").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
$("btn-sound3d").addEventListener("click", (e) => {
  const on = !SND.isSoundEnabled();
  SND.setSoundEnabled(on);
  e.currentTarget.textContent = on ? "🔊" : "🔇";
  e.currentTarget.setAttribute("aria-pressed", on ? "true" : "false");
});
$("btn-start3d").addEventListener("click", () => {
  SND.initAudio();
  $("intro").hidden = true;
  quakeIntro();
});
$("btn-retry3d").addEventListener("click", () => location.reload());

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
}
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", () => setTimeout(resize, 200));

const clock = new THREE.Clock();
let titleSpin = 0;
function loop() {
  const dt = Math.min(0.05, clock.getDelta()) * SPEED;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    tw.fn(tw.e(k));
    if (k >= 1) {
      tweens.splice(i, 1);
      tw.res();
    }
  }
  updateFallers(dt);
  updateWobble(dt);
  if (state === "title") {
    // タイトル中はゆっくり部屋を見回す
    titleSpin += dt;
    player.yaw = Math.sin(titleSpin * 0.25) * 0.5 + 0.1;
    player.pitch = -0.08;
  }
  updateCamera(dt);
  // マーカーの点滅
  const tt = performance.now() / 1000;
  HZ.forEach((h) => {
    if (h.sprite.visible) {
      h.sprite.scale.setScalar(h.sprite.material.map === markerTex.ok ? 0.16 : 0.24 + Math.sin(tt * 5) * 0.03);
    }
  });
  if (floorMarker.visible) {
    const s = 1 + Math.sin(tt * 4) * 0.08;
    floorMarker.scale.set(s, 1, s);
    floorMarker.userData.mesh.material.opacity = 0.7 + Math.sin(tt * 4) * 0.3;
  }
  if (R.sparkle.material.opacity > 0) R.sparkle.material.size = 0.05 + Math.abs(Math.sin(tt * 3)) * 0.05;
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

/* ---------------------------------------------------------
 * 起動
 * --------------------------------------------------------- */
buildShell();
buildLiving();
buildHallway();
buildGenkan();
buildLights();
buildHazards();
buildFloorMarker();
applyLights();
player.yaw = lookAngles(WP[0].x, WP[0].z, EYE.adult, ...WP[0].look).yaw;
resize();
loop();
window.__g3dReady = true;
window.__g3d = { get state() { return state; }, player, WP, resolved, setView, forward, openHazard }; // デバッグ用
$("loading").classList.add("is-done");
setTimeout(() => ($("loading").hidden = true), 500);
$("intro").hidden = false;
