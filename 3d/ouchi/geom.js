/* =========================================================
 * おうち編の形状ヘルパー
 *  - roundedBox：角を丸めた箱（家具の面取り。光がふちに当たって本物らしく見える）。UV は 1m＝1
 *  - cushionGeo：ふくらんだクッション（法線は計算で求めるので、なめらかに光る）
 *  - leafGeo：中央で少し折れて垂れる葉
 *  - pleatGeo：ひだのあるカーテン
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

const CACHE = new Map();
const key = (...a) => a.map((v) => (typeof v === "number" ? v.toFixed(4) : v)).join(":");
/** 同じ寸法の形は使い回す（userData.shared＝破棄しない） */
function cached(k, make) {
  if (!CACHE.has(k)) {
    const g = make();
    g.userData.shared = true;
    CACHE.set(k, g);
  }
  return CACHE.get(k);
}

/** 角を丸めた箱（中心が原点）。r は角の半径（m）、seg は丸みの分割数
 *  （省略時：半径 1.5cm 未満は1段（面取り＋なめらかな法線で十分）、それ以上は2段。三角形の数を抑える） */
export function roundedBox(w, h, d, r = 0.01, seg = r < 0.015 ? 1 : 2) {
  return cached(key("rb", w, h, d, r, seg), () => {
    const rr = Math.max(0.0005, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
    const S = seg * 2 + 1;
    const g = new THREE.BoxGeometry(1, 1, 1, S, S, S).toNonIndexed();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uv = g.attributes.uv;
    const bx = w / 2 - rr;
    const by = h / 2 - rr;
    const bz = d / 2 - rr;
    const half = 0.5 / S;
    const n = new THREE.Vector3();
    const faceSize = pos.count / 6;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      n.set(x - Math.sign(x) * half, y - Math.sign(y) * half, z - Math.sign(z) * half).normalize();
      const px = bx * Math.sign(x) + n.x * rr;
      const py = by * Math.sign(y) + n.y * rr;
      const pz = bz * Math.sign(z) + n.z * rr;
      pos.setXYZ(i, px, py, pz);
      nor.setXYZ(i, n.x, n.y, n.z);
      const f = Math.floor(i / faceSize); // 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z
      let u;
      let v;
      if (f < 2) { u = f === 0 ? -pz : pz; v = py; } else if (f < 4) { u = px; v = f === 2 ? -pz : pz; } else { u = f === 4 ? px : -px; v = py; }
      uv.setXY(i, u + 0.5, v + 0.5);
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  });
}

/** ふくらんだクッション：上下（y）の面が中央ほど盛り上がる。bulge＝中央で厚みが何割増えるか */
export function cushionGeo(w, h, d, r = 0.04, bulge = 0.3, seg = 3) {
  return cached(key("cu", w, h, d, r, bulge, seg), () => {
    const g = roundedBox(w, h, d, r, seg).clone();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const hx = w / 2;
    const hz = d / 2;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ux = x / hx;
      const uz = z / hz;
      const gx = Math.max(0, 1 - ux * ux);
      const gz = Math.max(0, 1 - uz * uz);
      const s = 1 + bulge * gx * gz;
      const a = y * bulge * (-2 * ux / hx) * gz;
      const c = y * bulge * (-2 * uz / hz) * gx;
      pos.setY(i, y * s);
      const nx = nor.getX(i);
      const ny = nor.getY(i);
      const nz = nor.getZ(i);
      v.set(nx - (a / s) * ny, ny / s, nz - (c / s) * ny).normalize();
      nor.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  });
}

/** 葉（長さ L・幅 W）。根元が原点、+y が先端。中央の葉脈で少し折れ、先が垂れる */
export function leafGeo(L = 0.22, W = 0.1, fold = 0.25, droop = 0.06) {
  return cached(key("leaf", L, W, fold, droop), () => {
    const g = new THREE.PlaneGeometry(1, 1, 4, 8);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * 2; // -1..1
      const t = pos.getY(i) + 0.5; // 0..1
      const width = Math.sin(Math.PI * Math.pow(t, 0.75)) * (W / 2) * (t < 0.08 ? t / 0.08 * 0.4 + 0.1 : 1);
      const x = u * width;
      const y = t * L;
      const z = -Math.abs(u) * width * fold - t * t * droop;
      pos.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** ひだのあるカーテン（幅 w・高さ h、上端が y=+h/2）。folds＝山の数、depth＝ひだの深さ */
export function pleatGeo(w, h, folds = 5, depth = 0.05, seed = 1) {
  return cached(key("pleat", w, h, folds, depth, seed), () => {
    const g = new THREE.PlaneGeometry(w, h, folds * 7, 12);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const v = 1 - (pos.getY(i) + h / 2) / h; // 上0 → 下1
      const ph = (x / w + 0.5) * folds * Math.PI * 2;
      const z = Math.sin(ph + seed) * depth * (0.75 + 0.35 * v) + Math.sin(ph * 0.5 + seed * 3) * depth * 0.25 * v;
      pos.setZ(i, z);
      pos.setX(i, x * (1 + 0.06 * v));
    }
    g.computeVertexNormals();
    return g;
  });
}
