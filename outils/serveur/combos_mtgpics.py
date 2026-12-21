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

Toute la base de MTGPics, en plus : la liste de toutes ses combos (la recherche de combos sans carte, 20 par page,
1 926 pages fin 2026) est lue une fois par mois, quand il n'y a pas de carte à lire ; les dernières combos (« Latest
combos ») chaque jour. Une fois la liste lue en entier, une carte pas encore lue a tout de suite ses combos, celles de
la base ; sa lecture à elle vient ensuite, pour vérifier (etat_cartes). Les combos que MTGPics déclare cassées
(« Obsolete », « Not working ») ne partent pas.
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
LISTE = "/combos/results?rare_sel=&ordre=class&page_nb={}" + CLASSES   # toutes les combos, les plus fortes d'abord
LISTE_DUREE = 30 * 86400                                   # la liste complète : relue chaque mois
LISTE_REESSAI = 86400                                      # une lecture de la liste qui a mal fini : réessayée le lendemain
NOUVEAUTES = 86400                                         # les dernières combos : chaque jour
NOUVEAUTES_PAGES = 50
MAX_PAR_CARTE = 200                                        # combos d'une carte envoyées au plus (les plus fortes)
RANG = {"win": 0, "infinite": 1, "threat": 2, "lock": 3, "synergy": 4}    # l'ordre des classes de MTGPics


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


def valable(c):
    """Une combo à montrer : ni « générique » (une partie sans carte précise), ni déclarée cassée par MTGPics
    (« Obsolete », « Not working »), comme sur le PC (mtgpics.combos_gardees)."""
    return bool(c.get("cartes")) and not c.get("generique") and not (c.get("classe") or "").lower().startswith(("obsolete", "not "))


def force(c):
    """Les plus fortes d'abord, comme MTGPics (ordre=class) : la classe, une victoire avant, puis les top 8."""
    b = (c.get("classe") or "").lower()
    return RANG.get(b.split(" ")[0], 5), "win" not in b, -(c.get("top8") or 0)


def etat_cartes(s, noms, complet=True, complete=0):
    """{cartes: {nom: infos (ref, date, total, combos, pages, lues) ou None (pas encore lue)}, combos: {id: combo}}.
    complet : les combos de ces cartes, MAX_PAR_CARTE au plus par carte (les plus fortes), et toutes celles dont les
    cartes sont parmi « noms » ; sinon seulement ces dernières (un deck). complete : la date de la dernière lecture de
    la liste complète de MTGPics ; une carte pas encore lue a alors ses combos tout de suite, celles de la base
    (infos « base »), en attendant sa lecture à elle. Les combos « génériques » (une partie sans carte précise) ne
    partent pas, comme sur le PC (combos_gardees)."""
    noms = [n for n in dict.fromkeys(noms) if nom_valide(n)]
    infos, ids = {}, set()
    for lot in _lots(noms):
        for nom, lu, i in s.tous(f"SELECT nom, lu, infos FROM mtgpics_cartes WHERE nom IN ({_q_in(lot)})", *lot):
            if lu and i:
                infos[nom] = dict(json.loads(i), date=lu)
                ids.update(infos[nom].get("combos", []))
    cles = {n: simple(n) for n in noms}
    liens = {}
    for lot in _lots(set(cles.values())):                  # et celles lues en cherchant une autre carte
        for carte, combo in s.tous(f"SELECT carte, combo FROM mtgpics_liens WHERE carte IN ({_q_in(lot)})", *lot):
            liens.setdefault(carte, []).append(combo)
            ids.add(combo)
    tout = {}
    for lot in _lots(ids):
        for ident, contenu in s.tous(f"SELECT id, contenu FROM mtgpics_combos WHERE id IN ({_q_in(lot)})", *lot):
            c = json.loads(contenu)
            if valable(c):
                tout[ident] = c
    dedans = set(cles.values())
    garde = {i for i, c in tout.items() if all(simple(n) in dedans for n in c["cartes"])}
    for n in noms:
        a_elle = list(dict.fromkeys((infos.get(n) or {}).get("combos", []) + sorted(liens.get(cles[n], []))))
        fortes = sorted((i for i in a_elle if i in tout), key=lambda i: force(tout[i]))
        if complet:
            garde.update(fortes[:MAX_PAR_CARTE])
        if n not in infos and complete:
            pages = -(-len(fortes) // 20)
            infos[n] = dict(ref="", total=len(a_elle), combos=fortes[:MAX_PAR_CARTE], pages=pages,
                            lues=min(pages, MAX_PAGES), date=complete, base=True)
    return dict(cartes={n: infos.get(n) for n in noms}, combos={i: tout[i] for i in garde})


def ranger_combos(s, combos, t):
    """Des combos lues, et pour chacune les cartes qui la font."""
    inserer = "INSERT IGNORE" if s.mysql else "INSERT OR IGNORE"
    for c in combos:
        s.faire("REPLACE INTO mtgpics_combos (id, contenu, maj) VALUES (?, ?, ?)", c["id"], json.dumps(c, ensure_ascii=False), t)
        for n in dict.fromkeys(simple(x) for x in c["cartes"]):
            if nom_valide(n) and len(n) <= 200:
                s.faire(f"{inserer} INTO mtgpics_liens (carte, combo) VALUES (?, ?)", n, c["id"])


def ranger(s, nom, infos, combos, t):
    """Ce qu'on a lu d'une carte : ses combos, puis la carte."""
    ranger_combos(s, combos, t)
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
    """Les lignes d'une page de combos : résultats d'une recherche, ou « Latest combos » (sans colonne Top 8). Une
    carte scindée, que MTGPics écrit « Fire / Ice », prend son nom des decks (« Fire // Ice »)."""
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


def _liste_due(etat, t):
    return bool(etat.get("liste")) or (t - etat.get("complete", 0) >= LISTE_DUREE
                                       and t - etat.get("liste_fin", 0) >= LISTE_REESSAI)


def _nouveautes_dues(etat, t):
    return bool(etat.get("complete")) and t - etat.get("nouveautes", 0) >= NOUVEAUTES


def _page_liste(base, etat, journal):
    """Une page de la liste complète des combos de MTGPics ; la dernière lue, la base est complète (« complete ») et
    les combos qu'aucune lecture n'a vues depuis deux mois partent (retirées de MTGPics). Renvoie le nouvel état."""
    t = int(time.time())
    p = dict(etat.get("liste") or dict(page=1, pages=1, total=0, vues=0, haut=0, debut=t))
    page = _get(LISTE.format(p["page"]))
    combos = _analyser(page)
    with base.session() as s:
        ranger_combos(s, combos, t)
    nb = re.search(r'page_nb"?\s+value="?\d+"?\s*>\s*/\s*(\d+)', page)
    total = re.search(r"(\d+)\s+combos?\s+found", page)
    p.update(pages=int(nb.group(1)) if nb else p["pages"], total=int(total.group(1)) if total else p["total"],
             vues=p["vues"] + len(combos), haut=max([p["haut"]] + [int(c["id"]) for c in combos]),
             vides=p.get("vides", 0) + (not combos))
    if p["page"] < p["pages"] and p["vides"] <= 20:        # une page vide, passe ; vingt : MTGPics a changé ses pages
        return dict(etat, liste=dict(p, page=p["page"] + 1))
    if p["vues"] < 0.9 * p["total"] or not p["total"]:      # une page qui ne se lit plus : la base n'est pas complète
        journal(f"liste des combos : {p['vues']} lues sur {p['total']}, arrêtée page {p['page']} ; réessai demain")
        return dict(etat, liste=None, liste_fin=t)
    with base.session() as s:
        vieilles = [i for (i,) in s.tous("SELECT id FROM mtgpics_combos WHERE maj < ?", p["debut"] - 2 * LISTE_DUREE + 86400)]
        for lot in _lots(vieilles):
            s.faire(f"DELETE FROM mtgpics_liens WHERE combo IN ({_q_in(lot)})", *lot)
            s.faire(f"DELETE FROM mtgpics_combos WHERE id IN ({_q_in(lot)})", *lot)
    journal(f"liste des combos lue en entier : {p['vues']} combos, {p['pages']} pages"
            + (f", {len(vieilles)} retirées de MTGPics" if vieilles else ""))
    return dict(etat, liste=None, liste_fin=t, complete=t, nouveautes=t, seuil=max(p["haut"], etat.get("seuil", 0)))


def _classe_fiche(ident):
    """La classe d'une combo, sur sa fiche : « Infinite (Win) », que « Latest combos » écrit « Infinite »."""
    m = re.search(r"class=[SG]14><img src=/graph/manas_cc/l\w+\.png>\s*([^<]+?)\s*</td>", _get(f"/combos/showcombo?ref={ident}"))
    return m.group(1) if m else None


def _nouveautes(base, etat, fin, journal):
    """Les combos ajoutées depuis la dernière fois (« Latest combos », les plus récentes d'abord : numéros plus grands
    que « seuil ») ; chacune complète sa classe sur sa fiche. Pas fini avant « fin » : la lecture suivante reprend (les
    combos déjà gardées ne coûtent plus rien). Renvoie le nouvel état."""
    seuil = haut = int(etat.get("seuil", 0))
    nouvelles = 0
    for n in range(1, NOUVEAUTES_PAGES + 1):
        neuves = [c for c in _analyser(_get(f"/combos/index?page_nb={n}")) if int(c["id"]) > seuil]
        if not neuves:
            break
        with base.session() as s:
            ids = [c["id"] for c in neuves]
            connues = {i for (i,) in s.tous(f"SELECT id FROM mtgpics_combos WHERE id IN ({_q_in(ids)})", *ids)}
        for c in neuves:
            haut = max(haut, int(c["id"]))
            if c["id"] in connues or c["classe"].lower().startswith("not"):     # « Not working »
                continue
            if time.time() > fin:
                return etat
            c["classe"] = _classe_fiche(c["id"]) or c["classe"]
            with base.session() as s:
                ranger_combos(s, [c], int(time.time()))
            nouvelles += 1
    if nouvelles:
        journal(f"{nouvelles} nouvelle{'s' if nouvelles > 1 else ''} combo{'s' if nouvelles > 1 else ''}")
    return dict(etat, nouveautes=int(time.time()), seuil=haut)


def _attendre(chemin_etat, etat, quoi, e, journal):
    """MTGPics refuse (403, 429…), va mal (5xx) ou ne répond pas : plus rien pendant un quart d'heure."""
    raison = f"HTTP {e.code}" if isinstance(e, urllib.error.HTTPError) else str(e)
    _garder_etat(chemin_etat, dict(etat, pause=int(time.time()) + ATTENTE_ERREUR, erreur=f"{quoi} : {raison}"))
    journal(f"MTGPics : {raison} ({quoi}), pause de {ATTENTE_ERREUR // 60} min")


def lire(base, chemin_etat, secondes=SECONDES, journal=print, liste=True):
    """Lit pendant « secondes » au plus : les cartes en attente d'abord ; s'il n'y en a plus, la liste complète des
    combos (chaque mois), puis les nouveautés (chaque jour) ; liste=False : les cartes seulement. Renvoie le nombre de
    cartes lues."""
    debut, lues, pages, essayees = time.time(), 0, 0, []
    with base.session() as s:                              # le compte qui a fait lire une carte : gardé 24 heures
        s.faire("UPDATE mtgpics_cartes SET par = NULL WHERE par IS NOT NULL AND cree < ?", int(debut) - 86400)
    etat = _etat(chemin_etat)
    if etat.get("pause", 0) > debut:
        return 0
    while time.time() - debut < secondes:
        reste = secondes - (time.time() - debut)
        with base.session() as s:
            nom = prochaine(s, int(time.time()), essayees)
        if not nom:
            t = int(time.time())
            tache = "liste" if liste and _liste_due(etat, t) else "nouveautes" if liste and _nouveautes_dues(etat, t) else None
            if not tache or reste < 5:
                break
            try:
                if tache == "liste":
                    etat = _page_liste(base, etat, journal)
                    pages += 1
                else:
                    etat = _nouveautes(base, etat, debut + secondes - 3, journal)
            except (urllib.error.URLError, OSError) as e:   # HTTPError compris
                _attendre(chemin_etat, etat, "liste des combos", e, journal)
                return lues
            except Exception as e:                          # noqa: BLE001 - une page qui ne se lit pas : la suivante
                journal(f"liste des combos : {type(e).__name__} : {e}")
                if tache == "liste":
                    etat = dict(etat, liste=dict(etat["liste"], page=etat["liste"]["page"] + 1)) if etat.get("liste") else dict(etat, liste_fin=t)
                else:
                    etat = dict(etat, nouveautes=t)
            etat = dict(etat, pause=0, erreur="")
            _garder_etat(chemin_etat, etat)
            if tache == "nouveautes":
                break
            continue
        if reste < 8:                                      # plus le temps d'une carte : la lecture suivante la prendra
            break
        essayees.append(nom)
        try:
            infos, combos = lire_carte(nom)
        except urllib.error.HTTPError as e:
            if e.code != 404:
                _attendre(chemin_etat, etat, nom, e, journal)
                break
            _echec(base, nom, f"HTTP {e.code}", journal)
            continue
        except (urllib.error.URLError, OSError) as e:       # pas de réponse : on attend
            _attendre(chemin_etat, etat, nom, e, journal)
            break
        except Exception as e:                              # noqa: BLE001 - une page qui ne se lit pas : cette carte seulement
            _echec(base, nom, f"{type(e).__name__} : {e}", journal)
            continue
        with base.session() as s:
            ranger(s, nom, infos, combos, int(time.time()))
        lues += 1
    if lues:
        _garder_etat(chemin_etat, dict(etat, pause=0, erreur="", derniere=int(time.time())))
    if pages and etat.get("liste"):
        journal(f"liste des combos : page {etat['liste']['page'] - 1} / {etat['liste']['pages']}")
    return lues


def complete(dossier):
    """La date de la dernière lecture complète de la liste des combos de MTGPics (0 : pas encore)."""
    return int(_etat(os.path.join(dossier, "mtgpics_etat.json")).get("complete", 0))


def lire_et_noter(base, dossier, quand="", liste=True):
    """Une lecture (lire), notée dans mtgpics.log ; dossier : celui des réglages (mtgpics_etat.json, mtgpics.log)."""
    journal = _journal(os.path.join(dossier, "mtgpics.log"))
    n = lire(base, os.path.join(dossier, "mtgpics_etat.json"), journal=journal, liste=liste)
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
            lire_et_noter(base, dossier, " (à la demande)", liste=False)     # la liste complète : le cron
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
    liste = e.get("liste")
    return dict(cartes=int(total), lues=int(lues), en_attente=int(total) - int(lues), a_relire=int(a_relire),
                combos=int(combos), pause=max(0, e.get("pause", 0) - t), erreur=e.get("erreur", ""), derniere=e.get("derniere"),
                liste=f"page {liste['page']} / {liste['pages']}" if liste else None,
                complete=time.strftime("%Y-%m-%d %H:%M", time.localtime(e["complete"])) if e.get("complete") else None,
                nouveautes=time.strftime("%Y-%m-%d %H:%M", time.localtime(e["nouveautes"])) if e.get("nouveautes") else None)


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
