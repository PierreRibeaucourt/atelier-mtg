"""Les images de partage (og:image, 1200 × 630) des pages des outils du site : /fr/outils/, chaque outil
(site_atelier.py › OUTILS) et la recherche avancée. Dans le style des images à la une des articles
(image_partage.image_outil) : l'illustration d'une carte en fond, trois cartes en français en éventail (leur
impression française la plus récente au cadre ordinaire, cherchée chez Scryfall).

    python outils/images_outils.py              écrit les images dans « Partage Atelier/a-propos/ »
    python outils/images_outils.py --envoyer    puis les publie avec les captures de la page d'accueil (dépôt decks)

Le site les copie à sa construction, comme les captures (site_atelier.py › captures) : publiez-les AVANT d'envoyer un
site qui en nomme une nouvelle, sinon sa construction échoue.
"""
import base64
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(ICI, "atelier"), ICI]
import image_partage  # noqa: E402
import partage  # noqa: E402

DEPOT_CAPTURES = "PierreRibeaucourt/decks"          # publié sur https://pierreribeaucourt.github.io/decks/ (SOURCE_CAPTURES)
# nom du fichier (site_atelier.py › image_outil) : (titre, sous-titre, trois cartes, la carte de l'illustration du fond)
IMAGES = {
    "outils": ("Outils Commander", "Gratuits, sans compte",
               ["Korvold, Fae-Cursed King", "Sol Ring", "Command Tower"], "Command Tower"),
    "outil-trouver-mon-commandant": ("Trouver mon commandant", "Selon vos couleurs et votre style",
                                     ["Atraxa, Praetors' Voice", "Korvold, Fae-Cursed King", "Edgar Markov"],
                                     "Korvold, Fae-Cursed King"),
    "outil-gabarit-100-cartes": ("Gabarit des 100 cartes", "Terrains, ramp, pioche, réponses",
                                 ["Cultivate", "Sol Ring", "Swords to Plowshares"], "Cultivate"),
    "outil-familles-de-terrains": ("Familles de terrains", "Dans vos couleurs, avec leur prix",
                                   ["Overgrown Tomb", "Ziatora's Proving Ground", "Blood Crypt"], "Ziatora's Proving Ground"),
    "outil-analyse-de-deck": ("Analyse d'une liste", "Rôles, Game Changers, prix",
                              ["Arcane Signet", "Rhystic Study", "Beast Within"], "Rhystic Study"),
    "outil-bracket-de-deck": ("Bracket d'un deck", "Son bracket, et pourquoi",
                              ["Smothering Tithe", "Demonic Tutor", "Cyclonic Rift"], "Demonic Tutor"),
    "outil-terrains-de-deck": ("Terrains d'un deck", "Les terrains à mettre ou à changer",
                               ["Exotic Orchard", "Command Tower", "Reflecting Pool"], "Reflecting Pool"),
    "outil-recherche": ("Recherche avancée", "Tous les critères, avec les prix",
                        ["Lightning Bolt", "Counterspell", "Llanowar Elves"], "Counterspell"),
}


def impression_fr(nom):
    """Les images (large, art_crop) de l'impression française la plus récente au cadre ordinaire : ni promo, ni
    Universes Beyond, ni bordure spéciale ou illustration étendue."""
    q = urllib.parse.quote(f'!"{nom}" lang:fr game:paper')
    req = urllib.request.Request(f"https://api.scryfall.com/cards/search?q={q}&unique=prints&order=released&dir=desc",
                                 headers={"User-Agent": "atelier-mtg", "Accept": "application/json"})
    time.sleep(0.2)                                    # Scryfall : moins de 10 requêtes par seconde
    with urllib.request.urlopen(req, timeout=30) as r:
        for c in json.load(r)["data"]:
            effets = set(c.get("frame_effects") or []) - {"legendary", "inverted"}
            if (c.get("image_uris") and not c.get("promo") and c.get("border_color") == "black" and not c.get("full_art")
                    and not effets and "universesbeyond" not in (c.get("promo_types") or []) and c.get("security_stamp") != "triangle"):
                return c["image_uris"]["large"], c["image_uris"]["art_crop"]
    sys.exit(f"Pas d'impression française ordinaire pour {nom}.")


def fabriquer():
    """Écrit les images ; renvoie leurs chemins."""
    import site_atelier
    attendues = set(site_atelier.images_outils())
    if attendues != {n + ".jpg" for n in IMAGES}:
        sys.exit(f"IMAGES ne suit pas site_atelier.py › images_outils() : {sorted(attendues ^ {n + '.jpg' for n in IMAGES})}")
    dossier = os.path.join(partage.DOSSIER, partage.A_PROPOS)
    os.makedirs(dossier, exist_ok=True)
    faits, vues = [], {}
    for nom, (titre, sous_titre, cartes, art) in IMAGES.items():
        for n in (*cartes, art):
            if n not in vues:
                vues[n] = impression_fr(n)
        chemin = os.path.join(dossier, nom + ".jpg")
        image_partage.image_outil(chemin, titre, sous_titre, [vues[n][0] for n in cartes], vues[art][1])
        print(f"{chemin} ({os.path.getsize(chemin) // 1024} Ko)")
        faits.append(chemin)
    return faits


def _gh(methode, chemin, corps=None):
    r = subprocess.run(["gh", "api", "-X", methode, f"repos/{DEPOT_CAPTURES}/{chemin}"] + (["--input", "-"] if corps else []),
                       input=json.dumps(corps) if corps else None, capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        sys.exit(f"gh api {chemin} : {r.stderr.strip() or r.stdout.strip()}")
    return json.loads(r.stdout)


def envoyer(chemins):
    """Un seul commit sur le dépôt des captures (rien si elles n'ont pas changé), avec l'identité git de ce dépôt."""
    tete = _gh("GET", "git/ref/heads/main")["object"]["sha"]
    arbre = _gh("GET", f"git/commits/{tete}")["tree"]["sha"]
    entrees = []
    for c in chemins:
        with open(c, "rb") as f:
            blob = _gh("POST", "git/blobs", dict(content=base64.b64encode(f.read()).decode(), encoding="base64"))["sha"]
        entrees.append(dict(path=f"{partage.A_PROPOS}/{os.path.basename(c)}", mode="100644", type="blob", sha=blob))
    nouvel = _gh("POST", "git/trees", dict(base_tree=arbre, tree=entrees))["sha"]
    if nouvel == arbre:
        print("Rien de nouveau à publier.")
        return
    git = lambda *a: subprocess.run(["git", "-C", ICI, "config", *a], capture_output=True, text=True).stdout.strip()  # noqa: E731
    auteur = dict(name=git("user.name"), email=git("user.email"))
    commit = _gh("POST", "git/commits", dict(message="Images de partage des outils du site", tree=nouvel, parents=[tete],
                                             author=auteur, committer=auteur))["sha"]
    _gh("PATCH", "git/refs/heads/main", dict(sha=commit))
    print(f"Publiées ({commit[:7]}) : https://pierreribeaucourt.github.io/decks/{partage.A_PROPOS}/ dans une minute ou deux.")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    images = fabriquer()
    if "--envoyer" in sys.argv:
        envoyer(images)
