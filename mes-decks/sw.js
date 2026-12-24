// L'appli du téléphone, gardée par le navigateur : elle s'ouvre sans réseau. Chaque version publiée a son propre cache
// (VERSION, écrit par telephone_site.py) : la nouvelle remplace l'ancienne au lancement suivant.
const VERSION = "atelier-4c9314241014";
const FICHIERS = ["./", "app.js?v=3b36683719", "style.css?v=072324126d", "moteur.js?v=961ce0d4cd", "pages.js?v=82ee3c4e88", "partage.js?v=5111c8a3e0", "telephone.js?v=6ae01c7bd2", "cartes.js?v=e807d43e1e", "manifest.webmanifest", "jouer/", "jouer-appli.js", "partage/jouer.js", "partage/jouer.css", "icone-192.png", "icone-512.png", "icone-masque-512.png", "icone-180.png"];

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
