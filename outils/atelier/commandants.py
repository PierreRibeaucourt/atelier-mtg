"""Les commandants, pour l'article « Comment choisir son commandant » (app.js › bloc « commandants ») : chaque carte qui
peut mener un deck seule, avec ses styles de jeu, sa popularité et les sources de mana qu'elle demande.

Publié avec la base de cartes du site (base_telephone.py › ecrire : commandants-<empreinte>.json.gz) :
    {v, date, pop: [source, date], st: [clés des STYLES], c: [[nom, nom français ou "", image, coût, identité, prix en centimes (-1 : inconnu),
       drapeaux, popularité, styles, tribu, tribu en français, duo, duo avec, valeur de mana, sources]], ex}
Les commandants vont du plus populaire au moins populaire.
drapeaux : 1 = seulement dans des éditions Universes Beyond, 2 = Game Changer, 4 = planeswalker, 8 = véhicule ou vaisseau,
16 = créature ;
popularité : de 1 à 100, la part des commandants moins joués que lui (100 : le plus joué ; 90 : plus joué que 90% des
autres) ; l'ordre est celui d'EDHREC (commandants_populaires.json), puis, pour ceux qui n'y sont pas, le rang EDHREC de
Scryfall (la carte dans tous les decks) ;
styles : masque des STYLES (bit i = STYLES[i]) ;
tribu : le type de créature qu'il récompense ("" : aucun ; s'il en a plusieurs, celui qui a le plus de cartes à 2 € au
plus dans ses couleurs), en anglais (la recherche) et en français ;
duo : "" (seul), "p" Partenaire, "pa" Partenaire avec (duo avec : le nom de l'autre), "af" Amis pour toujours,
"bg" Choisissez un Passé, "dr" Docteur, "dc" Compagnon du Docteur, "pv" une autre forme de Partenaire (duo avec : son nom,
« Survivors »…) ;
sources : pour chaque couleur de son coût, les sources de mana qu'il faut dans un deck de 37 terrains pour le lancer au tour
égal à sa valeur de mana (« B26 », « B16G16 ») : le tableau de Frank Karsten refait dans l'article « Créer sa base de mana ».
ex : {tribu: [mots]} les mots de types qui contiennent le nom d'une tribu, que le lien vers ses cartes exclut.

La popularité vient du classement Top Commanders d'EDHREC (deux ans), enregistré à la main depuis un navigateur : on n'en
garde que l'ordre, jamais les nombres de decks.
    python outils/atelier/commandants.py <page enregistrée « Top Commanders | EDHREC ».mhtml>
réécrit commandants_populaires.json.
"""
import json
import math
import os
import re
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
POPULAIRES = os.path.join(ICI, "commandants_populaires.json")
# (clé, étiquettes Scryfall Tagger du commandant qui le placent dans ce style, étiquettes à ne pas compter) ; l'ordre est
# celui des boutons de l'article ; les libellés et le lien de recherche sont dans app.js (STYLES_CMD).
STYLES = (
    ("jetons", ("repeatable-creature-tokens", "synergy-token", "token-doubler"), ()),
    ("tribu", (), ()),
    ("cimetiere", ("reanimate", "mill-self", "graveyard-fuel", "cards-in-graveyard-matter"), ("reanimate-self",)),
    ("sacrifice", ("sacrifice-outlet", "your-sacrifice-matters", "death-trigger"), ("death-trigger-self", "death-trigger-opponent")),
    ("artefacts", ("synergy-artifact", "artifact-count-matters"), ()),
    ("enchantements", ("synergy-enchantment",), ()),
    ("compteurs", ("p1-p1-counters-matter", "counters-matter", "gives-p1-p1-counters-to-all", "counter-doubler"), ()),
    ("sorts", ("synergy-instant", "synergy-sorcery", "synergy-noncreature", "copy-spell", "prowess-like"), ()),
    ("terrains", ("lands-matter",), ()),
    ("equipements", ("synergy-equipment", "synergy-aura"), ()),
    ("vie", ("lifegain-matters", "pridemate"), ()),
    ("attaque", ("attacking-matters",), ()),
    ("degats", ("group-slug", "drain-life"), ()),
    ("pioche", ("force-draw", "draw-hate", "wheel", "second-draw-matters", "draw-matters"), ()),
    ("defausse", ("self-discard-matters", "discarded-type-matters"), ()),
    ("blink", ("flicker",), ()),
    ("vol", ("theft",), ()),
    ("legendaires", ("synergy-legendary",), ()),
    ("politique", ("group-hug", "selective-group-hug"), ()),
)
TRIBU = [k for k, *_ in STYLES].index("tribu")
PRIX_TRIBU = 2                                      # les cartes qui départagent deux tribus d'un même commandant

# les sources d'une couleur pour lancer un sort au tour égal à sa valeur de mana, dans un deck de 37 terrains, selon le
# nombre de symboles de cette couleur (article « Créer sa base de mana », d'après Frank Karsten) ; un sort de plusieurs
# couleurs : une source de plus pour chacune
SOURCES = {1: (18,), 2: (18, 28), 3: (17, 26, 33), 4: (15, 24, 30), 5: (14, 22, 28), 6: (13, 20, 25)}


def sources(cout, mv):
    """« B16G16 » pour {2}{B}{G} : ce que demande chaque couleur du coût (hybrides et phyrexians à part : ils se paient
    autrement)."""
    syms = re.findall(r"\{([^}]+)\}", (cout or "").split(" // ")[0])
    n = {c: syms.count(c) for c in "WUBRG" if syms.count(c)}
    mv = int(mv or 0)
    if not n or mv < 1:
        return ""
    ligne = SOURCES[min(mv, 6)]
    return "".join(f"{c}{ligne[min(k, len(ligne)) - 1] + (len(n) > 1)}" for c, k in n.items())


def duo(x):
    """(code, avec) : comment ce commandant se joue à deux (voir le haut du fichier)."""
    o, t = x.get("o") or "", (x.get("t") or "").split(" // ")[0]
    if "Choose a Background" in o:
        return "bg", ""
    if "Time Lord Doctor" in t:
        return "dr", ""
    if "Doctor's companion" in o:
        return "dc", ""
    m = re.search(r"\bPartner with ([^(\n]+?)\s*(?:\(|$|\n)", o)
    if m:
        return "pa", m.group(1).strip()
    if "Friends forever" in o:
        return "af", ""
    m = re.search(r"\bPartner[—–-]([^\n(]+)", o)
    if m:
        return "pv", m.group(1).strip()
    if re.search(r"(^|\n)Partner( \(|$|\n)", o):
        return "p", ""
    return "", ""


def _masque(ci):
    return sum(1 << "WUBRG".index(c) for c in ci or () if c in "WUBRG")


def _sous_ensembles(compte):
    """compte[m] devient le nombre de cartes dont l'identité est dans m (somme sur les sous-ensembles)."""
    s = list(compte)
    for i in range(5):
        for m in range(32):
            if m >> i & 1:
                s[m] += s[m ^ (1 << i)]
    return s


def ub_seulement(x):
    return not any(len(p) > 7 and not p[7] for p in x.get("pr") or [])


def populaires():
    """{nom: rang} d'après commandants_populaires.json, et [source, date] ; rien si le fichier manque."""
    try:
        with open(POPULAIRES, encoding="utf-8") as f:
            p = json.load(f)
    except (OSError, ValueError):
        return {}, ["", ""]
    return {n: i for i, n in reversed(list(enumerate(p["ordre"])))}, [p.get("source", ""), p.get("date", "")]


def donnees(b, roles, illustration):
    """Le fichier des commandants (voir le haut du fichier). roles : base_telephone._roles (les cartes de la base en
    mémoire, avec leurs étiquettes) ; illustration : base_telephone._illustration."""
    import recherche
    from base_telephone import COMMANDANT, GAME_CHANGER
    rb = recherche.base()
    desc = lambda slugs: set().union(*[recherche._descendants(s) for s in slugs]) if slugs else set()  # noqa: E731
    cmd_tags = [desc(c) for _, c, _ in STYLES]
    exclus = [desc(e) for _, _, e in STYLES]
    slugs = {i: t["s"] for i, t in enumerate(rb["tags"])}
    sous_fr = recherche._sous_types_fr(rb["cartes"])
    sous_types = set(sous_fr)

    # les cartes pas chères de chaque type de créature, par identité de couleur
    par_type = {}
    for x, d in roles:
        t = (x.get("t") or "").split(" // ")[0]
        if x.get("cl") != "legal" or d & GAME_CHANGER or x.get("eur") is None or x["eur"] > PRIX_TRIBU or ub_seulement(x) \
                or not ("Creature" in t or "Kindred" in t):
            continue
        for s in set(t.partition("—")[2].split()):
            par_type.setdefault(s, [0] * 32)[_masque(x.get("ci"))] += 1
    tribus = {}

    def soutien_tribu(s, m):
        if s not in tribus:
            tribus[s] = _sous_ensembles(par_type.get(s, [0] * 32))
        return tribus[s][m]

    def tribu(x):
        """Le type de créature que ce commandant récompense, d'après ses étiquettes typal-<type> (le plus fourni)."""
        types = []
        for i in x["_tg"]:
            s = slugs[i]
            if s.startswith("typal-"):
                nom = "".join(m.capitalize() for m in s[6:].split("-"))
                if nom in sous_types:
                    types.append(nom)
        return max(types, key=lambda s: (soutien_tribu(s, _masque(x.get("ci"))), s)) if types else ""

    pop, source = populaires()
    res = []
    for x, d in roles:
        t = x.get("t") or ""
        if not d & COMMANDANT or x.get("cl") != "legal" or "Background" in t or t == "Legendary Sorcery":
            continue
        m = _masque(x.get("ci"))
        tr = tribu(x)
        styles = sum(1 << i for i in range(len(STYLES)) if (bool(tr) if i == TRIBU else x["_tg"] & (cmd_tags[i] - exclus[i])))
        t0 = t.split(" // ")[0]
        drap = (1 if ub_seulement(x) else 0) | (2 if d & GAME_CHANGER else 0) | (4 if "Planeswalker" in t0 else 0) \
            | (8 if "Vehicle" in t0 or "Spacecraft" in t0 else 0) | (16 if "Creature" in t0 else 0)
        rang = pop.get(x["n"], pop.get(x["n"].split(" // ")[0]))
        code, avec = duo(x)
        fr = x.get("fr") or ""
        res.append(((0, rang) if rang is not None else (1, x.get("rk") or 10 ** 7, x["n"]),
                    [x["n"], "" if fr == x["n"] else fr, illustration(x), (x.get("c") or "").split(" // ")[0],
                     "".join(c for c in "WUBRG" if c in (x.get("ci") or ())), round(x["eur"] * 100) if x.get("eur") is not None else -1,
                     drap, 0, styles, tr, sous_fr.get(tr, "") if tr else "", code, avec,
                     int(x.get("mv") or 0), sources(x.get("c"), x.get("mv"))]))
    res.sort(key=lambda r: r[0])
    for i, (_, r) in enumerate(res):                   # la popularité : la part des commandants moins joués
        r[7] = math.ceil(100 * (len(res) - i) / len(res))
    return dict(v=1, date=b["date"], pop=source, st=[k for k, *_ in STYLES], c=[r for _, r in res],
                ex=mots_a_exclure({r[9] for _, r in res if r[9]}, roles))


def mots_a_exclure(tribus, roles):
    """{tribu: [mots]} : les mots de lignes de type qui contiennent le nom de la tribu (« Rat » dans « Pirate », « Orc »
    dans « Sorcery ») ; la recherche cherche des bouts de mots : le lien « Ses cartes » les exclut."""
    mots = set()
    for x, _ in roles:
        mots.update(re.findall(r"[A-Za-z][A-Za-z'-]*", x.get("t") or ""))
    ex = {tr: sorted(w for w in mots if w != tr and tr.lower() in w.lower()) for tr in tribus}
    return {k: v for k, v in sorted(ex.items()) if v}


# ------------------------------------------------------------------ la popularité, depuis la page d'EDHREC enregistrée
def lire_page(chemin):
    """[(rang, nom, decks)] : le classement d'une page Top Commanders d'EDHREC enregistrée en .mhtml (« page complète »)."""
    import email
    import html
    from email import policy
    with open(chemin, "rb") as f:
        msg = email.message_from_binary_file(f, policy=policy.default)
    t = next(p.get_payload(decode=True).decode("utf-8", "replace") for p in msg.walk() if p.get_content_type() == "text/html")
    texte = html.unescape(re.sub(r"<[^>]+>", "\n", re.sub(r"<(script|style)[^>]*>.*?</\1>", "", t, flags=re.S)))
    lignes = [x.strip() for x in texte.splitlines() if x.strip()]
    nombre = lambda n: float(n.replace(",", "")[:-1]) * (1e3 if n[-1] == "K" else 1e6) if n[-1] in "KM" else float(n.replace(",", ""))  # noqa: E731
    prix = re.compile(r"^(\$[\d.,]+|[\d.,]+\s*\S{0,3})$")
    res, debut = [], None
    for k in range(len(lignes) - 4):
        if lignes[k] == "#" and re.fullmatch(r"[\d,]+", lignes[k + 1]) and lignes[k + 2] == "Rank" and lignes[k + 4] == "Decks":
            if debut is None:                               # le premier : après « Past 2 Years » et la liste des pages
                debut = 1 + max((i for i in range(k) if re.match(r"(Page \d+|Past .+)$", lignes[i])), default=-1)
            # ses lignes : le nom (deux fois), ou pour une carte recto verso le verso, le recto, puis « recto // verso »
            bloc = [x for x in lignes[debut:k] if not prix.match(x) and x != "New"]
            nom = next((x for x in bloc if " // " in x), bloc[0] if bloc else None)
            if nom:
                res.append((int(lignes[k + 1].replace(",", "")), nom, nombre(lignes[k + 3])))
            debut = k + 5
    return sorted(res), msg.get("Date", "")


def ecrire_populaires(chemin):
    classement, date = lire_page(chemin)
    ordre = list(dict.fromkeys(nom for _, nom, _ in classement))
    from email.utils import parsedate_to_datetime
    try:
        jour = parsedate_to_datetime(date).date().isoformat()
    except (TypeError, ValueError):
        jour = ""
    with open(POPULAIRES, "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(source="EDHREC, Top Commanders (2 ans)", date=jour, ordre=ordre), f, ensure_ascii=False, indent=0)
        f.write("\n")
    return len(ordre), classement[-1][0] if classement else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    n, dernier = ecrire_populaires(sys.argv[1])
    print(f"{n} commandants, jusqu'au rang {dernier} ; {POPULAIRES}")
