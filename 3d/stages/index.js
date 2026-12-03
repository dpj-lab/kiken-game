/* =========================================================
 * ステージ一覧と「合言葉（簡易パスコード）」の設定
 *
 *  PASSCODE_ENABLED を false にすると、ロック中のステージも合言葉なしで遊べます。
 *
 *  合言葉の変え方：
 *    1) ソルト（salt）と新しい合言葉をつなげた文字列の SHA-256 を求める
 *       node -e "console.log(require('crypto').createHash('sha256').update('kiken3d-<stage-id>:' + '新しい合言葉').digest('hex'))"
 *       （ソルトはステージごと：kiken3d-tsugakuro: / kiken3d-hoikushitsu:）
 *    2) 下の passHash を、その値に書きかえる（JS を変えたら ?v= も上げる）
 *
 *  【注意】これは本当の保護ではありません。静的配信（GitHub Pages）なので、ファイル自体は誰でも取得できます。
 *  有料・限定コンテンツとして守る必要がある場合は、サーバー側の認証が必要です。
 * ========================================================= */
export const PASSCODE_ENABLED = true;

export const STAGES = [
  { id: "ouchi", title: "おうち編", url: "3d.html", locked: false },
  {
    id: "tsugakuro",
    title: "通学路編",
    url: "tsugakuro.html",
    locked: true,
    salt: "kiken3d-tsugakuro:",
    passHash: "2ca0947e90dbaad666646b2f028e36e8f5881845ae844eb43ef6e1340bfe7839",
  },
  {
    id: "hoikushitsu",
    title: "保育室編",
    url: "hoikushitsu.html",
    locked: true,
    salt: "kiken3d-hoikushitsu:",
    passHash: "bf89072c04e958239c2e3f12b5fa539460d7aa3ae26b557a1023347201234627",
  },
];

export const stageById = (id) => STAGES.find((s) => s.id === id);
