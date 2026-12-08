/* =========================================================
 * 保育所72時間シミュレーション（試作版・bcp72.html）の検証
 *  - 投影用の画面サイズ（PC 1920×1080・1440×900・1280×720、iPad 横 1024×768・1180×820）で：
 *    はじめに・7つの場面・解説が、スクロールなしの1画面に収まる／はみ出しなし
 *    ボタンの高さ 40〜64px（判断のボタンは 44px 以上）・角丸24px以下・SVG 48px 以下（width/height 属性つき）
 *  - iPad 縦・iPhone 縦：横方向にはみ出さない（縦はスクロールを許す）
 *  - 計算：192通りすべての判断で数字が有限・0以上、尽きた時刻が範囲内
 *    よい判断（すべて A）では72時間もつ、悪い判断ではいくつか尽きる、全員受け入れ（場面7 B）は保育士が足りない
 *  - 操作：選ぶ・次へ・戻る・選び直すと後の判断が消える・キーボード（1〜3・→・←・E・Esc）・結果・やり直し
 *  - ふりがな：初期値 OFF（rt の高さ 0）／ON で表示・保存、ボタン内にルビなし
 *  - 絵文字なし・コンソールのエラー・警告 0件
 *   node tests/e2e/bcp72.mjs
 * ========================================================= */
import fs from "node:fs";
import { launch, newPage, startServer, stopServer, reporter, BASE, VIEWPORTS, devices, ROOT } from "./helpers.mjs";

const R = reporter("bcp72");
const SHOTS = new URL("./out/", import.meta.url);
fs.mkdirSync(SHOTS, { recursive: true });

const FIT = [
  ["PC 1920×1080", { width: 1920, height: 1080 }],
  ["PC 1440×900", VIEWPORTS.pc1440],
  ["PC 1280×720", VIEWPORTS.pc1280],
  ["iPad横 1024×768", VIEWPORTS.ipadL],
  ["iPad横 1180×820", VIEWPORTS.ipadL2],
  ["PC 1280×720・ふりがなON", VIEWPORTS.pc1280, true],
  ["iPad横 1024×768・ふりがなON", VIEWPORTS.ipadL, true],
];
const NARROW = [
  ["iPad縦 768×1024", VIEWPORTS.ipadP],
  ["iPhone13縦", null, devices["iPhone 13"]],
];

/** 画面内の検査（ページ内で実行） */
const CHECK = (rootSel) => {
  const root = document.querySelector(rootSel);
  const vis = (el) => {
    if (el.closest("[hidden]")) return false;
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const W = innerWidth, H = innerHeight;
  const out = [...root.querySelectorAll("*")].filter(vis).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1;
  }).map((el) => el.id || el.className || el.tagName);
  const svgs = [...root.querySelectorAll("svg")].filter(vis).map((s) => {
    const r = s.getBoundingClientRect();
    return { w: r.width, h: r.height, attr: s.hasAttribute("width") && s.hasAttribute("height") };
  });
  const btns = [...root.querySelectorAll("button.btn, button.opt")].filter(vis).map((b) => {
    const r = b.getBoundingClientRect(), s = getComputedStyle(b);
    return { id: b.id || b.className, h: r.height, rad: parseFloat(s.borderTopLeftRadius), opt: b.classList.contains("opt"), clip: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1 };
  });
  // 文字が箱からはみ出していないか（見取り図の部屋・数字の行・判断のボタン）
  const clipped = [...root.querySelectorAll(".room, .row, .opt, .event, .question")].filter(vis).filter((el) => el.scrollHeight > el.clientHeight + 2).map((el) => el.className);
  return {
    scrollY: document.documentElement.scrollHeight - H,
    scrollX: document.documentElement.scrollWidth - W,
    out, svgs, btns, clipped,
  };
};

const NUM_OK = (o) => Number.isFinite(o) && o >= 0;

async function layoutChecks(page, name, label) {
  const c = await page.evaluate(CHECK, label === "結果" ? "#result-screen" : label === "はじめに" ? "#intro" : "body");
  if (label !== "結果") {
    R.ok(`${name} ${label}：縦スクロールなし`, c.scrollY <= 0, `${c.scrollY}px`);
    R.ok(`${name} ${label}：画面外にはみ出さない`, c.out.length === 0, c.out.slice(0, 4).join(" / "));
    R.ok(`${name} ${label}：文字が枠からはみ出さない`, c.clipped.length === 0, c.clipped.slice(0, 4).join(" / "));
  }
  R.ok(`${name} ${label}：横スクロールなし`, c.scrollX <= 0, `${c.scrollX}px`);
  const badSvg = c.svgs.filter((s) => s.w > 48 || s.h > 48 || !s.attr);
  R.ok(`${name} ${label}：SVG は 48px 以下で width/height 属性つき`, badSvg.length === 0, JSON.stringify(badSvg.slice(0, 2)));
  const badBtn = c.btns.filter((b) => b.h < (b.opt ? 44 : 40) || b.h > (b.opt ? 96 : 64) || b.rad > 24 || b.clip);
  R.ok(`${name} ${label}：ボタンの高さ・角丸・はみ出し`, badBtn.length === 0, JSON.stringify(badBtn.slice(0, 2)));
}

await startServer();
const browser = await launch();

/* ---------- 1. 画面サイズごとの収まり ---------- */
for (const [name, vp, furi] of FIT) {
  const page = await newPage(browser, vp);
  if (furi) await page.addInitScript(() => localStorage.setItem("kiken3d-furi", "1"));
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  await layoutChecks(page, name, "はじめに");
  await page.click("#btn-start");
  for (let i = 0; i < 7; i++) {
    const n = await page.evaluate(() => window.__bcp.SCENES[window.__bcp.state.idx].options.length);
    // 一番長い選択肢（最後）を選んで、結果の文が出た状態で確かめる
    await page.click(`.opt:nth-child(${n})`);
    await layoutChecks(page, name, `場面${i + 1}`);
    if (i === 0) {
      await page.click("#btn-explain");
      await layoutChecks(page, name, "解説");
      await page.click("#ex-close");
    }
    if ((name === "PC 1280×720" || furi) && (i === 0 || i === 6)) await page.screenshot({ path: new URL(`bcp72-${vp.width}${furi ? "-furi" : ""}-s${i + 1}.png`, SHOTS).pathname });
    await page.click("#btn-next");
  }
  R.ok(`${name}：結果画面が出る`, await page.evaluate(() => window.__bcp.state.view === "result" && !document.getElementById("result-screen").hidden));
  await layoutChecks(page, name, "結果");
  R.ok(`${name}：エラー・警告 0件`, page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));
  await page.context().close();
}

/* ---------- 2. 縦長の画面（横にはみ出さない） ---------- */
for (const [name, vp, dev] of NARROW) {
  const page = dev ? await newPage(browser, null, { device: dev }) : await newPage(browser, vp);
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  await page.click("#btn-start");
  await page.click(".opt");
  const c = await page.evaluate(CHECK, "body");
  R.ok(`${name}：横スクロールなし`, c.scrollX <= 0, `${c.scrollX}px`);
  const badBtn = c.btns.filter((b) => b.h < 40 || b.rad > 24 || b.clip);
  R.ok(`${name}：ボタンの高さ・はみ出し`, badBtn.length === 0, JSON.stringify(badBtn.slice(0, 2)));
  R.ok(`${name}：エラー・警告 0件`, page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));
  await page.context().close();
}

/* ---------- 3. 計算・操作・ふりがな ---------- */
{
  const page = await newPage(browser, VIEWPORTS.pc1280);
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);

  const sim = await page.evaluate(() => {
    const B = window.__bcp;
    const bad = [];
    const res = {};
    for (let m = 0; m < 192; m++) {
      const d = {}; let x = m;
      for (let i = 1; i <= 6; i++) { d[i] = "AB"[x % 2]; x = Math.floor(x / 2); }
      d[7] = "ABC"[x];
      const key = Object.values(d).join("");
      const s = B.simulate(d, 72);
      for (const [k, v] of Object.entries(s.stock)) if (!(Number.isFinite(v) && v >= 0)) bad.push(`${key} ${k}=${v}`);
      for (const [k, v] of Object.entries(s.out)) if (v !== null && !(v >= 2.5 && v <= 72)) bad.push(`${key} out ${k}=${v}`);
      for (let id = 1; id <= 7; id++) {
        const sn = B.snapshot(id, d);
        if (!(sn.kids.every((n) => Number.isInteger(n) && n >= 0) && sn.st.care >= 0 && sn.need >= 0)) bad.push(`${key} scene${id}`);
      }
      res[key] = { outs: Object.values(s.out).filter((v) => v !== null).length, re: B.reopenCheck(d) };
    }
    return { bad, res };
  });
  R.ok("192通りすべてで数字が正しい範囲", sim.bad.length === 0, sim.bad.slice(0, 3).join(" / "));
  R.ok("よい判断（すべて A）では備蓄が72時間もつ", sim.res.AAAAAAA.outs === 0, JSON.stringify(sim.res.AAAAAAA));
  R.ok("悪い判断（場面1〜6 B）では2つ以上尽きる", sim.res.BBBBBBA.outs >= 2, JSON.stringify(sim.res.BBBBBBA));
  R.ok("物資を具体的に頼まないと（場面6 B）何かが尽きる", sim.res.AAAAABA.outs >= 1);
  R.ok("水を飲む分に限らないと（場面4 B）何かが尽きる", sim.res.AAABAAA.outs >= 1);
  R.ok("全員受け入れ（場面7 B）は保育士が足りない", sim.res.AAAAAAB.re.need > sim.res.AAAAAAB.re.able, JSON.stringify(sim.res.AAAAAAB.re));
  R.ok("段階的な再開（場面7 A）は保育士が足りる", sim.res.AAAAAAA.re.need <= sim.res.AAAAAAA.re.able);
  R.ok("時刻の表示", await page.evaluate(() => window.__bcp.clockOf(0) === "1日目 10:30" && window.__bcp.clockOf(72) === "4日目 10:30" && window.__bcp.clockOf(28.5) === "2日目 15:00"));

  // ふりがな：初期値 OFF
  const furiOff = await page.evaluate(() => ({ on: document.documentElement.classList.contains("furi-on"), rt: [...document.querySelectorAll("rt")].map((r) => r.getBoundingClientRect().height), n: document.querySelectorAll("rt").length }));
  R.ok("ふりがな：初期値 OFF で rt の高さ 0", !furiOff.on && furiOff.n > 0 && furiOff.rt.every((h) => h === 0), `rt ${furiOff.n}`);
  await page.click("#intro .furi-toggle");
  const furiOn = await page.evaluate(() => ({ on: document.documentElement.classList.contains("furi-on"), rt: Math.max(...[...document.querySelectorAll("#intro rt")].map((r) => r.getBoundingClientRect().height)), saved: localStorage.getItem("kiken3d-furi"), lh: parseFloat(getComputedStyle(document.querySelector("#intro p span")).lineHeight) / parseFloat(getComputedStyle(document.querySelector("#intro p span")).fontSize) || parseFloat(getComputedStyle(document.querySelector("#intro p")).lineHeight) / parseFloat(getComputedStyle(document.querySelector("#intro p")).fontSize) }));
  R.ok("ふりがな：ON で表示・保存", furiOn.on && furiOn.rt > 0 && furiOn.saved === "1", JSON.stringify(furiOn));
  R.ok("ふりがな：ON で本文の行間 1.85 以上", furiOn.lh >= 1.85, furiOn.lh.toFixed(2));

  // 操作
  await page.click("#btn-start");
  R.ok("次へは判断を選ぶまで押せない", await page.evaluate(() => document.getElementById("btn-next").disabled));
  await page.keyboard.press("1");
  R.ok("キーボードの 1 で A を選ぶ", await page.evaluate(() => window.__bcp.state.d[1] === "A"));
  R.ok("ふりがな ON でも判断のボタンにルビを出さない", await page.evaluate(() => [...document.querySelectorAll(".opt rt, .btn rt")].every((r) => r.getBoundingClientRect().height === 0)));
  await page.keyboard.press("ArrowRight");
  R.ok("→ で次の場面へ", await page.evaluate(() => window.__bcp.state.idx === 1));
  await page.keyboard.press("2");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("1");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  R.ok("← で前の場面へ（判断は残る）", await page.evaluate(() => window.__bcp.state.idx === 0 && window.__bcp.state.d[3] === "A"));
  await page.keyboard.press("2");
  R.ok("前の判断を選び直すと、後の判断は消える", await page.evaluate(() => window.__bcp.state.d[1] === "B" && !window.__bcp.state.d[2] && !window.__bcp.state.d[3]));
  await page.keyboard.press("e");
  R.ok("E で解説を開く（出典のリンクつき）", await page.evaluate(() => !document.getElementById("explain").hidden && document.querySelectorAll("#ex-body a[href^='https://']").length >= 1));
  await page.keyboard.press("Escape");
  R.ok("Esc で解説を閉じる", await page.evaluate(() => document.getElementById("explain").hidden));

  // 場面2で室内に戻ると、2階が「未点検」になる（見取り図に反映）
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("2");
  await page.keyboard.press("ArrowRight");
  R.ok("見取り図：室内に戻ると2階が未点検（赤）", await page.evaluate(() => document.querySelectorAll(".room.is-alert").length >= 3));
  // 場面3 B → 数字に「連絡が届いた保護者 約30%」
  await page.keyboard.press("2");
  await page.keyboard.press("ArrowRight");
  R.ok("数字：連絡が届いた保護者 約30%", await page.evaluate(() => document.getElementById("panel-rows").textContent.includes("約30")));
  R.ok("数字：断水のあとは備蓄の残り時間を出す", await page.evaluate(() => /残り約\d+時間分/.test(document.getElementById("panel-rows").textContent)));
  for (let i = 4; i <= 7; i++) { await page.keyboard.press("2"); await page.keyboard.press("ArrowRight"); }
  R.ok("結果画面：備蓄5品目・ふりかえり7行", await page.evaluate(() => window.__bcp.state.view === "result" && document.querySelectorAll("#rs-stock tr").length === 5 && document.querySelectorAll("#rs-points tr").length === 7));
  R.ok("結果画面：悪い判断では「不足」が出る", await page.evaluate(() => document.querySelectorAll("#rs-stock tr.lv-bad").length >= 1 && document.querySelector("#rs-reopen").textContent.includes("足りない")));
  await page.screenshot({ path: new URL("bcp72-result-bad.png", SHOTS).pathname, fullPage: true });
  await page.click("#rs-back");
  R.ok("結果から場面7に戻る", await page.evaluate(() => window.__bcp.state.view === "play" && window.__bcp.state.idx === 6));
  await page.click("#btn-next");
  await page.click("#rs-again");
  R.ok("最初からやり直す", await page.evaluate(() => window.__bcp.state.view === "intro" && !document.getElementById("intro").hidden));

  // 絵文字なし（ページ・文言データ）
  const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B55}\u{FE0F}]/u;
  const files = ["bcp72.html", "sim/bcp72/sim.js", "sim/bcp72/data.js"].map((f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"));
  R.ok("絵文字なし", files.every((t) => !EMOJI.test(t)) && !(await page.evaluate((re) => new RegExp(re, "u").test(document.body.innerText), EMOJI.source)));
  // ?v= がそろっている
  const vs = new Set(files.join("\n").match(/\?v=\d+/g));
  R.ok("?v= の値がそろっている", vs.size === 1, [...vs].join(","));
  R.ok("検索に出さない（noindex）", files[0].includes('name="robots" content="noindex'));
  R.ok("エラー・警告 0件", page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));
  await page.context().close();
}

await browser.close();
stopServer();
const s = R.summary();
process.exitCode = s.failed ? 1 : 0;
void ROOT;
