// Le BO des articles du site (https://atelier-mtg.com/fr/articles/), pour un compte rédacteur (serveur › « redacteurs ») :
// #/articles, la liste ; #/articles/<n>, l'éditeur ; #/articles/nouveau. Chargé par app.js › vueArticles, dans l'appli
// seulement (telephone.js › serveur pour parler au serveur des comptes).
//
// L'éditeur montre l'article comme sa page publiée (mêmes classes : .art, .art-corps). Le texte s'écrit dans un bloc
// modifiable (contenteditable), mis en forme par la barre d'outils ; ce qui est collé est nettoyé (nettoyerColle), et le
// serveur nettoie encore tout ce qu'il garde (serveur/articles.py › nettoyer). Une carte citée est un
// <span class="nc" data-apercu="nom anglais"> : son aperçu (image, nom français, prix) part avec l'article, et sa page
// la montre au survol comme partout dans l'Atelier. Les images sont réduites ici (1600 px de large, WebP) puis envoyées
// au serveur. Ce qui n'est pas encore enregistré est gardé dans ce navigateur (localStorage) et revient à la réouverture.
// « Aperçu » montre l'article tel qu'il sera publié, blocs interactifs compris, sans rien enregistrer (apercu).
// « L'essentiel en bref », le résumé en haut de chaque article, est un encadré (<div class="art-bref">) posé par son bouton.
// Un renvoi vers un autre article (<div class="bloc" data-bloc="renvoi" data-article="<n>">) : une carte, écrite par le
// serveur avec le titre, l'image et la description de cet article ; sur le site seulement une fois cet article publié.
(() => {
  const T = window.TELEPHONE;
  const LARGEUR_IMAGE = 1600;
  const CATEGORIES = ["Actu", "Guide"];
  const ICO = {
    lien: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    liste: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    numeros: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 4.5h1.5V9M4 9h3M4 14.5c.4-.6 1-.9 1.6-.9.8 0 1.4.6 1.4 1.3 0 1.3-3 2.1-3 4.1h3"/>',
    citation: '<path d="M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6"/>',
    image: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.7"/><path d="m21 16-5-5-9 9"/>',
    tableau: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 10h18M3 15h18M9.5 4.5v15M15 4.5v15"/>',
    carte: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 7.5h6M9 17h6"/><circle cx="12" cy="12" r="2.2"/>',
    bloc: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="m10 9.5 4.5 2.5-4.5 2.5z"/>',
    bref: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M7 9h10M7 12h10M7 15h6"/>',
    renvoi: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M8 12h8M13 9l3 3-3 3"/>',
    oeil: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  };
  // les blocs interactifs qu'un article peut contenir (serveur/articles.py › BLOCS_INTERACTIFS, app.js › BLOCS_ARTICLE)
  const TITRE_BREF = "L'essentiel en bref";      // serveur/articles.py › TITRE_BREF
  const TITRE_RENVOI = "À lire aussi";           // serveur/articles.py › TITRE_RENVOI
  const BLOCS = [["couleurs", "Vos couleurs"], ["gabarit", "Gabarit des 100 cartes"], ["analyse", "Analyse d'une liste"],
    ["terrains", "Familles de terrains"], ["deck-terrains", "Terrains d'un deck"],
    ["commandants", "Trouver mon commandant"], ["bracket", "Bracket d'un deck"], ["suggestions", "Suggestions d'un deck"],
    ["originalite", "Originalité d'un deck"], ["forces-couleurs", "Ce que savent faire vos couleurs"],
    ["table", "Cartes qui fâchent la table"], ["precons", "Comparer les précons"]];
  const icone = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICO[n] || ICONES[n] || ""}</svg>`;
  const sansAccents = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  // comme serveur/articles.py › adresse_de
  const adresseDe = (titre) => sansAccents(titre).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/, "") || "";
  const dateCourte = (t) => new Date(t * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  const dateLongue = (t) => new Date(t * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const garde = (id) => "bo-article-" + (id || "nouveau");
  const lireGarde = (id) => { try { return JSON.parse(localStorage.getItem(garde(id)) || "null"); } catch (_) { return null; } };
  const ecrireGarde = (id, v) => { try { if (v) localStorage.setItem(garde(id), JSON.stringify(v)); else localStorage.removeItem(garde(id)); } catch (_) {} };

  // les états d'un article (serveur/articles.py › ETATS) : seul « publie » est en ligne
  const ETATS = { brouillon: "À relire", pret: "Prêt à publier", publie: "Publié" };
  const etatDe = (x) => (ETATS[x.etat] ? x.etat : "brouillon");
  const badgeEtat = (x) => `<span class="bo-etat ${etatDe(x)}">${ETATS[etatDe(x)]}</span>`;
  let ed = null;                 // l'article ouvert : { a (tel qu'enregistré), sale, enCours, adresseAuto, une, plage, categories }
  let modeCarte = "nom";         // le bouton « Carte » insère son nom (aperçu au survol) ou son image
  const IMG_CARTE = 'img[src*=".scryfall.io/"], img[src*="atelier-mtg.com/img/"]';

  // ------------------------------------------------------------------ la liste
  async function liste(vue) {
    ed = null;
    vue.innerHTML = `<div class="bo"><p class="muet">Chargement…</p></div>`;
    const r = await T.serveur("/articles");
    vue.innerHTML = `<div class="bo">
      <div class="bo-tete"><h1>Rédaction</h1>
        <a class="btn btn-discret" href="/fr/articles/" target="_blank" rel="noopener">Voir le site</a>
        <a class="btn btn-accent" href="#/articles/nouveau">${ico("plus")}Nouvel article</a></div>
      ${r.articles.length ? `<ul class="bo-liste">${r.articles.map((a) => `<li><a href="#/articles/${a.id}">
        <span class="bo-liste-titre">${esc(a.titre)}</span>
        <span class="bo-liste-info">${badgeEtat(a)}
          ${a.categorie ? `<span>${esc(a.categorie)}</span>` : ""}<span>${a.etat === "publie" ? dateCourte(a.publie) : "modifié le " + dateCourte(a.maj)}</span></span>
      </a></li>`).join("")}</ul>` : `<p class="muet">Aucun article.</p>`}
    </div>`;
  }

  // ------------------------------------------------------------------ l'éditeur
  async function editeur(vue, id) {
    vue.innerHTML = `<div class="bo"><p class="muet">Chargement…</p></div>`;
    const [a, l] = await Promise.all([
      id ? T.serveur(`/articles/${id}`).then((r) => r.article) : null,
      T.serveur("/articles").catch(() => ({ categories: CATEGORIES })),
    ]);
    const vide = { id: null, maj: null, titre: "", adresse: "", categorie: "", titre_seo: "", description: "", image: "",
      contenu: "", etat: "brouillon", publie: 0, url: "" };
    ed = { a: a || vide, sale: false, enCours: false, plage: null, categories: l.categories || CATEGORIES,
      connus: (a && a.apercus) || {}, recherches: new Map(), articles: new Map((l.articles || []).map((y) => [String(y.id), y])) };
    const x = ed.a;
    vue.innerHTML = `<div class="bo bo-edition">
      <div class="bo-barre">
        <nav class="fil" aria-label="Fil d'Ariane"><a href="#/articles">Rédaction</a><span aria-hidden="true">›</span><span aria-current="page" id="bo-fil"></span></nav>
        <span id="bo-etat" class="bo-etat"></span>
        <div class="bo-actions">
          <button type="button" class="btn btn-discret" id="bo-apercu" aria-label="Aperçu" title="Aperçu">${icone("oeil")}<span class="bo-apercu-txt">Aperçu</span></button>
          <button type="button" class="btn" id="bo-enregistrer">Enregistrer</button>
          <button type="button" class="btn btn-accent" id="bo-publier">Publier</button>
          <button type="button" class="btn btn-discret btn-icone btn-menu" id="bo-plus" aria-label="Plus d'actions" title="Plus d'actions">${ico("plus_de")}</button>
        </div>
      </div>
      <div class="bo-grille">
        <div class="bo-principal">
          <div class="bo-outils" role="toolbar" aria-label="Mise en forme">
            <button type="button" data-cmd="h2" title="Titre de section" aria-label="Titre de section" class="bo-txt">H2</button>
            <button type="button" data-cmd="h3" title="Sous-titre" aria-label="Sous-titre" class="bo-txt">H3</button>
            <span class="bo-sep"></span>
            <button type="button" data-cmd="bold" title="Gras (Ctrl+B)" aria-label="Gras" class="bo-txt"><b>G</b></button>
            <button type="button" data-cmd="italic" title="Italique (Ctrl+I)" aria-label="Italique" class="bo-txt"><i>I</i></button>
            <button type="button" data-cmd="lien" title="Lien (Ctrl+K)" aria-label="Lien">${icone("lien")}</button>
            <span class="bo-sep"></span>
            <button type="button" data-cmd="insertUnorderedList" title="Liste" aria-label="Liste">${icone("liste")}</button>
            <button type="button" data-cmd="insertOrderedList" title="Liste numérotée" aria-label="Liste numérotée">${icone("numeros")}</button>
            <button type="button" data-cmd="blockquote" title="Citation" aria-label="Citation">${icone("citation")}</button>
            <span class="bo-sep"></span>
            <button type="button" data-cmd="carte" title="Carte" aria-label="Carte">${icone("carte")}<span>Carte</span></button>
            <button type="button" data-cmd="image" title="Image" aria-label="Image">${icone("image")}</button>
            <button type="button" data-cmd="tableau" title="Tableau" aria-label="Tableau">${icone("tableau")}</button>
            <button type="button" data-cmd="bloc" title="Bloc interactif" aria-label="Bloc interactif">${icone("bloc")}</button>
            <button type="button" data-cmd="bref" title="${TITRE_BREF}" aria-label="${TITRE_BREF}">${icone("bref")}</button>
            <button type="button" data-cmd="renvoi" title="Renvoi vers un article" aria-label="Renvoi vers un article">${icone("renvoi")}</button>
          </div>
          <div class="bo-outils bo-outils-tableau" hidden>
            <button type="button" data-tab="ligne">+ Ligne</button><button type="button" data-tab="colonne">+ Colonne</button>
            <button type="button" data-tab="-ligne">− Ligne</button><button type="button" data-tab="-colonne">− Colonne</button>
          </div>
          <article class="a-propos art bo-page">
            <textarea id="bo-titre" class="bo-titre" rows="1" placeholder="Titre" aria-label="Titre"></textarea>
            <div id="bo-corps" class="art-corps bo-corps" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Texte de l'article" data-placeholder="Texte de l'article"></div>
          </article>
        </div>
        <aside class="bo-reglages">
          <label class="bo-champ"><span>Catégorie</span>
            <input id="bo-categorie" class="champ" list="bo-categories" autocomplete="off">
            <datalist id="bo-categories">${ed.categories.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></label>
          <label class="bo-champ"><span>Adresse</span>
            <span class="bo-adresse"><span>/fr/articles/</span><input id="bo-adresse" class="champ" autocomplete="off" spellcheck="false"></span></label>
          <label class="bo-champ"><span>Titre pour Google <small id="bo-n-seo" class="muet"></small></span>
            <input id="bo-seo" class="champ" autocomplete="off"></label>
          <label class="bo-champ"><span>Description <small id="bo-n-desc" class="muet"></small></span>
            <textarea id="bo-desc" class="champ" rows="4"></textarea></label>
          <div class="bo-champ"><span>Image à la une</span>
            <div id="bo-une" class="bo-une"></div></div>
        </aside>
      </div>
      <input type="file" id="bo-fichier" accept="image/*" multiple hidden>
    </div>`;
    const corps = $("#bo-corps");
    $("#bo-titre").value = x.titre;
    $("#bo-categorie").value = x.categorie;
    $("#bo-adresse").value = x.adresse;
    $("#bo-seo").value = x.titre_seo;
    $("#bo-desc").value = x.description;
    ed.une = x.image;
    corps.innerHTML = x.contenu || "<p><br></p>";
    figerBlocs();
    ed.adresseAuto = !x.publie && (!x.adresse || x.adresse === adresseDe(x.titre));
    // ce qui n'a pas été enregistré (onglet fermé, réseau perdu) : repris s'il part de la même version
    const g = lireGarde(x.id);
    if (g && g.maj === x.maj && JSON.stringify(g.champs) !== JSON.stringify(champs())) {
      remplir(g.champs);
      ed.sale = true;
      toast("Modifications non enregistrées reprises.", 6000, ["Annuler", () => { ecrireGarde(x.id, null); editeur(vue, id); }]);
    } else if (g) ecrireGarde(x.id, null);
    document.execCommand("defaultParagraphSeparator", false, "p");
    brancher(vue);
    majEtat();
    majEnTete();
    autoHauteur($("#bo-titre"));
    compter();
    preparerApercus();
  }

  function remplir(c) {
    $("#bo-titre").value = c.titre;
    $("#bo-categorie").value = c.categorie;
    $("#bo-adresse").value = c.adresse;
    $("#bo-seo").value = c.titre_seo;
    $("#bo-desc").value = c.description;
    $("#bo-corps").innerHTML = c.contenu || "<p><br></p>";
    figerBlocs();
    ed.une = c.image;
  }

  function champs() {
    return { titre: $("#bo-titre").value.trim(), categorie: $("#bo-categorie").value.trim(), adresse: $("#bo-adresse").value.trim(),
      titre_seo: $("#bo-seo").value.trim(), description: $("#bo-desc").value.trim(), image: ed.une || "",
      contenu: $("#bo-corps").innerHTML };
  }

  // l'état en haut : à relire, prêt à publier, publié, modifications à enregistrer ; les boutons qui vont avec
  function majEtat() {
    const x = ed.a, publie = x.etat === "publie";
    $("#bo-etat").textContent = ed.sale ? "Non enregistré" : x.id ? ETATS[etatDe(x)] : "Nouveau";
    $("#bo-etat").className = "bo-etat " + (ed.sale ? "sale" : x.id ? etatDe(x) : "");
    $("#bo-enregistrer").hidden = publie;
    $("#bo-plus").hidden = !x.id;
    $("#bo-publier").textContent = publie ? "Mettre à jour" : "Publier";
    $("#bo-adresse").disabled = !!x.publie;
    $("#bo-une").innerHTML = ed.une
      ? `<img src="${esc(ed.une)}" alt=""><span class="bo-une-actions"><button type="button" class="btn btn-petit" data-une="changer">Changer</button>
        <button type="button" class="btn btn-petit btn-discret" data-une="retirer">Retirer</button></span>`
      : `<button type="button" class="btn btn-petit" data-une="changer">${icone("image")}Choisir une image</button>`;
  }
  function majEnTete() {
    const t = $("#bo-titre").value.trim();
    $("#bo-fil").textContent = t || "Nouvel article";
    $("#bo-seo").placeholder = t;
    if (ed.adresseAuto) $("#bo-adresse").value = adresseDe(t);
    document.title = (t || "Nouvel article") + " · Rédaction — Atelier MTG";
  }
  function compter() {
    const s = $("#bo-seo").value.trim() || $("#bo-titre").value.trim(), d = $("#bo-desc").value.trim();
    $("#bo-n-seo").textContent = `${s.length} / 60`;
    $("#bo-n-seo").classList.toggle("cher", s.length > 60);
    $("#bo-n-desc").textContent = `${d.length} / 155`;
    $("#bo-n-desc").classList.toggle("cher", d.length > 155);
  }
  function autoHauteur(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }

  // une modification : à enregistrer, et gardée ici en attendant
  let minuteurGarde = null, minuteurApercus = null;
  function modifie() {
    if (!ed) return;
    if (!ed.sale) { ed.sale = true; majEtat(); }
    clearTimeout(minuteurGarde);
    clearTimeout(minuteurApercus);
    const id = ed.a.id, maj = ed.a.maj;
    minuteurGarde = setTimeout(() => { if (ed && ed.sale && ed.a.id === id) ecrireGarde(id, { maj, champs: champs() }); }, 600);
    minuteurApercus = setTimeout(preparerApercus, 800);
  }

  // l'aperçu de chaque carte citée (image, nom français, prix) part avec l'article. Il est cherché pendant qu'on écrit :
  // avec la base de cartes c'est immédiat (le prix est frais) ; sans elle, Scryfall en donne deux par seconde, alors
  // celui déjà enregistré avec l'article sert encore
  const cites = () => [...new Set($$("#bo-corps .nc[data-apercu]").map((s) => s.dataset.apercu))];
  const chercherApercu = (n) => api(`/api/apercu-carte?nom=${enc(n)}`).catch(() => null);
  function preparerApercus() {
    if (!ed || !$("#bo-corps")) return;
    const base = !!(T.basePrete && T.basePrete());
    for (const n of cites()) if (!ed.recherches.has(n) && (base || !ed.connus[n])) ed.recherches.set(n, chercherApercu(n));
  }
  async function apercusCites() {
    preparerApercus();
    const apercus = {}, inconnues = [], ici = ed;
    await Promise.all(cites().map(async (n) => {
      const a = (await ici.recherches.get(n)) || ici.connus[n] || await chercherApercu(n);
      if (a) apercus[n] = a; else inconnues.push(n);
    }));
    return { apercus, inconnues };
  }

  // la hauteur de la barre du BO et de sa barre d'outils (elle change avec la largeur) : les barres collées se suivent
  function hauteurs() {
    const b = $(".bo-barre"), o = $(".bo-outils");
    if (!b) return removeEventListener("resize", hauteurs);
    b.parentElement.style.setProperty("--haut-bo", b.offsetHeight + "px");
    b.parentElement.style.setProperty("--haut-outils", o.offsetHeight + "px");
  }

  function brancher(vue) {
    const corps = $("#bo-corps"), titre = $("#bo-titre");
    hauteurs();
    addEventListener("resize", hauteurs);
    titre.addEventListener("input", () => { autoHauteur(titre); majEnTete(); compter(); modifie(); });
    titre.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); corps.focus(); } });
    $("#bo-adresse").addEventListener("input", () => { ed.adresseAuto = false; modifie(); });
    for (const s of ["#bo-categorie", "#bo-seo", "#bo-desc"]) $(s).addEventListener("input", () => { compter(); modifie(); });
    corps.addEventListener("input", () => {
      if (!corps.firstElementChild) corps.innerHTML = "<p><br></p>";
      for (const b of $$(".art-bref", corps)) if (!b.querySelector(":scope > :not(h2)")) b.insertAdjacentHTML("beforeend", "<p><br></p>");
      modifie();
    });
    corps.addEventListener("paste", coller);
    corps.addEventListener("drop", (ev) => {
      const f = [...(ev.dataTransfer && ev.dataTransfer.files || [])].filter((x) => x.type.startsWith("image/"));
      if (!f.length) return;
      ev.preventDefault();
      const p = document.caretRangeFromPoint && document.caretRangeFromPoint(ev.clientX, ev.clientY);
      if (p) { const s = getSelection(); s.removeAllRanges(); s.addRange(p); }
      envoyerImages(f);
    });
    corps.addEventListener("click", (ev) => {
      const r = ev.target.closest('.bloc[data-bloc="renvoi"]');
      if (r) return modaleRenvoi(r);
      const img = ev.target.closest("img");
      if (img) return modaleImage(img);
    });
    corps.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); commande("lien"); }
      if (ev.key === "Enter" && !ev.shiftKey && sortirDuBref()) ev.preventDefault();
    });
    document.addEventListener("selectionchange", majOutils);
    $$(".bo-outils [data-cmd]", vue).forEach((b) => {
      b.addEventListener("mousedown", (ev) => ev.preventDefault());          // la sélection reste dans le texte
      b.addEventListener("click", () => commande(b.dataset.cmd));
    });
    $$(".bo-outils-tableau [data-tab]", vue).forEach((b) => {
      b.addEventListener("mousedown", (ev) => ev.preventDefault());
      b.addEventListener("click", () => outilTableau(b.dataset.tab));
    });
    $("#bo-fichier").addEventListener("change", (ev) => {
      const f = [...ev.target.files];
      ev.target.value = "";
      if (ed.choixUne) { ed.choixUne = false; if (f[0]) imageALaUne(f[0]); } else envoyerImages(f);
    });
    $("#bo-une").addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-une]");
      if (!b) return;
      if (b.dataset.une === "retirer") { ed.une = ""; majEtat(); modifie(); return; }
      ed.choixUne = true;
      $("#bo-fichier").multiple = false;
      $("#bo-fichier").click();
      $("#bo-fichier").multiple = true;
    });
    $("#bo-apercu").onclick = apercu;
    $("#bo-enregistrer").onclick = () => enregistrer(etatDe(ed.a));        // à relire ou prêt à publier : il le reste
    $("#bo-publier").onclick = () => enregistrer("publie");
    $("#bo-plus").onclick = () => ouvrirMenu($("#bo-plus"), [
      ...(ed.a.etat === "publie" ? [["Voir l'article", () => open(ed.a.url, "_blank", "noopener"), "", "ouvrir"],
        ["Retirer du site", () => confirm("Retirer l'article du site ? Il repasse à relire.") && enregistrer("brouillon"), "", "annuler"]]
        : ed.a.etat === "pret" ? [["Remettre à relire", () => enregistrer("brouillon"), "", "annuler"]]
        : [["Prêt à publier", () => enregistrer("pret"), "", "coche"]]),
      null, ["Supprimer l'article…", supprimer, "btn-danger", "corbeille"],
    ].filter((x, i, l) => x || (i && i < l.length - 1 && l[i - 1])));
  }
  // Ctrl+S : enregistrer (ou mettre à jour) ; quitter la page avec des modifications non enregistrées : le navigateur demande
  const ouvert = () => !!(ed && $("#bo-corps"));
  addEventListener("keydown", (ev) => {
    if (ouvert() && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") { ev.preventDefault(); enregistrer(etatDe(ed.a)); }
  });
  addEventListener("beforeunload", (ev) => { if (ouvert() && ed.sale) { ev.preventDefault(); ev.returnValue = ""; } });

  // ------------------------------------------------------------------ la mise en forme
  const dansCorps = (n) => { const c = $("#bo-corps"); return !!(c && n && c.contains(n.nodeType === 1 ? n : n.parentNode)); };
  const blocDe = (n) => (n && (n.nodeType === 1 ? n : n.parentElement).closest("h2, h3, p, li, blockquote, td, th, figcaption")) || null;
  function plageCourante() {
    const s = getSelection();
    return s.rangeCount && dansCorps(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
  }
  function remettre(plage) {
    const c = $("#bo-corps");
    c.focus({ preventScroll: true });
    if (!plage) return;
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(plage);
  }

  function majOutils() {
    if (!ed || !$("#bo-corps")) { document.removeEventListener("selectionchange", majOutils); return; }
    const s = getSelection(), n = s.rangeCount && dansCorps(s.anchorNode) ? s.anchorNode : null;
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    const etats = {
      h2: !!(el && el.closest("h2")), h3: !!(el && el.closest("h3")), blockquote: !!(el && el.closest("blockquote")),
      bold: !!n && document.queryCommandState("bold"), italic: !!n && document.queryCommandState("italic"),
      insertUnorderedList: !!(el && el.closest("ul")), insertOrderedList: !!(el && el.closest("ol")),
      lien: !!(el && el.closest("a")), carte: !!(el && el.closest(".nc")), bref: !!(el && el.closest(".art-bref")),
    };
    $$(".bo-outils [data-cmd]").forEach((b) => b.classList.toggle("actif", !!etats[b.dataset.cmd]));
    $(".bo-outils-tableau").hidden = !(el && el.closest("table"));
  }

  function commande(c) {
    const corps = $("#bo-corps");
    if (!dansCorps(getSelection().anchorNode)) corps.focus();
    const bloc = blocDe(getSelection().anchorNode);
    if (c === "h2" || c === "h3" || c === "blockquote") {
      const deja = bloc && bloc.closest(c);
      document.execCommand("formatBlock", false, deja ? "<p>" : `<${c}>`);
    } else if (c === "bold" || c === "italic" || c === "insertUnorderedList" || c === "insertOrderedList") document.execCommand(c);
    else if (c === "lien") return modaleLien();
    else if (c === "carte") return modaleCarte();
    else if (c === "image") return $("#bo-fichier").click();
    else if (c === "bloc") return modaleBloc();
    else if (c === "bref") return basculerBref();
    else if (c === "renvoi") return modaleRenvoi(null);
    else if (c === "tableau") {
      const cellules = (b) => Array.from({ length: 3 }, () => `<${b}><br></${b}>`).join("");
      document.execCommand("insertHTML", false, `<table><thead><tr>${cellules("th")}</tr></thead><tbody><tr>${cellules("td")}</tr><tr>${cellules("td")}</tr></tbody></table><p><br></p>`);
    }
    majOutils();
    modifie();
  }

  function outilTableau(o) {
    const s = getSelection(), el = s.rangeCount && dansCorps(s.anchorNode) ? (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement) : null;
    const cell = el && el.closest("td, th"), table = el && el.closest("table");
    if (!cell || !table) return;
    const tr = cell.parentElement, i = [...tr.children].indexOf(cell);
    if (o === "ligne") {
      const n = document.createElement("tr");
      n.innerHTML = [...tr.children].map(() => "<td><br></td>").join("");
      if (tr.parentElement.tagName === "THEAD") { const tb = table.tBodies[0] || table.createTBody(); tb.prepend(n); } else tr.after(n);
    } else if (o === "colonne") {
      for (const r of table.rows) { const c = r.cells[Math.min(i, r.cells.length - 1)]; const n = document.createElement(c.tagName); n.innerHTML = "<br>"; c.after(n); }
    } else if (o === "-ligne") {
      if (table.rows.length <= 1) table.remove(); else tr.remove();
    } else if (o === "-colonne") {
      if (tr.cells.length <= 1) table.remove(); else for (const r of table.rows) if (r.cells[i]) r.cells[i].remove();
    }
    majOutils();
    modifie();
  }

  // ------------------------------------------------------------------ « L'essentiel en bref »
  // Un encadré comme sur la page (style.css › .art-bref), un seul par article. Son titre est toujours le même : figé, on
  // écrit dessous. Le bouton le pose (à la place d'un paragraphe vide, sinon après le bloc où l'on est ; au-dessus du
  // premier titre si l'on n'écrit pas) ; dedans, il retire l'encadré et son titre, le texte reste.
  const elementCourant = () => {
    const s = getSelection(), n = s.rangeCount && dansCorps(s.anchorNode) ? s.anchorNode : null;
    return n && (n.nodeType === 1 ? n : n.parentElement);
  };
  function placer(n) {
    const r = document.createRange();
    r.selectNodeContents(n);
    r.collapse(false);
    remettre(r);
  }
  function basculerBref() {
    const corps = $("#bo-corps"), el = elementCourant(), dedans = el && el.closest(".art-bref");
    if (dedans) {
      dedans.querySelector(":scope > h2")?.remove();
      const premier = dedans.firstElementChild;
      dedans.replaceWith(...dedans.childNodes);
      if (premier) placer(premier.querySelector("li") || premier);
    } else {
      const deja = $(".art-bref", corps);
      if (deja) {
        const fin = deja.lastElementChild;
        placer(fin.matches("ul, ol") && fin.lastElementChild ? fin.lastElementChild : fin);
        deja.scrollIntoView({ block: "center", behavior: "smooth" });
        return toast(`L'article a déjà son « ${TITRE_BREF} ».`);
      }
      const b = document.createElement("div");
      b.className = "art-bref";
      b.innerHTML = `<h2>${TITRE_BREF}</h2><ul><li><br></li></ul>`;
      let haut = el;
      while (haut && haut.parentElement !== corps) haut = haut.parentElement;
      if (haut && haut.tagName === "P" && !haut.textContent.trim() && !haut.querySelector("img")) haut.replaceWith(b);
      else if (haut) haut.after(b);
      else corps.insertBefore(b, $(":scope > h2", corps));
      if (!b.nextElementSibling) b.insertAdjacentHTML("afterend", "<p><br></p>");
      figerBlocs();
      placer(b.querySelector("li"));
    }
    majOutils();
    modifie();
  }
  // Entrée sur une ligne vide à la fin de l'encadré : on en sort (la ligne passe dessous)
  function sortirDuBref() {
    const el = elementCourant(), p = el && el.closest("p"), b = p && p.parentElement;
    if (!b || !b.classList.contains("art-bref") || p !== b.lastElementChild || p.textContent.trim()) return false;
    b.after(p);
    placer(p);
    modifie();
    return true;
  }

  // ------------------------------------------------------------------ bloc interactif : dessiné par la page de l'article
  // Ici, un cadre qui dit lequel (style.css › .bo-corps .bloc) ; on ne tape pas dedans, il se supprime comme une image.
  const nomBloc = (k) => (BLOCS.find((x) => x[0] === k) || [k, k])[1];
  function figerBlocs() {
    for (const b of $$("#bo-corps .bloc[data-bloc]")) {
      b.contentEditable = "false";
      if (b.dataset.bloc === "renvoi") dessinerRenvoi(b); else b.dataset.nom = nomBloc(b.dataset.bloc);
    }
    for (const h of $$("#bo-corps .art-bref > h2")) { h.textContent = TITRE_BREF; h.contentEditable = "false"; }
  }
  function modaleBloc() {
    const plage = plageCourante();
    ouvrirModale(`<h2>Bloc interactif</h2>
      <div class="bo-blocs">${BLOCS.map(([k, lib]) => `<button type="button" class="btn" data-bloc="${k}">${esc(lib)}</button>`).join("")}</div>`, (m) => {
      $$("[data-bloc]", m).forEach((b) => {
        b.onclick = () => {
          fermerModale();
          remettre(plage);
          document.execCommand("insertHTML", false, `<div class="bloc" data-bloc="${b.dataset.bloc}"></div><p><br></p>`);
          figerBlocs();
          modifie();
        };
      });
    });
  }

  // ------------------------------------------------------------------ renvoi vers un autre article
  // La carte comme sur la page (serveur/articles.py › _renvoi, style.css › .art-renvoi) ; marquée de l'état de l'article
  // visé tant qu'il n'est pas publié : elle n'apparaîtra sur le site qu'une fois cet article publié. Le bouton la pose (à la place d'un paragraphe vide, sinon après le bloc où
  // l'on est) ; un clic dessus change l'article visé, ou la retire.
  function dessinerRenvoi(b) {
    const x = ed && ed.articles.get(b.dataset.article);
    b.innerHTML = x ? `<span class="art-renvoi-lien">${x.image ? `<img class="art-renvoi-img" src="${esc(x.image)}" alt="">` : ""}
      <span class="art-renvoi-texte"><span class="art-renvoi-sur">${TITRE_RENVOI}${x.etat === "publie" ? "" : " " + badgeEtat(x)}</span>
      <span class="art-renvoi-titre">${esc(x.titre)}</span>${x.description ? `<span class="art-renvoi-desc">${esc(x.description)}</span>` : ""}</span></span>`
      : `<span class="art-renvoi-lien manquant">Article introuvable</span>`;
  }
  function modaleRenvoi(bloc) {
    const plage = plageCourante(), autres = [...ed.articles.values()].filter((x) => String(x.id) !== String(ed.a.id));
    if (!bloc && !autres.length) return toast("Aucun autre article.");
    ouvrirModale(`<h2>Renvoi vers un article</h2>
      <div class="bo-renvois">${autres.map((x) => `<button type="button" class="btn${bloc && bloc.dataset.article === String(x.id) ? " actif" : ""}" data-article="${x.id}">
        <span>${esc(x.titre)}</span>${x.etat === "publie" ? "" : badgeEtat(x)}</button>`).join("")}
        ${bloc ? `<button type="button" class="btn btn-discret btn-danger" data-retirer>Retirer le renvoi</button>` : ""}</div>`, (m) => {
      $$("[data-article]", m).forEach((b) => {
        b.onclick = () => {
          fermerModale();
          if (bloc) { bloc.dataset.article = b.dataset.article; dessinerRenvoi(bloc); return modifie(); }
          const corps = $("#bo-corps"), r = document.createElement("div");
          remettre(plage);
          r.className = "bloc";
          r.dataset.bloc = "renvoi";
          r.dataset.article = b.dataset.article;
          let haut = elementCourant();
          while (haut && haut.parentElement !== corps) haut = haut.parentElement;
          if (haut && haut.tagName === "P" && !haut.textContent.trim() && !haut.querySelector("img")) haut.replaceWith(r);
          else if (haut) haut.after(r);
          else corps.append(r);
          if (!r.nextElementSibling || r.nextElementSibling.matches(".bloc, .art-bref, figure, table")) r.insertAdjacentHTML("afterend", "<p><br></p>");
          figerBlocs();
          if (r.nextElementSibling.tagName === "P") placer(r.nextElementSibling);
          modifie();
        };
      });
      const x = $("[data-retirer]", m);
      if (x) x.onclick = () => { fermerModale(); bloc.remove(); modifie(); };
    });
  }

  // ------------------------------------------------------------------ lien
  function modaleLien() {
    const plage = plageCourante(), el = plage && (plage.startContainer.nodeType === 1 ? plage.startContainer : plage.startContainer.parentElement);
    const a = el && el.closest("a");
    ouvrirModale(`<h2>Lien</h2>
      <form id="bo-f-lien"><input id="bo-lien" class="champ" type="url" inputmode="url" placeholder="https://" value="${esc(a ? a.getAttribute("href") : "")}">
      <div class="boutons">${a ? `<button type="button" class="btn btn-discret" id="bo-sans-lien">Retirer le lien</button>` : ""}
        <button class="btn btn-accent">${a ? "Changer" : "Ajouter"}</button></div></form>`, (m) => {
      const fin = () => { fermerModale(); remettre(plage); };
      $("#bo-f-lien", m).onsubmit = (ev) => {
        ev.preventDefault();
        let u = $("#bo-lien", m).value.trim();
        if (u && !/^(https?:|mailto:|\/|#)/i.test(u)) u = "https://" + u;
        fin();
        if (!u) return;
        if (a) { a.setAttribute("href", u); modifie(); return; }
        if (plage && plage.collapsed) document.execCommand("insertHTML", false, `<a href="${esc(u)}">${esc(u)}</a>`);
        else document.execCommand("createLink", false, u);
        modifie();
      };
      if (a) $("#bo-sans-lien", m).onclick = () => {
        fin();
        const r = document.createRange();
        r.selectNodeContents(a);
        remettre(r);
        document.execCommand("unlink");
        modifie();
      };
    });
  }

  // ------------------------------------------------------------------ carte : cherchée dans la base de l'Atelier
  function modaleCarte() {
    const plage = plageCourante(), el = plage && (plage.startContainer.nodeType === 1 ? plage.startContainer : plage.startContainer.parentElement);
    const deja = el && el.closest(".nc");
    if (deja) {                                   // déjà une carte : le lien de carte se retire, le texte reste
      deja.replaceWith(document.createTextNode(deja.textContent));
      $("#bo-corps").normalize();
      modifie();
      return majOutils();
    }
    const texte = plage ? plage.toString().trim() : "";
    // juste après des images de cartes (ou dedans) : l'image s'ajoute à côté
    const prec = el && el.closest("#bo-corps > p") && !el.closest("#bo-corps > p").textContent.trim() ? el.closest("#bo-corps > p").previousElementSibling : null;
    const galerie = [el && el.closest("figure"), prec && prec.tagName === "FIGURE" ? prec : null]
      .find((f) => f && f.closest("#bo-corps") && $(IMG_CARTE, f)) || null;
    if (galerie) modeCarte = "image";
    ouvrirModale(`<h2>Carte</h2>
      <div class="segments segments-petits bo-mode" role="group" aria-label="Insérer">${[["nom", "Nom"], ["image", "Image"]].map(([k, l]) =>
        `<button type="button" data-mode="${k}" class="${modeCarte === k ? "actif" : ""}" aria-pressed="${modeCarte === k}">${l}</button>`).join("")}</div>
      <input id="bo-carte" class="champ" type="search" placeholder="Nom de la carte" autocomplete="off" value="${esc(texte)}">
      <ul id="bo-cartes" class="bo-cartes" role="listbox"></ul>`, (m) => {
      const q = $("#bo-carte", m), ul = $("#bo-cartes", m);
      let n = 0, res = [];
      $(".bo-mode", m).addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-mode]");
        if (!b) return;
        modeCarte = b.dataset.mode;
        for (const x of $$("[data-mode]", m)) { x.classList.toggle("actif", x === b); x.setAttribute("aria-pressed", x === b); }
        q.focus();
      });
      const chercher = async () => {
        const k = ++n, v = q.value.trim();
        if (v.length < 2) { ul.innerHTML = ""; return; }
        try {
          res = await api("/api/recherche/noms?q=" + enc(v));
        } catch (e) {
          if (k === n) ul.innerHTML = `<li class="muet">${e.statut === 503 ? "Base de cartes en chargement…" : esc(e.message)}</li>`;
          if (e.statut === 503) setTimeout(() => { if (k === n) chercher(); }, 1500);
          return;
        }
        if (k !== n) return;
        ul.innerHTML = res.length ? res.map((c, i) => `<li><button type="button" data-i="${i}">
          ${c.petite || c.image ? `<img src="${esc(c.petite || c.image)}" alt="" loading="lazy">` : ""}
          <span><b>${esc(c.fr || c.nom)}</b>${c.fr && c.fr !== c.nom ? `<small class="muet">${esc(c.nom)}</small>` : ""}</span></button></li>`).join("")
          : `<li class="muet">Aucune carte.</li>`;
      };
      q.addEventListener("input", chercher);
      q.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); const b = $("button[data-i]", ul); if (b) b.click(); } });
      ul.addEventListener("click", (ev) => {
        const b = ev.target.closest("button[data-i]");
        if (!b) return;
        const c = res[+b.dataset.i];
        // le texte : celui qu'on avait choisi, sinon le nom dans la langue tapée
        const v = sansAccents(q.value).toLowerCase().trim();
        const nom = texte || (c.fr && sansAccents(c.fr).toLowerCase().includes(v) ? c.fr : c.nom);
        if (modeCarte === "image" && !c.image) return toast("Pas d'image pour cette carte.");
        fermerModale();
        if (modeCarte === "image") {
          const img = Object.assign(document.createElement("img"), { src: c.image, alt: c.fr || c.nom, width: 488, height: 680 });
          if (galerie) galerie.insertBefore(img, $("figcaption", galerie));
          else {
            remettre(plage);
            document.execCommand("insertHTML", false, `<figure>${img.outerHTML}</figure><p><br></p>`);
          }
        } else {
          remettre(plage);
          document.execCommand("insertHTML", false, `<span class="nc" data-apercu="${esc(c.nom)}">${esc(nom)}</span>${texte ? "" : "&nbsp;"}`);
        }
        modifie();
      });
      if (texte) chercher();
    });
  }

  // ------------------------------------------------------------------ images : réduites ici, puis envoyées
  // l'image à la une est aussi celle du partage (Facebook, LinkedIn, Discord…) : en JPEG, que tous savent lire
  async function preparerImage(f, type = "image/webp") {
    if (f.type === "image/gif") return { blob: f, largeur: 0, hauteur: 0 };       // animée : telle quelle
    const bmp = await createImageBitmap(f);
    const l = Math.min(LARGEUR_IMAGE, bmp.width), h = Math.round(bmp.height * l / bmp.width);
    const c = Object.assign(document.createElement("canvas"), { width: l, height: h }), g = c.getContext("2d");
    if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, l, h); }
    g.drawImage(bmp, 0, 0, l, h);
    const blob = await new Promise((ok) => c.toBlob(ok, type, 0.85));
    return { blob, largeur: l, hauteur: h };
  }
  const base64 = (blob) => new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => ko(r.error);
    r.readAsDataURL(blob);
  });
  async function envoyerImage(f, type) {
    const p = await preparerImage(f, type);
    const r = await T.serveur("/articles/medias", "POST", { donnees: await base64(p.blob) });
    return { ...p, url: r.url };
  }
  async function envoyerImages(fichiers) {
    const plage = plageCourante();
    for (const f of fichiers) {
      if (!f.type.startsWith("image/")) continue;
      toast("Envoi de l'image…", 20000);
      try {
        const im = await envoyerImage(f);
        remettre(plage);
        const taille = im.largeur ? ` width="${im.largeur}" height="${im.hauteur}"` : "";
        document.execCommand("insertHTML", false, `<figure><img src="${esc(im.url)}" alt=""${taille}><figcaption><br></figcaption></figure><p><br></p>`);
        modifie();
        toast("Image ajoutée.");
      } catch (e) { erreur(e); }
    }
  }
  async function imageALaUne(f) {
    toast("Envoi de l'image…", 20000);
    try {
      ed.une = (await envoyerImage(f, "image/jpeg")).url;
      majEtat();
      modifie();
      toast("Image à la une choisie.");
    } catch (e) { erreur(e); }
  }
  // une image du texte : son texte alternatif (lu par les moteurs de recherche et les lecteurs d'écran), ou la retirer
  function modaleImage(img) {
    ouvrirModale(`<h2>Image</h2>
      <form id="bo-f-image"><label class="bo-champ"><span>Texte alternatif</span><input id="bo-alt" class="champ" value="${esc(img.getAttribute("alt") || "")}"></label>
      <div class="boutons"><button type="button" class="btn btn-discret" id="bo-sans-image">Retirer l'image</button>
        <button class="btn btn-accent">OK</button></div></form>`, (m) => {
      $("#bo-f-image", m).onsubmit = (ev) => { ev.preventDefault(); img.setAttribute("alt", $("#bo-alt", m).value.trim()); fermerModale(); modifie(); };
      $("#bo-sans-image", m).onclick = () => { (img.closest("figure") || img).remove(); fermerModale(); modifie(); };
    });
  }

  // ------------------------------------------------------------------ coller : un texte propre (Google Docs, Word, une page web)
  const GARDER = new Set(["P", "H2", "H3", "UL", "OL", "LI", "BLOCKQUOTE", "STRONG", "EM", "A", "BR", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "FIGURE", "FIGCAPTION", "IMG", "S"]);
  const RENOMMER = { B: "STRONG", I: "EM", H1: "H2", H4: "H3", H5: "H3", H6: "H3", DIV: "P", DEL: "S", STRIKE: "S" };
  function nettoyerColle(h) {
    const doc = new DOMParser().parseFromString(h, "text/html");
    const sortie = document.createElement("div");
    const copier = (n, dans) => {
      for (const e of [...n.childNodes]) {
        if (e.nodeType === 3) { dans.append(e.nodeValue.replace(/\s+/g, " ")); continue; }
        if (e.nodeType !== 1 || /^(SCRIPT|STYLE|META|LINK|TITLE|HEAD|TEMPLATE|SVG|IFRAME|OBJECT|BUTTON|INPUT|SELECT|TEXTAREA|NOSCRIPT)$/.test(e.tagName)) continue;
        let tag = RENOMMER[e.tagName] || e.tagName;
        const st = e.getAttribute("style") || "";
        if (tag === "STRONG" && /font-weight\s*:\s*(normal|[1-4]00)/.test(st)) tag = null;        // Google Docs : <b style="font-weight:normal">
        if (tag === "SPAN" && e.classList.contains("nc") && e.dataset.apercu) {
          const s = document.createElement("span");
          s.className = "nc";
          s.dataset.apercu = e.dataset.apercu;
          s.textContent = e.textContent;
          dans.append(s);
          continue;
        }
        let cible = dans;
        if (tag === "SPAN" || !GARDER.has(tag)) {          // un span de Google Docs porte le gras et l'italique en style
          const gras = /font-weight\s*:\s*(bold|[6-9]00)/.test(st), ital = /font-style\s*:\s*italic/.test(st);
          if (gras) { const s = document.createElement("strong"); cible.append(s); cible = s; }
          if (ital) { const s = document.createElement("em"); cible.append(s); cible = s; }
          copier(e, cible);
          continue;
        }
        const x = document.createElement(tag);
        if (tag === "A" && /^(https?:|mailto:|\/|#)/i.test(e.getAttribute("href") || "")) x.setAttribute("href", e.getAttribute("href"));
        if (tag === "IMG") {
          if (!/^https:\/\//.test(e.getAttribute("src") || "")) continue;   // une image collée d'ailleurs doit être en ligne
          x.setAttribute("src", e.getAttribute("src"));
          x.setAttribute("alt", e.getAttribute("alt") || "");
        }
        cible.append(x);
        if (tag !== "BR" && tag !== "IMG") copier(e, x);
      }
    };
    copier(doc.body, sortie);
    return sortie.innerHTML;
  }
  function coller(ev) {
    const dt = ev.clipboardData;
    if (!dt) return;
    const images = [...dt.files].filter((f) => f.type.startsWith("image/"));
    if (images.length) { ev.preventDefault(); envoyerImages(images); return; }
    const h = dt.getData("text/html"), t = dt.getData("text/plain");
    ev.preventDefault();
    if (h) document.execCommand("insertHTML", false, nettoyerColle(h));
    else if (t.includes("\n")) document.execCommand("insertHTML", false, t.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br>")}</p>`).join(""));
    else document.execCommand("insertText", false, t);
    modifie();
  }

  // ------------------------------------------------------------------ enregistrer, publier, supprimer
  async function enregistrer(etat) {
    if (!ed || ed.enCours) return;
    const c = champs();
    if (!c.titre) { $("#bo-titre").focus(); return toast("Donne un titre à l'article."); }
    ed.enCours = true;
    for (const b of ["#bo-enregistrer", "#bo-publier"]) $(b).disabled = true;
    try {
      const { apercus, inconnues } = await apercusCites();
      if (!ed || !$("#bo-corps")) return;
      const avant = ed.a, nouveau = !avant.id;
      const r = await T.serveur("/articles", "POST", { ...c, ...(avant.id ? { id: avant.id, maj: avant.maj } : {}), apercus, etat });
      if (!ed || !$("#bo-corps")) return;
      ecrireGarde(avant.id, null);
      ed.a = r.article;
      ed.connus = r.article.apercus || apercus;
      ed.sale = JSON.stringify(champs()) !== JSON.stringify(c);       // écrit pendant l'envoi : encore à enregistrer
      $("#bo-adresse").value = r.article.adresse;
      ed.adresseAuto = !r.article.publie && r.article.adresse === adresseDe(r.article.titre);
      if (nouveau) remplacerRoute(`#/articles/${r.article.id}`);
      majEtat();
      const voir = ["Voir", () => open(r.article.url, "_blank", "noopener")];
      if (inconnues.length) toast(`Carte introuvable : ${inconnues.join(", ")}.`, 6000);
      else if (etat === "publie") toast(avant.etat === "publie" ? "Article mis à jour." : "Article publié.", 6000, voir);
      else if (avant.etat === "publie") toast("L'article est retiré du site : il est à relire.");
      else toast(etat === etatDe(avant) ? "Article enregistré." : etat === "pret" ? "Article prêt à publier." : "Article à relire.");
    } catch (e) {
      erreur(e);
    } finally {
      if (ed) ed.enCours = false;
      for (const b of ["#bo-enregistrer", "#bo-publier"]) if ($(b)) $(b).disabled = false;
    }
  }

  // l'aperçu : la page de l'article telle qu'elle sera publiée, avec ce qui n'est pas encore enregistré, écrite par le
  // serveur à une adresse secrète (serveur/articles.py › ecrire_apercu) ; toujours dans le même onglet, qui se recharge
  async function apercu() {
    if (!ed || ed.apercuEnCours) return;
    const c = champs();
    if (!c.titre) { $("#bo-titre").focus(); return toast("Donne un titre à l'article."); }
    const nom = "apercu-" + (ed.a.id || "nouveau");
    const w = open("", nom);                  // ouvert pendant le clic : après l'attente, le navigateur le bloquerait
    try { if (w.location.href === "about:blank") { w.document.write('<!doctype html><meta name="color-scheme" content="light dark"><title>Aperçu…</title>'); w.document.close(); } } catch (_) {}
    ed.apercuEnCours = true;
    try {
      const { apercus } = await apercusCites();
      const r = await T.serveur("/articles/apercu", "POST", { ...c, ...(ed.a.id ? { id: ed.a.id } : {}), apercus });
      const u = r.url + "?v=" + Date.now();                // la page change sous la même adresse : jamais celle du cache
      if (w && !w.closed) w.location.replace(u); else open(u, nom);
    } catch (e) {
      try { if (w && w.location.href === "about:blank") w.close(); } catch (_) {}
      erreur(e);
    } finally {
      if (ed) ed.apercuEnCours = false;
    }
  }

  async function supprimer() {
    if (!confirm(`Supprimer « ${ed.a.titre} » ?${ed.a.etat === "publie" ? " Il disparaît aussi du site." : ""}`)) return;
    try {
      await T.serveur(`/articles/${ed.a.id}`, "DELETE");
      ecrireGarde(ed.a.id, null);
      ed = null;
      toast("Article supprimé.");
      location.hash = "#/articles";
    } catch (e) { erreur(e); }
  }

  window.BO_ARTICLES = {
    async vue(vue, id) {
      if (!T.redacteur()) { vue.innerHTML = `<div class="bo"><p class="muet">Réservé aux rédacteurs.</p></div>`; return; }
      if (!id) return liste(vue);
      return editeur(vue, id === "nouveau" ? null : +id);
    },
  };
})();
