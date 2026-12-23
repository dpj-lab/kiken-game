# CLAUDE.md — kiken-game（3D防災学習教材）開発ガイド

このファイルは、Claude Code が本リポジトリで作業するときに最初に読む「開発標準・禁止事項・テスト基準」です。
新ステージ（保育室・教室編、お散歩・通学路編など）を、既存の「おうち編」と同じ品質と操作感で作るための前提をまとめています。

---

## 1. プロジェクト概要

- **屋号**：DISASTER PREP JAPAN｜実践防災・あんしんラボ
- **位置づけ**：ブラウザだけで動く3D防災学習教材。インストール不要で、URLを共有すればすぐ使えます。ビルド工程はなく、静的ファイルを GitHub Pages で配信します。
- **主な対象**
  - 保育・教育系養成校の学生（90分講義でのスクリーン投影、スマホでの体験）
  - 親子
- **トーン＆マナー**
  - 「手作り感・素人感」を出さない。大学・専門学校の授業でも信頼される、洗練された教育シミュレーターの品質にする。
  - 教育効果（なぜ危ないか・どう備えるか）と、iPad・スマホでの操作のしやすさを最優先にする。

### 現在のコンテンツ
| URL | 内容 |
|---|---|
| `index.html` | 2D版「おうちの危険をさがせ！リビング編」（タップで危険を見つける→揺れで結果を見る→1タップでなおすと絵が安全に切り替わる。120秒。ふりがなは初期値ON） |
| `3d.html` | 3D版「地震からにげろ！おうち防災RPG」（＝おうち編。本ガイドの基準実装） |
| `tsugakuro.html` | 3D第2弾「地震からにげろ！通学路編」（屋外。講義導入校向けの合言葉ロックつき。`3d/core/` を使う最初のステージ） |
| `hoikushitsu.html` | 3D第3弾「地震からにげろ！保育室編」（屋内。保育者向け。危険を体験→指導検査の基準で是正→危険が消える。合言葉ロックつき） |
| `hinan.html` | 番外編「地震からにげろ！完全避難チャレンジ」（高難度4連続ステージ。100cm・通し120秒のタイムアタック。第2部・第3部はない。合言葉ゲートは組み込み済みで初期設定は公開） |
| `bcp72.html` | 試作版「保育所72時間シミュレーション」（2D Canvas・講義投影用。判断は選ばず、架空の「プレップ保育園」85名の72時間を、斜め上から見た立体の見取り図（左下に1階・右上に2階の箱、階段でつなぐ）の上で子ども・職員・保護者が動く形で早送りして見る。支援物資は72時間届かず、なくなったら区へ要請する。出来事（水・おむつ・簡易トイレがなくなった・要請しても届かない など）で自動的に止まり、講師が説明する。`sim/bcp72/`（sim.js 画面・model.js 計算・data.js 設定と文言・settings.js 入力。ふりかえりに「どれくらいあったらよかったか」。はじめの画面で自分の園の数字（子ども・職員・備蓄）を入れると計算し直す（settings.js。localStorage の `bcp72-settings-v1`、空欄は教材の数字）。このページだけ `?v=20261218`）。noindex で、講師用ガイド・404 には載せていない。テストは `tests/e2e/bcp72.mjs`） |
| `about.html` | 導入のご案内（講義・研修の担当者向けの紹介ページ。学びのしくみ・教材・特長・使い方・導入の流れ。サムネイルは `assets/og/*.jpg` の右側（3D画面）を切り抜いて使う。問い合わせ先はまだ載せていない） |
| `company.html` | d-prep.com へ移すだけのページ（noindex。`#contact` などの位置を引き継ぐ）。**事業サイトの本体は別リポジトリ `dpj-lab/d-prep-site`（`https://d-prep.com/`・GitHub Pages・独自ドメイン。DNS は Squarespace（Google Workspace で取得））に移した**（2026-12）。事業サイトの中身の決まり（ユーザー指定）：講義・研修業を中心に据える構成・ファーストビュー「学びを、守る力に。」・企業理念「知っているを、動けるへ。」・事業01〜03（03は準備中で受付していない。補助金の申請書類・就業規則の作成を引き受けると読める表現にしない）・ネイビー・深緑・金のデザイン（ロゴの紋章 SVG は変えない。小さなマークは `tools/make-marks.mjs` の3D画像。作り直したら d-prep-site にもコピー）・代表者名は Canvas で画像化・お問い合わせは Google フォーム（`GOOGLE_FORM_URL`）・解析は `GA_ID`（事業サイトだけ。教材ページには入れない） |
| `terms.html` | 教材の利用規約・免責事項（全教材共通。利用の範囲・禁止事項・権利・安全上の注意・免責（故意・重過失を除く。消費者には上限あり）・端末内の保存。解析は教材ページには入れない前提で書いている。教材ページに解析を入れるときは規約も直す） |
| `guide.html` | 講師用ガイド（教材の URL・QR、端末内で合言葉を照合して作る合言葉つき QR、90分講義の進め方、準備、便利な URL、困ったとき。A4 印刷対応） |
| `404.html` | 見つからないページ（教材の一覧。GitHub Pages はどの深さでもこれを返すので、`<base>` をサイトの入り口に合わせている） |

- 公開 URL：`https://dpj-lab.github.io/kiken-game/`（GitHub Pages・`main` の `/ (root)`）。各ページの `og:url`・`og:image`・`canonical` はこの絶対 URL で書いている（独自ドメインに移すときは置きかえる）。

---

## 2. ファイル構成と関数設計（2026-12 時点）

```
3d.html            画面のHTML＋UI用CSSのすべて（<style> 内）。タイトル・ストーリーカード・HUD・オーバーレイ・結果
3d/game3d.js       本体（約4,100行）。三次元シーン・入力・ゲーム進行。下表を参照
3d/hazards3d.js    文言データ：ITEMS / DUMMY / TIME_LIMIT / TIMEOUT / HAZARDS / MEASURES / STORY ＋ furi() / plain()
3d/icons.js        SVGアイコン：ICONS（パス）, svg(), injectSprite(), drawIcon(Canvas用), iconTokens()
3d/textures.js     プロシージャルテクスチャ（Canvas 生成＋memo キャッシュ）：floorMaps / wallMaps / woodMaps / fabricMaps / rugMaps / tileMaps / spineTexture / contactShadowTexture / aoStripTexture / iconMarkerTexture ほか
3d/post.js         おうち編の画面効果（createPost）：HalfFloat・MSAA のシーン → 半解像度の SAO 環境遮蔽（奥行きを見たぼかし・アップサンプル）→ ブルーム → 合成（ACES・周辺減光・ディザ・揺れの色ずれ）。画質 0〜3（setQuality）
3d/ouchi/          おうち編専用の見た目：textures.js（高精細テクスチャ。memo は 3d/textures.js のもの）/ geom.js（roundedBox・cushionGeo・leafGeo・pleatGeo）/
                   envlight.js（createRoomCapture：部屋を CubeCamera で撮って PMREM ＋ 球面調和（SH）の間接光。patchEnvMaterial：箱に合わせた映り込み）/ sunbeam.js（窓の光の筋とほこり）
3d/audio3d.js      効果音（Web Audio で合成。音声ファイルなし）：playAlarm / startRumble / playSelect / playNope / playSuccess / playHurt / playHeart ほか
index.html, app.js, style.css, scene2d.js, data/stages.js   2D版（イラストは scene2d.js のインラインSVG。CSS・JS は ?v= 付き。テストは tests/e2e/kiken2d.mjs）
README.md          遊び方・仕様の説明（利用者向け）
tsugakuro.html     通学路編の画面（共通CSS 3d/core/ui.css?v= ＋ ステージ固有のCSSはインライン）
3d/core/           全ステージ共通：engine.js（描画・トゥイーン・落下物・形状・揺れ・床の物の判定 headOn / slideAround / onTop）/ input.js（パッド・タップ・キー）/
                   ui.js（toast・guide・ゲージ・ふりがな・ミニマップ・方向ガイド）/ flow.js（記録・費用・カード・結果）/
                   lock.js（合言葉）/ ui.css（3d.html の <style> と同じデザインシステム）
3d/stages/index.js ステージ一覧・PASSCODE_ENABLED・passHash
3d/tsugakuro/      通学路編：game.js（進行・判定）/ world.js（3D空間・当たり判定・対策ポイント）/ data.js（文言・費用）/ textures.js（屋外テクスチャ）
hoikushitsu.html   保育室編の画面（共通CSS＋ステージ固有のCSS：指導検査バッジ・指摘リスクのHUD）
3d/hoikushitsu/    保育室編：game.js / world.js（保育室・廊下・非常口・園庭、是正前後の両方の見た目）/ data.js（文言・指導検査バッジ・費用）/ textures.js（室内テクスチャ）
hinan.html         完全避難チャレンジ編の画面（共通CSS＋ステージ固有のCSS：AREA進行HUD・切り替え演出・2ボタンのゲームオーバー・リザルトカード）
3d/hinan/          完全避難チャレンジ編：game.js（4エリアの進行・引き継ぎ・ランク・記録）/ world.js（4エリアの3D空間。出口ごとにシーンを作り直す）/
                   data.js（文言・装備・危険・ランク）/ textures.js / config.js（PASSCODE_ENABLED。初期値 false＝公開）
tests/e2e/         自動テスト（node tests/e2e/run-all.mjs。README あり）
guide.html / 404.html   講師用ガイド・見つからないページ（UIのCSSはそれぞれのHTMLにインライン）
sw.js              オフライン対応（Service Worker）。PRECACHE と VERSION は tools/update-sw.mjs が生成する（手で直さない）
assets/icons/      アプリアイコン / assets/og/ リンク共有の画像（1200×630）/ assets/pwa/ ステージごとの manifest / assets/vendor/qrcode.js（qrcode-generator・MIT）
tools/             update-sw.mjs（sw.js の更新。--check で確認）/ make-og.mjs（OGP 画像の撮影と合成）/ make-marks.mjs（事業サイトの3Dのマーク assets/marks/*.png を Three.js で作る）
tools/shorts/      切り抜き動画（縦型ショート・全10本：子ども編 #1〜#5・おとな編 #6〜#10）の自動録画。**防災講師（実践防災・あんしんラボ）の講義・研修・地域での活動を伝える発信用で、ゲームの宣伝ではない**（ユーザー指定：「ブラウザで遊べる」「いつでもできる」などは入れず、ゲームの画面表示も出さない。「防災士が解説」・NG例／OK例・なぜ危ないか・今日のポイント・講義・研修の案内で終える）。おうち編を ?fx=3 で縦いっぱいにコマ送りで録画し、冒頭3秒のフック・字幕（＝あとで録る講師の声の台本）・効果音・BGM 付きの mp4（と BGM なしの版）を書き出す（README あり。出力 out/ はコミットしない）。おうち編の見た目・対策の内容を変えたら、台本（episodes.mjs）を合わせて全回を録り直し、narration.mjs で narration.md を作り直す。投稿文（YouTube・Instagram のタイトル・説明・キャプション・プロフィール）は posts.md（手書き。説明文のリンクは押せないので「プロフィールのリンクから」で終える）
```
- おうち編（`3d/game3d.js`）はまだ `3d/core/` を使っていない（単体のまま。床の物の判定 `headOn` / `slideAround` だけ `3d/core/engine.js` から読み込む）。共通モジュールへの移行は次の段階で、回帰テスト（`tests/e2e/ouchi-regression.mjs`）を通しながら行う。
- `icons.js` / `textures.js` / `audio3d.js` は両ステージで共有（今は `3d/` 直下のまま）。変更は「追加のみ」にし、既存の名前・挙動を変えない。

- **外部依存**
  - Three.js 0.170：jsDelivr から ES Modules を直接 import
  - Google Fonts：Noto Sans JP（400 / 500 / 700）

### game3d.js の主な構造（上から順）
| 区分 | 主な定義 | メモ |
|---|---|---|
| 設定 | `EYE`（adult 1.58 / child 0.92）, `PR`, `STEP_Z`, `GENKAN_Y`, `LQ`, `SPEED` | `?lq` は低画質（テスト用）、`?speed=N` は演出の倍速 |
| 描画 | `GL_PROBE`（使い捨ての WebGL で float 描画の可否・ソフトウェア描画を判定）, renderer 設定, `post`・`fxLevel`・`FX_PR`・`governQuality`（画質の自動調整）, `M`（共有マテリアル）, PMREM 環境マップ（`ENV_MATS` だけに適用） | 影は `shadowDirty` と `renderer.shadowMap.autoUpdate=false` で必要なときだけ更新 |
| 照り返し | `GI`（createRoomCapture）, `PROBE_AT`（living / hall / genkan の撮影位置と箱）, `captureRoom()`, `updateGI()`, `envPending`・`envKey` | 撮影は `resetWorld()` の3フレーム後。対策の組み合わせが前と同じなら撮り直さない。SH は `L.probe`（LightProbe）に、プレイヤーの位置と明るさで混ぜて入れる |
| 形状ヘルパー | `B`, `BB`, `cyl`, `plane`, `floorPlane`, `ceilingPlane`, `baseboard`, `lightSwitch`, `leverHandle`, `worldUV` | 箱は「底面基準」で置く。UV は 1m＝テクスチャ1枚 |
| 建物 | `buildShell` → `buildLiving` → `buildHallway` → `buildGenkan` → `buildDetails`（接地影・壁際AO・廻り縁）→ `buildLights` | `R` にシーン内の参照、`L` にライトを入れる |
| 世界状態 | `world = { part, measures }`, `has(id)`, `isQuake()`, `isPractice()` | part：0＝れんしゅう / 1＝子ども編 / 2＝おとな編 / 3＝検証ラン |
| 当たり判定 | `AREAS`（歩ける範囲）, `FURN`（家具）, `blockedBy()`, `walkable()` | 移動は X / Z を別々に判定（壁ずり） |
| 進行状態 | `state`（title / partintro / intro / play / action / dead / exit / clear / confirm）, `gen`, `elapsed`, `held`, `attempt`, `run` | `gen` は `resetWorld()` のたびに増える。古い async 処理は `if (g !== gen) return` で止める |
| 事前対策 | `MEASURE_FX[id](animate)`, `MPOINT`, `updateMarkers` | 第2部はアニメ付き、第3部は `animate=false` で即反映。対策済みの場所では案内カード（`#act`）を出さず、✓ のマークは約2秒見せてから消す（片づけた場所に表示が残らないように。進み具合はミニマップと上部の「対策済み n/5」で見せる。通学路編・保育室編の第2部も同じ）。本棚の対策は天井に突っ張る工具不要の転倒防止棒（`R.antiTip`。ユーザー指定。L字金具に戻さない。保育室編の絵本棚・ロッカーの是正も同じ突っ張り棒で、`R.antiTip`・`R.antiTipPoles`） |
| 直接タップ | `TAP_RANGE`, `buildTapTargets()`, `addProxy()`, `actionFor()`, `targetDistance()`, `pickTarget()`, `handleTap()`, `updateTapRings()` | 透明なヒットボックスは `proxyMat({visible:false})`。壁による遮へいは `shellCount` で判定 |
| 世界の再構築 | `resetWorld()` | シーンの子を破棄（`disposeTree`、キャッシュ済みテクスチャは破棄しない）→ 再構築 → 状態リセット |
| UI | `toast`, `guide`, `layoutVars`（上部UIの実高さを CSS 変数へ）, ミニマップ（`drawMinimap`）, `updateExitDir`, `showHints`, `renderHUD`, `showPlayUI` | ルビ入りの文は `<span>` で包んでから flex に入れる |
| 災害演出 | `quakeIntro({quick})`, `aftershock`, `updateTimer`（煙・心拍）, `updateHeadCycle` | |
| 危険 | `inZone`, `hazardActive`, `checkHazards`, `warnings`, `speedFactor`, `DEATH[id]`, `die`, `showGameOver` | |
| アクション | `findAction`（ボタン用の近距離判定）, `updateAction`, `doAction`, `runGauge`（円ゲージ・移動で中止）, `putDown`, `exitHouse` | |
| 進行 | `startPart`, `showStory`, `startPlay`, `showClear`, `showResult`, `tryStartTest`, `goPart3` | 記録は localStorage の `kiken3d-rpg-v1` |
| 入力 | 移動パッド（`joy`）, キー（`keys`）, `touches`（pointerId ごと）, `endPointer`, `updateHover`, `turnAround`, `setFuri` | |
| ループ | `loop()`（トゥイーン → 落下物 → タイマー → 移動 → 危険判定 → UI → 描画） | 覆う画面（クリア・結果）の表示中は描画しない |
| テスト用フック | `window.__g3d`（state, teleport, lookAt, screenOf, pick, elapsed, eq, world, mapColors, markers, fx, setFx, post, giSH, PROBE_AT, captureRoom など） | 自動テストが使う。名前を変えるときはテストも直す |

---

## 3. 全ステージ共通のコア学習ループ（3部構成）

新ステージでも、この流れと仕組みを必ず守ります。

> **例外：番外編「完全避難チャレンジ」（`hinan`）** は高難度のタイムアタック専用で、第2部・第3部を持たない（ユーザー指定）。100cm 目線で4エリアを通し120秒で脱出する。それ以外（装備2つまで・約2秒の拾う動作・誘惑ダミー・自力回避ルート・即ゲームオーバー＋1タップでやり直し・操作確認・UI/操作/テストの規約）は全ステージと同じに守る。エリアの切り替えでは「残り時間・装備・ミス・つまずき・エリアごとのタイム」を引き継ぎ、記録は `kiken3d-hinan-v1`（自己ベスト・最高ランク）。`?area=n&items=a,b` で途中のエリアから始めた場合は記録しない。

| パート | 視点 | 状況 | 必須要素 |
|---|---|---|---|
| れんしゅう（任意） | 100cm | 災害なし | 操作の練習（移動・見回し・ゴール・ドア）。危険・時間制限なし。記録は保存しない |
| **第1部 子ども編** | **100cm** | 災害直後 | 急ぐ理由のあるストーリーと制限時間（基準45秒）。余震・煙などの演出。**持てるアイテムは2つまで**（3つ目は持ちかえ）、拾うのに約2秒、**誘惑ダミー**（例：ゲーム機。3秒ロス、時間切れで「モノより命！」）。**アイテムなしでも突破できる自力回避ルート**を必ず用意。失敗したら即ゲームオーバー＋短い理由とヒント＋**1タップでリトライ** |
| **第2部 おとな編** | **170cm** | 災害前の日常 | 時間制限なし。**0円で今日からできる対策**と**有料グッズ（目安金額）**の費用を見える化（「対策済み n/5」「合計◯円（うち0円対策◯件）」）。対策すると3D空間の見た目が変わる |
| **第3部 検証ラン** | **100cm** | 第1部と同じ災害 | 対策した場所は安全、対策し忘れた場所だけ危険が残る。アイテムを探さず短時間（目安10〜15秒）で脱出できる体験。最終画面で第1部と比較（脱出タイム・残り時間・ケガ回数・拾ったアイテム数・実施した対策と目安費用） |

- **講義・確認用の近道**
  - タイトル画面から「第2部（おとな編）から試す」で直接始められること。
  - URL の `?part=0|1|2|3` でもそのパートから直接始められること。
- **難易度の目安**（自動テストのロボット操作。人はおよそ1.5倍かかる）

  | 遊び方 | 目安タイム |
  |---|---|
  | アイテム0個 | 約17秒 |
  | アイテム2個 | 約24秒 |
  | 3つすべて回収 | 約31秒（人なら45秒ギリギリ〜間に合わない） |
  | 第3部・全対策 | 約10秒 |

  新ステージでも、同じ水準になるようにルート計測で調整する。

---

## 4. UI・タイポグラフィ・レイアウト規約（過去の崩れの再発防止）

### 必須
- **フォント**：Noto Sans JP。**絵文字は禁止**（UI・3D空間のマーカー・文言データのすべて）。アイコンは `3d/icons.js` の線画SVGだけを使う。
  - HTML：`svg(name, cls, size)` か、スプライトの `<use href="#i-…">`
  - Canvas：`drawIcon()`
  - 文言データ：`[[i:名前]]` 記法
- **【重要】すべての `<svg>` に `width` / `height`（と `fill="none" stroke="currentColor"` などの属性）をHTMLに直接書く。** CSS でも `svg.ic { width; height; flex-shrink: 0; max-width/max-height: 48px }` を指定する。
  - 理由：CSS が当たらない状態で SVG が130px以上に膨らみ、ボタンが巨大な円になった（iPad Safari で実際に発生）。
- **【重要】キャッシュの食い違い対策**
  - ステージのUIのCSSは、そのステージのHTML内の `<style>` に書く。外部CSSにする場合は、必ず `?v=` を付けて読み込む。
  - JS モジュールは `3d/game3d.js?v=YYYYMMDD` のようにバージョン付きで読み込み、**モジュール同士の import にも同じ `?v=` を付ける**（そろえないと同じモジュールが二重に読み込まれる）。
  - **JS を変更したら、すべての `?v=` を新しい値にそろえて更新する**（`3d.html` の `<script>` と各 `import`）。
  - **公開ファイル（HTML・JS・CSS・アイコン・manifest）を変えたら、最後に `node tools/update-sw.mjs` を実行する。** `sw.js` の保存一覧と VERSION（中身のハッシュ）が更新され、利用者の端末で新しい版に入れ替わる。忘れると `pwa.mjs` が失敗する。
  - Service Worker のキャッシュ方針：HTML はネットワーク優先（4秒で保存版）、`?v=` 付きと Three.js は保存版優先、フォントは保存版＋裏で更新。だから **`?v=` を上げずに JS を変えると、オフライン対応済みの端末には届かない**（今まで以上に `?v=` の更新が必須）。
  - 手元のサーバー（localhost）と自動テスト（webdriver）では、`?sw=1` のときだけ Service Worker を登録する。`?sw=0` で解除と保存内容の削除。
  - 現在の値は `?v=20261222`（おうち編のグラフィック強化（20261219）・第2部の対策済みの表示の修正（20261221）のあと、倒れた物の置き方（床にめり込まない）とおうち編の暗い廊下の荷物の判定を直したときの値で、おうち編・通学路編・保育室編・完全避難チャレンジ編・共通CSS・講師用ガイドのすべてをこの値にそろえた。72時間シミュレーション（`sim/bcp72/`）の JS は別管理）。次に JS / 共通CSS を触るときは、全ファイルの値を新しくそろえること。
- **ふりがな**
  - 画面にON/OFFスイッチを置く（タイトル・各カードの右上、HUDの右上）。**初期値は OFF** で、`html:not(.furi-on) rt, rp { display: none !important }` で確実に隠す。設定は localStorage の `kiken3d-furi` に保存する。
  - ON のときは本文の行間を 2.05（`--lh`）にして、ルビが上下の行に触れないようにする（必要なら見出し直下に余白を足す）。
  - 文言は標準的な漢字かな交じり文で書き、ふりがなは `{漢字|かんじ}` 記法で付ける（`furi()` が `<ruby>` に変換）。
  - **ボタンのラベルにはルビを付けない**（`plain()` の平易な表記にし、`.btn rt { display: none }` で隠す）。ラベルは `display: inline-flex; align-items: center; justify-content: center` で上下中央に揃える。
- **ルビと flex**：ルビ入りの文を flex / grid コンテナに直接入れると、`<ruby>` が1文字ずつの要素になって間が開く。**必ず `<span>` で包む**。セレクタは `.x > span` のように直下だけに当てる。
- **タイトルカードは、PC と iPad（横・縦）でスクロールなしの1画面に収める。** スマホ縦だけはカード内のスクロールを許す。
  - リストの既定の黒丸・番号は `list-style: none !important; padding-left: 0` で消す。
  - ボタンの優先度は3段階：
    1. 最優先：横幅いっぱいのメインボタン
    2. 第2：枠線ボタン
    3. 補助：一番下に控えめなテキストリンク
- **案内とナビゲーションの標準**
  - 各パートの最初に、1画面のストーリー＆ゴールカード（「わかった！スタート」）を出す。
  - 右上のミニマップに、現在地と向き・ゴール（EXIT）・第2部の未対策マーカー（オレンジ→緑の✓）を出す。
  - ゴール方向インジケーター（上／左／右／下＋残り距離）と、ゴール側の3Dの「EXIT」サインを置く。
  - 初回だけの操作ヒントは、操作した瞬間に消す。リトライ時は出さない。
- **デザイントークン**（`3d.html` の `:root`）
  - 色：白・オフホワイト（`--bg` / `--card`）、深緑（`--green`）、ネイビー（`--navy`）、アクセントのオレンジ（`--orange`）
  - 角丸：`--r-lg` 20px / `--r-md` 14px / `--r-sm` 10px
  - 影：`--shadow` / `--shadow-lg`
  - HUD：すりガラス（`.glass`：`backdrop-filter` ＋ `-webkit-backdrop-filter`）
- **安全域**：画面端のUIは `env(safe-area-inset-*)`（`--st/--sb/--sl/--sr`）を加味する。

### 禁止
- 絵文字。サイズ属性のない `<svg>`。バージョンなしの外部CSS・JS。
- ボタン内のルビ。`.btn` の汎用ルールで個別ボタンの幅・形を上書きしてしまうこと（例：`.btn { max-width: 100% }` が `.btn-test` の幅制限を消した）。
- 画面中央の説明カードやゲージがタップを奪うこと。`.act, .act-info, .gauge` は `pointer-events: none` にし、ボタンだけ `auto` にする。

---

## 5. 操作性・UX規約（iPad / スマホ / PC 共通）

- **直接タップ／クリック（Raycaster）とアクションボタンを両立する**
  - 対象には見た目より大きい透明なヒットボックスを付ける（`addProxy`）。壁などにさえぎられた物は反応させない。
  - `TAP_RANGE`（2.6m）以内なら実行し、遠い場合は「もう少し近づこう！」トーストと控えめな音を出す。無反応にはしない。
  - **タップの判定**：12px 未満の移動、かつ 350ms 以内に離したときだけタップとする。時間は `event.timeStamp`（入力の時刻）で測る。6px 動くまでは視点を回さない。
  - 近くの操作できる対象には光るリング、タップした位置には波紋を出し、選択音・完了音を鳴らす。完了時は「〇〇を装備した！」「対策完了！」と表示する。PCでは対象の上でカーソルを `pointer` にする。
- **同時操作**：移動パッド（左手）と見回しのドラッグ（右手）を pointerId ごとに独立して管理する。パッドは `setPointerCapture` を使い、指が枠の外に出ても離すまで移動を続ける。入力はなめらかに追従させる（`moveVec`）。
- **壁ずり**：衝突は X / Z を別々に判定し、細かく分けて動かす（すり抜け防止）。
- **約2秒の動作（拾う・どかす）**：1タップで進む円ゲージにする（長押し不要）。移動の操作をすると中止し、「動いたので中止しました」と表示する。ゲージの間も残り時間は減る。
- **床に落ちている物の判定（ユーザー指定・全ステージ）**：アウト・つまずきは「物の真上を通ろうとしたときだけ」。横を通る・ふちをかすめるのはセーフにする（避けているのに進めない・アウトになる、をなくす）。
  - ガラス片・こぼれた液体・段差・床の小物：体の中心が見た目の範囲の、ふちから内側（段差 12cm・ガラス 15cm）に入ったときだけ（`onTop`。おうち編は `inZone("glass")`、完全避難は `deepIn`）。判定の範囲は見た目（破片・水たまり・荷物）に合わせる。見た目より広い長方形で判定しない。
  - 倒れた物（`TRIP_OBST`・hinan の `trips`）：当たり判定は固いまま、真正面から入るとき（`headOn`。ずれ約26°以内）だけつまずく。かすめたら壁ずり、角で止まったら `slideAround` でまわりこむ（`3d/core/engine.js`）。「止まった」は位置がまったく変わらないことではなく、1歩の15%未満しか進めなかったこと（`barelyMoved`。パッドの操作はまっすぐにならず、ごくわずかに横へずれるので、完全一致で判定するとまわりこみが働かない）。おうち編の暗い廊下の荷物（`R.boxObst`）も同じで、真正面からぶつかったときだけ転ぶ（`hall`）。
  - 倒れた物の見た目は床にめり込ませない（傾けた物は、いちばん低い角・車輪・ふちが床に着く高さに置く。傾けてから向きを変えるときは `rotation.order = "YXZ"`）。地震の演出で倒すときは、最後の姿勢を世界の作成側と同じ値にする（演出側に別の数字を書かない）。
  - 崩れた荷物（おうち編 `DOOR_PILE`・保育室編 `EXIT_PILE`）：荷物の床の範囲（向きのある長方形）＋数cmに入ったらアウト。「どかす」が必要な場所は、見た目でも通り抜けられないように置く（保育室編はテストで、すき間をすり抜けられないことを確認している）。
  - 例外（近づくだけで危険のまま）：火花の出る垂れた電線（`wire`）、上から落ちてくる物、倒れてくる家具・塀・自販機、火・けむり、動くワゴン。
- **ふりかえる**：画面右下のボタン（キーボードは `R`）で、なめらかに180°向きを変える。
- **キーボード**：WASD・矢印キー・Q/E（向きを変える）、Enter / Space / F（アクション）。
- **演出の時間**：時間切れ・余震・煙・心拍の演出は、ゲーム内の経過時間（`elapsed`）に合わせて進める。

---

## 6. 3Dグラフィック・パフォーマンス規約

- **Three.js の設定**
  - `antialias: true`、`setPixelRatio(min(devicePixelRatio, 2))`（`?lq` のときは 0.5）
  - **おうち編の例外（2026-12）**：画面効果（`3d/post.js`）を使うときは、シーンを HalfFloat・MSAA 4x のバッファに描くので、キャンバスは `antialias: false`（同じ大きさのバッファを二重に持たない）。解像度の上限は画質ごと（`FX_PR`：0=1 / 1=1.25 / 2=1.5 / 3=2）。画質0でも画面効果の経路（色の仕上げとアンチエイリアス）で描き、環境遮蔽・ブルームだけ省く。
  - **ソフトウェア描画（SwiftShader・llvmpipe など。GPU が無効の PC・仮想デスクトップ）**では、自動で従来の軽い描画（画面効果・照り返しの撮影・光の筋なし、`antialias: true`、影 1024²）にする。`?fx=0〜3` を付けたときだけ判定をやめてその画質に固定する（自動テストで高画質を確かめるときは `?fx=3`）。
  - `outputColorSpace = SRGBColorSpace`、`toneMapping = ACESFilmicToneMapping`、`shadowMap.type = PCFSoftShadowMap`、シャドウマップは 1024²
  - **PMREM の環境マップは、映り込みが見える素材（ガラス・金属・床・木部・陶器）にだけ適用する。**`scene.environment` を全体にかけると重い。
- **照明**
  - 窓からの寒色寄りの自然光（平行光源＋半球光）と、天井の暖色照明（スポット＋補助光＋光るシェード）を組み合わせる。
  - 停電時は環境光と天井の照り返しも落とし、懐中電灯・センサーライトが映えるようにする。
  - おうち編の間接光は、部屋を撮影した SH（`L.probe`）で入れる。撮影が終わるまでは半球光で代わりをし、`giMix` で切り替える（半球光と天井の発光を弱める）。照明の明るさを変えたら `updateGI()` の重みも見直す。
- **質感**
  - 単色のブロックは避け、Canvas で作る高精細テクスチャ（カラー＋バンプ）を使う。テクスチャは `memo()` でキャッシュし、起動時に1回だけ生成する。キャッシュ済みのものは `userData.cached` が付き、`disposeTree` で破棄しない。
  - 建築のディテール（巾木・廻り縁・ドア枠・スイッチ・照明器具・カーテン）と陰影（接地影・壁際の簡易AO）で本物らしさを出す。
- **負荷を抑える**
  - 小さな物（半径0.09m未満）は影を落とさない。
  - 影は、動きがあるときだけ描き直す（`shadowDirty`。待ち時間だけのトゥイーンには `idle: true` を付ける）。
  - タイトル・カードの背景表示中は、描画解像度を 0.6 倍に下げる。不透明な画面で隠れている間は描画しない。
  - シェーダーの種類を増やしすぎない（例：ラフネスマップは使わず、バンプマップに統一）。
  - 並列シェーダーコンパイルの拡張機能（`KHR_parallel_shader_compile`）があれば `compileAsync`、なければ `compile` を使う（警告を出さない）。
- **古い Safari への配慮**：`CanvasRenderingContext2D.roundRect` などの新しいAPIには、使えない場合の代替処理を用意する（描画ループを止めない）。

---

## 7. 新ステージ追加（横展開）の方針

### 原則
- **既存の「おうち編」（`3d.html` と `3d/*.js`）を壊さない。** 公開済みのURL `3d.html` は維持する。
- 共通部分（入力・HUD・ミニマップ・ゲージ・ふりがな・進行・結果画面・テクスチャ・アイコン・音）は、作り直さずに再利用する。
- 分割は段階的に行い、1段階ごとに既存の回帰テストがすべて合格することを確認する。

### 推奨するディレクトリと命名（2作目から段階的に移行）
```
3d.html                         おうち編（既存のURLのまま。中身は stages/ouchi を読む形へ段階的に移す）
stage.html?s=<stage-id>         または stages/<stage-id>.html（どちらかに統一する）
3d/core/                        全ステージ共通のエンジン
  engine.js                     renderer・シーン・ループ・トゥイーン・resetWorld の骨組み
  input.js                      移動パッド・ドラッグ・タップ・キーボード・ふりかえる
  ui.js                         toast / guide / HUD / ミニマップ / 方向ガイド / ヒント / 円ゲージ / ふりがな
  flow.js                       startPart / showStory / startPlay / 結果・比較画面 / 記録
  ui.css                        共通のUIスタイル（外部にするなら必ず ?v= を付ける。ステージ固有のCSSは各HTMLにインライン）
3d/shared/                      icons.js / textures.js / audio3d.js（今の 3d/ 直下から移す）
3d/stages/<stage-id>/
  stage.js                      ステージ定義（下記のインターフェース）
  world.js                      建物・家具・照明の生成、AREAS / FURN、タップ対象、MPOINT
  data.js                       ITEMS / DUMMY / HAZARDS / MEASURES / STORY / TIMEOUT（文言・費用・ふりがな）
```
- **stage-id**：ローマ字の小文字（例：`ouchi`（おうち）、`hoikushitsu`（保育室）、`kyoshitsu`（教室）、`tsugakuro`（通学路）、`osanpo`（お散歩））
- **記録のキー**：`kiken3d-<stage-id>-v1`（おうち編は互換のため `kiken3d-rpg-v1` のまま）
- **画像・音声ファイル**：使わない（プロシージャル生成）。どうしても必要な場合は `assets/<stage-id>/` に置く。

### ステージ定義のインターフェース（案）
```js
export default {
  id: "hoikushitsu",
  title: "保育室編",
  timeLimit: 45,
  spawn: { x, z, look: [x, y, z] },
  goal: { x, z, label: "EXIT" },          // 方向ガイド・ミニマップ・ドア
  map: { bounds, rooms: [...], labels },   // ミニマップの間取り
  build(ctx) {},                           // ctx = { scene, M, TX, B, BB, cyl, R, world } など
  areas: [...], furniture: [...],          // 歩ける範囲・家具（壁ずり判定に使う）
  items, dummy, hazards, measures, story,  // data.js から
  hazardLogic: { inZone, active, death, warnings, speedFactor },
  measureFx: { [id]: async (animate) => {} },
  tapTargets(ctx) {},                      // addProxy で当たり判定を登録
};
```
- 第1部の「自力回避ルート」「誘惑ダミー」「2つまで」、第2部の「0円対策と有料グッズ」「見た目の変化」、第3部の「比較」は、どのステージでも必須（3章を参照）。
- 屋外ステージ（通学路など）では、`buildShell` の代わりに地面・塀・車道などを作り、ミニマップの間取りデータをステージ側で持つ。

### 講義導入校向けの「合言葉（簡易パスコード）」による解放（設計指針）
- タイトル画面のステージ選択で、ロック中のステージにはSVGの鍵アイコンと合言葉の入力欄を出す。
- `3d/stages/index.js` にステージ一覧を置き、`{ id, title, locked: true, passHash }` を持たせる。`passHash` は SHA-256（ソルト＋合言葉）。`crypto.subtle.digest` で照合し、解放状態を localStorage の `kiken3d-unlock-<stage-id>` に保存する。
- 講義では、`?code=合言葉` 付きのURL（QRコード）で一度に解放できるようにする。
- **これは本当の保護ではない**（静的配信なので、ファイル自体は誰でも取得できる）。有料・限定コンテンツを守る必要がある場合は、サーバー側の認証が必要であることを明記する。

---

## 8. 自動テスト・Git 運用（完了条件）

### 進め方
- 作業中は確認や質問で止まらない。教育効果と iPad・スマホでの操作性を優先して自分で判断し、実装・テスト・修正まで終える。判断した点はPR本文に書く。

### 自動テスト（Playwright・Chromium。完了の必須条件）
- **環境**
  - Three.js の CDN には直接つながらないことがある。`npm pack three@0.170.0` で取得した `build/three.module.min.js` を、`page.route` で jsDelivr のURLの代わりに返す。
  - 静的サーバー：`python3 -m http.server 8765`
  - `?lq&speed=2`（低画質・2倍速）で動かす。ソフトウェア描画なので fps は 3〜10 程度しか出ない。
    - 時間に厳しいタップの判定は、ページ内で `PointerEvent` を発行して、入力の時刻を制御して検証する。
    - 待ちは `waitForFunction(() => window.__g3d.state === …)` を使い、固定時間の待ちに頼らない。
- **画面サイズ**：PC 1440×900・1280×720、iPad 横 1024×768・1180×820、iPad 縦 768×1024・820×1180、iPhone 13 縦・横
- **数値で検証すること**（`getBoundingClientRect()` / `getComputedStyle()`）
  - ボタンの高さが 40〜64px（HUDのボタンは34px以上）、角丸が24px以下、文字や子要素がはみ出さない
  - 画面内のすべての `<svg>` が 48px 以下
  - タイトルカードが PC・iPad でビューポート内に収まり、縦スクロールが 0px（iPad 横 1024×768 を必ず含める）
  - ふりがな OFF では `<rt>` の高さが 0、ON では表示され、ルビが他の行の字面と重ならず、本文の行間が1.85以上
  - リストの記号が `none`、リンクの色・下線、Noto Sans JP が当たっていること
  - HUD・ミニマップ・方向ガイド・ガイド・トースト・パッド・アクション・ボタン類が互いに重ならず、画面外にはみ出さない
- **機能**
  - 全パートの通しプレイ：第1部のゲームオーバー（各危険・時間切れ）→ 1タップでリトライ → クリア → 第2部の対策 → 第3部 → 比較画面。れんしゅうモードも含む
  - アイテム0〜3個のルートでクリアでき、進めなくなる箇所がないこと
  - 直接タップ、ドラッグで暴発しないこと、遠いときのトースト、ゲージの中止、ふりかえる、壁ずり、マルチタッチ（CDP の `Input.dispatchTouchEvent`）
- **コンソールのエラー・警告が 0 件**であること（ソフトウェア描画の `GPU stall` 系の警告は除外してよい）
- 性能：変更前のバージョンと起動時間・fps を比べ、極端に重くなっていないことを確認し、数値をPRに書く。
- 公開まわり（OGP・アイコン・manifest・オフライン・講師用ガイド・404）は `tests/e2e/pwa.mjs` で確認する。新しいページを足したら、`tools/update-sw.mjs` の `PAGES`・`tools/make-og.mjs` の `PAGES`・各 HTML の OGP / manifest / Service Worker 登録（ほかのページの `<head>` と `</body>` 直前をまねる）もそろえる。
- テストスクリプトは `tests/e2e/` にある（`node tests/e2e/run-all.mjs`。`node_modules`・`.cache`・`out` はコミットしない）。合言葉の正解確認は `TSUGAKURO_CODE` / `HOIKUSHITSU_CODE` / `HINAN_CODE` 環境変数で渡す（合言葉そのものをリポジトリに書かない）。完全避難チャレンジ編のロックは、テストでは `config.js` を差し替えて（`PASSCODE_ENABLED = true`）確認する。
- **2D版（`index.html`）の例外と規則**（ユーザー指定）：ふりがなは**初期値 ON**（localStorage の `kiken2d-furi`。3D版の `kiken3d-furi` とは別）で、画面のすべての漢字にルビを付ける。そのためボタンのラベルは漢字を使わない表記にする（ボタン内のルビ禁止と両立）。文言は「見出し22字・ボタン12字・結論＋気づき40字」以内。イラスト（`.scene-svg`）は SVG 48px 以下の規則の対象外。2D版の `?v=` はほかのステージと別に管理してよい（現在 `?v=20261208`）。
- **保育室編の文言ルール**：第1部（子ども編）の文言（ITEMS / DUMMY / TIMEOUT / HAZARDS / TRIPS / STORY[0〜1]）には「指導検査」「文書指導」を使わない（`hoikushitsu-play.mjs` で確認）。指導検査の表現は特定の自治体の基準ではなく、一般的な指導検査チェック項目をもとにした教材用の表現にする。

### Git 運用
- **`main` に直接プッシュしない。** 必ず作業用ブランチ（例：`claude/<内容>`）にコミットし、プルリクエストを作る。マージは人が行う。
- 強制プッシュはしない。マージ済みのブランチを再利用するときは、最新の `main` から作り直す。
- コミットメッセージとPR本文は日本語。PR本文には概要・変更点・判断したこと・テスト結果（数値）・確認のお願い（実機確認など）を書く。
- JS を変更したら、`?v=` のキャッシュバスターを更新する（4章）。README も利用者向けの説明として更新する。

---

## 9. 既知の落とし穴（チェックリスト）
- [ ] 新しい `<svg>` に `width` / `height` 属性と CSS サイズがあるか
- [ ] ルビ入りの文を flex / grid に直接入れていないか（`<span>` で包む）
- [ ] JS を変えたのに `?v=` を上げ忘れていないか
- [ ] 公開ファイルを変えたあと `node tools/update-sw.mjs` を実行したか
- [ ] 非同期の演出が、`resetWorld()` 後に古い世界を動かしていないか（`gen` のチェック）
- [ ] 待ち時間だけのトゥイーンに `idle` を付けたか（付けないと影を毎フレーム描き直す）
- [ ] 新しい当たり判定（ヒットボックス）が、別の対象の前をふさいでいないか（例：第2部「高い所の小物」の大きな箱が玄関前の対策のタップを奪った）
- [ ] 画面中央のカード類が `pointer-events: none` になっているか
- [ ] `.btn` などの汎用ルールが、個別のボタンの指定を上書きしていないか
- [ ] 3D演出が強すぎて文字が読めなくなっていないか（煙・赤いフラッシュの上でも、カードの文字は読めること）
- [ ] HalfFloat のバッファに NaN・Inf が入っていないか（金属でツヤの強い素材は点光源の反射が半精度の上限を超えて Inf になり、ブルームや SH を通して画面全体が真っ黒になった。`patchEnvMaterial` の出力の上限・ブルームと合成の `isnan` ガード・SH 読み出しの上限を外さない。鏡は roughness 0.06 以上）
- [ ] おうち編の高画質の見た目は、ソフトウェア描画の既定では出ない。見た目・コンソールの確認は `?fx=3` でも行ったか（`ouchi-regression.mjs` が確認する）
- [ ] 大きな Canvas テクスチャを増やしていないか（GPU のメモリ。2048² は床など主役だけ。家具の木は 1024×512）。色違いだけのテクスチャは、模様の下地を1回だけ作って色を塗り分け、バンプは `clone()` で共有する（`linenBase` / `clothWallBase` / `concreteBase`。clone は画像を共有するので GPU に1回だけ送られる）
- [ ] 角を丸めた箱（`roundedBox`）の分割を増やしすぎていないか（省略時は半径 1.5cm 未満で1段・それ以上で2段。ソフトウェア描画では三角形の数がそのまま重さになる）
