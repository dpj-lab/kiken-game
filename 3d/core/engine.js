/* =========================================================
 * 3D防災教材：全ステージ共通のエンジン（描画・時間・トゥイーン・落下物・形状ヘルパー）
 *  おうち編（3d/game3d.js）の実装から、ステージに依存しない部分を切り出したもの。
 *  新ステージは、このモジュールと input.js / ui.js / flow.js を組み合わせて作る。
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

export { THREE };
export const $ = (id) => document.getElementById(id);
export const params = new URLSearchParams(location.search);
/** テスト用の時間倍率（?speed=2 など） */
export const SPEED = Math.min(10, Math.max(0.2, parseFloat(params.get("speed")) || 1));
/** テスト用：低画質（影なし・低解像度） */
export const LQ = params.has("lq");
export const IS_TOUCH = matchMedia("(pointer: coarse)").matches;
export const LOW_POWER = IS_TOUCH || Math.min(screen.width, screen.height) < 700;
/** 目の高さ（身長170cm／100cm相当） */
export const EYE = { adult: 1.58, child: 0.92 };

/* ---------------------------------------------------------
 * レンダラー（CLAUDE.md 6章の設定）
 * --------------------------------------------------------- */
export function createRenderer(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch (e) {
    window.__g3dFail?.("お使いの端末・ブラウザでは3D表示（WebGL）が使えないようです。");
    throw e;
  }
  renderer.setPixelRatio(LQ ? 0.5 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !LQ;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // 影は「何かが動いているとき」だけ描き直す
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

/** タイトル・カードの背景表示中は描画解像度を下げる */
export function renderScaler(renderer) {
  const base = LQ ? 0.5 : Math.min(window.devicePixelRatio || 1, 2);
  let scale = 1;
  return (k) => {
    if (k === scale) return;
    scale = k;
    renderer.setPixelRatio(base * k);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
}

/** シェーダーの事前コンパイル（並列コンパイル拡張があれば compileAsync） */
export async function precompile(renderer, scene, camera) {
  try {
    if (renderer.extensions.has("KHR_parallel_shader_compile")) await renderer.compileAsync(scene, camera);
    else renderer.compile(scene, camera);
  } catch { /* 非対応環境はそのまま */ }
}

/* ---------------------------------------------------------
 * 時間・トゥイーン
 * --------------------------------------------------------- */
export const ease = {
  linear: (k) => k,
  inOut: (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  out: (k) => 1 - Math.pow(1 - k, 3),
  in: (k) => k * k * k,
};
export const tweens = [];
export function tween(dur, fn, e = ease.inOut) {
  return new Promise((res) => tweens.push({ t: 0, dur: Math.max(0.0001, dur), fn, e, res }));
}
/** 待ち時間だけのトゥイーン（idle：影の再計算はいらない） */
export const wait = (sec) => new Promise((res) => tweens.push({ t: 0, dur: Math.max(0.0001, sec), fn: () => {}, e: ease.linear, res, idle: true }));
/** animate=false なら最終状態を即反映（第3部の事前対策など） */
export const anim = (animate, dur, fn, e) => {
  if (animate) return tween(dur, fn, e);
  fn(1);
  return Promise.resolve();
};
/** トゥイーンを進める。見た目が動くトゥイーンが終わったら true（影の描き直し用） */
export function stepTweens(dt) {
  let moved = false;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    if (!tw) continue;
    tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    tw.fn(tw.e(k));
    if (k >= 1) {
      const idx = tweens.indexOf(tw);
      if (idx >= 0) tweens.splice(idx, 1);
      if (!tw.idle) moved = true;
      tw.res();
    }
  }
  return moved;
}
export const anyMovingTween = () => tweens.some((t) => !t.idle);

/* ---------------------------------------------------------
 * 落下物（簡易物理：重力・バウンド・着地後に向きをそろえる）
 * --------------------------------------------------------- */
export const fallers = [];
let fallScene = null;
let landSound = null;
export function setFallScene(scene, onLandSound) {
  fallScene = scene;
  landSound = onLandSound;
}
export function drop(obj, { vel, ang = new THREE.Vector3(), floorY = 0, restY = 0.02, restQuat = null, onLand = null, bounce = 0.25, sound = "tap" }) {
  if (obj.parent !== fallScene) fallScene.attach(obj);
  fallers.push({ obj, vel: vel.clone(), ang: ang.clone(), floorY, restY, restQuat, onLand, bounce, sound, landed: false, settle: null });
}
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
export function updateFallers(dt) {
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
        if (f.sound === "tap" && landSound) landSound();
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

/* ---------------------------------------------------------
 * 形状ヘルパー（箱は底面基準。UV は 1m＝テクスチャ1枚）
 * --------------------------------------------------------- */
export function worldUV(geo, w, h, d, scale = 1) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x, -x, +y, -y, +z, -z
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0] / scale, uv.getY(i) * dims[f][1] / scale);
    }
  }
  uv.needsUpdate = true;
  return geo;
}
export function shapes(scene) {
  function B(w, h, d, mat, x, y, z, parent = scene, { cast = true, receive = true, uvScale = 1 } = {}) {
    const geo = worldUV(new THREE.BoxGeometry(w, h, d), w, h, d, uvScale);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  }
  function BB(mat, x1, x2, y1, y2, z1, z2, parent = scene, opts) {
    return B(x2 - x1, y2 - y1, z2 - z1, mat, (x1 + x2) / 2, y1, (z1 + z2) / 2, parent, opts);
  }
  function cyl(rt, rb, h, mat, x, y, z, parent = scene, seg = 16, opts = {}) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, opts.open || false), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = opts.cast !== false;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function floorPlane(x1, x2, z1, z2, y, mat, texMeters, parent = scene) {
    const w = x2 - x1;
    const d = z2 - z1;
    const geo = new THREE.PlaneGeometry(w, d);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / texMeters, uv.getY(i) * d / texMeters);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  /** 縦の板（看板・のぼり旗など）。rotY で向き */
  function panel(w, h, mat, x, y, z, rotY = 0, parent = scene) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y + h / 2, z);
    m.rotation.y = rotY;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  return { B, BB, cyl, floorPlane, panel };
}

/** シーンの子を破棄（共有マテリアルとキャッシュ済みテクスチャは残す） */
export function disposeTree(o, sharedMats, keepTex = () => false) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
    const mats = c.material ? (Array.isArray(c.material) ? c.material : [c.material]) : [];
    for (const m of mats) {
      if (sharedMats.has(m)) continue;
      for (const k of ["map", "bumpMap", "roughnessMap", "alphaMap"]) {
        const t = m[k];
        if (t && !t.userData?.cached && !keepTex(t)) t.dispose();
      }
      m.dispose();
    }
    if (c.isLight && c.shadow && c.shadow.map) c.shadow.map.dispose();
  });
}

/* ---------------------------------------------------------
 * 視線の角度
 * --------------------------------------------------------- */
export function lookAngles(x, z, eyeY, tx, ty, tz) {
  const dx = tx - x;
  const dz = tz - z;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(ty - eyeY, Math.hypot(dx, dz));
  return { yaw, pitch: THREE.MathUtils.clamp(pitch, -1.2, 1.2) };
}
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/* ---------------------------------------------------------
 * 足元の物の判定（「真上を通ろうとしたときだけ」アウト・つまずきにする）
 *  r は [x1, x2, z1, z2]（物の見た目の範囲。体の半径は足さない）
 * --------------------------------------------------------- */
/**
 * 進もうとする向き（dx, dz）で、物に真正面から乗り越えようとしているか。
 *  ① 物への向きとのずれが約26°以内で、② そのまま進むと体の中心が物の上を通る（中心から見て、look 以内で物に当たる）ときだけ true。
 *  かすめる・横をすり抜ける・角のわきを通るときは false
 */
export function headOn(r, x, z, dx, dz, minCos = 0.9, look = 0.6) {
  const vx = Math.max(r[0], Math.min(x, r[1])) - x;
  const vz = Math.max(r[2], Math.min(z, r[3])) - z;
  const vl = Math.hypot(vx, vz);
  if (vl < 1e-6) return true;
  const ml = Math.hypot(dx, dz);
  if (ml < 1e-9) return false;
  if ((vx * dx + vz * dz) / (vl * ml) <= minCos) return false;
  // 中心から進む向きへの線が、物（長方形）と交わるか
  const ux = dx / ml;
  const uz = dz / ml;
  let t0 = 0;
  let t1 = look;
  for (const [p, u, lo, hi] of [[x, ux, r[0], r[1]], [z, uz, r[2], r[3]]]) {
    if (Math.abs(u) < 1e-9) {
      if (p < lo || p > hi) return false;
      continue;
    }
    let a = (lo - p) / u;
    let b = (hi - p) / u;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}
/** 物の角にかすめて止まったとき、角をまわりこむ向きの移動量 [tx, tz]（物へ向かう成分を取りのぞく） */
export function aroundCorner(r, x, z, sx, sz) {
  let vx = Math.max(r[0], Math.min(x, r[1])) - x;
  let vz = Math.max(r[2], Math.min(z, r[3])) - z;
  const vl = Math.hypot(vx, vz);
  if (vl < 1e-6) return [0, 0];
  vx /= vl;
  vz /= vl;
  const d = sx * vx + sz * vz;
  if (d <= 0) return [0, 0];
  return [sx - d * vx, sz - d * vz];
}
/** 角にかすめて止まったときに、角をまわりこんだ位置 [x, z]（動けなければ null）。blocked(x, z) は立てないとき true */
export function slideAround(r, x, z, sx, sz, blocked) {
  const [tx, tz] = aroundCorner(r, x, z, sx, sz);
  for (const [a, b] of [[tx, tz], [tx, 0], [0, tz]]) if ((a || b) && !blocked(x + a, z + b)) return [x + a, z + b];
  return null;
}
/** 1歩（sx, sz）ぶん動こうとして、ほとんど進めなかったか（角に引っかかった）。
 *  パッドの操作はまっすぐにならないので、ごくわずかな横ずれで「進めた」ことにしない */
export const barelyMoved = (px, pz, x, z, sx, sz) => Math.hypot(x - px, z - pz) < 0.15 * Math.hypot(sx, sz);
/** 中心が物の上にあるか（ふちから inset だけ内側）。足が少しかかっただけではアウトにしない */
export const onTop = (r, x, z, inset = 0) => x > r[0] + inset && x < r[1] - inset && z > r[2] + inset && z < r[3] - inset;

/* ---------------------------------------------------------
 * カメラの揺れ（地震）。shake は 0〜1.2
 * --------------------------------------------------------- */
export function createShaker() {
  const phases = Array.from({ length: 8 }, () => Math.random() * 100);
  const s = { amount: 0, time: 0 };
  s.apply = (camera, player, floorY, dt) => {
    s.time += dt;
    const t = s.time;
    const a = s.amount;
    const ox = a * 0.06 * (Math.sin(t * 13.1 + phases[0]) * 0.6 + Math.sin(t * 29.7 + phases[1]) * 0.4);
    const oz = a * 0.06 * (Math.sin(t * 11.3 + phases[2]) * 0.6 + Math.sin(t * 23.9 + phases[3]) * 0.4);
    const oy = a * 0.025 * Math.sin(t * 17.7 + phases[4]);
    const bob = Math.sin(player.bob) * 0.022;
    camera.position.set(player.x + ox, floorY + player.eye + oy + bob, player.z + oz);
    camera.rotation.set(
      player.pitch + a * 0.03 * Math.sin(t * 15.3 + phases[5]),
      player.yaw + a * 0.03 * Math.sin(t * 12.1 + phases[6]),
      player.roll + a * 0.04 * Math.sin(t * 9.7 + phases[7]),
    );
  };
  return s;
}

/** 3D空間の直接タップの「今タップできる」リング用テクスチャ */
export function ringCanvasTexture() {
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
  t.userData.cached = true;
  return t;
}
