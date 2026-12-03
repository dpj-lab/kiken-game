/* =========================================================
 * 通学路編：屋外のプロシージャルテクスチャ（Canvas 生成＋memo キャッシュ。画像ファイルなし）
 *  アスファルト・歩道ブロック・ブロック塀（目地）・ひび・生垣・外壁・瓦・芝生・側溝のフタ・空・看板
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import { memo, rng, makeCanvas, toTexture, grayTexture, noiseFill, hsl } from "../textures.js?v=20261206";
import { drawIcon } from "../icons.js?v=20261206";

const FONT = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", "Meiryo", sans-serif';

/** アスファルト：骨材の粒・補修跡・わずかなひび（カラー＋バンプ） */
export function asphaltMaps() {
  return memo("ts:asphalt", () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(41);
    ctx.fillStyle = "#4b4c4e";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    for (let k = 0; k < 9000; k++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 0.6 + rand() * 1.8;
      const v = rand();
      ctx.fillStyle = v < 0.5 ? `rgba(20,20,22,${0.25 + rand() * 0.3})` : `rgba(170,168,160,${0.18 + rand() * 0.25})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bx.fillStyle = v < 0.5 ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)";
      bx.beginPath();
      bx.arc(x, y, r, 0, Math.PI * 2);
      bx.fill();
    }
    // 補修跡（色の違うパッチ）
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = `rgba(30,30,32,${0.18 + rand() * 0.1})`;
      ctx.fillRect(rand() * S, rand() * S, 60 + rand() * 120, 40 + rand() * 80);
    }
    noiseFill(ctx, S, S, rand, 10, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 通学路のグリーンベルト（路側帯の緑色塗装）：塗装のかすれ */
export function greenBeltMaps() {
  return memo("ts:greenbelt", () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const rand = rng(43);
    ctx.fillStyle = "#3f7d4c";
    ctx.fillRect(0, 0, S, S);
    for (let k = 0; k < 2600; k++) {
      ctx.fillStyle = rand() < 0.6 ? `rgba(30,32,34,${rand() * 0.45})` : `rgba(140,190,140,${rand() * 0.2})`;
      ctx.fillRect(rand() * S, rand() * S, 1 + rand() * 3, 1 + rand() * 3);
    }
    noiseFill(ctx, S, S, rand, 14, 2);
    return { map: toTexture(c) };
  });
}

/** 歩道ブロック（インターロッキング）：2色・目地のくぼみ */
export function paverMaps() {
  return memo("ts:paver", () => {
    const S = 512; // 1m 四方
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(47);
    ctx.fillStyle = "#6d6a66";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#303030";
    bx.fillRect(0, 0, S, S);
    const bw = S / 5;
    const bh = S / 10;
    for (let row = 0; row < 10; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < 6; col++) {
        const x = col * bw + off;
        const y = row * bh;
        const warm = rand() < 0.3;
        ctx.fillStyle = warm ? hsl(14, 22, 52 + rand() * 6) : hsl(30, 4, 60 + rand() * 8);
        ctx.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        bx.fillStyle = "#a0a0a0";
        bx.fillRect(x + 3, y + 3, bw - 6, bh - 6);
      }
    }
    for (let k = 0; k < 5000; k++) {
      ctx.fillStyle = `rgba(${rand() < 0.5 ? "0,0,0" : "255,255,255"},${rand() * 0.1})`;
      ctx.fillRect(rand() * S, rand() * S, 2, 2);
    }
    noiseFill(bx, S, S, rand, 20, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** コンクリートブロック塀（390×190mm・目地）。テクスチャ1枚＝0.8m×0.8m（4段×2個） */
export function blockWallMaps(tone = 0) {
  return memo(`ts:block:${tone}`, () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(53 + tone);
    ctx.fillStyle = "#b9b6ae";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#3a3a3a";
    bx.fillRect(0, 0, S, S);
    const bw = S / 2;
    const bh = S / 4;
    for (let row = 0; row < 4; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < 3; col++) {
        const x = col * bw + off;
        const y = row * bh;
        const l = 64 + rand() * 8 - tone * 6;
        ctx.fillStyle = hsl(40, 5, l);
        ctx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
        bx.fillStyle = "#9a9a9a";
        bx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
        // 雨だれ・汚れ
        const g = ctx.createLinearGradient(0, y, 0, y + bh);
        g.addColorStop(0, "rgba(60,55,45,0)");
        g.addColorStop(1, `rgba(60,55,45,${0.08 + rand() * 0.1})`);
        ctx.fillStyle = g;
        ctx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
      }
    }
    // 目地の陰
    ctx.fillStyle = "rgba(70,66,60,0.55)";
    for (let row = 0; row <= 4; row++) ctx.fillRect(0, row * bh - 3, S, 5);
    for (let k = 0; k < 7000; k++) {
      const v = rand();
      ctx.fillStyle = v < 0.5 ? `rgba(40,38,34,${rand() * 0.16})` : `rgba(240,236,228,${rand() * 0.12})`;
      ctx.fillRect(rand() * S, rand() * S, 2, 2);
      bx.fillStyle = v < 0.5 ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.25)";
      bx.fillRect(rand() * S, rand() * S, 2, 2);
    }
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 塀のひび（透過。ジグザグの割れ目） */
export function crackMap() {
  return memo("ts:crack", () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const rand = rng(59);
    ctx.lineCap = "round";
    const crack = (x, y, ang, len, w, depth) => {
      let cx = x;
      let cy = y;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let i = 0; i < len; i++) {
        ang += (rand() - 0.5) * 0.9;
        cx += Math.cos(ang) * 9;
        cy += Math.sin(ang) * 9;
        ctx.lineTo(cx, cy);
        if (depth > 0 && rand() < 0.08) crack(cx, cy, ang + (rand() < 0.5 ? 0.8 : -0.8), len * 0.4, w * 0.6, depth - 1);
      }
      ctx.strokeStyle = "rgba(25,22,18,0.95)";
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,250,240,0.25)";
      ctx.lineWidth = w * 0.35;
      ctx.stroke();
    };
    crack(80, 20, 1.2, 40, 5, 2);
    crack(330, 10, 1.7, 46, 6, 2);
    crack(470, 120, 2.4, 28, 4, 1);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/** 生垣（細かい葉の重なり）カラー＋バンプ */
export function hedgeMaps(trimmed = false) {
  return memo(`ts:hedge:${trimmed}`, () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(61);
    ctx.fillStyle = "#1f3a1f";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#404040";
    bx.fillRect(0, 0, S, S);
    const n = trimmed ? 5200 : 4200;
    for (let k = 0; k < n; k++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = (trimmed ? 4 : 5) + rand() * 6;
      const a = rand() * Math.PI;
      const l = 22 + rand() * 24;
      ctx.fillStyle = hsl(95 + rand() * 30, 40 + rand() * 20, l);
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.45, a, 0, Math.PI * 2);
      ctx.fill();
      const v = Math.floor(90 + (l - 22) * 5);
      bx.fillStyle = `rgb(${v},${v},${v})`;
      bx.beginPath();
      bx.ellipse(x, y, r, r * 0.45, a, 0, Math.PI * 2);
      bx.fill();
    }
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 外壁：サイディング（横張り）またはモルタル */
export function sidingMaps(color = [226, 219, 204], style = "siding") {
  return memo(`ts:siding:${color.join(",")}:${style}`, () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(67);
    ctx.fillStyle = `rgb(${color.join(",")})`;
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    if (style === "siding") {
      const h = S / 5; // 1m に5段
      for (let i = 0; i < 5; i++) {
        const g = ctx.createLinearGradient(0, i * h, 0, (i + 1) * h);
        g.addColorStop(0, "rgba(255,255,255,0.08)");
        g.addColorStop(1, "rgba(0,0,0,0.12)");
        ctx.fillStyle = g;
        ctx.fillRect(0, i * h, S, h);
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.fillRect(0, (i + 1) * h - 2, S, 2);
        bx.fillStyle = "#2a2a2a";
        bx.fillRect(0, (i + 1) * h - 3, S, 3);
        bx.fillStyle = "#9a9a9a";
        bx.fillRect(0, i * h, S, 4);
      }
    }
    noiseFill(ctx, S, S, rand, style === "siding" ? 6 : 12, 2);
    noiseFill(bx, S, S, rand, style === "siding" ? 10 : 30, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 和瓦（いぶし銀）の屋根：波の列 */
export function roofMaps(tint = "#4f5660") {
  return memo(`ts:roof:${tint}`, () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(71);
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    const cols = 8;
    const rows = 8;
    const w = S / cols;
    const h = S / rows;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const x = k * w;
        const y = r * h;
        const g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, "rgba(0,0,0,0.35)");
        g.addColorStop(0.5, "rgba(255,255,255,0.18)");
        g.addColorStop(1, "rgba(0,0,0,0.35)");
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        const gb = bx.createLinearGradient(x, 0, x + w, 0);
        gb.addColorStop(0, "#404040");
        gb.addColorStop(0.5, "#c0c0c0");
        gb.addColorStop(1, "#404040");
        bx.fillStyle = gb;
        bx.fillRect(x, y, w, h);
      }
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.fillRect(0, (r + 1) * h - 3, S, 3);
    }
    noiseFill(ctx, S, S, rand, 10, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 芝生 */
export function grassMaps() {
  return memo("ts:grass", () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(73);
    ctx.fillStyle = "#4d7a35";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#606060";
    bx.fillRect(0, 0, S, S);
    for (let k = 0; k < 16000; k++) {
      const x = rand() * S;
      const y = rand() * S;
      const l = 22 + rand() * 26;
      ctx.strokeStyle = hsl(85 + rand() * 25, 45, l);
      ctx.lineWidth = 1 + rand();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 6);
      ctx.stroke();
      const v = Math.floor(60 + l * 3);
      bx.strokeStyle = `rgb(${v},${v},${v})`;
      bx.beginPath();
      bx.moveTo(x, y);
      bx.lineTo(x, y - 4);
      bx.stroke();
    }
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 側溝のコンクリートのフタ（穴あき） */
export function drainCoverMaps() {
  return memo("ts:drain", () => {
    const S = 256; // 0.5m 四方
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(79);
    ctx.fillStyle = "#8f8c86";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#909090";
    bx.fillRect(0, 0, S, S);
    ctx.fillStyle = "rgba(40,38,34,0.7)";
    ctx.fillRect(0, 0, S, 4);
    ctx.fillRect(0, 0, 4, S);
    for (let i = 0; i < 4; i++) {
      const y = 50 + i * 48;
      ctx.fillStyle = "#1c1c1c";
      ctx.fillRect(70, y, 116, 14);
      bx.fillStyle = "#101010";
      bx.fillRect(70, y, 116, 14);
    }
    noiseFill(ctx, S, S, rand, 16, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 空（縦グラデーション）：dusk=夕方 / day=日中 */
export function skyTexture(mode) {
  return memo(`ts:sky:${mode}`, () => {
    const [c, ctx] = makeCanvas(8, 512);
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    if (mode === "dusk") {
      g.addColorStop(0, "#2b3a5c");
      g.addColorStop(0.32, "#6a6c8a");
      g.addColorStop(0.46, "#d99569");
      g.addColorStop(0.5, "#f0b27a");
      g.addColorStop(0.56, "#9c8a7a");
      g.addColorStop(1, "#4a4440");
    } else {
      g.addColorStop(0, "#5f95d6");
      g.addColorStop(0.4, "#a7c8ec");
      g.addColorStop(0.5, "#dfeaf3");
      g.addColorStop(0.56, "#c9cfcf");
      g.addColorStop(1, "#7d8078");
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 512);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/** 文字入りの看板（店名・公園の看板・A型看板・のぼり旗） */
export function signTexture(key, draw, w = 512, h = 256) {
  return memo(`ts:sign:${key}`, () => {
    const [c, ctx] = makeCanvas(w, h);
    draw(ctx, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
}

const font = (px, wt = 700) => `${wt} ${px}px ${FONT}`;

/** 「一時避難場所 さくら公園 EXIT」の看板 */
export function parkSignTexture() {
  return signTexture("park", (ctx, w, h) => {
    ctx.fillStyle = "#1d7a4a";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    // ピクトグラム風：人と矢印（線画アイコン）
    ctx.fillStyle = "#fff";
    ctx.fillRect(34, 40, 150, 176);
    drawIcon(ctx, "park", 109, 104, 96, "#1d7a4a", 2.4);
    drawIcon(ctx, "child", 109, 182, 52, "#1d7a4a", 2.6);
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.font = font(34);
    ctx.fillText("一時避難場所", 206, 64);
    ctx.font = font(58);
    ctx.fillText("さくら公園", 204, 130);
    ctx.fillStyle = "#ffe26b";
    ctx.font = font(44);
    ctx.fillText("EXIT", 206, 196);
    drawIcon(ctx, "right", 380, 196, 50, "#ffe26b", 3);
  }, 512, 256);
}

/** 店の看板（横長） */
export function shopSignTexture(text, bg, fg = "#fff", sub = "") {
  return signTexture(`shop:${text}:${bg}`, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(0, 0, w, 10);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(sub ? 66 : 76);
    ctx.fillText(text, w / 2, sub ? h * 0.42 : h / 2);
    if (sub) {
      ctx.font = font(30, 500);
      ctx.fillText(sub, w / 2, h * 0.8);
    }
  }, 512, 160);
}

/** A型看板（黒板風） */
export function aboardTexture(lines) {
  return signTexture(`aboard:${lines.join("/")}`, (ctx, w, h) => {
    ctx.fillStyle = "#6b4a2e";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#24332b";
    ctx.fillRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = "#f3efe2";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((t, i) => {
      ctx.font = font(i === 0 ? 46 : 36, i === 0 ? 700 : 500);
      ctx.fillText(t, w / 2, 70 + i * 62);
    });
  }, 256, 320);
}

/** のぼり旗（縦書き） */
export function noboriTexture(text, bg) {
  return signTexture(`nobori:${text}:${bg}`, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, 18);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(64);
    [...text].forEach((ch, i) => ctx.fillText(ch, w / 2, 70 + i * 74));
  }, 128, 512);
}

/** 自動販売機の正面（商品見本・ボタン・取り出し口） */
export function vendingTexture() {
  return signTexture("vending", (ctx, w, h) => {
    ctx.fillStyle = "#c9302c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e9eef2";
    ctx.fillRect(16, 20, w - 32, h * 0.46);
    const cols = ["#2d6bb3", "#e0a020", "#3a9a55", "#b5352f", "#f2f2f2", "#7a4f2a"];
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 6; k++) {
        const x = 28 + k * ((w - 56) / 6);
        const y = 34 + r * (h * 0.145);
        ctx.fillStyle = cols[(k + r * 2) % cols.length];
        ctx.fillRect(x + 4, y, (w - 56) / 6 - 10, h * 0.1);
        ctx.fillStyle = "#1b1b1b";
        ctx.fillRect(x + 6, y + h * 0.11, (w - 56) / 6 - 14, 6);
      }
    }
    ctx.fillStyle = "#1d1d1d";
    ctx.fillRect(w * 0.62, h * 0.55, w * 0.26, h * 0.12);
    ctx.fillStyle = "#3be07a";
    ctx.font = font(22);
    ctx.fillText("120", w * 0.66, h * 0.625);
    ctx.fillStyle = "#222";
    ctx.fillRect(w * 0.15, h * 0.82, w * 0.7, h * 0.1);
  }, 256, 512);
}

/** 店のシャッター／ガラス戸 */
export function shopFrontTexture(kind) {
  return signTexture(`front:${kind}`, (ctx, w, h) => {
    if (kind === "shutter") {
      ctx.fillStyle = "#a9adb0";
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(0, y, w, 2);
        ctx.fillStyle = "rgba(255,255,255,0.15)";
        ctx.fillRect(0, y + 2, w, 2);
      }
    } else {
      ctx.fillStyle = "#2b2f33";
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "rgba(200,220,230,0.5)");
      g.addColorStop(0.5, "rgba(120,140,150,0.25)");
      g.addColorStop(1, "rgba(220,200,170,0.45)");
      ctx.fillStyle = g;
      ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = "#2b2f33";
      ctx.fillRect(w / 2 - 4, 0, 8, h);
      ctx.fillRect(0, h * 0.62, w, 6);
      // 店内の棚の気配
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = `rgba(${150 + i * 12},${110 + i * 9},${70 + i * 5},0.35)`;
        ctx.fillRect(20 + i * 38, h * 0.3, 28, h * 0.3);
      }
    }
  }, 256, 256);
}

/** 家の窓（アルミサッシ・格子・カーテン） */
export function windowTexture(lit) {
  return signTexture(`window:${lit}`, (ctx, w, h) => {
    ctx.fillStyle = "#b8b4aa";
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (lit) {
      g.addColorStop(0, "#f6d7a2");
      g.addColorStop(1, "#d9a96a");
    } else {
      g.addColorStop(0, "#9fb4c2");
      g.addColorStop(1, "#56646e");
    }
    ctx.fillStyle = g;
    ctx.fillRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = lit ? "rgba(255,250,235,0.55)" : "rgba(235,232,222,0.6)";
    ctx.fillRect(14, 14, w * 0.22, h - 28);
    ctx.fillRect(w * 0.74, 14, w * 0.22, h - 28);
    ctx.fillStyle = "#8d8a82";
    ctx.fillRect(w / 2 - 4, 6, 8, h - 12);
  }, 256, 192);
}

/** 安全ルートの矢印（地面に貼る・緑）／危険の安全ライン（黄色） */
export function routeArrowTexture() {
  return signTexture("route", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(60, 200, 120, 0.9)";
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.05);
    ctx.lineTo(w * 0.9, h * 0.5);
    ctx.lineTo(w * 0.64, h * 0.5);
    ctx.lineTo(w * 0.64, h * 0.95);
    ctx.lineTo(w * 0.36, h * 0.95);
    ctx.lineTo(w * 0.36, h * 0.5);
    ctx.lineTo(w * 0.1, h * 0.5);
    ctx.closePath();
    ctx.fill();
  }, 128, 128);
}

/** 立入禁止テープ（黄と黒のしま） */
export function tapeTexture() {
  return signTexture("tape", (ctx, w, h) => {
    ctx.fillStyle = "#f2c230";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1b1b1b";
    for (let x = -h; x < w + h; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 16, h);
      ctx.lineTo(x + 16 + h, 0);
      ctx.lineTo(x + h, 0);
      ctx.closePath();
      ctx.fill();
    }
  }, 256, 32);
}

/** 路面標示「通学路」「止まれ」の文字（透過） */
export function roadTextTexture(text, color = "#f4f1e8") {
  return signTexture(`road:${text}`, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(Math.floor(h * 0.8 / Math.max(1, text.length)));
    [...text].forEach((ch, i) => ctx.fillText(ch, w / 2, h * 0.1 + (i + 0.5) * (h * 0.8 / text.length)));
  }, 128, 512);
}

/** 標識「危険 近づかない」（第2部の下見の目印） */
export function cautionTexture(text) {
  return signTexture(`caution:${text}`, (ctx, w, h) => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#c8402e";
    ctx.fillRect(0, 0, w, h * 0.34);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(46);
    ctx.fillText("注意", w / 2, h * 0.17);
    ctx.fillStyle = "#1d2a2c";
    ctx.font = font(34);
    const parts = text.split("/");
    parts.forEach((t, i) => ctx.fillText(t, w / 2, h * 0.5 + i * 46));
  }, 256, 256);
}
