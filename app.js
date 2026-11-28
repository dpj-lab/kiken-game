/* =========================================================
 * おうちの危険をさがせ！〜リビング編〜  ゲーム本体
 * 危険ポイントのデータは data/stages.js にあります。
 * ========================================================= */
(function () {
  "use strict";

  // ---------- 設定 ----------
  var TAP_TOLERANCE_PX = 14; // 指でのタップ用に当たり判定を広げる量（画面上のpx）
  var MISS_MESSAGES = [
    "そこは だいじょうぶそう！",
    "おしい！ ほかの場所もさがしてみよう",
    "ここは 安全みたい。ほかはどうかな？",
    "うーん、ちがうみたい。よく見てみよう！",
  ];
  var ALREADY_MESSAGE = "ここはもう見つけたよ！";

  // ---------- 状態 ----------
  var stage = window.KIKEN_STAGES[0];
  var state = {
    viewId: stage.views[0].id,
    found: [], // 見つけた順の hazard id
    hintsUsed: 0,
    startedAt: 0,
    finishedAt: 0,
    sound: true,
  };

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  var screens = {
    title: $("screen-title"),
    game: $("screen-game"),
    clear: $("screen-clear"),
  };
  var scene = $("scene");
  var sceneImg = $("scene-img");
  var layer = $("scene-layer");
  var toastEl = $("toast");
  var modal = $("modal");
  var lastFocus = null;

  // =========================================================
  // 画面切り替え
  // =========================================================
  function showScreen(name) {
    Object.keys(screens).forEach(function (key) {
      screens[key].classList.toggle("is-active", key === name);
    });
    window.scrollTo(0, 0);
    if (name !== "clear") stopConfetti();
  }

  // =========================================================
  // 視点（大人目線／子ども目線）
  // =========================================================
  function currentView() {
    for (var i = 0; i < stage.views.length; i++) {
      if (stage.views[i].id === state.viewId) return stage.views[i];
    }
    return stage.views[0];
  }

  function areaOf(hazard) {
    return hazard.areas ? hazard.areas[state.viewId] : null;
  }

  function applyView() {
    var view = currentView();
    sceneImg.src = view.image;
    scene.style.setProperty("--aspect", view.aspect[0] + " / " + view.aspect[1]);
    scene.style.setProperty("--ratio", String(view.aspect[0] / view.aspect[1]));
    renderMarks();
    renderViewSwitch();
  }

  function renderViewSwitch() {
    var box = $("view-switch");
    if (stage.views.length < 2) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = "";
    stage.views.forEach(function (view) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "view-btn" + (view.id === state.viewId ? " is-active" : "");
      b.textContent = view.label;
      b.setAttribute("aria-pressed", view.id === state.viewId ? "true" : "false");
      b.addEventListener("click", function () {
        state.viewId = view.id;
        clearHintRing();
        applyView();
      });
      box.appendChild(b);
    });
  }

  // =========================================================
  // ゲーム進行
  // =========================================================
  function startGame() {
    state.found = [];
    state.hintsUsed = 0;
    state.startedAt = Date.now();
    state.finishedAt = 0;
    state.viewId = stage.views[0].id;
    $("hud-stage").textContent = stage.title;
    $("total-count").textContent = String(stage.hazards.length);
    clearHintRing();
    hideToast();
    applyView();
    updateHud();
    showScreen("game");
    unlockAudio();
  }

  function updateHud() {
    $("found-count").textContent = String(state.found.length);
    var counter = document.querySelector(".hud-counter");
    counter.classList.remove("is-bump");
    void counter.offsetWidth; // アニメーション再生用
    if (state.found.length > 0) counter.classList.add("is-bump");
    $("btn-hint").disabled = state.found.length >= stage.hazards.length;
    renderFoundList();
  }

  function renderFoundList() {
    var list = $("found-list");
    list.innerHTML = "";
    // 見つけた順に表示し、残りは「？」
    var ordered = state.found.map(findHazard);
    for (var i = 0; i < stage.hazards.length; i++) {
      var li = document.createElement("li");
      var h = ordered[i];
      if (h) {
        li.className = "found-chip is-found";
        li.innerHTML =
          '<button type="button"><span class="chip-icon" aria-hidden="true">' + h.icon +
          '</span><span class="chip-text">' + escapeHtml(h.short) + "</span></button>";
        li.querySelector("button").addEventListener("click", openModal.bind(null, h));
      } else {
        li.className = "found-chip";
        li.innerHTML = '<span class="chip-icon" aria-hidden="true">？</span><span class="chip-text">まだ見つけていない</span>';
      }
      list.appendChild(li);
    }
  }

  function findHazard(id) {
    for (var i = 0; i < stage.hazards.length; i++) {
      if (stage.hazards[i].id === id) return stage.hazards[i];
    }
    return null;
  }

  function isFound(h) {
    return state.found.indexOf(h.id) !== -1;
  }

  // ---------- タップ判定 ----------
  function onSceneTap(ev) {
    if (!modal.hidden) return;
    var rect = scene.getBoundingClientRect();
    var px = ((ev.clientX - rect.left) / rect.width) * 100;
    var py = ((ev.clientY - rect.top) / rect.height) * 100;
    var tolX = (TAP_TOLERANCE_PX / rect.width) * 100;
    var tolY = (TAP_TOLERANCE_PX / rect.height) * 100;

    // 当たっている危険のうち「中心にいちばん近い」ものを採用（重なり対策）
    var hit = null;
    var hitScore = Infinity;
    stage.hazards.forEach(function (h) {
      var a = areaOf(h);
      if (!a) return;
      if (px >= a.x - tolX && px <= a.x + a.w + tolX && py >= a.y - tolY && py <= a.y + a.h + tolY) {
        var inside = px >= a.x && px <= a.x + a.w && py >= a.y && py <= a.y + a.h;
        var score = (inside ? 0 : 1000) + a.w * a.h;
        if (score < hitScore) {
          hit = h;
          hitScore = score;
        }
      }
    });

    if (!hit) {
      showMiss(px, py);
      return;
    }
    if (isFound(hit)) {
      showToast(ALREADY_MESSAGE, "info");
      openModal(hit);
      return;
    }
    discover(hit);
  }

  function discover(h) {
    state.found.push(h.id);
    clearHintRing();
    hideToast();
    renderMarks(h.id);
    updateHud();
    playSound("hit");
    if (navigator.vibrate) navigator.vibrate(40);
    if (state.found.length >= stage.hazards.length) state.finishedAt = Date.now();
    // 発見マークのアニメーションを少し見せてからモーダル表示
    setTimeout(function () { openModal(h); }, 550);
  }

  function showMiss(px, py) {
    var m = document.createElement("div");
    m.className = "miss-mark";
    m.style.left = px + "%";
    m.style.top = py + "%";
    m.setAttribute("aria-hidden", "true");
    layer.appendChild(m);
    setTimeout(function () { m.remove(); }, 900);
    showToast(MISS_MESSAGES[Math.floor(Math.random() * MISS_MESSAGES.length)], "miss");
    playSound("miss");
  }

  // ---------- 発見マーク ----------
  function renderMarks(newId) {
    Array.prototype.slice.call(layer.querySelectorAll(".found-mark")).forEach(function (el) { el.remove(); });
    state.found.forEach(function (id, idx) {
      var h = findHazard(id);
      var a = areaOf(h);
      if (!a) return;
      var mark = document.createElement("div");
      mark.className = "found-mark" + (id === newId ? " is-new" : "");
      mark.style.left = (a.mx != null ? a.mx : a.x + a.w / 2) + "%";
      mark.style.top = (a.my != null ? a.my : a.y + a.h / 2) + "%";
      mark.innerHTML = '<span class="found-ring"></span><span class="found-num">' + (idx + 1) + "</span>";
      mark.setAttribute("aria-hidden", "true");
      layer.appendChild(mark);
    });
  }

  // ---------- ヒント ----------
  var hintTimer = null;

  function showHint() {
    var remaining = stage.hazards.filter(function (h) { return !isFound(h) && areaOf(h); });
    if (!remaining.length) return;
    var h = remaining[Math.floor(Math.random() * remaining.length)];
    var a = areaOf(h);
    state.hintsUsed++;
    clearHintRing();
    var ring = document.createElement("div");
    ring.className = "hint-ring";
    // 正確な場所ではなく「このあたり」がわかる程度に大きめの円を出す
    var cx = a.x + a.w / 2;
    var cy = a.y + a.h / 2;
    var size = Math.max(a.w, a.h * (scene.clientHeight / scene.clientWidth)) * 1.25;
    ring.style.left = cx + "%";
    ring.style.top = cy + "%";
    ring.style.width = size + "%";
    ring.setAttribute("aria-hidden", "true");
    layer.appendChild(ring);
    showToast("💡 ヒント：" + h.hint, "hint", 5200);
    playSound("hint");
    hintTimer = setTimeout(clearHintRing, 5200);
  }

  function clearHintRing() {
    clearTimeout(hintTimer);
    Array.prototype.slice.call(layer.querySelectorAll(".hint-ring")).forEach(function (el) { el.remove(); });
  }

  // ---------- トースト ----------
  var toastTimer = null;

  function showToast(text, type, ms) {
    clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.className = "toast is-show toast-" + (type || "info");
    toastTimer = setTimeout(hideToast, ms || 1800);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastEl.classList.remove("is-show");
  }

  // =========================================================
  // 解説モーダル
  // =========================================================
  function openModal(h) {
    lastFocus = document.activeElement;
    var no = state.found.indexOf(h.id) + 1;
    $("modal-no").textContent = no > 0 ? no + " / " + stage.hazards.length : "";
    $("modal-icon").textContent = h.icon;
    $("modal-title").textContent = h.title;
    $("modal-catch").textContent = h.found || "";
    $("modal-bousai").textContent = h.why.bousai;
    $("modal-kodomo").textContent = h.why.kodomo;
    var ul = $("modal-actions");
    ul.innerHTML = "";
    h.actions.forEach(function (t) {
      var li = document.createElement("li");
      li.textContent = t;
      ul.appendChild(li);
    });
    var allFound = state.found.length >= stage.hazards.length;
    $("btn-modal-close").textContent = allFound ? "🎉 けっかを見る" : "つぎをさがす";
    modal.hidden = false;
    modal.querySelector(".modal-body").scrollTop = 0;
    document.body.classList.add("is-modal-open");
    requestAnimationFrame(function () {
      modal.classList.add("is-open");
      $("btn-modal-close").focus({ preventScroll: true });
    });
  }

  function closeModal() {
    if (modal.hidden) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
    document.body.classList.remove("is-modal-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    if (state.found.length >= stage.hazards.length && screens.game.classList.contains("is-active")) {
      setTimeout(showClear, 250);
    }
  }

  // =========================================================
  // クリア画面
  // =========================================================
  function showClear() {
    var sec = Math.max(1, Math.round(((state.finishedAt || Date.now()) - state.startedAt) / 1000));
    var min = Math.floor(sec / 60);
    var timeText = (min > 0 ? min + "分" : "") + (sec % 60) + "秒";
    $("clear-stats").innerHTML =
      '<span>⏱ クリアタイム <b>' + timeText + "</b></span>" +
      '<span>💡 ヒント <b>' + state.hintsUsed + "回</b></span>";

    var list = $("review-list");
    list.innerHTML = "";
    stage.hazards.forEach(function (h) {
      var li = document.createElement("li");
      li.className = "review-card";
      li.innerHTML =
        '<div class="review-head"><span class="review-icon" aria-hidden="true">' + h.icon + "</span>" +
        '<h3 class="review-title">' + escapeHtml(h.title) + "</h3></div>" +
        '<p class="review-why">' + escapeHtml(h.found || "") + "</p>" +
        '<p class="review-label">今日からできる対策</p>' +
        '<ul class="review-actions">' +
        h.actions.map(function (t, i) {
          var cid = "chk-" + h.id + "-" + i;
          return '<li><input type="checkbox" id="' + cid + '"><label for="' + cid + '">' + escapeHtml(t) + "</label></li>";
        }).join("") +
        "</ul>";
      list.appendChild(li);
    });

    showScreen("clear");
    playSound("clear");
    startConfetti();
  }

  // ---------- 紙吹雪 ----------
  var confettiRAF = null;

  function startConfetti() {
    var canvas = $("confetti");
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W, H;
    function resize() {
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    var colors = ["#F6A04D", "#F7A5B8", "#FFD36E", "#6FAE9F", "#8CC7E8", "#E9877A"];
    var pieces = [];
    for (var i = 0; i < 140; i++) {
      pieces.push({
        x: Math.random() * W,
        y: -20 - Math.random() * H,
        w: 6 + Math.random() * 8,
        h: 8 + Math.random() * 10,
        vy: 1.5 + Math.random() * 2.5,
        vx: -1 + Math.random() * 2,
        r: Math.random() * Math.PI,
        vr: -0.1 + Math.random() * 0.2,
        c: colors[i % colors.length],
      });
    }
    var start = performance.now();
    stopConfetti();
    function tick(now) {
      var elapsed = now - start;
      ctx.clearRect(0, 0, W, H);
      var alive = 0;
      pieces.forEach(function (p) {
        p.x += p.vx + Math.sin((now / 600) + p.r) * 0.6;
        p.y += p.vy;
        p.r += p.vr;
        if (p.y > H + 20) {
          if (elapsed < 3500) { p.y = -20; p.x = Math.random() * W; }
          else return;
        }
        alive++;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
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
  // 効果音（音声ファイル不要の WebAudio）
  // =========================================================
  var audioCtx = null;

  function unlockAudio() {
    if (audioCtx || !state.sound) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { audioCtx = new AC(); } catch (e) { audioCtx = null; }
  }

  function tone(freq, at, dur, type, vol) {
    var t0 = audioCtx.currentTime + at;
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.18, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function playSound(kind) {
    if (!state.sound) return;
    unlockAudio();
    if (!audioCtx) return;
    if (audioCtx.state === "suspended") audioCtx.resume();
    if (kind === "hit") {
      tone(784, 0, 0.18, "triangle");
      tone(1175, 0.12, 0.3, "triangle");
    } else if (kind === "miss") {
      tone(330, 0, 0.16, "sine", 0.1);
    } else if (kind === "hint") {
      tone(988, 0, 0.12, "sine", 0.1);
      tone(1319, 0.1, 0.2, "sine", 0.1);
    } else if (kind === "clear") {
      [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.13, 0.35, "triangle", 0.16); });
    }
  }

  function toggleSound() {
    state.sound = !state.sound;
    var b = $("btn-sound");
    b.textContent = state.sound ? "🔊" : "🔇";
    b.setAttribute("aria-pressed", state.sound ? "true" : "false");
    if (state.sound) playSound("hint");
  }

  // =========================================================
  // ユーティリティ・イベント登録
  // =========================================================
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // 画像の先読み
  stage.views.forEach(function (v) { var img = new Image(); img.src = v.image; });

  $("btn-start").addEventListener("click", startGame);
  $("btn-retry").addEventListener("click", startGame);
  $("btn-to-title").addEventListener("click", function () { showScreen("title"); });
  $("btn-back").addEventListener("click", function () {
    if (state.found.length === 0 || window.confirm("タイトルにもどりますか？（見つけた数はリセットされます）")) {
      hideToast();
      showScreen("title");
    }
  });
  $("btn-hint").addEventListener("click", showHint);
  $("btn-sound").addEventListener("click", toggleSound);
  scene.addEventListener("click", onSceneTap);

  Array.prototype.slice.call(modal.querySelectorAll("[data-close]")).forEach(function (el) {
    el.addEventListener("click", closeModal);
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") closeModal();
  });

  // デバッグ用：URL に ?debug を付けると当たり判定を表示
  if (/[?&]debug\b/.test(location.search)) {
    document.documentElement.classList.add("is-debug");
    var drawDebug = function () {
      Array.prototype.slice.call(layer.querySelectorAll(".debug-area")).forEach(function (el) { el.remove(); });
      stage.hazards.forEach(function (h) {
        var a = areaOf(h);
        if (!a) return;
        var d = document.createElement("div");
        d.className = "debug-area";
        d.style.cssText = "left:" + a.x + "%;top:" + a.y + "%;width:" + a.w + "%;height:" + a.h + "%";
        d.textContent = h.id;
        layer.appendChild(d);
      });
    };
    var origApply = applyView;
    applyView = function () { origApply(); drawDebug(); };
  }
})();
