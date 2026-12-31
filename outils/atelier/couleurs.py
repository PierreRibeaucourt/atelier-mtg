"""Ce que savent faire les couleurs en Commander, pour l'article « Les couleurs en Commander » (app.js › bloc
« forces-couleurs ») : pour chaque identité de couleur, le nombre de cartes de chaque fonction parmi celles que les joueurs
mettent vraiment dans leurs decks, ses commandants et quelques exemples.

Publié avec la base de cartes du site (base_telephone.py › ecrire : couleurs-<empreinte>.json.gz, environ 10 Ko) :
    {v, date, top,
     f: [clé de chaque fonction, dans l'ordre des comptes] (FONCTIONS : les familles de la recherche, recherche.FAMILLES,
        sauf le removal, compté sans les rase-boards : la fonction « spot »),
     n: {identité: [nombre de cartes de chaque fonction]},
     i: [la même chose pour les cartes incolores, que tous les decks peuvent jouer],
     m: {identité: nombre de commandants},
     e: {identité: {fonction: [indices dans c]}},
     c: [[nom, nom français ou "", image]],
     q: {fonction: critères de la recherche qui trouvent exactement les cartes comptées, sans les couleurs (le lien
        « Toute la protection », app.js › lienRechercheArticle y met celles choisies)}}
identité : "W", "UB"… dans l'ordre WUBRG, les 31 qui ont au moins une couleur.
Une carte compte pour une identité quand elle a au moins une couleur et qu'elle y entre (une carte noire compte pour
« B », « BG », « WUB »…). Les cartes comptées : jouables en Commander, ni numériques ni fantaisie, et parmi les TOP
premières du classement EDHREC (rk, publié par Scryfall) : les cartes que les joueurs jouent vraiment, pas les centaines
de vieux sorts que personne ne prend. Les terrains comptent aussi (Boseiju est un removal, Takenuma une récursion) : la
recherche, qui les montre, trouve alors exactement les cartes comptées. Une carte compte dans chacune de ses fonctions :
une fonction de la recherche au moins, et aucune de celles que sa famille met de côté (les tuteurs de terrain : Culture
va chercher des terrains, c'est du ramp).
Commandants : les cartes qui peuvent mener un deck seules (ni Backgrounds ni partenaires obligés), aux couleurs exactes.
Exemples : les plus jouées de chaque fonction dans ces couleurs, terrains mis à part, à PRIX au plus, hors Game Changers
et Universes Beyond, chacune montrée une fois par identité, dans sa fonction principale (PRIORITE : Chemin vers l'exil,
que Scryfall range aussi dans le ramp, est un removal ; Titan solaire, une récursion).
"""
# [clé, famille de la recherche (recherche.FAMILLES) ou fonction (recherche.FONCTIONS)]
FONCTIONS = (("ramp", "Ramp"), ("pioche", "Pioche"), ("removal", "spot"), ("contresorts", "Contresorts"),
             ("balayages", "Balayages"), ("tuteurs", "Tuteurs"), ("recursion", "Recursion"), ("protection", "Protection"))
PRIORITE = ("balayages", "removal", "contresorts", "recursion", "tuteurs", "ramp", "pioche", "protection")
TOP, PRIX, NB = 10000, 2, 4
IDENTITES = ["".join(c for i, c in enumerate("WUBRG") if m >> i & 1) for m in range(1, 32)]


def _ub_seulement(x):
    return not any(len(p) > 7 and not p[7] for p in x["pr"])


def donnees(b, roles, illustration):
    """Le contenu du fichier (voir plus haut). roles : base_telephone._roles (les cartes de la base en mémoire, avec leurs
    étiquettes) ; illustration : base_telephone._illustration."""
    import recherche
    from base_telephone import COMMANDANT, GAME_CHANGER, TERRAIN
    rb = recherche.base()
    F = rb["fonctions"]
    familles = {lib: (fns, sauf) for lib, fns, sauf in recherche.FAMILLES}
    cles = [k for k, _ in FONCTIONS]
    # chaque fonction : les fonctions de la recherche dont il en faut une (sans celles contenues dans une autre : « Mana
    # rock » est déjà du « Ramp »), et les étiquettes qui l'écartent
    defs = []
    for _, f in FONCTIONS:
        fns, sauf = familles.get(f) or ([f], [])
        fns = [a for a in fns if not any(a != c and F[a] <= F[c] and (F[a] != F[c] or fns.index(c) < fns.index(a)) for c in fns)]
        defs.append((fns, sauf))
    tags = [set().union(*(F[a] for a in fns)) for fns, _ in defs]
    hors = [set().union(set(), *(recherche._descendants(s) for s in sauf)) for _, sauf in defs]
    q = {k: "fn=" + ",".join(["|".join(fns)] + ["-" + s for s in sauf]) + f"&top={TOP}"
         for k, (fns, sauf) in zip(cles, defs)}
    rang = [PRIORITE.index(k) for k in cles]
    n = {s: [0] * len(FONCTIONS) for s in IDENTITES}
    inc = [0] * len(FONCTIONS)
    m = {s: 0 for s in IDENTITES}
    candidats = {s: [[] for _ in FONCTIONS] for s in IDENTITES}
    vus = set()
    for x, d in sorted(roles, key=lambda xd: xd[0].get("rk") or 10 ** 7):
        if x.get("cl") != "legal" or x["n"] in vus:
            continue
        vus.add(x["n"])                                  # deux cartes du même nom (un jeton…) : la plus jouée
        ci = "".join(c for c in "WUBRG" if c in (x.get("ci") or ()))
        t = (x.get("t") or "").split(" // ")[0]
        if d & COMMANDANT and ci and "Background" not in t and "partner with" not in (x.get("o") or "").lower():
            m[ci] += 1
        if not x.get("rk") or x["rk"] > TOP:
            continue
        fns = [j for j, tg in enumerate(tags) if x["_tg"] & tg and not x["_tg"] & hors[j]]
        if not fns:
            continue
        if not ci:
            for j in fns:
                inc[j] += 1
            continue
        montrable = not d & (TERRAIN | GAME_CHANGER) and x.get("eur") is not None and x["eur"] <= PRIX and not _ub_seulement(x)
        for s in IDENTITES:
            if set(ci) <= set(s):
                for j in fns:
                    n[s][j] += 1
                if montrable:
                    candidats[s][min(fns, key=rang.__getitem__)].append(x)
    cartes, indices, e = [], {}, {}

    def indice(x):
        if x["n"] not in indices:
            fr = x.get("fr") or ""
            indices[x["n"]] = len(cartes)
            cartes.append([x["n"], "" if fr == x["n"] else fr, illustration(x)])
        return indices[x["n"]]

    for s in IDENTITES:
        e[s] = {}
        for j, k in enumerate(cles):
            garde = []
            for x in candidats[s][j]:                    # déjà rangées des plus jouées aux moins jouées
                if illustration(x):
                    garde.append(indice(x))
                    if len(garde) == NB:
                        break
            e[s][k] = garde
    return dict(v=1, date=b["date"], top=TOP, f=cles, n=n, i=inc, m=m, e=e, c=cartes, q=q)
