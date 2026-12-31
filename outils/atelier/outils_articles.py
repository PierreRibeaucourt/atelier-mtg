"""Les outils interactifs des articles d'atelier-mtg.com, refaits pour l'assistant de l'Atelier (demander.py gabarit,
familles, terrains, commandants) : les mêmes calculs que static/app.js (blocs « gabarit », « analyse », « terrains »,
« deck-terrains », « commandants »), sur les mêmes données, la base de cartes du site (https://app.atelier-mtg.com/base/ :
gabarit-…, terrains-…, commandants-… .json.gz, gardés dans cache_base_site/). Quand app.js change un de ces calculs,
changer celui d'ici pareil, puis comparer les deux sur quelques decks : mêmes listes et mêmes options, mêmes résultats.

Bibliothèque standard seulement (comme demander.py).
"""
import datetime
import decimal
import glob
import gzip
import json
import math
import os
import random
import re
import urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get("ATELIER_BASE_SITE", "https://app.atelier-mtg.com/base/")
CACHE = os.path.join(ICI, "cache_base_site")
AGENT = "AtelierMTG (assistant de l'Atelier)"
INF = math.inf


# ---------------------------------------------------------------- les fichiers de la base du site
def _telecharger(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=60) as r:
        return r.read()


def index_base():
    """index.json de la base du site ; hors ligne, le dernier lu."""
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, "index.json")
    try:
        b = _telecharger(BASE + "index.json")
        json.loads(b)
        with open(p + ".tmp", "wb") as f:
            f.write(b)
        os.replace(p + ".tmp", p)
    except (OSError, ValueError):
        if not os.path.exists(p):
            raise RuntimeError("La base de cartes du site (app.atelier-mtg.com) ne répond pas : vérifie la connexion, puis recommence.")
    return json.load(open(p, encoding="utf-8"))


def fichier_base(cle):
    """Un fichier de la base du site (gabarit, terrains, commandants), décompressé. Son nom porte son empreinte : il ne
    change jamais, on le garde ; les anciennes versions sont effacées."""
    idx = index_base()
    nom = idx.get(cle)
    if not nom:
        raise RuntimeError(f"L'outil n'est pas encore disponible ({cle}) : réessaie dans quelques heures.")
    p = os.path.join(CACHE, nom)
    if not os.path.exists(p):
        b = _telecharger(BASE + nom)
        with open(p + ".tmp", "wb") as f:
            f.write(b)
        os.replace(p + ".tmp", p)
        for vieux in glob.glob(os.path.join(CACHE, cle + "-*")):
            if os.path.basename(vieux) != nom:
                try:
                    os.remove(vieux)
                except OSError:
                    pass
    b = open(p, "rb").read()
    return json.loads(gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b)


# ---------------------------------------------------------------- mise en forme (comme app.js)
def fixe(x, d):
    """x.toFixed(d) de JavaScript : l'entier le plus proche, le plus grand en cas d'égalité exacte."""
    q = decimal.Decimal(1).scaleb(-d)
    return str(decimal.Decimal(x).quantize(q, rounding=decimal.ROUND_HALF_UP))


def virgule(x, d=1):
    return fixe(x, d).replace(".", ",")


def euros(p):
    return "—" if p is None else virgule(p, 2) + " €"


def arrondi(x):
    """Math.round de JavaScript (0,5 vers le haut)."""
    return math.floor(x + 0.5)


def frac_sources(x):
    return str(arrondi(x)) if abs(x - arrondi(x)) < 0.05 else virgule(x, 1)


def symbole(c):
    return "{" + c + "}"


NOMS_COULEURS = {"W": "blanc", "U": "bleu", "B": "noir", "R": "rouge", "G": "vert", "C": "incolore"}


# ---------------------------------------------------------------- une liste collée (lireListeArticle)
def lire_liste(texte):
    """Une liste de Moxfield, Archidekt, ManaBox, MTG Arena, MTGO, Magic-Ville (Apprentice, MWS), Forge, Cockatrice…
    (decks.convertir) : [{n, nom, cmd}], sans réserve ni Maybeboard ; le commandant comme app.js › lireListeArticle le trouve."""
    import decks
    res, reserve, bloc, premier, dans_section = [], [], [], None, 0
    section, commentaire = "", ""
    for l in decks.convertir(texte).split("\n"):
        l = l.strip()
        if not l:
            if res:
                if premier is None:
                    premier = list(res)
                bloc = []
            if section.startswith("command") and dans_section:
                section = ""                                    # ManaBox : « // COMMANDER », le commandant, une ligne vide
            continue
        s = re.match(r"^(?:\/\/\s*)?(commanders?|commandants?|deck|main|mainboard|main deck|sideboard|maybeboard|considering|companions?|compagnons?)\s*(?:\(\d+\))?\s*:?$", l, re.I)
        if s:
            section = s.group(1).lower()
            dans_section = 0
            continue
        if l.startswith("//") or l.startswith("#"):
            c = re.search(r"commandant\s*:\s*(.+)$", l, re.I)
            if c:
                commentaire = c.group(1).strip().lower()
            continue
        m = re.match(r"^(SB:\s*)?(\d+)\s*x?\s+(.+)$", l, re.I)
        sb, n, reste = (m.group(1), m.group(2), m.group(3)) if m else (None, "1", l)
        nom = re.sub(r"\s*\^[^^]*\^\s*$", "", reste)
        nom = re.sub(r"\s*\[[^\]]*\]\s*$", "", nom)
        nom = re.sub(r"\s*\*[A-Z]+\*\s*$", "", nom)
        nom = re.sub(r"\s+\([A-Za-z0-9]{2,6}\)(?:\s+[\w★-]+)?\s*$", "", nom)
        nom = re.sub(r"^\[[^\]\s]*\]\s*(.+?)(?:\s+\(\d+\))?$", r"\1", nom).strip()      # MWS (Magic-Ville) : « 1 [CMR] Sol Ring »
        if not nom:
            continue
        e = dict(n=int(n) or 1, nom=nom, cmd=section.startswith("command") or bool(sb)
                 or bool(re.search(r"\[[^\]]*\bcommander\b", reste, re.I)) or bool(re.search(r"\*CMDR\*\s*$", reste, re.I)))
        if re.search(r"\[[^\]]*\b(?:maybeboard|sideboard|considering)\b", reste, re.I):
            continue
        dans_section += 1
        if re.match(r"^(sideboard|maybeboard|considering)", section):
            reserve.append(e)
            continue
        res.append(e)
        bloc.append(e)
    somme = lambda l: sum(e["n"] for e in l)            # noqa: E731
    a_cmd = lambda: any(e["cmd"] for e in res)          # noqa: E731
    if not a_cmd() and not commentaire and reserve and somme(reserve) <= 2:
        for e in reserve:
            e["cmd"] = True
            res.insert(0, e)
    if not a_cmd() and not commentaire and bloc and len(bloc) < len(res) and somme(bloc) <= 2 and somme(res) >= 50:
        for e in bloc:
            e["cmd"] = True
    if not a_cmd() and not commentaire and premier and len(premier) < len(res) and somme(premier) <= 2 and somme(res) >= 50:
        for e in premier:
            e["cmd"] = True
    if not a_cmd() and commentaire:
        for e in res:
            if e["nom"].lower() == commentaire:
                e["cmd"] = True
    return res


# ---------------------------------------------------------------- le gabarit (chargerGabarit, blocs « gabarit » et « analyse »)
GABARIT_STYLES = [("agressif", "Agressif"), ("equilibre", "Équilibré"), ("controle", "Contrôle")]
GABARIT_ROLES = [("terrains", "Terrains", 1), ("ramp", "Ramp", 2), ("pioche", "Pioche", 4),
                 ("reponses", "Réponses ciblées", 8), ("balayages", "Rase-board", 16)]
GABARIT_CIBLES = {
    "agressif": dict(terrains=(34, 36), ramp=(8, 10), pioche=(9, 11), reponses=(6, 8), balayages=(0, 2)),
    "equilibre": dict(terrains=(36, 38), ramp=(9, 11), pioche=(10, 12), reponses=(8, 10), balayages=(2, 4)),
    "controle": dict(terrains=(37, 39), ramp=(10, 12), pioche=(11, 13), reponses=(10, 12), balayages=(4, 6)),
}
GC_DRAPEAU, BANNIE_DRAPEAU, COMMANDANT_DRAPEAU = 32, 64, 128
MANA_RAPIDE = ["Ancient Tomb", "Chrome Mox", "Gaea's Cradle", "Gemstone Caverns", "Grim Monolith", "Lion's Eye Diamond", "Mana Vault",
               "Mishra's Workshop", "Mox Amber", "Mox Diamond", "Mox Opal", "Serra's Sanctum"]
LIMITES_GC = [0, 0, 3, 6, INF]          # CRITERES_BRACKET (app.js) : Game Changers, puis mana rapide, brackets 1 à 5
LIMITES_RAPIDES = [0, 0, 0, 3, INF]


def _cle(s):
    return re.sub(r"\s+", " ", re.sub(r"[’‘]", "'", str(s).lower())).strip()


_gabarit = None


def gabarit():
    """{trouver(nom) → {nom, fr, d, prix, img, i} ou None, date}"""
    global _gabarit
    if _gabarit is None:
        d = fichier_base("gabarit")
        par_nom = {}
        for i, c in enumerate(d["c"]):
            x = dict(nom=c[0], fr=c[1], d=c[2], prix=c[3] / 100, img=c[4] if len(c) > 4 and c[4] else "", i=i)
            for n in [c[0], c[1], *c[0].split(" // ")[:1], *(c[1].split(" // ")[:1] if c[1] else [])]:
                if n and _cle(n) not in par_nom:
                    par_nom[_cle(n)] = x

        def trouver(n):
            return par_nom.get(_cle(n)) or par_nom.get(_cle(re.sub(r"\s*\/+\s*", " // ", str(n), count=1)))
        _gabarit = dict(trouver=trouver, date=d["date"])
    return _gabarit


def reconnaitre(lus):
    """Les cartes d'une liste dans la base du site : (cartes [{n, nom, cmd, x}], inconnues [noms])."""
    G = gabarit()
    cartes, inconnues = [], []
    for e in lus:
        x = G["trouver"](e["nom"])
        if x:
            cartes.append(dict(e, x=x))
        else:
            inconnues.append(e["nom"])
    return cartes, inconnues


def analyse(lus, style="equilibre"):
    """Le bloc « Analyse » : chaque rôle compté et comparé au gabarit du style, Game Changers, bracket minimum, bannies, prix."""
    cartes, inconnues = reconnaitre(lus)
    cib = GABARIT_CIBLES[style]
    compte = lambda f: sum(c["n"] for c in cartes if f(c))       # noqa: E731
    terrain = lambda c: c["x"]["d"] & 1                           # noqa: E731
    roles = []
    for k, lib, drap in GABARIT_ROLES:
        n = compte(lambda c: terrain(c) if k == "terrains" else not terrain(c) and c["x"]["d"] & drap)
        a, b = cib[k]
        etat = ("manque", f"{a - n} de moins que le repère") if n < a else ("trop", f"{n - b} de plus que le repère") if n > b \
            else ("ok", "dans le repère")
        roles.append(dict(k=k, lib=lib, n=n, de=(a, b), etat=etat[0], texte=etat[1]))
    plan = compte(lambda c: not terrain(c) and not (c["x"]["d"] & 30))
    gc = [c for c in cartes if c["x"]["d"] & GC_DRAPEAU]
    rapides = [c for c in gc if c["x"]["nom"] in MANA_RAPIDE]
    bannies = [c for c in cartes if c["x"]["d"] & BANNIE_DRAPEAU]
    nb_gc, nb_rapides = sum(c["n"] for c in gc), sum(c["n"] for c in rapides)
    mini = next(i for i in range(5) if nb_gc <= LIMITES_GC[i] and nb_rapides <= LIMITES_RAPIDES[i])
    return dict(total=sum(e["n"] for e in lus), roles=roles, plan=plan, gc=gc, nb_gc=nb_gc, nb_rapides=nb_rapides,
                bracket="1 ou 2 possibles" if mini <= 1 else f"{mini + 1} au minimum", bannies=bannies,
                prix=sum(c["x"]["prix"] * c["n"] for c in cartes), inconnues=inconnues,
                commandants=[c for c in cartes if c["cmd"]])


# ---------------------------------------------------------------- les terrains (terrains.py, blocs « terrains » et « deck-terrains »)
TYPES_TERRAIN = {"W": ["Plains", "Plaine", "une Plaine", "Plaines"], "U": ["Island", "Île", "une Île", "Îles"],
                 "B": ["Swamp", "Marais", "un Marais", "Marais"], "R": ["Mountain", "Montagne", "une Montagne", "Montagnes"],
                 "G": ["Forest", "Forêt", "une Forêt", "Forêts"]}
NOMS_BASES = {}
for _c, (_en, _fr, *_r) in TYPES_TERRAIN.items():
    for _n in (_en, _fr, f"Snow-Covered {_en}", f"{_fr} enneigée", f"{_fr} enneigé"):
        NOMS_BASES[_n.lower()] = _c


def couleurs_masque(m):
    return "".join(c for i, c in enumerate("WUBRG") if m >> i & 1)


def masque_couleurs(cs):
    m = 0
    for c in cs:
        m |= 1 << "WUBRG".index(c)
    return m


def _min1(x):
    return x if x != x else min(1, x)          # Math.min(1, NaN) : NaN


FAMILLES_TERRAINS = {
    "dual": ("Dual lands", "Dégagé, sans contrepartie", 50),
    "pathway": ("Pathways", "Dégagé, une seule des deux couleurs", 50),
    "bond": ("Bondlands", "Dégagé en multijoueur", 49),
    "shock": ("Shocklands", "Dégagé contre 2 PV", 47),
    "fetch": ("Fetchlands", "Va chercher un terrain du bon type, 1 PV", 46),
    "verge": ("Verges", "Dégagé ; la 2e couleur avec le bon type de terrain", 46),
    "rassemblement": ("Terrains Marvel", "Dégagé, 2 couleurs avec un terrain de base", lambda x, t: 30 + 16 * min(1, x["bases"] / 6)),
    "turbulent": ("Turbulents", "Dégagé si vos adversaires ont 8 terrains ou plus", 44),
    "horizon": ("Horizon lands", "Dégagé, 1 PV par mana", 43),
    "pain": ("Painlands", "Dégagé, 1 blessure par mana coloré", 42),
    "slow": ("Slowlands", "Dégagé à partir de votre 3e terrain", 42),
    "check": ("Checklands", "Dégagé avec le bon type de terrain", lambda x, t: 26 + 20 * min(1, x["types_pour"](t) / 14)),
    "filtre": ("Filtres hybrides", "Dégagé, change 1 mana en 2", 38),
    "snarl": ("Shadowlands", "Dégagé en révélant le bon type de terrain", lambda x, t: 24 + 20 * min(1, x["types_pour"](t) / 16)),
    "tango": ("Battlelands", "Dégagé avec au moins 2 terrains de base", lambda x, t: 22 + 24 * min(1, x["bases"] / 16)),
    "fast": ("Fastlands", "Dégagé jusqu'à votre 3e terrain", 34),
    "manland": ("Manlands", "Engagé, devient une créature", 30, 1),
    "bounce": ("Bouncelands", "Engagé, renvoie un terrain, donne 2 manas", 31, 1),
    "temple": ("Temples", "Engagé, regard 1", 28, 1),
    "filtre-odyssey": ("Filtres d'Odyssée", "Dégagé, 2 couleurs contre 1 mana", 28),
    "triome": ("Triomes", "Engagé, 3 couleurs", 27, 1),
    "surveil": ("Surveil lands", "Engagé, surveillance 1", 27, 1),
    "mirage-fetch": ("Fetchs de Mirage", "Engagé, va chercher un terrain du bon type", 22, 1),
    "cycling": ("Cycling lands", "Engagé, se recycle pour 2", 25, 1),
    "thriving": ("Prospères", "Engagé, une 2e couleur au choix", 25, 1),
    "gain": ("Gainlands", "Engagé, +1 PV", 25, 1),
    "horreur": ("Terrains de Duskmourn", "Dégagé si un joueur a 13 PV ou moins", 25, 1),
    "tap-bonus": ("Engagés à capacité", "Engagé, avec une capacité", 25, 1),
    "tri": ("Tricolores", "Engagé, 3 couleurs", 24, 1),
    "neige": ("Enneigés", "Engagé", 23, 1),
    "tap-type": ("Typés engagés", "Engagé", 23, 1),
    "desert": ("Déserts", "Engagé, 1 blessure à un adversaire", 23, 1),
    "tap": ("Engagés", "Engagé", 22, 1),
    "tainted": ("Tainted lands", "Incolore sans le bon type de terrain", lambda x, t: 22 + 14 * min(1, x["types_pour"](t) / 14)),
    "pont": ("Ponts", "Engagé, artefact, indestructible", 22, 1),
    "annexe": ("Annexes", "Dégagé avec un planeswalker", 20, 1),
    "cherche-base": ("Fetchs de base", "Va chercher un terrain de base", 24, 1),
    "toutes": ("Toutes couleurs", "N'importe quelle couleur", 24),
    "autre": ("Autres", "", 20),
}
VALEUR_TERRAIN = {"Command Tower": 50, "Exotic Orchard": 40, "Mana Confluence": 40, "City of Brass": 36,
                  "Reflecting Pool": 34, "Path of Ancestry": 28,
                  "Prismatic Vista": 42, "Fabled Passage": 34, "Ash Barrens": 30, "Evolving Wilds": 28, "Terramorphic Expanse": 28,
                  "Myriad Landscape": 28, "Grove of the Burnwillows": 44}
DEGAGES = {"Prismatic Vista", "Ash Barrens", "Exotic Orchard", "Command Tower", "Mana Confluence", "City of Brass",
           "Reflecting Pool", "Grove of the Burnwillows"}
# les terrains qui dépendent des autres, 3/4 de source (app.js › SOURCES_TROIS_QUARTS, demander.py › _sources_karsten)
SOURCES_TROIS_QUARTS = {"Exotic Orchard", "Reflecting Pool"}
MALUS_TERRAIN = {"Mana Confluence": "1 PV par mana", "City of Brass": "1 blessure par mana",
                 "Reflecting Pool": "Seulement les couleurs de vos autres terrains"}


def famille_terrain(t):
    return FAMILLES_TERRAINS.get(t["fam"]) or FAMILLES_TERRAINS["autre"]


def engage_terrain(t):
    f = FAMILLES_TERRAINS.get(t["fam"]) or ()
    return (t["nom"] not in DEGAGES and len(f) > 3 and bool(f[3])) or t["nom"] == "Path of Ancestry"


def proposable(t):
    return t["fam"] not in ("toutes", "cherche-base", "autre") or t["nom"] in VALEUR_TERRAIN \
        or (t["fam"] == "cherche-base" and t["cols"] != "*")


def nom_terrain(t):
    return t.get("fr") or t["nom"]


_terrains = None


def terrains():
    global _terrains
    if _terrains is None:
        d = fichier_base("terrains")
        liste = [dict(nom=nom, fr=fr, fam=fam, cols=cols, types=types, prix=None if prix < 0 else prix / 100, img=img,
                      ub=bool(drap & 1), rk=rk or 1e7) for nom, fr, fam, cols, types, prix, img, drap, rk in d["t"]]
        # r (le ramp à 2 manas ou moins) : un fichier d'avant prend les sorts de pioche ou de ramp (p)
        _terrains = dict(liste=liste, par_nom={t["nom"]: t for t in liste}, k=d["k"], s=d["s"],
                         m=d.get("m") or {}, p=set(d["p"]) if d.get("p") else None,
                         r=set(d.get("r") or d.get("p") or []), x=set(d.get("x") or []), date=d["date"])
    return _terrains


def couleurs_terrain(t, x):
    """Les couleurs qu'un terrain donne vraiment dans ce deck (couleursTerrain)."""
    if t["cols"] == "*":
        return list(x["ident"])
    if t["fam"] == "thriving":
        autres = sorted([c for c in x["ident"] if c not in t["cols"]], key=lambda c: -x["part"][c])
        return [*t["cols"], *autres[:1]]
    if t["fam"] in ("fetch", "mirage-fetch"):
        m, cs = masque_couleurs(t["cols"]), list(dict.fromkeys(t["cols"]))
        for y in x["types"]:
            if y["types"] & m:
                for c in y["cols"]:
                    if c not in cs:
                        cs.append(c)
        return [c for c in cs if c in x["ident"]]
    return [c for c in t["cols"] if c in x["ident"]]


def types_en_clair(cols, pl=False):
    s = " ou ".join(TYPES_TERRAIN[c][3 if pl else 2] for c in cols)
    return re.sub(r"^(.*) ou (.*) ou ", r"\1, \2 ou ", s, count=1)


def valeur_terrain(t, x):
    """{v : sa valeur, raisons : ce qui la fait monter, en clair} (valeurTerrain)."""
    f = famille_terrain(t)
    arrivee = VALEUR_TERRAIN.get(t["nom"])
    if arrivee is None:
        arrivee = f[2](x, t) if callable(f[2]) else f[2]
    cs = couleurs_terrain(t, x)
    parts = sorted((x["part"].get(c) or 0 for c in cs), reverse=True)
    if t["fam"] == "pathway":
        couleurs = (parts[0] + .35 * (parts[1] if len(parts) > 1 else 0)) if parts else math.nan
    else:
        couleurs = sum(parts)
    if t["cols"] == "*":
        couleurs = (x.get("copie", 0.9) if t["nom"] == "Reflecting Pool" else 1)
    if t["fam"] == "cherche-base":
        couleurs *= .8
    raisons = [MALUS_TERRAIN[t["nom"]]] if t["nom"] in MALUS_TERRAIN else []
    bonus = 0
    trouveurs = [y for y in x["trouveurs"] if y["m"] & t["types"] and y["nom"] != t["nom"]] if t["types"] else []
    if trouveurs:
        bonus += min(6, 1.5 * len(trouveurs))
        n = len(trouveurs)
        raisons.append(f"{trouveurs[0]['fr']} peut aller le chercher" if n == 1
                       else f"Vos {n} recycleurs de terrain peuvent aller le chercher" if all(y["cyc"] for y in trouveurs)
                       else f"{n} de vos cartes peuvent aller le chercher")
    if t["fam"] == "triome":
        bonus += 2
    if t["fam"] in ("check", "snarl", "tainted"):
        n = x["types_pour"](t)
        if n:
            raisons.append(f"{n} de vos terrains sont des {types_en_clair(t['cols'], True)}")
    if t["fam"] == "tango" and x["bases"]:
        raisons.append(f"Vous jouez {x['bases']} terrains de base")
    if t["fam"] in ("fetch", "mirage-fetch"):
        m = masque_couleurs(t["cols"])
        types = [y for y in x["types"] if y["types"] & m and y["nom"] != t["nom"] and any(c not in t["cols"] for c in y["cols"])]
        if types:
            raisons.append("Peut aller chercher " + (f"votre {types[0]['fr']}" if len(types) == 1 else f"{len(types)} de vos terrains à deux couleurs"))
    return dict(v=arrivee + 50 * _min1(couleurs) + bonus, raisons=raisons)


# SEUILS_SOURCES et seuilSources (app.js), comme demander.py : pour 30 à 44 terrains
def seuil_sources(L, mv, k):
    from demander import SEUILS_SOURCES
    m = min(7, max(1, math.ceil(mv or 0)))
    n = min(5, m, k)
    return SEUILS_SOURCES[min(44, max(30, arrondi(L))) - 30][(m - 1) * 5 + n - 1] or INF


def niveau_mana(ecart):
    return "confortable" if ecart < 0.05 else "juste" if ecart < 2.05 else "insuffisant"


def terrains_a_viser(sorts, nb_terrains, repere, avec, style="equilibre"):
    """Combien de terrains viser (terrainsAViser) : la place libre (100 cartes moins les sorts) tant qu'elle reste dans le
    repère du gabarit des 100 cartes (GABARIT_CIBLES, style Équilibré par défaut : 36 à 38). Au-delà, il manque des sorts au
    deck : la formule de Karsten, ramenée dans ce repère, et le reste de la place ira à ses prochains sorts. Avec ses
    terrains, jamais moins qu'il n'en a."""
    lo, hi = GABARIT_CIBLES[style]["terrains"]
    place = max(0, 100 - sorts)
    karsten = round((lo + hi) / 2) if repere is None else math.floor(repere + 0.5)
    vise = min(hi, max(lo, karsten)) if place > hi else place
    n = max(nb_terrains if avec else 0, vise)
    return dict(n=n, place=place, lo=lo, hi=hi, karsten=karsten, style=style, libre=max(0, place - n), deja=n > vise)


def lire_deck_terrains(cartes, T, avec=False, style="equilibre", inconnues=0):
    """Ce que demande un deck (lireDeckTerrains) : ses couleurs, ses cartes qui vont chercher un terrain, ses terrains, et
    pour chaque couleur les terrains qui doivent la donner (cible), à la manière de Karsten, chaque carte à son tour prévu
    (terrains.tour_prevu) ; tot1 : les cartes de ramp à 1 ou 2 manas de chaque couleur. avec : on garde ses terrains
    (terrains_a_viser) ; inconnues : les cartes que la base ne connaît pas, comptées comme des sorts (elles prennent une place)."""
    from terrains import tour_prevu
    W = "WUBRG"
    w, lourds, tot, tot1, mx = ({c: 0 for c in W} for _ in range(5))
    trouveurs, les_terrains, bases, autres, lanceurs, sources, gardes = [], [], {c: 0 for c in W}, [], [], [], []
    sorts = cherche_base = cherche_base_terrains = mv99 = n99 = pas_chers = 0
    mdfc = 0
    for e in cartes:
        x = e["x"]
        base = NOMS_BASES.get(e["nom"].lower()) or NOMS_BASES.get(str(x["nom"]).lower())
        s = T["s"].get(str(x["i"]))
        if s:
            if s[0] or s[1]:
                trouveurs.append(dict(nom=x["nom"], fr=x["fr"] or x["nom"], m=s[0] | s[1], cyc=bool(s[0]) and not s[1], n=e["n"]))
            if s[2]:
                if x["d"] & 1:
                    cherche_base_terrains += e["n"]
                else:
                    cherche_base += e["n"]
        if base:
            bases[base] += e["n"]
            continue
        if x["d"] & 1:                                  # un terrain à effet (Cavern of Souls…) : on n'y touche pas
            t = T["par_nom"].get(x["nom"])
            garde = bool(t) and proposable(t)
            for _ in range(e["n"]):
                (les_terrains if garde else autres).append(t if garde else x)
            if not garde:
                gardes.append(dict(t=t, src=T["m"].get(str(x["i"])), n=e["n"]))
            continue
        sorts += e["n"]
        src = T["m"].get(str(x["i"]))
        if src:
            sources.append(dict(m=src[0], w=src[1] / 100, mv_min=src[2], n=e["n"]))
            if not src[2]:
                mdfc += e["n"] * (0.74 if src[1] == 100 else 0.38)
        k = x["i"]
        m = re.match(r"^(\d+)([WUBRG]*)$", (T["k"][k] if k < len(T["k"]) else "") or "")
        if not m:
            continue
        mv = int(m.group(1))
        poids = e["n"] * (3 if e["cmd"] else 1) * (1.5 if mv <= 2 else 1)
        rampe = bool(src and src[2]) or k in T["r"]
        par_c = {}
        if not e["cmd"]:
            mv99 += mv * e["n"]
            n99 += e["n"]
            if T["p"] is not None and k in T["p"]:
                pas_chers += e["n"]
        for c in m.group(2):
            w[c] += poids
            par_c[c] = par_c.get(c, 0) + 1
        for c, kk in par_c.items():
            tot[c] += e["n"]
            if mv <= 2 and rampe and not e["cmd"]:
                tot1[c] += e["n"]
            if kk >= 2:
                lourds[c] += e["n"]
            mx[c] = max(mx[c], kk)
        if m.group(2):
            lanceurs.append(dict(nom=(x["fr"] or x["nom"]).split(" // ")[0], par_c=par_c, multi=len(par_c) >= 2, cmd=bool(e["cmd"]),
                                 tour=tour_prevu(mv, x=k in T["x"], rampe=rampe, cmd=bool(e["cmd"]))))
    ident = "".join(c for c in W if w[c] > 0)
    repere = 31.42 + 3.13 * mv99 / n99 - 0.28 * pas_chers - mdfc if n99 and T["p"] is not None else None
    nb_terrains = len(les_terrains) + len(autres) + sum(bases.values())
    vises = terrains_a_viser(sorts + inconnues, nb_terrains, repere, avec, style)
    places = vises["n"]
    fixes = {}
    for c in ident:
        bit = 1 << W.index(c)
        fixes[c] = sum(g["n"] * ((poids_terrain(g["t"], ident) if g["t"]["cols"] == "*" or c in g["t"]["cols"] else 0) if g["t"]
                                 else (g["src"][1] / 100 if g["src"] and g["src"][0] & bit else 0)) for g in gardes)
    cible, pire, part = {}, {}, {}
    for c in ident:
        bit = 1 << W.index(c)
        p = None
        for l in lanceurs:
            if not l["par_c"].get(c):
                continue
            besoin = seuil_sources(places, l["tour"], l["par_c"][c]) + (1 if l["multi"] else 0)
            if besoin == INF:
                continue
            deja = sum(y["w"] * y["n"] for y in sources if y["m"] & bit and l["tour"] >= y["mv_min"])
            v = besoin - deja
            if not p or v > p["v"] + 1e-9 or (abs(v - p["v"]) < 1e-9 and ((l["cmd"] - p["l"]["cmd"]) or (besoin - p["besoin"])) > 0):
                p = dict(v=v, l=l, besoin=besoin, deja=deja)
        pire[c] = p
        cible[c] = max(1, p["v"] if p else 1)
    somme = sum(cible.values()) or 1
    for c in ident:
        part[c] = cible[c] / somme
    return dict(ident=ident, part=part, cible=cible, pire=pire, repere=repere, fixes=fixes, poids=w, lourds=lourds, tot=tot,
                tot1=tot1, max=mx, trouveurs=trouveurs, cherche_base=cherche_base, cherche_base_terrains=cherche_base_terrains,
                terrains=les_terrains, bases=bases, autres=autres, sorts=sorts, places=places, vises=vises, nb_terrains=nb_terrains,
                cartes=cartes)


def sac_terrains(items, budget, places):
    """Le meilleur choix dans le budget (sacTerrains) : la plus grande somme des gains, au plus « places » terrains."""
    pas = 0.1
    W = math.floor(budget / pas + 1e-6)
    etats = [dict(n=0, w=0, s=0, choix=None)]
    for i, it in enumerate(items):
        wi = max(0, arrondi(it["prix"] / pas))
        nouveaux = [dict(n=e["n"] + 1, w=e["w"] + wi, s=e["s"] + it["g"], choix=(i, e["choix"]))
                    for e in etats if not (e["n"] + 1 > places or e["w"] + wi > W)]
        par_n = {}
        for e in etats + nouveaux:
            par_n.setdefault(e["n"], []).append(e)
        etats = []
        for l in par_n.values():
            l.sort(key=lambda e: (e["w"], -e["s"]))
            meilleur = -INF
            for e in l:
                if e["s"] > meilleur + 1e-9:
                    etats.append(e)
                    meilleur = e["s"]
    fin = etats[0]
    for e in etats:
        if e["s"] > fin["s"] + 1e-9 or (abs(e["s"] - fin["s"]) < 1e-9 and e["w"] < fin["w"]):
            fin = e
    res, c = [], fin["choix"]
    while c:
        res.append(items[c[0]])
        c = c[1]
    return res


def poids_terrain(t, ident):
    return 0.75 if t["nom"] in SOURCES_TROIS_QUARTS else 2 / 3 if len(ident) >= 3 and (
        t["fam"] == "pathway" or (t["fam"] == "cherche-base" and t["cols"] == "*")) else 1


def sources_terrains(les_terrains, bases, ident, fixes=None):
    fixes = fixes or {}
    s = {c: (bases.get(c) or 0) + (fixes.get(c) or 0) for c in ident}
    for t in les_terrains:
        for c in ident:
            if t["cols"] == "*" or c in t["cols"]:
                s[c] += poids_terrain(t, ident)
    return s


def repartir_bases(n, les_terrains, ident, cible, depart=None, fixes=None):
    b = {c: (depart.get(c) or 0) if depart else 0 for c in ident}
    reste = n - sum(b.values())
    while reste > 0 and ident:
        s = sources_terrains(les_terrains, b, ident, fixes)
        c = sorted(ident, key=lambda k: (s[k] / cible[k], -cible[k]))[0]
        b[c] += 1
        reste -= 1
    while reste < 0:
        s = sources_terrains(les_terrains, b, ident, fixes)
        l = sorted([k for k in ident if b[k] > 0], key=lambda k: -(s[k] / cible[k]))
        if not l:
            break
        b[l[0]] -= 1
        reste += 1
    return b


def composer_terrains(d, T, avec, budget, ub, possedees):
    """Les terrains d'un deck (composerTerrains) : avec ou sans ses terrains actuels ; budget en euros ; ub : les cartes
    Universes Beyond aussi ; possedees : les noms des cartes libres dans ses classeurs (elles ne coûtent rien)."""
    ident = d["ident"]
    actuels = d["terrains"] if avec else []
    utilitaires = len(d["autres"])
    places = max(0, d["places"] - utilitaires)
    ajouts = d["places"] > d["nb_terrains"]                        # il reste de la place : des terrains à ajouter
    choisis = list(actuels)

    def min_bases():
        return min(places, 6 + 2 * min(5, d["cherche_base"] + sum(1 for t in choisis if t["fam"] == "cherche-base")))
    dedans = {t["nom"] for t in actuels}
    cands = [t for t in T["liste"] if t["nom"] in dedans or (
        proposable(t) and (ub or not t["ub"]) and (t["prix"] is not None or t["nom"] in possedees)
        and (len(ident) >= 2 if t["cols"] == "*" else all(c in ident for c in t["cols"])
             and (len(ident) >= 2 if t["fam"] == "thriving" else len(t["cols"]) >= 2)))]

    def prix_de(t):
        return 0 if t["nom"] in dedans or t["nom"] in possedees else t["prix"]
    bases = dict(d["bases"]) if avec else repartir_bases(places - len(actuels), actuels, ident, d["cible"], None, d["fixes"])

    def contexte():
        types = [dict(nom=t["nom"], fr=nom_terrain(t), types=t["types"], cols=t["cols"]) for t in choisis if t["types"]]
        b = dict(bases)
        nb_bases = sum(b.values())
        trouveurs = [y for y in d["trouveurs"] if y["nom"] not in T["par_nom"] or any(t["nom"] == y["nom"] for t in choisis)]

        def types_pour(t):
            m = masque_couleurs(t["cols"])
            return sum(b.get(c) or 0 for c in t["cols"]) + sum(1 for y in types if y["nom"] != t["nom"] and y["types"] & m)
        # Reflecting Pool : les couleurs de vos autres terrains (la chance d'avoir chacune parmi trois autres terrains en jeu)
        autres_t = [t for t in choisis if t["nom"] != "Reflecting Pool"]
        nb = len(autres_t) + nb_bases + utilitaires
        src = sources_terrains(autres_t, b, ident, d["fixes"])
        copie = sum(d["part"][c] * (1 - (1 - min(1, src[c] / nb)) ** 3) for c in ident) if nb else 0
        return dict(ident=ident, part=d["part"], bases=nb_bases, types=types, trouveurs=trouveurs, copie=copie,
                    types_pour=types_pour)
    def composer(gardes):
        nonlocal choisis, bases
        for _ in range(3):
            x = contexte()
            v_base = 50 + 50 * sum(d["part"][c] ** 2 for c in ident)
            items = []
            for t in cands:
                if t["nom"] in gardes:
                    continue
                v = valeur_terrain(t, x)["v"]
                g = v - v_base - (0 if t["nom"] in dedans else 8 if avec and not ajouts else 6)   # un ajout n'est pas un échange
                if g > 0:
                    items.append(dict(t=t, g=g, prix=prix_de(t)))
            items.sort(key=lambda it: -it["g"])
            limite = places - min_bases() - len(gardes)
            choisis = [t for t in actuels if t["nom"] in gardes] + [it["t"] for it in sac_terrains(items, budget, limite)]
            bases = repartir_bases(places - len(choisis), choisis, ident, d["cible"], d["bases"] if avec else None, d["fixes"])

    # ce qui manque à chaque couleur pour atteindre sa cible, compté selon la place de la couleur dans le deck (ses cartes)
    poids = {c: d["poids"][c] / (sum(d["poids"][k] for k in ident) or 1) for c in ident}

    def manque(terrains_, bases_):
        s = sources_terrains(terrains_, bases_, ident, d["fixes"])
        return sum(poids[c] * max(0, d["cible"][c] - s[c]) for c in ident)
    # avec ses terrains : jamais une base plus loin de ses objectifs que la sienne (seul le manque compte) ; sinon, on
    # garde celui des terrains sortis qui comble le mieux ce qui manque, et on refait le choix
    gardes = set()
    composer(gardes)
    avant = manque(actuels, d["bases"]) if avec else INF
    while manque(choisis, bases) > avant + 1e-9:
        restent = {t["nom"] for t in choisis}
        sortis = [t for t in actuels if t["nom"] not in restent and t["nom"] not in gardes]
        if not sortis:
            break
        s = sources_terrains(choisis, bases, ident, d["fixes"])
        x = contexte()
        t = max(sortis, key=lambda t: (round(1e6 * sum(poids_terrain(t, ident) for c in ident if (t["cols"] == "*" or c in t["cols"])
                                                       and s[c] < d["cible"][c] - 1e-9)), valeur_terrain(t, x)["v"]))
        gardes.add(t["nom"])
        composer(gardes)
    x = contexte()
    lignes = [dict(t=t, **valeur_terrain(t, x), prix=prix_de(t), a=t["nom"] in possedees and t["nom"] not in dedans) for t in choisis]
    return dict(lignes=lignes, bases=bases, x=x, places=places, utilitaires=utilitaires,
                sources=sources_terrains(choisis, bases, ident, d["fixes"]))


def familles(couleurs, prix_max=5, ub=False):
    """Le bloc « terrains » (explorer) : les familles dans ces couleurs, de la meilleure à la moins bonne."""
    T = terrains()
    c = "".join(k for k in "WUBRG" if k in couleurs)
    x = dict(ident=c, part={k: 1 / len(c) for k in c}, bases=12, types=[], trouveurs=[], types_pour=lambda t: 10)
    fams = {}
    for t in T["liste"]:
        if not proposable(t) or (t["ub"] and not ub) or t["fam"] == "autre":
            continue
        ok = t["cols"] == "*" or (all(k in c for k in t["cols"]) and (t["fam"] == "thriving" or len(t["cols"]) >= 2))
        if not ok:
            continue
        fams.setdefault(t["fam"], dict(k=t["fam"], v=0, l=[]))["l"].append(t)
    mx = prix_max or INF
    for f in fams.values():
        dans = [t for t in f["l"] if t["prix"] is not None and t["prix"] <= mx]
        f["v"] = max(valeur_terrain(t, x)["v"] for t in (dans or f["l"]))
    res = []
    for f in sorted(fams.values(), key=lambda f: -f["v"]):
        nom, comment = FAMILLES_TERRAINS[f["k"]][:2]
        prix = sorted(t["prix"] for t in f["l"] if t["prix"] is not None)
        dans = sorted([t for t in f["l"] if t["prix"] is not None and t["prix"] <= mx], key=lambda t: t["rk"])
        hors = sorted([t for t in f["l"] if not (t["prix"] is not None and t["prix"] <= mx)],
                      key=lambda t: t["prix"] if t["prix"] is not None else 1e9)
        ordre, vues, ex = dans + hors, set(), []
        for t in ordre:
            if t["cols"] not in vues:
                vues.add(t["cols"])
                ex.append(t)
        n = max(3, len(dans)) if f["k"] == "toutes" else 3           # « toutes couleurs » : chacun de ceux du budget
        for t in ordre:
            if len(ex) < n and t not in ex:
                ex.append(t)
        ex.sort(key=lambda t: ordre.index(t))
        fourchette = "" if not prix else euros(prix[0]) if prix[0] == prix[-1] else f"{euros(prix[0])} à {euros(prix[-1])}"
        res.append(dict(k=f["k"], nom=nom, comment=comment, note=virgule(min(10, f["v"] / 10)), v=f["v"], dans=len(dans),
                        exemples=[dict(nom=t["nom"], fr=nom_terrain(t), prix=t["prix"], hors=not (t["prix"] is not None and t["prix"] <= mx))
                                  for t in ex], fourchette=fourchette, types=any(t["types"] for t in f["l"])))
    return res


# ---------------------------------------------------------------- en texte, pour l'assistant (besoinsTerrains, listeTerrains, echangesTerrains)
def cible_terrains(d, c):
    return math.ceil(d["cible"][c] - 1e-9)


def besoins_texte(d):
    l = []
    princ = sorted(d["ident"], key=lambda c: -d["poids"][c])[0] if d["ident"] else None
    if len(d["ident"]) >= 2 and d["lourds"][princ] >= 3:
        l.append(f"Surtout du {NOMS_COULEURS[princ]} : {d['lourds'][princ]} cartes à {symbole(princ) * 2} ou plus"
                 + (f", jusqu'à {symbole(princ) * d['max'][princ]}" if d["max"][princ] >= 3 else ""))
    tot = sorted([c for c in d["ident"] if d["tot1"][c] >= 2], key=lambda c: -d["tot1"][c])
    if tot:
        l.append(f"{' et '.join(symbole(c) for c in tot)} dès le tour 2 : {sum(d['tot1'][c] for c in tot)} cartes de ramp à 1 ou 2 manas")
    cyc = [y for y in d["trouveurs"] if y["cyc"]]
    autres = [y for y in d["trouveurs"] if not y["cyc"] and not any(t["nom"] == y["nom"] for t in d["terrains"])]

    def types_de(l2):
        m = 0
        for y in l2:
            m |= y["m"]
        return couleurs_masque(m)

    def doubles(cs):
        return f"priorité aux terrains doubles qui sont aussi des {types_en_clair(cs, True)}"
    if cyc:
        qui = f"{cyc[0]['fr']} va" if len(cyc) == 1 else f"Vos {sum(y['n'] for y in cyc)} recycleurs de terrain vont"
        l.append(f"{qui} chercher {types_en_clair(types_de(cyc))} : {doubles(types_de(cyc))}")
    if autres:
        qui = f"{autres[0]['fr']} va" if len(autres) == 1 else f"{len(autres)} de vos cartes vont"
        l.append(f"{qui} chercher {types_en_clair(types_de(autres))}, même non basique : {doubles(types_de(autres))}")
    if d["cherche_base"]:
        l.append(f"{d['cherche_base']} carte{'s vont' if d['cherche_base'] > 1 else ' va'} chercher un terrain de base : l'outil en garde assez")
    cibles = [f"{symbole(c)} {cible_terrains(d, c)} pour {d['pire'][c]['l']['nom']}" for c in d["ident"] if d["pire"].get(c)]
    if cibles:
        l.append("Terrains à viser par couleur (Karsten : la carte la plus exigeante, moins les sources que donnent déjà cailloux, "
                 "créatures de mana et sorts qui cherchent un terrain) : " + ", ".join(cibles))
    v = d["vises"]
    gab = f"le gabarit {dict(GABARIT_STYLES)[v['style']]}"
    if not v["libre"]:
        l.append(f"{d['places']} places pour les terrains ({d['sorts']} autres cartes)"
                 + ("" if d["repere"] is None else f" : votre deck en demande {arrondi(d['repere'])} (formule de Karsten)"))
    else:
        pourquoi = (f"vous en avez déjà plus que {gab} ({v['hi']} au plus)" if v["deja"]
                    else "le milieu du gabarit" if d["repere"] is None
                    else f"Karsten en demande {v['karsten']}, {gab} s'arrête à {v['hi']}" if v["karsten"] > v["hi"]
                    else f"Karsten en demande {v['karsten']}, {gab} part de {v['lo']}" if v["karsten"] < v["lo"]
                    else "ce que demande votre deck d'après Karsten")
        l.append(f"{d['places']} terrains à viser (le deck n'a pas encore toutes ses cartes : l'outil ne remplit pas toute la "
                 f"place avec des terrains) : {pourquoi}. Il restera {v['libre']} place{'s' if v['libre'] > 1 else ''} pour vos prochains sorts")
    return "Ce que demande votre deck :\n" + "\n".join("- " + x for x in l)


def bases_en_clair(b):
    return ", ".join(f"{n} {TYPES_TERRAIN[c][3] if n > 1 else TYPES_TERRAIN[c][1]}"
                     for c, n in sorted(((c, n) for c, n in b.items() if n), key=lambda x: -x[1]))


def sous_cible(d, c, n):
    return bool(d["pire"].get(c)) and niveau_mana(d["cible"][c] - n) == "insuffisant"


def sources_en_clair(d, s):
    return " ".join(f"{symbole(c)} {frac_sources(n)}{' (loin de l’objectif)' if sous_cible(d, c, n) else ''}" for c, n in s.items())


def _nom_vo(t):
    return f"{nom_terrain(t)} [{t['nom']}]" if t.get("fr") and t["fr"] != t["nom"] else t["nom"]


def _ligne_terrain(y):
    t = y["t"]
    types = [TYPES_TERRAIN[c][1] for i, c in enumerate("WUBRG") if t["types"] >> i & 1] if t["types"] else []
    return (f"  - {_nom_vo(t)} — {'J’en ai' if y['a'] else euros(y['prix'])}"
            + (f" — types : {', '.join(types)}" if types else "")
            + (f" — {' · '.join(y['raisons'])}" if y["raisons"] else ""))


def liste_texte(d, r):
    """Sans ses terrains : la liste à mettre, par famille (listeTerrains)."""
    par_fam = {}
    for y in sorted(r["lignes"], key=lambda y: -y["v"]):
        par_fam.setdefault(y["t"]["fam"], []).append(y)
    fams = sorted(par_fam.items(), key=lambda kv: -kv[1][0]["v"])
    total = sum(y["prix"] or 0 for y in r["lignes"])
    a_acheter = sum(1 for y in r["lignes"] if y["prix"])
    nb_bases = sum(r["bases"].values())
    l = [f"{euros(total)} : {a_acheter} terrain{'s' if a_acheter > 1 else ''} à acheter · {nb_bases} de base : {bases_en_clair(r['bases'])}"
         f" · terrains par couleur : {sources_en_clair(d, r['sources'])}"]
    for k, ys in fams:
        nom, comment = (FAMILLES_TERRAINS.get(k) or FAMILLES_TERRAINS["autre"])[:2]
        l.append(f"{nom} ({comment}) :")
        l.extend(_ligne_terrain(y) for y in ys)
    texte = [f"1 {y['t']['nom']}" for y in r["lignes"]] + [f"{n} {TYPES_TERRAIN[c][0]}" for c, n in r["bases"].items() if n]
    l.append("\nLa liste à copier :\n" + "\n".join(texte))
    return "\n".join(l)


def echanges_texte(d, r):
    """Avec ses terrains : les échanges, du plus utile au moins utile (echangesTerrains)."""
    avant, apres = d["terrains"], [y["t"] for y in r["lignes"]]
    restent = {}
    for t in apres:
        restent[t["nom"]] = restent.get(t["nom"], 0) + 1
    sortent = []
    for t in avant:
        if restent.get(t["nom"]):
            restent[t["nom"]] -= 1
        else:
            sortent.append(dict(t=t, **valeur_terrain(t, r["x"])))
    noms = {t["nom"] for t in avant}
    entrent = sorted([y for y in r["lignes"] if y["t"]["nom"] not in noms], key=lambda y: -y["v"])
    for c in d["ident"]:
        for _ in range((d["bases"].get(c) or 0) - (r["bases"].get(c) or 0)):
            sortent.append(dict(t=dict(nom=TYPES_TERRAIN[c][0], fr=TYPES_TERRAIN[c][1], cols=c, types=1 << "WUBRG".index(c), fam="base", img=""),
                                v=50 + 50 * d["part"][c], base=c))
    ajout = [c for c in d["ident"] for _ in range(max(0, (r["bases"].get(c) or 0) - (d["bases"].get(c) or 0)))]
    bases_ajoutees = list(ajout)
    sortent.sort(key=lambda s: s["v"])
    # un échange par terrain qui sort ; les autres terrains qui entrent sont ajoutés (deck incomplet : terrains_a_viser)
    paires = [(s, entrent[i] if i < len(entrent) else None) for i, s in enumerate(sortent)]
    ajoutes = entrent[len(sortent):]
    n_ech = max(0, len(sortent) - len(entrent))
    ajout, bases_ech = ajout[n_ech:], ajout[:n_ech]
    if not paires and not ajoutes and not ajout:
        return "Vos terrains sont déjà les meilleurs pour ce budget."
    engages = lambda l: sum(1 for t in l if engage_terrain(t))       # noqa: E731
    src_avant, src_apres = sources_terrains(avant, d["bases"], d["ident"], d["fixes"]), r["sources"]
    total = sum(y["prix"] or 0 for y in entrent)
    a_acheter = sum(1 for y in entrent if y["prix"])

    def manque(c):
        return d["cible"][c] - src_avant[c] if d["pire"].get(c) else -INF
    principal = sorted(d["ident"], key=lambda c: (-manque(c), -d["poids"][c]))[0]

    def en_clair(c, n):
        return frac_sources(n) + (" (loin de l’objectif)" if sous_cible(d, c, n) else "")
    l = [f"Terrains qui arrivent engagés : {engages(avant)} → {engages(apres)}",
         "Terrains par couleur : " + ", ".join(f"{symbole(c)} {frac_sources(src_avant[c])} → {en_clair(c, src_apres[c])}"
                                                + (f" (à viser : {cible_terrains(d, c)})" if d["pire"].get(c) else "")
                                                for c in [principal] + [c for c in d["ident"] if c != principal]),
         f"{euros(total)} : {a_acheter} terrain{'s' if a_acheter > 1 else ''} à acheter"]
    if paires:
        l += ["", "Échanges (sort → entre) :"]
    for s, e in paires:
        de = s["t"]["fr"] if s.get("base") else _nom_vo(s["t"])
        if e:
            pourquoi = ". ".join(x for x in [famille_terrain(e["t"])[1], *e["raisons"]] if x)
            vers = f"{_nom_vo(e['t'])} — {'J’en ai' if e['a'] else euros(e['prix'])} — {pourquoi}"
        elif bases_ech:
            vers = TYPES_TERRAIN[bases_ech.pop(0)][1]
        else:
            vers = "—"
        l.append(f"  - {de} → {vers}")
    if ajoutes or ajout:
        n = len(ajoutes) + len(ajout)
        l += ["", f"{n} terrain{'s' if n > 1 else ''} à ajouter, pour arriver à {d['places']} :"]
        l += [_ligne_terrain(dict(y, raisons=[x for x in [famille_terrain(y["t"])[1], *y["raisons"]] if x])) for y in ajoutes]
        nb = {}
        for c in ajout:
            nb[c] = nb.get(c, 0) + 1
        if nb:
            l.append(f"  - de base : {bases_en_clair(nb)}")
    moins = {}
    for s in sortent:
        moins[s["t"]["nom"]] = moins.get(s["t"]["nom"], 0) + 1
    lignes = []
    for e in d["cartes"]:
        k = min(e["n"], moins.get(e["x"]["nom"], 0))
        if k:
            moins[e["x"]["nom"]] -= k
        if e["n"] - k > 0:
            lignes.append(f"{e['n'] - k} {e['x']['nom']}{' *CMDR*' if e['cmd'] else ''}")
    lignes += [f"1 {y['t']['nom']}" for y in entrent] + [f"1 {TYPES_TERRAIN[c][0]}" for c in bases_ajoutees]
    return "\n".join(l)


def terrains_deck(lus, avec=None, budget=30, ub=False, possedees=(), style="equilibre"):
    """L'outil « Terrains d'un deck » en entier : (texte, résultat). avec=None : selon le deck (il a déjà des terrains ?) ;
    style : celui du gabarit des 100 cartes, pour le nombre de terrains à viser d'un deck incomplet."""
    G, T = gabarit(), terrains()
    if G["date"] != T["date"]:
        raise RuntimeError("Les cartes du site sont en cours de mise à jour : recommence dans quelques minutes.")
    cartes, inconnues = reconnaitre(lus)
    n_inconnues = sum(e["n"] for e in lus if e["nom"] in inconnues)
    d = lire_deck_terrains(cartes, T, bool(avec), style, n_inconnues)
    a_des_terrains = bool(d["terrains"]) or any(d["bases"].values())
    if avec is None:
        avec = a_des_terrains
        if avec:
            d = lire_deck_terrains(cartes, T, True, style, n_inconnues)
    l = [besoins_texte(d)]
    if len(d["ident"]) < 2:
        l.append("Un deck d'une seule couleur n'a besoin que de terrains de base (et de terrains à effet) : rien à proposer ici.")
        return "\n\n".join(l), None
    if avec and not a_des_terrains:
        l.append("Ce deck n'a pas de terrains : relance avec --sans (« Mon deck n'a pas encore de terrains »).")
        return "\n\n".join(l), None
    r = composer_terrains(d, T, avec, max(0, budget or 0), ub, set(possedees))
    l.append(echanges_texte(d, r) if avec else liste_texte(d, r))
    if r["utilitaires"]:
        l.append(f"Gardés tels quels (terrains d'une couleur à effet) : {r['utilitaires']}")
    if inconnues:
        l.append(f"Non reconnue{'s' if len(inconnues) > 1 else ''} : {', '.join(inconnues)}")
    return "\n\n".join(l), dict(d=d, r=r, avec=avec)


# ---------------------------------------------------------------- les commandants (commandants.py, bloc « commandants »)
STYLES_CMD = {"jetons": "Jetons", "tribu": "Tribu", "cimetiere": "Cimetière", "sacrifice": "Sacrifice", "artefacts": "Artefacts",
              "enchantements": "Enchantements", "compteurs": "Marqueurs +1/+1", "sorts": "Sorts", "terrains": "Terrains",
              "equipements": "Équipements et auras", "vie": "Gain de vie", "attaque": "Attaque", "degats": "Dégâts directs",
              "pioche": "Pioche", "defausse": "Défausse", "blink": "Blink", "vol": "Vol", "legendaires": "Légendaires",
              "politique": "Politique"}
DUO_CMD = {"p": "Avec un autre partenaire", "af": "Avec un autre ami pour toujours", "bg": "Avec un Passé (Background)",
           "dr": "Avec un compagnon du Docteur", "dc": "Avec un Docteur"}
_commandants = None


def commandants_donnees():
    """Les commandants seuls, puis les paires (chargerCommandants) : une paire, paire=[carte, carte], range i juste après
    le commandant seul classé avant elle."""
    global _commandants
    if _commandants is None:
        d = fichier_base("commandants")

        def carte(i, r):
            nom, fr, img, cout, ci, prix, drap, pop, styles, tribu, tribu_fr, duo, avec, mv, src = r
            sources = [(m.group(1), int(m.group(2))) for m in re.finditer(r"([WUBRG])(\d+)", str(src))]
            return dict(i=i, nom=nom, fr=fr or nom, cout=cout, ci=ci, prix=None if prix < 0 else prix / 100, ub=bool(drap & 1),
                        gc=bool(drap & 2), type="Créature" if drap & 16 else "Planeswalker" if drap & 4 else "Véhicule" if drap & 8 else "Autre",
                        pop=pop, styles=[k for j, k in enumerate(d["st"]) if styles >> j & 1], tribu=tribu, tribu_fr=tribu_fr,
                        duo=duo, avec=avec, mv=mv, sources=sources, sortie=(d.get("so") or [0] * (i + 1))[i] or None)
        seuls = [carte(i, r) for i, r in enumerate(d["c"])]
        toutes = seuls + [carte(len(d["c"]) + k, r) for k, r in enumerate(d.get("b") or [])]
        paires = [paire_cmd(toutes[a], toutes[b], pop, apres + 0.5 + k / 1e5, d["st"]) for k, (a, b, pop, apres) in enumerate(d.get("pa") or [])]
        _commandants = dict(liste=seuls + paires, par_nom={x["nom"]: x for x in toutes}, date=d["date"])
    return _commandants


def paire_cmd(x, y, pop, i, st):
    """Une paire de commandants (paireCmd) : identité, prix, styles des deux ; sources : la plus exigeante ; coût : le plus cher."""
    src = {}
    for c, n in x["sources"] + y["sources"]:
        src[c] = max(src.get(c, 0), n)
    sources = list(src.items())
    return dict(i=i, paire=[x, y], nom=f"{x['nom']} + {y['nom']}", fr=f"{x['fr']} + {y['fr']}", cout=f"{x['cout']} + {y['cout']}",
                ci="".join(c for c in "WUBRG" if c in x["ci"] or c in y["ci"]),
                prix=None if x["prix"] is None or y["prix"] is None else round(x["prix"] + y["prix"], 2), ub=x["ub"] or y["ub"],
                gc=x["gc"] or y["gc"], type=x["type"], pop=pop, styles=[k for k in st if k in x["styles"] or k in y["styles"]],
                tribu=x["tribu"] or y["tribu"], tribu_fr=x["tribu_fr"] if x["tribu"] else y["tribu_fr"], duo="", avec="",
                mv=max(x["mv"], y["mv"]), sources=sources, sortie=max(x["sortie"], y["sortie"]) if x["sortie"] and y["sortie"] else None)


def barres_cmd(x):
    return max(1, math.ceil(x["pop"] / 20))


def duo_cmd(x, D):
    if x["duo"] == "pa":
        y = D["par_nom"].get(x["avec"])
        return f"Avec {y['fr'] if y else x['avec']}"
    if x["duo"] == "pv":
        return f"Avec un autre partenaire « {x['avec']} »"
    return DUO_CMD.get(x["duo"], "")


def seuil_recents():
    """« Sortis depuis un an » (seuilRecentsCmd) : il y a un an jour pour jour, en AAAAMMJJ."""
    j = datetime.date.today()
    try:
        j = j.replace(year=j.year - 1)
    except ValueError:                                  # un 29 février : new Date() de JavaScript passe au 1er mars
        j = datetime.date(j.year - 1, 3, 1)
    return j.year * 10000 + j.month * 100 + j.day


def commandants(couleurs="", style="", cout="", prix=0, niveaux=(), duo=False, ub=False, incolore=False, tri="pop", recents=False):
    """Le bloc « commandants » : les commandants (seuls ou en paire) qui passent les filtres, triés (choisis, trier) ;
    duo : seulement les paires ; recents : sortis depuis un an (date de la première impression)."""
    D = commandants_donnees()
    seuil = seuil_recents()
    c = "".join(k for k in "WUBRG" if k in (couleurs or "").upper())
    mn, mx = (int(v) for v in cout.split("-")) if cout else (0, 99)
    res = []
    for x in D["liste"]:
        if x["ub"] and not ub:
            continue
        if duo and not x.get("paire"):
            continue
        if recents and x.get("sortie") and x["sortie"] < seuil:
            continue
        if c and x["ci"] != c:
            continue
        elif incolore and x["ci"]:
            continue
        if style and style not in x["styles"]:
            continue
        if x["mv"] < mn or x["mv"] > mx:
            continue
        if prix and (x["prix"] is None or x["prix"] > prix):
            continue
        if niveaux and barres_cmd(x) not in niveaux:
            continue
        res.append(x)
    if tri == "prix":
        res.sort(key=lambda x: (x["prix"] is None, x["prix"] or 0, x["i"]))
    elif tri == "hasard":
        random.shuffle(res)
    else:
        res.sort(key=lambda x: x["i"])
    return res


def nom_style(x, k):
    if k == "tribu":
        s = x["tribu_fr"] or x["tribu"]
        s = s if re.search(r"[sxz]$", s) else s[:-2] + "aux" if re.search(r"al$", s) else s + "x" if re.search(r"eau$", s) else s + "s"
        return s[:1].upper() + s[1:]
    return STYLES_CMD[k]
