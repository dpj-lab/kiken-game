/* =========================================================
 * 保育所72時間シミュレーション：設定・シナリオ（文言と数字）
 *  受講者は判断を選ばない。「よくある園」が72時間を過ごす様子を、上から見る。
 *  講師は、止まった場面（出来事）で「ここで水が足りなくなった」などを説明する。
 *  - 数字はすべて講義用の仮の値（設計書「計算のルールと前提」）。根拠は BASIS に書く（画面「数字の根拠」）
 *  - ふりがなは {漢字|かんじ} 記法（furi() が <ruby> に変換）。ボタンのラベルには付けない
 *  - 絵文字は使わない（CLAUDE.md 4章）
 * ========================================================= */

import { current, DEFAULTS } from "./settings.js?v=20261218";

/**
 * 自分の園の数字（はじめの画面「自分の園の数字を入れる」）。空欄の項目は教材の値
 *  CUSTOM：1つでも入力があるか / CFG：計算に使う値
 */
export const CFG = current();
export const CUSTOM = CFG.custom;
export const ENG = CFG.name;

/** 年齢区分（4・5歳は配置基準をまとめて計算する） */
export const AGES = ["0歳", "1歳", "2歳", "3歳", "4歳", "5歳"];

/** 当日の登園（教材の値は85名） */
export const PRESENT = [0, 1, 2, 3, 4, 5].map((i) => CFG[`k${i}`]);
export const KIDS_TOTAL = PRESENT.reduce((a, b) => a + b, 0);
/** 教材の園（85名）との比。お迎えの進み方・3日目に戻る子の数を、同じ割合で動かす */
const SCALE = KIDS_TOTAL / 85;
const sc = (n) => Math.round(n * SCALE);

/**
 * 配置基準（年齢別の子どもの数：保育士1人）。児童福祉施設の設備及び運営に関する基準 第33条第2項
 *  0歳 3：1、1・2歳 6：1、3歳 15：1、4・5歳 25：1（3歳と4・5歳は2024年4月の改正後の値）
 *  1歳児の5：1は2025年度からの加算（公定価格）で、基準ではないので使わない
 */
export const RATIO = { 0: 3, 1: 6, 2: 6, 3: 15, 45: 25 };

/**
 * お迎えの進み方（発災からの時間 → 園に残る子どもの数）。この間は直線でつなぐ
 *  鉄道が止まり、1日目の夜も3割ほどが残る想定
 *  発災から1時間は園庭に避難していて、お迎えはまだ来られない。最初のお迎えは部屋に戻ったあと（1.6時間＝12:06ごろ。保護者は0.6時間前から玄関で待つので、玄関に来るのは部屋に戻るのと同じころ）
 */
export const REMAIN_CURVE = [
  [0, 85], [1.6, 85], [2.5, 80], [5.5, 55], [7.5, 30], [12, 20], [21.5, 15], [28.5, 8], [46.5, 3], [60, 1], [66, 0],
].map(([h, n], i) => [h, i <= 1 ? KIDS_TOTAL : Math.min(KIDS_TOTAL, sc(n))]);

/** 3日目の再開：仕事を休めない保護者（医療・介護など）の子が戻ってくる */
export const RETURNERS = { count: sc(12), arrive: [46.6, 47.4], leave: [54.6, 55.4] };

/**
 * 職員（教材の園は発災時に園内23名：保育士16名＋保育士以外7名）
 *  role：care（保育士）・head（園長）・chief（主任）・nurse（看護師）・cook（調理員）・clerk（事務）
 *  保育士の動き方（教材の園の16名の内訳。人数を変えたときは同じ割合で分ける）
 *   night 4：夜通しいて2日目の夕方に帰宅、3日目の朝に出勤 / always 4：72時間ずっと
 *   walk 3：夜は帰宅し、2日目の朝に歩いて出勤 / day3 1：夜は帰宅し、3日目の朝に出勤
 *   phone 2：ずっといて、はじめは電話の対応 / home 2：自宅が被害を受け、18:00に帰宅
 */
const CARE_MIX = [["night", 4], ["always", 4], ["walk", 3], ["day3", 1], ["phone", 2], ["home", 2]];
const CARE_ON = { night: [[0, 31], [46.5, 72]], walk: [[0, 9.5], [23, 72]], day3: [[0, 9.5], [46.5, 72]], home: [[0, 7.5]] };
/** 保育士以外の職員：少ないときは、この順に置く（園長・主任・調理員・事務・看護師・調理員・調理員） */
const OTHER_ORDER = ["head", "chief", "cook1", "clerk", "nurse", "cook2", "cook3"];
const OTHER_ROLE = { head: "head", chief: "chief", nurse: "nurse", cook1: "cook", cook2: "cook", cook3: "cook", clerk: "clerk" };
const OTHER_ON = { cook1: [[0, 31]], clerk: [[0, 31]], cook2: [[0, 9.5]], cook3: [[0, 9.5]] };

/** n 名を割合で分ける（端数は大きい順に配る。16名なら教材の内訳とまったく同じ） */
function splitBy(n, mix) {
  const total = mix.reduce((a, [, w]) => a + w, 0);
  const raw = mix.map(([k, w]) => [k, (n * w) / total]);
  const out = Object.fromEntries(raw.map(([k, x]) => [k, Math.floor(x)]));
  let rest = n - Object.values(out).reduce((a, b) => a + b, 0);
  [...raw].sort((a, b) => (b[1] % 1) - (a[1] % 1)).forEach(([k]) => { if (rest > 0) { out[k]++; rest--; } });
  return out;
}

export const CARE_SPLIT = splitBy(CFG.care, CARE_MIX);
export const STAFF = [];
/** 園にいる時間帯（発災からの時間。書いていない職員は 0〜72 時間ずっと） */
export const STAFF_ON = {};
const CARE_GROUP = {};
for (const [g] of CARE_MIX) for (let i = 0; i < CARE_SPLIT[g]; i++) {
  const id = `h${STAFF.length + 1}`;
  STAFF.push({ id, role: "care" }); CARE_GROUP[id] = g;
  if (CARE_ON[g]) STAFF_ON[id] = CARE_ON[g];
}
{
  const use = new Set(OTHER_ORDER.slice(0, CFG.other));
  for (const id of ["head", "chief", "nurse", "cook1", "cook2", "cook3", "clerk"]) if (use.has(id)) {
    STAFF.push({ id, role: OTHER_ROLE[id] });
    if (OTHER_ON[id]) STAFF_ON[id] = OTHER_ON[id];
  }
  // 8名目からは事務・補助の職員（調理員2・3と同じく、1日目の夜は帰宅する）
  for (let i = OTHER_ORDER.length; i < CFG.other; i++) {
    const id = `ex${i - OTHER_ORDER.length + 1}`;
    STAFF.push({ id, role: "clerk" });
    STAFF_ON[id] = [[0, 9.5]];
  }
}
const careIn = (g) => STAFF.filter((s) => CARE_GROUP[s.id] === g).map((s) => s.id);

/** 保育以外の仕事に回る保育士（電話・引き渡しの受付）。引き渡しは、夜に帰宅する保育士のうち後の2名 */
export const TASKS = [
  ...careIn("phone").map((id) => ({ id, place: "office", from: 1, to: 7.5, label: "電話" })),
  ...[...careIn("walk"), ...careIn("day3")].slice(-2).map((id) => ({ id, place: "entrance", from: 1, to: 9.5, label: "引き渡し" })),
];
/** 夜の仮眠（2交代）：[はじまり, 交代, おわり]。園にいる職員の前半・後半で交代 */
export const NIGHTS = [[10.5, 15.5, 20.5], [34.5, 39.5, 44.5], [58.5, 63.5, 68.5]];

/** 備蓄（よくある園の水準） */
export const STOCK = {
  water: { label: "飲料水", unit: "L", amount: CFG.water, note: `2Lペットボトル${Math.floor(CFG.water / 2)}本` },
  food: { label: "非常食", unit: "食", amount: CFG.food, note: "アルファ米・ビスケット" },
  milk: { label: "ミルク", unit: "回分", amount: CFG.powder + CFG.liquid, note: `粉ミルク${CFG.powder}回分（作るのに水が要る）＋液体ミルク${CFG.liquid}本` },
  diaper: { label: "おむつ", unit: "枚", amount: CFG.diaper, note: "園の予備" },
  toilet: { label: "簡易トイレ", unit: "回分", amount: CFG.toilet, note: "断水でトイレが流せないときに使う" },
};
export const STOCK_KEYS = ["water", "food", "milk", "diaper", "toilet"];
export const MILK_LIQUID = CFG.liquid; // 液体ミルク（そのまま飲める）。残りは粉ミルク

/** 1人1日あたりの消費量（仮の値を含む） */
export const RATE = {
  waterAdult: 3,   // 大人（職員）1人1日3L。出典あり（BASIS「職員の水と食事」）
  waterChild: 1.5, // 子ども1人1日1.5L（大人の半分。仮）
  lifeWater: 17,   // 生活用水（手洗い・洗面・片づけ）1人1日。応急給水の目標20L（飲料・洗面など）から飲み水3Lを引いた量。備蓄からは減らさず、別枠で示す
  meals: 3,        // 仮（0歳児はミルク）
  milk: 5,         // 0歳児（仮）
  diaper: 6,       // 0〜2歳児（仮）
  toilet: 5,       // 3〜5歳児と職員（仮）
};

/**
 * 2階の点検（発災から1時間半後）。使える部屋と、使えない部屋（理由つき）
 *  点検の前は2階をすべて使わない。点検のあとも、夜は余震に備えて全員1階のホールで過ごす
 */
export const FLOOR2 = {
  checkH: 1.5,
  use: { r4: 4, r5: 5 },                       // 部屋 → その部屋で過ごす年齢
  closed: { r3: "窓ガラスが割れた", play2: "照明が落ちた" },
};

/** 断水の時刻（これより前は水道が使える） */
export const WATER_CUT_H = 2.5;

/**
 * 要請：備蓄がなくなったら、区（災害対策本部）へ要請する。でも72時間のあいだ、支援物資は届かない
 *  delay：なくなってから要請するまでの時間（電話がつながりにくい）
 */
export const REQUEST = { delay: 0.5, at: "office" };
export const REQUEST_TEXT = {
  body: (label) => `${label}がなくなったので、事務室から区の災害対策本部に電話で要請した。品目・数・届け先を伝えたが、「いつ届けられるかは、わからない」と言われた。`,
  point: "支援物資は、まず避難所へ向かう。保育所に届くのは、いつになるかわからない。要請するときは、品目・サイズ・数量・人数を具体的に。",
};


/**
 * このシミュレーションの根拠（画面「数字の根拠」に出す）
 *  type：law（法令・公的な基準）・guide（公的機関の目安）・assume（教材の想定・仮の値）
 *  url は確認できた公開資料だけに付ける（2026年12月に確認）
 */
export const BASIS = [
  { type: "law", item: "保育士の配置基準", value: "0歳 3：1、1・2歳 6：1、3歳 15：1、4・5歳 25：1。年齢ごとに切り上げて足した人数を「必要な保育士」とする",
    src: "児童福祉施設の設備及び運営に関する基準（昭和23年厚生省令第63号）第33条第2項（3歳と4・5歳は2024年4月の改正後の値。当分の間は改正前の20：1・30：1でもよいとする経過措置がある。1歳児の5：1は2025年度からの加算で、基準ではないため使っていない）",
    url: "https://www.mhlw.go.jp/web/t_doc?dataId=82069000" },
  { type: "guide", item: "職員の水と食事", value: "大人1人1日 水3L・3食。3日分を備えるのが目安",
    src: "東京都帰宅困難者対策条例 第7条第2項（従業者の3日分の備蓄に努める）と、東京都の帰宅困難者対策ハンドブック（水1日3L・主食1日3食）",
    url: "https://www.bousai.metro.tokyo.lg.jp/content/kitakukonnansya-handbook/original.pdf" },
  { type: "guide", item: "簡易トイレ", value: "1人1日5回。子ども（3〜5歳）と職員の分を数える",
    src: "内閣府（防災担当）「避難所におけるトイレの確保・管理ガイドライン」（1日の使用回数を5回として計算）",
    url: "https://www.bousai.go.jp/taisaku/hinanjo/pdf/2412hinanjo_toilet_guideline.pdf" },
  { type: "guide", item: "備蓄の日数", value: "72時間（3日間）を園で過ごせるか",
    src: "農林水産省 家庭備蓄ポータル（最低3日分〜1週間分の備蓄が望ましい）",
    url: "https://www.maff.go.jp/j/zyukyu/foodstock/" },
  CUSTOM
    ? { type: "assume", item: "園の規模", value: `当日${KIDS_TOTAL}名（0〜5歳）、職員${STAFF.length}名（うち保育士${CFG.care}名）`, src: "はじめの画面で入力した数字（空欄の項目は教材の値）。見取り図は教材の「プレップ保育園」のまま（2階建て・1階に0〜2歳、2階に3〜5歳）" }
    : { type: "assume", item: "園の規模", value: "当日85名（0〜5歳）、職員23名（うち保育士16名）", src: "架空の「プレップ保育園」。2階建て・1階に0〜2歳、2階に3〜5歳" },
  { type: "assume", item: "地震と被害", value: "平日10:30に震度6強。停電は72時間続き、13:00に断水。2階は点検のあと2部屋だけ使う（3歳の部屋は窓ガラスが割れ、遊戯室は照明が落ちた）", src: "シナリオとして置いた想定" },
  { type: "assume", item: "子どもの水", value: "1人1日1.5L（大人の半分）。断水のあと、備蓄の飲料水は園にいる子ども1.5L・職員3Lの分だけ減る", src: "仮の値" },
  { type: "guide", item: "生活用水（別枠）", value: "手洗い・洗面・片づけの水は、1人1日約17Lとして、飲料水とは別に72時間分を数える（応急給水の目標の1人1日20Lから、飲み水の3Lを引いた量。子どもも大人と同じ量で数える）。備蓄の飲料水からは減らさない",
    src: "厚生労働省の指針の応急給水の目標設定例（発災から3日までは1人1日3L、10日目までは20L。日本水道協会の資料に引用。20Lは飲料・洗面などの量で、水洗トイレも使うなら30L）。政府広報オンライン（飲料水と調理用水で1人1日おおよそ3L、食器などを洗う水は別途必要）",
    url: "http://www.jwwa.or.jp/info/files/jishin_kunren_top/202101usual.pdf" },
  { type: "assume", item: "ミルク・おむつ", value: "0歳児のミルク 1日5回、0〜2歳児のおむつ 1日6枚", src: "仮の値（月齢で大きく変わる）" },
  { type: "assume", item: "園の備蓄", value: `水${CFG.water}L・非常食${CFG.food}食・ミルク${CFG.powder + CFG.liquid}回分・おむつ${CFG.diaper}枚・簡易トイレ${CFG.toilet}回分`,
    src: CUSTOM ? "はじめの画面で入力した数字（空欄の項目は教材の「よくある園」の水準）" : "「よくある園」の水準として置いた値" },
  { type: "assume", item: "お迎えと職員の出入り", value: `鉄道が止まり、1日目18:00に${sc(30)}名、夜も${sc(15)}名ほどが残る。職員は帰宅・徒歩出勤・夜の2交代の仮眠`,
    src: CUSTOM ? "シナリオとして置いた想定。子どもと職員の数を変えたときは、教材の園（85名・保育士16名）と同じ割合で動かす" : "シナリオとして置いた想定" },
  { type: "guide", item: "支援物資の届き方", value: "国の支援（プッシュ型支援）は、避難所に避難した人への支援が中心。保育所は優先して届く先ではない",
    src: "内閣府（防災担当）「国の物資支援について」（被災都道府県の要請を待たずに、避難所避難者への支援を中心に物資を送る）",
    url: "https://www.bousai.go.jp/taisaku/hisaisyagyousei/push.html" },
  { type: "assume", item: "支援物資", value: "72時間（3日間）は何も届かない。備蓄がなくなったら区へ要請するが、届かないまま72時間がたつ", src: "シナリオとして置いた想定（3日間は園の備蓄だけで過ごす前提）" },
];


/** 終わりの時刻（発災から72時間後） */
export const END_H = 72;

/**
 * 決まった出来事（時刻 h は発災からの時間）
 *  kind：info（ようす）・warn（注意）・bad（足りない）・good（よい知らせ）・supply（支援）
 *  at：見取り図で光らせる場所 / point：講師が話すポイント
 */
export const EVENTS = [
  { h: 0, kind: "warn", at: "r4", title: "地震発生", body: "{震度|しんど}6強の地震。{停電|ていでん}した。保育士が子どもを守り、揺れがおさまるのを待つ。", point: "発災直後に全体を指示するのはだれか。役割表はあるか。" },
  { h: 0.05, kind: "info", at: "yard", title: "園庭へ避難", body: (c) => `${c.upstairs(0) ? "2階の3〜5歳児も階段を下りて、" : ""}全員が園庭へ。保育士が人数を数える。`, point: "避難にかかる時間。トイレなどにいた子をどう確かめるか。" },
  { h: 1, kind: "warn", at: "office", title: "電話がつながらない", body: (c) => `携帯電話がつながりにくく、${c.tasks ? `保育士${c.tasks}名が電話と引き渡しの対応に回った` : `${c.leaders}が電話の対応に追われた`}。2階は{点検|てんけん}が終わるまで使わず、子どもは1階で過ごす。`, point: "保育に当たる保育士が減る。配置基準を下回る時間ができる。" },
  { h: 1.5, kind: "warn", at: "r3", title: "2階を点検：使えるのは2部屋", body: (c) => `${c.leaders}が2階を見て回った。4歳・5歳の部屋は使える。3歳の部屋は窓ガラスが割れ、遊戯室は照明が落ちていて使えない。${c.ages(1.5)[3] ? "3歳児はホールで過ごす。" : ""}`, point: "使える・使えないをだれが決めるか。割れたガラスの片づけと立入禁止の表示。部屋が分かれると、見守る保育士も分かれる。" },
  { h: WATER_CUT_H, kind: "warn", at: "kitchen", title: "断水", body: "水道が止まった。ここから飲み水もトイレも、{備蓄|びちく}だけが頼り。水は大人1人1日3L、子ども1.5Lで減っていく。", point: "手洗い・片づけの水（生活用水）は別枠。受水槽・プールの水・汲み置きで、どこまでまかなえるか。手洗いはアルコールやウェットティッシュで代えられるか。" },
  { h: 7.5, kind: "info", at: "entrance", title: (c) => (c.kids(7.5) ? `18:00 まだ${c.kids(7.5)}名が園に` : "18:00 子どもは全員帰った"), body: (c) => `鉄道が止まり、迎えに来られない保護者が多い。${c.leaving(7.5) ? `自宅が被害を受けた保育士${c.leaving(7.5)}名は帰宅した。` : ""}`, point: "お迎えが来ない子と、帰れない職員を、だれがいつまで見るか。" },
  { h: 9.5, kind: "info", at: "hall", title: (c) => `夜：${c.onsite(9.5)}名の職員で越す`, body: (c) => `${c.leaving(9.5) ? `近くに住む職員${c.leaving(9.5)}名は帰宅。` : ""}帰れない職員が交代で{仮眠|かみん}をとる。{余震|よしん}に備え、${c.upstairs(9.5) ? "2階の子どもも下りて、" : ""}${c.kids(9.5) ? "全員がホールに集まって眠る。" : ""}`, point: "夜の当番表、懐中電灯、毛布の数は足りるか。" },
  { h: 23, kind: "good", at: "entrance", title: (c) => `職員${c.arriving(23)}名が歩いて出勤`, body: (c) => `近くに住む保育士${c.arriving(23)}名が、歩いて園に来た。夜通しの職員が少し休める。`, skip: (c) => !c.arriving(23), point: "出勤できる職員を、だれがどうやって確かめるか。" },
  { h: 31, kind: "info", at: "office", title: "夜通しの職員が帰宅", body: (c) => `1日目から園にいた職員${c.leaving(31)}名が帰宅。園に残る職員は${c.onsite(31)}名になった。`, skip: (c) => !c.leaving(31), point: "交代が来ないとき、何時間まで働いてよいか決めているか。" },
  { h: 46.5, kind: "warn", at: "entrance", title: "3日目：保育の再開", body: (c) => `区から「開所できますか」と問い合わせ。${c.returners ? `医療・介護など、仕事を休めない保護者の子${c.returners}名を受け入れた。` : "受け入れる子はいなかった。"}${c.outText(46.5)}`, point: "出勤できる保育士の数で、何名まで受け入れられるか。" },
  { h: END_H, kind: "info", at: "hall", title: "72時間がたった", body: (c) => `4日目の10:30。${c.requested ? "要請はしたが、" : ""}72時間のあいだ、支援物資は1度も届かなかった。足りなくなったものと、どれだけあればよかったかを、ふりかえる。`, point: "自分の園なら、どこで、何が足りなくなるか。" },
];

/** 備蓄が尽きたときの出来事（時刻は計算で決まる） */
export const RUNOUT = {
  water: { at: "storage", title: "水がなくなった", body: "飲み水がなくなった。大人1人1日3L・子ども1.5Lで減り、3日分に足りなかった。", point: "子どもと職員の人数で、3日分あるか。手洗い・調乳の水は別に要る。" },
  food: { at: "storage", title: "非常食がなくなった", body: "非常食がなくなった。", point: "職員の分も数に入れているか。" },
  milk: { at: "r0", title: "ミルクがなくなった", body: "0歳児のミルクがなくなった。", point: "液体ミルクと粉ミルクの割合。粉ミルクは水がないと作れない。" },
  diaper: { at: "r1", title: "おむつがなくなった", body: "0〜2歳児は1日6枚ほど使う。お迎えが遅れた分、思ったより多く必要だった。", point: "サイズごとに何枚あるか。お迎えが遅れる日数で計算しているか。" },
  toilet: { at: "storage", title: "簡易トイレがなくなった", body: "断水でトイレが流せない。職員の分も使うため、子どもの数だけで考えると足りなくなる。", point: "職員の分も含めて、1人1日5回で計算しているか。" },
};
/** 水がなくなった時点で、粉ミルクも作れなくなる（0歳児がいるとき） */
export const POWDER_NOTE = "水がないので、粉ミルクも作れなくなった。";
/** 保育士が配置基準を下回ったときの出来事 */
export const SHORT = { at: "hall", title: "保育士が足りない", point: "電話・引き渡し・夜の仮眠で、保育に当たれる人が減る。だれが何を手放すか。" };
