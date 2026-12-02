/* =========================================================
 * E2E テストの共通ヘルパー（Playwright・Chromium）
 *  - 静的サーバー：python3 -m http.server 8765（起動していなければ自動で起動）
 *  - Three.js：CDN に直接つながらないことがあるため、`npm pack three@0.170.0` で取得した
 *    build/three.module.min.js を page.route で jsDelivr の代わりに返す
 *      環境変数 THREE_PATH で場所を指定できる（未指定なら tests/e2e/.cache に自動取得）
 *  - ?lq&speed=2（低画質・2倍速）で動かす。待ちは waitForFunction で状態を見る
 *  - コンソールのエラー・警告を集める（ソフトウェア描画の GPU stall 系は除外）
 * ========================================================= */
import { createRequire } from "node:module";
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  pw = require("/opt/node-tools/node_modules/playwright");
}
export const { chromium, devices } = pw;

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../..");
export const PORT = Number(process.env.PORT || 8765);
export const BASE = `http://localhost:${PORT}`;

export const VIEWPORTS = {
  pc1440: { width: 1440, height: 900 },
  pc1280: { width: 1280, height: 720 },
  ipadL: { width: 1024, height: 768, isMobile: true, hasTouch: true },
  ipadL2: { width: 1180, height: 820, isMobile: true, hasTouch: true },
  ipadP: { width: 768, height: 1024, isMobile: true, hasTouch: true },
  ipadP2: { width: 820, height: 1180, isMobile: true, hasTouch: true },
};

export function threePath() {
  if (process.env.THREE_PATH && fs.existsSync(process.env.THREE_PATH)) return process.env.THREE_PATH;
  const cache = path.join(HERE, ".cache");
  const p = path.join(cache, "package/build/three.module.min.js");
  if (!fs.existsSync(p)) {
    fs.mkdirSync(cache, { recursive: true });
    execSync("npm pack three@0.170.0 --silent", { cwd: cache, stdio: "inherit" });
    execSync("tar xzf three-0.170.0.tgz", { cwd: cache });
  }
  return p;
}

let server = null;
export async function startServer() {
  try {
    const r = await fetch(`${BASE}/index.html`);
    if (r.ok) return;
  } catch { /* 起動していない */ }
  server = spawn("python3", ["-m", "http.server", String(PORT)], { cwd: ROOT, stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try {
      const r = await fetch(`${BASE}/index.html`);
      if (r.ok) return;
    } catch { /* 待つ */ }
  }
  throw new Error("静的サーバーを起動できませんでした");
}
export function stopServer() {
  if (server) server.kill();
}

const THREE_JS = () => fs.readFileSync(threePath());
const IGNORE = [/GPU stall/i, /GL Driver Message/i, /Automatic fallback to software WebGL/i, /fonts\.g(oogleapis|static)\.com/i, /ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|ERR_TUNNEL|net::ERR/i];

/** ブラウザ・ページを作る。console のエラー・警告は page.__errors に入る */
export async function newPage(browser, vp, { device = null } = {}) {
  const ctx = device ? await browser.newContext({ ...device }) : await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const body = THREE_JS();
  await page.route(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/build\/three\.module\.min\.js/, (route) => route.fulfill({ status: 200, contentType: "application/javascript", body }));
  // 外部フォントは取得できない環境があるので、空のCSSを返す（フォントは代替書体で描画される）
  await page.route(/fonts\.googleapis\.com/, (route) => route.fulfill({ status: 200, contentType: "text/css", body: "" }));
  await page.route(/fonts\.gstatic\.com/, (route) => route.abort());
  page.__errors = [];
  page.on("console", (m) => {
    const t = m.text();
    if ((m.type() === "error" || m.type() === "warning") && !IGNORE.some((re) => re.test(t))) page.__errors.push(`[${m.type()}] ${t}`);
  });
  page.on("pageerror", (e) => page.__errors.push(`[pageerror] ${e.message}`));
  return page;
}

export async function launch() {
  return chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
}

/** ゲームの準備完了を待つ */
export async function waitReady(page, timeout = 60000) {
  await page.waitForFunction(() => window.__g3dReady === true && window.__g3d, null, { timeout });
}
export const waitState = (page, st, timeout = 60000) =>
  page.waitForFunction((s) => window.__g3d && (Array.isArray(s) ? s.includes(window.__g3d.state) : window.__g3d.state === s), st, { timeout });

/** 結果の記録 */
export function reporter(name) {
  const results = [];
  const r = {
    ok(label, cond, detail = "") {
      results.push({ label, ok: !!cond, detail });
      console.log(`${cond ? "  OK " : "  NG "} ${label}${detail ? `  (${detail})` : ""}`);
      return !!cond;
    },
    info(msg) { console.log(`  -- ${msg}`); },
    summary() {
      const ng = results.filter((x) => !x.ok);
      console.log(`\n[${name}] ${results.length - ng.length}/${results.length} passed`);
      if (ng.length) for (const x of ng) console.log(`   NG: ${x.label} ${x.detail}`);
      return { name, total: results.length, failed: ng.length, results };
    },
  };
  return r;
}

/** キー入力で移動（ロボット操作）：目標 (x,z) へ向いて前進。到達・状態変化・タイムアウトで止まる */
export async function walkTo(page, x, z, { tol = 0.25, maxMs = 30000, stopOn = null } = {}) {
  return page.evaluate(async ({ x, z, tol, maxMs, stopOn }) => {
    const g = window.__g3d;
    const t0 = performance.now();
    const down = (k) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k }));
    const up = (k) => window.dispatchEvent(new KeyboardEvent("keyup", { key: k }));
    let pressing = false;
    try {
      while (performance.now() - t0 < maxMs) {
        if (stopOn && stopOn.includes(g.state)) return { stopped: g.state, x: g.player.x, z: g.player.z };
        if (g.state !== "play") { if (pressing) { up("w"); pressing = false; } await new Promise((r) => setTimeout(r, 30)); continue; }
        const dx = x - g.player.x;
        const dz = z - g.player.z;
        const d = Math.hypot(dx, dz);
        if (d < tol) return { reached: true, x: g.player.x, z: g.player.z };
        g.player.yaw = Math.atan2(-dx, -dz);
        if (!pressing) { down("w"); pressing = true; }
        await new Promise((r) => requestAnimationFrame(() => r()));
      }
      return { timeout: true, x: g.player.x, z: g.player.z, state: g.state };
    } finally {
      up("w");
    }
  }, { x, z, tol, maxMs, stopOn });
}

/** 経路（点の列）を順に歩く */
export async function walkPath(page, pts, opts = {}) {
  for (const [x, z] of pts) {
    const r = await walkTo(page, x, z, opts);
    if (!r.reached) return r;
  }
  return { reached: true };
}
