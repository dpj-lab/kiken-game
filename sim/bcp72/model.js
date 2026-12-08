/* =========================================================
 * 保育所72時間シミュレーション：計算（画面から独立。テストからも呼べる）
 *  - 偶然の要素なし（乱数は種を固定）。同じ設定なら毎回同じ動きと数字になる
 *  - 子ども・職員・保護者の「その時刻にいる場所」は時刻 h だけで決まる（どこへ飛んでも再現できる）
 *  - 備蓄は 0.05 時間（3分）ごとに「その時刻に園にいる人数 × 消費量」で減らし、72時間分を先に計算しておく
 * ========================================================= */
import {
  PRESENT, RATIO, REMAIN_CURVE, RETURNERS, STAFF, STAFF_ON, TASKS, NIGHTS, STOCK, STOCK_KEYS, MILK_LIQUID,
  RATE, WATER_CUT_H, END_H, EVENTS, RUNOUT, POWDER_NOTE, SHORT, FLOOR2, REQUEST, REQUEST_TEXT,
} from "./data.js?v=20261217";

export const DT = 0.05;
const N = Math.round(END_H / DT);

/** 発災からの時間 → 「2日目 15:00」 */
export function clockOf(h) {
  const t = 10.5 + h;
  const day = Math.floor(t / 24) + 1;
  const m = Math.floor(((t % 24) * 60) / 5 + 1e-6) * 5;
  return `${day}日目 ${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
/** その時刻の時（0〜24） */
export const hourOf = (h) => (10.5 + h) % 24;

const ceilDiv = (n, r) => (n > 0 ? Math.ceil(n / r) : 0);
/** 配置基準から必要な保育士の数（4・5歳はまとめて25：1） */
export function needStaff(k) {
  return ceilDiv(k[0], RATIO[0]) + ceilDiv(k[1], RATIO[1]) + ceilDiv(k[2], RATIO[2]) + ceilDiv(k[3], RATIO[3]) + ceilDiv(k[4] + k[5], RATIO[45]);
}

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** 残る子どもの数の曲線から、n 人目が帰る時刻を求める */
function timeWhenRemain(r) {
  for (let i = 1; i < REMAIN_CURVE.length; i++) {
    const [h0, n0] = REMAIN_CURVE[i - 1], [h1, n1] = REMAIN_CURVE[i];
    if (r <= n0 && r >= n1 && n0 !== n1) return h0 + ((n0 - r) / (n0 - n1)) * (h1 - h0);
  }
  return END_H + 1;
}

/* ---------- 子ども ---------- */
export const KIDS = [];
PRESENT.forEach((n, age) => { for (let i = 0; i < n; i++) KIDS.push({ id: KIDS.length, age, home: `r${age}` }); });
{
  const R = rng(72);
  const order = KIDS.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  order.forEach((k, i) => { k.pick = timeWhenRemain(KIDS.length - i - 0.5); });
  // 3日目に戻る子（1〜5歳で、それまでに帰っていた子から）
  const ret = order.filter((k) => k.age >= 1 && k.pick < RETURNERS.arrive[0] - 6).slice(0, RETURNERS.count);
  ret.forEach((k, i) => {
    const f = ret.length > 1 ? i / (ret.length - 1) : 0;
    k.ret = [RETURNERS.arrive[0] + f * (RETURNERS.arrive[1] - RETURNERS.arrive[0]), RETURNERS.leave[0] + f * (RETURNERS.leave[1] - RETURNERS.leave[0])];
  });
  KIDS.forEach((k) => { k.u = R(); k.v = R(); });
}
export const kidPresent = (k, h) => h < k.pick || (k.ret && h >= k.ret[0] && h < k.ret[1]);

/** 子どもがいる場所（gone＝園の外） */
export function kidPlace(k, h) {
  if (!kidPresent(k, h)) return "gone";
  if (h < 0.05) return k.home;
  if (h < 1) return "yard";
  const night = isNight(h);
  if (night) return "hall";
  if (k.age === 0) return "r0";
  if (k.age <= 2) return "r1";
  if (h >= FLOOR2.checkH) { const room = Object.keys(FLOOR2.use).find((r) => FLOOR2.use[r] === k.age); if (room) return room; }
  return "hall";
}
/** 夜（子どもはホールで眠る）：19:30〜6:30 */
export function isNight(h) { const t = hourOf(h); return t >= 19.5 || t < 6.5; }
/** 暗さ（0〜1）：停電しているので、日没後は暗い */
export function darkness(h) {
  const t = hourOf(h);
  const ramp = (a, b, x) => Math.max(0, Math.min(1, (x - a) / (b - a)));
  if (t >= 12) return ramp(16.5, 18.5, t);
  return 1 - ramp(5, 6.5, t);
}

export function kidsByAge(h) {
  const k = [0, 0, 0, 0, 0, 0];
  KIDS.forEach((c) => { if (kidPresent(c, h)) k[c.age]++; });
  return k;
}

/* ---------- 保護者（お迎え） ---------- */
export const PARENTS = [];
KIDS.forEach((k) => {
  PARENTS.push({ id: `p${k.id}`, kid: k.id, from: k.pick - 0.6, to: k.pick });
  if (k.ret) PARENTS.push({ id: `q${k.id}`, kid: k.id, from: k.ret[1] - 0.6, to: k.ret[1] });
});
/** none＝まだ来ていない / entrance＝玄関で待つ / gone＝子どもと帰った */
export function parentPlace(p, h) {
  if (h < p.from || p.from > END_H) return "none";
  if (h < p.to) return "entrance";
  return "gone";
}

/* ---------- 職員 ---------- */
export const staffOn = (s, h) => (STAFF_ON[s.id] || [[0, END_H + 1]]).some(([a, b]) => h >= a && h < b);
const TASK_OF = Object.fromEntries(TASKS.map((t) => [t.id, t]));

/** 夜の仮眠：その時刻に休んでいるか（園にいる職員を2組に分けて交代） */
export function resting(s, h) {
  const idx = STAFF.indexOf(s);
  for (const [a, m, b] of NIGHTS) {
    if (h >= a && h < m) return idx % 2 === 0;
    if (h >= m && h < b) return idx % 2 === 1;
  }
  return false;
}

/** 調理員1：水を倉庫からホールへ運ぶ（断水のあと、2時間ごと） */
export function carrying(h) {
  if (h < WATER_CUT_H || h >= 31) return null;
  const t = (h - WATER_CUT_H) % 2;
  if (t < 0.25) return "storage";
  if (t < 0.6) return "hall";
  return null;
}

/**
 * その時刻の職員の状態。place：いる場所 / state：care（保育）・task（電話など）・rest（仮眠）・other（保育以外の職種）・gone
 *  保育士は、子どもがいる部屋へ配置基準の人数ずつ割り振る
 */
export function staffAt(h) {
  const kids = kidsByAge(h);
  const out = {};
  const careIds = [];
  for (const s of STAFF) {
    if (!staffOn(s, h)) { out[s.id] = { place: "gone", state: "gone" }; continue; }
    if (resting(s, h)) { out[s.id] = { place: "office", state: "rest" }; continue; }
    if (h < 1) {
      out[s.id] = { place: s.role === "care" ? null : (h < 0.05 ? (s.role === "cook" ? "kitchen" : "office") : "yard"), state: s.role === "care" ? "care" : "other" };
      if (s.role === "care") careIds.push(s.id);
      continue;
    }
    const task = TASK_OF[s.id];
    if (task && h >= task.from && h < task.to) { out[s.id] = { place: task.place, state: "task", label: task.label }; continue; }
    if (s.role === "care") { careIds.push(s.id); out[s.id] = { place: null, state: "care" }; continue; }
    let place = "office";
    if (s.role === "cook") place = s.id === "cook1" && carrying(h) ? carrying(h) : "kitchen";
    if (s.role === "chief") place = "entrance";
    if (s.role === "nurse") place = "hall";
    out[s.id] = { place, state: "other" };
  }
  // 子どもがいる場所ごとに必要な保育士
  const groups = {};
  KIDS.forEach((c) => { const p = kidPlace(c, h); if (p !== "gone") (groups[p] ||= [0, 0, 0, 0, 0, 0])[c.age]++; });
  const order = Object.keys(groups).sort();
  const want = order.map((p) => [p, Math.max(1, needStaff(groups[p]))]);
  let i = 0;
  for (const [p, n] of want) for (let j = 0; j < n && i < careIds.length; j++) out[careIds[i++]].place = p;
  // 余った保育士は、子どもの多い場所へ順に
  const big = [...order].sort((a, b) => groups[b].reduce((x, y) => x + y, 0) - groups[a].reduce((x, y) => x + y, 0));
  let r = 0;
  for (; i < careIds.length; i++) out[careIds[i]].place = big.length ? big[r++ % big.length] : "office";
  const need = needStaff(kids);
  const care = careIds.length;
  const onsite = STAFF.filter((s) => staffOn(s, h)).length;
  const rest = STAFF.filter((s) => out[s.id].state === "rest").length;
  const task = STAFF.filter((s) => out[s.id].state === "task").length;
  return { byId: out, kids, need, care, onsite, rest, task };
}

/* ---------- 備蓄（先に72時間分を計算） ---------- */
function ratesAt(h, water) {
  const k = kidsByAge(h);
  const all = k.reduce((a, b) => a + b, 0);
  const staff = STAFF.filter((s) => staffOn(s, h)).length;
  const cut = h >= WATER_CUT_H;
  return {
    water: cut ? (all * RATE.waterChild + staff * RATE.waterAdult) / 24 : 0,   // 子ども1.5L・大人3L（1人1日）
    food: ((all - k[0] + staff) * RATE.meals) / 24,
    milk: (k[0] * RATE.milk) / 24,
    diaper: ((k[0] + k[1] + k[2]) * RATE.diaper) / 24,
    toilet: cut ? ((k[3] + k[4] + k[5] + staff) * RATE.toilet) / 24 : 0,
    powderOk: !cut || water > 0,
    people: all + staff,
  };
}

/** series[key][i]：時刻 i*DT の残り（ミルクは「いま使える量」） / runouts：尽きた時刻 */
export const SIM = (() => {
  const s = {}; STOCK_KEYS.forEach((k) => (s[k] = STOCK[k].amount));
  let liquid = MILK_LIQUID, powder = STOCK.milk.amount - MILK_LIQUID;
  const series = Object.fromEntries(STOCK_KEYS.map((k) => [k, new Float32Array(N + 1)]));
  const rate = Object.fromEntries(STOCK_KEYS.map((k) => [k, new Float32Array(N + 1)]));
  const runouts = [];
  const empty = Object.fromEntries(STOCK_KEYS.map((k) => [k, false]));
  let powderLost = false;
  const need = Object.fromEntries(STOCK_KEYS.map((k) => [k, 0]));
  let life = 0;   // 生活用水（別枠）：断水のあと、園にいる人数 × 1人1日17L
  for (let i = 0; i <= N; i++) {
    const h = i * DT;
    const r = ratesAt(h, s.water);
    if (i < N) STOCK_KEYS.forEach((k) => { need[k] += r[k] * DT; });
    if (i < N && h >= WATER_CUT_H) life += ((r.people * RATE.lifeWater) / 24) * DT;   // 足りていたら使った量（72時間で必要だった量）
    const milkUsable = liquid + (r.powderOk ? powder : 0);
    s.milk = milkUsable;
    STOCK_KEYS.forEach((k) => {
      series[k][i] = Math.max(0, s[k]);
      rate[k][i] = r[k];
      const isEmpty = s[k] <= 1e-6 && (k !== "water" || h >= WATER_CUT_H) && r[k] > 0;
      if (isEmpty && !empty[k]) runouts.push({ key: k, h });
      empty[k] = s[k] <= 1e-6;
    });
    if (!r.powderOk && !powderLost && powder > 0 && liquid < STOCK.milk.amount) { powderLost = true; }
    // 次の時刻へ
    STOCK_KEYS.forEach((k) => { if (k !== "milk") s[k] = Math.max(0, s[k] - r[k] * DT); });
    let m = r.milk * DT;
    if (r.powderOk) { const a = Math.min(powder, m); powder -= a; m -= a; }
    liquid = Math.max(0, liquid - m);
  }
  return { series, rate, runouts, need, life };
})();

const idx = (h) => Math.max(0, Math.min(N, Math.round(h / DT)));
/** 時刻 h の備蓄：left（残り）・rate（1時間あたり）・hours（いまの減り方で残り何時間）・out（尽きている） */
export function stockAt(h) {
  const i = idx(h);
  const o = {};
  STOCK_KEYS.forEach((k) => {
    const left = SIM.series[k][i], r = SIM.rate[k][i];
    o[k] = { left, rate: r, hours: r > 0 ? left / r : Infinity, out: left <= 1e-6 && r > 0 };
  });
  return o;
}

/** 保育士が配置基準を下回る時間帯 */
export const SHORTAGES = (() => {
  const list = [];
  let cur = null;
  for (let i = 0; i <= N; i++) {
    const h = i * DT;
    const st = staffAt(h);
    const short = st.care < st.need;
    if (short && !cur) cur = { from: h, care: st.care, need: st.need };
    if (!short && cur) { cur.to = h; list.push(cur); cur = null; }
  }
  if (cur) { cur.to = END_H; list.push(cur); }
  return list.filter((x) => x.to - x.from >= 0.25);
})();

/** すべての出来事（決まった出来事＋計算で決まった出来事）を時刻順に */
/**
 * 出来事の文言に入れる数字（人数を入力で変えても、文言の数字が計算と合うように）
 *  data.js の EVENTS で、title・body が関数のときに使う
 */
const SHORT_LABEL = { water: "水", food: "非常食", milk: "ミルク", diaper: "おむつ", toilet: "簡易トイレ" };
const onsiteAt = (h) => STAFF.filter((s) => staffOn(s, h)).length;
export const EVENT_CTX = {
  kids: (h) => kidsByAge(h).reduce((a, b) => a + b, 0),
  onsite: onsiteAt,
  leaving: (h) => STAFF.filter((s) => staffOn(s, h - DT) && !staffOn(s, h)).length,
  arriving: (h) => STAFF.filter((s) => !staffOn(s, h - DT) && staffOn(s, h)).length,
  tasks: TASKS.length,
  /** 園長・主任（いなければ「職員」） */
  leaders: ["head", "chief"].filter((r) => STAFF.some((x) => x.role === r)).map((r) => ({ head: "園長", chief: "主任" })[r]).join("と") || "職員",
  ages: (h) => kidsByAge(h),
  /** 2階で過ごす年齢（4・5歳）の子がいるか（点検の前は3〜5歳） */
  upstairs: (h) => { const k = kidsByAge(h); return (h < FLOOR2.checkH ? k[3] : 0) + k[4] + k[5] > 0; },
  returners: KIDS.filter((k) => k.ret).length,
  requested: SIM.runouts.some((r) => r.h + REQUEST.delay < END_H),
  /** その時刻にもう園にないもの（「水もおむつも、もう園にはない。」） */
  outText(h) {
    const keys = STOCK_KEYS.filter((k) => SIM.runouts.some((r) => r.key === k && r.h <= h));
    if (!keys.length) return "";
    const names = keys.map((k) => SHORT_LABEL[k]);
    return names.length === 1 ? `${names[0]}は、もう園にはない。` : `${names.join("も")}も、もう園にはない。`;
  },
};
const resolve = (v) => (typeof v === "function" ? v(EVENT_CTX) : v);

export const ALL_EVENTS = (() => {
  const ev = EVENTS.filter((e) => !(e.skip && e.skip(EVENT_CTX))).map(({ skip, ...e }) => ({ ...e, title: resolve(e.title), body: resolve(e.body) }));
  const seen = {};
  for (const r of SIM.runouts) {
    const d = RUNOUT[r.key];
    let body = d.body;
    const again = seen[r.key]; seen[r.key] = true;
    if (r.key === "water" && kidsByAge(r.h)[0] > 0) body += POWDER_NOTE;
    ev.push({ h: r.h, kind: "bad", at: d.at, title: again ? d.title.replace("がなくなった", "が、またなくなった") : d.title, body: again ? `支援で届いた分も尽きた。${body}` : body, point: d.point, key: r.key });
  }
  // なくなったら区へ要請する（でも72時間のあいだは届かない）
  for (const r of SIM.runouts) {
    const h = r.h + REQUEST.delay;
    if (h >= END_H) continue;
    const label = STOCK[r.key].label;
    ev.push({ h, kind: "supply", at: REQUEST.at, title: `区へ${label}を要請。でも届かない`, body: REQUEST_TEXT.body(label), point: REQUEST_TEXT.point, request: r.key });
  }
  for (const s of SHORTAGES) {
    ev.push({ h: s.from + 0.01, kind: "bad", at: SHORT.at, title: SHORT.title, body: `保育に当たれる保育士は${s.care}名。配置基準で必要なのは${s.need}名。`, point: SHORT.point, key: "staff" });
  }
  ev.sort((a, b) => a.h - b.h);
  return ev;
})();

/**
 * どれくらいあったらよかったか：72時間で必要だった量（足りていたら使った量）と、園の備蓄との差
 *  need は切り上げ（水は2Lペットボトルの本数も出す）
 */
export const NEEDS = STOCK_KEYS.map((k) => {
  const unitRound = { water: 2, food: 1, milk: 1, diaper: 1, toilet: 1 }[k];
  const need = Math.ceil(SIM.need[k] / unitRound) * unitRound;
  const have = STOCK[k].amount;
  return { key: k, label: STOCK[k].label, unit: STOCK[k].unit, have, need, short: Math.max(0, need - have), out: SIM.runouts.find((r) => r.key === k)?.h ?? null };
});

/**
 * 生活用水（手洗い・洗面・片づけ）：備蓄の飲料水とは別枠。72時間で要った量（10L単位に切り上げ）
 *  perDay：1人1日の量 / bottles：2Lペットボトルにすると何本か / tanks：20Lのポリタンクで何個か
 */
export const LIFE = (() => {
  const need = Math.ceil(SIM.life / 10) * 10;
  return { perDay: RATE.lifeWater, need, bottles: Math.ceil(need / 2), tanks: Math.ceil(need / 20) };
})();

/** 最後のふりかえり：尽きたもの（時刻つき）と、保育士が足りなかった時間 */
export function summary() {
  return {
    runouts: SIM.runouts.map((r) => ({ ...r, label: STOCK[r.key].label })),
    shortages: SHORTAGES,
    requests: SIM.runouts.filter((r) => r.h + REQUEST.delay < END_H).map((r) => ({ key: r.key, h: r.h + REQUEST.delay, label: STOCK[r.key].label })),
    needs: NEEDS,
    life: LIFE,
  };
}
