// Opens GitLift offline. Only the app's own public files are stored.
// Provider requests, sign-in requests and anything with a query string are never cached.
const CACHE = "gitlift-shell-1";
const home = new URL("./", self.location.href).href;
const files = ["lift.svg", "lift-solid.svg", "apple-touch-icon.png", "site.webmanifest"].map(
  (name) => new URL(name, home).href,
);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([home, ...files].map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith("gitlift-shell-") && name !== CACHE)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// The network goes first, so a new release shows up on the next visit.
async function fresh(event, key, keep) {
  const cache = await caches.open(CACHE);
  const network = fetch(event.request).then(async (response) => {
    if (keep && response.ok && !response.redirected) await cache.put(key, response.clone());
    return response;
  });
  event.waitUntil(network.catch(() => undefined));
  const saved = await cache.match(key);
  if (!saved) return network;
  const slow = new Promise((resolve) => setTimeout(() => resolve(saved), 4000));
  return Promise.race([
    network.then((response) => (response.status >= 500 ? saved : response)).catch(() => saved),
    slow,
  ]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const key = url.origin + url.pathname;
  if (request.mode === "navigate" && (key === home || key === home + "index.html"))
    event.respondWith(fresh(event, home, !url.search));
  else if (!url.search && files.includes(key)) event.respondWith(fresh(event, key, true));
});
