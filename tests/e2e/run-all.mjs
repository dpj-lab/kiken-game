/* すべての E2E テストを順に実行する：node tests/e2e/run-all.mjs */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const files = ["kiken2d.mjs", "lock.mjs", "layout.mjs", "tsugakuro-play.mjs", "hoikushitsu-play.mjs", "hinan-play.mjs", "bcp72.mjs", "bcp72-custom.mjs", "ouchi-regression.mjs", "pwa.mjs", "perf.mjs"];
let failed = 0;
for (const f of files) {
  console.log(`\n######## ${f} ########`);
  const r = spawnSync(process.execPath, [path.join(here, f)], { stdio: "inherit", env: process.env });
  if (r.status !== 0) failed++;
}
console.log(failed ? `\n${failed} 個のテストファイルに失敗があります` : "\nすべて合格");
process.exitCode = failed ? 1 : 0;
