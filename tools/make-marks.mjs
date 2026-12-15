/* =========================================================
 * 事業サイト（d-prep.com。リポジトリ dpj-lab/d-prep-site）の小さなマーク（3D）を、Three.js のモデルから作り直すスクリプト
 * 作り直したら、d-prep-site の assets/marks/ にもコピーする
 *
 *   node tools/make-marks.mjs              … assets/marks/*.png をすべて作る
 *   ONLY=lock node tools/make-marks.mjs    … 1つだけ作り直す
 *
 *  - 色は事業サイトと同じ（ネイビー・深緑・金・白）。背景は透明、128px の PNG
 *  - 明るい背景用：lock（守秘義務）/ stop（働きかけなし）/ people（専門家との役割分担）/
 *                  clock（初回相談）/ chat（費用はご相談）/ map（全国から）/ check（教材の一覧）
 *  - 暗い背景用（:dark。接地影なし）：shield（防災士）/ check-gold（ファーストビュー）/ menu（メニュー）/
 *                  arrow・arrow-down（ボタン）/ mail（追従ボタン）
 *  - 撮影は tests/e2e/helpers.mjs と同じしくみ（Three.js の差し替え）で行う。絵文字は使わない
 * ========================================================= */
import fs from "node:fs";
import path from "node:path";
import { chromium, newPage, ROOT } from "../tests/e2e/helpers.mjs";

const OUT = path.join(ROOT, "assets/marks");
fs.mkdirSync(OUT, { recursive: true });

/* dark: ネイビー・深緑の背景に置くもの（接地影を描かない） */
const MARKS = ["lock", "stop", "people", "clock", "chat", "map", "check", "shield:dark", "check-gold:dark", "menu:dark", "arrow:dark", "arrow-down:dark", "mail:dark"];

const html = (id, dark) => `<!DOCTYPE html><html><body style="margin:0;background:transparent">
<canvas id="c" width="512" height="512"></canvas>
<script type="module">
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
const ID = "${id}", DARK = ${dark};
const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(512, 512, false); renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
camera.position.set(-2.6, 2.2, 9.6); camera.lookAt(0, 0, 0);

const C = { forest: "#1B4332", forest2: "#245741", navy: "#0F1E36", navy2: "#22385C", gold: "#C5A059", goldLight: "#E5C98B", white: "#FBFAF7", paper: "#E9EDF2", metal: "#B9C2CC" };
const gold = (o = {}) => mat(C.gold, { metalness: 0.45, roughness: 0.32, ...o });
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.05, ...o });
const g = new THREE.Group(); scene.add(g);
const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
const bevel = { bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 5, curveSegments: 24 };
function rrect(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
const extrude = (shape, depth) => { const geo = new THREE.ExtrudeGeometry(shape, { depth, ...bevel }); geo.translate(0, 0, -depth / 2); return geo; };
function checkShape(s) { const p = new THREE.Shape(); const pts = [[-0.62, 0.02], [-0.2, -0.4], [0.62, 0.42], [0.5, 0.56], [-0.2, -0.14], [-0.5, 0.16]].map(([x, y]) => [x * s, y * s]); p.moveTo(...pts[0]); pts.slice(1).forEach((q) => p.lineTo(...q)); p.closePath(); return p; }

const build = {
  /* 南京錠：ネイビーの本体＋金属のつる＋金の鍵穴 */
  lock() {
    add(extrude(rrect(1.7, 1.35, 0.22), 0.55), mat(C.navy2), 0, -0.45);
    const metal = mat(C.metal, { metalness: 0.6, roughness: 0.28 });
    add(new THREE.TorusGeometry(0.52, 0.12, 20, 48, Math.PI), metal, 0, 0.62);
    for (const x of [-0.52, 0.52]) add(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 24), metal, x, 0.38);
    add(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 32), gold(), 0, -0.32, 0.33, Math.PI / 2);
    add(new THREE.BoxGeometry(0.1, 0.34, 0.1), gold(), 0, -0.55, 0.33);
  },
  /* 進入禁止の標識：白い円板＋ネイビーの輪と斜めの棒＋金の縁 */
  stop() {
    add(new THREE.CylinderGeometry(1.2, 1.2, 0.22, 64), mat(C.white), 0, 0, 0, Math.PI / 2);
    add(new THREE.TorusGeometry(1.22, 0.06, 16, 72), gold(), 0, 0, 0);
    add(new THREE.TorusGeometry(0.98, 0.15, 24, 72), mat(C.navy2), 0, 0, 0.12);
    add(new THREE.BoxGeometry(1.85, 0.26, 0.2), mat(C.navy2), 0, 0, 0.12, 0, 0, -Math.PI / 4);
  },
  /* ふたりの人：深緑とネイビー（専門家と役割を分ける） */
  people() {
    const fig = (x, z, c, s) => {
      add(new THREE.SphereGeometry(0.36 * s, 32, 24), mat(c), x, 0.62 * s, z);
      add(new THREE.CapsuleGeometry(0.46 * s, 0.5 * s, 10, 28), mat(c), x, -0.38 * s, z);
    };
    fig(0.5, -0.35, C.navy2, 0.95);
    fig(-0.45, 0.25, C.forest2, 1.05);
  },
  /* 時計：白い文字盤＋金の縁＋ネイビーの針 */
  clock() {
    add(new THREE.CylinderGeometry(1.2, 1.2, 0.3, 64), mat(C.white), 0, 0, 0, Math.PI / 2);
    add(new THREE.TorusGeometry(1.2, 0.12, 24, 72), gold(), 0, 0, 0.05);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; add(new THREE.BoxGeometry(0.06, i % 3 ? 0.12 : 0.22, 0.05), mat(C.navy2), Math.sin(a) * 0.92, Math.cos(a) * 0.92, 0.17, 0, 0, -a); }
    add(new THREE.BoxGeometry(0.1, 0.62, 0.06), mat(C.navy), 0, 0.27, 0.2);
    add(new THREE.BoxGeometry(0.1, 0.48, 0.06), mat(C.navy), 0.2, -0.1, 0.22, 0, 0, Math.PI * 0.62);
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 24), gold(), 0, 0, 0.24, Math.PI / 2);
  },
  /* 吹き出し：ネイビーの吹き出し＋金の点3つ */
  chat() {
    const tail = new THREE.Shape(); tail.moveTo(-0.55, -0.6); tail.lineTo(-0.75, -1.15); tail.lineTo(-0.1, -0.6); tail.closePath();
    add(extrude(rrect(2.3, 1.55, 0.42), 0.42), mat(C.navy2), 0, 0.15);
    add(extrude(tail, 0.42), mat(C.navy2), 0, 0.15);
    for (const x of [-0.55, 0, 0.55]) add(new THREE.SphereGeometry(0.15, 24, 16), gold(), x, 0.15, 0.3);
  },
  /* 地図のピン：白い台地＋深緑のピン（全国から） */
  map() {
    const base = new THREE.Shape(); [[-1.3, -0.7], [-0.45, -0.45], [0.45, -0.7], [1.3, -0.45], [1.3, 0.55], [0.45, 0.3], [-0.45, 0.55], [-1.3, 0.3]].forEach(([x, y], i) => (i ? base.lineTo(x, y) : base.moveTo(x, y))); base.closePath();
    const plate = add(extrude(base, 0.14), mat(C.paper), 0, -0.55, 0, -Math.PI / 2.4);
    plate.receiveShadow = true;
    add(new THREE.SphereGeometry(0.42, 36, 28), mat(C.forest2), 0.05, 0.55, 0.1);
    add(new THREE.ConeGeometry(0.3, 0.7, 36), mat(C.forest2), 0.05, 0.05, 0.1, Math.PI);
    add(new THREE.SphereGeometry(0.15, 20, 16), gold(), 0.05, 0.6, 0.46);
  },
  /* 教材の一覧のチェック：深緑の立体のチェック */
  check() { add(extrude(checkShape(1.6), 0.4), mat(C.forest2)); },
  /* 防災士（暗い背景）：金の盾＋白いチェック */
  shield() {
    const s = new THREE.Shape(); s.moveTo(0, 1.15); s.quadraticCurveTo(0.6, 0.92, 1.0, 0.95); s.lineTo(1.0, 0.1); s.quadraticCurveTo(0.95, -0.75, 0, -1.2); s.quadraticCurveTo(-0.95, -0.75, -1.0, 0.1); s.lineTo(-1.0, 0.95); s.quadraticCurveTo(-0.6, 0.92, 0, 1.15);
    add(extrude(s, 0.45), gold());
    add(extrude(checkShape(1.0), 0.16), mat(C.white), 0, -0.05, 0.32);
  },
  /* ファーストビューのチェック（暗い背景）：金の立体のチェック */
  "check-gold"() { add(extrude(checkShape(1.6), 0.4), gold({ color: C.goldLight })); },
  /* メニュー（暗いヘッダー）：白い丸い棒3本 */
  menu() { for (const y of [0.62, 0, -0.62]) add(new THREE.CapsuleGeometry(0.17, 1.7, 8, 24), mat(C.white), 0, y, 0, 0, 0, Math.PI / 2); },
  /* 矢印（暗い背景のボタン）：白い立体の矢印。arrow-down は下向き */
  arrow() { add(extrude(arrowShape(), 0.3), mat(C.white)); },
  "arrow-down"() { add(extrude(arrowShape(), 0.3), mat(C.white), 0, 0, 0, 0, 0, -Math.PI / 2); },
  /* 封筒（深緑の追従ボタン）：白い封筒＋金の封 */
  mail() {
    add(extrude(rrect(2.3, 1.55, 0.16), 0.32), mat(C.white));
    const flap = new THREE.Shape(); flap.moveTo(-1.08, 0.66); flap.lineTo(1.08, 0.66); flap.lineTo(0, -0.12); flap.closePath();
    add(extrude(flap, 0.06), mat(C.paper), 0, 0, 0.2);
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 32), gold(), 0, -0.08, 0.27, Math.PI / 2);
  },
};
function arrowShape() { const s = new THREE.Shape(); [[-1.1, 0.16], [0.35, 0.16], [0.35, 0.62], [1.15, 0], [0.35, -0.62], [0.35, -0.16], [-1.1, -0.16]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; }
build[ID]();

/* 大きさをそろえる（いちばん長い辺を 2.5 に） */
const box = new THREE.Box3().setFromObject(g), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
const k = 2.5 / Math.max(size.x, size.y, size.z);
g.scale.setScalar(k); g.position.copy(ctr.multiplyScalar(-k));
g.rotation.y = 0;

if (!DARK) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.ShadowMaterial({ opacity: 0.14 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -size.y * k / 2 - 0.02; ground.receiveShadow = true; scene.add(ground);
}
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c4c0, 1.25));
const key = new THREE.DirectionalLight(0xfff6ea, 2.5); key.position.set(-4, 7, 6); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6;
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20 }); scene.add(key);
const rim = new THREE.DirectionalLight(0xdfeaff, 1.0); rim.position.set(5, 3, -4); scene.add(rim);
renderer.render(scene, camera);

/* 透明な余白を切り詰めて正方形の 128px にする */
const src = document.createElement("canvas"); src.width = src.height = 512;
const sx = src.getContext("2d"); sx.drawImage(canvas, 0, 0);
const px = sx.getImageData(0, 0, 512, 512).data;
let x0 = 512, y0 = 512, x1 = 0, y1 = 0;
for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) if (px[(y * 512 + x) * 4 + 3] > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const side = Math.max(x1 - x0, y1 - y0) + 10, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
const out = document.createElement("canvas"); out.width = out.height = 128;
const ox = out.getContext("2d"); ox.imageSmoothingQuality = "high"; ox.drawImage(src, cx - side / 2, cy - side / 2, side, side, 0, 0, 128, 128);
window.__out = out.toDataURL("image/png");
</script></body></html>`;

const only = process.env.ONLY;
const browser = await chromium.launch();
for (const m of MARKS) {
  const [id, dark] = m.split(":");
  if (only && only !== id) continue;
  const page = await newPage(browser, { width: 600, height: 600 });
  await page.setContent(html(id, !!dark));
  await page.waitForFunction(() => window.__out, null, { timeout: 60000 });
  const url = await page.evaluate(() => window.__out);
  fs.writeFileSync(path.join(OUT, `${id}.png`), Buffer.from(url.split(",")[1], "base64"));
  await page.close();
}
await browser.close();
console.log("assets/marks/ にマークを書き出しました");
