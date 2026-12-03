/* =========================================================
 * おうちの危険をさがせ！（2D版）リビングのイラスト
 *  - 1600×1000 のインラインSVG。フィルター（ぼかし）は使わず、グラデーションで陰影を付ける（スマホでも軽い）
 *  - 危険ごとに <g class="hz" data-hz="id"> を持ち、その中の .v-danger（危ない状態）と
 *    .v-safe（対策後）を CSS で切り替える（.hz.is-fixed）
 *  - 揺れの演出用に、動く部品には .q-xxx のクラスを付ける（style.css のアニメーション）
 * ========================================================= */
(function () {
  "use strict";

  // 床板のすじ（消失点 800,250 に向かう遠近）
  function floorSeams() {
    var s = "";
    for (var x0 = -560; x0 <= 2160; x0 += 92) {
      var x1 = 800 + (x0 - 800) * 1.875;
      s += '<line x1="' + x0 + '" y1="652" x2="' + x1.toFixed(1) + '" y2="1000"/>';
    }
    return s;
  }
  // 床板の継ぎ目（短い横線を千鳥に）
  function floorJoints() {
    var s = "";
    var rows = [690, 745, 815, 905];
    rows.forEach(function (y, r) {
      var k = (y - 250) / 400;
      for (var i = 0; i < 9; i++) {
        var x0 = -560 + 92 * (i * 3 + (r % 3)) ;
        var xa = 800 + (x0 - 800) * k;
        var xb = 800 + (x0 + 92 - 800) * k;
        s += '<line x1="' + xa.toFixed(1) + '" y1="' + y + '" x2="' + xb.toFixed(1) + '" y2="' + y + '"/>';
      }
    });
    return s;
  }
  // 本棚の本（段ごとに色と高さを変える）
  function books(x, yBottom, width, seed, heavy) {
    var cols = ["#C2563F", "#3E6E8E", "#E2B24A", "#5E8F6A", "#8A5A86", "#D98A4A", "#2F4F5F", "#B8C4C9", "#9E3D3D", "#4F7D9C"];
    var s = "";
    var cx = x;
    var i = 0;
    while (cx < x + width - 14) {
      var w = 14 + ((seed * 7 + i * 13) % 12);
      var h = (heavy ? 80 : 62) + ((seed * 11 + i * 17) % 26);
      if (cx + w > x + width) break;
      var c = cols[(seed + i * 3) % cols.length];
      var lean = (i === 5 && !heavy) ? ' transform="rotate(-9 ' + (cx + w) + " " + yBottom + ')"' : "";
      s += '<g' + lean + '><rect x="' + cx + '" y="' + (yBottom - h) + '" width="' + w + '" height="' + h + '" rx="2" fill="' + c + '"/>' +
        '<rect x="' + cx + '" y="' + (yBottom - h) + '" width="' + Math.max(3, w * 0.28) + '" height="' + h + '" rx="2" fill="#fff" opacity="0.18"/>' +
        '<rect x="' + (cx + 2) + '" y="' + (yBottom - h + 10) + '" width="' + (w - 4) + '" height="5" fill="#fff" opacity="0.35"/>' +
        '<rect x="' + (cx + 2) + '" y="' + (yBottom - 16) + '" width="' + (w - 4) + '" height="3" fill="#000" opacity="0.15"/></g>';
      cx += w + 2;
      i++;
    }
    return s;
  }

  function build() {
    return '' +
'<svg class="scene-svg" viewBox="0 0 1600 1000" width="1600" height="1000" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
'<defs>' +
  '<linearGradient id="g-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4E9DB"/><stop offset="0.75" stop-color="#EFDFCB"/><stop offset="1" stop-color="#E6D2BA"/></linearGradient>' +
  '<linearGradient id="g-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B98353"/><stop offset="0.45" stop-color="#C9915E"/><stop offset="1" stop-color="#A36B3C"/></linearGradient>' +
  '<linearGradient id="g-ao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B2414" stop-opacity="0.35"/><stop offset="1" stop-color="#3B2414" stop-opacity="0"/></linearGradient>' +
  '<linearGradient id="g-aotop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5A4027" stop-opacity="0.22"/><stop offset="1" stop-color="#5A4027" stop-opacity="0"/></linearGradient>' +
  '<linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8FCBEA"/><stop offset="0.7" stop-color="#C9E8F6"/><stop offset="1" stop-color="#EAF6FB"/></linearGradient>' +
  '<linearGradient id="g-glare" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
  '<linearGradient id="g-film" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7FD3C0" stop-opacity="0.38"/><stop offset="0.5" stop-color="#BFEDE3" stop-opacity="0.18"/><stop offset="1" stop-color="#7FD3C0" stop-opacity="0.34"/></linearGradient>' +
  '<linearGradient id="g-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3D0" stop-opacity="0.55"/><stop offset="1" stop-color="#FFF3D0" stop-opacity="0"/></linearGradient>' +
  '<linearGradient id="g-wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9C6638"/><stop offset="0.5" stop-color="#B57B47"/><stop offset="1" stop-color="#93602F"/></linearGradient>' +
  '<linearGradient id="g-woodtop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D8A56F"/><stop offset="1" stop-color="#BC8550"/></linearGradient>' +
  '<linearGradient id="g-shelfback" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6E4728"/><stop offset="1" stop-color="#5A3820"/></linearGradient>' +
  '<linearGradient id="g-sofa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6FAAA0"/><stop offset="1" stop-color="#4C8A80"/></linearGradient>' +
  '<linearGradient id="g-sofaseat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7DB8AD"/><stop offset="1" stop-color="#5A988D"/></linearGradient>' +
  '<linearGradient id="g-curtain" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E8A87C"/><stop offset="0.25" stop-color="#F3C29C"/><stop offset="0.5" stop-color="#E29B6C"/><stop offset="0.75" stop-color="#F0BC93"/><stop offset="1" stop-color="#DC9062"/></linearGradient>' +
  '<linearGradient id="g-tv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3C4A5C"/><stop offset="0.55" stop-color="#1C2430"/><stop offset="1" stop-color="#121820"/></linearGradient>' +
  '<linearGradient id="g-door" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#C99A68"/><stop offset="0.5" stop-color="#D6AA79"/><stop offset="1" stop-color="#BE8D5B"/></linearGradient>' +
  '<linearGradient id="g-box" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9AE76"/><stop offset="1" stop-color="#C0925A"/></linearGradient>' +
  '<linearGradient id="g-rug" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D88B6E"/><stop offset="1" stop-color="#C3735A"/></linearGradient>' +
  '<linearGradient id="g-skin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE0C7"/><stop offset="1" stop-color="#F5C9A8"/></linearGradient>' +
  '<radialGradient id="g-shadow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#2A170A" stop-opacity="0.42"/><stop offset="0.6" stop-color="#2A170A" stop-opacity="0.16"/><stop offset="1" stop-color="#2A170A" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="g-lamp" cx="0.5" cy="0.2" r="0.6"><stop offset="0" stop-color="#FFE7A8" stop-opacity="0.55"/><stop offset="1" stop-color="#FFE7A8" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="g-vignette" cx="0.5" cy="0.45" r="0.75"><stop offset="0.55" stop-color="#2A1A0E" stop-opacity="0"/><stop offset="1" stop-color="#2A1A0E" stop-opacity="0.32"/></radialGradient>' +
  '<radialGradient id="g-dust" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#8E877C" stop-opacity="0.9"/><stop offset="1" stop-color="#8E877C" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="g-spark" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#FFF8C8"/><stop offset="0.4" stop-color="#FFC233" stop-opacity="0.9"/><stop offset="1" stop-color="#FF8A1F" stop-opacity="0"/></radialGradient>' +
  '<pattern id="p-wall" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M24 0v48" stroke="#E3CFB6" stroke-width="1.2" opacity="0.55"/><circle cx="24" cy="24" r="1.6" fill="#E0C9AD" opacity="0.7"/></pattern>' +
  '<pattern id="p-rug" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M0 18 L18 0 L36 18 L18 36Z" fill="none" stroke="#F1B79E" stroke-width="2" opacity="0.55"/></pattern>' +
  '<pattern id="p-lace" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="13" cy="13" r="6" fill="none" stroke="#fff" stroke-width="1.4" opacity="0.7"/><circle cx="0" cy="0" r="3" fill="#fff" opacity="0.5"/><circle cx="26" cy="26" r="3" fill="#fff" opacity="0.5"/></pattern>' +
  '<pattern id="p-fabric" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 4h8M4 0v8" stroke="#fff" stroke-width="0.8" opacity="0.08"/></pattern>' +
'</defs>' +

/* ===== 部屋（壁・天井・床） ===== */
'<g class="q-room">' +
  '<rect width="1600" height="652" fill="url(#g-wall)"/>' +
  '<rect width="1600" height="652" fill="url(#p-wall)"/>' +
  '<rect width="1600" height="30" fill="#E8D7C1"/><rect y="30" width="1600" height="6" fill="#FFF8EE"/><rect y="36" width="1600" height="40" fill="url(#g-aotop)"/>' +
  '<rect y="652" width="1600" height="348" fill="url(#g-floor)"/>' +
  '<g stroke="#8E5B30" stroke-width="2.2" opacity="0.45">' + floorSeams() + '</g>' +
  '<g stroke="#8E5B30" stroke-width="2" opacity="0.4">' + floorJoints() + '</g>' +
  '<rect y="652" width="1600" height="60" fill="url(#g-ao)"/>' +
  '<rect y="630" width="1600" height="22" fill="#FBF5EC"/><rect y="630" width="1600" height="3" fill="#fff"/><rect y="649" width="1600" height="3" fill="#C9B396"/>' +
  // 窓からの光（床に落ちる明るい帯）
  '<polygon points="70,652 470,652 900,1000 260,1000" fill="url(#g-beam)"/>' +
  // ペンダントライトの光だまり
  '<ellipse cx="820" cy="150" rx="420" ry="260" fill="url(#g-lamp)"/>' +
  // ラグ
  '<g><polygon points="540,712 1230,712 1350,968 420,968" fill="url(#g-rug)"/><polygon points="540,712 1230,712 1350,968 420,968" fill="url(#p-rug)"/>' +
  '<polygon points="566,726 1206,726 1312,950 458,950" fill="none" stroke="#F6D2BF" stroke-width="4" opacity="0.7"/>' +
  '<polygon points="420,968 1350,968 1352,976 418,976" fill="#9E5843" opacity="0.6"/></g>' +
'</g>' +

/* ===== 壁の飾り：時計・絵・ペンダントライト ===== */
'<g class="q-clock"><circle cx="1115" cy="150" r="42" fill="#FFFDF8" stroke="#8C6A4A" stroke-width="7"/><circle cx="1115" cy="150" r="42" fill="none" stroke="#000" stroke-opacity="0.08" stroke-width="2"/>' +
  '<g stroke="#5D4630" stroke-width="3" stroke-linecap="round"><line x1="1115" y1="150" x2="1115" y2="124"/><line x1="1115" y1="150" x2="1134" y2="158"/></g><circle cx="1115" cy="150" r="4" fill="#C2563F"/>' +
  '<g fill="#8C6A4A"><circle cx="1115" cy="116" r="2.5"/><circle cx="1149" cy="150" r="2.5"/><circle cx="1115" cy="184" r="2.5"/><circle cx="1081" cy="150" r="2.5"/></g></g>' +
'<g class="q-frame"><rect x="752" y="176" width="124" height="96" rx="4" fill="#7A5A3C"/><rect x="762" y="186" width="104" height="76" fill="#DDEFF2"/>' +
  '<path d="M762 262 L800 222 L826 244 L846 228 L866 248 L866 262Z" fill="#7FB59B"/><circle cx="844" cy="206" r="9" fill="#F7C873"/>' +
  '<rect x="752" y="272" width="124" height="6" fill="#000" opacity="0.12"/></g>' +
'<g class="q-lamp"><line x1="820" y1="30" x2="820" y2="96" stroke="#5B4A3A" stroke-width="3"/>' +
  '<path d="M778 128 Q820 82 862 128Z" fill="#F4F0E6"/><path d="M778 128 Q820 82 862 128Z" fill="none" stroke="#D9CFBD" stroke-width="2"/>' +
  '<ellipse cx="820" cy="128" rx="42" ry="7" fill="#FFE9A6"/><ellipse cx="820" cy="132" rx="14" ry="6" fill="#FFF6D6"/></g>' +

/* ===== 危険1：窓ぎわのソファ ===== */
'<g class="hz" data-hz="window">' +
  // 窓
  '<rect x="52" y="102" width="420" height="468" rx="6" fill="#FFFFFF"/><rect x="52" y="566" width="420" height="10" fill="#000" opacity="0.08"/>' +
  '<rect x="68" y="118" width="388" height="436" fill="url(#g-sky)"/>' +
  '<g opacity="0.95"><ellipse cx="150" cy="190" rx="52" ry="18" fill="#fff"/><ellipse cx="185" cy="180" rx="34" ry="16" fill="#fff"/><ellipse cx="360" cy="230" rx="44" ry="14" fill="#fff" opacity="0.85"/></g>' +
  '<path d="M68 470 L110 470 L110 430 L150 430 L150 452 L198 452 L198 404 L240 404 L240 446 L300 446 L300 420 L342 420 L342 458 L404 458 L404 436 L456 436 L456 554 L68 554Z" fill="#A9C6D4"/>' +
  '<g fill="#7FAF8E"><circle cx="120" cy="500" r="40"/><circle cx="168" cy="512" r="34"/><circle cx="380" cy="508" r="44"/><circle cx="430" cy="520" r="30"/></g>' +
  '<rect x="68" y="118" width="388" height="436" fill="url(#g-glare)" opacity="0.5"/>' +
  '<g fill="#fff" opacity="0.4"><polygon points="96,118 140,118 74,250 68,250 68,180"/><polygon points="300,118 322,118 262,240 248,240"/></g>' +
  '<rect x="255" y="118" width="14" height="436" fill="#F4F1EA"/><rect x="68" y="330" width="388" height="10" fill="#F4F1EA"/>' +
  '<rect x="40" y="566" width="444" height="14" rx="3" fill="#FBF7F0"/><rect x="40" y="578" width="444" height="5" fill="#000" opacity="0.08"/>' +
  '<g class="crack" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.95"><path d="M190 250 l-40 -50 M190 250 l60 -30 M190 250 l-30 70 l-40 30 M190 250 l50 60 M190 250 l-70 10"/><path d="M360 430 l-50 -40 M360 430 l40 -60 M360 430 l-20 70 M360 430 l60 30"/></g>' +
  // 対策後：飛散防止フィルム（青緑のつや）と、レースのカーテン
  '<g class="v-safe"><rect x="68" y="118" width="388" height="436" fill="url(#g-film)"/>' +
    '<g stroke="#fff" stroke-width="6" opacity="0.55" stroke-linecap="round"><line x1="110" y1="300" x2="180" y2="230"/><line x1="300" y1="520" x2="400" y2="420"/></g>' +
    '<rect x="68" y="118" width="187" height="436" fill="url(#p-lace)" opacity="0.8"/><rect x="68" y="118" width="187" height="436" fill="#fff" opacity="0.28"/>' +
    '<path d="M68 118 Q120 336 92 554" stroke="#fff" stroke-width="2" fill="none" opacity="0.6"/><path d="M150 118 Q186 336 160 554" stroke="#fff" stroke-width="2" fill="none" opacity="0.6"/></g>' +
  // カーテン
  '<rect x="30" y="80" width="464" height="10" rx="5" fill="#8C6A4A"/>' +
  '<g class="q-curtain"><path d="M30 88 L102 88 Q96 340 110 604 L24 604 Q38 340 30 88Z" fill="url(#g-curtain)"/><path d="M30 88 L102 88 Q96 340 110 604 L24 604 Q38 340 30 88Z" fill="url(#p-fabric)"/></g>' +
  '<g class="q-curtain2"><path d="M424 88 L496 88 Q490 340 502 604 L418 604 Q430 340 424 88Z" fill="url(#g-curtain)"/><path d="M424 88 L496 88 Q490 340 502 604 L418 604 Q430 340 424 88Z" fill="url(#p-fabric)"/></g>' +
  // ソファ（窓のすぐ前）
  '<ellipse cx="270" cy="676" rx="240" ry="20" fill="url(#g-shadow)"/>' +
  '<g class="q-sofa">' +
    '<rect x="92" y="452" width="356" height="132" rx="26" fill="url(#g-sofa)"/><rect x="92" y="452" width="356" height="132" rx="26" fill="url(#p-fabric)"/>' +
    '<rect x="104" y="460" width="332" height="16" rx="8" fill="#fff" opacity="0.14"/><line x1="270" y1="470" x2="270" y2="572" stroke="#3F786F" stroke-width="3" opacity="0.6"/>' +
    '<rect x="100" y="560" width="340" height="56" rx="14" fill="url(#g-sofaseat)"/><line x1="270" y1="562" x2="270" y2="614" stroke="#3F786F" stroke-width="3" opacity="0.55"/>' +
    '<rect x="100" y="560" width="340" height="10" rx="5" fill="#fff" opacity="0.18"/>' +
    '<rect x="70" y="506" width="56" height="140" rx="22" fill="url(#g-sofa)"/><rect x="414" y="506" width="56" height="140" rx="22" fill="url(#g-sofa)"/>' +
    '<rect x="76" y="510" width="44" height="12" rx="6" fill="#fff" opacity="0.2"/><rect x="420" y="510" width="44" height="12" rx="6" fill="#fff" opacity="0.2"/>' +
    '<rect x="100" y="612" width="340" height="40" rx="8" fill="#447E74"/>' +
    '<g fill="#5B3A22"><rect x="88" y="646" width="14" height="22" rx="3"/><rect x="438" y="646" width="14" height="22" rx="3"/></g>' +
    '<g><rect x="128" y="508" width="78" height="66" rx="18" fill="#F2C35B" transform="rotate(-10 167 541)"/><rect x="136" y="514" width="60" height="10" rx="5" fill="#fff" opacity="0.3" transform="rotate(-10 167 541)"/></g>' +
    '<g><rect x="330" y="510" width="76" height="64" rx="18" fill="#E58E78" transform="rotate(8 368 542)"/><rect x="338" y="516" width="58" height="10" rx="5" fill="#fff" opacity="0.3" transform="rotate(8 368 542)"/></g>' +
    // ぬいぐるみ（子どもがよく遊ぶ場所）
    '<g><circle cx="250" cy="548" r="20" fill="#C79A6B"/><circle cx="236" cy="530" r="8" fill="#C79A6B"/><circle cx="264" cy="530" r="8" fill="#C79A6B"/><circle cx="250" cy="552" r="8" fill="#EBD2B4"/><circle cx="244" cy="544" r="2.4" fill="#3A2A1C"/><circle cx="256" cy="544" r="2.4" fill="#3A2A1C"/></g>' +
  '</g>' +
'</g>' +

/* ===== 危険2：背の高い本棚 ===== */
'<g class="hz" data-hz="bookshelf"><g class="q-shelf">' +
  '<ellipse cx="602" cy="660" rx="120" ry="14" fill="url(#g-shadow)"/>' +
  '<rect x="508" y="96" width="190" height="560" rx="4" fill="url(#g-wood)"/>' +
  '<rect x="522" y="110" width="162" height="532" fill="url(#g-shelfback)"/>' +
  '<g fill="url(#g-woodtop)"><rect x="522" y="206" width="162" height="12"/><rect x="522" y="318" width="162" height="12"/><rect x="522" y="430" width="162" height="12"/><rect x="522" y="540" width="162" height="12"/></g>' +
  '<g fill="#000" opacity="0.18"><rect x="522" y="218" width="162" height="10"/><rect x="522" y="330" width="162" height="10"/><rect x="522" y="442" width="162" height="10"/><rect x="522" y="552" width="162" height="10"/><rect x="522" y="110" width="162" height="10"/></g>' +
  books(528, 206, 150, 1, false) + books(528, 318, 150, 4, true) + books(528, 430, 150, 7, false) +
  '<rect x="508" y="96" width="190" height="10" fill="#D8A56F"/><rect x="508" y="96" width="8" height="560" fill="#fff" opacity="0.12"/>' +
  // 危ない：上に重い箱とスーツケース・下の段におもちゃ
  '<g class="v-danger">' +
    '<g class="q-top"><rect x="520" y="40" width="110" height="58" rx="3" fill="url(#g-box)"/><rect x="520" y="40" width="110" height="10" fill="#E8C392"/><rect x="568" y="40" width="14" height="58" fill="#B98A52" opacity="0.6"/>' +
    '<rect x="630" y="52" width="60" height="46" rx="8" fill="#5E6F86"/><rect x="646" y="44" width="28" height="10" rx="4" fill="none" stroke="#3E4C5E" stroke-width="4"/><rect x="634" y="58" width="52" height="6" fill="#fff" opacity="0.2"/></g>' +
    '<g><circle cx="560" cy="516" r="20" fill="#E35B4F"/><path d="M542 510 Q560 500 578 510" stroke="#fff" stroke-width="4" fill="none"/><rect x="590" y="500" width="32" height="36" rx="3" fill="#F2C35B"/><rect x="626" y="512" width="30" height="24" rx="3" fill="#5FA4D9"/><rect x="660" y="496" width="18" height="40" rx="3" fill="#7CC28C"/></g>' +
    books(528, 640, 150, 2, true) +
  '</g>' +
  // 対策後：突っ張り棒（天井へ）・L字金具・重い本は下段へ
  '<g class="v-safe">' +
    '<g><rect x="530" y="34" width="16" height="64" rx="3" fill="#DADFE3"/><rect x="527" y="30" width="22" height="8" rx="2" fill="#9AA5AE"/><rect x="527" y="92" width="22" height="8" rx="2" fill="#9AA5AE"/><rect x="533" y="40" width="4" height="52" fill="#fff" opacity="0.7"/>' +
    '<rect x="660" y="34" width="16" height="64" rx="3" fill="#DADFE3"/><rect x="657" y="30" width="22" height="8" rx="2" fill="#9AA5AE"/><rect x="657" y="92" width="22" height="8" rx="2" fill="#9AA5AE"/><rect x="663" y="40" width="4" height="52" fill="#fff" opacity="0.7"/></g>' +
    '<path d="M698 120 h22 v-22" fill="none" stroke="#8B969F" stroke-width="7" stroke-linecap="round"/><path d="M508 120 h-22 v-22" fill="none" stroke="#8B969F" stroke-width="7" stroke-linecap="round"/>' +
    '<rect x="532" y="490" width="140" height="46" rx="6" fill="#E9DCC6"/><path d="M532 500 h140" stroke="#C9B08C" stroke-width="3"/><rect x="540" y="472" width="38" height="20" rx="3" fill="#E35B4F"/><rect x="582" y="478" width="32" height="14" rx="3" fill="#5FA4D9"/>' +
    books(528, 640, 150, 5, true) +
  '</g>' +
'</g></g>' +

/* ===== 危険3：ほこりとタコ足配線 ===== */
'<g class="hz" data-hz="powerstrip">' +
  '<rect x="748" y="548" width="44" height="62" rx="6" fill="#FFFDF8" stroke="#D8CDBD" stroke-width="2"/><g fill="#7D7466"><rect x="758" y="562" width="5" height="12" rx="1"/><rect x="777" y="562" width="5" height="12" rx="1"/><rect x="758" y="586" width="5" height="12" rx="1"/><rect x="777" y="586" width="5" height="12" rx="1"/></g>' +
  '<g class="v-danger">' +
    '<g fill="none" stroke="#2F3438" stroke-width="5" stroke-linecap="round"><path d="M770 576 C760 620 800 640 790 676"/><path d="M770 600 C790 630 740 650 760 676"/><path d="M846 676 C880 700 900 690 930 706 S 980 720 1010 704"/><path d="M820 676 C830 712 780 720 740 712 S 700 700 690 716"/></g>' +
    '<ellipse cx="800" cy="694" rx="96" ry="12" fill="url(#g-shadow)"/>' +
    '<g class="q-strip"><polygon points="724,672 878,672 888,692 714,692" fill="#F4F1EA"/><polygon points="714,692 888,692 888,700 714,700" fill="#CFC8BB"/>' +
    '<g fill="#3A3F44"><rect x="738" y="660" width="20" height="16" rx="3"/><rect x="772" y="658" width="20" height="18" rx="3"/><rect x="806" y="660" width="20" height="16" rx="3"/><rect x="840" y="658" width="20" height="18" rx="3"/></g>' +
    '<g fill="#5A6067"><rect x="742" y="652" width="12" height="10" rx="2"/><rect x="776" y="650" width="12" height="10" rx="2"/><rect x="810" y="652" width="12" height="10" rx="2"/><rect x="844" y="650" width="12" height="10" rx="2"/></g></g>' +
    // ほこり
    '<g><ellipse cx="730" cy="690" rx="26" ry="10" fill="url(#g-dust)"/><ellipse cx="868" cy="688" rx="24" ry="9" fill="url(#g-dust)"/><ellipse cx="800" cy="684" rx="30" ry="9" fill="url(#g-dust)" opacity="0.8"/><ellipse cx="772" cy="616" rx="16" ry="8" fill="url(#g-dust)" opacity="0.8"/>' +
    '<g stroke="#8E877C" stroke-width="1.6" opacity="0.8" stroke-linecap="round"><path d="M716 686 l-6 -4 M722 682 l-2 -7 M880 684 l6 -5 M874 680 l2 -7 M790 678 l-3 -6 M812 678 l3 -6"/></g></g>' +
    // 火花（ときどき光る）
    '<g class="spark-blink"><circle cx="792" cy="652" r="16" fill="url(#g-spark)"/><path d="M792 640 l3 9 9 3 -9 3 -3 9 -3 -9 -9 -3 9 -3z" fill="#FFF3A6"/></g>' +
  '</g>' +
  '<g class="v-safe">' +
    '<ellipse cx="790" cy="690" rx="60" ry="9" fill="url(#g-shadow)"/>' +
    '<path d="M770 598 C770 640 776 660 776 676" fill="none" stroke="#E9EEF0" stroke-width="10" stroke-linecap="round"/><path d="M770 600 C770 640 776 660 776 676" fill="none" stroke="#B8C3C9" stroke-width="10" stroke-dasharray="3 5" stroke-linecap="round"/>' +
    '<polygon points="746,674 836,674 842,688 740,688" fill="#FFFFFF"/><polygon points="740,688 842,688 842,694 740,694" fill="#D2D8DC"/>' +
    '<rect x="760" y="662" width="20" height="16" rx="3" fill="#E9EEF0"/><rect x="796" y="664" width="16" height="12" rx="3" fill="#CFE9DC"/><rect x="818" y="664" width="16" height="12" rx="3" fill="#CFE9DC"/>' +
    '<circle cx="752" cy="681" r="3.5" fill="#3FB37F"/>' +
    '<g fill="#E9EEF0" stroke="#C3CCD1" stroke-width="1.5"><rect x="756" y="560" width="10" height="16" rx="3"/><rect x="775" y="584" width="10" height="16" rx="3"/><rect x="756" y="584" width="10" height="16" rx="3"/></g>' +
  '</g>' +
'</g>' +

/* ===== 危険4：テレビとテレビ台の上の花びん ===== */
'<g class="hz" data-hz="tv">' +
  '<ellipse cx="1116" cy="668" rx="250" ry="16" fill="url(#g-shadow)"/>' +
  '<g class="q-tvstand"><rect x="900" y="520" width="432" height="128" rx="6" fill="url(#g-wood)"/><rect x="900" y="516" width="432" height="14" rx="4" fill="url(#g-woodtop)"/>' +
    '<rect x="918" y="544" width="190" height="88" rx="4" fill="#A97142"/><rect x="1124" y="544" width="190" height="88" rx="4" fill="#A97142"/>' +
    '<rect x="918" y="544" width="190" height="6" fill="#fff" opacity="0.12"/><rect x="1124" y="544" width="190" height="6" fill="#fff" opacity="0.12"/>' +
    '<rect x="996" y="584" width="34" height="7" rx="3" fill="#6E4728"/><rect x="1202" y="584" width="34" height="7" rx="3" fill="#6E4728"/></g>' +
  '<g class="v-danger"><g fill="#3A3F44"><circle cx="922" cy="656" r="9"/><circle cx="1310" cy="656" r="9"/><circle cx="1116" cy="656" r="9"/></g><g fill="#888F96"><circle cx="922" cy="656" r="3"/><circle cx="1310" cy="656" r="3"/><circle cx="1116" cy="656" r="3"/></g></g>' +
  '<g class="v-safe"><g fill="#5B3A22"><rect x="912" y="646" width="22" height="16" rx="3"/><rect x="1298" y="646" width="22" height="16" rx="3"/><rect x="1105" y="646" width="22" height="16" rx="3"/></g></g>' +
  '<g class="q-tv">' +
    '<rect x="1078" y="500" width="76" height="18" rx="4" fill="#2A3038"/><rect x="1104" y="466" width="24" height="40" fill="#20262E"/>' +
    '<rect x="944" y="236" width="344" height="236" rx="10" fill="#12171D"/>' +
    '<rect x="954" y="246" width="324" height="208" rx="4" fill="url(#g-tv)"/>' +
    '<polygon points="954,246 1110,246 990,454 954,454" fill="#fff" opacity="0.07"/><polygon points="1140,246 1180,246 1060,454 1020,454" fill="#fff" opacity="0.05"/>' +
    '<rect x="1108" y="460" width="16" height="4" rx="2" fill="#4BD08A" opacity="0.8"/>' +
  '</g>' +
  '<g class="v-danger">' +
    // 花びん（ガラス）と置物
    '<g class="q-vase"><path d="M1258 516 C1244 500 1250 470 1262 456 L1262 440 L1286 440 L1286 456 C1298 470 1304 500 1290 516Z" fill="#9FD3E6" opacity="0.85"/><path d="M1264 456 C1256 474 1256 496 1264 512" stroke="#fff" stroke-width="4" fill="none" opacity="0.7"/>' +
    '<g stroke="#4E8A5B" stroke-width="3"><line x1="1274" y1="442" x2="1260" y2="400"/><line x1="1274" y1="442" x2="1286" y2="392"/><line x1="1274" y1="442" x2="1302" y2="412"/></g>' +
    '<circle cx="1258" cy="396" r="12" fill="#F28B8B"/><circle cx="1288" cy="386" r="13" fill="#F6C35B"/><circle cx="1304" cy="408" r="11" fill="#E77AA6"/><circle cx="1258" cy="396" r="4" fill="#fff" opacity="0.6"/><circle cx="1288" cy="386" r="4" fill="#fff" opacity="0.6"/></g>' +
    '<g class="q-figure"><rect x="922" y="476" width="34" height="40" rx="6" fill="#E9E2D3"/><circle cx="939" cy="470" r="14" fill="#E9E2D3"/><circle cx="934" cy="468" r="2" fill="#5D4630"/><circle cx="944" cy="468" r="2" fill="#5D4630"/></g>' +
  '</g>' +
  '<g class="v-safe">' +
    // 耐震ベルト・転倒防止ワイヤー・すべり止めマット
    '<g fill="#3E4A57"><rect x="1000" y="470" width="12" height="52" rx="3"/><rect x="1220" y="470" width="12" height="52" rx="3"/></g><g fill="#7C8B99"><rect x="997" y="508" width="18" height="10" rx="2"/><rect x="1217" y="508" width="18" height="10" rx="2"/></g>' +
    '<path d="M1116 236 L1116 206 L1180 206" fill="none" stroke="#8B969F" stroke-width="4"/><rect x="1176" y="198" width="16" height="16" rx="3" fill="#9AA5AE"/>' +
    '<rect x="1074" y="514" width="84" height="5" rx="2" fill="#9BD3C1"/>' +
    '<g><rect x="1252" y="484" width="44" height="32" rx="10" fill="#7CC28C"/><circle cx="1264" cy="498" r="2.6" fill="#24402C"/><circle cx="1284" cy="498" r="2.6" fill="#24402C"/><path d="M1268 506 q6 5 12 0" stroke="#24402C" stroke-width="2" fill="none"/></g>' +
  '</g>' +
'</g>' +

/* ===== 危険5：出入口の床の荷物 ===== */
'<g class="hz" data-hz="doorway">' +
  '<rect x="1378" y="132" width="204" height="522" rx="4" fill="#F7F1E7"/><rect x="1378" y="132" width="204" height="10" fill="#fff"/>' +
  '<rect x="1394" y="148" width="172" height="500" fill="url(#g-door)"/>' +
  '<rect x="1412" y="170" width="136" height="190" rx="4" fill="none" stroke="#A97A4A" stroke-width="4" opacity="0.7"/><rect x="1412" y="390" width="136" height="230" rx="4" fill="none" stroke="#A97A4A" stroke-width="4" opacity="0.7"/>' +
  '<rect x="1394" y="148" width="8" height="500" fill="#fff" opacity="0.15"/>' +
  '<g><rect x="1408" y="398" width="10" height="34" rx="4" fill="#C9CED2"/><rect x="1408" y="402" width="32" height="10" rx="5" fill="#DADFE3"/><rect x="1410" y="404" width="26" height="3" rx="1.5" fill="#fff"/></g>' +
  // 非常口の目印（緑のサイン）
  '<g><rect x="1436" y="94" width="88" height="30" rx="5" fill="#1F8A5B"/><rect x="1440" y="98" width="80" height="22" rx="3" fill="none" stroke="#fff" stroke-width="1.5" opacity="0.6"/>' +
  '<circle cx="1462" cy="103" r="4" fill="#fff"/><path d="M1460 108 l-6 6 M1460 108 l4 10 M1460 108 l8 3 M1464 118 l6 -2" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M1478 109 h30 M1500 103 l8 6 -8 6" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>' +
  '<g class="v-danger">' +
    '<ellipse cx="1470" cy="772" rx="140" ry="18" fill="url(#g-shadow)"/>' +
    '<g class="q-box1"><rect x="1352" y="660" width="140" height="108" rx="4" fill="url(#g-box)"/><rect x="1352" y="660" width="140" height="14" fill="#E8C392"/><rect x="1414" y="660" width="16" height="108" fill="#B98A52" opacity="0.55"/>' +
    '<rect x="1366" y="700" width="40" height="26" rx="2" fill="#fff" opacity="0.85"/><g stroke="#B98A52" stroke-width="2"><line x1="1370" y1="708" x2="1400" y2="708"/><line x1="1370" y1="716" x2="1392" y2="716"/></g></g>' +
    '<g class="q-box2"><rect x="1376" y="604" width="96" height="58" rx="4" fill="url(#g-box)"/><rect x="1376" y="604" width="96" height="10" fill="#E8C392"/><rect x="1418" y="604" width="12" height="58" fill="#B98A52" opacity="0.55"/></g>' +
    '<g class="q-bag"><path d="M1500 664 L1588 664 L1596 778 L1492 778Z" fill="#F2EEE6"/><path d="M1500 664 L1588 664 L1596 778 L1492 778Z" fill="none" stroke="#D8CFBF" stroke-width="2"/><path d="M1520 664 C1520 630 1568 630 1568 664" fill="none" stroke="#CFC5B3" stroke-width="5"/>' +
    '<rect x="1508" y="642" width="22" height="30" rx="3" fill="#7CC28C"/><circle cx="1556" cy="656" r="14" fill="#F28B5B"/><rect x="1534" y="636" width="12" height="34" rx="3" fill="#F6E3A3"/></g>' +
  '</g>' +
  '<g class="v-safe">' +
    // 片付いた出口：スリッパと懐中電灯
    '<g><ellipse cx="1478" cy="700" rx="70" ry="9" fill="url(#g-shadow)"/><ellipse cx="1452" cy="690" rx="26" ry="11" fill="#5FA4D9"/><ellipse cx="1500" cy="692" rx="26" ry="11" fill="#5FA4D9"/><path d="M1436 688 q16 -12 32 0" fill="#3F7FB5"/><path d="M1484 690 q16 -12 32 0" fill="#3F7FB5"/></g>' +
    '<g><rect x="1586" y="420" width="10" height="16" rx="3" fill="#8B969F"/><rect x="1580" y="436" width="18" height="44" rx="5" fill="#F2B441"/><rect x="1578" y="430" width="22" height="12" rx="3" fill="#3E4A57"/><circle cx="1589" cy="436" r="5" fill="#FFF3B0"/></g>' +
    '<g opacity="0.85"><path d="M1440 860 L1480 820 L1520 860" fill="none" stroke="#1F8A5B" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="M1440 900 L1480 860 L1520 900" fill="none" stroke="#1F8A5B" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0.6"/></g>' +
  '</g>' +
'</g>' +

/* ===== 危険6：テーブルのはしの熱い飲み物と小物（子ども目線） ===== */
'<g class="hz" data-hz="table">' +
  '<ellipse cx="975" cy="902" rx="230" ry="20" fill="url(#g-shadow)"/>' +
  '<g fill="#8A5A30"><rect x="790" y="826" width="18" height="70" rx="4"/><rect x="1140" y="826" width="18" height="70" rx="4"/><rect x="830" y="826" width="14" height="44" rx="4" opacity="0.7"/><rect x="1106" y="826" width="14" height="44" rx="4" opacity="0.7"/></g>' +
  '<polygon points="806,770 1144,770 1174,818 776,818" fill="url(#g-woodtop)"/><polygon points="776,818 1174,818 1174,834 776,834" fill="#9C6638"/>' +
  '<polygon points="806,770 1144,770 1148,776 802,776" fill="#fff" opacity="0.35"/>' +
  // おさら（クッキー）
  '<ellipse cx="930" cy="792" rx="46" ry="12" fill="#FFFFFF"/><ellipse cx="930" cy="790" rx="34" ry="8" fill="#F1EDE6"/><g fill="#D79A55"><circle cx="918" cy="786" r="8"/><circle cx="940" cy="788" r="8"/></g>' +
  '<g class="v-danger">' +
    // はしのマグカップ（湯気）
    '<g class="q-cup"><ellipse cx="1146" cy="806" rx="24" ry="6" fill="#000" opacity="0.18"/><path d="M1124 766 L1166 766 L1162 804 Q1145 812 1128 804Z" fill="#E35B4F"/><ellipse cx="1145" cy="766" rx="21" ry="6" fill="#6B3A22"/><path d="M1166 774 q16 2 12 16 q-4 10 -14 8" fill="none" stroke="#E35B4F" stroke-width="5"/>' +
    '<rect x="1130" y="772" width="6" height="26" rx="3" fill="#fff" opacity="0.35"/></g>' +
    '<g class="steam" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" opacity="0.8"><path d="M1136 752 q-8 -14 0 -26 q8 -12 0 -26"/><path d="M1154 750 q8 -14 0 -26 q-8 -12 0 -26"/></g>' +
    // ボタン電池とあめ（誤飲）
    '<g><ellipse cx="822" cy="808" rx="9" ry="4" fill="#C9CED2"/><ellipse cx="822" cy="806" rx="9" ry="4" fill="#E9EEF0"/><ellipse cx="842" cy="812" rx="8" ry="3.5" fill="#C9CED2"/><ellipse cx="842" cy="810" rx="8" ry="3.5" fill="#E9EEF0"/>' +
    '<g transform="rotate(-12 870 806)"><rect x="860" y="800" width="20" height="10" rx="5" fill="#F28BB0"/><path d="M860 805 l-8 -5 v10z M880 805 l8 -5 v10z" fill="#F7B5CC"/></g></g>' +
  '</g>' +
  '<g class="v-safe">' +
    // マグは中央の奥へ・小物はふた付きケースへ
    '<g><ellipse cx="1040" cy="782" rx="20" ry="5" fill="#000" opacity="0.15"/><path d="M1022 748 L1058 748 L1055 780 Q1040 787 1025 780Z" fill="#E35B4F"/><ellipse cx="1040" cy="748" rx="18" ry="5" fill="#6B3A22"/><path d="M1058 755 q13 2 10 13 q-3 8 -12 7" fill="none" stroke="#E35B4F" stroke-width="4"/></g>' +
    '<g><rect x="1076" y="760" width="36" height="22" rx="5" fill="#CFE9DC"/><rect x="1074" y="756" width="40" height="8" rx="3" fill="#7CC28C"/></g>' +
  '</g>' +
  // 子ども（身長100cm）
  '<g class="kid">' +
    '<ellipse cx="1250" cy="958" rx="58" ry="10" fill="url(#g-shadow)"/>' +
    '<g fill="#3E4A57"><rect x="1222" y="904" width="20" height="50" rx="8"/><rect x="1254" y="904" width="20" height="50" rx="8"/></g>' +
    '<g fill="#F2F2F2"><rect x="1216" y="944" width="30" height="14" rx="6"/><rect x="1250" y="944" width="30" height="14" rx="6"/></g>' +
    '<path d="M1212 836 Q1248 820 1284 836 L1290 912 L1206 912Z" fill="#5FA4D9"/><path d="M1212 836 Q1248 820 1284 836 L1286 852 L1210 852Z" fill="#fff" opacity="0.18"/>' +
    '<rect x="1230" y="858" width="36" height="20" rx="6" fill="#F2C35B" opacity="0.9"/>' +
    '<g class="v-danger"><path d="M1216 846 C1196 830 1186 812 1172 800" stroke="#5FA4D9" stroke-width="20" stroke-linecap="round" fill="none"/><circle cx="1170" cy="796" r="11" fill="url(#g-skin)"/></g>' +
    '<g class="v-safe"><path d="M1216 846 C1200 862 1196 878 1198 892" stroke="#5FA4D9" stroke-width="20" stroke-linecap="round" fill="none"/><circle cx="1198" cy="898" r="11" fill="url(#g-skin)"/><g><rect x="1180" y="872" width="34" height="30" rx="6" fill="#E35B4F"/><rect x="1186" y="878" width="10" height="8" rx="2" fill="#fff" opacity="0.6"/></g></g>' +
    '<path d="M1282 846 C1296 866 1298 884 1294 900" stroke="#5FA4D9" stroke-width="20" stroke-linecap="round" fill="none"/><circle cx="1293" cy="904" r="11" fill="url(#g-skin)"/>' +
    '<circle cx="1248" cy="790" r="44" fill="url(#g-skin)"/>' +
    '<path d="M1204 786 C1204 744 1290 740 1292 786 C1280 770 1262 762 1240 768 C1226 772 1212 778 1204 786Z" fill="#4A3324"/>' +
    '<circle cx="1206" cy="796" r="9" fill="url(#g-skin)"/>' +
    '<g class="v-danger"><circle cx="1228" cy="796" r="4.5" fill="#3A2A1C"/><circle cx="1256" cy="796" r="4.5" fill="#3A2A1C"/><circle cx="1230" cy="794" r="1.5" fill="#fff"/><circle cx="1258" cy="794" r="1.5" fill="#fff"/><ellipse cx="1242" cy="814" rx="6" ry="5" fill="#B5523F"/></g>' +
    '<g class="v-safe"><path d="M1222 797 q6 -6 12 0 M1250 797 q6 -6 12 0" stroke="#3A2A1C" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M1234 810 q8 8 16 0" stroke="#B5523F" stroke-width="3.5" fill="none" stroke-linecap="round"/></g>' +
    '<g fill="#F4A3A0" opacity="0.6"><ellipse cx="1218" cy="810" rx="8" ry="5"/><ellipse cx="1270" cy="810" rx="8" ry="5"/></g>' +
  '</g>' +
'</g>' +

/* ===== 全体の陰影（周辺を少し暗く） ===== */
'<rect width="1600" height="1000" fill="url(#g-vignette)" pointer-events="none"/>' +
'</svg>';
  }

  window.KIKEN_SCENE = { living: build };
})();
