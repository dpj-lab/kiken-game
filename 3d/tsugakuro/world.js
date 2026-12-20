/* =========================================================
 * 通学路編：3D空間（道路・建物・危険物・照明）と当たり判定・対策ポイント
 *
 *  座標（m）：-z が前（北）。スタートは路地の南端。
 *   路地〜塀と生垣の道（通り A）：x -2.6〜2.6、z 3〜-16（両側の緑の路側帯＝グリーンベルト）
 *   見通しの悪い曲がり角（交差点）：x -2.6〜2.6、z -16〜-21
 *   商店街（通り B）：x 2.6〜16、z -21〜-16（両側に歩道ブロック）
 *   さくら公園（一時避難場所）：x 16〜27、z -29〜-9。入口（x 16.6）を通ればゴール
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import * as TT from "./textures.js?v=20261222";
import * as TX from "../textures.js?v=20261222";

export const PR = 0.2; // プレイヤーの当たり判定の半径
export const SPAWN = { x: 0.3, z: 1.6, look: [0.1, 0.95, -6] };
export const GOAL_X = 16.6;
export const SPEED_CHILD = 2.5; // 子ども（走って逃げる）
export const SPEED_ADULT = 2.0;

/* ---------------------------------------------------------
 * 危険・障害の位置（ゲーム側の判定と見た目で共有）
 * --------------------------------------------------------- */
export const Z = {
  wall: { x1: -9, x2: -1.1, z1: -9.6, z2: -3.4 }, // 塀に近い範囲（ここに入るとくずれる）
  branch: { x1: 1.2, x2: 9, z1: -8.7, z2: -5.3 }, // 枝が目の高さに飛び出した範囲
  wire: { x: 1.4, z: -11.6, r: 1.25 }, // 垂れた電線の先（火花）
  corner: { x1: 2.35, x2: 6, z1: -21.5, z2: -15.6 }, // 確認せずに角を曲がると危ない
  vending: { x1: 4.9, x2: 7.1, z1: -18.0, z2: -15.5 }, // 自動販売機の前
  eaves: { x1: 9.4, x2: 11.6, z1: -21.5, z2: -15.5 }, // 看板・瓦の落下エリア（道幅いっぱい）
};
/** 倒れた物（真正面から乗り越えようとすると つまずく。かすめる・横を通るのはセーフ）。[x1, x2, z1, z2, 種類] */
export const TRIP_OBST = [
  [-2.55, -0.35, -2.5, -1.9, "bike"],
  [0.55, 1.45, -2.6, -1.8, "planter"],
  [12.45, 13.05, -17.7, -16.15, "aboard"],
  [12.6, 13.2, -19.3, -18.7, "aboard"],
  [13.3, 13.9, -21, -20.0, "aboard"],
];
/** 足元の段差（真上を通ると転ぶ）。中心が、ふちから STEP_INSET だけ内側に入ったら。[x1, x2, z1, z2, 種類] */
export const STEP_INSET = 0.12;
export const STEP_TRAPS = [
  [-2.55, -1.4, -12.2, -11.2, "drain"],
  [6.8, 7.8, -20.9, -19.3, "step"],
  [14.8, 15.8, -17.3, -16.1, "drain"],
];

/** 歩ける範囲（中心の位置） */
export const AREAS = [
  [-2.6 + PR, 2.6 - PR, -21 + PR, 3.1 - PR], // 通り A ＋ 交差点
  [-2.6 + PR, 17.4, -21 + PR, -16 - PR], // 通り B（商店街）
  [16.4, 25.5, -27.5, -10.5], // 公園
];
/** 動かない障害物（電柱・ポスト・自販機・門柱）[x1, x2, z1, z2] */
export const FURN = [
  [2.2, 2.6, -1.2, -0.8], // 電柱（路地）
  [2.05, 2.6, -11.85, -11.35], // 傾いた電柱の根元
  [-2.6, -2.2, -17.4, -17.0], // 電柱（交差点）
  [-2.6, -2.15, -15.45, -14.95], // 郵便ポスト
  [5.5, 6.5, -16.75, -16.0], // 自動販売機
  [3.85, 4.15, -21, -20.65], // 電柱（商店街）
  [14.35, 14.65, -21, -20.65], // 電柱（商店街）
  [15.85, 16.25, -21, -20.5], // 公園の門柱
  [15.85, 16.25, -16.5, -16], // 公園の門柱
];
/** 地震前（れんしゅう・第2部）に置いてある自転車・プランター・A型看板 */
export const CLUTTER_CALM = [
  [-2.6, -1.75, -2.55, -1.65], // 歩道にはみ出した自転車
  [1.85, 2.5, -2.45, -1.75], // プランター
  [12.55, 13.05, -16.75, -16.15], // A型看板
  [12.6, 13.1, -20.95, -20.45], // のぼり旗の土台
];
/** 第3部「電線の安全ルート」：コーンと立入禁止テープの囲い */
export const WIRE_CONES = [0.35, 2.6, -12.9, -10.4];

/** 第2部の対策ポイント（at：近づく位置、r：反応する距離、marker：3Dマーカー、map：地図の点） */
export const MPOINT = {
  hedge: { at: [[1.0, -7.2]], r: 1.6, marker: [2.3, 1.5, -6.9], map: [2.6, -7] },
  wall: { at: [[-1.0, -5.6]], r: 1.6, marker: [-2.4, 2.55, -5.6], map: [-2.6, -6.4] },
  clutter: { at: [[-0.4, -2.0], [12.4, -18.6]], r: 1.6, marker: [-1.6, 1.3, -2.1], map: [-1.6, -2.1] },
  vending: { at: [[6.0, -17.7]], r: 1.4, marker: [6.0, 2.35, -16.4], map: [6.0, -16.4] },
  wire: { at: [[0.7, -11.6]], r: 1.6, marker: [2.0, 2.4, -11.6], map: [2.2, -11.6] },
  eaves: { at: [[10.5, -18.5]], r: 1.9, marker: [10.5, 2.7, -18.6], map: [10.5, -18.5] },
  corner: { at: [[1.3, -18.0]], r: 1.5, marker: [2.5, 2.3, -16.2], map: [2.6, -16.2] },
};

/* ---------------------------------------------------------
 * マテリアル（全パートで共有。テクスチャはキャッシュ）
 * --------------------------------------------------------- */
const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...o });
export function makeMaterials() {
  const M = {
    ground: std({ color: 0x55524c, roughness: 0.95 }),
    asphalt: std({ ...TT.asphaltMaps(), bumpScale: 0.6, roughness: 0.92 }),
    green: std({ ...TT.greenBeltMaps(), roughness: 0.85 }),
    paver: std({ ...TT.paverMaps(), bumpScale: 0.8, roughness: 0.85 }),
    curb: std({ color: 0xb8b4ab, roughness: 0.9 }),
    line: std({ color: 0xf2efe6, roughness: 0.6, emissive: 0x202020 }),
    block: std({ ...TT.blockWallMaps(0), bumpScale: 0.9, roughness: 0.95 }),
    blockOld: std({ ...TT.blockWallMaps(1), bumpScale: 0.9, roughness: 0.95 }),
    hedge: std({ ...TT.hedgeMaps(false), bumpScale: 2.2, roughness: 0.9 }),
    hedgeTrim: std({ ...TT.hedgeMaps(true), bumpScale: 1.6, roughness: 0.9 }),
    branch: std({ color: 0x5b4330, roughness: 0.9 }),
    leaf: std({ color: 0x3d6b33, roughness: 0.8, side: THREE.DoubleSide }),
    sidingA: std({ ...TT.sidingMaps([226, 219, 204]), bumpScale: 0.6 }),
    sidingB: std({ ...TT.sidingMaps([196, 204, 207]), bumpScale: 0.6 }),
    sidingC: std({ ...TT.sidingMaps([214, 196, 176]), bumpScale: 0.6 }),
    mortar: std({ ...TT.sidingMaps([206, 200, 188], "mortar"), bumpScale: 0.8, roughness: 0.95 }),
    roof: std({ ...TT.roofMaps("#4f5660"), bumpScale: 1.2, roughness: 0.7 }),
    roofRed: std({ ...TT.roofMaps("#7a4a3a"), bumpScale: 1.2, roughness: 0.7 }),
    wood: std({ ...TX.woodMaps(28, 40, 12), bumpScale: 0.6, roughness: 0.7 }),
    woodDark: std({ ...TX.woodMaps(22, 26, 13), bumpScale: 0.6, roughness: 0.6 }),
    concrete: std({ color: 0xa8a49b, roughness: 0.95 }),
    pole: std({ color: 0x9c9a94, roughness: 0.85 }),
    grass: std({ ...TT.grassMaps(), bumpScale: 1.2, roughness: 1 }),
    gravel: std({ color: 0x8a8378, roughness: 1 }),
    drain: std({ ...TT.drainCoverMaps(), bumpScale: 0.8, roughness: 0.95 }),
    metal: std({ color: 0xb6b8b8, roughness: 0.35, metalness: 0.8 }),
    darkMetal: std({ color: 0x3e4144, roughness: 0.4, metalness: 0.7 }),
    paintRed: std({ color: 0xc23b2f, roughness: 0.45 }),
    paintBlue: std({ color: 0x2f5f9e, roughness: 0.45 }),
    paintWhite: std({ color: 0xeeeeea, roughness: 0.45 }),
    rubber: std({ color: 0x222222, roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb8c6, roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.55 }),
    soil: std({ color: 0x4a3626, roughness: 1 }),
    terracotta: std({ color: 0xb8663e, roughness: 0.8 }),
    awningA: std({ color: 0x2f6a5a, roughness: 0.85, side: THREE.DoubleSide }),
    awningB: std({ color: 0xa8402f, roughness: 0.85, side: THREE.DoubleSide }),
    awningC: std({ color: 0x3a4f80, roughness: 0.85, side: THREE.DoubleSide }),
    trunk: std({ color: 0x5a4636, roughness: 0.95 }),
    foliage: std({ color: 0x4f7d3c, roughness: 0.9 }),
    sakura: std({ color: 0xe8b9c6, roughness: 0.9 }),
    orange: std({ color: 0xe8702a, roughness: 0.5 }),
    yellow: std({ color: 0xf2c230, roughness: 0.6, emissive: 0x3a2a00 }),
    lampOn: new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd89a, emissiveIntensity: 1.6 }),
    wire: new THREE.LineBasicMaterial({ color: 0x1c1c1c }),
    wireTube: std({ color: 0x1e1e1e, roughness: 0.5 }),
    crack: new THREE.MeshBasicMaterial({ map: TT.crackMap(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    contact: new THREE.MeshBasicMaterial({ map: TX.contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  const deco = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.7, ...extra });
  M.parkSign = deco(TT.parkSignTexture(), { emissive: 0x0b2a18, emissiveIntensity: 0.6 });
  M.vendingFront = deco(TT.vendingTexture(), { emissive: 0xffffff, emissiveMap: TT.vendingTexture(), emissiveIntensity: 0.35, roughness: 0.3 });
  M.shutter = deco(TT.shopFrontTexture("shutter"), { metalness: 0.4, roughness: 0.5 });
  M.shopGlass = deco(TT.shopFrontTexture("glass"), { roughness: 0.25 });
  M.win = deco(TT.windowTexture(false), { roughness: 0.3 });
  M.winLit = deco(TT.windowTexture(true), { emissive: 0xffc27a, emissiveMap: TT.windowTexture(true), emissiveIntensity: 0.5 });
  M.tape = deco(TT.tapeTexture(), { side: THREE.DoubleSide });
  M.route = new THREE.MeshBasicMaterial({ map: TT.routeArrowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  M.roadText = new THREE.MeshStandardMaterial({ map: TT.roadTextTexture("通学路"), transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  M.stopText = new THREE.MeshStandardMaterial({ map: TT.roadTextTexture("止まれ"), transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  M.cautionWire = deco(TT.cautionTexture("電線に/近づかない"));
  M.parkArrow = deco(TT.shopSignTexture("さくら公園 →", "#1d7a4a", "#fff", "一時避難場所"), { emissive: 0x0b2a18, emissiveIntensity: 0.5 });
  M.signs = [
    ["米・酒 まるや", "#2c4a6e"], ["ベーカリー こむぎ", "#8a5a2b"], ["文具 さくら堂", "#2f6a5a"], ["クリーニング", "#3a5fa8"],
    ["くすり ひまわり", "#c8402e"], ["八百屋 みどり", "#4c7a2e"], ["喫茶 あおい", "#5a3e2b"],
  ].map(([t, bg]) => deco(TT.shopSignTexture(t, bg), { emissive: 0xffffff, emissiveMap: TT.shopSignTexture(t, bg), emissiveIntensity: 0.12 }));
  M.arch = deco(TT.shopSignTexture("さくら通り商店街", "#7a2e3a"), { emissive: 0xffffff, emissiveMap: TT.shopSignTexture("さくら通り商店街", "#7a2e3a"), emissiveIntensity: 0.15, side: THREE.DoubleSide });
  M.aboards = [
    deco(TT.aboardTexture(["本日のおすすめ", "メロンパン", "120円"])),
    deco(TT.aboardTexture(["OPEN", "コーヒー", "テイクアウト"])),
  ];
  M.nobori = [deco(TT.noboriTexture("大売出し", "#c8402e"), { side: THREE.DoubleSide }), deco(TT.noboriTexture("営業中", "#2f5f9e"), { side: THREE.DoubleSide })];
  return M;
}

/** 映り込みが見える素材だけに環境マップを適用（CLAUDE.md 6章） */
export function envMaterials(M) {
  return [[M.glass, 1.2], [M.metal, 1.0], [M.darkMetal, 0.8], [M.vendingFront, 0.6], [M.shopGlass, 0.8], [M.paintRed, 0.5], [M.paintBlue, 0.5], [M.paintWhite, 0.5], [M.win, 0.6], [M.asphalt, 0.25]];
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

  /* ---- 地面・道路 ---- */
  floorPlane(-40, 50, -50, 30, -0.02, M.ground, 4);
  floorPlane(-1.9, 1.9, -16, 3.2, 0.001, M.asphalt, 4); // 通り A
  floorPlane(-2.6, 16, -19.9, -16, 0.0012, M.asphalt, 4); // 交差点＋商店街の車道
  floorPlane(-2.6, 2.6, -21, -19.9, 0.001, M.asphalt, 4); // T字路の奥
  floorPlane(-2.6, -1.9, -16, 3.2, 0.002, M.green, 1.5); // グリーンベルト（左）
  floorPlane(1.9, 2.6, -16, 3.2, 0.002, M.green, 1.5); // グリーンベルト（右）
  floorPlane(2.6, 16, -21, -19.9, 0.002, M.paver, 1); // 北側の歩道
  floorPlane(2.6, 16, -17.1, -16, 0.002, M.paver, 1); // 南側の歩道
  // 白線（路側帯の線・停止線）
  for (const x of [-1.9, 1.9]) BB(M.line, x - 0.075, x + 0.075, 0, 0.004, -16, 3.2, scene, { cast: false });
  BB(M.line, -1.9, 1.9, 0, 0.004, -15.9, -15.6, scene, { cast: false });
  BB(M.line, 2.6, 16, 0, 0.004, -19.95, -19.85, scene, { cast: false });
  BB(M.line, 2.6, 16, 0, 0.004, -17.15, -17.05, scene, { cast: false });
  // 縁石（歩道の端）
  BB(M.curb, 2.6, 16, 0, 0.05, -19.95, -19.82, scene, { cast: false });
  BB(M.curb, 2.6, 16, 0, 0.05, -17.18, -17.05, scene, { cast: false });
  // 路面標示「通学路」「止まれ」
  const roadText = (mat, x, z, w, d) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.set(-Math.PI / 2, 0, 0);
    m.position.set(x, 0.008, z);
    scene.add(m);
  };
  roadText(M.roadText, 0, -0.6, 0.9, 3.4);
  roadText(M.stopText, 0, -14.4, 0.9, 2.6);
  // 側溝のフタ（グリーンベルトの外側）
  floorPlane(-2.6, -2.3, -16, 3.2, 0.003, M.drain, 0.5);
  floorPlane(2.3, 2.6, -16, 3.2, 0.003, M.drain, 0.5);

  /* ---- 建物ヘルパー ---- */
  const winPanel = (x, y, z, rotY, w = 1.4, h = 1.0, lit = false) => panel(w, h, lit ? M.winLit : M.win, x, y, z, rotY);
  /** 家：本体＋寄棟の瓦屋根＋正面の窓。face: 道路に向いた面 "+x" | "-x" | "+z" | "-z" */
  function house(x1, x2, z1, z2, h, wallMat, face, { roof = M.roof, lit = [false, true], door = true } = {}) {
    const body = occ(BB(wallMat, x1, x2, 0, h, z1, z2));
    const w = x2 - x1;
    const d = z2 - z1;
    const r = Math.max(w, d) * 0.72;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, Math.min(w, d) * 0.32, 4, 1), roof);
    cone.rotation.y = Math.PI / 4;
    cone.scale.set((w + 0.9) / (r * Math.SQRT2), 1, (d + 0.9) / (r * Math.SQRT2));
    cone.position.set((x1 + x2) / 2, h + Math.min(w, d) * 0.16, (z1 + z2) / 2);
    cone.castShadow = true;
    cone.receiveShadow = true;
    scene.add(cone);
    // 正面の窓（1階・2階）とひさし
    const n = Math.max(1, Math.floor(((face === "+x" || face === "-x") ? d : w) / 3.2));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      for (const [fy, isLit] of [[0.95, lit[0]], [h * 0.55 + 0.4, lit[1] && i % 2 === 0]]) {
        if (face === "+x") winPanel(x2 + 0.01, fy, z1 + d * t, Math.PI / 2, 1.4, 1.0, isLit);
        if (face === "-x") winPanel(x1 - 0.01, fy, z1 + d * t, -Math.PI / 2, 1.4, 1.0, isLit);
        if (face === "+z") winPanel(x1 + w * t, fy, z2 + 0.01, 0, 1.4, 1.0, isLit);
        if (face === "-z") winPanel(x1 + w * t, fy, z1 - 0.01, Math.PI, 1.4, 1.0, isLit);
      }
    }
    if (door && (face === "+x" || face === "-x")) {
      const dx = face === "+x" ? x2 + 0.02 : x1 - 0.04;
      BB(M.woodDark, dx, dx + 0.02, 0, 2.0, z1 + d * 0.5 - 0.45, z1 + d * 0.5 + 0.45, scene, { cast: false });
    }
    return body;
  }
  /** ブロック塀（高さ h、x 方向の厚み）。z1..z2 に沿う */
  function blockWallZ(x, z1, z2, h, mat = M.block, parent = scene) {
    const m = BB(mat, x - 0.075, x + 0.075, 0, h, z1, z2, parent, { uvScale: 0.8 });
    BB(M.concrete, x - 0.09, x + 0.09, h, h + 0.05, z1, z2, parent, { cast: false }); // 笠木
    return m;
  }
  function blockWallX(z, x1, x2, h, mat = M.block) {
    const m = BB(mat, x1, x2, 0, h, z - 0.075, z + 0.075, scene, { uvScale: 0.8 });
    BB(M.concrete, x1, x2, h, h + 0.05, z - 0.09, z + 0.09, scene, { cast: false });
    return m;
  }
  /** 店：1階は店先（ガラス戸／シャッター）と日よけ・看板、2階は住居。face は "+z"（北側の列）か "-z"（南側の列） */
  function shop(x1, x2, z1, z2, signMat, awningMat, front, face) {
    const h = 6.2;
    const w = x2 - x1;
    const fz = face === "+z" ? z2 : z1;
    const s = face === "+z" ? 1 : -1;
    occ(BB(M.mortar, x1, x2, 0, h, z1, z2));
    BB(M.concrete, x1, x2, h, h + 0.35, z1, z2, scene, { cast: true }); // パラペット
    const fr = panel(w - 0.5, 2.5, front === "shutter" ? M.shutter : M.shopGlass, (x1 + x2) / 2, 0, fz + s * 0.02, face === "+z" ? 0 : Math.PI);
    fr.receiveShadow = true;
    // 看板
    const sg = panel(w - 0.3, 0.75, signMat, (x1 + x2) / 2, 2.85, fz + s * 0.05, face === "+z" ? 0 : Math.PI);
    sg.castShadow = false;
    // 日よけ（オーニング）
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, 1.1), awningMat);
    aw.position.set((x1 + x2) / 2, 2.55, fz + s * 0.45);
    aw.rotation.x = s * (-Math.PI / 2 + 0.45);
    aw.castShadow = true;
    scene.add(aw);
    // 2階の窓
    winPanel(x1 + w * 0.3, 4.0, fz + s * 0.02, face === "+z" ? 0 : Math.PI, 1.2, 1.0, (x1 * 7) % 3 < 1.4);
    winPanel(x1 + w * 0.72, 4.0, fz + s * 0.02, face === "+z" ? 0 : Math.PI, 1.2, 1.0, false);
  }

  /* ---- 通り A：西側（左） ---- */
  // スタート：家と低いブロック塀（門あり）
  house(-11, -4.4, -3.2, 3.4, 5.6, M.sidingA, "+x");
  floorPlane(-4.4, -2.85, -3.2, 3.4, 0.0, M.gravel, 1);
  R.lowWall = new THREE.Group();
  scene.add(R.lowWall);
  blockWallZ(-2.78, 0.9, 3.2, 1.0, M.block, R.lowWall);
  blockWallZ(-2.78, -3.2, -0.6, 1.0, M.block, R.lowWall);
  for (const z of [0.85, -0.55]) BB(M.concrete, -2.95, -2.62, 0, 1.25, z - 0.17, z + 0.17); // 門柱
  // 地震でくずれる塀の一部（スタート直後の演出用）
  R.fallBlocks = [];
  if (quake) {
    for (let i = 0; i < 6; i++) {
      const b = B(0.15, 0.19, 0.39, M.block, -2.78, 1.0 + (i % 2) * 0.19, 2.95 - Math.floor(i / 2) * 0.4, scene);
      R.fallBlocks.push(b);
    }
  }
  // ひび割れた高いブロック塀（危険 2）＝第2部で対策するとフェンスに
  R.wallPivot = new THREE.Group();
  R.wallPivot.position.set(-2.78, 0, 0);
  scene.add(R.wallPivot);
  R.wallTall = new THREE.Group();
  R.wallPivot.add(R.wallTall);
  blockWallZ(0, -9.6, -3.4, 2.2, M.blockOld, R.wallTall);
  for (const z of [-3.6, -6.5, -9.4]) BB(M.blockOld, 0.075, 0.38, 0, 2.0, z - 0.1, z + 0.1, R.wallTall); // 控え壁
  R.crack = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.0), M.crack);
  R.crack.rotation.y = Math.PI / 2;
  R.crack.position.set(0.082, 1.1, -6.6);
  R.wallTall.add(R.crack);
  R.wallTall.traverse((o) => { if (o.isMesh && o !== R.crack) occ(o); });
  house(-11, -4.2, -10, -3.6, 5.8, M.sidingB, "+x", { lit: [false, false] });
  // 家 W3（板塀）・郵便ポスト
  house(-11, -4.6, -15.8, -10.2, 5.6, M.sidingC, "+x");
  BB(M.wood, -2.86, -2.72, 0, 1.4, -15.8, -10.2, scene, { uvScale: 1 });
  floorPlane(-4.6, -2.86, -15.8, -10.2, 0, M.gravel, 1);
  const post = new THREE.Group();
  post.position.set(-2.38, 0, -15.2);
  scene.add(post);
  cyl(0.06, 0.06, 0.55, M.darkMetal, 0, 0, 0, post, 10);
  B(0.4, 0.72, 0.38, M.paintRed, 0, 0.55, 0, post);
  B(0.42, 0.04, 0.4, M.paintRed, 0, 1.27, 0, post);
  B(0.24, 0.03, 0.02, M.rubber, 0, 1.05, -0.2, post, { cast: false });
  // 角の家 W4
  house(-11, -2.9, -21.2, -16.2, 6.0, M.sidingA, "+x", { roof: M.roofRed });

  /* ---- 通り A：東側（右） ---- */
  house(4.0, 11, -3.4, 3.4, 5.6, M.sidingC, "-x");
  BB(M.metal, 2.72, 2.78, 0, 1.0, -3.4, 3.2, scene, { cast: false }); // アルミフェンスの支柱帯
  for (let z = 3.0; z > -3.4; z -= 0.14) BB(M.darkMetal, 2.73, 2.77, 0.05, 0.95, z - 0.015, z + 0.015, scene, { cast: false });
  floorPlane(2.8, 4.0, -3.4, 3.4, 0, M.gravel, 1);
  // 生垣（危険 1）：高さ1.25m・枝は 0.9〜1.1m に飛び出す
  R.hedge = occ(BB(M.hedge, 2.62, 3.35, 0, 1.25, -9.8, -4.2, scene, { uvScale: 1 }));
  R.branches = new THREE.Group();
  scene.add(R.branches);
  let sd = 5;
  const rnd = () => ((sd = (sd * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 13; i++) {
    const z = -5.5 - i * 0.24 + (rnd() - 0.5) * 0.15;
    const y = 0.9 + rnd() * 0.22;
    const len = 0.85 + rnd() * 0.55;
    const br = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.02, len, 5), M.branch);
    stick.rotation.z = Math.PI / 2;
    stick.position.x = -len / 2;
    stick.castShadow = true;
    br.add(stick);
    for (let k = 0; k < 3; k++) {
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.009, 0.28, 4), M.branch);
      tw.position.set(-len * (0.45 + k * 0.2), 0.05, (rnd() - 0.5) * 0.1);
      tw.rotation.set(rnd() - 0.5, 0, 0.9 + rnd() * 0.5);
      br.add(tw);
      const lf = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.035), M.leaf);
      lf.position.set(-len * (0.3 + k * 0.25), 0.02, 0.03);
      lf.rotation.set(rnd() * 2, rnd() * 2, 0);
      br.add(lf);
    }
    br.position.set(2.66, y, z);
    br.rotation.set((rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.25);
    R.branches.add(br);
  }
  house(4.0, 11, -10, -4.2, 5.8, M.sidingA, "-x", { lit: [true, false] });
  // 角の建物（米・酒の店）：通り A 側は高いブロック塀で見通しが悪い
  occ(BB(M.mortar, 3.2, 8.6, 0, 6.2, -16, -10.2));
  BB(M.concrete, 3.2, 8.6, 6.2, 6.5, -16, -10.2);
  R.cornerWall = occ(blockWallZ(2.78, -15.9, -10.2, 2.0));
  BB(M.hedge, 2.9, 3.2, 1.9, 2.6, -15.9, -10.2, scene, { cast: false }); // 塀の上の植え込み
  winPanel(3.19, 3.6, -13, -Math.PI / 2, 1.4, 1.0, true);
  shop(2.6, 8.6, -16, -15.2, M.signs[0], M.awningA, "glass", "-z");
  // カーブミラー
  const mir = new THREE.Group();
  mir.position.set(2.45, 0, -15.7);
  scene.add(mir);
  cyl(0.04, 0.04, 2.6, M.orange, 0, 0, 0, mir, 10);
  const mface = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), M.metal);
  mface.position.set(-0.12, 2.75, -0.1);
  mface.rotation.y = -Math.PI * 0.75;
  mir.add(mface);
  const mring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 8, 24), M.orange);
  mring.position.copy(mface.position);
  mring.rotation.copy(mface.rotation);
  mir.add(mring);

  /* ---- 電柱と電線 ---- */
  R.poleTops = [];
  function pole(x, z, parent = scene, lamp = false) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    parent.add(g);
    cyl(0.11, 0.15, 8.2, M.pole, 0, 0, 0, g, 12);
    B(1.3, 0.1, 0.1, M.darkMetal, 0, 7.4, 0, g);
    B(0.9, 0.08, 0.08, M.darkMetal, 0, 6.8, 0, g);
    for (const sx of [-0.55, 0, 0.55]) cyl(0.03, 0.03, 0.1, M.paintWhite, sx, 7.5, 0, g, 8, { cast: false });
    // 足場ボルト・番号札
    B(0.12, 0.28, 0.02, M.paintWhite, 0, 2.0, 0.14, g, { cast: false });
    if (lamp) {
      const arm = B(0.6, 0.05, 0.05, M.darkMetal, -0.3, 5.0, 0, g);
      arm.castShadow = false;
      const head = B(0.32, 0.08, 0.16, M.darkMetal, -0.6, 4.94, 0, g);
      head.castShadow = false;
      const bulb = B(0.26, 0.02, 0.12, M.lampOn, -0.6, 4.92, 0, g, { cast: false });
      R.lampBulbs.push(bulb);
    }
    return g;
  }
  R.lampBulbs = [];
  const p1 = pole(2.4, -1.0, scene, true);
  p1.rotation.y = Math.PI;
  pole(-2.4, -17.2, scene, true);
  const p3 = pole(4.0, -20.8, scene, true);
  p3.rotation.y = -Math.PI / 2;
  pole(14.5, -20.8);
  // 傾いた老朽電柱（危険 4）
  R.leanPole = new THREE.Group();
  R.leanPole.position.set(2.35, 0, -11.6);
  scene.add(R.leanPole);
  cyl(0.11, 0.15, 8.2, M.pole, 0, 0, 0, R.leanPole, 12);
  B(1.3, 0.1, 0.1, M.darkMetal, 0, 7.4, 0, R.leanPole);
  cyl(0.28, 0.28, 0.9, M.darkMetal, 0.32, 6.0, 0, R.leanPole, 12); // 変圧器
  R.leanPole.rotation.z = quake ? 0.2 : 0.07;
  // 電線：電柱の上どうしを結ぶ（たるみつき）
  const wire = (a, b, sag = 0.5) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const p = new THREE.Vector3().lerpVectors(a, b, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      pts.push(p);
    }
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), M.wire);
    scene.add(ln);
  };
  const top = (x, z, y = 7.5) => new THREE.Vector3(x, y, z);
  for (const dy of [0, -0.6]) {
    wire(top(2.4, 6, 7.5 + dy), top(2.4, -1, 7.5 + dy));
    wire(top(2.4, -1, 7.5 + dy), top(1.0, -11.4, 7.3 + dy), 0.7);
    wire(top(-2.4, -17.2, 7.5 + dy), top(4.0, -20.8, 7.5 + dy));
    wire(top(4.0, -20.8, 7.5 + dy), top(14.5, -20.8, 7.5 + dy));
    wire(top(14.5, -20.8, 7.5 + dy), top(24, -20.8, 7.5 + dy));
  }
  // 垂れ下がった電線（地震のあと）。地面に先が届き、火花が散る
  R.droopWire = null;
  R.sparks = null;
  if (quake) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.95, 7.3, -11.5), new THREE.Vector3(1.05, 4.5, -11.55),
      new THREE.Vector3(1.25, 1.6, -11.6), new THREE.Vector3(Z.wire.x, 0.25, -11.65), new THREE.Vector3(Z.wire.x - 0.35, 0.02, -11.7),
    ]);
    R.droopWire = new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.018, 5, false), M.wireTube);
    R.droopWire.castShadow = false;
    scene.add(R.droopWire);
    const n = 40;
    const pos = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    R.sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe08a, size: 0.06, transparent: true, opacity: 0.95, depthWrite: false }));
    R.sparks.userData.v = Array.from({ length: n }, () => new THREE.Vector3());
    R.sparks.userData.life = new Float32Array(n);
    scene.add(R.sparks);
  }

  /* ---- 交差点：北の突き当たり・西の角 ---- */
  shop(-2.6, 1.4, -27, -21.05, M.signs[6], M.awningC, "glass", "+z");
  blockWallX(-21.1, -11, -2.6, 1.8);

  /* ---- 商店街（通り B） ---- */
  shop(1.4, 5.0, -27, -21.05, M.signs[1], M.awningB, "glass", "+z");
  shop(5.0, 8.6, -27, -21.05, M.signs[2], M.awningA, "shutter", "+z");
  shop(8.6, 12.2, -27, -21.05, M.signs[3], M.awningC, "glass", "+z");
  shop(12.2, 15.8, -27, -21.05, M.signs[4], M.awningB, "glass", "+z");
  shop(8.6, 12.2, -16, -10, M.signs[5], M.awningA, "glass", "-z");
  shop(12.2, 15.8, -16, -10, M.signs[6], M.awningC, "shutter", "-z");
  // 自動販売機（危険 3）：南側の店先。前に倒れる回転軸は正面下端
  R.vendPivot = new THREE.Group();
  R.vendPivot.position.set(6.0, 0, -16.75);
  scene.add(R.vendPivot);
  const vend = new THREE.Group();
  vend.position.set(0, 0, 0.375);
  R.vendPivot.add(vend);
  B(1.0, 1.83, 0.72, M.paintWhite, 0, 0.0, 0, vend);
  const vf = panel(0.9, 1.6, M.vendingFront, 0, 0.12, -0.365, Math.PI, vend);
  vf.castShadow = false;
  B(1.02, 0.08, 0.74, M.darkMetal, 0, 1.83, 0, vend);
  R.vend = vend;
  // 軒下の落下エリア（危険 5）：瓦のひさし・アーチ看板
  R.eavesTiles = [];
  for (const [zf, s] of [[-21.05, 1], [-16, -1]]) {
    const eave = new THREE.Group();
    eave.position.set(10.5, 3.2, zf + s * 0.55);
    eave.rotation.x = s * 0.35;
    scene.add(eave);
    B(3.4, 0.08, 1.2, M.roof, 0, 0, 0, eave);
    for (let i = 0; i < 6; i++) {
      const t = B(0.3, 0.05, 0.36, M.roof, -1.4 + i * 0.56, 0.08, s * 0.4, eave);
      R.eavesTiles.push(t);
    }
  }
  R.arch = new THREE.Group();
  R.arch.position.set(10.5, 0, -18.5);
  scene.add(R.arch);
  for (const z of [-2.45, 2.45]) cyl(0.08, 0.08, 4.1, M.darkMetal, 0, 0, z, R.arch, 10);
  B(0.1, 0.1, 5.0, M.darkMetal, 0, 4.1, 0, R.arch);
  R.archSign = new THREE.Group();
  R.archSign.position.set(0, 4.05, 0);
  R.arch.add(R.archSign);
  const sgn = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 3.2), [M.arch, M.arch, M.darkMetal, M.darkMetal, M.darkMetal, M.darkMetal]);
  sgn.position.y = -0.5;
  sgn.castShadow = true;
  R.archSign.add(sgn);
  for (const z of [-1.3, 1.3]) {
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 4), M.darkMetal);
    ch.position.set(0, -0.08, z);
    R.archSign.add(ch);
  }
  // 落ちてくる瓦（ゲームオーバーの演出用）
  R.fallTile = B(0.3, 0.05, 0.36, M.roof, 10.5, 3.3, -19.6);
  R.fallTile.visible = false;

  // 地震前の A型看板・のぼり旗（第2部・れんしゅう）／地震後の倒れた看板（第1部・第3部）
  R.aboards = [];
  const aboard = (x, z, rotY, matIdx) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
    const leg = new THREE.Group();
    g.add(leg);
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 0.03), [M.woodDark, M.woodDark, M.woodDark, M.woodDark, M.aboards[matIdx], M.aboards[matIdx]]);
      p.position.set(0, 0.5, s * 0.17);
      p.rotation.x = s * 0.17;
      p.castShadow = true;
      leg.add(p);
    }
    R.aboards.push(g);
    return g;
  };
  const nobori = (x, z, matIdx) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    scene.add(g);
    cyl(0.17, 0.2, 0.18, M.rubber, 0, 0, 0, g, 12); // 注水式の土台
    cyl(0.015, 0.015, 2.4, M.paintWhite, 0, 0.18, 0, g, 6);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 1.75), M.nobori[matIdx]);
    flag.position.set(0, 1.55, 0.23);
    flag.rotation.y = Math.PI / 2;
    flag.castShadow = true;
    g.add(flag);
    return g;
  };
  const tidy = has("clutter");
  if (quake && !tidy) {
    const a1 = aboard(12.75, -16.9, 0.3, 0);
    a1.userData.fallen = { rx: -1.15, y: 0.08 }; // 倒れかけて道をふさぐ（地震の演出もこの姿勢で止まる）
    a1.children[0].rotation.x = a1.userData.fallen.rx;
    a1.children[0].position.y = a1.userData.fallen.y;
    const a2 = aboard(13.6, -20.5, -0.6, 1);
    a2.children[0].rotation.z = 0.25;
    a2.children[0].position.y = 0.068; // 傾いた側の脚が地面に着く高さ（めり込ませない）
    R.noboriA = nobori(12.9, -19.0, 0);
    R.noboriA.rotation.z = 0.32;
    R.noboriA.position.y = 0.063; // 土台のふちで支えて傾く
    R.noboriB = nobori(13.2, -20.75, 1);
  } else {
    // 地震前（第2部）／片づけ済み（第3部）：店先に寄せてある
    aboard(12.8, -16.45, Math.PI / 2, 0);
    aboard(13.4, -20.8, Math.PI / 2, 1);
    R.noboriA = nobori(12.85, -20.7, 0);
    R.noboriB = nobori(13.9, -20.75, 1);
  }

  /* ---- 倒れた自転車・割れたプランター（障害 7） ---- */
  R.bike = makeBike(c);
  R.planter = new THREE.Group();
  scene.add(R.planter);
  B(0.6, 0.38, 0.3, M.terracotta, 0, 0, 0, R.planter);
  B(0.56, 0.04, 0.26, M.soil, 0, 0.36, 0, R.planter, { cast: false });
  for (let i = 0; i < 4; i++) {
    const pl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), M.foliage);
    pl.position.set(-0.2 + i * 0.13, 0.48, 0);
    pl.scale.y = 0.8;
    R.planter.add(pl);
  }
  if (quake && !tidy) {
    // 地震で倒れて車道へはみ出した状態（第1部・第3部で片づけていないとき）
    // 自転車はハンドルとペダルで支えて横倒し（真横に寝かせるとハンドルが地面にめり込む）
    R.bike.position.set(-1.45, 0.03, -2.2);
    R.bike.rotation.set(0, 0.06, 1.33);
    // プランターは長い辺を下にして横倒し。口から土と草が車道側へこぼれる（傾けてから向きを変える）
    R.planter.rotation.order = "YXZ";
    R.planter.rotation.set(Math.PI / 2 - 0.08, 0.5, 0);
    R.planter.position.set(0.91, 0.15, -2.37);
    for (let i = 0; i < 7; i++) {
      const sh = B(0.12 + Math.random() * 0.1, 0.03, 0.1, M.terracotta, 0.6 + Math.random() * 0.8, 0, -2.6 + Math.random() * 0.8);
      sh.rotation.y = Math.random() * 3;
    }
    // こぼれた土（ふちのやわらかい楕円を重ねる。四角い板だと穴に見える）
    [[1.12, -2.0, 0.34, 0.2, 0.5], [0.88, -1.97, 0.22, 0.14, 1.2], [1.3, -2.14, 0.18, 0.12, 0.2]].forEach(([x, z, rx, rz, ry], i) => {
      const spill = new THREE.Mesh(new THREE.CircleGeometry(1, 20), M.soil);
      spill.rotation.set(-Math.PI / 2, 0, ry);
      spill.scale.set(rx, rz, 1);
      spill.position.set(x, 0.006 + i * 0.001, z);
      spill.receiveShadow = true;
      scene.add(spill);
    });
  } else if (quake && tidy) {
    // 片づけ済み：自転車は家の塀に沿って停めてある
    R.bike.position.set(-2.28, 0, -1.5);
    R.bike.rotation.set(0, Math.PI / 2, 0);
    R.planter.position.set(3.4, 0, -1.6);
  } else {
    // 地震前：歩道（グリーンベルト）にはみ出して停めてある
    R.bike.position.set(-2.15, 0, -2.1);
    R.bike.rotation.set(0, 0.35, 0);
    R.planter.position.set(2.2, 0, -2.1);
  }

  /* ---- 足元の段差（障害 9）：ズレた側溝のフタ・めくれた歩道ブロック ---- */
  R.stepMeshes = [];
  STEP_TRAPS.forEach(([x1, x2, z1, z2, kind], i) => {
    const g = new THREE.Group();
    g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    scene.add(g);
    if (!quake) {
      // 地震前：平らなまま
      R.stepMeshes.push(g);
      return;
    }
    if (kind === "drain") {
      const lid = B(0.5, 0.07, 0.6, M.drain, 0, 0, 0, g);
      lid.rotation.set(0.25, 0.4 + i * 0.3, 0.12);
      lid.position.y = 0.06;
      const lid2 = B(0.5, 0.07, 0.5, M.drain, -0.25, 0, 0.32, g);
      lid2.rotation.set(-0.18, -0.3, 0.08);
      lid2.position.y = 0.05;
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.5), M.rubber);
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(0.1, 0.009, -0.2);
      g.add(hole);
    } else {
      for (let k = 0; k < 7; k++) {
        const pb = B(0.2, 0.06, 0.1, M.paver, (k % 3 - 1) * 0.3, 0, (Math.floor(k / 3) - 1) * 0.42, g);
        pb.rotation.set((Math.random() - 0.5) * 0.7, Math.random() * 3, (Math.random() - 0.5) * 0.7);
        pb.position.y = 0.04 + Math.random() * 0.05;
      }
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.2), M.soil);
      hole.rotation.x = -Math.PI / 2;
      hole.position.y = 0.009;
      g.add(hole);
    }
    R.stepMeshes.push(g);
  });

  /* ---- さくら公園（一時避難場所・ゴール） ---- */
  floorPlane(16, 28, -29, -9, 0.003, M.grass, 2.5);
  floorPlane(16, 19, -20.6, -16.4, 0.004, M.paver, 1); // 入口の舗装
  // 低い植え込みの柵（入口以外）
  BB(M.hedgeTrim, 16, 16.5, 0, 0.8, -29, -20.6);
  BB(M.hedgeTrim, 16, 16.5, 0, 0.8, -16.4, -9);
  for (const z of [-20.75, -16.25]) BB(M.concrete, 15.85, 16.25, 0, 1.3, z - 0.22, z + 0.22); // 門柱
  // 入口の上の看板（EXIT）と、入口わきの大きな看板
  const gate = new THREE.Group();
  gate.position.set(16.05, 0, -18.5);
  scene.add(gate);
  for (const z of [-2.15, 2.15]) cyl(0.07, 0.07, 3.2, M.darkMetal, 0, 0, z, gate, 10);
  const gs = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 2.0), [M.parkSign, M.parkSign, M.darkMetal, M.darkMetal, M.darkMetal, M.darkMetal]);
  gs.position.set(0, 3.0, 0);
  gate.add(gs);
  B(0.06, 0.06, 4.3, M.darkMetal, 0, 3.15, 0, gate);
  const stand = new THREE.Group();
  stand.position.set(15.6, 0, -21.0);
  scene.add(stand);
  for (const z of [-0.55, 0.55]) cyl(0.04, 0.04, 2.3, M.darkMetal, 0, 0, z, stand, 8);
  const ss = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.75, 1.5), [M.darkMetal, M.parkSign, M.darkMetal, M.darkMetal, M.darkMetal, M.darkMetal]);
  ss.position.set(0, 1.85, 0);
  stand.add(ss);
  R.goalSign = gs;
  // 木（さくら並木）・ベンチ・すべり台
  const tree = (x, z, s = 1, mat = M.foliage) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    scene.add(g);
    cyl(0.12 * s, 0.18 * s, 2.4 * s, M.trunk, 0, 0, 0, g, 8);
    for (const [ox, oy, oz, r] of [[0, 3.0, 0, 1.3], [0.7, 2.6, 0.3, 0.9], [-0.6, 2.7, -0.4, 0.95], [0.1, 3.6, -0.2, 0.8]]) {
      const f = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), mat);
      f.position.set(ox * s, oy * s, oz * s);
      f.castShadow = true;
      f.receiveShadow = true;
      g.add(f);
    }
  };
  tree(19, -24.5, 1.1, M.sakura);
  tree(22.5, -21, 1.25, M.foliage);
  tree(19.5, -12.5, 1.0, M.sakura);
  tree(24, -14, 1.15, M.foliage);
  tree(24.5, -27, 1.2, M.sakura);
  tree(-6, 6.5, 1.1, M.foliage);
  tree(7, 6, 1.0, M.sakura);
  for (const [x, z] of [[20.5, -18.5], [23, -17]]) {
    const b = new THREE.Group();
    b.position.set(x, 0, z);
    b.rotation.y = Math.PI / 2;
    scene.add(b);
    B(1.4, 0.05, 0.4, M.wood, 0, 0.42, 0, b);
    B(1.4, 0.3, 0.04, M.wood, 0, 0.5, 0.2, b);
    for (const sx of [-0.6, 0.6]) B(0.05, 0.42, 0.36, M.darkMetal, sx, 0, 0, b);
  }
  const slide = new THREE.Group();
  slide.position.set(23.5, 0, -24);
  scene.add(slide);
  BB(M.paintBlue, -0.4, 0.4, 0, 1.6, -0.4, 0.4, slide);
  const sl = B(0.55, 0.05, 2.6, M.paintRed, 0, 0, 1.3, slide);
  sl.rotation.x = -0.6;
  sl.position.y = 0.85;
  // スタートの後ろ（路地の行き止まり）
  blockWallX(3.3, -2.9, 2.9, 1.6);

  /* ---- 接地影 ---- */
  const contact = (x, z, w, d) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.contact);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.01, z);
    m.renderOrder = 1;
    scene.add(m);
  };
  contact(6.0, -16.4, 1.3, 1.0);
  contact(-2.38, -15.2, 0.6, 0.6);
  contact(2.35, -11.6, 0.6, 0.6);
}

/** 自転車（フレーム・車輪・かご） */
function makeBike(c) {
  const { M, scene } = c;
  const g = new THREE.Group();
  scene.add(g);
  const wheel = (z) => {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 8, 24), M.rubber);
    w.position.set(0, 0.32, z);
    w.rotation.y = Math.PI / 2;
    w.castShadow = true;
    g.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), M.metal);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(0, 0.32, z);
    g.add(hub);
  };
  wheel(-0.52);
  wheel(0.52);
  const bar = (len, x, y, z, rx) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 6), M.paintBlue);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = true;
    g.add(m);
  };
  bar(0.75, 0, 0.55, 0, Math.PI / 2 - 0.15);
  bar(0.55, 0, 0.45, -0.25, 0.7);
  bar(0.5, 0, 0.55, 0.45, -0.3);
  bar(0.45, 0, 0.62, -0.32, 0.1);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.24), M.rubber);
  seat.position.set(0, 0.86, -0.32);
  g.add(seat);
  const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), M.metal);
  hb.rotation.z = Math.PI / 2;
  hb.position.set(0, 0.92, 0.48);
  g.add(hb);
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.26), M.metal);
  basket.position.set(0, 0.8, 0.72);
  basket.castShadow = true;
  g.add(basket);
  return g;
}

/* ---------------------------------------------------------
 * ライト（パートの雰囲気：dusk＝夕方の下校中 / day＝明るい日中）
 *  ライトの数は常に同じ（シェーダーの再コンパイルを防ぐ）
 * --------------------------------------------------------- */
export function buildLights(scene, L, mode, LOW) {
  const dusk = mode === "dusk";
  L.hemi = new THREE.HemisphereLight(dusk ? 0x8f98b8 : 0xd8e6ff, dusk ? 0x6a5444 : 0x7d6c58, dusk ? 0.75 : 1.0);
  scene.add(L.hemi);
  L.sun = new THREE.DirectionalLight(dusk ? 0xffb27a : 0xfff4e4, dusk ? 2.3 : 2.9);
  L.sun.position.set(dusk ? -24 : -12, dusk ? 9 : 26, dusk ? 8 : 10);
  L.sun.target.position.set(6, 0, -12);
  L.sun.position.add(L.sun.target.position);
  L.sun.castShadow = true;
  L.sun.shadow.mapSize.set(1024, 1024);
  Object.assign(L.sun.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 1, far: 70 });
  L.sun.shadow.bias = -0.0006;
  L.sun.shadow.normalBias = 0.04;
  scene.add(L.sun, L.sun.target);
  L.fill = new THREE.DirectionalLight(dusk ? 0x7f8fb8 : 0xcfdcff, dusk ? 0.35 : 0.45);
  L.fill.position.set(20, 12, -30);
  scene.add(L.fill);
  // 街灯（夕方は点灯。停電で消える）
  L.street = [[2.0, -1.0], [-2.0, -17.2], [4.0, -20.2]].map(([x, z]) => {
    const p = new THREE.PointLight(0xffd9a0, dusk ? 5 : 0, 9, 1.6);
    p.position.set(x, 4.7, z);
    scene.add(p);
    return p;
  });
  // 電線の火花の光
  L.spark = new THREE.PointLight(0xffe2a0, 0, 4, 1.8);
  L.spark.position.set(Z.wire.x, 0.4, Z.wire.z);
  scene.add(L.spark);
  L.base = { hemi: L.hemi.intensity, sun: L.sun.intensity, street: dusk ? 5 : 0 };
  void LOW;
}

/* ---------------------------------------------------------
 * ミニマップの道の形
 * --------------------------------------------------------- */
export const MAP_BOUNDS = { x1: -4, x2: 26, z1: -26, z2: 4 };
export function drawMapBase({ ctx, map, mx, mz, rect }) {
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.fillStyle = "rgba(232, 226, 214, 0.26)";
  rect(-2.6, 2.6, -21, 3.2, false);
  rect(-2.6, 16, -21, -16, false);
  ctx.strokeRect(mx(-2.6), mz(-21), 5.2 * map.s, 24.2 * map.s);
  // 公園
  ctx.fillStyle = "rgba(90, 170, 100, 0.45)";
  ctx.strokeStyle = "rgba(160, 235, 170, 0.8)";
  rect(16, 26, -26, -10);
  // 入口（EXIT）
  ctx.fillStyle = "#35e07a";
  ctx.fillRect(mx(16) - 2.5, mz(-20.6), 5, 4.2 * map.s);
  ctx.font = `bold ${Math.max(9, Math.round(map.s * 2.4))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("EXIT", mx(21), mz(-20.9));
  if (map.s >= 3.2) {
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.font = `bold ${Math.max(8, Math.round(map.s * 2))}px sans-serif`;
    ctx.fillText("公園", mx(21), mz(-15.5));
    ctx.save();
    ctx.translate(mx(0), mz(-6));
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("通学路", 0, 4);
    ctx.restore();
    ctx.fillText("商店街", mx(9.3), mz(-22));
  }
}
