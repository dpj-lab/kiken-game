/* =========================================================
 * 切り抜き動画の台本（おうち編・第1部）
 *  1本＝約30秒：冒頭3秒のフック → 地震 → よーい、スタート → ひとつの危険に引っかかる（ミス）
 *            → 1タップでやり直し → 正しいよけ方でクリア → 気づき（エンディング）
 *  冒頭3秒のフック（Instagram のリールでよく見られる啓発動画の型）：
 *   - 1コマ目から、危険の瞬間の映像と「大きな一言」（hookMain）。音なしでも伝わる、2行・1行10字前後
 *   - 上の欄に状況のラベル（hookChip）、1秒で下の欄に問いかけ（hookQ）→ 答えは本編で（続きを見たくなる）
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
/** 玄関：段差の手前 → ドアの前 */
const TO_DOOR = [[0.05, -5.8]];

/** 共通：オープニング → 地震 → よーい、スタート */
async function opening(D, ep) {
  // 冒頭はフック（ミスの直前3秒）→ すぐに地震。会社名は上の欄とエンディングに出す
  await D.call(() => window.__g3d.startPart(1)); // 緊急地震速報
  await D.hold(0.3);
  D.cap(ep.quakeCap || "大きな地震が発生！\n**停電**して、窓ガラスも割れた…");
  D.speed("早送り");
  await D.until(isState("partintro"), { rate: 3.4, max: 8 });
  D.speed(null);
  D.cap(ep.startCap || "**45秒以内**に玄関から\n外へ逃げよう！");
  D.stamp("ready", "よーい");
  D.sfx("ready");
  await D.hold(0.9);
  D.stamp("go", "スタート！");
  D.sfx("go");
  D.bgm(true);
  await D.call(() => window.__g3d.startPlay());
  D.hookArm(); // ここからゲーム画面だけを撮っておく（ミスの直前の3秒を冒頭のフックに使う）
  await D.hold(0.7);
  D.stamp(null);
}

/** 共通：ケガ → スロー → ミス！ */
async function miss(D, { cap, after, hold = 1.6 }) {
  D.cap(cap);
  D.bgm(false);
  D.speed("スロー", true);
  await D.until(isOver, { rate: 0.6, max: 6 });
  D.hookMark(); // ゲームオーバーの画面が出る直前までの3秒を、冒頭のフックに使う
  D.speed(null);
  D.stamp("miss", "ミス！");
  D.sfx("buzzer");
  await D.hold(0.9);
  D.cap(after);
  await D.hold(hold);
  D.stamp(null);
}

/** 共通：1タップでやり直し */
async function retry(D, cap) {
  D.cap(cap);
  D.sfx("whoosh");
  D.bgm(true);
  await D.click("#btn-retry");
  await D.until(isState("play"), { rate: 1.8, max: 6 });
}

/** 共通：暗い廊下の荷物（段ボール）をよけて、段差の手前まで */
async function hall(D, { rate = 2, cap } = {}) {
  if (cap !== undefined) D.cap(cap);
  await D.walk(HALL, { rate, max: 14, tol: 0.04, aim: 0.12 });
}
/** 共通：落下物のパラパラが止んだすきに走り抜けて、ドアの前へ */
async function high(D, { rate = 2, cap } = {}) {
  if (cap !== undefined) D.cap(cap);
  await D.until(G(() => { const p = window.__g3d.headPhase; return p > 1.45 && p < 1.8; }), { rate, max: 5 });
  await D.walk(TO_DOOR, { rate, max: 6 });
}
/** 共通：ドアの前を「どかす」で片づけて、ドアを開ける */
async function door(D, { rate = 2, cap } = {}) {
  if (cap !== undefined) D.cap(cap);
  await D.until(G(() => window.__g3d.action && window.__g3d.action.type === "clear"), { rate, max: 3 });
  await D.call(() => window.__g3d.doAction());
  await D.until(G(() => window.__g3d.action && window.__g3d.action.type === "door" && window.__g3d.state === "play"), { rate, max: 6 });
  await D.call(() => window.__g3d.doAction());
}
async function hallToExit(D, { rate = 2, caps = {} } = {}) {
  await hall(D, { rate, cap: caps.hall });
  await high(D, { rate, cap: caps.high });
  await door(D, { rate, cap: caps.door });
}
/** 共通：アイテムを拾う（近づく → 約2秒のゲージ） */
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

/** 共通：クリア！ → エンディング */
async function clearAndEnd(D, ep, { rate = 1.6 } = {}) {
  await D.until(isClear, { rate, max: 8 });
  D.speed(null);
  D.stamp("clear", "クリア！");
  D.sfx("clear");
  D.cap(ep.clearCap);
  await D.hold(1.4);
  D.stamp(null);
  D.ov.ed = { start: D.t };
  D.cap("");
  await D.hold(3.0);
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
  D.offscreen(false);
  await D.call(() => { const P = window.__pilot; P.pts = []; P.look = null; P.pitch = -0.06; });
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
    await D.walk([[0.0, -0.6], [0.0, -2.2]], { max: 6, pitch: -0.05 });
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

/** 共通：（フックの下見）→ オープニング → 地震の前の部屋（170cm目線） */
async function adultOpening(D, ep) {
  await hookDanger(D, DANGER[ep.measure]);
  await D.call(() => window.__g3d.startPart(2));
  D.bgm(true);
  await D.until(isState("partintro"), { max: 3 });
  await D.hold(0.2);
  D.cap(ep.beforeCap || "ここは地震の**前**の部屋。\nおとなの目線 170cm で見回そう");
  D.stamp("ready", "地震の前に");
  D.sfx("ready");
  await D.call(() => window.__g3d.startPlay());
  await D.hold(1.1);
  D.stamp(null);
}

/** 共通：対策ポイントまで歩き、対策の内容と費用を見せてから実行する */
async function prepare(D, ep, { pts, look, pitch = -0.06, rate = 1.3 }) {
  if (ep.findCap) D.cap(ep.findCap);
  if (rate > 1.5) D.speed("早送り");
  // 途中で通るほかの対策ポイント（本棚・廊下など）の案内カードは、この回の話とまぎらわしいので隠しておく
  await D.call(() => { document.getElementById("act").style.visibility = "hidden"; });
  await D.walk(pts, { rate, max: 12 });
  D.speed(null);
  await D.look(look[0], look[1], pitch);
  await D.until(`window.__g3d.action && window.__g3d.action.id === ${JSON.stringify(ep.measure)}`, { max: 3 });
  await D.call(() => { document.getElementById("act").style.visibility = ""; });
  D.cap(ep.costCap);
  await D.hold(1.9);
  await D.call(() => window.__g3d.doAction());
  await D.until(`window.__g3d.world.measures.has(${JSON.stringify(ep.measure)}) && window.__g3d.state === "play"`, { max: 6 });
  D.stamp("clear", "対策完了！");
  D.sfx("clear");
  D.cap(ep.doneCap);
  await D.hold(1.3);
  D.stamp(null);
  await D.call(() => { window.__pilot.look = null; });
}

/** 共通：同じ地震で検証ラン（地震は早送り）→ よーい、スタート */
async function testStart(D) {
  D.cap("では、**同じ地震**が\n来たら…？");
  D.sfx("whoosh");
  D.bgm(false);
  await D.call(() => window.__g3d.startPart(3));
  D.speed("早送り");
  await D.until(isState("partintro"), { rate: 3.6, max: 8 });
  D.speed(null);
  D.stamp("ready", "よーい");
  D.sfx("ready");
  await D.hold(0.8);
  D.stamp("go", "スタート！");
  D.sfx("go");
  D.bgm(true);
  await D.call(() => window.__g3d.startPlay());
  await D.hold(0.6);
  D.stamp(null);
}

/** 共通：対策した場所を通って「セーフ！」 */
async function safe(D, cap, after) {
  D.stamp("clear", "セーフ！");
  D.sfx("clear");
  D.cap(cap);
  await D.hold(1.2);
  D.stamp(null);
  if (after) D.cap(after);
}

/** 共通：脱出 → 結果画面（対策の費用） → エンディング */
async function resultAndEnd(D, ep, { rate = 2.4 } = {}) {
  await D.until(G(() => !document.getElementById("result").hidden), { rate, max: 8 });
  D.speed(null);
  D.sfx("clear");
  D.cap(ep.clearCap);
  await D.hold(1.6);
  D.ov.ed = { start: D.t };
  D.cap("");
  await D.hold(3.0);
}

const ADULT = "地震からにげろ！ おうち防災RPG ｜ おとな編";

export const EPISODES = {
  /* ---------------- #1 本棚 ---------------- */
  shelf: {
    id: "shelf",
    no: "#1",
    title: "近道したら<em>本棚</em>が…！",
    hookChip: "地震のあと、やりがち",
    hookMain: "その近道、\n!!本棚!!が倒れてくる",
    hookQ: "ガラスと本棚の部屋、\n**どこを通る？**",
    hookTag: "子ども目線 100cm で体験",
    lesson: "倒れそうな家具には<br><em>近づかない</em>",
    tip: "本棚は**天井に突っ張る転倒防止棒**で固定。目安 1,500円",
    next: "スリッパがないと…",
    async script(D) {
      await opening(D, this);
      // 1回目：本棚の横を近道 → 倒れてくる
      D.cap("壁ぞいの**左側**なら\nガラスをよけられそう…？");
      await D.walk([[-0.9, 3.75]], { max: 4, pitch: -0.02 });
      D.cap("あれ？ 本棚が\n!!グラグラ!!してる…");
      await D.walk([[-1.45, 2.9]], { max: 4, tol: 0.05 });
      await miss(D, {
        cap: "!!本棚が倒れてきた！!!",
        after: "倒れそうな家具には\n**近づかない**のが鉄則！",
      });
      // 2回目：本棚から離れ、ガラスとのすき間をゆっくり
      await retry(D, "もう一回！ 今度は\n**本棚から離れて**進もう");
      D.cap("ガラスと本棚の**すき間**を\nゆっくり、慎重に…");
      await D.walk(LANE, { rate: 1.8, max: 10, pitch: -0.12 });
      D.speed("早送り");
      await hallToExit(D, { rate: 3, caps: { hall: "暗い廊下は\n荷物を**よけて**", door: "ドアの前を片づけて…" } });
      await clearAndEnd(D, this);
    },
    clearCap: "本棚を**よけて**\n++無事に脱出！++",
  },

  /* ---------------- #2 ガラス ---------------- */
  glass: {
    id: "glass",
    no: "#2",
    title: "くつ下のまま<em>ガラス</em>の上を…",
    hookChip: "停電した部屋で",
    hookMain: "床のキラキラ、\n!!ガラスの破片!!です",
    hookQ: "くつ下のままで\n**歩ける？**",
    hookTag: "子ども目線 100cm で体験",
    lesson: "割れたガラスは<br><em>はき物</em>で守る",
    tip: "窓に**飛散防止フィルム**＋スリッパを**定位置**に。目安 1,500円",
    next: "まっくらな廊下",
    async script(D) {
      await opening(D, this);
      D.cap("最短ルートで\n**まっすぐ**廊下へ！");
      await D.walk([[-0.2, 3.3]], { max: 4, pitch: -0.1 });
      D.cap("床が**キラキラ**…？\nでも急がなきゃ！");
      await D.walk([[0.0, 1.4]], { max: 4, pitch: -0.35 });
      await miss(D, {
        cap: "!!ガラスの破片をふんだ！!!",
        after: "くつ下のままでは\n**ガラスの上を歩けない**",
      });
      await retry(D, "もう一回！ 今度は\n**スリッパ**を探そう");
      await pick(D, "slippers", [[0.6, 3.6], [1.35, 3.0]], { rate: 1.2, cap: "窓ぎわに**スリッパ**が！\n拾ってはこう" });
      D.cap("スリッパなら\nガラスの上も**安全**！");
      await D.walk(CENTER, { rate: 1.2, max: 8, pitch: -0.3 });
      D.speed("早送り");
      await hallToExit(D, { rate: 3, caps: { hall: "廊下・玄関も\n落ち着いて進もう" } });
      await clearAndEnd(D, this);
    },
    clearCap: "スリッパで\n++無事に脱出！++",
  },

  /* ---------------- #3 暗い廊下 ---------------- */
  hall: {
    id: "hall",
    no: "#3",
    title: "まっくらな<em>廊下</em>に…",
    hookChip: "停電の夜",
    hookMain: "まっくらな廊下、\n!!足元が見えない!!",
    hookQ: "つまずかずに通るには\n**何が必要？**",
    hookTag: "子ども目線 100cm で体験",
    lesson: "暗い道は<br><em>明かり</em>と<em>片づけ</em>で安全に",
    tip: "通り道に物を置かない＋**足元センサーライト**。目安 1,000円",
    next: "上から何かが…",
    async script(D) {
      await opening(D, this);
      D.cap("ガラスと本棚の**すき間**を\nぬけて廊下へ");
      D.speed("早送り");
      await D.walk(LANE, { rate: 3, max: 8, pitch: -0.1 });
      D.speed(null);
      D.cap("廊下は**まっくら**…\nとにかく前へ！");
      await D.walk([[0.0, -0.6], [0.0, -2.2]], { max: 6, pitch: -0.05 });
      await miss(D, {
        cap: "!!荷物につまずいた！!!",
        after: "暗いと足元の荷物が\n**見えない**！",
      });
      await retry(D, "もう一回！ 今度は\n**明かり**を持っていこう");
      await pick(D, "flashlight", [[-0.6, 4.3], [-1.2, 4.05]], { rate: 1.2, cap: "テレビ台に\n**懐中電灯**！" });
      D.speed("早送り");
      D.cap("すき間をぬけて…");
      await D.walk(LANE, { rate: 3, max: 8, pitch: -0.1 });
      D.speed(null);
      await hall(D, { rate: 1.3, cap: "照らせば荷物が**見える**！\nよけて進もう" });
      D.speed("早送り");
      await high(D, { rate: 3 });
      await door(D, { rate: 3 });
      await clearAndEnd(D, this);
    },
    clearCap: "明かりで\n++無事に脱出！++",
  },

  /* ---------------- #4 落下物 ---------------- */
  high: {
    id: "high",
    no: "#4",
    title: "玄関で<em>上から</em>何かが…！",
    hookChip: "知らないと危ない",
    hookMain: "揺れが止まっても\n!!上から!!落ちてくる",
    hookQ: "玄関の段差、\n**いつなら通れる？**",
    hookTag: "子ども目線 100cm で体験",
    lesson: "パラパラは<em>予兆</em>。<br>止んだスキに通る",
    tip: "高い所の花びん・小物を**低い所へ**。**0円**で今日からできる",
    next: "ドアの前に…",
    async script(D) {
      await opening(D, this);
      D.speed("早送り");
      D.cap("リビングと廊下は\nうまくぬけた！");
      await D.walk(LANE, { rate: 3.2, max: 8, pitch: -0.1 });
      await hall(D, { rate: 3.2 });
      D.speed(null);
      D.cap("あと少しで玄関！\n一気に行こう！");
      await D.until(G(() => window.__g3d.headPhase < 0.15), { rate: 1.6, max: 5 });
      await D.walk([[0.15, -5.2]], { max: 4, pitch: 0.15 });
      await miss(D, {
        cap: "!!頭上から花びんが！!!",
        after: "**パラパラ**落ちてくるのは\n危険のサイン",
      });
      await retry(D, "もう一回！ 今度は\n**上をよく見て**");
      D.speed("早送り");
      D.cap("リビングと廊下を\nぬけて…");
      await D.walk(LANE, { rate: 3.2, max: 8, pitch: -0.1 });
      await hall(D, { rate: 3.2 });
      D.speed(null);
      D.cap("パラパラ…\n止むまで**待つ**");
      await D.call(() => { window.__pilot.pitch = 0.2; });
      await D.until(G(() => { const p = window.__g3d.headPhase; return p > 1.45 && p < 1.8; }), { max: 5 });
      D.cap("止んだ！ **今だ！**\n走りぬけよう");
      await D.walk(TO_DOOR, { max: 6, pitch: -0.05 });
      D.speed("早送り");
      await door(D, { rate: 3 });
      await clearAndEnd(D, this);
    },
    clearCap: "タイミングを見て\n++無事に脱出！++",
  },

  /* ---------------- #5 ドアの前 ---------------- */
  door: {
    id: "door",
    no: "#5",
    title: "ゴール目前、<em>ドアの前</em>に…",
    hookChip: "ゴール目前で",
    hookMain: "最後のドアの前で\n!!足を取られる!!",
    hookQ: "出口の前の荷物、\n**どうする？**",
    hookTag: "子ども目線 100cm で体験",
    lesson: "出口の前には<br><em>物を置かない</em>",
    tip: "傘立て・収納ケースは**ドアの邪魔にならない場所へ**。**0円**",
    next: "おとな編：地震の前に対策",
    async script(D) {
      await opening(D, this);
      D.speed("早送り");
      D.cap("リビング・廊下・段差を\n**クリア**して…");
      await D.walk(LANE, { rate: 3.2, max: 8, pitch: -0.1 });
      await hall(D, { rate: 3.2 });
      await high(D, { rate: 3.2 });
      D.speed(null);
      D.cap("ゴールのドアだ！\nそのまま**外へ**！");
      await D.walk([[0.05, -6.3]], { max: 4, pitch: -0.25 });
      await miss(D, {
        cap: "!!荷物に足を取られた！!!",
        after: "倒れた傘立てや荷物が\n**出口をふさぐ**",
      });
      await retry(D, "もう一回！ 今度は\n**ドアの前で止まって**");
      D.speed("早送り");
      D.cap("ここまでは\nさっきと同じ…");
      await D.walk(LANE, { rate: 3.2, max: 8, pitch: -0.1 });
      await hall(D, { rate: 3.2 });
      await high(D, { rate: 3.2 });
      D.speed(null);
      await D.call(() => { window.__pilot.pitch = -0.45; });
      D.cap("ドアの前で止まって\n「**どかす**」で片づけ");
      await door(D, { rate: 1.3 });
      await clearAndEnd(D, this);
    },
    clearCap: "片づけてから\n++無事に脱出！++",
  },
  /* ---------------- #6 本棚を固定 ---------------- */
  "adult-shelf": {
    id: "adult-shelf",
    no: "#6",
    series: ADULT,
    measure: "shelf",
    title: "<em>1,500円</em>で本棚が…",
    hookChip: "地震の前にできる",
    hookMain: "この本棚、\n**1,500円**で倒れない",
    hookQ: "工具も穴あけもなし。\n**何をした？**",
    hookTag: "おとな目線 170cm で対策",
    findCap: "#1 で倒れてきた**本棚**。\n地震の前に何ができる？",
    costCap: "天井に**突っ張り棒**で固定\n費用の目安 **1,500円**",
    doneCap: "天井まで**突っ張って固定**。\n工具も壁の穴あけもいらない",
    lesson: "家具は<br><em>固定</em>しておく",
    tip: "工具のいらない**天井への突っ張り棒**で固定。目安 1,500円",
    next: "ガラスが飛び散らない窓",
    async script(D) {
      await adultOpening(D, this);
      // 天板の上から天井までの突っ張り棒（高さ 1.9〜2.4m）が画面の中ほどに入るよう、少し見上げる
      await prepare(D, this, { pts: [[-0.9, 3.9], [-1.0, 2.9]], look: [-2.4, 2.6], pitch: 0.34 });
      await testStart(D);
      D.cap("あえて**本棚のすぐ横**を\n通ってみると…");
      await D.walk([[-1.3, 3.6], [-0.95, 3.35]], { max: 6, pitch: 0.05 });
      // 本棚の全体（天井までの突っ張り棒も）が入る位置から見て、倒れずに立っているところを見せる（停電で暗いので注目枠で囲む）
      await D.look(-2.25, 2.6, 0.2);
      await D.hold(0.6);
      await D.focus([-2.47, -1.97, 0, 2.4, 2.05, 3.15], "本棚", true);
      await D.hold(0.5); // 枠が出てから、ひと呼吸おいて「セーフ！」
      await safe(D, "本棚は**倒れない！**\n++突っ張り棒の効果++");
      await D.hold(0.5);
      await D.focus(null);
      await D.call(() => { window.__pilot.look = null; window.__pilot.pitch = -0.06; });
      D.speed("早送り");
      await D.walk([[-0.75, 1.0], [0.0, 0.3]], { rate: 2.4, max: 8 });
      await hallToExit(D, { rate: 3 });
      await resultAndEnd(D, this);
    },
    clearCap: "**1,500円**の対策で\n++安全な場所が増えた！++",
  },

  /* ---------------- #7 窓とスリッパ ---------------- */
  "adult-window": {
    id: "adult-window",
    no: "#7",
    series: ADULT,
    measure: "window",
    title: "ガラスが<em>飛び散らない</em>窓",
    hookChip: "地震の前にできる",
    hookMain: "ガラスの破片、\n**1,500円**で防げる",
    hookQ: "くつ下でも通れる\n**ひと工夫**とは？",
    hookTag: "おとな目線 170cm で対策",
    findCap: "#2 でふんでしまった\n**窓ガラス**の破片…",
    costCap: "**飛散防止フィルム**＋\nスリッパの定位置 **1,500円**",
    doneCap: "フィルムを貼って、\nスリッパは**ソファの横**へ",
    lesson: "ガラスは<em>飛び散らせない</em>、<br>はき物は<em>すぐ手の届く所</em>に",
    tip: "窓に**飛散防止フィルム**、スリッパは**定位置**に。目安 1,500円",
    next: "まっくらな廊下を明るく",
    async script(D) {
      await adultOpening(D, this);
      await prepare(D, this, { pts: [[0.6, 3.4], [1.2, 2.2]], look: [2.4, 1.5], pitch: 0.05 });
      await testStart(D);
      D.cap("今度は部屋の**真ん中**を\nまっすぐ進むと…");
      await D.walk([[0.0, 3.3], [0.0, 1.4]], { max: 6, pitch: -0.3 });
      await safe(D, "ガラスが**飛び散っていない！**\n++くつ下でも通れる++");
      D.speed("早送り");
      await D.walk([[0.1, 0.3]], { rate: 2.4, max: 6 });
      await hallToExit(D, { rate: 3 });
      await resultAndEnd(D, this);
    },
    clearCap: "**1,500円**の対策で\n++ケガをしない部屋に！++",
  },

  /* ---------------- #8 廊下を片づけてライト ---------------- */
  "adult-hall": {
    id: "adult-hall",
    no: "#8",
    series: ADULT,
    measure: "hall",
    title: "まっくらな廊下を<em>明るく</em>",
    hookChip: "地震の前にできる",
    hookMain: "まっくらな廊下、\n**1,000円**で明るく",
    hookQ: "停電でも足元が\n**見える**しかけは？",
    hookTag: "おとな目線 170cm で対策",
    findCap: "#3 でつまずいた\n**廊下の荷物**…",
    costCap: "荷物を片づけて\n**足元センサーライト** **1,000円**",
    doneCap: "通り道に物を置かない。\n停電でもライトが**点く**",
    lesson: "通り道は<em>片づけて</em>、<br>足元を<em>照らす</em>",
    tip: "荷物を置かない＋**停電でも点くセンサーライト**。目安 1,000円",
    next: "上から落ちてこない玄関",
    async script(D) {
      await adultOpening(D, this);
      await prepare(D, this, { pts: [[-0.6, 3.6], [-0.4, 1.2], [0.0, 0.2], [0.0, -0.9]], look: [0.0, -2.8], pitch: -0.25, rate: 2.2 });
      await testStart(D);
      D.speed("早送り");
      D.cap("リビングは\nすき間をぬけて…");
      await D.walk(LANE, { rate: 2.6, max: 8, pitch: -0.1 });
      D.speed(null);
      D.cap("停電した廊下に入ると…");
      await D.walk([[0.0, -1.2]], { max: 4, pitch: -0.15 });
      await safe(D, "ライトが**点いた！**\n++荷物もない++");
      await D.walk([[0.0, -3.0]], { max: 4, pitch: -0.15 });
      D.speed("早送り");
      await D.walk([[0.1, -4.4]], { rate: 3, max: 4 });
      await high(D, { rate: 3 });
      await door(D, { rate: 3 });
      await resultAndEnd(D, this);
    },
    clearCap: "**1,000円**の対策で\n++暗くても安全に！++",
  },

  /* ---------------- #9 高い所の小物 ---------------- */
  "adult-high": {
    id: "adult-high",
    no: "#9",
    series: ADULT,
    measure: "high",
    title: "<em>0円</em>でできる玄関の対策",
    hookChip: "今日からできる",
    hookMain: "落ちてくる花びん、\n**0円**で防げる",
    hookQ: "玄関の上、\n**何を動かす？**",
    hookTag: "おとな目線 170cm で対策",
    findCap: "#4 で落ちてきた\n玄関の**花びん**…",
    costCap: "高い所の物を\n**低い所へ** 費用 **0円**",
    doneCap: "花びんも小物も\n**低い所**へ移した",
    lesson: "高い所に<br><em>重い物・割れ物</em>を置かない",
    tip: "靴箱の上や棚の花びん・箱は**低い所へ**。**0円**で今日からできる",
    next: "すぐ開けられるドア",
    async script(D) {
      await adultOpening(D, this);
      await prepare(D, this, { pts: [[-0.6, 3.6], [-0.4, 1.2], [0.0, 0.2], ...HALL, [0.0, -4.65]], look: [-0.3, -5.4], pitch: 0.3, rate: 2.6 });
      await testStart(D);
      D.speed("早送り");
      D.cap("リビングと廊下を\nぬけて…");
      await D.walk(LANE, { rate: 3, max: 8, pitch: -0.1 });
      await hall(D, { rate: 3 });
      D.speed(null);
      D.cap("玄関の段差。\n上を見ながら進むと…");
      await D.call(() => { window.__pilot.pitch = 0.2; });
      await D.until(G(() => window.__g3d.headPhase < 0.3), { rate: 1.6, max: 5 });
      await D.walk([[0.05, -5.4]], { max: 4, pitch: 0.15 });
      await safe(D, "何も**落ちてこない！**\n++待たずに通れる++");
      await D.walk([[0.05, -5.8]], { max: 3, pitch: -0.1 });
      D.speed("早送り");
      await door(D, { rate: 3 });
      await resultAndEnd(D, this);
    },
    clearCap: "**0円**の対策で\n++頭を守れた！++",
  },

  /* ---------------- #10 ドアの前 ---------------- */
  "adult-door": {
    id: "adult-door",
    no: "#10",
    series: ADULT,
    measure: "door",
    title: "<em>0円</em>で出口を守る",
    hookChip: "今日からできる",
    hookMain: "出口の前のつまずき、\n**0円**で防げる",
    hookQ: "ドアの前の荷物、\n**どこへ置く？**",
    hookTag: "おとな目線 170cm で対策",
    findCap: "#5 で足を取られた\n**ドアの前**の荷物…",
    costCap: "邪魔にならない場所へ\n**移動・整理** 費用 **0円**",
    doneCap: "傘立ては靴箱の横、\nケースは**別の部屋**へ",
    lesson: "出口の前には<br><em>物を置かない</em>",
    tip: "傘立て・収納ケースは**ドアの邪魔にならない場所へ**。**0円**",
    next: "まとめ：5つの対策で何秒変わる？",
    async script(D) {
      await adultOpening(D, this);
      await prepare(D, this, { pts: [[-0.6, 3.6], [-0.4, 1.2], [0.0, 0.2], ...HALL, [0.0, -5.95]], look: [-0.2, -6.25], pitch: -0.35, rate: 2.6 });
      await testStart(D);
      D.speed("早送り");
      D.cap("ここまでは\n子ども編と同じ…");
      await D.walk(LANE, { rate: 3, max: 8, pitch: -0.1 });
      await hall(D, { rate: 3 });
      await high(D, { rate: 3 });
      D.speed(null);
      await D.call(() => { window.__pilot.pitch = -0.3; });
      D.cap("ドアの前は…");
      await D.until(G(() => window.__g3d.action && window.__g3d.action.type === "door"), { max: 3 });
      await D.hold(0.8);
      await safe(D, "**すっきり！**\n++すぐ開けられる++");
      await D.call(() => window.__g3d.doAction());
      await resultAndEnd(D, this, { rate: 1.6 });
    },
    clearCap: "**0円**の対策で\n++すぐに外へ！++",
  },
};
