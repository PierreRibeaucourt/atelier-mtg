// L'appli du téléphone, gardée par le navigateur : elle s'ouvre sans réseau. Chaque version publiée a son propre cache
// (VERSION, écrit par telephone_site.py) : la nouvelle remplace l'ancienne au lancement suivant.
const VERSION = "atelier-5a54b2525c46";
const FICHIERS = ["./", "app.js?v=57f6279da0", "style.css?v=6cb5557223", "moteur.js?v=82dd53cd1b", "pages.js?v=9316dbea74", "partage.js?v=5df6a42e2f", "telephone.js?v=d4a6a8ea40", "cartes.js?v=6dd11f3cd1", "manifest.webmanifest", "jouer/", "jouer-appli.js", "partage/jouer.js", "partage/jouer.css", "icone-192.png", "icone-512.png", "icone-masque-512.png", "icone-180.png"];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// les fichiers de l'appli : d'abord ceux gardés (ouverture immédiate) ; la page elle-même : le réseau d'abord, pour
// trouver une nouvelle version. Le reste (GitHub, Scryfall, images) passe sans s'arrêter ici.
self.addEventListener("fetch", (ev) => {
  const u = new URL(ev.request.url);
  if (ev.request.method !== "GET" || u.origin !== location.origin) return;
  if (ev.request.mode === "navigate") {
    ev.respondWith(fetch(ev.request).catch(() => caches.match("./", { ignoreSearch: true })));
    return;
  }
  ev.respondWith(caches.match(ev.request).then((r) => r || fetch(ev.request)));
});
