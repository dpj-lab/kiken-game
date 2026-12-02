/* =========================================================
 * 3D避難モード：プロシージャルテクスチャ（画像ファイル不要）
 * Canvas で木目・壁紙・タイルなどを描いて Three.js のテクスチャにする
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import { drawIcon } from "./icons.js?v=20261204";

/** 同じ引数のテクスチャは1回だけ生成して使い回す（起動時・パート切り替え時の負荷を減らす） */
const CACHE = new Map();
function memo(key, make) {
  if (!CACHE.has(key)) {
    const t = make();
    const mark = (x) => { if (x && x.isTexture) x.userData.cached = true; };
    if (t && t.isTexture) mark(t);
    else if (t) Object.values(t).forEach(mark);
    CACHE.set(key, t);
  }
  return CACHE.get(key);
}

// 再現性のある乱数（毎回同じ見た目になるように）
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

function toTexture(canvas, { repeat = [1, 1], srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function hsl(h, s, l) {
  return `hsl(${h}, ${s}%, ${l}%)`;
}

/** 木目を1枚の板に描く */
function drawGrain(ctx, x, y, w, h, base, rand, { lines = 14, dark = 0.18 } = {}) {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const phase = rand() * 10;
  for (let i = 0; i < lines; i++) {
    const yy = y + (i + rand()) * (h / lines);
    ctx.strokeStyle = `rgba(60, 30, 10, ${dark * (0.4 + rand() * 0.6)})`;
    ctx.lineWidth = 0.6 + rand() * 1.4;
    ctx.beginPath();
    for (let xx = x; xx <= x + w; xx += 6) {
      const off = Math.sin(xx * 0.012 + phase + i) * 2.5 + Math.sin(xx * 0.05 + i * 2) * 0.8;
      if (xx === x) ctx.moveTo(xx, yy + off);
      else ctx.lineTo(xx, yy + off);
    }
    ctx.stroke();
  }
  // 節（ふし）
  if (rand() < 0.45) {
    const kx = x + rand() * w;
    const ky = y + h * (0.3 + rand() * 0.4);
    for (let r = 7; r > 0; r -= 2) {
      ctx.strokeStyle = `rgba(70, 35, 12, ${0.25})`;
      ctx.beginPath();
      ctx.ellipse(kx, ky, r * 2.2, r * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // ほんのりツヤのムラ
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, "rgba(255,255,255,0.05)");
  g.addColorStop(0.5, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(0,0,0,0.06)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** フローリング（板を互い違いに） */
export function woodFloorTexture(repeat) {
  const [c, ctx] = makeCanvas(1024, 1024);
  const rand = rng(7);
  const plankH = 128;
  for (let row = 0; row < 1024 / plankH; row++) {
    let x = -Math.floor(rand() * 400);
    while (x < 1024) {
      const len = 380 + Math.floor(rand() * 320);
      const l = 46 + rand() * 9;
      const base = hsl(28 + rand() * 6, 42 + rand() * 10, l);
      drawGrain(ctx, x, row * plankH, len, plankH, base, rand, { lines: 10 });
      ctx.fillStyle = "rgba(40, 22, 10, 0.55)";
      ctx.fillRect(x, row * plankH, 2, plankH); // 継ぎ目
      x += len;
    }
    ctx.fillStyle = "rgba(40, 22, 10, 0.6)";
    ctx.fillRect(0, row * plankH, 1024, 2);
  }
  return toTexture(c, { repeat });
}

/** 家具用の明るい木目 */
export function woodFurnitureTexture(hue = 30, light = 58, seed = 3) {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = rng(seed);
  drawGrain(ctx, 0, 0, 512, 512, hsl(hue, 38, light), rand, { lines: 30, dark: 0.12 });
  return toTexture(c);
}

/** オフホワイトの壁紙（細かい織り目） */
export function wallTexture(repeat, tint = [239, 233, 222]) {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = rng(11);
  ctx.fillStyle = `rgb(${tint.join(",")})`;
  ctx.fillRect(0, 0, 256, 256);
  const img = ctx.getImageData(0, 0, 256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 10;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "rgba(0,0,0,0.025)";
  for (let i = 0; i < 256; i += 4) {
    ctx.beginPath();
    ctx.moveTo(0, i + rand());
    ctx.lineTo(256, i + rand());
    ctx.stroke();
  }
  return toTexture(c, { repeat });
}

/** 天井（少しざらついた白） */
export function ceilingTexture(repeat) {
  return wallTexture(repeat, [244, 241, 235]);
}

/** 玄関タイル */
export function tileTexture(repeat) {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = rng(21);
  ctx.fillStyle = "#6f6a63";
  ctx.fillRect(0, 0, 512, 512);
  const n = 2;
  const s = 512 / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const l = 52 + rand() * 8;
      ctx.fillStyle = hsl(30, 8, l);
      ctx.fillRect(i * s + 4, j * s + 4, s - 8, s - 8);
      for (let k = 0; k < 900; k++) {
        ctx.fillStyle = `rgba(${rand() < 0.5 ? "0,0,0" : "255,255,255"},${rand() * 0.08})`;
        ctx.fillRect(i * s + 4 + rand() * (s - 8), j * s + 4 + rand() * (s - 8), 2, 2);
      }
    }
  }
  return toTexture(c, { repeat });
}

/** ラグ（織物＋縁取り） */
export function rugTexture() {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = rng(5);
  ctx.fillStyle = "#b9a68c";
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = "#8d6f55";
  ctx.fillRect(18, 18, 476, 476);
  ctx.fillStyle = "#c9b79d";
  ctx.fillRect(34, 34, 444, 444);
  ctx.strokeStyle = "rgba(141, 111, 85, 0.5)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    ctx.strokeRect(70 + i * 30, 70 + i * 30, 372 - i * 60, 372 - i * 60);
  }
  for (let k = 0; k < 9000; k++) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? "60,40,20" : "255,250,240"},${rand() * 0.08})`;
    ctx.fillRect(rand() * 512, rand() * 512, 2, 1);
  }
  return toTexture(c);
}

/** ファブリック（ソファ） */
export function fabricTexture(color = "#7d8f86") {
  const [c, ctx] = makeCanvas(128, 128);
  const rand = rng(9);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    ctx.fillStyle = `rgba(0,0,0,${0.03 + rand() * 0.04})`;
    ctx.fillRect(0, y, 128, 1);
  }
  for (let x = 0; x < 128; x += 2) {
    ctx.fillStyle = `rgba(255,255,255,${0.02 + rand() * 0.03})`;
    ctx.fillRect(x, 0, 1, 128);
  }
  return toTexture(c, { repeat: [3, 3] });
}

/** 段ボール（ガムテープ付き） */
export function cardboardTexture(seed = 1) {
  return memo(`cardboard:${seed}`, () => cardboardRaw(seed));
}
function cardboardRaw(seed) {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = rng(seed);
  ctx.fillStyle = hsl(32, 45, 52 + rand() * 6);
  ctx.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 2500; k++) {
    ctx.fillStyle = `rgba(90,55,20,${rand() * 0.08})`;
    ctx.fillRect(rand() * 256, rand() * 256, 1 + rand() * 3, 1);
  }
  ctx.fillStyle = "rgba(205, 180, 130, 0.9)"; // テープ
  ctx.fillRect(108, 0, 40, 256);
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.fillRect(110, 0, 4, 256);
  ctx.fillStyle = "rgba(60,35,15,0.5)";
  ctx.font = "bold 26px sans-serif";
  ctx.font = "bold 26px 'Noto Sans JP', sans-serif";
  ctx.fillText("FRAGILE", 20, 220);
  ctx.strokeStyle = "rgba(60,35,15,0.5)";
  ctx.strokeRect(16, 190, 92, 40);
  return toTexture(c);
}

/** 窓の外（夕方の街並み） */
export function outsideTexture() {
  return memo("outside", outsideRaw);
}
function outsideRaw() {
  const [c, ctx] = makeCanvas(1024, 512);
  const rand = rng(33);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#7fa8d6");
  g.addColorStop(0.5, "#bcd3ea");
  g.addColorStop(0.75, "#e3ecf2");
  g.addColorStop(1, "#d2d6d2");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);
  // 遠くの家並み
  for (let x = 0; x < 1024; ) {
    const w = 60 + rand() * 110;
    const h = 90 + rand() * 120;
    ctx.fillStyle = hsl(25, 12, 38 + rand() * 12);
    ctx.fillRect(x, 512 - h, w, h);
    ctx.beginPath();
    ctx.moveTo(x - 8, 512 - h);
    ctx.lineTo(x + w / 2, 512 - h - 30 - rand() * 20);
    ctx.lineTo(x + w + 8, 512 - h);
    ctx.fillStyle = hsl(10, 18, 30 + rand() * 8);
    ctx.fill();
    // 窓明かり
    for (let i = 0; i < 4; i++) {
      if (rand() < 0.5) {
        ctx.fillStyle = "rgba(255, 220, 150, 0.8)";
        ctx.fillRect(x + 10 + rand() * (w - 30), 512 - h + 20 + rand() * (h - 50), 12, 14);
      }
    }
    x += w + 10 + rand() * 30;
  }
  // 木々
  for (let i = 0; i < 9; i++) {
    const x = rand() * 1024;
    const r = 30 + rand() * 40;
    ctx.fillStyle = hsl(110, 20, 28 + rand() * 8);
    ctx.beginPath();
    ctx.arc(x, 470 - rand() * 40, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 塀
  ctx.fillStyle = "#8b8178";
  ctx.fillRect(0, 470, 1024, 42);
  return toTexture(c);
}

/** 窓ガラスのヒビ（透明背景） */
export function crackTexture() {
  return memo("crack", crackRaw);
}
function crackRaw() {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = rng(44);
  ctx.clearRect(0, 0, 512, 512);
  const cx = 300;
  const cy = 260;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineCap = "round";
  for (let i = 0; i < 16; i++) {
    let a = (i / 16) * Math.PI * 2 + rand() * 0.3;
    let x = cx;
    let y = cy;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const len = 120 + rand() * 260;
    for (let d = 0; d < len; d += 18) {
      a += (rand() - 0.5) * 0.5;
      x += Math.cos(a) * 18;
      y += Math.sin(a) * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let r = 30; r < 200; r += 40 + rand() * 30) {
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.35) {
      const rr = r + (rand() - 0.5) * 20;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  // 穴
  ctx.fillStyle = "rgba(20,20,30,0.55)";
  ctx.beginPath();
  ctx.moveTo(cx - 20, cy - 30);
  ctx.lineTo(cx + 35, cy - 10);
  ctx.lineTo(cx + 10, cy + 40);
  ctx.lineTo(cx - 30, cy + 15);
  ctx.closePath();
  ctx.fill();
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** 写真・絵（額縁の中身） */
export function pictureTexture(seed = 2) {
  return memo(`picture:${seed}`, () => pictureRaw(seed));
}
function pictureRaw(seed) {
  const [c, ctx] = makeCanvas(256, 192);
  const rand = rng(seed);
  const g = ctx.createLinearGradient(0, 0, 0, 192);
  g.addColorStop(0, "#9fc3d6");
  g.addColorStop(1, "#f0e2c4");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = "#6d8b6a";
  ctx.beginPath();
  ctx.moveTo(0, 150);
  ctx.quadraticCurveTo(80, 70 + rand() * 20, 150, 130);
  ctx.quadraticCurveTo(200, 100, 256, 140);
  ctx.lineTo(256, 192);
  ctx.lineTo(0, 192);
  ctx.fill();
  ctx.fillStyle = "#f6d27a";
  ctx.beginPath();
  ctx.arc(190, 50, 18, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(c);
}

/** 警告マーカー（！） */
export function warnMarkerTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.beginPath();
  ctx.arc(128, 128, 116, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 196, 61, 0.95)";
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.fillStyle = "#5a3200";
  ctx.font = "bold 170px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("!", 128, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 完了マーカー（✓） */
export function okMarkerTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.beginPath();
  ctx.arc(128, 128, 116, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(95, 177, 140, 0.95)";
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 26;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(72, 132);
  ctx.lineTo(112, 172);
  ctx.lineTo(186, 90);
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 床の移動マーカー（足あとリング） */
export function floorMarkerTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 30, 128, 128, 126);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.55, "rgba(140, 230, 200, 0.0)");
  g.addColorStop(0.72, "rgba(140, 230, 200, 0.95)");
  g.addColorStop(0.82, "rgba(255,255,255,1)");
  g.addColorStop(0.92, "rgba(140, 230, 200, 0.6)");
  g.addColorStop(1, "rgba(140, 230, 200, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // 矢印
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  ctx.moveTo(128, 70);
  ctx.lineTo(168, 120);
  ctx.lineTo(142, 120);
  ctx.lineTo(142, 175);
  ctx.lineTo(114, 175);
  ctx.lineTo(114, 120);
  ctx.lineTo(88, 120);
  ctx.closePath();
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** くもりガラス（玄関ドアのスリット） */
export function frostedTexture() {
  const [c, ctx] = makeCanvas(64, 256);
  const rand = rng(8);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#f4ead8");
  g.addColorStop(1, "#d9cdb8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  for (let k = 0; k < 800; k++) {
    ctx.fillStyle = `rgba(255,255,255,${rand() * 0.25})`;
    ctx.fillRect(rand() * 64, rand() * 256, 2, 2);
  }
  return toTexture(c);
}

/** アイテム・対策ポイントの浮かぶマーカー（SVGアイコン入りの丸） */
export function iconMarkerTexture(name, bg = "rgba(31, 78, 71, 0.95)") {
  return memo(`marker:${name}:${bg}`, () => {
    const [c, ctx] = makeCanvas(256, 256);
    const g = ctx.createRadialGradient(128, 128, 70, 128, 128, 128);
    g.addColorStop(0, "rgba(255,255,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.beginPath();
    ctx.arc(128, 128, 90, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
    drawIcon(ctx, name, 128, 128, 104, "#fff", 2.2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/* =========================================================
 * 高精細マテリアル用マップ（カラー＋バンプ＋ラフネス）
 * ========================================================= */
function grayTexture(canvas, repeat = [1, 1]) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
function noiseFill(ctx, w, h, rand, amount, size = 1) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y += size) {
    for (let x = 0; x < w; x += size) {
      const n = (rand() - 0.5) * amount;
      for (let yy = 0; yy < size; yy++) {
        for (let xx = 0; xx < size; xx++) {
          const i = ((y + yy) * w + (x + xx)) * 4;
          d[i] += n; d[i + 1] += n; d[i + 2] += n;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** フローリング：板ごとの色・木目・継ぎ目（目地）・ツヤのムラ */
export function floorMaps() {
  return memo("floor", () => {
    const S = 1024;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const [r, rx] = makeCanvas(S, S);
    const rand = rng(7);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    const plankH = 128;
    for (let row = 0; row < S / plankH; row++) {
      let x = -Math.floor(rand() * 420);
      while (x < S) {
        const len = 400 + Math.floor(rand() * 340);
        const l = 44 + rand() * 12;
        const base = hsl(27 + rand() * 7, 40 + rand() * 12, l);
        drawGrain(ctx, x, row * plankH, len, plankH, base, rand, { lines: 12, dark: 0.16 });
        // 木目をバンプにも少し
        bx.save();
        bx.globalAlpha = 0.25;
        drawGrain(bx, x, row * plankH, len, plankH, "#848484", rand, { lines: 12, dark: 0.35 });
        bx.restore();
        // 板ごとのツヤ（ラフネス）
        const rough = 95 + Math.floor(rand() * 60);
        rx.fillStyle = `rgb(${rough},${rough},${rough})`;
        rx.fillRect(x, row * plankH, len, plankH);
        // 継ぎ目（短辺）
        ctx.fillStyle = "rgba(35, 18, 8, 0.6)";
        ctx.fillRect(x, row * plankH, 2, plankH);
        bx.fillStyle = "#202020";
        bx.fillRect(x, row * plankH, 2, plankH);
        rx.fillStyle = "#e0e0e0";
        rx.fillRect(x, row * plankH, 2, plankH);
        x += len;
      }
      // 継ぎ目（長辺）
      ctx.fillStyle = "rgba(35, 18, 8, 0.65)";
      ctx.fillRect(0, row * plankH, S, 2);
      ctx.fillStyle = "rgba(255, 235, 210, 0.08)";
      ctx.fillRect(0, row * plankH + 2, S, 2);
      bx.fillStyle = "#1c1c1c";
      bx.fillRect(0, row * plankH, S, 3);
      rx.fillStyle = "#e6e6e6";
      rx.fillRect(0, row * plankH, S, 2);
    }
    noiseFill(rx, S, S, rand, 18, 4);
    return { map: toTexture(c), bumpMap: grayTexture(b), roughnessMap: grayTexture(r) };
  });
}

/** 壁紙：細かな織り目（クロス）の凹凸 */
export function wallMaps(tint = [239, 233, 222]) {
  return memo(`wall:${tint.join(",")}`, () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(11);
    ctx.fillStyle = `rgb(${tint.join(",")})`;
    ctx.fillRect(0, 0, S, S);
    noiseFill(ctx, S, S, rand, 7, 2);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    // 織り目（たて・よこの細い畝）
    for (let i = 0; i < S; i += 3) {
      bx.fillStyle = `rgba(0,0,0,${0.12 + rand() * 0.1})`;
      bx.fillRect(0, i + rand(), S, 1);
      bx.fillStyle = `rgba(255,255,255,${0.08 + rand() * 0.08})`;
      bx.fillRect(i + rand(), 0, 1, S);
    }
    // ランダムな小さな凹凸（エンボス）
    for (let k = 0; k < 2600; k++) {
      bx.fillStyle = rand() < 0.5 ? "rgba(0,0,0,0.18)" : "rgba(255,255,255,0.18)";
      bx.beginPath();
      bx.arc(rand() * S, rand() * S, 1 + rand() * 2.2, 0, Math.PI * 2);
      bx.fill();
    }
    ctx.strokeStyle = "rgba(0,0,0,0.02)";
    for (let i = 0; i < S; i += 3) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(S, i);
      ctx.stroke();
    }
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 家具の木目（カラー＋バンプ） */
export function woodMaps(hue = 30, light = 58, seed = 3) {
  return memo(`wood:${hue}:${light}:${seed}`, () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(seed);
    drawGrain(ctx, 0, 0, S, S, hsl(hue, 36, light), rand, { lines: 34, dark: 0.13 });
    const rand2 = rng(seed);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    drawGrain(bx, 0, 0, S, S, "#888888", rand2, { lines: 34, dark: 0.5 });
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 布地（平織り）のカラー＋バンプ */
export function fabricMaps(color = "#7d8f86", repeat = 4) {
  return memo(`fabric:${color}:${repeat}`, () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(9);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#7a7a7a";
    bx.fillRect(0, 0, S, S);
    const cell = 4;
    for (let y = 0; y < S; y += cell) {
      for (let x = 0; x < S; x += cell) {
        const over = ((x + y) / cell) % 2 === 0;
        bx.fillStyle = over ? "#b4b4b4" : "#505050";
        bx.fillRect(x, y, cell, cell);
        ctx.fillStyle = over ? `rgba(255,255,255,${0.04 + rand() * 0.04})` : `rgba(0,0,0,${0.05 + rand() * 0.05})`;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    // 糸のムラ
    for (let y = 0; y < S; y += 2) {
      ctx.fillStyle = `rgba(0,0,0,${rand() * 0.05})`;
      ctx.fillRect(0, y, S, 1);
    }
    noiseFill(ctx, S, S, rand, 8, 2);
    return { map: toTexture(c, { repeat: [repeat, repeat] }), bumpMap: grayTexture(b, [repeat, repeat]) };
  });
}

/** ラグ（織物）のカラー＋バンプ */
export function rugMaps() {
  return memo("rug", () => {
    const S = 1024;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(5);
    ctx.fillStyle = "#b5a48b";
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = "#7f6650";
    ctx.fillRect(34, 34, S - 68, S - 68);
    ctx.fillStyle = "#c8b89f";
    ctx.fillRect(64, 64, S - 128, S - 128);
    ctx.strokeStyle = "rgba(127, 102, 80, 0.45)";
    ctx.lineWidth = 5;
    for (let i = 0; i < 6; i++) ctx.strokeRect(140 + i * 60, 140 + i * 60, S - 280 - i * 120, S - 280 - i * 120);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 3) {
      for (let x = 0; x < S; x += 3) {
        const v = 100 + rand() * 80;
        bx.fillStyle = `rgb(${v},${v},${v})`;
        bx.fillRect(x, y, 3, 3);
      }
    }
    for (let k = 0; k < 16000; k++) {
      ctx.fillStyle = `rgba(${rand() < 0.5 ? "60,40,20" : "255,250,240"},${rand() * 0.07})`;
      ctx.fillRect(rand() * S, rand() * S, 3, 1.5);
    }
    // 房（ふさ）
    ctx.fillStyle = "#e9dfcc";
    for (let x = 0; x < S; x += 10) { ctx.fillRect(x, 0, 4, 22); ctx.fillRect(x, S - 22, 4, 22); }
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 玄関タイル（目地のくぼみ） */
export function tileMaps() {
  return memo("tile", () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const [r, rx] = makeCanvas(S, S);
    const rand = rng(21);
    ctx.fillStyle = "#5f5b55";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#202020";
    bx.fillRect(0, 0, S, S);
    rx.fillStyle = "#d0d0d0";
    rx.fillRect(0, 0, S, S);
    const n = 2;
    const cs = S / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = hsl(30, 7, 50 + rand() * 9);
        ctx.fillRect(i * cs + 5, j * cs + 5, cs - 10, cs - 10);
        bx.fillStyle = "#9a9a9a";
        bx.fillRect(i * cs + 5, j * cs + 5, cs - 10, cs - 10);
        rx.fillStyle = "#808080";
        rx.fillRect(i * cs + 5, j * cs + 5, cs - 10, cs - 10);
        for (let k = 0; k < 1400; k++) {
          ctx.fillStyle = `rgba(${rand() < 0.5 ? "0,0,0" : "255,255,255"},${rand() * 0.08})`;
          ctx.fillRect(i * cs + 5 + rand() * (cs - 10), j * cs + 5 + rand() * (cs - 10), 2, 2);
        }
      }
    }
    noiseFill(bx, S, S, rand, 16, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b), roughnessMap: grayTexture(r) };
  });
}

/** 本の背表紙（帯・タイトル線・落ち着いた色） */
const SPINE_COLORS = ["#7a3b2e", "#2f4f6f", "#b8902a", "#4c6b4a", "#d8cfc0", "#6f4f78", "#a6582f", "#30343a", "#8e2f3a", "#5f7f99", "#e1d3b1", "#3f5f5a"];
export function spineTexture(i) {
  return memo(`spine:${i % 24}`, () => {
    const [c, ctx] = makeCanvas(64, 256);
    const rand = rng(100 + i);
    const base = SPINE_COLORS[i % SPINE_COLORS.length];
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 64, 256);
    // 丸みの陰影
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, "rgba(0,0,0,0.28)");
    g.addColorStop(0.25, "rgba(255,255,255,0.08)");
    g.addColorStop(0.6, "rgba(255,255,255,0.02)");
    g.addColorStop(1, "rgba(0,0,0,0.3)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    const light = base === "#d8cfc0" || base === "#e1d3b1" || base === "#b8902a";
    const ink = light ? "rgba(40,30,20,0.75)" : "rgba(245,235,210,0.8)";
    // 上下の帯
    const style = Math.floor(rand() * 3);
    ctx.fillStyle = ink;
    if (style !== 2) {
      ctx.fillRect(0, 18, 64, 4);
      ctx.fillRect(0, 230, 64, 4);
    }
    if (style === 1) {
      ctx.fillRect(0, 26, 64, 2);
      ctx.fillRect(0, 222, 64, 2);
    }
    if (style === 2) {
      ctx.fillStyle = light ? "rgba(60,40,20,0.35)" : "rgba(0,0,0,0.3)";
      ctx.fillRect(0, 190, 64, 50);
    }
    // タイトル線（縦書き風）
    ctx.fillStyle = ink;
    const lines = 2 + Math.floor(rand() * 4);
    let y = 48 + rand() * 20;
    for (let k = 0; k < lines; k++) {
      const h = 10 + rand() * 14;
      ctx.fillRect(26, y, 12, h);
      y += h + 6;
    }
    ctx.fillRect(28, 200, 8, 6 + rand() * 8);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
}

/** 接地影（家具の足元のうっすらした影） */
export function contactShadowTexture() {
  return memo("contact", () => {
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
    g.addColorStop(0, "rgba(0,0,0,0.55)");
    g.addColorStop(0.55, "rgba(0,0,0,0.25)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    return t;
  });
}

/** 壁と床・天井の境目のアンビエントオクルージョン（縦グラデーション） */
export function aoStripTexture() {
  return memo("ao", () => {
    const [c, ctx] = makeCanvas(4, 128);
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, "rgba(0,0,0,0.42)");
    g.addColorStop(0.35, "rgba(0,0,0,0.14)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 128);
    return new THREE.CanvasTexture(c);
  });
}

/* 各ステージのテクスチャ生成から使う共通の道具（キャッシュ・乱数・Canvas・テクスチャ化） */
export { memo, rng, makeCanvas, toTexture, grayTexture, noiseFill, hsl };
