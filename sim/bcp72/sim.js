/* =========================================================
 * 保育所72時間シミュレーション：画面（見取り図のアニメーション・数字・時間軸・出来事）
 *  受講者は判断を選ばない。72時間を早送りで「見る」。
 *  出来事（水がなくなった・区へ要請した など）の時刻で自動的に止まり、講師が説明してから「続ける」。
 *  - 見取り図は Canvas に描く（子ども・職員・保護者が動く。72時間、支援物資は届かない）
 *  - 数字は model.js の計算結果を、その時刻で読むだけ（どこへ飛んでも同じ）
 *  - テスト用フック：window.__bcp
 * ========================================================= */
import { svg, injectSprite } from "../../3d/icons.js?v=20261207";
import { ENG, AGES, PRESENT, STOCK, STOCK_KEYS, END_H, STAFF, FLOOR2, BASIS, CFG, CUSTOM, KIDS_TOTAL } from "./data.js?v=20261216";
import { FIELDS, DEFAULTS, validate, saveAndReload, clearAndReload, loadSaved } from "./settings.js?v=20261216";
import {
  clockOf, hourOf, darkness, isNight, KIDS, PARENTS, kidPlace, parentPlace, staffAt, carrying, stockAt,
  SIM, DT, ALL_EVENTS, SHORTAGES, summary, kidsByAge, needStaff, NEEDS, LIFE,
} from "./model.js?v=20261216";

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
/** 眠る場所：職員は事務室にふとんを並べ、子どもは夜のホールにふとんを並べる（重ならないように） */
let bedSt = null;   // retarget 中の職員の状態（ふとんの並び順に使う）
function bedSlot(a, place, h) {
  if (a.kind === "staff" && a.state === "rest" && place === "office") {
    const st = bedSt || staffAt(h);
    const ids = STAFF.filter((s) => st.byId[s.id].state === "rest").map((s) => s.id);
    const i = Math.max(0, ids.indexOf(a.s.id));
    const rows = Math.max(4, Math.ceil(ids.length / 3));   // 多いときは間を詰めて、事務室の中に並べる
    return [49.0 + (i % 3) * 3.75, 8.4 + Math.floor(i / 3) * (5.7 / (rows - 1))];
  }
  if (a.kind === "kid" && place === "hall" && isNight(h) && h > 1) {
    const order = KIDS.filter((k) => kidPlace(k, h) === "hall");
    const i = Math.max(0, order.indexOf(a.k));
    const rows = Math.max(5, Math.ceil(order.length / 8));  // 多いときは間を詰めて、ホールの中に並べる
    return [7.6 + (i % 8) * 3.0, 25.6 + Math.floor(i / 8) * (7.0 / (rows - 1))];
  }
  return null;
}
function slotFor(a, place, h) {
  return bedSlot(a, place, h) || slotOf(place, a.u, a.v, a.kind === "kid" && place === "yard" ? a.age : -1);
}

function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const R = seeded(2026);
const AGENTS = [];
KIDS.forEach((k) => AGENTS.push({ kind: "kid", k, age: k.age, u: k.u, v: k.v, ph: R() * 6.28 }));
STAFF.forEach((s) => AGENTS.push({ kind: "staff", s, u: R(), v: R(), ph: R() * 6.28 }));
PARENTS.forEach((p) => AGENTS.push({ kind: "parent", p, u: 0.05 + R() * 0.45, v: R(), ph: 0 }));
/** 3日目に戻る子を送ってくる保護者（子どもを部屋まで連れてきて、帰っていく） */
const ESCORT = {};
KIDS.forEach((k) => { if (k.ret) { const a = { kind: "parent", p: { id: `d${k.id}`, kid: k.id, escort: true }, u: 0, v: 0, ph: 0 }; ESCORT[k.id] = a; AGENTS.push(a); } });

function placeOf(a, h, st) {
  if (a.kind === "kid") return kidPlace(a.k, h);
  if (a.kind === "parent") return a.p.escort ? "none" : parentPlace(a.p, h);
  const b = st.byId[a.s.id];
  return b.place || "office";
}

/** 時刻 h の居場所へ向かわせる（snap なら瞬時に置く） */
function retarget(h, snap) {
  const st = staffAt(h);
  bedSt = st;
  const leavingKid = {}, leavingParent = {}, arrivingKid = {};
  for (const a of AGENTS) {
    const place = placeOf(a, h, st);
    a.state = a.kind === "staff" ? st.byId[a.s.id].state : "";
    a.label = a.kind === "staff" ? st.byId[a.s.id].label || "" : "";
    if (snap || a.place === undefined) {
      a.place = place;
      [a.x, a.y] = slotFor(a, place, h);
      a.bed = !!bedSlot(a, place, h);
      a.path = [];
      a.hidden = place === "gone" || place === "none";
      a.follow = a.waitFor = a.after = a.drop = null;
      continue;
    }
    if (a.kind === "parent" && a.p.escort) continue;   // 送ってくる保護者は下でまとめて動かす
    const bed = !!bedSlot(a, place, h);
    if (place === a.place) {
      // 同じ部屋のまま、眠る／起きるに変わったときは、ふとんの位置へ（から）歩く
      if (bed !== !!a.bed) { a.bed = bed; a.path = [slotFor(a, place, h)]; }
      continue;
    }
    a.bed = bed;
    const from = a.place;
    a.follow = a.waitFor = a.after = a.drop = null;
    if (place === "gone" && a.kind === "kid" && from !== "gone") leavingKid[a.k.id] = { a, from };
    if (a.kind === "kid" && from === "gone" && place !== "gone") arrivingKid[a.k.id] = { a, place };
    if (place === "gone" && a.kind === "parent" && from === "entrance") { leavingParent[a.p.kid] = a; a.prevPath = (a.path || []).slice(); }
    a.place = place;
    if (from === "none" || (a.hidden && from === "gone")) { [a.x, a.y] = NODES.rl; a.hidden = false; }
    if (place === "none") { a.hidden = true; a.path = []; continue; }
    const route = NEXT(DOOR[from], DOOR[place]).map((n) => NODES[n].slice());
    const dest = slotFor(a, place, h);
    a.path = [...route, dest];
    a.hidden = false;
  }
  // お迎え：保護者が玄関から子どものいる部屋まで迎えに行き、そこから手をつないで一緒に帰る。
  //  子どもは保護者が来るまで、その場で待つ（1人では歩かない）
  for (const id in leavingKid) {
    const { a: kid, from } = leavingKid[id], par = leavingParent[id];
    if (!par || kid.hidden) continue;
    if (par.hidden) { kid.path = []; kid.hidden = true; continue; }   // 保護者が見えないとき（ふつうは起きない）は、その場で帰ったことにする
    const meet = [kid.x + 1.7, kid.y - 0.25];
    const toKid = from === "entrance" ? [] : NEXT(DOOR.entrance, DOOR[from]).map((n) => NODES[n].slice());
    const out = NEXT(DOOR[from], DOOR.gone).map((n) => NODES[n].slice());
    kid.path = [];                       // その場で待つ
    kid.waitFor = par;                   // 保護者が着いたら手をつなぐ
    par.path = [...(par.prevPath || []), ...toKid, meet];
    par.after = [...out, NODES.rr.slice()];
    par.drop = null;
  }
  // 3日目の登園：保護者が子どもを部屋まで連れてきて、保育士に引き渡してから帰る
  for (const id in arrivingKid) {
    const { a: kid, place } = arrivingKid[id], esc = ESCORT[id];
    if (!esc) continue;
    const dest = kid.path[kid.path.length - 1];
    esc.hidden = false; esc.place = "none";
    [esc.x, esc.y] = NODES.rl;
    esc.path = [...NEXT(DOOR.none, DOOR[place]).map((n) => NODES[n].slice()), [dest[0] + 1.7, dest[1] - 0.25]];
    esc.after = [...NEXT(DOOR[place], DOOR.none).map((n) => NODES[n].slice())];
    esc.drop = kid;
    kid.path = []; kid.follow = esc; kid.dest = dest;
    kid.x = esc.x - 1.7; kid.y = esc.y + 0.25;
  }
  return st;
}

function moveAgents(dt, speed) {
  const step = 11 * speed * dt;
  for (const a of AGENTS) {
    if (a.kind === "kid" && a.waitFor) {
      // 迎えに来た保護者が着くまで、その場で待つ
      const par = a.waitFor;
      if (par.path.length || par.hidden) continue;
      a.waitFor = null; a.follow = par;
      par.path = par.after || []; par.after = null;
    }
    if (a.follow && !a.path.length) {
      // 保護者と手をつないで歩く（保護者の左となり）
      a.x = a.follow.x - 1.7; a.y = a.follow.y + 0.25;
      a.hidden = a.follow.hidden;
      continue;
    }
    if (!a.path || !a.path.length) {
      if (a.drop && a.after) {
        // 送ってきた子を部屋で引き渡し、保護者は帰る
        const kid = a.drop; kid.follow = null; kid.path = [kid.dest]; a.drop = null;
        a.path = a.after; a.after = null; a.leaving = true;
      }
      continue;
    }
    let left = step;
    while (left > 0 && a.path.length) {
      const [tx, ty] = a.path[0];
      const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
      if (d <= left) { a.x = tx; a.y = ty; a.path.shift(); left -= d; }
      else { a.x += (dx / d) * left; a.y += (dy / d) * left; left = 0; }
    }
    if (!a.path.length && a.place === "gone" && !a.after) a.hidden = true;
    if (!a.path.length && a.leaving) { a.hidden = true; a.leaving = false; }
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
/** 区への要請（なくなったあとに要請する。72時間のあいだは届かない） */
const REQS = summary().requests;
const KIND = { info: "ようす", warn: "注意", bad: "足りない", good: "よい知らせ", supply: "要請" };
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
function hatch(c, x, y, w, h, color = "rgba(117,128,125,0.22)") {
  c.save(); rr(c, x, y, w, h, L(0.8)); c.clip();
  c.strokeStyle = color; c.lineWidth = L(0.35);
  for (let i = -h; i < w; i += L(1.6)) { c.beginPath(); c.moveTo(x + i, y + h); c.lineTo(x + i + h, y); c.stroke(); }
  c.restore();
}
/** 2階の部屋が使えないか（発災直後〜点検までは、避難のため2階は空） */
function closed2(id, h) {
  if (h < 1) return false;
  if (h < FLOOR2.checkH) return true;
  return !!FLOOR2.closed[id];
}
/** 割れた窓（部屋の外側の壁）と、床に散ったガラス */
function brokenWindow(c, r) {
  const wx = r.x + 3, wy = r.y, ww = r.w - 6;
  c.fillStyle = "#CFE6F2"; c.fillRect(X(wx), Y(wy - 0.45), L(ww), L(0.9));
  c.strokeStyle = "#5B8FB0"; c.lineWidth = L(0.18); c.strokeRect(X(wx), Y(wy - 0.45), L(ww), L(0.9));
  // ひび
  c.strokeStyle = "#2F5E7D"; c.lineWidth = L(0.14); c.beginPath();
  const cx = wx + ww * 0.55;
  [[-2.2, -0.4], [-1.2, 0.45], [1.4, -0.45], [2.4, 0.4], [0.3, 0.45]].forEach(([dx, dy]) => { c.moveTo(X(cx), Y(wy)); c.lineTo(X(cx + dx), Y(wy + dy)); });
  c.stroke();
  // 床に散ったガラス
  const R = seeded(7);
  c.fillStyle = "#8FC3E0"; c.strokeStyle = "#fff"; c.lineWidth = L(0.08);
  for (let i = 0; i < 16; i++) {
    const x = cx - 4 + R() * 8, y = wy + 3.4 + R() * 3.4, s = 0.35 + R() * 0.45, a = R() * 6.28;
    c.beginPath();
    c.moveTo(X(x + Math.cos(a) * s), Y(y + Math.sin(a) * s));
    c.lineTo(X(x + Math.cos(a + 2.2) * s * 0.7), Y(y + Math.sin(a + 2.2) * s * 0.7));
    c.lineTo(X(x + Math.cos(a + 4.1) * s * 0.8), Y(y + Math.sin(a + 4.1) * s * 0.8));
    c.closePath(); c.fill(); c.stroke();
  }
}
/** 落ちた照明（天井から外れて床にある） */
function fallenLight(c, r) {
  const x = r.x + r.w * 0.5, y = r.y + r.h * 0.55;
  c.save(); c.translate(X(x), Y(y)); c.rotate(-0.35);
  rr(c, -L(3), -L(0.55), L(6), L(1.1), L(0.4)); c.fillStyle = "#EDEBE4"; c.fill();
  c.strokeStyle = "#8D8778"; c.lineWidth = L(0.18); c.stroke();
  c.restore();
  c.strokeStyle = "#8D8778"; c.lineWidth = L(0.12); c.beginPath();
  c.moveTo(X(x - 1.2), Y(y - 3.2)); c.lineTo(X(x - 0.6), Y(y - 0.7)); c.moveTo(X(x + 1.4), Y(y - 3.0)); c.lineTo(X(x + 1.0), Y(y - 0.9)); c.stroke();
}
function tag(c, text, x, y, bg, fg = "#fff", right = false) {
  c.font = `700 ${L(1.45)}px "Noto Sans JP", sans-serif`;
  const w = c.measureText(text).width + L(1.4);
  if (right) x -= w / view.s;
  rr(c, X(x), Y(y), w, L(2.3), L(1.15)); c.fillStyle = bg; c.fill();
  c.fillStyle = fg; c.textBaseline = "middle"; c.fillText(text, X(x) + L(0.7), Y(y) + L(1.2));
  return w / view.s;
}

/* 人の見た目（s：大きさ、body：服、apron：エプロン、hat：帽子、cap：白い帽子、hair：髪） */
const SKIN = "#F5D2B3";
const LOOK = {
  infant: { s: 1.0, body: "#F4C542", hat: "#D9332B" },
  child:  { s: 1.2,  body: "#5FA8DC", hat: "#D9332B" },
  care:   { s: 1.5, body: "#FFFFFF", apron: "#EE7FA8", hair: "#3B2A22" },
  cook:   { s: 1.5, body: "#FFFFFF", apron: "#FFFFFF", cap: true, hair: "#3B2A22" },
  nurse:  { s: 1.5, body: "#2FA184", hair: "#3B2A22" },
  head:   { s: 1.5, body: "#1E2E48", hair: "#5B5B5B" },
  chief:  { s: 1.5, body: "#1E2E48", hair: "#3B2A22" },
  clerk:  { s: 1.5, body: "#1E2E48", hair: "#3B2A22" },
  office: { s: 1.5, body: "#1E2E48", hair: "#3B2A22" },
  parent: { s: 1.5, body: "#7A6FB0", hair: "#3B2A22", bag: true },
};
/* 正面から見た小さな人。(x, y) は体の中心 */
function person(c, x, y, o) {
  const s = o.s, line = L(0.16);
  c.lineJoin = "round";
  // 体（台形）
  const top = y - 0.15 * s, bot = y + 1.05 * s, wt = 0.62 * s, wb = 0.85 * s;
  c.beginPath();
  c.moveTo(X(x - wt), Y(top)); c.lineTo(X(x + wt), Y(top));
  c.lineTo(X(x + wb), Y(bot)); c.lineTo(X(x - wb), Y(bot)); c.closePath();
  c.fillStyle = o.body; c.fill();
  c.lineWidth = line; c.strokeStyle = o.body === "#FFFFFF" ? "#9AA3A0" : "#fff"; c.stroke();
  // エプロン（胸当て＋前掛け）
  if (o.apron) {
    c.beginPath();
    c.moveTo(X(x - 0.32 * s), Y(top + 0.05 * s)); c.lineTo(X(x + 0.32 * s), Y(top + 0.05 * s));
    c.lineTo(X(x + 0.36 * s), Y(top + 0.42 * s)); c.lineTo(X(x + 0.66 * s), Y(top + 0.48 * s));
    c.lineTo(X(x + 0.72 * s), Y(bot - 0.02 * s)); c.lineTo(X(x - 0.72 * s), Y(bot - 0.02 * s));
    c.lineTo(X(x - 0.66 * s), Y(top + 0.48 * s)); c.lineTo(X(x - 0.36 * s), Y(top + 0.42 * s)); c.closePath();
    c.fillStyle = o.apron; c.fill();
    c.lineWidth = L(0.1); c.strokeStyle = o.apron === "#FFFFFF" ? "#B8BFBD" : "#C95A84"; c.stroke();
  }
  if (o.bag) { rr(c, X(x + 0.55 * s), Y(y + 0.25 * s), L(0.5 * s), L(0.55 * s), L(0.1)); c.fillStyle = "#8A5A3C"; c.fill(); }
  // 頭
  const hy = y - 0.62 * s, hr = 0.5 * s;
  c.beginPath(); c.arc(X(x), Y(hy), L(hr), 0, Math.PI * 2);
  c.fillStyle = SKIN; c.fill(); c.lineWidth = line; c.strokeStyle = "#fff"; c.stroke();
  if (o.hair) {
    c.beginPath(); c.arc(X(x), Y(hy), L(hr), Math.PI * 1.02, Math.PI * 1.98); c.closePath();
    c.fillStyle = o.hair; c.fill();
  }
  if (o.hat) {
    // 赤い帽子（丸い山＋つば）
    c.beginPath(); c.arc(X(x), Y(hy - 0.08 * s), L(hr * 1.02), Math.PI, 0); c.closePath();
    c.fillStyle = o.hat; c.fill();
    c.beginPath(); c.ellipse(X(x), Y(hy - 0.06 * s), L(hr * 1.38), L(hr * 0.3), 0, 0, Math.PI * 2);
    c.fill(); c.lineWidth = L(0.1); c.strokeStyle = "#fff"; c.stroke();
  }
  if (o.cap) {
    rr(c, X(x - 0.42 * s), Y(hy - 0.95 * s), L(0.84 * s), L(0.6 * s), L(0.2 * s));
    c.fillStyle = "#FFFFFF"; c.fill(); c.lineWidth = L(0.1); c.strokeStyle = "#9AA3A0"; c.stroke();
  }
}
/* 横になって眠る人（頭＋ふとん） */
function sleeper(c, x, y, s, blanket) {
  rr(c, X(x - 0.55 * s), Y(y - 0.45 * s), L(1.75 * s), L(0.9 * s), L(0.35 * s));
  c.fillStyle = blanket; c.fill(); c.lineWidth = L(0.14); c.strokeStyle = "#fff"; c.stroke();
  c.beginPath(); c.arc(X(x - 0.75 * s), Y(y), L(0.42 * s), 0, Math.PI * 2);
  c.fillStyle = SKIN; c.fill(); c.stroke();
}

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
  const checked = h >= FLOOR2.checkH;
  for (const [id, r] of Object.entries(PLACES)) {
    const yard = id === "yard";
    rr(c, X(r.x), Y(r.y), L(r.w), L(r.h), L(0.8));
    c.fillStyle = yard ? "#E4EEDC" : id === "storage" ? "#F1E9DA" : "#F8F7F3"; c.fill();
    c.strokeStyle = yard ? "#B9CDAA" : "#D8D3C8"; c.lineWidth = L(0.25); c.stroke();
    if (SECOND.includes(id) && closed2(id, h)) hatch(c, X(r.x), Y(r.y), L(r.w), L(r.h), FLOOR2.closed[id] && checked ? "rgba(200,64,46,0.22)" : undefined);
    label(c, r.label, r.x + 1, r.y + 1.9, "#44514F", 1.55, "left", 700);
  }
  // 部屋の状態
  const tr = (id, text, bg) => tag(c, text, PLACES[id].x + PLACES[id].w - 0.6, PLACES[id].y + 0.5, bg, "#fff", true);
  // 2階：点検の前はすべて使わない。点検のあとは2部屋を使い、2部屋は理由つきで使用中止
  SECOND.forEach((id) => {
    if (!closed2(id, h)) return;
    if (checked && FLOOR2.closed[id]) { const r = PLACES[id]; tag(c, FLOOR2.closed[id], r.x + 0.8, r.y + r.h - 3.0, "#C8402E"); tr(id, "使用中止", "#75807D"); }
    else tr(id, "点検まで使わない", "#75807D");
  });
  if (checked) { brokenWindow(c, PLACES.r3); fallenLight(c, PLACES.play2); }
  if (h >= 0.01) tr("kitchen", "給食停止", "#75807D");
  if (isNight(h) && h > 1) tr("hall", "子どもが眠る", "#4A57A6");
  // 要請中：なくなって区へ要請したもの（72時間のあいだ届かない）
  const req = REQS.filter((r) => r.h <= h).map((r) => r.label);
  if (req.length) tag(c, `要請中：${req.join("・")}`, PLACES.office.x + 0.8, PLACES.office.y + PLACES.office.h - 3.0, "#4A57A6");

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

  // 動くもの（人の形：子どもは赤い帽子、保育士はピンクのエプロン）
  const nightNow = isNight(h) && h > 1;
  const order = AGENTS.filter((a) => !a.hidden).sort((p, q) => p.y - q.y);
  for (const a of order) {
    const moving = (a.path && a.path.length) || a.follow;
    let x = a.x, y = a.y;
    if (a.follow && !a.path.length) {
      // 手をつなぐ線
      c.beginPath(); c.moveTo(X(x + 0.75), Y(y + 0.25)); c.lineTo(X(a.follow.x - 0.95), Y(a.follow.y + 0.2));
      c.lineWidth = L(0.18); c.strokeStyle = SKIN; c.stroke();
    }
    if (!moving && a.kind === "kid" && !nightNow && S.view === "play") { x += Math.sin(time / 900 + a.ph) * 0.35; y += Math.cos(time / 1100 + a.ph) * 0.25; }
    if (a.kind === "kid") {
      const look = a.age <= 2 ? LOOK.infant : LOOK.child;
      if (nightNow && !moving) sleeper(c, x, y, look.s, look.body);
      else person(c, x, y, look);
    } else if (a.kind === "parent") {
      person(c, x, y, LOOK.parent);
    } else if (a.state === "rest" && !moving) {
      sleeper(c, x, y, 1.15, "#9AA3A0");
      label(c, "z", x + 1.45, y - 0.35, "#5E6866", 1.0, "center", 700);
    } else {
      person(c, x, y, LOOK[a.s.role] || LOOK.office);
      if (a.s.id === "cook1" && carrying(h) === "hall" && moving && sk.water.left > 0) {
        rr(c, X(x + 0.9), Y(y - 0.1), L(1.3), L(1.2), L(0.2)); c.fillStyle = "#3B7DD8"; c.fill();
        c.lineWidth = L(0.15); c.strokeStyle = "#fff"; c.stroke();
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
  const x0 = 61, y0 = 36.6;
  rr(c, X(x0), Y(y0), L(35), L(19.2), L(1)); c.fillStyle = "rgba(255,255,255,0.94)"; c.fill();
  c.strokeStyle = "#E4E0D6"; c.lineWidth = L(0.2); c.stroke();
  label(c, "見かた", x0 + 1.2, y0 + 2.7, "#44514F", 1.55, "left", 700);
  const rows = [
    [LOOK.infant, "子ども 0〜2歳（赤い帽子・黄色）"],
    [LOOK.child, "子ども 3〜5歳（赤い帽子・水色）"],
    [LOOK.care, "保育士（ピンクのエプロン）"],
    [LOOK.cook, "調理員（白い帽子）"],
    [LOOK.office, "園長・主任・事務（紺）・看護師（緑）"],
    ["rest", "仮眠中の職員・眠る子ども"],
    [LOOK.parent, "保護者（お迎え）"],
  ];
  rows.forEach(([o, t], i) => {
    const x = x0 + 2.4, y = y0 + 5.0 + i * 2.05;
    if (o === "rest") sleeper(c, x + 0.3, y + 0.1, 0.8, "#9AA3A0");
    else person(c, x, y - 0.05, { ...o, s: o.s * 0.75 });
    label(c, t, x + 2.1, y + 0.55, "#2E3A38", 1.42, "left", 500);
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
    $(`v-${k}-sub`).textContent = o.out ? (REQS.some((r) => r.key === k && r.h <= h) ? "なくなった・要請中（届かない）" : "なくなった") : o.rate <= 0 ? (k === "water" || k === "toilet") && h < 2.5 ? "水道が使える" : "使う人がいない" : `残り約${Math.floor(o.hours)}時間分`;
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
  sm.requests.forEach((r) => rows.push([r.h, `<tr class="lv-req"><th>${clockOf(r.h)}</th><td>区へ${r.label}を要請した（72時間のあいだ届かなかった）</td></tr>`]));
  // どれくらいあったらよかったか
  $("rs-need").innerHTML = sm.needs.map((n) => {
    const fmt = (v) => `${v.toLocaleString("ja-JP")}<small>${n.unit}</small>`;
    const extra = n.key === "water" && n.short > 0 ? `<span class="rs-sub">2Lペットボトル あと${Math.ceil(n.short / 2)}本</span>` : "";
    const lv = n.short > 0 ? "lv-bad" : "lv-ok";
    return `<tr class="${lv}"><th>${n.label}</th><td class="num">${fmt(n.have)}</td><td class="num">${fmt(n.need)}</td><td class="num short">${n.short > 0 ? `あと${fmt(n.short)}${extra}` : "足りた"}</td></tr>`;
  }).join("");
  rows.sort((a, b) => a[0] - b[0]);
  $("rs-rows").innerHTML = rows.map((r) => r[1]).join("");
  const ok = STOCK_KEYS.filter((k) => !sm.runouts.some((r) => r.key === k)).map((k) => STOCK[k].label);
  $("rs-ok").textContent = ok.length ? `72時間もったもの：${ok.join("・")}` : "";
  const L = sm.life;
  $("rs-life").innerHTML = `<span><b>別枠：生活用水（手洗い・洗面・片づけ）</b>　72時間で約<span class="big">${L.need.toLocaleString()}</span>L（1人1日${L.perDay}L）。20Lのポリタンク${L.tanks}個分で、上の飲料水には入れていません。${furi("{受水槽|じゅすいそう}・プールの水・{汲|く}み{置|お}き・アルコールなど、手段ごとに考えましょう。")}</span>`;
  $("result-screen").hidden = false;
  $("result-screen").scrollTop = 0;
  S.view = "result";
}
function hideResult() { $("result-screen").hidden = true; S.view = "play"; }

/* ---------- 数字の根拠 ---------- */
const BASIS_KIND = { law: "法令", guide: "公的な目安", assume: "教材の想定" };
let basisBack = "play";
function basisItem(b) {
  const li = document.createElement("li");
  li.className = `t-${b.type}`;
  const item = document.createElement("span"); item.className = "bs-item"; item.textContent = b.item;
  const value = document.createElement("span"); value.className = "bs-value"; value.textContent = b.value;
  const src = document.createElement("span"); src.className = "bs-src";
  src.append(b.type === "assume" ? b.src : `${BASIS_KIND[b.type]}：${b.src}`);
  if (b.url) {
    const a = document.createElement("a"); a.href = b.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = "資料を開く";
    src.append("　", a);
  }
  li.append(item, value, src);
  return li;
}
function showBasis() {
  if (S.view === "basis") return;
  basisBack = S.view;
  pause();
  S.view = "basis";
  $("basis-screen").hidden = false;
  $("basis-screen").scrollTop = 0;
  $("bs-close").focus({ preventScroll: true });
}
function hideBasis() {
  $("basis-screen").hidden = true;
  S.view = basisBack;
}

/* =========================================================
 * 自分の園の数字（はじめの画面から開く。保存して読み込み直すと、その数字で計算し直す）
 * ========================================================= */
function buildSettings() {
  const saved = loadSaved();
  const groups = { name: [], kids: [], staff: [], stock: [] };
  for (const f of FIELDS) {
    const lab = document.createElement("label");
    lab.className = "st-field";
    const id = `st-${f.key}`;
    lab.htmlFor = id;
    lab.innerHTML = `<span>${f.label}${f.sub ? `<small>${f.sub}</small>` : ""}</span>`
      + `<span class="st-in"><input id="${id}" name="${f.key}" type="text" ${f.type === "text" ? `class="st-name" maxlength="${f.max}"` : `inputmode="numeric" pattern="[0-9]*" maxlength="5"`} placeholder="${f.def}" aria-describedby="${id}-msg">${f.unit ? `<em>${f.unit}</em>` : ""}</span>`
      + `<span class="st-msg" id="${id}-msg"></span>`;
    lab.querySelector("input").value = saved[f.key] ?? "";
    groups[f.group].push(lab);
  }
  for (const [g, els] of Object.entries(groups)) {
    const grid = document.createElement("div");
    grid.className = "st-grid";
    grid.append(...els);
    $(`stg-${g}`).append(grid);
  }
  $("st-form").addEventListener("input", (e) => {
    if (e.target.matches("input")) { e.target.removeAttribute("aria-invalid"); $(`${e.target.id}-msg`).textContent = ""; $("st-error").hidden = true; }
  });
}
let settingsBack = "intro";
function showSettings() {
  settingsBack = S.view;
  S.view = "settings";
  $("settings-screen").hidden = false;
  $("settings-screen").scrollTop = 0;
  $("st-x").focus({ preventScroll: true });
}
function hideSettings() {
  $("settings-screen").hidden = true;
  S.view = settingsBack;
  $("btn-settings").focus({ preventScroll: true });
}
function readForm() { return Object.fromEntries(FIELDS.map((f) => [f.key, $(`st-${f.key}`).value])); }
function applySettings() {
  const { values, errors } = validate(readForm());
  for (const f of FIELDS) {
    const el = $(`st-${f.key}`), msg = errors[f.key] || "";
    if (msg) el.setAttribute("aria-invalid", "true"); else el.removeAttribute("aria-invalid");
    $(`st-${f.key}-msg`).textContent = msg;
  }
  const bad = Object.keys(errors);
  if (bad.length) {
    $("st-error").textContent = `入力を確かめてください（${bad.length}か所）。空欄にすると、教材の数字で計算します。`;
    $("st-error").hidden = false;
    $(`st-${bad[0]}`).focus();
    return;
  }
  saveAndReload(values);
}
function resetSettings() {
  FIELDS.forEach((f) => { $(`st-${f.key}`).value = ""; });
  clearAndReload();
}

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
  const dt = Math.min(0.25, (now - last) / 1000);   // 描画が遅い端末でも、時計が止まりすぎないように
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
  $("bar-name").textContent = ENG;
  document.title = CUSTOM ? `${ENG}｜保育所72時間シミュレーション` : document.title;
  $("intro-ages").innerHTML = AGES.map((a, i) => `<span>${a} ${PRESENT[i]}</span>`).join("");
  $("intro-stock").innerHTML = STOCK_KEYS.map((k) => `<span>${STOCK[k].label} ${STOCK[k].amount}${STOCK[k].unit}</span>`).join("");
  if (CUSTOM) {
    document.body.classList.add("intro-custom");
    $("f-kids").textContent = `${KIDS_TOTAL}名`;
    $("f-kids-sub").textContent = "当日の子ども（0〜5歳）";
    $("f-staff").textContent = `${STAFF.length}名`;
    $("f-staff-sub").textContent = `職員（うち保育士 ${CFG.care}名）`;
    $("intro-note-text").innerHTML = `<span>${furi("入れた数字で計算しています（{空欄|くうらん}の項目は教材の数字）。お{迎|むか}えの進み方と職員の出入りは、教材の園と同じ{割合|わりあい}です。")}</span>`;
    $("btn-settings-lbl").textContent = "入れた数字を変える";
    $("rs-note").textContent = "入れた自分の園の数字で計算しました（空欄の項目は教材の数字）。お迎えの進み方と職員の出入りは、教材の園と同じ割合で動かしています。";
  }
  buildSettings();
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
  $("bs-law").replaceChildren(...BASIS.filter((b) => b.type !== "assume").map(basisItem));
  $("bs-assume").replaceChildren(...BASIS.filter((b) => b.type === "assume").map(basisItem));
  ["btn-basis", "rs-basis", "intro-basis"].forEach((id) => $(id).addEventListener("click", (e) => { e.preventDefault(); showBasis(); }));
  ["bs-close", "bs-x"].forEach((id) => $(id).addEventListener("click", hideBasis));
  $("btn-settings").addEventListener("click", showSettings);
  ["st-cancel", "st-x"].forEach((id) => $(id).addEventListener("click", hideSettings));
  $("st-reset").addEventListener("click", resetSettings);
  $("st-form").addEventListener("submit", (e) => { e.preventDefault(); applySettings(); });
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
    if (S.view === "basis") { if (e.key === "Escape") hideBasis(); return; }
    if (S.view === "settings") { if (e.key === "Escape") hideSettings(); return; }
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
    start, play, pause, next, prev, seek, setSpeed, restart, showResult, showBasis, hideBasis, basis: BASIS,
    events: ALL_EVENTS, shortages: SHORTAGES,
    /** 見取り図の場所の画面上の位置（CSS ピクセル） */
    placeRect(id) {
      const r = PLACES[id], c = cv.getBoundingClientRect(), d = view.dpr || 1;
      return r ? { left: c.left + X(r.x) / d, top: c.top + Y(r.y) / d, right: c.left + X(r.x + r.w) / d, bottom: c.top + Y(r.y + r.h) / d } : null;
    },
    settings: { CFG, CUSTOM, DEFAULTS },
    model: { stockAt, staffAt, kidsByAge, needStaff, clockOf, hourOf, summary, SIM, NEEDS, LIFE },
    agents() {
      const n = { kid: 0, staff: 0, parent: 0, moving: 0 };
      for (const a of AGENTS) if (!a.hidden) { n[a.kind]++; if (a.path && a.path.length) n.moving++; }
      return n;
    },
    /** その時刻に、どの部屋に何名の子どもがいるか */
    kidsIn(h) { const n = {}; for (const k of KIDS) { const p = kidPlace(k, h); n[p] = (n[p] || 0) + 1; } return n; },
    floor2: FLOOR2,
    /** お迎えで一緒に歩いている親子（子どもと保護者の距離） */
    pairs() {
      // 園を出入りする途中の子ども：together＝保護者と手をつなぐ / waiting＝その場で保護者を待つ / alone＝1人で歩いている（あってはならない）
      return AGENTS.filter((a) => a.kind === "kid" && !a.hidden && (a.place === "gone" || a.follow)).map((a) => {
        const par = a.follow || a.waitFor;
        return {
          state: a.follow ? "together" : a.waitFor ? "waiting" : "alone",
          moving: !!(a.path && a.path.length), hidden: a.hidden,
          dist: par ? Math.hypot(a.x - par.x, a.y - par.y) : -1,
        };
      });
    },
    /** 眠っている職員・子ども（ふとんの位置と、動いているか） */
    sleepers() {
      return AGENTS.filter((a) => !a.hidden && a.bed).map((a) => ({ kind: a.kind, x: a.x, y: a.y, moving: !!(a.path && a.path.length) }));
    },
  };
  window.__bcpReady = true;
  requestAnimationFrame(loop);
}
init();

