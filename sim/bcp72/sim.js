/* =========================================================
 * 保育所72時間シミュレーション：画面（見取り図のアニメーション・数字・時間軸・出来事）
 *  受講者は判断を選ばない。72時間を早送りで「見る」。
 *  出来事（水がなくなった・支援物資が届いた など）の時刻で自動的に止まり、講師が説明してから「続ける」。
 *  - 見取り図は Canvas に描く（子ども・職員・保護者・支援のトラックが動く）
 *  - 数字は model.js の計算結果を、その時刻で読むだけ（どこへ飛んでも同じ）
 *  - テスト用フック：window.__bcp
 * ========================================================= */
import { svg, injectSprite } from "../../3d/icons.js?v=20261207";
import { ENG, AGES, PRESENT, STOCK, STOCK_KEYS, SUPPLY, END_H, STAFF, SRC } from "./data.js?v=20261209";
import {
  clockOf, hourOf, darkness, isNight, KIDS, PARENTS, kidPlace, parentPlace, staffAt, carrying, stockAt,
  SIM, DT, ALL_EVENTS, SHORTAGES, summary, kidsByAge, needStaff,
} from "./model.js?v=20261209";

const furi = (s) => String(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, "<ruby>$1<rt>$2</rt></ruby>");
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* =========================================================
 * 見取り図（単位：見取り図の座標。横100 × 縦66）
 * ========================================================= */
const W = 100, H = 66;
const PLACES = {
  r0: { x: 4, y: 4, w: 14, h: 12, label: "0歳" },
  r1: { x: 18, y: 4, w: 14, h: 12, label: "1歳" },
  r2: { x: 32, y: 4, w: 14, h: 12, label: "2歳" },
  office: { x: 46, y: 4, w: 14, h: 12, label: "事務室" },
  hall: { x: 4, y: 20, w: 28, h: 14, label: "ホール" },
  kitchen: { x: 32, y: 20, w: 14, h: 14, label: "調理室" },
  entrance: { x: 46, y: 20, w: 14, h: 14, label: "玄関" },
  r3: { x: 66, y: 4, w: 15, h: 12, label: "3歳" },
  r4: { x: 81, y: 4, w: 15, h: 12, label: "4歳" },
  r5: { x: 66, y: 20, w: 15, h: 14, label: "5歳" },
  play2: { x: 81, y: 20, w: 15, h: 14, label: "遊戯室" },
  storage: { x: 4, y: 39, w: 10, h: 14, label: "備蓄倉庫" },
  yard: { x: 16, y: 38, w: 44, h: 16, label: "園庭" },
};
const SECOND = ["r3", "r4", "r5", "play2"];
/** 通り道（廊下・階段・園庭・門・道路）の点 */
const NODES = {
  c0: [11, 18], c1: [18, 18], c2: [25, 18], c3: [39, 18], c4: [53, 18], s1: [61, 18], s2: [65, 18], d3: [73.5, 18], d4: [88.5, 18],
  yh: [18, 37], ye: [53, 37], yc: [36, 46], ys: [15, 46], g: [57, 55], rg: [57, 60.5], rl: [-8, 60.5], rr: [108, 60.5],
};
const EDGES = [["c0", "c1"], ["c1", "c2"], ["c2", "c3"], ["c3", "c4"], ["c4", "s1"], ["s1", "s2"], ["s2", "d3"], ["d3", "d4"],
  ["c1", "yh"], ["c4", "ye"], ["yh", "yc"], ["ye", "yc"], ["yc", "ys"], ["ye", "g"], ["g", "rg"], ["rg", "rl"], ["rg", "rr"]];
const DOOR = { r0: "c0", r1: "c2", r2: "c3", office: "c4", hall: "c1", kitchen: "c3", entrance: "c4", r3: "d3", r4: "d4", r5: "d3", play2: "d4", storage: "ys", yard: "yc", gone: "rr", none: "rl" };

/* 最短の通り道（点が少ないので、全組み合わせを先に計算） */
const NEXT = (() => {
  const ids = Object.keys(NODES), n = ids.length, I = Object.fromEntries(ids.map((k, i) => [k, i]));
  const d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
  const nx = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => j));
  for (const [a, b] of EDGES) { const w = Math.hypot(NODES[a][0] - NODES[b][0], NODES[a][1] - NODES[b][1]); d[I[a]][I[b]] = d[I[b]][I[a]] = w; }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (d[i][k] + d[k][j] < d[i][j]) { d[i][j] = d[i][k] + d[k][j]; nx[i][j] = nx[i][k]; }
  return (a, b) => { const out = [a]; let i = I[a]; const j = I[b]; let guard = 0; while (i !== j && guard++ < 40) { i = nx[i][j]; out.push(ids[i]); } return out; };
})();

/** 場所の中の位置（u, v は 0〜1）。園庭はクラスごとに並ぶ */
function slotOf(place, u, v, age = -1) {
  if (place === "gone") return NODES.rr;
  if (place === "none") return NODES.rl;
  const r = PLACES[place];
  const pad = 2.2;
  if (place === "yard" && age >= 0) return [r.x + pad + ((age + 0.15 + u * 0.7) / 6) * (r.w - 2 * pad), r.y + pad + 1.5 + v * (r.h - 2 * pad - 1.5)];
  return [r.x + pad + u * (r.w - 2 * pad), r.y + pad + 2.2 + v * (r.h - 2 * pad - 2.2)];
}

/* =========================================================
 * 動くもの（子ども・職員・保護者）
 * ========================================================= */
function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const R = seeded(2026);
const AGENTS = [];
KIDS.forEach((k) => AGENTS.push({ kind: "kid", k, age: k.age, u: k.u, v: k.v, ph: R() * 6.28 }));
STAFF.forEach((s) => AGENTS.push({ kind: "staff", s, u: R(), v: R(), ph: R() * 6.28 }));
PARENTS.forEach((p) => AGENTS.push({ kind: "parent", p, u: 0.05 + R() * 0.45, v: R(), ph: 0 }));

function placeOf(a, h, st) {
  if (a.kind === "kid") return kidPlace(a.k, h);
  if (a.kind === "parent") return parentPlace(a.p, h);
  const b = st.byId[a.s.id];
  return b.place || "office";
}

/** 時刻 h の居場所へ向かわせる（snap なら瞬時に置く） */
function retarget(h, snap) {
  const st = staffAt(h);
  for (const a of AGENTS) {
    const place = placeOf(a, h, st);
    a.state = a.kind === "staff" ? st.byId[a.s.id].state : "";
    a.label = a.kind === "staff" ? st.byId[a.s.id].label || "" : "";
    if (snap || a.place === undefined) {
      a.place = place;
      [a.x, a.y] = slotOf(place, a.u, a.v, a.kind === "kid" && place === "yard" ? a.age : -1);
      a.path = [];
      a.hidden = place === "gone" || place === "none";
      continue;
    }
    if (place === a.place) continue;
    const from = a.place;
    a.place = place;
    if (from === "none" || (a.hidden && from === "gone")) { [a.x, a.y] = NODES.rl; a.hidden = false; }
    if (place === "none") { a.hidden = true; a.path = []; continue; }
    const route = NEXT(DOOR[from], DOOR[place]).map((n) => NODES[n].slice());
    const dest = slotOf(place, a.u, a.v, a.kind === "kid" && place === "yard" ? a.age : -1);
    a.path = [...route, dest];
    a.hidden = false;
  }
  return st;
}

function moveAgents(dt, speed) {
  const step = 11 * speed * dt;
  for (const a of AGENTS) {
    if (!a.path || !a.path.length) continue;
    let left = step;
    while (left > 0 && a.path.length) {
      const [tx, ty] = a.path[0];
      const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
      if (d <= left) { a.x = tx; a.y = ty; a.path.shift(); left -= d; }
      else { a.x += (dx / d) * left; a.y += (dy / d) * left; left = 0; }
    }
    if (!a.path.length && (a.place === "gone")) a.hidden = true;
  }
}

/* =========================================================
 * 状態と再生
 * ========================================================= */
const S = { h: 0, playing: false, speed: 1, autoStop: true, shown: -1, view: "intro", t: 0 };
/** 早送りの速さ（ゲーム内の時間 / 実際の1秒）。最初の1時間はゆっくり、夜は速く */
function rateAt(h) {
  if (h < 1) return 1 / 30;
  if (h < 9.5) return 1 / 6;
  if (h < 21.5) return 1 / 2.2;
  return 1 / 4;
}

let st = null;
function seek(h, { show = null } = {}) {
  S.h = clamp(h, 0, END_H);
  st = retarget(S.h, true);
  if (show !== null) showEvent(show); else hideEvent();
  updatePanel(true);
}

function play() {
  if (S.h >= END_H) return;
  S.playing = true;
  hideEvent();
  updateControls();
}
function pause() { S.playing = false; updateControls(); }
function toggle() { (S.playing ? pause : play)(); }

function eventIndexAfter(h) { return ALL_EVENTS.findIndex((e) => e.h > h + 1e-6); }
function next() {
  const i = S.shown >= 0 && Math.abs(ALL_EVENTS[S.shown].h - S.h) < 1e-6 ? S.shown + 1 : eventIndexAfter(S.h);
  if (i < 0 || i >= ALL_EVENTS.length) return;
  pause();
  jumpTo(i);
}
function prev() {
  let i = S.shown >= 0 && Math.abs(ALL_EVENTS[S.shown].h - S.h) < 1e-6 ? S.shown - 1 : -1;
  if (i < 0) { for (let j = ALL_EVENTS.length - 1; j >= 0; j--) if (ALL_EVENTS[j].h < S.h - 1e-6) { i = j; break; } }
  if (i < 0) i = 0;
  pause();
  jumpTo(i);
}
/** 出来事へ移る：少し前から歩かせると動きが見えるので、0.3時間前に置いてから進める */
function jumpTo(i) {
  const e = ALL_EVENTS[i];
  const pre = Math.max(0, e.h - (e.h < 1 ? 0.02 : 0.3));
  seek(pre);
  st = retarget(e.h, false);
  S.h = e.h;
  showEvent(i);
  updatePanel(true);
}

function setSpeed(n) {
  S.speed = n;
  document.querySelectorAll(".spd").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === n)));
}

/* ---------- 出来事のカード ---------- */
const KIND = { info: "ようす", warn: "注意", bad: "足りない", good: "よい知らせ", supply: "支援" };
function showEvent(i) {
  S.shown = i;
  const e = ALL_EVENTS[i];
  const card = $("callout");
  card.className = `callout card kind-${e.kind}`;
  $("co-kind").textContent = KIND[e.kind];
  $("co-clock").textContent = clockOf(e.h);
  $("co-title").textContent = e.title;
  $("co-body").innerHTML = `<span>${furi(e.body)}</span>`;
  $("co-point").innerHTML = `<span>${furi(e.point)}</span>`;
  $("co-count").textContent = `${i + 1} / ${ALL_EVENTS.length}`;
  const end = e.h >= END_H;
  $("co-go").hidden = end;
  $("co-result").hidden = !end;
  card.hidden = false;
  placeCallout(e);
  drawTimeline();
}
/** カードは、出来事の場所と重ならない角に置く（右上 → 左下 → 左上 → 右下の順に試す） */
function placeCallout(e) {
  const card = $("callout");
  if (getComputedStyle(card).position !== "absolute") return;
  const wrap = card.parentElement.getBoundingClientRect();
  const cw = card.offsetWidth, ch = card.offsetHeight, m = 12;
  const r = PLACES[e.at];
  const dpr = view.dpr || 1;
  const box = r ? { l: X(r.x) / dpr, t: Y(r.y) / dpr, r: X(r.x + r.w) / dpr, b: Y(r.y + r.h) / dpr } : null;
  const corners = [["right", "top"], ["left", "bottom"], ["left", "top"], ["right", "bottom"]];
  let pick = corners[0];
  for (const cn of corners) {
    const l = cn[0] === "left" ? m : wrap.width - cw - m, t = cn[1] === "top" ? m : wrap.height - ch - m;
    const hit = box && !(l + cw < box.l || l > box.r || t + ch < box.t || t > box.b);
    if (!hit) { pick = cn; break; }
  }
  card.style.left = pick[0] === "left" ? `${m}px` : "auto";
  card.style.right = pick[0] === "right" ? `${m}px` : "auto";
  card.style.top = pick[1] === "top" ? `${m}px` : "auto";
  card.style.bottom = pick[1] === "bottom" ? `${m}px` : "auto";
  card.dataset.corner = pick.join("-");
}
function hideEvent() {
  $("callout").hidden = true;
  if (S.shown >= 0 && Math.abs(ALL_EVENTS[S.shown].h - S.h) > 1e-6) S.shown = -1;
}

/* =========================================================
 * 描画：見取り図
 * ========================================================= */
const cv = $("map");
const ctx = cv.getContext("2d");
let view = { s: 1, ox: 0, oy: 0, w: 0, h: 0 };
const night = document.createElement("canvas");
const nctx = night.getContext("2d");

function resize() {
  const r = cv.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.max(1, Math.round(r.width * dpr));
  cv.height = Math.max(1, Math.round(r.height * dpr));
  cv.style.width = `${r.width}px`;
  cv.style.height = `${r.height}px`;
  night.width = cv.width; night.height = cv.height;
  const s = Math.min(cv.width / W, cv.height / H);
  view = { s, ox: (cv.width - W * s) / 2, oy: (cv.height - H * s) / 2, w: cv.width, h: cv.height, dpr };
  drawTimeline();
  for (const k of STOCK_KEYS) drawSpark(k);
  if (!$("callout").hidden && S.shown >= 0) placeCallout(ALL_EVENTS[S.shown]);
}
const X = (x) => view.ox + x * view.s;
const Y = (y) => view.oy + y * view.s;
const L = (n) => n * view.s;

function rr(c, x, y, w, h, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
}
function hatch(c, x, y, w, h) {
  c.save(); rr(c, x, y, w, h, L(0.8)); c.clip();
  c.strokeStyle = "rgba(117,128,125,0.22)"; c.lineWidth = L(0.35);
  for (let i = -h; i < w; i += L(1.6)) { c.beginPath(); c.moveTo(x + i, y + h); c.lineTo(x + i + h, y); c.stroke(); }
  c.restore();
}
function tag(c, text, x, y, bg, fg = "#fff", right = false) {
  c.font = `700 ${L(1.45)}px "Noto Sans JP", sans-serif`;
  const w = c.measureText(text).width + L(1.4);
  if (right) x -= w / view.s;
  rr(c, X(x), Y(y), w, L(2.3), L(1.15)); c.fillStyle = bg; c.fill();
  c.fillStyle = fg; c.textBaseline = "middle"; c.fillText(text, X(x) + L(0.7), Y(y) + L(1.2));
  return w / view.s;
}

const COL = { infant: "#14967F", child: "#E07A2E", staff: "#1E2E48", parent: "#4A57A6", rest: "#9AA3A0" };

function drawMap(time) {
  const c = ctx, h = S.h;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, view.w, view.h);
  // 揺れ
  if (h < 0.03 && S.view === "play") { const a = L(0.5) * (1 - h / 0.03); c.translate(Math.sin(time * 0.06) * a, Math.cos(time * 0.05) * a); }
  // 道路
  c.fillStyle = "#D9D6CE"; c.fillRect(X(-4), Y(57.5), L(W + 8), L(6));
  c.strokeStyle = "#fff"; c.setLineDash([L(2), L(2)]); c.lineWidth = L(0.3);
  c.beginPath(); c.moveTo(X(-4), Y(60.5)); c.lineTo(X(W + 4), Y(60.5)); c.stroke(); c.setLineDash([]);
  label(c, "道路", 1, 62.6, "#75807D", 1.5, "left");
  // 敷地
  rr(c, X(2), Y(2), L(60), L(54), L(1.4)); c.fillStyle = "#EFEDE6"; c.fill();
  // 門
  c.fillStyle = "#EFEDE6"; c.fillRect(X(54), Y(55), L(6), L(3));
  label(c, "門", 57, 57.2, "#75807D", 1.4, "center");
  // 1階・2階の建物
  for (const [x, y, w, hh, t] of [[3, 2.6, 58, 32.4, "1階"], [65, 2.6, 32, 32.4, "2階"]]) {
    rr(c, X(x), Y(y), L(w), L(hh), L(1.2)); c.fillStyle = "#FFFFFF"; c.fill();
    c.strokeStyle = "#CFCAC0"; c.lineWidth = L(0.3); c.stroke();
    label(c, t, x + 0.4, y - 0.7, "#44514F", 1.6, "left", 700);
  }
  // 階段（1階と2階をつなぐ）
  c.strokeStyle = "#BFB9AE"; c.lineWidth = L(0.4); c.setLineDash([L(0.8), L(0.8)]);
  c.beginPath(); c.moveTo(X(61), Y(18)); c.lineTo(X(65), Y(18)); c.stroke(); c.setLineDash([]);
  label(c, "階段", 63, 21.2, "#75807D", 1.3, "center");
  // 廊下
  c.fillStyle = "#F4F2EC"; c.fillRect(X(4), Y(16), L(56), L(4)); c.fillRect(X(66), Y(16), L(30), L(4));
  // 部屋
  const after1 = h >= 1;
  for (const [id, r] of Object.entries(PLACES)) {
    const yard = id === "yard";
    rr(c, X(r.x), Y(r.y), L(r.w), L(r.h), L(0.8));
    c.fillStyle = yard ? "#E4EEDC" : id === "storage" ? "#F1E9DA" : "#F8F7F3"; c.fill();
    c.strokeStyle = yard ? "#B9CDAA" : "#D8D3C8"; c.lineWidth = L(0.25); c.stroke();
    if (SECOND.includes(id) && after1) hatch(c, X(r.x), Y(r.y), L(r.w), L(r.h));
    label(c, r.label, r.x + 1, r.y + 1.9, "#44514F", 1.55, "left", 700);
  }
  // 部屋の状態
  const tr = (id, text, bg) => tag(c, text, PLACES[id].x + PLACES[id].w - 0.6, PLACES[id].y + 0.5, bg, "#fff", true);
  if (after1) SECOND.forEach((id) => tr(id, "使用中止", "#75807D"));
  if (h >= 0.01) tr("kitchen", "給食停止", "#75807D");
  if (isNight(h) && h > 1) tr("hall", "子どもが眠る", "#4A57A6");
  // 支援物資：玄関に積まれて通路がふさがる
  const boxes = h >= SUPPLY.h ? Math.floor(clamp((h - SUPPLY.h) / 0.8, 0, 1) * 12) : 0;
  if (boxes > 0) {
    const e = PLACES.entrance;
    for (let i = 0; i < boxes; i++) {
      const bx = e.x + 6.8 + (i % 4) * 1.7, by = e.y + 3.6 + Math.floor(i / 4) * 1.7;
      c.fillStyle = "#C9A46A"; c.fillRect(X(bx), Y(by), L(1.45), L(1.45));
      c.strokeStyle = "#9C7A43"; c.lineWidth = L(0.15); c.strokeRect(X(bx), Y(by), L(1.45), L(1.45));
    }
    rr(c, X(e.x), Y(e.y), L(e.w), L(e.h), L(0.8)); c.strokeStyle = "#C8402E"; c.lineWidth = L(0.45); c.stroke();
    tag(c, "物資で通路がふさがる", e.x + e.w - 0.6, e.y + e.h - 3.1, "#C8402E", "#fff", true);
  }
  // 備蓄倉庫：尽きた物の札
  const sk = stockAt(h);
  let ty = PLACES.storage.y + 3.4;
  for (const k of STOCK_KEYS) {
    if (sk[k].out) { tag(c, `${STOCK[k].label} 0`, PLACES.storage.x + 0.5, ty, "#C8402E"); ty += 2.6; }
  }
  // 出来事の場所を光らせる
  if (!$("callout").hidden && S.shown >= 0) {
    const r = PLACES[ALL_EVENTS[S.shown].at];
    if (r) {
      const p = 0.5 + 0.5 * Math.sin(time / 260);
      rr(c, X(r.x - 0.6), Y(r.y - 0.6), L(r.w + 1.2), L(r.h + 1.2), L(1.2));
      c.strokeStyle = `rgba(228,111,46,${0.45 + 0.45 * p})`; c.lineWidth = L(0.7); c.stroke();
    }
  }
  // トラック（支援物資）
  if (h >= SUPPLY.h - 0.4 && h <= SUPPLY.h + 1.4) {
    const t = h - (SUPPLY.h - 0.4);
    const x = t < 0.4 ? -14 + (t / 0.4) * 65 : t < 1.0 ? 51 : 51 + ((t - 1.0) / 0.4) * 70;
    rr(c, X(x), Y(58), L(11), L(4.6), L(0.7)); c.fillStyle = "#4A57A6"; c.fill();
    rr(c, X(x + 8.2), Y(58.4), L(2.4), L(3.8), L(0.5)); c.fillStyle = "#2F3A7A"; c.fill();
    label(c, "支援物資", x + 4, 60.6, "#fff", 1.4, "center", 700);
  }
  // 動くもの
  const nightNow = isNight(h) && h > 1;
  for (const a of AGENTS) {
    if (a.hidden) continue;
    const moving = a.path && a.path.length;
    let x = a.x, y = a.y;
    if (!moving && a.kind === "kid" && !nightNow && S.view === "play") { x += Math.sin(time / 900 + a.ph) * 0.35; y += Math.cos(time / 1100 + a.ph) * 0.25; }
    if (a.kind === "kid") {
      c.beginPath(); c.arc(X(x), Y(y), L(0.82), 0, Math.PI * 2);
      c.fillStyle = a.age <= 2 ? COL.infant : COL.child; c.globalAlpha = nightNow && !moving ? 0.75 : 1; c.fill();
      c.lineWidth = L(0.22); c.strokeStyle = "#fff"; c.stroke(); c.globalAlpha = 1;
    } else if (a.kind === "parent") {
      c.beginPath(); c.arc(X(x), Y(y), L(0.85), 0, Math.PI * 2);
      c.fillStyle = "#fff"; c.fill(); c.lineWidth = L(0.42); c.strokeStyle = COL.parent; c.stroke();
    } else {
      const rest = a.state === "rest";
      rr(c, X(x - 1.05), Y(y - 1.05), L(2.1), L(2.1), L(0.45));
      c.fillStyle = rest ? COL.rest : COL.staff; c.fill(); c.lineWidth = L(0.25); c.strokeStyle = "#fff"; c.stroke();
      if (rest) label(c, "z", x + 1.6, y - 0.8, "#75807D", 1.3, "center", 700);
      if (a.s.id === "cook1" && carrying(h) === "hall" && moving && sk.water.left > 0) {
        c.fillStyle = "#3B7DD8"; c.fillRect(X(x + 1.1), Y(y - 0.2), L(1.2), L(1.2));
      }
    }
  }
  // 夜（停電）：暗くし、起きている職員の懐中電灯だけ明るい
  const dk = darkness(h);
  if (dk > 0.01) {
    nctx.setTransform(1, 0, 0, 1, 0, 0);
    nctx.globalCompositeOperation = "source-over";
    nctx.clearRect(0, 0, view.w, view.h);
    nctx.fillStyle = `rgba(14,22,40,${0.5 * dk})`; nctx.fillRect(0, 0, view.w, view.h);
    nctx.globalCompositeOperation = "destination-out";
    for (const a of AGENTS) {
      if (a.hidden || a.kind !== "staff" || a.state === "rest" || a.place === "gone") continue;
      const g = nctx.createRadialGradient(X(a.x), Y(a.y), 0, X(a.x), Y(a.y), L(5.5));
      g.addColorStop(0, "rgba(0,0,0,0.75)"); g.addColorStop(1, "rgba(0,0,0,0)");
      nctx.fillStyle = g; nctx.beginPath(); nctx.arc(X(a.x), Y(a.y), L(5.5), 0, Math.PI * 2); nctx.fill();
    }
    c.drawImage(night, 0, 0);
  }
  // 凡例（右下）
  c.setTransform(1, 0, 0, 1, 0, 0);
  legend(c);
}

function label(c, text, x, y, color, size, align = "left", weight = 500) {
  c.font = `${weight} ${L(size)}px "Noto Sans JP", sans-serif`;
  c.fillStyle = color; c.textAlign = align; c.textBaseline = "alphabetic";
  c.fillText(text, X(x), Y(y));
  c.textAlign = "left";
}
function legend(c) {
  const x0 = 66, y0 = 39.5;
  rr(c, X(x0), Y(y0), L(30), L(15.5), L(1)); c.fillStyle = "rgba(255,255,255,0.92)"; c.fill();
  c.strokeStyle = "#E4E0D6"; c.lineWidth = L(0.2); c.stroke();
  label(c, "見かた", x0 + 1.2, y0 + 2.6, "#44514F", 1.4, "left", 700);
  const rows = [
    ["infant", "子ども（0〜2歳）"], ["child", "子ども（3〜5歳）"], ["staff", "職員（保育士など）"], ["rest", "職員（仮眠中）"], ["parent", "保護者（お迎え）"],
  ];
  rows.forEach(([k, t], i) => {
    const x = x0 + 2.2, y = y0 + 5 + i * 2.3;
    c.beginPath();
    if (k === "staff" || k === "rest") rr(c, X(x - 0.9), Y(y - 0.9), L(1.8), L(1.8), L(0.4));
    else c.arc(X(x), Y(y), L(0.8), 0, Math.PI * 2);
    if (k === "parent") { c.fillStyle = "#fff"; c.fill(); c.lineWidth = L(0.4); c.strokeStyle = COL.parent; c.stroke(); }
    else { c.fillStyle = COL[k]; c.fill(); }
    label(c, t, x + 1.8, y + 0.6, "#44514F", 1.35);
  });
}

/* =========================================================
 * 数字のパネル（右）
 * ========================================================= */
const LV = { ok: "十分", warn: "注意", bad: "不足" };
let lastPanel = -1;
function updatePanel(force) {
  if (!force && Math.abs(S.h - lastPanel) < 0.05) return;
  lastPanel = S.h;
  const h = S.h;
  $("clock").textContent = clockOf(h);
  $("daynight").textContent = darkness(h) > 0.5 ? "夜・停電" : "昼・停電";
  const s = st || staffAt(h);
  const kids = s.kids, total = kids.reduce((a, b) => a + b, 0);
  $("v-kids").textContent = total;
  $("v-kids-sub").textContent = `0〜2歳 ${kids[0] + kids[1] + kids[2]}・3〜5歳 ${kids[3] + kids[4] + kids[5]}`;
  const lvS = s.care >= s.need ? "ok" : "bad";
  setRow("row-care", lvS);
  $("v-care").textContent = s.care;
  $("v-care-sub").textContent = `配置基準で必要 ${s.need} 名`;
  $("v-staff").textContent = s.onsite;
  $("v-staff-sub").textContent = `仮眠 ${s.rest}・電話や受付 ${s.task}`;
  $("v-life").textContent = `電気 ×　水道 ${h >= 2.5 ? "×" : "○"}　電話 △`;
  const sk = stockAt(h);
  for (const k of STOCK_KEYS) {
    const o = sk[k];
    const lv = o.out ? "bad" : o.rate <= 0 ? "ok" : o.hours < 6 ? "bad" : o.hours < 24 ? "warn" : "ok";
    setRow(`row-${k}`, lv);
    $(`v-${k}`).textContent = Math.round(o.left);
    $(`v-${k}-sub`).textContent = o.out ? "なくなった" : o.rate <= 0 ? (k === "water" || k === "toilet") && h < 2.5 ? "水道が使える" : "使う人がいない" : `残り約${Math.floor(o.hours)}時間分`;
    drawSpark(k);
  }
  drawTimeline();
  updateControls();
}
function setRow(id, lv) {
  const r = $(id);
  r.classList.remove("lv-ok", "lv-warn", "lv-bad");
  r.classList.add(`lv-${lv}`);
  r.querySelector(".lv").textContent = LV[lv];
}

/** 小さな折れ線（その時刻までの残りの推移）。先の結果は見せない */
function drawSpark(k) {
  const c = $(`sp-${k}`);
  if (!c) return;
  const r = c.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
  const g = c.getContext("2d"), w = c.width, hh = c.height;
  g.clearRect(0, 0, w, hh);
  const ser = SIM.series[k];
  const max = Math.max(STOCK[k].amount, ...ser);
  const n = Math.round(S.h / DT);
  const px = (i) => (i * DT / END_H) * (w - 4 * dpr) + 2 * dpr;
  const py = (v) => hh - 3 * dpr - (v / max) * (hh - 6 * dpr);
  g.strokeStyle = "#E4E0D6"; g.lineWidth = dpr;
  g.beginPath(); g.moveTo(0, hh - 2.5 * dpr); g.lineTo(w, hh - 2.5 * dpr); g.stroke();
  if (n < 1) return;
  g.beginPath();
  for (let i = 0; i <= n; i++) { const x = px(i), y = py(ser[i]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
  g.strokeStyle = "#2E6B60"; g.lineWidth = 2 * dpr; g.lineJoin = "round"; g.lineCap = "round"; g.stroke();
  g.lineTo(px(n), hh - 2.5 * dpr); g.lineTo(px(0), hh - 2.5 * dpr); g.closePath();
  g.fillStyle = "rgba(46,107,96,0.10)"; g.fill();
  for (const ro of SIM.runouts) if (ro.key === k && ro.h <= S.h) {
    const i = Math.round(ro.h / DT);
    g.beginPath(); g.arc(px(i), py(0), 4 * dpr, 0, Math.PI * 2); g.fillStyle = "#C8402E"; g.fill();
    g.lineWidth = 2 * dpr; g.strokeStyle = "#fff"; g.stroke();
  }
  g.beginPath(); g.arc(px(n), py(ser[n]), 4 * dpr, 0, Math.PI * 2); g.fillStyle = "#2E6B60"; g.fill(); g.lineWidth = 2 * dpr; g.strokeStyle = "#fff"; g.stroke();
}

/* =========================================================
 * 時間軸（下）：日付・夜・出来事の印・いまの位置
 * ========================================================= */
const tl = $("timeline");
const tctx = tl.getContext("2d");
const TL = { pad: 14 };
function tlX(h) { const w = tl.width / (view.dpr || 1); return TL.pad + (h / END_H) * (w - TL.pad * 2); }
function drawTimeline() {
  const r = tl.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (tl.width !== Math.round(r.width * dpr) || tl.height !== Math.round(r.height * dpr)) { tl.width = Math.round(r.width * dpr); tl.height = Math.round(r.height * dpr); }
  const g = tctx, w = r.width, hh = r.height;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hh);
  const x = (h) => TL.pad + (h / END_H) * (w - TL.pad * 2);
  const barY = hh * 0.58, barH = Math.max(8, hh * 0.2);
  // 夜の帯
  for (let h = 0; h < END_H; h += DT * 4) {
    const d = darkness(h);
    if (d > 0.05) { g.fillStyle = `rgba(30,46,72,${0.16 * d})`; g.fillRect(x(h), barY - barH / 2, x(h + DT * 4) - x(h) + 0.5, barH); }
  }
  rr(g, x(0), barY - barH / 2, x(END_H) - x(0), barH, barH / 2);
  g.strokeStyle = "#D8D3C8"; g.lineWidth = 1; g.stroke();
  // 経過
  rr(g, x(0), barY - barH / 2, Math.max(barH, x(S.h) - x(0)), barH, barH / 2);
  g.fillStyle = "rgba(46,107,96,0.28)"; g.fill();
  // 日付の区切り（0:00）
  g.font = `700 ${Math.max(11, hh * 0.2)}px "Noto Sans JP", sans-serif`; g.textBaseline = "alphabetic";
  for (let d = 0; d < 4; d++) {
    const h0 = d === 0 ? 0 : 13.5 + (d - 1) * 24;
    g.fillStyle = "#75807D"; g.textAlign = "left";
    g.fillText(`${d + 1}日目`, x(h0) + 3, hh * 0.28);
    if (d) { g.fillStyle = "#CFCAC0"; g.fillRect(x(h0), hh * 0.08, 1, hh * 0.84); }
  }
  // 出来事の印
  ALL_EVENTS.forEach((e, i) => {
    const cx = x(e.h), cy = barY;
    const col = { info: "#75807D", warn: "#C98A12", bad: "#C8402E", good: "#2E6B60", supply: "#4A57A6" }[e.kind];
    const past = e.h <= S.h + 1e-6;
    g.beginPath(); g.arc(cx, cy, i === S.shown ? 7 : 5, 0, Math.PI * 2);
    g.fillStyle = past ? col : "#fff"; g.fill();
    g.lineWidth = 2; g.strokeStyle = past ? "#fff" : col; g.stroke();
  });
  // いまの位置
  const px = x(S.h);
  g.fillStyle = "#1E2E48"; g.fillRect(px - 1, hh * 0.32, 2, hh * 0.58);
  g.beginPath(); g.moveTo(px - 6, hh * 0.32); g.lineTo(px + 6, hh * 0.32); g.lineTo(px, hh * 0.32 + 7); g.closePath(); g.fill();
  g.textAlign = "left";
}
function timelineHit(clientX) {
  const r = tl.getBoundingClientRect();
  const x = clientX - r.left;
  const h = clamp(((x - TL.pad) / (r.width - TL.pad * 2)) * END_H, 0, END_H);
  let best = -1, bd = 9;
  ALL_EVENTS.forEach((e, i) => { const d = Math.abs(TL.pad + (e.h / END_H) * (r.width - TL.pad * 2) - x); if (d < bd) { bd = d; best = i; } });
  return { h, ev: best };
}

/* =========================================================
 * ツールチップ（折れ線・時間軸の上にマウスを置いたとき）
 * ========================================================= */
function tip(text, x, y) {
  const t = $("tip");
  if (!text) { t.hidden = true; return; }
  t.textContent = text; t.hidden = false;
  const r = t.getBoundingClientRect();
  t.style.left = `${clamp(x - r.width / 2, 6, innerWidth - r.width - 6)}px`;
  t.style.top = `${Math.max(6, y - r.height - 12)}px`;
}

/* =========================================================
 * ふりかえり（72時間後）
 * ========================================================= */
function showResult() {
  pause();
  const sm = summary();
  const rows = sm.runouts.map((r) => [r.h, `<tr class="lv-bad"><th>${clockOf(r.h)}</th><td>${r.label}がなくなった</td></tr>`]);
  sm.shortages.forEach((s) => rows.push([s.from, `<tr class="lv-warn"><th>${clockOf(s.from)}</th><td>保育士が足りない（${s.care}名／必要${s.need}名、${clockOf(s.to).replace(/^.日目 /, "")}まで）</td></tr>`]));
  rows.push([SUPPLY.h, `<tr class="lv-warn"><th>${clockOf(SUPPLY.h)}</th><td>支援物資が届いた。${SUPPLY.note}</td></tr>`]);
  rows.sort((a, b) => a[0] - b[0]);
  $("rs-rows").innerHTML = rows.map((r) => r[1]).join("");
  const ok = STOCK_KEYS.filter((k) => !sm.runouts.some((r) => r.key === k)).map((k) => STOCK[k].label);
  $("rs-ok").textContent = ok.length ? `72時間もったもの：${ok.join("・")}` : "";
  $("result-screen").hidden = false;
  $("result-screen").scrollTop = 0;
  S.view = "result";
}
function hideResult() { $("result-screen").hidden = true; S.view = "play"; }

/* =========================================================
 * 操作
 * ========================================================= */
function updateControls() {
  const b = $("btn-play");
  b.setAttribute("aria-label", S.playing ? "一時停止" : "再生");
  b.querySelector(".lbl").textContent = S.playing ? "一時停止" : S.h >= END_H ? "おわり" : "再生";
  b.querySelector(".i-play").style.display = S.playing ? "none" : "";
  b.querySelector(".i-pause").style.display = S.playing ? "" : "none";
  b.disabled = S.h >= END_H;
}

function start() {
  S.view = "play";
  $("intro").hidden = true;
  $("app").hidden = false;
  resize();
  seek(0, { show: 0 });
}
function restart() {
  hideResult();
  pause();
  seek(0, { show: 0 });
}

function setFuri(on) {
  document.documentElement.classList.toggle("furi-on", on);
  document.querySelectorAll(".furi-toggle").forEach((b) => {
    b.setAttribute("aria-checked", String(on));
    const s = b.querySelector(".ft-state");
    if (s) s.textContent = on ? "ON" : "OFF";
  });
  try { localStorage.setItem("kiken3d-furi", on ? "1" : "0"); } catch (e) { /* 保存できなくても続ける */ }
}

/* ---------- ループ ---------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (S.view === "play" || S.view === "result") {
    if (S.playing) {
      let nh = S.h + rateAt(S.h) * S.speed * dt;
      const i = eventIndexAfter(S.h);
      if (S.autoStop && i >= 0 && ALL_EVENTS[i].h <= nh) {
        nh = ALL_EVENTS[i].h;
        S.h = nh; st = retarget(S.h, false);
        S.playing = false; showEvent(i);
      } else S.h = Math.min(END_H, nh);
      if (S.h >= END_H) { S.playing = false; const e = ALL_EVENTS.length - 1; if (S.shown !== e) showEvent(e); }
      st = retarget(S.h, false);
      updatePanel(false);
    }
    moveAgents(dt, Math.min(S.speed, 2) * (S.playing ? 1 : 0.8));
    if (S.view === "play") drawMap(now);
  }
  requestAnimationFrame(loop);
}

/* ---------- 起動 ---------- */
function init() {
  injectSprite();
  document.querySelectorAll("[data-furi]").forEach((el) => { el.innerHTML = furi(el.innerHTML); });
  document.querySelectorAll("[data-icon]").forEach((el) => { el.insertAdjacentHTML("afterbegin", svg(el.dataset.icon, "", Number(el.dataset.size || 18))); });
  $("eng-name").textContent = ENG;
  $("intro-ages").innerHTML = AGES.map((a, i) => `<span>${a} ${PRESENT[i]}</span>`).join("");
  $("btn-start").addEventListener("click", start);
  $("btn-play").addEventListener("click", toggle);
  $("btn-next").addEventListener("click", next);
  $("btn-prev").addEventListener("click", prev);
  $("btn-restart").addEventListener("click", restart);
  $("co-go").addEventListener("click", play);
  $("co-result").addEventListener("click", showResult);
  $("co-close").addEventListener("click", () => { $("callout").hidden = true; });
  $("rs-close").addEventListener("click", hideResult);
  $("rs-print").addEventListener("click", () => window.print());
  $("rs-again").addEventListener("click", restart);
  $("auto-stop").addEventListener("change", (e) => { S.autoStop = e.target.checked; });
  document.querySelectorAll(".spd").forEach((b) => b.addEventListener("click", () => setSpeed(Number(b.dataset.speed))));
  document.querySelectorAll(".furi-toggle").forEach((b) => b.addEventListener("click", () => setFuri(!document.documentElement.classList.contains("furi-on"))));
  setFuri(document.documentElement.classList.contains("furi-on"));
  setSpeed(1);
  // 時間軸：クリック・ドラッグで移動。出来事の印の近くなら、その出来事を出す
  let drag = false;
  const tlDown = (e) => { drag = true; tl.setPointerCapture(e.pointerId); pause(); tlMove(e); };
  const tlMove = (e) => {
    const hit = timelineHit(e.clientX);
    if (drag) { if (hit.ev >= 0) jumpTo(hit.ev); else seek(hit.h); }
    else tip(hit.ev >= 0 ? `${clockOf(ALL_EVENTS[hit.ev].h)}　${ALL_EVENTS[hit.ev].title}` : clockOf(hit.h), e.clientX, tl.getBoundingClientRect().top);
  };
  tl.addEventListener("pointerdown", tlDown);
  tl.addEventListener("pointermove", tlMove);
  tl.addEventListener("pointerup", () => { drag = false; });
  tl.addEventListener("pointerleave", () => tip(null));
  // 折れ線：その時刻の残り
  for (const k of STOCK_KEYS) {
    const c = $(`sp-${k}`);
    c.addEventListener("pointermove", (e) => {
      const r = c.getBoundingClientRect();
      const h = clamp(((e.clientX - r.left) / r.width) * END_H, 0, END_H);
      if (h > S.h) { tip(`${clockOf(h)}　まだ先の時刻`, e.clientX, r.top); return; }
      tip(`${clockOf(h)}　${STOCK[k].label} ${Math.round(SIM.series[k][Math.round(h / DT)])}${STOCK[k].unit}`, e.clientX, r.top);
    });
    c.addEventListener("pointerleave", () => tip(null));
  }
  addEventListener("resize", resize);
  addEventListener("keydown", (e) => {
    if (S.view === "intro") { if (e.key === "Enter") { e.preventDefault(); start(); } return; }
    if (S.view === "result") { if (e.key === "Escape") hideResult(); return; }
    if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); next(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
    else if (e.key === "1" || e.key === "2" || e.key === "4") setSpeed(Number(e.key));
    else if (e.key === "Escape") $("callout").hidden = true;
    else if (e.key === "Home") restart();
  });
  window.__bcp = {
    get state() { return { view: S.view, h: S.h, playing: S.playing, speed: S.speed, shown: S.shown, autoStop: S.autoStop }; },
    start, play, pause, next, prev, seek, setSpeed, restart, showResult,
    events: ALL_EVENTS, shortages: SHORTAGES,
    /** 見取り図の場所の画面上の位置（CSS ピクセル） */
    placeRect(id) {
      const r = PLACES[id], c = cv.getBoundingClientRect(), d = view.dpr || 1;
      return r ? { left: c.left + X(r.x) / d, top: c.top + Y(r.y) / d, right: c.left + X(r.x + r.w) / d, bottom: c.top + Y(r.y + r.h) / d } : null;
    },
    model: { stockAt, staffAt, kidsByAge, needStaff, clockOf, hourOf, summary, SIM },
    agents() {
      const n = { kid: 0, staff: 0, parent: 0, moving: 0 };
      for (const a of AGENTS) if (!a.hidden) { n[a.kind]++; if (a.path && a.path.length) n.moving++; }
      return n;
    },
  };
  window.__bcpReady = true;
  requestAnimationFrame(loop);
}
init();
void SRC;
