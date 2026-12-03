/* =========================================================
 * 完全避難チャレンジ編：プロシージャルテクスチャ（Canvas 生成＋memo キャッシュ。画像ファイルなし）
 *  畳・体育館の床（コートライン）・エレベーターの表示・非常用手動解錠パネル・自動ドアのステッカー・
 *  校門の表札・避難所受付の横断幕・マンションの銘板・夕方の街並み（外廊下から見える景色）
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import { memo, rng, makeCanvas, toTexture, grayTexture, noiseFill } from "../textures.js?v=20261207";
import { drawIcon } from "../icons.js?v=20261207";

const FONT = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", "Meiryo", sans-serif';
const font = (px, wt = 700) => `${wt} ${px}px ${FONT}`;

/** 文字・図柄入りのテクスチャ（看板・ラベル） */
export function signTex(key, draw, w = 512, h = 256) {
  return memo(`hn:${key}`, () => {
    const [c, ctx] = makeCanvas(w, h);
    draw(ctx, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h); // 古い Safari 向け
}

/** 畳（い草の目・縁） */
export function tatamiMaps() {
  return memo("hn:tatami", () => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(41);
    ctx.fillStyle = "#b8b276";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 4) {
      const l = 60 + rand() * 14;
      ctx.fillStyle = `hsl(${54 + rand() * 6}, 30%, ${l}%)`;
      ctx.fillRect(0, y, S, 2);
      bx.fillStyle = "#9a9a9a";
      bx.fillRect(0, y, S, 2);
      bx.fillStyle = "#606060";
      bx.fillRect(0, y + 2, S, 2);
    }
    noiseFill(ctx, S, S, rand, 10, 2);
    // 縁（へり）：濃い緑の帯
    ctx.fillStyle = "#2f4a35";
    ctx.fillRect(0, 0, 22, S);
    ctx.fillRect(S - 22, 0, 22, S);
    bx.fillStyle = "#b0b0b0";
    bx.fillRect(0, 0, 22, S);
    bx.fillRect(S - 22, 0, 22, S);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 体育館の床（明るい木目＋コートライン）。1枚で 4m 四方 */
export function gymFloorMaps() {
  return memo("hn:gymfloor", () => {
    const S = 1024;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(53);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    const w = 64;
    for (let x = 0; x < S; x += w) {
      let y = -Math.floor(rand() * 300);
      while (y < S) {
        const len = 300 + rand() * 400;
        ctx.fillStyle = `hsl(${32 + rand() * 6}, ${46 + rand() * 10}%, ${62 + rand() * 8}%)`;
        ctx.fillRect(x, y, w, len);
        ctx.fillStyle = "rgba(90, 50, 20, 0.08)";
        for (let k = 0; k < 6; k++) ctx.fillRect(x + rand() * w, y, 1, len);
        ctx.fillStyle = "rgba(60, 30, 10, 0.45)";
        ctx.fillRect(x, y, w, 2);
        bx.fillStyle = "#303030";
        bx.fillRect(x, y, w, 2);
        y += len;
      }
      ctx.fillStyle = "rgba(60, 30, 10, 0.35)";
      ctx.fillRect(x, 0, 2, S);
      bx.fillStyle = "#3a3a3a";
      bx.fillRect(x, 0, 2, S);
    }
    noiseFill(ctx, S, S, rand, 8, 2);
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** コートのライン（透過。床の上に重ねる） */
export function courtLineTexture() {
  return signTex("court", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(240, 240, 235, 0.92)";
    ctx.lineWidth = 7;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.beginPath();
    ctx.moveTo(10, h / 2);
    ctx.lineTo(w - 10, h / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(230, 90, 60, 0.9)";
    for (const y of [10, h - 10]) {
      ctx.beginPath();
      ctx.arc(w / 2, y, w * 0.32, y < h / 2 ? 0 : Math.PI, y < h / 2 ? Math.PI : Math.PI * 2);
      ctx.stroke();
    }
  }, 512, 1024);
}

/** エレベーターの階数表示・ボタン（点灯していて「使えそう」に見える） */
export function elevatorPanelTexture() {
  return signTex("elvpanel", (ctx, w, h) => {
    ctx.fillStyle = "#2a2e33";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0d1a12";
    rr(ctx, 20, 18, w - 40, 96, 10);
    ctx.fill();
    ctx.fillStyle = "#ffb43c";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(76);
    ctx.fillText("5", w / 2 + 18, 68);
    drawIcon(ctx, "down", w / 2 - 40, 68, 54, "#ffb43c", 3.4);
    for (const [y, name] of [[170, "up"], [250, "down"]]) {
      ctx.fillStyle = "#c9ccd0";
      ctx.beginPath();
      ctx.arc(w / 2, y, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = name === "down" ? "#ffcf6a" : "#8d939a";
      ctx.beginPath();
      ctx.arc(w / 2, y, 22, 0, Math.PI * 2);
      ctx.fill();
      drawIcon(ctx, name, w / 2, y, 26, "#3a3020", 3);
    }
  }, 128, 300);
}

/** 非常用手動解錠ボタンのパネル */
export function manualUnlockTexture() {
  return signTex("unlockpanel", (ctx, w, h) => {
    ctx.fillStyle = "#f3d22c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#c8221c";
    ctx.fillRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(40);
    ctx.fillText("非常用", w / 2, 52);
    ctx.font = font(46);
    ctx.fillText("手動解錠", w / 2, 108);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(w / 2, 196, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e8352c";
    ctx.beginPath();
    ctx.arc(w / 2, 196, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = font(22, 500);
    ctx.fillText("停電時はここを押す", w / 2, 274);
  }, 256, 300);
}

/** 自動ドアのステッカー */
export function autoDoorTexture() {
  return signTex("autodoor", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(30, 90, 160, 0.92)";
    rr(ctx, 6, 6, w - 12, h - 12, 18);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(40);
    ctx.fillText("自動ドア", w / 2, h / 2 - 16);
    ctx.font = font(22, 500);
    ctx.fillText("AUTO LOCK", w / 2, h / 2 + 26);
  }, 256, 128);
}

/** マンションの銘板 */
export function mansionPlateTexture() {
  return signTex("mansion", (ctx, w, h) => {
    ctx.fillStyle = "#3a3632";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#d9c59a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(64, 500);
    ctx.fillText("メゾン あおば台", w / 2, h * 0.44);
    ctx.font = font(26, 500);
    ctx.fillText("MAISON AOBADAI", w / 2, h * 0.78);
  }, 512, 160);
}

/** 校門の表札 */
export function schoolPlateTexture() {
  return signTex("schoolplate", (ctx, w, h) => {
    ctx.fillStyle = "#e9e4d6";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#7a705e";
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = "#2a2a2a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(30, 500);
    ctx.fillText("市立", w / 2, 50);
    ctx.font = font(64);
    ctx.fillText("あおば小学校", w / 2, 118);
    ctx.fillStyle = "#1d7a4a";
    ctx.font = font(28);
    ctx.fillText("指定避難所（体育館）", w / 2, 186);
  }, 512, 230);
}

/** 避難所受付の横断幕 */
export function safeZoneBannerTexture() {
  return signTex("safebanner", (ctx, w, h) => {
    ctx.fillStyle = "#1d7a4a";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    drawIcon(ctx, "flag", 90, h / 2, 96, "#fff", 2.6);
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = font(70);
    ctx.fillText("避難所 受付", 160, h * 0.4);
    ctx.fillStyle = "#ffe26b";
    ctx.font = font(52);
    ctx.fillText("SAFE ZONE", 164, h * 0.75);
  }, 640, 200);
}

/** 床の「SAFE ZONE」表示（透過） */
export function safeFloorTexture() {
  return signTex("safefloor", (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(40, 170, 100, 0.95)";
    ctx.lineWidth = 16;
    ctx.setLineDash([42, 22]);
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(40, 170, 100, 0.9)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(110);
    ctx.fillText("SAFE ZONE", w / 2, h / 2);
  }, 1024, 384);
}

/** 部屋の戸の番号札・階段の階数表示 */
export function floorNumTexture(text, bg = "#2c3a4a") {
  return signTex(`floornum:${text}:${bg}`, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(text.length > 3 ? 54 : 84);
    ctx.fillText(text, w / 2, h / 2 + 4);
  }, 256, 128);
}

/** 夕方の街並み（外廊下・窓の外に見える停電した街） */
export function cityTexture() {
  return memo("hn:city", () => {
    const [c, ctx] = makeCanvas(1024, 512);
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "#2b3a5c");
    g.addColorStop(0.45, "#8a6d78");
    g.addColorStop(0.62, "#e39a68");
    g.addColorStop(1, "#4b3f3a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
    const rand = rng(77);
    for (let layer = 0; layer < 2; layer++) {
      let x = -20;
      while (x < 1024) {
        const bw = 40 + rand() * 90;
        const bh = (layer ? 120 : 70) + rand() * (layer ? 170 : 120);
        const top = 512 - bh - (layer ? 0 : 60);
        ctx.fillStyle = layer ? `hsl(240, 10%, ${14 + rand() * 8}%)` : `hsl(250, 12%, ${30 + rand() * 8}%)`;
        ctx.fillRect(x, top, bw, bh + 60);
        if (layer) {
          // 停電：窓の明かりはほとんど消えている（ところどころ非常灯）
          for (let wy = top + 12; wy < 500; wy += 16) {
            for (let wx = x + 6; wx < x + bw - 8; wx += 12) {
              const r = rand();
              ctx.fillStyle = r < 0.015 ? "rgba(255, 210, 120, 0.85)" : "rgba(40, 46, 60, 0.9)";
              ctx.fillRect(wx, wy, 6, 8);
            }
          }
        }
        x += bw + (layer ? 4 : 10);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/** がれき・コンクリート片の質感 */
export function rubbleMaps() {
  return memo("hn:rubble", () => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const [b, bx] = makeCanvas(S, S);
    const rand = rng(91);
    ctx.fillStyle = "#8d8a84";
    ctx.fillRect(0, 0, S, S);
    bx.fillStyle = "#808080";
    bx.fillRect(0, 0, S, S);
    for (let k = 0; k < 500; k++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 1 + rand() * 5;
      const l = 40 + rand() * 30;
      ctx.fillStyle = `hsl(30, 5%, ${l}%)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bx.fillStyle = rand() < 0.5 ? "#a0a0a0" : "#505050";
      bx.beginPath();
      bx.arc(x, y, r, 0, Math.PI * 2);
      bx.fill();
    }
    return { map: toTexture(c), bumpMap: grayTexture(b) };
  });
}

/** 光の輪（懐中電灯の当たっている床など）用の柔らかい丸 */
export function glowTexture() {
  return memo("hn:glow", () => {
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}
