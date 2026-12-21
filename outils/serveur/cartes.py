"""Les pages des cartes (https://atelier-mtg.com/fr/cartes/<adresse>/) : une adresse par carte, tirée de son nom anglais
(« Portcullis » → portcullis), pour la garder en favori ou l'envoyer. Pages en noindex, hors du plan du site.

La page est le modèle fr/modeles/carte.html (site_atelier.py › modele_carte) rempli par fr/cartes/index.php avec la
fiche de la carte, lue dans cartes.sqlite : ce module la fabrique à partir de la base de cartes de l'appli
(base_telephone.py, publiée sur app.atelier-mtg.com/base/), la même que celle de la recherche du site. Connecté, la
page renvoie vers l'appli (#/carte/<adresse>), qui la montre avec sa propre base.

    python cartes.py --maj [--sortie chemin.sqlite]     (cron : refait la base quand la base de l'appli a changé)
    python cartes.py --construire base.json.gz chemin.sqlite

La même adresse que l'appli (app.js › slugCarte, cartes.js › slugCarte, recherche.py › slug_carte) : garder les trois
identiques. Deux cartes du même nom (un jeton et la carte) : la carte jouable, puis la plus jouée. Une carte à deux
faces répond aussi au nom de sa première face (renvoi vers son adresse).
"""
import gzip
import html
import json
import os
import re
import sqlite3
import sys
import time
import unicodedata
import urllib.request

BASE = "https://app.atelier-mtg.com/base/"
SITE = "https://atelier-mtg.com/fr/cartes/"
HORS_JEU = {"TK", "DUN", "PN", "SC", "CH", "HE", "CO", "ME"}           # cartes.js › HORS_JEU : jetons, donjons, plans…
BASES_FR = {"Mountain": "Montagne", "Swamp": "Marais", "Island": "Île", "Plains": "Plaine", "Forest": "Forêt",
            "Wastes": "Désolation"}
ENTETES = {"User-Agent": "atelier-mtg (pages des cartes)"}
MODELE = ("@@TITRE@@", "@@DESCRIPTION@@", "@@URL@@", "@@IMAGE@@", "@@ALT@@", "@@SLUG@@", '"@@CARTE@@"')


def slug(nom):
    """L'adresse d'une carte : « Urza's Saga » → urzas-saga, « Fire // Ice » → fire-ice, « Æther Vial » → aether-vial."""
    s = re.sub(r"['’‘]", "", str(nom or "")).replace("Æ", "Ae").replace("æ", "ae").replace("Œ", "Oe").replace("œ", "oe")
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def _image(u, taille="normal"):
    return f"https://cards.scryfall.io/{taille}/front/{u[0]}/{u[1]}/{u}.jpg" if u else ""


def sortie(x, editions):
    """La fiche d'une carte, comme un résultat de la recherche (cartes.js › sortie, recherche.py › _sortie)."""
    pr = x.get("pr") or []
    p = pr[x.get("im") or 0] if pr and (x.get("im") or 0) < len(pr) else None
    ed = editions.get(p[0], {}) if p else {}
    of = x.get("of") or ""
    return dict(nom=x["n"], fr=x.get("fr") or "", cout=x.get("c") or "", mv=x.get("mv") or 0, type=x.get("t") or "",
                type_fr=x.get("tf") or "", texte=x.get("o") or "", texte_fr=of if len(re.sub(r"[^\w]", "", of)) > 3 else "",
                pt=x.get("pt") or "", couleurs=list(x.get("ci") or ""), gc=bool(x.get("gc")), prix=x.get("eur"),
                foil=bool(x.get("foil")), legal="legal" if "commander" in (x.get("lg") or []) else "", rang=x.get("rk"),
                image=_image(p[5]) if p else "", petite=_image(p[5], "small") if p else "",
                image_dos=f"https://cards.scryfall.io/normal/{x['imd']}" if x.get("imd") else "",
                commandant=bool(x.get("cm")), partenaire=bool(x.get("pa")),
                edition=dict(set=p[0], num=p[1], rarete=p[2], nom=ed.get("fr") or ed.get("n") or p[0].upper(),
                             annee=(p[3] or "")[:4], icone=ed.get("ic") or "") if p else None,
                versions=len(pr), dans=None, slug=slug(x["n"]))


def _preference(x):
    """Entre deux cartes de même adresse : la carte jouable (pas un jeton), sur papier, puis la plus jouée."""
    rk = x.get("rk")
    return (x.get("spe") in HORS_JEU, bool(x.get("dig")), bool(x.get("fun")), rk is None, rk or 0)


def adresses(cartes):
    """{adresse: carte} et {adresse de première face: adresse} (les renvois)."""
    par = {}
    for x in cartes:
        if x.get("spe") == "ME":
            continue
        s = slug(x["n"])
        if s and (s not in par or _preference(x) < _preference(par[s])):
            par[s] = x
    renvois = {}
    for s, x in sorted(par.items()):
        if " // " in x["n"]:
            f = slug(x["n"].split(" // ")[0])
            if f and f not in par and f not in renvois:
                renvois[f] = s
    return par, renvois


def entete(f):
    """Titre, description, image et texte de l'image de la page d'une carte (fiche : sortie)."""
    fr = BASES_FR.get(f["nom"]) or f["fr"]
    nom = f"{fr} ({f['nom']})" if fr and fr != f["nom"] else f["nom"]
    description = f"{nom}, carte Magic : son texte, son prix Cardmarket, sa légalité en Commander et ses combos."
    return dict(titre=f"{nom} | Atelier MTG", description=description, image=f["image"], alt=f"Carte Magic {fr or f['nom']}")


def _json(x):
    """Pour un <script> : sans « </ » (fin de script) ni séparateurs de ligne Unicode."""
    t = json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    return t.replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def construire(b, sortie_sqlite):
    """cartes.sqlite depuis la base de l'appli (dict : format, date, cartes, editions…). Écrit à côté puis remplace."""
    par, renvois = adresses(b["cartes"])
    tmp = sortie_sqlite + ".tmp"
    if os.path.exists(tmp):
        os.remove(tmp)
    db = sqlite3.connect(tmp)
    db.executescript("""
        CREATE TABLE cartes (slug TEXT PRIMARY KEY, canon TEXT NOT NULL, titre TEXT NOT NULL, description TEXT NOT NULL,
                             image TEXT NOT NULL, alt TEXT NOT NULL, donnees TEXT NOT NULL);
        CREATE TABLE noms (cle TEXT PRIMARY KEY, slug TEXT NOT NULL);
        CREATE TABLE meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);""")
    lignes, noms = [], {}
    for s, x in par.items():
        f = sortie(x, b["editions"])
        e = entete(f)
        lignes.append((s, s, e["titre"], e["description"], e["image"], e["alt"], _json(f)))
        for n in (x["n"], x["n"].split(" // ")[0]):
            k = n.lower()
            if k not in noms or _preference(x) < _preference(par[noms[k]]):
                noms[k] = s
    lignes += [(f, s, "", "", "", "", "") for f, s in renvois.items()]
    db.executemany("INSERT INTO cartes VALUES (?, ?, ?, ?, ?, ?, ?)", lignes)
    db.executemany("INSERT INTO noms VALUES (?, ?)", noms.items())
    db.executemany("INSERT INTO meta VALUES (?, ?)", [("date", str(b.get("date") or "")), ("fichier", b.get("fichier", "")),
                                                     ("cartes", str(len(par)))])
    db.commit()
    db.close()
    os.replace(tmp, sortie_sqlite)
    return len(par)


def remplir(modele, ligne, s):
    """La page : le modèle rempli avec une ligne de cartes.sqlite (comme fr/cartes/index.php ; le banc d'essai s'en sert)."""
    e = {k: html.escape(ligne[k], quote=True) for k in ("titre", "description", "image", "alt")}
    valeurs = dict(zip(MODELE, (e["titre"], e["description"], html.escape(SITE + s + "/", quote=True), e["image"], e["alt"],
                                s, ligne["donnees"])))
    return re.sub("|".join(re.escape(k) for k in MODELE), lambda m: valeurs[m.group(0)], modele)


def ligne(chemin_sqlite, s):
    """La ligne d'une adresse dans cartes.sqlite, ou None."""
    db = sqlite3.connect(f"file:{chemin_sqlite}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        r = db.execute("SELECT * FROM cartes WHERE slug = ?", (s,)).fetchone()
        return dict(r) if r else None
    finally:
        db.close()


def fiches(chemin_sqlite, noms):
    """{nom: fiche} des noms connus (comme fr/cartes/fiches.php)."""
    db = sqlite3.connect(f"file:{chemin_sqlite}?mode=ro", uri=True)
    try:
        res = {}
        for n in noms[:400]:
            r = db.execute("SELECT c.donnees FROM noms n JOIN cartes c ON c.slug = n.slug WHERE n.cle = ?",
                           (str(n).lower(),)).fetchone()
            if r:
                res[n] = json.loads(r[0])
        return res
    finally:
        db.close()


def _lire(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=ENTETES), timeout=120) as r:
        return r.read()


def maj(sortie_sqlite, base=BASE, journal=print):
    """Refait cartes.sqlite si la base de l'appli a changé depuis (index.json › fichier). Renvoie le nombre de cartes,
    ou 0 si rien n'a changé."""
    idx = json.loads(_lire(base + "index.json"))
    if os.path.exists(sortie_sqlite):
        db = sqlite3.connect(f"file:{sortie_sqlite}?mode=ro", uri=True)
        try:
            r = db.execute("SELECT valeur FROM meta WHERE cle = 'fichier'").fetchone()
        except sqlite3.Error:
            r = None
        db.close()
        if r and r[0] == idx["fichier"]:
            return 0
    b = json.loads(gzip.decompress(_lire(base + idx["fichier"])))
    b["fichier"] = idx["fichier"]
    n = construire(b, sortie_sqlite)
    journal(f"{time.strftime('%Y-%m-%d %H:%M')} {n} cartes ({idx['fichier']})")
    return n


if __name__ == "__main__":
    if "--construire" in sys.argv:
        i = sys.argv.index("--construire")
        with gzip.open(sys.argv[i + 1]) as f:
            base_appli = json.load(f)
        base_appli["fichier"] = os.path.basename(sys.argv[i + 1])
        print(construire(base_appli, sys.argv[i + 2]), "cartes")
    elif "--maj" in sys.argv:
        chemin = (sys.argv[sys.argv.index("--sortie") + 1] if "--sortie" in sys.argv
                  else os.path.expanduser("~/atelier-mtg-api/cartes.sqlite"))
        maj(chemin)
    else:
        print(__doc__)
