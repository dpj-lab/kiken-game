/* =========================================================
 * 保育所72時間シミュレーション（試作版・bcp72.html）の検証
 *  受講者は判断を選ばない。見取り図の上で子ども・職員・保護者が動き、出来事で自動的に止まる。
 *  - 投影用の画面サイズ（PC 1920×1080・1440×900・1280×720、iPad 横 1024×768・1180×820。1280×720 と 1024×768 はふりがな ON でも）：
 *    はじめに・再生中・すべての出来事のカード・ふりかえりで、縦スクロールなし／はみ出しなし
 *    ボタンの高さ 40〜64px（カードの「とじる」は 34px 以上）・角丸24px以下・SVG 48px 以下（width/height 属性つき）
 *    出来事のカードが、その出来事の場所（光らせる部屋）と重ならない
 *  - iPad 縦・iPhone 縦：横にはみ出さない
 *  - 計算：残る子どもの数（85→18:00に30）、備蓄が0以上、水・おむつ・簡易トイレが尽きる出来事、尽きたら区へ要請（72時間は届かない）、保育士不足、時刻順
 *  - 再生：はじめると「地震発生」で止まる → 続けると動き、「園庭へ避難」で自動的に止まる（子どもが歩いている）
 *    次へ・前へ・時間軸のクリック・速さ・「出来事で止める」を外すと止まらない・72時間でふりかえり（時刻順）・最初から
 *    夜は暗くなる／どの時刻へ飛んでも数字が計算と同じ
 *  - ふりがな：初期値 OFF（rt の高さ 0）／ON で表示・保存・行間 1.85 以上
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
  await page.click("#btn-start");
  await page.waitForFunction(() => window.__bcp.state.shown === 0 && !document.getElementById("callout").hidden);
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
  await page.click("#btn-start");
  const c = await page.evaluate(CHECK, "body");
  R.ok(`${name}：横スクロールなし`, c.scrollX <= 0, `${c.scrollX}px`);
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
      supply: ev.filter((e) => e.kind === "supply").every((e) => e.request && ev.some((x) => x.key === e.request && x.h < e.h)) && ev.filter((e) => e.request).length >= 3, noArrive: !ev.some((e) => /届いた/.test(e.title)) && B.model.stockAt(72).water.left === 0, last: ev[ev.length - 1].h, first: ev[0].title,
      shortage: B.shortages.length,
      clock: [M.clockOf(0), M.clockOf(28.5), M.clockOf(72)],
    };
  });
  R.ok("72時間のどの時刻でも、備蓄と人数が正しい範囲", m.bad === 0, `${m.bad}`);
  R.ok("子ども：はじめ85名・18:00に30名・72時間後に0名", m.k0 === 85 && m.k75 === 30 && m.k72 === 0, `${m.k0}/${m.k75}/${m.k72}`);
  R.ok("出来事が時刻順", m.sorted);
  R.ok("水・おむつ・簡易トイレが尽きる出来事がある", ["water", "diaper", "toilet"].every((k) => m.keys.includes(k)), m.keys.join(","));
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
  await page.waitForFunction(() => window.__bcp.state.shown === 1, null, { timeout: 30000 });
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
  R.ok("数字の根拠：画面が開き、法令・公的な目安（出典つき）と教材の想定が分かれている", bs.view === "basis" && bs.shown && bs.law >= 4 && bs.lawLinks.length === bs.law && bs.lawLinks.every((u) => u.startsWith("https://")) && bs.assume >= 6, `${bs.law}/${bs.assume}`);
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
  R.ok("ふりかえり：足りなくなったものが時刻順に並ぶ", rs.n >= 5 && rs.sorted && rs.bad >= 3, JSON.stringify(rs));
  const need = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("#rs-need tr")].map((r) => [...r.children].map((c) => c.textContent));
    const n = window.__bcp.model.NEEDS;
    return { rows, n, req: document.querySelectorAll("#rs-rows tr.lv-req").length };
  });
  const consistent = need.n.every((x) => x.short === Math.max(0, x.need - x.have) && (x.short > 0) === (x.out !== null));
  R.ok("ふりかえり：どれくらいあったらよかったか（5品目の備蓄・必要量・足りなかった分）", need.rows.length === 5 && consistent && need.rows.some((r) => r[3].startsWith("あと")) && need.req >= 3, JSON.stringify(need.n.map((x) => `${x.label}${x.have}/${x.need}`)));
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

await browser.close();
stopServer();
const s = R.summary();
process.exitCode = s.failed ? 1 : 0;
