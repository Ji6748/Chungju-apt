/* 청주 아파트 매물 - 서비스 워커
   앱 껍데기는 캐시해서 오프라인에서도 열리고,
   data.json은 항상 네트워크를 먼저 확인해 최신 매물을 보여줍니다.
   index.html/styles.css/app.js를 고치면 CACHE 이름의 버전을 올려 주세요. */
const CACHE = 'cj-apt-v1.1.0';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(SHELL.map((url) => cache.add(url)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith('/data.json')) {
    event.respondWith(networkFirst(request, './data.json'));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }
  event.respondWith(cacheFirst(request));
});

async function networkFirst(request, cacheUrl) {
  const cache = await caches.open(CACHE);
  const key = new Request(new URL(cacheUrl || request.url, self.location).href);
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok) await cache.put(key, response.clone());
    return response;
  } catch (error) {
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    if (cacheUrl !== request.url) {
      const fallback = await cache.match(new Request(new URL(cacheUrl, self.location).href));
      if (fallback) return fallback;
    }
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
  }
  return response;
}
