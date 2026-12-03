/* =========================================================
 * 講義導入校向けの「合言葉（簡易パスコード）」による解放
 *  - 照合は SHA-256（ソルト＋合言葉）。crypto.subtle が使えない環境（http の社内LANなど）では
 *    下の小さな実装で計算する
 *  - 解放状態は localStorage の kiken3d-unlock-<stage-id> に保存
 *  - ?code=合言葉 … 照合して解放（講義のQRコード用）
 *  - ?unlock=1   … 実機確認・テスト用。その回だけ合言葉の入力をスキップ（保存はしない）
 *  ※ 本当の保護ではない（静的配信のため）。stages/index.js の注意書きを参照
 * ========================================================= */
import { PASSCODE_ENABLED, stageById } from "../stages/index.js?v=20261206";

const keyOf = (id) => `kiken3d-unlock-${id}`;

/* ---- SHA-256（crypto.subtle が無いとき用の最小実装） ---- */
function sha256Fallback(str) {
  const bytes = new TextEncoder().encode(str);
  const K = [];
  const H = [];
  const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
  for (let n = 2, c = 0; c < 64; n++) {
    let prime = true;
    for (let i = 2; i * i <= n; i++) if (n % i === 0) { prime = false; break; }
    if (!prime) continue;
    if (c < 8) H[c] = frac(Math.pow(n, 1 / 2));
    K[c++] = frac(Math.pow(n, 1 / 3));
  }
  const l = bytes.length;
  const withPad = new Uint8Array(((l + 9 + 63) >> 6) << 6);
  withPad.set(bytes);
  withPad[l] = 0x80;
  const bits = l * 8;
  const dv = new DataView(withPad.buffer);
  dv.setUint32(withPad.length - 4, bits >>> 0);
  dv.setUint32(withPad.length - 8, Math.floor(bits / 4294967296));
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < withPad.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + mj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, "0")).join("");
}

export async function sha256Hex(str) {
  try {
    if (window.crypto?.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
  } catch { /* 安全でない接続など：下の実装へ */ }
  return sha256Fallback(str);
}

/** 合言葉の表記ゆれ（前後の空白・全角英数）をそろえる */
export function normalizeCode(s) {
  return String(s || "").trim().replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toLowerCase();
}

export function isUnlocked(id) {
  const st = stageById(id);
  // passcodeEnabled:false のステージ（完全避難チャレンジ編の初期設定）は、全体の設定にかかわらず公開
  if (!st || !st.locked || !PASSCODE_ENABLED || st.passcodeEnabled === false) return true;
  try { return localStorage.getItem(keyOf(id)) === "1"; } catch { return false; }
}

/** 合言葉を照合し、合っていれば解放状態を保存して true */
export async function tryUnlock(id, code) {
  const st = stageById(id);
  if (!st) return false;
  const h = await sha256Hex(st.salt + normalizeCode(code));
  if (h !== st.passHash) return false;
  try { localStorage.setItem(keyOf(id), "1"); } catch { /* 保存できない環境でも、その回は遊べる */ }
  return true;
}

export function lockAgain(id) {
  try { localStorage.removeItem(keyOf(id)); } catch { /* なし */ }
}

/**
 * ページを開いたときの判定。
 * @returns {Promise<"open"|"skip"|"code"|"locked">}
 *   open：ロックなし・解放済み／skip：?unlock=1（その回だけ）／code：?code= で解放した／locked：合言葉が必要
 */
export async function gateOnLoad(id, params) {
  if (isUnlocked(id)) return "open";
  if (params.get("unlock") === "1") return "skip";
  const code = params.get("code");
  if (code && (await tryUnlock(id, code))) return "code";
  return "locked";
}
