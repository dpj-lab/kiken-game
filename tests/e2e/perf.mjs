/* =========================================================
 * 性能比較：起動時間（__g3dReady まで）と、プレイ中の fps
 *   変更前（BASELINE_DIR に置いた旧版。例：git worktree add /tmp/base origin/main）と比べる
 *   BASELINE_DIR=/tmp/base node tests/e2e/perf.mjs
 *   ※ ソフトウェア描画（SwiftShader）では fps は 3〜10 程度。絶対値ではなく、前後の比較に使う
 * ========================================================= */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { launch, newPage, startServer, stopServer, waitReady, waitState, reporter, BASE } from "./helpers.mjs";

const R = reporter("perf");
const BASE_DIR = process.env.BASELINE_DIR;
await startServer();
let baseSrv = null;
const BASE_OLD = "http://localhost:8799";
if (BASE_DIR && fs.existsSync(BASE_DIR)) {
  baseSrv = spawn("python3", ["-m", "http.server", "8799"], { cwd: BASE_DIR, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 1200));
}
const browser = await launch();

async function measure(url, part, quality) {
  const page = await newPage(browser, { width: 1280, height: 720 });
  const t0 = Date.now();
  await page.goto(url + (quality === "lq" ? "&lq" : ""));
  await waitReady(page, 120000);
  const ready = Date.now() - t0;
  if (typeof part === "string") {
    // 完全避難チャレンジ編：AREA n から（"a3" など）
    await page.evaluate((n) => window.__g3d.startAt(n, ["flashlight", "towel"]), +part.slice(1));
    await waitState(page, "play", 120000);
  } else {
    await page.evaluate((p) => window.__g3d.startPart(p), part);
    await waitState(page, "partintro", 120000);
    await page.evaluate(() => window.__g3d.startPlay());
    await waitState(page, "play");
  }
  const fps = await page.evaluate(() => new Promise((res) => {
    let n = 0;
    const t = performance.now();
    const f = () => { n++; if (performance.now() - t < 5000) requestAnimationFrame(f); else res(n / ((performance.now() - t) / 1000)); };
    requestAnimationFrame(f);
  }));
  await page.context().close();
  return { ready, fps };
}

const rows = [];
for (const q of ["lq", "hq"]) {
  if (baseSrv) {
    const b = await measure(`${BASE_OLD}/3d.html?speed=4`, 2, q);
    rows.push([`おうち編（変更前）${q}`, b]);
  }
  rows.push([`おうち編（変更後）${q}`, await measure(`${BASE}/3d.html?speed=4`, 2, q)]);
  rows.push([`通学路編 第2部 ${q}`, await measure(`${BASE}/tsugakuro.html?speed=4&unlock=1`, 2, q)]);
  rows.push([`通学路編 第1部 ${q}`, await measure(`${BASE}/tsugakuro.html?speed=4&unlock=1`, 1, q)]);
  rows.push([`保育室編 第2部 ${q}`, await measure(`${BASE}/hoikushitsu.html?speed=4&unlock=1`, 2, q)]);
  rows.push([`保育室編 第1部 ${q}`, await measure(`${BASE}/hoikushitsu.html?speed=4&unlock=1`, 1, q)]);
  for (const a of [1, 2, 3, 4]) rows.push([`完全避難 AREA ${a} ${q}`, await measure(`${BASE}/hinan.html?speed=4`, `a${a}`, q)]);
}
for (const [k, v] of rows) R.info(`${k}: 起動 ${v.ready}ms / ${v.fps.toFixed(1)}fps`);
const get = (k) => rows.find((r) => r[0] === k)?.[1];
for (const q of ["lq", "hq"]) {
  const a = get(`おうち編（変更前）${q}`);
  const b = get(`おうち編（変更後）${q}`);
  if (a && b) R.ok(`おうち編 ${q}：変更前と比べて極端に重くなっていない（起動1.5倍以内・fps 0.7倍以上）`, b.ready < a.ready * 1.5 + 500 && b.fps > a.fps * 0.7, `${a.ready}→${b.ready}ms / ${a.fps.toFixed(1)}→${b.fps.toFixed(1)}fps`);
  const t = get(`通学路編 第1部 ${q}`);
  if (b && t) R.ok(`通学路編 ${q}：おうち編と同程度の負荷（fps 0.6倍以上）`, t.fps > b.fps * 0.6, `${t.fps.toFixed(1)} vs ${b.fps.toFixed(1)}fps`);
  const h = get(`保育室編 第1部 ${q}`);
  if (b && h) R.ok(`保育室編 ${q}：おうち編と同程度の負荷（fps 0.6倍以上）`, h.fps > b.fps * 0.6, `${h.fps.toFixed(1)} vs ${b.fps.toFixed(1)}fps`);
  for (const a of [1, 2, 3, 4]) {
    const x = get(`完全避難 AREA ${a} ${q}`);
    if (b && x) R.ok(`完全避難 AREA ${a} ${q}：おうち編と同程度の負荷（fps 0.6倍以上）`, x.fps > b.fps * 0.6, `${x.fps.toFixed(1)} vs ${b.fps.toFixed(1)}fps`);
  }
}
await browser.close();
if (baseSrv) baseSrv.kill();
stopServer();
const sum = R.summary();
fs.mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("./out/perf.json", import.meta.url), JSON.stringify({ ...sum, rows }, null, 2));
process.exitCode = sum.failed ? 1 : 0;
