/* =========================================================
 * 保育室編：3D空間（保育室・午睡コーナー・廊下・非常口・園庭）と当たり判定・是正ポイント
 *
 *  座標（m）：-z が前（北）。スタートは保育室の南側（遊びコーナー）。
 *   保育室：x -5〜5、z 6〜-10（天井 2.7m）。東の壁（x 5）が園庭側の掃き出し窓
 *     南東：カーテンの窓とじゅうたん／西：絵本棚・木のロッカー／中央：低い棚（消毒液・ハサミ）
 *     東：大きな掃き出し窓・キャスター付きワゴン／北西：午睡コーナー（布団・衝立・ブラインド）
 *   廊下：x -3〜13.6、z -10〜-12.9（天井 2.6m）。保育室の北の戸（x -0.3〜1.3）から入る
 *     収納ロッカー（上に重いケース）→ 消火器 → 非常口（東の端 x 13.6）
 *   園庭（一時避難場所）：非常口の外（x 13.6〜）。非常口を通ればゴール
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import * as HT from "./textures.js?v=20261222";
import * as TX from "../textures.js?v=20261222";
import { grassMaps, skyTexture, sidingMaps, roofMaps, routeArrowTexture } from "../tsugakuro/textures.js?v=20261222";

export const PR = 0.2; // プレイヤーの当たり判定の半径
export const SPAWN = { x: -1.6, z: 4.4, look: [-1.4, 0.85, -4] };
export const GOAL_X = 13.35;
export const SPEED_CHILD = 2.5; // 子ども（走って逃げる）
export const SPEED_ADULT = 2.0;
export const ROOM_H = 2.7;
const CORR_H = 2.6;
const WALL_H = 2.75;
const T = 0.15; // 壁の厚み

/* ---------------------------------------------------------
 * 危険・障害の位置（ゲーム側の判定と見た目で共有）
 * --------------------------------------------------------- */
export const Z = {
  fire: { x1: 0.9, x2: 5, z1: 0.2, z2: 6 }, // 燃えるカーテン・じゅうたん（近づくとやけど）
  shelf: { x1: -5, x2: -2.7, z1: -5.6, z2: -0.6 }, // 倒れる絵本棚・ロッカー
  spill: { x1: -1.5, x2: 1.5, z1: -3.5, z2: -1.5 }, // 床に飛び散った消毒液・ハサミ（注意の範囲。アウトは SPILL の上だけ）
  glass: { x1: 1.5, x2: 5, z1: -7.8, z2: -0.4 }, // 割れた掃き出し窓のガラス片（ふちから GLASS_INSET 内側に入ったらアウト）
  box: { x1: 3.7, x2: 6.5, z1: -13, z2: -10 }, // 廊下のロッカーから箱が落ちる（廊下の幅いっぱい）
  exit: { x1: 10.3, x2: 13.6, z1: -13, z2: -10 }, // 非常口の前の荷物（注意の範囲。アウトは EXIT_PILE の上・中だけ）
};
/** 床の危険は「真上を通ろうとしたときだけ」アウト・つまずき（足が少しかかった・横を通っただけならセーフ） */
export const GLASS_INSET = 0.15; // ガラス片：中心がふちからこれだけ内側に入ったら
export const STEP_INSET = 0.12; // 床の小物：同上
/** 床に飛び散った消毒液：水たまり [x, z, 幅, 奥行き, 向き]（中心の楕円の上）・転がったボトルとハサミ [x, z, 向き]（近くを踏んだら） */
export const SPILL = {
  puddles: [[-0.5, -1.9, 1.2, 0.9, 0.4], [0.7, -3.15, 1.1, 0.8, -0.6], [0.2, -1.8, 0.8, 0.6, 1.3]],
  bottles: [[-0.6, -1.85, 1.4], [0.9, -3.2, 1.5], [0.3, -1.7, 1.6]],
  scissors: [[-0.9, -3.1, 0.8], [1.1, -1.75, 2.2], [-0.2, -3.3, -0.4]],
  puddleR: 0.4, // 水たまりの板の大きさに対する、ぬれている楕円の半径の割合
  itemR: 0.16,
};
/** 非常口の前の荷物：地震の前の置き方 [x, y, z, 幅, 高さ, 奥行き, 色] と、崩れたあと [x, z, 向き]（廊下の幅いっぱいをふさぐ） */
export const EXIT_BOXES_CALM = [
  [11.0, 0, -12.55, 0.6, 0.45, 0.5, 0], [11.7, 0, -12.55, 0.6, 0.45, 0.5, 1], [11.35, 0.45, -12.5, 0.55, 0.4, 0.45, 2],
  [12.15, 0, -12.4, 0.45, 0.5, 0.5, 1], [10.95, 0.45, -12.55, 0.45, 0.35, 0.4, 2], [11.75, 0.45, -12.45, 0.5, 0.35, 0.45, 0],
];
export const EXIT_BOXES_FALLEN = [[10.9, -12.45, 0.3], [11.75, -11.85, -0.5], [10.85, -10.55, 0.9], [12.3, -10.65, 0.2], [11.95, -12.45, -0.3], [12.6, -11.7, 1.1]];
export const EXIT_STROLLER_FALLEN = [11.05, -11.45, 1.45]; // お散歩カー（横倒しで廊下をふさぐ）
/** 崩れた荷物の床の範囲 [x, z, 幅, 奥行き, 向き]。中心が PILE_MARGIN 以内に入ったら（乗り越える・押し通る）アウト */
export const EXIT_PILE = [
  ...EXIT_BOXES_FALLEN.map(([x, z, r], i) => [x, z, EXIT_BOXES_CALM[i][3], EXIT_BOXES_CALM[i][5], r]),
  [EXIT_STROLLER_FALLEN[0], EXIT_STROLLER_FALLEN[1], 1.32, 0.76, EXIT_STROLLER_FALLEN[2]],
];
export const PILE_MARGIN = 0.1;
/** 向きのある長方形 [x, z, 幅, 奥行き, 向き(rotation.y)] の上か（m だけ広げて） */
export function onBox([px, pz, w, d, r], x, z, m = 0) {
  const dx = x - px;
  const dz = z - pz;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return Math.abs(dx * c - dz * s) < w / 2 + m && Math.abs(dx * s + dz * c) < d / 2 + m;
}
/** 床に飛び散った消毒液・ハサミの上か */
export function onSpill(x, z) {
  for (const [px, pz, w, d, r] of SPILL.puddles) {
    // 板（flat）の向き：rotation (-π/2, 0, r)。ワールドの (dx, dz) → 板の (u, v)
    const dx = x - px;
    const dz = z - pz;
    const u = dx * Math.cos(r) - dz * Math.sin(r);
    const v = -dx * Math.sin(r) - dz * Math.cos(r);
    if ((u / (w * SPILL.puddleR)) ** 2 + (v / (d * SPILL.puddleR)) ** 2 < 1) return true;
  }
  for (const [px, pz] of [...SPILL.bottles, ...SPILL.scissors]) if (Math.hypot(x - px, z - pz) < SPILL.itemR) return true;
  return false;
}
/** すべるワゴン（第1部・第3部で是正していないとき）：レーン z、x1〜x2 を往復。hw/hd は半分の大きさ */
export const WAGON = { z: -4.5, x1: -2.15, x2: 1.0, hw: 0.36, hd: 0.26, period: 3.4, park: [1.0, -4.5] };
/** 足を取られる物（ヒモ・布団）。真正面から乗り越えようとすると つまずく（かすめる・横を通るのはセーフ）。[x1, x2, z1, z2, 種類] */
export const TRIP_OBST = [
  [-1.6, -0.45, -8.3, -7.6, "futon"],
  [-1.2, -0.5, -9.85, -9.35, "cord"],
];
/** 踏むと転ぶ床の小物（中心が、ふちから STEP_INSET だけ内側に入ったら）。[x1, x2, z1, z2, 種類] */
export const STEP_TRAPS = [
  [-3.3, -2.05, 0.55, 1.35, "toys"],
  [-0.9, 0.6, 0.55, 1.25, "books"],
];

/** 歩ける範囲（中心の位置） */
export const AREAS = [
  [-5 + PR, 5 - PR, -10 + PR, 6 - PR], // 保育室
  [-0.1, 1.1, -10.5, -9.6], // 保育室 → 廊下の戸
  [-3 + PR, 13.6, -12.9 + PR, -10 - T - PR], // 廊下
  [12.6, 14.2, -12.1, -10.9], // 非常口
];
/** 動かない家具 [x1, x2, z1, z2] */
export const FURN = [
  [-3.9, -2.1, 5.55, 6.0], // 南の低い棚（タオル・かご）
  [-4.4, -3.0, 2.2, 3.4], // 工作の机
  [-4.3, -3.0, 3.55, 4.0], // 子ども用のいす
  [-5, -4.5, -0.5, 0.7], // くつ箱（うわばき）
  [-5, -4.55, -2.6, -0.6], // 絵本棚
  [-5, -4.45, -5.5, -2.7], // 木のロッカー
  [-1.0, 1.0, -2.8, -2.2], // 低い棚（中央）
  [-1.85, -1.6, -8.0, -6.2], // 衝立
  [-4.45, -3.95, -6.95, -6.45], // いす（防災ずきん）
  [2.9, 4.7, -9.9, -9.2], // ピアノ
  [3.6, 6.6, -12.9, -12.4], // 廊下の収納ロッカー
  [11.45, 11.85, -10.45, -10.1], // 消火器
  [-2.9, -1.6, -12.9, -12.5], // 廊下のかばん棚
];
/** 角の割れたいす（是正前のみ） */
export const BROKEN_CHAIR = [-3.7, -3.1, -1.9, -1.3];
/** 止まっているワゴン（第2部・れんしゅう・是正後） */
export const WAGON_PARK = [WAGON.park[0] - WAGON.hw, WAGON.park[0] + WAGON.hw, WAGON.park[1] - WAGON.hd, WAGON.park[1] + WAGON.hd];
/** 地震の前（れんしゅう・第2部）：非常口の前の「ちょい置き」荷物（すき間はある） */
export const EXIT_CALM = [
  [10.6, 12.4, -12.9, -12.05], // 段ボール
  [10.9, 12.3, -11.15, -10.1], // お散歩カー（消火器の前）
];
/** 第1部で「荷物をどかす」をしたあと：壁ぎわへ寄せた荷物 */
export const EXIT_SIDE = [
  [11.6, 13.5, -12.9, -12.3],
  [11.85, 13.25, -10.95, -10.1],
];

/** アイテムの位置（x, z, 高さ） */
export const ITEM_POS = {
  towel: [-2.9, 5.78, 0.76], // スタートの後ろの低い棚の上（ふりかえると見える）
  uwabaki: [-4.25, 0.12, 0.0], // くつ箱の前
  hood: [-4.2, -6.7, 0.31], // 午睡コーナーの入口のいすの上
  dummy: [-3.3, 2.8, 0.46], // 工作の机の上
};

/** 第2部の是正ポイント（at：近づく位置、r：反応する距離、marker：3Dマーカー、map：地図の点） */
export const MPOINT = {
  curtain: { at: [[0.4, 2.8]], r: 1.6, marker: [4.5, 2.35, 3.2], map: [4.0, 3.2] },
  exit: { at: [[9.6, -11.4]], r: 1.7, marker: [11.6, 2.15, -11.4], map: [11.4, -11.4] },
  shelf: { at: [[-3.2, -2.6]], r: 1.7, marker: [-4.7, 2.0, -2.6], map: [-4.3, -2.6] },
  high: { at: [[0.0, -1.6], [3.4, -11.4]], r: 1.6, marker: [0.0, 1.3, -2.5], map: [0, -2.5] },
  window: { at: [[2.6, -3.6]], r: 1.8, marker: [4.6, 2.35, -4.0], map: [4.2, -4.0] },
  nap: { at: [[-0.9, -8.6]], r: 1.6, marker: [-1.7, 1.75, -7.1], map: [-2.8, -8.2] },
  toys: { at: [[-1.5, 2.0]], r: 1.5, marker: [-1.5, 0.95, 1.0], map: [-1.5, 1.0] },
};

/* ---------------------------------------------------------
 * マテリアル（全パートで共有。テクスチャはキャッシュ）
 * --------------------------------------------------------- */
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...o });
export function makeMaterials() {
  const fl = TX.floorMaps();
  const M = {
    floor: std({ map: fl.map, bumpMap: fl.bumpMap, bumpScale: 0.9, roughness: 0.55 }),
    wall: std({ ...TX.wallMaps([248, 241, 228]), bumpScale: 0.5, roughness: 0.93 }),
    wallCorr: std({ ...TX.wallMaps([240, 236, 226]), bumpScale: 0.5, roughness: 0.93 }),
    exterior: std({ ...sidingMaps([232, 226, 212], "mortar"), bumpScale: 0.7, roughness: 0.95 }),
    ceiling: std({ ...TX.wallMaps([246, 244, 238]), bumpScale: 0.25, roughness: 0.96, emissive: 0x5c564c, emissiveIntensity: 1 }),
    wainscot: std({ ...TX.woodMaps(34, 66, 11), bumpScale: 0.6, roughness: 0.6 }),
    woodLight: std({ ...TX.woodMaps(34, 64, 5), bumpScale: 0.8, roughness: 0.55 }),
    woodMid: std({ ...TX.woodMaps(28, 50, 6), bumpScale: 0.8, roughness: 0.5 }),
    woodDark: std({ ...TX.woodMaps(20, 28, 7), bumpScale: 0.7, roughness: 0.4 }),
    trim: std({ ...TX.woodMaps(30, 58, 4), bumpScale: 0.5, roughness: 0.5 }),
    white: std({ color: 0xf2efe8, roughness: 0.5 }),
    offwhite: std({ color: 0xe4ded2, roughness: 0.6 }),
    alu: std({ color: 0xbfc3c4, roughness: 0.3, metalness: 0.8 }),
    steel: std({ color: 0xc9ccca, roughness: 0.45, metalness: 0.4 }),
    darkMetal: std({ color: 0x3e4144, roughness: 0.4, metalness: 0.7 }),
    metal: std({ color: 0xb6b8b8, roughness: 0.3, metalness: 0.85 }),
    rubber: std({ color: 0x2a2a2a, roughness: 0.9 }),
    red: std({ color: 0xc8322a, roughness: 0.35 }),
    redStop: std({ color: 0xd8382a, roughness: 0.4, emissive: 0x3a0800 }),
    yellow: std({ color: 0xf0c53c, roughness: 0.5 }),
    blue: std({ color: 0x3f7cc4, roughness: 0.45 }),
    green: std({ color: 0x4fa36a, roughness: 0.5 }),
    pink: std({ color: 0xe88aa6, roughness: 0.5 }),
    orange: std({ color: 0xe8792e, roughness: 0.5 }),
    purple: std({ color: 0x9a7cc8, roughness: 0.5 }),
    teal: std({ color: 0x3fa6a2, roughness: 0.5 }),
    navy: std({ color: 0x2c3e66, roughness: 0.8 }),
    plasticClear: new THREE.MeshStandardMaterial({ color: 0xd6dfe6, roughness: 0.25, transparent: true, opacity: 0.62 }),
    plasticBlue: new THREE.MeshStandardMaterial({ color: 0x9cc3e6, roughness: 0.3, transparent: true, opacity: 0.78 }),
    cardboard: [1, 2, 3].map((s) => std({ map: TX.cardboardTexture(s), roughness: 0.9 })),
    glass: new THREE.MeshStandardMaterial({ color: 0xc8dbe6, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
    glassFilm: new THREE.MeshStandardMaterial({ color: 0xbfd6cf, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
    glassCrack: new THREE.MeshBasicMaterial({ map: HT.glassCrackTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    shards: new THREE.MeshStandardMaterial({ map: HT.shardsTexture(), transparent: true, depthWrite: false, roughness: 0.05, metalness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    shard: new THREE.MeshStandardMaterial({ color: 0xdff0f8, roughness: 0.02, metalness: 0.6, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
    puddle: new THREE.MeshStandardMaterial({ map: HT.puddleTexture(), transparent: true, depthWrite: false, roughness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    rug: std({ ...HT.kidsRugMaps(), bumpScale: 1.4, roughness: 1 }),
    frMat: std({ ...HT.frMatMaps(), bumpScale: 1.0, roughness: 0.9 }),
    curtain: std({ map: HT.curtainTexture("plain"), roughness: 0.95, side: THREE.DoubleSide }),
    curtainFR: std({ map: HT.curtainTexture("fr"), roughness: 0.95, side: THREE.DoubleSide }),
    frLabel: std({ map: HT.frLabelTexture(), roughness: 0.6 }),
    futonA: std({ map: HT.futonTexture("#f4c9cf"), roughness: 0.95 }),
    futonB: std({ map: HT.futonTexture("#bcd8f0"), roughness: 0.95 }),
    futonC: std({ map: HT.futonTexture("#f6e2a8"), roughness: 0.95 }),
    pillow: std({ color: 0xf7f3ea, roughness: 0.95 }),
    partition: std({ ...TX.fabricMaps("#9fc0b4", 3), bumpScale: 0.8, roughness: 0.95 }),
    blind: std({ map: HT.blindTexture(), roughness: 0.7, side: THREE.DoubleSide }),
    cord: std({ color: 0xece6d8, roughness: 0.7 }),
    lockerFront: std({ map: HT.lockerFrontTexture(), roughness: 0.65 }),
    bookFaces: std({ map: HT.bookFacesTexture(), roughness: 0.7 }),
    soil: std({ ...HT.soilMaps(), bumpScale: 1.4, roughness: 1 }),
    sand: std({ ...HT.sandMaps(), bumpScale: 1.6, roughness: 1 }),
    grass: std({ ...grassMaps(), bumpScale: 1.2, roughness: 1 }),
    house: std({ ...sidingMaps([214, 206, 192]), bumpScale: 0.6 }),
    houseRoof: std({ ...roofMaps("#5a6068"), bumpScale: 1.2, roughness: 0.7 }),
    trunk: std({ color: 0x5a4636, roughness: 0.95 }),
    foliage: std({ color: 0x4f7d3c, roughness: 0.9 }),
    foliage2: std({ color: 0x6a9446, roughness: 0.9 }),
    fence: std({ color: 0x5f7f6a, roughness: 0.6, metalness: 0.3 }),
    lampOn: new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfff1d8, emissiveIntensity: 1.4 }),
    scorch: new THREE.MeshBasicMaterial({ map: HT.scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    contact: new THREE.MeshBasicMaterial({ map: TX.contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    ao: new THREE.MeshBasicMaterial({ map: TX.aoStripTexture(), transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    route: new THREE.MeshBasicMaterial({ map: routeArrowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    keepClear: new THREE.MeshStandardMaterial({ map: HT.keepClearTexture(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    bottleLabel: std({ map: HT.bottleLabelTexture(), roughness: 0.4 }),
    sky: new THREE.MeshBasicMaterial({ map: skyTexture("day"), side: THREE.BackSide, fog: false, depthWrite: false }),
  };
  const deco = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.7, ...extra });
  M.exitSign = deco(HT.exitSignTexture(), { emissive: 0xffffff, emissiveMap: HT.exitSignTexture(), emissiveIntensity: 0.9 });
  M.gardenSign = deco(HT.gardenSignTexture(), { emissive: 0x0b2a18, emissiveIntensity: 0.6 });
  M.extSign = deco(HT.plateTexture("消火器", "#c8322a"), { emissive: 0x401010, emissiveIntensity: 0.4 });
  M.filmSticker = deco(HT.plateTexture("飛散防止フィルム", "#2f6a8a", "#fff", "施工済み"));
  M.lockSign = deco(HT.plateTexture("鍵付き薬品棚", "#3a4f80", "#fff", "医薬品・刃物"));
  M.roomSign = deco(HT.plateTexture("ほし組", "#e8792e", "#fff", "保育室"));
  M.routeMap = deco(HT.routeMapTexture(), { roughness: 0.6 });
  M.drawings = [0, 1, 2, 3, 4, 5].map((i) => deco(HT.kidsDrawingTexture(i), { roughness: 0.8 }));
  return M;
}

/** 映り込みが見える素材だけに環境マップを適用（CLAUDE.md 6章） */
export function envMaterials(M) {
  return [[M.glass, 1.2], [M.glassFilm, 1.0], [M.alu, 1.0], [M.metal, 1.0], [M.darkMetal, 0.8], [M.steel, 0.6], [M.floor, 0.35], [M.woodDark, 0.5], [M.red, 0.5], [M.shard, 1.2], [M.shards, 1.0], [M.puddle, 1.0], [M.plasticClear, 0.6]];
}

/* ---------------------------------------------------------
 * 構築
 * --------------------------------------------------------- */
/**
 * @param {object} c  { scene, M, S:{B,BB,cyl,floorPlane,panel}, R, part, has }
 */
export function buildWorld(c) {
  const { scene, M, R } = c;
  const { B, BB, cyl, floorPlane, panel } = c.S;
  const quake = c.part === 1 || c.part === 3;
  const has = c.has;
  R.occluders = [];
  const occ = (m) => { R.occluders.push(m); return m; };
  const flat = (mat, x, z, w, d, y = 0.004, rot = 0, parent = scene) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.set(-Math.PI / 2, 0, rot);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const group = (x = 0, y = 0, z = 0, parent = scene) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  /* ---- 空・園庭の地面 ---- */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 12), M.sky);
  sky.renderOrder = -1;
  scene.add(sky);
  floorPlane(-30, 50, -45, 40, -0.02, M.soil, 6);

  /* ---- 床・天井 ---- */
  floorPlane(-5, 5, -10, 6, 0, M.floor, 1.25);
  floorPlane(-3, 13.6, -12.9, -10, 0, M.floor, 1.25);
  floorPlane(-0.3, 1.3, -10.16, -9.99, 0.001, M.trim, 1); // 戸の敷居
  const ceil = (x1, x2, z1, z2, y) => {
    const m = floorPlane(x1, x2, z1, z2, y, M.ceiling, 1.5);
    m.rotation.x = Math.PI / 2;
    m.receiveShadow = false;
    return m;
  };
  ceil(-5, 5, -10, 6, ROOM_H);
  ceil(-3, 13.6, -12.9, -10, CORR_H);
  // 屋根（外から見たときの建物の上面）
  BB(M.offwhite, -5 - T, 13.6 + T, WALL_H, WALL_H + 0.22, -12.9 - T, 6 + T, scene, { cast: true });
  BB(M.offwhite, 5, 13.6 + T, WALL_H, WALL_H + 0.22, -10, -6, scene, { cast: false }); // ひさし（廊下の上）

  /* ---- 壁（開口部を避けて組む） ---- */
  const wallMat = M.wall;
  // 保育室：西・南
  occ(BB(wallMat, -5 - T, -5, 0, WALL_H, -10 - T, 6 + T));
  occ(BB(wallMat, -5 - T, 5 + T, 0, WALL_H, 6, 6 + T));
  // 保育室：東（園庭側）。窓A（カーテン）z 1.4〜5.0、窓B（掃き出し）z -7.4〜-0.6
  occ(BB(M.exterior, 5, 5 + T, 0, WALL_H, 5.0, 6 + T));
  occ(BB(M.exterior, 5, 5 + T, 0, WALL_H, -0.6, 1.4));
  occ(BB(M.exterior, 5, 5 + T, 0, WALL_H, -10, -7.4));
  occ(BB(M.exterior, 5, 5 + T, 2.1, WALL_H, 1.4, 5.0));
  occ(BB(M.exterior, 5, 5 + T, 2.1, WALL_H, -7.4, -0.6));
  // 内側の仕上げ（東の壁の室内側）
  for (const [z1, z2] of [[5.0, 6], [-0.6, 1.4], [-10, -7.4]]) BB(wallMat, 4.99, 5.0, 0, ROOM_H, z1, z2, scene, { cast: false });
  for (const [z1, z2] of [[1.4, 5.0], [-7.4, -0.6]]) BB(wallMat, 4.99, 5.0, 2.1, ROOM_H, z1, z2, scene, { cast: false });
  // 保育室と廊下の間（北）：戸 x -0.3〜1.3、室内窓（ブラインド） x -4.6〜-1.2・高さ 0.9〜2.0
  const NZ1 = -10 - T;
  occ(BB(wallMat, -5 - T, -4.6, 0, WALL_H, NZ1, -10));
  occ(BB(wallMat, -4.6, -1.2, 0, 0.9, NZ1, -10));
  occ(BB(wallMat, -4.6, -1.2, 2.0, WALL_H, NZ1, -10));
  occ(BB(wallMat, -1.2, -0.3, 0, WALL_H, NZ1, -10));
  occ(BB(wallMat, -0.3, 1.3, 2.05, WALL_H, NZ1, -10));
  occ(BB(wallMat, 1.3, 5 + T, 0, WALL_H, NZ1, -10));
  // 廊下：南（園庭側の高窓 x 6.2〜9.6・高さ 0.95〜2.0）・北・西・東（非常口 z -12.3〜-10.7）
  occ(BB(M.wallCorr, 5 + T, 6.2, 0, WALL_H, NZ1, -10));
  occ(BB(M.wallCorr, 6.2, 9.6, 0, 0.95, NZ1, -10));
  occ(BB(M.wallCorr, 6.2, 9.6, 2.0, WALL_H, NZ1, -10));
  occ(BB(M.wallCorr, 9.6, 13.6 + T, 0, WALL_H, NZ1, -10));
  occ(BB(M.wallCorr, -3 - T, 13.6 + T, 0, WALL_H, -12.9 - T, -12.9));
  occ(BB(M.wallCorr, -3 - T, -3, 0, WALL_H, -12.9, -10));
  occ(BB(M.wallCorr, 13.6, 13.6 + T, 0, WALL_H, -12.9, -12.3));
  occ(BB(M.wallCorr, 13.6, 13.6 + T, 0, WALL_H, -10.7, NZ1));
  occ(BB(M.wallCorr, 13.6, 13.6 + T, 2.1, WALL_H, -12.3, -10.7));
  // 外壁の仕上げ（園庭から見える面）
  BB(M.exterior, 5 + T, 13.6 + T, 0, WALL_H, -10.02, -10.0, scene, { cast: false });
  BB(M.exterior, 13.6 + T, 13.62 + T, 0, WALL_H, -12.9 - T, -12.3);
  BB(M.exterior, 13.6 + T, 13.62 + T, 0, WALL_H, -10.7, -10 + 0.0);

  /* ---- 腰壁（木）・巾木・廻り縁・壁際の陰影 ---- */
  const wains = (x1, x2, z1, z2) => BB(M.wainscot, x1, x2, 0, 0.9, z1, z2, scene, { cast: false, uvScale: 1 });
  wains(-5, -4.98, -10, 6);
  wains(-5, 5, 5.98, 6);
  wains(4.98, 5, 5.0, 6);
  wains(4.98, 5, -0.6, 1.4);
  wains(4.98, 5, -10, -7.4);
  wains(-5, -4.6, -10, -9.98);
  wains(-1.2, -0.3, -10, -9.98);
  wains(1.3, 5, -10, -9.98);
  // 腰壁の見切り
  for (const [x1, x2, z1, z2] of [[-5, -4.96, -10, 6], [-5, 5, 5.96, 6], [-5, -4.6, -10, -9.96], [-1.2, -0.3, -10, -9.96], [1.3, 5, -10, -9.96]]) BB(M.trim, x1, x2, 0.9, 0.93, z1, z2, scene, { cast: false });
  // 廊下の巾木
  BB(M.trim, -3, 13.6, 0, 0.08, -12.9, -12.88, scene, { cast: false });
  BB(M.trim, -3, -0.3, 0, 0.08, -10.17, -10.15, scene, { cast: false });
  BB(M.trim, 1.3, 13.6, 0, 0.08, -10.17, -10.15, scene, { cast: false });
  // 廻り縁
  BB(M.trim, -5, 5, ROOM_H - 0.04, ROOM_H, 5.96, 6, scene, { cast: false });
  BB(M.trim, -5, -4.96, ROOM_H - 0.04, ROOM_H, -10, 6, scene, { cast: false });
  BB(M.trim, -5, 5, ROOM_H - 0.04, ROOM_H, -10, -9.96, scene, { cast: false });
  // 壁際の陰影（床側）
  const ao = (x1, z1, x2, z2, nx, nz, h = 0.3) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const w = new THREE.Mesh(new THREE.PlaneGeometry(len, h * 0.8), M.ao);
    w.rotation.order = "YXZ";
    w.rotation.y = Math.atan2(nx, nz);
    w.rotation.x = -Math.PI / 2;
    w.position.set((x1 + x2) / 2 + nx * h * 0.4, 0.003, (z1 + z2) / 2 + nz * h * 0.4);
    scene.add(w);
  };
  ao(-5, -10, -5, 6, 1, 0);
  ao(-5, 6, 5, 6, 0, -1);
  ao(-5, -10, -0.3, -10, 0, 1);
  ao(1.3, -10, 5, -10, 0, 1);
  ao(5, -10, 5, -7.4, -1, 0);
  ao(-3, -12.9, 13.6, -12.9, 0, 1);
  ao(-3, -10.15, -0.3, -10.15, 0, -1);
  ao(1.3, -10.15, 13.6, -10.15, 0, -1);

  /* ---- 天井照明（光るパネル） ---- */
  R.lampMeshes = [];
  for (const [x, z] of [[-2.2, 3.2], [2.2, 3.2], [-2.2, -2.0], [2.2, -2.0], [-2.2, -7.0], [2.2, -7.0]]) {
    BB(M.white, x - 0.7, x + 0.7, ROOM_H - 0.06, ROOM_H, z - 0.2, z + 0.2, scene, { cast: false });
    R.lampMeshes.push(BB(M.lampOn, x - 0.65, x + 0.65, ROOM_H - 0.065, ROOM_H - 0.055, z - 0.16, z + 0.16, scene, { cast: false }));
  }
  for (const x of [-1.5, 2.5, 6.5, 10.5]) {
    cyl(0.16, 0.16, 0.03, M.white, x, CORR_H - 0.03, -11.5, scene, 20, { cast: false });
    R.lampMeshes.push(cyl(0.13, 0.13, 0.01, M.lampOn, x, CORR_H - 0.035, -11.5, scene, 20, { cast: false }));
  }

  /* ---- 壁の掲示（子どもの絵・時計・クラスの札・旗のガーランド） ---- */
  M.drawings.forEach((mat, i) => {
    const x = -4.2 + i * 0.75;
    BB(M.white, x - 0.27, x + 0.27, 1.38, 1.82, 5.97, 5.99, scene, { cast: false });
    panel(0.48, 0.38, mat, x, 1.41, 5.965, Math.PI);
  });
  for (let i = 0; i < 3; i++) {
    const z = 4.6 - i * 0.8;
    panel(0.5, 0.4, M.drawings[(i + 2) % 6], -4.97, 1.45, z, Math.PI / 2);
  }
  // 時計
  const clock = group(2.4, 2.05, -9.97);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.2, 28), M.white);
  face.position.z = 0.012;
  clock.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 28), M.orange);
  rim.position.z = 0.012;
  clock.add(rim);
  for (const [rz, len] of [[0.6, 0.12], [-1.8, 0.16]]) {
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.012, len, 0.005), M.darkMetal);
    hand.geometry.translate(0, len / 2, 0);
    hand.rotation.z = rz;
    hand.position.z = 0.02;
    clock.add(hand);
  }
  // クラスの札（廊下側）
  panel(0.6, 0.19, M.roomSign, 1.8, 2.15, -10.16, Math.PI);
  // 旗のガーランド
  const flags = [M.red, M.yellow, M.blue, M.green, M.pink, M.orange];
  for (let i = 0; i < 14; i++) {
    const x = -4.5 + i * 0.66;
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 3), flags[i % flags.length]);
    f.rotation.x = Math.PI;
    f.position.set(x, ROOM_H - 0.3 - Math.sin((i / 13) * Math.PI) * 0.16, 5.6);
    f.castShadow = false;
    scene.add(f);
  }

  /* ---- 窓A（カーテン・じゅうたん）：危険1 ---- */
  const winFrame = (zA, zB, panes) => {
    const g = group();
    BB(M.alu, 4.96, 5.08, 0, 0.05, zB, zA, g); // 下枠
    BB(M.alu, 4.96, 5.08, 2.06, 2.1, zB, zA, g); // 上枠
    for (let i = 0; i <= panes; i++) {
      const z = zB + ((zA - zB) * i) / panes;
      BB(M.alu, 4.98, 5.06, 0, 2.1, z - 0.03, z + 0.03, g);
    }
    return g;
  };
  winFrame(5.0, 1.4, 2);
  for (let i = 0; i < 2; i++) {
    const p = panel(1.75, 2.0, M.glass, 5.02, 0.05, 1.4 + 0.9 + i * 1.8, -Math.PI / 2);
    p.castShadow = false;
    p.receiveShadow = false;
  }
  // カーテンレール
  BB(M.white, 4.78, 4.86, 2.2, 2.24, 1.2, 5.2);
  const curtainFR = quake && has("curtain");
  R.curtains = [];
  const curtainMesh = (zc, w, mat) => {
    const geo = new THREE.PlaneGeometry(w, 2.12, 28, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / w) * Math.PI * 9) * 0.045);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(4.8, 0.06 + 1.06, zc);
    m.rotation.y = -Math.PI / 2;
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    R.curtains.push(m);
    return m;
  };
  curtainMesh(4.55, 1.2, curtainFR ? M.curtainFR : M.curtain);
  curtainMesh(1.95, 1.2, curtainFR ? M.curtainFR : M.curtain);
  // じゅうたん（防炎表示なし）／防炎マット
  R.rug = floorPlane(1.2, 4.7, 0.6, 5.3, 0.008, curtainFR ? M.frMat : M.rug, curtainFR ? 1 : 3.5);
  // 防炎ラベル（是正後）
  R.frLabels = group();
  for (const [z, y] of [[4.15, 0.2], [2.35, 0.2]]) panel(0.14, 0.09, M.frLabel, 4.76, y, z, -Math.PI / 2, R.frLabels);
  flat(M.frLabel, 1.45, 0.85, 0.24, 0.15, 0.012, 0, R.frLabels);
  R.frLabels.visible = curtainFR;
  // 地震の火花：コンセントとタコ足配線
  BB(M.white, 4.97, 4.99, 0.25, 0.37, 3.0, 3.12, scene, { cast: false });
  const tap = B(0.22, 0.05, 0.07, M.white, 4.75, 0, 3.05);
  tap.castShadow = false;
  // こげ跡・炎・けむり（第1部・第3部で是正していないとき）
  R.fire = null;
  if (quake && !curtainFR) {
    R.scorch = group();
    panel(1.3, 1.6, M.scorch, 4.77, 0.0, 4.4, -Math.PI / 2, R.scorch);
    panel(1.3, 1.6, M.scorch, 4.77, 0.0, 2.1, -Math.PI / 2, R.scorch);
    flat(M.scorch, 3.6, 3.6, 2.4, 2.6, 0.012, 0.4, R.scorch);
    flat(M.scorch, 2.4, 1.9, 1.6, 1.4, 0.013, 1.2, R.scorch);
    const flameMat = new THREE.SpriteMaterial({ map: HT.flameTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: 0xffffff });
    const sprites = [];
    const spots = [[4.7, 0.5, 4.6], [4.7, 0.9, 4.2], [4.7, 1.4, 4.7], [4.7, 0.6, 2.2], [4.7, 1.1, 1.8], [4.6, 1.7, 2.3], [4.3, 0.25, 3.4], [3.8, 0.2, 4.4], [3.4, 0.18, 2.8], [2.6, 0.16, 2.2], [3.0, 0.2, 1.3], [4.0, 0.25, 1.6], [2.1, 0.14, 3.5], [4.7, 1.9, 3.9]];
    for (const [x, y, z] of spots) {
      const s = new THREE.Sprite(flameMat.clone());
      s.position.set(x, y, z);
      s.userData.base = [x, y, z];
      s.userData.ph = Math.random() * 10;
      s.userData.size = 0.45 + Math.random() * 0.4;
      s.scale.set(0.001, 0.001, 1);
      s.renderOrder = 6;
      scene.add(s);
      sprites.push(s);
    }
    R.fire = sprites;
    // けむり（天井へたまる）
    const n = 46;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = 2 + Math.random() * 2.8;
      pos[i * 3 + 1] = 0.5 + Math.random() * 2.1;
      pos[i * 3 + 2] = 0.8 + Math.random() * 4.6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    R.smoke = new THREE.Points(g, new THREE.PointsMaterial({ map: HT.smokeTexture(), size: 1.3, transparent: true, opacity: 0, depthWrite: false, color: 0x55524f }));
    R.smoke.renderOrder = 7;
    scene.add(R.smoke);
  }

  /* ---- 南の低い棚（タオル）・工作の机（誘惑ダミー）・いす ---- */
  const cubby = group(-3.0, 0, 5.78);
  BB(M.woodLight, -0.9, 0.9, 0, 0.74, -0.22, 0.22, cubby);
  for (let i = 0; i < 4; i++) {
    const x = -0.68 + i * 0.45;
    BB(M.woodDark, x - 0.19, x + 0.19, 0.06, 0.34, -0.225, -0.2, cubby, { cast: false });
    BB(M.woodDark, x - 0.19, x + 0.19, 0.4, 0.68, -0.225, -0.2, cubby, { cast: false });
    B(0.3, 0.2, 0.3, [M.pink, M.teal, M.yellow, M.blue][i], x, 0.08, -0.04, cubby, { cast: false });
  }
  const table = group(-3.7, 0, 2.8);
  BB(M.woodLight, -0.7, 0.7, 0.42, 0.46, -0.6, 0.6, table);
  for (const [x, z] of [[-0.62, -0.52], [0.62, -0.52], [-0.62, 0.52], [0.62, 0.52]]) cyl(0.025, 0.025, 0.42, M.white, x, 0, z, table, 8);
  // 工作の道具（紙・クレヨン）
  BB(M.white, -0.5, -0.1, 0.46, 0.465, -0.35, 0.05, table, { cast: false });
  BB(M.yellow, -0.4, 0.0, 0.46, 0.466, 0.1, 0.4, table, { cast: false });
  for (let i = 0; i < 5; i++) {
    const cr = cyl(0.008, 0.008, 0.08, flags[i], -0.2 + i * 0.03, 0.47, -0.45, table, 6, { cast: false });
    cr.rotation.z = Math.PI / 2;
  }
  const kidChair = (x, z, rotY, parent = scene, broken = false) => {
    const g = group(x, 0, z, parent);
    g.rotation.y = rotY;
    BB(M.woodLight, -0.15, 0.15, 0.26, 0.3, -0.15, 0.15, g);
    BB(M.woodLight, -0.15, 0.15, 0.3, 0.58, 0.12, 0.15, g);
    for (const [lx, lz] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) {
      if (broken && lx > 0 && lz < 0) continue;
      BB(M.woodMid, lx - 0.015, lx + 0.015, 0, 0.26, lz - 0.015, lz + 0.015, g);
    }
    return g;
  };
  kidChair(-3.3, 3.75, Math.PI);
  kidChair(-4.0, 3.75, Math.PI);

  /* ---- 床の小さな玩具・絵本（障害7） ---- */
  R.toyGroups = [];
  const toyCols = [M.red, M.yellow, M.blue, M.green, M.pink, M.orange, M.purple, M.teal];
  let sd = 11;
  const rnd = () => ((sd = (sd * 9301 + 49297) % 233280) / 233280);
  const scatterToys = (x1, x2, z1, z2, kind) => {
    const g = group();
    const n = kind === "books" ? 9 : 20;
    for (let i = 0; i < n; i++) {
      const x = x1 + 0.1 + rnd() * (x2 - x1 - 0.2);
      const z = z1 + 0.1 + rnd() * (z2 - z1 - 0.2);
      if (kind === "books" && i < 4) {
        const bk = B(0.24, 0.02, 0.32, toyCols[i % 8], x, 0, z, g, { cast: false });
        bk.rotation.y = rnd() * 3;
        const pg = B(0.22, 0.012, 0.3, M.white, x, 0.02, z, g, { cast: false });
        pg.rotation.y = bk.rotation.y;
      } else {
        const s = 0.05 + rnd() * 0.05;
        const k = rnd();
        const mat = toyCols[Math.floor(rnd() * 8)];
        const m = k < 0.6 ? B(s, s, s, mat, x, 0, z, g, { cast: false }) : cyl(s * 0.5, s * 0.5, s, mat, x, 0, z, g, 10, { cast: false });
        m.rotation.y = rnd() * 3;
        if (rnd() < 0.3) m.rotation.z = Math.PI / 2;
      }
    }
    R.toyGroups.push(g);
    return g;
  };
  const toysTidy = quake && has("toys");
  {
    STEP_TRAPS.forEach(([x1, x2, z1, z2, kind]) => scatterToys(x1, x2, z1, z2, kind));
    // 木の汽車のおもちゃ
    const train = group(-2.6, 0, 0.95, R.toyGroups[0]);
    for (let i = 0; i < 3; i++) {
      B(0.16, 0.08, 0.1, [M.red, M.blue, M.green][i], i * 0.2, 0.02, 0, train, { cast: false });
      for (const dz of [-0.055, 0.055]) {
        const w = cyl(0.025, 0.025, 0.015, M.darkMetal, i * 0.2, 0.02, dz, train, 10, { cast: false });
        w.rotation.x = Math.PI / 2;
      }
    }
  }
  // おもちゃ箱（是正後に小物を回収する先）
  R.toyBox = group(-4.4, 0, 4.7);
  BB(M.woodMid, -0.35, 0.35, 0, 0.42, -0.25, 0.25, R.toyBox);
  BB(M.yellow, -0.36, 0.36, 0.34, 0.4, -0.26, 0.26, R.toyBox, { cast: false });
  R.toyBoxItems = group(0, 0, 0, R.toyBox);
  for (let i = 0; i < 6; i++) B(0.08, 0.08, 0.08, toyCols[i], -0.2 + (i % 3) * 0.18, 0.4, -0.08 + Math.floor(i / 3) * 0.14, R.toyBoxItems, { cast: false });
  R.toyBoxItems.visible = toysTidy;
  for (const g of R.toyGroups) g.visible = !toysTidy;
  // 避難動線の緑の矢印（是正後）
  R.toyArrows = group();
  for (const [x, z] of [[-1.5, 3.0], [-1.5, 1.2], [-1.5, -0.6]]) flat(M.route, x, z, 0.6, 0.6, 0.01, 0, R.toyArrows).renderOrder = 2;
  R.toyArrows.visible = toysTidy;

  /* ---- くつ箱（うわばき）・絵本棚・木のロッカー（危険3） ---- */
  const shoe = group(-4.75, 0, 0.1);
  BB(M.woodLight, -0.25, 0.25, 0, 0.62, -0.6, 0.6, shoe);
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 4; k++) {
      const z = -0.45 + k * 0.3;
      const y = 0.06 + i * 0.19;
      BB(M.woodDark, 0.24, 0.255, y, y + 0.15, z - 0.13, z + 0.13, shoe, { cast: false });
      B(0.16, 0.05, 0.08, M.white, 0.18, y, z - 0.05, shoe, { cast: false });
      B(0.16, 0.05, 0.08, M.white, 0.18, y, z + 0.05, shoe, { cast: false });
    }
  }
  const shelfFixed = quake && has("shelf");
  // 絵本棚（前に倒れる回転軸は正面の下端）
  R.shelfPivot = group(-4.55, 0, -1.6);
  const bs = group(-0.225, 0, 0, R.shelfPivot);
  occ(BB(M.woodLight, -0.225, 0.225, 0, 1.55, -1.0, 1.0, bs));
  const bf = panel(1.94, 1.45, M.bookFaces, 0.228, 0.06, 0, Math.PI / 2, bs);
  bf.castShadow = false;
  // 上の飾り（ぬいぐるみ・かご）
  B(0.3, 0.2, 0.3, M.pink, 0, 1.55, -0.5, bs);
  const bear = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), M.woodMid);
  bear.position.set(0, 1.66, 0.4);
  bs.add(bear);
  // 木のロッカー
  R.lockerPivot = group(-4.45, 0, -4.1);
  const lk = group(-0.275, 0, 0, R.lockerPivot);
  occ(BB(M.woodLight, -0.275, 0.275, 0, 1.25, -1.4, 1.4, lk));
  const lf = panel(2.76, 1.16, M.lockerFront, 0.278, 0.04, 0, Math.PI / 2, lk);
  lf.castShadow = false;
  // ロッカーの上の荷物（子どもの作品の箱）
  B(0.4, 0.22, 0.5, M.cardboard[0], 0, 1.25, -0.8, lk);
  B(0.4, 0.18, 0.45, M.cardboard[1], 0, 1.25, 0.3, lk);
  // 天井に突っ張る転倒防止棒（是正後）。工具も壁の穴あけもいらない。絵本棚・ロッカーの奥（壁側）に2本ずつ立てる
  // 壁の薬品棚（z -3.6〜-2.8）と、上に置いた箱・ぬいぐるみをよけた位置。伸びる動きは game.js の MEASURE_FX.shelf
  R.antiTip = group();
  R.antiTipPoles = [];
  {
    const body = std({ color: 0xd3cdc1, roughness: 0.45 }); // 外筒（アイボリーの樹脂）
    const inner = std({ color: 0xe9e9e6, roughness: 0.22, metalness: 0.55 }); // 内筒（白い金属）
    const pad = std({ color: 0x8b8781, roughness: 0.9 }); // 天板・天井に当たる滑り止め
    const grip = std({ color: 0x9c968c, roughness: 0.6 }); // 回して伸ばすつまみ
    for (const [z, top] of [[-2.45, 1.55], [-0.75, 1.55], [-5.35, 1.25], [-4.33, 1.25]]) {
      const len = ROOM_H - top; // 天板から天井まで
      const lo = len * 0.55; // 外筒の長さ
      const p = group(-4.87, top, z, R.antiTip);
      B(0.08, 0.008, 0.08, pad, 0, 0, 0, p, { cast: false });
      B(0.075, 0.016, 0.075, body, 0, 0.008, 0, p, { cast: false });
      cyl(0.021, 0.021, lo, body, 0, 0.024, 0, p, 18, { cast: false });
      const knob = cyl(0.028, 0.028, 0.04, grip, 0, 0.004 + lo, 0, p, 12, { cast: false });
      const up = group(0, 0, 0, p);
      cyl(0.0145, 0.0145, len - 0.048 - lo, inner, 0, 0.024 + lo, 0, up, 14, { cast: false });
      B(0.075, 0.016, 0.075, body, 0, len - 0.024, 0, up, { cast: false });
      B(0.08, 0.008, 0.08, pad, 0, len - 0.008, 0, up, { cast: false });
      R.antiTipPoles.push({ p, up, knob });
    }
  }
  R.antiTip.visible = shelfFixed;
  // 角の割れたいす（破損備品）
  R.brokenChair = shelfFixed ? null : kidChair(-3.4, -1.6, 0.5, scene, true);
  if (R.brokenChair) {
    R.brokenChair.rotation.z = 0.12;
    R.brokenChair.position.y = -0.01;
    const crack = B(0.08, 0.04, 0.06, M.woodDark, 0.15, 0.27, -0.15, R.brokenChair, { cast: false });
    crack.rotation.set(0.6, 0.3, 0.8);
  }
  // 鍵付きの高所の薬品棚（是正後に消毒液・ハサミをしまう先）
  R.cabinet = group(-4.98, 1.72, -3.2);
  BB(M.white, 0, 0.32, 0, 0.5, -0.4, 0.4, R.cabinet);
  BB(M.offwhite, 0.32, 0.335, 0.02, 0.48, -0.39, -0.01, R.cabinet, { cast: false });
  BB(M.offwhite, 0.32, 0.335, 0.02, 0.48, 0.01, 0.39, R.cabinet, { cast: false });
  B(0.02, 0.06, 0.04, M.metal, 0.34, 0.22, 0, R.cabinet, { cast: false }); // 鍵
  panel(0.4, 0.125, M.lockSign, 0.17, 0.52, 0, Math.PI / 2, R.cabinet);

  /* ---- 中央の低い棚（消毒液・ハサミ）：危険4 ---- */
  const island = group(0, 0, -2.5);
  BB(M.woodLight, -1.0, 1.0, 0, 0.62, -0.3, 0.3, island);
  BB(M.woodDark, -0.96, 0.96, 0.06, 0.3, 0.29, 0.302, island, { cast: false });
  BB(M.woodDark, -0.96, 0.96, 0.33, 0.58, 0.29, 0.302, island, { cast: false });
  for (let i = 0; i < 4; i++) {
    B(0.36, 0.2, 0.26, toyCols[i + 2], -0.7 + i * 0.47, 0.08, 0.1, island, { cast: false }); // おもちゃのかご
    B(0.36, 0.18, 0.26, toyCols[i + 4], -0.7 + i * 0.47, 0.35, -0.1, island, { cast: false });
  }
  const bottle = (parent, x, y, z, color) => {
    const b = group(x, y, z, parent);
    cyl(0.045, 0.045, 0.2, color, 0, 0, 0, b, 12);
    const lb = cyl(0.046, 0.046, 0.08, M.bottleLabel, 0, 0.06, 0, b, 12, { cast: false });
    lb.castShadow = false;
    cyl(0.018, 0.03, 0.05, M.white, 0, 0.2, 0, b, 10);
    BB(M.white, -0.005, 0.005, 0.24, 0.26, 0, 0.05, b, { cast: false });
    return b;
  };
  const scissors = (parent, x, y, z, rot = 0) => {
    const s = group(x, y, z, parent);
    s.rotation.y = rot;
    BB(M.metal, -0.1, 0.06, 0, 0.008, -0.008, 0.008, s, { cast: false });
    for (const dz of [-0.03, 0.03]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.008, 6, 14), M.red);
      h.rotation.x = Math.PI / 2;
      h.position.set(0.09, 0.005, dz);
      s.add(h);
    }
    return s;
  };
  R.bottles = group(0, 0.62, -2.5);
  const highDone = quake && has("high");
  if (!quake) {
    bottle(R.bottles, -0.6, 0, 0.05, M.white);
    bottle(R.bottles, -0.45, 0, -0.08, M.blue);
    bottle(R.bottles, 0.5, 0, 0.0, M.white);
    const cup = cyl(0.05, 0.045, 0.1, M.teal, 0.2, 0, 0.05, R.bottles, 12);
    cup.castShadow = false;
    for (const r of [-0.2, 0.25]) {
      const sc = scissors(R.bottles, 0.2, 0.12, 0.05, r);
      sc.rotation.z = Math.PI / 2 - 0.2;
    }
  } else if (!highDone) {
    // 地震で床へ飛び散った（第1部・第3部）
    R.spill = group();
    SPILL.puddles.forEach(([x, z, w, d, r], i) => flat(M.puddle, x, z, w, d, 0.006 + (i === 2 ? 0.001 : 0), r, R.spill));
    SPILL.bottles.forEach(([x, z, rx], i) => {
      const b = bottle(R.spill, x, 0.045, z, i === 1 ? M.blue : M.white);
      b.rotation.set(rx, Math.random() * 3, 0);
    });
    for (const [x, z, r] of SPILL.scissors) scissors(R.spill, x, 0.005, z, r);
  }
  // 鍵付きの棚の中身（是正後）
  R.cabinetItems = group(0, 0, 0, R.cabinet);
  bottle(R.cabinetItems, 0.16, 0.04, -0.22, M.white);
  bottle(R.cabinetItems, 0.16, 0.04, 0.0, M.blue);
  scissors(R.cabinetItems, 0.16, 0.06, 0.22, 0);
  R.cabinetItems.visible = highDone;

  /* ---- 園庭側の大きな掃き出し窓（危険5） ---- */
  winFrame(-0.6, -7.4, 4);
  const filmed = quake && has("window");
  const broken = quake && !filmed;
  R.panes = [];
  for (let i = 0; i < 4; i++) {
    const zc = -7.4 + 0.85 + i * 1.7;
    if (broken && (i === 1 || i === 2)) continue; // 割れて抜け落ちた
    const p = panel(1.64, 2.0, filmed ? M.glassFilm : M.glass, 5.02, 0.05, zc, -Math.PI / 2);
    p.castShadow = false;
    p.receiveShadow = false;
    R.panes.push(p);
    if (broken || (filmed && i === 2)) {
      const cr = panel(1.64, 2.0, M.glassCrack, 5.0, 0.05, zc, -Math.PI / 2);
      cr.castShadow = false;
      cr.receiveShadow = false;
    }
  }
  if (broken) {
    // 割れ残ったガラスのギザギザ
    for (const zc of [-4.85, -3.15]) {
      for (let k = 0; k < 4; k++) {
        const sh = new THREE.Shape();
        const w = 0.42;
        sh.moveTo(0, 0);
        sh.lineTo(w, 0);
        sh.lineTo(w * (0.2 + Math.random() * 0.6), 0.25 + Math.random() * 0.55);
        sh.closePath();
        const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), M.shard);
        m.position.set(5.02, k % 2 ? 2.05 : 0.05, zc - 0.82 + k * 0.4);
        m.rotation.set(k % 2 ? Math.PI : 0, -Math.PI / 2, 0);
        scene.add(m);
      }
    }
    // 床いっぱいのガラス片
    R.shards = group();
    flat(M.shards, 3.25, -4.1, 3.5, 7.2, 0.006, 0, R.shards).material.map.repeat.set(1, 1);
    for (let k = 0; k < 34; k++) {
      const sh = new THREE.Shape();
      const s = 0.05 + Math.random() * 0.12;
      sh.moveTo(0, 0);
      sh.lineTo(s, Math.random() * s * 0.4);
      sh.lineTo(Math.random() * s, s);
      sh.closePath();
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), M.shard);
      m.rotation.set(-Math.PI / 2, 0, Math.random() * 6);
      m.position.set(1.7 + Math.random() * 3.1, 0.008 + Math.random() * 0.01, -7.5 + Math.random() * 7);
      R.shards.add(m);
    }
  }
  R.film = group();
  for (const zc of [-6.55, -2.25]) panel(0.34, 0.1, M.filmSticker, 4.99, 1.45, zc, -Math.PI / 2, R.film);
  R.film.visible = filmed;
  // 窓辺のプランター（外）
  for (let i = 0; i < 3; i++) {
    const z = -1.4 - i * 2.4;
    BB(M.woodMid, 5.5, 5.9, 0, 0.32, z - 0.5, z + 0.5);
    for (let k = 0; k < 4; k++) {
      const fl2 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), toyCols[(i + k) % 8]);
      fl2.position.set(5.7, 0.4, z - 0.35 + k * 0.23);
      scene.add(fl2);
    }
  }

  /* ---- キャスター付きワゴン（危険5） ---- */
  R.wagon = group(WAGON.park[0], 0, WAGON.park[1]);
  const wg = R.wagon;
  for (const [x, z] of [[-0.33, -0.23], [0.33, -0.23], [-0.33, 0.23], [0.33, 0.23]]) {
    BB(M.steel, x - 0.015, x + 0.015, 0.1, 0.86, z - 0.015, z + 0.015, wg);
    const wh = cyl(0.04, 0.04, 0.03, M.rubber, x, 0.0, z, wg, 12);
    wh.rotation.x = Math.PI / 2;
    wh.position.y = 0.04;
  }
  for (const y of [0.16, 0.48, 0.82]) BB(M.white, -0.35, 0.35, y, y + 0.03, -0.25, 0.25, wg);
  B(0.24, 0.1, 0.18, M.blue, -0.18, 0.85, 0, wg);
  B(0.2, 0.08, 0.16, M.yellow, 0.16, 0.85, 0.02, wg);
  for (let i = 0; i < 4; i++) cyl(0.035, 0.035, 0.08, toyCols[i], -0.2 + i * 0.13, 0.51, -0.08, wg, 10, { cast: false }); // 絵の具
  BB(M.cardboard[2], -0.3, 0.3, 0.19, 0.4, -0.2, 0.2, wg);
  // ストッパー（是正後：赤いロック）
  R.stoppers = group(0, 0, 0, wg);
  for (const [x, z] of [[-0.33, -0.23], [0.33, -0.23], [-0.33, 0.23], [0.33, 0.23]]) B(0.06, 0.03, 0.05, M.redStop, x, 0.07, z + (z > 0 ? 0.035 : -0.035), R.stoppers, { cast: false });
  R.stoppers.visible = filmed;

  /* ---- 午睡コーナー（布団・衝立・ブラインド）：障害6 ---- */
  const napDone = quake && has("nap");
  R.futons = group();
  const futon = (x, z, mat, rot = 0, parent = R.futons) => {
    const f = group(x, 0, z, parent);
    f.rotation.y = rot;
    BB(mat, -0.32, 0.32, 0, 0.07, -0.55, 0.55, f);
    BB(M.pillow, -0.2, 0.2, 0.07, 0.11, -0.52, -0.32, f);
    BB(mat, -0.33, 0.33, 0.07, 0.1, -0.2, 0.55, f, { cast: false }); // 掛け布団
    return f;
  };
  futon(-4.2, -8.5, M.futonA);
  futon(-3.4, -8.5, M.futonB);
  futon(-2.6, -8.5, M.futonC);
  // 衝立のかげからはみ出した布団
  R.futonOut = futon(-1.05, -7.95, M.futonA, Math.PI / 2 + 0.15);
  R.futons.visible = !napDone;
  // たたんで壁ぎわへ（是正後）
  R.futonStack = group();
  for (let i = 0; i < 3; i++) BB([M.futonA, M.futonB, M.futonC][i], -4.95, -4.3, i * 0.13, i * 0.13 + 0.12, -9.8, -8.8, R.futonStack);
  R.futonStack.visible = napDone;
  // 衝立（子どもの目線では向こうが見えない高さ）
  R.partition = group(-1.72, 0, -7.1);
  R.partitionBody = group(0, 0, 0, R.partition);
  occ(BB(M.woodLight, -0.07, 0.07, 0, 1.2, -0.92, 0.92, R.partitionBody));
  BB(M.partition, -0.075, 0.075, 0.08, 1.14, -0.86, 0.86, R.partitionBody, { cast: false });
  if (napDone) R.partitionBody.scale.y = 0.5; // 見通しのよい低い仕切りに
  for (const z of [-0.88, 0.88]) BB(M.woodLight, -0.2, 0.2, 0, 0.04, z - 0.04, z + 0.04, R.partition);
  // 室内窓のブラインドとヒモ
  BB(M.alu, -4.6, -1.2, 0.88, 0.9, -10.08, -9.98);
  for (const x of [-3.5, -2.3]) BB(M.alu, x - 0.02, x + 0.02, 0.9, 2.0, -10.06, -10.0, scene, { cast: false });
  panel(3.4, 0.98, M.glass, -2.9, 0.92, -10.08, 0).castShadow = false;
  const blind = panel(3.5, 1.02, M.blind, -2.9, 0.98, -9.93, 0);
  blind.castShadow = false;
  BB(M.white, -4.65, -1.15, 1.98, 2.08, -9.98, -9.88);
  const cordSet = (len, clip) => {
    const g = group(-0.85, 0, -9.88);
    cyl(0.004, 0.004, len, M.cord, 0, 2.0 - len, 0, g, 5, { cast: false });
    cyl(0.004, 0.004, len, M.cord, 0.03, 2.0 - len, 0, g, 5, { cast: false });
    cyl(0.018, 0.012, 0.07, M.white, 0.015, 2.0 - len - 0.07, 0, g, 8, { cast: false });
    if (clip) BB(M.metal, -0.03, 0.06, 1.7, 1.78, -0.02, 0.03, g, { cast: false }); // 高所クリップ
    return g;
  };
  R.cordLong = cordSet(1.22, false);
  R.cordShort = cordSet(0.22, true);
  R.cordLong.visible = !napDone;
  R.cordShort.visible = napDone;
  // いす（防災ずきん）
  kidChair(-4.2, -6.7, Math.PI / 2);

  /* ---- ピアノ ---- */
  const piano = group(3.8, 0, -9.55);
  BB(M.woodDark, -0.85, 0.85, 0, 1.25, -0.32, 0.32, piano);
  BB(M.woodDark, -0.85, 0.85, 0.7, 0.76, 0.32, 0.55, piano);
  BB(M.white, -0.78, 0.78, 0.76, 0.78, 0.33, 0.52, piano, { cast: false });
  for (let i = 0; i < 18; i++) BB(M.darkMetal, -0.72 + i * 0.085, -0.69 + i * 0.085, 0.78, 0.8, 0.4, 0.52, piano, { cast: false });
  BB(M.woodDark, -0.4, 0.4, 0, 0.45, 0.85, 1.15, piano); // いす

  /* ---- 廊下：収納ロッカー（上に重いケース）・かばん棚・掲示 ---- */
  const cl = group(5.1, 0, -12.65);
  occ(BB(M.steel, -1.5, 1.5, 0.5, 1.85, -0.25, 0.25, cl));
  // 下段（オープン棚）：是正後は重いケースをここへ
  BB(M.darkMetal, -1.5, 1.5, 0, 0.03, -0.25, 0.22, cl);
  BB(M.darkMetal, -1.5, 1.5, 0.47, 0.5, -0.25, 0.22, cl);
  BB(M.darkMetal, -1.5, 1.5, 0.03, 0.47, -0.25, -0.22, cl, { cast: false });
  for (const x of [-1.5, 0, 1.5]) BB(M.darkMetal, x - 0.02, x + 0.02, 0.03, 0.47, -0.25, 0.22, cl);
  for (let i = 0; i < 4; i++) {
    const x = -1.12 + i * 0.75;
    BB(M.offwhite, x - 0.36, x + 0.36, 0.53, 1.82, 0.25, 0.26, cl, { cast: false });
    B(0.12, 0.03, 0.02, M.darkMetal, x + 0.25, 1.15, 0.27, cl, { cast: false });
  }
  const highDoneC = quake && has("high");
  R.cases = [];
  const caseAt = (x, y, z, mat, parent) => {
    const g = group(x, y, z, parent);
    BB(mat, -0.3, 0.3, 0, 0.32, -0.21, 0.21, g);
    BB(M.white, -0.31, 0.31, 0.3, 0.34, -0.22, 0.22, g, { cast: false });
    B(0.5, 0.2, 0.3, M.cardboard[1], 0, 0.02, 0, g, { cast: false }); // 中身（教材）
    return g;
  };
  if (!highDoneC) {
    for (const [x, mat] of [[-1.05, M.plasticBlue], [-0.35, M.plasticClear], [0.35, M.plasticBlue], [1.05, M.plasticClear]]) R.cases.push(caseAt(x, 1.85, 0, mat, cl));
  } else {
    for (const [x, mat] of [[-1.05, M.plasticBlue], [-0.35, M.plasticClear], [0.35, M.plasticBlue], [1.05, M.plasticClear]]) R.cases.push(caseAt(x, 0.04, 0.0, mat, cl));
  }
  R.casePivotX = 5.1;
  R.fallCase = caseAt(5.1, 2.2, -11.4, M.plasticBlue, scene);
  R.fallCase.visible = false;
  // かばん棚・フック
  const bag = group(-2.25, 0, -12.7);
  BB(M.woodLight, -0.65, 0.65, 0, 0.8, -0.2, 0.2, bag);
  for (let i = 0; i < 4; i++) B(0.26, 0.3, 0.12, toyCols[i], -0.48 + i * 0.32, 0.82, 0, bag);
  for (let i = 0; i < 8; i++) {
    const x = -0.2 + i * 0.4;
    cyl(0.012, 0.012, 0.06, M.metal, x, 1.2, -12.86, scene, 6, { cast: false }).rotation.x = Math.PI / 2;
    if (i % 2 === 0) B(0.22, 0.28, 0.08, toyCols[(i + 3) % 8], x, 0.9, -12.83);
  }
  panel(0.9, 0.56, M.routeMap, 1.9, 1.15, -12.89, 0);
  // 廊下の天井から下がる誘導灯
  const hang = group(7.4, CORR_H - 0.42, -11.45);
  for (const z of [-0.16, 0.16]) cyl(0.006, 0.006, 0.16, M.darkMetal, 0, 0.24, z, hang, 6, { cast: false });
  const hs = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.52), [M.exitSign, M.exitSign, M.white, M.white, M.white, M.white]);
  hs.position.y = 0.12;
  hs.rotation.y = 0;
  hang.add(hs);
  hang.rotation.y = Math.PI / 2;

  /* ---- 消火器・非常口・非常口前の荷物（危険2） ---- */
  const ext = group(11.65, 0, -10.28);
  BB(M.red, -0.13, 0.13, 0, 0.06, -0.1, 0.1, ext); // 台
  cyl(0.085, 0.085, 0.5, M.red, 0, 0.06, 0, ext, 16);
  cyl(0.05, 0.07, 0.06, M.darkMetal, 0, 0.56, 0, ext, 12);
  BB(M.darkMetal, -0.02, 0.1, 0.6, 0.63, -0.01, 0.01, ext, { cast: false });
  const hose = cyl(0.012, 0.012, 0.42, M.rubber, 0.09, 0.2, 0.02, ext, 6, { cast: false });
  hose.rotation.z = 0.08;
  panel(0.4, 0.125, M.extSign, 11.65, 1.25, -10.14, Math.PI);
  // 非常口の扉（両開き・外開き）と非常口サイン
  R.exitDoors = [];
  for (const [zh, s] of [[-12.3, 1], [-10.7, -1]]) {
    const pv = group(13.62, 0, zh);
    const leaf = group(0, 0, s * 0.4, pv);
    BB(M.steel, -0.03, 0.03, 0.02, 2.08, -0.4, 0.4, leaf);
    BB(M.glass, -0.035, 0.035, 1.25, 1.85, -0.25, 0.25, leaf, { cast: false });
    BB(M.metal, -0.09, -0.06, 0.95, 1.0, -0.3, 0.3, leaf, { cast: false }); // プッシュバー
    R.exitDoors.push({ pv, s });
  }
  panel(0.62, 0.26, M.exitSign, 13.58, 2.14, -11.5, -Math.PI / 2);
  BB(M.alu, 13.55, 13.6, 2.1, 2.14, -12.3, -10.7, scene, { cast: false });
  // 非常口の前の荷物：段ボールとお散歩カー
  R.exitBoxes = group();
  const box = (x, y, z, w, h, d, idx, rotY = 0, parent = R.exitBoxes) => {
    const b = B(w, h, d, M.cardboard[idx % 3], 0, 0, 0, parent);
    b.position.set(x, y + h / 2, z);
    b.rotation.y = rotY;
    return b;
  };
  R.stroller = makeStroller(c);
  R.exitBoxes.add(R.stroller);
  const exitDone = quake && has("exit");
  R.exitLayout = exitDone ? "none" : quake ? "collapsed" : "calm";
  R.boxList = [];
  {
    EXIT_BOXES_CALM.forEach((b, i) => {
      const m = box(...b);
      const [fx, fz, fr] = EXIT_BOXES_FALLEN[i];
      m.userData.calm = { p: m.position.clone(), r: 0 };
      // 傾いた箱は、下の角が床に着く高さに置く（床にめり込ませない）
      const tilt = i % 2 ? 0.3 : -0.25;
      const fy = (b[3] / 2) * Math.abs(Math.sin(tilt)) + (b[4] / 2) * Math.cos(tilt);
      m.userData.collapsed = { p: new THREE.Vector3(fx, fy, fz), r: fr, tilt };
      R.boxList.push(m);
    });
    R.stroller.position.set(11.6, 0, -10.75);
    R.stroller.userData.calm = { p: R.stroller.position.clone(), r: 0 };
    // 傾いたお散歩カーは、低いほうの車輪が床に着く高さに置く（上げないと片側の車輪が床に沈む）
    R.stroller.userData.collapsed = { p: new THREE.Vector3(EXIT_STROLLER_FALLEN[0], 0.18, EXIT_STROLLER_FALLEN[1]), r: EXIT_STROLLER_FALLEN[2], tilt: 0 };
    if (quake) {
      for (const m of [...R.boxList, R.stroller]) {
        const k = m.userData.collapsed;
        m.position.copy(k.p);
        m.rotation.set(0, k.r, k.tilt);
      }
      R.stroller.rotation.set(0, EXIT_STROLLER_FALLEN[2], -0.35);
    }
    // 「どかす」をしたあとの置き場所（壁ぎわ）
    const side = [[11.95, -12.62], [12.6, -12.62], [13.2, -12.6], [12.3, -12.6], [12.0, -12.62], [12.9, -12.6]];
    R.boxList.forEach((m, i) => { m.userData.side = { p: new THREE.Vector3(side[i][0], i >= 3 ? 0.45 + (i - 3) * 0.02 : 0, side[i][1]).add(new THREE.Vector3(0, m.geometry.parameters.height / 2, 0)), r: 0 }; });
    R.stroller.userData.side = { p: new THREE.Vector3(12.55, 0, -10.55), r: 0 };
  }
  R.exitBoxes.visible = !exitDone;
  R.keepClear = flat(M.keepClear, 12.4, -11.5, 1.6, 2.4, 0.005, Math.PI / 2);
  R.keepClear.visible = exitDone;
  // 非常口の床の誘導表示（矢印）
  for (const x of [8.5, 11.0]) {
    if (exitDone || !quake) flat(M.route, x, -11.45, 0.5, 0.5, 0.009, -Math.PI / 2).renderOrder = 2;
  }

  /* ---- 園庭（一時避難場所・ゴール） ---- */
  buildGarden(c, { group, flat, toyCols });

  /* ---- 接地影 ---- */
  const contact = (x, z, w, d) => {
    const m = flat(M.contact, x, z, w, d, 0.009);
    m.renderOrder = 1;
  };
  contact(-3.7, 2.8, 1.7, 1.5);
  contact(0, -2.5, 2.3, 0.9);
  contact(-4.75, -1.6, 0.7, 2.2);
  contact(-4.72, -4.1, 0.8, 3.0);
  contact(3.8, -9.5, 2.0, 0.9);
  contact(5.1, -12.65, 3.2, 0.7);
  contact(-3.0, 5.78, 2.0, 0.6);
}

/** お散歩カー（大きな4輪の手押し車：柵と布） */
function makeStroller(c) {
  const { M } = c;
  const { BB, cyl } = c.S;
  const g = new THREE.Group();
  for (const [x, z] of [[-0.5, -0.32], [0.5, -0.32], [-0.5, 0.32], [0.5, 0.32]]) {
    const w = cyl(0.08, 0.08, 0.05, M.rubber, x, 0, z, g, 14);
    w.rotation.x = Math.PI / 2;
    w.position.y = 0.08;
  }
  BB(M.red, -0.6, 0.6, 0.14, 0.2, -0.36, 0.36, g);
  for (const [x1, x2, z1, z2] of [[-0.6, 0.6, -0.38, -0.34], [-0.6, 0.6, 0.34, 0.38], [-0.62, -0.58, -0.38, 0.38], [0.58, 0.62, -0.38, 0.38]]) BB(M.red, x1, x2, 0.7, 0.74, z1, z2, g);
  for (const [x, z] of [[-0.6, -0.36], [0.6, -0.36], [-0.6, 0.36], [0.6, 0.36], [0, -0.36], [0, 0.36]]) BB(M.red, x - 0.015, x + 0.015, 0.2, 0.72, z - 0.015, z + 0.015, g);
  BB(M.navy, -0.58, 0.58, 0.2, 0.5, -0.35, -0.34, g, { cast: false });
  BB(M.navy, -0.58, 0.58, 0.2, 0.5, 0.34, 0.35, g, { cast: false });
  BB(M.darkMetal, 0.6, 0.66, 0.74, 1.0, -0.36, 0.36, g); // 押し手
  return g;
}

/** 園庭：土の広場・砂場・すべり台・鉄棒・木・フェンス・となりの家・園庭の看板 */
function buildGarden(c, { group, flat, toyCols }) {
  const { scene, M } = c;
  const { B, BB, cyl, floorPlane } = c.S;
  // 建物ぎわの通路（コンクリート）
  floorPlane(5 + T, 6.4, -10, 6.5, -0.005, M.offwhite, 2);
  floorPlane(13.6 + T, 15.2, -13.6, -9.4, -0.004, M.offwhite, 2);
  // 植え込み・芝生
  floorPlane(16, 24, 4, 10, -0.01, M.grass, 2.5);
  // 砂場
  const sb = group(9.4, 0, 2.6);
  for (const [x1, x2, z1, z2] of [[-1.6, 1.6, -1.25, -1.1], [-1.6, 1.6, 1.1, 1.25], [-1.6, -1.45, -1.1, 1.1], [1.45, 1.6, -1.1, 1.1]]) BB(M.woodMid, x1, x2, 0, 0.22, z1, z2, sb);
  floorPlane(7.95, 10.85, 1.5, 3.7, 0.12, M.sand, 1.5);
  B(0.2, 0.12, 0.16, M.red, 8.8, 0.12, 2.2); // バケツ
  B(0.28, 0.05, 0.1, M.yellow, 9.9, 0.12, 3.0); // スコップ
  // すべり台
  const sl = group(10.8, 0, -3.6);
  BB(M.blue, -0.4, 0.4, 0, 1.5, -0.4, 0.4, sl);
  BB(M.yellow, -0.42, 0.42, 1.5, 1.56, -0.42, 0.42, sl);
  const slope = B(0.55, 0.05, 2.6, M.red, 0, 0, 1.4, sl);
  slope.rotation.x = -0.55;
  slope.position.y = 0.78;
  for (let i = 0; i < 5; i++) BB(M.alu, -0.36, 0.36, 0.25 + i * 0.27, 0.28 + i * 0.27, -0.6, -0.56, sl, { cast: false });
  // 鉄棒
  const bar = group(9.0, 0, -7.6);
  for (const x of [-1.1, 0, 1.1]) cyl(0.035, 0.035, 1.1, M.green, x, 0, 0, bar, 10);
  for (const [x1, x2, y] of [[-1.1, 0, 0.9], [0, 1.1, 1.05]]) {
    const r = cyl(0.016, 0.016, x2 - x1, M.alu, (x1 + x2) / 2, y, 0, bar, 8);
    r.rotation.z = Math.PI / 2;
    r.position.y = y;
  }
  // 木
  const tree = (x, z, s = 1, mat = M.foliage) => {
    const g = group(x, 0, z);
    cyl(0.12 * s, 0.18 * s, 2.4 * s, M.trunk, 0, 0, 0, g, 8);
    for (const [ox, oy, oz, r] of [[0, 3.0, 0, 1.3], [0.7, 2.6, 0.3, 0.9], [-0.6, 2.7, -0.4, 0.95], [0.1, 3.6, -0.2, 0.8]]) {
      const f = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), mat);
      f.position.set(ox * s, oy * s, oz * s);
      f.castShadow = true;
      f.receiveShadow = true;
      g.add(f);
    }
  };
  tree(14.5, 6, 1.1);
  tree(19.5, -3.5, 1.2, M.foliage2);
  tree(22, -16, 1.15);
  tree(17.5, -21, 1.0, M.foliage2);
  tree(23.5, 2.5, 1.0);
  // 三輪車
  const tri = group(15.6, 0, -6.8);
  tri.rotation.y = 0.7;
  for (const [z, r] of [[-0.25, 0.12], [0.2, 0.09]]) {
    const w = cyl(r, r, 0.04, M.rubber, 0, 0, z, tri, 14);
    w.rotation.z = Math.PI / 2;
    w.position.y = r;
  }
  BB(M.red, -0.03, 0.03, 0.15, 0.35, -0.25, 0.2, tri);
  BB(M.blue, -0.08, 0.08, 0.35, 0.38, 0.0, 0.18, tri);
  // フェンスとその向こうの家
  const fence = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.max(2, Math.round(len / 2));
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n;
      const z = z1 + ((z2 - z1) * i) / n;
      cyl(0.03, 0.03, 1.5, M.fence, x, 0, z, scene, 8);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.3), new THREE.MeshStandardMaterial({ color: 0x5f7f6a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set((x1 + x2) / 2, 0.75, (z1 + z2) / 2);
    m.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    scene.add(m);
    for (const y of [0.1, 1.45]) {
      const r = cyl(0.02, 0.02, len, M.fence, (x1 + x2) / 2, y, (z1 + z2) / 2, scene, 6, { cast: false });
      r.rotation.set(0, -Math.atan2(z2 - z1, x2 - x1), Math.PI / 2);
    }
  };
  fence(26, 10, 26, -24);
  fence(5.2, 10, 26, 10);
  fence(13.6, -24, 26, -24);
  const house = (x1, x2, z1, z2, h) => {
    BB(M.house, x1, x2, 0, h, z1, z2);
    const w = x2 - x1;
    const d = z2 - z1;
    const r = Math.max(w, d) * 0.72;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, Math.min(w, d) * 0.32, 4, 1), M.houseRoof);
    cone.rotation.y = Math.PI / 4;
    cone.scale.set((w + 0.9) / (r * Math.SQRT2), 1, (d + 0.9) / (r * Math.SQRT2));
    cone.position.set((x1 + x2) / 2, h + Math.min(w, d) * 0.16, (z1 + z2) / 2);
    scene.add(cone);
  };
  house(29, 36, -6, 2, 5.6);
  house(29, 35, -18, -9, 5.8);
  house(8, 15, 13, 19, 5.6);
  house(17, 24, 13, 20, 6.0);
  // 園庭の看板（一時避難場所・EXIT）：非常口を出た正面
  const stand = group(15.6, 0, -11.5);
  for (const z of [-0.7, 0.7]) cyl(0.04, 0.04, 2.3, M.darkMetal, 0, 0, z, stand, 8);
  const ss = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 1.6), [M.darkMetal, M.gardenSign, M.darkMetal, M.darkMetal, M.darkMetal, M.darkMetal]);
  ss.position.set(0, 1.85, 0);
  stand.add(ss);
  stand.rotation.y = Math.PI;
  c.R.goalSign = ss;
  // 集合場所のライン
  flat(new THREE.MeshBasicMaterial({ color: 0xf4f1e8, transparent: true, opacity: 0.8, depthWrite: false }), 18.5, -11.5, 4, 0.08, 0.004);
  void toyCols;
}

/* ---------------------------------------------------------
 * ライト（quake＝保育中の地震（停電・火災）／calm＝地震の前の明るい保育室）
 *  ライトの数は常に同じ（シェーダーの再コンパイルを防ぐ）
 * --------------------------------------------------------- */
export function buildLights(scene, L, mode, LOW) {
  const quake = mode === "quake";
  L.hemi = new THREE.HemisphereLight(0xe9f0fa, 0x8a7a66, quake ? 0.55 : 0.7);
  scene.add(L.hemi);
  // 園庭側（東）からの日ざし：掃き出し窓から床に差し込む
  L.sun = new THREE.DirectionalLight(0xfff3e0, 2.6);
  L.sun.target.position.set(3, 0, -4);
  L.sun.position.set(19, 10, 1);
  L.sun.castShadow = true;
  L.sun.shadow.mapSize.set(1024, 1024);
  Object.assign(L.sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 45 });
  L.sun.shadow.bias = -0.0006;
  L.sun.shadow.normalBias = 0.04;
  scene.add(L.sun, L.sun.target);
  // 天井照明（保育室・廊下）
  L.ceil = [[0, 2.35, 2.6, 5.5], [0, 2.35, -4.2, 5.5], [-1.0, 2.25, -11.45, 2.6], [8.0, 2.25, -11.45, 2.6]].map(([x, y, z, i]) => {
    const p = new THREE.PointLight(0xffe6c4, i, 0, 2);
    p.position.set(x, y, z);
    p.userData.base = i;
    scene.add(p);
    return p;
  });
  // 窓辺の照り返し（やや寒色）
  L.window = new THREE.PointLight(0xdce8ff, 1.6, 0, 2);
  L.window.position.set(4.0, 1.6, -4.0);
  scene.add(L.window);
  // 火災の光（第1部・第3部で是正していないとき）
  L.fire = new THREE.PointLight(0xff8a3a, 0, 9, 1.6);
  L.fire.position.set(3.9, 0.9, 3.2);
  scene.add(L.fire);
  L.base = { hemi: L.hemi.intensity, sun: L.sun.intensity, window: L.window.intensity };
  void LOW;
}

/* ---------------------------------------------------------
 * ミニマップの間取り
 * --------------------------------------------------------- */
export const MAP_BOUNDS = { x1: -6, x2: 18, z1: -14.5, z2: 7 };
export function drawMapBase({ ctx, map, mx, mz, rect }) {
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.fillStyle = "rgba(232, 222, 200, 0.28)";
  rect(-5, 5, -10, 6); // 保育室
  rect(-3, 13.6, -12.9, -10.15); // 廊下
  // 戸
  ctx.fillStyle = "rgba(232, 222, 200, 0.5)";
  ctx.fillRect(mx(-0.3), mz(-10.3), 1.6 * map.s, 0.5 * map.s);
  // 掃き出し窓（園庭側）
  ctx.strokeStyle = "rgba(150, 200, 235, 0.95)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mx(5), mz(-7.4));
  ctx.lineTo(mx(5), mz(-0.6));
  ctx.moveTo(mx(5), mz(1.4));
  ctx.lineTo(mx(5), mz(5));
  ctx.stroke();
  // 園庭
  ctx.fillStyle = "rgba(90, 170, 100, 0.4)";
  ctx.strokeStyle = "rgba(160, 235, 170, 0.8)";
  ctx.lineWidth = 1.2;
  rect(14, 18, -14.5, -5.5);
  // 非常口（EXIT）
  ctx.fillStyle = "#35e07a";
  ctx.fillRect(mx(13.6) - 2.5, mz(-12.3), 5, 1.6 * map.s);
  ctx.font = `bold ${Math.max(9, Math.round(map.s * 2.0))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("EXIT", mx(15.9), mz(-13.0));
  if (map.s >= 3.2) {
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = `bold ${Math.max(8, Math.round(map.s * 1.8))}px sans-serif`;
    ctx.fillText("保育室", mx(0), mz(-0.2));
    ctx.fillText("廊下", mx(7.5), mz(-10.9));
    ctx.fillText("園庭", mx(16), mz(-8.6));
  }
}
