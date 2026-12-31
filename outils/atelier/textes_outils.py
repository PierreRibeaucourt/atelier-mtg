"""Sous chaque outil du site (fr/outils/<adresse>/, site_atelier.py › outils) : « Comment fonctionne cet outil », puis
ses questions fréquentes (reprises en FAQPage dans les données structurées de la page).

Ces textes décrivent les calculs d'app.js (blocCommandants, blocPrecons, blocGabarit, blocTerrains, blocAnalyse,
blocBracket, blocDeckTerrains, blocOriginalite) et des fichiers qui les nourrissent (commandants.py, precons.py,
base_telephone.py, terrains.py, bracket.py, serveur/originalite.py) : à relire quand l'un d'eux change. Les règles des brackets y sont datées (outil
« bracket » et « analyse ») : à mettre à jour à chaque révision de Wizards, comme l'article « Évaluer la puissance de
son deck ».

Écriture : [[Nom anglais|Nom français]] (ou [[Nom anglais]]) est une carte citée, montrée au survol comme dans les
articles ; les espaces insécables de la typographie française sont posées par html(). Phrases de rédacteur, simples et
liées ; pourcentages collés au nombre (75%), pas de tiret long.
"""
import re

INSECABLE = "\u00a0"

SCRYFALL = "https://scryfall.com/"
TAGGER = "https://tagger.scryfall.com/"
EDHREC = "https://edhrec.com/commanders"
ARCHIDEKT = "https://archidekt.com/"
SPELLBOOK = "https://commanderspellbook.com/"
PLAYGROUP = "https://playgroup.gg/commander/how-many-lands"
KARSTEN_SOURCES = ("https://www.tcgplayer.com/content/article/How-Many-Sources-Do-You-Need-to-Consistently-Cast-Your-Spells-A-2022-Update/"
                   "dc23a7d2-0a16-4c0b-ad36-586fcca03ad8/")
KARSTEN_TERRAINS = ("https://www.tcgplayer.com/content/article/What-s-an-Optimal-Mana-Curve-and-Land-Ramp-Count-for-Commander/"
                    "e22caad1-b04b-4f8a-951b-a41e9f08da14/")
WIZARDS_BRACKETS = "https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026"
MTGJSON = "https://mtgjson.com/"
WIZARDS_FOUNDATIONS = "https://magic.wizards.com/fr/news/announcements/foundations-commander-decklists"

ARTICLE_BASE_MANA = "/fr/articles/base-de-mana-commander/"
ARTICLE_BRACKETS = "/fr/articles/brackets-commander-decembre-2026/"
OUTIL = "/fr/outils/{}/"


def lien(texte, adresse):
    """Un lien du texte : vers une autre page du site, ou une source, ouverte à côté."""
    dehors = adresse.startswith("http")
    return f'<a href="{adresse}"' + (' target="_blank" rel="noopener"' if dehors else "") + f">{texte}</a>"


def outil(texte, adresse):
    return lien(texte, OUTIL.format(adresse))


def html(t):
    """Le texte prêt pour la page : les cartes citées, puis la typographie française (pas de « ? », « : » ni « » » seul
    en début de ligne, comme app.js › insecables ; jamais d'espace avant « % »)."""
    def carte(m):
        en, fr = m.group(1), m.group(2) or m.group(1)
        return f'<span class="nc" data-apercu="{en}">{fr}</span>'
    t = re.sub(r"[ \t\r\n]+", " ", t).strip()          # pas split() : il couperait aussi les insécables
    t = re.sub(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]", carte, t)
    t = re.sub(r"(\d)[ \u00a0\u202f]+%", r"\1%", t)
    t = re.sub(r" ([?!:;»])", INSECABLE + r"\1", t)
    return t.replace("« ", "«" + INSECABLE)


# les liens vers les autres outils et les articles, repris dans plusieurs textes
ANALYSE = outil("Analyse d'une liste", "analyse-de-deck")
TERRAINS_DECK = outil("Terrains d'un deck", "terrains-de-deck")
BRACKET = outil("Bracket d'un deck", "bracket-de-deck")
GABARIT = outil("Gabarit des 100 cartes", "gabarit-100-cartes")
BASE_MANA = lien("Créer sa base de mana en Commander", ARTICLE_BASE_MANA)
TOUR = "[[Command Tower|Tour de commandement]]"


# bloc (data-bloc de l'outil) : {methode : le HTML de « Comment fonctionne cet outil », faq : [(question, réponse HTML)]}
# Sa réécriture du 2026-12-21, appliquée telle quelle (liens, cartes citées, tirets et pourcentages réparés).
TEXTES = {
    "commandants": dict(
        methode=f"""
<p>L'outil regroupe toutes les cartes autorisées comme commandant : les créatures, véhicules et vaisseaux légendaires,
ainsi que les planeswalkers dont le texte le permet. Cela représente plus de 3 700 commandants solos, auxquels
s'ajoutent toutes les paires légales : deux partenaires, deux « amis pour toujours », un commandant associé à un Passé
(<em>Background</em>), le Docteur et son compagnon, ou deux cartes conçues pour être jouées en duo. Les cartes, leurs
textes et leurs prix proviennent de {lien("Scryfall", SCRYFALL)}, la base de données de référence pour Magic.</p>
<p>Les couleurs sélectionnées correspondent à l'identité couleur exacte du commandant, et non à un plafond. Si vous
cochez le bleu et le noir, l'outil affiche uniquement les commandants bicolores bleu-noir (sans les mono-bleus ni les
mono-noirs) : en Commander, votre commandant doit réunir toutes les couleurs que vous souhaitez intégrer à votre deck.
Le symbole incolore affiche uniquement les commandants sans aucune couleur.</p>
<p>Les styles de jeu reposent sur {lien("Scryfall Tagger", TAGGER)}, un projet collaboratif qui décrit la fonction de
chaque carte à l'aide d'étiquettes. Chaque style regroupe plusieurs étiquettes proches : par exemple, « Cimetière »
réunit la réanimation, l'auto-meule et les synergies liées au cimetière, tandis que « Sacrifice » rassemble les moteurs
de sacrifice et les effets déclenchés à la mort d'une créature. Un même commandant peut donc appartenir à plusieurs
styles. Pour le style « Tribu », l'outil identifie le type de créature soutenu par le commandant ; s'il en soutient
plusieurs, il retient celui qui offre le plus de cartes à 2 € maximum dans ses couleurs.</p>
<p>La popularité s'appuie sur le classement {lien("EDHREC", EDHREC)} des commandants les plus joués au cours des deux
dernières années. L'outil conserve uniquement l'ordre de ce classement, où chaque paire possède son propre rang
([[Tymna the Weaver|Tymna]] et [[Kraum, Ludevic's Opus|Kraum]] joués en duo ne comptent pas pour
[[Tymna the Weaver|Tymna]] jouée seule). Les cinq barres découpent ce classement en tranches de 20% : cinq barres
désignent les 20% des commandants les plus joués. Les commandants absents de ce classement apparaissent ensuite, triés
selon la popularité générale de la carte tous decks confondus. Enfin, les paires théoriquement légales mais quasiment
jamais jouées reçoivent la même note que le commandant classé juste devant elles, afin de ne pas fausser l'échelle pour
les autres cartes.</p>
<p>La case « Sortis depuis un an » ne garde que les commandants imprimés pour la première fois au cours des douze
derniers mois. Avec le tri « Les plus joués », elle donne les nouveautés qui ont le plus de succès, et la liste change
à chaque extension.</p>
<p>Le prix affiché correspond à l'édition la moins chère du commandant sur Cardmarket (actualisée chaque jour via
Scryfall), ou à la somme des deux cartes pour une paire. Il n'indique pas le budget du deck complet. Le badge « Game
Changer » signale les commandants inscrits sur la liste officielle de Wizards of the Coast, qui placent le deck au
minimum en bracket 3. Les cartes <em>Universes Beyond</em> (Marvel, Final Fantasy, Le Seigneur des Anneaux…) sont
masquées par défaut, sauf si vous cochez leur case ; un commandant également imprimé dans une édition Magic classique
n'est pas considéré comme <em>Universes Beyond</em>.</p>""",
        faq=[
            ("Pourquoi les commandants mono-bleus disparaissent-ils quand je coche le bleu et le noir ?",
             "<p>Le filtre cherche l'identité couleur exacte du commandant. Un commandant mono-bleu n'autorise que des "
             "cartes bleues (et incolores) dans son deck : il ne permet donc pas de jouer un deck bleu-noir. Pour voir les "
             "commandants mono-bleus, cochez uniquement le bleu.</p>"),
            ("Comment l'outil sait-il qu'un commandant joue les jetons ou le cimetière ?",
             "<p>Il s'appuie sur les étiquettes collaboratives de Scryfall Tagger attribuées à chaque carte, chaque style "
             "regroupant plusieurs étiquettes proches. Si une carte très récente n'a pas encore reçu d'étiquette, le "
             "commandant reste visible lorsqu'aucun filtre de style n'est sélectionné.</p>"),
            ("D'où vient la popularité ?",
             "<p>Elle provient du classement EDHREC des commandants les plus joués sur les deux dernières années, dont "
             "l'outil reprend l'ordre. Chaque paire y est classée séparément, et les commandants absents de ce classement "
             "apparaissent à la suite.</p>"),
            ("Le prix affiché, c'est celui du deck ?",
             "<p>Non, il s'agit uniquement du prix de la carte du commandant (ou des deux cartes pour une paire), dans sa "
             "version la moins chère sur Cardmarket. Le coût du deck dépendra des 99 cartes choisies pour l'accompagner : "
             f"l'outil {ANALYSE} vous permettra de le calculer une fois votre liste prête.</p>"),
            ("Pourquoi n'y a-t-il pas de filtre « pour débuter » ?",
             "<p>Aucun critère objectif ne permet de déduire d'une carte qu'elle est simple à prendre en main : un texte "
             "de trois lignes peut piloter un deck complexe et redoutable, comme "
             "[[Kinnan, Bonder Prodigy|Kinnan, prodige brideur]]. Plutôt que d'attribuer une note arbitraire, l'outil "
             "affiche des données mesurables : couleurs, style, valeur de mana, prix et popularité. Viser un commandant "
             "populaire reste toutefois un bon repère pour débuter, car vous trouverez facilement des listes et des "
             "guides pour vous accompagner.</p>"),
            ("Les paires de commandants sont-elles toutes là ?",
             "<p>Oui : celles présentes sur EDHREC, les duos conçus pour être joués ensemble, ainsi que toutes les "
             "combinaisons autorisées par les règles. La case « Deux commandants » permet de n'afficher que les paires, "
             "dont l'identité couleur additionne celles des deux cartes.</p>"),
        ]),

    "gabarit": dict(
        methode=f"""
<p>Cet outil répartit les 100 cartes d'un deck Commander par rôle : le commandant, les terrains, la ramp (accélération
de mana), la pioche, les réponses ciblées et les rase-board. Les emplacements restants forment votre plan de jeu,
c'est-à-dire vos synergies, vos menaces et vos conditions de victoire.</p>
<p>Chaque rôle possède une fourchette recommandée, dont la grille retient la valeur centrale. Ces repères croisent les
modèles populaires de la communauté (comme celui de <em>The Command Zone</em>) avec deux études : les simulations de
{lien("Frank Karsten", KARSTEN_TERRAINS)} sur le nombre optimal de terrains et de sources de ramp, et les données de
{lien("Playgroup", PLAYGROUP)} portant sur plus de 43 000 decks réels (où la médiane est de 36 terrains). Pour un deck
équilibré, on obtient 36 à 38 terrains, 9 à 11 cartes de ramp, 10 à 12 moteurs de pioche, 8 à 10 réponses ciblées et 2
à 4 rase-board, ce qui laisse une trentaine de cartes pour le plan de jeu.</p>
<p>Le choix du style ajuste ces proportions. Un deck <strong>agressif</strong> réduit les terrains (34 à 36) et
l'interaction (0 à 2 rase-board) pour laisser près de 37 places à ses menaces. À l'inverse, un deck
<strong>contrôle</strong> monte à 37 à 39 terrains, 10 à 12 réponses ciblées et 4 à 6 rase-board, concentrant son plan
de jeu en une vingtaine de cartes. Le style sélectionné ici est également repris dans les outils {ANALYSE} et
{TERRAINS_DECK}.</p>
<p>En pratique, beaucoup de cartes remplissent deux fonctions : le [[Mulldrifter|Vagabond des pensées]] fait piocher
tout en fournissant un bloqueur, et un elfe à mana accélère votre sortie tout en renforçant une synergie tribale Elfes.
Pour rester lisible, la grille ne compte chaque carte qu'une seule fois, mais une liste réelle peut dépasser un quota
sans affaiblir le reste grâce à ces cartes polyvalentes.</p>
<p>Sélectionner un rôle affiche quatre exemples de cartes dans vos couleurs. Il s'agit des cartes les plus jouées de
cette catégorie sur EDHREC à 2 € maximum (un peu plus pour les commandants si le choix manque), hors <em>Game
Changers</em> et <em>Universes Beyond</em> : l'objectif est de proposer des valeurs sûres et accessibles, pas une liste
optimisée pour la compétition. Les cartes de vos couleurs apparaissent en priorité, complétées par des cartes incolores
si nécessaire. Chaque carte ne figure que dans son rôle principal : le [[Path to Exile|Chemin vers l'exil]] est ainsi
classé parmi les réponses ciblées, même s'il fait chercher un terrain à l'adversaire.</p>
<p>Ces catégories reposent sur les étiquettes collaboratives de {lien("Scryfall Tagger", TAGGER)} :</p>
<ul>
<li><strong>Ramp :</strong> artefacts à mana (« cailloux »), créatures à mana, réducteurs de coût, générateurs de
Trésors et sorts cherchant un terrain.</li>
<li><strong>Pioche :</strong> pioche directe, moteurs d'avantage en cartes et sorts renouvelant toute la main.</li>
<li><strong>Réponses ciblées :</strong> destructions ou exils ciblés (<em>removal</em>) et contresorts.</li>
</ul>
<p>Le lien sous les exemples ouvre la recherche avancée sur l'ensemble des cartes de ce rôle à 2 € maximum.</p>""",
        faq=[
            ("Pourquoi conseiller 37 terrains, alors que beaucoup de decks n'en jouent que 33 ou 34 ?",
             "<p>En dessous de 36 terrains, les mains de départ manquant de mana deviennent fréquentes. Frank Karsten "
             "déconseille de descendre sous 37 terrains pour un deck standard, et la moitié des listes étudiées par "
             "Playgroup en comptent entre 34 et 37. Un deck au coût moyen très bas et riche en ramp à 1 ou 2 manas peut "
             f"toutefois en jouer moins : l'outil {TERRAINS_DECK} calcule le nombre adapté à votre liste, et l'article "
             f"{BASE_MANA} détaille ces chiffres.</p>"),
            ("Une carte qui pioche et accélère le mana compte-t-elle deux fois ?",
             "<p>Pas dans cette grille, où chaque case représente une carte sur les 100 du deck. En revanche, l'outil "
             f"{ANALYSE} comptabilise chaque carte dans tous ses rôles pour mieux refléter le fonctionnement réel d'un "
             "deck. Les fourchettes recommandées restent valables dans les deux cas.</p>"),
            ("Quel style choisir ?",
             "<p>Choisissez <strong>agressif</strong> si votre deck cherche à gagner vite par le combat avant que la table "
             "ne s'installe, ou <strong>contrôle</strong> s'il vise à gérer les menaces pour l'emporter en fin de partie. "
             "Dans tous les autres cas, restez sur <strong>équilibré</strong> : c'est le profil par défaut, adapté à la "
             "majorité des decks.</p>"),
            ("Pourquoi les exemples ne montrent-ils pas les meilleures cartes du format ?",
             "<p>Les exemples sont plafonnés à 2 € et excluent les <em>Game Changers</em> ainsi que les cartes "
             "<em>Universes Beyond</em>, afin de garantir une base abordable et adaptée à toutes les tables pour un "
             "premier deck. Le lien sous les exemples ouvre la recherche avancée, où vous pouvez retirer cette limite de "
             "prix.</p>"),
            ("Et avec deux commandants ?",
             "<p>Le second commandant occupe un emplacement du plan de jeu : le deck se compose alors de vos deux "
             "commandants accompagnés de 98 cartes, et son identité couleur réunit celles des deux cartes.</p>"),
        ]),

    "terrains": dict(
        methode=f"""
<p>Cet outil classe tous les terrains produisant au moins deux couleurs par grandes familles (<em>shocklands</em>,
<em>checklands</em>, <em>fetchlands</em>, <em>triomes</em>…) à partir de leur texte officiel (texte Oracle). Il inclut
également les meilleurs terrains capables de produire n'importe quelle couleur (comme la {TOUR} ou le
[[Exotic Orchard|Verger exotique]]), ainsi que ceux qui vont chercher un terrain de base (comme la
[[Prismatic Vista|Vue prismatique]]). Les terrains utilitaires monocolores, qui ne servent pas à fixer vos couleurs, ne
figurent pas ici.</p>
<p>Chaque famille reçoit une note sur 10 correspondant à celle de son meilleur terrain entrant dans votre budget. Cette
note repose à parts égales sur deux critères :</p>
<ol>
<li><strong>L'arrivée en jeu (5 points) :</strong> un terrain qui arrive dégagé sans contrepartie obtient tous les
points. Un <em>shockland</em> en perd une fraction à cause des 2 points de vie demandés, tandis qu'un terrain arrivant
systématiquement engagé sans avantage supplémentaire perd plus de la moitié des points, car il retarde vos sorts d'un
tour.</li>
<li><strong>La couverture des couleurs (5 points) :</strong> ce score mesure la part des couleurs de votre deck produite
par le terrain. Dans un deck tricolore, un terrain bicolore ne couvre que deux couleurs sur trois, alors que la {TOUR}
les fournit toutes.</li>
</ol>
<p>L'intérêt de certaines familles varie selon la liste : un <em>checkland</em> n'arrive dégagé que si vous contrôlez
déjà un terrain du bon sous-type, et un <em>battleland</em> exige deux terrains de base en jeu. Sans liste à analyser,
cet outil évalue les familles pour un deck standard comptant une douzaine de terrains de base et une dizaine de terrains
typés. L'outil {TERRAINS_DECK} reprend ce calcul sur mesure à partir de votre liste complète.</p>
<p>Les prix proviennent de Cardmarket (édition la moins chère de chaque terrain, mise à jour quotidiennement via
{lien("Scryfall", SCRYFALL)}). Le plafond choisi s'applique par carte : si aucun terrain d'une famille n'entre dans
votre budget, la famille reste affichée en grisé avec sa fourchette de prix. Chaque famille présente trois exemples
respectant votre budget, choisis parmi les plus joués sur EDHREC à raison d'un terrain par combinaison de couleurs (ce
qui permet de couvrir des paires variées en quatre ou cinq couleurs). La catégorie « Toutes couleurs » affiche quant à
elle tous les terrains entrant dans votre budget.</p>
<p>Enfin, certains terrains aux contraintes trop lourdes sont écartés : la [[Forbidden Orchard|Cerisaie interdite]]
(qui donne des jetons de créature à vos adversaires), le [[Opal Palace|Palais d'opale]] (qui demande un mana
supplémentaire chaque fois qu'il produit une couleur), ainsi que les terrains réservés à un seul type de carte
(créatures ou artefacts uniquement). Les éditions <em>Universes Beyond</em> n'apparaissent que si vous cochez la case
dédiée.</p>""",
        faq=[
            ("Que veut dire la note sur 10 ?",
             "<p>Elle évalue le meilleur terrain de la famille accessible dans votre budget : la moitié de la note juge sa "
             "capacité à arriver dégagé, et l'autre moitié la part des couleurs de votre deck qu'il couvre. Un 10/10 "
             f"désigne un terrain dégagé sans condition qui produit toutes vos couleurs, comme la {TOUR}.</p>"),
            ("Pourquoi les triomes sont-ils notés si bas alors qu'ils donnent trois couleurs ?",
             "<p>Parce qu'ils arrivent toujours engagés, ce qui décale vos sorties d'un tour. Leur note remonte nettement "
             f"dans l'outil {TERRAINS_DECK} lorsque votre liste contient des cartes capables d'aller chercher leurs "
             "sous-types de terrain (comme [[Farseek|Cherchauloin]], les <em>fetchlands</em> ou les cartes avec "
             "recyclage de terrain).</p>"),
            ("Pourquoi une famille est-elle grisée ?",
             "<p>Aucun terrain de cette famille ne respecte le prix maximum sélectionné. Sa fourchette de prix reste tout "
             "de même indiquée à titre de repère.</p>"),
            ("Pourquoi la Cerisaie interdite n'apparaît-elle jamais ?",
             "<p>Elle crée une créature pour un adversaire chaque fois que vous l'engagez pour du mana. Selon les decks en "
             "face, ce défaut peut s'avérer très dangereux : l'outil l'exclut donc de ses recommandations "
             "générales.</p>"),
            ("Les prix sont-ils à jour ?",
             "<p>Il s'agit des prix Cardmarket actualisés chaque jour par Scryfall pour l'édition la moins chère de chaque "
             "carte. Un écart de quelques centimes reste possible au moment de l'achat.</p>"),
            ("Quelle différence avec l'outil Terrains d'un deck ?",
             "<p>Ici, l'outil ne connaît que vos couleurs et note chaque famille pour un deck générique. "
             f"{TERRAINS_DECK} analyse l'intégralité de votre liste (symboles colorés de vos sorts, ramp, cartes cherchant "
             "des terrains) pour composer votre base de mana carte par carte dans une enveloppe budgétaire "
             "globale.</p>"),
        ]),

    "analyse": dict(
        methode=f"""
<p>Collez directement votre liste exportée depuis Archidekt, Moxfield, ManaBox, MTG Arena, MTGO, Forge, XMage, Cockatrice,
Deckstats, TappedOut, MTGGoldfish ou Magic-Ville, ou saisissez simplement une carte par ligne. L'outil ignore la réserve et les cartes de côté (<em>Sideboard</em>,
<em>Maybeboard</em>) et identifie automatiquement votre commandant grâce à la section ou au marqueur propre à chaque
site. Les cartes sont reconnues en français comme en anglais via la base {lien("Scryfall", SCRYFALL)} ; celles qui
n'ont pas pu être identifiées sont signalées sous le résultat.</p>
<p>L'outil classe ensuite chaque carte par fonction à partir des étiquettes collaboratives de
{lien("Scryfall Tagger", TAGGER)} : terrains, ramp, pioche, réponses ciblées (<em>removal</em> et contresorts) et
rase-board. Une carte polyvalente est comptée dans chacun de ses rôles : une créature qui produit du mana et fait
piocher apparaît donc dans les deux catégories. En revanche, un terrain ne compte que comme terrain, et un rase-board
n'est jamais classé parmi les réponses ciblées. Les cartes qui n'entrent dans aucune de ces catégories rejoignent les
« Autres cartes », qui représentent votre plan de jeu.</p>
<p>Chaque total est comparé aux fourchettes du {GABARIT} selon le style choisi (agressif, équilibré ou contrôle). Un
écart n'est pas forcément un défaut, mais plutôt un point à vérifier : ne jouer que 6 cartes de pioche peut par exemple
suffire si votre commandant fait déjà piocher à chaque tour.</p>
<p>L'outil détecte également les cartes bannies en Commander ainsi que les <em>Game Changers</em> (selon la liste
officielle de Wizards of the Coast sur Scryfall, en distinguant le mana rapide) pour estimer un bracket minimum :</p>
<ul>
<li><strong>Aucun Game Changer :</strong> brackets 1 et 2 possibles.</li>
<li><strong>1 à 3 Game Changers (sans mana rapide) :</strong> bracket 3 minimum.</li>
<li><strong>Jusqu'à 6 Game Changers (dont 3 cartes de mana rapide au maximum) :</strong> bracket 4 minimum.</li>
<li><strong>Au-delà :</strong> bracket 5.</li>
</ul>
<p>Ce calcul ne tient compte que des <em>Game Changers</em> : les combos à deux cartes et les tours supplémentaires,
susceptibles de faire grimper ce palier, sont évalués par l'outil {BRACKET}.</p>
<p>Le prix total additionne le tarif Cardmarket de chaque carte (quantités comprises) dans son édition la moins chère,
actualisé chaque jour par Scryfall.</p>
<p>L'ensemble du calcul s'effectue localement dans votre navigateur : votre liste n'est envoyée sur aucun serveur. Le
bouton « Voir le deck en détail » ouvre ensuite la fiche complète du deck dans l'Atelier sans créer de compte
(statistiques, base de mana, combos et bracket), en transmettant simplement la liste dans l'adresse URL de la page. Si
vous êtes connecté à votre compte, vous pouvez aussi sélectionner directement l'un de vos decks enregistrés.</p>""",
        faq=[
            ("Pourquoi une de mes cartes n'est-elle pas comptée dans la ramp ou la pioche ?",
             "<p>L'outil se base sur les étiquettes de Scryfall Tagger : si la carte ne possède pas l'étiquette "
             "correspondante, elle bascule dans « Autres cartes ». Les cartes recto-verso « sort // terrain » sont "
             "évaluées selon leur face avant (le sort).</p>"),
            ("Pourquoi le total des rôles dépasse-t-il le nombre de cartes du deck ?",
             "<p>Parce qu'une carte polyvalente est comptabilisée dans chacune de ses fonctions : une créature qui produit "
             "du mana et fait piocher compte à la fois en ramp et en pioche. Ce choix est volontaire, car de nombreuses "
             "cartes assurent plusieurs rôles en partie.</p>"),
            ("Pourquoi ce bracket diffère-t-il parfois de celui indiqué par l'outil Bracket d'un deck ?",
             f"<p>Ici, seuls les <em>Game Changers</em> sont pris en compte. L'outil {BRACKET} recherche en plus les "
             "combos à deux cartes, les sorts de tour supplémentaire et la destruction massive de terrains : il peut donc "
             "indiquer un bracket plus élevé, mais jamais plus bas.</p>"),
            ("Pourquoi le prix diffère-t-il de celui affiché sur Moxfield ou Archidekt ?",
             "<p>L'outil retient systématiquement l'édition la moins chère de chaque carte en euros sur Cardmarket, tandis "
             "que Moxfield et Archidekt comptent souvent le prix d'une édition spécifique ou affichent les tarifs du "
             "marché américain en dollars.</p>"),
            ("Ma liste est-elle enregistrée quelque part ?",
             "<p>Non. L'analyse se fait localement dans votre navigateur, et la page « Voir le deck en détail » conserve "
             "la liste directement dans son adresse URL. Seule cette page détaillée transmet le nom de vos cartes le "
             "temps d'interroger la base de combos.</p>"),
            ("Quelles listes l'outil accepte-t-il ?",
             "<p>Les exports d'Archidekt, Moxfield, ManaBox, MTG Arena, MTGO, Forge, XMage, Cockatrice, Deckstats, TappedOut, "
             "MTGGoldfish et Magic-Ville, fichiers .dck, .cod et .dek compris, ainsi qu'une simple liste "
             "d'une carte par ligne (avec ou sans le nombre d'exemplaires). L'icône « ? » à côté du champ de saisie "
             "indique comment signaler votre commandant.</p>"),
        ]),

    "bracket": dict(
        methode=f"""
<p>Le bouton ouvre directement votre liste sur l'onglet Bracket de l'Atelier, sans compte requis. Votre deck n'est pas
enregistré sur un serveur : la liste est encodée directement dans l'adresse URL de la page.</p>
<p>L'Atelier évalue votre deck (commandant compris) selon les règles officielles des brackets publiées par Wizards of
the Coast dans leur {lien("version du 14 décembre 2026", WIZARDS_BRACKETS)}. Il vérifie cinq critères :</p>
<ul>
<li><strong>Les Game Changers</strong> (liste officielle via Scryfall) : interdits en brackets 1 et 2, limités à trois
en bracket 3 et à six en bracket 4.</li>
<li><strong>Le mana rapide</strong> (parmi les <em>Game Changers</em>, comme l'[[Mana Vault|Arche de mana]]) : interdit
jusqu'au bracket 3 et limité à trois cartes en bracket 4.</li>
<li><strong>Les combos à deux cartes</strong> : interdits jusqu'au bracket 3.</li>
<li><strong>Les cartes de tours supplémentaires</strong> : une seule autorisée jusqu'au bracket 3.</li>
<li><strong>La destruction massive de terrains</strong> : réservée au bracket 5.</li>
</ul>
<p>La détection des combos repose sur {lien("Commander Spellbook", SPELLBOOK)}, la base de données collaborative de
référence. L'Atelier lui envoie le nom de vos cartes pour compter tous les combos dont les deux pièces figurent dans
votre liste. <em>Commander Spellbook</em> signale également les cartes bannies, la destruction massive de terrains et
les tours supplémentaires, que l'Atelier complète en analysant lui-même le texte des cartes.</p>
<p>Le résultat indique le plus petit bracket dont votre liste respecte toutes les restrictions, d'où la mention « au
minimum ». Les règles de Wizards tiennent aussi compte de l'intention de construction et du tour auquel le deck peut
gagner, deux éléments impossibles à déduire d'une simple liste : un deck sans <em>Game Changer</em> ni combo peut tout à
fait évoluer en bracket 3 grâce à des synergies poussées et une base de mana soignée. D'ailleurs, les brackets 1 et 2
partagent exactement les mêmes limites techniques ; seule l'intention les différencie.</p>
<p>L'onglet affiche ensuite un tableau récapitulatif croisant chaque critère avec les cinq brackets : vous y voyez les
totaux de votre deck, les plafonds autorisés et, en rouge, ce qui empêche votre liste de descendre dans un bracket
inférieur. Le détail des cartes et des combos retenus apparaît juste en dessous, en commençant par ceux qui font monter
le bracket du deck.</p>
<p>Plus bas, l'onglet liste aussi les cartes que les brackets ne limitent pas mais qui fâchent souvent la table : les
terrains bloqués, les taxes, la pioche punie et les verrous, d'après les fonctions des cartes recensées par Scryfall
Tagger. Elles ne changent pas le bracket : ce sont les cartes à annoncer avant la partie.</p>""",
        faq=[
            ("Pourquoi afficher « au minimum » ?",
             "<p>Parce qu'une liste de cartes ne suffit pas à résumer la puissance réelle d'un deck. Le système des "
             "brackets évalue aussi l'intention du joueur et la vitesse à laquelle le deck peut l'emporter. L'outil "
             "indique donc le palier plancher imposé par vos cartes : votre deck peut se jouer dans un bracket supérieur, "
             "jamais inférieur.</p>"),
            ("Mon deck n'a aucun Game Changer : est-il forcément en bracket 2 ?",
             "<p>Non. Un seul combo à deux cartes ou deux sorts de tour supplémentaire suffisent à le placer en bracket "
             "4. Et même sans cela, un deck rapide et bien construit se jouera souvent en bracket 3.</p>"),
            ("Quels combos sont comptés ?",
             "<p>Ceux répertoriés par <em>Commander Spellbook</em> qui ne demandent que deux cartes présentes dans votre "
             "deck, commandant inclus. Les combos de trois cartes ou plus ne sont pas limités par les règles des "
             "brackets, mais restent consultables dans l'onglet Combos de la page.</p>"),
            ("Et si Commander Spellbook ne répond pas ?",
             "<p>La ligne des combos affiche un point d'interrogation et le bracket est calculé à partir des autres "
             "critères. Il vous suffira de recharger la page un peu plus tard pour obtenir le décompte complet.</p>"),
            ("Les règles sont-elles à jour ?",
             "<p>La liste des <em>Game Changers</em> suit automatiquement celle de Scryfall, et les seuils appliquent "
             "l'annonce officielle de Wizards du 14 décembre 2026. L'outil est mis à jour à chaque révision du système. "
             f"Notre article {lien('Brackets Commander : ce qui change en décembre 2026', ARTICLE_BRACKETS)} résume les "
             "dernières règles en vigueur.</p>"),
            ("Mon groupe ne joue pas avec les brackets : à quoi sert l'outil ?",
             "<p>À présenter clairement votre deck avant de lancer une partie. En affichant le bracket minimum ainsi que "
             "vos <em>Game Changers</em> et vos combos en quelques secondes, l'outil résume ce dont votre liste est "
             "capable et ce qu'il est utile de signaler aux autres joueurs.</p>"),
        ]),

    "deck-terrains": dict(
        methode=f"""
<p>Contrairement à un guide basé uniquement sur vos couleurs, cet outil analyse votre liste complète. Il calcule les
besoins précis de votre deck, évalue chaque terrain pour cette liste spécifique, puis sélectionne la meilleure
combinaison possible dans votre budget. Chaque recommandation est justifiée, et l'encadré « Ce que demande votre deck »
résume les données relevées dans votre liste.</p>
<h3>Ce que l'outil analyse dans votre deck</h3>
<p>Pour chaque carte, l'outil estime d'abord le tour auquel vous souhaiterez la lancer à partir de sa valeur de mana,
avec deux ajustements propres au Commander :</p>
<ul>
<li>Les deux premiers tours servant à poser ses terrains et sa ramp, toute carte qui n'est ni de la ramp ni votre
commandant est comptée comme lancée au tour 3 au plus tôt.</li>
<li>Les sorts comportant un coût X sont évalués avec X égal à 2.</li>
</ul>
<p>L'outil en déduit le nombre de terrains de chaque couleur requis pour lancer vos cartes à temps environ 9 fois sur
10. Ces seuils suivent la méthode de {lien("Frank Karsten", KARSTEN_SOURCES)}, recalculée pour le Commander à l'aide
de simulations (400 000 parties par configuration, sur 99 cartes, avec le mulligan gratuit du multijoueur et une pioche
au premier tour, pour des decks de 30 à 44 terrains ; à 41 terrains, la simulation retrouve exactement le tableau
publié par Karsten). Une carte multicolore réclame une source supplémentaire dans chacune de ses couleurs, et la carte
la plus gourmande fixe l'objectif affiché sous « Terrains à viser par couleur » (avec le nom de la carte concernée).
L'article {BASE_MANA} détaille l'ensemble de ces calculs.</p>
<p>Vos autres sources de mana viennent réduire ces objectifs (uniquement pour les cartes plus coûteuses lancées après
elles) :</p>
<ul>
<li><strong>Artefact à mana (« caillou ») ou sort cherchant un terrain pour 2 manas ou moins</strong> (comme la
[[Rampant Growth|Croissance luxuriante]]) : compte pour trois quarts de source.</li>
<li><strong>Créature à mana ou sort cherchant un terrain pour 3 manas ou plus</strong> (comme la
[[Kodama's Reach|Portée du kodama]]) : compte pour une demi-source.</li>
</ul>
<p>Le nombre total de terrains suit la {lien("formule de Karsten", KARSTEN_TERRAINS)} : 31,42 + (3,13 × coût moyen de
vos sorts) − (0,28 × nombre de sorts de pioche ou de ramp à 2 manas ou moins). Une carte recto-verso « sort // terrain »
compte pour un peu plus d'un tiers de terrain, ou trois quarts lorsqu'elle est mythique. Si votre liste de sorts est
incomplète, l'outil ne remplit pas tout l'espace libre avec des terrains : il vise ce résultat sans sortir de la
fourchette du {GABARIT} (36 à 38 terrains pour un deck équilibré) et vous indique le nombre d'emplacements restants pour
vos prochains sorts.</p>
<p>Enfin, l'outil repère vos cartes capables d'aller chercher un terrain :</p>
<ul>
<li>Celles qui cherchent un sous-type précis ([[Farseek|Cherchauloin]], [[Nature's Lore|Sapience naturaliste]],
recycleurs de terrain…) augmentent la valeur des terrains multicolores possédant ces types, comme le
[[Godless Shrine|Reliquaire impie]] (à la fois Plaine et Marais).</li>
<li>Celles qui ne cherchent que des terrains de base imposent d'en conserver suffisamment dans la liste : au moins 6
terrains de base, plus 2 par carte de ce genre (jusqu'à un maximum de 16).</li>
</ul>
<h3>Comment chaque terrain est noté</h3>
<p>La note d'un terrain repose sur trois éléments :</p>
<ul>
<li><strong>L'arrivée en jeu (50% de la note de base) :</strong> un terrain dégagé sans contrepartie obtient tous les
points, tandis qu'un terrain arrivant toujours engagé sans avantage particulier en perd plus de la moitié.</li>
<li><strong>Les couleurs produites (50% de la note de base) :</strong> ce score est pondéré selon les exigences de votre
deck. Produire votre couleur principale rapporte ainsi plus de points que couvrir une couleur secondaire.</li>
<li><strong>Un bonus de synergie :</strong> ajouté lorsque des cartes de votre liste peuvent aller chercher ce
terrain.</li>
</ul>
<p>Plusieurs familles sont notées dynamiquement selon votre deck : un <em>checkland</em> gagne en valeur selon votre
nombre de terrains du bon type, un <em>battleland</em> selon votre nombre de terrains de base, et un <em>fetchland</em>
tient compte des couleurs de tous les terrains typés qu'il peut aller chercher dans votre liste.</p>
<p>Un terrain non-base n'est retenu que s'il apporte un gain net par rapport à un terrain de base. Ce dernier garde en
effet de vrais atouts (arrivée dégagée, synergie avec les sorts cherchant des bases ou avec les <em>battlelands</em>),
et un remplacement doit donc être clairement rentable.</p>
<h3>Le budget</h3>
<p>Le budget indiqué est une enveloppe globale pour tous vos terrains, et non un prix maximum par carte. L'outil cherche
la combinaison qui améliore le plus votre deck sans dépasser ce total, par paliers de 10 centimes (selon l'algorithme
classique d'optimisation dit du « sac à dos »). Plutôt que de sélectionner les meilleurs terrains un par un, il compare
l'efficacité des combinaisons : trois bons terrains à 4 € passeront ainsi devant un <em>fetchland</em> à 20 € s'ils
rapportent davantage ensemble. Les emplacements restants sont ensuite complétés un à un par des terrains de base,
attribués à chaque étape à la couleur la plus éloignée de son objectif.</p>
<p>Les prix proviennent de Cardmarket (édition la moins chère, actualisée chaque jour via
{lien("Scryfall", SCRYFALL)}). Un terrain déjà présent dans votre deck est compté à 0 €. Si vous êtes connecté, cocher
« Mes cartes comptent 0 € » applique le même principe aux terrains rangés dans vos classeurs ; en revanche, un terrain
déjà joué dans un autre deck conserve son prix pour vous éviter de déshabiller une autre liste sans le vouloir. Les
cartes <em>Universes Beyond</em> ne sont proposées que si vous cochez leur case.</p>
<h3>Deux onglets, deux usages</h3>
<ul>
<li><strong>« Mon deck n'a pas encore de terrains »</strong> génère la base de mana complète : les terrains à acquérir
classés par famille, la répartition des terrains de base et le total de sources obtenu par couleur (affiché en rouge
s'il reste loin de l'objectif). Le bouton « Copier la liste » fournit le résultat prêt à coller.</li>
<li><strong>« Mon deck a déjà des terrains »</strong> suggère des remplacements en écartant d'abord vos terrains les
moins performants, sans toucher à vos terrains utilitaires monocolores ou incolores (choisis pour leurs effets).
Surtout, l'outil veille à ne jamais dégrader votre équilibre de couleurs actuel : si un échange creuse un déficit sur
une couleur, il conserve votre terrain existant qui couvre le mieux ce besoin et recalcule sa sélection. Si aucun
changement ne vaut la peine, il vous l'indique simplement. Pour un deck enregistré, « Appliquer au deck dans
l'Atelier » effectue directement les modifications ; sinon, « Copier la nouvelle liste » permet d'exporter la liste
complète vers Archidekt ou Moxfield.</li>
</ul>
<h3>Ce que l'outil ne propose pas</h3>
<p>L'outil étant dédié à la répartition des couleurs, il ne fait aucune proposition pour les decks monocolores (qui
n'utilisent que des terrains de base et des terrains utilitaires). Par ailleurs, la
[[Forbidden Orchard|Cerisaie interdite]] (qui donne des créatures aux adversaires) et le [[Opal Palace|Palais d'opale]]
(qui taxe chaque couleur d'un mana supplémentaire) sont systématiquement exclus des suggestions.</p>""",
        faq=[
            ("Combien de terrains l'outil met-il dans mon deck ?",
             "<p>Sur une liste complète, il remplit tous les emplacements laissés libres par vos sorts jusqu'à 100 cartes. "
             "Sur une liste incomplète, il applique la formule de Karsten en restant dans la fourchette du gabarit associé "
             "à votre style (36 à 38 terrains en équilibré, 34 à 36 en agressif, 37 à 39 en contrôle). Dans l'onglet "
             "« Mon deck a déjà des terrains », il ne descend jamais sous votre nombre actuel de terrains.</p>"),
            ("Pourquoi l'outil vise-t-il autant de terrains d'une même couleur ?",
             "<p>Parce que l'objectif de chaque couleur dépend de votre carte la plus exigeante dans cette couleur. Un "
             "sort qui demande deux symboles identiques dès le tour 3 nécessite beaucoup plus de sources qu'une carte à "
             "un seul symbole coloré. L'outil indique la carte responsable de chaque objectif : si elle n'est pas "
             "essentielle à votre plan de jeu, la remplacer allégera nettement les contraintes de votre base de "
             "mana.</p>"),
            ("Pourquoi l'outil garde-t-il autant de terrains de base alors qu'il reste du budget ?",
             "<p>Trois raisons peuvent l'expliquer :</p><ol>"
             "<li>Vos sorts qui cherchent des terrains de base ([[Cultivate|Culture]], "
             "[[Evolving Wilds|Étendues sauvages en évolution]]…) imposent d'en garder une quantité suffisante dans le "
             "deck.</li>"
             "<li>Un terrain non-base n'est proposé que s'il surpasse nettement un terrain de base.</li>"
             "<li>Le budget étant global, l'outil peut privilégier plusieurs bons terrains abordables plutôt qu'une seule "
             "carte très coûteuse.</li></ol>"),
            ("Les cailloux et les créatures de mana comptent-ils ?",
             "<p>Oui. Un artefact à mana (« caillou ») compte pour trois quarts de source dans chaque couleur produite, "
             "et une créature à mana pour une demi-source (pour les sorts plus coûteux lancés après eux). Ils réduisent "
             "d'autant le nombre de terrains à viser dans ces couleurs.</p>"),
            ("Mon deck joue la Cerisaie interdite : l'outil va-t-il la retirer ?",
             "<p>Non. Les terrains que l'outil ne recommande pas (tout comme vos terrains utilitaires) sont conservés tels "
             "quels dans votre liste, et leurs couleurs sont bien comptabilisées dans vos sources.</p>"),
            ("Et les cartes que l'outil ne reconnaît pas ?",
             "<p>Elles sont comptées comme des sorts : leur place est réservée dans le deck et elles sont conservées dans "
             "la liste finale. Elles s'affichent sous le résultat afin que vous puissiez vérifier leur orthographe.</p>"),
            ("Pourquoi un deck d'une seule couleur n'a-t-il aucune proposition ?",
             "<p>Parce qu'un deck monocolore se contente de terrains de base et de terrains utilitaires, tandis que cet "
             "outil sert uniquement à optimiser les terrains produisant plusieurs couleurs.</p>"),
        ]),
    # les données : precons.py (listes de MTGJSON, combos de Spellbook, simulation), base_telephone.py (prix, rôles) ;
    # l'affichage : app.js › blocPrecons
    "precons": dict(
        methode=f"""
<p>L'outil liste les decks préconstruits Commander sortis depuis 2011. Les Collector's Editions, qui reprennent la même
liste en cartes brillantes, et les decks Secret Lair, vendus seulement en ligne, sont mis de côté. Les listes viennent de
{lien("MTGJSON", MTGJSON)}, une base de données libre qui reprend les listes officielles de Wizards of the Coast. Un
nouveau précon s'ajoute dans les jours qui suivent sa sortie.</p>
<h3>Le prix</h3>
<p>C'est la somme des prix Cardmarket du jour, en prenant pour chaque carte son impression la moins chère. Ce n'est pas
le prix de la boîte en magasin : c'est ce que coûteraient les mêmes cartes achetées une par une. Sous le prix, l'outil
cite les cartes du deck qui valent le plus.</p>
<h3>Le bracket</h3>
<p>L'outil applique les {lien("règles officielles des brackets", WIZARDS_BRACKETS)}, dans leur version du 14 décembre
2026. Il compte les Game Changers et le mana rapide, et cherche les combos infinies à 2 cartes, les tours
supplémentaires et la destruction massive de terrains. Les combos viennent de {lien("Commander Spellbook", SPELLBOOK)}.
Un précon sans rien de tout ça est noté « 1-2 » : il a sa place dans le bracket 2, ou dans le bracket 1 pour un deck
très décontracté. Quelques précons anciens contiennent une carte bannie depuis leur sortie : l'outil la signale, il
faut la remplacer avant de jouer.</p>
<h3>La régularité</h3>
<p>Chaque précon a joué 1 000 parties contre une table de decks types, dans le simulateur de l'Atelier. C'est le test
« Tester le deck » de l'Atelier. Il ne dit pas si le deck gagne. Il mesure quatre choses :</p>
<ul>
<li><strong>le mana</strong> : 4 terrains au tour 4, et les tours où il manque une couleur pour jouer sa main ;</li>
<li><strong>les cartes jouées</strong> : les tours passés sans rien jouer, et la part du mana utilisé ;</li>
<li><strong>le board</strong> : le nombre de permanents en jeu au tour 8 ;</li>
<li><strong>le commandant</strong> : la part des parties où il arrive à l'heure, au plus tard un tour après son coût.</li>
</ul>
<p>Deux mesures faibles font un deck irrégulier. Une seule, ou trois mesures justes, font un deck à peaufiner. Le
simulateur ne comprend pas tous les effets des cartes, mais il lit toujours leur coût, leur type et le mana qu'elles
produisent : c'est ce que ces mesures regardent.</p>
<h3>Les rôles</h3>
<p>Comme l'{ANALYSE}, l'outil compte les terrains, la ramp, la pioche, les réponses ciblées et les rase-board du deck. Il
les compare aux repères du {outil("gabarit des 100 cartes", "gabarit-100-cartes")}, pour le style de jeu choisi.</p>
<h3>Voir et améliorer un précon</h3>
<p>« Voir le deck » ouvre sa page dans l'Atelier, sans compte : ses cartes, ses statistiques, sa base de mana, ses combos
et la simulation, à relancer vous-même. « Améliorer ce précon » ouvre la même page sur l'onglet Suggestions : des cartes
dans le thème du deck, qui ne dépassent pas le budget par carte choisi.</p>""",
        faq=[
            ("Pourquoi le prix affiché n'est-il pas celui de la boîte ?",
             "<p>Parce que l'outil additionne le prix des cartes à l'unité, au jour le jour. En France, une boîte récente "
             "coûte en général entre 45 et 90 €, selon la gamme et la boutique. Si les cartes valent bien plus que la boîte, "
             "le précon est une bonne affaire pour commencer une collection.</p>"),
            ("Quels précons conviennent pour débuter ?",
             f"<p>L'étiquette « Pour débuter » marque les deux gammes faites pour cela : les cinq decks d'une couleur de "
             f"{lien('Foundations Commander', WIZARDS_FOUNDATIONS)} (2026) et les Starter Commander Decks (2022). Pour un "
             f"autre précon, triez par « Les plus réguliers » et regardez son bracket : un deck régulier, noté 1-2, est "
             f"simple à prendre en main.</p>"),
            ("Pourquoi certains précons sont-ils notés bracket 3 ou 4 ?",
             "<p>Parce qu'ils contiennent des Game Changers, ou une combo infinie à 2 cartes. Depuis la mise à jour du 14 "
             "décembre 2026, Wizards ne lie plus le bracket 2 aux précons : un précon récent peut demander une table plus "
             "puissante.</p>"),
            ("Un précon irrégulier, c'est grave ?",
             "<p>Non, mais il vous fera vivre plus de tours où vous ne jouez rien. Le plus souvent, il lui manque une "
             "couleur au bon moment ou un peu de ramp. Dépliez-le pour voir ses rôles : les terrains et la ramp sous les "
             "repères sont les premières cartes à ajouter.</p>"),
            ("Les précons Universes Beyond sont-ils dans la liste ?",
             "<p>Oui : Warhammer 40,000, Le Seigneur des anneaux, Doctor Who, Fallout, Final Fantasy, Marvel, Star Trek "
             "et les Tortues Ninja y sont, avec les mêmes calculs que les autres.</p>"),
            ("Pourquoi le nom des decks est-il en anglais ?",
             "<p>Parce que la base de données des listes ne donne que leur nom anglais. Le nom du commandant et celui des "
             "cartes sont en français.</p>"),
        ]),
    # le calcul : serveur/originalite.py (sur le serveur des comptes), les seuils du verdict : app.js › SEUILS_RANG, SEUILS_POURCENT
    "originalite": dict(
        methode=f"""
<p>L'outil compare votre liste aux decks du même commandant publiés sur {lien("Archidekt", ARCHIDEKT)}. Il prend les 30
decks publics et complets (98 à 102 cartes) modifiés le plus récemment. Ce sont de vrais decks de joueurs, pas des
moyennes : vous pouvez ouvrir les plus proches du vôtre et voir ce qu'ils font autrement.</p>
<h3>Les cartes comparées</h3>
<p>Chaque carte compte une fois, quel que soit le nombre d'exemplaires. Le commandant ne compte pas, puisque tous les
decks comparés l'ont. Les terrains et les cailloux de mana non plus : ce sont les artefacts non-créatures qui donnent du
mana, comme l'[[Sol Ring|Anneau solaire]] ou le [[Arcane Signet|Cachet d'ésotérisme]]. On les retrouve dans presque tous les decks de vos
couleurs, et ils ne disent rien de l'idée de votre deck. Les créatures qui donnent du mana et les sorts qui vont
chercher un terrain comptent, car ce sont de vrais choix.</p>
<h3>Le calcul</h3>
<p>La ressemblance avec un autre deck est la part de vos cartes qu'il joue aussi. Si l'outil compare 55 de vos cartes et
qu'un deck en joue 22, il vous ressemble à 40%. Votre originalité est 100 moins votre ressemblance moyenne avec les
decks lus. À 85%, un deck pris au hasard joue en moyenne 15% de vos cartes.</p>
<p>Pour situer ce chiffre, chacun des decks lus est comparé aux autres de la même façon. L'outil dit ensuite quelle part
d'entre eux est moins originale que le vôtre, et quelle est leur originalité moyenne. C'est cette place qui donne la
phrase et la couleur du cercle :</p>
<ul>
<li><strong>plus original que 85% des decks ou plus</strong> : très original ;</li>
<li><strong>plus original que la moitié</strong> : original ;</li>
<li><strong>plus original que 20%</strong> : assez classique ;</li>
<li><strong>en dessous</strong> : votre deck ressemble beaucoup aux autres.</li>
</ul>
<p>Le pourcentage seul ne suffit pas, car les decks d'un commandant se ressemblent plus ou moins entre eux. Un commandant
sorti dans un préconstruit récent a surtout des decks qui reprennent ce préconstruit presque tel quel : ils sont
originaux à 50% environ, et un deck à 78% est déjà le plus original de tous. Pour un commandant que chacun construit à
sa façon, les decks dépassent souvent 85%, et il faut aller plus loin pour se démarquer.</p>
<p>Avec moins de 10 decks à comparer, l'outil ne peut pas situer le vôtre. La phrase suit alors le pourcentage :
très original à partir de 90%, original à partir de 80%, assez classique à partir de 65%. Ces repères viennent de 288
decks publiés pour 9 commandants, dont la moitié dépassait 79%.</p>
<h3>Ce que l'outil montre en plus</h3>
<p>Sous le cercle, l'outil liste vos cartes que les autres jouent le plus, avec la part des decks qui les ont. Ce sont
les premières à regarder si vous voulez un deck plus original. Il liste aussi les cartes que personne d'autre ne joue,
puis les cinq decks les plus proches du vôtre, avec un lien vers chacun.</p>
<p>Pour un duo de commandants, l'outil garde les decks qui jouent les deux, s'il y en a au moins 10. Sinon, il compare
aux decks du premier.</p>""",
        faq=[
            ("Pourquoi les terrains et les cailloux ne comptent-ils pas ?",
             "<p>Parce qu'ils se ressemblent d'un deck à l'autre, quelle que soit l'idée du deck. Un deck Rakdos joue presque "
             "toujours l'[[Sol Ring|Anneau solaire]], la [[Command Tower|Tour de commandement]] et plusieurs terrains bicolores. Les "
             "compter ferait monter la ressemblance de tous les decks sans rien dire de leurs choix.</p>"),
            ("Pourquoi la première comparaison est-elle plus longue ?",
             "<p>La première fois qu'un commandant est comparé, l'outil lit ses decks un par un sur Archidekt. Cela prend "
             "environ une minute. Les decks lus sont ensuite gardés 30 jours : les comparaisons suivantes pour ce "
             "commandant sont immédiates, pour tout le monde.</p>"),
            ("Un faible pourcentage, c'est grave ?",
             "<p>Non. L'originalité ne mesure pas la puissance d'un deck ni le plaisir qu'il donne. Un commandant au thème "
             "très précis pousse tout le monde vers les mêmes cartes, et un deck à 70% peut très bien être le vôtre de A à "
             "Z. Le chiffre sert surtout à repérer les cartes que tout le monde joue, pour choisir celles que vous voulez "
             "vraiment garder.</p>"),
            ("Mon deck est publié sur Archidekt : est-il comparé à lui-même ?",
             "<p>Non. Un deck qui partage au moins 90% de ses cartes avec le vôtre, dans les deux sens, est mis de côté. "
             "L'outil le signale sous le résultat.</p>"),
            ("Et si personne ne joue mon commandant ?",
             "<p>S'il n'a aucun deck publié sur Archidekt, votre deck est original à 100%. Avec moins de 10 decks, l'outil "
             "donne quand même un chiffre, mais il le dit moins sûr et ne situe pas votre deck parmi les autres.</p>"),
            ("Comment rendre mon deck plus original ?",
             f"<p>Regardez vos cartes que les autres jouent le plus. Pour chacune, demandez-vous si elle est indispensable "
             f"à votre plan de jeu. Si elle ne l'est pas, cherchez une carte qui fait le même travail autrement : la "
             f"{lien('recherche avancée', '/fr/recherche/')} trouve par exemple toutes les cartes d'un rôle dans vos "
             f"couleurs. Les decks les plus proches du vôtre montrent aussi les choix que vous partagez avec les "
             f"autres.</p>"),
        ]),
}
