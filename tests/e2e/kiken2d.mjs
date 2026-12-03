/* =========================================================
 * 2D版「おうちの危険をさがせ！リビング編」（index.html）の検証
 *  - 8つの画面サイズで：1画面に収まる（スクロール0）・イラストが画面の60%以上・SVG 48px 以下（イラスト本体を除く）
 *    ・ボタンの高さ 40〜64px（HUD 34px 以上）・角丸24px以下・はみ出しなし・UI の重なりなし
 *    ・ふりがな ON（初期値）でルビが他の行や枠と重ならない／すべての漢字にルビ／OFF で rt の高さ 0
 *  - 通しプレイ：はずれ・ヒント・発見（揺れ）→ カード → なおす（安全な絵に切り替わる）→ 6つでじしんテスト → クリア
 *    時間切れ → じしんがきた → 1タップでやり直し、ふりかえりカード、もどる、音・ふりがなの保存
 *  - 文字数のきまり（見出し22字・ボタン12字・結論＋気づき40字）・絵文字なし・3Dシリーズへのリンク
 *  - コンソールのエラー・警告 0件
 *   node tests/e2e/kiken2d.mjs（ONLY=iPhone13縦 で絞り込み）
 * ========================================================= */
import fs from "node:fs";
import { launch, newPage, startServer, stopServer, reporter, BASE, VIEWPORTS, devices } from "./helpers.mjs";

const R = reporter("kiken2d");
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

/** ページ内の検査関数 */
const INJECT = () => {
  window.__lay = {
    vis(el) {
      if (!el) return false;
      if (el.closest("[hidden]")) return false;
      for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    },
    root() { return document.querySelector(".screen.is-active"); },
    svgs() {
      return [...this.root().querySelectorAll("svg")].filter((s) => !s.classList.contains("scene-svg") && !s.closest(".scene-svg") && this.vis(s)).map((s) => {
        const r = s.getBoundingClientRect();
        return { w: r.width, h: r.height, cls: s.getAttribute("class"), attr: s.hasAttribute("width") && s.hasAttribute("height") };
      });
    },
    buttons() {
      return [...this.root().querySelectorAll(".btn, .hud-btn, .prog-dot, .furi-toggle")].filter((b) => this.vis(b)).map((b) => {
        const r = b.getBoundingClientRect();
        const s = getComputedStyle(b);
        const hud = b.classList.contains("hud-btn") || b.classList.contains("prog-dot") || b.classList.contains("furi-toggle");
        const round = b.classList.contains("hud-btn") || b.classList.contains("prog-dot") || b.classList.contains("btn-hint") || b.classList.contains("furi-toggle");
        return { id: b.id || b.className, h: r.height, hud, rad: round ? 0 : parseFloat(s.borderTopLeftRadius), over: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 2, out: r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1, label: b.textContent.trim() };
      });
    },
    rtHeights() { return [...this.root().querySelectorAll("rt")].filter((r) => this.vis(r.parentElement)).map((r) => r.getBoundingClientRect().height); },
    /** ルビが他の行の字面と重ならない／囲みの枠からはみ出さない */
    rubyIssues() {
      const out = [];
      const root = this.root();
      const blocks = [...root.querySelectorAll("p, li, h1, h2, .tile-name, .tile-fix, .pill, .hud-pill, .stage-link, .banner, .toast")].filter((b) => this.vis(b));
      for (const b of blocks) {
        const rubies = [...b.querySelectorAll("ruby")].filter((x) => this.vis(x));
        const bases = rubies.map((rb) => { const g = document.createRange(); g.selectNodeContents(rb.firstChild); return g.getBoundingClientRect(); });
        rubies.forEach((rb, i) => {
          const rt = rb.querySelector("rt").getBoundingClientRect();
          bases.forEach((bs, j) => {
            if (i === j || Math.abs(bs.top - bases[i].top) < 4) return;
            const ix = Math.min(rt.right, bs.right) - Math.max(rt.left, bs.left);
            const iy = Math.min(rt.bottom, bs.bottom) - Math.max(rt.top, bs.top);
            if (ix > 1 && iy > 1) out.push(`重なり:${b.className || b.tagName}`);
          });
        });
      }
      // 枠（背景や枠線のある箱）の上端からはみ出さない
      for (const rt of root.querySelectorAll("rt")) {
        if (!this.vis(rt)) continue;
        const box = rt.closest(".sheet-line, .tile, .pill, .hud-pill, .btn, .stage-link, .stage-badge, .toast, .banner, .sheet-card, .result-card, .title-card");
        if (!box) continue;
        const a = rt.getBoundingClientRect();
        const c = box.getBoundingClientRect();
        if (a.top < c.top - 0.5 || a.bottom > c.bottom + 0.5) out.push(`枠外:${box.className}:${rt.textContent}`);
      }
      return out;
    },
    /** すべての漢字がルビの親文字になっているか */
    kanjiWithoutRuby() {
      const bad = [];
      const w = document.createTreeWalker(this.root(), NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!/\p{Script=Han}/u.test(n.textContent)) continue;
        const el = n.parentElement;
        if (!this.vis(el) || el.closest("rt, rp, svg, [aria-hidden='true'] script")) continue;
        if (!el.closest("ruby")) bad.push(n.textContent.trim().slice(0, 12));
      }
      return bad;
    },
    lineHeights(sel) {
      return [...this.root().querySelectorAll(sel)].filter((e) => this.vis(e)).map((e) => { const s = getComputedStyle(e); return parseFloat(s.lineHeight) / parseFloat(s.fontSize); });
    },
    rect(sel) {
      const el = typeof sel === "string" ? document.querySelector(sel) : sel;
      if (!this.vis(el)) return null;
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom, sel: typeof sel === "string" ? sel : el.id };
    },
    overlaps(sels) {
      const rects = sels.map((s) => this.rect(s)).filter(Boolean);
      const bad = [];
      for (const a of rects) if (a.l < -1 || a.t < -1 || a.r > innerWidth + 1 || a.b > innerHeight + 1) bad.push(`はみ出し ${a.sel}`);
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]; const b = rects[j];
        if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) bad.push(`${a.sel} × ${b.sel}`);
      }
      return bad;
    },
    /** 画面全体（はみ出し・スクロール・文字のはみ出し） */
    fit() {
      const root = this.root();
      const over = [...root.querySelectorAll("span, p, h1, h2, li, a, b")].filter((e) => this.vis(e) && !e.closest(".scene, .stage")).filter((e) => {
        const r = e.getBoundingClientRect();
        return r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1;
      }).map((e) => e.className || e.tagName);
      return { scroll: Math.max(document.documentElement.scrollHeight - innerHeight, root.scrollHeight - root.clientHeight), over: over.slice(0, 4) };
    },
  };
};

function checkCommon(label, d) {
  const big = d.svgs.filter((s) => s.w > 48.5 || s.h > 48.5 || !s.attr);
  R.ok(`${label}：SVG は 48px 以下・サイズ属性あり（${d.svgs.length}個）`, big.length === 0 && d.svgs.length > 0, JSON.stringify(big.slice(0, 2)));
  const bad = d.btns.filter((b) => b.h < (b.hud ? 34 : 40) || b.h > 64.5 || b.rad > 24 || b.over || b.out);
  R.ok(`${label}：ボタンの高さ（40〜64px／HUD 34px以上）・角丸24px以下・はみ出しなし（${d.btns.length}個）`, bad.length === 0, JSON.stringify(bad.slice(0, 3)));
  R.ok(`${label}：1画面に収まる（スクロール0・文字のはみ出しなし）`, d.fit.scroll <= 0 && d.fit.over.length === 0, JSON.stringify(d.fit));
  R.ok(`${label}：ふりがな ON でルビが重ならない・枠からはみ出さない`, d.ruby.length === 0, d.ruby.slice(0, 3).join(" / "));
  R.ok(`${label}：すべての漢字にふりがな`, d.kanji.length === 0, d.kanji.slice(0, 5).join(" / "));
  R.ok(`${label}：絵文字を使っていない`, !d.emoji);
}
const common = (page) => page.evaluate(() => {
  const L = window.__lay;
  return { svgs: L.svgs(), btns: L.buttons(), fit: L.fit(), ruby: L.rubyIssues(), kanji: L.kanjiWithoutRuby(), emoji: /\p{Extended_Pictographic}/u.test(L.root().innerText) };
});
const waitPhase = (page, p, timeout = 15000) => page.waitForFunction((p) => window.__k2d && (Array.isArray(p) ? p.includes(window.__k2d.phase) : window.__k2d.phase === p), p, { timeout });
async function tapHazard(page, id) {
  const p = await page.evaluate((id) => window.__k2d.pointOf(id), id);
  await page.waitForTimeout(60);
  const q = await page.evaluate((id) => window.__k2d.pointOf(id), id);
  await page.mouse.click(q.x, q.y);
  return p;
}
async function findAndFix(page, id) {
  await waitPhase(page, "play");
  await tapHazard(page, id);
  await waitPhase(page, "card");
  await page.click("#btn-fix");
}

await startServer();
const browser = await launch();

for (const [name, vp, kind, dev] of SIZES.filter((x) => !process.env.ONLY || x[0].includes(process.env.ONLY))) {
  console.log(`\n== ${name} ==`);
  const page = await newPage(browser, vp || {}, { device: dev });
  await page.addInitScript(INJECT);
  await page.goto(`${BASE}/index.html?speed=3`);
  await page.waitForFunction(() => !!window.__k2d);
  await page.waitForTimeout(200);
  const vw = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));

  // ---- タイトル ----
  let d = await common(page);
  checkCommon(`${name} タイトル`, d);
  const t = await page.evaluate(() => {
    const L = window.__lay;
    const c = document.querySelector(".title-card").getBoundingClientRect();
    const rt = L.rtHeights();
    return { card: { t: c.top, b: c.bottom, l: c.left, r: c.right }, rt: rt.length && Math.min(...rt), furi: document.documentElement.classList.contains("furi-on"), list: getComputedStyle(document.querySelector(".steps")).listStyleType, font: getComputedStyle(document.body).fontFamily, link: getComputedStyle(document.querySelector(".stage-link")).textDecorationLine, ov: L.overlaps(["#btn-start", "#btn-3d", ".stage-links", ".steps", ".title-heading", ".title-top"]) };
  });
  R.ok(`${name} タイトル：カードが画面内に収まる`, t.card.t >= -0.5 && t.card.b <= vw.h + 0.5 && t.card.l >= -0.5 && t.card.r <= vw.w + 0.5, JSON.stringify(t.card));
  R.ok(`${name} タイトル：ふりがなの初期値は ON（rt が見える）`, t.furi && t.rt > 4, `rt=${t.rt}`);
  R.ok(`${name} タイトル：リスト記号なし・Noto Sans JP・リンクは下線`, t.list === "none" && /Noto Sans JP/.test(t.font) && t.link.includes("underline"));
  R.ok(`${name} タイトル：要素が重ならない`, t.ov.length === 0, t.ov.join(","));
  await page.screenshot({ path: new URL(`k2d-title-${kind}-${vw.w}.png`, SHOTS).pathname });

  // ふりがな OFF：rt の高さ 0・保存される
  await page.click("#screen-title .furi-toggle");
  const off = await page.evaluate(() => ({ rt: window.__lay.rtHeights(), ls: localStorage.getItem("kiken2d-furi"), lh3d: localStorage.getItem("kiken3d-furi") }));
  R.ok(`${name} ふりがな OFF：rt の高さがすべて 0・設定を保存（3D版の設定には触れない）`, off.rt.every((h) => h === 0) && off.ls === "0" && off.lh3d === null, JSON.stringify(off.rt.slice(0, 3)));
  const offFit = await page.evaluate(() => window.__lay.fit());
  R.ok(`${name} ふりがな OFF：タイトルが1画面に収まる`, offFit.scroll <= 0 && offFit.over.length === 0, JSON.stringify(offFit));
  await page.reload();
  await page.waitForFunction(() => !!window.__k2d);
  R.ok(`${name} ふりがな：再読み込み後も OFF のまま`, await page.evaluate(() => !document.documentElement.classList.contains("furi-on")));
  await page.click("#screen-title .furi-toggle");

  // ---- プレイ ----
  await page.click("#btn-start");
  await waitPhase(page, "play");
  await page.waitForTimeout(250);
  d = await common(page);
  checkCommon(`${name} プレイ`, d);
  const p = await page.evaluate(() => {
    const L = window.__lay;
    const sc = document.getElementById("scene").getBoundingClientRect();
    const vis = Math.max(0, Math.min(sc.right, innerWidth) - Math.max(sc.left, 0)) * Math.max(0, Math.min(sc.bottom, innerHeight) - Math.max(sc.top, 0));
    return {
      ratio: vis / (innerWidth * innerHeight),
      pan: document.getElementById("stage").classList.contains("is-pan"),
      ov: L.overlaps(["#btn-back", ".hud-stage", ".hud-prog", "#timer", "#btn-sound", ".furi-hud", "#btn-hint", "#pan-hint"]),
      hudOnScene: L.overlaps([".hud-prog", "#scene"]).length,
    };
  });
  R.ok(`${name} プレイ：イラストが画面の60%以上`, p.ratio >= 0.6, `${Math.round(p.ratio * 100)}%${p.pan ? "（横スライド）" : ""}`);
  R.ok(`${name} プレイ：HUD・ヒント・スライド案内が重ならず画面内`, p.ov.length === 0, p.ov.join(","));
  if (kind === "phoneP" || (kind === "pad" && vw.w < vw.h)) R.ok(`${name} プレイ：縦画面は横にスライドできる`, p.pan);
  await page.screenshot({ path: new URL(`k2d-play-${kind}-${vw.w}.png`, SHOTS).pathname });

  // はずれ（ラグの前の床）
  if (p.pan) await page.evaluate(() => { document.getElementById("stage").scrollLeft = 0; });
  const mp = await page.evaluate(() => window.__k2d.pointAt(300, 960));
  await page.mouse.click(mp.x, mp.y);
  const ms = await page.evaluate(() => ({ m: window.__k2d.misses, toast: document.getElementById("toast").classList.contains("is-show"), mark: !!document.querySelector(".miss-mark"), ph: window.__k2d.phase }));
  R.ok(`${name} はずれ：×マーク・トースト・ミス+1（進行は止まらない）`, ms.m === 1 && ms.toast && ms.mark && ms.ph === "play", JSON.stringify(ms));

  // ヒント
  await page.click("#btn-hint");
  const hi = await page.evaluate(() => ({ ring: !!document.querySelector(".hint-ring"), n: window.__k2d.hints, toast: document.getElementById("toast").textContent }));
  R.ok(`${name} ヒント：光る輪と1行ヒント`, hi.ring && hi.n === 1 && hi.toast.length > 0, hi.toast);
  const hd = await common(page);
  R.ok(`${name} ヒント表示中：ルビが重ならない・漢字にふりがな`, hd.ruby.length === 0 && hd.kanji.length === 0, hd.ruby.concat(hd.kanji).slice(0, 3).join(" / "));

  // 発見 → 揺れ → カード
  const timeBefore = await page.evaluate(() => window.__k2d.timeLeft);
  await tapHazard(page, "bookshelf");
  const rv = await page.evaluate(() => ({ ph: window.__k2d.phase, wob: document.querySelector('.hz[data-hz="bookshelf"]').classList.contains("is-wobble"), shake: document.getElementById("scene-inner").classList.contains("is-shake-s"), mark: !!document.querySelector('[data-mark="bookshelf"]') }));
  R.ok(`${name} 発見：その場所が揺れて赤い発見マーク`, rv.ph === "reveal" && rv.wob && rv.shake && rv.mark, JSON.stringify(rv));
  await waitPhase(page, "card");
  await page.waitForTimeout(350);
  d = await common(page);
  checkCommon(`${name} 発見カード`, d);
  const cd = await page.evaluate(() => {
    const L = window.__lay;
    const c = document.querySelector(".sheet-card").getBoundingClientRect();
    return { in: c.top >= 0 && c.bottom <= innerHeight && c.left >= 0 && c.right <= innerWidth, lh: L.lineHeights(".sheet-line"), t: window.__k2d.timeLeft, act: document.activeElement.id };
  });
  R.ok(`${name} 発見カード：画面内・本文の行間1.85以上・なおすボタンにフォーカス`, cd.in && cd.lh.every((x) => x >= 1.845) && cd.act === "btn-fix", JSON.stringify(cd));
  await page.waitForTimeout(600);
  const t2 = await page.evaluate(() => window.__k2d.timeLeft);
  R.ok(`${name} 発見カード：表示中は残り時間が止まる`, Math.abs(t2 - cd.t) < 0.01 && timeBefore - t2 < 3, `${timeBefore.toFixed(2)}→${t2.toFixed(2)}`);
  await page.screenshot({ path: new URL(`k2d-card-${kind}-${vw.w}.png`, SHOTS).pathname });

  // なおす → 安全な絵に切り替わる
  await page.click("#btn-fix");
  const fx = await page.evaluate(() => {
    const g = document.querySelector('.hz[data-hz="bookshelf"]');
    const disp = (sel) => getComputedStyle(g.querySelector(sel)).display;
    return { fixed: g.classList.contains("is-fixed"), safe: disp(".v-safe"), danger: disp(".v-danger"), badge: document.querySelector('[data-mark="bookshelf"]').classList.contains("is-safe"), dots: document.querySelectorAll(".prog-dot.is-done").length, num: document.getElementById("prog-num").textContent, ph: window.__k2d.phase };
  });
  R.ok(`${name} なおす：絵が対策後に切り替わり（危ない絵は消える）、緑のチェック・進み 1/6`, fx.fixed && fx.safe !== "none" && fx.danger === "none" && fx.badge && fx.dots === 1 && fx.num === "1/6" && fx.ph === "play", JSON.stringify(fx));

  // もう一度タップ → 「もう安心」／進みのアイコンで見返す
  await tapHazard(page, "bookshelf");
  R.ok(`${name} なおした所をタップ：「もう安心」で、もう一度数えない`, await page.evaluate(() => window.__k2d.fixed.length === 1 && window.__k2d.phase === "play" && /安心/.test(document.getElementById("toast").textContent)));
  await page.click('.prog-dot.is-done[data-id="bookshelf"]');
  const rvw = await page.evaluate(() => ({ open: !document.getElementById("sheet").hidden, rev: document.getElementById("sheet").classList.contains("is-review"), label: document.getElementById("btn-fix").textContent }));
  await page.click("#btn-fix");
  R.ok(`${name} 進みのアイコン：カードを見返して「とじる」`, rvw.open && rvw.rev && rvw.label.includes("とじる") && (await page.evaluate(() => document.getElementById("sheet").hidden && window.__k2d.fixed.length === 1)));

  if (kind === "pc" && vw.w === 1440) {
    // ---- 時間切れ → じしんがきた → 1タップでやり直し ----
    await page.evaluate(() => window.__k2d.setTime(0.2));
    await waitPhase(page, "quake");
    const qk = await page.evaluate(() => ({ shake: document.getElementById("scene-inner").classList.contains("is-shake-l"), banner: document.getElementById("banner").textContent }));
    await page.waitForTimeout(500);
    const falls = await page.evaluate(() => [...document.querySelectorAll(".hz.is-fall")].map((e) => e.dataset.hz));
    R.ok("時間切れ：大きな揺れ・「じしんがきた！」・対策していない所が倒れる（なおした本棚は倒れない）", qk.shake && qk.banner.includes("じしん") && falls.length >= 1 && !falls.includes("bookshelf"), JSON.stringify({ qk, falls }));
    await waitPhase(page, "fail", 20000);
    await page.waitForTimeout(300);
    d = await common(page);
    checkCommon(`${name} 結果（じしんがきた）`, d);
    const fr = await page.evaluate(() => ({ ng: document.querySelectorAll(".tile.is-ng").length, ok: document.querySelectorAll(".tile.is-ok").length, sub: document.getElementById("result-sub").textContent }));
    R.ok("結果（じしんがきた）：なおした1つは緑、残り5つは赤・「あと5こ」", fr.ok === 1 && fr.ng === 5 && fr.sub.includes("5"), JSON.stringify(fr));
    await page.screenshot({ path: new URL(`k2d-fail-${kind}-${vw.w}.png`, SHOTS).pathname });
    await page.click("#btn-retry");
    await waitPhase(page, "play");
    const rs = await page.evaluate(() => ({ f: window.__k2d.fixed.length, t: window.__k2d.timeLeft, fall: document.querySelectorAll(".hz.is-fall, .hz.is-fixed").length, marks: document.querySelectorAll(".found-mark").length }));
    R.ok("1タップでやり直し：時間・対策・絵がもとにもどる", rs.f === 0 && rs.t > 110 && rs.fall === 0 && rs.marks === 0, JSON.stringify(rs));
    await findAndFix(page, "bookshelf");
  }

  // ---- 残りをなおす → じしんテスト → クリア ----
  for (const id of ["tv", "window", "powerstrip", "table", "doorway"]) await findAndFix(page, id);
  await waitPhase(page, "quake");
  await page.waitForFunction(() => document.getElementById("banner").classList.contains("is-show") && /テスト/.test(document.getElementById("banner").textContent));
  const ct = await page.evaluate(() => ({ banner: document.getElementById("banner").textContent, safe: document.querySelectorAll(".hz.is-fixed").length }));
  R.ok(`${name} 6つなおす：「じしんテスト」（すべて安全な絵）`, ct.banner.includes("テスト") && ct.safe === 6, JSON.stringify(ct));
  await waitPhase(page, "clear", 20000);
  await page.waitForTimeout(400);
  d = await common(page);
  checkCommon(`${name} 結果（クリア）`, d);
  const cr = await page.evaluate(() => {
    const L = window.__lay;
    const c = document.querySelector(".result-card").getBoundingClientRect();
    return { ok: document.querySelectorAll(".tile.is-ok").length, stars: document.querySelectorAll(".star.is-on").length, in: c.top >= -0.5 && c.bottom <= innerHeight + 0.5, lh: L.lineHeights(".result-sub, .tile-name, .tile-fix"), ov: L.overlaps(["#btn-retry", "#btn-to-title", "#result-grid", "#result-stats", "#result-title", "#result-sub", ".result-top"]) };
  });
  R.ok(`${name} 結果（クリア）：6つ緑・ほし・カードが1画面・行間1.85以上・重なりなし`, cr.ok === 6 && cr.stars >= 1 && cr.in && cr.lh.every((x) => x >= 1.845) && cr.ov.length === 0, JSON.stringify(cr));
  await page.screenshot({ path: new URL(`k2d-clear-${kind}-${vw.w}.png`, SHOTS).pathname });
  await page.click("#btn-to-title");
  R.ok(`${name} 結果 → タイトルへ`, await page.evaluate(() => document.getElementById("screen-title").classList.contains("is-active")));

  R.ok(`${name}：コンソールのエラー・警告 0件`, page.__errors.length === 0, page.__errors.slice(0, 3).join(" / "));
  await page.context().close();
}

/* ---- 文言・操作の細部（PC 1280×720） ---- */
{
  const page = await newPage(browser, VIEWPORTS.pc1280);
  await page.addInitScript(INJECT);
  await page.goto(`${BASE}/index.html?speed=3`);
  await page.waitForFunction(() => !!window.__k2d);
  const tx = await page.evaluate(() => {
    const K = window.__k2d;
    const len = (s) => [...K.plain(s).replace(/[\s、。！？!?]/g, "")].length;
    return K.data.hazards.map((h) => ({ id: h.id, name: len(h.name), body: len(h.danger) + len(h.fix), hint: len(h.hint) }));
  });
  R.ok("文言：危険の名前12字以内・結論＋気づき40字以内・ヒント22字以内", tx.every((x) => x.name <= 12 && x.body <= 40 && x.hint <= 22), JSON.stringify(tx));
  const lbl = await page.evaluate(() => [...document.querySelectorAll(".btn")].map((b) => b.textContent.trim()).filter(Boolean));
  R.ok("文言：ボタンのラベル12字以内・ボタン内にルビなし", lbl.every((s) => [...s].length <= 12) && (await page.evaluate(() => document.querySelectorAll(".btn ruby").length === 0)), lbl.join(" / "));
  const h1 = await page.evaluate(() => window.__k2d.plain(document.querySelector(".title-main").textContent).replace(/[^\S]/g, ""));
  const heads = await page.evaluate(() => [document.querySelector(".title-main"), document.querySelector(".title-sub")].map((e) => { const c = e.cloneNode(true); c.querySelectorAll("rt, rp").forEach((x) => x.remove()); return c.textContent.trim(); }));
  R.ok("文言：タイトルの見出し22字以内", heads.every((h) => [...h].length <= 22), heads.join(" / "));
  // 3D シリーズへの導線（壊さない）
  const links = await page.evaluate(() => ["3d.html", "tsugakuro.html", "hoikushitsu.html", "hinan.html"].map((f) => { const a = document.querySelector(`a[href="${f}"]`); return a && a.getBoundingClientRect().height > 0 ? f : null; }));
  R.ok("3Dシリーズ（おうち編・通学路編・保育室編・完全避難チャレンジ）へのリンクが見える", links.every(Boolean), links.join(","));
  // ページ内から順に取得（Node の fetch を並列に使うと簡易サーバーとの間で不安定になることがある）
  const res = await page.evaluate(async (files) => {
    const out = [];
    for (const f of files) { const r = await fetch(f, { cache: "no-store" }); await r.arrayBuffer(); out.push(r.status); }
    return out;
  }, ["3d.html", "tsugakuro.html", "hoikushitsu.html", "hinan.html", "style.css?v=20261208", "app.js?v=20261208", "scene2d.js?v=20261208", "data/stages.js?v=20261208"]);
  R.ok("リンク先・2D版の資源が読み込める（すべて 200）", res.every((s) => s === 200), res.join(","));
  const ver = await page.evaluate(() => [...document.querySelectorAll("script[src], link[rel=stylesheet][href]")].map((e) => e.getAttribute("src") || e.getAttribute("href")).filter((u) => !/^https?:/.test(u)));
  R.ok("キャッシュ対策：2D版の CSS・JS はすべて ?v= 付き", ver.length === 4 && ver.every((u) => u.includes("?v=20261208")), ver.join(", "));

  // 音の ON/OFF（SVG アイコンで切り替わり、保存される）
  await page.click("#btn-start");
  await waitPhase(page, "play");
  await page.click("#btn-sound");
  const snd = await page.evaluate(() => ({ p: document.getElementById("btn-sound").getAttribute("aria-pressed"), ls: localStorage.getItem("kiken2d-sound"), svg: !!document.querySelector("#btn-sound svg") }));
  R.ok("効果音 OFF：アイコンが変わり保存される", snd.p === "false" && snd.ls === "0" && snd.svg, JSON.stringify(snd));
  // 当たり判定のふち（指でのタップ用に少し広い）
  const edge = await page.evaluate(() => { const a = window.__k2d.data.hazards.find((h) => h.id === "powerstrip").areas[0]; return window.__k2d.pointAt(a.x + a.w + 2, a.y + a.h / 2); });
  await page.mouse.click(edge.x, edge.y);
  R.ok("当たり判定：ふちの少し外でも反応する", await page.evaluate(() => ["reveal", "card"].includes(window.__k2d.phase)));
  await waitPhase(page, "card");
  // Enter キーでなおす
  await page.keyboard.press("Enter");
  R.ok("キーボード：Enter でなおす", await page.evaluate(() => window.__k2d.fixed.includes("powerstrip")));
  // 揺れのパーティクル
  await tapHazard(page, "window");
  await page.waitForTimeout(120);
  R.ok("演出：発見時にガラス片などのパーティクルが出る", (await page.evaluate(() => window.__k2d.particles)) > 0);
  await waitPhase(page, "card");
  await page.click("#btn-fix");
  // もどる → タイトル → スタートで最初から
  await page.click("#btn-back");
  R.ok("もどる：タイトルへ", await page.evaluate(() => document.getElementById("screen-title").classList.contains("is-active") && window.__k2d.phase === "title"));
  await page.click("#btn-start");
  R.ok("タイトル → スタート：最初から（0/6）", await page.evaluate(() => window.__k2d.fixed.length === 0 && document.getElementById("prog-num").textContent === "0/6"));
  // タッチ操作：画面のタップで発見できる（iPad）
  R.ok("PC 1280×720 細部：コンソールのエラー・警告 0件", page.__errors.length === 0, page.__errors.slice(0, 3).join(" / "));
  await page.context().close();
}
{
  const page = await newPage(browser, VIEWPORTS.ipadP);
  await page.goto(`${BASE}/index.html?speed=3`);
  await page.waitForFunction(() => !!window.__k2d);
  await page.tap("#btn-start");
  await waitPhase(page, "play");
  // 指で横にスライド（スライドの案内が消える）してからタップ
  await page.waitForTimeout(800);
  await page.evaluate(() => { document.getElementById("stage").scrollLeft += 80; });
  await page.waitForTimeout(100);
  const q = await page.evaluate(() => window.__k2d.pointOf("doorway"));
  await page.touchscreen.tap(q.x, q.y);
  R.ok("iPad縦：横にスライドした先の危険をタップで発見できる", await page.evaluate(() => ["reveal", "card"].includes(window.__k2d.phase)));
  await waitPhase(page, "card");
  await page.tap("#btn-fix");
  R.ok("iPad縦：タップでなおせる", await page.evaluate(() => window.__k2d.fixed.includes("doorway")));
  R.ok("iPad縦：スライドの案内はスライドしたら消える", await page.evaluate(() => document.getElementById("pan-hint").hidden));
  R.ok("iPad縦：コンソールのエラー・警告 0件", page.__errors.length === 0, page.__errors.slice(0, 3).join(" / "));
  await page.context().close();
}

await browser.close();
stopServer();
const sum = R.summary();
fs.writeFileSync(new URL("./out/kiken2d.json", import.meta.url), JSON.stringify(sum, null, 2));
process.exitCode = sum.failed ? 1 : 0;
