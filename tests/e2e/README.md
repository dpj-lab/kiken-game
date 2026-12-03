# E2E テスト（Playwright・Chromium）

CLAUDE.md 8章の完了条件を確かめる自動テストです。ビルド不要・`node_modules` はコミットしません。

## 準備

- Node.js 18 以上と Playwright（`require('playwright')` が使えること。なければ `npm i -D playwright` を一時的に）
- Python 3（静的サーバー `python3 -m http.server 8765` を自動で起動します）
- Three.js は CDN に直接つながらないことがあるため、初回に `npm pack three@0.170.0` で `tests/e2e/.cache/` に取得し、
  `page.route` で jsDelivr の URL の代わりに返します（`THREE_PATH` で場所を指定することもできます）。

## 実行

```bash
TSUGAKURO_CODE=<合言葉> HOIKUSHITSU_CODE=<合言葉> node tests/e2e/run-all.mjs
```

個別に実行する場合：

| ファイル | 内容 |
|---|---|
| `layout.mjs` | 8つの画面サイズ（PC・iPad 横/縦・iPhone 13 縦/横）で、SVG 48px 以下・ボタンの高さと角丸・1画面に収まるか・ふりがな OFF/ON・UI の重なり（通学路編・保育室編／おうち編タイトル／2D版）。`STAGE=hoikushitsu`・`ONLY=iPhone13横` で絞り込み |
| `lock.mjs` | 通学路編・保育室編の合言葉ゲート（ロック表示・まちがい・`?unlock=1`・`?code=`・ステージごとの解放状態・SHA-256 の予備実装）。正しい合言葉の確認は `TSUGAKURO_CODE` / `HOIKUSHITSU_CODE` を渡したときだけ |
| `tsugakuro-play.mjs` | 通学路編の通しプレイ：れんしゅう、6つの危険のゲームオーバーと1タップリトライ、時間切れ（モノより命）、つまずき3種のタイムロス、アイテム0〜3個のルート計測、第2部の7つの対策（直接タップ＋ボタン）、第3部と比較画面、操作性（遠いときのトースト・ドラッグで暴発しない・ゲージ中止・ふりかえる・壁ずり・マルチタッチ） |
| `hoikushitsu-play.mjs` | 保育室編の通しプレイ：れんしゅう、第1部に「指導検査」の言葉が出ないこと、7つの危険のゲームオーバーと1タップリトライ、自力回避・装備での突破、荷物をどかす、時間切れ（モノより命）、けむり・余震・10秒警告の演出、つまずき4種のタイムロス、アイテム0〜3個のルート計測、第2部の7つの是正（指導検査バッジ・費用・見た目の変化・直接タップ＋ボタン）、第3部と比較画面（指摘リスク・費用）、操作性（遠いとき・ドラッグ・ゲージ中止・壁越し・ふりかえる・壁ずり・マルチタッチ） |
| `ouchi-regression.mjs` | おうち編（3d.html）の回帰：`?v=` の統一、れんしゅう〜第3部、直接タップ |
| `perf.mjs` | 起動時間と fps。`BASELINE_DIR` に旧版を置くと比較（例：`git worktree add /tmp/base origin/main`） |

結果は `tests/e2e/out/`（コミットしない）に JSON とスクリーンショットで保存されます。
※ 合言葉そのものはリポジトリに書きません（`TSUGAKURO_CODE` / `HOIKUSHITSU_CODE` で渡す）。
