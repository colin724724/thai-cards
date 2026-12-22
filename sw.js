/* 啪萨泰词卡 Service Worker（build.py 按内容哈希生成，勿手改） */
const CACHE = "thai-cards-23f6476cec";
const AUDIO_CACHE = "thai-cards-audio";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./favicon.svg", "./favicon-32.png"];
self.addEventListener("install", e => {
  /* 强制 no-cache 预缓存，避免 GitHub Pages max-age=600 把旧 HTTP 缓存灌入新版 SW */
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS.map(u => new Request(u, {cache: "no-cache"}))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== AUDIO_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("index.html");
  const isBundle = url.pathname.indexOf("/audio/") >= 0 && url.pathname.endsWith(".json");
  if (isHtml || isBundle) {
    /* 单文件应用：HTML 即词库；音频按课独立包（统一归入 AUDIO_CACHE，跨版本复用不重复占额）。
       联网网络优先 + cache:no-cache 强制协商；若本地已有缓存，弱网超限时先回退缓存秒开，网络在后台继续更新。 */
    const targetCache = isBundle ? AUDIO_CACHE : CACHE;
    const netPromise = fetch(req, {cache: "no-cache"}).then(res => {
      if (!res.ok) throw new Error("http " + res.status);
      /* 必须在返回 res 之前同步 clone，否则响应体被消费后再 clone 会静默抛错 */
      const c1 = res.clone();
      const c2 = isHtml ? res.clone() : null;
      const putJob = caches.open(targetCache).then(c => {
        if (isHtml) return Promise.all([c.put("./index.html", c1), c.put("./", c2)]);
        return c.put(req, c1);
      }).catch(() => {});
      e.waitUntil(putJob);
      return res;
    });
    const fallback = () => caches.match(req).then(hit => hit || (isHtml ? caches.match("./index.html") : undefined));
    const timeoutMs = isHtml ? 3500 : 6000;
    e.respondWith(
      fallback().then(cached => {
        if (!cached) return netPromise;
        return new Promise((resolve, reject) => {
          let settled = false;
          const timer = setTimeout(() => { if (!settled) { settled = true; resolve(cached); } }, timeoutMs);
          netPromise.then(res => {
            clearTimeout(timer);
            if (!settled) { settled = true; resolve(res); }
          }).catch(() => {
            clearTimeout(timer);
            if (!settled) { settled = true; resolve(cached); }
          });
        });
      })
    );
    return;
  }
  e.respondWith(caches.match(req).then(hit => {
    if (hit) {
      // 命中缓存立即返回，联网时后台静默更新（no-cache 强制协商，防止回填过期内容）
      e.waitUntil(
        fetch(req, {cache: "no-cache"}).then(res => {
          if (!res.ok) return;
          const copy = res.clone();
          return caches.open(CACHE).then(c => c.put(req, copy));
        }).catch(() => {})
      );
      return hit;
    }
    return fetch(req).catch(() => undefined);
  }));
});
