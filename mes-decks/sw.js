// L'appli du téléphone, gardée par le navigateur : elle s'ouvre sans réseau. Chaque version publiée a son propre cache
// (VERSION, écrit par telephone_site.py) : la nouvelle remplace l'ancienne au lancement suivant.
const VERSION = "atelier-ad155f4f44ef";
const FICHIERS = ["./", "app.js?v=a2aa0cd424", "style.css?v=c70dff2c53", "moteur.js?v=f96f6e60b7", "pages.js?v=cb61e9087f", "partage.js?v=4ac08ce9e6", "telephone.js?v=9a248ac05d", "cartes.js?v=024139a716", "manifest.webmanifest", "jouer/", "jouer-appli.js", "partage/jouer.js", "partage/jouer.css", "icone-192.png", "icone-512.png", "icone-masque-512.png", "icone-180.png"];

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
