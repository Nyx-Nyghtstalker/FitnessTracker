// Offline support: cache every app file on install, serve from cache first.
// To ship an update: bump CACHE_VERSION (and js/version.js). The phone picks up
// the new sw.js next time the app is opened online, then shows "New version ready".
const CACHE_VERSION = '1.1.1';
const CACHE = `fitness-${CACHE_VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/body.js',
  './js/body-ui.js',
  './js/calendar.js',
  './js/chart.js',
  './js/checkin.js',
  './js/custom-recipes.js',
  './js/dates.js',
  './js/device.js',
  './js/meals.js',
  './js/meals-ui.js',
  './js/photos.js',
  './js/dom.js',
  './js/recipe-edit-ui.js',
  './js/recipe-nutrition.js',
  './js/recipes.js',
  './js/routines.js',
  './js/session-ui.js',
  './js/storage.js',
  './js/summary.js',
  './js/sync.js',
  './js/timer.js',
  './js/today.js',
  './js/train-ui.js',
  './js/version.js',
  './js/voices.js',
  './js/workout-plan.js',
  './js/workouts.js',
  './icons/icon-32.png',
  './icons/icon-120.png',
  './icons/icon-152.png',
  './icons/icon-167.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './recipe-prompt.txt',
];

// The app shell answers page loads of the app itself only. Any other page (the
// recipe prompt, v1.1) is served as the file it is: before v1.1 every page load
// got the app shell, so the old guide link opened an empty app screen.
const isAppPage = (url) => {
  const scope = new URL(self.registration.scope);
  const path = url.pathname;
  return path === scope.pathname || path === `${scope.pathname}index.html`;
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('fitness-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate' && isAppPage(new URL(req.url))) {
    // Any page load gets the app shell, online or not.
    event.respondWith(caches.match('./index.html').then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
