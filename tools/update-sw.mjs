/* =========================================================
 * sw.js の「保存するファイルの一覧（PRECACHE）」と VERSION を最新にする
 *
 *   node tools/update-sw.mjs          … sw.js を書き換える
 *   node tools/update-sw.mjs --check  … 最新でなければ失敗する（自動テスト用。書き換えない）
 *
 *  公開ページ（PAGES）の HTML から、読み込んでいる JS・CSS・アイコン・manifest をたどり、
 *  JS モジュールの import も再帰的にたどって一覧にする（?v= はそのまま保つ）。
 *  VERSION は一覧のファイルの中身から作るハッシュなので、どれか1つでも変われば新しい版になる。
 *  ※ JS を変えたら、これまでどおり ?v= も上げること（CLAUDE.md 4章）。そのあとでこのスクリプトを実行する。
 * ========================================================= */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PAGES = ["index.html", "3d.html", "tsugakuro.html", "hoikushitsu.html", "hinan.html", "bcp72.html", "guide.html", "about.html", "company.html", "terms.html", "404.html"];
const EXTRA = ["assets/icons/icon-192.png", "assets/icons/icon-512.png", "assets/icons/icon-maskable-512.png"];

export function collect() {
  const list = new Set();
  const seen = new Set();
  const local = (ref, from) => {
    if (/^(data:|blob:|mailto:|#|\/\/)/.test(ref)) return null;
    if (/^https?:/.test(ref)) return ref;
    const base = path.posix.dirname(from);
    const [p, q] = ref.split("?");
    const norm = path.posix.normalize(path.posix.join(base, p));
    return q ? `${norm}?${q}` : norm;
  };
  const scanImports = (src, from) => {
    const re = /(?:(?:import|export)\s[^"'`;]*?from\s*|import\s*\(\s*|import\s+)["']([^"']+)["']/g;
    for (const m of src.matchAll(re)) {
      const r = local(m[1], from);
      if (r) addFile(r);
    }
  };
  const addFile = (u) => {
    if (/^https?:/.test(u)) {
      if (/cdn\.jsdelivr\.net\/npm\/three@/.test(u)) list.add(u);
      return;
    }
    const file = u.split("?")[0];
    if (!fs.existsSync(path.join(ROOT, file))) throw new Error(`見つかりません：${u}`);
    list.add(u);
    if (seen.has(u)) return;
    seen.add(u);
    if (file.endsWith(".js")) {
      scanImports(fs.readFileSync(path.join(ROOT, file), "utf8"), file);
    } else if (file.endsWith(".webmanifest")) {
      const m = JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
      for (const ic of m.icons || []) addFile(local(ic.src, file));
    }
  };
  for (const page of PAGES) {
    if (!fs.existsSync(path.join(ROOT, page))) continue;
    list.add(page);
    const html = fs.readFileSync(path.join(ROOT, page), "utf8").replace(/<!--[\s\S]*?-->/g, "");
    for (const m of html.matchAll(/<(script|link|img)\b[^>]*?\s(?:src|href)="([^"]+)"[^>]*>/g)) {
      const tag = m[0];
      if (m[1] === "link" && /rel="(canonical|preconnect)"/.test(tag)) continue;
      const r = local(m[2], page);
      if (r) addFile(r);
    }
    // ページに直接書いた <script type="module"> の import もたどる
    for (const m of html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)) scanImports(m[1], page);
  }
  for (const e of EXTRA) addFile(e);
  const arr = [...list].sort((a, b) => (/^https?:/.test(a) - /^https?:/.test(b)) || a.localeCompare(b));
  const h = crypto.createHash("sha256");
  for (const u of arr) {
    h.update(u + "\n");
    if (!/^https?:/.test(u)) h.update(fs.readFileSync(path.join(ROOT, u.split("?")[0])));
  }
  return { list: arr, version: h.digest("hex").slice(0, 12) };
}

export function render(src, { list, version }) {
  const body = `/* PRECACHE:START（tools/update-sw.mjs が書き換える。手で直さない） */\nconst VERSION = "${version}";\nconst PRECACHE = [\n${list.map((u) => `  ${JSON.stringify(u)},`).join("\n")}\n];\n/* PRECACHE:END */`;
  return src.replace(/\/\* PRECACHE:START[\s\S]*?PRECACHE:END \*\//, body);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const swPath = path.join(ROOT, "sw.js");
  const cur = fs.readFileSync(swPath, "utf8");
  const info = collect();
  const next = render(cur, info);
  if (process.argv.includes("--check")) {
    if (next !== cur) {
      console.error("sw.js の一覧が最新ではありません。node tools/update-sw.mjs を実行してください。");
      process.exit(1);
    }
    console.log(`sw.js は最新です（${info.list.length} ファイル・VERSION ${info.version}）`);
  } else {
    fs.writeFileSync(swPath, next);
    console.log(`sw.js を更新しました（${info.list.length} ファイル・VERSION ${info.version}）`);
  }
}
