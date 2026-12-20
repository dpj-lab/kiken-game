/* =========================================================
 * おうち編（リビング・廊下・玄関）の高精細テクスチャ（画像ファイルなし・Canvas で生成）
 *  - 共通の 3d/textures.js は「追加のみ」の決まりなので、おうち編専用の新しい絵はここに置く
 *  - どれも memo() でキャッシュし、起動時に1回だけ作る（パート切り替えでは作り直さない）
 *  - 木目・織り目は 1 画素ずつ計算した「帯（ストリップ）」を先に作り、板ごとに切り出して並べる（速い）
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import { memo, rng, makeCanvas, toTexture, grayTexture, hsl } from "../textures.js?v=20261222";

/* ---------- ノイズ（くり返しても継ぎ目が出ない値ノイズ） ---------- */
function makeNoise(seed) {
  const r = rng(seed);
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; vals[i] = r(); }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const h = (x, y) => vals[perm[perm[x & 255] + (y & 255)]];
  /** 0〜1。px・py を与えると、その周期で継ぎ目なくくり返す */
  return (x, y, px = 0, py = 0) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    let x0 = xi;
    let y0 = yi;
    let x1 = xi + 1;
    let y1 = yi + 1;
    if (px) { x0 = ((x0 % px) + px) % px; x1 = ((x1 % px) + px) % px; }
    if (py) { y0 = ((y0 % py) + py) % py; y1 = ((y1 % py) + py) % py; }
    const a = h(x0, y0);
    const b = h(x1, y0);
    const c = h(x0, y1);
    const d = h(x1, y1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
/** くり返し可能な fBm（period は格子の数） */
function fbm(n, x, y, period, oct = 4) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    s += n(x * f, y * f, period * f, period * f) * a;
    norm += a;
    a *= 0.5;
    f *= 2;
  }
  return s / norm;
}

/** ImageData を 1 画素ずつ埋める（fn は [r,g,b] か 0〜255 のグレー値を返す） */
function paint(ctx, w, h, fn) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  let i = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const v = fn(x, y);
      if (typeof v === "number") { d[i] = d[i + 1] = d[i + 2] = v; } else { d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; }
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/* ---------- 木目の帯（グレースケール：1.0＝そのまま、暗いほど木目が濃い） ---------- */
function grainStrip(w, h, seed, { type = "straight", ring = 7, pores = 0.5, contrast = 1 } = {}) {
  return memo(`ouchi:grain:${w}:${h}:${seed}:${type}:${ring}:${pores}:${contrast}`, () => {
    const [c, ctx] = makeCanvas(w, h);
    const n = makeNoise(seed);
    const n2 = makeNoise(seed + 77);
    const yc = h * (0.3 + 0.4 * n(seed * 0.37, 1.3));
    const A = 1 / (h * (2.2 + n(seed, 5.1) * 2));
    const xs = w * (0.2 + 0.6 * n(seed * 0.71, 9.2));
    paint(ctx, w, h, (x, y) => {
      const warp = (n(x * 0.0035, y * 0.018) - 0.5) * 2.4 + (n2(x * 0.02, y * 0.06) - 0.5) * 0.35;
      let f;
      if (type === "cathedral") {
        // 板目：入れ子の山形（たけのこ模様）
        const dy = y - yc;
        f = (dy * dy) * A * 3 + Math.abs(x - xs) / (ring * 9) + warp;
      } else {
        f = y / ring + warp;
      }
      const t = f - Math.floor(f);
      const late = Math.exp(-((t - 0.2) * (t - 0.2)) / 0.006); // 晩材の濃い線
      const early = 0.5 + 0.5 * Math.cos(t * 6.2832);
      // 導管（オークの細かい点々。木目の向きに長い）
      const p = n2(x * 0.22, y * 1.3);
      const pore = p > 0.78 ? (p - 0.78) * 4.5 * pores : 0;
      const mottle = n(x * 0.01 + 40, y * 0.04) - 0.5;
      const v = 1 - (0.2 * late + 0.06 * early + 0.18 * pore) * contrast + mottle * 0.08;
      return Math.max(0, Math.min(255, v * 238 + 17));
    });
    return c;
  });
}

/* =========================================================
 * フローリング（ナチュラルオーク・幅15cm・2.4m 四方で1枚）
 *   板は縦（テクスチャの v 方向＝部屋の奥行き方向）に並べる
 * ========================================================= */
export function oakFloorMaps() {
  return memo("ouchi:floor", () => {
    const S = 2048;
    const BS = 1024; // バンプは半分の解像度
    const PW = 128; // 板の幅（15cm）
    const strips = [];
    for (let k = 0; k < 8; k++) strips.push(grainStrip(1800, PW, 300 + k * 13, { type: k % 3 === 1 ? "cathedral" : "straight", ring: 5 + (k % 4) * 1.6 }));
    // 横向きに作ってから 90° 回して貼る
    const [hc, hx] = makeCanvas(S, S);
    const [hb, hbx] = makeCanvas(BS, BS);
    hbx.fillStyle = "#9a9a9a";
    hbx.fillRect(0, 0, BS, BS);
    const rand = rng(41);
    for (let row = 0; row < S / PW; row++) {
      const y = row * PW;
      let x = -Math.floor(rand() * 900);
      while (x < S) {
        const len = 760 + Math.floor(rand() * 760);
        const hue = 30 + rand() * 5;
        const sat = 34 + rand() * 10;
        const light = 51 + rand() * 8;
        hx.fillStyle = hsl(hue, sat, light);
        hx.fillRect(x, y, len, PW);
        const st = strips[Math.floor(rand() * strips.length)];
        const sx = Math.floor(rand() * (st.width - Math.min(len, st.width)));
        hx.save();
        hx.globalCompositeOperation = "multiply";
        if (rand() < 0.5) {
          hx.translate(x + len, y);
          hx.scale(-1, 1);
          hx.drawImage(st, sx, 0, Math.min(len, st.width), PW, 0, 0, len, PW);
        } else {
          hx.drawImage(st, sx, 0, Math.min(len, st.width), PW, x, y, len, PW);
        }
        hx.restore();
        // 板ごとのほんのりした明暗（両端が少し濃い）
        const g = hx.createLinearGradient(0, y, 0, y + PW);
        g.addColorStop(0, "rgba(60,35,15,0.10)");
        g.addColorStop(0.12, "rgba(60,35,15,0)");
        g.addColorStop(0.88, "rgba(255,240,220,0)");
        g.addColorStop(1, "rgba(60,35,15,0.08)");
        hx.fillStyle = g;
        hx.fillRect(x, y, len, PW);
        // 継ぎ目（短辺）
        hx.fillStyle = "rgba(48,28,14,0.55)";
        hx.fillRect(x, y, 2, PW);
        hx.fillStyle = "rgba(255,240,220,0.12)";
        hx.fillRect(x + 2, y, 1, PW);
        // バンプ（木目を少し・継ぎ目は深く）
        hbx.save();
        hbx.globalAlpha = 0.55;
        hbx.globalCompositeOperation = "multiply";
        hbx.drawImage(st, sx, 0, Math.min(len, st.width), PW, x / 2, y / 2, len / 2, PW / 2);
        hbx.restore();
        hbx.fillStyle = "#303030";
        hbx.fillRect(x / 2, y / 2, 1.5, PW / 2);
        x += len;
      }
      // 継ぎ目（長辺：細い面取りの溝）
      hx.fillStyle = "rgba(45,26,12,0.6)";
      hx.fillRect(0, y, S, 2);
      hx.fillStyle = "rgba(255,240,220,0.14)";
      hx.fillRect(0, y + 2, S, 1);
      hbx.fillStyle = "#2a2a2a";
      hbx.fillRect(0, y / 2, BS, 1.5);
    }
    const rot = (src, size) => {
      const [c, ctx] = makeCanvas(size, size);
      ctx.translate(size, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(src, 0, 0);
      return c;
    };
    const map = toTexture(rot(hc, S));
    map.anisotropy = 8;
    const bump = grayTexture(rot(hb, BS));
    bump.anisotropy = 8;
    return { map, bumpMap: bump };
  });
}

/* =========================================================
 * 家具の木（集成材・突板）。1枚＝横 2m × 縦 1m（repeat 0.5）。木目は横（u）方向
 *   木目の帯はすべての木で共有し（起動を速く）、色と並び順だけ変える
 * ========================================================= */
export function panelWoodMaps({ hue = 32, sat = 34, light = 58, seed = 5, boardW = 96, contrast = 1 } = {}) {
  return memo(`ouchi:wood:${hue}:${sat}:${light}:${seed}:${boardW}:${contrast}`, () => {
    // 2048 × 1024 の座標で描き、半分の解像度（1024 × 512・1m＝512px）に縮めて持つ
    //  （家具の木は近づいても十分な細かさ。6種類あるので、GPU のメモリと起動時間を節約する）
    const W = 2048;
    const H = 1024;
    const [c, ctx] = makeCanvas(W / 2, H / 2);
    const [b, bx] = makeCanvas(W / 4, H / 4);
    ctx.scale(0.5, 0.5);
    bx.scale(0.5, 0.5);
    bx.fillStyle = "#909090";
    bx.fillRect(0, 0, W / 2, H / 2);
    const rand = rng(seed);
    const strips = [];
    for (let k = 0; k < 5; k++) strips.push(grainStrip(W, 128, 500 + k, { type: k % 2 ? "cathedral" : "straight", ring: 5.5 + k * 0.9, pores: 0.3 }));
    for (let y = 0; y < H; y += boardW) {
      ctx.fillStyle = hsl(hue + (rand() - 0.5) * 3, sat + (rand() - 0.5) * 6, light + (rand() - 0.5) * 5);
      ctx.fillRect(0, y, W, boardW);
      const st = strips[Math.floor(rand() * strips.length)];
      const sy = Math.floor(rand() * (128 - boardW + 1));
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = Math.min(1, contrast);
      ctx.drawImage(st, 0, sy, W, boardW, 0, y, W, boardW);
      ctx.restore();
      bx.save();
      bx.globalAlpha = 0.6;
      bx.globalCompositeOperation = "multiply";
      bx.drawImage(st, 0, sy, W, boardW, 0, y / 2, W / 2, boardW / 2);
      bx.restore();
    }
    return { map: toTexture(c, { repeat: [0.5, 1] }), bumpMap: grayTexture(b, [0.5, 1]) };
  });
}

/* =========================================================
 * 壁紙（ビニールクロス：白・細かな石目調のエンボス）1m＝1枚
 * ========================================================= */
/** 壁紙の凹凸（色によらない共通の下地）。1回だけ作り、各色で使い回す（起動を速く・GPU のメモリも共有） */
function clothWallBase() {
  return memo("ouchi:wall:base", () => {
    const S = 512;
    const [b, bx] = makeCanvas(S, S);
    const n = makeNoise(11);
    const n2 = makeNoise(16);
    const bump = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        // 石目（粗）＋ 砂目（細）＋ ほんのり織り目
        const coarse = fbm(n, x / 32, y / 32, 16, 3);
        const fine = n2(x / 2.2, y / 2.2, S / 2.2 | 0, S / 2.2 | 0);
        const weave = 0.5 + 0.25 * Math.sin(x * 2.094) * Math.sin(y * 2.094);
        bump[y * S + x] = coarse * 0.55 + fine * 0.35 + weave * 0.1;
      }
    }
    paint(bx, S, S, (x, y) => 40 + bump[y * S + x] * 175);
    return { S, bump, bumpMap: grayTexture(b) };
  });
}
/** 下地の値 v（0〜1）から色を塗る（1画素ずつ配列を作らない速い版） */
function tintCanvas(S, vals, fn) {
  const [c, ctx] = makeCanvas(S, S);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const out = [0, 0, 0];
  for (let i = 0, k = 0; i < vals.length; i++, k += 4) {
    fn(vals[i], out, i);
    d[k] = out[0]; d[k + 1] = out[1]; d[k + 2] = out[2]; d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
export function clothWallMaps(tint = [238, 235, 228], seed = 11) {
  return memo(`ouchi:wall:${tint.join(",")}:${seed}`, () => {
    const base = clothWallBase();
    const c = tintCanvas(base.S, base.bump, (b, o) => {
      const v = (b - 0.5) * 7;
      o[0] = tint[0] + v; o[1] = tint[1] + v; o[2] = tint[2] + v;
    });
    // 凹凸は共通（clone は画像を共有するので、GPU には1回だけ送られる）
    return { map: toTexture(c), bumpMap: base.bumpMap.clone() };
  });
}

/* =========================================================
 * 布（リネン調の平織り：糸の太さのムラ＝スラブ）
 *   1枚＝repeat 分の1 m。色は CSS の色
 * ========================================================= */
/** 平織りの糸の形と明るさ（色によらない共通の下地）。1回だけ作り、各色で使い回す */
function linenBase() {
  return memo("ouchi:linen:base", () => {
    const S = 512;
    const P = 4; // 糸の間隔（画素）
    const N = S / P;
    const [b, bx] = makeCanvas(S, S);
    const n = makeNoise(9);
    const r = rng(9);
    const warpB = Array.from({ length: N }, () => 0.95 + r() * 0.1);
    const weftB = Array.from({ length: N }, () => 0.95 + r() * 0.1);
    const vals = new Float32Array(S * S);
    const lum = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = Math.floor(x / P);
        const j = Math.floor(y / P);
        const over = (i + j) & 1;
        const fx = (x % P + 0.5) / P;
        const fy = (y % P + 0.5) / P;
        // スラブ（糸に沿ったふくらみ）
        const slubW = n(i * 3.1, y / 9, N * 3.1 | 0, S / 9 | 0);
        const slubF = n(x / 9 + 50, j * 3.1, S / 9 | 0, N * 3.1 | 0);
        const pw = Math.sin(Math.PI * fx) * (0.75 + 0.5 * slubW);
        const pf = Math.sin(Math.PI * fy) * (0.75 + 0.5 * slubF);
        const v = over ? pw : pf;
        vals[y * S + x] = v;
        lum[y * S + x] = (over ? warpB[i] : weftB[j]) * (0.8 + 0.22 * v);
      }
    }
    paint(bx, S, S, (x, y) => 50 + vals[y * S + x] * 150);
    return { S, lum, bumpMap: grayTexture(b) };
  });
}
export function linenMaps(color = "#a49a8d", repeat = 3, seed = 9) {
  return memo(`ouchi:linen:${color}:${repeat}:${seed}`, () => {
    const base = linenBase();
    // Canvas は sRGB のまま塗る（THREE.Color は線形に直してしまうので、CSS の色を直接読む）
    const hex = parseInt(color.slice(1), 16);
    const col = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    const c = tintCanvas(base.S, base.lum, (k, o) => { o[0] = col[0] * k; o[1] = col[1] * k; o[2] = col[2] * k; });
    const bumpMap = base.bumpMap.clone(); // 画像は共通（GPU には1回だけ送られる）
    bumpMap.repeat.set(repeat, repeat);
    return { map: toTexture(c, { repeat: [repeat, repeat] }), bumpMap };
  });
}

/* =========================================================
 * ラグ（ウールのパイル・オフホワイト＋細い幾何学模様）。UV 0〜1 に1枚（2.0m × 1.4m）
 * ========================================================= */
export function rugPileMaps() {
  return memo("ouchi:rug", () => {
    const W = 1024;
    const H = 716;
    const [c, ctx] = makeCanvas(W, H);
    const [b, bx] = makeCanvas(W, H);
    // 模様（線画）
    const [m, mx] = makeCanvas(W, H);
    mx.fillStyle = "#000";
    mx.fillRect(0, 0, W, H);
    mx.strokeStyle = "#fff";
    mx.lineWidth = 7;
    mx.strokeRect(46, 46, W - 92, H - 92);
    mx.lineWidth = 3;
    mx.strokeRect(64, 64, W - 128, H - 128);
    mx.save();
    mx.beginPath();
    mx.rect(90, 90, W - 180, H - 180);
    mx.clip();
    mx.lineWidth = 3;
    const step = 86;
    for (let k = -H; k < W + H; k += step) {
      mx.beginPath(); mx.moveTo(k, 0); mx.lineTo(k + H, H); mx.stroke();
      mx.beginPath(); mx.moveTo(k + H, 0); mx.lineTo(k, H); mx.stroke();
    }
    mx.restore();
    const md = mx.getImageData(0, 0, W, H).data;
    const n = makeNoise(17);
    const n2 = makeNoise(23);
    const pile = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const tuft = n(x / 2.6, y / 2.6);
        const streak = n2(x / 14, y / 3);
        pile[y * W + x] = tuft * 0.7 + streak * 0.3;
      }
    }
    paint(bx, W, H, (x, y) => {
      const i = y * W + x;
      const line = md[i * 4] / 255;
      return 70 + pile[i] * 150 - line * 40;
    });
    paint(ctx, W, H, (x, y) => {
      const i = y * W + x;
      const line = md[i * 4] / 255;
      const k = 0.86 + pile[i] * 0.2;
      // 地：生成り、線：グレージュ
      const r = (228 - line * 70) * k;
      const g = (221 - line * 72) * k;
      const bl = (206 - line * 70) * k;
      return [r, g, bl];
    });
    const t = toTexture(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const bt = grayTexture(b);
    bt.wrapS = bt.wrapT = THREE.ClampToEdgeWrapping;
    return { map: t, bumpMap: bt };
  });
}

/* =========================================================
 * コンクリート（ベランダの床・手すり壁）1m＝1枚
 * ========================================================= */
/** 色の濃さによらない共通の下地（ムラ・バンプ）。1回だけ作って、各色で使い回す（起動を速く） */
function concreteBase() {
  return memo("ouchi:concrete:base", () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(256, 256);
    const n = makeNoise(61);
    const n2 = makeNoise(62);
    paint(ctx, S, S, (x, y) => 100 + (fbm(n, x / 48, y / 48, 10.666, 4) - 0.5) * 34 + (n2(x / 1.6, y / 1.6) - 0.5) * 12);
    paint(bx, 256, 256, (x, y) => 128 + (n2(x / 0.8, y / 0.8) - 0.5) * 90);
    return { canvas: c, bumpMap: grayTexture(b) };
  });
}
export function concreteMaps(tone = 168) {
  return memo(`ouchi:concrete:${tone}`, () => {
    const S = 512;
    const base = concreteBase();
    const [c, ctx] = makeCanvas(S, S);
    ctx.drawImage(base.canvas, 0, 0);
    // 下地（明るさ 100 前後）に色の差を足す（少しだけ暖かい灰色）
    const d = tone - 100;
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgb(${Math.max(0, d)},${Math.max(0, Math.round(d * 0.995 - 0.5))},${Math.max(0, Math.round(d * 0.98 - 2))})`;
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = "source-over";
    // 小さな気泡の穴
    const r = rng(63);
    for (let k = 0; k < 500; k++) {
      ctx.fillStyle = `rgba(60,60,58,${0.15 + r() * 0.25})`;
      ctx.beginPath();
      ctx.arc(r() * S, r() * S, 0.6 + r() * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    return { map: toTexture(c), bumpMap: base.bumpMap };
  });
}

/* =========================================================
 * 窓の外の景色（空・雲・遠くの街・電柱）。横長のパノラマ（2048 × 1024）
 *   地平線は v = 0.45 あたり（下から 45%）
 * ========================================================= */
export function skyPanorama() {
  return memo("ouchi:sky", () => {
    const W = 2048;
    const H = 1024;
    const [c, ctx] = makeCanvas(W, H);
    const r = rng(90);
    const hz = H * 0.55; // 地平線（上から）
    // 空
    const g = ctx.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, "#4f86c6");
    g.addColorStop(0.45, "#86b0dc");
    g.addColorStop(0.85, "#cfe1f0");
    g.addColorStop(1, "#e9eef0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 雲（やわらかい積雲）
    const cloud = (cx, cy, s) => {
      for (let k = 0; k < 22; k++) {
        const x = cx + (r() - 0.5) * s * 2.4;
        const y = cy + (r() - 0.6) * s * 0.55;
        const rad = s * (0.25 + r() * 0.35);
        const gg = ctx.createRadialGradient(x, y - rad * 0.2, 0, x, y, rad);
        gg.addColorStop(0, "rgba(255,255,255,0.85)");
        gg.addColorStop(0.6, "rgba(246,248,252,0.45)");
        gg.addColorStop(1, "rgba(220,230,244,0)");
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      // 雲の底の影
      const sh = ctx.createLinearGradient(0, cy, 0, cy + s * 0.4);
      sh.addColorStop(0, "rgba(150,170,195,0)");
      sh.addColorStop(1, "rgba(150,170,195,0.12)");
      ctx.fillStyle = sh;
      ctx.fillRect(cx - s * 1.4, cy, s * 2.8, s * 0.4);
    };
    for (let k = 0; k < 9; k++) cloud(r() * W, hz * (0.18 + r() * 0.5), 60 + r() * 90);
    // 遠くの街（かすんだ青灰色）
    const skyline = (base, hMin, hMax, col, winA) => {
      let x = -20;
      while (x < W) {
        const w = 30 + r() * 90;
        const h = hMin + r() * (hMax - hMin);
        ctx.fillStyle = col;
        ctx.fillRect(x, base - h, w, h + 400);
        if (winA > 0) {
          ctx.fillStyle = `rgba(255,255,255,${winA})`;
          for (let yy = base - h + 6; yy < base - 4; yy += 7) {
            for (let xx = x + 4; xx < x + w - 4; xx += 6) if (r() < 0.6) ctx.fillRect(xx, yy, 3, 3);
          }
        }
        x += w + r() * 8;
      }
    };
    skyline(hz + 4, 20, 70, "#b5c3d0", 0.12);
    skyline(hz + 14, 18, 60, "#a2b0bc", 0.1);
    // 中景：マンションと戸建て
    let x = -40;
    while (x < W) {
      const kind = r();
      const w = kind < 0.4 ? 160 + r() * 180 : 90 + r() * 80;
      const base = hz + 70 + r() * 20;
      if (kind < 0.4) {
        // マンション（白〜ベージュ・ベランダの横線・窓）
        const h = 140 + r() * 140;
        const tone = 200 + r() * 30;
        ctx.fillStyle = `rgb(${tone},${tone - 6},${tone - 16})`;
        ctx.fillRect(x, base - h, w, h + 400);
        ctx.fillStyle = "rgba(90,90,96,0.35)";
        for (let yy = base - h + 22; yy < base; yy += 26) ctx.fillRect(x, yy, w, 3);
        for (let yy = base - h + 8; yy < base - 6; yy += 26) {
          for (let xx = x + 8; xx < x + w - 16; xx += 26) {
            ctx.fillStyle = r() < 0.2 ? "rgba(255,236,200,0.55)" : "rgba(80,96,112,0.55)";
            ctx.fillRect(xx, yy, 16, 12);
          }
        }
        ctx.fillStyle = "rgba(0,0,0,0.08)";
        ctx.fillRect(x + w - 10, base - h, 10, h);
      } else {
        // 戸建て（三角屋根）
        const h = 60 + r() * 40;
        const tone = 185 + r() * 50;
        ctx.fillStyle = `rgb(${tone},${tone - 10},${tone - 24})`;
        ctx.fillRect(x, base - h, w, h + 400);
        ctx.fillStyle = r() < 0.5 ? "#4b4f58" : "#7a5040";
        ctx.beginPath();
        ctx.moveTo(x - 10, base - h);
        ctx.lineTo(x + w / 2, base - h - 34 - r() * 16);
        ctx.lineTo(x + w + 10, base - h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(70,86,100,0.6)";
        ctx.fillRect(x + 14, base - h + 18, 22, 18);
        ctx.fillRect(x + w - 36, base - h + 18, 22, 18);
      }
      x += w + 6 + r() * 40;
    }
    // 木々
    for (let k = 0; k < 26; k++) {
      const tx = r() * W;
      const ty = hz + 120 + r() * 40;
      const rad = 26 + r() * 40;
      for (let j = 0; j < 7; j++) {
        const gg = ctx.createRadialGradient(tx + (r() - 0.5) * rad, ty - rad * 0.4 + (r() - 0.5) * rad * 0.6, 0, tx, ty, rad * 1.1);
        const gr = 90 + r() * 30;
        gg.addColorStop(0, `rgb(${gr - 30},${gr + 30},${gr - 40})`);
        gg.addColorStop(1, `rgba(${gr - 50},${gr},${gr - 55},0)`);
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(tx + (r() - 0.5) * rad, ty + (r() - 0.5) * rad * 0.5, rad * (0.6 + r() * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 地面（道路・塀）
    ctx.fillStyle = "#9b958c";
    ctx.fillRect(0, hz + 150, W, H);
    ctx.fillStyle = "#b9b2a6";
    ctx.fillRect(0, hz + 150, W, 10);
    // 電柱と電線
    for (let k = 0; k < 4; k++) {
      const px = 200 + k * 520 + r() * 80;
      ctx.fillStyle = "#6d6a66";
      ctx.fillRect(px, hz - 210, 9, 400);
      ctx.fillRect(px - 26, hz - 190, 60, 5);
      ctx.fillRect(px - 18, hz - 168, 44, 4);
    }
    ctx.strokeStyle = "rgba(40,40,44,0.7)";
    ctx.lineWidth = 1.6;
    for (let w = 0; w < 3; w++) {
      ctx.beginPath();
      for (let k = 0; k <= 4; k++) {
        const px = -320 + k * 520;
        const py = hz - 188 + w * 22;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.quadraticCurveTo(px - 260, py + 34, px, py);
      }
      ctx.stroke();
    }
    const t = toTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/* =========================================================
 * 葉（ゴムの木：つややかな楕円の葉・葉脈）
 * ========================================================= */
export function leafTexture() {
  return memo("ouchi:leaf", () => {
    const [c, ctx] = makeCanvas(128, 256);
    const g = ctx.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, "#1f4a2b");
    g.addColorStop(0.5, "#2f6a3a");
    g.addColorStop(1, "#1d4528");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = "rgba(170,200,140,0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(64, 256);
    ctx.lineTo(64, 6);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(150,190,130,0.3)";
    for (let y = 30; y < 240; y += 14) {
      ctx.beginPath(); ctx.moveTo(64, y + 10); ctx.quadraticCurveTo(40, y + 2, 6, y - 10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(64, y + 10); ctx.quadraticCurveTo(88, y + 2, 122, y - 10); ctx.stroke();
    }
    return toTexture(c);
  });
}

/* =========================================================
 * 額の絵（重なる山なみと太陽の版画風）
 * ========================================================= */
export function artPrintTexture(seed = 1) {
  return memo(`ouchi:art:${seed}`, () => {
    const W = 512;
    const H = 360;
    const [c, ctx] = makeCanvas(W, H);
    const r = rng(seed * 31 + 7);
    const pal = seed % 2
      ? ["#efe6d6", "#d8c3a5", "#b9a389", "#7d8f8a", "#3f5560", "#c8734f"]
      : ["#eef0ea", "#cdd6cf", "#9fb3ad", "#6e8a86", "#2f4a55", "#d9a15a"];
    ctx.fillStyle = pal[0];
    ctx.fillRect(0, 0, W, H);
    // 太陽
    ctx.fillStyle = pal[5];
    ctx.beginPath();
    ctx.arc(W * (0.62 + r() * 0.15), H * 0.32, 34 + r() * 10, 0, Math.PI * 2);
    ctx.fill();
    // 山なみ（奥から手前へ）
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = pal[1 + k];
      ctx.beginPath();
      const base = H * (0.45 + k * 0.13);
      ctx.moveTo(0, H);
      ctx.lineTo(0, base);
      let ph = r() * 10;
      for (let x = 0; x <= W; x += 8) {
        const y = base - Math.sin(x * 0.012 + ph) * (24 - k * 3) - Math.sin(x * 0.031 + ph * 2) * 10;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    }
    // 紙の質感
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (r() - 0.5) * 10;
      d[i] += v; d[i + 1] += v; d[i + 2] += v;
    }
    ctx.putImageData(img, 0, 0);
    return toTexture(c);
  });
}

/* =========================================================
 * ベランダの隔て板（非常時は破って隣へ避難できる）
 * ========================================================= */
export function partitionTexture() {
  return memo("ouchi:partition", () => {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = "#e9e6df";
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = "rgba(0,0,0,0.08)";
    for (let i = 0; i < 512; i += 4) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke(); }
    ctx.fillStyle = "#fff";
    ctx.fillRect(56, 160, 400, 150);
    ctx.strokeStyle = "#c0392b";
    ctx.lineWidth = 6;
    ctx.strokeRect(56, 160, 400, 150);
    ctx.fillStyle = "#c0392b";
    ctx.textAlign = "center";
    ctx.font = "bold 34px 'Noto Sans JP', sans-serif";
    ctx.fillText("非常の際は、ここを破って", 256, 218);
    ctx.fillText("隣戸へ避難できます。", 256, 262);
    ctx.font = "bold 20px 'Noto Sans JP', sans-serif";
    ctx.fillStyle = "#555";
    ctx.fillText("ここに物を置かないでください", 256, 296);
    return toTexture(c);
  });
}

/* =========================================================
 * レースカーテン（細かな透かし模様。アルファ用のグレー）
 * ========================================================= */
export function laceTexture() {
  return memo("ouchi:lace", () => {
    const S = 128;
    const [c, ctx] = makeCanvas(S, S);
    const n = makeNoise(5);
    paint(ctx, S, S, (x, y) => {
      const v = 0.55 + 0.25 * Math.sin(x * 0.393) * Math.sin(y * 0.393) + (n(x / 6, y / 6, S / 6 | 0, S / 6 | 0) - 0.5) * 0.25;
      return Math.max(0, Math.min(255, v * 255));
    });
    const t = grayTexture(c, [6, 4]);
    return t;
  });
}

/* =========================================================
 * 天井照明（LED シーリングライト）の乳白カバー：中心が明るく、ふちにリング
 * ========================================================= */
export function ledCoverTexture() {
  return memo("ouchi:led", () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.7, "#fbf8f2");
    g.addColorStop(0.86, "#efe9df");
    g.addColorStop(0.9, "#d9d2c6");
    g.addColorStop(0.93, "#f6f2ea");
    g.addColorStop(1, "#e6e0d6");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const t = toTexture(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/* =========================================================
 * 床の光だまり用：窓から差し込む光の筋（加算合成の板に貼る縦グラデーション）
 * ========================================================= */
export function beamTexture() {
  return memo("ouchi:beam", () => {
    const [c, ctx] = makeCanvas(64, 256);
    const n = makeNoise(3);
    const img = ctx.createImageData(64, 256);
    const d = img.data;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 64; x++) {
        const fall = Math.pow(1 - y / 255, 1.2) * Math.min(1, y / 30);
        const side = Math.sin((x / 63) * Math.PI);
        const streak = 0.65 + 0.35 * n(x / 3, y / 60);
        const v = fall * side * streak;
        const i = (y * 64 + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = 255;
        d[i + 3] = Math.max(0, Math.min(255, v * 255));
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/* ふわっと光る点（ほこり・光の粒） */
export function softDotTexture() {
  return memo("ouchi:dot", () => {
    const [c, ctx] = makeCanvas(32, 32);
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  });
}

/* ガラスのきらめき（細い十字の光＋小さな芯）。割れたガラスの危険を暗い中でも知らせる */
export function glintTexture() {
  return memo("ouchi:glint", () => {
    const S = 64;
    const h = S / 2;
    const [c, ctx] = makeCanvas(S, S);
    ctx.globalCompositeOperation = "lighter";
    const ray = (ang, len, w, a) => {
      ctx.save();
      ctx.translate(h, h);
      ctx.rotate(ang);
      const g = ctx.createLinearGradient(-len, 0, len, 0);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.5, `rgba(255,255,255,${a})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(0, -w);
      ctx.lineTo(len, 0);
      ctx.lineTo(0, w);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    ray(0, h, 1.6, 0.95);
    ray(Math.PI / 2, h, 1.6, 0.95);
    ray(Math.PI / 4, h * 0.45, 1.1, 0.45);
    ray(-Math.PI / 4, h * 0.45, 1.1, 0.45);
    const g = ctx.createRadialGradient(h, h, 0, h, h, h * 0.32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return new THREE.CanvasTexture(c);
  });
}

/* 壁時計の文字盤（数字・目盛り） */
export function clockFaceTexture() {
  return memo("ouchi:clock", () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    ctx.fillStyle = "#f7f5f0";
    ctx.fillRect(0, 0, S, S);
    ctx.translate(S / 2, S / 2);
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const big = i % 5 === 0;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = big ? "#2b2b2e" : "#8a8a8e";
      ctx.fillRect(-(big ? 2.5 : 1), -118, big ? 5 : 2, big ? 16 : 8);
      ctx.restore();
    }
    ctx.fillStyle = "#2b2b2e";
    ctx.font = "500 30px 'Noto Sans JP', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const [t, a] of [["12", 0], ["3", 0.25], ["6", 0.5], ["9", 0.75]]) {
      const ang = a * Math.PI * 2;
      ctx.fillText(t, Math.sin(ang) * 82, -Math.cos(ang) * 82 + 1);
    }
    const t = toTexture(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/* 携帯ゲーム機の画面（明るい空と地面のゲーム画面ふう。光って目立つ） */
export function handheldScreenTexture() {
  return memo("ouchi:handheld", () => {
    const [c, ctx] = makeCanvas(128, 84);
    const g = ctx.createLinearGradient(0, 0, 0, 84);
    g.addColorStop(0, "#6fc8ff");
    g.addColorStop(0.65, "#bfe8ff");
    g.addColorStop(0.66, "#6cc56a");
    g.addColorStop(1, "#3e9a4c");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 84);
    ctx.fillStyle = "#fff";
    for (const [x, y, r] of [[30, 18, 8], [40, 16, 10], [52, 19, 7], [92, 26, 6], [100, 24, 8]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#f2b630";
    ctx.fillRect(58, 44, 10, 12);
    ctx.fillStyle = "#e0533d";
    ctx.fillRect(56, 40, 14, 5);
    ctx.fillStyle = "#8a5a2b";
    for (let x = 0; x < 128; x += 16) ctx.fillRect(x, 70, 14, 3);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}
