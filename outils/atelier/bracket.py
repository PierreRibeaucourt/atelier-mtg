"""Bracket d'un deck : Game Changers, combos, tours supplémentaires, destruction massive de terrains, tuteurs.

Deux sources :
- nos propres comptes (liste officielle des Game Changers via Scryfall, textes Oracle pour les tuteurs) ;
- Commander Spellbook (backend.commanderspellbook.com) : estimation de bracket et combos du deck.
Règles des brackets (Wizards, mise à jour du 14 décembre 2026) : 1-2 sans Game Changer, 3 avec 3 Game Changers au plus
et aucun de mana rapide, 4 avec 6 au plus dont 3 de mana rapide, 5 sans limite. Combos infinies à 2 cartes et plus d'un
tour supplémentaire : à partir du bracket 4 ; destruction massive de terrains : bracket 5 seulement.
"""
import hashlib
import json
import os
import re
import threading
import time
import urllib.request

import caches
import decks
import infos_cartes as ic

ICI = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(ICI, "cache_spellbook.json")
SPELLBOOK = "https://backend.commanderspellbook.com"
TAGS = {"R": (4, "Ruthless"), "S": (3, "Spicy"), "P": (3, "Powerful"), "O": (2, "Oddball"), "C": (2, "Core"), "E": (1, "Exhibition"),
        "B": (None, "carte bannie")}
# Game Changers de « mana rapide permanent » : aucun en bracket 3, 3 au plus en bracket 4 (Sol Ring n'en est pas un)
RAPIDE = {"Ancient Tomb", "Chrome Mox", "Gaea's Cradle", "Gemstone Caverns", "Grim Monolith", "Lion's Eye Diamond", "Mana Vault",
          "Mishra's Workshop", "Mox Amber", "Mox Diamond", "Mox Opal", "Serra's Sanctum"}
TUTEUR = re.compile(r"search your library for (?:a|an|up to \w+|two|three) (?![\w ,-]*\b(?:basic|lands?|plains|island|swamp|mountain|forest)\b)[\w ,-]*?cards?", re.I)


def _spellbook(endpoint, corps):
    req = urllib.request.Request(f"{SPELLBOOK}/{endpoint}", data=json.dumps(corps).encode(),
                                 headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "MTG-assistant-perso/1.0"})
    return json.load(urllib.request.urlopen(req, timeout=90))


VERSION_CACHE = 3          # change quand on garde plus d'informations par combo (les anciennes entrées sont recalculées) ;
                           # 3 : la nouvelle réponse de Spellbook (fin 2026), lue par _drapeaux
# la réponse d'estimate-bracket depuis fin 2026 : {bracket, verdicts, reasons: [{rule, cards}]} ; avant : {bracketTag,
# cards: [{card, banned, gameChanger…}]}. Nos drapeaux, d'après les règles qu'elle cite.
REGLES = {"banned": ("banned_cards",), "massLandDenial": ("mass_land_denial",), "extraTurn": ("extra_turn_cards",),
          "gameChanger": ("game_changers", "too_many_game_changers", "too_many_fast_mana_game_changers")}


def _drapeaux(est):
    """{banned, gameChanger, massLandDenial, extraTurn} : les cartes que Spellbook signale, dans l'un ou l'autre format."""
    if "reasons" in est:
        return {f: sorted({n for r in est["reasons"] if r.get("rule") in regles for n in r.get("cards") or []})
                for f, regles in REGLES.items()}
    return {f: [c["card"]["name"] for c in est.get("cards", []) if c.get(f)] for f in REGLES}


def _bracket_sb(est):
    """(bracket, libellé) selon Spellbook : son nombre (nouveau format), sinon son étiquette (« R » : Ruthless, 4)."""
    if "verdicts" in est:
        return est.get("bracket"), (None if est.get("bracket") else "deck illégal")
    tag = est.get("bracketTag")
    return TAGS.get(tag, (None, tag))


def _combo(c, dans_deck):
    noms = [u["card"]["name"] for u in c.get("uses", [])]
    tag = c.get("bracketTag")
    b, nom = (c.get("bracket"), None) if "bracket" in c and not tag else TAGS.get(tag, (None, tag))
    return dict(id=c.get("id", ""), cartes=noms, manque=[n for n in noms if n not in dans_deck],
                autres=[f"{r['template']['name']}" + (f" (×{r['quantity']})" if r.get("quantity", 1) > 1 else "") for r in c.get("requires", [])],
                produit=[p["feature"]["name"] for p in c.get("produces", [])][:8],
                description=c.get("description", ""), prerequis=c.get("easyPrerequisites", "") or "",
                prerequis2=c.get("notablePrerequisites", "") or "", mana=c.get("manaNeeded", ""),
                popularite=c.get("popularity"), identite=c.get("identity", ""),
                bracket=b, tag=nom,
                lien=f"https://commanderspellbook.com/combo/{c.get('id')}/" if c.get("id") else "")


def _liste(deck):
    """Ce qu'on envoie à Spellbook, et la clé du cache (la liste du deck, hors Maybeboard)."""
    jeu = [e for e in decks.lire(decks.chemin(deck)) if decks.categorie(e) != "Maybeboard"]
    corps = {"main": [{"card": e["nom"], "quantity": e["n"]} for e in jeu if decks.categorie(e) != "Commander"],
             "commanders": [{"card": e["nom"], "quantity": 1} for e in jeu if decks.categorie(e) == "Commander"]}
    return jeu, corps, hashlib.sha1(json.dumps(dict(corps, v=VERSION_CACHE), sort_keys=True).encode()).hexdigest()


_verrou = threading.RLock()                            # une analyse en fond et une page ouverte lisent et écrivent ce fichier


def _cache():
    with _verrou:
        return caches.lire(CACHE, {})


def _noter(deck, cle, res=None):
    """Garde l'analyse res, et « _dernier » : la dernière de chaque deck, pour l'afficher pendant que la nouvelle se fait."""
    with _verrou:
        cache = _cache()                               # relu : une autre analyse a pu l'écrire entre-temps
        if res is None and cache.get("_dernier", {}).get(deck) == cle:
            return
        if res is not None:
            cache[cle] = res
        cache.setdefault("_dernier", {})[deck] = cle
        caches.ecrire(CACHE, cache)


def spellbook_connu(deck):
    """Sans réseau : (analyse de la liste actuelle, True), sinon (dernière analyse du deck ou None, False)."""
    _, _, cle = _liste(deck)
    cache = _cache()
    if cle in cache:
        return cache[cle], True
    return cache.get(cache.get("_dernier", {}).get(deck) or ""), False


_en_cours = set()


def rafraichir(deck):
    """Analyse Spellbook de la liste actuelle, en tâche de fond (une seule à la fois par deck)."""
    if deck in _en_cours:
        return
    _en_cours.add(deck)
    try:
        spellbook(deck)
    except Exception:                                   # pas de réseau : on réessaiera au prochain affichage
        pass
    finally:
        _en_cours.discard(deck)


def spellbook(deck, force=False):
    """Estimation de bracket et combos du deck selon Commander Spellbook, gardées tant que la liste ne change pas."""
    jeu, corps, cle = _liste(deck)
    cache = _cache()
    if not force and cle in cache:
        if cache.get("_dernier", {}).get(deck) != cle:
            _noter(deck, cle)
        return cache[cle]
    est = _spellbook("estimate-bracket", corps)
    fmc = _spellbook("find-my-combos", corps)["results"]
    dans = {e["nom"] for e in jeu} | {e["nom"].split(" // ")[0] for e in jeu}
    b, libelle = _bracket_sb(est)
    res = dict(date=time.time(), tag=est.get("bracketTag"), bracket=b, libelle=libelle, **_drapeaux(est),
               combos=[_combo(c, dans) for c in fmc.get("included", [])],
               presque=[_combo(c, dans) for c in fmc.get("almostIncluded", [])][:80])
    _noter(deck, cle, res)
    return res


def bracket(deck, force=False, reseau=True):
    """Nos comptes + Spellbook + une estimation selon les règles officielles.
    reseau=False : sans attendre Spellbook, avec sa dernière analyse du deck (spellbook_a_jour dit si c'est celle de la liste actuelle)."""
    entrees = decks.lire(decks.chemin(deck))
    jeu = [e for e in entrees if decks.categorie(e) != "Maybeboard"]
    noms = [e["nom"] for e in jeu]
    I = ic.infos(noms)
    ic.game_changers(force=force)
    gc = [n for n in noms if ic.est_gc(n)]
    sans_rappel = {n: re.sub(r"\([^)]*\)", "", (I.get(n) or {}).get("texte", "")) for n in noms}   # sans texte de rappel (recyclage de terrain)
    tuteurs = [n for n in noms if TUTEUR.search(sans_rappel[n])]
    tours = [n for n in noms if re.search(r"extra turn", (I.get(n) or {}).get("texte", ""), re.I)]
    try:
        sb, a_jour = (spellbook(deck, force), True) if reseau else spellbook_connu(deck)
        sb_erreur = None
    except Exception as e:                          # Spellbook indisponible : on garde nos propres comptes
        sb, sb_erreur, a_jour = None, str(e), False
    mld = sb["massLandDenial"] if sb else []
    tours = sorted(set(tours) | set(sb["extraTurn"] if sb else []))
    combos2 = [c for c in (sb["combos"] if sb else []) if len(c["cartes"]) <= 2]
    rapides = [n for n in gc if n in RAPIDE]
    raisons = []
    if sb and sb["banned"]:
        estime, raisons = None, [f"carte bannie en Commander : {', '.join(sb['banned'])}"]
    elif len(gc) > 6 or len(rapides) > 3 or mld:
        estime = 5
        if len(gc) > 6:
            raisons.append(f"{len(gc)} Game Changers (6 au plus en bracket 4)")
        if len(rapides) > 3:
            raisons.append(f"{len(rapides)} cartes de mana rapide (3 au plus en bracket 4) : {', '.join(rapides)}")
        if mld:
            raisons.append("destruction massive de terrains : " + ", ".join(mld))
    elif len(gc) > 3 or rapides or combos2 or len(tours) > 1:
        estime = 4
        if len(gc) > 3:
            raisons.append(f"{len(gc)} Game Changers (3 au plus en bracket 3)")
        if rapides:
            raisons.append(f"mana rapide (aucun en bracket 3) : {', '.join(rapides)}")
        if combos2:
            raisons.append(f"{len(combos2)} combo{'s' if len(combos2) > 1 else ''} infinie{'s' if len(combos2) > 1 else ''} à 2 cartes (aucune en bracket 3)")
        if len(tours) > 1:
            raisons.append(f"{len(tours)} cartes de tours supplémentaires (une au plus en bracket 3)")
    elif gc:
        estime = 3
        raisons.append(f"{len(gc)} Game Changer{'s' if len(gc) > 1 else ''} : {', '.join(gc)}")
    else:
        estime = 2
        raisons.append("aucun Game Changer, aucune combo infinie à 2 cartes : bracket 2 (ou 1 si le deck est très décontracté)")
    if tours and estime and estime < 4:
        raisons.append(f"tour supplémentaire : {', '.join(tours)} (un seul)")
    return dict(estime=estime, raisons=raisons, gc=gc, gc_liste=ic._charge()["gc"].get("noms", []), gc_maj=ic._charge()["gc"].get("maj"),
                tuteurs=tuteurs, tours=tours, mld=mld, spellbook=sb, spellbook_erreur=sb_erreur, spellbook_a_jour=a_jour)
