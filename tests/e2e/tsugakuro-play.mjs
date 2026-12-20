/* =========================================================
 * 通学路編：機能テスト（通しプレイ・危険・つまずき・ルート計測・操作性）
 *   node tests/e2e/tsugakuro-play.mjs
 * ========================================================= */
import { launch, newPage, startServer, stopServer, waitReady, waitState, walkTo, walkPath, reporter, BASE } from "./helpers.mjs";

const URL = `${BASE}/tsugakuro.html?lq&speed=2&unlock=1`;
const R = reporter("tsugakuro-play");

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
const g = (page, expr) => page.evaluate(expr);
const state = (page) => g(page, () => window.__g3d.state);
async function pressAction(page) {
  await page.evaluate(() => window.__g3d.doAction());
}
/** アクションボタンが出るまで待ってから押し、play に戻るまで待つ */
async function act(page, type) {
  await page.waitForFunction((t) => window.__g3d.action && window.__g3d.action.type === t, type, { timeout: 15000 });
  await pressAction(page);
  await page.waitForFunction(() => window.__g3d.state === "action" || window.__g3d.state === "play", null, { timeout: 5000 });
  await waitState(page, "play", 30000);
}
/** 軒下の落下エリア：予兆（パラパラ）が止んだ直後まで待つ */
async function waitEavesGap(page) {
  await page.waitForFunction(() => { const p = window.__g3d.eavesPhase; return p > 1.45 && p < 1.75; }, null, { timeout: 20000, polling: 16 });
}

/* ロボットのルート（アイテム0個）：自転車とプランターのすき間 → 道の真ん中 → 電線の反対側 → 角で安全確認 → 自販機の前を避ける → 予兆のすきに軒下 → 看板のすき間 → 公園 */
const LEG1 = [[0.1, -1.0], [0.1, -3.0], [0.0, -9.4], [-0.6, -11.0], [-0.6, -12.4], [0.6, -15.0], [1.2, -17.3]];
const LEG2 = [[3.5, -18.6], [8.6, -18.65]];
const LEG3 = [[12.3, -18.2], [14.0, -18.2], [17.2, -18.3]];
async function robotRun(page, { items = [], waitGap = true } = {}) {
  if (items.includes("whistle")) { await walkPath(page, [[-1.2, 2.2]]); await act(page, "item"); }
  if (items.includes("towel")) { await walkPath(page, [[0.1, -1.0], [0.1, -3.0], [1.4, -4.2]]); await act(page, "item"); }
  const leg1 = items.includes("towel") ? [[0.0, -4.8], ...LEG1.slice(2)] : LEG1;
  for (const pt of leg1) {
    const r = await walkTo(page, ...pt, { stopOn: ["dead", "exit", "clear"] });
    if (!r.reached) return r;
  }
  if (items.includes("helmet")) { await walkPath(page, [[-1.45, -19.9]]); await act(page, "item"); await walkTo(page, 1.2, -18.0); }
  // 持てるのは2つまで：ホイッスルを手放していたら、角で安全確認
  if (!(await page.evaluate(() => window.__g3d.eq.whistle))) await act(page, "check");
  let r = await walkPath(page, LEG2, { stopOn: ["dead"] });
  if (!r.reached) return r;
  if (waitGap && !(await page.evaluate(() => window.__g3d.eq.helmet))) await waitEavesGap(page);
  r = await walkPath(page, LEG3, { stopOn: ["dead", "exit", "clear"] });
  return r;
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
await walkPath(page, [[0.1, -3.0], [0.0, -9.4], [0.4, -15.0], [1.5, -18.4], [17.2, -18.4]], { stopOn: ["exit", "clear"] });
await waitState(page, "clear", 30000);
R.ok("れんしゅう：公園に入るとクリア画面", await page.isVisible("#clear0"));
R.ok("れんしゅう：手順4つが完了表示", (await page.evaluate(() => document.querySelectorAll("#practice-list li.is-done").length)) >= 3);

/* ---------- 第1部：各危険でゲームオーバー → 1タップでリトライ ---------- */
const deaths = [
  ["branch", { at: [0.6, -6.0], to: [1.9, -6.0] }],
  ["wall", { at: [-0.4, -6.0], to: [-1.7, -6.0] }],
  ["wire", { at: [-0.6, -11.6], to: [0.7, -11.6] }],
  ["corner", { at: [1.0, -18.0], to: [3.6, -18.0] }],
  ["vending", { at: [6.0, -18.7], to: [6.0, -17.3], pre: "corner" }],
  ["eaves", { at: [8.6, -18.6], to: [10.6, -18.6], pre: "corner", danger: true }],
];
await page.click("#btn-0to1");
await waitState(page, "partintro", 90000);
await page.click("#pi-start");
await waitState(page, "play");
for (const [id, o] of deaths) {
  await page.evaluate(([x, z, pre]) => { const G = window.__g3d; G.teleport(x, z); if (pre === "corner") G.R.cornerChecked = true; }, [...o.at, o.pre || ""]);
  if (o.danger) await page.waitForFunction(() => window.__g3d.eavesPhase < 0.2, null, { timeout: 20000, polling: 16 });
  const inj0 = await g(page, () => window.__g3d.injuries);
  await walkTo(page, ...o.to, { stopOn: ["dead"] });
  await waitState(page, "dead", 5000).catch(() => {});
  await page.waitForSelector("#gameover:not([hidden])", { timeout: 20000 }).catch(() => {});
  const hz = await page.evaluate(() => document.getElementById("gameover").dataset.hazard);
  R.ok(`第1部：危険「${id}」でゲームオーバー（理由とヒント）`, hz === id && (await page.isVisible("#go-why")) && (await page.textContent("#go-hint")).length > 10, `hazard=${hz}`);
  R.ok(`第1部：「${id}」でケガ回数 +1`, (await g(page, () => window.__g3d.injuries)) === inj0 + 1);
  await page.click("#btn-retry");
  await waitState(page, "play", 60000);
  R.ok(`第1部：「${id}」から1タップでリトライ（カードなしで再開）`, (await state(page)) === "play" && !(await page.isVisible("#partintro")));
}
// 安全に通れる確認：同じ危険でも、装備・観察・迂回で突破できる
await page.evaluate(() => { const G = window.__g3d; G.teleport(0.0, -4.0); });
let rr = await walkTo(page, 0.0, -9.4, { stopOn: ["dead"] });
R.ok("自力回避：道の真ん中寄りなら、塀と枝の間を通れる", rr.reached);
await page.evaluate(() => { const G = window.__g3d; G.eq.helmet = true; G.R.cornerChecked = true; G.teleport(8.6, -18.6); });
await page.waitForFunction(() => window.__g3d.eavesPhase < 0.2, null, { timeout: 20000, polling: 16 });
rr = await walkTo(page, 12.0, -18.6, { stopOn: ["dead"] });
R.ok("装備：ヘルメットがあれば落下の予兆中でも軒下を通れる", rr.reached && (await state(page)) === "play");
R.ok("装備：ヘルメットで頭を守る表示", await page.isVisible("#head-guard") || (await page.textContent("#toast3d")).includes("ヘルメット"));

/* ---------- 時間切れ（モノより命） ---------- */
await page.click("#hud a.hud-back").catch(() => {});
await page.goto(URL);
await waitReady(page, 90000);
await startQuakePart(page, 1);
await page.evaluate(() => window.__g3d.teleport(0.85, -9.2));
await act(page, "dummy");
R.ok("誘惑ダミー：キーホルダーを拾うと3秒ロス・HUDに「役に立たない」", (await g(page, () => window.__g3d.attempt.dummy)) && (await page.isVisible("#equip-list li.is-dummy")));
await page.evaluate(() => { window.__g3d.elapsed = 44.6; });
await page.waitForSelector("#gameover:not([hidden])", { timeout: 30000 });
R.ok("時間切れ：ゲームオーバー（timeout）", (await page.evaluate(() => document.getElementById("gameover").dataset.hazard)) === "timeout");
R.ok("時間切れ＋ダミー：「モノより命！」の専用メッセージ", (await page.isVisible("#go-mono")) && (await page.textContent("#go-mono")).includes("モノより"));

/* ---------- つまずき障害（タイムロス・カメラ揺れ・表示） ---------- */
await page.click("#btn-retry");
await waitState(page, "play", 60000);
const trips = [
  ["bike", 2.5, { at: [-1.0, -1.0], to: [-1.0, -3.2] }],
  ["step", 2.0, { at: [-1.9, -10.6], to: [-1.9, -12.8] }],
  ["aboard", 2.0, { at: [12.1, -16.9], to: [13.6, -16.9], pre: true }],
];
for (const [kind, loss, o] of trips) {
  await page.evaluate(([x, z, pre]) => { const G = window.__g3d; G.teleport(x, z); G.elapsed = 1; if (pre) { G.R.cornerChecked = true; G.eq.helmet = true; } }, [...o.at, !!o.pre]);
  const t0 = await g(page, () => ({ e: window.__g3d.elapsed, n: window.__g3d.attempt.trips }));
  await walkTo(page, ...o.to, { stopOn: ["trip", "dead"], maxMs: 15000 });
  const sawTrip = await page.waitForFunction(() => window.__g3d.state === "trip", null, { timeout: 5000 }).then(() => true).catch(() => false);
  const txt = await page.textContent("#toast3d");
  await waitState(page, "play", 10000);
  const t1 = await g(page, () => ({ e: window.__g3d.elapsed, n: window.__g3d.attempt.trips }));
  const lost = t1.e - t0.e;
  R.ok(`つまずき「${kind}」：ケガではなくタイムロス（−${loss}秒）`, sawTrip && t1.n === t0.n + 1 && lost >= loss - 0.05 && (await state(page)) === "play", `経過+${lost.toFixed(2)}s / 表示「${txt.trim()}」`);
}
R.ok("つまずき：HUD のつまずき回数", (await page.textContent("#hud-trips")).trim() === "3");
// 倒れた自転車のふちをかすめる・角に少し引っかかる：つまずかずに、すべるように横を通れる
// 角に引っかかる道すじは、パッドの操作のように わずか（2mm）に横へずれた向きで歩く（まっすぐでなくても まわりこめること）
for (const [name, at, to] of [["ふちをかすめて横へ", [-1.5, -1.4], [0.1, -2.9]], ["角に少し引っかかる（まわりこむ）", [-0.2, -1.2], [-0.202, -3.0]]]) {
  await page.waitForFunction(() => window.__g3d.state === "play", null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(([x, z]) => { const G = window.__g3d; G.teleport(x, z); G.elapsed = 1; G.R.tripCool = {}; }, at);
  const n0 = await g(page, () => window.__g3d.attempt.trips);
  const r = await walkTo(page, ...to, { stopOn: ["trip", "dead"], maxMs: 15000 });
  R.ok(`つまずき：自転車の${name}のはセーフ`, !!r.reached && (await g(page, () => window.__g3d.attempt.trips)) === n0, JSON.stringify(r));
}
// 側溝のフタ：ふちを踏んだだけではつまずかない（真上を通ったときだけ）
await page.waitForFunction(() => window.__g3d.state === "play", null, { timeout: 15000 }).catch(() => {});
await page.evaluate(() => { const G = window.__g3d; G.teleport(-1.45, -10.6); G.elapsed = 1; });
{
  const n0 = await g(page, () => window.__g3d.attempt.trips);
  const r = await walkTo(page, -1.45, -12.8, { stopOn: ["trip", "dead"], maxMs: 15000 });
  R.ok("つまずき：側溝のフタのふち（真上でない）を通るのはセーフ", !!r.reached && (await g(page, () => window.__g3d.attempt.trips)) === n0, JSON.stringify(r));
}

/* ---------- ルート計測（ロボット操作） ---------- */
const times = {};
for (const [label, items] of [["0個", []], ["1個（ホイッスル）", ["whistle"]], ["2個（ホイッスル＋ハンカチ）", ["whistle", "towel"]], ["3個すべて", ["whistle", "towel", "helmet"]]]) {
  await page.goto(URL);
  await waitReady(page, 90000);
  await startQuakePart(page, 1);
  const r = await robotRun(page, { items });
  await page.waitForFunction(() => ["clear", "dead"].includes(window.__g3d.state), null, { timeout: 30000 }).catch(() => {});
  const st = await state(page);
  const rec = await g(page, () => window.__g3d.loadRec().p1);
  const held = await g(page, () => window.__g3d.attempt.picks);
  times[label] = rec && st === "clear" ? rec.time : null;
  R.ok(`第1部ルート：アイテム${label}でクリア`, st === "clear" && held === items.length && (await page.evaluate(() => window.__g3d.held.length)) <= 2, `タイム ${rec ? rec.time.toFixed(1) : "-"}秒 / 拾った ${held} / ${JSON.stringify(r)}`);
}
R.info(`ロボットのタイム：${Object.entries(times).map(([k, v]) => `${k} ${v ? v.toFixed(1) : "-"}秒`).join(" / ")}`);
R.ok("難易度：0個は約17秒前後（14〜21秒）", times["0個"] > 14 && times["0個"] < 21);
R.ok("難易度：3個すべては45秒以内だが30秒前後（26〜40秒）", times["3個すべて"] > 26 && times["3個すべて"] < 40);
R.ok("クリア画面：つまずき・拾ったアイテム・記録保存", (await page.isVisible("#clear1")) && (await page.textContent("#c1-items")).includes("3"));

/* ---------- 第2部：7つの対策（直接タップ＋ボタン）・子ども目線 ---------- */
await page.click("#btn-to-part2");
await waitState(page, "partintro");
await page.click("#pi-start");
await waitState(page, "play");
R.ok("第2部：おとな目線（170cm）", (await g(page, () => window.__g3d.player.view)) === "adult");
await page.click("#btn-eye");
await page.waitForTimeout(600);
R.ok("第2部：「子ども目線」ボタンで100cmに切り替え", (await g(page, () => window.__g3d.player.view)) === "child" && (await g(page, () => window.__g3d.player.eye)) < 1.2);
await page.click("#btn-eye");
const MP = [["hedge", [1.0, -7.2], [3.0, 0.8, -7.0]], ["wall", [-1.0, -5.6], [-2.7, 1.2, -5.6]], ["clutter", [-0.4, -2.0], [-2.0, 0.6, -2.1]], ["wire", [0.7, -11.6], [2.25, 1.75, -11.6]], ["corner", [1.3, -18.0], [2.55, 1.3, -15.6]], ["vending", [6.0, -17.7], [6.0, 1.0, -16.4]], ["eaves", [10.5, -18.5], [10.5, 3.4, -18.5]]];
let tapped = 0;
const leftCards = [];
for (const [id, at, look] of MP) {
  await page.evaluate(([x, z, l]) => { const G = window.__g3d; G.teleport(x, z); G.lookAt(...l); }, [...at, look]);
  await page.waitForTimeout(400);
  // 半分は画面の対象を直接タップ、残りはアクションボタン
  if (tapped < 4) {
    const s = await page.evaluate((m) => window.__g3d.screenOf("measure", m), id);
    await page.evaluate(([x, y]) => {
      const c = document.getElementById("c3d");
      const o = { pointerId: 7, clientX: x, clientY: y, bubbles: true, pointerType: "touch", isPrimary: true };
      c.dispatchEvent(new PointerEvent("pointerdown", o));
      c.dispatchEvent(new PointerEvent("pointerup", o));
    }, [s.x, s.y]);
    tapped++;
  } else {
    await page.waitForFunction((m) => window.__g3d.action && window.__g3d.action.id === m, id, { timeout: 8000 });
    await page.click("#act-btn");
  }
  await page.waitForFunction((m) => window.__g3d.world.measures.has(m), id, { timeout: 8000 }).catch(() => {});
  await waitState(page, "play", 15000);
  // 対策が終わったら、その場にいても案内カード（「対策済み」の押せないボタン）を出したままにしない
  await page.waitForTimeout(400);
  const st = await page.evaluate((m) => ({ act: !document.getElementById("act").hidden, cur: window.__g3d.action && window.__g3d.action.id, btn: document.getElementById("act-btn").textContent.trim() }), id);
  if ((st.act && st.cur === id) || st.btn.includes("対策済み")) leftCards.push(`${id}:${st.btn}`);
  R.ok(`第2部：対策「${id}」`, await page.evaluate((m) => window.__g3d.world.measures.has(m), id), tapped <= 4 && MP.indexOf(MP.find((m) => m[0] === id)) < 4 ? "直接タップ" : "ボタン");
}
R.ok("第2部：対策が終わった場所では案内カードを閉じる", leftCards.length === 0, leftCards.join(", "));
// 対策済みの ✓ マークは少し見せてから消える
await page.waitForTimeout(3500);
const doneMarks = await page.evaluate(() => window.__g3d.markers.filter((m) => m.kind === "measure").map((m) => `${m.id}:${m.sprite.visible ? "表示" : "非表示"}`));
R.ok("第2部：対策済みの ✓ マークは約2秒で消える", doneMarks.length === 7 && doneMarks.every((t) => t.endsWith(":非表示")), doneMarks.join(", "));
const cost = await page.textContent("#hud-prep");
R.ok("第2部：対策済み 7/7・合計3,000円（うち0円対策5件）", cost.includes("7") && cost.includes("3,000") && (await page.textContent("#prep-zero")).trim() === "5", cost.replace(/\s+/g, " "));
const vis = await g(page, () => { const R2 = window.__g3d.R; return { br: R2.branches.visible, wall: R2.wallTall.scale.y, bike: R2.bike.position.x }; });
R.ok("第2部：3Dの見た目が安全な状態に（枝の剪定・塀→フェンス・自転車の片づけ）", !vis.br && vis.wall < 0.3 && vis.bike < -2.2, JSON.stringify(vis));
const px = await g(page, () => window.__g3d.mapPixel(2.6, -7));
R.ok("第2部：ミニマップの対策マーカーが緑（済み）", px[1] > 120 && px[1] > px[0] + 30 && px[2] > 100, px.join(","));
R.ok("第2部：「じゅんび完了」ボタンが強調表示", await page.evaluate(() => document.getElementById("btn-test").classList.contains("is-ready")));

/* ---------- 第3部：全対策で短時間・比較画面 ---------- */
await page.click("#btn-test");
await waitState(page, "partintro", 90000);
R.ok("第3部：カードに「今回の対策 7 / 7」", (await page.textContent("#pi-list")).includes("7 / 7"));
await page.click("#pi-start");
await waitState(page, "play");
const prep = await g(page, () => ({ prep: [...window.__g3d.prep], act: ["branch", "wall", "vending", "wire", "eaves", "corner"].map((h) => window.__g3d.hazardActive(h)) }));
R.ok("第3部：ヘルメット・笛を事前装備、対策した危険はすべて安全", prep.prep.length === 2 && prep.act.every((a) => !a), JSON.stringify(prep));
await walkPath(page, [[0.1, -1.0], [0.1, -3.0], [0.0, -9.4], [-0.6, -11.0], [-0.6, -12.4], [0.6, -15.0], [3.5, -18.6], [12.3, -18.2], [17.2, -18.3]], { stopOn: ["dead", "exit", "clear"] });
await page.waitForSelector("#result:not([hidden])", { timeout: 30000 });
const p3 = await g(page, () => window.__g3d.loadRec().p3);
R.ok("第3部：アイテムを拾わず10〜15秒程度で避難", p3.time >= 9 && p3.time <= 16 && p3.picks === 0 && p3.trips === 0 && p3.injuries === 0, `${p3.time.toFixed(1)}秒`);
times.p3 = p3.time;
const ba = await page.evaluate(() => ["t1", "t3", "l1", "l3", "h1", "h3", "r1", "r3", "i1", "i3"].map((k) => document.getElementById("ba-" + k).textContent.trim()));
R.ok("比較画面：避難タイム・残り時間・ケガ・つまずき・アイテムのビフォー・アフター", ba.every((v) => v && !v.includes("きろくなし")), ba.join(" | "));
R.ok("比較画面：実施した対策7件と費用 合計3,000円（0円対策5件）", (await page.locator("#rs-list li.is-done").count()) === 7 && (await page.textContent("#rs-cost")).includes("3,000"));

/* ---------- 第3部（対策が一部だけ）：対策し忘れた場所は危険が残る ---------- */
await page.goto(URL);
await waitReady(page, 90000);
await startQuakePart(page, 3, ["wall", "vending"]);
const part = await g(page, () => ({ wall: window.__g3d.hazardActive("wall"), branch: window.__g3d.hazardActive("branch"), trip: window.__g3d.blockedBy(-1.0, -2.2) }));
R.ok("第3部（一部対策）：対策した塀は安全・対策し忘れた枝と自転車は残る", !part.wall && part.branch && part.trip && part.trip.trip != null, JSON.stringify(part));

/* ---------- 操作性：直接タップ・遠いとき・ドラッグで暴発しない・ゲージ中止・ふりかえる・壁ずり ---------- */
await page.goto(URL);
await waitReady(page, 90000);
await startQuakePart(page, 1);
await page.evaluate(() => { const G = window.__g3d; G.teleport(0.3, -1.0); G.lookAt(2.1, 0, -4.4); });
await page.waitForTimeout(300);
// 遠いとき（2.6m 超）は「もう少し近づこう！」
await page.evaluate(() => { const G = window.__g3d; G.teleport(0.0, 1.8); G.lookAt(2.1, 0, -4.4); });
await page.waitForTimeout(300);
let s = await page.evaluate(() => window.__g3d.screenOf("item", "towel"));
const tapAt = (x, y, holdMs = 0, move = 0) => page.evaluate(async ([x, y, holdMs, move]) => {
  const c = document.getElementById("c3d");
  const o = (dx) => ({ pointerId: 9, clientX: x + dx, clientY: y, bubbles: true, pointerType: "touch", isPrimary: true });
  c.dispatchEvent(new PointerEvent("pointerdown", o(0)));
  if (move) for (let i = 1; i <= 5; i++) { await new Promise((r) => setTimeout(r, holdMs / 5)); c.dispatchEvent(new PointerEvent("pointermove", o((move * i) / 5))); }
  else if (holdMs) await new Promise((r) => setTimeout(r, holdMs));
  c.dispatchEvent(new PointerEvent("pointerup", o(move)));
}, [x, y, holdMs, move]);
await tapAt(s.x, s.y);
await page.waitForTimeout(200);
R.ok("直接タップ：遠いと「もう少し近づこう！」（無反応にしない）", (await page.innerText("#toast3d")).includes("近づこう") && (await state(page)) === "play", `距離 ${s.dist.toFixed(1)}m`);
// 近い：タップで拾う（円ゲージ）
await page.evaluate(() => { const G = window.__g3d; G.teleport(1.3, -3.6); G.lookAt(2.1, 0, -4.4); });
await page.waitForTimeout(300);
s = await page.evaluate(() => window.__g3d.screenOf("item", "towel"));
// ドラッグ（40px・200ms）では暴発しない
const yaw0 = await g(page, () => window.__g3d.player.yaw);
await tapAt(s.x, s.y, 200, 40);
await page.waitForTimeout(250);
R.ok("ドラッグでは拾わない（見回しになる）", (await state(page)) === "play" && (await g(page, () => window.__g3d.player.yaw)) !== yaw0 && !(await g(page, () => window.__g3d.eq.towel)));
await page.evaluate(() => { const G = window.__g3d; G.lookAt(2.1, 0, -4.4); });
await page.waitForTimeout(200);
s = await page.evaluate(() => window.__g3d.screenOf("item", "towel"));
await tapAt(s.x, s.y);
await page.waitForFunction(() => !document.getElementById("gauge").hidden, null, { timeout: 5000 }).catch(() => {});
R.ok("直接タップ：近いと円ゲージで拾い始める", await page.isVisible("#gauge"));
// 移動するとゲージ中止
await page.keyboard.down("w");
await page.waitForFunction(() => window.__g3d.state !== "action", null, { timeout: 15000 }).catch(() => {}); // 描画が遅くても、動いたと判定されるまで押し続ける
await page.keyboard.up("w");
await waitState(page, "play", 15000);
R.ok("ゲージ中止：動くと「動いたので中止しました」", (await page.textContent("#toast3d")).includes("中止") && !(await g(page, () => window.__g3d.eq.towel)));
// ふりかえる
const y0 = await g(page, () => window.__g3d.player.yaw);
await page.click("#btn-turn");
await page.waitForTimeout(1200);
const y1 = await g(page, () => window.__g3d.player.yaw);
R.ok("ふりかえる：180°向きが変わる", Math.abs(Math.abs(y1 - y0) - Math.PI) < 0.05, `${(y1 - y0).toFixed(2)}`);
// 壁ずり：塀（行き止まりの壁）に斜めに当たっても横へ進む
await page.evaluate(() => { const G = window.__g3d; G.teleport(-1.5, 2.85); G.player.yaw = Math.atan2(-1, 1) ; });
const x0 = await g(page, () => window.__g3d.player.x);
await page.keyboard.down("w");
await page.waitForTimeout(800);
await page.keyboard.up("w");
const pos = await g(page, () => ({ x: window.__g3d.player.x, z: window.__g3d.player.z }));
R.ok("壁ずり：壁に斜めに当たっても沿って進む", pos.x - x0 > 0.3 && pos.z <= 2.91, JSON.stringify(pos));

/* ---------- マルチタッチ（CDP：左手でパッド、右手で見回し） ---------- */
const mt = await newPage(browser, { width: 1024, height: 768, isMobile: true, hasTouch: true });
await mt.goto(URL);
await waitReady(mt, 90000);
await startQuakePart(mt, 1);
await mt.evaluate(() => { window.__g3d.teleport(0.1, -3.2); window.__g3d.lookAt(0.1, 0.9, -9); });
const cdp = await mt.context().newCDPSession(mt);
const padBox = await mt.locator("#pad").boundingBox();
const pc = { x: padBox.x + padBox.width / 2, y: padBox.y + padBox.height / 2 };
const before = await mt.evaluate(() => ({ z: window.__g3d.player.z, yaw: window.__g3d.player.yaw }));
const tp = (id, x, y) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 });
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tp(1, pc.x, pc.y)] });
await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [tp(1, pc.x, pc.y - 40)] });
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tp(1, pc.x, pc.y - 40), tp(2, 700, 400)] });
for (let i = 1; i <= 8; i++) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [tp(1, pc.x, pc.y - 40), tp(2, 700 + i * 12, 400)] });
  await mt.waitForTimeout(80);
}
await mt.waitForTimeout(500);
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
const after = await mt.evaluate(() => ({ z: window.__g3d.player.z, yaw: window.__g3d.player.yaw }));
R.ok("マルチタッチ：パッドで進みながら、別の指で見回せる", after.z < before.z - 0.2 && Math.abs(after.yaw - before.yaw) > 0.05, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);

const errs = [...page.__errors, ...mt.__errors];
R.ok("コンソールのエラー・警告 0件", errs.length === 0, errs.slice(0, 5).join(" / "));
await browser.close();
stopServer();
const sum = R.summary();
import("node:fs").then((fs) => fs.writeFileSync(new URL("./out/tsugakuro-play.json", import.meta.url), JSON.stringify({ ...sum, times }, null, 2))).catch(() => {});
process.exitCode = sum.failed ? 1 : 0;
