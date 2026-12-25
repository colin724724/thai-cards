/* 啪萨泰词卡 Service Worker（build.py 按内容哈希生成，勿手改） */
const CACHE = "thai-cards-d302d88ea9";
const AUDIO_CACHE = "thai-cards-audio";
const AUDIO_URLS = ["audio/a7b2ef098d.json", "audio/85b70faf8d.json", "audio/e435994725.json", "audio/59eb5e64c7.json", "audio/5620c2449e.json"];
const AUDIO_MIGRATE = {"audio/l0.json": "audio/e435994725.json", "audio/l1.json": "audio/59eb5e64c7.json"};
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./favicon.svg", "./favicon-32.png"];
self.addEventListener("install", e => {
  /* 强制 no-cache 预缓存，避免 GitHub Pages max-age=600 把旧 HTTP 缓存灌入新版 SW */
  /* H2: install 确定性 60s 超时——任一资产挂起则 abort→addAll reject→install 失败→redundant，
     旧 SW 继续服务＋更新队列 60s 内必释放（WebKit 对 pending waitUntil 无明确时限，不可依赖浏览器超时）。
     no-cache invariant 语义不变（每请求仍 cache:"no-cache"）。 */
  e.waitUntil(
    caches.open(CACHE)
      .then(c => {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 60000);
        return c.addAll(ASSETS.map(u => new Request(u, {cache: "no-cache", signal: ctl.signal})))
          .finally(() => clearTimeout(t));
      })
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== AUDIO_CACHE).map(k => caches.delete(k))))
    /* 音频包键治理：旧序号键按迁移表搬到课名哈希键（保老用户离线音频）；不在当前清单的孤儿键清掉。
       整块容错：配额满/单条缓存损坏等异常绝不拖垮 clients.claim()（新 SW 激活优先） */
    .then(() => caches.open(AUDIO_CACHE).then(ac => ac.keys().then(reqs => Promise.all(reqs.map(req => {
      const p = new URL(req.url).pathname;
      const rel = p.slice(p.indexOf("/audio/") + 1);
      if (AUDIO_MIGRATE[rel]) {
        const dst = AUDIO_MIGRATE[rel];
        return ac.match(dst).then(hit => hit ? null : ac.match(req).then(res => res ? ac.put(dst, res) : null))
          .then(() => ac.delete(req));
      }
      if (AUDIO_URLS.indexOf(rel) < 0) return ac.delete(req);
      return null;
    })))).catch(() => {}))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  const isHtml = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("index.html");
  const isBundle = url.pathname.indexOf("/audio/") >= 0 && url.pathname.endsWith(".json");
  if (isHtml) {
    /* HTML 缓存优先秒开：本地有缓存立即返回（首帧加载屏即绘，冷启动不黑屏），网络在后台 no-cache 协商回填。
       版本更新由 sw.js 哈希变化→新 SW→controllerchange 自动重载驱动（head 独立注册，主脚本死也存活），
       与 HTML 缓存策略解耦，故不会滞留旧版；离线时直接回缓存，保证一次联网后全离线。 */
    const net = fetch(req, {cache: "no-cache"}).then(res => {
      if (!res.ok) throw new Error("http " + res.status);
      /* 必须在返回 res 之前同步 clone，否则响应体被消费后再 clone 会静默抛错 */
      const c1 = res.clone(), c2 = res.clone();
      return caches.open(CACHE).then(c => Promise.all([c.put("./index.html", c1), c.put("./", c2)])).then(() => res);
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith(
      caches.match(req).then(hit => hit || caches.match("./index.html")).then(cached => cached || net)
    );
    return;
  }
  if (isBundle) {
    /* 音频包：联网网络优先 + no-cache 协商；有缓存时弱网超限先回缓存秒开，网络后台继续更新。统一归入 AUDIO_CACHE 跨版本复用。 */
    const netPromise = fetch(req, {cache: "no-cache"}).then(res => {
      if (!res.ok) throw new Error("http " + res.status);
      const c1 = res.clone();
      const putJob = caches.open(AUDIO_CACHE).then(c => c.put(req, c1)).catch(() => {});
      e.waitUntil(putJob);
      return res;
    });
    e.respondWith(
      caches.match(req).then(cached => {
        if (!cached) return netPromise;
        return new Promise((resolve) => {
          let settled = false;
          const timer = setTimeout(() => { if (!settled) { settled = true; resolve(cached); } }, 6000);
          netPromise.then(res => { clearTimeout(timer); if (!settled) { settled = true; resolve(res); } })
            .catch(() => { clearTimeout(timer); if (!settled) { settled = true; resolve(cached); } });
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
