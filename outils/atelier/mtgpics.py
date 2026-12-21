"""Combos de MTGPics (www.mtgpics.com), le site jumeau de Magic-Ville : même base de combos, mêmes classes, en anglais.

Magic-Ville est derrière Cloudflare ; MTGPics non, et il ne pose aucune restriction (pas de robots.txt). Les combos de
toutes les cartes des decks se lisent toutes seules, en fond (boucle), et sont gardées dans mtgpics.json pendant 30 jours :
- connecté à un compte : dans la base partagée du serveur, qui lit MTGPics pour tous les joueurs
  (outils/serveur/combos_mtgpics.py) ; une carte qu'il n'a pas encore lue, il la lit, et ce PC la redemande ensuite ;
- sinon, sur MTGPics directement, poliment : une requête toutes les 1,5 s au plus, un User-Agent qui dit qui il est.
La vue « Une carte » d'une carte pas encore lue par le serveur la lit tout de suite sur MTGPics, comme « Actualiser ».
Pour une carte : recherche du nom -> fiche de la carte -> lien « See all combos » (code de référence de la carte, ex.
4th023 pour Ball Lightning) -> pages de résultats, seulement les « vraies » combos (Win, Lock, Infinite, Threat, Synergy,
clones), triées comme sur le site (les plus fortes d'abord).
"""
import html as _html
import os
import re
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

import caches
import decks
import infos_cartes as ic

ICI = os.path.dirname(os.path.abspath(__file__))
FICHIER = os.path.join(ICI, "mtgpics.json")
BASE = "https://www.mtgpics.com"
ENTETES = {"User-Agent": "AtelierMTG/1.0 (outil personnel, requetes espacees)"}
PAUSE = 1.5
DUREE = 30 * 86400
MAX_PAGES = 10                                             # 200 combos par carte au plus (les plus fortes d'abord)
CLASSES = "&class[kill]=1&class[lock]=1&class[infinite]=1&class[threat]=1&class[synergy]=1&class[clone]=1"
LIBELLES = {"win": ("victoire", "Win"), "lock": ("verrou", "Lock"), "infinite": ("boucle", "Infini"),
            "threat": ("menace", "Menace"), "synergy": ("syn", "Synergie"), "synergie": ("syn", "Synergie")}

_verrou = threading.RLock()
_reseau = threading.Lock()
_dernier = [0.0]
_cache = None


# ---------------------------------------------------------------- stockage
def _lire():
    global _cache
    with _verrou:
        if _cache is None:
            d = caches.lire(FICHIER, {})
            d.setdefault("combos", {})
            d.setdefault("cartes", {})
            _cache = d
        return _cache


def _ecrire():
    with _verrou:
        caches.ecrire(FICHIER, _cache)


# ---------------------------------------------------------------- réseau (poli)
def _get(chemin, donnees=None):
    with _reseau:
        attente = _dernier[0] + PAUSE - time.time()
        if attente > 0:
            time.sleep(attente)
        try:
            req = urllib.request.Request(BASE + chemin, data=donnees, headers=ENTETES)
            with urllib.request.urlopen(req, timeout=30) as r:
                brut = r.read()
        finally:
            _dernier[0] = time.time()
    return brut.decode("cp1252", "replace")


def _q(s):
    return urllib.parse.quote_plus(s, encoding="cp1252", errors="replace")


def _texte(s):
    return re.sub(r"\s+", " ", _html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


# ---------------------------------------------------------------- lecture des pages
def _cle(s):
    """Un nom comparable à celui de MTGPics : minuscules sans accents, « Æ » en « ae », « // » en « / » (Fire / Ice)."""
    s = unicodedata.normalize("NFD", s.lower().replace("æ", "ae"))
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn").replace(" // ", " / ")


def _ref_rapide(nom):
    """La référence des combos d'une carte par la recherche de cartes de la page des combos de MTGPics : 0,1 s, quand
    la recherche du site en prend 4 et qu'il faut ensuite ouvrir la fiche. Ses 10 premiers résultats, le nom exact en
    tête ; elle ne trouve rien avec une apostrophe : « % » à sa place. Une carte à deux faces : la première, puis
    les deux, comme MTGPics écrit les cartes scindées (Fire / Ice). None : elle ne la donne pas (comme
    outils/serveur/combos_mtgpics.py › _ref_rapide)."""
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
            if ic._simple(_texte(titre)) == ic._simple(face):
                ref = r
                break
    if not ref:
        return None
    fiche = _get(f"/card?ref={ref}")
    m = re.search(r"combos/results\?card_to_search\[(\w+)\]=", fiche)
    return m.group(1) if m else ""


def _analyser(page):
    """Les lignes d'une page de résultats. Une carte scindée, que MTGPics écrit « Fire / Ice », prend son nom des decks
    (« Fire // Ice »), comme sur le serveur (combos_mtgpics._analyser)."""
    res = []
    for ligne in re.findall(r'(?s)<tr id="?r_\w+.*?</tr>', page):
        ref = re.search(r"showcombo(?:\.php)?\?ref=(\d+)", ligne)
        cellules = re.findall(r"(?s)<td[^>]*>(.*?)</td>", ligne)
        if not ref or len(cellules) < 4:
            continue
        liens = re.findall(r'(?:carte|card)\?ref=\w+"?>([^<]+)</a>', cellules[1])
        noms = [_texte(n).replace(" / ", " // ") for n in liens]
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


def combos_carte(nom, force=False, direct=False):
    """Combos MTGPics d'une carte (gardées 30 jours) : dict(ref, date, total, combos=[numéros], pages, lues).
    Connecté à un compte : d'abord la base partagée (la carte y passe devant) ; force, direct : MTGPics."""
    d = _lire()
    info = d["cartes"].get(nom)
    if info and not force and time.time() - info["date"] < DUREE:
        return info
    c = None if force or direct else _compte()
    if c:
        try:
            ranger_serveur(c._appel("POST", "/mtgpics", {"cartes": [nom], "voir": nom}))
            if connue(nom):
                return d["cartes"][nom]
        except Exception as e:                             # noqa: BLE001 - le serveur ne répond pas : MTGPics directement
            print(f"MTGPics : base partagée : {e}", file=sys.stderr, flush=True)
    ref = _ref_combos(nom)
    ids, total, nb = [], 0, 0
    if ref:
        n, nb = 1, 1
        while n <= min(nb, MAX_PAGES):
            page = _get(f"/combos/results?rare_sel=&card_to_search[{ref}]={_q(nom.split(' // ')[0])}&ordre=class&page_nb={n}{CLASSES}")
            if n == 1:
                p = re.search(r'page_nb"?\s+value="?\d+"?\s*>\s*/\s*(\d+)', page)
                t = re.search(r"(\d+)\s+combos?\s+found", page)
                nb, total = (int(p.group(1)) if p else 1), (int(t.group(1)) if t else 0)
            with _verrou:
                for c in _analyser(page):
                    d["combos"][c["id"]] = c
                    ids.append(c["id"])
            n += 1
    info = dict(ref=ref, date=time.time(), total=total, combos=ids, pages=nb, lues=min(nb, MAX_PAGES))
    with _verrou:
        d["cartes"][nom] = info
    _ecrire()
    return info


def connue(nom):
    info = _lire()["cartes"].get(nom)
    return bool(info) and time.time() - info["date"] < DUREE


# ---------------------------------------------------------------- combos gardées, au format commun de l'onglet Combos
def combos_gardees(carte=None):
    d = _lire()
    if carte:
        info = d["cartes"].get(carte) or {}
        liste = [d["combos"][i] for i in info.get("combos", []) if i in d["combos"]]
        face = ic._simple(carte.split(" // ")[0])          # et celles lues en cherchant une autre carte
        liste += [c for c in d["combos"].values() if c not in liste and any(ic._simple(n) == face for n in c["cartes"])]
    else:
        liste = list(d["combos"].values())
    return [c for c in liste if c.get("cartes") and not c.get("generique")     # ni générique, ni déclarée cassée
            and not (c.get("classe") or "").lower().startswith(("obsolete", "not "))]


def classe(cl):
    """Classe MTGPics -> (clé de couleur, libellé) : « Infinite (Win) » -> victoire, « Infini (Win) »."""
    b = (cl or "").lower()
    k, lib = LIBELLES.get(b.split(" ")[0], ("syn", cl or "Synergie"))
    if "win" in b:
        k, lib = "victoire", (lib if b == "win" else lib + " (Win)")
    return k, lib


def ligne(c):
    k, lib = classe(c.get("classe"))
    return dict(source="mtgpics", id=c["id"], cartes=list(c["cartes"]), autres=[], produit=[], resultats=[],
                description="", prerequis="", prerequis2="", mana="", popularite=c.get("top8"), identite="",
                lien=f"{BASE}/combos/showcombo?ref={c['id']}", formats=c.get("formats", ""), classe=k, classe_lib=lib)


# ---------------------------------------------------------------- la base partagée du serveur
def _compte():
    """Le module compte, si ce PC est connecté à un compte ; sinon None."""
    import compte
    return compte if compte._connexion().get("jeton") else None


def ranger_serveur(r):
    """Une réponse du serveur (/mtgpics : {cartes: {nom: infos, ou None si pas encore lue}, combos}), gardée ici comme
    une lecture faite aujourd'hui (« lu » : la date de la lecture sur MTGPics)."""
    d, t = _lire(), time.time()
    with _verrou:
        for i, c in (r.get("combos") or {}).items():
            d["combos"][i] = c
        for nom, info in (r.get("cartes") or {}).items():
            if info:
                d["cartes"][nom] = dict(ref=info.get("ref"), date=t, lu=info.get("date"), total=info.get("total", 0),
                                        combos=info.get("combos", []), pages=info.get("pages", 0), lues=info.get("lues", 0))
    _ecrire()


# ---------------------------------------------------------------- toutes les cartes des decks, en fond
LOT_SERVEUR = 200                  # cartes par demande au serveur
PAUSE_FOND = 60                    # secondes entre deux passages
PAUSE_ATTENTE = 20                 # le serveur n'a pas encore tout lu (il les lit tout de suite) : redemandé dans 20 s
PAUSE_ERREUR = 900                 # MTGPics ou le serveur ne répondent pas : un quart d'heure
reveil = threading.Event()
_fond = dict(actif=False, fait=0, total=0, erreur="")
_echecs = {}                       # sans compte : une carte dont la page ne se lit pas, trois fois, attend le prochain démarrage


def cartes_a_chercher(deck):
    """Cartes du deck (hors Maybeboard et terrains de base) : toutes peuvent faire partie d'une combo. Même règle sur
    le serveur (combos_mtgpics.noms_du_deck) et dans l'appli en ligne (telephone.js › aChercher)."""
    noms = {}
    for e in decks.lire(decks.chemin(deck)):
        n = e["nom"]
        if decks.categorie(e) != "Maybeboard" and n not in decks.BASES and not n.startswith("Snow-Covered "):
            noms[n] = True
    return list(noms)


def toutes_les_cartes():
    noms = {}
    for deck in decks.dossiers():
        try:
            noms.update(dict.fromkeys(cartes_a_chercher(deck)))
        except (OSError, KeyError):                        # un deck sans liste, ou parti entre-temps
            pass
    return list(noms)


def tour():
    """Un passage : les cartes des decks pas encore lues (ou il y a plus de 30 jours). Renvoie la pause d'après."""
    reste = [n for n in toutes_les_cartes() if not connue(n) and _echecs.get(n, 0) < 3]
    _fond.update(total=len(reste), fait=0)
    if not reste:
        _fond.update(actif=False, erreur="")
        return PAUSE_FOND
    c = _compte()
    _fond["actif"] = True
    try:
        if c:
            for i in range(0, len(reste), LOT_SERVEUR):
                lot = reste[i:i + LOT_SERVEUR]
                ranger_serveur(c._appel("POST", "/mtgpics", {"cartes": lot}))
                _fond["fait"] += sum(1 for n in lot if connue(n))
            _fond["erreur"] = ""
            return PAUSE_ATTENTE if _fond["fait"] < len(reste) else PAUSE_FOND
        for n in reste:
            if _compte():                                  # connecté entre-temps : la base partagée, au passage suivant
                return 1
            try:
                combos_carte(n, direct=True)
            except urllib.error.HTTPError as e:
                if e.code != 404:
                    raise
            except (urllib.error.URLError, OSError):
                raise
            except Exception as e:                         # noqa: BLE001 - une page illisible : cette carte seulement
                _echecs[n] = _echecs.get(n, 0) + 1
                print(f"MTGPics : {n} : {e}", file=sys.stderr, flush=True)
            _fond["fait"] += 1
        _fond["erreur"] = ""
        return PAUSE_FOND
    except Exception as e:                                 # noqa: BLE001 - MTGPics ou le serveur ne répondent pas
        _fond["erreur"] = "MTGPics ne répond pas" if not c else str(e)
        print(f"MTGPics : {e}", file=sys.stderr, flush=True)
        return PAUSE_ERREUR
    finally:
        _fond["actif"] = False


def boucle():
    """En fond (app.py) : les combos de toutes les cartes des decks, sans rien demander. Un deck créé ou complété sur
    le téléphone est lu dès que ce PC le reçoit ; réveillée (reveil.set()) après une modification."""
    time.sleep(10)                                         # l'Atelier démarre, la synchronisation reçoit les decks
    while True:
        pause = tour()
        reveil.wait(pause)
        reveil.clear()


def etat_deck(deck):
    """{cartes, connues, actif (il en reste, elles se lisent toutes seules), fait, total, erreur}."""
    cartes = cartes_a_chercher(deck)
    connues = sum(1 for n in cartes if connue(n))
    return dict(cartes=len(cartes), connues=connues, actif=connues < len(cartes) and not _fond["erreur"],
                fait=_fond["fait"], total=_fond["total"], erreur=_fond["erreur"])


def lancer_deck(deck):
    """Les appareils d'avant (bouton « Lire ») : la lecture en fond, tout de suite."""
    reveil.set()
    return etat_deck(deck)
