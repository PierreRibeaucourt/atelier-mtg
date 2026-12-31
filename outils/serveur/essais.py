"""Essais du serveur des comptes, sur une base SQLite jetable et sans envoyer d'e-mail.

    python outils/serveur/essais.py
Sur o2switch, contre MariaDB : ATELIER_API_ESSAI_BASE="mysql://…" python essais.py (base d'essai vide).
"""
import gzip
import html
import json
import os
import re
import shutil
import struct
import sys
import tempfile
import unittest
import urllib.parse
from xml.etree import ElementTree

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
sys.path.insert(0, os.path.join(os.path.dirname(ICI), "atelier"))

import articles  # noqa: E402
import courriel  # noqa: E402
import pages  # noqa: E402
import serveur  # noqa: E402

APPLI = "https://app.atelier-mtg.com"


class Essais(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp()
        adresse = os.environ.get("ATELIER_API_ESSAI_BASE") or "sqlite:///" + os.path.join(self.dossier, "essai.db")
        if adresse.startswith("mysql://"):
            from base import Base, TABLES
            with Base(adresse).session() as s:
                for t in TABLES:
                    s.faire(f"DROP TABLE IF EXISTS {t}")
        self.reglages = dict(base=adresse, poivre="poivre-essai", origines=[APPLI], courriel={"mode": "memoire"},
                             quota=4000, taille_max=1500, mtgpics_lecture=False,
                             mtgpics_dossier=self.dossier)
        self.app = serveur.creer(self.reglages)
        self.c = self.app.test_client()
        courriel.ENVOYES.clear()

    def tearDown(self):
        shutil.rmtree(self.dossier, ignore_errors=True)

    # --- aides ---
    def code(self, email):
        r = self.c.post("/connexion/code", json={"email": email})
        self.assertEqual(r.status_code, 200, r.json)
        return courriel.ENVOYES[-1][1]

    def connecter(self, email="joueur@exemple.fr", appareil="Essai"):
        code = self.code(email)
        r = self.c.post("/connexion/verifier", json={"email": email, "code": code, "appareil": appareil})
        self.assertEqual(r.status_code, 200, r.json)
        return {"Authorization": "Bearer " + r.json["jeton"]}, r.json

    def ecrire(self, h, changements, force=False):
        return self.c.post("/fichiers/ecrire", json={"changements": changements, "force": force}, headers=h)

    # --- connexion ---
    def test_code_et_compte(self):
        code = self.code("  Joueur@Exemple.FR ")
        self.assertEqual(courriel.ENVOYES[-1][0], "joueur@exemple.fr")
        self.assertRegex(code, r"^\d{6}$")
        faux = "000000" if code != "000000" else "111111"
        r = self.c.post("/connexion/verifier", json={"email": "joueur@exemple.fr", "code": faux})
        self.assertEqual((r.status_code, r.json["erreur"]), (400, "Code incorrect."))
        r = self.c.post("/connexion/verifier", json={"email": "JOUEUR@exemple.fr", "code": code[:3] + " " + code[3:]})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json["nouveau"])
        # le code ne sert qu'une fois
        r2 = self.c.post("/connexion/verifier", json={"email": "joueur@exemple.fr", "code": code})
        self.assertEqual(r2.status_code, 400)
        h = {"Authorization": "Bearer " + r.json["jeton"]}
        self.assertEqual(self.c.get("/compte", headers=h).json["email"], "joueur@exemple.fr")
        # deuxième connexion : même compte
        _, j = self.connecter("joueur@exemple.fr")
        self.assertFalse(j["nouveau"])

    def test_essais_limites(self):
        code = self.code("a@exemple.fr")
        faux = "000000" if code != "000000" else "111111"
        for _ in range(serveur.ESSAIS_CODE):
            self.assertEqual(self.c.post("/connexion/verifier", json={"email": "a@exemple.fr", "code": faux}).json["erreur"],
                             "Code incorrect.")
        r = self.c.post("/connexion/verifier", json={"email": "a@exemple.fr", "code": code})
        self.assertEqual(r.json["erreur"], "Trop d'essais : demande un nouveau code.")
        r = self.c.post("/connexion/verifier", json={"email": "a@exemple.fr", "code": code})
        self.assertEqual(r.json["erreur"], "Code expiré : demande un nouveau code.")

    def test_trop_de_codes(self):
        for _ in range(serveur.CODES_PAR_HEURE):
            self.code("b@exemple.fr")
        r = self.c.post("/connexion/code", json={"email": "b@exemple.fr"})
        self.assertEqual(r.status_code, 429)
        self.assertEqual(self.c.post("/connexion/code", json={"email": "pas-une-adresse"}).status_code, 400)

    def test_sans_connexion(self):
        self.assertEqual(self.c.get("/fichiers").status_code, 401)
        self.assertEqual(self.c.get("/fichiers", headers={"Authorization": "Bearer faux"}).status_code, 401)

    # --- fichiers ---
    def test_ecrire_lire_conflits(self):
        h, _ = self.connecter()
        r = self.ecrire(h, [{"chemin": "Deck Kels/archidekt.txt", "contenu": "1x Sol Ring\n", "base": None},
                            {"chemin": "Classeur/classeur.txt", "contenu": "1 Island\n", "base": None}])
        self.assertEqual(r.status_code, 200, r.json)
        sha = r.json["ecrits"]["Deck Kels/archidekt.txt"]
        self.assertEqual(sha, serveur.sha_blob("1x Sol Ring\n"))
        rev = r.json["revision"]
        liste = self.c.get("/fichiers", headers=h).json
        self.assertEqual(liste["fichiers"]["Deck Kels/archidekt.txt"], sha)
        self.assertTrue(self.c.get(f"/fichiers?revision={rev}", headers=h).json["inchange"])
        # un autre appareil écrit par-dessus : la base périmée donne un conflit, rien n'est touché
        r = self.ecrire(h, [{"chemin": "Deck Kels/archidekt.txt", "contenu": "1x Arcane Signet\n", "base": sha}])
        sha2 = r.json["ecrits"]["Deck Kels/archidekt.txt"]
        r = self.ecrire(h, [{"chemin": "Deck Kels/archidekt.txt", "contenu": "1x Mind Stone\n", "base": sha}])
        self.assertEqual(r.json["conflits"], {"Deck Kels/archidekt.txt": sha2})
        self.assertEqual(r.json["ecrits"], {})
        lu = self.c.post("/fichiers/lire", json={"chemins": ["Deck Kels/archidekt.txt", "Absent/x"]}, headers=h).json
        self.assertEqual(lu["fichiers"], {"Deck Kels/archidekt.txt": "1x Arcane Signet\n"})
        # même contenu : pas un conflit
        r = self.ecrire(h, [{"chemin": "Deck Kels/archidekt.txt", "contenu": "1x Arcane Signet\n", "base": "vieux"}])
        self.assertEqual(r.json["conflits"], {})
        # force : écrit quand même (l'Atelier du PC qui envoie)
        r = self.ecrire(h, [{"chemin": "Deck Kels/archidekt.txt", "contenu": "1x Mind Stone\n", "base": sha}], force=True)
        self.assertIn("Deck Kels/archidekt.txt", r.json["ecrits"])
        # effacer
        r = self.ecrire(h, [{"chemin": "Classeur/classeur.txt", "contenu": None,
                             "base": serveur.sha_blob("1 Island\n")}])
        self.assertIsNone(r.json["ecrits"]["Classeur/classeur.txt"])
        self.assertNotIn("Classeur/classeur.txt", self.c.get("/fichiers", headers=h).json["fichiers"])
        self.assertEqual(self.c.get("/compte", headers=h).json["octets"], len("1x Mind Stone\n"))

    def test_comptes_separes(self):
        h1, _ = self.connecter("un@exemple.fr")
        h2, _ = self.connecter("deux@exemple.fr")
        self.ecrire(h1, [{"chemin": "Deck A/archidekt.txt", "contenu": "x", "base": None}])
        self.assertEqual(self.c.get("/fichiers", headers=h2).json["fichiers"], {})

    def test_chemins_refuses(self):
        h, _ = self.connecter()
        for c in ["../x/y", "Deck/../../x", "a\\b/c", "C:/x/y", "Deck/.git", ".cache/x", "seul", "Deck//x", "Deck/ x",
                  "/Deck/x", "Deck/x\n", "", None, 3]:
            r = self.ecrire(h, [{"chemin": c, "contenu": "x", "base": None}])
            self.assertEqual(r.status_code, 400, c)
        r = self.ecrire(h, [{"chemin": "Deck Ça/archidekt.txt", "contenu": "x", "base": None}] * 2)
        self.assertEqual(r.status_code, 400)

    def test_tailles(self):
        h, _ = self.connecter()
        r = self.ecrire(h, [{"chemin": "Deck A/gros.txt", "contenu": "x" * 1600, "base": None}])
        self.assertEqual(r.status_code, 413)
        ok = [{"chemin": f"Deck A/f{i}.txt", "contenu": "é" * 700, "base": None} for i in range(2)]   # 2 × 1400 octets
        self.assertEqual(self.ecrire(h, ok).status_code, 200)
        r = self.ecrire(h, [{"chemin": "Deck A/f9.txt", "contenu": "é" * 700, "base": None}])
        self.assertEqual(r.status_code, 413)
        self.assertNotIn("Deck A/f9.txt", self.c.get("/fichiers", headers=h).json["fichiers"])

    # --- compte ---
    def test_export_lisible_par_le_pc(self):
        import decks
        h, _ = self.connecter()
        self.ecrire(h, [{"chemin": "Deck Kels/archidekt.txt", "contenu": "1x Sol Ring\n", "base": None},
                        {"chemin": "Deck Kels/historique/2026-11-14_120000.txt", "contenu": "1x Island\n", "base": None}])
        r = self.c.get("/compte/export", headers=h)
        self.assertIn("attachment", r.headers["Content-Disposition"])
        self.assertEqual(decks.lire_appli(r.get_data(as_text=True)),
                         {"Deck Kels/archidekt.txt": "1x Sol Ring\n",
                          "Deck Kels/historique/2026-11-14_120000.txt": "1x Island\n"})

    def test_appareils_et_suppression(self):
        h1, _ = self.connecter(appareil="PC")
        h2, _ = self.connecter(appareil="iPhone · Safari")
        apps = self.c.get("/appareils", headers=h1).json["appareils"]
        self.assertEqual(sorted(a["appareil"] for a in apps), ["PC", "iPhone · Safari"])
        autre = next(a for a in apps if not a["courant"])
        self.assertEqual(self.c.delete(f"/appareils/{autre['id']}", headers=h1).status_code, 200)
        self.assertEqual(self.c.get("/compte", headers=h2).status_code, 401)
        self.ecrire(h1, [{"chemin": "Deck A/archidekt.txt", "contenu": "x", "base": None}])
        self.assertEqual(self.c.delete("/compte", json={"email": "autre@exemple.fr"}, headers=h1).status_code, 400)
        self.assertEqual(self.c.delete("/compte", json={"email": "Joueur@exemple.fr"}, headers=h1).status_code, 200)
        self.assertEqual(self.c.get("/compte", headers=h1).status_code, 401)
        h3, j = self.connecter()
        self.assertTrue(j["nouveau"])
        self.assertEqual(self.c.get("/fichiers", headers=h3).json["fichiers"], {})

    def test_deconnexion(self):
        h, _ = self.connecter()
        self.assertEqual(self.c.post("/deconnexion", headers=h).status_code, 200)
        self.assertEqual(self.c.get("/compte", headers=h).status_code, 401)

    def test_cors(self):
        r = self.c.options("/fichiers", headers={"Origin": APPLI, "Access-Control-Request-Method": "GET",
                                                 "Access-Control-Request-Headers": "authorization"})
        self.assertEqual(r.headers.get("Access-Control-Allow-Origin"), APPLI)
        self.assertIn("Authorization", r.headers.get("Access-Control-Allow-Headers"))
        self.assertIn("X-Empreinte", r.headers.get("Access-Control-Expose-Headers"))
        r = self.c.get("/", headers={"Origin": "https://ailleurs.example"})
        self.assertIsNone(r.headers.get("Access-Control-Allow-Origin"))

    def test_reponses_compressees(self):
        h, _ = self.connecter()
        self.ecrire(h, [{"chemin": "Deck A/archidekt.txt", "contenu": "1x Sol Ring\n" * 120, "base": None}])
        r = self.c.post("/fichiers/lire", json={"chemins": ["Deck A/archidekt.txt"]}, headers={**h, "Accept-Encoding": "gzip"})
        self.assertEqual(r.headers.get("Content-Encoding"), "gzip")
        self.assertIn("Accept-Encoding", r.headers["Vary"])
        self.assertEqual(json.loads(gzip.decompress(r.get_data()))["fichiers"]["Deck A/archidekt.txt"], "1x Sol Ring\n" * 120)
        r = self.c.post("/fichiers/lire", json={"chemins": ["Deck A/archidekt.txt"]}, headers=h)    # sans gzip : tel quel
        self.assertIsNone(r.headers.get("Content-Encoding"))
        self.assertIn("Sol Ring", r.json["fichiers"]["Deck A/archidekt.txt"])
        # derrière un proxy qui ne transmet pas Accept-Encoding : demandée compressée (?gz=1), même petite
        for chemin in ("/fichiers/lire?gz=1", "/compte?gz=1"):
            r = (self.c.post(chemin, json={"chemins": ["Deck A/archidekt.txt"]}, headers=h) if "lire" in chemin
                 else self.c.get(chemin, headers=h))
            self.assertEqual((r.status_code, r.mimetype, r.headers.get("Content-Encoding")), (200, "application/octet-stream", None))
            self.assertIsInstance(json.loads(gzip.decompress(r.get_data())), dict)
        r = self.c.post("/fichiers/lire?gz=1", json={"chemins": "pas une liste"}, headers=h)          # erreur : en JSON
        self.assertEqual((r.status_code, r.mimetype), (400, "application/json"))

    def test_pages_toutes_pretes(self):
        h, _ = self.connecter(appareil="PC")
        h2, _ = self.connecter(appareil="iPhone")
        e1, e2 = "1" * 40, "2" * 40

        def deposer(hh, deck, emp, niveau, page, gz=True):
            corps = json.dumps(page).encode()
            q = urllib.parse.urlencode({"deck": deck, "empreinte": emp, "niveau": niveau})
            return self.c.put("/pages?" + q, data=gzip.compress(corps) if gz else corps, headers=hh,
                              content_type="application/gzip" if gz else "application/json")

        def lire(hh, deck):
            return self.c.get("/pages/lire?" + urllib.parse.urlencode({"deck": deck}), headers={**hh, "Accept-Encoding": "gzip"})

        self.ecrire(h, [{"chemin": "Deck Kels/archidekt.txt", "contenu": "1x Sol Ring\n", "base": None},
                        {"chemin": "Deck Tromo/archidekt.txt", "contenu": "1x Island\n", "base": None}])
        self.assertEqual(self.c.get("/pages", headers=h).json["pages"], {})
        r = deposer(h, "Deck Kels", e1, 2, {"deck": "Deck Kels", "api": {"/api/decks/Deck Kels": {"total": 1}}})
        self.assertEqual(r.json, {"ok": True, "garde": False})
        self.assertEqual(deposer(h, "Deck Tromo", e1, 0, {"deck": "Deck Tromo"}, gz=False).status_code, 200)
        self.assertEqual(deposer(h, "@index", e2, 2, {"api": {}}).status_code, 200)
        # un autre appareil du compte : la liste, puis la page telle quelle (compressée), empreinte et niveau en en-têtes
        l = self.c.get("/pages", headers=h2).json["pages"]
        self.assertEqual({d: (x["empreinte"], x["niveau"]) for d, x in l.items()},
                         {"Deck Kels": (e1, 2), "Deck Tromo": (e1, 0), "@index": (e2, 2)})
        r = lire(h2, "Deck Kels")
        self.assertEqual((r.headers["Content-Encoding"], r.headers["X-Empreinte"], r.headers["X-Niveau"]), ("gzip", e1, "2"))
        self.assertEqual(json.loads(gzip.decompress(r.get_data()))["api"]["/api/decks/Deck Kels"], {"total": 1})
        r = self.c.get("/pages/lire?deck=Deck%20Tromo", headers=h2)              # sans gzip : décompressée
        self.assertEqual(r.json, {"deck": "Deck Tromo"})
        r = self.c.get("/pages/lire?deck=Deck%20Tromo&gz=1", headers=h2)         # demandée compressée : telle quelle
        self.assertEqual((r.mimetype, r.headers.get("Content-Encoding"), r.headers["X-Niveau"]), ("application/octet-stream", None, "0"))
        self.assertEqual(json.loads(gzip.decompress(r.get_data())), {"deck": "Deck Tromo"})
        # même empreinte, niveau plus bas : celle qui est là reste ; plus haut, ou d'autres fichiers : remplacée
        self.assertEqual(deposer(h2, "Deck Kels", e1, 0, {"moins": 1}).json["garde"], True)
        self.assertEqual(json.loads(gzip.decompress(lire(h, "Deck Kels").get_data()))["deck"], "Deck Kels")
        self.assertEqual(deposer(h2, "Deck Kels", e1, 3, {"plus": 1}).json["garde"], False)
        self.assertEqual(deposer(h2, "Deck Kels", e2, 0, {"autre": 1}).json["garde"], False)
        self.assertEqual(lire(h, "Deck Kels").headers["X-Empreinte"], e2)
        # refus : empreinte, niveau, contenu
        self.assertEqual(deposer(h, "Deck Kels", "xyz", 2, {}).status_code, 400)
        self.assertEqual(deposer(h, "Deck Kels", e1, 12, {}).status_code, 400)
        self.assertEqual(self.c.put("/pages?deck=Deck%20Kels&empreinte=" + e1 + "&niveau=2", data=b"pas du gzip", headers=h,
                                    content_type="application/gzip").status_code, 400)
        self.assertEqual(deposer(h, "Deck Kels", e1, 2, [1, 2]).status_code, 400)
        self.assertEqual(self.c.put("/pages?deck=Deck%20Kels&empreinte=" + e1 + "&niveau=2", data=gzip.compress(b"{}"),
                                    content_type="application/gzip").status_code, 401)
        self.assertEqual(lire(h, "Deck Absent").status_code, 404)
        # un deck parti du compte : sa page est oubliée ; l'accueil reste
        self.ecrire(h, [{"chemin": "Deck Tromo/archidekt.txt", "contenu": None, "base": serveur.sha_blob("1x Island\n")}])
        self.assertEqual(sorted(self.c.get("/pages", headers=h).json["pages"]), ["@index", "Deck Kels"])
        # pas dans l'export ; parties avec le compte
        self.assertNotIn("@index", self.c.get("/compte/export", headers=h).get_data(as_text=True))
        self.assertEqual(self.c.delete("/compte", json={"email": "joueur@exemple.fr"}, headers=h).status_code, 200)
        h3, _ = self.connecter()
        self.assertEqual(self.c.get("/pages", headers=h3).json["pages"], {})

    def test_pages_limites(self):
        app = serveur.creer({**self.reglages, "quota_pages": 1500, "page_max": 2000})
        c = app.test_client()
        r = c.post("/connexion/code", json={"email": "b@exemple.fr"})
        self.assertEqual(r.status_code, 200)
        r = c.post("/connexion/verifier", json={"email": "b@exemple.fr", "code": courriel.ENVOYES[-1][1]})
        h = {"Authorization": "Bearer " + r.json["jeton"]}
        bruit = lambda n: json.dumps({"x": os.urandom(n).hex()}).encode()   # noqa: E731 - peu compressible
        q = lambda d: "/pages?deck=" + d + "&empreinte=" + "a" * 40 + "&niveau=2"   # noqa: E731
        self.assertEqual(c.put(q("A"), data=gzip.compress(bruit(2500)), headers=h, content_type="application/gzip").status_code, 413)
        self.assertEqual(c.put(q("A"), data=gzip.compress(bruit(700)), headers=h, content_type="application/gzip").status_code, 200)
        self.assertEqual(c.put(q("B"), data=gzip.compress(bruit(700)), headers=h, content_type="application/gzip").status_code, 413)
        self.assertEqual(c.put(q("A"), data=gzip.compress(bruit(500)), headers=h, content_type="application/gzip").status_code, 200)

    def test_message(self):
        m = courriel.message({"expediteur": "ne-pas-repondre@atelier-mtg.com"}, "a@exemple.fr", "123456")
        self.assertEqual(m["Subject"], "123456 : ton code Atelier MTG")
        self.assertIn("123456", m.get_content())
        self.assertIn("atelier-mtg.com", m["Message-ID"])


STATIQUE = os.path.join(os.path.dirname(ICI), "atelier", "static")
JPEG = b"\xff\xd8\xff\xe0" + b"0" * 100


def donnees(deck, titre="Kels", **en_plus):
    """Ce qu'envoie partage.capturer, en tout petit."""
    d = {"titre": titre, "commandants": ["Kels, Fight Fixer"], "identite": ["U", "B"], "total": 100, "prix_total": 176.7,
         "cartes": [{"nom": "Kels, Fight Fixer", "cat": "Commander", "info": {"fr": "", "image": "https://cards.scryfall.io/k.jpg"}},
                    {"nom": "Sol Ring", "cat": "Artefacts", "info": {"fr": "Anneau solaire"}}], **en_plus}
    return {"deck": deck, "date": 1, "version": "2.2.0",
            "api": {f"/api/decks/{deck}": d, f"/api/decks/{deck}/bracket": {"estime": 3},
                    f"/api/decks/{deck}/achats": {"possedees": {"Sol Ring": 1}}, "/api/recherche/fonctions": [["ramp", "Ramp"]]}}


class EssaisBase(unittest.TestCase):
    def test_colonne_ajoutee(self):
        """Une base d'avant la visibilité des pages : la colonne est ajoutée, les pages gardées (publiques)."""
        from base import Base
        d = tempfile.mkdtemp()
        try:
            import sqlite3
            f = os.path.join(d, "ancienne.db")
            c = sqlite3.connect(f)
            c.execute("CREATE TABLE partages (compte BIGINT NOT NULL, deck VARCHAR(200) NOT NULL, slug VARCHAR(80) NOT NULL, "
                      "maj BIGINT NOT NULL, resume TEXT NOT NULL, PRIMARY KEY (compte, deck), UNIQUE (compte, slug))")
            c.execute("INSERT INTO partages VALUES (1, 'Deck Kels', 'kels', 1, '{}')")
            c.commit()
            c.close()
            b = Base("sqlite:///" + f)
            b.creer_tables()
            b.creer_tables()                                                              # une deuxième fois : rien à faire
            with b.session() as s:
                self.assertEqual(s.un("SELECT deck, visibilite FROM partages"), ("Deck Kels", "public"))
        finally:
            shutil.rmtree(d, ignore_errors=True)


class EssaisPages(unittest.TestCase):
    """Les pages publiques des decks (pages.py)."""
    code, connecter, tearDown = Essais.code, Essais.connecter, Essais.tearDown

    def setUp(self):
        Essais.setUp(self)
        self.pages = os.path.join(self.dossier, "decks")
        self.reglages["pages"] = dict(dossier=self.pages, url="https://atelier-mtg.com/decks/", modeles=STATIQUE,
                                      interface=STATIQUE, interface_url="/fr/")
        self.app = serveur.creer(self.reglages)
        self.c = self.app.test_client()

    def lire(self, *parts):
        with open(os.path.join(self.pages, *parts), encoding="utf-8") as f:
            return f.read()

    def partager(self, h, deck="Deck Kels", **kw):
        import base64
        corps = {"deck": deck, "donnees": kw.pop("d", None) or donnees(deck), "image": base64.b64encode(JPEG).decode(), **kw}
        return self.c.post("/partages", json=corps, headers=h)

    def test_visibilite_et_adresse(self):
        h, _ = self.connecter()
        self.c.post("/compte/pseudo", json={"pseudo": "joueur"}, headers=h)
        r = self.partager(h, slug="mon-kels")
        self.assertEqual((r.json["slug"], r.json["visibilite"]), ("mon-kels", "public"))
        page = self.lire("joueur", "mon-kels", "index.html")
        self.assertNotIn('content="noindex"', page)
        self.assertIn('c.pseudo === "joueur"', page)                                   # le propriétaire va dans l'appli
        self.assertIn('const d = "Deck Kels"', page)
        # non répertoriée : noindex, hors du plan du site et de la page du pseudo ; une adresse déjà prise n'est pas reprise
        r = self.partager(h, deck="Deck Sefris", d=donnees("Deck Sefris", titre="Sefris"), visibilite="non-repertorie", slug="mon-kels")
        self.assertEqual((r.json["slug"], r.json["visibilite"]), ("sefris", "non-repertorie"))
        self.assertIn('<meta name="robots" content="noindex">', self.lire("joueur", "sefris", "index.html"))
        self.assertNotIn("joueur/sefris/", self.lire("sitemap.xml"))
        self.assertNotIn("Deck Sefris", self.lire("joueur", "donnees.js"))
        self.assertIn('c.pseudo === "joueur"', self.lire("joueur", "index.html"))
        # devenue publique : même adresse (celle d'une page ne change pas), dans le plan du site
        r = self.partager(h, deck="Deck Sefris", d=donnees("Deck Sefris", titre="Sefris"), slug="autre")
        self.assertEqual((r.json["slug"], r.json["visibilite"]), ("sefris", "public"))
        self.assertIn("joueur/sefris/", self.lire("sitemap.xml"))
        self.assertIn("Deck Sefris", self.lire("joueur", "donnees.js"))
        self.assertEqual(self.partager(h, visibilite="prive").status_code, 400)          # privé : on retire la page
        l = {x["deck"]: (x["slug"], x["visibilite"]) for x in self.c.get("/partages", headers=h).json["partages"]}
        self.assertEqual(l, {"Deck Kels": ("mon-kels", "public"), "Deck Sefris": ("sefris", "public")})
        for mauvais in ("Mon Kels", "a--b", "decks", "-x"):                                # adresse invalide : celle du nom
            r = self.partager(h, deck=f"Deck {mauvais}", d=donnees(f"Deck {mauvais}"), slug=mauvais)
            self.assertNotEqual(r.json["slug"], mauvais)

    def test_connexion_donnee_a_un_appareil(self):
        self.assertEqual(self.c.post("/connexion/appareil", json={"appareil": "PC"}).status_code, 401)
        h, _ = self.connecter()
        self.c.post("/compte/pseudo", json={"pseudo": "pierre"}, headers=h)
        r = self.c.post("/connexion/appareil", json={"appareil": "Module Claude · PC\x07"}, headers=h)
        self.assertEqual((r.status_code, r.json["email"], r.json["pseudo"]), (200, "joueur@exemple.fr", "pierre"))
        h2 = {"Authorization": "Bearer " + r.json["jeton"]}
        self.assertEqual(self.c.get("/compte", headers=h2).json["email"], "joueur@exemple.fr")
        noms = [a["appareil"] for a in self.c.get("/appareils", headers=h).json["appareils"]]
        self.assertIn("Module Claude · PC", noms)
        self.c.post("/deconnexion", json={}, headers=h)                       # le site se déconnecte : le module reste
        self.assertEqual(self.c.get("/compte", headers=h2).status_code, 200)
        self.assertEqual(self.c.get("/compte", headers=h).status_code, 401)

    def test_pseudo_a_l_inscription(self):
        h, r = self.connecter()
        self.assertIsNone(r["pseudo"])
        for mauvais in ("", "ab", "Pierre!", "-pierre", "admin", "decks", "a" * 31):
            self.assertEqual(self.c.post("/compte/pseudo", json={"pseudo": mauvais}, headers=h).status_code, 409, mauvais)
        r = self.c.post("/compte/pseudo", json={"pseudo": " Pierre-MTG "}, headers=h)
        self.assertEqual((r.status_code, r.json["pseudo"]), (200, "pierre-mtg"))
        self.assertEqual(self.c.post("/compte/pseudo", json={"pseudo": "pierre-mtg"}, headers=h).status_code, 200)   # le même
        r = self.c.post("/compte/pseudo", json={"pseudo": "autre"}, headers=h)
        self.assertEqual((r.status_code, r.json["erreur"]), (409, "Ton pseudo est déjà choisi."))
        self.assertEqual(self.c.get("/compte", headers=h).json["pseudo"], "pierre-mtg")
        self.assertEqual(self.connecter()[1]["pseudo"], "pierre-mtg")              # renvoyé à la connexion
        h2, _ = self.connecter("autre@exemple.fr")
        r = self.c.post("/compte/pseudo", json={"pseudo": "pierre-mtg"}, headers=h2)
        self.assertEqual((r.status_code, r.json["erreur"]), (409, "Ce pseudo est déjà pris : choisis-en un autre."))
        r = self.partager(h)                                                         # plus de pseudo à donner au partage
        self.assertEqual((r.status_code, r.json["url"]), (200, "https://atelier-mtg.com/decks/pierre-mtg/kels/"))

    def test_partager(self):
        h, _ = self.connecter()
        r = self.partager(h)
        self.assertEqual(r.status_code, 409)
        self.assertTrue(r.json["pseudo_requis"])
        for mauvais in ("ab", "Pierre!", "-pierre", "admin", "decks", "a" * 31):
            self.assertEqual(self.partager(h, pseudo=mauvais).status_code, 409, mauvais)
        r = self.partager(h, pseudo="Pierre-MTG")
        self.assertEqual(r.status_code, 200, r.json)
        self.assertEqual(r.json["url"], "https://atelier-mtg.com/decks/pierre-mtg/kels/")
        page = self.lire("pierre-mtg", "kels", "index.html")
        self.assertIn("<title>Kels : deck Commander Dimir, par pierre-mtg</title>", page)
        self.assertIn('href="/fr/style.css?v=', page)
        self.assertIn('<script src="/fr/app.js?v=', page)
        self.assertIn("partage.jpg?v=", page)
        self.assertNotIn("/static/", page)
        self.assertNotIn("noindex", page)
        js = self.lire("pierre-mtg", "kels", "donnees.js")
        self.assertNotIn("achats", js)                                 # ce qu'on possède n'est jamais public
        self.assertIn('"auteur":"pierre-mtg"', js)
        self.assertIn("noindex", self.lire("pierre-mtg", "kels", "jouer", "index.html"))
        self.assertTrue(os.path.exists(os.path.join(self.pages, "pierre-mtg", "kels", "partage.jpg")))
        self.assertIn('"liens":{"Deck Kels":"kels/"}', self.lire("pierre-mtg", "donnees.js"))
        plan = self.lire("sitemap.xml")
        self.assertIn("<loc>https://atelier-mtg.com/decks/pierre-mtg/</loc>", plan)
        self.assertIn("<loc>https://atelier-mtg.com/decks/pierre-mtg/kels/</loc>", plan)
        # republier : même adresse ; un autre deck au même nom de dossier : une autre adresse
        self.assertEqual(self.partager(h).json["url"], "https://atelier-mtg.com/decks/pierre-mtg/kels/")
        self.assertEqual(self.partager(h, deck="Deck  Kels!").json["url"], "https://atelier-mtg.com/decks/pierre-mtg/kels-2/")
        l = self.c.get("/partages", headers=h).json
        self.assertEqual(l["pseudo"], "pierre-mtg")
        self.assertEqual(sorted(x["deck"] for x in l["partages"]), ["Deck  Kels!", "Deck Kels"])
        # le pseudo d'un autre compte
        h2, _ = self.connecter("autre@exemple.fr")
        r = self.partager(h2, pseudo="pierre-mtg")
        self.assertEqual(r.status_code, 409)
        self.assertIn("déjà pris", r.json["erreur"])

    def test_texte_neutralise(self):
        h, _ = self.connecter()
        d = donnees("Deck X", titre='<script>alert("x")</script>', note="javascript:alert(1)")
        r = self.partager(h, deck="Deck X", d=d, pseudo="joueur")
        self.assertEqual(r.status_code, 200, r.json)
        js, page = self.lire("joueur", "x", "donnees.js"), self.lire("joueur", "x", "index.html")
        self.assertNotIn("<script>alert", js)
        self.assertNotIn("javascript:", js)
        self.assertNotIn("<script>alert", page)
        self.assertIn("‹script›", js)

    def test_refus(self):
        h, _ = self.connecter()
        self.assertEqual(self.partager(h, pseudo="joueur", image="pas-du-base64!").status_code, 400)
        import base64
        r = self.c.post("/partages", json={"deck": "Deck K", "donnees": donnees("Deck K"), "pseudo": "joueur",
                                           "image": base64.b64encode(b"GIF89a" + b"0" * 10).decode()}, headers=h)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.c.post("/partages", json={"deck": "Deck K", "donnees": {"api": {}}, "pseudo": "joueur"},
                                     headers=h).status_code, 400)
        self.assertEqual(self.c.post("/partages", json={"deck": "", "donnees": donnees("")}, headers=h).status_code, 400)
        self.assertEqual(self.c.post("/partages", json={"deck": "Deck K"}).status_code, 401)

    def test_retirer_renommer_supprimer(self):
        h, _ = self.connecter()
        self.partager(h, pseudo="joueur")
        self.partager(h, deck="Deck Tromo")
        self.c.post("/partages/renommer", json={"ancien": "Deck Kels", "nouveau": "Deck Kels II"}, headers=h)
        self.assertEqual(self.partager(h, deck="Deck Kels II", d=donnees("Deck Kels II")).json["url"],
                         "https://atelier-mtg.com/decks/joueur/kels/")          # la page garde son adresse
        self.c.post("/partages/retirer", json={"deck": "Deck Tromo"}, headers=h)
        self.assertFalse(os.path.exists(os.path.join(self.pages, "joueur", "tromo")))
        self.assertNotIn("tromo", self.lire("sitemap.xml"))
        self.assertIn("joueur/kels/", self.lire("sitemap.xml"))
        self.c.post("/partages/retirer", json={"deck": "Deck Kels II"}, headers=h)
        self.assertFalse(os.path.exists(os.path.join(self.pages, "joueur")))   # plus aucun deck : plus de page du pseudo
        self.partager(h)
        r = self.c.delete("/compte", json={"email": "joueur@exemple.fr"}, headers=h)
        self.assertEqual(r.status_code, 200)
        self.assertFalse(os.path.exists(os.path.join(self.pages, "joueur")))   # le compte supprimé emporte ses pages
        self.assertNotIn("joueur", self.lire("sitemap.xml"))

    def test_pages_non_repertoriees_seules(self):
        """Sans deck public, la page du pseudo n'existe pas, mais celles de ses decks non répertoriés restent."""
        h, _ = self.connecter()
        self.partager(h, pseudo="joueur", visibilite="non-repertorie")
        self.assertIn("noindex", self.lire("joueur", "kels", "index.html"))
        self.assertFalse(os.path.exists(os.path.join(self.pages, "joueur", "index.html")))
        self.partager(h, deck="Deck Tromo", d=donnees("Deck Tromo", titre="Tromo"))
        self.assertIn('"liens":{"Deck Tromo":"tromo/"}', self.lire("joueur", "donnees.js"))
        self.c.post("/partages/retirer", json={"deck": "Deck Tromo"}, headers=h)
        self.assertFalse(os.path.exists(os.path.join(self.pages, "joueur", "index.html")))
        self.assertIn("noindex", self.lire("joueur", "kels", "index.html"))
        serveur.refaire_pages(self.reglages)
        self.assertIn("noindex", self.lire("joueur", "kels", "index.html"))
        self.c.post("/partages/retirer", json={"deck": "Deck Kels"}, headers=h)
        self.assertFalse(os.path.exists(os.path.join(self.pages, "joueur")))

    def test_page_d_un_deck_supprime(self):
        """Supprimé du compte par un appareil qui n'a pas retiré sa page : elle part ORPHELINE secondes plus tard ;
        pas celle d'un deck renommé (elle suit son deck), revenu, ou republiée par un appareil en retard."""
        from unittest import mock
        h, _ = self.connecter()
        liste = lambda deck: {"chemin": f"{deck}/archidekt.txt", "contenu": "1x Sol Ring\n", "base": None}  # noqa: E731
        efface = lambda deck: {"chemin": f"{deck}/archidekt.txt", "contenu": None, "base": None}          # noqa: E731
        decks = ["Deck Kels", "Deck Tromo", "Deck Test", "Deck Sefris", "Deck Retour"]
        self.assertEqual(Essais.ecrire(self, h, [liste(d) for d in decks], force=True).status_code, 200)
        self.partager(h, pseudo="joueur")
        for d in decks[1:]:
            self.partager(h, deck=d, d=donnees(d, titre=d[5:]))
        t0 = serveur.maintenant()
        Essais.ecrire(self, h, [efface(d) for d in decks[1:]], force=True)
        self.c.post("/partages/renommer", json={"ancien": "Deck Sefris", "nouveau": "Deck Sefris II"}, headers=h)
        Essais.ecrire(self, h, [liste("Deck Sefris II"), liste("Deck Retour")], force=True)
        self.partager(h, deck="Deck Test", d=donnees("Deck Test", titre="Test"))      # un appareil qui ne le sait pas
        noms = lambda: sorted(x["deck"] for x in self.c.get("/partages", headers=h).json["partages"])  # noqa: E731
        self.assertEqual(noms(), ["Deck Kels", "Deck Retour", "Deck Sefris II", "Deck Test", "Deck Tromo"])  # le délai
        with mock.patch.object(serveur, "maintenant", return_value=t0 + serveur.ORPHELINE):
            self.assertEqual(noms(), ["Deck Kels", "Deck Retour", "Deck Sefris II"])
        for slug in ("tromo", "test"):
            self.assertFalse(os.path.exists(os.path.join(self.pages, "joueur", slug)))
            self.assertNotIn(f"joueur/{slug}/", self.lire("sitemap.xml"))
            self.assertNotIn(f"{slug}/", self.lire("joueur", "donnees.js"))
        self.assertIn('"Deck Sefris II":"sefris/"', self.lire("joueur", "donnees.js"))     # même adresse qu'avant
        # aussi quand le serveur refait toutes les pages ; le dernier deck parti emporte la page du pseudo
        Essais.ecrire(self, h, [efface(d) for d in ("Deck Kels", "Deck Retour", "Deck Sefris II")], force=True)
        with mock.patch.object(serveur, "maintenant", return_value=serveur.maintenant() + serveur.ORPHELINE):
            self.assertEqual(serveur.refaire_pages(self.reglages), 0)
        self.assertFalse(os.path.exists(os.path.join(self.pages, "joueur")))
        self.assertNotIn("joueur", self.lire("sitemap.xml"))

    def test_refaire_pages(self):
        h, _ = self.connecter()
        self.partager(h, pseudo="joueur")
        p = os.path.join(self.pages, "joueur", "kels", "index.html")
        with open(p, "w", encoding="utf-8") as f:
            f.write("ancienne interface")
        self.assertEqual(serveur.refaire_pages(self.reglages), 1)
        self.assertIn("<title>Kels : deck Commander Dimir, par joueur</title>", self.lire("joueur", "kels", "index.html"))
        self.assertIn("partage.jpg?v=", self.lire("joueur", "kels", "index.html"))

    def test_bracket_du_jour(self):
        """Une page partagée avant les règles du 14 décembre 2026 (combos à 2 cartes permises en bracket 3) : refaite, elle
        montre le bracket d'aujourd'hui, partout (onglet, en-tête, description, page du pseudo)."""
        h, _ = self.connecter()
        d = donnees("Deck Kels")
        combo = {"cartes": ["Saffi Eriksdotter", "Karmic Guide"], "produit": ["Infinite death triggers"]}
        d["api"]["/api/decks/Deck Kels/bracket"] = {
            "estime": 3, "raisons": ["3 combos infinies à 2 cartes : à ne pas sortir en début de partie"],
            "gc": ["Aura Shards"], "tours": [], "mld": [],
            "spellbook": {"banned": [], "combos": [combo, {"cartes": ["A", "B", "C"]}], "massLandDenial": [], "extraTurn": []}}
        d["api"]["/api/decks/Deck Kels"].update(bracket=3, bracket_raisons=["ancienne raison"])
        self.partager(h, pseudo="joueur", d=d)
        page = self.lire("joueur", "kels", "donnees.js")
        p = json.loads(page[len("window.PARTAGE = "):].rstrip().rstrip(";"))
        self.assertEqual(p["api"]["/api/decks/Deck Kels/bracket"]["estime"], 4)
        self.assertEqual(p["api"]["/api/decks/Deck Kels/bracket"]["raisons"], ["1 combo infinie à 2 cartes (aucune en bracket 3)"])
        self.assertEqual(p["api"]["/api/decks/Deck Kels"]["bracket"], 4)
        self.assertIn(", bracket 4 :", self.lire("joueur", "kels", "index.html"))
        self.assertIn('"bracket":4', self.lire("joueur", "donnees.js"))
        # la page d'avant (écrite avec l'ancien chiffre) : refaite au déploiement, avec la page du pseudo et la base
        with open(os.path.join(self.pages, "joueur", "kels", "donnees.js"), "w", encoding="utf-8") as f:
            f.write(page.replace('"estime":4', '"estime":3').replace('"bracket":4', '"bracket":3'))
        base = serveur.Base(self.reglages["base"])
        with base.session() as s:
            s.faire("UPDATE partages SET resume = REPLACE(resume, ?, ?)", '"bracket": 4', '"bracket": 3')
        serveur.refaire_pages(self.reglages)
        self.assertIn(", bracket 4 :", self.lire("joueur", "kels", "index.html"))
        self.assertIn('"bracket":4', self.lire("joueur", "donnees.js"))
        with base.session() as s:
            self.assertIn('"bracket": 4', s.un("SELECT resume FROM partages")[0])

    def test_regles_du_bracket(self):
        """Les règles d'atelier/bracket.py et de telephone/pages.js, une par une."""
        sb = lambda **k: {"banned": [], "combos": [], "massLandDenial": [], "extraTurn": [], **k}   # noqa: E731
        cas = [({"gc": []}, 2), ({"gc": ["Aura Shards"]}, 3), ({"gc": list("abcd")}, 4), ({"gc": list("abcdefg")}, 5),
               ({"gc": ["Mana Vault"]}, 4), ({"gc": ["Mana Vault", "Mox Diamond", "Chrome Mox", "Ancient Tomb"]}, 5),
               ({"gc": [], "tours": ["Time Warp"]}, 2), ({"gc": [], "tours": ["Time Warp", "Temporal Manipulation"]}, 4),
               ({"gc": [], "spellbook": sb(combos=[{"cartes": ["A", "B"]}])}, 4),
               ({"gc": [], "spellbook": sb(combos=[{"cartes": ["A", "B", "C"]}])}, 2),
               ({"gc": [], "spellbook": sb(massLandDenial=["Armageddon"])}, 5),
               ({"gc": ["Aura Shards"], "spellbook": sb(banned=["Mana Crypt"])}, None)]
        for b, attendu in cas:
            self.assertEqual(pages.bracket_du_jour(b)[0], attendu, b)

    def test_sans_pages(self):
        del self.reglages["pages"]
        c = serveur.creer(self.reglages).test_client()
        h, _ = self.connecter()
        self.assertEqual(c.post("/partages", json={"deck": "Deck K", "donnees": donnees("Deck K")}, headers=h).status_code, 503)


class EssaisArticles(unittest.TestCase):
    """Les articles du site (articles.py) : le BO pour les rédacteurs, et les pages écrites à la publication."""
    code, connecter, tearDown = Essais.code, Essais.connecter, Essais.tearDown

    def setUp(self):
        Essais.setUp(self)
        import site_atelier
        self.fr = os.path.join(self.dossier, "site", "fr")
        site_atelier.modele_article(self.fr)
        with open(os.path.join(self.fr, "index.html"), "w", encoding="utf-8") as f:
            f.write('<main id="vue"><h2>Bases</h2><section id="articles" class="ap-articles"></section><h2>FAQ</h2></main>')
        os.makedirs(os.path.join(self.dossier, "site", "mes-decks"))                    # la page de l'appli, à côté de fr/
        with open(os.path.join(self.dossier, "site", "mes-decks", "index.html"), "w", encoding="utf-8") as f:
            f.write('<body><script id="articles-appli">window.ARTICLES = [];</script>\n<script src="app.js"></script></body>')
        site_atelier.sitemap(os.path.join(self.dossier, "site"))                       # le plan du site, à côté de fr/
        self.reglages["pages"] = dict(dossier=os.path.join(self.dossier, "site", "decks"), url="https://atelier-mtg.com/decks/",
                                      modeles=os.path.join(self.fr, "modeles"), interface=self.fr,
                                      interface_url="https://atelier-mtg.com/fr/")
        self.reglages["redacteurs"] = [1]
        self.app = serveur.creer(self.reglages)
        self.c = self.app.test_client()
        self.h, _ = self.connecter("redac@exemple.fr")                  # le compte n° 1

    def lire(self, *parts):
        with open(os.path.join(self.fr, *parts), encoding="utf-8") as f:
            return f.read()

    def poster(self, **kw):
        corps = {"titre": "Brackets : ce qui change", "contenu": "<p>Bonjour</p>", "etat": "brouillon", **kw}
        return self.c.post("/articles", json=corps, headers=self.h)

    def test_reserve_aux_redacteurs(self):
        h2, r = self.connecter("autre@exemple.fr")
        self.assertFalse(r["redacteur"])
        self.assertEqual(self.c.get("/articles", headers=h2).status_code, 403)
        self.assertEqual(self.c.post("/articles", json={"titre": "x"}, headers=h2).status_code, 403)
        self.assertTrue(self.c.get("/compte", headers=self.h).json["redacteur"])
        self.assertEqual(self.c.get("/articles").status_code, 401)

    def test_pret_a_publier(self):
        # à relire, puis prêt à publier : toujours rien en ligne ; un état inconnu est refusé
        a = self.poster().json["article"]
        r = self.poster(id=a["id"], maj=a["maj"], etat="pret")
        self.assertEqual(r.status_code, 200, r.json)
        a = r.json["article"]
        self.assertEqual((a["etat"], a["publie"]), ("pret", 0))
        self.assertFalse(os.path.exists(os.path.join(self.fr, "articles", a["adresse"])))
        self.assertEqual([x["etat"] for x in self.c.get("/articles", headers=self.h).json["articles"]], ["pret"])
        self.assertEqual(self.poster(id=a["id"], maj=a["maj"], etat="relu").status_code, 400)
        r = self.poster(id=a["id"], maj=a["maj"], etat="publie")
        self.assertEqual((r.json["article"]["etat"], r.json["article"]["publie"] > 0), ("publie", True))
        self.assertTrue(os.path.exists(os.path.join(self.fr, "articles", a["adresse"], "index.html")))

    def test_brouillon_puis_publication(self):
        r = self.poster(contenu='<div>Texte <b>gras</b><script>alert(1)</script></div><h1>Partie</h1>'
                                '<p><span class="nc" data-apercu="Mana Vault">Coffre de mana</span> ?</p>')
        self.assertEqual(r.status_code, 200, r.json)
        a = r.json["article"]
        self.assertEqual((a["adresse"], a["etat"], a["publie"]), ("brackets-ce-qui-change", "brouillon", 0))
        self.assertNotIn("script", a["contenu"])
        self.assertIn("<h2>Partie</h2>", a["contenu"])
        self.assertFalse(os.path.exists(os.path.join(self.fr, "articles", a["adresse"])))      # un brouillon : rien en ligne
        self.assertEqual([x["titre"] for x in self.c.get("/articles", headers=self.h).json["articles"]], ["Brackets : ce qui change"])
        apercu = {"nom": "Mana Vault", "fr": "Coffre de mana", "image": "https://cards.scryfall.io/normal/front/a/b/ab.jpg", "prix": 12.5}
        r = self.poster(id=a["id"], maj=a["maj"], contenu=a["contenu"], etat="publie", categorie="Actu", description="Le résumé.",
                        apercus={"Mana Vault": apercu, "Sol Ring": apercu})
        self.assertEqual(r.status_code, 200, r.json)
        a = r.json["article"]
        self.assertGreater(a["publie"], 0)
        page = self.lire("articles", "brackets-ce-qui-change", "index.html")
        self.assertIn("<title>Brackets : ce qui change | Atelier MTG</title>", page)
        self.assertIn('<link rel="canonical" href="https://atelier-mtg.com/fr/articles/brackets-ce-qui-change/">', page)
        self.assertIn('"@type": "NewsArticle"', page)
        self.assertIn('<h2 id="partie">Partie</h2>', page)
        self.assertIn("Coffre de mana</span>\u00a0?", page)                                # typographie française
        self.assertIn('id="lien-articles" class="btn btn-discret lien-recherche actif"', page)
        self.assertNotIn("@@", page)
        # le partage : le titre sans le nom du site, l'image du site faute d'image à la une, avec sa taille
        self.assertIn('<meta property="og:title" content="Brackets : ce qui change">', page)
        self.assertIn('<meta property="og:type" content="article">', page)
        self.assertIn('<meta property="og:image" content="https://atelier-mtg.com/a-propos/atelier.jpg">', page)
        self.assertIn('<meta property="og:image:width" content="1200">', page)
        self.assertIn('<meta property="article:section" content="Actu">', page)
        self.assertEqual(page.count('name="twitter:card"'), 1)
        self.assertIn('<meta name="twitter:card" content="summary_large_image">', page)
        donnees = self.lire("articles", "brackets-ce-qui-change", "donnees.js")
        self.assertIn('"/api/apercu-carte?nom=Mana Vault"', donnees)
        self.assertNotIn("Sol Ring", donnees)                                               # pas citée : pas gardée
        self.assertIn('"page":"article"', donnees)
        self.assertIn("brackets-ce-qui-change/", self.lire("articles", "index.html"))
        self.assertIn('<meta property="og:type" content="website">', self.lire("articles", "index.html"))
        self.assertFalse(os.path.exists(os.path.join(self.fr, "articles", "sitemap.xml")))       # un seul plan : celui du site
        accueil = self.lire("index.html")
        self.assertIn('<section id="articles" class="ap-articles"><h2>Actus et guides</h2>', accueil)
        self.assertIn("<h2>FAQ</h2>", accueil)
        # l'appli : les derniers articles dans sa page, pour son accueil et sa recherche
        appli = self.lire("..", "mes-decks", "index.html")
        self.assertIn('<script id="articles-appli">window.ARTICLES = [{"titre":"Brackets\u00a0: ce qui change",'
                      '"url":"/fr/articles/brackets-ce-qui-change/","image":"","categorie":"Actu","publie":', appli)
        self.assertIn('<script src="app.js"></script>', appli)
        # le plan du site : les pages du site, puis les articles ; une seule fois, même enregistré de nouveau
        r = self.poster(id=a["id"], maj=a["maj"], contenu=a["contenu"], etat="publie", categorie="Actu", description="Le résumé.",
                        apercus={"Mana Vault": apercu})
        self.assertEqual(r.status_code, 200, r.json)
        a = r.json["article"]
        plan = self.lire("..", "sitemap.xml")
        ElementTree.fromstring(plan)
        self.assertIn("<loc>https://atelier-mtg.com/fr/recherche/</loc>", plan)
        self.assertEqual(plan.count("<loc>https://atelier-mtg.com/fr/articles/</loc>"), 1)
        self.assertEqual(plan.count("<loc>https://atelier-mtg.com/fr/articles/brackets-ce-qui-change/</loc>"), 1)
        self.assertLess(plan.index("fr/recherche/"), plan.index("fr/articles/"))
        self.assertTrue(plan.endswith("</url>\n</urlset>\n"))
        # changé ailleurs entre-temps : refusé
        self.assertEqual(self.poster(id=a["id"], maj=a["maj"] - 1, etat="publie").status_code, 409)
        # l'adresse d'un article publié ne change plus
        self.assertEqual(self.poster(id=a["id"], maj=a["maj"], adresse="autre", etat="publie").status_code, 400)
        # repassé en brouillon : la page part, la section de l'accueil se vide
        r = self.poster(id=a["id"], maj=a["maj"], etat="brouillon")
        self.assertEqual(r.status_code, 200, r.json)
        self.assertFalse(os.path.exists(os.path.join(self.fr, "articles", "brackets-ce-qui-change")))
        self.assertIn('<section id="articles" class="ap-articles"></section>', self.lire("index.html"))
        self.assertIn('<script id="articles-appli">window.ARTICLES = [];</script>', self.lire("..", "mes-decks", "index.html"))
        plan = self.lire("..", "sitemap.xml")
        self.assertNotIn("brackets-ce-qui-change", plan)
        self.assertIn("<loc>https://atelier-mtg.com/fr/recherche/</loc>", plan)

    def test_outils(self):
        """Les pages des outils (site_atelier.py › outils) : la barre de l'appli, l'outil, et dessous les articles publiés
        qui le contiennent."""
        import site_atelier
        site_atelier.outils(self.fr)
        page = self.lire("outils", "bracket-de-deck", "index.html")
        self.assertIn('<div class="bloc" data-bloc="bracket"></div>', page)
        self.assertIn('"page":"outil"', self.lire("outils", "bracket-de-deck", "donnees.js"))
        self.assertIn('src="/fr/app.js?v=', page)
        self.assertFalse(os.path.exists(os.path.join(self.fr, "outils", "bracket-de-deck", "app.js")))
        self.assertIn('id="lien-outils" class="btn btn-discret lien-recherche actif"', page)
        self.assertIn('href="/mes-decks/#/collection" class="en-compte"', page)              # les écrans, en bas
        self.assertIn('"@type": "WebApplication"', page)
        self.assertIn("bracket-de-deck/", self.lire("outils", "index.html"))
        self.assertNotIn("art-renvoi", page)
        a = self.poster(titre="Évaluer la puissance", etat="publie",
                        contenu='<p>Texte</p><div class="bloc" data-bloc="bracket"></div>').json["article"]
        self.assertIn('<aside class="art-renvoi"><a class="art-renvoi-lien" href="/fr/articles/evaluer-la-puissance/">',
                      self.lire("outils", "bracket-de-deck", "index.html"))
        self.assertNotIn("art-renvoi", self.lire("outils", "gabarit-100-cartes", "index.html"))
        self.poster(id=a["id"], maj=a["maj"], etat="brouillon")                         # plus publié : il part
        self.assertNotIn("art-renvoi", self.lire("outils", "bracket-de-deck", "index.html"))

    def test_adresses(self):
        a = self.poster().json["article"]
        self.assertEqual(self.poster().json["article"]["adresse"], "brackets-ce-qui-change-2")
        self.assertEqual(self.poster(adresse=a["adresse"]).status_code, 400)                 # déjà prise
        self.assertEqual(self.poster(adresse="Pas Bien").status_code, 400)
        self.assertEqual(self.poster(adresse="medias").status_code, 400)                     # réservée
        self.assertEqual(self.poster(titre=" ").status_code, 400)

    def test_supprimer(self):
        a = self.poster(etat="publie").json["article"]
        self.assertTrue(os.path.exists(os.path.join(self.fr, "articles", a["adresse"], "index.html")))
        self.assertEqual(self.c.delete(f"/articles/{a['id']}", headers=self.h).status_code, 200)
        self.assertFalse(os.path.exists(os.path.join(self.fr, "articles", a["adresse"])))
        self.assertEqual(self.c.get(f"/articles/{a['id']}", headers=self.h).status_code, 404)
        self.assertNotIn(a["adresse"], self.lire("articles", "index.html"))

    def test_medias(self):
        import base64
        webp = b"RIFF\x10\x00\x00\x00WEBPVP8 " + b"\x00" * 20
        r = self.c.post("/articles/medias", json={"donnees": base64.b64encode(webp).decode()}, headers=self.h)
        self.assertEqual(r.status_code, 200, r.json)
        self.assertRegex(r.json["url"], r"^/fr/articles/medias/[0-9a-f]{16}\.webp$")
        self.assertTrue(os.path.exists(os.path.join(self.dossier, "site") + r.json["url"].replace("/", os.sep)))
        r = self.c.post("/articles/medias", json={"donnees": base64.b64encode(b"<svg></svg>").decode()}, headers=self.h)
        self.assertEqual(r.status_code, 400)
        # l'image à la une : celle du site seulement (ou https)
        a = self.poster(image="javascript:alert(1)").json["article"]
        self.assertEqual(a["image"], "")
        # une capture en deux versions (sombre, claire) : leur classe reste, pas les autres
        a = self.poster(titre="Captures", contenu='<figure><img class="x cap-sombre" src="https://atelier-mtg.com/a.webp">'
                        '<img class="cap-clair" src="https://atelier-mtg.com/b.webp" alt="Capture">'
                        '<img class="autre" src="https://cards.scryfall.io/normal/c.jpg"></figure>').json["article"]
        self.assertIn('<img src="https://atelier-mtg.com/a.webp" alt="" class="cap-sombre">', a["contenu"])
        self.assertIn('<img src="https://atelier-mtg.com/b.webp" alt="Capture" class="cap-clair">', a["contenu"])
        self.assertIn('<img src="https://cards.scryfall.io/normal/c.jpg" alt="">', a["contenu"])
        # et en deux largeurs (téléphone, ordinateur) : les deux classes restent, une de chaque sorte
        a = self.poster(titre="Captures larges", contenu='<figure><img class="cap-etroit cap-sombre x" src="https://atelier-mtg.com/a.webp">'
                        '<img class="cap-large cap-clair cap-sombre" src="https://atelier-mtg.com/b.webp"></figure>').json["article"]
        self.assertIn('<img src="https://atelier-mtg.com/a.webp" alt="" class="cap-sombre cap-etroit">', a["contenu"])
        self.assertIn('<img src="https://atelier-mtg.com/b.webp" alt="" class="cap-clair cap-large">', a["contenu"])
        # une image à la une du BO (JPEG) : sa taille, lue dans le fichier, part dans le partage
        jpeg = (b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xc0\x00\x11\x08"
                + struct.pack(">HH", 900, 1600) + b"\x03" + b"\x00" * 9 + b"\xff\xd9")
        self.assertEqual(articles.taille_image(jpeg), ("image/jpeg", 1600, 900))
        url = self.c.post("/articles/medias", json={"donnees": base64.b64encode(jpeg).decode()}, headers=self.h).json["url"]
        a = self.poster(titre="Avec image", image=url, etat="publie").json["article"]
        page = self.lire("articles", a["adresse"], "index.html")
        self.assertIn(f'<meta property="og:image" content="https://atelier-mtg.com{url}">', page)
        self.assertIn('<meta property="og:image:type" content="image/jpeg">', page)
        self.assertIn('<meta property="og:image:width" content="1600">', page)
        self.assertIn('<meta property="og:image:height" content="900">', page)

    def test_blocs_interactifs(self):
        # un bloc connu reste, vide (ce que le BO y montre part) ; un inconnu devient du texte ; dans un paragraphe, il le coupe
        a = self.poster(titre="Blocs", etat="publie", contenu='<p>Avant</p><div class="bloc" data-bloc="analyse" contenteditable="false">'
                        'Analyse</div><div data-bloc="pirate" onclick="x()">Texte</div><p>a<div data-bloc="gabarit"></div>b</p>').json["article"]
        self.assertEqual(a["contenu"], '<p>Avant</p>\n<div class="bloc" data-bloc="analyse"></div>\n<p>Texte</p>\n<p>a</p>\n'
                         '<div class="bloc" data-bloc="gabarit"></div>\n<p>b</p>\n')
        page = self.lire("articles", a["adresse"], "index.html")
        self.assertIn('<div class="bloc" data-bloc="analyse"></div>', page)
        self.assertIn('<div class="bloc" data-bloc="gabarit"></div>', page)
        self.assertNotIn("pirate", page)
        # les deux outils des terrains
        a = self.poster(titre="Terrains", etat="publie", contenu='<div class="bloc" data-bloc="terrains">Familles</div>'
                        '<div class="bloc" data-bloc="deck-terrains"></div>').json["article"]
        self.assertEqual(a["contenu"], '<div class="bloc" data-bloc="terrains"></div>\n<div class="bloc" data-bloc="deck-terrains"></div>\n')
        # trouver son commandant
        a = self.poster(titre="Commandants", etat="publie", contenu='<div class="bloc" data-bloc="commandants">Trouver</div>').json["article"]
        self.assertEqual(a["contenu"], '<div class="bloc" data-bloc="commandants"></div>\n')

    def test_essentiel_en_bref(self):
        # l'encadré du BO reste, avec toujours son titre ; un titre « L'essentiel en bref » collé seul y entre avec sa liste
        a = self.poster(titre="Bref", etat="publie", contenu='<p>Intro</p><div class="art-bref" style="x"><h2 contenteditable="false">'
                        'Autre titre</h2><ul><li>75 % des mains</li></ul></div><h2>Suite</h2>').json["article"]
        self.assertEqual(a["contenu"], '<p>Intro</p>\n<div class="art-bref"><h2>L\'essentiel en bref</h2>\n<h2>Autre titre</h2>\n'
                         '<ul><li>75% des mains</li>\n</ul>\n</div>\n<h2>Suite</h2>\n')
        self.assertIn('<div class="art-bref"><h2 id="l-essentiel-en-bref">L\'essentiel en bref</h2>',
                      self.lire("articles", a["adresse"], "index.html"))
        a = self.poster(titre="Collé", contenu="<h2>L’essentiel en bref</h2><ul><li>a</li></ul><h2>Suite</h2><p>b</p>").json["article"]
        self.assertEqual(a["contenu"], '<div class="art-bref"><h2>L\'essentiel en bref</h2>\n<ul><li>a</li>\n</ul>\n</div>\n'
                         '<h2>Suite</h2>\n<p>b</p>\n')

    def test_renvoi(self):
        # un renvoi vers un autre article : gardé vide (ce que le BO y montre part) ; sans numéro valable, il part en entier
        cible = self.poster(titre="Quels terrains jouer ?", description="Les terrains, famille par famille.",
                            image="https://exemple.fr/une.jpg", etat="publie").json["article"]
        brouillon = self.poster(titre="La base de mana").json["article"]
        bloc = lambda n, x="": f'<div class="bloc" data-bloc="renvoi" data-article="{n}" contenteditable="false">{x}</div>'  # noqa: E731
        a = self.poster(titre="Avec renvois", etat="publie", contenu='<p>Avant</p>' + bloc(cible["id"], "<span>À lire aussi</span><img src="
                        '"https://exemple.fr/x.jpg"><span>Titre</span>') + bloc(brouillon["id"]) + bloc("x", "Texte") + bloc(999)
                        + '<div data-bloc="renvoi">Rien</div>').json["article"]
        self.assertEqual(a["contenu"], f'<p>Avant</p>\n<div class="bloc" data-bloc="renvoi" data-article="{cible["id"]}"></div>\n'
                         f'<div class="bloc" data-bloc="renvoi" data-article="{brouillon["id"]}"></div>\n'
                         '<div class="bloc" data-bloc="renvoi" data-article="999"></div>\n')
        page = lambda: self.lire("articles", a["adresse"], "index.html")                                            # noqa: E731
        p = page()
        self.assertIn('<aside class="art-renvoi"><a class="art-renvoi-lien" href="/fr/articles/quels-terrains-jouer/">'
                      '<img class="art-renvoi-img" src="https://exemple.fr/une.jpg" alt="" loading="lazy" decoding="async">'
                      '<span class="art-renvoi-texte"><span class="art-renvoi-sur">À lire aussi</span>'
                      '<span class="art-renvoi-titre">Quels terrains jouer ?</span>'
                      '<span class="art-renvoi-desc">Les terrains, famille par famille.</span></span></a></aside>', p)
        self.assertEqual(p.count("art-renvoi-lien"), 1)                  # le brouillon et l'article inconnu : rien
        self.assertNotIn('data-bloc="renvoi"', p)
        # l'article visé publié : le renvoi apparaît ; retiré du site : il disparaît
        b = self.poster(titre="La base de mana", id=brouillon["id"], maj=brouillon["maj"], etat="publie").json["article"]
        self.assertIn('href="/fr/articles/la-base-de-mana/"', page())
        self.assertEqual(page().count("art-renvoi-lien"), 2)
        self.poster(titre="La base de mana", id=b["id"], maj=b["maj"], etat="brouillon")
        self.assertNotIn('href="/fr/articles/la-base-de-mana/"', page())
        # l'aperçu montre aussi les renvois vers un brouillon, marqués
        r = self.c.post("/articles/apercu", json={"titre": "Essai", "contenu": bloc(brouillon["id"])}, headers=self.h).json
        apercu = self.lire(*r["url"][len("https://atelier-mtg.com/fr/"):].split("/"), "index.html")
        self.assertIn('<span class="art-renvoi-sur">À lire aussi <span class="bo-etat">À relire</span></span>', apercu)
        # la liste du BO donne de quoi les montrer
        x = next(x for x in self.c.get("/articles", headers=self.h).json["articles"] if x["id"] == cible["id"])
        self.assertEqual((x["description"], x["image"]), ("Les terrains, famille par famille.", "https://exemple.fr/une.jpg"))

    def test_liens_vers_un_article(self):
        # un lien vers un autre article, par son adresse dans le BO (copiée de l'onglet) ou par sa page : vers sa page s'il
        # est publié, le texte seul sinon ; le lien arrive à sa publication. Gardé tel quel en base.
        cible = self.poster(titre="Quels terrains jouer", etat="publie").json["article"]
        brouillon = self.poster(titre="La base de mana").json["article"]
        bo = "https://atelier-mtg.com/mes-decks/#/articles/"
        contenu = (f'<p><a href="{bo}{cible["id"]}">A</a> <a href="{bo}{brouillon["id"]}">B</a> '
                   '<a href="/fr/articles/la-base-de-mana/#x">C</a> <a href="https://www.atelier-mtg.com/fr/articles/quels-terrains-jouer/#y">D</a> '
                   f'<a href="#/articles/{cible["id"]}#z">E</a> <a href="{bo}999">F</a> <a href="/fr/articles/">G</a> '
                   '<a href="https://exemple.fr/fr/articles/quels-terrains-jouer/">H</a> <a href="#suite">I</a></p>')
        a = self.poster(titre="Avec liens", etat="publie", contenu=contenu).json["article"]
        self.assertEqual(a["contenu"], contenu + "\n")
        page = lambda: self.lire("articles", a["adresse"], "index.html")                                            # noqa: E731
        self.assertIn('<p><a href="/fr/articles/quels-terrains-jouer/">A</a> B C <a href="/fr/articles/quels-terrains-jouer/#y">D</a> '
                      '<a href="/fr/articles/quels-terrains-jouer/#z">E</a> F <a href="/fr/articles/">G</a> '
                      '<a href="https://exemple.fr/fr/articles/quels-terrains-jouer/" target="_blank" rel="noopener">H</a> '
                      '<a href="#suite">I</a></p>', page())
        self.poster(titre="La base de mana", id=brouillon["id"], maj=brouillon["maj"], etat="publie")
        self.assertIn('<a href="/fr/articles/la-base-de-mana/">B</a> <a href="/fr/articles/la-base-de-mana/#x">C</a>', page())

    def test_apercu(self):
        racine = "https://atelier-mtg.com/fr/"
        lire = lambda u, f="index.html": self.lire(*u[len(racine):].split("/"), f)       # noqa: E731
        # pas encore enregistré : la page telle qu'elle sera publiée, à une adresse secrète, non indexée, rien en base
        corps = {"titre": "Terrains", "contenu": '<p>Texte</p><div class="bloc" data-bloc="gabarit"></div>'}
        r = self.c.post("/articles/apercu", json=corps, headers=self.h)
        self.assertEqual(r.status_code, 200, r.json)
        url = r.json["url"]
        self.assertRegex(url, r"^https://atelier-mtg\.com/fr/articles/apercu/nouveau-[0-9a-f]{24}/$")
        page = lire(url)
        self.assertIn('<meta name="robots" content="noindex, nofollow">', page)
        self.assertIn('<span class="bo-etat art-apercu">Aperçu</span>', page)
        self.assertNotIn("pour-redacteur", page)
        self.assertIn('<div class="bloc" data-bloc="gabarit"></div>', page)
        self.assertIn('<link rel="canonical" href="https://atelier-mtg.com/fr/articles/terrains/">', page)
        self.assertNotIn("@@", page)
        self.assertIn('"page":"article"', lire(url, "donnees.js"))
        self.assertEqual(self.c.get("/articles", headers=self.h).json["articles"], [])
        self.assertFalse(os.path.exists(os.path.join(self.fr, "articles", "terrains")))
        # un brouillon : ce qui n'est pas enregistré se voit ; la même adresse d'un aperçu à l'autre
        a = self.poster(titre="Terrains").json["article"]
        u1 = self.c.post("/articles/apercu", json={**corps, "id": a["id"]}, headers=self.h).json["url"]
        u2 = self.c.post("/articles/apercu", json={**corps, "id": a["id"], "contenu": "<p>Nouveau texte</p>"}, headers=self.h).json["url"]
        self.assertEqual(u1, u2)
        self.assertNotEqual(u1, url)
        self.assertIn("Nouveau texte", lire(u2))
        self.assertEqual(self.c.get(f"/articles/{a['id']}", headers=self.h).json["article"]["contenu"], "<p>Bonjour</p>\n")
        # nettoyé comme à l'enregistrement ; réservé aux rédacteurs ; un titre est demandé
        r = self.c.post("/articles/apercu", json={**corps, "id": a["id"], "contenu": "<p>x</p><script>alert(1)</script>"}, headers=self.h)
        self.assertNotIn("alert(1)", lire(r.json["url"]))
        h2, _ = self.connecter("autre@exemple.fr")
        self.assertEqual(self.c.post("/articles/apercu", json=corps, headers=h2).status_code, 403)
        self.assertEqual(self.c.post("/articles/apercu", json={"contenu": "<p>x</p>"}, headers=self.h).status_code, 400)
        # les vieux aperçus partent ; supprimé, l'article emporte le sien
        vieux = os.path.join(self.fr, "articles", "apercu", "99-abc")
        os.makedirs(vieux)
        os.utime(vieux, (0, 0))
        self.c.post("/articles/apercu", json=corps, headers=self.h)
        self.assertFalse(os.path.exists(vieux))
        self.assertEqual(self.c.delete(f"/articles/{a['id']}", headers=self.h).status_code, 200)
        self.assertFalse(os.path.exists(os.path.join(self.fr, *u2[len(racine):].split("/"))))
        self.assertEqual(self.poster(adresse="apercu").status_code, 400)                    # réservée

    def test_refaire_pages(self):
        a = self.poster(etat="publie").json["article"]
        chemin = os.path.join(self.fr, "articles", a["adresse"], "index.html")
        with open(chemin, "w", encoding="utf-8") as f:
            f.write("ancienne interface")
        with open(os.path.join(self.fr, "index.html"), "w", encoding="utf-8") as f:              # l'accueil redéployé
            f.write('<main><section id="articles" class="ap-articles"></section></main>')
        serveur.refaire_pages(self.reglages)
        self.assertIn("<title>Brackets : ce qui change | Atelier MTG</title>", self.lire("articles", a["adresse"], "index.html"))
        self.assertIn("Actus et guides", self.lire("index.html"))


# --- combos MTGPics partagées : un faux MTGPics (mêmes morceaux de pages que le vrai) ----------------------------
FAUX_MTGPICS = {
    "Sol Ring": ("sr", "SR1", [("101", ["Sol Ring", "Dramatic Reversal", "Isochron Scepter"], "Infinite (Win)", None),
                               ("102", ["Sol Ring", "Basalt Monolith"], "Infinite", 12),
                               ("103", ["Sol Ring"], "Synergy", None)]),          # générique : « Sol Ring + un artefact »
    "Basalt Monolith": ("bm", "BM1", [("102", ["Sol Ring", "Basalt Monolith"], "Infinite", 12)]),
    "Llanowar Elves": ("le", "", []),
}
FAUX_LISTE = [                                                # toutes les combos (recherche sans carte), deux pages
    [("101", ["Sol Ring", "Dramatic Reversal", "Isochron Scepter"], "Infinite (Win)", None),
     ("102", ["Sol Ring", "Basalt Monolith"], "Infinite", 12)],
    [("104", ["Fire / Ice", "Sol Ring"], "Synergy", 3),       # une carte scindée, comme l'écrit MTGPics
     ("106", ["Sol Ring", "Basalt Monolith"], "Obsolete (Win)", 50)],   # cassée : ne part pas
]
FAUX_DERNIERES = [[("107", ["Llanowar Elves", "Sol Ring"], "Infinite"), ("102", ["Sol Ring", "Basalt Monolith"], "Infinite")],
                  [("101", ["Sol Ring", "Dramatic Reversal", "Isochron Scepter"], "Infinite")]]   # « Latest combos »


def faux_lignes(combos, derniers=False):
    """Des lignes de résultats de MTGPics ; derniers : celles de « Latest combos » (fiche en .php, sans Top 8)."""
    lignes = []
    for i, c in enumerate(combos):
        fiche = "showcombo.php" if derniers else "showcombo"
        top8 = "" if derniers else "<td>%s</td>" % (c[3] or "")
        cartes = " + ".join(f'<a href="card?ref=c{j}">{n}</a>' for j, n in enumerate(c[1]))
        cartes += " + any artifact" if c[0] == "103" else ""
        lignes.append(f'<tr id="r_{i}"><td><a href="{fiche}?ref={c[0]}">voir</a></td><td>{cartes}</td><td></td>{top8}'
                      f'<td>Cmd</td><td>{c[2]}</td></tr>')
    return "".join(lignes)


def faux_get(appels, casse=()):
    def get(chemin, donnees=None):
        appels.append(chemin)
        if chemin.startswith("/combos/results?rare_sel=&ordre=class&page_nb="):        # la liste complète
            n = int(re.search(r"page_nb=(\d+)", chemin).group(1))
            combos = FAUX_LISTE[n - 1] if n <= len(FAUX_LISTE) and f"liste{n}" not in casse else []
            return (f'<input name="page_nb" value="{n}"> / {len(FAUX_LISTE)} {sum(map(len, FAUX_LISTE))} combos found'
                    f'<table>{faux_lignes(combos)}</table>')
        if chemin.startswith("/combos/index?page_nb="):
            n = int(chemin.split("=")[1])
            return f"<table>{faux_lignes(FAUX_DERNIERES[n - 1] if n <= len(FAUX_DERNIERES) else [], True)}</table>"
        if chemin.startswith("/combos/showcombo?ref="):
            return '<td width=20% align=center class=S14><img src=/graph/manas_cc/lG.png> Infinite (Win)</td>'
        if chemin.startswith("/combos/submit_search?n="):          # la recherche de la page des combos : ref des combos
            n = urllib.parse.unquote_plus(chemin.split("=", 1)[1], encoding="cp1252")
            if n in casse:
                raise ValueError("page inattendue")
            return "".join(f'<tr><td><a href=/card?ref={v[1]} id=c_t_{v[1]}>{html.escape(nom)}</a></td></tr>'
                           for nom, v in FAUX_MTGPICS.items() if v[1] and n.lower() in nom.lower())
        if chemin.startswith("/results.php"):
            nom = urllib.parse.unquote_plus(donnees.decode().split("=", 1)[1], encoding="cp1252")
            if nom in casse:
                raise ValueError("page inattendue")
            x = FAUX_MTGPICS.get(nom)
            return f'<script>location.href="card?ref={x[0]}"</script>' if x else "<p>No card found</p>"
        if chemin.startswith("/card?ref="):
            x = next(v for v in FAUX_MTGPICS.values() if v[0] == chemin.split("=")[1])
            return f'<a href="combos/results?card_to_search[{x[1]}]=x">See all combos</a>' if x[1] else "<p>fiche</p>"
        x = next(v for v in FAUX_MTGPICS.values() if v[1] and f"[{v[1]}]" in chemin)
        return f'<input name="page_nb" value="1"> / 1 {len(x[2])} combos found<table>{faux_lignes(x[2])}</table>'
    return get


class EssaisMtgpics(unittest.TestCase):
    setUp, tearDown, code, connecter, ecrire = Essais.setUp, Essais.tearDown, Essais.code, Essais.connecter, Essais.ecrire

    def lire_mtgpics(self, appels=None, casse=(), liste=False):
        import combos_mtgpics as cm
        appels = [] if appels is None else appels
        journal = []
        avant = cm._get, cm.PAUSE
        cm._get, cm.PAUSE = faux_get(appels, casse), 0
        try:
            n = cm.lire(serveur.Base(self.reglages["base"]), os.path.join(self.dossier, "mtgpics_etat.json"), secondes=60,
                        journal=journal.append, liste=liste)
        finally:
            cm._get, cm.PAUSE = avant
        return n, journal

    def etat_mtgpics(self, **changer):
        chemin = os.path.join(self.dossier, "mtgpics_etat.json")
        with open(chemin, encoding="utf-8") as f:
            e = json.load(f)
        if changer:
            with open(chemin, "w", encoding="utf-8") as f:
                json.dump({**e, **changer}, f)
        return e

    def test_liste_complete(self):
        import combos_mtgpics as cm
        h, _ = self.connecter()
        self.demander(h, ["Sol Ring"])
        appels = []
        n, journal = self.lire_mtgpics(appels, liste=True)
        self.assertEqual(n, 1)
        self.assertEqual(appels[0], "/combos/submit_search?n=Sol+Ring")          # les cartes d'abord
        self.assertEqual(appels[2:], [cm.LISTE.format(1), cm.LISTE.format(2)])     # puis toute la liste
        self.assertIn("liste des combos lue en entier : 4 combos, 2 pages", journal)
        e = self.etat_mtgpics()
        self.assertTrue(e["complete"] and e["nouveautes"] and not e["liste"])
        self.assertEqual(e["seuil"], 106)
        self.assertEqual(self.lire_mtgpics(liste=True), (0, []))                  # rien à faire avant un mois
        # une carte pas encore lue : ses combos tout de suite, celles de la base ; sa lecture vient ensuite
        r = self.demander(h, ["Fire // Ice"], voir="Fire // Ice")
        self.assertEqual(r["cartes"]["Fire // Ice"], {"ref": "", "total": 1, "combos": ["104"], "pages": 1, "lues": 1,
                                                      "date": e["complete"], "base": True})
        self.assertEqual(r["combos"]["104"]["cartes"], ["Fire // Ice", "Sol Ring"])    # le nom des decks
        self.assertEqual(self.file()["Fire // Ice"], (0, 2))
        appels = []
        self.lire_mtgpics(appels, liste=True)
        self.assertTrue(appels[0].startswith("/combos/submit_search?n=Fire"))
        self.assertIsNone(self.demander(h, ["Fire // Ice"])["cartes"]["Fire // Ice"]["ref"])     # lue : introuvable
        # la liste a mal fini (une page qui ne se lit plus) : la base reste comme avant, réessai le lendemain
        self.etat_mtgpics(complete=0, liste_fin=0)
        _, journal = self.lire_mtgpics(casse={"liste2"}, liste=True)              # la page 2 ne se lit plus
        self.assertIn("liste des combos : 2 lues sur 4, arrêtée page 2 ; réessai demain", journal)
        self.assertEqual(self.etat_mtgpics()["complete"], 0)
        self.assertEqual(self.lire_mtgpics(liste=True), (0, []))

    def test_les_plus_fortes(self):
        import combos_mtgpics as cm
        h, _ = self.connecter()
        self.lire_mtgpics(liste=True)
        avant = cm.MAX_PAR_CARTE
        cm.MAX_PAR_CARTE = 1
        try:
            r = self.demander(h, ["Sol Ring"])
            self.assertEqual(list(r["combos"]), ["101"])                          # la plus forte : une victoire
            self.assertEqual(r["cartes"]["Sol Ring"]["combos"], ["101"])
            self.assertEqual(r["cartes"]["Sol Ring"]["total"], 4)
            r = self.demander(h, ["Sol Ring", "Basalt Monolith"])                  # et toutes celles faites de ces cartes
            self.assertEqual(sorted(r["combos"]), ["101", "102"])
            r = self.demander(h, ["Sol Ring", "Basalt Monolith"], complet=False)
            self.assertEqual(sorted(r["combos"]), ["102"])                         # pas la 106, cassée
        finally:
            cm.MAX_PAR_CARTE = avant

    def test_nouveautes(self):
        h, _ = self.connecter()
        self.lire_mtgpics(liste=True)
        self.etat_mtgpics(nouveautes=0)
        appels = []
        _, journal = self.lire_mtgpics(appels, liste=True)
        self.assertEqual(appels, ["/combos/index?page_nb=1", "/combos/showcombo?ref=107", "/combos/index?page_nb=2"])
        self.assertIn("1 nouvelle combo", journal)
        self.assertEqual(self.etat_mtgpics()["seuil"], 107)
        r = self.demander(h, ["Llanowar Elves"])
        self.assertEqual(r["combos"]["107"]["classe"], "Infinite (Win)")         # la classe de sa fiche
        self.assertEqual(r["combos"]["107"]["cartes"], ["Llanowar Elves", "Sol Ring"])
        self.assertEqual(self.lire_mtgpics(liste=True)[1], [])                     # une fois par jour

    def demander(self, h, cartes, **x):
        r = self.c.post("/mtgpics", json=dict(cartes=cartes, **x), headers=h)
        self.assertEqual(r.status_code, 200, r.json)
        return r.json

    def file(self):
        with serveur.Base(self.reglages["base"]).session() as s:
            return {n: (lu, p) for n, lu, p in s.tous("SELECT nom, lu, priorite FROM mtgpics_cartes")}

    def test_deck_ecrit_puis_lu(self):
        h, _ = self.connecter()
        liste = ("1x Kels, Fight Fixer [Commander]\n1x Sol Ring [Ramp]\n1x Basalt Monolith (cmm) 410 [Ramp]\n"
                 "8x Island\n1x Snow-Covered Swamp\n1x Llanowar Elves [Maybeboard]\n")
        self.ecrire(h, [{"chemin": "Deck Kels/archidekt.txt", "contenu": liste, "base": None},
                        {"chemin": "Deck Kels/historique/ancienne.txt", "contenu": "1x Dark Ritual\n", "base": None}])
        self.assertEqual(set(self.file()), {"Kels, Fight Fixer", "Sol Ring", "Basalt Monolith"})   # ni base, ni Maybeboard
        deck = ["Kels, Fight Fixer", "Sol Ring", "Basalt Monolith"]
        r = self.demander(h, deck, complet=False)
        self.assertEqual(r, {"cartes": {n: None for n in deck}, "combos": {}})     # pas encore lues
        n, journal = self.lire_mtgpics()
        self.assertEqual((n, journal), (3, []))
        self.assertEqual(self.lire_mtgpics()[0], 0)                                # rien de plus à lire
        r = self.demander(h, deck, complet=False)
        self.assertEqual(list(r["combos"]), ["102"])                              # toutes ses cartes dans le deck
        self.assertEqual(r["combos"]["102"]["top8"], 12)
        self.assertIsNone(r["cartes"]["Kels, Fight Fixer"]["ref"])               # introuvable sur MTGPics
        self.assertEqual(r["cartes"]["Sol Ring"]["combos"], ["101", "102", "103"])
        self.assertTrue(r["cartes"]["Sol Ring"]["date"])
        r = self.demander(h, ["Sol Ring"])
        self.assertEqual(sorted(r["combos"]), ["101", "102"])                     # la générique ne part pas
        r = self.demander(h, ["Basalt Monolith"])                                 # 101 lue en cherchant Sol Ring
        self.assertEqual(sorted(r["combos"]), ["102"])

    def test_voir_passe_devant_et_relecture(self):
        import combos_mtgpics as cm
        h, _ = self.connecter()
        self.demander(h, ["Sol Ring", "Basalt Monolith"])
        self.demander(h, ["Llanowar Elves"], voir="Llanowar Elves")
        self.assertEqual(self.file()["Llanowar Elves"][1], 2)
        b = serveur.Base(self.reglages["base"])
        t = int(cm.time.time())
        with b.session() as s:
            self.assertEqual(cm.prochaine(s, t), "Llanowar Elves")
        appels = []
        self.lire_mtgpics(appels)
        self.assertEqual(appels[:2], ["/combos/submit_search?n=Llanowar+Elves", "/results.php?zbob=1"])   # sans combo : la fiche
        with b.session() as s:                                                    # lue il y a 31 jours
            s.faire("UPDATE mtgpics_cartes SET lu = ?, cite = ?", t - 31 * 86400, t - 40 * 86400)
            self.assertIsNone(cm.prochaine(s, t))                                 # personne ne l'a citée depuis : pas relue
        self.demander(h, ["Sol Ring"])                                            # citée : relue
        with b.session() as s:
            self.assertEqual(cm.prochaine(s, t), "Sol Ring")
        self.demander(h, ["Basalt Monolith"], voir="Basalt Monolith")
        with b.session() as s:
            self.assertEqual(cm.prochaine(s, t), "Basalt Monolith")

    def test_reference_rapide(self):
        import combos_mtgpics as cm
        appels = []
        self.demander(self.connecter()[0], ["Sol Ring"])
        self.lire_mtgpics(appels)
        self.assertEqual(appels[0], "/combos/submit_search?n=Sol+Ring")           # ni la recherche du site, ni la fiche
        self.assertTrue(appels[1].startswith("/combos/results?") and "[SR1]" in appels[1])
        self.assertEqual(len(appels), 2)
        page = ("<a href=/card?ref=apo128 id=c_t_apo128>Fire / Ice</a><a href=/card?ref=xln090 id=c_t_xln090>"
                "Arguel&#039;s Blood Fast</a><a href=/card?ref=drs091 id=c_t_drs091>Aether Vial</a>"
                "<a href=/card?ref=eld039 id=c_t_eld039>Brazen Borrower</a><a href=/card?ref=x1 id=c_t_x1>Opt Out</a>")
        avant = cm._get, cm.PAUSE
        vus = []
        cm._get, cm.PAUSE = (lambda chemin, donnees=None: vus.append(chemin) or page), 0
        try:
            self.assertEqual(cm._ref_rapide("Fire // Ice"), "apo128")
            self.assertEqual(cm._ref_rapide("Arguel's Blood Fast // Temple of Aclazotz"), "xln090")
            self.assertIn("n=Arguel%25s+Blood+Fast", vus[-1])                     # l'apostrophe : « % »
            self.assertEqual(cm._ref_rapide("Æther Vial"), "drs091")
            self.assertEqual(cm._ref_rapide("Brazen Borrower // Petty Theft"), "eld039")
            self.assertIsNone(cm._ref_rapide("Opt"))                              # pas le nom exact
            n = len(vus)
            self.assertIsNone(cm._ref_rapide("Ow"))                               # trop court : pas demandé
            self.assertEqual(len(vus), n)
        finally:
            cm._get, cm.PAUSE = avant

    @unittest.skipUnless(sys.platform != "win32", "verrou fcntl : Linux (o2switch)")
    def test_lecture_tout_de_suite(self):
        import combos_mtgpics as cm
        self.app = serveur.creer({**self.reglages, "mtgpics_lecture": True, "mtgpics_dossier": self.dossier})
        self.c = self.app.test_client()
        h, _ = self.connecter()
        fils, lancer = [], cm.lancer
        avant = cm._get, cm.PAUSE, cm.lancer
        cm._get, cm.PAUSE, cm._lancee[0] = faux_get([]), 0, 0
        cm.lancer = lambda *a: fils.append(lancer(*a)) or fils[-1]
        try:
            self.assertIsNone(self.demander(h, ["Sol Ring"], voir="Sol Ring")["cartes"]["Sol Ring"])
            self.assertTrue(fils and fils[0])
            fils[0].join(10)
            self.assertEqual(self.demander(h, ["Sol Ring"])["cartes"]["Sol Ring"]["combos"], ["101", "102", "103"])
            self.assertIn("1 carte lue (à la demande)", open(os.path.join(self.dossier, "mtgpics.log"), encoding="utf-8").read())
            self.demander(h, ["Basalt Monolith"])                                  # moins de 5 s après : pas relancée
            self.assertIsNone(fils[-1])
        finally:
            cm._get, cm.PAUSE, cm.lancer = avant

    def test_limites(self):
        import combos_mtgpics as cm
        h, _ = self.connecter()
        avant = cm.NOUVELLES_PAR_JOUR
        cm.NOUVELLES_PAR_JOUR = 2
        try:
            self.demander(h, ["A", "B", "C"])
            self.assertEqual(set(self.file()), {"A", "B"})
            self.demander(h, ["C"])
            self.assertEqual(set(self.file()), {"A", "B"})                        # la limite du jour est atteinte
        finally:
            cm.NOUVELLES_PAR_JOUR = avant
        self.assertEqual(self.c.post("/mtgpics", json={"cartes": "Sol Ring"}, headers=h).status_code, 400)
        self.assertEqual(self.c.post("/mtgpics", json={"cartes": ["x"] * 1001}, headers=h).status_code, 400)
        self.assertEqual(self.c.post("/mtgpics", json={"cartes": ["Sol Ring"]}).status_code, 401)
        self.demander(h, ["", " Sol Ring", "x" * 151, "a\nb"])                     # noms impossibles : ignorés
        self.assertEqual(set(self.file()), {"A", "B"})
        r = self.c.delete("/compte", json={"email": "joueur@exemple.fr"}, headers=h)
        self.assertEqual(r.status_code, 200)
        with serveur.Base(self.reglages["base"]).session() as s:                    # les cartes restent, sans le compte
            self.assertEqual([tuple(x) for x in s.tous("SELECT DISTINCT par FROM mtgpics_cartes")], [(None,)])

    def test_erreurs(self):
        import combos_mtgpics as cm
        import urllib.error
        h, _ = self.connecter()
        self.demander(h, ["Sol Ring", "Basalt Monolith"])
        avant = cm._get

        def panne(chemin, donnees=None):
            raise urllib.error.URLError("pas de réseau")
        cm._get = panne
        try:
            journal = []
            etat = os.path.join(self.dossier, "mtgpics_etat.json")
            self.assertEqual(cm.lire(serveur.Base(self.reglages["base"]), etat, journal=journal.append), 0)
            self.assertIn("pause", journal[0])
            cm._get = avant
            self.assertEqual(self.lire_mtgpics()[0], 0)                            # un quart d'heure sans rien demander
            os.remove(etat)
        finally:
            cm._get = avant
        for i in range(3):                                                         # une page illisible, trois fois
            n, journal = self.lire_mtgpics(casse={"Basalt Monolith"})
            self.assertEqual(n, 1 if i == 0 else 0)
            self.assertIn("Basalt Monolith : ValueError", journal[0])
        r = self.demander(h, ["Basalt Monolith"])
        self.assertTrue(r["cartes"]["Basalt Monolith"]["erreur"])                 # mise de côté : relue dans 30 jours
        self.assertEqual(self.lire_mtgpics()[0], 0)

    def test_semer_et_importer(self):
        import combos_mtgpics as cm
        h, _ = self.connecter()
        h2, _ = self.connecter("autre@exemple.fr")
        self.ecrire(h, [{"chemin": "Deck A/archidekt.txt", "contenu": "1x Sol Ring\n", "base": None}])
        self.ecrire(h2, [{"chemin": "Deck B/archidekt.txt", "contenu": "1 Basalt Monolith\n1 Sol Ring\n", "base": None}])
        b = serveur.Base(self.reglages["base"])
        with b.session() as s:
            s.faire("DELETE FROM mtgpics_cartes")
        self.assertEqual(cm.semer(b), 2)
        p = os.path.join(self.dossier, "mtgpics.json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump({"cartes": {"Sol Ring": {"ref": "SR1", "date": 1765000000, "total": 1, "combos": ["102"], "pages": 1, "lues": 1}},
                       "combos": {"102": {"id": "102", "cartes": ["Sol Ring", "Basalt Monolith"], "generique": False,
                                          "formats": "Cmd", "top8": 12, "classe": "Infinite"}}}, f)
        self.assertEqual(cm.importer(b, p), 1)
        r = self.demander(h, ["Basalt Monolith", "Sol Ring"], complet=False)
        self.assertEqual(list(r["combos"]), ["102"])
        self.assertIsNone(r["cartes"]["Basalt Monolith"])
        self.assertEqual(r["cartes"]["Sol Ring"]["date"], 1765000000)


class EssaisOriginalite(unittest.TestCase):
    """L'outil « Originalité d'un deck » (originalite.py) : sans réseau, les decks d'Archidekt déjà lus."""
    def setUp(self):
        import cartes
        import originalite
        import time
        self.o = originalite
        self.dossier = tempfile.mkdtemp()
        d = lambda n, t, o="": dict(n=n, t=t, o=o, pr=[])
        base = dict(date="2026-12-30", editions={}, cartes=[
            d("Ormos, Archive Keeper", "Legendary Creature — Sphinx"), d("Island", "Basic Land — Island"),
            d("Sol Ring", "Artifact", "{T}: Add {C}{C}."), d("Arcane Signet", "Artifact", "{T}: Add one mana of any color in your commander's color identity."),
            d("Skullclamp", "Artifact — Equipment", "Equipped creature gets +1/-1. Equip {1}"),
            d("Smothering Tithe", "Enchantment", "Whenever an opponent draws a card, that player may pay {2}. If the player doesn't, you create a Treasure token. (It's an artifact with \"{T}, Sacrifice this artifact: Add one mana of any color.\")"),
            d("Sea Gate Restoration // Sea Gate, Reborn", "Sorcery // Land")] + [d(f"Carte {i}", "Instant") for i in range(40)])
        self.cartes_sqlite = os.path.join(self.dossier, "cartes.sqlite")
        cartes.construire(base, self.cartes_sqlite)
        autres = lambda r: [f"Carte {i}" for i in r] + ["Sol Ring", "Island", "Smothering Tithe"]
        decks = [dict(id=1, nom="Proche", auteur="a", maj="2026-12-01", cmd=["Ormos, Archive Keeper"], cartes=autres(range(0, 16))),
                 dict(id=2, nom="Loin", auteur="b@exemple.fr", maj="2026-12-02", cmd=["Ormos, Archive Keeper"], cartes=autres(range(30, 40))),
                 dict(id=3, nom="Le sien", auteur="c", maj="2026-12-03", cmd=["Ormos, Archive Keeper"],
                      cartes=autres(range(0, 20)) + ["Skullclamp"])]
        os.makedirs(os.path.join(self.dossier, "archidekt"))
        with open(os.path.join(self.dossier, "archidekt", "ormos-archive-keeper.json"), "w", encoding="utf-8") as f:
            json.dump(dict(commandant="Ormos, Archive Keeper", total=455, lu=int(time.time()), date="2026-12-30", decks=decks), f)
        reglages = dict(base="sqlite:///" + os.path.join(self.dossier, "essai.db"), poivre="p", origines=[APPLI],
                        courriel={"mode": "memoire"}, mtgpics_lecture=False, mtgpics_dossier=self.dossier,
                        archidekt_dossier=os.path.join(self.dossier, "archidekt"), cartes_sqlite=self.cartes_sqlite)
        self.c = serveur.creer(reglages).test_client()

    def tearDown(self):
        shutil.rmtree(self.dossier, ignore_errors=True)

    def test_natures(self):
        n = self.o.nature
        self.assertEqual(n(dict(type="Basic Land — Island")), "terrain")
        self.assertEqual(n(dict(type="Artifact", texte="{T}: Add {C}{C}.")), "caillou")
        self.assertEqual(n(dict(type="Artifact — Equipment", texte="Equip {1}")), "")
        self.assertEqual(n(dict(type="Artifact Creature — Golem", texte="{T}: Add {C}.")), "")       # pas un caillou
        self.assertEqual(n(dict(type="Artifact", texte="Create a Treasure token. (It's an artifact with \"{T}, Sacrifice "
                                                        "this artifact: Add one mana of any color.\")")), "")
        self.assertEqual(n(dict(type="Sorcery // Land")), "")                                     # un sort // terrain

    def test_comparaison(self):
        cartes = [f"Carte {i}" for i in range(20)] + ["Island"] * 10 + ["Sol Ring", "Arcane Signet", "Skullclamp",
                                                                          "Sea Gate Restoration // Sea Gate, Reborn"]
        r = self.c.post("/originalite", json={"cartes": cartes, "commandants": ["Ormos, Archive Keeper"]})
        self.assertEqual(r.status_code, 200, r.json)
        j = r.json
        self.assertEqual((j["terrains"], j["cailloux"], j["comparees"], j["decks"], j["total"]), (10, 2, 22, 2, 455))
        # « Le sien » joue 21 des 22 cartes, et rien d'autre : mis de côté ; « Proche » en joue 16, « Loin » aucune
        self.assertEqual(j["identiques"], 1)
        self.assertEqual([p["nom"] for p in j["proches"]], ["Proche", "Loin"])
        self.assertEqual((j["proches"][0]["communes"], j["proches"][0]["ressemblance"]), (16, 73))
        self.assertEqual((j["moyenne"], j["originalite"], j["rang"]), (36, 64, None))      # trop peu de decks pour un rang
        self.assertEqual(j["courantes"][0], ["Carte 0", 50])
        self.assertEqual(j["nb_uniques"], 6)                    # Carte 16 à 19, Skullclamp, Sea Gate Restoration
        self.assertEqual(len(j["uniques"]), 6)                  # toutes montrées
        self.assertEqual(j["apercus"], {})                      # la base d'essai n'a pas d'images
        self.assertEqual(j["proches"][0]["url"], "https://archidekt.com/decks/1")
        self.assertEqual([p["auteur"] for p in j["proches"]], ["a", ""])                  # pas d'adresse e-mail montrée

    def test_rang(self):
        # 12 decks : 6 copies d'un même noyau (peu originaux entre eux), 6 decks tous différents ; la liste, à part
        noyau = [f"Carte {i}" for i in range(20)]
        decks = [dict(id=i, nom=str(i), auteur="", maj="", cmd=["X"], cartes=noyau[:16] + [f"Seule {i}-{k}" for k in range(4)])
                 for i in range(6)]
        decks += [dict(id=10 + i, nom=str(i), auteur="", maj="", cmd=["X"], cartes=[f"Autre {i}-{k}" for k in range(20)])
                  for i in range(6)]
        fiche = lambda noms: {n: dict(image="https://atelier-mtg.com/img/" + n, fr="Fr " + n, prix=1) for n in noms if n.startswith("Neuve")}
        r = self.o.comparer([f"Neuve {k}" for k in range(20)], ["X"], dict(decks=decks), fiche)
        self.assertEqual(len(r["apercus"]), 20)                     # les cartes montrées, pour le survol
        self.assertEqual(r["apercus"]["Neuve 3"]["fr"], "Fr Neuve 3")
        self.assertEqual((r["originalite"], r["rang"]), (100, 75))   # plus original que les 6 copies, autant que les 6 autres
        self.assertEqual(r["autres"], 82)                             # les copies à 64%, les autres à 100%
        r = self.o.comparer(noyau, ["X"], dict(decks=decks), fiche)
        self.assertEqual(r["rang"], 0)
        # toujours DECKS decks au plus, même si le cache en a plus
        r = self.o.comparer(noyau, ["X"], dict(decks=decks * 4), fiche)
        self.assertEqual(r["decks"], self.o.DECKS)

    def test_refus(self):
        self.assertEqual(self.c.post("/originalite", json={"cartes": ["Carte 1"], "commandants": []}).status_code, 400)
        r = self.c.post("/originalite", json={"cartes": ["Carte 1"] * 3, "commandants": ["Ormos, Archive Keeper"]})
        self.assertIn("erreur", r.json)                     # trop peu de cartes comparées


if __name__ == "__main__":
    unittest.main(verbosity=1)
