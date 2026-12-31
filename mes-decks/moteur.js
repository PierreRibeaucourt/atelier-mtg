// Le moteur de l'Atelier, refait pour le téléphone : lire et écrire une liste (decks.py), la modifier (decks.modifier),
// bâtir la page d'un deck (app.py › resume_deck), le classeur (classeur.py). Le téléphone modifie ainsi ses decks sans
// attendre le PC ; le PC, quand il reçoit les fichiers, recalcule le reste (suggestions, combos, bracket).
// Les fichiers écrits ici doivent être ceux qu'écrirait le PC, à l'octet près : ils passent par la même sauvegarde.
window.MOTEUR = (() => {
  // ------------------------------------------------------------------ une liste (decks.py)
  const LIGNE = /^(?:SB:\s*)?(\d+)x?\s+(.+?)\s*(?:\[([^\]]*)\])?\s*$/;
  const ETIQUETTE = /\s*(\^[^^]*\^)\s*$/;
  const EDITION = /\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([\p{L}\p{N}_★-]+))?(?:\s+\*([A-Z]+)\*)?$/u;
  const MWS = /^\[[^\]\s]*\]\s*(.+?)(?:\s+\(\d+\))?$/;     // Magic Workstation (Magic-Ville…) : « 1 [CMR] Sol Ring », « 1 [M10] Plains (2) »
  const CMDR = /\s*\*CMDR\*$/i;                             // le commandant de TappedOut : « 1 Edgar Markov *CMDR* »
  const SECTION = /^(?:\/\/\s*)?(commanders?|commandants?|deck|main|mainboard|main deck|sideboard|maybeboard|considering|companions?|compagnons?)\s*(?:\(\d+\))?\s*:?$/i;
  const BASES = new Set(["Mountain", "Swamp", "Island", "Plains", "Forest", "Wastes"]);
  const PLUSIEURS = /deck can have (?:any number|up to \w+) of cards named/i;
  const somme = (l) => l.reduce((s, e) => s + e.n, 0);

  function lireLignes(lignes) {
    const entrees = [];
    let cmdComment = null, section = null, dansSection = 0, premierBloc = null;
    const reserve = [];
    let dernierBloc = [];
    for (const ligne of lignes) {
      let l = ligne.trim();
      if (!l) {
        if (entrees.length) {
          if (!premierBloc) premierBloc = entrees.slice();
          dernierBloc = [];
        }
        if (section === "Commander" && dansSection) section = null;    // ManaBox : « // COMMANDER », le commandant, une ligne vide
        continue;
      }
      const s = l.match(SECTION);
      if (s) {
        const mot = s[1].toLowerCase();
        section = mot.startsWith("command") ? "Commander" : ["sideboard", "maybeboard", "considering"].includes(mot) ? "Maybeboard" : null;
        dansSection = 0;
        continue;
      }
      if (l.startsWith("//") || l.startsWith("#")) {
        const m = l.match(/commandant\s*:\s*(.+)$/i);
        if (m) cmdComment = m[1].trim();
        section = null;
        continue;
      }
      let etiquette = null;
      const et = l.match(ETIQUETTE);
      if (et) {
        etiquette = et[1];
        l = l.slice(0, et.index);
      }
      const m = l.match(LIGNE);
      if (!m) { section = null; continue; }
      const tags = (m[3] || "").split(",").map((t) => t.replace(/\{[^}]*\}/g, "").trim()).filter(Boolean);
      const sb = l.toUpperCase().startsWith("SB:");
      if (sb && !tags.includes("Commander")) tags.unshift("Commander");
      if (section && !tags.includes(section) && !(sb && section === "Maybeboard")) tags.unshift(section);   // « // Sideboard » puis « SB: »
      let nom = m[2].trim(), edition = null;
      const mws = nom.match(MWS);
      if (mws) nom = mws[1];
      if (CMDR.test(nom)) {
        nom = nom.replace(CMDR, "");
        if (!tags.includes("Commander")) tags.unshift("Commander");
      }
      const ed = nom.match(EDITION);
      if (ed) {
        nom = nom.slice(0, ed.index).trim();
        edition = { set: ed[1].toLowerCase(), num: ed[2] || "", fini: ed[3] || "" };
      }
      const e = { n: parseInt(m[1], 10), nom, tags, etiquette, edition };
      entrees.push(e);
      dansSection++;
      if (section === "Maybeboard") reserve.push(e);
      dernierBloc.push(e);
    }
    const aCmd = () => entrees.some((e) => e.tags.includes("Commander"));
    if (reserve.length && !cmdComment && !aCmd() && somme(reserve) <= 2) {
      for (const e of reserve) e.tags = ["Commander", ...e.tags.filter((t) => t !== "Maybeboard")];
    }
    if (!cmdComment && !aCmd() && dernierBloc.length && dernierBloc.length < entrees.length && somme(dernierBloc) <= 2
        && somme(entrees) >= 50 && !dernierBloc.some((e) => e.tags.includes("Maybeboard"))) {
      for (const e of dernierBloc) e.tags.unshift("Commander");
    }
    // le commandant (ou le duo) seul en tête, avant une ligne vide (certains exports de Moxfield)
    if (!cmdComment && !aCmd() && premierBloc && premierBloc.length < entrees.length && somme(premierBloc) <= 2
        && somme(entrees) >= 50 && !premierBloc.some((e) => e.tags.includes("Maybeboard"))) {
      for (const e of premierBloc) e.tags.unshift("Commander");
    }
    if (cmdComment && !aCmd()) for (const e of entrees) if (e.nom === cmdComment) e.tags.unshift("Commander");
    return entrees;
  }

  // les fichiers d'autres logiciels, ramenés à une liste que lireLignes comprend (decks.py › convertir, app.js ›
  // convertirListe) : Cockatrice (.cod) et MTGO (.dek) en XML, la réserve y tenant le commandant ; Forge (.dck :
  // « [Commander] », « 1 Nom|SET|1 ») ; XMage (lignes NAME:, AUTHOR: et LAYOUT écartées) ; Deckstats (« # !Commander ») ;
  // MTGGoldfish, versions exactes (« 1 Nom <variante> [SET] (F) ») ; TappedOut (« (ATQ:1074) ») ; MTG Arena (« About », « Name … »)
  const FORGE = /^\[(metadata|commander|main|sideboard|planes|schemes|conspiracy|avatar|dungeon|attractions|contraptions)\]$/i;
  const XMAGE = /^(?:NAME|AUTHOR|LAYOUT [A-Z]+):/;
  const GOLDFISH = /^(\d+x?\s+)(.+?)(?:\s+<[^<>]*>)?\s+\[[A-Z0-9]{2,6}\](?:\s+\([FE]\))?$/;
  const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const entites = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (t, e) => (e[0] !== "#" ? ENTITES[e.toLowerCase()] || t
    : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))));
  const attributs = (s) => {
    const a = {};
    for (const m of s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) a[m[1].toLowerCase()] = entites(m[2]).trim();
    return a;
  };
  function convertir(texte) {
    const t = String(texte || "");
    if (/^\s*</.test(t)) {
      const deck = [], reserve = [];
      for (const z of t.matchAll(/<zone\b([^>]*)>([\s\S]*?)<\/zone>/gi)) {                 // Cockatrice : main, side, tokens…
        const zone = (attributs(z[1]).name || "").toLowerCase();
        if (zone !== "main" && zone !== "side") continue;
        for (const c of z[2].matchAll(/<card\b([^>]*?)\/?>/gi)) {
          const a = attributs(c[1]);
          if (a.name) (zone === "main" ? deck : reserve).push(`${parseInt(a.number, 10) || 1} ${a.name}`);
        }
      }
      for (const c of t.matchAll(/<Cards\b([^>]*?)\/?>/g)) {                                    // MTGO
        const a = attributs(c[1]);
        if (a.name) (a.sideboard === "true" ? reserve : deck).push(`${parseInt(a.quantity, 10) || 1} ${a.name}`);
      }
      return deck.length || reserve.length ? ["Deck", ...deck, ...(reserve.length ? ["", "Sideboard", ...reserve] : [])].join("\n") : t;
    }
    const lignes = t.split(/\r?\n/), res = [];
    const forge = lignes.some((l) => FORGE.test(l.trim()));
    const goldfish = /\s<[^<>\n]+>\s+\[[A-Z0-9]{2,6}\]|\s\[[A-Z0-9]{2,6}\]\s+\([FE]\)\s*$/m.test(t);
    let partie = "main", aPropos = false;
    for (const brute of lignes) {
      let l = brute.trim();
      if (forge) {
        const f = l.match(FORGE);
        if (f) {
          partie = f[1].toLowerCase();
          res.push(partie === "commander" ? "Commander" : partie === "main" ? "Deck" : partie === "sideboard" ? "Sideboard" : "");
          continue;
        }
        if (!["commander", "main", "sideboard"].includes(partie)) continue;            // [metadata] (Name=…), plans…
        l = l.replace(/\|.*$/, "").replace(/\+$/, "").trim();
      }
      if (XMAGE.test(l)) continue;
      if (/^about$/i.test(l)) { aPropos = true; continue; }                              // MTG Arena : « About », « Name … »
      if (aPropos && /^name\s/i.test(l)) continue;
      aPropos = false;
      l = l.replace(/\s*#\s*!\s*commander\s*$/i, " *CMDR*")                                 // Deckstats
        .replace(/\(([A-Za-z0-9]{2,6}):([\p{L}\p{N}_★-]+)\)/u, "($1) $2");                     // TappedOut
      const g = goldfish && l.match(GOLDFISH);
      if (g) l = g[1] + g[2];
      res.push(l);
    }
    return res.join("\n");
  }
  const lire = (texte) => lireLignes(convertir(texte).split(/\r?\n/));

  const categorie = (e) => (e.tags.includes("Commander") ? "Commander" : e.tags.includes("Maybeboard") ? "Maybeboard" : e.tags[0] || "Sans catégorie");
  const ordonner = (entrees) => {
    const cmd = entrees.filter((e) => categorie(e) === "Commander"), maybe = entrees.filter((e) => categorie(e) === "Maybeboard");
    return [...cmd, ...entrees.filter((e) => !cmd.includes(e) && !maybe.includes(e)), ...maybe];
  };
  const texteEdition = (ed) => (!ed || !ed.set ? "" : ` (${ed.set})` + (ed.num ? ` ${ed.num}` : "") + (ed.fini ? ` *${ed.fini}*` : ""));
  function texte(entrees) {
    const lignes = [];
    let prec = null;
    for (const e of ordonner(entrees)) {
      const cat = categorie(e);
      if (prec !== null && cat !== prec) lignes.push("");
      const tags = e.tags.length ? ` [${e.tags.join(",")}]` : "";
      lignes.push(`${e.n}x ${e.nom}${texteEdition(e.edition)}${tags}` + (e.etiquette ? ` ${e.etiquette}` : ""));
      prec = cat;
    }
    return lignes.join("\n") + "\n";
  }

  // ------------------------------------------------------------------ modifier une liste (decks.modifier)
  // la carte visée : à sa place si rien n'a bougé, sinon par son nom (la liste a pu changer sur le PC entre-temps)
  function trouver(entrees, d) {
    const i = d.index;
    if (i != null && entrees[i] && entrees[i].nom === (d.nom_actuel ?? entrees[i].nom)) return i;
    if (d.nom_actuel) {
      const j = entrees.findIndex((x) => x.nom === d.nom_actuel && (categorie(x) === "Maybeboard") === !!d.etait_maybe);
      if (j >= 0) return j;
      const k = entrees.findIndex((x) => x.nom === d.nom_actuel);
      if (k >= 0) return k;
    }
    throw new Error("La carte n'est plus dans le deck.");
  }
  const versEdition = (ed) => {
    const s = String((ed && ed.set) || "").trim().toLowerCase(), num = String((ed && ed.num) || "").trim();
    return s && num ? { set: s, num, fini: "" } : null;
  };
  const placer = (entrees, e) => {
    const cat = categorie(e);
    let pos = -1;
    entrees.forEach((x, k) => { if (categorie(x) === cat) pos = k; });
    if (pos < 0) entrees.forEach((x, k) => { if (categorie(x) !== "Maybeboard") pos = k; });
    if (pos < 0) pos = entrees.length - 1;
    entrees.splice(pos + 1, 0, e);
  };
  // impression française choisie : notée à côté de la liste (visuels.json, decks._noter_langue) ; vrai si ça change
  function noterLangue(langues, ed, lang) {
    if (!langues || !ed) return false;
    const k = `${ed.set}/${ed.num}`;
    if (lang && lang !== "en") { if (langues[k] === lang) return false; langues[k] = lang; return true; }
    if (!(k in langues)) return false;
    delete langues[k];
    return true;
  }
  // « A, B, C, D et 3 autres » : les cartes d'une modification, pour l'historique (decks._quelques)
  function quelques(noms, n = 4) {
    const reste = noms.length - n;
    return noms.slice(0, n).join(", ") + (reste > 0 ? ` et ${reste} autre${reste > 1 ? "s" : ""}` : "");
  }
  // langues : le contenu de visuels.json du deck, modifié sur place (null : on ne le suit pas)
  function modifier(entrees, op, d, langues = null) {
    let e = null, i = null, raison = "";
    if (op !== "ajouter" && op !== "plusieurs") { i = trouver(entrees, d); e = entrees[i]; }
    const lang = (d.edition || {}).lang;
    if (op === "ajouter") {
      const nouvelle = { n: parseInt(d.n || 1, 10), nom: d.nom, tags: (d.tags || []).filter(Boolean), etiquette: null, edition: versEdition(d.edition) };
      const cat = categorie(nouvelle);
      const meme = entrees.find((x) => x.nom === d.nom && (categorie(x) === "Maybeboard") === (cat === "Maybeboard"));
      if (meme) {
        meme.n += nouvelle.n;
        raison = `+ ${d.nom} (×${meme.n})`;
      } else {
        noterLangue(langues, nouvelle.edition, lang);
        placer(entrees, nouvelle);
        raison = `+ ${d.nom}` + (cat === "Maybeboard" ? " (Maybeboard)" : "");
      }
    } else if (op === "retirer") {
      entrees.splice(i, 1);
      raison = `− ${e.nom}`;
    } else if (op === "commandant") {
      if (e.tags.includes("Commander")) {
        e.tags = e.tags.filter((t) => t !== "Commander");
        raison = `${e.nom} n'est plus commandant`;
      } else {
        e.tags = ["Commander", ...e.tags.filter((t) => t !== "Maybeboard")];
        e.n = 1;
        raison = `${e.nom} devient commandant`;
      }
    } else if (op === "maybeboard") {
      if (e.tags.includes("Maybeboard")) {
        e.tags = e.tags.filter((t) => t !== "Maybeboard");
        entrees.splice(i, 1);
        placer(entrees, e);
        raison = `${e.nom} : Maybeboard → deck`;
      } else {
        e.tags = ["Maybeboard", ...e.tags.filter((t) => t !== "Commander")];
        raison = `${e.nom} : deck → Maybeboard`;
      }
    } else if (op === "categorie") {
      const avant = [...e.tags], garde = avant.filter((t) => t === "Commander" || t === "Maybeboard");
      e.tags = [...garde, ...(d.tags || []).filter((t) => t && !garde.includes(t))];
      raison = `${e.nom} : ${avant.join(",")} → ${e.tags.join(",")}`;
    } else if (op === "remplacer") {           // même ligne : la simulation garde le même mélange
      raison = `${e.nom} → ${d.nom}`;
      Object.assign(e, { nom: d.nom, n: 1, etiquette: null, edition: versEdition(d.edition) });
      noterLangue(langues, e.edition, lang);
    } else if (op === "edition") {             // autre impression de la même carte : seul le visuel change
      e.edition = versEdition(d.edition);
      noterLangue(langues, e.edition, lang);
      const ed = d.edition || {};
      raison = `${e.nom} : visuel ` + (e.edition ? `${ed.nom_edition || e.edition.set.toUpperCase()} ${e.edition.num}` + (lang === "fr" ? " (français)" : "") : "par défaut");
    } else if (op === "quantite") {
      e.n = Math.max(1, parseInt(d.n, 10) || 1);
      raison = `${e.nom} × ${e.n}`;
    } else if (op === "plusieurs") {          // des cartes choisies dans la liste : les retirer, ou changer leurs tags
      const visees = [...new Set((d.cartes || []).map((x) => trouver(entrees, x)))];
      if (!visees.length) throw new Error("Aucune carte choisie.");
      const noms = visees.map((k) => entrees[k].nom);
      if (d.faire === "retirer") {
        for (const k of [...visees].sort((a, b) => b - a)) entrees.splice(k, 1);
        raison = "− " + quelques(noms);
      } else if (d.faire === "tags") {
        const ajout = (d.ajout || []).filter((t) => t && !["commander", "maybeboard"].includes(t.toLowerCase()));
        const retrait = new Set((d.retrait || []).filter((t) => t !== "Commander" && t !== "Maybeboard"));
        for (const k of visees) {
          const x = entrees[k];
          x.tags = x.tags.filter((t) => t === "Commander" || t === "Maybeboard" || !retrait.has(t));
          for (const t of ajout) if (!x.tags.includes(t)) x.tags.push(t);
        }
        raison = quelques(noms) + " : " + [...ajout.map((t) => `+ ${t}`), ...[...retrait].sort().map((t) => `− ${t}`)].join(", ");
      } else if (d.faire === "maybeboard" || d.faire === "deck") {   // au Maybeboard (le commandant reste), ou de retour dans le deck
        const versMaybe = d.faire === "maybeboard";
        const bougees = [...visees].sort((a, b) => a - b).map((k) => entrees[k])
          .filter((x) => versMaybe ? !["Commander", "Maybeboard"].includes(categorie(x)) : categorie(x) === "Maybeboard");
        if (!bougees.length) throw new Error("Aucune carte à déplacer.");
        for (const x of bougees) {
          if (versMaybe) x.tags = ["Maybeboard", ...x.tags];
          else {
            x.tags = x.tags.filter((t) => t !== "Maybeboard");
            entrees.splice(entrees.indexOf(x), 1);
            placer(entrees, x);
          }
        }
        raison = quelques(bougees.map((x) => x.nom)) + (versMaybe ? " : deck → Maybeboard" : " : Maybeboard → deck");
      } else throw new Error(`opération inconnue : ${d.faire}`);
    } else {
      throw new Error("Sur le PC seulement, pour l'instant.");
    }
    return raison;
  }

  // ------------------------------------------------------------------ fiche d'une carte Scryfall (infos_cartes._fiche)
  function lienCardmarket(url) {
    if (!url) return "";
    try {
      const u = new URL(url), garde = new URLSearchParams();
      for (const k of ["idProduct", "searchString"]) if (u.searchParams.has(k)) garde.set(k, u.searchParams.get(k));
      return `${u.protocol}//${u.host}${u.pathname.replace("/en/", "/fr/")}${garde.toString() ? "?" + garde : ""}`;
    } catch (_) { return ""; }
  }
  function fiche(c, fr) {
    const faces = c.card_faces || [c];
    const img = c.image_uris || faces[0].image_uris || {};
    const pt = faces.map((f) => (f.power != null ? `${f.power}/${f.toughness ?? ""}` : f.loyalty != null ? `loyauté ${f.loyalty}` : "")).filter(Boolean);
    const dos = faces.length > 1 && faces[1].image_uris
      ? { nom: faces[1].name || "", type: faces[1].type_line || "", image: faces[1].image_uris.normal || "", petite: faces[1].image_uris.small || "" } : null;
    const f = {
      nom: c.name, cout: faces[0].mana_cost || c.mana_cost || "", mv: c.cmc || 0, type: faces[0].type_line || c.type_line || "",
      texte: c.card_faces ? faces.map((x) => x.oracle_text || "").join("\n//\n") : c.oracle_text || "",
      couleurs: c.color_identity || [], image: img.normal || "", petite: img.small || "", art: img.art_crop || "",
      gc: !!c.game_changer, prix: c.prices && c.prices.eur ? parseFloat(c.prices.eur) : null,
      prix_lien: lienCardmarket((c.purchase_uris || {}).cardmarket), prix_date: null, fr: null,
      legal: (c.legalities || {}).commander || "", produit: c.produced_mana || [], pt: pt.join(" // "),
      gatherer: (c.related_uris || {}).gatherer || "", dos, assemble: null,
    };
    if (fr) Object.assign(f, { fr: fr.printed_name || null, fr_type: fr.printed_type_line || null,
      fr_texte: fr.card_faces ? fr.card_faces.map((x) => x.printed_text || "").join("\n//\n") : fr.printed_text || null });
    return f;
  }

  // ------------------------------------------------------------------ la page d'un deck (app.py › resume_deck)
  function alertes(entrees, I) {
    const cmds = entrees.filter((e) => categorie(e) === "Commander").map((e) => e.nom);
    const ident = cmds.length && cmds.every((c) => I[c]) ? new Set(cmds.flatMap((c) => I[c].couleurs || [])) : null;
    const copies = {};
    for (const e of entrees) if (categorie(e) !== "Maybeboard") copies[e.nom] = (copies[e.nom] || 0) + e.n;
    const res = {};
    for (const c of cmds) {
      const a = [];
      if (cmds.length > 2) a.push("trop de commandants");
      if (I[c] && I[c].peut_commander === false) a.push("ne peut pas être commandant");
      if (a.length) res[c] = a;
    }
    for (const e of entrees) {
      const f = I[e.nom] || {}, cat = categorie(e);
      const a = cat === "Commander" ? [...(res[e.nom] || [])] : [];
      if (f.legal === "banned") a.push("interdite");
      else if (f.legal === "not_legal" && cat !== "Commander") a.push("non légale");
      if (ident && (f.couleurs || []).length && !f.couleurs.every((x) => ident.has(x))) a.push("hors couleurs");
      if (cat !== "Maybeboard" && (copies[e.nom] || 0) > 1 && !BASES.has(e.nom) && !(f.type || "").startsWith("Basic") && !PLUSIEURS.test(f.texte || "")) a.push("en double");
      if (a.length) res[e.nom] = a;
    }
    return { res, ident: ident ? [...ident].sort() : null };
  }

  // prec : la page d'avant (fiches, fonctions, visuels des cartes déjà là) ; infos : les fiches des nouvelles cartes ;
  // vis : le visuel qui vient de changer {nom: {version, image, petite, art}} (version null : l'image par défaut)
  function page(id, entrees, prec, infos, budget, vis = {}) {
    const avant = new Map(((prec && prec.cartes) || []).map((c) => [c.nom, c]));
    const I = {};
    for (const e of entrees) {
      I[e.nom] = (avant.get(e.nom) || {}).info || infos[e.nom] || null;
      const v = vis[e.nom];
      if (v && I[e.nom] && v.image) I[e.nom] = { ...I[e.nom], image: v.image, petite: v.petite, art: v.art || I[e.nom].art };
    }
    const jeu = entrees.filter((e) => categorie(e) !== "Maybeboard");
    const cmd = entrees.filter((e) => categorie(e) === "Commander");
    const { res: al, ident } = alertes(entrees, I);
    const horsMaybe = new Set(jeu.map((e) => e.nom));
    const prixTotal = jeu.reduce((s, e) => s + ((I[e.nom] || {}).prix || 0) * e.n, 0);
    const fCmd = cmd.length ? I[cmd[0].nom] || {} : {};
    const cartes = entrees.map((e, i) => {
      const p = avant.get(e.nom) || {};
      return { index: i, n: e.n, nom: e.nom, tags: [...e.tags], cat: categorie(e), info: I[e.nom] || {}, fonctions: p.fonctions || [],
        fonctions_detail: p.fonctions_detail || [], alertes: al[e.nom] || [], version: vis[e.nom] ? vis[e.nom].version : p.version || null,
        image_ed: p.image_ed || null, versions: p.versions || 0 };
    });
    const categories = [...new Set([...((prec && prec.categories) || []), ...entrees.flatMap((e) => e.tags)])]
      .filter((t) => t !== "Commander" && t !== "Maybeboard");
    return {
      bracket: prec ? prec.bracket : null, bracket_raisons: prec ? prec.bracket_raisons : [], id, titre: id.replace(/^Deck /, ""),
      note: prec ? prec.note || "" : "", commandant: cmd.length ? cmd[0].nom : null, total: somme(jeu),
      maybe: somme(entrees.filter((e) => categorie(e) === "Maybeboard")), prix_total: Math.round(prixTotal * 100) / 100,
      commandants: cmd.map((e) => e.nom), gc: jeu.filter((e) => (I[e.nom] || {}).gc).map((e) => e.nom),
      trop_cher: budget ? entrees.filter((e) => ((I[e.nom] || {}).prix || 0) > budget).map((e) => e.nom) : [],
      art: fCmd.art || (prec ? prec.art : "") || "", image_cmd: fCmd.image || (prec ? prec.image_cmd : "") || "",
      identite: ident, alertes: Object.fromEntries(Object.entries(al).filter(([n]) => horsMaybe.has(n))),
      modifie: Date.now() / 1000, cartes, categories,
    };
  }
  // le dossier « Deck <nom> » d'un nom tapé (decks._dossier)
  function dossier(nom) {
    nom = String(nom || "").split(/\s+/).filter(Boolean).join(" ");
    if (!nom.replace(/^Deck /, "").trim()) throw new Error("donne un nom au deck");
    if (/[<>:"/\\|?*]/.test(nom) || nom.endsWith(".")) throw new Error('le nom ne peut pas contenir < > : " / \\ | ? * ni finir par un point');
    return nom.startsWith("Deck ") ? nom : "Deck " + nom;
  }
  // le résumé pour l'accueil : la page sans ses cartes
  const resume = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== "cartes" && k !== "categories"));

  // ------------------------------------------------------------------ classeur (classeur.py)
  function lireClasseur(t) {
    const lignes = String(t || "").split(/\r?\n/);
    if (lignes.length && lignes[lignes.length - 1] === "") lignes.pop();
    const notes = [];
    for (const l of lignes) { if (!l.startsWith("#")) break; notes.push(l); }
    const cartes = new Map();
    for (const e of lireLignes(lignes.filter((l) => !l.trimStart().startsWith("#") && !l.trimStart().startsWith("//")))) {
      cartes.set(e.nom, (cartes.get(e.nom) || 0) + e.n);
    }
    return { notes, cartes };
  }
  function ecrireClasseur({ notes, cartes }) {
    const lignes = [...cartes].filter(([, n]) => n > 0).sort(([a], [b]) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; })
      .map(([nom, n]) => `${n} ${nom}`);
    return [...notes, ...(notes.length ? [""] : []), ...lignes].join("\n") + "\n";
  }
  // plusieurs classeurs : un fichier chacun, « Classeur/<nom>.txt » (« classeur.txt » : le classeur « Classeur »)
  const CLASSEUR = "Classeur";
  const cleTri = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();     // classeur.cle_tri
  function classeursDe(chemins) {                     // {classeur: chemin} d'après les chemins des fichiers
    const r = {};
    for (const rel of chemins) {
      const m = rel.match(/^Classeur\/([^/]+)\.txt$/);
      if (m && !m[1].startsWith(".")) r[m[1].toLowerCase() === "classeur" ? CLASSEUR : m[1]] = rel;
    }
    return r;
  }
  // « Classeur » d'abord, puis les autres par ordre alphabétique (classeur.noms)
  const trierClasseurs = (noms) => [...noms]
    .sort((a, b) => (a !== CLASSEUR) - (b !== CLASSEUR) || (cleTri(a) < cleTri(b) ? -1 : cleTri(a) > cleTri(b) ? 1 : 0));
  const nomsClasseurs = (chemins) => trierClasseurs(Object.keys(classeursDe(chemins)));
  function cheminClasseur(chemins, nom) {
    const c = classeursDe(chemins), k = Object.keys(c).find((x) => x.toLowerCase() === String(nom).toLowerCase());
    return k ? c[k] : `Classeur/${String(nom).toLowerCase() === "classeur" ? "classeur" : nom}.txt`;
  }
  // le nom d'un nouveau classeur (ou d'un classeur renommé : sauf, son nom actuel), ou une erreur (classeur.nom_valide)
  const RESERVES = new Set(["con", "prn", "aux", "nul", ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((i) => [`com${i}`, `lpt${i}`])]);
  function nomClasseur(nom, existants, sauf = null) {
    nom = String(nom || "").split(/\s+/).filter(Boolean).join(" ");
    if (!nom) throw new Error("donne un nom au classeur");
    if (nom.length > 60) throw new Error("nom trop long : 60 caractères au plus");
    if (/[<>:"/\\|?*\x00-\x1f]/.test(nom) || nom.startsWith(".") || nom.endsWith(".")) throw new Error('le nom ne peut pas contenir < > : " / \\ | ? * ni commencer ou finir par un point');
    if (RESERVES.has(nom.toLowerCase())) throw new Error("Windows refuse ce nom");
    if (existants.some((k) => k.toLowerCase() === nom.toLowerCase() && (sauf == null || k.toLowerCase() !== String(sauf).toLowerCase()))) throw new Error(`le classeur « ${nom} » existe déjà`);
    return nom;
  }

  // ------------------------------------------------------------------ achats.json (decks.possedees, v 2)
  // Un exemplaire est à un seul endroit : une carte que j'ai, retirée du deck, n'y reste plus notée, elle retourne dans un
  // classeur. Un fichier d'avant (sans v) : ses cartes sorties de la liste sont oubliées une fois, sans aller au classeur.
  const VERSION_ACHATS = 2;
  function exemplaires(entrees) {                     // {nom: n} : toutes les lignes, Maybeboard compris, sans les bases
    const c = new Map();
    for (const e of entrees) if (!BASES.has(e.nom)) c.set(e.nom, (c.get(e.nom) || 0) + e.n);
    return c;
  }
  // le texte d'achats.json (null : pas de fichier) et la liste → {poss, ecrire : le fichier est à réécrire}
  function possedeesDe(texte, entrees) {
    if (texte == null) {                               // jamais noté : le deck est déjà monté
      const poss = {};
      for (const e of entrees) if (categorie(e) !== "Maybeboard") poss[e.nom] = (poss[e.nom] || 0) + e.n;
      return { poss, ecrire: true };
    }
    let d = {};
    try { d = JSON.parse(texte) || {}; } catch (_) {}
    let poss = { ...(d.possedees || {}) };
    if (d.v === VERSION_ACHATS) return { poss, ecrire: false };
    const ex = exemplaires(entrees), r = {};
    for (const [n, k] of Object.entries(poss)) {
      const v = BASES.has(n) ? k : Math.min(parseInt(k, 10) || 0, ex.get(n) || 0);
      if (v || BASES.has(n)) r[n] = v;
    }
    return { poss: r, ecrire: true };
  }
  const texteAchats = (poss) => JSON.stringify({ possedees: poss, v: VERSION_ACHATS }, null, 1);
  function orphelines(poss, entrees) {                // decks.orphelines : {nom: n} notés mais plus dans la liste
    const ex = exemplaires(entrees), r = {};
    for (const [n, k] of Object.entries(poss)) if (!BASES.has(n) && (parseInt(k, 10) || 0) > (ex.get(n) || 0)) r[n] = (parseInt(k, 10) || 0) - (ex.get(n) || 0);
    return r;
  }
  function retirerPossedees(poss, cartes) {           // decks.retirer_possedees
    const p = { ...poss };
    for (const [n, k] of Object.entries(cartes)) { const reste = (parseInt(p[n], 10) || 0) - k; if (reste > 0) p[n] = reste; else delete p[n]; }
    return p;
  }

  // ---- l'historique de la collection (classeur.etat_collection, classeur.evenements) : les mêmes calculs que le PC
  // où sont mes cartes, d'après /api/ou-sont (classeur.index) : {nom: {lieu: exemplaires que j'y ai}}, lieu « c:<classeur> »
  // ou « d:<deck> »
  function etatCollection(ou) {
    const e = {};
    for (const nom of Object.keys(ou || {}).sort()) {
      const v = ou[nom] || {}, x = {};
      const cls = v.classeurs || (v.classeur ? { [CLASSEUR]: v.classeur } : {});
      for (const cl of Object.keys(cls).sort()) if ((parseInt(cls[cl], 10) || 0) > 0) x["c:" + cl] = parseInt(cls[cl], 10);
      for (const d of v.decks || []) if ((parseInt(d[2], 10) || 0) > 0) x["d:" + d[0]] = (x["d:" + d[0]] || 0) + parseInt(d[2], 10);
      if (Object.keys(x).length) e[nom] = x;
    }
    return e;
  }
  // ce qui a bougé entre deux états : [{de, vers, cartes: {nom: n}}], de et vers {classeur} ou {deck} ; de null : les
  // cartes entrent dans la collection, vers null : elles en sortent. Un classeur ou un deck renommé (mêmes cartes sous un
  // autre nom) ne compte pas. Les cartes de chacune : d'abord les classeurs, puis les decks, dans l'ordre des noms
  function evenements(avant, apres) {
    const contenu = (e) => {
      const r = {};
      for (const [nom, x] of Object.entries(e)) for (const [l, n] of Object.entries(x)) (r[l] = r[l] || {})[nom] = n;
      return r;
    };
    const ca = contenu(avant), cb = contenu(apres);
    const memes = (a, b) => { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every((n) => a[n] === b[n]); };
    const renomme = {}, pris = new Set();
    const venus = Object.keys(cb).filter((l) => !(l in ca)).sort();
    for (const l of Object.keys(ca).filter((l) => !(l in cb)).sort()) {
      const v = venus.find((k) => k[0] === l[0] && !pris.has(k) && memes(ca[l], cb[k]));
      if (v) { renomme[l] = v; pris.add(v); }
    }
    const groupes = new Map();
    const noter = (de, vers, nom, n) => {
      const k = `${de || ""}\u0000${vers || ""}`;
      if (!groupes.has(k)) groupes.set(k, { de, vers, cartes: {} });
      const c = groupes.get(k).cartes;
      c[nom] = (c[nom] || 0) + n;
    };
    for (const nom of [...new Set([...Object.keys(avant), ...Object.keys(apres)])].sort()) {
      const a = {}, b = apres[nom] || {};
      for (const [l, n] of Object.entries(avant[nom] || {})) a[renomme[l] || l] = (a[renomme[l] || l] || 0) + n;
      const moins = [], plus = [];
      for (const l of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
        const d = (b[l] || 0) - (a[l] || 0);
        if (d < 0) moins.push([l, -d]); else if (d > 0) plus.push([l, d]);
      }
      while (moins.length && plus.length) {
        const k = Math.min(moins[0][1], plus[0][1]);
        noter(moins[0][0], plus[0][0], nom, k);
        if (!(moins[0][1] -= k)) moins.shift();
        if (!(plus[0][1] -= k)) plus.shift();
      }
      for (const [l, n] of moins) noter(l, null, nom, n);
      for (const [l, n] of plus) noter(null, l, nom, n);
    }
    const lieu = (l) => (l == null ? null : l[0] === "c" ? { classeur: l.slice(2) } : { deck: l.slice(2) });
    return [...groupes.keys()].sort().map((k) => { const g = groupes.get(k); return { de: lieu(g.de), vers: lieu(g.vers), cartes: g.cartes }; });
  }
  // une ligne du fichier de l'historique (classeur.ligne_historique) ; t : « 2026-12-20T11:32:05 », heure de l'appareil
  const ligneHistorique = (t, ev) => JSON.stringify({ t, de: ev.de, vers: ev.vers, cartes: ev.cartes });
  const HISTORIQUE = "Classeur/historique";             // un fichier par appareil et par mois : <AAAA-MM>_<appareil>.jsonl

  return { lire, lireLignes, convertir, texte, categorie, ordonner, modifier, fiche, page, resume, lireClasseur, ecrireClasseur, lienCardmarket, dossier, BASES,
    CLASSEUR, cleTri, classeursDe, trierClasseurs, nomsClasseurs, cheminClasseur, nomClasseur, VERSION_ACHATS, exemplaires, possedeesDe, texteAchats, orphelines, retirerPossedees,
    etatCollection, evenements, ligneHistorique, HISTORIQUE };
})();
