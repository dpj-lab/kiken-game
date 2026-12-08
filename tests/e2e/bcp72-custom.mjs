/* =========================================================
 * 保育所72時間シミュレーション：自分の園の数字が、すべての計算と画面に反映されるか
 *  いくつかの園（教材の園・小さな園・0〜2歳がいない園・3〜5歳がいない園・保育士以外の職員がいない園・最大）で、
 *  画面から数字を入れて計算し直し、次を確かめる
 *   - 子ども・職員・備蓄のはじめの数が、入れた数字と同じ（年齢別・保育士の数も）
 *   - 水の減り方：断水のあと「子ども1人1日1.5L＋大人1人1日3L」（園にいる人数で）。72時間で必要だった量も同じ式で
 *   - 生活用水（別枠）：園にいる人数 × 1人1日17L の72時間分が、ふりかえりに出る
 *   - 非常食・ミルク・おむつ・簡易トイレの減り方も、園にいる人数で計算されている
 *   - どの時刻でも、右の数字（子ども・保育士・職員・備蓄5品目）が計算と同じ。見取り図の子ども・職員の数も同じ
 *   - 出来事：尽きた品目だけ「なくなった」「要請」が出る。文言の人数が計算と同じ。こわれた文字がない
 *   - はじめの画面・上のバー・数字の根拠・ふりかえり（足りなくなった時刻・どれくらいあったら）に入れた数字が出る
 *   - コンソールのエラー・警告 0件
 *   node tests/e2e/bcp72-custom.mjs
 * ========================================================= */
import { launch, newPage, startServer, stopServer, reporter, BASE, VIEWPORTS } from "./helpers.mjs";

const R = reporter("bcp72-custom");

/** 確かめる園（空欄の項目は教材の数字） */
const CASES = [
  ["教材の園（入力なし）", {}],
  ["小さな園", { name: "こばと保育園", k0: "3", k1: "5", k2: "6", k3: "4", k4: "4", k5: "4", care: "6", other: "2", water: "50", food: "80", powder: "10", liquid: "0", diaper: "40", toilet: "60" }],
  ["0〜2歳がいない園", { k0: "0", k1: "0", k2: "0", k3: "20", k4: "22", k5: "25", care: "8", other: "3", water: "300", diaper: "0" }],
  ["3〜5歳がいない園（乳児園）", { k0: "12", k1: "18", k2: "18", k3: "0", k4: "0", k5: "0", care: "14", other: "5", powder: "20", liquid: "2", diaper: "150" }],
  ["保育士以外の職員がいない園", { care: "12", other: "0" }],
  ["最大の園", { k0: "30", k1: "30", k2: "30", k3: "30", k4: "30", k5: "30", care: "40", other: "12", water: "5000", food: "10000", powder: "1000", liquid: "300", diaper: "5000", toilet: "10000" }],
];
const DEF = { name: "プレップ保育園", k0: 8, k1: 14, k2: 14, k3: 16, k4: 16, k5: 17, care: 16, other: 7, water: 240, food: 300, powder: 36, liquid: 6, diaper: 100, toilet: 300 };

/** ページの中で、計算と画面を確かめる */
const AUDIT = (want) => {
  const B = window.__bcp, M = B.model, S = B.settings.CFG;
  const out = {};
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const kids = (h) => sum(M.kidsByAge(h));
  // 入れた数字
  out.cfg = ["k0", "k1", "k2", "k3", "k4", "k5", "care", "other", "water", "food", "powder", "liquid", "diaper", "toilet"].filter((k) => S[k] !== want[k]);
  out.name = S.name === want.name && document.getElementById("bar-name").textContent === want.name && document.getElementById("eng-name").textContent === want.name;
  // はじめの数
  const st0 = M.staffAt(0.5);
  out.ages = M.kidsByAge(0).join(",") === [0, 1, 2, 3, 4, 5].map((i) => want[`k${i}`]).join(",");
  out.staff = st0.onsite === want.care + want.other && st0.care + st0.task === want.care;
  const s0 = M.stockAt(0);
  out.stock0 = s0.water.left === want.water && s0.food.left === want.food && s0.diaper.left === want.diaper && s0.toilet.left === want.toilet && Math.abs(s0.milk.left - (want.powder + want.liquid)) < 1e-6;
  // 減り方（園にいる人数で）
  const rateBad = [];
  for (let h = 0; h < 72; h += 0.5) {
    const k = M.kidsByAge(h), all = sum(k), on = M.staffAt(h).onsite, cut = h >= 2.5;
    const r = M.stockAt(h);
    const expect = {
      water: cut ? (all * 1.5 + on * 3) / 24 : 0,
      food: ((all - k[0] + on) * 3) / 24,
      milk: (k[0] * 5) / 24,
      diaper: ((k[0] + k[1] + k[2]) * 6) / 24,
      toilet: cut ? ((k[3] + k[4] + k[5] + on) * 5) / 24 : 0,
    };
    for (const key of Object.keys(expect)) if (Math.abs(r[key].rate - expect[key]) > 1e-3) rateBad.push(`${h}:${key} ${r[key].rate.toFixed(3)}≠${expect[key].toFixed(3)}`);
  }
  out.rateBad = rateBad.slice(0, 3);
  // 72時間で必要だった量（水：子ども1.5L・大人3L）
  let water = 0;
  for (let i = 0; i < 72 / 0.05; i++) { const h = i * 0.05; if (h >= 2.5) water += ((kids(h) * 1.5 + M.staffAt(h).onsite * 3) / 24) * 0.05; }
  let life = 0;
  for (let i = 0; i < 72 / 0.05; i++) { const h = i * 0.05; if (h >= 2.5) life += (((kids(h) + M.staffAt(h).onsite) * 17) / 24) * 0.05; }
  out.life = { calc: life, need: M.LIFE.need, ok: M.LIFE.need >= life - 1e-6 && M.LIFE.need - life < 10.01 };
  const nw = M.NEEDS.find((n) => n.key === "water");
  out.waterNeed = { calc: water, need: nw.need, ok: nw.need >= water - 1e-6 && nw.need - water < 2.01 };
  out.needsHave = M.NEEDS.map((n) => n.have).join(",") === [want.water, want.food, want.powder + want.liquid, want.diaper, want.toilet].join(",");
  // 尽きた品目だけ「なくなった」「要請」
  const ev = B.events;
  out.runout = ["water", "food", "diaper", "toilet"].filter((k) => {
    const n = M.NEEDS.find((x) => x.key === k);
    const outEv = ev.some((e) => e.key === k), req = ev.some((e) => e.request === k);
    const short = n.short > 0;
    return outEv !== short || (short && n.out + 0.5 < 72 && !req);
  });
  out.text = ev.filter((e) => typeof e.title !== "string" || typeof e.body !== "string" || /undefined|NaN|null|=>|\$\{/.test(e.title + e.body + e.point)).map((e) => e.title);
  const num = (re, s) => { const m = s.match(re); return m ? Number(m[1]) : null; };
  const e75 = ev.find((e) => e.h === 7.5), e95 = ev.find((e) => e.h === 9.5), e31 = ev.find((e) => e.h === 31);
  out.evNums = [
    e75.title.includes("まだ") ? num(/まだ(\d+)名/, e75.title) === kids(7.5) : kids(7.5) === 0,
    num(/夜：(\d+)名/, e95.title) === M.staffAt(9.6).onsite,
    !e31 || num(/残る職員は(\d+)名/, e31.body) === M.staffAt(31).onsite,
  ];
  // はじめの画面
  out.intro = document.getElementById("f-kids").textContent === `${sum(M.kidsByAge(0))}名` && document.getElementById("f-staff").textContent === `${want.care + want.other}名`
    && document.getElementById("intro-ages").textContent.replace(/\s+/g, "") === ["0歳", "1歳", "2歳", "3歳", "4歳", "5歳"].map((a, i) => `${a}${want[`k${i}`]}`).join("")
    && document.getElementById("intro-stock").textContent.includes(`飲料水 ${want.water}L`) && document.getElementById("intro-stock").textContent.includes(`おむつ ${want.diaper}枚`);
  // 数字の根拠
  const basis = B.basis.map((b) => b.value).join(" ");
  out.basis = basis.includes(`水${want.water}L`) && basis.includes(`おむつ${want.diaper}枚`) && basis.includes("子ども1.5L・職員3L") && !/2\.5倍/.test(basis);
  return out;
};

/** どの時刻でも、右の数字と見取り図が計算と同じ */
const AT = (h) => {
  const B = window.__bcp, M = B.model;
  B.seek(h);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const st = M.staffAt(h), s = M.stockAt(h);
  const v = (id) => Number(document.getElementById(id).textContent.replace(/,/g, ""));
  const bad = [];
  if (v("v-kids") !== sum(M.kidsByAge(h))) bad.push(`kids ${v("v-kids")}`);
  if (v("v-care") !== st.care) bad.push(`care ${v("v-care")}/${st.care}`);
  if (v("v-staff") !== st.onsite) bad.push(`staff ${v("v-staff")}/${st.onsite}`);
  for (const k of ["water", "food", "milk", "diaper", "toilet"]) if (v(`v-${k}`) !== Math.round(s[k].left)) bad.push(`${k} ${v(`v-${k}`)}/${Math.round(s[k].left)}`);
  return bad;
};

await startServer();
const browser = await launch();
const page = await newPage(browser, VIEWPORTS.pc1280);
await page.goto(`${BASE}/bcp72.html`);
await page.waitForFunction(() => window.__bcpReady === true);

for (const [label, input] of CASES) {
  // 画面から入れる（前の園の数字は「教材の数字に戻す」で消してから）
  await page.click("#btn-settings");
  await Promise.all([page.waitForEvent("load"), page.click("#st-reset")]);
  await page.waitForFunction(() => window.__bcpReady === true);
  if (Object.keys(input).length) {
    await page.click("#btn-settings");
    for (const [k, v] of Object.entries(input)) await page.fill(`#st-${k}`, v);
    await Promise.all([page.waitForEvent("load"), page.click("#st-apply")]);
    await page.waitForFunction(() => window.__bcpReady === true);
  }
  const want = { ...DEF };
  for (const [k, v] of Object.entries(input)) want[k] = k === "name" ? v : Number(v);
  const a = await page.evaluate(AUDIT, want);
  R.ok(`${label}：入れた数字で計算している（空欄は教材の数字）・園名`, a.cfg.length === 0 && a.name, a.cfg.join(","));
  R.ok(`${label}：はじめの子ども（年齢別）・職員（保育士）・備蓄が入れた数字`, a.ages && a.staff && a.stock0);
  R.ok(`${label}：備蓄の減り方が、園にいる人数どおり（水は子ども1.5L・大人3L）`, a.rateBad.length === 0, a.rateBad.join(" / "));
  R.ok(`${label}：72時間で必要だった水が、子ども1.5L・大人3Lの合計`, a.waterNeed.ok, `${a.waterNeed.calc.toFixed(1)} → ${a.waterNeed.need}`);
  R.ok(`${label}：ふりかえりの「園の備蓄」が入れた数字`, a.needsHave);
  R.ok(`${label}：生活用水（別枠）が、園にいる人数 × 1人1日17L の72時間分`, a.life.ok, `${a.life.calc.toFixed(1)} → ${a.life.need}`);
  R.ok(`${label}：足りない品目だけ「なくなった」と「要請」が出る`, a.runout.length === 0, a.runout.join(","));
  R.ok(`${label}：出来事の文言がこわれていない・人数が計算と同じ`, a.text.length === 0 && a.evNums.every(Boolean), `${a.text.join(",")} ${a.evNums}`);
  R.ok(`${label}：はじめの画面に入れた数字`, a.intro);
  R.ok(`${label}：数字の根拠に入れた備蓄と水の計算`, a.basis);
  // 再生画面：どの時刻でも数字が計算と同じ・見取り図の人数
  await page.click("#btn-start");
  const bad = [];
  for (const h of [0.5, 3, 8, 13, 26, 40, 50, 60, 71]) bad.push(...(await page.evaluate(AT, h)).map((x) => `${h}h ${x}`));
  R.ok(`${label}：どの時刻でも右の数字（子ども・保育士・職員・備蓄5品目）が計算と同じ`, bad.length === 0, bad.slice(0, 3).join(" / "));
  const map = await page.evaluate(async () => {
    const B = window.__bcp, M = B.model;
    B.seek(13);
    await new Promise((r) => setTimeout(r, 300));
    const n = B.agents();
    return { kid: n.kid, staff: n.staff, kids: M.kidsByAge(13).reduce((a, b) => a + b, 0), onsite: M.staffAt(13).onsite };
  });
  R.ok(`${label}：見取り図の子ども・職員の数が計算と同じ（夜 23:30）`, map.kid === map.kids && map.staff === map.onsite, JSON.stringify(map));
  // ふりかえり
  await page.evaluate(() => { const B = window.__bcp; B.seek(72); B.showResult(); });
  const rs = await page.evaluate(() => {
    const M = window.__bcp.model;
    const need = [...document.querySelectorAll("#rs-need tr")].map((r) => [...r.children].map((c) => c.textContent.replace(/,/g, "")));
    const n = M.NEEDS;
    const rows = [...document.querySelectorAll("#rs-rows tr th")].length;
    const lifeOk = document.getElementById("rs-life").textContent.replace(/,/g, "").includes(`約${M.LIFE.need}L`);
    return { lifeOk, ok: need.length === 5 && need.every((r, i) => r[1].startsWith(String(n[i].have)) && r[2].startsWith(String(n[i].need)) && (n[i].short ? r[3].includes(String(n[i].short)) : r[3].includes("足りた"))), rows, outs: window.__bcp.model.summary().runouts.length + window.__bcp.model.summary().requests.length + window.__bcp.shortages.length };
  });
  R.ok(`${label}：ふりかえりの表（備蓄・必要だった量・足りなかった分・時刻の一覧）が計算と同じ`, rs.ok && rs.lifeOk && rs.rows === rs.outs, JSON.stringify(rs));
  await page.evaluate(() => { document.getElementById("result-screen").hidden = true; });
  await page.reload();
  await page.waitForFunction(() => window.__bcpReady === true);
}
R.ok("コンソールのエラー・警告 0件", page.__errors.length === 0, page.__errors.slice(0, 3).join(" | "));

await browser.close();
stopServer();
const s = R.summary();
process.exitCode = s.failed ? 1 : 0;
