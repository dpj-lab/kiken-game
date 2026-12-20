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
R.ok("JS は ?v=20261222 で読み込み", v.includes("game3d.js?v=20261222"), v);
const mods = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => /\/3d\/([a-z0-9]+\/)?[a-z0-9]+\.js/.test(n)));
const dup = mods.map((n) => n.replace(/\?.*$/, "")).filter((n, i, a) => a.indexOf(n) !== i);
R.ok("モジュールの二重読み込みなし・すべて同じ ?v=", dup.length === 0 && mods.every((n) => n.includes("?v=20261222")), mods.map((n) => n.split("/").pop()).join(", "));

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
// 床の危険は「真上を通ろうとしたときだけ」アウト（横を通った・足が少しかかっただけならセーフ）
await page.evaluate(() => window.__g3d.teleport(-0.32, 2.7));
let side = await walkTo(page, -0.32, 0.5, { stopOn: ["dead"] });
R.ok("第1部：散らばったガラスのきわ（ふちから15cm未満）を通ってもセーフ", !!side.reached && (await page.evaluate(() => window.__g3d.state)) === "play", JSON.stringify(side));
await page.evaluate(() => window.__g3d.teleport(-0.5, -5.6));
side = await walkTo(page, -0.5, -6.35, { stopOn: ["dead"] });
await page.waitForTimeout(300);
const gk = await page.evaluate(() => ({ st: window.__g3d.state, act: window.__g3d.action && window.__g3d.action.type }));
R.ok("第1部：玄関の荷物のない側はセーフ（ドアを開けるには「どかす」が必要）", !!side.reached && gk.st === "play" && gk.act === "clear", JSON.stringify({ ...side, ...gk }));
await walkTo(page, 0.3, -6.3, { stopOn: ["dead"] });
await page.waitForSelector("#gameover:not([hidden])", { timeout: 30000 });
R.ok("第1部：倒れた傘立ての上を通ろうとするとゲームオーバー", (await page.evaluate(() => document.getElementById("gameover").dataset.hazard)) === "door");
await page.click("#btn-retry");
await waitState(page, "play", 60000);
// まっくらな廊下の荷物：かすめる・角に当たるだけならセーフ（角をまわりこむ）、真正面からぶつかるとアウト
await page.evaluate(() => window.__g3d.teleport(0.05, -2.5));
side = await walkTo(page, -0.1, -3.6, { stopOn: ["dead"] });
R.ok("第1部：暗い廊下で荷物の角をかすめてもセーフ（まわりこんで進める）", !!side.reached && (await page.evaluate(() => window.__g3d.state)) === "play", JSON.stringify(side));
await page.evaluate(() => window.__g3d.teleport(0.38, -2.4));
await walkTo(page, 0.38, -3.0, { stopOn: ["dead"] });
await page.waitForSelector("#gameover:not([hidden])", { timeout: 30000 });
R.ok("第1部：暗い廊下で荷物に真正面からぶつかるとゲームオーバー", (await page.evaluate(() => document.getElementById("gameover").dataset.hazard)) === "hall");
await page.click("#btn-retry");
await waitState(page, "play", 60000);
await page.evaluate(() => window.__g3d.teleport(1.0, 3.0));
await walkTo(page, 1.0, 1.4, { stopOn: ["dead"] });
await page.waitForSelector("#gameover:not([hidden])", { timeout: 30000 });
R.ok("第1部：スリッパなしでガラス片の上を通るとゲームオーバー", (await page.evaluate(() => document.getElementById("gameover").dataset.hazard)) === "glass");
await page.click("#btn-retry");
await waitState(page, "play", 60000);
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
const leftCards = [];
for (const [id, x, z] of [["shelf", -1.6, 2.6], ["window", 1.8, 1.5], ["hall", 0, -2.4], ["high", 0, -5.35], ["door", 0, -6.1]]) {
  await page.evaluate(([x, z]) => window.__g3d.teleport(x, z), [x, z]);
  await page.waitForFunction((m) => window.__g3d.action && window.__g3d.action.id === m, id, { timeout: 10000 });
  await page.evaluate(() => window.__g3d.doAction());
  await page.waitForFunction((m) => window.__g3d.world.measures.has(m) && window.__g3d.state === "play", id, { timeout: 20000 });
  // 対策が終わったら、その場にいても案内カード（「対策済み」の押せないボタン）を出したままにしない
  await page.waitForTimeout(400);
  const st = await page.evaluate((m) => ({ act: !document.getElementById("act").hidden, cur: window.__g3d.action && window.__g3d.action.id, btn: document.getElementById("act-btn").textContent.trim() }), id);
  if ((st.act && st.cur === id) || st.btn.includes("対策済み")) leftCards.push(`${id}:${st.btn}`);
}
R.ok("第2部：対策が終わった場所では案内カードを閉じる", leftCards.length === 0, leftCards.join(", "));
// 対策済みの ✓ マークは少し見せてから消える（片づけた場所に浮いたまま残らない）
await page.waitForTimeout(3500);
const doneMarks = await page.evaluate(() => window.__g3d.markers.filter((m) => m.kind === "measure").map((m) => `${m.id}:${m.sprite.visible ? "表示" : "非表示"}`));
R.ok("第2部：対策済みの ✓ マークは約2秒で消える", doneMarks.length === 5 && doneMarks.every((t) => t.endsWith(":非表示")), doneMarks.join(", "));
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

// 高画質（画面効果・部屋の照り返し・光の筋）。ソフトウェア描画では自動で軽い描画になるので ?fx=3 で固定して確かめる
{
  const hq = await newPage(browser, { width: 1280, height: 720 });
  await hq.goto(`${BASE}/3d.html?speed=2&fx=3&part=2`);
  await waitReady(hq, 120000);
  await waitState(hq, "partintro", 120000);
  await hq.waitForFunction(() => window.__g3d.giSH.living && window.__g3d.giSH.hall && window.__g3d.giSH.genkan, null, { timeout: 120000 });
  const info = await hq.evaluate(() => {
    const G = window.__g3d;
    const sh = ["living", "hall", "genkan"].flatMap((k) => G.giSH[k].coefficients.flatMap((c) => [c.x, c.y, c.z]));
    return { fx: G.fx, post: !!G.post.available, finite: sh.every(Number.isFinite), env: ["living", "hall", "genkan"].every((k) => !!G.PROBE_AT[k].env), aa: G.renderer.getContextAttributes().antialias };
  });
  R.ok("高画質：画面効果あり（fx=3）・キャンバスの二重のアンチエイリアスなし", info.fx === 3 && info.post && info.aa === false, JSON.stringify(info));
  R.ok("高画質：部屋の照り返しを3か所で撮影（数値が有限）", info.finite && info.env);
  await hq.evaluate(() => window.__g3d.startPlay());
  await waitState(hq, "play");
  // 描いた直後の画面の明るさ（真っ黒・真っ白になっていない）
  const lum = await hq.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
    const src = document.getElementById("c3d");
    const c = document.createElement("canvas");
    c.width = 160; c.height = 90;
    const x = c.getContext("2d");
    x.drawImage(src, 0, 0, 160, 90);
    const d = x.getImageData(0, 0, 160, 90).data;
    let s = 0, s2 = 0;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; s2 += l * l; }
    const n = d.length / 4;
    res({ mean: +(s / n).toFixed(1), sd: +Math.sqrt(s2 / n - (s / n) ** 2).toFixed(1) });
  })));
  R.ok("高画質：画面が正しく描けている（平均の明るさ 40〜230・濃淡あり）", lum.mean > 40 && lum.mean < 230 && lum.sd > 8, JSON.stringify(lum));
  R.ok("高画質：コンソールのエラー・警告 0件", hq.__errors.length === 0, hq.__errors.slice(0, 3).join(" / "));
  await hq.context().close();
}
// GPU を使わないソフトウェア描画では、自動で軽い描画（画面効果・撮影なし）になる
{
  const sw = await newPage(browser, { width: 1280, height: 720 });
  await sw.goto(`${BASE}/3d.html?speed=2`);
  await waitReady(sw, 120000);
  const info = await sw.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    return { software: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name), post: !!window.__g3d.post.available, aa: window.__g3d.renderer.getContextAttributes().antialias };
  });
  R.ok("ソフトウェア描画なら軽い描画・GPU ありなら画面効果", info.software ? !info.post && info.aa : info.post, JSON.stringify(info));
  R.ok("既定の画質：コンソールのエラー・警告 0件", sw.__errors.length === 0, sw.__errors.slice(0, 3).join(" / "));
  await sw.context().close();
}
await browser.close();
stopServer();
const sum = R.summary();
process.exitCode = sum.failed ? 1 : 0;
