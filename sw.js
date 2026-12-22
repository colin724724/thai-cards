/* 啪萨泰词卡 Service Worker（build.py 按内容哈希生成，勿手改） */
const CACHE = "thai-cards-9ecf3f645b";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./favicon.svg", "./favicon-32.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("index.html");
  if (isHtml) {
    /* 单文件应用：HTML 即全部词库+音频。联网网络优先，cache:no-cache 强制向服务器协商
       （变更即取新版，未变 304 秒回），避免 GitHub Pages max-age=600 + 缓存优先导致旧版滞留；离线回退缓存。 */
    e.respondWith(
      fetch(req, {cache: "no-cache"}).then(res => {
        if (res.ok) {
          const a = res.clone(), b = res.clone();
          caches.open(CACHE).then(c => { c.put("./index.html", a); c.put("./", b); });
        }
        return res;
      }).catch(() => caches.match(req).then(hit => hit || caches.match("./index.html")))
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
