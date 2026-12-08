/* =========================================================
 * 保育所72時間シミュレーション（試作版）
 *  講師が画面を映し、7つの場面で全員が判断する。判断の結果は、その後の
 *  子どもの人数・職員・備蓄の数字に引き継がれる。偶然の要素はなし（同じ選択なら毎回同じ結果）。
 *  - 計算：model の simulate()。0.25時間ごとに「その時刻に園にいる人数 × 消費量」で減らす
 *  - 画面：見取り図（左）・残りの数字（右）・出来事と判断（下）・解説・結果
 *  - テスト用フック：window.__bcp
 * ========================================================= */
import { svg, injectSprite } from "../../3d/icons.js?v=20261207";
import {
  ENG, AGES, PRESENT, REMAIN, STAFF_TOTAL, HOIKUSHI, STOCK, STOCK_KEYS, RATE, RATIO, SRC,
  END_H, SUPPLY_H, STOCK_START_H, SCENES, REOPEN_A, POINTS,
} from "./data.js?v=20261207";

/* ---------- 文言の記法 ---------- */
const furi = (s) => String(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, "<ruby>$1<rt>$2</rt></ruby>");
const plain = (s) => String(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, "$1");
const sum = (a) => a.reduce((x, y) => x + y, 0);
const ceilDiv = (n, r) => (n > 0 ? Math.ceil(n / r) : 0);

/* =========================================================
 * モデル（画面から独立。テストからも呼べる）
 * ========================================================= */
/** 発災からの経過時間 → 「2日目 15:00」 */
export function clockOf(h) {
  const t = 10.5 + h;
  const day = Math.floor(t / 24) + 1;
  const m = Math.round(((t % 24) * 60) / 15) * 15;
  const hh = Math.floor(m / 60) % 24, mm = m % 60;
  return `${day}日目 ${hh}:${String(mm).padStart(2, "0")}`;
}

/** 配置基準から必要な保育士の数（4・5歳はまとめて25：1） */
export function needStaff(k) {
  return ceilDiv(k[0], RATIO[0]) + ceilDiv(k[1], RATIO[1]) + ceilDiv(k[2], RATIO[2]) + ceilDiv(k[3], RATIO[3]) + ceilDiv(k[4] + k[5], RATIO[45]);
}

/** 場面 id 時点で園に残っている子ども（年齢別） */
export function kidsAt(id, d) {
  return REMAIN[d[3] === "B" ? "B" : "A"][id].slice();
}

/**
 * 場面 id 時点の職員（onsite＝園にいる人数／able＝動ける保育士／care＝保育に当たれる保育士）
 *  場面5・6・7は、前の場面の判断の結果が反映される
 */
export function staffAt(id, d) {
  if (id <= 2) return { onsite: STAFF_TOTAL, able: HOIKUSHI, care: HOIKUSHI };
  if (id <= 4) return { onsite: STAFF_TOTAL, able: HOIKUSHI, care: d[3] === "B" ? HOIKUSHI - 2 : HOIKUSHI };
  if (id === 5) return { onsite: STAFF_TOTAL, able: HOIKUSHI, care: HOIKUSHI };
  if (id === 6) return d[5] === "B" ? { onsite: STAFF_TOTAL, able: 6, care: 6 } : { onsite: 15, able: 10, care: 10 };
  return d[5] === "B" ? { onsite: 10, able: 8, care: 8 } : { onsite: 13, able: 11, care: 11 };
}

/** 夜（場面5→6）に園にいる職員 */
const nightOnsite = (d) => (d[5] === "B" ? STAFF_TOTAL : STAFF_TOTAL - 2);

/** 時刻 h に園にいる人（備蓄の消費に使う） */
function popAt(h, d) {
  const mult = d[4] === "B" ? 2.5 : 1;
  const S = (id) => SCENES[id - 1].h;
  if (h < S(5)) return { kids: kidsAt(4, d), staff: STAFF_TOTAL, mult };
  if (h < S(6)) return { kids: kidsAt(5, d), staff: nightOnsite(d), mult };
  if (h < S(7)) return { kids: kidsAt(6, d), staff: staffAt(6, d).onsite, mult };
  const kids = kidsAt(7, d);
  // 3日目の日中（9:00〜18:00）は、再開の判断で受け入れた子どももいる
  if (h < S(7) + 9) {
    if (d[7] === "A") REOPEN_A.forEach((n, i) => (kids[i] += n));
    if (d[7] === "B") PRESENT.forEach((n, i) => (kids[i] = n));
  }
  return { kids, staff: staffAt(7, d).onsite, mult };
}

/** 1時間あたりの消費量 */
export function ratesOf(p) {
  const k = p.kids, all = sum(k);
  return {
    water: ((all * RATE.waterChild.v + p.staff * RATE.waterAdult.v) * p.mult) / 24,
    food: ((all - k[0] + p.staff) * RATE.meals.v) / 24,
    milk: (k[0] * RATE.milk.v) / 24,
    diaper: ((k[0] + k[1] + k[2]) * RATE.diaper.v) / 24,
    toilet: ((k[3] + k[4] + k[5] + p.staff) * RATE.toilet.v) / 24,
  };
}

/** 支援物資（場面6の判断で中身が変わる。2日目15:00に届く） */
export function supplyOf(d) {
  if (d[6] === "A") return { water: 120, food: 60, milk: 24, diaper: 100, toilet: 150 };
  if (d[6] === "B") return { water: 120, food: 60, milk: 0, diaper: 40, toilet: 0 };
  return null;
}

/**
 * 備蓄の計算：断水（1日目13:00）から uptoH まで。
 *  戻り値 stock（残り）・out（尽きた時刻。なければ null）・rate（uptoH 時点の1時間あたりの消費）
 */
export function simulate(d, uptoH = END_H) {
  const stock = {}, out = {};
  STOCK_KEYS.forEach((k) => { stock[k] = STOCK[k].amount; out[k] = null; });
  const dt = 0.25;
  let supplied = false;
  for (let h = STOCK_START_H; h < uptoH - 1e-9; h += dt) {
    if (!supplied && h >= SUPPLY_H) {
      const s = supplyOf(d);
      if (s) STOCK_KEYS.forEach((k) => { stock[k] += s[k]; if (s[k] > 0 && stock[k] > 0) out[k] = null; });
      supplied = true;
    }
    const r = ratesOf(popAt(h, d));
    const step = Math.min(dt, uptoH - h);
    STOCK_KEYS.forEach((k) => {
      if (stock[k] <= 0) return;
      stock[k] -= r[k] * step;
      if (stock[k] <= 0) { stock[k] = 0; if (out[k] === null) out[k] = h + step; }
    });
  }
  return { stock, out, rate: ratesOf(popAt(Math.max(uptoH, STOCK_START_H), d)) };
}

/** 場面 id の状態（画面と結果で使う） */
export function snapshot(id, d) {
  const sc = SCENES[id - 1];
  const kids = kidsAt(id, d);
  const st = staffAt(id, d);
  const sim = simulate(d, sc.h);
  return { sc, kids, st, need: needStaff(kids), sim, water: sc.h >= STOCK_START_H };
}

/** 再開（場面7）の判断で必要になる保育士と、受け入れる子ども */
export function reopenCheck(d) {
  const st = staffAt(7, d);
  if (d[7] === "A") { const k = kidsAt(7, d).map((n, i) => n + REOPEN_A[i]); return { kids: sum(k), need: needStaff(k), able: st.able }; }
  if (d[7] === "B") return { kids: sum(PRESENT), need: needStaff(PRESENT), able: st.able };
  if (d[7] === "C") { const k = kidsAt(7, d); return { kids: sum(k), need: needStaff(k), able: st.able }; }
  return null;
}

/** ヒヤリハットの数（判断 B などで増える） */
export function hiyari(d) {
  return ["1", "2", "4", "6"].filter((k) => d[k] === "B").length;
}

/* =========================================================
 * 画面
 * ========================================================= */
const $ = (id) => document.getElementById(id);
const S = { idx: 0, d: {}, view: "intro" };

const ROOMS = [
  ["r0", "0歳"], ["r1", "1歳"], ["r2", "2歳"], ["office", "事務室"],
  ["hall", "ホール"], ["kitchen", "調理室"], ["entrance", "玄関"],
  ["r3", "3歳（2階）"], ["r4", "4歳（2階）"], ["r5", "5歳（2階）"], ["storage", "倉庫"],
  ["yard", "園庭"],
];

/** 見取り図：場面ごとに、どの部屋にだれがいるか */
function placement(id, d) {
  const P = {};
  ROOMS.forEach(([k]) => (P[k] = { kids: 0, staff: 0, tag: "", cls: "" }));
  const kids = kidsAt(id, d), st = staffAt(id, d);
  const need = (n, r) => ceilDiv(n, r);
  let care = st.care;
  const put = (room, n, r) => { P[room].kids += n; const s = Math.min(care, need(n, r)); P[room].staff += s; care -= s; };
  const second = ["r3", "r4", "r5"];
  if (id === 1) {
    ["r0", "r1", "r2", "r3", "r4", "r5"].forEach((r, i) => put(r, kids[i], [3, 5, 6, 15, 25, 25][i]));
  } else if (id <= 3 && !(id === 3 && d[2] === "B")) {
    put("yard", sum(kids), 6);
    P.yard.cls = "is-here";
  } else if (id === 3) {
    ["r0", "r1", "r2", "r3", "r4", "r5"].forEach((r, i) => put(r, kids[i], [3, 5, 6, 15, 25, 25][i]));
    second.forEach((r) => { P[r].tag = "未点検"; P[r].cls = "is-alert"; });
  } else if (id <= 5) {
    ["r0", "r1", "r2"].forEach((r, i) => put(r, kids[i], [3, 5, 6][i]));
    put("hall", kids[3] + kids[4] + kids[5], 15);
    second.forEach((r) => { P[r].tag = d[2] === "B" ? "未点検" : "使用中止"; P[r].cls = d[2] === "B" ? "is-alert" : "is-closed"; });
  } else {
    put("hall", sum(kids), 6);
    second.forEach((r) => { P[r].tag = d[2] === "B" ? "未点検" : "使用中止"; P[r].cls = d[2] === "B" ? "is-alert" : "is-closed"; });
  }
  // 保育に当たっていない職員（園長・主任・看護師・調理員・事務、余った保育士）は事務室・調理室に
  const others = st.onsite - (st.care - care);
  if (id >= 2 && id <= 3 && !(id === 3 && d[2] === "B")) P.yard.staff += others;
  else { P.kitchen.staff += Math.min(3, others); P.office.staff += Math.max(0, others - 3); }
  if (id >= 4) { P.kitchen.tag = "給食停止"; P.kitchen.cls = "is-closed"; }
  P.storage.tag = "備蓄";
  if (id === 3 && d[3] === "B") { P.office.tag = "電話係 2名"; P.office.cls = "is-alert"; }
  // 支援物資（場面6で判断 → 場面7と結果で表示）
  if (S.view === "result" || id === 7) {
    if (d[6] === "A") { P.hall.tag = "物資コーナー"; P.hall.cls = "is-supply"; }
    if (d[6] === "B") { P.entrance.tag = "物資で通路がふさがる"; P.entrance.cls = "is-alert"; }
  }
  return P;
}

function renderMap(id) {
  const P = placement(id, S.d);
  $("map").innerHTML = ROOMS.map(([k, name]) => {
    const p = P[k];
    const who = [];
    if (p.kids) who.push(`<span class="who">${svg("child", "", 16)}子ども ${p.kids}</span>`);
    if (p.staff) who.push(`<span class="who">${svg("adult", "", 16)}職員 ${p.staff}</span>`);
    return `<div class="room room-${k} ${p.cls}"><span class="room-name">${name}</span>${who.join("")}${p.tag ? `<span class="room-tag">${p.tag}</span>` : ""}</div>`;
  }).join("");
}

/** 数字の状態：ok（24時間以上）／warn（6〜24時間）／bad（6時間未満・尽きた） */
function levelOf(hoursLeft, empty) {
  if (empty || hoursLeft < 6) return "bad";
  if (hoursLeft < 24) return "warn";
  return "ok";
}
const LV = { ok: "十分", warn: "注意", bad: "不足" };

function renderPanel(id) {
  const snap = snapshot(id, S.d);
  const rows = [];
  const kidsN = sum(snap.kids);
  rows.push(`<div class="row"><span class="k">${svg("child", "", 18)}園に残る子ども</span><span class="v"><b>${kidsN}</b> 名</span></div>`);
  const sl = snap.st.care >= snap.need ? "ok" : "bad";
  rows.push(`<div class="row lv-${sl}"><span class="k">${svg("adult", "", 18)}保育に当たれる保育士</span><span class="v"><b>${snap.st.care}</b> 名 <small>必要 ${snap.need} 名</small><i class="lv">${LV[sl]}</i></span></div>`);
  if (id >= 4) {
    const rate = S.d[3] === "B" ? 30 : 70;
    rows.push(`<div class="row"><span class="k">${svg("phone", "", 18)}連絡が届いた保護者</span><span class="v"><b>約${rate}</b> %</span></div>`);
  }
  STOCK_KEYS.forEach((k) => {
    const left = snap.sim.stock[k];
    const r = snap.sim.rate[k];
    const hrs = r > 0 ? left / r : Infinity;
    const empty = left <= 0.0001 && r > 0;
    const lv = snap.water ? levelOf(hrs, empty) : "ok";
    const pct = Math.max(0, Math.min(100, (left / STOCK[k].amount) * 100));
    const sub = !snap.water ? "まだ使っていない" : empty ? `${clockOf(snap.sim.out[k])}に尽きた` : r > 0 ? `残り約${Math.floor(hrs)}時間分` : "使う人がいない";
    rows.push(`<div class="row lv-${lv}"><span class="k">${STOCK[k].label}</span><span class="v"><b>${Math.round(left)}</b> ${STOCK[k].unit} <small>${sub}</small><i class="lv">${LV[lv]}</i></span><span class="meter"><span style="width:${pct.toFixed(1)}%"></span></span></div>`);
  });
  const life = id >= 4 ? "電気 × ・ 水道 × ・ 通信 △" : "電気 × ・ 水道 ○ ・ 通信 △";
  rows.push(`<div class="row row-life"><span class="k">${svg("bolt", "", 18)}電気・水道・通信</span><span class="v">${life}</span></div>`);
  const hy = hiyari(Object.fromEntries(Object.entries(S.d).filter(([k]) => Number(k) < id)));
  if (hy) rows.push(`<div class="row lv-warn"><span class="k">${svg("warn", "", 18)}ヒヤリハット</span><span class="v"><b>${hy}</b> 件</span></div>`);
  $("panel-rows").innerHTML = rows.join("");
}

function renderCard() {
  const sc = SCENES[S.idx];
  const chosen = S.d[sc.id];
  $("scene-no").textContent = `場面 ${sc.id} / ${SCENES.length}`;
  $("scene-title").textContent = sc.title;
  $("scene-clock").textContent = sc.clock;
  $("event").innerHTML = `<span>${furi(sc.event)}</span>`;
  $("question").innerHTML = `<span>${furi(sc.question)}</span>`;
  $("options").innerHTML = sc.options.map((o, i) => `<button type="button" class="opt${chosen === o.key ? " is-chosen" : ""}${chosen && chosen !== o.key ? " is-dim" : ""}" data-key="${o.key}" aria-pressed="${chosen === o.key}"><span class="opt-key">${o.key}</span><span class="opt-label">${plain(o.label)}</span><span class="opt-num" aria-hidden="true">${i + 1}</span></button>`).join("");
  const res = chosen ? sc.options.find((o) => o.key === chosen).result : "";
  $("result").hidden = !chosen;
  $("result").innerHTML = chosen ? `${svg("check", "", 18)}<span>${furi(res)}</span>` : "";
  $("btn-next").disabled = !chosen;
  $("btn-next").querySelector(".lbl").textContent = S.idx === SCENES.length - 1 ? "結果を見る" : "次へ";
  $("btn-back").disabled = S.idx === 0;
}

function render() {
  const id = SCENES[S.idx].id;
  renderMap(id);
  renderPanel(id);
  renderCard();
}

function choose(key) {
  const sc = SCENES[S.idx];
  if (!sc.options.some((o) => o.key === key)) return;
  S.d[sc.id] = key;
  // 後ろの場面の判断は、この判断の結果が変わるので取り消す
  Object.keys(S.d).forEach((k) => { if (Number(k) > sc.id) delete S.d[k]; });
  render();
}

function next() {
  if (!S.d[SCENES[S.idx].id]) return;
  if (S.idx < SCENES.length - 1) { S.idx++; render(); }
  else showResult();
}

function back() {
  if (S.view === "result") { S.view = "play"; $("result-screen").hidden = true; render(); return; }
  if (S.idx > 0) { S.idx--; render(); }
}

/* ---------- 解説 ---------- */
function showExplain() {
  const sc = SCENES[S.idx];
  const src = [...new Set([...(sc.src || []), "cfa15"])].map((k) => `<li><a href="${SRC[k].url}" target="_blank" rel="noopener">${SRC[k].label}</a></li>`).join("");
  $("ex-title").textContent = `場面 ${sc.id}　${sc.title}　解説`;
  $("ex-body").innerHTML = `<p>${furi(sc.explain)}</p><p class="ex-src-h">出典・参考</p><ul class="ex-src">${src}</ul>`;
  $("explain").hidden = false;
  $("ex-close").focus();
}
function hideExplain() { $("explain").hidden = true; }

/* ---------- 結果 ---------- */
function showResult() {
  S.view = "result";
  const d = S.d;
  const sim = simulate(d, END_H);
  const stockRows = STOCK_KEYS.map((k) => {
    const out = sim.out[k];
    const lv = out !== null ? "bad" : sim.stock[k] / Math.max(1e-9, sim.rate[k]) < 24 ? "warn" : "ok";
    return `<tr class="lv-${lv}"><th>${STOCK[k].label}</th><td>${out !== null ? `<b>${clockOf(out)}に尽きた</b>` : `残り ${Math.round(sim.stock[k])} ${STOCK[k].unit}`}</td><td><i class="lv">${LV[lv]}</i></td></tr>`;
  }).join("");
  const re = reopenCheck(d);
  const reLv = re.able >= re.need ? "ok" : "bad";
  const reText = d[7] === "C" ? `休園を続けた（園に残る子ども ${re.kids} 名）` : `受け入れ ${re.kids} 名：必要な保育士 ${re.need} 名、出勤できる保育士 ${re.able} 名`;
  const points = SCENES.map((sc) => {
    const [kind, text] = POINTS[sc.id][d[sc.id]];
    const o = sc.options.find((x) => x.key === d[sc.id]);
    return `<tr class="pt-${kind}"><th>場面${sc.id}　${sc.title}</th><td>${o.key}　${plain(o.label)}</td><td><div>${kind === "good" ? svg("check", "", 16) : svg("warn", "", 16)}<span>${text}</span></div></td></tr>`;
  }).join("");
  $("rs-stock").innerHTML = stockRows;
  $("rs-reopen").innerHTML = `<span class="lv-${reLv}"><i class="lv">${d[7] === "C" ? "休園" : reLv === "ok" ? "足りる" : "足りない"}</i></span><span>${reText}</span>`;
  const outs = STOCK_KEYS.filter((k) => sim.out[k] !== null).map((k) => STOCK[k].label);
  $("rs-misc").innerHTML = `<li>保護者への連絡：1時間で約${d[3] === "B" ? 30 : 70}%に届いた</li><li>ヒヤリハット：${hiyari(d)} 件</li>${outs.length ? `<li class="rs-out">${svg("warn", "", 16)}<span>${outs.join("・")}は72時間もたなかった。職員の分も含めて、備蓄の量を見直す</span></li>` : `<li>備蓄は72時間もった</li>`}`;
  $("rs-points").innerHTML = points;
  $("result-screen").hidden = false;
  $("result-screen").scrollTop = 0;
}

/* ---------- はじめる・やり直す ---------- */
function start() {
  S.idx = 0; S.d = {}; S.view = "play";
  $("intro").hidden = true;
  $("result-screen").hidden = true;
  $("app").hidden = false;
  render();
}
function restart() {
  S.view = "intro";
  $("result-screen").hidden = true;
  $("app").hidden = true;
  $("intro").hidden = false;
}

/* ---------- ふりがな（初期値 OFF・kiken3d-furi に保存） ---------- */
function setFuri(on) {
  document.documentElement.classList.toggle("furi-on", on);
  document.querySelectorAll(".furi-toggle").forEach((b) => {
    b.setAttribute("aria-checked", String(on));
    const s = b.querySelector(".ft-state");
    if (s) s.textContent = on ? "ON" : "OFF";
  });
  try { localStorage.setItem("kiken3d-furi", on ? "1" : "0"); } catch (e) { /* 保存できなくても続ける */ }
}

/* ---------- 起動 ---------- */
function init() {
  injectSprite();
  document.querySelectorAll("[data-furi]").forEach((el) => { el.innerHTML = furi(el.innerHTML); });
  document.querySelectorAll("[data-icon]").forEach((el) => { el.insertAdjacentHTML("afterbegin", svg(el.dataset.icon, "", Number(el.dataset.size || 18))); });
  $("eng-name").textContent = ENG;
  $("intro-ages").innerHTML = AGES.map((a, i) => `<span>${a} ${PRESENT[i]}</span>`).join("");
  $("btn-start").addEventListener("click", start);
  $("options").addEventListener("click", (e) => { const b = e.target.closest(".opt"); if (b) choose(b.dataset.key); });
  $("btn-next").addEventListener("click", next);
  $("btn-back").addEventListener("click", back);
  $("btn-explain").addEventListener("click", showExplain);
  $("ex-close").addEventListener("click", hideExplain);
  $("explain").addEventListener("click", (e) => { if (e.target === $("explain")) hideExplain(); });
  $("rs-print").addEventListener("click", () => window.print());
  $("rs-back").addEventListener("click", back);
  $("rs-again").addEventListener("click", restart);
  document.querySelectorAll(".furi-toggle").forEach((b) => b.addEventListener("click", () => setFuri(!document.documentElement.classList.contains("furi-on"))));
  setFuri(document.documentElement.classList.contains("furi-on"));
  addEventListener("keydown", (e) => {
    if (e.target.closest && e.target.closest("input, textarea")) return;
    if (!$("explain").hidden) { if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); hideExplain(); } return; }
    if (S.view === "intro") { if (e.key === "Enter" && document.activeElement === document.body) start(); return; }
    if (S.view === "result") { if (e.key === "ArrowLeft") back(); return; }
    const n = Number(e.key);
    if (n >= 1 && n <= SCENES[S.idx].options.length) { choose(SCENES[S.idx].options[n - 1].key); return; }
    if (e.key === "ArrowRight" || (e.key === "Enter" && !(document.activeElement && document.activeElement.closest("button")))) { e.preventDefault(); next(); }
    else if (e.key === "ArrowLeft") back();
    else if (e.key === "e" || e.key === "E") showExplain();
  });
  window.__bcp = {
    get state() { return { view: S.view, idx: S.idx, d: { ...S.d } }; },
    start, choose, next, back, showExplain, hideExplain,
    simulate, snapshot, reopenCheck, needStaff, clockOf, hiyari, SCENES,
  };
  window.__bcpReady = true;
}
init();
