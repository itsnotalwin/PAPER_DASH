/* Paper Dash service worker.
   The game shell uses stale-while-revalidate, so a deploy reaches players on
   their next visit. The Google Fonts files are kept in their own cache so the
   page keeps its look offline. Bump SHELL when the file list changes. */
var SHELL = 'paperdash-shell-v1';
var FONTS = 'paperdash-fonts-v1';
var ASSETS = ['./', './index.html', './manifest.json', './icon.svg'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(SHELL)
      .then(function (c) { return c.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('message', function (e) {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) {
          var old = k.indexOf('paperdash-') === 0 && k !== SHELL && k !== FONTS;
          return old ? caches.delete(k) : null;
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

function revalidate(req, cacheName) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var fresh = fetch(req).then(function (res) {
        /* fonts come from another origin, so their responses can be opaque */
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      });
      return hit ? { hit: hit, fresh: fresh } : fresh.then(function (res) { return { res: res }; });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  var isOwn = url.origin === self.location.origin;
  if (!isFont && !isOwn) return;

  e.respondWith(
    revalidate(req, isFont ? FONTS : SHELL)
      .then(function (r) {
        if (r.hit) { e.waitUntil(r.fresh.catch(function () {})); return r.hit; }
        return r.res;
      })
      .catch(function () {
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      })
  );
});
