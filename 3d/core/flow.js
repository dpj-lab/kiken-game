/* =========================================================
 * 全ステージ共通の進行まわり（記録・費用集計・ストーリーカード・結果画面）
 *  HTML 側の id（#partintro, #pi-*, #gameover, #go-*, #rs-*）は 3d.html と共通
 * ========================================================= */
import { svg } from "../icons.js?v=20261206";
import { plain, yen } from "./ui.js?v=20261206";

const $ = (id) => document.getElementById(id);

/** 記録（localStorage）。キーは kiken3d-<stage-id>-v1 */
export function recStore(key) {
  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  };
  const save = (patch) => {
    const r = { ...load(), ...patch };
    try { localStorage.setItem(key, JSON.stringify(r)); } catch { /* プライベートモードなど */ }
    return r;
  };
  return { load, save };
}

/** 実施した対策の件数・合計・0円対策の件数 */
export function costSummary(measures, ids) {
  const list = measures.filter((m) => ids.has(m.id));
  return { count: list.length, total: list.reduce((a, m) => a + m.cost, 0), zero: list.filter((m) => m.cost === 0).length };
}

/** 各パートのはじめの「ストーリー＆ゴール」カード */
export function renderStory(furi, part, d, extraGoals = []) {
  $("partintro").dataset.part = part;
  $("pi-badge").innerHTML = furi(d.badge);
  $("pi-title").innerHTML = furi(d.title);
  $("pi-eye").innerHTML = `${svg(d.eye[0])}<span>${furi(d.eye[1])}</span>`;
  $("pi-story").innerHTML = furi(d.story);
  const ul = $("pi-list");
  ul.innerHTML = "";
  for (const t of [...d.goal, ...extraGoals]) {
    const li = document.createElement("li");
    li.innerHTML = `${svg(t[0])}<span>${furi(t[1])}</span>`;
    ul.appendChild(li);
  }
  $("pi-rule").hidden = !d.rule;
  $("pi-rule").innerHTML = d.rule ? `${svg(d.rule[0])}<span>${furi(d.rule[1])}</span>` : "";
  $("partintro").hidden = false;
  $("partintro").scrollTop = 0;
  setTimeout(() => $("pi-start").focus({ preventScroll: true }), 60);
}

/** ゲームオーバーのカード（なぜケガをしたか・次のヒント・モノより命） */
export function renderGameOver(furi, { icon, name, why, hint, mono }) {
  $("go-icon").innerHTML = svg(icon);
  $("go-name").innerHTML = furi(name);
  $("go-why").innerHTML = furi(why);
  $("go-hint").innerHTML = furi(hint);
  const mb = $("go-mono");
  mb.hidden = !mono;
  if (mono) mb.innerHTML = `<b>${furi(mono.title)}</b>${furi(mono.why)}`;
  $("gameover").dataset.mono = mono ? "1" : "";
  $("gameover").hidden = false;
}

/** 結果画面：実施した事前対策の一覧（費用の目安つき） */
export function renderMeasureList(furi, measures, ids) {
  const ul = $("rs-list");
  ul.innerHTML = "";
  for (const m of measures) {
    const done = ids.has(m.id);
    const li = document.createElement("li");
    li.className = done ? "is-done" : "is-todo";
    li.innerHTML = `
      <span class="rs-mark">${svg(done ? "check" : "warn")}</span>
      <span class="rs-body">
        <span class="rs-place">${svg(m.icon)}<span>${furi(m.place)}</span></span>
        <span class="rs-name">${furi(m.name)}</span>
        <span class="rs-effect">${furi(done ? m.effect : "まだ{対策|たいさく}していません（{危険|きけん}が{残|のこ}ったまま）")}</span>
      </span>
      <span class="rs-cost-one">${m.cost === 0 ? furi("0{円|えん}<small>{今日|きょう}からできる</small>") : furi(yen(m.cost) + "{円|えん}")}</span>`;
    li.title = plain(m.place);
    ul.appendChild(li);
  }
}

export const fmtSec = (furi, sec) => `${sec.toFixed(1)}<small>${furi("{秒|びょう}")}</small>`;
