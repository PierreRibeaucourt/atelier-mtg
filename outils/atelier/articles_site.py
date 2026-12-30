"""Les articles publiés sur atelier-mtg.com (actus et guides), en texte, pour l'assistant de l'Atelier (demander.py
articles / article).

La liste vient de la page des articles (https://atelier-mtg.com/fr/articles/), le texte de la page de chaque article :
toujours la version en ligne, sans rien recopier dans le dépôt. Un outil interactif de l'article (<div class="bloc"
data-bloc="…">) devient une ligne [Outil de l'article : …] qui dit quelle commande de demander.py fait le même calcul.
Bibliothèque standard seulement (comme demander.py).
"""
import html
import re
import urllib.request
from html.parser import HTMLParser

SITE = "https://atelier-mtg.com"
LISTE = SITE + "/fr/articles/"
AGENT = "AtelierMTG (assistant de l'Atelier)"

# les outils des articles et la commande de demander.py qui fait le même calcul
OUTILS = {
    "gabarit": "Gabarit des 100 cartes (couleurs, style Agressif / Équilibré / Contrôle, exemples par rôle) → demander.py gabarit",
    "analyse": "Analyse d'une liste collée (rôles comparés au gabarit, Game Changers, bracket minimum, bannies, prix) → demander.py gabarit <deck>",
    "couleurs": "Choix des couleurs du lecteur (filtre les liens de l'article)",
    "terrains": "Familles de terrains dans des couleurs, avec un prix max par terrain → demander.py familles <couleurs>",
    "deck-terrains": "Terrains d'un deck collé (« Mon deck n'a pas encore de terrains » / « Mon deck a déjà des terrains »), avec un budget → demander.py terrains <deck>",
    "commandants": "Trouver son commandant (couleurs, style de jeu, coût, prix, popularité, deux commandants) → demander.py commandants",
    "bracket": "Une liste collée, ouverte dans l'Atelier sur l'onglet Bracket (bracket minimum) → demander.py bracket <deck>",
}


def lire(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def liste():
    """Les articles publiés, du plus récent au plus ancien : [{titre, url, categorie, date, description}]."""
    h = lire(LISTE)
    res = []
    for m in re.finditer(r'<article class="art-carte[^"]*">(.*?)</article>', h, re.S):
        b = m.group(1)
        lien = re.search(r'<h2[^>]*><a href="([^"]+)">(.*?)</a>', b, re.S)
        if not lien:
            continue
        meta = re.search(r'<p class="art-meta">(.*?)</p>', b, re.S)
        cat = re.match(r"\s*([^·<]+?)\s*·", meta.group(1)) if meta else None
        date = re.search(r'<time[^>]*>(.*?)</time>', b, re.S)
        desc = re.search(r'<p class="art-carte-desc">(.*?)</p>', b, re.S)
        url = lien.group(1)
        res.append(dict(titre=_net(lien.group(2)), url=url if url.startswith("http") else SITE + url,
                        categorie=_net(cat.group(1)) if cat else "", date=_net(date.group(1)) if date else "",
                        description=_net(desc.group(1)) if desc else ""))
    return res


def _net(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s or ""))).strip()


class _Texte(HTMLParser):
    """Le corps d'un article (div.art-corps) en texte : titres, paragraphes, listes, tableaux, citations ; les cartes
    citées gardent leur nom anglais entre crochets, les images leur texte alternatif, les outils leur commande."""
    BLOCS = {"p", "li", "h2", "h3", "h4", "blockquote", "figcaption", "tr", "table", "ul", "ol", "figure", "div", "aside"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.ligne = [], []
        self.pile = []              # (balise, dans le corps ?)
        self.profondeur = 0         # niveau de div.art-corps (0 : dehors)
        self.listes = []            # "ul" / ["ol", n]
        self.cache = 0              # dans un élément à sauter (sommaire, script)
        self.apercu = []            # noms anglais des cartes citées (span.nc), à ajouter à leur fin
        self.cellules = None
        self.figure = None          # les images d'une figure, écrites ensemble à sa fin

    def _vider(self, prefixe=""):
        t = re.sub(r"[ \t\u00a0]+", " ", "".join(self.ligne)).strip()
        self.ligne = []
        if t:
            self.out.append(prefixe + t)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "div" and "art-corps" in (a.get("class") or "").split():
            self.profondeur = 1
            self.pile.append((tag, "corps"))
            return
        if not self.profondeur:
            return
        if tag == "div":
            self.profondeur += 1
        if tag in ("script", "style", "nav", "button"):
            self.cache += 1
        self.pile.append((tag, a))
        if self.cache:
            return
        cls = (a.get("class") or "").split()
        if tag == "div" and "bloc" in cls and a.get("data-bloc"):
            self._vider()
            k = a["data-bloc"]
            if k == "renvoi":
                self.out.append("[À lire aussi : un autre article du site]")
            else:
                self.out.append(f"[Outil de l'article : {OUTILS.get(k, k)}]")
            return
        if tag in ("h2", "h3", "h4", "p", "blockquote", "figcaption"):
            self._vider()
        elif tag in ("ul", "ol"):
            self._vider()
            self.listes.append(["ol", 0] if tag == "ol" else "ul")
        elif tag == "li":
            self._vider()
        elif tag == "table":
            self._vider()
        elif tag == "tr":
            self.cellules = []
        elif tag in ("td", "th"):
            self.ligne = []
        elif tag == "br":
            self.ligne.append(" ")
        elif tag == "figure":
            self._vider()
            self.figure = []
        elif tag == "img" and a.get("alt") and "cap-clair" not in cls and "cap-large" not in cls:   # une seule version
            if self.figure is not None:
                self.figure.append(a["alt"])
            else:
                self._vider()
                self.out.append(f"[Image : {a['alt']}]")
        elif tag == "span" and "nc" in cls and a.get("data-apercu"):
            self.apercu.append(a["data-apercu"])
        elif tag == "a" and a.get("href", "").startswith(("/", "http")) and "art-renvoi-lien" not in cls:
            self.pile[-1] = (tag, dict(a, _lien=a["href"]))

    def handle_endtag(self, tag):
        if not self.profondeur:
            return
        while self.pile:
            t, a = self.pile.pop()
            if a == "corps":
                self._vider()
                self.profondeur = 0
                return
            if t in ("script", "style", "nav", "button"):
                self.cache -= 1
            if t == "div":
                self.profondeur -= 1
            if t == tag:
                break
        if self.cache:
            return
        if tag == "span" and self.apercu and isinstance(a, dict) and "nc" in (a.get("class") or "").split():
            nom = self.apercu.pop()
            texte = "".join(self.ligne)
            if nom.lower() not in texte.lower()[-len(nom) - 5:]:
                self.ligne.append(f" [{nom}]")
        elif tag == "a" and isinstance(a, dict) and a.get("_lien"):
            lien = a["_lien"]
            self.ligne.append(f" ({SITE + lien if lien.startswith('/') else lien})")
        elif tag in ("h2", "h3", "h4"):
            self._vider({"h2": "\n## ", "h3": "\n### ", "h4": "\n#### "}[tag])
        elif tag == "figcaption":
            self._vider("(légende) ")
        elif tag == "p":
            self._vider()
        elif tag == "figure":
            self._vider()
            if self.figure:
                i = len(self.out)
                while i and self.out[i - 1].startswith("(légende) "):
                    i -= 1
                self.out.insert(i, f"[{'Image' if len(self.figure) == 1 else 'Images'} : {' ; '.join(self.figure)}]")
            self.figure = None
        elif tag == "blockquote":
            self._vider("> ")
        elif tag == "li":
            l = self.listes[-1] if self.listes else "ul"
            if isinstance(l, list):
                l[1] += 1
                self._vider(f"{'  ' * (len(self.listes) - 1)}{l[1]}. ")
            else:
                self._vider(f"{'  ' * (len(self.listes) - 1)}- ")
        elif tag in ("ul", "ol"):
            self._vider()
            if self.listes:
                self.listes.pop()
        elif tag in ("td", "th"):
            if self.cellules is not None:
                self.cellules.append(re.sub(r"\s+", " ", "".join(self.ligne)).strip())
            self.ligne = []
        elif tag == "tr":
            if self.cellules is not None:
                self.out.append("| " + " | ".join(self.cellules) + " |")
            self.cellules = None

    def handle_data(self, data):
        if self.profondeur and not self.cache:
            self.ligne.append(data)


def texte_html(h):
    """Le texte du corps d'un article (sa page publiée, ou le contenu tel que le BO l'enregistre dans <div class="art-corps">)."""
    p = _Texte()
    p.feed(h)
    p.close()
    t = "\n".join(p.out)
    return re.sub(r"\n{3,}", "\n\n", t).strip() + "\n"


def article(url):
    """{titre, url, description, texte} d'un article publié."""
    h = lire(url)
    titre = re.search(r"<h1[^>]*>(.*?)</h1>", h, re.S)
    desc = re.search(r'<meta name="description" content="([^"]*)"', h)
    return dict(titre=_net(titre.group(1)) if titre else "", url=url, description=html.unescape(desc.group(1)) if desc else "",
                texte=texte_html(h))
