/* =========================================================
 * おうち編（3d.html）の回帰テスト：共通モジュールへの追加・?v= 更新・導線追加で壊れていないこと
 *   node tests/e2e/ouchi-regression.mjs
 * ========================================================= */
import { launch, newPage, startServer, stopServer, waitReady, waitState, walkTo, reporter, BASE } from "./helpers.mjs";

const R = reporter("ouchi-regression");
const URL = `${BASE}/3d.html?lq&speed=2`;
await startServer();
const browser = await launch();
const page = await newPage(browser, { width: 1280, height: 720 });

const t0 = Date.now();
await page.goto(URL);
await waitReady(page, 90000);
R.ok("起動・タイトル表示", (await page.evaluate(() => window.__g3d.state)) === "title", `${Date.now() - t0}ms`);
const v = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean).join(" "));
R.ok("JS は ?v=20261207 で読み込み", v.includes("game3d.js?v=20261207"), v);
const mods = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => /\/3d\/[a-z0-9]+\.js/.test(n)));
const dup = mods.map((n) => n.replace(/\?.*$/, "")).filter((n, i, a) => a.indexOf(n) !== i);
R.ok("モジュールの二重読み込みなし・すべて同じ ?v=", dup.length === 0 && mods.every((n) => n.includes("?v=20261207")), mods.map((n) => n.split("/").pop()).join(", "));

// れんしゅう
await page.click("#btn-part0");
await waitState(page, "partintro");
await page.click("#pi-start");
await waitState(page, "play");
await page.evaluate(() => window.__g3d.teleport(0, -5.9));
await page.waitForFunction(() => window.__g3d.action && window.__g3d.action.type === "door", null, { timeout: 10000 });
await page.evaluate(() => window.__g3d.doAction());
await page.waitForSelector("#clear0:not([hidden])", { timeout: 30000 });
R.ok("れんしゅう：ドアを開けてクリア", true);

// 第1部：本棚でゲームオーバー → リトライ → ドア前を片づけて脱出
await page.click("#btn-0to1");
await waitState(page, "partintro", 90000);
await page.click("#pi-start");
await waitState(page, "play");
await page.evaluate(() => window.__g3d.teleport(-0.7, 2.6));
await walkTo(page, -1.5, 2.6, { stopOn: ["dead"] });
await page.waitForSelector("#gameover:not([hidden])", { timeout: 30000 });
R.ok("第1部：本棚に近づくとゲームオーバー", (await page.evaluate(() => document.getElementById("gameover").dataset.hazard)) === "shelf");
await page.click("#btn-retry");
await waitState(page, "play", 60000);
R.ok("第1部：1タップでリトライ", true);
// スリッパを直接タップで拾う
await page.evaluate(() => { const G = window.__g3d; G.teleport(1.2, 4.6); });
await page.waitForTimeout(200);
await page.evaluate(() => { const G = window.__g3d; const s = G.R.slippers.getWorldPosition(new G.camera.position.constructor()); G.lookAt(s.x, s.y, s.z); });
await page.waitForTimeout(300);
const s = await page.evaluate(() => window.__g3d.screenOf("item", "slippers"));
if (s && s.dist <= 2.6) {
  await page.evaluate(([x, y]) => { const c = document.getElementById("c3d"); const o = { pointerId: 3, clientX: x, clientY: y, bubbles: true, pointerType: "touch" }; c.dispatchEvent(new PointerEvent("pointerdown", o)); c.dispatchEvent(new PointerEvent("pointerup", o)); }, [s.x, s.y]);
  await page.waitForFunction(() => window.__g3d.eq.slippers, null, { timeout: 15000 }).catch(() => {});
  R.ok("第1部：スリッパを直接タップで拾える", await page.evaluate(() => window.__g3d.eq.slippers));
} else R.info(`スリッパのタップ確認は省略（距離 ${s && s.dist}）`);
await page.evaluate(() => window.__g3d.teleport(0, -5.9));
await page.waitForFunction(() => window.__g3d.action && window.__g3d.action.type === "clear", null, { timeout: 10000 });
await page.evaluate(() => window.__g3d.doAction());
await page.waitForFunction(() => window.__g3d.action && window.__g3d.action.type === "door", null, { timeout: 20000 });
await page.evaluate(() => window.__g3d.doAction());
await page.waitForSelector("#clear1:not([hidden])", { timeout: 30000 });
R.ok("第1部：傘立てをどかしてドアから脱出・記録保存", !!(await page.evaluate(() => window.__g3d.loadRec().p1)));

// 第2部：5つの対策
await page.click("#btn-to-part2");
await waitState(page, "partintro");
await page.click("#pi-start");
await waitState(page, "play");
for (const [id, x, z] of [["shelf", -1.6, 2.6], ["window", 1.8, 1.5], ["hall", 0, -2.4], ["high", 0, -5.35], ["door", 0, -6.1]]) {
  await page.evaluate(([x, z]) => window.__g3d.teleport(x, z), [x, z]);
  await page.waitForFunction((m) => window.__g3d.action && window.__g3d.action.id === m, id, { timeout: 10000 });
  await page.evaluate(() => window.__g3d.doAction());
  await page.waitForFunction((m) => window.__g3d.world.measures.has(m) && window.__g3d.state === "play", id, { timeout: 20000 });
}
R.ok("第2部：5つの対策・合計4,000円（0円対策2件）", (await page.textContent("#prep-count")).trim() === "5" && (await page.textContent("#prep-cost")).includes("4,000"));

// 第3部：結果画面
await page.click("#btn-test");
await waitState(page, "partintro", 90000);
await page.click("#pi-start");
await waitState(page, "play");
await page.evaluate(() => window.__g3d.teleport(0, -5.9));
await page.waitForFunction(() => window.__g3d.action && window.__g3d.action.type === "door", null, { timeout: 10000 });
await page.evaluate(() => window.__g3d.doAction());
await page.waitForSelector("#result:not([hidden])", { timeout: 30000 });
R.ok("第3部：ビフォー・アフターの結果画面", (await page.locator("#rs-list li.is-done").count()) === 5);

// ?part=2 で直接開始
await page.goto(`${URL}&part=2`);
await waitReady(page, 90000);
await waitState(page, "partintro", 90000);
R.ok("?part=2 で第2部から直接開始", (await page.evaluate(() => window.__g3d.world.part)) === 2);

R.ok("コンソールのエラー・警告 0件", page.__errors.length === 0, page.__errors.slice(0, 3).join(" / "));
await browser.close();
stopServer();
const sum = R.summary();
process.exitCode = sum.failed ? 1 : 0;
