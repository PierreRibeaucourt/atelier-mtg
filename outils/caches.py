"""Les caches de l'Atelier (fiches des cartes, combos, analyses de Spellbook…) : des fichiers JSON qui se refont seuls.

Un PC éteint en pleine écriture laisse un fichier vide, coupé, ou plein de zéros. Illisible, un cache ne doit rien
bloquer : on repart sans lui. Et il s'écrit à côté, jusqu'au disque, avant de remplacer l'ancien.
"""
import json
import os
import sys


def lire(chemin, defaut=None):
    """Le contenu (un dictionnaire) du fichier ; defaut s'il n'existe pas ou s'il est illisible."""
    try:
        with open(chemin, encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, dict):
            return d
        raison = "contenu inattendu"
    except FileNotFoundError:
        return defaut
    except ValueError as e:                            # JSON ou UTF-8 abîmé
        raison = e
    print(f"Fichier illisible, ignoré : {os.path.basename(chemin)} ({raison})", file=sys.stderr, flush=True)
    return defaut


def ecrire(chemin, donnees, indent=None):
    """Un seul fil à la fois par fichier : à l'appelant de tenir son verrou."""
    tmp = chemin + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(donnees, f, ensure_ascii=False, indent=indent)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, chemin)
