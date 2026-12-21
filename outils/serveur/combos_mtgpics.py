"""Combos MTGPics partagées : le serveur lit MTGPics (www.mtgpics.com, le site jumeau de Magic-Ville, même base de
combos) pour tous les joueurs et garde ce qu'il lit. Une carte est lue une fois pour tout le monde.

Les cartes à lire (table mtgpics_cartes, lu = 0) arrivent :
- quand un deck est écrit dans un compte (serveur › /fichiers/ecrire) : toutes ses cartes, hors Maybeboard et terrains
  de base, même un deck importé d'un coup ;
- quand un appareil demande des combos (serveur › /mtgpics) : les cartes pas encore lues ; la carte ouverte dans la
  vue « Une carte » passe devant ;
- au départ : python combos_mtgpics.py --semer (les cartes de tous les decks déjà dans les comptes).

La lecture : python combos_mtgpics.py --lire, lancé chaque minute par cron, 50 s environ, un seul à la fois, une
requête toutes les 1,5 s (comme l'Atelier du PC, mtgpics.py, dont viennent la lecture des pages et le format) ; et tout
de suite, en fond dans le serveur (lancer), quand une carte est attendue ou que des cartes nouvelles arrivent.
Une carte est relue au bout de 30 jours si un deck ou une demande l'a citée depuis. MTGPics ne répond pas, ou refuse :
plus rien pendant un quart d'heure. Une carte dont la page ne se lit pas : mise de côté au troisième essai.
"""
import html as _html
import json
import os
import re
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
try:
    import decks                                           # le même lecteur de listes que l'Atelier (copié à côté)
except ImportError:
    sys.path.insert(0, os.path.join(os.path.dirname(ICI), "atelier"))
    import decks

SITE = "https://www.mtgpics.com"
ENTETES = {"User-Agent": "atelier-mtg (+https://atelier-mtg.com ; requetes espacees)"}
PAUSE = 1.5
DUREE = 30 * 86400
MAX_PAGES = 10                                             # 200 combos par carte au plus (les plus fortes d'abord)
CLASSES = "&class[kill]=1&class[lock]=1&class[infinite]=1&class[threat]=1&class[synergy]=1&class[clone]=1"
ESSAIS = 3
ATTENTE_ERREUR = 15 * 60
SECONDES = 50                                              # une lecture lancée par cron (chaque minute ; la suivante attend)
DEMANDE_MAX = 1000                                         # cartes par demande
NOUVELLES_PAR_JOUR = 5000                                  # cartes nouvelles qu'un compte fait lire par jour, au plus
NOM_MAX = 150
LOT = 400                                                  # noms par requête SQL (… IN (?, ?, …))
CONTROLES = re.compile(r"[\x00-\x1f\x7f]")


def simple(s):
    """Minuscules sans accents, première face (comme infos_cartes._simple et _cle sur le PC)."""
    s = s.split(" // ")[0]
    return "".join(ch for ch in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(ch) != "Mn")


def noms_du_deck(texte):
    """Les cartes d'une liste (archidekt.txt), hors Maybeboard et terrains de base (mtgpics.cartes_a_chercher)."""
    noms = {}
    for e in decks.lire_lignes(texte.splitlines()):
        n = e["nom"]
        if decks.categorie(e) != "Maybeboard" and n not in decks.BASES and not n.startswith("Snow-Covered "):
            noms[n] = True
    return list(noms)


def nom_valide(n):
    return isinstance(n, str) and 0 < len(n) <= NOM_MAX and n == n.strip() and not CONTROLES.search(n)


def _lots(liste):
    liste = list(liste)
    for i in range(0, len(liste), LOT):
        yield liste[i:i + LOT]


def _q_in(lot):
    return ",".join("?" * len(lot))


# ---------------------------------------------------------------- la file des cartes à lire
def citer(s, noms, compte=None, voir=None):
    """Des cartes citées par un deck ou une demande : les nouvelles sont mises à lire ; voir (la carte qu'un joueur
    attend) passe devant, même pour une relecture. Un compte fait mettre à lire NOUVELLES_PAR_JOUR cartes par jour au
    plus (le reste attend sa prochaine demande). Renvoie le nombre de cartes mises à lire."""
    t = int(time.time())
    noms = [n for n in dict.fromkeys(noms) if nom_valide(n)]
    connues = {}
    for lot in _lots(noms):
        for nom, cite in s.tous(f"SELECT nom, cite FROM mtgpics_cartes WHERE nom IN ({_q_in(lot)})", *lot):
            connues[nom] = cite
    vieilles = [n for n, c in connues.items() if t - c > 86400 or n == voir]     # « cite » : une fois par jour suffit
    for lot in _lots(vieilles):
        s.faire(f"UPDATE mtgpics_cartes SET cite = ? WHERE nom IN ({_q_in(lot)})", t, *lot)
    if voir in connues:
        s.faire("UPDATE mtgpics_cartes SET priorite = 2 WHERE nom = ? AND (lu = 0 OR lu < ?)", voir, t - DUREE)
    nouvelles = [n for n in noms if n not in connues]
    if compte is not None and nouvelles:
        deja = int(s.un("SELECT COUNT(*) FROM mtgpics_cartes WHERE par = ? AND cree > ?", compte, t - 86400)[0])
        nouvelles = nouvelles[:max(0, NOUVELLES_PAR_JOUR - deja)]
    inserer = "INSERT IGNORE" if s.mysql else "INSERT OR IGNORE"
    for n in nouvelles:
        s.faire(f"{inserer} INTO mtgpics_cartes (nom, lu, cite, cree, par, priorite, essais) VALUES (?, 0, ?, ?, ?, ?, 0)",
                n, t, t, compte, 2 if n == voir else 1)
    return len(nouvelles)


def etat_cartes(s, noms, complet=True):
    """{cartes: {nom: infos (ref, date, total, combos, pages, lues) ou None (pas encore lue)}, combos: {id: combo}}.
    complet : toutes les combos de ces cartes ; sinon celles dont toutes les cartes sont parmi « noms » (un deck).
    Les combos « génériques » (une partie sans carte précise) ne partent pas, comme sur le PC (combos_gardees)."""
    noms = [n for n in dict.fromkeys(noms) if nom_valide(n)]
    infos, ids = {}, set()
    for lot in _lots(noms):
        for nom, lu, i in s.tous(f"SELECT nom, lu, infos FROM mtgpics_cartes WHERE nom IN ({_q_in(lot)})", *lot):
            if lu and i:
                infos[nom] = dict(json.loads(i), date=lu)
                ids.update(infos[nom].get("combos", []))
    cles = {simple(n) for n in noms}
    for lot in _lots(cles):                                # et celles lues en cherchant une autre carte
        ids.update(c for (c,) in s.tous(f"SELECT combo FROM mtgpics_liens WHERE carte IN ({_q_in(lot)})", *lot))
    combos = {}
    for lot in _lots(ids):
        for ident, contenu in s.tous(f"SELECT id, contenu FROM mtgpics_combos WHERE id IN ({_q_in(lot)})", *lot):
            c = json.loads(contenu)
            if c.get("generique") or not c.get("cartes"):
                continue
            if not complet and not all(simple(n) in cles for n in c["cartes"]):
                continue
            combos[ident] = c
    return dict(cartes={n: infos.get(n) for n in noms}, combos=combos)


def ranger(s, nom, infos, combos, t):
    """Ce qu'on a lu d'une carte : ses combos (et pour chacune, les cartes qui la font), puis la carte."""
    inserer = "INSERT IGNORE" if s.mysql else "INSERT OR IGNORE"
    for c in combos:
        s.faire("REPLACE INTO mtgpics_combos (id, contenu, maj) VALUES (?, ?, ?)", c["id"], json.dumps(c, ensure_ascii=False), t)
        for n in dict.fromkeys(simple(x) for x in c["cartes"]):
            if nom_valide(n) and len(n) <= 200:
                s.faire(f"{inserer} INTO mtgpics_liens (carte, combo) VALUES (?, ?)", n, c["id"])
    s.faire("UPDATE mtgpics_cartes SET lu = ?, infos = ?, priorite = 0, essais = 0 WHERE nom = ?",
            t, json.dumps(infos, ensure_ascii=False), nom)


# ---------------------------------------------------------------- MTGPics, poliment (mtgpics.py du PC)
_dernier = [0.0]


def _get(chemin, donnees=None):
    attente = _dernier[0] + PAUSE - time.time()
    if attente > 0:
        time.sleep(attente)
    try:
        req = urllib.request.Request(SITE + chemin, data=donnees, headers=ENTETES)
        with urllib.request.urlopen(req, timeout=30) as r:
            brut = r.read()
    finally:
        _dernier[0] = time.time()
    return brut.decode("cp1252", "replace")


def _q(s):
    return urllib.parse.quote_plus(s, encoding="cp1252", errors="replace")


def _texte(s):
    return re.sub(r"\s+", " ", _html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def _cle(s):
    """Un nom comparable à celui de MTGPics : minuscules sans accents, « Æ » en « ae », « // » en « / » (Fire / Ice)."""
    s = unicodedata.normalize("NFD", s.lower().replace("æ", "ae"))
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn").replace(" // ", " / ")


def _ref_rapide(nom):
    """La référence des combos d'une carte par la recherche de cartes de la page des combos de MTGPics : 0,1 s, quand
    la recherche du site en prend 4 et qu'il faut ensuite ouvrir la fiche. Ses 10 premiers résultats, le nom exact en
    tête ; elle ne trouve rien avec une apostrophe : « % » à sa place. Une carte à deux faces : la première, puis
    les deux, comme MTGPics écrit les cartes scindées (Fire / Ice). None : elle ne la donne pas."""
    face = nom.split(" // ")[0]
    for cherche in dict.fromkeys([face, nom.replace(" // ", " / ")]):
        if len(cherche) < 3:
            continue
        page = _get("/combos/submit_search?n=" + _q(cherche.replace("'", "%")), b"")
        for ref, titre in re.findall(r"<a href=/card\?ref=(\w+) id=c_t_\w+>([^<]+)</a>", page):
            if _cle(_texte(titre)) in (_cle(nom), _cle(face)):
                return ref
    return None


def _ref_combos(nom):
    """Code de référence de la carte pour ses combos ; "" = aucune combo ; None = carte introuvable sur MTGPics."""
    ref = _ref_rapide(nom)
    if ref:
        return ref
    face = nom.split(" // ")[0]
    page = _get("/results.php?zbob=1", ("cardtitle_search=" + _q(face)).encode())
    m = re.search(r"""location(?:\.href)?\s*=\s*["'][^"']*card\?ref=(\w+)""", page)
    ref = m.group(1) if m else None
    if not ref:                                            # plusieurs cartes : celle qui porte exactement ce nom
        for r, titre in re.findall(r'card\?ref=(\w+)"?[^>]*>([^<]+)<', page):
            if simple(_texte(titre)) == simple(face):
                ref = r
                break
    if not ref:
        return None
    fiche = _get(f"/card?ref={ref}")
    m = re.search(r"combos/results\?card_to_search\[(\w+)\]=", fiche)
    return m.group(1) if m else ""


def _analyser(page):
    res = []
    for ligne in re.findall(r'(?s)<tr id="?r_\w+.*?</tr>', page):
        ref = re.search(r"showcombo\?ref=(\d+)", ligne)
        cellules = re.findall(r"(?s)<td[^>]*>(.*?)</td>", ligne)
        if not ref or len(cellules) < 4:
            continue
        liens = re.findall(r'(?:carte|card)\?ref=\w+"?>([^<]+)</a>', cellules[1])
        noms = [_texte(n) for n in liens]
        parties = [p for p in _texte(cellules[1]).split(" + ") if p.strip()]
        top8, formats = None, ""
        for c in cellules[3:-1]:
            t = _texte(c)
            if re.fullmatch(r"\d*", t):
                top8 = int(t) if t else None
            else:
                formats = t
        res.append(dict(id=ref.group(1), cartes=noms, generique=len(parties) != len(noms) or not noms,
                        formats=formats, top8=top8, classe=_texte(cellules[-1])))
    return res


def lire_carte(nom):
    """(infos, combos) d'une carte, lue sur MTGPics : seulement les « vraies » combos, les plus fortes d'abord."""
    ref = _ref_combos(nom)
    ids, combos, total, nb = [], [], 0, 0
    if ref:
        n, nb = 1, 1
        while n <= min(nb, MAX_PAGES):
            page = _get(f"/combos/results?rare_sel=&card_to_search[{ref}]={_q(nom.split(' // ')[0])}&ordre=class&page_nb={n}{CLASSES}")
            if n == 1:
                p = re.search(r'page_nb"?\s+value="?\d+"?\s*>\s*/\s*(\d+)', page)
                t = re.search(r"(\d+)\s+combos?\s+found", page)
                nb, total = (int(p.group(1)) if p else 1), (int(t.group(1)) if t else 0)
            for c in _analyser(page):
                if c["id"] not in ids:
                    ids.append(c["id"])
                    combos.append(c)
            n += 1
    return dict(ref=ref, total=total, combos=ids, pages=nb, lues=min(nb, MAX_PAGES)), combos


# ---------------------------------------------------------------- la lecture (cron)
def _etat(chemin):
    try:
        with open(chemin, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _garder_etat(chemin, e):
    with open(chemin + ".tmp", "w", encoding="utf-8") as f:
        json.dump(e, f, ensure_ascii=False)
    os.replace(chemin + ".tmp", chemin)


def prochaine(s, t, sauf=()):
    """La prochaine carte à lire (sauf : celles déjà essayées pendant cette lecture)."""
    sauf = list(sauf)[:200]
    hors = f" AND nom NOT IN ({_q_in(sauf)})" if sauf else ""
    r = s.un(f"SELECT nom FROM mtgpics_cartes WHERE essais < ? AND (lu = 0 OR (lu < ? AND cite > lu)){hors} "
             "ORDER BY priorite DESC, lu, cite DESC LIMIT 1", ESSAIS, t - DUREE, *sauf)
    return r[0] if r else None


def lire(base, chemin_etat, secondes=SECONDES, journal=print):
    """Lit les cartes en attente pendant « secondes » au plus. Renvoie le nombre de cartes lues."""
    debut, lues, essayees = time.time(), 0, []
    with base.session() as s:                              # le compte qui a fait lire une carte : gardé 24 heures
        s.faire("UPDATE mtgpics_cartes SET par = NULL WHERE par IS NOT NULL AND cree < ?", int(debut) - 86400)
    etat = _etat(chemin_etat)
    if etat.get("pause", 0) > debut:
        return 0
    while time.time() - debut < secondes:
        with base.session() as s:
            nom = prochaine(s, int(time.time()), essayees)
        if not nom:
            break
        essayees.append(nom)
        try:
            infos, combos = lire_carte(nom)
        except urllib.error.HTTPError as e:
            if e.code != 404:                               # MTGPics refuse (403, 429…) ou va mal (5xx) : on attend
                _garder_etat(chemin_etat, dict(etat, pause=int(time.time()) + ATTENTE_ERREUR, erreur=f"{nom} : HTTP {e.code}"))
                journal(f"MTGPics : HTTP {e.code} ({nom}), pause de {ATTENTE_ERREUR // 60} min")
                break
            _echec(base, nom, f"HTTP {e.code}", journal)
            continue
        except (urllib.error.URLError, OSError) as e:       # pas de réponse : on attend
            _garder_etat(chemin_etat, dict(etat, pause=int(time.time()) + ATTENTE_ERREUR, erreur=f"{nom} : {e}"))
            journal(f"MTGPics ne répond pas ({nom}) : {e} ; pause de {ATTENTE_ERREUR // 60} min")
            break
        except Exception as e:                              # noqa: BLE001 - une page qui ne se lit pas : cette carte seulement
            _echec(base, nom, f"{type(e).__name__} : {e}", journal)
            continue
        with base.session() as s:
            ranger(s, nom, infos, combos, int(time.time()))
        lues += 1
        if secondes - (time.time() - debut) < 8:           # plus le temps d'une carte : la lecture suivante la prendra
            break
    if lues:
        _garder_etat(chemin_etat, dict(etat, pause=0, erreur="", derniere=int(time.time())))
    return lues


def lire_et_noter(base, dossier, quand=""):
    """Une lecture (lire), notée dans mtgpics.log ; dossier : celui des réglages (mtgpics_etat.json, mtgpics.log)."""
    journal = _journal(os.path.join(dossier, "mtgpics.log"))
    n = lire(base, os.path.join(dossier, "mtgpics_etat.json"), journal=journal)
    if n:
        journal(f"{n} carte{'s' if n > 1 else ''} lue{'s' if n > 1 else ''}{quand}")
    return n


_lancee = [0.0]


def lancer(base, dossier):
    """Une lecture tout de suite, en fond dans le serveur (une carte attendue, des cartes nouvelles), sans attendre le
    cron : une seule à la fois (le verrou du cron ; celle qui tourne prend la carte attendue juste après la sienne), une
    demande toutes les 5 s au plus. Renvoie le fil de la lecture, ou None."""
    t = time.time()
    if t - _lancee[0] < 5:
        return None
    _lancee[0] = t
    try:
        import fcntl
        verrou = open(os.path.join(dossier, "mtgpics.verrou"), "a")
    except (ImportError, OSError):
        return None
    try:
        fcntl.flock(verrou, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        verrou.close()
        return None

    def lecture():
        try:
            lire_et_noter(base, dossier, " (à la demande)")
        except Exception as e:                              # noqa: BLE001 - le cron reprendra
            print(f"mtgpics : {type(e).__name__} : {e}", file=sys.stderr, flush=True)
        finally:
            verrou.close()                                  # rend le verrou
    fil = threading.Thread(target=lecture, daemon=True)
    fil.start()
    return fil


def _echec(base, nom, erreur, journal):
    journal(f"{nom} : {erreur}")
    with base.session() as s:
        s.faire("UPDATE mtgpics_cartes SET essais = essais + 1 WHERE nom = ?", nom)
        r = s.un("SELECT essais FROM mtgpics_cartes WHERE nom = ?", nom)
        if r and r[0] >= ESSAIS:                            # mise de côté : lue « sans combo », relue dans 30 jours
            ranger(s, nom, dict(ref=None, total=0, combos=[], pages=0, lues=0, erreur=True), [], int(time.time()))


# ---------------------------------------------------------------- au départ
def semer(base):
    """Les cartes de tous les decks déjà dans les comptes, mises à lire."""
    noms = {}
    with base.session() as s:
        for chemin, contenu in s.tous("SELECT chemin, contenu FROM fichiers WHERE chemin LIKE ?", "%/archidekt.txt"):
            if chemin.count("/") == 1:
                noms.update(dict.fromkeys(noms_du_deck(contenu)))
    with base.session() as s:
        return citer(s, list(noms))


def importer(base, chemin):
    """Les combos déjà lues par un Atelier de PC (son mtgpics.json) : autant de requêtes en moins pour MTGPics."""
    with open(chemin, encoding="utf-8") as f:
        d = json.load(f)
    n = 0
    with base.session() as s:
        for nom, info in d.get("cartes", {}).items():
            if not nom_valide(nom) or not isinstance(info, dict) or "date" not in info:
                continue
            combos = [d["combos"][i] for i in info.get("combos", []) if i in d.get("combos", {})]
            citer(s, [nom])
            ranger(s, nom, {k: info.get(k) for k in ("ref", "total", "combos", "pages", "lues")}, combos, int(info["date"]))
            n += 1
    return n


def bilan(base, chemin_etat):
    t = int(time.time())
    with base.session() as s:
        total, lues = s.un("SELECT COUNT(*), COALESCE(SUM(CASE WHEN lu > 0 THEN 1 ELSE 0 END), 0) FROM mtgpics_cartes")
        a_relire = s.un("SELECT COUNT(*) FROM mtgpics_cartes WHERE lu > 0 AND lu < ? AND cite > lu", t - DUREE)[0]
        combos = s.un("SELECT COUNT(*) FROM mtgpics_combos")[0]
    e = _etat(chemin_etat)
    return dict(cartes=int(total), lues=int(lues), en_attente=int(total) - int(lues), a_relire=int(a_relire),
                combos=int(combos), pause=max(0, e.get("pause", 0) - t), erreur=e.get("erreur", ""), derniere=e.get("derniere"))


# ---------------------------------------------------------------- en ligne de commande (cron, une fois au départ)
def _journal(chemin):
    def ecrire(texte):
        try:
            if os.path.getsize(chemin) > 2**20:            # le journal garde sa dernière moitié
                with open(chemin, "rb") as f:
                    f.seek(-2**19, 2)
                    fin = f.read()
                with open(chemin, "wb") as f:
                    f.write(fin)
        except OSError:
            pass
        with open(chemin, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + texte + "\n")
    return ecrire


if __name__ == "__main__":
    sys.path.insert(0, ICI)
    from base import Base
    chemin_reglages = os.environ.get("ATELIER_API_REGLAGES") or os.path.expanduser("~/atelier-mtg-api/reglages.json")
    with open(chemin_reglages, encoding="utf-8") as f:
        reglages = json.load(f)
    dossier = os.path.dirname(os.path.abspath(chemin_reglages))
    etat = os.path.join(dossier, "mtgpics_etat.json")
    la_base = Base(reglages["base"])
    if "--lire" in sys.argv:
        try:
            import fcntl                                   # un seul lecteur à la fois (cron chaque minute)
            verrou = open(os.path.join(dossier, "mtgpics.verrou"), "w")
            fcntl.flock(verrou, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except ImportError:
            pass
        except OSError:
            sys.exit(0)
        lire_et_noter(la_base, dossier)
    elif "--semer" in sys.argv:
        la_base.creer_tables()
        print(semer(la_base), "cartes mises à lire")
    elif "--importer" in sys.argv:
        la_base.creer_tables()
        print(importer(la_base, sys.argv[sys.argv.index("--importer") + 1]), "cartes importées")
    else:
        print(json.dumps(bilan(la_base, etat), ensure_ascii=False))
