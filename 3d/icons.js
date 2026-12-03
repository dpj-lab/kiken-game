/* =========================================================
 * 3D防災RPG：SVGアイコン（24×24・線画で統一）
 *  - HTML では <svg><use href="#i-名前"></svg> で使う（スプライトを起動時に挿入）
 *  - 3Dのマーカー（Canvas）には Path2D で同じ形を描く
 * ========================================================= */
export const ICONS = {
  back: "M15 18l-6-6 6-6",
  sound: "M11 5L6 9H3v6h3l5 4V5z M15.5 8.5a5 5 0 010 7 M18.5 5.5a9 9 0 010 13",
  mute: "M11 5L6 9H3v6h3l5 4V5z M16 9l5 6 M21 9l-5 6",
  timer: "M12 21a8 8 0 100-16 8 8 0 000 16z M12 9v4l2.5 2 M9 2h6",
  slippers: "M7 3C4.5 3 3.5 5.5 3.5 9S4.5 21 7 21s3.5-8.5 3.5-12S9.5 3 7 3z M4 9h6 M17 3c-2.5 0-3.5 2.5-3.5 6s1 12 3.5 12 3.5-8.5 3.5-12S19.5 3 17 3z M14 9h6",
  flashlight: "M7 3h10l-2 5H9L7 3z M9 8h6v12a1 1 0 01-1 1h-4a1 1 0 01-1-1V8z M12 12v2.5",
  cushion: "M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z M9 12l2 2 4-4",
  game: "M7 8h10a5 5 0 015 5v.5a3.5 3.5 0 01-6.3 2.1L14.5 14h-5l-1.2 1.6A3.5 3.5 0 012 13.5V13a5 5 0 015-5z M7.5 10.5v4 M5.5 12.5h4 M16 11.5h.01 M18 13.5h.01",
  injury: "M4.6 13.4l8.8-8.8a3.5 3.5 0 015 5l-8.8 8.8a3.5 3.5 0 01-5-5z M9 9l6 6 M11 13h.01 M13 11h.01",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6z M9 3v15 M15 6v15",
  exit: "M14 3h5a2 2 0 012 2v14a2 2 0 01-2 2h-5 M10 17l5-5-5-5 M15 12H3",
  door: "M6 21V4a1 1 0 011-1h10a1 1 0 011 1v17 M3 21h18 M14.5 12h.01",
  up: "M12 19V5 M5 12l7-7 7 7",
  down: "M12 5v14 M19 12l-7 7-7-7",
  left: "M19 12H5 M12 19l-7-7 7-7",
  right: "M5 12h14 M12 5l7 7-7 7",
  wrench: "M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.8-3.8a6 6 0 01-7.9 7.9l-6.9 6.9a2.1 2.1 0 01-3-3l6.9-6.9a6 6 0 017.9-7.9l-3.8 3.8z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  box: "M3 7.5l9-4.5 9 4.5v9L12 21l-9-4.5v-9z M3 7.5l9 4.5 9-4.5 M12 12v9",
  umbrella: "M3 12a9 9 0 0118 0H3z M12 12v6.5a2 2 0 01-4 0 M12 3V2",
  books: "M4 4h4v16H4z M10 4h4v16h-4z M15.4 5.3l3.8-1 4 15.4-3.8 1z",
  window: "M4 3h16v18H4z M12 3v18 M4 12h16",
  bulb: "M9 18h6 M10 21h4 M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0012 3z",
  lower: "M12 3v12 M6 10l6 6 6-6 M4 21h16",
  hand: "M9 11V5a1.5 1.5 0 013 0v5 M12 10V4a1.5 1.5 0 013 0v6 M15 10V6.5a1.5 1.5 0 013 0V14c0 4-2.5 7-6.5 7-3 0-4.8-1.6-6-4l-1.8-3.6a1.5 1.5 0 012.6-1.5L9 14",
  move: "M5 9l-3 3 3 3 M9 5l3-3 3 3 M15 19l-3 3-3-3 M19 9l3 3-3 3 M2 12h20 M12 2v20",
  info: "M12 21a9 9 0 100-18 9 9 0 000 18z M12 11v5 M12 7.5h.01",
  warn: "M12 3l10 18H2L12 3z M12 10v4.5 M12 17.5h.01",
  home: "M3 11l9-8 9 8 M5 9.5V21h14V9.5 M10 21v-6h4v6",
  award: "M12 15a6 6 0 100-12 6 6 0 000 12z M8.2 13.9L7 22l5-3 5 3-1.2-8.1",
  retry: "M3 12a9 9 0 103-6.7L3 8 M3 3v5h5",
  play: "M7 4.5l12 7.5-12 7.5v-15z",
  yen: "M6 3l6 8 6-8 M12 11v10 M7.5 13h9 M7.5 17h9",
  smoke: "M7 18h10a4 4 0 000-8 6 6 0 00-11.6 1.6A3.3 3.3 0 007 18z",
  quake: "M2 12h3l2-5 3 10 3-14 3 12 2-3h4",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 15a3 3 0 100-6 3 3 0 000 6z",
  child: "M12 7a2.5 2.5 0 100-5 2.5 2.5 0 000 5z M8 22v-6H6.5L8 10h8l1.5 6H16v6 M12 16v6",
  adult: "M12 6a2.5 2.5 0 100-5 2.5 2.5 0 000 5z M9 22v-8H7V9a2 2 0 012-2h6a2 2 0 012 2v5h-2v8 M12 14v8",
  bag: "M6 8h12l1 13H5L6 8z M9 8V6a3 3 0 016 0v2",
  shelf: "M5 3h14v18H5z M5 9h14 M5 15h14",
  route: "M6 19a2 2 0 100-4 2 2 0 000 4z M18 9a2 2 0 100-4 2 2 0 000 4z M6 15V9a4 4 0 014-4h2 M18 9v6a4 4 0 01-4 4h-2",
  heart: "M12 20s-7.5-4.6-9.3-9.2C1.5 7.5 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.5 3 4.3 6.3C19.5 15.4 12 20 12 20z",
  turn: "M3 12a9 9 0 0115.5-6.2L21 8 M21 3v5h-5 M21 12a9 9 0 01-15.5 6.2L3 16 M3 21v-5h5",
  tap: "M9 9V5.5a1.5 1.5 0 013 0V11 M12 10.5V9a1.5 1.5 0 013 0v2 M15 11a1.5 1.5 0 013 0v3.5c0 3.6-2.4 6.5-6 6.5-2.6 0-4.3-1.3-5.4-3.4L5 15a1.5 1.5 0 012.6-1.5L9 15.5V9 M5 4.5a5.5 5.5 0 0110 0",
  sparkle: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5L18 18 M6 18l2.5-2.5 M15.5 8.5L18 6",
  // ---- 通学路編（tsugakuro）で追加 ----
  lock: "M6 11h12v10H6z M8.5 11V7.5a3.5 3.5 0 017 0V11 M12 15v2.5",
  unlock: "M6 11h12v10H6z M8.5 11V7.5a3.5 3.5 0 016.8-1.2 M12 15v2.5",
  key: "M8 15a4 4 0 100-8 4 4 0 000 8z M11 11h10 M17 11v3 M20 11v2",
  whistle: "M14.5 20a5.5 5.5 0 100-11 5.5 5.5 0 000 11z M9.5 9H3v4.5l4.5 1.2 M9.5 9h5 M14.5 14.5h.01 M18 4l-2.5 3",
  helmet: "M3 16a9 9 0 0118 0v1.5H3V16z M12 7v4 M7.8 8.6l1.6 2.8 M16.2 8.6l-1.6 2.8 M6 17.5v1a2 2 0 002 2h1.5",
  towel: "M5 4h14v13H5z M5 8.5h14 M8 17v3 M12 17v3 M16 17v3",
  keychain: "M7.5 3a3 3 0 100 6 3 3 0 000-6z M9.6 8.1l2.8 2.8 M16 10.5l1.4 2.9 3.1.5-2.3 2.2.6 3.2-2.8-1.5-2.8 1.5.6-3.2-2.3-2.2 3.1-.5z",
  wall: "M3 5h18v15H3z M3 10h18 M3 15h18 M9 5v5 M15 5v5 M6 10v5 M12 10v5 M18 10v5 M9 15v5 M15 15v5",
  branch: "M12 21v-8 M12 13L6.5 7.5 M12 13l6-6 M6.5 7.5L3 6 M6.5 7.5L6 3 M18 7l.5-4 M18 7l3.5.5",
  vending: "M5 2h14v20H5z M8 5h8v6H8z M8 14h5 M16 14v3 M8 18h8",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
  aboard: "M9 3h6l5 18 M9 3L4 21 M7.2 9h9.6 M5.8 14h12.4",
  corner: "M5 21V11a7 7 0 017-7h8 M10 21v-8a3 3 0 013-3h7",
  bike: "M5.5 18a3.5 3.5 0 100-7 3.5 3.5 0 000 7z M18.5 18a3.5 3.5 0 100-7 3.5 3.5 0 000 7z M5.5 14.5l4-7h6l3 7 M9.5 7.5l2.5 7 M15.5 7.5L14 4.5h-2",
  park: "M12 22v-6 M12 16a5.5 5.5 0 005.5-5.5A5.5 5.5 0 0012 3a5.5 5.5 0 00-5.5 7.5A5.5 5.5 0 0012 16z M7 22h10",
  trip: "M3 21h18 M6 21l2.5-5H12l2-3 M14 13l3.5 1.5 M10.5 16L9 11l4-2.5 M13 6a2 2 0 100-4 2 2 0 000 4z",
  step: "M3 18h7l4-5h7 M3 21h18 M10 18v3 M14 13v8",
  cone: "M9.5 4h5L19 19H5L9.5 4z M7.6 10h8.8 M6.4 14.5h11.2 M3 21h18",
  fence: "M5 21V6l1.5-2L8 6v15 M11 21V6l1.5-2L14 6v15 M17 21V6l1.5-2L20 6v15 M3 10h19 M3 16h19",
  scissors: "M6 9a3 3 0 100-6 3 3 0 000 6z M6 21a3 3 0 100-6 3 3 0 000 6z M8.1 7.9L20 18 M8.1 16.1L20 6",
  phone: "M7 2h10v20H7z M11 18h2",
  eyelevel: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 15a3 3 0 100-6 3 3 0 000 6z M12 2v2",
  // ---- 保育室編（hoikushitsu）で追加 ----
  hood: "M4 21v-9a8 8 0 0116 0v9 M8 21v-7a4 4 0 018 0v7 M3 21h18 M12 4V2.5",
  shoe: "M3 17V8h5l2 3.5h6a5 5 0 015 5V17H3z M3 20h18 M10 11.5v2.5 M13 11.5v2.5",
  fire: "M12 22a7 7 0 007-7c0-4-3-6.5-4-10.5-2 2-3 4-3 6-1-1-2-2.2-2-4-2 2-5 5-5 8.5a7 7 0 007 7z M12 22a3 3 0 003-3c0-2-1.5-3-3-5-1.5 2-3 3-3 5a3 3 0 003 3z",
  bottle: "M10 2h4 M10.5 2v3L8 8.5V20a2 2 0 002 2h4a2 2 0 002-2V8.5L13.5 5V2 M8 12h8 M12 14v4 M10 16h4",
  blocks: "M3 13h8v8H3z M13 13h8v8h-8z M8 3h8v8H8z",
  cord: "M3 3h18 M5 3v8h14V3 M5 6h14 M5 9h14 M15 11v7 M15 18a1.5 1.5 0 100 3 1.5 1.5 0 000-3z",
  futon: "M2 18h20 M2 18v-4a2 2 0 012-2h16a2 2 0 012 2v4 M5 12V9a2 2 0 012-2h3a2 2 0 012 2v3 M2 18v2 M22 18v2",
  wagon: "M4 5h16v10H4z M4 10h16 M6.5 18a1.5 1.5 0 100 3 1.5 1.5 0 000-3z M17.5 18a1.5 1.5 0 100 3 1.5 1.5 0 000-3z M6.5 15v3 M17.5 15v3",
  extinguisher: "M9 8h6v13a1 1 0 01-1 1h-4a1 1 0 01-1-1V8z M10 8V5h4v3 M14 5.5h3l2.5 2.5 M12 5V2.5 M9 13h6",
  craft: "M3 21l3-1 10.5-10.5-2-2L4 18l-1 3z M13.5 6.5l2 2 M17 2.5l1 2 2 1-2 1-1 2-1-2-2-1 2-1z",
  clipboard: "M9 3h6v3H9z M7 4.5H5.5A1.5 1.5 0 004 6v14.5A1.5 1.5 0 005.5 22h13a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H17 M8 13l2.5 2.5L16 10 M8 18.5h8",
  glass: "M4 3h16v18H4z M4 12l5-2 2.5 4 4-6.5L20 10 M11.5 14L10 21 M15.5 7.5L16 3",
  cart: "M3 7h15v8H3z M3 11h15 M18 7l3-3 M6 18a2 2 0 100 4 2 2 0 000-4z M15 18a2 2 0 100 4 2 2 0 000-4z M6 15v3 M15 15v3",
  label: "M3 12V4h8l10 10-8 8L3 12z M7.5 8.5h.01",
  garden: "M3 21h18 M6 21v-5 M6 16a3 3 0 100-6 3 3 0 000 6z M13 21V9l6 3-6 3 M13 6V3",
  // ---- 完全避難チャレンジ編（hinan）で追加 ----
  elevator: "M4 3h16v18H4z M12 3v18 M7 10l1.5-2L10 10 M14 14l1.5 2 1.5-2",
  stairs: "M3 21h18 M3 20h4v-4h4v-4h4V8h4V4h2",
  school: "M3 21h18 M5 21V10l7-5 7 5v11 M10 21v-5h4v5 M12 5V2h3",
  pushbtn: "M6 3h12v18H6z M12 13.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z M9 17.5h6",
  lamp: "M12 2v5 M5 14a7 7 0 0114 0z M9 17.5l-1 3 M12 17.5v3.5 M15 17.5l1 3",
  hoop: "M4 3h16v9H4z M9.5 7h5v5h-5z M8 12l1.5 9 M16 12l-1.5 9 M8.6 16h6.8",
  flag: "M5 21V3 M5 4h12l-2.5 4L17 12H5",
  crown: "M3 18L4.5 7l5 5L12 4l2.5 8 5-5L21 18z M3 21h18",
  signboard: "M4 4h16v9H4z M8 13v8 M16 13v8 M7.5 8.5h9",
  stopwatch: "M12 22a8 8 0 100-16 8 8 0 000 16z M12 10v4.5 M10 2h4 M18.5 6.5l1.5-1.5",
};

/** <svg> 文字列（currentColor で色が付く） */
/** CSS が読み込めない環境でも巨大化しないよう、幅・高さ・線の属性を必ず直接書く */
export const SVG_ATTRS = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true"';
export function svg(name, cls = "", size = 18) {
  return `<svg class="ic${cls ? " " + cls : ""}" width="${size}" height="${size}" viewBox="0 0 24 24" ${SVG_ATTRS}><use href="#i-${name}"/></svg>`;
}

/** スプライト（<symbol> 一式）を body 先頭へ挿入 */
export function injectSprite() {
  if (document.getElementById("ic-sprite")) return;
  const symbols = Object.entries(ICONS)
    .map(([k, d]) => `<symbol id="i-${k}" viewBox="0 0 24 24"><path d="${d}"/></symbol>`)
    .join("");
  const wrap = document.createElement("div");
  wrap.innerHTML = `<svg id="ic-sprite" xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true"><defs>${symbols}</defs></svg>`;
  document.body.prepend(wrap.firstChild);
}

/** Canvas にアイコンを描く（中心 cx, cy・一辺 size） */
export function drawIcon(ctx, name, cx, cy, size, color = "#fff", lineWidth = 2) {
  const d = ICONS[name];
  if (!d) return;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D(d));
  ctx.restore();
}

/** `[[i:名前]]` をSVGに置き換える */
export function iconTokens(s) {
  return String(s).replace(/\[\[i:([a-z]+)\]\]/g, (_, n) => svg(n));
}
