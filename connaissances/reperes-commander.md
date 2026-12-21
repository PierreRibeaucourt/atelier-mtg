# Repères pour construire un deck Commander

Ces repères reprennent les articles du site de l'Atelier (atelier-mtg.com/fr/articles/) et quelques études de
référence (sources en bas de page), réécrits pour l'assistant de l'Atelier. Ce sont des points de départ, pas des
règles : un deck peut s'en écarter pour de bonnes raisons, et les préférences du joueur passent avant.

## Les articles du site et leurs outils

Les articles de l'Atelier disent la même chose que ce fichier, avec des exemples et des outils interactifs. Chaque
outil a sa commande dans `python outils/atelier/demander.py`, avec les mêmes calculs que sur le site :

| Article (adresse sur atelier-mtg.com/fr/articles/) | Son outil | La commande |
|---|---|---|
| Créer un deck Commander (EDH) : la méthode pas à pas (creer-deck-commander-edh) | gabarit des 100 cartes, analyse d'une liste | `gabarit [<deck>] [--style agressif\|equilibre\|controle]` |
| Quels terrains jouer dans son deck Commander ? (terrains-deck-commander) | familles de terrains ; terrains d'un deck (« Mon deck n'a pas encore de terrains » / « Mon deck a déjà des terrains ») | `familles <couleurs>` ; `terrains <deck> [--sans\|--avec] [--budget 30]` |
| Créer sa base de mana en Commander (base-de-mana-commander) | aucun : renvoie à l'outil des terrains et à l'onglet Statistiques | `stats <deck>`, `terrains <deck>` |
| Comment choisir son commandant en Commander ? (choisir-commandant-commander) | trouver son commandant | `commandants couleurs=BG style=jetons …` |
| Évaluer la puissance de son deck Commander (puissance-deck-commander) | une liste ouverte sur l'onglet Bracket | `bracket <deck>` |
| Brackets Commander : ce qui change en décembre 2026 (brackets-commander-decembre-2026) | aucun | `bracket <deck>` |

- `articles` liste les articles publiés, `article <mot>` donne le texte d'un article publié. Les autres sont des
  brouillons : leur contenu est dans ce fichier, mais ne les cite pas et ne donne pas leur adresse.
- Pour un lecteur sans Atelier (ou un ami), donne l'adresse de l'article publié : l'outil y marche dans le navigateur.
- Pour un deck de l'Atelier, lance la commande : même résultat, sans recopier la liste. `--liste <fichier>` lit une
  liste collée (Moxfield, Archidekt, MTG Arena…).

## Les 100 cartes

Le gabarit de l'article « Créer un deck Commander » dépend du style du deck (le même choix dans l'article, dans
l'onglet Statistiques et avec `--style`) :

| Rôle | Agressif | Équilibré (par défaut) | Contrôle |
|---|---|---|---|
| Terrains | 34 à 36 | 36 à 38 | 37 à 39 |
| Ramp | 8 à 10 | 9 à 11 | 10 à 12 |
| Pioche | 9 à 11 | 10 à 12 | 11 à 13 |
| Réponses ciblées (removal, contresorts) | 6 à 8 | 8 à 10 | 10 à 12 |
| Rase-board | 0 à 2 | 2 à 4 | 4 à 6 |
| Plan de jeu (synergies, menaces, wincons) | ~37 | ~30 | ~22 |

- **Commandant** : 1, ou 2 avec Partenariat (98 cartes + 2 commandants, identité de couleur = celle des deux réunis).
- Le total dépasse 100 : c'est voulu, beaucoup de cartes tiennent deux rôles (Mulldrifter pioche et bloque, un elfe
  de mana compte dans le ramp et dans le plan d'un deck elfes). The Command Zone fait pareil : 108 cases pour 99 cartes.
- **Le reste** : tuteurs, protection du commandant, conditions de victoire supplémentaires.
- Résumé de l'article : environ 37 terrains, 10 cartes de ramp, 12 de pioche, 10 interactions et 30 cartes pour le plan.

L'onglet Statistiques (`demander.py stats <deck> [--style …]`) compte les mêmes rôles sur les 99 : une carte compte dans
chacun des siens, et un rase-board n'est pas une réponse ciblée. `gabarit <deck>` fait l'analyse de l'article
(commandant compris : une carte d'écart parfois), avec les Game Changers, le bracket minimum, les cartes bannies et le prix.

## Le commandant

Partir de ce qui plaît : un style de jeu, des couleurs, une carte fétiche ou un personnage. Ensuite, sept questions :
1. **Son coût.** 5 manas, ce n'est pas trop : parmi les 500 commandants les plus joués (EDHREC), un tiers coûtent 5 ou
   plus (1% à 0 ou 1, 8% à 2, 26% à 3, 33% à 4, 20% à 5, 7% à 6, 5% à 7 ou plus). La taxe compte : {2} de plus à chaque
   relance (un commandant à 3 se relance à 5 puis 7, un à 5 à 7 puis 9). 3 ou 4 manas si tout le plan repose sur lui,
   6 seulement s'il arrive pour conclure.
2. **Le deck sans lui.** Il sera tué, exilé, volé. Prévoir une dizaine de cartes qui font le même travail.
3. **Ses couleurs.** Les symboles répétés pèsent lourd : {1}{B}{B} demande 26 sources noires pour arriver au tour 3,
   {2}{B}{G} 16 de chaque couleur pour le tour 4. Parmi les 500 plus joués (une paire compte pour une) : 41% à trois couleurs, 37% à
   deux, 12% à une, 7% à cinq, 2% à quatre (souvent un duo de partenaires), 1% incolores.
4. **Simple à jouer ?** Si son plan tient en une phrase, oui. Kinnan, Bonder Prodigy ou The Gitrog Monster sont
   passionnants, mais exigeants pour débuter.
5. **Le budget du deck.** Le prix du commandant ne dit presque rien : deux sur trois coûtent 1 € ou moins, 87% moins de
   5 €. Ce sont les 99 autres cartes qui coûtent.
6. **Le bracket.** Seuls quatre commandants sont des Game Changers (Grand Arbiter Augustin IV, Tergrid, God of Fright,
   Braids, Cabal Minion, Griselbrand) : bracket 3 au minimum. Pour les autres, c'est le reste de la liste qui décide.
7. **L'accueil de la table.** Une star (Atraxa, Edgar Markov, The Ur-Dragon) est visée en priorité ; un commandant rare
   surprend. Les stratégies frustrantes (verrous, vol, tours supplémentaires) se discutent avant de jouer.

- **Premier deck** : une ou deux couleurs, 3 à 5 manas, un plan clair. Trois profils marchent bien : une tribu
  (Lathril, Giada), des jetons (Krenko, Mob Boss), de la pioche (Tatyova, Benthic Druid). Un commandant populaire
  (4 ou 5 barres dans l'outil) a plus de listes et de conseils en ligne. Un précon s'améliore carte par carte ;
  partir de zéro coûte souvent moins si on a déjà des cartes.
- **Qui peut commander** : une créature légendaire, un planeswalker qui le dit, et depuis 2025 un véhicule ou vaisseau
  légendaire : 3 721 cartes (3 635 créatures, 54 véhicules et vaisseaux, 32 planeswalkers), dont deux sur cinq en
  Universes Beyond. 77 sont incolores. Un seul coûte vraiment {0} : Rograkh, Son of Rohgahh.
- **Deux commandants** : Partenariat (58 cartes), « Partenariat avec » (41), Amis pour toujours (7), « Choisissez un
  Passé » (31 commandants, 30 Passés), le Docteur et ses compagnons (17 Docteurs, 27 compagnons), et trois variantes
  d'Universes Beyond (12 cartes).
- **Identité de couleur** : tous les symboles de mana de la carte (coût, texte, face arrière), sauf le texte de rappel.
  Chatterfang coûte {2}{G}, mais le {B} de sa capacité le rend noir-vert. Un symbole dans le texte d'une carte du deck
  compte aussi (Talisman of Dominance est bleu-noir).
- L'outil `commandants` : couleurs = identité exacte, popularité en barres sur 5 (5 = les 20% les plus joués, d'après
  le classement Top Commanders d'EDHREC), prix de la carte (des deux pour une paire), Universes Beyond seulement avec
  `--ub`. Une PAIRE de commandants (partenaires, Background, Docteur…) est un choix à part, avec sa propre popularité :
  EDHREC compte chaque paire à part (Tymna + Kraum, Frodo + Sam), jamais pour une de ses cartes. Un partenaire seul
  hors du classement passe après tous les autres. `--duo` : seulement les paires, TOUTES celles que permettent les
  règles (deux partenaires, un « Choose a Background » et un Background, un compagnon et un Docteur…, plus de 3 000) ;
  celles qui ne sont pas dans le classement ont 1 barre. Tris : les plus joués, les moins chers, au hasard.

## Plan de jeu et conditions de victoire

- On doit pouvoir résumer le plan en une phrase. Le commandant le donne souvent (Krenko : « faire beaucoup de gobelins,
  puis les rendre énormes ou les sacrifier »).
- Deux ou trois façons de gagner, cohérentes avec le plan : un sort qui conclut (Overrun, Exsanguinate), une combo, une
  victoire alternative (Approach of the Second Sun, Felidar Sovereign). Avec une seule, un Counterspell arrête tout.
- Du mana infini ou une pioche infinie ne gagnent pas seuls : il faut une carte pour finir.
- Le commandant peut être une condition de victoire, jamais la seule.

## Synergies

Trois questions pour une synergie : chaque carte est-elle utile seule dans le plan ? Le duo fait-il plus que la somme
des deux ? La combinaison se joue-t-elle vraiment (ni trop chère, ni trop fragile) ?

- À éviter : deux cartes qui ne servent qu'entre elles. Sanguine Bond + Exquisite Blood restent mortes en main si rien
  ne les soutient, et c'est une combo infinie à deux cartes : interdite jusqu'au bracket 3.
- Équilibrer ce qui lance le moteur et ce qui en profite. Un deck Korvold a besoin de choses à sacrifier (Trésors,
  jetons, Sakura-Tribe Elder), de moyens de sacrifier (Viscera Seer, Village Rites) et de récompenses (Blood Artist,
  Bastion of Remembrance). Avec dix récompenses et rien à sacrifier, le deck cale.

## Ramp

Environ 10 cartes, surtout à 2 manas : un caillou à 2 joué au tour 2 donne 4 manas au tour 3.

Ce qui aide vraiment à gagner, d'après Playgroup (près de 67 000 parties : joueurs qui avaient la carte dans leurs onze
premières cartes, comparés aux autres) : l'Anneau solaire (Sol Ring) +3,8 points de victoire, une carte de ramp à
2 manas +1 point, un terrain +0,5 point, une carte de ramp à 3 manas ou plus : rien de mesurable. Karsten trouve la
même chose : son optimiseur ne garde aucun artefact à 3 manas (Sphère du commandant). Dans l'ordre, donc :
1. l'Anneau solaire, dans tous les decks (permis dans tous les brackets, hors des Game Changers) ;
2. les artefacts de mana à 2 manas (Arcane Signet, Talismans, Mind Stone, Fellwar Stone) ;
3. les sorts verts à 2 manas qui mettent un terrain en jeu (Rampant Growth, Farseek, Nature's Lore) ;
4. les créatures de mana à 1 mana (Llanowar Elves, Elvish Mystic, Birds of Paradise) : Karsten les juge excellentes,
   au point qu'un deck vert peut en jouer une dizaine avec 38 terrains.

Les cartes à 3 manas (Cultivate, Kodama's Reach) restent utiles à 3 couleurs ou plus, parce qu'elles corrigent les
couleurs, mais ne remplacent pas un terrain. Solidité : les terrains sont rarement détruits, les artefacts craignent les
destructions d'artefacts, les créatures meurent aux rase-board.

Mana rapide : Ancient Tomb, Mana Vault, Grim Monolith et les autres de la famille « mana rapide permanent » sont des
Game Changers : aucun avant le bracket 4, 3 au plus en bracket 4.

Ramp et terrains : un artefact de mana seul ne remplace pas un terrain (sans terrain au tour 2, on ne le lance pas).
Il faut 2 ou 3 artefacts de mana, ou 3 ou 4 cartes de ramp ou de pioche à 1 ou 2 manas, pour retirer un terrain.
Un deck qui joue moins de 38 terrains et plus de neuf artefacts de mana gagnerait sans doute à échanger un artefact
contre un terrain (Karsten).

## Pioche

- 10 à 12 cartes. À quatre joueurs, les cartes s'épuisent vite : chaque échange se fait à un contre trois.
- De la pioche répétable avant tout (Phyrexian Arena, Skullclamp, Guardian Project) : dès le tour 6, elle passe devant
  la pioche ponctuelle (Night's Whisper, Read the Bones, Harmonize, Mulldrifter).
- Elle doit suivre le plan : Guardian Project dans un deck à dix créatures ne piochera presque jamais.
- En rouge, l'« impulsion » (exiler le dessus de la bibliothèque pour le jouer) compte comme de la pioche.
- Défausser pour piocher (Faithless Looting) fait creuser, mais ne donne pas de carte en plus, sauf si le deck profite
  de la défausse.

## Réponses ciblées et rase-board

- **Réponses ciblées** (8 à 10 en Équilibré) : souples (plusieurs types de permanents), 3 manas au plus, à vitesse
  instantanée si possible. Exemples : Swords to Plowshares, Path to Exile, Generous Gift ; Counterspell, Arcane Denial,
  Rapid Hybridization ; Infernal Grasp, Feed the Swarm ; Chaos Warp ; Beast Within ; Anguished Unmaking, Assassin's Trophy.
- Protéger ses pièces clés, à commencer par le commandant : Lightning Greaves, Swiftfoot Boots, Heroic Intervention.
- **Rase-board** (2 à 4 en Équilibré) : plus en contrôle ou avec peu de créatures, moins dans un deck qui vit de ses
  créatures. Choisir ceux qui épargnent son plan (Wrath of God, Damnation, Austere Command, Vanquish the Horde,
  Blasphemous Act, Toxic Deluge). Ceux qui ne touchent que les adversaires coûtent plus cher, mais rapportent plus.
  Farewell et Cyclonic Rift sont des Game Changers.

## Nombre de terrains

- **Le repère** : 37 par défaut, 36 à 38. 38 si le deck est cher ou a peu de ramp, 36 avec une courbe basse et beaucoup
  de ramp. Sous 36, les mains sans terrain deviennent fréquentes.
- **Ce que jouent les joueurs** (Playgroup, 43 721 decks) : 36 terrains en médiane, la moitié des decks entre 34 et 37,
  5% à 40 ou plus. Médiane 34 sous 2,5 de coût moyen, 37 au-dessus de 3,5. Même médiane (36 à 37) quel que soit le
  nombre de couleurs : à 5 couleurs, c'est la qualité des terrains qui change.
- **Ce que disent les calculs** (Karsten 2022, des millions de parties simulées) : un commandant à 2-3 manas, 42 terrains
  + Anneau solaire ; à 4 manas, 39 terrains + Anneau solaire + 7 artefacts à 2 manas ; à 5 manas, 39 + 8 ; à 6 manas,
  38 + 9. Sa règle pratique : partir de 42 terrains et d'un Anneau solaire, retirer 1 terrain pour 2 ou 3 artefacts de
  mana, et 1 pour 3 ou 4 sorts de pioche à 1 mana ou créatures de mana. Avec la dizaine de ramp habituelle, on retombe
  entre 37 et 39. Il déconseille de descendre sous 37 pour un deck de puissance moyenne. Parties qui finissent vers le
  tour 5 : 35 à 38 terrains ; au-delà du tour 9 : 38-39 terrains et beaucoup d'artefacts de mana.
- **Pourquoi les vraies parties pardonnent** : les mulligans et la pioche en plus. Avec 36 terrains, les joueurs ont
  4 terrains au tour 4 dans 75% des parties, quand le calcul brut (hypergéométrique) annonce 62%. Avec 37 terrains et
  la règle de mulligan ci-dessous : 3 terrains au tour 3 dans 96% des parties, 4 au tour 4 dans 84%, 5 au tour 5
  dans 66%. Le risque de trop de terrains (9 ou plus au tour 7) passe de 3,4% à 37 terrains à 5,6% à 40.
- **Aucun nombre ne fait gagner davantage** : chez un même joueur, un terrain de plus va avec 0,2 point de victoire en
  moins, trop peu pour en faire une règle. Entre 36 et 39, aucun choix n'est mauvais ; dans le doute, Karsten préfère
  le terrain au sort.
- **La formule de Karsten**, le repère d'un deck : terrains = 31,42 + 3,13 × coût moyen des sorts des 99 − 0,28 × nombre
  de sorts de pioche ou de ramp à 2 manas ou moins (3,2 de coût moyen et 13 petits sorts : 38 terrains). Une carte
  modale sort // terrain compte pour 0,38 terrain, 0,74 si elle est mythique. Un terrain qui ne produit pas de mana ne
  compte pas. Les terrains à effet (terrains-créatures, recyclage) limitent la casse quand on pioche trop de mana.

## Choisir ses terrains

L'article « Quels terrains jouer dans son deck Commander ? » et ses deux outils (`familles`, `terrains`).

- **Les incontournables** : Command Tower et Exotic Orchard dans presque tout deck de deux couleurs ou plus (à quatre
  joueurs, le Verger donne presque toujours vos couleurs). Path of Ancestry arrive engagé, mais donne toutes vos
  couleurs et un regard 1. Reflecting Pool (environ 4,50 € depuis sa réédition) arrive dégagé et donne les couleurs de
  vos autres terrains : très bon à trois couleurs ou plus avec beaucoup de terrains multicolores (Command Tower, City of
  Brass, triomes), mais il ne donne aucune couleur qui vous manque et rien s'il est votre seul terrain.
- **Peu de terrains engagés** : chacun coûte un tour. Garder ceux qui rapportent vraiment : une troisième couleur
  (triomes), un regard (temples), un recyclage (cycling lands). Gagner 1 point de vie ne suffit pas.
- **Combien de terrains multicolores** (sur 37) : deux couleurs, 10 à 15, le reste en terrains de base ; trois couleurs,
  15 à 20 ; quatre ou cinq, presque tous, plus quelques terrains qui cherchent un terrain de base (Fabled Passage).
  Le dosage exact dépend des sorts : c'est le calcul des sources (plus bas).
- **Garder des terrains de base** : Cultivate, Kodama's Reach, Fabled Passage, Myriad Landscape ne trouvent que de vrais
  terrains de base ; les battlelands (Sunken Hollow) en demandent deux ; ils résistent à Blood Moon et Back to Basics.
  Même en trois couleurs, quelques terrains de base de chaque couleur.
- **Par budget** (prix Cardmarket de décembre 2026) :
  - moins de 1 € : checklands (Glacial Fortress), painlands (Underground River), shadowlands (Choked Estuary),
    battlelands (Sunken Hollow), filtres (Rugged Prairie), temples, cycling lands. Avec 10 € de terrains, un deck
    tricolore a déjà une très bonne base ;
  - 1 à 5 € : slowlands (Shipwreck Marsh), fastlands (Seachrome Coast), pathways, horizon lands (Fiery Islet) ;
  - 5 à 20 € : shocklands (Watery Grave), bondlands (Morphic Pool), turbulents (Turbulent Springs), verges (Gloomlake
    Verge), triomes (Ketria Triome), surveil lands (Undercity Sewers) ;
  - 10 à 30 € : fetchlands (Polluted Delta) ;
  - plusieurs centaines d'euros : dual lands, à peine meilleurs qu'un shockland (2 points de vie sur 40).
  Acheter d'abord les terrains à moins de 1 €, puis les cartes qui font tourner le deck, les terrains chers à la fin.
- **Types de base et vrais terrains de base** : Watery Grave est une Île et un Marais. Les fetchlands, Farseek, Nature's
  Lore, le recyclage de terrain (Twisted Abomination) et les checklands ou shadowlands regardent le type, pas le
  caractère « de base » : ils trouvent ou valident les terrains typés (dual lands, shocklands, triomes, surveil lands,
  cycling lands, battlelands, turbulents, enneigés, typés engagés). Un fetchland sans terrains typés ne trouve qu'un
  terrain de base : Evolving Wilds fait presque pareil pour quelques centimes, mais engagé.
- **Familles, des plus fortes aux plus modestes** : dual lands ; shocklands, fetchlands, bondlands (aussi bons qu'un
  dual land à quatre joueurs) ; painlands, horizon lands ; verges, checklands, shadowlands, slowlands (très bons en
  Commander) ; fastlands (moins bons dans les parties longues) ; battlelands (bons en deux couleurs, faibles à quatre ou
  cinq) ; filtres ; terrains de Duskmourn (souvent engagés à 40 points de vie) ; puis les engagés à bonus : triomes, le
  meilleur ; surveil lands, temples, cycling lands, manlands, bouncelands (utiles avec du landfall, fragiles : une
  destruction coûte deux terrains ; une main dont les seuls terrains sont des bouncelands ne produit aucun mana),
  prospères, gainlands ; portes de guilde, aucun bonus hors deck dédié. Mana Confluence et City of Brass donnent tout
  contre des points de vie ; Forbidden Orchard donne des jetons aux adversaires : à éviter, les outils ne la proposent
  jamais.
- **En duel** (20 points de vie) : les bondlands arrivent engagés (il faut deux adversaires), les turbulents restent
  engagés plus longtemps, les terrains de Duskmourn se débloquent plus tôt, Exotic Orchard ne copie qu'un adversaire.
- **Universes Beyond** : légaux, mais les outils les mettent de côté par défaut (`--ub` pour les prendre).
- Ce que coûte un terrain engagé, mesuré par zombie33 en mana disponible sur les premiers tours : parmi les terrains
  bicolores, les fastlands donnent le plus de mana aux tours 1 à 3 et les checklands aux tours 4 et 5 ; les battlelands
  font mieux que les terrains qui demandent de révéler un terrain.
- **Combien d'engagés** : 5 environ pour un deck rapide qui joue des sorts à 1 mana, 15 au plus pour un deck lent
  (Karsten, ramené de 60 à 99 cartes). Avec 10 engagés sur 37, environ un des quatre premiers terrains arrive engagé ;
  avec 15, un ou deux. Un checkland, presque toujours dégagé, compte pour un quart de terrain engagé.
- **Terrains incolores** (utilitaires) : chacun prend la place d'une source de couleur. Plusieurs passent à 1 ou 2
  couleurs ; à 4 ou 5 couleurs, ils deviennent un luxe.

L'outil `terrains <deck>` lit la couleur des sorts (le commandant et les sorts à 1 ou 2 manas comptent davantage), les
symboles doubles, ce que le deck va chercher (un type de base, un vrai terrain de base) et les places libres. Sans
terrains, il fait la liste complète, terrains de base compris ; avec des terrains, il garde la base et propose les
meilleurs échanges. Le budget vaut pour tous les terrains (30 € par défaut) ; les cartes libres dans ses classeurs
comptent 0 € (`--payer-tout` : non) ; celles de ses autres decks gardent leur prix, comme dans les Achats. Chaque terrain proposé a sa raison.
Un deck incomplet (2026-12-20) : la place libre (100 cartes moins les sorts, cartes inconnues comprises) ne va aux
terrains que dans le repère du gabarit (Équilibré 36 à 38, `--style`). Au-delà, l'outil vise la formule de Karsten
ramenée dans ce repère (« 38 terrains à viser … il restera 13 places pour vos prochains sorts »), calcule les sources
pour ce nombre, garde ses terrains et liste « N terrains à ajouter » (un ajout n'a pas le seuil d'un échange).
Avec ses terrains (2026-12-21), la base proposée n'est jamais plus loin des cibles que la sienne : le manque de sources
de chaque couleur, compté selon la place de la couleur dans le deck (ses cartes), ne monte pas. Un terrain engagé à
deux ou trois couleurs n'est donc pas remplacé par un terrain de base si ses couleurs manquent déjà de sources (deck à
4 ou 5 couleurs, petit budget) ; à 0 €, l'outil peut répondre « Vos terrains sont déjà les meilleurs pour ce budget ».

### Combien de sources pour chaque couleur (Karsten)

Le nombre de sources d'une couleur ne suit PAS la part de cette couleur dans les coûts : c'est la carte la plus
exigeante qu'on veut lancer à son tour qui le fixe. Karsten vise 90% des parties pour un sort à 3 manas au tour 3
(89% + 1 point par mana : 95% pour un sort à 6 manas), en supposant qu'on a assez de terrains. Pour 37 terrains, en
multijoueur (calcul refait par l'Atelier ; ses chiffres publiés, pour 41 terrains, sont d'une à trois sources plus haut) :

| Coût du sort | 1 symbole de la couleur | 2 symboles | 3 symboles |
|---|---|---|---|
| 1 mana | 18 | — | — |
| 2 manas | 18 | 28 | — |
| 3 manas | 17 | 26 | 33 |
| 4 manas | 15 | 24 | 30 |
| 5 manas | 14 | 22 | 28 |
| 6 manas | 13 | 20 | 25 |

- Le commandant passe en premier : on veut le lancer dans presque toutes les parties.
- Carte multicolore : une source de plus pour chaque couleur (Lathril {2}{B}{G} : 16 noires et 16 vertes). Symbole
  hybride : les sources de l'une ou l'autre couleur comptent. Les symboles phyrexians se paient en points de vie.
- Lancer un sort plus tard économise peu : {G}{G} au tour 4 plutôt qu'au tour 2, 25 sources au lieu de 28 ; {1}{G}{G}
  au tour 5, 24 au lieu de 26.
- Avec 17 sources vertes, un {2}{G} se lance au tour 3 dans 93% des parties, un {1}{G}{G} dans 68% seulement.
- Seul le manque compte : une couleur qui a plus de sources que son seuil n'est pas un défaut.
- À 3 couleurs et plus, il faut choisir : 3 couleurs à 18 sources = 54 sources sur 37 terrains, donc au moins 17 de plus
  apportées par les terrains multicolores (+1 par bicolore, +2 par tricolore), et un symbole double en ajoute huit.
  Garder les symboles doubles pour la couleur principale (celle du commandant), préférer dans les autres les sorts à un
  symbole et chers, choisir du ramp qui corrige les couleurs.
- Un exemple : un deck d'elfes de Lathril (37 terrains) avec Llanowar Elves {G} (18 vertes dégagées), Elvish Archdruid
  {1}{G}{G} (26 vertes), Shaman of the Pack {1}{B}{G} (18 de chaque) et Lathril (16 de chaque) : 26 vertes, 18 noires.
  12 bicolores (Command Tower comprise), 15 Forêts, 9 Marais et 1 utilitaire : 27 vertes, 21 noires. Avec une
  Phyrexian Arena {1}{B}{B} en plus, le noir monte à 26 : il faut au moins 16 bicolores.
- Couleur secondaire à un seul symbole : 13 à 18 sources suffisent (18 pour un sort à 1 ou 2 manas, 15 à 4, 13 à 6).

Comment compter ses sources (Karsten) :

| Carte | Compte pour |
|---|---|
| Terrain de base, bicolore, tricolore | 1 source de chaque couleur qu'il produit |
| Command Tower | 1 source de chacune de ses couleurs |
| Fetchland qui va chercher des terrains bicolores (Polluted Delta) | 1 source de chaque couleur qu'il peut chercher |
| Fabled Passage, Evolving Wilds, pathways | 1 dans un deck à 2 couleurs, 2/3 de chaque couleur au-delà |
| Exotic Orchard, Reflecting Pool | 3/4 de chaque couleur |
| Carte modale sort // terrain | 0,8 ; 1 si mythique |
| Artefact de mana à 2 manas (Arcane Signet) | 3/4, pour les sorts de 3 manas ou plus |
| Fellwar Stone | 1/2 de chaque couleur |
| Créature de mana (Birds of Paradise) | 1/2, pour les sorts de 2 manas ou plus |
| Sort à 2 manas qui met un terrain en jeu (Rampant Growth) | 3/4, pour les sorts de 3 manas ou plus |
| Sort à 3 manas qui met des terrains en jeu (Cultivate) | 1/2, pour les sorts de 5 manas ou plus |
| Trésor | 1/4 par Trésor, pour les sorts de 3 manas ou plus |
| Carte qui rend tous vos terrains de tous les types (Prismatic Omen) | 3/4 de chaque couleur (1/2 pour une créature), pour les sorts plus chers qu'elle |

Pour un sort du premier tour, seules comptent les sources qui arrivent dégagées. Dès le tour 2, Karsten compte tous
les terrains, engagés ou non, tant qu'ils restent en nombre raisonnable.

La méthode de l'article « Créer sa base de mana », en six étapes : partir de 37 terrains et d'une dizaine de ramp ;
ajuster (+1 ou +2 pour des sorts chers, −1 pour une courbe basse et beaucoup de ramp ou de pioche légère) ; repérer la
carte la plus exigeante de chaque couleur, commandant compris ; lire son seuil dans le tableau (+1 par couleur pour une
carte multicolore) ; additionner ses sources (avec les fractions) et, si une couleur manque, remplacer des terrains de
base en trop par des terrains qui la produisent ; tester dix mains et quelques vraies parties.

L'Atelier fait ce calcul pour chaque couleur (onglet Statistiques, `demander.py stats`), avec le nombre de terrains du
deck (tableaux de 30 à 44 terrains) : le seuil de chaque carte qui demande la couleur (commandants compris, une source
de plus pour une carte multicolore ; les symboles hybrides et phyrexians ne comptent pas), les sources comptées avec
les poids ci-dessus (sans les Trésors), et la carte la plus exigeante. Confortable : la couleur atteint son seuil ;
juste : il manque 2 sources au plus ; insuffisant au-delà. Il compte tous les terrains, même engagés : en Commander, le
tour 1 compte peu. Il donne aussi le repère de la formule de Karsten et la chance d'avoir 4 terrains au tour 4,
mulligans compris. L'outil `terrains` part des mêmes seuils.

Le tour où l'on veut lancer chaque sort (son « tour prévu », depuis le 2026-12-20) : sa valeur de mana, comme Karsten,
avec deux corrections pour le Commander :
- **les deux premiers tours servent aux terrains et au ramp** : une carte qui n'est ni du ramp (une source de mana, un
  sort de ramp à 2 manas ou moins) ni un commandant compte comme lancée au tour 3 au plus tôt. Un Swords to Plowshares
  ou un charme à 2 manas ne se joue pas au tour 1 ou 2 ; au tour 3, le ramp du tour 2 compte déjà dans ses sources.
  Sinon, les petites réponses d'une couleur secondaire fixaient seules son seuil (18 ou 19 sources pour un sort à
  1 mana), et l'Atelier demandait de retirer les terrains de la couleur du ramp, celle qui va chercher les autres ;
- **un sort à X compte avec X = 2** (Sphinx's Revelation {X}{W}{U}{U} : au tour 5, pas au tour 3).
Le ramp, lui, reste à son tour : ses couleurs sont celles qu'il faut tôt (« {G} dès le tour 2 : 9 cartes de ramp à 1
ou 2 manas » dans l'outil `terrains`). Les sources d'une carte (cailloux, ramp) comptent pour les sorts lancés à partir
du tour indiqué dans le tableau ci-dessus.

## Garder ou refaire sa main de départ

En multijoueur, le premier mulligan est gratuit (on remélange et on repioche 7 cartes, sans en mettre dessous).
Playgroup (344 774 mains gardées) : les joueurs gardent le plus souvent 3 terrains (41%), puis 2 (27%) et 4 (21%).
Victoires selon les terrains de la main gardée (parties de 4 à 6 joueurs) : 0 terrain 18%, 1 terrain 25%, 2 à
5 terrains 28%, 6 terrains 24%, 7 terrains 25%. D'où la règle :
- avec le mulligan gratuit, refaire toute main de 0, 1, 6 ou 7 terrains, et une main de 2 terrains sans ramp ni sort à
  1 ou 2 manas ;
- ensuite, garder toute main de 2 à 5 terrains : chaque nouveau mulligan coûte une carte ;
- une main d'un seul terrain se refait presque toujours ; Karsten ne fait une exception qu'avec l'Anneau solaire.

Avec 37 terrains, une main de 7 a 2 à 4 terrains 3 fois sur 4 (0 : 3%, 1 : 15%, 2 : 29%, 3 : 29%, 4 : 17%, 5 : 6%).

En duel (pas de mulligan gratuit, pas de pioche au premier tour pour celui qui commence), il faut plus de sources :
21 pour un sort du tour 1, 20 pour un sort à 2 manas à un symbole ; pour un sort à 3 manas, 18 avec un symbole et 28
avec deux, contre 17 et 26 en multijoueur (37 terrains). Le joueur qui commence a 3 terrains au tour 3 dans 86% des
parties (96% en multijoueur).

## Optimiser par le calcul : main de départ, mulligan, courbe (d'après zombie33)

Les calculs de zombie33 portent sur des decks de 40 et 60 cartes en duel, et supposent que seuls les terrains
produisent du mana, qu'on pioche une carte par tour et qu'on ne va chercher aucune carte. Un deck Commander, avec son
ramp, ses tuteurs et sa pioche, sort de ce cadre : ses chiffres ne se transposent pas (nombre de terrains pour 40 ou
60 cartes, vitesse des formats). Ses principes, si.

- **Bien choisir ce qu'on optimise.** Un objectif mal posé donne une réponse absurde : pour être sûr d'avoir deux
  terrains au tour 2, il faudrait 54 terrains sur 60 (le piège du « roi Midas »). Trois objectifs sont possibles :
  - maximiser les débuts parfaits (les decks tout ou rien) ;
  - optimiser la moyenne : son choix, et le bon quand on joue beaucoup de parties avec le même deck ;
  - limiter les parties ratées, selon le risque qu'on accepte.
- **Trois horizons.** La main de départ s'optimise facilement, les premiers tours demandent des hypothèses sur le deck,
  la partie entière ne se calcule presque pas : c'est le rôle des simulations.
- **Un deck, c'est aussi sa façon de faire mulligan.** On optimise ensemble les cartes et les règles pour garder ou
  refaire sa main. La bonne décision n'est pas forcément la même selon qu'on commence ou non, et la règle de mulligan
  en vigueur peut changer le nombre de terrains idéal.
- **Les quatre raisons de refaire sa main** : pas assez de mana, trop de mana, pas les bonnes couleurs, ou une main
  qui n'aura rien à faire dans les premiers tours. Le nombre et le type des terrains passent en premier.
- **Avoir 2 à 4 terrains dans sa main de 7** est un des objectifs qu'il étudie. L'Atelier mesure plutôt la chance
  d'avoir 4 terrains au tour 4, mulligans compris (onglet Statistiques). En multijoueur, chacun pioche dès son premier tour.
- **Le tour fondamental.** C'est le tour où le deck gagne en théorie : où l'aggro tue, où la combo est réunie, où le
  contrôle prend un avantage décisif. C'est sur les tours qui y mènent que la courbe de mana compte.
- **N'optimiser que les premiers tours pousse à jouer trop de terrains**, parce qu'on oublie les tours suivants, où
  l'on en pioche trop.
- **Le coût moyen dépend aussi de la stratégie.** À nombre de terrains égal, les decks aggro et contrôle n'ont pas le
  même coût moyen (mesuré sur plus de 1 300 decks du haut des tournois Standard, de 2010 à 2020). Ses conventions pour
  le calculer : un mana phyrexian compte 0, un sort qui peut se lancer gratuitement compte 0, X vaut 1. L'Atelier, lui,
  prend la valeur de mana imprimée.
- **Tester seul a du sens pour un deck qui interagit peu** : moins il dépend de l'adversaire, plus une partie jouée
  seul (en « goldfish », avec la table de jeu de l'Atelier) mesure bien sa vitesse.
- **Les cartes qui creusent** forment deux familles : celles qui regardent le dessus de la bibliothèque et en gardent
  une partie (Opt, Preordain, Foresee…), et celles qui révèlent plusieurs cartes pour en prendre une partie (Impulse,
  Commune with Nature, Grisly Salvage, Dig Through Time…). Brainstorm est faible sans moyen de mélanger la
  bibliothèque ensuite.

## Brackets

Règles de Wizards et du Commander Format Panel, mise à jour du 14 décembre 2026 (toujours en bêta ; points d'étape
prévus les 8 mars, 21 juin, 4 octobre et 13 décembre 2027). Chaque bracket décrit le genre de partie attendu, avec un
repère : le nombre de tours dont la table dispose pour se mettre en place avant que quelqu'un ne gagne.
- **1 Exhibition** (~9 tours) : le thème d'abord, la « règle du cool ».
- **2 Battlecruiser** (~8 tours, ex-Core) : des parties longues qui montent en puissance, sans pression au début. Le
  repère officiel : un précon récent.
- **3 Clash** (~7 tours, le bas de l'ancien Upgraded) : plus de perturbation, de régularité et de puissance, et les
  premiers Game Changers.
- **4 High-Power** (~5 tours, nouveau : le haut de l'ancien 3, les decks « 3,5 », et le bas de l'ancien 4) : des decks
  explosifs et bien réglés, avec combos et tours supplémentaires.
- **5 Unlimited** (le haut de l'ancien 4 Optimized et l'ancien 5 cEDH) : aucune limite, le deck le plus fort possible ; le cEDH en fait partie.

| Bracket | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Game Changers | 0 | 0 | 3 | 6 | libre |
| dont mana rapide | 0 | 0 | 0 | 3 | libre |
| Combos infinies à deux cartes | non | non | non | oui | oui |
| Plusieurs tours supplémentaires | non | non | non | oui | oui |
| Destruction massive de terrains | non | non | non | non | oui |

- **Mana rapide** : 12 Game Changers forment une famille à part, le « mana rapide permanent » : Ancient Tomb, Chrome Mox,
  Gaea's Cradle, Gemstone Caverns, Grim Monolith, Lion's Eye Diamond, Mana Vault, Mishra's Workshop, Mox Amber,
  Mox Diamond, Mox Opal, Serra's Sanctum. Aucun avant le bracket 4. Sol Ring n'en est pas : permis partout.
- **Combos à deux cartes** : plus de « pas avant le tour 6 » ; jusqu'au bracket 3, aucune dans le deck, quel que soit
  le tour. Une combo qui n'existe qu'avec une carte adverse ne compte pas.
- **Tours supplémentaires** : la question est « comptez-vous en prendre plus d'un ? ». Une carte de tour supplémentaire
  par deck jusqu'au bracket 3 (un Time Warp oui, deux non) ; libres à partir du 4.
- **Destruction massive de terrains** (détruire, exiler, renvoyer, garder engagés ou changer le mana d'au moins
  4 terrains par joueur : Armageddon, Blood Moon, Winter Orb) : seulement en bracket 5.
- **Tuteurs** : plus de règle à eux ; les plus forts sont des Game Changers.
- **59 Game Changers en cinq familles** : Perturbation (17), Tuteurs (15), Avantage de ressources (11), Mana rapide
  permanent (12), Pièces de combo (4 : Ad Nauseam, Displacer Kitten, Thassa's Oracle, Underworld Breach). Entrés le
  14 décembre 2026 : Griselbrand, Sylvan Primordial (débannis le même jour), Entomb, Demonic Consultation, Tainted Pact,
  Displacer Kitten, Mana Drain, Mox Opal, Mox Amber, Gemstone Caverns. Sortis : Biorhythm, Coalition Victory,
  Consecrated Sphinx, Panoptic Mirror. Seule la famille du mana rapide a une limite à part ; les autres servent à en
  parler (« bracket 3, mais sans tuteur Game Changer »). La liste change : l'Atelier la relit chaque jour
  (`demander.py bracket <deck> --gc`).
- Rhystic Study n'est pas banni ; Jeweled Lotus reste banni, sans nouvelle discussion avant octobre 2027.

`demander.py bracket <deck>` et l'onglet Bracket appliquent ces règles : Game Changers, mana rapide, combos à deux
cartes (Commander Spellbook), tours supplémentaires, destruction massive de terrains. Le résultat est un **minimum**.
Commander Spellbook, affiché en bas de l'onglet, suit ses propres repères et peut donner un autre résultat.

## Évaluer la puissance d'un deck

D'après l'article « Évaluer la puissance de son deck Commander ».
- **Les cartes donnent un plancher, l'intention fait le reste.** Un deck sans Game Changer qui gagne régulièrement au
  tour 6 joue en 4, pas en 2. Un bracket d'écart passe souvent (un 2 contre un 3 reste jouable) ; deux, non.
- **Ce que les listes ne voient pas** : la vitesse (Sol Ring, cailloux à 2, courbe basse ; une base de mana dégagée
  rend plus fluide, sans changer de bracket à elle seule) ; la régularité (tuteurs, pioche récurrente, redondance) ;
  l'interaction (une dizaine de bons sorts tiennent une table ; les sorts gratuits comme Fierce Guardianship ou
  Deflecting Swat marquent le haut niveau) ; les synergies et la résilience (Voja, Jaws of the Conclave, Hakbal of the
  Surging Soul, Miirym, Sentinel Wyrm s'emballent sans Game Changer ni combo) ; la façon de gagner (le combat est lent
  et lisible, une combo finit d'un coup) ; ce qui gâche la partie des autres (destruction de terrains, verrous comme
  Rule of Law, contrôle intégral) ; le commandant (Kinnan, Winota rendent presque toute liste menaçante). Le prix ne
  dit rien : Isochron Scepter + Dramatic Reversal coûtent moins de 10 € et font du mana infini.
- **Trouver son bracket en 4 étapes** (le plus élevé des quatre résultats) :
  1. compter ce qui se compte (Game Changers, mana rapide, combos à deux cartes, tours supplémentaires, destruction
     massive de terrains) : c'est le minimum ; les combos accidentelles échappent à l'œil, l'Atelier les trouve ;
  2. se comparer à un précon récent (le repère du bracket 2) : s'il le bat presque à chaque fois, il joue au-dessus ;
  3. noter, sur les cinq dernières vraies parties, le tour où le deck était prêt à gagner au tour suivant (ou, pour un
     deck réactif, le tour où plus personne ne déroule sans passer par lui) : prêt vers le tour 5, c'est un 4 ;
  4. se demander pourquoi on le joue : si chaque carte est la meilleure possible à sa place, ce n'est pas un 2.
- **Exemple** : le précon Prismari Artistry (Rootha, 2026) est un bracket 2. Avec Rhystic Study, Jeska's Will et
  Dualcaster Mage à la place de trois cartes secondaires, on se croirait en 3 (deux Game Changers), mais Dualcaster Mage
  boucle avec Twinflame, Rite of Replication et Replication Technique du précon : bracket 4. Annoncer la combo et jouer
  en 4, ou retirer le Mage pour revenir en 3.
- **Précons piégés** (2025) : Abzan Armor contient un Game Changer (Seedborn Muse), World Shaper une combo à deux
  cartes (The Gitrog Monster + Dakmor Salvage).
- **Présenter son deck en 30 secondes (règle 0)** : « Bracket [N]. Mon deck [ce qu'il fait, en une phrase]. Il gagne
  [au combat, par une combo, par poison…], en général vers le tour [X]. À savoir : [Game Changers, combo, tours
  supplémentaires, cartes qui bloquent…]. » Exemple : « Bracket 2. Des elfes qui se renforcent, victoire au combat vers
  le tour 9 ou 10. Rien de spécial. » La règle 0 n'impose pas une carte refusée par la table et ne cache rien.
- **« Bracket 2, sauf… »** : Wizards encourage les exceptions annoncées (« bracket 2, sauf cette carte, ça vous va ? »),
  souvent plus honnêtes que d'arrondir au-dessus.
- **Cartes fusibles** : 3 à 5 cartes de rechange pour remplacer les plus fortes (pièce de combo, tuteur, Game Changer).
  Au-delà, mieux vaut un deuxième deck d'un autre bracket.
- **Après la partie** : en reparler. Gagner trois parties de suite avant le tour 7 n'est pas un 2.
- **Baisser d'un bracket** : remplacer les Game Changers par des cartes plus mesurées (Monologue Tax au lieu de
  Smothering Tithe, Diabolic Tutor au lieu de Demonic Tutor), casser une combo en retirant la pièce qui ne sert qu'à
  boucler, troquer des tuteurs contre de la pioche.
- **Monter sans Game Changer** : couper les cartes à 6 manas ou plus qui ne font pas gagner, ajouter de l'interaction
  bon marché (Swords to Plowshares, Counterspell, Beast Within), doubler les rouages clés.
- **Les anciens termes** : « pour le fun » ≈ 1 ; « précon », « casual » ≈ 2 ; « précon amélioré » ≈ 3 ; « optimisé »,
  « high power » ≈ 4, parfois 5 ; « cEDH », « compétitif » = 5. Le « 75% » (Jason Alt, 2014) décrit une façon de
  construire (efficace sans tout optimiser), pas un niveau. L'échelle de 1 à 10 n'existe plus depuis février 2025 :
  demander le bracket.

## Faire un cut

Il est normal de finir avec 120 à 140 cartes. Pour passer à 99 :
1. ranger les cartes en piles par rôle (terrains, ramp, pioche, réponses, rase-board, plus les catégories du plan) ;
   une carte qui joue deux rôles se met à cheval ;
2. pour chaque carte : « que fait-elle pour la phrase du plan ? » ;
3. retirer la plus faible de chaque pile, plutôt que de vider une seule catégorie ; entre deux cartes qui font la même
   chose, garder la moins chère en mana ;
4. recompter par rapport au gabarit. C'est souvent le plan de jeu qui perd le plus de cartes.
Dans l'Atelier : trier par fonction ou par tag, et enregistrer une version avant de couper.

## Tester et ajuster

- Piocher 7 cartes une dizaine de fois : combien de terrains, que jouer aux tours 2 et 3 ?
- Jouer les premiers tours seul (table de jeu de l'Atelier) ; le simulateur joue 1 000 parties pour mesurer la
  régularité du mana et le tour où sort le commandant.
- Après trois ou quatre vraies parties, remplacer d'abord les cartes jamais lancées et celles qui restent en main.
- Un précon s'améliore une dizaine de cartes à la fois, en jouant entre deux séries de changements.
- Regarder EDHREC une fois le deck construit, pour repérer un oubli, pas pour copier une liste.

## Sortir des listes toutes faites

1. Jouer un commandant populaire autrement que par son thème évident.
2. Jouer une couleur à contre-courant, mais en s'appuyant sur ses vraies forces.
3. Faire marcher un commandant peu joué dont la capacité a du potentiel.
4. Partir d'une idée, et choisir le commandant ensuite.
5. Construire autour d'une carte clé du deck (un « commandant caché »), qu'on va chercher par tuteurs, pioche ou réanimation.

## Erreurs fréquentes

- Dépendre du commandant pour gagner, ou n'avoir aucun plan s'il ne sort pas.
- Un commandant trop cher pour le rythme de la table, ou cinq couleurs pour un premier deck.
- N'avoir qu'une seule condition de victoire.
- Garder des synergies qui ne servent qu'entre elles.
- Jouer moins de 10 cartes de pioche, ou trop peu de réponses.
- Ajouter des cartes fortes ailleurs, mais hors du plan du deck.
- Oublier le bracket de la table : un deck avec 4 Game Changers n'est plus un bracket 3.
- Tout dépenser dans le commandant : une carte à 1 € entourée de bons terrains tourne mieux que l'inverse.
- Recopier une liste populaire avant d'avoir construit la sienne.
- Compter un terrain sans mana comme un terrain.

## Sources

- Atelier MTG, les articles du site : https://atelier-mtg.com/fr/articles/ (`demander.py articles` : ceux qui sont publiés)
  - « Créer un deck Commander (EDH) : la méthode pas à pas » : https://atelier-mtg.com/fr/articles/creer-deck-commander-edh/
  - « Brackets Commander : ce qui change en décembre 2026 » : https://atelier-mtg.com/fr/articles/brackets-commander-decembre-2026/
- Wizards of the Coast, 14 décembre 2026 : « Commander Brackets Beta Update » : https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026
  et « Commander Banned and Restricted Announcement » : https://magic.wizards.com/en/news/announcements/commander-banned-and-restricted-december-14-2026
- Magic-Casual, « Comment créer un deck Commander (EDH) ? » (2020) : https://magic-casual.fr/comment-creer-deck-edh/
- Magic-Casual, « Comment bien choisir ses terrains pour son deck Magic ? » (2019) : https://magic-casual.fr/comment-choisir-terrains-deck-magic/
- Magic-Casual, « 5 méthodes pour créer un deck EDH unique et original » : https://magic-casual.fr/comment-creer-un-deck-edh-original-et-unique/
- zombie33, « L'Art d'optimiser les decks », Magic-Ville, en 4 parties :
  https://www.magic-ville.com/fr/gazette/show_article?ref=594 (puis ref=596, 597 et 598)
- Frank Karsten, sur TCGplayer (en anglais) :
  - « What's an Optimal Mana Curve and Land/Ramp Count for Commander? » (juillet 2022) : https://www.tcgplayer.com/content/article/What-s-an-Optimal-Mana-Curve-and-Land-Ramp-Count-for-Commander/e22caad1-b04b-4f8a-951b-a41e9f08da14/
  - « How to Build Commander Mana Curves: Game Length, Ramp Cost and Competitiveness » (août 2023) : https://www.tcgplayer.com/content/article/How-to-Build-Commander-Mana-Curves-Game-Length-Ramp-Cost-and-Competitiveness/50566e8d-bc0b-457a-bffb-dbb1d5872b7c/
  - « How Many Sources Do You Need to Consistently Cast Your Spells? A 2022 Update » (août 2022) : https://www.tcgplayer.com/content/article/How-Many-Sources-Do-You-Need-to-Consistently-Cast-Your-Spells-A-2022-Update/dc23a7d2-0a16-4c0b-ad36-586fcca03ad8/
  - « How Many Lands Do You Need in Your Deck? An Updated Analysis » (juillet 2022) : https://www.tcgplayer.com/content/article/How-Many-Lands-Do-You-Need-in-Your-Deck-An-Updated-Analysis/cd1c1a24-d439-4a8e-b369-b936edb0b38a/
- Playgroup, « How Many Lands Should a Commander Deck Run? » (données de décembre 2026) : https://playgroup.gg/commander/how-many-lands
