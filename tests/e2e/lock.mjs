/* =========================================================
 * 合言葉（簡易パスコード）ゲートのテスト（通学路編・保育室編・完全避難チャレンジ編）
 *   TSUGAKURO_CODE=<合言葉> HOIKUSHITSU_CODE=<合言葉> HINAN_CODE=<合言葉> node tests/e2e/lock.mjs
 *   ※ 合言葉そのものはリポジトリに書かない。環境変数で渡したときだけ「正しい合言葉」の確認を行う
 * ========================================================= */
import { launch, newPage, startServer, stopServer, waitReady, waitState, reporter, BASE } from "./helpers.mjs";

const R = reporter("lock");
const STAGES = [
  { id: "tsugakuro", label: "通学路編", file: "tsugakuro.html", code: process.env.TSUGAKURO_CODE || "", env: "TSUGAKURO_CODE" },
  { id: "hoikushitsu", label: "保育室編", file: "hoikushitsu.html", code: process.env.HOIKUSHITSU_CODE || "", env: "HOIKUSHITSU_CODE" },
];
await startServer();
const browser = await launch();
const vp = { width: 1280, height: 720 };
const errs = [];
const saved = (page, id) => page.evaluate((k) => localStorage.getItem(`kiken3d-unlock-${k}`), id);

for (const ST of STAGES) {
  const T = (s) => `${ST.label} ${s}`;
  const URL = (q = "") => `${BASE}/${ST.file}?lq&speed=2${q}`;
  const CODE = ST.code;

  // 1) 初回：ロック画面
  let page = await newPage(browser, vp);
  await page.goto(URL("&part=1"));
  await waitReady(page, 90000);
  await waitState(page, "lock");
  R.ok(T("初回：合言葉の入力欄（講義導入校・体験者向けステージ）を表示"), (await page.isVisible("#lock-panel")) && (await page.innerText(".lock-title")).includes("講義導入校"));
  R.ok(T("初回：開始ボタンは押せない（隠れている）"), !(await page.isVisible("#btn-part1")));
  R.ok(T("初回：?part=1 を付けてもロックが優先（第1部は始まらない）"), (await page.evaluate(() => window.__g3d.state)) === "lock" && (await page.isHidden("#partintro")));

  // 2) まちがった合言葉
  await page.fill("#lock-code", "wrong-code");
  await page.click("#lock-go");
  await page.waitForSelector("#lock-msg:not([hidden])", { timeout: 5000 });
  R.ok(T("まちがった合言葉：エラー表示・ロックのまま"), (await page.isVisible("#lock-msg")) && !(await page.isVisible("#btn-part1")));
  R.ok(T("まちがった合言葉：解放状態を保存しない"), (await saved(page, ST.id)) === null);

  // 3) 正しい合言葉（環境変数で渡したときだけ）
  if (CODE) {
    // 全角・前後の空白も許容
    const zen = ` ${CODE.replace(/[a-z0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0))} `;
    await page.fill("#lock-code", zen);
    await page.press("#lock-code", "Enter");
    await page.waitForSelector("#btn-part1", { state: "visible", timeout: 5000 });
    R.ok(T("正しい合言葉（全角・空白入りでも可）：解放されて開始ボタンが出る"), await page.isVisible("#btn-part1"));
    R.ok(T("正しい合言葉：localStorage に解放状態を保存"), (await saved(page, ST.id)) === "1");
    await page.goto(URL());
    await waitReady(page, 90000);
    await waitState(page, "title");
    R.ok(T("再訪問：保存された解放状態でそのまま遊べる"), (await page.isVisible("#btn-part1")) && !(await page.isVisible("#lock-panel")));
    await page.click("#btn-part1");
    await waitState(page, "partintro", 90000);
    R.ok(T("解放後：第1部を開始できる"), true);
    // ステージごとに別の解放状態（片方を解いても、もう片方はロックのまま）
    const other = STAGES.find((x) => x.id !== ST.id);
    R.ok(T(`解放状態はステージごと（${other.label}は解放されない）`), (await saved(page, other.id)) === null);
  } else {
    R.info(`${ST.env} が未指定のため「正しい合言葉」の確認は省略`);
  }
  errs.push(...page.__errors);
  await page.context().close();

  // 4) ?unlock=1：その回だけスキップ（保存しない）
  page = await newPage(browser, vp);
  await page.goto(URL("&unlock=1"));
  await waitReady(page, 90000);
  await waitState(page, "title");
  R.ok(T("?unlock=1：合言葉の入力をスキップして開始できる"), (await page.isVisible("#btn-part1")) && !(await page.isVisible("#lock-panel")));
  R.ok(T("?unlock=1：解放状態は保存しない（テスト・実機確認用）"), (await saved(page, ST.id)) === null);
  await page.goto(URL("&unlock=1&part=2"));
  await waitReady(page, 90000);
  await waitState(page, "partintro", 90000);
  R.ok(T("?unlock=1&part=2：第2部から直接はじめられる"), (await page.evaluate(() => window.__g3d.world.part)) === 2);
  await page.goto(URL());
  await waitReady(page, 90000);
  await waitState(page, "lock");
  R.ok(T("?unlock=1 なしで開き直すと、ふたたびロック"), await page.isVisible("#lock-panel"));
  errs.push(...page.__errors);
  await page.context().close();

  // 5) ?code=合言葉（講義のQRコード用）
  if (CODE) {
    page = await newPage(browser, vp);
    await page.goto(URL(`&code=${encodeURIComponent(CODE)}`));
    await waitReady(page, 90000);
    await waitState(page, "title");
    R.ok(T("?code=合言葉：URLだけで解放・保存（QRコード用）"), (await page.isVisible("#btn-part1")) && (await saved(page, ST.id)) === "1");
    errs.push(...page.__errors);
    await page.context().close();
  }
}

// 7) 完全避難チャレンジ編：既定は公開（3d/hinan/config.js の PASSCODE_ENABLED = false）
{
  const T = (x) => `完全避難チャレンジ編 ${x}`;
  const HURL = (q = "") => `${BASE}/hinan.html?lq&speed=2${q}`;
  let page = await newPage(browser, vp);
  await page.goto(HURL());
  await waitReady(page, 90000);
  await waitState(page, "title");
  R.ok(T("既定（PASSCODE_ENABLED = false）：合言葉なしで挑戦スタートできる"), (await page.isVisible("#btn-start")) && !(await page.isVisible("#lock-panel")) && (await page.evaluate(() => window.__g3d.passcodeEnabled)) === false);
  errs.push(...page.__errors);
  await page.context().close();

  // PASSCODE_ENABLED を true にしただけで、合言葉のロックが有効になる（config.js の中身を差し替えて確認）
  const lockedPage = async () => {
    const p = await newPage(browser, vp);
    await p.route(/\/3d\/hinan\/config\.js/, (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "export const PASSCODE_ENABLED = true;\n" }));
    return p;
  };
  page = await lockedPage();
  await page.goto(HURL());
  await waitReady(page, 90000);
  await waitState(page, "lock");
  R.ok(T("PASSCODE_ENABLED = true：ロック画面（挑戦スタートは隠れる）"), (await page.isVisible("#lock-panel")) && !(await page.isVisible("#btn-start")));
  await page.fill("#lock-code", "wrong-code");
  await page.click("#lock-go");
  await page.waitForSelector("#lock-msg:not([hidden])", { timeout: 5000 });
  R.ok(T("まちがった合言葉：エラー・保存しない"), !(await page.isVisible("#btn-start")) && (await saved(page, "hinan")) === null);
  const CODE = process.env.HINAN_CODE || "";
  if (CODE) {
    await page.fill("#lock-code", CODE);
    await page.press("#lock-code", "Enter");
    await page.waitForSelector("#btn-start", { state: "visible", timeout: 5000 });
    R.ok(T("正しい合言葉：解放して保存"), (await saved(page, "hinan")) === "1");
  } else {
    R.info("HINAN_CODE が未指定のため「正しい合言葉」の確認は省略");
  }
  errs.push(...page.__errors);
  await page.context().close();
  page = await lockedPage();
  await page.goto(HURL("&unlock=1"));
  await waitReady(page, 90000);
  await waitState(page, "title");
  R.ok(T("PASSCODE_ENABLED = true でも ?unlock=1 でスキップ（保存しない）"), (await page.isVisible("#btn-start")) && (await saved(page, "hinan")) === null);
  errs.push(...page.__errors);
  await page.context().close();
}

// 6) 照合の実装：crypto.subtle と予備の SHA-256 実装が同じ結果
const page = await newPage(browser, vp);
await page.goto(`${BASE}/hoikushitsu.html?lq&speed=2&unlock=1`);
await waitReady(page, 90000);
const same = await page.evaluate(async () => {
  const m = await import("./3d/core/lock.js?v=20261206");
  const a = await m.sha256Hex("kiken3d-hoikushitsu:test");
  const sub = window.crypto.subtle;
  Object.defineProperty(window.crypto, "subtle", { value: undefined, configurable: true });
  const b = await m.sha256Hex("kiken3d-hoikushitsu:test");
  Object.defineProperty(window.crypto, "subtle", { value: sub, configurable: true });
  const c = await m.sha256Hex("");
  return { a, b, c };
});
R.ok("SHA-256：crypto.subtle が使えない環境（http）でも同じ照合結果", same.a === same.b && same.c === "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", JSON.stringify(same).slice(0, 90));
errs.push(...page.__errors);
await page.context().close();

R.ok("コンソールのエラー・警告 0件", errs.length === 0, errs.slice(0, 3).join(" / "));
await browser.close();
stopServer();
const sum = R.summary();
process.exitCode = sum.failed ? 1 : 0;
