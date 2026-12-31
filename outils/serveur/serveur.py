"""Serveur des comptes de l'Atelier MTG (api.atelier-mtg.com).

Un compte = une adresse e-mail. On se connecte avec un code à 6 chiffres reçu par e-mail : pas de mot de passe.
Chaque compte garde ses fichiers {chemin: texte}, rangés comme les dossiers de l'Atelier du PC
(« Deck X/archidekt.txt », « Deck X/historique/… », « Classeur/classeur.txt »…) : l'appli du navigateur s'y
synchronise toute seule, l'Atelier du PC y envoie ou en récupère ses decks à la demande.

Réglages : un JSON hors du dépôt (variable ATELIER_API_REGLAGES, sinon ~/atelier-mtg-api/reglages.json) :
  {"base": "mysql://…" ou "sqlite:///…", "poivre": "<secret>", "origines": ["https://app.atelier-mtg.com"],
   "courriel": {"mode": "sendmail", "expediteur": "ne-pas-repondre@atelier-mtg.com"}}
Facultatifs : "quota" (octets par compte), "taille_max" (octets par fichier), "requete_max" (octets par requête),
"quota_pages" et "page_max" (octets compressés : les pages toutes prêtes d'un compte, une page),
"pages" (les pages publiques des decks, voir pages.py : dossier, url, modeles, interface, interface_url),
"redacteurs" (les numéros des comptes qui écrivent les articles du site) et "articles" (voir articles.py ; par défaut,
tirés de "pages").

Les articles du site (/articles…) : le BO de l'appli (static/telephone/articles.js), pour les comptes rédacteurs ; le
serveur écrit leurs pages à chaque publication (articles.py).

Les pages des decks toutes prêtes (GET/PUT /pages) : chaque appareil fait celles de ses decks et les dépose ici, pour
qu'un autre appareil qui a les mêmes fichiers les reprenne au lieu de les refaire (voir « pages toutes prêtes »).

Les combos MTGPics (POST /mtgpics) : une base partagée entre tous les joueurs, que le serveur remplit lui-même en lisant
MTGPics pour les cartes des decks, et toute la liste de ses combos chaque mois (combos_mtgpics.py, lancé chaque minute
par cron).
"""
import base64
import functools
import gzip
import hashlib
import hmac
import json
import os
import re
import secrets
import sys
import time
import zlib
from datetime import datetime, timezone

from flask import Flask, Response, g, jsonify, request
from werkzeug.exceptions import HTTPException

import articles
import cartes as cartes_
import combos_mtgpics
import courriel
import originalite
import pages
from base import Base

DUREE_CODE = 15 * 60
ESSAIS_CODE = 5
CODES_PAR_HEURE = 3             # par adresse e-mail
CODES_PAR_HEURE_IP = 20         # par adresse IP
SESSIONS_MAX = 50               # appareils connectés à un compte, au plus (une connexion donnée par un autre appareil)
QUOTA = 50 * 2**20
TAILLE_MAX = 2**20
REQUETE_MAX = 20 * 2**20
CHEMIN_MAX = 400
LOT_MAX = 2000                  # fichiers par lecture ou écriture
FORMAT_APPLI = "atelier-mtg-appli"
IMAGE_MAX = 2 * 1024 * 1024       # l'image d'aperçu d'une page publique (JPEG)     # celui de « Enregistrer dans un fichier » (decks.lire_appli sur le PC)
QUOTA_PAGES = 40 * 2**20          # les pages toutes prêtes d'un compte, compressées
PAGE_MAX = 4 * 2**20              # une page, compressée
PAGE_TEXTE_MAX = 40 * 2**20       # une page, décompressée
INDEX_PAGES = "@index"            # l'accueil : la liste des decks, le classeur, où sont mes cartes
ORPHELINE = 15 * 60               # la page d'un deck supprimé du compte part ce temps après (retirer_orphelines)
COMPRESSER = 1400                 # au-delà (octets), une réponse JSON part compressée si le navigateur le veut

# les champs d'un article (table « articles »)
ETATS_ARTICLE = ("brouillon", "pret", "publie")      # à relire, prêt à publier, publié (articles.ETATS)
CHAMPS_ARTICLE = ("id", "adresse", "titre", "titre_seo", "description", "categorie", "image", "contenu", "apercus", "etat",
                  "auteur", "cree", "maj", "publie", "modifie")
VERSIONS_ARTICLE = 30             # enregistrements gardés par article
ARTICLE_MAX = 2 * 2**20           # le HTML d'un article, nettoyé
CATEGORIES = ("Actu", "Guide")    # proposées dans le BO, avec celles déjà employées

EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s.]{2,}$")
CONTROLES = re.compile(r"[\x00-\x1f\x7f]")
EMPREINTE = re.compile(r"^[0-9a-f]{40}$")


class Refus(Exception):
    def __init__(self, message, code=400):
        super().__init__(message)
        self.message, self.code = message, code


def maintenant():
    return int(time.time())


def decks_du_compte(s, compte):
    """Les decks du compte : les dossiers qui ont leur archidekt.txt."""
    return {c.rsplit("/", 1)[0] for (c,) in s.tous("SELECT chemin FROM fichiers WHERE compte = ? AND chemin LIKE ?",
                                                      compte, "%/archidekt.txt") if c.count("/") == 1}


def retirer_orphelines(s, cfg, compte, t):
    """La page d'un deck supprimé du compte part même si l'appareil qui l'a supprimé ne l'a pas retirée (il ne la
    connaissait pas, n'avait pas de réseau…) : /fichiers/ecrire note quand le deck s'en va (partages.orpheline), et
    elle est retirée ORPHELINE secondes plus tard s'il n'est pas revenu. Le délai laisse à un renommage le temps de
    faire suivre la page (/partages/renommer) : elle garde alors son adresse. Renvoie le pseudo si une page est
    partie (sa page de pseudo et le plan du site sont à refaire), sinon None."""
    lignes = s.tous("SELECT deck, slug, orpheline FROM partages WHERE compte = ? AND orpheline > 0", compte)
    if not lignes:
        return None
    presents, partie = decks_du_compte(s, compte), False
    pseudo = (s.un("SELECT pseudo FROM comptes WHERE id = ?", compte) or [None])[0]
    for deck, slug, depuis in lignes:
        if deck in presents:
            s.faire("UPDATE partages SET orpheline = 0 WHERE compte = ? AND deck = ?", compte, deck)
        elif t - depuis >= ORPHELINE:
            s.faire("DELETE FROM partages WHERE compte = ? AND deck = ?", compte, deck)
            if pseudo:
                pages.retirer_deck(cfg, pseudo, slug)
            partie = True
    return pseudo if partie else None


def sha_blob(texte):
    """L'empreinte git d'un fichier (comme compte.sha sur le PC et shaBlob dans l'appli)."""
    o = texte.encode("utf-8")
    return hashlib.sha1(b"blob %d\0" % len(o) + o).hexdigest()


def chemin_valide(c):
    """« Dossier/…/fichier » sans rien qui puisse sortir d'un dossier une fois écrit sur un disque."""
    if not isinstance(c, str) or not 0 < len(c) <= CHEMIN_MAX or "\\" in c or ":" in c or CONTROLES.search(c):
        return False
    parts = c.split("/")
    return len(parts) >= 2 and all(p.strip() and p == p.strip() and not p.startswith(".") for p in parts)


def chemin_reglages():
    return os.environ.get("ATELIER_API_REGLAGES") or os.path.expanduser("~/atelier-mtg-api/reglages.json")


def lire_reglages():
    with open(chemin_reglages(), encoding="utf-8") as f:
        return json.load(f)


def creer(reglages):
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = int(reglages.get("requete_max", REQUETE_MAX))
    app.json.ensure_ascii = False
    base = Base(reglages["base"])
    base.creer_tables()
    poivre = reglages["poivre"].encode()
    origines = set(reglages.get("origines", []))
    quota = int(reglages.get("quota", QUOTA))
    taille_max = int(reglages.get("taille_max", TAILLE_MAX))
    quota_pages = int(reglages.get("quota_pages", QUOTA_PAGES))
    page_max = int(reglages.get("page_max", PAGE_MAX))
    envoi = reglages.get("courriel", {"mode": "memoire"})
    redacteurs = {int(x) for x in reglages.get("redacteurs", [])}
    # combos MTGPics : une carte attendue, ou de nouvelles cartes, sont lues tout de suite en fond (combos_mtgpics.lancer) ;
    # « mtgpics_lecture »: false les laisse au cron (les essais)
    lecture_mtgpics = reglages.get("mtgpics_lecture", True)
    dossier_mtgpics = reglages.get("mtgpics_dossier") or os.path.dirname(os.path.abspath(chemin_reglages()))

    def empreinte(*morceaux):
        return hashlib.sha256(poivre + "\0".join(morceaux).encode()).hexdigest()

    def corps():
        d = request.get_json(silent=True)
        if not isinstance(d, dict):
            raise Refus("Requête invalide.")
        return d

    def email_de(d):
        e = str(d.get("email", "")).strip().lower()
        if len(e) > 254 or not EMAIL.match(e):
            raise Refus("Adresse e-mail invalide.")
        return e

    # --- réponses ---------------------------------------------------------------------------------------------
    @app.after_request
    def entetes(rep):
        o = request.headers.get("Origin")
        if o and o in origines:
            rep.headers["Access-Control-Allow-Origin"] = o
            rep.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
            rep.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
            rep.headers["Access-Control-Expose-Headers"] = "X-Empreinte, X-Niveau"
            rep.headers["Access-Control-Max-Age"] = "86400"
        # les fichiers et les pages d'un compte arrivent bien plus vite compressés, surtout sur un téléphone. Le proxy
        # d'o2switch ne transmet pas « Accept-Encoding » et ne compresse pas le JSON : l'appli demande donc la réponse
        # compressée elle-même (?gz=1) et la reçoit en application/octet-stream, qu'elle décompresse.
        if (rep.status_code == 200 and rep.mimetype == "application/json" and not rep.direct_passthrough
                and "Content-Encoding" not in rep.headers):
            if request.args.get("gz") == "1":
                rep.set_data(gzip.compress(rep.get_data(), compresslevel=5))
                rep.mimetype = "application/octet-stream"
            elif "gzip" in request.headers.get("Accept-Encoding", ""):
                corps = rep.get_data()
                if len(corps) > COMPRESSER:
                    rep.set_data(gzip.compress(corps, compresslevel=5))
                    rep.headers["Content-Encoding"] = "gzip"
        rep.headers["Vary"] = "Origin, Accept-Encoding"
        rep.headers["Cache-Control"] = "no-store"
        rep.headers["X-Content-Type-Options"] = "nosniff"
        return rep

    @app.errorhandler(Refus)
    def refus(e):
        return jsonify(erreur=e.message), e.code

    @app.errorhandler(HTTPException)
    def http(e):
        messages = {404: "Introuvable.", 405: "Méthode refusée.", 413: "Envoi trop gros."}
        return jsonify(erreur=messages.get(e.code, e.name)), e.code

    # --- connexion --------------------------------------------------------------------------------------------
    def connecte(f):
        @functools.wraps(f)
        def g_(*a, **k):
            entete = request.headers.get("Authorization", "")
            jeton = entete[7:].strip() if entete.startswith("Bearer ") else ""
            if not jeton:
                raise Refus("Connexion nécessaire.", 401)
            with base.session() as s:
                r = s.un("SELECT s.id, s.compte, s.vu, c.email FROM sessions s JOIN comptes c ON c.id = s.compte "
                         "WHERE s.empreinte = ?", hashlib.sha256(jeton.encode()).hexdigest())
                if not r:
                    raise Refus("Connexion expirée : reconnecte-toi.", 401)
                g.session, g.compte, vu, g.email = r
                t = maintenant()
                if t - vu > 3600:
                    s.faire("UPDATE sessions SET vu = ? WHERE id = ?", t, g.session)
                    s.faire("UPDATE comptes SET vu = ? WHERE id = ?", t, g.compte)
            return f(*a, **k)
        return g_

    @app.get("/")
    def accueil():
        return jsonify(service="atelier-mtg", version=1)

    @app.post("/connexion/code")
    def demander_code():
        email = email_de(corps())
        t = maintenant()
        ip = request.remote_addr or "?"
        with base.session() as s:
            s.faire("DELETE FROM envois WHERE quand < ?", t - 86400)
            s.faire("DELETE FROM codes WHERE expire < ?", t)
            if (s.un("SELECT COUNT(*) FROM envois WHERE cle = ? AND quand > ?", "e:" + email, t - 3600)[0]
                    >= CODES_PAR_HEURE
                    or s.un("SELECT COUNT(*) FROM envois WHERE cle = ? AND quand > ?", "ip:" + ip, t - 3600)[0]
                    >= CODES_PAR_HEURE_IP):
                raise Refus("Trop de codes demandés : réessaie dans une heure.", 429)
            code = f"{secrets.randbelow(10**6):06d}"
            s.faire("DELETE FROM codes WHERE email = ?", email)
            s.faire("INSERT INTO codes (email, empreinte, expire, essais) VALUES (?, ?, ?, 0)",
                    email, empreinte(email, code), t + DUREE_CODE)
            s.faire("INSERT INTO envois (cle, quand) VALUES (?, ?)", "e:" + email, t)
            s.faire("INSERT INTO envois (cle, quand) VALUES (?, ?)", "ip:" + ip, t)
        try:
            courriel.envoyer_code(envoi, email, code)
        except Exception as e:                      # noqa: BLE001 - on le dit sans détailler
            app.logger.error("envoi du code à %s : %s", email, e)
            raise Refus("Le code n'a pas pu partir : réessaie dans un moment.", 503)
        return jsonify(ok=True)

    @app.post("/connexion/verifier")
    def verifier_code():
        d = corps()
        email = email_de(d)
        code = re.sub(r"\s", "", str(d.get("code", "")))
        appareil = CONTROLES.sub("", str(d.get("appareil") or "Appareil")).strip()[:80] or "Appareil"
        t = maintenant()
        erreur = None
        with base.session() as s:      # un essai raté doit être compté : on valide AVANT de refuser
            r = s.un("SELECT empreinte, expire, essais FROM codes WHERE email = ?", email)
            if not r or r[1] < t:
                erreur = "Code expiré : demande un nouveau code."
            elif r[2] >= ESSAIS_CODE:
                s.faire("DELETE FROM codes WHERE email = ?", email)
                erreur = "Trop d'essais : demande un nouveau code."
            elif not hmac.compare_digest(r[0], empreinte(email, code)):
                s.faire("UPDATE codes SET essais = essais + 1 WHERE email = ?", email)
                erreur = "Code incorrect."
        if erreur:
            raise Refus(erreur)
        with base.session() as s:
            if not s.faire("DELETE FROM codes WHERE email = ?", email):
                raise Refus("Code expiré : demande un nouveau code.")      # utilisé entre-temps
            c = s.un("SELECT id, pseudo FROM comptes WHERE email = ?", email)
            nouveau = not c
            compte = c[0] if c else s.inserer("INSERT INTO comptes (email, cree, vu) VALUES (?, ?, ?)", email, t, t)
            pseudo = c[1] if c else None
            jeton = secrets.token_urlsafe(32)
            s.inserer("INSERT INTO sessions (compte, empreinte, appareil, cree, vu) VALUES (?, ?, ?, ?, ?)",
                      compte, hashlib.sha256(jeton.encode()).hexdigest(), appareil, t, t)
        return jsonify(jeton=jeton, email=email, nouveau=nouveau, pseudo=pseudo, redacteur=compte in redacteurs)

    @app.post("/connexion/appareil")
    @connecte
    def connecter_appareil():
        """{appareil} : une connexion de plus pour la même personne, donnée par un appareil déjà connecté (le site la passe
        au module Claude de son PC, sans code). Son propre jeton : elle se retire seule (Mon compte › appareils)."""
        appareil = CONTROLES.sub("", str(corps().get("appareil") or "Appareil")).strip()[:80] or "Appareil"
        t = maintenant()
        jeton = secrets.token_urlsafe(32)
        with base.session() as s:
            if s.un("SELECT COUNT(*) FROM sessions WHERE compte = ?", g.compte)[0] >= SESSIONS_MAX:
                raise Refus("Trop d'appareils connectés : retire ceux que tu n'utilises plus (Mon compte).", 409)
            s.inserer("INSERT INTO sessions (compte, empreinte, appareil, cree, vu) VALUES (?, ?, ?, ?, ?)",
                      g.compte, hashlib.sha256(jeton.encode()).hexdigest(), appareil, t, t)
            pseudo = s.un("SELECT pseudo FROM comptes WHERE id = ?", g.compte)[0]
        return jsonify(jeton=jeton, email=g.email, pseudo=pseudo)

    @app.post("/deconnexion")
    @connecte
    def deconnexion():
        with base.session() as s:
            s.faire("DELETE FROM sessions WHERE id = ?", g.session)
        return jsonify(ok=True)

    # --- compte -----------------------------------------------------------------------------------------------
    @app.get("/compte")
    @connecte
    def compte():
        with base.session() as s:
            email, pseudo, cree, octets, revision = s.un(
                "SELECT email, pseudo, cree, octets, revision FROM comptes WHERE id = ?", g.compte)
        return jsonify(email=email, pseudo=pseudo, cree=cree, octets=octets, quota=quota, revision=revision,
                       redacteur=g.compte in redacteurs)

    def fixer_pseudo(s, voulu):
        """Le pseudo du compte, choisi une fois (à l'inscription ; avant, au premier partage) : None si c'est fait, sinon
        ce qui ne va pas. Il est dans l'adresse des pages : il ne change pas (plus tard, avec une redirection)."""
        voulu = str(voulu or "").strip().lower()
        if not voulu:
            return "Choisis ton pseudo : il sera dans l'adresse de tes decks."
        if not pages.pseudo_valide(voulu):
            return "Pseudo : de 3 à 30 lettres minuscules, chiffres ou tirets."
        if s.un("SELECT 1 FROM comptes WHERE pseudo = ? AND id <> ?", voulu, g.compte):
            return "Ce pseudo est déjà pris : choisis-en un autre."
        actuel = s.un("SELECT pseudo FROM comptes WHERE id = ?", g.compte)[0]
        if actuel and actuel != voulu:
            return "Ton pseudo est déjà choisi."
        s.faire("UPDATE comptes SET pseudo = ? WHERE id = ?", voulu, g.compte)
        return None

    @app.post("/compte/pseudo")
    @connecte
    def choisir_pseudo():
        """{pseudo} : le pseudo du compte (à l'inscription). 409 {erreur} s'il est pris, invalide ou déjà choisi."""
        with base.session() as s:
            verrouiller(s)
            erreur = fixer_pseudo(s, corps().get("pseudo"))
            if erreur:
                return jsonify(erreur=erreur), 409
            pseudo = s.un("SELECT pseudo FROM comptes WHERE id = ?", g.compte)[0]
        return jsonify(pseudo=pseudo)

    @app.delete("/compte")
    @connecte
    def supprimer_compte():
        if str(corps().get("email", "")).strip().lower() != g.email:
            raise Refus("Confirme avec l'adresse e-mail du compte.")
        with base.session() as s:
            pseudo = s.un("SELECT pseudo FROM comptes WHERE id = ?", g.compte)[0]
            for table in ("fichiers", "sessions", "partages", "pages"):
                s.faire(f"DELETE FROM {table} WHERE compte = ?", g.compte)
            s.faire("UPDATE mtgpics_cartes SET par = NULL WHERE par = ?", g.compte)     # les combos restent à tous
            s.faire("DELETE FROM codes WHERE email = ?", g.email)
            s.faire("DELETE FROM comptes WHERE id = ?", g.compte)
            if pseudo and cfg_pages:                     # ses pages publiques partent avec lui
                pages.retirer_pseudo(cfg_pages, pseudo)
                plan_du_site(s)
        return jsonify(ok=True)

    @app.get("/compte/export")
    @connecte
    def exporter():
        with base.session() as s:
            fichiers = dict(s.tous("SELECT chemin, contenu FROM fichiers WHERE compte = ? ORDER BY chemin", g.compte))
        date = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        rep = jsonify(format=FORMAT_APPLI, version=1, date=date, local={},
                      fichiers={"@depot": {"fichiers": fichiers, "modifies": {}}})
        rep.headers["Content-Disposition"] = f'attachment; filename="atelier-mtg-{date[:10]}.json"'
        return rep

    @app.get("/appareils")
    @connecte
    def appareils():
        with base.session() as s:
            r = s.tous("SELECT id, appareil, cree, vu FROM sessions WHERE compte = ? ORDER BY vu DESC", g.compte)
        return jsonify(appareils=[dict(id=i, appareil=a, cree=c, vu=v, courant=i == g.session) for i, a, c, v in r])

    @app.delete("/appareils/<int:ident>")
    @connecte
    def oublier_appareil(ident):
        with base.session() as s:
            if not s.faire("DELETE FROM sessions WHERE id = ? AND compte = ?", ident, g.compte):
                raise Refus("Appareil introuvable.", 404)
        return jsonify(ok=True)

    # --- fichiers ---------------------------------------------------------------------------------------------
    @app.get("/fichiers")
    @connecte
    def liste():
        """{revision, fichiers: {chemin: sha}} ; {revision, inchange: true} si rien n'a bougé depuis ?revision=."""
        with base.session() as s:
            revision = s.un("SELECT revision FROM comptes WHERE id = ?", g.compte)[0]
            if request.args.get("revision") == str(revision):
                return jsonify(revision=revision, inchange=True)
            fichiers = dict(s.tous("SELECT chemin, sha FROM fichiers WHERE compte = ?", g.compte))
        return jsonify(revision=revision, fichiers=fichiers)

    @app.post("/fichiers/lire")
    @connecte
    def lire():
        chemins = corps().get("chemins")
        if not isinstance(chemins, list) or len(chemins) > LOT_MAX or not all(isinstance(c, str) for c in chemins):
            raise Refus("Liste de fichiers invalide.")
        voulus, trouves = set(chemins), {}
        with base.session() as s:
            for chemin, contenu in s.tous("SELECT chemin, contenu FROM fichiers WHERE compte = ?", g.compte):
                if chemin in voulus:
                    trouves[chemin] = contenu
        return jsonify(fichiers=trouves)

    @app.post("/fichiers/ecrire")
    @connecte
    def ecrire():
        """changements : [{chemin, contenu (texte, ou null pour effacer), base (sha attendu, null = absent)}].
        Un fichier qui a changé depuis « base » n'est pas touché : il revient dans « conflits » avec son sha actuel.
        « force » : true écrit sans regarder « base » (l'Atelier du PC qui envoie ses decks)."""
        d = corps()
        changements, force = d.get("changements"), bool(d.get("force"))
        if not isinstance(changements, list) or len(changements) > LOT_MAX:
            raise Refus("Liste de changements invalide.")
        vus = set()
        for ch in changements:
            if not isinstance(ch, dict) or not chemin_valide(ch.get("chemin")) or ch["chemin"] in vus:
                raise Refus(f"Chemin refusé : {str(ch.get('chemin') if isinstance(ch, dict) else ch)[:120]}")
            vus.add(ch["chemin"])
            if ch.get("contenu") is not None and not isinstance(ch["contenu"], str):
                raise Refus(f"Contenu refusé : {ch['chemin']}")
            if ch.get("contenu") is not None and len(ch["contenu"].encode("utf-8")) > taille_max:
                raise Refus(f"Fichier trop gros : {ch['chemin']}", 413)
        t = maintenant()
        ecrits, conflits = {}, {}
        with base.session() as s:
            # verrou sur le compte : deux écritures du même compte passent l'une après l'autre
            if base.mysql:
                s.un("SELECT revision FROM comptes WHERE id = ? FOR UPDATE", g.compte)
            else:
                s.faire("UPDATE comptes SET revision = revision WHERE id = ?", g.compte)
            revision, octets = s.un("SELECT revision, octets FROM comptes WHERE id = ?", g.compte)
            actuels = {c: (sha, taille) for c, sha, taille in
                       s.tous("SELECT chemin, sha, taille FROM fichiers WHERE compte = ?", g.compte)}
            a_faire = []
            for ch in changements:
                chemin, contenu = ch["chemin"], ch.get("contenu")
                actuel = actuels.get(chemin)
                sha = sha_blob(contenu) if contenu is not None else None
                if (actuel[0] if actuel else None) == sha:
                    ecrits[chemin] = sha                 # déjà comme ça
                elif not force and (actuel[0] if actuel else None) != ch.get("base"):
                    conflits[chemin] = actuel[0] if actuel else None
                else:
                    a_faire.append((chemin, contenu, sha))
                    octets += (len(contenu.encode("utf-8")) if contenu is not None else 0) - (actuel[1] if actuel else 0)
            if octets > quota:
                raise Refus("Compte plein : supprime des decks ou leur historique.", 413)
            for chemin, contenu, sha in a_faire:
                if contenu is None:
                    s.faire("DELETE FROM fichiers WHERE compte = ? AND chemin = ?", g.compte, chemin)
                else:
                    s.faire("REPLACE INTO fichiers (compte, chemin, contenu, sha, taille, maj) VALUES (?, ?, ?, ?, ?, ?)",
                            g.compte, chemin, contenu, sha, len(contenu.encode("utf-8")), t)
                ecrits[chemin] = sha
            if a_faire:
                revision += 1
                s.faire("UPDATE comptes SET revision = ?, octets = ?, vu = ? WHERE id = ?", revision, octets, t, g.compte)
            for chemin, contenu, _ in a_faire:                  # un deck qui quitte le compte, ou y revient : sa page suit
                if chemin.count("/") == 1 and chemin.endswith("/archidekt.txt"):
                    deck = chemin.rsplit("/", 1)[0]
                    if contenu is None:
                        s.faire("UPDATE partages SET orpheline = ? WHERE compte = ? AND deck = ? AND orpheline = 0",
                                t, g.compte, deck)
                    else:
                        s.faire("UPDATE partages SET orpheline = 0 WHERE compte = ? AND deck = ? AND orpheline > 0",
                                g.compte, deck)
        # les cartes des decks écrits : leurs combos MTGPics, lues par le serveur pour tout le monde
        listes = [contenu for chemin, contenu, _ in a_faire
                  if contenu is not None and chemin.count("/") == 1 and chemin.endswith("/archidekt.txt")]
        if listes:
            try:
                noms = [n for texte in listes for n in combos_mtgpics.noms_du_deck(texte)]
                with base.session() as s:
                    nouvelles = combos_mtgpics.citer(s, noms, g.compte)
                if nouvelles and lecture_mtgpics:
                    combos_mtgpics.lancer(base, dossier_mtgpics)
            except Exception as e:                              # noqa: BLE001 - les fichiers sont écrits : ça suffit
                print(f"mtgpics : {type(e).__name__} : {e}", file=sys.stderr, flush=True)
        return jsonify(revision=revision, ecrits=ecrits, conflits=conflits)

    # --- combos MTGPics partagées (combos_mtgpics.py) -----------------------------------------------------------
    @app.post("/mtgpics")
    @connecte
    def mtgpics():
        """{cartes: [noms], complet: false (un deck : ses combos seulement), voir: nom (la carte qu'on attend)} ->
        {cartes: {nom: infos, ou null tant qu'elle n'est pas lue}, combos: {id: combo}}. Ce qui n'est pas lu est mis à
        lire, tout de suite ; « voir » passe devant. Une fois toute la liste des combos de MTGPics lue, une carte pas
        encore lue a tout de suite celles de la base (sa lecture vient ensuite, pour vérifier)."""
        d = corps()
        noms, voir = d.get("cartes"), d.get("voir")
        if (not isinstance(noms, list) or len(noms) > combos_mtgpics.DEMANDE_MAX
                or not all(isinstance(n, str) for n in noms)):
            raise Refus("Liste de cartes invalide.")
        voir = voir if combos_mtgpics.nom_valide(voir) else None
        with base.session() as s:
            combos_mtgpics.citer(s, noms + ([voir] if voir else []), g.compte, voir)
            r = combos_mtgpics.etat_cartes(s, noms, complet=d.get("complet") is not False,
                                           complete=combos_mtgpics.complete(dossier_mtgpics))
        if lecture_mtgpics and (voir or None in r["cartes"].values()):       # pas encore lues : tout de suite
            combos_mtgpics.lancer(base, dossier_mtgpics)
        return jsonify(r)

    # --- originalité d'un deck (originalite.py) : l'outil des articles, ouvert à tous -------------------------------
    dossier_archidekt = os.path.expanduser(reglages.get("archidekt_dossier") or originalite.DOSSIER)
    chemin_cartes = os.path.expanduser(reglages.get("cartes_sqlite") or "~/atelier-mtg-api/cartes.sqlite")

    def fiches_cartes(noms):
        res = {}
        for i in range(0, len(noms), 400):
            res.update(cartes_.fiches(chemin_cartes, noms[i:i + 400]))
        return res

    @app.post("/originalite")
    def originalite_deck():
        """{cartes: [noms anglais], commandants: [1 ou 2 noms]} -> le résultat (originalite.comparer), ou {attente: true,
        lus, sur, file} pendant que les decks du commandant se lisent sur Archidekt, en fond : le site redemande."""
        try:
            noms, cmd = originalite.valider(corps())
        except ValueError as e:
            raise Refus(str(e)) from None
        try:
            e = originalite.etat(cmd[0], dossier_archidekt)
        except originalite.Indisponible as e:
            raise Refus(str(e), 503) from None
        if not e["pret"]:
            return jsonify(attente=True, lus=e["lus"], sur=e["sur"], file=e["file"])
        return jsonify(originalite.comparer(noms, cmd, e["lus"], fiches_cartes))

    # --- articles du site (articles.py) : le BO de l'appli, pour les comptes rédacteurs ----------------------------
    cfg_articles = reglage_articles(reglages)

    def redacteur(f):
        @functools.wraps(f)
        def g_(*a, **k):
            if g.compte not in redacteurs:
                raise Refus("Réservé aux rédacteurs.", 403)
            return f(*a, **k)
        return g_

    def articles_prets():
        if not cfg_articles:
            raise Refus("Les articles ne sont pas encore disponibles.", 503)

    def article_de(s, ident):
        r = s.un(f"SELECT {', '.join(CHAMPS_ARTICLE)} FROM articles WHERE id = ?", ident)
        if not r:
            raise Refus("Cet article n'existe plus.", 404)
        return dict(zip(CHAMPS_ARTICLE, r))

    def pour_bo(a):
        return dict(a, apercus=json.loads(a["apercus"] or "{}"), url=cfg_articles.url + a["adresse"] + "/")

    def ecrire_site(s):
        """Les pages des articles publiés, leur liste et la section de l'accueil ; une erreur annule l'enregistrement."""
        try:
            articles.tout_ecrire(cfg_articles, articles_publies(s))
        except (OSError, RuntimeError, ValueError) as e:
            raise Refus(f"Page non écrite : {e}", 500) from None

    def court(x, n):
        return CONTROLES.sub("", str(x or "")).strip()[:n]

    def champs_article(d):
        """Les champs d'un article venus du BO, vérifiés et nettoyés (sans l'adresse ni l'état)."""
        titre = court(d.get("titre"), 200)
        if not titre:
            raise Refus("Donne un titre à l'article.")
        contenu = articles.nettoyer(d.get("contenu"), cfg_articles)
        if len(contenu) > ARTICLE_MAX:
            raise Refus("Article trop long.", 413)
        apercus = articles.apercus_valides(d.get("apercus"), articles.cartes_citees(contenu))
        return dict(titre=titre, titre_seo=court(d.get("titre_seo"), 200), description=court(d.get("description"), 400),
                    categorie=court(d.get("categorie"), 40), image=articles._src(d.get("image"), cfg_articles), contenu=contenu,
                    apercus=json.dumps(apercus, ensure_ascii=False))

    @app.get("/articles")
    @connecte
    @redacteur
    def liste_articles():
        """{articles: [{id, adresse, titre, categorie, etat, maj, publie, description, image, url}], categories}, du dernier
        modifié au premier (description et image : pour les renvois d'un article vers un autre)."""
        articles_prets()
        with base.session() as s:
            lignes = s.tous("SELECT id, adresse, titre, categorie, etat, maj, publie, description, image FROM articles "
                            "ORDER BY maj DESC")
        cats = sorted({x[3] for x in lignes if x[3]} | set(CATEGORIES))
        return jsonify(articles=[dict(id=i, adresse=a, titre=ti, categorie=c, etat=e, maj=m, publie=p, description=d, image=im,
                                      url=cfg_articles.url + a + "/") for i, a, ti, c, e, m, p, d, im in lignes], categories=cats)

    @app.get("/articles/<int:ident>")
    @connecte
    @redacteur
    def lire_article(ident):
        articles_prets()
        with base.session() as s:
            return jsonify(article=pour_bo(article_de(s, ident)))

    @app.post("/articles")
    @connecte
    @redacteur
    def enregistrer_article():
        """{id (absent : nouvel article), maj (celui qu'on modifie : refusé, 409, s'il a changé depuis), titre, adresse,
        categorie, titre_seo, description, image, contenu (HTML), apercus ({nom: aperçu} des cartes citées),
        etat (ETATS_ARTICLE : « brouillon », à relire ; « pret », prêt à publier ; « publie »)} -> {article}. Publié (ou
        dépublié), le site suit aussitôt ; « à relire » et « prêt à publier » ne sont pas en ligne."""
        articles_prets()
        d = corps()
        etat = d.get("etat") or "brouillon"
        if etat not in ETATS_ARTICLE:
            raise Refus("État invalide.")
        champs = dict(champs_article(d), etat=etat)
        titre = champs["titre"]
        ident, voulue, t = d.get("id"), str(d.get("adresse") or "").strip(), maintenant()
        with base.session() as s:
            a = article_de(s, int(ident)) if ident else None
            if a and d.get("maj") is not None and int(d["maj"]) != a["maj"]:
                raise Refus("L'article a changé ailleurs depuis : recharge-le.", 409)
            prises = {x for (x,) in s.tous("SELECT adresse FROM articles WHERE id <> ?", a["id"] if a else 0)}
            if a and a["publie"]:
                if voulue and voulue != a["adresse"]:
                    raise Refus("L'adresse d'un article déjà publié ne change plus.")
                adresse = a["adresse"]
            else:
                adresse = voulue or articles.adresse_de(titre, prises)
                if not articles.adresse_valide(adresse):
                    raise Refus("Adresse : lettres minuscules, chiffres et tirets.")
                if adresse in prises:
                    raise Refus("Cette adresse est déjà celle d'un autre article.")
            publie = (a["publie"] if a else 0) or (t if etat == "publie" else 0)
            modifie = t if etat == "publie" else (a["modifie"] if a else 0)
            champs.update(adresse=adresse, maj=t, publie=publie, modifie=modifie)
            if a:
                s.faire("UPDATE articles SET " + ", ".join(f"{k} = ?" for k in champs) + " WHERE id = ?",
                        *champs.values(), a["id"])
                ident = a["id"]
            else:
                champs.update(auteur=g.compte, cree=t)
                ident = s.inserer(f"INSERT INTO articles ({', '.join(champs)}) VALUES ({', '.join('?' for _ in champs)})",
                                  *champs.values())
            s.faire("INSERT INTO articles_versions (article, quand, contenu) VALUES (?, ?, ?)", ident, t,
                    json.dumps({k: champs[k] for k in ("titre", "titre_seo", "description", "categorie", "image", "contenu",
                                                       "apercus", "etat", "adresse")}, ensure_ascii=False))
            vieux = [q for (q,) in s.tous("SELECT quand FROM articles_versions WHERE article = ? ORDER BY quand DESC", ident)]
            if len(vieux) > VERSIONS_ARTICLE:
                s.faire("DELETE FROM articles_versions WHERE article = ? AND quand < ?", ident, vieux[VERSIONS_ARTICLE - 1])
            if a and a["etat"] == "publie" and etat != "publie":
                articles.retirer(cfg_articles, adresse)
            if etat == "publie" or (a and a["etat"] == "publie"):
                ecrire_site(s)
            return jsonify(article=pour_bo(article_de(s, ident)))

    @app.post("/articles/apercu")
    @connecte
    @redacteur
    def apercu_article():
        """{id (absent : pas encore enregistré), titre, adresse, categorie, titre_seo, description, image, contenu, apercus}
        -> {url} : la page de l'article telle qu'elle sera publiée, avec ce qui n'est pas encore enregistré, à une adresse
        secrète et non indexée (articles.ecrire_apercu). Rien n'est enregistré."""
        articles_prets()
        d = corps()
        champs, ident, t = champs_article(d), d.get("id"), maintenant()
        with base.session() as s:
            a = article_de(s, int(ident)) if ident else None
            adresse = a["adresse"] if a and a["publie"] else str(d.get("adresse") or "").strip()
            if not articles.adresse_valide(adresse):
                adresse = articles.adresse_de(champs["titre"])
            x = dict(champs, id=a["id"] if a else None, adresse=adresse, publie=(a["publie"] if a else 0) or t, modifie=t)
            try:
                tous = [dict(zip(CHAMPS_ARTICLE, r)) for r in s.tous(f"SELECT {', '.join(CHAMPS_ARTICLE)} FROM articles")]
                url = articles.ecrire_apercu(cfg_articles, x, articles_publies(s), tous)
            except (OSError, RuntimeError, ValueError) as e:
                raise Refus(f"Aperçu non écrit : {e}", 500) from None
        return jsonify(url=cfg_articles.origine + url)

    @app.delete("/articles/<int:ident>")
    @connecte
    @redacteur
    def supprimer_article(ident):
        articles_prets()
        with base.session() as s:
            a = article_de(s, ident)
            s.faire("DELETE FROM articles WHERE id = ?", ident)
            s.faire("DELETE FROM articles_versions WHERE article = ?", ident)
            articles.retirer_apercu(cfg_articles, ident)
            if a["etat"] == "publie":
                articles.retirer(cfg_articles, a["adresse"])
                ecrire_site(s)
        return jsonify(ok=True)

    @app.post("/articles/medias")
    @connecte
    @redacteur
    def envoyer_media():
        """{donnees: l'image en base64 (WebP, JPEG, PNG ou GIF)} -> {url} : son adresse sur le site."""
        articles_prets()
        try:
            octets = base64.b64decode(str(corps().get("donnees") or ""), validate=True)
            return jsonify(url=articles.media(cfg_articles, octets))
        except ValueError as e:
            raise Refus(str(e) if "image" in str(e).lower() else "Image invalide.") from None

    # --- pages publiques des decks (pages.py) -------------------------------------------------------------------
    cfg_pages = pages.Reglages(reglages["pages"]) if reglages.get("pages") else None

    def pages_pretes():
        if not cfg_pages:
            raise Refus("Les pages publiques ne sont pas encore disponibles.", 503)

    def verrouiller(s):
        if base.mysql:
            s.un("SELECT id FROM comptes WHERE id = ? FOR UPDATE", g.compte)
        else:
            s.faire("UPDATE comptes SET revision = revision WHERE id = ?", g.compte)

    def nom_deck(x):
        d = str(x or "")
        if not d or len(d) > 200 or CONTROLES.search(d):
            raise Refus("Nom de deck invalide.")
        return d

    def plan_du_site(s):
        pages.ecrire_sitemap(cfg_pages, s.tous("SELECT c.pseudo, p.slug, p.maj FROM partages p JOIN comptes c ON c.id = p.compte "
                                               "WHERE p.visibilite = 'public'"))

    def page_du_pseudo(s, pseudo):
        lignes = s.tous("SELECT deck, slug, resume FROM partages WHERE compte = ? AND visibilite = 'public' ORDER BY maj DESC",
                        g.compte)
        pages.ecrire_pseudo(cfg_pages, pseudo, [(d, sl, json.loads(r)) for d, sl, r in lignes])

    @app.get("/partages")
    @connecte
    def partages():
        """{pseudo, partages: [{deck, slug, url, date, visibilite}]}. Les pages des decks supprimés du compte depuis
        ORPHELINE secondes partent d'abord (retirer_orphelines) : chaque appareil relit cette liste régulièrement."""
        with base.session() as s:
            if cfg_pages and s.un("SELECT 1 FROM partages WHERE compte = ? AND orpheline > 0 LIMIT 1", g.compte):
                verrouiller(s)
                parti = retirer_orphelines(s, cfg_pages, g.compte, maintenant())
                if parti:
                    page_du_pseudo(s, parti)
                    plan_du_site(s)
            pseudo = s.un("SELECT pseudo FROM comptes WHERE id = ?", g.compte)[0]
            lignes = s.tous("SELECT deck, slug, maj, visibilite FROM partages WHERE compte = ? ORDER BY deck", g.compte)
        url = cfg_pages.url if cfg_pages else ""
        return jsonify(pseudo=pseudo, partages=[dict(deck=d, slug=sl, url=f"{url}{pseudo}/{sl}/", date=m, visibilite=v)
                                                for d, sl, m, v in lignes])

    @app.post("/partages")
    @connecte
    def partager():
        """{deck, donnees (partage.capturer), image (JPEG en base64, facultative), budget, pseudo (compte sans pseudo),
        visibilite (« public », par défaut, ou « non-repertorie »), slug (l'adresse voulue par l'Atelier, la première
        fois)} : publie ou met à jour la page du deck. Renvoie {url, slug, date, pseudo} ; 409 {pseudo_requis} sans pseudo."""
        pages_pretes()
        d = corps()
        deck, donnees = nom_deck(d.get("deck")), d.get("donnees")
        if not isinstance(donnees, dict) or not isinstance(donnees.get("api"), dict):
            raise Refus("Données de la page invalides.")
        visibilite = d.get("visibilite") or "public"
        if visibilite not in ("public", "non-repertorie"):
            raise Refus("Visibilité invalide.")
        image = None
        if d.get("image"):
            try:
                image = base64.b64decode(str(d["image"]), validate=True)
            except ValueError:
                raise Refus("Image invalide.") from None
            if len(image) > IMAGE_MAX or not image.startswith(b"\xff\xd8\xff"):
                raise Refus("Image invalide.")
        t = maintenant()
        with base.session() as s:
            verrouiller(s)
            pseudo = s.un("SELECT pseudo FROM comptes WHERE id = ?", g.compte)[0]
            if not pseudo:
                erreur = fixer_pseudo(s, d.get("pseudo"))
                if erreur:
                    return jsonify(erreur=erreur, pseudo_requis=True), 409
                pseudo = s.un("SELECT pseudo FROM comptes WHERE id = ?", g.compte)[0]
            r = s.un("SELECT slug, orpheline FROM partages WHERE compte = ? AND deck = ?", g.compte, deck)
            if r:
                slug = r[0]                                    # l'adresse d'une page ne change pas
            else:
                pris = {x for (x,) in s.tous("SELECT slug FROM partages WHERE compte = ?", g.compte)}
                voulu = str(d.get("slug") or "")
                slug = voulu if pages.slug_valide(voulu) and voulu not in pris else pages.slug_de(deck, pris)
            try:
                url, resume = pages.ecrire_deck(cfg_pages, pseudo, slug, deck, donnees, image, d.get("budget"),
                                                indexer=visibilite == "public")
            except ValueError as e:
                raise Refus(str(e)) from None
            s.faire("REPLACE INTO partages (compte, deck, slug, maj, resume, visibilite) VALUES (?, ?, ?, ?, ?, ?)",
                    g.compte, deck, slug, t, json.dumps(resume, ensure_ascii=False), visibilite)
            if r and r[1] and deck not in decks_du_compte(s, g.compte):    # un appareil en retard : le deck est parti
                s.faire("UPDATE partages SET orpheline = ? WHERE compte = ? AND deck = ?", r[1], g.compte, deck)
            page_du_pseudo(s, pseudo)
            plan_du_site(s)
        return jsonify(url=url, slug=slug, date=t, pseudo=pseudo, visibilite=visibilite)

    @app.post("/partages/retirer")
    @connecte
    def retirer_partage():
        """{deck} : la page n'est plus en ligne."""
        pages_pretes()
        deck = nom_deck(corps().get("deck"))
        with base.session() as s:
            verrouiller(s)
            pseudo = s.un("SELECT pseudo FROM comptes WHERE id = ?", g.compte)[0]
            r = s.un("SELECT slug FROM partages WHERE compte = ? AND deck = ?", g.compte, deck)
            if r and pseudo:
                s.faire("DELETE FROM partages WHERE compte = ? AND deck = ?", g.compte, deck)
                pages.retirer_deck(cfg_pages, pseudo, r[0])
                page_du_pseudo(s, pseudo)
                plan_du_site(s)
        return jsonify(ok=True)

    @app.post("/partages/renommer")
    @connecte
    def renommer_partage():
        """{ancien, nouveau} : le deck a changé de nom ; sa page garde son adresse (le lien envoyé marche toujours)."""
        d = corps()
        ancien, nouveau = nom_deck(d.get("ancien")), nom_deck(d.get("nouveau"))
        with base.session() as s:
            verrouiller(s)
            if not s.un("SELECT 1 FROM partages WHERE compte = ? AND deck = ?", g.compte, nouveau):
                s.faire("UPDATE partages SET deck = ?, orpheline = 0 WHERE compte = ? AND deck = ?", nouveau, g.compte, ancien)
        return jsonify(ok=True)

    # --- pages toutes prêtes -------------------------------------------------------------------------------------
    # Chaque appareil fait les pages de ses decks (l'appli : pages.js ; le PC : son Atelier) et les dépose ici avec
    # l'empreinte des fichiers dont elles sont tirées (même calcul partout : telephone.js › empreintes, compte.py) et
    # leur niveau (2 : faite avec la base de cartes ; +1 : avec l'analyse de Commander Spellbook de la liste). Un appareil
    # qui a les mêmes fichiers reprend la page telle quelle : rien à refaire, rien à demander à Scryfall. Un cache : ni
    # dans l'export, ni dans le quota des fichiers ; la page d'un deck qui n'est plus dans le compte est oubliée.
    def decks_presents(s):
        return decks_du_compte(s, g.compte)

    @app.get("/pages")
    @connecte
    def liste_pages():
        """{pages: {deck: {empreinte, niveau, maj, taille}}} ; « @index » : l'accueil."""
        with base.session() as s:
            presents = decks_presents(s)
            lignes = s.tous("SELECT deck, empreinte, niveau, maj, taille FROM pages WHERE compte = ?", g.compte)
            partis = {d for d, *_ in lignes if d != INDEX_PAGES and d not in presents}
            for d in partis:
                s.faire("DELETE FROM pages WHERE compte = ? AND deck = ?", g.compte, d)
        return jsonify(pages={d: dict(empreinte=e, niveau=n, maj=m, taille=t) for d, e, n, m, t in lignes if d not in partis})

    @app.get("/pages/lire")
    @connecte
    def lire_page():
        """?deck= : la page (JSON), compressée comme elle est gardée ; son empreinte et son niveau dans les en-têtes.
        &gz=1 : telle quelle, en application/octet-stream (voir entetes)."""
        deck = nom_deck(request.args.get("deck"))
        with base.session() as s:
            r = s.un("SELECT empreinte, niveau, contenu FROM pages WHERE compte = ? AND deck = ?", g.compte, deck)
        if not r:
            raise Refus("Page introuvable.", 404)
        contenu = bytes(r[2])
        if request.args.get("gz") == "1":
            rep = Response(contenu, mimetype="application/octet-stream")
        elif "gzip" in request.headers.get("Accept-Encoding", ""):
            rep = Response(contenu, mimetype="application/json")
            rep.headers["Content-Encoding"] = "gzip"
        else:
            rep = Response(gzip.decompress(contenu), mimetype="application/json")
        rep.headers["X-Empreinte"], rep.headers["X-Niveau"] = r[0], str(r[1])
        return rep

    @app.put("/pages")
    @connecte
    def ecrire_page():
        """?deck=&empreinte=&niveau= ; le corps : la page en JSON, compressée (Content-Type: application/gzip) ou non.
        Une page des mêmes fichiers (même empreinte) de niveau plus haut, déjà là, est gardée. {ok, garde}."""
        a = request.args
        deck, empreinte = nom_deck(a.get("deck")), str(a.get("empreinte") or "")
        if not EMPREINTE.match(empreinte):
            raise Refus("Empreinte invalide.")
        try:
            niveau = int(a.get("niveau", ""))
        except ValueError:
            raise Refus("Niveau invalide.") from None
        if not 0 <= niveau <= 9:
            raise Refus("Niveau invalide.")
        corps = request.get_data(cache=False)
        try:
            if request.mimetype == "application/gzip":
                d = zlib.decompressobj(16 + zlib.MAX_WBITS)
                texte = d.decompress(corps, PAGE_TEXTE_MAX + 1)
                if len(texte) > PAGE_TEXTE_MAX or d.unconsumed_tail:
                    raise Refus("Page trop grosse.", 413)
                if not d.eof:
                    raise ValueError
                contenu = corps
            else:
                texte, contenu = corps, gzip.compress(corps, compresslevel=6)
            if not isinstance(json.loads(texte), dict):
                raise ValueError
        except (ValueError, zlib.error):
            raise Refus("Page invalide.") from None
        if len(contenu) > page_max:
            raise Refus("Page trop grosse.", 413)
        with base.session() as s:
            verrouiller(s)
            r = s.un("SELECT empreinte, niveau, taille FROM pages WHERE compte = ? AND deck = ?", g.compte, deck)
            if r and r[0] == empreinte and r[1] > niveau:
                return jsonify(ok=True, garde=True)
            total = int(s.un("SELECT COALESCE(SUM(taille), 0) FROM pages WHERE compte = ?", g.compte)[0])
            if total - (r[2] if r else 0) + len(contenu) > quota_pages:
                raise Refus("Trop de pages gardées pour ce compte.", 413)
            s.faire("REPLACE INTO pages (compte, deck, empreinte, niveau, maj, taille, contenu) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    g.compte, deck, empreinte, niveau, maintenant(), len(contenu), contenu)
        return jsonify(ok=True, garde=False)

    return app


def reglage_articles(reglages):
    """Les réglages des articles (articles.Reglages), ou None si le site n'est pas là (essais sans pages)."""
    if not (reglages.get("articles") or (reglages.get("pages") or {}).get("interface")):
        return None
    return articles.Reglages(reglages.get("articles"), reglages.get("pages"))


def articles_publies(s):
    """Les articles publiés, du plus récent au plus ancien."""
    return [dict(zip(CHAMPS_ARTICLE, r)) for r in s.tous(f"SELECT {', '.join(CHAMPS_ARTICLE)} FROM articles "
                                                         "WHERE etat = 'publie' ORDER BY publie DESC, id DESC")]


def refaire_pages(reglages):
    """Chaque page publique refaite avec l'interface du moment (app.js, style.css et modèles de la page d'accueil,
    tout juste redéployée) : python serveur.py --refaire-pages, lancé par la tâche qui déploie la page d'accueil."""
    cfg, base = pages.Reglages(reglages["pages"]), Base(reglages["base"])
    par_pseudo = {}
    with base.session() as s:
        partis = [retirer_orphelines(s, cfg, compte, maintenant())
                  for (compte,) in s.tous("SELECT DISTINCT compte FROM partages WHERE orpheline > 0")]
        for pseudo in filter(None, partis):
            par_pseudo[pseudo] = []                         # sa page de pseudo refaite, même s'il n'a plus de deck
        if any(partis):
            pages.ecrire_sitemap(cfg, s.tous("SELECT c.pseudo, p.slug, p.maj FROM partages p JOIN comptes c "
                                             "ON c.id = p.compte WHERE p.visibilite = 'public'"))
        lignes = s.tous("SELECT c.pseudo, p.compte, p.deck, p.slug, p.resume, p.visibilite FROM partages p "
                        "JOIN comptes c ON c.id = p.compte ORDER BY p.maj DESC")
    nouveaux = []                       # les résumés refaits (bracket selon les règles du jour : pages.bracket_du_jour)
    for pseudo, compte, deck, slug, resume, visibilite in lignes:
        try:
            d = pages.relire(cfg, pseudo, slug)
            jpg = os.path.join(cfg.dossier, pseudo, slug, "partage.jpg")
            image = open(jpg, "rb").read() if os.path.exists(jpg) else None
            _, r = pages.ecrire_deck(cfg, pseudo, slug, deck, d, image, (d.get("reglages") or {}).get("budget"),
                                     indexer=visibilite == "public")
            if json.dumps(r, ensure_ascii=False) != resume:
                resume = json.dumps(r, ensure_ascii=False)
                nouveaux.append((resume, compte, deck))
        except (OSError, ValueError) as e:
            print(f"{pseudo}/{slug} : {e}")
        par_pseudo.setdefault(pseudo, [])
        if visibilite == "public":
            par_pseudo[pseudo].append((deck, slug, json.loads(resume)))
    if nouveaux:                        # la page du pseudo, refaite au prochain partage, part des mêmes
        with base.session() as s:
            for resume, compte, deck in nouveaux:
                s.faire("UPDATE partages SET resume = ? WHERE compte = ? AND deck = ?", resume, compte, deck)
    for pseudo, decks in par_pseudo.items():
        pages.ecrire_pseudo(cfg, pseudo, decks)
    cfg_articles = reglage_articles(reglages)                 # les articles, et leur section sur l'accueil tout neuf
    if cfg_articles and os.path.exists(os.path.join(cfg_articles.modeles, "article.html")):
        with base.session() as s:
            publies = articles_publies(s)
        articles.tout_ecrire(cfg_articles, publies)
        print(len(publies), "articles refaits")
    return len(lignes)


if __name__ == "__main__":          # essai local : python serveur.py (réglages de ATELIER_API_REGLAGES)
    if "--refaire-pages" in sys.argv:
        print(refaire_pages(lire_reglages()), "pages refaites")
    else:
        creer(lire_reglages()).run(port=int(os.environ.get("PORT", 5090)))
