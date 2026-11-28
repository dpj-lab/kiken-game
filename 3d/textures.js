/* =========================================================
 * 3D避難モード：プロシージャルテクスチャ（画像ファイル不要）
 * Canvas で木目・壁紙・タイルなどを描いて Three.js のテクスチャにする
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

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
  ctx.fillText("FRAGILE", 20, 220);
  ctx.strokeStyle = "rgba(60,35,15,0.5)";
  ctx.strokeRect(16, 190, 92, 40);
  return toTexture(c);
}

/** 窓の外（夕方の街並み） */
export function outsideTexture() {
  const [c, ctx] = makeCanvas(1024, 512);
  const rand = rng(33);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#6f8fb8");
  g.addColorStop(0.45, "#e7b98f");
  g.addColorStop(0.7, "#f3d3a4");
  g.addColorStop(1, "#c9a98a");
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

/** アイテム・対策ポイントの浮かぶマーカー（絵文字入りの丸） */
export function iconMarkerTexture(emoji, bg = "rgba(255, 211, 110, 0.95)") {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 60, 128, 128, 128);
  g.addColorStop(0, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.font = '104px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emoji, 128, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
