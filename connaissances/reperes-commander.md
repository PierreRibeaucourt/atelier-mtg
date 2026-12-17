# Repères pour construire un deck Commander

Repères tirés de quelques articles de référence (sources en bas de page), réécrits pour l'assistant de l'Atelier.
Ce sont des points de départ, pas des règles : un deck peut s'en écarter pour de bonnes raisons, et les préférences du
joueur passent avant.

## Les 100 cartes

- **Commandant** : 1, ou 2 avec Partenaire (98 cartes + 2 commandants, identité de couleur = celle des deux réunis).
- **Plan de jeu** (synergies, moteur, conditions de victoire) : une trentaine de cartes.
- **Ramp** : une dizaine, en plus des terrains, surtout à 2 manas ou moins (voir Ramp).
- **Pioche** (avantage de cartes) : une dizaine, de préférence répétable.
- **Removal** ciblé : 5 à 10, contresorts compris.
- **Balayages** : environ 5. Plus en contrôle ou avec peu de créatures, moins dans un deck qui remplit la table.
- **Terrains** : 37 par défaut (36 à 38). Moins (34-36) pour un deck rapide aux sorts bon marché, 38-39 pour un
  commandant cher ou des parties longues (voir Nombre de terrains).
- **Le reste** : tuteurs, protection, conditions de victoire supplémentaires.

L'onglet Statistiques compare les fonctions des cartes du deck à ces repères (`python outils/atelier/demander.py stats <deck>`).

## Le commandant

- 2 ou 3 couleurs sont le plus confortable. Avec 4 ou 5, la base de mana devient fragile ; en monocolore, elle est stable mais les options sont moins nombreuses.
- Un coût de 2 à 5 manas. Au-delà, il arrive tard et attire tous les removal.
- Le deck doit pouvoir gagner sans lui : il sera tué, exilé, ou deviendra trop cher à relancer.

## Plan de jeu et conditions de victoire

- On doit pouvoir résumer le plan en une phrase. Le commandant le donne souvent.
- Plusieurs façons de gagner, cohérentes avec le plan : un seul contresort ou un seul removal ne doit pas tout arrêter.
- Du mana infini ou une pioche infinie ne gagnent pas seuls : il faut une carte pour finir.
- Le commandant peut être une condition de victoire, jamais la seule.

## Synergies

Une bonne carte de synergie :
- produit avec les autres plus que la somme de leurs effets ;
- reste utile seule dans le plan du deck ;
- est jouable : coût raisonnable, pas trop fragile.

À éviter : deux cartes qui ne servent qu'entre elles. Deux cartes peuvent aussi se compléter à travers une troisième.
Équilibrer ce qui déclenche et ce qui en profite : dans un deck de sacrifice, il faut des moyens de sacrifier ET des
créatures à sacrifier.

## Ramp

Ce qui aide vraiment à gagner, d'après Playgroup (près de 67 000 parties : joueurs qui avaient la carte dans leurs onze
premières cartes, comparés aux autres) : l'Anneau solaire (Sol Ring) +3,8 points de victoire, une carte de ramp à
2 manas +1 point, un terrain +0,5 point, une carte de ramp à 3 manas ou plus : rien de mesurable. Karsten trouve la
même chose : son optimiseur ne garde aucun artefact à 3 manas (Sphère du commandant). Dans l'ordre, donc :
1. l'Anneau solaire, dans tous les decks ;
2. les artefacts de mana à 2 manas (Arcane Signet, Talismans, Mind Stone) ;
3. les sorts verts à 2 manas qui mettent un terrain en jeu (Rampant Growth, Farseek, Nature's Lore) ;
4. les créatures de mana à 1 mana (Llanowar Elves, Birds of Paradise) : Karsten les juge excellentes, au point qu'un
   deck vert peut en jouer une dizaine avec 38 terrains.

Les cartes à 3 manas (Cultivate, Kodama's Reach) restent utiles à 3 couleurs ou plus, parce qu'elles corrigent les
couleurs, mais ne remplacent pas un terrain. Solidité : les terrains sont rarement détruits, les artefacts craignent les
destructions d'artefacts, les créatures meurent aux balayages.

Ramp et terrains : un artefact de mana seul ne remplace pas un terrain (sans terrain au tour 2, on ne le lance pas).
Il faut 2 ou 3 artefacts de mana, ou 3 ou 4 cartes de ramp ou de pioche à 1 ou 2 manas, pour retirer un terrain.
Un deck qui joue moins de 38 terrains et plus de neuf artefacts de mana gagnerait sans doute à échanger un artefact
contre un terrain (Karsten).

## Nombre de terrains

- **Ce que jouent les joueurs** (Playgroup, 43 721 decks) : 36 terrains en médiane, la moitié des decks entre 34 et 37,
  5 % à 40 ou plus. Médiane 34 sous 2,5 de coût moyen, 37 au-dessus de 3,5.
- **Ce que disent les calculs** (Karsten 2022, des millions de parties simulées) : un commandant à 2-3 manas, 42 terrains
  + Anneau solaire ; à 4 manas, 39 terrains + Anneau solaire + 7 artefacts à 2 manas ; à 5 manas, 39 + 8 ; à 6 manas,
  38 + 9. Parties qui finissent vers le tour 5 : 35 à 38 terrains ; parties au-delà du tour 9 : 38-39 terrains et 13-14
  artefacts de mana.
- **Pourquoi les vraies parties pardonnent** : les mulligans et la pioche en plus. Avec 36 terrains, les joueurs ont
  4 terrains au tour 4 dans 75 % des parties, quand le calcul brut (hypergéométrique) annonce 62 %. Avec 37 terrains et
  la règle de mulligan ci-dessous : 3 terrains au tour 3 dans 96 % des parties, 4 au tour 4 dans 84 %, 5 au tour 5
  dans 66 %.
- **Aucun nombre ne fait gagner davantage** : chez un même joueur, un terrain de plus va avec 0,2 point de victoire en
  moins, trop peu pour en faire une règle. Entre 36 et 39, aucun choix n'est mauvais ; dans le doute, Karsten préfère
  le terrain au sort.
- **La formule de Karsten**, le repère d'un deck : terrains = 31,42 + 3,13 × coût moyen des sorts des 99 − 0,28 × nombre
  de sorts de pioche ou de ramp à 2 manas ou moins. Une carte modale sort // terrain compte pour 0,38 terrain, 0,74 si
  elle est mythique. Un terrain qui ne produit pas de mana ne compte pas.

## Pioche

- De la pioche répétable avant tout : une carte qui pioche une seule fois ne suffit pas.
- Elle doit suivre le plan : une pioche liée aux créatures ne vaut rien dans un deck qui en joue peu.
- En rouge, l'« impulsion » (exiler le dessus de la bibliothèque pour le jouer) compte comme de la pioche.
- Défausser pour piocher fait creuser, mais ne donne pas de carte en plus, sauf si le deck profite de la défausse.

## Removal et balayages

- Removal : polyvalent (plusieurs types de permanents), à 3 ou 4 manas au plus.
- Balayages : choisir ceux qui épargnent son propre plan (contre les petites créatures, contre les grosses, contre tout).
  Ceux qui ne touchent que les adversaires coûtent plus cher, mais rapportent plus.

## Terrains et base de mana

- Un terrain qui arrive engagé doit rapporter quelque chose : une troisième couleur, un regard sur la bibliothèque,
  un effet. Gagner 1 point de vie ne suffit pas.
- La Tour de commandement (Command Tower) va dans tout deck multicolore. Un terrain qui ne produit pas de mana ne compte
  pas dans le total des terrains.
- Petit budget : checklands, painlands, temples (un regard, très bons en Commander), terrains qui demandent de révéler un
  terrain, tri-lands en 4 ou 5 couleurs, Verger exotique (Exotic Orchard), Étendues sauvages en évolution (Evolving Wilds).
- Plus chers : fetchlands, shocklands, dual lands, bondlands (excellents en multijoueur), fastlands (surtout en duel).
- Bouncelands : à éviter, sauf avec des effets de « landfall ». Ils aident à avoir 3 manas au tour 3 ou 4 au tour 4,
  mais une main dont les seuls terrains sont des bouncelands ne produit aucun mana (zombie33).
- Ce que coûte un terrain engagé, mesuré par zombie33 en mana disponible sur les premiers tours : parmi les terrains
  bicolores, les fastlands donnent le plus de mana aux tours 1 à 3 et les checklands aux tours 4 et 5 ; les battlelands
  font mieux que les terrains qui demandent de révéler un terrain.
- Terrains engagés : au plus 5 environ pour un deck rapide qui joue des sorts à 1 mana, au plus 15 pour un deck plus
  lent (Karsten, ramené de 60 à 99 cartes). Avec 10 terrains engagés sur 37, environ un des quatre premiers terrains
  arrive engagé. Un checkland, presque toujours dégagé, compte pour un quart de terrain engagé.
- Terrains incolores (utilitaires) : chacun prend la place d'une source de couleur. Plusieurs passent à 1 ou 2 couleurs ;
  à 4 ou 5 couleurs, ils deviennent un luxe.

### Combien de sources pour chaque couleur (Karsten)

Le nombre de sources d'une couleur ne suit PAS la part de cette couleur dans les coûts : c'est la carte la plus
exigeante qu'on veut lancer à son tour qui le fixe. Karsten vise 90 % des parties pour un sort à 3 manas au tour 3
(89 % + 1 point par mana : 95 % pour un sort à 6 manas), en supposant qu'on a assez de terrains. Pour 37 terrains, en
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
- Lancer un sort plus tard économise peu : {G}{G} au tour 4 plutôt qu'au tour 2, 25 sources au lieu de 28.
- Seul le manque compte : une couleur qui a plus de sources que son seuil n'est pas un défaut.
- À 3 couleurs et plus, il faut choisir : 3 couleurs à 18 sources = 54 sources sur 37 terrains, donc au moins 17 de plus
  apportées par les terrains multicolores. Garder les symboles doubles pour la couleur principale (celle du commandant),
  préférer dans les autres les sorts à un symbole et chers, choisir du ramp qui corrige les couleurs.
- Un exemple : un deck d'elfes de Lathril (37 terrains) avec Llanowar Elves {G} (18 vertes dégagées), Elvish Archdruid
  {1}{G}{G} (26 vertes), Shaman of the Pack {1}{B}{G} (18 de chaque) et Lathril (16 de chaque) : 26 vertes, 18 noires.

Comment compter ses sources (Karsten) :

| Carte | Compte pour |
|---|---|
| Terrain de base, bicolore, tricolore | 1 source de chaque couleur qu'il produit |
| Command Tower | 1 source de chacune de ses couleurs |
| Fetchland qui va chercher des terrains bicolores (Polluted Delta) | 1 source de chaque couleur qu'il peut chercher |
| Fabled Passage, Evolving Wilds, pathways | 1 dans un deck à 2 couleurs, 2/3 de chaque couleur au-delà |
| Exotic Orchard | 3/4 de chaque couleur |
| Carte modale sort // terrain | 0,8 ; 1 si mythique |
| Artefact de mana à 2 manas (Arcane Signet) | 3/4, pour les sorts de 3 manas ou plus |
| Fellwar Stone | 1/2 de chaque couleur |
| Créature de mana (Birds of Paradise) | 1/2, pour les sorts de 2 manas ou plus |
| Sort à 2 manas qui met un terrain en jeu (Rampant Growth) | 3/4, pour les sorts de 3 manas ou plus |
| Sort à 3 manas qui met des terrains en jeu (Cultivate) | 1/2, pour les sorts de 5 manas ou plus |
| Trésor | 1/4 par Trésor, pour les sorts de 3 manas ou plus |

Pour un sort du premier tour, seules comptent les sources qui arrivent dégagées. Dès le tour 2, Karsten compte tous
les terrains, engagés ou non, tant qu'ils restent en nombre raisonnable.

L'Atelier fait ce calcul pour chaque couleur (onglet Statistiques, `demander.py stats`), avec le nombre de terrains du
deck (tableaux de 30 à 44 terrains) : le seuil de chaque carte qui demande la couleur (commandants compris, une source
de plus pour une carte multicolore ; les symboles hybrides et phyrexians ne comptent pas), les sources comptées avec
les poids ci-dessus (sans les Trésors), et la carte la plus exigeante. Confortable : la couleur atteint son seuil ;
juste : il manque 2 sources au plus ; insuffisant au-delà. Il compte tous les terrains, même engagés, y compris pour
les sorts à 1 mana : en Commander, le tour 1 compte peu. Il donne aussi le repère de la formule de Karsten et la chance
d'avoir 4 terrains au tour 4, mulligans compris.

## Garder ou refaire sa main de départ

En multijoueur, le premier mulligan est gratuit (on remélange et on repioche 7 cartes, sans en mettre dessous).
Playgroup (344 774 mains gardées) : les joueurs gardent le plus souvent 3 terrains (41 %), puis 2 (27 %) et 4 (21 %).
Victoires selon les terrains de la main gardée (parties de 4 à 6 joueurs) : 0 terrain 18 %, 1 terrain 25 %, 2 à
5 terrains 28 %, 6 terrains 24 %, 7 terrains 25 %. D'où la règle :
- avec le mulligan gratuit, refaire toute main de 0, 1, 6 ou 7 terrains, et une main de 2 terrains sans ramp ni sort à
  1 ou 2 manas ;
- ensuite, garder toute main de 2 à 5 terrains : chaque nouveau mulligan coûte une carte ;
- une main d'un seul terrain se refait presque toujours ; Karsten ne fait une exception qu'avec l'Anneau solaire.

En duel (pas de mulligan gratuit, pas de pioche au premier tour pour celui qui commence), il faut plus de sources :
pour un sort à 3 manas, 18 avec un symbole et 28 avec deux, contre 17 et 26 en multijoueur (37 terrains). Le joueur
qui commence a 3 terrains au tour 3 dans 86 % des parties.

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

Règles officielles de Wizards (bêta de février 2025), à vérifier si une annonce plus récente les a changées :
- **1 Exhibition** : deck à thème, très décontracté. Aucun Game Changer, aucune combo infinie à 2 cartes, aucun tour
  supplémentaire, aucune destruction massive de terrains, très peu de tuteurs.
- **2 Core** : niveau d'un précon actuel, parties de 9 tours ou plus. Mêmes interdits ; les tours supplémentaires sont
  rares et jamais enchaînés, les tuteurs rares.
- **3 Upgraded** : au-dessus d'un précon, chaque carte choisie. 3 Game Changers au plus ; pas de combo infinie à 2 cartes
  dans les premiers tours (avant le 6e environ) ; pas de destruction massive de terrains ; tours supplémentaires rares et
  jamais enchaînés.
- **4 Optimized** : tout est permis, sans être un deck de tournoi.
- **5 cEDH** : compétitif, construit pour le méta des tournois.

Destruction massive de terrains : détruire, exiler, renvoyer en main, garder engagés ou changer le mana d'au moins
4 terrains par joueur (par exemple Armageddon, Blood Moon, Winter Orb). C'est l'intention qui compte : un deck très fort
sans Game Changer se joue dans un bracket plus haut. À une même table, un bracket d'écart passe, deux non.

La liste des Game Changers change régulièrement : l'Atelier la relit chaque jour
(`python outils/atelier/demander.py bracket <deck> --gc`).

## Faire un cut

- Ranger les cartes en piles par rôle : ramp, pioche, removal, et les thèmes du deck. Une carte peut aller dans deux piles.
- Pour chaque carte : « que fait-elle dans ce deck ? ».
- Retirer la plus faible de chaque pile, plutôt que de vider une seule catégorie.

## Sortir des listes toutes faites

1. Jouer un commandant populaire autrement que par son thème évident.
2. Jouer une couleur à contre-courant, mais en s'appuyant sur ses vraies forces.
3. Faire marcher un commandant peu joué dont la capacité a du potentiel.
4. Partir d'une idée, et choisir le commandant ensuite.
5. Construire autour d'une carte clé du deck (un « commandant caché »), qu'on va chercher par tuteurs, pioche ou réanimation.

## Erreurs fréquentes

- Dépendre du commandant pour gagner.
- N'avoir qu'une seule condition de victoire.
- Garder des synergies qui ne servent qu'entre elles.
- Jouer moins de 10 cartes de pioche, ou trop peu de removal.
- Ajouter des cartes fortes ailleurs, mais hors du plan du deck.
- Recopier une liste populaire avant d'avoir construit la sienne.
- Compter un terrain sans mana comme un terrain.

## Sources

- Magic-Casual, « Comment créer un deck Commander (EDH) ? » (2020) : https://magic-casual.fr/comment-creer-deck-edh/
- Magic-Casual, « Comment bien choisir ses terrains pour son deck Magic ? » (2019) : https://magic-casual.fr/comment-choisir-terrains-deck-magic/
- Magic-Casual, « 5 méthodes pour créer un deck EDH unique et original » : https://magic-casual.fr/comment-creer-un-deck-edh-original-et-unique/
- zombie33, « L'Art d'optimiser les decks », Magic-Ville, en 4 parties :
  https://www.magic-ville.com/fr/gazette/show_article?ref=594 (puis ref=596, 597 et 598)
- Wizards of the Coast, « Introducing Commander Brackets Beta » (11 février 2025) : https://magic.wizards.com/en/news/announcements/introducing-commander-brackets-beta
- Frank Karsten, sur TCGplayer (en anglais) :
  - « What's an Optimal Mana Curve and Land/Ramp Count for Commander? » (juillet 2022) : https://www.tcgplayer.com/content/article/What-s-an-Optimal-Mana-Curve-and-Land-Ramp-Count-for-Commander/e22caad1-b04b-4f8a-951b-a41e9f08da14/
  - « How to Build Commander Mana Curves: Game Length, Ramp Cost and Competitiveness » (août 2023) : https://www.tcgplayer.com/content/article/How-to-Build-Commander-Mana-Curves-Game-Length-Ramp-Cost-and-Competitiveness/50566e8d-bc0b-457a-bffb-dbb1d5872b7c/
  - « How Many Sources Do You Need to Consistently Cast Your Spells? A 2022 Update » (août 2022) : https://www.tcgplayer.com/content/article/How-Many-Sources-Do-You-Need-to-Consistently-Cast-Your-Spells-A-2022-Update/dc23a7d2-0a16-4c0b-ad36-586fcca03ad8/
  - « How Many Lands Do You Need in Your Deck? An Updated Analysis » (juillet 2022) : https://www.tcgplayer.com/content/article/How-Many-Lands-Do-You-Need-in-Your-Deck-An-Updated-Analysis/cd1c1a24-d439-4a8e-b369-b936edb0b38a/
- Playgroup, « How Many Lands Should a Commander Deck Run? » (données de décembre 2026) : https://playgroup.gg/commander/how-many-lands
