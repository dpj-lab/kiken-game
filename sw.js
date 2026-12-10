/* =========================================================
 * オフライン対応（Service Worker）
 *
 *  一度ページを開くと、すべてのステージの画面・プログラム・Three.js を端末に保存し、
 *  会場の Wi-Fi が弱い・つながらないときでも遊べるようにする。
 *
 *  キャッシュの方針（CLAUDE.md 4章の ?v= の運用と食い違わないようにする）
 *   - HTML（ページ）           … ネットワーク優先。つながらないときだけ保存版を出す（更新がすぐ届く）
 *   - ?v= 付きの JS・CSS       … 保存版を優先（URL が変われば別物として取り直す）
 *   - Three.js（jsDelivr）      … 保存版を優先（バージョン固定のため変わらない）
 *   - Google Fonts              … 保存版を優先し、裏で更新（オフラインでも同じ書体で表示）
 *   - そのほかの同じサイトの物  … 保存版を出しつつ、裏で更新
 *
 *  【更新のしかた】ファイルを変えたら `node tools/update-sw.mjs` を実行する。
 *    下の PRECACHE（保存するファイルの一覧）と VERSION（内容のハッシュ）が自動で書き換わり、
 *    利用者の端末では次に開いたときに新しい内容へ入れ替わる。
 *    （自動テスト tests/e2e/pwa.mjs が、一覧が最新かどうかを確認する）
 *
 *  【困ったとき】URL に ?sw=0 を付けて開くと、この端末の保存内容を消して登録を解除する。
 * ========================================================= */
/* PRECACHE:START（tools/update-sw.mjs が書き換える。手で直さない） */
const VERSION = "cb2d6bf1ee2c";
const PRECACHE = [
  "3d.html",
  "3d/audio3d.js?v=20261207",
  "3d/core/engine.js?v=20261207",
  "3d/core/flow.js?v=20261207",
  "3d/core/input.js?v=20261207",
  "3d/core/lock.js?v=20261207",
  "3d/core/ui.css?v=20261207",
  "3d/core/ui.js?v=20261207",
  "3d/game3d.js?v=20261207",
  "3d/hazards3d.js?v=20261207",
  "3d/hinan/config.js?v=20261207",
  "3d/hinan/data.js?v=20261207",
  "3d/hinan/game.js?v=20261207",
  "3d/hinan/textures.js?v=20261207",
  "3d/hinan/world.js?v=20261207",
  "3d/hoikushitsu/data.js?v=20261207",
  "3d/hoikushitsu/game.js?v=20261207",
  "3d/hoikushitsu/textures.js?v=20261207",
  "3d/hoikushitsu/world.js?v=20261207",
  "3d/icons.js?v=20261207",
  "3d/stages/index.js?v=20261207",
  "3d/textures.js?v=20261207",
  "3d/tsugakuro/data.js?v=20261207",
  "3d/tsugakuro/game.js?v=20261207",
  "3d/tsugakuro/textures.js?v=20261207",
  "3d/tsugakuro/world.js?v=20261207",
  "404.html",
  "about.html",
  "app.js?v=20261208",
  "assets/icons/apple-touch-icon.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-32.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/icon.svg",
  "assets/marks/arrow-down.png?v=20261210",
  "assets/marks/arrow.png?v=20261210",
  "assets/marks/chat.png?v=20261210",
  "assets/marks/check-gold.png?v=20261210",
  "assets/marks/check.png?v=20261210",
  "assets/marks/clock.png?v=20261210",
  "assets/marks/lock.png?v=20261210",
  "assets/marks/mail.png?v=20261210",
  "assets/marks/map.png?v=20261210",
  "assets/marks/menu.png?v=20261210",
  "assets/marks/people.png?v=20261210",
  "assets/marks/shield.png?v=20261210",
  "assets/marks/stop.png?v=20261210",
  "assets/og/hinan.jpg",
  "assets/og/hoikushitsu.jpg",
  "assets/og/kiken2d.jpg",
  "assets/og/ouchi.jpg",
  "assets/og/tsugakuro.jpg",
  "assets/pwa/bcp72.webmanifest",
  "assets/pwa/hinan.webmanifest",
  "assets/pwa/hoikushitsu.webmanifest",
  "assets/pwa/kiken2d.webmanifest",
  "assets/pwa/ouchi.webmanifest",
  "assets/pwa/tsugakuro.webmanifest",
  "assets/vendor/qrcode.js?v=20261207",
  "bcp72.html",
  "company.html",
  "data/stages.js?v=20261208",
  "guide.html",
  "hinan.html",
  "hoikushitsu.html",
  "index.html",
  "scene2d.js?v=20261208",
  "sim/bcp72/data.js?v=20261217",
  "sim/bcp72/model.js?v=20261217",
  "sim/bcp72/settings.js?v=20261217",
  "sim/bcp72/sim.js?v=20261217",
  "style.css?v=20261208",
  "terms.html",
  "tsugakuro.html",
  "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js",
];
/* PRECACHE:END */

const CACHE = "kiken-" + VERSION;
const FONT_CACHE = "kiken-fonts-v1";
const CDN = /^https:\/\/cdn\.jsdelivr\.net\/npm\/three@/;
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
const SCOPE = new URL("./", self.location).href;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const local = PRECACHE.filter((u) => !/^https?:/.test(u));
    const remote = PRECACHE.filter((u) => /^https?:/.test(u));
    // 同じサイトのファイルはすべてそろわないとオフラインで動かないので、1つでも失敗したら入れ替えない
    await cache.addAll(local.map((u) => new Request(new URL(u, SCOPE).href, { cache: "reload" })));
    // CDN は取れなくても入れ替える（開いたときに、あらためて保存される）
    await Promise.all(remote.map((u) => cache.add(new Request(u, { mode: "cors" })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter((k) => k.startsWith("kiken-") && k !== CACHE && k !== FONT_CACHE);
    if (old.length) {
      // 新しい版にない Three.js などは消さずに引き継ぐ（無駄な再取得を防ぐ）
      const cur = await caches.open(CACHE);
      for (const k of old) {
        const c = await caches.open(k);
        for (const req of await c.keys()) {
          if (CDN.test(req.url) && !(await cur.match(req))) {
            const res = await c.match(req);
            if (res) await cur.put(req, res);
          }
        }
        await caches.delete(k);
      }
    }
    await self.clients.claim();
  })());
});

/** ページの保存キー：?part= や ?code= を外し、フォルダの URL は index.html にそろえる */
function pageKey(url) {
  const u = new URL(url);
  u.search = "";
  u.hash = "";
  if (u.pathname.endsWith("/")) u.pathname += "index.html";
  return u.href;
}

/** 電波が弱く、この時間を過ぎても返事がないときは、保存版を先に出す（届いた新しい版は次回のために保存） */
const SLOW_MS = 4000;

async function fromNetworkFirst(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const key = pageKey(request.url);
  const net = fetch(request).then((res) => {
    if (res.ok && res.type === "basic" && !res.redirected) return cache.put(key, res.clone()).then(() => res);
    return res;
  });
  event.waitUntil(net.catch(() => {}));
  const fallback = async () => (await cache.match(key)) || (await cache.match(new URL("404.html", SCOPE).href));
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, SLOW_MS); }).then(async () => (await cache.match(key)) || net);
  try {
    return await Promise.race([net, slow]);
  } catch (e) {
    const hit = await fallback();
    if (hit) return hit;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function fromCacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(event, cacheName) {
  const { request } = event;
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const update = fetch(request).then((res) => {
    if (res.ok) return cache.put(request, res.clone()).then(() => res);
    return res;
  });
  if (hit) {
    event.waitUntil(update.catch(() => {}));
    return hit;
  }
  return update;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = request.url;

  if (url.startsWith(SCOPE)) {
    const path = new URL(url).pathname;
    if (request.mode === "navigate" || path.endsWith(".html") || path.endsWith("/")) {
      event.respondWith(fromNetworkFirst(event));
    } else if (/[?&]v=/.test(url)) {
      event.respondWith(fromCacheFirst(request, CACHE));
    } else {
      event.respondWith(staleWhileRevalidate(event, CACHE));
    }
    return;
  }
  if (CDN.test(url)) {
    event.respondWith(fromCacheFirst(request, CACHE));
    return;
  }
  if (FONTS.test(url)) {
    event.respondWith(url.includes("fonts.gstatic.com") ? fromCacheFirst(request, FONT_CACHE) : staleWhileRevalidate(event, FONT_CACHE));
  }
});

/** ページからの問い合わせ：オフラインの準備ができているか（講師用ガイドの表示に使う） */
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "status") return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    let ready = 0;
    for (const u of PRECACHE) if (await cache.match(/^https?:/.test(u) ? u : new URL(u, SCOPE).href)) ready++;
    event.source && event.source.postMessage({ type: "status", version: VERSION, ready, total: PRECACHE.length });
  })());
});
