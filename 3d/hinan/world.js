/* =========================================================
 * 完全避難チャレンジ編：4つのエリアの3D空間・当たり判定・危険ゾーン・ミニマップ
 *  エリアは出口を通るたびに丸ごと作り直す（1エリア分だけをシーンに置く＝iPad・スマホで軽い）
 *  座標（m）：-z が前（奥）。各エリアはそれぞれ自分の座標系を持つ
 *
 *  AREA 1 マンション5階の自室：リビング x -3.2〜3.2, z 1.4〜-6／和室 x -3.2〜0.8, z -6〜-10.8／
 *         廊下・玄関 x 1.1〜2.9, z -6〜-12（玄関ドア z -12）
 *  AREA 2 停電マンション：外廊下 x ±0.9, z 1〜-11（右にエレベーターホール）／非常階段 z -11〜-26（下り）／
 *         1階エントランス x ±3, z -26〜-31.5（オートロックの自動ドア z -31.5）
 *  AREA 3 通学路・商店街：道 x ±3, z 2〜-41（塀と生垣 → 電線 → 倒壊家屋 → 商店街 → 校門 z -41）
 *  AREA 4 学校・体育館：校庭 x -4.4〜4.8, z 2〜-12 ／ 体育館 x ±9, z -12〜-37（受付 SAFE ZONE z -31 から奥）
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import * as TX from "../textures.js?v=20261222";
import * as TT from "../tsugakuro/textures.js?v=20261222";
import * as TK from "../hoikushitsu/textures.js?v=20261222";
import * as TH from "./textures.js?v=20261222";

export const PR = 0.2; // プレイヤーの当たり判定の半径
export const SPEED = 2.5; // 子ども（走って逃げる）m/秒
export const STEP_INSET = 0.12; // 足元の段差：足が少しかかっただけではつまずかない
export const GLASS_INSET = 0.15; // ガラス片：足が少しかかっただけではアウトにしない

/* ---------------------------------------------------------
 * 各エリアの定義（位置・歩ける範囲・家具・つまずき・危険ゾーン・ルート）
 *  areas：歩ける範囲（プレイヤーの中心）[x1, x2, z1, z2]
 *  furn ：動かない障害物 [x1, x2, z1, z2]
 *  trips：真正面から乗り越えようとすると つまずく物 [x1, x2, z1, z2, 種類]（かすめる・横を通るのはセーフ）
 *  steps：真上を通ると つまずく段差 [x1, x2, z1, z2, 種類]（中心が、ふちから STEP_INSET 内側に入ったら）
 *  ガラス片（glass1 / glass4）も、中心がふちから GLASS_INSET 内側に入ったときだけアウト
 *  route：安全なルート（方向ガイド・残り距離に使う）
 * --------------------------------------------------------- */
export const AREA = {
  1: {
    spawn: { x: 0, z: 0.45, look: [0, 0.9, -5] },
    areas: [
      [-3.2 + PR, 3.2 - PR, -6.0 + PR, 1.4 - PR], // リビング
      [-2.8 + PR, -1.8 - PR, -6.4, -5.6], // リビング → 和室の戸口
      [-3.2 + PR, 0.8 - PR, -10.8 + PR, -6.0 - PR], // 和室
      [0.5, 1.4, -10.2 + PR, -9.2 - PR], // 和室 → 廊下の戸口
      [1.3 + PR, 2.7 - PR, -6.4, -5.6], // リビング → 廊下の戸口
      [1.1 + PR, 2.9 - PR, -12.0 + PR, -6.0 - PR], // 廊下・玄関
    ],
    doorPass: [1.5 + PR, 2.5 - PR, -13.4, -11.6], // 玄関ドアを開けたあと
    doorBlock: [1.1, 2.9, -12.3, -11.95],
    exitZ: -12.3,
    furn: [
      [-3.2, -2.8, -3.4, -1.2], // 本棚
      [-1.2, 1.2, 1.0, 1.4], // テレビ台
      [-3.2, -2.35, -0.3, 1.4], // ソファ
      [1.3, 2.4, -2.1, -1.0], // ダイニングテーブル
      [-1.2, -0.4, -2.6, -2.0], // ローテーブル（ゲーム機）
      [-3.2, -2.5, -8.9, -7.7], // 和室の机（ヘルメット）
      [-3.2, -2.7, -10.7, -9.7], // たんす
      [2.55, 2.9, -11.9, -10.9], // 靴箱（懐中電灯）
    ],
    trips: [[0.45, 1.05, -3.4, -2.9, "chair"]],
    steps: [],
    zones: {
      shelf: { x1: -3.2, x2: -1.7, z1: -3.9, z2: -0.6 },
      glass1: [{ x1: 0.9, x2: 3.2, z1: -6.0, z2: -2.6 }, { x1: 1.1, x2: 2.9, z1: -7.4, z2: -6.0 }],
    },
    items: { shoes: [2.5, 0.75, 0.04], towel: [-1.0, -5.35, 0.06], helmet: [-2.85, -8.3, 0.72], flashlight: [2.72, -11.3, 0.92], dummy: [-0.8, -2.3, 0.36] },
    door: { at: [2.0, -11.45], r: 1.1 },
    route: [[0, 0.45], [-0.1, -4.7], [-2.3, -5.4], [-2.3, -6.8], [-0.4, -9.7], [2.0, -9.7], [2.0, -11.5], [2.0, -12.8]],
    bounds: { x1: -3.7, x2: 3.7, z1: -13.2, z2: 1.9 },
    exitLabel: "{玄関|げんかん}",
  },
  2: {
    spawn: { x: 0, z: 0.35, look: [0, 0.9, -6] },
    areas: [
      [-0.9 + PR, 0.9 - PR, -11.2, 1.0 - PR], // 外廊下
      [0.7, 2.6 - PR, -10.6 + PR, -8.2 - PR], // エレベーターホール
      [2.3, 3.9 - PR, -9.95 + PR, -8.85 - PR], // エレベーターのかご（入ると…）
      [-0.9 + PR, 0.9 - PR, -26.2, -10.8], // 非常階段
      [-3.0 + PR, 3.0 - PR, -31.5 + PR, -25.9], // 1階エントランス
    ],
    doorPass: [-1.0 + PR, 1.0 - PR, -33.6, -31.0], // 手動で解錠したあと
    exitZ: -32.0,
    furn: [
      [-3.0, -2.6, -30.4, -27.2], // 集合ポスト
      [2.75, 3.0, -31.0, -30.2], // 手動解錠パネル
    ],
    trips: [
      [-0.88, -0.3, -5.3, -4.6, "pot"], // 外廊下の倒れた植木鉢
      [0.1, 0.85, -17.15, -16.55, "pot"], // 踊り場1
      [-0.85, -0.15, -19.8, -19.1, "boxes"], // 2つ目の階段
      [0.1, 0.85, -22.6, -22.0, "pot"], // 踊り場2
    ],
    steps: [
      [-0.9, -0.05, -14.4, -13.7, "step"],
      [0.05, 0.9, -24.6, -23.9, "step"],
    ],
    zones: { elevator: { x1: 2.7, x2: 4, z1: -10, z2: -8.8 } },
    panel: { at: [2.45, -30.6], r: 1.25 },
    autoDoorZ: -31.3,
    route: [[0, 0.35], [0, -11.4], [0.45, -12.6], [0.45, -15.9], [-0.45, -16.9], [-0.45, -18.5], [0.45, -19.0], [0.45, -20.6], [-0.45, -21.6], [-0.45, -25.8], [0, -30.6], [0, -32.4]],
    bounds: { x1: -3.4, x2: 4.3, z1: -33, z2: 1.4 },
    exitLabel: "エントランス",
  },
  3: {
    spawn: { x: 0, z: 1.0, look: [0, 0.95, -8] },
    areas: [
      [-3.0 + PR, 3.0 - PR, -41.0, 1.6], // 道
      [-2.4 + PR, 2.4 - PR, -43.0, -40.6], // 校門
    ],
    exitZ: -41.3,
    furn: [
      [2.35, 2.95, -15.3, -14.75], // 傾いた電柱の根元
      [-3.0, -2.6, -24.2, -23.8], // 電柱
      [-3.0, -2.4, -41.3, -40.7], // 校門の門柱
      [2.4, 3.0, -41.3, -40.7],
    ],
    trips: [
      [1.5, 2.6, -27.3, -26.5, "aboard"],
      [-1.9, -0.35, -34.8, -34.1, "bike"],
    ],
    steps: [[0.3, 1.6, -37.0, -36.2, "slab"]],
    zones: {
      wall: { x1: -3, x2: -1.5, z1: -11.5, z2: -3.5 },
      branch: { x1: 1.1, x2: 3, z1: -9.6, z2: -6.0 },
      wire: { x: 0.9, z: -15.6, r: 1.3 },
      sign: { x1: -3, x2: 3, z1: -31.6, z2: -29.0 },
      rubble: { x1: -3, x2: 3, z1: -21.5, z2: -18.0 },
      dust: { x1: -3, x2: 3, z1: -24.5, z2: -17.0 },
    },
    route: [[0, 1.0], [0, -2.6], [-0.2, -12], [-1.7, -14.3], [-1.7, -17.0], [0, -19.5], [0, -28.4], [0, -41.6]],
    bounds: { x1: -6, x2: 6, z1: -43.5, z2: 3 },
    exitLabel: "{校門|こうもん}",
  },
  4: {
    spawn: { x: 0, z: 1.0, look: [0, 0.95, -10] },
    areas: [
      [-4.4 + PR, 4.8 - PR, -11.6, 1.6], // 校庭
      [-1.6 + PR, 1.6 - PR, -12.6, -11.4], // 体育館の入口
      [-9.0 + PR, 9.0 - PR, -37 + PR, -12.2], // 体育館
    ],
    exitZ: -31.0,
    furn: [
      [-4.2, 4.2, -34.4, -33.6], // 受付の長机
    ],
    trips: [
      [-2.6, -1.2, -16.4, -15.6, "mat"],
      [0.8, 2.2, -27.7, -26.9, "mat"],
    ],
    steps: [],
    zones: {
      glass4: { x1: -4.6, x2: 1.6, z1: -5.6, z2: -3.2 },
      blocks: { x1: 4.2, x2: 5.0, z1: -8.0, z2: -1.2 },
      rubble: { x1: 1.6, x2: 4.2, z1: -6.2, z2: -2.8 },
      gym: { x1: -9, x2: 9, z1: -23.5, z2: -19.5 },
    },
    route: [[0, 1.0], [0, -2.2], [3.0, -2.8], [3.0, -6.4], [0.2, -8.6], [0, -12.0], [0, -31.4]],
    bounds: { x1: -9.6, x2: 9.6, z1: -37.4, z2: 2.4 },
    exitLabel: "{避難所|ひなんじょ}{受付|うけつけ}",
  },
};
/** 周期的な危険（揺れの予兆 → しずか のくり返し）：cycle 秒ごとに、はじめの danger 秒が危険 */
export const CYCLE = { 3: { cycle: 3.6, danger: 1.5 }, 4: { cycle: 4.2, danger: 1.6 } };

/** AREA 2 の床の高さ（非常階段を下りる） */
export function floorY(area, z) {
  if (area !== 2) return 0;
  if (z > -12.2) return 0;
  if (z > -16.2) return -2.4 * ((-12.2 - z) / 4);
  if (z > -17.6) return -2.4;
  if (z > -21.6) return -2.4 - 2.4 * ((-17.6 - z) / 4);
  if (z > -23.0) return -4.8;
  if (z > -26.0) return -4.8 - 1.8 * ((-23.0 - z) / 3);
  return -6.6;
}

/* ---------------------------------------------------------
 * マテリアル（全エリアで共有。テクスチャはキャッシュ）
 * --------------------------------------------------------- */
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...o });
const mb = (maps) => ({ map: maps.map, bumpMap: maps.bumpMap }); // ラフネスマップは使わない（CLAUDE.md 6章）
export function makeMaterials() {
  const M = {
    floor: std({ ...mb(TX.floorMaps()), bumpScale: 0.5, roughness: 0.55 }),
    wall: std({ ...mb(TX.wallMaps([236, 231, 220])), bumpScale: 0.4, roughness: 0.9 }),
    ceiling: std({ color: 0xf1eee8, roughness: 0.95 }),
    tatami: std({ ...TH.tatamiMaps(), bumpScale: 0.6, roughness: 0.9 }),
    tile: std({ ...mb(TX.tileMaps()), bumpScale: 0.5, roughness: 0.6 }),
    wood: std({ ...TX.woodMaps(30, 52, 3), bumpScale: 0.5, roughness: 0.6 }),
    woodDark: std({ ...TX.woodMaps(22, 30, 13), bumpScale: 0.5, roughness: 0.55 }),
    woodLight: std({ ...TX.woodMaps(36, 68, 21), bumpScale: 0.4, roughness: 0.6 }),
    sofa: std({ ...TX.fabricMaps("#6d7f8e", 3), bumpScale: 0.6, roughness: 0.95 }),
    white: std({ color: 0xeeeeea, roughness: 0.5 }),
    black: std({ color: 0x15171a, roughness: 0.25, metalness: 0.3 }),
    metal: std({ color: 0xb6b8b8, roughness: 0.35, metalness: 0.8 }),
    darkMetal: std({ color: 0x3e4144, roughness: 0.4, metalness: 0.7 }),
    steelDoor: std({ color: 0x5b6168, roughness: 0.45, metalness: 0.5 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb8c6, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.45 }),
    glassCrack: new THREE.MeshBasicMaterial({ map: TK.glassCrackTexture(), transparent: true, depthWrite: false }),
    shards: new THREE.MeshBasicMaterial({ map: TK.shardsTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    concrete: std({ color: 0xa7a59e, roughness: 0.95 }),
    corrFloor: std({ ...TT.sidingMaps([150, 154, 150], "mortar"), bumpScale: 0.6, roughness: 0.9 }),
    mortar: std({ ...TT.sidingMaps([214, 210, 200], "mortar"), bumpScale: 0.7, roughness: 0.95 }),
    stair: std({ color: 0x8e8c86, roughness: 0.95 }),
    stairNose: std({ color: 0x5d6a58, roughness: 0.8 }),
    terracotta: std({ color: 0xb8663e, roughness: 0.8 }),
    soil: std({ color: 0x4a3626, roughness: 1 }),
    plant: std({ color: 0x3f6b34, roughness: 0.85 }),
    cardboard: std({ map: TX.cardboardTexture(2), roughness: 0.95 }),
    asphalt: std({ ...TT.asphaltMaps(), bumpScale: 0.6, roughness: 0.92 }),
    curb: std({ color: 0xb8b4ab, roughness: 0.9 }),
    paver: std({ ...TT.paverMaps(), bumpScale: 0.8, roughness: 0.85 }),
    block: std({ ...TT.blockWallMaps(0), bumpScale: 0.9, roughness: 0.95 }),
    blockOld: std({ ...TT.blockWallMaps(1), bumpScale: 0.9, roughness: 0.95 }),
    hedge: std({ ...TT.hedgeMaps(false), bumpScale: 2.2, roughness: 0.9 }),
    branch: std({ color: 0x5b4330, roughness: 0.9 }),
    leaf: std({ color: 0x3d6b33, roughness: 0.8, side: THREE.DoubleSide }),
    sidingA: std({ ...TT.sidingMaps([226, 219, 204]), bumpScale: 0.6 }),
    sidingB: std({ ...TT.sidingMaps([196, 204, 207]), bumpScale: 0.6 }),
    sidingC: std({ ...TT.sidingMaps([214, 196, 176]), bumpScale: 0.6 }),
    roof: std({ ...TT.roofMaps("#4f5660"), bumpScale: 1.2, roughness: 0.7 }),
    roofRed: std({ ...TT.roofMaps("#7a4a3a"), bumpScale: 1.2, roughness: 0.7 }),
    pole: std({ color: 0x9c9a94, roughness: 0.85 }),
    wireTube: std({ color: 0x1e1e1e, roughness: 0.5 }),
    rubble: std({ ...TH.rubbleMaps(), bumpScale: 1.4, roughness: 1 }),
    sand: std({ ...TK.sandMaps(), roughness: 1 }),
    gymFloor: std({ ...TH.gymFloorMaps(), bumpScale: 0.3, roughness: 0.45 }),
    gymWall: std({ ...TT.sidingMaps([226, 224, 216], "mortar"), bumpScale: 0.5, roughness: 0.95 }),
    awningA: std({ color: 0x2f6a5a, roughness: 0.85, side: THREE.DoubleSide }),
    awningB: std({ color: 0xa8402f, roughness: 0.85, side: THREE.DoubleSide }),
    awningC: std({ color: 0x3a4f80, roughness: 0.85, side: THREE.DoubleSide }),
    shutter: std({ color: 0x9a9fa3, roughness: 0.6, metalness: 0.4 }),
    paintRed: std({ color: 0xc23b2f, roughness: 0.45 }),
    paintBlue: std({ color: 0x2f5f9e, roughness: 0.45 }),
    rubber: std({ color: 0x222222, roughness: 0.9 }),
    matBlue: std({ color: 0x2d5fa8, roughness: 0.9 }),
    orange: std({ color: 0xe8702a, roughness: 0.5 }),
    exitGlow: new THREE.MeshStandardMaterial({ map: TK.exitSignTexture(), emissive: 0xffffff, emissiveMap: TK.exitSignTexture(), emissiveIntensity: 0.9 }),
    cabinLight: new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffe2a8, emissiveIntensity: 1.8 }),
    lampOff: std({ color: 0xd9d6cc, roughness: 0.4 }),
    windowDusk: new THREE.MeshStandardMaterial({ color: 0x5a6b80, emissive: 0xe09a6a, emissiveIntensity: 0.35, roughness: 0.1, metalness: 0.4 }),
    windowDark: new THREE.MeshStandardMaterial({ color: 0x27303a, roughness: 0.12, metalness: 0.5 }),
    contact: new THREE.MeshBasicMaterial({ map: TX.contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    crack: new THREE.MeshBasicMaterial({ map: TT.crackMap(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  return M;
}
/** 映り込みが見える素材（ガラス・金属・床・木部） */
export function envMaterials(M) {
  return [[M.glass, 1.0], [M.metal, 0.9], [M.darkMetal, 0.6], [M.steelDoor, 0.5], [M.floor, 0.35], [M.wood, 0.3], [M.woodDark, 0.3], [M.black, 0.8], [M.gymFloor, 0.45], [M.tile, 0.4]];
}

const deco = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.7, ...extra });

/* ---------------------------------------------------------
 * 世界を作る（エリアごと）
 *  c = { scene, M, S, R, area }
 * --------------------------------------------------------- */
export function buildArea(c) {
  ({ 1: buildRoom, 2: buildMansion, 3: buildStreet, 4: buildSchool })[c.area](c);
}

function ceilingPlane(S, x1, x2, z1, z2, y, mat, tm = 2) {
  const m = S.floorPlane(x1, x2, z1, z2, y, mat, tm);
  m.rotation.x = Math.PI / 2;
  m.receiveShadow = false;
  return m;
}
function contactShadow(S, M, x1, x2, z1, z2, y = 0.004) {
  const m = S.floorPlane(x1 - 0.12, x2 + 0.12, z1 - 0.12, z2 + 0.12, y, M.contact, 100);
  m.renderOrder = 1;
  return m;
}

/* ===================== AREA 1：マンション5階の自室 ===================== */
function buildRoom({ scene, M, S, R }) {
  const { B, BB, cyl, floorPlane, panel } = S;
  const H = 2.4;
  // 床
  floorPlane(-3.2, 3.2, -6.0, 1.4, 0, M.floor, 1.8);
  floorPlane(-3.2, 0.8, -10.8, -6.0, 0, M.tatami, 1.8);
  floorPlane(1.1, 2.9, -10.8, -6.0, 0, M.floor, 1.8);
  floorPlane(1.1, 2.9, -12.0, -10.8, 0.002, M.tile, 1.2);
  ceilingPlane(S, -3.3, 3.1, -12.1, 1.5, H, M.ceiling);
  // 壁（厚さ 0.12）
  BB(M.wall, -3.32, 3.32, 0, H, 1.4, 1.52); // 後ろ
  BB(M.wall, -3.32, -3.2, 0, H, -10.92, 1.4); // 左
  BB(M.wall, 3.2, 3.32, 0, H, -1.6, 1.4); // 右（窓の手前）
  BB(M.wall, 3.2, 3.32, 0, H, -6.06, -5.4);
  BB(M.wall, 3.2, 3.32, 0, 0.42, -5.4, -1.6); // 窓の下
  BB(M.wall, 3.2, 3.32, 2.1, H, -5.4, -1.6); // 窓の上
  // リビングと和室・廊下の間の壁（戸口2つ）
  BB(M.wall, -3.2, -2.8, 0, H, -6.06, -5.94);
  BB(M.wall, -1.8, 1.3, 0, H, -6.06, -5.94);
  BB(M.wall, 2.7, 3.2, 0, H, -6.06, -5.94);
  BB(M.wall, -2.8, -1.8, 2.05, H, -6.06, -5.94);
  BB(M.wall, 1.3, 2.7, 2.05, H, -6.06, -5.94);
  // 和室と廊下の間（収納の厚い壁・戸口）
  BB(M.wall, 0.8, 1.1, 0, H, -9.2, -6.0);
  BB(M.wall, 0.8, 1.1, 0, H, -12.0, -10.2);
  BB(M.wall, 0.8, 1.1, 2.05, H, -10.2, -9.2);
  BB(M.wall, -3.2, 0.8, 0, H, -10.92, -10.8); // 和室の奥
  BB(M.wall, 2.9, 3.02, 0, H, -12.0, -6.0); // 廊下の右
  // 玄関の壁（ドアの開口 x 1.5〜2.5）
  BB(M.wall, 0.8, 1.5, 0, H, -12.12, -12.0);
  BB(M.wall, 2.5, 3.02, 0, H, -12.12, -12.0);
  BB(M.wall, 1.5, 2.5, 2.05, H, -12.12, -12.0);
  // 巾木（壁際の暗い帯）
  for (const [x1, x2, z1, z2] of [[-3.2, 3.2, 1.38, 1.4], [-3.2, -3.18, -10.8, 1.4], [3.18, 3.2, -1.6, 1.4]]) BB(M.woodDark, x1, x2, 0, 0.07, z1, z2, scene, { cast: false });
  // 戸口の枠
  for (const [x1, x2] of [[-2.8, -1.8], [1.3, 2.7]]) {
    BB(M.woodLight, x1 - 0.05, x1, 0, 2.05, -6.08, -5.92, scene, { cast: false });
    BB(M.woodLight, x2, x2 + 0.05, 0, 2.05, -6.08, -5.92, scene, { cast: false });
    BB(M.woodLight, x1 - 0.05, x2 + 0.05, 2.0, 2.07, -6.08, -5.92, scene, { cast: false });
  }
  // 割れた廊下側のガラス戸（枠だけ残り、破片が床に）
  BB(M.woodLight, 2.62, 2.7, 0, 2.0, -6.4, -6.06, scene, { cast: false });

  // 窓（割れたガラス）と外の景色（停電した夕方の街）
  BB(M.metal, 3.17, 3.24, 0.42, 2.1, -5.42, -5.36, scene, { cast: false });
  BB(M.metal, 3.17, 3.24, 0.42, 2.1, -1.64, -1.58, scene, { cast: false });
  BB(M.metal, 3.17, 3.24, 2.06, 2.12, -5.42, -1.58, scene, { cast: false });
  BB(M.metal, 3.17, 3.24, 0.4, 0.46, -5.42, -1.58, scene, { cast: false });
  BB(M.metal, 3.17, 3.24, 0.42, 2.1, -3.53, -3.47, scene, { cast: false });
  const g1 = panel(1.85, 1.64, M.glass, 3.21, 0.44, -2.55, -Math.PI / 2);
  g1.castShadow = false;
  const c1 = panel(1.85, 1.64, M.glassCrack, 3.205, 0.44, -2.55, -Math.PI / 2);
  c1.renderOrder = 3;
  // 奥の窓ガラスは大きく割れて穴があいている（下半分の破片だけ残る）
  const shard = new THREE.Shape();
  shard.moveTo(0, 0); shard.lineTo(1.85, 0); shard.lineTo(1.85, 0.5); shard.lineTo(1.3, 0.25); shard.lineTo(0.9, 0.7); shard.lineTo(0.4, 0.3); shard.lineTo(0, 0.55);
  const sm = new THREE.Mesh(new THREE.ShapeGeometry(shard), M.glass);
  sm.rotation.y = -Math.PI / 2; // 形の x 方向が +z へ
  sm.position.set(3.21, 0.44, -5.38);
  scene.add(sm);
  panel(10, 5, new THREE.MeshBasicMaterial({ map: TH.cityTexture(), fog: false }), 7.5, -0.6, -3.5, -Math.PI / 2);
  // カーテン（片側が外れて垂れている）
  const cur = std({ ...TX.fabricMaps("#c9b89a", 2), roughness: 0.95, side: THREE.DoubleSide });
  BB(cur, 3.0, 3.12, 0.1, 2.2, -1.6, -1.05);
  const cur2 = BB(cur, 2.9, 3.0, 0.0, 2.0, -5.95, -5.45);
  cur2.rotation.z = 0.1;
  // 床に散らばったガラス片（リビング → 廊下の入口まで）
  for (const z of AREA[1].zones.glass1) {
    const m = floorPlane(z.x1, z.x2, z.z1, z.z2, 0.006, M.shards, 1.3);
    m.renderOrder = 2;
  }
  R.glassBits = new THREE.Group();
  const bitGeo = new THREE.TetrahedronGeometry(0.04);
  for (let i = 0; i < 46; i++) {
    const z = AREA[1].zones.glass1[i % 2 ? 0 : 1];
    const b = new THREE.Mesh(bitGeo, M.glass);
    b.position.set(z.x1 + Math.random() * (z.x2 - z.x1), 0.015, z.z1 + Math.random() * (z.z2 - z.z1));
    b.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    b.scale.set(1 + Math.random() * 2, 0.3, 1 + Math.random());
    R.glassBits.add(b);
  }
  scene.add(R.glassBits);

  // 本棚（倒れる。手前の下端を軸に）
  const pv = new THREE.Group();
  pv.position.set(-2.82, 0, -2.3);
  scene.add(pv);
  BB(M.woodDark, -0.38, 0, 0, 1.95, -1.1, 1.1, pv);
  for (let i = 0; i < 4; i++) {
    const y = 0.08 + i * 0.47;
    BB(M.wood, -0.36, -0.02, y, y + 0.03, -1.05, 1.05, pv, { cast: false });
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.34), deco(TX.spineTexture(i * 5)));
    sp.material.map.wrapS = THREE.RepeatWrapping;
    sp.position.set(0.005, y + 0.2, 0);
    sp.rotation.y = Math.PI / 2;
    pv.add(sp);
  }
  R.shelfPivot = pv;
  // 床に落ちた本
  for (let i = 0; i < 6; i++) {
    const bk = B(0.16, 0.035, 0.23, deco(TX.spineTexture(i + 3)), -2.4 + Math.random() * 0.5, 0, -1.4 - Math.random() * 1.8);
    bk.rotation.y = Math.random() * 3;
    bk.castShadow = false;
  }

  // ソファ（左奥）・テレビ台・テレビ
  BB(M.sofa, -3.2, -2.35, 0, 0.42, -0.3, 1.4);
  BB(M.sofa, -3.2, -2.95, 0.42, 0.82, -0.3, 1.4);
  BB(M.woodDark, -1.2, 1.2, 0, 0.45, 1.0, 1.4);
  const tv = BB(M.black, -0.75, 0.75, 0.48, 1.32, 1.15, 1.2);
  tv.rotation.z = 0.06;
  contactShadow(S, M, -1.2, 1.2, 1.0, 1.4);
  // ダイニングテーブルといす（1脚が倒れている）
  BB(M.wood, 1.3, 2.4, 0.68, 0.73, -2.1, -1.0);
  for (const [x, z] of [[1.36, -1.06], [2.34, -1.06], [1.36, -2.04], [2.34, -2.04]]) BB(M.woodDark, x - 0.03, x + 0.03, 0, 0.68, z - 0.03, z + 0.03, scene, { cast: false });
  contactShadow(S, M, 1.3, 2.4, -2.1, -1.0);
  const ch = new THREE.Group();
  BB(M.wood, -0.22, 0.22, 0, 0.04, -0.22, 0.22, ch);
  BB(M.wood, -0.22, 0.22, 0.04, 0.5, 0.18, 0.22, ch);
  // 背もたれを床につけて後ろへ倒れた形（つまずく範囲 trips の chair に重ねる。傾けてから向きを変える）
  ch.rotation.order = "YXZ";
  ch.rotation.set(Math.PI / 2, 0.3, 0);
  ch.position.set(0.68, 0.22, -3.39);
  scene.add(ch);
  // ローテーブルとゲーム機（光る誘惑ダミー）
  BB(M.woodLight, -1.2, -0.4, 0.3, 0.35, -2.6, -2.0);
  for (const [x, z] of [[-1.15, -2.05], [-0.45, -2.05], [-1.15, -2.55], [-0.45, -2.55]]) BB(M.woodLight, x - 0.025, x + 0.025, 0, 0.3, z - 0.025, z + 0.025, scene, { cast: false });
  // 和室：机（ヘルメット）・たんす・座布団
  BB(M.woodLight, -3.2, -2.5, 0.68, 0.72, -8.9, -7.7);
  BB(M.woodLight, -3.18, -2.52, 0, 0.68, -8.88, -8.84, scene, { cast: false });
  BB(M.woodLight, -3.18, -2.52, 0, 0.68, -7.76, -7.72, scene, { cast: false });
  BB(M.woodDark, -3.2, -2.7, 0, 1.2, -10.7, -9.7);
  const zb = BB(std({ color: 0x8a3a3a, roughness: 0.95 }), -1.4, -0.9, 0, 0.06, -7.6, -7.1, scene, { cast: false });
  zb.rotation.y = 0.4;
  // 和室のふすま（外れて斜めに）
  const fs = BB(std({ color: 0xe9e2cf, roughness: 0.9 }), -0.6, 0.3, 0, 1.9, -10.75, -10.7);
  fs.rotation.x = 0.06;
  // 玄関：靴箱（懐中電灯）・ドア
  BB(M.woodLight, 2.55, 2.9, 0, 0.9, -11.9, -10.9);
  BB(M.woodDark, 2.53, 2.55, 0.05, 0.86, -11.88, -10.92, scene, { cast: false });
  // 玄関のゆがんだドア（外開き：x 1.5 の丁番を軸に）
  const dp = new THREE.Group();
  dp.position.set(1.5, 0, -12.06);
  scene.add(dp);
  BB(M.steelDoor, 0, 1.0, 0, 2.03, -0.025, 0.025, dp);
  BB(M.metal, 0.82, 0.9, 0.95, 1.0, 0.025, 0.07, dp, { cast: false }); // レバー
  dp.rotation.y = 0.1;
  dp.rotation.z = 0.012; // ゆがんで閉まりかけている
  R.doorPivot = dp;
  // ドアの外（外廊下の気配）
  panel(1.2, 2.2, std({ color: 0x3a3e46, roughness: 1 }), 2.0, 0, -13.6, 0);
  // 落ちた額縁・小物
  const fr = B(0.5, 0.03, 0.38, deco(TX.pictureTexture(4)), 1.0, 0, 0.4);
  fr.rotation.y = 0.7;
  // 学校のかばん（運動ぐつの横）
  BB(std({ color: 0x223a6a, roughness: 0.7 }), 2.75, 3.1, 0, 0.32, 0.55, 1.0);
  // 洗濯かご（タオルの横に倒れている）
  const bk = cyl(0.22, 0.2, 0.3, std({ color: 0xd9d4c8, roughness: 0.8 }), -1.45, 0, -5.4);
  bk.rotation.z = 1.2;
  bk.position.y = 0.2;
}

/* ===================== AREA 2：停電マンション ===================== */
function buildMansion({ scene, M, S, R }) {
  const { B, BB, cyl, floorPlane, panel } = S;
  // 外廊下
  floorPlane(-0.9, 0.9, -11.0, 1.2, 0, M.corrFloor, 2);
  floorPlane(0.9, 2.6, -10.6, -8.2, 0, M.corrFloor, 2);
  ceilingPlane(S, -1.05, 2.6, -11.0, 1.2, 2.5, M.concrete);
  // 手すり壁（左側は外。夕方の街が見える）
  BB(M.mortar, -1.08, -0.9, 0, 1.1, -11.0, 1.2);
  BB(M.metal, -1.1, -0.88, 1.1, 1.16, -11.0, 1.2, scene, { cast: false });
  for (let z = 1.0; z > -11; z -= 2.5) BB(M.mortar, -1.1, -0.9, 1.1, 2.5, z - 0.2, z);
  panel(60, 22, new THREE.MeshBasicMaterial({ map: TH.cityTexture(), fog: false }), -24, -14, -5, Math.PI / 2);
  // 右側：住戸のドア
  BB(M.mortar, 0.9, 1.05, 0, 2.5, -8.2, 1.2);
  BB(M.mortar, 0.9, 1.05, 0, 2.5, -11.2, -10.6);
  for (const [z, n] of [[-1.2, "503"], [-5.6, "504"]]) {
    BB(M.steelDoor, 0.86, 0.9, 0, 2.0, z - 0.45, z + 0.45, scene, { cast: false });
    BB(M.metal, 0.82, 0.86, 0.95, 1.0, z - 0.35, z - 0.2, scene, { cast: false });
    panel(0.22, 0.11, deco(TH.floorNumTexture(n)), 0.85, 2.05, z + 0.2, -Math.PI / 2);
  }
  // 出てきた自室のドア（後ろ）
  BB(M.steelDoor, -0.5, 0.5, 0, 2.03, 1.2, 1.25);
  BB(M.mortar, -0.9, -0.5, 0, 2.5, 1.2, 1.35);
  BB(M.mortar, 0.5, 0.9, 0, 2.5, 1.2, 1.35);
  // エレベーターホール（点灯していて「使えそう」に見える＝罠）
  BB(M.mortar, 0.9, 2.6, 0, 2.5, -8.2, -8.05);
  BB(M.mortar, 0.9, 2.6, 0, 2.5, -10.75, -10.6);
  BB(M.darkMetal, 2.6, 2.7, 0, 2.5, -8.85, -8.2);
  BB(M.darkMetal, 2.6, 2.7, 0, 2.5, -10.6, -9.95);
  BB(M.darkMetal, 2.6, 2.7, 2.15, 2.5, -9.95, -8.85);
  // 開いたままの扉（左右に引いた状態）
  BB(M.metal, 2.62, 2.66, 0, 2.15, -8.85, -8.4, scene, { cast: false });
  BB(M.metal, 2.62, 2.66, 0, 2.15, -10.4, -9.95, scene, { cast: false });
  R.elvDoors = [
    BB(M.metal, 2.56, 2.6, 0, 2.15, -9.4, -8.85, scene, { cast: false }),
    BB(M.metal, 2.56, 2.6, 0, 2.15, -9.95, -9.4, scene, { cast: false }),
  ];
  R.elvDoors[0].userData.open = -8.6;
  R.elvDoors[1].userData.open = -10.2;
  R.elvDoors[0].position.z = -8.6 - 0.275;
  R.elvDoors[1].position.z = -10.2 + 0.275;
  // かご（明るい）
  floorPlane(2.7, 3.95, -9.95, -8.85, 0, M.tile, 1);
  BB(M.metal, 3.9, 4.0, 0, 2.3, -10.0, -8.8);
  BB(M.metal, 2.7, 4.0, 0, 2.3, -10.05, -9.95);
  BB(M.metal, 2.7, 4.0, 0, 2.3, -8.85, -8.75);
  BB(M.cabinLight, 2.75, 3.85, 2.2, 2.26, -9.9, -8.9, scene, { cast: false });
  BB(M.metal, 3.0, 3.6, 0.95, 1.0, -8.88, -8.84, scene, { cast: false });
  const pnl = panel(0.22, 0.5, deco(TH.elevatorPanelTexture(), { emissive: 0xffffff, emissiveMap: TH.elevatorPanelTexture(), emissiveIntensity: 0.9 }), 2.55, 1.0, -10.35, -Math.PI / 2);
  pnl.castShadow = false;
  panel(0.4, 0.2, deco(TH.floorNumTexture("5F", "#1f3a36")), 2.55, 2.15, -9.4, -Math.PI / 2);
  // 非常階段の扉（開いている）と非常口サイン
  BB(M.mortar, -0.9, -0.55, 0, 2.5, -11.15, -11.0);
  BB(M.mortar, 0.55, 0.9, 0, 2.5, -11.15, -11.0);
  BB(M.mortar, -0.55, 0.55, 2.1, 2.5, -11.15, -11.0);
  const sd = new THREE.Group();
  sd.position.set(0.55, 0, -11.08);
  BB(M.steelDoor, -1.0, 0, 0, 2.08, -0.03, 0.03, sd);
  sd.rotation.y = -1.6;
  scene.add(sd);
  const ex = panel(0.6, 0.25, M.exitGlow, 0, 2.18, -10.98, 0);
  ex.castShadow = false;
  // 非常階段（3本の下り階段と2つの踊り場）
  const flights = [[-12.2, -16.2, 0, -2.4], [-17.6, -21.6, -2.4, -4.8], [-23.0, -26.0, -4.8, -6.6]];
  for (const [z0, z1, y0, y1] of flights) {
    const n = Math.round((z0 - z1) / 0.3);
    const rise = (y0 - y1) / n;
    for (let i = 0; i < n; i++) {
      const zf = z0 - i * 0.3;
      const top = y0 - (i + 0.5) * rise;
      BB(M.stair, -0.9, 0.9, top - 0.25, top, zf - 0.3, zf, scene, { cast: false });
      BB(M.stairNose, -0.88, 0.88, top - 0.01, top + 0.004, zf - 0.04, zf, scene, { cast: false });
    }
    // 手すり（右の壁ぞい）
    const len = Math.hypot(z0 - z1, y0 - y1);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), M.metal);
    rail.position.set(0.8, (y0 + y1) / 2 + 0.85, (z0 + z1) / 2);
    rail.rotation.x = Math.PI / 2 + Math.atan2(y0 - y1, z0 - z1);
    scene.add(rail);
  }
  // 踊り場
  BB(M.stair, -0.9, 0.9, -0.25, 0, -12.2, -10.95, scene, { cast: false });
  BB(M.stair, -0.9, 0.9, -2.65, -2.4, -17.6, -16.2, scene, { cast: false });
  BB(M.stair, -0.9, 0.9, -5.05, -4.8, -23.0, -21.6, scene, { cast: false });
  // 階段室の壁と天井
  BB(M.mortar, -1.05, -0.9, -7.0, 2.6, -26.0, -11.0);
  BB(M.mortar, 0.9, 1.05, -7.0, 2.6, -26.0, -11.0);
  for (const [z1, z2, y] of [[-12.2, -10.95, 2.5], [-17.6, -16.2, 0.1], [-23.0, -21.6, -2.3]]) BB(M.concrete, -0.9, 0.9, y, y + 0.1, z1, z2, scene, { cast: false });
  // 踊り場の階数表示・非常灯（緑）
  panel(0.4, 0.2, deco(TH.floorNumTexture("4F", "#1f3a36")), -0.89, -1.0, -16.9, Math.PI / 2);
  panel(0.4, 0.2, deco(TH.floorNumTexture("3F", "#1f3a36")), -0.89, -3.4, -22.3, Math.PI / 2);
  for (const [y, z] of [[-0.6, -16.25], [-3.0, -21.65]]) {
    const e = panel(0.42, 0.18, M.exitGlow, 0, y + 1.3, z - 0.02, Math.PI);
    e.castShadow = false;
  }
  // 植木鉢・段ボール（つまずく物）
  for (const t of AREA[2].trips) {
    const [x1, x2, z1, z2, kind] = t;
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    const y = floorY(2, cz);
    if (kind === "pot") {
      const g = new THREE.Group();
      g.position.set(cx, y, cz);
      cyl(0.2, 0.15, 0.36, M.terracotta, 0, 0, 0, g, 14);
      cyl(0.18, 0.18, 0.02, M.soil, 0, 0.34, 0, g, 14, { cast: false });
      const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), M.plant);
      leaves.position.y = 0.62;
      leaves.scale.set(1, 1.2, 1);
      g.add(leaves);
      if (cz > -6) { g.rotation.z = 1.35; g.position.y = 0.18; } // 外廊下のものは倒れている
      scene.add(g);
    } else {
      for (let i = 0; i < 3; i++) {
        const b = B(0.42, 0.3, 0.36, M.cardboard, cx + (i - 1) * 0.12, y + (i === 2 ? 0.3 : 0), cz + (i % 2) * 0.12);
        b.rotation.y = i * 0.5;
      }
    }
  }
  // くずれた段差（欠けた段と破片）
  for (const [x1, x2, z1, z2] of AREA[2].steps) {
    const cz = (z1 + z2) / 2;
    const y = floorY(2, cz);
    const m = S.floorPlane(x1, x2, z1, z2, y + 0.01, M.crack, 0.8);
    m.renderOrder = 2;
    for (let i = 0; i < 5; i++) {
      const b = B(0.12 + Math.random() * 0.1, 0.08, 0.1, M.concrete, x1 + Math.random() * (x2 - x1), y, z1 + Math.random() * (z2 - z1));
      b.rotation.set(Math.random(), Math.random() * 3, Math.random());
    }
  }
  // 1階エントランス
  const Y = -6.6;
  floorPlane(-3.0, 3.0, -31.5, -26.0, Y, M.tile, 1.2);
  ceilingPlane(S, -3.0, 3.0, -31.5, -26.0, Y + 2.8, M.ceiling);
  BB(M.mortar, -3.15, -3.0, Y, Y + 2.8, -31.6, -26.0);
  BB(M.mortar, 3.0, 3.15, Y, Y + 2.8, -31.6, -26.0);
  BB(M.mortar, -3.0, -0.9, Y, Y + 2.8, -26.1, -25.95);
  BB(M.mortar, 0.9, 3.0, Y, Y + 2.8, -26.1, -25.95);
  // 集合ポスト
  BB(M.steelDoor, -3.0, -2.62, Y, Y + 1.5, -30.4, -27.2);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) BB(M.darkMetal, -2.63, -2.6, Y + 0.25 + r * 0.32, Y + 0.48 + r * 0.32, -30.3 + k * 0.52, -29.9 + k * 0.52, scene, { cast: false });
  panel(1.0, 0.31, deco(TH.mansionPlateTexture()), -2.98, Y + 1.9, -28.8, Math.PI / 2);
  // オートロックの自動ドア（停電で開かない）
  BB(M.darkMetal, -3.0, -1.05, Y, Y + 2.8, -31.6, -31.45);
  BB(M.darkMetal, 1.05, 3.0, Y, Y + 2.8, -31.6, -31.45);
  BB(M.darkMetal, -1.05, 1.05, Y + 2.3, Y + 2.8, -31.6, -31.45);
  R.autoDoors = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(s * 0.5, Y, -31.52);
    BB(M.darkMetal, -0.52, 0.52, 0, 0.06, -0.03, 0.03, g, { cast: false });
    BB(M.darkMetal, -0.52, -0.48, 0, 2.3, -0.03, 0.03, g, { cast: false });
    BB(M.darkMetal, 0.48, 0.52, 0, 2.3, -0.03, 0.03, g, { cast: false });
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 2.24), M.glass);
    gl.position.set(0, 1.15, 0);
    g.add(gl);
    if (s < 0) {
      const st = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.21), deco(TH.autoDoorTexture(), { transparent: true }));
      st.position.set(0.18, 1.3, 0.035);
      g.add(st);
    }
    g.userData.x0 = s * 0.5;
    scene.add(g);
    R.autoDoors.push(g);
  }
  // ドアの外（夕方の道）
  floorPlane(-3, 3, -38, -31.6, Y, M.asphalt, 3);
  panel(14, 7, new THREE.MeshBasicMaterial({ map: TH.cityTexture(), fog: false }), 0, Y - 0.5, -39, 0);
  // 非常用手動解錠ボタン（ドアの横の壁）
  const up = panel(0.38, 0.45, deco(TH.manualUnlockTexture(), { emissive: 0xff6050, emissiveMap: TH.manualUnlockTexture(), emissiveIntensity: 0.35 }), 2.98, Y + 0.95, -30.6, -Math.PI / 2);
  up.castShadow = false;
  R.unlockPanel = up;
  BB(M.darkMetal, 2.94, 3.0, Y + 0.9, Y + 1.45, -30.85, -30.35, scene, { cast: false });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 2 }));
  lamp.position.set(2.93, Y + 1.5, -30.6);
  scene.add(lamp);
  R.unlockLamp = lamp;
}

/* ===================== AREA 3：余震の通学路・商店街 ===================== */
function buildStreet({ scene, M, S, R }) {
  const { B, BB, cyl, floorPlane, panel } = S;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), new THREE.MeshBasicMaterial({ map: TT.skyTexture("dusk"), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
  floorPlane(-30, 30, -80, 20, -0.02, std({ color: 0x55524c, roughness: 0.95 }), 4);
  floorPlane(-3.0, 3.0, -41.0, 3.0, 0, M.asphalt, 3);
  // 白線（路側帯）
  for (const x of [-2.4, 2.4]) BB(std({ color: 0xf2efe6, roughness: 0.6 }), x - 0.05, x + 0.05, 0, 0.004, -24, 3, scene, { cast: false });
  // 後ろ：出てきたマンション
  BB(M.sidingB, -8, 8, 0, 16, 3.0, 6.0);
  BB(M.glass, -1.2, 1.2, 0, 2.3, 2.95, 3.0, scene, { cast: false });
  panel(1.6, 0.5, deco(TH.mansionPlateTexture()), 2.4, 2.4, 2.95, Math.PI);
  // 左：ひびの入ったブロック塀（倒れる）と家
  const wp = new THREE.Group();
  wp.position.set(-2.8, 0, -7.5);
  scene.add(wp);
  BB(M.blockOld, -0.15, 0.0, 0, 1.8, -4.0, 4.0, wp);
  const ck = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), M.crack);
  ck.position.set(0.006, 0.9, 0.4);
  ck.rotation.y = Math.PI / 2;
  wp.add(ck);
  R.wallPivot = wp;
  BB(M.sidingA, -9, -4.0, 0, 6, -12.0, -3.0);
  BB(M.roof, -9.2, -3.8, 6, 6.3, -12.2, -2.8);
  BB(M.block, -3.0, -2.8, 0, 1.4, -3.0, 2.0);
  // 右：生垣と、子どもの顔の高さに飛び出した枝
  BB(M.hedge, 2.6, 3.4, 0, 1.6, -11.0, -4.0);
  BB(M.sidingC, 4.0, 9, 0, 6, -12.5, -3.5);
  BB(M.roofRed, 3.8, 9.2, 6, 6.3, -12.7, -3.3);
  const br = new THREE.Group();
  for (const [z, y, len] of [[-6.6, 0.95, 1.6], [-7.6, 1.05, 1.8], [-8.7, 0.9, 1.5]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, len, 6), M.branch);
    b.rotation.z = Math.PI / 2 + 0.1;
    b.position.set(2.6 - len / 2, y, z);
    br.add(b);
    for (let i = 0; i < 6; i++) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.09), M.leaf);
      l.position.set(2.6 - Math.random() * len, y + (Math.random() - 0.5) * 0.18, z + (Math.random() - 0.5) * 0.25);
      l.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      br.add(l);
    }
  }
  scene.add(br);
  R.branches = br;
  // 傾いた電柱と、垂れて火花を出す電線
  const lp = new THREE.Group();
  lp.position.set(2.65, 0, -15.0);
  cyl(0.13, 0.17, 8.5, M.pole, 0, 0, 0, lp, 12);
  BB(M.darkMetal, -0.7, 0.7, 7.6, 7.7, -0.05, 0.05, lp, { cast: false });
  lp.rotation.z = 0.12;
  scene.add(lp);
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(1.75, 7.6, -15.0), new THREE.Vector3(1.4, 4.2, -15.3), new THREE.Vector3(1.0, 1.0, -15.5), new THREE.Vector3(0.9, 0.05, -15.6), new THREE.Vector3(0.4, 0.02, -15.8)]);
  scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.018, 6, false), M.wireTube));
  const n = 40;
  const sp = new THREE.BufferGeometry();
  sp.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3).fill(-50), 3));
  R.sparks = new THREE.Points(sp, new THREE.PointsMaterial({ color: 0xfff0a0, size: 0.06, transparent: true, depthWrite: false }));
  R.sparks.userData = { v: Array.from({ length: n }, () => new THREE.Vector3()), life: new Float32Array(n) };
  scene.add(R.sparks);
  // 倒壊しかけた家（がれきと砂ぼこり）
  BB(M.sidingA, -10, -4.5, 0, 2.6, -24.5, -16.5);
  const rf = BB(M.roof, -10.2, -3.6, 0, 0.3, -24.7, -16.3);
  rf.position.y = 2.2;
  rf.rotation.z = -0.35;
  rf.position.x = -6.2;
  floorPlane(-3.0, 3.0, -21.5, -18.0, 0.006, M.rubble, 1.5);
  for (let i = 0; i < 26; i++) {
    const x = -2.8 + Math.random() * 5.6;
    const z = -21.4 + Math.random() * 3.3;
    const b = B(0.15 + Math.random() * 0.3, 0.06 + Math.random() * 0.12, 0.12 + Math.random() * 0.25, i % 3 ? M.blockOld : M.sidingA, x, 0, z);
    b.rotation.set(Math.random() * 0.4, Math.random() * 3, Math.random() * 0.4);
    b.castShadow = false;
  }
  BB(M.sidingB, 4.0, 10, 0, 7, -24.5, -16.5);
  // 商店街（両側の店・アーケードの入口・袖看板）
  const shops = [["パン", "#b0602a"], ["やおや", "#3a7a3a"], ["くすり", "#2f5f9e"], ["文具", "#7a4a8a"], ["本", "#8a3a3a"]];
  for (let i = 0; i < 5; i++) {
    const z1 = -25 - i * 3.2;
    for (const s of [-1, 1]) {
      const x1 = s < 0 ? -9 : 3.0;
      const x2 = s < 0 ? -3.0 : 9;
      BB(i % 2 ? M.sidingC : M.sidingA, x1, x2, 0, 6.5, z1 - 3.1, z1);
      // 店の正面（シャッター半開き）
      const fx = s < 0 ? -3.0 : 3.0;
      BB(M.shutter, fx - 0.02, fx + 0.02, 1.2, 2.6, z1 - 2.9, z1 - 0.2, scene, { cast: false });
      const aw = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.8), [M.awningA, M.awningB, M.awningC][(i + (s > 0 ? 1 : 0)) % 3]);
      aw.position.set(fx - s * 0.42, 2.7, z1 - 1.55);
      aw.rotation.set(0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0);
      aw.rotateZ(Math.PI / 2);
      aw.rotateX(-1.1);
      scene.add(aw);
      const [txt, col] = shops[(i + (s > 0 ? 2 : 0)) % shops.length];
      panel(2.6, 0.55, deco(TT.shopSignTexture(txt, col)), fx + s * -0.03, 3.05, z1 - 1.55, s < 0 ? Math.PI / 2 : -Math.PI / 2);
    }
  }
  // 商店街のアーチ看板
  BB(M.darkMetal, -3.0, -2.8, 0, 4.3, -25.2, -25.0);
  BB(M.darkMetal, 2.8, 3.0, 0, 4.3, -25.2, -25.0);
  BB(M.darkMetal, -3.0, 3.0, 3.8, 4.4, -25.15, -25.05);
  panel(4.2, 0.5, deco(TT.shopSignTexture("あおば商店街", "#1f3a5c")), 0, 3.85, -25.0, 0);
  // 落下エリアの袖看板（揺れる → 落ちる）
  R.signs = [];
  for (const [x, z, s, txt, col] of [[-2.1, -29.6, -1, "クリーニング", "#2a6aa8"], [2.1, -31.0, 1, "喫茶 さくら", "#8a3a3a"], [-2.1, -31.4, -1, "理容", "#c23b2f"]]) {
    const g = new THREE.Group();
    g.position.set(s * 3.0, 3.4, z);
    const pm = deco(TT.shopSignTexture(txt, col));
    const bd = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.6, 0.12), [M.darkMetal, M.darkMetal, M.darkMetal, M.darkMetal, pm, pm]);
    bd.position.set(-s * 0.95, -0.4, 0);
    bd.castShadow = true;
    g.add(bd);
    BB(M.darkMetal, s < 0 ? 0 : -1.85, s < 0 ? 1.85 : 0, -0.08, -0.04, -0.02, 0.02, g, { cast: false });
    g.userData.x = x;
    scene.add(g);
    R.signs.push(g);
  }
  // 倒れた A型看板・自転車・めくれた歩道
  const ab = new THREE.Group();
  BB(M.woodDark, -0.5, 0.5, 0, 0.05, -0.35, 0.35, ab);
  ab.position.set(2.05, 0.02, -26.9);
  ab.rotation.y = 0.3;
  scene.add(ab);
  const bike = new THREE.Group();
  for (const dx of [-0.5, 0.5]) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 18), M.rubber);
    w.position.set(dx, 0.03, 0);
    w.rotation.x = Math.PI / 2;
    bike.add(w);
  }
  BB(M.paintRed, -0.5, 0.5, 0.0, 0.05, -0.03, 0.03, bike, { cast: false });
  BB(M.paintRed, -0.1, -0.05, 0.0, 0.05, -0.03, 0.3, bike, { cast: false });
  bike.position.set(-1.1, 0.02, -34.45);
  bike.rotation.y = 0.1;
  scene.add(bike);
  const [sx1, sx2, sz1, sz2] = AREA[3].steps[0];
  const slab = BB(M.paver, sx1, sx2, 0, 0.12, sz1, sz2);
  slab.rotation.x = 0.16;
  // 電柱（商店街）
  cyl(0.12, 0.16, 8, M.pole, -2.8, 0, -24.0, scene, 12);
  // 校門と学校（奥に見える体育館）
  BB(M.concrete, -3.0, -2.4, 0, 1.9, -41.3, -40.7);
  BB(M.concrete, 2.4, 3.0, 0, 1.9, -41.3, -40.7);
  panel(0.55, 0.25, deco(TH.schoolPlateTexture()), -2.7, 1.25, -40.68, 0);
  BB(M.block, -12, -3.0, 0, 1.6, -41.2, -40.8);
  BB(M.block, 3.0, 12, 0, 1.6, -41.2, -40.8);
  floorPlane(-12, 12, -70, -41, 0.002, M.sand, 2);
  BB(M.gymWall, -10, 10, 0, 8, -62, -58);
  BB(M.roof, -10.3, 10.3, 8, 8.4, -62.3, -57.7);
  BB(M.sidingA, -22, -12, 0, 10, -60, -46);
}

/* ===================== AREA 4：学校・体育館（避難所） ===================== */
function buildSchool({ scene, M, S, R }) {
  const { B, BB, cyl, floorPlane, panel } = S;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), new THREE.MeshBasicMaterial({ map: TT.skyTexture("dusk"), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
  floorPlane(-30, 30, -60, 20, -0.02, std({ color: 0x5a554c, roughness: 0.95 }), 4);
  floorPlane(-9.5, 9.5, -12, 2.5, 0, M.sand, 2);
  // 校門（後ろ）
  BB(M.concrete, -3.0, -2.4, 0, 1.9, 2.2, 2.8);
  BB(M.concrete, 2.4, 3.0, 0, 1.9, 2.2, 2.8);
  BB(M.block, -12, -3.0, 0, 1.6, 2.3, 2.7);
  BB(M.block, 3.0, 12, 0, 1.6, 2.3, 2.7);
  // 校舎（左）：割れた窓
  BB(M.gymWall, -14, -4.6, 0, 10.5, -11.5, 1.5);
  for (let f = 0; f < 3; f++) {
    for (let k = 0; k < 6; k++) {
      const z = 0.6 - k * 2.0;
      const y = 0.9 + f * 3.3;
      const w = BB(f === 0 && (k === 2 || k === 3) ? M.windowDark : M.windowDusk, -4.62, -4.56, y, y + 1.6, z - 1.6, z, scene, { cast: false });
      void w;
      BB(M.metal, -4.58, -4.54, y + 0.78, y + 0.82, z - 1.6, z, scene, { cast: false });
    }
  }
  const ck = panel(3.4, 1.6, M.glassCrack, -4.55, 0.9, -4.4, Math.PI / 2);
  ck.renderOrder = 3;
  const gz = AREA[4].zones.glass4;
  const sh = floorPlane(gz.x1 + 0.2, gz.x2, gz.z1, gz.z2, 0.008, M.shards, 1.3);
  sh.renderOrder = 2;
  const bitGeo = new THREE.TetrahedronGeometry(0.05);
  for (let i = 0; i < 40; i++) {
    const b = new THREE.Mesh(bitGeo, M.glass);
    b.position.set(gz.x1 + 0.2 + Math.random() * (gz.x2 - gz.x1 - 0.2), 0.02, gz.z1 + Math.random() * (gz.z2 - gz.z1));
    b.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    b.scale.set(1 + Math.random() * 2, 0.3, 1 + Math.random());
    scene.add(b);
  }
  // 右：くずれかけたブロック塀（真下は危険）と、がれき
  const bp = new THREE.Group();
  bp.position.set(5.2, 0, -4.6);
  BB(M.blockOld, -0.15, 0.15, 0, 1.9, -3.6, 3.6, bp);
  const ck2 = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), M.crack);
  ck2.position.set(-0.16, 0.95, 0);
  ck2.rotation.y = -Math.PI / 2;
  bp.add(ck2);
  scene.add(bp);
  R.blockPivot = bp;
  R.fallBlocks = [];
  for (let i = 0; i < 4; i++) {
    const b = B(0.39, 0.19, 0.15, M.blockOld, 5.05, 1.9, -6.5 + i * 0.9);
    R.fallBlocks.push(b);
  }
  const rz = AREA[4].zones.rubble;
  floorPlane(rz.x1, rz.x2, rz.z1, rz.z2, 0.006, M.rubble, 1.5);
  for (let i = 0; i < 18; i++) {
    const b = B(0.39, 0.19, 0.15, M.blockOld, rz.x1 + 0.2 + Math.random() * (rz.x2 - rz.x1 - 0.4), 0, rz.z1 + Math.random() * (rz.z2 - rz.z1));
    b.rotation.set(Math.random() * 0.5, Math.random() * 3, Math.random() * 0.5);
    b.castShadow = false;
  }
  BB(M.block, 5.4, 12, 0, 1.6, -8.4, -0.8);
  // 体育館の外観（入口の上に「体育館」・指定避難所の表示）
  const GH = 7;
  BB(M.gymWall, -9.2, -1.6, 0, GH, -12.2, -12.0);
  BB(M.gymWall, 1.6, 9.2, 0, GH, -12.2, -12.0);
  BB(M.gymWall, -1.6, 1.6, 2.7, GH, -12.2, -12.0);
  BB(M.roof, -9.6, 9.6, GH, GH + 0.4, -37.4, -11.6);
  BB(M.darkMetal, -1.7, -1.6, 0, 2.7, -12.25, -11.95);
  BB(M.darkMetal, 1.6, 1.7, 0, 2.7, -12.25, -11.95);
  panel(1.6, 0.72, deco(TH.schoolPlateTexture()), 3.2, 1.6, -11.97, 0);
  const tag = panel(1.4, 0.58, M.exitGlow, 0, 2.95, -11.97, 0);
  tag.castShadow = false;
  // 体育館の中
  floorPlane(-9.0, 9.0, -37.0, -12.2, 0, M.gymFloor, 4);
  const ln = floorPlane(-7.0, 7.0, -30.5, -13.5, 0.004, deco(TH.courtLineTexture(), { transparent: true, depthWrite: false }), 100);
  ln.renderOrder = 1;
  BB(M.gymWall, -9.2, -9.0, 0, GH, -37.0, -12.2);
  BB(M.gymWall, 9.0, 9.2, 0, GH, -37.0, -12.2);
  BB(M.gymWall, -9.2, 9.2, 0, GH, -37.2, -37.0);
  BB(M.woodLight, -9.0, -8.95, 0, 1.6, -37.0, -12.2, scene, { cast: false });
  BB(M.woodLight, 8.95, 9.0, 0, 1.6, -37.0, -12.2, scene, { cast: false });
  ceilingPlane(S, -9.0, 9.0, -37.0, -12.2, GH, M.concrete, 4);
  for (let z = -14; z > -37; z -= 3.5) BB(M.darkMetal, -9, 9, GH - 0.5, GH - 0.35, z - 0.08, z + 0.08, scene, { cast: false });
  // 高窓（夕方の光）
  for (const s of [-1, 1]) for (let z = -14.5; z > -36; z -= 3.5) {
    const w = panel(2.4, 1.2, M.windowDusk, s * 8.97, 4.8, z - 1.2, s < 0 ? Math.PI / 2 : -Math.PI / 2);
    w.castShadow = false;
  }
  // 揺れる吊り照明（上の端を軸に）
  R.gymLamps = [];
  for (const z of [-19.8, -21.5, -23.2]) for (const x of [-5, 0, 5]) {
    const g = new THREE.Group();
    g.position.set(x, GH - 0.35, z);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.6, 6), M.darkMetal);
    rod.position.y = -0.8;
    g.add(rod);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.4, 0.35, 16, 1, true), M.lampOff);
    shade.position.y = -1.75;
    shade.material.side = THREE.DoubleSide;
    g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), M.lampOff);
    bulb.position.y = -1.85;
    g.add(bulb);
    g.userData.ph = Math.random() * 6;
    scene.add(g);
    R.gymLamps.push(g);
  }
  // 天井から吊り下げたバスケットゴール（落下エリアの真ん中）
  const goal = new THREE.Group();
  goal.position.set(0, GH - 0.35, -21.5);
  for (const dx of [-0.6, 0.6]) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 8), M.darkMetal);
    r.position.set(dx, -1.15, 0);
    goal.add(r);
  }
  BB(M.white, -0.9, 0.9, -3.45, -2.3, -0.04, 0.04, goal);
  BB(M.paintRed, -0.3, 0.3, -3.2, -3.17, 0.045, 0.05, goal, { cast: false });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.015, 6, 20), M.orange);
  hoop.rotation.x = Math.PI / 2;
  hoop.position.set(0, -3.3, 0.3);
  goal.add(hoop);
  scene.add(goal);
  R.goal = goal;
  // 落下エリアのほこり（予兆）
  const nd = 90;
  const pos = new Float32Array(nd * 3);
  const z0 = AREA[4].zones.gym;
  for (let i = 0; i < nd; i++) {
    pos[i * 3] = -8 + Math.random() * 16;
    pos[i * 3 + 1] = Math.random() * 6.5;
    pos[i * 3 + 2] = z0.z1 + Math.random() * (z0.z2 - z0.z1);
  }
  const g2 = new THREE.BufferGeometry();
  g2.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  R.dust = new THREE.Points(g2, new THREE.PointsMaterial({ color: 0xd8cbb4, size: 0.06, transparent: true, opacity: 0, depthWrite: false }));
  R.dust.userData.top = 6.5;
  scene.add(R.dust);
  // 倒れたマット・パイプいす（つまずき）
  for (const [x1, x2, z1, z2] of AREA[4].trips) {
    const m = BB(M.matBlue, x1, x2, 0, 0.1, z1, z2);
    m.rotation.y = 0.12;
    BB(M.darkMetal, x1 + 0.1, x1 + 0.5, 0.1, 0.14, z1 + 0.1, z1 + 0.5, scene, { cast: false });
  }
  // 避難所受付（SAFE ZONE）
  const sf = floorPlane(-5.5, 5.5, -36.5, -31.0, 0.005, deco(TH.safeFloorTexture(), { transparent: true, depthWrite: false }), 100);
  sf.renderOrder = 1;
  BB(M.white, -4.2, 4.2, 0.7, 0.74, -34.4, -33.6);
  for (const x of [-4.1, -1.4, 1.4, 4.1]) BB(M.metal, x - 0.03, x + 0.03, 0, 0.7, -34.0, -33.95, scene, { cast: false });
  contactShadow(S, M, -4.2, 4.2, -34.4, -33.6);
  const bn = panel(6.4, 2.0, deco(TH.safeZoneBannerTexture(), { emissive: 0xffffff, emissiveMap: TH.safeZoneBannerTexture(), emissiveIntensity: 0.25 }), 0, 3.0, -36.95, 0);
  bn.castShadow = false;
  // 毛布・段ボールベッド（両わき）
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
    B(1.0, 0.35, 2.0, M.cardboard, s * 7.4, 0, -16 - k * 4.2);
    B(0.9, 0.08, 1.8, std({ color: [0x6d8fb0, 0xb07a6d, 0x7da07a][k % 3], roughness: 0.95 }), s * 7.4, 0.35, -16 - k * 4.2);
  }
  // 受付の机の上（名簿・水）
  for (let i = 0; i < 5; i++) cyl(0.04, 0.04, 0.22, std({ color: 0x8fb8d8, roughness: 0.2, transparent: true, opacity: 0.8 }), -3 + i * 0.25, 0.74, -34.0, scene, 10, { cast: false });
  B(0.34, 0.02, 0.24, M.white, 1.5, 0.74, -34.0);
}

/* ---------------------------------------------------------
 * 照明（エリアごと）。L.base に基準の強さを入れる
 * --------------------------------------------------------- */
export function buildLights(area, scene, L, LOW) {
  const hemiCfg = { 1: [0xbfc8d8, 0x5a4a3c, 0.75], 2: [0x8f9cc0, 0x3a3430, 0.55], 3: [0xc8b8c0, 0x4a4038, 0.85], 4: [0xc8b8c0, 0x4a4038, 0.8] }[area];
  L.hemi = new THREE.HemisphereLight(hemiCfg[0], hemiCfg[1], hemiCfg[2]);
  scene.add(L.hemi);
  const sun = new THREE.DirectionalLight(0xffb27a, area === 2 ? 0.9 : 1.6);
  if (area === 1) { sun.position.set(9, 3.2, -3.4); sun.target.position.set(0, 0, -3.2); }
  else if (area === 2) { sun.position.set(-12, 5, -4); sun.target.position.set(0, 0, -5); }
  else if (area === 3) { sun.position.set(-14, 8, -30); sun.target.position.set(0, 0, -18); }
  else { sun.position.set(-16, 10, -6); sun.target.position.set(0, 0, -14); }
  scene.add(sun);
  scene.add(sun.target);
  if (!LOW || area !== 2) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const s = sun.shadow.camera;
    s.left = -16; s.right = 16; s.top = 24; s.bottom = -24; s.near = 1; s.far = 60;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
  }
  L.sun = sun;
  L.base = { hemi: L.hemi.intensity, sun: sun.intensity };
  if (area === 1) {
    const f = new THREE.PointLight(0xffc89a, 4, 9, 2);
    f.position.set(2.0, 2.0, -3.2);
    scene.add(f);
  } else if (area === 2) {
    const cab = new THREE.PointLight(0xffe2a8, 9, 6, 2); // エレベーターのかご（明るい＝罠）
    cab.position.set(3.3, 2.0, -9.4);
    scene.add(cab);
    L.cab = cab;
    for (const [y, z] of [[2.0, -11.2], [-0.4, -16.6], [-2.8, -22.0]]) {
      const e = new THREE.PointLight(0x8affc0, 0.28, 2.6, 2); // 非常口の緑の光（ほのかに）
      e.position.set(0, y, z);
      scene.add(e);
    }
    const lamp = new THREE.PointLight(0xff4030, 0.8, 2.4, 2); // 解錠ボタンの赤い表示灯
    lamp.position.set(2.7, -5.1, -30.6);
    scene.add(lamp);
    L.unlock = lamp;
  } else if (area === 4) {
    for (const z of [-16, -27, -34]) {
      const p = new THREE.PointLight(0xffe0b0, 6, 14, 2);
      p.position.set(0, 5.5, z);
      scene.add(p);
    }
  }
}

/* ---------------------------------------------------------
 * ミニマップの間取り（エリアごと）
 * --------------------------------------------------------- */
const MAP_FLOORS = {
  1: [[-3.2, 3.2, -6.0, 1.4], [-3.2, 0.8, -10.8, -6.0], [1.1, 2.9, -12.0, -6.0]],
  2: [[-0.9, 0.9, -11.0, 1.0], [0.9, 2.6, -10.6, -8.2], [-0.9, 0.9, -26.0, -11.0], [-3.0, 3.0, -31.5, -26.0]],
  3: [[-3.0, 3.0, -41.0, 2.0]],
  4: [[-4.4, 4.8, -12.0, 2.0], [-9.0, 9.0, -37.0, -12.0]],
};
export function drawMapBase(area) {
  return ({ ctx, mx, mz, rect, map }) => {
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 1;
    ctx.fillStyle = "rgba(230, 226, 214, 0.28)";
    for (const [x1, x2, z1, z2] of MAP_FLOORS[area]) rect(x1, x2, z1, z2);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    if (area === 2) {
      // 階段（しま模様）
      for (let z = -12.2; z > -26; z -= 0.9) rect(-0.9, 0.9, z - 0.3, z, false);
      ctx.fillStyle = "rgba(255, 200, 80, 0.55)";
      rect(2.7, 3.9, -9.95, -8.85);
    }
    if (area === 3) {
      ctx.fillStyle = "rgba(120, 110, 100, 0.45)";
      rect(-3, 3, -21.5, -18);
    }
    if (area === 4) {
      ctx.fillStyle = "rgba(40, 170, 100, 0.55)";
      rect(-5.5, 5.5, -36.5, -31.0);
    }
    // 出口（EXIT）
    const ex = { 1: [2.0, -12.0], 2: [0, -31.5], 3: [0, -41.0], 4: [0, -33.5] }[area];
    ctx.fillStyle = "#2ea36b";
    ctx.beginPath();
    ctx.arc(mx(ex[0]), mz(ex[1]), Math.max(4, map.s * 0.7), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = `700 ${Math.max(8, Math.round(map.s * 1.1))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EXIT", mx(ex[0]), mz(ex[1]) - Math.max(9, map.s * 1.6));
  };
}
