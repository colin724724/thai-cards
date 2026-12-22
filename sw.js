/* 啪萨泰词卡 Service Worker（build.py 按内容哈希生成，勿手改） */
const CACHE = "thai-cards-0a7eee903f";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./favicon.svg", "./favicon-32.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== "thai-cards-audio").map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("index.html");
  const isBundle = url.pathname.indexOf("/audio/") >= 0 && url.pathname.endsWith(".json");
  if (isHtml || isBundle) {
    /* 单文件应用：HTML 即词库；音频按课独立包。二者均联网网络优先，cache:no-cache 强制协商
       （变更即取新版，未变 304 秒回），避免 GitHub Pages max-age=600 + 缓存优先致旧版滞留；离线回退缓存。 */
    e.respondWith(
      fetch(req, {cache: "no-cache"}).then(res => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then(c => {
            if (isHtml) { c.put("./index.html", res.clone()); c.put("./", clone); }
            else { c.put(req, clone); }
          });
        }
        return res;
      }).catch(() => caches.match(req).then(hit => hit || (isHtml ? caches.match("./index.html") : undefined)))
    );
    return;
  }
  e.respondWith(caches.match(req).then(hit => {
    if (hit) {
      // 命中缓存立即返回，联网时后台静默更新（no-cache 强制协商，防止回填过期内容）
      fetch(req, {cache: "no-cache"}).then(res => {
        if (res.ok) caches.open(CACHE).then(c => c.put(req, res.clone()));
      }).catch(() => {});
      return hit;
    }
    return fetch(req).catch(() => undefined);
  }));
});
