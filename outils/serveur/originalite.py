"""L'originalité d'un deck Commander (outil « Originalité d'un deck » des articles : app.js › blocOriginalite) : sa liste
comparée aux decks publics du même commandant sur Archidekt, terrains et cailloux mis de côté.

Archidekt n'a pas d'API documentée : on lit celle de son site (la recherche des decks d'un commandant, puis chaque deck),
au plus DECKS decks par commandant, gardés FRAIS jours dans DOSSIER (un fichier par commandant). Son choix (2026-12-30,
« 3-4 appels par mois ») : on ne demande pas d'autorisation, on reste discret. Une seule lecture à la fois, un deck à la
fois avec une pause, l'attente demandée par Archidekt respectée (429 : il en renvoie après ~250 decks lus vite), un
plafond de commandants lus par heure (NOUVEAUX_HEURE). La lecture d'un commandant se fait en fond (etat) : le site
redemande toutes les quelques secondes et montre l'avancement.

Le calcul (comme « Decks similaires » de Magic-Ville, retourné) : les cartes comparées d'un deck sont ses cartes uniques,
sans son ou ses commandants, ses terrains ni ses cailloux (artefacts non-créatures qui produisent du mana). La
ressemblance avec un autre deck : la part de vos cartes comparées qu'il joue aussi. L'originalité : 100 moins la
ressemblance moyenne avec les decks lus. Son rang : la part des decks lus moins originaux qu'elle (chacun comparé aux
autres de la même façon), avec leur originalité moyenne (autres) : les decks d'un commandant récent reprennent souvent son
préconstruit, et un deck assez classique peut être le plus original de son commandant. S'ajoutent les decks les plus proches, les cartes que la plupart jouent aussi et celles que
personne d'autre ne joue. Un deck lu presque identique à la liste (IDENTIQUE) est mis de côté : c'est sans doute le
sien, publié sur Archidekt. Un pseudo d'Archidekt qui est une adresse e-mail n'est pas montré.

    python originalite.py "<fichier archidekt.txt>"… [--base base_cartes.json.gz] [--cache dossier]   (essai sur le PC)
"""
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

ARCHIDEKT = "https://archidekt.com/api/decks/"
RECHERCHE = ARCHIDEKT + "v3/?commanderName={}&deckFormat=3&orderBy=-updatedAt&page={}"
URL_DECK = "https://archidekt.com/decks/{}"
AGENT = "AtelierMTG/1.0 (+https://atelier-mtg.com)"
DOSSIER = os.path.expanduser("~/atelier-mtg-api/archidekt")
DECKS = 30                       # decks lus par commandant : les plus récemment modifiés, complets
TAILLE = (98, 102)               # un deck complet (Archidekt › size : les cartes comptées dans le deck)
PAGES = 3                        # pages de la recherche lues au plus (60 decks chacune) pour en trouver DECKS complets
PAUSE = 0.6                      # secondes entre deux lectures : une seule à la fois (Archidekt répond 429 sinon)
ATTENTE_MAX = 90                 # secondes : l'attente demandée par Archidekt (Retry-After), plafonnée
FRAIS = 30 * 86400               # un commandant est relu au bout de ce temps
NOUVEAUX_HEURE = 20              # commandants lus sur Archidekt par heure, au plus (les autres prennent le cache)
ABANDON = 10 * 60                # une lecture sans nouvelles depuis ce temps est relancée
ECHEC = 10 * 60                  # après un échec, Archidekt n'est pas relu avant ce temps
DELAI = 20                       # secondes, pour une lecture
CARTES_MIN = 15                  # cartes comparées au moins (sinon la liste est trop courte pour conclure)
PROCHES, COURANTES = 5, 6        # decks proches et cartes courantes montrés ; les cartes uniques le sont toutes
MAX_CARTES = 250                 # cartes acceptées dans une liste
IDENTIQUE = 0.9                  # un deck lu qui a 90% de ses cartes comparées en commun avec la liste, et l'inverse : le même
RANG_MIN = 10                    # decks lus qu'il faut pour situer la liste parmi eux (rang)


class Indisponible(Exception):
    """Archidekt ne répond pas, ou trop de commandants lus cette heure : le message est pour le lecteur."""


class _Trop(Exception):
    """Archidekt demande d'attendre (429)."""
    def __init__(self, secondes):
        super().__init__(secondes)
        self.secondes = secondes


def slug(nom):
    s = "".join(c for c in unicodedata.normalize("NFD", str(nom)) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:120] or "sans-nom"


# ---------------------------------------------------------------- les cartes mises de côté
_RAPPEL = re.compile(r"\([^)]*\)")
_MANA = re.compile(r"\bAdd (?:\{|one |two |three |X |an amount|that much)")


def nature(fiche):
    """« terrain », « caillou » ou "" d'après la fiche d'une carte ({type, texte}, faces séparées par « // ») : la
    première face compte (un sort // terrain reste un sort)."""
    if not fiche:
        return ""
    t = (fiche.get("type") or "").split(" // ")[0]
    if "Land" in t:
        return "terrain"
    texte = _RAPPEL.sub("", (fiche.get("texte") or "").split("\n//\n")[0])
    if "Artifact" in t and "Creature" not in t and _MANA.search(texte):
        return "caillou"
    return ""


# ---------------------------------------------------------------- Archidekt
def _lire(url):
    """Le JSON d'une adresse d'Archidekt ; _Trop s'il demande d'attendre."""
    req = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=DELAI) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code == 429:
            try:
                raise _Trop(min(ATTENTE_MAX, max(5, int(e.headers.get("Retry-After") or 30)))) from None
            except ValueError:
                raise _Trop(30) from None
        raise


def _patient(url, essais=3):
    """_lire, en attendant quand Archidekt le demande."""
    for i in range(essais):
        try:
            return _lire(url)
        except _Trop as e:
            if i == essais - 1:
                raise OSError("Archidekt demande d'attendre") from None
            time.sleep(e.secondes)


def _deck(ident):
    """Un deck d'Archidekt : {id, nom, auteur, maj, cmd: [noms], cartes: [noms]} (sans la réserve ni le maybeboard, les
    commandants à part), ou None s'il ne se lit pas."""
    try:
        d = _patient(f"{ARCHIDEKT}{int(ident)}/")
    except (OSError, ValueError):
        return None
    hors = {c.get("name") for c in d.get("categories") or [] if c.get("includedInDeck") is False}
    cmd, cartes = set(), set()
    for c in d.get("cards") or []:
        cats = c.get("categories") or []
        nom = ((c.get("card") or {}).get("oracleCard") or {}).get("name")
        if not nom or any(x in hors for x in cats):
            continue
        (cmd if "Commander" in cats else cartes).add(nom)
    return dict(id=d.get("id"), nom=str(d.get("name") or "")[:120], auteur=str((d.get("owner") or {}).get("username") or "")[:60],
                maj=str(d.get("updatedAt") or "")[:10], cmd=sorted(cmd), cartes=sorted(cartes - cmd))


def lire_archidekt(commandant, progres=lambda lus, sur: None):
    """Les decks publics récents et complets de ce commandant, lus un par un : (nombre de decks publiés, [decks]).
    Archidekt plafonne le nombre affiché à 1000. progres(lus, sur) après chaque deck."""
    trouves, total = [], 0
    for page in range(1, PAGES + 1):
        r = _patient(RECHERCHE.format(urllib.parse.quote(commandant), page))
        total = r.get("count") or total
        trouves += [x["id"] for x in r.get("results") or []
                    if TAILLE[0] <= (x.get("size") or 0) <= TAILLE[1] and not x.get("private")]
        if len(trouves) >= DECKS or not r.get("next"):
            break
        time.sleep(PAUSE)
    trouves, decks = trouves[:DECKS], []
    progres(0, len(trouves))
    for i, ident in enumerate(trouves):
        time.sleep(PAUSE)
        d = _deck(ident)
        if d and d["cartes"]:
            decks.append(d)
        progres(i + 1, len(trouves))
    return total, decks


# ---------------------------------------------------------------- le cache et la lecture en fond
# Dans DOSSIER : <commandant>.json (les decks lus), <commandant>.encours.json (la lecture en cours : lus, sur, vu),
# <commandant>.echec (l'heure du dernier échec), lectures.json (les heures des dernières lectures, NOUVEAUX_HEURE) et
# lecture.verrou (une seule lecture à la fois, entre tous les processus du serveur).
def _json(chemin, defaut=None):
    try:
        with open(chemin, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defaut


def _ecrire(chemin, x):
    tmp = chemin + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(x, f, ensure_ascii=False)
    os.replace(tmp, chemin)


def _verrouiller(dossier):
    """Le verrou des lectures (fichier ouvert, à fermer pour le rendre), ou None s'il est pris."""
    f = open(os.path.join(dossier, "lecture.verrou"), "a")
    try:
        import fcntl
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except ImportError:                                     # Windows (l'essai sur le PC) : un seul processus
        if not _local.acquire(blocking=False):
            f.close()
            return None
        f.close = (lambda fermer: lambda: (_local.release(), fermer()))(f.close)
    except OSError:
        f.close()
        return None
    return f


_local = threading.Lock()


def etat(commandant, dossier=DOSSIER, maintenant=None):
    """Où en sont les decks d'un commandant : {pret: True, lus: {commandant, total, lu, date, decks}} (du cache, relu
    s'il a plus de FRAIS secondes), ou {pret: False, lus: n, sur: n, file: bool} pendant la lecture en fond (lancée
    ici si personne ne lit). Un cache trop vieux sert encore quand Archidekt ne peut pas être relu."""
    t = maintenant or time.time()
    os.makedirs(dossier, exist_ok=True)
    base = os.path.join(dossier, slug(commandant))
    cache = _json(base + ".json")
    if cache and t - cache.get("lu", 0) < FRAIS:
        return dict(pret=True, lus=cache)
    encours = _json(base + ".encours.json")
    if encours and t - encours.get("vu", 0) < ABANDON:
        return dict(pret=False, lus=encours.get("lus", 0), sur=encours.get("sur", DECKS), file=False)
    echec = _json(base + ".echec", 0)
    if t - echec < ECHEC:
        if cache:
            return dict(pret=True, lus=cache)
        raise Indisponible("Archidekt ne répond pas pour le moment : réessayez dans quelques minutes.")
    lectures = [x for x in _json(os.path.join(dossier, "lectures.json"), []) if t - x < 3600]
    if len(lectures) >= NOUVEAUX_HEURE:
        if cache:
            return dict(pret=True, lus=cache)
        raise Indisponible("Beaucoup de decks ont été comparés cette heure-ci : réessayez dans un moment.")
    verrou = _verrouiller(dossier)
    if not verrou:                                          # un autre commandant se lit : on attend son tour
        if cache:
            return dict(pret=True, lus=cache)
        return dict(pret=False, lus=0, sur=DECKS, file=True)
    _ecrire(os.path.join(dossier, "lectures.json"), lectures + [int(t)])
    _ecrire(base + ".encours.json", dict(commandant=commandant, lus=0, sur=DECKS, vu=int(t)))

    def lecture():
        try:
            total, decks = lire_archidekt(commandant, lambda lus, sur: _ecrire(
                base + ".encours.json", dict(commandant=commandant, lus=lus, sur=sur, vu=int(time.time()))))
            fin = time.time()
            _ecrire(base + ".json", dict(commandant=commandant, total=total, lu=int(fin),
                                         date=time.strftime("%Y-%m-%d", time.gmtime(fin)), decks=decks))
        except Exception as e:                              # noqa: BLE001 - noté : on réessaiera plus tard
            print(f"originalite : {commandant} : {type(e).__name__} : {e}", file=sys.stderr, flush=True)
            _ecrire(base + ".echec", int(time.time()))
        finally:
            try:
                os.remove(base + ".encours.json")
            except OSError:
                pass
            verrou.close()
    fil = threading.Thread(target=lecture, daemon=True)
    fil.start()
    return dict(pret=False, lus=0, sur=DECKS, file=False, fil=fil)


# ---------------------------------------------------------------- le calcul
def comparer(cartes, commandants, lus, fiche):
    """cartes : les noms anglais du deck, un par exemplaire ; commandants : ses commandants ; lus : etat()["lus"] ;
    fiche(noms) : {nom: {type, texte}} des noms connus. Le résultat de l'outil (voir le haut du fichier)."""
    cmd = {c for c in commandants if c}
    noms = sorted({c for c in cartes if c and c not in cmd})
    decks = lus["decks"][:DECKS]        # les plus récents ; un cache plus fourni ne change pas la comparaison
    if len(cmd) > 1:                    # un duo : ses decks à lui, s'il y en a assez
        meme = [d for d in decks if cmd <= set(d["cmd"])]
        decks = meme if len(meme) >= 10 else decks
    tous = sorted(set(noms).union(*[d["cartes"] for d in decks]) if decks else set(noms))
    f = fiche(tous)
    natures = {n: nature(f.get(n)) for n in tous}
    mis = {"terrain": 0, "caillou": 0}                 # comptés avec leurs exemplaires (les terrains de base)
    for n in cartes:
        if n in natures and natures[n]:
            mis[natures[n]] += 1
    vos = {n for n in noms if not natures[n]}
    res = dict(commandants=sorted(cmd), total=lus.get("total", 0), date=lus.get("date", ""), decks=len(decks),
               comparees=len(vos), terrains=mis["terrain"], cailloux=mis["caillou"])
    if len(vos) < CARTES_MIN:
        return dict(res, erreur=f"Il faut au moins {CARTES_MIN} cartes hors terrains et cailloux pour comparer le deck.")
    if not decks:
        return dict(res, originalite=100, moyenne=0, proches=[], courantes=[], uniques=sorted(vos),
                    nb_uniques=len(vos))
    hors = lambda d: {n for n in d["cartes"] if not natures.get(n)} - cmd - set(d["cmd"])
    jeux = [(d, hors(d)) for d in decks]
    # un deck d'Archidekt presque identique (90% des cartes de l'un et de l'autre) : sans doute le sien, publié là-bas
    identiques = [d for d, a in jeux if len(vos & a) >= IDENTIQUE * max(len(vos), len(a))]
    jeux = [(d, a) for d, a in jeux if d not in identiques]
    res["identiques"] = len(identiques)
    if not jeux:
        return dict(res, decks=0, originalite=100, moyenne=0, proches=[], courantes=[], uniques=sorted(vos),
                    nb_uniques=len(vos))
    sims, dans = [], {n: 0 for n in vos}
    for d, autres in jeux:
        communes = vos & autres
        for n in communes:
            dans[n] += 1
        sims.append((len(communes) / len(vos), len(communes), d))
    moyenne = sum(s for s, _, _ in sims) / len(sims)
    originalite_ = round(100 * (1 - moyenne))
    # son rang : l'originalité de chaque deck lu face aux autres, calculée de même
    # (repartition : [originalité, nom] de chacun, pour les situer sur le site, un point par deck)
    rang = autres_moyenne = None
    repartition = []
    if len(jeux) >= RANG_MIN:
        autres_o = []
        for i, (d, a) in enumerate(jeux):
            if len(a) >= CARTES_MIN:
                r = [len(a & b) / len(a) for j, (_, b) in enumerate(jeux) if j != i]
                autres_o.append(round(100 * (1 - sum(r) / len(r))))
                repartition.append([autres_o[-1], d["nom"]])
        if len(autres_o) >= RANG_MIN:
            rang = round(100 * sum(1 if o < originalite_ else 0.5 if o == originalite_ else 0 for o in autres_o) / len(autres_o))
            autres_moyenne = round(sum(autres_o) / len(autres_o))
        else:
            repartition = []
    sims.sort(key=lambda x: -x[0])
    courantes = sorted(((n, k / len(jeux)) for n, k in dans.items() if k), key=lambda x: (-x[1], x[0]))
    uniques = sorted(n for n, k in dans.items() if not k)
    # les cartes montrées : leur image, leur nom français et leur prix, pour le survol (pas citées dans l'article, la page
    # ne les connaît pas)
    montrees = [n for n, _ in courantes[:COURANTES]] + uniques
    apercus = {n: dict(fr=str(f[n].get("fr") or ""), image=str(f[n].get("image") or ""), prix=f[n].get("prix"),
                       foil=f[n].get("foil") is True)
               for n in montrees if (f.get(n) or {}).get("image")}
    return dict(res, decks=len(jeux), originalite=originalite_, moyenne=round(100 * moyenne), rang=rang, autres=autres_moyenne,
                repartition=sorted(repartition, key=lambda x: x[0]), apercus=apercus,
                proches=[dict(nom=d["nom"], auteur="" if "@" in d["auteur"] else d["auteur"], url=URL_DECK.format(d["id"]),
                              maj=d["maj"], ressemblance=round(100 * s), communes=k) for s, k, d in sims[:PROCHES]],
                courantes=[[n, round(100 * p)] for n, p in courantes[:COURANTES]],
                uniques=uniques, nb_uniques=len(uniques))


def valider(d):
    """La demande du site : {cartes: [noms], commandants: [noms]} (noms anglais) ; (cartes, commandants) ou ValueError."""
    cartes, cmd = d.get("cartes"), d.get("commandants")
    ok = lambda l, n: isinstance(l, list) and 0 < len(l) <= n and all(isinstance(x, str) and 0 < len(x) <= 150 for x in l)
    if not ok(cartes, MAX_CARTES):
        raise ValueError("Liste de cartes invalide.")
    if not ok(cmd, 2):
        raise ValueError("Indiquez le commandant du deck.")
    return cartes, cmd


# ---------------------------------------------------------------- essai sur le PC
def _essai():
    import gzip
    args = [a for i, a in enumerate(sys.argv[1:], 1) if not a.startswith("--") and sys.argv[i - 1] not in ("--base", "--cache")]
    ici = os.path.dirname(os.path.abspath(__file__))
    chemin_base = (sys.argv[sys.argv.index("--base") + 1] if "--base" in sys.argv
                   else os.path.join(ici, "..", "atelier", "base_cartes.json.gz"))
    b = json.load(gzip.open(chemin_base, "rt", encoding="utf-8"))
    b = b.get("cartes", b) if isinstance(b, dict) else b
    par = {}
    for x in (b.values() if isinstance(b, dict) else b):
        if isinstance(x, dict) and x.get("n"):
            for n in (x["n"], x["n"].split(" // ")[0]):
                par.setdefault(n.lower(), dict(type=x.get("t") or "", texte=x.get("o") or ""))

    def fiche(noms):
        return {n: par[n.lower()] for n in noms if n.lower() in par}
    for chemin in args:
        cartes, cmd = [], []
        for l in open(chemin, encoding="utf-8"):
            m = re.match(r"\s*(\d+)x?\s+(.+?)(?:\s+\([^)]*\).*?)?\s*(\[[^\]]*\])?\s*$", l)
            if not m:
                continue
            nom = re.sub(r"\s*\[[^\]]*\]\s*$", "", m.group(2)).strip()
            if m.group(3) and re.search(r"maybeboard|sideboard", m.group(3), re.I):
                continue
            (cmd if m.group(3) and "Commander" in m.group(3) else cartes).append(nom)
        dossier = sys.argv[sys.argv.index("--cache") + 1] if "--cache" in sys.argv else DOSSIER
        e = etat(cmd[0], dossier)
        while not e["pret"]:
            if e.get("fil"):
                e["fil"].join()
            else:
                time.sleep(2)
            e = etat(cmd[0], dossier)
        r = comparer(cartes, cmd, e["lus"], fiche)
        print(json.dumps(r, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    _essai()
