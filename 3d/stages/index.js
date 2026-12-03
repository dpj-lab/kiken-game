/* =========================================================
 * ステージ一覧と「合言葉（簡易パスコード）」の設定
 *
 *  PASSCODE_ENABLED を false にすると、ロック中のステージも合言葉なしで遊べます。
 *
 *  合言葉の変え方：
 *    1) ソルト（salt）と新しい合言葉をつなげた文字列の SHA-256 を求める
 *       node -e "console.log(require('crypto').createHash('sha256').update('kiken3d-<stage-id>:' + '新しい合言葉').digest('hex'))"
 *       （ソルトはステージごと：kiken3d-tsugakuro: / kiken3d-hoikushitsu: / kiken3d-hinan:）
 *    2) 下の passHash を、その値に書きかえる（JS を変えたら ?v= も上げる）
 *
 *  【注意】これは本当の保護ではありません。静的配信（GitHub Pages）なので、ファイル自体は誰でも取得できます。
 *  有料・限定コンテンツとして守る必要がある場合は、サーバー側の認証が必要です。
 * ========================================================= */
import { PASSCODE_ENABLED as HINAN_PASSCODE_ENABLED } from "../hinan/config.js?v=20261207";

export const PASSCODE_ENABLED = true;

export const STAGES = [
  { id: "ouchi", title: "おうち編", url: "3d.html", locked: false },
  {
    id: "tsugakuro",
    title: "通学路編",
    url: "tsugakuro.html",
    locked: true,
    salt: "kiken3d-tsugakuro:",
    passHash: "77a8a5b417e82288a1970aed5e5e514c9157d48fe4040480b9082a27d386f618",
  },
  {
    id: "hoikushitsu",
    title: "保育室編",
    url: "hoikushitsu.html",
    locked: true,
    salt: "kiken3d-hoikushitsu:",
    passHash: "0a836ae5d60d8a458c10275e7f78670dd931a5889b9c126651b1c9b5f225c07c",
  },
  {
    // 番外編（高難度4連続ステージ）。合言葉ゲートは 3d/hinan/config.js の PASSCODE_ENABLED で切り替える（初期値 false＝公開）
    id: "hinan",
    title: "完全避難チャレンジ編",
    url: "hinan.html",
    locked: true,
    passcodeEnabled: HINAN_PASSCODE_ENABLED,
    salt: "kiken3d-hinan:",
    passHash: "234f9f73a7cdff2e2782650297a5381b06acd3e04859120e45104ba95c951f8d",
  },
];

export const stageById = (id) => STAGES.find((s) => s.id === id);
