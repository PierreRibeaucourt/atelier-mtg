"""Les terrains d'un deck Commander, pour l'article « Quels terrains jouer » (app.js › blocs « terrains » et
« deck-terrains ») : chaque terrain qui donne plusieurs couleurs rangé dans sa famille (shocklands, checklands…),
d'après son texte Oracle, et ce qu'il faut savoir des autres cartes pour lire un deck collé (leur coût, les cartes qui
vont chercher un terrain).

Publié avec la base de cartes du site (base_telephone.py › ecrire : terrains-<empreinte>.json.gz, environ 60 Ko) :
    {v, date,
     t: [[nom, nom français ou "", famille, couleurs, types, prix en centimes (-1 : inconnu), image, drapeaux, rang]],
     k: [coût de chaque carte du gabarit (même ordre que son c), "" pour un terrain : "3BB" = valeur de mana 3, {B}{B}],
     s: {indice dans le gabarit: [recyclage de type, recherche de type, recherche de base]},
     m: {indice dans le gabarit: [couleurs, poids × 100, valeur de mana minimale]} : les sources de mana, à la manière
        de Frank Karsten (source_mana) : ce qu'elles valent comme source de ces couleurs pour un sort d'au moins cette
        valeur de mana ; un terrain : les couleurs qu'il donne, [couleurs, 100, 0] (app.js s'en sert pour les terrains
        à effet qu'il garde),
     p: [indices dans le gabarit des sorts de pioche ou de ramp à 2 manas ou moins, d'après ses définitions (pas_cher) :
        pour sa formule du nombre de terrains],
     r: [indices des sorts de ramp à 2 manas ou moins (rampe_pas_chere) : lancés à leur tour (tour_prevu)],
     x: [indices des sorts à {X} dans leur coût : X compte pour 2 (tour_prevu)]}
couleurs : "WU"… ce que le terrain donne (une fetchland : les types qu'elle va chercher ; Thriving : sa couleur, l'autre
est au choix), "*" : n'importe laquelle (Reflecting Pool : celles de vos autres terrains) ;
types, recherches et couleurs des sources : masques des types de base (Plains 1, Island 2, Swamp 4, Mountain 8, Forest 16 ;
31 pour une source qui va chercher un terrain de base : app.js le limite aux couleurs du deck) ;
drapeaux : 1 = seulement dans des éditions Universes Beyond ; rang : popularité EDHREC (0 : inconnue).
Les familles sont nommées et notées dans app.js (TERRAINS_FAMILLES) : ici, seulement le classement.
"""
import math
import re

TYPES_BASE = ("Plains", "Island", "Swamp", "Mountain", "Forest")
MASQUE = {t: 1 << i for i, t in enumerate(TYPES_BASE)}
COULEUR_TYPE = dict(zip(TYPES_BASE, "WUBRG"))
UB = 1
_T = r"(?:Plains|Island|Swamp|Mountain|Forest)"


def types_base(x):
    """Les types de base de la face avant : ["Plains", "Island"] pour Hallowed Fountain."""
    t = (x.get("t") or "").split(" // ")[0]
    return [b for b in TYPES_BASE if "—" in t and b in t.split("—", 1)[1].split()]


def masque(types):
    return sum(MASQUE[t] for t in set(types))


def couleurs_produites(o):
    """{"W", "U", …, "*"} : les couleurs que donnent ses capacités de mana (« Add … »)."""
    cols = set()
    for a in re.findall(r"Add [^.\n]*", o):
        cols |= set(re.findall(r"\{([WUBRG])\}", a))
        if re.search(r"any (one )?colou?r|any combination of colou?rs|in your commander's colou?r identity"
                     r"|any type that a land you control could produce", a):
            cols.add("*")
    return cols


# (famille, test sur le texte Oracle o, où le nom de la carte est « ~ », et n, son nombre de types de base), dans l'ordre :
# la première qui convient. Pathways et cartes sort // terrain se reconnaissent à leur disposition (_famille).
REGLES = [
    ("dual", lambda x, o, n: n == 2 and re.fullmatch(r"\(\{T\}: Add \{.\} or \{.\}\.\)", o.strip())),
    ("shock", lambda x, o, n: "you may pay 2 life. If you don't, it enters tapped" in o),
    ("fetch", lambda x, o, n: re.search(rf"Pay 1 life, Sacrifice this land: Search your library for an? {_T} or (?:an? )?{_T} card", o)),
    ("mirage-fetch", lambda x, o, n: re.search(rf"\{{T\}}, Sacrifice this land: Search your library for an? {_T} or (?:an? )?{_T} card", o)),
    ("check", lambda x, o, n: re.search(rf"enters tapped unless you control an? {_T} or (?:an? )?{_T}", o)),
    ("snarl", lambda x, o, n: re.search(rf"you may reveal an? {_T} or (?:an? )?{_T} card from your hand", o)),
    ("tango", lambda x, o, n: "unless you control two or more basic lands" in o),
    ("fast", lambda x, o, n: "two or fewer other lands" in o),
    ("slow", lambda x, o, n: "two or more other lands" in o),
    ("bond", lambda x, o, n: "two or more opponents" in o),
    ("turbulent", lambda x, o, n: "your opponents control eight or more lands" in o),
    ("horreur", lambda x, o, n: "a player has 13 or less life" in o),
    ("annexe", lambda x, o, n: "unless you control a planeswalker" in o),
    ("tainted", lambda x, o, n: "{T}: Add {C}." in o and re.search(rf"Activate only if you control an? {_T}", o)),
    ("verge", lambda x, o, n: re.search(rf"Activate only if you control an? {_T}", o)),
    ("rassemblement", lambda x, o, n: "entered this turn or if you control a basic land" in o),
    ("pain", lambda x, o, n: re.search(r"\{T\}: Add \{C\}\.\n\{T\}: Add \{.\} or \{.\}\. (?:~|This land) deals 1 damage to you\.$", o)
     and "enters tapped" not in o),
    ("horizon", lambda x, o, n: re.search(r"\{T\}, Pay 1 life: Add \{.\} or \{.\}\.\n\{1\}, \{T\}, Sacrifice this land: Draw a card", o)),
    ("filtre", lambda x, o, n: re.search(r"\{./.\}, \{T\}: Add", o)),
    ("filtre-odyssey", lambda x, o, n: re.fullmatch(r"\{1\}, \{T\}: Add \{(.)\}\{(?!\1).\}\.", o.strip())),
    ("triome", lambda x, o, n: n == 3 and "Cycling {3}" in o),
    ("surveil", lambda x, o, n: "When this land enters, surveil 1" in o),
    ("cycling", lambda x, o, n: n == 2 and "Cycling {2}" in o),
    ("neige", lambda x, o, n: (x.get("t") or "").startswith("Snow Land") and n == 2),
    ("temple", lambda x, o, n: "When this land enters, scry 1" in o),
    ("thriving", lambda x, o, n: "choose a color other than" in o),
    ("bounce", lambda x, o, n: "return a land you control to its owner's hand" in o),
    ("tri", lambda x, o, n: n == 0 and re.search(r"enters tapped\.\n\{T\}: Add \{.\}, \{.\}, or \{.\}\.$", o)),
    ("gain", lambda x, o, n: "When this land enters, you gain 1 life" in o),
    ("pont", lambda x, o, n: (x.get("t") or "").startswith("Artifact Land") and "Indestructible" in o),
    ("manland", lambda x, o, n: re.search(r"becomes an? .*creature", o)),
    ("desert", lambda x, o, n: "Desert" in (x.get("t") or "") and "deals 1 damage to target opponent" in o),
    ("tap-type", lambda x, o, n: n == 2 and re.fullmatch(r"\(\{T\}: Add \{.\} or \{.\}\.\)\nThis land enters tapped\.", o.strip())),
    ("tap-bonus", lambda x, o, n: "enters tapped" in o and re.search(r"\{T\}: Add \{.\} or \{.\}\.\n.*\{T\}", o)),
    ("tap", lambda x, o, n: re.fullmatch(r"This land enters tapped\.\n\{T\}: Add \{.\} or \{.\}\.", o.strip())),
]
CHERCHE = re.compile(r"Search your library for ([^.]*?)(?:, (?:reveal|put|then)|\.)")      # ce qu'il va chercher


def _famille(x):
    """(famille, couleurs) d'un terrain jouable dans une base de mana, sinon None : il doit donner au moins deux
    couleurs, ou n'importe laquelle, avoir deux types de base, ou aller chercher un terrain."""
    t = x.get("t") or ""
    o = x.get("o") or ""
    if x.get("lay") == "modal_dfc":
        faces = t.split(" // ")
        if len(faces) == 2 and all("Land" in f for f in faces):
            return "pathway", "".join(sorted(couleurs_produites(o) - {"*"}, key="WUBRG".index))
        return None                                    # sort // terrain : compté comme un sort
    if "Land" not in t.split(" // ")[0] or "Basic" in t:
        return None
    o = o.split("\n//\n")[0].replace(x["n"], "~")
    n = len(types_base(x))
    cols = couleurs_produites(o)
    m = CHERCHE.search(re.sub(r"\([^)]*\)", "", o))
    vises = re.findall(_T, m.group(1)) if m else []
    if m and ("Sacrifice this land" in o or "basic" in m.group(1)) and ("land" in m.group(1) or vises):
        if "basic land card" in m.group(1) or not vises:
            return "cherche-base", "*"                 # Evolving Wilds, Fabled Passage : la couleur voulue
        k = "basic" not in m.group(1) and next((k for k, f in REGLES[:4] if f(x, o, n)), None)
        return (k or "cherche-base"), "".join(c for c in "WUBRG" if c in {COULEUR_TYPE[v] for v in vises})
    if "landcycling" in o.lower() and not (cols - {"*"}):
        return "cherche-base", "*"                     # Ash Barrens : un terrain de base de la couleur voulue
    if "choose a color other than" in o:              # Thriving : sa couleur, plus une au choix
        return "thriving", "".join(c for c in "WUBRG" if c in cols)
    if "*" in cols and len(cols - {"*"}) < 2:
        return "toutes", "*"
    if len(cols - {"*"}) < 2 and n < 2:
        return None
    k = next((k for k, f in REGLES if f(x, o, n)), None) or "autre"
    cols |= {COULEUR_TYPE[b] for b in types_base(x)}
    return k, "".join(c for c in "WUBRG" if c in cols)


def _ub_seulement(x):
    pr = x.get("pr") or []
    return bool(pr) and all(len(p) > 7 and p[7] for p in pr)


def cout(x):
    """« 3BB » : la valeur de mana de la face avant, puis ses symboles de couleur simples (les hybrides et les
    phyrexians ne comptent pas : ils se paient autrement) ; "" pour un terrain."""
    if "Land" in (x.get("t") or "").split(" // ")[0]:
        return ""
    c = (x.get("c") or "").split(" // ")[0]
    mv = x.get("mv") or 0
    if x.get("lay") in ("modal_dfc", "transform", "flip", "adventure", "split") and c:
        mv = sum(int(s) if s.isdigit() else 0 if s in ("X", "Y") else 1 for s in re.findall(r"\{([^}]+)\}", c))
    return f"{int(mv)}" + "".join(re.findall(r"\{([WUBRG])\}", c))


def recherches(x):
    """[recyclage de type, recherche de type, recherche de base] d'une carte, ou None : Troll of Khazad-dûm va chercher
    un Marais (recyclage, masque 4), Farseek une Plaine, une Île, un Marais ou une Montagne, même non basique (recherche
    de type, 15), Cultivate deux terrains de base (1)."""
    o = x.get("o") or ""
    cyc = masque(re.findall(r"(" + _T + r")cycling", o))
    typ, base = 0, 0
    for m in re.finditer(r"Search your library for [^.]*?card", re.sub(r"\([^)]*\)", "", o)):     # sans les rappels de règle
        s = m.group(0)
        if re.search(r"basic land|basic " + _T, s):
            base = 1
        elif "land card with a basic land type" in s:
            typ |= 31
        else:
            typ |= masque(re.findall(_T, s))
    if "Basic landcycling" in o:
        base = 1
    return [cyc, typ, base] if cyc or typ or base else None


# les sources de mana à la manière de Karsten (2022) ; app.js › sourcesKarsten et demander.py › _sources_karsten font
# le même calcul pour les Statistiques d'un deck : garder les trois pareils
MDFC_MYTHIQUES = {"Agadeem's Awakening", "Emeria's Call", "Sea Gate Restoration", "Shatterskull Smashing", "Turntimber Symbiosis"}


def _sans_rappels(s):
    return re.sub(r"\([^)]*\)", "", s or "")


def _face(o):
    return (o or "").split("\n//\n")[0]


def _valeur(x):
    return int(re.match(r"\d+", cout(x)).group(0))


def _cherchees(s):
    """Les couleurs (masque) des terrains qu'un texte va chercher : les types nommés, sinon 31 pour un terrain de base."""
    m = re.search(r"search your library for ([^.]*)", s, re.I)
    if not m:
        return 0
    nommes = masque(t for t in TYPES_BASE if re.search(rf"\b{t}\b", m.group(1)))
    return nommes or (31 if re.search(r"\bbasic land|land card with a basic land type", m.group(1), re.I) else 0)


# les cartes qui font de chaque terrain une source de toutes les couleurs (Prismatic Omen, Dryad of the Ilysian Grove) :
# comptées comme un caillou (une créature : 1/2) de chaque couleur
FIXEUR = re.compile(r"lands you control are every basic land type", re.I)


def source_mana(x):
    """[couleurs, poids × 100, valeur de mana minimale des sorts pour lesquels elle compte] d'une carte, ou None : un
    terrain 100 (les couleurs qu'il donne), une carte sort // terrain 80 (100 pour les mythiques, qui arrivent
    dégagées), un caillou ou un enchantement qui donne du mana 75 et une créature 50 (Fellwar Stone aussi) pour les sorts
    plus chers qu'eux, un sort qui va chercher un terrain 75 jusqu'à 2 manas, 50 au-delà, et seulement 2 manas plus tard,
    une carte qui rend tous vos terrains de tous les types (FIXEUR) 75 de chaque couleur, 50 pour une créature."""
    t = x.get("t") or ""
    face, dos = (t.split(" // ") + [""])[:2]
    pm = sum(MASQUE[TYPES_BASE["WUBRG".index(c)]] for c in set(x.get("pm") or []) if c in "WUBRG")
    if "Land" in face:
        return [pm, 100, 0] if pm else None
    if re.search(r"\bLand\b", dos):
        return [pm, 100 if x["n"].split(" // ")[0] in MDFC_MYTHIQUES else 80, 0] if pm else None
    s, mv = _sans_rappels(_face(x.get("o"))), _valeur(x)
    if pm and not re.search(r"\b(Instant|Sorcery)\b", t) and (
            re.search(r"\{T\}(?:(?!sacrifice)[^:])*: add", s, re.I)
            or "Enchantment" in t and re.search(r"\badds? (an additional|one mana|\{)", s, re.I)):
        return [pm, 50 if re.search(r"\bCreature\b", t) or x["n"] == "Fellwar Stone" else 75, mv + 1]
    if re.search(r"onto the battlefield", s, re.I):
        c = _cherchees(s)
        if c:
            return [c, 75, mv + 1] if mv <= 2 else [c, 50, mv + 2]
    if FIXEUR.search(s):
        return [31, 50 if re.search(r"\bCreature\b", t) else 75, mv + 1]
    return None


def _pas_cher(x):
    """(pioche, ramp) : un sort de pioche, un sort de ramp à 2 manas ou moins, selon les définitions de Karsten (texte
    Oracle) ; app.js › pasCherParts et demander.py › _pas_cher_parts."""
    if "Land" in (x.get("t") or "").split(" // ")[0] or (x.get("mv") or 0) > 2:
        return False, False
    o = _sans_rappels(_face(x.get("o"))).lower()
    crea = bool(re.search(r"\bCreature\b", x.get("t") or ""))
    pioche = ((re.search(r"draw a card|draw two cards|draw three cards|draws cards|draws two cards|draws three cards", o)
               and not re.search(r"\{4\}|blood token|investigate", o) and (not crea or ("when" in o and "enters" in o)))
              or (not crea and all(m in o for m in ("look", "library", "put", "your hand")) and not re.search(r"pay |pays", o))
              or re.search(r"cycling (\{1\}|\{[wubrgc]\})(?!\{)", o))
    rampe = (("add " in o and not re.search(r"add its ability|add a lore counter", o) and not (crea and "dies" in o))
             or ("search" in o and "your library" in o and re.search(r"land|basic", o) and "sacrifice" not in o)
             or ("enchanted land is tapped" in o and "adds an additional" in o)
             or ("put a creature card with" in o and "from your hand onto the battlefield" in o))
    return bool(pioche), bool(rampe)


def pas_cher(x):
    """Un sort de pioche ou de ramp à 2 manas ou moins (formule du nombre de terrains de Karsten)."""
    return any(_pas_cher(x))


def rampe_pas_chere(x):
    """Un sort de ramp à 2 manas ou moins : lancé à son tour (tour_prevu)."""
    return _pas_cher(x)[1]


def a_x(x):
    """{X} dans le coût de la face avant."""
    return "{X}" in (x.get("c") or "").split(" // ")[0]


# le tour où l'on veut lancer un sort, pour compter ses sources (Karsten : sa valeur de mana). X compte pour 2. En
# Commander, les deux premiers tours servent aux terrains et au ramp : un sort qui n'est ni du ramp (une source de mana,
# ou du ramp à 2 manas ou moins) ni un commandant compte comme lancé au tour 3 au plus tôt. app.js › tourPrevu,
# demander.py › _tour_prevu et outils_articles.py : la même règle
TOUR_MIN, X_VAUT = 3, 2


def tour_prevu(mv, x=False, rampe=False, cmd=False):
    t = max(1, math.ceil(mv or 0)) + (X_VAUT if x else 0)
    return t if rampe or cmd else max(TOUR_MIN, t)


def donnees(b, roles, illustration):
    """Le contenu du fichier (voir plus haut) : roles, ceux du gabarit (base_telephone._roles), pour garder son ordre ;
    illustration : base_telephone._illustration."""
    t = []
    for x, d in roles:
        if x.get("cl") != "legal":
            continue
        f = _famille(x)
        if not f:
            continue
        fr = x.get("fr") or ""
        eur = x.get("eur")
        t.append([x["n"], "" if fr == x["n"] else fr, f[0], f[1], masque(types_base(x)),
                  -1 if eur is None else round(eur * 100), illustration(x), UB if _ub_seulement(x) else 0, x.get("rk") or 0])
    t.sort(key=lambda r: (r[2], r[8] or 10 ** 7, r[0]))
    k, s, m, p, rp, xs = [], {}, {}, [], [], []
    for i, (x, d) in enumerate(roles):
        k.append(cout(x))
        r = recherches(x)
        if r:
            s[str(i)] = r
        src = source_mana(x)
        if src:
            m[str(i)] = src
        pioche, rampe = _pas_cher(x)
        if pioche or rampe:
            p.append(i)
        if rampe:
            rp.append(i)
        if a_x(x) and k[-1]:
            xs.append(i)
    return dict(v=1, date=b["date"], t=t, k=k, s=s, m=m, p=p, r=rp, x=xs)
