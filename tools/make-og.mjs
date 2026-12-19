/* =========================================================
 * リンク共有用のプレビュー画像（OGP 1200×630）を作り直すスクリプト
 *
 *   node tools/make-og.mjs            … 3D画面を撮影して assets/og/*.jpg を作る
 *   ONLY=tsugakuro node tools/make-og.mjs   … 1つだけ作り直す
 *   FONT_CSS=/path/to/@fontsource/noto-sans-jp  … フォントを手元のファイルから読む（Google Fonts に
 *                                                  つながらない環境用。npm pack @fontsource/noto-sans-jp で取得）
 *
 *  - 撮影は tests/e2e/helpers.mjs と同じしくみ（静的サーバー・Three.js の差し替え）で行う
 *  - 新しいステージを追加したら、下の PAGES に1件足して実行し、HTML の og:image も追加する
 *  - 絵文字は使わない（CLAUDE.md 4章）
 * ========================================================= */
import fs from "node:fs";
import path from "node:path";
import { chromium, newPage, startServer, stopServer, BASE, ROOT } from "../tests/e2e/helpers.mjs";

const OUT = path.join(ROOT, "assets/og");
const TMP = path.join(ROOT, "tests/e2e/out/og");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

/* shot：撮影のしかた（url を開き、setup を実行して wait ミリ秒後に3D画面を撮る）。img2d：2D版のタイトルの絵 */
const PAGES = [
  {
    id: "kiken2d", eyebrow: "2D 危険発見ゲーム", title: "おうちの危険をさがせ！", stage: "リビング編",
    rows: ["タップで危険を見つける", "1タップでなおす", "揺れで結果をたしかめる"], img2d: true,
  },
  {
    id: "ouchi", eyebrow: "3D 防災学習教材", title: "地震からにげろ！", stage: "おうち編",
    rows: ["子ども目線で避難する", "おとな目線で事前に対策", "対策の効果をたしかめる"],
    // 画面効果・部屋の照り返しを入れた最高画質で撮る（撮影環境はソフトウェア描画なので ?fx=3 で固定。照り返しの撮影が終わるまで待つ）
    shot: { url: "3d.html?part=2&fx=3", setup: "window.__g3d.startPlay()", until: "window.__g3d.giSH.living && window.__g3d.giSH.genkan", wait: 4000 },
  },
  {
    id: "tsugakuro", eyebrow: "3D 防災学習教材", title: "地震からにげろ！", stage: "通学路編",
    rows: ["下校中の地震から避難する", "通学路を下見して対策", "対策の効果をたしかめる"],
    shot: { url: "tsugakuro.html?unlock=1&part=2", setup: "window.__g3d.startPlay()" },
  },
  {
    id: "hoikushitsu", eyebrow: "3D 防災・安全学習教材", title: "地震からにげろ！", stage: "保育室編",
    rows: ["子ども目線で園庭へ避難", "保育者目線で点検・是正", "是正の効果をたしかめる"],
    shot: { url: "hoikushitsu.html?unlock=1&part=2", setup: "window.__g3d.startPlay()" },
  },
  {
    id: "hinan", eyebrow: "番外編｜高難度タイムアタック", title: "地震からにげろ！", stage: "完全避難チャレンジ",
    rows: ["4エリアを連続で突破", "子どもの目線（100cm）", "通し120秒で避難所へ"],
    shot: { url: "hinan.html", setup: "window.__g3d.startAt(1)", wait: 4000 },
  },
];
const SERIES = {
  id: "series", eyebrow: "講義・研修で使える 3D 防災学習教材", title: "地震からにげろ！", stage: "シリーズ",
  rows: ["おうち・通学路・保育室", "子ども目線とおとな目線", "インストール不要"],
};

const only = process.env.ONLY;
const fontCss = process.env.FONT_CSS
  ? ["400", "500", "700"].map((w) => `<link rel="stylesheet" href="file://${path.resolve(process.env.FONT_CSS)}/${w}.css">`).join("")
  : `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=block">`;
const icon = fs.readFileSync(path.join(ROOT, "assets/icons/icon.svg"), "utf8").replace('width="512" height="512"', 'width="52" height="52"');

function card(p, imgs) {
  const pics = imgs.length === 1
    ? `<img class="pic" src="${imgs[0]}" alt="">`
    : `<div class="grid">${imgs.map((s) => `<img src="${s}" alt="">`).join("")}</div>`;
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">${fontCss}<style>
  *{box-sizing:border-box;margin:0}
  html,body{width:1200px;height:630px;overflow:hidden;font-family:"Noto Sans JP",sans-serif;color:#1D2A2C;background:#F6F4EF}
  .pic,.grid{position:absolute;right:0;top:0;width:640px;height:630px;object-fit:cover}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;background:#F6F4EF;padding:0 0 0 6px}
  .grid img{width:100%;height:100%;object-fit:cover;display:block}
  .fade{position:absolute;left:560px;top:0;width:70px;height:630px;background:linear-gradient(90deg,#F6F4EF,rgba(246,244,239,0))}
  .side{position:absolute;left:0;top:0;width:580px;height:630px;padding:46px 40px 40px 56px;display:flex;flex-direction:column}
  .brand{display:flex;align-items:center;gap:14px}
  .brand svg{flex-shrink:0;border-radius:12px}
  .brand b{display:block;font-size:17px;letter-spacing:.14em;color:#1F4E47;font-weight:700}
  .brand span{display:block;font-size:15px;color:#44514F;font-weight:500;margin-top:2px}
  .eyebrow{margin-top:44px;align-self:flex-start;background:#E46F2E;color:#fff;font-weight:700;font-size:19px;padding:7px 16px;border-radius:999px;letter-spacing:.04em}
  h1{margin-top:18px;font-size:40px;line-height:1.25;font-weight:700;color:#1E2E48;letter-spacing:.02em}
  h2{font-size:${p.stage.length > 6 ? 50 : 64}px;line-height:1.2;font-weight:700;color:#1F4E47;letter-spacing:.03em}
  ol{list-style:none;padding:0;margin-top:26px;display:grid;gap:10px}
  li{display:flex;align-items:center;gap:12px;font-size:22px;font-weight:500;color:#1D2A2C}
  li i{font-style:normal;flex-shrink:0;width:32px;height:32px;border-radius:50%;background:#1F4E47;color:#fff;font-size:17px;font-weight:700;display:inline-flex;align-items:center;justify-content:center}
  .foot{margin-top:auto;font-size:17px;color:#44514F;font-weight:500;border-top:2px solid #E4E0D6;padding-top:14px}
  </style></head><body>${pics}<div class="fade"></div><div class="side">
  <div class="brand">${icon}<div><b>DISASTER PREP JAPAN</b><span>実践防災・あんしんラボ</span></div></div>
  <div class="eyebrow">${p.eyebrow}</div>
  <h1>${p.title}</h1><h2>${p.stage}</h2>
  <ol>${p.rows.map((r, i) => `<li><i>${i + 1}</i><span>${r}</span></li>`).join("")}</ol>
  <div class="foot">ブラウザですぐ使える・インストール不要</div>
  </div></body></html>`;
}

await startServer();
const browser = await chromium.launch();
const shots = {};
for (const p of PAGES) {
  const file = path.join(TMP, `${p.id}.png`);
  if ((!only || only === p.id) || !fs.existsSync(file)) {
    const page = await newPage(browser, { width: 1200, height: 630 });
    if (p.img2d) {
      await page.setViewportSize({ width: 1600, height: 1000 });
      await page.goto(`${BASE}/index.html`);
      await page.waitForFunction(() => document.getElementById("title-art").complete && document.getElementById("title-art").naturalWidth > 0);
      await page.evaluate(() => { const i = document.getElementById("title-art"); document.body.innerHTML = ""; i.style.cssText = "position:fixed;left:0;top:0;width:1600px;height:1000px"; document.body.appendChild(i); });
      await page.screenshot({ path: file });
    } else {
      await page.goto(`${BASE}/${p.shot.url}`);
      await page.waitForFunction(() => window.__g3dReady, null, { timeout: 180000 });
      await page.evaluate(p.shot.setup);
      if (p.shot.until) await page.waitForFunction(p.shot.until, null, { timeout: 180000 });
      await page.addStyleTag({ content: "body > *:not(#stage){visibility:hidden !important} #stage > *:not(#c3d){visibility:hidden !important}" });
      await page.waitForTimeout(p.shot.wait || 6000);
      await page.locator("#c3d").screenshot({ path: file });
    }
    await page.context().close();
    console.log("撮影", p.id);
  }
  shots[p.id] = "data:image/png;base64," + fs.readFileSync(file).toString("base64");
}
stopServer();

const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const p of [...PAGES, SERIES]) {
  if (only && only !== p.id && p !== SERIES) continue;
  const imgs = p === SERIES ? ["ouchi", "tsugakuro", "hoikushitsu", "hinan"].map((k) => shots[k]) : [shots[p.id]];
  await page.setContent(card(p, imgs), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const fam = await page.evaluate(() => document.fonts.check('700 40px "Noto Sans JP"', "地震"));
  if (!fam) throw new Error("Noto Sans JP が読み込めません（FONT_CSS を指定してください）");
  await page.screenshot({ path: path.join(OUT, `${p.id}.jpg`), type: "jpeg", quality: 86 });
  console.log("作成", `assets/og/${p.id}.jpg`);
}
await browser.close();
