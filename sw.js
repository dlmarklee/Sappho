// Sappho service worker: 설치형 앱으로 동작하고, 새 편지 알림을 띄워요.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// 오프라인일 때 첫 화면만이라도 열리게 (그 밖의 요청은 그대로 네트워크로)
const SHELL = 'sappho-shell-v1';
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return;
  const shell = new URL('./', self.registration.scope).href, path = r.url.split('#')[0].split('?')[0];
  const isShell = path === shell || path === shell + 'index.html'; // 링크 편지(letter.html)는 첫 화면 캐시에 넣지 않아요
  e.respondWith(fetch(r).then(res => { if (isShell && res.ok) { const c = res.clone(); caches.open(SHELL).then(x => x.put('./', c)); } return res; })
    .catch(() => isShell ? caches.match('./') : Response.error()));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Sappho', {
    body: d.body || '새 편지가 도착했어요',
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    tag: d.tag || 'sappho',
    renotify: true,
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { await c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  })());
});
