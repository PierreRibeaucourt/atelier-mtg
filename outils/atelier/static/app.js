// Atelier MTG — interface (JavaScript simple, sans compilation)
"use strict";

// ------------------------------------------------------------------ outils
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const enc = encodeURIComponent;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sansAccent = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const vue = $("#vue");
const etat = { decks: [], deck: null, filtre: "" };
// page partagée (atelier-mtg.com/decks/…, écrite par le serveur des comptes) : les réponses de l'API sont figées dans donnees.js,
// et tout ce qui modifie (classe « ecrit »), la recherche et la discussion sont masqués
// les images des cartes : notre copie (outils/serveur/cartes.py › IMAGES ; img.php prend chez Scryfall celle qui manque),
// au même chemin que chez Scryfall. Les données en gardent l'adresse Scryfall (fiches du PC, pages des decks, articles) :
// remplacée ici, avant tout affichage, dans les réponses de l'API et les données des pages publiques
const IMAGES_ATELIER = "https://atelier-mtg.com/img/";
const IMAGES_SCRYFALL = "https://cards.scryfall.io/";
function imagesAtelier(v) {
  if (typeof v === "string") return v.includes(IMAGES_SCRYFALL) ? v.replaceAll(IMAGES_SCRYFALL, IMAGES_ATELIER) : v;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = imagesAtelier(v[i]); return v; }
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) for (const k in v) v[k] = imagesAtelier(v[k]);
  return v;
}
// une page du site (classe « partage », écrite par le serveur) arrivée sans ses données : elle reste telle qu'elle est
// écrite, son texte et son titre, plutôt que d'y ouvrir l'Atelier du PC (Google l'a vue ainsi : « Mes decks », vide)
if (!window.PARTAGE && !window.TELEPHONE && document.documentElement.classList.contains("partage"))
  throw new Error("Atelier MTG : les données de la page manquent");
const PARTAGE = imagesAtelier(window.PARTAGE || null);
if (PARTAGE) document.documentElement.classList.add("partage");
// appli du téléphone (static/telephone/telephone.js) : les données viennent de la sauvegarde en ligne, préparées par le
// PC ; la discussion, la simulation et la recherche restent sur le PC
const TELEPHONE = window.TELEPHONE || null;
const PC = !PARTAGE && !TELEPHONE;              // l'Atelier du PC : serveur Python, tâches en fond, mises à jour
// l'appli sur un grand écran à la souris (telephone_site.py › habillage) : la barre du PC, sans les onglets du bas
const ECRAN_TELEPHONE = !!TELEPHONE && !document.documentElement.classList.contains("ordinateur");
// où sont les decks : sur le PC, le téléphone, ou dans le navigateur (l'appli sur un ordinateur)
const CET_APPAREIL = !TELEPHONE ? "ce PC" : ECRAN_TELEPHONE ? "ce téléphone" : "ce navigateur", AUTRE_APPAREIL = "un autre appareil";
const SUR_CET_APPAREIL = (TELEPHONE && !ECRAN_TELEPHONE ? "dans " : "sur ") + CET_APPAREIL;
// partager un deck (page sur atelier-mtg.com) : depuis le PC (partage.py) ou l'appli (partage.js)
const PARTAGEABLE = PC || !!TELEPHONE;
// le PC et le téléphone ont les mêmes droits sur les decks ; ce qui demande la puissance du PC reste visible sur le
// téléphone (data-pc="…") et dit où le faire
const SUR_PC = {
  simulation: "Les simulations tournent sur le PC : lance-les depuis l'Atelier de ton PC. Leurs résultats arrivent ensuite ici.",
  claude: "La discussion avec Claude se fait sur le PC : elle passe par Claude Code, installé sur ton PC.",
  synergies: "La recherche des synergies par Claude se lance sur le PC.",
  jouer: "La table de jeu s'ouvre sur le PC : elle se joue à la souris.",
};
// l'appli en ligne : Claude et les synergies passent par le module Claude, l'Atelier d'un PC Windows associé
// au compte (vueModule). Cette fenêtre est le seul endroit où l'on propose de le télécharger.
const MODULE_CLAUDE = "https://github.com/PierreRibeaucourt/atelier-mtg/releases/latest/download/Atelier-MTG-Windows.exe";
const CLAUDE_CODE = "https://code.claude.com/docs/fr/setup";
// « Masquer » Claude (Options) : sur cet appareil, aucun bouton Claude ; sur téléphone, jamais (le module est
// sur un PC). Classe sans-claude, posée avant l'affichage par telephone_site.py › habillage.
const claudeMasque = () => { if (ECRAN_TELEPHONE) return true; try { return localStorage.getItem("atelier-claude") === "non"; } catch (_) { return false; } };
function masquerClaude(oui) {
  try { if (oui) localStorage.setItem("atelier-claude", "non"); else localStorage.removeItem("atelier-claude"); } catch (_) {}
  document.documentElement.classList.toggle("sans-claude", claudeMasque());
}
if (TELEPHONE) document.documentElement.classList.toggle("sans-claude", claudeMasque());
// en ligne, connecté : les réglages sont dans « Mon compte » (le rond en haut à droite), plus d'Options à part ; d'avant
// les comptes (sans rond) et dans l'Atelier du PC, les Options restent. La connexion ne recharge pas la page : lu à chaque fois
const reglagesEnCompte = () => !!TELEPHONE && document.documentElement.classList.contains("connecte");
async function surPC(quoi) {
  if (!(TELEPHONE && TELEPHONE.local)) return ouvrirModale(`<h2>Sur le PC</h2>
    <p>${esc(SUR_PC[quoi] || "Ça se fait sur le PC.")}</p>`);
  // ce navigateur a déjà joint le module : il est installé sur ce PC, le lien atelier-mtg:// le lance ; sinon, le télécharger
  const vu = TELEPHONE.moduleVu();
  ouvrirModale(`<h2>Module Claude</h2>
    <p>${vu ? "Le module Claude de ce PC ne répond pas : lance l'Atelier." : "Claude répond depuis ton PC Windows : le module Claude relie ce site à ton PC."}</p>
    <p>Il faut aussi Claude Code sur ce PC, avec un abonnement Claude Pro ou plus.</p>${vu ? "" : `
    <p class="muet petit">Si Windows le bloque : « Informations complémentaires », puis « Exécuter quand même ».</p>`}
    <p class="muet petit">Sans abonnement Claude, tu peux masquer tout ce qui concerne Claude dans ${reglagesEnCompte() ? "Mon compte" : "les Options"}.</p>
    <div class="boutons">${vu ? `<a class="btn btn-accent" id="mc-lancer" href="atelier-mtg://lancer">${ico("lancer")}Lancer l'Atelier</a>`
      : `<a class="btn btn-accent" href="${MODULE_CLAUDE}">${ico("telecharger")}Télécharger le module</a>`}
      <a class="btn btn-discret" href="${reglagesEnCompte() ? "#/compte" : "#/options"}">Masquer Claude</a></div>`, (b) => {
    if ($("#mc-lancer", b)) $("#mc-lancer", b).addEventListener("click", () => attendreModule(quoi));
  });
}
// « Lancer l'Atelier » : le lien atelier-mtg:// le démarre ; on le cherche quelques secondes, puis on reprend la demande
async function attendreModule(quoi) {
  toast("Lancement de l'Atelier…", 3000);
  for (let i = 0; i < 20 && !TELEPHONE.pc; i++) { await attendre(2000); await TELEPHONE.chercherPc(); }
  if (!TELEPHONE.pc) return toast("L'Atelier ne répond pas.", 5000);
  if (!$("#modale").hidden) fermerModale();
  if (quoi === "claude") ouvrirChat();
}
// page partagée : à qui sont ces decks (le pseudo du compte qui publie)
// titre_accueil : la page d'accueil de l'Atelier (site_atelier.py), qui n'est le site de decks de personne
const MES_DECKS = PARTAGE && PARTAGE.titre_accueil || (PARTAGE && PARTAGE.auteur ? `Decks de ${PARTAGE.auteur}` : "Mes decks");
let versionAtelier = (PARTAGE && PARTAGE.version) || "";       // version.py ; dans l'Atelier, lue par verifierVersion()
// budget par carte (reglages.json, 5 € par défaut, 0 = pas d'alerte) : les cartes plus chères sont signalées
const REGLAGES = (PARTAGE && PARTAGE.reglages) || window.REGLAGES || {};
let BUDGET, BUDGET_TXT;                            // changés par la page Options sans recharger
function majBudget(b) {
  BUDGET = b == null ? 5 : b > 0 ? b : Infinity;
  BUDGET_TXT = String(BUDGET).replace(".", ",") + " €";
}
majBudget(REGLAGES.budget);

// préférences d'affichage gardées d'une visite à l'autre (si le navigateur le permet)
const PREF = {
  get(k, def) { try { return localStorage.getItem("pref-" + k) || def; } catch (_) { return def; } },
  set(k, v) { try { localStorage.setItem("pref-" + k, v); } catch (_) {} },
};

async function api(chemin, opts = {}) {
  return imagesAtelier(await apiBrut(chemin, opts));
}
async function apiBrut(chemin, opts = {}) {
  if (PARTAGE) return apiPartage(chemin, opts);
  if (TELEPHONE) return TELEPHONE.api(chemin, opts);
  const init = { ...opts, headers: { "Content-Type": "application/json" } };
  if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
  const r = await fetch(chemin, init);
  const type = r.headers.get("content-type") || "";
  const data = type.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw Object.assign(new Error((data && data.erreur) || data || r.statusText), { statut: r.status });
  return data;
}

// même clé que partage.py : chemin décodé, paramètres triés
function apiPartage(chemin, opts) {
  const u = new URL(chemin, "http://atelier");
  if (PARTAGE.page === "carte" && u.pathname === `/api/cartes/${PARTAGE.carte.slug}`) return structuredClone(PARTAGE.carte);
  if (PARTAGE.page === "carte" && u.pathname === "/api/combos/carte") return combosVisiteur(u.searchParams.get("nom") || "");
  if (BASE_WEB && BASE_WEB.routes[u.pathname]) return BASE_WEB.routes[u.pathname](u.searchParams, opts.method || "GET");
  if ((opts.method || "GET") !== "GET") throw new Error("Page en lecture seule.");
  const p = [...u.searchParams].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const cle = decodeURIComponent(u.pathname) + (p.length ? "?" + p.map(([k, v]) => `${k}=${v}`).join("&") : "");
  if (u.pathname.endsWith("/comparer") && PARTAGE.comparer) return comparerPartage(u.searchParams.get("a") || "", u.searchParams.get("b") || "");
  if (u.pathname === "/api/recherche-cartes" && PARTAGE.cartes) {          // comme l'Atelier : {deck: 4 noms au plus}
    const q = sansAccent((u.searchParams.get("q") || "").trim()), res = {};
    if (q.length >= 3) for (const [id, l] of Object.entries(PARTAGE.cartes)) {
      const t = l.filter(([en, fr]) => sansAccent(en).includes(q) || sansAccent(fr).includes(q)).map(([en]) => en);
      if (t.length) res[id] = [...t.slice(0, 4), ...(t.length > 4 ? [`et ${t.length - 4} autres`] : [])];
    }
    return res;
  }
  if (!(cle in PARTAGE.api)) throw new Error("Indisponible sur cette page.");
  return structuredClone(PARTAGE.api[cle]);
}

// atelier-mtg.com (site_atelier.py) : la vraie recherche de cartes, celle de l'appli du téléphone (cartes.js, dans un
// Worker), avec la base publiée sur le site de l'appli (base_telephone.py, ≈ 10 Mo), pour recherche/ et le champ du haut.
// Téléchargée au premier geste sur recherche/, ou quand on clique dans le champ du haut de la page d'accueil (pas pour qui
// ne fait que passer), puis gardée par le navigateur tant qu'elle ne change pas.
const BASE_WEB = PARTAGE && PARTAGE.base ? (() => {
  const etat = { prete: false, date: null, nb: 0, construction: { actif: false, etape: "", fait: 0, total: 0, unite: "octets", erreur: "" } };
  let travailleur = null, enCours = null, num = 0;
  const reponses = new Map();
  function message(f, a = [], transfert = []) {
    if (!travailleur) {
      travailleur = new Worker(PARTAGE.moteur);
      travailleur.onmessage = (ev) => {
        const r = reponses.get(ev.data.id);
        if (!r) return;
        reponses.delete(ev.data.id);
        if ("e" in ev.data) r.ko(new Error(ev.data.e)); else r.ok(ev.data.r);
      };
      travailleur.onerror = (ev) => { for (const r of reponses.values()) r.ko(new Error(ev.message || "La base de cartes ne répond pas.")); reponses.clear(); };
    }
    return new Promise((ok, ko) => { const id = ++num; reponses.set(id, { ok, ko }); travailleur.postMessage({ id, f, a }, transfert); });
  }
  const garde = async () => { try { return await caches.open("atelier-base"); } catch (_) { return null; } };
  async function telecharger(idx, cache) {
    const c = etat.construction;
    Object.assign(c, { etape: "Téléchargement", fait: 0, total: idx.taille });
    const r = await fetch(PARTAGE.base + idx.fichier);
    if (!r.ok) throw new Error(`La base de cartes ne répond pas (${r.status}).`);
    const lecteur = r.body.getReader(), morceaux = [];
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      morceaux.push(value);
      c.fait += value.length;
    }
    const blob = new Blob(morceaux);
    if (cache) {
      for (const k of await cache.keys()) await cache.delete(k).catch(() => {});
      await cache.put(idx.fichier, new Response(blob)).catch(() => {});
    }
    return blob.arrayBuffer();
  }
  // celle gardée par le navigateur si c'est encore la dernière (ou sans réseau), sinon la dernière
  function charger() {
    return enCours || (enCours = (async () => {
      const c = etat.construction;
      Object.assign(c, { actif: true, etape: "Connexion", fait: 0, total: 0, erreur: "" });
      const cache = await garde(), gardee = cache ? (await cache.keys())[0] : null;
      let idx = null, donnees = null;
      try { idx = await (await fetch(PARTAGE.base + "index.json", { cache: "no-store" })).json(); } catch (e) { if (!gardee) throw e; }
      if (gardee && (!idx || gardee.url.endsWith("/" + idx.fichier))) donnees = await (await cache.match(gardee)).arrayBuffer();
      else donnees = await telecharger(idx, cache);
      Object.assign(c, { etape: "Préparation", total: 0 });
      const r = await message("charger", [donnees], [donnees]);
      Object.assign(etat, { prete: true, date: r.date, nb: r.nb });
    })().catch((e) => {
      enCours = null;
      etat.construction.erreur = e instanceof TypeError ? "Pas de réseau : la base de cartes n'a pas pu arriver." : e.message;
      throw e;
    }).finally(() => Object.assign(etat.construction, { actif: false, etape: "" })));
  }
  const pret = () => {
    if (etat.prete) return;
    charger().catch(() => {});
    throw Object.assign(new Error("La base de cartes n'est pas encore prête."), { statut: 503 });
  };
  const demander = (f, ...a) => { pret(); return message(f, a); };
  if (location.protocol === "file:") { /* pas pendant le pré-rendu */ }
  else if (PARTAGE.page === "recherche") {
    garde().then((c) => c && c.keys()).then((k) => { if (k && k.length) charger().catch(() => {}); });
    const geste = () => { charger().catch(() => {}); for (const t of ["pointerdown", "keydown"]) removeEventListener(t, geste, true); };
    for (const t of ["pointerdown", "keydown"]) addEventListener(t, geste, true);
  } else document.getElementById("aller").addEventListener("focus", () => charger().catch(() => {}));      // page d'accueil
  return {
    routes: {
      "/api/recherche/base": (_, methode) => {                 // POST : « Relancer » après une erreur
        if (methode === "POST") etat.construction.erreur = "";
        if (!etat.prete && !enCours && !etat.construction.erreur) charger().catch(() => {});
        return structuredClone(etat);
      },
      "/api/recherche": async (q) => ({ ...(await demander("chercher", Object.fromEntries(q), {}, null)), base: structuredClone(etat) }),
      "/api/recherche/editions": () => demander("editions"),
      "/api/recherche/tags": (q) => demander("suggestions", q.get("q") || ""),
      "/api/recherche/noms": (q) => demander("noms", q.get("q") || "", {}, 8),
    },
  };
})() : null;

// comparaison de deux versions, comme /api/decks/…/comparer, à partir des listes figées
function comparerPartage(fa, fb, cmp = PARTAGE.comparer) {
  const { listes, infos } = cmp, A = listes[fa], B = listes[fb];
  if (!A || !B) throw new Error("Version introuvable.");
  const reste = (x, y) => Object.entries(x.cartes).flatMap(([n, k]) => Array(Math.max(0, k - (y.cartes[n] || 0))).fill(n)).sort();
  const sa = reste(A, B), sb = reste(B, A);
  const v = (x, f) => ({ fichier: f, nom: x.nom, total: x.total, prix: x.prix, gc: x.gc });
  return { a: v(A, fa), b: v(B, fb), seulement_a: sa, seulement_b: sb,
    communes: Object.entries(A.cartes).reduce((s, [n, k]) => s + Math.min(k, B.cartes[n] || 0), 0),
    infos: Object.fromEntries([...sa, ...sb].map((n) => [n, infos[n] || {}])) };
}

// lien vers un deck : sa page dans l'Atelier, ou sa page partagée depuis la racine du site
// page d'un deck partagé ; depuis a-propos/, un dossier plus bas que la racine du site
const lienDeck = (id) => (PARTAGE && PARTAGE.liens && PARTAGE.liens[id] ? (PARTAGE.page ? "../" : "") + PARTAGE.liens[id] : `#/deck/${enc(id)}`);

function euros(p) {
  return p == null ? "—" : p.toFixed(2).replace(".", ",") + " €";
}

function pct(x, dec = 1) {
  return x == null || Number.isNaN(x) ? "—" : (x * 100).toFixed(dec).replace(".", ",") + "%";
}

const virgule = (x, d = 1) => x.toFixed(d).replace(".", ",");

function mana(cout) {
  if (!cout) return `<span class="cout"></span>`;
  const syms = cout.match(/\{[^}]+\}/g) || [];
  return `<span class="cout">${syms.map((s) => {
    const c = s.slice(1, -1).replace("/", "");
    return `<img src="https://svgs.scryfall.io/card-symbols/${enc(c)}.svg" alt="${esc(s)}" title="${esc(s)}" loading="lazy">`;
  }).join("")}</span>`;
}

const symbole = (s) => `<img class="sym" src="https://svgs.scryfall.io/card-symbols/${s}.svg" alt="{${s}}" title="{${s}}">`;

// icônes au trait (24 × 24), couleur du texte ; dans le HTML fixe : data-ico="nom"
const POINT = (x, y) => `<circle cx="${x}" cy="${y}" r="1.25" fill="currentColor" stroke="none"/>`;
const ICONES = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  chercher: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  copier: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/>',
  plus_de: POINT(5, 12) + POINT(12, 12) + POINT(19, 12),
  liste: '<path d="M9 6h11M9 12h11M9 18h11"/>' + POINT(4.5, 6) + POINT(4.5, 12) + POINT(4.5, 18),
  stats: '<path d="M3 3v18h18"/><path d="M8 17v-4M13 17V8M18 17v-6"/>',
  combos: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  versions: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 3.5v5h5"/><path d="M12 7.5V12l3 2"/>',
  bracket: '<path d="M12 21s7-3.3 7-9.2V5.6L12 3 5 5.6v6.2C5 17.7 12 21 12 21z"/>',
  simulation: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/>' + POINT(8.5, 8.5) + POINT(12, 12) + POINT(15.5, 15.5),
  rafraichir: '<path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.5"/><path d="M20 3.5v5h-5"/>',
  theme: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>',
  compte: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  sortir: '<path d="M9.5 20.5H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h3.5"/><path d="m15.5 16.5 4.5-4.5-4.5-4.5M20 12H9.5"/>',
  discussion: '<path d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/>',
  fermer: '<path d="M18 6 6 18M6 6l12 12"/>',
  maybe: '<path d="M3 13h5l1.5 2.5h5L16 13h5"/><path d="M5.6 5h12.8L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z"/>',
  annuler: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  couronne: '<path d="M3 7.5 7.5 12 12 5l4.5 7L21 7.5 19 19H5z"/>',
  corbeille: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  tag: '<path d="M3 4v7l9.5 9.5a1.5 1.5 0 0 0 2.1 0l5.9-5.9a1.5 1.5 0 0 0 0-2.1L11 3H4a1 1 0 0 0-1 1z"/>' + POINT(7.5, 7.5),
  panier: '<path d="M2.5 3h3l2.6 12.4a1.5 1.5 0 0 0 1.5 1.1h8.3a1.5 1.5 0 0 0 1.4-1.1L21.5 7H6.3"/><circle cx="9.5" cy="20" r="1.2"/><circle cx="17.5" cy="20" r="1.2"/>',
  livre: '<path d="M4 18V5a2 2 0 0 1 2-2h14v14H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h14"/>',
  journal: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h10A1.5 1.5 0 0 1 17 5.5V18a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2z"/><path d="M17 9h2.5a.5.5 0 0 1 .5.5V18a2 2 0 0 1-2 2M7.5 8h6M7.5 11.5h6M7.5 15h4"/>',
  precedent: '<path d="m15 18-6-6 6-6"/>',
  suivant: '<path d="m9 18 6-6-6-6"/>',
  envoyer: '<path d="M21 3 10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>',
  lancer: '<path d="M7 4.5v15l12.5-7.5z"/>',
  arreter: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  enregistrer: '<path d="M6 3.5h12v17l-6-4-6 4z"/>',
  comparer: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  grille: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  cartes: '<rect x="8" y="3" width="12" height="16.5" rx="2"/><path d="M4.5 7v11.5a2.5 2.5 0 0 0 2.5 2.5h8"/>',
  crayon: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  effacer: '<path d="M20 20H9L4 15a2 2 0 0 1 0-2.8L13.2 3a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8L11 19"/><path d="m8 9 7 7"/>',
  partager: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 13.3 7.6 4.4M15.8 6.3l-7.6 4.4"/>',
  compacter: '<path d="M4 14h6v6M20 10h-6V4"/><path d="m14 10 7-7M3 21l7-7"/>',
  ouvrir: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  telecharger: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
  nuage: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  telephone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  imprimer: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6z"/>',
  coche: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  moins: '<path d="M5 12h14"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7.5 9.5 3 2.5-3 2.5M13 15h4"/>',
  dossier: '<path d="M3.5 7a2 2 0 0 1 2-2h3.8l2 2.5h7.2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  options: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  outils: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  montagne: '<path d="m2.5 19 6.5-11 4 6.5 2.5-3.5 6 8z"/>',
  maison: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V19a1 1 0 0 0 1 1H10v-5.5h4V20h3.5a1 1 0 0 0 1-1V9.5"/>',
  etincelle: '<path d="M10 6c.5 4 2.5 6 6.5 6.5-4 .5-6 2.5-6.5 6.5-.5-4-2.5-6-6.5-6.5 4-.5 6-2.5 6.5-6.5z"/><path d="M18 3v5M15.5 5.5h5"/>',
};
const ico = (nom) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONES[nom] || ""}</svg>`;
$$("[data-ico]").forEach((el) => el.insertAdjacentHTML("afterbegin", ico(el.dataset.ico)));
// page partagée : à qui est la page, et l'Atelier à installer pour faire pareil avec ses decks (sauf sur la page
// d'accueil de l'Atelier, dont l'en-tête a déjà son bouton « Installer ») ; en bas, la licence, le code source et
// « C'est quoi, l'Atelier MTG ? » : la page d'accueil de l'Atelier, la même pour tous les sites de decks
const TITRE_PARTAGE = document.title;
const DOMAINE_ATELIER = "https://atelier-mtg.com/";                 // les images de la page d'accueil, à sa racine (a-propos/)
const ACCUEIL_ATELIER = DOMAINE_ATELIER + "fr/";                    // la page d'accueil, en français
const DEPOT_ATELIER = "https://github.com/PierreRibeaucourt/atelier-mtg";      // son code source
// pages du site de l'Atelier (site_atelier.py) : la page d'accueil, sa recherche de cartes, les articles et leur liste
// (serveur/articles.py), les outils et leur liste ; ces deux derniers sont déjà écrits dans la page (PAGE_ECRITE) : app.js
// n'y dessine que les outils (blocsArticle)
const SITE_ATELIER = !!PARTAGE && ["a-propos", "recherche", "article", "articles", "outils", "outil"].includes(PARTAGE.page);
const PAGE_ECRITE = !!PARTAGE && ["article", "articles", "outils", "outil"].includes(PARTAGE.page);
// connecté, l'adresse de la page d'accueil est son accueil à lui (site_atelier.py › ACCUEIL_CONNECTE) : la présentation
// y reste à « ?presentation »
const A_PROPOS = !PARTAGE ? "#/a-propos" : (PARTAGE.page === "a-propos" ? "./" : SITE_ATELIER ? PARTAGE.accueil : ACCUEIL_ATELIER)
  + (document.documentElement.classList.contains("connecte") ? "?presentation" : "");
// l'appli en ligne (telephone_site.py), sur le même domaine que le site : il sait si l'on y est connecté
const MES_DECKS_URL = "https://atelier-mtg.com/mes-decks/";
// les outils du site (site_atelier.py › outils), ouverts à tous : une page chacun, sur le même domaine que l'appli
const OUTILS_URL = "/fr/outils/";
// connecté, « Demander à Claude » sur une page du site ou d'un deck mène à l'appli, qui l'ouvre une fois prête (claudeDemande)
const CLAUDE_DEMANDE = "atelier-claude-demande";
// le logo et le « Atelier MTG » du fil d'Ariane : la page d'accueil, pour tous (connecté, elle montre son accueil)
const ACCUEIL_SITE = !PARTAGE || PARTAGE.accueil === true ? "#/" : PARTAGE.accueil;
if (PARTAGE) $(".logo").href = ACCUEIL_SITE;
// les deux choix proposés partout hors de l'Atelier : un compte (l'appli en ligne) ou la version à installer ; connecté
// (classe « connecte » : partage.TETE_COMPTE, telephone.js › marquerCompte), « Mes decks » à la place du compte
const DEUX_CHOIX = (petit = "") => `<span class="deux-choix"><a class="btn btn-accent${petit} hors-compte" href="${MES_DECKS_URL}#inscription">${ico("plus")}Créer un compte</a>
  <a class="btn btn-accent${petit} en-compte" href="${MES_DECKS_URL}#/">${ico("cartes")}Mes decks</a>
</span>`;
// ------------------------------------------------------------------ les articles du site, dans l'appli
// Les derniers publiés : le serveur des comptes les écrit dans la page de l'appli (serveur/articles.py › ecrire_appli),
// pour son accueil (vueAccueilAppli) et sa recherche, avant de taper. « Nouveau » : paru depuis moins de 30 jours et pas
// encore ouvert sur cet appareil (la page d'un article le note : même domaine que l'appli).
const ARTICLES = Array.isArray(window.ARTICLES) ? window.ARTICLES : [];
const ARTICLES_URL = "/fr/articles/", ARTICLES_LUS = "atelier-articles-lus", NOUVEAU_JOURS = 30;
function articlesLus() {
  try { const l = JSON.parse(localStorage.getItem(ARTICLES_LUS) || "[]"); return Array.isArray(l) ? l : []; } catch (_) { return []; }
}
function marquerArticleLu(url) {
  try { localStorage.setItem(ARTICLES_LUS, JSON.stringify([url, ...articlesLus().filter((u) => u !== url)].slice(0, 60))); } catch (_) { /* stockage refusé */ }
}
const articleNouveau = (a, lus) => !lus.includes(a.url) && Date.now() / 1000 - a.publie < NOUVEAU_JOURS * 86400;
// « 17 décembre 2026 », « 17 déc. » (court) ; « 1er »
function dateArticle(t, court = false) {
  const d = new Date(t * 1000), j = d.getDate();
  return `${j === 1 ? "1er" : j} ${d.toLocaleDateString("fr-FR", { month: court ? "short" : "long" })}${court ? "" : " " + d.getFullYear()}`;
}
const BADGE_NOUVEAU = `<span class="badge badge-nouveau">Nouveau</span>`;
// les outils du site, ouverts à tous : les mêmes que site_atelier.py › OUTILS, dans le même ordre (la construction du site
// le vérifie) ; sur l'accueil de l'appli, ceux qui ont leur page (pas la recherche avancée, déjà dans les onglets)
const OUTILS_SITE = [
  { adresse: "trouver-mon-commandant", nom: "Trouver mon commandant", ico: "couronne", ligne: "Selon vos couleurs, votre style et votre budget." },
  { adresse: "comparateur-de-precons", nom: "Comparer les précons", ico: "cartes", ligne: "Prix, bracket et régularité de chaque précon." },
  { adresse: "gabarit-100-cartes", nom: "Gabarit des 100 cartes", ico: "grille", ligne: "Combien de terrains, de ramp, de pioche…" },
  { adresse: "familles-de-terrains", nom: "Familles de terrains", ico: "montagne", ligne: "Les terrains de vos couleurs, avec leur prix." },
  { lien: "/fr/recherche/", nom: "Recherche avancée", ico: "chercher", ligne: "Tous les critères, avec les prix." },
  { adresse: "analyse-de-deck", nom: "Analyse d'une liste", ico: "liste", ligne: "Rôles, Game Changers, prix." },
  { adresse: "bracket-de-deck", nom: "Bracket d'un deck", ico: "bracket", ligne: "Son bracket, et pourquoi." },
  { adresse: "terrains-de-deck", nom: "Terrains d'un deck", ico: "stats", ligne: "Les terrains à mettre ou à changer." },
  { adresse: "originalite-de-deck", nom: "Originalité d'un deck", ico: "etincelle", ligne: "Comparé aux decks du même commandant." },
];
// un outil dans une liste (accueil ; leur page, site_atelier.py › outils, écrit les mêmes)
const lienOutil = (o) => `<a class="outil-lien" href="${esc(o.lien || OUTILS_URL + o.adresse + "/")}"><span class="outil-ico">${ico(o.ico)}</span>
  <span class="outil-texte"><b>${esc(o.nom)}</b><span>${esc(o.ligne)}</span></span></a>`;
if (PARTAGE && PARTAGE.page === "article" && !location.pathname.includes("/apercu/")) marquerArticleLu(location.pathname);
// ------------------------------------------------------------------ l'adresse, dans l'appli en ligne (site unique)
// L'appli montre l'adresse publique de ce qu'on regarde, celle qu'on partage : ses decks à /decks/<pseudo>/, un deck à
// /decks/<pseudo>/<slug>/ (#/onglet ensuite), le reste à l'adresse de l'appli (/mes-decks/#/…). Sa route reste
// « #/deck/… » : routeHash(). Une page publique ouverte par son propriétaire le renvoie ici (pages.proprietaire) ; une
// route écrite dans l'adresse (lien « #/… », location.hash = …) est traduite (hashchange, plus bas).
const SITE_APPLI = !!TELEPHONE && !PARTAGE && !window.ATELIER_VOIR;
const CHEMIN_APPLI = SITE_APPLI ? new URL(".", document.currentScript.src).pathname : "";
const ECRANS_APPLI_ROUTE = new Set(["deck", "recherche", "options", "collection", "classeur", "proxies", "compte", "deconnexion", "slug", "a-propos", "module", "articles", "accueil", "carte"]);
const pseudoLocal = () => { try { return (JSON.parse(localStorage.getItem("atelier-compte") || "null") || {}).pseudo || ""; } catch (_) { return ""; } };
// L'accueil de l'appli (#/accueil, où mène le logo) s'ouvre à son adresse nue (l'appli installée) et s'affiche à celle de
// la page d'accueil du site : une seule adresse d'accueil, qui montre la présentation à qui n'a pas de compte, et renvoie
// ici qui en a un (site_atelier.py › ACCUEIL_CONNECTE)
const ADRESSE_ACCUEIL = "/fr/";
// la recherche aussi : celle de l'appli s'affiche à l'adresse de la recherche du site, qui renvoie ici qui a un compte
// (site_atelier.py › RECHERCHE_CONNECTE) ; sans compte (appli d'avant les comptes), elle reste à l'adresse de l'appli
const RECHERCHE_SITE = "/fr/recherche/";                // la recherche de cartes du site, ouverte à tous
// la page d'une carte (/fr/cartes/<adresse>/, serveur/cartes.py) : une adresse par carte, à garder ou à envoyer. Connecté,
// elle renvoie ici (#/carte/<adresse>), qui la montre à son adresse ; dans l'Atelier du PC, #/carte/<adresse>
const PAGE_CARTES = "/fr/cartes/";
// son adresse, tirée du nom anglais : comme cartes.js › slugCarte, recherche.py › slug_carte et serveur/cartes.py › slug
const slugCarte = (nom) => String(nom || "").replace(/['’‘]/g, "").replace(/Æ/g, "Ae").replace(/æ/g, "ae").replace(/Œ/g, "Oe")
  .replace(/œ/g, "oe").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const lienCarte = (nom) => { const s = slugCarte(nom); return !s ? "" : PC ? `#/carte/${s}` : `${PAGE_CARTES}${s}/`; };
const hrefCarte = (nom) => esc(lienCarte(nom) || "#");
// une carte qui ouvre sa fiche (clic simple) est un vrai lien vers sa page (classe lien-carte) : Ctrl+clic, clic molette,
// clic droit « Ouvrir dans un nouvel onglet », appui long au doigt l'ouvrent ailleurs. vers-page : un lien qui mène à la
// page de la carte (dans l'appli : sans la recharger)
document.addEventListener("click", (ev) => {
  const a = ev.target.closest && ev.target.closest("a.lien-carte");
  if (!a) return;
  if (ev.ctrlKey || ev.metaKey) { ev.stopPropagation(); return; }           // le navigateur ouvre sa page à côté
  if (ev.button !== 0) return;
  if (a.classList.contains("vers-page")) {
    if (PARTAGE) return;                                                     // une page du site : on y va
    ev.preventDefault();
    if (!$("#modale").hidden) fermerModale();      // d'abord : sa fermeture remet l'adresse d'avant la fiche
    location.hash = "#/carte/" + slugCarte(a.dataset.nom || "");
    return;
  }
  ev.preventDefault();                                                       // la fiche, comme avant
}, true);
// la fiche d'une carte (pop-up de la recherche) montre l'adresse de sa page ; celle d'avant revient à sa fermeture
let adresseAvantFiche = null;
function adresseFiche(nom) {
  if (PC || !lienCarte(nom)) return;
  if (adresseAvantFiche === null) adresseAvantFiche = location.href;
  history.replaceState(history.state, "", lienCarte(nom));
}
const jetonLocal = () => { try { return !!(JSON.parse(localStorage.getItem("atelier-compte") || "null") || {}).jeton; } catch (_) { return false; } };
function adresseDeRoute(h) {
  const p = pseudoLocal(), r = String(h || "").replace(/^#\/?/, "");
  if (r === "accueil") return ADRESSE_ACCUEIL;
  if (/^recherche([?]|$)/.test(r) && jetonLocal()) return RECHERCHE_SITE + "#/" + r;
  const c = r.match(/^carte\/([a-z0-9-]+)$/);
  if (c && jetonLocal()) return `${PAGE_CARTES}${c[1]}/`;       // la page d'une carte : son adresse sur le site
  if (!p) return CHEMIN_APPLI + "#/" + r;
  if (!r) return `/decks/${p}/`;
  const m = r.match(/^deck\/([^/?]+)\/?(.*)$/s);
  if (m) return `/decks/${p}/${TELEPHONE.slug(decodeURIComponent(m[1]))}/` + (m[2] ? "#/" + m[2] : "");
  return CHEMIN_APPLI + "#/" + r;
}
function routeDepuisAdresse() {
  const h = location.hash, r = h.replace(/^#\/?/, "");
  if (SITE_APPLI && !h && [CHEMIN_APPLI, ADRESSE_ACCUEIL].includes(location.pathname)) return "#/accueil";
  if (SITE_APPLI && !h && location.pathname === RECHERCHE_SITE) return "#/recherche";
  const c = SITE_APPLI && !h && location.pathname.match(/^\/fr\/cartes\/([a-z0-9-]+)\/$/);
  if (c) return "#/carte/" + c[1];
  if (!SITE_APPLI || location.pathname.startsWith(CHEMIN_APPLI)) return h;
  const m = location.pathname.match(/^\/decks\/[^/]+\/(?:([^/]+)\/)?$/);
  if (!m || ECRANS_APPLI_ROUTE.has(r.split(/[/?]/)[0])) return h;
  if (!m[1] || h === "#/") return "#/";              // « #/ » : un lien vers Mes decks (l'adresse d'un deck n'en a pas)
  const id = TELEPHONE.deckDeSlug(m[1]);
  return id ? `#/deck/${enc(id)}${r ? "/" + r : ""}` : `#/slug/${m[1]}${r ? "/" + r : ""}`;
}
let routeActuelle = SITE_APPLI ? routeDepuisAdresse() : "";
// la route affichée : celle de l'appli ; sur une page partagée, « #/stats » (l'onglet seul, comme l'adresse d'un deck
// partagé depuis l'appli) vaut « #/deck/<deck>/stats »
function routeHash() {
  if (SITE_APPLI) return routeActuelle;
  if (PARTAGE && PARTAGE.deck) {
    // voir/ (lien instantané) : l'adresse garde la liste après « # » ; l'onglet à ouvrir vient de « ?o= » (blocBracket)
    if (PARTAGE.instantane && !location.hash.startsWith("#/")) {
      const q = new URLSearchParams(location.search), o = q.get("o"), fn = q.get("fn");      // fn : blocSuggestions
      return `#/deck/${enc(PARTAGE.deck)}/${ONGLETS.some(([k]) => k === o) ? o : "liste"}${o === "suggestions" && fn ? "/" + enc(fn) : ""}`;
    }
    const r = location.hash.replace(/^#\/?/, ""), o = r.split(/[/?]/)[0];
    if (o && !ECRANS_APPLI_ROUTE.has(o)) return `#/deck/${enc(PARTAGE.deck)}/${r}`;
  }
  return location.hash;
}
// changer la route sans recharger la vue (history.replaceState), son adresse avec
function remplacerRoute(h) {
  if (SITE_APPLI) { routeActuelle = h; history.replaceState(history.state, "", adresseDeRoute(h)); }
  else history.replaceState(null, "", h);
}
// les fichiers de l'appli (table de jeu…), quelle que soit l'adresse affichée
const RACINE_APPLI = CHEMIN_APPLI;
// le rond du compte, en haut à droite (site et appli) : Mes decks, Mon compte, Se déconnecter. Sur le site, ces liens
// mènent à l'appli ; dans l'appli, à ses écrans
function menuCompte() {
  const b = $("#btn-compte");
  if (!b) return;
  b.classList.add("ouvre-menu");
  b.addEventListener("click", () => {
    if (!$("#menu").hidden) return fermerMenu();
    let c = null;
    try { c = JSON.parse(localStorage.getItem("atelier-compte") || "null"); } catch (_) { /* stockage refusé */ }
    const ici = !!window.TELEPHONE && !PARTAGE, aller = (h) => () => { if (ici) location.hash = h; else location.href = MES_DECKS_URL + h; };
    ouvrirMenu(b, [(c && (c.pseudo || c.email)) || "", ["Mes decks", aller("#/"), "", "cartes"], ["Mon compte", aller("#/compte"), "", "compte"],
      ...(c && c.redacteur ? [["Rédaction", aller("#/articles"), "", "journal"]] : []),     // le BO des articles du site
      null, ["Se déconnecter", aller("#/deconnexion"), "", "sortir"]].filter((x) => x !== ""));
  });
}
menuCompte();
// au téléphone, le clavier ouvert (la fenêtre raccourcit : telephone_site.py › interactive-widget=resizes-content) : ni
// les onglets du bas ni le « + », qui monteraient avec lui (classe « clavier », style.css). Fermé d'un geste retour, le
// clavier laisse la main au champ (Android) : ils reviennent quand même. Entrée dans un champ de recherche le ferme.
const CHAMP_TEXTE = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]), textarea";
{
  let pleine = 0, large = 0;
  const clavier = () => {
    const h = Math.min(innerHeight, window.visualViewport ? visualViewport.height : innerHeight);
    if (innerWidth !== large) { large = innerWidth; pleine = 0; }        // tourné : une autre hauteur pleine
    pleine = Math.max(pleine, h);
    const champ = !!document.activeElement && document.activeElement.matches(CHAMP_TEXTE);
    document.documentElement.classList.toggle("clavier", champ && h < pleine - 150);
  };
  addEventListener("resize", clavier);
  if (window.visualViewport) visualViewport.addEventListener("resize", clavier);
  document.addEventListener("focusin", () => setTimeout(clavier, 300));
  document.addEventListener("focusout", () => setTimeout(clavier, 0));
  clavier();
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || !document.documentElement.classList.contains("telephone")) return;
    const c = ev.target;
    if (c.matches && c.matches('input[type="search"]:not([role="combobox"])')) setTimeout(() => c.blur(), 0);
  });
}
// connecté (classe « connecte », posée avant l'affichage : pages.TETE_COMPTE), sur la page d'un autre : sa navigation à
// lui, celle de l'appli (en haut ; au téléphone, ses écrans en bas). Sans compte, la barre du site (Connexion, Créer un
// compte : pages.py, telephone_site.py › voir, site_atelier.py › inserer), et au téléphone ses écrans en bas
const CHEZ_UN_AUTRE = !!PARTAGE && !SITE_ATELIER && document.documentElement.classList.contains("connecte");
if (PARTAGE) {
  // la barre de tout le site (static/index.html) : connecté, ses decks et sa collection sont dans son appli ; la recherche
  // a la même adresse pour tous (connecté, elle montre celle de l'appli)
  if (CHEZ_UN_AUTRE) {
    $(".logo").href = ACCUEIL_ATELIER;
    for (const [id, h] of [["#lien-decks", "#/"], ["#lien-classeur", "#/collection"]]) $(id).href = MES_DECKS_URL + h;
  }
  $("#lien-recherche").href = PARTAGE.recherche || RECHERCHE_SITE;
}
// en bas de toutes les pages en ligne (site, decks, appli ; pas dans l'Atelier du PC), le même pied
if (PARTAGE || SITE_APPLI) $(".cadre").insertAdjacentHTML("afterend", piedSite());

// le pied du site (site_atelier.py › _pied écrit le même sous ses pages sans JavaScript) : la mention exigée par la Fan
// Content Policy de Wizards, telle quelle ; « C'est quoi, l'Atelier MTG ? » partout sauf sur cette page ; au téléphone,
// le thème (en haut sur ordinateur ; dans Mon compte, dans l'appli)
function piedSite() {
  const presentation = !PARTAGE ? ADRESSE_ACCUEIL + "?presentation" : PARTAGE.page === "a-propos" ? "" : A_PROPOS;
  return `<footer class="pied-partage">
    <nav>${presentation ? `<a href="${presentation}">C'est quoi, l'Atelier MTG ?</a>` : ""}<a href="${ARTICLES_URL}">Actus et guides</a>
      <a href="${DEPOT_ATELIER}" target="_blank" rel="noopener">Code source sur GitHub</a>
      <a href="${DEPOT_ATELIER}/blob/main/LICENSE" target="_blank" rel="noopener">Licence MIT</a>
      <a href="/fr/mentions-legales/">Mentions légales</a><a href="/fr/confidentialite/">Confidentialité</a>
      <button type="button" class="pied-theme">Thème clair ou sombre</button></nav>
    <p lang="en">L'Atelier MTG is unofficial Fan Content permitted under the <a href="https://company.wizards.com/en/legal/fancontentpolicy" target="_blank" rel="noopener">Fan Content Policy</a>. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.</p>
    <p>Données des cartes : Scryfall.</p>
  </footer>`;
}

// hauteur de la barre du haut : les onglets d'un deck se collent juste dessous
const hauteurBarre = () => document.documentElement.style.setProperty("--haut-barre", $(".barre").offsetHeight + "px");
hauteurBarre();
addEventListener("resize", hauteurBarre);

// action : [libellé, fonction] : un bouton dans le toast (« Prendre »), qui reste alors affiché plus longtemps
function toast(msg, ms = 2600, action = null) {
  const t = $("#toast");
  t.textContent = msg;
  if (action) {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "toast-action", textContent: action[0] });
    b.onclick = () => { t.hidden = true; action[1](); };
    t.append(b);
    ms = Math.max(ms, 6000);
  }
  t.hidden = false;
  clearTimeout(toast.minuteur);
  toast.minuteur = setTimeout(() => (t.hidden = true), ms);
}

function erreur(e) {
  console.error(e);
  toast("Erreur : " + (e.message || e), 5000);
}

// ------------------------------------------------------------------ thème
(function theme() {
  let t = null;
  try { t = localStorage.getItem("theme"); } catch (_) {}
  if (t) document.documentElement.dataset.theme = t;
  $$("#btn-theme, .pied-theme").forEach((b) => b.addEventListener("click", () => {      // pied : site au téléphone
    const sombre = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches;
    const nouveau = sombre ? "light" : "dark";
    document.documentElement.dataset.theme = nouveau;
    try { localStorage.setItem("theme", nouveau); } catch (_) {}
  }));
})();

// ------------------------------------------------------------------ l'appli du téléphone : comme une appli
// En haut : le retour (ou le chaudron), le titre de l'écran, la recherche et « … » pour les actions de l'écran. En bas :
// les écrans principaux. Le « + » de l'écran flotte au-dessus. Le thème passe dans Mon compte (connecté : le rond en
// haut à droite, qui prend la place de l'onglet Options, caché en CSS) ou dans les Options (d'avant les comptes).
ICONES.engrenage = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>';
ICONES.reglages = '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>';
// l'appli en ligne (et sa navigation chez un autre) : l'accueil d'abord, où mène aussi le logo ; les outils, pages du site
// (site_atelier.py › ONGLETS_SITE : les mêmes en bas des pages du site)
const ECRANS_APPLI = [...(SITE_APPLI || CHEZ_UN_AUTRE ? [["accueil", "Accueil", "maison"]] : []), ["", "Decks", "cartes"],
  ["collection", "Collection", "livre"], ...(SITE_APPLI || CHEZ_UN_AUTRE ? [["outils", "Outils", "outils"]] : []),
  ["recherche", "Recherche", "chercher"], ["options", "Options", "engrenage"]];
const lienEcran = (k, racine = "#/") => (k === "outils" ? OUTILS_URL : racine + k);
if (ECRAN_TELEPHONE) {
  const barre = $(".barre"), champ = $("#aller");
  barre.insertAdjacentHTML("afterbegin", `<a id="app-retour" class="btn btn-discret btn-icone" aria-label="Retour" hidden>${ico("precedent")}</a>`);
  $(".logo", barre).insertAdjacentHTML("afterend", `<div id="app-titre" class="app-titre"></div>`);
  $(".barre-droite", barre).insertAdjacentHTML("beforeend",
    `<button type="button" id="app-chercher" class="btn btn-discret btn-icone" aria-label="Chercher une carte ou un deck">${ico("chercher")}</button>
     <button type="button" id="app-menu" class="btn btn-discret btn-icone ouvre-menu" aria-label="Autres actions" hidden>${ico("plus_de")}</button>`);
  $(".aller", barre).insertAdjacentHTML("afterbegin",
    `<button type="button" id="app-fin-recherche" class="btn btn-discret btn-icone" aria-label="Fermer la recherche">${ico("precedent")}</button>`);
  document.body.insertAdjacentHTML("beforeend", `<nav class="app-onglets" aria-label="Écrans">${ECRANS_APPLI.map(([k, l, i]) =>
    `<a href="${lienEcran(k)}" data-ecran="${k}">${ico(i)}<span>${l}</span></a>`).join("")}</nav>`);
  // la recherche du haut prend toute la barre, ses résultats tout l'écran
  const finRecherche = () => { document.documentElement.classList.remove("app-recherche"); champ.blur(); };
  $("#app-chercher").onclick = () => { document.documentElement.classList.add("app-recherche"); champ.focus(); };
  $("#app-fin-recherche").onclick = () => { champ.value = ""; $("#aller-liste").hidden = true; finRecherche(); };
  champ.addEventListener("blur", () => { if (!champ.value) document.documentElement.classList.remove("app-recherche"); });
  addEventListener("hashchange", finRecherche);
  $("#app-menu").onclick = (ev) => { if (etat.menuEcran) ouvrirMenu(ev.currentTarget, etat.menuEcran()); };
  hauteurBarre();
}
// sur la page d'un autre : les écrans de son appli, en bas au téléphone (CSS) ; connecté, ses réglages sont dans Mon compte
if (CHEZ_UN_AUTRE) document.body.insertAdjacentHTML("beforeend", `<nav class="app-onglets" aria-label="Mes écrans">${ECRANS_APPLI
  .filter(([k]) => k !== "options").map(([k, l, i]) => `<a href="${lienEcran(k, MES_DECKS_URL + "#/")}">${ico(i)}<span>${l}</span></a>`).join("")}</nav>`);
// sans compte, sur la page d'un deck : ceux du site, comme sur ses pages (site_atelier.py › ONGLETS_SITE, hors compte)
else if (PARTAGE && !SITE_ATELIER) document.body.insertAdjacentHTML("beforeend", `<nav class="app-onglets" aria-label="Écrans">${[
  ["/fr/", "Accueil", "maison"], [OUTILS_URL, "Outils", "outils"], [ARTICLES_URL, "Articles", "journal"], [RECHERCHE_SITE, "Recherche", "chercher"]]
  .map(([h, l, i]) => `<a href="${h}">${ico(i)}<span>${l}</span></a>`).join("")}</nav>`);
// après chaque écran : son titre, le retour, ses actions, et l'onglet du bas allumé
function barreAppli(parts, qs) {
  if (!ECRAN_TELEPHONE) return;
  const deck = parts[0] === "deck" && parts[1], rd = parts[0] === "recherche" && new URLSearchParams(qs || "").get("deck");
  let titre = MES_DECKS, retour = null;
  etat.menuEcran = null;
  if (deck) {
    titre = etat.deck ? etat.deck.titre : decodeURIComponent(parts[1]).replace(/^Deck /, "");
    retour = "#/";
    if (etat.deck) etat.menuEcran = () => menuDeck(etat.deck);
  } else if (parts[0] === "recherche") {
    titre = "Recherche avancée";
    if (rd) retour = `#/deck/${enc(rd)}`;
  } else if (parts[0] === "options") titre = "Options";
  else if (parts[0] === "compte") { titre = "Mon compte"; retour = "#/"; }
  else if (parts[0] === "articles") { titre = "Rédaction"; retour = parts[1] ? "#/articles" : "#/"; }
  else if (parts[0] === "collection" && parts[1] === "historique") { titre = "Historique"; retour = "#/collection"; }
  else if (parts[0] === "collection") { titre = "Collection"; etat.menuEcran = () => (col.menu ? col.menu() : []); }
  else if (parts[0] === "accueil" && SITE_APPLI) titre = "Accueil";
  else if (parts[0]) retour = "#/";
  else etat.menuEcran = () => [["Importer des decks…", modaleImportDecks, "", "dossier"], ...(claudeMasque() ? [] : [["Demander à Claude", () => (TELEPHONE && TELEPHONE.pc ? ouvrirChat() : surPC("claude")), "", "discussion"]])];
  $("#app-titre").textContent = titre;
  const r = $("#app-retour");
  r.hidden = !retour;
  if (retour) r.href = retour;
  $(".barre .logo").hidden = !!retour;
  $("#app-menu").hidden = !etat.menuEcran;
  // Decks pour la liste et un deck ; aucun pour Mon compte (le rond en haut) et les autres écrans à part
  const ecran = ["accueil", "recherche", "options", "collection"].includes(parts[0]) && !rd ? parts[0]
    : !parts[0] || parts[0] === "deck" || rd ? "" : null;
  $$(".app-onglets a").forEach((a) => a.classList.toggle("actif", a.dataset.ecran === ecran));
}

// ------------------------------------------------------------------ aperçu d'une carte (image + prix) et infobulles au survol
let survol = null;

function majLegende() {
  const l = $("#apercu .legende");
  const t = survol ? survol.dataset.legende || "" : "";
  l.textContent = t;
  l.hidden = !t;
  l.classList.toggle("cher", !!survol && survol.dataset.cher === "1");
}

function cacherApercu() {
  $("#apercu").hidden = true;
  $("#bulle").hidden = true;
  $("#fiche-survol").hidden = true;
  survol = null;
  survolCarte = null;
}

// fiche texte au survol d'une image (vue Visuel), comme sur Magic-Ville : nom, type et texte en français, symboles de mana
let survolCarte = null;

// textes français de Scryfall : symboles collés ou entre parenthèses (« {2BB} », « {(u/p)} », « {(}b/r)} ») → {2}{B}{B}, {U/P}, {B/R}
const SYMBOLE = /^(\d+|[WUBRGCXYZSTQEPHDL½∞]|[WUBRGC2]\/[WUBRGCP](\/P)?|CHAOS|TK|PW|A)$/;
function symbolesTexte(s) {
  const t = s.toUpperCase().replace(/[()]/g, "");
  if (SYMBOLE.test(t)) return [t];
  const m = t.match(/\d+|[WUBRGCXYZS]\/[WUBRGCP](?:\/P)?|[WUBRGCXYZS]/g);
  return m && m.join("") === t ? m : [s];            // forme inconnue : laissée telle quelle
}

function normaliserSymboles(t) {
  return String(t ?? "")
    .replace(/\{\(\}([a-z])\/([a-z])\)\}/gi, "{$1/$2}")
    .replace(/\{([^}]+)\}/g, (_, s) => symbolesTexte(s).map((y) => `{${y}}`).join(""));
}

const urlSymbole = (y) => `https://svgs.scryfall.io/card-symbols/${enc(y === "½" ? "HALF" : y === "∞" ? "INFINITY" : y.replace(/\//g, ""))}.svg`;

function texteMana(ligne) {
  return esc(normaliserSymboles(ligne))
    .replace(/\(([^)]*)\)/g, '<i class="rappel">($1)</i>')                 // texte de rappel en italique
    .replace(/\{([^}]+)\}/g, (_, s) => `<img class="sym-t" src="${urlSymbole(s)}" alt="{${esc(s)}}">`);
}

// partout ailleurs (discussion avec Claude, combos, bulles, modales, rapports…) : chaque texte affiché est relu, et
// « {R}{W} », « {2BB} », « {T} » deviennent des symboles. Une accolade qui n'est pas un symbole reste du texte.
const JETON = /\{\(\}[a-z]\/[a-z]\)\}|\{[^{}\s]{1,9}\}/gi;
const SANS_SYMBOLES = "script, style, textarea, input, select, option, svg, [contenteditable], .brut";     // .brut : {c} à taper tel quel

function remplacerSymboles(n) {
  const t = n.nodeValue;
  let m, k = 0, frag = null;
  JETON.lastIndex = 0;
  while ((m = JETON.exec(t))) {
    const ys = (normaliserSymboles(m[0]).match(/\{[^}]+\}/g) || []).map((x) => x.slice(1, -1));
    if (!ys.length || !ys.every((y) => SYMBOLE.test(y))) continue;
    frag = frag || document.createDocumentFragment();
    frag.append(t.slice(k, m.index));
    for (const y of ys) {
      const img = document.createElement("img");
      img.className = "sym-t";
      img.src = urlSymbole(y);
      img.alt = `{${y}}`;
      frag.append(img);
    }
    k = m.index + m[0].length;
  }
  if (!frag) return;
  frag.append(t.slice(k));
  n.replaceWith(frag);
}

function symbolesDans(racine) {
  if (racine.nodeType === Node.TEXT_NODE) {
    const p = racine.parentElement;
    if (p && racine.nodeValue.includes("{") && !p.closest(SANS_SYMBOLES)) remplacerSymboles(racine);
    return;
  }
  if (racine.nodeType !== Node.ELEMENT_NODE || !racine.isConnected || !racine.textContent.includes("{") || racine.closest(SANS_SYMBOLES)) return;
  const w = document.createTreeWalker(racine, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => n.nodeType === Node.TEXT_NODE ? (n.nodeValue.includes("{") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
      : n.matches(SANS_SYMBOLES) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP,
  });
  const textes = [];
  while (w.nextNode()) textes.push(w.currentNode);
  textes.forEach(remplacerSymboles);
}

function ficheSurvol(c) {
  const f = c.info || {};
  const nom = f.fr || c.nom;
  const texte = f.fr_texte || f.texte || "";
  const cher = (f.prix || 0) > BUDGET;
  return `
    <div class="fs-tete"><span class="fs-nom">${esc(nom)}</span>${mana(f.cout)}</div>
    ${nom !== c.nom ? `<div class="fs-en">${esc(c.nom)}</div>` : ""}
    <div class="fs-type">${esc(f.fr_type || f.type || "")}${f.pt ? ` <span class="fs-pt">${esc(f.pt)}</span>` : ""}</div>
    ${texte ? `<div class="fs-texte">${texte.split("\n").map((l) => l.trim() === "//" ? "<hr>" : l.trim() ? `<p>${texteMana(l)}</p>` : "").join("")}</div>` : ""}
    <div class="fs-pied">
      <span class="${cher ? "cher" : ""}">${f.prix == null ? "prix inconnu" : euros(f.prix)}</span>${f.prix_edition ? `<span class="muet"> · ${esc(f.prix_edition)}</span>` : ""}
      ${f.gc ? `<span class="badge badge-gc">Game Changer</span>` : ""}${badgesAlerte(c)}
    </div>`;
}

// au doigt, pas d'aperçu « au survol » : le navigateur simule un survol à chaque toucher, et l'aperçu resterait affiché
// par-dessus la page. Un nom de carte cité dans un texte se touche pour voir la carte (plus bas)
let toucheA = 0;
addEventListener("touchstart", () => { toucheA = Date.now(); }, { passive: true, capture: true });
const auDoigt = () => Date.now() - toucheA < 1500;

document.addEventListener("mouseover", (ev) => {
  const el0 = ev.target.closest("[data-survol], [data-survol-r]");
  const el = el0 && (ev.target.closest(".coche-carte") || el0.closest(".en-choix")) ? null : el0;
  const fs = $("#fiche-survol");
  if (auDoigt()) { fs.hidden = true; survolCarte = null; return; }
  const c = !el ? null : el.dataset.survolR != null ? (rch.res && rch.res.cartes[+el.dataset.survolR] ? survolRecherche(rch.res.cartes[+el.dataset.survolR]) : null)
    : etat.deck && etat.deck.cartes[+el.dataset.survol];
  if (!c) { fs.hidden = true; survolCarte = null; return; }
  if (el !== survolCarte || fs.hidden) {
    survolCarte = el;
    fs.innerHTML = ficheSurvol(c);
    fs.hidden = false;
  }
});
document.addEventListener("mousemove", (ev) => {
  const fs = $("#fiche-survol");
  if (fs.hidden) return;
  const w = fs.offsetWidth, h = fs.offsetHeight;
  const x = ev.clientX + 18 + w > innerWidth - 8 ? ev.clientX - w - 18 : ev.clientX + 18;
  const y = ev.clientY + 18 + h > innerHeight - 8 ? ev.clientY - h - 12 : ev.clientY + 18;
  fs.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + "px";
  fs.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + "px";        // entière à l'écran, quitte à passer sous la souris
});

const souris = { x: 0, y: 0 };

// l'image à côté de la souris, entière à l'écran (sa taille réelle : légende comprise, plus petite sur un écran bas)
function placerApercu() {
  const ap = $("#apercu"), w = ap.offsetWidth, h = ap.offsetHeight;
  const x = souris.x + 24 + w > innerWidth - 8 ? souris.x - 24 - w : souris.x + 24;
  ap.style.left = Math.max(8, x) + "px";
  ap.style.top = Math.max(8, Math.min(souris.y - 40, innerHeight - h - 8)) + "px";
}

function montrerApercu(el) {
  const ap = $("#apercu");
  survol = el;
  $("img", ap).src = el.dataset.image;
  majLegende();
  ap.hidden = false;
  placerApercu();
}

document.addEventListener("mouseover", (ev) => {
  const el = ev.target.closest("[data-image], [data-apercu]");
  const ap = $("#apercu");
  if (auDoigt()) { ap.hidden = true; survol = null; $("#bulle").hidden = true; return; }
  if (el && el.dataset.image == null) {          // carte citée : son image est cherchée au premier survol
    if (el !== survol) {
      survol = el;
      ap.hidden = true;
      apercuCite(el).then(() => { if (survol === el && el.dataset.image) montrerApercu(el); });
    }
  } else if (!el || !el.dataset.image) { ap.hidden = true; survol = null; }
  else if (el !== survol || ap.hidden) montrerApercu(el);
  const b = ev.target.closest("[data-bulle]");
  const bu = $("#bulle");
  if (!b || !b.dataset.bulle) bu.hidden = true;
  else { bu.textContent = b.dataset.bulle; bu.hidden = false; }
});
// au doigt : toucher un nom de carte cité (ou un exemple du gabarit d'un article) montre la carte ; le toucher suivant,
// ailleurs, la cache (survol ci-dessus)
document.addEventListener("click", (ev) => {
  const el = auDoigt() && ev.target.closest(".nc[data-apercu], .gab-carte[data-image]");
  if (!el || el.closest("a, button")) return;
  souris.x = ev.clientX;
  souris.y = ev.clientY;
  survol = el;
  (el.dataset.image ? Promise.resolve() : apercuCite(el)).then(() => { if (survol === el && el.dataset.image) montrerApercu(el); });
});
document.addEventListener("mousemove", (ev) => {
  souris.x = ev.clientX;
  souris.y = ev.clientY;
  const ap = $("#apercu");
  if (!ap.hidden) placerApercu();
  const bu = $("#bulle");
  if (!bu.hidden) {
    const w = bu.offsetWidth, h = bu.offsetHeight;
    const y = ev.clientY + 18 + h > innerHeight - 8 ? ev.clientY - h - 12 : ev.clientY + 18;
    bu.style.left = Math.max(8, Math.min(ev.clientX + 14, innerWidth - w - 8)) + "px";
    bu.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + "px";
  }
});

// ------------------------------------------------------------------ cartes citées : où qu'il soit, le nom d'une carte la montre au survol
// Les noms (anglais et français) viennent de la base de cartes ; chaque texte affiché est relu, et les noms trouvés sont
// entourés d'un <span class="nc" data-apercu="nom anglais">. L'image est demandée au premier survol.
const nc = (nom, texte = nom) => `<span class="nc" data-apercu="${esc(nom)}">${esc(texte)}</span>`;
const CITE = { cles: null, index: null, communs: null, deck: undefined, ctx: null };
const APERCUS = new Map();                         // nom anglais -> promesse de { nom, fr, image, prix, foil }
const minuscules = (s) => s.toLowerCase().replace(/[’‘]/g, "'");
const LETTRE = /[\p{L}\p{N}]/u;
const SANS_CITE = "script, style, textarea, input, select, option, code, pre, svg, h1, h2, summary, .fil, .nc, [data-apercu], [data-image], "
  + "[data-survol], [data-survol-r], .fs-texte, .texte, .fc-tete, .fiche, .moteur, #apercu, #bulle, #fiche-survol, #toast, #menu, [contenteditable], "
  + ".px-carte, "                                    // les proxies s'impriment : pas de liens soulignés
  + ".bo-cartes, "                                   // la fenêtre « Carte » du BO des articles : déjà des cartes
  + ".ou-est, .col-ou, .col-ou-v, .ou-hint";       // des classeurs et des decks (« Boue contre l'humanité » est aussi une carte)

function apercuCite(el) {
  const nom = el.dataset.apercu;
  const remplir = (f) => {
    if (f === undefined) return;                     // pas de réponse : on redemandera au prochain survol
    if (!f || !f.image) { el.dataset.image = ""; return; }
    const autre = sansAccent(el.textContent.trim()) === sansAccent(f.fr) ? f.nom : f.fr || f.nom;     // l'autre langue
    el.dataset.image = f.image;
    el.dataset.legende = `${autre} — ${prixRch(f)}`;
    if ((f.prix || 0) > BUDGET) el.dataset.cher = "1";
  };
  const c = etat.deck && etat.deck.cartes.find((x) => x.nom === nom);        // carte du deck : la version choisie
  if (c && c.info && c.info.image) { remplir({ nom: c.nom, fr: c.info.fr, image: c.info.image, prix: c.info.prix }); return Promise.resolve(); }
  if (!APERCUS.has(nom)) APERCUS.set(nom, api(`/api/apercu-carte?nom=${enc(nom)}`).catch(() => { APERCUS.delete(nom); }));
  return APERCUS.get(nom).then(remplir);
}

function indexerNom(cles, index, nom, en) {
  const k = minuscules(nom.trim());
  const m = k.match(/^[\p{L}\p{N}]+/u);
  if (k.length < 3 || !m || cles.has(k)) return;
  cles.set(k, en);
  if (!index.has(m[0])) index.set(m[0], []);
  index.get(m[0]).push(k.length);                  // premier mot -> longueurs des noms qui commencent par lui
}

function trierIndex(index) {
  for (const [k, l] of index) index.set(k, [...new Set(l)].sort((a, b) => b - a));
}

// le deck ouvert : ses cartes sont liées même quand leur nom est un mot courant, et ses légendes par leur nom court (« Kels »)
function contexteCite() {
  const d = etat.deck && etat.deck.id === cleCourante() ? etat.deck : null;
  if (CITE.deck !== d) {
    const cles = new Map(), index = new Map(), courts = new Map();
    for (const c of d ? d.cartes : []) {
      for (const n of [c.nom, c.info && c.info.fr]) {
        if (!n) continue;
        for (const a of [n, ...(n.includes(" // ") ? n.split(" // ") : [])]) {
          indexerNom(cles, index, a, c.nom);
          const court = a.split(", ")[0];
          if (court !== a) courts.set(court, courts.has(court) && courts.get(court) !== c.nom ? null : c.nom);
        }
      }
    }
    for (const [court, en] of courts) if (en && court.length >= 4) indexerNom(cles, index, court, en);
    trierIndex(index);
    CITE.deck = d;
    CITE.ctx = { cles, index };
  }
  return CITE.ctx;
}

// [début, longueur, nom anglais] des cartes citées dans un texte ; entier : le texte de l'élément en gras qui le contient
function citesDans(texte, entier) {
  const bas = minuscules(texte);
  if (bas.length !== texte.length) return [];
  const ctx = contexteCite(), res = [];
  const mots = /[\p{L}\p{N}]+/gu;
  let m;
  while ((m = mots.exec(bas))) {
    const i = m.index, a = ctx.index.get(m[0]), b = CITE.index.get(m[0]);
    for (const L of a && b ? [...a, ...b].sort((x, y) => y - x) : a || b || []) {
      if (i + L > bas.length || LETTRE.test(bas[i + L] || "")) continue;
      const k = bas.substr(i, L), du = ctx.cles.get(k), en = du || CITE.cles.get(k);
      if (!en) continue;
      const vu = texte.substr(i, L);
      if (!/\p{Lu}/u.test(vu)) continue;                                   // « fin vivante » au fil d'une phrase
      if (!du && CITE.communs.has(k) && vu !== entier) continue;           // « Sacrifice », « Flash » : mot courant
      res.push([i, L, en]);
      mots.lastIndex = i + L;
      break;
    }
  }
  return res;
}

function lierNoeud(n) {
  const t = n.nodeValue, p = n.parentElement;
  if (!p || t.length < 3 || !/\p{Lu}/u.test(t)) return;
  const ms = citesDans(t, /^(STRONG|B|EM)$/.test(p.tagName) ? p.textContent.trim() : null);
  if (!ms.length) return;
  const frag = document.createDocumentFragment();
  let k = 0;
  for (const [i, L, en] of ms) {
    if (i > k) frag.append(t.slice(k, i));
    const s = document.createElement("span");
    s.className = "nc";
    s.dataset.apercu = en;
    s.textContent = t.substr(i, L);
    frag.append(s);
    k = i + L;
  }
  if (k < t.length) frag.append(t.slice(k));
  n.replaceWith(frag);
}

function lierCites(racine) {
  if (!CITE.cles || !racine.isConnected) return;
  if (racine.nodeType === Node.TEXT_NODE) {
    if (racine.parentElement && !racine.parentElement.closest(SANS_CITE)) lierNoeud(racine);
    return;
  }
  if (racine.nodeType !== Node.ELEMENT_NODE || racine.closest(SANS_CITE)) return;
  const w = document.createTreeWalker(racine, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => n.nodeType === Node.TEXT_NODE ? NodeFilter.FILTER_ACCEPT
      : n.matches(SANS_CITE) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP,
  });
  const textes = [];
  while (w.nextNode()) textes.push(w.currentNode);
  textes.forEach(lierNoeud);
}

const aLier = new Set();
const observateur = new MutationObserver((ms) => {
  for (const m of ms) {
    if (m.type === "characterData") aLier.add(m.target);
    else m.addedNodes.forEach((n) => aLier.add(n));
  }
  if (aLier.size && !lierCites.prevu) { lierCites.prevu = true; requestAnimationFrame(passeCites); }
});

function passeCites() {
  lierCites.prevu = false;
  const rs = [...aLier];
  aLier.clear();
  rs.forEach((r) => {
    const p = r.parentNode;
    symbolesDans(r);                               // d'abord les symboles de mana, puis les noms de cartes
    const q = r.isConnected ? r : p;               // texte remplacé par ses morceaux : on relit son parent
    if (q && q.isConnected) lierCites(q);
  });
  observateur.takeRecords();                       // les symboles et les noms qu'on vient de poser
}

async function chargerCites() {
  const r = await api("/api/noms-cartes").catch(() => null);
  if (!r || !(r.noms || []).length) { if (!PARTAGE) setTimeout(chargerCites, 3000); return; }      // base de cartes en construction
  const cles = new Map(), index = new Map();
  for (const [en] of r.noms) indexerNom(cles, index, en, en);
  for (const [en, fr] of r.noms) if (fr) indexerNom(cles, index, fr, en);
  for (const n of r.noms) for (const x of n) if (x.includes(" // ")) for (const f of x.split(" // ")) indexerNom(cles, index, f, n[0]);
  trierIndex(index);
  Object.assign(CITE, { cles, index, communs: new Set(r.communs) });
  lierCites(document.body);
  observateur.takeRecords();
}

observateur.observe(document.body, { childList: true, subtree: true, characterData: true });
symbolesDans(document.body);
chargerCites();
addEventListener("atelier-noms", () => chargerCites());    // site, ordinateur : les noms de toutes les cartes sont arrivés

// ------------------------------------------------------------------ menu contextuel et modale
function ouvrirMenu(bouton, items, ev = null) {
  cacherApercu();                               // sinon l'image survolée recouvre le menu
  const m = $("#menu");
  m.innerHTML = "";
  for (const item of items) {
    if (!item || typeof item === "string") {
      m.insertAdjacentHTML("beforeend", item ? `<div class="menu-titre">${esc(item)}</div>` : `<hr class="menu-sep">`);
      continue;
    }
    const [libelle, action, classe, icone] = item;
    const b = document.createElement("button");
    b.innerHTML = (icone ? ico(icone) : "") + esc(libelle);
    if (classe) b.className = classe;
    b.addEventListener("click", () => { fermerMenu(); action(); });
    m.appendChild(b);
  }
  m.hidden = false;
  // toujours entier à l'écran : sous le bouton (ou la souris), sinon au-dessus, sinon le plus bas possible, par-dessus le
  // bouton ; plus haut que la fenêtre, il défile
  m.style.maxHeight = "";
  if (m.offsetHeight > innerHeight - 16) m.style.maxHeight = innerHeight - 16 + "px";
  const w = m.offsetWidth, hh = m.offsetHeight;
  const aLaSouris = ev && ev.clientX;            // clic sur une image : le menu s'ouvre à la souris
  const r = aLaSouris ? { right: ev.clientX + w, top: ev.clientY, bottom: ev.clientY } : bouton.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + "px";
  m.style.top = (r.bottom + 4 + hh <= innerHeight - 8 ? r.bottom + 4
    : r.top - hh - 4 >= 8 ? r.top - hh - 4 : Math.max(8, innerHeight - hh - 8)) + "px";
}
function fermerMenu() { $("#menu").hidden = true; }
document.addEventListener("click", (ev) => { if (!ev.target.closest("#menu, .btn-menu, .ouvre-menu")) fermerMenu(); });
// la page défile ou la fenêtre change de taille (autre écran) : le menu ne suivrait plus son bouton
addEventListener("resize", fermerMenu);
addEventListener("scroll", fermerMenu);

// au doigt, le bouton « retour » du téléphone ferme la fenêtre ouverte au lieu de quitter la page : chaque fenêtre ajoute
// une étape à l'historique, retirée quand on la ferme autrement (sauf si une autre page s'est ouverte entre-temps)
const RETOUR_FERME = matchMedia("(pointer: coarse)").matches;
// toutes les fenêtres se ferment par la croix en haut à droite (fermer : ce qu'elle fait, quand c'est plus que fermer)
function ouvrirModale(html, monte, { focus = true, large = false, fermer = null } = {}) {
  cacherApercu();
  fermerMenu();
  const m = $("#modale");
  m.innerHTML = `<div class="modale-boite ${large ? "large" : ""}" role="dialog" aria-modal="true" tabindex="-1">
    <button type="button" class="btn btn-discret btn-icone modale-fermer" aria-label="Fermer" title="Fermer">${ico("fermer")}</button>
    <div class="modale-corps">${html}</div></div>`;
  // ce qu'on fait (.modale-pied, ou la dernière rangée de boutons) : en bas de la fenêtre, toujours visible, séparé de ce
  // qu'on lit
  const corps = $(".modale-corps", m), dernier = corps.lastElementChild;
  const pied = $(":scope > .modale-pied", corps) || (dernier && dernier.matches(".boutons") ? dernier : null);
  if (pied) { pied.classList.add("modale-pied"); $(".modale-boite", m).appendChild(pied); }
  m.hidden = false;
  const ferme = () => (fermer ? fermer() : fermerModale());
  $(".modale-fermer", m).onclick = ferme;
  m.onclick = (ev) => { if (ev.target === m) ferme(); };
  if (monte) monte($(".modale-boite", m));
  const champ = focus && $("input, textarea", m);
  if (champ) champ.focus();
  else $(".modale-boite", m).focus({ preventScroll: true });
  if (RETOUR_FERME && !(history.state && history.state.modale)) history.pushState({ modale: true }, "");
}
function fermerModale(parRetour) {
  const ouverte = !$("#modale").hidden;
  if (adresseAvantFiche !== null) { history.replaceState(history.state, "", adresseAvantFiche); adresseAvantFiche = null; }
  $("#modale").hidden = true;
  $("#modale").innerHTML = "";
  cacherApercu();
  if (ouverte && parRetour !== true && history.state && history.state.modale) {
    const url = location.href;                     // après : une autre fenêtre ou une autre page a pu s'ouvrir
    setTimeout(() => { if ($("#modale").hidden && history.state && history.state.modale && location.href === url) history.back(); });
  }
}
// au doigt, sur un écran étroit, la fenêtre monte du bas : on la ferme aussi en la tirant vers le bas (par sa poignée,
// ou n'importe où quand son contenu est tout en haut)
(function tirerPourFermer() {
  const m = $("#modale");
  let depart = null, boite = null, dy = 0;
  m.addEventListener("touchstart", (ev) => {
    depart = null;
    boite = ev.target.closest(".modale-boite");
    if (!boite || ev.touches.length > 1 || !matchMedia("(max-width: 600px)").matches) return;
    const t = ev.touches[0], corps = $(".modale-corps", boite);
    if (t.clientY - boite.getBoundingClientRect().top > 48 && corps && corps.scrollTop > 0) return;
    if (ev.target.closest("input, textarea, select, [type=range]")) return;
    depart = { x: t.clientX, y: t.clientY };
    dy = 0;
  }, { passive: true });
  m.addEventListener("touchmove", (ev) => {
    if (!depart) return;
    const t = ev.touches[0], d = t.clientY - depart.y;
    if (!dy && (d < 8 || Math.abs(t.clientX - depart.x) > d)) { if (d < -4 || Math.abs(t.clientX - depart.x) > 8) depart = null; return; }
    dy = Math.max(0, d);
    boite.style.transition = "none";
    boite.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  m.addEventListener("touchend", () => {
    if (!depart || !boite) return;
    depart = null;
    if (dy > 110) { $(".modale-fermer", boite).click(); return; }
    boite.style.transition = "transform .15s ease-out";
    boite.style.transform = "";
  });
})();
// fiche d'une carte, au doigt : glisser vers la gauche ou la droite passe à la carte suivante ou précédente
(function glisserFiche() {
  const m = $("#modale");
  let x0 = null, y0 = 0;
  m.addEventListener("touchstart", (ev) => {
    x0 = ev.touches.length === 1 && $(".fiche-carte", m) && !ev.target.closest("input, textarea, select, .modale-pied") ? ev.touches[0].clientX : null;
    y0 = ev.touches[0].clientY;
  }, { passive: true });
  m.addEventListener("touchend", (ev) => {
    if (x0 == null) return;
    const t = ev.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) / 2) return;
    const b = $(`.fc-fleche[data-act="${dx < 0 ? "suiv" : "prec"}"]`, m);
    if (b && !b.hidden) b.click();
  });
})();
addEventListener("popstate", () => {
  if (!$("#modale").hidden) fermerModale(true);
  else if (history.state && history.state.modale) history.back();      // l'étape d'une fenêtre déjà fermée : on la passe
});
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { fermerModale(); fermerMenu(); } });

// ------------------------------------------------------------------ navigation
// titre de l'onglet du navigateur, la page d'abord : « Kels · Statistiques », « Recherche · « dragon » · Kels »
function majTitre() {
  if (PARTAGE) {                                   // page partagée : le titre écrit par partage.py
    document.title = routeHash().startsWith("#/a-propos") ? "L'Atelier MTG" : TITRE_PARTAGE;
    return;
  }
  const [chemin, qs] = routeHash().replace(/^#\/?/, "").split(/\?(.*)/s);
  const parts = chemin.split("/");
  let t = "Mes decks";
  if (parts[0] === "deck" && parts[1]) {
    const o = ONGLETS.find(([k]) => k === (parts[2] || "liste"));
    t = decodeURIComponent(parts[1]).replace(/^Deck /, "") + (o ? " · " + o[1] : "");
  } else if (parts[0] === "recherche") {
    const p = new URLSearchParams(qs || "");
    t = ["Recherche avancée", p.get("nom") && `« ${p.get("nom")} »`, (p.get("deck") || "").replace(/^Deck /, "")].filter(Boolean).join(" · ");
  } else if (["options", "collection", "articles"].includes(parts[0]) || (parts[0] === "accueil" && SITE_APPLI) || (parts[0] === "compte" && TELEPHONE)) {
    t = { options: "Options", collection: parts[1] === "historique" ? "Historique · Collection" : "Collection", articles: "Rédaction", accueil: "Accueil",
      compte: "Mon compte" }[parts[0]];
  } else if (parts[0] === "proxies") {
    t = "Proxies · " + (new URLSearchParams(qs || "").get("deck") || "").replace(/^Deck /, "");
  } else if (parts[0] === "carte") t = etat.titreCarte || "Carte";
  document.title = t + " — Atelier MTG";
}

async function route() {
  if (PAGE_ECRITE) return;                         // un article, un outil, ou leur liste : déjà écrits, rien à dessiner
  fermerMenu();
  if (!$("#modale").hidden) fermerModale();
  cacherApercu();
  if (TELEPHONE) document.documentElement.classList.toggle("appli-prete", !!TELEPHONE.pret);
  if (SITE_APPLI) {                                // un module à associer (vueModule) : gardé le temps de se connecter
    const m = routeActuelle.match(/^#\/module\/(\d+)\/([^/?]+)/);
    try {
      if (m && !TELEPHONE.pret) sessionStorage.setItem("atelier-module-attente", `${m[1]}/${m[2]}`);
      const a = TELEPHONE.pret && !m && sessionStorage.getItem("atelier-module-attente");
      if (a) { sessionStorage.removeItem("atelier-module-attente"); routeActuelle = "#/module/" + a; }
    } catch (_) { /* stockage refusé : l'Atelier du PC rouvrira cette page */ }
  }
  if (TELEPHONE && !TELEPHONE.pret) return TELEPHONE.attente(vue);     // téléphone pas encore relié, ou decks en route
  if (SITE_APPLI) claudeDemande();
  if (SITE_APPLI) await appliquerDemande();
  if (SITE_APPLI) {
    const s = routeActuelle.match(/^#\/slug\/([^/?]+)\/?(.*)$/s);
    if (s) {
      const id = TELEPHONE.deckDeSlug(s[1]);
      routeActuelle = id ? `#/deck/${enc(id)}${s[2] ? "/" + s[2] : ""}` : "#/";
      if (!id) toast("Ce deck n'existe plus.");
    }
    const voulue = new URL(adresseDeRoute(routeActuelle), location.href).href;
    if (location.href !== voulue) history.replaceState(history.state, "", voulue);
  }
  if (/^#\/classeur(\?|$)/.test(routeHash())) remplacerRoute("#/collection");          // l'ancienne adresse
  if (reglagesEnCompte() && /^#\/options(\?|$)/.test(routeHash())) remplacerRoute("#/compte");   // ses réglages sont là
  majTitre();
  const [chemin, qs] = routeHash().replace(/^#\/?/, "").split(/\?(.*)/s);
  const parts = chemin.split("/");
  if (PARTAGE && PARTAGE.page === "recherche" && !parts[0]) parts[0] = "recherche";
  const ecran = parts[0] === "deck" ? "deck/" + parts[1] : parts[0];      // un autre écran s'ouvre en haut de page
  if (ecran !== etat.ecran) { etat.ecran = ecran; scrollTo(0, 0); }
  $("#lien-recherche").classList.toggle("actif", parts[0] === "recherche" && !new URLSearchParams(qs || "").get("deck"));   // pour un deck : son bandeau
  $("#lien-options").classList.toggle("actif", parts[0] === "options");
  $("#lien-classeur").classList.toggle("actif", parts[0] === "collection");
  if ($("#lien-decks")) $("#lien-decks").classList.toggle("actif", !CHEZ_UN_AUTRE && (!parts[0] || parts[0] === "deck"));   // chez un autre : ses decks à lui
  vue.classList.toggle("vue-large", ["recherche", "options", "collection", "proxies", "articles"].includes(parts[0]));
  vue.classList.remove("vue-pleine");                       // la page « C'est quoi » la remet : son en-tête prend toute la largeur
  document.body.classList.toggle("impression", parts[0] === "proxies");   // à l'impression, rien d'autre que les feuilles
  try {
    if (PARTAGE && PARTAGE.page === "carte" && !parts[0]) await vueCarte(PARTAGE.carte.slug);
    else if (PARTAGE && parts[0] === "a-propos" && PARTAGE.page !== "a-propos")                              // ancienne adresse
      location.replace(A_PROPOS + (parts[1] === "installation" ? "#module-claude" : ""));
    else if (parts[0] === "a-propos") vueAPropos(parts[1] === "installation");
    else if (PARTAGE && PARTAGE.page === "a-propos" && (!parts[0] || ["installation", "module-claude"].includes(parts[0]))) vueAPropos(!!parts[0]);
    else if (PARTAGE && parts[0] === "recherche" && PARTAGE.recherche) location.replace(PARTAGE.recherche);   // page d'accueil
    else if (PARTAGE && parts[0] === "recherche" && !BASE_WEB) vueRechercheVitrine();
    else if (PARTAGE && PARTAGE.deck) await vueDeck(PARTAGE.deck, (parts[0] === "deck" && parts[2]) || "liste",
      parts[0] === "deck" && parts[2] === "suggestions" && parts[3] ? parts[3] : null);   // « Trouver d'autres combos »
    else if (PARTAGE && parts[0] === "deck" && parts[1]) location.replace(lienDeck(decodeURIComponent(parts[1])));
    else if (parts[0] === "recherche") await vueRecherche(new URLSearchParams(qs || ""));
    else if (parts[0] === "carte" && parts[1]) await vueCarte(parts[1]);
    else if (window.TELEPHONE && !PARTAGE && parts[0] === "compte") vueCompte();
    else if (window.TELEPHONE && !PARTAGE && parts[0] === "deconnexion") await deconnexionDemandee();
    else if (window.TELEPHONE && !PARTAGE && parts[0] === "module") await vueModule(parts[1], parts[2]);
    else if (window.TELEPHONE && !PARTAGE && parts[0] === "articles") await vueArticles(parts[1]);
    else if (SITE_APPLI && parts[0] === "accueil") await vueAccueilAppli();
    else if (!PARTAGE && parts[0] === "options") await vueOptions();
    else if (!PARTAGE && parts[0] === "collection" && parts[1] === "historique") await vueHistoriqueCollection(new URLSearchParams(qs || ""));
    else if (!PARTAGE && parts[0] === "collection") await vueCollection(new URLSearchParams(qs || ""));
    else if (!PARTAGE && parts[0] === "proxies") await vueProxies(new URLSearchParams(qs || ""));
    else if (parts[0] === "deck" && parts[1]) await vueDeck(decodeURIComponent(parts[1]), parts[2] || "liste", parts[3] ? decodeURIComponent(parts[3]) : null);
    else await vueAccueil();
  } catch (e) {
    vue.innerHTML = `<p class="erreur">${esc(e.message || e)}</p>`;
  }
  majTitre();                                      // la vue a pu compléter l'adresse
  barreAppli(parts, qs);
}
if (SITE_APPLI) {
  // un lien « #/… » envoie popstate puis hashchange, quand route() a déjà réécrit l'adresse ; l'ordre des tâches varie
  // (Firefox : un minuteur posé dans popstate passe avant hashchange). La route se relit donc toujours dans l'adresse,
  // et une route déjà affichée ne se rouvre pas ; un lien vers la page affichée ne fait que remettre son adresse
  const suivreAdresse = () => {
    if (history.state && history.state.modale && $("#modale").hidden) return;     // l'étape d'une fenêtre fermée : passée
    const r = routeDepuisAdresse();
    if (r !== routeActuelle) { routeActuelle = r; route(); return; }
    const voulue = new URL(adresseDeRoute(r), location.href).href;
    if (location.href !== voulue) history.replaceState(history.state, "", voulue);
  };
  addEventListener("popstate", suivreAdresse);
  addEventListener("hashchange", suivreAdresse);
} else window.addEventListener("hashchange", route);

// « Tymna the Weaver + Thrasios, Triton Hero » : les deux commandants d'un deck à partenaires
const nomsCommandants = (d) => ((d.commandants && d.commandants.length) ? d.commandants : d.commandant ? [d.commandant] : []).join(" + ");
const identiteHtml = (ident) => ident == null ? "" : (ident.length ? ident.map(symbole).join("") : symbole("C"));

// « récent » = liste modifiée récemment (ouvrir un deck sans le modifier ne le fait pas remonter)
const recence = (d) => (d.modifie || 0) * 1000;

async function listeDecks() {
  if (!etat.decks.length) etat.decks = await api("/api/decks");
  return etat.decks;
}

// ------------------------------------------------------------------ champ du haut (Ctrl+K) : une carte, comme sur Magic-Ville, ou un deck
// Le deck de la page (ou celui lié à la recherche) sert à marquer les cartes qu'il contient et à y ajouter la carte choisie.
// (deckDeLaPage, plus bas, est celui de la discussion : un nom de deck, pas le deck.)
function deckOuvert() {
  if (routeHash().startsWith("#/recherche")) return rch.deck || null;
  if (routeHash().startsWith("#/deck/") && etat.deck) return etat.deck;
  return null;
}

(function champDuHaut() {
  const champ = $("#aller"), liste = $("#aller-liste");
  let items = [], actif = 0, numero = 0, minuteur;
  const fermer = () => { liste.hidden = true; champ.value = ""; liste.innerHTML = ""; items = []; numero++; };
  const marque = () => $$(".aller-item", liste).forEach((el, i) => el.classList.toggle("choisi", i === actif));
  const tous = (q) => {
    const d = deckOuvert();
    return ((PARTAGE && PARTAGE.recherche) || "") + "#/recherche?" + new URLSearchParams({ nom: q, r: "1", ...(d ? { deck: d.id } : {}) });
  };
  const rendre = async () => {
    const k = ++numero;
    const brut = champ.value.trim(), q = sansAccent(brut);
    const deck = deckOuvert();
    const [ds, cartes] = await Promise.all([listeDecks(),
      q.length >= 2 ? api("/api/recherche/noms?q=" + enc(brut) + (deck ? "&deck=" + enc(deck.id) : "")).catch(() => []) : Promise.resolve([])]);
    // rien trouvé : la base de cartes est peut-être encore en construction (premier lancement), ou en route (site de l'Atelier)
    const base = q.length >= 2 && !cartes.length ? await api("/api/recherche/base").catch(() => null) : null;
    const enConstruction = !!base && !base.prete, cb = (base && base.construction) || {};
    if (k !== numero) return;
    const score = (d) => !q ? 0 : sansAccent(d.titre).startsWith(q) ? 0 : sansAccent(d.titre).includes(q) ? 1 : 2;
    // avant de taper, dans l'appli en ligne : les derniers articles du site, puis ses decks
    const arts = SITE_APPLI && !q ? ARTICLES.slice(0, 3) : [], lus = articlesLus();
    const decksTrouves = ds.filter((d) => !q || sansAccent(`${d.titre} ${nomsCommandants(d)}`).includes(q))
      .sort((a, b) => score(a) - score(b) || recence(b) - recence(a) || a.titre.localeCompare(b.titre)).slice(0, q ? 4 : arts.length ? 5 : 10);
    items = [...arts.map((a) => ({ article: a })), ...cartes.map((c, i) => ({ carte: c, i, cartes })), ...decksTrouves.map((d) => ({ deck: d }))];
    actif = 0;
    const ligneCarte = (it, n) => {
      const c = it.carte, cher = (c.prix || 0) > BUDGET;
      return `<button type="button" class="aller-item aller-carte ${n === actif ? "choisi" : ""}" data-n="${n}" role="option"
          data-image="${esc(c.image)}" data-legende="${esc(`${c.fr || c.nom} — ${prixRch(c)}`)}" ${cher ? 'data-cher="1"' : ""}>
        <span class="aller-cout">${mana(c.cout)}</span>
        <span class="aller-nom">${esc(c.fr || c.nom)}${c.fr && c.fr !== c.nom ? ` <span class="aller-vo">${esc(c.nom)}</span>` : ""}</span>
        <span class="aller-cmd">${esc(c.type_fr || c.type)} · <span class="${cher ? "cher" : ""}">${prixRch(c)}</span>${c.dans ? ` · <span class="ok">${c.dans === "maybe" ? "au Maybeboard" : "dans le deck"}</span>` : ""}</span>
      </button>`;
    };
    const ligneDeck = (it, n) => `<a href="#/deck/${enc(it.deck.id)}" class="aller-item ${n === actif ? "choisi" : ""}" role="option" data-n="${n}">
        <span class="identite">${identiteHtml(it.deck.identite)}</span>
        <span class="aller-nom">${esc(it.deck.titre)}</span>
        <span class="aller-cmd">${esc(nomsCommandants(it.deck))}</span>
      </a>`;
    const ligneArticle = (it, n) => `<a href="${esc(it.article.url)}" class="aller-item aller-article ${n === actif ? "choisi" : ""}" role="option" data-n="${n}">
        ${ico("journal")}<span class="aller-nom">${esc(it.article.titre)}</span>
        ${articleNouveau(it.article, lus) ? BADGE_NOUVEAU : `<span class="aller-date">${dateArticle(it.article.publie, true)}</span>`}
      </a>`;
    const na = arts.length, nc = cartes.length;
    liste.innerHTML = (na ? `<div class="aller-section">Articles</div>` + items.slice(0, na).map(ligneArticle).join("")
        + `<div class="aller-pied petit"><a href="${ARTICLES_URL}">Tous les articles →</a></div>` : "")
      + (q.length >= 2 ? `<div class="aller-section">Cartes</div>` + (nc ? items.slice(0, nc).map(ligneCarte).join("")
        : enConstruction && BASE_WEB ? (cb.erreur ? `<div class="aller-vide petit erreur">${esc(cb.erreur)}</div>`
          : `<div class="aller-vide petit muet">La base de cartes arrive${cb.total ? ` · ${Math.round((100 * cb.fait) / cb.total)}%` : "…"}
              ${barreProg(cb.total ? Math.round((100 * cb.fait) / cb.total) : null, "fine")}</div>`)
        : enConstruction ? `<div class="aller-vide petit">La base de cartes ${TELEPHONE ? "arrive" : "se construit"} : la recherche marchera quand elle sera prête.
            <a href="${esc(tous(brut))}">Voir l'avancement →</a></div>`
        : `<div class="aller-vide muet petit">Aucune carte.</div>`) : "")
      + (decksTrouves.length ? (q.length >= 2 || na ? `<div class="aller-section">Decks</div>` : "") + items.slice(na + nc).map((it, j) => ligneDeck(it, na + nc + j)).join("") : "")
      + (q.length >= 2 && !enConstruction ? `<div class="aller-pied petit"><a href="${esc(tous(brut))}">Toutes les cartes « ${esc(brut)} » →</a></div>` : "");
    liste.hidden = !liste.innerHTML;
    if (enConstruction && BASE_WEB && !cb.erreur) setTimeout(() => { if (k === numero && document.activeElement === champ) rendre(); }, 300);
    // plus large que le champ : sur un écran étroit, elle se décale vers la gauche pour ne pas dépasser à droite
    // (largeur de la page, pas innerWidth : sur téléphone, innerWidth grandit avec ce qui dépasse)
    liste.style.left = "";
    if (!liste.hidden) {
      const r = liste.getBoundingClientRect(), larg = document.documentElement.clientWidth;
      if (r.right > larg - 8) liste.style.left = Math.max(8 - r.left, larg - 8 - r.right) + "px";
    }
  };
  const choisir = (it) => {
    if (!it) return;
    if (it.article) { location.href = it.article.url; return; }
    if (it.deck) { location.hash = `#/deck/${enc(it.deck.id)}`; fermer(); champ.blur(); return; }
    fermer();
    champ.blur();
    const d = deckOuvert();
    ficheRecherche(it.i, { liste: it.cartes, deck: d });
  };
  champ.addEventListener("focus", rendre);
  champ.addEventListener("input", () => { clearTimeout(minuteur); minuteur = setTimeout(rendre, 120); });
  champ.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (items.length) { actif = (actif + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; marque(); }
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      if (items[actif]) choisir(items[actif]);
      else if (champ.value.trim().length >= 2) { location.hash = tous(champ.value.trim()); fermer(); champ.blur(); }
    } else if (ev.key === "Escape") { fermer(); champ.blur(); }
  });
  liste.addEventListener("mousemove", (ev) => {
    const a = ev.target.closest(".aller-item");
    if (a && +a.dataset.n !== actif) { actif = +a.dataset.n; marque(); }
  });
  liste.addEventListener("mousedown", (ev) => { if (ev.target.closest(".aller-item, .aller-pied a")) ev.preventDefault(); });   // le champ garde la main
  liste.addEventListener("click", (ev) => {
    const b = ev.target.closest("button.aller-item");
    if (b) choisir(items[+b.dataset.n]);
  });
  document.addEventListener("click", (ev) => {
    if (ev.target.closest(".aller-liste a")) fermer();
    else if (!ev.target.closest(".aller")) liste.hidden = true;
  });
  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); champ.focus(); champ.select(); }
  });
})();

// ------------------------------------------------------------------ accueil
const TRIS_DECKS = {
  recent: (a, b) => recence(b) - recence(a) || a.titre.localeCompare(b.titre),
  nom: (a, b) => a.titre.localeCompare(b.titre),
  prix: (a, b) => b.prix_total - a.prix_total,
  gc: (a, b) => b.gc.length - a.gc.length || a.titre.localeCompare(b.titre),
};
const NOMS_COULEURS = { W: "blanc", U: "bleu", B: "noir", R: "rouge", G: "vert", C: "incolore" };

async function vueAccueil() {
  vue.innerHTML = `<p class="chargement">Chargement des decks…</p>`;
  const [ds, corbeille] = await Promise.all([api("/api/decks"), api("/api/corbeille")]);
  etat.decks = ds;
  etat.couleurs ||= [];
  const decksSupprimes = corbeille.length ? `
      <details class="panneau"><summary>Decks supprimés (${corbeille.length})</summary>
        <table class="tableau" style="margin-top:.6rem"><tbody>
          ${corbeille.map((c, i) => `<tr><td><strong>${esc(c.nom.replace(/^Deck /, ""))}</strong> <span class="muet petit">supprimé le ${esc(c.date)}</span></td>
            <td class="num"><button class="btn btn-petit" data-recup="${i}">${ico("annuler")}Récupérer</button></td></tr>`).join("")}
        </tbody></table>
      </details>` : "";
  if (!ds.length && (PC || (TELEPHONE && TELEPHONE.local))) {      // premier lancement, ou nouveau PC : les façons de commencer
    vue.innerHTML = `<div class="titre-page"><h1>${esc(MES_DECKS)}</h1></div>
      <div class="accueil-vide">
        <button type="button" class="av-choix" id="av-creer">${ico("plus")}<strong>Créer mon premier deck</strong>
          <span>À partir de son commandant, ou d'une liste copiée depuis Moxfield, Archidekt ou MTG Arena.</span></button>
        ${PC ? `<button type="button" class="av-choix" id="av-recuperer">${ico("nuage")}<strong>Récupérer mes decks</strong>
          <span>Depuis ton compte Atelier MTG.</span></button>` : ""}
        <button type="button" class="av-choix" id="av-importer">${ico("dossier")}<strong>Importer mes decks</strong>
          <span>Exportés de ManaBox, Moxfield, Archidekt… : un fichier par deck.</span></button>
      </div>${decksSupprimes}`;
    $("#av-creer").onclick = modaleNouveauDeck;
    $("#av-importer").onclick = modaleImportDecks;
    if ($("#av-recuperer")) $("#av-recuperer").onclick = () => modaleCompte("recuperer", () => route());
    brancherCorbeille(corbeille);
    return;
  }
  vue.innerHTML = `
    <div class="titre-page">
      <h1>${esc(MES_DECKS)}</h1>
      <span id="etat-sauvegarde"></span>
      <button class="btn btn-accent ecrit" id="btn-nouveau">${ico("plus")}Nouveau deck</button>
    </div>
    <div id="bandeau-sauvegarde"></div>
    <div class="barre-outils repliable ${(etat.couleurs || []).length ? "ouvert" : ""}">
      <input class="champ filtre" id="d-filtre" type="search" placeholder="Chercher un deck, un commandant ou une carte…" value="${esc(etat.filtreDecks || "")}" aria-label="Chercher un deck">
      <span class="outil pli"><span class="petit muet">Couleurs</span>
        <span class="choix-couleurs">${["W", "U", "B", "R", "G", "C"].map((x) => `<button type="button" class="couleur ${etat.couleurs.includes(x) ? "actif" : ""}"
          data-couleur="${x}" aria-pressed="${etat.couleurs.includes(x)}" title="${x === "C" ? "Decks incolores" : `Decks qui jouent le ${NOMS_COULEURS[x]}`}">${symbole(x)}</button>`).join("")}</span></span>
      <label class="outil pli petit muet">Trier par
        <select class="champ champ-petit" id="d-tri">${[["recent", "récents"], ["nom", "nom"], ["prix", "prix"], ["gc", "Game Changers"]].map(([v, l]) =>
          `<option value="${v}" ${PREF.get("tri-decks", "recent") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${segments("vue-decks", [["grille", "Grille", "grille"], ["liste", "Liste", "liste"]], "grille")}
      ${boutonPlis("Couleurs et tri", (etat.couleurs || []).length > 0)}
    </div>
    <div id="d-resultats"></div>
    ${decksSupprimes}`;
  $("#btn-nouveau").onclick = modaleNouveauDeck;
  if (PC) etatCompte($("#etat-sauvegarde"), $("#bandeau-sauvegarde"));
  const zone = $("#d-resultats");
  let cartes = {}, numero = 0, minuteur;
  const rendre = () => rendreDecks(zone, cartes);
  const chercheCartes = async () => {           // « dans quel deck j'ai mis Sol Ring ? »
    const k = ++numero;
    const q = (etat.filtreDecks || "").trim();
    cartes = {};
    if (q.length >= 3) {
      try { const r = await api("/api/recherche-cartes?q=" + enc(q)); if (k === numero) cartes = r; } catch (_) {}
    }
    if (k === numero) rendre();
  };
  rendre();
  if ((etat.filtreDecks || "").trim().length >= 3) chercheCartes();
  $("#d-filtre").addEventListener("input", (ev) => {
    etat.filtreDecks = ev.target.value;
    rendre();
    clearTimeout(minuteur);
    minuteur = setTimeout(chercheCartes, 300);
  });
  $$(".couleur").forEach((b) => b.addEventListener("click", () => {
    const x = b.dataset.couleur;
    etat.couleurs = etat.couleurs.includes(x) ? etat.couleurs.filter((y) => y !== x) : [...etat.couleurs, x];
    b.classList.toggle("actif", etat.couleurs.includes(x));
    b.setAttribute("aria-pressed", etat.couleurs.includes(x));
    rendre();
  }));
  $("#d-tri").onchange = (ev) => { PREF.set("tri-decks", ev.target.value); rendre(); };
  $$(".barre-outils .segments button").forEach((b) => b.addEventListener("click", () => {
    PREF.set(b.dataset.pref, b.dataset.val);
    $$(".barre-outils .segments button").forEach((x) => { x.classList.toggle("actif", x === b); x.setAttribute("aria-pressed", x === b); });
    rendre();
  }));
  zone.addEventListener("click", (ev) => {        // une ligne du tableau entière ouvre le deck
    const tr = ev.target.closest("tr[data-deck]");
    if (tr && !ev.target.closest("a")) location.href = lienDeck(tr.dataset.deck);
  });
  brancherCorbeille(corbeille);
}

// l'accueil de l'appli en ligne (#/accueil, où mène le logo) : ses derniers decks, les derniers articles du site, puis
// ses outils. Sur téléphone, les decks et les outils en lignes, le premier article en grand
async function vueAccueilAppli() {
  vue.innerHTML = `<p class="chargement">Chargement des decks…</p>`;
  const ds = await api("/api/decks");
  etat.decks = ds;
  const lus = articlesLus();
  const tete = (titre, lien, libelle) => `<div class="acc-tete"><h2>${titre}</h2>${lien ? `<a class="acc-tous" href="${lien}">${libelle} →</a>` : ""}</div>`;
  const ligneDeck = (d) => `<a class="acc-deck" href="${esc(lienDeck(d.id))}">
      ${d.art ? `<img class="acc-deck-art" src="${esc(d.art)}" alt="" loading="lazy">` : `<span class="acc-deck-art"></span>`}
      <span class="acc-deck-texte"><span class="acc-deck-titre">${esc(d.titre)} <span class="identite">${identiteHtml(d.identite)}</span></span>
        <span class="muet petit">${esc(nomsCommandants(d) || "pas encore de commandant")}</span></span></a>`;
  const article = (a) => `<a class="acc-art" href="${esc(a.url)}">
      ${a.image ? `<img class="acc-art-img" src="${esc(a.image)}" alt="" loading="lazy" decoding="async">` : ""}
      <span class="acc-art-texte"><span class="acc-art-meta">${articleNouveau(a, lus) ? BADGE_NOUVEAU : ""}<span>${[a.categorie, dateArticle(a.publie, ECRAN_TELEPHONE)].filter(Boolean).map(esc).join(" · ")}</span></span>
        <span class="acc-art-titre">${esc(a.titre)}</span></span></a>`;
  const recents = [...ds].sort(TRIS_DECKS.recent).slice(0, ECRAN_TELEPHONE ? 3 : 4);
  vue.innerHTML = `<div class="accueil-appli">
    <section class="acc-section">${tete(esc(MES_DECKS), ds.length ? "#/" : "", "Tous mes decks")}
      ${!ds.length ? `<div class="accueil-vide">
          <button type="button" class="av-choix" id="av-creer">${ico("plus")}<strong>Créer mon premier deck</strong>
            <span>À partir de son commandant, ou d'une liste copiée depuis Moxfield, Archidekt ou MTG Arena.</span></button>
          <button type="button" class="av-choix" id="av-importer">${ico("dossier")}<strong>Importer mes decks</strong>
            <span>Exportés de ManaBox, Moxfield, Archidekt… : un fichier par deck.</span></button></div>`
        : ECRAN_TELEPHONE ? `<div class="acc-decks-lignes">${recents.map(ligneDeck).join("")}</div>`
        : `<div class="grille-decks acc-decks">${recents.map((d) => carteDeck(d)).join("")}</div>`}
    </section>
    ${ARTICLES.length ? `<section class="acc-section">${tete("Articles", ARTICLES_URL, "Tous les articles")}
      <div class="acc-articles">${ARTICLES.map(article).join("")}</div></section>` : ""}
    <section class="acc-section">${tete("Outils", OUTILS_URL, "Tous les outils")}
      <div class="acc-outils">${OUTILS_SITE.filter((o) => o.adresse).map(lienOutil).join("")}</div></section>
  </div>`;
  if ($("#av-creer")) { $("#av-creer").onclick = modaleNouveauDeck; $("#av-importer").onclick = modaleImportDecks; }
}

function brancherCorbeille(corbeille) {
  $$("[data-recup]").forEach((b) => b.addEventListener("click", async () => {
    try {
      const r = await api("/api/corbeille/recuperer", { method: "POST", body: { fichier: corbeille[+b.dataset.recup].fichier } });
      if (r.id) { toast("Deck récupéré."); location.hash = `#/deck/${enc(r.id)}`; }
      else { toast(r.message || "Deck récupéré.", 6000); b.disabled = true; }   // relié : il revient par le PC
    } catch (e) { erreur(e); }
  }));
}

// les chiffres d'un deck (accueil et en-tête du deck) ; le Maybeboard n'y figure pas. En court (chf-c : sur les cartes
// des decks et l'en-tête au téléphone), sur une ligne : « 100/100 · 163,30 € · B4 · 0 GC »
function chiffresDeck(d) {
  const complet = d.total === 100;
  const al = Object.entries(d.alertes || {});
  return `
    <span class="badge ${complet ? "badge-ok" : "badge-alerte"}" title="${d.total} cartes sur 100"><span class="chf-l">${d.total} / 100 cartes</span><span class="chf-c">${d.total}/100</span></span>
    <span class="badge">${euros(d.prix_total)}</span>
    ${d.bracket ? `<span class="badge badge-bracket" title="${esc([`Bracket ${d.bracket}`, ...(d.bracket_raisons || [])].join("\n"))}">${ico("bracket")}<span class="chf-l">Bracket ${d.bracket}</span><span class="chf-c">B${d.bracket}</span></span>` : ""}
    <span class="badge ${d.gc.length ? "badge-gc" : ""}" title="${d.gc.length} Game Changer${d.gc.length > 1 ? "s" : ""}${d.gc.length ? " : " + esc(d.gc.join(", ")) : ""}"><span class="chf-l">${d.gc.length} Game Changer${d.gc.length > 1 ? "s" : ""}</span><span class="chf-c">${d.gc.length} GC</span></span>
    ${!d.commandant ? `<span class="badge badge-alerte">pas de commandant</span>` : ""}
    ${al.length ? `<span class="badge badge-alerte" title="${esc(al.map(([n, a]) => `${n} : ${a.join(", ")}`).join("\n"))}">${al.length} carte${al.length > 1 ? "s" : ""} hors règles</span>` : ""}`;
}

function contientHtml(noms) {
  return noms && noms.length ? `<div class="contient petit">contient ${noms.map((n) => `<strong>${nc(n)}</strong>`).join(", ")}</div>` : "";
}

function carteDeck(d, noms) {
  return `
    <a class="carte-deck" href="${esc(lienDeck(d.id))}">
      ${d.art ? `<img class="art" src="${esc(d.art)}" alt="" loading="lazy">` : `<div class="art"></div>`}
      <div class="corps">
        <div class="titre">${esc(d.titre)} <span class="identite">${identiteHtml(d.identite)}</span></div>
        <div class="muet petit">${esc(nomsCommandants(d) || "pas encore de commandant")}</div>
        <div class="chiffres">${chiffresDeck(d)}</div>
        ${d.note ? `<div class="petit muet">${esc(d.note)}</div>` : ""}
        ${contientHtml(noms)}
      </div>
    </a>`;
}

function dateCourte(s) {
  return s ? new Date(s * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—";
}

// liste des decks filtrée (nom, commandant, carte contenue, couleurs) et triée, en grille ou en tableau
function rendreDecks(zone, cartes) {
  const q = sansAccent((etat.filtreDecks || "").trim());
  const coul = etat.couleurs || [];
  const ds = etat.decks.filter((d) => {
    const ident = d.identite || [];
    if (coul.includes("C") ? ident.length > 0 : !coul.every((x) => ident.includes(x))) return false;
    return !q || sansAccent(`${d.titre} ${nomsCommandants(d)}`).includes(q) || cartes[d.id];
  }).sort(TRIS_DECKS[PREF.get("tri-decks", "recent")] || TRIS_DECKS.recent);
  if (!etat.decks.length) { zone.innerHTML = `<p class="muet">Aucun deck.</p>`; return; }
  if (!ds.length) { zone.innerHTML = `<p class="muet">Aucun deck ne correspond.</p>`; return; }
  const noms = (d) => sansAccent(`${d.titre} ${nomsCommandants(d)}`).includes(q) ? null : cartes[d.id];
  if (PREF.get("vue-decks", "grille") === "liste") {
    zone.innerHTML = `<table class="tableau tableau-decks">
      <thead><tr><th>Deck</th><th>Couleurs</th><th class="num">Cartes</th><th class="num">Prix</th><th class="num">Bracket</th><th class="num">Game Changers</th><th class="num">Modifié</th></tr></thead>
      <tbody>${ds.map((d) => `<tr data-deck="${esc(d.id)}">
        <td><a href="${esc(lienDeck(d.id))}"><strong>${esc(d.titre)}</strong></a><div class="muet petit">${esc(nomsCommandants(d) || "pas encore de commandant")}</div>${contientHtml(noms(d))}</td>
        <td><span class="identite">${identiteHtml(d.identite)}</span></td>
        <td class="num ${d.total === 100 ? "" : "alerte-texte"}">${d.total}</td>
        <td class="num">${euros(d.prix_total)}</td>
        <td class="num" title="${esc((d.bracket_raisons || []).join("\n"))}">${d.bracket || ""}</td>
        <td class="num">${d.gc.length || ""}</td>
        <td class="num muet">${dateCourte(d.modifie)}</td></tr>`).join("")}</tbody></table>`;
  } else {
    zone.innerHTML = `<div class="grille-decks">${ds.map((d) => carteDeck(d, noms(d))).join("")}</div>`;
  }
}

function modaleNouveauDeck() {
  let cmd = null, rech = null;
  ouvrirModale(`
    <h2>Nouveau deck</h2>
    <label class="bloc">Nom du deck<input class="champ" id="nd-nom" maxlength="60"></label>
    <div class="bloc"><div>Commandant</div>
      <div id="nd-cmd"></div><div id="nd-rech"></div></div>
    <details class="bloc"><summary>Coller une liste</summary>
      <textarea class="champ" id="nd-liste" rows="8" placeholder="1x Sol Ring [Ramp]&#10;1 Arcane Signet&#10;10 Mountain&#10;…"></textarea>
    </details>
    <div class="boutons"><button class="btn btn-discret a-gauche" id="nd-importer">${ico("dossier")}Importer des fichiers…</button>
      <button class="btn btn-accent" id="ok">Créer le deck</button></div>`, (b) => {
    $("#nd-importer", b).onclick = modaleImportDecks;
    const montreCmd = () => {
      $("#nd-cmd", b).innerHTML = cmd ? `
        <div class="cmd-choisi">
          <img src="${esc(cmd.image)}" alt="" data-image="${esc(cmd.image)}">
          <div><strong>${esc(cmd.fr || cmd.nom)}</strong> ${mana(cmd.cout)}${cmd.fr && cmd.fr !== cmd.nom ? `<div class="muet petit">${esc(cmd.nom)}</div>` : ""}
            <div class="muet petit">${esc(cmd.type_fr || cmd.type || "")}</div></div>
          <button class="btn btn-petit" id="nd-autre">Changer</button>
        </div>` : "";
      $("#nd-rech", b).hidden = !!cmd;
      if (cmd) $("#nd-autre", b).onclick = () => { cmd = null; montreCmd(); rech.vider(); };
    };
    rech = rechercheCarte($("#nd-rech", b), { deck: () => null,
      surChoix: (x) => { cmd = x; montreCmd(); } });
    $("#ok", b).onclick = async () => {
      const ok = $("#ok", b);
      try {
        ok.disabled = true;
        ok.textContent = "Création…";
        const r = await api("/api/decks", { method: "POST", body: { nom: $("#nd-nom", b).value, commandant: cmd ? cmd.nom : "", liste: $("#nd-liste", b).value } });
        fermerModale();
        etat.decks = await api("/api/decks");
        location.hash = `#/deck/${enc(r.id)}`;
        toast("Deck créé.");
      } catch (e) {
        erreur(e);
        ok.disabled = false;
        ok.textContent = "Créer le deck";
      }
    };
  });
}

// plusieurs decks d'un coup, exportés d'une autre appli (ManaBox, Moxfield, Archidekt…) : un fichier par deck, qui lui
// donne son nom. Déjà montés (coché) : leurs cartes sont notées comme là, dans l'onglet Achats.
// sur le PC, aussi le fichier « Enregistrer dans un fichier » de l'appli : tous ses decks d'un coup (decks.importer_appli)
const CHOIX_IMPORT = `Choisir les fichiers (.txt, .csv, .dec, .dck, .cod…, un par deck${PC || TELEPHONE ? ", ou la sauvegarde de l'appli" : ""})`;
// le texte d'un fichier : UTF-8, sinon Windows-1252 (les vieux formats, .dec d'Apprentice, .mwDeck de Magic Workstation)
async function texteFichier(f) {
  const o = await f.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(o); } catch (_) { return new TextDecoder("windows-1252").decode(o); }
}
function modaleImportDecks() {
  ouvrirModale(`
    <h2>Importer des decks</h2>
    <label class="import-zone"><input type="file" class="fichier-cache" id="im-fichiers" multiple accept=".txt,.csv,.dec,.mwdeck,.dck,.cod,.dek,text/plain,text/csv${PC || TELEPHONE ? ",.json,application/json" : ""}">
      ${ico("dossier")}<span id="im-choix">${CHOIX_IMPORT}</span></label>
    <label class="petit"><input type="checkbox" id="im-montes" checked> Decks déjà montés</label>
    <div id="im-res"></div>
    <div class="boutons"><button class="btn btn-accent" id="ok" disabled>Importer</button></div>`, (b) => {
    let fichiers = [];
    const ok = $("#ok", b);
    $("#im-fichiers", b).onchange = async (ev) => {
      fichiers = await Promise.all([...ev.target.files].map(async (f) => ({ nom: f.name, texte: await texteFichier(f) })));
      $("#im-choix", b).textContent = fichiers.length
        ? `${fichiers.length} fichier${fichiers.length > 1 ? "s" : ""} : ${fichiers.map((f) => f.nom).join(", ")}`
        : CHOIX_IMPORT;
      ok.disabled = !fichiers.length;
    };
    ok.onclick = async () => {
      ok.disabled = true;
      ok.textContent = "Import…";
      try {
        const r = await api("/api/decks/importer", { method: "POST", body: { fichiers, montes: $("#im-montes", b).checked } });
        etat.decks = await api("/api/decks");
        const fini = () => {
          fermerModale();
          if (r.decks.length === 1) location.hash = `#/deck/${enc(r.decks[0])}`;
          else if (routeHash().replace(/^#\/?/, "")) location.hash = "#/";
          else route();
        };
        const deja = (r.deja || []).length, la = deja ? ` ${deja > 1 ? `${deja} étaient` : "1 était"} déjà là.` : "";
        if (!r.echecs.length) {
          fini();
          return toast(`${r.decks.length} deck${r.decks.length > 1 ? "s" : ""} importé${r.decks.length > 1 ? "s" : ""}.${la}`);
        }
        $("#im-res", b).innerHTML = `<p class="petit">${r.decks.length} deck${r.decks.length > 1 ? "s" : ""} importé${r.decks.length > 1 ? "s" : ""}.${la} Pas importés :</p>
          <ul class="petit">${r.echecs.map((x) => `<li>${esc(x.nom)} : ${esc(x.erreur)}</li>`).join("")}</ul>`;
        ok.disabled = false;
        ok.textContent = "OK";
        ok.onclick = fini;
      } catch (e) {
        erreur(e);
        ok.disabled = false;
        ok.textContent = "Importer";
      }
    };
  });
}

// ------------------------------------------------------------------ page d'un deck
const ONGLETS = [["liste", "Liste"], ["suggestions", "Suggestions"],      // en page partagée : figées, sans le classeur
  ["stats", "Statistiques"], ["combos", "Combos"], ["versions", "Versions"], ["bracket", "Bracket"], ["simulation", "Simulation"],
  ...(PARTAGE ? [] : [["achats", "Achats"]])];                    // ce que j'ai et ce qu'il me manque : reste sur ce PC
ICONES.achats = ICONES.panier;

// des onglets qui dépassent : un fondu du côté où il en reste et, sur ordinateur, une flèche pour y aller (style.css › .ong-cadre)
const FLECHES_ONGLETS = ["g", "d"].map((s) => `<button type="button" class="ong-fleche ong-${s}" tabindex="-1" aria-hidden="true">${ico(s === "g" ? "precedent" : "suivant")}</button>`).join("");
function defilerOnglets(cadre) {
  const n = cadre && $(".onglets", cadre);
  if (!n) return;
  const maj = () => {
    cadre.classList.toggle("plus-g", n.scrollLeft > 2);
    cadre.classList.toggle("plus-d", n.scrollWidth - n.clientWidth - n.scrollLeft > 2);
  };
  n.addEventListener("scroll", maj, { passive: true });
  const ro = new ResizeObserver(maj);                  // la fenêtre, le panneau de Claude, les polices qui arrivent
  [n, ...n.children].forEach((x) => ro.observe(x));
  $$(".ong-fleche", cadre).forEach((b) => {
    b.onclick = () => n.scrollBy({ left: (b.classList.contains("ong-g") ? -.7 : .7) * n.clientWidth, behavior: "smooth" });
  });
  maj();
}

async function vueDeck(id, onglet, extra = null, donnees = null) {
  if (!etat.deck || etat.deck.id !== id) {
    vue.innerHTML = `<p class="chargement">Chargement du deck…</p>`;
    etat.filtre = "";
  }
  const d = donnees || await api("/api/decks/" + enc(id));
  etat.deck = d;
  const cmdsEntete = d.cartes.filter((c) => c.cat === "Commander" && c.info.image);      // deux partenaires : en éventail
  vue.innerHTML = `
    <nav class="fil" aria-label="Fil d'Ariane"><a href="${PARTAGE ? esc(PARTAGE.accueil) : "#/"}">${esc(MES_DECKS)}</a><span aria-hidden="true">›</span><span aria-current="page">${esc(d.titre)}</span></nav>
    <div class="entete-deck ${cmdsEntete.length ? "avec-cmd" : ""} ${cmdsEntete.length > 1 ? "duo" : ""}">
      <div class="bandeau" style="background-image:url('${esc(d.art)}')"></div>
      ${cmdsEntete.length ? `<div class="cmds-entete">${cmdsEntete.map((c) =>
        `<a class="cmd-entete lien-carte" href="${hrefCarte(c.nom)}" data-carte="${c.index}" aria-label="${esc(c.nom)} : fiche et actions"><img src="${esc(c.info.image)}" alt=""></a>`).join("")}</div>` : ""}
      <div class="infos">
        <div>
          <h1>${esc(d.titre)}</h1>
          <div class="muet"><span data-image="${esc(d.image_cmd)}">${esc(nomsCommandants(d) || "pas encore de commandant")}</span>
            ${d.identite ? `<span class="identite">${d.identite.length ? d.identite.map(symbole).join("") : symbole("C")}</span>` : ""}</div>
          <div class="chiffres" style="margin-top:.5rem">${chiffresDeck(d)}</div>
        </div>
        <div class="actions">
          ${PARTAGE && PARTAGE.instantane ? "" : (TELEPHONE ? `<a class="btn" data-jouer="${esc(id)}" href="${RACINE_APPLI}jouer/?deck=${enc(id)}">${ico("lancer")}Jouer</a>`
            : `<a class="btn" href="${PARTAGE ? "jouer/" : `/jouer?deck=${enc(id)}`}" target="_blank" rel="noopener">${ico("lancer")}Jouer</a>`)}
          <a class="btn ecrit" href="#/recherche?deck=${enc(id)}">${ico("chercher")}Chercher pour ce deck</a>
          <button class="btn btn-icone ouvre-menu" id="btn-deck-menu" aria-label="Autres actions sur le deck" title="Autres actions">${ico("plus_de")}</button>
        </div>
      </div>
    </div>
    ${d.note ? `<p class="note">${esc(d.note)}</p>` : ""}
    <div class="onglets-deck">
      <div class="ong-cadre"><nav class="onglets">${ONGLETS.map(([k, l]) => `<a href="#/deck/${enc(id)}/${k}" class="${k === onglet ? "actif" : ""}">${ico(k)}${l}</a>`).join("")}</nav>${FLECHES_ONGLETS}</div>
      <button class="btn btn-accent ecrit" id="btn-ajouter" title="Ajouter des cartes">${ico("plus")}<span class="txt">Ajouter des cartes</span></button>
    </div>
    <section id="contenu"></section>`;
  $("#btn-ajouter").onclick = () => modaleAjout();
  const actif = $(".onglets a.actif");                // l'onglet ouvert, en vue dans la barre qui défile (téléphone)
  if (actif) { const n = actif.parentElement; n.scrollLeft += actif.getBoundingClientRect().left - n.getBoundingClientRect().left - (n.clientWidth - actif.offsetWidth) / 2; }
  defilerOnglets($(".onglets-deck .ong-cadre"));
  $$(".cmd-entete").forEach((x) => { x.onclick = () => ouvrirCarte(d.cartes[+x.dataset.carte]); });
  $("#btn-deck-menu").onclick = (ev) => ouvrirMenu(ev.currentTarget, menuDeck(d));
  const contenu = $("#contenu");
  if (onglet === "stats") return ongletStats(contenu, d);
  if (onglet === "bracket") return ongletBracket(contenu, d);
  if (onglet === "combos") return ongletCombos(contenu, d, extra);
  if (onglet === "simulation") return ongletSimulation(contenu, d, extra);
  if (onglet === "versions" || onglet === "historique") return ongletVersions(contenu, d);
  if (onglet === "achats" && !PARTAGE) return ongletAchats(contenu, d);
  if (onglet === "suggestions") return ongletSuggestions(contenu, d, extra);
  ongletListe(contenu, d);
}

// les actions sur le deck ; dans l'appli du téléphone, aussi celles des boutons de l'en-tête (la barre du haut les remplace)
function menuDeck(d) {
  const copier = ["Copier la liste pour", ...EXPORTS.map(([fmt, lib]) => [lib, () => copierListe(fmt, lib), "", "copier"]),
    ...(PARTAGE ? [] : [["Cardmarket (à acheter)", () => copierCardmarket(d), "", "panier"]])];
  return [
    ...(ECRAN_TELEPHONE ? [["Chercher pour ce deck", () => { location.hash = `#/recherche?deck=${enc(d.id)}`; }, "", "chercher"],
      ["Jouer", () => (TELEPHONE ? ouvrirJeu(d.id) : surPC("jouer")), "", "lancer"], ...(claudeMasque() ? [] : [["Demander à Claude", () => (TELEPHONE && TELEPHONE.pc ? ouvrirChat() : surPC("claude")), "", "discussion"]]), null] : []),
    ...(PARTAGEABLE ? [["Partager le deck…", () => modaleLien(d), "", "partager"]] : []),
    ...(PARTAGE ? [] : [["Imprimer les proxies…", () => { location.hash = `#/proxies?deck=${enc(d.id)}`; }, "", "imprimer"]]),
    ...(PARTAGEABLE ? [null] : []),
    // sur le téléphone, les formats dans un second menu : le premier tient à l'écran
    ...(ECRAN_TELEPHONE ? [["Copier la liste…", () => setTimeout(() => ouvrirMenu($("#app-menu"), copier)), "", "copier"]] : copier),
    ...(PARTAGE ? [] : [null, ["Renommer…", () => modaleRenommer(d), "", "crayon"], ["Supprimer ce deck…", () => supprimerDeck(d), "btn-danger", "corbeille"]]),
  ];
}

const EXPORTS = [["archidekt", "Archidekt"], ["moxfield", "Moxfield"], ["arena", "MTG Arena"], ["mtgo", "MTGO"],
  ["simple", "Liste simple"], ["fr", "Liste en français"]];

async function copierListe(fmt, lib) {
  try {
    const txt = await api(`/api/decks/${enc(etat.deck.id)}/export?format=${fmt}`);
    await navigator.clipboard.writeText(txt);
    toast(`Liste copiée : ${lib}.`);
  } catch (e) { erreur(e); }
}

// ------------------------------------------------------------------ suggestions : cartes à proposer pour le deck (suggestions.py)
// thème du deck, combos à une carte près, classeur ; présentées comme les résultats de la recherche,
// avec une colonne Intérêt (un clic sur un en-tête trie, un second inverse), en liste ou en images
ICONES.suggestions = '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1v.1h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z"/>';
// le classeur reste sur ce PC : pas de groupe Classeur dans une page partagée
const GROUPES_SUGG = [["theme", "Thème"], ["combos", "Combos"], ...(PARTAGE ? [] : [["classeur", "Classeur"]]), ["tout", "Tout"]];
const COLONNES_SUGG = [["couleur", "Coul."], ["nom", "Nom VO"], ["nomfr", "Nom VF"], ["type", "Type"], ["ccm", "Coût"], ["note", "Intérêt"], ["prix", "Prix"]];
const TRI_SUGG_DESC = { note: true };                      // sens naturel : les plus intéressantes d'abord
const TRI_SUGG = {
  nom: () => 0,                                            // le nom départage toujours
  nomfr: (a, b) => sansAccent(a.fr || a.nom).localeCompare(sansAccent(b.fr || b.nom)),
  couleur: (a, b) => cmpListes(cleCouleur(a), cleCouleur(b)) || (a.mv || 0) - (b.mv || 0),
  ccm: (a, b) => (a.mv || 0) - (b.mv || 0),
  type: (a, b) => ORDRE_TYPES.indexOf(typeCarte(a.type)) - ORDRE_TYPES.indexOf(typeCarte(b.type)) || (a.mv || 0) - (b.mv || 0),
  note: (a, b) => a.note - b.note,
  prix: (a, b) => (a.prix ?? -1) - (b.prix ?? -1),
};

// l'intérêt de la carte pour le deck, de 1 à 5 traits
const jaugeSugg = (note) => {
  const n = Math.max(1, Math.round(note * 5));
  return `<span class="sg-jauge" role="img" aria-label="Intérêt : ${n} sur 5">${[1, 2, 3, 4, 5].map((k) => `<i class="${k <= n ? "plein" : ""}"></i>`).join("")}</span>`;
};

const badgesSugg = (x, d) => badgesRch(x, d);

function actionsSugg(x, images = false) {                  // en images : « Écarter » en icône, pour tenir sous la carte
  if (x.dans === "deck") return `<span class="badge badge-ok">✓ dans le deck</span>`;
  if (PARTAGE) return x.dans === "maybe" ? `<span class="badge">Maybeboard</span>` : "";       // page partagée : à lire seulement
  return `${x.dans === "maybe" ? `<span class="badge">Maybeboard</span>` : ""}
    <button type="button" class="btn btn-petit" data-act="ajouter" title="Ajouter au deck">${ico("plus")}Deck</button>
    ${x.dans === "maybe" ? "" : `<button type="button" class="btn btn-petit btn-discret" data-act="maybe" title="Ajouter au Maybeboard">${ico("maybe")}Maybe</button>`}
    <button type="button" class="btn btn-petit btn-discret ${images ? "btn-icone" : ""}" data-act="ecarter" title="Ne plus proposer" ${images ? 'aria-label="Écarter"' : ""}>${ico("fermer")}${images ? "" : "Écarter"}</button>`;
}

// le bracket d'une combo : celui de Commander Spellbook, mais une combo à 2 cartes met le deck en bracket 4 au moins
// (règles du 14 décembre 2026, comme bracket.py)
const bracketCombo = (c) => (c.cartes.length <= 2 ? Math.max(4, c.bracket || 0) : c.bracket);

// la seule étiquette d'une suggestion : « Combo avec … » (Commander Spellbook), qui déplie l'explication de la combo
function comboSugg(x) {
  const combos = x.combos || [];
  if (!combos.length) return "";
  const autres = combos[0].cartes.filter((n) => !combos[0].manque.includes(n));
  const titre = `Combo avec ${esc(autres.join(" + "))}${combos.length > 1 ? ` (+${combos.length - 1})` : ""}`;
  if (!combos.some((c) => c.description)) return `<div class="sg-combo"><span class="sg-puce">${titre}</span></div>`;
  return `<details class="sg-combo"><summary class="sg-puce">${titre}</summary>${combos.map((c) => `<div class="sg-combo-bloc">
    <div><strong>${c.cartes.map((n) => nc(n)).join(" + ")}</strong>
      ${c.tag || bracketCombo(c) ? `<span class="badge">${[c.tag, bracketCombo(c) ? `bracket ${bracketCombo(c)}` : ""].filter(Boolean).map(esc).join(" · ")}</span>` : ""}</div>
    ${c.produit.length ? `<div class="petit muet">${c.produit.map(esc).join(" · ")}</div>` : ""}
    ${detailsCombo(c)}</div>`).join("")}</details>`;
}

function ligneSugg(x, i, d) {
  const cher = (x.prix || 0) > BUDGET;
  const apercu = `data-image="${esc(x.image)}" data-legende="${esc(`${x.fr || x.nom} — ${prixRch(x)}`)}" ${cher ? 'data-cher="1"' : ""}`;
  const texte = (x.texte_fr || x.texte || "").split("\n").map((l) => l.trim() === "//" ? "<hr>" : l.trim() ? `<p>${texteMana(l)}</p>` : "").join("");
  const badges = badgesSugg(x, d);
  return `<article class="rch-carte" data-i="${i}">
    <a class="rch-vignette lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu} aria-label="Fiche de ${esc(x.nom)}">
      ${x.petite ? `<img src="${esc(x.petite)}" alt="" loading="lazy">` : `<span class="sans-image">${esc(x.nom)}</span>`}</a>
    <div class="rch-vo"><a class="rch-nom lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu}>${esc(x.nom)}</a></div>
    <div class="rch-vf">${x.fr && x.fr !== x.nom ? `<a class="rch-nom lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu}>${esc(x.fr)}</a>` : ""}</div>
    <div class="rch-typecourt">${esc(TYPE_COURT[typeCarte(x.type)] || "")}</div>
    <div class="rch-cm">${mana(x.cout)}</div>
    <div class="sg-note">${jaugeSugg(x.note)}</div>
    <div class="rch-prix">
      <a class="prix ${cher ? "cher" : ""}" href="${esc(lienCardmarket(x.nom))}" target="_blank" rel="noopener" title="Cardmarket">${prixRch(x)}</a>
      ${badges ? `<span class="rch-badges">${badges}</span>` : ""}
      <span class="rch-actions">${actionsSugg(x)}</span>
    </div>
    <div class="rch-detail">
      ${comboSugg(x)}
      <div class="rch-type">${esc(x.type_fr || x.type || "")}</div>
      ${texte ? `<div class="rch-texte fs-texte">${texte}</div>` : ""}
      ${x.pt ? `<div class="rch-pt">${esc(x.pt.replace(/loyauté (\S+)/g, "Loy. $1"))}</div>` : ""}
    </div>
  </article>`;
}

function carteImageSugg(x, i) {
  const cher = (x.prix || 0) > BUDGET;
  const marques = [
    x.gc ? `<span class="marque marque-gc" title="Game Changer">GC</span>` : "",
    x.classeur ? `<span class="marque marque-ok">classeur</span>` : "",
    x.dans === "deck" ? `<span class="marque marque-ok">✓ deck</span>` : x.dans === "maybe" ? `<span class="marque marque-maybe">maybe</span>` : "",
  ].join("");
  return `<div class="carte-v rch-carte-v" data-i="${i}">
    <a class="pile lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" aria-label="${esc(x.nom)} : fiche">${imageCarte({ petite: x.petite, image: x.image, nom: x.nom }, "recto")}${marques ? `<span class="marques">${marques}</span>` : ""}</a>
    <div class="legende-v"><span class="nom-v" title="${esc(x.nom + (x.fr && x.fr !== x.nom ? " — " + x.fr : ""))}">${esc(x.fr || x.nom)}</span><span class="prix-v ${cher ? "cher" : ""}">${prixRch(x)}</span></div>
    ${x.dans === "deck" || PARTAGE ? "" : `<div class="rch-actions-v">${actionsSugg(x, true)}</div>`}
  </div>`;
}

// filtres de l'onglet, cumulables entre eux et avec le groupe : texte, type, fonction, coût, prix maximum
const TYPES_SUGG = [["Creature", "Créatures"], ["Planeswalker", "Planeswalkers"], ["Instant", "Éphémères"], ["Sorcery", "Rituels"],
  ["Artifact", "Artefacts"], ["Enchantment", "Enchantements"], ["Battle", "Batailles"]];
const COUTS_SUGG = [["0-1", "0 ou 1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6+", "6 et plus"]];
const FILTRES_SUGG_VIDES = { q: "", type: "", fn: "", mv: "", prix: "" };

function passeFiltresSugg(x, f) {
  if (f.type && !(x.type || "").includes(f.type)) return false;
  if (f.fn && !(x.fonctions || []).includes(f.fn)) return false;
  if (f.mv) {
    const mv = x.mv || 0;
    if (f.mv === "0-1" ? mv > 1 : f.mv === "6+" ? mv < 6 : mv !== +f.mv) return false;
  }
  const pmax = parseFloat(String(f.prix).replace(",", "."));
  if (!Number.isNaN(pmax) && !(x.prix != null && x.prix <= pmax)) return false;
  if (f.q && !sansAccent([x.nom, x.fr, x.type, x.type_fr, x.texte, x.texte_fr].join(" ")).includes(sansAccent(f.q.trim()))) return false;
  return true;
}

const optionsSugg = (vide, liste) => `<option value="">${vide}</option>${liste.map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join("")}`;

// demande : un groupe à ouvrir (#/deck/<deck>/suggestions/combos, le renvoi de l'onglet Combos), ou une fonction à
// filtrer (#/deck/<deck>/suggestions/Pioche, le bloc d'article blocSuggestions)
async function ongletSuggestions(el, d, demande = null) {
  el.innerHTML = `<p class="chargement">Calcul des suggestions…</p>`;
  let r;
  try { r = await api(`/api/decks/${enc(d.id)}/suggestions`); }
  catch (e) { el.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; }
  if (!el.isConnected) return;
  let groupe = PREF.get("groupe-sugg", "theme"), page = 1, vus = [];
  if (GROUPES_SUGG.some(([k]) => k === demande)) {
    groupe = demande;
    PREF.set("groupe-sugg", groupe);
    remplacerRoute(`#/deck/${enc(d.id)}/suggestions`);        // recharger la page garde le groupe choisi ensuite
  }
  if (!GROUPES_SUGG.some(([k]) => k === groupe)) groupe = "theme";
  let tri = PREF.get("tri-sugg", "note");
  if (!TRI_SUGG[tri]) tri = "note";
  let sens = PREF.get("sens-sugg", TRI_SUGG_DESC[tri] ? "desc" : "asc");
  let vueImages = PREF.get("vue-sugg", "liste") === "images";
  const filtres = { ...FILTRES_SUGG_VIDES };
  // la fonction demandée reste choisie même sans suggestion (« Aucune suggestion », pas toute la liste)
  const fnDemande = ORDRE_FONCTIONS.includes(demande) ? demande : "";
  const fonctions = ORDRE_FONCTIONS.filter((f) => f === fnDemande || r.cartes.some((x) => (x.fonctions || []).includes(f))).map((f) => [f, f]);
  if (fnDemande) { filtres.fn = fnDemande; groupe = "tout"; }        // les classiques de la fonction sont dans « Tout »
  // au-dessus de la liste, deux lignes : les groupes (avec leur nombre de cartes) et Liste | Images, puis les filtres ;
  // les filtres ne se redessinent pas (le champ texte garde la main pendant qu'on tape)
  el.innerHTML = `
    <div class="sg-tete"></div>
    <div class="sg-filtres repliable">
      <input class="champ champ-petit" type="search" data-f="q" placeholder="Filtrer…" aria-label="Filtrer : nom, type, texte">
      ${boutonPlis("Type, fonction, coût et prix")}
      <select class="champ champ-petit pli" data-f="type" aria-label="Type">${optionsSugg("Type", TYPES_SUGG)}</select>
      <select class="champ champ-petit pli" data-f="fn" aria-label="Fonction">${optionsSugg("Fonction", fonctions)}</select>
      <select class="champ champ-petit pli" data-f="mv" aria-label="Valeur de mana">${optionsSugg("Coût", COUTS_SUGG)}</select>
      <label class="sg-prix pli"><input class="champ champ-petit" type="text" inputmode="decimal" data-f="prix" placeholder="Prix max" aria-label="Prix maximum, en euros"> €</label>
      <button type="button" class="lien-discret" data-effacer hidden>Effacer</button>
    </div>
    <div class="sg-res"></div>`;
  const tete = $(".sg-tete", el), zone = $(".sg-res", el), barre = $(".sg-filtres", el);
  if (filtres.fn) {                                          // la fonction demandée : choisie et visible, même repliée
    $('[data-f="fn"]', barre).value = filtres.fn;
    barre.classList.add("ouvert");
    $(".outils-plus", barre).setAttribute("aria-expanded", "true");
  }
  const entete = () => `<div class="rch-cols">${COLONNES_SUGG.map(([k, l]) => {
    const actif = tri === k;
    return `<button type="button" class="rch-col ${actif ? "actif" : ""}" data-tri="${k}" aria-pressed="${actif}">${l}${actif ? `<span aria-label="${sens === "desc" ? "décroissant" : "croissant"}">${sens === "desc" ? "↓" : "↑"}</span>` : ""}</button>`;
  }).join("")}</div>`;
  const rendre = () => {
    const filtrees = r.cartes.filter((x) => passeFiltresSugg(x, filtres));
    const nb = (g) => (g === "tout" ? filtrees.length : filtrees.filter((x) => x.groupes.includes(g)).length);
    if (!nb(groupe)) groupe = "tout";
    const dir = sens === "desc" ? -1 : 1;
    vus = filtrees.filter((x) => groupe === "tout" || x.groupes.includes(groupe))
      .sort((a, b) => dir * TRI_SUGG[tri](a, b) || (tri === "nom" ? dir : 1) * a.nom.localeCompare(b.nom));
    const par = parPage(), pages = Math.max(1, Math.ceil(vus.length / par));
    page = Math.min(Math.max(1, page), pages);
    const debut = (page - 1) * par, p = { page, pages };
    tete.innerHTML = `<div class="segments" role="group" aria-label="Suggestions">${GROUPES_SUGG.map(([k, l]) => {
      const n = nb(k);
      return `<button type="button" data-groupe="${k}" class="${k === groupe ? "actif" : ""}" aria-pressed="${k === groupe}" ${n ? "" : "disabled"}>${l} <span class="sg-n">${n}</span></button>`;
    }).join("")}</div>
      <div class="segments" role="group" aria-label="Affichage">${[["liste", "Liste"], ["images", "Images"]].map(([k, l]) =>
        `<button type="button" data-vue="${k}" class="${(k === "images") === vueImages ? "actif" : ""}" aria-pressed="${(k === "images") === vueImages}">${l}</button>`).join("")}</div>`;
    $("[data-effacer]", barre).hidden = Object.entries(filtres).every(([k, v]) => v === FILTRES_SUGG_VIDES[k]);
    zone.innerHTML = `
      ${vus.length ? `<div class="rch-liste ${vueImages ? "etale" : "avec-images cl-table"}">${vueImages ? "" : entete()}${vus.slice(debut, debut + par)
        .map((x, j) => (vueImages ? carteImageSugg(x, debut + j) : ligneSugg(x, debut + j, d))).join("")}</div>`
        : `<div class="panneau vide"><p>Aucune suggestion.</p></div>`}
      ${basDeListe(p, vus.length)}
      ${r.ecartees.length ? `<details class="sg-ecartees"><summary>Écartées (${r.ecartees.length})</summary>
        <ul>${r.ecartees.map((n) => `<li><span class="nc" data-apercu="${esc(n)}">${esc(n)}</span>
          <button type="button" class="lien-discret" data-repropose="${esc(n)}">Reproposer</button></li>`).join("")}</ul></details>` : ""}`;
  };
  barre.addEventListener("input", (ev) => {
    const c = ev.target.closest("[data-f]");
    if (!c) return;
    filtres[c.dataset.f] = c.value;
    if (c.dataset.f === "fn" && c.value) groupe = "tout";   // une fonction : ses classiques aussi (suggestions.py › PAR_FONCTION)
    page = 1;
    rendre();
  });
  $("[data-effacer]", barre).onclick = () => {
    Object.assign(filtres, FILTRES_SUGG_VIDES);
    $$("[data-f]", barre).forEach((c) => { c.value = ""; });
    page = 1;
    rendre();
  };
  // ajoutée depuis la ligne ou depuis la fiche : la ligne le montre, l'en-tête du deck compte la carte
  const apresAjout = (res) => {
    if (!res) return;
    const ch = $(".entete-deck .chiffres");
    if (ch) ch.innerHTML = chiffresDeck(res);
    if (el.isConnected) rendre();
  };
  el.onclick = async (ev) => {
    const col = ev.target.closest(".rch-col");
    if (col) {                                               // en-tête : trier, ou inverser l'ordre
      if (col.dataset.tri === tri) sens = sens === "desc" ? "asc" : "desc";
      else { tri = col.dataset.tri; sens = TRI_SUGG_DESC[tri] ? "desc" : "asc"; }
      PREF.set("tri-sugg", tri);
      PREF.set("sens-sugg", sens);
      page = 1;
      return rendre();
    }
    const g = ev.target.closest("[data-groupe]");
    if (g) {
      groupe = g.dataset.groupe;
      PREF.set("groupe-sugg", groupe);
      page = 1;
      return rendre();
    }
    const v = ev.target.closest("[data-vue]");
    if (v) {
      vueImages = v.dataset.vue === "images";
      PREF.set("vue-sugg", v.dataset.vue);
      return rendre();
    }
    const pg = ev.target.closest("[data-page]");
    if (pg) {
      const bas = !!pg.closest(".rch-bas");
      page = +pg.dataset.page;
      rendre();
      if (bas) el.scrollIntoView({ block: "start" });
      return;
    }
    const rp = ev.target.closest("[data-repropose]");
    if (rp) {
      rp.disabled = true;
      try {
        await api(`/api/decks/${enc(d.id)}/suggestions/ecarter`, { method: "POST", body: { nom: rp.dataset.repropose, ecarter: false } });
        return ongletSuggestions(el, d);
      } catch (e) { erreur(e); rp.disabled = false; }
      return;
    }
    const a = ev.target.closest("[data-act]");
    if (!a || (a.tagName === "A" && !a.classList.contains("lien-carte"))) return;
    const x = vus[+a.closest("[data-i]").dataset.i];
    if (!x) return;
    if (a.dataset.act === "ouvrir") return ficheRecherche(+a.closest("[data-i]").dataset.i, { liste: vus, deck: d, apres: apresAjout });
    a.disabled = true;
    if (a.dataset.act === "ecarter") {
      try {
        r.ecartees = (await api(`/api/decks/${enc(d.id)}/suggestions/ecarter`, { method: "POST", body: { nom: x.nom } })).ecartees;
        r.cartes = r.cartes.filter((y) => y !== x);
        rendre();
      } catch (e) { erreur(e); a.disabled = false; }
      return;
    }
    const res = await ajouterRecherche(x, { maybe: a.dataset.act === "maybe", deck: d });
    if (res) apresAjout(res); else a.disabled = false;
  };
  zone.onchange = (ev) => {
    if (ev.target.matches("[data-par-page]")) { PREF.set("par-page", ev.target.value); page = 1; return rendre(); }
    if (!ev.target.matches(".rch-page")) return;
    page = +ev.target.value || 1;
    rendre();
  };
  rendre();
}

// ------------------------------------------------------------------ cartes que j'ai, cartes à acheter (achats.json : sur ce PC seulement)
const possedeesDeck = (d) => api(`/api/decks/${enc(d.id)}/achats`).then((r) => r.possedees);
const marquerPossedees = (d, changements) =>
  api(`/api/decks/${enc(d.id)}/achats`, { method: "POST", body: { possedees: changements } }).then((r) => r.possedees);

// exemplaires qu'il faut (toutes les lignes de la carte hors Maybeboard ; au Maybeboard, les siennes) et que j'ai
const besoinCarte = (d, c) => d.cartes.filter((x) => x.nom === c.nom && (x.cat === "Maybeboard") === (c.cat === "Maybeboard"))
  .reduce((s, x) => s + x.n, 0);
const jAi = (c, poss, n) => Math.min(n, poss[c.nom] ?? (estBase(c) ? n : 0));      // un terrain de base : je l'ai

// le deck sans le Maybeboard, une ligne par carte : à prendre au classeur (dispo : {nom: exemplaires dans mes
// classeurs}), à acheter (le reste) et déjà là, les plus chères d'abord
function bilanAchats(d, poss, dispo = {}) {
  const par = new Map();
  for (const c of d.cartes) if (c.cat !== "Maybeboard" && !par.has(c.nom)) par.set(c.nom, c);
  const prendre = [], acheter = [], ai = [];
  for (const c of par.values()) {
    const total = besoinCarte(d, c), j = jAi(c, poss, total), k = Math.min(total - j, dispo[c.nom] || 0);
    if (j) ai.push({ c, n: j, total });
    if (k > 0) prendre.push({ c, n: k, total });
    if (total - j - k > 0) acheter.push({ c, n: total - j - k, total });
  }
  const tri = (a, b) => (b.c.info.prix || 0) - (a.c.info.prix || 0) || a.c.nom.localeCompare(b.c.nom);
  return { prendre: prendre.sort(tri), acheter: acheter.sort(tri), ai: ai.sort(tri) };
}
// les exemplaires de mes classeurs, par carte (/api/ou-sont) ; rien si elle ne répond pas
const dispoClasseurs = () => api("/api/ou-sont").then((idx) =>
  Object.fromEntries(Object.entries(idx).filter(([, v]) => v.classeur > 0).map(([n, v]) => [n, v.classeur]))).catch(() => ({}));
// « Prendre » : n exemplaires passent de mes classeurs (dans leur ordre) à ce deck ; renvoie ce que j'y ai
async function prendreAuClasseur(nom, n, deckId) {
  const x = (await api("/api/ou-sont?nom=" + enc(nom)))[nom] || {};
  let poss = null;
  for (const [cl, k] of Object.entries(x.classeurs || {})) {
    if (n <= 0) break;
    const r = await api("/api/collection/deplacer", { method: "POST", body: { nom, n: Math.min(n, k), de: { classeur: cl }, vers: { deck: deckId } } });
    n -= r.n;
    poss = (r.possedees || {})[deckId] || poss;
  }
  return poss;
}
// une carte a changé de place : la fiche ouverte, l'onglet Achats et l'écran Collection suivent (source : qui l'a fait)
const collectionChangee = (source = null) => dispatchEvent(new CustomEvent("atelier-collection", { detail: { source } }));
const nbAchats = (l) => l.reduce((s, x) => s + x.n, 0);
const coutAchats = (l) => l.reduce((s, x) => s + (x.c.info.prix || 0) * x.n, 0);
const WANTS_CARDMARKET = "https://www.cardmarket.com/fr/Magic/Wants";

// liste de wants Cardmarket (« Ajouter une decklist ») : « 2 Nom anglais », une carte par ligne, seulement ce qui manque
async function copierCardmarket(d) {
  try {
    const [poss, dispo] = await Promise.all([possedeesDeck(d), dispoClasseurs()]);
    const { acheter } = bilanAchats(d, poss, dispo);                // pas celles qui m'attendent au classeur
    if (!acheter.length) return toast("Rien à acheter.");
    await navigator.clipboard.writeText(acheter.map((x) => `${x.n} ${x.c.nom}`).join("\n") + "\n");
    const n = nbAchats(acheter);
    toast(`Copié pour Cardmarket : ${n} carte${n > 1 ? "s" : ""}.`);
  } catch (e) { erreur(e); }
}

// ------------------------------------------------------------------ proxies à imprimer (menu « … » du deck)
// Comme la « Machine à Proxies » de Magic-Ville : en texte (nom, coût, type, texte, force et endurance, en noir et blanc :
// peu d'encre) ou en images (la version choisie dans le deck, verso compris). 9 cartes par page A4, à la taille réelle,
// bord à bord pour couper d'un trait. Les images ne sont ni recadrées, ni déformées, ni décolorées (règles de Scryfall).
const PROXIES_PAR_PAGE = 9;

// les cartes à imprimer : celles à acheter, tout le deck (sans le Maybeboard), avec ou sans les terrains de base, ou ses
// jetons (un de chaque)
function proxiesDuDeck(d, poss, cartes, bases, jetons = [], dispo = {}) {
  if (cartes === "jetons") return jetons.map((j) => ({ c: { nom: j.nom, cat: "", info: { image: j.image, type: j.type, texte: j.texte, pt: j.pt } }, n: 1 }));
  const garde = (c) => bases || !estBase(c);
  const l = cartes === "acheter" ? bilanAchats(d, poss, dispo).acheter.filter((x) => garde(x.c))
    : d.cartes.filter((c) => c.cat !== "Maybeboard" && garde(c)).map((c) => ({ c, n: c.n }));
  return l.sort((a, b) => (b.c.cat === "Commander") - (a.c.cat === "Commander") || nomAffiche(a.c).localeCompare(nomAffiche(b.c), "fr"));
}

// une carte en texte : chaque face (« Recto // Verso ») avec son nom, son coût, son type, son texte et sa force
function proxyTexte(c, langue) {
  const i = c.info, fr = langue === "fr";
  const faces = (t) => String(t || "").split(" // ");
  const noms = faces(fr ? i.fr || c.nom : c.nom), types = faces(fr ? i.fr_type || i.type : i.type);
  if (!fr && types.length === 1 && i.dos && i.dos.type) types.push(i.dos.type);      // le type du verso, connu en anglais seulement
  const textes = String((fr ? i.fr_texte || i.texte : i.texte) || "").split(/\n\/\/\n/);
  const couts = faces(i.cout), forces = faces(i.pt);
  const n = Math.max(noms.length, textes.length);
  const face = (k) => `<div class="px-face">
      <div class="px-tete"><span class="px-nom">${esc(noms[k] || "")}</span>${couts[k] ? mana(couts[k]) : ""}</div>
      <div class="px-type">${esc(types[k] || "")}</div>
      <div class="px-regles">${(textes[k] || "").split("\n").filter((l) => l.trim()).map((l) => `<p>${texteMana(l)}</p>`).join("")}</div>
      ${forces[k] ? `<div class="px-force">${esc(forces[k].replace(/^loyauté /, fr ? "Loyauté " : "Loyalty "))}</div>` : ""}
    </div>`;
  return `<div class="px-carte px-texte">${Array.from({ length: n }, (_, k) => face(k)).join("")}</div>`;
}

// une carte en images : celle de la version choisie dans le deck, en grand ; une carte à deux faces donne aussi son verso
// (même impression : l'adresse du verso est celle du recto, « back » au lieu de « front »)
function proxyImages(c) {
  const grande = (u) => String(u || "").replace(/\/(normal|small)\//, "/large/");
  const recto = grande(c.info.image);
  const verso = !c.info.dos ? "" : recto.includes("/front/") ? recto.replace("/front/", "/back/") : grande(c.info.dos.image);
  return [recto, verso].filter(Boolean).map((u) => `<div class="px-carte px-image"><img src="${esc(u)}" alt=""></div>`);
}

// un texte trop long pour sa carte : la police rétrécit jusqu'à ce qu'il tienne (comme les cartes à beaucoup de texte)
function ajusterProxies(el) {
  for (const f of $$(".px-texte", el)) {
    let t = 8.4;
    f.style.setProperty("--px-taille", t + "pt");
    while (f.scrollHeight > f.clientHeight + 1 && t > 5) {
      t -= 0.3;
      f.style.setProperty("--px-taille", t + "pt");
    }
  }
}

async function vueProxies(p) {
  const id = p.get("deck");
  vue.innerHTML = `<p class="chargement">Préparation des proxies…</p>`;
  const [d, poss, dispo] = await Promise.all([api(`/api/decks/${enc(id)}`),
    api(`/api/decks/${enc(id)}/achats`).then((r) => r.possedees).catch(() => ({})), dispoClasseurs()]);
  const jetons = await jetonsDuDeck(d);
  const compte = (cartes, bases) => nbAchats(proxiesDuDeck(d, poss, cartes, bases, jetons, dispo));
  let cartes = p.get("cartes") === "jetons" && jetons.length ? "jetons" : compte("acheter", PREF.get("proxies-bases", "") === "1") ? "acheter" : "tout";
  const rendre = () => {
    const format = PREF.get("proxies-format", "texte"), langue = PREF.get("proxies-langue", "fr"), bases = PREF.get("proxies-bases", "") === "1";
    const proxies = proxiesDuDeck(d, poss, cartes, bases, jetons, dispo).flatMap(({ c, n }) =>
      Array.from({ length: n }, () => (format === "images" ? proxyImages(c) : [proxyTexte(c, langue)])).flat());
    const pages = [];
    for (let i = 0; i < proxies.length; i += PROXIES_PAR_PAGE) pages.push(proxies.slice(i, i + PROXIES_PAR_PAGE));
    vue.innerHTML = `<div class="px-outils">
        <nav class="fil" aria-label="Fil d'Ariane"><a href="#/">Mes decks</a><span aria-hidden="true">›</span><a href="${esc(lienDeck(d.id))}">${esc(d.titre)}</a><span aria-hidden="true">›</span><span aria-current="page">Proxies</span></nav>
        <div class="px-reglages">
          ${segments("proxies-format", [["texte", "Texte", "liste"], ["images", "Images", "cartes"]], "texte")}
          ${format === "texte" ? segments("proxies-langue", [["fr", "Français"], ["en", "Anglais"]], "fr") : ""}
          <select class="champ champ-petit" id="px-cartes" aria-label="Cartes à imprimer">
            <option value="acheter" ${cartes === "acheter" ? "selected" : ""}>Les cartes à acheter (${compte("acheter", bases)})</option>
            <option value="tout" ${cartes === "tout" ? "selected" : ""}>Tout le deck (${compte("tout", bases)})</option>
            ${jetons.length ? `<option value="jetons" ${cartes === "jetons" ? "selected" : ""}>Les jetons (${jetons.length})</option>` : ""}</select>
          ${cartes === "jetons" ? "" : `<label class="petit"><input type="checkbox" id="px-bases" ${bases ? "checked" : ""}> Terrains de base</label>`}
          <span class="px-compte muet petit">${proxies.length} proxie${proxies.length > 1 ? "s" : ""} · ${pages.length} page${pages.length > 1 ? "s" : ""} A4</span>
          <button class="btn btn-accent" id="px-imprimer" ${proxies.length ? "" : "disabled"}>${ico("imprimer")}Imprimer</button>
        </div>
      </div>
      ${pages.length ? `<div class="px-feuilles">${pages.map((pg) => `<section class="px-feuille"><div class="px-grille">${pg.join("")}</div></section>`).join("")}</div>`
        : `<p class="muet">Aucune carte à imprimer.</p>`}`;
    $$("img", vue).forEach((im) => { im.loading = "eager"; });          // toutes chargées avant l'impression
    if (format === "texte") ajusterProxies(vue);
    $$(".px-reglages .segments button", vue).forEach((b) => b.addEventListener("click", () => { PREF.set(b.dataset.pref, b.dataset.val); rendre(); }));
    $("#px-cartes", vue).onchange = (ev) => { cartes = ev.target.value; rendre(); };
    if ($("#px-bases", vue)) $("#px-bases", vue).onchange = (ev) => { PREF.set("proxies-bases", ev.target.checked ? "1" : ""); rendre(); };
    $("#px-imprimer", vue).onclick = async (ev) => {
      const b = ev.currentTarget;
      b.disabled = true;
      await Promise.all($$(".px-feuilles img", vue).map((im) => (im.complete ? null : new Promise((ok) => { im.onload = im.onerror = ok; }))));
      b.disabled = false;
      print();
    };
  };
  rendre();
}

// fiche d'une carte : « Je l'ai » ou « À acheter », un clic pour passer de l'un à l'autre
function boutonAchat(b, d, c, poss) {
  const n = besoinCarte(d, c), j = jAi(c, poss, n);
  b.className = "badge" + (j >= n ? " badge-ok" : "");
  b.innerHTML = j >= n ? ico("coche") + "Je l'ai" : ico("panier") + (j ? `J'en ai ${j} / ${n}` : "À acheter");
  b.setAttribute("aria-pressed", j >= n);
  b.hidden = false;
}

async function basculerAchat(b, d, c) {
  try {
    const n = besoinCarte(d, c), poss = await possedeesDeck(d);
    const nouv = await marquerPossedees(d, { [c.nom]: jAi(c, poss, n) >= n ? 0 : n });
    boutonAchat(b, d, c, nouv);
    if ($("#contenu .achats")) ongletAchats($("#contenu"), d, nouv);
    collectionChangee();
  } catch (e) { erreur(e); }
}

// onglet Achats : ce qui manque (à prendre au classeur, puis à acheter, et combien ça coûte), ce que j'ai déjà. Une carte
// au classeur peut aussi être déjà dans le deck (un autre exemplaire) : la coche la marque sans toucher au classeur
async function ongletAchats(el, d, poss = null) {
  if (!poss) el.innerHTML = `<p class="chargement">Chargement…</p>`;
  let dispo;
  try { [poss, dispo] = await Promise.all([poss || possedeesDeck(d), dispoClasseurs()]); }
  catch (e) { el.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; }
  const { prendre, acheter, ai } = bilanAchats(d, poss, dispo), manque = nbAchats(prendre) + nbAchats(acheter);
  etat.ordre = [...new Set([...prendre, ...acheter, ...ai].map((x) => x.c.index))];
  const lignePrendre = (x) => {
    const c = x.c, f = c.info || {}, cher = (f.prix || 0) > BUDGET;
    return `<div class="ligne ligne-carte ligne-achat ligne-prendre" data-carte="${c.index}">
      <span class="qte">${x.n > 1 ? x.n + "×" : ""}</span>
      <span class="nom"><a class="en lien-carte" href="${hrefCarte(c.nom)}" data-image="${esc(f.image)}" data-legende="${esc(legendeCarte(c))}" ${cher ? 'data-cher="1"' : ""}>${esc(c.nom)}</a>${f.fr && f.fr !== c.nom ? `<a class="fr lien-carte" href="${hrefCarte(c.nom)}">${esc(f.fr)}</a>` : ""}</span>
      ${mana(f.cout)}
      <span class="prix muet">${euros(f.prix)}</span>
      <span class="ach-actions"><button type="button" class="btn btn-petit" data-prendre="${esc(c.nom)}" data-v="${x.n}">Prendre</button>
        <button type="button" class="btn-menu" data-bascule="${esc(c.nom)}" data-v="${x.total}" aria-label="Déjà dans le deck : ${esc(c.nom)}" title="Déjà dans le deck">${ico("coche")}</button></span>
    </div>`;
  };
  const ligne = (x, achat) => {
    const c = x.c, f = c.info || {}, cher = (f.prix || 0) > BUDGET, lib = achat ? "Je l'ai" : "À acheter";
    return `<div class="ligne ligne-carte ligne-achat" data-carte="${c.index}">
      <span class="qte">${x.n > 1 ? x.n + "×" : ""}</span>
      <span class="nom"><a class="en lien-carte" href="${hrefCarte(c.nom)}" data-image="${esc(f.image)}" data-legende="${esc(legendeCarte(c))}" ${cher ? 'data-cher="1"' : ""}>${esc(c.nom)}</a>${f.fr && f.fr !== c.nom ? `<a class="fr lien-carte" href="${hrefCarte(c.nom)}">${esc(f.fr)}</a>` : ""}${achat ? `<span class="ou-hint" data-ou="${esc(c.nom)}" hidden></span>` : ""}</span>
      ${mana(f.cout)}
      ${f.prix_lien ? `<a class="prix ${cher ? "cher" : ""}" href="${esc(f.prix_lien)}" target="_blank" rel="noopener">${euros(f.prix)}</a>` : `<span class="prix muet">${euros(f.prix)}</span>`}
      <button type="button" class="btn-menu" data-bascule="${esc(c.nom)}" data-v="${achat ? x.total : 0}" aria-label="${lib} : ${esc(c.nom)}" title="${lib}">${ico(achat ? "coche" : "panier")}</button>
    </div>`;
  };
  el.innerHTML = `<div class="achats">
    <div class="segments segments-pages" role="tablist">
      <button type="button" role="tab">Il manque <span class="sg-n">${manque}</span></button>
      <button type="button" role="tab">J'ai déjà <span class="sg-n">${nbAchats(ai)}</span></button></div>
    <div class="glisse cote-a-cote">
    <section class="groupe glisse-page">
      <h3 class="page-titre">Il manque <span class="muet">(${manque})</span></h3>
      ${prendre.length ? `<div class="groupe-titre"><span>Au classeur · ${nbAchats(prendre)}</span>
        <span class="achats-outils"><button type="button" class="btn btn-petit" id="ach-prendre">${ico("livre")}Tout prendre</button>
          <button type="button" class="btn-menu" id="ach-tout-classeur" aria-label="Toutes déjà dans le deck" title="Toutes déjà dans le deck">${ico("coche")}</button></span></div>
      ${prendre.map(lignePrendre).join("")}` : ""}
      <div class="groupe-titre">${prendre.length ? `<span>À acheter · ${nbAchats(acheter)}</span>` : ""}<span class="achats-cout">${euros(coutAchats(acheter))}</span>
        ${acheter.length ? `<span class="achats-outils">
          <button type="button" class="btn btn-petit" id="ach-copier">${ico("copier")}Copier pour Cardmarket</button>
          <a class="lien-discret" href="${WANTS_CARDMARKET}" target="_blank" rel="noopener">Wants ↗</a>
          <button type="button" class="btn-menu" id="ach-tout" aria-label="Je les ai toutes" title="Je les ai toutes">${ico("coche")}</button></span>` : ""}</div>
      ${acheter.length ? acheter.map((x) => ligne(x, true)).join("") : `<p class="muet petit">Rien à acheter.</p>`}
    </section>
    <section class="groupe glisse-page">
      <h3 class="page-titre">J'ai déjà <span class="muet">(${nbAchats(ai)})</span></h3>
      <div class="groupe-titre"><span class="muet">${euros(coutAchats(ai))}</span></div>
      ${ai.length ? ai.map((x) => ligne(x, false)).join("") : `<p class="muet petit">Aucune.</p>`}
    </section></div>
  </div>`;
  const pages = ongletAchats.pages || (ongletAchats.pages = {});          // la liste ouverte, gardée pour ce deck
  pagesGlissees($(".glisse", el), $$(".segments-pages button", el), pages[d.id] ?? (manque ? 0 : 1));
  $(".glisse", el).addEventListener("page", (ev) => { pages[d.id] = ev.detail; });
  // à acheter, mais je l'ai dans d'autres decks (celles du classeur sont « à prendre ») : les trois premiers, puis combien
  if (acheter.length) api("/api/ou-sont").then((idx) => {
    for (const s of $$("[data-ou]", el)) {
      const x = idx[s.dataset.ou];
      if (!x) continue;
      const ds = x.decks.filter(([id, , ai]) => id !== d.id && ai > 0).map(([id, , ai]) => id.replace(/^Deck /, "") + (ai > 1 ? " : " + ai : ""));
      if (!ds.length) continue;
      s.textContent = "J'en ai : " + (ds.length > 3 ? `${ds.slice(0, 2).join(", ")} et ${ds.length - 2} autres` : ds.join(", "));
      s.hidden = false;
    }
  }).catch(() => {});
  const marquer = async (changements) => {
    try { ongletAchats(el, d, await marquerPossedees(d, changements)); collectionChangee(el); } catch (e) { erreur(e); }
  };
  // prendre au classeur : une carte, ou toutes
  const prendreLes = async (l, bouton) => {
    bouton.disabled = true;
    try {
      let p = null, n = 0;
      for (const x of l) {
        const r = await prendreAuClasseur(x.c.nom, x.n, d.id);
        if (r) { p = r; n += x.n; }
      }
      if (l.length > 1) toast(`Pris au classeur : ${n} carte${n > 1 ? "s" : ""}.`);
      collectionChangee(el);
      ongletAchats(el, d, p || null);
    } catch (e) { erreur(e); bouton.disabled = false; }
  };
  el.onclick = (ev) => {
    const pr = ev.target.closest("[data-prendre]");
    if (pr) return prendreLes(prendre.filter((x) => x.c.nom === pr.dataset.prendre), pr);
    if (ev.target.closest("#ach-prendre")) return prendreLes(prendre, ev.target.closest("#ach-prendre"));
    const b = ev.target.closest("[data-bascule]");
    if (b) return marquer({ [b.dataset.bascule]: +b.dataset.v });
    if (ev.target.closest("#ach-copier")) return copierCardmarket(d);
    if (ev.target.closest("#ach-tout")) return marquer(Object.fromEntries(acheter.map((x) => [x.c.nom, x.total])));
    if (ev.target.closest("#ach-tout-classeur")) return marquer(Object.fromEntries(prendre.map((x) => [x.c.nom, x.total])));
    if (ev.target.closest("a:not(.lien-carte)")) return;
    const m = ev.target.closest("[data-carte]");
    if (m) ouvrirCarte(d.cartes[+m.dataset.carte]);
  };
}

// partager un deck : son adresse est le lien (chaque deck a sa page, à jour toute seule, sauf s'il est privé :
// telephone.js › publier, partage.py › a_republier), à copier. Sur le PC, sans compte : on s'y connecte d'abord
const VISIBILITES = [["public", "Public", "visible par tous, sur Google aussi"], ["non-repertorie", "Non répertorié", "seulement avec le lien"],
  ["prive", "Privé", "toi seul"]];
function modaleLien(d) {
  ouvrirModale(`<h2>Partager ${esc(d.titre)}</h2><div id="pt-zone"><p class="chargement">Chargement…</p></div>`, async (b) => {
    const zone = $("#pt-zone", b);
    const rendre = (s) => {
      const prive = s.visibilite === "prive";
      zone.innerHTML = `<div class="form-ligne">
          <input class="champ" id="pt-url" readonly value="${esc(s.url)}" aria-label="Lien du deck">
          <button class="btn ${prive ? "" : "btn-accent"}" id="pt-copier">${ico("copier")}Copier le lien</button></div>
        <fieldset class="pt-visibilite"><legend>Visibilité</legend>
          ${VISIBILITES.map(([v, l, x]) => `<label class="pt-choix"><input type="radio" name="pt-vis" value="${v}"${s.visibilite === v ? " checked" : ""}>
            <span><strong>${l}</strong> <span class="muet">· ${x}</span></span></label>`).join("")}
        </fieldset>`;
      $("#pt-url", zone).onclick = (ev) => ev.target.select();
      $("#pt-copier", zone).onclick = async () => {
        try { await navigator.clipboard.writeText(s.url); toast("Lien copié."); } catch (e) { erreur(e); }
      };
      $$("[name=pt-vis]", zone).forEach((r) => { r.onchange = async () => {
        $$("[name=pt-vis]", zone).forEach((x) => { x.disabled = true; });
        try { rendre(await api(`/api/decks/${enc(d.id)}/visibilite`, { method: "POST", body: { visibilite: r.value } })); }
        catch (e) { erreur(e); rendre(s); }
      }; });
    };
    const charger = async () => {
      try { rendre(await api(`/api/decks/${enc(d.id)}/partage`)); }
      catch (e) {
        if (e.statut === 401 && !TELEPHONE) connexionCompte(zone, charger);
        else zone.innerHTML = `<p class="erreur">${esc(e.message)}</p>`;
      }
    };
    charger();
  });
}

// ------------------------------------------------------------------ le compte sur le PC (compte.py) : connexion, synchronisation
// se connecter par un code reçu par e-mail ; suite(état du compte) une fois connecté
function connexionCompte(zone, suite) {
  zone.innerHTML = `<form class="form-ligne" id="cc-form-email">
      <input class="champ" id="cc-email" type="email" autocomplete="email" placeholder="ton@adresse.fr" aria-label="Adresse e-mail" required>
      <button class="btn btn-accent">Recevoir un code</button></form>
    <form id="cc-form-code" hidden>
      <p id="cc-envoye"></p>
      <div class="form-ligne"><input class="champ" id="cc-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456" aria-label="Code reçu" required>
        <button class="btn btn-accent">Valider</button></div>
      <button type="button" class="lien-discret" id="cc-autre">Changer d'adresse</button></form>
    <p class="erreur" id="cc-erreur" hidden></p>`;
  const fe = $("#cc-form-email", zone), fc = $("#cc-form-code", zone), msg = $("#cc-erreur", zone);
  const echec = (m) => { msg.textContent = m; msg.hidden = !m; };
  const occupe = (f, oui) => $$("button, input", f).forEach((x) => { x.disabled = oui; });
  fe.onsubmit = async (ev) => {
    ev.preventDefault();
    const email = $("#cc-email", zone).value.trim();
    echec("");
    occupe(fe, true);
    try {
      await api("/api/compte/code", { method: "POST", body: { email } });
      $("#cc-envoye", zone).innerHTML = `Code envoyé à <strong>${esc(email)}</strong>.`;
      fe.hidden = true;
      fc.hidden = false;
      fc.dataset.email = email;
      $("#cc-code", zone).focus();
    } catch (e) { echec(e.message); }
    occupe(fe, false);
  };
  fc.onsubmit = async (ev) => {
    ev.preventDefault();
    echec("");
    occupe(fc, true);
    try { suite(await api("/api/compte/connexion", { method: "POST", body: { email: fc.dataset.email, code: $("#cc-code", zone).value } })); }
    catch (e) { echec(e.message); occupe(fc, false); }
  };
  $("#cc-autre", zone).onclick = () => { fc.hidden = true; fe.hidden = false; echec(""); $("#cc-email", zone).focus(); };
}

// ce qu'a fait la synchronisation (ou, avant 2.3.0, « Envoyer » et « Récupérer »), en une phrase
function resumeCompte(r, contexte) {
  if (contexte === "synchroniser") {                 // la synchronisation automatique (2.3.0) : ce qui est arrivé
    const n = (r.decks_recus || []).length;
    return n ? `À jour : ${n > 1 ? `${n} decks arrivés` : "1 deck arrivé"} de ton compte.` : "À jour.";
  }
  const n = r.decks.length, k = (r.ignores || []).length;
  const quoi = [n > 1 ? `${n} decks` : n ? "1 deck" : "", r.classeur ? "le classeur" : ""].filter(Boolean).join(" et ");
  const fait = contexte === "recuperer" ? "Récupéré" : "Envoyé";
  return (quoi ? `${fait} : ${quoi}.` : r.fichiers || [r.echecs, r.retires, r.supprimes].some((l) => (l || []).length) ? `${fait}.`
    : contexte === "recuperer" ? "Rien de nouveau sur ton compte." : "Ton compte est déjà à jour.")
    + (k ? ` ${k} fichier${k > 1 ? "s" : ""} trop gros pour le compte, resté${k > 1 ? "s" : ""} ici.` : "")
    + ((r.retires || []).length ? ` Retiré du compte : ${r.retires.map((d) => d.replace(/^Deck /, "")).join(", ")}.` : "")
    + ((r.supprimes || []).length ? ` Dans la corbeille : ${r.supprimes.map((d) => d.replace(/^Deck /, "")).join(", ")}.` : "");
}

// « Récupérer mes decks » (accueil d'un nouveau PC) ou « Connecter mon compte » (bandeau) : se connecter si besoin,
// puis synchroniser (depuis 2.3.0, le PC et le compte se synchronisent tout seuls ensuite)
function modaleCompte(contexte, fin = () => {}) {
  contexte = "synchroniser";
  ouvrirModale(`<h2>Mon compte</h2>
    <div id="mc-zone"><p class="chargement">Chargement…</p></div>`, async (b) => {
    const zone = $("#mc-zone", b), fini = () => { fermerModale(); fin(); };
    const agir = async () => {
      zone.innerHTML = `<p class="chargement">Synchronisation de tes decks…</p>`;
      try {
        const r = await api(`/api/compte/${contexte}`, { method: "POST", body: {} });
        toast(resumeCompte(r.resume, contexte), 4000);
        etat.decks = [];
        fini();
      } catch (e) {
        if (e.statut === 401) return connexionCompte(zone, agir);
        zone.innerHTML = `<p class="erreur">${esc(e.message)}</p>
          <div class="boutons"><button class="btn btn-accent" id="mc-encore">Réessayer</button></div>`;
        $("#mc-encore", zone).onclick = agir;
      }
    };
    const c = await api("/api/compte").catch(() => ({}));
    if (c.connecte) agir(); else connexionCompte(zone, agir);
  }, { focus: false, fermer: () => { fermerModale(); fin(); } });
}

// le BO des articles du site, pour un compte rédacteur : son code (telephone/articles.js) ne se charge qu'ici
async function vueArticles(id) {
  if (!window.BO_ARTICLES) {
    await new Promise((ok, ko) => document.head.append(Object.assign(document.createElement("script"), {
      src: TELEPHONE.articlesJs, onload: ok, onerror: (e) => { e.target.remove(); ko(new Error("Pas de réseau : réessaie dans un moment.")); } })));
  }
  await window.BO_ARTICLES.vue(vue, id);
}

// #/module/<port>/<secret> : l'Atelier d'un PC pas encore connecté ouvre cette adresse (compte.lien_module) ; connecté
// ici, on l'associe au compte (telephone.js › appairerModule), et l'adresse perd son secret
async function vueModule(port, secret) {
  if (secret) remplacerRoute("#/module");
  const page = (corps) => { vue.innerHTML = `<div class="panneau page-module"><h1>${ico("discussion")}Module Claude</h1>${corps}</div>`; };
  if (!port || !secret) return page(`<p>Lance « Atelier MTG » sur ton PC : il ouvre cette page pour se relier à ton compte.</p>
    <div class="boutons"><a class="btn btn-accent" href="#/">Mes decks</a></div>`);
  page(`<p class="chargement">Connexion de ce PC à ton compte…</p>`);
  try {
    const r = await TELEPHONE.appairerModule(port, secret);
    page(`<p>Ce PC est relié à ton compte${r.deja ? "" : " et se lancera avec Windows"}.${!r.deja && r.decks ? ` Ses ${r.decks > 1 ? `${r.decks} decks` : "decks"} arrivent dans Mes decks.` : ""}</p>
      ${r.claude ? "" : `<p>Il reste à installer Claude Code sur ce PC, puis à t'y connecter avec ton abonnement Claude.</p>`}
      <div class="boutons"><a class="btn btn-accent" href="#/">${ico("cartes")}Mes decks</a>
        ${r.claude ? "" : `<a class="btn" href="${CLAUDE_CODE}" target="_blank" rel="noopener">Installer Claude Code</a>`}</div>`);
  } catch (e) {
    page(`<p class="erreur">${esc(e.message)}</p>
      <div class="boutons"><button class="btn btn-accent" id="mod-encore">Réessayer</button>
        <a class="btn btn-discret" href="http://127.0.0.1:${Number(port)}/#/options">Se connecter depuis ce PC</a></div>`);
    $("#mod-encore", vue).onclick = () => vueModule(port, secret);
  }
}

// accueil du PC : où en est la synchronisation avec le compte (un mot discret), ou, pas connecté, le bandeau qui
// l'emmène en ligne : le site, connecté, associe ce PC à son compte (lien_module) et y envoie ses decks
const PLUS_TARD_COMPTE = 86400 * 1000;
async function etatCompte(petit, bandeau) {
  const c = await api("/api/compte").catch(() => null);
  if (!c || !petit.isConnected) return;
  const encore = () => etatCompte(petit, bandeau);
  if (c.connecte) {
    petit.innerHTML = `<a class="etat-sauvegarde ${c.erreur ? "en-echec" : ""}" href="#/options" title="${esc(c.erreur || (c.derniere ? `Synchronisé le ${heureCourte(c.derniere)}` : ""))}">${ico("nuage")}${c.erreur ? "Synchro en échec" : "Synchronisé"}</a>`;
    bandeau.innerHTML = "";
    return;
  }
  let tard = 0;
  try { tard = +localStorage.getItem("pref-compte-plus-tard") || 0; } catch (_) {}
  if (Date.now() - tard < PLUS_TARD_COMPTE) return;
  bandeau.innerHTML = `<div class="bandeau-sauvegarde">${ico("nuage")}<p>L'Atelier passe en ligne, sur atelier-mtg.com. Connecte ce PC à ton compte : ${c.decks ? `tes ${c.decks > 1 ? `${c.decks} decks` : "decks"} y seront envoyés, et ` : ""}Claude y répondra depuis ce PC.</p>
    <button class="btn btn-accent btn-petit" id="bs-oui">Passer en ligne</button>
    <button class="btn btn-discret btn-petit" id="bs-tard">Plus tard</button></div>`;
  $("#bs-oui", bandeau).onclick = async () => {
    try { window.open((await api("/api/module/lien")).url, "_blank", "noopener"); } catch (e) { erreur(e); }
  };
  $("#bs-tard", bandeau).onclick = () => { PREF.set("compte-plus-tard", String(Date.now())); bandeau.innerHTML = ""; };
}

function modaleRenommer(d) {
  ouvrirModale(`
    <h2>Renommer le deck</h2>
    <label class="bloc">Nom du deck<input class="champ" id="rn-nom" maxlength="60" value="${esc(d.titre)}"></label>
    <div class="boutons"><button class="btn btn-accent" id="ok">Renommer</button></div>`, (b) => {
    const champ = $("#rn-nom", b), ok = $("#ok", b);
    const valider = async () => {
      if (ok.disabled) return;
      try {
        ok.disabled = true;
        const r = await api(`/api/decks/${enc(d.id)}/renommer`, { method: "POST", body: { nom: champ.value } });
        fermerModale();
        if (r.id === d.id) return;
        renommerPrefs(d.id, r.id);
        if (chat.cle === d.id) { chat.cle = r.id; PREF.set("chat-discussion", r.id); }
        etat.deck = null;
        etat.decks = await api("/api/decks");
        remplirChoixDiscussion(etat.decks);
        location.hash = `#/deck/${enc(r.id)}${routeHash().split("/")[3] ? "/" + routeHash().split("/")[3] : ""}`;
        toast("Deck renommé.");
      } catch (e) { erreur(e); ok.disabled = false; }
    };
    ok.onclick = valider;
    champ.onkeydown = (ev) => { if (ev.key === "Enter") valider(); };
  });
  $("#rn-nom").select();
}

// ce que le navigateur retient d'un deck (partie de « Jouer ») suit son nouveau nom
function renommerPrefs(ancien, nouveau) {
  try {
    const v = localStorage.getItem("partie-" + ancien);
    if (v === null) return;
    localStorage.removeItem("partie-" + ancien);
    localStorage.setItem("partie-" + nouveau, v);
  } catch (_) {}
}

// les recherches de cartes ne sont plus retenues (version 1.7.5) : celles gardées avant s'effacent
try { for (const k of Object.keys(localStorage)) if (k.startsWith("pref-rch-derniere")) localStorage.removeItem(k); } catch (_) {}

// ------------------------------------------------------------------ options : réglages de ce PC (reglages.json), démarrage, classeur
// Options : trois blocs (les cartes, le partage, le programme)
async function vueOptions() {
  if (TELEPHONE) return optionsTelephone();
  vue.innerHTML = `<nav class="fil" aria-label="Fil d'Ariane"><a href="#/">Mes decks</a><span aria-hidden="true">›</span><span aria-current="page">Options</span></nav>
    <div class="opt-grille" id="opt-general"><p class="chargement">Chargement…</p></div>`;
  optionsGenerales($("#opt-general"), await api("/api/options"));
}

// téléphone et navigateur : le compte, les réglages des cartes, Claude, le thème. Connecté, c'est « Mon compte » (le rond
// en haut à droite : reglagesEnCompte) ; d'avant les comptes, les Options
function optionsTelephone() {
  const compte = reglagesEnCompte();
  const installer = ECRAN_TELEPHONE && TELEPHONE.installee && !TELEPHONE.installee()
    ? `<p><button class="btn btn-accent" id="tel-installer-app">${ico("plus")}Ajouter à l'écran d'accueil</button></p>` : "";
  vue.innerHTML = `${compte ? `<div class="titre-page"><h1>Mon compte</h1></div>
    <section class="panneau options opt-bloc">${installer}<div class="opt-lignes" id="opt-compte"><p class="chargement">Chargement…</p></div></section>`
    : `<nav class="fil" aria-label="Fil d'Ariane"><a href="#/">Mes decks</a><span aria-hidden="true">›</span><span aria-current="page">Options</span></nav>
    <section class="panneau options"><div class="opt-titre"><h2>${ico("nuage")}Compte</h2></div>
      <div class="opt-lignes">${installer}<div id="opt-compte"><p class="chargement">Chargement…</p></div></div></section>`}
    <section class="panneau options opt-bloc" id="opt-cartes"></section>
    ${ECRAN_TELEPHONE ? "" : `<section class="panneau options"><div class="opt-titre"><h2>${ico("discussion")}Claude</h2></div>
      <div class="segments" role="group" aria-label="Fonctions Claude" id="opt-claude">${[["", "Afficher"], ["non", "Masquer"]].map(([k, l]) => {
        const actif = (claudeMasque() ? "non" : "") === k;   // sur téléphone, pas de section : Claude n'y est jamais
        return `<button type="button" data-claude="${k}" class="${actif ? "actif" : ""}" aria-pressed="${actif}">${l}</button>`;
      }).join("")}</div></section>`}
    <section class="panneau options"><div class="opt-titre"><h2>${ico("theme")}Thème</h2></div>
      <div class="segments" role="group" aria-label="Thème" id="opt-theme">${[["", "Auto"], ["light", "Clair"], ["dark", "Sombre"]].map(([k, l]) => {
        const actif = (document.documentElement.dataset.theme || "") === k;
        return `<button type="button" data-theme="${k}" class="${actif ? "actif" : ""}" aria-pressed="${actif}">${l}</button>`;
      }).join("")}</div></section>`;
  $$("#opt-theme button").forEach((b) => b.addEventListener("click", () => {        // le bouton du thème du PC, ici
    const t = b.dataset.theme;
    if (t) document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
    try { if (t) localStorage.setItem("theme", t); else localStorage.removeItem("theme"); } catch (_) {}
    $$("#opt-theme button").forEach((x) => { x.classList.toggle("actif", x === b); x.setAttribute("aria-pressed", x === b); });
  }));
  $$("#opt-claude button").forEach((b) => b.addEventListener("click", () => {
    masquerClaude(b.dataset.claude === "non");
    $$("#opt-claude button").forEach((x) => { x.classList.toggle("actif", x === b); x.setAttribute("aria-pressed", x === b); });
  }));
  optionsCartes($("#opt-cartes"));                 // les mêmes réglages sur tous les appareils
  if ($("#tel-installer-app")) $("#tel-installer-app").onclick = () => TELEPHONE.installer();
  optionsCompte($("#opt-compte"));
}

// le compte : l'adresse, la dernière synchronisation, les appareils connectés ; exporter, se déconnecter, supprimer
// (telephone.js › routeCompte ; sur le PC, app.py et compte.py : pas connecté, la connexion ; Envoyer et Récupérer)
// Mon compte (l'appli, menu du rond en haut à droite) : le compte, puis les réglages (optionsTelephone)
function vueCompte() { optionsTelephone(); }
// « Se déconnecter » du menu du compte (aussi depuis le site : MES_DECKS_URL#/deconnexion)
async function deconnexionDemandee() {
  if (!confirm(`Se déconnecter ? Tes decks quittent ${CET_APPAREIL} ; ils restent dans ton compte.`)) return location.replace("#/");
  try { await api("/api/compte/deconnexion", { method: "POST" }); } catch (e) { erreur(e); location.replace("#/"); }
}
async function optionsCompte(el) {
  const quand = (t) => new Date(t * 1000).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  const rendre = (c) => {
    if (!c.connecte && !TELEPHONE) return connexionCompte(el, () => optionsCompte(el));
    const manuel = c.synchro === "manuelle";
    const dates = [c.envoi ? `Envoyé le ${quand(c.envoi)}` : "", c.reception ? `Récupéré le ${quand(c.reception)}` : ""].filter(Boolean).join(" · ");
    el.innerHTML = `<p><strong>${esc(c.pseudo || c.email)}</strong>${c.pseudo ? ` <span class="muet">${esc(c.email)}</span>` : ""}</p>
      <p class="muet petit">${c.erreur ? `<span class="erreur">${esc(c.erreur)}</span>` : manuel ? esc(dates || "Rien envoyé pour l'instant")
        : c.derniere ? `Synchronisé le ${esc(quand(c.derniere))}` : "Pas encore synchronisé"}</p>
      <div class="form-ligne">${manuel ? `<button class="btn ${c.a_envoyer ? "btn-accent" : ""}" id="cpt-envoyer" data-action="envoyer">${ico("nuage")}Envoyer</button>
          <button class="btn" id="cpt-recuperer" data-action="recuperer">${ico("telecharger")}Récupérer</button>`
        : `<button class="btn" id="cpt-synchro">${ico("rafraichir")}Synchroniser</button>`}
        <button class="btn" id="cpt-export">${ico("telecharger")}Exporter mes données</button></div>
      <details id="cpt-appareils"><summary>Appareils connectés</summary><div id="cpt-liste"></div></details>
      <div class="form-ligne"><button class="btn btn-discret" id="cpt-deconnexion">Se déconnecter</button>
        <button class="btn btn-discret" id="cpt-supprimer">Supprimer mon compte</button></div>`;
    if ($("#cpt-synchro", el)) $("#cpt-synchro", el).onclick = async (ev) => {
      ev.currentTarget.disabled = true;
      try { const r = await api("/api/compte/synchroniser", { method: "POST" }); rendre(r.etat); toast("À jour."); }
      catch (e) { erreur(e); ev.target.disabled = false; }
    };
    $$("[data-action]", el).forEach((b) => { b.onclick = async () => {
      $$("button", el).forEach((x) => { x.disabled = true; });
      toast(b.dataset.action === "recuperer" ? "Récupération…" : "Envoi…");
      try {
        const r = await api(`/api/compte/${b.dataset.action}`, { method: "POST", body: {} });
        toast(resumeCompte(r.resume, b.dataset.action), 4000);
        if (b.dataset.action === "recuperer") etat.decks = [];
        rendre(r.etat);
      } catch (e) { erreur(e); optionsCompte(el); }
    }; });
    $("#cpt-export", el).onclick = () => exporterCompte().catch(erreur);
    $("#cpt-appareils", el).ontoggle = (ev) => { if (ev.target.open) appareils(); };
    $("#cpt-deconnexion", el).onclick = async () => {
      if (TELEPHONE && !confirm(`Se déconnecter ? Tes decks quittent ${CET_APPAREIL} ; ils restent dans ton compte.`)) return;
      try { const r = await api("/api/compte/deconnexion", { method: "POST" }); if (!TELEPHONE) rendre(r); } catch (e) { erreur(e); }
    };
    $("#cpt-supprimer", el).onclick = () => ouvrirModale(`<h2>Supprimer mon compte</h2>
      <p>Tes decks enregistrés dans le compte et tes pages publiques seront effacés, sur tous tes appareils.${TELEPHONE ? "" : " Ceux de ce PC restent ici."}
        Exporte-les d'abord si tu veux les garder.</p>
      <label class="opt-champ"><span>Ton adresse e-mail, pour confirmer</span><input class="champ" id="cpt-confirmer" type="email" autocomplete="off"></label>
      <div class="boutons"><button class="btn btn-danger" id="cpt-oui" disabled>Supprimer mon compte</button></div>`, (b) => {
      const champ = $("#cpt-confirmer", b), oui = $("#cpt-oui", b);
      champ.oninput = () => { oui.disabled = champ.value.trim().toLowerCase() !== c.email; };
      oui.onclick = async () => {
        oui.disabled = true;
        try {
          await api("/api/compte/supprimer", { method: "POST", body: { email: champ.value.trim() } });
          if (!TELEPHONE) { fermerModale(); toast("Compte supprimé."); optionsCompte(el); }
        } catch (e) { erreur(e); oui.disabled = false; }
      };
    });
  };
  const appareils = async () => {
    const z = $("#cpt-liste", el);
    z.innerHTML = `<p class="chargement">Chargement…</p>`;
    try {
      const l = (await api("/api/compte/appareils")).appareils || [];
      z.innerHTML = `<table class="tableau"><tbody>${l.map((a) => `<tr><td>${esc(a.appareil)}${a.courant ? ` <span class="muet petit">(cet appareil)</span>` : ""}
          <div class="muet petit">vu le ${esc(quand(a.vu))}</div></td>
        <td class="num">${a.courant ? "" : `<button class="btn btn-petit" data-oublier="${a.id}">Retirer</button>`}</td></tr>`).join("")}</tbody></table>`;
      $$("[data-oublier]", z).forEach((b) => { b.onclick = async () => {
        b.disabled = true;
        try { await api("/api/compte/appareils/oublier", { method: "POST", body: { id: b.dataset.oublier } }); appareils(); }
        catch (e) { erreur(e); b.disabled = false; }
      }; });
    } catch (e) { z.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; }
  };
  try { rendre(await api("/api/compte")); } catch (e) { el.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; }
}

// « Exporter mes données » : l'appli enregistre le fichier elle-même ; le PC le demande au compte (app.py)
async function exporterCompte() {
  if (TELEPHONE) return api("/api/compte/exporter", { method: "POST" });
  const r = await fetch("/api/compte/export");
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur || "Export impossible.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = ((r.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/) || [])[1] || "atelier-mtg-compte.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// sans PC : les réglages des cartes, gardés sur ce téléphone (le bloc « Cartes » des Options du PC, sans la langue)
async function optionsCartes(el) {
  const o = await api("/api/options").catch(() => ({ budget: 5 }));
  const budget = (b) => (b == null ? "" : String(b).replace(".", ","));
  el.innerHTML = `<h2>${ico("cartes")}Cartes</h2><div class="opt-lignes">
      <label class="opt-champ"><span>Budget par carte</span><span class="opt-euros"><input class="champ" name="budget" inputmode="decimal" value="${budget(o.budget)}" placeholder="5">€</span></label>
      ${champVisuel(o)}${basculesUB(o)}</div>`;
  el.onchange = async (ev) => {
    const c = ev.target;
    if (!c.name) return;
    try {
      Object.assign(o, await api("/api/options", { method: "POST", body: { [c.name]: c.type === "checkbox" ? c.checked : c.value } }));
      majBudget(o.budget);
      toast(TELEPHONE && !TELEPHONE.local ? "Enregistré : ton PC l'appliquera à tes decks dans quelques minutes."
        : c.name === "langue_cartes" ? "Enregistré : les images changent dans quelques instants." : "Enregistré.");
    } catch (e) { erreur(e); }
    if (c.type === "checkbox") c.checked = !!o[c.name];
    else c.value = budget(o.budget);
  };
  el.onkeydown = (ev) => { if (ev.key === "Enter" && ev.target.matches("input.champ")) ev.target.blur(); };
}

// les champs des options ; ceux des préférences sont aussi demandés une fois au premier lancement (modalePreferences)
const bascule = (nom, oui, texte) => `<label class="opt-bascule"><span>${texte}</span><input type="checkbox" role="switch" name="${nom}" ${oui ? "checked" : ""}></label>`;
const champFermeture = (o) => `<label class="opt-champ"><span>Quand je ferme la page</span><select class="champ" name="fermeture">
      <option value="garder">L'Atelier reste prêt</option>
      <option value="arreter" ${o.fermeture === "arreter" ? "selected" : ""}>L'Atelier s'arrête</option></select></label>`;
const champVisuel = (o) => `<label class="opt-champ"><span>Image des cartes</span><select class="champ" name="langue_cartes">
      <option value="">L'édition la moins chère</option>
      ${Object.entries(o.langues || {}).map(([k, l]) => `<option value="${k}" ${o.langue_cartes === k ? "selected" : ""}>La moins chère en ${esc(l)}</option>`).join("")}</select></label>`;
// « Universes Beyond » ne dit rien à qui débute : des exemples à la première mention
const basculesUB = (o) => bascule("sans_ub_illustrations", o.sans_ub_illustrations, "Éviter les illustrations Universes Beyond (Marvel, Final Fantasy, Seigneur des anneaux…) quand c'est possible")
  + bascule("sans_ub_suggestions", o.sans_ub_suggestions, "Ne pas suggérer de cartes Universes Beyond");

// premier lancement : pas la question de la page fermée, qu'on ne comprend pas avant d'avoir vu que l'Atelier tourne sur
// le PC (elle reste dans les Options)
function modalePreferences(o) {
  ouvrirModale(`<h2>Préférences</h2><div class="opt-lignes">${champVisuel(o)}${basculesUB(o)}</div>
    <div class="boutons"><button class="btn btn-accent" id="ok">Enregistrer</button></div>`, (b) => {
    const champ = (n) => $(`[name="${n}"]`, b);
    $("#ok", b).onclick = async () => {
      try {
        await api("/api/options", { method: "POST", body: {
          langue_cartes: champ("langue_cartes").value, sans_ub_illustrations: champ("sans_ub_illustrations").checked,
          sans_ub_suggestions: champ("sans_ub_suggestions").checked, preferences: true } });
        fermerModale();
        toast("Enregistré.");
      } catch (e) { erreur(e); }
    };
  }, { focus: false });
}

// chaque champ s'enregistre quand on le quitte (ou Entrée), la case tout de suite
function optionsGenerales(el, o) {
  const budget = (b) => (b == null ? "" : String(b).replace(".", ","));
  const bloc = (icone, titre, lignes) => `<section class="panneau options opt-bloc"><h2>${ico(icone)}${titre}</h2><div class="opt-lignes">${lignes}</div></section>`;
  el.innerHTML = bloc("cartes", "Cartes", `
      <label class="opt-champ"><span>Budget par carte</span><span class="opt-euros"><input class="champ" name="budget" inputmode="decimal" value="${budget(o.budget)}" placeholder="${budget(o.budget_defaut)}">€</span></label>
      ${champVisuel(o)}${basculesUB(o)}`)
    + bloc("nuage", "Compte", `<div id="opt-compte"><p class="chargement">Chargement…</p></div>`)
    + bloc("options", "L'Atelier", `
      ${o.demarrage == null ? "" : bascule("demarrage", o.demarrage, "Lancer au démarrage de Windows")}
      ${champFermeture(o)}
      <div class="opt-boutons">
        <button type="button" class="btn btn-petit" id="opt-dossier">${ico("dossier")}Ouvrir le dossier</button>
        <button type="button" class="btn btn-petit" id="opt-arreter">${ico("arreter")}Arrêter l'Atelier</button></div>`);
  el.onchange = async (ev) => {
    const c = ev.target;
    if (!c.name) return;
    try {
      const r = await api("/api/options", { method: "POST", body: { [c.name]: c.type === "checkbox" ? c.checked : c.value } });
      Object.assign(o, r);
      majBudget(r.budget);
      toast("Enregistré.");
    } catch (e) { erreur(e); }
    if (c.type === "checkbox") c.checked = !!o[c.name];
    else c.value = c.name === "budget" ? budget(o.budget) : o[c.name];       // la valeur gardée (nettoyée, ou l'ancienne)
  };
  el.onkeydown = (ev) => { if (ev.key === "Enter" && ev.target.matches("input.champ")) ev.target.blur(); };
  $("#opt-dossier", el).onclick = () => api("/api/ouvrir-dossier", { method: "POST", body: {} }).catch(erreur);
  // la page se recharge sur « L'Atelier n'est pas lancé » (gardée par le navigateur, voir sw.js), avec de quoi le relancer
  $("#opt-arreter", el).onclick = async () => {
    try {
      await api("/api/arreter", { method: "POST", body: {} });
      setTimeout(() => location.reload(), 1500);
    } catch (e) { erreur(e); }
  };
  optionsCompte($("#opt-compte", el));
}

// la collection, présentée comme les résultats de la recherche : en-têtes Coul. · Nom VO · Nom VF · Type · Coût · Où · Qté ·
// Prix (un clic trie, un second inverse), 30 cartes par page, en liste ou en images ; la couleur rangée comme Magic-Ville :
// W, U, B, R, G, bicolores, multicolores, incolores, puis les terrains
const COLONNES_COLLECTION = [["couleur", "Coul."], ["nom", "Nom VO"], ["nomfr", "Nom VF"], ["type", "Type"], ["ccm", "Coût"], ["ou", "Où"], ["n", "Qté"], ["prix", "Prix"]];
const TRI_COLLECTION_DESC = { prix: true, n: true };        // sens naturel : les plus chères, les plus nombreuses d'abord
// « Trier par » (téléphone et vue Images : pas d'en-têtes), les mêmes tris que les en-têtes
const TRIS_COLLECTION = [["couleur", "Couleur"], ["nom", "Nom VO"], ["nomfr", "Nom VF"], ["type", "Type"], ["ccm", "Coût"], ["ou", "Où"], ["n", "Quantité"], ["prix", "Prix"]];
// cartes par page des listes (recherche, classeur, suggestions) : un seul réglage, choisi en bas de liste
const PAR_PAGE_CHOIX = [30, 60, 120, 240];                  // 30 : comme Magic-Ville ; mêmes valeurs côté serveur (recherche.py)
const parPage = () => { const n = +PREF.get("par-page", 30); return PAR_PAGE_CHOIX.includes(n) ? n : 30; };
const choixParPage = () => `<label class="petit muet">Par page <select class="champ champ-petit" data-par-page>${PAR_PAGE_CHOIX.map((n) =>
  `<option value="${n}" ${n === parPage() ? "selected" : ""}>${n}</option>`).join("")}</select></label>`;
// le bas d'une liste : la pagination au milieu, « Par page » à droite (dès qu'il y a plus de cartes que le plus petit choix)
const basDeListe = (p, total) => (p.pages > 1 || total > PAR_PAGE_CHOIX[0]
  ? `<div class="rch-bas"><div></div><div>${paginationRch(p)}</div><div class="rch-par">${total > PAR_PAGE_CHOIX[0] ? choixParPage() : ""}</div></div>` : "");
function cleCouleur(f) {
  if (/\bLand\b/.test(f.type || "")) return [8];
  const c = (f.couleurs || []).map((k) => "WUBRG".indexOf(k)).filter((i) => i >= 0).sort();
  return !c.length ? [7] : c.length === 1 ? c : [c.length > 2 ? 6 : 5, ...c];
}
const cmpListes = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? -1) !== (b[i] ?? -1)) return (a[i] ?? -1) - (b[i] ?? -1);
  return 0;
};
const mvCarte = (x) => x.info.mv ?? 0;
const estTerrainInfo = (x) => (/\bLand\b/.test(x.info.type || "") ? 1 : 0);
const TRI_COLLECTION = {
  nom: () => 0,                                              // le nom départage toujours
  nomfr: (a, b) => sansAccent(a.info.fr || a.nom).localeCompare(sansAccent(b.info.fr || b.nom)),
  couleur: (a, b) => cmpListes(cleCouleur(a.info), cleCouleur(b.info)) || mvCarte(a) - mvCarte(b),
  ccm: (a, b) => estTerrainInfo(a) - estTerrainInfo(b) || mvCarte(a) - mvCarte(b),        // les terrains à la fin
  type: (a, b) => ORDRE_TYPES.indexOf(typeCarte(a.info.type)) - ORDRE_TYPES.indexOf(typeCarte(b.info.type)) || mvCarte(a) - mvCarte(b),
  ou: (a, b) => a.ou.localeCompare(b.ou, "fr"),
  prix: (a, b) => (a.info.prix ?? -1) - (b.info.prix ?? -1),
  n: (a, b) => a.n - b.n,
};

// une carte de la collection au format des résultats de la recherche : même présentation, même fiche ; n : combien
// j'en ai là où je regarde, cl : le classeur dont on règle le nombre (− / +) et ncl : combien il y en a
const carteCollection = (x) => {
  const f = x.info || {};
  return { nom: x.nom, n: x.n, ou: x.ou, cl: x.cl, ncl: x.ncl, fr: f.fr, cout: f.cout, type: f.type, type_fr: f.fr_type, pt: f.pt, texte: f.texte,
    texte_fr: f.fr_texte, prix: f.prix, prix_lien: f.prix_lien, image: f.image, petite: f.petite, image_dos: (f.dos && f.dos.image) || "",
    gc: f.gc, legal: !["banned", "not_legal"].includes(f.legal), couleurs: f.couleurs || [] };
};

const qteCollection = (x) => (x.cl == null ? `<span class="cl-qte"><span class="cl-n">${x.n}</span></span>` : `<span class="cl-qte">
    <button type="button" class="btn-menu ecrit" data-n="${(x.ncl ?? x.n) - 1}" aria-label="Un de moins : ${esc(x.nom)}">${ico("moins")}</button>
    <span class="cl-n">${x.n}</span>
    <button type="button" class="btn-menu ecrit" data-n="${(x.ncl ?? x.n) + 1}" aria-label="Un de plus : ${esc(x.nom)}">${ico("plus")}</button></span>`);

function ligneCollection(x, i) {
  const cher = (x.prix || 0) > BUDGET;
  const apercu = `data-image="${esc(x.image)}" data-legende="${esc(`${x.fr || x.nom} — ${prixRch(x)}`)}" ${cher ? 'data-cher="1"' : ""}`;
  const texte = (x.texte_fr || x.texte || "").split("\n").map((l) => l.trim() === "//" ? "<hr>" : l.trim() ? `<p>${texteMana(l)}</p>` : "").join("");
  return `<article class="rch-carte" data-i="${i}" data-nom="${esc(x.nom)}">
    <a class="rch-vignette lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu} aria-label="Fiche de ${esc(x.nom)}">
      ${x.petite ? `<img src="${esc(x.petite)}" alt="" loading="lazy">` : `<span class="sans-image">${esc(x.nom)}</span>`}</a>
    <div class="rch-vo"><a class="rch-nom lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu}>${esc(x.nom)}</a></div>
    <div class="rch-vf">${x.fr && x.fr !== x.nom ? `<a class="rch-nom lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu}>${esc(x.fr)}</a>` : ""}</div>
    <div class="rch-typecourt">${esc(TYPE_COURT[typeCarte(x.type)] || "")}</div>
    <div class="rch-cm">${mana(x.cout)}</div>
    <div class="col-ou">${esc(x.ou)}</div>
    ${qteCollection(x)}
    <div class="rch-prix"><a class="prix ${cher ? "cher" : ""}" href="${esc(x.prix_lien || lienCardmarket(x.nom))}" target="_blank" rel="noopener">${prixRch(x)}</a></div>
    <div class="rch-detail">
      <div class="rch-type">${esc(x.type_fr || x.type || "")}</div>
      ${texte ? `<div class="rch-texte fs-texte">${texte}</div>` : ""}
      ${x.pt ? `<div class="rch-pt">${esc(x.pt.replace(/loyauté (\S+)/g, "Loy. $1"))}</div>` : ""}
    </div>
  </article>`;
}

function carteImageCollection(x, i) {
  const cher = (x.prix || 0) > BUDGET;
  return `<div class="carte-v rch-carte-v" data-i="${i}" data-nom="${esc(x.nom)}">
    <a class="pile lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" aria-label="${esc(x.nom)} : fiche">${imageCarte({ petite: x.petite, image: x.image, nom: x.nom }, "recto")}</a>
    <div class="legende-v"><span class="nom-v">${esc(x.fr || x.nom)}</span><span class="prix-v ${cher ? "cher" : ""}">${prixRch(x)}</span></div>
    <div class="col-ou-v">${esc(x.ou)}</div>
    <div class="rch-actions-v">${qteCollection(x)}</div>
  </div>`;
}

// les critères de la recherche avancée que la feuille Filtres reprend (mêmes noms, même moteur : recherche.py, cartes.js)
const COL_CRIT = ["coul", "oblig", "id", "types", "tm", "texte", "mvmin", "mvmax", "prixmin", "prixmax", "fn"];
const COL_GROUPES = [["coul", "oblig", "id"], ["types", "tm"], ["texte"], ["mvmin", "mvmax"], ["prixmin", "prixmax"], ["fn"]];   // une puce chacun
const col = { menu: null };                               // les actions de l'écran, pour « … » de l'appli du téléphone

// ma collection : les cartes que j'ai, dans mes classeurs et dans mes decks. Où : #/collection?ou=classeurs&cl=…,
// ?ou=decks&deck=…, prendre=1 (au classeur, et un deck en manque), plusieurs=1 (jouée dans plusieurs decks) ; les
// critères de la recherche (Filtres) dans l'adresse aussi
async function vueCollection(params) {
  vue.innerHTML = `<nav class="fil" aria-label="Fil d'Ariane"><a href="#/">Mes decks</a><span aria-hidden="true">›</span><span aria-current="page">Collection</span></nav>
    <section class="panneau options" id="col"></section>`;
  return ecranCollection($("#col"), params);
}

// l'historique de la collection (classeur.historique) : ce qui a bougé, du classeur à un deck, l'inverse, ce qui entre
// et ce qui sort ; du plus récent au plus ancien, jour par jour. ?nom=… : une carte (le lien de sa fiche)
const HISTO_PAGE = 100;
async function vueHistoriqueCollection(params) {
  vue.innerHTML = `<nav class="fil" aria-label="Fil d'Ariane"><a href="#/">Mes decks</a><span aria-hidden="true">›</span><a href="#/collection">Collection</a><span aria-hidden="true">›</span><span aria-current="page">Historique</span></nav>
    <section class="panneau options" id="col-histo">
      <div class="opt-titre col-tete"><h2>${ico("versions")}Historique</h2></div>
      <div class="col-barre"><input class="champ" id="hc-q" type="search" placeholder="Chercher une carte" aria-label="Chercher une carte" value="${esc(params.get("nom") || "")}"></div>
      <div id="hc-res"><p class="chargement">Chargement…</p></div>
    </section>`;
  const el = $("#col-histo"), res = $("#hc-res", el), champ = $("#hc-q", el);
  const h = await api("/api/collection/historique");
  if (!el.isConnected) return;
  const evs = h.evenements || [], fr = h.fr || {}, nomDe = (n) => fr[n] || n;
  const noms = [...new Set(evs.flatMap((ev) => Object.keys(ev.cartes)))];
  if (params.get("nom") && champ.value === params.get("nom") && fr[params.get("nom")]) champ.value = fr[params.get("nom")];
  let combien = HISTO_PAGE;
  const lieu = (l) => `<span class="hc-lieu">${l && l.deck != null ? ico("cartes") + esc(String(l.deck).replace(/^Deck /, "")) : ico("livre") + esc((l && l.classeur) || "")}</span>`;
  const sens = (ev) => (ev.de && ev.vers ? `${lieu(ev.de)}<span class="hc-fl" aria-label="vers">→</span>${lieu(ev.vers)}`
    : ev.vers ? `<span class="hc-sens ok">Ajout</span>${lieu(ev.vers)}` : `<span class="hc-sens alerte-texte">Retrait</span>${lieu(ev.de)}`);
  const auj = new Date(), cle = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hier = new Date(auj.getFullYear(), auj.getMonth(), auj.getDate() - 1);
  const jour = (j) => {
    if (j === cle(auj)) return "Aujourd'hui";
    if (j === cle(hier)) return "Hier";
    const d = new Date(+j.slice(0, 4), +j.slice(5, 7) - 1, +j.slice(8, 10));
    const t = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== auj.getFullYear() ? { year: "numeric" } : {}) });
    return t[0].toUpperCase() + t.slice(1);
  };
  const li = ([n, k]) => `<li>${k > 1 ? `<span class="muet">${k}</span> ` : ""}${nc(n, nomDe(n))}</li>`;
  const cartes = (l) => (l.length <= 6 ? `<ul class="hc-cartes">${l.map(li).join("")}</ul>`
    : `<ul class="hc-cartes">${l.slice(0, 5).map(li).join("")}</ul><details class="hc-plus"><summary>${l.length - 5} autres</summary><ul class="hc-cartes">${l.slice(5).map(li).join("")}</ul></details>`);
  const rendre = () => {
    // le nom exact d'une carte (le lien de sa fiche, un nom tapé en entier) : elle seule ; sinon, celles qui le contiennent
    const q = sansAccent(champ.value.trim());
    const exactes = q ? new Set(noms.filter((n) => sansAccent(n) === q || sansAccent(fr[n] || "") === q)) : null;
    const garde = (n) => !q || (exactes.size ? exactes.has(n) : sansAccent(n + " " + (fr[n] || "")).includes(q));
    const l = [];
    for (const ev of evs) {
      const c = Object.entries(ev.cartes).filter(([n]) => garde(n)).sort((a, b) => sansAccent(nomDe(a[0])).localeCompare(sansAccent(nomDe(b[0]))));
      if (c.length) l.push([ev, c]);
    }
    if (!l.length) { res.innerHTML = `<p class="muet">Aucun mouvement.</p>`; return; }
    let html = "", j = null;
    for (const [ev, c] of l.slice(0, combien)) {
      const jj = ev.t.slice(0, 10);
      if (jj !== j) { html += `${j ? "</div>" : ""}<h3 class="hc-jour">${esc(jour(jj))}</h3><div class="hc-liste">`; j = jj; }
      html += `<article class="hc-ev"><div class="hc-tete"><span class="hc-heure muet">${esc(ev.t.slice(11, 16))}</span>${sens(ev)}</div>${cartes(c)}</article>`;
    }
    res.innerHTML = html + "</div>" + (l.length > combien ? `<button type="button" class="btn hc-suite">Voir plus</button>` : "");
  };
  let minuteur;
  champ.oninput = () => {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      combien = HISTO_PAGE;
      remplacerRoute("#/collection/historique" + (champ.value.trim() ? "?nom=" + enc(champ.value.trim()) : ""));
      rendre();
    }, 120);
  };
  res.addEventListener("click", (ev) => { if (ev.target.closest(".hc-suite")) { combien += HISTO_PAGE; rendre(); } });
  rendre();
}

async function ecranCollection(el, params) {
  const s = { ou: ["classeurs", "decks"].includes(params.get("ou")) ? params.get("ou") : "tout", cl: params.get("cl") || "", deck: params.get("deck") || "",
    prendre: params.get("prendre") === "1", plusieurs: params.get("plusieurs") === "1", q: params.get("q") || "",
    crit: Object.fromEntries(COL_CRIT.map((k) => [k, params.get(k) || ""]).filter(([, v]) => v)) };
  let data = { cartes: [], classeurs: [], decks: [] }, trouves = null, vus = [], page = 1, numero = 0;
  let tri = PREF.get("tri-collection", "nom");
  if (!TRI_COLLECTION[tri]) tri = "nom";
  let sens = PREF.get("sens-collection", TRI_COLLECTION_DESC[tri] ? "desc" : "asc");
  let vueImages = PREF.get("vue-collection", "liste") === "images";
  el.innerHTML = `<div class="opt-titre col-tete"><h2>${ico("livre")}Collection</h2>
      <a class="btn btn-petit btn-discret col-historique" href="#/collection/historique">${ico("versions")}Historique</a>
      <button type="button" class="btn btn-petit btn-discret" data-act="classeurs">${ico("livre")}Classeurs</button>
      <button type="button" class="btn btn-petit btn-discret" data-act="copier">${ico("copier")}Copier la liste</button>
      <button type="button" class="btn btn-accent ecrit" id="btn-ajouter" data-act="ajouter">${ico("plus")}<span class="txt">Ajouter</span></button></div>
    <div class="col-barre">
      <input class="champ" id="col-q" type="search" placeholder="Chercher une carte" aria-label="Chercher dans ma collection" value="${esc(s.q)}">
      <button type="button" class="btn" data-act="filtres">${ico("reglages")}Filtres<span class="col-nb"></span></button>
    </div>
    <div class="col-lieux" id="col-lieux"></div>
    <div class="puces col-puces" id="col-puces"></div>
    <div id="col-res"><p class="chargement">Chargement…</p></div>`;
  const res = $("#col-res", el), champ = $("#col-q", el);
  const titre = (id) => ((data.decks.find((d) => d.id === id) || {}).titre || id.replace(/^Deck /, ""));
  const plusieursCl = () => data.classeurs.length > 1;
  // dans l'adresse, sans recharger l'écran (retour arrière, lien depuis un deck)
  const adresse = () => {
    const p = new URLSearchParams();
    if (s.ou !== "tout") p.set("ou", s.ou);
    if (s.ou === "classeurs" && s.cl) p.set("cl", s.cl);
    if (s.ou === "decks" && s.deck) p.set("deck", s.deck);
    if (s.prendre) p.set("prendre", "1");
    if (s.plusieurs) p.set("plusieurs", "1");
    if (s.q) p.set("q", s.q);
    for (const [k, v] of Object.entries(s.crit)) if (v) p.set(k, v);
    remplacerRoute("#/collection" + (p.toString() ? "?" + p : ""));
  };
  // combien j'en ai là où je regarde : tout, les classeurs (ou l'un d'eux), les decks (ou l'un d'eux)
  const nDans = (x) => {
    const cls = Object.entries(x.classeurs), dks = x.decks.filter((d) => d[2] > 0);
    if (s.ou === "classeurs") return s.cl ? x.classeurs[s.cl] || 0 : cls.reduce((t, [, k]) => t + k, 0);
    if (s.ou === "decks") return s.deck ? (dks.find((d) => d[0] === s.deck) || [0, 0, 0])[2] : dks.reduce((t, d) => t + d[2], 0);
    return x.n;
  };
  const ouTexte = (x) => {
    const p = Object.keys(x.classeurs), dks = x.decks.filter((d) => d[2] > 0).map((d) => titre(d[0]));
    p.push(...(dks.length > 3 ? [`${dks.length} decks`] : dks));
    const manque = x.decks.filter((d) => d[2] < d[1]).map((d) => titre(d[0]));
    if (manque.length) p.push(`manque à ${manque.length > 2 ? `${manque.length} decks` : manque.join(", ")}`);
    return p.join(" · ");
  };
  const aPrendre = (x) => Object.keys(x.classeurs).length && x.decks.some((d) => d[2] < d[1]);
  const lieux = () => {
    const somme = (f) => data.cartes.reduce((t, x) => t + f(x), 0);
    const nCl = somme((x) => Object.values(x.classeurs).reduce((a, k) => a + k, 0)), nDk = somme((x) => x.decks.reduce((a, d) => a + d[2], 0));
    const seg = [["tout", "Tout", nCl + nDk], ["classeurs", plusieursCl() ? "Classeurs" : "Classeur", nCl], ["decks", "Decks", nDk]];
    $("#col-lieux", el).innerHTML = `<div class="segments segments-pages" role="group" aria-label="Où">${seg.map(([k, l, n]) =>
      `<button type="button" data-ou="${k}" class="${s.ou === k ? "actif" : ""}" aria-pressed="${s.ou === k}"><span class="seg-lib">${l}</span> <span class="col-seg-n">${sepMilliers(n)}</span></button>`).join("")}</div>
      ${s.ou === "classeurs" && plusieursCl() ? `<select class="champ champ-petit" id="col-cl" aria-label="Classeur"><option value="">Tous les classeurs</option>${data.classeurs.map((c) =>
        `<option value="${esc(c.nom)}" ${c.nom === s.cl ? "selected" : ""}>${esc(c.nom)} · ${sepMilliers(c.n)}</option>`).join("")}</select>` : ""}
      ${s.ou === "decks" ? `<div class="fn-champ col-deck"><input class="champ champ-petit" id="col-deck" type="search" autocomplete="off"
        placeholder="Tous les decks" value="${esc(s.deck ? titre(s.deck) : "")}" aria-label="Deck" role="combobox" aria-expanded="false"
        aria-controls="col-decks" aria-autocomplete="list"><div id="col-decks" class="fn-liste" role="listbox" hidden></div></div>` : ""}`;
    if (s.ou === "decks") brancherDecks($("#col-deck", el), $("#col-decks", el));
  };
  // le champ du deck : au clic, tous les decks (avec combien de mes cartes y sont) ; en tapant, ceux qui correspondent
  // (nom ou commandant) ; flèches, Entrée, Échap ; « Tous les decks » en tête
  const brancherDecks = (champ, boite) => {
    let trouves = [], actif = 0;
    const nb = new Map();
    for (const x of data.cartes) for (const d of x.decks) nb.set(d[0], (nb.get(d[0]) || 0) + d[2]);
    const ligne = (d, i) => `<button type="button" class="aller-item ${i === actif ? "choisi" : ""}" data-i="${i}" role="option">
        <span class="identite">${d.id ? identiteHtml(d.identite) : ""}</span>
        <span class="aller-nom">${esc(d.titre)}</span>
        <span class="aller-cmd">${d.id ? esc([nomsCommandants(d), nb.get(d.id) ? `${sepMilliers(nb.get(d.id))} carte${nb.get(d.id) > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · "))
          : `${sepMilliers(data.decks.length)} deck${data.decks.length > 1 ? "s" : ""}`}</span></button>`;
    const ouvrir = async (toutes = false) => {
      const ds = (await listeDecks()).filter((d) => data.decks.some((e) => e.id === d.id)).sort((a, b) => a.titre.localeCompare(b.titre));
      const q = toutes ? "" : sansAccent(champ.value.trim());
      trouves = q ? ds.filter((d) => sansAccent(`${d.titre} ${nomsCommandants(d)}`).includes(q))
        .sort((a, b) => sansAccent(b.titre).startsWith(q) - sansAccent(a.titre).startsWith(q)) : [{ id: "", titre: "Tous les decks" }, ...ds];
      actif = 0;
      boite.innerHTML = trouves.length ? trouves.map(ligne).join("") : `<div class="aller-vide muet petit">Aucun deck.</div>`;
      boite.hidden = false;
      boite.scrollTop = 0;
      champ.setAttribute("aria-expanded", "true");
    };
    const fermer = () => { boite.hidden = true; champ.setAttribute("aria-expanded", "false"); };
    const marque = () => $$(".aller-item", boite).forEach((b, i) => b.classList.toggle("choisi", i === actif));
    const prendre = (d) => { fermer(); champ.blur(); s.deck = d.id; page = 1; tout(); };
    champ.addEventListener("focus", () => { champ.select(); ouvrir(true); });
    champ.addEventListener("input", () => ouvrir());
    champ.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        if (boite.hidden) return ouvrir(true);
        if (!trouves.length) return;
        actif = (actif + (ev.key === "ArrowDown" ? 1 : -1) + trouves.length) % trouves.length;
        marque();
        $$(".aller-item", boite)[actif].scrollIntoView({ block: "nearest" });
      } else if (ev.key === "Enter") { ev.preventDefault(); if (!boite.hidden && trouves[actif]) prendre(trouves[actif]); }
      else if (ev.key === "Escape") { fermer(); champ.blur(); }
    });
    boite.addEventListener("mousedown", (ev) => { if (ev.target.closest(".aller-item")) ev.preventDefault(); });
    boite.addEventListener("mousemove", (ev) => {
      const b = ev.target.closest(".aller-item");
      if (b && +b.dataset.i !== actif) { actif = +b.dataset.i; marque(); }
    });
    boite.addEventListener("click", (ev) => { const b = ev.target.closest(".aller-item"); if (b) prendre(trouves[+b.dataset.i]); });
    champ.addEventListener("blur", () => setTimeout(() => { fermer(); champ.value = s.deck ? titre(s.deck) : ""; }, 150));
  };
  // les filtres en cours, en puces (✕ : retiré) ; Filtres montre combien il y en a
  const puces = () => {
    const groupes = COL_GROUPES.filter((g) => g.some((k) => s.crit[k]))
      .map((g) => [g.join(","), resumeCrit(Object.fromEntries(g.map((k) => [k, s.crit[k] || ""]))).join(", ")]).filter(([, t]) => t);
    const l = [...(s.prendre ? [["prendre", "À prendre au classeur"]] : []), ...(s.plusieurs ? [["plusieurs", "Dans plusieurs decks"]] : []), ...groupes];
    $("#col-puces", el).innerHTML = l.map(([k, t]) => `<span class="puce puce-1"><span class="puce-nom">${esc(t)}</span>
      <button type="button" data-ote="${esc(k)}" aria-label="Retirer : ${esc(t)}">✕</button></span>`).join("");
    $(".col-nb", el).textContent = l.length ? ` · ${l.length}` : "";
  };
  const critActifs = () => Object.values(s.crit).some(Boolean);
  // les critères de la recherche : le moteur dit quelles cartes de ma collection y répondent (la base de cartes)
  const chercherNoms = async (crit) => {
    const p = new URLSearchParams({ fr: "1", en: "1", tm: "1", mvx: "1", fx: "1", ex: "1", ...crit, noms: "1" });
    return new Set((await api("/api/recherche?" + p)).noms);
  };
  const dansQ = (x) => { const q = sansAccent(s.q.trim()); return !q || sansAccent(x.nom + " " + (x.info.fr || "")).includes(q); };
  const filtrer = (x, noms = trouves, b = s) => !!nDans(x) && (!b.prendre || aPrendre(x)) && (!b.plusieurs || x.decks.length > 1)
    && (!noms || noms.has(x.nom)) && dansQ(x);
  // les exemplaires que la liste montrerait (« Voir 9 cartes » de Filtres, comme l'en-tête de la liste)
  const compte = (noms, b) => data.cartes.reduce((t, x) => t + (filtrer(x, noms, b) ? nDans(x) : 0), 0);
  // − / + : le classeur regardé, ou le seul classeur de la carte (dans plusieurs : sa fiche) ; rien dans la vue Decks
  const clDe = (x) => {
    if (s.ou === "decks") return null;
    if (s.ou === "classeurs" && s.cl) return s.cl;
    const k = Object.keys(x.classeurs);
    return k.length === 1 ? k[0] : null;
  };
  const rendre = () => {
    const dir = sens === "desc" ? -1 : 1;
    vus = data.cartes.filter((x) => filtrer(x)).map((x) => { const cl = clDe(x); return { ...x, n: nDans(x), ou: ouTexte(x), cl, ncl: cl ? x.classeurs[cl] || 0 : null }; })
      .sort((a, b) => dir * TRI_COLLECTION[tri](a, b) || (tri === "nom" ? dir : 1) * a.nom.localeCompare(b.nom)).map(carteCollection);
    const par = parPage(), pages = Math.max(1, Math.ceil(vus.length / par));
    page = Math.min(Math.max(1, page), pages);
    const debut = (page - 1) * par, r = { page, pages }, n = vus.reduce((t, x) => t + x.n, 0);
    const entete = `<div class="rch-cols">${COLONNES_COLLECTION.map(([k, l]) => {
      const actif = tri === k;
      return `<button type="button" class="rch-col ${actif ? "actif" : ""}" data-tri="${k}" aria-pressed="${actif}">${l}${actif ? `<span aria-label="${sens === "desc" ? "décroissant" : "croissant"}">${sens === "desc" ? "↓" : "↑"}</span>` : ""}</button>`;
    }).join("")}</div>`;
    res.innerHTML = `
      <div class="rch-entete">
        <div class="rch-compte"><strong>${sepMilliers(n)} carte${n > 1 ? "s" : ""}</strong> <span class="muet">· ${euros(vus.reduce((t, x) => t + (x.prix || 0) * x.n, 0))}</span></div>
        ${paginationRch(r)}
        <div class="rch-outils col-outils">
          <label class="petit muet">Trier par <select class="champ champ-petit" id="col-tri">${TRIS_COLLECTION.map(([k, l]) =>
            `<option value="${k}" ${tri === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          <button type="button" class="btn btn-petit" id="col-sens" title="Inverser l'ordre" aria-label="Inverser l'ordre">${sens === "desc" ? "↓" : "↑"}</button>
          <div class="segments col-vue" role="group" aria-label="Affichage">${[["liste", "Liste", "liste"], ["images", "Images", "grille"]].map(([k, l, i]) =>
            `<button type="button" data-vue="${k}" class="${(k === "images") === vueImages ? "actif" : ""}" aria-pressed="${(k === "images") === vueImages}" aria-label="${l}">${ico(i)}<span class="seg-txt">${l}</span></button>`).join("")}</div>
        </div>
      </div>
      ${vus.length ? `<div class="rch-liste ${vueImages ? "etale" : "avec-images col-table"}">${vueImages ? "" : entete}${vus.slice(debut, debut + par)
        .map((x, j) => (vueImages ? carteImageCollection : ligneCollection)(x, debut + j)).join("")}</div>`
        : `<div class="panneau vide"><p>${data.cartes.length ? "Aucune carte." : "Aucune carte pour l'instant."}</p></div>`}
      ${basDeListe(r, vus.length)}`;
  };
  const tout = async () => {                        // les filtres changent : les noms du moteur, puis la liste
    const k = ++numero;
    lieux();
    puces();
    adresse();
    if (!critActifs()) trouves = null;
    else {
      res.innerHTML = `<p class="chargement">Recherche…</p>`;
      try { trouves = await chercherNoms(s.crit); }
      catch (e) {
        if (k !== numero) return;
        if (/pas encore prête/.test(e.message)) {
          res.innerHTML = `<div class="panneau"><p>La base de cartes ${TELEPHONE ? "arrive" : "se construit"} : les filtres seront prêts dans un instant.</p></div>`;
          await attendre(3000);
          if (k === numero && res.isConnected) tout();
          return;
        }
        res.innerHTML = `<p class="erreur">${esc(e.message)}</p>`;
        return;
      }
      if (k !== numero) return;
    }
    rendre();
  };
  const recharger = async () => { data = await api("/api/collection"); if (s.cl && !data.classeurs.some((c) => c.nom === s.cl)) s.cl = ""; };

  // ---- changer le nombre d'exemplaires dans un classeur (− / +, la fiche, Ajouter) : la liste suit sans tout relire
  const majClasseur = (r) => {
    data.classeurs = r.classeurs || data.classeurs;
    const dans = new Map((r.cartes || []).map((x) => [x.nom, x]));
    for (const x of data.cartes) {
      const c = dans.get(x.nom);
      x.classeurs = c ? { ...(c.classeurs || {}) } : {};
      x.n = Object.values(x.classeurs).reduce((t, k) => t + k, 0) + x.decks.reduce((t, d) => t + d[2], 0);
    }
    for (const [nom, c] of dans) if (!data.cartes.some((x) => x.nom === nom)) data.cartes.push({ nom, n: c.n, classeurs: { ...(c.classeurs || {}) }, decks: [], info: c.info || {} });
    data.cartes = data.cartes.filter((x) => x.n > 0).sort((a, b) => (a.nom.toLowerCase() < b.nom.toLowerCase() ? -1 : 1));
  };
  const modifier = async (corps) => {
    const r = await api("/api/classeur", { method: "POST", body: corps });
    majClasseur(r);
    lieux();
    rendre();
    return r;
  };

  // ---- les actions de l'écran (« … » de l'appli du téléphone : Classeurs et Copier la liste)
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(vus.map((x) => `${x.n} ${x.nom}`).join("\n") + "\n");
      toast(`${sepMilliers(vus.length)} carte${vus.length > 1 ? "s" : ""} copiée${vus.length > 1 ? "s" : ""}.`);
    } catch (e) { erreur(e); }
  };
  const actions = {
    ajouter: () => modaleAjoutCollection(data, s.ou === "classeurs" && s.cl ? s.cl : "", async (r) => { majClasseur(r); lieux(); rendre(); }),
    classeurs: () => modaleClasseurs(data, async () => { await recharger(); tout(); }),
    copier,
    filtres: async () => {
      if (!rch.fonctions) rch.fonctions = (await api("/api/recherche/fonctions").catch(() => [])) || [];     // le nom des fonctions
      if (!rch.fonctions.length) rch.fonctions = null;
      modaleFiltresCollection(s, data, { compte, chercherNoms }, () => { page = 1; tout(); });
    },
  };
  col.menu = () => [["Classeurs", actions.classeurs, "", "livre"], ["Historique", () => { location.hash = "#/collection/historique"; }, "", "versions"],
    ["Copier la liste", copier, "", "copier"]];
  // une carte prise ou rangée depuis une fiche (ou un deck) : la liste suit, tant que l'écran est là
  const suivre = async () => {
    if (!el.isConnected) return removeEventListener("atelier-collection", suivre);
    try { await recharger(); lieux(); rendre(); } catch (_) {}
  };
  addEventListener("atelier-collection", suivre);
  el.addEventListener("click", (ev) => {
    const a = ev.target.closest(".col-tete [data-act], .col-barre [data-act]");
    if (a) return actions[a.dataset.act]();
    const ou = ev.target.closest("[data-ou]");
    if (ou) { s.ou = ou.dataset.ou; s.cl = ""; s.deck = ""; page = 1; return tout(); }
    const o = ev.target.closest("[data-ote]");
    if (o) {
      if (["prendre", "plusieurs"].includes(o.dataset.ote)) s[o.dataset.ote] = false;
      else for (const k of o.dataset.ote.split(",")) delete s.crit[k];
      page = 1;
      return tout();
    }
  });
  el.addEventListener("change", (ev) => {
    if (ev.target.id === "col-cl") { s.cl = ev.target.value; page = 1; return tout(); }
  });
  let minuteur;
  champ.oninput = () => { clearTimeout(minuteur); minuteur = setTimeout(() => { s.q = champ.value; page = 1; adresse(); rendre(); }, 120); };
  const trier = (k) => {                                     // un autre tri (dans son sens naturel), ou le même inversé
    if (k === tri) sens = sens === "desc" ? "asc" : "desc";
    else { tri = k; sens = TRI_COLLECTION_DESC[tri] ? "desc" : "asc"; }
    PREF.set("tri-collection", tri);
    PREF.set("sens-collection", sens);
    page = 1;
    rendre();
  };
  res.onclick = async (ev) => {
    const c = ev.target.closest(".rch-col");
    if (c) return trier(c.dataset.tri);                      // en-tête : trier, ou inverser l'ordre
    if (ev.target.closest("#col-sens")) return trier(tri);
    const v = ev.target.closest("[data-vue]");
    if (v) { vueImages = v.dataset.vue === "images"; PREF.set("vue-collection", v.dataset.vue); return rendre(); }
    const p = ev.target.closest("[data-page]");
    if (p) {
      const bas = !!p.closest(".rch-bas");
      page = +p.dataset.page;
      rendre();
      if (bas) res.scrollIntoView({ block: "start" });
      return;
    }
    const b = ev.target.closest("[data-n]");
    if (b) {
      const x = vus[+b.closest("[data-i]").dataset.i];
      b.disabled = true;
      try { await modifier({ nom: x.nom, n: +b.dataset.n, classeur: x.cl }); } catch (e) { erreur(e); b.disabled = false; }
      return;
    }
    const o = ev.target.closest('[data-act="ouvrir"]');
    if (o) ficheRecherche(+o.closest("[data-i]").dataset.i, { liste: vus, deck: null });
  };
  res.onchange = (ev) => {
    if (ev.target.id === "col-tri") return trier(ev.target.value);
    if (ev.target.matches("[data-par-page]")) { PREF.set("par-page", ev.target.value); page = 1; return rendre(); }
    if (!ev.target.matches(".rch-page")) return;
    page = +ev.target.value || 1;
    rendre();
  };
  try {
    await recharger();
    await tout();
  } catch (e) { res.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; }
}

// Filtres : où (au classeur et en manque dans un deck, dans plusieurs decks) et les critères de la recherche avancée les
// plus courants ; le bouton du bas dit combien de cartes il reste. « Recherche avancée » : tous les critères, dans ma
// collection
function modaleFiltresCollection(s, data, { compte, chercherNoms }, fin) {
  const c = { ...s.crit };
  ouvrirModale(`<h2>Filtres</h2>
    <form class="col-filtres" id="col-filtres" autocomplete="off">
      <section><h3>Où</h3><div class="rch-bascules">
        <button type="button" class="rch-bascule ${s.prendre ? "actif" : ""}" data-bascule="prendre" aria-pressed="${s.prendre}">À prendre au classeur</button>
        <button type="button" class="rch-bascule ${s.plusieurs ? "actif" : ""}" data-bascule="plusieurs" aria-pressed="${s.plusieurs}">Dans plusieurs decks</button></div></section>
      <section><h3>Couleurs</h3>${rchSymboles("coul", c.coul, "WUBRGC", c.oblig)}
        <p class="rch-explic muet petit"><span class="rch-explic-txt">${esc(texteCouleurs(c.coul, c.oblig, c.id === "1"))}</span><button type="button" class="aide-q" data-act="aide-couleurs" aria-label="Pense-bête des couleurs">?</button></p>
        <div class="rch-cases">${rchCase("id", "Identité de couleur", c)}</div></section>
      <section><h3>Types</h3><div class="rch-types">${RCH_TYPES.map(([k, l]) => `<label class="rch-case"><input type="checkbox" name="types" value="${k}" ${(c.types || "").split(",").includes(k) ? "checked" : ""}> ${l}</label>`).join("")}</div></section>
      <section><h3>Texte <button type="button" class="aide-q" data-act="aide-texte" aria-label="Pense-bête de la recherche texte">?</button></h3>
        <input class="champ" name="texte" type="search" value="${esc(c.texte || "")}" placeholder="défaussez, &quot;chaque adversaire&quot;…"></section>
      <section class="col-nombres"><h3>Valeur de mana · Prix</h3>
        <label>Min ${rchChamp("mvmin", c, 'inputmode="decimal" size="3"')}</label><label>Max ${rchChamp("mvmax", c, 'inputmode="decimal" size="3"')}</label>
        <label>Prix max ${rchChamp("prixmax", c, 'inputmode="decimal" size="4"')} €</label>
        ${BUDGET < Infinity ? `<button type="button" class="btn btn-petit" data-act="budget">≤ ${BUDGET_TXT}</button>` : ""}</section>
      <section><h3>Fonctions</h3><div class="rch-bascules">${FN_RAPIDES.map((k) => `<button type="button" class="rch-bascule ${(c.fn || "").split(",").includes(k) ? "actif" : ""}" data-fn="${k}" aria-pressed="${(c.fn || "").split(",").includes(k)}">${esc(nomFn(k, true))}</button>`).join("")}</div></section>
      <p><a class="lien-discret" data-act="avancee" href="#/recherche">${ico("chercher")}Recherche avancée dans ma collection</a></p>
    </form>
    <div class="boutons"><button type="button" class="btn btn-discret" data-act="raz">Tout effacer</button>
      <button type="button" class="btn btn-accent" data-act="voir">Voir les cartes</button></div>`, (b) => {
    const form = $("#col-filtres", b), voir = $('[data-act="voir"]', b);
    let numero = 0, minuteur;
    const lire = () => {
      const r = {};
      for (const n of ["texte", "mvmin", "mvmax", "prixmax"]) { const v = form.elements[n].value.trim(); if (v) r[n] = v; }
      if (c.prixmin) r.prixmin = c.prixmin;                  // gardé s'il vient de la recherche avancée
      const coul = $$(".rch-sym.actif", form).map((x) => x.dataset.k).join(""), oblig = $$(".rch-sym.oblig", form).map((x) => x.dataset.k).join("");
      if (coul) r.coul = coul;
      if (oblig) r.oblig = oblig;
      if (form.elements.id.checked) r.id = "1";
      const types = $$('input[name="types"]:checked', form).map((x) => x.value).join(",");
      if (types) { r.types = types; if (c.tm) r.tm = c.tm; }
      const fn = $$("[data-fn].actif", form).map((x) => x.dataset.fn).join(",");
      if (fn) r.fn = fn;
      return r;
    };
    const bascules = () => Object.fromEntries($$("[data-bascule]", form).map((x) => [x.dataset.bascule, x.classList.contains("actif")]));
    const compter = async () => {                         // « Voir 9 cartes »
      const k = ++numero, crit = lire(), bs = bascules();
      voir.textContent = "Voir les cartes";
      let noms = null;
      if (Object.keys(crit).length) { try { noms = await chercherNoms(crit); } catch (_) { return; } }
      if (k !== numero) return;
      const n = compte(noms, bs);
      voir.textContent = n ? `Voir ${sepMilliers(n)} carte${n > 1 ? "s" : ""}` : "Aucune carte";
    };
    const plusTard = () => { clearTimeout(minuteur); minuteur = setTimeout(compter, 250); };
    form.addEventListener("input", plusTard);
    form.addEventListener("change", (ev) => { if (ev.target.name === "id") majTexteCouleurs(form); plusTard(); });
    form.addEventListener("submit", (ev) => ev.preventDefault());
    b.addEventListener("click", (ev) => {
      const sym = ev.target.closest(".rch-sym");
      if (sym) {
        marquerCouleur(sym, !sym.classList.contains("actif") ? "actif" : sym.classList.contains("oblig") || sym.dataset.k === "C" ? "" : "oblig");
        majTexteCouleurs(form);
        return plusTard();
      }
      const t = ev.target.closest("[data-bascule], [data-fn]");
      if (t) { const on = !t.classList.contains("actif"); t.classList.toggle("actif", on); t.setAttribute("aria-pressed", on); return plusTard(); }
      const a = ev.target.closest("[data-act]");
      if (!a) return;
      if (a.dataset.act === "aide-couleurs") return penseBeteCouleurs(form);
      if (a.dataset.act === "aide-texte") return penseBeteTexte(form);
      if (a.dataset.act === "budget") { form.elements.prixmax.value = String(BUDGET); return plusTard(); }
      if (a.dataset.act === "raz") {
        form.reset();
        for (const x of $$(".rch-sym", form)) marquerCouleur(x, "");
        for (const x of $$("[data-bascule].actif, [data-fn].actif", form)) { x.classList.remove("actif"); x.setAttribute("aria-pressed", "false"); }
        for (const n of ["texte", "mvmin", "mvmax", "prixmax"]) form.elements[n].value = "";
        for (const x of $$('input[type="checkbox"]', form)) x.checked = false;
        delete c.prixmin;
        majTexteCouleurs(form);
        return plusTard();
      }
      if (a.dataset.act === "avancee") {                    // tous les critères : la recherche avancée, dans ma collection
        ev.preventDefault();
        fermerModale();
        location.hash = "#/recherche?" + critVersHash({ ...RCH_DEFAUTS, format: "", ...lire(), col: "1", r: "1" });
        return;
      }
      if (a.dataset.act === "voir") {
        s.crit = lire();
        Object.assign(s, bascules());
        fermerModale();
        fin();
      }
    });
    compter();
  }, { focus: false });
}

// Ajouter : on tape, on touche la carte, elle va dans le classeur choisi ; le champ reste ouvert pour la suivante. Aussi :
// coller une liste, importer une collection (CSV de ManaBox, Moxfield…)
function modaleAjoutCollection(data, choisi, fin) {
  const noms = data.classeurs.map((c) => c.nom);
  let cl = noms.includes(choisi) ? choisi : noms[0] || "Classeur", total = 0;
  const ajoutees = new Map();                                // nom → {fr, n dans le classeur}
  ouvrirModale(`<h2>Ajouter</h2>
    <div id="ca-champ"></div>
    ${noms.length > 1 ? `<label class="opt-champ col-dans"><span>Dans</span><select class="champ" id="ca-cl">${noms.map((n) =>
      `<option value="${esc(n)}" ${n === cl ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>` : ""}
    <div id="ca-liste" class="col-ajoutees"></div>
    <details class="cl-coller"><summary>Coller une liste</summary>
      <textarea class="champ" id="ca-texte" rows="6" placeholder="1 Sol Ring&#10;2 Lightning Bolt&#10;…"></textarea>
      <div class="form-ligne"><button type="button" class="btn btn-petit" id="ca-coller">Ajouter ces cartes</button></div></details>
    <label class="btn btn-discret ecrit col-importer">${ico("dossier")}Importer une collection…<input type="file" class="fichier-cache" accept=".csv,.txt,text/csv,text/plain"></label>
    <div class="boutons"><span class="muet" id="ca-total"></span><button type="button" class="btn btn-accent" id="ca-fin">Terminé</button></div>`, (b) => {
    const liste = $("#ca-liste", b);
    const rendre = () => {
      liste.innerHTML = [...ajoutees].reverse().map(([nom, x]) => `<div class="col-ajoutee" data-nom="${esc(nom)}">
          <span class="nom"><span class="en">${esc(nom)}</span>${x.fr && x.fr !== nom ? `<span class="fr muet">${esc(x.fr)}</span>` : ""}</span>
          ${qteCollection({ nom, n: x.n, cl })}</div>`).join("");
      $("#ca-total", b).textContent = total ? `${sepMilliers(total)} carte${total > 1 ? "s" : ""}` : "";
    };
    const ecrire = async (corps) => {
      const r = await api("/api/classeur", { method: "POST", body: { ...corps, classeur: cl } });
      fin(r);
      return r;
    };
    const dans = (r, nom) => ((r.cartes || []).find((x) => x.nom === nom) || { classeurs: {} }).classeurs[cl] || 0;
    const rech = rechercheCarte($("#ca-champ", b), { deck: () => null, placeholder: "Nom de la carte…",
      surChoix: async (x) => {
        try {
          const r = await ecrire({ liste: "1 " + x.nom });
          ajoutees.delete(x.nom);
          ajoutees.set(x.nom, { fr: x.fr, n: dans(r, x.nom) });
          total += 1;
          rendre();
          rech.vider();
        } catch (e) { erreur(e); }
      } });
    if ($("#ca-cl", b)) $("#ca-cl", b).onchange = (ev) => { cl = ev.target.value; ajoutees.clear(); rendre(); };
    liste.onclick = async (ev) => {
      const bt = ev.target.closest("[data-n]");
      if (!bt) return;
      const nom = bt.closest("[data-nom]").dataset.nom, x = ajoutees.get(nom), n = Math.max(0, +bt.dataset.n);
      bt.disabled = true;
      try {
        const r = await ecrire({ nom, n });
        total += n - x.n;
        x.n = dans(r, nom);
        rendre();
      } catch (e) { erreur(e); bt.disabled = false; }
    };
    $("#ca-coller", b).onclick = async (ev) => {
      const t = $("#ca-texte", b), bt = ev.currentTarget;
      if (!t.value.trim()) return;
      bt.disabled = true;
      try {
        const avant = (data.classeurs.find((c) => c.nom === cl) || { n: 0 }).n;
        const r = await ecrire({ liste: t.value });
        const n = ((r.classeurs || []).find((c) => c.nom === cl) || { n: 0 }).n - avant;
        total += n;
        t.value = (r.inconnues || []).join("\n");              // les introuvables restent, à corriger
        rendre();
        toast([n && `${n} carte${n > 1 ? "s" : ""} ajoutée${n > 1 ? "s" : ""}.`,
          (r.inconnues || []).length && `Introuvable${r.inconnues.length > 1 ? "s" : ""} : ${r.inconnues.join(", ")}`].filter(Boolean).join(" "));
      } catch (e) { erreur(e); }
      bt.disabled = false;
    };
    $(".col-importer input", b).onchange = (ev) => {
      const f = ev.target.files[0];
      ev.target.value = "";
      if (f) importerCollection(f, cl, (data.classeurs.find((c) => c.nom === cl) || { n: 0 }).n, fin);
    };
    $("#ca-fin", b).onclick = () => fermerModale();
    rendre();
  });
}

// Classeurs : les créer, les renommer, les supprimer (ses cartes vont dans un autre classeur, ou quittent la collection)
function modaleClasseurs(data, fin) {
  const rendre = (b) => {
    const cls = data.classeurs;
    $("#mc-liste", b).innerHTML = cls.length ? cls.map((c) => `<div class="col-classeur" data-cl="${esc(c.nom)}">
        <span class="nom">${esc(c.nom)} <span class="muet petit">${sepMilliers(c.n)} carte${c.n > 1 ? "s" : ""}</span></span>
        <button type="button" class="btn btn-petit btn-discret" data-mc="renommer">Renommer</button>
        ${cls.length > 1 || c.n ? `<button type="button" class="btn btn-petit btn-discret" data-mc="supprimer">Supprimer</button>` : ""}</div>`).join("")
      : `<p class="muet">Aucun classeur.</p>`;
  };
  const gerer = async (b, corps) => {
    const r = await api("/api/classeurs", { method: "POST", body: corps });
    data.classeurs = r.classeurs;
    rendre(b);
    fin();
    return r;
  };
  ouvrirModale(`<h2>Classeurs</h2>
    <div id="mc-liste"></div>
    <form class="form-ligne col-nouveau" id="mc-nouveau"><input class="champ" name="nom" maxlength="60" placeholder="Nouveau classeur" aria-label="Nom du nouveau classeur">
      <button class="btn btn-accent" type="submit">${ico("plus")}Créer</button></form>`, (b) => {
    rendre(b);
    $("#mc-nouveau", b).onsubmit = async (ev) => {
      ev.preventDefault();
      const champ = ev.target.elements.nom;
      if (!champ.value.trim()) return champ.focus();
      try { const r = await gerer(b, { op: "creer", nom: champ.value }); champ.value = ""; toast(`Classeur « ${r.nom} » créé.`); }
      catch (e) { erreur(e); }
    };
    $("#mc-liste", b).onclick = async (ev) => {
      const bt = ev.target.closest("[data-mc]");
      if (!bt) return;
      const nom = bt.closest("[data-cl]").dataset.cl, c = data.classeurs.find((x) => x.nom === nom) || { n: 0 };
      if (bt.dataset.mc === "renommer") {
        const ligne = bt.closest("[data-cl]");
        ligne.innerHTML = `<form class="form-ligne col-renommer"><input class="champ" name="nom" maxlength="60" value="${esc(nom)}" aria-label="Nouveau nom de ${esc(nom)}">
          <button class="btn btn-petit btn-accent" type="submit">Renommer</button><button class="btn btn-petit btn-discret" type="button" data-mc="annuler">Annuler</button></form>`;
        const f = $("form", ligne);
        f.elements.nom.select();
        f.onsubmit = async (e2) => { e2.preventDefault(); try { await gerer(b, { op: "renommer", nom, nouveau: f.elements.nom.value }); } catch (e) { erreur(e); } };
        $('[data-mc="annuler"]', f).onclick = () => rendre(b);
        return;
      }
      // supprimer : vide, sans question ; sinon, où vont ses cartes
      const autres = data.classeurs.filter((x) => x.nom !== nom);
      if (!c.n) {
        try { await gerer(b, { op: "supprimer", nom }); toast(`Classeur « ${nom} » supprimé.`); } catch (e) { erreur(e); }
        return;
      }
      ouvrirModale(`<h2>Supprimer « ${esc(nom)} »</h2>
        <label class="opt-champ"><span>Ses ${sepMilliers(c.n)} carte${c.n > 1 ? "s" : ""}</span><select class="champ" id="ms-vers">
          ${autres.map((x) => `<option value="${esc(x.nom)}">vont dans ${esc(x.nom)}</option>`).join("")}
          <option value="">quittent ma collection</option></select></label>
        <div class="boutons"><button class="btn btn-danger" id="ms-oui">Supprimer</button></div>`, (b2) => {
        $("#ms-oui", b2).onclick = async (e2) => {
          e2.currentTarget.disabled = true;
          try {
            const vers = $("#ms-vers", b2).value;
            const r = await api("/api/classeurs", { method: "POST", body: { op: "supprimer", nom, vers } });
            data.classeurs = r.classeurs;
            fin();
            toast(`Classeur « ${nom} » supprimé.`);
            modaleClasseurs(data, fin);
          } catch (e) { erreur(e); e2.currentTarget.disabled = false; }
        };
      }, { focus: false });
    };
  }, { focus: false });
}

// une collection exportée d'une autre appli (CSV de ManaBox, Moxfield, Archidekt… ou liste) : aperçu, puis ajout dans un
// classeur, sans les exemplaires déjà notés dans les decks (le classeur, c'est ce qui n'est pas dans un deck)
async function importerCollection(fichier, cl, dejaLa, fin) {
  let texte, a;
  try {
    texte = await fichier.text();
    toast("Lecture de la collection…", 60000);
    a = await api("/api/classeur/importer", { method: "POST", body: { texte, apercu: true } });
    toast("Collection lue.", 1);
  } catch (e) { return erreur(e); }
  if (!a.cartes) return toast("Aucune carte reconnue dans ce fichier.");
  ouvrirModale(`
    <h2>Importer une collection</h2>
    <p><strong>${sepMilliers(a.cartes)} carte${a.cartes > 1 ? "s" : ""}</strong> dans ${esc(fichier.name)}</p>
    ${a.en_decks ? `<label class="petit"><input type="checkbox" id="ic-sans" checked> Sans les ${sepMilliers(a.en_decks)} déjà dans mes decks</label>` : ""}
    ${a.inconnues.length ? `<details class="petit"><summary>${a.inconnues.length} introuvable${a.inconnues.length > 1 ? "s" : ""}</summary>
      <p class="muet">${a.inconnues.map(esc).join(", ")}</p></details>` : ""}
    <div class="boutons">
      ${dejaLa ? `<button class="btn" id="ic-remplacer">Remplacer ${esc(cl)}</button>` : ""}
      <button class="btn btn-accent" id="ok">Ajouter dans ${esc(cl)}</button></div>`, (b) => {
    const importer = async (remplacer, bouton) => {
      $$(".boutons .btn", b).forEach((x) => { x.disabled = true; });
      bouton.textContent = "Import…";
      try {
        const sans = $("#ic-sans", b);
        const r = await api("/api/classeur/importer", { method: "POST", body: { texte, remplacer, sans_decks: !!(sans && sans.checked), classeur: cl } });
        fermerModale();
        fin({ cartes: r.classeur, classeurs: r.classeurs });
        toast("Collection importée.");
      } catch (e) {
        erreur(e);
        $$(".boutons .btn", b).forEach((x) => { x.disabled = false; });
      }
    };
    $("#ok", b).onclick = (ev) => importer(false, ev.currentTarget);
    if ($("#ic-remplacer", b)) $("#ic-remplacer", b).onclick = (ev) => importer(true, ev.currentTarget);
  });
}

// supprimer un deck : les cartes que j'y ai retournent au classeur (case cochée ; lequel, si j'en ai plusieurs), ou
// quittent ma collection avec lui
async function supprimerDeck(d) {
  let n = 0, cls = [];
  try {
    const [plein, poss, r] = await Promise.all([d.cartes ? d : api(`/api/decks/${enc(d.id)}`), possedeesDeck(d), api("/api/classeurs")]);
    const ex = {};
    for (const c of plein.cartes) if (!estBase(c)) ex[c.nom] = (ex[c.nom] || 0) + c.n;
    n = Object.entries(ex).reduce((s, [nom, k]) => s + Math.min(k, +poss[nom] || 0), 0);
    cls = r.classeurs.map((c) => c.nom);
  } catch (_) {}
  const supprimer = async (ranger) => {
    try {
      await api(`/api/decks/${enc(d.id)}/supprimer`, { method: "POST", body: ranger ? { ranger } : {} });
      etat.deck = null;
      etat.decks = [];
      location.hash = "#/";
      toast(`Deck « ${d.titre} » supprimé.`);
      collectionChangee();
    } catch (e) { erreur(e); }
  };
  if (!n) return confirm(`Supprimer le deck « ${d.titre} » ?`) && supprimer("");
  const choisi = cls.includes(PREF.get("ranger-classeur", "")) ? PREF.get("ranger-classeur", "") : cls[0] || "Classeur";
  ouvrirModale(`<h2>Supprimer le deck « ${esc(d.titre)} » ?</h2>
    <label class="sd-ranger"><input type="checkbox" id="sd-ranger" checked> Remettre ses ${n} carte${n > 1 ? "s" : ""} ${cls.length > 1 ? "dans" : "au classeur"}</label>
    ${cls.length > 1 ? `<select class="champ" id="sd-cl" aria-label="Classeur">${cls.map((c) => `<option ${c === choisi ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>` : ""}
    <div class="boutons"><button class="btn" data-act="non">Annuler</button><button class="btn btn-danger" data-act="oui">${ico("corbeille")}Supprimer</button></div>`, (b) => {
    const cl = $("#sd-cl", b), coche = $("#sd-ranger", b);
    coche.onchange = () => { if (cl) cl.disabled = !coche.checked; };
    $('[data-act="non"]', b).onclick = () => fermerModale();
    $('[data-act="oui"]', b).onclick = () => {
      const v = coche.checked ? (cl ? cl.value : choisi) : "";
      if (cl && coche.checked) PREF.set("ranger-classeur", v);
      fermerModale();
      supprimer(v);
    };
  });
}

// ------------------------------------------------------------------ onglet Liste : rangement, tri, filtre
const TITRE_ALERTE = {
  "hors couleurs": "Une de ses couleurs n'est pas dans l'identité de ton commandant : interdite dans ce deck",
  "ne peut pas être commandant": "Seules les créatures légendaires (et quelques planeswalkers, véhicules ou vaisseaux qui le disent) peuvent être commandant",
  "partenaires incompatibles": "Deux commandants seulement s'ils vont ensemble : Partner (ou Partner with l'autre), Friends forever, Historique (Choose a Background), compagnon du Docteur",
  "trop de commandants": "Un commandant, ou deux s'ils sont partenaires",
  "en double": "Une seule copie par carte en Commander (sauf les terrains de base et les cartes qui le permettent)",
  "interdite": "Carte bannie en Commander",
  "non légale": "Carte non légale en Commander (carte Un-, Alchimie…)",
};
const AFFICHAGE = "visuel";                              // affichage par défaut d'un deck : les images d'abord, partout
const ORDRE_TYPES = ["Créatures", "Planeswalkers", "Batailles", "Éphémères", "Rituels", "Artefacts", "Enchantements", "Terrains", "Autres"];
// fonctions (Scryfall Tagger, familles calculées par recherche.fonctions_cartes) : une carte est rangée sous la première des siennes
const ORDRE_FONCTIONS = ["Ramp", "Pioche", "Tuteurs", "Removal", "Balayages", "Contresorts", "Recursion", "Protection", "Autres", "Terrains"];
const fonctionPrincipale = (c) => (estTerrain(c) ? "Terrains" : (c.fonctions || [])[0] || "Autres");
const ABREV = { "Créatures": "Cré", "Planeswalkers": "PW", "Batailles": "Bat", "Éphémères": "Éph", "Rituels": "Rit", "Artefacts": "Art",
  "Enchantements": "Ench", "Terrains": "Ter", "Autres": "?" };

function typeCarte(t) {
  t = t || "";
  if (/\bLand\b/.test(t)) return "Terrains";
  if (/\bCreature\b/.test(t)) return "Créatures";
  if (/\bPlaneswalker\b/.test(t)) return "Planeswalkers";
  if (/\bBattle\b/.test(t)) return "Batailles";
  if (/\bInstant\b/.test(t)) return "Éphémères";
  if (/\bSorcery\b/.test(t)) return "Rituels";
  if (/\bArtifact\b/.test(t)) return "Artefacts";
  if (/\bEnchantment\b/.test(t)) return "Enchantements";
  return "Autres";
}

const estBase = (c) => /^Basic\b/.test(c.info.type || "");
const nomAffiche = (c) => c.info.fr || c.nom;
const TRIS = {
  cout: (a, b) => (estBase(b) - estBase(a)) || (a.info.mv || 0) - (b.info.mv || 0) || a.nom.localeCompare(b.nom),
  nom: (a, b) => a.nom.localeCompare(b.nom),
  prix: (a, b) => (b.info.prix || 0) - (a.info.prix || 0) || a.nom.localeCompare(b.nom),
};

function correspond(c, q) {
  q = (q || "").trim();
  if (!q) return true;
  if (q.startsWith("#")) {                      // clic sur un tag : ce tag exactement
    const t = sansAccent(q.slice(1));
    return c.tags.some((x) => sansAccent(x) === t);
  }
  const h = sansAccent([c.nom, c.info.fr, c.info.type, typeCarte(c.info.type), ...c.tags, ...(c.fonctions || []), ...(c.fonctions_detail || [])].join(" | "));
  return sansAccent(q).split(/\s+/).every((m) => h.includes(m));
}

function grouper(cartes, rangement) {
  const g = new Map();
  const ajoute = (cle, c) => { if (!g.has(cle)) g.set(cle, []); g.get(cle).push(c); };
  for (const c of cartes) {
    if (c.cat === "Commander") ajoute("Commandant", c);
    else if (c.cat === "Maybeboard") ajoute("Maybeboard", c);
    else ajoute(rangement === "tags" ? c.cat : rangement === "fonction" ? fonctionPrincipale(c) : typeCarte(c.info.type), c);
  }
  const rang = (k) => k === "Commandant" ? -1 : k === "Maybeboard" ? 999
    : rangement === "tags" ? (k === "Sans catégorie" ? 998 : 0)
    : (rangement === "fonction" ? ORDRE_FONCTIONS : ORDRE_TYPES).indexOf(k);
  return [...g.keys()].sort((a, b) => rang(a) - rang(b)).map((k) => ({ cat: k, cartes: g.get(k) }));
}

function legendeCarte(c) {
  const f = c.info || {};
  return `${f.fr && f.fr !== c.nom ? f.fr + " — " : ""}${f.prix == null ? "prix inconnu" : euros(f.prix)}${f.prix_edition ? ` (${f.prix_edition})` : ""}${f.gc ? " · Game Changer" : ""}`;
}

// sur le téléphone, les réglages moins courants d'une barre d'outils (.pli) se replient derrière ce bouton
function boutonPlis(libelle, ouvert = false) {
  return `<button type="button" class="btn btn-icone outils-plus" aria-label="${esc(libelle)}" title="${esc(libelle)}" aria-expanded="${ouvert}">${ico("reglages")}</button>`;
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest(".outils-plus");
  if (b) b.setAttribute("aria-expanded", b.closest(".repliable").classList.toggle("ouvert"));
});

function segments(pref, valeurs, def) {
  const v = PREF.get(pref, def);
  return `<div class="segments" role="group">${valeurs.map(([k, l, i]) =>
    `<button type="button" data-pref="${pref}" data-val="${k}" class="${k === v ? "actif" : ""}" aria-pressed="${k === v}" ${i ? `aria-label="${l}"` : ""}>${i ? ico(i) : ""}<span class="seg-txt">${l}</span></button>`).join("")}</div>`;
}

function ongletListe(el, d) {
  el.innerHTML = `
    ${!d.cartes.length ? `<div class="panneau vide"><p>Ce deck est vide.</p><button class="btn btn-accent ecrit" id="vide-ajouter">${ico("plus")}Ajouter des cartes</button></div>` : `
    <div class="barre-outils repliable">
      ${segments("affichage", [["visuel", "Visuel", "cartes"], ["liste", "Liste", "liste"]], AFFICHAGE)}
      <label class="outil pli petit muet" id="outil-taille" ${PREF.get("affichage", AFFICHAGE) === "visuel" ? "" : "hidden"}>Taille
        <input type="range" id="taille" min="80" max="220" step="5" value="${tailleCartes()}" aria-label="Taille des cartes"></label>
      <label class="outil pli petit muet">Ranger par
        <select class="champ champ-petit" id="rangement">${[["type", "type"], ["tags", "tags"], ["fonction", "fonction"]].map(([v, l]) =>
          `<option value="${v}" ${PREF.get("rangement", "type") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="outil pli petit muet">Trier par
        <select class="champ champ-petit" id="tri">${[["cout", "coût"], ["nom", "nom"], ["prix", "prix"]].map(([v, l]) =>
          `<option value="${v}" ${PREF.get("tri", "cout") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <input class="champ filtre" id="filtre" type="search" placeholder="Filtrer…" value="${esc(etat.filtre)}" aria-label="Filtrer les cartes">
      ${boutonPlis("Rangement et tri")}
    </div>
    <div id="groupes"></div>
    <h2>Statistiques</h2>
    <div id="resume-stats">${resumeStats(d)}</div>${barreChoix()}`}`;
  if (!d.cartes.length) { $("#vide-ajouter", el).onclick = () => modaleAjout(); return; }

  const zone = $("#groupes", el);
  const rendre = () => rendreGroupes(zone, d);
  choix.clear();
  rendre();
  brancherChoix(el, zone, d);
  $$(".segments button", el).forEach((b) => b.addEventListener("click", () => {
    PREF.set(b.dataset.pref, b.dataset.val);
    $$(`.segments button[data-pref="${b.dataset.pref}"]`, el).forEach((x) => {
      x.classList.toggle("actif", x === b);
      x.setAttribute("aria-pressed", x === b);
    });
    $("#outil-taille", el).hidden = PREF.get("affichage", AFFICHAGE) !== "visuel";
    rendre();
  }));
  // la taille change en direct ; les images sont rechoisies (petite ou grande) au relâcher
  $("#taille", el).oninput = (ev) => {
    $$(".flot", zone).forEach((g) => {
      g.style.setProperty("--l", ev.target.value + "px");
      g.classList.toggle("serre", +ev.target.value < SERRE);
    });
    ajusterTitres(zone);
  };
  $("#taille", el).onchange = (ev) => { PREF.set("taille-cartes", ev.target.value); rendre(); };
  $("#tri", el).onchange = (ev) => { PREF.set("tri", ev.target.value); rendre(); };
  $("#rangement", el).onchange = (ev) => { PREF.set("rangement", ev.target.value); rendre(); };
  $("#filtre", el).oninput = (ev) => { etat.filtre = ev.target.value; rendre(); };
  zone.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-tag]");
    if (t) {
      etat.filtre = t.dataset.tag;
      $("#filtre", el).value = etat.filtre;
      rendre();
      return;
    }
    if (ev.target.closest("a:not(.lien-carte)")) return;          // le prix ouvre Cardmarket
    const m = ev.target.closest("[data-carte]");
    if (m) ouvrirCarte(d.cartes[+m.dataset.carte]);
  });
}

function rendreGroupes(zone, d) {
  const visuel = PREF.get("affichage", AFFICHAGE) === "visuel";
  const rangement = PREF.get("rangement", "type");
  const tri = TRIS[PREF.get("tri", "cout")] || TRIS.cout;
  const groupes = grouper(d.cartes.filter((c) => correspond(c, etat.filtre)), rangement);
  if (!groupes.length) { etat.ordre = []; zone.innerHTML = `<p class="muet">Aucune carte ne correspond à « ${esc(etat.filtre)} ».</p>`; return; }
  groupes.forEach((g) => g.cartes.sort(tri));
  etat.ordre = groupes.flatMap((g) => g.cartes.map((c) => c.index));     // pour « carte précédente / suivante » dans la fiche
  const entete = (g, cartes) => {
    const n = cartes.reduce((s, c) => s + c.n, 0);
    const prix = cartes.reduce((s, c) => s + (c.info.prix || 0) * c.n, 0);
    return [`<span class="nb-groupe">${n}</span> ${esc(g.cat)} <span class="muet petit">${euros(prix)}</span>`, `${n} ${g.cat} · ${euros(prix)}`];
  };
  if (visuel) {
    // vue Visuel façon Magic-Ville : les catégories s'enchaînent sans changer de ligne, le titre au-dessus de la première carte ;
    // le Maybeboard à part, sous le deck
    const t = tailleCartes();
    const flot = (gs, cls = "") => !gs.length ? "" : `<div class="flot ${cls} ${t < SERRE ? "serre" : ""}" style="--l:${t}px">${gs.map((g) => {
      // les commandants sont dans l'en-tête du deck (sauf s'ils n'ont pas d'image)
      const cartes = g.cat === "Commandant" ? g.cartes.filter((c) => !c.info.image) : g.cartes;
      if (!cartes.length) return "";
      const [html, titre] = entete(g, cartes);
      const tete = `<span class="flot-titre" style="--n:${cartes.length}" title="${esc(titre)}">${html}</span>`;
      return cartes.map((c, i) => carteVisuelle(c, i ? "" : tete, i === cartes.length - 1, t)).join("");
    }).join("")}</div>`;
    zone.innerHTML = flot(groupes.filter((g) => g.cat !== "Maybeboard"))
      + flot(groupes.filter((g) => g.cat === "Maybeboard"), "flot-maybe");
    ajusterTitres(zone);
    return;
  }
  zone.innerHTML = groupes.map((g) => `<div class="groupe ${g.cat === "Maybeboard" ? "groupe-maybe" : ""}">
      <div class="groupe-titre">${entete(g, g.cartes)[0]}</div>
      ${g.cartes.map((c) => ligneCarte(c, rangement)).join("")}
    </div>`).join("");
}

const SERRE = 130;                       // en dessous, la légende garde le nom et seuls les prix au-dessus du budget
function tailleCartes() {
  const t = +PREF.get("taille-cartes", 115);
  return t >= 80 && t <= 220 ? t : 115;
}

// un titre de catégorie qui commence en fin de ligne s'arrête au bord (avec « … ») au lieu d'être coupé net
function ajusterTitres(zone) {
  $$(".flot", zone).forEach((g) => {
    const droite = g.getBoundingClientRect().right;
    $$(".flot-titre", g).forEach((x) => x.style.setProperty("--reste", Math.max(0, droite - x.getBoundingClientRect().left) + "px"));
  });
}
let ajustement = 0;
addEventListener("resize", () => {
  cancelAnimationFrame(ajustement);
  ajustement = requestAnimationFrame(() => { const z = $("#groupes"); if (z) ajusterTitres(z); });
});

function badgesAlerte(c) {
  return (c.alertes || []).map((a) => `<span class="badge badge-alerte" title="${esc(TITRE_ALERTE[a] || "")}">${esc(a)}</span>`).join("");
}

function ligneCarte(c, rangement) {
  const f = c.info || {};
  const tags = c.tags.filter((t) => t !== "Maybeboard" && t !== "Commander" && !(rangement === "tags" && t === c.cat));
  const cher = (f.prix || 0) > BUDGET;
  return `<div class="ligne ligne-carte ${choix.has(c.index) ? "choisie" : ""}" data-carte="${c.index}">${caseChoix()}
    <span class="qte">${c.n > 1 ? c.n + "×" : ""}</span>
    <span class="nom"><a class="en lien-carte" href="${hrefCarte(c.nom)}" data-image="${esc(f.image)}" data-legende="${esc(legendeCarte(c))}" ${cher ? 'data-cher="1"' : ""}>${esc(c.nom)}</a>${f.fr && f.fr !== c.nom ? `<a class="fr lien-carte" href="${hrefCarte(c.nom)}" data-image="${esc(f.image)}" data-legende="${esc(legendeCarte(c))}" ${cher ? 'data-cher="1"' : ""}>${esc(f.fr)}</a>` : ""}
      ${tags.map((t) => `<button type="button" class="tag" data-tag="#${esc(t)}" title="Voir toutes les cartes « ${esc(t)} »">${esc(t)}</button>`).join("")}</span>
    ${mana(f.cout)}
    <span class="badges">
      ${badgesAlerte(c)}
      ${f.gc ? `<span class="badge badge-gc" title="Game Changer : 3 au plus en bracket 3, 6 en bracket 4">Game Changer</span>` : ""}
      ${cher ? `<span class="badge badge-cher" title="Au-dessus de ton budget de ${BUDGET_TXT} par carte">&gt; ${BUDGET_TXT}</span>` : ""}
    </span>
    ${f.prix_lien ? `<a class="prix ${cher ? "cher" : ""}" href="${esc(f.prix_lien)}" target="_blank" rel="noopener" title="${esc(f.prix_edition ? `Le moins cher : ${f.prix_edition}. ` : "")}Voir sur Cardmarket">${euros(f.prix)}</a>` : `<span class="prix muet">${euros(f.prix)}</span>`}
    <button class="btn-menu" aria-label="Fiche et actions : ${esc(c.nom)}" title="Fiche et actions">${ico("plus_de")}</button>
  </div>`;
}

// vue « étalée » façon Magic-Ville : les images, empilées quand il y a plusieurs exemplaires
function imageCarte(f, cls, style = "", taille = 170) {
  const src = f.petite || f.image;
  if (!src) return `<span class="${cls} sans-image" ${style}>${esc(f.nom || "?")}</span>`;
  const srcset = f.petite && f.image ? `srcset="${esc(f.petite)} 146w, ${esc(f.image)} 488w" sizes="${taille}px"` : "";
  return `<img class="${cls}" ${style} src="${esc(src)}" ${srcset} alt="" loading="lazy">`;
}

// tete : titre de la catégorie (sur sa première carte) ; fin : dernière carte de la catégorie
function carteVisuelle(c, tete = "", fin = false, taille = 170) {
  const f = c.info || {};
  const nb = Math.min(c.n, 4);
  const cher = (f.prix || 0) > BUDGET;
  const t = Math.round(taille * 1.1);
  const couches = [];
  for (let k = nb - 1; k >= 1; k--) couches.push(imageCarte(f, "couche", `style="--k:${k}"`, t));
  const marques = [
    f.gc ? `<span class="marque marque-gc" title="Game Changer">GC</span>` : "",
    ...(c.alertes || []).map((a) => `<span class="marque marque-alerte" title="${esc(TITRE_ALERTE[a] || "")}">${esc(a)}</span>`),
  ].join("");
  return `<div class="carte-v ${tete ? "debut" : ""} ${fin ? "fin" : ""} ${nb > 1 ? "empile" : ""} ${choix.has(c.index) ? "choisie" : ""}">${tete}
    <a class="pile lien-carte" href="${hrefCarte(c.nom)}" data-carte="${c.index}" data-survol="${c.index}" aria-label="${esc(c.nom)} : fiche et actions">${couches.join("")}${imageCarte(f, "recto", "", t)}${marques ? `<span class="marques">${marques}</span>` : ""}${caseChoix()}</a>
    <div class="legende-v" title="${esc(c.nom + (f.fr && f.fr !== c.nom ? " — " + f.fr : ""))}">
      ${c.n > 1 ? `<span class="qte-v">${c.n}</span>` : ""}<span class="nom-v">${esc(nomAffiche(c))}</span>
      <span class="prix-v ${cher ? "cher" : ""}">${euros(f.prix)}</span>
    </div>
  </div>`;
}

// recto-verso : un bouton sous l'image pour retourner la carte (Delver, Valakut Awakening…)
function boutonVerso(dos) {
  if (!dos || !dos.image) return "";
  return `<button type="button" class="lien-discret fc-retourner" data-act="retourner" title="${esc(dos.nom)} · ${esc(dos.type || "")}">${ico("rafraichir")}Voir le verso</button>`;
}

function retournerCarte(boite) {
  const img = $(".fc-image img", boite), b = $('[data-act="retourner"]', boite);
  if (!img || !img.dataset.verso) return;
  const verso = img.src !== img.dataset.verso;
  img.src = verso ? img.dataset.verso : img.dataset.recto;
  b.innerHTML = ico("rafraichir") + (verso ? "Voir le recto" : "Voir le verso");
}

// cartes qui s'assemblent (Bruna + Gisela = Brisela)
function assembleHtml(a) {
  if (!a || !a.resultat) return "";
  return a.est_resultat
    ? `<p class="note petit">Formée par ${a.pieces.map(esc).join(" + ")}.</p>`
    : `<p class="note petit">S'assemble avec <strong>${a.pieces.map(esc).join(" et ")}</strong> → <strong>${esc(a.resultat)}</strong></p>`;
}

document.addEventListener("click", (ev) => {
  const b = ev.target.closest('#modale [data-act="retourner"], .page-carte [data-act="retourner"]');
  if (b) { ev.stopPropagation(); retournerCarte(b.closest(".fiche-carte")); }
}, true);

// fiche d'une carte (clic gauche sur une carte, en liste ou en visuel) : grande image, texte, prix, tags et actions
// le bloc « Ma collection » des fiches (deck, recherche, collection) : combien j'en ai ; chacun de mes classeurs avec
// − / + ; les autres decks qui la jouent (ceux où je l'ai d'abord ; « à acheter » sinon), 5 puis « Les 12 decks » et
// un champ pour en trouver un ; dans un deck qui la joue sans que je l'aie, « Prendre au classeur ». apres(possedees) :
// ce deck a changé (la fiche du deck met à jour « Je l'ai », l'onglet Achats suit)
const DECKS_FICHE = 5;
async function ouEst(el, nom, deckId = null, apres = null) {
  if (PARTAGE || !el) return;
  let tous = false;
  const titre = (id) => id.replace(/^Deck /, "");
  const rendre = async () => {
    let x, cls;
    try {
      [x, cls] = await Promise.all([api("/api/ou-sont?nom=" + enc(nom)).then((r) => r[nom]), api("/api/classeurs").then((r) => r.classeurs)]);
    } catch (_) { el.hidden = true; return; }
    x = x || { classeur: 0, classeurs: {}, decks: [] };
    const cl = x.classeurs || {}, auClasseur = Object.values(cl).reduce((s, k) => s + k, 0);
    const total = auClasseur + x.decks.reduce((s, d) => s + d[2], 0), ici = deckId && x.decks.find(([id]) => id === deckId);
    const manque = ici ? ici[1] - ici[2] : 0;
    const dk = x.decks.filter(([id]) => id !== deckId).sort((a, b) => (b[2] > 0) - (a[2] > 0) || titre(a[0]).localeCompare(titre(b[0]), "fr"));
    el.innerHTML = `<div class="mc-tete"><span>Ma collection</span><strong>${total}</strong>
        <a class="btn-menu mc-histo" href="#/collection/historique?nom=${enc(nom)}" aria-label="Historique de ${esc(nom)}" data-bulle="Historique">${ico("versions")}</a></div>
      ${manque > 0 && auClasseur ? `<button type="button" class="btn btn-petit btn-accent mc-prendre" data-prendre="${Math.min(manque, auClasseur)}">${ico("livre")}Prendre au classeur</button>` : ""}
      ${(cls.length ? cls : [{ nom: "Classeur" }]).map((c) => {
        const k = cl[c.nom] || 0;
        return `<div class="mc-ligne">${ico("livre")}<span class="mc-nom">${esc(c.nom)}</span><span class="cl-qte">
          <button type="button" class="btn-menu ecrit" data-cl="${esc(c.nom)}" data-n="${k - 1}" ${k ? "" : "disabled"} aria-label="Un de moins dans ${esc(c.nom)}">${ico("moins")}</button>
          <span class="cl-n">${k}</span>
          <button type="button" class="btn-menu ecrit" data-cl="${esc(c.nom)}" data-n="${k + 1}" aria-label="Un de plus dans ${esc(c.nom)}">${ico("plus")}</button></span></div>`;
      }).join("")}
      ${ici && ici[2] ? `<div class="mc-ligne">${ico("cartes")}<span class="mc-nom">${esc(titre(ici[0]))}</span><span class="cl-n">${ici[2]}</span><span class="mc-va mc-va-sans" aria-hidden="true">›</span></div>` : ""}
      ${tous && dk.length > 10 ? `<input class="champ champ-petit mc-filtre" type="search" placeholder="Chercher un deck" aria-label="Chercher un deck">` : ""}
      ${dk.map(([id, , ai], i) => `<a class="mc-ligne" href="${esc(lienDeck(id))}" data-titre="${esc(sansAccent(titre(id)))}" ${!tous && i >= DECKS_FICHE ? "hidden" : ""}>
        ${ico("cartes")}<span class="mc-nom">${esc(titre(id))}</span>${ai ? `<span class="cl-n">${ai}</span>` : `<span class="muet petit">à acheter</span>`}<span class="mc-va" aria-hidden="true">›</span></a>`).join("")}
      ${!tous && dk.length > DECKS_FICHE ? `<button type="button" class="lien-discret mc-tous">Les ${dk.length} decks</button>` : ""}`;
    el.hidden = false;
    const f = $(".mc-filtre", el);
    if (f) f.oninput = () => { const q = sansAccent(f.value.trim()); $$("a.mc-ligne", el).forEach((a) => { a.hidden = !!q && !a.dataset.titre.includes(q); }); };
  };
  el.onclick = async (ev) => {
    const b = ev.target.closest("button");
    if (!b || b.disabled) return;
    if (b.classList.contains("mc-tous")) { tous = true; await rendre(); $(".mc-filtre", el)?.focus(); return; }
    b.disabled = true;
    try {
      let poss = null;
      if (b.dataset.cl != null) await api("/api/classeur", { method: "POST", body: { nom, n: Math.max(0, +b.dataset.n), classeur: b.dataset.cl } });
      else if (b.dataset.prendre) poss = await prendreAuClasseur(nom, +b.dataset.prendre, deckId);
      await rendre();
      collectionChangee(el);
      if (apres) apres(poss);
    } catch (e) { erreur(e); b.disabled = false; }
  };
  const suivre = (ev) => {                          // changée ailleurs (Achats, « Je l'ai ») : le bloc suit, tant qu'il est là
    if (!el.isConnected) return removeEventListener("atelier-collection", suivre);
    if (ev.detail.source !== el) rendre();
  };
  addEventListener("atelier-collection", suivre);
  await rendre();
}

function ouvrirCarte(c) {
  if (!c) return;
  const d = etat.deck;
  const f = c.info || {};
  const ordre = etat.ordre || [];
  const pos = ordre.indexOf(c.index);
  const maybe = c.tags.includes("Maybeboard");
  const cmd = c.cat === "Commander";
  const legendaire = f.peut_commander != null ? f.peut_commander
    : /Legendary Creature|Background/.test(f.type || "") || /can be your commander/i.test(f.texte || "");
  const second = !cmd && (d.commandants || []).length === 1;              // il y a déjà un commandant : celle-ci serait le second
  const cher = (f.prix || 0) > BUDGET;
  const tags = c.tags.filter((t) => t !== "Maybeboard" && t !== "Commander");
  const page = lienCarte(c.nom);
  ouvrirModale(`
    ${page ? `<a class="fc-page" href="${esc(page)}" target="_blank" rel="noopener">Page de la carte ↗</a>` : ""}
    <div class="fiche-carte">
      <div class="fc-image">${f.image ? `<img src="${esc(f.image)}" alt="${esc(c.nom)}" data-recto="${esc(f.image)}" data-verso="${esc((f.dos && f.dos.image) || "")}">` : `<div class="sans-image">${esc(c.nom)}</div>`}
        ${boutonVerso(f.dos)}${lienVersion(c.version || c.image_ed, c.versions)}${flechesFiche(pos, ordre.length)}</div>
      <div class="fc-infos">
        <div class="fc-tete">
          <div><h2>${esc(f.fr || c.nom)} ${mana(f.cout)}</h2>${f.fr && f.fr !== c.nom ? `<div class="muet">${esc(c.nom)}</div>` : ""}</div>
        </div>
        <div class="petit muet">${esc(f.fr_type || f.type || "")}${f.pt ? " · " + esc(f.pt) : ""}${cmd ? " · commandant" : maybe ? " · Maybeboard" : ""}</div>
        <div class="chiffres">
          <span class="badge ${cher ? "badge-cher" : ""}" title="Le moins cher, toutes éditions (prix Cardmarket du jour)">${euros(f.prix)}${f.prix_edition ? ` · ${esc(f.prix_edition)}` : ""}</span>
          ${PARTAGE ? "" : `<button type="button" class="badge" data-act="achat" hidden></button>`}
          ${f.gc ? `<span class="badge badge-gc">Game Changer</span>` : ""}
          ${badgesAlerte(c)}
        </div>
        <div class="ou-est petit" hidden></div>
        ${assembleHtml(f.assemble)}
        ${f.fr_texte || f.texte ? `<div class="texte fs-texte">${(f.fr_texte || f.texte).split("\n").map((l) => l.trim() === "//" ? "<hr>" : l.trim() ? `<p>${texteMana(l)}</p>` : "").join("")}</div>` : ""}
        ${f.fr_texte && f.texte ? `<details class="petit"><summary>Texte anglais</summary><div class="fs-texte" style="margin-top:.4rem">${f.texte.split("\n").map((l) => l.trim() === "//" ? "<hr>" : `<p>${texteMana(l)}</p>`).join("")}</div></details>` : ""}
        ${(c.fonctions_detail || []).length ? `<div class="fc-ligne"><span class="petit muet">Fonctions</span>
          ${c.fonctions_detail.map((x) => `<span class="puce">${esc(x)}</span>`).join("")}</div>` : ""}
        ${cmd ? "" : `
          <div class="fc-ligne"><span class="petit muet">Tags</span>
            ${tags.length ? tags.map((t, i) => `<span class="puce ${i === 0 ? "puce-1" : ""}">${i === 0 ? "★ " : ""}${esc(t)}</span>`).join("") : `<span class="muet petit">aucun</span>`}
            <button class="btn btn-petit ecrit" data-act="tags">${ico("crayon")}Modifier</button></div>
          ${c.n > 1 || plusieursExemplaires({ type: f.type, texte: f.texte }) ? `
          <div class="fc-ligne ecrit"><label class="petit muet" for="fc-n">Exemplaires</label>
            <input class="champ champ-petit" type="number" id="fc-n" min="1" max="99" value="${c.n}" style="width:4.5rem"></div>` : ""}`}
        <div class="fc-liens">
          ${PARTAGE ? `<a href="https://commanderspellbook.com/search/?q=${enc(`card:"${ic_cle(c.nom)}"`)}" target="_blank" rel="noopener">${ico("combos")}Combos avec cette carte ↗</a>`
            : `<a href="#/deck/${enc(d.id)}/combos/${enc(c.nom)}">${ico("combos")}Combos avec cette carte</a>`}
          <a href="${esc(f.prix_lien || lienCardmarket(c.nom))}" target="_blank" rel="noopener">${ico("panier")}Cardmarket ↗</a>
          <a href="${esc(f.gatherer || lienGatherer(c.nom))}" target="_blank" rel="noopener">${ico("livre")}Gatherer ↗</a>
        </div>
      </div>
    </div>
    ${piedFiche(`
      ${cmd ? "" : `<button class="btn btn-petit" data-act="maybe">${maybe ? ico("annuler") + "Remettre dans le deck" : ico("maybe") + "Maybeboard"}</button>`}
      ${cmd ? `<button class="btn btn-petit" data-act="cmd">${ico("couronne")}Plus commandant</button>`
        : !maybe && legendaire && (d.commandants || []).length < 2 && (!second || f.partenaire !== false) ? `<button class="btn btn-petit" data-act="cmd">${ico("couronne")}${second ? "Second commandant" : "Commandant"}</button>` : ""}
      <button class="btn btn-petit btn-danger" data-act="retirer">${ico("corbeille")}Retirer du deck</button>`)}`, (b) => {
    const retrouver = (nd) => nd && nd.cartes.find((x) => x.nom === c.nom);
    const achat = $('[data-act="achat"]', b);
    if (achat) possedeesDeck(d).then((poss) => boutonAchat(achat, d, c, poss)).catch(() => {});
    ouEst($(".ou-est", b), c.nom, d.id, (poss) => {
      if (!poss) return;
      if (achat) boutonAchat(achat, d, c, poss);
      if ($("#contenu .achats")) ongletAchats($("#contenu"), d, poss);
    });
    b.addEventListener("click", async (ev) => {
      const x = ev.target.closest("[data-act]");
      if (!x || x.disabled) return;
      const act = x.dataset.act;
      if (act === "achat") return basculerAchat(x, d, c);
      if (act === "prec" || act === "suiv") return ouvrirCarte(d.cartes[ordre[pos + (act === "suiv" ? 1 : -1)]]);
      if (act === "tags") return modaleTags(c, true);
      if (act === "version") return modaleVersion(c);
      if (act === "retirer") return retirerCarte(d, c);
      const nd = await modifier(act === "maybe" ? "maybeboard" : "commandant", c);
      ouvrirCarte(retrouver(nd));
    });
    const n = $("#fc-n", b);
    if (n) n.addEventListener("change", async () => {
      const v = Math.round(+n.value);
      if (v > 0 && v !== c.n) ouvrirCarte(retrouver(await modifier("quantite", c, { n: v })));
    });
  }, { focus: false, large: true });
}

document.addEventListener("keydown", (ev) => {     // ← → : carte précédente / suivante dans la fiche
  if ((ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") || !$("#modale .fiche-carte") || ev.target.closest?.("input, textarea, select")) return;
  const b = $(`#modale [data-act="${ev.key === "ArrowRight" ? "suiv" : "prec"}"]`);
  if (b && !b.disabled) { ev.preventDefault(); b.click(); }
});

// retirer des cartes du deck (une, depuis sa fiche, ou plusieurs choisies dans la liste) : les exemplaires que j'y avais
// retournent au classeur (lequel, si j'en ai plusieurs : le dernier choisi est proposé, et sert aussi quand on baisse le
// nombre d'exemplaires). annuler : où revenir si on ne retire rien.
const retirerCarte = (d, c) => retirerCartes(d, [c], () => ouvrirCarte(c));
const cibleCarte = (c) => ({ index: c.index, nom_actuel: c.nom });
async function retirerCartes(d, cartes, annuler) {
  let rendus = 0, cls = [];
  try {
    const [poss, r] = await Promise.all([possedeesDeck(d), api("/api/classeurs")]);
    const memes = (c) => cartes.filter((x) => x.nom === c.nom && (x.cat === "Maybeboard") === (c.cat === "Maybeboard"));
    for (const c of cartes) {
      if (estBase(c) || memes(c)[0] !== c) continue;          // une carte sur deux lignes : comptée une fois
      const n = besoinCarte(d, c);
      rendus += Math.max(0, jAi(c, poss, n) - (n - memes(c).reduce((s, x) => s + x.n, 0)));
    }
    cls = r.classeurs.map((x) => x.nom);
  } catch (_) {}
  const un = cartes.length === 1 ? cartes[0] : null;
  const nom = un ? nomAffiche(un) : `${cartes.length} cartes`, choisi = cls.includes(PREF.get("ranger-classeur", "")) ? PREF.get("ranger-classeur", "") : cls[0] || "";
  const retournent = rendus > 1 ? `Tes ${rendus} exemplaires retournent` : un ? "Elle retourne" : "Ton exemplaire retourne";
  const retirer = async (ranger) => {
    fermerModale();
    const extra = ranger ? { ranger } : {}, message = ranger ? `↩ ${nom} → ${ranger}` : "Enregistré.";
    const res = un ? await modifier("retirer", un, extra, message)
      : await modifier("plusieurs", null, { faire: "retirer", cartes: cartes.map(cibleCarte), ...extra }, message);
    if (res && rendus) collectionChangee();
    return res;
  };
  if (!rendus || cls.length < 2) {
    if (!confirm(`Retirer ${un ? un.nom : nom} du deck ?${rendus ? ` ${retournent} au classeur.` : ""}`)) return;
    return retirer(rendus ? choisi : "");
  }
  ouvrirModale(`<h2>Retirer ${esc(nom)} du deck ?</h2>
    <div class="form-ligne"><label for="rc-cl">${retournent} dans</label>
      <select class="champ" id="rc-cl">${cls.map((x) => `<option ${x === choisi ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></div>
    <div class="boutons"><button class="btn" data-act="non">Annuler</button><button class="btn btn-danger" data-act="oui">${ico("corbeille")}Retirer</button></div>`, (b) => {
    $('[data-act="non"]', b).onclick = annuler;
    $('[data-act="oui"]', b).onclick = () => { PREF.set("ranger-classeur", $("#rc-cl", b).value); retirer($("#rc-cl", b).value); };
  }, { fermer: annuler });
}

// une carte ajoutée à un deck, et il en reste dans mes classeurs : « Prendre » d'un toucher, dans le toast
async function proposerPrendre(d, nom, message) {
  try {
    const x = (await api("/api/ou-sont?nom=" + enc(nom)))[nom];
    const ici = x && x.decks.find(([id]) => id === d.id);
    if (!x || !x.classeur || !ici || ici[2] >= ici[1]) return toast(message);
    toast(`${message} · ${x.classeur} au classeur`, 6000, ["Prendre", async () => {
      try {
        const poss = await prendreAuClasseur(nom, ici[1] - ici[2], d.id);
        toast(`✓ ${nom} : pris au classeur`);
        collectionChangee();
        if (poss && etat.deck && etat.deck.id === d.id && $("#contenu .achats")) ongletAchats($("#contenu"), etat.deck, poss);
      } catch (e) { erreur(e); }
    }]);
  } catch (_) { toast(message); }
}

async function modifier(op, c, extra = {}, message = "Enregistré.") {
  try {
    const d = await api(`/api/decks/${enc(etat.deck.id)}/modifier`, { method: "POST", body: { op, index: c ? c.index : undefined, nom_actuel: c ? c.nom : undefined,
      ranger: PREF.get("ranger-classeur", "") || undefined, ...extra } });
    const y = scrollY;
    await vueDeck(d.id, routeHash().split("/")[3] === "achats" ? "achats" : "liste", null, d);
    scrollTo(0, y);
    api("/api/decks").then((x) => { etat.decks = x; }).catch(() => {});
    if (message) toast(message);
    return d;
  } catch (e) { erreur(e); return null; }
}

function optionsCategories() {
  return `<datalist id="liste-cat">${((etat.deck && etat.deck.categories) || []).map((t) => `<option value="${esc(t)}">`).join("")}</datalist>`;
}

function modaleTags(c, retourFiche = false) {
  const tags = c.tags.filter((t) => t !== "Maybeboard" && t !== "Commander");
  const tous = (etat.deck && etat.deck.categories) || [];
  ouvrirModale(`
    <h2>Tags de ${esc(nomAffiche(c))}</h2>
    <div id="tags-carte" class="puces"></div>
    <div class="form-ligne">
      <input class="champ" id="tag-nouveau" list="liste-cat" placeholder="Nouveau tag" style="flex:1;min-width:200px">
      ${optionsCategories()}
      <button class="btn" id="tag-ajout">Ajouter</button>
    </div>
    <div class="petit muet" style="margin-top:.9rem">Déjà utilisés</div>
    <div id="tags-dispo" class="puces"></div>
    <div class="boutons"><button class="btn btn-accent" id="ok">Enregistrer</button></div>`, (b) => {
    const rendre = () => {
      $("#tags-carte", b).innerHTML = tags.length ? tags.map((t, i) => `<span class="puce ${i === 0 ? "puce-1" : ""}">
          <button type="button" class="puce-nom" data-premier="${i}" title="${i === 0 ? "Range la carte" : "Mettre en premier"}">${i === 0 ? "★ " : ""}${esc(t)}</button>
          <button type="button" data-ote="${i}" aria-label="Retirer ${esc(t)}">✕</button></span>`).join("")
        : `<span class="muet petit">Aucun tag.</span>`;
      const dispo = tous.filter((t) => !tags.includes(t));
      $("#tags-dispo", b).innerHTML = dispo.map((t) => `<button type="button" class="puce puce-dispo" data-ajout="${esc(t)}">+ ${esc(t)}</button>`).join("");
    };
    const ajoute = (t) => {
      t = t.trim();
      if (t && !["commander", "maybeboard"].includes(t.toLowerCase()) && !tags.includes(t)) tags.push(t);
      rendre();
    };
    rendre();
    b.addEventListener("click", (ev) => {
      const x = ev.target.closest("[data-premier], [data-ote], [data-ajout]");
      if (!x) return;
      if (x.dataset.premier) tags.unshift(...tags.splice(+x.dataset.premier, 1));
      else if (x.dataset.ote) tags.splice(+x.dataset.ote, 1);
      else return ajoute(x.dataset.ajout);
      rendre();
    });
    const champ = $("#tag-nouveau", b);
    champ.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); champ.value.split(",").forEach(ajoute); champ.value = ""; }
    });
    $("#tag-ajout", b).onclick = () => { champ.value.split(",").forEach(ajoute); champ.value = ""; champ.focus(); };
    $("#ok", b).onclick = async () => {
      champ.value.split(",").forEach(ajoute);
      fermerModale();
      const nd = await modifier("categorie", c, { tags });
      if (retourFiche && nd) ouvrirCarte(nd.cartes.find((x) => x.nom === c.nom));
    };
  }, { fermer: retourFiche ? () => ouvrirCarte(c) : null });
}

// les tags de plusieurs cartes choisies : un tag ajouté va à la fin (chacune reste rangée où elle était), un tag ôté
// l'est de toutes ; « 2/3 » : un tag que seules certaines ont
function modaleTagsPlusieurs(cartes) {
  const n = cartes.length, tous = (etat.deck && etat.deck.categories) || [];
  const ont = new Map(), ajout = new Set(), retrait = new Set();
  for (const c of cartes) for (const t of c.tags) if (t !== "Maybeboard" && t !== "Commander") ont.set(t, (ont.get(t) || 0) + 1);
  const combien = (t) => (ajout.has(t) ? n : retrait.has(t) ? 0 : ont.get(t) || 0);
  ouvrirModale(`
    <h2>Tags de ${n} cartes</h2>
    <div id="tags-carte" class="puces"></div>
    <div class="form-ligne">
      <input class="champ" id="tag-nouveau" list="liste-cat" placeholder="Nouveau tag" style="flex:1;min-width:200px">
      ${optionsCategories()}
      <button class="btn" id="tag-ajout">Ajouter</button>
    </div>
    <div class="petit muet" style="margin-top:.9rem">Déjà utilisés</div>
    <div id="tags-dispo" class="puces"></div>
    <div class="boutons"><button class="btn btn-accent" id="ok">Enregistrer</button></div>`, (b) => {
    const rendre = () => {
      const l = [...new Set([...ont.keys(), ...ajout])].filter((t) => combien(t));
      $("#tags-carte", b).innerHTML = l.length ? l.map((t) => `<span class="puce"><span class="puce-nom">${esc(t)}${combien(t) < n ? ` <span class="muet">${combien(t)}/${n}</span>` : ""}</span>
          <button type="button" data-ote="${esc(t)}" aria-label="Retirer ${esc(t)}">✕</button></span>`).join("")
        : `<span class="muet petit">Aucun tag.</span>`;
      $("#tags-dispo", b).innerHTML = tous.filter((t) => combien(t) < n).map((t) => `<button type="button" class="puce puce-dispo" data-ajout="${esc(t)}">+ ${esc(t)}</button>`).join("");
    };
    const ajoute = (t) => {
      t = t.trim();
      if (t && !["commander", "maybeboard"].includes(t.toLowerCase())) { retrait.delete(t); ajout.add(t); }
      rendre();
    };
    rendre();
    b.addEventListener("click", (ev) => {
      const x = ev.target.closest("[data-ote], [data-ajout]");
      if (!x) return;
      if (x.dataset.ajout) return ajoute(x.dataset.ajout);
      ajout.delete(x.dataset.ote);
      if (ont.has(x.dataset.ote)) retrait.add(x.dataset.ote);
      rendre();
    });
    const champ = $("#tag-nouveau", b);
    champ.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); champ.value.split(",").forEach(ajoute); champ.value = ""; }
    });
    $("#tag-ajout", b).onclick = () => { champ.value.split(",").forEach(ajoute); champ.value = ""; champ.focus(); };
    $("#ok", b).onclick = () => {
      champ.value.split(",").forEach(ajoute);
      fermerModale();
      if (ajout.size || retrait.size) modifier("plusieurs", null, { faire: "tags", cartes: cartes.map(cibleCarte), ajout: [...ajout], retrait: [...retrait] });
    };
  });
}

// ------------------------------------------------------------------ plusieurs cartes à la fois
// À la souris, une case au survol de chaque carte ; au doigt, un appui long. Une fois une carte choisie, toucher une
// carte la choisit ou l'enlève (Maj+clic : toutes celles entre les deux) ; la barre du bas agit sur toutes.
const CHOIX_CARTES = !PARTAGE && !window.ATELIER_VOIR;
const choix = new Set();                         // les c.index des cartes choisies, dans l'onglet Liste du deck ouvert
const caseChoix = () => (CHOIX_CARTES ? `<span class="coche-carte" aria-hidden="true">${ico("coche")}</span>` : "");
const barreChoix = () => (CHOIX_CARTES ? `<div class="barre-choix" id="barre-choix" role="toolbar" aria-label="Cartes choisies" hidden>
    <button type="button" class="btn btn-discret btn-icone" data-choix="annuler" aria-label="Annuler" title="Annuler">${ico("fermer")}</button>
    <span class="nb-choix"></span>
    <button type="button" class="btn" data-choix="tout">Tout</button>
    <button type="button" class="btn" data-choix="tags" aria-label="Tags">${ico("tag")}<span class="mot">Tags</span></button>
    <button type="button" class="btn" data-choix="maybe" hidden></button>
    <button type="button" class="btn btn-danger" data-choix="retirer" aria-label="Retirer">${ico("corbeille")}<span class="mot">Retirer</span></button>
  </div>` : "");
// ni le commandant ni le Maybeboard : ce que « Tout » choisit, et ce que le bouton Maybeboard y envoie (s'il n'y a que
// des cartes du Maybeboard, il les remet dans le deck)
const carteDuDeck = (c) => c.cat !== "Commander" && c.cat !== "Maybeboard";

function brancherChoix(el, zone, d) {
  const barre = $("#barre-choix", el);
  if (!barre) return;
  zone.classList.add("choisissable");
  let dernier = null, sauter = false, appui = null;
  // les cases qui apparaissent (au doigt) décalent les lignes : la carte touchée (sinon la première à l'écran) ne bouge pas
  const montrer = (ancre = null) => {
    if (zone.classList.contains("en-choix") === choix.size > 0) ancre = null;
    else ancre ||= $$("[data-carte]", zone).find((x) => x.getBoundingClientRect().bottom > 0);
    const y = ancre && ancre.getBoundingClientRect().top;
    zone.classList.toggle("en-choix", choix.size > 0);
    if (ancre) scrollBy(0, ancre.getBoundingClientRect().top - y);
    barre.hidden = !choix.size;
    $(".nb-choix", barre).innerHTML = `${choix.size}<span class="mot"> carte${choix.size > 1 ? "s" : ""}</span>`;
    $$("[data-carte]", zone).forEach((x) => x.closest(".carte-v, .ligne-carte").classList.toggle("choisie", choix.has(+x.dataset.carte)));
    const cartes = [...choix].map((i) => d.cartes[i]).filter(Boolean), bm = $('[data-choix="maybe"]', barre);
    const vers = cartes.some(carteDuDeck) ? "maybeboard" : cartes.some((c) => c.cat === "Maybeboard") ? "deck" : "";
    bm.hidden = !vers;
    if (vers && bm.dataset.vers !== vers) {
      const l = vers === "deck" ? "Remettre dans le deck" : "Maybeboard";
      bm.innerHTML = `${ico(vers === "deck" ? "annuler" : "maybe")}<span class="mot">${l}</span>`;
      bm.setAttribute("aria-label", l);
      bm.dataset.vers = vers;
    }
  };
  const basculer = (m, plage = false) => {
    const i = +m.dataset.carte;
    const vues = plage && dernier != null ? $$("[data-carte]", zone).map((x) => +x.dataset.carte) : [];
    const a = vues.indexOf(dernier), b = vues.indexOf(i);
    if (a >= 0 && b >= 0) vues.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((k) => choix.add(k));
    else if (choix.has(i)) choix.delete(i);
    else choix.add(i);
    dernier = i;
    montrer(m);
  };
  // au doigt : un appui long choisit la carte (le navigateur n'ouvre ni son menu ni la sélection du texte)
  const finAppui = () => { if (appui) clearTimeout(appui.t); appui = null; };
  const appuiLong = (m) => {
    finAppui();
    sauter = true;                               // le relâcher n'ouvre pas la fiche
    const i = +m.dataset.carte;
    if (choix.has(i)) dernier = i;
    else basculer(m);
    if (navigator.vibrate) navigator.vibrate(10);
  };
  zone.addEventListener("pointerdown", (ev) => {
    sauter = false;
    finAppui();
    const m = ev.pointerType === "touch" && ev.target.closest("[data-carte]");
    if (m) appui = { x: ev.clientX, y: ev.clientY, t: setTimeout(() => appuiLong(m), 450) };
  });
  zone.addEventListener("pointermove", (ev) => { if (appui && Math.hypot(ev.clientX - appui.x, ev.clientY - appui.y) > 8) finAppui(); });
  for (const t of ["pointerup", "pointercancel"]) zone.addEventListener(t, finAppui);
  zone.addEventListener("contextmenu", (ev) => {
    const m = ev.target.closest("[data-carte]");
    if (!m) return;
    if (appui) { ev.preventDefault(); appuiLong(m); }
    else if (sauter) ev.preventDefault();
  });
  // avant le clic qui ouvre la fiche : la case, ou n'importe quelle carte une fois qu'on choisit
  zone.addEventListener("click", (ev) => {
    const m = ev.target.closest("[data-carte]");
    if (!m) return;
    if (sauter || choix.size || ev.target.closest(".coche-carte")) {
      ev.preventDefault();
      ev.stopPropagation();
      if (sauter) sauter = false;
      else basculer(m, ev.shiftKey);
    }
  }, true);
  barre.addEventListener("click", (ev) => {
    const x = ev.target.closest("[data-choix]");
    if (!x) return;
    const cartes = [...choix].map((i) => d.cartes[i]).filter(Boolean);
    if (x.dataset.choix === "annuler") { choix.clear(); montrer(); }
    else if (x.dataset.choix === "tout") {
      $$("[data-carte]", zone).forEach((y) => { const c = d.cartes[+y.dataset.carte]; if (c && carteDuDeck(c)) choix.add(c.index); });
      montrer();
    } else if (x.dataset.choix === "tags") modaleTagsPlusieurs(cartes);
    else if (x.dataset.choix === "maybe") {
      const vers = x.dataset.vers, bougees = cartes.filter((c) => vers === "deck" ? c.cat === "Maybeboard" : carteDuDeck(c));
      if (bougees.length) modifier("plusieurs", null, { faire: vers, cartes: bougees.map(cibleCarte) });
    } else if (x.dataset.choix === "retirer") retirerCartes(d, cartes, () => fermerModale());
  });
}
document.addEventListener("keydown", (ev) => {     // Échap : on ne choisit plus (une fenêtre ouverte se ferme d'abord)
  const b = $('#barre-choix:not([hidden]) [data-choix="annuler"]');
  if (ev.key === "Escape" && b && $("#modale").hidden && ($("#menu") || {}).hidden !== false) b.click();
}, true);

// ------------------------------------------------------------------ choisir la version (le visuel) d'une carte
// Impressions anglaises et françaises ; le choix s'écrit « (ima) 205 » dans la liste, comme dans les exports Archidekt.
const memeVersion = (a, b) => !!a && !!b && a.set === b.set && a.num === b.num && (a.lang || "en") === (b.lang || "en");
const editionVersion = (p) => p ? { set: p.set, num: p.num, lang: p.lang, nom_edition: p.edition } : null;

// sous l'image : l'édition de l'image affichée, et le lien vers les autres impressions (comme la fiche de la recherche)
function lienVersion(v, n = 0) {
  return `<div class="fc-version">
    ${v ? `<span class="petit muet">${esc(v.edition)}${v.annee ? " · " + esc(v.annee) : ""}${v.lang === "fr" ? " · en français" : ""}</span>` : ""}
    <button type="button" class="lien-discret ecrit" data-act="version">${n > 1 ? `${n} versions` : "Changer la version"}</button>
  </div>`;
}

function prixVersion(p) {
  if (p.prix != null) return euros(p.prix);
  if (p.prix_foil != null) return euros(p.prix_foil) + " (foil)";
  return "";
}

async function choixVersion(zone, { nom, titre = nom, actuelle = null, surChoix, retour = null }) {
  zone.innerHTML = `<p class="muet">Impressions de ${esc(titre)}…</p>`;
  let liste;
  try { liste = await api("/api/impressions?nom=" + enc(nom)); }
  catch (e) { zone.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; }
  let langue = PREF.get("langue-versions", "toutes");
  if (!liste.some((p) => langue === "toutes" || p.lang === langue)) langue = "toutes";
  const nb = (l) => liste.filter((p) => p.lang === l).length;
  const estActuelle = (p) => (actuelle ? memeVersion(p, actuelle) : p.defaut);
  const tuile = (p, i) => {
    const prix = prixVersion(p);
    return `<button type="button" class="version ${estActuelle(p) ? "actuelle" : ""}" data-v="${i}" aria-pressed="${estActuelle(p)}"
        data-image="${esc(p.image)}" data-legende="${esc(`${p.edition} · ${p.annee}${p.lang === "fr" ? " · en français" : ""}${prix ? " · " + prix : ""}`)}">
      ${p.petite ? `<img src="${esc(p.petite)}" alt="" loading="lazy">` : `<span class="sans-image">${esc(p.edition)}</span>`}
      <span class="v-ed">${esc(p.edition)}</span>
      <span class="v-info">${esc(p.annee)} · ${esc(p.set.toUpperCase())} ${esc(p.num)}${p.lang === "fr" ? ` · <b class="v-fr">FR</b>` : ""}</span>
      ${prix ? `<span class="v-info">${prix}</span>` : ""}
      ${estActuelle(p) ? `<span class="v-marque">actuelle</span>` : p.defaut ? `<span class="v-marque v-defaut">par défaut</span>` : ""}
    </button>`;
  };
  zone.innerHTML = `<div class="choix-versions">
    <div class="versions-tete">
      <div class="versions-titre">Changer la version de ${esc(titre)}</div>
      ${retour ? `<button type="button" class="btn btn-petit" data-retour>${ico("precedent")}Retour à la fiche</button>` : ""}
    </div>
    <div class="barre-outils">
      <div class="segments" role="group">${[["toutes", `Toutes (${liste.length})`], ["en", `Anglais (${nb("en")})`], ["fr", `Français (${nb("fr")})`]]
        .map(([k, l]) => `<button type="button" data-langue="${k}" class="${k === langue ? "actif" : ""}" aria-pressed="${k === langue}">${l}</button>`).join("")}</div>
      ${actuelle ? `<button type="button" class="btn btn-petit" data-defaut>Revenir à l'image par défaut</button>` : ""}
    </div>
    <div class="grille-versions"></div>
  </div>`;
  const boite = $(".choix-versions", zone), grille = $(".grille-versions", zone);
  const rendre = () => {
    const vis = liste.map((p, i) => [p, i]).filter(([p]) => langue === "toutes" || p.lang === langue);
    grille.innerHTML = vis.length ? vis.map(([p, i]) => tuile(p, i)).join("")
      : `<p class="muet">${liste.length ? "Aucune impression dans cette langue." : "Scryfall ne donne aucune impression avec image pour cette carte."}</p>`;
  };
  rendre();
  boite.addEventListener("click", (ev) => {
    const x = ev.target.closest("[data-v], [data-langue], [data-defaut], [data-retour]");
    if (!x) return;
    if (x.dataset.langue) {
      langue = x.dataset.langue;
      PREF.set("langue-versions", langue);
      $$("[data-langue]", boite).forEach((b) => { b.classList.toggle("actif", b === x); b.setAttribute("aria-pressed", b === x); });
      return rendre();
    }
    cacherApercu();
    if (x.dataset.retour !== undefined) return retour();
    if (x.dataset.defaut !== undefined) return surChoix(null);
    surChoix(liste[+x.dataset.v]);
  });
}

function modaleVersion(c) {
  ouvrirModale(`<div id="choix-v"></div>`, (b) => {
    choixVersion($("#choix-v", b), {
      nom: c.nom, titre: nomAffiche(c), actuelle: c.version, retour: () => ouvrirCarte(c),
      surChoix: async (p) => {
        if (p ? memeVersion(p, c.version) : !c.version) return ouvrirCarte(c);       // rien ne change
        fermerModale();
        const nd = await modifier("edition", c, { edition: editionVersion(p) }, p ? `Visuel : ${p.edition}${p.lang === "fr" ? " (français)" : ""}.` : "Image par défaut.");
        if (nd) ouvrirCarte(nd.cartes[c.index]);
      },
    });
  }, { focus: false, large: true });
}

// ------------------------------------------------------------------ recherche d'une carte (ajout, remplacement, commandant)
// Liste de résultats avec coût, prix (le plus bas du jour, chargé juste après) et image + prix au survol.
// surAjout : un bouton + sur chaque suggestion ajoute la carte sans ouvrir sa fiche (renvoie vrai si c'est fait)
// (surAjout(x, { maybe }) : un second bouton l'ajoute au Maybeboard ; Entrée ajoute la carte en tête de liste au deck)
function rechercheCarte(zone, { surChoix, surAjout = null, deck = () => etat.deck, placeholder = "Nom de la carte…" }) {
  zone.innerHTML = `<input class="champ" type="search" placeholder="${esc(placeholder)}" autocomplete="off" aria-label="Chercher une carte">
    <div class="resultats" role="listbox"></div>`;
  const champ = $("input", zone), res = $(".resultats", zone);
  let minuteur, numero = 0, liste = [], actif = -1, fait = "", ajoutEnCours = false;
  const ajoutable = (x) => { const d = deck(); return !(d && d.cartes.some((c) => c.nom === x.nom)) || /\bBasic\b/.test(x.type || ""); };

  const legende = (x) => `${x.fr && x.fr !== x.nom ? x.fr + " — " : ""}${x.prix === undefined || (x.prix == null && !x.prixFait) ? "prix en cours…" : x.prix == null ? "prix inconnu" : euros(x.prix)}${x.gc ? " · Game Changer" : ""}`;
  const nomHtml = (x) => `<span class="en">${esc(x.nom)}</span>${x.fr && x.fr !== x.nom ? ` <span class="muet">· ${esc(x.fr)}</span>` : ""}
    <span class="res-type">${esc(x.type || "")}</span>`;
  const prixHtml = (x) => x.prix != null ? euros(x.prix) : `<span class="muet">${x.prixFait ? "—" : "…"}</span>`;
  const ligne = (x, i) => {
    const d = deck();
    const deja = d && d.cartes.some((c) => c.nom === x.nom);
    const hors = d && d.identite && (x.couleurs || []).some((k) => !d.identite.includes(k));
    const cher = (x.prix || 0) > BUDGET;
    const plus = !surAjout ? "" : !ajoutable(x) ? `<span class="res-plus"></span><span class="res-plus"></span>`
      : `<button type="button" class="res-plus" data-plus="${i}" data-dest="maybe" title="Ajouter au Maybeboard" aria-label="Ajouter ${esc(x.nom)} au Maybeboard">${ico("maybe")}</button>
        <button type="button" class="res-plus" data-plus="${i}" title="Ajouter au deck" aria-label="Ajouter ${esc(x.nom)} au deck">${ico("plus")}</button>`;
    const legalite = x.legal === "banned" ? `<span class="badge badge-alerte">interdite</span>` : x.legal === "not_legal" ? `<span class="badge badge-alerte">non légale</span>` : "";
    return `<div class="res-ligne"><button type="button" class="res-carte ${i === actif ? "choisi" : ""}" data-i="${i}" role="option"
        data-image="${esc(x.image)}" data-legende="${esc(legende(x))}" ${cher ? 'data-cher="1"' : ""}>
      <span class="res-nom">${nomHtml(x)}</span>
      <span class="res-badges">${x.gc ? `<span class="badge badge-gc">Game Changer</span>` : ""}${legalite}${hors ? `<span class="badge badge-alerte">hors couleurs</span>` : ""}${deja ? `<span class="badge">déjà dans le deck</span>` : ""}</span>
      ${mana(x.cout)}
      <span class="prix ${cher ? "cher" : ""}">${prixHtml(x)}</span>
    </button>${plus}</div>`;
  };
  const majPrix = (p) => {
    $$(".res-carte", res).forEach((el) => {
      const x = liste[+el.dataset.i];
      const q = p[x.nom];
      if (!q) return;
      x.prix = q.prix;
      x.prixFait = true;
      x.fr = x.fr || q.fr;
      const cher = (x.prix || 0) > BUDGET;
      el.dataset.legende = legende(x);
      if (cher) el.dataset.cher = "1";
      $(".res-nom", el).innerHTML = nomHtml(x);
      const s = $(".prix", el);
      s.className = "prix " + (cher ? "cher" : "");
      s.innerHTML = prixHtml(x);
    });
    if (survol && res.contains(survol)) majLegende();
  };
  // les anciens résultats restent affichés pendant que les nouveaux arrivent ; les prix manquants suivent sans bloquer
  const chercher = async (q) => {
    const k = ++numero;
    if (q.trim().length < 2) { liste = []; fait = q; res.innerHTML = ""; return; }
    if (!liste.length) res.innerHTML = `<span class="muet petit">Recherche…</span>`;
    try {
      const r = await api("/api/chercher?q=" + enc(q));
      if (k !== numero) return;
      liste = r;
      fait = q;
      actif = r.length ? 0 : -1;
      res.innerHTML = r.length ? r.map(ligne).join("") : `<span class="muet petit">Aucune carte trouvée.</span>`;
      for (const x of r) if (x.prix != null) x.prixFait = true;
      const manque = r.filter((x) => x.prix == null || x.fr == null).map((x) => x.nom);
      if (manque.length) api("/api/prix", { method: "POST", body: { noms: manque } }).then((p) => { if (k === numero) majPrix(p); }).catch(() => {});
    } catch (e) { if (k === numero) res.innerHTML = `<span class="erreur">${esc(e.message)}</span>`; }
  };
  const marque = () => $$(".res-carte", res).forEach((el, j) => el.classList.toggle("choisi", j === actif));
  const choisir = (i) => { if (!liste[i]) return; actif = i; marque(); surChoix(liste[i]); };
  const ajouter = async (i, maybe = false, bouton = null) => {
    if (ajoutEnCours || !liste[i]) return;
    ajoutEnCours = true;
    if (bouton) bouton.disabled = true;
    try {
      if (await surAjout(liste[i], { maybe })) vider();             // carte ajoutée : le champ est prêt pour la suivante
      else { if (bouton) bouton.disabled = false; champ.focus(); }
    } finally { ajoutEnCours = false; }
  };

  champ.addEventListener("input", () => { clearTimeout(minuteur); minuteur = setTimeout(() => chercher(champ.value), 120); });
  champ.addEventListener("keydown", async (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (champ.value !== fait) { clearTimeout(minuteur); await chercher(champ.value); }      // Entrée tapée avant les résultats
      if (!liste.length) return;
      const i = Math.max(0, actif);
      if (surAjout && ajoutable(liste[i])) ajouter(i); else choisir(i);
    } else if ((ev.key === "ArrowDown" || ev.key === "ArrowUp") && liste.length) {
      ev.preventDefault();
      actif = (actif + (ev.key === "ArrowDown" ? 1 : -1) + liste.length) % liste.length;
      marque();
      $$(".res-carte", res)[actif]?.scrollIntoView({ block: "nearest" });
    }
  });
  const vider = () => { numero++; clearTimeout(minuteur); champ.value = ""; fait = ""; liste = []; actif = -1; res.innerHTML = ""; champ.focus(); };
  res.addEventListener("click", async (ev) => {
    const p = ev.target.closest("button.res-plus");
    if (p) return ajouter(+p.dataset.plus, p.dataset.dest === "maybe", p);
    const b = ev.target.closest(".res-carte");
    if (b) choisir(+b.dataset.i);
  });
  return { champ, vider };
}

// surVersion : la fiche propose « Changer la version (visuel) » et rend la fiche de l'impression choisie
async function chargerFiche(zone, nom, { version = null, surVersion = null } = {}) {
  zone.innerHTML = `<p class="muet">Fiche de ${esc(nom)}…</p>`;
  const q = version ? `&set=${enc(version.set)}&num=${enc(version.num)}&lang=${enc(version.lang || "en")}` : "";
  const f = await api("/api/carte?nom=" + enc(nom) + q);
  const d = etat.deck;
  const deja = d && d.cartes.some((c) => c.nom === f.nom);
  const hors = d && d.identite && (f.couleurs || []).some((x) => !d.identite.includes(x));
  // mêmes éléments, dans le même ordre, que les fiches du deck et de la recherche (ouvrirCarte, ficheRecherche)
  const texte = (t) => (t || "").split("\n").map((l) => l.trim() === "//" ? "<hr>" : l.trim() ? `<p>${texteMana(l)}</p>` : "").join("");
  zone.innerHTML = `
    <div class="fiche">
      <div class="fiche-image"><img src="${esc(f.image)}" alt="${esc(f.nom)}">${surVersion ? lienVersion(f.version || f.image_ed, f.versions) : ""}</div>
      <div class="fc-infos">
        <div><h3 style="margin:0">${esc(f.fr || f.nom)} ${mana(f.cout)}</h3>${f.fr && f.fr !== f.nom ? `<div class="muet">${esc(f.nom)}</div>` : ""}</div>
        <div class="petit muet">${esc(f.fr_type || f.type || "")}${f.pt ? " · " + esc(f.pt) : ""}</div>
        <div class="chiffres">
          <span class="badge ${f.trop_cher ? "badge-cher" : ""}" title="Le moins cher, toutes éditions (prix Cardmarket du jour)">${euros(f.prix)}${f.prix_edition ? ` · ${esc(f.prix_edition)}` : ""}</span>
          ${f.gc ? `<span class="badge badge-gc">Game Changer</span>` : ""}
          ${f.legal === "banned" ? `<span class="badge badge-alerte">interdite</span>` : ""}
          ${hors ? `<span class="badge badge-alerte">hors couleurs</span>` : ""}
          ${deja ? `<span class="badge badge-alerte">déjà dans ce deck</span>` : ""}
        </div>
        <div class="ou-est petit" hidden></div>
        ${f.fr_texte || f.texte ? `<div class="texte fs-texte">${texte(f.fr_texte || f.texte)}</div>` : ""}
        ${f.fr_texte && f.texte ? `<details class="petit"><summary>Texte anglais</summary><div class="fs-texte" style="margin-top:.4rem">${texte(f.texte)}</div></details>` : ""}
        <div class="fc-liens">
          <a href="${esc(f.prix_lien || lienCardmarket(f.nom))}" target="_blank" rel="noopener">${ico("panier")}Cardmarket ↗</a>
          <a href="${esc(f.gatherer || lienGatherer(f.nom))}" target="_blank" rel="noopener">${ico("livre")}Gatherer ↗</a>
        </div>
      </div>
    </div>`;
  ouEst($(".ou-est", zone), f.nom, d && d.id);
  const lien = $('[data-act="version"]', zone);
  if (lien) lien.onclick = () => choixVersion(zone, {
    nom: f.nom, titre: f.fr || f.nom, actuelle: f.version,
    retour: () => chargerFiche(zone, nom, { version, surVersion }).catch(erreur),
    surChoix: async (p) => {
      try { surVersion(await chargerFiche(zone, nom, { version: p, surVersion })); }
      catch (e) { zone.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; }
    },
  });
  return f;
}

function modaleAjout() {
  const d = etat.deck;
  ouvrirModale(`
    <h2>Ajouter des cartes à ${esc(d.titre)}</h2>
    <div id="rech"></div>
    <div id="fiche"></div>
    <div id="ajout-form">
      <div class="form-ligne">
        <label for="cat-ajout" class="petit">Tags</label>
        <input class="champ" style="flex:1;min-width:180px" id="cat-ajout" list="liste-cat" placeholder="Ramp, Draw…" value="${esc(etat.dernierTags || "")}">
        ${optionsCategories()}
        <label class="petit">Quantité <input class="champ" type="number" id="qte-ajout" min="1" max="99" value="1" style="width:4.5rem"></label>
      </div>
    </div>
    <div id="journal" class="journal petit"></div>
    <div class="boutons">
      <button class="btn" id="ok-maybe" disabled>${ico("maybe")}Maybeboard</button>
      <button class="btn btn-accent" id="ok" disabled>${ico("plus")}<span>Ajouter au deck</span></button></div>`, (b) => {
    let choix = null;
    // la fiche affichée : les deux boutons du bas l'ajoutent (au deck ou au Maybeboard) ; sans fiche, ils attendent
    const boutonsFiche = (actifs) => {
      $("#ok", b).disabled = $("#ok-maybe", b).disabled = !actifs;
      $("#ok span", b).textContent = actifs && choix ? `Ajouter ${choix.nom}` : "Ajouter au deck";
    };
    const ajouter = async (nom, edition, maybe = false) => {
      const tags = $("#cat-ajout", b).value.split(",").map((t) => t.trim()).filter(Boolean);
      etat.dernierTags = $("#cat-ajout", b).value;
      if (maybe) tags.unshift("Maybeboard");
      const n = Math.max(1, +$("#qte-ajout", b).value || 1);
      const res = await modifier("ajouter", null, { nom, tags, n, edition }, "");
      if (res && !maybe) proposerPrendre(d, nom, `✓ ${nom}`);
      if (res) $("#journal", b).insertAdjacentHTML("afterbegin",
        `<div>✓ ${n > 1 ? n + "× " : ""}${esc(nom)}${maybe ? " (Maybeboard)" : ""} · ${res.total} cartes</div>`);
      return res;
    };
    const rech = rechercheCarte($("#rech", b), {
      surAjout: async (x, { maybe = false } = {}) => {
        const res = await ajouter(x.nom, null, maybe);
        if (res) {
          $("#qte-ajout", b).value = 1;
          if (choix && choix.nom === x.nom) {                 // la fiche affichée était celle de cette carte
            choix = null;
            $("#fiche", b).innerHTML = "";
            boutonsFiche(false);
          }
        }
        return res;
      },
      surChoix: async (x) => {
        choix = null;
        boutonsFiche(false);
        try {
          choix = await chargerFiche($("#fiche", b), x.nom, { surVersion: (g) => { choix = g; } });
          boutonsFiche(true);
          $("#ok", b).focus();
        } catch (e) { $("#fiche", b).innerHTML = `<p class="erreur">${esc(e.message)}</p>`; }
      },
    });
    const valider = async (maybe) => {
      if (!choix) return;
      boutonsFiche(false);
      if (!await ajouter(choix.nom, editionVersion(choix.version), maybe)) { boutonsFiche(true); return; }
      choix = null;
      $("#fiche", b).innerHTML = "";
      $("#qte-ajout", b).value = 1;
      boutonsFiche(false);
      rech.vider();
    };
    $("#ok", b).onclick = () => valider(false);
    $("#ok-maybe", b).onclick = () => valider(true);
  });
}

// ------------------------------------------------------------------ statistiques (sous la liste et onglet Statistiques)
const COULEURS = [["W", "Blanc"], ["U", "Bleu"], ["B", "Noir"], ["R", "Rouge"], ["G", "Vert"]];
const nbCartes = (l) => l.reduce((s, c) => s + c.n, 0);
const estTerrain = (c) => typeCarte(c.info.type) === "Terrains";
// repères : le gabarit de l'article « Créer un deck Commander » (GABARIT_CIBLES), dans le style choisi (le même que dans
// les articles) ; les tags de l'utilisateur sont reconnus par leur nom
const REPERES = [[/^(ramp|acc[eé]l[eé]ration)$/i, "ramp"], [/^(draw|card draw|pioche)$/i, "pioche"],
  [/^(removal|d[eé]gagement|anti-?cr[eé]atures?|r[eé]ponses?( cibl[eé]es?)?|interactions?)$/i, "reponses"],
  [/^(board ?wipes?|wipes?|rase-?boards?|balayages?)$/i, "balayages"], [/^(lands?|terrains?)$/i, "terrains"]];
const repereRole = (k) => { const [a, b] = GABARIT_CIBLES[styleArticle()][k]; return `${a} à ${b}`; };
const repere = (t) => { const r = REPERES.find(([m]) => m.test(t.trim())); return r ? repereRole(r[1]) : ""; };
// les rôles des sorts des 99, comptés comme le gabarit des articles (base_telephone.py › _roles : un rase-board n'est
// pas une réponse ciblée), puis les autres fonctions ; [libellé, rôle du gabarit, test sur les fonctions de la carte]
const ROLES_STATS = [["Ramp", "ramp", (f) => f.includes("Ramp")], ["Pioche", "pioche", (f) => f.includes("Pioche")],
  ["Réponses ciblées", "reponses", (f) => !f.includes("Balayages") && (f.includes("Removal") || f.includes("Contresorts"))],
  ["Rase-board", "balayages", (f) => f.includes("Balayages")], ["Tuteurs", "", (f) => f.includes("Tuteurs")],
  ["Recursion", "", (f) => f.includes("Recursion")], ["Protection", "", (f) => f.includes("Protection")], ["Autres", "", (f) => !f.length]];

function nomsBulle(titre, cartes) {
  const noms = cartes.map((c) => (c.n > 1 ? c.n + "× " : "") + c.nom);
  return titre + (noms.length ? "\n" + noms.slice(0, 30).join("\n") + (noms.length > 30 ? `\n… et ${noms.length - 30} autres` : "") : "");
}

// symboles de la couleur x dans le coût d'une carte ({W/U} compte pour les deux)
const pipsDe = (c, x) => ((c.info.cout || "").match(/\{[^}]+\}/g) || []).filter((s) => s.includes(x)).length;
const BASIQUES = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };

function calculStats(d) {
  const jeu = d.cartes.filter((c) => c.cat !== "Maybeboard");
  const bib = jeu.filter((c) => c.cat !== "Commander");            // les 99 : ce qu'on pioche
  const sorts = bib.filter((c) => !estTerrain(c));
  const terrains = bib.filter(estTerrain);
  // sorts recto-verso dont le verso est un terrain (Valakut Awakening) : comptés comme sorts, comme Archidekt, mais signalés
  const mdfc = sorts.filter((c) => c.info.dos && /\bLand\b/.test(c.info.dos.type || ""));
  const types = ORDRE_TYPES.map((t) => [t, bib.filter((c) => typeCarte(c.info.type) === t)]).filter(([, l]) => l.length);
  const courbe = Array.from({ length: 8 }, (_, k) => sorts.filter((c) => Math.min(7, Math.floor(c.info.mv || 0)) === k));
  const pips = pipsDe;
  const cmds = jeu.filter((c) => c.cat === "Commander");
  // terrains qui vont chercher un terrain (Évolution sauvage, fetchlands…) : sources des couleurs qu'ils peuvent trouver
  const basiques = Object.keys(BASIQUES).filter((x) => terrains.some((t) => /\bBasic\b/.test(t.info.type || "") && new RegExp(`\\b${BASIQUES[x]}\\b`).test(t.info.type || "")));
  const trouve = (t) => {
    const s = t.info.texte || "";
    if (!/search your library for/i.test(s)) return [];
    const nommes = Object.keys(BASIQUES).filter((x) => new RegExp(`\\b${BASIQUES[x]}\\b`).test(s));
    return nommes.length ? nommes : /basic land/i.test(s) ? basiques : [];
  };
  const couleurs = COULEURS.map(([x, nom]) => ({
    x, nom,
    cartes: sorts.filter((c) => pips(c, x) > 0),
    symboles: sorts.reduce((s, c) => s + pips(c, x) * c.n, 0),
    symbolesCmd: cmds.reduce((s, c) => s + pips(c, x), 0),          // les commandants : on les lance encore et encore
    sources: terrains.filter((c) => (c.info.produit || []).includes(x) || trouve(c).includes(x)),
    autres: sorts.filter((c) => (c.info.produit || []).includes(x)),
  }));
  const incolores = sorts.filter((c) => !COULEURS.some(([x]) => pips(c, x) > 0));
  const n = nbCartes(sorts);
  const mvMoy = n ? sorts.reduce((s, c) => s + (c.info.mv || 0) * c.n, 0) / n : 0;
  return { jeu, bib, sorts, terrains, mdfc, types, courbe, couleurs, incolores, mvMoy };
}

// histogramme en colonnes : une seule série, barres fines arrondies en haut, valeur au-dessus, cartes au survol
function colonnes(items, h = 120) {
  const max = Math.max(1, ...items.map((i) => i.valeur));
  return `<div class="graphe">${items.map((i) => `
    <div class="col" tabindex="0" data-bulle="${esc(i.bulle)}" aria-label="${esc(i.bulle.split("\n")[0])}">
      <div class="zone" style="height:${h}px"><span class="val">${i.valeur}</span><span class="baton" style="height:${Math.round((i.valeur / max) * (h - 20))}px"></span></div>
      <span class="lib">${i.label}</span>
    </div>`).join("")}</div>`;
}

// barres horizontales ; le repère du gabarit (« ≈ 10 », « 5 à 10 ») est un trait ou un intervalle sur la piste, détaillé au survol
function hbarres(rows) {
  const bornes = (r) => (r.repere ? (r.repere.match(/\d+/g) || []).map(Number) : []);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.valeur, ...bornes(r))));
  const pc = (x) => (x / max) * 100;
  return `<div class="hbarres">${rows.map((r) => {
    const b = bornes(r);
    const cible = !b.length ? "" : `<span class="hb-cible ${b.length > 1 ? "hb-intervalle" : ""}" style="left:${pc(b[0])}%;${b.length > 1 ? `width:${pc(b[1] - b[0])}%` : ""}"></span>`;
    const bulle = r.repere ? r.bulle.replace(/^[^\n]*/, (t) => `${t} · repère ${r.repere}`) : r.bulle;
    return `
    <div class="hb" tabindex="0" data-bulle="${esc(bulle)}">
      <span class="hb-lib">${r.label}</span>
      <span class="hb-piste"><span class="hb-barre" style="width:${pc(r.valeur)}%"></span>${cible}</span>
      <span class="hb-val">${r.valeur}</span>
    </div>`;
  }).join("")}</div>`;
}

function grapheCourbe(S, h) {
  return colonnes(S.courbe.map((l, k) => ({ label: k === 7 ? "7+" : String(k), valeur: nbCartes(l),
    bulle: nomsBulle(`Coût ${k === 7 ? "7 ou plus" : k} : ${nbCartes(l)} carte${nbCartes(l) > 1 ? "s" : ""}`, l) })), h);
}

function grapheCouleurs(S, h) {
  const items = S.couleurs.filter((c) => c.cartes.length).map((c) => ({ label: symbole(c.x), valeur: nbCartes(c.cartes),
    bulle: nomsBulle(`${c.nom} : ${nbCartes(c.cartes)} carte${nbCartes(c.cartes) > 1 ? "s" : ""} avec ce symbole dans leur coût`, c.cartes) }));
  items.push({ label: symbole("C"), valeur: nbCartes(S.incolores), bulle: nomsBulle(`Incolores : ${nbCartes(S.incolores)}`, S.incolores) });
  return colonnes(items, h);
}

function resumeStats(d) {
  const S = calculStats(d);
  if (!S.bib.length) return `<p class="muet">Aucune carte.</p>`;
  return `<div class="grille-3">
    <div class="panneau"><h3>Cartes par type</h3>${colonnes(S.types.map(([t, l]) => ({ label: esc(ABREV[t]), valeur: nbCartes(l), bulle: nomsBulle(`${t} : ${nbCartes(l)}`, l) })))}</div>
    <div class="panneau"><h3>Cartes par couleur</h3>${grapheCouleurs(S)}</div>
    <div class="panneau"><h3>Courbe de mana</h3>${grapheCourbe(S)}<div class="muet petit" style="margin-top:.4rem">coût moyen ${virgule(S.mvMoy, 2)}</div></div>
  </div>
  <div class="panneau">${teteBaseMana(S, d)}${tableauBaseMana(S, d)}</div>`;
}

// ---- base de mana, à la manière de Frank Karsten (2022). Pour chaque sort, les sources de sa couleur qu'il faut pour le
// lancer à son tour (tour = sa valeur de mana) dans (89 + sa valeur de mana)% des parties, sachant qu'on a assez de
// terrains : 99 cartes, multijoueur (mulligan gratuit, pioche au tour 1), sa règle de mulligan. SEUILS_SOURCES[L - 30],
// pour L terrains (30 à 44) : valeur de mana 1 à 7, puis 1 à 5 symboles de la couleur ; 0 : hors de portée. Simulation
// de 400 000 parties par nombre de sources, qui retrouve le tableau publié par Karsten pour 41 terrains. TERRAINS_TOUR4 :
// la chance d'avoir 4 terrains au tour 4, mulligans compris. demander.py a les mêmes tables : les garder identiques.
const SEUILS_SOURCES = [
  [16, 0, 0, 0, 0, 16, 25, 0, 0, 0, 14, 22, 28, 0, 0, 13, 20, 25, 29, 0, 12, 18, 23, 27, 30, 11, 16, 21, 25, 28, 10, 15, 19, 23, 26],
  [17, 0, 0, 0, 0, 16, 25, 0, 0, 0, 15, 23, 29, 0, 0, 13, 20, 26, 30, 0, 12, 18, 24, 28, 31, 11, 17, 21, 25, 29, 10, 16, 20, 23, 27],
  [17, 0, 0, 0, 0, 16, 26, 0, 0, 0, 15, 23, 30, 0, 0, 14, 21, 27, 31, 0, 12, 19, 24, 28, 32, 11, 17, 22, 26, 30, 11, 16, 20, 24, 28],
  [17, 0, 0, 0, 0, 17, 26, 0, 0, 0, 15, 24, 31, 0, 0, 14, 22, 28, 32, 0, 13, 19, 25, 29, 33, 12, 18, 23, 27, 30, 11, 17, 21, 25, 28],
  [17, 0, 0, 0, 0, 17, 27, 0, 0, 0, 16, 25, 31, 0, 0, 14, 22, 28, 33, 0, 13, 20, 26, 30, 34, 12, 18, 23, 28, 31, 11, 17, 22, 26, 29],
  [18, 0, 0, 0, 0, 17, 27, 0, 0, 0, 16, 25, 32, 0, 0, 15, 23, 29, 34, 0, 13, 21, 26, 31, 35, 12, 19, 24, 28, 32, 12, 17, 22, 26, 30],
  [18, 0, 0, 0, 0, 17, 28, 0, 0, 0, 16, 26, 33, 0, 0, 15, 23, 30, 35, 0, 14, 21, 27, 32, 36, 13, 19, 25, 29, 33, 12, 18, 23, 27, 31],
  [18, 0, 0, 0, 0, 18, 28, 0, 0, 0, 17, 26, 33, 0, 0, 15, 24, 30, 36, 0, 14, 22, 28, 33, 36, 13, 20, 25, 30, 34, 12, 18, 23, 28, 32],
  [19, 0, 0, 0, 0, 18, 28, 0, 0, 0, 17, 26, 34, 0, 0, 16, 24, 31, 36, 0, 14, 22, 28, 33, 37, 13, 20, 26, 31, 35, 13, 19, 24, 29, 33],
  [19, 0, 0, 0, 0, 18, 29, 0, 0, 0, 17, 27, 35, 0, 0, 16, 25, 32, 37, 0, 15, 23, 29, 34, 38, 14, 21, 27, 32, 36, 13, 19, 25, 29, 33],
  [19, 0, 0, 0, 0, 18, 29, 0, 0, 0, 17, 27, 35, 0, 0, 16, 25, 32, 38, 0, 15, 23, 29, 35, 39, 14, 21, 27, 32, 37, 13, 20, 25, 30, 34],
  [19, 0, 0, 0, 0, 19, 30, 0, 0, 0, 18, 28, 36, 0, 0, 16, 26, 33, 39, 0, 15, 23, 30, 36, 40, 14, 22, 28, 33, 37, 14, 20, 26, 31, 35],
  [20, 0, 0, 0, 0, 19, 30, 0, 0, 0, 18, 28, 37, 0, 0, 17, 26, 34, 40, 0, 16, 24, 31, 36, 41, 15, 22, 28, 34, 38, 14, 21, 27, 31, 36],
  [20, 0, 0, 0, 0, 19, 30, 0, 0, 0, 18, 29, 37, 0, 0, 17, 26, 34, 41, 0, 16, 24, 31, 37, 42, 15, 23, 29, 34, 39, 14, 21, 27, 32, 37],
  [20, 0, 0, 0, 0, 19, 31, 0, 0, 0, 18, 29, 38, 0, 0, 17, 27, 35, 41, 0, 16, 25, 32, 38, 43, 15, 23, 30, 35, 40, 14, 22, 28, 33, 37]];
const TERRAINS_TOUR4 = [0.678, 0.705, 0.731, 0.755, 0.778, 0.799, 0.819, 0.836, 0.853, 0.869, 0.883, 0.896, 0.906, 0.919, 0.927];
const bornerTerrains = (L) => Math.min(44, Math.max(30, Math.round(L))) - 30;
function seuilSources(L, mv, k) {
  const m = Math.min(7, Math.max(1, Math.ceil(mv || 0))), n = Math.min(5, m, k);
  return SEUILS_SOURCES[bornerTerrains(L)][(m - 1) * 5 + n - 1] || Infinity;
}
// symboles {x} simples du coût : un hybride se paie avec l'une ou l'autre couleur, un phyrexian avec des points de vie
const pipsPurs = (c, x) => ((c.info.cout || "").split(" // ")[0].match(new RegExp(`\\{${x}\\}`, "g")) || []).length;
const sansRappels = (s) => (s || "").replace(/\([^)]*\)/g, "");
// les cartes modales sort // terrain mythiques arrivent dégagées (3 PV) : une source entière, au lieu de 0,8
const MDFC_MYTHIQUES = new Set(["Agadeem's Awakening", "Emeria's Call", "Sea Gate Restoration", "Shatterskull Smashing", "Turntimber Symbiosis"]);
const estMdfcTerrain = (c) => !!(c.info.dos && /\bLand\b/.test(c.info.dos.type || ""));
// ce que vaut chaque carte comme source de la couleur x (Karsten) : { w, mvMin } (compte pour les sorts d'au moins mvMin).
// Tous les terrains comptent, même engagés et même pour un sort à 1 mana : en Commander, le tour 1 compte peu
const TYPES_BASES_RE = Object.entries(BASIQUES);
function couleursCherchees(s, basiques) {
  const m = /search your library for ([^.]*)/i.exec(s);
  if (!m) return [];
  const nommes = TYPES_BASES_RE.filter(([, t]) => new RegExp(`\\b${t}\\b`).test(m[1])).map(([x]) => x);
  return nommes.length ? nommes : /\bbasic land|land card with a basic land type/i.test(m[1]) ? basiques : [];
}
// les terrains qui dépendent des autres : Exotic Orchard (ceux des adversaires), Reflecting Pool (les vôtres) : 3/4
const SOURCES_TROIS_QUARTS = new Set(["Exotic Orchard", "Reflecting Pool"]);
// les cartes qui font de chaque terrain une source de toutes les couleurs : comptées comme un caillou de chaque couleur
const FIXEUR = /lands you control are every basic land type/i;
function sourcesKarsten(S, ids) {
  const basiques = Object.keys(BASIQUES).filter((x) => S.terrains.some((t) => /\bBasic\b/.test(t.info.type || "") && new RegExp(`\\b${BASIQUES[x]}\\b`).test(t.info.type || "")));
  const choix = ids.length >= 3 ? 2 / 3 : 1;
  const res = Object.fromEntries(ids.map((x) => [x, { terrains: [], autres: [] }]));
  for (const t of S.terrains) {
    const s = sansRappels(t.info.texte), cherche = couleursCherchees(s, basiques);
    const parmi = /search your library for [^.]*\bbasic land/i.test(s) || estMdfcTerrain(t);   // Fabled Passage, pathways
    const w = SOURCES_TROIS_QUARTS.has(t.nom) ? 0.75 : parmi ? choix : 1;
    for (const x of ids) if ((t.info.produit || []).includes(x) || cherche.includes(x)) res[x].terrains.push({ c: t, w });
  }
  for (const c of S.sorts) {
    const t = c.info.type || "", s = sansRappels(c.info.texte), mv = c.info.mv || 0, produit = c.info.produit || [];
    for (const x of ids) {
      let src = null;
      if (estMdfcTerrain(c)) {
        if (produit.includes(x)) src = { w: MDFC_MYTHIQUES.has(c.nom.split(" // ")[0]) ? 1 : 0.8, mvMin: 0 };
      } else if (produit.includes(x) && !/\b(Instant|Sorcery)\b/.test(t)
        && (/\{T\}(?:(?!sacrifice)[^:])*: add/i.test(s) || /\bEnchantment\b/.test(t) && /\badds? (an additional|one mana|\{)/i.test(s))) {
        src = { w: /\bCreature\b/.test(t) || c.nom === "Fellwar Stone" ? 0.5 : 0.75, mvMin: mv + 1 };
      } else if (/onto the battlefield/i.test(s) && couleursCherchees(s, basiques).includes(x)) {
        src = mv <= 2 ? { w: 0.75, mvMin: mv + 1 } : { w: 0.5, mvMin: mv + 2 };        // Rampant Growth, Cultivate
      } else if (FIXEUR.test(s)) {
        src = { w: /\bCreature\b/.test(t) ? 0.5 : 0.75, mvMin: mv + 1 };              // Prismatic Omen
      }
      if (src) res[x].autres.push({ c, ...src });
    }
  }
  return res;
}
const sommeW = (l) => l.reduce((s, e) => s + e.w * e.c.n, 0);
const fracSources = (x) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : virgule(x, 1));
const POIDS_SOURCES = [[0.75, "3/4"], [0.5, "1/2"], [2 / 3, "2/3"]];
const poidsSource = (w) => (POIDS_SOURCES.find(([v]) => Math.abs(v - w) < 0.01) || [0, virgule(w, 1)])[1];
// le tour où l'on veut lancer un sort, pour compter ses sources (Karsten : sa valeur de mana). X compte pour 2. En
// Commander, les deux premiers tours servent aux terrains et au ramp : un sort qui n'est ni du ramp (une source de mana,
// ou du ramp à 2 manas ou moins) ni un commandant compte comme lancé au tour 3 au plus tôt. terrains.py › tour_prevu,
// demander.py et outils_articles.py : la même règle
const TOUR_MIN = 3, X_VAUT = 2;
const tourPrevu = (mv, { x = false, rampe = false, cmd = false } = {}) => {
  const t = Math.max(1, Math.ceil(mv || 0)) + (x ? X_VAUT : 0);
  return rampe || cmd ? t : Math.max(TOUR_MIN, t);
};
const aX = (c) => /\{X\}/.test((c.info.cout || "").split(" // ")[0]);
// le tour prévu de chaque carte : le ramp (les sources de mana hors cartes sort // terrain, et le ramp à 2 manas ou
// moins) et les commandants à leur tour, le reste au tour 3 au plus tôt
function rampeDe(sources) {
  const rampes = new Set(Object.values(sources).flatMap((s) => s.autres.filter((e) => e.mvMin > 0).map((e) => e.c)));
  return (c) => rampes.has(c) || pasCherParts(c).rampe;
}
function tourDeCartes(sources) {
  const rampe = rampeDe(sources);
  return (c) => tourPrevu(c.info.mv, { x: aX(c), rampe: rampe(c), cmd: c.cat === "Commander" });
}
// sources de x qui comptent pour un sort lancé au tour mv
function sourcesPour(src, mv) {
  const terrains = src.terrains, autres = src.autres.filter((e) => mv >= e.mvMin);
  return { terrains, autres, t: sommeW(terrains), a: sommeW(autres) };
}
// une couleur : pour chaque carte qui la demande (commandants compris), le seuil et l'écart à son tour prévu (tourDe) ;
// la plus exigeante à part
function besoinCouleur(lanceurs, L, x, src, tourDe) {
  const lignes = [];
  for (const c of lanceurs) {
    const k = pipsPurs(c, x);
    if (!k) continue;
    const multi = COULEURS.filter(([y]) => pipsPurs(c, y) > 0).length >= 2, tour = tourDe(c);
    const besoin = seuilSources(L, tour, k) + (multi ? 1 : 0), p = sourcesPour(src, tour);
    lignes.push({ c, tour, besoin, p, ecart: besoin - p.t - p.a, cmd: c.cat === "Commander" });
  }
  const atteignables = lignes.filter((l) => l.besoin < Infinity);
  const pire = atteignables.sort((a, b) => b.ecart - a.ecart || b.cmd - a.cmd || b.besoin - a.besoin)[0] || null;
  return { lignes, pire, horsPortee: lignes.filter((l) => l.besoin === Infinity),
    sous: atteignables.filter((l) => l.ecart > 0.05) };
}
const NIVEAUX_MANA = [[0.05, "confortable", "bon"], [2.05, "juste", "juste"], [Infinity, "insuffisant", "alerte"]];
const niveauMana = (ecart) => NIVEAUX_MANA.find(([s]) => ecart < s);

// le nombre de terrains d'après la formule de Karsten (2022) : 31,42 + 3,13 × coût moyen des sorts des 99 − 0,28 × sorts
// de pioche ou de ramp à 2 manas ou moins (ses définitions, d'après le texte Oracle)
// { pioche, rampe } : un sort de pioche, un sort de ramp (terrains.py › _pas_cher)
function pasCherParts(c) {
  if ((c.info.mv || 0) > 2) return { pioche: false, rampe: false };
  const o = sansRappels(c.info.texte).toLowerCase(), crea = /\bCreature\b/.test(c.info.type || "");
  const pioche = (/draw a card|draw two cards|draw three cards|draws cards|draws two cards|draws three cards/.test(o)
      && !/\{4\}|blood token|investigate/.test(o) && (!crea || (/when/.test(o) && /enters/.test(o))))
    || (!crea && /look/.test(o) && /library/.test(o) && /put/.test(o) && /your hand/.test(o) && !/pay |pays/.test(o))
    || /cycling (\{1\}|\{[wubrgc]\})(?!\{)/.test(o);
  const rampe = (/add /.test(o) && !/add its ability|add a lore counter/.test(o) && !(crea && /dies/.test(o)))
    || (/search/.test(o) && /your library/.test(o) && /land|basic/.test(o) && !/sacrifice/.test(o))
    || (/enchanted land is tapped/.test(o) && /adds an additional/.test(o))
    || (/put a creature card with/.test(o) && /from your hand onto the battlefield/.test(o));
  return { pioche: !!pioche, rampe: !!rampe };
}
const pasCher = (c) => { const p = pasCherParts(c); return p.pioche || p.rampe; };
function repereTerrains(S) {
  if (!nbCartes(S.sorts)) return null;
  const pasChers = nbCartes(S.sorts.filter(pasCher));
  const mdfc = S.mdfc.reduce((s, c) => s + c.n * (MDFC_MYTHIQUES.has(c.nom.split(" // ")[0]) ? 0.74 : 0.38), 0);
  return { val: 31.42 + 3.13 * S.mvMoy - 0.28 * pasChers, pasChers, mdfc };
}

function tuile(lib, val, sous = "", bulle = "") {
  return `<div class="tuile"${bulle ? ` data-bulle="${esc(bulle)}"` : ""}><div class="lib">${lib}</div><div class="val">${val}</div>${sous ? `<div class="sous">${sous}</div>` : ""}</div>`;
}

// le titre du panneau, et l'outil « Terrains d'un deck » sur ce deck (blocDeckTerrains › arriveeTerrains) : son id
// (connecté, l'outil le prend dans ses decks) et sa liste (sinon, collée), dans l'adresse ; sur le site, la même
// adresse ; dans l'Atelier du PC, le site, dans un autre onglet
function teteBaseMana(S, d) {
  const liste = d.cartes.filter((c) => c.cat !== "Maybeboard")
    .map((c) => `${c.n} ${c.nom}${c.cat === "Commander" ? " [Commander]" : ""}`).join("\n");
  const h = new URLSearchParams({ deck: d.id || "", onglet: nbCartes(S.terrains) ? "avec" : "sans", liste });
  const site = !!(PARTAGE || TELEPHONE);
  const lien = (site ? "" : DOMAINE_ATELIER.slice(0, -1)) + OUTILS_URL + "terrains-de-deck/#" + h;
  return `<div class="panneau-tete bm-tete"><h3>Base de mana</h3><a class="btn btn-petit bm-outil" href="${esc(lien)}" aria-label="Optimiser les terrains"${site ? "" : ' target="_blank" rel="noopener"'}>${ico("stats")}<span>Optimiser<span class="bm-outil-suite"> les terrains</span></span></a></div>`;
}

// base de mana : un tableau par couleur, avec la jauge (onglet Statistiques et sous la liste)
function tableauBaseMana(S, d) {
  const L = nbCartes(S.terrains);
  // couleurs du commandant (sinon celles que demandent les cartes) : Command Tower « produit » les 5, ça ne compte pas
  const coul = S.couleurs.filter((c) => d.identite ? d.identite.includes(c.x) : c.cartes.length);
  // Demande : les symboles des sorts et des commandants. Offre : les sources de Karsten (sourcesKarsten). La jauge : les
  // sources de la couleur face à celles qu'il faut pour sa carte la plus exigeante. Seul le manque est un défaut ; quand
  // une couleur manque, la piste : les terrains d'une seule couleur qu'une autre a en trop, sans passer sous son seuil.
  const ids = coul.map((k) => k.x);
  const demande = (c) => c.symboles + c.symbolesCmd;
  const totD = coul.reduce((s, c) => s + demande(c), 0) || 1;
  const monoDe = (x) => S.terrains.filter((t) => { const p = (t.info.produit || []).filter((y) => ids.includes(y)); return p.length === 1 && p[0] === x; });
  const lanceurs = [...S.sorts, ...S.jeu.filter((c) => c.cat === "Commander")];
  const sources = sourcesKarsten(S, ids);
  const tourDe = tourDeCartes(sources);
  const baseMana = coul.map((c) => {
    const b = besoinCouleur(lanceurs, L, c.x, sources[c.x], tourDe), mono = monoDe(c.x);
    const marge = b.lignes.length ? (b.pire ? -b.pire.ecart : 0) : Infinity;
    return { c, pd: demande(c) / totD, b, mono, cederait: Math.max(0, Math.min(nbCartes(mono), Math.floor(marge + 1e-9))) };
  });
  const nomsW = (l) => l.map((e) => `${e.c.n > 1 ? e.c.n + "× " : ""}${nomAffiche(e.c)}${e.w < 1 ? ` (${poidsSource(e.w)})` : ""}`);
  const liste = (titre, l) => `${titre}${l.length ? "\n" + l.slice(0, 30).join("\n") + (l.length > 30 ? `\n… et ${l.length - 30} autres` : "") : ""}`;
  return `<div class="defile"><table class="tableau petit base-mana">
        <thead><tr><th>Couleur</th><th class="num">Cartes</th><th class="num">Symboles</th><th class="num">Terrains</th><th class="num">Autres sources</th><th>Sources</th></tr></thead>
        <tbody>${baseMana.map((e) => {
          const { c, pd, b } = e;
          const p0 = sourcesPour(sources[c.x], 2);
          if (!b.pire) return `<tr><td>${symbole(c.x)} <span class="bm-nom">${c.nom}</span></td><td class="num">${nbCartes(c.cartes)}</td><td class="num">${demande(c)}</td>
            <td class="num" data-bulle="${esc(liste(`Terrains qui produisent du ${c.nom.toLowerCase()} : ${fracSources(p0.t)}`, nomsW(p0.terrains)))}">${fracSources(p0.t)}</td>
            <td class="num">${fracSources(p0.a)}</td><td class="muet">${b.horsPortee.length ? "hors de portée" : "—"}</td></tr>`;
          const { pire } = b, p = pire.p, niv = niveauMana(pire.ecart), tot = p.t + p.a, tour = pire.tour;
          const pistes = pire.ecart > 0.05 ? baseMana.filter((m) => m !== e && m.cederait >= 1)
            .map((m) => { const k = Math.min(m.cederait, Math.ceil(pire.ecart - 1e-9));
              return `${k} terrain${k > 1 ? "s" : ""} ${m.c.nom.toLowerCase()}${k > 1 ? "s" : ""} (${[...new Set(m.mono.map(nomAffiche))].join(", ")})`; }) : [];
          const autresSous = b.sous.filter((l) => l !== pire).map((l) => nomAffiche(l.c));
          const detail = `${c.nom} : ${fracSources(tot)} sources au tour ${tour}, il en faut ${pire.besoin}`
            + `\nLa plus exigeante : ${nomAffiche(pire.c)} ${pire.c.info.cout || ""}, à lancer au tour ${tour}${aX(pire.c) ? ` (X = ${X_VAUT})` : ""}`
            + (autresSous.length ? `\nAussi sous leur seuil : ${autresSous.slice(0, 8).join(", ")}${autresSous.length > 8 ? ` et ${autresSous.length - 8} autres` : ""}` : "")
            + (b.horsPortee.length ? `\nHors de portée à leur tour : ${b.horsPortee.map((l) => nomAffiche(l.c)).join(", ")}` : "")
            + (pistes.length ? `\nPiste : remplacer ${pistes.join(" ou ")} par des terrains ${c.nom.toLowerCase()}s` : "");
          const eq = `<span class="jauge"><span class="jauge-piste"><span class="jauge-barre jauge-${niv[2]}" style="width:${Math.max(0.03, Math.min(1, 0.8 * tot / pire.besoin)) * 100}%"></span>`
            + `<span class="jauge-cible"></span></span><span class="jauge-val">${fracSources(tot)} / ${pire.besoin}</span><span class="badge badge-${niv[2] === "bon" ? "ok" : niv[2]}">${niv[1]}</span></span>`;
          return `<tr><td>${symbole(c.x)} <span class="bm-nom">${c.nom}</span></td>
            <td class="num" data-bulle="${esc(nomsBulle(`${c.nom} : ${nbCartes(c.cartes)} cartes`, c.cartes))}">${nbCartes(c.cartes)}</td>
            <td class="num" data-bulle="${esc(`${c.symboles} dans les sorts, ${c.symbolesCmd} dans les commandants`)}">${demande(c)} · ${pct(pd, 0)}</td>
            <td class="num" data-bulle="${esc(liste(`Terrains qui produisent du ${c.nom.toLowerCase()} : ${fracSources(p.t)}`, nomsW(p.terrains)))}">${fracSources(p.t)}</td>
            <td class="num" data-bulle="${esc(liste(`Autres sources (cailloux, créatures, ramp) : ${fracSources(p.a)}`, nomsW(p.autres)))}">${fracSources(p.a)}</td>
            <td data-bulle="${esc(detail)}">${eq}</td></tr>`;
        }).join("")}</tbody>
      </table></div>`;
}

// couleurs requises par tour : PARTIES_SEUL parties jouées seul (sans adversaire), comme à la table : une pioche par
// tour (dès le tour 1, en multijoueur), un terrain posé, puis le commandant, le ramp et les plus gros sorts que le mana
// permet, plusieurs par tour. Le ramp et le commandant partent dès qu'on peut les payer, les autres sorts à partir du
// tour 3 (TOUR_MIN) ; X vaut 2 ; un caillou ou un ramp donne 1 mana de plus dès le tour suivant (2 pour {C}{C}) ; un
// mulligan gratuit si la main a moins de 2 ou plus de 5 terrains. Les couleurs ne bloquent rien : c'est la demande.
// Par tour, la part de chaque couleur dans les symboles des cartes lancées, comptés comme la colonne Symboles de la
// base de mana (pipsDe : un hybride compte pour chacune de ses couleurs) : les mêmes pourcentages. Les cartes sans
// couleur (cailloux, artefacts) ne changent pas ces parts : une barre grise quand un tour n'a qu'elles, sinon la
// bulle. demander.py › stats : le même calcul, le même hasard
const PARTIES_SEUL = 1000, TOURS_SEUL = 10;
const coutJoue = (c) => (c.info.mv || 0) + (aX(c) ? X_VAUT : 0);
// les symboles de couleur d'une carte ; {} : une carte sans couleur
function partsCouleurs(c) {
  const p = {};
  for (const [x] of COULEURS) { const k = pipsDe(c, x); if (k) p[x] = k; }
  return p;
}
// hasard reproductible (mulberry32) : les mêmes parties ici et dans demander.py
function hasard(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function partiesSeul(S, rampe) {
  const bib = [];
  for (const c of S.bib) for (let k = 0; k < c.n; k++) bib.push(c);
  const cmds = S.jeu.filter((c) => c.cat === "Commander");
  const cout = coutJoue;
  const gain = (c) => (/\{C\}\{C\}/.test(sansRappels(c.info.texte)) ? 2 : 1);
  const parts = new Map([...bib, ...cmds].map((c) => [c, partsCouleurs(c)]));
  const tours = Array.from({ length: TOURS_SEUL }, () => ({ n: 0, inc: 0, sym: {}, cartes: new Map() }));
  for (let g = 0; g < PARTIES_SEUL; g++) {
    const r = hasard(g + 1);
    let pile = [], main = [];
    for (let m = 0; m < 2; m++) {
      pile = [...bib];
      for (let i = pile.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pile[i], pile[j]] = [pile[j], pile[i]]; }
      main = pile.splice(0, 7);
      const t = main.filter(estTerrain).length;
      if (t >= 2 && t <= 5) break;
    }
    const zone = [...cmds];
    let terrains = 0, bonus = 0;
    for (let tour = 1; tour <= TOURS_SEUL; tour++) {
      if (pile.length) main.push(pile.shift());
      const i = main.findIndex(estTerrain);
      if (i >= 0) { main.splice(i, 1); terrains++; }
      let mana = terrains + bonus, plus = 0;
      const e = tours[tour - 1];
      for (;;) {
        // le commandant d'abord, puis le ramp, puis le reste ; à rang égal, le plus cher que le mana permet
        let choix = null, rang = 0;
        const voir = (c, k, de) => {
          if (cout(c) > mana || (k === 2 && tour < TOUR_MIN)) return;
          if (!choix || k < rang || (k === rang && cout(c) > cout(choix.c))) { choix = { c, de }; rang = k; }
        };
        zone.forEach((c) => voir(c, 0, zone));
        main.forEach((c) => { if (!estTerrain(c)) voir(c, rampe(c) ? 1 : 2, main); });
        if (!choix) break;
        const c = choix.c;
        choix.de.splice(choix.de.indexOf(c), 1);
        mana -= cout(c);
        if (rampe(c)) plus += gain(c);
        e.n++;
        e.cartes.set(c, (e.cartes.get(c) || 0) + 1);
        const pc = Object.entries(parts.get(c));
        if (!pc.length) e.inc++;
        for (const [x, v] of pc) e.sym[x] = (e.sym[x] || 0) + v;
      }
      bonus += plus;
    }
  }
  return tours;
}
function couleursParTour(S, d) {
  const ids = S.couleurs.filter((c) => (d.identite ? d.identite.includes(c.x) : c.cartes.length)).map((c) => c.x);
  const rampe = rampeDe(sourcesKarsten(S, ids));
  const joues = partiesSeul(S, rampe);
  // tours 1 à 6, puis 7 à 10 ensemble
  const tours = [...joues.slice(0, 6).map((t) => ({ ...t, k: 1 })), joues.slice(6).reduce((a, t) => {
    a.n += t.n;
    a.inc += t.inc;
    for (const [x, v] of Object.entries(t.sym)) a.sym[x] = (a.sym[x] || 0) + v;
    for (const [c, v] of t.cartes) a.cartes.set(c, (a.cartes.get(c) || 0) + v);
    return a;
  }, { n: 0, inc: 0, sym: {}, cartes: new Map(), k: TOURS_SEUL - 6 })];
  const sansCouleur = (t) => t.inc && !Object.keys(t.sym).length;
  const presentes = [...COULEURS.filter(([x]) => tours.some((t) => t.sym[x])), ...(tours.some(sansCouleur) ? [["C", "Incolore"]] : [])];
  if (!presentes.length) return "";
  // les bulles justifient les chiffres : les cartes lancées à ce tour et dans quelle part des parties ; aux tours 1
  // et 2, les sorts qui attendent le tour 3 ; la méthode
  const freq = (v, t) => { const f = v / PARTIES_SEUL / t.k; return f < 0.005 ? "moins de 1%" : pct(f, 0); };
  const plusLancees = (t, x) => {
    const l = [...t.cartes].filter(([c]) => !x || (x === "C" ? !Object.keys(partsCouleurs(c)).length : partsCouleurs(c)[x]))
      .sort((a, b) => b[1] - a[1]);
    return l.slice(0, 12).map(([c, v]) => `${nomAffiche(c)} · ${freq(v, t)}`).join("\n") + (l.length > 12 ? `\n… et ${l.length - 12} autres` : "");
  };
  const part = (t) => (t.k > 1 ? "part des tours 7 à 10" : "part des parties");
  const methode = `${PARTIES_SEUL.toLocaleString("fr-FR")} parties jouées seul : à chaque tour, une pioche, un terrain, puis le commandant, `
    + "le ramp et les plus gros sorts que le mana permet. Les autres sorts attendent le tour 3, comme pour la base de mana : "
    + "les deux premiers tours servent aux terrains et au ramp.";
  const attendent = (tour) => [...new Set(S.sorts.filter((c) => !rampe(c) && coutJoue(c) <= tour).map(nomAffiche))];
  const lignes = tours.map((t, i) => {
    const lib = i === 6 ? "Tour 7+" : `Tour ${i + 1}`, n = t.n / PARTIES_SEUL / t.k;
    const tot = Object.values(t.sym).reduce((s, v) => s + v, 0);
    const parts = COULEURS.filter(([x]) => t.sym[x]).map(([x, nom]) => ({ x, nom, part: t.sym[x] / tot }));
    const nb = n < 0.05 ? "0" : virgule(n, 1), inc = t.inc / PARTIES_SEUL / t.k;
    const titre = `${lib} : ${nb} carte${n >= 2 ? "s" : ""} lancée${n >= 2 ? "s" : ""} en moyenne`
      + (sansCouleur(t) ? ", sans couleur (cailloux, artefacts)" : inc >= 0.05 ? `, dont ${virgule(inc, 1)} sans couleur` : "");
    const att = i < TOUR_MIN - 1 ? attendent(i + 1) : [];
    const bulle = [titre, t.n ? `Lancées à ce tour (${part(t)}) :\n${plusLancees(t)}` : "",
      att.length ? `Attendent le tour ${TOUR_MIN} : ${att.slice(0, 12).join(", ")}${att.length > 12 ? ` et ${att.length - 12} autres` : ""}` : "",
      methode].filter(Boolean).join("\n\n");
    return `<div class="cpt-ligne" tabindex="0" data-bulle="${esc(bulle)}"
        aria-label="${esc([titre, ...parts.map((p) => `${p.nom.toLowerCase()} ${pct(p.part, 0)}`)].join(", "))}">
      <span class="cpt-tour">${lib}</span>
      <span class="cpt-barre">${sansCouleur(t) ? `<span class="cpt-part cpt-C" style="flex-grow:1"
        data-bulle="${esc(`${lib} · sans couleur : ces cartes ne demandent aucune couleur\n\nCartes (${part(t)}) :\n${plusLancees(t, "C")}`)}"><span class="cpt-pc">Incolore</span></span>`
        : parts.map((p) => `<span class="cpt-part cpt-${p.x}" style="flex-grow:${p.part.toFixed(4)}"
        data-bulle="${esc(`${lib} · ${p.nom} : ${pct(p.part, 0)} des symboles de couleur lancés à ce tour\n\nCartes (${part(t)}) :\n${plusLancees(t, p.x)}`)}"><span class="cpt-pc">${pct(p.part, 0)}</span></span>`).join("")}</span>
      <span class="cpt-n">${nb}</span>
    </div>`;
  }).join("");
  return `<div class="panneau"><h3>Couleurs requises par tour</h3>
      <div class="cpt">${lignes}</div>
      <div class="cpt-legende">${presentes.map(([x, nom]) => `<span><i class="cpt-${x}"></i>${nom}</span>`).join("")}</div>
    </div>`;
}

function ongletStats(el, d) {
  const S = calculStats(d);
  if (!S.bib.length) { el.innerHTML = `<p class="muet">Aucune carte.</p>`; return; }
  const N = nbCartes(S.bib), K = nbCartes(S.terrains);
  const t4 = K >= 30 && K <= 44 ? TERRAINS_TOUR4[K - 30] : null, rep = repereTerrains(S);
  const repTerrains = rep ? String(Math.round(rep.val)) : "";
  const tags = {};
  for (const c of S.jeu) for (const t of c.tags) if (t !== "Commander" && t !== "Maybeboard") (tags[t] ||= []).push(c);
  const lignesTags = () => Object.entries(tags).sort((a, b) => nbCartes(b[1]) - nbCartes(a[1]))
    .map(([t, l]) => ({ label: esc(t), valeur: nbCartes(l), bulle: nomsBulle(`${t} : ${nbCartes(l)}`, l),
      repere: repTerrains && /^(lands?|terrains?)$/i.test(t.trim()) ? repTerrains : repere(t) }));
  // rôles des sorts des 99 (une carte compte dans chacun des siens), comparés au gabarit ; recalculés quand le style change
  const lignesFonctions = () => ROLES_STATS.map(([f, k, ok]) => [f, k, S.sorts.filter((c) => ok(c.fonctions || []))])
    .filter(([, k, l]) => l.length || k)
    .map(([f, k, l]) => ({ label: esc(f), valeur: nbCartes(l), bulle: nomsBulle(`${f} : ${nbCartes(l)}`, l), repere: k ? repereRole(k) : "" }));
  const chers = S.jeu.filter((c) => c.info.prix).sort((a, b) => b.info.prix - a.info.prix).slice(0, 10);
  el.innerHTML = `
    <div class="tuiles">
      ${tuile("Cartes", `${d.total} / 100`, `${N - K} sorts · ${K} terrains`)}
      ${tuile("Terrains", K, [repTerrains ? `repère ${repTerrains}` : "", S.mdfc.length ? `+ ${esc(S.mdfc.map(nomAffiche).join(", "))} (verso terrain)` : ""].filter(Boolean).join(" · "),
        rep ? `31,42 + 3,13 × ${virgule(S.mvMoy, 2)} (coût moyen) − 0,28 × ${rep.pasChers} (pioche ou ramp à 2 manas ou moins) = ${virgule(rep.val, 1)}`
          + (rep.mdfc ? `\nCartes modales sort // terrain : + ${virgule(rep.mdfc, 2)} terrain` : "") : "")}
      ${tuile("Coût moyen", virgule(S.mvMoy, 2))}
      ${t4 == null ? "" : tuile("Au tour 4", pct(t4, 0), "4 terrains, mulligans compris")}
      ${tuile("Prix", euros(d.prix_total))}
      ${tuile("Game Changers", d.gc.length, esc(d.gc.join(", ")))}
    </div>
    <div class="grille-deux">
      <div class="panneau"><h3>Courbe de mana</h3>${grapheCourbe(S, 170)}</div>
      <div class="panneau"><h3>Cartes par couleur</h3>${grapheCouleurs(S, 170)}</div>
    </div>
    <div class="grille-deux">
      <div class="panneau"><h3>Cartes par type</h3>${colonnes(S.types.map(([t, l]) => ({ label: esc(ABREV[t]), valeur: nbCartes(l), bulle: nomsBulle(`${t} : ${nbCartes(l)}`, l) })), 170)}</div>
      <div class="panneau" id="st-roles"></div>
    </div>
    <div class="panneau">
      ${teteBaseMana(S, d)}
      ${tableauBaseMana(S, d)}
    </div>
    ${couleursParTour(S, d)}
    <div class="panneau" id="st-jetons" hidden></div>
    <div class="panneau">
      <h3 style="margin-top:0">Main de départ</h3>
      <div class="form-ligne" style="margin-top:0">
        <button class="btn btn-accent" id="m-tirer">${ico("cartes")}Nouvelle main</button>
        <button class="btn" id="m-mull">${ico("rafraichir")}Mulligan</button>
        <button class="btn" id="m-piocher">${ico("plus")}Piocher une carte</button>
        <span class="muet petit" id="m-info"></span>
      </div>
      <div class="etale etale-main" id="m-cartes"></div>
    </div>
    <div class="panneau">
      <h3 style="margin-top:0">Les plus chères</h3>
      ${chers.map((c) => `<div class="ligne ligne-3">
        <span class="nom"><span class="en" data-image="${esc(c.info.image)}" data-legende="${esc(legendeCarte(c))}">${esc(c.nom)}</span>${c.info.fr && c.info.fr !== c.nom ? `<span class="fr" data-image="${esc(c.info.image)}" data-legende="${esc(legendeCarte(c))}">${esc(c.info.fr)}</span>` : ""}</span>
        ${mana(c.info.cout)}
        ${c.info.prix_lien ? `<a class="prix ${c.info.prix > BUDGET ? "cher" : ""}" href="${esc(c.info.prix_lien)}" target="_blank" rel="noopener">${euros(c.info.prix)}</a>` : `<span class="prix">${euros(c.info.prix)}</span>`}
      </div>`).join("")}
    </div>`;
  // fonctions ou tags : la même question (ce que font les cartes), un seul panneau avec son sélecteur ; le style du deck
  // (celui des articles) choisit les repères
  const roles = () => {
    const z = $("#st-roles", el), v = PREF.get("stats-roles", "fonctions");
    const lignes = v === "tags" ? lignesTags() : lignesFonctions();
    z.innerHTML = `<div class="panneau-tete"><h3>${v === "tags" ? "Tags" : "Fonctions"}</h3>
        ${segments("stats-roles", [["fonctions", "Fonctions"], ["tags", "Tags"]], "fonctions").replace('class="segments"', 'class="segments segments-petits"')}</div>
      ${segmentsStyle(styleArticle()).replace('class="segments bloc-styles"', 'class="segments segments-petits bloc-styles st-styles"')}
      ${lignes.length ? hbarres(lignes) : `<p class="muet petit">Aucun tag.</p>`}`;
    $$("[data-pref]", z).forEach((b) => (b.onclick = () => { PREF.set("stats-roles", b.dataset.val); roles(); }));
    $$("[data-style]", z).forEach((b) => (b.onclick = () => { majPrefArticle({ style: b.dataset.style }); roles(); }));
  };
  roles();
  montageMain(el, S);
  if (!PARTAGE) jetonsDuDeck(d).then((jetons) => {
    const z = $("#st-jetons", el);
    if (!z || !jetons.length) return;
    const fr = (n) => { const c = d.cartes.find((x) => x.nom === n); return c ? nomAffiche(c) : n; };
    z.innerHTML = `<div class="panneau-tete"><h3>Jetons</h3>
        <a class="btn btn-petit" href="#/proxies?deck=${enc(d.id)}&cartes=jetons">${ico("imprimer")}Imprimer</a></div>
      ${jetons.map((j) => `<div class="ligne ligne-jeton">
        <span class="nom"><span class="en" data-image="${esc(j.image)}">${esc(j.nom)}</span>${j.pt ? ` <span class="muet">${esc(j.pt)}</span>` : ""}</span>
        <span class="petit muet">${esc(j.type)}</span>
        <span class="petit muet">${j.cartes.map((n) => esc(fr(n))).join(", ")}</span>
      </div>`).join("")}`;
    z.hidden = false;
  });
}

// les jetons (et donjons) que créent les cartes du deck, d'après Scryfall : à prévoir pour jouer, ou à imprimer
const jetonsDuDeck = (d) => api(`/api/jouer/jetons?deck=${enc(d.id)}`).then((r) => r.jetons || []).catch(() => []);

// tirage d'une main de départ, comme les testeurs d'Archidekt ou de Moxfield
function montageMain(el, S) {
  const bib = [];
  for (const c of S.bib) for (let k = 0; k < c.n; k++) bib.push(c);
  let pile = [], main = [], mull = 0;
  const rendre = () => {
    const t = main.filter(estTerrain).length;
    const conseil = mull === 0 ? "" : mull === 1 ? " · mulligan gratuit" : ` · mulligan ${mull} : ${mull - 1} sous la bibliothèque`;
    $("#m-info", el).textContent = `${main.length} cartes · ${t} terrain${t > 1 ? "s" : ""}${conseil}`;
    $("#m-cartes", el).innerHTML = main.map((c, i) => `<div class="carte-v">
      <div class="pile" data-survol="${c.index}">${imageCarte(c.info, "recto")}</div>
      <div class="legende-v"><span class="nom-v">${i >= 7 ? `<span class="badge">pioche ${i - 6}</span> ` : ""}${esc(nomAffiche(c))}</span></div>
    </div>`).join("");
  };
  const tirer = (m) => {
    mull = m;
    pile = [...bib];
    for (let i = pile.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pile[i], pile[j]] = [pile[j], pile[i]];
    }
    main = pile.splice(0, 7);
    rendre();
  };
  $("#m-tirer", el).onclick = () => tirer(0);
  $("#m-mull", el).onclick = () => tirer(mull + 1);
  $("#m-piocher", el).onclick = () => { if (pile.length) { main.push(pile.shift()); rendre(); } };
  tirer(0);
}

// ------------------------------------------------------------------ onglet Versions
const TYPE_VERSION = { nommee: ["version", "badge-ok"], ancienne: ["ancienne liste", ""], auto: ["historique", ""] };

function optionsVersions(vs, choisi, avecActuelle = true, avecAucune = false) {
  const opts = [];
  if (avecAucune) opts.push(`<option value="__aucune__" ${choisi === "__aucune__" ? "selected" : ""}>pas de comparaison</option>`);
  if (avecActuelle) opts.push(`<option value="" ${choisi === "" ? "selected" : ""}>Liste actuelle</option>`);
  const groupes = [["nommee", "Tes versions"], ["ancienne", "Anciennes listes"], ["auto", "Historique automatique"]];
  for (const [t, l] of groupes) {
    const g = vs.filter((v) => v.type === t);
    if (g.length) opts.push(`<optgroup label="${l}">${g.map((v) => `<option value="${esc(v.fichier)}" ${v.fichier === choisi ? "selected" : ""}>${esc(v.nom)}</option>`).join("")}</optgroup>`);
  }
  return opts.join("");
}

// « 6 Mountain, Sol Ring » : les noms d'une liste, les doubles comptés
function nomsComptes(noms) {
  const n = new Map();
  noms.forEach((x) => n.set(x, (n.get(x) || 0) + 1));
  return [...n].map(([x, k]) => `<li>${k > 1 ? `<span class="muet">${k}</span> ` : ""}${nc(x)}</li>`).join("");
}

// une version : son nom, sa date, sa note ; ce qui la sépare de la liste actuelle, déplié à la demande ; Comparer, et le
// reste dans « … »
function carteVersion(v, i) {
  const [lib, cls] = TYPE_VERSION[v.type];
  const date = v.type === "auto" ? "" : new Date(v.date * 1000).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) + " · ";
  return `<article class="version">
    <div class="version-tete">
      <div class="version-nom"><strong>${esc(v.nom)}</strong>${v.type === "ancienne" ? ` <span class="badge ${cls}">${lib}</span>` : ""}
        <div class="muet petit">${esc(date)}${v.total} cartes</div></div>
      <button class="btn btn-petit" data-act="comparer" data-i="${i}">${ico("comparer")}Comparer</button>
      <button type="button" class="btn-menu ecrit" data-act="menu" data-i="${i}" aria-label="Autres actions sur « ${esc(v.nom)} »">${ico("plus_de")}</button>
    </div>
    ${v.note ? `<p class="version-note petit">${esc(v.note)}</p>` : ""}
    ${v.plus.length || v.moins.length ? `<details class="version-diff petit">
      <summary><span class="ok">+${v.plus.length}</span> <span class="alerte-texte">−${v.moins.length}</span> <span class="muet">par rapport à la liste actuelle</span></summary>
      <div class="version-listes">
        ${v.plus.length ? `<div><div class="ok">En plus</div><ul>${nomsComptes(v.plus)}</ul></div>` : ""}
        ${v.moins.length ? `<div><div class="alerte-texte">En moins</div><ul>${nomsComptes(v.moins)}</ul></div>` : ""}
      </div></details>` : `<p class="muet petit version-diff">Identique à la liste actuelle</p>`}
  </article>`;
}

async function ongletVersions(el, d) {
  el.innerHTML = `<p class="chargement">Chargement des versions…</p>`;
  const vs = await api(`/api/decks/${enc(d.id)}/versions`);
  const nommees = vs.filter((v) => v.type !== "auto");
  const auto = vs.filter((v) => v.type === "auto");
  const defautB = (nommees[0] || auto[0] || {}).fichier ?? "";
  el.innerHTML = `
    <div class="form-ligne ecrit">
      <button class="btn btn-accent" id="btn-version">${ico("enregistrer")}Enregistrer une version…</button>
    </div>

    <div class="panneau cmp">
      <h3 style="margin-top:0">Comparer deux versions</h3>
      <div class="cmp-choix">
        <select class="champ" id="cmp-a" aria-label="Première version">${optionsVersions(vs, "")}</select>
        <select class="champ" id="cmp-b" aria-label="Seconde version">${optionsVersions(vs, defautB)}</select>
        <button class="btn" id="btn-cmp">${ico("comparer")}Comparer</button>
      </div>
      <div id="cmp-res"></div>
    </div>

    <h2>Versions</h2>
    ${nommees.length ? `<div class="versions">${nommees.map((v) => carteVersion(v, vs.indexOf(v))).join("")}</div>`
      : `<p class="muet">Aucune version.</p>`}

    ${auto.length ? `<details class="versions-auto" ${nommees.length ? "" : "open"}><summary>Historique (${auto.length})</summary>
      <div class="versions">${auto.map((v) => carteVersion(v, vs.indexOf(v))).join("")}</div>
    </details>` : ""}`;

  $("#btn-version").onclick = () => ouvrirModale(`
    <h2>Enregistrer une version</h2>
    <label>Nom<input class="champ" id="v-nom"></label>
    <label style="display:block;margin-top:.6rem">Note<textarea class="champ" id="v-note" rows="3"></textarea></label>
    <div class="boutons"><button class="btn btn-accent" id="ok">Enregistrer</button></div>`, (b) => {
    $("#ok", b).onclick = async () => {
      try {
        await api(`/api/decks/${enc(d.id)}/versions`, { method: "POST", body: { nom: $("#v-nom", b).value, note: $("#v-note", b).value } });
        fermerModale();
        toast("Version enregistrée.");
        ongletVersions(el, d);
      } catch (e) { erreur(e); }
    };
  });

  $("#btn-cmp").onclick = () => afficheComparaison($("#cmp-res", el), d, $("#cmp-a", el).value, $("#cmp-b", el).value);

  const agir = async (act, v) => {
    if (act === "comparer") {
      $("#cmp-a", el).value = "";
      $("#cmp-b", el).value = v.fichier;
      await afficheComparaison($("#cmp-res", el), d, "", v.fichier);
      $(".cmp", el).scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (act === "simuler") {
      etat.simA = "";
      etat.simB = v.fichier;
      location.hash = `#/deck/${enc(d.id)}/simulation`;
    } else if (act === "restaurer") {
      if (!confirm(`Restaurer « ${v.nom} » ?`)) return;
      try {
        await api(`/api/decks/${enc(d.id)}/restaurer`, { method: "POST", body: { fichier: v.fichier } });
        toast("Version restaurée.");
        location.hash = `#/deck/${enc(d.id)}/liste`;
      } catch (e) { erreur(e); }
    } else if (act === "supprimer") {
      if (!confirm(`Supprimer la version « ${v.nom} » ?`)) return;
      try {
        await api(`/api/decks/${enc(d.id)}/versions/supprimer`, { method: "POST", body: { fichier: v.fichier } });
        ongletVersions(el, d);
      } catch (e) { erreur(e); }
    }
  };
  $$(".version [data-act]", el).forEach((b) => b.addEventListener("click", () => {
    const v = vs[+b.dataset.i];
    if (b.dataset.act !== "menu") return agir(b.dataset.act, v);
    ouvrirMenu(b, [v.nom,
      ["Simuler", () => agir("simuler", v), "", "simulation"],
      ["Restaurer cette version", () => agir("restaurer", v), "", "annuler"],
      ...(v.type === "nommee" ? [null, ["Supprimer la version", () => agir("supprimer", v), "btn-danger", "corbeille"]] : [])]);
  }));
}

// deux versions côte à côte : leurs chiffres, puis ce que chacune a de plus (sur le téléphone, une liste à la fois, en
// glissant de l'une à l'autre)
async function afficheComparaison(zone, d, fa, fb) {
  zone.innerHTML = `<p class="chargement">Comparaison…</p>`;
  try {
    const c = await api(`/api/decks/${enc(d.id)}/comparer?a=${enc(fa)}&b=${enc(fb)}`);
    const comptes = (l) => { const m = new Map(); l.forEach((n) => m.set(n, (m.get(n) || 0) + 1)); return [...m]; };
    const carte = ([n, k]) => {
      const f = c.infos[n] || {};
      return `<div class="ligne cmp-carte">
        <span class="nom" data-image="${esc(f.image)}"><span class="en">${k > 1 ? `<span class="muet">${k}</span> ` : ""}${esc(f.fr || n)}</span>${f.gc ? ` <span class="badge badge-gc">GC</span>` : ""}</span>
        ${mana(f.cout)}<span class="prix ${(f.prix || 0) > BUDGET ? "cher" : ""}">${euros(f.prix)}</span></div>`;
    };
    const tuile = (v) => `<div class="cmp-tuile">
      <div class="cmp-tuile-nom">${esc(v.nom)}</div>
      <div class="chiffres"><span class="badge ${v.total === 100 ? "badge-ok" : "badge-alerte"}">${v.total} cartes</span><span class="badge">${euros(v.prix)}</span>
        <span class="badge ${v.gc.length ? "badge-gc" : ""}" title="${esc(v.gc.join(", "))}">${v.gc.length} GC</span></div></div>`;
    const memes = !c.seulement_a.length && !c.seulement_b.length;
    zone.innerHTML = `
      <div class="cmp-tuiles">${tuile(c.a)}${tuile(c.b)}</div>
      <p class="muet petit cmp-communes">${memes ? "Mêmes cartes." : `${c.communes} cartes en commun.`}</p>
      ${memes ? "" : `
        <p class="petit muet cmp-seulement">Ce que chacune a en plus :</p>
        <div class="segments segments-pages" role="tablist">${[[c.a, c.seulement_a], [c.b, c.seulement_b]].map(([v, l]) =>
          `<button type="button" role="tab"><span class="seg-lib">${esc(v.nom)}</span> <span class="sg-n">${l.length}</span></button>`).join("")}</div>
        <div class="glisse cote-a-cote">
          ${[[c.a, c.seulement_a], [c.b, c.seulement_b]].map(([v, l]) => `<div class="glisse-page">
            <h3 class="page-titre">Seulement dans « ${esc(v.nom)} » <span class="muet">(${l.length})</span></h3>
            ${l.length ? comptes(l).map(carte).join("") : `<p class="muet">Rien.</p>`}</div>`).join("")}
        </div>
        <div class="boutons ecrit"><button class="btn" id="cmp-sim">${ico("simulation")}Simuler les deux</button></div>`}`;
    if (!memes) pagesGlissees($(".glisse", zone), $$(".segments-pages button", zone));
    const b = $("#cmp-sim", zone);
    if (b) b.onclick = () => { etat.simA = fa; etat.simB = fb; location.hash = `#/deck/${enc(d.id)}/simulation`; };
  } catch (e) { zone.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; }
}

// des pages côte à côte, une à la fois : on passe de l'une à l'autre en glissant (au doigt) ou par leurs onglets.
// .cote-a-cote : sur un grand écran (hors téléphone), toutes visibles côte à côte, sans onglets.
function pagesGlissees(cadre, onglets, depart = 0) {
  const pages = [...cadre.children];
  let n = Math.min(Math.max(0, depart), pages.length - 1);
  const glisse = () => getComputedStyle(cadre).display === "flex";
  const ajuster = () => { cadre.style.height = glisse() ? pages[n].offsetHeight + "px" : ""; };
  const marquer = () => onglets.forEach((o, i) => { o.classList.toggle("actif", i === n); o.setAttribute("aria-selected", i === n); });
  const aller = (i, doux = true) => {
    n = i;
    marquer();
    ajuster();
    if (glisse()) cadre.scrollTo({ left: i * cadre.clientWidth, behavior: doux ? "smooth" : "auto" });
    cadre.dispatchEvent(new CustomEvent("page", { detail: n }));
  };
  onglets.forEach((o, i) => o.addEventListener("click", () => aller(i)));
  let minuteur;
  cadre.addEventListener("scroll", () => {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      const i = Math.round(cadre.scrollLeft / cadre.clientWidth);
      if (i !== n && pages[i]) aller(i, false);
    }, 90);
  }, { passive: true });
  const ro = new ResizeObserver(() => { if (cadre.isConnected) ajuster(); else ro.disconnect(); });
  pages.forEach((p) => ro.observe(p));
  requestAnimationFrame(() => aller(n, false));
  return { aller };
}

// ------------------------------------------------------------------ onglet Bracket
// Règles du 14 décembre 2026 (bracket.py, pages.js) : le plus grand nombre permis par bracket, de 1 à 5. L'onglet : un
// tableau (une ligne par critère, une colonne par bracket, celle du deck en orange, en rouge ce que le deck dépasse), puis
// les cartes et les combos comptées, les combos comme dans l'onglet Combos
const NOMS_BRACKETS = ["Exhibition", "Battlecruiser", "Clash", "High-Power", "Unlimited"];
const TOURS_BRACKETS = ["~9", "~8", "~7", "~5", "—"];               // tours de mise en place
const MANA_RAPIDE = ["Ancient Tomb", "Chrome Mox", "Gaea's Cradle", "Gemstone Caverns", "Grim Monolith", "Lion's Eye Diamond", "Mana Vault",
  "Mishra's Workshop", "Mox Amber", "Mox Diamond", "Mox Opal", "Serra's Sanctum"];
// les Game Changers rangés comme dans l'article du 14 décembre 2026 : seul le mana rapide a une limite, le reste sert à en parler
const CATEGORIES_GC = [
  ["Perturbation", ["Aura Shards", "Braids, Cabal Minion", "Cyclonic Rift", "Drannith Magistrate", "Farewell", "Fierce Guardianship", "Force of Will",
    "Glacial Chasm", "Grand Arbiter Augustin IV", "Humility", "Narset, Parter of Veils", "Notion Thief", "Opposition Agent", "Orcish Bowmasters",
    "Teferi's Protection", "Tergrid, God of Fright", "The Tabernacle at Pendrell Vale"]],
  ["Tuteurs", ["Crop Rotation", "Demonic Consultation", "Demonic Tutor", "Enlightened Tutor", "Entomb", "Gamble", "Gifts Ungiven", "Imperial Seal",
    "Intuition", "Mystical Tutor", "Natural Order", "Survival of the Fittest", "Tainted Pact", "Vampiric Tutor", "Worldly Tutor"]],
  ["Avantage de ressources", ["Bolas's Citadel", "Field of the Dead", "Griselbrand", "Jeska's Will", "Mana Drain", "Necropotence", "Rhystic Study",
    "Seedborn Muse", "Smothering Tithe", "Sylvan Primordial", "The One Ring"]],
  ["Mana rapide", MANA_RAPIDE],
  ["Pièces de combo", ["Ad Nauseam", "Displacer Kitten", "Thassa's Oracle", "Underworld Breach"]],
];
const LIBRE = Infinity;
const CRITERES_BRACKET = [   // [clé, libellé, limites des brackets 1 à 5]
  ["gc", "Game Changers", [0, 0, 3, 6, LIBRE]],
  ["rapides", "Mana rapide", [0, 0, 0, 3, LIBRE]],
  ["combos", "Combos à 2 cartes", [0, 0, 0, LIBRE, LIBRE]],
  ["tours", "Tours supplémentaires", [1, 1, 1, LIBRE, LIBRE]],
  ["mld", "Destruction de terrains", [0, 0, 0, 0, LIBRE]],
];
// ce que les brackets ne limitent pas mais qui fâche la table : [fonction de la carte (recherche.FONCTIONS, sans
// parenthèses), titre de sa section dans l'onglet Bracket]
const FAMILLES_TABLE = [["Terrains bloqués", "Terrains bloqués"], ["Taxe", "Taxes"], ["Pioche punie", "Pioche punie"],
  ["Verrou", "Verrous"]];
// une combo, la même dans les deux onglets : ses cartes, triées, jointes par « | »
const cleCombo = (noms) => [...noms].sort().join("|");

// prérequis, mana et étapes d'une combo de Commander Spellbook (en anglais, comme sur le site)
const detailsCombo = (c) => `
  ${c.prerequis ? `<p class="petit"><strong>Il faut :</strong> ${esc(c.prerequis)}</p>` : ""}
  ${c.prerequis2 ? `<p class="petit">${esc(c.prerequis2)}</p>` : ""}
  ${c.mana ? `<p class="petit"><strong>Mana :</strong> ${esc(c.mana)}</p>` : ""}
  <p class="petit" style="white-space:pre-wrap">${esc(c.description)}</p>
  ${c.lien ? `<a class="petit" href="${esc(c.lien)}" target="_blank" rel="noopener">Voir sur Commander Spellbook ↗</a>` : ""}`;

// les n premiers éléments, puis « Afficher les N autres » (déjà là, cachés) ; un seul de plus s'affiche directement
function premiers(elements, n, cls) {
  if (elements.length <= n + 1) return `<div class="${cls}">${elements.join("")}</div>`;
  return `<div class="${cls}">${elements.slice(0, n).join("")}</div><div class="${cls}" hidden>${elements.slice(n).join("")}</div>
    <button type="button" class="btn br-autres">Afficher les ${elements.length - n} autres</button>`;
}

async function ongletBracket(el, d, force = false) {
  el.innerHTML = `<p class="chargement">Analyse du bracket…</p>`;
  const [b, cb] = await Promise.all([api(`/api/decks/${enc(d.id)}/bracket${force ? "?force=1" : ""}`),
    api(`/api/decks/${enc(d.id)}/combos${force ? "?force=1" : ""}`).catch(() => null)]);
  const sb = b.spellbook, e = b.estime;
  const deck = new Map((d.cartes || []).map((c) => [c.nom, c]));
  // les combos à 2 cartes comptées : celles de l'onglet Combos (noms, classe, résumé en français), sinon ce qu'en dit le bracket
  const completes = new Map(((cb && cb.combos) || []).filter((c) => c.source === "spellbook" && !(c.autres || []).length)
    .map((c) => [cleCombo(c.fiches.map((f) => f.nom)), c]));
  const combos = sb && sb.combos.filter((c) => c.cartes.length <= 2).map((c) => completes.get(cleCombo(c.cartes)) || {
    source: "spellbook", resultats: c.produit, lien: c.lien, fiches: c.cartes.map((n) => {
      const f = (deck.get(n) || {}).info || {};
      return { nom: n, fr: f.fr, image: f.image, prix: f.prix, dans: true };
    }),
  }).sort((x, y) => (y.popularite || 0) - (x.popularite || 0));
  const listes = { gc: b.gc, rapides: b.gc.filter((n) => MANA_RAPIDE.includes(n)), combos: combos || [], tours: b.tours, mld: b.mld };
  const chevron = ico("suivant");
  const ici = (k) => (k + 1 === e ? "br-ici" : "");
  const lignes = CRITERES_BRACKET.map(([cle, libelle, limites]) => {
    const n = cle === "combos" && !combos ? null : listes[cle].length;        // Spellbook ne répond pas : on ne sait pas
    return `<tr><th>${libelle}</th><td class="br-deck${n ? "" : " muet"}">${n ?? "?"}</td>${limites.map((x, k) =>
      `<td class="${ici(k)}">${x === LIBRE ? "libre" : x}</td>`).join("")}</tr>`;
  });
  // les cartes comptées, ce qui empêche le deck de descendre d'un bracket d'abord
  const bloque = ([cle, , limites]) => (e > 1 && listes[cle].length > limites[e - 2] ? 1 : 0);
  const image = (n) => {
    const c = deck.get(n);
    return `<button type="button" class="br-carte" data-nom="${esc(n)}" aria-label="${esc(c ? nomAffiche(c) : n)}">${imageCarte((c && c.info) || { nom: n }, "", "", 120)}</button>`;
  };
  const sections = CRITERES_BRACKET.filter(([cle]) => listes[cle].length).sort((x, y) => bloque(y) - bloque(x)).map(([cle, libelle]) =>
    `<h3 class="br-sous">${libelle}</h3>${cle === "combos" ? premiers(combos.map((c) => ligneCombo(c)), 3, "combos") : premiers(listes[cle].map(image), 6, "br-cartes")}`);
  // ce qui fâche la table sans limite de bracket (le stax), d'après les fonctions des cartes ; une carte comptée plus haut
  // (tour supplémentaire, destruction de terrains) n'est pas répétée, et un planeswalker ne bloque les terrains que par
  // son ultime : il n'y est pas
  const deja = new Set([...b.tours, ...b.mld]);
  for (const [fn, titre] of FAMILLES_TABLE) {
    const noms = [...new Set((d.cartes || []).filter((c) => c.cat !== "Maybeboard" && !deja.has(c.nom) && (c.fonctions_detail || []).includes(fn)
      && !(fn === "Terrains bloqués" && /\bPlaneswalker\b/.test(c.info.type || ""))).map((c) => c.nom))];
    if (noms.length) sections.push(`<h3 class="br-sous">${titre}</h3>${premiers(noms.map(image), 6, "br-cartes")}`);
  }
  const dansDeck = new Set(b.gc);
  // la liste officielle par catégorie ; un Game Changer entré depuis l'article tombe dans « Autres »
  const rangees = CATEGORIES_GC.map(([nom, cartes]) => [nom, b.gc_liste.filter((n) => cartes.includes(n.split(" // ")[0]))]);
  const autres = b.gc_liste.filter((n) => !rangees.some(([, l]) => l.includes(n)));
  if (autres.length) rangees.push(["Autres", autres]);
  const badge = (n) => `<span class="badge nc ${dansDeck.has(n) ? "badge-gc" : ""}" data-apercu="${esc(n)}">${esc(n)}</span>`;
  el.innerHTML = `<div class="br">
    <div class="br-titre"><span class="gros-chiffre">${e ? `Bracket ${e}${e < 5 ? ` <small>au minimum</small>` : ""}` : "Deck illégal"}</span>${e ? `<span class="muet">${NOMS_BRACKETS[e - 1]}</span>` : ""}</div>
    ${e ? "" : `<p class="erreur">${b.raisons.map(esc).join(" · ")}</p>`}
    <div class="br-cadre"><table class="br-table">
      <colgroup><col class="br-c-lib"><col class="br-c-deck"><col><col><col><col><col></colgroup>
      <thead><tr><th></th><th class="br-deck">Deck</th>${NOMS_BRACKETS.map((nom, k) => `<th class="${ici(k)}">${k + 1}<span class="br-nom">${nom}</span></th>`).join("")}</tr></thead>
      <tbody><tr class="br-muet"><th>Tours de mise en place</th><td class="br-deck"></td>${TOURS_BRACKETS.map((x, k) => `<td class="${ici(k)}">${x}</td>`).join("")}</tr>${lignes.join("")}</tbody>
    </table></div>
    ${sections.join("")}
    <div class="br-sb"><span class="muet">${sb ? `Commander Spellbook : ${sb.bracket ? `bracket ${sb.bracket}` : esc(sb.libelle)}` : "Commander Spellbook ne répond pas"}</span>
      <button class="btn btn-petit ecrit" id="btn-recalc">Recalculer</button></div>
    <details class="br-plus"><summary>${chevron}Liste des Game Changers (${b.gc_liste.length})</summary>
      ${rangees.filter(([, l]) => l.length).map(([nom, l]) => `<h3 class="br-sous">${nom} (${l.length})</h3><p>${l.map(badge).join(" ")}</p>
        ${nom === "Mana rapide" ? `<p class="petit muet">Sol Ring est permis partout.</p>` : ""}`).join("")}
    </details></div>`;
  $("#btn-recalc").onclick = () => ongletBracket(el, d, true);
  $$(".br-autres", el).forEach((x) => (x.onclick = () => { x.previousElementSibling.hidden = false; x.remove(); }));
  $$(".br-carte, .br .cc[data-nom]", el).forEach((x) => (x.onclick = () => { cacherApercu(); ouvrirCarte(deck.get(x.dataset.nom)); }));
}

// ------------------------------------------------------------------ onglet Combos : le deck, ou une carte
// Sources : MTGPics (la base de combos de Magic-Ville, site jumeau sans Cloudflare), Commander Spellbook (base ouverte)
// et Claude (synergies du deck, à la demande).
const sepMilliers = (n) => (n == null ? "—" : Number(n).toLocaleString("fr-FR"));
const SOURCES = { mtgpics: "MTGPics", spellbook: "Spellbook", claude: "Claude" };

function nomCombo(f, page = false) {
  const leg = `${f.fr && f.fr !== f.nom ? f.nom + " · " : ""}${f.prix != null ? euros(f.prix) : "prix inconnu"}${f.dans ? " · dans le deck" : ""}`;
  const lien = lienCarte(f.nom);
  return lien ? `<a class="cc lien-carte ${page ? "vers-page" : ""} ${f.dans ? "cc-dans" : ""}" href="${esc(lien)}" data-nom="${esc(f.nom)}" data-image="${esc(f.image)}" data-legende="${esc(leg)}"
    ${(f.prix || 0) > BUDGET ? 'data-cher="1"' : ""}>${esc(f.fr || f.nom)}</a>`
    : `<button type="button" class="cc ${f.dans ? "cc-dans" : ""}" data-nom="${esc(f.nom)}" data-image="${esc(f.image)}" data-legende="${esc(leg)}"
    ${(f.prix || 0) > BUDGET ? 'data-cher="1"' : ""}>${esc(f.fr || f.nom)}</button>`;
}

function ligneCombo(c, carte = null, avecDeck = true) {
  const fiches = carte ? c.fiches.filter((f) => f.nom !== carte) : c.fiches;      // vue carte : seulement les autres cartes
  const info = c.source === "claude" ? "★".repeat(c.force || 1)
    : c.popularite ? (c.source === "mtgpics" ? `Top 8 : ${c.popularite}` : `${sepMilliers(c.popularite)} decks`) : "";
  const manque = carte && avecDeck ? fiches.filter((f) => !f.dans) : [];
  const etapes = c.description ? c.description.split("\n").filter((l) => l.trim()) : [];
  const details = c.explication || etapes.length || (c.resultats || []).length;
  const lien = c.lien ? `<a class="petit" href="${esc(c.lien)}" target="_blank" rel="noopener">Voir sur ${SOURCES[c.source]} ↗</a>` : "";
  let etatCarte = "";
  if (carte && avecDeck) {
    if (!manque.length) etatCarte = `<span class="ok">✓ tout est dans le deck</span>`;
    else {
      const maybe = manque.length === 1 ? ((c.maybe || []).includes(manque[0].nom) ? ` <span class="badge">au Maybeboard</span>`
        : ` <button type="button" class="btn btn-petit ecrit" data-maybe="${esc(manque[0].nom)}">${ico("maybe")}Maybeboard</button>`) : "";
      etatCarte = `Pas dans le deck : ${manque.map((f) => `${nc(f.nom, f.fr || f.nom)} <span class="${(f.prix || 0) > BUDGET ? "cher" : "muet"}">${euros(f.prix)}</span>`).join(" · ")}${maybe}`;
    }
  }
  const images = c.fiches.filter((f) => f.image).slice(0, 4);
  return `<article class="combo" data-combo="${esc(cleCombo(c.fiches.map((f) => f.nom)))}">
    <div class="combo-images" aria-hidden="true">${images.map((f) => `<img src="${esc(f.image)}" alt="" loading="lazy">`).join("")}</div>
    <div class="combo-corps">
    <div class="combo-haut">${c.classe_lib ? `<span class="classe classe-${esc(c.classe)}">${esc(c.classe_lib)}</span>` : ""}
      <span class="combo-source">${SOURCES[c.source]}${info ? ` · ${info}` : ""}</span></div>
    <div class="combo-cartes">${fiches.map((f) => nomCombo(f, !avecDeck || (carte && routeHash().startsWith("#/carte/")) || (PARTAGE && PARTAGE.page === "carte"))).join(`<span class="plus">+</span>`)}${(c.autres || []).map((t) =>
      `<span class="plus">+</span><span class="cc-autre" title="N'importe quelle carte de ce genre">${esc(t)}</span>`).join("")}</div>
    ${etatCarte ? `<div class="combo-manque petit">${etatCarte}</div>` : ""}
    ${details ? `<details class="combo-details"><summary>${esc(c.titre || (c.resultats || []).join(" · ") || "Comment ça marche")}</summary>
        ${c.explication ? `<p class="petit">${esc(c.explication)}</p>` : ""}
        ${c.prerequis ? `<p class="petit"><strong>Il faut :</strong> ${esc(c.prerequis)}</p>` : ""}
        ${etapes.length ? `<ol class="etapes petit">${etapes.map((l) => `<li>${esc(l)}</li>`).join("")}</ol>` : ""}
        ${lien}</details>` : lien ? `<div class="combo-lien">${lien}</div>` : ""}
    </div>
  </article>`;
}

// ---- vue « le deck » : les combos présentes (r : une réponse déjà là, la vue se refait sans repasser par « Combos du deck… »)
async function vueCombosDeck(zone, d, r = null) {
  if (!r) {
    zone.innerHTML = `<p class="chargement">Combos du deck…</p>`;
    try { r = await api(`/api/decks/${enc(d.id)}/combos`); }
    catch (e) { zone.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; }
  }
  if (TELEPHONE && TELEPHONE.pc && !r.mtgpics) {     // un PC d'avant 2.5.1 : la vue d'ici, avec où en sont MTGPics et Claude
    const [m, s] = await Promise.all([api(`/api/decks/${enc(d.id)}/mtgpics`).catch(() => null),
      api(`/api/decks/${enc(d.id)}/synergies`).catch(() => null)]);
    r = { ...r, mtgpics: m || r.mtgpics, synergies: s || r.synergies };
  }
  if (!zone.isConnected) return;
  zone.innerHTML = `
    <p><strong>${r.combos.length ? `${r.combos.length} combo${r.combos.length > 1 ? "s" : ""} dans le deck` : "Aucune combo connue dans le deck"}</strong></p>
    ${r.erreur ? `<p class="erreur petit">Commander Spellbook ne répond pas : ${esc(r.erreur)}</p>` : ""}
    ${r.combos.length ? `<div class="combos">${r.combos.map((c) => ligneCombo(c)).join("")}</div>` : ""}
    <div class="cb-sources">
      <div id="cb-mtgpics" class="petit ligne-outil"></div>
      <div id="cb-claude" class="petit ligne-outil"></div>
    </div>`;
  rendreMtgpics($("#cb-mtgpics", zone), d, r.mtgpics, (x) => vueCombosDeck(zone, d, x));
  rendreClaude($("#cb-claude", zone), d, r.synergies, () => vueCombosDeck(zone, d));
}

// une source de combos, en bas de l'onglet : son nom et son état, puis son bouton
const ligneSource = (nom, etat, bouton = "") => `<div class="source-texte"><strong>${nom}</strong><span class="muet">${etat}</span></div>${bouton}`;

// l'appli sans l'Atelier d'un PC : MTGPics et les synergies se lancent sur le PC (data-pc). Avec lui, comme sur le PC.
const sansPc = () => !!TELEPHONE && !TELEPHONE.pc;

// Combos MTGPics : lues toutes seules, carte par carte, dès qu'une carte entre dans un deck (par le serveur, pour tous
// les joueurs ; sans compte, par l'Atelier du PC), et gardées 30 jours. Tant qu'il en reste, la vue se complète seule.
// Une carte attendue : le serveur la lit tout de suite (quelques secondes) ; redemandée toutes les 3 s, puis toutes les 30 s
const attenteMtgpics = (n) => (n < 10 ? 3000 : 30000);
function rendreMtgpics(zone, d, st, apres) {
  if (!st) { zone.innerHTML = ""; return; }
  const reste = st.cartes - st.connues;
  const err = st.erreur ? ` · <span class="erreur">${esc(st.erreur)}</span>` : "";
  // « Lire » : un PC d'avant la 2.6.0 (il ne lit pas tout seul), ou après une erreur (tout de suite, sans attendre)
  const lire = reste && !st.actif && (!TELEPHONE || TELEPHONE.pc);
  zone.innerHTML = ligneSource("MTGPics", reste ? `${st.actif ? `<span class="pulse">●</span> ` : ""}${st.connues} / ${st.cartes} cartes lues${err}`
    : `${st.cartes} cartes lues${err}`, lire ? `<button class="btn btn-petit" id="btn-mtgpics">Lire</button>` : "");
  if (lire) $("#btn-mtgpics", zone).onclick = async () => {
    try { rendreMtgpics(zone, d, { ...(await api(`/api/decks/${enc(d.id)}/mtgpics`, { method: "POST", body: {} })), actif: true, erreur: "" }, apres); }
    catch (e) { erreur(e); }
  };
  if (!reste || !st.actif) return;
  setTimeout(async () => {
    if (!zone.isConnected) return;
    const r = await api(`/api/decks/${enc(d.id)}/combos`).catch(() => null);
    if (!zone.isConnected || !r || !r.mtgpics) return;
    if (r.mtgpics.connues !== st.connues) apres(r);
    else rendreMtgpics(zone, d, r.mtgpics, apres);
  }, 10000);
}

function rendreClaude(zone, d, st, apres) {
  st = st || {};                                     // téléphone sans PC : jamais lancé ici
  if (st.actif && sansPc()) { zone.innerHTML = ligneSource("Claude", `<span class="pulse">●</span> cherche les synergies sur le PC…`); return; }
  if (st.actif) {
    const duree = (debut) => { const m = debut ? Math.floor((Date.now() / 1000 - debut) / 60) : 0; return m >= 1 ? ` · ${m} min` : ""; };
    zone.innerHTML = ligneSource("Claude", `<span class="pulse">●</span> cherche les synergies…<span data-duree>${duree(st.debut)}</span>`);
    (async () => {
      while (zone.isConnected) {
        await attendre(3000);
        const s = await api(`/api/decks/${enc(d.id)}/synergies`).catch(() => null);
        if (s && s.actif && $("[data-duree]", zone)) $("[data-duree]", zone).textContent = duree(s.debut);
        if (s && !s.actif) {
          if (s.erreur) toast("Synergies : " + s.erreur, 6000);
          if (zone.isConnected) apres();
          return;
        }
      }
    })();
    return;
  }
  const r = st.resultat;
  zone.innerHTML = ligneSource("Claude", `${r ? `Synergies du ${new Date(r.date * 1000).toLocaleDateString("fr-FR")}${st.a_jour ? "" : " · la liste a changé"}`
      : "Synergies entre les cartes du deck"}${st.erreur ? ` · <span class="erreur">${esc(st.erreur)}</span>` : ""}`,
    `<button class="btn btn-petit" id="btn-claude" ${TELEPHONE ? 'data-pc="synergies"' : ""}>${ico("discussion")}${r ? "Relancer" : "Chercher"}</button>`);
  $("#btn-claude", zone).onclick = async () => {
    try { rendreClaude(zone, d, await api(`/api/decks/${enc(d.id)}/synergies`, { method: "POST", body: {} }), apres); }
    catch (e) { erreur(e); }
  };
}

// ---- vue « une carte » : les autres cartes qui combotent avec elle
// le choix de la carte : un champ qui propose les cartes du deck (comme le champ Fonctions de la recherche, avec les
// lignes de carte du champ du haut) ; Entrée sur un nom hors du deck le cherche partout
async function vueCombosCarte(zone, d, carte = null) {
  const cartes = [...new Map(d.cartes.filter((c) => c.cat !== "Maybeboard").map((c) => [c.nom, c])).values()]
    .map((c) => ({ nom: c.nom, aff: c.info.fr || c.nom, cout: c.info.cout || "", type: c.info.type || "", image: c.info.image || "" }))
    .sort((a, b) => a.aff.localeCompare(b.aff, "fr"));
  const affiche = (nom) => (cartes.find((c) => c.nom === nom) || { aff: nom }).aff;
  zone.innerHTML = `<div class="cb-carte">
    <div class="barre-outils">
      <div class="fn-champ" style="flex:1;min-width:220px">
        <input class="champ" id="cb-carte" type="search" placeholder="Choisis une carte du deck…" value="${carte ? esc(affiche(carte)) : ""}" autocomplete="off"
          aria-label="Carte du deck" role="combobox" aria-expanded="false" aria-controls="cb-cartes" aria-autocomplete="list">
        <div id="cb-cartes" class="fn-liste" role="listbox" hidden></div>
      </div>
      <label class="petit"><input type="checkbox" id="cb-couleurs" ${PREF.get("combos-couleurs", "1") === "1" ? "checked" : ""}> Dans les couleurs du deck</label>
    </div>
    <div id="cb-src" class="petit"></div>
    <div id="cb-liste"></div></div>`;
  const champ = $("#cb-carte", zone), coul = $("#cb-couleurs", zone), liste = $("#cb-liste", zone), src = $("#cb-src", zone);
  let courante = carte;

  const afficher = async (force = false, discret = false, n = 0) => {
    if (!courante) return;
    const nom = courante;
    if (!discret) {
      src.innerHTML = "";
      liste.innerHTML = `<p class="chargement">Combos de ${esc(affiche(nom))}…</p>`;
    }
    let r;
    try { r = await api(`/api/decks/${enc(d.id)}/combos/carte?nom=${enc(nom)}&couleurs=${coul.checked ? 1 : 0}${force ? "&force=1" : ""}`); }
    catch (e) { if (!discret) liste.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; }
    if (nom !== courante || !zone.isConnected) return;
    const m = r.mtgpics;
    src.innerHTML = m && m.attente ? `<span class="muet"><span class="pulse">●</span> MTGPics : lecture en cours</span>`
      : m ? `<span class="muet">MTGPics${m.ref === null ? " : carte introuvable"
        : `${m.lues < m.pages ? ` · les ${m.lues * 20} plus fortes` : ""} · ${new Date((m.lu || m.date) * 1000).toLocaleDateString("fr-FR")}`}</span>
      <button class="btn btn-petit btn-discret" data-actualiser>Actualiser</button>` : "";
    if (m && m.attente) setTimeout(() => { if (courante === nom && zone.isConnected) afficher(true, true, n + 1); }, attenteMtgpics(n));
    const faisables = r.combos.filter((c) => !c.manque.length).length;
    liste.innerHTML = (r.erreur ? `<p class="erreur petit">${esc(r.erreur)}</p>` : "") + (r.combos.length ? `
      <p class="petit"><strong>${r.combos.length} combo${r.combos.length > 1 ? "s" : ""} avec ${esc(affiche(nom))}</strong>${faisables ? ` · ${faisables} déjà faisable${faisables > 1 ? "s" : ""} avec le deck` : ""}</p>
      <div class="combos">${r.combos.map((c) => ligneCombo(c, nom)).join("")}</div>`
      : `<p class="muet">Aucune combo connue avec ${esc(affiche(nom))}${coul.checked ? " dans les couleurs du deck" : ""}.</p>`);
  };

  const choisir = (nom) => {
    courante = nom;
    remplacerRoute(`#/deck/${enc(d.id)}/combos/${enc(nom)}`);
    champ.value = affiche(nom);
    afficher();
  };
  zone.choisir = choisir;

  const boite = $("#cb-cartes", zone);
  let trouvees = [], actif = 0;
  const ligne = (c, i) => `<button type="button" class="aller-item aller-carte ${i === actif ? "choisi" : ""}" data-i="${i}" role="option"
      data-image="${esc(c.image)}" data-legende="${esc(c.aff)}">
      <span class="aller-cout">${mana(c.cout)}</span>
      <span class="aller-nom">${esc(c.aff)}${c.aff !== c.nom ? ` <span class="aller-vo">${esc(c.nom)}</span>` : ""}</span>
      <span class="aller-cmd">${esc(c.type)}</span>
    </button>`;
  const ouvrir = (tout = false) => {                             // au clic : tout le deck ; en tapant : ce qui correspond
    const q = tout ? "" : sansAccent(champ.value.trim());
    trouvees = cartes.filter((c) => !q || sansAccent(c.aff).includes(q) || sansAccent(c.nom).includes(q));
    if (q) trouvees.sort((a, b) => (sansAccent(b.aff).startsWith(q) || sansAccent(b.nom).startsWith(q))
      - (sansAccent(a.aff).startsWith(q) || sansAccent(a.nom).startsWith(q)));
    actif = 0;
    boite.innerHTML = trouvees.length ? trouvees.map(ligne).join("") : `<div class="aller-vide muet petit">Aucune carte du deck.</div>`;
    boite.hidden = false;
    boite.scrollTop = 0;
    champ.setAttribute("aria-expanded", "true");
  };
  const fermer = () => { boite.hidden = true; champ.setAttribute("aria-expanded", "false"); };
  const marque = () => $$(".aller-item", boite).forEach((el, i) => el.classList.toggle("choisi", i === actif));
  const prendre = (c) => { fermer(); champ.blur(); choisir(c.nom); };
  const horsDeck = async () => {                                 // une carte hors du deck : la recherche habituelle
    const q = champ.value.trim();
    if (!q) return;
    const res = await api("/api/chercher?q=" + enc(q)).catch(() => []);
    if (res[0]) { fermer(); champ.blur(); choisir(res[0].nom); } else toast("Carte introuvable.");
  };
  champ.addEventListener("focus", () => { champ.select(); ouvrir(true); });
  champ.addEventListener("input", () => ouvrir());
  champ.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (boite.hidden) return ouvrir(true);
      if (!trouvees.length) return;
      actif = (actif + (ev.key === "ArrowDown" ? 1 : -1) + trouvees.length) % trouvees.length;
      marque();
      $$(".aller-item", boite)[actif].scrollIntoView({ block: "nearest" });
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      if (!boite.hidden && trouvees[actif]) prendre(trouvees[actif]); else horsDeck();
    } else if (ev.key === "Escape") { fermer(); champ.blur(); }
  });
  boite.addEventListener("mousedown", (ev) => { if (ev.target.closest(".aller-item")) ev.preventDefault(); });
  boite.addEventListener("mousemove", (ev) => {
    const b = ev.target.closest(".aller-item");
    if (b && +b.dataset.i !== actif) { actif = +b.dataset.i; marque(); }
  });
  boite.addEventListener("click", (ev) => { const b = ev.target.closest(".aller-item"); if (b) prendre(trouvees[+b.dataset.i]); });
  champ.addEventListener("blur", () => setTimeout(() => {         // on sort du champ : la liste se ferme, la carte affichée revient
    fermer();
    if (courante) champ.value = affiche(courante);
  }, 150));
  coul.onchange = () => { PREF.set("combos-couleurs", coul.checked ? "1" : "0"); afficher(); };
  src.addEventListener("click", (ev) => { if (ev.target.closest("[data-actualiser]")) afficher(true); });
  if (carte) choisir(carte);
}

async function ongletCombos(el, d, carte = null) {
  el.innerHTML = `
    <div class="cb-tete">
      <div class="segments ecrit" role="group">
        <button type="button" data-vue="deck">${ico("liste")}Le deck</button>
        <button type="button" data-vue="carte">${ico("cartes")}Une carte</button>
      </div>
      <a class="btn btn-accent cb-sugg" href="#/deck/${enc(d.id)}/suggestions/combos">${ico("chercher")}Trouver d'autres combos</a>
    </div>
    <div id="cb-vue"></div>`;
  if (PARTAGE) carte = null;                     // page partagée : les combos du deck seulement
  const zone = $("#cb-vue", el);
  const montrer = (v, nom = null) => {
    $$("[data-vue]", el).forEach((b) => { b.classList.toggle("actif", b.dataset.vue === v); b.setAttribute("aria-pressed", b.dataset.vue === v); });
    zone.choisir = null;
    if (v === "deck") { remplacerRoute(`#/deck/${enc(d.id)}/combos`); vueCombosDeck(zone, d); }
    else vueCombosCarte(zone, d, nom);
  };
  $$("[data-vue]", el).forEach((b) => (b.onclick = () => montrer(b.dataset.vue)));
  el.addEventListener("click", async (ev) => {
    const n = ev.target.closest(".cc[data-nom]");
    if (n) {                                                   // un nom de carte : ses combos
      cacherApercu();
      if (PARTAGE) { const c = d.cartes.find((x) => x.nom === n.dataset.nom); if (c) ouvrirCarte(c); return; }
      if (zone.choisir) zone.choisir(n.dataset.nom); else montrer("carte", n.dataset.nom);
      scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + scrollY - 80) });
      return;
    }
    const b = ev.target.closest("[data-maybe]");
    if (!b) return;
    b.disabled = true;
    try {
      const nd = await api(`/api/decks/${enc(d.id)}/modifier`, { method: "POST", body: { op: "ajouter", nom: b.dataset.maybe, tags: ["Maybeboard"], n: 1 } });
      etat.deck = nd;
      b.outerHTML = `<span class="badge badge-ok">✓ Maybeboard</span>`;
    } catch (e) { erreur(e); b.disabled = false; }
  });
  montrer(carte ? "carte" : "deck", carte);
}
// ------------------------------------------------------------------ onglet Simulation
const LIB_STAT = {
  cmd_mort: "commandant tué", cmd_sauve: "commandant sauvé", star_detruite: "carte clé détruite", rase_subi: "rase-boards subis",
  cimetiere_exile: "cimetière exilé", contre_subi: "sorts contrés", je_contre: "sorts que tu contres", greven_pioche: "cartes piochées par Greven",
  pioche_clamp: "cartes piochées par le Crâne", salves: "salves", defausse_fin: "cartes défaussées en fin de tour",
};
const LIB_SOURCE = {
  combat: "combat", entree: "à l'arrivée des créatures", effet: "effets", fling: "Fling / Thud", commandant: "blessures de commandant",
  brulure: "brûlures", pandemonium: "Pandemonium", greven: "Greven", combo: "combo adverse", aristo: "aristocrates adverses",
  combat_adv: "combats entre adversaires", brulure_adv: "brûlures entre adversaires", rite_adv: "Rite (jetons donnés)",
  pandemonium_adv: "Pandemonium (créatures adverses)", aristo_adv: "aristocrates entre adversaires", drain: "drains", aube: "Dawn of the Dead",
  bitterblossom: "Bitterblossom",
};
const lib = (k, table) => table[k] || k.replace(/_/g, " ");

function ecartHtml(e) {
  if (!e) return "";
  const m = e.m * 100, ic = e.ic * 100;
  const cls = m - ic > 0 ? "signif-plus" : m + ic < 0 ? "signif-moins" : "muet";
  return `<span class="${cls}">${m >= 0 ? "+" : ""}${m.toFixed(1).replace(".", ",")} ± ${ic.toFixed(1).replace(".", ",")} pt</span>`;
}

function listeChiffres(obj, table, format) {
  const e = Object.entries(obj || {}).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  return e.length ? e.map(([k, v]) => `${esc(lib(k, table))} ${format(v)}`).join(" · ") : "—";
}

// « Tester le deck » (sans IA) : un verdict et cinq jauges de régularité (simu.regularite), sans taux de victoire, qui
// n'a de sens que si le simulateur comprend les cartes. « Affiner avec Claude » : il décrit les cartes mal lues dans
// <deck>/simulateur.json (connaissances/simulateur.md) ; ses tests montrent alors aussi les victoires.
const NIVEAU_SIM = { bon: ["solide", "ok"], juste: ["juste", "juste"], alerte: ["faible", "alerte"] };
const VERDICT_SIM = { regulier: ["Deck régulier", "bon"], a_peaufiner: ["Deck à peaufiner", "juste"], irregulier: ["Deck irrégulier", "alerte"] };
const MESURES_SIM = [["terrains4", "4 terrains au tour 4", "%"], ["couleur", "Tours où une couleur manque (2 à 6)", "%"],
  ["mulligans", "Deux mulligans ou plus", "%"], ["vides", "Tours sans rien jouer (2 à 7)", "n"], ["usage", "Mana utilisé (tours 1 à 6)", "%"],
  ["defausse", "Défausse en fin de tour", "%"], ["permanents8", "Permanents au tour 8", "n"], ["creatures8", "Créatures au tour 8", "n"],
  ["morts_moi", "Tes créatures mortes", "n"], ["tues", "Créatures adverses détruites", "n"], ["crea_adv8", "Créatures par adversaire au tour 8", "n"],
  ["commandant", "Commandant à l'heure", "%"], ["cmd_tour", "Tour du commandant", "n"], ["cmd_mort", "Commandant tué", "n"]];
const nbSim = (v) => (v == null ? "—" : v.toFixed(1).replace(".", ",").replace(/,0$/, ""));
const dateSim = (d, style = "long") => new Date(d).toLocaleString("fr-FR", { dateStyle: style, timeStyle: "short" });

function jaugeSim(i) {
  if (!i || !i.niveau) return `<span class="muet">—</span>`;
  const [mot, cls] = NIVEAU_SIM[i.niveau];
  return `<span class="jauge"><span class="jauge-piste"><span class="jauge-barre jauge-${i.niveau}" style="width:${Math.round(i.place * 100)}%"></span>`
    + `<span class="jauge-cible" style="left:70%"></span></span><span class="badge badge-${cls}">${mot}</span></span>`
    + `<span class="sim-valeur">${esc(i.valeur)}</span>`;
}

function verdictSim(reg) {
  const [mot, niv] = VERDICT_SIM[reg.verdict] || ["—", "juste"];
  return `<span class="sim-verdict sim-${niv}">${mot}</span>`;
}

function afficheRapport(zone, r) {
  const t0 = r.tables.includes("Mixte") ? "Mixte" : r.tables[0];
  const L = r.resultats[t0];
  if (!L.A.regularite) return void (zone.innerHTML = "");       // rapport d'avant les jauges (effacés au démarrage)
  const cles = r.versions.B ? ["A", "B"] : ["A"];
  const reg = Object.fromEntries(cles.map((k) => [k, L[k].regularite]));
  const deux = cles.length > 1;
  const titre = deux ? `<h2 class="sim-titre">Comparaison</h2>` : `<h2 class="sim-titre">${verdictSim(reg.A)}</h2>`;
  const entete = deux ? `<span></span>${cles.map((k) => `<span class="sim-version"><strong>${esc(r.versions[k].nom)}</strong>${verdictSim(reg[k])}</span>`).join("")}` : "";
  const lignes = reg.A.indicateurs.map((ind, i) => `<span class="sim-nom">${esc(ind.titre)}</span>`
    + cles.map((k) => `<span class="sim-cellule">${jaugeSim(reg[k].indicateurs[i])}</span>`).join("")).join("");
  const constats = cles.filter((k) => reg[k].constats.length).map((k) => `
      <div class="sim-constats">${deux ? `<h3>${esc(r.versions[k].nom)}</h3>` : ""}
        <ul>${reg[k].constats.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div>`).join("");
  const victoires = r.affine ? `
      <h3>Victoires</h3>
      <div class="defile"><table class="tableau">
        <thead><tr><th>Adversaires</th>${cles.map((k) => `<th class="num">${deux ? esc(r.versions[k].nom) : "Victoires"}</th>`).join("")}${deux ? `<th class="num">Écart</th>` : ""}</tr></thead>
        <tbody>${r.tables.map((t) => `<tr><td>${esc(t)}</td>${cles.map((k) => `<td class="num">${pct(r.resultats[t][k].victoire)}</td>`).join("")}
          ${deux ? `<td class="num">${ecartHtml(r.resultats[t].ecart)}</td>` : ""}</tr>`).join("")}</tbody>
      </table></div>` : "";
  const mesures = MESURES_SIM.map(([cle, lib, u]) => `<tr><td>${esc(lib)}</td>${cles.map((k) => {
    const v = (reg[k].mesures || {})[cle];
    return `<td class="num">${v == null ? "—" : u === "%" ? pct(v, 0) : nbSim(v)}</td>`;
  }).join("")}</tr>`).join("");
  zone.innerHTML = `
    <div class="panneau sim-resultat">
      <div class="sim-tete">${titre}
        ${r.affine ? `<span class="badge badge-gc">Avec Claude</span>` : ""}
        <span class="muet petit">${esc(dateSim(r.date))} · ${r.n.toLocaleString("fr-FR")} parties</span></div>
      <div class="sim-grille${deux ? " sim-deux" : ""}">${entete}${lignes}</div>
      ${constats ? `<h3>Ce qui cloche</h3>${constats}` : ""}
      ${victoires}
      <details class="sim-details"><summary>Détails</summary>
        <div class="defile"><table class="tableau">
          ${deux ? `<thead><tr><th></th>${cles.map((k) => `<th class="num">${esc(r.versions[k].nom)}</th>`).join("")}</tr></thead>` : ""}
          <tbody>${mesures}</tbody></table></div>
      </details>
      <div class="boutons ecrit"><button class="btn" id="rap-claude" ${TELEPHONE ? 'data-pc="claude"' : ""}>${ico("discussion")}Expliquer avec Claude</button></div>
    </div>`;
  $("#rap-claude", zone).onclick = async () => {
    await ouvrirChat(`Explique-moi le test du simulateur ${r.deck}/simulations/${zone.dataset.fichier || ""}`
      + ` (python outils/atelier/demander.py rapport) : qu'est-ce qui ressort, et que me conseilles-tu ?`);
    envoyerChat();
  };
}

async function ongletSimulation(conteneur, d, rapportInitial = null) {
  conteneur.innerHTML = "";
  const el = document.createElement("div");          // zone neuve : pas d'écouteurs en double quand on réaffiche
  conteneur.appendChild(el);
  el.innerHTML = `<p class="chargement">Chargement…</p>`;
  const [o, rapports] = await Promise.all([api(`/api/decks/${enc(d.id)}/simulation/options`), api(`/api/decks/${enc(d.id)}/simulations`)]);
  const choixA = etat.simA ?? "", choixB = etat.simB ?? "__aucune__";
  const comparer = etat.simB != null;                  // arrivé de l'onglet Versions : la comparaison est prête
  etat.simA = etat.simB = undefined;
  const cov = o.couverture;
  const partCov = cov && cov.total ? cov.comprises / cov.total : null;
  const nivCov = partCov == null ? null : partCov >= 0.9 ? "bon" : partCov >= 0.7 ? "juste" : "alerte";
  const premier = rapportInitial || rapports.find((r) => r.verdict)?.fichier;   // les rapports d'avant la refonte ne s'ouvrent plus seuls
  el.innerHTML = `
    <div class="panneau sim-lancer ecrit">
      <div class="sim-boutons">
        <button class="btn btn-accent" id="s-lancer">${ico("lancer")}Tester le deck</button>
        <button class="btn" id="s-claude" data-pc="claude">${ico("discussion")}Affiner avec Claude</button>
      </div>
      ${nivCov ? `<div class="sim-couverture"><span>Cartes comprises</span>
        <span class="jauge"><span class="jauge-piste"><span class="jauge-barre jauge-${nivCov}" style="width:${Math.max(3, Math.round(partCov * 100))}%"></span></span>
        <span class="jauge-val">${cov.comprises} / ${cov.total}</span></span>${o.affine ? `<span class="badge badge-gc">Avec Claude</span>` : ""}</div>` : ""}
      <div id="s-prog"></div>
    </div>
    <div id="s-rapport">${PARTAGE && !premier ? `<p class="muet">Aucun test.</p>` : ""}</div>
    <details class="sim-replie ecrit" id="s-comparer" ${comparer ? "open" : ""}><summary>Comparer deux versions</summary>
      <div class="grille-2">
        <label>Version A<select class="champ" id="s-a">${optionsVersions(o.versions, choixA)}</select></label>
        <label>Version B<select class="champ" id="s-b">${optionsVersions(o.versions, choixB === "__aucune__" ? null : choixB)}</select></label>
      </div>
      <div class="boutons"><button class="btn" id="s-comparer-lancer">${ico("comparer")}Comparer</button></div>
    </details>
    ${rapports.some((r) => r.fichier !== premier) ? `
    <details class="sim-replie"><summary>Tests précédents</summary>
      <div class="defile"><table class="tableau"><tbody>
      ${rapports.map((r, i) => `<tr><td class="petit">${esc(dateSim(r.date, "short"))}</td>
        <td class="petit">${esc(r.versions.A)}${r.versions.B ? ` · ${esc(r.versions.B)}` : ""}</td>
        <td>${verdictSim(r)}</td>
        <td class="num"><button class="btn btn-petit" data-rap="${i}">Ouvrir</button></td></tr>`).join("")}
      </tbody></table></div>
    </details>` : ""}`;

  const montrer = async (f) => {
    const z = $("#s-rapport", el);
    z.dataset.fichier = f;
    try { afficheRapport(z, await api(`/api/decks/${enc(d.id)}/simulations/${enc(f)}`)); }
    catch (e) { z.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; }
  };
  if (premier) await montrer(premier);

  $$("[data-rap]", el).forEach((b) => b.addEventListener("click", async () => {
    await montrer(rapports[+b.dataset.rap].fichier);
    $("#s-rapport", el).scrollIntoView({ behavior: "smooth" });
  }));
  if (PARTAGE) return;

  const lancer = async (corps) => {
    try {
      const job = await api(`/api/decks/${enc(d.id)}/simulations`, { method: "POST", body: corps });
      simEnCours = { deck: d.id, id: job.id };
      suivreSimulation(el, d, job.id, (f) => ongletSimulation(conteneur, d, f));
    } catch (e) { erreur(e); }
  };
  $("#s-lancer", el).onclick = () => lancer({ a: "", b: null, tables: ["Mixte"], n: o.test_n || 1000 });
  $("#s-comparer-lancer", el).onclick = () => {
    const a = $("#s-a", el).value, b = $("#s-b", el).value;
    if (a === b) return toast("Choisis deux versions différentes.");
    lancer({ a, b, tables: ["Mixte"], n: o.test_n || 1000 });
  };
  $("#s-claude", el).onclick = async () => {
    await ouvrirChat(`Affine le simulateur pour mon deck ${d.titre} : suis connaissances/simulateur.md (cartes mal lues,`
      + ` simulateur.json, trois essais au plus), puis explique-moi le résultat.`);
    envoyerChat();
  };
  // un test lancé avant que l'onglet ne soit redessiné (synchronisation, retour sur l'onglet) : sa progression revient
  if (simEnCours && simEnCours.deck === d.id) suivreSimulation(el, d, simEnCours.id, (f) => ongletSimulation(conteneur, d, f));
}

// le test qui tourne : l'onglet Simulation le retrouve s'il est redessiné pendant ce temps
let simEnCours = null;
async function suivreSimulation(el, d, id, fini) {
  const prog = $("#s-prog", el);
  const boutons = $$("#s-lancer, #s-comparer-lancer", el);
  boutons.forEach((b) => (b.disabled = true));
  const tour = async () => {
    if (!el.isConnected) return;                     // onglet redessiné : la nouvelle vue suit le test
    let j;
    try { j = await api("/api/jobs/" + id); }
    catch (e) {
      if (simEnCours && simEnCours.id === id) simEnCours = null;
      prog.innerHTML = `<p class="erreur">${esc(e.message)}</p>`;
      boutons.forEach((b) => (b.disabled = false));
      return;
    }
    if (j.statut === "en_cours") {
      prog.innerHTML = `<div class="barre-prog"><div style="width:${(100 * j.fait / j.total).toFixed(1)}%"></div></div>
        <div class="form-ligne" style="justify-content:space-between;margin:0"><span class="petit muet">${j.etape ? esc(j.etape) : j.reste != null ? `encore ${j.reste < 90 ? j.reste + " s" : Math.round(j.reste / 60) + " min"}` : ""}</span>
        <button class="btn btn-petit" id="s-stop">${ico("arreter")}Arrêter</button></div>`;
      $("#s-stop", prog).onclick = () => api(`/api/jobs/${id}/annuler`, { method: "POST" });
      return setTimeout(tour, 700);
    }
    if (simEnCours && simEnCours.id === id) simEnCours = null;
    if (!el.isConnected) return;
    boutons.forEach((b) => (b.disabled = false));
    if (j.statut === "erreur") { prog.innerHTML = `<p class="erreur">${esc(j.erreur)}</p>`; return; }
    if (j.statut === "annule") { prog.innerHTML = ""; return; }
    fini(j.rapport);
  };
  tour();
}

// ------------------------------------------------------------------ recherche de cartes (moteur façon Magic-Ville)
// Mêmes fenêtres et mêmes règles que le moteur de Magic-Ville ; la recherche se fait sur la base locale (recherche.py).
// Les critères vivent dans l'adresse (#/recherche?…) : précédent / suivant du navigateur, favoris, plusieurs onglets.
const RCH_DEFAUTS = { fr: "1", en: "1", tm: "1", mvx: "1", fx: "1", ex: "1", format: "commander", ordre: "couleur" };
const RCH_TYPES = [["AR", "Artefact"], ["CR", "Créature"], ["EN", "Enchantement"], ["IN", "Éphémère"],
  ["SO", "Rituel"], ["BAT", "Bataille"], ["PL", "Planeswalker"], ["LA", "Terrain"]];
const RCH_SPE = [["", "Cartes spéciales"], ["colorless", "Symbole de mana incolore"], ["split", "Cartes doubles"], ["flip", "Cartes à inversion"],
  ["dfc", "Cartes recto-verso"], ["adv", "Cartes aventures"], ["hyb", "Coût de mana hybride"], ["phy", "Coût de mana phyrexian"],
  ["time", "Cartes décalées dans le temps"], ["historic", "Cartes « historiques »"], ["X", "Cartes avec X dans le coût de mana"]];
const RCH_SPT = [["", "Types spéciaux"], ["TR", "Clan (tribal)"], ["TK", "Jeton"], ["DUN", "Donjon"], ["PN", "Plan"], ["SC", "Machination"],
  ["CH", "Personnage (Vanguard)"], ["HE", "Héros"], ["CO", "Conspiration"]];
const RCH_FORMATS = [["commander", "Commander multi"], ["duel", "Commander 1 contre 1"], ["modern", "Modern"], ["pioneer", "Pioneer"],
  ["standard", "Standard"], ["vintage", "Vintage"], ["legacy", "Legacy"], ["premodern", "Premodern"], ["pauper", "Pauper"],
  ["historic", "Historic"], ["alchemy", "Alchemy"]];
const RCH_RARETES = [["M", "Mythique"], ["R", "Rare"], ["U", "Inhabituelle"], ["C", "Commune"]];
const RCH_TRIS = [["couleur", "Couleur"], ["nom", "Nom VO"], ["nomfr", "Nom VF"], ["type", "Type"], ["cout", "Coût"], ["prix", "Prix"],
  ["pop", "Popularité"], ["date", "Nouveautés"]];
const RCH_TRI_DESC = { date: true };                 // sens naturel : les plus récentes d'abord
const RCH_TRI_DECK = [["pertinence", "Pertinence"]];   // avec un deck lié : son thème, puis la popularité (suggestions.py)
// fonctions proposées d'un clic ; les autres (4 600 étiquettes de Scryfall Tagger) se cherchent dans le champ
const FN_RAPIDES = ["ramp", "pioche", "tuteur", "spot", "balayage", "contresort", "recursion", "reanimation", "sacrifice", "mort",
  "jetons", "celerite", "burn", "defausse", "wheel", "protection", "blink"];
const RCH_GC = [["", "Game Changers : indifférent"], ["sans", "Sans Game Changer"], ["seul", "Game Changers seulement"]];
const RCH_COL = [["", "Collection : indifférent"], ["1", "Dans ma collection"], ["cl", "Dans mes classeurs"], ["0", "Pas dans ma collection"]];
const RCH_CMD = [["", "Commandant : indifférent"], ["peut", "Peut être commandant"], ["duo", "Partenaires et Historiques (deux commandants)"]];
// parmi les cartes les plus jouées en Commander (classement EDHREC)
const RCH_TOP = [["", "Popularité : indifférent"], ["1000", "Les 1 000 plus jouées"], ["10000", "Les 10 000 plus jouées"]];
const rch = { crit: null, deck: null, res: null, editions: null, fonctions: null, ouvert: true, numero: 0 };

const lettresWUBRG = (s, permis = "WUBRG") => [...permis].filter((k) => (s || "").includes(k)).join("");

function critDepuis(params) {
  const c = { ...RCH_DEFAUTS };
  for (const [k, v] of params) c[k] = v;
  // critères retirés du formulaire (anciennes adresses) ; « seules » est devenu la règle : aucune autre couleur que celles choisies
  for (const k of ["doit", "peut", "mult", "img", "versions", "fun", "cout", "un", "seules"]) delete c[k];
  if (c.cm === "2") c.oblig = lettresWUBRG(c.coul);       // ancienne case « Toutes » : chaque couleur choisie est obligatoire
  delete c.cm;
  return c;
}

function critVersHash(c) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(c)) {
    if (v == null || k.startsWith("_")) continue;
    if ((RCH_DEFAUTS[k] ?? "") !== v) p.set(k, v);
  }
  return p.toString();
}


// ---- fenêtres du formulaire
// couleurs : un clic = « peut » (permise), un second = « doit » (la carte doit l'avoir), un troisième = retirée ;
// l'incolore, deux états. Le mot s'écrit sous le symbole.
const ETAT_COULEUR = { actif: "peut", oblig: "doit" };
const titreCouleur = (k, etat) => (NOMS_COULEURS[k] || k)
  + (etat === "oblig" ? " : doit · cliquer pour retirer" : etat ? ` : peut${k === "C" ? "" : " · cliquer pour doit"}` : "");

function rchSymboles(groupe, valeur, lettres = "WUBRG", oblig = "") {
  return `<div class="rch-symboles" data-groupe="${groupe}" role="group">${[...lettres].map((k) => {
    const etat = (oblig || "").includes(k) && k !== "C" ? "oblig" : (valeur || "").includes(k) ? "actif" : "";
    return `<button type="button" class="rch-sym ${etat === "oblig" ? "actif oblig" : etat}" data-k="${k}" data-etat="${ETAT_COULEUR[etat] || ""}"
      aria-pressed="${!!etat}" title="${esc(titreCouleur(k, etat))}">${symbole(k)}</button>`;
  }).join("")}</div>`;
}

function marquerCouleur(b, etat) {            // etat : "" (retirée), "actif" (peut), "oblig" (doit)
  b.classList.toggle("actif", !!etat);
  b.classList.toggle("oblig", etat === "oblig");
  b.dataset.etat = ETAT_COULEUR[etat] || "";
  b.setAttribute("aria-pressed", !!etat);
  b.title = titreCouleur(b.dataset.k, etat);
}

// sous les couleurs : ce que la sélection veut dire ; la règle complète dans le pense-bête (le « ? », comme Texte)
function texteCouleurs(coul, oblig, id) {
  const doit = [...lettresWUBRG(oblig)], peut = [...lettresWUBRG(coul)].filter((k) => !doit.includes(k)), incolore = (coul || "").includes("C");
  const noms = (ks, mot, art = "") => ks.map((k) => art + NOMS_COULEURS[k]).join(", ").replace(/, ([^,]*)$/, ` ${mot} $1`);
  const maj = (t) => t[0].toUpperCase() + t.slice(1), s = (ks) => (ks.length > 1 ? "s" : "");
  if (!doit.length && !peut.length) return incolore ? "Incolores seulement" : "1 clic : peut · 2 clics : doit";
  if (doit.length) return maj(noms(doit, "et")) + (peut.length ? ` obligatoire${s(doit)}, ${noms(peut, "et")} possible${s(peut)}` : "") + ", rien d'autre";
  if (id) return `Jouables dans un deck ${peut.map((k) => NOMS_COULEURS[k]).join("-")}${incolore ? "" : ", sauf les incolores"}`;
  return `Avec ${noms(peut, "ou", "du ")}, d'autres couleurs permises, et les incolores`;
}
function majTexteCouleurs(form) {
  const z = $(".rch-explic-txt", form);
  if (!z) return;
  const b = $$('.rch-symboles[data-groupe="coul"] .rch-sym.actif', form);
  z.textContent = texteCouleurs(b.map((x) => x.dataset.k).join(""), b.filter((x) => x.classList.contains("oblig")).map((x) => x.dataset.k).join(""),
    form.elements.id.checked);
}

function rchBascules(groupe, items, valeur, unique = false) {
  return `<div class="rch-bascules" data-groupe="${groupe}" ${unique ? 'data-unique="1"' : ""} role="group">${items.map(([k, l]) => {
    const on = unique ? valeur === k : (valeur || "").includes(k);
    return `<button type="button" class="rch-bascule ${on ? "actif" : ""}" data-k="${k}" aria-pressed="${on}">${esc(l)}</button>`;
  }).join("")}</div>`;
}

const rchCase = (nom, lib, c) => `<label class="rch-case"><input type="checkbox" name="${nom}" ${c[nom] === "1" ? "checked" : ""}> ${lib}</label>`;
const rchRadio = (nom, val, lib, c) => `<label class="rch-case"><input type="radio" name="${nom}" value="${val}" ${c[nom] === val ? "checked" : ""}> ${lib}</label>`;
const rchChamp = (nom, c, attrs = "") => `<input class="champ champ-petit" name="${nom}" value="${esc(c[nom] || "")}" ${attrs}>`;
const rchSelect = (nom, items, c) => `<select class="champ champ-petit" name="${nom}">${items.map(([k, l]) =>
  `<option value="${esc(k)}" ${(c[nom] || "") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;

// formats en pastilles, rangés comme sur Magic-Ville
const RCH_FORMATS_ABR = { commander: "Multi", duel: "1vs1", modern: "Mod", pioneer: "Pio", standard: "Std", vintage: "Vin", legacy: "Leg",
  premodern: "Prem", pauper: "Pau", historic: "His", alchemy: "Alch" };
const RCH_FORMATS_RANGS = [["modern", "pioneer", "standard"], ["vintage", "legacy", "premodern", "pauper"], ["commander", "duel", "historic", "alchemy"]];

function rchFormats(valeur) {
  const nom = Object.fromEntries(RCH_FORMATS);
  return `<div class="rch-bascules rch-formats" data-groupe="format" data-unique="1" role="group">${RCH_FORMATS_RANGS.map((r) => `<div class="rch-formats-rang">${r.map((k) =>
    `<button type="button" class="rch-bascule rch-format ${valeur === k ? "actif" : ""}" data-k="${k}" aria-pressed="${valeur === k}" title="${esc(nom[k])}">${RCH_FORMATS_ABR[k]}</button>`).join("")}</div>`).join("")}</div>`;
}

// rareté : le symbole à la couleur de la rareté, comme sur Archidekt
const RCH_RARETE_COULEURS = { C: ["#7a7a7a", "#2e2e2e", "#0b0b0b"], U: ["#f1f5f8", "#a9bac4", "#56666f"], R: ["#f8e4a0", "#cfa63a", "#7a5a0c"], M: ["#ffc38a", "#e8641f", "#912707"] };

function iconeRarete(k) {
  const [a, b, z] = RCH_RARETE_COULEURS[k];
  return `<svg viewBox="0 0 24 32" width="30" height="40" aria-hidden="true"><defs><linearGradient id="rar-${k}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${z}"/></linearGradient></defs>
    <rect x="1.5" y="1.5" width="21" height="29" rx="3" fill="url(#rar-${k})" stroke="rgba(0,0,0,.55)"/>
    <rect x="4.5" y="4.5" width="15" height="23" rx="1.5" fill="none" stroke="rgba(255,255,255,.45)"/></svg>`;
}

function rchRaretes(valeur) {
  const nom = Object.fromEntries(RCH_RARETES);
  return `<div class="rch-bascules rch-raretes" data-groupe="rar" role="group">${["C", "U", "R", "M"].map((k) => {
    const on = (valeur || "").includes(k);
    return `<button type="button" class="rch-bascule rch-rar ${on ? "actif" : ""}" data-k="${k}" aria-pressed="${on}" title="${nom[k]}" aria-label="${nom[k]}">${iconeRarete(k)}</button>`;
  }).join("")}</div>`;
}

function rchNombres(titre, cle, x, c) {
  const champ = (n) => rchChamp(n, c, 'inputmode="decimal" size="3"');
  return `<section class="fen fen-nombres"><h3 class="fen-titre">${titre}</h3>
    <div class="rch-nb">
      <label>Égal à ${champ(cle)}</label>
      <label>Max ${champ(cle + "max")}</label>
      <label>Min ${champ(cle + "min")}</label>
    </div>
    <div class="rch-cases rch-centre">${rchCase(x, cle === "mv" ? "X inclus" : "* inclus", c)}${cle === "mv" ? rchCase("pair", "pair", c) + rchCase("impair", "impair", c) : ""}</div>
  </section>`;
}

// pense-bête du champ Texte (bouton « ? ») : la syntaxe de recherche._termes, les symboles, des exemples à cliquer
const PB_SYNTAXE = [
  ["pioch carte", "Tous les mots, dans n'importe quel ordre. Un bout de mot suffit : « pioch » trouve piochez, piocher, pioche."],
  ['"draw a card"', "Cette expression exacte : ces mots, dans cet ordre, espaces et ponctuation compris."],
  ["!additio", "Exclut les cartes qui contiennent ce mot ou ce bout de mot (additional, additionnel…)."],
  ['!"additional cost"', "Exclut les cartes qui contiennent cette expression."],
  ['sacrifice !"additional cost"', "Se combinent : les cartes qui parlent de sacrifier, sauf en coût additionnel."],
];
const PB_SYMBOLES = [
  ["{t}", "{T} engager"], ["{q}", "{Q} dégager"], ["{w} {u} {b} {r} {g}", "{W}{U}{B}{R}{G} blanc, bleu, noir, rouge, vert"],
  ["{c}", "{C} incolore"], ["{1} {2} {3}…", "{2} mana générique"], ["{x}", "{X} X"], ["{w/u}", "{W/U} hybride"], ["{2/w}", "{2/W} hybride à 2"],
  ["{w/p}", "{W/P} phyrexian"], ["{s}", "{S} neige"], ["{e}", "{E} énergie"],
];
const PB_EXEMPLES = [
  ['"add {c}{c}" !"add {c}{c}{c}"', "Ajoute exactement deux manas incolores (Sol Ring, Worn Powerstone)"],
  ['"add {c}{c}"', "Ajoute au moins deux manas incolores (avec Mana Vault, Thran Dynamo)"],
  ['"add {c}{c}{c}"', "Ajoute au moins trois manas incolores"],
  ['"add two mana"', "Ajoute deux manas d'une couleur au choix"],
  ['"add {r}{r}"', "Ajoute deux manas rouges"],
  ['"add {b}{r}"', "Ajoute un noir et un rouge (Rakdos Signet, Rakdos Carnarium)"],
  ['"{t}:" add', "S'engage pour produire du mana (texte anglais)"],
  ['"{t} :" ajoutez', "La même chose en français (espace avant les deux-points)"],
  ['"each opponent"', "Chaque adversaire (en français : \"chaque adversaire\")"],
  ['"enters tapped"', "Arrive engagé"],
  ['"when this creature enters"', "Quand cette créature arrive sur le champ de bataille"],
  ['"pay {e}"', "Paye de l'énergie"],
  ["treasure", "Les Trésors (\"tresor\" en français)"],
];

function penseBeteTexte(form) {
  const ligne = (code, texte, ex) => `<tr><td>${ex ? `<button type="button" class="pb-exemple" data-exemple="${esc(code)}"><code class="brut">${esc(code)}</code></button>`
    : `<code class="brut">${esc(code)}</code>`}</td><td>${esc(texte)}</td></tr>`;
  ouvrirModale(`
    <h2>Recherche texte</h2>
    <div class="pense-bete">
      <table>${PB_SYNTAXE.map(([c, t]) => ligne(c, t)).join("")}</table>
      <h3>Règles</h3>
      <ul>
        <li>Majuscules et accents ne comptent pas ; ’ et ' se valent.</li>
        <li>Les mots à trouver doivent tous être dans le même texte, anglais ou français. Une exclusion vaut pour les deux.</li>
        <li>Cases « français » et « anglais » : chercher dans une seule langue ; aucune cochée, les deux.</li>
        <li>Le texte français n'existe que pour les cartes imprimées en français : en anglais, la recherche est complète.</li>
        <li>Le champ cherche dans le texte de règles, pas dans le coût : pour le coût, c'est le champ Coût, dans Couleurs.</li>
        <li>Pas de joker (* ou %) ni de « ou » : une recherche par variante.</li>
        <li>Titre et Type suivent les mêmes règles.</li>
        <li>« sans texte » : les cartes sans texte de règles. Ctrl+Entrée dans le champ lance la recherche.</li>
      </ul>
      <h3>Symboles</h3>
      <table>${PB_SYMBOLES.map(([c, t]) => ligne(c, t)).join("")}</table>
      <p class="muet petit">Anglais : <code class="brut">{T}: Add {C}{C}.</code> Français : <code class="brut">{T} : Ajoutez {C}{C}.</code></p>
      <h3>Exemples</h3>
      <table>${PB_EXEMPLES.map(([c, t]) => ligne(c, t, true)).join("")}</table>
    </div>`,
  (b) => {
    $$("[data-exemple]", b).forEach((x) => {
      x.onclick = () => { form.elements.texte.value = x.dataset.exemple; fermerModale(); form.elements.texte.focus(); };
    });
  }, { focus: false, large: true });
}

// exemples : [peut, doit, identité, ce que ça donne] ; un clic les met dans le formulaire, comme ceux de la recherche texte
const PB_COULEURS = [["G", "", false, "Vert, vert + une autre couleur, puis les incolores"], ["", "G", false, "Vert seul"],
  ["R", "G", false, "Vert seul, puis vert-rouge"], ["BR", "W", false, "Blanc seul, blanc-noir, blanc-rouge, blanc-noir-rouge"],
  ["UC", "", true, "Jouables dans un deck bleu (la recherche lancée depuis un deck)"]];

function penseBeteCouleurs(form) {
  const syms = (ks) => [...ks].map(symbole).join("");
  const ligne = ([peut, doit, id, texte], i) => `<tr><td><button type="button" class="pb-exemple" data-i="${i}"><code class="brut">${id ? "Identité : " : ""}${
    [doit && syms(doit) + " doit", peut && syms(peut) + " peut"].filter(Boolean).join(", ")}</code></button></td><td>${esc(texte)}</td></tr>`;
  ouvrirModale(`
    <h2>Couleurs</h2>
    <div class="pense-bete">
      <table>
        <tr><td>1 clic : peut</td><td>La carte peut avoir cette couleur</td></tr>
        <tr><td>2 clics : doit</td><td>La carte doit avoir cette couleur</td></tr>
        <tr><td>3 clics</td><td>Retirée</td></tr>
      </table>
      <h3>Règles</h3>
      <ul>
        <li>Que des « peut » : au moins une de ces couleurs, d'autres couleurs permises, et les incolores, comme sur Magic-Ville.</li>
        <li>Au moins un « doit » : toutes les « doit », et rien d'autre que les couleurs choisies.</li>
        <li>« Identité de couleur » : l'identité Commander au lieu des couleurs du coût, et « peut » veut dire rien d'autre : les cartes jouables dans un deck de ces couleurs.</li>
        <li>Incolore : seul, il ne garde que les incolores.</li>
      </ul>
      <h3>Exemples</h3>
      <table>${PB_COULEURS.map(ligne).join("")}</table>
    </div>`,
  (b) => {
    $$("[data-i]", b).forEach((x) => {
      x.onclick = () => {
        const [peut, doit, id] = PB_COULEURS[x.dataset.i];
        $$('.rch-symboles[data-groupe="coul"] .rch-sym', form).forEach((s) =>
          marquerCouleur(s, doit.includes(s.dataset.k) ? "oblig" : peut.includes(s.dataset.k) ? "actif" : ""));
        form.elements.id.checked = id;
        majTexteCouleurs(form);
        fermerModale();
      };
    });
  }, { focus: false, large: true });
}

// la disposition du moteur de Magic-Ville, simplifiée : Couleurs (coût compris) | Types | Recherche texte,
// puis Valeur de mana, Force, Endurance, Rechercher, Format, Rareté ; en dessous, ce que l'Atelier ajoute, puis les éditions
function formulaireRecherche(c) {
  const d = rch.deck;
  return `<form id="moteur" class="moteur" autocomplete="off">
    <div class="mt-rang mt-haut">
      <section class="fen fen-couleurs"><h3 class="fen-titre">Couleurs</h3>
        ${rchSymboles("coul", c.coul, "WUBRGC", c.oblig)}
        <p class="rch-explic muet petit"><span class="rch-explic-txt">${esc(texteCouleurs(c.coul, c.oblig, c.id === "1"))}</span><button type="button" class="aide-q" data-act="aide-couleurs" aria-label="Pense-bête des couleurs">?</button></p>
        <div class="rch-cases ${d && d.identite ? "rch-entre" : "rch-centre"}">${rchCase("id", "Identité de couleur", c)}${d && d.identite ? `<button type="button" class="lien-discret" data-act="identite" title="Couleurs du commandant et incolores">Couleurs de ${esc(d.titre)} ${identiteHtml(d.identite)}</button>` : ""}</div>
        ${rchSelect("spe", RCH_SPE, c)}
      </section>
      <section class="fen fen-types"><h3 class="fen-titre">Types</h3>
        <div class="rch-types">${RCH_TYPES.map(([k, l]) => `<label class="rch-case"><input type="checkbox" name="types" value="${k}" ${(c.types || "").split(",").includes(k) ? "checked" : ""}> ${l}</label>`).join("")}</div>
        <div class="rch-cases rch-ligne-types">${rchRadio("tm", "1", "Au moins un", c)}${rchRadio("tm", "2", "Tous", c)}${rchSelect("spt", RCH_SPT, c)}</div>
      </section>
      <section class="fen fen-texte"><h3 class="fen-titre">Recherche texte</h3>
        <div class="rch-cases rch-centre">${rchCase("fr", "français", c)}${rchCase("en", "anglais", c)}</div>
        <label class="rch-ligne">Titre <input class="champ champ-petit" name="nom" type="search" value="${esc(c.nom || "")}"></label>
        <label class="rch-ligne">Type <input class="champ champ-petit" name="type" value="${esc(c.type || "")}" placeholder="gobelin, légendaire, equipment…"></label>
        <div class="rch-bloc rch-bloc-texte"><span class="rch-texte-tete"><span>Texte <button type="button" class="aide-q" data-act="aide-texte" aria-label="Pense-bête de la recherche texte">?</button></span> ${rchCase("vanilla", "sans texte", c)}</span>
          <textarea class="champ" name="texte" rows="2" placeholder="défaussez, &quot;chaque adversaire&quot;, !additio…">${esc(c.texte || "")}</textarea></div>
      </section>
    </div>
    <div class="mt-rang mt-milieu">
      ${rchNombres("Valeur de mana", "mv", "mvx", c)}
      ${rchNombres("Force", "f", "fx", c)}
      ${rchNombres("Endurance", "e", "ex", c)}
      <div class="mt-go">
        <button class="rch-go" type="submit">${ico("chercher")}Rechercher</button>
        <button class="lien-discret" type="button" data-act="raz">${ico("effacer")}Tout effacer</button>
      </div>
      <section class="fen fen-format"><h3 class="fen-titre">Format</h3>${rchFormats(c.format || "")}</section>
      <section class="fen fen-rarete"><h3 class="fen-titre">Rareté</h3>${rchRaretes(c.rar || "")}</section>
    </div>
    <div class="mt-rang mt-plus">
      <section class="fen fen-atelier"><h3 class="fen-titre">Prix et Commander</h3>
        <div class="rch-nombres">
          <label>Prix max ${rchChamp("prixmax", c, 'inputmode="decimal" size="4"')} €</label>
          <label>Prix min ${rchChamp("prixmin", c, 'inputmode="decimal" size="4"')} €</label>
          ${BUDGET < Infinity ? `<button type="button" class="btn btn-petit" data-act="budget">≤ ${BUDGET_TXT}</button>` : ""}
        </div>
        ${rchSelect("gc", RCH_GC, c)}
        ${rchSelect("cmd", RCH_CMD, c)}
        ${rchSelect("top", RCH_TOP, c)}
        ${PARTAGE ? "" : rchSelect("col", RCH_COL, c)}
        ${d ? rchCase("horsdeck", `Pas déjà dans ${esc(d.titre)}`, c) : ""}
      </section>
      <section class="fen fen-fonctions"><h3 class="fen-titre">Fonctions</h3>
        <div id="fn-choisies" class="puces"></div>
        <div class="fn-champ">
          <input class="champ champ-petit" id="fn-q" type="search" autocomplete="off" placeholder="Chercher une fonction…"
            aria-label="Chercher une fonction" role="combobox" aria-expanded="false" aria-controls="fn-liste" aria-autocomplete="list">
          <div id="fn-liste" class="fn-liste" role="listbox" hidden></div>
        </div>
        <div class="rch-bascules fn-rapides">${FN_RAPIDES.map((k) => `<button type="button" class="rch-bascule" data-fn="${k}">${esc(nomFn(k, true))}</button>`).join("")}</div>
      </section>
    </div>
    <section class="fen fen-editions"><h3 class="fen-titre">Éditions</h3>
      <div class="eds-tete">
        <input class="champ champ-petit" type="search" id="eds-filtre" placeholder="Chercher une édition…" aria-label="Chercher une édition">
        ${rchCase("neuves", "Nouvelles cartes uniquement", c)}
      </div>
      <div id="eds-choisies" class="puces"></div>
      <div id="eds-groupes" class="eds-groupes"><p class="muet petit">Éditions…</p></div>
    </section>
    <div class="mt-pied"><button class="lien-discret" type="button" data-act="raz">${ico("effacer")}Tout effacer</button>
      <button class="btn btn-accent" type="submit">${ico("chercher")}Rechercher</button></div>
  </form>`;
}

// ---- lire le formulaire
function lireFormulaire(form) {
  const c = {};
  const val = (n) => (form.elements[n] ? form.elements[n].value.trim() : "");
  for (const n of ["nom", "type", "texte", "mv", "mvmax", "mvmin", "f", "fmax", "fmin", "e", "emax", "emin", "prixmax", "prixmin", "spe", "spt", "gc", "cmd", "top", "col"]) c[n] = val(n);
  c.fn = (rch.fns || []).join(",");
  for (const n of ["fr", "en", "vanilla", "id", "mvx", "pair", "impair", "fx", "ex", "neuves", "horsdeck"]) {
    const el = form.elements[n];
    c[n] = el && el.checked ? "1" : "";
  }
  c.tm = (form.querySelector('input[name="tm"]:checked') || {}).value || "1";
  c.types = $$('input[name="types"]:checked', form).map((x) => x.value).join(",");
  for (const g of $$(".rch-symboles[data-groupe], .rch-bascules[data-groupe]", form)) {
    const on = $$(".actif", g).map((b) => b.dataset.k);
    c[g.dataset.groupe] = g.dataset.unique ? (on[0] || "") : on.join("");
  }
  c.oblig = $$('.rch-symboles[data-groupe="coul"] .oblig', form).map((b) => b.dataset.k).join("");
  c.eds = [...(rch.eds || [])].join(",");
  return c;
}

// ---- résumé des critères (formulaire replié)
function resumeCrit(c) {
  const r = [];
  const nb = (cle, lib) => {
    const p = [];
    if (c[cle]) p.push("= " + c[cle]);
    if (c[cle + "min"]) p.push("≥ " + c[cle + "min"]);
    if (c[cle + "max"]) p.push("≤ " + c[cle + "max"]);
    if (p.length) r.push(`${lib} ${p.join(" et ")}`);
  };
  if (c.nom) r.push(`Titre : ${c.nom}`);
  if (c.type) r.push(`Type : ${c.type}`);
  if (c.texte) r.push(`Texte : ${c.texte}`);
  if (c.vanilla === "1") r.push("Sans texte");
  if (c.coul || c.oblig) {
    const doit = [...(c.oblig || "")], peut = [...(c.coul || "")].filter((k) => !doit.includes(k));
    r.push(`Couleurs${c.id === "1" ? " (identité)" : ""} : ${[doit.length && doit.join(" ") + " doit", peut.length && peut.join(" ") + " peut"]
      .filter(Boolean).join(", ")}`);
  }
  if (c.types) r.push(c.types.split(",").map((k) => (RCH_TYPES.find((t) => t[0] === k) || [k, k])[1]).join(c.tm === "2" ? " et " : " ou "));
  if (c.spt) r.push((RCH_SPT.find((t) => t[0] === c.spt) || ["", c.spt])[1]);
  if (c.spe) r.push((RCH_SPE.find((t) => t[0] === c.spe) || ["", c.spe])[1]);
  nb("mv", "Valeur de mana"); nb("f", "Force"); nb("e", "Endurance");
  if (c.pair === "1") r.push("valeur paire");
  if (c.impair === "1") r.push("valeur impaire");
  if (c.format) r.push((RCH_FORMATS.find((f) => f[0] === c.format) || ["", c.format])[1]);
  if (c.rar) r.push([...c.rar].map((k) => (RCH_RARETES.find((x) => x[0] === k) || [k, k])[1]).join(", "));
  if (c.eds) r.push(`${c.neuves === "1" ? "Nouvelles cartes de " : "Éditions : "}${c.eds.split(",").map((e) => e.toUpperCase()).join(", ")}`);
  if (c.prixmax || c.prixmin) r.push(`Prix ${c.prixmin ? "≥ " + c.prixmin + " € " : ""}${c.prixmax ? "≤ " + c.prixmax + " €" : ""}`.trim());
  if (c.fn) {
    const fns = c.fn.split(",").filter(Boolean), oui = fns.filter((k) => !k.startsWith("-")), non = fns.filter((k) => k.startsWith("-"));
    r.push((oui.length ? "Fonctions : " + oui.map((k) => nomFn(k, true)).join(" + ") : "") + (oui.length && non.length ? ", " : "") + non.map((k) => nomFn(k, true)).join(", "));
  }
  if (c.gc) r.push((RCH_GC.find((g) => g[0] === c.gc) || ["", c.gc])[1]);
  if (c.cmd) r.push((RCH_CMD.find((g) => g[0] === c.cmd) || ["", c.cmd])[1]);
  if (c.top) r.push((RCH_TOP.find((g) => g[0] === c.top) || ["", `Les ${sepMilliers(c.top)} plus jouées`])[1]);
  if (c.col) r.push((RCH_COL.find((g) => g[0] === c.col) || ["", c.col])[1]);
  if (c.horsdeck === "1") r.push("pas déjà dans le deck");
  return r;
}

// ---- la page
async function vueRecherche(params) {
  // lien du haut : un formulaire vierge. Bouton « Chercher pour ce deck » : vierge aussi, aux couleurs du deck
  const neuve = [...params.keys()].every((k) => k === "deck");
  scrollTo(0, 0);
  const c = critDepuis(params);
  c.deck = c.deck || "";                           // pas de deck dans l'adresse : recherche sans deck
  etat.deck = null;
  let [ds, fonctions] = await Promise.all([listeDecks(), rch.fonctions ? rch.fonctions : api("/api/recherche/fonctions").catch(() => [])]);
  rch.fonctions = fonctions.length ? fonctions : null;            // vide (base pas prête) : redemandée la prochaine fois
  if (c.deck && !ds.some((d) => d.id === c.deck)) {        // deck créé dans un autre onglet : on relit la liste
    etat.decks = [];
    ds = await listeDecks();
  }
  if (c.deck && !ds.some((d) => d.id === c.deck)) c.deck = "";
  rch.deck = c.deck ? await api(`/api/decks/${enc(c.deck)}/apercu`).catch(() => null) : null;
  if (!rch.deck) c.deck = "";
  if (neuve && rch.deck && rch.deck.identite) Object.assign(c, critIdentite(rch.deck));    // nouvelle recherche pour un deck : ses couleurs
  rch.crit = c;
  rch.eds = new Set((c.eds || "").split(",").filter(Boolean));
  rch.fns = (c.fn || "").split(",").filter(Boolean);
  rch.ouvert = c.r !== "1" || rch.ouvrir === true;
  rch.ouvrir = false;
  vue.innerHTML = `
    <div class="rch-tete">
      <nav class="fil" aria-label="Fil d'Ariane"><a href="${esc(ACCUEIL_SITE)}">${esc(MES_DECKS)}</a><span aria-hidden="true">›</span>${rch.deck ? `<a href="#/deck/${enc(rch.deck.id)}">${esc(rch.deck.titre)}</a><span aria-hidden="true">›</span>` : ""}<span aria-current="page">Recherche avancée</span></nav>
      ${rch.deck || PARTAGE ? "" : `<div class="rch-deck">
        <label class="petit muet" for="rch-deck">Pour le deck</label>
        <select class="champ champ-petit" id="rch-deck">
          <option value="">— aucun —</option>
          ${[...ds].sort((a, b) => recence(b) - recence(a) || a.titre.localeCompare(b.titre)).map((d) =>
            `<option value="${esc(d.id)}">${esc(d.titre)}</option>`).join("")}
        </select>
      </div>`}
    </div>
    ${PARTAGE ? `<h1 class="rch-h1">Recherche avancée de cartes Magic</h1>` : ""}
    ${rch.deck ? `<div class="rch-bandeau ${rch.deck.art ? "" : "sans-art"}"${rch.deck.art ? ` style="background-image:url('${esc(rch.deck.art)}')"` : ""}>
      <span class="rch-bandeau-nom">${esc(rch.deck.titre)}</span>
      <span id="rch-deck-info" class="petit"></span>
      <button type="button" class="btn btn-discret btn-icone" id="rch-sans-deck" aria-label="Chercher sans deck" title="Chercher sans deck">${ico("fermer")}</button>
    </div>` : ""}
    <div id="rch-form"></div>
    <div id="rch-resultats"></div>`;
  majInfosDeck();
  const changerDeck = (id) => {
    if (id) choisirDiscussion(id);                 // chercher pour un autre deck : sa discussion suit
    const nc = { ...rch.crit, deck: id };
    if (!id) delete nc.horsdeck;
    const form = $("#moteur");
    if (form && rch.ouvert) Object.assign(nc, lireFormulaire(form), { deck: id, r: rch.crit.r, ordre: rch.crit.ordre, sens: rch.crit.sens, vue: rch.crit.vue });
    rch.ouvrir = rch.ouvert;
    location.hash = "#/recherche?" + critVersHash(nc);
  };
  if (rch.deck) $("#rch-sans-deck").onclick = () => changerDeck("");
  else if (!PARTAGE) $("#rch-deck").onchange = (ev) => changerDeck(ev.target.value);
  rendreFormulaire();
  if (c.r === "1") await lancerRecherche();
}

// page partagée : la recherche et la discussion en vitrine, grisées, avec le lien pour créer son compte
function invitation(titre, texte) {
  return `<div class="vitrine-invite panneau">
    <h2>${esc(titre)}</h2>
    <p>${esc(texte)}</p>
    ${DEUX_CHOIX()}
  </div>`;
}

function vueRechercheVitrine() {
  scrollTo(0, 0);
  etat.deck = null;
  rch.deck = null;
  rch.fonctions = (PARTAGE.api["/api/recherche/fonctions"] || []);
  rch.crit = { ...RCH_DEFAUTS };
  rch.eds = new Set();
  rch.fns = [];
  vue.innerHTML = `
    <div class="rch-tete">
      <nav class="fil" aria-label="Fil d'Ariane"><a href="${esc(ACCUEIL_SITE)}">${esc(MES_DECKS)}</a><span aria-hidden="true">›</span>${PARTAGE.deck ? `<a href="#/">${esc(PARTAGE.deck.replace(/^Deck /, ""))}</a><span aria-hidden="true">›</span>` : ""}<span aria-current="page">Recherche avancée</span></nav>
    </div>
    <div class="vitrine">
      <div class="vitrine-fond" inert aria-hidden="true">${formulaireRecherche(rch.crit)}</div>
      ${invitation("Recherche avancée", "Disponible dans l'Atelier MTG, gratuit, avec un compte.")}
    </div>`;
}

// « C'est quoi, l'Atelier MTG ? » : la page qui présente l'outil aux visiteurs d'une page partagée (bandeau et pied de page).
// L'histoire est celle de l'auteur de l'Atelier, pas forcément celle de la personne qui partage ses decks.
const AUTEUR_ATELIER = "PierreRibeaucourt";
// les captures de la page : sur le site de decks de l'auteur, pas dans le dépôt de code (on y voit des cartes et une discussion)
// la page d'accueil a sa copie des captures (PARTAGE.captures) ; ailleurs, celle de la page d'accueil
const CAPTURES_ATELIER = (PARTAGE && PARTAGE.captures) || DOMAINE_ATELIER + "a-propos/";
// les decks partagés de l'auteur : à quoi ressemble une page partagée, en vrai
const EXEMPLES_ATELIER = "https://atelier-mtg.com/decks/pierre/";
// l'Atelier en ligne (telephone.js)
const APPLI_TELEPHONE = MES_DECKS_URL;
// [capture, titre, texte] ; « Les bases » : ce qu'on attend de tout gestionnaire de decks
const MODULES_BASES = [
  ["appareils", "Vos decks sur tous vos appareils", "Création, import, affichage en liste ou visuel, taille des cartes réglable, tri par type, tag ou fonction : organisez vos cartes exactement comme vous l'entendez. Sur ordinateur ou sur téléphone, votre compte garde vos decks à jour partout."],
  ["recherche", "Recherche avancée", "Une recherche multicritère comme celle de Magic-Ville, avec en plus un filtre de prix Cardmarket et une catégorisation automatique des cartes : ramp, pioche, tuteur, removal…"],
  ["jouer", "Table de jeu", "Jouez vos decks en solo pour tester les mains de départ et les premiers tours : pioche, mulligan, jetons, marqueurs, planeswalkers, tout au clic ou au glisser."],
  ["versions", "Versions et historique", "Chaque modification est gardée. Enregistrez des versions, comparez deux listes, revenez en arrière."],
];
// « Ce qui fait la différence » : ce que les autres outils n'ont pas, du plus marquant au moins marquant
const MODULES_ATOUTS = [
  ["simulateur", "Simulateur de parties", "En un clic, simulez 1 000 parties à quatre joueurs pour tester la régularité de votre deck (mana, présence sur table, gestion, sortie du commandant). Comparez deux versions d'une même liste pour mesurer vos changements. Avec Claude, le simulateur apprend les cartes complexes, rejoue et vous détaille ses résultats."],
  ["bracket", "Bracket", "Le bracket est estimé automatiquement selon les règles officielles : Game Changers, mana rapide, combos infinies à deux cartes, tours supplémentaires… et comparé à l'estimation de Commander Spellbook."],
  ["statistiques", "Statistiques et base de mana", "Courbe de mana, types, fonctions des cartes et surtout la répartition des sources de couleur : elle compte les terrains et les cartes de ramp, et dit si chaque couleur est confortable."],
  ["suggestions", "Suggestions de cartes", "Des recommandations ciblées selon votre commandant, vos combos et votre collection. Triées par pertinence, adaptées à vos couleurs et à votre budget, avec filtres par type, coût et prix."],
  ["budget", "Prix Cardmarket et budget", "Les prix Cardmarket pour vos cartes et vos decks, avec alerte en cas de dépassement de budget. Exportez les cartes manquantes au format liste de souhaits Cardmarket en un clic pour calculer directement votre panier : celles qui dorment dans vos classeurs n'y sont pas, elles sont à prendre, pas à acheter."],
  ["combos", "Combos", "Les combos du deck sont repérées automatiquement, en croisant plusieurs sources : MTGPics (la base de Magic-Ville) et Commander Spellbook."],
  ["discussion", "Discussion avec Claude (optionnel)", "Un copilote optionnel qui a accès à tout votre Atelier (decks, stats, combos, collection). Il vous aide à faire vos cuts, explorer des synergies ou vérifier des règles complexes. Aucune clé d'API à configurer : il utilise directement votre abonnement Claude payant (Pro ou supérieur). 100% facultatif : si vous ne l'utilisez pas, ses boutons se masquent en un clic dans les options."],
];
// les questions des visiteurs (joueurs experts, débutants, non-informaticiens), repliées ; une réponse en HTML commence par « < »
const FAQ_ATELIER = [
  ["Accès et sécurité", [
    ["Faut-il installer quelque chose ?",
      "Rien du tout. L'Atelier est une application web : créez votre compte et accédez à vos decks depuis n'importe quel navigateur, sur ordinateur comme sur téléphone. Seul le module optionnel pour Claude Code s'installe sur PC Windows (en un clic, avec mises à jour automatiques)."],
    ["L'Atelier fonctionne-t-il sur Mac, Linux et mobile ?",
      "Tout à fait : le site s'ouvre dans n'importe quel navigateur moderne (ordinateur, iOS, Android) et peut s'ajouter à l'écran d'accueil de votre téléphone. Seul le module local pour Claude Code est conçu pour Windows (un script Python expérimental est disponible sur GitHub pour macOS et Linux)."],
    ["Mes données sont-elles en sécurité ?",
      "La connexion se fait par code unique envoyé par e-mail : aucun mot de passe n'est stocké ni ne peut être volé. Vos decks sont hébergés en France et tout le code source est public sous licence MIT."],
  ]],
  ["Claude", [
    ["Faut-il payer pour Claude ?",
      "Claude est facultatif : sans lui, tout le reste fonctionne, et les options permettent de masquer ses boutons. Pour s'en servir, il faut un abonnement Claude payant (Pro ou plus), car le compte gratuit ne donne pas accès à Claude Code, et un PC Windows pour le module Claude."],
    ["Pourquoi Windows affiche-t-il un avertissement sur le module Claude ?",
      "L'installeur n'est pas signé numériquement (un certificat coûte plusieurs centaines d'euros par an), d'où l'alerte de sécurité Windows au premier lancement. Le module n'écoute qu'en local (127.0.0.1) et son code source est intégralement vérifiable sur GitHub avant installation."],
    ["Que fait le module Claude ?",
      "Il garde sur votre PC une copie de vos decks, synchronisée avec votre compte, et y lance Claude Code quand vous lui écrivez depuis le site. Il se lance avec Windows, sans fenêtre : tout se fait sur atelier-mtg.com."],
    ["Va-t-il épuiser mon abonnement ?",
      "Il ne travaille que quand vous lui écrivez, ou quand vous cliquez sur un bouton qui l'appelle, comme l'analyse des synergies d'un deck ou « Affiner avec Claude » : rien ne tourne en arrière-plan. Les suggestions, les combos, le bracket, les statistiques, les fonctions des cartes et le test du simulateur ne passent pas par lui. « Compacter » résume une longue discussion pour qu'elle consomme moins."],
  ]],
  ["Votre compte et vos données", [
    ["Pourquoi un compte ?",
      "Pour retrouver vos decks sur tous vos appareils : navigateur, téléphone, PC. Il ne demande qu'une adresse e-mail, qui sert seulement à vous envoyer le code de connexion. Vos decks sont hébergés en France, et les options permettent à tout moment de les exporter ou de supprimer le compte."],
    ["Comment importer mes cartes et mes decks ?",
      "On colle une liste copiée depuis Moxfield, Archidekt ou MTG Arena. La liste d'un deck préconstruit se trouve sur ces sites. Les cartes rangées hors des decks se collent de la même façon dans un classeur de votre collection, ou s'importent depuis le fichier CSV d'une autre application."],
    ["Peut-on gérer sa collection de cartes Magic ?",
      "Oui. La Collection réunit vos classeurs, autant que vous voulez, nommés à votre façon, et les cartes de vos decks. Un exemplaire n'est qu'à un seul endroit : retiré d'un deck, il retourne dans un classeur, et « Prendre » le sort du classeur pour un deck. Dans l'onglet Achats d'un deck, ce qui est dans vos classeurs est à prendre, le reste à acheter, avec les autres decks qui ont déjà la carte."],
    ["Peut-on créer un deck Magic en ligne, depuis son téléphone ?",
      `<p><a href="${APPLI_TELEPHONE}#inscription">Créez votre compte</a> puis ajoutez l'Atelier à l'écran d'accueil de votre téléphone : l'application fonctionne même hors connexion et synchronise vos modifications dès que le réseau revient. Pour partager un deck, envoyez simplement son lien : la page s'ouvre sans compte.</p>`],
    ["Puis-je partir avec mes decks ?",
      "« Exporter mes données » (Mon compte) enregistre tout dans un fichier, et le menu « … » d'un deck copie sa liste pour Archidekt, Moxfield, MTG Arena ou MTGO."],
  ]],
  ["Magic", [
    ["Peut-on jouer en ligne contre d'autres joueurs ?",
      "L'Atelier n'est pas un client de jeu multijoueur : la table de jeu est un mode solitaire (<i>goldfish</i>) pour tester vos mains de départ, vos sorties et les premiers tours à la main."],
    ["Comment simuler des parties à quatre ?",
      "En simplifiant. Les trois adversaires sont des archétypes (aggro, contrôle, jetons, combo…). Selon des probabilités, ils posent des créatures, retirent vos menaces, rasent la table ou gagnent sur une combo, mais sans politique. Seul, le simulateur juge la régularité du deck : le mana, les cartes jouées, le board, le commandant. Il comprend une partie des cartes en lisant leur texte, et joue les autres sans leur effet, ou avec une partie seulement : c'est Claude qui lui apprend celles-là. Les taux de victoire ne s'affichent qu'ensuite, quand ils ont un sens."],
    ["Je débute, est-ce pour moi ?",
      `<p>Les statistiques comparent votre deck à un modèle type, et Claude peut expliquer une règle, une carte ou proposer des ajouts dans votre budget. Les mots de cette page :</p>
      <ul class="ap-lexique">
        <li><dfn>Ramp</dfn> : les cartes qui donnent du mana en plus, pour jouer plus gros plus tôt.</li>
        <li><dfn>Removal</dfn> : les cartes qui détruisent ou exilent une menace adverse.</li>
        <li><dfn>Tuteur</dfn> : une carte qui va chercher une carte précise dans votre bibliothèque.</li>
        <li><dfn>Combo</dfn> : des cartes qui, ensemble, gagnent la partie ou créent un effet infini.</li>
        <li><dfn>Cut</dfn> : les cartes à retirer pour revenir à 100.</li>
        <li><dfn>Bracket</dfn> : le niveau de puissance officiel d'un deck Commander, de 1 à 5, pour jouer à armes égales.</li>
        <li><dfn>Game Changers</dfn> : une liste officielle de cartes très puissantes, qui font monter le bracket.</li>
      </ul>`],
    ["La recherche comprend-elle la syntaxe Scryfall ?",
      "Elle privilégie un formulaire multicritère visuel (inspiré de Magic-Ville) où l'on coche ses critères : identité de couleur, type, texte, coût de mana, prix Cardmarket et fonction dans le deck (ramp, pioche, tuteur, removal…)."],
    ["Les règles et les combos sont-ils à jour ?",
      "La liste officielle des Game Changers est actualisée quotidiennement, et les nouvelles cartes sont ajoutées automatiquement dès leur sortie. Les combos proviennent de Commander Spellbook et de MTGPics, maintenus par leurs communautés."],
    ["Les prix tiennent-ils compte de l'état, de la langue, du port ?",
      "Les montants affichés correspondent au prix de tendance Cardmarket pour l'édition la moins chère, à titre indicatif. L'Atelier ne vend pas de cartes, mais l'onglet Achats exporte vos cartes manquantes au format <i>wishlist</i> Cardmarket en un clic."],
  ]],
];

// espaces insécables de la typographie française : « ? » ou « » » jamais seuls en début de ligne
const insecables = (t) => t.replace(/ ([?!:;»])/g, " $1").replace(/« /g, "« ");

// installation : arriver directement à la section du module Claude (#module-claude, ou l'ancienne adresse #installation)
function vueAPropos(installation = false) {
  scrollTo(0, 0);
  etat.deck = null;
  // les derniers articles : écrits dans la page par le serveur (serveur/articles.py › section_accueil), gardés tels quels
  const articles = ($("#articles", vue) || {}).outerHTML || `<section id="articles" class="ap-articles"></section>`;
  const depot = esc((PARTAGE && PARTAGE.atelier) || DEPOT_ATELIER);
  // une capture existe en sombre (<f>.webp) et en clair (<f>-clair.webp) : la page montre celle de son thème (style.css,
  // .cap-sombre / .cap-clair), et l'autre, cachée et chargée au besoin (lazy), ne se télécharge pas ; theme = false : une seule
  const capture = (f, alt, theme = true) => {
    const img = (n, classe) => `<img${classe ? ` class="${classe}"` : ""} src="${PARTAGE ? CAPTURES_ATELIER : "/a-propos/"}${n}.webp" data-f="${n}" alt="${esc(alt)}" loading="lazy">`;
    return theme ? img(f, "cap-sombre") + img(f + "-clair", "cap-clair") : img(f);
  };
  const fonction = (titre, texte) => `<div class="ap-carte"><h3>${titre}</h3><p>${texte}</p></div>`;
  // « appareils » : la même page sur ordinateur, et sur téléphone posé devant
  const modules = (liste) => liste.map(([f, titre, texte]) => `<section class="ap-module">
        <h3>${esc(titre)}</h3><p>${esc(texte)}</p>
        ${f === "recherche" && PARTAGE && PARTAGE.recherche ? `<p><a class="btn" href="${esc(PARTAGE.recherche)}">${ico("chercher")}Essayer la recherche</a></p>` : ""}
        ${f === "appareils" ? `<div class="ap-appareils">
          <figure class="ap-ecran-pc"><span class="ap-fenetre" aria-hidden="true"><i></i><i></i><i></i></span>${capture("appareils-pc", "Un deck dans l'Atelier, sur ordinateur")}</figure>
          <figure class="ap-ecran-tel">${capture("appareils-tel", "Le même deck dans l'Atelier, sur téléphone")}</figure>
        </div>` : `<figure>${capture(f, titre)}</figure>`}
      </section>`).join("");
  vue.classList.add("vue-pleine");
  vue.innerHTML = `
    <header class="ap-tete">
      <div class="ap-tete-dedans">
        <div class="ap-scene" aria-hidden="true">
          <figure class="ap-ecran e1">${capture("discussion", "")}</figure>
          <figure class="ap-ecran e2">${capture("statistiques", "")}</figure>
          <figure class="ap-ecran e3">${capture("decks", "")}</figure>
        </div>
        <div class="ap-tete-texte">
          <h1>L'Atelier <span>MTG</span></h1>
          <p class="ap-accroche">Le deck builder Commander complet&nbsp;: recherche multicritère, prix Cardmarket, combos, bracket et simulateur de parties.</p>
          <ul class="ap-puces">${["Suggestions", "Base de mana", "Combos", "Bracket", "Simulation", "Table de jeu", "Recherche avancée", "Claude"].map((x) => `<li>${x}</li>`).join("")}</ul>
          <p class="ap-cta"><a class="btn btn-accent hors-compte" href="${APPLI_TELEPHONE}#inscription" id="ap-creer">${ico("plus")}Créer un compte</a>
            <a class="btn btn-accent en-compte" href="${APPLI_TELEPHONE}#/" id="ap-mes-decks">${ico("cartes")}Mes decks</a>
            <a class="ap-voir" href="${EXEMPLES_ATELIER}">Voir à quoi ça ressemble</a></p>
          <p class="ap-mention"><b>Gratuit</b> · open source · navigateur et téléphone</p>
        </div>
      </div>
    </header>
    <article class="a-propos">
      <div class="ap-bandeau">
        <p class="ap-promesse">Gratuit, <em>open source</em>, et <em>pensé pour le Commander</em>.</p>
        <div class="ap-grille ap-piliers">
          ${fonction(`${ico("chercher")}Recherche & prix Cardmarket`, "Trouvez la carte qui manque avec une recherche multicritère à la Magic-Ville, et gardez l'œil sur son prix Cardmarket et votre budget.")}
          ${fonction(`${ico("simulation")}Simulateur, stats & bracket`, "Mesurez la régularité de votre deck sur 1 000 parties, vérifiez votre base de mana et connaissez son bracket avant de vous asseoir à la table.")}
          ${fonction(`${ico("discussion")}Copilote Claude (optionnel)`, `Faites vos cuts, explorez des synergies, vérifiez une règle : Claude travaille sur vos listes avec votre abonnement. <a href="#module-claude" id="ap-voir-module">Comment ça marche</a>`)}
        </div>
        <p>L'Atelier est un deck builder gratuit et open source, pensé pour concevoir, tester et faire évoluer vos decks Magic: The
          Gathering en Commander.</p>
      </div>

      <h2>Les bases : un constructeur de deck Magic complet</h2>
      ${modules(MODULES_BASES)}

      <h2>Ce qui fait la différence</h2>
      ${modules(MODULES_ATOUTS)}

      <h2>Et aussi</h2>
      <div class="ap-grille">
        ${fonction("Import en un collage", "Une liste copiée depuis Moxfield, Archidekt ou MTG Arena devient un deck, rangé par catégories.")}
        ${fonction("Partage simplifié", `Un lien à envoyer à votre groupe de jeu, qui s'ouvre sans compte : liste, visuel et statistiques du deck. <a href="${EXEMPLES_ATELIER}">Voir des exemples</a>`)}
      </div>

      <h2>Philosophie : ouvert et transparent</h2>
      <ul class="ap-principes">
        <li><strong>Open source et gratuit.</strong> Le code est publié sous <a href="${depot}/blob/main/LICENSE" target="_blank" rel="noopener">licence MIT</a> :
          accessible, vérifiable et modifiable par tous sur GitHub.</li>
        <li><strong>Vos decks vous appartiennent.</strong> Avec un compte, vos decks sont hébergés en France (UE), et vous pouvez à tout
          moment les exporter ou supprimer le compte. Votre adresse e-mail ne sert qu'à vous connecter.</li>
        <li><strong>L'IA est optionnelle.</strong> Tri, statistiques, suggestions, test du simulateur et jeu en solo
          fonctionnent sans aucune configuration IA.</li>
      </ul>

      <h2 id="module-claude">Le module Claude</h2>
      <p>Claude ne tourne pas chez nous : il tourne sur votre PC, avec votre abonnement. Le module fait le pont entre le
        site et Claude Code.</p>
      <div class="ap-grille ap-flux">
        ${fonction("1. Le site", "Vous écrivez à Claude sur atelier-mtg.com, dans la discussion d'un deck ou la discussion générale.")}
        ${fonction("2. Le module", "Sur votre PC, il reçoit la demande en local (127.0.0.1) et lance Claude Code dans le dossier de vos decks.")}
        ${fonction("3. Claude Code", "Il lit vos listes, calcule avec les outils de l'Atelier (prix, probabilités, simulation) et les modifie. Le module renvoie tout à votre compte : le site se met à jour.")}
      </div>
      <ul class="ap-principes">
        <li><strong>Vos decks en fichiers.</strong> Une copie synchronisée avec votre compte : un dossier par deck, sa liste
          en texte au format Archidekt, son historique. Claude Code y travaille comme dans n'importe quel dépôt.</li>
        <li><strong>Votre abonnement.</strong> Claude Code, avec un abonnement Claude Pro ou plus : c'est votre PC qui
          l'appelle, jamais nos serveurs. Rien ne tourne tant que vous ne lui écrivez pas.</li>
        <li><strong>Fermé au reste du monde.</strong> Le module n'écoute que sur 127.0.0.1 et ne répond qu'à atelier-mtg.com,
          avec un secret propre à votre PC, pour Claude, les synergies et les combos MTGPics seulement.</li>
        <li><strong>L'installer.</strong> Sous Windows, il se propose la première fois que vous demandez quelque chose à
          Claude, puis se lance avec Windows et se met à jour automatiquement. Sous macOS et Linux : depuis le dépôt, avec
          <code>python installer.py</code> (non testé).</li>
      </ul>
      <p class="ap-install-sous">Code source, sous licence MIT : <a class="ap-depot" href="${depot}" target="_blank" rel="noopener">${depot.replace("https://", "")}</a></p>

      ${articles}

      <h2>Questions fréquentes</h2>
      ${FAQ_ATELIER.map(([groupe, questions]) => `<h3 class="ap-faq-groupe">${groupe}</h3>
        ${questions.map(([q, r]) => `<details class="ap-faq"><summary>${insecables(q)}${ico("plus")}</summary>
          <div class="ap-faq-rep">${insecables(r.startsWith("<") ? r : `<p>${r}</p>`)}</div></details>`).join("")}`).join("")}

      <h2>Genèse du projet</h2>
      <p class="ap-signature">Par ${esc(AUTEUR_ATELIER)}, créateur de l'Atelier</p>
      <figure class="ap-portrait">${capture("auteur", `${AUTEUR_ATELIER}, en partie de Magic`, false)}</figure>
      <p>À l'origine, mes listes tenaient sur de simples fichiers texte que j'analysais en ligne de commande avec un LLM et
        quelques ressources théoriques (ratios de mana, moteurs de pioche, conditions de victoire).</p>
      <p>Manipuler du code brut a vite montré ses limites. Pour ajuster un <em>cut</em> ou évaluer instantanément l'impact d'une
        modification, il me fallait une vraie interface graphique qui réunisse les points forts des outils de référence :</p>
      <ul class="ap-sources">
        <li><strong>Archidekt</strong> pour la table d'essai et les tests en solitaire ;</li>
        <li><strong>Magic-Ville et Commander Spellbook</strong> pour la recherche multicritère et les combos ;</li>
        <li><strong>Cardmarket</strong> pour les cotations du jour ;</li>
        <li><strong>les règles officielles</strong> pour le contrôle direct des cartes interdites, des brackets et des Game Changers.</li>
      </ul>
      <p>J'ai donc créé l'Atelier pour réunir tout ça : une interface web rapide, sur ordinateur comme sur téléphone, pour
        construire vos decks, avec un copilote IA en option quand on veut creuser une liste.</p>
    </article>`;
  $$(".ap-tete img[data-f], .a-propos img[data-f]").forEach((img) => {
    img.onerror = () => {                       // dans l'Atelier : la capture de ce PC, sinon celle du site de l'auteur
      if (!PARTAGE && !img.dataset.enLigne) { img.dataset.enLigne = "1"; img.src = CAPTURES_ATELIER + img.dataset.f + ".webp"; }
      else if (img.classList.contains("cap-clair") && !img.dataset.sombre) { img.dataset.sombre = "1"; img.src = img.previousElementSibling.src; }  // pas encore en clair
      else img.closest("figure").remove();                           // hors ligne, ou capture introuvable : le texte suffit
    };
    if (img.closest(".ap-module")) img.onclick = () => zoomer(img);
  });
  $$("[data-copier]", vue).forEach((b) => b.onclick = async () => {
    const code = b.previousElementSibling;
    try {
      await navigator.clipboard.writeText(code.textContent);
      b.textContent = "Copié";
      setTimeout(() => { b.textContent = "Copier"; }, 1800);
    } catch (_) {                                 // presse-papiers refusé : le texte sélectionné, prêt pour Ctrl+C
      const r = document.createRange();
      r.selectNodeContents(code);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    }
  });
  // un saut, pas un défilement animé : les captures qui se chargent en chemin le feraient s'arrêter trop tôt
  const aInstallation = () => $("#module-claude").scrollIntoView();
  if ($("#ap-voir-module")) $("#ap-voir-module").onclick = (ev) => { ev.preventDefault(); aInstallation(); };   // même page : sans la redessiner
  if (installation) aInstallation();
}

// une capture en grand, par-dessus la page ; un clic ou Échap la referme
function zoomer(img) {
  const z = document.createElement("div");
  z.className = "ap-zoom";
  z.innerHTML = `<img src="${esc(img.src)}" alt="${esc(img.alt)}">`;
  const touche = (ev) => { if (ev.key === "Escape") fermer(); };
  const fermer = () => { z.remove(); removeEventListener("keydown", touche); };
  z.onclick = fermer;
  addEventListener("keydown", touche);
  document.body.append(z);
}

function critIdentite(d) {
  return { coul: lettresWUBRG(d.identite.join(""), "WUBRG") + "C", id: "1", format: "commander" };
}

function majInfosDeck() {
  const z = $("#rch-deck-info");
  if (!z) return;
  const d = rch.deck;
  z.innerHTML = d ? `${identiteHtml(d.identite)} ${d.total} / 100` : "";
}

function rendreFormulaire() {
  const z = $("#rch-form");
  const c = rch.crit;
  if (!rch.ouvert) {
    const r = resumeCrit(c);
    z.innerHTML = `<div class="moteur-resume panneau">
      <div class="puces">${r.length ? r.map((t) => `<span class="puce puce-crit">${esc(t)}</span>`).join("") : `<span class="muet petit">Toutes les cartes</span>`}</div>
      <div class="moteur-resume-actions">
        <button class="btn btn-petit" data-act="modifier">${ico("crayon")}Modifier la recherche</button>
        <button class="btn btn-petit btn-discret" data-act="nouvelle">${ico("effacer")}Nouvelle recherche</button>
      </div></div>`;
    $('[data-act="modifier"]', z).onclick = () => { rch.ouvert = true; rendreFormulaire(); $("#moteur [name=nom]").focus(); };
    $('[data-act="nouvelle"]', z).onclick = nouvelleRecherche;
    return;
  }
  z.innerHTML = formulaireRecherche(c);
  const form = $("#moteur", z);
  const go = $(".mt-go .rch-go", form), pied = $(".mt-pied", form);
  if (rch.voitGo) rch.voitGo.disconnect();
  if (go && window.IntersectionObserver) (rch.voitGo = new IntersectionObserver(([x]) => pied.classList.toggle("doublon", x.isIntersecting))).observe(go);
  form.addEventListener("submit", (ev) => { ev.preventDefault(); soumettre(form); });
  form.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ev.target.name === "texte") { ev.preventDefault(); soumettre(form); }
  });
  form.addEventListener("change", (ev) => { if (ev.target.name === "id") majTexteCouleurs(form); });
  form.addEventListener("click", (ev) => {
    const s = ev.target.closest(".rch-sym, .rch-bascule:not([data-fn])");
    if (s && s.closest('[data-groupe="coul"]')) {
      marquerCouleur(s, !s.classList.contains("actif") ? "actif" : s.classList.contains("oblig") || s.dataset.k === "C" ? "" : "oblig");
      return majTexteCouleurs(form);
    }
    if (s) {
      const g = s.closest("[data-groupe]");
      const v = !s.classList.contains("actif");
      if (g.dataset.unique) $$(".actif", g).forEach((b) => { b.classList.remove("actif"); b.setAttribute("aria-pressed", "false"); });
      s.classList.toggle("actif", v);
      s.setAttribute("aria-pressed", v);
      return;
    }
    const a = ev.target.closest("[data-act]");
    if (!a) return;
    if (a.dataset.act === "raz") return nouvelleRecherche();
    if (a.dataset.act === "aide-texte") return penseBeteTexte(form);
    if (a.dataset.act === "aide-couleurs") return penseBeteCouleurs(form);
    if (a.dataset.act === "budget") { form.elements.prixmax.value = String(BUDGET); form.elements.prixmax.focus(); return; }
    if (a.dataset.act === "identite" && rch.deck) {
      const id = critIdentite(rch.deck);
      $$('.rch-symboles[data-groupe="coul"] .rch-sym', form).forEach((b) => marquerCouleur(b, id.coul.includes(b.dataset.k) ? "actif" : ""));
      form.elements.id.checked = true;
      majTexteCouleurs(form);
      const f = $('.rch-bascules[data-groupe="format"]', form);
      $$(".rch-bascule", f).forEach((b) => { const on = b.dataset.k === "commander"; b.classList.toggle("actif", on); b.setAttribute("aria-pressed", on); });
    }
  });
  rendreEditions();
  fenetreFonctions(form);
}

function nouvelleRecherche() {
  const c = { ...RCH_DEFAUTS, deck: rch.crit.deck || "", vue: rch.crit.vue || "", ordre: rch.crit.ordre, sens: rch.crit.sens || "" };
  if (rch.deck && rch.deck.identite) Object.assign(c, critIdentite(rch.deck));
  rch.crit = c;
  rch.eds = new Set();
  rch.fns = [];
  rch.ouvert = true;
  rch.res = null;
  remplacerRoute("#/recherche?" + critVersHash(c));
  rendreFormulaire();
  $("#rch-resultats").innerHTML = "";
  $("#moteur [name=nom]").focus();
}

function soumettre(form) {
  const c = { ...lireFormulaire(form), deck: rch.crit.deck || "", ordre: rch.crit.ordre, sens: rch.crit.sens || "", vue: rch.crit.vue || "", r: "1" };
  if (!rch.deck) delete c.horsdeck;
  location.hash = "#/recherche?" + critVersHash(c);
}

// ---- fenêtre Fonctions : les étiquettes de Scryfall Tagger (fonctions traduites d'abord, puis toutes les autres)
// « a|b » : l'une ou l'autre ; « -a » : pas celle-là (le lien d'un article vers exactement les cartes qu'il compte)
function nomFn(k, court = false) {
  if (k.startsWith("-")) return "sauf " + nomFn(k.slice(1), court);
  if (k.includes("|")) return k.split("|").filter(Boolean).map((x) => nomFn(x, court)).join(" ou ");
  const nom = (rch.fnNoms && rch.fnNoms[k]) || ((rch.fonctions || []).find((f) => f.cle === k) || {}).nom || k.replace(/-/g, " ");
  return court ? nom.split(" (")[0] : nom;
}

function fenetreFonctions(form) {
  const champ = $("#fn-q", form), liste = $("#fn-liste", form);
  if (!champ) return;
  rch.fnNoms = rch.fnNoms || {};
  let items = [], actif = -1, numero = 0, minuteur;
  const rendreChoix = () => {
    $("#fn-choisies", form).innerHTML = rch.fns.map((k) => `<span class="puce puce-1"><span class="puce-nom">${esc(nomFn(k, true))}</span>
      <button type="button" data-fn-ote="${esc(k)}" aria-label="Retirer ${esc(nomFn(k, true))}">✕</button></span>`).join("");
    $$("[data-fn]", form).forEach((b) => { const on = rch.fns.includes(b.dataset.fn); b.classList.toggle("actif", on); b.setAttribute("aria-pressed", on); });
  };
  const fermer = () => { liste.hidden = true; champ.setAttribute("aria-expanded", "false"); actif = -1; };
  const marque = () => $$(".fn-item", liste).forEach((el, i) => el.classList.toggle("choisi", i === actif));
  const ajoute = (it) => {
    rch.fnNoms[it.cle] = it.nom;
    if (!rch.fns.includes(it.cle)) rch.fns.push(it.cle);
    champ.value = "";
    fermer();
    rendreChoix();
  };
  const chercher = async () => {
    const k = ++numero;
    let r;
    try { r = await api("/api/recherche/tags?q=" + enc(champ.value)); } catch (_) { return; }
    if (k !== numero || document.activeElement !== champ) return;
    items = r.filter((it) => !rch.fns.includes(it.cle));
    actif = items.length ? 0 : -1;
    liste.innerHTML = items.length ? items.map((it, i) => `<button type="button" class="fn-item ${i === actif ? "choisi" : ""}" data-i="${i}" role="option">
        <span class="fn-nom">${esc(it.nom)}${it.fr ? "" : ` <span class="muet">(${esc(it.cle)})</span>`}</span>
        <span class="fn-nb">${sepMilliers(it.nb)} carte${it.nb > 1 ? "s" : ""}</span>
        ${it.desc ? `<span class="fn-desc">${esc(it.desc)}</span>` : ""}</button>`).join("")
      : `<div class="fn-vide muet petit">Aucune fonction.</div>`;
    liste.hidden = false;
    champ.setAttribute("aria-expanded", "true");
  };
  champ.addEventListener("focus", chercher);
  champ.addEventListener("input", () => { clearTimeout(minuteur); minuteur = setTimeout(chercher, 150); });
  champ.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (items.length) { actif = (actif + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; marque(); $$(".fn-item", liste)[actif]?.scrollIntoView({ block: "nearest" }); }
    } else if (ev.key === "Enter" && !liste.hidden && items[actif]) {
      ev.preventDefault();
      ajoute(items[actif]);
    } else if (ev.key === "Escape") fermer();
  });
  liste.addEventListener("mousedown", (ev) => ev.preventDefault());          // le champ garde le focus
  liste.addEventListener("click", (ev) => { const b = ev.target.closest(".fn-item"); if (b) ajoute(items[+b.dataset.i]); });
  champ.addEventListener("blur", () => setTimeout(fermer, 100));
  form.addEventListener("click", (ev) => {
    const o = ev.target.closest("[data-fn-ote]");
    if (o) { rch.fns = rch.fns.filter((k) => k !== o.dataset.fnOte); return rendreChoix(); }
    const b = ev.target.closest("[data-fn]");
    if (b) {
      const k = b.dataset.fn;
      rch.fns = rch.fns.includes(k) ? rch.fns.filter((x) => x !== k) : [...rch.fns, k];
      rendreChoix();
    }
  });
  rendreChoix();
}

// ---- fenêtre Éditions : une recherche plutôt que 400 cases à cocher
async function rendreEditions() {
  const z = $("#eds-groupes");
  if (!z) return;
  if (!rch.editions) {
    try { rch.editions = await api("/api/recherche/editions"); }
    catch (e) {
      if (e.statut !== 503 && !/pas encore prête/.test(e.message)) { z.innerHTML = `<p class="erreur petit">${esc(e.message)}</p>`; return; }
      z.innerHTML = `<p class="chargement petit">Chargement des éditions…</p>`;     // la base de cartes arrive : on l'attend
      for (;;) {
        await attendre(2000);
        if (!z.isConnected) return;
        const b = await api("/api/recherche/base").catch(() => null);
        if (b && b.prete) return rendreEditions();
        const err = b && b.construction && b.construction.erreur;
        if (err) { z.innerHTML = `<p class="erreur petit">${esc(err)}</p>`; return; }
      }
    }
  }
  const tous = new Map(rch.editions.flatMap((g) => g.editions.map((e) => [e.code, e])));
  const choisies = () => {
    $("#eds-choisies").innerHTML = [...rch.eds].map((code) => {
      const e = tous.get(code) || { nom: code.toUpperCase(), code };
      return `<span class="puce puce-1"><span class="puce-nom">${esc(e.nom)} <span class="muet">${esc(code.toUpperCase())}</span></span><button type="button" data-ote="${esc(code)}" aria-label="Retirer ${esc(e.nom)}">✕</button></span>`;
    }).join("");
  };
  const icone = (e) => `<span class="ed-icone" ${e.icone ? `style="--ic:url('${esc(e.icone)}')"` : ""} aria-hidden="true"></span>`;
  const ligne = (e) => `<label class="ed" title="${esc(e.en)} · ${esc(e.code.toUpperCase())} · ${esc(e.date)}">
      <input type="checkbox" value="${esc(e.code)}" ${rch.eds.has(e.code) ? "checked" : ""}>${icone(e)}<span class="ed-nom">${esc(e.nom)}</span><span class="ed-an">${esc((e.date || "").slice(0, 4))}</span></label>`;
  const rendre = () => {
    const q = sansAccent($("#eds-filtre").value.trim());
    const ok = (e) => !q || sansAccent(`${e.nom} ${e.en} ${e.code}`).includes(q);
    z.innerHTML = rch.editions.map((g, i) => {
      const liste = g.editions.filter(ok);
      if (!liste.length) return "";
      const n = g.editions.filter((e) => rch.eds.has(e.code)).length;
      return `<details class="eds-groupe" ${q || (i === 0 && !rch.eds.size) || n ? "open" : ""}>
        <summary>${esc(g.groupe)} <span class="muet petit">${liste.length}${n ? ` · ${n} choisie${n > 1 ? "s" : ""}` : ""}</span></summary>
        <div class="eds-liste">${liste.slice(0, q ? 400 : 1000).map(ligne).join("")}</div></details>`;
    }).join("") || `<p class="muet petit">Aucune édition ne correspond.</p>`;
  };
  choisies();
  rendre();
  $("#eds-filtre").oninput = rendre;
  z.onchange = (ev) => {
    const x = ev.target.closest('input[type="checkbox"]');
    if (!x) return;
    if (x.checked) rch.eds.add(x.value); else rch.eds.delete(x.value);
    choisies();
  };
  $("#eds-choisies").onclick = (ev) => {
    const b = ev.target.closest("[data-ote]");
    if (!b) return;
    rch.eds.delete(b.dataset.ote);
    choisies();
    rendre();
  };
}

// ---- résultats
async function lancerRecherche() {
  const z = $("#rch-resultats");
  const k = ++rch.numero;
  const c = rch.crit;
  z.innerHTML = `<p class="chargement">Recherche…</p>`;
  let r;
  const tout = new URLSearchParams(Object.entries(c).filter(([key, v]) => v != null && !key.startsWith("_")));     // valeurs par défaut comprises
  tout.set("par", parPage());                            // cartes par page : réglage du navigateur, pas dans l'adresse
  try { r = await api("/api/recherche?" + tout); }
  catch (e) {
    if (k !== rch.numero) return;
    if (/pas encore prête/.test(e.message)) return attendreBase(z);
    z.innerHTML = `<p class="erreur">${esc(e.message)}</p>`;
    return;
  }
  if (k !== rch.numero) return;
  rch.res = r;
  rendreResultats(z, r);
}


// sur le site la base arrive dans la page (on la suit de près) ; sur le PC, c'est le serveur qui la construit
async function attendreBase(z) {
  const k = rch.numero;
  for (;;) {
    let b;
    try { b = await api("/api/recherche/base"); } catch (_) { b = null; }
    if (k !== rch.numero || !$("#rch-resultats")) return;
    if (b && b.prete) return lancerRecherche();
    const e = (b && b.construction) || {};
    const pc = e.total ? Math.round((100 * e.fait) / e.total) : null;
    const texte = `${e.etape || (e.erreur ? "Arrêtée" : "En attente…")}${pc != null ? ` · ${pc}%` : ""}`;
    const cle = e.erreur ? "!" + e.erreur : `${pc != null}|${e.etape || ""}`, p = $(".base-attente", z);
    if (p && p.dataset.cle === cle) {                    // même étape : seuls la barre et son pourcentage bougent
      if (pc != null) $(".barre-prog > div", p).style.width = pc + "%";
      $(".base-etape", p).textContent = texte;
    } else {
      z.innerHTML = `<div class="panneau base-attente" data-cle="${esc(cle)}">
        <h3>La base de cartes ${TELEPHONE || PARTAGE ? "arrive" : "se construit"}</h3>
        ${e.erreur ? "" : barreProg(pc)}
        <p class="petit muet base-etape">${esc(texte)}</p>
        ${e.erreur ? `<p class="erreur petit">${esc(e.erreur)}</p><button class="btn" id="rch-relancer">Relancer</button>` : ""}
      </div>`;
      const bt = $("#rch-relancer", z);
      if (bt) bt.onclick = () => api("/api/recherche/base", { method: "POST", body: {} }).catch(erreur);
    }
    await attendre(BASE_WEB || TELEPHONE ? 250 : 1000);
  }
}

function lienPage(n) { return "#/recherche?" + critVersHash({ ...rch.crit, page: n > 1 ? String(n) : "" }); }

function paginationRch(r) {
  if (r.pages <= 1) return "";
  return `<div class="rch-pages">
    <button type="button" class="btn btn-petit" data-page="${r.page - 1}" ${r.page <= 1 ? "disabled" : ""} aria-label="Page précédente">‹</button>
    <label class="petit">Page <input class="champ champ-petit rch-page" type="number" min="1" max="${r.pages}" value="${r.page}" aria-label="Numéro de page"> / ${r.pages}</label>
    <button type="button" class="btn btn-petit" data-page="${r.page + 1}" ${r.page >= r.pages ? "disabled" : ""} aria-label="Page suivante">›</button>
  </div>`;
}

function rendreResultats(z, r) {
  const c = rch.crit;
  const vueImages = c.vue === "images";
  const sens = c.sens || (RCH_TRI_DESC[c.ordre] ? "desc" : "asc");
  z.innerHTML = `
    <div class="rch-entete">
      <div class="rch-compte"><strong>${sepMilliers(r.total)} carte${r.total > 1 ? "s" : ""} trouvée${r.total > 1 ? "s" : ""}</strong></div>
      ${paginationRch(r)}
      <div class="rch-outils">
        <div class="segments" role="group" aria-label="Affichage">${[["liste", "Liste"], ["images", "Images"]].map(([k, l]) =>
          `<button type="button" data-vue="${k}" class="${(k === "images") === vueImages ? "actif" : ""}" aria-pressed="${(k === "images") === vueImages}">${l}</button>`).join("")}</div>
        <label class="petit muet">Trier par <select class="champ champ-petit" id="rch-tri">${[...RCH_TRIS, ...(rch.deck ? RCH_TRI_DECK : [])].map(([k, l]) => `<option value="${k}" ${c.ordre === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <button class="btn btn-petit" id="rch-sens" title="Inverser l'ordre">${sens === "desc" ? "↓" : "↑"}</button>
      </div>
    </div>
    ${r.total ? `<div class="rch-liste ${vueImages ? "etale" : "avec-images"}">${vueImages ? "" : enteteRch(c, sens)}${r.cartes.map((x, i) => (vueImages ? carteImageRch(x, i) : ligneRch(x, i))).join("")}</div>`
      : `<div class="panneau vide"><p>Aucune carte.</p></div>`}
    ${basDeListe(r, r.lignes)}
    <p class="muet petit rch-base">${baseTexte(r.base)}</p>`;
  if (r.base) {                                          // base refaite depuis : la liste des éditions peut avoir changé
    if (rch.dateBase && r.base.date !== rch.dateBase) rch.editions = null;
    rch.dateBase = r.base.date;
  }
  const pied = $(".rch-base", z);
  pied.addEventListener("click", (ev) => { if (ev.target.closest('[data-act="maj-base"]')) majBase(pied, true); });
  if (r.base && r.base.construction && r.base.construction.actif) majBase(pied, false);
  $$("[data-vue]", z).forEach((b) => b.addEventListener("click", () => {
    rch.crit.vue = b.dataset.vue === "images" ? "images" : "";
    remplacerRoute("#/recherche?" + critVersHash(rch.crit));
    rendreResultats(z, r);
  }));
  $("#rch-tri", z).onchange = (ev) => { location.hash = "#/recherche?" + critVersHash({ ...rch.crit, ordre: ev.target.value, sens: "", page: "" }); };
  const inverser = () => {
    const def = RCH_TRI_DESC[rch.crit.ordre] ? "desc" : "asc";
    const nouveau = sens === "desc" ? "asc" : "desc";
    location.hash = "#/recherche?" + critVersHash({ ...rch.crit, sens: nouveau === def ? "" : nouveau, page: "" });
  };
  $("#rch-sens", z).onclick = inverser;
  $$(".rch-col", z).forEach((b) => b.addEventListener("click", () => {          // en-têtes de la liste : trier, ou inverser
    if (b.classList.contains("actif")) return inverser();
    location.hash = "#/recherche?" + critVersHash({ ...rch.crit, ordre: b.dataset.tri, sens: "", page: "" });
  }));
  $$("[data-par-page]", z).forEach((s) => s.addEventListener("change", () => {      // la 1re page, avec le nouveau nombre
    PREF.set("par-page", s.value);
    rch.crit.page = "";
    remplacerRoute("#/recherche?" + critVersHash(rch.crit));
    lancerRecherche();
  }));
  $$(".rch-page", z).forEach((p) => p.addEventListener("change", () => {
    const n = Math.max(1, Math.min(r.pages, Math.round(+p.value) || 1));
    location.hash = lienPage(n);
  }));
  $$("[data-page]", z).forEach((b) => b.addEventListener("click", () => { location.hash = lienPage(+b.dataset.page); }));
  const liste = $(".rch-liste", z);
  if (liste) liste.addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-act]");
    if (!a || (a.tagName === "A" && !a.classList.contains("lien-carte"))) return;
    const i = +a.closest("[data-i]").dataset.i;
    const x = rch.res.cartes[i];
    if (a.dataset.act === "ouvrir") return ficheRecherche(i);
    if (a.dataset.act === "ajouter" || a.dataset.act === "maybe") return ajouterRecherche(x, { maybe: a.dataset.act === "maybe" });
  });
}

// le pied de page : date de la base, dernière vérification auprès de Scryfall, mise à jour à la demande
const heureCourte = (t) => new Date(t * 1000).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function baseTexte(b) {
  if (!b || !b.prete) return "";
  const e = b.construction || {};
  if (e.actif) {
    const pc = e.total ? ` · ${Math.round((100 * e.fait) / e.total)}%` : "";
    return `<span class="pulse">Mise à jour de la base : ${esc(e.etape || "en cours")}${pc}</span>`;
  }
  return `Base du ${heureCourte(b.date)}${PARTAGE ? "" : ` · <button type="button" class="lien-discret" data-act="maj-base">Mettre à jour</button>`}
    ${e.erreur ? `<br><span class="erreur-texte">Dernière mise à jour incomplète : ${esc(e.erreur)}</span>` : ""}`;
}

async function majBase(zone, lancer) {
  if (lancer) {
    try { await api("/api/recherche/base", { method: "POST", body: {} }); } catch (e) { return erreur(e); }
  }
  for (;;) {
    await attendre(2500);
    let b;
    try { b = await api("/api/recherche/base"); } catch (_) { continue; }
    if (!zone.isConnected) return;
    zone.innerHTML = baseTexte(b);
    if (!b.construction.actif) {
      rch.editions = null;
      toast(b.construction.erreur ? "Mise à jour incomplète : " + b.construction.erreur : "Base à jour.", 4000);
      if (rch.crit && rch.crit.r === "1") lancerRecherche();
      return;
    }
  }
}

const prixRch = (x) => (x.prix == null ? "—" : euros(x.prix) + (x.foil ? " (foil)" : ""));
const lienCardmarket = (nom) => `https://www.cardmarket.com/fr/Magic/Products/Search?searchString=${enc(ic_cle(nom))}`;
const ic_cle = (nom) => nom.split(" // ")[0];
const horsCouleurs = (x, d = rch.deck) => !!(d && d.identite && x.couleurs.some((k) => !d.identite.includes(k)));

function etatDeckRch(x) {
  if (!rch.deck) return "";
  if (x.dans === "deck" || x.dans === "commandant") return `<span class="badge badge-ok">✓ ${x.dans === "commandant" ? "commandant" : "dans le deck"}</span>`;
  return `${x.dans === "maybe" ? `<span class="badge">Maybeboard</span>` : ""}
    <button type="button" class="btn btn-petit" data-act="ajouter" title="Ajouter à ${esc(rch.deck.titre)}">${ico("plus")}Deck</button>
    ${x.dans === "maybe" ? "" : `<button type="button" class="btn btn-petit btn-discret" data-act="maybe" title="Ajouter au Maybeboard de ${esc(rch.deck.titre)}">${ico("maybe")}Maybe</button>`}`;
}

function badgesRch(x, d = rch.deck) {
  return [
    x.col ? `<span class="badge">J'en ai ${x.col}</span>` : "",
    x.gc ? `<span class="badge badge-gc" title="Game Changer : compte dans le bracket">Game Changer</span>` : "",
    x.legal ? "" : `<span class="badge badge-alerte" title="Pas légale en Commander">non légale</span>`,
    horsCouleurs(x, d) ? `<span class="badge badge-alerte" title="Hors de l'identité de couleur de ${esc(d.titre)}">hors couleurs</span>` : "",
  ].join("");
}

function texteCarteRch(x) {
  const fr = rch.crit.fr !== "" && x.texte_fr;
  const t = fr ? x.texte_fr : x.texte;
  return (t || "").split("\n").map((l) => l.trim() === "//" ? "<hr>" : l.trim() ? `<p>${texteMana(l)}</p>` : "").join("");
}

// liste façon Magic-Ville : sous les en-têtes Coul. · Nom VO · Nom VF · Type · Coût (un clic trie, un second inverse) et
// Prix (à la place des éditions) ; sous les noms, le type complet, le texte, puis force/endurance ou loyauté à droite
const COLONNES_RCH = [["couleur", "Coul."], ["nom", "Nom VO"], ["nomfr", "Nom VF"], ["type", "Type"], ["cout", "Coût"], ["prix", "Prix"]];
const TYPE_COURT = { "Créatures": "Créature", "Planeswalkers": "Planeswalker", "Batailles": "Bataille", "Éphémères": "Éphémère",
  "Rituels": "Rituel", "Artefacts": "Artefact", "Enchantements": "Enchantement", "Terrains": "Terrain" };

function enteteRch(c, sens) {
  return `<div class="rch-cols">${COLONNES_RCH.map(([k, l]) => {
    const actif = (c.ordre || "couleur") === k;
    return `<button type="button" class="rch-col ${actif ? "actif" : ""}" data-tri="${k}" aria-pressed="${actif}">${l}${actif ? `<span aria-label="${sens === "desc" ? "décroissant" : "croissant"}">${sens === "desc" ? "↓" : "↑"}</span>` : ""}</button>`;
  }).join("")}</div>`;
}

function ligneRch(x, i) {
  const cher = (x.prix || 0) > BUDGET;
  const typeAff = rch.crit.fr !== "" && x.type_fr ? x.type_fr : x.type;
  const apercu = `data-image="${esc(x.image)}" data-legende="${esc(`${x.fr || x.nom} — ${prixRch(x)}`)}" ${cher ? 'data-cher="1"' : ""}`;
  const badges = badgesRch(x);
  return `<article class="rch-carte" data-i="${i}">
    <a class="rch-vignette lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu} aria-label="Fiche de ${esc(x.nom)}">
      ${x.petite ? `<img src="${esc(x.petite)}" alt="" loading="lazy">` : `<span class="sans-image">${esc(x.nom)}</span>`}</a>
    <div class="rch-vo"><a class="rch-nom lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu}>${esc(x.nom)}</a></div>
    <div class="rch-vf">${x.fr && x.fr !== x.nom ? `<a class="rch-nom lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" ${apercu}>${esc(x.fr)}</a>` : ""}</div>
    <div class="rch-typecourt">${esc(TYPE_COURT[typeCarte(x.type)] || "")}</div>
    <div class="rch-cm">${mana(x.cout)}</div>
    <div class="rch-prix">
      <a class="prix ${cher ? "cher" : ""}" href="${esc(lienCardmarket(x.nom))}" target="_blank" rel="noopener" title="Cardmarket">${prixRch(x)}</a>
      ${badges ? `<span class="rch-badges">${badges}</span>` : ""}
      ${rch.deck ? `<span class="rch-actions">${etatDeckRch(x)}</span>` : ""}
    </div>
    <div class="rch-detail">
      <div class="rch-type">${esc(typeAff)}</div>
      ${x.texte || x.texte_fr ? `<div class="rch-texte fs-texte">${texteCarteRch(x)}</div>` : ""}
      ${x.pt ? `<div class="rch-pt">${esc(x.pt.replace(/loyauté (\S+)/g, "Loy. $1"))}</div>` : ""}
    </div>
  </article>`;
}

function carteImageRch(x, i) {
  const cher = (x.prix || 0) > BUDGET;
  const marques = [
    x.gc ? `<span class="marque marque-gc" title="Game Changer">GC</span>` : "",
    x.col ? `<span class="marque">J'en ai ${x.col}</span>` : "",
    horsCouleurs(x) ? `<span class="marque marque-alerte">hors couleurs</span>` : "",
    x.dans === "deck" || x.dans === "commandant" ? `<span class="marque marque-ok">✓ deck</span>` : x.dans === "maybe" ? `<span class="marque marque-maybe">maybe</span>` : "",
  ].join("");
  return `<div class="carte-v rch-carte-v" data-i="${i}">
    <a class="pile lien-carte" href="${hrefCarte(x.nom)}" data-act="ouvrir" data-survol-r="${i}" aria-label="${esc(x.nom)} : fiche">${imageCarte({ petite: x.petite, image: x.image, nom: x.nom }, "recto")}${marques ? `<span class="marques">${marques}</span>` : ""}</a>
    <div class="legende-v"><span class="nom-v" title="${esc(x.nom + (x.fr && x.fr !== x.nom ? " — " + x.fr : ""))}">${esc(x.fr || x.nom)}</span><span class="prix-v ${cher ? "cher" : ""}">${prixRch(x)}</span></div>
    ${rch.deck && !(x.dans === "deck" || x.dans === "commandant") ? `<div class="rch-actions-v">${etatDeckRch(x)}</div>` : ""}
  </div>`;
}

// la fiche au survol (vue Images) : même présentation que dans un deck
function survolRecherche(x) {
  return { nom: x.nom, alertes: horsCouleurs(x) ? ["hors couleurs"] : [],
    info: { fr: x.fr, cout: x.cout, type: x.type, fr_type: x.type_fr, pt: x.pt, texte: x.texte, fr_texte: x.texte_fr, prix: x.prix, gc: x.gc,
      prix_edition: x.edition ? x.edition.nom : "" } };
}

// ---- ajouter au deck lié
async function ajouterRecherche(x, { maybe = false, tags = [], n = 1, edition = null, deck = rch.deck } = {}) {
  const d = deck;
  if (!d) { toast("Choisis un deck."); $("#rch-deck")?.focus(); return null; }
  try {
    let res;
    if (!maybe && x.dans === "maybe") {                    // déjà au Maybeboard : la carte passe dans le deck
      const plein = await api("/api/decks/" + enc(d.id));
      const c = plein.cartes.find((y) => y.cat === "Maybeboard" && ic_cle(y.nom).toLowerCase() === ic_cle(x.nom).toLowerCase());
      res = c ? await api(`/api/decks/${enc(d.id)}/modifier`, { method: "POST", body: { op: "maybeboard", index: c.index, nom_actuel: c.nom } }) : null;
    }
    if (!res) {
      res = await api(`/api/decks/${enc(d.id)}/modifier`, { method: "POST", body: { op: "ajouter", nom: x.nom, tags: maybe ? ["Maybeboard", ...tags] : tags, n, edition } });
    }
    if (!maybe || x.dans !== "deck") x.dans = maybe ? (x.dans || "maybe") : "deck";
    etat.decks = [];
    if (rch.deck && rch.deck.id === d.id) {                 // la page Recherche : compteur du deck et ligne du résultat
      Object.assign(rch.deck, { total: res.total, maybe: res.maybe, modifie: res.modifie });
      majInfosDeck();
      remplacerResultat(x);
    }
    majDeckOuvert(res);
    if (maybe) toast(`✓ ${x.fr || x.nom} → Maybeboard`);
    else proposerPrendre(d, x.nom, `✓ ${x.fr || x.nom} → ${d.titre}`);
    return res;
  } catch (e) { erreur(e); return null; }
}

function remplacerResultat(x) {
  if (!rch.res) return;
  const i = rch.res.cartes.findIndex((y) => y === x || y.nom === x.nom);
  const el = $(`#rch-resultats [data-i="${i}"]`);
  if (i < 0 || !el) return;
  rch.res.cartes[i].dans = x.dans;
  const t = document.createElement("div");
  t.innerHTML = rch.crit.vue === "images" ? carteImageRch(rch.res.cartes[i], i) : ligneRch(rch.res.cartes[i], i);
  el.replaceWith(t.firstElementChild);
}

// le deck affiché sous la fiche : on le redessine avec la carte ajoutée (liste et statistiques)
function majDeckOuvert(res) {
  const parts = routeHash().replace(/^#\/?/, "").split("/");
  if (parts[0] !== "deck" || decodeURIComponent(parts[1] || "") !== res.id) return;
  const onglet = parts[2] || "liste";
  if (onglet === "liste" || onglet === "stats") {
    const y = scrollY;
    vueDeck(res.id, onglet, null, res).then(() => scrollTo(0, y));
  } else etat.deck = res;
}

// une carte peut-elle être en plusieurs exemplaires dans un deck Commander ? (terrains de base, Relentless Rats…)
const PLUSIEURS_COPIES = /deck can have (?:any number|up to \w+) of cards named/i;
const plusieursExemplaires = (x) => /\bBasic\b/.test(x.type || "") || PLUSIEURS_COPIES.test(x.texte || "");
const lienGatherer = (nom) => `https://gatherer.wizards.com/search?searchTerm=${enc(ic_cle(nom))}`;

// le bloc « Ajouter à … » de la fiche : où (deck ou Maybeboard), tags, et un seul bouton
// le bas de la fiche d'une carte : ce qu'on peut en faire
function piedFiche(actions) {
  return actions.trim() && !PARTAGE ? `<div class="modale-pied fc-pied"><div class="fc-actions ecrit" role="group" aria-label="Actions sur la carte">${actions}</div></div>` : "";
}
// sur les côtés de l'image : les flèches vers la carte précédente et la suivante (au doigt, on peut aussi glisser)
function flechesFiche(pos, n) {
  if (pos < 0 || n < 2) return "";
  const fleche = (sens, cache) => `<button type="button" class="fc-fleche fc-${sens}" data-act="${sens}" ${cache ? "hidden" : ""}
      aria-label="${sens === "prec" ? "Carte précédente" : "Carte suivante"}" title="${pos + 1} / ${n}">${ico(sens === "prec" ? "precedent" : "suivant")}</button>`;
  return fleche("prec", pos === 0) + fleche("suiv", pos === n - 1);
}

function blocAjoutRch(x, d) {
  const dans = x.dans === "deck" || x.dans === "commandant";
  const multi = plusieursExemplaires(x);
  if (dans && !multi) {
    const ici = etat.deck && etat.deck.id === d.id && routeHash().startsWith("#/deck/");
    return `<div class="rf-ajout rf-deja"><span class="ok">✓ ${x.dans === "commandant" ? "Commandant de" : "Déjà dans"} ${esc(d.titre)}</span>
      ${ici ? `<button type="button" class="lien-discret" data-act="fiche-deck">Voir dans le deck</button>` : `<a href="#/deck/${enc(d.id)}">Ouvrir le deck</a>`}</div>`;
  }
  const promotion = x.dans === "maybe";
  const dest = promotion ? "deck" : PREF.get("rf-dest", "deck");
  return `<div class="rf-ajout">
    ${promotion ? `<span class="rf-promo">Au Maybeboard de <strong>${esc(d.titre)}</strong></span>` : `
      <input class="champ" id="rf-tags" list="rf-cats" placeholder="Tags" aria-label="Tags, séparés par des virgules">
      <datalist id="rf-cats">${(d.categories || []).map((t) => `<option value="${esc(t)}">`).join("")}</datalist>`}
    ${multi && !promotion ? `<label class="petit muet rf-n">Exemplaires <input class="champ" type="number" id="rf-n" min="1" max="99" value="1"></label>` : ""}
    ${promotion ? "" : `<div class="segments rf-dest" role="group" aria-label="Où ajouter la carte">${[["deck", d.titre], ["maybe", "Maybeboard"]].map(([k, l]) =>
      `<button type="button" data-dest="${k}" class="${k === dest ? "actif" : ""}" aria-pressed="${k === dest}"><span class="seg-lib">${esc(l)}</span></button>`).join("")}</div>`}
    <button class="btn btn-accent" data-act="ajouter">${libelleAjout(x, dest)}</button>
  </div>`;
}

function libelleAjout(x, dest) {
  if (x.dans === "maybe") return ico("annuler") + "Passer dans le deck";
  return ico("plus") + (x.dans === "deck" && dest !== "maybe" ? "Ajouter un exemplaire" : "Ajouter");
}

// ------------------------------------------------------------------ la page d'une carte (#/carte/<adresse>, /fr/cartes/<adresse>/)
// Comme sa fiche dans la recherche : l'image, les noms, le texte, le prix. Dans l'Atelier, l'ajout à un deck (le dernier
// choisi) et où elle est ; puis ses combos : Commander Spellbook pour tous, MTGPics avec un compte, dans les couleurs du
// deck choisi si on le demande.
const COMBOS_PAGE = 5;                             // combos montrées d'abord ; « Voir les N combos » montre le reste
async function vueCarte(s) {
  const ici = routeHash(), deja = $(".page-carte", vue);
  if (deja && deja.dataset.slug === s && !PARTAGE) {          // déjà là (l'appli redessine après une synchronisation) : sans
    ouEst($(".ou-est", vue), deja.dataset.nom, ($("#pc-deck") || {}).value || null);      // tout refaire, sa collection seule
    return;
  }
  let x = null;
  vue.innerHTML = `<p class="chargement">Chargement…</p>`;
  for (let k = 0; !x; k++) {                       // l'appli hors ligne : la base de cartes arrive (telephone.js › carteDe)
    try { x = await api(`/api/cartes/${s}`); }
    catch (e) {
      if (e.statut !== 503 || k > 90) { vue.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; }
      await attendre(2000);
      if (routeHash() !== ici) return;
    }
  }
  if (routeHash() !== ici) return;
  if (!PARTAGE && x.slug && x.slug !== s) remplacerRoute(`#/carte/${x.slug}`);       // le nom de sa première face : son adresse
  etat.titreCarte = x.fr || x.nom;
  majTitre();
  const decks = PARTAGE ? [] : [...await listeDecks().catch(() => [])].sort((a, b) => recence(b) - recence(a) || a.titre.localeCompare(b.titre));
  const choisi = PREF.get("carte-deck", ""), deck0 = decks.find((d) => d.id === choisi) || decks[0] || null;
  const cher = (x.prix || 0) > BUDGET;
  const texte = (t) => (t || "").split("\n").map((l) => l.trim() === "//" ? "<hr>" : l.trim() ? `<p>${texteMana(l)}</p>` : "").join("");
  vue.innerHTML = `<div class="page-carte" data-slug="${esc(x.slug || s)}" data-nom="${esc(x.nom)}">
    <nav class="fil" aria-label="Fil d'Ariane"><a href="${esc(PARTAGE ? RECHERCHE_SITE : "#/recherche")}">Recherche avancée</a><span aria-hidden="true">›</span><span aria-current="page">${esc(x.fr || x.nom)}</span></nav>
    <div class="fiche-carte">
      <div class="fc-image">${x.image ? `<img src="${esc(x.image)}" alt="${esc(x.fr || x.nom)}" data-recto="${esc(x.image)}" data-verso="${esc(x.image_dos || "")}">` : `<div class="sans-image">${esc(x.nom)}</div>`}
        ${boutonVerso(x.image_dos ? { image: x.image_dos, nom: "", type: "" } : null)}
        ${x.edition ? `<div class="fc-version"><span class="petit muet">${esc(x.edition.nom)} · ${esc(x.edition.annee)}</span></div>` : ""}</div>
      <div class="fc-infos">
        <div class="fc-tete"><div><h1>${esc(x.fr || x.nom)} ${mana(x.cout)}</h1>${x.fr && x.fr !== x.nom ? `<div class="muet">${esc(x.nom)}</div>` : ""}</div></div>
        <div class="petit muet">${esc(x.type_fr || x.type)}${x.pt ? " · " + esc(x.pt) : ""}</div>
        <div class="chiffres">
          <span class="badge ${cher ? "badge-cher" : ""}" title="Le moins cher, toutes éditions (prix Cardmarket du jour)">${prixRch(x)}</span>
          ${badgesRch(x, null)}
        </div>
        <div class="ou-est petit" hidden></div>
        ${x.texte_fr || x.texte ? `<div class="texte fs-texte">${texte(x.texte_fr || x.texte)}</div>` : ""}
        ${x.texte_fr && x.texte ? `<details class="petit"><summary>Texte anglais</summary><div class="fs-texte" style="margin-top:.4rem">${texte(x.texte)}</div></details>` : ""}
        ${deck0 ? `<div class="pc-ajout panneau">
          <label class="pc-deck"><span class="petit muet">Ajouter à</span>
            <select class="champ champ-petit" id="pc-deck">${decks.map((d) => `<option value="${esc(d.id)}" ${d === deck0 ? "selected" : ""}>${esc(d.titre)}</option>`).join("")}</select></label>
          <div id="pc-ajout"></div></div>` : PARTAGE ? `<div class="pc-ajout">${DEUX_CHOIX()}</div>` : ""}
        <div class="fc-liens">
          <a href="${esc(lienCardmarket(x.nom))}" target="_blank" rel="noopener">${ico("panier")}Cardmarket ↗</a>
          <a href="${esc(lienGatherer(x.nom))}" target="_blank" rel="noopener">${ico("livre")}Gatherer ↗</a>
        </div>
      </div>
    </div>
    <section class="pc-combos" id="combos">
      <div class="pc-combos-tete"><h2>Combos <span class="sg-n" id="pc-nb" hidden></span></h2>
        ${deck0 ? `<label class="petit"><input type="checkbox" id="pc-couleurs" ${PREF.get("carte-couleurs", "0") === "1" ? "checked" : ""}> Dans les couleurs de <span id="pc-titre">${esc(deck0.titre)}</span></label>` : ""}</div>
      <div id="pc-src" class="petit"></div>
      <div id="pc-liste"><p class="chargement">Combos de ${esc(x.fr || x.nom)}…</p></div>
    </section>
  </div>`;
  let d = null;                                    // le deck choisi : son aperçu (titre, couleurs, tags) et où y est la carte
  const ouEstIci = () => ouEst($(".ou-est", vue), x.nom, d && d.id);
  const rendreAjout = () => {
    const z = $("#pc-ajout");
    if (!z || !d) return;
    z.innerHTML = blocAjoutRch(x, d);
    const b = $(".rf-ajout", z);
    const dest = () => ($(".rf-dest .actif", z) || {}).dataset?.dest || "deck";
    z.onclick = async (ev) => {
      const sg = ev.target.closest("[data-dest]");
      if (sg) {
        PREF.set("rf-dest", sg.dataset.dest);
        $$("[data-dest]", z).forEach((y) => { y.classList.toggle("actif", y === sg); y.setAttribute("aria-pressed", y === sg); });
        $('[data-act="ajouter"]', z).innerHTML = libelleAjout(x, sg.dataset.dest);
        return;
      }
      const a = ev.target.closest('[data-act="ajouter"]');
      if (!a || a.disabled) return;
      const champ = $("#rf-tags", z);
      a.disabled = true;
      const res = await ajouterRecherche(x, { maybe: dest() === "maybe" && x.dans !== "maybe", deck: d, n: Math.max(1, +($("#rf-n", z) || {}).value || 1),
        tags: champ ? champ.value.split(",").map((t) => t.trim()).filter(Boolean) : [] });
      if (!res) { a.disabled = false; return; }
      Object.assign(d, { total: res.total, maybe: res.maybe, modifie: res.modifie });
      rendreAjout();
      ouEstIci();
    };
    $("#rf-tags", z)?.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); $('[data-act="ajouter"]', z).click(); } });
    if (b && !b.classList.contains("rf-deja")) b.classList.add("pc-rf");
  };
  const choisirDeck = async (id) => {
    const [a, plein] = await Promise.all([api(`/api/decks/${enc(id)}/apercu`).catch(() => null), api(`/api/decks/${enc(id)}`).catch(() => null)]);
    if (!a || !$("#pc-ajout")) return;
    const c = plein && plein.cartes.find((y) => ic_cle(y.nom).toLowerCase() === ic_cle(x.nom).toLowerCase() && y.cat !== "Maybeboard")
      || plein && plein.cartes.find((y) => ic_cle(y.nom).toLowerCase() === ic_cle(x.nom).toLowerCase());
    x.dans = !c ? null : c.cat === "Commander" ? "commandant" : c.cat === "Maybeboard" ? "maybe" : "deck";
    d = a;
    if ($("#pc-titre")) $("#pc-titre").textContent = d.titre;
    rendreAjout();
    ouEstIci();
    if ($("#pc-couleurs")?.checked) combosCarte(x, d);
  };
  if (deck0) {
    $("#pc-deck").onchange = (ev) => { PREF.set("carte-deck", ev.target.value); choisirDeck(ev.target.value); };
    $("#pc-couleurs").onchange = (ev) => { PREF.set("carte-couleurs", ev.target.checked ? "1" : "0"); combosCarte(x, ev.target.checked ? d : null); };
    await choisirDeck(deck0.id);
  } else ouEstIci();
  const voulu = $("#pc-couleurs")?.checked ? d : null;
  if (!voulu || !$("#pc-liste .combos")) combosCarte(x, voulu);
}

// les combos de la page d'une carte ; d : le deck dont on garde les couleurs (null : toutes)
async function combosCarte(x, d, force = false, discret = false, n = 0) {
  const liste = $("#pc-liste"), src = $("#pc-src"), nb = $("#pc-nb");
  if (!liste) return;
  const cle = (d ? d.id : "") + "|" + x.nom;
  liste.dataset.cle = cle;
  if (!discret) liste.innerHTML = `<p class="chargement">Combos de ${esc(x.fr || x.nom)}…</p>`;
  let r;
  try {
    r = await api(d ? `/api/decks/${enc(d.id)}/combos/carte?nom=${enc(x.nom)}&couleurs=1${force ? "&force=1" : ""}`
      : `/api/combos/carte?nom=${enc(x.nom)}${force ? "&force=1" : ""}`);
  } catch (e) { if (!discret && liste.dataset.cle === cle) liste.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; }
  if (!liste.isConnected || liste.dataset.cle !== cle) return;
  const m = r.mtgpics;
  src.innerHTML = m && m.attente ? `<span class="muet"><span class="pulse">●</span> MTGPics : lecture en cours</span>` : "";
  if (m && m.attente) setTimeout(() => { if (liste.isConnected && liste.dataset.cle === cle) combosCarte(x, d, true, true, n + 1); }, attenteMtgpics(n));
  nb.hidden = !r.combos.length;
  nb.textContent = r.combos.length;
  const ligne = (c, i) => ligneCombo(c, x.nom, !!d).replace("<article ", `<article ${i >= COMBOS_PAGE ? "hidden " : ""}`);
  liste.innerHTML = (r.erreur ? `<p class="erreur petit">${esc(r.erreur)}</p>` : "") + (r.combos.length
    ? `<div class="combos">${r.combos.map(ligne).join("")}</div>${r.combos.length > COMBOS_PAGE ? `<button type="button" class="btn btn-petit" id="pc-tout">Voir les ${r.combos.length} combos</button>` : ""}`
    : `<p class="muet">Aucune combo connue${d ? ` dans les couleurs de ${esc(d.titre)}` : ""}.</p>`);
  const tout = $("#pc-tout");
  if (tout) tout.onclick = () => { $$("#pc-liste .combo[hidden]").forEach((a) => { a.hidden = false; }); tout.remove(); };
  liste.onclick = async (ev) => {
    const b = ev.target.closest("[data-maybe]");
    if (!b || !d) return;
    b.disabled = true;
    try {
      await api(`/api/decks/${enc(d.id)}/modifier`, { method: "POST", body: { op: "ajouter", nom: b.dataset.maybe, tags: ["Maybeboard"], n: 1 } });
      b.outerHTML = `<span class="badge badge-ok">✓ Maybeboard</span>`;
    } catch (e) { erreur(e); b.disabled = false; }
  };
}

// la page d'une carte, sans compte (PARTAGE.page « carte ») : sa fiche est dans la page ; ses combos viennent de
// Commander Spellbook (par le relais, comme l'appli) et les fiches de leurs cartes du site (fr/cartes/fiches.php)
const RELAIS_SB = "https://relais.atelier-mtg.workers.dev";
async function combosVisiteur(nom) {
  let res = [], erreur = null;
  try {
    const r = await fetch(RELAIS_SB + "/spellbook/variants", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: `card:"${ic_cle(nom)}" legal:commander` }) });
    if (!r.ok) throw new Error(`erreur ${r.status}`);
    res = (await r.json()).results || [];
  } catch (e) { erreur = `Commander Spellbook ne répond pas : ${e instanceof TypeError ? "pas de réseau" : e.message}`; }
  const noms = [...new Set(res.flatMap((c) => (c.uses || []).map((u) => u.card.name)))];
  let I = {};
  if (noms.length) {
    try {
      const r = await fetch(PAGE_CARTES + "fiches.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ noms }) });
      if (r.ok) I = await r.json();
    } catch (_) { /* sans les noms français ni les images */ }
  }
  return window.PAGES.combosCarte(nom, res, I, new Set(), null, new Set(), erreur, [], null);
}

// ---- fiche d'une carte trouvée : grande image, textes, prix du jour, versions, ajout au deck
function ficheRecherche(i, ctx = null) {
  const liste = ctx ? ctx.liste : rch.res.cartes;
  const x = liste[i];
  if (!x) return;
  const d = ctx ? ctx.deck : rch.deck;
  const v = x.versionChoisie || null;
  const image = (v && v.image) || x.image;
  const cher = (x.prix || 0) > BUDGET;
  const texte = (t) => (t || "").split("\n").map((l) => l.trim() === "//" ? "<hr>" : l.trim() ? `<p>${texteMana(l)}</p>` : "").join("");
  const page = lienCarte(x.nom);
  ouvrirModale(`
    ${page ? `<a class="fc-page" href="${esc(page)}" target="_blank" rel="noopener">Page de la carte ↗</a>` : ""}
    <div class="fiche-carte">
      <div class="fc-image">${image ? `<img src="${esc(image)}" alt="${esc(x.nom)}" data-recto="${esc(image)}" data-verso="${esc(v ? "" : x.image_dos || "")}">` : `<div class="sans-image">${esc(x.nom)}</div>`}
        ${v ? "" : boutonVerso(x.image_dos ? { image: x.image_dos, nom: "", type: "" } : null)}
        <div class="fc-version">
          ${v ? `<span class="petit muet">${esc(v.edition)}${v.annee ? " · " + esc(v.annee) : ""}${v.lang === "fr" ? " · en français" : ""}</span>` : x.edition ? `<span class="petit muet">${esc(x.edition.nom)} · ${esc(x.edition.annee)}</span>` : ""}
          <button type="button" class="lien-discret ecrit" data-act="version">${x.versions > 1 ? `${x.versions} versions` : "Changer la version"}</button>
        </div>${flechesFiche(i, liste.length)}</div>
      <div class="fc-infos">
        <div class="fc-tete">
          <div><h2>${esc(x.fr || x.nom)} ${mana(x.cout)}</h2>${x.fr && x.fr !== x.nom ? `<div class="muet">${esc(x.nom)}</div>` : ""}</div>
        </div>
        <div class="petit muet">${esc(x.type_fr || x.type)}${x.pt ? " · " + esc(x.pt) : ""}</div>
        <div class="chiffres" id="rf-prix">
          <span class="badge ${cher ? "badge-cher" : ""}" id="rf-prix-badge" title="Le moins cher, toutes éditions (prix Cardmarket du jour)">${prixRch(x)}</span>
          ${badgesRch(x, d)}
        </div>
        <div class="ou-est petit" hidden></div>
        <div id="rf-assemble"></div>
        ${x.texte_fr || x.texte ? `<div class="texte fs-texte">${texte(x.texte_fr || x.texte)}</div>` : ""}
        ${x.texte_fr && x.texte ? `<details class="petit"><summary>Texte anglais</summary><div class="fs-texte" style="margin-top:.4rem">${texte(x.texte)}</div></details>` : ""}
        <div class="fc-liens">
          ${d && !PARTAGE ? `<a href="#/deck/${enc(d.id)}/combos/${enc(x.nom)}">${ico("combos")}Combos avec cette carte</a>`
            : page ? `<a class="lien-carte vers-page" href="${esc(page)}" data-nom="${esc(x.nom)}">${ico("combos")}Combos avec cette carte</a>` : ""}
          <a href="${esc(lienCardmarket(x.nom))}" id="rf-cardmarket" target="_blank" rel="noopener">${ico("panier")}Cardmarket ↗</a>
          <a href="${esc(lienGatherer(x.nom))}" id="rf-gatherer" target="_blank" rel="noopener">${ico("livre")}Gatherer ↗</a>
        </div>
      </div>
    </div>
    ${BASE_WEB ? `<div class="modale-pied fc-pied">${DEUX_CHOIX()}</div>`
      : piedFiche(d && !PARTAGE ? blocAjoutRch(x, d) : "")}`, (b) => {
    let dest = x.dans === "maybe" ? "deck" : PREF.get("rf-dest", "deck");
    ouEst($(".ou-est", b), x.nom, d && d.id);
    b.addEventListener("click", async (ev) => {
      const s = ev.target.closest("[data-dest]");
      if (s) {
        dest = s.dataset.dest;
        PREF.set("rf-dest", dest);
        $$("[data-dest]", b).forEach((y) => { y.classList.toggle("actif", y === s); y.setAttribute("aria-pressed", y === s); });
        $('[data-act="ajouter"]', b).innerHTML = libelleAjout(x, dest);
        return;
      }
      const a = ev.target.closest("[data-act]");
      if (!a || a.disabled || a.tagName === "A") return;
      const act = a.dataset.act;
      if (act === "fermer") return fermerModale();
      if (act === "prec" || act === "suiv") return ficheRecherche(i + (act === "suiv" ? 1 : -1), ctx);
      if (act === "version") return versionsRecherche(i, ctx);
      if (act === "fiche-deck") return ouvrirCarte(etat.deck.cartes.find((c) => ic_cle(c.nom).toLowerCase() === ic_cle(x.nom).toLowerCase()));
      if (act === "ajouter") {
        const champ = $("#rf-tags", b);
        const tags = champ ? champ.value.split(",").map((t) => t.trim()).filter(Boolean) : [];
        a.disabled = true;
        const res = await ajouterRecherche(x, { maybe: dest === "maybe" && x.dans !== "maybe", tags, n: Math.max(1, +($("#rf-n", b) || {}).value || 1),
          edition: x.versionChoisie ? editionVersion(x.versionChoisie) : null, deck: d });
        if (res) { ficheRecherche(i, ctx); if (ctx && ctx.apres) ctx.apres(res); } else a.disabled = false;      // apres : la liste d'où vient la fiche
      }
    });
    $("#rf-tags", b)?.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); $('[data-act="ajouter"]', b).click(); } });
  }, { focus: false, large: true });
  adresseFiche(x.nom);
  // prix du jour (le plus bas, avec son édition) et lien Gatherer de la carte
  api("/api/carte?nom=" + enc(x.nom)).then((f) => {
    if (!$("#modale .fiche-carte") || liste[i] !== x) return;
    if (f.gatherer) $("#rf-gatherer").href = f.gatherer;
    if (f.assemble) $("#rf-assemble").innerHTML = assembleHtml(f.assemble);
    if (f.prix_lien) $("#rf-cardmarket").href = f.prix_lien;
    if (f.prix == null) return;
    x.prix = f.prix;
    const el = $("#rf-prix-badge");
    el.textContent = `${euros(f.prix)}${f.prix_edition ? " · " + f.prix_edition : ""}`;
    el.classList.toggle("badge-cher", f.prix > BUDGET);
  }).catch(() => {});
}

// « N versions » : la grille des impressions ; la version choisie sert à l'ajout (visuel de la carte dans le deck)
function versionsRecherche(i, ctx = null) {
  const x = (ctx ? ctx.liste : rch.res.cartes)[i];
  ouvrirModale(`<div id="choix-v"></div>`, (b) => {
    choixVersion($("#choix-v", b), {
      nom: x.nom, titre: x.fr || x.nom, actuelle: x.versionChoisie || null, retour: () => ficheRecherche(i, ctx),
      surChoix: (p) => { x.versionChoisie = p || null; ficheRecherche(i, ctx); },
    });
  }, { focus: false, large: true });
}

// ---- un onglet pour le deck, un autre pour la recherche : chaque page se remet à jour quand on y revient
document.addEventListener("visibilitychange", async () => {
  if (document.hidden) return;
  try {
    if (routeHash().startsWith("#/recherche") && rch.deck) {
      const a = await api(`/api/decks/${enc(rch.deck.id)}/apercu`);
      if (a.modifie !== rch.deck.modifie) {
        rch.deck = a;
        majInfosDeck();
        if (rch.crit && rch.crit.r === "1" && $("#modale").hidden) lancerRecherche();
      }
    } else if (routeHash().startsWith("#/deck/") && etat.deck && $("#modale").hidden) {
      const a = await api(`/api/decks/${enc(etat.deck.id)}/apercu`);
      if (a.modifie !== etat.deck.modifie) {
        etat.decks = [];
        const onglet = routeHash().split("/")[3] || "liste";
        if (["liste", "stats", "versions", "historique"].includes(onglet.split("?")[0])) {
          const y = scrollY;
          await route();
          scrollTo(0, y);
        } else toast("Deck modifié dans un autre onglet : recharge la page.", 4500);
      }
    }
  } catch (_) {}
});

// ------------------------------------------------------------------ état de la mise à jour (prix, Game Changers)
// cette page est ouverte : elle le dit à chaque nouvelle, et prévient quand on la ferme (réglage « Arrêter l'Atelier »)
const ID_PAGE = Math.random().toString(36).slice(2, 12);
if (PC) addEventListener("pagehide", () => navigator.sendBeacon("/api/presence/fin", ID_PAGE));

async function suivreMaj() {
  try {
    const e = await api("/api/etat?page=" + ID_PAGE);
    if (e.version && (suivreMaj.version ||= e.version) !== e.version) return location.reload();   // mis à jour tout seul
    const m = e.maj;
    $("#etat-maj").textContent = m.tache
      ? `Mise à jour ${m.tache}${m.total > 1 ? ` ${m.fait}/${m.total}` : ""}…`
      : "";
    $("#btn-rafraichir").disabled = !!m.tache;
  } catch (_) { $("#etat-maj").textContent = "Atelier arrêté ?"; }
  setTimeout(suivreMaj, 3000);
}
$("#btn-rafraichir").addEventListener("click", async () => {
  $("#btn-rafraichir").disabled = true;
  $("#etat-maj").textContent = "Mise à jour…";
  try { await api("/api/rafraichir", { method: "POST" }); } catch (e) { erreur(e); }
});

// ------------------------------------------------------------------ discussion avec Claude
// Une discussion par deck (son historique et son propre contexte Claude), plus une discussion générale.
// On choisit la discussion dans l'en-tête du panneau, depuis n'importe quelle page ; ouvrir un deck (ou le choisir
// comme cible de la recherche) passe à sa discussion. Ailleurs, la discussion choisie reste celle qui était là.
// Les réponses tournent sur le serveur (tâche de fond) : fermer le panneau, changer de page ou d'onglet, ou recharger
// ne les perd pas, et plusieurs decks peuvent attendre une réponse.
// Une réponse se lit comme dans VS Code : le premier message de Claude, puis le détail de son travail dans l'ordre
// (outils et messages intermédiaires, replié une fois la réponse finie), puis sa réponse finale.
const chat = { ouvert: false, charge: false, cle: "", contexte: null, suivi: false, reponse: null, signature: "",
  detailOuvert: true, actif: false, session: false, colle: true, nbMessages: -1 };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
// barre d'avancement remplie à pc %, ou un trait qui va et vient tant que la taille n'est pas connue (pc null) ;
// son animation est calée sur l'horloge : redessinée, elle reprend où elle en était
function barreProg(pc, classe = "") {
  return pc != null ? `<div class="barre-prog ${classe}"><div style="width:${pc}%"></div></div>`
    : `<div class="barre-prog indefinie ${classe}"><div style="animation-delay:-${Math.round(performance.now() % 1400)}ms"></div></div>`;
}
const kTokens = (n) => (n >= 1000 ? Math.round(n / 1000) + " k" : String(n || 0));

function texteRiche(t) {
  // texte simple : on échappe, puis **gras**, `code` et retours à la ligne
  return esc(t).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
}

function pageCourante() {
  if (routeHash().startsWith("#/recherche")) {
    const crit = rch.crit ? resumeCrit(rch.crit) : [];
    return `recherche de cartes${rch.deck ? ` pour le deck « ${rch.deck.id} »` : ""}${crit.length ? " ; critères : " + crit.join(", ") : ""}`
      + (rch.res && rch.res.cartes.length ? ` ; résultats affichés : ${rch.res.cartes.slice(0, 30).map((x) => x.nom).join(", ")}` : "");
  }
  const parts = routeHash().replace(/^#\/?/, "").split("/");
  if (parts[0] === "deck" && parts[1]) return `deck « ${decodeURIComponent(parts[1])} », onglet ${parts[2] || "liste"}`;
  return "accueil (liste des decks)";
}

// discussion de la page affichée : le deck ouvert, sinon la discussion générale ("")
function cleCourante() {
  if (PARTAGE) return PARTAGE.deck || "";
  if (routeHash().startsWith("#/recherche")) return rch.deck ? rch.deck.id : "";
  const parts = routeHash().replace(/^#\/?/, "").split("/");
  return parts[0] === "deck" && parts[1] ? decodeURIComponent(parts[1]) : "";
}
const nomDiscussion = (cle) => (cle ? cle.replace(/^Deck /, "") : "générale");
const qDeck = (cle) => "?deck=" + enc(cle || "");

// le deck de la page de deck affichée, sinon null
function deckDeLaPage() {
  const parts = routeHash().replace(/^#\/?/, "").split("/");
  return parts[0] === "deck" && parts[1] ? decodeURIComponent(parts[1]) : null;
}

function remplirChoixDiscussion(ds) {
  const s = $("#chat-discussion");
  if (!s) return;
  const tri = [...ds].sort((a, b) => recence(b) - recence(a) || a.titre.localeCompare(b.titre));
  s.innerHTML = `<option value="">Générale</option>` + tri.map((d) => `<option value="${esc(d.id)}">${esc(d.titre)}</option>`).join("")
    + (chat.cle && !ds.some((d) => d.id === chat.cle) ? `<option value="${esc(chat.cle)}">${esc(nomDiscussion(chat.cle))}</option>` : "");
  s.value = chat.cle;
}

async function choisirDiscussion(cle) {
  if (cle === chat.cle) return;
  chat.cle = cle;
  PREF.set("chat-discussion", cle);
  if (chat.charge) { try { await afficheHistorique(); } catch (e) { ajouteMessage("outil", "Erreur : " + (e.message || e)); } }
}

// le fil reste collé en bas tant qu'on y est (nouveaux messages, symboles de mana qui se chargent)
function enBas(forcer) {
  const fil = $("#chat-fil");
  if (!fil) return;
  if (forcer) chat.colle = true;
  if (chat.colle) fil.scrollTop = fil.scrollHeight;
}

function ajouteMessage(role, texte) {
  const div = document.createElement("div");
  div.className = "msg msg-" + role;
  div.innerHTML = role === "claude" ? texteRiche(texte) : esc(texte);
  $("#chat-fil").appendChild(div);
  enBas();
  return div;
}

// les réponses d'avant les étapes : leurs outils, puis leur texte
const etapesDe = (m) => m.etapes
  || [...(m.outils || []).map((texte) => ({ type: "outil", texte })), ...(m.texte ? [{ type: "texte", texte: m.texte }] : [])];

// « 3 lectures · 2 commandes · 1 modification · 2 messages »
function resumeEtapes(es) {
  const n = {};
  for (const e of es) {
    const k = e.type === "texte" ? "message" : /^lit /.test(e.texte) ? "lecture" : /^(modifie|écrit) /.test(e.texte) ? "modification"
      : /^lance/.test(e.texte) ? "commande" : /^cherche/.test(e.texte) ? "recherche" : /^consulte/.test(e.texte) ? "page web" : "action";
    n[k] = (n[k] || 0) + 1;
  }
  return ["lecture", "recherche", "page web", "commande", "modification", "action", "message"].filter((k) => n[k])
    .map((k) => `${n[k]} ${(n[k] > 1 ? k.replace(/^(\S+)/, "$1s") : k).replace(" ", " ")}`).join(" · ");
}

// une réponse : le texte avant le premier outil, le détail (du premier au dernier outil), le texte après le dernier outil
function htmlReponse(etapes, actif = false, mode = "") {
  const es = etapes.filter((e) => e.type === "outil" || (e.texte || "").trim());
  const i = es.findIndex((e) => e.type === "outil");
  const j = es.length - 1 - [...es].reverse().findIndex((e) => e.type === "outil");
  const debut = i < 0 ? [] : es.slice(0, i), milieu = i < 0 ? [] : es.slice(i, j + 1), fin = i < 0 ? es : es.slice(j + 1);
  const bulle = (e) => `<div class="msg msg-claude">${texteRiche(e.texte.trim())}</div>`;
  const refus = milieu.filter((e) => e.refus).length;       // outils que Claude Code lui a refusés
  return debut.map(bulle).join("")
    + (milieu.length ? `<details class="etapes"${actif && chat.detailOuvert ? " open" : ""}><summary>${esc(resumeEtapes(milieu))}`
      + `${refus ? ` · <span class="etape-refus">${refus} refusé${refus > 1 ? "s" : ""}</span>` : ""}</summary>`
      + `<div class="etapes-corps">${milieu.map((e) => e.type === "outil"
        ? `<div class="etape-outil${e.refus ? " etape-refus" : ""}">${esc(e.texte)}${e.refus ? " — refusé" : ""}</div>`
        : `<div class="etape-texte">${texteRiche(e.texte.trim())}</div>`).join("")}</div></details>` : "")
    + fin.map(bulle).join("")
    + (actif ? `<div class="msg-attente">${mode === "compact" ? "Compactage…" : "Claude réfléchit…"}</div>` : "");
}

function blocReponse(etapes) {
  const div = document.createElement("div");
  div.className = "reponse";
  div.innerHTML = htmlReponse(etapes);
  return div;
}

function boutonEnvoyer(enCours) {
  chat.actif = enCours;
  const b = $("#chat-envoyer");
  if (!b) return;
  b.innerHTML = enCours ? ico("arreter") + "Arrêter" : ico("envoyer") + "Envoyer";
  b.classList.toggle("btn-accent", !enCours);
  $("#chat-compacter").disabled = enCours || !chat.session;
}

async function afficheHistorique() {
  let ds = await listeDecks().catch(() => null);
  if (ds && chat.cle && !ds.some((d) => d.id === chat.cle)) {     // deck tout juste créé, ou supprimé depuis
    etat.decks = [];
    ds = await listeDecks().catch(() => null);
    if (ds && !ds.some((d) => d.id === chat.cle)) { chat.cle = ""; PREF.set("chat-discussion", ""); }
  }
  const cle = chat.cle;
  const h = await api("/api/discussion" + qDeck(cle));
  if (cle !== chat.cle) return h;                 // on a changé de discussion entre-temps
  remplirChoixDiscussion(ds || etat.decks);
  const fil = $("#chat-fil");
  fil.innerHTML = "";
  chat.reponse = null;
  if (h.hors_ligne) ajouteMessage("outil", "Ton PC ne répond pas : allume-le ou lance « Atelier MTG ».");
  else if (!h.disponible) ajouteMessage("outil", "Claude Code est introuvable sur ce PC : installe-le (code.claude.com/docs/fr/setup), puis connecte-toi avec ton abonnement Claude.");
  for (const m of h.messages) {
    if (m.role === "moi") ajouteMessage("moi", m.texte);
    else if (m.role === "compact") ajouteMessage("compact", `Discussion compactée · ${kTokens(m.avant)} → ${kTokens(m.apres)} tokens`);
    else fil.appendChild(blocReponse(etapesDe(m)));
  }
  chat.session = h.session;
  chat.nbMessages = h.messages.length;
  $("#chat-contexte").textContent = h.contexte ? `· ${kTokens(h.contexte)} tokens` : "";
  boutonEnvoyer(h.en_cours.actif);
  if (h.en_cours.actif) { afficheEnCours(h.en_cours); suivreChat(); }
  enBas(true);
  requestAnimationFrame(() => requestAnimationFrame(() => enBas()));   // après la pose des symboles de mana
  return h;
}

// la page a changé : en arrivant sur un deck, le panneau passe à sa discussion ; ailleurs, il garde celle choisie
async function changerDiscussion() {
  const ctx = deckDeLaPage();
  const arrivee = ctx !== null && ctx !== chat.contexte;
  chat.contexte = ctx;
  if (arrivee && ctx !== chat.cle) await choisirDiscussion(ctx);
  else if (chat.charge) listeDecks().then(remplirChoixDiscussion).catch(() => {});   // un deck a pu être créé ou supprimé
}

// retour sur cet onglet du navigateur : le panneau reprend l'état ouvert ou fermé des autres onglets, la discussion du
// deck affiché, et ce qui a été dit ou lancé depuis un autre onglet. Les réponses en cours ailleurs continuent.
async function retourOnglet() {
  if (document.hidden || retourOnglet.enCours) return;
  retourOnglet.enCours = true;
  try {
    let ouvert = chat.ouvert;
    try { ouvert = !!localStorage.getItem("chat-ouvert"); } catch (_) {}
    chat.contexte = null;
    await changerDiscussion();
    if (ouvert !== chat.ouvert) await basculeChat(ouvert);
    else if (chat.charge) {
      const h = await api("/api/discussion" + qDeck(chat.cle));
      if (h.messages.length !== chat.nbMessages || h.en_cours.actif !== chat.actif) await afficheHistorique();
    }
    const s = await api("/api/discussion/en-cours");
    if (s.actives.length) suivreChat();
  } catch (_) {
  } finally { retourOnglet.enCours = false; }
}

// ---- le modèle et l'effort de la discussion, comme le menu de Claude Code : sa liste (discussion.modeles), gardée
// ici pour que le bouton soit juste dès son affichage ; un module d'avant 2.11 n'a pas de liste : les trois familles
const EFFORTS = { low: "Faible", medium: "Moyen", high: "Élevé", xhigh: "Très élevé", max: "Max" };
const MODELES_ANCIENS = ["Opus", "Sonnet", "Haiku"].map((nom) => ({ valeur: nom.toLowerCase(), nom, detail: "", plus: false, efforts: [], effort: null }));
function lireReglage(k, defaut) {
  try { const v = localStorage.getItem(k); return v === null ? defaut : JSON.parse(v); } catch (_) { return defaut; }
}
function ecrireReglage(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
function chatModeles() { return chat.modeles && chat.modeles.length ? chat.modeles : MODELES_ANCIENS; }
function chatModele() {
  const l = chatModeles();
  return l.find((m) => m.valeur === chat.modele) || l.find((m) => m.valeur === "default") || l[0];
}
const libelleModele = (m) => (m.valeur === "default" && m.detail ? m.detail : m.nom);
// [niveau, choisi ici] : celui choisi pour ce modèle dans l'Atelier, sinon celui réglé dans Claude Code
function chatEffort(m = chatModele()) {
  const c = (chat.efforts || {})[m.valeur];
  return c && m.efforts.includes(c) ? [c, true] : [m.effort || null, false];
}
function effortEnvoye() { const [n, ici] = chatEffort(); return ici ? n : ""; }
async function chargerModeles() {
  const r = await api("/api/discussion/modeles");
  if (!r || !Array.isArray(r.modeles)) return;     // le PC ne répond pas (le site sans lui) : la liste gardée reste
  chat.modeles = r.modeles.length ? r.modeles : null;
  ecrireReglage("chat-modeles", chat.modeles);
  const b = $("#chat-modele");
  if (b) b.textContent = libelleModele(chatModele());
  if (!$("#chat-menu").hidden) dessinerMenuModele();
}
async function preparerModeles() {
  if (chat.modeles === undefined) {
    chat.modeles = lireReglage("chat-modeles", null);
    const v = (() => { try { return localStorage.getItem("chat-modele"); } catch (_) { return null; } })();
    chat.modele = v && v.startsWith('"') ? lireReglage("chat-modele", "default") : v || "default";   // avant 2.11 : sans JSON
    chat.efforts = lireReglage("chat-efforts", {});
    if (!$("#chat-menu")) document.body.insertAdjacentHTML("beforeend", `<div class="menu chat-menu" id="chat-menu" role="menu" hidden></div>`);
    $("#chat-menu").addEventListener("click", cliqueMenuModele);
    $("#chat-menu").addEventListener("keydown", toucheMenuModele);
    const charge = chargerModeles().catch((e) => { if (e && e.statut === 404) chat.modeles = null; });   // module d'avant 2.11
    if (!chat.modeles) await charge;                // la première fois : le bouton attend la vraie liste
  } else chargerModeles().catch((e) => { if (e && e.statut === 404) chat.modeles = null; });
}
function dessinerMenuModele() {
  const m = $("#chat-menu"), choisi = chatModele(), liste = chatModeles();
  const ligne = (x) => `<button type="button" role="menuitemradio" aria-checked="${x === choisi}" data-modele="${esc(x.valeur)}">
    <span class="chat-menu-nom">${esc(x.nom)}${x.detail ? ` <span class="muet">${esc(x.detail)}</span>` : ""}</span>${x === choisi ? ico("coche") : ""}</button>`;
  const plus = liste.filter((x) => x.plus), ouvert = chat.plusOuvert || choisi.plus;
  let h = `<div class="menu-titre">Modèle</div>${liste.filter((x) => !x.plus).map(ligne).join("")}`;
  if (plus.length) {
    h += `<button type="button" class="chat-menu-plus${ouvert ? " ouvert" : ""}" aria-expanded="${ouvert}">Plus de modèles${ico("chevron")}</button>`;
    if (ouvert) h += plus.map(ligne).join("");
  }
  if (choisi.efforts.length) {
    const [niv] = chatEffort(choisi), rang = choisi.efforts.indexOf(niv);
    h += `<hr class="menu-sep"><div class="chat-effort"><span>Effort <span class="muet">(${niv ? EFFORTS[niv] : "par défaut"})</span></span>
      <div class="chat-effort-piste" role="radiogroup" aria-label="Effort">${choisi.efforts.map((e, i) =>
        `<button type="button" role="radio" aria-checked="${i === rang}" aria-label="${EFFORTS[e]}" title="${EFFORTS[e]}" data-effort="${e}"
          class="${i < rang ? "plein" : i === rang ? "plein curseur" : ""}" tabindex="${i === (rang < 0 ? 0 : rang) ? 0 : -1}"></button>`).join("")}</div></div>`;
  }
  m.innerHTML = h;
}
function placerMenuModele() {
  const m = $("#chat-menu"), r = $("#chat-modele").getBoundingClientRect();
  m.style.maxHeight = innerHeight - 16 + "px";
  const w = m.offsetWidth, hh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + "px";
  m.style.top = (r.bottom + 4 + hh <= innerHeight - 8 ? r.bottom + 4 : Math.max(8, innerHeight - hh - 8)) + "px";
}
function ouvrirMenuModele() {
  cacherApercu();
  fermerMenu();
  dessinerMenuModele();
  $("#chat-menu").hidden = false;
  $("#chat-modele").setAttribute("aria-expanded", "true");
  placerMenuModele();
  const coche = $('#chat-menu [aria-checked="true"]');
  if (coche) coche.focus({ preventScroll: true });
}
function fermerMenuModele() {
  const m = $("#chat-menu");
  if (!m || m.hidden) return;
  m.hidden = true;
  const b = $("#chat-modele");
  if (b) b.setAttribute("aria-expanded", "false");
}
function choisirEffort(e) {
  const m = chatModele();
  chat.efforts = { ...chat.efforts, [m.valeur]: e };
  ecrireReglage("chat-efforts", chat.efforts);
  dessinerMenuModele();
  const b = $(`#chat-menu [data-effort="${e}"]`);
  if (b) b.focus({ preventScroll: true });
}
function cliqueMenuModele(ev) {
  const b = ev.target.closest("button");
  if (!b) return;
  if (b.dataset.modele) {
    chat.modele = b.dataset.modele;
    ecrireReglage("chat-modele", chat.modele);
    $("#chat-modele").textContent = libelleModele(chatModele());
    dessinerMenuModele();
  } else if (b.classList.contains("chat-menu-plus")) {
    chat.plusOuvert = !b.classList.contains("ouvert");
    dessinerMenuModele();
  } else if (b.dataset.effort) choisirEffort(b.dataset.effort);
  placerMenuModele();
  const f = $("#chat-menu").querySelector(b.dataset.modele ? `[data-modele="${CSS.escape(b.dataset.modele)}"]` : ".chat-menu-plus");
  if (f && !b.dataset.effort) f.focus({ preventScroll: true });
}
function toucheMenuModele(ev) {
  if (ev.key === "Escape") { ev.preventDefault(); fermerMenuModele(); $("#chat-modele").focus(); return; }
  const e = ev.target.dataset && ev.target.dataset.effort;
  if (e && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) {
    ev.preventDefault();
    const l = chatModele().efforts, i = l.indexOf(e) + (ev.key === "ArrowRight" ? 1 : -1);
    if (i >= 0 && i < l.length) choisirEffort(l[i]);
  }
}
// le chemin du clic tel qu'au départ : un bouton du menu, redessiné entre-temps, n'est plus dans la page
document.addEventListener("click", (ev) => {
  if (!ev.composedPath().some((n) => n.id === "chat-menu" || n.id === "chat-modele")) fermerMenuModele();
});
addEventListener("resize", fermerMenuModele);

async function montageChat() {
  const a = $("#chat");
  if (!PARTAGE) await preparerModeles();
  a.innerHTML = `
    <div class="chat-tete">
      <select id="chat-discussion" class="btn btn-petit chat-choix" aria-label="Discussion"></select>
      <div>
        <button type="button" id="chat-modele" class="btn btn-petit chat-modele-btn" aria-haspopup="true" aria-expanded="false"
          title="Modèle">${esc(libelleModele(chatModele()))}</button>
        <button class="btn btn-petit btn-discret" id="chat-nouvelle" title="Effacer cette discussion et repartir de zéro">${ico("crayon")}Nouvelle</button>
        <button class="btn btn-petit btn-discret btn-icone" id="chat-fermer" aria-label="Fermer">${ico("fermer")}</button>
      </div>
    </div>
    <div class="chat-fil" id="chat-fil" aria-live="polite"></div>
    <div class="chat-saisie">
      <textarea id="chat-saisie" placeholder="Écris à Claude…"></textarea>
      <div class="form-ligne" style="margin:0;justify-content:space-between">
        <button class="btn btn-petit btn-discret" id="chat-compacter" title="/compact">${ico("compacter")}Compacter <span class="muet" id="chat-contexte"></span></button>
        <button class="btn btn-accent" id="chat-envoyer">${ico("envoyer")}Envoyer</button>
      </div>
    </div>`;
  if (PARTAGE) {                                   // page partagée : le panneau en vitrine, grisé
    $$(".chat-tete select, #chat-modele, #chat-nouvelle, #chat-fil, .chat-saisie", a).forEach((x) => { x.classList.add("vitrine-fond"); x.inert = true; });
    a.insertAdjacentHTML("beforeend", invitation("Discussion avec Claude",
      "Dans l'Atelier MTG, gratuit, avec un compte et le module Claude sur son PC Windows (abonnement Claude)."));
    $("#chat-fermer").onclick = () => basculeChat(false);
    chat.charge = true;
    return;
  }
  $("#chat-modele").onclick = () => ($("#chat-menu").hidden ? ouvrirMenuModele() : fermerMenuModele());
  $("#chat-fermer").onclick = () => basculeChat(false);
  $("#chat-discussion").onchange = (ev) => choisirDiscussion(ev.target.value);
  $("#chat-nouvelle").onclick = async () => {
    if (!confirm(`Effacer la discussion ${nomDiscussion(chat.cle)} ?`)) return;
    try {
      await api("/api/discussion/nouvelle", { method: "POST", body: { deck: chat.cle } });
      await afficheHistorique();
    } catch (e) { erreur(e); }
  };
  $("#chat-envoyer").onclick = () => (chat.actif ? arreterChat() : envoyerChat());
  $("#chat-compacter").onclick = compacterChat;
  $("#chat-saisie").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); envoyerChat(); }
  });
  const fil = $("#chat-fil");
  fil.addEventListener("scroll", () => { chat.colle = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 60; }, { passive: true });
  fil.addEventListener("load", () => enBas(), true);              // une image (symbole de mana) vient d'arriver
  fil.addEventListener("toggle", (ev) => { if (chat.reponse && chat.reponse.contains(ev.target)) chat.detailOuvert = ev.target.open; }, true);
  chat.charge = true;
  await afficheHistorique();
}

// réponse en cours dans la discussion affichée, redessinée à chaque nouveauté
function afficheEnCours(s) {
  if (!chat.charge) return;
  if (!chat.reponse || !chat.reponse.isConnected) {
    chat.reponse = document.createElement("div");
    chat.reponse.className = "reponse";
    chat.signature = "";
    $("#chat-fil").appendChild(chat.reponse);
  }
  const sig = s.mode + JSON.stringify(s.etapes);
  if (sig !== chat.signature) {
    chat.signature = sig;
    chat.reponse.innerHTML = htmlReponse(s.etapes, true, s.mode);
  }
  boutonEnvoyer(true);
  enBas();
}

function boutonDiscussion(actives) {
  const b = $("#btn-chat");
  b.classList.toggle("travaille", actives.length > 0);
  b.innerHTML = ico("discussion") + `<span class="txt">${esc(!actives.length ? "Demander à Claude"
    : actives.length > 1 ? `Claude répond (${actives.length})…` : `Claude répond${actives[0] ? " · " + nomDiscussion(actives[0]) : ""}…`)}</span>`;
}

// une réponse vient de se terminer dans la discussion « cle »
async function reponseFinie(cle) {
  let s = {};
  try { s = await api("/api/discussion/en-cours" + qDeck(cle)); } catch (_) {}
  if (chat.charge && cle === chat.cle) {
    await afficheHistorique();                    // la réponse enregistrée, telle qu'elle restera
    if (s.erreur) ajouteMessage("outil", "Erreur : " + s.erreur);
  }
  if (!chat.ouvert || cle !== chat.cle) {
    $("#btn-chat").classList.add("nouveau");
    toast(s.mode === "compact" ? `Discussion ${nomDiscussion(cle)} compactée.` : `Claude a répondu dans la discussion ${nomDiscussion(cle)}.`, 5000);
  }
  if ((s.outils || []).some((o) => /^(modifie|écrit|lance)/.test(o))) { etat.decks = []; route(); }   // un deck a peut-être changé
}

// suit toutes les réponses en cours (une par discussion au plus), que le panneau soit ouvert ou non
async function suivreChat() {
  if (chat.suivi) return;
  chat.suivi = true;
  let avant = [], echecs = 0;
  try {
    for (;;) {
      let s;
      try { s = await api("/api/discussion/en-cours" + qDeck(chat.cle)); echecs = 0; }
      catch (_) { if (++echecs > 10) break; await attendre(2000); continue; }
      for (const k of avant) if (!s.actives.includes(k)) await reponseFinie(k);
      avant = s.actives;
      boutonDiscussion(s.actives);
      if (s.actif) afficheEnCours(s);
      if (!s.actives.length) break;
      await attendre(600);
    }
  } finally {
    chat.suivi = false;
    boutonDiscussion([]);
  }
}

async function basculeChat(ouvrir) {
  chat.ouvert = ouvrir ?? !chat.ouvert;
  $("#chat").hidden = !chat.ouvert;
  if (chat.ouvert) $("#btn-chat").classList.remove("nouveau");
  try { localStorage.setItem("chat-ouvert", chat.ouvert ? "1" : ""); } catch (_) {}
  if (chat.ouvert && !chat.charge) await montageChat();
  else if (chat.ouvert) enBas(true);
}

async function ouvrirChat(texte) {
  if (TELEPHONE && !TELEPHONE.pc) return surPC("claude");
  const ctx = deckDeLaPage();
  if (ctx !== null) await choisirDiscussion(ctx);      // « Expliquer avec Claude » : la discussion du deck affiché
  await basculeChat(true);
  const t = $("#chat-saisie");
  t.value = texte || "";
  t.focus();
}

async function envoyerChat() {
  const t = $("#chat-saisie");
  const message = t.value.trim();
  if (!message || chat.actif) return;
  try {
    const s = await api("/api/discussion", { method: "POST", body: { message, page: pageCourante(), modele: chatModele().valeur,
      effort: effortEnvoye(), deck: chat.cle } });
    t.value = "";
    ajouteMessage("moi", message);
    chat.reponse = null;
    chat.detailOuvert = true;
    chat.nbMessages++;
    afficheEnCours(s);
    enBas(true);
    suivreChat();
  } catch (e) {
    ajouteMessage("outil", "Erreur : " + (e.message || e));
  }
}

async function compacterChat() {
  if (chat.actif || !chat.session) return;
  try {
    const s = await api("/api/discussion/compacter", { method: "POST", body: { deck: chat.cle, modele: chatModele().valeur,
      effort: effortEnvoye() } });
    chat.reponse = null;
    afficheEnCours(s);
    enBas(true);
    suivreChat();
  } catch (e) {
    ajouteMessage("outil", "Erreur : " + (e.message || e));
  }
}

async function arreterChat() {
  if (!confirm("Arrêter la réponse de Claude ?")) return;
  try { await api("/api/discussion/arreter", { method: "POST", body: { deck: chat.cle } }); } catch (e) { erreur(e); }
}

// connecté, sur une page du site ou d'un deck (son panneau n'y serait qu'une vitrine) : la discussion dans son appli
$("#btn-chat")?.addEventListener("click", () => {
  if (!PARTAGE || !document.documentElement.classList.contains("connecte")) return basculeChat();
  try { sessionStorage.setItem(CLAUDE_DEMANDE, "1"); } catch (_) { /* stockage refusé : l'appli s'ouvre sans Claude */ }
  location.href = MES_DECKS_URL + "#/accueil";
});
// « Appliquer au deck dans l'Atelier » (l'outil Terrains d'un deck, sur le site : blocDeckTerrains) : les terrains à avoir,
// gardés pour l'appli, qui les met dans le deck à son ouverture, par ses propres modifications (tags, éditions, Achats et
// historique suivent). Des nombres à atteindre, pas des écarts : la même demande refaite ne change plus rien.
const APPLIQUER = "atelier-appliquer";
async function appliquerDemande(a = null) {
  if (!a) {
    try { a = JSON.parse(localStorage.getItem(APPLIQUER) || "null"); if (a) localStorage.removeItem(APPLIQUER); } catch (_) { return; }
    if (!a || typeof a.deck !== "string" || !(Date.now() - (a.quand || 0) < 30 * 60e3)) return;
  }
  try {
    // juste après l'ouverture, la base de cartes n'est pas encore lue : les fiches des terrains ajoutés viennent d'elle
    if (TELEPHONE.chargerBase) await Promise.race([TELEPHONE.chargerBase(), new Promise((r) => setTimeout(r, 8000))]);
    const n = await appliquerTerrains(a.deck, a.terrains || {}, a.bases || {});
    toast(n ? `Terrains appliqués : ${n} modification${n > 1 ? "s" : ""}.` : "Ce deck a déjà ces terrains.", 5000);
  } catch (e) {                                    // coupé en route (réseau) : la même demande finit le travail
    console.error(e);
    toast(`Terrains : ${e.message || e}`, 10000, ["Réessayer", async () => { await appliquerDemande(a); route(); }]);
  }
  return true;
}
// les lignes du deck changées une à une : un terrain qui part laisse sa ligne (et ses tags) à celui qui arrive ; les
// terrains de base, par couleur (enneigés compris) ; un terrain ajouté prend les tags des autres. Renvoie le nombre
// de modifications
async function appliquerTerrains(id, terrains, bases) {
  let d = await api(`/api/decks/${enc(id)}`), n = 0;
  const ranger = PREF.get("ranger-classeur", "") || undefined;
  const ecrire = async (corps) => { d = await api(`/api/decks/${enc(id)}/modifier`, { method: "POST", body: { ranger, ...corps } }); n++; };
  const cle = (nom) => String(nom).split(" // ")[0].trim().toLowerCase();
  const lignes = () => d.cartes.filter((c) => !["Maybeboard", "Commander"].includes(c.cat));
  const couleurBase = (c) => NOMS_BASES.get(cle(c.nom));
  const propres = (tags) => (tags || []).filter((t) => t !== "Commander" && t !== "Maybeboard");
  // les tags d'un terrain du deck : ceux d'un terrain qui part, sinon d'un terrain de base
  let tags = null;
  const noterTags = (c) => { if (tags == null && c) tags = propres(c.tags); };
  const moins = (c, k) => (c.n > k ? ecrire({ op: "quantite", nom_actuel: c.nom, n: c.n - k }) : ecrire({ op: "retirer", nom_actuel: c.nom }));
  const plus = [], partent = [];
  for (const [nom, vise] of Object.entries(terrains)) {
    const l = lignes().filter((c) => cle(c.nom) === cle(nom)), a = l.reduce((s, c) => s + c.n, 0);
    if (vise > a) plus.push([nom, vise - a, l[0]]);
    else if (vise < a) partent.push([nom, a - vise]);
  }
  for (const [nom, k0] of partent) {
    let k = k0;
    for (const c of lignes().filter((x) => cle(x.nom) === cle(nom))) {
      if (k <= 0) break;
      noterTags(c);
      const p = c.n === 1 && plus.findIndex(([, m, dans]) => m === 1 && !dans);
      if (p !== false && p >= 0) { await ecrire({ op: "remplacer", nom_actuel: c.nom, nom: plus.splice(p, 1)[0][0] }); k--; continue; }
      const r = Math.min(k, c.n);
      await moins(c, r);
      k -= r;
    }
  }
  noterTags(lignes().find((c) => couleurBase(c)));
  for (const [nom, k, dans] of plus) {
    if (dans) await ecrire({ op: "quantite", nom_actuel: dans.nom, n: dans.n + k });
    else await ecrire({ op: "ajouter", nom, n: k, tags: tags || [] });
  }
  for (const [c, vise] of Object.entries(bases)) {
    if (!TYPES_TERRAIN[c]) continue;
    const l = () => lignes().filter((x) => couleurBase(x) === c).sort((x, y) => (x.nom === TYPES_TERRAIN[c][0] ? -1 : 0) - (y.nom === TYPES_TERRAIN[c][0] ? -1 : 0));
    let k = Math.max(0, +vise || 0) - l().reduce((s, x) => s + x.n, 0);
    for (let g = 0; k < 0 && g < 20; g++) { const x = l()[0], r = Math.min(-k, x.n); await moins(x, r); k += r; }
    if (k > 0) {
      const x = l()[0];
      if (x) await ecrire({ op: "quantite", nom_actuel: x.nom, n: x.n + k });
      else await ecrire({ op: "ajouter", nom: TYPES_TERRAIN[c][0], n: k, tags: tags || [] });
    }
  }
  return n;
}
// l'appli prête : la discussion demandée depuis une page du site, ou de quoi relier le module Claude de ce PC (ouvrirChat)
async function claudeDemande() {
  let oui = false;
  try { oui = !!sessionStorage.getItem(CLAUDE_DEMANDE); sessionStorage.removeItem(CLAUDE_DEMANDE); } catch (_) { return; }
  if (!oui || claudeMasque()) return;
  await TELEPHONE.chercherPc();
  ouvrirChat();
}
// l'appli : la table de jeu s'ouvre dans le même onglet (l'appli installée sur iPhone n'en ouvre pas d'autre qui voie ses
// decks), une fois le deck et ses jetons gardés pour elle (telephone.js › preparerJeu, jouer-appli.js)
async function ouvrirJeu(id) {
  toast("Préparation de la table…");
  try { await TELEPHONE.preparerJeu(id); location.href = `${RACINE_APPLI}jouer/?deck=${enc(id)}`; } catch (e) { erreur(e); }
}
// téléphone : un élément « à faire sur le PC » dit où le faire, au lieu d'agir
if (TELEPHONE) document.addEventListener("click", (ev) => {
  const j = ev.target.closest("[data-jouer]");
  if (j) { ev.preventDefault(); ouvrirJeu(j.dataset.jouer); return; }
  const el = ev.target.closest("[data-pc]");
  if (!el) return;
  if (TELEPHONE.pc && ["claude", "synergies"].includes(el.dataset.pc)) return;     // l'Atelier de ce PC le fait
  ev.preventDefault();
  ev.stopImmediatePropagation();
  surPC(el.dataset.pc);
}, true);
// la discussion avec Claude : sur le PC, et dans l'appli en ligne quand l'Atelier de ce PC est là (telephone.js › pont)
function demarrerChat() {
  if (chat.demarre) return;
  chat.demarre = true;
  chat.contexte = deckDeLaPage();
  chat.cle = chat.contexte ?? PREF.get("chat-discussion", "");
  window.addEventListener("hashchange", changerDiscussion);
  document.addEventListener("visibilitychange", retourOnglet);
  window.addEventListener("focus", retourOnglet);
  try { if (localStorage.getItem("chat-ouvert")) basculeChat(true); } catch (_) {}
  api("/api/discussion/en-cours").then((s) => { if (s.actives.length) suivreChat(); }).catch(() => {});   // une réponse tournait déjà
}
if (PC) demarrerChat();
window.quandPc = () => {
  const retour = chat.demarre;                    // le PC revient (veille…) : la discussion affichée sans lui se recharge
  demarrerChat();
  document.documentElement.classList.add("avec-pc");
  if (TELEPHONE.pret) route();
  bandeauModule();
  if (retour && chat.charge) afficheHistorique().catch(() => {});
};
// sur le site, le module Claude de ce PC en retard d'une version (telephone.js › majModule) : « Mettre à jour » le lui
// fait installer par le pont, sans ouvrir d'onglet ; il redémarre, et le bandeau part quand il revient à jour (quandPc).
// Un module d'avant 2.6.5 : sa page, qui l'installe (son bandeau, verifierVersion), s'ouvre dans un onglet
function bandeauModule() {
  const m = TELEPHONE.majModule && TELEPHONE.majModule();
  const deja = $("#bandeau-maj");
  if (!m && deja) {
    if (deja.classList.contains("en-cours")) toast("Module Claude à jour");
    deja.remove();
  }
  if (!m || deja) return;
  try { if (sessionStorage.getItem("maj-plus-tard") === m.version) return; } catch (_) {}
  $(".barre").insertAdjacentHTML("afterend", `<div class="bandeau-maj" id="bandeau-maj" role="status">
    <p class="maj-texte"><strong><span class="maj-large">Nouvelle version du module Claude</span><span class="maj-etroit">Module Claude</span> ${esc(m.version)}</strong></p>
    <div class="maj-actions">
      <button class="btn btn-accent btn-petit" id="maj-installer">${ico("telecharger")}Mettre à jour</button>
      <button class="btn btn-petit btn-discret" id="maj-plus-tard" aria-label="Plus tard">${ico("fermer")}<span class="maj-large">Plus tard</span></button>
    </div>
  </div>`);
  const b = $("#bandeau-maj"), actions = $(".maj-actions", b);
  const fermer = () => { try { sessionStorage.setItem("maj-plus-tard", m.version); } catch (_) {} b.remove(); };
  const etape = (t) => { b.classList.add("en-cours"); actions.innerHTML = `<span class="maj-etape">${t}</span>`; };
  const echec = (t) => { b.classList.remove("en-cours"); actions.innerHTML = `<span class="erreur petit">${esc(t)}</span>`; };
  $("#maj-plus-tard").onclick = fermer;
  $("#maj-installer").onclick = async () => {
    if (!m.pont) { window.open(m.adresse, "_blank", "noopener"); fermer(); return; }
    etape("Mise à jour…");
    try { await TELEPHONE.installerModule(); }
    catch (e) {
      if (e.statut === 423) { fermer(); return toast(e.message); }     // occupé : il s'installera seul après
      if (e.statut !== 0 && !e.absent) return echec(e.message || String(e));   // coupé : il redémarre déjà
    }
    etape("Redémarrage…");
    setTimeout(() => { if (b.isConnected && b.classList.contains("en-cours")) echec("Le module ne redémarre pas : relance « Atelier MTG » sur ce PC."); }, 300000);
  };
}

route();
if (PC) suivreMaj();
// les préférences, demandées une fois : fermeture de la page, visuel par défaut des cartes, Universes Beyond ; pas
// par-dessus le bandeau d'une nouvelle version (la page s'ouvre souvent pour elle, depuis le site), mais après la mise à jour
const demanderPreferences = () => api("/api/options")
  .then((o) => { if (!o.preferences && $("#modale").hidden) modalePreferences(o); }).catch(() => {});

// nouvelle version de l'Atelier (mise_a_jour.py) : un bandeau propose de l'installer ; l'Atelier redémarre et la page se
// recharge. true : le bandeau est là
async function verifierVersion() {
  let v;
  try { v = await api("/api/version"); } catch (_) { return false; }
  versionAtelier = v.version;
  const d = v.disponible;
  if (!d || $("#bandeau-maj")) return !!d;
  try { if (sessionStorage.getItem("maj-plus-tard") === d.version) return false; } catch (_) {}
  // une ligne sous l'en-tête : la version, ses nouveautés (en entier au survol), les deux boutons ; pendant la mise à
  // jour, la barre garde sa hauteur (une roue à la place des boutons, un trait qui défile dessous)
  $(".barre").insertAdjacentHTML("afterend", `<div class="bandeau-maj" id="bandeau-maj" role="status">
    <p class="maj-texte"><strong><span class="maj-large">Nouvelle version</span><span class="maj-etroit">Version</span> ${esc(d.version)}</strong>${d.nouveautes
      ? `<span class="maj-nouveautes" title="${esc(d.nouveautes)}">${esc(d.nouveautes)}</span>` : ""}</p>
    <div class="maj-actions">
      <button class="btn btn-accent btn-petit" id="maj-installer">${ico("telecharger")}Mettre à jour</button>
      <button class="btn btn-petit btn-discret" id="maj-plus-tard" aria-label="Plus tard">${ico("fermer")}<span class="maj-large">Plus tard</span></button>
    </div>
  </div>`);
  const b = $("#bandeau-maj"), actions = $(".maj-actions", b);
  const etape = (t) => { b.classList.add("en-cours"); actions.innerHTML = `<span class="maj-etape">${t}</span>`; };
  const echec = (t) => { b.classList.remove("en-cours"); actions.innerHTML = `<span class="erreur petit">${esc(t)}</span>`; };
  $("#maj-plus-tard").onclick = () => { try { sessionStorage.setItem("maj-plus-tard", d.version); } catch (_) {} b.remove(); };
  $("#maj-installer").onclick = async () => {
    etape("Mise à jour…");
    try {
      const r = await api("/api/mise-a-jour", { method: "POST", body: {} });
      etape("Redémarrage…");
      for (let i = 0; i < 90; i++) {
        await attendre(1000);
        try { if ((await api("/api/version")).version === r.version) return location.reload(); } catch (_) {}
      }
      echec("L'Atelier ne redémarre pas : relance-le depuis le raccourci du bureau.");
    } catch (e) {
      echec(e.message || e);
    }
  };
  return true;
}
if (PC) {
  verifierVersion().then((maj) => { if (!maj) setTimeout(demanderPreferences, 800); });
  setTimeout(verifierVersion, 30000);                // l'Atelier lit le dépôt quelques secondes après son lancement
  setInterval(verifierVersion, 3 * 3600 * 1000);
}
// le navigateur garde la page « L'Atelier n'est pas lancé » (avec de quoi le lancer) pour quand l'adresse ne répond plus (sw.js)
if (PC && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  caches.open("atelier-eteint").then((c) => c.add("/eteint")).catch(() => {});     // sa version du jour : bouton Lancer ou non
}

// ------------------------------------------------------------------ les blocs interactifs des articles
// Le BO les pose dans un article (<div class="bloc" data-bloc="…">, serveur/articles.py › BLOCS_INTERACTIFS) : vides
// dans la page (le texte autour se lit sans eux), dessinés ici. Les couleurs et le style de deck choisis servent à tous
// les blocs de la page, et restent d'une visite à l'autre.
const PREF_ARTICLE = "atelier-article";
const GABARIT_STYLES = [["agressif", "Agressif"], ["equilibre", "Équilibré"], ["controle", "Contrôle"]];
// [clé, libellé, drapeau de la carte (base_telephone.py › gabarit), critères de la recherche]
const GABARIT_ROLES = [["terrains", "Terrains", 1, "types=LA"], ["ramp", "Ramp", 2, "fn=ramp"], ["pioche", "Pioche", 4, "fn=pioche"],
  ["reponses", "Réponses ciblées", 8, "fn=spot"], ["balayages", "Rase-board", 16, "fn=balayage"]];
const GABARIT_CIBLES = {             // [au moins, au plus] ; la grille prend le milieu, le plan de jeu le reste
  agressif: { terrains: [34, 36], ramp: [8, 10], pioche: [9, 11], reponses: [6, 8], balayages: [0, 2] },
  equilibre: { terrains: [36, 38], ramp: [9, 11], pioche: [10, 12], reponses: [8, 10], balayages: [2, 4] },
  controle: { terrains: [37, 39], ramp: [10, 12], pioche: [11, 13], reponses: [10, 12], balayages: [4, 6] },
};
const GC_DRAPEAU = 32, BANNIE_DRAPEAU = 64, COMMANDANT_DRAPEAU = 128;      // base_telephone.py › gabarit
const prefArticle = () => { try { return JSON.parse(localStorage.getItem(PREF_ARTICLE) || "{}") || {}; } catch (_) { return {}; } };
const styleArticle = () => (GABARIT_CIBLES[prefArticle().style] ? prefArticle().style : "equilibre");
const couleursArticle = () => [...String(prefArticle().couleurs || "")].filter((k) => "WUBRG".includes(k)).join("");
function majPrefArticle(m) {
  try { localStorage.setItem(PREF_ARTICLE, JSON.stringify({ ...prefArticle(), ...m })); } catch (_) { /* navigation privée */ }
  document.dispatchEvent(new CustomEvent("pref-article"));
}
// une recherche de cartes, dans les couleurs choisies (identité de couleur : les cartes jouables dans le deck)
function lienRechercheArticle(crit) {
  const p = new URLSearchParams(crit), c = couleursArticle();
  if (c) { p.set("coul", c); p.set("id", "1"); } else { p.delete("coul"); p.delete("id"); }
  if (!p.has("ordre")) p.set("ordre", "pop");
  p.set("r", "1");
  return (PARTAGE.recherche || "/fr/recherche/") + "#/recherche?" + p.toString();
}
// les liens de l'article vers la recherche suivent les couleurs choisies
function lierRecherchesArticle() {
  for (const a of $$('.art-corps a[href*="#/recherche?"]')) {
    if (!a.dataset.crit) a.dataset.crit = a.getAttribute("href").split("#/recherche?")[1] || "";
    a.href = lienRechercheArticle(a.dataset.crit);
  }
}
const segmentsStyle = (actif) => `<div class="segments bloc-styles" role="group" aria-label="Style du deck">${GABARIT_STYLES
  .map(([k, lib]) => `<button type="button" data-style="${k}" class="${k === actif ? "actif" : ""}" aria-pressed="${k === actif}">${lib}</button>`).join("")}</div>`;
function brancherStyles(el) {
  for (const b of $$("[data-style]", el)) b.onclick = () => majPrefArticle({ style: b.dataset.style });
}

// les couleurs du deck : seules dans le bloc « couleurs », et dans la barre du gabarit
// defaut : les couleurs montrées (et le point de départ d'un clic) tant que le lecteur n'en a choisi aucune
const choixCouleurs = (defaut = "") => {
  const c = couleursArticle() || defaut;
  return `<span class="bloc-titre">Vos couleurs</span><div class="couleurs-choix" role="group" aria-label="Vos couleurs">${[..."WUBRG"]
    .map((k) => `<button type="button" data-k="${k}" class="${c.includes(k) ? "actif" : ""}" aria-pressed="${c.includes(k)}" title="${NOMS_COULEURS[k]}">${symbole(k)}</button>`).join("")}</div>`;
};
function brancherCouleurs(el, defaut = "") {
  for (const b of $$(".couleurs-choix [data-k]", el)) b.onclick = () => {
    const k = b.dataset.k, now = couleursArticle() || defaut;
    majPrefArticle({ couleurs: [..."WUBRG"].filter((x) => (x === k ? !now.includes(x) : now.includes(x))).join("") });
  };
}
function blocCouleurs(el) {
  const dessiner = () => { el.innerHTML = choixCouleurs(); brancherCouleurs(el); };
  dessiner();
  document.addEventListener("pref-article", dessiner);
}

// la base de cartes de l'appli en ligne (base_telephone.py) : son index, puis ses fichiers pour les articles
const BASE_ARTICLE = () => PARTAGE.base || "https://app.atelier-mtg.com/base/";
let indexBaseArticle = null;
const indexBase = () => indexBaseArticle || (indexBaseArticle = fetch(BASE_ARTICLE() + "index.json", { cache: "no-store" })
  .then((r) => { if (!r.ok) throw new Error("index"); return r.json(); }).catch((e) => { indexBaseArticle = null; throw e; }));
async function fichierBase(nom) {
  const r = await fetch(BASE_ARTICLE() + nom);
  if (!r.ok) throw new Error("Les cartes n'ont pas pu être chargées : réessayez dans un moment.");
  const oct = new Uint8Array(await r.arrayBuffer());
  const flux = new Blob([oct]).stream();
  return new Response(oct[0] === 0x1f && oct[1] === 0x8b ? flux.pipeThrough(new DecompressionStream("gzip")) : flux).json();
}
const imageScryfall = (u, taille = "normal") => (u ? `${IMAGES_ATELIER}${taille}/front/${u[0]}/${u[1]}/${u}.jpg` : "");

// les exemples du gabarit (base_telephone.py › exemples) : par identité de couleur, 4 cartes de chaque rôle
let exemplesGabarit = null;
const chargerExemples = () => exemplesGabarit || (exemplesGabarit = indexBase()
  .then((idx) => { if (!idx.exemples) throw new Error("exemples"); return fichierBase(idx.exemples); })
  .catch((e) => { exemplesGabarit = null; throw e; }));
const ROLES_EXEMPLES = ["commandant", "terrains", "ramp", "pioche", "reponses", "balayages"];

// le gabarit des 100 cartes : une case par carte, coloriée par rôle. En haut, collés sous la barre du site tant que le
// bloc est à l'écran, les couleurs et le style du deck ; toucher un rôle déplie juste sous sa ligne 4 de ses cartes dans
// ces couleurs et le lien vers toutes les autres (les terrains, ouverts d'abord) : on voit ce que change chaque réglage
const TOUT_ROLE = { commandant: "Tous les commandants", terrains: "Tous les terrains", ramp: "Toutes les cartes de ramp",
  pioche: "Toutes les cartes de pioche", reponses: "Toutes les réponses ciblées", balayages: "Tous les rase-board" };
const CHEVRON_ROLE = `<svg class="gab-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;
function blocGabarit(el) {
  let vu = "";                                       // le rôle montré (survol, toucher) : les autres s'effacent
  let ouvert = "terrains", ex = null, montre = "";   // le rôle déplié ; les exemples, une fois chargés ; les cartes du volet
  let lignes = [];
  el.innerHTML = `<div class="gab-barre"><div class="gab-couleurs">${choixCouleurs()}</div>${segmentsStyle(styleArticle())}</div>
    <div class="gab"><div class="gab-grille" role="img"></div><ul class="gab-legende"></ul></div>`;
  const barre = $(".gab-barre", el), grille = $(".gab-grille", el), legende = $(".gab-legende", el);
  brancherCouleurs(barre);
  brancherStyles(barre);
  // le volet du rôle ouvert, gardé d'un dessin à l'autre : ses images ne se rechargent pas quand seul le style change
  const volet = document.createElement("li");
  volet.innerHTML = `<div class="gab-ex"></div><a class="gab-tout"></a>`;
  const majVolet = () => {
    const li = ouvert ? $(`[data-role="${ouvert}"]`, legende) : null;
    for (const x of $$("[aria-expanded]", legende)) { x.classList.toggle("ouvert", x === li); x.setAttribute("aria-expanded", x === li); }
    if (!li) { volet.remove(); return; }
    const c = couleursArticle(), a = $(".gab-tout", volet);
    volet.className = `gab-volet ex-${ouvert}`;
    a.href = lienRechercheArticle(lignes.find((r) => r.k === ouvert).crit + "&prixmax=2");
    a.innerHTML = `${TOUT_ROLE[ouvert]}${c ? `<span class="gab-pips">${[...c].map(symbole).join("")}</span>` : ""}<span class="gab-fleche">→</span>`;
    li.after(volet);
    if (montre === `${!!ex}|${c}|${ouvert}`) return;
    montre = `${!!ex}|${c}|${ouvert}`;
    const ids = ex ? (ex.e[c] || {})[ouvert] || [] : [];
    $(".gab-ex", volet).innerHTML = [0, 1, 2, 3].map((i) => {
      const x = ex && ids[i] != null ? ex.c[ids[i]] : null;
      if (!x) return `<span class="gab-carte ${ex ? "vide" : ""}"></span>`;
      const img = imageScryfall(x[2]);
      return `<span class="gab-carte" data-image="${esc(img)}"><img src="${esc(img)}" alt="${esc(x[1] || x[0])}" width="488" height="680"></span>`;
    }).join("");
  };
  // la ligne touchée s'ouvre (ou se referme) ; une case de la grille ouvre son rôle et amène son volet à l'écran
  const ouvrir = (k, basculer) => {
    if (!ROLES_EXEMPLES.includes(k)) return;
    ouvert = basculer && ouvert === k ? "" : k;
    majVolet();
    if (!basculer && volet.isConnected) volet.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  chargerExemples().then((d) => { ex = d; majVolet(); }).catch(() => {});
  const montrer = (k) => {
    vu = k;
    for (const i of $$("i", grille)) i.classList.toggle("eteint", !!k && i.className.split(" ")[0] !== "g-" + k);
    for (const li of $$("[data-role]", legende)) li.classList.toggle("eteint", !!k && li.dataset.role !== k);
  };
  const dessiner = () => {
    const st = styleArticle(), cib = GABARIT_CIBLES[st], c = couleursArticle();
    for (const b of $$("[data-k]", barre)) { b.classList.toggle("actif", c.includes(b.dataset.k)); b.setAttribute("aria-pressed", c.includes(b.dataset.k)); }
    for (const b of $$("[data-style]", barre)) { b.classList.toggle("actif", b.dataset.style === st); b.setAttribute("aria-pressed", b.dataset.style === st); }
    const roles = GABARIT_ROLES.map(([k, lib, , crit]) => ({ k, lib, crit, n: Math.round((cib[k][0] + cib[k][1]) / 2), de: cib[k] }));
    const plan = 99 - roles.reduce((s, r) => s + r.n, 0);
    lignes = [{ k: "commandant", lib: "Commandant", n: 1, crit: "cmd=peut" }, ...roles, { k: "plan", lib: "Plan de jeu", n: plan }];
    grille.setAttribute("aria-label", lignes.map((r) => `${r.n} ${r.lib.toLowerCase()}`).join(", "));
    grille.innerHTML = lignes.flatMap((r) => Array.from({ length: r.n }, () => `<i class="g-${r.k}"></i>`)).join("");
    legende.innerHTML = lignes.map((r) => `<li data-role="${r.k}"${r.crit ? ` tabindex="0" role="button" aria-expanded="false"` : ""}>
      <i class="g-${r.k}"></i><span class="gab-lib">${r.lib}</span><b>${r.n}</b>
      ${r.de ? `<span class="muet petit">${r.de[0]}–${r.de[1]}</span>` : "<span></span>"}${r.crit ? CHEVRON_ROLE : "<span></span>"}</li>`).join("");
    majVolet();
    if (vu) montrer(vu);
    for (const li of $$("[data-role]", legende)) {
      li.onmouseenter = li.onfocus = () => montrer(li.dataset.role);
      li.onmouseleave = li.onblur = () => montrer("");
      li.onclick = () => ouvrir(li.dataset.role, true);
      li.onkeydown = (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ouvrir(li.dataset.role, true); } };
    }
    for (const i of $$("i", grille)) {
      i.onmouseenter = () => montrer(i.className.split(" ")[0].slice(2));
      i.onmouseleave = () => montrer("");
      i.onclick = () => ouvrir(i.className.split(" ")[0].slice(2), false);
    }
  };
  dessiner();
  document.addEventListener("pref-article", dessiner);
}

// ---- « Analysez votre deck » : la liste collée, comparée au gabarit
let indexGabarit = null;
function chargerGabarit() {
  return indexGabarit || (indexGabarit = (async () => {
    const idx = await indexBase();
    if (!idx.gabarit) throw new Error("L'analyse n'est pas encore disponible : réessayez dans quelques heures.");
    const d = await fichierBase(idx.gabarit);
    const parNom = new Map(), cle = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
    for (const [i, c] of d.c.entries()) {              // i : sa place, la même dans le fichier des terrains (terrains.py)
      const x = { nom: c[0], fr: c[1], d: c[2], prix: c[3] / 100, img: c[4] || "", i };
      for (const n of [c[0], c[1], ...c[0].split(" // ").slice(0, 1), ...(c[1] ? c[1].split(" // ").slice(0, 1) : [])]) {
        if (n && !parNom.has(cle(n))) parNom.set(cle(n), x);
      }
    }
    // « Cut / Ribbons » (un seul trait, comme certains exports) : « Cut // Ribbons »
    return { trouver: (n) => parNom.get(cle(n)) || parNom.get(cle(String(n).replace(/\s*\/+\s*/, " // "))) || null, date: d.date };
  })().catch((e) => { indexGabarit = null; throw e; }));
}
// les fichiers d'autres logiciels, ramenés à une liste que lireListeArticle comprend : la copie de moteur.js › convertir
// (les pages des articles n'ont pas le moteur) ; Cockatrice, MTGO (.dek), Forge, XMage, Deckstats, MTGGoldfish, TappedOut
const FORGE_LISTE = /^\[(metadata|commander|main|sideboard|planes|schemes|conspiracy|avatar|dungeon|attractions|contraptions)\]$/i;
const XMAGE_LISTE = /^(?:NAME|AUTHOR|LAYOUT [A-Z]+):/;
const GOLDFISH_LISTE = /^(\d+x?\s+)(.+?)(?:\s+<[^<>]*>)?\s+\[[A-Z0-9]{2,6}\](?:\s+\([FE]\))?$/;
function convertirListe(texte) {
  const t = String(texte || "");
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const entites = (x) => x.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] !== "#" ? ENT[e.toLowerCase()] || m
    : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))));
  const attributs = (x) => {
    const a = {};
    for (const m of x.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) a[m[1].toLowerCase()] = entites(m[2]).trim();
    return a;
  };
  if (/^\s*</.test(t)) {
    const deck = [], reserve = [];
    for (const z of t.matchAll(/<zone\b([^>]*)>([\s\S]*?)<\/zone>/gi)) {
      const zone = (attributs(z[1]).name || "").toLowerCase();
      if (zone !== "main" && zone !== "side") continue;
      for (const c of z[2].matchAll(/<card\b([^>]*?)\/?>/gi)) {
        const a = attributs(c[1]);
        if (a.name) (zone === "main" ? deck : reserve).push(`${parseInt(a.number, 10) || 1} ${a.name}`);
      }
    }
    for (const c of t.matchAll(/<Cards\b([^>]*?)\/?>/g)) {
      const a = attributs(c[1]);
      if (a.name) (a.sideboard === "true" ? reserve : deck).push(`${parseInt(a.quantity, 10) || 1} ${a.name}`);
    }
    return deck.length || reserve.length ? ["Deck", ...deck, ...(reserve.length ? ["", "Sideboard", ...reserve] : [])].join("\n") : t;
  }
  const lignes = t.split(/\r?\n/), res = [];
  const forge = lignes.some((l) => FORGE_LISTE.test(l.trim()));
  const goldfish = /\s<[^<>\n]+>\s+\[[A-Z0-9]{2,6}\]|\s\[[A-Z0-9]{2,6}\]\s+\([FE]\)\s*$/m.test(t);
  let partie = "main", aPropos = false;
  for (const brute of lignes) {
    let l = brute.trim();
    if (forge) {
      const f = l.match(FORGE_LISTE);
      if (f) {
        partie = f[1].toLowerCase();
        res.push(partie === "commander" ? "Commander" : partie === "main" ? "Deck" : partie === "sideboard" ? "Sideboard" : "");
        continue;
      }
      if (!["commander", "main", "sideboard"].includes(partie)) continue;
      l = l.replace(/\|.*$/, "").replace(/\+$/, "").trim();
    }
    if (XMAGE_LISTE.test(l)) continue;
    if (/^about$/i.test(l)) { aPropos = true; continue; }
    if (aPropos && /^name\s/i.test(l)) continue;
    aPropos = false;
    l = l.replace(/\s*#\s*!\s*commander\s*$/i, " *CMDR*").replace(/\(([A-Za-z0-9]{2,6}):([\p{L}\p{N}_★-]+)\)/u, "($1) $2");
    const g = goldfish && l.match(GOLDFISH_LISTE);
    if (g) l = g[1] + g[2];
    res.push(l);
  }
  return res.join("\n");
}
// une liste de Moxfield, Archidekt, ManaBox, MTG Arena, MTGO, Magic-Ville (Apprentice, MWS : « 1 [set] Nom »), Forge,
// Cockatrice… (convertirListe) : [{n, nom, cmd}] (les sections « Sideboard », « Maybeboard » écartées). Le commandant comme
// la page du deck le trouve (moteur.js › lireLignes) : section « Commander », étiquette [Commander] d'Archidekt, « SB: »
// de MTGO et Magic-Ville, « *CMDR* » de TappedOut, « // Commandant : … », sinon 1 ou 2 cartes seules en réserve, dans le
// dernier paragraphe ou dans le premier (PB_LISTE).
function lireListeArticle(texte) {
  const res = [], reserve = [];
  let section = "", commentaire = "", bloc = [], premier = null, dansSection = 0;
  for (let l of convertirListe(texte).split(/\r?\n/)) {
    l = l.trim();
    if (!l) {
      if (res.length) { if (!premier) premier = res.slice(); bloc = []; }
      if (section.startsWith("command") && dansSection) section = "";        // ManaBox : « // COMMANDER », le commandant, une ligne vide
      continue;
    }
    const s = l.match(/^(?:\/\/\s*)?(commanders?|commandants?|deck|main|mainboard|main deck|sideboard|maybeboard|considering|companions?|compagnons?)\s*(?:\(\d+\))?\s*:?$/i);
    if (s) { section = s[1].toLowerCase(); dansSection = 0; continue; }
    if (l.startsWith("//") || l.startsWith("#")) {
      const c = l.match(/commandant\s*:\s*(.+)$/i);
      if (c) commentaire = c[1].trim().toLowerCase();
      continue;
    }
    const m = l.match(/^(SB:\s*)?(\d+)\s*x?\s+(.+)$/i) || [null, "", "1", l];
    const nom = m[3].replace(/\s*\^[^^]*\^\s*$/, "").replace(/\s*\[[^\]]*\]\s*$/, "").replace(/\s*\*[A-Z]+\*\s*$/, "")
      .replace(/\s+\([A-Za-z0-9]{2,6}\)(?:\s+[\p{L}\p{N}_★-]+)?\s*$/u, "").replace(/^\[[^\]\s]*\]\s*(.+?)(?:\s+\(\d+\))?$/, "$1").trim();
    if (!nom) continue;
    const e = { n: parseInt(m[2], 10) || 1, nom, cmd: section.startsWith("command") || !!m[1] || /\[[^\]]*\bcommander\b/i.test(m[3])
      || /\*CMDR\*\s*$/i.test(m[3]) };
    if (/\[[^\]]*\b(?:maybeboard|sideboard|considering)\b/i.test(m[3])) continue;     // Archidekt : « [Maybeboard] »
    dansSection++;
    if (/^(sideboard|maybeboard|considering)/.test(section)) { reserve.push(e); continue; }
    res.push(e);
    bloc.push(e);
  }
  const somme = (l) => l.reduce((s, e) => s + e.n, 0), aCmd = () => res.some((e) => e.cmd);
  if (!aCmd() && !commentaire && reserve.length && somme(reserve) <= 2) for (const e of reserve) { e.cmd = true; res.unshift(e); }
  if (!aCmd() && !commentaire && bloc.length && bloc.length < res.length && somme(bloc) <= 2 && somme(res) >= 50) for (const e of bloc) e.cmd = true;
  if (!aCmd() && !commentaire && premier && premier.length < res.length && somme(premier) <= 2 && somme(res) >= 50) for (const e of premier) e.cmd = true;
  if (!aCmd() && commentaire) for (const e of res) if (e.nom.toLowerCase() === commentaire) e.cmd = true;
  return res;
}
// le « ? » du champ d'une liste (outils des articles) : comment y noter le commandant, les listes acceptées
const PB_LISTE = [
  ["1 Edgar Markov [Commander]", "L'étiquette d'Archidekt, au bout de la ligne"],
  ["Commandant\n1 Edgar Markov\nDeck\n1 Sol Ring", "Une ligne «\u00a0Commandant\u00a0» au-dessus de lui, une ligne «\u00a0Deck\u00a0» avant le reste"],
  ["// Commandant : Edgar Markov", "Une ligne n'importe où dans la liste"],
  ["SB: 1 Edgar Markov", "En réserve, comme dans les fichiers de Magic-Ville et de MTGO"],
  ["1 Edgar Markov *CMDR*", "La marque de TappedOut"],
];
const AIDE_LISTE = `<button type="button" class="aide-q" data-aide-liste aria-label="Coller une liste : explication">?</button>`;
function brancherAideListe(el) {
  el.addEventListener("click", (ev) => {
    if (!ev.target.closest("[data-aide-liste]")) return;
    ouvrirModale(`<h2>Coller une liste</h2>
      <div class="pense-bete">
        <h3>Le commandant</h3>
        <table>${PB_LISTE.map(([c, t]) => `<tr><td><code class="brut${c.includes("\n") ? " pb-lignes" : ""}">${esc(c)}</code></td><td>${esc(t)}</td></tr>`).join("")}</table>
        <ul>
          <li>Sans rien de tout ça, le commandant est la carte seule au début ou à la fin de la liste, séparée par une ligne vide (ou les deux cartes d'un duo) : c'est l'export de Moxfield.</li>
        </ul>
        <h3>Les listes</h3>
        <ul>
          <li>Archidekt, Moxfield, ManaBox, MTG Arena, MTGO, Forge, XMage, Cockatrice, Deckstats, TappedOut, MTGGoldfish, Magic-Ville (Apprentice et MWS).</li>
          <li>Ou une carte par ligne : «\u00a01 Sol Ring\u00a0», ou juste «\u00a0Sol Ring\u00a0».</li>
        </ul>
      </div>`, null, { focus: false });
  });
}
// le lien instantané du deck (voir/ de l'appli en ligne : telephone.js › lireLien) : sa page complète, sans compte
// params : le reste de « ? » (blocSuggestions : fn, la fonction à filtrer ; ub=0, sans Universes Beyond)
// extra : le reste du deck partagé (b : le budget par carte de l'onglet Suggestions, blocPrecons)
async function lienVoirArticle(texte, titre, onglet = "", params = {}, extra = {}) {
  const flux = new Blob([JSON.stringify({ l: texte, t: titre || "Mon deck", ...extra })]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const o = new Uint8Array(await new Response(flux).arrayBuffer());
  let b = "";
  for (const x of o) b += String.fromCharCode(x);
  const q = new URLSearchParams({ ...(onglet ? { o: onglet } : {}), ...params }).toString();
  return MES_DECKS_URL + "voir/" + (q ? "?" + q : "") + "#" + btoa(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function blocAnalyse(el) {
  let res = null;                                    // la dernière analyse : redessinée quand le style change
  let deck = "";                                     // un de ses decks, pris tel quel (sourceDeck) : sa page dans l'appli
  el.innerHTML = `<div class="bloc-titre"><label for="analyse-liste">Votre liste</label>${AIDE_LISTE}</div>
    <textarea id="analyse-liste" class="champ" rows="6" spellcheck="false" placeholder="1 Edgar Markov [Commander]&#10;1 Sol Ring&#10;1 Command Tower&#10;…"></textarea>
    <div class="analyse-actions"><button type="button" class="btn btn-accent">Analyser</button></div>
    <div class="analyse-res" aria-live="polite"></div>`;
  const zone = $(".analyse-res", el), bouton = $(".analyse-actions button", el), champ = $("textarea", el), titre = $(".bloc-titre", el);
  brancherAideListe(el);
  champ.addEventListener("input", () => { deck = ""; });
  sourceDeck(el, { titre, champ, caches: [$(".analyse-actions", el)], decks: mesDecksAppli(),
    choisi: (id) => { deck = id; bouton.onclick(); } });
  const dessiner = () => {
    if (!res) return;
    const st = styleArticle(), cib = GABARIT_CIBLES[st], { cartes, inconnues, total, lien } = res;
    const compte = (f) => cartes.reduce((s, c) => s + (f(c) ? c.n : 0), 0);
    const terrain = (c) => c.x.d & 1;
    const lignes = GABARIT_ROLES.map(([k, lib, drap]) => {
      const n = compte((c) => (k === "terrains" ? terrain(c) : !terrain(c) && c.x.d & drap)), [a, b] = cib[k];
      const etat = n < a ? ["manque", `${a - n} de moins que le repère`] : n > b ? ["trop", `${n - b} de plus que le repère`] : ["ok", "dans le repère"];
      return `<tr class="an-${etat[0]}"><th scope="row">${lib}</th><td><b>${n}</b></td><td class="muet">${a}–${b}</td>
        <td><span class="an-etat">${etat[0] === "ok" ? ico("coche") : etat[0] === "manque" ? "−" : "+"}</span><span class="an-texte">${etat[1]}</span></td></tr>`;
    });
    const plan = compte((c) => !terrain(c) && !(c.x.d & 30));
    const gc = cartes.filter((c) => c.x.d & GC_DRAPEAU), rapides = gc.filter((c) => MANA_RAPIDE.includes(c.x.nom));
    const bannies = cartes.filter((c) => c.x.d & BANNIE_DRAPEAU);
    const nbGc = gc.reduce((s, c) => s + c.n, 0), nbRapides = rapides.reduce((s, c) => s + c.n, 0);
    const lim = CRITERES_BRACKET.find(([k]) => k === "gc")[2], limR = CRITERES_BRACKET.find(([k]) => k === "rapides")[2];
    const min = [0, 1, 2, 3, 4].find((i) => nbGc <= lim[i] && nbRapides <= limR[i]);
    const bracket = min <= 1 ? "1 ou 2 possibles" : `${min + 1} au minimum`;
    const prix = cartes.reduce((s, c) => s + c.x.prix * c.n, 0);
    const nomCarte = (c) => `<span class="nc" data-apercu="${esc(c.x.nom)}"${c.x.img ? ` data-image="${esc(imageScryfall(c.x.img))}"` : ""}>${esc(c.x.fr || c.x.nom)}</span>`;
    zone.innerHTML = `<p class="an-resume">${total} carte${total > 1 ? "s" : ""}${total !== 100 ? ` <span class="muet">(un deck Commander en compte 100)</span>` : ""}</p>
      ${segmentsStyle(st)}
      <div class="art-tableau"><table class="an-table"><thead><tr><th>Rôle</th><th>Deck</th><th>Repère</th><th></th></tr></thead>
      <tbody>${lignes.join("")}<tr><th scope="row">Autres cartes</th><td><b>${plan}</b></td><td class="muet">le reste</td><td></td></tr></tbody></table></div>
      <ul class="an-plus">
        <li><b>Game Changers : ${nbGc}</b>${nbRapides ? `, dont ${nbRapides} de mana rapide` : ""}${gc.length ? ` (${gc.map(nomCarte).join(", ")})` : ""}</li>
        <li><b>Bracket : ${bracket}</b> <span class="muet">d'après les Game Changers ; les combos et les tours supplémentaires peuvent le faire monter</span></li>
        ${bannies.length ? `<li class="an-bannie"><b>Bannie${bannies.length > 1 ? "s" : ""} en Commander :</b> ${bannies.map(nomCarte).join(", ")}</li>` : ""}
        ${prix ? `<li><b>Prix Cardmarket : ${Math.round(prix)} €</b></li>` : ""}
        ${inconnues.length ? `<li class="muet">Non reconnue${inconnues.length > 1 ? "s" : ""} : ${inconnues.map(esc).join(", ")}</li>` : ""}
      </ul>
      ${lien ? lienDeck() : ""}`;
    brancherStyles(zone);
  };
  // le deck en détail, sous l'image de son commandant (sinon, de la première carte qui pourrait l'être)
  const lienDeck = () => {
    const { cartes, lien, cmd } = res, couv = cmd.find((c) => c.x.img) || cartes.find((c) => c.x.d & COMMANDANT_DRAPEAU && c.x.img);
    const art = couv ? imageScryfall(couv.x.img, "art_crop") : "";
    return `<a class="an-deck${art ? "" : " sans-art"}" href="${esc(lien)}" target="_blank" rel="noopener"${art ? ` style="background-image:url('${esc(art)}')"` : ""}>
      ${cmd.length ? `<span class="an-deck-nom">${cmd.map((c) => esc(c.x.fr || c.x.nom)).join(" + ")}</span>` : ""}
      <span class="an-deck-voir">${ico("ouvrir")}Voir le deck en détail</span></a>`;
  };
  bouton.onclick = async () => {
    const texte = champ.value, lus = lireListeArticle(texte);
    if (!lus.length) { zone.innerHTML = `<p class="muet">Collez d'abord une liste, une carte par ligne.</p>`; return; }
    bouton.disabled = true;
    zone.innerHTML = `<p class="muet">Analyse…</p>`;
    try {
      const idx = await chargerGabarit(), cartes = [], inconnues = [];
      for (const e of lus) { const x = idx.trouver(e.nom); if (x) cartes.push({ ...e, x }); else inconnues.push(e.nom); }
      const cmd = cartes.filter((c) => c.cmd), titre = cmd.map((c) => c.x.fr || c.x.nom).join(" + ");
      const lien = deck ? lienDeckAppli(deck)
        : typeof CompressionStream === "function" ? await lienVoirArticle(texte, titre).catch(() => "") : "";
      res = { cartes, inconnues, total: lus.reduce((s, e) => s + e.n, 0), lien, cmd };
      dessiner();
    } catch (e) {
      zone.innerHTML = `<p class="erreur">${esc(e.message || e)}</p>`;
    } finally { bouton.disabled = false; }
  };
  document.addEventListener("pref-article", dessiner);
}

// ---- « Le bracket d'un deck » (article « Évaluer la puissance de son deck ») : une liste collée → sa page dans l'Atelier
// (voir/), ouverte sur l'onglet Bracket. Rien n'est calculé ici. Le bouton est un vrai lien, refait à la frappe : il
// s'ouvre dans un nouvel onglet sans que le navigateur le prenne pour une fenêtre surgissante. Le bloc « table » (article
// « commandants et stratégies les plus détestés ») est le même, avec son bouton : l'onglet Bracket montre aussi le stax.
function blocBracket(el, bouton = "Voir son bracket minimum") {
  const id = `${el.dataset.bloc || "bracket"}-liste`;
  el.innerHTML = `<div class="bloc-titre"><label for="${id}">Votre liste</label>${AIDE_LISTE}</div>
    <textarea id="${id}" class="champ" rows="6" spellcheck="false" placeholder="1 Edgar Markov [Commander]&#10;1 Sol Ring&#10;1 Command Tower&#10;…"></textarea>
    <div class="analyse-actions"><a class="btn btn-accent" href="#" target="_blank" rel="noopener">${ico("bracket")}${bouton}</a></div>
    <p class="analyse-res muet" aria-live="polite"></p>`;
  const champ = $("textarea", el), lien = $(".analyse-actions a", el), msg = $(".analyse-res", el), titre = $(".bloc-titre", el);
  brancherAideListe(el);
  let pret = false, tour = 0;
  champ.addEventListener("input", async () => {
    const t = ++tour, texte = champ.value, lus = lireListeArticle(texte);
    pret = false;
    msg.textContent = "";
    if (!lus.length || typeof CompressionStream !== "function") return;
    const h = await lienVoirArticle(texte, lus.filter((e) => e.cmd).map((e) => e.nom).join(" + "), "bracket").catch(() => "");
    if (t === tour && h) { lien.href = h; pret = true; }
  });
  // un de ses decks : son onglet Bracket, dans l'appli
  sourceDeck(el, { titre, champ, decks: mesDecksAppli(),
    choisi: (id) => { tour++; lien.href = lienDeckAppli(id, "bracket"); pret = true; msg.textContent = ""; } });
  lien.onclick = (ev) => {
    if (pret) return;
    ev.preventDefault();
    const deck = el.classList.contains("src-decks");
    msg.textContent = deck ? "Choisissez d'abord un deck."
      : typeof CompressionStream !== "function" ? "Ce navigateur est trop ancien pour ouvrir le deck dans l'Atelier."
        : "Collez d'abord une liste, une carte par ligne.";
    (deck ? $(".src-liste", el) : champ).focus();
  };
}

// ---- les suggestions d'un deck (article « deck résistant au contrôle ») : comme blocBracket, la liste collée ouvre sa
// page dans l'Atelier (voir/), sur l'onglet Suggestions (le thème du deck : suggestions.py), filtré sur la fonction
// choisie, sans Universes Beyond ; un de ses decks : son onglet Suggestions dans l'appli, avec ses propres réglages
const FONCTIONS_ARTICLE = [["Pioche", "Pioche"], ["Recursion", "Récursion"], ["Protection", "Protection"], ["Contresorts", "Contresorts"]];
function blocSuggestions(el) {
  el.innerHTML = `<div class="bloc-titre"><label for="sugg-liste">Votre liste</label>${AIDE_LISTE}</div>
    <textarea id="sugg-liste" class="champ" rows="6" spellcheck="false" placeholder="1 Edgar Markov [Commander]&#10;1 Sol Ring&#10;1 Command Tower&#10;…"></textarea>
    <div class="analyse-actions sugg-actions">
      <select class="champ" aria-label="Fonction">${FONCTIONS_ARTICLE.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
      <a class="btn btn-accent" href="#" target="_blank" rel="noopener">${ico("suggestions")}Voir les suggestions</a></div>
    <p class="analyse-res muet" aria-live="polite"></p>`;
  const champ = $("textarea", el), fn = $("select", el), lien = $(".analyse-actions a", el), msg = $(".analyse-res", el), titre = $(".bloc-titre", el);
  brancherAideListe(el);
  let pret = false, tour = 0, deck = "";
  const maj = async () => {
    const t = ++tour, texte = champ.value, lus = lireListeArticle(texte);
    pret = false;
    msg.textContent = "";
    if (deck) { lien.href = lienDeckAppli(deck, "suggestions/" + fn.value); pret = true; return; }
    if (!lus.length || typeof CompressionStream !== "function") return;
    const h = await lienVoirArticle(texte, lus.filter((e) => e.cmd).map((e) => e.nom).join(" + "), "suggestions",
      { fn: fn.value, ub: "0" }).catch(() => "");
    if (t === tour && h) { lien.href = h; pret = true; }
  };
  champ.addEventListener("input", () => { deck = ""; maj(); });
  fn.addEventListener("change", maj);
  sourceDeck(el, { titre, champ, decks: mesDecksAppli(), choisi: (id) => { deck = id; maj(); } });
  lien.onclick = (ev) => {
    if (pret) return;
    ev.preventDefault();
    const choix = el.classList.contains("src-decks");
    msg.textContent = choix ? "Choisissez d'abord un deck."
      : typeof CompressionStream !== "function" ? "Ce navigateur est trop ancien pour ouvrir le deck dans l'Atelier."
        : "Collez d'abord une liste, une carte par ligne.";
    (choix ? $(".src-liste", el) : champ).focus();
  };
}

// ---- les terrains d'un deck Commander : les deux outils de l'article « Quels terrains jouer » (terrains.py)
// « terrains » (explorer) : les familles de terrains dans les couleurs choisies, de la meilleure à la moins bonne, avec
// 3 de leurs cartes et leur prix. « deck-terrains » (optimiser) : un deck collé ; sans ses terrains, la liste à mettre ;
// avec, les échanges qui l'améliorent ; dans un budget. La valeur d'un terrain dans un deck : ce qu'il vaut en arrivant
// (sa famille, sur 50 : dégagé sans contrepartie) + la part des symboles de mana du deck qu'il paie (sur 50), + ses
// synergies (les cartes du deck qui peuvent aller le chercher). Un terrain n'est proposé que s'il vaut mieux que le
// meilleur terrain de base du deck.
const TYPES_TERRAIN = { W: ["Plains", "Plaine", "une Plaine", "Plaines"], U: ["Island", "Île", "une Île", "Îles"],
  B: ["Swamp", "Marais", "un Marais", "Marais"], R: ["Mountain", "Montagne", "une Montagne", "Montagnes"],
  G: ["Forest", "Forêt", "une Forêt", "Forêts"] };
const couleursMasque = (m) => [..."WUBRG"].filter((c, i) => m >> i & 1).join("");        // Plains 1, Island 2… (terrains.py)
const masqueCouleurs = (cs) => [...cs].reduce((m, c) => m | (1 << "WUBRG".indexOf(c)), 0);
const NOMS_BASES = new Map();                                                             // un terrain de base → sa couleur
for (const [c, [en, fr]] of Object.entries(TYPES_TERRAIN)) {
  for (const n of [en, fr, `Snow-Covered ${en}`, `${fr} enneigée`, `${fr} enneigé`]) NOMS_BASES.set(n.toLowerCase(), c);
}
// [nom, comment il arrive, valeur en arrivant (sur 50 ; une fonction : selon le deck), toujours engagé]
const FAMILLES_TERRAINS = {
  dual: ["Dual lands", "Dégagé, sans contrepartie", 50],
  pathway: ["Pathways", "Dégagé, une seule des deux couleurs", 50],
  bond: ["Bondlands", "Dégagé en multijoueur", 49],
  shock: ["Shocklands", "Dégagé contre 2 PV", 47],
  fetch: ["Fetchlands", "Va chercher un terrain du bon type, 1 PV", 46],
  verge: ["Verges", "Dégagé ; la 2e couleur avec le bon type de terrain", 46],
  rassemblement: ["Terrains Marvel", "Dégagé, 2 couleurs avec un terrain de base", (x) => 30 + 16 * Math.min(1, x.bases / 6)],
  turbulent: ["Turbulents", "Dégagé si vos adversaires ont 8 terrains ou plus", 44],
  horizon: ["Horizon lands", "Dégagé, 1 PV par mana", 43],
  pain: ["Painlands", "Dégagé, 1 blessure par mana coloré", 42],
  slow: ["Slowlands", "Dégagé à partir de votre 3e terrain", 42],
  check: ["Checklands", "Dégagé avec le bon type de terrain", (x, t) => 26 + 20 * Math.min(1, x.typesPour(t) / 14)],
  filtre: ["Filtres hybrides", "Dégagé, change 1 mana en 2", 38],
  snarl: ["Shadowlands", "Dégagé en révélant le bon type de terrain", (x, t) => 24 + 20 * Math.min(1, x.typesPour(t) / 16)],
  tango: ["Battlelands", "Dégagé avec au moins 2 terrains de base", (x) => 22 + 24 * Math.min(1, x.bases / 16)],
  fast: ["Fastlands", "Dégagé jusqu'à votre 3e terrain", 34],
  manland: ["Manlands", "Engagé, devient une créature", 30, 1],
  bounce: ["Bouncelands", "Engagé, renvoie un terrain, donne 2 manas", 31, 1],
  temple: ["Temples", "Engagé, regard 1", 28, 1],
  "filtre-odyssey": ["Filtres d'Odyssée", "Dégagé, 2 couleurs contre 1 mana", 28],
  triome: ["Triomes", "Engagé, 3 couleurs", 27, 1],
  surveil: ["Surveil lands", "Engagé, surveillance 1", 27, 1],
  "mirage-fetch": ["Fetchs de Mirage", "Engagé, va chercher un terrain du bon type", 22, 1],
  cycling: ["Cycling lands", "Engagé, se recycle pour 2", 25, 1],
  thriving: ["Prospères", "Engagé, une 2e couleur au choix", 25, 1],
  gain: ["Gainlands", "Engagé, +1 PV", 25, 1],
  horreur: ["Terrains de Duskmourn", "Dégagé si un joueur a 13 PV ou moins", 25, 1],
  "tap-bonus": ["Engagés à capacité", "Engagé, avec une capacité", 25, 1],
  tri: ["Tricolores", "Engagé, 3 couleurs", 24, 1],
  neige: ["Enneigés", "Engagé", 23, 1],
  "tap-type": ["Typés engagés", "Engagé", 23, 1],
  desert: ["Déserts", "Engagé, 1 blessure à un adversaire", 23, 1],
  tap: ["Engagés", "Engagé", 22, 1],
  tainted: ["Tainted lands", "Incolore sans le bon type de terrain", (x, t) => 22 + 14 * Math.min(1, x.typesPour(t) / 14)],
  pont: ["Ponts", "Engagé, artefact, indestructible", 22, 1],
  annexe: ["Annexes", "Dégagé avec un planeswalker", 20, 1],
  "cherche-base": ["Fetchs de base", "Va chercher un terrain de base", 24, 1],
  toutes: ["Toutes couleurs", "N'importe quelle couleur", 24],
  autre: ["Autres", "", 20],
};
// les terrains qui valent autre chose que leur famille ; parmi « toutes couleurs » et « fetchs de base », seuls ceux-ci
// sont proposés (les autres ont une condition : sorts de créature, artefacts… ; Forbidden Orchard, des jetons pour les
// adversaires, jamais : trop risqué)
const VALEUR_TERRAIN = { "Command Tower": 50, "Exotic Orchard": 40, "Mana Confluence": 40, "City of Brass": 36,
  "Reflecting Pool": 34, "Path of Ancestry": 28,
  "Prismatic Vista": 42, "Fabled Passage": 34, "Ash Barrens": 30, "Evolving Wilds": 28, "Terramorphic Expanse": 28,
  "Myriad Landscape": 28, "Grove of the Burnwillows": 44 };
const DEGAGES = new Set(["Prismatic Vista", "Ash Barrens", "Exotic Orchard", "Command Tower", "Mana Confluence", "City of Brass",
  "Reflecting Pool", "Grove of the Burnwillows"]);
const engageTerrain = (t) => !DEGAGES.has(t.nom) && !!(FAMILLES_TERRAINS[t.fam] || [])[3] || t.nom === "Path of Ancestry";
const familleTerrain = (t) => FAMILLES_TERRAINS[t.fam] || FAMILLES_TERRAINS.autre;
const proposable = (t) => !["toutes", "cherche-base", "autre"].includes(t.fam) || t.nom in VALEUR_TERRAIN
  || (t.fam === "cherche-base" && t.cols !== "*");                    // les panoramas : un terrain de base de leurs couleurs
const nomTerrain = (t) => t.fr || t.nom;

let donneesTerrains = null;
const chargerTerrains = () => donneesTerrains || (donneesTerrains = (async () => {
  const idx = await indexBase();
  if (!idx.terrains) throw new Error("L'outil n'est pas encore disponible : réessayez dans quelques heures.");
  const d = await fichierBase(idx.terrains);
  const liste = d.t.map(([nom, fr, fam, cols, types, prix, img, drap, rk]) =>
    ({ nom, fr, fam, cols, types, prix: prix < 0 ? null : prix / 100, img, ub: !!(drap & 1), rk: rk || 1e7 }));
  // r (le ramp à 2 manas ou moins) : un fichier d'avant prend les sorts de pioche ou de ramp (p)
  return { liste, parNom: new Map(liste.map((t) => [t.nom, t])), k: d.k, s: d.s, m: d.m || {},
    p: d.p ? new Set(d.p) : null, r: new Set(d.r || d.p || []), x: new Set(d.x || []), date: d.date };
})().catch((e) => { donneesTerrains = null; throw e; }));

// les couleurs qu'un terrain donne vraiment dans ce deck : une fetchland, aussi celles des terrains typés qu'elle peut
// aller chercher ; un Prospère, sa couleur et la meilleure autre
function couleursTerrain(t, x) {
  if (t.cols === "*") return [...x.ident];
  if (t.fam === "thriving") {
    const autre = [...x.ident].filter((c) => !t.cols.includes(c)).sort((a, b) => x.part[b] - x.part[a])[0];
    return [...t.cols, ...(autre ? [autre] : [])];
  }
  if (t.fam === "fetch" || t.fam === "mirage-fetch") {
    const m = masqueCouleurs(t.cols), cs = new Set(t.cols);
    for (const y of x.types) if (y.types & m) for (const c of y.cols) cs.add(c);
    return [...cs].filter((c) => x.ident.includes(c));
  }
  return [...t.cols].filter((c) => x.ident.includes(c));
}
const pluriel = (n, s, p) => (n > 1 ? p : s);
const typesEnClair = (cols, pl = false) => [...cols].map((c) => TYPES_TERRAIN[c][pl ? 3 : 2]).join(" ou ").replace(/^(.*) ou (.*) ou /, "$1, $2 ou ");
// {v : sa valeur, raisons : ce qui la fait monter, en clair}
// les terrains « n'importe quelle couleur » qui le font payer : dit sous leur nom
const MALUS_TERRAIN = { "Mana Confluence": "1 PV par mana", "City of Brass": "1 blessure par mana",
  "Reflecting Pool": "Seulement les couleurs de vos autres terrains" };
function valeurTerrain(t, x) {
  const f = familleTerrain(t);
  const arrivee = VALEUR_TERRAIN[t.nom] ?? (typeof f[2] === "function" ? f[2](x, t) : f[2]);
  const cs = couleursTerrain(t, x), parts = cs.map((c) => x.part[c] || 0).sort((a, b) => b - a);
  let couleurs = t.fam === "pathway" ? parts[0] + .35 * (parts[1] || 0) : parts.reduce((s, p) => s + p, 0);
  if (t.cols === "*") couleurs = t.nom === "Reflecting Pool" ? x.copie ?? 0.9 : 1;
  if (t.fam === "cherche-base") couleurs *= .8;       // un tour de retard, et seulement un terrain de base
  const raisons = MALUS_TERRAIN[t.nom] ? [MALUS_TERRAIN[t.nom]] : [];
  let bonus = 0;
  const trouveurs = t.types ? x.trouveurs.filter((y) => y.m & t.types && y.nom !== t.nom) : [];
  if (trouveurs.length) {
    bonus += Math.min(6, 1.5 * trouveurs.length);
    const cyc = trouveurs.every((y) => y.cyc), n = trouveurs.length;
    raisons.push(n === 1 ? `${trouveurs[0].fr} peut aller le chercher`
      : cyc ? `Vos ${n} recycleurs de terrain peuvent aller le chercher` : `${n} de vos cartes peuvent aller le chercher`);
  }
  if (t.fam === "triome") bonus += 2;
  if (t.fam === "check" || t.fam === "snarl" || t.fam === "tainted") {
    const n = x.typesPour(t);
    if (n) raisons.push(`${n} de vos terrains sont des ${typesEnClair(t.cols, true)}`);
  }
  if (t.fam === "tango" && x.bases) raisons.push(`Vous jouez ${x.bases} terrains de base`);
  if (t.fam === "fetch" || t.fam === "mirage-fetch") {
    const m = masqueCouleurs(t.cols), typés = x.types.filter((y) => y.types & m && y.nom !== t.nom && [...y.cols].some((c) => !t.cols.includes(c)));
    if (typés.length) raisons.push(`Peut aller chercher ${typés.length === 1 ? `votre ${typés[0].fr}` : `${typés.length} de vos terrains à deux couleurs`}`);
  }
  return { v: arrivee + 50 * Math.min(1, couleurs) + bonus, raisons };
}

// ce que demande un deck : ses couleurs, ses cartes qui vont chercher un terrain, ses terrains. Pour chaque couleur, les
// terrains qui doivent la donner (cible), comme la base de mana des Statistiques (Karsten) : pour chaque carte, les
// sources qu'il faut pour la lancer à son tour prévu (tourPrevu, seuilSources, + 1 si elle a plusieurs couleurs), moins
// celles que donnent déjà les autres cartes (cailloux, créatures, sorts qui vont chercher un terrain : T.m) ; la plus
// exigeante fixe la cible. La part d'une couleur (ce que vaut une source de cette couleur) suit sa cible. tot1 : les
// cartes de ramp à 1 ou 2 manas de chaque couleur (à lancer dès le tour 2). avec : on garde ses terrains (terrainsAViser) ;
// inconnues : les cartes de la liste que la base ne connaît pas, comptées comme des sorts (elles prennent une place)
function lireDeckTerrains(cartes, T, avec = false, inconnues = 0) {
  const w = { W: 0, U: 0, B: 0, R: 0, G: 0 }, lourds = { W: 0, U: 0, B: 0, R: 0, G: 0 }, tot = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const tot1 = { W: 0, U: 0, B: 0, R: 0, G: 0 }, max = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  const trouveurs = [], terrains = [], bases = { W: 0, U: 0, B: 0, R: 0, G: 0 }, autres = [], lanceurs = [], sources = [], gardes = [];
  let sorts = 0, chercheBase = 0, chercheBaseTerrains = 0, mv99 = 0, n99 = 0, pasChers = 0, mdfc = 0;
  for (const e of cartes) {
    const base = NOMS_BASES.get(e.nom.toLowerCase()) || NOMS_BASES.get(String(e.x.nom).toLowerCase());
    const s = T.s[e.x.i];
    if (s) {
      if (s[0] || s[1]) trouveurs.push({ nom: e.x.nom, fr: e.x.fr || e.x.nom, m: s[0] | s[1], cyc: !!s[0] && !s[1], n: e.n });
      if (s[2]) { if (e.x.d & 1) chercheBaseTerrains += e.n; else chercheBase += e.n; }
    }
    if (base) { bases[base] += e.n; continue; }
    if (e.x.d & 1) {                                   // un terrain à effet (Cavern of Souls…) : on n'y touche pas
      const t = T.parNom.get(e.x.nom), garde = t && proposable(t);
      for (let k = 0; k < e.n; k++) (garde ? terrains : autres).push(garde ? t : e.x);
      if (!garde) gardes.push({ t, src: T.m[e.x.i], n: e.n });
      continue;
    }
    sorts += e.n;
    const src = T.m[e.x.i];
    if (src) {
      sources.push({ m: src[0], w: src[1] / 100, mvMin: src[2], n: e.n });
      if (!src[2]) mdfc += e.n * (src[1] === 100 ? 0.74 : 0.38);          // sort // terrain : une part de terrain
    }
    const m = /^(\d+)([WUBRG]*)$/.exec(T.k[e.x.i] || "");
    if (!m) continue;
    const mv = +m[1], poids = e.n * (e.cmd ? 3 : 1) * (mv <= 2 ? 1.5 : 1), parC = {};
    const rampe = !!(src && src[2]) || T.r.has(e.x.i);
    if (!e.cmd) { mv99 += mv * e.n; n99 += e.n; if (T.p && T.p.has(e.x.i)) pasChers += e.n; }
    for (const c of m[2]) { w[c] += poids; parC[c] = (parC[c] || 0) + 1; }
    for (const [c, k] of Object.entries(parC)) {
      tot[c] += e.n;
      if (mv <= 2 && rampe && !e.cmd) tot1[c] += e.n;
      if (k >= 2) lourds[c] += e.n;
      max[c] = Math.max(max[c], k);
    }
    if (m[2]) lanceurs.push({ nom: (e.x.fr || e.x.nom).split(" // ")[0], parC, multi: Object.keys(parC).length >= 2, cmd: !!e.cmd,
      tour: tourPrevu(mv, { x: T.x.has(e.x.i), rampe, cmd: !!e.cmd }) });
  }
  const ident = [..."WUBRG"].filter((c) => w[c] > 0).join("");
  // le nombre de terrains d'après la formule de Karsten (repereTerrains), moins la part des cartes sort // terrain
  const repere = n99 && T.p ? 31.42 + 3.13 * mv99 / n99 - 0.28 * pasChers - mdfc : null;
  const nbTerrains = terrains.length + autres.length + Object.values(bases).reduce((s, k) => s + k, 0);
  const vises = terrainsAViser(sorts + inconnues, nbTerrains, repere, avec), places = vises.n;
  // les sources que donnent les terrains à effet gardés
  const fixes = {};
  for (const c of ident) {
    const bit = 1 << "WUBRG".indexOf(c);
    fixes[c] = gardes.reduce((s, g) => s + g.n * (g.t ? (g.t.cols === "*" || g.t.cols.includes(c) ? poidsTerrain(g.t, ident) : 0)
      : g.src && g.src[0] & bit ? g.src[1] / 100 : 0), 0);
  }
  const cible = {}, pire = {}, part = {};
  for (const c of ident) {
    const bit = 1 << "WUBRG".indexOf(c);
    let p = null;
    for (const l of lanceurs) {
      if (!l.parC[c]) continue;
      const besoin = seuilSources(places, l.tour, l.parC[c]) + (l.multi ? 1 : 0);
      if (besoin === Infinity) continue;
      const deja = sources.filter((y) => y.m & bit && l.tour >= y.mvMin).reduce((s, y) => s + y.w * y.n, 0);
      const v = besoin - deja;
      if (!p || v > p.v + 1e-9 || (Math.abs(v - p.v) < 1e-9 && (l.cmd - p.l.cmd || besoin - p.besoin) > 0)) p = { v, l, besoin, deja };
    }
    pire[c] = p;
    cible[c] = Math.max(1, p ? p.v : 1);
  }
  const somme = Object.values(cible).reduce((s, v) => s + v, 0) || 1;
  for (const c of ident) part[c] = cible[c] / somme;
  return { ident, part, cible, pire, repere, fixes, poids: w, lourds, tot, tot1, max, trouveurs, chercheBase, chercheBaseTerrains,
    terrains, bases, autres, sorts, places, vises, nbTerrains, cartes };
}
// combien de terrains viser. La place libre (100 cartes moins les sorts) tant qu'elle reste dans le repère du gabarit des
// 100 cartes (style choisi, Équilibré par défaut : 36 à 38). Au-delà, il manque des sorts au deck : la formule de Karsten,
// ramenée dans ce repère, et le reste de la place ira à ses prochains sorts. Avec ses terrains, jamais moins qu'il n'en a.
function terrainsAViser(sorts, nbTerrains, repere, avec) {
  const st = styleArticle(), [lo, hi] = GABARIT_CIBLES[st].terrains, place = Math.max(0, 100 - sorts);
  const karsten = repere == null ? Math.round((lo + hi) / 2) : Math.round(repere);
  const vise = place > hi ? Math.min(hi, Math.max(lo, karsten)) : place, n = Math.max(avec ? nbTerrains : 0, vise);
  return { n, place, lo, hi, karsten, style: st, libre: Math.max(0, place - n), deja: n > vise };
}

// le meilleur choix dans le budget : la plus grande somme des gains, au plus « places » terrains. Pour chaque nombre de
// terrains, les choix qui ne coûtent pas plus cher qu'un autre pour un gain moindre (au centime près, par pas de 10 c)
function sacTerrains(items, budget, places) {
  const pas = 0.1, W = Math.floor(budget / pas + 1e-6);
  let etats = [{ n: 0, w: 0, s: 0, choix: null }];
  for (const [i, it] of items.entries()) {
    const wi = Math.max(0, Math.round(it.prix / pas));
    const nouveaux = [];
    for (const e of etats) {
      if (e.n + 1 > places || e.w + wi > W) continue;
      nouveaux.push({ n: e.n + 1, w: e.w + wi, s: e.s + it.g, choix: { i, suite: e.choix } });
    }
    const tous = etats.concat(nouveaux), parN = new Map();
    for (const e of tous) (parN.get(e.n) || parN.set(e.n, []).get(e.n)).push(e);
    etats = [];
    for (const l of parN.values()) {
      l.sort((a, b) => a.w - b.w || b.s - a.s);
      let meilleur = -Infinity;
      for (const e of l) if (e.s > meilleur + 1e-9) { etats.push(e); meilleur = e.s; }
    }
  }
  let fin = etats[0];
  for (const e of etats) if (e.s > fin.s + 1e-9 || (Math.abs(e.s - fin.s) < 1e-9 && e.w < fin.w)) fin = e;
  const res = [];
  for (let c = fin.choix; c; c = c.suite) res.push(items[c.i]);
  return res;
}

// les sources de chaque couleur : les terrains qui la donnent, comptés comme Karsten (sourcesKarsten) : Exotic Orchard
// et Reflecting Pool 3/4, un terrain qui donne l'une ou l'autre (pathways, Fabled Passage) 2/3 à partir de trois couleurs
const poidsTerrain = (t, ident) => (SOURCES_TROIS_QUARTS.has(t.nom) ? 0.75
  : ident.length >= 3 && (t.fam === "pathway" || (t.fam === "cherche-base" && t.cols === "*")) ? 2 / 3 : 1);
function sourcesTerrains(terrains, bases, ident, fixes = {}) {
  const s = {};
  for (const c of ident) s[c] = (bases[c] || 0) + (fixes[c] || 0);
  for (const t of terrains) for (const c of ident) if (t.cols === "*" || t.cols.includes(c)) s[c] += poidsTerrain(t, ident);
  return s;
}
// les terrains de base qui complètent : un à un, à la couleur la plus loin de ses sources (cible) ; en trop, on retire
// à celle qui en a le plus pour sa cible
function repartirBases(n, terrains, ident, cible, depart = null, fixes = {}) {
  const b = {};
  for (const c of ident) b[c] = depart ? depart[c] || 0 : 0;
  let reste = n - Object.values(b).reduce((s, k) => s + k, 0);
  const sources = () => sourcesTerrains(terrains, b, ident, fixes);
  while (reste > 0 && ident) {
    const s = sources(), c = [...ident].sort((x, y) => s[x] / cible[x] - s[y] / cible[y] || cible[y] - cible[x])[0];
    b[c]++; reste--;
  }
  while (reste < 0) {
    const s = sources(), c = [...ident].filter((k) => b[k] > 0).sort((x, y) => s[y] / cible[y] - s[x] / cible[x])[0];
    if (!c) break;
    b[c]--; reste++;
  }
  return b;
}

// les terrains d'un deck : deck (lireDeckTerrains), avec ou sans ses terrains actuels ; budget en euros ; ub : les
// cartes Universes Beyond aussi ; possedees : les noms des cartes qu'on a (elles ne coûtent rien)
function composerTerrains(d, T, { avec, budget, ub, possedees }) {
  const ident = d.ident, actuels = avec ? d.terrains : [];
  const utilitaires = d.autres.length;                 // les terrains d'une couleur, à effet : on n'y touche pas
  const places = Math.max(0, d.places - utilitaires), ajouts = d.places > d.nbTerrains;
  // assez de terrains de base pour les cartes qui vont en chercher un (celles du deck, et les terrains choisis)
  const minBases = () => Math.min(places, 6 + 2 * Math.min(5, d.chercheBase + choisis.filter((t) => t.fam === "cherche-base").length));
  const dedans = new Set(actuels.map((t) => t.nom));
  const cands = T.liste.filter((t) => dedans.has(t.nom) || (proposable(t) && (ub || !t.ub) && (t.prix != null || possedees.has(t.nom))
    && (t.cols === "*" ? ident.length >= 2 : [...t.cols].every((c) => ident.includes(c))
      && (t.fam === "thriving" ? ident.length >= 2 : t.cols.length >= 2))));
  const prixDe = (t) => (dedans.has(t.nom) || possedees.has(t.nom) ? 0 : t.prix);
  let choisis = actuels.slice(), bases = avec ? { ...d.bases } : repartirBases(places - actuels.length, actuels, ident, d.cible, null, d.fixes);
  // le contexte d'un choix : ses terrains typés, ses terrains de base, les cartes qui vont chercher un type ; copie : ce
  // que donne Reflecting Pool, les couleurs de vos autres terrains (la chance d'avoir chacune parmi trois autres terrains
  // en jeu, selon sa part)
  const contexte = () => {
    const typés = choisis.filter((t) => t.types).map((t) => ({ nom: t.nom, fr: nomTerrain(t), types: t.types, cols: t.cols }));
    const b = { ...bases }, nbBases = Object.values(b).reduce((s, k) => s + k, 0);
    const trouveurs = d.trouveurs.filter((y) => !T.parNom.has(y.nom) || choisis.some((t) => t.nom === y.nom));
    const autres = choisis.filter((t) => t.nom !== "Reflecting Pool"), nb = autres.length + nbBases + utilitaires;
    const src = sourcesTerrains(autres, b, ident, d.fixes);
    const copie = nb ? [...ident].reduce((v, c) => v + d.part[c] * (1 - (1 - Math.min(1, src[c] / nb)) ** 3), 0) : 0;
    return { ident, part: d.part, bases: nbBases, types: typés, trouveurs, copie,
      typesPour: (t) => { const m = masqueCouleurs(t.cols); return [...t.cols].reduce((s, c) => s + (b[c] || 0), 0)
        + typés.filter((y) => y.nom !== t.nom && y.types & m).length; } };
  };
  // gardes : les terrains du deck à garder quoi qu'il arrive (voir plus bas)
  const composer = (gardes) => {
    for (let passe = 0; passe < 3; passe++) {
      const x = contexte();
      const vBase = 50 + 50 * [...ident].reduce((s, c) => s + d.part[c] ** 2, 0);    // un terrain de base, en moyenne
      const items = [];
      for (const t of cands) {
        if (gardes.has(t.nom)) continue;
        const { v } = valeurTerrain(t, x);
        // un terrain de base a aussi ses atouts (cartes qui cherchent un terrain de base, battlelands…) : un autre terrain
        // n'est proposé que s'il vaut nettement mieux, et un échange doit valoir la peine (pas un ajout : il reste de la place)
        const g = v - vBase - (dedans.has(t.nom) ? 0 : avec && !ajouts ? 8 : 6);
        if (g > 0) items.push({ t, g, prix: prixDe(t) });
      }
      items.sort((a, b) => b.g - a.g);
      choisis = actuels.filter((t) => gardes.has(t.nom)).concat(sacTerrains(items, budget, places - minBases() - gardes.size).map((it) => it.t));
      bases = repartirBases(places - choisis.length, choisis, ident, d.cible, avec ? d.bases : null, d.fixes);
    }
  };
  // ce qui manque à chaque couleur pour atteindre sa cible, compté selon la place de la couleur dans le deck (ses cartes)
  const total = [...ident].reduce((s, c) => s + d.poids[c], 0) || 1;
  const manque = (terrains, b) => { const s = sourcesTerrains(terrains, b, ident, d.fixes); return [...ident].reduce((m, c) => m + d.poids[c] / total * Math.max(0, d.cible[c] - s[c]), 0); };
  // avec ses terrains : jamais une base plus loin de ses objectifs que la sienne (seul le manque compte) ; sinon, on
  // garde celui des terrains sortis qui comble le mieux ce qui manque, et on refait le choix
  const gardes = new Set();
  composer(gardes);
  const avant = avec ? manque(actuels, d.bases) : Infinity;
  while (manque(choisis, bases) > avant + 1e-9) {
    const restent = new Set(choisis.map((t) => t.nom)), sortis = actuels.filter((t) => !restent.has(t.nom) && !gardes.has(t.nom));
    if (!sortis.length) break;
    const s = sourcesTerrains(choisis, bases, ident, d.fixes), x = contexte();
    const aide = (t) => Math.round(1e6 * [...ident].reduce((a, c) => a + ((t.cols === "*" || t.cols.includes(c)) && s[c] < d.cible[c] - 1e-9 ? poidsTerrain(t, ident) : 0), 0));
    const cle = (t) => [aide(t), valeurTerrain(t, x).v];
    const t = sortis.reduce((m, t) => { const [a, v] = cle(t), [am, vm] = cle(m); return a > am || (a === am && v > vm) ? t : m; });
    gardes.add(t.nom);
    composer(gardes);
  }
  const x = contexte();
  const lignes = choisis.map((t) => ({ t, ...valeurTerrain(t, x), prix: prixDe(t), a: possedees.has(t.nom) && !dedans.has(t.nom) }));
  return { lignes, bases, x, places, utilitaires, sources: sourcesTerrains(choisis, bases, ident, d.fixes) };
}

// les decks et la collection de l'appli en ligne (telephone.js : IndexedDB « atelier-telephone »), sur le même domaine.
// Rien n'est créé si l'appli n'y a jamais été ouverte (la base vide est abandonnée : l'appli la créera elle-même).
function lireAppli(cle) {
  return new Promise((ok) => {
    if (!document.documentElement.classList.contains("connecte") || !window.indexedDB) { ok(null); return; }
    let r;
    try { r = indexedDB.open("atelier-telephone"); } catch (_) { ok(null); return; }
    r.onupgradeneeded = () => r.transaction.abort();
    r.onerror = r.onblocked = () => ok(null);
    r.onsuccess = () => {
      const db = r.result, fin = (v) => { ok(v); db.close(); };
      try {
        const q = db.transaction("fichiers", "readonly").objectStore("fichiers").get(cle);
        q.onsuccess = () => fin(q.result || null);
        q.onerror = () => fin(null);
      } catch (_) { fin(null); }
    };
  });
}
async function mesDecksAppli() {
  const idx = await lireAppli("index.json.gz"), api = idx && idx.donnees && idx.donnees.api;
  if (!api) return null;
  const decks = (api["/api/decks"] || []).filter((x) => x && x.id && !String(x.id).startsWith("Corbeille"));
  // les cartes libres dans les classeurs ; celle d'un autre deck reste à acheter, comme dans les Achats
  const possedees = new Set(Object.entries(api["/api/ou-sont"] || {}).filter(([, v]) => (v.classeur || 0) > 0).map(([nom]) => nom));
  return { decks: decks.map((x) => ({ id: x.id, titre: x.titre || x.id })), possedees };
}
async function listeDeckAppli(id) {
  const dep = await lireAppli("@depot");
  return (dep && dep.fichiers && dep.fichiers[`${id}/archidekt.txt`]) || "";
}
// Le deck d'un outil qui lit une liste (analyse, bracket, deck-terrains) : ouverts à tous, on y colle sa liste ;
// connecté, on peut aussi prendre un de ses decks. En tête : « Votre deck », et à côté le choix « Mes decks | Coller une
// liste », là dès l'affichage (classe « connecte », posée avant), sur le dernier pris (gardé pour tous les outils) ; sans
// deck dans ce navigateur, il s'efface. titre : le titre de l'outil, que cette tête remplace ; champ : la liste à coller ;
// caches : ce que « Mes decks » cache encore (le bouton qui lance : un deck choisi se lit tout de suite) ; decks : la
// lecture de mesDecksAppli ; choisi(id) : un deck vient d'être pris, sa liste est dans le champ.
const prefSource = () => (prefArticle().source === "coller" ? "coller" : "decks");
function sourceDeck(el, { titre, champ, caches = [], decks, choisi }) {
  if (!document.documentElement.classList.contains("connecte")) return;
  const zone = document.createElement("div"), id = champ.id + "-deck";
  zone.className = "src-deck";
  zone.innerHTML = `<div class="src-tete"><div class="bloc-titre"><label for="${id}">Votre deck</label>${AIDE_LISTE}</div>
      <div class="segments src-choix" role="group" aria-label="Votre deck">
        <button type="button" data-src="decks">Mes decks</button><button type="button" data-src="coller">Coller une liste</button></div></div>
    <select class="champ src-liste" id="${id}"><option value="">Choisir un deck…</option></select>`;
  titre.before(zone);
  const choix = $(".src-liste", zone), lib = $("label", zone);
  const montrer = () => {
    const ici = zone.isConnected, s = ici ? prefSource() : "coller";
    for (const b of $$("[data-src]", zone)) { b.classList.toggle("actif", b.dataset.src === s); b.setAttribute("aria-pressed", b.dataset.src === s); }
    titre.hidden = ici;
    choix.hidden = s !== "decks";
    $(".aide-q", zone).hidden = s === "decks";
    for (const x of [champ, ...caches]) x.hidden = s === "decks";
    lib.htmlFor = s === "decks" ? id : champ.id;
    el.classList.toggle("src-decks", s === "decks");
  };
  montrer();
  for (const b of $$("[data-src]", zone)) b.onclick = () => {
    majPrefArticle({ source: b.dataset.src });
    if (b.dataset.src === "coller") champ.focus();
  };
  document.addEventListener("pref-article", montrer);
  const sans = () => { zone.remove(); montrer(); };
  decks.then((a) => {
    if (!a || !a.decks.length) return sans();
    choix.insertAdjacentHTML("beforeend", a.decks.map((x) => `<option value="${esc(x.id)}">${esc(x.titre)}</option>`).join(""));
    choix.onchange = async () => {
      if (!choix.value) return;
      const id = choix.value;
      champ.value = await listeDeckAppli(id);
      if (champ.value) choisi(id);
    };
  }).catch(sans);
}
// la page d'un de ses decks, dans l'appli (onglet : liste, bracket…)
const lienDeckAppli = (id, onglet = "") => `${MES_DECKS_URL}#/deck/${enc(id)}${onglet ? "/" + onglet : ""}`;

const prefTerrains = () => ({ ub: false, max: 5, budget: 30, onglet: "sans", possedees: true, ...(prefArticle().terrains || {}) });
const majPrefTerrains = (m) => majPrefArticle({ terrains: { ...prefTerrains(), ...m } });
const miniTerrain = (t) => `<span class="ter-mini">${t.img ? `<img src="${esc(imageScryfall(t.img, "small"))}" alt="" width="146" height="204">` : ""}</span>`;
const nomCarteTerrain = (t) => `<span class="nc" data-apercu="${esc(t.nom)}"${t.img ? ` data-image="${esc(imageScryfall(t.img))}"` : ""}>${esc(nomTerrain(t))}</span>`;
const pipsCouleurs = (cs) => [...cs].map(symbole).join("");
// le « ? » d'une case : une fenêtre qui l'explique, comme les pense-bêtes de la recherche avancée
const AIDES_TERRAINS = {
  ub: ["Universes Beyond", "Les cartes Universes Beyond reprennent d'autres univers : Marvel, Final Fantasy, Le Seigneur des Anneaux… Certaines tables n'en veulent pas. Cochez la case pour que l'outil les propose aussi."],
  poss: ["Mes cartes comptent 0 €", "Les terrains libres dans vos classeurs ne coûtent rien : ils ne prennent rien sur votre budget, et l'outil les marque « J'en ai ». Un terrain déjà joué dans un autre deck garde son prix."],
  cibles: ["Terrains à viser par couleur", "Pour chaque carte, l'outil compte les terrains de sa couleur qu'il faut pour la lancer à temps 9 fois sur 10 environ (au tour 3 pour une carte à 3 manas), d'après les calculs de Frank Karsten. Les deux premiers tours servent au ramp : une autre carte à 1 ou 2 manas compte comme lancée au tour 3. Un sort à X compte avec X = 2. Les cailloux, les créatures qui donnent du mana et les sorts qui vont chercher un terrain en donnent déjà une partie : ils sont déduits. La carte la plus exigeante fixe le chiffre de sa couleur. Un terrain qui donne deux couleurs compte pour les deux."],
  repere: ["Combien de terrains", "La formule de Frank Karsten : 31,42 + 3,13 × le coût moyen de vos sorts, moins 0,28 par sort de pioche ou de ramp à 2 manas ou moins. Une carte sort // terrain compte pour un peu plus d'un tiers de terrain (trois quarts si elle est mythique)."],
  vises: ["Terrains à viser", "Votre deck n'a pas encore toutes ses cartes : l'outil ne remplit pas la place qui reste avec des terrains. Il vise le nombre que donne la formule de Frank Karsten (31,42 + 3,13 × le coût moyen de vos sorts, moins 0,28 par sort de pioche ou de ramp à 2 manas ou moins), sans sortir du repère du gabarit des 100 cartes : 36 à 38 terrains pour un deck équilibré, 34 à 36 pour un deck agressif, 37 à 39 pour un deck de contrôle. Le style se choisit dans l'outil « Gabarit des 100 cartes ». Les terrains de votre deck sont gardés, et les sources par couleur sont calculées pour ce nombre de terrains."],
};
const aideCase = (k) => `<button type="button" class="aide-q" data-aide="${k}" aria-label="${esc(AIDES_TERRAINS[k][0])} : explication">?</button>`;
function brancherAides(el) {
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest(".aide-q[data-aide]"), a = b && AIDES_TERRAINS[b.dataset.aide];
    if (a) ouvrirModale(`<h2>${esc(a[0])}</h2><div class="pense-bete"><p>${esc(a[1])}</p></div>`, null, { focus: false });
  });
}
const caseUB = (ub) => `<label class="ter-coche"><input type="checkbox" data-ub${ub ? " checked" : ""}> Universes Beyond</label>${aideCase("ub")}`;

// ---- « terrains » : les familles dans vos couleurs
const MAX_PRIX_TERRAINS = [[0.5, "0,50 €"], [2, "2 €"], [5, "5 €"], [15, "15 €"], [0, "Tout"]];
// l'explorateur s'ouvre sur trois couleurs (Jund, celles de Korvold dans les articles) tant qu'aucune n'est choisie ;
// rien n'est enregistré avant un clic (les couleurs servent aussi au gabarit des autres articles)
const COULEURS_TERRAINS = "BRG";
function blocTerrains(el) {
  let T = null, tout = false;
  el.innerHTML = `<div class="gab-barre ter-barre"><div class="gab-couleurs">${choixCouleurs(COULEURS_TERRAINS)}</div>
    <div class="ter-max"><span class="bloc-titre">Prix max par terrain</span><div class="segments" role="group" aria-label="Prix max par terrain"></div></div>
    <span class="ter-ub"></span></div><div class="ter-familles" aria-live="polite"><p class="muet">Chargement…</p></div>`;
  const barre = $(".gab-barre", el), zone = $(".ter-familles", el);
  brancherCouleurs(barre, COULEURS_TERRAINS);
  brancherAides(barre);
  const dessiner = () => {
    const c = couleursArticle() || COULEURS_TERRAINS, p = prefTerrains();
    for (const b of $$("[data-k]", barre)) { b.classList.toggle("actif", c.includes(b.dataset.k)); b.setAttribute("aria-pressed", c.includes(b.dataset.k)); }
    $(".segments", barre).innerHTML = MAX_PRIX_TERRAINS.map(([v, lib]) =>
      `<button type="button" data-max="${v}" class="${v === p.max ? "actif" : ""}" aria-pressed="${v === p.max}">${lib}</button>`).join("");
    for (const b of $$("[data-max]", barre)) b.onclick = () => majPrefTerrains({ max: +b.dataset.max });
    $(".ter-ub", barre).innerHTML = caseUB(p.ub);
    $("[data-ub]", barre).onchange = (ev) => majPrefTerrains({ ub: ev.target.checked });
    if (!T) return;
    if (c.length < 2) { zone.innerHTML = `<p class="muet">Choisissez au moins deux couleurs.</p>`; return; }
    const part = {};
    for (const k of c) part[k] = 1 / c.length;
    const x = { ident: c, part, bases: 12, types: [], trouveurs: [], typesPour: () => 10 };
    const fams = new Map();
    for (const t of T.liste) {
      if (!proposable(t) || (t.ub && !p.ub) || t.fam === "autre") continue;
      const ok = t.cols === "*" || ([...t.cols].every((k) => c.includes(k)) && (t.fam === "thriving" || t.cols.length >= 2));
      if (!ok) continue;
      if (!fams.has(t.fam)) fams.set(t.fam, { k: t.fam, v: 0, l: [] });
      fams.get(t.fam).l.push(t);
    }
    // la note d'une famille : celle de son meilleur terrain dans le budget (sinon, de son meilleur tout court)
    const max = p.max || Infinity, AFFICHEES = 12;
    for (const f of fams.values()) {
      const dans = f.l.filter((t) => t.prix != null && t.prix <= max);
      f.v = Math.max(...(dans.length ? dans : f.l).map((t) => valeurTerrain(t, x).v));
    }
    const liste = [...fams.values()].sort((a, b) => b.v - a.v);
    zone.innerHTML = `<ul class="ter-fams">${liste.slice(0, tout ? liste.length : AFFICHEES).map((f) => {
      const [nom, comment] = FAMILLES_TERRAINS[f.k];
      const prix = f.l.map((t) => t.prix).filter((v) => v != null).sort((a, b) => a - b);
      const dans = f.l.filter((t) => t.prix != null && t.prix <= max).sort((a, b) => a.rk - b.rk);
      const hors = f.l.filter((t) => !(t.prix != null && t.prix <= max)).sort((a, b) => (a.prix ?? 1e9) - (b.prix ?? 1e9));
      // un terrain par association de couleurs (le plus joué dans le budget), puis les suivants jusqu'à 3 ; « toutes
      // couleurs », des terrains tous différents : chacun de ceux du budget
      const ordre = [...dans, ...hors], vues = new Set(), ex = [], typé = f.l.some((t) => t.types);
      const n = f.k === "toutes" ? Math.max(3, dans.length) : 3;
      for (const t of ordre) if (!vues.has(t.cols)) { vues.add(t.cols); ex.push(t); }
      for (const t of ordre) if (ex.length < n && !ex.includes(t)) ex.push(t);
      ex.sort((a, b) => ordre.indexOf(a) - ordre.indexOf(b));
      const fourchette = prix.length ? (prix[0] === prix[prix.length - 1] ? euros(prix[0]) : `${euros(prix[0])} à ${euros(prix[prix.length - 1])}`) : "";
      const note = `<span class="ter-note">${virgule(Math.min(10, f.v / 10))}/10</span>`;
      if (!dans.length) return `<li class="ter-fam hors"><b>${esc(nom)}</b><span>${esc(comment)}</span><span class="ter-prix">${fourchette}</span></li>`;
      return `<li class="ter-fam"><div class="ter-fam-t"><b>${esc(nom)}</b><span>${esc(comment)}${typé ? ` · <span class="ter-type">typés</span>` : ""}</span>${note}</div>
        <div class="ter-cartes${ex.length > 3 ? " defile" : ""}">${ex.map((t) => `<div class="ter-carte${t.prix != null && t.prix <= max ? "" : " trop"}">
          <span class="gab-carte" data-image="${esc(imageScryfall(t.img))}">${t.img ? `<img src="${esc(imageScryfall(t.img))}" alt="${esc(nomTerrain(t))}" width="488" height="680" loading="lazy">` : ""}</span>
          <span>${esc(nomTerrain(t))}</span><span class="ter-prix">${euros(t.prix)}</span></div>`).join("")}</div></li>`;
    }).join("")}</ul>${!tout && liste.length > AFFICHEES ? `<div class="ter-actions"><button type="button" class="btn ter-tout">Voir les ${liste.length - AFFICHEES} autres familles</button></div>` : ""}`;
    const b = $(".ter-tout", zone);
    if (b) b.onclick = () => { tout = true; dessiner(); };
  };
  dessiner();
  chargerTerrains().then((d) => { T = d; dessiner(); }).catch((e) => { zone.innerHTML = `<p class="erreur">${esc(e.message || e)}</p>`; });
  document.addEventListener("pref-article", dessiner);
}

// ---- « deck-terrains » : les terrains de votre deck (deux onglets : sans ses terrains, avec)
const ONGLETS_TERRAINS = [["sans", "Mon deck n'a pas encore de terrains"], ["avec", "Mon deck a déjà des terrains"]];
// arrivé de la base de mana d'un deck (teteBaseMana) : #deck=…&onglet=…&liste=… sur la page de l'outil, lu une fois, puis
// effacé de l'adresse
function arriveeTerrains() {
  if (!PARTAGE || PARTAGE.page !== "outil" || !/^#deck=/.test(location.hash)) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(history.state, "", location.pathname + location.search);
  const onglet = ONGLETS_TERRAINS.some(([k]) => k === h.get("onglet")) ? h.get("onglet") : "";
  return { deck: h.get("deck") || "", onglet, liste: h.get("liste") || "" };
}
function blocDeckTerrains(el) {
  let res = null, appli = null, deck = "";               // deck : un de ses decks, pris tel quel (sourceDeck)
  const arrivee = arriveeTerrains();
  if (arrivee && arrivee.onglet) majPrefTerrains({ onglet: arrivee.onglet });
  const p0 = prefTerrains();
  el.innerHTML = `<div class="segments ter-onglets" role="tablist" aria-label="Votre deck">${ONGLETS_TERRAINS.map(([k, lib]) =>
    `<button type="button" role="tab" data-onglet="${k}">${lib}</button>`).join("")}</div>
    <div class="ter-deck">
      <div class="ter-deck-l"><div class="bloc-titre"><label for="ter-liste">Votre deck</label>${AIDE_LISTE}</div></div>
      <textarea id="ter-liste" class="champ" rows="5" spellcheck="false" placeholder="1 Edgar Markov [Commander]&#10;1 Sol Ring&#10;1 Arcane Signet&#10;…"></textarea>
      <div class="ter-reglages"><label class="ter-budget"><span>Budget</span><input class="champ" type="number" inputmode="decimal" min="0" step="1" value="${esc(p0.budget)}"><span>€</span></label>
        <span class="ter-poss"></span><span class="ter-ub"></span></div>
      <div class="ter-lancer"><button type="button" class="btn btn-accent ter-go"></button></div>
    </div><div class="ter-res" aria-live="polite"></div>`;
  const champ = $("textarea", el), zone = $(".ter-res", el), bouton = $(".ter-go", el), budget = $(".ter-budget input", el);
  brancherAides($(".ter-reglages", el));
  brancherAides(zone);
  brancherAideListe(el);
  const majOnglets = () => {
    const o = prefTerrains().onglet;
    for (const b of $$("[data-onglet]", el)) { b.classList.toggle("actif", b.dataset.onglet === o); b.setAttribute("aria-selected", b.dataset.onglet === o); }
    bouton.textContent = o === "avec" ? "Améliorer mes terrains" : "Trouver mes terrains";
    $(".ter-ub", el).innerHTML = caseUB(prefTerrains().ub);
    $("[data-ub]", el).onchange = (ev) => { majPrefTerrains({ ub: ev.target.checked }); if (res) calculer(); };
  };
  for (const b of $$("[data-onglet]", el)) b.onclick = () => { majPrefTerrains({ onglet: b.dataset.onglet }); majOnglets(); if (res) calculer(); };
  budget.onchange = () => { majPrefTerrains({ budget: Math.max(0, +budget.value || 0) }); if (res) calculer(); };
  majOnglets();
  // connecté : ses decks (sourceDeck), et la case « Mes cartes comptent 0 € »
  const decks = mesDecksAppli();
  champ.addEventListener("input", () => { deck = ""; });
  sourceDeck(el, { titre: $(".ter-deck-l", el), champ, caches: [$(".ter-lancer", el)], decks, choisi: (id) => { deck = id; calculer(); } });
  decks.then((a) => {
    appli = a;
    if (!a) return;
    if (a.possedees.size) {
      $(".ter-poss", el).innerHTML = `<label class="ter-coche"><input type="checkbox" data-poss${prefTerrains().possedees ? " checked" : ""}> Mes cartes comptent 0 €</label>${aideCase("poss")}`;
      $("[data-poss]", el).onchange = (ev) => { majPrefTerrains({ possedees: ev.target.checked }); if (res) calculer(); };
    }
  }).catch(() => {});
  // arrivé d'un deck : un des siens, choisi dans « Mes decks » (« Appliquer au deck » possible) ; sinon sa liste, collée
  if (arrivee) {
    const coller = () => { if (!arrivee.liste) return; champ.value = arrivee.liste; calculer(); };
    decks.then((a) => {
      const choix = $(".src-liste", el);
      if (a && choix && a.decks.some((x) => x.id === arrivee.deck)) {
        majPrefArticle({ source: "decks" });
        choix.value = arrivee.deck;
        choix.onchange();
        return;
      }
      if (choix) majPrefArticle({ source: "coller" });
      coller();
    }).catch(coller);
  }

  const calculer = async () => {
    const lus = lireListeArticle(champ.value);
    if (!lus.length) {
      zone.innerHTML = `<p class="muet">${el.classList.contains("src-decks") ? "Choisissez d'abord un deck." : "Collez d'abord votre deck, une carte par ligne."}</p>`;
      return;
    }
    bouton.disabled = true;
    if (!res) zone.innerHTML = `<p class="muet">Calcul…</p>`;
    try {
      const [G, T] = await Promise.all([chargerGabarit(), chargerTerrains()]);
      if (G.date !== T.date) { indexGabarit = null; donneesTerrains = null; throw new Error("Les cartes ont été mises à jour : relancez le calcul."); }
      const cartes = [], inconnues = [], gardees = [];         // gardees : les lignes des inconnues, pour la nouvelle liste
      let nInconnues = 0;
      for (const e of lus) {
        const x = G.trouver(e.nom);
        if (x) { cartes.push({ ...e, x }); continue; }
        inconnues.push(e.nom); gardees.push(`${e.n} ${e.nom}${e.cmd ? " *CMDR*" : ""}`); nInconnues += e.n;
      }
      const p = prefTerrains(), avec = p.onglet === "avec";
      const d = lireDeckTerrains(cartes, T, avec, nInconnues);
      const possedees = p.possedees && appli ? appli.possedees : new Set();
      res = { d, avec, inconnues, lus, cartes };
      if (d.ident.length < 2) { zone.innerHTML = besoinsTerrains(d) + `<p class="muet">Un deck d'une seule couleur n'a besoin que de terrains de base (et de terrains à effet) : rien à proposer ici.</p>`; return; }
      if (avec && !d.terrains.length && !Object.values(d.bases).some(Boolean)) {
        zone.innerHTML = `<p class="muet">Ce deck n'a pas de terrains : passez à l'onglet « Mon deck n'a pas encore de terrains ».</p>`; return;
      }
      const r = composerTerrains(d, T, { avec, budget: Math.max(0, +budget.value || 0), ub: p.ub, possedees });
      zone.innerHTML = besoinsTerrains(d) + (avec ? echangesTerrains(d, r, gardees) : listeTerrains(d, r))
        + (inconnues.length ? `<p class="muet">Non reconnue${inconnues.length > 1 ? "s" : ""} : ${inconnues.map(esc).join(", ")}</p>` : "");
      const copier = $(".ter-copier", zone);
      if (copier) copier.onclick = async () => {
        try { await navigator.clipboard.writeText(copier.dataset.texte || ""); toast("Liste copiée."); } catch (e) { erreur(e); }
      };
      // un de ses decks : ces terrains, mis dedans par l'appli (appliquerDemande)
      const vises = terrainsVises(d, r);
      if (copier && deck && el.classList.contains("src-decks") && vises.change) {
        copier.classList.remove("btn-accent");
        copier.insertAdjacentHTML("beforebegin", `<a class="btn btn-accent ter-appliquer" href="${esc(lienDeckAppli(deck))}" target="_blank" rel="noopener">${ico("coche")}Appliquer au deck dans l'Atelier</a>`);
        const id = deck;
        $(".ter-appliquer", zone).onclick = () => {
          try { localStorage.setItem(APPLIQUER, JSON.stringify({ deck: id, terrains: vises.terrains, bases: vises.bases, quand: Date.now() })); }
          catch (_) { /* stockage refusé : l'appli s'ouvre sans rien changer */ }
        };
      }
    } catch (e) {
      zone.innerHTML = `<p class="erreur">${esc(e.message || e)}</p>`;
    } finally { bouton.disabled = false; }
  };
  bouton.onclick = calculer;
}
// les terrains à avoir dans le deck, pour « Appliquer au deck dans l'Atelier » : chaque terrain non basique que l'outil
// gère (ceux du deck, ceux qu'il propose) et chaque couleur de base, avec son nombre visé ; change : le deck en sera modifié
function terrainsVises(d, r) {
  const terrains = {}, avant = {}, bases = {};
  for (const t of d.terrains) { terrains[t.nom] = 0; avant[t.nom] = (avant[t.nom] || 0) + 1; }
  for (const y of r.lignes) terrains[y.t.nom] = (terrains[y.t.nom] || 0) + 1;
  for (const c of "WUBRG") if (d.bases[c] || r.bases[c]) bases[c] = r.bases[c] || 0;
  const change = Object.entries(terrains).some(([nom, n]) => n !== (avant[nom] || 0)) || Object.entries(bases).some(([c, n]) => n !== (d.bases[c] || 0));
  return { terrains, bases, change };
}
// « Ce que demande votre deck », en clair
function besoinsTerrains(d) {
  const l = [], nomC = (c) => NOMS_COULEURS[c];
  const princ = [...d.ident].sort((a, b) => d.poids[b] - d.poids[a])[0];
  if (d.ident.length >= 2 && d.lourds[princ] >= 3) {
    l.push(`<b>Surtout du ${nomC(princ)}</b> : ${d.lourds[princ]} cartes à ${symbole(princ).repeat(2)} ou plus${d.max[princ] >= 3 ? `, jusqu'à ${symbole(princ).repeat(d.max[princ])}` : ""}`);
  }
  const tot = [...d.ident].filter((c) => d.tot1[c] >= 2).sort((a, b) => d.tot1[b] - d.tot1[a]);
  if (tot.length) {
    const n = tot.reduce((s, c) => s + d.tot1[c], 0);
    l.push(`<b>${tot.map(symbole).join(" et ")} dès le tour 2</b> : ${n} cartes de ramp à 1 ou 2 manas`);
  }
  const cyc = d.trouveurs.filter((y) => y.cyc), autres = d.trouveurs.filter((y) => !y.cyc && !d.terrains.some((t) => t.nom === y.nom));
  const typesDe = (l) => couleursMasque(l.reduce((m, y) => m | y.m, 0));
  const doubles = (cs) => `priorité aux terrains doubles qui sont aussi des ${typesEnClair(cs, true)}`;
  if (cyc.length) l.push(`<b>${cyc.length === 1 ? `${esc(cyc[0].fr)} va` : `Vos ${cyc.reduce((s, y) => s + y.n, 0)} recycleurs de terrain vont`} chercher ${typesEnClair(typesDe(cyc))}</b> : ${doubles(typesDe(cyc))}`);
  if (autres.length) l.push(`<b>${autres.length === 1 ? `${esc(autres[0].fr)} va` : `${autres.length} de vos cartes vont`} chercher ${typesEnClair(typesDe(autres))}</b>, même non basique : ${doubles(typesDe(autres))}`);
  if (d.chercheBase) l.push(`<b>${d.chercheBase} carte${d.chercheBase > 1 ? "s vont" : " va"} chercher un terrain de base</b> : l'outil en garde assez`);
  const cibles = [...d.ident].filter((c) => d.pire[c]).map((c) => `${symbole(c)} ${cibleTerrains(d, c)} pour ${esc(d.pire[c].l.nom)}`);
  if (cibles.length) l.push(`<b>Terrains à viser par couleur</b> : ${cibles.join(", ")}${aideCase("cibles")}`);
  const v = d.vises, gab = `le gabarit ${GABARIT_STYLES.find(([k]) => k === v.style)[1]}`;
  l.push(!v.libre ? `<b>${d.places} places</b> pour les terrains (${d.sorts} autres cartes)${d.repere == null ? ""
    : ` : votre deck en demande ${Math.round(d.repere)}${aideCase("repere")}`}`
    : `<b>${d.places} terrains à viser</b>${aideCase("vises")} : ${v.deja ? `vous en avez déjà plus que ${gab} (${v.hi} au plus)`
      : d.repere == null ? `le milieu du gabarit` : v.karsten > v.hi ? `Karsten en demande ${v.karsten}, ${gab} s'arrête à ${v.hi}`
      : v.karsten < v.lo ? `Karsten en demande ${v.karsten}, ${gab} part de ${v.lo}` : `ce que demande votre deck d'après Karsten`}. Il restera ${v.libre} place${v.libre > 1 ? "s" : ""} pour vos prochains sorts`);
  return `<ul class="ter-besoins"><li class="ter-besoins-t">Ce que demande votre deck</li>${l.map((x) => `<li>${x}</li>`).join("")}</ul>`;
}
const cibleTerrains = (d, c) => Math.ceil(d.cible[c] - 1e-9);
const basesEnClair = (b) => Object.entries(b).filter(([, n]) => n).sort((a, b2) => b2[1] - a[1])
  .map(([c, n]) => `${n} ${n > 1 ? TYPES_TERRAIN[c][3] : TYPES_TERRAIN[c][1]}`).join(", ");
// les terrains de chaque couleur ; en rouge, loin de l'objectif (« insuffisant » dans les Statistiques)
const sousCible = (d, c, n) => d.pire[c] && niveauMana(d.cible[c] - n)[1] === "insuffisant";
const sourcesEnClair = (d, s) => Object.entries(s).map(([c, n]) =>
  `<span class="ter-src-c">${symbole(c)} ${sousCible(d, c, n) ? `<span class="alerte-texte">${fracSources(n)}</span>` : fracSources(n)}</span>`).join(" ");
const ligneTerrain = (y) => `<li>${miniTerrain(y.t)}<span class="ter-nom">${nomCarteTerrain(y.t)}${y.t.types
  ? `<small>${[..."WUBRG"].filter((c, i) => y.t.types >> i & 1).map((c) => `<span class="ter-type">${TYPES_TERRAIN[c][1]}</span>`).join("")}</small>` : ""}${y.raisons.length
  ? `<span class="ter-pq">${esc(y.raisons.join(" · "))}</span>` : ""}</span><span class="ter-prix">${y.a ? "J'en ai" : euros(y.prix)}</span></li>`;
// sans ses terrains : la liste à mettre, par famille
function listeTerrains(d, r) {
  const parFam = new Map();
  for (const y of r.lignes.sort((a, b) => b.v - a.v)) (parFam.get(y.t.fam) || parFam.set(y.t.fam, []).get(y.t.fam)).push(y);
  const fams = [...parFam.entries()].sort((a, b) => b[1][0].v - a[1][0].v);
  const total = r.lignes.reduce((s, y) => s + (y.prix || 0), 0), aAcheter = r.lignes.filter((y) => y.prix).length;
  const nbBases = Object.values(r.bases).reduce((s, k) => s + k, 0);
  const texte = [...r.lignes.map((y) => `1 ${y.t.nom}`), ...Object.entries(r.bases).filter(([, n]) => n).map(([c, n]) => `${n} ${TYPES_TERRAIN[c][0]}`)].join("\n") + "\n";
  return `<div class="ter-chiffres"><div><b>${euros(total)}</b><span>${aAcheter} terrain${aAcheter > 1 ? "s" : ""} à acheter</span></div>
    <div><b>${nbBases}</b><span>de base : ${basesEnClair(r.bases)}</span></div>
    <div class="ter-src"><b>${sourcesEnClair(d, r.sources)}</b><span>terrains par couleur</span></div></div>
    ${fams.map(([k, l]) => { const [nom, comment] = FAMILLES_TERRAINS[k] || FAMILLES_TERRAINS.autre;
      return `<div class="ter-groupe"><p class="ter-groupe-t"><b>${esc(nom)}</b><span>${esc(comment)}</span></p><ul class="ter-liste">${l.map(ligneTerrain).join("")}</ul></div>`; }).join("")}
    <div class="ter-actions"><button type="button" class="btn btn-accent ter-copier" data-texte="${esc(texte)}">Copier la liste</button></div>`;
}
// avec ses terrains : les échanges, du plus utile au moins utile ; gardees : les lignes des cartes inconnues de la base,
// remises telles quelles dans la nouvelle liste
function echangesTerrains(d, r, gardees = []) {
  const avant = d.terrains, apres = r.lignes.map((y) => y.t);
  const restent = new Map();
  for (const t of apres) restent.set(t.nom, (restent.get(t.nom) || 0) + 1);
  const sortent = [];
  for (const t of avant) { if (restent.get(t.nom)) restent.set(t.nom, restent.get(t.nom) - 1); else sortent.push({ t, ...valeurTerrain(t, r.x) }); }
  const noms = new Set(avant.map((t) => t.nom)), entrent = r.lignes.filter((y) => !noms.has(y.t.nom)).sort((a, b) => b.v - a.v);
  for (const c of d.ident) for (let k = (d.bases[c] || 0) - (r.bases[c] || 0); k > 0; k--) {
    sortent.push({ t: { nom: TYPES_TERRAIN[c][0], fr: TYPES_TERRAIN[c][1], cols: c, types: 1 << "WUBRG".indexOf(c), fam: "base", img: "" }, v: 50 + 50 * d.part[c], base: c });
  }
  const basesAjoutees = [...d.ident].flatMap((c) => Array(Math.max(0, (r.bases[c] || 0) - (d.bases[c] || 0))).fill(c)), ajout = basesAjoutees.slice();
  sortent.sort((a, b) => a.v - b.v);
  // un échange par terrain qui sort (un terrain de base s'il n'y a plus de terrain à faire entrer) ; les autres terrains
  // qui entrent sont ajoutés : un deck qui n'a pas encore tous ses terrains (terrainsAViser)
  const paires = sortent.map((s, i) => [s, entrent[i] || null]);
  const ajoutes = entrent.slice(sortent.length), basesEch = ajout.splice(0, Math.max(0, sortent.length - entrent.length));
  const nbAjout = ajoutes.length + ajout.length;
  if (!paires.length && !nbAjout) return `<p class="ter-rien">Vos terrains sont déjà les meilleurs pour ce budget.</p>`;
  const basesAjout = Object.entries(ajout.reduce((o, c) => ({ ...o, [c]: (o[c] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const blocAjout = !nbAjout ? "" : `<div class="ter-groupe"><p class="ter-groupe-t"><b>${nbAjout} terrain${nbAjout > 1 ? "s" : ""} à ajouter</b><span>pour arriver à ${d.places}</span></p>
    <ul class="ter-liste">${ajoutes.map((y) => ligneTerrain({ ...y, raisons: [familleTerrain(y.t)[1], ...y.raisons].filter(Boolean) })).join("")}${basesAjout.map(([c, n]) =>
      `<li><span class="ter-mini ter-base">${symbole(c)}</span><span class="ter-nom">${n} ${n > 1 ? TYPES_TERRAIN[c][3] : TYPES_TERRAIN[c][1]}</span><span class="ter-prix"></span></li>`).join("")}</ul></div>`;
  const engages = (l) => l.filter(engageTerrain).length;
  const srcAvant = sourcesTerrains(avant, d.bases, d.ident, d.fixes), srcApres = r.sources;
  const total = entrent.reduce((s, y) => s + (y.prix || 0), 0), aAcheter = entrent.filter((y) => y.prix).length;
  // la couleur la plus loin de son objectif (sinon la plus jouée)
  const manque = (c) => (d.pire[c] ? d.cible[c] - srcAvant[c] : -Infinity);
  const principal = [...d.ident].sort((a, b) => manque(b) - manque(a) || d.poids[b] - d.poids[a])[0];
  const enClair = (c, n) => (sousCible(d, c, n) ? `<span class="alerte-texte">${fracSources(n)}</span>` : fracSources(n));
  const autres = [...d.ident].filter((c) => c !== principal).map((c) => `${symbole(c)} ${fracSources(srcAvant[c])} → ${enClair(c, srcApres[c])}`);
  const autresSrc = autres.map((x, i) => `<span class="ter-src-c">${i ? "" : "("}${x}${i === autres.length - 1 ? ")" : ","}</span>`).join(" ");
  // la nouvelle liste : la collée, sans les terrains qui sortent, avec ceux qui entrent
  const moins = new Map();
  for (const s of sortent) moins.set(s.t.nom, (moins.get(s.t.nom) || 0) + 1);
  const lignes = [];
  for (const e of d.cartes) {
    const k = Math.min(e.n, moins.get(e.x.nom) || 0);
    if (k) moins.set(e.x.nom, moins.get(e.x.nom) - k);
    if (e.n - k > 0) lignes.push(`${e.n - k} ${e.x.nom}${e.cmd ? " *CMDR*" : ""}`);
  }
  lignes.push(...gardees);
  for (const y of entrent) lignes.push(`1 ${y.t.nom}`);
  for (const c of basesAjoutees) lignes.push(`1 ${TYPES_TERRAIN[c][0]}`);
  return `<div class="ter-avant"><div><b>${engages(avant)} → ${engages(apres)}</b><span>terrains qui arrivent engagés</span></div>
    <div><b>${symbole(principal)} ${fracSources(srcAvant[principal])} → ${enClair(principal, srcApres[principal])}</b><span>terrains qui donnent du ${NOMS_COULEURS[principal]}${d.pire[principal] ? `, ${cibleTerrains(d, principal)} à viser` : ""}${autresSrc ? ` ${autresSrc}` : ""}</span></div>
    <div><b>${euros(total)}</b><span>${aAcheter} terrain${aAcheter > 1 ? "s" : ""} à acheter</span></div></div>
    ${paires.length && nbAjout ? `<p class="ter-groupe-t"><b>Échanges</b></p>` : ""}
    ${paires.length ? `<ul class="ter-echanges">${paires.map(([s, e]) => `<li><span class="ter-de">${s ? `${s.base ? `<span class="ter-mini ter-base">${symbole(s.base)}</span>` : miniTerrain(s.t)}<span class="ter-nom ter-sort">${s.base ? esc(s.t.fr) : nomCarteTerrain(s.t)}</span>` : `<span class="ter-mini ter-base"></span><span class="ter-nom ter-sort muet">—</span>`}</span>
      <span class="ter-fl" aria-hidden="true">→</span>
      <span class="ter-vers">${e ? `${miniTerrain(e.t)}<span class="ter-nom">${nomCarteTerrain(e.t)}<span class="ter-pourquoi">${esc([familleTerrain(e.t)[1], ...e.raisons].filter(Boolean).join(". "))}</span></span><span class="ter-prix">${e.a ? "J'en ai" : euros(e.prix)}</span>`
        : basesEch.length ? `<span class="ter-mini ter-base">${symbole(basesEch[0])}</span><span class="ter-nom">${esc(TYPES_TERRAIN[basesEch.shift()][1])}</span><span class="ter-prix"></span>`
        : `<span class="ter-mini ter-base"></span><span class="ter-nom muet">—</span>`}</span></li>`).join("")}</ul>` : ""}
    ${blocAjout}
    <div class="ter-actions"><button type="button" class="btn btn-accent ter-copier" data-texte="${esc(lignes.join("\n") + "\n")}">Copier la nouvelle liste</button></div>`;
}

// ---- « commandants » : trouver son commandant (commandants.py). Les couleurs choisies sont son identité exacte ; un
// style de jeu, le reste replié ; une galerie de cartes (2 colonnes au téléphone, 3 à partir de 760 px). Une paire de
// commandants (partenaires, Background…) est un choix à part, avec sa propre popularité, ses deux cartes en éventail.
let donneesCommandants = null;
const chargerCommandants = () => donneesCommandants || (donneesCommandants = (async () => {
  const idx = await indexBase();
  if (!idx.commandants) throw new Error("L'outil n'est pas encore disponible : réessayez dans quelques heures.");
  const d = await fichierBase(idx.commandants);
  const carte = ([nom, fr, img, cout, ci, prix, drap, pop, styles, tribu, tribuFr, duo, avec, mv, src], i) => {
    const ks = d.st.filter((_, j) => styles >> j & 1);
    const sources = [...String(src).matchAll(/([WUBRG])(\d+)/g)].map((m) => [m[1], +m[2]]);
    return { i, nom, fr: fr || nom, img, cout, ci, prix: prix < 0 ? null : prix / 100, ub: !!(drap & 1), gc: !!(drap & 2),
      type: drap & 16 ? "Créature" : drap & 4 ? "Planeswalker" : drap & 8 ? "Véhicule" : "Autre", pop, styles: ks,
      tribu, tribuFr, duo, avec, mv, sources, sortie: (d.so && d.so[i]) || null };
  };
  const seuls = d.c.map(carte), toutes = [...seuls, ...(d.b || []).map((r, k) => carte(r, d.c.length + k))];
  // une paire se range juste après le commandant seul classé avant elle (i fractionnaire : les tris gardent son rang)
  const paires = (d.pa || []).map(([a, b, pop, apres], k) => paireCmd(toutes[a], toutes[b], pop, apres + 0.5 + k / 1e5, d.st));
  return { liste: [...seuls, ...paires], parNom: new Map(toutes.map((x) => [x.nom, x])), date: d.date, ex: d.ex || {} };
})().catch((e) => { donneesCommandants = null; throw e; }));
// une paire : ses deux cartes réunies (identité, prix, styles, sources : le plus exigeant des deux, coût : le plus cher)
function paireCmd(x, y, pop, i, st) {
  const src = {};
  for (const [c, n] of [...x.sources, ...y.sources]) src[c] = Math.max(src[c] || 0, n);
  const sources = Object.entries(src);
  return { i, paire: [x, y], nom: `${x.nom} + ${y.nom}`, fr: `${x.fr} + ${y.fr}`, img: x.img, cout: x.cout,
    ci: [..."WUBRG"].filter((c) => x.ci.includes(c) || y.ci.includes(c)).join(""),
    prix: x.prix == null || y.prix == null ? null : Math.round((x.prix + y.prix) * 100) / 100, ub: x.ub || y.ub, gc: x.gc || y.gc,
    type: x.type, pop, styles: st.filter((k) => x.styles.includes(k) || y.styles.includes(k)), tribu: x.tribu || y.tribu,
    tribuFr: x.tribu ? x.tribuFr : y.tribuFr, duo: "", avec: "", mv: Math.max(x.mv, y.mv), sources,
    sortie: x.sortie && y.sortie ? Math.max(x.sortie, y.sortie) : null };
}
// [libellé du bouton, critère de la recherche « Voir ses cartes »]
const STYLES_CMD = {
  jetons: ["Jetons", "fn=repeatable-creature-tokens"], tribu: ["Tribu", ""], cimetiere: ["Cimetière", "fn=reanimate"],
  sacrifice: ["Sacrifice", "fn=sacrifice-outlet"], artefacts: ["Artefacts", "fn=synergy-artifact"],
  enchantements: ["Enchantements", "fn=synergy-enchantment"], compteurs: ["Marqueurs +1/+1", "fn=p1-p1-counters-matter"],
  sorts: ["Sorts", "fn=synergy-instant"], terrains: ["Terrains", "fn=lands-matter"], equipements: ["Équipements et auras", "fn=synergy-equipment"],
  vie: ["Gain de vie", "fn=lifegain-matters"], attaque: ["Attaque", "fn=attacking-matters"], degats: ["Dégâts directs", "fn=group-slug"],
  pioche: ["Pioche", "fn=force-draw"], defausse: ["Défausse", "fn=discard-outlet"], blink: ["Blink", "fn=flicker"], vol: ["Vol", "fn=theft"],
  legendaires: ["Légendaires", "type=legendary"], politique: ["Politique", "fn=group-hug"],
};
const POPS_CMD = [1, 2, 3, 4, 5];               // les niveaux à cocher, en barres sur cinq (aucun coché : tous)
const COUTS_CMD = [["", "Tous"], ["1-2", "1-2"], ["3-4", "3-4"], ["5-6", "5-6"], ["7-99", "7+"]];
const PRIX_CMD = [[1, "1 €"], [5, "5 €"], [20, "20 €"], [0, "Tout"]];
const TRIS_CMD = [["pop", "Les plus joués"], ["prix", "Les moins chers"], ["hasard", "Au hasard"]];
const PAGE_CMD = () => (matchMedia("(min-width: 760px)").matches ? 12 : 6);   // deux colonnes à partir de 760 px
const prefCmd = () => {
  const p = { style: "", cout: "", prix: 0, niveaux: [], duo: false, ub: false, recents: false, tri: "pop", incolore: false, ...(prefArticle().commandants || {}) };
  if (!TRIS_CMD.some(([k]) => k === p.tri)) p.tri = "pop";      // un tri retiré depuis (« Les plus simples »)
  return p;
};
const majPrefCmd = (m) => majPrefArticle({ commandants: { ...prefCmd(), ...m } });
// « Sortis depuis un an » : la date de la première impression (AAAAMMJJ), il y a un an jour pour jour
const seuilRecentsCmd = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
// « elfe » → « elfes », « élémental » → « élémentaux »
const plurielMot = (s) => (/[sxz]$/.test(s) ? s : /al$/.test(s) ? s.slice(0, -2) + "aux" : /eau$/.test(s) ? s + "x" : s + "s");
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nomStyle = (x, k) => (k === "tribu" ? majuscule(plurielMot(x.tribuFr || x.tribu)) : STYLES_CMD[k][0]);
const DUO_CMD = { p: "Avec un autre partenaire", af: "Avec un autre ami pour toujours", bg: "Avec un Passé (Background)",
  dr: "Avec un compagnon du Docteur", dc: "Avec un Docteur" };
function duoCmd(x, D) {
  if (x.duo === "pa") { const y = D.parNom.get(x.avec); return `Avec ${esc(y ? y.fr : x.avec)}`; }
  if (x.duo === "pv") return `Avec un autre partenaire « ${esc(x.avec)} »`;
  return DUO_CMD[x.duo] || "";
}
// le style montré en premier : celui qu'on a choisi, sinon le premier du commandant
const styleCmd = (x, st) => (st && x.styles.includes(st) ? st : x.styles[0] || "");
// la popularité en barres, comme l'intérêt des suggestions : une barre par cinquième des commandants (5 : les 20% les plus joués)
const barresCmd = (x) => Math.max(1, Math.ceil(x.pop / 20));
const jaugeCmd = (n) => `<span class="sg-jauge" aria-hidden="true">${[1, 2, 3, 4, 5].map((k) => `<i class="${k <= n ? "plein" : ""}"></i>`).join("")}</span>`;
const popCmd = (x) => `<span class="cmd-pop" role="img" aria-label="Popularité : ${barresCmd(x)} sur 5">Popularité ${jaugeCmd(barresCmd(x))}</span>`;
// la recherche cherche des bouts de mots : « Rat » trouverait les Pirates ; on exclut ces mots-là (D.ex), en anglais seulement
function lienCartesCmd(x, st, D) {
  const k = styleCmd(x, st), p = new URLSearchParams(k && k !== "tribu" ? STYLES_CMD[k][1] : "");
  if (k === "tribu") { p.set("type", [x.tribu, ...(D.ex[x.tribu] || []).map((w) => "!" + w)].join(" ")); p.set("en", "1"); }
  p.set("coul", x.ci || "C"); p.set("id", "1"); p.set("prixmax", "2"); p.set("ordre", "pop"); p.set("r", "1");
  return (PARTAGE.recherche || "/fr/recherche/") + "#/recherche?" + p.toString();
}
function blocCommandants(el) {
  let D = null, montres = PAGE_CMD(), graine = 1, plus = false;
  const voir = !el.closest(".outil-page");     // « Voir ses cartes » : dans les articles, pas sur la page de l'outil
  el.innerHTML = `<div class="cmd-filtres">
      <div class="gab-couleurs cmd-couleurs">${choixCouleurs()}</div>
      <div class="cmd-styles-l"><span class="bloc-titre">Style de jeu</span><div class="cmd-puces" role="group" aria-label="Style de jeu"></div></div>
      <div class="cmd-raccourcis"></div>
      <div class="cmd-plus" hidden></div>
    </div>
    <div class="cmd-res" aria-live="polite"><p class="muet">Chargement…</p></div>`;
  const filtres = $(".cmd-filtres", el), zone = $(".cmd-res", el);
  // la pastille « incolore », après les cinq couleurs
  $(".couleurs-choix", filtres).insertAdjacentHTML("beforeend", `<button type="button" data-incolore title="incolore">${symbole("C")}</button>`);
  brancherCouleurs(filtres);
  $("[data-incolore]", filtres).onclick = () => {
    const on = !prefCmd().incolore;
    if (on) majPrefArticle({ couleurs: "", commandants: { ...prefCmd(), incolore: true } }); else majPrefCmd({ incolore: false });
  };
  const choisis = () => {
    const p = prefCmd(), c = couleursArticle(), st = p.style;
    const [mn, mx] = p.cout ? p.cout.split("-").map(Number) : [0, 99], seuil = seuilRecentsCmd();
    return D.liste.filter((x) => {
      if (x.ub && !p.ub) return false;
      if (p.duo && !x.paire) return false;
      if (p.recents && x.sortie && x.sortie < seuil) return false;
      if (c && x.ci !== c) return false;
      else if (p.incolore && x.ci) return false;
      if (st && !x.styles.includes(st)) return false;
      if (x.mv < mn || x.mv > mx) return false;
      if (p.prix && (x.prix == null || x.prix > p.prix)) return false;
      if (p.niveaux.length && !p.niveaux.includes(barresCmd(x))) return false;
      return true;
    });
  };
  const trier = (l) => {
    const p = prefCmd(), t = p.tri;
    if (t === "prix") return l.sort((a, b) => (a.prix == null) - (b.prix == null) || (a.prix || 0) - (b.prix || 0) || a.i - b.i);
    if (t === "hasard") {                       // le même tirage tant qu'on ne relance pas « Au hasard »
      const h = (x) => { let v = (x.i + 1) * 2654435761 ^ graine; v = Math.imul(v ^ v >>> 16, 2246822507); return (v ^ v >>> 13) >>> 0; };
      return l.sort((a, b) => h(a) - h(b));
    }
    return l.sort((a, b) => a.i - b.i);
  };
  const carte = (x, st) => {
    const reste = st ? x.styles.filter((k) => k !== st) : x.styles;
    const styles = [...(st && x.styles.includes(st) ? [st] : []), ...reste].slice(0, 3).map((k) => esc(nomStyle(x, k)));
    const raisons = [x.duo ? duoCmd(x, D) : "", x.gc ? `<span class="cmd-gc">Game Changer : bracket 3 minimum</span>` : ""].filter(Boolean);
    const image = (y) => `<span class="gab-carte cmd-img" data-image="${esc(imageScryfall(y.img))}"><img src="${esc(imageScryfall(y.img))}" alt="${esc(y.fr)}" width="488" height="680" loading="lazy"></span>`;
    return `<li class="cmd-carte">
      ${x.paire ? `<span class="cmd-duo">${x.paire.map(image).join("")}</span>` : image(x)}
      <div class="cmd-infos">
        ${x.paire ? x.paire.map((y, k) => `<p class="cmd-t"><b>${k ? `<span class="cmd-et">+</span> ` : ""}${esc(y.fr)}</b>${mana(y.cout)}</p>`).join("")
          : `<p class="cmd-t"><b>${esc(x.fr)}</b>${mana(x.cout)}</p>`}
        <p class="cmd-meta">${popCmd(x)}<span class="cmd-prix">${euros(x.prix)}</span></p>
        ${styles.length ? `<p class="cmd-st">${styles.join(" · ")}</p>` : ""}
        ${raisons.map((r) => `<p class="cmd-raison">${r}</p>`).join("")}
      </div>
      ${voir ? `<a class="cmd-voir" href="${esc(lienCartesCmd(x, st, D))}">Voir ses cartes →</a>` : ""}</li>`;
  };
  const dessinerFiltres = () => {
    const p = prefCmd(), c = couleursArticle();
    for (const b of $$(".couleurs-choix [data-k]", filtres)) { b.classList.toggle("actif", c.includes(b.dataset.k)); b.setAttribute("aria-pressed", c.includes(b.dataset.k)); }
    const inc = $("[data-incolore]", filtres);
    inc.classList.toggle("actif", !c && p.incolore);
    inc.setAttribute("aria-pressed", !c && p.incolore);
    $(".cmd-puces", filtres).innerHTML = Object.entries(STYLES_CMD).map(([k, [lib]]) =>
      `<button type="button" class="cmd-puce${p.style === k ? " actif" : ""}" data-style-cmd="${k}" aria-pressed="${p.style === k}">${esc(lib)}</button>`).join("");
    const caches = [p.niveaux.length, p.cout, p.prix, p.recents, p.duo, p.ub].filter(Boolean).length;
    $(".cmd-raccourcis", filtres).innerHTML = `<button type="button" class="btn cmd-plus-b" aria-expanded="${plus}">Filtres${caches ? ` (${caches})` : ""}</button>`;
    const zp = $(".cmd-plus", filtres);
    zp.hidden = !plus;
    zp.innerHTML = `<div class="ter-max"><span class="bloc-titre">Popularité</span><div class="segments" role="group" aria-label="Popularité">${POPS_CMD.map((v) =>
      `<button type="button" data-barres="${v}" class="${p.niveaux.includes(v) ? "actif" : ""}" aria-pressed="${p.niveaux.includes(v)}" aria-label="${v} sur 5">${jaugeCmd(v)}</button>`).join("")}</div></div>
      <div class="ter-max"><span class="bloc-titre">Coût</span><div class="segments" role="group" aria-label="Coût">${COUTS_CMD.map(([v, lib]) =>
      `<button type="button" data-cout="${v}" class="${p.cout === v ? "actif" : ""}" aria-pressed="${p.cout === v}">${lib}</button>`).join("")}</div></div>
      <div class="ter-max"><span class="bloc-titre">Prix de la carte</span><div class="segments" role="group" aria-label="Prix de la carte">${PRIX_CMD.map(([v, lib]) =>
      `<button type="button" data-prix="${v}" class="${p.prix === v ? "actif" : ""}" aria-pressed="${p.prix === v}">${lib}</button>`).join("")}</div></div>
      <label class="ter-coche"><input type="checkbox" data-recents${p.recents ? " checked" : ""}> Sortis depuis un an</label>
      <label class="ter-coche"><input type="checkbox" data-duo${p.duo ? " checked" : ""}> Deux commandants</label>
      <label class="ter-coche"><input type="checkbox" data-ub${p.ub ? " checked" : ""}> Universes Beyond</label>`;
  };
  filtres.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.styleCmd) { majPrefCmd({ style: prefCmd().style === b.dataset.styleCmd ? "" : b.dataset.styleCmd }); }
    else if (b.classList.contains("cmd-plus-b")) { plus = !plus; dessinerFiltres(); }
    else if (b.dataset.cout != null) majPrefCmd({ cout: b.dataset.cout });
    else if (b.dataset.prix != null) majPrefCmd({ prix: +b.dataset.prix });
    else if (b.dataset.barres != null) {
      const v = +b.dataset.barres, n = prefCmd().niveaux;
      majPrefCmd({ niveaux: n.includes(v) ? n.filter((k) => k !== v) : [...n, v].sort() });
    }
  });
  filtres.addEventListener("change", (ev) => {
    if (ev.target.matches("[data-recents]")) majPrefCmd({ recents: ev.target.checked });
    if (ev.target.matches("[data-duo]")) majPrefCmd({ duo: ev.target.checked });
    if (ev.target.matches("[data-ub]")) majPrefCmd({ ub: ev.target.checked });
  });
  const dessiner = () => {
    dessinerFiltres();
    if (!D) return;
    const p = prefCmd(), l = trier(choisis()), st = p.style;
    zone.innerHTML = `<div class="cmd-res-t"><span class="cmd-nb">${l.length.toLocaleString("fr-FR")} commandant${l.length > 1 ? "s" : ""}</span>
      <select class="champ cmd-tri" aria-label="Trier">${TRIS_CMD.map(([k, lib]) => `<option value="${k}"${p.tri === k ? " selected" : ""}>${lib}</option>`).join("")}</select></div>
      ${l.length ? `<ul class="cmd-liste">${l.slice(0, montres).map((x) => carte(x, st)).join("")}</ul>` : `<p class="muet cmd-vide">Aucun commandant avec ces réglages.</p>`}
      ${l.length > montres ? `<div class="ter-actions"><button type="button" class="btn cmd-encore">Voir ${Math.min(PAGE_CMD(), l.length - montres)} de plus</button></div>` : ""}`;
    $(".cmd-tri", zone).onchange = (ev) => { if (ev.target.value === "hasard") graine = (Math.random() * 2 ** 31) | 0; majPrefCmd({ tri: ev.target.value }); };
    const enc = $(".cmd-encore", zone);
    if (enc) enc.onclick = () => { montres += PAGE_CMD(); dessiner(); };
  };
  // un réglage change : on repart des premiers résultats
  document.addEventListener("pref-article", () => {
    if (couleursArticle() && prefCmd().incolore) { majPrefCmd({ incolore: false }); return; }
    montres = PAGE_CMD();
    dessiner();
  });
  dessiner();
  chargerCommandants().then((d) => { D = d; dessiner(); }).catch((e) => { zone.innerHTML = `<p class="erreur">${esc(e.message || e)}</p>`; });
}

// ---- « Originalité d'un deck » (article « Créer un deck Commander original ») : la liste comparée aux decks publics du
// même commandant sur Archidekt, terrains et cailloux de mana mis de côté (le calcul : serveur/originalite.py, sur le
// serveur des comptes, ouvert à tous). Un commandant jamais lu se lit d'abord sur Archidekt, en fond : on redemande toutes
// les quelques secondes en montrant l'avancement. Le cercle va du rouge (comme les autres decks) au vert (très original).
// La phrase et la couleur suivent la place du deck parmi ceux de son commandant (rang : la part des decks lus moins
// originaux) : ses decks peuvent tous reprendre le même préconstruit, ou être tous différents. Avec trop peu de decks
// pour un rang, son pourcentage (repères tirés de 288 decks publiés de 9 commandants).
const API_ORIGINALITE = (() => { try { return localStorage.getItem("atelier-api"); } catch (_) { return null; } })() || "https://api.atelier-mtg.com";
const PHRASES_ORIGINALITE = ["Votre deck est très original.", "Votre deck est original.", "Votre deck est assez classique.",
  "Votre deck ressemble beaucoup aux autres."];
const SEUILS_RANG = [85, 50, 20, 0], SEUILS_POURCENT = [90, 80, 65, 0];
const verdictOriginalite = (j) => PHRASES_ORIGINALITE[j.rang != null ? SEUILS_RANG.findIndex((m) => j.rang >= m)
  : SEUILS_POURCENT.findIndex((m) => j.originalite >= m)];
// part : de 0 (rouge) à 1 (vert)
function cercleOriginalite(o, part) {
  const r = 52, tour = 2 * Math.PI * r;
  return `<div class="orig-cercle" style="--h:${Math.round(27 + 118 * part)};--hh:${Math.round(125 * part)}">
    <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="orig-fond" cx="60" cy="60" r="${r}"/>
      <circle class="orig-arc" cx="60" cy="60" r="${r}" stroke-dasharray="${(tour * o / 100).toFixed(1)} ${tour.toFixed(1)}" transform="rotate(-90 60 60)"/></svg>
    <span class="orig-pct">${o}%</span><span class="orig-lib">d'originalité</span></div>`;
}
// la place du deck parmi ceux de son commandant : un point par deck lu, empilés par tranche d'originalité (un empilement de
// points de Wilkinson), le vôtre de la couleur du cercle ; au survol, le nom du deck
function placeOriginalite(j, nomCmd, part) {
  const r = j.repartition || [];
  if (r.length < 2) return "";
  const bas = Math.max(0, Math.min(90, Math.floor((Math.min(j.originalite, ...r.map((x) => x[0])) - 1) / 10) * 10));
  const n = innerWidth < 640 ? 20 : 36, col = (o) => Math.max(0, Math.min(n - 1, Math.floor(((o - bas) / (100 - bas)) * n)));
  const piles = Array.from({ length: n }, () => []);
  for (const [o, nom] of r) piles[col(o)].push(`<i data-bulle="${esc(`${nom || "Sans titre"} : ${o}%`)}"></i>`);
  piles[col(j.originalite)].push(`<i class="vous" data-bulle="Votre deck : ${j.originalite}%"></i>`);
  const haut = Math.max(...piles.map((p) => p.length)), reperes = [];
  for (let t = bas; t <= 100; t += 10) reperes.push(`<span style="left:${((t - bas) / (100 - bas)) * 100}%">${t}%</span>`);
  return `<figure class="orig-place" style="--h:${Math.round(27 + 118 * part)};--hh:${Math.round(125 * part)};--n:${n};--haut:${haut}">
    <figcaption class="orig-sous">Les ${r.length} decks de ${esc(nomCmd)}, du moins au plus original</figcaption>
    <div class="orig-points" role="img" aria-label="${esc(`Votre deck : ${j.originalite}% ; les ${r.length} autres : de ${r[0][0]}% à ${r[r.length - 1][0]}%`)}">${piles
      .map((p) => `<span>${p.join("")}</span>`).join("")}</div>
    <div class="orig-axe" aria-hidden="true">${reperes.join("")}</div></figure>`;
}
function blocOriginalite(el) {
  let tour = 0;                                      // la dernière demande : une plus ancienne qui revient est ignorée
  el.innerHTML = `<div class="bloc-titre"><label for="orig-liste">Votre liste</label>${AIDE_LISTE}</div>
    <textarea id="orig-liste" class="champ" rows="6" spellcheck="false" placeholder="1 Edgar Markov [Commander]&#10;1 Sol Ring&#10;1 Command Tower&#10;…"></textarea>
    <div class="analyse-actions"><button type="button" class="btn btn-accent">Comparer</button></div>
    <div class="analyse-res" aria-live="polite"></div>`;
  const zone = $(".analyse-res", el), bouton = $(".analyse-actions button", el), champ = $("textarea", el), titre = $(".bloc-titre", el);
  brancherAideListe(el);
  sourceDeck(el, { titre, champ, caches: [$(".analyse-actions", el)], decks: mesDecksAppli(), choisi: () => bouton.onclick() });
  const demander = async (corps) => {
    let r;
    try {
      r = await fetch(API_ORIGINALITE + "/originalite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
    } catch (_) { throw new Error("Le serveur ne répond pas : réessayez dans un moment."); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erreur || "Le serveur ne répond pas : réessayez dans un moment.");
    return j;
  };
  const dessiner = (j, idx, nomCmd) => {
    const pl = (n, mot) => `${n} ${mot}${n > 1 ? (mot === "caillou" ? "x" : "s") : ""}`;
    if (j.erreur) { zone.innerHTML = `<p class="erreur">${esc(j.erreur)}</p>`; return; }
    if (!j.decks) {
      zone.innerHTML = `<div class="orig-tete">${cercleOriginalite(100, 1)}<div class="orig-verdict"><p class="orig-phrase">Votre deck est très original.</p>
        <p>Aucun autre deck de ${esc(nomCmd)} n'est publié sur Archidekt${j.identiques ? ", à part le vôtre" : ""}.</p></div></div>`;
      return;
    }
    const verdict = verdictOriginalite(j);
    const part = j.rang != null ? j.rang / 100 : Math.max(0, Math.min(1, (j.originalite - 55) / 37));
    const lus = `${j.decks} decks de ${esc(nomCmd)} lus sur Archidekt`;
    const rang = j.rang == null ? "" : (j.rang === 100 ? `Aucun des ${lus} n'est aussi original.`
      : j.rang === 0 ? `Les ${lus} sont tous plus originaux.`
      : j.rang >= 50 ? `Plus original que ${j.rang}% des ${lus}.` : `Moins original que ${100 - j.rang}% des ${lus}.`)
      + (j.autres != null ? ` Ces decks sont originaux à ${j.autres}% en moyenne.` : "");
    const proche = j.proches[0];
    const date = j.date ? new Date(j.date + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";
    // une carte en image, envoyée par le serveur (l'article ne la cite pas, la page ne la connaît pas) ; petite : la
    // vignette de Scryfall ; la grande au survol ou au toucher
    const carte = (n, petite) => {
      const x = idx.trouver(n), a = (j.apercus || {})[n] || {}, fr = a.fr || (x && x.fr) || n, img = a.image || "";
      return `<span class="gab-carte" data-image="${esc(img)}" data-legende="${esc(`${fr} — ${prixRch(a)}`)}"${(a.prix || 0) > BUDGET ? ' data-cher="1"' : ""}>${img
        ? `<img src="${esc(petite ? img.replace("/normal/", "/small/") : img)}" alt="${esc(fr)}" width="488" height="680" loading="lazy">`
        : `<span class="orig-sans-image">${esc(fr)}</span>`}</span>`;
    };
    const chiffre = (val, lib) => `<div class="tuile"><div class="val">${val}</div><div class="lib">${lib}</div></div>`;
    // terrains et cailloux mis de côté : « Votre caillou de mana ne compte pas », « Vos 36 terrains et 2 cailloux… »
    const ecartes = (j.terrains || 0) + (j.cailloux || 0), un = (n, mot) => (ecartes === 1 ? mot : pl(n, mot));
    zone.innerHTML = `<div class="orig-tete">${cercleOriginalite(j.originalite, part)}
        <div class="orig-verdict"><p class="orig-phrase">${verdict}</p>${rang ? `<p>${rang}</p>` : ""}</div></div>
      ${placeOriginalite(j, nomCmd, part)}
      <div class="tuiles orig-tuiles">${chiffre(`${j.moyenne}%`, "de vos cartes en commun, en moyenne")}
        ${proche ? chiffre(`${proche.ressemblance}%`, "en commun avec le plus proche") : ""}
        ${chiffre(j.nb_uniques, j.nb_uniques > 1 ? "cartes que personne d'autre ne joue" : "carte que personne d'autre ne joue")}</div>
      ${j.courantes.length ? `<p class="orig-sous">Vos cartes les plus jouées par les autres</p>
      <ul class="orig-cartes">${j.courantes.map(([n, p]) => `<li>${carte(n)}<span><b>${p}%</b> des decks</span></li>`).join("")}</ul>` : ""}
      ${j.nb_uniques ? `<p class="orig-sous">${j.nb_uniques > 1 ? `Les ${j.nb_uniques} cartes que personne d'autre ne joue` : "La carte que personne d'autre ne joue"}</p>
      <ul class="orig-uniques">${j.uniques.map((n) => `<li>${carte(n, true)}</li>`).join("")}</ul>`
        : `<p>Chacune de vos cartes est jouée dans au moins un autre deck.</p>`}
      ${j.identiques ? `<p>${j.identiques > 1 ? `${j.identiques} decks presque identiques au vôtre ne sont pas comptés` : "Un deck presque identique au vôtre n'est pas compté"} : sans doute le vôtre, publié sur Archidekt.</p>` : ""}
      ${j.proches.length ? `<p class="orig-sous">Les decks les plus proches</p>
      <ol class="orig-proches">${j.proches.map((p) => `<li><span class="orig-nom"><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.nom || "Sans titre")}</a>${p.auteur ? ` <span class="muet">de ${esc(p.auteur)}</span>` : ""}</span>
        <span class="orig-jauge" style="--p:${p.ressemblance / 100}" data-bulle="${esc(`${pl(p.communes, "carte")} en commun`)}"><i></i><b>${p.ressemblance}%</b></span></li>`).join("")}</ol>` : ""}
      <p class="muet orig-note">Comparé ${j.decks > 1 ? `aux ${j.decks} decks complets` : "au seul deck complet"} de ${esc(nomCmd)} modifiés le plus récemment sur Archidekt${j.total > j.decks ? ` (${j.total >= 1000 ? "plus de 1\u00a0000" : sepMilliers(j.total)} publiés)` : ""}${date ? `, lus le ${date}` : ""}.
        ${ecartes ? `${ecartes > 1 ? "Vos" : "Votre"} ${[j.terrains ? un(j.terrains, "terrain") : "", j.cailloux ? un(j.cailloux, "caillou") + " de mana" : ""]
          .filter(Boolean).join(" et ")} ne ${ecartes > 1 ? "comptent" : "compte"} pas.` : ""}
        ${j.decks < 10 ? "Il y a peu de decks à comparer : le résultat est moins sûr." : ""}</p>`;
  };
  bouton.onclick = async () => {
    const lus = lireListeArticle(champ.value), ici = ++tour;
    if (!lus.length) { zone.innerHTML = `<p class="muet">Collez d'abord une liste, une carte par ligne.</p>`; return; }
    if (!lus.some((e) => e.cmd)) {
      zone.innerHTML = `<p class="erreur">Indiquez le commandant dans la liste, par exemple «\u00a01 Edgar Markov [Commander]\u00a0». Le «\u00a0?\u00a0» montre les autres façons.</p>`;
      return;
    }
    bouton.disabled = true;
    zone.innerHTML = `<p class="muet">Comparaison…</p>`;
    try {
      const idx = await chargerGabarit(), anglais = (e) => { const x = idx.trouver(e.nom); return x ? x.nom : e.nom; };
      const cmd = [...new Set(lus.filter((e) => e.cmd).map(anglais))].slice(0, 2);
      const corps = { cartes: lus.filter((e) => !e.cmd).flatMap((e) => Array(Math.min(e.n, 99)).fill(anglais(e))).slice(0, 250), commandants: cmd };
      const nomCmd = cmd.map((n) => { const x = idx.trouver(n); return (x && x.fr) || n; }).join(" + ");
      const debut = Date.now();
      for (;;) {
        const j = await demander(corps);
        if (ici !== tour) return;
        if (!j.attente) { dessiner(j, idx, nomCmd); break; }
        if (Date.now() - debut > 5 * 60000) throw new Error("La lecture des decks sur Archidekt prend trop de temps : réessayez dans quelques minutes.");
        zone.innerHTML = `<p class="muet orig-attente">${j.file ? "Un autre deck est en cours de comparaison : le vôtre suit…"
          : `Première comparaison pour ${esc(nomCmd)} : lecture des decks publiés sur Archidekt, ${j.lus} sur ${j.sur}…`}</p>
          <progress class="orig-barre" max="${j.sur || 30}" value="${j.file ? 0 : j.lus}"></progress>`;
        await new Promise((ok) => setTimeout(ok, 2500));
        if (ici !== tour) return;
      }
    } catch (e) {
      if (ici === tour) zone.innerHTML = `<p class="erreur">${esc(e.message || e)}</p>`;
    } finally { if (ici === tour) bouton.disabled = false; }
  };
}

// ---- « Ce que savent faire vos couleurs » (article « Les couleurs en Commander ») : dans les couleurs choisies, le nombre
// de cartes de chaque fonction parmi les plus jouées (couleurs.py), comparé aux autres combinaisons d'autant de couleurs ;
// sans couleur choisie, les cinq couleurs côte à côte. Toucher une fonction déplie 4 de ses cartes et le lien vers les autres.
const FC_FONCTIONS = { ramp: "Ramp", pioche: "Pioche", removal: "Removal ciblé", contresorts: "Contresorts", balayages: "Rase-board",
  tuteurs: "Tuteurs", recursion: "Récursion", protection: "Protection" };
const FC_TOUT = { ramp: "Toutes les cartes de ramp", pioche: "Toutes les cartes de pioche", removal: "Tout le removal ciblé",
  contresorts: "Tous les contresorts", balayages: "Tous les rase-board", tuteurs: "Tous les tuteurs", recursion: "Toute la récursion",
  protection: "Toute la protection" };
const NOMS_IDENTITES = { W: "Blanc", U: "Bleu", B: "Noir", R: "Rouge", G: "Vert", WU: "Azorius", UB: "Dimir", BR: "Rakdos",
  RG: "Gruul", WG: "Selesnya", WB: "Orzhov", UR: "Izzet", BG: "Golgari", WR: "Boros", UG: "Simic", WUB: "Esper", UBR: "Grixis",
  BRG: "Jund", WRG: "Naya", WUG: "Bant", WBG: "Abzan", WUR: "Jeskai", UBG: "Sultai", WBR: "Mardu", URG: "Temur",
  UBRG: "Quatre couleurs sans blanc", WBRG: "Quatre couleurs sans bleu", WURG: "Quatre couleurs sans noir",
  WUBG: "Quatre couleurs sans rouge", WUBR: "Quatre couleurs sans vert", WUBRG: "Cinq couleurs" };
const FC_PAIRS = { 1: "aux autres couleurs", 2: "aux autres paires de couleurs", 3: "aux autres combinaisons de trois couleurs",
  4: "aux autres combinaisons de quatre couleurs" };
// une fonction est un point fort à 1,3 fois la moyenne des combinaisons d'autant de couleurs, un point faible à 0,6 fois
const FC_FORT = 1.3, FC_FAIBLE = 0.6;
let donneesCouleurs = null;
const chargerCouleurs = () => donneesCouleurs || (donneesCouleurs = indexBase().then((idx) => {
  if (!idx.couleurs) throw new Error("L'outil n'est pas encore disponible : réessayez dans quelques heures.");
  return fichierBase(idx.couleurs);
}).catch((e) => { donneesCouleurs = null; throw e; }));
function blocForcesCouleurs(el) {
  let d = null, ouvert = "", montre = "";
  el.innerHTML = `<div class="coul-tete">${choixCouleurs()}</div><div class="coul-corps" aria-live="polite"><p class="muet">Chargement…</p></div>`;
  const tete = $(".coul-tete", el), corps = $(".coul-corps", el);
  brancherCouleurs(tete);
  // ce que vaut chaque fonction de ces couleurs face aux combinaisons d'autant de couleurs : [nombre, part de la moyenne, part du plus fourni]
  const mesures = (c) => d.f.map((_, j) => {
    const pairs = Object.keys(d.n).filter((s) => s.length === c.length).map((s) => d.n[s][j]);
    const moy = pairs.reduce((a, b) => a + b, 0) / pairs.length, n = d.n[c][j];
    return [n, moy ? n / moy : 1, Math.max(...pairs) ? n / Math.max(...pairs) : 0];
  });
  const niveau = (r) => (r >= FC_FORT ? 4 : r >= 1.1 ? 3 : r > 0.85 ? 2 : r > FC_FAIBLE ? 1 : 0);
  const carteEx = (i) => {
    const x = d.c[i], img = imageScryfall(x[2]);
    return `<span class="gab-carte" data-image="${esc(img)}"><img src="${esc(img)}" alt="${esc(x[1] || x[0])}" width="488" height="680" loading="lazy"></span>`;
  };
  const volet = (c, k) => {
    const ids = (d.e[c] || {})[k] || [];
    return `<li class="gab-volet coul-volet">${ids.length ? `<div class="gab-ex">${[0, 1, 2, 3].map((i) => (ids[i] != null ? carteEx(ids[i])
      : `<span class="gab-carte vide"></span>`)).join("")}</div>` : `<p class="muet petit">Aucune carte à moins de 2 € dans ces couleurs.</p>`}
      ${d.q && d.q[k] ? `<a class="gab-tout" href="${esc(lienRechercheArticle(d.q[k]))}">${FC_TOUT[k]}<span class="gab-pips">${[...c]
      .map(symbole).join("")}</span><span class="gab-fleche">→</span></a>` : ""}</li>`;
  };
  // sans couleur choisie : les cinq couleurs, une ligne par fonction ; toucher une couleur la choisit
  const matrice = () => {
    const m = [..."WUBRG"].map((k) => mesures(k));
    return `<table class="coul-matrice"><caption>Les cinq couleurs, fonction par fonction</caption><thead><tr><th></th>${[..."WUBRG"]
      .map((k) => `<th scope="col"><button type="button" data-k="${k}" title="${NOMS_IDENTITES[k]}">${symbole(k)}</button></th>`).join("")}</tr></thead>
      <tbody>${d.f.map((f, j) => `<tr><th scope="row">${f === "removal" ? "Removal" : FC_FONCTIONS[f]}</th>${m.map((x, i) => `<td class="coul-n${niveau(x[j][1])}"
      title="${esc(`${NOMS_IDENTITES["WUBRG"[i]]} : ${x[j][0]} cartes`)}">${x[j][0]}</td>`).join("")}</tr>`).join("")}</tbody></table>
      <p class="coul-note muet petit">Nombre de cartes parmi les ${d.top.toLocaleString("fr-FR")} les plus jouées en Commander (classement EDHREC).
      Plus la case est colorée, plus la couleur est fournie. Choisissez vos couleurs pour voir leurs cartes.</p>`;
  };
  const profil = (c) => {
    const m = mesures(c), cmd = d.m[c] || 0;
    const lignes = d.f.map((k, j) => {
      const [n, r, part] = m[j], tag = c.length < 5 && r >= FC_FORT ? "fort" : c.length < 5 && r <= FC_FAIBLE ? "faible" : "";
      return `<li data-f="${k}" tabindex="0" role="button" aria-expanded="${k === ouvert}" class="${k === ouvert ? "ouvert" : ""}">
        <span class="coul-lib">${FC_FONCTIONS[k]}</span><span class="coul-jauge"><i class="coul-n${c.length < 5 ? niveau(r) : 2}"
        style="width:${Math.max(2, Math.round(100 * part))}%"></i></span><b>${n}</b>
        <span class="coul-tag ${tag}">${tag === "fort" ? "Point fort" : tag === "faible" ? "Point faible" : ""}</span>${CHEVRON_ROLE}</li>
        ${k === ouvert ? volet(c, k) : ""}`;
    }).join("");
    return `<p class="coul-resume"><b>${NOMS_IDENTITES[c]}</b><span class="gab-pips">${[...c].map(symbole).join("")}</span>
      <span class="muet">· ${cmd} commandant${cmd > 1 ? "s" : ""}</span></p><ul class="coul-liste">${lignes}</ul>
      <p class="coul-note muet petit">Nombre de cartes de ces couleurs parmi les ${d.top.toLocaleString("fr-FR")} les plus jouées en Commander
      (classement EDHREC), sans les cartes incolores, que tous les decks peuvent jouer. ${c.length < 5
        ? `Les barres comparent ces couleurs ${FC_PAIRS[c.length]}.` : "Cinq couleurs : toutes les cartes sont à vous."}</p>`;
  };
  const dessiner = () => {
    const c = couleursArticle();
    for (const b of $$("[data-k]", tete)) { b.classList.toggle("actif", c.includes(b.dataset.k)); b.setAttribute("aria-pressed", c.includes(b.dataset.k)); }
    if (!d) return;
    if (montre === `${c}|${ouvert}`) return;
    montre = `${c}|${ouvert}`;
    corps.innerHTML = c ? profil(c) : matrice();
    for (const b of $$(".coul-matrice [data-k]", corps)) b.onclick = () => majPrefArticle({ couleurs: b.dataset.k });
    for (const li of $$("[data-f]", corps)) {
      const basculer = () => { ouvert = ouvert === li.dataset.f ? "" : li.dataset.f; dessiner(); };
      li.onclick = basculer;
      li.onkeydown = (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); basculer(); $(`[data-f="${li.dataset.f}"]`, corps)?.focus(); } };
    }
  };
  chargerCouleurs().then((x) => { d = x; dessiner(); })
    .catch((e) => { corps.innerHTML = `<p class="erreur">${esc(e.message || e)}</p>`; });
  document.addEventListener("pref-article", dessiner);
}

// ---- « Comparer les précons » (article « Débuter en Commander : quel deck préconstruit choisir ? ») : les decks
// préconstruits Commander depuis 2011 (precons.py : listes de MTGJSON, combos de Commander Spellbook, régularité simulée ;
// base_telephone.py : prix du jour, Game Changers, rôles), triés et filtrés par couleurs. Toucher un précon déplie ses
// chiffres et deux liens vers sa page dans l'Atelier (voir/) : le deck en détail, et ses suggestions dans un budget par carte.
let donneesPrecons = null;
const chargerPrecons = () => donneesPrecons || (donneesPrecons = (async () => {
  const idx = await indexBase();
  if (!idx.precons) throw new Error("L'outil n'est pas encore disponible : réessayez dans quelques heures.");
  const d = await fichierBase(idx.precons);
  const c = d.c.map(([nom, fr]) => ({ nom, fr: fr || nom }));
  const ordre = { regulier: 0, a_peaufiner: 1, irregulier: 2 };
  const liste = d.d.map((x, i) => ({ ...x, i, an: +x.date.slice(0, 4),
    cartes: x.l.map((e) => (Array.isArray(e) ? { c: c[e[0]], n: e[1] } : { c: c[e], n: 1 })),
    cmds: x.cmd.map(([k, img]) => ({ ...c[k], img })),
    reg: x.sim ? ordre[x.sim.verdict] * 100 + x.sim.i.reduce((s, [, n]) => s + (n || 0), 0) : 999 }));
  return { c, liste };
})().catch((e) => { donneesPrecons = null; throw e; }));
const TRIS_PRECONS = [["recents", "Les plus récents"], ["prix", "Les moins chers"], ["reguliers", "Les plus réguliers"]];
const BUDGETS_PRECONS = [[1, "1 €"], [2, "2 €"], [5, "5 €"], [10, "10 €"], [0, "Sans limite"]];
const DEBUTANTS_PRECONS = ["FDC", "SCD"];        // les gammes faites pour débuter (Foundations Commander, Starter Commander Decks)
const TITRES_SIM_PRECONS = { mana: "Mana", cartes: "Cartes jouées", board: "Board", commandant: "Commandant" };
const prefPrecons = () => {
  const p = { tri: "recents", budget: 5, ...(prefArticle().precons || {}) };
  if (!TRIS_PRECONS.some(([k]) => k === p.tri)) p.tri = "recents";
  return p;
};
const majPrefPrecons = (m) => majPrefArticle({ precons: { ...prefPrecons(), ...m } });
const PAGE_PRECONS = 8;
function blocPrecons(el) {
  let D = null, montres = PAGE_PRECONS, ouvert = "";
  el.innerHTML = `<div class="pc-filtres"><div class="gab-couleurs cmd-couleurs">${choixCouleurs()}</div></div>
    <div class="pc-res" aria-live="polite"><p class="muet">Chargement…</p></div>`;
  const filtres = $(".pc-filtres", el), zone = $(".pc-res", el);
  brancherCouleurs(filtres);
  const texteListe = (x) => [...x.cmds.map((c) => `1 ${c.nom} [Commander]`), ...x.cartes.slice(x.cmds.length)
    .map((e) => `${e.n} ${e.c.nom}`)].join("\n");
  const nomCarte = (c) => `<span class="nc" data-apercu="${esc(c.nom)}">${esc(c.fr)}</span>`;
  const choisis = () => {
    const c = couleursArticle(), t = prefPrecons().tri;
    const l = D.liste.filter((x) => [...c].every((k) => x.ci.includes(k)));
    if (t === "prix") return l.sort((a, b) => a.prix - b.prix || b.date.localeCompare(a.date));
    if (t === "reguliers") return l.sort((a, b) => a.reg - b.reg || b.date.localeCompare(a.date));
    return l.sort((a, b) => b.date.localeCompare(a.date) || a.i - b.i);
  };
  const tete = (x) => {
    const img = x.cmds.find((c) => c.img), v = x.sim && VERDICT_SIM[x.sim.verdict];
    return `<button type="button" class="pc-tete" aria-expanded="${ouvert === x.id}" data-pc="${esc(x.id)}">
      <span class="pc-art"${img ? ` style="background-image:url('${esc(imageScryfall(img.img, "art_crop"))}')"` : ""}></span>
      <span class="pc-texte">
        <b class="pc-nom">${x.cmds.map((c) => esc(c.fr)).join(" + ")}</b>
        <span class="pc-sous">${esc(x.nom)} · ${esc(x.ed)}${x.ed.includes(x.an) ? "" : ` · ${x.an}`}</span>
      </span>${CHEVRON_ROLE}
      <span class="pc-puces"><span class="gab-pips">${[...(x.ci || "C")].map(symbole).join("")}</span>
        <b class="pc-prix">${x.prix} €</b>
        ${x.bracket ? `<span class="pc-puce">Bracket ${x.bracket <= 2 ? "1-2" : x.bracket}</span>` : `<span class="pc-puce pc-bannie">Carte bannie</span>`}
        ${v ? `<span class="badge badge-${NIVEAU_SIM[v[1]][1]}">${majuscule(v[0].replace("Deck ", ""))}</span>` : ""}
        ${DEBUTANTS_PRECONS.some((k) => x.id.endsWith("_" + k)) ? `<span class="pc-puce pc-debut">Pour débuter</span>` : ""}</span></button>`;
  };
  const detail = (x) => {
    const st = styleArticle(), cib = GABARIT_CIBLES[st], p = prefPrecons();
    const lignes = GABARIT_ROLES.map(([k, lib]) => {
      const n = x.nb[k], [a, b] = cib[k];
      const etat = n < a ? ["manque", `${a - n} de moins que le repère`] : n > b ? ["trop", `${n - b} de plus que le repère`] : ["ok", "dans le repère"];
      return `<tr class="an-${etat[0]}"><th scope="row">${lib}</th><td><b>${n}</b></td><td class="muet">${a}–${b}</td>
        <td><span class="an-etat">${etat[0] === "ok" ? ico("coche") : etat[0] === "manque" ? "−" : "+"}</span><span class="an-texte">${etat[1]}</span></td></tr>`;
    }).join("");
    const D2 = D.c, gc = x.gc.map((i) => nomCarte(D2[i])), c2 = x.c2.map((co) => co.map((i) => nomCarte(D2[i])).join(" + "));
    const sim = x.sim ? `<h4 class="pc-h">Simulation : ${(VERDICT_SIM[x.sim.verdict] || ["—"])[0].toLowerCase()}</h4>
      <ul class="pc-sim">${x.sim.i.filter(([, n]) => n != null).map(([k, n, val]) => `<li><span class="pc-sim-t">${esc(TITRES_SIM_PRECONS[k] || k)}</span>
        <span class="badge badge-${NIVEAU_SIM[["bon", "juste", "alerte"][n]][1]}">${NIVEAU_SIM[["bon", "juste", "alerte"][n]][0]}</span>
        <span class="muet">${esc(k === "commandant" ? val.replace(/^au tour/, "en jeu au tour") : val)}</span></li>`).join("")}</ul>` : "";
    return `<div class="pc-detail">
      ${segmentsStyle(st)}
      <div class="art-tableau"><table class="an-table"><thead><tr><th>Rôle</th><th>Deck</th><th>Repère</th><th></th></tr></thead>
        <tbody>${lignes}</tbody></table></div>
      <ul class="an-plus">
        ${x.bracket ? `<li><b>Bracket : ${x.bracket <= 2 ? "1 ou 2" : `${x.bracket} au minimum`}</b>${x.raisons.length ? ` (${esc(x.raisons.join(", "))})` : ""}</li>`
          : `<li class="an-bannie"><b>Bannie${x.bannies.length > 1 ? "s" : ""} en Commander :</b> ${x.bannies.map((i) => nomCarte(D2[i])).join(", ")}, à remplacer avant de jouer</li>`}
        <li><b>Game Changers : ${x.gc.length}</b>${gc.length ? ` (${gc.join(", ")})` : ""}</li>
        ${c2.length ? `<li><b>Combo${c2.length > 1 ? "s" : ""} à 2 cartes :</b> ${c2.join(" ; ")}</li>` : ""}
        <li><b>Prix des cartes à l'unité : ${x.prix} €</b>${x.chers.length ? ` (dont ${x.chers.map(([i, p]) => `${nomCarte(D2[i])}\u00a0: ${euros(p / 100).replace(" ", "\u00a0")}`).join(", ")})` : ""}</li>
      </ul>
      ${sim}
      <div class="pc-actions">
        <a class="btn btn-accent" data-voir href="#" target="_blank" rel="noopener">${ico("ouvrir")}Voir le deck</a>
        <span class="pc-budget"><select class="champ" aria-label="Budget par carte">${BUDGETS_PRECONS.map(([v, lib]) =>
          `<option value="${v}"${p.budget === v ? " selected" : ""}>${v ? `${lib} la carte` : lib}</option>`).join("")}</select>
        <a class="btn" data-ameliorer href="#" target="_blank" rel="noopener">${ico("suggestions")}Améliorer ce précon</a></span>
      </div></div>`;
  };
  const liens = async (li, x) => {
    if (typeof CompressionStream !== "function") return;
    const texte = texteListe(x), titre = x.cmds.map((c) => c.fr).join(" + ");
    const [voir, amel] = await Promise.all([lienVoirArticle(texte, titre),
      lienVoirArticle(texte, titre, "suggestions", {}, { b: prefPrecons().budget })]).catch(() => ["", ""]);
    const a = $("[data-voir]", li), b = $("[data-ameliorer]", li);
    if (a && voir) a.href = voir;
    if (b && amel) b.href = amel;
  };
  const dessiner = () => {
    for (const b of $$(".couleurs-choix [data-k]", filtres)) { const on = couleursArticle().includes(b.dataset.k); b.classList.toggle("actif", on); b.setAttribute("aria-pressed", on); }
    if (!D) return;
    const p = prefPrecons(), l = choisis();
    zone.innerHTML = `<div class="cmd-res-t"><span class="cmd-nb">${l.length} précon${l.length > 1 ? "s" : ""}</span>
      <select class="champ cmd-tri" aria-label="Trier">${TRIS_PRECONS.map(([k, lib]) => `<option value="${k}"${p.tri === k ? " selected" : ""}>${lib}</option>`).join("")}</select></div>
      ${l.length ? `<ul class="pc-liste">${l.slice(0, montres).map((x) => `<li class="pc-item${ouvert === x.id ? " ouvert" : ""}">${tete(x)}${ouvert === x.id ? detail(x) : ""}</li>`).join("")}</ul>`
        : `<p class="muet cmd-vide">Aucun précon dans ces couleurs.</p>`}
      ${l.length > montres ? `<div class="ter-actions"><button type="button" class="btn cmd-encore">Voir ${Math.min(PAGE_PRECONS, l.length - montres)} de plus</button></div>` : ""}`;
    $(".cmd-tri", zone).onchange = (ev) => majPrefPrecons({ tri: ev.target.value });
    const enc = $(".cmd-encore", zone);
    if (enc) enc.onclick = () => { montres += PAGE_PRECONS; dessiner(); };
    const li = $(".pc-item.ouvert", zone), x = li && D.liste.find((y) => y.id === ouvert);
    if (x) {
      brancherStyles(li);
      $(".pc-budget select", li).onchange = (ev) => majPrefPrecons({ budget: +ev.target.value });
      for (const a of $$("[data-voir], [data-ameliorer]", li)) a.onclick = (ev) => { if (a.getAttribute("href") === "#") ev.preventDefault(); };
      liens(li, x);
    }
  };
  zone.addEventListener("click", (ev) => {
    const b = ev.target.closest(".pc-tete");
    if (!b) return;
    ouvert = ouvert === b.dataset.pc ? "" : b.dataset.pc;
    dessiner();
    const t = ouvert && $(`.pc-tete[data-pc="${CSS.escape(ouvert)}"]`, zone);
    if (t) { t.focus({ preventScroll: true }); if (t.getBoundingClientRect().top < 60) t.scrollIntoView({ block: "start" }); }
  });
  let couleurs = couleursArticle();
  document.addEventListener("pref-article", () => {
    if (couleursArticle() !== couleurs) { couleurs = couleursArticle(); montres = PAGE_PRECONS; ouvert = ""; }
    dessiner();
  });
  dessiner();
  chargerPrecons().then((d) => { D = d; dessiner(); }).catch((e) => { zone.innerHTML = `<p class="erreur">${esc(e.message || e)}</p>`; });
}

const BLOCS_ARTICLE = { couleurs: blocCouleurs, gabarit: blocGabarit, analyse: blocAnalyse, terrains: blocTerrains, "deck-terrains": blocDeckTerrains,
  commandants: blocCommandants, bracket: blocBracket, suggestions: blocSuggestions, originalite: blocOriginalite,
  "forces-couleurs": blocForcesCouleurs, table: (el) => blocBracket(el, "Voir les cartes qui fâchent"), precons: blocPrecons };
function blocsArticle() {
  for (const el of $$(".art-corps .bloc[data-bloc]")) {
    const f = BLOCS_ARTICLE[el.dataset.bloc];
    if (f) { el.classList.add("bloc-" + el.dataset.bloc); f(el); }
  }
  lierRecherchesArticle();
  document.addEventListener("pref-article", lierRecherchesArticle);
}
// le sommaire de l'article (serveur/articles.py › _sommaire, repris de ribeaucourt.fr) : la section en cours, le rail de
// chaque entrée qui se remplit pendant sa lecture, le pourcentage lu. Sur grand écran, un panneau toujours ouvert dans la
// marge ; ailleurs, une barre repliée qui s'ouvre au toucher et se referme après un clic.
function sommaireArticle() {
  const nav = $(".art-sommaire"), corps = $(".art-corps");
  if (!nav || !corps) return;
  const bouton = $(".som-entete", nav), liste = $(".som-liste", nav), pct = $(".som-pct", nav), courant = $(".som-courant", nav);
  const trouver = (a) => { try { return document.getElementById(decodeURIComponent(a.hash.slice(1))); } catch (_) { return null; } };
  const paires = $$("a", liste).map((a) => [a, trouver(a)]).filter(([, t]) => t);
  if (!paires.length) return;
  const etroit = matchMedia("(max-width: 1279px)");
  const ouvrir = (o) => { nav.classList.toggle("ouvert", o); bouton.setAttribute("aria-expanded", o); };
  bouton.onclick = () => { if (etroit.matches) ouvrir(!nav.classList.contains("ouvert")); };
  for (const [a] of paires) a.addEventListener("click", () => ouvrir(false));
  document.addEventListener("click", (e) => { if (!nav.contains(e.target)) ouvrir(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") ouvrir(false); });
  etroit.addEventListener("change", () => ouvrir(false));
  let actifAvant = -2;
  const maj = () => {
    const haut = innerHeight, repere = haut * 0.3;  // une section est « en cours » quand son titre passe au tiers haut de l'écran
    const tops = paires.map(([, t]) => t.getBoundingClientRect().top), zone = corps.getBoundingClientRect();
    const finDerniere = zone.bottom - haut + repere; // la dernière finit quand le bas de l'article atteint le bas de l'écran
    let actif = -1;
    tops.forEach((t, i) => { if (t <= repere) actif = i; });
    paires.forEach(([a], i) => {
      const fin = i + 1 < tops.length ? tops[i + 1] : finDerniere;
      const lu = i < actif ? 1 : i > actif ? 0 : Math.min(1, Math.max(0, (repere - tops[i]) / Math.max(1, fin - tops[i])));
      const li = a.parentElement;
      li.style.setProperty("--som-lu", `${(lu * 100).toFixed(1)}%`);
      li.classList.toggle("lu", i < actif);
      li.classList.toggle("actif", i === actif);
      if (i === actif) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current");
    });
    const p = Math.min(1, Math.max(0, -zone.top / Math.max(1, zone.height - haut)));
    pct.textContent = `${Math.round(p * 100)}%`;
    nav.style.setProperty("--som-pct", `${(p * 100).toFixed(1)}%`);
    if (actif === actifAvant) return;
    actifAvant = actif;
    courant.textContent = actif >= 0 ? paires[actif][0].textContent : "Introduction";
    // sur grand écran, la liste peut défiler : la section en cours y reste visible
    const li = actif >= 0 ? paires[actif][0].parentElement : null;
    if (li && !etroit.matches && liste.scrollHeight > liste.clientHeight
      && (li.offsetTop < liste.scrollTop || li.offsetTop + li.offsetHeight > liste.scrollTop + liste.clientHeight)) {
      liste.scrollTo({ top: li.offsetTop - liste.clientHeight / 3, behavior: "smooth" });
    }
  };
  let attente = false;
  const demander = () => { if (!attente) { attente = true; requestAnimationFrame(() => { attente = false; maj(); }); } };
  addEventListener("scroll", demander, { passive: true });
  addEventListener("resize", demander);
  addEventListener("load", demander);
  maj();
}
if (PAGE_ECRITE && PARTAGE.page === "article") { blocsArticle(); sommaireArticle(); }
if (PAGE_ECRITE && PARTAGE.page === "outil") blocsArticle();                   // une page d'outil (site_atelier.py › outils)
