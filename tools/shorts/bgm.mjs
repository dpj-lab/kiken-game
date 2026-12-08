/* =========================================================
 * 切り抜き動画の BGM（オリジナル曲）を Web Audio で合成して WAV に書き出す
 *   node tools/shorts/bgm.mjs   → tools/shorts/out/bgm.wav
 *
 * 曲のイメージ：テンポの速い、明るいギターロック（176 BPM・ニ長調・8ビート）。
 * 既存曲のメロディ・コード進行・リフは使っていない（コードはよくある I・IV・V・vi の組み合わせ、
 * リードはコードの構成音から規則的に作ったオリジナルのフレーズ）。
 * 構成：A（8小節：ドラム＋ベース＋ギターの刻み）→ B（8小節：リードとクラッシュでもり上がる）をくり返す
 * ========================================================= */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require("/opt/node-tools/node_modules/playwright"); }
const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function makeBgm(out = path.join(HERE, "out", "bgm.wav"), { seconds = 48 } = {}) {
  const browser = await pw.chromium.launch();
  const page = await browser.newPage();
  const b64 = await page.evaluate(async (SEC) => {
    const SR = 44100;
    const ac = new OfflineAudioContext(2, SR * SEC, SR);
    const BPM = 176;
    const beat = 60 / BPM;
    const bar = beat * 4;
    const master = ac.createGain();
    master.gain.value = 0.8;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.12;
    master.connect(comp).connect(ac.destination);
    const bus = (vol, pan = 0) => { const g = ac.createGain(); g.gain.value = vol; const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(master); return g; };

    // ---- 音色 ----
    const noiseBuf = (() => { const b = ac.createBuffer(1, SR, SR); const d = b.getChannelData(0); for (let i = 0; i < SR; i++) d[i] = Math.random() * 2 - 1; return b; })();
    const drumBus = bus(0.9);
    function kick(t) {
      const o = ac.createOscillator(); const g = ac.createGain();
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(1.0, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g).connect(drumBus); o.start(t); o.stop(t + 0.25);
    }
    function noise(t, dur, { type = "highpass", f = 7000, q = 0.7, vol = 0.3, dest = drumBus } = {}) {
      const s = ac.createBufferSource(); s.buffer = noiseBuf;
      const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(fl).connect(g).connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
    }
    function snare(t, vol = 0.55) {
      noise(t, 0.16, { type: "bandpass", f: 2200, q: 0.6, vol });
      const o = ac.createOscillator(); const g = ac.createGain(); o.frequency.value = 190;
      g.gain.setValueAtTime(vol * 0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.connect(g).connect(drumBus); o.start(t); o.stop(t + 0.1);
    }
    const hat = (t, open = false) => noise(t, open ? 0.18 : 0.035, { f: 8000, vol: open ? 0.13 : 0.1 });
    const crash = (t) => noise(t, 1.4, { f: 5000, vol: 0.2 });

    const distCurve = (() => { const n = 1024; const c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * 3.2); } return c; })();
    function guitarBus(pan) {
      const ws = ac.createWaveShaper(); ws.curve = distCurve; ws.oversample = "2x";
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3400; lp.Q.value = 0.5;
      const hp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 110;
      ws.connect(lp).connect(hp).connect(bus(0.16, pan));
      return ws;
    }
    const gL = guitarBus(-0.55), gR = guitarBus(0.55);
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    /** パワーコード（ルート＋5度＋オクターブ）。mute=ブリッジミュートの短い音 */
    function power(t, root, dur, { mute = false, vol = 0.5 } = {}) {
      for (const [dest, det] of [[gL, -6], [gR, 7]]) {
        for (const iv of [0, 7, 12]) {
          const o = ac.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz(root + iv); o.detune.value = det;
          const g = ac.createGain(); const d = mute ? Math.min(dur, 0.12) : dur;
          g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006);
          g.gain.setTargetAtTime(mute ? 0 : vol * 0.6, t + 0.01, mute ? 0.04 : 0.3);
          g.gain.setTargetAtTime(0, t + d, 0.02);
          o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.15);
        }
      }
    }
    const bassBus = (() => { const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; lp.Q.value = 1.2; lp.connect(bus(0.42)); return lp; })();
    function bass(t, m, dur) {
      const o = ac.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz(m);
      const s = ac.createOscillator(); s.type = "square"; s.frequency.value = hz(m - 12);
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.005); g.gain.setTargetAtTime(0.0, t + dur * 0.8, 0.02);
      o.connect(g); s.connect(g); g.connect(bassBus); o.start(t); s.start(t); o.stop(t + dur + 0.1); s.stop(t + dur + 0.1);
    }
    const leadBus = (() => {
      const d = ac.createDelay(); d.delayTime.value = beat * 0.75; const fb = ac.createGain(); fb.gain.value = 0.25;
      const out = bus(0.13, 0.15); d.connect(fb).connect(d); d.connect(out);
      const inp = ac.createGain(); inp.connect(out); inp.connect(d); return inp;
    })();
    function lead(t, m, dur) {
      for (const [type, det, v] of [["square", 0, 0.35], ["triangle", 8, 0.5]]) {
        const o = ac.createOscillator(); o.type = type; o.frequency.value = hz(m); o.detune.value = det;
        const vib = ac.createOscillator(); vib.frequency.value = 5.5; const vg = ac.createGain(); vg.gain.value = 6; vib.connect(vg).connect(o.detune);
        const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.setTargetAtTime(v * 0.7, t + 0.02, 0.1); g.gain.setTargetAtTime(0, t + dur, 0.03);
        o.connect(g).connect(leadBus); o.start(t); vib.start(t); o.stop(t + dur + 0.2); vib.stop(t + dur + 0.2);
      }
    }

    // ---- 曲（ニ長調。コードはルートの MIDI 番号と、長調/短調） ----
    const G = [43, "M"], A = [45, "M"], Fm = [42, "m"], Bm = [47, "m"], D = [38, "M"], Em = [40, "m"];
    const SEC_A = [G, A, Fm, Bm, G, A, D, D];
    const SEC_B = [Bm, G, D, A, Bm, G, Em, A];
    const tones = ([r, q]) => [r, r + (q === "M" ? 4 : 3), r + 7];
    const RHY = [1, 0, 1, 1, 0, 1, 1, 0]; // 8分音符の刻み（1＝アクセント、0＝ミュート）
    const LEAD_IDX = [2, 1, 2, 3, 2, 1, 0, 1]; // 構成音の順番（オリジナルの動き）
    const LEAD_RHY = [1, 0, 1, 1, 0, 1, 0, 1];
    let t = 0.02;
    let barNo = 0;
    while (t < SEC - bar) {
      const inB = Math.floor(barNo / 8) % 2 === 1;
      const ch = (inB ? SEC_B : SEC_A)[barNo % 8];
      const root = ch[0];
      if (barNo % 8 === 0) crash(t);
      for (let i = 0; i < 8; i++) {
        const tt = t + i * beat / 2;
        // ドラム：1・2拍裏・3拍でキック、2・4拍でスネア、8分のハイハット
        if (i === 0 || i === 3 || i === 4 || (inB && i === 7)) kick(tt);
        if (i === 2 || i === 6) snare(tt);
        if (barNo % 8 === 7 && i >= 6) snare(tt + beat / 4, 0.35); // フィル
        hat(tt, i === 7 && barNo % 2 === 1);
        // ギターとベース
        power(tt, root + 12, beat / 2, { mute: RHY[i] === 0, vol: RHY[i] ? 0.5 : 0.32 });
        bass(tt, root, beat / 2);
        // リード（B だけ）
        if (inB && LEAD_RHY[i]) {
          const tn = tones(ch).map((n) => n + 36);
          const n = LEAD_IDX[(i + barNo) % 8];
          lead(tt, n === 3 ? tn[0] + 12 : tn[n], beat / 2 * (LEAD_RHY[(i + 1) % 8] ? 1 : 2) * 0.9);
        }
      }
      t += bar;
      barNo++;
    }
    const buf = await ac.startRendering();
    const n = buf.length;
    const ch = [buf.getChannelData(0), buf.getChannelData(1)];
    const dv = new DataView(new ArrayBuffer(44 + n * 4));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); dv.setUint32(4, 36 + n * 4, true); w(8, "WAVE"); w(12, "fmt ");
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
    dv.setUint32(24, SR, true); dv.setUint32(28, SR * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);
    w(36, "data"); dv.setUint32(40, n * 4, true);
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) { dv.setInt16(o, Math.max(-1, Math.min(1, ch[c][i])) * 32767, true); o += 2; }
    const bytes = new Uint8Array(dv.buffer);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, seconds);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  await browser.close();
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const p = await makeBgm();
  console.log(`BGM を書き出しました：${path.relative(process.cwd(), p)}`);
}
