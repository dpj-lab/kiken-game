/* =========================================================
 * 保育室編：プロシージャルテクスチャ（Canvas 生成＋memo キャッシュ。画像ファイルなし）
 *  子ども用じゅうたん・防炎マット・カーテン（防炎ラベルの有無）・布団・ブラインド・ロッカーの名札・
 *  非常口サイン・園庭の看板・園庭の土・砂・ガラスの破片・こぼれた消毒液・炎・床の表示
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import { memo, rng, makeCanvas, toTexture, grayTexture, noiseFill } from "../textures.js?v=20261207";
import { drawIcon } from "../icons.js?v=20261207";

const FONT = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", "Meiryo", sans-serif';
const font = (px, wt = 700) => `${wt} ${px}px ${FONT}`;

/** 文字・図柄入りのテクスチャ（看板・ラベル） */
export function drawTexture(key, draw, w = 512, h = 256, { srgb = true, repeat = null } = {}) {
  return memo(`hk:${key}`, () => {
    const [c, ctx] = makeCanvas(w, h);
    draw(ctx, w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
    }
    return t;
  });
}

/** 角丸の四角（古い Safari 用の代替つき） */
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/* ---------------------------------------------------------
 * 床まわり
 * --------------------------------------------------------- */
/** 子ども用じゅうたん（防炎表示なし）：まるい模様と道のライン、織り目のバンプ */
export function kidsRugMaps() {
  return memo("hk:rug", () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(41);
    ctx.fillStyle = "#e9dcc2";
    ctx.fillRect(0, 0, S, S);
    // 縁取り
    ctx.fillStyle = "#d9824a";
    ctx.fillRect(0, 0, S, 22);
    ctx.fillRect(0, S - 22, S, 22);
    ctx.fillRect(0, 0, 22, S);
    ctx.fillRect(S - 22, 0, 22, S);
    // 道（遊べるじゅうたん）
    ctx.strokeStyle = "#8d9aa6";
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(60, 120);
    ctx.bezierCurveTo(220, 60, 300, 260, 452, 200);
    ctx.moveTo(140, 470);
    ctx.bezierCurveTo(180, 330, 330, 360, 400, 470);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 12]);
    ctx.beginPath();
    ctx.moveTo(60, 120);
    ctx.bezierCurveTo(220, 60, 300, 260, 452, 200);
    ctx.moveTo(140, 470);
    ctx.bezierCurveTo(180, 330, 330, 360, 400, 470);
    ctx.stroke();
    ctx.setLineDash([]);
    const cols = ["#e8b44a", "#6fb07a", "#5b8fc9", "#e07a6a", "#a685c9"];
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(50 + rand() * 410, 50 + rand() * 410, 14 + rand() * 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 織り目
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 3) {
      for (let x = (y / 3) % 2 ? 0 : 2; x < S; x += 4) {
        const v = 110 + rand() * 60;
        bx.fillStyle = `rgb(${v},${v},${v})`;
        bx.fillRect(x, y, 2, 2);
        ctx.fillStyle = `rgba(${rand() < 0.5 ? "60,40,20" : "255,250,240"},${0.05 + rand() * 0.06})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 防炎マット（ジョイントマット風・落ち着いた緑） */
export function frMatMaps() {
  return memo("hk:frmat", () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(5);
    const tiles = ["#a9c7a8", "#bcd3b5", "#9dbca0", "#b4cdb0"];
    bx.fillStyle = "#888";
    bx.fillRect(0, 0, S, S);
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = tiles[(i * 2 + j) % 4];
        ctx.fillRect(i * 128, j * 128, 128, 128);
      }
    }
    // ジョイントの凸凹
    ctx.strokeStyle = "rgba(60,90,60,0.35)";
    bx.strokeStyle = "#555";
    ctx.lineWidth = bx.lineWidth = 2;
    for (const k of [0, 128]) {
      for (const g of [ctx, bx]) {
        g.beginPath();
        for (let t = 0; t <= S; t += 32) {
          g.lineTo(k, t);
          g.lineTo(k + (t % 64 ? 6 : -6), t + 16);
        }
        g.stroke();
        g.beginPath();
        for (let t = 0; t <= S; t += 32) {
          g.lineTo(t, k);
          g.lineTo(t + 16, k + (t % 64 ? 6 : -6));
        }
        g.stroke();
      }
    }
    for (let k = 0; k < 3000; k++) {
      ctx.fillStyle = `rgba(255,255,255,${rand() * 0.05})`;
      ctx.fillRect(rand() * S, rand() * S, 1, 1);
    }
    noiseFill(bx, S, S, rand, 20, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 園庭の土（明るい砂まじりの土・小石） */
export function soilMaps() {
  return memo("hk:soil", () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(77);
    ctx.fillStyle = "#b49a78";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#7a7a7a";
    bx.fillRect(0, 0, S, S);
    for (let k = 0; k < 260; k++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 20 + rand() * 60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const d = rand() < 0.5;
      g.addColorStop(0, d ? "rgba(120,95,65,0.18)" : "rgba(220,200,170,0.16)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let k = 0; k < 2600; k++) {
      const x = rand() * S;
      const y = rand() * S;
      const s = 1 + rand() * 3;
      const v = 120 + rand() * 110;
      ctx.fillStyle = `rgb(${v},${v * 0.88},${v * 0.72})`;
      ctx.fillRect(x, y, s, s);
      bx.fillStyle = `rgb(${150 + rand() * 90},${150 + rand() * 90},${150 + rand() * 90})`;
      bx.fillRect(x, y, s, s);
    }
    noiseFill(ctx, S, S, rand, 14, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 砂場の砂 */
export function sandMaps() {
  return memo("hk:sand", () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(12);
    ctx.fillStyle = "#d8c49c";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    noiseFill(ctx, S, S, rand, 26, 1);
    noiseFill(bx, S, S, rand, 60, 1);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/* ---------------------------------------------------------
 * 布もの
 * --------------------------------------------------------- */
/** カーテン：plain＝防炎表示なし（星柄の明るい布）／fr＝防炎カーテン（落ち着いた無地＋織り目） */
export function curtainTexture(kind) {
  return drawTexture(`curtain:${kind}`, (ctx, w, h) => {
    const rand = rng(kind === "fr" ? 3 : 8);
    ctx.fillStyle = kind === "fr" ? "#cfdcc6" : "#f6e3a6";
    ctx.fillRect(0, 0, w, h);
    if (kind === "fr") {
      for (let y = 0; y < h; y += 2) {
        ctx.fillStyle = `rgba(70,100,70,${0.03 + rand() * 0.04})`;
        ctx.fillRect(0, y, w, 1);
      }
      for (let x = 0; x < w; x += 2) {
        ctx.fillStyle = `rgba(255,255,255,${0.03 + rand() * 0.04})`;
        ctx.fillRect(x, 0, 1, h);
      }
    } else {
      const cols = ["#f19a6a", "#7fb5e0", "#8cc98a", "#f2c84b"];
      for (let i = 0; i < 26; i++) {
        const x = (i % 6) * (w / 6) + (Math.floor(i / 6) % 2) * (w / 12) + 20;
        const y = Math.floor(i / 6) * (h / 4.4) + 30;
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? 7 : 16;
          const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
          ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      }
      for (let y = 0; y < h; y += 2) {
        ctx.fillStyle = `rgba(120,90,30,${0.02 + rand() * 0.03})`;
        ctx.fillRect(0, y, w, 1);
      }
    }
  }, 256, 512, { repeat: [1, 1] });
}

/** 防炎ラベル（一般的な表示の雰囲気。特定の登録番号は書かない） */
export function frLabelTexture() {
  return drawTexture("frlabel", (ctx, w, h) => {
    ctx.fillStyle = "#fffdf6";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#c8402e";
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#c8402e";
    ctx.beginPath();
    ctx.arc(w * 0.27, h * 0.5, h * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(48);
    ctx.fillText("防", w * 0.27, h * 0.36);
    ctx.fillText("炎", w * 0.27, h * 0.64);
    ctx.fillStyle = "#c8402e";
    ctx.font = font(54);
    ctx.fillText("防炎", w * 0.68, h * 0.4);
    ctx.font = font(22, 500);
    ctx.fillStyle = "#4a3a30";
    ctx.fillText("防炎物品", w * 0.68, h * 0.72);
  }, 256, 160);
}

/** 布団（パステルの水玉） */
export function futonTexture(color = "#f4c9cf", dot = "#ffffff") {
  return drawTexture(`futon:${color}`, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = dot;
    for (let y = 12; y < h; y += 26) {
      for (let x = (y / 26) % 2 ? 26 : 12; x < w; x += 28) {
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // ふっくらした陰影
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255,0.18)");
    g.addColorStop(0.5, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(0,0,0,0.12)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 256, 256, { repeat: [1, 1] });
}

/** ブラインド（横のスラット） */
export function blindTexture() {
  return drawTexture("blind", (ctx, w, h) => {
    ctx.fillStyle = "#e9e4d8";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      const g = ctx.createLinearGradient(0, y, 0, y + 16);
      g.addColorStop(0, "rgba(255,255,255,0.55)");
      g.addColorStop(0.6, "rgba(0,0,0,0.02)");
      g.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = g;
      ctx.fillRect(0, y, w, 16);
    }
    ctx.fillStyle = "rgba(120,110,95,0.6)";
    for (const x of [w * 0.2, w * 0.8]) ctx.fillRect(x - 1, 0, 2, h); // ラダーコード
  }, 256, 256);
}

/** 園児ロッカーの扉面（名札と動物のシール） */
export function lockerFrontTexture() {
  return drawTexture("lockerfront", (ctx, w, h) => {
    ctx.fillStyle = "#d9b98d";
    ctx.fillRect(0, 0, w, h);
    const names = ["あおい", "はると", "ゆい", "そうた", "めい", "りく", "こはる", "ゆうと"];
    const cols = ["#e07a6a", "#5b8fc9", "#6fb07a", "#e8b44a", "#a685c9", "#e07aa8", "#4fb3b0", "#d98d4a"];
    for (let r = 0; r < 2; r++) {
      for (let k = 0; k < 4; k++) {
        const x = 8 + k * (w - 16) / 4;
        const y = 8 + r * (h - 16) / 2;
        const cw = (w - 16) / 4 - 8;
        const ch = (h - 16) / 2 - 8;
        ctx.fillStyle = "#6a4a2c";
        ctx.fillRect(x, y, cw, ch);
        ctx.fillStyle = "#3b2a1a";
        ctx.fillRect(x + 6, y + 6, cw - 12, ch - 34);
        // かばん・タオルの気配
        ctx.fillStyle = cols[(r * 4 + k) % 8];
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x + 12, y + ch * 0.25, cw - 24, ch * 0.32);
        ctx.globalAlpha = 1;
        // 名札
        ctx.fillStyle = "#fff";
        rr(ctx, x + 6, y + ch - 26, cw - 12, 22, 6);
        ctx.fill();
        ctx.fillStyle = cols[(r * 4 + k) % 8];
        ctx.beginPath();
        ctx.arc(x + 18, y + ch - 15, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#333";
        ctx.font = font(15, 700);
        ctx.textBaseline = "middle";
        ctx.fillText(names[(r * 4 + k) % 8], x + 30, y + ch - 14);
      }
    }
  }, 512, 256);
}

/** 背表紙のならぶ絵本棚の面（表紙を見せる絵本ラック） */
export function bookFacesTexture() {
  return drawTexture("bookfaces", (ctx, w, h) => {
    const rand = rng(23);
    ctx.fillStyle = "#e8d6b6";
    ctx.fillRect(0, 0, w, h);
    const cols = ["#e07a6a", "#5b8fc9", "#6fb07a", "#e8b44a", "#a685c9", "#4fb3b0", "#f19a6a", "#7a9ad9"];
    for (let r = 0; r < 3; r++) {
      let x = 6;
      while (x < w - 30) {
        const bw = 44 + rand() * 30;
        const bh = h / 3 - 18 - rand() * 18;
        const y = r * (h / 3) + (h / 3 - bh) - 6;
        ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
        ctx.fillRect(x, y, bw, bh);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(x + bw / 2, y + bh * 0.45, Math.min(bw, bh) * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.fillRect(x + 6, y + 8, bw - 12, 5);
        x += bw + 4;
      }
      ctx.fillStyle = "#b08a5a";
      ctx.fillRect(0, (r + 1) * (h / 3) - 6, w, 6);
    }
  }, 512, 384);
}

/* ---------------------------------------------------------
 * 標示・看板
 * --------------------------------------------------------- */
/** 走る人（非常口マーク風のピクトグラム） */
function runner(ctx, x, y, s, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.arc(8, -36, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(2, -22); // 胴
  ctx.lineTo(-6, 4);
  ctx.moveTo(-6, 4); // 後ろ足
  ctx.lineTo(-22, 14);
  ctx.lineTo(-30, 30);
  ctx.moveTo(-6, 4); // 前足
  ctx.lineTo(10, 18);
  ctx.lineTo(8, 36);
  ctx.moveTo(0, -18); // 腕
  ctx.lineTo(18, -8);
  ctx.lineTo(28, -16);
  ctx.moveTo(0, -18);
  ctx.lineTo(-14, -10);
  ctx.lineTo(-24, -2);
  ctx.stroke();
  ctx.restore();
}

/** 非常口サイン（緑地に白：ドアと走る人＋文字） */
export function exitSignTexture() {
  return drawTexture("exitsign", (ctx, w, h) => {
    ctx.fillStyle = "#13a05a";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    ctx.fillRect(18, 16, 128, h - 32);
    ctx.fillStyle = "#13a05a";
    ctx.fillRect(30, 26, 104, h - 52); // ドアの中
    ctx.fillStyle = "#fff";
    ctx.fillRect(118, 26, 16, h - 52); // 開いた扉
    runner(ctx, 74, h / 2 + 2, 1.15, "#fff");
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = font(58);
    ctx.fillText("非常口", 168, h * 0.38);
    ctx.font = font(36);
    ctx.fillText("EXIT", 176, h * 0.76);
    drawIcon(ctx, "right", 330, h * 0.76, 40, "#fff", 3);
  }, 384, 160);
}

/** 園庭の看板（一時避難場所） */
export function gardenSignTexture() {
  return drawTexture("gardensign", (ctx, w, h) => {
    ctx.fillStyle = "#1d7a4a";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = "#fff";
    ctx.fillRect(34, 40, 150, 176);
    drawIcon(ctx, "garden", 109, 104, 96, "#1d7a4a", 2.4);
    drawIcon(ctx, "child", 109, 182, 52, "#1d7a4a", 2.6);
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.font = font(34);
    ctx.fillText("一時避難場所", 206, 64);
    ctx.font = font(64);
    ctx.fillText("園庭", 206, 132);
    ctx.fillStyle = "#ffe26b";
    ctx.font = font(44);
    ctx.fillText("EXIT", 206, 198);
    drawIcon(ctx, "right", 380, 198, 50, "#ffe26b", 3);
  }, 512, 256);
}

/** 横長の小さな表示（ラベル・シール・注意書き） */
export function plateTexture(text, bg, fg = "#fff", sub = "") {
  return drawTexture(`plate:${text}:${bg}`, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(sub ? 52 : 60);
    ctx.fillText(text, w / 2, sub ? h * 0.38 : h / 2);
    if (sub) {
      ctx.font = font(30, 500);
      ctx.fillText(sub, w / 2, h * 0.78);
    }
  }, 512, 160);
}

/** 床の表示「物を置かない」（黄と黒のしま枠） */
export function keepClearTexture() {
  return drawTexture("keepclear", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#f2c230";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1b1b1b";
    for (let x = -h; x < w + h; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 24, h);
      ctx.lineTo(x + 24 + h, 0);
      ctx.lineTo(x + h, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "rgba(245,242,232,0.96)";
    ctx.fillRect(26, 26, w - 52, h - 52);
    ctx.fillStyle = "#1d2a2c";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(64);
    ctx.fillText("避難経路", w / 2, h * 0.4);
    ctx.font = font(40);
    ctx.fillStyle = "#c8402e";
    ctx.fillText("物を置かない", w / 2, h * 0.68);
  }, 512, 256);
}

/** 消毒液のボトルのラベル */
export function bottleLabelTexture() {
  return drawTexture("bottle", (ctx, w, h) => {
    ctx.fillStyle = "#f4f7f8";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2f7fbf";
    ctx.fillRect(0, h * 0.18, w, h * 0.24);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(30);
    ctx.fillText("消毒液", w / 2, h * 0.3);
    ctx.fillStyle = "#c8402e";
    ctx.font = font(18);
    ctx.fillText("子どもの手の届かない所へ", w / 2, h * 0.62);
  }, 256, 128);
}

/* ---------------------------------------------------------
 * 災害の表現（ガラス・液体・炎・けむり・こげ跡）
 * --------------------------------------------------------- */
/** 床に散らばったガラスの破片（透過） */
export function shardsTexture() {
  return drawTexture("shards", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rand = rng(31);
    for (let k = 0; k < 220; k++) {
      const x = rand() * w;
      const y = rand() * h;
      const s = 3 + rand() * (rand() < 0.15 ? 26 : 10);
      ctx.fillStyle = `rgba(${215 + rand() * 40},${235 + rand() * 20},255,${0.35 + rand() * 0.45})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + s * (0.4 + rand()), y + s * (rand() - 0.3));
      ctx.lineTo(x + s * (rand() - 0.2), y + s * (0.5 + rand()));
      ctx.closePath();
      ctx.fill();
      if (rand() < 0.3) {
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }, 512, 512);
}

/** 割れた窓ガラスのひび（白い線・透過） */
export function glassCrackTexture() {
  return drawTexture("glasscrack", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rand = rng(17);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 2;
    for (const [cx, cy] of [[w * 0.35, h * 0.45], [w * 0.72, h * 0.3]]) {
      for (let i = 0; i < 12; i++) {
        let x = cx;
        let y = cy;
        const a0 = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          const a = a0 + (rand() - 0.5) * 0.6;
          x += Math.cos(a) * (20 + rand() * 40);
          y += Math.sin(a) * (20 + rand() * 40);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      for (let r = 26; r < 140; r += 34 + rand() * 20) {
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const rr2 = r * (0.85 + rand() * 0.3);
          ctx.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2);
        }
        ctx.stroke();
      }
    }
  }, 512, 512);
}

/** こぼれた消毒液（うすい水色の水たまり・透過） */
export function puddleTexture() {
  return drawTexture("puddle", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rand = rng(4);
    for (let k = 0; k < 7; k++) {
      const x = w * (0.25 + rand() * 0.5);
      const y = h * (0.25 + rand() * 0.5);
      const r = w * (0.12 + rand() * 0.18);
      const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
      g.addColorStop(0, "rgba(190,225,240,0.75)");
      g.addColorStop(0.8, "rgba(170,210,230,0.55)");
      g.addColorStop(1, "rgba(170,210,230,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.6 + rand() * 0.3), rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    for (let k = 0; k < 30; k++) ctx.fillRect(w * (0.3 + rand() * 0.4), h * (0.3 + rand() * 0.4), 3, 1.5);
  }, 256, 256);
}

/** 炎（スプライト用。中心が明るい縦長のゆらぎ） */
export function flameTexture() {
  return drawTexture("flame", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h * 0.72, 4, w / 2, h * 0.62, h * 0.48);
    g.addColorStop(0, "rgba(255,250,210,1)");
    g.addColorStop(0.25, "rgba(255,200,80,0.95)");
    g.addColorStop(0.55, "rgba(240,110,30,0.7)");
    g.addColorStop(1, "rgba(200,40,10,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w / 2, h * 0.04);
    ctx.bezierCurveTo(w * 0.78, h * 0.34, w * 0.98, h * 0.62, w * 0.78, h * 0.92);
    ctx.lineTo(w * 0.22, h * 0.92);
    ctx.bezierCurveTo(w * 0.02, h * 0.62, w * 0.24, h * 0.36, w / 2, h * 0.04);
    ctx.fill();
  }, 128, 256);
}

/** けむり（やわらかい灰色のかたまり） */
export function smokeTexture() {
  return drawTexture("smoke", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rand = rng(9);
    for (let k = 0; k < 7; k++) {
      const x = w * (0.3 + rand() * 0.4);
      const y = h * (0.3 + rand() * 0.4);
      const r = w * (0.2 + rand() * 0.18);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(60,58,56,0.55)");
      g.addColorStop(1, "rgba(60,58,56,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }, 128, 128);
}

/** こげ跡（カーテンの下・じゅうたん） */
export function scorchTexture() {
  return drawTexture("scorch", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rand = rng(6);
    for (let k = 0; k < 9; k++) {
      const x = w * (0.2 + rand() * 0.6);
      const y = h * (0.2 + rand() * 0.6);
      const r = w * (0.15 + rand() * 0.25);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(20,14,10,0.85)");
      g.addColorStop(0.6, "rgba(50,30,15,0.45)");
      g.addColorStop(1, "rgba(60,40,20,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }, 256, 256);
}

/** 子どもの絵（壁の掲示物）：seed ごとに違う絵 */
export function kidsDrawingTexture(seed) {
  return drawTexture(`drawing:${seed}`, (ctx, w, h) => {
    const rand = rng(seed * 13 + 1);
    ctx.fillStyle = ["#fff8e8", "#f1f7ff", "#fff1f4", "#f2fbef"][seed % 4];
    ctx.fillRect(0, 0, w, h);
    ctx.lineCap = "round";
    // 太陽
    ctx.fillStyle = "#f2b441";
    ctx.beginPath();
    ctx.arc(w * (0.2 + rand() * 0.6), h * 0.22, 18, 0, Math.PI * 2);
    ctx.fill();
    // 地面と家・人・花
    ctx.fillStyle = "#8cc98a";
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
    const cols = ["#e07a6a", "#5b8fc9", "#a685c9", "#e8b44a"];
    ctx.strokeStyle = cols[seed % 4];
    ctx.lineWidth = 6;
    const px = w * (0.25 + rand() * 0.5);
    ctx.beginPath();
    ctx.arc(px, h * 0.45, 12, 0, Math.PI * 2);
    ctx.moveTo(px, h * 0.5);
    ctx.lineTo(px, h * 0.66);
    ctx.lineTo(px - 12, h * 0.78);
    ctx.moveTo(px, h * 0.66);
    ctx.lineTo(px + 12, h * 0.78);
    ctx.moveTo(px - 16, h * 0.56);
    ctx.lineTo(px + 16, h * 0.56);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = cols[(seed + i) % 4];
      ctx.beginPath();
      ctx.arc(20 + rand() * (w - 40), h * 0.82 + rand() * 10, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 128, 128);
}

/** 避難経路図（廊下の掲示） */
export function routeMapTexture() {
  return drawTexture("routemap", (ctx, w, h) => {
    ctx.fillStyle = "#fbfaf5";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1d7a4a";
    ctx.fillRect(0, 0, w, 44);
    ctx.fillStyle = "#fff";
    ctx.font = font(28);
    ctx.textBaseline = "middle";
    ctx.fillText("避難経路図", 16, 23);
    ctx.strokeStyle = "#555";
    ctx.lineWidth = 4;
    ctx.strokeRect(30, 70, 120, 150);
    ctx.strokeRect(30, 220, 330, 50);
    ctx.fillStyle = "#cfe8d2";
    ctx.fillRect(366, 90, 120, 200);
    ctx.fillStyle = "#1d7a4a";
    ctx.font = font(22);
    ctx.fillText("園庭", 400, 190);
    ctx.fillStyle = "#333";
    ctx.font = font(18, 500);
    ctx.fillText("保育室", 56, 140);
    ctx.fillText("廊下", 160, 246);
    ctx.strokeStyle = "#13a05a";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(90, 120);
    ctx.lineTo(90, 245);
    ctx.lineTo(380, 245);
    ctx.stroke();
    drawIcon(ctx, "right", 380, 245, 34, "#13a05a", 3);
    ctx.fillStyle = "#c8402e";
    ctx.beginPath();
    ctx.arc(110, 170, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#333";
    ctx.font = font(16, 500);
    ctx.fillText("● 現在地", 30, 296);
  }, 512, 320);
}
