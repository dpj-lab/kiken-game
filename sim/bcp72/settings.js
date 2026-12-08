/* =========================================================
 * 保育所72時間シミュレーション：自分の園の数字（入力の項目・保存・読み込み）
 *  - 空欄の項目は教材の値（DEFAULTS）で計算する
 *  - 入力した数字はこの端末の localStorage だけに保存する（どこにも送らない）
 *  - data.js が読み込み時にこれを使って、人数・備蓄・出来事の数字を組み立てる
 * ========================================================= */

export const SETTINGS_KEY = "bcp72-settings-v1";

/**
 * 入力の項目
 *  group：kids（当日の子ども）・staff（職員）・stock（備蓄）
 *  def：教材の値（空欄のとき） / min・max：入力できる範囲
 */
export const FIELDS = [
  { key: "name", group: "name", label: "園名", type: "text", def: "プレップ保育園", max: 20 },
  { key: "k0", group: "kids", label: "0歳", unit: "名", def: 8, min: 0, max: 30 },
  { key: "k1", group: "kids", label: "1歳", unit: "名", def: 14, min: 0, max: 30 },
  { key: "k2", group: "kids", label: "2歳", unit: "名", def: 14, min: 0, max: 30 },
  { key: "k3", group: "kids", label: "3歳", unit: "名", def: 16, min: 0, max: 30 },
  { key: "k4", group: "kids", label: "4歳", unit: "名", def: 16, min: 0, max: 30 },
  { key: "k5", group: "kids", label: "5歳", unit: "名", def: 17, min: 0, max: 30 },
  { key: "care", group: "staff", label: "保育士", unit: "名", def: 16, min: 1, max: 40 },
  { key: "other", group: "staff", label: "保育士以外の職員", sub: "園長・主任・看護師・調理員・事務など", unit: "名", def: 7, min: 0, max: 12 },
  { key: "water", group: "stock", label: "飲料水", unit: "L", def: 150, min: 0, max: 5000 },
  { key: "food", group: "stock", label: "非常食", unit: "食", def: 300, min: 0, max: 10000 },
  { key: "powder", group: "stock", label: "粉ミルク", unit: "回分", def: 36, min: 0, max: 1000 },
  { key: "liquid", group: "stock", label: "液体ミルク", unit: "本", def: 6, min: 0, max: 300 },
  { key: "diaper", group: "stock", label: "おむつ", unit: "枚", def: 100, min: 0, max: 5000 },
  { key: "toilet", group: "stock", label: "簡易トイレ", unit: "回分", def: 300, min: 0, max: 10000 },
];

export const DEFAULTS = Object.fromEntries(FIELDS.map((f) => [f.key, f.def]));

/** 入力の文字を数字に（全角数字・カンマ・空白も受け付ける）。空欄は null */
export function parseNum(s) {
  const t = String(s ?? "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[,，\s]/g, "");
  if (t === "") return null;
  return /^\d+$/.test(t) ? Number(t) : NaN;
}

/**
 * 入力（キー → 文字）を確かめる。空欄は保存しない（＝教材の値）
 *  戻り値：{ values（保存する値）, errors（キー → 理由） }
 */
export function validate(raw) {
  const values = {}, errors = {};
  for (const f of FIELDS) {
    const s = raw[f.key];
    if (f.type === "text") {
      const t = String(s ?? "").trim();
      if (t) values[f.key] = t.slice(0, f.max);
      continue;
    }
    const n = parseNum(s);
    if (n === null) continue;
    if (Number.isNaN(n)) errors[f.key] = "数字で入れてください";
    else if (n < f.min || n > f.max) errors[f.key] = `${f.min}〜${f.max}で入れてください`;
    else values[f.key] = n;
  }
  const kids = [0, 1, 2, 3, 4, 5].reduce((a, i) => a + (values[`k${i}`] ?? DEFAULTS[`k${i}`]), 0);
  if (kids < 1 && !errors.k0) errors.k0 = "子どもを1名以上にしてください";
  return { values, errors };
}

/**
 * localStorage が使えない環境（埋め込み表示など）では、URL の # のあとに入れて読み込み直す
 *  （# のあとはサーバーに送られない）
 */
const HASH = "#bcp72=";
function fromHash() {
  try { return location.hash.startsWith(HASH) ? decodeURIComponent(location.hash.slice(HASH.length)) : null; } catch { return null; }
}

/** 保存してある値（なければ {}） */
export function loadSaved() {
  try {
    const o = JSON.parse(fromHash() ?? localStorage.getItem(SETTINGS_KEY) ?? "{}");
    if (!o || typeof o !== "object") return {};
    const raw = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
    return validate(raw).values;   // 壊れた値・範囲外の値は使わない
  } catch { return {}; }
}

/** 保存して、読み込み直す（その数字で計算し直す） */
export function saveAndReload(values) {
  const has = Object.keys(values).length > 0;
  let ok = true;
  try {
    if (has) localStorage.setItem(SETTINGS_KEY, JSON.stringify(values));
    else localStorage.removeItem(SETTINGS_KEY);
  } catch { ok = false; }
  const base = location.href.split("#")[0];
  try {
    if (!ok && has) history.replaceState(null, "", base + HASH + encodeURIComponent(JSON.stringify(values)));
    else if (location.hash.startsWith(HASH)) history.replaceState(null, "", base);
  } catch { /* 履歴を書きかえられないときは、そのまま読み込み直す */ }
  location.reload();
}
export function clearAndReload() { saveAndReload({}); }

/** 計算に使う値（保存した値＋空欄は教材の値）。custom：1つでも入力があるか */
export function current() {
  const saved = loadSaved();
  return { ...DEFAULTS, ...saved, custom: Object.keys(saved).length > 0, saved };
}
