/* =========================================================
 * レイアウト検証（CLAUDE.md 8章）：getBoundingClientRect / getComputedStyle で数値チェック
 *   通学路編・保育室編（タイトル・合言葉・ストーリーカード・HUD・ゲームオーバー・結果）＋ おうち編タイトルの回帰
 *   STAGE=hoikushitsu のように指定すると、そのステージだけ検証する
 *   node tests/e2e/layout.mjs
 * ========================================================= */
import fs from "node:fs";
import { launch, newPage, startServer, stopServer, waitReady, waitState, reporter, BASE, VIEWPORTS, devices } from "./helpers.mjs";

const R = reporter("layout");
const SHOTS = new URL("./out/", import.meta.url);
fs.mkdirSync(SHOTS, { recursive: true });

const SIZES = [
  ["PC 1440×900", VIEWPORTS.pc1440, "pc"],
  ["PC 1280×720", VIEWPORTS.pc1280, "pc"],
  ["iPad横 1024×768", VIEWPORTS.ipadL, "pad"],
  ["iPad横 1180×820", VIEWPORTS.ipadL2, "pad"],
  ["iPad縦 768×1024", VIEWPORTS.ipadP, "pad"],
  ["iPad縦 820×1180", VIEWPORTS.ipadP2, "pad"],
  ["iPhone13縦", null, "phoneP", devices["iPhone 13"]],
  ["iPhone13横", null, "phoneL", devices["iPhone 13 landscape"]],
];

/** ページ内で使う検査関数を注入 */
const INJECT = () => {
  window.__lay = {
    vis(el) {
      if (!el) return false;
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.closest("[hidden]");
    },
    svgs() {
      return [...document.querySelectorAll("svg")].filter((s) => s.id !== "ic-sprite" && this.vis(s)).map((s) => {
        const r = s.getBoundingClientRect();
        return { w: r.width, h: r.height, cls: s.getAttribute("class"), attr: s.hasAttribute("width") && s.hasAttribute("height") };
      });
    },
    buttons(sel = ".btn, .act-btn") {
      return [...document.querySelectorAll(sel)].filter((b) => this.vis(b)).map((b) => {
        const r = b.getBoundingClientRect();
        const s = getComputedStyle(b);
        // 丸型のガラスボタン（ふりかえる・HUD）は意図した形。角丸の規則は長方形の .btn に適用
        const pill = b.classList.contains("hud-btn") || b.classList.contains("btn-turn");
        return { id: b.id || b.className, h: r.height, rad: pill ? 0 : parseFloat(s.borderTopLeftRadius), over: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 2, right: r.right, left: r.left };
      });
    },
    rtHeights() {
      return [...document.querySelectorAll("rt")].filter((r) => !r.closest("[hidden]")).map((r) => r.getBoundingClientRect().height);
    },
    /** ルビが他の行の字面と重ならないか（同じ段落内で、別の行の文字の上にルビがかぶる数） */
    rubyOverlaps(root) {
      let n = 0;
      const blocks = [...root.querySelectorAll("p, li, .step-desc, .step-title, .pi-story")].filter((b) => this.vis(b));
      for (const b of blocks) {
        const rubies = [...b.querySelectorAll("ruby")];
        const bases = rubies.map((rb) => {
          const rng = document.createRange();
          rng.selectNodeContents(rb.firstChild);
          return rng.getBoundingClientRect();
        });
        rubies.forEach((rb, i) => {
          const rt = rb.querySelector("rt").getBoundingClientRect();
          bases.forEach((bs, j) => {
            if (i === j || Math.abs(bs.top - bases[i].top) < 4) return; // 同じ行は対象外
            const ix = Math.min(rt.right, bs.right) - Math.max(rt.left, bs.left);
            const iy = Math.min(rt.bottom, bs.bottom) - Math.max(rt.top, bs.top);
            if (ix > 1 && iy > 1) n++;
          });
        });
      }
      return n;
    },
    rect(sel) {
      const el = typeof sel === "string" ? document.querySelector(sel) : sel;
      if (!this.vis(el)) return null;
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom, sel: typeof sel === "string" ? sel : el.id };
    },
    /** 重なり合い・画面外はみ出しの検査 */
    overlaps(sels) {
      const rects = sels.map((s) => this.rect(s)).filter(Boolean);
      const bad = [];
      const W = innerWidth;
      const H = innerHeight;
      for (const a of rects) if (a.l < -1 || a.t < -1 || a.r > W + 1 || a.b > H + 1) bad.push(`はみ出し ${a.sel}`);
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          const ix = Math.min(a.r, b.r) - Math.max(a.l, b.l);
          const iy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
          if (ix > 1 && iy > 1) bad.push(`${a.sel} × ${b.sel}`);
        }
      }
      return { bad, n: rects.length };
    },
  };
};

function checkCommon(label, d, { hudMin = false } = {}) {
  const bigSvg = d.svgs.filter((s) => s.w > 48.5 || s.h > 48.5);
  R.ok(`${label}：SVG は 48px 以下・サイズ属性あり（${d.svgs.length}個）`, bigSvg.length === 0 && d.svgs.every((s) => s.attr), JSON.stringify(bigSvg.slice(0, 2)));
  const badBtn = d.btns.filter((b) => b.h < (hudMin ? 34 : 40) || b.h > 64.5 || b.rad > 24 || b.over);
  R.ok(`${label}：ボタンの高さ 40〜64px・角丸24px以下・はみ出しなし（${d.btns.length}個）`, badBtn.length === 0, JSON.stringify(badBtn.slice(0, 3)));
}

/** ステージ（通学路編・保育室編）ごとのレイアウト検証 */
const STAGES = [
  { id: "tsugakuro", label: "通学路編", file: "tsugakuro.html", recKey: "kiken3d-tsugakuro-v1",
    p1: { tp: [-1.2, 1.9], look: [-1.9, 0, 2.55] }, p2: { tp: [1.0, -7.2], look: [3, 0.8, -7] }, p3: [16.4, -18.4],
    all: ["hedge", "wall", "clutter", "vending", "wire", "eaves", "corner"] },
  { id: "hoikushitsu", label: "保育室編", file: "hoikushitsu.html", recKey: "kiken3d-hoikushitsu-v1",
    p1: { tp: [-3.3, 0.35], look: [-4.25, 0, 0.12] }, p2: { tp: [0.4, 2.8], look: [4.7, 1.1, 3.2] }, p3: [12.9, -11.4],
    all: ["curtain", "exit", "shelf", "high", "window", "nap", "toys"] },
];
async function stageLayout(page, name, kind, vw, ST, W) {
  /* ---- 合言葉ロック中のタイトル ---- */
  await page.goto(`${BASE}/${ST.file}?lq&speed=2`);
  await waitReady(page, 90000);
  await waitState(page, "lock");
  let d = await page.evaluate(() => {
    const L = window.__lay;
    const intro = document.getElementById("intro");
    const card = document.querySelector(".intro-card").getBoundingClientRect();
    return {
      scroll: intro.scrollHeight - intro.clientHeight, card: { t: card.top, b: card.bottom, l: card.left, r: card.right },
      lockVis: L.vis(document.getElementById("lock-panel")), actVis: L.vis(document.getElementById("intro-actions")),
      inputFont: parseFloat(getComputedStyle(document.getElementById("lock-code")).fontSize),
      svgs: L.svgs(), btns: L.buttons(), rt: L.rtHeights(),
    };
  });
  R.ok(`${name} ${ST.label} 合言葉：ロック画面（入力欄あり・開始ボタンは隠す）`, d.lockVis && !d.actVis);
  R.ok(`${name} ${ST.label} 合言葉：入力欄は16px以上（iOSのズーム防止）`, d.inputFont >= 16);
  if (kind === "pc" || kind === "pad") R.ok(`${name} ${ST.label} 合言葉：タイトルカードが1画面に収まる（縦スクロール0）`, d.scroll <= 0 && d.card.t >= 0 && d.card.b <= vw.h, `scroll=${d.scroll} card=${Math.round(d.card.t)}〜${Math.round(d.card.b)}/${vw.h}`);
  checkCommon(`${name} ${ST.label} 合言葉`, d);
  await page.screenshot({ path: new URL(`${ST.id}-lock-${kind}-${vw.w}.png`, SHOTS).pathname });

  /* ---- タイトル（解放済み）・ふりがな ---- */
  await page.goto(`${BASE}/${ST.file}?lq&speed=2&unlock=1`);
  await waitReady(page, 90000);
  await waitState(page, "title");
  d = await page.evaluate(() => {
    const L = window.__lay;
    const intro = document.getElementById("intro");
    const card = document.querySelector(".intro-card").getBoundingClientRect();
    const ff = getComputedStyle(document.body).fontFamily;
    const lists = [...document.querySelectorAll(".steps, .info-box")].map((u) => getComputedStyle(u).listStyleType);
    const link = document.querySelector(".intro-links .text-link");
    const ls = getComputedStyle(link);
    return {
      scroll: intro.scrollHeight - intro.clientHeight, card: { t: card.top, b: card.bottom },
      svgs: L.svgs(), btns: L.buttons(), rt: L.rtHeights(), ff, lists, link: { color: ls.color, deco: ls.textDecorationLine },
    };
  });
  if (kind === "pc" || kind === "pad") R.ok(`${name} ${ST.label} タイトル：1画面に収まる（縦スクロール0）`, d.scroll <= 0 && d.card.t >= 0 && d.card.b <= vw.h, `scroll=${d.scroll} card=${Math.round(d.card.t)}〜${Math.round(d.card.b)}/${vw.h}`);
  checkCommon(`${name} ${ST.label} タイトル`, d);
  R.ok(`${name} ${ST.label} タイトル：ふりがなOFFで <rt> の高さ0`, d.rt.length > 10 && d.rt.every((h) => h === 0), `${d.rt.length}個`);
  R.ok(`${name} ${ST.label} タイトル：Noto Sans JP・リストの記号なし・リンクの色/下線`, d.ff.includes("Noto Sans JP") && d.lists.every((l) => l === "none") && d.link.deco === "none" && d.link.color !== "rgb(0, 0, 238)", `${d.lists} ${d.link.color} ${d.link.deco}`);
  await page.screenshot({ path: new URL(`${ST.id}-title-${kind}-${vw.w}.png`, SHOTS).pathname });
  await page.click(".intro-card .furi-toggle");
  await page.waitForTimeout(200);
  d = await page.evaluate(() => {
    const L = window.__lay;
    const intro = document.getElementById("intro");
    const sd = document.querySelector(".intro-sub");
    const cs = getComputedStyle(document.querySelector(".info-box li"));
    return {
      rt: L.rtHeights(), lh: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), over: L.rubyOverlaps(document.querySelector(".intro-card")),
      scroll: intro.scrollHeight - intro.clientHeight, sub: sd.getBoundingClientRect().height,
    };
  });
  R.ok(`${name} ${ST.label} ふりがなON：ルビ表示・行間1.85以上・ルビが他の行に重ならない`, d.rt.some((h) => h > 0) && d.lh >= 1.85 && d.over === 0, `lh=${d.lh.toFixed(2)} 重なり=${d.over}`);
  await page.screenshot({ path: new URL(`${ST.id}-title-furi-${kind}-${vw.w}.png`, SHOTS).pathname });
  await page.click(".intro-card .furi-toggle");

  /* ---- 第1部：ストーリーカード ---- */
  await page.click("#btn-part1");
  await waitState(page, "partintro", 90000);
  d = await page.evaluate(() => {
    const L = window.__lay;
    const pi = document.getElementById("partintro");
    const c = document.querySelector(".partintro-card").getBoundingClientRect();
    return { scroll: pi.scrollHeight - pi.clientHeight, b: c.bottom, svgs: L.svgs(), btns: L.buttons(), lists: getComputedStyle(document.getElementById("pi-list")).listStyleType };
  });
  if (kind === "pc" || kind === "pad") R.ok(`${name} ${ST.label} ストーリーカード：1画面に収まる`, d.scroll <= 0 && d.b <= vw.h, `scroll=${d.scroll}`);
  checkCommon(`${name} ${ST.label} ストーリーカード`, d);
  await page.screenshot({ path: new URL(`${ST.id}-story1-${kind}-${vw.w}.png`, SHOTS).pathname });

  /* ---- 第1部：プレイ中のHUD（アクション・トースト・ガイド・方向・ミニマップ・パッド） ---- */
  await page.click("#pi-start");
  await waitState(page, "play");
  await page.evaluate((o) => { const G = window.__g3d; G.teleport(...o.tp); G.lookAt(...o.look); }, ST.p1);
  await page.waitForFunction(() => !document.getElementById("act").hidden, null, { timeout: 10000 });
  await page.evaluate(() => document.getElementById("toast3d").classList.add("is-show"));
  await page.waitForTimeout(400);
  const HUD_SELS = ["#hud .hud-back", "#hud-part", "#hud-timer", "#hud-equip", "#hud-stat", "#hud-trip", "#hud .hud-right", "#exit-dir", "#guide", "#toast3d", "#minimap", "#pad", "#act-btn", "#btn-turn", "#look-hint"];
  d = await page.evaluate((sels) => {
    const L = window.__lay;
    return { ov: L.overlaps(sels), svgs: L.svgs(), btns: L.buttons(".act-btn, .btn-turn"), hudBtns: L.buttons(".hud-btn, .furi-hud") };
  }, HUD_SELS);
  R.ok(`${name} ${ST.label} 第1部HUD：UI同士が重ならず画面外にはみ出さない（${d.ov.n}要素）`, d.ov.bad.length === 0, d.ov.bad.join(", "));
  R.ok(`${name} ${ST.label} 第1部HUD：HUDのボタン34px以上`, d.hudBtns.every((b) => b.h >= 34), d.hudBtns.map((b) => b.h).join(","));
  checkCommon(`${name} ${ST.label} 第1部HUD`, d, { hudMin: true });
  await page.screenshot({ path: new URL(`${ST.id}-play1-${kind}-${vw.w}.png`, SHOTS).pathname });

  /* ---- ゲームオーバー ---- */
  await page.evaluate(() => { window.__g3d.elapsed = 44.9; });
  await page.waitForSelector("#gameover:not([hidden])", { timeout: 30000 });
  d = await page.evaluate(() => {
    const L = window.__lay;
    const o = document.getElementById("gameover");
    const c = document.querySelector(".go-card").getBoundingClientRect();
    return { scroll: o.scrollHeight - o.clientHeight, b: c.bottom, svgs: L.svgs(), btns: L.buttons() };
  });
  if (kind === "pc" || kind === "pad") R.ok(`${name} ${ST.label} ゲームオーバー：1画面に収まる`, d.scroll <= 0 && d.b <= vw.h, `scroll=${d.scroll}`);
  checkCommon(`${name} ${ST.label} ゲームオーバー`, d);
  await page.screenshot({ path: new URL(`${ST.id}-gameover-${kind}-${vw.w}.png`, SHOTS).pathname });

  /* ---- 第2部：HUD（対策の費用・子ども目線・じゅんび完了） ---- */
  await page.evaluate(() => window.__g3d.startPart(2));
  await waitState(page, "partintro");
  await page.click("#pi-start");
  await waitState(page, "play");
  await page.evaluate((o) => { const G = window.__g3d; G.teleport(...o.tp); G.lookAt(...o.look); }, ST.p2);
  await page.waitForFunction(() => !document.getElementById("act").hidden, null, { timeout: 10000 });
  await page.waitForTimeout(400);
  const HUD2 = ["#hud .hud-back", "#hud-part", "#hud-prep", "#hud .hud-right", "#guide", "#minimap", "#pad", "#act-info", "#act-btn", "#btn-turn", "#btn-test"];
  d = await page.evaluate((sels) => {
    const L = window.__lay;
    return { ov: L.overlaps(sels), svgs: L.svgs(), btns: L.buttons(".act-btn, .btn-test, .btn-turn"), hudBtns: L.buttons(".hud-btn, .furi-hud, .btn-eye") };
  }, HUD2);
  R.ok(`${name} ${ST.label} 第2部HUD：UI同士が重ならず画面外にはみ出さない（${d.ov.n}要素）`, d.ov.bad.length === 0, d.ov.bad.join(", "));
  R.ok(`${name} ${ST.label} 第2部HUD：HUDのボタン（子ども目線など）34px以上`, d.hudBtns.every((b) => b.h >= 34), d.hudBtns.map((b) => `${b.id}:${b.h}`).join(","));
  checkCommon(`${name} ${ST.label} 第2部HUD`, d, { hudMin: true });
  await page.screenshot({ path: new URL(`${ST.id}-play2-${kind}-${vw.w}.png`, SHOTS).pathname });

  /* ---- 第3部の結果画面 ---- */
  await page.evaluate((o) => {
    localStorage.setItem(o.recKey, JSON.stringify({ p1: { time: 31.2, left: 13.8, injuries: 2, trips: 3, lost: 6.5, picks: 3, dummy: true } }));
    window.__g3d.world.measures = new Set(o.all);
  }, ST);
  await page.evaluate(() => window.__g3d.startPart(3));
  await waitState(page, "partintro", 90000);
  await page.click("#pi-start");
  await waitState(page, "play");
  await page.evaluate((p) => window.__g3d.teleport(...p), ST.p3);
  await page.keyboard.down("d");
  await page.waitForSelector("#result:not([hidden])", { timeout: 30000 });
  await page.keyboard.up("d");
  d = await page.evaluate(() => {
    const L = window.__lay;
    const t = document.querySelector(".ba").getBoundingClientRect();
    const res = document.getElementById("result");
    return { svgs: L.svgs(), btns: L.buttons(), tableR: t.right, w: innerWidth, hscroll: res.scrollWidth - res.clientWidth, lists: getComputedStyle(document.getElementById("rs-list")).listStyleType };
  });
  R.ok(`${name} ${ST.label} 結果画面：表が横にはみ出さない・リストの記号なし`, d.tableR <= d.w + 1 && d.hscroll <= 0 && d.lists === "none");
  checkCommon(`${name} ${ST.label} 結果画面`, d);
  await page.screenshot({ path: new URL(`${ST.id}-result-${kind}-${vw.w}.png`, SHOTS).pathname, fullPage: false });

}

await startServer();
const browser = await launch();

// ONLY=iPhone13横 のように指定すると、その画面サイズだけ検証する
for (const [name, vp, kind, dev] of SIZES.filter((x) => !process.env.ONLY || x[0].includes(process.env.ONLY))) {
  console.log(`\n== ${name} ==`);
  const page = await newPage(browser, vp || {}, { device: dev });
  await page.addInitScript(INJECT);
  const W = () => page.evaluate(() => ({ w: innerWidth, h: innerHeight }));

  const vw = await W();
  for (const ST of STAGES.filter((x) => !process.env.STAGE || x.id === process.env.STAGE)) await stageLayout(page, name, kind, vw, ST, W);

  /* ---- おうち編（3d.html）タイトルの回帰：通学路編へのリンクを足しても1画面に収まる ---- */
  await page.goto(`${BASE}/3d.html?lq&speed=2`);
  await waitReady(page, 90000);
  await waitState(page, "title");
  let d = await page.evaluate(() => {
    const L = window.__lay;
    const intro = document.getElementById("intro");
    const card = document.querySelector(".intro-card").getBoundingClientRect();
    const link = document.getElementById("link-tsugakuro");
    const link2 = document.getElementById("link-hoikushitsu");
    return { scroll: intro.scrollHeight - intro.clientHeight, card: { t: card.top, b: card.bottom }, svgs: L.svgs(), btns: L.buttons(), link: L.rect(link), link2: L.rect(link2), rt: L.rtHeights() };
  });
  if (kind === "pc" || kind === "pad") R.ok(`${name} おうち編タイトル：1画面に収まる（縦スクロール0）`, d.scroll <= 0 && d.card.t >= 0 && d.card.b <= vw.h, `scroll=${d.scroll} card=${Math.round(d.card.t)}〜${Math.round(d.card.b)}/${vw.h}`);
  R.ok(`${name} おうち編タイトル：「通学路編」「保育室編」への導線が見える`, !!d.link && !!d.link2 && d.link2.b <= vw.h + (kind.startsWith("phone") ? 2000 : 0));
  checkCommon(`${name} おうち編タイトル`, d);
  await page.screenshot({ path: new URL(`ouchi-title-${kind}-${vw.w}.png`, SHOTS).pathname });

  R.ok(`${name}：コンソールのエラー・警告 0件`, page.__errors.length === 0, page.__errors.slice(0, 3).join(" / "));
  await page.context().close();
}

/* ---- 2D版タイトル（index.html）：通学路編への導線 ---- */
{
  const page = await newPage(browser, VIEWPORTS.pc1280);
  await page.goto(`${BASE}/index.html`);
  for (const [f, label] of [["tsugakuro.html", "通学路編"], ["hoikushitsu.html", "保育室編"]]) {
    const l = await page.evaluate((f) => { const a = document.querySelector(`a[href="${f}"]`); const r = a.getBoundingClientRect(); const s = a.querySelector("svg").getBoundingClientRect(); return { h: r.height, svg: s.width }; }, f);
    R.ok(`2D版タイトル：「${label}」への導線（SVG 16px）`, l.h > 0 && l.svg <= 16.5, JSON.stringify(l));
  }
  const b3 = await page.evaluate(() => { const a = document.getElementById("btn-3d"); const s = a.querySelector("svg").getBoundingClientRect(); return { svg: s.width, emoji: /\p{Extended_Pictographic}/u.test(document.body.innerText) }; });
  R.ok("2D版タイトル：3Dモードのボタンは絵文字でなくSVG（24px以下）", b3.svg > 0 && b3.svg <= 24 && !b3.emoji, JSON.stringify(b3));
  R.ok("2D版タイトル：コンソールのエラー0件", page.__errors.length === 0, page.__errors.join(" / "));
  await page.context().close();
}

await browser.close();
stopServer();
const sum = R.summary();
fs.writeFileSync(new URL("./out/layout.json", import.meta.url), JSON.stringify(sum, null, 2));
process.exitCode = sum.failed ? 1 : 0;
