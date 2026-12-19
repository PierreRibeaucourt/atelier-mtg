"""La page d'accueil de l'Atelier MTG, https://atelier-mtg.com/fr/ : la page « C'est quoi, l'Atelier MTG ? » des sites
de decks, faite pour les moteurs de recherche, avec sa recherche de cartes, ses mentions légales et sa politique de
confidentialité. Elle est indexable, son texte est déjà dans le HTML (pré-rendu par Chrome sans interface : pas besoin
de JavaScript pour le lire), avec ses données structurées, son sitemap et son robots.txt.

Le français est sous /fr/ ; la racine du domaine y renvoie (302) en attendant la version anglaise, et les anciennes
adresses françaises sans /fr/ y renvoient pour toujours (301). Les images (a-propos/) restent à la racine, pour toutes
les langues.

Les articles (actus, guides : /fr/articles/) sont écrits dans le BO de l'appli et publiés par le serveur des comptes
(outils/serveur/articles.py), avec le modèle fait ici (modele_article) : même en-tête, même pied, même interface ; il
réécrit aussi leur section sur la page d'accueil, que app.js garde telle quelle.

Hébergée chez o2switch. GitHub Actions la construit à chaque changement de l'interface ou de la version
(.github/workflows/site.yml) et la pousse sur la branche « accueil » du dépôt ; une tâche planifiée de l'hébergement
la récupère toutes les 15 minutes. L'ancienne adresse, https://pierreribeaucourt.github.io/atelier-mtg/ (GitHub
Pages), ne garde qu'une redirection, pour toujours : les Ateliers installés jusqu'à la 2.0.0 y renvoient.

    python outils/atelier/site_atelier.py <dossier>                  le domaine : fr/, a-propos/… (Chrome nécessaire)
    python outils/atelier/site_atelier.py --redirection <dossier>    l'ancienne adresse
"""
import html as html_
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [ICI, os.path.dirname(ICI)]

import partage  # noqa: E402
import recherche  # noqa: E402
from version import __version__  # noqa: E402

RACINE = partage.DOMAINE_ATELIER                                         # https://atelier-mtg.com/
SITE = partage.ACCUEIL_ATELIER                                           # https://atelier-mtg.com/fr/
DOMAINE = urllib.parse.urlsplit(RACINE).hostname
DEPOT = "https://github.com/PierreRibeaucourt/atelier-mtg"
CAPTURES = RACINE + "a-propos/"                                          # comme CAPTURES_ATELIER dans app.js
# d'où viennent les captures : « Partage Atelier/a-propos/ » de l'auteur, publié avec son site de decks (pas dans le
# dépôt) ; copiées sur le domaine à chaque construction
SOURCE_CAPTURES = "https://pierreribeaucourt.github.io/decks/a-propos/"
CONTACT = "contact@" + DOMAINE                                           # renvoyée vers l'auteur par l'hébergement
MAJ_LEGAL = "15 novembre 2026"                                           # date des textes légaux : à changer avec eux
FAN_CONTENT = "https://company.wizards.com/en/legal/fancontentpolicy"
# l'onglet « Installeur » ouvert dans le HTML, comme pour la plupart des visiteurs
# la recherche de cartes (recherche/) : le moteur de l'appli du téléphone (static/telephone/cartes.js, copié ici) et sa
# base, publiée sur le site de l'appli (base_telephone.py) ; le navigateur du visiteur la télécharge de là
APPLI = "https://atelier-mtg.com/mes-decks/"           # l'appli en ligne, avec un compte (telephone_site.py, branche accueil)
APPLI_CHEMIN = "/mes-decks/"
# une seule adresse d'accueil : connecté, la page d'accueil est son accueil à lui, celui de l'appli, avant tout affichage
# (l'appli y remet l'adresse de la page d'accueil : app.js › adresseDeRoute). La présentation reste à « ?presentation »
# (le lien « C'est quoi, l'Atelier MTG ? ») et à ses ancres (#installation, #module-claude)
ACCUEIL_CONNECTE = ('<script>try { const c = JSON.parse(localStorage.getItem("atelier-compte") || "null"); '
                    'if (c && c.jeton && !location.hash && !/[?&]presentation(&|=|$)/.test(location.search)) '
                    f'location.replace("{APPLI_CHEMIN}"); }} catch (e) {{}}</script>')
# les écrans de l'appli (app.js › ECRANS_APPLI_ROUTE, serveur/pages.py) : la page introuvable d'un deck privé, ouverte
# dans un nouvel onglet depuis l'appli (Ctrl+clic), renvoie son propriétaire vers l'appli avec sa route
ECRANS_APPLI = "deck|recherche|options|collection|classeur|proxies|compte|deconnexion|slug|a-propos|module|articles|accueil"
ARTICLES = "/fr/articles/"                              # actus et guides : écrits par le serveur des comptes
AUTEUR = {"@id": RACINE + "#auteur", "name": "PierreRibeaucourt", "url": "https://github.com/PierreRibeaucourt"}
BASE_CARTES = "https://app.atelier-mtg.com/base/"      # la base de cartes, toujours publiée avec l'ancienne adresse de l'appli
SOURCE_MOTEUR = os.path.join(partage.STATIQUE, "telephone", "cartes.js")
MOTEUR = "cartes.js?v=" + partage._version(SOURCE_MOTEUR)                 # dans recherche/
TITRE_RECHERCHE = "Recherche avancée de cartes Magic en français | Atelier MTG"
DESCRIPTION_RECHERCHE = ("Cherchez parmi toutes les cartes Magic, en français : couleur, type, fonction (ramp, pioche, "
                         "removal…), édition et prix Cardmarket. Gratuit, sans compte.")
UA_WINDOWS = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 "
              "Safari/537.36")


def donnees(captures):
    """window.PARTAGE de la page : celle d'à propos, sans decks ni auteur ; la barre ramène à l'accueil ; captures : où
    sont ses images ; le champ du haut cherche dans la base de cartes, avec le moteur de recherche/."""
    return dict(page=partage.A_PROPOS, accueil="./", titre_accueil="Atelier MTG", auteur=None, atelier=DEPOT,
                captures=captures, recherche="recherche/", base=BASE_CARTES, moteur="recherche/" + MOTEUR,
                reglages={"budget": 0},
                api={"/api/decks": [], "/api/corbeille": [], "/api/noms-cartes": dict(noms=[], communs=[]),
                     "/api/recherche/fonctions": recherche.fonctions()})


def donnees_recherche():
    """window.PARTAGE de recherche/ : la recherche de cartes, sans deck."""
    return dict(page="recherche", accueil="../", titre_accueil="Atelier MTG", auteur=None, atelier=DEPOT,
                captures="../../a-propos/", base=BASE_CARTES, moteur=MOTEUR,
                reglages={"budget": 0},
                api={"/api/decks": [], "/api/corbeille": [], "/api/noms-cartes": dict(noms=[], communs=[]),
                     "/api/recherche/fonctions": recherche.fonctions()})


def donnees_article():
    """window.PARTAGE des articles et de leur liste (modele_article), complété par le serveur : adresses depuis la racine
    du site, une page à n'importe quelle profondeur."""
    return dict(page="article", accueil="/fr/", titre_accueil="Atelier MTG", auteur=None, atelier=DEPOT, captures="/a-propos/",
                recherche="/fr/recherche/", base=BASE_CARTES, moteur="/fr/recherche/" + MOTEUR, reglages={"budget": 0},
                version=__version__,
                api={"/api/decks": [], "/api/corbeille": [], "/api/noms-cartes": dict(noms=[], communs=[]),
                     "/api/recherche/fonctions": recherche.fonctions()})


def fil_recherche():
    d = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Atelier MTG", "item": SITE},
        {"@type": "ListItem", "position": 2, "name": "Recherche avancée", "item": SITE + "recherche/"}]}
    js = json.dumps(d, ensure_ascii=False, indent=2).replace("</", "<\\/")
    return f'<script type="application/ld+json">\n{js}\n  </script>'


MAGIC = {"@type": "Thing", "name": "Magic: The Gathering",
         "sameAs": ["https://fr.wikipedia.org/wiki/Magic_:_L%27Assembl%C3%A9e", "https://en.wikipedia.org/wiki/Magic:_The_Gathering"]}


def _texte(h):
    """Le texte d'un morceau de HTML pré-rendu, sur une ligne."""
    h = re.sub(r"</?(?:p|li|ul|ol|br)\b[^>]*>", " ", h)
    t = html_.unescape(re.sub(r"<[^>]+>", "", h)).replace(" ", " ").replace(" ", " ")
    return re.sub(r"\s+", " ", t).strip()


def faq(rendu):
    """Les questions fréquentes de la page pré-rendue (app.js › FAQ_ATELIER), pour FAQPage."""
    qr = re.findall(r'<details class="ap-faq"><summary>(.*?)</summary>\s*<div class="ap-faq-rep">(.*?)</div></details>', rendu, re.S)
    if len(qr) < 5:
        raise SystemExit("Questions fréquentes introuvables dans la page pré-rendue.")
    return [{"@type": "Question", "name": _texte(q), "acceptedAnswer": {"@type": "Answer", "text": _texte(r)}} for q, r in qr]


def donnees_structurees(rendu=""):
    """Le site (son nom dans les résultats de Google), la page, l'application et son auteur ; avec rendu (la page
    pré-rendue), ses questions fréquentes."""
    auteur = {"@type": "Person", **AUTEUR}
    graphe = [
        {"@type": "WebSite", "@id": RACINE + "#site", "name": "Atelier MTG", "alternateName": "L'Atelier MTG", "url": RACINE,
         "inLanguage": "fr", "publisher": {"@id": auteur["@id"]}},
        {"@type": "WebPage", "@id": SITE + "#page", "url": SITE, "name": partage.TITRE_ATELIER,
         "description": partage.DESCRIPTION_ATELIER, "inLanguage": "fr", "isPartOf": {"@id": RACINE + "#site"},
         "about": {"@id": RACINE + "#application"}, "primaryImageOfPage": partage.IMAGE_ATELIER},
        {"@type": "SoftwareApplication", "@id": RACINE + "#application",
         "name": "Atelier MTG",
         "alternateName": "L'Atelier MTG",
         "description": partage.DESCRIPTION_ATELIER,
         "url": SITE,
         "inLanguage": "fr",
         "applicationCategory": "UtilitiesApplication",
         "applicationSubCategory": "Deck builder Magic: The Gathering (Commander)",
         "about": MAGIC,
         "operatingSystem": "Windows 10, Windows 11, Android, iOS, macOS, Linux",
         "softwareVersion": __version__,
         "downloadUrl": f"{DEPOT}/releases/latest/download/Atelier-MTG-Windows.exe",
         "isAccessibleForFree": True,
         "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"},
         "license": f"{DEPOT}/blob/main/LICENSE",
         "image": partage.IMAGE_ATELIER,
         "screenshot": [f"{CAPTURES}{f}.webp" for f in ("decks", "suggestions", "statistiques")],
         "featureList": ["Création et import de decks Commander (Moxfield, Archidekt, MTG Arena)",
                         "Statistiques et base de mana", "Combos (Commander Spellbook, MTGPics)",
                         "Bracket estimé selon les règles officielles, Game Changers",
                         "Simulateur de parties à quatre joueurs", "Table de jeu en solo",
                         "Recherche avancée de cartes en français", "Prix Cardmarket et budget",
                         "Suggestions de cartes", "Versions et historique des decks", "Partage des decks en ligne",
                         "Compte gratuit : decks synchronisés entre navigateur, téléphone et PC",
                         "Discussion avec Claude (optionnelle)"],
         "author": {"@id": auteur["@id"]},
         "sameAs": [DEPOT]},
        auteur,
    ]
    if rendu:
        graphe.append({"@type": "FAQPage", "@id": SITE + "#faq", "isPartOf": {"@id": SITE + "#page"}, "mainEntity": faq(rendu)})
    d = {"@context": "https://schema.org", "@graph": graphe}
    js = json.dumps(d, ensure_ascii=False, indent=2).replace("</", "<\\/")
    return f'<script type="application/ld+json">\n{js}\n  </script>'


def chrome():
    candidats = [os.environ.get("CHROME")] + [shutil.which(n) for n in ("google-chrome", "chromium", "chromium-browser",
                                                                        "chrome")]
    candidats += [os.path.join(os.environ[v], "Google", "Chrome", "Application", "chrome.exe")
                  for v in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA") if os.environ.get(v)]
    for c in candidats:
        if c and os.path.isfile(c):
            return c
    raise SystemExit("Chrome introuvable (variable CHROME : son chemin) : la page ne peut pas être pré-rendue.")


def pre_rendre(dossier, marque='id="module-claude"'):
    """Ce que dessine app.js dans la page : les moteurs de recherche le lisent sans JavaScript (inserer), et app.js le
    redessine à l'identique au chargement. Une image introuvable y est retirée : elles doivent être en ligne.
    Trois essais : Chrome sans interface rate parfois une page (Action GitHub du 2026-11-17)."""
    index = os.path.join(dossier, "index.html")
    for essai in range(3):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profil:     # à part du Chrome ouvert sur ce PC
            r = subprocess.run([chrome(), "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
                                "--no-default-browser-check", f"--user-data-dir={profil}", f"--user-agent={UA_WINDOWS}",
                                "--virtual-time-budget=15000", "--dump-dom", pathlib.Path(index).as_uri()],
                               capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        m = re.search(r'<main id="vue"[^>]*>(.*?)</main>', r.stdout, re.S)
        if m and marque in m.group(1):
            return m.group(1)
        print(f"Pré-rendu de {index} raté (essai {essai + 1}/3).\n" + r.stderr[-2000:], file=sys.stderr)
        time.sleep(5)
    raise SystemExit("Pré-rendu impossible : Chrome n'a pas dessiné la page.")


def inserer(dossier, rendu, installation="#installation", classe="vue vue-pleine"):
    """Le pré-rendu dans la page ; en haut, le champ « Rechercher une carte… » (app.js › BASE_WEB) et, à droite, à la
    place de « Demander à Claude » (son panneau n'est qu'une vitrine ici) : « Connexion » et « Créer un compte », les
    titres des deux écrans de l'appli (un seul nom par action, partout ; rien à télécharger : le module Claude ne se
    propose que dans l'appli) ; connecté (classe « connecte », partage.TETE_COMPTE), « Mes decks » et le rond du
    compte, avec son menu (app.js › menuCompte)."""
    index = os.path.join(dossier, "index.html")
    with open(index, encoding="utf-8") as f:
        html = f.read()
    vide = '<main id="vue" class="vue"></main>'
    chat = re.search(r'<button id="btn-chat".*?</button>', html)
    if vide not in html or not chat:
        raise SystemExit("static/index.html a changé : pré-rendu impossible.")
    creer = (f'<a href="{APPLI}#connexion" id="btn-connexion" class="btn btn-discret hors-compte" data-ico="compte" '
             f'aria-label="Connexion"><span class="txt">Connexion</span></a>\n      '
             f'<a href="{APPLI}#inscription" id="btn-creer" class="btn btn-accent hors-compte" data-ico="plus">Créer un compte</a>\n      '
             f'<a href="{APPLI}#/" id="btn-mes-decks" class="btn btn-accent en-compte" data-ico="cartes">Mes decks</a>\n      '
             f'<button id="btn-compte" class="btn btn-compte en-compte" data-ico="compte" aria-label="Mon compte"></button>')
    rch = re.search(r'<a href="#/recherche" id="lien-recherche".*?</a>', html)
    if not rch:
        raise SystemExit("static/index.html a changé : lien de la recherche introuvable.")
    articles = (f'\n    <a href="{ARTICLES}" id="lien-articles" class="btn btn-discret lien-recherche" data-ico="journal" '
                f'aria-label="Articles"><span>Articles</span></a>')
    html = (html.replace(vide, f'<main id="vue" class="{classe}">{rendu}</main>').replace(chat.group(0), creer)
            .replace(rch.group(0), rch.group(0) + articles))
    for a, b in (('class="partage"', 'class="partage site-atelier"'),                # le champ du haut : une carte
                 ('placeholder="Chercher une carte ou un deck…"', 'placeholder="Rechercher une carte…"'),
                 ('aria-label="Chercher une carte ou un deck"', 'aria-label="Rechercher une carte"')):
        if html.count(a) != 1:
            raise SystemExit(f"static/index.html a changé : {a} introuvable.")
        html = html.replace(a, b)
    partage._ecrire(index, html)


def modele_article(fr):
    """fr/modeles/article.html et article.json : ce dont le serveur des comptes (serveur/articles.py) fait la page d'un
    article et leur liste. La page d'accueil sans son contenu : même en-tête (avec « Articles »), même pied, même
    interface (/fr/app.js, /fr/style.css) ; @@TITRE@@, @@TITRE_OG@@ (sans « | Atelier MTG »), @@DESCRIPTION@@, @@URL@@,
    @@V@@ (donnees.js de la page),
    <!--ARTICLE-TETE--> et <!--ARTICLE-CORPS--> y sont remplacés."""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as d:
        partage._page(d, donnees_article(), dict(titre="@@TITRE@@", description="@@DESCRIPTION@@", url="@@URL@@", image=None,
                                                  indexer=True, tete=["<!--ARTICLE-TETE-->"]))
        inserer(d, "<!--ARTICLE-CORPS-->")
        with open(os.path.join(d, "index.html"), encoding="utf-8") as f:
            html = f.read()
    v = {x: partage._version(os.path.join(partage.STATIQUE, x)) for x in ("app.js", "style.css")}
    for a, b in (('<meta property="og:type" content="website">', '<meta property="og:type" content="article">'),
                 ('<meta property="og:title" content="@@TITRE@@">', '<meta property="og:title" content="@@TITRE_OG@@">'),
                 (f'href="style.css?v={v["style.css"]}"', f'href="/fr/style.css?v={v["style.css"]}"'),
                 (f'src="app.js?v={v["app.js"]}"', f'src="/fr/app.js?v={v["app.js"]}"')):
        if html.count(a) != 1:
            raise SystemExit(f"Modèle des articles : {a} introuvable.")
        html = html.replace(a, b)
    html, n = re.subn(r'src="donnees\.js\?v=[0-9a-f]+"', 'src="donnees.js?v=@@V@@"', html)
    if n != 1:
        raise SystemExit("Modèle des articles : donnees.js introuvable.")
    os.makedirs(os.path.join(fr, "modeles"), exist_ok=True)
    partage._ecrire(os.path.join(fr, "modeles", "article.html"), html)
    # l'image de partage du site (partage._page : JPEG 1200 × 630), celle des articles qui n'en ont pas
    site = dict(accueil="/fr/", appli=APPLI_CHEMIN, site=RACINE + "#site", auteur=AUTEUR, image=partage.IMAGE_ATELIER,
                image_type="image/jpeg", image_largeur=1200, image_hauteur=630,
                alt=partage.ALT_ATELIER, titre_liste="Actus et guides Magic Commander | Atelier MTG",
                description_liste=("Actualités et guides Magic: The Gathering pour le format Commander : brackets, Game "
                                   "Changers, construction de deck, base de mana…"))
    partage._ecrire(os.path.join(fr, "modeles", "article.json"),
                    json.dumps(dict(partage=donnees_article(), site=site), ensure_ascii=False, indent=1))


def captures(dossier, rendu, chemin="../a-propos/"):
    """Les images de la page (captures, image de partage) copiées dans dossier/a-propos/ (la racine du domaine) ; rendu,
    pré-rendu avec les images de la source, les reprend de là (chemin : depuis la page)."""
    noms = set(re.findall(re.escape(SOURCE_CAPTURES) + r"([\w-]+\.(?:webp|jpg))", rendu))
    if len(noms) < 3:
        raise SystemExit(f"Captures introuvables dans la page pré-rendue ({SOURCE_CAPTURES}).")
    noms.add(partage.IMAGE_ATELIER.rsplit("/", 1)[1])
    d = os.path.join(dossier, "a-propos")
    os.makedirs(d, exist_ok=True)
    for nom in sorted(noms):
        req = urllib.request.Request(SOURCE_CAPTURES + nom, headers={"User-Agent": "atelier-mtg"})
        for essai in range(3):                                                 # trois essais, comme le pré-rendu
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    contenu = r.read()
                break
            except OSError as e:
                if essai == 2:
                    raise SystemExit(f"Capture introuvable : {SOURCE_CAPTURES + nom} ({e})")
                time.sleep(5)
        with open(os.path.join(d, nom), "wb") as f:
            f.write(contenu)
    return rendu.replace(SOURCE_CAPTURES, chemin)


# ---------------------------------------------------------------------------------------------------- pages légales

def _lien(url, texte=None):
    return f'<a href="{url}">{texte or html_.escape(url.split("//", 1)[-1].rstrip("/"))}</a>'


def _pied():
    """Le pied de la page d'accueil, comme piedPartage() dans app.js."""
    return f"""<footer class="pied-partage">
    <nav><a href="../">C'est quoi, l'Atelier MTG ?</a><a href="{DEPOT}" target="_blank" rel="noopener">Code source sur GitHub</a>
      <a href="{DEPOT}/blob/main/LICENSE" target="_blank" rel="noopener">Licence MIT</a>
      <a href="../mentions-legales/">Mentions légales</a><a href="../confidentialite/">Confidentialité</a></nav>
    <p lang="en">L'Atelier MTG is unofficial Fan Content permitted under the <a href="{FAN_CONTENT}" target="_blank" rel="noopener">Fan Content Policy</a>. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.</p>
    <p>Données des cartes : Scryfall.</p>
  </footer>"""


def page_legale(dossier, chemin, titre, description, corps):
    """dossier/chemin/index.html : une page de texte, sans JavaScript, à l'image de la page d'accueil."""
    with open(os.path.join(partage.STATIQUE, "index.html"), encoding="utf-8") as f:
        icone = re.search(r'<link rel="icon"[^>]*>', f.read()).group(0)
    v = partage._version(os.path.join(dossier, "style.css"))
    partage._ecrire(os.path.join(dossier, chemin, "index.html"), f"""<!doctype html>
<html lang="fr" class="partage">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{titre} · Atelier MTG</title>
  <meta name="description" content="{html_.escape(description)}">
  <link rel="canonical" href="{SITE}{chemin}/">
  {icone}
  <link rel="stylesheet" href="../style.css?v={v}">
  <script>try {{ const t = localStorage.getItem("theme"); if (t) document.documentElement.dataset.theme = t; }} catch (e) {{}}</script>
</head>
<body>
  <header class="barre"><a href="../" class="logo">Atelier MTG</a></header>
  <div class="cadre">
    <main class="vue vue-pleine"><article class="a-propos legal">
      <h1>{titre}</h1>
      <p class="legal-date">Mise à jour le {MAJ_LEGAL}</p>
{corps}
    </article></main>
  </div>
  {_pied()}
</body>
</html>
""")


def introuvable(dossier):
    """fr/introuvable.html : la page des adresses inconnues (.htaccess › ErrorDocument 404). L'adresse d'un deck qui n'a
    pas de page (privé, ou pas encore publié), ouverte par son propriétaire connecté : l'appli l'ouvre (#/slug/…)."""
    with open(os.path.join(partage.STATIQUE, "index.html"), encoding="utf-8") as f:
        icone = re.search(r'<link rel="icon"[^>]*>', f.read()).group(0)
    v = partage._version(os.path.join(dossier, "style.css"))
    partage._ecrire(os.path.join(dossier, "introuvable.html"), f"""<!doctype html>
<html lang="fr" class="partage">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page introuvable · Atelier MTG</title>
  <meta name="robots" content="noindex">
  {icone}
  <link rel="stylesheet" href="/fr/style.css?v={v}">
  <script>try {{ const t = localStorage.getItem("theme"); if (t) document.documentElement.dataset.theme = t; }} catch (e) {{}}</script>
  <script>try {{ const c = JSON.parse(localStorage.getItem("atelier-compte") || "null"), m = location.pathname.match(/^\\/decks\\/([^/]+)\\/(?:([^/]+)\\/?)?$/);
    if (c && c.jeton && m && c.pseudo === m[1]) {{ const h = location.hash.replace(/^#\\/?/, "");
      location.replace("{APPLI_CHEMIN}" + (/^({ECRANS_APPLI})([/?]|$)/.test(h) ? "#/" + h : m[2] && location.hash !== "#/" ? "#/slug/" + m[2] + (h ? "/" + h : "") : "#/")); }} }} catch (e) {{}}</script>
</head>
<body>
  <header class="barre"><a href="/fr/" class="logo">Atelier MTG</a></header>
  <div class="cadre">
    <main class="vue vue-pleine"><article class="a-propos legal">
      <h1>Page introuvable</h1>
      <p>Cette page n'existe pas, ou ce deck est privé.</p>
      <p><a href="/fr/">L'Atelier MTG</a></p>
    </article></main>
  </div>
</body>
</html>
""")


def mentions_legales(dossier):
    contact = _lien(f"mailto:{CONTACT}", CONTACT)
    page_legale(dossier, "mentions-legales", "Mentions légales",
                "Qui édite et qui héberge l'Atelier MTG, contenu de fan non officiel de Magic: The Gathering.", f"""
      <h2>Éditeur</h2>
      <p>Ce site et l'Atelier MTG sont édités par <strong>Pierre Ribeaucourt</strong>, à titre personnel, qui en est
        aussi le directeur de la publication.</p>
      <p>Pour écrire : {contact}</p>

      <h2>Hébergement</h2>
      <ul>
        <li><strong>Ce site</strong> ({DOMAINE}), <strong>l'appli</strong> ({DOMAINE}/mes-decks/) et <strong>les comptes</strong>
          (api.{DOMAINE}) : o2switch, SAS au capital
          de 100 000 €, Chemin des Pardiaux, 63000 Clermont-Ferrand, France · RCS Clermont-Ferrand 510 909 807 ·
          04 44 44 60 40 · {_lien("https://www.o2switch.fr/")}</li>
        <li><strong>La base des cartes de l'appli</strong> (app.atelier-mtg.com) et <strong>le code source</strong> : GitHub, Inc.,
          88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis · {_lien("https://github.com/")}</li>
        <li><strong>Le relais de l'appli</strong> (relais.atelier-mtg.workers.dev) : Cloudflare, Inc.,
          101 Townsend Street, San Francisco, CA 94107, États-Unis · {_lien("https://www.cloudflare.com/")}</li>
      </ul>

      <h2>Pages des decks</h2>
      <p>Les pages publiées sous {DOMAINE}/decks/ sont celles des decks publics ou non répertoriés de leurs auteurs, sous
        leur pseudo. Pour signaler un contenu qui n'a rien à y faire, écrivez à {contact} en donnant l'adresse de la
        page : elle sera retirée si elle enfreint la loi ou les droits d'autrui.</p>

      <h2>Magic: The Gathering</h2>
      <p>L'Atelier MTG est un contenu de fan non officiel, permis par la {_lien(FAN_CONTENT, "Fan Content Policy")} de
        Wizards of the Coast. Il n'est ni approuvé ni soutenu par Wizards. Magic: The Gathering, les noms, les textes
        et les illustrations des cartes et les symboles de mana appartiennent à Wizards of the Coast LLC.</p>
      <p lang="en">L'Atelier MTG is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed
        by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.</p>

      <h2>Données des cartes</h2>
      <p>Les données des cartes, leurs prix Cardmarket et leurs images viennent de {_lien("https://scryfall.com/", "Scryfall")} ;
        les combos, de {_lien("https://commanderspellbook.com/", "Commander Spellbook")} et de MTGPics. L'Atelier MTG
        n'est lié à aucun de ces services.</p>

      <h2>Code source</h2>
      <p>L'Atelier MTG est un logiciel libre, sous {_lien(DEPOT + "/blob/main/LICENSE", "licence MIT")} : son code est
        {_lien(DEPOT, "sur GitHub")}.</p>""")


def confidentialite(dossier):
    contact = _lien(f"mailto:{CONTACT}", CONTACT)
    page_legale(dossier, "confidentialite", "Confidentialité",
                "Ce que l'Atelier MTG garde sur vous (votre adresse e-mail et vos decks, si vous créez un compte), où, "
                "combien de temps, et vos droits.", f"""
      <p class="legal-bref">En bref : sans compte, l'Atelier ne garde rien sur vous. Avec un compte, il garde votre adresse
        e-mail et vos decks, en France, pour vous les rendre sur tous vos appareils. Rien d'autre, et rien n'est vendu ni
        partagé. Vous pouvez tout exporter ou tout supprimer à tout moment.</p>

      <h2>Responsable</h2>
      <p>Pierre Ribeaucourt, éditeur de l'Atelier MTG (voir les {_lien("../mentions-legales/", "mentions légales")}) :
        {contact}.</p>

      <h2>Le compte</h2>
      <p>Le compte garde vos decks et les synchronise entre vos appareils. Pour cela, il conserve :</p>
      <ul>
        <li><strong>votre adresse e-mail</strong>, pour vous envoyer le code de connexion, et rien d'autre : ni lettre
          d'information, ni publicité ;</li>
        <li><strong>vos decks</strong> et ce qui les accompagne : listes, historique, versions, achats, collection (vos classeurs), réglages
          des cartes, rapports de simulation, et les discussions avec Claude que le module Claude y envoie ;</li>
        <li><strong>votre pseudo</strong>, choisi à l'inscription : il est dans l'adresse des pages de vos decks ;</li>
        <li><strong>vos appareils connectés</strong> : un nom (« iPhone · Safari », « PC · … »), la date de connexion et
          celle de la dernière visite, pour que vous puissiez les voir et les déconnecter ;</li>
        <li><strong>pour la sécurité</strong> : le code de connexion, gardé sous une forme illisible et valable 15 minutes,
          et pendant 24 heures
          l'adresse IP qui a demandé un code, pour limiter les abus.</li>
      </ul>
      <p>Les combos de MTGPics sont communes à tous les joueurs : le serveur lit lui-même sur MTGPics celles des cartes
        de vos decks, avec les seuls noms des cartes, et les garde pour tout le monde. Pendant 24 heures, il retient quel
        compte a fait lire une carte nouvelle, pour limiter les abus.</p>
      <p>Base légale : l'exécution du service que vous demandez en créant le compte (RGPD, article 6.1.b).</p>
      <p>Ces données sont hébergées en France par o2switch, et les e-mails partent de ses serveurs. Elles ne sont ni
        vendues, ni louées, ni partagées. L'éditeur n'y accède que pour faire fonctionner le service ou pour répondre à
        votre demande.</p>
      <p>Elles sont gardées tant que le compte existe. « Supprimer mon compte », dans les options, efface tout aussitôt :
        adresse, decks et appareils.</p>

      <h2>Ce site</h2>
      <p>{DOMAINE} ne dépose aucun cookie et ne mesure pas son audience. Si vous changez le thème (clair ou sombre),
        votre choix est gardé dans votre navigateur, sans être envoyé nulle part. Connecté à l'appli, la page lit aussi
        votre connexion gardée par le navigateur, pour afficher « Mes decks ».</p>
      <p>Comme tout hébergeur, o2switch tient des journaux techniques (adresse IP, date, page demandée, navigateur)
        pour la sécurité et le bon fonctionnement de ses serveurs. L'éditeur ne s'en sert pas.</p>

      <h2>L'appli en ligne</h2>
      <p>L'appli ({DOMAINE}/mes-decks/) garde une copie de vos decks dans le stockage de votre navigateur, pour marcher
        sans réseau, avec la clé de votre connexion et la base des cartes. Rien de tout cela ne sert à vous suivre, et
        « Se déconnecter » efface vos decks et la clé. Sur un PC où le module Claude est relié au même compte, l'appli lui
        parle directement, sur ce PC, pour Claude, les synergies et les combos. Elle interroge Scryfall pour les cartes, et
        Commander Spellbook par un petit relais (Cloudflare) qui transmet les demandes sans rien garder. Pour simuler des
        parties, elle télécharge une fois le langage Python, adapté au navigateur (Pyodide), depuis jsDelivr. La base des
        cartes vient de GitHub Pages, qui tient ses propres journaux techniques.</p>

      <h2>Le module Claude</h2>
      <p>Facultatif, le module Claude s'installe sur votre PC Windows. Il y garde une copie de vos decks, de votre collection
        et de vos réglages, synchronisée avec votre compte. Pour fonctionner, il interroge :</p>
      <ul>
        <li><strong>Scryfall</strong>, pour les données, les prix et les images des cartes ;</li>
        <li><strong>Commander Spellbook</strong>, avec la liste des cartes d'un deck, pour trouver ses combos et estimer
          son bracket ;</li>
        <li><strong>MTGPics</strong>, avec des noms de cartes, pour d'autres combos (connecté au compte, il les prend
          d'abord dans la base commune du serveur) ;</li>
        <li><strong>GitHub</strong>, pour savoir s'il existe une nouvelle version.</li>
      </ul>
      <p>La discussion et les synergies passent par <strong>Claude Code</strong>, installé sur votre PC avec votre propre
        compte Anthropic : vos messages et les decks dont vous parlez sont alors envoyés à Anthropic, selon ses
        conditions. Rien ne part si vous ne vous en servez pas.</p>

      <h2>Le partage</h2>
      <p>Chaque deck a sa page, sous {DOMAINE}/decks/ avec votre pseudo : la liste, les statistiques, les combos et les
        tests du deck. Public, elle est trouvable par les moteurs de recherche ; non répertorié, seulement par son lien ;
        privé, elle n'existe pas. Ni votre adresse e-mail, ni votre collection, ni vos achats, ni vos discussions avec
        Claude n'y figurent. Rendre un deck privé retire sa page, et « Supprimer mon compte » retire toutes vos pages.</p>

      <h2>Vos droits</h2>
      <p>À tout moment, depuis les options du compte : « Exporter mes données » vous les donne dans un fichier, et
        « Supprimer mon compte » les efface. Pour les corriger, vous opposer à leur traitement ou poser une question,
        écrivez à {contact} : réponse sous un mois.</p>
      <p>Pour les données tenues par les services cités plus haut, adressez-vous à eux :
        {_lien("https://scryfall.com/docs/privacy", "Scryfall")},
        {_lien("https://commanderspellbook.com/", "Commander Spellbook")},
        {_lien("https://docs.github.com/fr/site-policy/privacy-policies/github-general-privacy-statement", "GitHub")},
        {_lien("https://www.cloudflare.com/privacypolicy/", "Cloudflare")}, {_lien("https://www.jsdelivr.com/terms/privacy-policy-jsdelivr-net", "jsDelivr")},
        {_lien("https://www.anthropic.com/legal/privacy", "Anthropic")}, {_lien("https://www.o2switch.fr/", "o2switch")}.
        Vous pouvez aussi adresser une réclamation à la {_lien("https://www.cnil.fr/", "CNIL")}.</p>
      <p>Aujourd'hui, ni ce site ni l'appli n'affichent de publicité ni ne mesurent leur audience. Si cela changeait,
        cette page le dirait avant.</p>""")


# ----------------------------------------------------------------------------------------------- fichiers du domaine

def sitemap(dossier):
    """Le plan du site : ses pages. Le serveur des comptes y ajoute les articles publiés (articles.py › ecrire_plan_racine)."""
    jour = time.strftime("%Y-%m-%d", time.gmtime())
    urls = "\n".join(f"  <url><loc>{SITE}{p}</loc><lastmod>{jour}</lastmod></url>"
                     for p in ("", "recherche/", "mentions-legales/", "confidentialite/"))
    partage._ecrire(os.path.join(dossier, "sitemap.xml"), f"""<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
{urls}
</urlset>
""")


def robots(dossier):
    partage._ecrire(os.path.join(dossier, "robots.txt"), f"User-agent: *\nAllow: /\nDisallow: /fr/modeles/\n\n"
                    f"Sitemap: {RACINE}sitemap.xml\nSitemap: {RACINE}decks/sitemap.xml\n")


def htaccess(dossier):
    """Apache d'o2switch : tout en https://atelier-mtg.com/ (sans www), sauf .well-known (le certificat s'y vérifie) ; la
    racine vers /fr/ (302, provisoire : l'anglais y viendra), les anciennes adresses françaises vers /fr/ (301) ; pas de
    liste des fichiers ; app.js et style.css (adresses à ?v=) gardés longtemps, la page jamais."""
    hote = re.escape(DOMAINE)
    partage._ecrire(os.path.join(dossier, ".htaccess"), f"""# Page d'accueil de l'Atelier MTG, publiée par outils/atelier/site_atelier.py : ne pas modifier ici
Options -Indexes
RewriteEngine On
RewriteCond %{{REQUEST_URI}} !^/\\.well-known/
RewriteCond %{{HTTPS}} off [OR]
RewriteCond %{{HTTP_HOST}} !^{hote}$ [NC]
RewriteRule ^ https://{DOMAINE}%{{REQUEST_URI}} [L,R=301]
# la page d'accueil est en français, sous /fr/ ; la racine y renvoie en attendant la version anglaise
RewriteRule ^$ /fr/ [R=302,L]
# les adresses françaises d'avant /fr/
RewriteRule ^(recherche|mentions-legales|confidentialite)(?:/(.*))?$ /fr/$1/$2 [R=301,L]
# une adresse inconnue ; celle d'un deck privé, ouverte par son propriétaire, l'emmène dans l'appli (introuvable())
ErrorDocument 404 /fr/introuvable.html
# l'appli (mes-decks/, telephone_site.py) : son manifeste, et son service worker toujours relu
AddType application/manifest+json .webmanifest
<IfModule mod_headers.c>
  <Files "sw.js">
    Header set Cache-Control "no-cache"
  </Files>
</IfModule>

<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/html "access plus 0 seconds"
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType text/javascript "access plus 1 year"
  ExpiresByType image/webp "access plus 1 month"
  ExpiresByType image/jpeg "access plus 1 month"
</IfModule>
""")


ICONE_INCRUSTEE = re.compile(r'<link rel="icon" href="data:image/svg\+xml,([^"]*)">')
ICONES_SITE = ('<link rel="icon" href="/favicon.ico" sizes="48x48">\n'
               '  <link rel="icon" href="/favicon.svg" type="image/svg+xml">')


def favicons(dossier):
    """Le chaudron en vrais fichiers à la racine du domaine (favicon.svg, favicon.ico en 16, 32 et 48 px), et chaque page
    y renvoie : Google ne prend pas l'icône incrustée de static/index.html (data:), qui suffit à l'Atelier du PC ; il
    lui faut une adresse, en SVG ou en carré d'un multiple de 48 px. À appeler une fois toutes les pages écrites."""
    from PIL import Image  # noqa: F401  (Pillow : _chaudron)
    from image_partage import _chaudron
    with open(os.path.join(partage.STATIQUE, "index.html"), encoding="utf-8") as f:
        svg = urllib.parse.unquote(ICONE_INCRUSTEE.search(f.read()).group(1))
    partage._ecrire(os.path.join(dossier, "favicon.svg"), svg + "\n")
    tailles = (16, 32, 48)
    _chaudron(48).save(os.path.join(dossier, "favicon.ico"), sizes=[(t, t) for t in tailles],
                       append_images=[_chaudron(t) for t in tailles[:-1]])
    n = 0
    for racine, _, fichiers in os.walk(dossier):
        for nom in fichiers:
            if nom.endswith(".html"):
                p = os.path.join(racine, nom)
                with open(p, encoding="utf-8") as f:
                    html = f.read()
                html, k = ICONE_INCRUSTEE.subn(ICONES_SITE, html)
                if k:
                    partage._ecrire(p, html)
                    n += 1
    if not n:
        raise SystemExit("Favicon : aucune page à relier aux fichiers.")


def page_recherche(dossier):
    """recherche/ : la recherche de cartes, pré-rendue (le formulaire) ; les résultats viennent de la base de cartes,
    téléchargée par le navigateur du visiteur."""
    d = os.path.join(dossier, "recherche")                            # dossier : fr/
    entete = dict(titre=TITRE_RECHERCHE, description=DESCRIPTION_RECHERCHE, url=SITE + "recherche/",
                  image=partage.IMAGE_ATELIER, alt=partage.ALT_ATELIER, indexer=True, tete=[fil_recherche()])
    partage._page(d, donnees_recherche(), entete)
    inserer(d, pre_rendre(d, 'id="moteur"'), installation="../#installation", classe="vue vue-large")


def construire(dossier):
    """dossier : la racine du domaine ; les pages françaises dans fr/, les images dans a-propos/."""
    fr = os.path.join(dossier, "fr")
    os.makedirs(os.path.join(fr, "recherche"), exist_ok=True)                   # le moteur de la recherche, pour les deux pages
    shutil.copyfile(SOURCE_MOTEUR, os.path.join(fr, "recherche", "cartes.js"))
    entete = dict(titre=partage.TITRE_ATELIER, description=partage.DESCRIPTION_ATELIER, url=SITE,
                  image=partage.IMAGE_ATELIER, alt=partage.ALT_ATELIER, indexer=True, tete=[donnees_structurees()])
    partage._page(fr, donnees(SOURCE_CAPTURES), entete)             # pré-rendue avec les captures de la source…
    rendu = captures(dossier, pre_rendre(fr))
    entete["tete"] = [ACCUEIL_CONNECTE, donnees_structurees(rendu)]  # avec les questions fréquentes
    partage._page(fr, donnees("../a-propos/"), entete)              # … publiée avec sa copie
    inserer(fr, rendu)
    # les pages publiques des decks (outils/serveur/pages.py) : leurs modèles, et la table de jeu à côté de app.js
    os.makedirs(os.path.join(fr, "modeles"), exist_ok=True)
    for f in ("index.html", "jouer.html"):
        shutil.copyfile(os.path.join(partage.STATIQUE, f), os.path.join(fr, "modeles", f))
    for f in ("jouer.js", "jouer.css"):
        shutil.copyfile(os.path.join(partage.STATIQUE, f), os.path.join(fr, f))
    modele_article(fr)
    page_recherche(fr)
    mentions_legales(fr)
    confidentialite(fr)
    introuvable(fr)
    partage._ecrire(os.path.join(dossier, "index.html"), partage.redirection(SITE))     # sans .htaccess : le navigateur
    favicons(dossier)
    sitemap(dossier)
    robots(dossier)
    htaccess(dossier)


def redirection(dossier):
    """L'ancienne adresse (GitHub Pages) : la page et toute autre adresse (404.html) renvoient vers le domaine."""
    os.makedirs(dossier, exist_ok=True)
    for f in ("index.html", "404.html"):
        partage._ecrire(os.path.join(dossier, f), partage.redirection(SITE))


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        raise SystemExit(__doc__)
    sys.stdout.reconfigure(encoding="utf-8")
    sortie = os.path.abspath(args[0])
    if "--redirection" in sys.argv:
        redirection(sortie)
        print(f"Redirection vers {SITE} prête :", sortie)
    else:
        construire(sortie)
        print("Page d'accueil prête :", os.path.join(sortie, "index.html"))
