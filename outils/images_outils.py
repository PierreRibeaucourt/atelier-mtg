"""Les images de partage (og:image, 1200 × 630) des pages des outils du site : /fr/outils/, chaque outil
(site_atelier.py › OUTILS) et la recherche avancée. Dans le style d'atelier.jpg (image_partage.image_outil) : le nom de
l'outil à gauche, une vraie capture de l'outil, avec un résultat, à droite.

Les captures sont dans « Partage Atelier/captures-outils/ » (pas dans le dépôt) : la page de l'outil sur le site, à
l'ordinateur (fenêtre de 1280 px, écran ×2), un résultat affiché, recadrée sur le bloc de l'outil. Pour en refaire une,
la remplacer par une capture du même genre, puis relancer.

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

from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(ICI, "atelier"), ICI]
import image_partage  # noqa: E402
import partage  # noqa: E402

DEPOT_CAPTURES = "PierreRibeaucourt/decks"          # publié sur https://pierreribeaucourt.github.io/decks/ (SOURCE_CAPTURES)
CAPTURES = os.path.join(partage.DOSSIER, "captures-outils")
# nom du fichier (site_atelier.py › image_outil) : (titre, phrase, pastilles, captures [(fichier, x, y, largeur)], du
# fond vers l'avant ; le texte s'arrête à x = 576, une capture peut sortir de l'image à droite et en bas)
IMAGES = {
    "outils": ("Outils Commander", "Pour choisir, construire et vérifier son deck",
               ["Commandant", "Gabarit", "Terrains", "Analyse", "Bracket", "Recherche"],
               [("familles", 800, 36, 560), ("analyse", 640, 230, 600)]),
    "outil-trouver-mon-commandant": ("Trouver mon commandant", "Selon vos couleurs et votre style de jeu",
                                     ["Couleurs", "Style de jeu", "Prix", "Popularité"], [("commandant", 640, 70, 640)]),
    "outil-comparateur-de-precons": ("Comparer les précons", "Tous les decks préconstruits Commander",
                                     ["Prix du jour", "Bracket", "Régularité"], [("precons", 640, 70, 640)]),
    "outil-gabarit-100-cartes": ("Gabarit des 100 cartes", "Les 100 cartes, rôle par rôle",
                                 ["Terrains", "Ramp", "Pioche", "Réponses"], [("gabarit", 640, 90, 640)]),
    "outil-familles-de-terrains": ("Familles de terrains", "Les terrains de vos couleurs, avec leur prix",
                                   ["Du meilleur au moins bon", "Prix max"], [("familles", 640, 70, 640)]),
    "outil-analyse-de-deck": ("Analyse d'une liste", "Collez votre deck : il est passé au crible",
                              ["Rôles", "Game Changers", "Prix"], [("analyse", 640, 70, 640)]),
    "outil-bracket-de-deck": ("Bracket d'un deck", "Son bracket minimum, et pourquoi",
                              ["Game Changers", "Combos", "Mana rapide"], [("bracket", 620, 70, 580)]),
    "outil-terrains-de-deck": ("Terrains d'un deck", "Les terrains à mettre ou à changer",
                               ["Votre budget", "Échanges", "Base de mana"], [("terrains", 640, 70, 640)]),
    "outil-originalite-de-deck": ("Originalité d'un deck", "Votre deck comparé aux decks du même commandant",
                                  ["Archidekt", "Sans les terrains", "Decks proches"], [("originalite", 640, 70, 640)]),
    "outil-recherche": ("Recherche avancée", "Toutes les cartes Magic, avec leur prix",
                        ["Couleurs", "Fonctions", "Formats", "Prix"], [("recherche", 640, 70, 640)]),
}


def fabriquer():
    """Écrit les images ; renvoie leurs chemins."""
    import site_atelier
    attendues = set(site_atelier.images_outils())
    if attendues != {n + ".jpg" for n in IMAGES}:
        sys.exit(f"IMAGES ne suit pas site_atelier.py › images_outils() : {sorted(attendues ^ {n + '.jpg' for n in IMAGES})}")
    manquent = sorted({c for *_, ecrans in IMAGES.values() for c, *_ in ecrans
                       if not os.path.exists(os.path.join(CAPTURES, c + ".png"))})
    if manquent:
        sys.exit(f"Captures introuvables dans {CAPTURES} : {', '.join(m + '.png' for m in manquent)}")
    dossier = os.path.join(partage.DOSSIER, partage.A_PROPOS)
    os.makedirs(dossier, exist_ok=True)
    faits = []
    for nom, (titre, phrase, puces, ecrans) in IMAGES.items():
        chemin = os.path.join(dossier, nom + ".jpg")
        image_partage.image_outil(chemin, titre, phrase, puces,
                                  [(Image.open(os.path.join(CAPTURES, c + ".png")), x, y, larg) for c, x, y, larg in ecrans],
                                  "Outils Commander" if nom == "outils" else "Outil Commander")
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
