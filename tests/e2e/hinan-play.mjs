/* =========================================================
 * 番外編「完全避難チャレンジ」：機能テスト
 *   4エリアの切り替え（残り時間・装備・ミス・つまずきの引き継ぎ）／エレベーターの罠／オートロックの手動解錠／
 *   体育館のゴール／エリアからやり直し・最初からやり直し／リザルト・自己ベスト保存／装備の全組み合わせで詰まないこと／
 *   誘惑ダミー・時間切れ／直接タップ・ドラッグ・ゲージ中止・ふりかえる・マルチタッチ／コンソール 0件
 *   node tests/e2e/hinan-play.mjs
 * ========================================================= */
import fs from "node:fs";
import { launch, newPage, startServer, stopServer, waitReady, waitState, walkTo, reporter, BASE } from "./helpers.mjs";

const PAGE = `${BASE}/hinan.html?lq&speed=2`;
const R = reporter("hinan-play");
const g = (page, fn, arg) => page.evaluate(fn, arg);
const st = (page) => g(page, () => window.__g3d.state);

/** アクションボタンが出るまで待ってから押し、play に戻るまで待つ */
async function act(page, type, id = null) {
  await page.waitForFunction(([t, i]) => { const a = window.__g3d.action; return a && a.type === t && (!i || a.id === i); }, [type, id], { timeout: 15000 });
  await g(page, () => window.__g3d.doAction());
  await page.waitForFunction(() => window.__g3d.state === "action" || window.__g3d.state === "play", null, { timeout: 5000 });
  await page.waitForFunction(() => window.__g3d.state === "play" || window.__g3d.state === "dead", null, { timeout: 30000 });
}
/** 経路を歩く（つまずき・切り替え中は待つ）。ケガ・切り替え・クリアで止める */
async function walk(page, pts, stopOn = ["dead", "trans", "exit", "clear"]) {
  for (const [x, z] of pts) {
    const r = await walkTo(page, x, z, { stopOn, maxMs: 40000 });
    if (!r.reached) return r;
  }
  return { reached: true };
}
/** 周期的な危険（看板・吊り照明）：揺れが止んだ直後まで待つ */
async function waitGap(page) {
  await page.waitForFunction(() => { const G = window.__g3d; const c = G.CYCLE[G.area]; return G.phase > c.danger + 0.02 && G.phase < c.danger + 0.35; }, null, { timeout: 30000, polling: 16 });
}
const waitArea = (page, n) => page.waitForFunction((k) => window.__g3d.area === k && window.__g3d.state === "play", n, { timeout: 90000 });

/* ---------- ロボットのルート（エリアごと） ---------- */
async function area1(page, items) {
  const has = (i) => items.includes(i);
  const eq = () => g(page, () => ({ ...window.__g3d.eq }));
  if (has("shoes")) { await walk(page, [[1.8, 0.55]]); await act(page, "item", "shoes"); await walk(page, [[0.1, -1.9]]); } // 倒れたいす（つまずき）の角を避ける
  if (has("towel")) { await walk(page, [[0, -3.9], [-0.55, -4.95]]); await act(page, "item", "towel"); }
  const shoesOn = (await eq()).shoes;
  if (shoesOn && !has("helmet")) {
    // 運動ぐつ：割れたガラスの上を一直線に廊下へ
    // タオルを拾ったあとは、そのままガラスの上を廊下へ（倒れたいすの横を通らない）
    let r = await walk(page, has("towel") ? [[0.2, -4.9], [2.0, -4.9], [2.0, -10.4]] : [[2.9, -0.4], [2.85, -2.6], [2.0, -4.6], [2.0, -10.4]]); // ダイニングテーブルの東側を通る（ふちに沿ってすべらせない）
    if (!r.reached) return r;
  } else {
    // 自力回避：本棚の倒れる範囲とガラスを避けて、和室を通って廊下へ
    let r = await walk(page, [[0, -4.7], [-2.3, -5.4], [-2.3, -6.9]]);
    if (!r.reached) return r;
    if (has("helmet")) { await walk(page, [[-2.05, -8.3]]); await act(page, "item", "helmet"); }
    r = await walk(page, [[-0.4, -9.7], [1.0, -9.7], [2.0, -9.8], [2.0, -10.4]]);
    if (!r.reached) return r;
  }
  if (has("flashlight")) { await walk(page, [[2.45, -10.55]]); await act(page, "item", "flashlight"); }
  await walk(page, [[1.75, -11.0]]);
  await act(page, "door");
  return walk(page, [[2.0, -11.8], [2.0, -12.9]]);
}
async function area2(page) {
  const r = await walk(page, [[0, -11.0], [0.45, -12.6], [0.45, -15.9], [-0.45, -16.0], [-0.45, -18.5], [0.45, -18.7], [0.45, -21.3], [-0.45, -21.5], [-0.45, -26.0], [0.6, -29.6], [1.45, -30.4]]);
  if (!r.reached) return r;
  await act(page, "unlock");
  return walk(page, [[0, -30.7], [0, -32.6]]);
}
async function area3(page) {
  let r = await walk(page, [[0, -2.6], [-0.2, -12], [-1.7, -14.3], [-1.7, -17.0], [0, -19.5], [0, -28.3]]);
  if (!r.reached) return r;
  if (!(await g(page, () => window.__g3d.eq.helmet))) await waitGap(page);
  return walk(page, [[0, -32.0], [0, -41.8]]);
}
async function area4(page) {
  const e = await g(page, () => ({ ...window.__g3d.eq }));
  let r = await walk(page, e.shoes ? [[0, -12.0], [0, -19.2]] : [[0, -2.2], [3.0, -2.8], [3.0, -6.4], [0.2, -8.6], [0, -12.0], [0, -19.2]]);
  if (!r.reached) return r;
  if (!e.helmet) await waitGap(page);
  return walk(page, [[0, -24], [0, -31.6]]);
}
/** タイトル → 挑戦スタート → 4エリア → リザルト */
async function fullRun(page, items) {
  await page.click("#btn-start");
  await waitArea(page, 1);
  const out = { items, splits: [] };
  for (const [n, fn] of [[1, area1], [2, area2], [3, area3], [4, area4]]) {
    if (n > 1) await waitArea(page, n);
    const r = await fn(page, items);
    if (!r.reached && r.stopped !== "trans" && r.stopped !== "exit" && r.stopped !== "clear") return { ...out, fail: `AREA ${n}`, r, state: await st(page), hazard: await g(page, () => document.getElementById("gameover").dataset.hazard) };
  }
  await waitState(page, "clear", 30000);
  return { ...out, ...(await g(page, () => { const G = window.__g3d; return { time: G.elapsed, misses: G.run.misses, trips: G.attempt.trips, splits: G.run.splits, held: [...G.held] }; })) };
}

await startServer();
const browser = await launch();
const page = await newPage(browser, { width: 1280, height: 720 });
await page.goto(PAGE);
await waitReady(page, 90000);
await page.evaluate(() => localStorage.removeItem("kiken3d-hinan-v1"));

/* ---------- タイトル ---------- */
R.ok("タイトル：既定は公開（合言葉なしで挑戦スタートできる）", (await st(page)) === "title" && (await page.isVisible("#btn-start")) && !(await page.isVisible("#lock-panel")));
R.ok("タイトル：番外編バッジ", (await page.textContent("#hinan-badge")).includes("番外編・高難度4連続ステージ"));
R.ok("タイトル：まだ記録なし", (await page.textContent("#intro-record")).includes("まだ記録"));
R.ok("タイトル：ほかの3作品へのリンク", (await page.$$eval(".intro-links a", (as) => as.map((a) => a.getAttribute("href")))).join() === "3d.html,tsugakuro.html,hoikushitsu.html,index.html");

/* ---------- 通しプレイ（装備なし）：エリア切り替え・引き継ぎ・リザルト・自己ベスト ---------- */
await page.click("#btn-start");
await waitArea(page, 1);
const a1 = await g(page, () => ({ area: window.__g3d.area, hud: document.getElementById("hud-area").textContent, rem: window.__g3d.remaining }));
R.ok("挑戦スタート（1タップ）→ AREA 1/4 から始まる", a1.area === 1 && a1.hud.includes("AREA 1") && a1.rem <= 120 && a1.rem > 100, JSON.stringify(a1));
const times = {};
// 自分で操作：AREA 1
let r = await area1(page, []);
await page.waitForFunction(() => !document.getElementById("area-trans").hidden || window.__g3d.area === 2, null, { timeout: 20000 });
const tr = await g(page, () => ({ text: document.getElementById("area-trans").innerText.replace(/\s+/g, " "), timerOn: window.__g3d.timerOn, el: window.__g3d.elapsed }));
R.ok("切り替え演出：「AREA 2/4 停電マンション」", tr.text.includes("AREA 2") && tr.text.includes("/4") && tr.text.includes("停電マンション"), tr.text.slice(0, 80));
R.ok("切り替え中はタイマーが止まる", tr.timerOn === false);
const tT0 = Date.now();
await waitArea(page, 2);
const transMs = Date.now() - tT0;
const a2 = await g(page, () => ({ el: window.__g3d.elapsed, split: window.__g3d.run.splits[0], hud: document.getElementById("hud-area").textContent }));
R.ok("残り時間を引き継ぐ（AREA 1 の経過分だけ減っている）", Math.abs(a2.el - tr.el) < 0.05 && a2.split > 5 && a2.split < 40, `split ${a2.split.toFixed(1)}s`);
R.ok("HUD：AREA 2/4", a2.hud.includes("AREA 2"));
R.info(`切り替えの実時間 ${transMs}ms（ソフトウェア描画・シーン再構築込み）`);
// AREA 2：オートロックに当たると跳ね返される
await walk(page, [[0, -11.0], [0.45, -12.6], [0.45, -15.9], [-0.45, -16.0], [-0.45, -18.5], [0.45, -18.7], [0.45, -21.3], [-0.45, -21.5], [-0.45, -26.0], [0, -29.8]]);
await walkTo(page, 0, -32.5, { maxMs: 2500 });
const bump = await g(page, () => ({ z: window.__g3d.player.z, toast: document.getElementById("toast3d").innerText, st: window.__g3d.state }));
R.ok("オートロック：停電で開かず跳ね返される（通れない）", bump.z > -31.4 && bump.toast.includes("自動ドア") && bump.st === "play", `z=${bump.z.toFixed(2)}`);
r = await walk(page, [[1.45, -30.4]]);
await act(page, "unlock");
R.ok("オートロック：手動解錠ボタン（約2秒）で開く", await g(page, () => window.__g3d.unlocked));
await walk(page, [[0, -30.7], [0, -32.6]]);
await waitArea(page, 3);
R.ok("AREA 3/4 余震の通学路へ", (await g(page, () => document.getElementById("hud-area").textContent)).includes("AREA 3"));
await area3(page);
await waitArea(page, 4);
// 残り60秒の余震（テスト：時間を進めてから）
await area4(page);
await waitState(page, "clear", 30000);
const res = await g(page, () => ({
  rank: document.getElementById("rc-rank").textContent, time: document.getElementById("rc-time").textContent, best: !document.getElementById("rc-best").hidden,
  splits: document.querySelectorAll("#rc-splits li").length, items: document.getElementById("rc-items").textContent, el: window.__g3d.elapsed, rec: window.__g3d.loadRec(), sp: window.__g3d.run.splits,
}));
times.none = res.el;
R.ok("体育館の避難所受付（SAFE ZONE）でクリア → リザルト", (await st(page)) === "clear" && (await page.isVisible("#result")));
R.ok("リザルト：ランク・タイム・自己ベスト更新・4エリアのスプリット", ["S+", "S", "A", "B"].includes(res.rank) && res.best && res.splits === 4 && res.time.includes(res.el.toFixed(1)), `${res.rank} ${res.el.toFixed(1)}s splits=${res.sp.map((s) => s.toFixed(1)).join("/")}`);
R.ok("リザルト：スプリットの合計＝トータル", Math.abs(res.sp.reduce((a, b) => a + b, 0) - res.el) < 0.05);
R.ok("自己ベストを localStorage（kiken3d-hinan-v1）に保存", res.rec.best && Math.abs(res.rec.best.time - res.el) < 1e-6 && res.rec.bestRank === res.rank);
await page.screenshot({ path: new URL("./out/hinan-result.png", import.meta.url).pathname }).catch(() => {});

await page.click("#btn-again");
await waitArea(page, 1);
R.ok("「もういちど挑戦」で AREA 1 から（時間・装備リセット）", (await g(page, () => window.__g3d.held.length === 0 && window.__g3d.remaining > 110 && window.__g3d.run.misses === 0)));

/* ---------- 装備の組み合わせ（0個・1個・2個のすべて）で詰まらない ---------- */
const ALL = ["flashlight", "helmet", "shoes", "towel"];
const combos = [[]];
for (const a of ALL) combos.push([a]);
for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) combos.push([ALL[i], ALL[j]]);
const runs = [];
for (const items of combos.filter((c) => !process.env.COMBOS || process.env.COMBOS.split(" ").includes(c.join("+") || "none"))) {
  await page.goto(PAGE);
  await waitReady(page, 90000);
  const out = await fullRun(page, items);
  runs.push(out);
  const ok = !out.fail && out.time < 120 && out.misses === 0 && ALL.every((k) => out.held.includes(k) === items.includes(k));
  R.ok(`装備 [${items.join("+") || "なし"}] で避難所まで行ける（ノーミス）`, ok, out.fail ? `${out.fail} ${JSON.stringify(out.r)} ${out.state} hazard=${out.hazard}` : `${out.time.toFixed(1)}s miss=${out.misses} trip=${out.trips} splits=${out.splits.map((s) => s.toFixed(1)).join("/")}`);
}
const best = await g(page, () => window.__g3d.loadRec());
R.ok("自己ベストは最も速い記録のまま", Math.abs(best.best.time - Math.min(times.none, ...runs.filter((x) => !x.fail).map((x) => x.time))) < 1e-6, best.best.time.toFixed(1));

/* ---------- タイトルの自己ベスト表示 ---------- */
await page.goto(PAGE);
await waitReady(page, 90000);
const ir = await g(page, () => ({ t: document.getElementById("ir-best")?.textContent, r: document.getElementById("ir-rank")?.textContent }));
R.ok("タイトル：自己ベストタイムと最高ランク", ir.t && ir.t.includes(best.best.time.toFixed(1)) && ir.r === best.bestRank, JSON.stringify(ir));

/* ---------- 危険：エレベーターの罠 → このエリアからやり直す（装備・残り時間を戻す） ---------- */
await page.click("#btn-start");
await waitArea(page, 1);
await area1(page, ["shoes", "flashlight"]);
await waitArea(page, 2);
const snap2 = await g(page, () => ({ el: window.__g3d.elapsed, held: [...window.__g3d.held] }));
await walk(page, [[0, -9.3], [2.0, -9.4], [3.3, -9.4]], ["dead"]);
await waitState(page, "dead", 10000).catch(() => {});
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
const go = await g(page, () => ({ hz: document.getElementById("gameover").dataset.hazard, txt: document.getElementById("gameover").innerText, miss: window.__g3d.run.misses }));
R.ok("エレベーターに乗ると即ゲームオーバー", go.hz === "elevator" && go.txt.includes("閉じ込められた") && go.txt.includes("エレベーターに乗らない"), go.txt.replace(/\s+/g, " ").slice(0, 90));
R.ok("ゲームオーバー：2つのボタン（このエリアから／最初からノーミス挑戦）", (await page.isVisible("#btn-retry-area")) && (await page.isVisible("#btn-retry-all")) && (await page.textContent("#btn-retry-area")).includes("このエリアからやり直す") && (await page.textContent("#btn-retry-all")).includes("最初からノーミス挑戦"));
await page.click("#btn-retry-area");
await waitArea(page, 2);
const rt = await g(page, () => ({ el: window.__g3d.elapsed, held: [...window.__g3d.held], miss: window.__g3d.run.misses, eq: { ...window.__g3d.eq } }));
R.ok("このエリアからやり直す：AREA 2 の開始時の残り時間・装備に戻る（ミスは1回と数える）", Math.abs(rt.el - snap2.el) < 0.3 && rt.held.join() === snap2.held.join() && rt.eq.shoes && rt.eq.flashlight && rt.miss === 1, JSON.stringify(rt));
// 懐中電灯：階段で照らす（視界が広い）
await walk(page, [[0, -11.0], [0.45, -12.6], [0.45, -14.5]]);
await page.waitForTimeout(600);
const lit = await g(page, () => ({ fl: window.__g3d.flashIntensity, far: window.__g3d.fogFar }));
R.ok("懐中電灯あり：暗い非常階段を照らす（視界が広い）", lit.fl > 10 && lit.far > 9, JSON.stringify(lit));
await area2(page).catch(() => {});
await waitArea(page, 3);
// 最初からノーミス挑戦：塀に近づいてケガ → 最初から
await walk(page, [[0, -2.6], [-2.2, -5.0]], ["dead"]);
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
R.ok("ブロック塀に近づくとゲームオーバー", (await g(page, () => document.getElementById("gameover").dataset.hazard)) === "wall");
await page.click("#btn-retry-all");
await waitArea(page, 1);
const ra = await g(page, () => ({ el: window.__g3d.elapsed, held: window.__g3d.held.length, miss: window.__g3d.run.misses, eq: { ...window.__g3d.eq } }));
R.ok("最初からノーミス挑戦：AREA 1・残り約120秒・装備なし・ミス0に戻る", ra.held === 0 && ra.miss === 0 && ra.el < 5 && !ra.eq.shoes, JSON.stringify(ra));

/* ---------- AREA 1 の危険・ダミー・持ちかえ ---------- */
await walk(page, [[-1.0, -1.0], [-2.1, -2.0]], ["dead"]);
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
R.ok("倒れる本棚の前でゲームオーバー", (await g(page, () => document.getElementById("gameover").dataset.hazard)) === "shelf");
await page.click("#btn-retry-area");
await waitArea(page, 1);
await walk(page, [[0, -3.9], [1.5, -4.6]], ["dead"]);
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
R.ok("運動ぐつなしで割れた窓ガラスの上 → ゲームオーバー", (await g(page, () => document.getElementById("gameover").dataset.hazard)) === "glass1");
await page.click("#btn-retry-area");
await waitArea(page, 1);
const el0 = await g(page, () => window.__g3d.elapsed);
await walk(page, [[-0.2, -1.7]]);
await act(page, "dummy");
const dm = await g(page, () => ({ d: window.__g3d.attempt.dummy, el: window.__g3d.elapsed, toast: document.getElementById("toast3d").innerText }));
R.ok("誘惑ダミー（光るゲーム機）：約3秒ロス＋「モノより命！」", dm.d && dm.el - el0 >= 3 && dm.toast.includes("モノより命"), `${(dm.el - el0).toFixed(1)}s`);
await walk(page, [[1.8, 0.55]]);
await act(page, "item", "shoes");
await walk(page, [[0, -3.9], [-0.55, -4.95]]);
await act(page, "item", "towel");
await walk(page, [[-2.3, -5.4], [-2.3, -6.9], [-2.05, -8.3]]);
await act(page, "item", "helmet");
const sw = await g(page, () => ({ held: [...window.__g3d.held], toast: document.getElementById("toast3d").innerText }));
R.ok("持てるのは2つまで：3つ目は持ちかえ", sw.held.join() === "towel,helmet" && sw.toast.includes("2つまで"), sw.held.join());
// 時間切れ（ゲーム機を拾っていた → モノより命！）
await g(page, () => { window.__g3d.elapsed = 119.6; });
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
const to = await g(page, () => ({ hz: document.getElementById("gameover").dataset.hazard, txt: document.getElementById("gameover").innerText }));
R.ok("時間切れ（ゲーム機を拾った）→「モノより命！」", to.hz === "timeout" && to.txt.includes("モノより命"), to.txt.replace(/\s+/g, " ").slice(0, 80));

/* ---------- AREA 3・4：看板（ヘルメット／すき間）・電線・体育館・残り60秒の砂ぼこり ---------- */
await page.goto(PAGE);
await waitReady(page, 90000);
await g(page, () => window.__g3d.startAt(3, []));
await waitArea(page, 3);
await walk(page, [[0, -2.6], [-0.2, -12], [-1.7, -14.3], [-1.7, -17.0], [0, -19.5], [0, -28.3]]);
await page.waitForFunction(() => window.__g3d.danger && window.__g3d.phase < 0.2, null, { timeout: 20000, polling: 16 });
await walk(page, [[0, -30.3]], ["dead"]);
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
R.ok("揺れている間に看板の下 → ゲームオーバー（ヘルメットなし）", (await g(page, () => document.getElementById("gameover").dataset.hazard)) === "sign");
await page.click("#btn-retry-area");
await waitArea(page, 3);
await walk(page, [[0, -2.6], [0, -12.0], [0.8, -15.0]], ["dead"]); // 電線の危険範囲（半径1.3m）の内側へ
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
R.ok("火花の出ている垂れ下がった電線に近づく → ゲームオーバー", (await g(page, () => document.getElementById("gameover").dataset.hazard)) === "wire");
await g(page, () => window.__g3d.startAt(3, ["helmet"]));
await waitArea(page, 3);
await walk(page, [[0, -2.6], [-0.2, -12], [-1.7, -14.3], [-1.7, -17.0], [0, -19.5], [0, -28.3]]);
await page.waitForFunction(() => window.__g3d.danger, null, { timeout: 20000, polling: 16 });
r = await walk(page, [[0, -33]], ["dead"]);
R.ok("ヘルメットあり：揺れている看板の下でも頭を守れる", r.reached && (await st(page)) === "play" && (await page.textContent("#toast3d")).includes("ヘルメット"));
// 残り60秒：余震＋砂ぼこり（タオルなしは遅くなる）
await g(page, () => { window.__g3d.elapsed = 60.5; });
await page.waitForTimeout(1200);
const dust = await g(page, () => ({ sf: window.__g3d.speedFactor, tel: document.getElementById("telop").textContent }));
R.ok("残り60秒：余震＋砂ぼこり（タオルなしは移動が遅くなる）", dust.sf < 1 && dust.tel.includes("余震"), JSON.stringify(dust));
await g(page, () => window.__g3d.startAt(3, ["towel"]));
await waitArea(page, 3);
await g(page, () => { window.__g3d.elapsed = 61; });
await page.waitForTimeout(600);
R.ok("タオルあり：砂ぼこりでも遅くならない", (await g(page, () => window.__g3d.speedFactor)) === 1);
// AREA 4：体育館の吊り照明・ゴール
await g(page, () => window.__g3d.startAt(4, ["shoes"]));
await waitArea(page, 4);
await walk(page, [[0, -12.0], [0, -19.2]]);
await page.waitForFunction(() => window.__g3d.danger && window.__g3d.phase < 0.2, null, { timeout: 20000, polling: 16 });
await walk(page, [[0, -21.5]], ["dead"]);
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
R.ok("体育館：揺れている吊り照明・バスケットゴールの下 → ゲームオーバー", (await g(page, () => document.getElementById("gameover").dataset.hazard)) === "gym");
await g(page, () => window.__g3d.startAt(4, []));
await waitArea(page, 4);
await walk(page, [[0, -2.0], [-1.0, -4.0]], ["dead"]);
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
R.ok("校門の割れたガラス（運動ぐつなし）→ ゲームオーバー", (await g(page, () => document.getElementById("gameover").dataset.hazard)) === "glass4");
await page.click("#btn-retry-area");
await waitArea(page, 4);
await walk(page, [[0, -2.2], [3.0, -2.8], [4.55, -4.5]], ["dead"]);
await page.waitForSelector("#gameover:not([hidden])", { timeout: 90000 });
R.ok("崩れかけたブロック塀の横 → ゲームオーバー", (await g(page, () => document.getElementById("gameover").dataset.hazard)) === "blocks");

// 途中のエリアから（?area= / startAt）はクリアしても自己ベストに記録しない
const recBefore = await g(page, () => JSON.stringify(window.__g3d.loadRec()));
await g(page, () => window.__g3d.startAt(4, ["shoes", "helmet"]));
await waitArea(page, 4);
await walk(page, [[0, -12.0], [0, -31.6]]);
await waitState(page, "clear", 30000);
R.ok("途中のエリアからの練習：リザルトは出すが記録は保存しない", (await g(page, () => JSON.stringify(window.__g3d.loadRec()))) === recBefore && (await page.innerText("#rc-msg")).includes("保存しません") && (await page.innerText("#rc-splits")).includes("—"));

/* ---------- つまずき（−2.5秒） ---------- */
await g(page, () => window.__g3d.startAt(2, []));
await waitArea(page, 2);
const e0 = await g(page, () => window.__g3d.elapsed);
await walk(page, [[0, -3.0]]);
await walkTo(page, -0.6, -5.8, { stopOn: ["trip"], maxMs: 20000 }); // 1回ぶつかったら止める
await page.waitForFunction(() => window.__g3d.state === "play", null, { timeout: 60000 });
const tp = await g(page, () => ({ trips: window.__g3d.attempt.trips, el: window.__g3d.elapsed, hud: document.getElementById("hud-trips").textContent }));
R.ok("つまずき：植木鉢にぶつかると −2.5秒・HUDのつまずき回数", tp.trips === 1 && tp.hud === "1" && tp.el - e0 > 2.5, `${(tp.el - e0).toFixed(1)}s`);
// 真正面から乗り越えようとしたときだけ：ふちをかすめる・角に少し引っかかるのはセーフ
// 角に引っかかる道すじは、パッドの操作のように わずか（2mm）に横へずれた向きで歩く（まっすぐでなくても まわりこめること）
for (const [name, at, to] of [["ふちをかすめて横へ", [0.5, -4.0], [-0.6, -6.0]], ["角に少し引っかかる（まわりこむ）", [-0.15, -3.8], [-0.152, -6.0]]]) {
  await page.waitForFunction(() => window.__g3d.state === "play", null, { timeout: 15000 }).catch(() => {});
  await g(page, ([x, z]) => { const G = window.__g3d; G.teleport(x, z); G.R.tripCool = {}; }, at);
  const n0 = await g(page, () => window.__g3d.attempt.trips);
  const r = await walkTo(page, ...to, { stopOn: ["trip", "dead"], maxMs: 15000 });
  R.ok(`つまずき：植木鉢の${name}のはセーフ`, !!r.reached && (await g(page, () => window.__g3d.attempt.trips)) === n0, JSON.stringify(r));
}
// 懐中電灯なし：真っ暗
await walk(page, [[0.35, -4.0], [0, -11.0], [0.45, -12.6], [0.45, -13.2]]); // 植木鉢をよけて階段へ
await page.waitForTimeout(700);
const dark = await g(page, () => ({ fl: window.__g3d.flashIntensity, far: window.__g3d.fogFar }));
R.ok("懐中電灯なし：非常階段は視界がごく狭い", dark.fl < 5 && dark.far < 5, JSON.stringify(dark));

/* ---------- 操作確認モード ---------- */
await page.goto(PAGE);
await waitReady(page, 90000);
await page.click("#btn-practice");
await waitState(page, "play");
const pr = await g(page, () => ({ timer: document.getElementById("hud-timer").hidden, list: document.querySelectorAll("#practice-list li").length }));
R.ok("操作確認：危険・時間制限なし、手順リスト", pr.timer && pr.list === 4);
await walk(page, [[-1.0, -1.0], [-2.1, -2.0]]);
R.ok("操作確認：危険の場所でもゲームオーバーにならない", (await st(page)) === "play");
await page.mouse.move(640, 360);
await page.mouse.down();
await page.mouse.move(760, 360, { steps: 6 });
await page.mouse.up();
await walk(page, [[1.8, 0.55]]);
await act(page, "item", "shoes");
await walk(page, [[0.1, -1.9], [2.9, -0.4], [2.0, -4.6], [2.0, -10.4], [1.75, -11.0]]); // 倒れたいすの角を避ける（AREA 1 と同じ経路）
await act(page, "door");
await walk(page, [[2.0, -12.9]]);
await waitState(page, "pclear", 20000);
R.ok("操作確認クリア → 挑戦スタートへ", await page.isVisible("#btn-0to1"));

/* ---------- 直接タップ・ドラッグ・ゲージ中止・ふりかえる・壁ずり ---------- */
await page.click("#btn-0to1");
await waitArea(page, 1);
const tapAt = (x, y, holdMs = 0, move = 0) => page.evaluate(async ([x, y, holdMs, move]) => {
  const c = document.getElementById("c3d");
  const o = (dx) => ({ pointerId: 9, clientX: x + dx, clientY: y, bubbles: true, pointerType: "touch", isPrimary: true });
  c.dispatchEvent(new PointerEvent("pointerdown", o(0)));
  if (move) for (let i = 1; i <= 5; i++) { await new Promise((r) => setTimeout(r, holdMs / 5)); c.dispatchEvent(new PointerEvent("pointermove", o((move * i) / 5))); }
  else if (holdMs) await new Promise((r) => setTimeout(r, holdMs));
  c.dispatchEvent(new PointerEvent("pointerup", o(move)));
}, [x, y, holdMs, move]);
await g(page, () => { const G = window.__g3d; G.teleport(-0.5, -2.0); G.lookAt(-2.85, 0.7, -8.3); });
await page.waitForTimeout(300);
let s = await g(page, () => window.__g3d.screenOf("item", "helmet"));
await tapAt(s.x, s.y);
await page.waitForTimeout(250);
R.ok("直接タップ：遠いと「もう少し近づこう！」", (await page.innerText("#toast3d")).includes("近づこう") && (await st(page)) === "play", `${s.dist.toFixed(1)}m`);
await g(page, () => { const G = window.__g3d; G.teleport(-1.4, -7.6); G.lookAt(-2.85, 0.7, -8.3); });
await page.waitForTimeout(300);
s = await g(page, () => window.__g3d.screenOf("item", "helmet"));
const yaw0 = await g(page, () => window.__g3d.player.yaw);
await tapAt(s.x, s.y, 200, 40);
await page.waitForTimeout(250);
R.ok("ドラッグでは拾わない（見回しになる）", (await st(page)) === "play" && (await g(page, () => window.__g3d.player.yaw)) !== yaw0 && !(await g(page, () => window.__g3d.eq.helmet)));
await g(page, () => window.__g3d.lookAt(-2.85, 0.7, -8.3));
await page.waitForTimeout(200);
s = await g(page, () => window.__g3d.screenOf("item", "helmet"));
await tapAt(s.x, s.y);
await page.waitForFunction(() => !document.getElementById("gauge").hidden, null, { timeout: 5000 }).catch(() => {});
R.ok("直接タップ：近いと円ゲージで拾い始める", await page.isVisible("#gauge"));
await page.keyboard.down("s");
await page.waitForTimeout(500);
await page.keyboard.up("s");
await waitState(page, "play", 5000);
R.ok("ゲージ中止：動くと「動いたので中止しました」", (await page.textContent("#toast3d")).includes("中止") && !(await g(page, () => window.__g3d.eq.helmet)));
const y0 = await g(page, () => window.__g3d.player.yaw);
await page.click("#btn-turn");
await page.waitForTimeout(1200);
R.ok("ふりかえる：180°", Math.abs(Math.abs((await g(page, () => window.__g3d.player.yaw)) - y0) - Math.PI) < 0.05);
await g(page, () => { const G = window.__g3d; G.teleport(-0.5, -10.3); G.player.yaw = Math.atan2(1, 1); });
const x0 = await g(page, () => window.__g3d.player.x);
await page.keyboard.down("w");
await page.waitForTimeout(700);
await page.keyboard.up("w");
const pos = await g(page, () => ({ x: window.__g3d.player.x, z: window.__g3d.player.z }));
R.ok("壁ずり：壁に斜めに当たっても沿って進む", x0 - pos.x > 0.3 && pos.z >= -10.61, JSON.stringify(pos));

/* ---------- マルチタッチ（CDP） ---------- */
const mt = await newPage(browser, { width: 1024, height: 768, isMobile: true, hasTouch: true });
await mt.goto(PAGE);
await waitReady(mt, 90000);
await mt.evaluate(() => window.__g3d.startAt(3, []));
await waitArea(mt, 3);
const cdp = await mt.context().newCDPSession(mt);
const padBox = await mt.locator("#pad").boundingBox();
const pc = { x: padBox.x + padBox.width / 2, y: padBox.y + padBox.height / 2 };
const before = await mt.evaluate(() => ({ z: window.__g3d.player.z, yaw: window.__g3d.player.yaw }));
const tpt = (id, x, y) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 });
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tpt(1, pc.x, pc.y)] });
await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [tpt(1, pc.x, pc.y - 40)] });
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tpt(1, pc.x, pc.y - 40), tpt(2, 700, 400)] });
for (let i = 1; i <= 8; i++) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [tpt(1, pc.x, pc.y - 40), tpt(2, 700 + i * 12, 400)] });
  await mt.waitForTimeout(80);
}
await mt.waitForTimeout(400);
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
const after = await mt.evaluate(() => ({ z: window.__g3d.player.z, yaw: window.__g3d.player.yaw }));
R.ok("マルチタッチ：パッドで進みながら別の指で見回せる", after.z < before.z - 0.2 && Math.abs(after.yaw - before.yaw) > 0.05, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);

const errs = [...page.__errors, ...mt.__errors];
R.ok("コンソールのエラー・警告 0件", errs.length === 0, errs.slice(0, 5).join(" / "));
await browser.close();
stopServer();
const sum = R.summary();
const table = runs.map((x) => ({ items: x.items.join("+") || "なし", time: x.time && +x.time.toFixed(1), trips: x.trips, splits: x.splits && x.splits.map((s) => +s.toFixed(1)) }));
console.log("\nルート計測（ロボット操作・ゲーム内秒）");
for (const t of table) console.log(`  ${t.items.padEnd(18)} ${t.time}s  splits ${t.splits && t.splits.join(" / ")}  trips ${t.trips}`);
try { fs.mkdirSync(new URL("./out", import.meta.url), { recursive: true }); fs.writeFileSync(new URL("./out/hinan-play.json", import.meta.url), JSON.stringify({ ...sum, routes: table, times }, null, 2)); } catch { /* 保存できなくても続ける */ }
process.exitCode = sum.failed ? 1 : 0;
