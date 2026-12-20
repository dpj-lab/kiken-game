/* =========================================================
 * 切り抜き動画の録画用：ゲームの時計をコマ送りで動かす（Playwright の addInitScript で注入）
 *  - performance.now / Date.now / requestAnimationFrame / setTimeout を仮想時間に置きかえる
 *  - Web Audio は OfflineAudioContext に置きかえ、currentTime を「動画の時刻」にする
 *    → 録画の最後に startRendering() で効果音をそのまま WAV に書き出せる
 *  - window.__vstep(gameMs, videoMs)：ゲームを gameMs、動画を videoMs 進めて1コマ描く
 *    （gameMs を videoMs より大きくすると早送り、小さくするとスローになる）
 * 3d.html 以外のページ（スタジオ側）には何もしない
 * ========================================================= */
(() => {
  if (!/\/3d\.html$/.test(location.pathname)) return;
  const realSetInterval = window.setInterval.bind(window);
  const realClearInterval = window.clearInterval.bind(window);
  let gameT = 0;
  let videoT = 0;
  performance.now = () => gameT;
  const D0 = Date.now();
  Date.now = () => D0 + gameT;

  let rafQ = [];
  let rafId = 1;
  window.requestAnimationFrame = (cb) => { rafQ.push([rafId, cb]); return rafId++; };
  window.cancelAnimationFrame = (id) => { rafQ = rafQ.filter((x) => x[0] !== id); };
  const timers = new Map();
  let tid = 1;
  window.setTimeout = (fn, ms = 0, ...a) => { const id = tid++; timers.set(id, { due: gameT + (+ms || 0), fn, a }); return id; };
  window.clearTimeout = (id) => { timers.delete(id); };

  function step(gameMs, videoMs) {
    gameT += gameMs;
    videoT += videoMs;
    for (const [id, t] of [...timers]) {
      if (t.due > gameT) continue;
      timers.delete(id);
      try { if (typeof t.fn === "function") t.fn(...t.a); } catch (e) { console.error(e); }
    }
    const q = rafQ;
    rafQ = [];
    for (const [, cb] of q) { try { cb(gameT); } catch (e) { console.error(e); } }
  }
  // 録画が始まるまでは、実時間で自動的に進める（読み込み・シェーダーの準備）
  // 自動モードでは動画の時刻は進めない（音は録画開始から）
  let auto = realSetInterval(() => step(33.3, 0), 30);
  window.__vmanual = () => { if (auto) realClearInterval(auto); auto = null; };
  // 早送り：1コマのゲーム時間が長いときは 40ms 以下に分けて進め、最後の1回だけ描画する
  //  画面効果（3d/post.js）があるときは、その最後の描画（post.render）だけを止める。
  //  renderer.render ごと止めると、途中のコマで走る「部屋の照り返しの撮影」（CubeCamera）まで空になるため
  window.__vstep = (gameMs, videoMs) => {
    const n = Math.max(1, Math.ceil(gameMs / 40));
    const g = window.__g3d;
    const o = g && g.post && g.post.available ? g.post : g && g.renderer;
    const render = o && o.render;
    for (let i = 0; i < n; i++) {
      if (o && i < n - 1) o.render = () => {};
      try { if (window.__pilotTick) window.__pilotTick(gameMs / n / 1000); step(gameMs / n, i === n - 1 ? videoMs : 0); } finally { if (o) o.render = render; }
    }
  };
  window.__vtime = () => ({ gameT, videoT });

  // ---- 音：OfflineAudioContext に録音する ----
  const SR = 44100;
  const LEN = Number(new URLSearchParams(location.search).get("alen")) || 40;
  const oc = new OfflineAudioContext(2, SR * LEN, SR);
  Object.defineProperty(oc, "currentTime", { get: () => videoT / 1000 });
  Object.defineProperty(oc, "state", { get: () => "running" });
  oc.resume = () => Promise.resolve();
  oc.suspend = () => Promise.resolve();
  oc.close = () => Promise.resolve();
  const AC = function () { return oc; };
  window.AudioContext = AC;
  window.webkitAudioContext = AC;
  const P = AudioScheduledSourceNode.prototype;
  const st = P.start;
  const sp = P.stop;
  const now = () => videoT / 1000;
  P.start = function (when = 0, ...r) { return st.call(this, Math.max(when || 0, now()), ...r); };
  P.stop = function (when) { return sp.call(this, when ? Math.max(when, now()) : now()); };

  // 動画用の効果音（スタジオから呼ぶ）
  const bus = oc.createGain();
  bus.gain.value = 0.55;
  bus.connect(oc.destination);
  function tone(freq, t, dur, { type = "sine", vol = 0.3, slide = 0 } = {}) {
    const o = oc.createOscillator();
    const g = oc.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    st.call(o, t);
    sp.call(o, t + dur + 0.05);
  }
  function noise(t, dur, { vol = 0.2, f = 1200, q = 0.8 } = {}) {
    const len = Math.floor(SR * dur);
    const buf = oc.createBuffer(1, len, SR);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = oc.createBufferSource();
    s.buffer = buf;
    const bp = oc.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = f;
    bp.Q.value = q;
    const g = oc.createGain();
    g.gain.value = vol;
    s.connect(bp).connect(g).connect(bus);
    st.call(s, t);
  }
  // at（秒）を渡すと、その時刻に鳴らす（冒頭のフックの効果音は、本編のあとの空いた時刻に鳴らして切り出す）
  window.__sfx = {
    // よーい（ピッ・ピッ）→ スタート（ピー）
    ready(at) { const t = at ?? now(); tone(880, t, 0.14, { type: "triangle", vol: 0.35 }); tone(880, t + 0.5, 0.14, { type: "triangle", vol: 0.35 }); },
    go(at) { const t = at ?? now(); tone(1320, t, 0.55, { type: "triangle", vol: 0.4 }); tone(660, t, 0.55, { type: "sine", vol: 0.15 }); },
    pop(at) { const t = at ?? now(); tone(620, t, 0.09, { type: "sine", vol: 0.22, slide: 1.6 }); },
    whoosh(at) { noise(at ?? now(), 0.35, { vol: 0.35, f: 900, q: 0.6 }); },
    swish(at) { noise(at ?? now(), 0.16, { vol: 0.2, f: 1500, q: 0.7 }); },
    buzzer(at) { const t = at ?? now(); tone(196, t, 0.42, { type: "square", vol: 0.12 }); tone(185, t + 0.05, 0.4, { type: "sawtooth", vol: 0.08 }); },
    clear(at) { const t = at ?? now(); [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.11, 0.32 + (i === 3 ? 0.4 : 0), { type: "triangle", vol: 0.3 })); },
    tick(at) { const t = at ?? now(); tone(1800, t, 0.04, { type: "square", vol: 0.06 }); },
    // 冒頭のフック：文字がドンと出る（低い衝撃音＋短いノイズ＋高いアクセント）
    hit(at) { const t = at ?? now(); tone(150, t, 0.5, { type: "sine", vol: 0.6, slide: 0.3 }); noise(t, 0.16, { vol: 0.55, f: 260, q: 0.7 }); tone(1180, t, 0.12, { type: "triangle", vol: 0.12, slide: 0.8 }); },
  };

  window.__renderAudio = async () => {
    const buf = await oc.startRendering();
    const n = buf.length;
    const ch = [buf.getChannelData(0), buf.getChannelData(1)];
    const out = new DataView(new ArrayBuffer(44 + n * 4));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); out.setUint32(4, 36 + n * 4, true); w(8, "WAVE"); w(12, "fmt ");
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
    out.setUint32(24, SR, true); out.setUint32(28, SR * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true);
    w(36, "data"); out.setUint32(40, n * 4, true);
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) { const v = Math.max(-1, Math.min(1, ch[c][i])); out.setInt16(o, v * 32767, true); o += 2; }
    const bytes = new Uint8Array(out.buffer);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
})();
