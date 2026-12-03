/* =========================================================
 * おうちの危険をさがせ！〜リビング編〜（2D版）ゲーム本体
 *  - 流れ：タイトル → さがす（タップ）→ 揺れで「何が起こるか」を見る → なおす（1タップ）→ 安全なイラストに切り替わる
 *          → 6つなおすと「じしんテスト」でクリア／時間切れなら「じしんがきた！」（1タップでやり直し）
 *  - データ：data/stages.js　イラスト：scene2d.js　見た目：style.css
 *  - ふりがな：初期値 ON（localStorage の kiken2d-furi。3D版の設定とは別）
 *  - テスト用フック：window.__k2d
 * ========================================================= */
(function () {
  "use strict";

  var Q = new URLSearchParams(location.search);
  var SPEED = Math.max(0.25, Math.min(8, Number(Q.get("speed")) || 1)); // 演出の倍速（テスト用）
  var REDUCE = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var T = function (ms) { return ms / SPEED; };

  var stage = window.KIKEN_STAGES[0];
  var TIME_LIMIT = Number(Q.get("time")) > 0 ? Number(Q.get("time")) : stage.timeLimit;
  var VBW = stage.viewBox[0];
  var VBH = stage.viewBox[1];
  var TAP_TOLERANCE_PX = 14; // 指でのタップ用に当たり判定を広げる量（画面上のpx）

  var MISS_MESSAGES = ["そこはだいじょうぶ", "おしい！ほかをさがそう", "ここは{安全|あんぜん}みたい"];

  // ---------- アイコン（24×24 の線画。絵文字は使わない） ----------
  var ICONS = {
    back: "M15 18l-6-6 6-6",
    sound: "M11 5L6 9H3v6h3l5 4V5z M15.5 8.5a5 5 0 010 7 M18.5 5.5a9 9 0 010 13",
    mute: "M11 5L6 9H3v6h3l5 4V5z M16 9l5 6 M21 9l-5 6",
    timer: "M12 21a8 8 0 100-16 8 8 0 000 16z M12 9v4l2.5 2 M9 2h6",
    bulb: "M9 18h6 M10 21h4 M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0012 3z",
    wrench: "M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.8-3.8a6 6 0 01-7.9 7.9l-6.9 6.9a2.1 2.1 0 01-3-3l6.9-6.9a6 6 0 017.9-7.9l-3.8 3.8z",
    check: "M5 12.5l4.5 4.5L19 7.5",
    warn: "M12 3l10 18H2L12 3z M12 10v4.5 M12 17.5h.01",
    search: "M11 18a7 7 0 100-14 7 7 0 000 14z M21 21l-5-5",
    tap: "M9 9V5.5a1.5 1.5 0 013 0V11 M12 10.5V9a1.5 1.5 0 013 0v2 M15 11a1.5 1.5 0 013 0v3.5c0 3.6-2.4 6.5-6 6.5-2.6 0-4.3-1.3-5.4-3.4L5 15a1.5 1.5 0 012.6-1.5L9 15.5V9 M5 4.5a5.5 5.5 0 0110 0",
    shelf: "M5 3h14v18H5z M5 9h14 M5 15h14",
    tv: "M3 5h18v12H3z M8 21h8 M12 17v4",
    window: "M4 3h16v18H4z M12 3v18 M4 12h16",
    plug: "M9 2v5 M15 2v5 M6 7h12v4a6 6 0 01-12 0V7z M12 17v5",
    cup: "M4 8h13v6a5 5 0 01-5 5H9a5 5 0 01-5-5V8z M17 10h1.5a2.5 2.5 0 010 5H17 M8 2.5v2.5 M12.5 2.5v2.5",
    door: "M6 21V4a1 1 0 011-1h10a1 1 0 011 1v17 M3 21h18 M14.5 12h.01",
    home: "M3 11l9-8 9 8 M5 9.5V21h14V9.5 M10 21v-6h4v6",
    lock: "M6 11h12v10H6z M8.5 11V7.5a3.5 3.5 0 017 0V11 M12 15v2.5",
    flag: "M5 21V3 M5 4h12l-2.5 4L17 12H5",
    retry: "M3 12a9 9 0 103-6.7L3 8 M3 3v5h5",
    play: "M7 4.5l12 7.5-12 7.5v-15z",
    award: "M12 15a6 6 0 100-12 6 6 0 000 12z M8.2 13.9L7 22l5-3 5 3-1.2-8.1",
    quake: "M2 12h3l2-5 3 10 3-14 3 12 2-3h4",
    x: "M6 6l12 12 M18 6L6 18",
    pan: "M8 8l-4 4 4 4 M16 8l4 4-4 4 M4 12h16",
    target: "M12 21a9 9 0 100-18 9 9 0 000 18z M12 16a4 4 0 100-8 4 4 0 000 8z M12 12h.01",
    star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
    shield: "M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z M9 12l2 2 4-4",
  };
  function svg(name, size, cls, filled) {
    size = size || 20;
    return '<svg class="ic' + (cls ? " " + cls : "") + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="' + (filled ? "currentColor" : "none") +
      '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="' + ICONS[name] + '"/></svg>';
  }
  // HTML 内の <use href="#i-…"> 用のスプライト
  (function injectSprite() {
    var s = '<svg id="ic-sprite" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs>';
    Object.keys(ICONS).forEach(function (k) { s += '<symbol id="i-' + k + '" viewBox="0 0 24 24"><path d="' + ICONS[k] + '"/></symbol>'; });
    document.body.insertAdjacentHTML("afterbegin", s + "</defs></svg>");
  })();

  // ---------- ふりがな ----------
  function furi(s) {
    return String(s).replace(/\{([^|{}]+)\|([^{}]+)\}/g, "<ruby>$1<rp>(</rp><rt>$2</rt><rp>)</rp></ruby>");
  }
  function plain(s) { return String(s).replace(/\{([^|{}]+)\|[^{}]+\}/g, "$1"); }
  function setFuri(on) {
    document.documentElement.classList.toggle("furi-on", on);
    Array.prototype.forEach.call(document.querySelectorAll(".furi-toggle"), function (b) {
      b.setAttribute("aria-checked", on ? "true" : "false");
      var st = b.querySelector(".ft-state");
      if (st) st.textContent = on ? "ON" : "OFF";
    });
    try { localStorage.setItem("kiken2d-furi", on ? "1" : "0"); } catch (e) { /* 保存できない環境 */ }
    if (S.phase !== "title") requestAnimationFrame(layoutScene);
  }

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  var screens = { title: $("screen-title"), game: $("screen-game"), result: $("screen-result") };
  var stageEl = $("stage");
  var scene = $("scene");
  var inner = $("scene-inner");
  var layer = $("scene-layer");
  var fxCanvas = $("fx");
  var sheet = $("sheet");
  var toastEl = $("toast");
  var bannerEl = $("banner");

  // ---------- 状態 ----------
  var S = {
    phase: "title", // title / play / reveal / card / quake / clear / fail
    gen: 0,
    fixed: [], // なおした順の hazard id
    hints: 0,
    misses: 0,
    timeLeft: TIME_LIMIT,
    playTime: 0,
    current: null,
    review: false,
    sound: true,
  };
  try { S.sound = localStorage.getItem("kiken2d-sound") !== "0"; } catch (e) { /* なし */ }

  function hz(id) {
    for (var i = 0; i < stage.hazards.length; i++) if (stage.hazards[i].id === id) return stage.hazards[i];
    return null;
  }
  function isFixed(h) { return S.fixed.indexOf(h.id) !== -1; }
  function hzEl(id) { return inner.querySelector('.hz[data-hz="' + id + '"]'); }

  // =========================================================
  // 画面
  // =========================================================
  function showScreen(name) {
    Object.keys(screens).forEach(function (k) { screens[k].classList.toggle("is-active", k === name); });
    document.body.setAttribute("data-screen", name);
    if (name !== "result") stopConfetti();
    if (name === "game") requestAnimationFrame(layoutScene);
  }

  // =========================================================
  // イラストの配置：横長の絵を、画面の60〜70%以上を占める大きさで置く（縦画面は横にスライド）
  // =========================================================
  var panned = false;
  var autoScroll = 0; // プログラムでスライドした時刻（ユーザーの操作と区別する）
  function layoutScene() {
    if (!screens.game.classList.contains("is-active")) return;
    var aw = stageEl.clientWidth;
    var ah = stageEl.clientHeight;
    if (!aw || !ah) return;
    var ratio = VBW / VBH;
    var w = Math.min(aw, ah * ratio);
    var h = w / ratio;
    // 縦長の画面では、絵が小さくなりすぎないよう高さを広げて横スクロールにする
    if (h < ah * 0.8) {
      var maxW = aw * (aw < 600 ? 2.3 : 1.6);
      var wantH = Math.min(ah, maxW / ratio);
      if (wantH > h) { h = wantH; w = h * ratio; }
    }
    w = Math.floor(w);
    h = Math.floor(h);
    scene.style.width = w + "px";
    scene.style.height = h + "px";
    var pan = w > aw + 2;
    stageEl.classList.toggle("is-pan", pan);
    $("pan-hint").hidden = !pan || panned;
    if (pan && !panned) { autoScroll = performance.now(); stageEl.scrollLeft = (w - aw) / 2; }
    scene.style.setProperty("--k", (w / VBW).toFixed(4));
    sizeFx(w, h);
  }

  // =========================================================
  // ゲーム進行
  // =========================================================
  function startGame() {
    S.gen++;
    S.fixed = [];
    S.hints = 0;
    S.misses = 0;
    S.timeLeft = TIME_LIMIT;
    S.playTime = 0;
    S.current = null;
    panned = false;
    clearParticles();
    closeSheet(true);
    hideToast();
    Array.prototype.forEach.call(inner.querySelectorAll(".hz"), function (el) { el.setAttribute("class", "hz"); });
    inner.classList.remove("is-shake-s", "is-shake-l");
    layer.innerHTML = "";
    renderHud();
    showScreen("game");
    setPhase("play");
    unlockAudio();
    showBanner(svg("search", 28) + "<span>" + furi("6つの{危険|きけん}をさがそう！") + "</span>", "info", T(1700));
    lastTick = 0;
  }

  function setPhase(p) {
    S.phase = p;
    document.body.setAttribute("data-phase", p);
  }

  function renderHud() {
    var box = $("progress");
    var html = "";
    stage.hazards.forEach(function (h) {
      var done = isFixed(h);
      html += '<button type="button" class="prog-dot' + (done ? " is-done" : "") + '" data-id="' + h.id + '"' + (done ? "" : " disabled") +
        ' aria-label="' + (done ? plain(h.name) : "まだ") + '">' + (done ? svg(h.icon, 18) : '<span class="prog-q">?</span>') + "</button>";
    });
    box.innerHTML = html;
    $("prog-num").textContent = S.fixed.length + "/" + stage.hazards.length;
    renderTimer(true);
  }

  var shownSec = -1;
  function renderTimer(force) {
    var sec = Math.max(0, Math.ceil(S.timeLeft));
    if (sec === shownSec && !force) return;
    shownSec = sec;
    $("timer-num").textContent = String(sec);
    var pill = $("timer");
    pill.classList.toggle("is-warn", sec <= 20 && sec > 10);
    pill.classList.toggle("is-danger", sec <= 10);
    var pct = Math.max(0, Math.min(1, S.timeLeft / TIME_LIMIT));
    pill.style.setProperty("--p", pct.toFixed(3));
    if (S.phase === "play" && sec <= 10 && sec > 0 && !force) playSound("tick");
  }

  // ---------- 毎フレーム：残り時間 ----------
  var lastTick = 0;
  function loop(now) {
    if (S.phase === "play") {
      if (lastTick) {
        var dt = Math.min(0.25, (now - lastTick) / 1000);
        S.timeLeft -= dt;
        S.playTime += dt;
        renderTimer(false);
        if (S.timeLeft <= 0) { S.timeLeft = 0; renderTimer(true); timeUp(); }
      }
    }
    lastTick = now;
    stepParticles(now);
    requestAnimationFrame(loop);
  }

  // ---------- タップ判定 ----------
  function toScene(clientX, clientY) {
    var r = scene.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * VBW, y: ((clientY - r.top) / r.height) * VBH, k: r.width / VBW };
  }
  function hitTest(p) {
    var tol = TAP_TOLERANCE_PX / p.k;
    var hit = null;
    var best = Infinity;
    stage.hazards.forEach(function (h) {
      h.areas.forEach(function (a) {
        if (p.x >= a.x - tol && p.x <= a.x + a.w + tol && p.y >= a.y - tol && p.y <= a.y + a.h + tol) {
          var inside = p.x >= a.x && p.x <= a.x + a.w && p.y >= a.y && p.y <= a.y + a.h;
          var score = (inside ? 0 : 1e7) + a.w * a.h;
          if (score < best) { best = score; hit = h; }
        }
      });
    });
    return hit;
  }

  function onSceneClick(ev) {
    if (S.phase !== "play") return;
    var p = toScene(ev.clientX, ev.clientY);
    ripple(p);
    var h = hitTest(p);
    if (!h) { miss(p); return; }
    if (isFixed(h)) {
      showToast(svg("shield", 20) + "<span>" + furi("ここはもう{安心|あんしん}！") + "</span>", "good");
      playSound("hint");
      return;
    }
    reveal(h);
  }

  function miss(p) {
    S.misses++;
    var m = document.createElement("div");
    m.className = "miss-mark";
    m.style.left = (p.x / VBW) * 100 + "%";
    m.style.top = (p.y / VBH) * 100 + "%";
    m.innerHTML = svg("x", 22);
    layer.appendChild(m);
    setTimeout(function () { m.remove(); }, 900);
    var msg = MISS_MESSAGES[S.misses % MISS_MESSAGES.length];
    showToast(svg("search", 20) + "<span>" + furi(msg) + "</span>", "miss");
    playSound("miss");
  }

  function ripple(p) {
    var r = document.createElement("div");
    r.className = "tap-ripple";
    r.style.left = (p.x / VBW) * 100 + "%";
    r.style.top = (p.y / VBH) * 100 + "%";
    layer.appendChild(r);
    setTimeout(function () { r.remove(); }, 650);
  }

  // ---------- 発見：揺れで「何が起こるか」を見せる → カード ----------
  function reveal(h) {
    var g = S.gen;
    setPhase("reveal");
    S.current = h;
    clearHint();
    hideToast();
    var mark = document.createElement("div");
    mark.className = "found-mark";
    mark.setAttribute("data-mark", h.id);
    mark.style.left = (h.mark[0] / VBW) * 100 + "%";
    mark.style.top = (h.mark[1] / VBH) * 100 + "%";
    mark.innerHTML = '<span class="found-ring"></span><span class="found-badge">' + svg("warn", 22) + "</span>";
    layer.appendChild(mark);
    var el = hzEl(h.id);
    el.classList.add("is-wobble");
    inner.classList.remove("is-shake-s");
    void inner.offsetWidth;
    inner.classList.add("is-shake-s");
    burst(h.fx.at, h.fx.kinds, 1);
    playSound("found");
    if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) { /* なし */ }
    setTimeout(function () {
      if (g !== S.gen) return;
      el.classList.remove("is-wobble");
      inner.classList.remove("is-shake-s");
      openSheet(h, false);
    }, T(1150));
  }

  // ---------- カード（結論1行＋気づき1行） ----------
  var lastFocus = null;
  function openSheet(h, review) {
    S.current = h;
    S.review = !!review;
    if (!review) setPhase("card");
    lastFocus = document.activeElement;
    $("sheet-icon").innerHTML = svg(h.icon, 30);
    $("sheet-title").innerHTML = "<span>" + furi(h.name) + "</span>";
    $("sheet-danger").innerHTML = furi(h.danger);
    $("sheet-fix").innerHTML = furi(h.fix);
    var n = review ? S.fixed.indexOf(h.id) + 1 : S.fixed.length + 1;
    $("sheet-no").textContent = n + "/" + stage.hazards.length;
    var btn = $("btn-fix");
    btn.innerHTML = review ? svg("check", 22) + "<span>とじる</span>" : svg("wrench", 22) + "<span>なおす！</span>";
    sheet.classList.toggle("is-review", !!review);
    sheet.hidden = false;
    requestAnimationFrame(function () {
      sheet.classList.add("is-open");
      try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
    });
  }
  function closeSheet(silent) {
    sheet.classList.remove("is-open");
    sheet.hidden = true;
    if (!silent && lastFocus && lastFocus.focus && lastFocus !== document.body) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* なし */ }
    }
  }
  function onFixButton() {
    if (sheet.hidden) return;
    if (S.review) { closeSheet(); return; }
    if (S.phase !== "card") return;
    closeSheet();
    fixHazard(S.current);
  }

  // ---------- なおす：パッと安全なイラストに切り替える ----------
  function fixHazard(h) {
    var g = S.gen;
    S.fixed.push(h.id);
    var el = hzEl(h.id);
    el.classList.add("is-fixed", "is-pop");
    setTimeout(function () { if (g === S.gen) el.classList.remove("is-pop"); }, 700);
    var mark = layer.querySelector('[data-mark="' + h.id + '"]');
    if (mark) {
      mark.className = "found-mark is-safe";
      mark.querySelector(".found-badge").innerHTML = svg("check", 22);
    }
    var flash = document.createElement("div");
    flash.className = "safe-flash";
    flash.style.left = (h.mark[0] / VBW) * 100 + "%";
    flash.style.top = (h.mark[1] / VBH) * 100 + "%";
    layer.appendChild(flash);
    setTimeout(function () { flash.remove(); }, 900);
    burst(h.mark, ["sparkle"], 1);
    playSound("fix");
    renderHud();
    var dot = $("progress").querySelector('[data-id="' + h.id + '"]');
    if (dot) dot.classList.add("is-new");
    showToast(svg("check", 20) + "<span>" + furi("{対策|たいさく}できた！") + "</span>", "good", 1400);
    if (S.fixed.length >= stage.hazards.length) {
      setPhase("quake");
      setTimeout(function () { if (g === S.gen) finalQuake(true); }, T(800));
    } else {
      setPhase("play");
    }
  }

  // ---------- ヒント ----------
  var hintTimer = null;
  function showHint() {
    if (S.phase !== "play") return;
    var rest = stage.hazards.filter(function (h) { return !isFixed(h); });
    if (!rest.length) return;
    var h = rest[S.hints % rest.length];
    S.hints++;
    clearHint();
    var a = h.areas[0];
    var ring = document.createElement("div");
    ring.className = "hint-ring";
    var cx = a.x + a.w / 2;
    var cy = a.y + a.h / 2;
    var size = Math.max(a.w, a.h) * 0.95;
    ring.style.left = (cx / VBW) * 100 + "%";
    ring.style.top = (cy / VBH) * 100 + "%";
    ring.style.width = (size / VBW) * 100 + "%";
    layer.appendChild(ring);
    // 縦画面で絵が横にはみ出しているときは、その場所までスライド
    if (stageEl.classList.contains("is-pan")) {
      autoScroll = performance.now();
      var sx = (cx / VBW) * scene.clientWidth - stageEl.clientWidth / 2;
      try { stageEl.scrollTo({ left: sx, behavior: REDUCE ? "auto" : "smooth" }); } catch (e) { stageEl.scrollLeft = sx; }
    }
    showToast(svg("bulb", 20) + "<span>" + furi(h.hint) + "</span>", "hint", 4200);
    playSound("hint");
    hintTimer = setTimeout(clearHint, 4200);
  }
  function clearHint() {
    clearTimeout(hintTimer);
    Array.prototype.forEach.call(layer.querySelectorAll(".hint-ring"), function (el) { el.remove(); });
  }

  // ---------- じしん（クリア：じしんテスト／時間切れ：じしんがきた） ----------
  function timeUp() {
    if (S.phase !== "play") return;
    finalQuake(false);
  }
  function finalQuake(cleared) {
    var g = S.gen;
    setPhase("quake");
    clearHint();
    hideToast();
    closeSheet(true);
    showBanner(svg("quake", 30) + "<span>" + (cleared ? furi("じしんテスト！") : furi("じしんがきた！")) + "</span>", cleared ? "info" : "danger", T(2300));
    playSound("rumble");
    inner.classList.remove("is-shake-s", "is-shake-l");
    void inner.offsetWidth;
    inner.classList.add("is-shake-l");
    burst([800, 40], ["ceiling"], 1);
    if (!cleared) {
      stage.hazards.forEach(function (h, i) {
        if (isFixed(h)) return;
        setTimeout(function () {
          if (g !== S.gen) return;
          hzEl(h.id).classList.add("is-fall");
          burst(h.fx.at, h.fx.kinds, 1.6);
        }, T(250 + i * 160));
      });
    }
    setTimeout(function () {
      if (g !== S.gen) return;
      inner.classList.remove("is-shake-l");
      showResult(cleared);
    }, T(cleared ? 2400 : 2900));
  }

  // =========================================================
  // 結果
  // =========================================================
  function showResult(cleared) {
    setPhase(cleared ? "clear" : "fail");
    var res = screens.result;
    res.classList.toggle("is-clear", cleared);
    res.classList.toggle("is-fail", !cleared);
    var rest = stage.hazards.length - S.fixed.length;
    $("result-icon").innerHTML = svg(cleared ? "award" : "quake", 40);
    $("result-title").innerHTML = "<span>" + (cleared ? furi("ぜんぶなおせた！") : furi("じしんがきた！")) + "</span>";
    $("result-sub").innerHTML = "<span>" + (cleared ? furi("{地震|じしん}がきても{安心|あんしん}！") : furi("あと" + rest + "こなおせば{安心|あんしん}！")) + "</span>";
    var stars = cleared ? (S.hints === 0 && S.misses <= 3 ? 3 : S.hints <= 2 ? 2 : 1) : 0;
    var st = "";
    if (cleared) {
      st += '<span class="stars" aria-label="ほし' + stars + 'こ">';
      for (var i = 0; i < 3; i++) st += '<span class="star' + (i < stars ? " is-on" : "") + '">' + svg("star", 22, "", true) + "</span>";
      st += "</span>";
    }
    st += '<span class="pill">' + svg("timer", 18) + "<b>" + Math.max(1, Math.round(S.playTime)) + "</b>" + furi("{秒|びょう}") + "</span>";
    st += '<span class="pill">' + svg("shield", 18) + "<b>" + S.fixed.length + "</b>/" + stage.hazards.length + "</span>";
    st += '<span class="pill">' + svg("bulb", 18) + "ヒント<b>" + S.hints + "</b></span>";
    $("result-stats").innerHTML = st;
    var grid = "";
    stage.hazards.forEach(function (h) {
      var ok = isFixed(h);
      grid += '<li class="tile ' + (ok ? "is-ok" : "is-ng") + '"><span class="tile-ic">' + svg(h.icon, 24) +
        '<span class="tile-badge">' + svg(ok ? "check" : "warn", 14) + "</span></span>" +
        '<span class="tile-body"><span class="tile-name">' + furi(h.name) + '</span><span class="tile-fix">' + furi(h.fix) + "</span></span></li>";
    });
    $("result-grid").innerHTML = grid;
    showScreen("result");
    playSound(cleared ? "clear" : "fail");
    if (cleared) startConfetti();
    setTimeout(function () { try { $("btn-retry").focus({ preventScroll: true }); } catch (e) { /* なし */ } }, 50);
  }

  // =========================================================
  // パーティクル（ほこり・ガラス片・火花・本・けむり・湯気・キラキラ）
  // =========================================================
  var fx = { ctx: fxCanvas.getContext ? fxCanvas.getContext("2d") : null, list: [], k: 1, dpr: 1, w: 0, h: 0 };
  function sizeFx(w, h) {
    fx.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    fx.w = w;
    fx.h = h;
    fxCanvas.width = Math.round(w * fx.dpr);
    fxCanvas.height = Math.round(h * fx.dpr);
    fx.k = w / VBW;
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  var PCOL = {
    books: ["#C2563F", "#3E6E8E", "#E2B24A", "#5E8F6A", "#8A5A86"],
    glass: ["#DDF3FF", "#B5E1F5", "#FFFFFF", "#9FD3E6"],
    sparks: ["#FFF3A6", "#FFC233", "#FF8A1F"],
    boxes: ["#D9AE76", "#C0925A", "#E8C392"],
    sparkle: ["#3FB37F", "#7CD9A8", "#F2C35B", "#FFFFFF"],
  };
  function burst(at, kinds, mult) {
    if (!fx.ctx || REDUCE) return;
    mult = mult || 1;
    kinds.forEach(function (kind) {
      var n = { dust: 16, glass: 22, sparks: 26, smoke: 10, books: 7, splash: 14, steam: 8, boxes: 5, sparkle: 22, ceiling: 46 }[kind] || 10;
      n = Math.round(n * mult);
      for (var i = 0; i < n; i++) fx.list.push(makeP(kind, at));
    });
  }
  function makeP(kind, at) {
    var p = { kind: kind, x: at[0] + rnd(-30, 30), y: at[1] + rnd(-20, 20), vx: 0, vy: 0, g: 0, life: 1, age: 0, r: 6, rot: rnd(0, 6.28), vr: 0, floor: 980 };
    switch (kind) {
      case "dust": p.vx = rnd(-2.2, 2.2); p.vy = rnd(-2, 0.6); p.g = 0.02; p.life = rnd(1.1, 1.9); p.r = rnd(8, 22); break;
      case "ceiling": p.x = rnd(40, 1560); p.y = rnd(30, 60); p.vx = rnd(-0.6, 0.6); p.vy = rnd(0.5, 2.4); p.g = 0.03; p.life = rnd(1.4, 2.4); p.r = rnd(3, 9); break;
      case "glass": p.vx = rnd(-7, 7); p.vy = rnd(-7, -1); p.g = 0.38; p.life = rnd(0.9, 1.4); p.r = rnd(5, 12); p.vr = rnd(-0.3, 0.3); p.floor = 700 + rnd(0, 200); p.c = PCOL.glass[(Math.random() * 4) | 0]; break;
      case "sparks": p.x = at[0] + rnd(-12, 12); p.y = at[1] + rnd(-8, 8); p.vx = rnd(-6, 6); p.vy = rnd(-8, -2); p.g = 0.32; p.life = rnd(0.45, 0.8); p.c = PCOL.sparks[(Math.random() * 3) | 0]; break;
      case "smoke": p.vx = rnd(-0.6, 0.6); p.vy = rnd(-1.6, -0.6); p.g = -0.005; p.life = rnd(1.2, 1.8); p.r = rnd(10, 20); break;
      case "books": p.x = at[0] + rnd(-80, 80); p.y = at[1] + rnd(0, 300); p.vx = rnd(-3, 3); p.vy = rnd(-3, 0); p.g = 0.45; p.life = 1.8; p.vr = rnd(-0.2, 0.2); p.w = rnd(12, 20); p.h = rnd(40, 62); p.floor = 640 + rnd(10, 60); p.c = PCOL.books[(Math.random() * 5) | 0]; break;
      case "splash": p.x = at[0] + rnd(-10, 10); p.y = at[1] + rnd(-10, 4); p.vx = rnd(-5, 1.5); p.vy = rnd(-6, -1); p.g = 0.35; p.life = rnd(0.7, 1.1); p.r = rnd(3, 7); p.floor = 900; break;
      case "steam": p.vx = rnd(-0.4, 0.4); p.vy = rnd(-1.8, -0.8); p.life = rnd(0.9, 1.4); p.r = rnd(6, 12); break;
      case "boxes": p.x = at[0] + rnd(-70, 70); p.vx = rnd(-4, 4); p.vy = rnd(-6, -2); p.g = 0.45; p.life = 1.6; p.vr = rnd(-0.15, 0.15); p.w = rnd(26, 48); p.h = rnd(20, 34); p.floor = 760 + rnd(0, 120); p.c = PCOL.boxes[(Math.random() * 3) | 0]; break;
      case "sparkle": var a = rnd(0, 6.28); var v = rnd(3, 8); p.x = at[0]; p.y = at[1]; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.g = 0.04; p.life = rnd(0.6, 1); p.r = rnd(5, 10); p.c = PCOL.sparkle[(Math.random() * 4) | 0]; break;
    }
    return p;
  }
  var lastP = 0;
  function stepParticles(now) {
    if (!fx.ctx) return;
    var dt = lastP ? Math.min(0.05, (now - lastP) / 1000) : 0.016;
    lastP = now;
    if (!fx.list.length) { if (fx.dirty) { fx.ctx.setTransform(1, 0, 0, 1, 0, 0); fx.ctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height); fx.dirty = false; } return; }
    var c = fx.ctx;
    var f = dt * 60 * SPEED;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    var s = fx.k * fx.dpr;
    c.setTransform(s, 0, 0, s, 0, 0);
    fx.dirty = true;
    var keep = [];
    for (var i = 0; i < fx.list.length; i++) {
      var p = fx.list[i];
      p.age += dt * SPEED;
      if (p.age >= p.life) continue;
      p.vy += p.g * f;
      p.x += p.vx * f;
      p.y += p.vy * f;
      p.rot += p.vr * f;
      if (p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.25; p.vx *= 0.6; p.vr *= 0.5; }
      var t = p.age / p.life;
      var a = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
      c.globalAlpha = a;
      drawP(c, p, t);
      keep.push(p);
    }
    c.globalAlpha = 1;
    fx.list = keep;
  }
  function drawP(c, p, t) {
    switch (p.kind) {
      case "dust": case "ceiling": case "smoke":
        c.fillStyle = p.kind === "smoke" ? "rgba(90,90,96,0.45)" : "rgba(168,150,126,0.5)";
        c.beginPath(); c.arc(p.x, p.y, p.r * (1 + t * 0.8), 0, 6.283); c.fill(); break;
      case "steam":
        c.fillStyle = "rgba(255,255,255,0.55)"; c.beginPath(); c.arc(p.x, p.y, p.r * (1 + t), 0, 6.283); c.fill(); break;
      case "glass":
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.c; c.strokeStyle = "rgba(255,255,255,0.9)"; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(0, -p.r); c.lineTo(p.r * 0.8, p.r * 0.6); c.lineTo(-p.r * 0.7, p.r * 0.4); c.closePath(); c.fill(); c.stroke(); c.restore(); break;
      case "sparks":
        c.strokeStyle = p.c; c.lineWidth = 3.2; c.lineCap = "round"; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2); c.stroke(); break;
      case "splash":
        c.fillStyle = "#7A4426"; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.283); c.fill(); break;
      case "books": case "boxes":
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.c; c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        c.fillStyle = "rgba(255,255,255,0.25)"; c.fillRect(-p.w / 2, -p.h / 2, p.w * 0.3, p.h); c.restore(); break;
      case "sparkle":
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.c; var r = p.r * (1 - t * 0.5);
        c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.28, -r * 0.28); c.lineTo(r, 0); c.lineTo(r * 0.28, r * 0.28); c.lineTo(0, r); c.lineTo(-r * 0.28, r * 0.28); c.lineTo(-r, 0); c.lineTo(-r * 0.28, -r * 0.28); c.closePath(); c.fill(); c.restore(); break;
    }
  }
  function clearParticles() { fx.list = []; }

  // ---------- トースト・バナー ----------
  var toastTimer = null;
  function showToast(html, type, ms) {
    clearTimeout(toastTimer);
    toastEl.innerHTML = html;
    toastEl.className = "toast is-show toast-" + (type || "info");
    toastTimer = setTimeout(hideToast, ms || 1700);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    toastEl.classList.remove("is-show");
  }
  var bannerTimer = null;
  function showBanner(html, type, ms) {
    clearTimeout(bannerTimer);
    bannerEl.innerHTML = html;
    bannerEl.className = "banner is-show banner-" + type;
    bannerTimer = setTimeout(function () { bannerEl.classList.remove("is-show"); }, ms);
  }

  // ---------- 紙吹雪 ----------
  var confettiRAF = null;
  function startConfetti() {
    var canvas = $("confetti");
    if (REDUCE || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = canvas.clientWidth;
    var H = canvas.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var colors = ["#E46F2E", "#F2B441", "#3FB37F", "#5FA4D9", "#E77AA6", "#FFFFFF"];
    var pieces = [];
    for (var i = 0; i < 110; i++) {
      pieces.push({ x: Math.random() * W, y: -20 - Math.random() * H, w: 6 + Math.random() * 7, h: 8 + Math.random() * 9, vy: 1.6 + Math.random() * 2.4, vx: -1 + Math.random() * 2, r: Math.random() * 3, vr: -0.1 + Math.random() * 0.2, c: colors[i % colors.length] });
    }
    var start = performance.now();
    stopConfetti();
    function tick(now) {
      var el = now - start;
      ctx.clearRect(0, 0, W, H);
      var alive = 0;
      pieces.forEach(function (p) {
        p.x += p.vx + Math.sin(now / 600 + p.r) * 0.6;
        p.y += p.vy;
        p.r += p.vr;
        if (p.y > H + 20) { if (el < 3000) { p.y = -20; p.x = Math.random() * W; } else return; }
        alive++;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (alive > 0) confettiRAF = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, W, H);
    }
    confettiRAF = requestAnimationFrame(tick);
  }
  function stopConfetti() {
    if (confettiRAF) cancelAnimationFrame(confettiRAF);
    confettiRAF = null;
    var canvas = $("confetti");
    if (canvas && canvas.getContext) canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  }

  // =========================================================
  // 効果音（Web Audio で合成。音声ファイルなし）
  // =========================================================
  var audioCtx = null;
  function unlockAudio() {
    if (audioCtx || !S.sound) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { audioCtx = new AC(); } catch (e) { audioCtx = null; }
  }
  function tone(freq, at, dur, type, vol, slide) {
    var t0 = audioCtx.currentTime + at;
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.16, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }
  function noise(at, dur, vol, freq) {
    var len = Math.floor(audioCtx.sampleRate * dur);
    var buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = audioCtx.createBufferSource();
    src.buffer = buf;
    var lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = freq || 180;
    var gain = audioCtx.createGain();
    var t0 = audioCtx.currentTime + at;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(lp).connect(gain).connect(audioCtx.destination);
    src.start(t0);
  }
  function playSound(kind) {
    if (!S.sound) return;
    unlockAudio();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") audioCtx.resume();
    switch (kind) {
      case "found": noise(0, 0.6, 0.5, 220); tone(392, 0.02, 0.18, "triangle", 0.12); tone(311, 0.16, 0.26, "triangle", 0.12); break;
      case "fix": tone(659, 0, 0.14, "triangle"); tone(880, 0.1, 0.14, "triangle"); tone(1319, 0.2, 0.35, "triangle", 0.14); break;
      case "miss": tone(330, 0, 0.16, "sine", 0.09); break;
      case "hint": tone(988, 0, 0.12, "sine", 0.09); tone(1319, 0.1, 0.2, "sine", 0.09); break;
      case "tick": tone(1046, 0, 0.06, "square", 0.04); break;
      case "rumble": noise(0, 2.4, 0.8, 120); noise(0.3, 1.6, 0.35, 400); break;
      case "clear": [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.13, 0.35, "triangle", 0.15); }); break;
      case "fail": tone(392, 0, 0.3, "triangle", 0.12, 330); tone(262, 0.28, 0.5, "triangle", 0.12, 220); break;
    }
  }
  function renderSound() {
    var b = $("btn-sound");
    b.innerHTML = svg(S.sound ? "sound" : "mute", 22);
    b.setAttribute("aria-pressed", S.sound ? "true" : "false");
  }
  function toggleSound() {
    S.sound = !S.sound;
    try { localStorage.setItem("kiken2d-sound", S.sound ? "1" : "0"); } catch (e) { /* なし */ }
    renderSound();
    if (S.sound) playSound("hint");
  }

  // =========================================================
  // 初期化・イベント
  // =========================================================
  inner.insertAdjacentHTML("afterbegin", window.KIKEN_SCENE[stage.scene]());
  // タイトルの絵：同じイラストを（危ない状態で）画像として表示（ID の重なりを避けるため別文書）
  (function titleArt() {
    var src = window.KIKEN_SCENE[stage.scene]().replace("<defs>", "<defs><style>.v-safe,.crack{display:none}</style>");
    var img = $("title-art");
    try { img.src = URL.createObjectURL(new Blob([src], { type: "image/svg+xml" })); } catch (e) { img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src); }
  })();

  $("hud-stage").innerHTML = "<span>" + furi(stage.title) + "</span>";
  $("timer-num").textContent = String(TIME_LIMIT);
  $("title-time").textContent = String(TIME_LIMIT);
  renderSound();

  $("btn-start").addEventListener("click", startGame);
  $("btn-retry").addEventListener("click", startGame);
  $("btn-to-title").addEventListener("click", function () { S.gen++; setPhase("title"); showScreen("title"); });
  $("btn-back").addEventListener("click", function () { S.gen++; closeSheet(true); hideToast(); setPhase("title"); showScreen("title"); });
  $("btn-hint").addEventListener("click", showHint);
  $("btn-sound").addEventListener("click", toggleSound);
  $("btn-fix").addEventListener("click", onFixButton);
  $("progress").addEventListener("click", function (ev) {
    var b = ev.target.closest(".prog-dot.is-done");
    if (b && S.phase === "play") openSheet(hz(b.getAttribute("data-id")), true);
  });
  scene.addEventListener("click", onSceneClick);
  stageEl.addEventListener("scroll", function () {
    if (performance.now() - autoScroll < 600) return;
    if (!panned && stageEl.classList.contains("is-pan")) { panned = true; $("pan-hint").hidden = true; }
  }, { passive: true });
  Array.prototype.forEach.call(document.querySelectorAll(".furi-toggle"), function (b) {
    b.addEventListener("click", function () { setFuri(!document.documentElement.classList.contains("furi-on")); });
  });
  document.addEventListener("keydown", function (ev) {
    if ((ev.key === "Escape" || ev.key === "Enter") && !sheet.hidden && document.activeElement !== $("btn-fix")) { ev.preventDefault(); onFixButton(); }
  });
  // PC：絵の上でルーペ型のカーソルを追従させる（タップできる手ざわり）
  var lens = $("lens");
  scene.addEventListener("pointermove", function (ev) {
    if (ev.pointerType !== "mouse") return;
    var r = scene.getBoundingClientRect();
    lens.style.transform = "translate(" + (ev.clientX - r.left) + "px," + (ev.clientY - r.top) + "px)";
    lens.classList.add("is-on");
  });
  scene.addEventListener("pointerleave", function () { lens.classList.remove("is-on"); });

  var resizeRAF = 0;
  window.addEventListener("resize", function () {
    cancelAnimationFrame(resizeRAF);
    resizeRAF = requestAnimationFrame(layoutScene);
  });
  setFuri(document.documentElement.classList.contains("furi-on"));
  document.body.setAttribute("data-screen", "title");
  requestAnimationFrame(loop);

  // ---------- 当たり判定の確認：URL に ?debug を付けると赤枠で表示（座標合わせ用） ----------
  if (Q.has("debug")) {
    var dbgHtml = "";
    stage.hazards.forEach(function (h) {
      h.areas.forEach(function (a) {
        dbgHtml += '<div class="debug-area" style="left:' + (a.x / VBW) * 100 + "%;top:" + (a.y / VBH) * 100 + "%;width:" + (a.w / VBW) * 100 + "%;height:" + (a.h / VBH) * 100 + '%">' + h.id + "</div>";
      });
    });
    var dbgLayer = document.createElement("div");
    dbgLayer.className = "debug-layer";
    dbgLayer.innerHTML = dbgHtml;
    scene.appendChild(dbgLayer);
  }

  // ---------- テスト用フック（自動テストが使う。名前を変えるときはテストも直す） ----------
  window.__k2d = {
    get phase() { return S.phase; },
    get timeLeft() { return S.timeLeft; },
    get fixed() { return S.fixed.slice(); },
    get hints() { return S.hints; },
    get misses() { return S.misses; },
    hazards: stage.hazards.map(function (h) { return h.id; }),
    setTime: function (t) { S.timeLeft = t; },
    /** 危険の中心を画面座標で返す（横スクロールしているときは見える位置までスライド） */
    pointOf: function (id) {
      var h = hz(id);
      var a = h.areas[0];
      var cx = a.x + a.w / 2;
      var cy = a.y + a.h / 2;
      if (stageEl.classList.contains("is-pan")) autoScroll = performance.now(), stageEl.scrollLeft = (cx / VBW) * scene.clientWidth - stageEl.clientWidth / 2;
      var r = scene.getBoundingClientRect();
      return { x: r.left + (cx / VBW) * r.width, y: r.top + (cy / VBH) * r.height };
    },
    pointAt: function (x, y) {
      var r = scene.getBoundingClientRect();
      return { x: r.left + (x / VBW) * r.width, y: r.top + (y / VBH) * r.height };
    },
    furi: furi,
    plain: plain,
    data: stage,
    get particles() { return fx.list.length; },
  };
})();
