/* =========================================================
 * 全ステージ共通の入力（CLAUDE.md 5章）
 *  - 移動パッド（setPointerCapture：指が枠の外に出ても離すまで移動）
 *  - 画面のドラッグで見回し／タップで3D上の対象を直接操作（pointerId ごとに独立）
 *    12px 未満の移動・350ms 以内（event.timeStamp）で離したらタップ。6px 動くまで視点を回さない
 *  - キーボード：WASD・矢印・Q/E、Enter / Space / F（アクション）、R（ふりかえる）
 * ========================================================= */
export const TAP_MOVE = 12;
export const TAP_TIME = 350;
export const LOOK_DEAD = 6;

const KEYMAP = {
  w: "f", arrowup: "f", s: "b", arrowdown: "b", a: "l", d: "r", arrowleft: "tl", arrowright: "tr", q: "tl", e: "tr",
};

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {HTMLElement} o.pad
 * @param {HTMLElement} o.knob
 * @param {() => boolean} o.canMove   移動・見回しを受け付ける状態か（play / action / intro など）
 * @param {(dx:number, dy:number) => void} o.onLook  見回し（画面上の移動量 px）
 * @param {(x:number, y:number) => void} o.onTap
 * @param {(x:number, y:number) => void} [o.onHover]  マウスを押さずに動かしたとき
 * @param {() => boolean} o.onActionKey  Enter/Space/F。処理したら true
 * @param {() => void} o.onTurnKey  R キー
 */
export function createInput(o) {
  const { canvas, pad, knob } = o;
  const joy = { x: 0, y: 0, id: null };
  const keys = new Set();
  const moveVec = { f: 0, s: 0 };

  function padMove(e) {
    const r = pad.getBoundingClientRect();
    const max = r.width * 0.36;
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx *= max / len;
      dy *= max / len;
    }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    const nx = dx / max;
    const ny = -dy / max;
    const m = Math.hypot(nx, ny);
    joy.x = m < 0.15 ? 0 : nx;
    joy.y = m < 0.15 ? 0 : ny;
  }
  function padEnd(e) {
    if (joy.id !== e.pointerId) return;
    joy.id = null;
    joy.x = joy.y = 0;
    knob.style.transform = "";
    pad.classList.remove("is-active");
  }
  pad.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (joy.id != null) return;
    joy.id = e.pointerId;
    try { pad.setPointerCapture?.(e.pointerId); } catch { /* 取り込めないポインタ */ }
    pad.classList.add("is-active");
    padMove(e);
  });
  pad.addEventListener("pointermove", (e) => { if (joy.id === e.pointerId) padMove(e); });
  pad.addEventListener("pointerup", padEnd);
  pad.addEventListener("pointercancel", padEnd);
  pad.addEventListener("lostpointercapture", padEnd);

  function stop() {
    moveVec.f = moveVec.s = 0;
    joy.x = joy.y = 0;
    joy.id = null;
    knob.style.transform = "";
    pad.classList.remove("is-active");
    keys.clear();
  }

  const touches = new Map(); // pointerId → { sx, sy, x, y, t, moved, look }
  let lookId = null;
  canvas.addEventListener("pointerdown", (e) => {
    touches.set(e.pointerId, { sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, t: e.timeStamp, moved: 0, look: false });
    if (lookId === null) lookId = e.pointerId;
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 取り込めないポインタ */ }
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = touches.get(e.pointerId);
    if (!p) {
      if (e.pointerType === "mouse" && o.onHover) o.onHover(e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
    if (e.pointerId !== lookId) return;
    if (!p.look && p.moved < LOOK_DEAD) return;
    p.look = true;
    if (o.canMove()) o.onLook(dx, dy);
  });
  function endPointer(e, cancelled) {
    const p = touches.get(e.pointerId);
    if (!p) return;
    touches.delete(e.pointerId);
    if (lookId === e.pointerId) lookId = touches.size ? touches.keys().next().value : null;
    p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
    const isTap = !cancelled && p.moved < TAP_MOVE && e.timeStamp - p.t <= TAP_TIME;
    if (isTap) o.onTap(e.clientX, e.clientY);
  }
  canvas.addEventListener("pointerup", (e) => endPointer(e, false));
  canvas.addEventListener("pointercancel", (e) => endPointer(e, true));
  canvas.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") canvas.classList.remove("is-hover"); });

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if ((k === "enter" || k === " " || k === "f") && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) {
      if (o.onActionKey()) {
        e.preventDefault();
        return;
      }
    }
    if (e.target instanceof HTMLInputElement) return;
    if (k === "r") {
      o.onTurnKey();
      return;
    }
    if (KEYMAP[k] && o.canMove()) {
      keys.add(KEYMAP[k]);
      if (k.startsWith("arrow")) e.preventDefault();
    }
  });
  window.addEventListener("keyup", (e) => { const v = KEYMAP[e.key.toLowerCase()]; if (v) keys.delete(v); });
  window.addEventListener("blur", () => keys.clear());
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  document.addEventListener("dblclick", (e) => e.preventDefault());

  /** 移動の入力があるか（ゲージの中止判定に使う） */
  const moveActive = () => Math.hypot(joy.x, joy.y) > 0.3 || keys.has("f") || keys.has("b") || keys.has("l") || keys.has("r");

  /**
   * 1フレーム分の入力を読む（なめらかに追従）。
   * @returns {{ f:number, s:number, mag:number, turn:number }} f,s は正規化済みの向き、mag は強さ 0〜1
   */
  function read(dt) {
    const turn = (keys.has("tl") ? 1 : 0) - (keys.has("tr") ? 1 : 0);
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    const tf = clamp(joy.y + (keys.has("f") ? 1 : 0) - (keys.has("b") ? 1 : 0));
    const ts = clamp(joy.x + (keys.has("r") ? 1 : 0) - (keys.has("l") ? 1 : 0));
    const kk = Math.min(1, dt * 14);
    moveVec.f += (tf - moveVec.f) * kk;
    moveVec.s += (ts - moveVec.s) * kk;
    if (Math.abs(tf) + Math.abs(ts) < 0.01 && Math.hypot(moveVec.f, moveVec.s) < 0.08) moveVec.f = moveVec.s = 0;
    const n = Math.hypot(moveVec.f, moveVec.s);
    if (n < 0.01) return { f: 0, s: 0, mag: 0, turn };
    return { f: moveVec.f / n, s: moveVec.s / n, mag: Math.min(1, n), turn };
  }

  return { joy, keys, moveVec, stop, moveActive, read };
}
