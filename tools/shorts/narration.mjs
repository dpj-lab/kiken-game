/* =========================================================
 * ナレーション台本（narration.md）を、録った動画の時刻（out/<番号>-<id>.cues.json）から作る
 *   node tools/shorts/narration.mjs          … 本番の cues から
 *   node tools/shorts/narration.mjs --draft  … 確認版の cues から（時刻の確かめ用）
 * 字幕＝講師が読む文。字幕が出ている間に読み終える長さにしてある（1秒に7字が目安）
 * ========================================================= */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EPISODES } from "./episodes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const draft = process.argv.includes("--draft");
const plain = (s) => String(s).replace(/<br>/g, "").replace(/<\/?em>/g, "").replace(/\*\*|!!|\+\+/g, "");
/** 字幕の改行をつないで、読む文にする（「〜は」で切れていたら読点を入れる） */
const speak = (s) => plain(s).split("\n").map((l, i, a) => (i < a.length - 1 && /は$/.test(l) ? l + "、" : l)).join("");
const count = (s) => s.replace(/[、。・…！？!?「」\s]/g, "").length;
const CTA = "園や学校、地域で、防災の講座をしています。ご相談は、プロフィールから。";

const out = [];
out.push(`# 切り抜き動画 ナレーション台本（防災講師の解説・全10本）

**語り手：講師（DISASTER PREP JAPAN｜実践防災・あんしんラボ）。** ゲームの紹介ではなく、防災士として「なぜ危ないか・どう備えるか」を短く解説する声です。
画面の字幕は、この台本と同じ文です（音を消して見る人にも伝わるように）。声は字幕に合わせて読みます。

## 録音と編集のコツ

- 書き出しは2種類あります。\`<番号>-<id>.mp4\`（BGM＋効果音）と \`<番号>-<id>-nobgm.mp4\`（効果音だけ・少し小さめ）。
  声を重ねて、アプリ（Instagram・YouTube・CapCut など）の音楽を使うときは **nobgm** の版が使いやすいです。
- 時間は完成した mp4 の先頭からの秒数です（\`out/<番号>-<id>.cues.json\` と同じ）。1行ずつ分けて録り、編集で時間に合わせて置いてください。
- 話す速さは1秒に6〜7字が目安です。「字」は読む文字数のおおよそ、「目安」はその行に使える秒数です。
- ✕（NG）・◯（OK・セーフ・対策OK）が出る瞬間は、効果音を聞かせるため声を少し後ろにずらしても大丈夫です。
- 声の調子：はっきり、落ち着いて。冒頭3秒（フック）だけは、大きな一言と問いかけを続けて少し強めに・速めに読みます（1秒に8〜10字）。間に合わないときは、問いかけは画面の文字に任せて、一言だけでもかまいません。
- 最後の「講義・研修の案内」は全話同じ文です（1回録って使い回せます）。

## 最後の案内（全話共通）

> ${CTA}（${count(CTA)}字）

---
`);

for (const ep of Object.values(EPISODES)) {
  const file = path.join(HERE, "out", `${draft ? "draft-" : ""}${ep.no.replace("#", "")}-${ep.id}.cues.json`);
  if (!fs.existsSync(file)) { console.warn(`見つかりません：${path.relative(process.cwd(), file)}`); continue; }
  const { total, cues } = JSON.parse(fs.readFileSync(file, "utf8"));
  out.push(`## ${ep.no} ${plain(ep.title)}（${total.toFixed(1)}秒）\n`);
  out.push("| 時間 | 画面 | ナレーション | 字 | 目安 |", "|---|---|---|---|---|");
  // 字幕・スタンプ・カードを時刻順に。読む行は、次に読む行が始まるまでを使える時間とする
  const rows = [];
  for (const c of cues) {
    // フックの一言と問いかけは3秒間ずっと画面に出ているので、1行で続けて読む（問いかけは 0.8 秒で出る）
    if (c.type === "フック") rows.push({ t: c.t, scene: "フック（大きな一言 → 問いかけ）", say: `${speak(ep.hookMain)}。${speak(ep.hookQ)}`, hook: true });
    else if (c.type === "フック（問いかけ）") continue;
    else if (c.type === "字幕" && c.text !== "（消える）") rows.push({ t: c.t, scene: "字幕", say: speak(c.text) });
    else if (c.type === "スタンプ") rows.push({ t: c.t, scene: c.text, say: "（効果音）", sfx: true });
    else if (c.type === "カット") rows.push({ t: c.t, scene: "ジャンプカット", skip: true });
    else if (c.type === "今日のポイント") rows.push({ t: c.t, scene: "今日のポイント（保存のお願い）", say: plain(ep.lesson) });
    else if (c.type === "講義・研修の案内") rows.push({ t: c.t, scene: "講義・研修の案内", say: CTA });
  }
  const say = rows.filter((r) => !r.skip && !r.sfx);
  for (const r of rows) {
    if (r.skip) continue;
    // 同じ時刻のスタンプと字幕は、字幕だけ読む
    if (r.sfx && say.some((s) => Math.abs(s.t - r.t) < 0.05)) { out.push(`| ${r.t.toFixed(1)} | ${r.scene} | （効果音のあと、次の行） | — | — |`); continue; }
    if (r.sfx) { out.push(`| ${r.t.toFixed(1)} | ${r.scene} | ${r.say} | — | — |`); continue; }
    const next = say.find((s) => s.t > r.t + 0.05);
    const end = next ? next.t : total;
    const n = count(r.say);
    const sec = end - r.t;
    const fast = n / sec > (r.hook ? 10 : 7.5) ? "（速め）" : ""; // フックは速めに読む前提
    out.push(`| ${r.t.toFixed(1)}〜${end.toFixed(1)} | ${r.scene} | ${r.say} | ${n} | ${sec.toFixed(1)}秒${fast} |`);
  }
  out.push("");
}
const dest = path.join(HERE, "narration.md");
fs.writeFileSync(dest, out.join("\n"));
console.log(`書き出し：${path.relative(process.cwd(), dest)}`);
