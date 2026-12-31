"""Les decks préconstruits Commander (précons) : leurs listes, lues chez MTGJSON (données libres), avec ce qui ne change
plus une fois le deck sorti : ses combos et ses cartes à part (tours supplémentaires, destruction massive de terrains,
cartes bannies) selon Commander Spellbook, et sa régularité simulée (simu.py, sans IA : le « Tester le deck » de l'Atelier).

    python outils/atelier/precons.py               ajoute les précons sortis depuis la dernière fois
    python outils/atelier/precons.py --refaire     refait les combos et les simulations de tous

Écrit outils/atelier/precons.json (dans le dépôt, une ligne par précon). base_telephone.py en tire le fichier « precons »
de la base de cartes du site, avec ce qui change chaque jour (prix, Game Changers, rôles des cartes : donnees), lu par le
bloc « précons » des articles (app.js › blocPrecons).

Gardés : les decks « Commander Deck » de MTGJSON, sans les Collector's Editions (la même liste en brillant) ni les
Secret Lair (vendus en ligne, pas en boutique).
"""
import json
import os
import re
import sys
import time
import urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
OUTILS = os.path.dirname(ICI)
sys.path[:0] = [ICI, OUTILS]
FICHIER = os.path.join(ICI, "precons.json")
MTGJSON = "https://mtgjson.com/api/v5"
SPELLBOOK = "https://backend.commanderspellbook.com"
ENTETES = {"User-Agent": "MTG-assistant-perso/1.0", "Accept": "application/json"}
PARTIES = 1000                      # comme « Tester le deck » (simulation.TEST_N)
EXCLUS = ("SLD",)


def _get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=ENTETES), timeout=120) as r:
        return json.load(r)


def _post(url, corps):
    req = urllib.request.Request(url, data=json.dumps(corps).encode(), headers={**ENTETES, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def lire():
    try:
        with open(FICHIER, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"source": "MTGJSON (Commander Deck), Commander Spellbook, simu.py", "decks": []}


def ecrire(d):
    """Une ligne par précon : un nouveau précon fait un petit changement dans le dépôt."""
    tete = {k: v for k, v in d.items() if k != "decks"}
    with open(FICHIER, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(tete, ensure_ascii=False)[:-1] + ',\n"decks": [\n'
                + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in d["decks"]) + "\n]}\n")


def _nom(c):
    """Le nom de la carte comme dans la base (Scryfall) : « A // B » pour les deux faces."""
    return c["name"]


def liste(fichier):
    """{nom, ed, date, cmd: [noms], l: [[n, nom]]} d'un deck de MTGJSON."""
    d = _get(f"{MTGJSON}/decks/{fichier}.json")["data"]
    cmd = [_nom(c) for c in d.get("commander") or []]
    cartes = {}
    for c in d.get("mainBoard") or []:
        n = _nom(c)
        if n not in cmd:
            cartes[n] = cartes.get(n, 0) + int(c.get("count") or 1)
    return dict(nom=d["name"], ed=d["code"], date=d.get("releaseDate") or "", cmd=cmd,
                l=[[n, nom] for nom, n in cartes.items()])


def spellbook(p):
    """Les combos et les cartes à part du précon selon Commander Spellbook (estimate-bracket, find-my-combos)."""
    corps = {"main": [{"card": nom, "quantity": n} for n, nom in p["l"]],
             "commanders": [{"card": c, "quantity": 1} for c in p["cmd"]]}
    est = _post(f"{SPELLBOOK}/estimate-bracket", corps)
    fmc = _post(f"{SPELLBOOK}/find-my-combos", corps)["results"]
    import bracket
    dr = bracket._drapeaux(est)
    combos = [[u["card"]["name"] for u in c.get("uses", [])] for c in fmc.get("included", [])]
    return dict(bracket=est.get("bracket"), combos=len(combos), c2=[c for c in combos if len(c) <= 2],
                tours=dr.get("extraTurn") or [], mld=dr.get("massLandDenial") or [], bannies=dr.get("banned") or [])


_construits = {}             # dans chaque processus de calcul : le précon déjà construit (simulation.py › _cache_w)


def _morceau(chemin, debut, n):
    from simu import serie
    from simu_cartes import construire, lire_liste
    from simu_moteur import REGLAGES_DEFAUT
    if chemin not in _construits:
        _construits.clear()
        cmd, part, L = lire_liste(chemin, partenaire=True)
        _construits[chemin] = (*construire(L, cmd, part), cmd, part, L)
    C, _, cmd, part, L = _construits[chemin]
    reglages = dict(REGLAGES_DEFAUT, **({"partenaire": part} if part else {}))
    return serie(C, cmd, L, "Mixte", n, reglages["pilote"], reglages, debut)


def simuler(p, dossier, pool):
    """La régularité du précon : PARTIES parties contre la table Mixte, comme « Tester le deck » (simulation.py)."""
    from simu_cartes import construire, lire_liste
    from simu_rapport import resultats, couverture
    chemin = os.path.join(dossier, re.sub(r"[^\w-]+", "_", p["id"]) + ".txt")
    with open(chemin, "w", encoding="utf-8", newline="\n") as f:
        f.write("".join(f"1 {c} [Commander]\n" for c in p["cmd"]) + "".join(f"{n} {nom}\n" for n, nom in p["l"]))
    cmd, part, L = lire_liste(chemin, partenaire=True)
    C, cov = construire(L, cmd, part)
    futurs = [pool.submit(_morceau, chemin, d, min(50, PARTIES - d)) for d in range(0, PARTIES, 50)]
    parties = [x for f in futurs for x in f.result()]
    r = resultats({("A", "Mixte"): parties}, {"A": C[cmd]["mv"]}, ["Mixte"], ["A"])["Mixte"]["A"]
    reg, cv = r["regularite"], couverture(C, cov, L, None, False)
    return dict(verdict=reg["verdict"], indicateurs=[{k: i[k] for k in ("cle", "niveau", "valeur")} for i in reg["indicateurs"]],
                constats=reg["constats"], mesures={k: (round(v, 3) if isinstance(v, float) else v) for k, v in reg["mesures"].items()},
                comprises=round(100 * cv["comprises"] / cv["total"]) if cv["total"] else None)


def maj(refaire=False):
    from concurrent.futures import ProcessPoolExecutor
    d = lire()
    connus = {x["id"]: x for x in d["decks"]}
    tous = _get(f"{MTGJSON}/DeckList.json")["data"]
    voulus = sorted((x for x in tous if x["type"] == "Commander Deck" and x["code"] not in EXCLUS
                     and "collector" not in x["name"].lower()), key=lambda x: (x["releaseDate"] or "", x["name"]))
    dossier = os.path.join(ICI, "cache_precons")
    os.makedirs(dossier, exist_ok=True)
    sortie = []
    with ProcessPoolExecutor(max_workers=max(1, (os.cpu_count() or 2) - 1)) as pool:
        for i, x in enumerate(voulus, 1):
            p = connus.get(x["fileName"])
            if p is None:
                p = dict(id=x["fileName"], **liste(x["fileName"]))
                time.sleep(0.3)
            if refaire or "sb" not in p:
                try:
                    p["sb"] = spellbook(p)
                except Exception as e:                       # Spellbook injoignable : la prochaine fois
                    print(f"  Spellbook : {p['nom']} : {e}")
                time.sleep(1)
            if refaire or "sim" not in p:
                try:
                    p["sim"] = simuler(p, dossier, pool)
                except Exception as e:
                    print(f"  simulation : {p['nom']} : {type(e).__name__} : {e}")
            sortie.append(p)
            print(f"{i}/{len(voulus)} {p['date']} {p['ed']} {p['nom']} : {sum(n for n, _ in p['l']) + len(p['cmd'])} cartes,"
                  f" {(p.get('sim') or {}).get('verdict')}, {len((p.get('sb') or {}).get('c2') or [])} combo(s) à 2 cartes", flush=True)
            d["decks"] = sortie + [y for y in d["decks"] if y["id"] not in {z["id"] for z in sortie}
                                   and y["id"] not in {v["fileName"] for v in voulus[i:]}]
            d["date"] = time.strftime("%Y-%m-%d")
            ecrire(d)
    d["decks"] = sortie
    ecrire(d)
    return d


# ---------------------------------------------------------------- le fichier « precons » de la base de cartes du site
NIVEAUX = {"bon": 0, "juste": 1, "alerte": 2}


def _bracket(gc, rapides, sb):
    """Le bracket minimum selon les règles officielles, comme bracket.py › bracket : (bracket ou None, raisons)."""
    c2, tours, mld = sb.get("c2") or [], sb.get("tours") or [], sb.get("mld") or []
    if sb.get("bannies"):
        return None, ["carte bannie : " + ", ".join(sb["bannies"])]
    if len(gc) > 6 or len(rapides) > 3 or mld:
        return 5, [r for r in (f"{len(gc)} Game Changers" if len(gc) > 6 else "",
                               "destruction massive de terrains" if mld else "") if r]
    if len(gc) > 3 or rapides or c2 or len(tours) > 1:
        return 4, [r for r in (f"{len(gc)} Game Changers" if len(gc) > 3 else "", "mana rapide" if rapides else "",
                               f"{len(c2)} combo{'s' if len(c2) > 1 else ''} à 2 cartes" if c2 else "",
                               "tours supplémentaires" if len(tours) > 1 else "") if r]
    if gc:
        return 3, [f"{len(gc)} Game Changer{'s' if len(gc) > 1 else ''}"]
    return 2, []


def donnees(b, roles, illustration):
    """{v, date, c: [[nom, nom français ou ""]], d: [précon]} : chaque précon avec sa liste (indices dans c), son prix du
    jour (la moins chère de chaque carte, comme le bloc « analyse »), ses Game Changers, ses rôles (base_telephone.gabarit),
    son bracket minimum et sa régularité simulée. None sans precons.json."""
    from base_telephone import TERRAIN, RAMP, PIOCHE, REPONSE, BALAYAGE, GAME_CHANGER
    import bracket
    p = lire()
    if not p["decks"]:
        return None
    par_nom = {}
    for x, d in roles:
        par_nom.setdefault(x["n"], (x, d))
        par_nom.setdefault(x["n"].split(" // ")[0], (x, d))
    cartes, indices, sortie, inconnues = [], {}, [], set()

    def indice(nom, x):
        if nom not in indices:
            fr = (x or {}).get("fr") or ""
            indices[nom] = len(cartes)
            cartes.append([nom, "" if fr == nom else fr])
        return indices[nom]

    for pc in p["decks"]:
        lus = [(1, c, True) for c in pc["cmd"]] + [(n, c, False) for n, c in pc["l"]]
        prix, chers, gc, rapides, ci = 0.0, [], [], [], set()
        nb = dict(terrains=0, ramp=0, pioche=0, reponses=0, balayages=0)
        cmd, liste = [], []
        for n, nom, est_cmd in lus:
            x, d = par_nom.get(nom, (None, 0))
            if x is None:
                inconnues.add(nom)
            i = indice(x["n"] if x else nom, x)
            liste.append(i if n == 1 else [i, n])
            if est_cmd:
                cmd.append([i, illustration(x) if x else ""])
            if x is None:
                continue
            eur = x.get("eur") or 0
            prix += eur * n
            chers.append((eur, i))
            if d & GAME_CHANGER:
                gc.append(i)
                if x["n"] in bracket.RAPIDE:
                    rapides.append(i)
            if d & TERRAIN:
                nb["terrains"] += n
            else:
                for k, drap in (("ramp", RAMP), ("pioche", PIOCHE), ("reponses", REPONSE), ("balayages", BALAYAGE)):
                    if d & drap:
                        nb[k] += n
            if est_cmd:
                ci |= set(x.get("ci") or "")
        br, raisons = _bracket(gc, rapides, pc.get("sb") or {})
        sim = pc.get("sim") or {}
        ed = (b.get("editions") or {}).get(pc["ed"].lower()) or {}
        sortie.append(dict(
            id=pc["id"], nom=pc["nom"], ed=ed.get("fr") or ed.get("n") or pc["ed"], date=pc["date"],
            ci="".join(k for k in "WUBRG" if k in ci), cmd=cmd, prix=round(prix), l=liste,
            chers=[[i, round(e * 100)] for e, i in sorted(chers, reverse=True)[:3] if e >= 1],
            gc=gc, nb=nb, bracket=br, raisons=raisons, c2=[[indice(c, par_nom.get(c, (None,))[0]) for c in co] for co in (pc.get("sb") or {}).get("c2") or []],
            combos=(pc.get("sb") or {}).get("combos", 0),
            bannies=[indice(c, par_nom.get(c, (None,))[0]) for c in (pc.get("sb") or {}).get("bannies") or []],
            sim=dict(verdict=sim.get("verdict"), i=[[x["cle"], NIVEAUX.get(x["niveau"]), x["valeur"]] for x in sim.get("indicateurs") or []
                                                    if x["cle"] != "adverse"],
                     comprises=sim.get("comprises")) if sim else None))
    if inconnues:
        print("Précons : cartes absentes de la base :", ", ".join(sorted(inconnues)[:20]), file=sys.stderr)
    return dict(v=1, date=b["date"], maj=p.get("date"), c=cartes, d=sortie)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    maj(refaire="--refaire" in sys.argv)
