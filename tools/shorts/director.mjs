/* =========================================================
 * 切り抜き動画の録画エンジン（Playwright ＋ ffmpeg）
 *  - スタジオ画面（studio.html）の中に、おうち編（3d.html）を iframe で表示
 *  - ゲームの時計はコマ送り（vclock.js）。1コマずつ描いてスクリーンショット → ffmpeg に流す
 *  - 効果音はゲームの Web Audio を OfflineAudioContext で録音し、最後に動画と合わせる
 * ========================================================= */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { threePath, startServer, BASE } from "../../tests/e2e/helpers.mjs";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright"); }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VCLOCK = fs.readFileSync(path.join(HERE, "vclock.js"), "utf8");
const V = "20261207"; // 3d.html の ?v= と同じ値

/** 自動操縦（iframe の中で動く）：経路の点へ、なめらかに向きを変えながら歩く */
const PILOT = `(() => {
  const P = window.__pilot = { pts: [], tol: 0.12, aim: 0.55, turn: 3.2, pitch: -0.06, look: null, pressing: false };
  const key = (t, k) => window.dispatchEvent(new KeyboardEvent(t, { key: k }));
  const release = () => { if (P.pressing) { key("keyup", "w"); P.pressing = false; } };
  const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  window.__pilotTick = (dt) => {
    const g = window.__g3d;
    if (!g) return;
    const pl = g.player;
    if (g.state !== "play") { release(); return; }
    // 視線の上下
    pl.pitch += (P.pitch - pl.pitch) * Math.min(1, dt * 4);
    let tgt = null;
    if (P.pts.length) {
      const [x, z] = P.pts[0];
      const dx = x - pl.x, dz = z - pl.z;
      if (Math.hypot(dx, dz) < P.tol) { P.pts.shift(); if (!P.pts.length) release(); return; }
      tgt = Math.atan2(-dx, -dz);
    } else if (P.look) {
      tgt = Math.atan2(-(P.look[0] - pl.x), -(P.look[1] - pl.z));
    }
    if (tgt === null) { release(); return; }
    const diff = wrap(tgt - pl.yaw);
    const m = P.turn * dt;
    pl.yaw += Math.max(-m, Math.min(m, diff));
    if (P.pts.length && Math.abs(diff) < P.aim) { if (!P.pressing) { key("keydown", "w"); P.pressing = true; } }
    else release();
  };
})();`;

const HIDE_CSS = `
  #pad, #look-hint, #hint-move, #hint-look, #btn-turn, #partintro, #btn-sound3d { display: none !important; }
`;

export async function record(ep, { out, fps = 30, scale = 1.5, draft = false } = {}) {
  await startServer();
  const browser = await pw.chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: scale });
  const three = fs.readFileSync(threePath());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/build\/three\.module\.min\.js/, (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: three }));
  await ctx.addInitScript(VCLOCK);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));

  const dur = ep.duration || 30;
  await page.goto(`${BASE}/tools/shorts/studio.html`);
  await page.evaluate((ep) => window.S.setup(ep), { no: ep.no, series: ep.series, title: ep.title, hook: ep.hook, hookTag: ep.hookTag, lesson: ep.lesson, tip: ep.tip, next: ep.next });
  await page.evaluate((src) => { document.getElementById("game").src = src; }, `${BASE}/3d.html?alen=${Math.ceil(dur + 20)}`);
  const frameEl = await page.waitForSelector("#game");
  let gf = null;
  for (let i = 0; i < 200 && !gf; i++) { gf = await frameEl.contentFrame(); if (!gf || !gf.url().includes("3d.html")) { gf = null; await page.waitForTimeout(100); } }
  await gf.waitForFunction(() => window.__g3dReady === true && window.__g3d && window.__g3d.state === "title", null, { timeout: 180000 });
  await gf.addStyleTag({ content: HIDE_CSS });
  await gf.evaluate(PILOT);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
  await gf.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await gf.evaluate(() => window.__vmanual());
  await gf.evaluate((v) => import(`/3d/audio3d.js?v=${v}`).then((m) => m.initAudio()), V);

  // ---- ffmpeg（映像だけ。音はあとで合わせる） ----
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const silent = out.replace(/\.mp4$/, ".video.mp4");
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", draft ? "veryfast" : "medium", "-crf", draft ? "26" : "18", "-pix_fmt", "yuv420p", "-r", String(fps), silent], { stdio: ["pipe", "inherit", "inherit"] });
  const ffDone = new Promise((res) => ff.on("close", res));

  // ---- 監督（エピソードの台本から呼ぶ） ----
  const cues = []; // ナレーション台本づくり用：テロップ・スタンプが出た時刻
  const ov = { op: null, ed: null, cap: "", capT: 0, note: null, stamp: null, focus: null, speed: null };
  let t = 0;
  let frames = 0;
  const t0 = Date.now();
  const D = {
    fps,
    get t() { return t; },
    ov,
    g: (fn, arg) => gf.evaluate(fn, arg),
    async frame(rate = 1) {
      const vms = 1000 / fps;
      await gf.evaluate(([gms, vms]) => { window.__vstep(gms, vms); }, [vms * rate, vms]);
      await page.evaluate((f) => window.S.frame(f), { ...ov, t, dur });
      const buf = await page.screenshot({ type: "jpeg", quality: draft ? 80 : 94 });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
      t += 1 / fps;
      frames++;
      if (frames % fps === 0) process.stdout.write(`\r  ${ep.id}: ${t.toFixed(1)}s / ${dur}s  (${((Date.now() - t0) / frames).toFixed(0)}ms/コマ)   `);
    },
    /** 秒数ぶん進める */
    async hold(sec, rate = 1) { const n = Math.round(sec * fps); for (let i = 0; i < n; i++) await D.frame(rate); },
    /** 条件（iframe 内で評価）が満たされるまで進める */
    async until(cond, { rate = 1, max = 20, arg } = {}) {
      const n = Math.round(max * fps);
      for (let i = 0; i < n; i++) {
        if (await gf.evaluate(cond, arg)) return true;
        await D.frame(rate);
      }
      console.warn(`\n  [警告] until がタイムアウト：${cond}`);
      return false;
    },
    state: () => gf.evaluate(() => window.__g3d.state),
    cap(text) { if (ov.cap !== text) { ov.cap = text; ov.capT = t; cues.push({ t: +t.toFixed(2), type: "テロップ", text: text || "（消える）" }); if (text) D.sfx("pop"); } },
    note(text) { ov.note = text ? { text, t } : null; },
    stamp(kind, big, sub = "") { ov.stamp = kind ? { kind, big, sub, t } : null; if (kind) cues.push({ t: +t.toFixed(2), type: "スタンプ", text: big }); },
    speed(label, slow = false) { ov.speed = label ? { label, slow } : null; },
    sfx: (name) => gf.evaluate((n) => window.__sfx[n](), name),
    /** 経路を歩かせて、着くか状態が変わるまで進める */
    async walk(pts, { rate = 1, max = 20, pitch, tol = 0.12, aim = 0.55, stopOn = ["dead", "action", "exit", "clear"] } = {}) {
      await gf.evaluate(([pts, pitch, tol, aim]) => { window.__pilot.pts = pts.slice(); window.__pilot.tol = tol; window.__pilot.aim = aim; if (pitch !== undefined && pitch !== null) window.__pilot.pitch = pitch; }, [pts, pitch ?? null, tol, aim]);
      return D.until((s) => window.__pilot.pts.length === 0 || s.includes(window.__g3d.state), { rate, max, arg: stopOn });
    },
    look: (x, z, pitch) => gf.evaluate(([x, z, p]) => { window.__pilot.look = [x, z]; if (p !== undefined && p !== null) window.__pilot.pitch = p; }, [x, z, pitch ?? null]),
    /** ゲームの関数を呼ぶ */
    // 非同期の関数（doAction など）はコマ送り中に完了を待つと止まるので、戻り値の Promise は待たない
    call: (fn, arg) => gf.evaluate(([src, arg]) => { const r = (0, eval)(`(${src})`)(arg); return r && typeof r.then === "function" ? null : r; }, [fn.toString(), arg ?? null]),
    click: (sel) => gf.evaluate((s) => document.querySelector(s).click(), sel),
  };

  await ep.script(D);
  const total = t;
  fs.writeFileSync(out.replace(/\.mp4$/, ".cues.json"), JSON.stringify({ id: ep.id, total: +total.toFixed(2), cues }, null, 2));
  ff.stdin.end();
  await ffDone;
  process.stdout.write("\n");

  // ---- 音を書き出して合わせる ----
  const wavB64 = await gf.evaluate(() => window.__renderAudio());
  const wav = out.replace(/\.mp4$/, ".wav");
  fs.writeFileSync(wav, Buffer.from(wavB64, "base64"));
  await new Promise((res, rej) => {
    const p = spawn("ffmpeg", ["-y", "-loglevel", "error", "-i", silent, "-i", wav, "-filter:a", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-t", total.toFixed(3), "-movflags", "+faststart", out], { stdio: "inherit" });
    p.on("close", (c) => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}`))));
  });
  fs.unlinkSync(silent);
  fs.unlinkSync(wav);
  await browser.close();
  return { frames, total, sec: (Date.now() - t0) / 1000, errors };
}
