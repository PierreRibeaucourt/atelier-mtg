"""Image d'aperçu (1200 × 630) des pages partagées, pour les réseaux sociaux et les messageries (balise og:image).

Page d'un deck : l'illustration du commandant en fond, sa carte (deux en éventail pour des partenaires) et les chiffres du deck.
Racine du site : les cartes des commandants des decks partagés.
Pages des outils du site : le nom de l'outil et une capture de l'outil, sur le fond d'atelier.jpg (outils/images_outils.py).
En JPEG : les messageries n'affichent pas les aperçus trop lourds (WhatsApp, au-delà d'environ 300 Ko).
"""
import io
import os
import urllib.request

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

L, H = 1200, 630
ACCENT, BORD = (249, 115, 22), (154, 52, 18)
PIPS = {"W": (248, 246, 216), "U": (14, 104, 171), "B": (60, 52, 48), "R": (211, 32, 42), "G": (0, 115, 62), "C": (190, 186, 182)}
POLICES = {True: ["segoeuib.ttf", "DejaVuSans-Bold.ttf", "Arial Bold.ttf"], False: ["segoeui.ttf", "DejaVuSans.ttf", "Arial.ttf"],
           "noir": ["seguibl.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf", "Arial Bold.ttf"],          # gras appuyé, semi-gras
           "demi": ["seguisb.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf", "Arial Bold.ttf"]}


def _police(gras, taille):
    for nom in POLICES[gras]:
        for dossier in ("", os.path.join(os.environ.get("WINDIR", "C:/Windows"), "Fonts"), "/usr/share/fonts/truetype/dejavu", "/Library/Fonts"):
            try:
                return ImageFont.truetype(os.path.join(dossier, nom) if dossier else nom, taille)
            except OSError:
                continue
    return ImageFont.load_default(taille)


def _image(url):
    if not url:
        return None
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "atelier-mtg"})
        return Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=30).read())).convert("RGB")
    except Exception:                                       # pas de réseau : l'image se fait sans
        return None


def _couvrir(im, l, h):
    return ImageOps.fit(im, (l, h), Image.LANCZOS)


def _fond(art):
    """L'illustration, floutée et assombrie vers la gauche pour que le texte se lise."""
    fond = _couvrir(art, L, H).filter(ImageFilter.GaussianBlur(3)) if art else Image.new("RGB", (L, H), (26, 24, 22))
    voile = Image.new("RGB", (L, H), (18, 16, 14))
    masque = Image.linear_gradient("L").rotate(90, expand=True).resize((L, H))            # opaque à gauche, léger à droite
    masque = masque.point(lambda v: int(245 - v * 95 / 255))
    return Image.composite(voile, fond, masque)


def _carte(im, hauteur, angle=0):
    """Une carte aux coins arrondis, avec son ombre, prête à coller (RGBA)."""
    larg = round(hauteur * 488 / 680)
    c = _couvrir(im, larg, hauteur).convert("RGBA")
    m = Image.new("L", c.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, larg - 1, hauteur - 1), radius=round(larg * .0475), fill=255)
    c.putalpha(m)
    marge = 40
    tout = Image.new("RGBA", (larg + 2 * marge, hauteur + 2 * marge), (0, 0, 0, 0))
    ombre = Image.new("RGBA", tout.size, (0, 0, 0, 0))
    ImageDraw.Draw(ombre).rounded_rectangle((marge, marge + 12, marge + larg, marge + hauteur + 12), radius=20, fill=(0, 0, 0, 170))
    tout = Image.alpha_composite(tout, ombre.filter(ImageFilter.GaussianBlur(16)))
    tout.alpha_composite(c, (marge, marge))
    return tout.rotate(angle, resample=Image.BICUBIC, expand=True) if angle else tout


def _chaudron(taille):
    """Le chaudron du favicon (static/index.html), dessiné à 4 fois la taille puis réduit."""
    k = taille * 4 / 32
    im = Image.new("RGBA", (taille * 4, taille * 4), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    s = lambda *v: [x * k for x in v]                       # noqa: E731
    for cx, cy, r in ((11.5, 7, 2.8), (18.5, 3.6, 2), (19.8, 9.6, 1.6)):
        d.ellipse(s(cx - r, cy - r, cx + r, cy + r), fill=ACCENT)
    for x0, x1 in ((8, 6.6), (24, 25.4)):
        d.line(s(x0, 27.5, x1, 30.6), fill=BORD, width=round(2.4 * k))
    d.ellipse(s(3.5, 12.9, 28.5, 28.5), fill=(194, 65, 12))
    d.rounded_rectangle(s(2, 11.5, 30, 16.7), radius=2.6 * k, fill=BORD)
    d.arc(s(8, 14.5, 24, 24.5), 90, 180, fill=(253, 186, 116), width=round(1.6 * k))
    return im.resize((taille, taille), Image.LANCZOS)


def _marque(im, pastille=False):
    """« Atelier MTG » et le chaudron, en bas à droite (sur une pastille sombre quand des cartes passent dessous)."""
    d = ImageDraw.Draw(im)
    f = _police(True, 26)
    t = "Atelier MTG"
    w = d.textlength(t, font=f)
    x, y = L - 48 - w, H - 58
    if pastille:
        voile = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ImageDraw.Draw(voile).rounded_rectangle((x - 60, y - 12, L - 30, y + 46), radius=29, fill=(18, 16, 14, 225))
        im.alpha_composite(voile)
    d.text((x, y), t, font=f, fill=(236, 232, 226))
    im.alpha_composite(_chaudron(34), (round(x - 44), y - 2))


def _ajuste(d, texte, gras, taille, largeur, mini=30):
    f = _police(gras, taille)
    while taille > mini and d.textlength(texte, font=f) > largeur:
        taille -= 2
        f = _police(gras, taille)
    return f


def _enregistrer(im, chemin):
    im.convert("RGB").save(chemin, "JPEG", quality=84, optimize=True, progressive=True)


def image_deck(chemin, titre, sur_titre, commandants, images, art, identite, lignes, auteur=None):
    """sur_titre : « Deck Commander · Dimir » ; images : celles des commandants ; lignes : chiffres du deck ;
    auteur : « par … » sous les chiffres (à qui est le deck)."""
    im = _fond(_image(art)).convert("RGBA")
    cartes = [x for x in (_image(u) for u in images[:2]) if x]
    x_texte = 80
    if len(cartes) == 1:
        c = _carte(cartes[0], 520)
        im.alpha_composite(c, (30, (H - c.height) // 2))
        x_texte = 30 + c.width
    elif cartes:
        a, b = _carte(cartes[0], 470, 5), _carte(cartes[1], 470, -5)
        im.alpha_composite(a, (20, (H - a.height) // 2 - 6))
        im.alpha_composite(b, (190, (H - b.height) // 2 + 6))
        x_texte = 190 + b.width - 10
    d = ImageDraw.Draw(im)
    larg = L - x_texte - 60
    y = 92
    f = _police(True, 26)
    d.text((x_texte, y), sur_titre.upper(), font=f, fill=ACCENT)
    y += 44
    f = _ajuste(d, titre, True, 76, larg)
    d.text((x_texte, y), titre, font=f, fill=(255, 255, 255))
    y += f.size + 26
    for n in commandants[:2]:
        f = _ajuste(d, n, False, 34, larg, 22)
        d.text((x_texte, y), n, font=f, fill=(225, 220, 212))
        y += f.size + 10
    y += 12
    for i, k in enumerate(sorted(identite or ["C"], key="WUBRGC".find)):
        x = x_texte + i * 44
        d.ellipse((x, y, x + 34, y + 34), fill=PIPS.get(k, PIPS["C"]), outline=(255, 255, 255), width=2)
    y += 64
    f = _police(False, 30)
    for t in lignes:
        d.text((x_texte, y), t, font=f, fill=(236, 232, 226))
        y += 44
    if auteur:
        f = _ajuste(d, "par " + auteur, False, 28, larg, 20)
        d.text((x_texte, y + 6), "par " + auteur, font=f, fill=(190, 184, 175))
    _marque(im)
    _enregistrer(im, chemin)


def image_accueil(chemin, titre, sous_titre, images, arts):
    """Les cartes des commandants en éventail sous le titre, sur leurs illustrations."""
    arts = [x for x in (_image(u) for u in arts[:6]) if x]
    if arts:                                               # les illustrations en bandes verticales
        fond = Image.new("RGB", (L, H))
        w = L // len(arts)
        for i, a in enumerate(arts):
            fond.paste(_couvrir(a, w + (L - w * len(arts) if i == len(arts) - 1 else 0), H), (i * w, 0))
        fond = fond.filter(ImageFilter.GaussianBlur(4))
        im = Image.blend(fond, Image.new("RGB", (L, H), (18, 16, 14)), .72).convert("RGBA")
    else:
        im = Image.new("RGBA", (L, H), (26, 24, 22, 255))
    d = ImageDraw.Draw(im)
    f = _ajuste(d, titre, True, 64, L - 120, 40)
    d.text(((L - d.textlength(titre, font=f)) / 2, 54 + (64 - f.size) // 2), titre, font=f, fill=(255, 255, 255))
    f = _ajuste(d, sous_titre, False, 30, L - 120, 20)
    d.text(((L - d.textlength(sous_titre, font=f)) / 2, 142), sous_titre, font=f, fill=(225, 220, 212))
    cartes = [x for x in (_image(u) for u in images[:6]) if x]
    if cartes:
        n = len(cartes)
        haut = 400
        pas = min(250, (L - 160) // max(1, n))
        angles = [(i - (n - 1) / 2) * 4 for i in range(n)]
        blocs = [_carte(c, haut, -a) for c, a in zip(cartes, angles)]
        total = pas * (n - 1) + blocs[0].width
        x0 = (L - total) // 2
        for i, b in enumerate(blocs):
            im.alpha_composite(b, (x0 + i * pas, 215 + round(abs(angles[i]) * 3)))
    _marque(im, pastille=bool(cartes))
    _enregistrer(im, chemin)


def _deux_lignes(d, texte, f, largeur):
    """Une ligne si elle tient, sinon deux, coupées là où elles sont le plus égales (« Bracket / d'un deck »)."""
    if d.textlength(texte, font=f) <= largeur:
        return [texte]
    mots = texte.split()
    coupes = [(" ".join(mots[:i]), " ".join(mots[i:])) for i in range(1, len(mots))]
    return list(min(coupes, key=lambda c: max(d.textlength(t, font=f) for t in c))) if coupes else [texte]


def _coller(im, couche, x, y):
    """Colle une couche RGBA, même si elle déborde de l'image."""
    boite = (max(0, -x), max(0, -y), min(couche.width, L - x), min(couche.height, H - y))
    if boite[0] < boite[2] and boite[1] < boite[3]:
        im.alpha_composite(couche.crop(boite), (max(0, x), max(0, y)))


def _fond_grille():
    """Le fond de l'image atelier.jpg : presque noir, quadrillé, une lueur orange en bas à gauche."""
    im = Image.new("RGBA", (L, H), (22, 20, 19, 255))
    for cx, cy, r, a in ((-60, 700, 760, 95), (930, 330, 520, 22)):
        lueur = Image.new("RGBA", (2 * r, 2 * r), ACCENT + (0,))
        lueur.putalpha(Image.radial_gradient("L").resize((2 * r, 2 * r)).point(lambda v: int(a * max(0, 1 - v / 255) ** 1.6)))
        _coller(im, lueur, cx - r, cy - r)
    grille = Image.new("RGBA", (L, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(grille)
    for x in range(0, L, 44):
        d.line((x, 0, x, H), fill=(255, 255, 255, 9))
    for y in range(0, H, 44):
        d.line((0, y, L, y), fill=(255, 255, 255, 9))
    im.alpha_composite(grille)
    return im


def _perspective(src, dst):
    """Les 8 coefficients de Image.transform(PERSPECTIVE) qui envoient les coins dst sur les coins src (Gauss)."""
    a = []
    for (x, y), (u, v) in zip(dst, src):
        a.append([x, y, 1, 0, 0, 0, -u * x, -u * y, u])
        a.append([0, 0, 0, x, y, 1, -v * x, -v * y, v])
    for i in range(8):
        p = max(range(i, 8), key=lambda r: abs(a[r][i]))
        a[i], a[p] = a[p], a[i]
        for r in range(8):
            if r != i:
                k = a[r][i] / a[i][i]
                a[r] = [x - k * y for x, y in zip(a[r], a[i])]
    return [a[i][8] / a[i][i] for i in range(8)]


def _ecran(capture, largeur, fuite=.07):
    """Une capture d'écran en panneau : coins arrondis, liseré, ombre, le bord droit qui fuit un peu (comme dans
    atelier.jpg). Renvoie (image RGBA, marge de l'ombre autour du panneau)."""
    c = capture.resize((largeur, round(capture.height * largeur / capture.width)), Image.LANCZOS).convert("RGBA")
    w, h = c.size
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=14, fill=255)
    c.putalpha(m)
    lisere = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(lisere).rounded_rectangle((0, 0, w - 1, h - 1), radius=14, outline=(255, 255, 255, 40), width=2)
    c.alpha_composite(lisere)
    if fuite:
        dx, dy = round(w * fuite * .35), round(h * fuite)
        c = c.transform((w, h), Image.PERSPECTIVE, _perspective([(0, 0), (w, 0), (w, h), (0, h)],
                                                                [(0, 0), (w - dx, dy), (w - dx, h - dy), (0, h)]), Image.BICUBIC)
    marge = 50
    tout = Image.new("RGBA", (w + 2 * marge, h + 2 * marge), (0, 0, 0, 0))
    ombre = Image.new("RGBA", tout.size, (0, 0, 0, 0))
    ombre.paste((0, 0, 0, 190), (marge, marge + 16), c.getchannel("A"))
    tout.alpha_composite(ombre.filter(ImageFilter.GaussianBlur(22)))
    tout.alpha_composite(c, (marge, marge))
    return tout, marge


def image_outil(chemin, titre, sous_titre, puces, ecrans, sur_titre="Outil Commander"):
    """Une page des outils du site (site_atelier.py › OUTILS), dans le style d'atelier.jpg : le fond quadrillé, à
    gauche la marque, le nom de l'outil, sa phrase, des pastilles et « Gratuit · sans compte », à droite une vraie
    capture de l'outil, qui sort de l'image. ecrans : [(capture PIL, x, y, largeur)], du fond vers l'avant. Le texte
    reste dans la zone que gardent les recadrages 16:9 et 16:10 (x de 96 à 1104)."""
    im = _fond_grille()
    for capture, x, y, largeur in ecrans:
        p, marge = _ecran(capture, largeur)
        _coller(im, p, x - marge, y - marge)
    d = ImageDraw.Draw(im)
    x, larg = 96, 480
    f_titre, f_sous, f_puce = _police("noir", 62), _police("demi", 28), _police(False, 21)
    t_lignes, s_lignes = _deux_lignes(d, titre, f_titre, larg), _deux_lignes(d, sous_titre, f_sous, larg)
    rangs = [[]]                                       # les pastilles, en rangées de la largeur du texte
    for p in puces:
        w = d.textlength(p, font=f_puce) + 36
        if rangs[-1] and sum(pw + 10 for _, pw in rangs[-1]) + w > larg + 10:
            rangs.append([])
        rangs[-1].append((p, w))
    pas_titre = round(f_titre.size * 1.13)
    hauteur = 70 + len(t_lignes) * pas_titre + 14 + len(s_lignes) * 38 + 30 + len(rangs) * 52 + 26 + 30
    y = (H - hauteur) // 2
    im.alpha_composite(_chaudron(40), (x - 2, y - 4))
    f = _police(True, 26)
    d.text((x + 48, y + 2), "Atelier MTG", font=f, fill=(240, 236, 230))
    d.text((x + 62 + d.textlength("Atelier MTG", font=f), y + 2), "·  " + sur_titre, font=_police(False, 26), fill=(170, 164, 156))
    y += 70
    for t in t_lignes:
        d.text((x, y), t, font=f_titre, fill=(255, 255, 255))
        y += pas_titre
    y += 14
    for t in s_lignes:
        d.text((x, y), t, font=f_sous, fill=(232, 228, 222))
        y += 38
    y += 30
    fonds = Image.new("RGBA", (L, H), (0, 0, 0, 0))   # ImageDraw ne mélange pas la transparence : les pastilles à part
    df = ImageDraw.Draw(fonds)
    textes = []
    for rang in rangs:
        px = x
        for p, w in rang:
            df.rounded_rectangle((px, y, px + w, y + 42), radius=21, fill=(255, 255, 255, 16), outline=(255, 255, 255, 50), width=2)
            textes.append((px + 18, y + 7, p))
            px += w + 10
        y += 52
    im.alpha_composite(fonds)
    d = ImageDraw.Draw(im)
    for px, py, p in textes:
        d.text((px, py), p, font=f_puce, fill=(222, 217, 210))
    y += 26
    f = _police(True, 23)
    d.text((x, y), "Gratuit", font=f, fill=ACCENT)
    d.text((x + d.textlength("Gratuit", font=f), y), " · sans compte · téléphone et ordinateur", font=_police(False, 23), fill=(190, 184, 176))
    _enregistrer(im, chemin)
