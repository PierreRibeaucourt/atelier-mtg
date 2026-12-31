"""L'Atelier en ligne de commande, pour l'assistant IA : ce que montre l'interface, en texte court.

Claude, dans la discussion de l'Atelier (ou tout assistant ouvert dans ce dossier), voit ainsi la même chose que
l'utilisateur : decks, statistiques, suggestions, combos, bracket, collection, achats, versions, simulations, recherche de
cartes. La commande interroge l'Atelier lancé sur ce PC (port ATELIER_PORT, 5000 par défaut) : mêmes calculs, mêmes
données. Seules les statistiques sont refaites ici, avec le calcul de l'onglet Statistiques (calculStats et
tableauBaseMana dans static/app.js) : les garder identiques.

    python outils/atelier/demander.py aide
"""
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

URL = f"http://127.0.0.1:{os.environ.get('ATELIER_PORT', '5000')}"
# lancer Claude depuis Claude, redémarrer l'Atelier qui fait tourner la discussion, toucher à la connexion GitHub : jamais d'ici
INTERDITS = ("/api/discussion", "/api/mise-a-jour", "/api/github", "/api/ouvrir-dossier")

AIDE = """Ce que montre l'Atelier, en texte. <deck> : nom du dossier (« Deck Kels ») ou une partie du nom (« kels »).

  decks                                   tous les decks : commandant, cartes, prix, bracket
  deck <deck> [--texte]                   la liste par catégorie (Maybeboard compris), prix, fonctions ; --texte : textes Oracle
  stats <deck> [--style agressif|equilibre|controle]
                                          onglet Statistiques : courbe, types, rôles (ramp, pioche, réponses ciblées,
                                          rase-board) et tags comparés au gabarit du style (Équilibré par défaut), base de
                                          mana (sources de chaque couleur, à la Karsten), main de départ, cartes les plus chères
  suggestions <deck> [theme|combos|classeur|tout] [--n 20] [--type Créatures] [--fonction Ramp] [--prixmax 2] [--texte]
                                          onglet Suggestions : cartes à ajouter, déjà filtrées (couleurs, légalité, budget,
                                          hors deck et Maybeboard), triées par intérêt ; sans groupe : les trois groupes ;
                                          « tout » ajoute les classiques de chaque fonction (10 par fonction, même loin du
                                          thème) ; --fonction sans groupe : « tout »
  ecarter <deck> <carte>                  « Écarter » une suggestion (ne plus la proposer) ; reproposer <deck> <carte> l'annule
  combos <deck> [--texte]                 onglet Combos : combos présentes (Spellbook, MTGPics, synergies de Claude)
  combos-carte <deck> <carte> [--toutes-couleurs] [--n 20]   les cartes qui combotent avec une carte
  bracket <deck> [--gc]                   onglet Bracket : estimation, raisons, Game Changers, tuteurs, avis de Spellbook ;
                                          --gc : la liste officielle des Game Changers
  collection [texte] [--classeurs] [--tout]   écran Collection : les cartes que l'utilisateur a, dans ses classeurs et dans
                                          ses decks (où est chaque exemplaire), filtrées par nom, type ou texte ;
                                          --classeurs (ou « classeur [texte] ») : seulement celles des classeurs, libres
  achats <deck>                           onglet Achats : à prendre dans les classeurs, à acheter (avec les autres decks
                                          qui ont la carte), déjà là
  versions <deck>                         versions enregistrées et historique automatique
  comparer <deck> <fichier a> [<fichier b>]   différences entre deux versions (sans fichier b : la liste actuelle)
  version <deck> <nom> [note]             enregistre la liste actuelle comme version
  simulations <deck>                      rapports de simulation (fichiers JSON dans <deck>/simulations/)
  couverture <deck>                       les cartes que le simulateur lit mal, avec les lignes qu'il ne comprend pas ;
                                          à décrire dans <deck>/simulateur.json (voir connaissances/simulateur.md)
  simuler <deck> [--n 1000] [--tables Mixte,Contrôle] [--a <version>] [--b <version>]
                                          lance un test (réglages et cartes de simulateur.json) et attend son rapport
  rapport <deck> [fichier]                un rapport de test en texte (sans fichier : le dernier)
  synergies <deck>                        la dernière analyse des synergies faite par Claude
  carte <nom>                             fiche d'une carte (français ou anglais) : textes, prix, légalité, decks qui l'ont
  chercher <texte>                        noms de cartes qui contiennent ce texte
  recherche [--deck <deck>] clé=valeur …  la page Recherche de cartes (critères ci-dessous)
  fonctions [texte]                       les fonctions (fn= de la recherche) ; avec un texte, les étiquettes Scryfall Tagger
  api GET|POST api/<chemin> [json]        n'importe quelle route de l'Atelier (outils/atelier/app.py), réponse JSON brute

Les articles du site (atelier-mtg.com/fr/articles/) et leurs outils, avec les mêmes calculs que sur le site :
  articles [mot]                          les articles publiés : titre, adresse, résumé
  article <mot|adresse>                   le texte d'un article publié (ses outils notés [Outil de l'article : …])
  gabarit [<deck>|--liste <fichier>] [--style agressif|equilibre|controle]
                                          le gabarit des 100 cartes ; avec un deck : l'analyse de l'article « Créer un deck
                                          Commander » (rôles comparés au gabarit, Game Changers, bracket minimum, bannies, prix)
  terrains <deck>|--liste <fichier> [--sans|--avec] [--budget 30] [--ub] [--payer-tout] [--style agressif|equilibre|controle]
                                          les terrains d'un deck (article « Quels terrains jouer ») : --sans « Mon deck n'a pas
                                          encore de terrains » (la liste complète), --avec « Mon deck a déjà des terrains » (les
                                          échanges) ; sans l'un ni l'autre : selon le deck ; budget en euros pour tous les
                                          terrains ; les cartes libres dans ses classeurs comptent 0 € (--payer-tout : non)
  familles <couleurs> [--max 5] [--ub] [--tout]   les familles de terrains dans ces couleurs (WUBRG), notées sur 10,
                                          avec 3 exemples dans le prix max par terrain (0 : sans limite)
  commandants [couleurs=BG] [style=…] [cout=3-4] [prix=5] [pop=4,5] [tri=pop|prix|hasard] [--duo] [--ub] [--incolore] [--recents] [--n 12]
                                          trouver son commandant (article « Choisir son commandant ») : couleurs = identité
                                          exacte ; une paire (partenaires, Background…) compte pour un, avec sa popularité
                                          (--duo : seulement les paires) ; prix des cartes, popularité en barres
                                          sur 5 (5 : les 20% les plus joués) ; styles : jetons, tribu, cimetiere,
                                          sacrifice, artefacts, enchantements, compteurs, sorts, terrains, equipements, vie,
                                          attaque, degats, pioche, defausse, blink, vol, legendaires, politique ;
                                          --recents : sortis depuis un an (première impression)

Recherche (mêmes critères que la page, tous facultatifs) :
  nom=, type=, texte=     mots à trouver (anglais ou français) ; "expression exacte", !mot exclu
  coul=WUBRG(C)           couleurs permises ; oblig=… couleurs obligatoires ; id=1 : identité de couleur au lieu de la couleur
                          (coul seul, sans id : au moins une de ces couleurs, d'autres permises, plus les incolores)
  types=CR,AR,EN,IN,SO,PL,LA,BAT   tm=2 : tous ces types à la fois
  mv=, mvmin=, mvmax=     valeur de mana ; f=, fmin=, fmax= (force) ; e=, emin=, emax= (endurance)
  fn=ramp,pioche…         fonctions (voir « fonctions »), toutes à la fois ; fn=ramp|tresors : l'une ou l'autre ;
                          fn=tuteur,-tutor-land : sans celle-là ; prixmin=, prixmax= ; gc=sans|seul ; cmd=peut|duo (commandants)
  top=1000|10000          parmi les N cartes les plus jouées en Commander (classement EDHREC)
  format=commander (par défaut) ; rar=MRUC ; eds=code,code
  ordre=couleur|nom|nomfr|type|cout|prix|pop|date|pertinence (pertinence : avec --deck) ; sens=desc ; par=30|60|120|240 ; page=
  horsdeck=1 (avec --deck) : sans les cartes déjà dans le deck"""

ORDRE_TYPES = ["Créatures", "Planeswalkers", "Batailles", "Éphémères", "Rituels", "Artefacts", "Enchantements", "Terrains", "Autres"]
TYPES_EN = [("Land", "Terrains"), ("Creature", "Créatures"), ("Planeswalker", "Planeswalkers"), ("Battle", "Batailles"),
            ("Instant", "Éphémères"), ("Sorcery", "Rituels"), ("Artifact", "Artefacts"), ("Enchantment", "Enchantements")]
# repères : le gabarit de l'article « Créer un deck Commander » (outils_articles.GABARIT_CIBLES), dans le style choisi ;
# les tags de l'utilisateur sont reconnus par leur nom (comme REPERES, app.js)
REPERES = [(r"^(ramp|acc[eé]l[eé]ration)$", "ramp"), (r"^(draw|card draw|pioche)$", "pioche"),
           (r"^(removal|d[eé]gagement|anti-?cr[eé]atures?|r[eé]ponses?( cibl[eé]es?)?|interactions?)$", "reponses"),
           (r"^(board ?wipes?|wipes?|rase-?boards?|balayages?)$", "balayages"), (r"^(lands?|terrains?)$", "terrains")]
# les rôles des sorts des 99, comptés comme le gabarit (un rase-board n'est pas une réponse ciblée) : ROLES_STATS, app.js
ROLES_STATS = [("Ramp", "ramp", lambda f: "Ramp" in f), ("Pioche", "pioche", lambda f: "Pioche" in f),
               ("Réponses ciblées", "reponses", lambda f: "Balayages" not in f and ("Removal" in f or "Contresorts" in f)),
               ("Rase-board", "balayages", lambda f: "Balayages" in f), ("Tuteurs", "", lambda f: "Tuteurs" in f),
               ("Recursion", "", lambda f: "Recursion" in f), ("Protection", "", lambda f: "Protection" in f),
               ("Autres", "", lambda f: not f)]
STYLES = {"agressif": "Agressif", "equilibre": "Équilibré", "controle": "Contrôle"}
COULEURS = [("W", "Blanc"), ("U", "Bleu"), ("B", "Noir"), ("R", "Rouge"), ("G", "Vert")]
BASIQUES = {"W": "Plains", "U": "Island", "B": "Swamp", "R": "Mountain", "G": "Forest"}
GROUPES = {"theme": "Thème", "combos": "Combos", "classeur": "Classeur", "tout": "Tout"}
SOURCES = {"mtgpics": "MTGPics", "spellbook": "Commander Spellbook", "claude": "synergie trouvée par Claude"}


# ---------------------------------------------------------------- accès à l'Atelier
def sortir(message):
    print(message)
    sys.exit(1)


def api(chemin, corps=None, methode=None):
    methode = methode or ("GET" if corps is None else "POST")
    if chemin.startswith(INTERDITS) or (methode == "POST" and "/partage" in chemin):
        sortir("Pas depuis l'assistant : la discussion, la mise à jour de l'Atelier et la publication des pages partagées "
               "se font dans l'interface, par l'utilisateur.")
    donnees = None if corps is None and methode == "GET" else json.dumps(corps or {}).encode("utf-8")
    req = urllib.request.Request(URL + chemin, data=donnees, method=methode,
                                 headers={"Content-Type": "application/json"} if donnees is not None else {})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        texte = e.read().decode("utf-8", "replace")
        try:
            texte = json.loads(texte).get("erreur") or texte
        except (ValueError, AttributeError):
            pass
        sortir(f"Erreur de l'Atelier ({e.code}) : {str(texte)[:600]}")
    except OSError:
        sortir(f"L'Atelier ne répond pas sur {URL} : il faut le lancer (raccourci « Atelier MTG »), puis recommencer.")


def q(x):
    return urllib.parse.quote(str(x), safe="")


def norm(t):
    t = unicodedata.normalize("NFD", str(t or "").lower())
    return re.sub(r"\s+", " ", "".join(c for c in t if unicodedata.category(c) != "Mn")).strip()


def trouver_deck(nom):
    ds = api("/api/decks")
    n = re.sub(r"^deck ", "", norm(nom))
    for d in ds:
        if n in (re.sub(r"^deck ", "", norm(d["id"])), norm(d["titre"])):
            return d["id"]
    cands = [d for d in ds if n and (n in norm(d["id"]) or n in norm(d["titre"])
                                     or any(n in norm(c) for c in d.get("commandants") or []))]
    if len(cands) == 1:
        return cands[0]["id"]
    sortir(f"Deck « {nom} » {'ambigu' if cands else 'introuvable'}. Decks : " + " ; ".join(d["id"] for d in (cands or ds)))


def trouver_carte(nom):
    """Le nom anglais exact d'une carte écrite en anglais ou en français."""
    res = api("/api/recherche/noms?q=" + q(nom)) or []
    n = norm(nom)
    for x in res:
        if n in (norm(x["nom"]), norm(x.get("fr"))):
            return x["nom"]
    if res:
        return res[0]["nom"]
    sortir(f"Carte « {nom} » introuvable.")


def budget():
    o = api("/api/options")
    b = o.get("budget") if o.get("budget") is not None else o.get("budget_defaut")
    return b or None


# ---------------------------------------------------------------- mise en forme
def euros(x):
    return "prix ?" if x is None else f"{x:.2f} €".replace(".", ",")


def pct(p):
    return f"{math.floor(p * 100)}%"


def nom2(vo, fr):
    return f"{vo} ({fr})" if fr and norm(fr) != norm(vo) else vo


def une_ligne(t):
    return re.sub(r"\s*\n\s*", " / ", (t or "").strip())


def prix_txt(p, b):
    return euros(p) + (" (au-dessus du budget)" if b and p is not None and p > b else "")


def type_carte(t):
    return next((fr for en, fr in TYPES_EN if re.search(rf"\b{en}\b", t or "")), "Autres")


def repere_role(k, style):
    import outils_articles
    a, b = outils_articles.GABARIT_CIBLES[style][k]
    return f"{a} à {b}"


def repere(t, style="equilibre"):
    return next((repere_role(k, style) for motif, k in REPERES if re.match(motif, t.strip(), re.I)), "")


def options(args, drapeaux=(), valeurs=()):
    """Sépare les --drapeaux, les --clé valeur et le reste."""
    res, reste, i = {}, [], 0
    while i < len(args):
        a = args[i]
        if a.startswith("--") and a[2:] in drapeaux:
            res[a[2:]] = True
        elif a.startswith("--") and a[2:] in valeurs and i + 1 < len(args):
            res[a[2:]] = args[i + 1]
            i += 1
        else:
            reste.append(a)
        i += 1
    return res, reste


def il_faut(args, n, usage):
    if len(args) < n:
        sortir("Usage : python outils/atelier/demander.py " + usage)


# ---------------------------------------------------------------- commandes
def c_decks(args):
    for d in api("/api/decks"):
        gc = f" · Game Changers : {', '.join(d['gc'])}" if d.get("gc") else ""
        maybe = f" · Maybeboard {d['maybe']}" if d.get("maybe") else ""
        print(f"- {d['id']} : {' + '.join(d.get('commandants') or []) or 'sans commandant'} · {d['total']}/100 cartes"
              f" · {euros(d.get('prix_total'))} · bracket {d.get('bracket') or '?'}{gc}{maybe}")


def c_deck(args):
    o, args = options(args, drapeaux=("texte",))
    il_faut(args, 1, "deck <deck> [--texte]")
    d = api("/api/decks/" + q(trouver_deck(args[0])))
    b = budget()
    print(f"{d['id']} · {' + '.join(d.get('commandants') or [])} · identité {''.join(d.get('identite') or []) or 'incolore'}"
          f" · {d['total']}/100 cartes · {euros(d.get('prix_total'))} · bracket {d.get('bracket')}")
    for r in d.get("bracket_raisons") or []:
        print(f"  bracket : {r}")
    if d.get("trop_cher"):
        print(f"  au-dessus du budget ({euros(b)}) : {', '.join(d['trop_cher'])}")
    if d.get("alertes"):
        print("  alertes : " + json.dumps(d["alertes"], ensure_ascii=False))
    par = {}
    for c in d["cartes"]:
        par.setdefault(c["cat"], []).append(c)
    ordre = sorted(par, key=lambda k: (k != "Commander", k == "Maybeboard", -sum(c["n"] for c in par[k]), k))
    for cat in ordre:
        print(f"\n{cat} ({sum(c['n'] for c in par[cat])})")
        for c in par[cat]:
            i = c.get("info") or {}
            autres_tags = [t for t in c.get("tags") or [] if t != cat]
            bits = [i.get("cout") or "", i.get("fr_type") or i.get("type") or "", prix_txt(i.get("prix"), b)]
            if i.get("gc"):
                bits.append("Game Changer")
            if c.get("fonctions"):
                bits.append("fonctions : " + ", ".join(c["fonctions"]))
            if autres_tags:
                bits.append("tags : " + ", ".join(autres_tags))
            print(f"  {c['n']}x {nom2(c['nom'], i.get('fr'))} — " + " — ".join(x for x in bits if x))
            if o.get("texte") and i.get("texte"):
                print(f"     {une_ligne(i['texte'])}")


def _pips(c, x):
    return sum(1 for s in re.findall(r"\{[^}]+\}", (c.get("info") or {}).get("cout") or "") if x in s)


# base de mana, à la manière de Frank Karsten (2022) : comme sourcesKarsten, besoinCouleur et repereTerrains (app.js),
# tous les terrains comptés, même engagés et même pour un sort à 1 mana (en Commander, le tour 1 compte peu),
# avec les mêmes tables (SEUILS_SOURCES : pour 30 à 44 terrains, valeur de mana 1 à 7 puis 1 à 5 symboles ; 0 : hors de
# portée ; TERRAINS_TOUR4 : 4 terrains au tour 4, mulligans compris)
SEUILS_SOURCES = [
  [16, 0, 0, 0, 0, 16, 25, 0, 0, 0, 14, 22, 28, 0, 0, 13, 20, 25, 29, 0, 12, 18, 23, 27, 30, 11, 16, 21, 25, 28, 10, 15, 19, 23, 26],
  [17, 0, 0, 0, 0, 16, 25, 0, 0, 0, 15, 23, 29, 0, 0, 13, 20, 26, 30, 0, 12, 18, 24, 28, 31, 11, 17, 21, 25, 29, 10, 16, 20, 23, 27],
  [17, 0, 0, 0, 0, 16, 26, 0, 0, 0, 15, 23, 30, 0, 0, 14, 21, 27, 31, 0, 12, 19, 24, 28, 32, 11, 17, 22, 26, 30, 11, 16, 20, 24, 28],
  [17, 0, 0, 0, 0, 17, 26, 0, 0, 0, 15, 24, 31, 0, 0, 14, 22, 28, 32, 0, 13, 19, 25, 29, 33, 12, 18, 23, 27, 30, 11, 17, 21, 25, 28],
  [17, 0, 0, 0, 0, 17, 27, 0, 0, 0, 16, 25, 31, 0, 0, 14, 22, 28, 33, 0, 13, 20, 26, 30, 34, 12, 18, 23, 28, 31, 11, 17, 22, 26, 29],
  [18, 0, 0, 0, 0, 17, 27, 0, 0, 0, 16, 25, 32, 0, 0, 15, 23, 29, 34, 0, 13, 21, 26, 31, 35, 12, 19, 24, 28, 32, 12, 17, 22, 26, 30],
  [18, 0, 0, 0, 0, 17, 28, 0, 0, 0, 16, 26, 33, 0, 0, 15, 23, 30, 35, 0, 14, 21, 27, 32, 36, 13, 19, 25, 29, 33, 12, 18, 23, 27, 31],
  [18, 0, 0, 0, 0, 18, 28, 0, 0, 0, 17, 26, 33, 0, 0, 15, 24, 30, 36, 0, 14, 22, 28, 33, 36, 13, 20, 25, 30, 34, 12, 18, 23, 28, 32],
  [19, 0, 0, 0, 0, 18, 28, 0, 0, 0, 17, 26, 34, 0, 0, 16, 24, 31, 36, 0, 14, 22, 28, 33, 37, 13, 20, 26, 31, 35, 13, 19, 24, 29, 33],
  [19, 0, 0, 0, 0, 18, 29, 0, 0, 0, 17, 27, 35, 0, 0, 16, 25, 32, 37, 0, 15, 23, 29, 34, 38, 14, 21, 27, 32, 36, 13, 19, 25, 29, 33],
  [19, 0, 0, 0, 0, 18, 29, 0, 0, 0, 17, 27, 35, 0, 0, 16, 25, 32, 38, 0, 15, 23, 29, 35, 39, 14, 21, 27, 32, 37, 13, 20, 25, 30, 34],
  [19, 0, 0, 0, 0, 19, 30, 0, 0, 0, 18, 28, 36, 0, 0, 16, 26, 33, 39, 0, 15, 23, 30, 36, 40, 14, 22, 28, 33, 37, 14, 20, 26, 31, 35],
  [20, 0, 0, 0, 0, 19, 30, 0, 0, 0, 18, 28, 37, 0, 0, 17, 26, 34, 40, 0, 16, 24, 31, 36, 41, 15, 22, 28, 34, 38, 14, 21, 27, 31, 36],
  [20, 0, 0, 0, 0, 19, 30, 0, 0, 0, 18, 29, 37, 0, 0, 17, 26, 34, 41, 0, 16, 24, 31, 37, 42, 15, 23, 29, 34, 39, 14, 21, 27, 32, 37],
  [20, 0, 0, 0, 0, 19, 31, 0, 0, 0, 18, 29, 38, 0, 0, 17, 27, 35, 41, 0, 16, 25, 32, 38, 43, 15, 23, 30, 35, 40, 14, 22, 28, 33, 37]]
TERRAINS_TOUR4 = [0.678, 0.705, 0.731, 0.755, 0.778, 0.799, 0.819, 0.836, 0.853, 0.869, 0.883, 0.896, 0.906, 0.919, 0.927]
MDFC_MYTHIQUES = {"Agadeem's Awakening", "Emeria's Call", "Sea Gate Restoration", "Shatterskull Smashing", "Turntimber Symbiosis"}


def _borner(L):
    return min(44, max(30, math.floor(L + 0.5))) - 30


def seuil_sources(L, mv, k):
    m = min(7, max(1, math.ceil(mv or 0)))
    n = min(5, m, k)
    return SEUILS_SOURCES[_borner(L)][(m - 1) * 5 + n - 1] or math.inf


def _pips_purs(c, x):
    return len(re.findall(r"\{" + x + r"\}", (c["info"].get("cout") or "").split(" // ")[0]))


def _parts_couleurs(c):
    """Les symboles de couleur d'une carte, comptés comme la colonne Symboles de la base de mana (_pips : un hybride compte
    pour chacune de ses couleurs) ; {} : une carte sans couleur ; app.js › partsCouleurs."""
    return {x: _pips(c, x) for x, _ in COULEURS if _pips(c, x)}


PARTIES_SEUL, TOURS_SEUL = 1000, 10


def _hasard(graine):
    """mulberry32, comme hasard (app.js) : les mêmes parties des deux côtés."""
    a = graine & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def r():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return r


def _parties_seul(bib, cmds, rampe, terrain):
    """Les parties jouées seul de couleursParTour (app.js) : par tour, {n : cartes lancées, sym : symboles par couleur}."""
    pioche = [c for c in bib for _ in range(c["n"])]

    def cout(c):
        return (c["info"].get("mv") or 0) + (X_VAUT if _a_x(c) else 0)
    parts = {id(c): _parts_couleurs(c) for c in pioche + cmds}
    tours = [dict(n=0, inc=0, sym={}) for _ in range(TOURS_SEUL)]
    for g in range(PARTIES_SEUL):
        r = _hasard(g + 1)
        for _ in range(2):
            pile = list(pioche)
            for i in range(len(pile) - 1, 0, -1):
                j = math.floor(r() * (i + 1))
                pile[i], pile[j] = pile[j], pile[i]
            main, pile = pile[:7], pile[7:]
            if 2 <= sum(1 for c in main if terrain(c)) <= 5:
                break
        zone = list(cmds)
        terrains = bonus = 0
        for tour in range(1, TOURS_SEUL + 1):
            if pile:
                main.append(pile.pop(0))
            i = next((k for k, c in enumerate(main) if terrain(c)), None)
            if i is not None:
                del main[i]
                terrains += 1
            mana, plus = terrains + bonus, 0
            e = tours[tour - 1]
            while True:
                choix = None
                for de, k, c in [(zone, 0, c) for c in zone] + [(main, 1 if rampe(c) else 2, c) for c in main if not terrain(c)]:
                    if cout(c) > mana or (k == 2 and tour < TOUR_MIN):
                        continue
                    if not choix or k < choix[1] or (k == choix[1] and cout(c) > cout(choix[2])):
                        choix = (de, k, c)
                if not choix:
                    break
                de, _, c = choix
                de.pop(next(k for k, x in enumerate(de) if x is c))
                mana -= cout(c)
                if rampe(c):
                    plus += 2 if "{C}{C}" in _sans_rappels(c["info"].get("texte")) else 1
                e["n"] += 1
                if not parts[id(c)]:
                    e["inc"] += 1
                for x, v in parts[id(c)].items():
                    e["sym"][x] = e["sym"].get(x, 0) + v
            bonus += plus
    return tours


def _sans_rappels(s):
    return re.sub(r"\([^)]*\)", "", s or "")


def _mdfc_terrain(c):
    return bool(re.search(r"\bLand\b", ((c["info"].get("dos") or {}).get("type") or "")))


def _couleurs_cherchees(s, basiques):
    m = re.search(r"search your library for ([^.]*)", s, re.I)
    if not m:
        return []
    nommes = [x for x, t in BASIQUES.items() if re.search(rf"\b{t}\b", m.group(1))]
    return nommes or (basiques if re.search(r"\bbasic land|land card with a basic land type", m.group(1), re.I) else [])


# les cartes qui font de chaque terrain une source de toutes les couleurs (Prismatic Omen) : comme un caillou de chacune
FIXEUR = re.compile(r"lands you control are every basic land type", re.I)


def _sources_karsten(terrains, sorts, ids):
    basiques = [x for x in BASIQUES if any(re.search(r"\bBasic\b", t["info"].get("type") or "")
                                           and re.search(rf"\b{BASIQUES[x]}\b", t["info"].get("type") or "") for t in terrains)]
    choix = 2 / 3 if len(ids) >= 3 else 1
    res = {x: dict(terrains=[], autres=[]) for x in ids}
    for t in terrains:
        s = _sans_rappels(t["info"].get("texte"))
        cherche = _couleurs_cherchees(s, basiques)
        parmi = bool(re.search(r"search your library for [^.]*\bbasic land", s, re.I)) or _mdfc_terrain(t)
        w = 0.75 if t["nom"] in ("Exotic Orchard", "Reflecting Pool") else choix if parmi else 1     # ils dépendent des autres terrains
        for x in ids:
            if x in (t["info"].get("produit") or []) or x in cherche:
                res[x]["terrains"].append(dict(c=t, w=w))
    for c in sorts:
        ty, s, mv, produit = c["info"].get("type") or "", _sans_rappels(c["info"].get("texte")), c["info"].get("mv") or 0, c["info"].get("produit") or []
        for x in ids:
            src = None
            if _mdfc_terrain(c):
                if x in produit:
                    src = dict(w=1 if c["nom"].split(" // ")[0] in MDFC_MYTHIQUES else 0.8, mv_min=0)
            elif x in produit and not re.search(r"\b(Instant|Sorcery)\b", ty) and (
                    re.search(r"\{T\}(?:(?!sacrifice)[^:])*: add", s, re.I)
                    or re.search(r"\bEnchantment\b", ty) and re.search(r"\badds? (an additional|one mana|\{)", s, re.I)):
                src = dict(w=0.5 if re.search(r"\bCreature\b", ty) or c["nom"] == "Fellwar Stone" else 0.75, mv_min=mv + 1)
            elif re.search(r"onto the battlefield", s, re.I) and x in _couleurs_cherchees(s, basiques):
                src = dict(w=0.75, mv_min=mv + 1) if mv <= 2 else dict(w=0.5, mv_min=mv + 2)
            elif FIXEUR.search(s):
                src = dict(w=0.5 if re.search(r"\bCreature\b", ty) else 0.75, mv_min=mv + 1)
            if src:
                res[x]["autres"].append(dict(c=c, **src))
    return res


def _somme_w(l):
    return sum(e["w"] * e["c"]["n"] for e in l)


def _frac(x):
    """Comme fracSources (app.js) : un entier, sinon un chiffre après la virgule, arrondi au plus proche (0,25 → 0,3)."""
    return str(round(x)) if abs(x - round(x)) < 0.05 else f"{math.floor(x * 10 + 0.5) / 10:.1f}".replace(".", ",")


def _poids(w):
    return next((t for v, t in ((0.75, "3/4"), (0.5, "1/2"), (2 / 3, "2/3")) if abs(v - w) < 0.01), f"{w:.1f}".replace(".", ","))


# le tour où l'on veut lancer un sort, pour compter ses sources (Karsten : sa valeur de mana). X compte pour 2. En
# Commander, les deux premiers tours servent aux terrains et au ramp : un sort qui n'est ni du ramp (une source de mana,
# ou du ramp à 2 manas ou moins) ni un commandant compte comme lancé au tour 3 au plus tôt (app.js › tourPrevu)
TOUR_MIN, X_VAUT = 3, 2


def _tour_prevu(mv, x=False, rampe=False, cmd=False):
    t = max(1, math.ceil(mv or 0)) + (X_VAUT if x else 0)
    return t if rampe or cmd else max(TOUR_MIN, t)


def _a_x(c):
    return "{X}" in (c["info"].get("cout") or "").split(" // ")[0]


def _sources_pour(src, mv):
    terrains = src["terrains"]
    autres = [e for e in src["autres"] if mv >= e["mv_min"]]
    return dict(terrains=terrains, autres=autres, t=_somme_w(terrains), a=_somme_w(autres))


def _besoin_couleur(lanceurs, L, x, src, tour_de):
    lignes = []
    for c in lanceurs:
        k = _pips_purs(c, x)
        if not k:
            continue
        multi = sum(1 for y, _ in COULEURS if _pips_purs(c, y)) >= 2
        tour = tour_de(c)
        besoin = seuil_sources(L, tour, k) + (1 if multi else 0)
        p = _sources_pour(src, tour)
        lignes.append(dict(c=c, tour=tour, besoin=besoin, p=p, ecart=besoin - p["t"] - p["a"], cmd=c["cat"] == "Commander"))
    atteignables = [l for l in lignes if l["besoin"] < math.inf]
    pire = max(atteignables, key=lambda l: (l["ecart"], l["cmd"], l["besoin"]), default=None)
    return dict(lignes=lignes, pire=pire, hors_portee=[l for l in lignes if l["besoin"] == math.inf],
                sous=[l for l in atteignables if l["ecart"] > 0.05])


def _niveau_mana(ecart):
    return "confortable" if ecart < 0.05 else "juste" if ecart < 2.05 else "insuffisant"


def _pas_cher_parts(c):
    """(pioche, ramp) : sort de pioche, sort de ramp à 2 manas ou moins, selon les définitions de Karsten (texte Oracle) ;
    app.js › pasCherParts."""
    if (c["info"].get("mv") or 0) > 2:
        return False, False
    o = _sans_rappels(c["info"].get("texte")).lower()
    crea = bool(re.search(r"\bCreature\b", c["info"].get("type") or ""))
    pioche = ((re.search(r"draw a card|draw two cards|draw three cards|draws cards|draws two cards|draws three cards", o)
               and not re.search(r"\{4\}|blood token|investigate", o) and (not crea or ("when" in o and "enters" in o)))
              or (not crea and all(m in o for m in ("look", "library", "put", "your hand")) and not re.search(r"pay |pays", o))
              or re.search(r"cycling (\{1\}|\{[wubrgc]\})(?!\{)", o))
    rampe = (("add " in o and not re.search(r"add its ability|add a lore counter", o) and not (crea and "dies" in o))
             or ("search" in o and "your library" in o and re.search(r"land|basic", o) and "sacrifice" not in o)
             or ("enchanted land is tapped" in o and "adds an additional" in o)
             or ("put a creature card with" in o and "from your hand onto the battlefield" in o))
    return bool(pioche), bool(rampe)


def _pas_cher(c):
    """Sort de pioche ou de ramp à 2 manas ou moins (formule du nombre de terrains de Karsten)."""
    return any(_pas_cher_parts(c))


def _repere_terrains(sorts, mdfc, mv_moy):
    if not sorts:
        return None
    pas_chers = sum(c["n"] for c in sorts if _pas_cher(c))
    m = sum(c["n"] * (0.74 if c["nom"].split(" // ")[0] in MDFC_MYTHIQUES else 0.38) for c in mdfc)
    return dict(val=31.42 + 3.13 * mv_moy - 0.28 * pas_chers, pas_chers=pas_chers, mdfc=m)


def c_stats(args):
    o, args = options(args, valeurs=("style",))
    il_faut(args, 1, "stats <deck> [--style agressif|equilibre|controle]")
    style = norm(o.get("style") or "equilibre").replace(" ", "")
    if style not in STYLES:
        sortir("Style : agressif, equilibre ou controle.")
    d = api("/api/decks/" + q(trouver_deck(args[0])))
    nb = lambda l: sum(c["n"] for c in l)                       # noqa: E731
    noms = lambda l: ", ".join((f"{c['n']}× " if c["n"] > 1 else "") + c["nom"] for c in l)      # noqa: E731
    terrain = lambda c: type_carte(c["info"].get("type")) == "Terrains"                            # noqa: E731
    jeu = [c for c in d["cartes"] if c["cat"] != "Maybeboard"]
    bib = [c for c in jeu if c["cat"] != "Commander"]
    sorts = [c for c in bib if not terrain(c)]
    terrains = [c for c in bib if terrain(c)]
    cmds = [c for c in jeu if c["cat"] == "Commander"]
    mdfc = [c for c in sorts if (c["info"].get("dos") or {}).get("type") and re.search(r"\bLand\b", c["info"]["dos"]["type"])]
    N, K = nb(bib), nb(terrains)
    if not N:
        sortir("Aucune carte.")
    mv_moy = sum((c["info"].get("mv") or 0) * c["n"] for c in sorts) / (nb(sorts) or 1)
    t4 = TERRAINS_TOUR4[K - 30] if 30 <= K <= 44 else None
    rep = _repere_terrains(sorts, mdfc, mv_moy)
    rep_terrains = str(math.floor(rep["val"] + 0.5)) if rep else ""
    print(f"{d['id']} : {d['total']}/100 cartes · {N - K} sorts · {K} terrains"
          + (f" (repère {rep_terrains}, formule de Karsten : 31,42 + 3,13 × coût moyen − 0,28 × {rep['pas_chers']} sorts de pioche"
             f" ou de ramp à 2 manas ou moins" + (f", cartes modales + {rep['mdfc']:.2f} terrain".replace(".", ",") if rep["mdfc"] else "")
             + ")" if rep else "")
          + (f" + {', '.join(c['nom'] for c in mdfc)} (verso terrain)" if mdfc else "")
          + f" · coût moyen {mv_moy:.2f}".replace(".", ",")
          + (f" · 4 terrains au tour 4 : {round(t4 * 100)}% (mulligans compris)" if t4 is not None else "")
          + f" · prix {euros(d.get('prix_total'))} · Game Changers : {', '.join(d.get('gc') or []) or 'aucun'}")
    courbe = [[c for c in sorts if min(7, math.floor(c["info"].get("mv") or 0)) == k] for k in range(8)]
    print("\nCourbe de mana (sorts des 99) : " + " · ".join(f"{'7+' if k == 7 else k} : {nb(l)}" for k, l in enumerate(courbe)))
    print("Types : " + " · ".join(f"{t} {nb(l)}" for t in ORDRE_TYPES
                                   for l in [[c for c in bib if type_carte(c["info"].get("type")) == t]] if l))
    print(f"\nRôles des sorts des 99, comptés comme le gabarit de l'article « Créer un deck Commander » (une carte compte dans"
          f" chacun des siens, un rase-board n'est pas une réponse ciblée) ; repères du style {STYLES[style]} (--style) :")
    for f, k, ok in ROLES_STATS:
        l = [c for c in sorts if ok(c.get("fonctions") or [])]
        if l or k:
            r = repere_role(k, style) if k else ""
            print(f"  {f} : {nb(l)}{f' (repère {r})' if r else ''}{' — ' + noms(l) if l else ''}")
    tags = {}
    for c in jeu:
        for t in c.get("tags") or []:
            if t not in ("Commander", "Maybeboard"):
                tags.setdefault(t, []).append(c)
    if tags:
        print("\nTags de l'utilisateur :")
        for t, l in sorted(tags.items(), key=lambda x: -nb(x[1])):
            r = rep_terrains if rep_terrains and re.match(r"^(lands?|terrains?)$", t.strip(), re.I) else repere(t, style)
            print(f"  {t} : {nb(l)}{f' (repère {r})' if r else ''}")
    # base de mana : comme tableauBaseMana (app.js) ; seul le manque est un défaut
    ident = d.get("identite") or []
    coul = []
    for x, nom in COULEURS:
        cartes = [c for c in sorts if _pips(c, x)]
        if not (x in ident if ident else cartes):
            continue
        coul.append(dict(x=x, nom=nom, cartes=cartes, symboles=sum(_pips(c, x) * c["n"] for c in sorts),
                         cmd=sum(_pips(c, x) for c in cmds)))
    if not coul:
        return
    ids = [k["x"] for k in coul]
    tot_d = sum(k["symboles"] + k["cmd"] for k in coul) or 1

    def mono(x):
        return [t for t in terrains if [y for y in (t["info"].get("produit") or []) if y in ids] == [x]]
    sources = _sources_karsten(terrains, sorts, ids)
    lanceurs = sorts + cmds
    # le ramp, lancé à son tour : les sources de mana (hors cartes sort // terrain) et le ramp à 2 manas ou moins
    rampes = {id(e["c"]) for x in ids for e in sources[x]["autres"] if e["mv_min"] > 0}

    def tour_de(c):
        return _tour_prevu(c["info"].get("mv"), x=_a_x(c), rampe=id(c) in rampes or _pas_cher_parts(c)[1],
                           cmd=c["cat"] == "Commander")
    base = []
    for k in coul:
        b = _besoin_couleur(lanceurs, K, k["x"], sources[k["x"]], tour_de)
        if not b["lignes"]:
            cede = nb(mono(k["x"]))
        else:
            cede = max(0, min(nb(mono(k["x"])), math.floor((-b["pire"]["ecart"] if b["pire"] else 0) + 1e-9)))
        base.append((k, (k["symboles"] + k["cmd"]) / tot_d, b, cede))
    poids = lambda l: ", ".join(f"{e['c']['nom']}{'' if e['w'] >= 1 else ' ' + _poids(e['w'])}" for e in l)     # noqa: E731
    print(f"\nBase de mana (à la manière de Karsten : les sources qu'il faut pour lancer chaque sort à son tour 9 fois sur 10,"
          f" avec {K} terrains ; le tour d'un sort : sa valeur de mana, X = {X_VAUT}, au plus tôt le tour {TOUR_MIN} sauf le ramp et"
          f" les commandants, car les deux premiers tours servent aux terrains et au ramp ; seul le manque compte) :")
    for k, pd, b, _ in base:
        if not b["pire"]:
            p0 = _sources_pour(sources[k["x"]], 2)
            quoi = ("hors de portée à leur tour : " + ", ".join(l["c"]["nom"] for l in b["hors_portee"])) if b["lignes"] \
                else "aucun sort ne demande cette couleur"
            print(f"  {k['nom']} : {quoi} · {_frac(p0['t'])} terrains, {_frac(p0['a'])} autres sources")
            continue
        pire = b["pire"]
        p, tour = pire["p"], pire["tour"]
        print(f"  {k['nom']} : {nb(k['cartes'])} cartes, {k['symboles'] + k['cmd']} symboles ({round(pd * 100)}% de la demande)"
              f" · {_frac(p['t'] + p['a'])} sources au tour {tour}"
              f" ({_frac(p['t'])} terrains + {_frac(p['a'])} autres) · il en faut {pire['besoin']} pour la plus exigeante,"
              f" {pire['c']['nom']} {pire['c']['info'].get('cout') or ''}{f' (X = {X_VAUT})' if _a_x(pire['c']) else ''}"
              f" · {_niveau_mana(pire['ecart'])}"
              + (f" (il en manque {_frac(pire['ecart'])})" if pire["ecart"] > 0.05 else ""))
        if p["autres"]:
            print(f"    autres sources : {poids(p['autres'])}")
        fractions = [e for e in p["terrains"] if e["w"] < 1]
        if fractions:
            print(f"    terrains comptés en partie : {poids(fractions)}")
        sous = [l for l in b["sous"] if l is not pire]
        if sous:
            print(f"    aussi sous leur seuil : {', '.join(l['c']['nom'] + ' (' + str(l['besoin']) + ')' for l in sous)}")
        if b["hors_portee"]:
            print(f"    hors de portée à leur tour : {', '.join(l['c']['nom'] for l in b['hors_portee'])}")
        if pire["ecart"] > 0.05:
            pistes = [f"{min(m[3], math.ceil(pire['ecart'] - 1e-9))} terrain(s) {m[0]['nom'].lower()} "
                      f"({', '.join(sorted({t['nom'] for t in mono(m[0]['x'])}))})" for m in base if m[0] is not k and m[3] >= 1]
            if pistes:
                print(f"    piste : remplacer {' ou '.join(pistes)} par des terrains {k['nom'].lower()}s")
    # couleurs requises par tour : comme couleursParTour (app.js), les mêmes parties jouées seul
    tours = _parties_seul(bib, cmds, lambda c: id(c) in rampes or _pas_cher_parts(c)[1], terrain)
    sept = dict(n=sum(t["n"] for t in tours[6:]), inc=sum(t["inc"] for t in tours[6:]), sym={}, k=TOURS_SEUL - 6)
    for t in tours[6:]:
        for x, v in t["sym"].items():
            sept["sym"][x] = sept["sym"].get(x, 0) + v
    print(f"\nCouleurs requises par tour ({PARTIES_SEUL} parties jouées seul : une pioche par tour, un terrain, puis le commandant,"
          f" le ramp et les plus gros sorts que le mana permet, plusieurs par tour ; les autres sorts à partir du tour {TOUR_MIN} ;"
          " part de chaque couleur dans les symboles de couleur des cartes lancées à ce tour, comptés comme la colonne Symboles"
          " de la base de mana ; les cartes sans couleur, comme les cailloux, à part) :")
    for i, t in enumerate([dict(t, k=1) for t in tours[:6]] + [sept]):
        tot = sum(t["sym"].values())
        n = t["n"] / PARTIES_SEUL / t["k"]
        parts = ", ".join(f"{nom.lower()} {math.floor(t['sym'][x] / tot * 100 + 0.5)}%" for x, nom in COULEURS if t["sym"].get(x))
        inc = t["inc"] / PARTIES_SEUL / t["k"]
        nb = "0" if n < 0.05 else f"{n:.1f}".replace(".", ",")
        print(f"  Tour {'7+' if i == 6 else i + 1} ({nb} carte(s) lancée(s) en moyenne) : "
              + (("sans couleur (cailloux, artefacts)" if t["inc"] else "rien") if not parts
                 else parts + (f", dont {inc:.1f} carte(s) sans couleur".replace(".", ",") if inc >= 0.05 else "")))
    chers = sorted([c for c in jeu if c["info"].get("prix")], key=lambda c: -c["info"]["prix"])[:10]
    print("\nLes plus chères : " + " · ".join(f"{c['nom']} {euros(c['info']['prix'])}" for c in chers))


def _ligne_sugg(x, b, texte, ou=None):
    bits = [x.get("cout") or "", x.get("type_fr") or x.get("type") or "", prix_txt(x.get("prix"), b),
            f"intérêt {max(1, round(x['note'] * 5))}/5"]
    if x.get("classeur"):
        bits.append(f"dans les classeurs (×{x['classeur']}), rien à acheter")
    autres = _decks_txt(((ou or {}).get(x["nom"]) or {}).get("decks") or [])
    if autres:
        bits.append(f"j’en ai dans : {autres}")
    if x.get("gc"):
        bits.append("Game Changer")
    if x.get("ub"):
        bits.append("Universes Beyond")
    if x.get("fonctions"):
        bits.append("fonctions : " + ", ".join(x["fonctions"]))
    print(f"- {nom2(x['nom'], x.get('fr'))} — " + " — ".join(y for y in bits if y))
    for c in (x.get("combos") or [])[:3]:
        avec = [n for n in c["cartes"] if n not in (c.get("manque") or [])]
        print(f"    combo avec {' + '.join(avec)} → {', '.join(c.get('produit') or [])} (bracket {c.get('bracket', '?')}, "
              f"{c.get('popularite', 0)} decks sur Spellbook){' : ' + une_ligne(c['description']) if texte and c.get('description') else ''}")
    if texte and x.get("texte"):
        print(f"    {une_ligne(x['texte'])}")


def c_suggestions(args):
    o, args = options(args, drapeaux=("texte",), valeurs=("n", "type", "fonction", "prixmax"))
    il_faut(args, 1, "suggestions <deck> [theme|combos|classeur|tout] [--n 20] [--type …] [--fonction …] [--prixmax …] [--texte]")
    deck = trouver_deck(args[0])
    groupe = norm(args[1]).replace("è", "e") if len(args) > 1 else ""
    if groupe and groupe not in GROUPES:
        sortir("Groupes : theme, combos, classeur, tout.")
    r = api(f"/api/decks/{q(deck)}/suggestions")
    ou = api("/api/ou-sont")
    b = budget()
    cartes = r["cartes"]
    if o.get("type"):
        t = norm(o["type"])
        cartes = [x for x in cartes if t in norm(type_carte(x.get("type"))) or t in norm(x.get("type")) or t in norm(x.get("type_fr"))]
    if o.get("fonction"):
        f = norm(o["fonction"])
        cartes = [x for x in cartes if any(f in norm(y) for y in x.get("fonctions") or [])]
    if o.get("prixmax"):
        pm = float(o["prixmax"].replace(",", "."))
        cartes = [x for x in cartes if x.get("prix") is not None and x["prix"] <= pm]
    cartes.sort(key=lambda x: -x["note"])
    n = int(o.get("n") or (30 if groupe else 15))
    print(f"Suggestions pour {deck} (dans ses couleurs, légales, budget {euros(b) if b else 'libre'}, hors deck et Maybeboard),"
          " triées par intérêt (thème du deck, popularité en Commander, combo). Le calcul ne passe pas par l'IA.")
    for g in ([groupe] if groupe else ["tout"] if o.get("fonction") else ["theme", "combos", "classeur"]):
        l = cartes if g == "tout" else [x for x in cartes if g in x["groupes"]]
        print(f"\n{GROUPES[g]} : {len(l)} cartes{f', les {n} premières' if len(l) > n else ''}")
        for x in l[:n]:
            _ligne_sugg(x, b, o.get("texte"), ou)
    if r.get("ecartees"):
        print(f"\nÉcartées par l'utilisateur (ne pas les reproposer) : {', '.join(r['ecartees'])}")


def c_ecarter(args, ecarter=True):
    il_faut(args, 2, f"{'ecarter' if ecarter else 'reproposer'} <deck> <carte>")
    deck, nom = trouver_deck(args[0]), trouver_carte(" ".join(args[1:]))
    api(f"/api/decks/{q(deck)}/suggestions/ecarter", dict(nom=nom, ecarter=ecarter))
    print(f"{nom} : {'ne sera plus proposée' if ecarter else 'de nouveau proposée'} pour {deck}.")


def _ligne_combo(c, texte):
    res = c.get("produit") or c.get("resultats") or []
    pop = c.get("popularite")
    pop = "" if not pop else f"Top 8 : {pop}" if c.get("source") == "mtgpics" else f"{pop} decks"
    bits = [c.get("classe_lib") or c.get("tag") or "", SOURCES.get(c.get("source"), c.get("source") or ""), pop]
    print(f"- {' + '.join(c['cartes'])}{' → ' + ', '.join(res) if res else ''} ({', '.join(x for x in bits if x)})")
    if c.get("prerequis"):
        print(f"    prérequis : {une_ligne(c['prerequis'])}")
    if texte and c.get("description"):
        print(f"    {une_ligne(c['description'])}")


def c_combos(args):
    o, args = options(args, drapeaux=("texte",))
    il_faut(args, 1, "combos <deck> [--texte]")
    deck = trouver_deck(args[0])
    r = api(f"/api/decks/{q(deck)}/combos")
    print(f"Combos présentes dans {deck} : {len(r['combos'])}")
    for c in r["combos"]:
        _ligne_combo(c, o.get("texte"))
    if r.get("erreur"):
        print(f"(erreur : {r['erreur']})")
    print(f"\nCombos à une carte près : python outils/atelier/demander.py suggestions \"{deck}\" combos")


def c_combos_carte(args):
    o, args = options(args, drapeaux=("toutes-couleurs", "texte"), valeurs=("n",))
    il_faut(args, 2, "combos-carte <deck> <carte> [--toutes-couleurs] [--n 20]")
    deck, nom = trouver_deck(args[0]), trouver_carte(" ".join(args[1:]))
    r = api(f"/api/decks/{q(deck)}/combos/carte?nom={q(nom)}&couleurs={'0' if o.get('toutes-couleurs') else '1'}")
    cs, n = r.get("combos") or [], int(o.get("n") or 20)
    print(f"Combos avec {nom}{'' if o.get('toutes-couleurs') else ' dans les couleurs du deck'} : {len(cs)}"
          f"{f', les {n} premières (--n pour en voir plus)' if len(cs) > n else ''}")
    for c in cs[:n]:
        fiches = {f["nom"]: f for f in c.get("fiches") or []}
        hors = [n for n in c["cartes"] if n in fiches and not fiches[n].get("dans")]
        _ligne_combo(c, o.get("texte"))
        if hors:
            print("    pas dans le deck : " + ", ".join(f"{nom2(n, fiches[n].get('fr'))} {euros(fiches[n].get('prix'))}" for n in hors))


def c_bracket(args):
    o, args = options(args, drapeaux=("gc",))
    il_faut(args, 1, "bracket <deck> [--gc]")
    deck = trouver_deck(args[0])
    r = api(f"/api/decks/{q(deck)}/bracket")
    e = r.get("estime")
    print(f"{deck} : " + (f"bracket {e}{' au minimum' if e < 5 else ''}" if e else "deck illégal")
          + " (règles du 14 décembre 2026, comme l'onglet Bracket). C'est un plancher : un deck rapide, régulier ou très "
          "synergique joue plus haut (méthode en 4 étapes de l'article « Évaluer la puissance de son deck »).")
    for x in r.get("raisons") or []:
        print(f"  - {x}")
    for cle, lib in (("gc", "Game Changers"), ("tours", "Tours supplémentaires"), ("mld", "Destruction massive de terrains"),
                     ("tuteurs", "Tuteurs (plus de règle à eux depuis décembre 2026 : les plus forts sont des Game Changers)")):
        print(f"  {lib} : {', '.join(r.get(cle) or []) or 'aucun'}")
    sb = r.get("spellbook") or {}
    if sb:
        print(f"Commander Spellbook : bracket {sb.get('bracket')} ({sb.get('libelle', '')})"
              f"{'' if r.get('spellbook_a_jour') else ' (pas à jour)'} · {len(sb.get('combos') or [])} combo(s) dans le deck"
              f" · {len(sb.get('presque') or [])} à une carte près")
        for c in sb.get("combos") or []:
            print(f"  - {' + '.join(c['cartes'])} → {', '.join(c.get('produit') or [])} (bracket {c.get('bracket')})")
    if o.get("gc"):
        print("\nListe officielle des Game Changers : " + ", ".join(r.get("gc_liste") or []))


def _decks_txt(decks, sauf=None):
    """« Kels, Tromo ×2 et 3 autres » : les decks où l'utilisateur a la carte ([[deck, joués, que j'ai]])."""
    l = [f"{d.removeprefix('Deck ')}{f' ×{ai}' if ai > 1 else ''}" for d, _, ai in decks if ai and d != sauf]
    return ", ".join(l) if len(l) <= 4 else f"{', '.join(l[:3])} et {len(l) - 3} autres"


def c_collection(args, classeurs=False):
    o, args = options(args, drapeaux=("tout", "classeurs"))
    classeurs = classeurs or o.get("classeurs")
    r = api("/api/collection")
    cartes = r["cartes"]
    if classeurs:
        cartes = [dict(c, n=sum(c["classeurs"].values()), decks=[]) for c in cartes if c["classeurs"]]
    t = norm(" ".join(args))
    if t:
        cartes = [c for c in cartes if any(t in norm(v) for v in (c["nom"], (c["info"] or {}).get("fr"),
                                                                  (c["info"] or {}).get("type"), (c["info"] or {}).get("texte")))]
    total = sum(c["n"] for c in cartes)
    print(f"{'Mes classeurs (cartes hors des decks, libres)' if classeurs else 'Ma collection (classeurs et decks)'}"
          f"{f' contenant « {t} »' if t else ''} : {len(cartes)} cartes différentes, {total} exemplaires")
    if not classeurs:
        print("Libre = dans un classeur. Une carte qui n'est que dans un deck n'est pas libre : la prendre, c'est la retirer"
              " de ce deck (pour un autre deck, elle est à acheter).")
    lim = len(cartes) if o.get("tout") else 150
    for c in cartes[:lim]:
        i = c["info"] or {}
        ou = "classeurs : " + (", ".join(f"{cl} {k}" for cl, k in c["classeurs"].items()) or "aucun")
        if c["decks"] and _decks_txt(c["decks"]):
            ou += " · decks : " + _decks_txt(c["decks"])
        print(f"  {c['n']}x {nom2(c['nom'], i.get('fr'))} — {i.get('cout') or ''} — {i.get('type') or ''} — {euros(i.get('prix'))}"
              f" — couleurs {''.join(i.get('couleurs') or []) or 'incolore'} — {ou}")
    if len(cartes) > lim:
        print(f"  … et {len(cartes) - lim} autres (filtre par un mot, ou --tout)")
    print("Ses classeurs (toutes leurs cartes) : " + (", ".join(f"{x['nom']} ({x['n']} cartes)" for x in r["classeurs"]) or "aucun"))


def c_achats(args):
    il_faut(args, 1, "achats <deck>")
    deck = trouver_deck(args[0])
    d = api("/api/decks/" + q(deck))
    poss = api(f"/api/decks/{q(deck)}/achats")["possedees"]
    ou = api("/api/ou-sont")
    vus, acheter, ai, prendre = set(), [], [], []
    for c in d["cartes"]:
        if c["cat"] == "Maybeboard" or c["nom"] in vus:
            continue
        vus.add(c["nom"])
        total = sum(x["n"] for x in d["cartes"] if x["nom"] == c["nom"] and x["cat"] != "Maybeboard")
        base = re.search(r"\bBasic\b", (c.get("info") or {}).get("type") or "")
        j = min(total, poss.get(c["nom"], total if base else 0))
        if j:
            ai.append((c, j))
        libres = min(total - j, (ou.get(c["nom"]) or {}).get("classeur", 0))
        if libres:
            prendre.append((c, libres))
        if total > j + libres:
            acheter.append((c, total - j - libres))
    tri = lambda x: (-((x[0].get("info") or {}).get("prix") or 0), x[0]["nom"])      # noqa: E731
    if prendre:
        print(f"{deck} — dans les classeurs, à prendre (rien à acheter) : {sum(n for _, n in prendre)} cartes")
        for c, n in sorted(prendre, key=tri):
            cl = ", ".join(f"{x} {k}" for x, k in ((ou.get(c["nom"]) or {}).get("classeurs") or {}).items())
            print(f"  {n}x {nom2(c['nom'], (c.get('info') or {}).get('fr'))} — {cl}")
    cout = sum(((c.get("info") or {}).get("prix") or 0) * n for c, n in acheter)
    print(f"{deck} — à acheter : {sum(n for _, n in acheter)} cartes, {euros(cout)}")
    for c, n in sorted(acheter, key=tri):
        autres = _decks_txt((ou.get(c["nom"]) or {}).get("decks") or [], deck)
        print(f"  {n}x {nom2(c['nom'], (c.get('info') or {}).get('fr'))} — {euros((c.get('info') or {}).get('prix'))}"
              f"{f' — j’en ai dans : {autres}' if autres else ''}")
    print(f"Déjà là : {sum(n for _, n in ai)} cartes")


def c_versions(args):
    il_faut(args, 1, "versions <deck>")
    deck = trouver_deck(args[0])
    for v in api(f"/api/decks/{q(deck)}/versions"):
        diff = (f" · +{len(v.get('plus') or [])} −{len(v.get('moins') or [])} par rapport à la liste actuelle"
                if v.get("plus") is not None else "")
        print(f"- {v['nom']} [{v.get('type', '')}] fichier « {v['fichier']} »{' · ' + v['note'] if v.get('note') else ''}{diff}")


def c_comparer(args):
    il_faut(args, 2, "comparer <deck> <fichier a> [<fichier b>]")
    deck = trouver_deck(args[0])
    r = api(f"/api/decks/{q(deck)}/comparer?a={q(args[1])}&b={q(args[2] if len(args) > 2 else '')}")
    I = r.get("infos") or {}
    for cle, lib in (("a", args[1]), ("b", args[2] if len(args) > 2 else "liste actuelle")):
        x = r.get(cle) or {}
        print(f"{lib} : {euros(x.get('prix'))} · Game Changers : {', '.join(x.get('gc') or []) or 'aucun'}")
    for cle, lib in (("seulement_a", "Seulement dans a"), ("seulement_b", "Seulement dans b")):
        print(f"\n{lib} :")
        for n in r.get(cle) or []:
            print(f"  {nom2(n, (I.get(n) or {}).get('fr'))} — {euros((I.get(n) or {}).get('prix'))}")


def c_version(args):
    il_faut(args, 2, "version <deck> <nom> [note]")
    deck = trouver_deck(args[0])
    r = api(f"/api/decks/{q(deck)}/versions", dict(nom=args[1], note=" ".join(args[2:])))
    print(f"Version enregistrée : {r.get('fichier')}")


def c_simulations(args):
    il_faut(args, 1, "simulations <deck>")
    deck = trouver_deck(args[0])
    rs = api(f"/api/decks/{q(deck)}/simulations")
    if not rs:
        print("Aucun rapport. Lancer un test : python outils/atelier/demander.py simuler <deck>.")
    for r in rs:
        v = f"victoires A {pct(r['victoire_a'])}" if r.get("victoire_a") is not None else ""
        if r.get("victoire_b") is not None:
            v += f", B {pct(r['victoire_b'])}"
        print(f"- {r['date']} · {r.get('n')} parties · table {r.get('table_resume')} · pilote {r.get('pilote')} · {v}"
              f" · versions {json.dumps(r.get('versions'), ensure_ascii=False)} · {deck}/simulations/{r['fichier']}")


NIVEAU_MOT = {"bon": "solide", "juste": "juste", "alerte": "faible"}
VERDICT_MOT = {"regulier": "Deck régulier", "a_peaufiner": "Deck à peaufiner", "irregulier": "Deck irrégulier"}
MESURES = [("terrains4", "4 terrains au tour 4", "%"), ("couleur", "tours où une couleur manque (2 à 6)", "%"),
           ("mulligans", "deux mulligans ou plus", "%"), ("vides", "tours sans rien jouer (2 à 7)", ""),
           ("usage", "mana utilisé (tours 1 à 6)", "%"), ("defausse", "parties avec défausse en fin de tour", "%"),
           ("permanents8", "permanents au tour 8", ""), ("creatures8", "créatures au tour 8", ""),
           ("morts_moi", "tes créatures mortes par partie", ""), ("tues", "créatures adverses détruites pendant tes tours", ""),
           ("crea_adv8", "créatures par adversaire au tour 8", ""), ("commandant", "commandant à l'heure", "%"),
           ("cmd_tour", "tour moyen du commandant", ""), ("cmd_mort", "commandant tué par partie", "")]


def _mesure(v, unite):
    if v is None:
        return "?"
    return pct(v) if unite == "%" else f"{v:.1f}".replace(".", ",")


def _rapport_texte(deck, r, fichier):
    t0 = "Mixte" if "Mixte" in r["tables"] else r["tables"][0]
    V, R = r["versions"], r["resultats"]
    out = [f"Test du {r['date'][:16].replace('T', ' ')} · {r['n']} parties par table · tables : {', '.join(r['tables'])} · "
           + ("affiné (simulateur.json)" if r.get("affine") else "sans simulateur.json : les cartes mal lues jouent sans effet")]
    for cle, v in V.items():
        cov = v.get("couverture") or {}
        out.append(f"\n{cle} = {v['nom']} · cartes comprises par le simulateur : {cov.get('comprises', '?')} sur {cov.get('total', '?')}")
        reg = R[t0][cle].get("regularite")
        if not reg:
            continue
        out.append(f"  {VERDICT_MOT.get(reg['verdict'], reg['verdict'])} (table {t0})")
        out += [f"  - {i['titre']} : {NIVEAU_MOT.get(i['niveau'], '?')} ({i['valeur']})" for i in reg["indicateurs"]]
        out += [f"  ! {c}" for c in reg["constats"]]
        m = reg.get("mesures") or {}
        out.append("  mesures : " + " · ".join(f"{lib} {_mesure(m.get(k), u)}" for k, lib, u in MESURES))
    b = "B" in V
    out.append("\nVictoires par table" + (" (A / B / écart A − B, ± marge à 95%)" if b else "") + " :")
    for t in r["tables"]:
        x = R[t]
        s = f"  {t} : {pct(x['A']['victoire'])}"
        if b:
            e = x.get("ecart") or {}
            s += f" / {pct(x['B']['victoire'])} / {e.get('m', 0) * 100:+.1f} ± {e.get('ic', 0) * 100:.1f} pt"
        causes = sorted((x["A"].get("causes") or {}).items(), key=lambda kv: -kv[1])[:4]
        s += f" · fin moyenne T{(x['A'].get('tour_fin') or 0):.1f}".replace(".", ",") + " · défaites : " + (", ".join(f"{k} {pct(v)}" for k, v in causes) or "aucune")
        out.append(s)
    if not r.get("affine"):
        out.append("  (ces victoires ne valent que si le simulateur comprend le deck : voir couverture)")
    out.append(f"\nFichier : {deck}/simulations/{fichier}")
    return "\n".join(out)


def c_couverture(args):
    il_faut(args, 1, "couverture <deck>")
    deck = trouver_deck(args[0])
    d = api(f"/api/decks/{q(deck)}/simulation/cartes")
    print(f"Cartes comprises par le simulateur : {d['comprises']} sur {d['total']} (hors terrains et commandants)"
          + (f" ; décrites dans {deck}/simulateur.json : {len(d['textes'])}" if d.get("textes") else ""))
    for cle, titre in (("partiel", "Lues en partie (le reste de la carte est ignoré)"), ("corps", "Créatures jouées comme simples corps"),
                       ("sans_effet", "Sorts joués sans effet")):
        if d[cle]:
            print(f"\n{titre} :")
            for n in d[cle]:
                print(f"  - {n} : non compris « " + " » « ".join(d["non_lu"].get(n) or []) + " »")
    if d.get("perso_non_lu"):
        print("\nTextes de simulateur.json pas encore compris :")
        for n, l in d["perso_non_lu"].items():
            print(f"  - {n} : « " + " » « ".join(l) + " »")
    if d.get("inconnues"):
        print("\nCartes de simulateur.json absentes du deck : " + ", ".join(d["inconnues"]))
    print("\nFormat de simulateur.json et tournures comprises : connaissances/simulateur.md")


def c_simuler(args):
    o, reste = options(args, valeurs=("n", "tables", "a", "b"))
    il_faut(reste, 1, "simuler <deck> [--n 1000] [--tables Mixte,Contrôle] [--a <version>] [--b <version>]")
    deck = trouver_deck(reste[0])
    tables = [t.strip() for t in re.split(r"[,;]", o.get("tables", "Mixte")) if t.strip()]
    job = api(f"/api/decks/{q(deck)}/simulations", dict(a=o.get("a", ""), b=o.get("b"), tables=tables, n=int(o.get("n", 1000))))
    while True:
        time.sleep(1)
        j = api(f"/api/jobs/{job['id']}")
        if j["statut"] != "en_cours":
            break
    if j["statut"] != "fini":
        sortir(f"Test {j['statut']} : {j.get('erreur') or ''}")
    print(_rapport_texte(deck, api(f"/api/decks/{q(deck)}/simulations/{q(j['rapport'])}"), j["rapport"]))


def c_rapport(args):
    il_faut(args, 1, "rapport <deck> [fichier]")
    deck = trouver_deck(args[0])
    f = args[1] if len(args) > 1 else None
    if not f:
        rs = api(f"/api/decks/{q(deck)}/simulations")
        if not rs:
            sortir("Aucun rapport. Lancer un test : python outils/atelier/demander.py simuler <deck>.")
        f = rs[0]["fichier"]
    f = os.path.basename(f)
    print(_rapport_texte(deck, api(f"/api/decks/{q(deck)}/simulations/{q(f)}"), f))


def c_synergies(args):
    il_faut(args, 1, "synergies <deck>")
    deck = trouver_deck(args[0])
    r = api(f"/api/decks/{q(deck)}/synergies").get("resultat")
    if not r:
        print("Pas d'analyse des synergies pour ce deck (bouton « Chercher les synergies avec Claude », onglet Combos).")
        return
    print(r.get("resume") or "")
    for s in r.get("synergies") or []:
        print(f"- [{s.get('classe')}, force {s.get('force')}] {s.get('titre')} : {' + '.join(s.get('cartes') or [])}. {une_ligne(s.get('explication'))}")


def c_carte(args):
    il_faut(args, 1, "carte <nom>")
    nom = trouver_carte(" ".join(args))
    f = api("/api/carte?nom=" + q(nom))
    b = budget()
    print(f"{nom2(nom, f.get('fr'))} {f.get('cout') or ''}")
    print(f"  {f.get('type') or ''}{' / ' + f['fr_type'] if f.get('fr_type') else ''}{' · ' + f['pt'] if f.get('pt') else ''}")
    if f.get("texte"):
        print(f"  {une_ligne(f['texte'])}")
    if f.get("fr_texte"):
        print(f"  (VF) {une_ligne(f['fr_texte'])}")
    if (f.get("dos") or {}).get("nom"):
        print(f"  Verso : {f['dos'].get('nom')} — {f['dos'].get('type') or ''} — {une_ligne(f['dos'].get('texte'))}")
    print(f"  Prix : {prix_txt(f.get('prix'), b)}{' (' + f['prix_edition'] + ')' if f.get('prix_edition') else ''}"
          f"{' · ' + f['prix_lien'] if f.get('prix_lien') else ''}")
    print(f"  Commander : {'légale' if f.get('legal') == 'legal' else f.get('legal') or '?'}"
          f"{' · Game Changer' if f.get('gc') else ''}{' · peut être commandant' if f.get('peut_commander') else ''}"
          f"{' · partenaire' if f.get('partenaire') else ''}")
    x = api("/api/ou-sont?nom=" + q(nom)).get(nom) or {}
    cl = ", ".join(f"{c} {k}" for c, k in (x.get("classeurs") or {}).items())
    print(f"  Dans les classeurs : {cl or 'aucun'}")
    print("  Dans les decks : " + (", ".join(f"{d.removeprefix('Deck ')} ({'je l’ai' if ai >= n else f'{ai}/{n}, à acheter' if ai else 'à acheter'})"
                                            for d, n, ai in x.get("decks") or []) or "aucun"))


def c_chercher(args):
    il_faut(args, 1, "chercher <texte>")
    for x in (api("/api/recherche/noms?q=" + q(" ".join(args))) or [])[:30]:
        print(f"- {nom2(x['nom'], x.get('fr'))} — {x.get('cout') or ''} — {x.get('type_fr') or x.get('type') or ''} — {euros(x.get('prix'))}")


def c_recherche(args):
    o, args = options(args, valeurs=("deck",))
    p = dict(format="commander", par="60")
    for a in args:
        if "=" not in a:
            sortir(f"Critère « {a} » : écrire clé=valeur (python outils/atelier/demander.py aide).")
        k, v = a.split("=", 1)
        p[k.strip()] = v
    if o.get("deck"):
        p["deck"] = trouver_deck(o["deck"])
    r = api("/api/recherche?" + urllib.parse.urlencode(p))
    b = budget()
    print(f"{r['total']} cartes · page {r['page']}/{r['pages']} ({r['par_page']} par page)")
    for x in r["cartes"]:
        bits = [x.get("cout") or "", x.get("type_fr") or x.get("type") or "", prix_txt(x.get("prix"), b)]
        if x.get("rang"):
            bits.append(f"popularité #{x['rang']}")
        if x.get("gc"):
            bits.append("Game Changer")
        if x.get("dans"):
            bits.append(f"déjà : {x['dans']}")
        print(f"- {nom2(x['nom'], x.get('fr'))} — " + " — ".join(y for y in bits if y))


def c_fonctions(args):
    if args:
        for x in api("/api/recherche/tags?q=" + q(" ".join(args))) or []:
            print(f"- fn={x['cle']} : {x['nom']} ({x.get('nb', '?')} cartes){' — ' + x['desc'] if x.get('desc') else ''}")
    else:
        for x in api("/api/recherche/fonctions") or []:
            print(f"- fn={x['cle']} : {x['nom']}")


# ---------------------------------------------------------------- les articles du site et leurs outils (articles_site, outils_articles)
def _outils():
    import outils_articles
    return outils_articles


def c_articles(args):
    import articles_site
    try:
        l = articles_site.liste()
    except OSError:
        sortir("Le site atelier-mtg.com ne répond pas : vérifie la connexion, puis recommence.")
    n = norm(" ".join(args))
    l = [a for a in l if not n or n in norm(a["titre"] + " " + a["description"])]
    if not l:
        sortir("Aucun article publié" + (f" ne parle de « {' '.join(args)} »." if n else "."))
    for a in l:
        print(f"- {a['titre']} ({a['categorie']}, {a['date']})\n  {a['url']}\n  {a['description']}")


def c_article(args):
    import articles_site
    il_faut(args, 1, "article <mot|adresse>")
    cle = " ".join(args)
    try:
        if cle.startswith("http"):
            url = cle
        else:
            n = norm(cle)
            l = [a for a in articles_site.liste() if n in norm(a["titre"]) or n in a["url"]]
            if len(l) != 1:
                sortir(f"Article « {cle} » {'ambigu' if l else 'introuvable'} parmi les articles publiés : "
                       + " ; ".join(a["titre"] for a in (l or articles_site.liste())))
            url = l[0]["url"]
        a = articles_site.article(url)
    except OSError:
        sortir("Le site atelier-mtg.com ne répond pas : vérifie la connexion, puis recommence.")
    print(f"# {a['titre']}\n{a['url']}\n{a['description']}\n\n{a['texte']}")


def _liste_outil(args, o, usage):
    """La liste à passer à un outil des articles : un deck de l'Atelier (sans Maybeboard), ou --liste <fichier> (une liste
    collée par l'utilisateur : Moxfield, Archidekt, MTG Arena…). (lus, nom du deck ou du fichier)"""
    oa = _outils()
    if o.get("liste"):
        try:
            texte = open(o["liste"], encoding="utf-8-sig").read()
        except OSError as e:
            sortir(f"Fichier illisible : {e}")
        lus = oa.lire_liste(texte)
        if not lus:
            sortir("Aucune carte dans ce fichier (une carte par ligne : « 1 Sol Ring »).")
        return lus, os.path.basename(o["liste"])
    il_faut(args, 1, usage)
    deck = trouver_deck(args[0])
    d = api("/api/decks/" + q(deck))
    return [dict(n=c["n"], nom=c["nom"], cmd=c["cat"] == "Commander") for c in d["cartes"] if c["cat"] != "Maybeboard"], deck


def _erreur_outil(e):
    sortir(str(e) if isinstance(e, RuntimeError) else f"La base de cartes du site (app.atelier-mtg.com) ne répond pas : {e}")


def c_gabarit(args):
    o, args = options(args, valeurs=("style", "liste"))
    oa = _outils()
    style = norm(o.get("style") or "equilibre").replace(" ", "")
    if style not in oa.GABARIT_CIBLES:
        sortir("Style : agressif, equilibre ou controle.")
    libs = dict(oa.GABARIT_STYLES)
    if not args and not o.get("liste"):
        print("Gabarit des 100 cartes (article « Créer un deck Commander ») : [au moins, au plus] par rôle ; la grille prend le "
              "milieu, le plan de jeu le reste. Une carte peut tenir deux rôles (le total dépasse alors 99).")
        for k, lib in oa.GABARIT_STYLES:
            c = oa.GABARIT_CIBLES[k]
            milieu = {r: round((a + b) / 2) for r, (a, b) in c.items()}
            print(f"  {lib} : 1 commandant · " + " · ".join(f"{l} {c[r][0]}–{c[r][1]}" for r, l, _ in oa.GABARIT_ROLES)
                  + f" · plan de jeu ≈ {99 - sum(milieu.values())}")
        print("Avec un deck : python outils/atelier/demander.py gabarit <deck> [--style controle]")
        return
    lus, nom = _liste_outil(args, o, "gabarit <deck> [--style agressif|equilibre|controle]")
    try:
        a = oa.analyse(lus, style)
    except (RuntimeError, OSError, ValueError) as e:
        _erreur_outil(e)
    print(f"{nom} — analyse de l'article « Créer un deck Commander », style {libs[style]} : {a['total']} cartes"
          + ("" if a["total"] == 100 else " (un deck Commander en compte 100)"))
    for r in a["roles"]:
        print(f"  {r['lib']} : {r['n']} (repère {r['de'][0]}–{r['de'][1]}) — {r['texte']}")
    print(f"  Autres cartes (plan de jeu) : {a['plan']}")
    gc = ", ".join(nom2(c["x"]["nom"], c["x"]["fr"]) for c in a["gc"])
    print(f"Game Changers : {a['nb_gc']}" + (f", dont {a['nb_rapides']} de mana rapide" if a["nb_rapides"] else "") + (f" ({gc})" if gc else ""))
    print(f"Bracket : {a['bracket']} d'après les Game Changers ; les combos, les tours supplémentaires et la destruction "
          "massive de terrains peuvent le faire monter (demander.py bracket <deck> les compte)")
    if a["bannies"]:
        print("Bannies en Commander : " + ", ".join(nom2(c["x"]["nom"], c["x"]["fr"]) for c in a["bannies"]))
    if a["prix"]:
        print(f"Prix Cardmarket : {oa.arrondi(a['prix'])} €")
    if a["inconnues"]:
        print("Non reconnues : " + ", ".join(a["inconnues"]))
    print("(Rôles lus comme sur le site, commandant compris : une carte peut en avoir deux. L'onglet Statistiques, demander.py "
          "stats, compte les mêmes rôles sur les 99, sans le commandant : d'où une carte d'écart parfois.)")


def c_terrains(args):
    o, args = options(args, drapeaux=("sans", "avec", "ub", "payer-tout"), valeurs=("budget", "liste", "style"))
    oa = _outils()
    lus, nom = _liste_outil(args, o, "terrains <deck> [--sans|--avec] [--budget 30] [--ub] [--payer-tout] [--style equilibre]")
    style = norm(o.get("style") or "equilibre")
    if style not in STYLES:
        sortir("--style : " + ", ".join(STYLES))
    try:
        b = float(str(o.get("budget", 30)).replace(",", "."))
    except ValueError:
        sortir("--budget : un nombre d'euros (30 par défaut).")
    possedees = set()                   # libres dans les classeurs ; celle d'un autre deck reste à acheter (comme les Achats)
    if not o.get("payer-tout"):
        try:
            possedees = {n for n, v in (api("/api/ou-sont") or {}).items() if (v.get("classeur") or 0) > 0}
        except SystemExit:
            pass
    avec = True if o.get("avec") else False if o.get("sans") else None
    try:
        texte, res = oa.terrains_deck(lus, avec=avec, budget=b, ub=bool(o.get("ub")), possedees=possedees, style=style)
    except (RuntimeError, OSError, ValueError) as e:
        _erreur_outil(e)
    mode = "" if not res else " · « Mon deck a déjà des terrains » (échanges)" if res["avec"] else " · « Mon deck n'a pas encore de terrains » (liste complète)"
    print(f"{nom} — outil « Terrains d'un deck » de l'article « Quels terrains jouer » · budget {oa.euros(b)} pour tous les terrains"
          f"{mode}{' · Universes Beyond compris' if o.get('ub') else ''}"
          f"{'' if o.get('payer-tout') else ' · les cartes libres dans ses classeurs comptent 0 € (« J’en ai ») ; celles de ses autres decks gardent leur prix'}\n")
    print(texte)


def c_familles(args):
    o, args = options(args, drapeaux=("ub", "tout"), valeurs=("max",))
    oa = _outils()
    il_faut(args, 1, "familles <couleurs WUBRG> [--max 5] [--ub] [--tout]")
    c = "".join(k for k in "WUBRG" if k in "".join(args).upper())
    if len(c) < 2:
        sortir("Au moins deux couleurs (WUBRG), comme dans l'outil : « familles UB ».")
    try:
        mx = float(str(o.get("max", 5)).replace(",", "."))
        l = oa.familles(c, mx, bool(o.get("ub")))
    except ValueError:
        sortir("--max : un prix en euros (5 par défaut, 0 : sans limite).")
    except (RuntimeError, OSError) as e:
        _erreur_outil(e)
    print(f"Familles de terrains en {''.join('{' + k + '}' for k in c)} (outil de l'article « Quels terrains jouer ») · prix max par "
          f"terrain : {oa.euros(mx) if mx else 'sans limite'}{' · Universes Beyond compris' if o.get('ub') else ''} · notes sur 10")
    for f in (l if o.get("tout") else l[:12]):
        if not f["dans"]:
            print(f"- {f['nom']} ({f['comment']}) : aucun dans ce prix ({f['fourchette']})")
            continue
        ex = ", ".join(f"{e['fr']} [{e['nom']}] {oa.euros(e['prix'])}{' (au-dessus du prix max)' if e['hors'] else ''}"
                       if e["fr"] != e["nom"] else f"{e['nom']} {oa.euros(e['prix'])}{' (au-dessus du prix max)' if e['hors'] else ''}"
                       for e in f["exemples"])
        print(f"- {f['nom']} {f['note']}/10 ({f['comment']}{' · typés' if f['types'] else ''}) : {ex}")
    if not o.get("tout") and len(l) > 12:
        print(f"(et {len(l) - 12} autres familles : --tout)")


def c_commandants(args):
    o, args = options(args, drapeaux=("duo", "ub", "incolore", "recents"), valeurs=("n",))
    oa = _outils()
    k = {}
    for a in args:
        if "=" not in a:
            sortir(f"« {a} » : critère attendu sous la forme clé=valeur (couleurs=BG style=jetons cout=3-4 prix=5 pop=4,5 tri=prix).")
        cle, v = a.split("=", 1)
        k[norm(cle)] = v
    style = norm(k.get("style", "")).replace(" ", "")
    if style and style not in oa.STYLES_CMD:
        sortir("Styles : " + ", ".join(oa.STYLES_CMD))
    cout = k.get("cout", k.get("coût", ""))
    if cout and not re.fullmatch(r"\d+-\d+", cout):
        sortir("cout=1-2, 3-4, 5-6 ou 7-99")
    try:
        l = oa.commandants(couleurs=k.get("couleurs", ""), style=style, cout=cout, prix=float(k.get("prix", 0) or 0),
                           niveaux=[int(x) for x in re.findall(r"\d", k.get("pop", ""))], duo=bool(o.get("duo")),
                           ub=bool(o.get("ub")), incolore=bool(o.get("incolore")), tri=k.get("tri", "pop"),
                           recents=bool(o.get("recents")))
        D = oa.commandants_donnees()
    except ValueError:
        sortir("prix= : un nombre d'euros ; pop= : des barres de 1 à 5 (pop=4,5).")
    except (RuntimeError, OSError) as e:
        _erreur_outil(e)
    n = int(o.get("n") or 12)
    print(f"{len(l)} commandant{'s' if len(l) > 1 else ''} (outil de l'article « Choisir son commandant » ; une paire de "
          f"commandants compte pour un, avec sa propre popularité) ; les {min(n, len(l))} premiers :")
    for x in l[:n]:
        styles = ([style] if style and style in x["styles"] else []) + [s for s in x["styles"] if s != style]
        notes = [oa.duo_cmd(x, D)] if x["duo"] else []
        if x["gc"]:
            notes.append("Game Changer : bracket 3 minimum")
        nom = " + ".join(nom2(y["nom"], y["fr"]) for y in x["paire"]) if x.get("paire") else nom2(x["nom"], x["fr"])
        print(f"- {nom} {x['cout']} · popularité {oa.barres_cmd(x)}/5 · {oa.euros(x['prix'])}"
              + (f" · {' · '.join(oa.nom_style(x, s) for s in styles[:3])}" if styles else "")
              + (f" · {x['type']}" if x["type"] != "Créature" else "")
              + (" · sources pour le lancer à son tour : " + ", ".join(f"{s[1]} {{{s[0]}}}" for s in x["sources"]) if x["sources"] else "")
              + (f" · {' ; '.join(notes)}" if notes else ""))


def c_api(args):
    il_faut(args, 2, "api GET|POST <chemin> [json]")
    # « api/decks » ou « /api/decks » ; Git Bash (Windows) change « /api/… » en « C:/Program Files/Git/api/… »
    i = args[1].find("api/")
    if i < 0:
        sortir("Le chemin commence par api/ : par exemple api/decks")
    chemin = "/" + re.sub(r"/{2,}", "/", args[1][i:])
    corps = json.loads(" ".join(args[2:])) if len(args) > 2 else None
    print(json.dumps(api(chemin, corps, args[0].upper()), ensure_ascii=False, indent=1))


COMMANDES = dict(decks=c_decks, deck=c_deck, stats=c_stats, suggestions=c_suggestions, ecarter=c_ecarter,
                 reproposer=lambda a: c_ecarter(a, False), combos=c_combos, bracket=c_bracket, collection=c_collection,
                 classeur=lambda a: c_collection(a, True),
                 achats=c_achats, versions=c_versions, comparer=c_comparer, version=c_version, simulations=c_simulations,
                 couverture=c_couverture, simuler=c_simuler, rapport=c_rapport,
                 synergies=c_synergies, carte=c_carte, chercher=c_chercher, recherche=c_recherche, fonctions=c_fonctions,
                 api=c_api, articles=c_articles, article=c_article, gabarit=c_gabarit, terrains=c_terrains, familles=c_familles,
                 commandants=c_commandants, **{"combos-carte": c_combos_carte})

if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")         # accents et symboles, même dans une console Windows
    except AttributeError:
        pass
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDES:
        print(AIDE)
        sys.exit(0 if len(sys.argv) < 2 or sys.argv[1] in ("aide", "help", "-h", "--help") else 1)
    COMMANDES[sys.argv[1]](sys.argv[2:])
