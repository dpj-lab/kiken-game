/* =========================================================
 * 全ステージ共通のUI（CLAUDE.md 4章）
 *  toast / guide / 上部UIの実高さ（CSS変数）/ 初回ヒント / 波紋 / 円ゲージ / ふりがな / ミニマップ / 方向ガイド
 *  HTML 側は 3d.html・tsugakuro.html と同じ id を使う（#toast3d, #guide, #exit-dir, #minimap, #gauge …）
 * ========================================================= */
import { svg } from "../icons.js?v=20261204";
import { tweens, ease } from "./engine.js?v=20261204";

const $ = (id) => document.getElementById(id);

/** {漢字|かんじ} → <ruby>、[[i:名前]] → SVG */
export function makeFuri(iconTokens) {
  return (s) => iconTokens(String(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, "<ruby>$1<rt>$2</rt></ruby>"));
}
/** ふりがな・アイコン記法を取りのぞいた素の文字列（ボタン・title 属性用） */
export function plain(s) {
  return String(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, "$1").replace(/\[\[i:[a-z]+\]\]\s*/g, "");
}
export const yen = (n) => n.toLocaleString("ja-JP");

export function createUI(furi) {
  const ui = { guide: $("guide"), toast: $("toast3d"), act: $("act"), actBtn: $("act-btn") };

  let toastTimer = 0;
  function toast(msg, good = false, ms = 2800) {
    const m = String(msg);
    ui.toast.innerHTML = (m.startsWith("[[i:") ? "" : svg(good ? "check" : "info")) + `<span>${furi(m)}</span>`;
    ui.toast.classList.toggle("is-good", good);
    ui.toast.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove("is-show"), ms);
  }

  /** HUD・方向ガイド・ガイドの実際の下端を CSS 変数へ（折り返しても重ならない） */
  function layoutVars() {
    const root = document.documentElement.style;
    const hud = $("hud");
    const hb = hud.hidden ? 0 : hud.getBoundingClientRect().bottom;
    root.setProperty("--hud-b", `${Math.round(hb || 56)}px`);
    const dir = $("exit-dir");
    const db = dir.hidden ? hb : dir.getBoundingClientRect().bottom;
    root.setProperty("--dir-b", `${Math.round(Math.max(db, hb))}px`);
    const gb = ui.guide.hidden ? db + 4 : ui.guide.getBoundingClientRect().bottom;
    root.setProperty("--guide-b", `${Math.round(Math.max(gb, db, hb))}px`);
  }

  let lastGuide = "";
  function guide(msg, warn = false) {
    const key = (msg || "") + warn;
    if (key === lastGuide) return;
    lastGuide = key;
    if (!msg) {
      ui.guide.hidden = true;
      layoutVars();
      return;
    }
    ui.guide.hidden = false;
    const m = String(msg);
    ui.guide.innerHTML = (m.startsWith("[[i:") ? "" : svg(warn ? "warn" : "route")) + `<span>${furi(m)}</span>`;
    ui.guide.classList.toggle("is-warn", warn);
    layoutVars();
  }
  guide.reset = () => { lastGuide = ""; };

  function showHints() {
    for (const id of ["hint-move", "hint-look"]) {
      $(id).hidden = false;
      $(id).classList.remove("is-out");
    }
  }
  function hideHints(which) {
    for (const id of which ? [which] : ["hint-move", "hint-look"]) {
      const el = $(id);
      if (el.hidden) continue;
      if (!which) { el.hidden = true; continue; }
      el.classList.add("is-out");
      setTimeout(() => { el.hidden = true; }, 500);
    }
  }

  function ripple(x, y, far = false) {
    const d = document.createElement("span");
    d.className = "ripple" + (far ? " is-far" : "");
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    $("ripples").appendChild(d);
    setTimeout(() => d.remove(), 650);
  }

  function flash(id) {
    const h = $(id);
    h.classList.remove("is-on");
    void h.offsetWidth;
    h.classList.add("is-on");
  }

  /**
   * 動作ゲージ（1タップで進む円ゲージ。この間も残り時間は減る）。
   * 移動の操作をすると中止。戻り値："done" | "cancelled" | "aborted"（ケガ・時間切れ・世界の作り直し）
   */
  async function runGauge(sec, label, { moveActive, alive }) {
    ui.act.hidden = false;
    $("act-info").hidden = true;
    ui.actBtn.hidden = true;
    $("gauge").hidden = false;
    $("gauge-label").innerHTML = furi(String(label).replace(/^((?:\[\[i:[a-z]+\]\])?)([\s\S]*)$/, "$1<span>$2</span>"));
    const arc = $("gauge-arc");
    const LEN = 138.2;
    arc.setAttribute("stroke-dashoffset", LEN);
    const startedMoving = moveActive();
    let cancelled = false;
    await new Promise((resolve) => {
      const tw = {
        t: 0, dur: Math.max(0.0001, sec), e: ease.linear, res: resolve, idle: true,
        fn: (k) => {
          arc.setAttribute("stroke-dashoffset", (LEN * (1 - k)).toFixed(1));
          if (moveActive() && (!startedMoving || tw.t > 0.25)) {
            cancelled = true;
            const i = tweens.indexOf(tw);
            if (i >= 0) tweens.splice(i, 1);
            resolve();
          }
        },
      };
      tweens.push(tw);
    });
    if (!alive()) return "aborted";
    $("gauge").hidden = true;
    ui.actBtn.hidden = false;
    if (cancelled) {
      toast("{動|うご}いたので{中止|ちゅうし}しました", false, 1500);
      return "cancelled";
    }
    return "done";
  }

  /** 方向ガイド（▲／◀／▶／▼ ＋ 目的地 ＋ 残り距離）。変化があったときだけ書き換える */
  let lastDir = "";
  function exitDir(show, arrow, labelHtml, dist) {
    const el = $("exit-dir");
    if (!show) {
      if (!el.hidden) { el.hidden = true; lastDir = ""; layoutVars(); }
      return;
    }
    const key = `${arrow}${dist}${labelHtml.length}`;
    if (key === lastDir) return;
    lastDir = key;
    const ar = `<span class="ed-arrow">${svg(arrow)}</span>`;
    const body = `<span>${labelHtml}</span> <small>あと${dist}m${arrow === "down" ? furi("（{後|うし}ろ）") : ""}</small>`;
    el.innerHTML = arrow === "right" ? `${body}${ar}` : `${ar}${body}`;
    el.dataset.dir = arrow;
    if (el.hidden) { el.hidden = false; layoutVars(); }
  }
  exitDir.reset = () => { lastDir = ""; };

  /** ふりがな ON／OFF（初期値 OFF・localStorage の kiken3d-furi に保存） */
  function setFuri(on) {
    document.documentElement.classList.toggle("furi-on", on);
    document.querySelectorAll(".furi-toggle").forEach((b) => {
      b.setAttribute("aria-checked", on ? "true" : "false");
      const st = b.querySelector(".ft-state");
      if (st) st.textContent = on ? "ON" : "OFF";
    });
    try { localStorage.setItem("kiken3d-furi", on ? "1" : "0"); } catch { /* 保存できない環境 */ }
    requestAnimationFrame(layoutVars);
  }
  document.querySelectorAll(".furi-toggle").forEach((b) =>
    b.addEventListener("click", () => setFuri(!document.documentElement.classList.contains("furi-on"))));
  setFuri(document.documentElement.classList.contains("furi-on"));

  return { ui, toast, guide, layoutVars, showHints, hideHints, ripple, flash, runGauge, exitDir, setFuri };
}

/** 方向（自分の向きに対して上・左・右・下） */
export function arrowFor(delta) {
  if (Math.abs(delta) < 0.45) return "up";
  if (Math.abs(delta) > 2.5) return "down";
  return delta > 0 ? "left" : "right";
}

/* ---------------------------------------------------------
 * ミニマップ（右上）。間取り・道の形はステージ側の drawBase で描く
 *  bounds: { x1, x2, z1, z2 }（ワールド座標。z1 が地図の上）
 * --------------------------------------------------------- */
export function createMinimap(cv, { bounds, maxPx = 150, minScale = 2.6, drawBase }) {
  const ctx = cv.getContext("2d");
  const W = bounds.x2 - bounds.x1;
  const H = bounds.z2 - bounds.z1;
  const map = { s: 4, w: 100, h: 100, pad: 6, top: 6 };
  const mx = (x) => map.pad + (x - bounds.x1) * map.s;
  const mz = (z) => map.top + (z - bounds.z1) * map.s;
  function size() {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const px = Math.max(70, Math.min(maxPx, vh * 0.26, vw * (vw < 560 ? 0.24 : 0.17)));
    const sc = Math.max(minScale * 0.5, px / Math.max(W, H));
    map.s = sc;
    map.w = Math.round(W * sc + map.pad * 2);
    map.h = Math.round(H * sc + map.top + map.pad);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = map.w * dpr;
    cv.height = map.h * dpr;
    cv.style.width = `${map.w}px`;
    cv.style.height = `${map.h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    document.documentElement.style.setProperty("--map-w", `${map.w}px`);
    document.documentElement.style.setProperty("--map-h", `${map.h}px`);
    document.body.classList.toggle("is-narrow", vw < 760);
  }
  function rect(x1, x2, z1, z2, stroke = true) {
    ctx.fillRect(mx(x1), mz(z1), (x2 - x1) * map.s, (z2 - z1) * map.s);
    if (stroke) ctx.strokeRect(mx(x1), mz(z1), (x2 - x1) * map.s, (z2 - z1) * map.s);
  }
  function background() {
    ctx.clearRect(0, 0, map.w, map.h);
    ctx.fillStyle = "rgba(28, 34, 32, 0.74)";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(0, 0, map.w, map.h, 10);
    else ctx.rect(0, 0, map.w, map.h); // 古い Safari 向け
    ctx.fill();
  }
  function playerArrow(x, z, yaw) {
    const r = Math.max(5, map.s * 1.1);
    ctx.save();
    ctx.translate(mx(x), mz(z));
    ctx.rotate(-yaw);
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.3);
    ctx.lineTo(r * 0.85, r * 0.8);
    ctx.lineTo(0, r * 0.35);
    ctx.lineTo(-r * 0.85, r * 0.8);
    ctx.closePath();
    ctx.fillStyle = "#ffd36e";
    ctx.fill();
    ctx.strokeStyle = "#5a3200";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
  function draw(player, extra) {
    if (cv.hidden) return;
    background();
    drawBase({ ctx, map, mx, mz, rect });
    if (extra) extra({ ctx, map, mx, mz, rect });
    playerArrow(player.x, player.z, player.yaw);
  }
  return { size, draw, mx, mz, map, ctx };
}
