/* =========================================================
 * 公開まわりのテスト：リンク共有（OGP）・アイコン・manifest・オフライン対応（sw.js）・
 * 講師用ガイド（guide.html）・404ページ
 *   node tests/e2e/pwa.mjs
 *
 *  - sw.js の一覧が最新か（tools/update-sw.mjs --check と同じ判定）
 *  - Service Worker を登録 → すべて保存 → オフラインにして全ページ（3D は起動まで）が開けるか
 *  - ガイド：教材ごとの QR・合言葉つき QR（照合ハッシュはテスト用に差し替える。本物の合言葉は使わない）・
 *    画像の保存・印刷レイアウト・画面サイズごとの崩れ
 *  - 404：深い URL でもリンクがサイトの入り口を基準にしているか
 * ========================================================= */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { launch, startServer, stopServer, reporter, BASE, ROOT, VIEWPORTS, threePath, devices } from "./helpers.mjs";
import { collect, render } from "../../tools/update-sw.mjs";

const R = reporter("pwa");
const OUT = path.join(ROOT, "tests/e2e/out");
fs.mkdirSync(OUT, { recursive: true });
const PAGES = ["index.html", "3d.html", "tsugakuro.html", "hoikushitsu.html", "hinan.html"];
const OG = { "index.html": "kiken2d", "3d.html": "ouchi", "tsugakuro.html": "tsugakuro", "hoikushitsu.html": "hoikushitsu", "hinan.html": "hinan", "guide.html": "series", "about.html": "series" };
const IGNORE = [/GPU stall/i, /GL Driver Message/i, /Automatic fallback to software WebGL/i, /fonts\.g(oogleapis|static)\.com/i];

/* ---- 1) ファイルの検査（ブラウザ不要） ---- */
{
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const info = collect();
  R.ok("sw.js：保存するファイルの一覧と VERSION が最新（node tools/update-sw.mjs）", render(sw, info) === sw, `${info.list.length}ファイル`);
  R.ok("sw.js：全ステージの HTML・JS と Three.js を保存する", [...PAGES, "guide.html", "about.html", "404.html", "3d/game3d.js?v=", "3d/tsugakuro/game.js?v=", "3d/hoikushitsu/game.js?v=", "3d/hinan/game.js?v=", "app.js?v=", "cdn.jsdelivr.net/npm/three@0.170.0"].every((k) => info.list.some((u) => u.includes(k))));
  const pngSize = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  const jpgSize = (f) => {
    const b = fs.readFileSync(f);
    for (let i = 2; i < b.length;) {
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
    return null;
  };
  for (const page of [...PAGES, "guide.html", "about.html"]) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    const meta = (p) => (html.match(new RegExp(`<meta (?:property|name)="${p}" content="([^"]*)"`)) || [])[1];
    const img = meta("og:image") || "";
    const local = img.replace("https://dpj-lab.github.io/kiken-game/", "");
    const ok = meta("og:title") && meta("og:description") && meta("og:url") && meta("twitter:card") === "summary_large_image" && img.endsWith(`assets/og/${OG[page]}.jpg`);
    const size = fs.existsSync(path.join(ROOT, local)) ? jpgSize(path.join(ROOT, local)) : null;
    R.ok(`${page}：OGP（タイトル・説明・URL・画像 1200×630）`, ok && size && size[0] === 1200 && size[1] === 630 && meta("og:image:width") === "1200", `${local} ${size}`);
    R.ok(`${page}：アイコン（SVG・PNG・apple-touch-icon）`, html.includes('href="assets/icons/icon.svg"') && html.includes('href="assets/icons/icon-32.png"') && html.includes('href="assets/icons/apple-touch-icon.png"'));
    if (page !== "guide.html" && page !== "about.html") {
      const mf = (html.match(/<link rel="manifest" href="([^"]+)"/) || [])[1];
      let m = null;
      try { m = JSON.parse(fs.readFileSync(path.join(ROOT, mf), "utf8")); } catch { /* なし */ }
      const startOk = m && new URL(m.start_url, `https://x.test/kiken-game/${mf}`).pathname === `/kiken-game/${page === "index.html" ? "" : page}`;
      const icons = m && m.icons.every((ic) => fs.existsSync(path.join(ROOT, path.dirname(mf), ic.src)));
      const sizes = m && m.icons.filter((ic) => ic.type === "image/png").every((ic) => pngSize(path.join(ROOT, path.dirname(mf), ic.src)).join("x") === ic.sizes);
      R.ok(`${page}：manifest（start_url がこのページ・アイコンのサイズが正しい・maskable あり）`, startOk && icons && sizes && m.icons.some((ic) => ic.purpose === "maskable"), mf);
    }
  }
  R.ok("apple-touch-icon は 180×180", pngSize(path.join(ROOT, "assets/icons/apple-touch-icon.png")).join("x") === "180x180");
  const noEmoji = (s) => !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(s);
  R.ok("追加したページ・データに絵文字がない", ["guide.html", "about.html", "404.html", "sw.js", ...fs.readdirSync(path.join(ROOT, "assets/pwa")).map((f) => `assets/pwa/${f}`)].every((f) => noEmoji(fs.readFileSync(path.join(ROOT, f), "utf8"))));
}

await startServer();
const browser = await launch();
const THREE = fs.readFileSync(threePath());

/** 外部（Three.js・フォント）を差し替えた context。Service Worker からの通信も context.route で差し替わる */
async function newCtx(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, ...opts });
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/build\/three\.module\.min\.js/, (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: THREE, headers: { "access-control-allow-origin": "*" } }));
  await ctx.route(/fonts\.googleapis\.com/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "", headers: { "access-control-allow-origin": "*" } }));
  await ctx.route(/fonts\.gstatic\.com/, (r) => r.abort());
  return ctx;
}
function watch(page, errs, extraIgnore = []) {
  page.on("console", (m) => {
    const t = m.text();
    if ((m.type() === "error" || m.type() === "warning") && ![...IGNORE, ...extraIgnore].some((re) => re.test(t))) errs.push(`[${page.url().split("/").pop()}] ${t}`);
  });
  page.on("pageerror", (e) => errs.push(`[pageerror] ${e.message}`));
}
const errs = [];

/* ---- 2) オフライン対応 ---- */
{
  const ctx = await newCtx();
  const page = await ctx.newPage();
  watch(page, errs, [/net::ERR_INTERNET_DISCONNECTED/]);
  // 自動テスト（webdriver）では ?sw=1 のときだけ登録する
  await page.goto(`${BASE}/index.html`);
  await page.waitForTimeout(800);
  R.ok("自動テスト・手元のサーバーでは、?sw=1 がないと登録しない", (await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))) === 0);

  await page.goto(`${BASE}/guide.html?sw=1`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => document.getElementById("offline").dataset.st === "ready", null, { timeout: 60000 }).catch(() => {});
  R.ok("ガイド：保存が終わると「この端末はオフラインでも使えます」", (await page.innerText("#offline-text")).includes("オフラインでも使えます"), await page.innerText("#offline-text"));
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const c = await caches.open(keys.find((k) => /^kiken-[0-9a-f]{12}$/.test(k)));
    return (await c.keys()).map((r) => r.url);
  });
  const want = collect().list;
  R.ok("インストール時に、一覧のすべてのファイル（Three.js を含む）を保存", want.every((u) => cached.some((c) => c.endsWith(u.replace(/^https?:\/\/[^/]+/, "")) || c === u)), `${cached.length}/${want.length}`);

  await ctx.setOffline(true);
  for (const [url, kind] of [["", "2d"], ["index.html", "2d"], ["3d.html?lq&part=1", "3d"], ["tsugakuro.html?lq&unlock=1&part=2", "3d"], ["hoikushitsu.html?lq&unlock=1", "3d"], ["hinan.html?lq", "3d"], ["guide.html", "guide"], ["about.html", "about"]]) {
    const p = await ctx.newPage();
    watch(p, errs, [/net::ERR_INTERNET_DISCONNECTED/]);
    let ok = false;
    try {
      await p.goto(`${BASE}/${url}`, { timeout: 60000 });
      if (kind === "3d") ok = await p.waitForFunction(() => window.__g3dReady === true, null, { timeout: 120000 }).then(() => true);
      else if (kind === "2d") ok = await p.waitForFunction(() => document.getElementById("title-art")?.naturalWidth > 0, null, { timeout: 20000 }).then(() => true);
      else if (kind === "about") ok = await p.waitForFunction(async () => document.querySelector(".hero-img img")?.naturalWidth > 0 && (await Promise.all([...document.querySelectorAll(".game img")].map((i) => fetch(i.src).then((r) => r.ok, () => false)))).every(Boolean), null, { timeout: 20000, polling: 500 }).then(() => true);
      else ok = await p.waitForFunction(() => [...document.querySelectorAll(".game .qr")].every((i) => i.naturalWidth > 0), null, { timeout: 20000 }).then(() => true);
    } catch (e) { ok = false; }
    R.ok(`オフライン：${url || "（トップ）"} が開ける${kind === "3d" ? "（3D の起動まで）" : ""}`, ok);
    await p.close();
  }
  {
    const p = await ctx.newPage();
    await p.goto(`${BASE}/no-such-page.html`);
    R.ok("オフライン：保存していないページは 404 ページ（教材の一覧）を出す", (await p.innerText("h1")).includes("見つかりません"));
    await p.close();
  }
  await ctx.setOffline(false);

  // 電波が弱い（つながるが返事が遅い）：4秒で保存版を出す
  await ctx.route(/localhost:\d+\/index\.html$/, async (r) => { await new Promise((res) => setTimeout(res, 12000)); r.continue().catch(() => {}); });
  {
    const p = await ctx.newPage();
    const t0 = Date.now();
    await p.goto(`${BASE}/index.html`, { timeout: 30000 });
    const ms = Date.now() - t0;
    R.ok("電波が弱いとき：ページの返事が遅くても、約4秒で保存版を表示する", ms < 9000 && (await p.title()).includes("危険をさがせ"), `${ms}ms`);
    await p.close();
  }
  await ctx.unroute(/localhost:\d+\/index\.html$/);

  // ?sw=0 で解除
  await page.goto(`${BASE}/index.html?sw=0`);
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistrations()).length === 0 && !(await caches.keys()).some((k) => k.startsWith("kiken-")), null, { timeout: 15000, polling: 300 }).catch(() => {});
  const left = await page.evaluate(async () => ({ regs: (await navigator.serviceWorker.getRegistrations()).length, caches: (await caches.keys()).filter((k) => k.startsWith("kiken-")).length }));
  R.ok("?sw=0：登録を解除し、保存内容を消す", left.regs === 0 && left.caches === 0, JSON.stringify(left));
  await ctx.close();
}

/* ---- 3) 講師用ガイド ---- */
const TEST_CODE = "test-aikotoba";
const stagesSrc = fs.readFileSync(path.join(ROOT, "3d/stages/index.js"), "utf8").replace(
  /(id: "tsugakuro",[\s\S]*?passHash: ")[0-9a-f]+(")/,
  (_, a, b) => a + crypto.createHash("sha256").update("kiken3d-tsugakuro:" + TEST_CODE).digest("hex") + b,
);
{
  const ctx = await newCtx({ acceptDownloads: true });
  await ctx.route(/\/3d\/stages\/index\.js/, (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: stagesSrc }));
  const page = await ctx.newPage();
  watch(page, errs);
  await page.goto(`${BASE}/guide.html`);
  await page.waitForFunction(() => [...document.querySelectorAll(".game .qr")].every((i) => i.naturalWidth > 0));
  const urls = await page.$$eval(".game .url", (els) => els.map((e) => e.textContent));
  R.ok("ガイド：5つの教材の URL と QR コードを表示", urls.length === 5 && urls[0] === `${BASE}/` && urls[1] === `${BASE}/3d.html`, urls.join(" "));
  const qrMatches = await page.evaluate(() => [...document.querySelectorAll(".game")].every((g) => {
    const q = window.qrcode(0, "M"); q.addData(g.querySelector(".url").textContent); q.make();
    const n = q.getModuleCount(); let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return decodeURIComponent(g.querySelector(".qr").src).includes(`d="${d}"`);
  }));
  R.ok("ガイド：QR コードの中身が表示中の URL と一致", qrMatches);
  R.ok("ガイド：手元のサーバーで開いたときは、公開 URL で開くよう注意を出す", await page.isVisible("#local-note"));

  // 合言葉つき QR
  await page.click("#btn-make");
  R.ok("合言葉 QR：空のまま → 入力をうながす", (await page.getAttribute("#code-msg", "class")).includes("ng") && (await page.isDisabled("#btn-save")));
  await page.fill("#code-input", "wrong");
  await page.click("#btn-make");
  await page.waitForFunction(() => document.getElementById("code-msg").textContent.includes("ちがいます"));
  R.ok("合言葉 QR：まちがった合言葉 → QR を作らない", (await page.$$("#qr-out img")).length === 0);
  await page.fill("#code-input", ` ${TEST_CODE.toUpperCase()} `);
  await page.press("#code-input", "Enter");
  await page.waitForSelector("#qr-out img");
  const want = `${BASE}/tsugakuro.html?code=${TEST_CODE}`;
  const made = await page.evaluate((u) => {
    const q = window.qrcode(0, "M"); q.addData(u); q.make();
    const n = q.getModuleCount(); let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return decodeURIComponent(document.querySelector("#qr-out img").src).includes(`d="${d}"`);
  }, want);
  R.ok("合言葉 QR：正しい合言葉（大文字・空白入り）→ ?code= 付きの QR を作る", made && (await page.getAttribute("#code-msg", "class")).includes("ok"), want);
  R.ok("合言葉 QR：合言葉を保存しない（localStorage・URL に残らない）", (await page.evaluate(() => localStorage.length)) === 0 && !page.url().includes(TEST_CODE));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-save")]);
  const dlPath = path.join(OUT, "guide-qr.png");
  await dl.saveAs(dlPath);
  const head = fs.readFileSync(dlPath).subarray(0, 8).toString("hex");
  R.ok("合言葉 QR：画像（PNG）として保存できる", dl.suggestedFilename() === "qr-tsugakuro.png" && head === "89504e470d0a1a0a");
  // そのQRで開くと解放される（照合ハッシュを差し替えたページで確認）
  const p2 = await ctx.newPage();
  watch(p2, errs);
  await p2.goto(want + "&lq");
  await p2.waitForFunction(() => window.__g3dReady === true, null, { timeout: 120000 });
  await p2.waitForFunction(() => window.__g3d.state !== "lock" && window.__g3d.state !== undefined, null, { timeout: 15000 }).catch(() => {});
  R.ok("合言葉 QR：その URL で開くと通学路編が解放される", (await p2.evaluate(() => localStorage.getItem("kiken3d-unlock-tsugakuro"))) === "1");
  await p2.close();
  await page.selectOption("#code-stage", "hinan");
  await page.click("#btn-make");
  await page.waitForSelector("#qr-out img");
  R.ok("合言葉 QR：公開中のステージ（完全避難）は合言葉なしの QR を作る", (await page.innerText("#code-msg")).includes("合言葉なしで公開"));

  // 印刷
  await page.emulateMedia({ media: "print" });
  const pr = await page.evaluate(() => ({ bar: getComputedStyle(document.querySelector(".bar")).display, act: getComputedStyle(document.querySelector(".hero-act")).display, form: getComputedStyle(document.querySelector(".maker .form")).display, qr: getComputedStyle(document.querySelector(".maker")).display }));
  R.ok("印刷：上部バー・ボタン・入力欄を隠し、作った QR は印刷する", pr.bar === "none" && pr.act === "none" && pr.form === "none" && pr.qr !== "none", JSON.stringify(pr));
  await page.pdf({ path: path.join(OUT, "guide.pdf"), format: "A4", printBackground: true });
  R.ok("印刷：A4 の PDF にできる", fs.statSync(path.join(OUT, "guide.pdf")).size > 20000);
  await ctx.close();
}

/* ---- 4) 404：深い URL でもリンクがずれない ---- */
{
  const ctx = await newCtx();
  const body = fs.readFileSync(path.join(ROOT, "404.html"));
  await ctx.route(/\/kiken-game\/(a\/b\/c|zzz)/, (r) => r.fulfill({ status: 404, contentType: "text/html", body }));
  await ctx.route(/\/kiken-game\/assets\//, (r) => r.fulfill({ status: 200, body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname.replace("/kiken-game/", ""))) }));
  const page = await ctx.newPage();
  await page.goto(`${BASE}/kiken-game/a/b/c`);
  const hrefs = await page.$$eval(".games a", (as) => as.map((a) => a.href));
  const icon = await page.$eval(".brand img", (i) => i.naturalWidth);
  R.ok("404：深い URL（/kiken-game/a/b/c）でも、リンクと画像はサイトの入り口が基準", hrefs.length === 6 && hrefs.every((h) => /\/kiken-game\/[a-z0-9]+\.html$/.test(h)) && icon > 0, hrefs[1]);
  await ctx.close();
}

/* ---- 4b) 導入のご案内：お問い合わせ（Google フォーム） ---- */
{
  const ctx = await newCtx();
  const page = await ctx.newPage();
  watch(page, errs);
  const shown = () => page.evaluate(() => ({
    contact: [...document.querySelectorAll("[data-contact]")].filter((a) => a.offsetParent).map((a) => a.href),
    tab: [...document.querySelectorAll("[data-contact]")].every((a) => a.target === "_blank" && a.rel.includes("noopener")),
    ctaBtns: [...document.querySelectorAll(".cta .btn")].filter((a) => a.offsetParent).map((a) => a.textContent.trim()),
  }));
  await page.goto(`${BASE}/about.html`);
  const off = await shown();
  R.ok("導入のご案内：フォームの URL が空のあいだは、お問い合わせを出さない", off.contact.length === 0 && off.ctaBtns.join() === "おうち編を体験する,講師用ガイド", JSON.stringify(off));
  const src = fs.readFileSync(path.join(ROOT, "about.html"), "utf8");
  R.ok("導入のご案内：フォームの URL を書く場所は1か所", (src.match(/var CONTACT_FORM = "/g) || []).length === 1);
  const FORM = "https://forms.gle/testtesttest";
  await ctx.route(/\/about\.html(\?.*)?$/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: src.replace(/var CONTACT_FORM = "[^"]*"/, `var CONTACT_FORM = "${FORM}"`) }));
  await page.goto(`${BASE}/about.html`);
  const on = await shown();
  R.ok("導入のご案内：URL を入れると、目次・導入の流れ・最後のボタン・フッターにフォームが出る（新しいタブ）", on.contact.length === 4 && on.contact.every((h) => h === FORM) && on.tab && on.ctaBtns.join() === "導入を相談する,おうち編を体験する", JSON.stringify(on));
  await ctx.route(/\/about\.html(\?.*)?$/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: src.replace(/var CONTACT_FORM = "[^"]*"/, 'var CONTACT_FORM = "https://example.com/form"') }));
  await page.goto(`${BASE}/about.html`);
  R.ok("導入のご案内：Google フォーム以外の URL は使わない", (await shown()).contact.length === 0);
  await ctx.close();
}

/* ---- 5) 画面サイズごとの崩れ（ガイド・404） ---- */
const SIZES = { ...VIEWPORTS, iphone: devices["iPhone 13"], iphoneL: devices["iPhone 13 landscape"] };
for (const [name, vp] of Object.entries(SIZES)) {
  const ctx = await newCtx(vp.userAgent ? { ...vp } : { viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch });
  const page = await ctx.newPage();
  watch(page, errs);
  for (const file of ["guide.html", "about.html", "404.html"]) {
    await page.goto(`${BASE}/${file}`);
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const svgs = [...document.querySelectorAll("svg")].map((s) => ({ r: s.getBoundingClientRect(), attr: s.hasAttribute("width") && s.hasAttribute("height") }));
      const btns = [...document.querySelectorAll(".btn, .games a:not(.game)")].filter((b) => b.offsetParent).map((b) => ({ h: b.getBoundingClientRect().height, rad: parseFloat(getComputedStyle(b).borderTopLeftRadius), over: b.scrollWidth > b.clientWidth + 1 }));
      const lists = [...document.querySelectorAll("ul, ol")].map((l) => getComputedStyle(l).listStyleType);
      const wide = [...document.querySelectorAll("main *, .card *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > vw + 1 || r.left < -1) && !e.closest(".scroll-x") && !e.closest(".nav"); }).map((e) => e.className || e.tagName);
      return {
        hscroll: document.documentElement.scrollWidth - vw,
        svgMax: Math.max(0, ...svgs.map((s) => Math.max(s.r.width, s.r.height))), svgAttr: svgs.every((s) => s.attr),
        btnBad: btns.filter((b) => b.h < 40 || b.h > 64 || b.rad > 24 || b.over).length, btnN: btns.length,
        listOk: lists.every((t) => t === "none"),
        font: getComputedStyle(document.body).fontFamily.includes("Noto Sans JP"),
        wide: wide.slice(0, 3),
      };
    });
    R.ok(`${name} ${file}：横スクロールなし・はみ出しなし`, m.hscroll <= 0 && m.wide.length === 0, `${m.hscroll} ${m.wide}`);
    R.ok(`${name} ${file}：SVG 48px 以下・サイズ属性あり／ボタン 40〜64px・角丸24px以下（${m.btnN}個）／リスト記号なし／Noto Sans JP`, m.svgMax <= 48 && m.svgAttr && m.btnBad === 0 && m.listOk && m.font, JSON.stringify(m));
    if (name === "pc1440" || name === "iphone") await page.screenshot({ path: path.join(OUT, `pwa-${file.replace(".html", "")}-${name}.png`), fullPage: file !== "404.html" });
  }
  await ctx.close();
}

R.ok("コンソールのエラー・警告 0件", errs.length === 0, errs.slice(0, 4).join(" / "));
await browser.close();
stopServer();
const sum = R.summary();
fs.writeFileSync(path.join(OUT, "pwa.json"), JSON.stringify(sum, null, 2));
process.exitCode = sum.failed ? 1 : 0;
