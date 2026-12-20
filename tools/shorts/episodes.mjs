/* =========================================================
 * 切り抜き動画の台本（防災講師の発信用。おうち編の映像を使う）
 *  ゲームの紹介ではなく「防災士が解説する」動画にする。字幕＝あとで録る講師の声の台本
 *  （字幕は1つ 1.6 秒以上出す。途中の移動は早送りでなくジャンプカット D.cut で飛ばす）
 *  子ども編（#1〜#5）：冒頭3秒のフック → 地震 → NG例（ひとつの危険でケガ・✕）→ なぜ危ないか
 *            → OK例（正しいよけ方・◯）→ 今日のポイント → 講義・研修の案内
 *  おとな編（#6〜#10）：フック（対策なしの危険）→ 地震の前に対策（費用）→ 同じ地震・子どもの目線で ◯
 *            → 今日のポイント → 講義・研修の案内
 *  冒頭3秒のフック（Instagram のリールでよく見られる啓発動画の型）：
 *   - 1コマ目から、危険の瞬間の映像と「大きな一言」（hookMain）。音なしでも伝わる、2行・1行10字前後
 *   - 上に状況のラベル（hookChip）、0.8秒で字幕の位置に問いかけ（hookQ）→ 答えは本編で（続きを見たくなる）
 *   - 子ども編は本編のミスの直前3秒、おとな編は同じ危険を本編の前に下見で撮って使う（hookDanger）
 *  テロップの記法：**強調** / !!赤!! / ++緑++ / 改行は \n
 * ========================================================= */

const G = (fn) => fn; // 読みやすさのため（iframe 内で実行する関数）
const isOver = G(() => !document.getElementById("gameover").hidden);
const isClear = G(() => !document.getElementById("clear1").hidden);
const isState = (s) => `window.__g3d.state === ${JSON.stringify(s)}`;

// ---- 経路（座標は 3d/game3d.js の当たり判定に合わせる） ----
/** リビング：ガラスと本棚のあいだの「すき間」（スリッパなしの自力回避ルート） */
const LANE = [[-0.75, 3.5], [-0.75, 0.75], [0.0, 0.3]];
/** リビング：スリッパをはいて部屋の真ん中を通る */
const CENTER = [[0.0, 1.6], [0.1, 0.3]];
/** 暗い廊下：荷物（段ボール）をよけるルート */
const HALL = [[0.25, -1.0], [0.25, -2.54], [-0.25, -2.54], [-0.25, -3.47], [0.2, -3.47], [0.2, -4.4]];
/** 暗い廊下（NG例）：手前の段ボール（箱B：x -0.61〜-0.23）に真正面からぶつかる
 *  （ゲームは「真正面から入るときだけ」つまずく。かすめるだけだと壁ずりで進めてしまう） */
const TRIP = [[-0.42, -0.6], [-0.42, -2.2]];
/** 玄関：段差の手前 → ドアの前 */
const TO_DOOR = [[0.05, -5.8]];

/** 共通：地震（早送り）→ NG例のスタート */
async function opening(D, ep) {
  // 冒頭はフック（ミスの直前3秒）→ すぐに地震。「よーい・スタート」などゲームらしい演出は出さない
  D.eye("子ども目線 100cm");
  await D.call(() => window.__g3d.startPart(1)); // 緊急地震速報の音
  await D.hold(0.25);
  D.cap(ep.quakeCap || "地震で**停電**。\n窓ガラスも割れた部屋");
  D.speed("早送り");
  await D.until(isState("partintro"), { rate: 3.6, max: 8 });
  D.speed(null);
  D.badge("ng", "NG例");
  D.sfx("whoosh");
  D.bgm(true);
  await D.call(() => window.__g3d.startPlay());
  D.hookArm(); // ここから映像だけを撮っておく（ミスの直前の3秒を冒頭のフックに使う）
}

/** 共通：危険へ（スロー）→ ✕ NG と何が起きたか → なぜ危ないか（講師の解説）
 *  cap：スローの間の字幕（省くと前の字幕のまま）、hit：✕ と同時に出す字幕 */
async function miss(D, { cap, hit, after, why }) {
  if (cap) D.cap(cap);
  D.bgm(false);
  D.speed("スロー", true);
  await D.until(isOver, { rate: 0.6, max: 6 });
  D.hookMark(); // ゲームオーバーになる直前までの3秒を、冒頭のフックに使う
  D.speed(null);
  D.stamp("ng", "NG");
  D.sfx("buzzer");
  D.cap(hit, { sfx: false });
  D.zoom(1.1, { d: 0.22 });
  D.shake(12, 0.5);
  await D.hold(1.4);
  D.stamp(null);
  D.cap(after);
  await D.hold(2.4);
  if (why) { D.cap(why); await D.hold(2.9); } // 講師の解説（いちばん伝えたい行）は声で読み切れる長さに
}

/** 共通：OK例へ（1タップでやり直し） */
async function retry(D, cap) {
  D.zoom(1, { d: 0.01 });
  D.badge("ok", "OK例");
  D.cap(cap);
  D.sfx("whoosh");
  D.bgm(true);
  await D.click("#btn-retry");
  await D.until(isState("play"), { rate: 1.8, max: 6 });
  await D.hold(1.0); // 「正解は…」を読み終える間
}

/** 共通：暗い廊下の荷物（段ボール）をよけて、段差の手前まで */
async function hall(D, { rate = 2, cap } = {}) {
  if (cap !== undefined) D.cap(cap);
  await D.walk(HALL, { rate, max: 14, tol: 0.04, aim: 0.12 });
}
/** 共通：落下物のパラパラが止んだすきに走り抜けて、ドアの前へ */
async function high(D, { rate = 2, cap } = {}) {
  if (cap !== undefined) D.cap(cap);
  // すきまは 0.35 秒しかないので、1コマで飛び越えないよう早送りを抑えて待つ（確認用の 10fps でも 0.25 秒ずつ）
  await D.until(G(() => { const p = window.__g3d.headPhase; return p > 1.45 && p < 1.8; }), { rate: Math.min(rate, 2.5), max: 5 });
  await D.walk(TO_DOOR, { rate, max: 6 });
}
/** 共通：ドアの前の荷物を「どかす」で片づける */
async function clearPile(D, { rate = 2 } = {}) {
  await D.until(G(() => window.__g3d.action && window.__g3d.action.type === "clear"), { rate, max: 3 });
  await D.call(() => window.__g3d.doAction());
  await D.until(G(() => window.__g3d.action && window.__g3d.action.type === "door" && window.__g3d.state === "play"), { rate, max: 6 });
}
/** 共通：ドアを開けて外へ */
async function openDoor(D) {
  await D.until(G(() => window.__g3d.action && window.__g3d.action.type === "door" && window.__g3d.state === "play"), { max: 3 });
  await D.call(() => { window.__pilot.pitch = -0.02; });
  await D.call(() => window.__g3d.doAction());
}
/** 共通：アイテムを拾う（近づく → 約2秒） */
async function pick(D, id, pts, { rate = 1, cap } = {}) {
  if (cap !== undefined) D.cap(cap);
  await D.walk(pts, { rate, max: 8 });
  await D.until(`window.__g3d.action && window.__g3d.action.id === ${JSON.stringify(id)}`, { rate, max: 3 });
  const pos = await D.call((id) => { const o = window.__g3d.R[id].position; return [o.x, o.z]; }, id);
  await D.look(pos[0], pos[1], -0.55);
  await D.hold(0.25, rate);
  await D.call(() => window.__g3d.doAction());
  await D.until(`window.__g3d.eq[${JSON.stringify(id)}] && window.__g3d.state === "play"`, { rate, max: 5 });
  await D.call(() => { window.__pilot.look = null; window.__pilot.pitch = -0.06; });
}
/** 経路を歩きはじめ、show 秒見せたら、残りはジャンプカットで飛ばす */
async function walkCut(D, pts, { show = 1.8, pitch } = {}) {
  await D.g(([pts, pitch]) => { const P = window.__pilot; P.pts = pts.slice(); P.tol = 0.12; P.aim = 0.55; if (pitch !== null) P.pitch = pitch; }, [pts, pitch ?? null]);
  await D.hold(show);
  const left = await D.g(() => window.__pilot.pts.length);
  if (left) await D.cut(() => D.until(() => window.__pilot.pts.length === 0, { rate: 4, max: 20 }));
}

/** 共通：外に出られた → ◯ OK → 今日のポイント → 講義・研修の案内 */
async function clearAndEnd(D, ep, { rate = 1.4 } = {}) {
  await D.until(isClear, { rate, max: 8 });
  D.speed(null);
  D.stamp("ok", "OK");
  D.sfx("clear");
  D.cap(ep.clearCap, { sfx: false });
  await D.hold(2.4);
  D.bgm(false);
  await D.outro();
}

/* ==================== おとな編（第2部で対策 → 第3部の検証ラン） ==================== */

/** 冒頭のフック用（おとな編）：子ども編と同じ危険を、本編に入れずに下見で撮っておく（第1部でミスするまで） */
async function hookDanger(D, route) {
  D.offscreen(true);
  await D.call(() => window.__g3d.startPart(1));
  await D.until(isState("partintro"), { rate: 6, max: 6 });
  await D.call(() => window.__g3d.startPlay());
  await route(D); // 危険の手前で D.hookArm() → 危険へ
  await D.until(isOver, { rate: 0.6, max: 8 });
  D.hookMark();
  await D.hold(0.3);
  await D.call(() => { const P = window.__pilot; P.pts = []; P.look = null; P.pitch = -0.06; });
  // 本編には入れないまま戻る（このあと地震の前の部屋で、対策する物の前まで進めてから本編を始める）
}
/** 子ども編（#1〜#5）と同じ、危険へのルート */
const DANGER = {
  shelf: async (D) => {
    D.hookArm();
    await D.walk([[-0.9, 3.75]], { max: 4, pitch: -0.02 });
    await D.walk([[-1.45, 2.9]], { max: 4, tol: 0.05 });
  },
  window: async (D) => {
    D.hookArm();
    await D.walk([[-0.2, 3.3]], { max: 4, pitch: -0.1 });
    await D.walk([[0.0, 1.4]], { max: 4, pitch: -0.35 });
  },
  hall: async (D) => {
    D.hookArm(); // 危険までの時間に余裕をもって撮りはじめる（足りないと最初のコマが止まって見える）
    await D.walk(LANE, { rate: 3, max: 8, pitch: -0.1 });
    await D.walk(TRIP, { max: 6, pitch: -0.05 });
  },
  high: async (D) => {
    await D.walk(LANE, { rate: 3.2, max: 8, pitch: -0.1 });
    D.hookArm();
    await hall(D, { rate: 3.2 });
    await D.until(G(() => window.__g3d.headPhase < 0.15), { rate: 1.6, max: 5 });
    await D.walk([[0.15, -5.2]], { max: 4, pitch: 0.15 });
  },
  door: async (D) => {
    await D.walk(LANE, { rate: 3.2, max: 8, pitch: -0.1 });
    D.hookArm();
    await hall(D, { rate: 3.2 });
    await high(D, { rate: 3.2 });
    await D.walk([[0.05, -6.3]], { max: 4, pitch: -0.25 });
  },
};

/** 共通：（フックの下見）→ 地震の前の部屋（おとなの目線 170cm）で、対策する物の前から始める
 *  （部屋の中を歩くところは見せない。本編の1コマ目から、フックで危なかった物が映る） */
async function adultOpening(D, ep, { pts, look, pitch = -0.06, tol = 0.12 }) {
  await hookDanger(D, DANGER[ep.measure]); // ここまで本編に入れない
  await D.call(() => window.__g3d.startPart(2));
  await D.until(isState("partintro"), { rate: 4, max: 4 });
  await D.call(() => window.__g3d.startPlay());
  await D.walk(pts, { rate: 4, max: 20, tol });
  await D.look(look[0], look[1], pitch);
  await D.until(`window.__g3d.action && window.__g3d.action.id === ${JSON.stringify(ep.measure)}`, { rate: 2, max: 3 });
  await D.hold(0.8, 2); // 向きと目線の高さが落ち着くまで
  D.offscreen(false);
  D.bgm(true);
  D.badge("pre", "地震の前");
  D.eye("おとな目線 170cm");
  D.cap(ep.findCap);
  D.zoom(1.08, { d: 3.2 }); // ゆっくり寄る
  await D.hold(3.2);
}

/** 共通：対策の内容と費用 → 実行 */
async function prepare(D, ep) {
  D.cap(ep.costCap);
  await D.hold(2.2);
  await D.call(() => window.__g3d.doAction());
  await D.until(`window.__g3d.world.measures.has(${JSON.stringify(ep.measure)}) && window.__g3d.state === "play"`, { max: 6 });
  D.stamp("ok", "対策OK");
  D.sfx("clear");
  D.cap(ep.doneCap, { sfx: false });
  await D.hold(1.0);
  D.stamp(null); // 変わったところ（突っ張り棒・フィルムなど）がスタンプに隠れないよう、早めに消す
  await D.hold(1.3);
  await D.call(() => { window.__pilot.look = null; });
}

/** 共通：同じ地震で、子どもの目線でもう一度（地震は早送り） */
async function testStart(D) {
  D.cap("では、**同じ地震**が\n来たら…？");
  D.sfx("whoosh");
  D.bgm(false);
  await D.call(() => window.__g3d.startPart(3));
  D.zoom(1, { d: 0.01 });
  D.badge("ok", "対策あり");
  D.eye("子ども目線 100cm");
  D.speed("早送り");
  await D.until(isState("partintro"), { rate: 3.6, max: 8 });
  D.speed(null);
  D.bgm(true);
  await D.call(() => window.__g3d.startPlay());
}

/** 共通：対策した場所を通って ◯ */
async function safe(D, cap) {
  D.stamp("ok", "セーフ");
  D.sfx("clear");
  D.cap(cap, { sfx: false });
  await D.hold(1.0);
  D.stamp(null);
  await D.hold(0.9);
}

/** 共通：脱出 → 今日のポイント → 講義・研修の案内 */
async function resultAndEnd(D, ep, { rate = 1.4 } = {}) {
  await D.until(G(() => !document.getElementById("result").hidden), { rate, max: 8 });
  D.speed(null);
  D.sfx("clear");
  D.cap(ep.clearCap);
  await D.hold(2.4);
  D.bgm(false);
  await D.outro();
}

const KIDS = "地震のあと、子どもがやりがちなNG";
const ADULT = "地震の前に、おとなができる備え";

export const EPISODES = {
  /* ---------------- #1 本棚 ---------------- */
  shelf: {
    id: "shelf",
    no: "#1",
    kicker: KIDS,
    title: "**本棚の横**を近道する",
    hookChip: "子どもがやりがち",
    hookMain: "その近道、\n!!本棚!!が倒れてくる",
    hookQ: "どこを通れば\n**安全？**",
    lesson: "倒れそうな家具には<br><em>近づかない</em>",
    tip: "本棚は**天井への突っ張り棒**で固定。目安 1,500円",
    async script(D) {
      await opening(D, this);
      // NG例：ガラスをよけて壁ぎわへ → 本棚の横で倒れてくる
      D.cap("ガラスを**よけて**\n壁ぎわを通ると…");
      await D.hold(0.6);
      await D.walk([[-0.9, 3.75]], { max: 4, pitch: -0.02 });
      await D.walk([[-1.45, 2.9]], { max: 4, tol: 0.05 });
      await miss(D, {
        cap: "そこは\n!!本棚のすぐ横!!",
        hit: "!!本棚が倒れてきた!!",
        after: "揺れのあとも\n家具は**倒れてきます**",
        why: "子どもの目線だと\n**上の揺れ**に気づきにくい",
      });
      // OK例：本棚から離れ、ガラスとのすき間をゆっくり
      await retry(D, "正解は\n**本棚から離れる**こと");
      D.cap("ガラスとの**すき間**を\nゆっくり進みます");
      await D.walk(LANE, { rate: 1.5, max: 10, pitch: -0.12 });
      D.cap("あとは落ち着いて\n**外へ**");
      await D.cut(async () => { await hall(D, { rate: 4 }); await high(D, { rate: 4 }); await clearPile(D, { rate: 4 }); });
      await openDoor(D);
      await clearAndEnd(D, this);
    },
    clearCap: "倒れそうな家具には\n**近づかない**",
  },

  /* ---------------- #2 ガラス ---------------- */
  glass: {
    id: "glass",
    no: "#2",
    kicker: KIDS,
    title: "くつ下で**ガラスの上**へ",
    hookChip: "停電した部屋で",
    hookMain: "床のキラキラ、\n!!ガラスの破片!!です",
    hookQ: "くつ下のままで\n**歩ける？**",
    lesson: "割れたガラスは<br><em>はき物</em>で守る",
    tip: "窓に**飛散防止フィルム**＋スリッパを**定位置**に。目安 1,500円",
    async script(D) {
      await opening(D, this);
      D.cap("急いで**まっすぐ**\n廊下へ向かうと…");
      await D.hold(1.1);
      await D.walk([[-0.2, 3.3]], { max: 4, pitch: -0.1 });
      D.cap("床が**キラキラ**…？");
      await D.walk([[0.0, 1.4]], { max: 4, pitch: -0.35 });
      await miss(D, {
        hit: "!!ガラスの破片をふんだ!!",
        after: "くつ下では\n**足を守れません**",
        why: "停電した部屋では\n破片が**見えにくい**",
      });
      await retry(D, "正解は\n**はき物をはく**こと");
      await pick(D, "slippers", [[0.6, 3.6], [1.35, 3.0]], { rate: 1.5, cap: "スリッパを\n**はいてから**動きます" });
      D.cap("これなら破片の上も\n**足を守れる**");
      await D.walk(CENTER, { rate: 1.3, max: 8, pitch: -0.3 });
      D.cap("あとは落ち着いて\n**外へ**");
      await D.cut(async () => { await hall(D, { rate: 4 }); await high(D, { rate: 4 }); await clearPile(D, { rate: 4 }); });
      await openDoor(D);
      await clearAndEnd(D, this);
    },
    clearCap: "まず**足元を守って**\nから動く",
  },

  /* ---------------- #3 暗い廊下 ---------------- */
  hall: {
    id: "hall",
    no: "#3",
    kicker: KIDS,
    title: "まっくらな**廊下**を急ぐ",
    hookChip: "停電の夜",
    hookMain: "まっくらな廊下、\n!!足元が見えない!!",
    hookQ: "つまずかないために\n**何が必要？**",
    lesson: "暗い道は<br><em>明かり</em>と<em>片づけ</em>で安全に",
    tip: "通り道に物を置かない＋**足元センサーライト**。目安 1,000円",
    async script(D) {
      await opening(D, this);
      await D.hold(0.4);
      await D.cut(() => D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }));
      D.cap("停電した廊下は\n**まっくら**…");
      await D.walk(TRIP, { max: 6, pitch: -0.05 });
      await miss(D, {
        hit: "!!荷物につまずいた!!",
        after: "暗いと足元の荷物に\n**気づけません**",
        why: "子どもは視野がせまく\n**足元を見落とし**がち",
      });
      await retry(D, "正解は\n**明かりを持つ**こと");
      await pick(D, "flashlight", [[-0.6, 4.3], [-1.2, 4.05]], { rate: 1.6, cap: "**懐中電灯**を\n手に取ってから" });
      await D.cut(() => D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }));
      await hall(D, { rate: 1.8, cap: "照らせば荷物が\n**見える**。よけて進む" });
      await D.cut(async () => { await high(D, { rate: 4 }); await clearPile(D, { rate: 4 }); });
      await openDoor(D);
      await clearAndEnd(D, this);
    },
    clearCap: "暗い所は\n**照らしてから**進む",
  },

  /* ---------------- #4 落下物 ---------------- */
  high: {
    id: "high",
    no: "#4",
    kicker: KIDS,
    title: "**上を見ずに**玄関へ",
    hookChip: "知らないと危ない",
    hookMain: "揺れが止まっても\n!!上から!!落ちてくる",
    hookQ: "玄関の段差、\n**いつ通る？**",
    lesson: "パラパラは<em>予兆</em>。<br>止んだスキに通る",
    tip: "高い所の花びん・小物を**低い所へ**。**0円**で今日からできる",
    async script(D) {
      await opening(D, this);
      await D.hold(0.3);
      await D.cut(async () => { await D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }); await hall(D, { rate: 4 }); });
      D.cap("玄関まで、あと少し。\n**一気に**行くと…");
      await D.call(() => { window.__pilot.pitch = 0.05; });
      await D.until(G(() => window.__g3d.headPhase < 0.15), { rate: 1.2, max: 5 });
      await D.walk([[0.15, -5.2]], { max: 4, pitch: 0.15 });
      await miss(D, {
        hit: "!!上から花びんが!!",
        after: "揺れが止まっても\n**物は落ちてきます**",
        why: "**パラパラ**落ちるのは\n危険のサイン",
      });
      await retry(D, "正解は\n**上を確かめる**こと");
      await D.cut(async () => { await D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }); await hall(D, { rate: 4 }); });
      D.cap("落ちてくる間は\n**待つ**");
      await D.call(() => { window.__pilot.pitch = 0.2; });
      await D.until(G(() => window.__g3d.headPhase < 0.6), { max: 5 });
      await D.until(G(() => { const p = window.__g3d.headPhase; return p > 1.45 && p < 1.8; }), { max: 5 });
      D.cap("止んだら\n**すばやく**通る");
      await D.walk(TO_DOOR, { max: 6, pitch: -0.05 });
      await D.hold(0.5);
      await D.cut(() => clearPile(D, { rate: 4 }));
      await openDoor(D);
      await clearAndEnd(D, this);
    },
    clearCap: "**頭の上**にも\n注意して進む",
  },

  /* ---------------- #5 ドアの前 ---------------- */
  door: {
    id: "door",
    no: "#5",
    kicker: KIDS,
    title: "**出口の前**で足を取られる",
    hookChip: "ゴール目前で",
    hookMain: "最後のドアの前で\n!!足を取られる!!",
    hookQ: "出口の前の荷物、\n**どうする？**",
    lesson: "出口の前には<br><em>物を置かない</em>",
    tip: "傘立て・収納ケースは**ドアの邪魔にならない場所へ**。**0円**",
    async script(D) {
      await opening(D, this);
      await D.hold(0.3);
      await D.cut(async () => { await D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }); await hall(D, { rate: 4 }); await high(D, { rate: 4 }); });
      D.cap("出口だ！\nそのまま**外へ**…");
      await D.hold(0.5);
      await D.walk([[0.05, -6.3]], { max: 4, pitch: -0.25 });
      await miss(D, {
        hit: "!!荷物に足を取られた!!",
        after: "倒れた傘立てや荷物が\n**出口をふさぐ**",
        why: "玄関は**物を置きがち**\nな場所です",
      });
      await retry(D, "正解は\n**止まって片づける**");
      await D.cut(async () => { await D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }); await hall(D, { rate: 4 }); await high(D, { rate: 4 }); });
      await D.call(() => { window.__pilot.pitch = -0.45; });
      D.cap("ドアの前の荷物を\n**どかして**から");
      await clearPile(D, { rate: 1.3 });
      await openDoor(D);
      await clearAndEnd(D, this);
    },
    clearCap: "出口の前は\n**いつも空けておく**",
  },

  /* ---------------- #6 本棚を固定 ---------------- */
  "adult-shelf": {
    id: "adult-shelf",
    no: "#6",
    kicker: ADULT,
    measure: "shelf",
    title: "本棚は**突っ張り棒**で固定",
    hookChip: "地震の前にできる",
    hookMain: "この本棚、\n**1,500円**で倒れない",
    hookQ: "工具も穴あけもなし。\n**何をした？**",
    findCap: "倒れてきた本棚。\n**地震の前**にできることは？",
    costCap: "天井に**突っ張り棒**\n目安 **1,500円**",
    doneCap: "工具も壁の穴あけも\n**いりません**",
    lesson: "家具は<br><em>固定</em>しておく",
    tip: "工具のいらない**天井への突っ張り棒**で固定。目安 1,500円",
    async script(D) {
      // 天板の上から天井までの突っ張り棒（高さ 1.9〜2.4m）が画面の中ほどに入るよう、少し見上げる
      await adultOpening(D, this, { pts: [[-0.9, 3.9], [-1.0, 2.9]], look: [-2.4, 2.6], pitch: 0.34 });
      await prepare(D, this);
      await testStart(D);
      D.cap("あえて**本棚の横**を\n通ってみると…");
      await D.walk([[-1.3, 3.6], [-0.95, 3.35]], { max: 6, pitch: 0.05 });
      // 本棚の全体（天井までの突っ張り棒も）が入る位置から見て、倒れずに立っているところを見せる（停電で暗いので明るくする）
      await D.look(-2.25, 2.6, 0.2);
      D.exposure(2.2);
      await D.hold(1.1);
      await safe(D, "本棚は**倒れない**");
      D.exposure(1);
      await D.call(() => { window.__pilot.look = null; window.__pilot.pitch = -0.06; });
      await D.cut(async () => { await D.walk([[-0.75, 1.0], [0.0, 0.3]], { rate: 4, max: 8 }); await hall(D, { rate: 4 }); await high(D, { rate: 4 }); await clearPile(D, { rate: 4 }); });
      await openDoor(D);
      await resultAndEnd(D, this);
    },
    clearCap: "**1,500円**で\n++安全な通り道に++",
  },

  /* ---------------- #7 窓とスリッパ ---------------- */
  "adult-window": {
    id: "adult-window",
    no: "#7",
    kicker: ADULT,
    measure: "window",
    title: "窓に**飛散防止フィルム**",
    hookChip: "地震の前にできる",
    hookMain: "ガラスの破片、\n**1,500円**で防げる",
    hookQ: "くつ下でも通れる\n**ひと工夫**とは？",
    findCap: "飛び散ったガラス。\n**地震の前**にできることは？",
    costCap: "**飛散防止フィルム**\n＋スリッパ **1,500円**",
    doneCap: "スリッパは\n**すぐはける所**に",
    lesson: "ガラスは<em>飛び散らせない</em>、<br>はき物は<em>すぐ手の届く所</em>に",
    tip: "窓に**飛散防止フィルム**、スリッパは**定位置**に。目安 1,500円",
    async script(D) {
      await adultOpening(D, this, { pts: [[0.6, 3.4], [1.2, 2.2]], look: [2.4, 1.5], pitch: 0.05 });
      await prepare(D, this);
      await testStart(D);
      D.cap("部屋の**真ん中**を\nまっすぐ進むと…");
      await D.walk([[0.0, 3.3], [0.0, 1.4]], { max: 6, pitch: -0.3 });
      await safe(D, "ガラスが\n**飛び散っていない**");
      await D.cut(async () => { await D.walk([[0.1, 0.3]], { rate: 4, max: 6 }); await hall(D, { rate: 4 }); await high(D, { rate: 4 }); await clearPile(D, { rate: 4 }); });
      await openDoor(D);
      await resultAndEnd(D, this);
    },
    clearCap: "**1,500円**で\n++ケガをしない部屋に++",
  },

  /* ---------------- #8 廊下を片づけてライト ---------------- */
  "adult-hall": {
    id: "adult-hall",
    no: "#8",
    kicker: ADULT,
    measure: "hall",
    title: "廊下に**足元ライト**",
    hookChip: "地震の前にできる",
    hookMain: "まっくらな廊下、\n**1,000円**で明るく",
    hookQ: "停電でも足元が\n**見える**しかけは？",
    findCap: "まっくらな廊下の荷物。\n**地震の前**にできることは？",
    costCap: "荷物を片づけて\n**足元ライト** **1,000円**",
    doneCap: "停電でも\n足元が**明るくなる**",
    lesson: "通り道は<em>片づけて</em>、<br>足元を<em>照らす</em>",
    tip: "荷物を置かない＋**停電でも点くセンサーライト**。目安 1,000円",
    async script(D) {
      await adultOpening(D, this, { pts: [[-0.6, 3.6], [-0.4, 1.2], [0.0, 0.2], [0.0, -0.9]], look: [0.0, -2.8], pitch: -0.25 });
      await prepare(D, this);
      await testStart(D);
      await D.hold(0.3);
      await D.cut(() => D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }));
      D.cap("停電した廊下に\n入ると…");
      await D.hold(0.6);
      await D.walk([[0.0, -1.2]], { max: 4, pitch: -0.15 });
      await safe(D, "ライトが**点いた**\n荷物もない");
      await D.walk([[0.0, -2.4]], { max: 4, pitch: -0.15 });
      await D.cut(async () => { await D.walk([[0.0, -3.0], [0.1, -4.4]], { rate: 4, max: 6 }); await high(D, { rate: 4 }); await clearPile(D, { rate: 4 }); });
      await openDoor(D);
      await resultAndEnd(D, this);
    },
    clearCap: "**1,000円**で\n++暗くても安全に++",
  },

  /* ---------------- #9 高い所の小物 ---------------- */
  "adult-high": {
    id: "adult-high",
    no: "#9",
    kicker: ADULT,
    measure: "high",
    title: "高い所の物を**下へ**",
    hookChip: "今日からできる",
    hookMain: "落ちてくる花びん、\n**0円**で防げる",
    hookQ: "玄関の上、\n**何を動かす？**",
    findCap: "落ちてきた花びん。\n**地震の前**にできることは？",
    costCap: "高い所の物を\n**低い所へ** **0円**",
    doneCap: "花びんも小物も\n**低い所**へ",
    lesson: "高い所に<br><em>重い物・割れ物</em>を置かない",
    tip: "靴箱の上や棚の花びん・箱は**低い所へ**。**0円**で今日からできる",
    async script(D) {
      // 靴箱の上の花びん（右）を見下ろす。対策すると、花びんは消え、左の高い棚の箱とラジオが右の床に下りてくる
      await adultOpening(D, this, { pts: [[-0.6, 3.6], [-0.4, 1.2], [0.0, 0.2], ...HALL, [-0.1, -4.6]], look: [0.7, -5.45], pitch: -0.32 });
      await prepare(D, this);
      await testStart(D);
      await D.hold(0.3);
      await D.cut(async () => { await D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }); await hall(D, { rate: 4 }); });
      D.cap("玄関の段差。\n上を見ながら…");
      await D.call(() => { window.__pilot.pitch = 0.2; });
      await D.hold(0.9);
      await D.until(G(() => window.__g3d.headPhase < 0.3), { rate: 1.2, max: 5 });
      await D.walk([[0.05, -5.4]], { max: 4, pitch: 0.15 });
      await safe(D, "何も\n**落ちてこない**");
      await D.walk([[0.05, -5.8]], { max: 3, pitch: -0.1 });
      await D.cut(() => clearPile(D, { rate: 4 }));
      await openDoor(D);
      await resultAndEnd(D, this);
    },
    clearCap: "**0円**の対策で\n++頭を守れる++",
  },

  /* ---------------- #10 ドアの前 ---------------- */
  "adult-door": {
    id: "adult-door",
    no: "#10",
    kicker: ADULT,
    measure: "door",
    title: "**ドアの前**を空けておく",
    hookChip: "今日からできる",
    hookMain: "出口の前のつまずき、\n**0円**で防げる",
    hookQ: "ドアの前の荷物、\n**どこへ置く？**",
    findCap: "ドアの前の荷物。\n**地震の前**にできることは？",
    costCap: "荷物を**別の場所へ**\n費用は **0円**",
    doneCap: "傘立ては靴箱の横へ。\n**出口を空ける**",
    lesson: "出口の前には<br><em>物を置かない</em>",
    tip: "傘立て・収納ケースは**ドアの邪魔にならない場所へ**。**0円**",
    async script(D) {
      // 玄関の右側（靴箱の前）から、左の壁ぎわの傘立てと収納ケースを見る。
      // 立つ位置は、ドアの対策の範囲（0.75m）の内側で、「高い所の物」の点よりドアの点に近い所（近いほうの対策が選ばれる）。
      // 対策の前後は同じ構図（片づいた壁ぎわが、そのまま「出口を空けた」結果になる）
      await adultOpening(D, this, { pts: [[-0.6, 3.6], [-0.4, 1.2], [0.0, 0.2], ...HALL, [0.3, -5.82]], tol: 0.03, look: [-0.7, -6.1], pitch: -0.66 });
      await prepare(D, this);
      await testStart(D);
      await D.hold(0.3);
      await D.cut(async () => { await D.walk(LANE, { rate: 4, max: 8, pitch: -0.1 }); await hall(D, { rate: 4 }); await high(D, { rate: 4 }); });
      await D.call(() => { window.__pilot.pitch = -0.42; });
      D.exposure(2.4); // 停電の玄関は暗いので、片づいた床が見えるように明るくする
      D.cap("出口の前は…");
      await D.until(G(() => window.__g3d.action && window.__g3d.action.type === "door"), { max: 3 });
      await D.hold(1.0);
      await safe(D, "**すっきり**\nすぐ開けられる");
      D.exposure(1);
      await openDoor(D);
      await resultAndEnd(D, this);
    },
    clearCap: "**0円**の対策で\n++すぐに外へ++",
  },
};
