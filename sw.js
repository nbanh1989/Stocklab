/* Service worker của Stock Lab (bản điện thoại cài như app).
 * - Ưu tiên mạng: luôn lấy mã mới nhất, chỉ dùng bản lưu khi mất mạng (mở được khung ứng dụng).
 * - Không lưu dữ liệu giá (API ở máy chủ khác không đi qua đây).
 * - Hiện thông báo hệ thống (iPhone cần cách này) và mở lại ứng dụng khi bấm vào thông báo. */
const CACHE = 'stocklab-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/proxy') || u.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request, { cache: 'no-store' });
      if (r.ok) { const c = await caches.open(CACHE); c.put(e.request, r.clone()); }
      return r;
    } catch (err) {
      const hit = await caches.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('mobile.html');
  })());
});
