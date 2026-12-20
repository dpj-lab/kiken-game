/* =========================================================
 * 3D避難モード「地震からにげろ！おうち防災RPG」
 *  第1部：子ども編（100cm／地震直後に逃げる）
 *  第2部：おとな編（170cm／地震の前にじっくり対策）
 *  第3部：検証ラン（100cm／対策の成果を体感）
 * Three.js（CDN / ES Modules）・ビルド不要
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import * as TX from "./textures.js?v=20261222";
import * as SND from "./audio3d.js?v=20261222";
import { ITEMS, HAZARDS, MEASURES, DUMMY, TIME_LIMIT, TIMEOUT, STORY, furi, plain } from "./hazards3d.js?v=20261222";
import { svg, injectSprite, drawIcon } from "./icons.js?v=20261222";
import { createPost } from "./post.js?v=20261222";
import * as OX from "./ouchi/textures.js?v=20261222";
import { roundedBox, cushionGeo, leafGeo, pleatGeo } from "./ouchi/geom.js?v=20261222";
import { createRoomCapture, patchEnvMaterial } from "./ouchi/envlight.js?v=20261222";
import { createSunbeam } from "./ouchi/sunbeam.js?v=20261222";
// 床の物の判定（全ステージ共通の決まり：真正面からぶつかったときだけ。かすめたら角をまわりこむ）
import { headOn, slideAround, barelyMoved } from "./core/engine.js?v=20261222";

injectSprite();

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SPEED = Math.min(10, Math.max(0.2, parseFloat(params.get("speed")) || 1)); // テスト用の時間倍率
const IS_TOUCH = matchMedia("(pointer: coarse)").matches;
const LQ = params.has("lq"); // テスト用：低画質（影なし・低解像度・画面効果なし）
/* 画質（0〜3）：3=最高（PC）／2=高（タブレット・スマホ）／1=中（環境遮蔽なし）／0=低（色の仕上げだけ。解像度も下げる）
 *  ?fx=0〜3 で固定できる（確認・テスト用）。指定がなければ、プレイ中の fps を見て自動で下げる（上げはしない） */
const FX_FORCED = params.has("fx") ? Math.max(0, Math.min(3, parseInt(params.get("fx"), 10) || 0)) : null;
/* GPU の下調べ（使い捨ての小さな WebGL で調べてすぐ閉じる）
 *  float：画面効果（3d/post.js）に必要な、半精度の浮動小数のバッファに描けるか
 *  software：GPU を使わないソフトウェア描画か（GPU が使えない学校の PC・仮想デスクトップなど）。
 *    この場合は従来どおりの軽い描画にする（画面効果・部屋の照り返しの撮影・光の筋なし。?fx= を付けたときだけ使う） */
const GL_PROBE = (() => {
  const r = { float: false, software: false };
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return r;
    r.float = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
    r.software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { /* 調べられないときは GPU ありとして扱う */ }
  return r;
})();
const SOFTWARE_GL = GL_PROBE.software && FX_FORCED === null;
const LOW_POWER = IS_TOUCH || Math.min(screen.width, screen.height) < 700 || SOFTWARE_GL;

const EYE = { adult: 1.58, child: 0.92 }; // 目の高さ（身長170cm／100cm相当）
const STEP_Z = -5.0; // 上がり框（玄関の段差）
const GENKAN_Y = -0.2;
const PR = 0.2; // プレイヤーの当たり判定の半径
// 外光（太陽）の位置と向き。窓の光の筋もこの向きで作る
const SUN_FROM = [7, 3.4, 0.6];
const SUN_AT = [0, 0, 1.9];

/* ---------------------------------------------------------
 * レンダラー・シーン
 * --------------------------------------------------------- */
const canvas = $("c3d");
let renderer;
/* 画面効果を使うときは、画面効果の側で縁のギザギザを消す（MSAA）ので、キャンバス自体のアンチエイリアスは切る
 *  （同じ大きさのバッファを二重に持たない。iPad などでメモリを節約） */
const FLOAT_RT = !LQ && !SOFTWARE_GL && GL_PROBE.float;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !FLOAT_RT, powerPreference: "high-performance" });
} catch (e) {
  window.__g3dFail?.("お使いの端末・ブラウザでは3D表示（WebGL）が使えないようです。2D版をお楽しみください。");
  throw e;
}
let post = { available: false };
if (FLOAT_RT) {
  try { post = createPost(renderer); } catch (e) { post = { available: false }; }
}
let fxLevel = !post.available ? 0 : FX_FORCED ?? (LOW_POWER ? 2 : 3);
const FX_PR = [1, 1.25, 1.5, 2]; // 画質ごとの解像度の上限（端末の devicePixelRatio まで）
const basePR = () => (LQ ? 0.5 : Math.min(window.devicePixelRatio || 1, post.available ? FX_PR[fxLevel] : 2));
if (post.available) post.setQuality(fxLevel);
renderer.setPixelRatio(basePR());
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
const FLOOR_MAPS = OX.oakFloorMaps();
const M = {
  // 壁・天井：白いビニールクロス（細かな石目のエンボス）
  wall: std({ ...OX.clothWallMaps([238, 235, 228], 11), bumpScale: 0.35, roughness: 0.9 }),
  wallHall: std({ ...OX.clothWallMaps([236, 232, 224], 12), bumpScale: 0.35, roughness: 0.9 }),
  // 天井：床・壁からの照り返しを少しの自己発光で表現（停電時は消える）
  ceiling: std({ ...OX.clothWallMaps([246, 244, 240], 21), bumpScale: 0.22, roughness: 0.95, emissive: 0x5a544b, emissiveIntensity: 1 }),
  baseboard: std({ color: 0xefebe4, roughness: 0.42 }),
  // 木部：ナチュラルオーク（建具・枠）／オーク（ローテーブル・靴箱）／チーク寄りの中間色（本棚）／ウォールナット（テレビ台・額）
  trim: std({ ...OX.panelWoodMaps({ hue: 35, sat: 28, light: 70, seed: 3 }), bumpScale: 0.35, roughness: 0.5 }),
  woodLight: std({ ...OX.panelWoodMaps({ hue: 34, sat: 34, light: 64, seed: 5 }), bumpScale: 0.45, roughness: 0.48 }),
  woodMid: std({ ...OX.panelWoodMaps({ hue: 29, sat: 40, light: 50, seed: 7 }), bumpScale: 0.45, roughness: 0.45 }),
  woodDark: std({ ...OX.panelWoodMaps({ hue: 24, sat: 30, light: 31, seed: 9 }), bumpScale: 0.45, roughness: 0.4 }),
  white: std({ color: 0xf3efe8, roughness: 0.45 }),
  ceramic: std({ color: 0xf4f0e8, roughness: 0.2 }),
  black: std({ color: 0x17181b, roughness: 0.5 }),
  screen: std({ color: 0x040507, roughness: 0.05, metalness: 0.2 }),
  metal: std({ color: 0xc8c6c0, roughness: 0.26, metalness: 0.9 }),
  darkMetal: std({ color: 0x3d3c3a, roughness: 0.35, metalness: 0.85 }),
  alu: std({ color: 0xb9b7b1, roughness: 0.3, metalness: 0.8 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0xd6e8ef, roughness: 0.02, metalness: 0.6, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6,
  }),
  // 布：リネン調の平織り（ソファはグレージュ、クッションは砂色）
  sofa: std({ ...OX.linenMaps("#a59e93", 3, 9), bumpScale: 0.7, roughness: 0.96 }),
  sofaDark: std({ ...OX.linenMaps("#8f887e", 3, 10), bumpScale: 0.7, roughness: 0.96 }),
  cushion: std({ ...OX.linenMaps("#d6a66b", 4, 11), bumpScale: 0.7, roughness: 0.95 }),
  curtain: std({ ...OX.linenMaps("#d3c6ae", 2.5, 12), bumpScale: 0.5, roughness: 0.95, side: THREE.DoubleSide }),
  rug: std({ ...OX.rugPileMaps(), bumpScale: 1.4, roughness: 1 }),
  floor: std({ ...FLOOR_MAPS, bumpScale: 0.7, roughness: 0.36, metalness: 0 }),
  pages: std({ color: 0xefe6d2, roughness: 0.9 }),
  leaf: std({ color: 0x4f7a4a, roughness: 0.8, side: THREE.DoubleSide }),
  leafTex: std({ map: OX.leafTexture(), roughness: 0.35, side: THREE.DoubleSide }),
  pot: std({ color: 0xd9d4cb, roughness: 0.55 }),
  tile: std({ map: TX.tileMaps().map, bumpMap: TX.tileMaps().bumpMap, bumpScale: 1.2, roughness: 0.7 }),
  door: std({ ...OX.panelWoodMaps({ hue: 26, sat: 34, light: 36, seed: 13 }), bumpScale: 0.4, roughness: 0.42 }),
  roomDoor: std({ ...OX.panelWoodMaps({ hue: 35, sat: 26, light: 72, seed: 15 }), bumpScale: 0.35, roughness: 0.48 }),
  coffee: std({ color: 0x3b2314, roughness: 0.15 }),
  lampOn: new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffe2b0, emissiveIntensity: 1.6 }),
  shadeFabric: std({ color: 0xe9dcc4, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x3a2a10, emissiveIntensity: 0.5 }),
  shard: new THREE.MeshStandardMaterial({
    color: 0xe6f6ff, roughness: 0.02, metalness: 0.5, transparent: true, opacity: 0.85,
    emissive: 0x6b8fa3, emissiveIntensity: 0.35, side: THREE.DoubleSide,
  }),
  frosted: new THREE.MeshStandardMaterial({ map: TX.frostedTexture(), emissive: 0xffe8c2, emissiveIntensity: 0.28, roughness: 0.4 }),
  plasticClear: new THREE.MeshStandardMaterial({ color: 0xe9eef0, roughness: 0.3, transparent: true, opacity: 0.8 }),
  rubber: std({ color: 0x2c2c2c, roughness: 0.9 }),
  plastic: std({ color: 0xf4f3ef, roughness: 0.32 }),
  fabricBlack: std({ ...OX.linenMaps("#2a2b2e", 6, 31), bumpScale: 0.6, roughness: 0.95 }),
};
// 廊下の床：同じフローリング（板はどちらも奥行き方向）。リビングの床だけ映り込みを部屋の形に合わせるので別のマテリアル
M.floorHall = M.floor.clone();
// 玄関の鏡：玄関で撮った映り込みを、玄関の箱に合わせて映す
M.mirror = new THREE.MeshStandardMaterial({ color: 0xe8edf0, metalness: 1, roughness: 0.06 });
M.contact = new THREE.MeshBasicMaterial({ map: TX.contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
M.ao = new THREE.MeshBasicMaterial({ map: TX.aoStripTexture(), transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

/* ---------------------------------------------------------
 * 環境マップ（PMREM）：室内の柔らかな映り込み
 * --------------------------------------------------------- */
const ENV_BASE = 0.55;
const ENV_MATS = [];
let ENV_SYN = null; // 作りものの環境（撮影前・撮影中に使う）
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
  ENV_SYN = env;
  pm.dispose();
  const list = [
    [M.glass, 1.6], [M.metal, 1.0], [M.darkMetal, 0.9], [M.alu, 1.0], [M.screen, 1.2], [M.ceramic, 0.8], [M.white, 0.5],
    [M.floor, 0.7], [M.floorHall, 0.7], [M.tile, 0.5], [M.woodLight, 0.6], [M.woodMid, 0.6], [M.woodDark, 0.7], [M.trim, 0.5],
    [M.door, 0.7], [M.roomDoor, 0.6], [M.plasticClear, 0.8], [M.black, 0.6], [M.mirror, 1.1],
  ];
  for (const [m, k] of list) {
    m.envMap = env;
    m.envMapIntensity = k * ENV_BASE * 1.6;
    m.userData.envBase = m.envMapIntensity;
  }
  ENV_MATS.push(...list.map(([m]) => m));
  // 廊下・玄関の素材は廊下で撮った映り込みを使う
  for (const m of [M.floorHall, M.roomDoor]) m.userData.envArea = "hall";
  for (const m of [M.tile, M.door, M.mirror]) m.userData.envArea = "genkan";
})();

/* ---------------------------------------------------------
 * 部屋の映り込みと照り返し（組み上がった部屋をキューブで撮影）
 *   リビングと廊下の2か所で撮り、映り込み（床・木部・金属・ガラス）と
 *   照り返しの光（壁・天井・布）に使う。低画質（?lq）では使わない
 * --------------------------------------------------------- */
let GI = { available: false };
if (!LQ && !SOFTWARE_GL) {
  try { GI = createRoomCapture(renderer); } catch { GI = { available: false }; }
}
const PROBE_AT = {
  living: { pos: new THREE.Vector3(0, 1.2, 3.0), min: new THREE.Vector3(-2.4, 0, 0), max: new THREE.Vector3(2.4, 2.4, 6), env: null },
  hall: { pos: new THREE.Vector3(0, 1.2, -2.5), min: new THREE.Vector3(-0.65, 0, -5), max: new THREE.Vector3(0.65, 2.4, 0), env: null },
  genkan: { pos: new THREE.Vector3(0.05, 1.15, -5.75), min: new THREE.Vector3(-0.95, GENKAN_Y, -6.6), max: new THREE.Vector3(0.95, 2.4, -5.0), env: null },
};
if (GI.available) {
  for (const m of ENV_MATS) {
    if (m === M.floor) patchEnvMaterial(m, PROBE_AT.living);
    else if (m === M.floorHall) patchEnvMaterial(m, PROBE_AT.hall);
    else if (m === M.tile || m === M.mirror) patchEnvMaterial(m, PROBE_AT.genkan);
    else patchEnvMaterial(m);
  }
}
const giSH = { living: null, hall: null, genkan: null };
let giMix = 0; // 照り返しが届いたら 0→1 へなめらかに
let envPending = 0; // 撮影までのフレーム数（0=撮らない）。起動を遅らせないよう、最初の数フレームを描いてから撮る
let envKey = ""; // 前に撮ったときの部屋の状態（同じならリトライでも撮り直さない）
const GI_K = 1.1; // 1回の照り返し＋α（多重反射の分）
function captureRoom() {
  if (!GI.available) return;
  // 目印（スプライト）は映さない。撮影中は作りものの環境と照り返しなしで写す（撮るたびに明るさが変わらないように）
  const hidden = [];
  scene.traverse((o) => {
    if ((o.isSprite || o.isPoints || o.userData.noCapture) && o.visible) {
      hidden.push(o);
      o.visible = false;
    }
  });
  for (const m of ENV_MATS) m.envMap = ENV_SYN;
  const pI = L.probe ? L.probe.intensity : 0;
  if (L.probe) L.probe.intensity = 0;
  renderer.shadowMap.needsUpdate = true;
  for (const key of ["living", "hall", "genkan"]) {
    const p = PROBE_AT[key];
    const res = GI.capture(scene, p.pos, p.env);
    p.env = res.env;
    res.sh.then((sh) => {
      if (!sh) return;
      // 床の色の照り返しが強すぎると天井がオレンジに見えるので、色みを半分ほどに抑える
      for (const c of sh.coefficients) {
        const y = 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z;
        c.set(y + (c.x - y) * 0.5, y + (c.y - y) * 0.5, y + (c.z - y) * 0.5);
      }
      giSH[key] = sh;
    });
  }
  for (const o of hidden) o.visible = true;
  if (L.probe) L.probe.intensity = pI;
  for (const m of ENV_MATS) m.envMap = PROBE_AT[m.userData.envArea || "living"].env.texture;
  renderer.setRenderTarget(null);
}
const smooth01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 照り返しの光：いる場所（リビング／廊下）と、照明・外光の明るさに合わせる */
function updateGI(realDt) {
  if (!L.probe || !giSH.living || !giSH.hall || !giSH.genkan) return;
  if (giMix < 1) {
    giMix = Math.min(1, giMix + realDt * 1.6);
    applyLights();
  }
  const sunK = L.sun.intensity / L.base.sun;
  const fl = 0.56 * lightLevel.living + 0.32 * sunK + 0.12 * lightLevel.hemi;
  // 廊下はせまく白いので照り返しが強く出る。少し控えめに
  const fh = 0.65 * (0.62 * Math.max(lightLevel.hall, lightLevel.genkan * 0.6) + 0.14 * sunK + 0.24 * lightLevel.hemi);
  const fg = 0.65 * (0.6 * lightLevel.genkan + 0.1 * sunK + 0.3 * lightLevel.hemi);
  const t = smooth01(0.6, -1.0, player.z);
  const t2 = smooth01(-4.2, -5.2, player.z);
  const a = GI_K * fl * (1 - t);
  const b = GI_K * fh * t * (1 - t2);
  const c = GI_K * fg * t2;
  const co = L.probe.sh.coefficients;
  const cl = giSH.living.coefficients;
  const ch = giSH.hall.coefficients;
  const cg = giSH.genkan.coefficients;
  for (let j = 0; j < 9; j++) co[j].copy(cl[j]).multiplyScalar(a).addScaledVector(ch[j], b).addScaledVector(cg[j], c);
  L.probe.intensity = giMix;
}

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
  m.castShadow = true; // 外光が天井を抜けて奥の壁に当たらないように
  return m;
}

/** 壁に沿った巾木 */
function baseboard(x1, x2, z1, z2, y = 0) {
  return BB(M.baseboard, x1, x2, y, y + 0.07, z1, z2, scene, { cast: false });
}

/** 壁スイッチ（ワイドスイッチ2連のプレート） */
function lightSwitch(x, y, z, rotY) {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(roundedBox(0.075, 0.125, 0.008, 0.004), M.plastic);
  plate.position.set(0, -0.0625, 0.004);
  g.add(plate);
  for (const sx of [-0.0165, 0.0165]) {
    const k = new THREE.Mesh(roundedBox(0.03, 0.095, 0.007, 0.003), M.plastic);
    k.position.set(sx, -0.0625, 0.01);
    k.rotation.x = sx < 0 ? 0.04 : -0.04;
    g.add(k);
  }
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

/** 角の丸い箱を置く（底面基準：y は底の高さ） */
function RB(w, h, d, r, mat, x, y, z, parent = scene, { cast = true, receive = true, seg = r < 0.015 ? 1 : 2 } = {}) {
  const m = new THREE.Mesh(roundedBox(w, h, d, r, seg), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}
/** 回転体（ろくろ）：[半径, 高さ] の列 */
function lathe(pts, mat, segs = 32, parent = null) {
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}
/** 壁のコンセント（2口）。rotY は壁の向き */
function outlet(x, y, z, rotY) {
  const g = new THREE.Group();
  RB(0.07, 0.12, 0.008, 0.004, M.plastic, 0, -0.06, 0, g, { cast: false });
  for (const sy of [-0.028, 0.028]) {
    for (const sx of [-0.008, 0.008]) B(0.003, 0.012, 0.004, M.black, sx, sy - 0.006, 0.005, g, { cast: false, receive: false });
  }
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  scene.add(g);
}

function buildShell() {
  // 床（リビングと廊下は同じフローリング。板は奥行き方向）
  floorPlane(-2.4, 2.4, 0, 6, 0, M.floor, 2.4);
  floorPlane(-0.65, 0.65, STEP_Z, 0.05, 0, M.floorHall, 2.4);
  floorPlane(-0.95, 0.95, -6.6, STEP_Z, GENKAN_Y, M.tile, 0.9);
  // 上がり框（段差の木。角を丸める）
  RB(1.9, 0.204, 0.1, 0.008, M.woodMid, 0, GENKAN_Y, STEP_Z - 0.01, scene, { cast: false });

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

  // 巾木（白・高さ6cm）
  const bb = (x1, x2, z1, z2, y = 0) => BB(M.baseboard, x1, x2, y, y + 0.06, z1, z2, scene, { cast: false });
  bb(-2.4, -2.39, 0, 6);
  bb(-2.4, 2.4, 5.99, 6);
  bb(2.39, 2.4, 2.4, 6);
  bb(2.39, 2.4, 0, 0.6);
  bb(2.39, 2.4, 0.6, 2.4);
  bb(-2.4, -0.65, 0, 0.01);
  bb(0.65, 2.4, 0, 0.01);
  bb(-0.65, -0.64, STEP_Z, 0);
  bb(0.64, 0.65, STEP_Z, 0);
  bb(-0.95, -0.94, -6.6, STEP_Z, GENKAN_Y);
  bb(0.94, 0.95, -6.6, STEP_Z, GENKAN_Y);

  // リビング → 廊下 の入口枠（角を丸めたオークの枠）
  RB(0.08, 2.08, 0.14, 0.006, M.trim, -0.66, 0, -0.05, scene);
  RB(0.08, 2.08, 0.14, 0.006, M.trim, 0.66, 0, -0.05, scene);
  RB(1.4, 0.06, 0.14, 0.006, M.trim, 0, 2.02, -0.05, scene);
  // 廻り縁（天井との境目・細い白）
  BB(M.baseboard, -2.4, 2.4, 2.385, 2.4, 0, 0.015, scene, { cast: false });
  BB(M.baseboard, -2.4, -2.385, 2.385, 2.4, 0, 6, scene, { cast: false });
  BB(M.baseboard, 2.385, 2.4, 2.385, 2.4, 0, 6, scene, { cast: false });

  lightSwitch(0.84, 1.25, 0.01, 0);
  lightSwitch(-0.64, 1.25, -0.4, Math.PI / 2);
}

function buildLiving() {
  // ---- ラグ（ウールのパイル・薄手） ----
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.4), M.rug);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.8, 0.006, 4.4);
  rug.receiveShadow = true;
  scene.add(rug);
  RB(2.0, 0.0055, 1.4, 0.003, std({ color: 0xcfc6b6, roughness: 1 }), 0.8, 0, 4.4, scene, { cast: false });

  // ---- ローテーブル（オーク・丸い脚） ----
  const table = new THREE.Group();
  table.position.set(0.8, 0, 4.4);
  scene.add(table);
  RB(0.95, 0.036, 0.55, 0.012, M.woodLight, 0, 0.349, 0, table);
  RB(0.84, 0.018, 0.44, 0.006, M.woodLight, 0, 0.1, 0, table);
  for (const [lx, lz] of [[-0.41, -0.21], [0.41, -0.21], [-0.41, 0.21], [0.41, 0.21]]) {
    cyl(0.02, 0.015, 0.349, M.woodLight, lx, 0, lz, table, 16);
  }
  // 雑誌（2冊）とリモコン
  const mag1 = RB(0.21, 0.006, 0.28, 0.002, std({ color: 0x8aa7b8, roughness: 0.5 }), -0.3, 0.385, 0.12, table);
  mag1.rotation.y = 0.18;
  const mag2 = RB(0.2, 0.005, 0.27, 0.002, std({ color: 0xe9e2d4, roughness: 0.5 }), -0.29, 0.391, 0.13, table);
  mag2.rotation.y = 0.05;
  const remote = RB(0.045, 0.018, 0.17, 0.008, M.black, 0.15, 0.385, 0.12, table);
  remote.rotation.y = -0.4;
  // 小さな多肉植物
  const succ = new THREE.Group();
  lathe([[0, 0], [0.04, 0], [0.045, 0.06], [0.04, 0.06], [0.036, 0.012], [0, 0.012]], M.ceramic, 24, succ);
  cyl(0.038, 0.038, 0.005, std({ color: 0x4a3a2a, roughness: 1 }), 0, 0.05, 0, succ, 16, { cast: false });
  const sLeaf = std({ color: 0x7fa37a, roughness: 0.6 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), sLeaf);
    l.scale.set(0.8, 0.6, 1.6);
    l.position.set(Math.cos(a) * 0.016 * (1 + (i % 3) * 0.4), 0.062 + (i % 3) * 0.006, Math.sin(a) * 0.016 * (1 + (i % 3) * 0.4));
    l.rotation.set(0.6, -a, 0);
    succ.add(l);
  }
  succ.position.set(0.3, 0.385, 0.14);
  table.add(succ);
  // マグ（コーヒー入り）
  const mug = new THREE.Group();
  lathe([[0, 0], [0.032, 0], [0.036, 0.004], [0.039, 0.09], [0.036, 0.09], [0.034, 0.012], [0, 0.012]], M.ceramic, 32, mug);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.035, 24), M.coffee);
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = 0.075;
  mug.add(coffee);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 10, 20, Math.PI), M.ceramic);
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.039, 0.045, 0);
  handle.castShadow = true;
  mug.add(handle);
  mug.position.set(1.15, 0.385, 4.28);
  scene.add(mug);
  R.mug = mug;
  // 誘惑ダミー：お気に入りのゲーム機（光る画面で目立つ）
  const gm = new THREE.Group();
  const gBody = new THREE.Mesh(roundedBox(0.2, 0.022, 0.09, 0.01, 3), std({ color: 0xeceef2, roughness: 0.28 }));
  gBody.position.y = 0.011;
  gBody.castShadow = true;
  gm.add(gBody);
  const gscr = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.058), new THREE.MeshBasicMaterial({ map: OX.handheldScreenTexture(), color: new THREE.Color(1.6, 1.6, 1.6) }));
  gscr.rotation.x = -Math.PI / 2;
  gscr.position.y = 0.0225;
  gm.add(gscr);
  const bez = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.068), std({ color: 0x1b1c20, roughness: 0.2 }));
  bez.rotation.x = -Math.PI / 2;
  bez.position.y = 0.0222;
  gm.add(bez);
  const btnMats = [0x3a7bd5, 0xe0533d, 0xf2b630, 0x4caf6d].map((c) => std({ color: c, roughness: 0.3 }));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    cyl(0.0055, 0.0055, 0.004, btnMats[i], 0.074 + Math.cos(a) * 0.011, 0.022, Math.sin(a) * 0.011, gm, 10, { cast: false });
  }
  B(0.022, 0.004, 0.007, M.black, -0.074, 0.022, 0, gm, { cast: false });
  B(0.007, 0.004, 0.022, M.black, -0.074, 0.022, 0, gm, { cast: false });
  gm.position.set(0.55, 0.385, 4.3);
  gm.rotation.y = 0.35;
  scene.add(gm);
  R.dummy = gm;

  // ---- ソファ（奥の壁ぎわ・リネン調の3人掛け） ----
  const sofa = new THREE.Group();
  sofa.position.set(0.7, 0, 5.62);
  scene.add(sofa);
  for (const [lx, lz] of [[-0.96, -0.31], [0.96, -0.31], [-0.96, 0.31], [0.96, 0.31]]) {
    cyl(0.018, 0.013, 0.12, M.woodDark, lx, 0, lz, sofa, 12);
  }
  RB(2.1, 0.2, 0.78, 0.035, M.sofaDark, 0, 0.12, 0, sofa);
  for (const ax of [-0.965, 0.965]) RB(0.17, 0.5, 0.78, 0.06, M.sofaDark, ax, 0.12, 0, sofa, { seg: 3 });
  RB(1.78, 0.5, 0.18, 0.05, M.sofaDark, 0, 0.3, 0.3, sofa, { seg: 3 });
  for (const sx of [-0.44, 0.44]) {
    const seat = new THREE.Mesh(cushionGeo(0.87, 0.12, 0.6, 0.05, 0.25), M.sofa);
    seat.position.set(sx, 0.38, -0.08);
    seat.castShadow = seat.receiveShadow = true;
    sofa.add(seat);
    const back = new THREE.Mesh(cushionGeo(0.86, 0.15, 0.46, 0.06, 0.35), M.sofa);
    back.rotation.x = Math.PI / 2 + 0.2;
    back.position.set(sx, 0.69, 0.13);
    back.castShadow = back.receiveShadow = true;
    sofa.add(back);
  }
  // 飾りのクッション（からし色・紺）
  const pMats = [std({ ...OX.linenMaps("#c39a45", 5, 21), bumpScale: 0.6, roughness: 0.95 }), std({ ...OX.linenMaps("#34445e", 5, 22), bumpScale: 0.6, roughness: 0.95 })];
  [[-0.66, 0.3, 0], [0.66, -0.28, 1]].forEach(([px, yaw, mi]) => {
    const p = new THREE.Mesh(cushionGeo(0.42, 0.08, 0.42, 0.04, 1.1, 3), pMats[mi]);
    p.rotation.set(Math.PI / 2 + 0.42, yaw, 0, "YXZ");
    p.position.set(px, 0.67, -0.02);
    p.castShadow = p.receiveShadow = true;
    sofa.add(p);
  });

  // クッション（装備アイテム：頭を守る）。部屋の奥（ソファの向こうの角）の床
  const cushion = new THREE.Group();
  const pillow = new THREE.Mesh(cushionGeo(0.42, 0.09, 0.4, 0.04, 1.0, 3), M.cushion);
  pillow.position.y = -0.165;
  pillow.rotation.set(0.08, 0.5, 0.05);
  pillow.castShadow = pillow.receiveShadow = true;
  cushion.add(pillow);
  cushion.position.set(2.08, 0.25, 5.62);
  scene.add(cushion);
  R.cushion = cushion;

  // ---- テレビ台（ウォールナット・引き出し2つ） ----
  const tvb = new THREE.Group();
  tvb.position.set(-2.16, 0, 4.6);
  scene.add(tvb);
  RB(0.34, 0.05, 1.5, 0.004, M.black, -0.01, 0, 0, tvb, { cast: false });
  RB(0.42, 0.41, 1.6, 0.012, M.woodDark, 0, 0.05, 0, tvb);
  for (const dz of [-0.4, 0.4]) {
    RB(0.016, 0.3, 0.774, 0.004, M.woodDark, 0.212, 0.075, dz, tvb);
    // 手かけの溝（上端の影）
    B(0.006, 0.012, 0.7, M.black, 0.219, 0.36, dz, tvb, { cast: false });
  }
  // サウンドバー
  RB(0.09, 0.065, 0.8, 0.025, M.fabricBlack, 0.1, 0.46, 0, tvb);
  // 写真立てと小さな花瓶（テレビの奥側）
  const tvPhoto = new THREE.Group();
  RB(0.015, 0.15, 0.11, 0.003, M.woodLight, 0, 0, 0, tvPhoto);
  const tpp = plane(0.085, 0.12, std({ map: TX.pictureTexture(8), roughness: 0.5 }), tvPhoto);
  tpp.rotation.y = Math.PI / 2;
  tpp.position.set(0.008, 0.075, 0);
  tvPhoto.position.set(0.08, 0.46, 0.7);
  tvPhoto.rotation.z = -0.08;
  tvb.add(tvPhoto);
  const bud = lathe([[0, 0], [0.035, 0], [0.042, 0.05], [0.025, 0.12], [0.014, 0.16], [0.018, 0.17], [0, 0.17]], std({ color: 0x9fb4ad, roughness: 0.25 }), 24, tvb);
  bud.position.set(-0.1, 0.46, 0.68);
  // 懐中電灯（装備アイテム：テレビ台の上）
  const fl = new THREE.Group();
  const yellow = std({ color: 0xf2b630, roughness: 0.38 });
  cyl(0.024, 0.024, 0.15, yellow, 0, -0.1, 0, fl, 24);
  for (const gy of [-0.07, -0.045, -0.02]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0245, 0.0035, 8, 24), M.rubber);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = gy;
    fl.add(ring);
  }
  lathe([[0.024, 0.05], [0.026, 0.06], [0.038, 0.12], [0.039, 0.135], [0.034, 0.138], [0, 0.138]], std({ color: 0x2a2b2e, roughness: 0.4, metalness: 0.3 }), 32, fl);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.032, 24), new THREE.MeshStandardMaterial({ color: 0xfff6cc, emissive: 0xfff0b0, emissiveIntensity: 0.9, roughness: 0.1 }));
  lens.rotation.x = -Math.PI / 2;
  lens.position.y = 0.139;
  fl.add(lens);
  cyl(0.024, 0.022, 0.012, M.rubber, 0, -0.112, 0, fl, 20);
  B(0.012, 0.006, 0.02, M.rubber, 0, 0.0, 0.0225, fl, { cast: false });
  fl.rotation.x = Math.PI / 2;
  fl.rotation.z = 0.3;
  fl.position.set(-2.1, 0.485, 3.98);
  scene.add(fl);
  R.flashlight = fl;

  // ---- テレビ（薄型・センタースタンド） ----
  const tv = new THREE.Group();
  tv.position.set(-2.16, 0.46, 4.6);
  scene.add(tv);
  RB(0.2, 0.008, 0.3, 0.004, M.darkMetal, -0.02, 0, 0, tv);
  RB(0.03, 0.12, 0.06, 0.008, M.darkMetal, -0.04, 0.008, 0, tv);
  RB(0.05, 0.34, 0.6, 0.02, M.black, -0.045, 0.12, 0, tv);
  const bezel = RB(0.028, 0.655, 1.14, 0.006, M.black, 0, 0.1, 0, tv);
  bezel.name = "bezel";
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.124, 0.639), M.screen);
  scr.rotation.y = Math.PI / 2;
  scr.position.set(0.0145, 0.4275, 0);
  tv.add(scr);
  B(0.004, 0.004, 0.012, std({ color: 0xff5a3c, emissive: 0xff5a3c, emissiveIntensity: 2 }), 0.015, 0.104, 0.5, tv, { cast: false });
  R.tv = tv;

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
  RB(SD, SH, 0.022, 0.004, M.woodMid, -SD / 2, 0, -SW / 2 + 0.011, shelf);
  RB(SD, SH, 0.022, 0.004, M.woodMid, -SD / 2, 0, SW / 2 - 0.011, shelf);
  RB(SD, 0.024, SW, 0.004, M.woodMid, -SD / 2, SH - 0.024, 0, shelf);
  BB(M.woodMid, -SD, -SD + 0.008, 0, SH, -SW / 2, SW / 2, shelf);
  RB(SD - 0.03, 0.07, SW - 0.044, 0.003, M.woodMid, -SD / 2 - 0.015, 0, 0, shelf);
  const shelfYs = [0.07, 0.43, 0.79, 1.15, 1.51];
  shelfYs.forEach((y) => RB(SD - 0.013, 0.022, SW - 0.044, 0.003, M.woodMid, -SD / 2 - 0.001, y, 0, shelf));
  R.books = [];
  let seed = 3;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  shelfYs.forEach((y, row) => {
    let z = -SW / 2 + 0.03;
    const end = SW / 2 - 0.03;
    // いちばん下の段は、左に布の収納ボックスを2つ
    if (row === 0) {
      for (let k = 0; k < 2; k++) {
        RB(0.26, 0.3, 0.19, 0.02, k ? M.sofaDark : M.curtain, -0.16, y + 0.022, z + 0.095, shelf, { seg: 2 });
        z += 0.2;
      }
    }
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
  // 一番上にふた付きの収納箱と陶器の花瓶
  RB(0.25, 0.16, 0.34, 0.012, M.sofa, -0.16, SH, -0.15, shelf);
  RB(0.255, 0.03, 0.345, 0.01, M.sofaDark, -0.16, SH + 0.15, -0.15, shelf);
  const vaseTop = lathe([[0, 0], [0.045, 0], [0.06, 0.06], [0.05, 0.13], [0.03, 0.17], [0.034, 0.18], [0, 0.18]], M.ceramic, 28, shelf);
  vaseTop.position.set(-0.15, SH, 0.25);
  R.shelfPivot = pivot;

  // ---- 窓（右の壁、ハザード2）：アルミの引き違い窓＋網戸 ----
  const win = new THREE.Group();
  scene.add(win);
  R.glassMat = M.glass.clone(); // 飛散防止フィルムで色が変わる
  R.win = win;
  const wx = 2.42;
  // 窓枠（外枠）
  BB(M.alu, wx - 0.05, wx + 0.06, 0.33, 0.37, 0.58, 2.42, win);
  BB(M.alu, wx - 0.05, wx + 0.06, 2.08, 2.12, 0.58, 2.42, win);
  BB(M.alu, wx - 0.05, wx + 0.06, 0.33, 2.12, 0.58, 0.62, win);
  BB(M.alu, wx - 0.05, wx + 0.06, 0.33, 2.12, 2.38, 2.42, win);
  // レール（下枠の溝）
  for (const rx of [wx - 0.02, wx + 0.02, wx + 0.05]) BB(M.darkMetal, rx - 0.003, rx + 0.003, 0.37, 0.377, 0.62, 2.38, win, { cast: false });
  // 2枚の引き違い窓
  for (const [z1, z2, off] of [[0.62, 1.55, -0.02], [1.45, 2.38, 0.02]]) {
    const xx = wx + off;
    BB(M.alu, xx - 0.016, xx + 0.016, 0.37, 0.42, z1, z2, win);
    BB(M.alu, xx - 0.016, xx + 0.016, 2.03, 2.08, z1, z2, win);
    BB(M.alu, xx - 0.016, xx + 0.016, 0.37, 2.08, z1, z1 + 0.045, win);
    BB(M.alu, xx - 0.016, xx + 0.016, 0.37, 2.08, z2 - 0.045, z2, win);
    const g = plane(z2 - z1 - 0.09, 1.61, R.glassMat, win);
    g.rotation.y = -Math.PI / 2;
    g.position.set(xx, 1.225, (z1 + z2) / 2);
    g.receiveShadow = false;
  }
  // 網戸（外側のレール・左の窓の前）
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.8, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  const sz1 = 0.64;
  const sz2 = 1.52;
  BB(M.darkMetal, wx + 0.04, wx + 0.06, 0.38, 0.41, sz1, sz2, win);
  BB(M.darkMetal, wx + 0.04, wx + 0.06, 2.04, 2.07, sz1, sz2, win);
  BB(M.darkMetal, wx + 0.04, wx + 0.06, 0.38, 2.07, sz1, sz1 + 0.025, win);
  BB(M.darkMetal, wx + 0.04, wx + 0.06, 0.38, 2.07, sz2 - 0.025, sz2, win);
  const net = plane(sz2 - sz1 - 0.05, 1.63, screenMat, win);
  net.rotation.y = -Math.PI / 2;
  net.position.set(wx + 0.05, 1.225, (sz1 + sz2) / 2);
  net.receiveShadow = false;
  // クレセント錠
  RB(0.02, 0.06, 0.03, 0.006, M.metal, wx - 0.045, 1.17, 1.5, win);
  const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 8, 16, Math.PI), M.metal);
  crescent.rotation.y = Math.PI / 2;
  crescent.position.set(wx - 0.05, 1.2, 1.5);
  win.add(crescent);
  // 窓台（内側の白い板）
  RB(0.11, 0.025, 1.9, 0.006, M.baseboard, 2.345, 0.335, 1.5, win, { cast: false });
  // ヒビ
  const crack = plane(0.93, 1.63, new THREE.MeshBasicMaterial({ map: TX.crackTexture(), transparent: true, opacity: 0, depthWrite: false }), win);
  crack.rotation.y = -Math.PI / 2;
  crack.position.set(wx - 0.035, 1.225, 1.0);
  R.crack = crack;
  // カーテンボックスとカーテン（ドレープ＋レース）
  RB(0.16, 0.12, 2.8, 0.006, M.baseboard, 2.32, 2.2, 1.5, scene, { cast: false });
  const lace = new THREE.MeshStandardMaterial({ color: 0xfbfaf6, roughness: 0.9, transparent: true, opacity: 0.62, alphaMap: OX.laceTexture(), side: THREE.DoubleSide, depthWrite: false, emissive: 0x9a9890, emissiveIntensity: 0.35 });
  for (const [cz, w] of [[0.6, 0.34], [2.4, 0.34]]) {
    const c = new THREE.Mesh(pleatGeo(w, 2.0, 5, 0.03, cz), lace);
    c.rotation.y = -Math.PI / 2;
    c.position.set(2.31, 1.19, cz);
    c.renderOrder = 2;
    scene.add(c);
  }
  for (const [cz, sd] of [[0.38, 1], [2.62, 2]]) {
    const c = new THREE.Mesh(pleatGeo(0.5, 2.08, 4, 0.05, sd), M.curtain);
    c.rotation.y = -Math.PI / 2;
    c.position.set(2.25, 1.14, cz);
    c.castShadow = true;
    c.receiveShadow = true;
    scene.add(c);
  }

  // ---- 窓から差しこむ光の筋と、光の中に舞うほこり（日だまりと同じ形） ----
  if (!LQ && post.available) {
    const toSun = new THREE.Vector3(...SUN_FROM).sub(new THREE.Vector3(...SUN_AT)).normalize();
    const winX = wx;
    // 上の階のベランダ（先端 x=4.05・下端 y=2.55）の影で、窓の上のほうには日が入らない
    const yCut = 2.55 - (4.05 - winX) * (toSun.y / toSun.x);
    const win = [0.42, Math.min(2.03, yCut), 0.665, 2.335];
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const y of [win[0], win[1]]) {
      for (const z of [win[2], win[3]]) {
        box.expandByPoint(v.set(winX, y, z));
        box.expandByPoint(v.set(winX, y, z).addScaledVector(toSun, -y / toSun.y));
      }
    }
    box.min.y = 0.004;
    box.max.x = Math.min(box.max.x, 2.395);
    box.expandByVector(new THREE.Vector3(0.04, 0, 0.04));
    box.max.x = Math.min(box.max.x, 2.395);
    R.sunbeam = createSunbeam({ toSun, winX, win, mull: [1.5, 0.05], box, steps: LOW_POWER ? 8 : 14, dust: LOW_POWER ? 90 : 170, strength: 0.42 });
    R.sunbeam.group.traverse((o) => { o.userData.noCapture = true; });
    scene.add(R.sunbeam.group);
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
    // 窓からリビングの中ほどまで（x -0.42〜2.3、z 0.45〜2.25。アウトはふちから GLASS_IN 内側＝inZone("glass")）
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
  R.sparkle = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
    size: 0.11, map: OX.glintTexture(), color: new THREE.Color(1.4, 1.6, 1.8), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
  }));
  scene.add(R.sparkle);

  // ---- スリッパ（窓ぎわの奥） ----
  const slippers = new THREE.Group();
  const sMat = std({ ...OX.linenMaps("#a8708e", 8, 41), bumpScale: 0.8, roughness: 0.95 });
  const soleMat = std({ color: 0xe8dccb, roughness: 0.8 });
  for (const sx of [-0.07, 0.07]) {
    const s = new THREE.Group();
    const sole = new THREE.Mesh(roundedBox(0.1, 0.022, 0.26, 0.01, 2), soleMat);
    sole.scale.set(1, 1, 1);
    sole.position.y = 0.011;
    sole.castShadow = sole.receiveShadow = true;
    s.add(sole);
    const inner = new THREE.Mesh(roundedBox(0.09, 0.008, 0.24, 0.008, 2), sMat);
    inner.position.y = 0.024;
    s.add(inner);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.12, 20, 1, true, -Math.PI / 2, Math.PI), sMat);
    top.material.side = THREE.DoubleSide;
    top.rotation.set(Math.PI / 2, 0, 0);
    top.position.set(0, 0.022, -0.055);
    top.castShadow = true;
    s.add(top);
    s.position.x = sx;
    s.rotation.y = sx * 0.6;
    slippers.add(s);
  }
  slippers.position.set(2.12, 0, 2.85);
  slippers.rotation.y = 0.5;
  scene.add(slippers);
  R.slippers = slippers;

  // ---- 天井照明（LED シーリングライト） ----
  const ceilLamp = new THREE.Group();
  const lampBottom = new THREE.MeshStandardMaterial({ color: 0xfff6e6, emissive: 0xfff1d8, emissiveMap: OX.ledCoverTexture(), emissiveIntensity: 1.6, roughness: 0.6 });
  const lampSide = std({ color: 0xf6f3ee, roughness: 0.5, emissive: 0x6a6052, emissiveIntensity: 0.6 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.3, 0.075, 64), [lampSide, lampSide, lampBottom]);
  disc.position.y = -0.0375;
  ceilLamp.add(disc);
  ceilLamp.position.set(0, 2.4, 3);
  scene.add(ceilLamp);
  R.livingLampMat = lampBottom;
  R.livingLampSide = lampSide;

  // ---- 観葉植物（ゴムの木・陶器の鉢） ----
  const plant = new THREE.Group();
  plant.position.set(-2.0, 0, 0.45);
  scene.add(plant);
  lathe([[0, 0], [0.12, 0], [0.135, 0.02], [0.155, 0.36], [0.165, 0.37], [0.15, 0.37], [0.14, 0.34], [0, 0.34]], M.pot, 40, plant);
  cyl(0.142, 0.142, 0.01, std({ color: 0x3a2a1c, roughness: 1 }), 0, 0.32, 0, plant, 24, { cast: false });
  const trunkMat = std({ color: 0x6b5a44, roughness: 0.8 });
  const stems = [[0.02, 0.01, 1.05, 0.05], [-0.03, 0.02, 0.85, -0.12], [0.01, -0.03, 1.25, 0.1]];
  let li = 0;
  for (const [sx, sz, h, lean] of stems) {
    const stem = cyl(0.008, 0.012, h - 0.33, trunkMat, sx, 0.33, sz, plant, 8);
    stem.rotation.z = lean * 0.3;
    const n = Math.round((h - 0.45) / 0.08);
    for (let k = 0; k < n; k++) {
      const y = 0.45 + k * 0.08 + (li % 2) * 0.02;
      const a = li * 2.39996;
      li++;
      const L2 = 0.2 + (k / n) * 0.05;
      const leaf = new THREE.Mesh(leafGeo(L2, L2 * 0.48, 0.25, 0.05), M.leafTex);
      leaf.position.set(sx + Math.sin(lean * 0.3) * (y - 0.33), y, sz);
      leaf.rotation.set(0, a, 0, "YXZ");
      leaf.rotateX(-0.75 - (k % 3) * 0.15);
      leaf.castShadow = true;
      plant.add(leaf);
    }
  }

  // ---- 壁時計（前の壁） ----
  const clock = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.014, 12, 48), M.woodMid);
  rim.position.z = 0.012;
  rim.castShadow = true;
  clock.add(rim);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.02, 48), M.woodMid);
  back.rotation.x = Math.PI / 2;
  clock.add(back);
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.146, 48), std({ map: OX.clockFaceTexture(), roughness: 0.5 }));
  dial.position.z = 0.0105;
  clock.add(dial);
  const glassC = new THREE.Mesh(new THREE.CircleGeometry(0.15, 48), M.glass);
  glassC.position.z = 0.024;
  clock.add(glassC);
  const hand = (w, l, z, rot, mat) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.002), mat);
    h.geometry.translate(0, l / 2 - 0.015, 0);
    h.rotation.z = rot;
    h.position.z = z;
    clock.add(h);
    return h;
  };
  hand(0.009, 0.08, 0.014, -2.1, M.black);
  hand(0.006, 0.12, 0.016, 0.6, M.black);
  hand(0.002, 0.13, 0.018, 2.4, std({ color: 0xc0392b }));
  cyl(0.008, 0.008, 0.006, M.black, 0, 0, 0, clock, 12).rotation.x = Math.PI / 2;
  clock.position.set(-1.5, 1.85, 0.02);
  scene.add(clock);
  R.clock = clock;

  // ---- 額縁（右の壁）：細い木の額・白いマット・版画 ----
  const frame = new THREE.Group();
  RB(0.025, 0.47, 0.62, 0.004, M.woodDark, 0, -0.47, 0, frame);
  const mat = plane(0.56, 0.41, std({ color: 0xf5f2ea, roughness: 0.8 }), frame);
  mat.rotation.y = -Math.PI / 2;
  mat.position.set(-0.0128, -0.235, 0);
  const pic = plane(0.42, 0.295, std({ map: OX.artPrintTexture(1), roughness: 0.6 }), frame);
  pic.rotation.y = -Math.PI / 2;
  pic.position.set(-0.0132, -0.235, 0);
  const fg = plane(0.56, 0.41, M.glass, frame);
  fg.rotation.y = -Math.PI / 2;
  fg.position.set(-0.014, -0.235, 0);
  frame.position.set(2.385, 1.55, 4.3);
  scene.add(frame);
  R.frame = frame;

  // ---- エアコン（前の壁の上・右寄り） ----
  const ac = new THREE.Group();
  RB(0.82, 0.29, 0.23, 0.045, M.plastic, 0, 0, 0, ac, { seg: 3 });
  B(0.7, 0.012, 0.004, M.darkMetal, 0, 0.035, 0.114, ac, { cast: false });
  const flap = RB(0.72, 0.035, 0.05, 0.012, std({ color: 0xe9e8e3, roughness: 0.3 }), 0, 0.01, 0.1, ac, { cast: false });
  flap.rotation.x = 0.25;
  for (let i = 0; i < 9; i++) B(0.66, 0.004, 0.004, std({ color: 0xd8d6d0, roughness: 0.4 }), 0, 0.2 + i * 0.008, 0.112, ac, { cast: false, receive: false });
  B(0.035, 0.006, 0.003, std({ color: 0x5fd48a, emissive: 0x5fd48a, emissiveIntensity: 1.2 }), 0.3, 0.08, 0.116, ac, { cast: false });
  ac.position.set(1.42, 1.98, 0.12);
  scene.add(ac);
  // 配管カバー（エアコンの右から天井近くを通って窓側の壁へ）
  RB(0.57, 0.06, 0.08, 0.015, M.plastic, 2.115, 2.14, 0.05, scene, { cast: false });
  // インターホン（廊下の入口の右）
  const ip = new THREE.Group();
  RB(0.13, 0.19, 0.03, 0.012, M.plastic, 0, 0, 0, ip, { cast: false });
  const ipScr = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.065), std({ color: 0x0d0f12, roughness: 0.1 }));
  ipScr.position.set(0, 0.125, 0.0155);
  ip.add(ipScr);
  for (let i = 0; i < 3; i++) RB(0.025, 0.012, 0.006, 0.004, std({ color: 0xdedbd4, roughness: 0.4 }), -0.033 + i * 0.033, 0.05, 0.016, ip, { cast: false });
  ip.position.set(1.12, 1.3, 0.015);
  scene.add(ip);
  // コンセント
  outlet(1.9, 0.3, 0.004, 0);
  outlet(2.396, 0.3, 3.4, -Math.PI / 2);
  outlet(-1.3, 0.3, 5.996, Math.PI);
  outlet(-2.396, 0.3, 1.6, Math.PI / 2);
}

/* ---------------------------------------------------------
 * 窓の外：ベランダ（手すり・隔て板・室外機・物干し）と街のパノラマ
 *   外は停電と関係なく昼の明るさ（自己発光をすこし足す）
 * --------------------------------------------------------- */
function buildOutside() {
  const conc = std({ ...OX.concreteMaps(176), bumpScale: 0.6, roughness: 0.92, emissive: 0x47443f, emissiveIntensity: 1 });
  const concDark = std({ ...OX.concreteMaps(150), bumpScale: 0.6, roughness: 0.92, emissive: 0x3a3834, emissiveIntensity: 1 });
  const extAlu = std({ color: 0xc9c7c1, roughness: 0.35, metalness: 0.7, emissive: 0x3a3a38, emissiveIntensity: 1 });
  const BY = -0.15; // ベランダの床（部屋より15cm低い）
  // 床・手すり壁・上の階のベランダ（天井）・袖壁
  BB(conc, 2.5, 3.97, BY - 0.2, BY, -0.8, 3.8, scene, { cast: false });
  BB(concDark, 3.82, 3.97, BY, BY + 0.45, -0.8, 3.8);
  BB(conc, 2.5, 4.05, 2.55, 2.8, -0.8, 3.8);
  BB(conc, 2.5, 3.97, BY, 2.55, -0.95, -0.8);
  // 外壁（窓のまわり。部屋の壁の外側）
  const extWall = std({ ...OX.concreteMaps(198), bumpScale: 0.4, roughness: 0.9, emissive: 0x4a4843, emissiveIntensity: 1 });
  BB(extWall, 2.5, 2.52, BY, 2.55, -0.8, 0.6, scene, { cast: false });
  BB(extWall, 2.5, 2.52, BY, 2.55, 2.4, 3.8, scene, { cast: false });
  BB(extWall, 2.5, 2.52, BY, 0.35, 0.6, 2.4, scene, { cast: false });
  BB(extWall, 2.5, 2.52, 2.1, 2.55, 0.6, 2.4, scene, { cast: false });
  // アルミの手すり（たて格子。床に縞の影を落とす）
  BB(extAlu, 3.84, 3.95, 1.0, 1.05, -0.8, 3.8);
  BB(extAlu, 3.86, 3.93, BY + 0.45, BY + 0.48, -0.8, 3.8);
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.52, 0.02), extAlu, 42);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < 42; i++) {
    mtx.makeTranslation(3.895, BY + 0.48 + 0.26, -0.75 + i * 0.109);
    bars.setMatrixAt(i, mtx);
  }
  bars.castShadow = true;
  scene.add(bars);
  // 隔て板（非常時は破って隣へ避難できる板）
  const part = new THREE.Group();
  BB(extAlu, 2.55, 3.8, BY + 0.05, BY + 0.09, 3.7, 3.76, part);
  BB(extAlu, 2.55, 3.8, BY + 1.85, BY + 1.89, 3.7, 3.76, part);
  BB(extAlu, 2.55, 2.59, BY + 0.05, BY + 1.89, 3.7, 3.76, part);
  BB(extAlu, 3.76, 3.8, BY + 0.05, BY + 1.89, 3.7, 3.76, part);
  const board = plane(1.17, 1.76, std({ map: OX.partitionTexture(), roughness: 0.8, emissive: 0xffffff, emissiveMap: OX.partitionTexture(), emissiveIntensity: 0.28 }), part);
  board.rotation.y = Math.PI;
  board.position.set(3.175, BY + 0.97, 3.725);
  scene.add(part);
  // 室外機（左の奥）
  const unit = new THREE.Group();
  const unitMat = std({ color: 0xe4e0d6, roughness: 0.6, emissive: 0x3e3c38, emissiveIntensity: 1 });
  RB(0.3, 0.56, 0.78, 0.01, unitMat, 0, 0, 0, unit);
  const fan = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), std({ color: 0x2b2c2e, roughness: 0.8 }));
  fan.position.set(0, 0.29, 0.391);
  unit.add(fan);
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.04 + i * 0.03, 0.003, 4, 32), extAlu);
    ring.position.set(0, 0.29, 0.393);
    unit.add(ring);
  }
  RB(0.32, 0.04, 0.6, 0.005, extAlu, 0, -0.04, 0, unit);
  unit.position.set(3.6, BY + 0.04, -0.32);
  scene.add(unit);
  // 物干し金物と竿（上の階の床から吊る）
  for (const hz of [0.2, 2.9]) {
    BB(extAlu, 3.28, 3.31, 2.15, 2.55, hz - 0.015, hz + 0.015);
    BB(extAlu, 3.28, 3.31, 2.12, 2.15, hz - 0.08, hz + 0.08);
  }
  const pole = cyl(0.016, 0.016, 2.95, std({ color: 0x9fb7c9, roughness: 0.3, metalness: 0.5, emissive: 0x2b3238, emissiveIntensity: 1 }), 3.295, 2.1, 1.55, scene, 16);
  pole.rotation.x = Math.PI / 2;
  pole.position.set(3.295, 2.13, 1.55);
  // 鉢植え（ベランダの右手）
  const bp = new THREE.Group();
  lathe([[0, 0], [0.11, 0], [0.14, 0.26], [0, 0.26]], std({ color: 0xb46b45, roughness: 0.8, emissive: 0x3a2418, emissiveIntensity: 1 }), 24, bp);
  const bush = std({ color: 0x4f7e45, roughness: 0.8, emissive: 0x1a2a16, emissiveIntensity: 1 });
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), bush);
    s.position.set(Math.cos(i) * 0.07, 0.36 + (i % 3) * 0.06, Math.sin(i * 1.7) * 0.07);
    s.castShadow = true;
    bp.add(s);
  }
  bp.position.set(3.55, BY, 3.35);
  scene.add(bp);
  // 街のパノラマ（地平線は y≒1.3）
  const pano = new THREE.Mesh(new THREE.PlaneGeometry(76, 38), new THREE.MeshBasicMaterial({ map: OX.skyPanorama(), color: new THREE.Color(1.55, 1.55, 1.55), fog: false }));
  pano.rotation.y = -Math.PI / 2;
  pano.position.set(27, 1.3 + 0.05 * 38, 1.5);
  scene.add(pano);
  R.outsideWin = pano;
}

function roomDoor(x, z, side) {
  // side: 1 = 左の壁（+x 向き）, -1 = 右の壁（-x 向き）
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  scene.add(g);
  // ローカル：+z が廊下側、x が幅方向
  // 枠（角を丸めた木の額縁）と扉
  RB(0.045, 2.05, 0.04, 0.006, M.trim, -0.4, 0, 0.007, g);
  RB(0.045, 2.05, 0.04, 0.006, M.trim, 0.4, 0, 0.007, g);
  RB(0.845, 0.045, 0.04, 0.006, M.trim, 0, 2.005, 0.007, g);
  RB(0.758, 2.008, 0.035, 0.004, M.roomDoor, 0, 0, -0.006, g);
  // 框戸の溝（細い目地）と、上下のパネル
  for (const [y1, y2] of [[1.1, 1.85], [0.15, 0.9]]) {
    RB(0.6, y2 - y1, 0.008, 0.003, M.roomDoor, 0, y1, 0.013, g, { cast: false });
    BB(M.woodDark, -0.302, 0.302, y1 - 0.004, y1, 0.0115, 0.0125, g, { cast: false });
    BB(M.woodDark, -0.302, 0.302, y2, y2 + 0.004, 0.0115, 0.0125, g, { cast: false });
    BB(M.woodDark, -0.304, -0.3, y1 - 0.004, y2 + 0.004, 0.0115, 0.0125, g, { cast: false });
    BB(M.woodDark, 0.3, 0.304, y1 - 0.004, y2 + 0.004, 0.0115, 0.0125, g, { cast: false });
  }
  // 丁番
  for (const hy of [0.25, 1.75]) RB(0.012, 0.1, 0.03, 0.003, M.metal, -0.383, hy, 0.002, g, { cast: false });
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
  // ガムテープ（上面の合わせ目から側面へ）。箱といっしょに動くように子にする
  const tape = std({ color: 0xc19a5e, roughness: 0.32 });
  for (const [bx, w, h, d] of [[boxA, 0.46, 0.36, 0.42], [boxB, 0.38, 0.28, 0.34], [boxC, 0.42, 0.3, 0.36]]) {
    B(0.055, 0.002, d + 0.004, tape, 0, h / 2, 0, bx, { cast: false });
    for (const sz of [-1, 1]) B(0.055, 0.09, 0.002, tape, 0, h / 2 - 0.09, sz * (d / 2 + 0.001), bx, { cast: false });
    void w;
  }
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
  const glass = plane(0.44, 0.69, GI.available ? M.mirror : std({ color: 0x8c9ea6, roughness: 0.12, metalness: 0.35, emissive: 0x1c2428 }), mirror);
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
  // 鎖の根元の台座と、先の玉が入るスライド受け（鎖が宙に浮いて見えないように）
  B(0.018, 0.05, 0.008, M.metal, 0.604, 1.275, 0.03, leaf, { cast: false });
  B(0.09, 0.018, 0.008, M.metal, 0.757, 1.291, 0.03, leaf, { cast: false });
  B(0.084, 0.004, 0.004, M.darkMetal, 0.757, 1.298, 0.034, leaf, { cast: false });
  for (let i = 0; i < 6; i++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.0025, 4, 8), M.metal);
    link.position.set(0.62 + i * 0.016, 1.3 - Math.sin((i / 5) * Math.PI) * 0.04, 0.035);
    link.rotation.y = i % 2 ? Math.PI / 2 : 0;
    leaf.add(link);
  }
  const knobC = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), M.metal);
  knobC.position.set(0.716, 1.3, 0.038);
  leaf.add(knobC);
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

  L.sun = new THREE.DirectionalLight(0xfff1de, 5.2);
  L.sun.position.set(...SUN_FROM);
  L.sun.target.position.set(...SUN_AT);
  L.sun.castShadow = true;
  L.sun.shadow.mapSize.setScalar(LOW_POWER ? 1024 : 2048);
  fitSunShadow(L.sun);
  L.sun.shadow.bias = -0.0005;
  L.sun.shadow.normalBias = 0.025;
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

  // 照り返しの光（部屋を撮影してから中身が入る）
  if (GI.available) {
    L.probe = new THREE.LightProbe(undefined, 0);
    scene.add(L.probe);
  }

  L.base = { hemi: 0.6, living: 30, sun: 5.2, hall: 16, genkan: 3.2 };
}

/** 外光の影の範囲を家全体（ベランダ〜玄関）に合わせる。範囲の外は影にならず、廊下の壁まで日が当たって見えてしまうため */
function fitSunShadow(sun) {
  const cam = sun.shadow.camera;
  const look = new THREE.OrthographicCamera(); // 影のカメラと同じ向きの決め方（-z が光の向き）
  look.position.copy(sun.position);
  look.lookAt(sun.target.position);
  look.updateMatrixWorld(true);
  const inv = look.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const x of [-2.6, 4.4]) for (const y of [-0.3, 2.9]) for (const z of [-6.8, 6.2]) box.expandByPoint(v.set(x, y, z).applyMatrix4(inv));
  Object.assign(cam, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: Math.max(0.1, -box.max.z - 0.5), far: -box.min.z + 0.5 });
  cam.updateProjectionMatrix();
}

/** 明るさ（0〜1）を照明に反映 */
const lightLevel = { living: 1, hall: 1, genkan: 1, hemi: 1 };
function applyLights() {
  L.living.intensity = L.base.living * lightLevel.living;
  L.livingFill.intensity = 4.2 * lightLevel.living;
  M.ceiling.emissiveIntensity = Math.max(lightLevel.living, lightLevel.hall) * 0.9 * (1 - 0.75 * giMix);
  // 停電時は環境光（映り込み）も落とし、懐中電灯・センサーライトが映えるように
  const envK = 0.12 + 0.88 * Math.min(1, lightLevel.hemi);
  for (const m of ENV_MATS) m.envMapIntensity = m.userData.envBase * envK;
  L.hallFill.intensity = 1.6 * lightLevel.hall;
  L.hall.intensity = L.base.hall * lightLevel.hall;
  L.genkan.intensity = L.base.genkan * lightLevel.genkan;
  // 照り返しの光が入ったら、半球光と天井の自己発光は控えめにする
  L.hemi.intensity = L.base.hemi * lightLevel.hemi * (1 - 0.6 * giMix);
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
/** その場所をふさいでいる廊下の荷物 [x1, x2, z1, z2, 番号]（なければ null） */
function boxAt(x, z) {
  return boxObstacles().find(([x1, x2, z1, z2]) => x > x1 - PR && x < x2 + PR && z > z1 - PR && z < z2 + PR) || null;
}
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
  // 1) 本棚と天井の間に、工具のいらない突っ張り式の転倒防止（伸縮棒）を2本
  //    本棚の奥（壁側）の両端に立て、ねじを回して天井へ突っ張る
  async shelf(animate) {
    const g = new THREE.Group();
    const TOP = 1.9; // 本棚の天板の上面
    const CEIL = 2.4;
    const body = std({ color: 0xd3cdc1, roughness: 0.45, emissive: 0x2a2620, emissiveIntensity: 0.05 }); // 外筒（アイボリーの樹脂）
    const inner = std({ color: 0xe9e9e6, roughness: 0.22, metalness: 0.55 }); // 内筒（白い金属）
    const pad = std({ color: 0x8b8781, roughness: 0.9 }); // 天井・天板に当たる滑り止め（受け皿と同じ大きさで、ふちだけ見える）
    const grip = std({ color: 0x9c968c, roughness: 0.6 }); // 回して伸ばすつまみ
    const poles = [];
    for (const z of [2.22, 2.98]) {
      const p = new THREE.Group();
      p.position.set(-2.35, 0, z);
      // 下：天板に置く受け皿（滑り止め）＋外筒＋回して伸ばすつまみ
      RB(0.078, 0.008, 0.078, 0.003, pad, 0, TOP, 0, p, { cast: false });
      RB(0.075, 0.016, 0.075, 0.005, body, 0, TOP + 0.008, 0, p, { cast: false });
      cyl(0.019, 0.019, 0.25, body, 0, TOP + 0.024, 0, p, 18, { cast: false });
      const knob = cyl(0.026, 0.026, 0.035, grip, 0, TOP + 0.262, 0, p, 12, { cast: false });
      // 上：内筒と天井の受け皿（伸びる部分）
      const up = new THREE.Group();
      cyl(0.0135, 0.0135, 0.15, inner, 0, TOP + 0.296, 0, up, 14, { cast: false });
      RB(0.075, 0.016, 0.075, 0.005, body, 0, CEIL - 0.024, 0, up, { cast: false });
      RB(0.078, 0.008, 0.078, 0.003, pad, 0, CEIL - 0.008, 0, up, { cast: false });
      cyl(0.012, 0.012, 0.03, body, 0, CEIL - 0.054, 0, up, 12, { cast: false });
      p.add(up);
      g.add(p);
      poles.push({ p, up, knob });
      if (animate) {
        p.scale.setScalar(0.001);
        up.position.y = -0.16; // 縮めた状態から伸ばす
      }
    }
    scene.add(g);
    R.antiTip = g;
    for (const { p, up, knob } of poles) {
      if (animate) SND.playTap(0.25);
      await anim(animate, 0.3, (k) => p.scale.setScalar(Math.max(0.001, k)), ease.out);
      // つまみを回すと内筒が伸び、天井に当たって止まる
      await anim(animate, 0.55, (k) => { up.position.y = -0.16 * (1 - k); knob.rotation.y = k * Math.PI * 3; }, ease.out);
      if (animate) SND.playClick();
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
      const sp = m.sprite;
      // 目に近いときは小さく（見かけの大きさの上限）。真正面で画面をふさがないように
      const cap = sp.position.distanceTo(camera.position) * 0.11;
      if (!done) {
        m.doneAt = null;
        sp.visible = true;
        sp.material.opacity = 1;
        sp.material.map = getTex("wrench", () => TX.iconMarkerTexture("wrench", "rgba(31, 78, 71, 0.95)"));
        sp.scale.setScalar(Math.min(cap, m.size + Math.sin(t * 4) * 0.025));
      } else {
        // 対策済み：✓ を約2秒見せてから消す（片づけた荷物の場所に ✓ が浮いたまま残らないように。進み具合はミニマップと上の表示で分かる）
        // 数え始めは、対策の動き（片づけ・取り付け）が終わってから
        const acting = state === "action" && curAction && curAction.type === "measure" && curAction.id === m.id;
        if (m.doneAt == null || acting) m.doneAt = state === "play" || acting ? t : t - 10;
        const age = t - m.doneAt;
        const fade = age < 2 ? 1 : Math.max(0, 1 - (age - 2) / 0.6);
        sp.material.map = getTex("ok", TX.okMarkerTexture);
        sp.material.opacity = fade;
        sp.visible = fade > 0.01;
        sp.scale.setScalar(Math.min(cap, 0.17));
      }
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
    if (c.geometry && !c.geometry.userData.shared) c.geometry.dispose();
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
  buildOutside();
  buildHallway();
  buildGenkan();
  buildDetails();
  buildLights();
  applyLights();
  // 部屋の映り込み・照り返しを撮影（対策の状態が前と同じなら撮り直さない）
  const key = [...world.measures].sort().join(",");
  if (key !== envKey || !PROBE_AT.living.env) envPending = 3;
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

  // 本が落ちる（突っ張り棒で固定していても、少しは落ちる）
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
      // 箱の中心の高さ（高さ 0.28 の半分）まで落とす。0 まで下げると床に半分沈む
      bb.position.set(b0.x + (-0.42 - b0.x) * k, b0.y - (b0.y - 0.14) * ease.in(k), b0.z + (-1.6 - b0.z) * k);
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
/*
 * 床の危険は「真上を通ろうとしたときだけ」アウトにする（横を通った・足が少しかかっただけならセーフ）。
 *  ガラス片：散らばっている範囲（x -0.42〜2.3、z 0.45〜2.25。廊下入口わきの壁ぎわを除く）の、ふちから GLASS_IN 内側
 *  ドアの前：倒れた傘立て・すべってきた収納ケースの床の範囲 [x, z, 幅, 奥行き, 向き(rotation.y)]
 */
const GLASS_IN = 0.15;
const DOOR_PILE = [
  [0.33, -6.32, 0.9, 0.24, 0], // 倒れた傘立てと傘（x -0.12〜0.78）
  [0.18, -6.15, 0.42, 0.36, Math.PI / 2 - 0.9], // 収納ケース
];
const PILE_MARGIN = 0.05;
function onBox([px, pz, w, d, r], x, z, m) {
  const dx = x - px;
  const dz = z - pz;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return Math.abs(dx * c - dz * s) < w / 2 + m && Math.abs(dx * s + dz * c) < d / 2 + m;
}
function inZone(id, x, z) {
  switch (id) {
    case "shelf": return x < -1.0 && z > 1.75 && z < 3.45;
    // ガラス片の上：窓からリビング中ほどまで（廊下入口の左わき＝壁ぎわは安全）
    case "glass": return x > -0.42 + GLASS_IN && z > 0.45 + GLASS_IN && z < 2.25 - GLASS_IN && !(x < 0.2 + GLASS_IN && z < 0.95 + GLASS_IN);
    // ガラスのふち（本棚とのあいだのせまいすきま・廊下入口わきの壁ぎわ・散らばったガラスのきわ）：ゆっくりなら安全
    case "lane": return x >= -1.0 && z > 0.35 && z < 2.35 && !inZone("glass", x, z);
    case "hall": return z < -1.1 && z > -4.3;
    case "high": return z < -4.6 && z > -5.6;
    case "door": return DOOR_PILE.some((b) => onBox(b, x, z, PILE_MARGIN));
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
    if (has(m.id)) continue; // 対策済みの場所では案内カードを出さない（完了のお知らせはトーストで出す）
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
    const px = player.x;
    const pz = player.z;
    const bx = blockedBy(px + dx / steps, pz);
    if (!bx) player.x += dx / steps;
    const bz = blockedBy(player.x, pz + dz / steps);
    if (!bz) player.z += dz / steps;
    if (bx !== "box" && bz !== "box") continue;
    const o = (bx === "box" && boxAt(px + dx / steps, pz)) || (bz === "box" && boxAt(player.x, pz + dz / steps));
    if (!o) continue;
    // まっくらな廊下で、荷物に真正面からぶつかる → 転んでケガ。かすめた・横をすり抜けるときはセーフ
    if (darkHall && headOn(o, px, pz, dx, dz)) {
      die("hall");
      return;
    }
    // 角に引っかかって止まった：角をまわりこむ
    if (barelyMoved(px, pz, player.x, player.z, dx / steps, dz / steps)) {
      const to = slideAround(o, px, pz, dx / steps, dz / steps, blockedBy);
      if (to) [player.x, player.z] = to;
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

function showTitle({ rebuild = true } = {}) {
  hideOverlays();
  world.part = 1;
  world.measures = new Set();
  // 起動直後は、すでにタイトル用の世界（第1部・対策なし）を作ってあるので作り直さない
  if (rebuild) resetWorld();
  state = "title";
  showPlayUI(false);
  $("intro").hidden = false;
  $("intro").scrollTop = 0;
}

/* ---------------------------------------------------------
 * リサイズ・ループ
 * --------------------------------------------------------- */
/** ぼかした背景として見せている間（タイトル・案内カード）は解像度を下げて描画負荷を抑える */
let renderScale = 1;
function setRenderScale(k, force = false) {
  if (k === renderScale && !force) return;
  renderScale = k;
  renderer.setPixelRatio(basePR() * k);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}
/** 画質を変える（自動調整・?fx=） */
function setFx(level) {
  if (!post.available) return;
  fxLevel = Math.max(0, Math.min(3, level));
  post.setQuality(fxLevel);
  setRenderScale(renderScale, true);
}
/* プレイ中の実際のフレーム時間を見て、重いときは画質を1段ずつ下げる（iPad・スマホでもなめらかに） */
const perfWatch = { t: 0, frames: [], hold: 1.0 };
function governQuality(rawDt) {
  if (FX_FORCED !== null || fxLevel === 0 || state !== "play" || document.hidden) {
    perfWatch.frames.length = 0;
    perfWatch.t = 0;
    perfWatch.hold = 1.0;
    return;
  }
  if (perfWatch.hold > 0) { perfWatch.hold -= rawDt; return; }
  perfWatch.frames.push(Math.min(rawDt, 0.5));
  perfWatch.t += rawDt;
  if (perfWatch.t < 1.2 || perfWatch.frames.length < 5) return;
  const s = perfWatch.frames.slice().sort((a, b) => a - b);
  const med = s[s.length >> 1];
  perfWatch.frames.length = 0;
  perfWatch.t = 0;
  if (med > 1 / 38) {
    // とても重い（15fps 未満）ときは2段まとめて下げる
    setFx(fxLevel - (med > 1 / 15 ? 2 : 1));
    perfWatch.hold = 0.8;
  }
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
let lastFrameAt = performance.now();
const _dbs = new THREE.Vector2();
function loop() {
  const now = performance.now();
  const rawDt = (now - lastFrameAt) / 1000;
  governQuality(rawDt);
  lastFrameAt = now;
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
  if (R.sparkle && R.sparkle.material.opacity > 0) R.sparkle.material.size = 0.08 + Math.abs(Math.sin(tt * 3)) * 0.07;
  if (envPending > 0 && --envPending === 0) {
    envKey = [...world.measures].sort().join(",");
    captureRoom();
  }
  updateGI(Math.min(0.1, rawDt));
  if (R.sunbeam) {
    renderer.getDrawingBufferSize(_dbs);
    // 光の筋は画質「高」以上（画面効果ありのとき）だけ
    const k = L.sun && fxLevel >= 2 ? L.sun.intensity / L.base.sun : 0;
    R.sunbeam.update(now / 1000, k, _dbs.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
  }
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
  if (post.available) {
    // 画質0でも画面効果の経路で描く（色の仕上げ・アンチエイリアスは共通。環境遮蔽・ブルームだけ省く）
    post.shake = shake;
    post.render(scene, camera);
  } else {
    renderer.render(scene, camera);
  }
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
// 画面効果を使うときはシーンを描く先（線形・トーンマップなし）と同じ条件でコンパイルする
try {
  if (post.available) renderer.setRenderTarget(post.target);
  if (renderer.extensions.has("KHR_parallel_shader_compile")) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);
} catch { /* 非対応環境はそのまま */ }
renderer.setRenderTarget(null);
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
  walkable, loadRec, markers,
  get fx() { return fxLevel; }, setFx, post, giSH, PROBE_AT, captureRoom,
};
$("loading").classList.add("is-done");
setTimeout(() => ($("loading").hidden = true), 500);
const startParam = parseInt(params.get("part"), 10);
if ([0, 1, 2, 3].includes(startParam)) {
  if (startParam === 3) world.measures = new Set(loadRec().measures || []);
  startPart(startParam);
} else {
  showTitle({ rebuild: false });
}
