/* =========================================================
 * 保育所72時間シミュレーション：画面（見取り図のアニメーション・数字・時間軸・出来事）
 *  受講者は判断を選ばない。72時間を早送りで「見る」。
 *  出来事（水がなくなった・区へ要請した など）の時刻で自動的に止まり、講師が説明してから「続ける」。
 *  - 見取り図は Canvas に描く。斜め上から見た立体（1階と2階を箱で分け、階段でつなぐ）。子ども・職員・保護者が動く（72時間、支援物資は届かない）
 *  - 数字は model.js の計算結果を、その時刻で読むだけ（どこへ飛んでも同じ）
 *  - テスト用フック：window.__bcp
 * ========================================================= */
import { svg, injectSprite } from "../../3d/icons.js?v=20261207";
import { ENG, AGES, PRESENT, STOCK, STOCK_KEYS, END_H, STAFF, FLOOR2, BASIS, CFG, CUSTOM, KIDS_TOTAL } from "./data.js?v=20261218";
import { FIELDS, DEFAULTS, validate, saveAndReload, clearAndReload, loadSaved } from "./settings.js?v=20261218";
import {
  clockOf, hourOf, darkness, isNight, KIDS, PARENTS, kidPlace, parentPlace, staffAt, carrying, stockAt,
  SIM, DT, ALL_EVENTS, SHORTAGES, summary, kidsByAge, needStaff, NEEDS, LIFE,
} from "./model.js?v=20261218";

const furi = (s) => String(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, "<ruby>$1<rt>$2</rt></ruby>");
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* =========================================================
 * 園の配置（単位：見取り図の座標。1目盛り≒1m。x：右、y：手前）
 *  1階（と園庭・道路）と2階を、立体の箱として斜め上から見る。
 *  2階は1階の右に浮かせて描き（分解図）、階段でつなぐ。lv：0＝1階・地面、1＝2階（階段の途中は0〜1）
 * ========================================================= */
const PLACES = {
  r0: { x: 4, y: 4, w: 14, h: 12, label: "0歳", lv: 0 },
  r1: { x: 18, y: 4, w: 14, h: 12, label: "1歳", lv: 0 },
  r2: { x: 32, y: 4, w: 14, h: 12, label: "2歳", lv: 0 },
  office: { x: 46, y: 4, w: 14, h: 12, label: "事務室", lv: 0 },
  hall: { x: 4, y: 20, w: 28, h: 14, label: "ホール", lv: 0 },
  kitchen: { x: 32, y: 20, w: 14, h: 14, label: "調理室", lv: 0 },
  entrance: { x: 46, y: 20, w: 14, h: 14, label: "玄関", lv: 0 },
  r3: { x: 65, y: 4, w: 15, h: 12, label: "3歳", lv: 1 },
  r4: { x: 80, y: 4, w: 15, h: 12, label: "4歳", lv: 1 },
  r5: { x: 65, y: 20, w: 15, h: 14, label: "5歳", lv: 1 },
  play2: { x: 80, y: 20, w: 15, h: 14, label: "遊戯室", lv: 1 },
  storage: { x: 4, y: 38, w: 10, h: 12, label: "備蓄倉庫", lv: 0 },
  yard: { x: 16, y: 37.5, w: 44, h: 13, label: "園庭", lv: 0 },
};
const SECOND = ["r3", "r4", "r5", "play2"];
/** 建物の外壁（1階・2階） */
const BLD = [{ x: 3, y: 2.6, w: 58, h: 32.4, lv: 0, label: "1階" }, { x: 64, y: 2.6, w: 32, h: 32.4, lv: 1, label: "2階" }];
/** 階段（1階の廊下の奥から上り、1階の壁の上をこえて2階の廊下の端へ）。1階の中から上る */
const STAIR = { x0: 55, x1: 64, y0: 16.4, y1: 19.6 };
/** 通り道（廊下・階段・園庭・門・道路）の点 [x, y, lv] */
const NODES = {
  c0: [11, 18, 0], c1: [18, 18, 0], c2: [25, 18, 0], c3: [39, 18, 0], c4: [53, 18, 0], s1: [55, 18, 0], s2: [64, 18, 1], d3: [72.5, 18, 1], d4: [87.5, 18, 1],
  yh: [18, 37, 0], ye: [53, 37, 0], yc: [36, 44, 0], ys: [15, 44, 0], g: [57, 51, 0], rg: [57, 55.25, 0], rl: [-6, 55.25, 0], rr: [120, 55.25, 0],
};
const EDGES = [["c0", "c1"], ["c1", "c2"], ["c2", "c3"], ["c3", "c4"], ["c4", "s1"], ["s1", "s2"], ["s2", "d3"], ["d3", "d4"],
  ["c1", "yh"], ["c4", "ye"], ["yh", "yc"], ["ye", "yc"], ["yc", "ys"], ["ye", "g"], ["g", "rg"], ["rg", "rl"], ["rg", "rr"]];
const DOOR = { r0: "c0", r1: "c2", r2: "c3", office: "c4", hall: "c1", kitchen: "c3", entrance: "c4", r3: "d3", r4: "d4", r5: "d3", play2: "d4", storage: "ys", yard: "yc", gone: "rr", none: "rl" };
/** 階段1段ぶんの歩く長さ（1階分の高さを、この長さとして歩く） */
const FLOOR_WALK = 9;

/* 最短の通り道（点が少ないので、全組み合わせを先に計算） */
const NEXT = (() => {
  const ids = Object.keys(NODES), n = ids.length, I = Object.fromEntries(ids.map((k, i) => [k, i]));
  const d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
  const nx = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => j));
  for (const [a, b] of EDGES) { const w = Math.hypot(NODES[a][0] - NODES[b][0], NODES[a][1] - NODES[b][1]); d[I[a]][I[b]] = d[I[b]][I[a]] = w; }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (d[i][k] + d[k][j] < d[i][j]) { d[i][j] = d[i][k] + d[k][j]; nx[i][j] = nx[i][k]; }
  return (a, b) => { const out = [a]; let i = I[a]; const j = I[b]; let guard = 0; while (i !== j && guard++ < 40) { i = nx[i][j]; out.push(ids[i]); } return out; };
})();
const route = (a, b) => NEXT(a, b).map((n) => NODES[n].slice());

/** 園庭でクラスごとに並ぶ列の [左はし, 幅]（0〜1）。人数の多いクラスほど幅を広く */
const YARD_COL = (() => {
  const n = [0, 0, 0, 0, 0, 0];
  KIDS.forEach((k) => n[k.age]++);
  const tot = n.reduce((a, b) => a + b, 0) || 1;
  const w = n.map((v) => Math.max(v, tot * 0.06)), sum = w.reduce((a, b) => a + b, 0);   // 少ないクラスも、ある程度の幅は取る
  let c = 0;
  return w.map((v) => { const o = [c, v / sum]; c += v / sum; return o; });
})();
/** 場所の中の位置（u, v は 0〜1）。園庭はクラスごとに並ぶ。[x, y, lv] */
function slotOf(place, u, v, age = -1) {
  if (place === "gone") return NODES.rr.slice();
  if (place === "none") return NODES.rl.slice();
  const r = PLACES[place];
  const pad = 2.2;
  if (place === "yard" && age >= 0) { const [c0, sh] = YARD_COL[age]; return [r.x + pad + (c0 + (0.08 + u * 0.84) * sh) * (r.w - 2 * pad), r.y + pad + 1.2 + v * (r.h - 2 * pad - 1.2), 0]; }
  return [r.x + pad + u * (r.w - 2 * pad), r.y + pad + 2.2 + v * (r.h - 2 * pad - 2.2), r.lv];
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
    return [49.0 + (i % 3) * 3.75, 8.4 + Math.floor(i / 3) * (5.7 / (rows - 1)), 0];
  }
  if (a.kind === "kid" && place === "hall" && isNight(h) && h > 1) {
    const order = KIDS.filter((k) => kidPlace(k, h) === "hall");
    const i = Math.max(0, order.indexOf(a.k));
    const rows = Math.max(5, Math.ceil(order.length / 8));  // 多いときは間を詰めて、ホールの中に並べる
    return [7.6 + (i % 8) * 3.0, 25.6 + Math.floor(i / 8) * (7.0 / (rows - 1)), 0];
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
      [a.x, a.y, a.z] = slotFor(a, place, h);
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
    if (from === "none" || (a.hidden && from === "gone")) { [a.x, a.y, a.z] = NODES.rl; a.hidden = false; }
    if (place === "none") { a.hidden = true; a.path = []; continue; }
    const dest = slotFor(a, place, h);
    a.path = [...route(DOOR[from], DOOR[place]), dest];
    a.hidden = false;
  }
  // お迎え：保護者が玄関から子どものいる部屋まで迎えに行き、そこから手をつないで一緒に帰る。
  //  子どもは保護者が来るまで、その場で待つ（1人では歩かない）
  for (const id in leavingKid) {
    const { a: kid, from } = leavingKid[id], par = leavingParent[id];
    if (!par || kid.hidden) continue;
    if (par.hidden) { kid.path = []; kid.hidden = true; continue; }   // 保護者が見えないとき（ふつうは起きない）は、その場で帰ったことにする
    const meet = [kid.x + 1.7, kid.y - 0.25, kid.z];
    const toKid = from === "entrance" ? [] : route(DOOR.entrance, DOOR[from]);
    const out = route(DOOR[from], DOOR.gone);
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
    [esc.x, esc.y, esc.z] = NODES.rl;
    esc.path = [...route(DOOR.none, DOOR[place]), [dest[0] + 1.7, dest[1] - 0.25, dest[2]]];
    esc.after = route(DOOR[place], DOOR.none);
    esc.drop = kid;
    kid.path = []; kid.follow = esc; kid.dest = dest;
    kid.x = esc.x - 1.7; kid.y = esc.y + 0.25; kid.z = esc.z;
  }
  return st;
}

/** 残りの道のりの長さ */
function pathLen(a) {
  let L = 0, x = a.x, y = a.y, z = a.z || 0;
  for (const [tx, ty, tz = z] of a.path) { L += Math.hypot(tx - x, ty - y, (tz - z) * FLOOR_WALK); x = tx; y = ty; z = tz; }
  return L;
}
/**
 * 保護者の歩く速さの倍率（1〜4）。お迎えの時刻（p.to）までに子どものところへ着くように、必要なときだけ急ぐ。
 *  早送りでは時計が速く進むので、ふつうの速さだと間に合わず、子どもが部屋で長く待つことになるため
 */
function hurry(a, base) {
  if (a.kind !== "parent" || a.p.escort || !a.path.length || !S.playing) return 1;
  if (a.place === "gone") return a.after ? 4 : 1;          // 子どもを迎えに行くところ（もう時刻を過ぎている）
  if (a.place !== "entrance") return 1;
  const secs = (a.p.to - S.h) / (rateAt(S.h) * S.speed);   // お迎えの時刻までの、画面の上の秒数
  const need = pathLen(a) / Math.max(secs, 0.25);
  return Math.max(1, Math.min(4, need / base));
}
function moveAgents(dt, speed) {
  const base = 11 * speed, step0 = base * dt;
  for (const a of AGENTS) {
    const step = a.kind === "parent" ? step0 * hurry(a, base) : step0;
    if (a.kind === "kid" && a.waitFor) {
      // 迎えに来た保護者が着くまで、その場で待つ
      const par = a.waitFor;
      if (par.path.length || par.hidden) continue;
      a.waitFor = null; a.follow = par;
      par.path = par.after || []; par.after = null;
    }
    if (a.follow && !a.path.length) {
      // 保護者と手をつないで歩く（保護者の左となり）
      a.x = a.follow.x - 1.7; a.y = a.follow.y + 0.25; a.z = a.follow.z;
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
      const [tx, ty, tz = a.z] = a.path[0];
      const dx = tx - a.x, dy = ty - a.y, dz = (tz - a.z) * FLOOR_WALK, d = Math.hypot(dx, dy, dz);
      if (d <= left) { a.x = tx; a.y = ty; a.z = tz; a.path.shift(); left -= d; }
      else { a.x += (dx / d) * left; a.y += (dy / d) * left; a.z += (dz / d / FLOOR_WALK) * left; left = 0; }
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
/** カードは、出来事の場所と重ならない角に置く。そのうえで、建物（1階・2階の箱）にかぶる面積がいちばん小さい角を選ぶ */
function placeCallout(e) {
  const card = $("callout");
  card.style.width = "";
  if (getComputedStyle(card).position !== "absolute") return;
  const wrap = card.parentElement.getBoundingClientRect();
  const m = 12;
  const dpr = view.dpr || 1;
  const toCss = (b) => b && { l: b.l / dpr, t: b.t / dpr, r: b.r / dpr, b: b.b / dpr };
  // 出来事の場所（カードの枠と見取り図のずれを見込んで、まわりに 4px のゆとり）
  const pb = toCss(placeBox(e.at)), box = pb && { l: pb.l - 4, t: pb.t - 4, r: pb.r + 4, b: pb.b + 4 };
  const blds = BLD.map((b) => toCss(bldBox(b)));
  const area = (p, q) => Math.max(0, Math.min(p.r, q.r) - Math.max(p.l, q.l)) * Math.max(0, Math.min(p.b, q.b) - Math.max(p.t, q.t));
  const corners = [["right", "top"], ["left", "bottom"], ["left", "top"], ["right", "bottom"]];
  let pick = corners[0];
  // どの角に置いても出来事の場所にかかるときだけ、カードを少しずつ細くして置き直す（最小は CSS の幅の 75%）
  const w0 = card.offsetWidth;
  for (let f = 1; f >= 0.749; f -= 0.05) {
    if (f < 1) card.style.width = `${Math.round(w0 * f)}px`;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let best = Infinity, hit = 0;
    for (const cn of corners) {
      const l = cn[0] === "left" ? m : wrap.width - cw - m, t = cn[1] === "top" ? m : wrap.height - ch - m;
      const rc = { l, t, r: l + cw, b: t + ch };
      const on = box ? area(rc, box) : 0;
      // 出来事の場所にかからないことを最優先にし、そのうえで建物にかかる面積が小さい角
      const score = (on > 0 ? 1e9 + on : 0) + blds.reduce((sum, b) => sum + area(rc, b), 0);
      if (score < best - 1) { best = score; pick = cn; hit = on; }
    }
    if (!hit) break;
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
 * 描画：立体の見取り図（斜め上から見た箱。2階は1階の右上に浮かせ、階段でつなぐ）
 * ========================================================= */
const cv = $("map");
const ctx = cv.getContext("2d");
let view = { s: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };
const night = document.createElement("canvas");
const nctx = night.getContext("2d");

/** 見る角度：a＝回す角度、t＝上からの傾き、lift＝2階を浮かせる高さ、wall＝奥の壁の高さ、low＝手前と部屋の間の壁の高さ、slab＝床の厚み、th＝壁の厚み */
const ISO = { a: 0.36, t: 0.56, lift: 10.5, wall: 3.4, low: 0.75, slab: 1.3, th: 0.55 };
const CA = Math.cos(ISO.a), SA = Math.sin(ISO.a);
const zOf = (lv) => lv * ISO.lift;
const rawX = (x, y) => x * CA + y * SA;
const rawY = (x, y, z) => (y * CA - x * SA) * ISO.t - z;
/** 見取り図の座標 (x, y, 高さ z) → 画面のピクセル */
const P = (x, y, z = 0) => [view.ox + rawX(x, y) * view.s, view.oy + rawY(x, y, z) * view.s];
const L = (n) => n * view.s;
/** 見取り図の文字：1目盛りに合わせた大きさの TXT 倍。小さい画面でも MIN_PX（CSS の px）より小さくしない */
const TXT = 1.2, MIN_PX = 7;
const FS = (size, min = MIN_PX) => Math.max(L(size * TXT), min * (view.dpr || 1));
/** 札の高さ（画面のピクセル） */
const tagH = (size = 1.45) => FS(size) * 1.6;
/** 手前ほど大きい（左手前から見ている） */
const depth = (x, y) => y * CA - x * SA;

function resize() {
  const r = cv.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.max(1, Math.round(r.width * dpr));
  cv.height = Math.max(1, Math.round(r.height * dpr));
  cv.style.width = `${r.width}px`;
  cv.style.height = `${r.height}px`;
  night.width = Math.ceil(cv.width / 2); night.height = Math.ceil(cv.height / 2);   // 夜の暗さは半分の解像度で作って引き伸ばす（ぼかしなので見た目は同じで、軽い）
  // 画面に収める範囲：敷地・園庭・門と、1階・2階の箱（壁の上に置く「1階」「2階」の札まで）
  const pts = [];
  const box = (x, y, w, h, z0, z1) => { for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) pts.push([px, py, z0], [px, py, z1]); };
  for (const b of BLD) box(b.x, b.y, b.w, b.h, zOf(b.lv) - ISO.slab, zOf(b.lv) + ISO.wall + 3.9);
  box(2, 2, 60, 56, 0, 0);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y, z] of pts) { const u = rawX(x, y), v = rawY(x, y, z); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  const m = 8 * dpr;
  const s = Math.min((cv.width - 2 * m) / (x1 - x0), (cv.height - 2 * m) / (y1 - y0));
  SIZE.clear();
  view = { s, ox: (cv.width - (x1 - x0) * s) / 2 - x0 * s, oy: (cv.height - (y1 - y0) * s) / 2 - y0 * s, w: cv.width, h: cv.height, dpr };
  drawTimeline();
  for (const k of STOCK_KEYS) drawSpark(k);
  if (!$("callout").hidden && S.shown >= 0) placeCallout(ALL_EVENTS[S.shown]);
}

/* ---------- 形を描く道具 ---------- */
function rr(c, x, y, w, h, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
}
function poly(c, pts) {
  c.beginPath();
  pts.forEach(([x, y, z], i) => { const [u, v] = P(x, y, z); if (i) c.lineTo(u, v); else c.moveTo(u, v); });
  c.closePath();
}
function face(c, pts, fill, stroke, lw = 0.14) {
  poly(c, pts);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = L(lw); c.lineJoin = "round"; c.stroke(); }
}
/** 床の長方形（高さ z） */
const flat = (x, y, w, h, z) => [[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z]];
/** 立てた面：(x0, y0)→(x1, y1) の線を、高さ z0〜z1 に立てる */
const stand = (x0, y0, x1, y1, z0, z1) => [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]];

const COL = {
  ground: "#E6E3DA", site: "#EEEBE3", road: "#D3D0C8", grass: "#DCE7D0", grassEdge: "#B7CBA7",
  corridor: "#E9E4D9", floor: "#FBF9F4", floorSoft: "#F4EFE5", storage: "#F1E9DA",
  wallBack: "#FFFFFF", wallSide: "#F0EDE6", wallTop: "#CBC4B7", wallOut: "#DAD4C8", wallOutR: "#C6BFB2",
  slab: "#BDB5A7", slabR: "#AAA294", line: "#D2CCC0", text: "#3F4B49", sub: "#75807D", glass: "#D3E8F3", glassLine: "#7FA9C4",
};

/** 壁（線 x0,y0 → x1,y1。高さ ht）。見える面（手前と左）と上の面を描き、ドアの所は空ける */
function wallSeg(c, x0, y0, x1, y1, z, ht, gaps = []) {
  const horiz = Math.abs(y1 - y0) < 1e-6, t = ISO.th / 2;
  const a = horiz ? Math.min(x0, x1) : Math.min(y0, y1), b = horiz ? Math.max(x0, x1) : Math.max(y0, y1);
  const parts = []; let s = a;
  for (const [g0, g1] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (g0 > s) parts.push([s, Math.min(g0, b)]); s = Math.max(s, g1); }
  if (s < b) parts.push([s, b]);
  if (horiz) parts.reverse();   // 奥（右）から描く
  for (const [p, q] of parts) {
    if (horiz) {
      face(c, stand(p, y0 + t, q, y0 + t, z, z + ht), COL.wallOut);
      face(c, stand(p, y0 - t, p, y0 + t, z, z + ht), COL.wallOutR);
      face(c, flat(p, y0 - t, q - p, 2 * t, z + ht), COL.wallTop);
    } else {
      face(c, stand(x0 - t, p, x0 - t, q, z, z + ht), COL.wallOutR);
      face(c, stand(x0 - t, q, x0 + t, q, z, z + ht), COL.wallOut);
      face(c, flat(x0 - t, p, 2 * t, q - p, z + ht), COL.wallTop);
    }
  }
}
/** ドア（通り道の点）の位置：[x, y, lv] → 壁を空ける幅 */
const DOOR_W = 2.8;
const DOORS = [...new Set(Object.values(DOOR))].map((n) => NODES[n]).concat([[18, 34, 0], [53, 34, 0], [18, 35, 0], [53, 35, 0]]);
function gapsOn(x0, y0, x1, y1, lv) {
  const horiz = Math.abs(y1 - y0) < 1e-6, out = [];
  for (const [dx, dy, dl] of DOORS) {
    if (dl !== lv) continue;
    if (horiz && Math.abs(dy - y0) < 2.2 && dx > Math.min(x0, x1) && dx < Math.max(x0, x1)) out.push([dx - DOOR_W / 2, dx + DOOR_W / 2]);
    if (!horiz && Math.abs(dx - x0) < 1.2 && dy > Math.min(y0, y1) && dy < Math.max(y0, y1)) out.push([dy - DOOR_W / 2, dy + DOOR_W / 2]);
  }
  return out;
}

/** 高い壁（内側の面）。gap の所は入口にして、上に垂れ壁を残す */
function tallWall(c, pts2, z, W, fill, gaps = [], vertical = false) {
  const [[ax, ay], [bx, by]] = pts2;
  let s = vertical ? ay : ax;
  const end = vertical ? by : bx;
  const seg = (p, q, z0, z1) => face(c, vertical ? stand(ax, p, ax, q, z0, z1) : stand(p, ay, q, ay, z0, z1), fill, COL.line, 0.1);
  for (const [g0, g1] of gaps) { seg(s, g0, z, z + W); seg(g0, g1, z + 2.5, z + W); s = g1; }
  seg(s, end, z, z + W);
}
/** 建物の箱：床の厚み・床・奥と右の高い壁（窓つき）・部屋の低い仕切り・手前と左の低い壁 */
function building(c, b, h) {
  const z = zOf(b.lv), x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h, T = ISO.th, W = ISO.wall;
  const stairGap = [[STAIR.y0, STAIR.y1]];
  // 床の厚み（手前の面と左の面）
  face(c, stand(x0, y0, x0, y1, z - ISO.slab, z), COL.slabR);
  face(c, stand(x0, y1, x1, y1, z - ISO.slab, z), COL.slab);
  // 床（廊下）と部屋の床
  face(c, flat(x0, y0, b.w, b.h, z), COL.corridor, COL.line, 0.12);
  const rooms = Object.entries(PLACES).filter(([id, r]) => r.lv === b.lv && r.x >= x0 && r.x < x1 && r.y < y1 && id !== "yard" && id !== "storage");
  for (const [, r] of rooms) face(c, flat(r.x, r.y, r.w, r.h, z), COL.floor);
  // 奥の壁（内側の面）と窓
  tallWall(c, [[x0, y0 + T], [x1 - T, y0 + T]], z, W, COL.wallBack);
  for (const [id, r] of rooms) if (r.y < y0 + 3) {
    const wx0 = r.x + 2.4, wx1 = r.x + r.w - 2.4, broken = id === "r3" && h >= FLOOR2.checkH;
    face(c, stand(wx0, y0 + T + 0.02, wx1, y0 + T + 0.02, z + 1.1, z + 2.7), broken ? "#E7F1F7" : COL.glass, COL.glassLine, 0.12);
    if (broken) crackedGlass(c, (wx0 + wx1) / 2, y0 + T + 0.03, z + 1.9);
  }
  // 右の壁（内側の面）。階段は1階の中から、壁の上をこえて上る
  tallWall(c, [[x1 - T, y0 + T], [x1 - T, y1]], z, W, COL.wallSide, [], true);
  // 壁の上・端
  face(c, [[x0, y0, z + W], [x1, y0, z + W], [x1, y1, z + W], [x1 - T, y1, z + W], [x1 - T, y0 + T, z + W], [x0, y0 + T, z + W]], COL.wallTop);
  face(c, stand(x0, y0, x0, y0 + T, z, z + W), COL.wallOutR);
  face(c, stand(x1 - T, y1, x1, y1, z, z + W), COL.wallOut);
  // 部屋の仕切り（低い壁。ドアの所は空ける）。奥から順に
  const segs = [];
  for (const [, r] of rooms) segs.push([r.x, r.y, r.x + r.w, r.y], [r.x, r.y + r.h, r.x + r.w, r.y + r.h], [r.x, r.y, r.x, r.y + r.h], [r.x + r.w, r.y, r.x + r.w, r.y + r.h]);
  const seen = new Set();
  const uniq = segs.filter((s) => {
    const k = s.map((v) => v.toFixed(1)).join(",");
    if (seen.has(k)) return false;
    seen.add(k);
    const horiz = s[1] === s[3];
    if (horiz && (s[1] < y0 + 2 || s[1] > y1 - 2)) return false;      // 奥の壁・手前の壁に沿う線
    if (!horiz && (s[0] < x0 + 2 || s[0] > x1 - 2)) return false;     // 左の壁・右の壁に沿う線
    return true;
  });
  uniq.sort((p, q) => depth((p[0] + p[2]) / 2, (p[1] + p[3]) / 2) - depth((q[0] + q[2]) / 2, (q[1] + q[3]) / 2));
  for (const sg of uniq) wallSeg(c, ...sg, z, ISO.low, gapsOn(...sg, b.lv));
  // 手前と左の低い外壁（ドアと階段の所は空ける）
  wallSeg(c, x0, y0, x0, y1, z, ISO.low + 0.2, b.lv === 1 ? stairGap : []);
  wallSeg(c, x0, y1, x1, y1, z, ISO.low + 0.2, gapsOn(x0, y1, x1, y1, b.lv));
}
/** ひびの入った窓ガラス */
function crackedGlass(c, x, y, z) {
  c.strokeStyle = "#2F5E7D"; c.lineWidth = L(0.12); c.beginPath();
  [[-2.6, -0.6], [-1.3, 0.7], [1.5, -0.7], [2.7, 0.5], [0.4, 0.8], [-0.4, -0.8]].forEach(([dx, dz]) => {
    const [a, b] = P(x, y, z), [u, v] = P(x + dx, y, z + dz); c.moveTo(a, b); c.lineTo(u, v);
  });
  c.stroke();
}
/** 床に散ったガラス */
function glassOnFloor(c, r) {
  const R = seeded(7), z = zOf(r.lv);
  c.fillStyle = "#8FC3E0"; c.strokeStyle = "#fff"; c.lineWidth = L(0.07);
  for (let i = 0; i < 18; i++) {
    const x = r.x + r.w * 0.5 - 4.5 + R() * 9, y = r.y + 1.6 + R() * 4.2, s = 0.35 + R() * 0.5, a = R() * 6.28;
    poly(c, [[x + Math.cos(a) * s, y + Math.sin(a) * s, z], [x + Math.cos(a + 2.2) * s * 0.7, y + Math.sin(a + 2.2) * s * 0.7, z], [x + Math.cos(a + 4.1) * s * 0.8, y + Math.sin(a + 4.1) * s * 0.8, z]]);
    c.fill(); c.stroke();
  }
}
/** 落ちた照明（天井から外れて床にある） */
function fallenLight(c, r) {
  const z = zOf(r.lv), cx = r.x + r.w * 0.5, cy = r.y + r.h * 0.55, a = -0.5, l = 3.2, w = 0.7;
  const pt = (u, v) => [cx + Math.cos(a) * u - Math.sin(a) * v, cy + Math.sin(a) * u + Math.cos(a) * v, z + 0.05];
  face(c, [pt(-l, -w), pt(l, -w), pt(l, w), pt(-l, w)], "#EDEBE4", "#8D8778", 0.16);
  c.strokeStyle = "#8D8778"; c.lineWidth = L(0.12); c.beginPath();
  for (const [u0, u1] of [[-1.6, -1.1], [1.8, 1.3]]) { const [p, q] = P(...pt(u0, 0).slice(0, 2), zOf(r.lv) + ISO.wall); const [p2, q2] = P(...pt(u1, 0)); c.moveTo(p, q); c.lineTo(p2, q2); }
  c.stroke();
}
function hatchPoly(c, pts, color = "rgba(117,128,125,0.24)") {
  c.save(); poly(c, pts); c.clip();
  const xs = pts.map((p) => P(...p)[0]), ys = pts.map((p) => P(...p)[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), hh = y1 - y0;
  c.strokeStyle = color; c.lineWidth = L(0.3);
  for (let i = -hh; i < x1 - x0; i += L(1.5)) { c.beginPath(); c.moveTo(x0 + i, y1); c.lineTo(x0 + i + hh, y0); c.stroke(); }
  c.restore();
}
/** 2階の部屋が使えないか（発災直後〜点検までは、避難のため2階は空） */
function closed2(id, h) {
  if (h < 1) return false;
  if (h < FLOOR2.checkH) return true;
  return !!FLOOR2.closed[id];
}

/** 階段（1階の廊下の奥から、2階の廊下の端へ上る）。段・けこみ・横の板（ささら）・手すり。下の支えは1階の中だけ */
function stairs(c) {
  const n = 12, { x0, x1, y0, y1 } = STAIR, Z = ISO.lift, dx = (x1 - x0) / n, dz = Z / n;
  // 下の支え（階段の下の三角。1階の右の壁まで）
  const xw = BLD[0].x + BLD[0].w - ISO.th, zw = ((xw - x0) / (x1 - x0)) * Z;
  face(c, [[x0, y1, 0], [xw, y1, zw], [xw, y1, 0]], "rgba(120,112,98,0.10)");
  for (let i = n - 1; i >= 0; i--) {
    face(c, stand(x0 + i * dx, y0, x0 + i * dx, y1, i * dz, (i + 1) * dz), "#E1DACC");                 // けこみ
    face(c, flat(x0 + i * dx, y0, dx, y1 - y0, (i + 1) * dz), "#F5F2EB", "#CFC8BA", 0.08);              // 段
  }
  // ささら（手前の面）：のこぎり形
  const saw = [[x0, y1, 0]];
  for (let i = 0; i < n; i++) saw.push([x0 + i * dx, y1, (i + 1) * dz], [x0 + (i + 1) * dx, y1, (i + 1) * dz]);
  saw.push([x1, y1, Z - ISO.slab], [x0 + 1.2 * dx, y1, -0.15], [x0, y1, -0.15]);
  face(c, saw, "#C9C1B2", "#B3AB9C", 0.1);
  // 手すり
  c.strokeStyle = "#8C8577"; c.lineCap = "round";
  const ry = y1 - 0.1;
  c.lineWidth = L(0.24); c.beginPath();
  { const [a, b] = P(x0, ry, 2.3), [u, v] = P(x1, ry, Z + 2.3); c.moveTo(a, b); c.lineTo(u, v); }
  c.stroke();
  c.lineWidth = L(0.12);
  for (let i = 0; i <= n; i += 2) { const x = x0 + i * dx, [a, b] = P(x, ry, i * dz), [u, v] = P(x, ry, i * dz + 2.3); c.beginPath(); c.moveTo(a, b); c.lineTo(u, v); c.stroke(); }
  c.lineCap = "butt";
}

/** 地面：道路・敷地・園庭（柵）・備蓄倉庫（小屋）・門 */
function ground(c) {
  // 道路（画面の端まで）
  face(c, flat(-200, 52.5, 500, 5.5, 0), COL.road);
  c.save(); c.setLineDash([L(2), L(2)]); c.strokeStyle = "#fff"; c.lineWidth = L(0.3);
  { const [a, b] = P(-200, 55.25), [u, v] = P(300, 55.25); c.beginPath(); c.moveTo(a, b); c.lineTo(u, v); c.stroke(); }
  c.restore();
  // 敷地
  face(c, flat(2, 2, 60, 50.5, 0), COL.site, "#D9D4C9", 0.14);
  // 園庭
  const y = PLACES.yard;
  face(c, flat(y.x, y.y, y.w, y.h, 0), COL.grass, COL.grassEdge, 0.18);
  // 柵（低い）：園庭の手前と右。門の所は空ける
  c.strokeStyle = "#A9BF98"; c.lineWidth = L(0.16);
  // 門
  face(c, flat(54, 50.5, 6, 2, 0), COL.site);
  wallSeg(c, 2, 52.5, 54, 52.5, 0, 0.9);
  wallSeg(c, 60, 52.5, 62, 52.5, 0, 0.9);
  wallSeg(c, 62, 2, 62, 52.5, 0, 0.9);
  for (const gx of [54, 60]) { const [a, b] = P(gx, 52.5, 0), [u, v] = P(gx, 52.5, 2.2); c.strokeStyle = "#8C8577"; c.lineWidth = L(0.45); c.beginPath(); c.moveTo(a, b); c.lineTo(u, v); c.stroke(); }
}
function storageShed(c) {
  const r = PLACES.storage, W = 2.6, T = ISO.th, x1 = r.x + r.w, y1 = r.y + r.h;
  face(c, flat(r.x, r.y, r.w, r.h, 0), COL.storage, COL.line, 0.12);
  tallWall(c, [[r.x, r.y + T], [x1 - T, r.y + T]], 0, W, COL.wallBack);
  tallWall(c, [[x1 - T, r.y + T], [x1 - T, y1]], 0, W, COL.wallSide, [[42.6, 45.4]], true);
  face(c, [[r.x, r.y, W], [x1, r.y, W], [x1, y1, W], [x1 - T, y1, W], [x1 - T, r.y + T, W], [r.x, r.y + T, W]], COL.wallTop);
  face(c, stand(r.x, r.y, r.x, r.y + T, 0, W), COL.wallOutR);
  face(c, stand(x1 - T, y1, x1, y1, 0, W), COL.wallOut);
  // 棚（箱を積んだ棚）
  for (let i = 0; i < 4; i++) face(c, flat(r.x + 1.0, r.y + 1.2 + i * 2.6, 2.4, 1.8, 0.02), "#E2D3B5", "#CDBA97", 0.08);
  wallSeg(c, r.x, r.y, r.x, y1, 0, ISO.low + 0.2);
  wallSeg(c, r.x, y1, x1, y1, 0, ISO.low + 0.2);
}

/* ---------- 文字と札 ---------- */
function text(c, s, px, py, color, size, align = "left", weight = 500, halo = null, min = MIN_PX) {
  const fs = FS(size, min);
  c.font = `${weight} ${fs}px "Noto Sans JP", sans-serif`;
  c.fillStyle = color; c.textAlign = align; c.textBaseline = "alphabetic";
  if (halo) { c.lineJoin = "round"; c.lineWidth = fs * 0.37; c.strokeStyle = halo; c.strokeText(s, px, py); }
  c.fillText(s, px, py);
  c.textAlign = "left";
}
/** 札（角の丸い帯）。(px, py) は左上。right なら右上 */
function tag(c, s, px, py, bg, fg = "#fff", right = false, size = 1.45) {
  const fs = FS(size);
  c.font = `700 ${fs}px "Noto Sans JP", sans-serif`;
  const w = c.measureText(s).width + fs * 0.95, hh = fs * 1.6;
  if (right) px -= w;
  LABELS.push({ kind: "tag", s, l: px, t: py, r: px + w, b: py + hh });
  rr(c, px, py, w, hh, hh / 2); c.fillStyle = bg; c.fill();
  c.fillStyle = fg; c.textBaseline = "middle"; c.fillText(s, px + fs * 0.48, py + hh * 0.53);
  return w;
}
/** 描いた部屋の名前と札の位置（画面のピクセル）。重ならないかをテストで確かめる */
let LABELS = [];
/** 部屋の名前（床の奥の左） */
function roomName(c, r) {
  const [u, v] = P(r.x + 0.9, r.y + 0.6, zOf(r.lv));
  const y = v + Math.max(L(1.7), FS(1.5) * 1.05), fs = FS(1.5);
  text(c, r.label, u, y, COL.text, 1.5, "left", 700, "rgba(255,255,255,0.9)");
  LABELS.push({ kind: "name", s: r.label, l: u, t: y - fs * 0.9, r: u + c.measureText(r.label).width, b: y + fs * 0.15 });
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
/* 正面から見た小さな人。(px, py) は足もと（画面のピクセル）。k は1目盛りのピクセル */
function person(c, px, py, o, k = view.s) {
  const s = o.s, u = (n) => n * k, line = u(0.16);
  const x = px, y = py - u(1.05 * s);   // 体の中心
  c.lineJoin = "round";
  const top = y - u(0.15 * s), bot = y + u(1.05 * s), wt = u(0.62 * s), wb = u(0.85 * s);
  c.beginPath();
  c.moveTo(x - wt, top); c.lineTo(x + wt, top); c.lineTo(x + wb, bot); c.lineTo(x - wb, bot); c.closePath();
  c.fillStyle = o.body; c.fill();
  c.lineWidth = line; c.strokeStyle = o.body === "#FFFFFF" ? "#9AA3A0" : "#fff"; c.stroke();
  if (o.apron) {
    c.beginPath();
    c.moveTo(x - u(0.32 * s), top + u(0.05 * s)); c.lineTo(x + u(0.32 * s), top + u(0.05 * s));
    c.lineTo(x + u(0.36 * s), top + u(0.42 * s)); c.lineTo(x + u(0.66 * s), top + u(0.48 * s));
    c.lineTo(x + u(0.72 * s), bot - u(0.02 * s)); c.lineTo(x - u(0.72 * s), bot - u(0.02 * s));
    c.lineTo(x - u(0.66 * s), top + u(0.48 * s)); c.lineTo(x - u(0.36 * s), top + u(0.42 * s)); c.closePath();
    c.fillStyle = o.apron; c.fill();
    c.lineWidth = u(0.1); c.strokeStyle = o.apron === "#FFFFFF" ? "#B8BFBD" : "#C95A84"; c.stroke();
  }
  if (o.bag) { rr(c, x + u(0.55 * s), y + u(0.25 * s), u(0.5 * s), u(0.55 * s), u(0.1)); c.fillStyle = "#8A5A3C"; c.fill(); }
  const hy = y - u(0.62 * s), hr = u(0.5 * s);
  c.beginPath(); c.arc(x, hy, hr, 0, Math.PI * 2);
  c.fillStyle = SKIN; c.fill(); c.lineWidth = line; c.strokeStyle = "#fff"; c.stroke();
  if (o.hair) { c.beginPath(); c.arc(x, hy, hr, Math.PI * 1.02, Math.PI * 1.98); c.closePath(); c.fillStyle = o.hair; c.fill(); }
  if (o.hat) {
    c.beginPath(); c.arc(x, hy - u(0.08 * s), hr * 1.02, Math.PI, 0); c.closePath(); c.fillStyle = o.hat; c.fill();
    c.beginPath(); c.ellipse(x, hy - u(0.06 * s), hr * 1.38, hr * 0.3, 0, 0, Math.PI * 2);
    c.fill(); c.lineWidth = u(0.1); c.strokeStyle = "#fff"; c.stroke();
  }
  if (o.cap) {
    rr(c, x - u(0.42 * s), hy - u(0.95 * s), u(0.84 * s), u(0.6 * s), u(0.2 * s));
    c.fillStyle = "#FFFFFF"; c.fill(); c.lineWidth = u(0.1); c.strokeStyle = "#9AA3A0"; c.stroke();
  }
}
/* 横になって眠る人（頭＋ふとん）。(px, py) は床の位置 */
function sleeper(c, px, py, s, blanket, k = view.s) {
  const u = (n) => n * k, y = py - u(0.3 * s);
  rr(c, px - u(0.55 * s), y - u(0.45 * s), u(1.75 * s), u(0.9 * s), u(0.35 * s));
  c.fillStyle = blanket; c.fill(); c.lineWidth = u(0.14); c.strokeStyle = "#fff"; c.stroke();
  c.beginPath(); c.arc(px - u(0.75 * s), y, u(0.42 * s), 0, Math.PI * 2);
  c.fillStyle = SKIN; c.fill(); c.stroke();
}

/** 部屋の箱（床から壁の高さまで）の、画面上の範囲（canvas のピクセル） */
function placeBox(id) {
  const r = PLACES[id];
  if (!r) return null;
  const z = zOf(r.lv), pts = [];
  for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) pts.push(P(x, y, z), P(x, y, z + ISO.wall));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
}
/** 敷地（園庭・倉庫・門まで）の画面上の範囲 */
function groundBox() {
  const pts = [[2, 2], [62, 2], [2, 52.5], [62, 52.5]].map(([x, y]) => P(x, y, 0));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
}
function bldBox(b) {
  const z = zOf(b.lv), pts = [];
  for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) pts.push(P(x, y, z - ISO.slab), P(x, y, z + ISO.wall));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) };
}

/** 足もとの影（まとめて1回で塗る）。眠っている人には付けない */
function shadows(c, list, nightNow) {
  c.beginPath();
  for (const a of list) {
    const moving = (a.path && a.path.length) || a.follow;
    if (!moving && (a.kind === "kid" ? nightNow : a.state === "rest")) continue;
    const s = a.kind === "kid" ? (a.age <= 2 ? LOOK.infant.s : LOOK.child.s) : 1.5;
    const [u, v] = P(a.x, a.y, zOf(a.z || 0));
    c.moveTo(u + L(0.75 * s), v); c.ellipse(u, v, L(0.75 * s), L(0.24 * s), 0, 0, Math.PI * 2);
  }
  c.fillStyle = "rgba(40,48,46,0.16)"; c.fill();
}
function drawAgent(c, a, time, nightNow, sk, h) {
  const moving = (a.path && a.path.length) || a.follow;
  let x = a.x, y = a.y;
  if (!moving && a.kind === "kid" && !nightNow && S.view === "play") { x += Math.sin(time / 900 + a.ph) * 0.35; y += Math.cos(time / 1100 + a.ph) * 0.25; }
  const [px, py] = P(x, y, zOf(a.z || 0));
  if (a.follow && !a.path.length) {
    // 手をつなぐ線
    const [qx, qy] = P(a.follow.x, a.follow.y, zOf(a.follow.z || 0));
    c.beginPath(); c.moveTo(px + L(0.7), py - L(1.0)); c.lineTo(qx - L(0.9), qy - L(1.25));
    c.lineWidth = L(0.18); c.strokeStyle = SKIN; c.stroke();
  }
  if (a.kind === "kid") {
    const look = a.age <= 2 ? LOOK.infant : LOOK.child;
    if (nightNow && !moving) sleeper(c, px, py, look.s, look.body);
    else person(c, px, py, look);
  } else if (a.kind === "parent") {
    person(c, px, py, LOOK.parent);
  } else if (a.state === "rest" && !moving) {
    sleeper(c, px, py, 1.15, "#9AA3A0");
    text(c, "z", px + L(1.45), py - L(0.9), "#5E6866", 1.0 / TXT, "center", 700, null, 0);
  } else {
    person(c, px, py, LOOK[a.s.role] || LOOK.office);
    if (a.s.id === "cook1" && carrying(h) === "hall" && moving && sk.water.left > 0) {
      rr(c, px + L(0.9), py - L(1.2), L(1.3), L(1.2), L(0.2)); c.fillStyle = "#3B7DD8"; c.fill();
      c.lineWidth = L(0.15); c.strokeStyle = "#fff"; c.stroke();
    }
  }
}

/** 動かない絵（地面・建物・階段）は、別の canvas に一度だけ描いておき、毎回はそれを貼る（key や大きさが変わったら描き直す） */
const LAYERS = {};
function layer(c, name, key, paint) {
  let ly = LAYERS[name];
  if (!ly || ly.key !== key || ly.w !== view.w || ly.h !== view.h || ly.s !== view.s || ly.ox !== view.ox) {
    const cvs = ly ? ly.cv : document.createElement("canvas");
    cvs.width = view.w; cvs.height = view.h;
    const g = cvs.getContext("2d");
    g.clearRect(0, 0, view.w, view.h);
    paint(g);
    LAYERS[name] = ly = { cv: cvs, key, w: view.w, h: view.h, s: view.s, ox: view.ox };
  }
  c.drawImage(ly.cv, 0, 0);
}
function drawMap(time) {
  const c = ctx, h = S.h;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = COL.ground; c.fillRect(0, 0, view.w, view.h);
  // 揺れ
  if (h < 0.03 && S.view === "play") { const a = L(0.5) * (1 - h / 0.03); c.translate(Math.sin(time * 0.06) * a, Math.cos(time * 0.05) * a); }
  const checked = h >= FLOOR2.checkH;
  const sk = stockAt(h);
  const nightNow = isNight(h) && h > 1;
  // 人を、いる階ごとに分ける（階段の途中は階段といっしょに描く）
  const vis = AGENTS.filter((a) => !a.hidden);
  const byDepth = (p, q) => depth(p.x, p.y) - depth(q.x, q.y);
  const g1 = vis.filter((a) => (a.z || 0) < 0.02).sort(byDepth);
  const gs = vis.filter((a) => (a.z || 0) >= 0.02 && (a.z || 0) <= 0.98).sort((p, q) => (q.z || 0) - (p.z || 0));
  const g2 = vis.filter((a) => (a.z || 0) > 0.98).sort(byDepth);
  // 地面・園庭・倉庫・2階（いちばん奥）。動かない部分は、作っておいた絵を使う
  layer(c, "back", checked, (g) => {
    ground(g);
    text(g, "道路", ...P(1, 57.3), COL.sub, 1.5);
    { const [u, v] = P(57, 51.9); text(g, "門", u, v, COL.sub, 1.35, "center"); }
    storageShed(g);
    building(g, BLD[1], h);
  });
  for (const id of SECOND) {
    const r = PLACES[id];
    if (closed2(id, h)) hatchPoly(c, flat(r.x, r.y, r.w, r.h, zOf(1)), FLOOR2.closed[id] && checked ? "rgba(200,64,46,0.22)" : undefined);
  }
  if (checked) { glassOnFloor(c, PLACES.r3); fallenLight(c, PLACES.play2); }
  shadows(c, g2, nightNow);
  for (const a of g2) drawAgent(c, a, time, nightNow, sk, h);
  // 1階（いちばん手前）。階段は1階の中から上るので、奥の人と手前の人のあいだに描く
  // 階段より奥（廊下より奥の部屋）の人 → 階段 → 階段の途中の人 → 手前の人 の順に描く
  layer(c, "first", 0, (g) => building(g, BLD[0], h));
  const behind = g1.filter((a) => a.y < STAIR.y0 && a.x > STAIR.x0 - 8), front = g1.filter((a) => !behind.includes(a));
  shadows(c, behind, nightNow);
  for (const a of behind) drawAgent(c, a, time, nightNow, sk, h);
  stairs(c);
  shadows(c, gs, nightNow);
  for (const a of gs) drawAgent(c, a, time, nightNow, sk, h);
  shadows(c, front, nightNow);
  for (const a of front) drawAgent(c, a, time, nightNow, sk, h);

  // 出来事の場所を光らせる（床の輪郭と、壁の高さまでの柱）
  if (!$("callout").hidden && S.shown >= 0) {
    const r = PLACES[ALL_EVENTS[S.shown].at];
    if (r) {
      const p = 0.5 + 0.5 * Math.sin(time / 260), z = zOf(r.lv);
      const col = `rgba(228,111,46,${0.5 + 0.45 * p})`;
      face(c, flat(r.x - 0.4, r.y - 0.4, r.w + 0.8, r.h + 0.8, z + 0.02), `rgba(228,111,46,${0.06 + 0.06 * p})`, col, 0.55);
    }
  }

  // 夜（停電）：暗くし、起きている職員の懐中電灯だけ明るい
  const dk = darkness(h);
  if (dk > 0.01) {
    nctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    nctx.globalCompositeOperation = "source-over";
    nctx.clearRect(0, 0, view.w, view.h);
    nctx.fillStyle = `rgba(14,22,40,${0.5 * dk})`; nctx.fillRect(0, 0, view.w, view.h);
    nctx.globalCompositeOperation = "destination-out";
    for (const a of AGENTS) {
      if (a.hidden || a.kind !== "staff" || a.state === "rest" || a.place === "gone") continue;
      const [u, v] = P(a.x, a.y, zOf(a.z || 0));
      const g = nctx.createRadialGradient(u, v - L(1), 0, u, v - L(1), L(5.5));
      g.addColorStop(0, "rgba(0,0,0,0.75)"); g.addColorStop(1, "rgba(0,0,0,0)");
      nctx.fillStyle = g; nctx.beginPath(); nctx.arc(u, v - L(1), L(5.5), 0, Math.PI * 2); nctx.fill();
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(night, 0, 0, night.width, night.height, 0, 0, night.width * 2, night.height * 2);
  }

  // 部屋の名前と札（人と暗さの上に描いて、いつでも読めるように）
  c.setTransform(1, 0, 0, 1, 0, 0);
  LABELS = [];
  for (const r of Object.values(PLACES)) roomName(c, r);
  /** 部屋の札：横は真ん中、奥行きは手前寄り（奥の左にある部屋の名前にかからないように）。row：0＝基準、1＝ひとつ下 */
  const tr = (id, s, bg, row = 0) => {
    const r = PLACES[id], [u, v] = P(r.x + r.w / 2, r.y + r.h * 0.76, zOf(r.lv));
    const fs = FS(1.45), hh = tagH();
    c.font = `700 ${fs}px "Noto Sans JP", sans-serif`;
    return tag(c, s, u - (c.measureText(s).width + fs * 0.95) / 2, v - hh / 2 + row * hh * 1.16, bg);
  };
  SECOND.forEach((id) => {
    if (!closed2(id, h)) return;
    if (checked && FLOOR2.closed[id]) { tr(id, FLOOR2.closed[id], "#C8402E", 0.55); tr(id, "使用中止", "#5F6B69", -0.55); }
    else tr(id, "点検待ち", "#5F6B69");
  });
  if (h >= 0.01) tr("kitchen", "給食停止", "#5F6B69");
  if (nightNow) { const r = PLACES.hall, [u, v] = P(r.x + r.w - 0.6, r.y + 0.6, 0); tag(c, "子どもが眠る", u, v - L(0.2), "#4A57A6", "#fff", true); }
  // 要請中：なくなって区へ要請したもの（72時間のあいだ届かない）
  const req = REQS.filter((r) => r.h <= h).map((r) => r.label);
  if (req.length) { const r = PLACES.office, [u, v] = P(r.x + 0.8, r.y + r.h - 0.6, 0); tag(c, `要請中：${req.join("・")}`, u, v - tagH(), "#4A57A6"); }
  // 備蓄倉庫：尽きた物の札
  { const r = PLACES.storage; let [u, v] = P(r.x + 1.2, r.y + 6.2, 0); for (const k of STOCK_KEYS) if (sk[k].out) { tag(c, `${STOCK[k].label} 0`, u, v, "#C8402E"); v += tagH() * 1.12; } }
  // 「1階」「2階」「階段」の札
  for (const b of BLD) { const [u, v] = P(b.x, b.y, zOf(b.lv) + ISO.wall); tag(c, b.label, u - L(0.6), v - tagH(1.7) - L(0.6), "#1E2E48", "#fff", false, 1.7); }
  { const [u, v] = P((STAIR.x0 + STAIR.x1) / 2, STAIR.y1, ISO.lift / 2); tag(c, "階段", u + L(1.2), v - L(0.4), "rgba(255,255,255,0.92)", COL.text, false, 1.3); }
  legend(c);
}

let legendBox = null;
/** 凡例：画面の右下（ふたつの箱のすきま） */
function legend(c) {
  const k = view.s * 0.92 * 1.12, u = (n) => n * k;
  const rows = [
    [LOOK.infant, "子ども 0〜2歳（赤い帽子・黄色）"],
    [LOOK.child, "子ども 3〜5歳（赤い帽子・水色）"],
    [LOOK.care, "保育士（ピンクのエプロン）"],
    [LOOK.cook, "調理員（白い帽子）"],
    [LOOK.office, "園長・主任・事務（紺）・看護師（緑）"],
    ["rest", "仮眠中の職員・眠る子ども"],
    [LOOK.parent, "保護者（お迎え・送り）"],
  ];
  const w = u(33), hh = u(5.2 + rows.length * 2.05), m = 8 * view.dpr;
  // 置き場所：四すみのうち、建物・園庭にかぶる面積がいちばん小さい所（はじめは左上）
  const boxes = [...BLD.map(bldBox), groundBox()];
  const area = (p, q) => Math.max(0, Math.min(p.r, q.r) - Math.max(p.l, q.l)) * Math.max(0, Math.min(p.b, q.b) - Math.max(p.t, q.t));
  let x0 = m, y0 = m, best = Infinity;
  for (const [lx, ty] of [[m, m], [view.w - w - m, view.h - hh - m], [m, view.h - hh - m], [view.w - w - m, m]]) {
    const sc = boxes.reduce((a, b) => a + area({ l: lx, t: ty, r: lx + w, b: ty + hh }, b), 0);
    if (sc < best - 1) { best = sc; x0 = lx; y0 = ty; }
  }
  legendBox = { l: x0, t: y0, r: x0 + w, b: y0 + hh };
  rr(c, x0, y0, w, hh, u(1)); c.fillStyle = "rgba(255,255,255,0.94)"; c.fill();
  c.strokeStyle = "#E4E0D6"; c.lineWidth = u(0.2); c.stroke();
  c.font = `700 ${u(1.55)}px "Noto Sans JP", sans-serif`; c.fillStyle = COL.text; c.textBaseline = "alphabetic";
  c.fillText("見かた", x0 + u(1.2), y0 + u(2.7));
  c.font = `500 ${u(1.42)}px "Noto Sans JP", sans-serif`;
  rows.forEach(([o, t], i) => {
    const x = x0 + u(2.4), y = y0 + u(5.0 + i * 2.05);
    if (o === "rest") sleeper(c, x + u(0.3), y + u(0.4), 0.8, "#9AA3A0", k);
    else person(c, x, y + u(0.75), { ...o, s: o.s * 0.75 }, k);
    c.fillStyle = "#2E3A38"; c.fillText(t, x + u(2.1), y + u(0.55));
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
  setText("clock", clockOf(h));
  setText("daynight", darkness(h) > 0.5 ? "夜・停電" : "昼・停電");
  const s = st || staffAt(h);
  const kids = s.kids, total = kids.reduce((a, b) => a + b, 0);
  setText("v-kids", total);
  setText("v-kids-sub", `0〜2歳 ${kids[0] + kids[1] + kids[2]}・3〜5歳 ${kids[3] + kids[4] + kids[5]}`);
  const lvS = s.care >= s.need ? "ok" : "bad";
  setRow("row-care", lvS);
  setText("v-care", s.care);
  setText("v-care-sub", `配置基準で必要 ${s.need} 名`);
  setText("v-staff", s.onsite);
  setText("v-staff-sub", `仮眠 ${s.rest}・電話や受付 ${s.task}`);
  setText("v-life", `電気 ×　水道 ${h >= 2.5 ? "×" : "○"}　電話 △`);
  const sk = stockAt(h);
  for (const k of STOCK_KEYS) {
    const o = sk[k];
    const lv = o.out ? "bad" : o.rate <= 0 ? "ok" : o.hours < 6 ? "bad" : o.hours < 24 ? "warn" : "ok";
    setRow(`row-${k}`, lv);
    setText(`v-${k}`, Math.round(o.left));
    setText(`v-${k}-sub`, o.out ? (REQS.some((r) => r.key === k && r.h <= h) ? "なくなった・要請中（届かない）" : "なくなった") : o.rate <= 0 ? (k === "water" || k === "toilet") && h < 2.5 ? "水道が使える" : "使う人がいない" : `残り約${Math.floor(o.hours)}時間分`);
    drawSpark(k);
  }
  drawTimeline();
  updateControls();
}
/** 文字が変わったときだけ書き換える（書き換えると配置の計算がやり直しになるため） */
function setText(el, v) {
  if (typeof el === "string") el = $(el);
  v = String(v);
  if (el.textContent !== v) el.textContent = v;
}
function setRow(id, lv) {
  const r = $(id);
  if (r.dataset.lv === lv) return;
  r.dataset.lv = lv;
  r.classList.remove("lv-ok", "lv-warn", "lv-bad");
  r.classList.add(`lv-${lv}`);
  r.querySelector(".lv").textContent = LV[lv];
}

/** 小さな折れ線（その時刻までの残りの推移）。先の結果は見せない */
function drawSpark(k) {
  const c = $(`sp-${k}`);
  if (!c) return;
  const r = sizeOf(c);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const n0 = Math.round(S.h / DT);
  if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); c.dataset.n = ""; }
  else if (c.dataset.n === String(n0)) return;   // 線が伸びていなければ描き直さない
  c.dataset.n = String(n0);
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
/** 線グラフと時間軸の大きさ（CSS ピクセル）。毎回測ると、数字を書き換えるたびに配置の計算がやり直しになって重いので、大きさが変わったときだけ測る */
const SIZE = new Map();
function sizeOf(el) {
  let r = SIZE.get(el);
  if (!r) { const b = el.getBoundingClientRect(); r = { width: b.width, height: b.height }; SIZE.set(el, r); }
  return r;
}
function drawTimeline() {
  const r = sizeOf(tl);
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
  g.font = `700 ${Math.max(12.5, hh * 0.24)}px "Noto Sans JP", sans-serif`; g.textBaseline = "alphabetic";
  for (let d = 0; d < 4; d++) {
    const h0 = d === 0 ? 0 : 13.5 + (d - 1) * 24;
    g.fillStyle = "#75807D"; g.textAlign = "left";
    g.fillText(`${d + 1}日目`, x(h0) + 3, hh * 0.3);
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
  setText(b.querySelector(".lbl"), S.playing ? "一時停止" : S.h >= END_H ? "おわり" : "再生");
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
  // パネルや時間軸の大きさが変わったら（ふりがなの切りかえなど）、線グラフと時間軸を測り直して描き直す
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => { SIZE.clear(); drawTimeline(); for (const k of STOCK_KEYS) drawSpark(k); });
    ro.observe(tl);
    for (const k of STOCK_KEYS) { const c = $(`sp-${k}`); if (c) ro.observe(c); }
  }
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
      const b = placeBox(id), c = cv.getBoundingClientRect(), d = view.dpr || 1;
      return b ? { left: c.left + b.l / d, top: c.top + b.t / d, right: c.left + b.r / d, bottom: c.top + b.b / d } : null;
    },
    /** 立体の見取り図の配置（CSS ピクセル）：canvas・1階と2階の箱・敷地・凡例 */
    layout() {
      const c = cv.getBoundingClientRect(), d = view.dpr || 1;
      const css = (b) => b && { left: c.left + b.l / d, top: c.top + b.t / d, right: c.left + b.r / d, bottom: c.top + b.b / d };
      return { map: { left: c.left, top: c.top, right: c.right, bottom: c.bottom }, b1: css(bldBox(BLD[0])), b2: css(bldBox(BLD[1])), ground: css(groundBox()), legend: css(legendBox) };
    },
    /** 部屋の名前と札の位置（CSS ピクセル。見取り図の左上が 0） */
    labels() { const d = view.dpr || 1; return LABELS.map((o) => ({ ...o, l: o.l / d, t: o.t / d, r: o.r / d, b: o.b / d })); },
    /** 階段：1階の中（廊下の奥）から上り、2階の廊下の端に着く */
    stairInside() {
      const b = BLD[0], f = BLD[1];
      return STAIR.x0 > b.x && STAIR.x0 < b.x + b.w && STAIR.y0 > b.y && STAIR.y1 < b.y + b.h && Math.abs(STAIR.x1 - f.x) < 1e-6 && NODES.s1[0] === STAIR.x0 && NODES.s2[0] === STAIR.x1;
    },
    /** 2階の部屋の人が、2階の高さにいるか（lv＝1）。1階・園庭の人は lv＝0 */
    floorsOk() {
      return AGENTS.filter((a) => !a.hidden && !(a.path && a.path.length) && !a.follow).every((a) => {
        const p = PLACES[a.place];
        return !p || Math.abs(a.z - p.lv) < 1e-6;
      });
    },
    settings: { CFG, CUSTOM, DEFAULTS },
    model: { stockAt, staffAt, kidsByAge, needStaff, clockOf, hourOf, summary, SIM, NEEDS, LIFE },
    agents() {
      // stairs：階段の途中の人、floor2：2階にいる人
      const n = { kid: 0, staff: 0, parent: 0, moving: 0, stairs: 0, floor2: 0 };
      for (const a of AGENTS) if (!a.hidden) { n[a.kind]++; if (a.path && a.path.length) n.moving++; if (a.z > 0.02 && a.z < 0.98) n.stairs++; if (a.z >= 0.98) n.floor2++; }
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
    /** 人の一覧（場所・位置・動いているか・保護者を待っているか） */
    people() {
      return AGENTS.filter((a) => !a.hidden).map((a) => ({ kind: a.kind, id: a.kind === "kid" ? a.k.id : a.kind === "parent" ? a.p.id : a.s.id, place: a.place, x: a.x, y: a.y, z: a.z || 0, moving: !!(a.path && a.path.length), follow: !!a.follow, waiting: !!a.waitFor, bed: !!a.bed }));
    },
    sleepers() {
      return AGENTS.filter((a) => !a.hidden && a.bed).map((a) => ({ kind: a.kind, x: a.x, y: a.y, moving: !!(a.path && a.path.length) }));
    },
  };
  window.__bcpReady = true;
  requestAnimationFrame(loop);
}
init();

