/* =========================================================
 * 切り抜き動画の台本（おうち編・第1部）
 *  1本＝約30秒：オープニング → 地震 → よーい、スタート → ひとつの危険に引っかかる（ミス）
 *            → 1タップでやり直し → 正しいよけ方でクリア → 気づき（エンディング）
 *  テロップの記法：**黄色** / !!赤!! / ++緑++ / 改行は \n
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
  D.ov.op = { end: 2.3 };
  await D.hold(0.6);
  await D.call(() => window.__g3d.startPart(1)); // 緊急地震速報の音がカードの下で鳴り始める
  await D.hold(1.7);
  D.ov.op = null;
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
  await D.call(() => window.__g3d.startPlay());
  await D.hold(0.7);
  D.stamp(null);
}

/** 共通：ケガ → スロー → ミス！ */
async function miss(D, { cap, after, hold = 1.6 }) {
  D.cap(cap);
  D.speed("スロー", true);
  await D.until(isOver, { rate: 0.6, max: 6 });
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

export const EPISODES = {
  /* ---------------- #1 本棚 ---------------- */
  shelf: {
    id: "shelf",
    no: "#1",
    title: "近道したら<em>本棚</em>が…！",
    hook: "地震のあと、<br>この部屋から<em>45秒</em>で<br>逃げられる？",
    hookTag: "子ども目線 100cm で体験",
    lesson: "倒れそうな家具には<br><em>近づかない</em>",
    tip: "本棚は**L字金具**で壁に固定。目安 1,500円",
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
    hook: "停電した部屋。<br>床が<em>キラキラ</em>…<br>そのまま歩ける？",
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
    hook: "停電で<em>まっくら</em>な廊下。<br>足元、見えてる？",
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
    hook: "揺れがおさまっても<br><em>上から</em>落ちてくる？",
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
    hook: "やっと玄関！<br>でも<em>ドアの前</em>を見て",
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
};
