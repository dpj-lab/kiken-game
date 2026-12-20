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
import { makeBgm } from "./bgm.mjs";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright"); }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VCLOCK = fs.readFileSync(path.join(HERE, "vclock.js"), "utf8");
// 3d.html の ?v=（キャッシュバスター）。ゲームを更新すると変わるので、毎回 3d.html から読む
const V = (fs.readFileSync(path.join(HERE, "../../3d.html"), "utf8").match(/3d\/game3d\.js\?v=([\w-]+)/) || [])[1];
if (!V) throw new Error("3d.html から ?v= を読み取れませんでした");
/* 画質：?fx=3（最高。画面効果・部屋の照り返し・窓の光の筋）。ソフトウェア描画でも高画質で録る
 *  （指定しないとソフトウェア描画は軽い描画に落ちる）。環境変数 SHORTS_FX で変えられる */
const FX = Math.max(0, Math.min(3, Number(process.env.SHORTS_FX ?? 3)));
/** 冒頭のフックの長さ（秒）。ゲーム画面の切り抜き（危険の瞬間）に大きな一言を重ねる */
export const HOOK_LEN = 3;
/** フックで「問いかけ」が下の欄に出る時刻（秒） */
const HOOK_Q = 0.8;
/** 縦いっぱい（9:16）の映像の縦の画角（度）。ゲームは縦長の画面で 80 度にするが、
 *  横が狭く見えるので少し広げる（左右の家具・床の危険が入るように） */
const FOV = Number(process.env.SHORTS_FOV ?? 86);
const plain = (s) => String(s).replace(/<br>/g, "").replace(/<\/?em>/g, "").replace(/\*\*|!!|\+\+/g, "").replace(/\n/g, "");

/** 自動操縦（iframe の中で動く）：経路の点へ、なめらかに向きを変えながら歩く */
const PILOT = `(() => {
  const P = window.__pilot = { pts: [], tol: 0.12, aim: 0.55, turn: 3.2, pitch: -0.06, look: null, pressing: false, fov: FOV_DEG };
  const key = (t, k) => window.dispatchEvent(new KeyboardEvent(t, { key: k }));
  const release = () => { if (P.pressing) { key("keyup", "w"); P.pressing = false; } };
  const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  window.__pilotTick = (dt) => {
    const g = window.__g3d;
    if (!g) return;
    const pl = g.player;
    if (g.camera && g.camera.fov !== P.fov) { g.camera.fov = P.fov; g.camera.updateProjectionMatrix(); }
    // ゲームの目印（対策・アイテムのアイコン、タップできる物の光る輪）はカメラに写さない（スプライトはこの2種類だけ）。
    // 玄関の床の出口の矢印（ゲームの道案内）も写さない
    if (g.scene) g.scene.traverse((o) => {
      if (o.layers.isEnabled(31)) return;
      const exitArrow = o.isMesh && o.geometry && o.geometry.type === "PlaneGeometry" && o.geometry.parameters.width === 0.35 && Math.abs(o.position.z + 5.75) < 0.01;
      if (o.isSprite || exitArrow) o.layers.set(31);
    });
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

/* ゲームの画面表示はすべて出さない（講師の解説動画として見せる。字幕・札はスタジオ側で出す）
 *  覆う画面（ゲームオーバー・クリア・結果）は hidden の判定が変わらないよう visibility で隠す。
 *  画面の効果（赤いフラッシュ・煙・心拍・暗転）は残す */
const HIDE_CSS = `
  #pad, #look-hint, #hint-move, #hint-look, #btn-turn, #partintro, #btn-sound3d, #toast3d, #guide, #go-hint,
  #hud, #exit-dir, #minimap, #act, #gauge, #telop, #eew, #quake-msg, #head-guard, #ripples, #btn-test, #fade { display: none !important; }
  #gameover, #clear0, #clear1, #result, #confirm, #intro { visibility: hidden !important; }
  /* ケガの赤いフラッシュ：一瞬は強く、そのあとは薄くして、何が起きたか（倒れた本棚など）が見えるようにする
     （ゲームでは赤のまま残るが、動画ではこのあとに講師の解説を数秒のせるため） */
  .hurt.is-on { animation: shorts-hurt 1.1s ease-out forwards !important; }
  @keyframes shorts-hurt { 8% { opacity: 1; } 25% { opacity: 0.5; } 40% { opacity: 0.6; } 100% { opacity: 0.2; } }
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
  await page.evaluate((ep) => window.S.setup(ep), { no: ep.no, kicker: ep.kicker, title: ep.title, lesson: ep.lesson, tip: ep.tip });
  // 音の長さ：本編＋フックの下見（おとな編）＋フックの効果音のぶん、余裕をもたせる
  await page.evaluate((src) => { document.getElementById("game").src = src; }, `${BASE}/3d.html?fx=${FX}&alen=${Math.ceil(dur + 40)}`);
  const frameEl = await page.waitForSelector("#game");
  let gf = null;
  for (let i = 0; i < 200 && !gf; i++) { gf = await frameEl.contentFrame(); if (!gf || !gf.url().includes("3d.html")) { gf = null; await page.waitForTimeout(100); } }
  await gf.waitForFunction(() => window.__g3dReady === true && window.__g3d && window.__g3d.state === "title", null, { timeout: 180000 });
  await gf.addStyleTag({ content: HIDE_CSS });
  await gf.evaluate(PILOT.replace("FOV_DEG", String(FOV)));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].filter((i) => i.getAttribute("src")).every((i) => i.complete && i.naturalWidth > 0)); // フックの画像（src なし）は除く
  await gf.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await gf.evaluate(() => window.__vmanual());
  await gf.evaluate((v) => import(`/3d/audio3d.js?v=${v}`).then((m) => m.initAudio()), V);

  // ---- ffmpeg（映像だけ。音はあとで合わせる） ----
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const encoder = (file) => {
    const p = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
      "-c:v", "libx264", "-preset", draft ? "veryfast" : "medium", "-crf", draft ? "26" : "18", "-pix_fmt", "yuv420p", "-r", String(fps), file], { stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((res) => p.on("close", res));
    return {
      async write(buf) { if (!p.stdin.write(buf)) await new Promise((r) => p.stdin.once("drain", r)); },
      async end() { p.stdin.end(); await done; },
    };
  };
  const silent = out.replace(/\.mp4$/, ".video.mp4");
  const ff = encoder(silent);

  // ---- 監督（エピソードの台本から呼ぶ） ----
  const cues = []; // ナレーション台本づくり用：テロップ・スタンプが出た時刻
  const bgmSeg = []; // BGM を流す区間 [{ start, end }]
  const ov = { cap: "", capT: 0, stamp: null, focus: null, speed: null, badge: null, eye: null, zoom: null, shake: null, flash: null, exp: 1, pt: null, cta: null };
  let t = 0; // 本編の時刻
  let frames = 0;
  // 冒頭のフック：危険の瞬間のゲーム画面を、字幕・スタンプなしで撮っておく
  let ai = 0; // 何コマ目か（音の時刻＝ai / fps。ゲームの videoT と同じ。本編に入れない下見のコマも含む）
  const segs = []; // 本編に入れたコマの区間 [{ s, e }]（ジャンプカットで飛ばしたところで区切る。音もこの区間だけをつなぐ）
  let off = false; // true のあいだは本編に入れない（おとな編：フックに使う子ども編の危険を、先に下見で撮る）
  let arm = false; // true のあいだはフックの素材を撮る
  let ring = []; // フックの素材 { i, buf }（直前の数秒ぶんだけ残す）
  let hookWin = null; // フックに使うコマの区間 [start, end)
  const t0 = Date.now();
  const D = {
    fps,
    get t() { return t; },
    ov,
    g: (fn, arg) => gf.evaluate(fn, arg),
    async frame(rate = 1) {
      const vms = 1000 / fps;
      await gf.evaluate(([gms, vms]) => { window.__vstep(gms, vms); }, [vms * rate, vms]);
      if (!off) {
        const sg = segs[segs.length - 1];
        if (sg && sg.e === ai) sg.e = ai + 1; else segs.push({ s: ai, e: ai + 1 });
        await page.evaluate((f) => window.S.frame(f), { ...ov, t, dur });
        await ff.write(await page.screenshot({ type: "jpeg", quality: draft ? 80 : 94 }));
        t += 1 / fps;
        frames++;
        if (frames % fps === 0) process.stdout.write(`\r  ${ep.id}: ${t.toFixed(1)}s / ${dur}s  (${((Date.now() - t0) / frames).toFixed(0)}ms/コマ)   `);
      }
      if (arm) {
        await page.evaluate(() => document.body.classList.add("clean"));
        ring.push({ i: ai, buf: await page.screenshot({ type: "jpeg", quality: draft ? 80 : 92 }) });
        await page.evaluate(() => document.body.classList.remove("clean"));
        if (hookWin) { if (ai + 1 >= hookWin[1]) arm = false; }
        else while (ring.length && ring[0].i < ai - Math.round((HOOK_LEN + 2) * fps)) ring.shift();
      }
      ai++;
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
      const why = await gf.evaluate(() => {
        const g = window.__g3d, p = g && g.player;
        const go = document.getElementById("go-title");
        return g ? `state=${g.state} 位置=(${p.x.toFixed(2)}, ${p.z.toFixed(2)})${g.state === "dead" && go ? ` 理由=${go.textContent.trim()}` : ""}` : "";
      }).catch(() => "");
      console.warn(`\n  [警告] until がタイムアウト：${cond}  ${why}`);
      return false;
    },
    state: () => gf.evaluate(() => window.__g3d.state),
    /** 字幕（＝あとで録る講師の声の台本）。sfx=false で効果音なし */
    cap(text, { sfx = true } = {}) { if (ov.cap !== text) { ov.cap = text; ov.capT = t; cues.push({ t: +t.toFixed(2), type: "字幕", text: text || "（消える）" }); if (text && sfx) D.sfx("pop"); } },
    /** スタンプ：kind＝ng（✕）/ ok（◯） */
    stamp(kind, big = "") { ov.stamp = kind ? { kind, big, t } : null; if (kind) cues.push({ t: +t.toFixed(2), type: "スタンプ", text: `${kind === "ng" ? "✕" : "◯"} ${big}` }); },
    speed(label, slow = false) { ov.speed = label ? { label, slow } : null; },
    /** 左上の札：kind＝ng / ok / pre（地震の前） */
    badge(kind, label) { ov.badge = kind ? { kind, label } : null; },
    /** 目線の札（例：子ども目線 100cm） */
    eye(text) { ov.eye = text || null; },
    /** 映像の寄り（パンチイン）。s＝倍率、d＝かける秒数、ox/oy＝中心（％） */
    zoom(s, { d = 0.35, ox = 50, oy = 55 } = {}) {
      const cur = ov.zoom ? ov.zoom.s0 + (ov.zoom.s1 - ov.zoom.s0) * Math.min(1, (t - ov.zoom.t) / ov.zoom.d) : 1;
      ov.zoom = { s0: cur, s1: s, t, d, ox, oy };
    },
    /** 映像の明るさ（停電で暗い場面を見やすくする。1＝そのまま） */
    exposure(v = 1) { ov.exp = v; },
    /** 映像の揺れ（ぶつかった・倒れた瞬間） */
    shake(amp = 14, d = 0.5) { ov.shake = { amp, d, t }; },
    /** 最後：今日のポイント（sec 秒）→ 講義・研修の案内（sec2 秒） */
    async outro(sec = 3.2, sec2 = 4.6) { // 今日のポイント・講義の案内を、声で読み切れる長さ（1秒6〜7字）に
      D.speed(null); D.stamp(null); D.cap("", { sfx: false });
      ov.pt = { t };
      cues.push({ t: +t.toFixed(2), type: "今日のポイント", text: `${plain(ep.lesson)}／${plain(ep.tip)}` });
      D.sfx("whoosh");
      await D.hold(sec);
      ov.cta = { t };
      cues.push({ t: +t.toFixed(2), type: "講義・研修の案内", text: "体験して気づく、防災と安全の講義（養成校の講義・職員研修・学校や地域の体験授業）／ご依頼・ご相談はプロフィールから" });
      D.sfx("pop");
      await D.hold(sec2);
    },
    /** BGM を流す／止める（区間ごとに曲の頭から、フェードつき） */
    bgm(on) {
      const last = bgmSeg[bgmSeg.length - 1];
      if (on && !(last && last.end === null)) bgmSeg.push({ start: t, end: null });
      if (!on && last && last.end === null) last.end = t;
    },
    /** 本編に入れずに進める（on=true）。フックの素材の下見・ジャンプカットに使う */
    offscreen(on) { off = !!on; },
    /** ジャンプカット：fn の間は本編に入れず、戻るときに白く光らせる（早送りの代わり。途中の移動を見せない） */
    async cut(fn) {
      off = true;
      await fn();
      off = false;
      ov.flash = { t };
      D.sfx("swish");
      cues.push({ t: +t.toFixed(2), type: "カット", text: "（ジャンプカット）" });
    },
    /** ここからフックの素材（ゲーム画面だけ）を撮りはじめる（撮っている途中なら何もしない） */
    hookArm() { if (!hookWin && !arm) { arm = true; ring = []; } },
    /** 直前の HOOK_LEN 秒を、冒頭のフックに使う。trim：最後の何秒かを除く
     *  （ミスのあと、赤い画面からゲームオーバーの画面が出るまでの間。長いと止まって見えるので短くする） */
    hookMark({ trim = 0.7 } = {}) {
      if (hookWin) return;
      const end = ai - Math.max(1, Math.round(trim * fps));
      hookWin = [end - Math.round(HOOK_LEN * fps), end];
      arm = false;
    },
    sfx: (name) => gf.evaluate((n) => window.__sfx[n](), name),
    /** 経路を歩かせて、着くか状態が変わるまで進める */
    async walk(pts, { rate = 1, max = 20, pitch, tol = 0.12, aim = 0.55, stopOn = ["dead", "action", "exit", "clear"] } = {}) {
      await gf.evaluate(([pts, pitch, tol, aim]) => { window.__pilot.pts = pts.slice(); window.__pilot.tol = tol; window.__pilot.aim = aim; if (pitch !== undefined && pitch !== null) window.__pilot.pitch = pitch; }, [pts, pitch ?? null, tol, aim]);
      return D.until((s) => window.__pilot.pts.length === 0 || s.includes(window.__g3d.state), { rate, max, arg: stopOn });
    },
    /** 注目枠：3D の箱 [x0, x1, y0, y1, z0, z1] を今のカメラで画面に写した範囲を囲む（null で消す）。ok=true は緑 */
    async focus(box, label = "", ok = false) {
      if (!box) { ov.focus = null; return; }
      const r = await gf.evaluate(([x0, x1, y0, y1, z0, z1]) => {
        const cam = window.__g3d.camera;
        cam.updateMatrixWorld();
        const V = cam.position.constructor;
        const el = document.getElementById("c3d").getBoundingClientRect();
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
        for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
          const v = new V(x, y, z).project(cam);
          const sx = el.left + (v.x + 1) / 2 * el.width, sy = el.top + (1 - v.y) / 2 * el.height;
          a = Math.min(a, sx); b = Math.min(b, sy); c = Math.max(c, sx); d = Math.max(d, sy);
        }
        // 画面の中におさめる（ラベルの分、上は少しあける）
        a = Math.max(8, a); b = Math.max(56, b); c = Math.min(el.width - 8, c); d = Math.min(el.height - 8, d);
        return { x: a, y: b, w: c - a, h: d - b };
      }, box);
      ov.focus = { ...r, label, ok, t };
    },
    look: (x, z, pitch) => gf.evaluate(([x, z, p]) => { window.__pilot.look = [x, z]; if (p !== undefined && p !== null) window.__pilot.pitch = p; }, [x, z, pitch ?? null]),
    /** ゲームの関数を呼ぶ */
    // 非同期の関数（doAction など）はコマ送り中に完了を待つと止まるので、戻り値の Promise は待たない
    call: (fn, arg) => gf.evaluate(([src, arg]) => { const r = (0, eval)(`(${src})`)(arg); return r && typeof r.then === "function" ? null : r; }, [fn.toString(), arg ?? null]),
    click: (sel) => gf.evaluate((s) => document.querySelector(s).click(), sel),
  };

  await ep.script(D);
  const total = t;
  // ---- 冒頭のフック（3秒）：撮っておいたゲーム画面に、大きな一言と問いかけを重ねて描く ----
  // おとな編の映像は、対策する前（子ども編）の危険。画面の左下に「対策なしだと…」と出す
  const H = ep.hookMain && hookWin ? { chip: ep.hookChip, main: ep.hookMain, q: ep.hookQ, qT: HOOK_Q, ok: !!ep.measure, label: ep.measure ? "対策なしだと…" : "" } : null;
  const lead = H ? HOOK_LEN : 0;
  const hookFile = out.replace(/\.mp4$/, ".hook.mp4");
  const hookSfx = ai / fps + 1.0; // フックの効果音は、本編のあとの空いた時刻に鳴らして切り出す
  if (H) {
    const src = ring.filter((f) => f.i >= hookWin[0] && f.i < hookWin[1]);
    const n = Math.round(HOOK_LEN * fps);
    if (!src.length) throw new Error("フックの素材が撮れていません（hookArm / hookMark を確認）");
    if (src.length < n) console.warn(`\n  [警告] フックの素材が ${src.length} / ${n} コマしかありません（最初のコマで埋めます）`);
    const pad = Math.max(0, n - src.length);
    await page.evaluate((h) => window.S.hook(h), H);
    const hv = encoder(hookFile);
    let last = null;
    for (let i = 0; i < n; i++) {
      const f = src[Math.max(0, Math.min(src.length - 1, i - pad))];
      const url = f === last ? null : `data:image/jpeg;base64,${f.buf.toString("base64")}`;
      last = f;
      await page.evaluate(([u, tt]) => window.S.hookFrame(u, tt), [url, i / fps]);
      await hv.write(await page.screenshot({ type: "jpeg", quality: draft ? 80 : 94 }));
    }
    await hv.end();
    await gf.evaluate(([a, q, len]) => { window.__sfx.hit(a); window.__sfx.pop(a + q); window.__sfx.whoosh(a + len - 0.32); }, [hookSfx, HOOK_Q, HOOK_LEN]);
  }
  // ナレーション用の時刻は、完成動画（冒頭にフックがつく）の時刻にそろえる
  const cueOut = [];
  if (H) cueOut.push({ t: 0, type: "フック", text: `［${H.chip}］${plain(H.main)}` }, { t: HOOK_Q, type: "フック（問いかけ）", text: plain(H.q) });
  for (const c of cues) cueOut.push({ ...c, t: +(c.t + lead).toFixed(2) });
  for (const g of bgmSeg) cueOut.push({ t: +(g.start + lead).toFixed(2), type: "BGM", text: "スタート" });
  cueOut.sort((a, b) => a.t - b.t);
  fs.writeFileSync(out.replace(/\.mp4$/, ".cues.json"), JSON.stringify({ id: ep.id, total: +(total + lead).toFixed(2), cues: cueOut }, null, 2));
  await ff.end();
  process.stdout.write("\n");

  // ---- 音を書き出して合わせる ----
  const wavB64 = await gf.evaluate(() => window.__renderAudio());
  const wav = out.replace(/\.mp4$/, ".wav");
  fs.writeFileSync(wav, Buffer.from(wavB64, "base64"));
  const bgmWav = path.join(HERE, "out", "bgm.wav");
  if (!fs.existsSync(bgmWav)) await makeBgm(bgmWav);
  for (const g of bgmSeg) if (g.end === null) g.end = total;

  // フックの音は、同じ WAV を別の入力として開いて切り出す（asplit で分けると、BGM を混ぜたときに本編の音が切れた）
  const ins = ["-i", silent, "-i", wav, "-i", bgmWav];
  if (H) ins.push("-i", hookFile, "-i", wav, "-i", wav);
  const fc = [];
  // 本編の音：本編に入れたコマの区間だけをつなぐ（おとな編の下見・ジャンプカットで飛ばしたところは入れない）
  const mainAudio = (inp, label) => {
    if (!segs.length) return [`anullsrc=r=48000:cl=stereo,atrim=0:${total.toFixed(4)}[${label}]`];
    const f = segs.map((g, i) => `[${inp}:a]atrim=${(g.s / fps).toFixed(4)}:${(g.e / fps).toFixed(4)},asetpts=PTS-STARTPTS${segs.length > 1 ? ",afade=t=in:d=0.01" : ""}[${label}${i}]`);
    f.push(`${segs.map((g, i) => `[${label}${i}]`).join("")}concat=n=${segs.length}:v=0:a=1[${label}]`);
    return f;
  };
  fc.push(...mainAudio(1, "mn"));
  // BGM：区間ごとに曲の頭から。効果音より控えめに
  const bl = [];
  bgmSeg.forEach((g, i) => {
    const len = Math.max(0.2, g.end - g.start);
    const ms = Math.round(g.start * 1000);
    fc.push(`[2:a]atrim=0:${len.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.12,afade=t=out:st=${Math.max(0, len - 0.45).toFixed(3)}:d=0.45,volume=0.32,adelay=${ms}|${ms}[b${i}]`);
    bl.push(`[b${i}]`);
  });
  fc.push(`[mn]${bl.join("")}amix=inputs=${bl.length + 1}:normalize=0:duration=first[ma]`);
  if (H) {
    // フックの音：危険の瞬間のゲームの音＋文字が出るときの効果音
    fc.push(`[4:a]atrim=${(hookWin[0] / fps).toFixed(4)}:${(hookWin[1] / fps).toFixed(4)},asetpts=PTS-STARTPTS[h1]`);
    fc.push(`[5:a]atrim=${hookSfx.toFixed(4)}:${(hookSfx + HOOK_LEN).toFixed(4)},asetpts=PTS-STARTPTS[h2]`);
    fc.push(`[h1][h2]amix=inputs=2:normalize=0:duration=first[ha]`);
    fc.push(`[3:v]null[hv]`);
    fc.push(`[0:v]fade=t=in:st=0:d=0.18:color=white[mv]`);
    fc.push(`[hv][ha][mv][ma]concat=n=2:v=1:a=1[v][a0]`);
  } else fc.push(`[0:v]null[v]`, `[ma]anull[a0]`);
  fc.push(`[a0]loudnorm=I=-16:TP=-1.5:LRA=11[a]`);
  const full = total + lead;
  await new Promise((res, rej) => {
    const p = spawn("ffmpeg", ["-y", "-loglevel", "error", ...ins, "-filter_complex", fc.join(";"), "-map", "[v]", "-map", "[a]",
      "-c:v", "libx264", "-preset", draft ? "veryfast" : "medium", "-crf", draft ? "26" : "18", "-pix_fmt", "yuv420p", "-r", String(fps),
      "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-t", full.toFixed(3), "-movflags", "+faststart", out], { stdio: "inherit" });
    p.on("close", (c) => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}`))));
  });
  // BGM なしの版（効果音だけ）：あとで講師の声やアプリの音楽を重ねる用。映像は上の書き出しをそのまま使う
  if (!draft) {
    const nb = out.replace(/\.mp4$/, "-nobgm.mp4");
    const ins2 = ["-i", out, "-i", wav];
    const fc2 = [...mainAudio(1, "mn")];
    if (H) {
      ins2.push("-i", wav, "-i", wav);
      fc2.push(`[2:a]atrim=${(hookWin[0] / fps).toFixed(4)}:${(hookWin[1] / fps).toFixed(4)},asetpts=PTS-STARTPTS[h1]`);
      fc2.push(`[3:a]atrim=${hookSfx.toFixed(4)}:${(hookSfx + HOOK_LEN).toFixed(4)},asetpts=PTS-STARTPTS[h2]`);
      fc2.push(`[h1][h2]amix=inputs=2:normalize=0:duration=first[ha]`, `[ha][mn]concat=n=2:v=0:a=1[a0]`);
    } else fc2.push(`[mn]anull[a0]`);
    fc2.push(`[a0]loudnorm=I=-20:TP=-2:LRA=11[a]`); // 声を重ねる余裕を残して、少し小さめに
    await new Promise((res, rej) => {
      const p = spawn("ffmpeg", ["-y", "-loglevel", "error", ...ins2, "-filter_complex", fc2.join(";"), "-map", "0:v", "-map", "[a]",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-t", full.toFixed(3), "-movflags", "+faststart", nb], { stdio: "inherit" });
      p.on("close", (c) => (c === 0 ? res() : rej(new Error(`ffmpeg ${c}`))));
    });
  }
  if (!process.env.SHORTS_KEEP) { // SHORTS_KEEP=1 で途中のファイル（映像だけ・音・フック）を残す（調べるとき用）
    fs.unlinkSync(silent);
    fs.unlinkSync(wav);
    if (H) fs.unlinkSync(hookFile);
  }
  await browser.close();
  return { frames, total, sec: (Date.now() - t0) / 1000, errors };
}
