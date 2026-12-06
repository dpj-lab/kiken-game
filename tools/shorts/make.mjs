/* =========================================================
 * 切り抜き動画を作る
 *   node tools/shorts/make.mjs shelf            … 1本（1080×1920・30fps）
 *   node tools/shorts/make.mjs all              … 全部
 *   node tools/shorts/make.mjs shelf --draft    … 確認用（540×960・10fps）
 * 出力：tools/shorts/out/<番号>-<id>.mp4（コミットしない）
 * ========================================================= */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { record } from "./director.mjs";
import { EPISODES } from "./episodes.mjs";
import { stopServer } from "../../tests/e2e/helpers.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const draft = args.includes("--draft");
let ids = args.filter((a) => !a.startsWith("--"));
if (!ids.length || ids[0] === "all") ids = Object.keys(EPISODES);
for (const id of ids) {
  const ep = EPISODES[id];
  if (!ep) { console.error(`不明なエピソード：${id}（${Object.keys(EPISODES).join(", ")}）`); continue; }
  const out = path.join(HERE, "out", `${draft ? "draft-" : ""}${ep.no.replace("#", "")}-${id}.mp4`);
  console.log(`▶ ${ep.no} ${id} → ${path.relative(process.cwd(), out)}`);
  const r = await record(ep, { out, draft, fps: draft ? 10 : 30, scale: draft ? 0.75 : 1.5 });
  console.log(`  完了：${r.total.toFixed(1)}秒の動画・${r.frames}コマ・${r.sec.toFixed(0)}秒${r.errors.length ? `・コンソールのエラー ${r.errors.length}件：${r.errors.slice(0, 3).join(" / ")}` : ""}`);
}
stopServer();
