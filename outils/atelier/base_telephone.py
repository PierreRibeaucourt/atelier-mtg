"""La base de cartes de l'appli du téléphone : celle de la recherche du PC (recherche.py), allégée, publiée avec l'appli.

    python outils/atelier/base_telephone.py <dossier>        (le dossier base/ du site du téléphone)

Refait d'abord la base si besoin, comme l'Atelier (recherche.verifier : chaque semaine, ou dès qu'une édition a de
nouvelles cartes ; base_cartes.json.gz, gardé d'une fois sur l'autre par le dépôt qui publie l'appli), puis écrit
<dossier>/cartes-<empreinte>.json.gz, <dossier>/noms-<empreinte>.json.gz (les noms des cartes, pour l'aperçu au
survol : telephone.js › nomsCartes), ceux des articles (gabarit, exemples, terrains : terrains.py, commandants :
commandants.py, couleurs : couleurs.py, précons : precons.py) et <dossier>/index.json ({format, fichier, date, taille,
nb, noms, gabarit, exemples, terrains, commandants, couleurs, precons}). Le téléphone
la télécharge une fois, puis seulement quand elle change (static/telephone/cartes.js la lit et y cherche).

Allégée : les champs vides ne sont pas écrits, ni l'identifiant Oracle ; chaque impression garde l'identifiant de son
image chez Scryfall au lieu de son chemin ; les descriptions des fonctions sont raccourcies.
"""
import gzip
import hashlib
import json
import os
import re
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [ICI, os.path.dirname(ICI)]
FORMAT = 1                          # static/telephone/cartes.js › FORMAT
GARDER = ("n", "c", "mv", "t", "o", "co", "ci", "p", "e", "l", "pt", "lay", "lg", "gc", "rk", "spe", "fr", "tf", "of", "eur",
          "foil", "s0", "d0", "dig", "fun", "ts", "im", "imd", "tg", "cm", "pa", "cl", "pm")
IMAGE = re.compile(r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg")


def _image(chemin):
    m = IMAGE.search(chemin or "")
    return m.group(1) if m else ""


def _nombre(v):
    return int(v) if isinstance(v, float) and v.is_integer() else v


def alleger(b):
    cartes = []
    for x in b["cartes"]:
        y = {}
        for k in GARDER:
            v = x.get(k)
            if v is None or v == "" or v == [] or v is False or (k in ("mv", "im") and v == 0):
                continue
            y[k] = _nombre(v)
        y["pr"] = [[p[0], p[1], p[2], p[3], p[4], _image(p[5]), p[6], p[7], *p[8:9]] for p in x["pr"]]
        if y["pr"] == []:
            del y["pr"]
        cartes.append(y)
    tags = [dict(s=t["s"], **({"d": t["d"][:100]} if t.get("d") else {}), **({"e": t["e"]} if t.get("e") else {})) for t in b["tags"]]
    return dict(format=FORMAT, date=b["date"], date_fr=b.get("date_fr"), cartes=cartes, tags=tags, editions=b["editions"])


# le rôle d'une carte dans le gabarit d'un deck Commander (app.js › GABARIT_ROLES), d'après ses familles (recherche.FAMILLES)
TERRAIN, RAMP, PIOCHE, REPONSE, BALAYAGE, GAME_CHANGER, BANNIE, COMMANDANT = 1, 2, 4, 8, 16, 32, 64, 128


def _roles(b):
    """[(carte, drapeaux)] : chaque carte jouable en Commander (ou bannie), avec son rôle dans le gabarit. None sans la base
    en mémoire (recherche.base), ou si elle n'est pas celle-ci."""
    import recherche
    rb = recherche.base()
    if not rb or rb.get("date") != b.get("date"):
        return None
    jouables = [x for x in rb["cartes"] if x["spe"] not in recherche.HORS_JEU and not x["dig"] and not x["fun"]
                and x.get("cl") in ("legal", "banned")]
    recherche.fonctions_cartes([])                      # les étiquettes de chaque famille (rb["familles"]), une fois
    res = []
    for x in jouables:                                  # par carte, pas par nom : deux cartes portent parfois le même
        fam = {lib for lib, tags in rb["familles"] if x["_tg"] & tags}
        d = (TERRAIN if "Land" in (x.get("t") or "").split(" // ")[0] else 0) \
            | (RAMP if "Ramp" in fam else 0) | (PIOCHE if "Pioche" in fam else 0) \
            | (BALAYAGE if "Balayages" in fam else REPONSE if fam & {"Removal", "Contresorts"} else 0) \
            | (GAME_CHANGER if x.get("gc") else 0) | (BANNIE if x.get("cl") == "banned" else 0) \
            | (COMMANDANT if x.get("cm") else 0)
        res.append((x, d))
    return res


def _illustration(x):
    """L'image d'une carte dans un article : une impression ordinaire (ni Universes Beyond, ni promo, prix fiable), en
    français s'il y en a une, la moins chère, puis la plus récente (x["pr"] va des plus récentes aux plus anciennes)."""
    pr = [p for p in x["pr"] if p[5]]
    if not pr:
        return ""
    drap = lambda p: p[8] if len(p) > 8 else 0
    p = min(pr, key=lambda p: (bool(p[7]), bool(drap(p) & 4), bool(drap(p) & 2), p[6] != "fr", p[4] is None, p[4] or 0))
    return _image(p[5])


def _gz(donnees):
    return gzip.compress(json.dumps(donnees, ensure_ascii=False, separators=(",", ":")).encode(), compresslevel=9, mtime=0)


def gabarit(b, roles=None):
    """Pour les articles du site (app.js › blocs « analyse » et « gabarit ») : chaque carte jouable, avec son rôle dans le
    gabarit d'un deck Commander et son prix, ≈ 300 Ko au lieu des 10 Mo de la base. {v, date, c: [[nom, nom français
    ou "", drapeaux, prix en centimes, (image, pour qui peut être commandant : la couverture du deck analysé)]]}.
    None sans la base en mémoire (recherche.base), ou si elle n'est pas celle-ci."""
    roles = roles if roles is not None else _roles(b)
    if roles is None:
        return None
    cartes = []
    for x, d in roles:
        fr = x.get("fr") or ""
        cartes.append([x["n"], "" if fr == x["n"] else fr, d, round((x.get("eur") or 0) * 100)]
                      + ([_illustration(x)] if d & COMMANDANT else []))
    return _gz(dict(v=1, date=b["date"], c=cartes))


# les exemples du gabarit (app.js › blocGabarit) : pour chaque identité de couleur, les cartes les plus jouées (EDHREC) de
# chaque rôle, à 2 € au plus comme les liens « Cartes » du bloc, hors Game Changers et Universes Beyond. Les cartes des couleurs choisies d'abord,
# les incolores ensuite s'il en manque ; les commandants ont exactement les couleurs choisies (jusqu'à 5 € s'il en manque,
# plus chers ensuite : quatre couleurs). Une carte n'est montrée que dans son rôle principal, dans l'ordre des familles (recherche.FAMILLES) :
# Chemin vers l'exil est une réponse, pas du ramp.
ROLES_EXEMPLES = (("commandant", COMMANDANT), ("terrains", TERRAIN), ("ramp", RAMP), ("pioche", PIOCHE),
                  ("reponses", REPONSE), ("balayages", BALAYAGE))
PRIX_EXEMPLES, PRIX_COMMANDANTS, NB_EXEMPLES = 2, 5, 4


def _role_principal(d):
    return TERRAIN if d & TERRAIN else next((r for r in (BALAYAGE, REPONSE, RAMP, PIOCHE) if d & r), 0)


def exemples(b, roles=None):
    """{v, date, c: [[nom, nom français ou "", image]], e: {identité ("" : toutes les couleurs, sinon "BR"…, dans l'ordre
    WUBRG): {rôle: [indices dans c]}}}, en gzip ; None sans la base (voir gabarit)."""
    roles = roles if roles is not None else _roles(b)
    if roles is None:
        return None
    candidates = sorted(((x, d) for x, d in roles if x.get("cl") == "legal" and not d & GAME_CHANGER and x.get("rk")
                         and x.get("eur") is not None and "Basic" not in (x.get("t") or "")
                         and any(len(p) > 7 and not p[7] for p in x["pr"])),          # hors Universes Beyond
                        key=lambda xd: (xd[0]["eur"] > PRIX_EXEMPLES, xd[0]["eur"] > PRIX_COMMANDANTS, xd[0]["rk"]))
    par_role = {k: [(x, set(x.get("ci") or ())) for x, d in candidates
                    if (d & drap if k == "commandant" else _role_principal(d) == drap and x["eur"] <= PRIX_EXEMPLES)]
                for k, drap in ROLES_EXEMPLES}
    cartes, indices, e = [], {}, {}

    def indice(x):
        if x["n"] not in indices:
            fr = x.get("fr") or ""
            indices[x["n"]] = len(cartes)
            cartes.append([x["n"], "" if fr == x["n"] else fr, _illustration(x)])
        return indices[x["n"]]

    for masque in range(32):
        s = {c for i, c in enumerate("WUBRG") if masque >> i & 1}
        ident = "".join(c for c in "WUBRG" if c in s)
        e[ident] = {}
        for k, _ in ROLES_EXEMPLES:
            if k == "commandant":
                choix = [x for x, ci in par_role[k] if not s or ci == s]
            else:
                dedans = [(x, ci) for x, ci in par_role[k] if ci <= s or not s]
                choix = [x for x, ci in dedans if ci & s or not s] + [x for x, ci in dedans if s and not ci]
            vus, garde = set(), []
            for x in choix:
                if x["n"] not in vus and _illustration(x):
                    vus.add(x["n"])
                    garde.append(indice(x))
                    if len(garde) == NB_EXEMPLES:
                        break
            e[ident][k] = garde
    return _gz(dict(v=1, date=b["date"], c=cartes, e=e))


def ecrire(b, dossier):
    os.makedirs(dossier, exist_ok=True)
    donnees = json.dumps(alleger(b), ensure_ascii=False, separators=(",", ":")).encode()
    gz = gzip.compress(donnees, compresslevel=9, mtime=0)
    nom = f"cartes-{hashlib.sha1(gz).hexdigest()[:12]}.json.gz"
    with open(os.path.join(dossier, nom), "wb") as f:
        f.write(gz)
    index = dict(format=FORMAT, fichier=nom, date=b["date"], taille=len(gz), nb=len(b["cartes"]))
    # les noms de toutes les cartes, pour reconnaître une carte citée (la discussion avec Claude sur le site : les
    # cartes qu'il propose ne sont dans aucun deck) : ceux de l'Atelier du PC (recherche.noms_cites), environ 570 Ko
    import recherche
    noms = gzip.compress(json.dumps(recherche.calculer_cites(b), ensure_ascii=False, separators=(",", ":")).encode(),
                         compresslevel=9, mtime=0)
    index["noms"] = f"noms-{hashlib.sha1(noms).hexdigest()[:12]}.json.gz"
    with open(os.path.join(dossier, index["noms"]), "wb") as f:
        f.write(noms)
    roles = _roles(b)
    import terrains
    import commandants
    t = _gz(terrains.donnees(b, roles, _illustration)) if roles is not None else None
    import couleurs
    cm = _gz(commandants.donnees(b, roles, _illustration)) if roles is not None else None
    co = _gz(couleurs.donnees(b, roles, _illustration)) if roles is not None else None
    import precons
    pc = precons.donnees(b, roles, _illustration) if roles is not None else None
    for cle, g in (("gabarit", gabarit(b, roles)), ("exemples", exemples(b, roles)), ("terrains", t), ("commandants", cm),
                   ("couleurs", co), ("precons", _gz(pc) if pc else None)):
        if g:
            index[cle] = f"{cle}-{hashlib.sha1(g).hexdigest()[:12]}.json.gz"
            with open(os.path.join(dossier, index[cle]), "wb") as f:
                f.write(g)
    with open(os.path.join(dossier, "index.json"), "w", encoding="utf-8") as f:
        json.dump(index, f)
    return index


if __name__ == "__main__":
    import recherche
    sys.stdout.reconfigure(encoding="utf-8")
    b0 = recherche.base() or {}
    avant = b0.get("date")
    # base d'avant les drapeaux des impressions (recherche.py, p[8]) : refaite tout de suite, sans attendre la semaine
    sans_drapeaux = any(len(p) < 9 for x in (b0.get("cartes") or [])[:500] for p in x["pr"])
    try:
        recherche.construire() if sans_drapeaux else recherche.verifier()
    except Exception as e:                     # Scryfall injoignable : la base d'avant fera l'affaire
        recherche.etat["erreur"] = str(e)
    if recherche.etat["erreur"]:
        print("base :", recherche.etat["erreur"])
    b = recherche._lire_fichier()
    if not b:
        print("pas de base de cartes : l'appli est publiée sans elle")
        sys.exit(0)
    i = ecrire(b, os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "base"))
    print(f"{i['fichier']} : {i['nb']} cartes, {i['taille'] // 1024} Ko" + (" (refaite)" if b["date"] != avant else ""))
    if os.environ.get("GITHUB_OUTPUT"):        # la recette ne garde la base pour la fois suivante que si elle a changé
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"refaite={'oui' if b['date'] != avant else 'non'}\n")
