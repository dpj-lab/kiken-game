/* =========================================================
 * 保育所72時間シミュレーション（試作版・bcp72.html）の検証
 *  受講者は判断を選ばない。見取り図の上で子ども・職員・保護者が動き、出来事で自動的に止まる。
 *  - 投影用の画面サイズ（PC 1920×1080・1440×900・1280×720、iPad 横 1024×768・1180×820。1280×720 と 1024×768 はふりがな ON でも）：
 *    はじめに・再生中・すべての出来事のカード・ふりかえりで、縦スクロールなし／はみ出しなし
 *    ボタンの高さ 40〜64px（カードの「とじる」は 34px 以上）・角丸24px以下・SVG 48px 以下（width/height 属性つき）
 *    出来事のカードが、その出来事の場所（光らせる部屋）と重ならない
 *  - iPad 縦・iPhone 縦：横にはみ出さない
 *  - 計算：残る子どもの数（85→18:00に30）、備蓄が0以上、おむつ・簡易トイレが尽きる出来事（水は子ども1.5L・大人3Lでもつ）、尽きたら区へ要請（72時間は届かない）、保育士不足、時刻順
 *  - 再生：はじめると「地震発生」で止まる → 続けると動き、「園庭へ避難」で自動的に止まる（子どもが歩いている）
 *    次へ・前へ・時間軸のクリック・速さ・「出来事で止める」を外すと止まらない・72時間でふりかえり（時刻順）・最初から
 *    夜は暗くなる／どの時刻へ飛んでも数字が計算と同じ
 *  - ふりがな：初期値 OFF（rt の高さ 0）／ON で表示・保存・行間 1.85 以上
 *  - 自分の園の数字：入力画面の収まり、空欄は教材の数字、範囲外・数字以外は保存しない、入れた数字が子ども・職員・備蓄・出来事の文言・
 *    ふりかえりに反映される、教材の数字に戻す、壊れた保存値は使わない、最大の人数でも動く
 *  - 絵文字なし・?v= がそろっている・コンソールのエラー・警告 0件
 *   node tests/e2e/bcp72.mjs
 * ========================================================= */
import fs from "node:fs";
import { launch, newPage, startServer, stopServer, reporter, BASE, VIEWPORTS, devices } from "./helpers.mjs";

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
  const btns = [...root.querySelectorAll("button")].filter(vis).filter((b) => !b.classList.contains("furi-toggle")).map((b) => {
    const r = b.getBoundingClientRect(), s = getComputedStyle(b);
    return { id: b.id || b.className, h: r.height, rad: parseFloat(s.borderTopLeftRadius), small: b.classList.contains("co-close"), round: b.classList.contains("co-close"), clip: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1 };
  });
  const clipped = [...root.querySelectorAll(".row, .callout, .co-body, .co-point, .bar")].filter(vis).filter((el) => getComputedStyle(el).overflow !== "auto" && el.scrollHeight > el.clientHeight + 2).map((el) => el.id || el.className);
  const cards = [...root.querySelectorAll(".callout")].filter(vis).map((el) => el.scrollHeight > el.clientHeight + 2);
  return { scrollY: document.documentElement.scrollHeight - H, scrollX: document.documentElement.scrollWidth - W, out, svgs, btns, clipped, cardScroll: cards.some(Boolean) };
};

async function layoutChecks(page, name, label, root = "body") {
  const c = await page.evaluate(CHECK, root);
  R.ok(`${name} ${label}：縦スクロールなし`, c.scrollY <= 0, `${c.scrollY}px`);
  R.ok(`${name} ${label}：横スクロールなし`, c.scrollX <= 0, `${c.scrollX}px`);
  R.ok(`${name} ${label}：画面外にはみ出さない`, c.out.length === 0, c.out.slice(0, 4).join(" / "));
  R.ok(`${name} ${label}：文字が枠からはみ出さない`, c.clipped.length === 0 && !c.cardScroll, c.clipped.slice(0, 4).join(" / "));
  const badSvg = c.svgs.filter((s) => s.w > 48 || s.h > 48 || !s.attr);
  R.ok(`${name} ${label}：SVG は 48px 以下で width/height 属性つき`, badSvg.length === 0, JSON.stringify(badSvg.slice(0, 2)));
  const badBtn = c.btns.filter((b) => b.h < (b.small ? 34 : 40) || b.h > 64 || (!b.round && b.rad > 24) || b.clip);
  R.ok(`${name} ${label}：ボタンの高さ・角丸・はみ出し`, badBtn.length === 0, JSON.stringify(badBtn.slice(0, 2)));
}

await startServer();
const browser = await launch();

/* ---------- 1. 画面サイズごとの収まり・カードの位置 ---------- */
for (const [name, vp, furi] of FIT) {
  const page = await newPage(browser, vp);
  if (furi) await page.addInitScript(() => localStorage.setItem("kiken3d-furi", "1"));
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  await layoutChecks(page, name, "はじめに");
  await page.click("#btn-settings");
  await page.waitForFunction(() => window.__bcp.state.view === "settings");
  await layoutChecks(page, name, "自分の園の数字", "#settings-screen");
  await page.click("#st-cancel");
  R.ok(`${name}：自分の園の数字「もどる」ではじめの画面へ`, await page.evaluate(() => window.__bcp.state.view === "intro" && document.getElementById("settings-screen").hidden));
  await page.click("#btn-start");
  await page.waitForFunction(() => window.__bcp.state.shown === 0 && !document.getElementById("callout").hidden);
  // 立体の見取り図：1階・2階の箱と敷地が canvas の中に収まり、凡例が建物・敷地にかぶらない
  await page.waitForTimeout(100);
  const lay = await page.evaluate(() => window.__bcp.layout());
  const inside = (b) => b.left >= lay.map.left - 1 && b.right <= lay.map.right + 1 && b.top >= lay.map.top - 1 && b.bottom <= lay.map.bottom + 1;
  const hits = (p, q) => !(p.right <= q.left || p.left >= q.right || p.bottom <= q.top || p.top >= q.bottom);
  R.ok(`${name}：見取り図の1階・2階・敷地が画面に収まり、凡例が重ならない`, inside(lay.b1) && inside(lay.b2) && inside(lay.ground) && lay.legend && ![lay.b1, lay.b2, lay.ground].some((b) => hits(lay.legend, b)), JSON.stringify(lay));
  { const r = (lay.b1.right - lay.b1.left) / (lay.map.right - lay.map.left); R.ok(`${name}：1階の箱が大きく描かれる（見取り図の幅の57%以上）`, r >= 0.57, r.toFixed(3)); }
  { const o = await page.evaluate(() => { const q = document.querySelector(".panel"); return getComputedStyle(q).overflowY === "visible" || q.scrollHeight - q.clientHeight; });
    R.ok(`${name}：右の数字のパネルがスクロールなしで収まる（「数字の根拠」まで見える）`, o === true || o <= 1, String(o)); }
  R.ok(`${name}：2階は1階の右上に描く`, lay.b2.left > lay.b1.left && lay.b2.top < lay.b1.top, JSON.stringify([lay.b1, lay.b2]));
  const n = await page.evaluate(() => window.__bcp.events.length);
  const overlap = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) await page.click("#btn-next");
    await page.waitForFunction((i) => window.__bcp.state.shown === i, i);
    if (i === 0 || i === Math.floor(n / 2) || i === n - 1) await layoutChecks(page, name, `出来事${i + 1}`);
    const o = await page.evaluate(() => {
      const B = window.__bcp, e = B.events[B.state.shown], p = B.placeRect(e.at), c = document.getElementById("callout").getBoundingClientRect();
      const hit = p && !(c.right < p.left || c.left > p.right || c.bottom < p.top || c.top > p.bottom);
      return hit ? e.title : null;
    });
    if (o) overlap.push(o);
    if (!furi && name === "PC 1280×720" && [0, 6, 10, 11].includes(i)) await page.screenshot({ path: new URL(`bcp72-${vp.width}-ev${i + 1}.png`, SHOTS).pathname });
  }
  R.ok(`${name}：出来事のカードが、その場所と重ならない（${n}件）`, overlap.length === 0, overlap.join(" / "));
  // ふりかえり
  await page.click("#co-result");
  await page.waitForFunction(() => window.__bcp.state.view === "result");
  await layoutChecks(page, name, "ふりかえり", "#result-screen");
  R.ok(`${name}：エラー・警告 0件`, page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));
  await page.context().close();
}

/* ---------- 2. 縦長の画面（横にはみ出さない） ---------- */
for (const [name, vp, dev] of NARROW) {
  const page = dev ? await newPage(browser, null, { device: dev }) : await newPage(browser, vp);
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  await page.click("#btn-settings");
  const st = await page.evaluate(CHECK, "#settings-screen");
  const inFont = await page.evaluate(() => [...document.querySelectorAll("#st-form input")].map((i) => parseFloat(getComputedStyle(i).fontSize)));
  const stX = await page.evaluate(() => [...document.querySelectorAll("#settings-screen *")].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }).map((el) => el.id || el.className));
  R.ok(`${name}：自分の園の数字：横にはみ出さない・ボタン（縦はカードの中でスクロール）`, st.scrollX <= 0 && stX.length === 0 && st.btns.every((b) => b.h >= (b.small ? 34 : 40) && !b.clip), JSON.stringify(stX.slice(0, 3)));
  R.ok(`${name}：自分の園の数字：入力欄の文字 16px 以上（iPhone で拡大されない）`, inFont.length === 15 && inFont.every((f) => f >= 16), inFont.join(","));
  await page.keyboard.press("Escape");
  R.ok(`${name}：自分の園の数字：Esc でとじる`, await page.evaluate(() => window.__bcp.state.view === "intro"));
  await page.click("#btn-start");
  const c = await page.evaluate(CHECK, "body");
  R.ok(`${name}：横スクロールなし`, c.scrollX <= 0, `${c.scrollX}px`);
  const wide = await page.evaluate(() => [...document.querySelectorAll(".bar *, .main, .map-wrap, #map, .panel")].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1; }).map((el) => el.id || el.className));
  R.ok(`${name}：上のボタン・見取り図・数字が画面の幅に収まる`, wide.length === 0, JSON.stringify(wide.slice(0, 4)));
  const badBtn = c.btns.filter((b) => b.h < (b.small ? 34 : 40) || b.clip);
  R.ok(`${name}：ボタンの高さ・はみ出し`, badBtn.length === 0, JSON.stringify(badBtn.slice(0, 2)));
  R.ok(`${name}：エラー・警告 0件`, page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));
  await page.context().close();
}

/* ---------- 3. 計算・再生・操作・ふりがな ---------- */
{
  const page = await newPage(browser, VIEWPORTS.pc1280);
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);

  const m = await page.evaluate(() => {
    const B = window.__bcp, M = B.model;
    const kidsAt = (h) => M.kidsByAge(h).reduce((a, b) => a + b, 0);
    let bad = 0;
    for (let h = 0; h <= 72; h += 0.25) {
      const s = M.stockAt(h);
      for (const v of Object.values(s)) if (!(Number.isFinite(v.left) && v.left >= 0)) bad++;
      const st = M.staffAt(h);
      if (!(st.care >= 0 && st.need >= 0 && st.onsite >= st.care)) bad++;
    }
    const ev = B.events;
    return {
      bad, k0: kidsAt(0), k75: kidsAt(7.5), k72: kidsAt(72),
      sorted: ev.every((e, i) => i === 0 || ev[i - 1].h <= e.h),
      keys: ev.filter((e) => e.key).map((e) => e.key),
      supply: ev.filter((e) => e.kind === "supply").every((e) => e.request && ev.some((x) => x.key === e.request && x.h < e.h)) && ev.filter((e) => e.request).length >= 2, noArrive: !ev.some((e) => /届いた/.test(e.title)) && Object.values(B.model.SIM.series).every((a) => a.every((v, i) => i === 0 || v <= a[i - 1] + 1e-6)), last: ev[ev.length - 1].h, first: ev[0].title,
      shortage: B.shortages.length,
      clock: [M.clockOf(0), M.clockOf(28.5), M.clockOf(72)],
    };
  });
  R.ok("72時間のどの時刻でも、備蓄と人数が正しい範囲", m.bad === 0, `${m.bad}`);
  R.ok("子ども：はじめ85名・18:00に30名・72時間後に0名", m.k0 === 85 && m.k75 === 30 && m.k72 === 0, `${m.k0}/${m.k75}/${m.k72}`);
  R.ok("出来事が時刻順", m.sorted);
  R.ok("おむつ・水・簡易トイレが尽きる出来事がある（水150Lは、子ども1.5L・大人3Lでは72時間もたない）", ["diaper", "water", "toilet"].every((k) => m.keys.includes(k)), m.keys.join(","));
  R.ok("なくなったら区へ要請する出来事がある（なくなった後に）・保育士不足の出来事がある", m.supply && m.keys.includes("staff") && m.shortage >= 1);
  R.ok("72時間のあいだ支援物資は届かない（備蓄は増えない）", m.noArrive);
  R.ok("最初は地震発生、最後は72時間", m.first === "地震発生" && m.last === 72);
  R.ok("時刻の表示", m.clock.join("|") === "1日目 10:30|2日目 15:00|4日目 10:30", m.clock.join("|"));

  // ふりがな：初期値 OFF
  const furiOff = await page.evaluate(() => ({ on: document.documentElement.classList.contains("furi-on"), rt: [...document.querySelectorAll("rt")].map((r) => r.getBoundingClientRect().height), n: document.querySelectorAll("rt").length }));
  R.ok("ふりがな：初期値 OFF で rt の高さ 0", !furiOff.on && furiOff.n > 0 && furiOff.rt.every((h) => h === 0), `rt ${furiOff.n}`);

  // 再生
  await page.click("#btn-start");
  await page.waitForFunction(() => window.__bcp.state.shown === 0);
  R.ok("はじめると「地震発生」のカードで止まっている", await page.evaluate(() => !window.__bcp.state.playing && window.__bcp.state.h === 0 && document.getElementById("co-title").textContent === "地震発生"));
  await page.click("#co-go");
  try { await page.waitForFunction(() => window.__bcp.state.shown === 1, null, { timeout: 60000 }); }
  catch (e) { console.log("DBG", await page.evaluate(() => JSON.stringify({ s: window.__bcp.state, co: document.getElementById("callout").hidden, vis: document.visibilityState, t: document.getElementById("co-title").textContent }))); throw e; }
  const evac = await page.evaluate(() => ({ s: window.__bcp.state, a: window.__bcp.agents(), t: document.getElementById("co-title").textContent }));
  R.ok("続けると動き出し、「園庭へ避難」で自動的に止まる", !evac.s.playing && Math.abs(evac.s.h - 0.05) < 1e-6 && evac.t === "園庭へ避難", JSON.stringify(evac.s));
  R.ok("避難のとき、子どもと職員が歩いている", evac.a.moving >= 30, JSON.stringify(evac.a));
  await page.screenshot({ path: new URL("bcp72-evac.png", SHOTS).pathname });

  // 次へ・前へ（キーボード）
  await page.keyboard.press("ArrowRight");
  R.ok("→ で次の出来事へ", await page.evaluate(() => window.__bcp.state.shown === 2));
  await page.keyboard.press("ArrowLeft");
  R.ok("← で前の出来事へ", await page.evaluate(() => window.__bcp.state.shown === 1));
  await page.keyboard.press("4");
  R.ok("4 で速さ ×4", await page.evaluate(() => window.__bcp.state.speed === 4 && document.querySelector('.spd[data-speed="4"]').getAttribute("aria-pressed") === "true"));
  await page.keyboard.press(" ");
  R.ok("スペースで再生", await page.evaluate(() => window.__bcp.state.playing && document.getElementById("callout").hidden));
  await page.waitForFunction(() => !window.__bcp.state.playing, null, { timeout: 30000 });
  R.ok("次の出来事で自動的に止まる", await page.evaluate(() => window.__bcp.state.shown === 2));

  // どこへ飛んでも数字が計算と同じ
  const same = await page.evaluate(() => {
    const B = window.__bcp; B.seek(30);
    const s = B.model.stockAt(30);
    return Number(document.getElementById("v-water").textContent) === Math.round(s.water.left) && Number(document.getElementById("v-kids").textContent) === B.model.kidsByAge(30).reduce((a, b) => a + b, 0);
  });
  R.ok("2日目16:30へ飛ぶと、数字が計算と同じ", same);
  R.ok("夜は暗くなる（停電）", await page.evaluate(() => { window.__bcp.seek(12); return document.getElementById("daynight").textContent.startsWith("夜"); }));

  // 時間軸のクリック：出来事の印の上なら、その出来事のカード
  const supplyIdx = await page.evaluate(() => window.__bcp.events.findIndex((e) => e.kind === "supply"));
  const pt = await page.evaluate((i) => {
    const c = document.getElementById("timeline").getBoundingClientRect(), e = window.__bcp.events[i];
    return { x: c.left + 14 + (e.h / 72) * (c.width - 28), y: c.top + c.height * 0.58 };
  }, supplyIdx);
  await page.mouse.click(pt.x, pt.y);
  R.ok("時間軸の印をクリックすると、その出来事へ", await page.evaluate((i) => window.__bcp.state.shown === i && !document.getElementById("callout").hidden, supplyIdx));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: new URL("bcp72-supply.png", SHOTS).pathname });
  R.ok("要請：カードに「要請」と出る", await page.evaluate(() => document.getElementById("co-kind").textContent === "要請" && document.getElementById("co-title").textContent.includes("要請")));

  // 「出来事で止める」を外すと止まらない
  await page.click("#auto-stop");

  // 数字が大きい（講義で遠くからも読める）
  const big = await page.evaluate(() => ["v-kids", "v-care", "v-staff", "v-water", "v-diaper"].map((id) => parseFloat(getComputedStyle(document.getElementById(id)).fontSize)));
  R.ok("いまの数字（子ども・保育士・職員・水・おむつ）が 32px 以上", big.every((v) => v >= 32), big.join(","));

  // お迎え：保護者が部屋まで迎えに来てから、手をつないで一緒に帰る（子どもは1人で歩かない）
  const omukae = async (h0, n) => {
    await page.evaluate((h0) => { window.__bcp.pause(); window.__bcp.seek(h0); window.__bcp.setSpeed(2); window.__bcp.play(); }, h0);
    const bad = []; let together = 0, waiting = 0;
    for (let i = 0; i < n; i++) {
      await page.waitForTimeout(400);
      for (const q of await page.evaluate(() => window.__bcp.pairs())) {
        if (q.state === "alone") bad.push("1人で歩く");
        if (q.state === "waiting" && q.moving) bad.push("待つ子が動く");
        if (q.state === "together") { together++; if (q.dist > 2.2) bad.push(q.dist.toFixed(2)); }
        if (q.state === "waiting") waiting++;
      }
    }
    await page.evaluate(() => window.__bcp.pause());
    return { bad, together, waiting };
  };
  const om1 = await omukae(7.2, 14);
  R.ok("お迎え：子どもはその場で待ち、保護者が来てから手をつないで一緒に帰る", om1.together > 0 && om1.waiting > 0 && om1.bad.length === 0, `一緒 ${om1.together}・待つ ${om1.waiting}・NG ${om1.bad.slice(0, 3).join(",")}`);
  const om2 = await omukae(46.5, 14);
  R.ok("3日目の登園：保護者が部屋まで連れてくる（1人で来ない）", om2.together > 0 && om2.bad.length === 0, `一緒 ${om2.together}・NG ${om2.bad.slice(0, 3).join(",")}`);

  // 夜：眠っている職員・子どもは動かず、ふとんが重ならない
  await page.evaluate(() => { window.__bcp.pause(); window.__bcp.seek(13.4); window.__bcp.setSpeed(1); window.__bcp.play(); });
  await page.waitForTimeout(800);
  const s1 = await page.evaluate(() => window.__bcp.sleepers());
  await page.waitForTimeout(1500);
  const s2 = await page.evaluate(() => window.__bcp.sleepers());
  await page.evaluate(() => window.__bcp.pause());
  const still = s1.filter((a) => !a.moving).every((a) => s2.some((b) => b.kind === a.kind && Math.abs(b.x - a.x) < 1e-6 && Math.abs(b.y - a.y) < 1e-6));
  const staffBeds = s2.filter((a) => a.kind === "staff");
  const overlap = staffBeds.some((a, i) => staffBeds.some((b, j) => j > i && Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 1.5));
  R.ok("夜：眠っている人は動かない・職員のふとんが重ならない", s1.length >= 10 && still && !overlap, `眠る ${s1.length}・職員 ${staffBeds.length}`);

  // 立体の見取り図：避難のとき2階の子どもは階段を下りる（階段の途中にいる人がいる）。止まっている人は、いる部屋の階の高さにいる
  const autoOn = await page.evaluate(() => document.getElementById("auto-stop").checked);
  if (autoOn) await page.click("#auto-stop");
  await page.evaluate(() => { const B = window.__bcp; B.pause(); B.seek(0); B.setSpeed(1); B.play(); });
  let stairMax = 0, f2max = 0;
  for (let i = 0; i < 40 && stairMax < 5; i++) { const a = await page.evaluate(() => window.__bcp.agents()); stairMax = Math.max(stairMax, a.stairs); f2max = Math.max(f2max, a.floor2); await page.waitForTimeout(250); }
  await page.evaluate(() => window.__bcp.pause());
  R.ok("避難：2階の子どもが階段を下りる（階段の途中に人が見える）", stairMax >= 5 && f2max >= 20, `階段 ${stairMax}・2階 ${f2max}`);
  const floors = await page.evaluate(() => { const B = window.__bcp, out = []; for (const h of [0, 5, 13, 25, 47]) { B.seek(h); out.push(B.floorsOk()); } return out; });
  R.ok("止まっている人は、いる部屋の階（1階・2階）の高さにいる", floors.every(Boolean), floors.join(","));
  R.ok("階段は1階の中（廊下の奥）から上り、2階の廊下の端に着く", await page.evaluate(() => window.__bcp.stairInside()));
  // 園庭に避難している間（〜11:30ごろ）は、お迎えの保護者が来ない・子どもはみんな園庭
  const yardOnly = await page.evaluate(() => {
    const B = window.__bcp, out = [];
    for (let h = 0; h <= 1.0001; h += 0.1) { B.seek(h); const p = B.people(); out.push({ h: +h.toFixed(1), parents: p.filter((a) => a.kind === "parent").length, kidsOut: h >= 0.3 ? p.filter((a) => a.kind === "kid" && a.place !== "yard").length : 0 }); }
    return out;
  });
  R.ok("園庭に避難している間は、お迎えの保護者がいない・子どもは全員園庭", yardOnly.every((e) => e.parents === 0 && e.kidsOut === 0), JSON.stringify(yardOnly.filter((e) => e.parents || e.kidsOut)));
  // お迎え：子どもが部屋で保護者を長く待たない（×4 で 0.9〜6時間を再生）
  await page.evaluate(() => { const B = window.__bcp; B.seek(0.9); B.setSpeed(4); B.play(); });
  const pick = await page.evaluate(async () => {
    const B = window.__bcp, since = new Map(); let max = 0, n = 0, yard = 0;
    while (B.state.h < 6) {
      const now = performance.now();
      for (const a of B.people()) {
        if (a.kind !== "kid") continue;
        if (B.state.h > 1.3 && a.place === "yard") yard++;
        if (a.waiting) { if (!since.has(a.id)) { since.set(a.id, now); n++; } max = Math.max(max, (now - since.get(a.id)) / 1000); } else since.delete(a.id);
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    B.pause();
    return { max: +max.toFixed(1), n, yard };
  });
  R.ok("お迎え：子どもが保護者を待つのは短い（実時間4秒以内）・避難のあとに園庭へ戻る子はいない", pick.n >= 20 && pick.max <= 4 && pick.yard === 0, JSON.stringify(pick));
  await page.evaluate(() => window.__bcp.setSpeed(1));
  if (autoOn) await page.click("#auto-stop");

  // 2階：点検のあと2部屋（4歳・5歳）を使い、窓ガラスが割れた3歳の部屋と遊戯室は使わない。夜は全員ホール
  const f2 = await page.evaluate(() => {
    const B = window.__bcp;
    return { before: B.kidsIn(1.2), day: B.kidsIn(5), night: B.kidsIn(13), day2: B.kidsIn(25), closed: B.floor2.closed };
  });
  R.ok("2階：点検の前は使わない", !f2.before.r3 && !f2.before.r4 && !f2.before.r5 && !f2.before.play2, JSON.stringify(f2.before));
  R.ok("2階：点検のあと4歳・5歳の部屋を使い、3歳の部屋（窓ガラス）と遊戯室は空", f2.day.r4 > 0 && f2.day.r5 > 0 && !f2.day.r3 && !f2.day.play2 && f2.closed.r3 === "窓ガラスが割れた", JSON.stringify(f2.day));
  R.ok("2階：夜は全員1階のホール、2日目の昼はまた2階へ", !f2.night.r4 && !f2.night.r5 && f2.night.hall > 0 && (f2.day2.r4 || 0) + (f2.day2.r5 || 0) > 0, `${JSON.stringify(f2.night)} ${JSON.stringify(f2.day2)}`);
  R.ok("出来事：2階の点検（窓ガラス）がある", await page.evaluate(() => window.__bcp.events.some((e) => e.title.startsWith("2階を点検") && e.body.includes("窓ガラスが割れ"))));

  // 数字の根拠：法令・公的な目安（出典つき）と、教材の想定を分けて出す
  await page.click("#btn-basis");
  const bs = await page.evaluate(() => ({
    view: window.__bcp.state.view, shown: !document.getElementById("basis-screen").hidden,
    law: document.querySelectorAll("#bs-law li").length, lawLinks: [...document.querySelectorAll("#bs-law a")].map((a) => a.href),
    assume: document.querySelectorAll("#bs-assume li").length, text: document.getElementById("basis-screen").innerText,
    ratio: window.__bcp.model.needStaff([3, 6, 6, 15, 25, 0]),
  }));
  R.ok("数字の根拠：画面が開き、法令・公的な目安（出典つき）と教材の想定が分かれている", bs.view === "basis" && bs.shown && bs.law >= 4 && bs.lawLinks.length === bs.law && bs.lawLinks.every((u) => /^https?:\/\//.test(u)) && bs.assume >= 6, `${bs.law}/${bs.assume}`);
  R.ok("数字の根拠：配置基準（第33条）と、計算に使う比率が一致（0歳3・1〜2歳6・3歳15・4〜5歳25）", bs.text.includes("第33条") && bs.ratio === 5, String(bs.ratio));
  await page.keyboard.press("Escape");
  R.ok("数字の根拠：Esc で見取り図に戻る", await page.evaluate(() => window.__bcp.state.view === "play" && document.getElementById("basis-screen").hidden));

  await page.evaluate(() => { window.__bcp.seek(60); window.__bcp.setSpeed(4); window.__bcp.play(); });
  await page.waitForFunction(() => window.__bcp.state.h >= 72, null, { timeout: 60000 });
  R.ok("出来事で止めないときは、72時間まで進む", await page.evaluate(() => window.__bcp.state.h === 72 && !window.__bcp.state.playing));
  R.ok("72時間で「ふりかえりを見る」が出る", await page.evaluate(() => !document.getElementById("co-result").hidden));
  await page.click("#co-result");
  const rs = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("#rs-rows tr")].map((r) => r.querySelector("th").textContent);
    const toH = (t) => { const m = t.match(/(\d)日目 (\d+):(\d+)/); return (m[1] - 1) * 24 + Number(m[2]) + m[3] / 60; };
    return { n: rows.length, sorted: rows.every((t, i) => i === 0 || toH(rows[i - 1]) <= toH(t)), bad: document.querySelectorAll("#rs-rows tr.lv-bad").length };
  });
  R.ok("ふりかえり：足りなくなったものが時刻順に並ぶ", rs.n >= 5 && rs.sorted && rs.bad >= 2, JSON.stringify(rs));
  const need = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("#rs-need tr")].map((r) => [...r.children].map((c) => c.textContent));
    const n = window.__bcp.model.NEEDS;
    return { rows, n, req: document.querySelectorAll("#rs-rows tr.lv-req").length };
  });
  const consistent = need.n.every((x) => x.short === Math.max(0, x.need - x.have) && (x.short > 0) === (x.out !== null));
  const life = await page.evaluate(() => ({ t: document.getElementById("rs-life").textContent.replace(/,/g, ""), L: window.__bcp.model.LIFE }));
  R.ok("ふりかえり：生活用水（手洗い・洗面・片づけ）を別枠で、72時間の量とポリタンクの数", life.t.includes("別枠") && life.t.includes(`約${life.L.need}L`) && life.t.includes(`${life.L.tanks}個`) && life.L.perDay === 17, life.t.slice(0, 60));
  R.ok("ふりかえり：どれくらいあったらよかったか（5品目の備蓄・必要量・足りなかった分）", need.rows.length === 5 && consistent && need.rows.some((r) => r[3].startsWith("あと")) && need.req >= 2, JSON.stringify(need.n.map((x) => `${x.label}${x.have}/${x.need}`)));
  await page.screenshot({ path: new URL("bcp72-result.png", SHOTS).pathname });
  await page.click("#rs-again");
  R.ok("最初から", await page.evaluate(() => window.__bcp.state.h === 0 && window.__bcp.state.shown === 0 && window.__bcp.state.view === "play"));

  // ふりがな ON
  await page.click(".bar .furi-toggle");
  const furiOn = await page.evaluate(() => {
    const p = document.getElementById("co-body");
    return { on: document.documentElement.classList.contains("furi-on"), rt: Math.max(...[...p.querySelectorAll("rt")].map((r) => r.getBoundingClientRect().height)), saved: localStorage.getItem("kiken3d-furi"), lh: parseFloat(getComputedStyle(p).lineHeight) / parseFloat(getComputedStyle(p).fontSize), btnRt: [...document.querySelectorAll(".btn rt")].length };
  });
  R.ok("ふりがな：ON で表示・保存", furiOn.on && furiOn.rt > 0 && furiOn.saved === "1", JSON.stringify(furiOn));
  R.ok("ふりがな：ON で本文の行間 1.85 以上・ボタンにルビなし", furiOn.lh >= 1.85 && furiOn.btnRt === 0, furiOn.lh.toFixed(2));

  // 絵文字なし・?v=
  const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B55}\u{FE0F}]/u;
  const files = ["bcp72.html", "sim/bcp72/sim.js", "sim/bcp72/model.js", "sim/bcp72/data.js"].map((f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"));
  R.ok("絵文字なし", files.every((t) => !EMOJI.test(t)) && !(await page.evaluate((re) => new RegExp(re, "u").test(document.body.innerText), EMOJI.source)));
  const own = new Set(files.join("\n").match(/(sim\.js|model\.js|data\.js)\?v=\d+/g).map((s) => s.split("?")[1]));
  R.ok("このページのモジュールの ?v= がそろっている", own.size === 1, [...own].join(","));
  R.ok("検索に出さない（noindex）", files[0].includes('name="robots" content="noindex'));
  R.ok("エラー・警告 0件", page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));
  await page.context().close();
}

/* ---------- 4. 自分の園の数字 ---------- */
{
  const page = await newPage(browser, VIEWPORTS.pc1280);
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  const def = await page.evaluate(() => ({ custom: window.__bcp.settings.CUSTOM, kids: document.getElementById("f-kids").textContent, n: window.__bcp.events.length }));
  R.ok("入力なし：教材の数字（85名）で計算する", !def.custom && def.kids === "85名");

  // 範囲外・数字以外は保存しない
  await page.click("#btn-settings");
  const ph = await page.evaluate(() => [...document.querySelectorAll("#st-form input")].map((i) => i.placeholder));
  R.ok("入力欄のうすい字が教材の数字", ph.join(",") === "プレップ保育園,8,14,14,16,16,17,16,7,150,300,36,6,100,300", ph.join(","));
  await page.fill("#st-water", "abc");
  await page.fill("#st-k3", "99");
  await page.click("#st-apply");
  const err = await page.evaluate(() => ({ view: window.__bcp.state.view, inv: document.querySelectorAll('#st-form [aria-invalid="true"]').length, msg: document.getElementById("st-error").hidden, saved: localStorage.getItem("bcp72-settings-v1") }));
  R.ok("数字以外・範囲外：保存せず、2か所を赤く示す", err.view === "settings" && err.inv === 2 && !err.msg && err.saved === null, JSON.stringify(err));

  // 入れた数字で計算し直す（空欄は教材の数字・全角数字も受け付ける）
  const IN = { name: "テスト保育園", k0: "3", k1: "6", k2: "９", k3: "10", k4: "", k5: "12", care: "10", other: "4", water: "1,000", food: "", diaper: "50", toilet: "100" };
  await page.fill("#st-water", ""); await page.fill("#st-k3", "");
  for (const [k, v] of Object.entries(IN)) await page.fill(`#st-${k}`, v);
  await Promise.all([page.waitForEvent("load"), page.click("#st-apply")]);
  await page.waitForFunction(() => window.__bcpReady === true);
  const c = await page.evaluate(() => {
    const B = window.__bcp, M = B.model, S = B.settings.CFG;
    const kidsAt = (h) => M.kidsByAge(h).reduce((a, b) => a + b, 0);
    const ev = B.events;
    const e75 = ev.find((e) => e.h === 7.5), e95 = ev.find((e) => e.h === 9.5);
    const st0 = M.staffAt(0.5);
    return {
      custom: B.settings.CUSTOM, S,
      name: [document.getElementById("eng-name").textContent, document.getElementById("bar-name").textContent],
      facts: [document.getElementById("f-kids").textContent, document.getElementById("f-staff").textContent, document.getElementById("f-staff-sub").textContent],
      stockLine: document.getElementById("intro-stock").textContent,
      k0: kidsAt(0), ages: M.kidsByAge(0), k75: kidsAt(7.5), k72: kidsAt(72), onsite0: st0.onsite, care0: st0.care,
      t75: e75 && e75.title, t95: e95 && e95.title, on95: M.staffAt(9.6).onsite,
      water: M.stockAt(0).water.left, needs: M.NEEDS.map((n) => [n.key, n.have, n.need, n.short]),
      textOk: ev.every((e) => typeof e.title === "string" && typeof e.body === "string" && !/undefined|NaN|=>/.test(e.title + e.body)),
      sorted: ev.every((e, i) => i === 0 || ev[i - 1].h <= e.h),
      basis: B.basis.find((b) => b.item === "園の規模").value,
      btn: document.getElementById("btn-settings-lbl").textContent,
    };
  });
  R.ok("入れた数字：園名がはじめの画面と上のバーに出る", c.custom && c.name.every((x) => x === "テスト保育園"), c.name.join("/"));
  R.ok("入れた数字：子ども（空欄の4歳は教材の16名）", c.ages.join(",") === "3,6,9,10,16,12" && c.k0 === 56 && c.facts[0] === "56名" && c.k72 === 0, `${c.ages} ${c.facts}`);
  R.ok("入れた数字：職員（保育士10名＋ほか4名）", c.onsite0 === 14 && c.care0 === 10 && c.facts[1] === "14名" && c.facts[2].includes("10名"), `${c.onsite0}/${c.care0}`);
  R.ok("入れた数字：備蓄（水1,000L・空欄の非常食は300食・ミルクは42回分）", c.water === 1000 && c.needs.find((n) => n[0] === "food")[1] === 300 && c.needs.find((n) => n[0] === "milk")[1] === 42 && c.stockLine.includes("飲料水 1000L") && c.stockLine.includes("おむつ 50枚"), c.stockLine);
  R.ok("入れた数字：出来事の文言の数字が計算と同じ（18:00の子ども・夜の職員）", c.t75 === `18:00 まだ${c.k75}名が園に` && c.t95 === `夜：${c.on95}名の職員で越す`, `${c.t75} / ${c.t95}`);
  R.ok("入れた数字：出来事の文言がこわれていない・時刻順", c.textOk && c.sorted);
  R.ok("入れた数字：数字の根拠に入れた園の規模", c.basis.includes("当日56名") && c.basis.includes("職員14名"), c.basis);
  R.ok("入れた数字：ボタンが「入れた数字を変える」に", c.btn === "入れた数字を変える");
  // 入力画面には保存した数字が入っている
  await page.click("#btn-settings");
  R.ok("入れた数字：もう一度開くと、保存した数字が入っている（空欄は空欄のまま）", await page.evaluate(() => document.getElementById("st-k0").value === "3" && document.getElementById("st-k2").value === "9" && document.getElementById("st-water").value === "1000" && document.getElementById("st-k4").value === "" && document.getElementById("st-food").value === ""));
  await page.click("#st-cancel");
  // ふりかえりに反映
  await page.click("#btn-start");
  await page.evaluate(() => { document.getElementById("auto-stop").click(); window.__bcp.seek(71.8); window.__bcp.setSpeed(4); window.__bcp.play(); });
  await page.waitForFunction(() => window.__bcp.state.h >= 72, null, { timeout: 60000 });
  await page.click("#co-result");
  const rsNeed = await page.evaluate(() => [...document.querySelectorAll("#rs-need tr")].map((r) => r.children[1].textContent));
  R.ok("入れた数字：ふりかえりの「園の備蓄」が入れた数字", rsNeed[0].replace(",", "").startsWith("1000") && rsNeed[3].startsWith("50"), rsNeed.join(" / "));
  await page.screenshot({ path: new URL("bcp72-custom-result.png", SHOTS).pathname });
  // 教材の数字に戻す
  await page.reload();
  await page.waitForFunction(() => window.__bcpReady === true);
  await page.click("#btn-settings");
  await Promise.all([page.waitForEvent("load"), page.click("#st-reset")]);
  await page.waitForFunction(() => window.__bcpReady === true);
  const back = await page.evaluate(() => ({ custom: window.__bcp.settings.CUSTOM, kids: document.getElementById("f-kids").textContent, saved: localStorage.getItem("bcp72-settings-v1"), name: document.getElementById("bar-name").textContent, n: window.__bcp.events.length }));
  R.ok("教材の数字に戻す：85名・プレップ保育園・保存を消す", !back.custom && back.kids === "85名" && back.saved === null && back.name === "プレップ保育園" && back.n === def.n, JSON.stringify(back));
  R.ok("自分の園の数字：エラー・警告 0件", page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));
  await page.context().close();
}
{
  // localStorage が使えない環境（埋め込み表示など）：URL の # で引き継ぐ
  const page = await newPage(browser, VIEWPORTS.pc1280);
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); });
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  await page.click("#btn-settings");
  await page.fill("#st-k0", "5");
  await Promise.all([page.waitForEvent("load"), page.click("#st-apply")]);
  await page.waitForFunction(() => window.__bcpReady === true);
  const h1 = await page.evaluate(() => ({ hash: location.hash.startsWith("#bcp72="), k0: window.__bcp.settings.CFG.k0 }));
  await page.click("#btn-settings");
  await Promise.all([page.waitForEvent("load"), page.click("#st-reset")]);
  await page.waitForFunction(() => window.__bcpReady === true);
  const h2 = await page.evaluate(() => ({ hash: location.hash, k0: window.__bcp.settings.CFG.k0 }));
  R.ok("localStorage が使えないとき：URL の # で入れた数字を引き継ぎ、戻すと消える", h1.hash && h1.k0 === 5 && h2.hash === "" && h2.k0 === 8, JSON.stringify([h1, h2]));
  await page.context().close();
}
{
  // 壊れた保存値は使わない（範囲外・文字は捨てて、ほかは使う）
  const page = await newPage(browser, VIEWPORTS.pc1280);
  await page.addInitScript(() => localStorage.setItem("bcp72-settings-v1", JSON.stringify({ k0: 999, water: "x", care: 12 })));
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  R.ok("壊れた保存値：範囲外・文字は使わず、正しい値だけ使う", await page.evaluate(() => { const S = window.__bcp.settings.CFG; return S.k0 === 8 && S.water === 150 && S.care === 12; }));
  await page.context().close();
}
// 部屋の名前と札が重ならない（iPad 以上の画面。72時間を1時間ごとに）
for (const [name, vp] of [["PC 1920×1080", { width: 1920, height: 1080 }], ["PC 1280×720", VIEWPORTS.pc1280], ["iPad横 1024×768", VIEWPORTS.ipadL], ["iPad縦 768×1024", { width: 768, height: 1024 }]]) {
  const page = await newPage(browser, vp);
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  await page.click("#btn-start");
  const bad = new Set();
  for (let h = 0; h <= 72; h += 1) {
    const L = await page.evaluate(async (h) => { const B = window.__bcp; B.seek(h); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return B.labels(); }, h);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], c = L[j];
      if (a.kind === "tag" && c.kind === "tag") continue;   // 札どうしは並べて置く
      if (Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 1) bad.add(`${a.s}×${c.s}`);
    }
  }
  R.ok(`${name}：部屋の名前と札が重ならない（72時間を1時間ごと）`, bad.size === 0, [...bad].join(" / "));
  await page.context().close();
}
{
  // 最大の人数・備蓄でも動く（ふとんが部屋からはみ出さない）
  const page = await newPage(browser, VIEWPORTS.pc1280);
  await page.addInitScript(() => localStorage.setItem("bcp72-settings-v1", JSON.stringify({ k0: 30, k1: 30, k2: 30, k3: 30, k4: 30, k5: 30, care: 40, other: 12, water: 5000, food: 10000, powder: 1000, liquid: 300, diaper: 5000, toilet: 10000 })));
  await page.goto(`${BASE}/bcp72.html`);
  await page.waitForFunction(() => window.__bcpReady === true);
  await page.click("#btn-start");
  const big = await page.evaluate(() => {
    const B = window.__bcp, M = B.model;
    let bad = 0;
    for (let h = 0; h <= 72; h += 0.5) { const s = M.stockAt(h); for (const v of Object.values(s)) if (!(Number.isFinite(v.left) && v.left >= 0)) bad++; }
    B.seek(13);
    return { bad, k: M.kidsByAge(0).reduce((a, b) => a + b, 0), ev: B.events.every((e) => !/undefined|NaN/.test(e.title + e.body)) };
  });
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => window.__bcp.sleepers().filter((b) => !b.moving).length >= 20, null, { timeout: 30000 });
  const beds = await page.evaluate(() => window.__bcp.sleepers().filter((b) => !b.moving));
  const inRoom = (b) => (b.kind === "kid" ? b.x > 4 && b.x < 32 && b.y > 20 && b.y < 34 : b.x > 46 && b.x < 60 && b.y > 4 && b.y < 16);
  R.ok("最大の人数（180名・職員52名）でも計算できる", big.bad === 0 && big.k === 180 && big.ev, JSON.stringify(big));
  R.ok("最大の人数：夜のふとんが部屋（ホール・事務室）の中に並ぶ", beds.every(inRoom), `${beds.length} ${JSON.stringify(beds.filter((b) => !inRoom(b)).slice(0, 2))}`);
  await page.screenshot({ path: new URL("bcp72-custom-max.png", SHOTS).pathname });
  R.ok("最大の人数：エラー・警告 0件", page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));
  await page.context().close();
}

await browser.close();
stopServer();
const s = R.summary();
process.exitCode = s.failed ? 1 : 0;
