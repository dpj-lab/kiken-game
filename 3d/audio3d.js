/* =========================================================
 * 3D避難モード：効果音（Web Audio で合成。音声ファイル不要）
 * ========================================================= */
let ctx = null;
let master = null;
let enabled = true;
let rumble = null;

export function initAudio() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(ctx.destination);
  // iOS のロック解除用に無音を鳴らす
  const b = ctx.createBuffer(1, 1, 22050);
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.connect(master);
  s.start(0);
}

export function setSoundEnabled(v) {
  enabled = v;
  if (master) master.gain.value = v ? 0.7 : 0;
}

export function isSoundEnabled() {
  return enabled;
}

function noiseBuffer(sec) {
  const len = Math.floor(ctx.sampleRate * sec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function tone(freq, start, dur, { type = "sine", vol = 0.2, attack = 0.01 } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + attack);
  g.gain.setValueAtTime(vol, start + dur - 0.04);
  g.gain.linearRampToValueAtTime(0, start + dur);
  o.connect(g).connect(master);
  o.start(start);
  o.stop(start + dur + 0.05);
}

/** 警報音（緊急速報“風”の2音交互。実在のチャイムとは異なる音） */
export function playAlarm(times = 4) {
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.05;
  for (let i = 0; i < times; i++) {
    tone(988, t0 + i * 0.5, 0.22, { type: "square", vol: 0.07 });
    tone(740, t0 + i * 0.5 + 0.25, 0.22, { type: "square", vol: 0.07 });
  }
}

/** 地鳴り（揺れている間ずっと） */
export function startRumble() {
  if (!ctx || rumble) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(2);
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 140;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(lp).connect(g).connect(master);
  src.start();
  rumble = { src, g };
}

export function setRumble(level) {
  if (!rumble) return;
  rumble.g.gain.setTargetAtTime(Math.max(0, level) * 0.9, ctx.currentTime, 0.1);
}

export function stopRumble() {
  if (!rumble) return;
  const r = rumble;
  rumble = null;
  r.g.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
  setTimeout(() => r.src.stop(), 1500);
}

function burst(dur, { freq = 800, q = 0.8, vol = 0.4, type = "bandpass", delay = 0 } = {}) {
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(dur);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

/** ドスン（重い物が倒れる） */
export function playThud(vol = 0.6) {
  if (!ctx) return;
  burst(0.5, { freq: 120, type: "lowpass", vol });
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(90, t);
  o.frequency.exponentialRampToValueAtTime(35, t + 0.4);
  g.gain.setValueAtTime(vol * 0.8, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.5);
}

/** パタッ（本などが落ちる） */
export function playTap(vol = 0.25) {
  if (!ctx) return;
  burst(0.08, { freq: 500 + Math.random() * 400, q: 1.5, vol });
}

/** ガシャーン（ガラス・陶器） */
export function playShatter(vol = 0.35) {
  if (!ctx) return;
  burst(0.35, { freq: 4200, q: 0.7, vol, type: "highpass" });
  const t0 = ctx.currentTime;
  for (let i = 0; i < 10; i++) {
    tone(2500 + Math.random() * 3500, t0 + Math.random() * 0.5, 0.06, { vol: vol * 0.25 });
  }
}

/** ジャリッ（ガラス片を踏む） */
export function playCrunch() {
  if (!ctx) return;
  burst(0.12, { freq: 3000, q: 1, vol: 0.18, type: "highpass" });
}

/** 足音 */
export function playStep() {
  if (!ctx) return;
  burst(0.07, { freq: 180, q: 1.2, vol: 0.2 });
}

/** 発見・回避のチャイム */
export function playChime() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.02;
  [659, 880, 1175].forEach((f, i) => tone(f, t + i * 0.11, 0.25, { type: "triangle", vol: 0.12 }));
}

/** 注意音 */
export function playWarn() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.02;
  tone(520, t, 0.12, { type: "triangle", vol: 0.12 });
  tone(390, t + 0.13, 0.16, { type: "triangle", vol: 0.12 });
}

/** カチッ（スイッチ・懐中電灯） */
export function playClick() {
  if (!ctx) return;
  burst(0.03, { freq: 2000, q: 2, vol: 0.3 });
}

/** ドアが開く */
export function playDoor() {
  if (!ctx) return;
  burst(0.05, { freq: 1500, q: 3, vol: 0.3 });
  const t = ctx.currentTime + 0.08;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(140, t);
  o.frequency.linearRampToValueAtTime(110, t + 0.6);
  g.gain.setValueAtTime(0.025, t);
  g.gain.linearRampToValueAtTime(0, t + 0.6);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.65);
}

/** クリアのファンファーレ */
export function playFanfare() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  const notes = [523, 659, 784, 1047, 784, 1047];
  const durs = [0.14, 0.14, 0.14, 0.3, 0.14, 0.5];
  let at = t;
  notes.forEach((f, i) => {
    tone(f, at, durs[i], { type: "triangle", vol: 0.14 });
    at += durs[i] + 0.02;
  });
}

/** ケガをしたときの衝撃音（ドン！＋ノイズ） */
export function playHurt() {
  if (!ctx) return;
  burst(0.25, { freq: 900, q: 0.6, vol: 0.5 });
  playThud(0.9);
  const t = ctx.currentTime + 0.05;
  tone(220, t, 0.18, { type: "sawtooth", vol: 0.08 });
  tone(150, t + 0.16, 0.3, { type: "sawtooth", vol: 0.08 });
}

/** アイテムを拾った・対策した */
export function playPickup() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.02;
  [784, 988, 1319, 1568].forEach((f, i) => tone(f, t + i * 0.07, 0.16, { type: "triangle", vol: 0.11 }));
}

/** ドクン（心拍：のこり10秒以下） */
export function playHeart() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.01;
  for (const [dt, v] of [[0, 0.5], [0.18, 0.35]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(70, t + dt);
    o.frequency.exponentialRampToValueAtTime(40, t + dt + 0.15);
    g.gain.setValueAtTime(v, t + dt);
    g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.18);
    o.connect(g).connect(master);
    o.start(t + dt);
    o.stop(t + dt + 0.2);
  }
}

/** タップした・ボタンを押した瞬間の軽い音 */
export function playSelect() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;
  tone(880, t, 0.07, { type: "sine", vol: 0.09, attack: 0.004 });
  tone(1320, t + 0.05, 0.08, { type: "sine", vol: 0.07, attack: 0.004 });
}

/** 遠すぎて届かないときの控えめな音 */
export function playNope() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.005;
  tone(330, t, 0.09, { type: "triangle", vol: 0.08 });
  tone(262, t + 0.09, 0.12, { type: "triangle", vol: 0.07 });
}

/** 装備した・対策完了（明るい上昇音） */
export function playSuccess() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.02;
  [659, 880, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.06, 0.18, { type: "triangle", vol: 0.1 }));
  tone(1760, t + 0.26, 0.25, { type: "sine", vol: 0.05 });
}

/* ---- 通学路編（tsugakuro）で追加 ---- */
/** 防災ホイッスル（高い音の2回吹き） */
export function playWhistle() {
  if (!ctx || !enabled) return;
  const t = ctx.currentTime;
  for (const [st, d] of [[0, 0.32], [0.42, 0.5]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(3100, t + st);
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 42;
    lg.gain.value = 90;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0, t + st);
    g.gain.linearRampToValueAtTime(0.16, t + st + 0.02);
    g.gain.setValueAtTime(0.16, t + st + d - 0.05);
    g.gain.linearRampToValueAtTime(0, t + st + d);
    o.connect(g).connect(master);
    o.start(t + st); lfo.start(t + st);
    o.stop(t + st + d + 0.05); lfo.stop(t + st + d + 0.05);
  }
}
/** 電線の火花（バチバチッ） */
export function playZap(vol = 0.3) {
  if (!ctx || !enabled) return;
  for (let i = 0; i < 4; i++) burst(0.05 + Math.random() * 0.05, { freq: 2500 + Math.random() * 2500, q: 1.2, vol: vol * (0.6 + Math.random() * 0.4), type: "highpass", delay: i * (0.05 + Math.random() * 0.06) });
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = "square";
  o.frequency.value = 120;
  g.gain.setValueAtTime(vol * 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.4);
}
