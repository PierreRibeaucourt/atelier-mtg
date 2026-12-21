"""Les pages des cartes (https://atelier-mtg.com/fr/cartes/<adresse>/) : une adresse par carte, tirée de son nom anglais
(« Portcullis » → portcullis), pour la garder en favori ou l'envoyer. Pages en noindex, hors du plan du site.

La page est le modèle fr/modeles/carte.html (site_atelier.py › modele_carte) rempli par fr/cartes/index.php avec la
fiche de la carte, lue dans cartes.sqlite : ce module la fabrique à partir de la base de cartes de l'appli
(base_telephone.py, publiée sur app.atelier-mtg.com/base/), la même que celle de la recherche du site. Connecté, la
page renvoie vers l'appli (#/carte/<adresse>), qui la montre avec sa propre base.

    python cartes.py --maj [--images] [--sortie chemin.sqlite]   (cron : refait la base quand la base de l'appli a
                                                                   changé, puis copie les images qui manquent)
    python cartes.py --construire base.json.gz chemin.sqlite

Les images des cartes : notre copie, sur ce serveur (~/atelier-mtg-images, servi à atelier-mtg.com/img/ par un lien),
au même chemin que chez Scryfall (normal/front/a/4/<id>.jpg) ; l'Atelier les y prend toutes (app.js › IMAGES_ATELIER).
copier_images y garde l'image de chaque carte de la base, recto et verso, en grande et petite taille (les plus jouées
d'abord), puis revérifie chaque jour celles des éditions récentes ou à venir : leurs images provisoires sont remplacées
chez Scryfall. Une image qui manque encore (nouvelle carte, autre édition, autre taille) : img.php (site_atelier.py)
la prend chez Scryfall au premier affichage et la garde.

La même adresse que l'appli (app.js › slugCarte, cartes.js › slugCarte, recherche.py › slug_carte) : garder les trois
identiques. Deux cartes du même nom (un jeton et la carte) : la carte jouable, puis la plus jouée. Une carte à deux
faces répond aussi au nom de sa première face (renvoi vers son adresse).
"""
import email.utils
import gzip
import html
import http.client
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
ENTETES = {"User-Agent": "atelier-mtg (pages des cartes)", "Accept": "*/*"}       # api.scryfall.com exige les deux
MODELE = ("@@TITRE@@", "@@DESCRIPTION@@", "@@URL@@", "@@IMAGE@@", "@@ALT@@", "@@SLUG@@", '"@@CARTE@@"')
FORMAT = "2"                                  # meta › format : cartes.sqlite refaite quand il change (2 : nos images)
IMAGES = "https://atelier-mtg.com/img/"       # notre copie des images (app.js › IMAGES_ATELIER, site_atelier.py › img.php)
SCRYFALL_IMAGES = "cards.scryfall.io"
CHEMIN_IMAGE = re.compile(r"(?:small|normal|large|art_crop|border_crop)/(?:front|back)/[0-9a-f]/[0-9a-f]/[0-9a-f-]{36}\.jpg")
DOS = "https://backs.scryfall.io/normal/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg"     # le dos des cartes
TAILLES = ("normal", "small")                 # celles que l'Atelier montre partout ; large (zoom), art_crop : à la demande
RECENTES = 60                                 # jours : les éditions sorties depuis (ou à venir) gardent des images provisoires
VIEILLE = 8                                   # jours sans nouvelle base de l'appli (refaite chaque semaine au moins) : alerte


def slug(nom):
    """L'adresse d'une carte : « Urza's Saga » → urzas-saga, « Fire // Ice » → fire-ice, « Æther Vial » → aether-vial."""
    s = re.sub(r"['’‘]", "", str(nom or "")).replace("Æ", "Ae").replace("æ", "ae").replace("Œ", "Oe").replace("œ", "oe")
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def _image(u, taille="normal"):
    return f"{IMAGES}{taille}/front/{u[0]}/{u[1]}/{u}.jpg" if u else ""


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
                image_dos=f"{IMAGES}normal/{x['imd']}" if x.get("imd") else "",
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
                                                     ("cartes", str(len(par))), ("format", FORMAT)])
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


def _alerte(sortie_sqlite, texte):
    """Sur la sortie d'erreur, que la crontab envoie par e-mail (MAILTO) : une fois par jour au plus."""
    marque = sortie_sqlite + ".alerte"
    try:
        if time.time() - os.path.getmtime(marque) < 86400:
            return
    except OSError:
        pass
    with open(marque, "w") as f:
        f.write(texte)
    print(texte, file=sys.stderr)


def maj(sortie_sqlite, base=BASE, journal=print):
    """Refait cartes.sqlite si la base de l'appli a changé depuis (index.json › fichier) ou son format ici. Renvoie le
    nombre de cartes, ou 0 si rien n'a changé. Une base de l'appli qui n'est plus refaite (elle l'est toutes les 3 h
    si de nouvelles cartes sont sorties, chaque semaine sinon : dépôt atelier-mtg/app) : alerte."""
    idx = json.loads(_lire(base + "index.json"))
    age = (time.time() - float(idx.get("date") or 0)) / 86400
    if age > VIEILLE:
        _alerte(sortie_sqlite, f"La base de cartes de l'appli n'a pas été refaite depuis {age:.0f} jours : les nouvelles "
                               "cartes n'arrivent plus. Voir l'action « Appli du téléphone » du dépôt atelier-mtg/app "
                               "(GitHub coupe les tâches planifiées d'un dépôt public sans activité depuis 60 jours).")
    if os.path.exists(sortie_sqlite):
        db = sqlite3.connect(f"file:{sortie_sqlite}?mode=ro", uri=True)
        try:
            r = dict(db.execute("SELECT cle, valeur FROM meta").fetchall())
        except sqlite3.Error:
            r = {}
        db.close()
        if r.get("fichier") == idx["fichier"] and r.get("format") == FORMAT:
            return 0
    b = json.loads(gzip.decompress(_lire(base + idx["fichier"])))
    b["fichier"] = idx["fichier"]
    n = construire(b, sortie_sqlite)
    journal(f"{time.strftime('%Y-%m-%d %H:%M')} {n} cartes ({idx['fichier']})")
    return n


# ------------------------------------------------------------------ notre copie des images
def chemin_image(url):
    """Le chemin d'une image de carte chez Scryfall ou chez nous (normal/front/a/4/<id>.jpg), sinon ""."""
    m = re.search(r"(?:cards\.scryfall\.io|atelier-mtg\.com/img)/([^?#]+)", url or "")
    return m.group(1) if m and CHEMIN_IMAGE.fullmatch(m.group(1)) else ""


def a_copier(chemin_sqlite):
    """[(chemin, édition)] des images à garder : recto et verso de chaque carte de la base, dans les TAILLES, les cartes
    les plus jouées d'abord (rang EDHREC)."""
    db = sqlite3.connect(f"file:{chemin_sqlite}?mode=ro", uri=True)
    try:
        fiches = [json.loads(d) for (d,) in db.execute("SELECT donnees FROM cartes WHERE donnees != ''")]
    finally:
        db.close()
    fiches.sort(key=lambda f: (f.get("rang") is None, f.get("rang") or 0))
    res, vus = [], set()
    for f in fiches:
        ed = (f.get("edition") or {}).get("set") or ""
        for u in (f.get("image"), f.get("image_dos")):
            c = chemin_image(u)
            if not c:
                continue
            for t in TAILLES:
                ct = t + c[c.index("/"):]
                if ct not in vus:
                    vus.add(ct)
                    res.append((ct, ed))
    return res


def editions_recentes(dossier, jours=RECENTES):
    """Les codes des éditions sorties depuis `jours` ou à venir (api.scryfall.com/sets, relue une fois par jour)."""
    f = os.path.join(dossier, "editions.json")
    try:
        if time.time() - os.path.getmtime(f) > 86400:
            raise OSError
        with open(f, encoding="utf-8") as fh:
            sets = json.load(fh)
    except (OSError, ValueError):
        try:
            sets = [dict(code=x["code"], date=x.get("released_at") or "")
                    for x in json.loads(_lire("https://api.scryfall.com/sets"))["data"]]
        except (OSError, ValueError, KeyError):
            return set()
        with open(f + ".tmp", "w", encoding="utf-8") as fh:
            json.dump(sets, fh)
        os.replace(f + ".tmp", f)
    depuis = time.strftime("%Y-%m-%d", time.gmtime(time.time() - jours * 86400))
    return {x["code"] for x in sets if x["date"] >= depuis}


class _Scryfall:
    """Une connexion gardée ouverte vers cards.scryfall.io (des milliers d'images de suite)."""
    def __init__(self, hote=SCRYFALL_IMAGES):
        self.hote, self.c = hote, None

    def lire(self, chemin, depuis=None):
        """(statut, contenu, Last-Modified) ; depuis : date du fichier qu'on a (304 s'il n'a pas changé)."""
        h = dict(ENTETES)
        if depuis:
            h["If-Modified-Since"] = email.utils.formatdate(depuis, usegmt=True)
        for essai in (1, 2):
            try:
                if self.c is None:
                    self.c = http.client.HTTPSConnection(self.hote, timeout=30)
                self.c.request("GET", "/" + chemin, headers=h)
                r = self.c.getresponse()
                return r.status, r.read(), r.getheader("Last-Modified")
            except (OSError, http.client.HTTPException):
                if self.c:
                    self.c.close()
                self.c = None
                if essai == 2:
                    raise

    def fermer(self):
        if self.c:
            self.c.close()


def _garder(dossier, chemin, contenu, modifie=None):
    """Écrit l'image (à côté puis à sa place), datée comme chez Scryfall (pour If-Modified-Since)."""
    f = os.path.join(dossier, chemin)
    os.makedirs(os.path.dirname(f), exist_ok=True)
    with open(f + ".tmp", "wb") as fh:
        fh.write(contenu)
    os.replace(f + ".tmp", f)
    if modifie:
        try:
            t = email.utils.parsedate_to_datetime(modifie).timestamp()
            os.utime(f, (t, t))
        except (TypeError, ValueError, OverflowError):
            pass


HTACCESS_IMAGES = """# Les images des cartes (outils/serveur/cartes.py) : gardées une semaine par les navigateurs (une image provisoire
# peut être remplacée), permises aux autres pages (l'image d'un deck se dessine dans un canvas : partage.js) ; les
# fichiers de travail (editions.json, controles.json, .verrou, *.tmp) ne sont pas servis
Options -Indexes
<FilesMatch "(\\.json|\\.tmp|^\\.verrou)$">
  Require all denied
</FilesMatch>
<IfModule mod_expires.c>
  ExpiresActive Off
</IfModule>
<IfModule mod_headers.c>
  Header set Cache-Control "public, max-age=604800"
  Header set Access-Control-Allow-Origin "*"
</IfModule>
"""


def preparer_images(dossier, lien=None):
    """Le dossier des images, son .htaccess, le dos des cartes (img.php le sert quand Scryfall ne répond pas) et le lien
    qui le sert sur le site (lien : ~/atelier-mtg.com/img ; refait s'il a disparu)."""
    os.makedirs(dossier, exist_ok=True)
    f = os.path.join(dossier, ".htaccess")
    if not os.path.exists(f) or open(f, encoding="utf-8").read() != HTACCESS_IMAGES:
        with open(f, "w", encoding="utf-8") as fh:
            fh.write(HTACCESS_IMAGES)
    if not os.path.exists(os.path.join(dossier, "dos.jpg")):
        try:
            _garder(dossier, "dos.jpg", _lire(DOS))
        except OSError:
            pass
    if lien and not os.path.lexists(lien) and os.path.isdir(os.path.dirname(lien)):
        os.symlink(dossier, lien)


def copier_images(chemin_sqlite, dossier, lien=None, budget=25 * 60, cadence=0.07, scryfall=None, journal=print):
    """Copie les images qui manquent (les plus jouées d'abord), puis revérifie une fois par jour celles des éditions
    récentes. S'arrête au bout de `budget` secondes (la suite au passage suivant) ou si Scryfall ne répond plus. Un seul
    passage à la fois (verrou). Renvoie {copiees, refaites, restent, erreurs}."""
    preparer_images(dossier, lien)
    verrou = open(os.path.join(dossier, ".verrou"), "w")
    try:
        import fcntl
        fcntl.flock(verrou, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except ImportError:
        pass                                   # Windows (banc d'essai) : pas de verrou
    except OSError:
        verrou.close()
        return None                            # un autre passage est en cours
    fin = time.time() + budget
    liste = a_copier(chemin_sqlite)
    manque = [c for c, _ in liste if not os.path.exists(os.path.join(dossier, c))]
    recentes = editions_recentes(dossier)
    f_ctrl = os.path.join(dossier, "controles.json")
    try:
        with open(f_ctrl, encoding="utf-8") as fh:
            controles = json.load(fh)
    except (OSError, ValueError):
        controles = {}
    garder = {c for c, ed in liste if ed in recentes}
    controles = {c: t for c, t in controles.items() if c in garder}
    a_revoir = [c for c in sorted(garder) if c not in manque and controles.get(c, 0) < time.time() - 86400]
    sc = scryfall or _Scryfall()
    stats = dict(copiees=0, refaites=0, erreurs=0, restent=0)
    echecs, dernier = 0, 0.0
    try:
        for c, revoir in [(c, False) for c in manque] + [(c, True) for c in a_revoir]:
            if time.time() > fin or echecs >= 20:
                break
            attente = dernier + cadence - time.time()
            if attente > 0:
                time.sleep(attente)
            dernier = time.time()
            f = os.path.join(dossier, c)
            try:
                statut, contenu, modifie = sc.lire(c, os.path.getmtime(f) if revoir and os.path.exists(f) else None)
            except (OSError, http.client.HTTPException):
                echecs += 1
                stats["erreurs"] += 1
                continue
            echecs = 0
            if revoir:
                controles[c] = time.time()
            if statut == 200 and contenu[:2] == b"\xff\xd8" and len(contenu) < 5_000_000:
                _garder(dossier, c, contenu, modifie)
                stats["refaites" if revoir else "copiees"] += 1
            elif statut not in (200, 304, 404):
                stats["erreurs"] += 1
    finally:
        sc.fermer()
        stats["restent"] = sum(1 for c in manque if not os.path.exists(os.path.join(dossier, c)))
        with open(f_ctrl + ".tmp", "w", encoding="utf-8") as fh:
            json.dump(controles, fh)
        os.replace(f_ctrl + ".tmp", f_ctrl)
        verrou.close()
    if stats["copiees"] or stats["refaites"] or stats["erreurs"]:
        journal(f"{time.strftime('%Y-%m-%d %H:%M')} images : {stats['copiees']} copiées, {stats['refaites']} refaites, "
                f"{stats['restent']} restent, {stats['erreurs']} erreurs")
    return stats


if __name__ == "__main__":
    if "--construire" in sys.argv:
        i = sys.argv.index("--construire")
        with gzip.open(sys.argv[i + 1]) as f:
            base_appli = json.load(f)
        base_appli["fichier"] = os.path.basename(sys.argv[i + 1])
        print(construire(base_appli, sys.argv[i + 2]), "cartes")
    elif "--maj" in sys.argv or "--images" in sys.argv:
        chemin = (sys.argv[sys.argv.index("--sortie") + 1] if "--sortie" in sys.argv
                  else os.path.expanduser("~/atelier-mtg-api/cartes.sqlite"))
        if "--maj" in sys.argv:
            try:
                maj(chemin)
            except (OSError, ValueError) as e:            # réseau, base illisible : au passage suivant (journal seul)
                print(f"{time.strftime('%Y-%m-%d %H:%M')} base de l'appli illisible : {e}")
        if "--images" in sys.argv:
            budget = int(sys.argv[sys.argv.index("--budget") + 1]) if "--budget" in sys.argv else 25 * 60
            copier_images(chemin, os.path.expanduser("~/atelier-mtg-images"), os.path.expanduser("~/atelier-mtg.com/img"),
                          budget=budget)
    else:
        print(__doc__)
