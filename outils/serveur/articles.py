"""Les articles d'atelier-mtg.com (actus, guides…), https://atelier-mtg.com/fr/articles/<adresse>/.

Écrits dans le BO de l'appli (static/telephone/articles.js) par un compte rédacteur (réglage « redacteurs » : les numéros
des comptes), gardés en base par le serveur des comptes, qui écrit à chaque publication :
- <dossier>/<adresse>/index.html et donnees.js : la page de l'article, d'après les modèles fr/modeles/article.html et
  article.json (faits par site_atelier.py avec la page d'accueil : même en-tête, même pied, même interface) ;
- <dossier>/index.html et donnees.js : la liste des articles publiés ;
- leurs adresses dans le plan du site (sitemap.xml à la racine, fait par site_atelier.py avec les pages du site) ;
- la section « Actus et guides » de la page d'accueil (fr/index.html), réécrite à sa place (app.js › vueAPropos la
  garde telle quelle) ;
- les derniers articles dans la page de l'appli (mes-decks/index.html, <script id="articles-appli">) : son accueil et
  sa recherche les montrent dès le premier affichage (app.js › ARTICLES) ;
- sous chaque outil du site (fr/outils/<adresse>/, faits par site_atelier.py), les articles publiés qui le contiennent ;
et garde dans <dossier>/medias/ les images envoyées depuis le BO, dans <dossier>/apercu/ les aperçus (ecrire_apercu).

Le HTML venu du BO est nettoyé (nettoyer) : quelques balises seulement, sans style ni script. Une carte citée est un
<span class="nc" data-apercu="nom anglais">, avec son aperçu (image, nom français, prix) calculé par le BO : la page la
montre au survol comme partout dans l'Atelier.

Réglages (facultatifs) : « articles » {dossier, url, modeles, accueil, appli, plan} ; par défaut, tirés de « pages »
(interface : le dossier fr/ du site, modeles : fr/modeles/, appli : mes-decks/index.html et plan : sitemap.xml, à côté
de fr/).
"""
import hashlib
import html
import json
import os
import re
import secrets
import shutil
import struct
import time
import unicodedata
import urllib.parse
from html.parser import HTMLParser

RESERVES = {"medias", "sitemap", "index", "nouveau", "apercu", "categorie", "categories", "page", "flux", "rss", "feed"}
ADRESSE = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?")
MOIS = ("janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre",
        "décembre")
RECENTS = 3                          # sur l'accueil et sous chaque article
MEDIA_MAX = 4 * 2**20
MEDIAS = {b"\x89PNG\r\n\x1a\n": "png", b"\xff\xd8\xff": "jpg", b"GIF87a": "gif", b"GIF89a": "gif"}
SECTION = re.compile(r'<section id="articles" class="ap-articles">.*?</section>', re.S)
APPLI = re.compile(r'<script id="articles-appli">.*?</script>', re.S)
ARTICLES_APPLI = 4                   # l'accueil de l'appli en montre 4, sa recherche 3
IMAGES_CARTES = ("https://cards.scryfall.io/", "https://atelier-mtg.com/img/")    # Scryfall → notre copie (cartes.py)
APERCUS = "apercu"                   # <dossier>/apercu/<n>-<jeton>/ : les aperçus du BO (une adresse réservée)
APERCU_DUREE = 7 * 86400


class Reglages:
    def __init__(self, r, pages=None):
        r, p = r or {}, pages or {}
        interface = r.get("interface") or p.get("interface")
        if not interface:
            raise ValueError("articles : réglage « interface » (le dossier fr/ du site) manquant")
        self.interface = os.path.expanduser(interface)
        self.dossier = os.path.expanduser(r.get("dossier") or os.path.join(self.interface, "articles"))
        url = r.get("url") or p.get("interface_url", "/fr/").rstrip("/") + "/articles/"
        self.url = url.rstrip("/") + "/"                                       # https://atelier-mtg.com/fr/articles/
        self.chemin = urllib.parse.urlsplit(self.url).path                    # /fr/articles/
        self.origine = self.url[: len(self.url) - len(self.chemin)]            # https://atelier-mtg.com
        self.modeles = os.path.expanduser(r.get("modeles") or p.get("modeles") or os.path.join(self.interface, "modeles"))
        self.accueil = os.path.expanduser(r.get("accueil") or os.path.join(self.interface, "index.html"))
        self.outils = os.path.expanduser(r.get("outils") or os.path.join(self.interface, "outils"))
        racine = os.path.dirname(os.path.normpath(self.interface))
        self.appli = os.path.expanduser(r.get("appli") or os.path.join(racine, "mes-decks", "index.html"))
        self.plan = os.path.expanduser(r.get("plan") or os.path.join(racine, "sitemap.xml"))


# ---------------------------------------------------------------- outils

def adresse_valide(a):
    return bool(ADRESSE.fullmatch(a or "")) and "--" not in a and a not in RESERVES


def adresse_de(titre, prises=()):
    """« Brackets Commander : ce qui change » → brackets-commander-ce-qui-change (unique)."""
    s = unicodedata.normalize("NFD", str(titre or "")).encode("ascii", "ignore").decode().lower()
    s = base = re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:70].strip("-") or "article"
    i = 2
    while s in prises or s in RESERVES:
        s, i = f"{base}-{i}", i + 1
    return s


def date_fr(t):
    d = time.localtime(t)
    return f"{d.tm_mday}{'er' if d.tm_mday == 1 else ''} {MOIS[d.tm_mon - 1]} {d.tm_year}"


def iso(t):
    return time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime(t))


def _ecrire(chemin, contenu):
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with open(chemin + ".tmp", "wb") as f:
        f.write(contenu.encode("utf-8") if isinstance(contenu, str) else contenu)
    os.replace(chemin + ".tmp", chemin)


def _dans(cfg, *parts):
    p = os.path.normpath(os.path.join(cfg.dossier, *parts))
    if not p.startswith(os.path.normpath(cfg.dossier) + os.sep):
        raise ValueError("chemin hors du dossier des articles")
    return p


def _modele(cfg, nom):
    with open(os.path.join(cfg.modeles, nom), encoding="utf-8") as f:
        return f.read()


def media(cfg, octets):
    """Une image envoyée par le BO, gardée sous son empreinte : son adresse (chemin depuis la racine du site)."""
    if not isinstance(octets, bytes) or not 0 < len(octets) <= MEDIA_MAX:
        raise ValueError("Image trop grosse (4 Mo au plus).")
    ext = "webp" if octets[:4] == b"RIFF" and octets[8:12] == b"WEBP" else next(
        (e for m, e in MEDIAS.items() if octets.startswith(m)), None)
    if not ext:
        raise ValueError("Format d'image refusé : WebP, JPEG, PNG ou GIF.")
    nom = f"{hashlib.sha1(octets).hexdigest()[:16]}.{ext}"
    chemin = _dans(cfg, "medias", nom)
    if not os.path.exists(chemin):
        _ecrire(chemin, octets)
    return f"{cfg.chemin}medias/{nom}"


# ---------------------------------------------------------------- le HTML du BO, nettoyé

BLOCS = {"p", "h2", "h3", "ul", "ol", "li", "blockquote", "figure", "figcaption", "table", "thead", "tbody", "tr", "th",
         "td", "hr", "div"}
# les blocs interactifs (<div class="bloc" data-bloc="…">, vides) que app.js › blocsArticle dessine dans la page
BLOCS_INTERACTIFS = {"couleurs", "gabarit", "analyse", "terrains", "deck-terrains", "commandants", "bracket", "suggestions",
                     "originalite", "forces-couleurs", "table", "precons"}
# le renvoi vers un autre article (<div class="bloc" data-bloc="renvoi" data-article="<n>">, vide) : le serveur l'écrit
# dans la page (_renvoi), avec le titre, l'image et la description de cet article ; rien tant qu'il n'est pas publié
RENVOI = "renvoi"
BLOCS_GARDES = BLOCS_INTERACTIFS | {RENVOI}
EN_LIGNE = {"strong", "em", "a", "span", "br", "img", "s"}
RENOMMER = {"b": "strong", "i": "em", "h1": "h2", "h4": "h3", "h5": "h3", "h6": "h3", "strike": "s", "del": "s"}
VIDES = {"br", "img", "hr"}
JETER = {"script", "style", "template", "iframe", "object", "noscript", "head", "title", "svg", "math", "button", "select",
         "textarea", "form"}
# où un texte ou une balise en ligne peut être posé ; ailleurs (racine, liste, tableau) il part dans un paragraphe
TEXTE_PERMIS = {"p", "h2", "h3", "li", "blockquote", "figcaption", "th", "td", "strong", "em", "a", "span", "s"}


class _Noeud:
    __slots__ = ("tag", "attrs", "enfants")

    def __init__(self, tag, attrs=None):
        self.tag, self.attrs, self.enfants = tag, attrs or {}, []


def _classe_bref(attrs):
    return "art-bref" in (dict(attrs).get("class") or "").split()


class _Lecteur(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.racine = _Noeud("#racine")
        self.pile = [self.racine]
        self.jete = 0

    def handle_starttag(self, tag, attrs):
        tag = RENOMMER.get(tag, tag)
        if tag in JETER:
            self.jete += 1
            return
        if self.jete:
            return
        if tag == "div" and dict(attrs).get("data-bloc") not in BLOCS_GARDES and not (
                _classe_bref(attrs) and not any(n.tag == "div" for n in self.pile)):
            tag = "p"                                     # un bloc quelconque : un paragraphe (vide, il disparaît)
        if tag not in BLOCS and tag not in EN_LIGNE:
            return
        if tag in BLOCS and tag not in ("li", "figcaption", "td", "th", "tr", "thead", "tbody"):
            # un bloc ferme le paragraphe ouvert (le HTML collé n'est pas toujours bien formé)
            while self.pile[-1].tag in ("p", "h2", "h3", "strong", "em", "a", "span", "s") and len(self.pile) > 1:
                self.pile.pop()
        n = _Noeud(tag, dict((k, v or "") for k, v in attrs))
        self.pile[-1].enfants.append(n)
        if tag not in VIDES:
            self.pile.append(n)

    def handle_startendtag(self, tag, attrs):
        if RENOMMER.get(tag, tag) in JETER:
            return
        self.handle_starttag(tag, attrs)
        tag = RENOMMER.get(tag, tag)
        if tag not in VIDES and not self.jete and self.pile[-1].tag in (("p", "div") if tag == "div" else (tag,)):
            self.pile.pop()

    def handle_endtag(self, tag):
        tag = RENOMMER.get(tag, tag)
        if tag in JETER:
            self.jete = max(0, self.jete - 1)
            return
        if self.jete:
            return
        fermes = ("p", "div") if tag == "div" else (tag,)
        for i in range(len(self.pile) - 1, 0, -1):
            if self.pile[i].tag in fermes:
                del self.pile[i:]
                return

    def handle_data(self, data):
        if not self.jete and data:
            self.pile[-1].enfants.append(data)


def _href(v):
    v = (v or "").strip()
    if re.match(r"^(https?:)?//", v, re.I):
        return v if v.lower().startswith(("http://", "https://")) else ""
    if v.startswith(("/", "#")) or re.match(r"^mailto:[^\s<>\"]+$", v, re.I):
        return v
    return ""


def _src(v, cfg):
    v = (v or "").strip()
    if v.startswith(cfg.chemin + "medias/") and re.fullmatch(r"[\w./-]+", v) and ".." not in v:
        return v
    if v.startswith("https://") and not re.search(r"[\s\"<>]", v):
        return v
    return ""


def _attrs(n, cfg):
    a = n.attrs
    if n.tag == "a":
        h = _href(a.get("href"))
        return {"href": h} if h else None
    if n.tag == "img":
        s = _src(a.get("src"), cfg)
        if not s:
            return None
        r = {"src": s, "alt": _pourcent(a.get("alt", ""))[:300]}
        for k in ("width", "height"):
            if re.fullmatch(r"\d{1,5}", a.get(k, "")):
                r[k] = a[k]
        # une capture en deux versions : celle du thème du lecteur seulement (style.css, comme sur l'accueil) ; et en deux
        # largeurs : cap-etroit (téléphone) et cap-large (ordinateur), l'une ou l'autre selon la largeur de l'écran
        classes = a.get("class", "").split()
        garde = [next((c for c in classes if c in paire), None) for paire in (("cap-sombre", "cap-clair"), ("cap-etroit", "cap-large"))]
        if any(garde):
            r["class"] = " ".join(c for c in garde if c)
        return r
    if n.tag == "span":
        nom = a.get("data-apercu", "").strip()
        if "nc" in a.get("class", "").split() and 0 < len(nom) <= 200:
            return {"class": "nc", "data-apercu": nom}
        return None
    if n.tag in ("th", "td"):
        return {k: a[k] for k in ("colspan", "rowspan") if re.fullmatch(r"[1-9]\d?", a.get(k, ""))}
    if n.tag == "div":
        if a.get("data-bloc") in BLOCS_INTERACTIFS:
            return {"class": "bloc", "data-bloc": a["data-bloc"]}
        if a.get("data-bloc") == RENVOI:                    # sans article (ou un numéro douteux), il part
            n_ = a.get("data-article", "").strip()
            return {"class": "bloc", "data-bloc": RENVOI, "data-article": n_} if re.fullmatch(r"[1-9]\d{0,8}", n_) else None
        return {"class": "art-bref"} if _classe_bref(a) else None
    return {}


def _propre(n, cfg, parent="#racine"):
    """Les enfants de n, nettoyés : une liste de nœuds et de textes."""
    res = []
    for e in n.enfants:
        if isinstance(e, str):
            res.append(e)
            continue
        attrs = _attrs(e, cfg)
        # un bloc (interactif, renvoi) : vide ; ce que le BO y montre part, même s'il est refusé
        enfants = [] if e.tag == "div" and e.attrs.get("data-bloc") in BLOCS_GARDES else _propre(e, cfg, e.tag)
        if attrs is None:                       # balise refusée (lien douteux, span ordinaire) : son contenu reste
            res.extend(enfants)
            continue
        while enfants and e.tag in BLOCS and (not isinstance(enfants[-1], str) and enfants[-1].tag == "br"
                                              or isinstance(enfants[-1], str) and not enfants[-1].strip()):
            enfants.pop()                      # le <br> que l'éditeur laisse en fin de paragraphe
        m = _Noeud(e.tag, attrs)
        m.enfants = enfants
        res.append(m)
    return _regrouper(res, parent)


def _vide(x):
    if isinstance(x, str):
        return not x.strip()
    if x.tag in ("img", "hr", "div"):
        return False
    if x.tag == "br":
        return True
    return all(_vide(e) for e in x.enfants)


def _regrouper(res, parent):
    """Le texte et les balises en ligne posés là où il n'en faut pas (racine, liste, tableau) partent dans un paragraphe
    (un <li>, une cellule…) ; les blocs vides disparaissent."""
    if parent in TEXTE_PERMIS and parent not in ("li", "blockquote", "td", "th"):
        return [x for x in res if isinstance(x, str) or x.tag in EN_LIGNE or x.tag in ("ul", "ol") and parent == "li"]
    contenant = {"#racine": "p", "blockquote": "p", "div": "p", "figure": None, "ul": "li", "ol": "li", "table": "tr", "thead": "tr",
                 "tbody": "tr", "tr": "td", "li": None, "td": None, "th": None}.get(parent)
    sortie, ligne = [], []

    def fermer():
        if ligne and not all(_vide(x) for x in ligne):
            if contenant:
                m = _Noeud(contenant)
                m.enfants = list(ligne)
                sortie.append(m)
            else:
                sortie.extend(ligne)
        ligne.clear()

    for x in res:
        if isinstance(x, str) or x.tag in EN_LIGNE:
            if x == "\n" and not ligne:
                continue
            if not isinstance(x, str) and x.tag == "img" and parent in ("#racine", "blockquote"):
                fermer()
                f = _Noeud("figure")
                f.enfants = [x]
                sortie.append(f)
                continue
            ligne.append(x)
        else:
            fermer()
            if x.tag not in ("hr", "figure", "table") and _vide(x):
                continue
            if x.tag == "figure" and not any(not isinstance(e, str) and e.tag == "img" for e in x.enfants):
                continue
            sortie.append(x)
    fermer()
    return sortie


def nettoyer(texte, cfg):
    """Le HTML du BO, avec seulement les balises permises : ce qui est gardé en base."""
    lecteur = _Lecteur()
    lecteur.feed(str(texte or ""))
    lecteur.close()
    return _ecrire_noeuds(_bref(_propre(lecteur.racine, cfg)))


INSECABLE = " "


def _pourcent(t):
    """Jamais d'espace entre un nombre et « % » : 75%, pas 75 %."""
    return re.sub(r"(\d)[ \u00a0\u202f]+%", r"\1%", t)


def _typo(t):
    """La typographie française : pas de « ? » ni de « » » seul en début de ligne (comme app.js › insecables)."""
    t = re.sub(r" ([?!:;»])", INSECABLE + r"\1", _pourcent(t))
    return t.replace("« ", "«" + INSECABLE)


TITRE_BREF = "L'essentiel en bref"   # le résumé en haut de chaque article porte toujours ce titre


def _est_bref(x):
    return (not isinstance(x, str) and x.tag == "h2"
            and " ".join(_texte(x).replace("’", "'").split()).lower() == TITRE_BREF.lower())


def _bref(noeuds):
    """« L'essentiel en bref », le résumé en haut de l'article : un encadré <div class="art-bref"> (bouton du BO, style.css ›
    .art-bref) qui commence toujours par ce titre, tel quel. Un titre « L'essentiel en bref » posé seul (texte collé) y
    entre avec ce qui le suit jusqu'au titre suivant."""
    res, i = [], 0
    while i < len(noeuds):
        x = noeuds[i]
        i += 1
        if _est_bref(x):
            j = i
            while j < len(noeuds) and (isinstance(noeuds[j], str) or noeuds[j].tag not in ("h2", "h3")):
                j += 1
            x = _Noeud("div", {"class": "art-bref"})
            x.enfants, i = noeuds[i:j], j
        if not isinstance(x, str) and x.tag == "div" and x.attrs.get("class") == "art-bref":
            titre = _Noeud("h2")
            titre.enfants = [TITRE_BREF]
            x.enfants = [titre] + [e for e in x.enfants if not _est_bref(e)]
        res.append(x)
    return res


def _ancre(texte, vues):
    s = unicodedata.normalize("NFD", texte).encode("ascii", "ignore").decode().lower()
    s = base = re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:60].strip("-") or "section"
    i = 2
    while s in vues:
        s, i = f"{base}-{i}", i + 1
    vues.add(s)
    return s


def _texte(n):
    return "".join(e if isinstance(e, str) else _texte(e) for e in n.enfants)


def _ecrire_noeuds(liste, publier=False, ancres=None, sommaire=None, renvois=None, lier=None):
    out = []
    for x in liste:
        if isinstance(x, str):
            out.append(html.escape(_typo(x) if publier else _pourcent(x), quote=False))
            continue
        attrs = dict(x.attrs)
        if publier and x.tag == "div" and attrs.get("data-bloc") == RENVOI:
            out.append((renvois or {}).get(attrs.get("data-article"), ""))
            continue
        if publier and x.tag == "a" and lier:                  # un lien vers un autre article (_lieur)
            h = lier(attrs.get("href", ""))
            if h == "":                                        # pas encore publié : le texte seul
                out.append(_ecrire_noeuds(x.enfants, publier, ancres, sommaire, renvois, lier))
                continue
            if h is not None:
                attrs["href"] = h
        if publier and x.tag in ("h2", "h3"):
            attrs["id"] = _ancre(_texte(x), ancres)
            if sommaire is not None and _texte(x).strip():
                sommaire.append((attrs["id"], _texte(x), int(x.tag[1])))
        if publier and x.tag == "img":
            attrs.update(loading="lazy", decoding="async")
        if publier and x.tag == "a" and attrs.get("href", "").startswith("http") and not attrs["href"].startswith(
                ("https://atelier-mtg.com/", "http://atelier-mtg.com/")):
            attrs.update(target="_blank", rel="noopener")
        if publier and x.tag == "table":
            out.append('<div class="art-tableau">')
        a = "".join(f' {k}="{html.escape(v, quote=True)}"' for k, v in attrs.items())
        out.append(f"<{x.tag}{a}>")
        if x.tag not in VIDES:
            out.append(_ecrire_noeuds(x.enfants, publier, ancres, sommaire, renvois, lier))
            out.append(f"</{x.tag}>")
        if publier and x.tag == "table":
            out.append("</div>")
        if not publier and x.tag in BLOCS:
            out.append("\n")
    return "".join(out)


def publiable(texte, cfg, sommaire=None, renvois=None, lier=None):
    """Le HTML gardé, prêt pour la page : typographie, ancres des titres, images différées, liens sortants. sommaire : une
    liste où ranger les titres [(ancre, texte, 2 ou 3)] ; renvois : {numéro d'article: son renvoi (_renvoi)}, ceux qui
    n'y sont pas ne s'écrivent pas ; lier : les liens vers un autre article (_lieur)."""
    lecteur = _Lecteur()
    lecteur.feed(texte)
    lecteur.close()
    return _ecrire_noeuds(_bref(_propre(lecteur.racine, cfg)), publier=True, ancres=set(), sommaire=sommaire, renvois=renvois,
                          lier=lier)


LIEN_BO = re.compile(r"/articles/(\d+)/?(?:#([\w-]+))?")


def _lieur(cfg, appli, cibles):
    """Les liens du texte vers un autre article, lus à l'écriture de la page : son adresse dans le BO (<appli>#/articles/<n>,
    copiée de l'onglet du BO ; + #section si on l'ajoute) ou sa page (<chemin><adresse>/, avec ou sans #section). Vers un
    article de cibles : sa page, à son adresse du moment ; vers un autre (brouillon, inconnu) : le texte seul, le lien
    viendra à sa publication (toutes les pages sont refaites). Renvoie une fonction : href -> le nouveau, "" (pas de lien)
    ou None (un lien ordinaire, inchangé)."""
    par_id = {str(x["id"]): x for x in cibles}
    par_adresse = {x["adresse"]: x for x in cibles}
    site, bo = urllib.parse.urlsplit(cfg.origine).netloc, urllib.parse.urlsplit(appli).path or "/"
    page = lambda x, section: cfg.chemin + x["adresse"] + "/" + ("#" + section if section else "")      # noqa: E731

    def lier(h):
        u = urllib.parse.urlsplit(h)
        if u.query or (u.netloc and u.netloc.removeprefix("www.") != site.removeprefix("www.")) or u.scheme not in ("", "http", "https"):
            return None
        m = LIEN_BO.fullmatch(u.fragment)
        if m and u.path in ("", bo, bo + "index.html"):
            x = par_id.get(m.group(1))
            return page(x, m.group(2)) if x else ""
        reste = u.path[len(cfg.chemin):] if u.path.startswith(cfg.chemin) else None
        if reste and re.fullmatch(r"[a-z0-9-]+/?", reste) and reste.rstrip("/") not in RESERVES:
            x = par_adresse.get(reste.rstrip("/"))
            return page(x, u.fragment) if x else ""
        return None
    return lier


def _sommaire(titres):
    """Le sommaire de l'article, dès deux titres (repris de ribeaucourt.fr) : panneau collant dans la marge de droite sur
    grand écran, barre repliée collée en haut ailleurs ; app.js › sommaireArticle suit la lecture (section en cours, rail
    qui se remplit, pourcentage lu). La barre est écrite comme en haut de la page, pour ne rien changer au 1er dessin."""
    if len(titres) < 2:
        return ""
    liste = []
    for ancre, texte, niveau in titres:
        libelle = re.sub(r"[\s\u00a0\u202f]*:\s*$", "", texte.strip())     # « Trois règles : » → sans ses deux-points
        liste.append(f'<li class="som-n{niveau}"><a href="#{_e(ancre)}">{_e(_typo(libelle))}</a></li>')
    return ('<nav class="art-sommaire" aria-label="Sommaire de l’article">'
            '<button type="button" class="som-entete" aria-expanded="false" aria-controls="som-liste"><span class="som-titre">Sommaire</span>'
            '<span class="som-courant">Introduction</span><span class="som-pct">0%</span></button>'
            f'<ol class="som-liste" id="som-liste">{"".join(liste)}</ol></nav>')


def cartes_citees(texte):
    return sorted(set(html.unescape(m) for m in re.findall(r'<span class="nc" data-apercu="([^"]*)">', texte or "")))


def apercus_valides(apercus, noms):
    """Les aperçus des cartes citées, envoyés par le BO : {nom anglais: {nom, fr, image, prix, foil}}, sans rien d'autre."""
    res = {}
    for nom in noms:
        a = (apercus or {}).get(nom) if isinstance(apercus, dict) else None
        if not isinstance(a, dict):
            continue
        image = str(a.get("image") or "")
        prix = a.get("prix")
        res[nom] = {"nom": str(a.get("nom") or nom)[:200], "fr": str(a.get("fr") or "")[:200],
                    "image": image if re.fullmatch(r"https://(?:[\w.-]+\.scryfall\.io|atelier-mtg\.com/img)/[\w./?=&%-]+", image)
                    else "",
                    "prix": prix if isinstance(prix, (int, float)) and not isinstance(prix, bool) and 0 <= prix < 1e6 else None,
                    "foil": a.get("foil") is True}
    return res


# ---------------------------------------------------------------- les pages

def _e(x):
    return html.escape(str(x or ""), quote=True)


def _lien(cfg, a):
    return f"{cfg.chemin}{a['adresse']}/"


def _image_absolue(cfg, src):
    return src if src.startswith("http") else cfg.origine + src if src else ""


JPEG_SOF = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


def taille_image(o):
    """(type, largeur, hauteur) d'une image PNG, JPEG, GIF ou WebP, lus dans son en-tête ; None si illisible."""
    try:
        if o.startswith(b"\x89PNG\r\n\x1a\n"):
            return ("image/png",) + struct.unpack(">II", o[16:24])
        if o[:6] in (b"GIF87a", b"GIF89a"):
            return ("image/gif",) + struct.unpack("<HH", o[6:10])
        if o[:4] == b"RIFF" and o[8:12] == b"WEBP":
            k = o[12:16]
            if k == b"VP8 ":
                l, h = struct.unpack("<HH", o[26:30])
                return "image/webp", l & 0x3FFF, h & 0x3FFF
            if k == b"VP8L":
                b = int.from_bytes(o[21:25], "little")
                return "image/webp", (b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1
            if k == b"VP8X":
                return "image/webp", int.from_bytes(o[24:27], "little") + 1, int.from_bytes(o[27:30], "little") + 1
        if o.startswith(b"\xff\xd8"):
            i = 2
            while i + 9 < len(o):
                if o[i] != 0xFF:
                    i += 1
                    continue
                m = o[i + 1]
                if m == 0xFF:
                    i += 1
                elif m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7:
                    i += 2
                elif m in JPEG_SOF:
                    h, l = struct.unpack(">HH", o[i + 5:i + 9])
                    return "image/jpeg", l, h
                else:
                    i += 2 + struct.unpack(">H", o[i + 2:i + 4])[0]
    except struct.error:
        pass
    return None


def _image_og(cfg, site, src="", alt=""):
    """L'image du partage (Open Graph) : celle de l'article, sinon celle du site ; avec son type et sa taille quand on
    les connaît (une image du BO : lus dans le fichier)."""
    if not src:
        return dict(url=site.get("image", ""), alt=site.get("alt", ""), type=site.get("image_type"),
                    largeur=site.get("image_largeur"), hauteur=site.get("image_hauteur"))
    im = dict(url=_image_absolue(cfg, src), alt=alt)
    if src.startswith(cfg.chemin + "medias/"):
        try:
            with open(_dans(cfg, "medias", src[len(cfg.chemin) + len("medias/"):]), "rb") as f:
                t = taille_image(f.read())
        except (OSError, ValueError):
            t = None
        if t:
            im.update(type=t[0], largeur=t[1], hauteur=t[2])
    return im


def _meta_image(im):
    if not im.get("url"):
        return []
    m = [f'<meta property="og:image" content="{_e(im["url"])}">']
    if im.get("type"):
        m.append(f'<meta property="og:image:type" content="{_e(im["type"])}">')
    if im.get("largeur") and im.get("hauteur"):
        m += [f'<meta property="og:image:width" content="{int(im["largeur"])}">',
              f'<meta property="og:image:height" content="{int(im["hauteur"])}">']
    return m + [f'<meta property="og:image:alt" content="{_e(im.get("alt", ""))}">',
                '<meta name="twitter:card" content="summary_large_image">']


def _carte(cfg, a, titre="h3"):
    """Un article dans une liste (accueil, liste des articles, sous un article)."""
    img = (f'<img class="art-carte-img" src="{_e(a["image"])}" alt="" loading="lazy" decoding="async">'
           if a.get("image") else "")
    meta = " · ".join(x for x in (_e(a.get("categorie")), f'<time datetime="{iso(a["publie"])[:10]}">{date_fr(a["publie"])}</time>') if x)
    return (f'<article class="art-carte{" avec-image" if img else ""}">{img}<div class="art-carte-texte">'
            f'<p class="art-meta">{meta}</p>'
            f'<{titre}><a href="{_lien(cfg, a)}">{_e(_typo(a["titre"]))}</a></{titre}>'
            + (f'<p class="art-carte-desc">{_e(_typo(a["description"]))}</p>' if a.get("description") else "")
            + "</div></article>")


TITRE_RENVOI = "À lire aussi"
# les états d'un article, comme le BO (telephone/articles.js › ETATS) ; seul « publie » est en ligne
ETATS = {"brouillon": "À relire", "pret": "Prêt à publier", "publie": "Publié"}


def _renvoi(cfg, a, brouillon=False):
    """Le renvoi vers l'article a, dans le texte d'un autre (style.css › .art-renvoi) : son image, son titre et sa
    description, toute la carte est le lien. brouillon : dans un aperçu, un article pas encore publié (marqué de son état)."""
    img = (f'<img class="art-renvoi-img" src="{_e(a["image"])}" alt="" loading="lazy" decoding="async">'
           if a.get("image") else "")
    marque = f' <span class="bo-etat">{ETATS.get(a.get("etat"), ETATS["brouillon"])}</span>' if brouillon else ""
    return (f'<aside class="art-renvoi"><a class="art-renvoi-lien" href="{_lien(cfg, a)}">{img}<span class="art-renvoi-texte">'
            f'<span class="art-renvoi-sur">{TITRE_RENVOI}{marque}</span>'
            f'<span class="art-renvoi-titre">{_e(_typo(a["titre"]))}</span>'
            + (f'<span class="art-renvoi-desc">{_e(_typo(a["description"]))}</span>' if a.get("description") else "")
            + "</span></a></aside>")


def _page(cfg, dossier, donnees, tete, corps, titre, titre_og, description, url, image, actif=True, type_og="article"):
    """index.html et donnees.js, d'après le modèle de site_atelier.py. titre : celui de l'onglet et de Google ; titre_og :
    celui du partage (sans « | Atelier MTG », le nom du site est à part) ; image : _image_og ; type_og : « website »
    pour la liste des articles. Les images des cartes viennent de notre copie (cartes.py › IMAGES), pas de Scryfall."""
    corps = corps.replace(*IMAGES_CARTES)
    modele, base = _modele(cfg, "article.html"), json.loads(_modele(cfg, "article.json"))
    d = dict(base["partage"])
    d.update(donnees)
    d["api"] = {**base["partage"].get("api", {}), **donnees.get("api", {})}
    js = "window.PARTAGE = " + json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n"
    _ecrire(os.path.join(dossier, "donnees.js"), js)
    v = hashlib.sha1(js.encode()).hexdigest()[:10]
    im = _meta_image(image)
    if im:
        tete = im + tete
        modele = modele.replace('<meta name="twitter:card" content="summary">', "")
    if type_og != "article":
        modele = modele.replace('<meta property="og:type" content="article">', f'<meta property="og:type" content="{type_og}">')
    t = (modele.replace("@@TITRE_OG@@", _e(titre_og)).replace("@@TITRE@@", _e(titre)).replace("@@DESCRIPTION@@", _e(description))
         .replace("@@URL@@", _e(url))
         .replace("@@V@@", v).replace("<!--ARTICLE-TETE-->", "\n  ".join(tete)).replace("<!--ARTICLE-CORPS-->", corps))
    if actif:
        t = t.replace('id="lien-articles" class="btn btn-discret lien-recherche"', 'id="lien-articles" class="btn btn-discret lien-recherche actif"')
    if "@@" in t.replace(corps, ""):
        raise RuntimeError("le modèle des articles a changé : page non écrite")
    # les données dans la page (comme pages.donnees_en_ligne) : Google ne charge pas toujours donnees.js, et sans lui
    # app.js effaçait l'article (titre « Mes decks », texte « Failed to fetch ») ; « < » échappé, rien n'y ferme la balise
    balise = f'<script src="donnees.js?v={v}"></script>'
    if t.count(balise) != 1:
        raise RuntimeError("le modèle des articles a changé : page non écrite")
    t = t.replace(balise, "<script>" + js.strip().replace("<", "\\u003c") + "</script>")
    _ecrire(os.path.join(dossier, "index.html"), t)


def _ld(objet):
    return ('<script type="application/ld+json">\n'
            + json.dumps(objet, ensure_ascii=False, indent=2).replace("</", "<\\/") + "\n  </script>")


def ecrire_article(cfg, a, recents, apercu=None, cibles=None):
    """La page d'un article publié. a : l'article (champs de la base) ; recents : les derniers publiés ; apercu : le nom
    du dossier de l'aperçu (ecrire_apercu), pour l'y écrire à la place, non indexée et marquée « Aperçu » ; cibles : les
    articles vers lesquels ses renvois et ses liens peuvent mener (par défaut, les publiés : recents)."""
    base = json.loads(_modele(cfg, "article.json"))
    site = base["site"]
    url = cfg.url + a["adresse"] + "/"
    og = _image_og(cfg, site, a.get("image") or "", a["titre"])
    image = og["url"]
    titre = a.get("titre_seo") or a["titre"]
    autres = [x for x in recents if x["id"] != a["id"]][:RECENTS]
    maj = a["modifie"] if a.get("modifie", 0) > a["publie"] + 86400 else 0
    meta = " · ".join(x for x in (
        _e(a.get("categorie")), f'<time datetime="{iso(a["publie"])}">{date_fr(a["publie"])}</time>',
        f'mis à jour le <time datetime="{iso(maj)}">{date_fr(maj)}</time>' if maj else "",
        _e(site["auteur"]["name"])) if x)
    une = (f'<figure class="art-une"><img src="{_e(a["image"])}" alt="" decoding="async"></figure>' if a.get("image") else "")
    titres = []
    cibles = recents if cibles is None else cibles
    renvois = {str(x["id"]): _renvoi(cfg, x, x.get("etat", "publie") != "publie") for x in cibles if x["id"] != a.get("id")}
    contenu = publiable(a["contenu"], cfg, titres, renvois, _lieur(cfg, site.get("appli", "/mes-decks/"), cibles))
    corps = (f'<article class="a-propos art">'
             f'<nav class="fil" aria-label="Fil d\'Ariane"><a href="{_e(site["accueil"])}">Atelier MTG</a><span aria-hidden="true">›</span>'
             f'<a href="{cfg.chemin}">Actus et guides</a>'
             + ('<span class="bo-etat art-apercu">Aperçu</span>' if apercu else
                f'<a class="btn btn-petit pour-redacteur" href="{_e(site["appli"])}#/articles/{a["id"]}">Modifier</a>')
             + '</nav>'
             f'<h1>{_e(_typo(a["titre"]))}</h1><p class="art-meta">{meta}</p>{une}'
             f'<div class="art-grille">{_sommaire(titres)}<div class="art-corps">{contenu}</div></div></article>'
             + (f'<section class="art-autres"><h2>À lire aussi</h2><div class="art-liste">{"".join(_carte(cfg, x) for x in autres)}</div></section>'
                if autres else ""))
    genre = "NewsArticle" if (a.get("categorie") or "").lower().startswith("actu") else "Article"
    ld = {"@context": "https://schema.org", "@graph": [
        {"@type": genre, "@id": url + "#article", "headline": a["titre"][:110], "description": a.get("description", ""),
         "url": url, "mainEntityOfPage": url, "inLanguage": "fr", "datePublished": iso(a["publie"]),
         "dateModified": iso(max(a["publie"], a.get("modifie") or 0)), "image": [image] if image else [],
         "author": {"@type": "Person", "@id": site["auteur"]["@id"], "name": site["auteur"]["name"], "url": site["auteur"]["url"]},
         "publisher": {"@id": site["auteur"]["@id"]}, "isPartOf": {"@id": site["site"]},
         **({"articleSection": a["categorie"]} if a.get("categorie") else {})},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Atelier MTG", "item": cfg.origine + site["accueil"]},
            {"@type": "ListItem", "position": 2, "name": "Actus et guides", "item": cfg.url},
            {"@type": "ListItem", "position": 3, "name": a["titre"], "item": url}]}]}
    tete = ['<meta property="article:published_time" content="%s">' % iso(a["publie"]),
            '<meta property="article:modified_time" content="%s">' % iso(max(a["publie"], a.get("modifie") or 0)),
            f'<meta property="article:author" content="{_e(site["auteur"]["url"])}">']
    if a.get("categorie"):
        tete.append(f'<meta property="article:section" content="{_e(a["categorie"])}">')
    tete.append(_ld(ld))
    if apercu:
        tete.insert(0, '<meta name="robots" content="noindex, nofollow">')
    noms = cartes_citees(a["contenu"])
    apercus = json.loads(a.get("apercus") or "{}")
    api = {f"/api/apercu-carte?nom={n}": apercus[n] for n in noms if n in apercus}
    _page(cfg, _dans(cfg, APERCUS, apercu) if apercu else _dans(cfg, a["adresse"]), dict(page="article", api=api), tete, corps,
          titre + " | Atelier MTG", titre, a.get("description") or "", url, og)


def ecrire_apercu(cfg, a, recents, cibles=None):
    """L'aperçu d'un article tel qu'il est dans le BO (brouillon, modifications pas encore publiées) : sa page comme une
    fois publiée, blocs interactifs compris, à une adresse secrète et non indexée, <dossier>/apercu/<n>-<jeton>/. Un
    article garde la même adresse d'un aperçu à l'autre (l'onglet de l'aperçu se recharge) ; ceux qui ont plus de 7 jours
    partent. a : comme pour ecrire_article (id None : pas encore enregistré) ; cibles : les articles où ses renvois
    peuvent mener, brouillons compris (ils y sont marqués). Renvoie l'adresse (depuis la racine du site)."""
    racine = _dans(cfg, APERCUS)
    os.makedirs(racine, exist_ok=True)
    cle, nom, limite = str(a.get("id") or "nouveau"), None, time.time() - APERCU_DUREE
    for x in sorted(os.listdir(racine)):
        p = os.path.join(racine, x)
        if nom is None and x.split("-", 1)[0] == cle and os.path.isdir(p):
            nom = x
        elif os.path.getmtime(p) < limite:
            shutil.rmtree(p, ignore_errors=True)
    nom = nom or f"{cle}-{secrets.token_hex(12)}"
    ecrire_article(cfg, a, recents, apercu=nom, cibles=cibles)
    return f"{cfg.chemin}{APERCUS}/{nom}/"


def retirer_apercu(cfg, ident):
    racine = _dans(cfg, APERCUS)
    if os.path.isdir(racine):
        for x in os.listdir(racine):
            if x.split("-", 1)[0] == str(ident):
                shutil.rmtree(os.path.join(racine, x), ignore_errors=True)


def ecrire_liste(cfg, publies):
    site = json.loads(_modele(cfg, "article.json"))["site"]
    liste = "".join(_carte(cfg, a, "h2") for a in publies)
    corps = (f'<article class="a-propos art art-index">'
             f'<nav class="fil" aria-label="Fil d\'Ariane"><a href="{_e(site["accueil"])}">Atelier MTG</a><span aria-hidden="true">›</span>'
             f'<span aria-current="page">Actus et guides</span>'
             f'<a class="btn btn-petit pour-redacteur" href="{_e(site["appli"])}#/articles">Gérer</a></nav>'
             f'<h1>Actus et guides</h1><div class="art-liste">{liste}</div></article>')
    ld = {"@context": "https://schema.org", "@type": "CollectionPage", "@id": cfg.url, "url": cfg.url, "name": "Actus et guides",
          "inLanguage": "fr", "isPartOf": {"@id": site["site"]},
          "mainEntity": {"@type": "ItemList", "itemListElement": [
              {"@type": "ListItem", "position": i + 1, "url": cfg.url + a["adresse"] + "/"} for i, a in enumerate(publies)]}}
    _page(cfg, cfg.dossier, dict(page="articles"), [_ld(ld)], corps, site["titre_liste"], "Actus et guides Magic Commander",
          site["description_liste"], cfg.url, _image_og(cfg, site), type_og="website")


def section_accueil(cfg, publies):
    """La section « Actus et guides » de la page d'accueil (app.js › vueAPropos la garde telle quelle)."""
    if not publies:
        return '<section id="articles" class="ap-articles"></section>'
    return ('<section id="articles" class="ap-articles"><h2>Actus et guides</h2><div class="art-liste">'
            + "".join(_carte(cfg, a) for a in publies[:RECENTS])
            + f'</div><p class="art-tous"><a href="{cfg.chemin}">Tous les articles</a></p></section>')


def ecrire_accueil(cfg, publies):
    """Remet la section à jour dans la page d'accueil pré-rendue ; False si la page n'en a pas (ancienne page)."""
    try:
        with open(cfg.accueil, encoding="utf-8") as f:
            t = f.read()
    except OSError:
        return False
    if not SECTION.search(t):
        return False
    n = SECTION.sub(lambda m: section_accueil(cfg, publies), t, count=1)
    if n != t:
        _ecrire(cfg.accueil, n)
    return True


def donnees_appli(cfg, publies):
    """Les derniers articles, pour l'appli : titre, adresse, image, catégorie, date de publication (secondes)."""
    return [dict(titre=_typo(a["titre"]), url=_lien(cfg, a), image=a.get("image") or "", categorie=a.get("categorie") or "",
                 publie=int(a["publie"])) for a in publies[:ARTICLES_APPLI]]


def ecrire_appli(cfg, publies):
    """Les derniers articles dans la page de l'appli, à la place de son <script id="articles-appli"> ; False si la page
    n'est pas là ou n'en a pas (ancienne appli)."""
    try:
        with open(cfg.appli, encoding="utf-8") as f:
            t = f.read()
    except OSError:
        return False
    if not APPLI.search(t):
        return False
    js = json.dumps(donnees_appli(cfg, publies), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    n = APPLI.sub(lambda m: f'<script id="articles-appli">window.ARTICLES = {js};</script>', t, count=1)
    if n != t:
        _ecrire(cfg.appli, n)
    return True


OUTIL_ARTICLES = re.compile(r'(<section id="outil-articles" class="art-corps outil-articles" data-bloc="([\w-]+)">).*?</section>',
                            re.S)


def ecrire_outils(cfg, publies):
    """Sous chaque outil du site (fr/outils/<adresse>/, site_atelier.py › outils), les articles publiés qui le contiennent,
    en renvois « À lire aussi » (_renvoi), réécrits à leur place comme la section de l'accueil. Renvoie le nombre de pages
    d'outils trouvées."""
    try:
        noms = sorted(os.listdir(cfg.outils))
    except OSError:
        return 0
    n = 0
    for nom in noms:
        p = os.path.join(cfg.outils, nom, "index.html")
        try:
            with open(p, encoding="utf-8") as f:
                t = f.read()
        except OSError:
            continue
        m = OUTIL_ARTICLES.search(t)
        if not m:
            continue
        avec = [a for a in publies if f'data-bloc="{m.group(2)}"' in (a.get("contenu") or "")]
        neuf = t[:m.start()] + m.group(1) + "".join(_renvoi(cfg, a) for a in avec) + "</section>" + t[m.end():]
        if neuf != t:
            _ecrire(p, neuf)
        n += 1
    return n


def _urls_plan(cfg, publies):
    """Les <url> du plan du site : la liste des articles, puis chaque article publié, avec sa dernière modification."""
    jour = lambda t: time.strftime("%Y-%m-%d", time.gmtime(t))           # noqa: E731
    urls = ([(cfg.url, max([max(a["publie"], a.get("modifie") or 0) for a in publies], default=0))]
            + [(cfg.url + a["adresse"] + "/", max(a["publie"], a.get("modifie") or 0)) for a in publies])
    return "".join(f"  <url><loc>{html.escape(u)}</loc>" + (f"<lastmod>{jour(m)}</lastmod>" if m else "") + "</url>\n"
                   for u, m in urls)


def ecrire_plan_racine(cfg, publies):
    """Les articles dans le plan du site (sitemap.xml à la racine, refait par site_atelier.py à chaque déploiement) : ceux
    d'avant retirés, ceux du moment ajoutés à la fin ; False si le plan n'est pas là."""
    try:
        with open(cfg.plan, encoding="utf-8") as f:
            t = f.read()
    except OSError:
        return False
    if "</urlset>" not in t:
        return False
    avant = re.compile(r"[ \t]*<url><loc>" + re.escape(html.escape(cfg.url)) + r"[^<]*</loc>.*?</url>\n?", re.S)
    debut, _, fin = avant.sub("", t).rpartition("</urlset>")
    n = debut + _urls_plan(cfg, publies) + "</urlset>" + fin
    if n != t:
        _ecrire(cfg.plan, n)
    return True


def retirer(cfg, adresse):
    if adresse_valide(adresse):
        p = _dans(cfg, adresse)
        if os.path.isdir(p):
            shutil.rmtree(p)


def tout_ecrire(cfg, publies, seulement=None):
    """Les pages des articles publiés (seulement : les adresses à refaire, None : toutes), leur liste, le plan du site,
    la section de l'accueil, les derniers dans l'appli et ceux de chaque outil. publies : du plus récent au plus ancien."""
    for a in publies:
        if seulement is None or a["adresse"] in seulement:
            ecrire_article(cfg, a, publies)
    ecrire_liste(cfg, publies)
    ecrire_plan_racine(cfg, publies)
    ecrire_accueil(cfg, publies)
    ecrire_appli(cfg, publies)
    ecrire_outils(cfg, publies)
