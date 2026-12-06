"""Mes classeurs : les cartes que j'ai en dehors des decks, rangées dans un ou plusieurs classeurs que je nomme.

Un fichier par classeur dans Classeur/, à la racine, hors du dépôt : « classeur.txt » pour le classeur « Classeur »,
« <nom>.txt » pour les autres. Une carte par ligne, « quantité nom anglais » (« 1 Sol Ring »), triées par nom : un
classeur se colle tel quel dans Archidekt, Moxfield ou l'Atelier. Les lignes « # … » du début sont des notes, gardées.

La collection, c'est les classeurs plus les cartes que j'ai dans les decks (decks.possedees, l'onglet Achats). Un
exemplaire est à un seul endroit : une carte que j'ai, retirée d'un deck, retourne dans un classeur (ranger). Même
calcul dans l'appli (moteur.js, pages.js › index, telephone.js).
"""
import csv
import os
import re
import threading
import unicodedata
from collections import Counter

import decks

DEFAUT = "Classeur"                                     # le classeur de départ : Classeur/classeur.txt
DOSSIER = os.path.join(decks.RACINE, "Classeur")
FICHIER = os.path.join(DOSSIER, "classeur.txt")
_verrou = threading.Lock()


def cle_tri(s):
    """Ordre des classeurs, le même que l'appli (moteur.js › cleTri) : sans accents ni majuscules."""
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c)).lower()


def _fichiers():
    """{nom du classeur: nom du fichier} : les .txt de Classeur/."""
    try:
        fs = [f for f in os.listdir(DOSSIER) if f.endswith(".txt") and not f.startswith(".")
              and os.path.isfile(os.path.join(DOSSIER, f))]
    except OSError:
        return {}
    return {(DEFAUT if f[:-4].lower() == DEFAUT.lower() else f[:-4]): f for f in fs}


def noms():
    """Les classeurs : « Classeur » d'abord, puis les autres par ordre alphabétique."""
    return sorted(_fichiers(), key=lambda x: (x != DEFAUT, cle_tri(x)))


def defaut():
    """Le classeur où va une carte quand on n'en choisit pas : le premier (« Classeur » s'il n'y en a aucun)."""
    return (noms() or [DEFAUT])[0]


def _chemin(nom):
    f = _fichiers().get(nom) or next((v for k, v in _fichiers().items() if k.lower() == nom.lower()), None)
    return os.path.join(DOSSIER, f or ("classeur.txt" if nom.lower() == DEFAUT.lower() else nom + ".txt"))


def _choisi(nom):
    """Le classeur demandé (None : le premier) ; une erreur s'il n'existe pas."""
    if nom is None or nom == "":
        return defaut()
    nom = str(nom)
    vrai = next((k for k in _fichiers() if k.lower() == nom.lower()), None)
    if vrai:
        return vrai
    if nom.lower() == DEFAUT.lower() and not _fichiers():
        return DEFAUT
    raise ValueError(f"classeur introuvable : {nom}")


def _choisi_ou_defaut(nom):
    """Pour une carte qui sort d'un deck : un classeur supprimé entre-temps, c'est le premier (la carte n'est pas perdue)."""
    try:
        return _choisi(nom)
    except ValueError:
        return defaut()


def _lire(nom=DEFAUT):
    """(notes du début du fichier, Counter nom → exemplaires)."""
    try:
        with open(_chemin(nom), encoding="utf-8") as f:
            lignes = f.read().splitlines()
    except OSError:
        return [], Counter()
    notes = []
    for l in lignes:
        if not l.startswith("#"):
            break
        notes.append(l)
    cartes = Counter()
    for e in decks.lire_lignes([l for l in lignes if not l.lstrip().startswith(("#", "//"))]):
        cartes[e["nom"]] += e["n"]
    return notes, cartes


def _ecrire(nom, notes, cartes):
    os.makedirs(DOSSIER, exist_ok=True)
    lignes = [f"{n} {c}" for c, n in sorted(cartes.items(), key=lambda x: x[0].lower()) if n > 0]
    with open(_chemin(nom), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(notes + ([""] if notes else []) + lignes) + "\n")


def par_classeur():
    """{classeur: {nom anglais: exemplaires}}, dans l'ordre des classeurs."""
    return {nom: dict(_lire(nom)[1]) for nom in noms()}


def cartes():
    """{nom anglais: exemplaires}, tous les classeurs ensemble."""
    tout = Counter()
    for c in par_classeur().values():
        tout.update(c)
    return dict(tout)


# ---------------------------------------------------------------- créer, renommer, supprimer un classeur
RESERVES = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(1, 10)), *(f"lpt{i}" for i in range(1, 10))}


def nom_valide(nom, sauf=None):
    """Le nom nettoyé d'un nouveau classeur (ou d'un classeur renommé : sauf = son nom actuel), ou une erreur."""
    nom = " ".join(str(nom or "").split())
    if not nom:
        raise ValueError("donne un nom au classeur")
    if len(nom) > 60:
        raise ValueError("nom trop long : 60 caractères au plus")
    if re.search(r'[<>:"/\\|?*]', nom) or nom.startswith(".") or nom.endswith(".") or any(ord(c) < 32 for c in nom):
        raise ValueError('le nom ne peut pas contenir < > : " / \\ | ? * ni commencer ou finir par un point')
    if nom.lower() in RESERVES:
        raise ValueError("Windows refuse ce nom")
    if any(k.lower() == nom.lower() for k in _fichiers() if sauf is None or k.lower() != str(sauf).lower()):
        raise ValueError(f"le classeur « {nom} » existe déjà")
    return nom


def creer(nom):
    with _verrou:
        nom = nom_valide(nom)
        _ecrire(nom, [], Counter())
        return DEFAUT if nom.lower() == DEFAUT.lower() else nom


def renommer(nom, nouveau):
    with _verrou:
        nom = _choisi(nom)
        nouveau = nom_valide(nouveau, sauf=nom)
        if nouveau.lower() == nom.lower():      # une majuscule seulement : rien ne change (Windows, et la synchro)
            return nom
        a = _chemin(nom)
        b = os.path.join(DOSSIER, "classeur.txt" if nouveau.lower() == DEFAUT.lower() else nouveau + ".txt")
        os.replace(a, b)
        return DEFAUT if nouveau.lower() == DEFAUT.lower() else nouveau


def supprimer(nom, vers=None):
    """Supprime le classeur ; ses cartes vont dans le classeur « vers » (aucun : elles quittent la collection)."""
    with _verrou:
        nom = _choisi(nom)
        notes, c = _lire(nom)
        if vers:
            vers = _choisi(vers)
            if vers == nom:
                raise ValueError("ses cartes doivent aller dans un autre classeur")
            n2, c2 = _lire(vers)
            c2.update(c)
            _ecrire(vers, n2, c2)
        if os.path.exists(_chemin(nom)):
            os.remove(_chemin(nom))


# titres de section d'une liste exportée (MTG Arena : « Commander », « Deck », « Sideboard » ; Moxfield : « SIDEBOARD: ») :
# pas des cartes
SECTIONS = {"about", "commander", "commandant", "companion", "compagnon", "deck", "main", "mainboard", "sideboard", "réserve",
            "maybeboard", "considering", "tokens"}


def lire_liste(texte):
    """Une liste collée (Archidekt, Moxfield, MTG Arena, « 1 Sol Ring » ou juste « Sol Ring ») : Counter nom → exemplaires."""
    lignes = [l if re.match(r"\s*(SB:\s*)?\d", l) else "1 " + l.strip()
              for l in texte.splitlines() if l.strip() and not l.lstrip().startswith(("#", "//"))
              and l.strip().rstrip(":").strip().lower() not in SECTIONS]
    c = Counter()
    for e in decks.lire_lignes(lignes):
        c[e["nom"]] += e["n"]
    return c


# colonnes des collections exportées en CSV : ManaBox (Name, Quantity), Moxfield et Deckbox (Count, Name), Archidekt
# (Quantity, Name), Dragon Shield (Quantity, Card Name, après une ligne « sep=, »), TCGplayer (Quantity, Simple Name : son
# Name dit aussi la version, « Ancient Tomb (Borderless) »), Cardmarket (English Name, Amount, séparées par « ; »)…
COL_NOM = ("simple name", "name", "english name", "card name", "card", "card_name", "cardname", "nom")
COL_QTE = ("quantity", "count", "qty", "quantité", "quantite", "qté", "amount", "copies")


def lire_csv(texte):
    """Une collection exportée en CSV par une autre appli : Counter nom → exemplaires. None si ce n'est pas un CSV
    avec une colonne de noms (une liste « 1 Sol Ring », par exemple)."""
    lignes = texte.lstrip("﻿").splitlines()
    if lignes and lignes[0].lower().startswith("sep="):
        lignes = lignes[1:]
    if not lignes:
        return None
    sep = max((",", ";", "	"), key=lignes[0].count)
    if not lignes[0].count(sep):
        return None
    lecteur = csv.reader(lignes, delimiter=sep)
    cols = [c.strip().lower() for c in next(lecteur)]
    i_nom = next((cols.index(c) for c in COL_NOM if c in cols), None)
    if i_nom is None:
        return None
    i_qte = next((cols.index(c) for c in COL_QTE if c in cols), None)
    res = Counter()
    for r in lecteur:
        if len(r) <= i_nom or not r[i_nom].strip():
            continue
        try:
            n = int(float(r[i_qte])) if i_qte is not None and i_qte < len(r) and r[i_qte].strip() else 1
        except ValueError:
            n = 1
        if n > 0:
            res[r[i_nom].strip()] += n
    return res


def lire_fichier(texte):
    """Un fichier exporté (CSV d'une collection) ou une liste (« 1 Sol Ring ») : Counter nom → exemplaires."""
    c = lire_csv(texte)
    return lire_liste(texte) if c is None else c


def remplacer(cartes_, classeur=None):
    """Le classeur devient exactement ces cartes ({nom: exemplaires}), notes du début gardées."""
    with _verrou:
        classeur = _choisi(classeur)
        notes, _ = _lire(classeur)
        _ecrire(classeur, notes, Counter({k: v for k, v in cartes_.items() if v > 0}))


def ajouter(ajouts, classeur=None):
    """ajouts : {nom: exemplaires en plus} dans ce classeur (aucun : le premier). Renvoie ses cartes."""
    with _verrou:
        classeur = _choisi(classeur)
        notes, c = _lire(classeur)
        for nom, n in ajouts.items():
            c[nom] += max(0, int(n))
        _ecrire(classeur, notes, c)
        return dict(c)


def fixer(nom, n, classeur=None):
    """Le nombre d'exemplaires d'une carte dans ce classeur (0 : elle en sort). Renvoie ses cartes."""
    with _verrou:
        classeur = _choisi(classeur)
        notes, c = _lire(classeur)
        c[nom] = max(0, int(n))
        if not c[nom]:
            del c[nom]
        _ecrire(classeur, notes, c)
        return dict(c)


# ---------------------------------------------------------------- la collection : les classeurs et les decks
_index = {"sig": None, "res": None}


def _signature():
    """Ce dont dépend index() : les fichiers des classeurs, la liste et les achats de chaque deck (chemin, date, taille)."""
    ps = [os.path.join(DOSSIER, f) for f in sorted(_fichiers().values())]
    for d in decks.dossiers():
        ps += [os.path.join(decks.RACINE, d, decks.FICHIER), os.path.join(decks.RACINE, d, decks.ACHATS)]
    s = []
    for p in ps:
        try:
            st = os.stat(p)
            s.append((p, st.st_mtime_ns, st.st_size))
        except OSError:
            s.append((p, None, None))
    return tuple(s)


def index(copie=True):
    """Où sont mes cartes : {nom: {"classeur": exemplaires dans les classeurs, "classeurs": {classeur: exemplaires},
    "decks": [[deck, exemplaires joués, exemplaires que j'ai]]}}. Les decks comptent hors Maybeboard et sans les
    terrains de base ; « que j'ai » vient de l'onglet Achats. Les cartes retirées d'un deck par un autre chemin que
    l'Atelier (Claude, un éditeur de texte) retournent d'abord au classeur.
    Gardé tant qu'aucun de ces fichiers ne change (une recherche le lit à chaque fois, même avec 100 decks) ;
    copie=False : l'index gardé lui-même, à ne pas modifier."""
    if _signature() != _index["sig"]:
        complet = ranger_partout()
        avant = _signature()
        _index.update(res=_calculer(), sig=None)
        if complet and _signature() == avant:       # rien n'a bougé pendant le calcul : gardé pour la prochaine fois
            _index["sig"] = avant
    res = _index["res"]
    if not copie:
        return res
    return {nom: {"classeur": v["classeur"], "classeurs": dict(v["classeurs"]), "decks": [list(x) for x in v["decks"]]}
            for nom, v in res.items()}


def _calculer():
    res = {}
    for cl, c in par_classeur().items():
        for nom, n in c.items():
            x = res.setdefault(nom, {"classeur": 0, "classeurs": {}, "decks": []})
            x["classeur"] += n
            x["classeurs"][cl] = n
    for deck in decks.dossiers():
        p = os.path.join(decks.RACINE, deck, decks.FICHIER)
        if not os.path.exists(p):
            continue
        besoin = Counter()
        for e in decks.lire(p):
            if decks.categorie(e) != "Maybeboard" and e["nom"] not in decks.BASES:
                besoin[e["nom"]] += e["n"]
        poss = decks.possedees(deck)
        for nom, n in besoin.items():
            res.setdefault(nom, {"classeur": 0, "classeurs": {}, "decks": []})["decks"].append(
                [deck, n, min(n, int(poss.get(nom) or 0))])
    return res


def ranger(deck, classeur=None):
    """Les exemplaires que j'avais dans ce deck et qui n'y sont plus (retirés de la liste, ou moins nombreux)
    retournent dans ce classeur (aucun : le premier). Renvoie {nom: exemplaires rangés}."""
    o = decks.orphelines(deck)
    if not o:
        return {}
    classeur = _choisi_ou_defaut(classeur)
    decks.retirer_possedees(deck, o)          # d'abord le deck : une coupure entre les deux perd la carte, sans doublon
    with _verrou:
        notes, c = _lire(classeur)
        c.update(o)
        _ecrire(classeur, notes, c)
    return o


def ranger_partout():
    """ranger() pour chaque deck, sauf pendant une synchronisation avec le compte (les fichiers d'un deck peuvent alors
    arriver l'un après l'autre) : False, rien n'a été rangé."""
    import compte
    if not compte._verrou.acquire(blocking=False):
        return False
    try:
        for deck in decks.dossiers():
            try:
                ranger(deck)
            except (OSError, ValueError):
                pass
        return True
    finally:
        compte._verrou.release()


def vider_deck(deck, classeur=None):
    """Avant de supprimer un deck : toutes les cartes que j'y ai retournent dans ce classeur. Renvoie {nom: n}."""
    poss, ex = decks.possedees(deck), decks.exemplaires(deck)
    sortent = {n: min(int(k or 0), ex.get(n, 0)) for n, k in poss.items() if n not in decks.BASES}
    sortent = {n: k for n, k in sortent.items() if k > 0}
    if not sortent:
        return {}
    classeur = _choisi_ou_defaut(classeur)
    decks.retirer_possedees(deck, sortent)
    with _verrou:
        notes, c = _lire(classeur)
        c.update(sortent)
        _ecrire(classeur, notes, c)
    return sortent


def deplacer(nom, n, de, vers):
    """n exemplaires de la carte passent d'un endroit à l'autre : {"classeur": nom} ou {"deck": dossier}. Un classeur ne
    donne que ce qu'il a, un deck que ce que j'y ai ; un deck ne reçoit que ce qu'il joue. Renvoie le nombre déplacé."""
    n = max(0, int(n))
    lieux = [x for x in (de, vers) if isinstance(x, dict)]
    if len(lieux) != 2 or any(("classeur" in x) == ("deck" in x) for x in lieux):
        raise ValueError("deplacer : de et vers sont {classeur} ou {deck}")
    for x in lieux:
        if "deck" in x and x["deck"] not in decks.dossiers():
            raise ValueError(f"deck introuvable : {x['deck']}")
    with _verrou:
        if "classeur" in de:
            de = {"classeur": _choisi(de["classeur"])}
            n = min(n, _lire(de["classeur"])[1].get(nom, 0))
        else:
            n = min(n, int(decks.possedees(de["deck"]).get(nom) or 0))
        if "classeur" in vers:
            vers = {"classeur": _choisi(vers["classeur"])}
        else:
            ex, poss = decks.exemplaires(vers["deck"]), decks.possedees(vers["deck"])
            n = min(n, ex.get(nom, 0) - int(poss.get(nom) or 0))
        if de == vers or n <= 0:
            return 0
        if "classeur" in de:
            notes, c = _lire(de["classeur"])
            c[nom] -= n
            if c[nom] <= 0:
                del c[nom]
            _ecrire(de["classeur"], notes, c)
        else:
            decks.retirer_possedees(de["deck"], {nom: n})
        if "classeur" in vers:
            notes, c = _lire(vers["classeur"])
            c[nom] += n
            _ecrire(vers["classeur"], notes, c)
        else:
            poss = decks.possedees(vers["deck"])
            decks.marquer(vers["deck"], {nom: int(poss.get(nom) or 0) + n})
    return n
