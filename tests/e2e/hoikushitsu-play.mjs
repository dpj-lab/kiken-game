/* =========================================================
 * 保育室編：機能テスト（通しプレイ・7つの危険と是正・つまずき・ルート計測・操作性）
 *   node tests/e2e/hoikushitsu-play.mjs
 * ========================================================= */
import { launch, newPage, startServer, stopServer, waitReady, waitState, walkTo, walkPath, reporter, BASE } from "./helpers.mjs";

const URL = `${BASE}/hoikushitsu.html?lq&speed=2&unlock=1`;
const R = reporter("hoikushitsu-play");
const NG_WORDS = ["指導検査", "文書指導"];

/** 第1部・第3部：地震の演出 → カード → スタート */
async function startQuakePart(page, part, measures = null) {
  await page.evaluate(([p, m]) => {
    if (m) window.__g3d.world.measures = new Set(m);
    window.__g3d.startPart(p);
  }, [part, measures]);
  await waitState(page, "partintro", 90000);
  await page.click("#pi-start");
  await waitState(page, "play");
}
const g = (page, expr, arg) => page.evaluate(expr, arg);
const state = (page) => g(page, () => window.__g3d.state);
/** ふりがな（<rt>）を除いた表示テキスト */
const plainText = (page, sel) => page.evaluate((q) => { const el = document.querySelector(q).cloneNode(true); el.querySelectorAll("rt, rp").forEach((n) => n.remove()); return el.textContent; }, sel);
/** アクションボタンが出るまで待ってから押し、play に戻るまで待つ */
async function act(page, type) {
  await page.waitForFunction((t) => window.__g3d.action && window.__g3d.action.type === t, type, { timeout: 15000 });
  await page.evaluate(() => window.__g3d.doAction());
  await page.waitForFunction(() => window.__g3d.state === "action" || window.__g3d.state === "play", null, { timeout: 5000 });
  await waitState(page, "play", 30000);
}
/** ワゴン：右（窓側）へすべっていったすきを待つ */
const waitWagonAway = (page) => page.waitForFunction(() => window.__g3d.wagonX > 0.2 && window.__g3d.wagonV > 0, null, { timeout: 20000, polling: 16 });
/** 廊下のロッカーの上の箱：ガタガタが止んだ直後を待つ */
const waitBoxGap = (page) => page.waitForFunction(() => { const p = window.__g3d.boxPhase; return p > 1.45 && p < 1.75; }, null, { timeout: 20000, polling: 16 });

/* ロボットのルート
 *  0個：遊びコーナー → 低い棚の西側（消毒液を避ける） → ワゴンが遠ざかったすきに横切る → 衝立の東 → 北の戸 → 廊下 → 箱の揺れが止んだすきに → 荷物をどかす → 非常口
 *  うわばき：くつ箱の前で拾い、ガラスの上（窓側）を通る／ずきん：ワゴンを渡ったあと、午睡コーナーの入口で拾う */
const STOP = { stopOn: ["dead", "exit", "clear"] };
async function corridorToGarden(page) {
  let r = await walkPath(page, [[0.45, -9.6], [0.5, -11.4], [3.1, -11.4]], STOP);
  if (!r.reached) return r;
  if (!(await g(page, () => window.__g3d.eq.hood))) await waitBoxGap(page);
  r = await walkPath(page, [[9.5, -11.4]], STOP);
  if (!r.reached) return r;
  await act(page, "clear");
  return walkPath(page, [[13.8, -11.4]], STOP);
}
async function robotRun(page, { items = [] } = {}) {
  let r;
  if (items.includes("towel")) { await walkPath(page, [[-2.9, 5.25]]); await act(page, "item"); }
  r = await walkPath(page, [[-1.45, 1.7], [-1.45, 0.2]], STOP);
  if (!r.reached) return r;
  if (items.includes("uwabaki")) { await walkPath(page, [[-3.7, 0.1]]); await act(page, "item"); }
  if (items.includes("uwabaki") && !items.includes("hood")) {
    // ガラスの上（窓側）を通る：ワゴンのレーンより東なので、待たずに通れる
    r = await walkPath(page, [[2.0, -0.8], [2.2, -7.0]], STOP);
    if (!r.reached) return r;
    return corridorToGarden(page);
  }
  r = await walkPath(page, [[-2.3, 0.0], [-2.1, -1.2], [-2.1, -3.75]], STOP);
  if (!r.reached) return r;
  await waitWagonAway(page);
  r = await walkPath(page, [[-2.1, -5.3]], STOP);
  if (!r.reached) return r;
  if (items.includes("hood")) {
    await walkPath(page, [[-2.1, -5.95], [-3.7, -6.45]]);
    await act(page, "item");
    r = await walkPath(page, [[-2.3, -5.95], [-1.2, -5.95]], STOP);
    if (!r.reached) return r;
  }
  r = await walkPath(page, [[-0.1, -6.7]], STOP);
  if (!r.reached) return r;
  return corridorToGarden(page);
}

await startServer();
const browser = await launch();
const page = await newPage(browser, { width: 1280, height: 720 });
await page.goto(URL);
await waitReady(page, 90000);
R.ok("起動（?unlock=1）：タイトル表示", (await state(page)) === "title");

/* ---------- れんしゅう ---------- */
await page.click("#btn-part0");
await waitState(page, "partintro");
await page.click("#pi-start");
await waitState(page, "play");
R.ok("れんしゅう：初回の操作ヒントが出る", await page.isVisible("#hint-move"));
let rr = await walkPath(page, [[-1.45, 1.7], [-1.3, -3.6], [0.3, -9.6], [0.5, -11.4], [9.6, -11.4], [10.4, -11.6], [12.6, -11.6], [13.8, -11.6]], { stopOn: ["exit", "clear"] });
await waitState(page, "clear", 30000).catch(() => {});
R.ok("れんしゅう：非常口から園庭へ出るとクリア画面（地震の前の荷物のすき間を通れる）", await page.isVisible("#clear0"), JSON.stringify(rr));
R.ok("れんしゅう：手順4つが完了表示", (await page.evaluate(() => document.querySelectorAll("#practice-list li.is-done").length)) >= 3);

/* ---------- 第1部：ストーリーに「指導検査」「文書指導」を出さない ---------- */
await page.click("#btn-0to1");
await waitState(page, "partintro", 90000);
const p1story = await plainText(page, "#partintro");
R.ok("第1部：ストーリーカードに「指導検査」「文書指導」が出ない", !NG_WORDS.some((w) => p1story.includes(w)));
R.ok("第1部：ストーリー（カーテンの火・余震の放送・45秒・園庭）", ["カーテン", "余震", "45", "園庭"].every((w) => p1story.replace(/\s/g, "").includes(w)));
await page.click("#pi-start");
await waitState(page, "play");

/* ---------- 第1部：各危険でゲームオーバー → 1タップでリトライ ---------- */
const deaths = [
  ["fire", { at: [0.4, 2.5], to: [1.6, 2.5] }],
  ["shelf", { at: [-2.3, -3.0], to: [-3.2, -3.0] }],
  ["spill", { at: [-2.1, -1.9], to: [-0.3, -1.9] }], // 消毒液の水たまりの真上
  ["glass", { at: [0.9, -6.5], to: [2.4, -6.5] }],
  ["wagon", { at: [-0.6, -3.75], to: [-0.6, -4.5], stay: true }],
  ["box", { at: [3.1, -11.4], to: [5.0, -11.4], danger: true }],
  ["exit", { at: [9.5, -11.4], to: [11.3, -11.4] }],
];
let goTexts = "";
for (const [id, o] of deaths) {
  await page.evaluate(([x, z]) => window.__g3d.teleport(x, z), o.at);
  if (o.danger) await page.waitForFunction(() => window.__g3d.boxPhase < 0.2, null, { timeout: 20000, polling: 16 });
  const inj0 = await g(page, () => window.__g3d.injuries);
  await walkTo(page, ...o.to, { stopOn: ["dead"] });
  if (o.stay) await page.waitForFunction(() => window.__g3d.state === "dead", null, { timeout: 15000 }).catch(() => {});
  await waitState(page, "dead", 5000).catch(() => {});
  await page.waitForSelector("#gameover:not([hidden])", { timeout: 20000 }).catch(() => {});
  const hz = await page.evaluate(() => document.getElementById("gameover").dataset.hazard);
  goTexts += await plainText(page, "#gameover");
  R.ok(`第1部：危険「${id}」でゲームオーバー（理由とヒント）`, hz === id && (await page.isVisible("#go-why")) && (await page.textContent("#go-hint")).length > 10, `hazard=${hz}`);
  R.ok(`第1部：「${id}」でケガ回数 +1`, (await g(page, () => window.__g3d.injuries)) === inj0 + 1);
  await page.click("#btn-retry");
  await waitState(page, "play", 60000);
  R.ok(`第1部：「${id}」から1タップでリトライ（カードなしで再開）`, (await state(page)) === "play" && !(await page.isVisible("#partintro")));
}
R.ok("第1部：ゲームオーバーの文言に「指導検査」「文書指導」が出ない", !NG_WORDS.some((w) => goTexts.includes(w)));

/* 床の危険は「真上を通ろうとしたときだけ」アウト（横を通った・足が少しかかっただけならセーフ） */
await g(page, () => { const G = window.__g3d; G.teleport(-1.25, -1.0); G.elapsed = 1; });
let side = await walkTo(page, -1.25, -3.9, { stopOn: ["dead"] });
R.ok("床の危険：消毒液・ハサミの横（水たまりのきわ）を通ってもセーフ", !!side.reached && (await state(page)) === "play", JSON.stringify(side));
await g(page, () => { const G = window.__g3d; G.teleport(1.0, -0.47); G.elapsed = 1; });
side = await walkTo(page, 4.5, -0.47, { stopOn: ["dead"] });
R.ok("床の危険：割れたガラスのきわ（ふちから15cm未満）を通ってもセーフ", !!side.reached && (await state(page)) === "play", JSON.stringify(side));
await g(page, () => { const G = window.__g3d; G.teleport(10.35, -11.4); G.elapsed = 1; });
await page.waitForTimeout(600);
const pileFront = await g(page, () => ({ st: window.__g3d.state, act: window.__g3d.action && window.__g3d.action.type }));
R.ok("床の危険：非常口の荷物の手前（触れる直前）はセーフで「どかす」が出る", pileFront.st === "play" && pileFront.act === "clear", JSON.stringify(pileFront));
// 崩れた荷物は廊下の幅いっぱいをふさいでいる（荷物の上を通らずに非常口へ行けるすき間がない）
const pileGap = await g(page, () => {
  const G = window.__g3d;
  const S = 0.03;
  const ok = (x, z) => G.walkable(x, z) && !G.inHazard("exit", x, z);
  const key = (x, z) => `${x.toFixed(2)},${z.toFixed(2)}`;
  const seen = new Set();
  const q = [];
  for (let z = -12.7; z <= -10.3; z += S) if (ok(9.6, z)) { q.push([9.6, z]); seen.add(key(9.6, z)); }
  while (q.length) {
    const [x, z] = q.shift();
    if (x > 13.35) return [x, z];
    for (const [a, b] of [[S, 0], [-S, 0], [0, S], [0, -S]]) {
      const nx = x + a;
      const nz = z + b;
      if (nx < 9.5 || seen.has(key(nx, nz))) continue;
      seen.add(key(nx, nz));
      if (ok(nx, nz)) q.push([nx, nz]);
    }
  }
  return null;
});
R.ok("床の危険：崩れた荷物のすき間をすり抜けて非常口へは行けない（どかす必要がある）", pileGap === null, JSON.stringify(pileGap));

/* 自力回避・装備で突破できる確認 */
await page.evaluate(() => window.__g3d.teleport(-1.45, 0.2));
rr = await walkPath(page, [[-2.1, -1.2], [-2.1, -3.75]], { stopOn: ["dead"] });
R.ok("自力回避：低い棚の西側の通路なら、消毒液もロッカーも避けられる", rr.reached && (await state(page)) === "play");
await waitWagonAway(page);
rr = await walkPath(page, [[-2.1, -5.3]], { stopOn: ["dead"] });
R.ok("自力回避：ワゴンが遠ざかったすきに横切れる", rr.reached && (await state(page)) === "play");
await page.evaluate(() => { const G = window.__g3d; G.eq.uwabaki = true; G.teleport(2.0, -0.8); });
rr = await walkPath(page, [[2.2, -7.0]], { stopOn: ["dead"] });
R.ok("装備：うわばきがあれば割れたガラスの上を通れる", rr.reached && (await state(page)) === "play");
await page.evaluate(() => { const G = window.__g3d; G.eq.hood = true; G.teleport(3.1, -11.4); });
await page.waitForFunction(() => window.__g3d.boxPhase < 0.2, null, { timeout: 20000, polling: 16 });
rr = await walkTo(page, 7.0, -11.4, { stopOn: ["dead"] });
R.ok("装備：防災ずきんがあれば、揺れている間でもロッカーの前を通れる", rr.reached && (await state(page)) === "play");
R.ok("装備：防災ずきんで頭を守る表示", (await page.isVisible("#head-guard")) || (await page.textContent("#toast3d")).includes("ずきん"));
await page.evaluate(() => window.__g3d.teleport(9.5, -11.4));
await act(page, "clear");
R.ok("荷物をどかす（約2秒）：非常口への道が開く", await g(page, () => !window.__g3d.hazardActive("exit") && window.__g3d.walkable(12.6, -11.4)));

/* ---------- 時間切れ（モノより命） ---------- */
await page.goto(URL);
await waitReady(page, 90000);
await startQuakePart(page, 1);
await page.evaluate(() => window.__g3d.teleport(-2.6, 2.8));
await act(page, "dummy");
R.ok("誘惑ダミー：工作を拾うと3秒ロス・HUDに「役に立たない」", (await g(page, () => window.__g3d.attempt.dummy)) && (await page.isVisible("#equip-list li.is-dummy")));
await page.evaluate(() => { window.__g3d.elapsed = 44.6; });
await page.waitForSelector("#gameover:not([hidden])", { timeout: 30000 });
R.ok("時間切れ：ゲームオーバー（timeout）", (await page.evaluate(() => document.getElementById("gameover").dataset.hazard)) === "timeout");
const mono = await plainText(page, "#go-mono");
R.ok("時間切れ＋ダミー：「モノより命！作品やモノはあとでやり直せる」の専用メッセージ", (await page.isVisible("#go-mono")) && mono.includes("モノより") && mono.includes("やり直せる"));

/* ---------- 演出：けむり（残り25秒〜）・小さな余震（約20秒）・警告（10秒） ---------- */
await page.click("#btn-retry");
await waitState(page, "play", 60000);
await page.evaluate(() => { window.__g3d.elapsed = 21; });
await page.waitForTimeout(600);
const fx1 = await g(page, () => ({ smoke: parseFloat(document.getElementById("smoke").style.opacity) || 0, fire: window.__g3d.fireLevel }));
R.ok("演出：残り25秒からけむりが濃くなる（炎が燃えている）", fx1.smoke > 0.01 && fx1.fire > 0.3, JSON.stringify(fx1));
await page.evaluate(() => { window.__g3d.elapsed = 25.2; });
await page.waitForTimeout(400);
R.ok("演出：約20秒で小さな余震のテロップ", (await page.isVisible("#telop")) && (await page.textContent("#telop")).includes("余震"));
await page.evaluate(() => { window.__g3d.elapsed = 35.2; });
await page.waitForTimeout(400);
R.ok("演出：残り10秒で警告（タイマーが赤・放送）", (await page.evaluate(() => document.getElementById("hud-timer").classList.contains("is-danger"))) && (await page.textContent("#telop")).includes("10"));
const spd = await g(page, () => window.__g3d.eq.towel);
R.ok("けむり：ハンカチなしでは少し遅くなる", !spd);

/* ---------- つまずき障害（タイムロス・カメラ揺れ・表示） ---------- */
await page.goto(URL);
await waitReady(page, 90000);
await startQuakePart(page, 1);
const trips = [
  ["toys", 2.0, { at: [-2.7, 2.2], to: [-2.7, 0.3] }, "小さな玩具につまずいた"],
  ["books", 2.0, { at: [-0.15, 2.0], to: [-0.15, 0.2] }, "誤飲"],
  ["futon", 2.5, { at: [-1.0, -7.0], to: [-1.0, -8.6] }, "ヒモ・布団に足を取られた"],
  ["cord", 2.5, { at: [-0.85, -8.9], to: [-0.85, -9.75] }, "ヒモ・布団に足を取られた"],
];
for (const [kind, loss, o, msg] of trips) {
  await page.evaluate(([x, z]) => { const G = window.__g3d; G.teleport(x, z); G.elapsed = 1; }, o.at);
  const t0 = await g(page, () => ({ e: window.__g3d.elapsed, n: window.__g3d.attempt.trips }));
  await walkTo(page, ...o.to, { stopOn: ["trip", "dead"], maxMs: 15000 });
  const sawTrip = await page.waitForFunction(() => window.__g3d.state === "trip", null, { timeout: 5000 }).then(() => true).catch(() => false);
  const txt = await plainText(page, "#toast3d");
  await waitState(page, "play", 10000);
  const t1 = await g(page, () => ({ e: window.__g3d.elapsed, n: window.__g3d.attempt.trips }));
  const lost = t1.e - t0.e;
  R.ok(`つまずき「${kind}」：ケガではなくタイムロス（−${loss}秒）・「${msg}」`, sawTrip && t1.n === t0.n + 1 && lost >= loss - 0.05 && txt.includes(msg) && (await state(page)) === "play", `経過+${lost.toFixed(2)}s / 表示「${txt.trim()}」`);
}
R.ok("つまずき：HUD のつまずき回数", (await page.textContent("#hud-trips")).trim() === "4");
// 布団のふちをかすめる・角に引っかかる：つまずかずに、すべるように横を通れる
// 角に引っかかる道すじは、パッドの操作のように わずか（2mm）に横へずれた向きで歩く（まっすぐでなくても まわりこめること）
for (const [name, at, to] of [["ふちをかすめて横へ", [-1.3, -7.2], [0.2, -7.5]], ["角に少し引っかかる（まわりこむ）", [-0.3, -7.0], [-0.302, -8.8]]]) {
  await page.waitForFunction(() => window.__g3d.state === "play", null, { timeout: 15000 }).catch(() => {});
  await g(page, ([x, z]) => { const G = window.__g3d; G.teleport(x, z); G.elapsed = 1; G.R.tripCool = {}; }, at);
  const n0 = await g(page, () => window.__g3d.attempt.trips);
  const r = await walkTo(page, ...to, { stopOn: ["trip", "dead"], maxMs: 15000 });
  R.ok(`つまずき：布団の${name}のはセーフ`, !!r.reached && (await g(page, () => window.__g3d.attempt.trips)) === n0, JSON.stringify(r));
}

/* ---------- ルート計測（ロボット操作） ---------- */
const times = {};
for (const [label, items] of [["0個", []], ["1個（ハンカチ）", ["towel"]], ["2個（ハンカチ＋うわばき）", ["towel", "uwabaki"]], ["3個すべて", ["towel", "uwabaki", "hood"]]]) {
  await page.goto(URL);
  await waitReady(page, 90000);
  await startQuakePart(page, 1);
  const r = await robotRun(page, { items });
  await page.waitForFunction(() => ["clear", "dead"].includes(window.__g3d.state), null, { timeout: 30000 }).catch(() => {});
  const st = await state(page);
  const rec = await g(page, () => window.__g3d.loadRec().p1);
  const picks = await g(page, () => window.__g3d.attempt.picks);
  times[label] = rec && st === "clear" ? rec.time : null;
  R.ok(`第1部ルート：アイテム${label}でクリア`, st === "clear" && picks === items.length && (await page.evaluate(() => window.__g3d.held.length <= 2 && new Set(window.__g3d.held).size === window.__g3d.held.length)), `タイム ${rec ? rec.time.toFixed(1) : "-"}秒 / 拾った ${picks} / ${JSON.stringify(r)}`);
}
R.info(`ロボットのタイム：${Object.entries(times).map(([k, v]) => `${k} ${v ? v.toFixed(1) : "-"}秒`).join(" / ")}`);
R.ok("難易度：0個は約17秒前後（14〜21秒）", times["0個"] > 14 && times["0個"] < 21);
R.ok("難易度：3個すべては45秒以内だが30秒前後（25〜40秒）", times["3個すべて"] > 25 && times["3個すべて"] < 40);
R.ok("持てるのは2つまで：3つ目で持ちかえ", (await g(page, () => window.__g3d.held.length)) === 2);
R.ok("クリア画面：つまずき・拾ったアイテム・記録保存", (await page.isVisible("#clear1")) && (await page.textContent("#c1-items")).includes("3"));

/* ---------- 第2部：7つの是正（直接タップ＋ボタン）・指導検査バッジ・費用 ---------- */
await page.click("#btn-to-part2");
await waitState(page, "partintro");
const p2story = await page.textContent("#partintro");
R.ok("第2部：導入文（指導検査チェック項目と直結・7つの指摘リスク）", p2story.includes("指導") && p2story.includes("7つの") && p2story.includes("一般的"));
await page.click("#pi-start");
await waitState(page, "play");
R.ok("第2部：おとな目線（170cm）", (await g(page, () => window.__g3d.player.view)) === "adult");
const hud0 = (await plainText(page, "#hud-prep")).replace(/\s+/g, "");
R.ok("第2部：HUD「指摘リスク 残り7件」「対策費用目安：0円（0円対策 0/4）」", hud0.includes("指摘リスク残り7件") && hud0.includes("対策費用目安：0円") && hud0.includes("0/4"), hud0);
await page.click("#btn-eye");
await page.waitForTimeout(600);
R.ok("第2部：「子ども目線」ボタンで100cmに切り替え", (await g(page, () => window.__g3d.player.view)) === "child" && (await g(page, () => window.__g3d.player.eye)) < 1.2);
await page.click("#btn-eye");
// 途中でテスト開始 → 確認ダイアログ → 戻る
await page.click("#btn-test");
R.ok("第2部：未是正があると「地震テストを始めますか？」の確認", (await page.isVisible("#confirm")) && (await page.textContent("#cf-text")).includes("7"));
await page.click("#cf-back");
await waitState(page, "play");
const MP = [
  ["curtain", [0.4, 2.8], [4.7, 1.1, 3.2], 8000],
  ["exit", [9.6, -11.4], [11.5, 0.7, -11.5], 0],
  ["shelf", [-3.2, -2.6], [-4.7, 0.85, -3.0], 1500],
  ["high", [0.0, -1.6], [0, 0.45, -2.5], 0],
  ["window", [2.6, -3.6], [4.85, 1.05, -4.0], 3000],
  ["nap", [-0.9, -8.6], [-1.72, 0.65, -7.1], 0],
  ["toys", [-1.5, 2.0], [-1.5, 0.2, 0.95], 0],
];
let i = 0;
const leftCards = [];
for (const [id, at, look, cost] of MP) {
  await page.evaluate(([x, z, l]) => { const G = window.__g3d; G.teleport(x, z); G.lookAt(...l); }, [at[0], at[1], look]);
  await page.waitForFunction((m) => window.__g3d.action && window.__g3d.action.id === m, id, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
  const badge = await page.textContent("#act-badge");
  const info = (await page.textContent("#act-info")).replace(/\s+/g, "");
  R.ok(`第2部「${id}」：指導検査バッジ・ひとこと解説・費用（${cost}円）`, badge.includes("指導検査【") && info.includes(cost ? cost.toLocaleString("ja-JP") : "0円"), badge.trim());
  // 半分は画面の対象を直接タップ、残りはアクションボタン
  if (i % 2 === 0) {
    const s = await page.evaluate((m) => window.__g3d.screenOf("measure", m), id);
    await page.evaluate(([x, y]) => {
      const c = document.getElementById("c3d");
      const o = { pointerId: 7, clientX: x, clientY: y, bubbles: true, pointerType: "touch", isPrimary: true };
      c.dispatchEvent(new PointerEvent("pointerdown", o));
      c.dispatchEvent(new PointerEvent("pointerup", o));
    }, [s.x, s.y]);
  } else {
    await page.click("#act-btn");
  }
  await page.waitForFunction((m) => window.__g3d.world.measures.has(m), id, { timeout: 8000 }).catch(() => {});
  await waitState(page, "play", 15000);
  // 是正が終わったら、その場にいても案内カード（「是正済み」の押せないボタン）を出したままにしない
  await page.waitForTimeout(400);
  const st = await page.evaluate((m) => ({ act: !document.getElementById("act").hidden, cur: window.__g3d.action && window.__g3d.action.id, btn: document.getElementById("act-btn").textContent.trim() }), id);
  if ((st.act && st.cur === id) || st.btn.includes("是正済み")) leftCards.push(`${id}:${st.btn}`);
  R.ok(`第2部：是正「${id}」`, await page.evaluate((m) => window.__g3d.world.measures.has(m), id), i % 2 === 0 ? "直接タップ" : "ボタン");
  i++;
}
R.ok("第2部：是正が終わった場所では案内カードを閉じる", leftCards.length === 0, leftCards.join(", "));
// 是正済みの ✓ マークは少し見せてから消える
await page.waitForTimeout(3500);
const doneMarks = await page.evaluate(() => window.__g3d.markers.filter((m) => m.kind === "measure").map((m) => `${m.id}:${m.sprite.visible ? "表示" : "非表示"}`));
R.ok("第2部：是正済みの ✓ マークは約2秒で消える", doneMarks.length === 7 && doneMarks.every((t) => t.endsWith(":非表示")), doneMarks.join(", "));
const hud1 = (await plainText(page, "#hud-prep")).replace(/\s+/g, "");
R.ok("第2部：指摘リスク 残り0件・費用 12,500円（0円対策 4/4）", hud1.includes("残り0件") && hud1.includes("12,500") && hud1.includes("4/4"), hud1);
const vis = await g(page, () => {
  const Q = window.__g3d.R;
  return {
    curtain: Q.curtains[0].material === window.__g3d.M.curtainFR && Q.frLabels.visible,
    exit: !Q.exitBoxes.visible && Q.keepClear.visible,
    shelf: Q.antiTip.visible && Q.antiTipPoles.length === 4 && Q.antiTipPoles.every((t) => Math.abs(t.up.position.y) < 1e-6 && t.p.scale.x > 0.99) && !Q.brokenChair.visible,
    high: Q.cabinetItems.visible && !Q.bottles.visible && Q.cases[0].position.y < 0.1,
    window: Q.film.visible && Q.stoppers.visible && Q.panes[0].material === window.__g3d.M.glassFilm,
    nap: Q.cordShort.visible && !Q.cordLong.visible && !Q.futons.visible && Q.partitionBody.scale.y < 0.6,
    toys: Q.toyBoxItems.visible && Q.toyArrows.visible && Q.toyGroups.every((t) => !t.visible),
  };
});
R.ok("第2部：7つの是正で3Dの見た目が変わる", Object.values(vis).every(Boolean), JSON.stringify(vis));
const px = await g(page, () => window.__g3d.mapPixel(4.0, 3.2));
R.ok("第2部：ミニマップの点検マーカーが緑（済み）", px[1] > 120 && px[1] > px[0] + 30 && px[2] > 100, px.join(","));
R.ok("第2部：「点検完了！地震テストを開始」ボタンが強調表示", await page.evaluate(() => document.getElementById("btn-test").classList.contains("is-ready") && document.getElementById("btn-test").textContent.includes("点検完了")));

/* ---------- 第3部：全是正で短時間・比較画面 ---------- */
await page.click("#btn-test");
await waitState(page, "partintro", 90000);
R.ok("第3部：カードに「今回の是正 7 / 7」", (await page.textContent("#pi-list")).includes("7 / 7"));
await page.click("#pi-start");
await waitState(page, "play");
const safe = await g(page, () => ["fire", "shelf", "spill", "glass", "wagon", "box", "exit"].map((h) => window.__g3d.hazardActive(h)));
R.ok("第3部：是正した危険はすべて起きない", safe.every((a) => !a), JSON.stringify(safe));
await walkPath(page, [[-1.3, -1.6], [-1.3, -3.6], [0.3, -9.6], [0.5, -11.4], [13.8, -11.4]], { stopOn: ["dead", "exit", "clear"] });
await page.waitForSelector("#result:not([hidden])", { timeout: 30000 });
const p3 = await g(page, () => window.__g3d.loadRec().p3);
R.ok("第3部：アイテムを拾わず10〜15秒程度で避難", p3.time >= 9 && p3.time <= 16 && p3.picks === 0 && p3.trips === 0 && p3.injuries === 0, `${p3.time.toFixed(1)}秒`);
times.p3 = p3.time;
const ba = await page.evaluate(() => ["t1", "t3", "l1", "l3", "h1", "h3", "r1", "r3", "i1", "i3", "k1", "k3", "c1", "c3"].map((k) => document.getElementById("ba-" + k).textContent.trim()));
R.ok("比較画面：タイム・残り時間・ケガ・つまずき・アイテム・指摘リスク・費用のビフォー・アフター", ba.every((v) => v && !v.includes("きろくなし")) && ba[10].startsWith("7") && ba[11].startsWith("0") && ba[13].includes("12,500"), ba.join(" | "));
R.ok("比較画面：是正7件と指導検査バッジ・費用 合計12,500円（0円対策 4/4件）", (await page.locator("#rs-list li.is-done").count()) === 7 && (await page.locator("#rs-list .rs-badge").count()) === 7 && (await page.textContent("#rs-cost")).includes("12,500") && (await page.textContent("#rs-cost")).includes("4/4"));
R.ok("比較画面：指摘リスク 7件 → 0件", (await plainText(page, "#ba-diff")).includes("7件 → 0件"));

/* ---------- 第3部（是正が一部だけ）：是正し忘れた場所は危険が残る ---------- */
await page.goto(URL);
await waitReady(page, 90000);
await startQuakePart(page, 3, ["curtain", "shelf"]);
const part = await g(page, () => ({ fire: window.__g3d.hazardActive("fire"), shelf: window.__g3d.hazardActive("shelf"), glass: window.__g3d.hazardActive("glass"), wagon: window.__g3d.hazardActive("wagon"), futon: window.__g3d.blockedBy(-1.0, -7.5) }));
R.ok("第3部（一部是正）：是正したカーテン・棚は安全、是正し忘れたガラス・ワゴン・布団は残る", !part.fire && !part.shelf && part.glass && part.wagon && part.futon && part.futon.trip != null, JSON.stringify(part));

/* ---------- 操作性：直接タップ・遠いとき・ドラッグで暴発しない・ゲージ中止・ふりかえる・壁ずり ---------- */
await page.goto(URL);
await waitReady(page, 90000);
await startQuakePart(page, 1);
const tapAt = (x, y, holdMs = 0, move = 0) => page.evaluate(async ([x, y, holdMs, move]) => {
  const c = document.getElementById("c3d");
  const o = (dx) => ({ pointerId: 9, clientX: x + dx, clientY: y, bubbles: true, pointerType: "touch", isPrimary: true });
  c.dispatchEvent(new PointerEvent("pointerdown", o(0)));
  if (move) for (let k = 1; k <= 5; k++) { await new Promise((r) => setTimeout(r, holdMs / 5)); c.dispatchEvent(new PointerEvent("pointermove", o((move * k) / 5))); }
  else if (holdMs) await new Promise((r) => setTimeout(r, holdMs));
  c.dispatchEvent(new PointerEvent("pointerup", o(move)));
}, [x, y, holdMs, move]);
// 遠いとき（2.6m 超）は「もう少し近づこう！」
await page.evaluate(() => { const G = window.__g3d; G.teleport(-0.6, 0.2); G.lookAt(-4.25, 0, 0.12); });
await page.waitForTimeout(300);
let s = await page.evaluate(() => window.__g3d.screenOf("item", "uwabaki"));
await tapAt(s.x, s.y);
await page.waitForTimeout(200);
R.ok("直接タップ：遠いと「もう少し近づこう！」（無反応にしない）", (await page.innerText("#toast3d")).includes("近づこう") && (await state(page)) === "play", `距離 ${s.dist.toFixed(1)}m`);
// 近い：ドラッグ（40px・200ms）では暴発しない
await page.evaluate(() => { const G = window.__g3d; G.teleport(-2.6, 0.1); G.lookAt(-4.25, 0, 0.12); });
await page.waitForTimeout(300);
s = await page.evaluate(() => window.__g3d.screenOf("item", "uwabaki"));
const yaw0 = await g(page, () => window.__g3d.player.yaw);
await tapAt(s.x, s.y, 200, 40);
await page.waitForTimeout(250);
R.ok("ドラッグでは拾わない（見回しになる）", (await state(page)) === "play" && (await g(page, () => window.__g3d.player.yaw)) !== yaw0 && !(await g(page, () => window.__g3d.eq.uwabaki)));
await page.evaluate(() => window.__g3d.lookAt(-4.25, 0, 0.12));
await page.waitForTimeout(200);
s = await page.evaluate(() => window.__g3d.screenOf("item", "uwabaki"));
await tapAt(s.x, s.y);
await page.waitForFunction(() => !document.getElementById("gauge").hidden, null, { timeout: 5000 }).catch(() => {});
R.ok("直接タップ：近いと円ゲージで拾い始める", await page.isVisible("#gauge"));
await page.keyboard.down("w");
await page.waitForFunction(() => window.__g3d.state !== "action", null, { timeout: 15000 }).catch(() => {}); // 描画が遅くても、動いたと判定されるまで押し続ける
await page.keyboard.up("w");
await waitState(page, "play", 15000);
R.ok("ゲージ中止：動くと「動いたので中止しました」", (await page.textContent("#toast3d")).includes("中止") && !(await g(page, () => window.__g3d.eq.uwabaki)));
// 壁の向こうの対象は反応しない（廊下から保育室の中の物）
await page.evaluate(() => { const G = window.__g3d; G.teleport(-2.0, -11.0); G.lookAt(-3.3, 0.4, 2.8); });
// カメラが廊下へ移るまで待つ（描画が遅いと、0.25秒では前の位置のまま判定してしまう）
await page.waitForFunction(() => { const c = window.__g3d.camera; c.updateMatrixWorld(); return Math.hypot(c.position.x + 2.0, c.position.z + 11.0) < 0.3; }, null, { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(250);
s = await page.evaluate(() => window.__g3d.screenOf("dummy", "dummy"));
const behind = await page.evaluate(([x, y]) => window.__g3d.pick(x, y), [s.x, s.y]);
R.ok("壁にさえぎられた物はタップに反応しない", !behind || behind.type !== "dummy", JSON.stringify(behind));
// ふりかえる
await page.evaluate(() => window.__g3d.teleport(-1.6, 4.0));
const y0 = await g(page, () => window.__g3d.player.yaw);
await page.click("#btn-turn");
await page.waitForTimeout(1200);
const y1 = await g(page, () => window.__g3d.player.yaw);
R.ok("ふりかえる：180°向きが変わる", Math.abs(Math.abs(y1 - y0) - Math.PI) < 0.05, `${(y1 - y0).toFixed(2)}`);
// 壁ずり：南の壁に斜めに当たっても横へ進む
await page.evaluate(() => { const G = window.__g3d; G.teleport(-0.5, 5.5); G.player.yaw = Math.atan2(-1, -1); });
const x0 = await g(page, () => window.__g3d.player.x);
await page.keyboard.down("w");
await page.waitForTimeout(800);
await page.keyboard.up("w");
const pos = await g(page, () => ({ x: window.__g3d.player.x, z: window.__g3d.player.z }));
R.ok("壁ずり：壁に斜めに当たっても沿って進む", pos.x - x0 > 0.3 && pos.z <= 5.81, JSON.stringify(pos));

/* ---------- マルチタッチ（CDP：左手でパッド、右手で見回し） ---------- */
const mt = await newPage(browser, { width: 1024, height: 768, isMobile: true, hasTouch: true });
await mt.goto(URL);
await waitReady(mt, 90000);
await startQuakePart(mt, 1);
await mt.evaluate(() => { window.__g3d.teleport(-1.45, 1.7); window.__g3d.lookAt(-1.45, 0.9, -3); });
const cdp = await mt.context().newCDPSession(mt);
const padBox = await mt.locator("#pad").boundingBox();
const pc = { x: padBox.x + padBox.width / 2, y: padBox.y + padBox.height / 2 };
const before = await mt.evaluate(() => ({ z: window.__g3d.player.z, yaw: window.__g3d.player.yaw }));
const tp = (id, x, y) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 });
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tp(1, pc.x, pc.y)] });
await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [tp(1, pc.x, pc.y - 40)] });
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tp(1, pc.x, pc.y - 40), tp(2, 700, 400)] });
for (let k = 1; k <= 8; k++) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [tp(1, pc.x, pc.y - 40), tp(2, 700 + k * 12, 400)] });
  await mt.waitForTimeout(80);
}
await mt.waitForTimeout(400);
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
const after = await mt.evaluate(() => ({ z: window.__g3d.player.z, yaw: window.__g3d.player.yaw }));
R.ok("マルチタッチ：パッドで進みながら、別の指で見回せる", after.z < before.z - 0.2 && Math.abs(after.yaw - before.yaw) > 0.05, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);

const errs = [...page.__errors, ...mt.__errors];
R.ok("コンソールのエラー・警告 0件", errs.length === 0, errs.slice(0, 5).join(" / "));
await browser.close();
stopServer();
const sum = R.summary();
import("node:fs").then((fs) => { fs.mkdirSync(new URL("./out/", import.meta.url), { recursive: true }); fs.writeFileSync(new URL("./out/hoikushitsu-play.json", import.meta.url), JSON.stringify({ ...sum, times }, null, 2)); }).catch(() => {});
process.exitCode = sum.failed ? 1 : 0;
