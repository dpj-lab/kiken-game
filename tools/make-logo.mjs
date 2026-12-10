/* =========================================================
 * 事業サイト（company.html）のロゴ画像を、Three.js の3Dモデルから作り直すスクリプト
 *
 *   node tools/make-logo.mjs     … assets/brand/logo-3d*.png を作る
 *
 *  - 形：家の枠（深緑）と、それを横切る地震の波（オレンジ）。教材のアプリアイコンと同じ考え方を立体にしたもの
 *  - logo-3d.png（512px・確認用）/ logo-3d-160.png（ヘッダー用）/ logo-3d-dark-160.png（ネイビーの背景用）
 *  - 背景は透明。撮影は tests/e2e/helpers.mjs と同じしくみ（Three.js の差し替え）で行う
 * ========================================================= */
import fs from "node:fs";
import path from "node:path";
import { chromium, newPage, ROOT } from "../tests/e2e/helpers.mjs";

const OUT = path.join(ROOT, "assets/brand");
fs.mkdirSync(OUT, { recursive: true });

const VARIANTS = [
  { id: "", house: "#1F4E47", wave: "#E46F2E", shadow: 0.16 },
  { id: "-dark", house: "#EEF2EF", wave: "#F08A4B", shadow: 0 },
];

const html = (v) => `<!DOCTYPE html><html><body style="margin:0;background:transparent">
<canvas id="c" width="512" height="512"></canvas>
<script type="module">
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(512, 512, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
camera.position.set(-3.2, 2.4, 9.2);
camera.lookAt(0, 0.05, 0);

/* 家の枠：外形から内側をくり抜いて押し出す（角は丸める） */
function housePath(s, w, h, roof) {
  s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h - roof); s.lineTo(0, h); s.lineTo(-w, h - roof); s.closePath();
  return s;
}
const outer = housePath(new THREE.Shape(), 1.35, 1.25, 0.95);
outer.holes.push(housePath(new THREE.Path(), 0.98, 0.9, 0.7));
const houseGeo = new THREE.ExtrudeGeometry(outer, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 5, curveSegments: 4 });
houseGeo.translate(0, 0, -0.21);
const houseMat = new THREE.MeshStandardMaterial({ color: "${v.house}", roughness: 0.42, metalness: 0.06 });
const house = new THREE.Mesh(houseGeo, houseMat);
house.castShadow = true;
scene.add(house);

/* 地震の波：家の前を横切る折れ線（角を少し丸めた管） */
const pts = [[-1.95, -0.42], [-0.95, -0.42], [-0.78, -0.18], [-0.58, -0.72], [-0.36, 0.12], [-0.1, -0.98], [0.16, 0.0], [0.38, -0.6], [0.56, -0.26], [0.72, -0.48], [0.86, -0.42], [1.95, -0.42]]
  .map(([x, y]) => new THREE.Vector3(x, y, 0.38));
const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.06);
const waveGeo = new THREE.TubeGeometry(curve, 360, 0.085, 20, false);
const waveMat = new THREE.MeshStandardMaterial({ color: "${v.wave}", roughness: 0.35, metalness: 0.04 });
const wave = new THREE.Mesh(waveGeo, waveMat);
wave.castShadow = true;
scene.add(wave);
for (const p of [pts[0], pts[pts.length - 1]]) {
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), waveMat);
  cap.position.copy(p); cap.castShadow = true; scene.add(cap);
}

/* 接地影（背景は透明のまま、影だけ描く） */
if (${v.shadow} > 0) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.ShadowMaterial({ opacity: ${v.shadow} }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1.36; ground.receiveShadow = true;
  scene.add(ground);
}

/* 照明：上からのやわらかい光＋左上の主光源＋右うしろの縁取り */
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c4c0, 1.25));
const key = new THREE.DirectionalLight(0xfff6ea, 2.6);
key.position.set(-4, 7, 6);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.radius = 6;
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20 });
scene.add(key);
const rim = new THREE.DirectionalLight(0xdfeaff, 1.1);
rim.position.set(5, 3, -4);
scene.add(rim);

renderer.render(scene, camera);
/* 透明な余白を切り詰め、正方形にそろえる（ヘッダーで小さくならないように） */
const src = document.createElement("canvas"); src.width = src.height = 512;
const sx = src.getContext("2d"); sx.drawImage(canvas, 0, 0);
const px = sx.getImageData(0, 0, 512, 512).data;
let x0 = 512, y0 = 512, x1 = 0, y1 = 0;
for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) if (px[(y * 512 + x) * 4 + 3] > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const side = Math.max(x1 - x0, y1 - y0) + 12, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
const crop = (n) => { const c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(src, cx - side / 2, cy - side / 2, side, side, 0, 0, n, n); return c.toDataURL("image/png"); };
window.__out = { big: crop(512), s160: crop(160) };
</script></body></html>`;

const browser = await chromium.launch();
for (const v of VARIANTS) {
  const page = await newPage(browser, { width: 600, height: 600 });
  await page.setContent(html(v));
  await page.waitForFunction(() => window.__out, null, { timeout: 60000 });
  const out = await page.evaluate(() => window.__out);
  const save = (name, url) => fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(",")[1], "base64"));
  if (!v.id) save("logo-3d.png", out.big);
  save(`logo-3d${v.id}-160.png`, out.s160);
  await page.close();
}
await browser.close();
console.log("assets/brand/ にロゴを書き出しました");
