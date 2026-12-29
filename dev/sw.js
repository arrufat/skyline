// The page's own files from the network, else the last copy, so the installed app opens offline on its last forecasts
// (kept in local storage). Other sites' answers pass untouched.
// Scoped per registration path so /app/ and /dev/ on the same origin don't share or prune each other's cache.
const CACHE = 'skyline-page:' + new URL(self.registration.scope).pathname;
// A copy no visit has fetched for this long is an older build's.
const UNUSED_MS = 30 * 24 * 60 * 60 * 1000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => event.waitUntil(
    // The cache's name before it was per path.
    Promise.all([caches.delete('skyline-page'), self.clients.claim()]),
));

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET' || request.headers.has('range') || !request.url.startsWith(self.registration.scope)) return;
    // Every address of the page (a shared place's included) is the one page.
    const navigation = request.mode === 'navigate';
    const key = navigation ? self.registration.scope : request.url;
    event.respondWith(fromNetwork(request, key, navigation, event));
});

async function fromNetwork(request, key, navigation, event) {
    try {
        const answer = await fetch(request);
        if (answer.status === 200) {
            const copy = answer.clone();
            event.waitUntil(keep(key, copy).then(() => (navigation ? prune() : undefined)));
        }
        return answer;
    } catch (error) {
        const copy = await caches.match(key, { cacheName: CACHE });
        if (copy) return copy;
        throw error;
    }
}

async function keep(key, answer) {
    const headers = new Headers(answer.headers);
    headers.set('x-skyline-kept', String(Date.now()));
    const body = await answer.blob();
    const cache = await caches.open(CACHE);
    await cache.put(key, new Response(body, { status: answer.status, statusText: answer.statusText, headers }));
}

async function prune() {
    const cache = await caches.open(CACHE);
    const now = Date.now();
    for (const request of await cache.keys()) {
        const copy = await cache.match(request);
        const kept = Number(copy?.headers.get('x-skyline-kept'));
        if (!kept || now - kept > UNUSED_MS) await cache.delete(request);
    }
}
