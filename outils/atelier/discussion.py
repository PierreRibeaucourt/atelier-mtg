"""Discussion avec Claude depuis l'Atelier, via Claude Code (claude.exe), déjà installé avec l'extension VS Code.

Pas de clé API : Claude Code utilise ton abonnement Claude (chaque message compte dans ta limite d'utilisation).
Lancé dans le dossier MTG, Claude a la même mémoire que dans VS Code. Il peut lire et modifier les fichiers du dossier,
lancer python, chercher sur Internet et lire des pages web, sauf EDHREC (ses conditions interdisent les accès automatisés)
et Cardmarket (protégé contre les robots). Il voit ce que montre l'Atelier par demander.py, et s'appuie sur les repères de
connaissances/reperes-commander.md (la consigne ci-dessous le lui dit).

Une discussion par deck (<dossier du deck>/discussion.json : son historique et sa session Claude, donc son propre contexte),
plus une discussion générale (outils/atelier/discussion.json), au choix depuis n'importe quelle page. La conversation reprend d'un
message à l'autre (--resume) ; si Claude Code l'a effacée (30 jours sans message), une nouvelle session reçoit
la discussion gardée ici. Chaque réponse tourne en tâche de fond sur le serveur, pas dans la page : fermer ou recharger
la page ne la perd pas, et plusieurs decks peuvent avoir une réponse en cours en même temps.

Une réponse est une suite d'étapes dans l'ordre où Claude les fait : ses messages et les outils qu'il utilise
(dict(type="texte"|"outil", texte=…), refus=True quand l'outil lui a été refusé).
« /compact » résume la conversation côté Claude pour économiser des tokens.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time

import decks

ICI = os.path.dirname(os.path.abspath(__file__))
ETAT_GENERAL = os.path.join(ICI, "discussion.json")
FICHIER = "discussion.json"
OUTILS_PERMIS = "Read Edit Write Glob Grep Bash(python *) WebSearch WebFetch"
OUTILS_INTERDITS = " ".join(f"WebFetch(domain:{d})" for d in (     # domaine exact, et ses sous-domaines par *.
    "edhrec.com", "*.edhrec.com", "cardmarket.com", "*.cardmarket.com"))

CONSIGNE = """Tu es appelé depuis l'Atelier MTG, l'interface locale de l'utilisateur pour ses decks Commander (code dans outils/atelier).
Réponds en français, court et concret ; la fenêtre affiche du texte simple (listes à puces et **gras** acceptés, pas de tableaux).
Écris les coûts et symboles de mana entre accolades, comme sur les cartes : {2}{R}, {T}, {W/U}, {X} ; la fenêtre les affiche en symboles.
Colle le signe % au nombre : 75%, jamais 75 %.
Donne le nom français d'une carte à côté de son nom anglais.
Chaque message commence par [Page : …] : c'est ce que l'utilisateur regarde dans l'Atelier.

TU VOIS CE QU'IL VOIT : python outils/atelier/demander.py <commande> donne en texte chaque écran de l'Atelier (sans commande : l'aide).
Lance les commandes python avec l'outil Bash (PowerShell ne t'est pas permis), une commande par carte plutôt qu'une boucle.
  decks · deck <deck> · stats <deck> [--style agressif|equilibre|controle] (courbe, rôles comparés au gabarit, base de mana, couleurs requises par tour)
  · suggestions <deck> [theme|combos|classeur]
  · combos <deck> · combos-carte <deck> <carte> · bracket <deck> · collection [mot] [--classeurs] · achats <deck> · versions <deck> · comparer
  · simulations <deck> · couverture <deck> · simuler <deck> · rapport <deck> · synergies <deck> · carte <nom> · chercher <texte> · recherche clé=valeur (la page Recherche) · fonctions [mot]
  · ecarter <deck> <carte> · version <deck> <nom> · api GET|POST api/… (toute autre route de outils/atelier/app.py).
REPÈRES DE CONSTRUCTION (gabarit des 100 cartes par style, commandant, ramp, pioche, réponses, terrains, base de mana, brackets,
puissance et règle 0, cut) : connaissances/reperes-commander.md, qui reprend les articles du site atelier-mtg.com. Lis-le avant de
conseiller un ajout, un retrait, les terrains, la base de mana, le bracket ou la répartition d'un deck, et adapte-le au deck et au joueur.

LES ARTICLES DU SITE ET LEURS OUTILS (mêmes calculs que sur le site) : articles [mot] (ceux qui sont publiés) · article <mot> (son texte)
  · gabarit [<deck>] [--style …] : le gabarit des 100 cartes ; avec un deck, l'analyse de l'article « Créer un deck Commander »
  · terrains <deck> [--sans|--avec] [--budget 30] [--ub] : les terrains à jouer (liste complète, ou échanges si le deck en a) ;
    le budget vaut pour tous les terrains, ses cartes comptent 0 € ; vérifie aussi le budget par carte ({budget})
  · familles <couleurs> [--max 5] : les familles de terrains dans ces couleurs, notées sur 10, avec des exemples au prix du jour
  · commandants couleurs=… style=… cout=… prix=… [--duo] : trouver un commandant
Sers-t'en dès que la question y touche (terrains, répartition, choix d'un commandant), plutôt que de refaire le calcul à la main.
Le bracket (bracket <deck>, l'onglet Bracket) est un minimum : vitesse, régularité et intention peuvent le faire monter (méthode
en 4 étapes des repères). Ne cite et ne donne en lien qu'un article publié (articles) : un lecteur sans Atelier y trouve l'outil.

POUR RECOMMANDER DES CARTES : pars de stats (ce qui manque par rapport au gabarit) et de suggestions (thème du deck, combos à une
carte près, cartes dans ses classeurs : propose-les en premier, elles ne coûtent rien) ; vérifie le bracket (bracket <deck>) ;
reste dans le budget ({budget}) ; ne repropose pas une carte écartée. Une carte qu'il a dans un autre deck reste à acheter
(un exemplaire est à un seul endroit) : dis-le quand même (« j'en ai dans : Kels »). Complète si besoin avec tes connaissances, la recherche de
l'Atelier ou Internet, en vérifiant chaque carte avec carte <nom> (prix, légalité, Game Changer).

OÙ SONT LES DONNÉES (dans ce dossier) :
- Decks : dossiers « Deck … ». archidekt.txt = la liste de référence (« 1x Nom [Catégorie] », ou « 1x Nom (ima) 205 [Catégorie] »
  quand une impression est choisie : garde ce « (set) numéro » si tu touches la ligne ; Maybeboard = catégorie [Maybeboard]).
  historique/ et versions/ : les anciennes listes ; simulations/*.json : les rapports ; simulateur.json : ce que le
  simulateur sait de ce deck (cartes décrites, plan de jeu) ; achats.json : cartes possédées ; suggestions.json : suggestions écartées.
- COLLECTION = ses classeurs (Classeur/classeur.txt pour « Classeur », Classeur/<nom>.txt pour les autres : les cartes hors des
  decks) + les cartes qu'il a dans chaque deck (achats.json). Un exemplaire est à un seul endroit. Une carte qu'il a, retirée d'un
  archidekt.txt, retourne d'elle-même dans un classeur : n'écris pas dans achats.json ni dans Classeur/. Prendre une carte d'un
  classeur pour un deck, seulement s'il le demande : api POST api/collection/deplacer {"nom": …, "n": 1, "de": {"classeur":
  "Classeur"}, "vers": {"deck": "Deck …"}}. Ce qui a bougé dans sa collection, et quand : api GET api/collection/historique
  (Classeur/historique/*.jsonl, à lire seulement).
- reglages.json : les réglages (budget par carte). Corbeille Atelier/ : decks supprimés.
- AVANT de modifier un archidekt.txt : python outils/atelier/sauvegarde.py "<dossier du deck>" "<ce que tu changes>" (l'ancienne
  liste va dans l'historique). Remplace une carte À LA MÊME LIGNE pour garder les simulations comparables. Ne modifie, renomme,
  supprime ou restaure un deck que si l'utilisateur le demande.
- SIMULATEUR (« Affiner avec Claude ») : n'écris JAMAIS dans outils/ (le programme : remplacé à chaque mise à jour). Tout ce que tu
  apprends au simulateur sur un deck va dans <deck>/simulateur.json, et la méthode est dans connaissances/simulateur.md : lis-le
  d'abord. En bref : couverture <deck> (cartes mal lues), décris-les dans simulateur.json, simuler <deck>, rapport <deck>, trois
  essais au plus, puis explique le résultat en mots de joueur. Ce que le format ne sait pas dire, dis-le au joueur au lieu de coder.
  Prix : python outils/prix.py "<carte>". Probabilités de pioche : python outils/proba.py.
- Ta mémoire peut contenir des fiches de deck (deck-*.md) et les préférences de l'utilisateur : elles passent avant les repères.
- Internet : oui, sauf EDHREC (ses conditions interdisent les accès automatisés) et Cardmarket (protégé contre les robots) :
  la popularité et les prix viennent de Scryfall, par l'Atelier."""


def consigne(cle):
    import reglages
    b = reglages.budget_texte()
    base = CONSIGNE.replace("{budget}", f"budget {b} par carte" if b else "pas de budget par carte")
    if cle:
        return base + (f"\n\nCETTE DISCUSSION PORTE SUR LE DECK DU DOSSIER « {cle} » (liste : {cle}/archidekt.txt). "
                           "Chaque deck a sa propre discussion dans l'Atelier : reste sur ce deck, sauf si l'utilisateur en parle d'un autre.")
    return base + "\n\nDiscussion générale de l'Atelier : pas un deck en particulier."


def trouver_claude():
    """Claude Code : le programme de l'extension la plus récente (VS Code, Cursor, Windsurf…), sinon « claude » dans
    le PATH ou à sa place d'installation habituelle."""
    exe = ".exe" if os.name == "nt" else ""

    def version(p):
        m = re.search(r"claude-code-(\d+)\.(\d+)\.(\d+)", p)
        return tuple(int(x) for x in m.groups()) if m else (0,)
    cands = [p for d in ("~/.vscode", "~/.vscode-insiders", "~/.cursor", "~/.windsurf", "~/.vscode-oss")
             for p in glob.glob(os.path.expanduser(f"{d}/extensions/anthropic.claude-code-*/resources/native-binary/claude{exe}"))]
    if cands:
        return max(cands, key=version)
    if shutil.which("claude"):
        return shutil.which("claude")
    for p in ("~/.local/bin/claude", "~/.claude/local/claude"):
        p = os.path.expanduser(p + exe)
        if os.path.isfile(p):
            return p
    return None


# ---------------------------------------------------------------- modèles et effort
EFFORTS = ("low", "medium", "high", "xhigh", "max")
_modeles = {}                                            # programme de Claude Code → (quand, réponse de modeles())
_verrou_modeles = threading.Lock()


def _reglages_claude():
    """Les réglages de Claude Code de cet utilisateur (~/.claude/settings.json), ceux de ses sessions dans VS Code."""
    try:
        return json.load(open(os.path.expanduser("~/.claude/settings.json"), encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _demander_modeles(exe):
    """La liste du menu des modèles de Claude Code, demandée par la commande « initialize » de son SDK : il répond sans
    rien envoyer à Claude, puis on l'arrête."""
    proc = subprocess.Popen([exe, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"],
                            cwd=decks.RACINE, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    minuterie = threading.Timer(60, proc.kill)
    minuterie.start()
    try:
        proc.stdin.write((json.dumps({"type": "control_request", "request_id": "modeles",
                                      "request": {"subtype": "initialize"}}) + "\n").encode("utf-8"))
        proc.stdin.flush()
        for brut in proc.stdout:
            try:
                ev = json.loads(brut)
            except ValueError:
                continue
            if ev.get("type") == "control_response":
                r = ev.get("response") or {}
                return (r.get("response") or r).get("models") or []
        return []
    finally:
        minuterie.cancel()
        proc.kill()


def modeles():
    """Les modèles qu'offre Claude Code, dans l'ordre de son propre menu : [{valeur, nom, detail, plus, efforts, effort}].
    valeur : ce qu'on passe à --model (« default » : rien) ; plus : rangé sous « Plus de modèles » ; efforts : les niveaux
    qu'il accepte ; effort : celui réglé dans Claude Code pour lui (None : aucun). Gardée une heure (une mise à jour de
    l'extension change de programme, donc de liste)."""
    exe = trouver_claude()
    if not exe:
        return dict(modeles=[])
    with _verrou_modeles:
        q = _modeles.get(exe)
        if q and time.time() - q[0] < 3600:
            return q[1]
        try:
            brut = _demander_modeles(exe)
        except OSError:
            brut = []
        reg = _reglages_claude()
        par_modele = reg.get("modelSettings") or {}
        noms = {m.get("resolvedModel"): m.get("displayName") for m in brut if m.get("value") != "default"}
        liste = []
        for m in brut:
            v, resolu = m.get("value"), m.get("resolvedModel")
            if not v:
                continue
            efforts = [x for x in (m.get("supportedEffortLevels") or []) if x in EFFORTS] if m.get("supportsEffort") else []
            effort = (par_modele.get(resolu) or {}).get("effortLevel") or reg.get("effortLevel")
            liste.append(dict(valeur=v, nom="Par défaut" if v == "default" else m.get("displayName") or v,
                              detail=noms.get(resolu, "") if v == "default" else "", plus=bool(m.get("overflow")),
                              efforts=efforts, effort=effort if effort in efforts else None))
        rep = dict(modeles=liste)
        if liste:                                         # une erreur passagère ne reste pas une heure
            _modeles[exe] = (time.time(), rep)
        return rep


# ---------------------------------------------------------------- historique d'une discussion
def chemin_etat(cle=""):
    """cle = dossier du deck (« Deck Sefris »), ou "" pour la discussion générale."""
    return decks.chemin(cle, FICHIER) if cle else ETAT_GENERAL


def lire_etat(cle=""):
    p = chemin_etat(cle)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else dict(session=None, messages=[])


def ecrire_etat(e, cle=""):
    p = chemin_etat(cle)
    tmp = p + ".tmp"
    json.dump(e, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    os.replace(tmp, p)


def nouvelle(cle=""):
    if en_cours(cle)["actif"]:
        raise RuntimeError("Claude est en train de répondre dans cette discussion : attends la fin (ou arrête la réponse).")
    ecrire_etat(dict(session=None, messages=[]), cle)


def _resume_outil(nom, entree):
    """Une ligne lisible pour un outil utilisé par Claude."""
    if nom in ("Read", "Edit", "Write"):
        f = os.path.relpath(entree.get("file_path", ""), decks.RACINE).replace("\\", "/") if entree.get("file_path") else ""
        return {"Read": "lit", "Edit": "modifie", "Write": "écrit"}[nom] + " " + f
    if nom == "Bash":
        return "lance : " + (entree.get("command", "")[:140])
    if nom in ("Glob", "Grep"):
        return "cherche : " + (entree.get("pattern", "")[:100])
    if nom == "WebFetch":
        return "consulte " + entree.get("url", "")[:100]
    if nom == "WebSearch":
        return "cherche sur le web : " + entree.get("query", "")[:100]
    return nom


def _ajouter(etapes, type_, texte, id_outil=None):
    """Le texte qui arrive prolonge le message en cours ; un outil ouvre une nouvelle étape (avec son id, pour le refus)."""
    if type_ == "texte" and etapes and etapes[-1]["type"] == "texte":
        etapes[-1]["texte"] += texte
    else:
        etapes.append(dict(type=type_, texte=texte, **({"id": id_outil} if id_outil else {})))


# ---------------------------------------------------------------- réponses en cours (une par discussion au plus)
_verrou = threading.Lock()
_jobs = {}            # cle -> dict(actif, mode, etapes, erreur, proc, arret) ; garde le dernier état une fois fini


def en_cours(cle=""):
    with _verrou:
        j = _jobs.get(cle) or {}
        etapes = [dict(x) for x in j.get("etapes", [])]
        return dict(actif=j.get("actif", False), mode=j.get("mode", ""), etapes=etapes,
                    outils=[x["texte"] for x in etapes if x["type"] == "outil"],
                    erreur=j.get("erreur", ""), actives=[k for k, x in _jobs.items() if x["actif"]])


def lancer(message, page="", modele="", cle="", mode="", effort=""):
    """Démarre la réponse de Claude en tâche de fond et rend la main tout de suite. mode="compact" : /compact.
    modele, effort : ceux du menu de la discussion (vides : ceux réglés dans Claude Code)."""
    exe = trouver_claude()
    if not exe:
        raise RuntimeError("Claude Code introuvable : installe l'extension Claude Code de VS Code, ou le programme « claude ».")
    if mode == "compact":
        if not lire_etat(cle).get("session"):
            raise ValueError("Rien à compacter : la discussion est vide.")
        message = "/compact"
    elif not message.strip():
        raise ValueError("message vide")
    chemin_etat(cle)                                         # deck inconnu : erreur tout de suite
    with _verrou:
        if (_jobs.get(cle) or {}).get("actif"):
            raise RuntimeError("Claude répond déjà dans cette discussion : attends la fin de la réponse (ou arrête-la).")
        j = _jobs[cle] = dict(actif=True, mode=mode, etapes=[], erreur="", proc=None, arret=False)
    threading.Thread(target=_travail, args=(j, exe, message, page, modele, cle, effort), daemon=True).start()
    return en_cours(cle)


def compacter(cle="", modele="", effort=""):
    return lancer("", modele=modele, cle=cle, mode="compact", effort=effort)


def arreter(cle=""):
    j = _jobs.get(cle)
    if j and j["actif"]:
        j["arret"] = True
        if j["proc"] and j["proc"].poll() is None:
            j["proc"].terminate()


def _travail(j, exe, message, page, modele, cle, effort=""):
    try:
        for ev in _envoyer(j, exe, message, page, modele, cle, effort):
            with _verrou:
                if ev["type"] in ("texte", "outil"):
                    _ajouter(j["etapes"], ev["type"], ev["texte"], ev.get("id"))
                elif ev["type"] == "refus":
                    for x in j["etapes"]:
                        if x.get("id") == ev["id"]:
                            x["refus"] = True
                elif ev["type"] == "erreur":
                    j["erreur"] = ev["texte"]
    except Exception as e:                                  # noqa: BLE001 — l'erreur s'affiche dans la discussion
        with _verrou:
            j["erreur"] = str(e)
    finally:
        with _verrou:
            j["actif"] = False
            j["proc"] = None


def _refuse(contenu):
    """Le résultat d'outil dit-il que Claude Code a refusé l'outil (permission non accordée ou interdite) ?"""
    if isinstance(contenu, list):
        contenu = " ".join(b.get("text", "") for b in contenu if isinstance(b, dict))
    return bool(re.search(r"permission|haven't granted|not allowed|denied", str(contenu or ""), re.I))


def _taille(usage):
    """Taille de la conversation vue par Claude à cet appel (tokens)."""
    return sum(usage.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"))


# Claude Code efface les conversations restées 30 jours sans message (cleanupPeriodDays) : --resume ne la trouve plus.
SESSION_PERDUE = re.compile(r"No conversation found with session ID", re.I)
HISTORIQUE_MAX = 60000                                       # caractères de la discussion redonnés à une nouvelle session


def _historique(messages):
    """La discussion gardée par l'Atelier, en texte : ce qu'une nouvelle session reçoit quand Claude Code a perdu l'ancienne
    (les réponses vides, celles qui ont échoué, ne comptent pas). Les derniers échanges seulement, si elle est longue."""
    morceaux = []
    for m in messages:
        if m.get("role") == "moi" and m.get("texte", "").strip():
            morceaux.append("Moi : " + m["texte"].strip())
        elif m.get("role") == "claude":
            t = "\n\n".join(x["texte"] for x in m.get("etapes", []) if x.get("type") == "texte" and x.get("texte", "").strip())
            if t:
                morceaux.append("Toi : " + t)
    texte = "\n\n".join(morceaux)
    return texte if len(texte) <= HISTORIQUE_MAX else "[…]\n" + texte[-HISTORIQUE_MAX:]


def _envoyer(j, exe, message, page, modele, cle, effort=""):
    """Générateur d'événements : dict(type=texte|outil|fin|erreur, ...). Les étapes s'accumulent dans j["etapes"]."""
    e = lire_etat(cle)
    compact = j["mode"] == "compact"
    cmd = [exe, "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
           "--permission-mode", "acceptEdits", "--allowedTools", OUTILS_PERMIS, "--disallowedTools", OUTILS_INTERDITS,
           "--append-system-prompt", consigne(cle)]
    if modele and modele != "default":                    # « Par défaut » : le modèle réglé dans Claude Code
        cmd += ["--model", modele]
    if effort in EFFORTS:
        cmd += ["--effort", effort]
    avant = list(e["messages"])                              # la discussion jusqu'ici, sans ce message
    if compact:
        texte_envoye = message
    else:
        texte_envoye = (f"[Page : {page}]\n" if page else "") + message
        e["messages"].append(dict(role="moi", texte=message))
        ecrire_etat(e, cle)

    def nouvelle_session():
        """Sans session (la sienne effacée par Claude Code), Claude reçoit d'abord la discussion gardée ici."""
        h = _historique(avant)
        return (f"[Notre discussion jusqu'ici, gardée par l'Atelier :]\n\n{h}\n\n[Mon nouveau message :]\n"
                if h else "") + texte_envoye

    if e.get("session"):
        session, fin, taille, resume, err = yield from _lancer_claude(j, cmd + ["--resume", e["session"]], texte_envoye,
                                                                      e["session"], e.get("contexte"))
        perdue = not j["arret"] and (fin is None or fin.get("is_error")) and SESSION_PERDUE.search(((fin or {}).get("result") or "") + err)
        if perdue and not compact:
            session, fin, taille, resume, err = yield from _lancer_claude(j, cmd, nouvelle_session(), None, None)
        elif perdue:                                         # rien à compacter : le prochain message repartira de la discussion
            session, fin, err = None, dict(is_error=True, result="Rien à compacter : Claude Code a effacé cette conversation "
                                           "(30 jours sans message). Ton prochain message lui redonnera la discussion."), ""
    else:
        session, fin, taille, resume, err = yield from _lancer_claude(j, cmd, texte_envoye if compact else nouvelle_session(), None, None)
    with _verrou:
        etapes = [dict(x) for x in j["etapes"]]
    if j["arret"]:
        _ajouter(etapes, "texte", "\n\n(réponse arrêtée)")
        yield dict(type="erreur", texte="Réponse arrêtée.")
    elif fin is None or fin.get("is_error"):
        msg = (fin or {}).get("result") or err or f"Claude Code s'est arrêté (code {j.get('code')})."
        yield dict(type="erreur", texte=msg[:2000])
    etapes = [{**{k: v for k, v in x.items() if k != "id"}, "texte": x["texte"].strip()}
              for x in etapes if x["type"] == "outil" or x["texte"].strip()]
    e = lire_etat(cle)
    e["session"] = session
    e["contexte"] = taille
    if compact:
        if resume is not None:
            e["messages"].append(dict(role="compact", avant=resume.get("pre_tokens"), apres=resume.get("post_tokens")))
    else:
        e["messages"].append(dict(role="claude", etapes=etapes))
    ecrire_etat(e, cle)
    yield dict(type="fin", session=session, cout=(fin or {}).get("total_cost_usd"))


def _lancer_claude(j, cmd, texte_envoye, session, taille):
    """Un appel de Claude Code : ses événements au fil de l'eau (yield), puis (session, résultat, taille, résumé de /compact,
    sortie d'erreur). Le code de sortie va dans j["code"]."""
    # « python » = le Python de l'Atelier (le .venv de l'installeur), et ATELIER_PORT (posé par app.py) : demander.py trouve l'Atelier
    env = dict(os.environ, PATH=os.path.dirname(sys.executable) + os.pathsep + os.environ.get("PATH", ""))
    proc = j["proc"] = subprocess.Popen(cmd, cwd=decks.RACINE, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                        env=env, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    proc.stdin.write(texte_envoye.encode("utf-8"))
    proc.stdin.close()
    delta_vu, fin, resume = False, None, None
    for brut in proc.stdout:
        try:
            ev = json.loads(brut.decode("utf-8", "replace"))
        except ValueError:
            continue
        session = ev.get("session_id") or session
        t = ev.get("type")
        if t == "stream_event":
            sev = ev.get("event") or {}
            if sev.get("type") == "content_block_start" and (sev.get("content_block") or {}).get("type") == "text":
                with _verrou:
                    suite = bool(j["etapes"]) and j["etapes"][-1]["type"] == "texte" and j["etapes"][-1]["texte"].strip()
                if suite:                                    # nouveau paragraphe à la suite du même message
                    yield dict(type="texte", texte="\n\n")
            d = sev.get("delta") or {}
            if d.get("type") == "text_delta" and d.get("text"):
                delta_vu = True
                yield dict(type="texte", texte=d["text"])
        elif t == "assistant":
            m = ev.get("message") or {}
            if m.get("usage") and not ev.get("parent_tool_use_id"):
                taille = _taille(m["usage"]) or taille
            for bloc in m.get("content", []):
                if bloc.get("type") == "tool_use":
                    yield dict(type="outil", texte=_resume_outil(bloc.get("name", ""), bloc.get("input") or {}), id=bloc.get("id"))
                elif bloc.get("type") == "text" and not delta_vu and bloc.get("text"):
                    yield dict(type="texte", texte=bloc["text"])
            delta_vu = False
        elif t == "user":                                    # résultats d'outils : on repère ceux qui lui ont été refusés
            for bloc in (ev.get("message") or {}).get("content") or []:
                if isinstance(bloc, dict) and bloc.get("type") == "tool_result" and bloc.get("is_error") and _refuse(bloc.get("content")):
                    yield dict(type="refus", id=bloc.get("tool_use_id"))
        elif t == "system" and ev.get("subtype") == "compact_boundary":
            resume = ev.get("compact_metadata") or {}
            taille = resume.get("post_tokens") or taille
        elif t == "result":
            fin = ev
    proc.wait()
    j["code"] = proc.returncode
    err = proc.stderr.read().decode("utf-8", "replace").strip() if fin is None or fin.get("is_error") else ""
    return session, fin, taille, resume, err
