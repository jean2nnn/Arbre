    let personnes = JSON.parse(localStorage.getItem(window.cleArbre ? cleArbre("personnes") : "personnes")) || [];
    let derniereSuppression = null;
    let choixAjout = { pere: "", mere: "", conjoint: "", conjoint2: "" };
    let selecteurEnfants = null;
    let selecteurPhoto = null;
    const champsAjout = {};
    let datesMariage = null;

    const PAGES = ["accueil", "ajouter", "rechercher", "arbre", "arbres"];

    const LARGEUR_BOITE = 150;
    const HAUTEUR_BOITE = 80;
    const ESPACE = 20;
    const ECART_COUPLE = 44;
    const HAUTEUR_LIGNE = 130;

    let zoom = 1;
    let personneCentrale = null;
    let historiqueArbre = [];
    let racineArbre = null;
    let ouverts = null;
    let ancreArbre = null;
    let modeMariage = "etiquette";
    try { modeMariage = localStorage.getItem("modeMariage") || "etiquette"; } catch (e) {}
    let fondArbre = null;
    const MARGE_ARBRE = 160;
    let enveloppeArbre = null;
    let planArbre = null;
    let largeurArbre = 0;
    let hauteurArbre = 0;
    let boitesArbre = new Map();
    let positionsArbre = new Map();

    function basculerPlein(force) {
      const actif = typeof force === "boolean" ? force : !document.body.classList.contains("plein");
      document.body.classList.toggle("plein", actif);
      try {
        if (actif && document.documentElement.requestFullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else if (!actif && document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (e) {}
      setTimeout(() => { if (personneCentrale) defiler(personneCentrale, false); }, 120);
    }

    window.addEventListener("resize", () => {
      const page = document.getElementById("page-arbre");
      if (page && page.style.display !== "none" && personneCentrale) {
        setTimeout(() => defiler(personneCentrale, false), 200);
      }
    });

    function aller(nom) {
      if (nom !== "arbre" && document.body.classList.contains("plein")) basculerPlein(false);
      for (const p of PAGES) {
        document.getElementById("page-" + p).style.display = (p === nom) ? "block" : "none";
      }
      if (window.arbres) arbres.placerCompte(nom);
      if (nom === "arbre") afficherArbre();
      window.scrollTo(0, 0);
    }

    function preparer() {
      personnes.forEach((p, i) => {
        if (!p.id) p.id = Date.now() + i;
        if (!Array.isArray(p.conjoints)) {
          p.conjoints = p.conjointId ? [p.conjointId] : [];
        }
        delete p.conjointId;
      });
    }
    preparer();

    function sauvegarder() {
      try {
        localStorage.setItem(window.cleArbre ? cleArbre("personnes") : "personnes", JSON.stringify(personnes));
      } catch (e) {
        alert("Stockage plein : impossible d'enregistrer. Retire quelques photos ou exporte ton arbre.");
      }
      if (window.synchro) {
        try { window.synchro.apresSauvegarde(); } catch (e) { console.error(e); }
      }
    }

    function trouver(id) {
      return personnes.find(x => String(x.id) === String(id));
    }

    // conjoints réciproques, dans l'ordre des mariages (1er puis 2e)
    function conjointsDe(p) {
      return (p.conjoints || []).map(id => trouver(id)).filter(c =>
        c && c !== p && (c.conjoints || []).map(String).includes(String(p.id)));
    }

    // date de mariage, enregistrée des deux côtés : p.mariages[idConjoint] = {j, m, a}
    function lireMariage(a, b) {
      return (a.mariages && a.mariages[b.id]) || (b.mariages && b.mariages[a.id]) || null;
    }

    function ecrireMariage(a, b, d) {
      const garde = d && (d.a || d.m || d.j || d.div);
      for (const [x, y] of [[a, b], [b, a]]) {
        if (garde) {
          x.mariages = x.mariages || {};
          const r = { j: d.j || "", m: d.m || "", a: d.a || "" };
          if (d.div) { r.div = 1; r.dj = d.dj || ""; r.dm = d.dm || ""; r.da = d.da || ""; }
          x.mariages[y.id] = r;
        } else if (x.mariages) {
          delete x.mariages[y.id];
        }
      }
    }

    function texteMariage(a, b) {
      const d = lireMariage(a, b);
      return d ? formatDate(d.j, d.m, d.a) : "";
    }

    // divorce : même fiche que le mariage, avec div = 1 et une date facultative (dj, dm, da)
    function estDivorce(a, b) {
      const d = lireMariage(a, b);
      return !!(d && d.div);
    }
    function texteDivorce(a, b) {
      const d = lireMariage(a, b);
      return d && d.div ? formatDate(d.dj, d.dm, d.da) : "";
    }

    // champs jour / mois / année pour un mariage, avec case « divorcés » et date de divorce
    function creerDateMariage(etiquette, a, b) {
      const d = (a && b && lireMariage(a, b)) || {};
      const champ = creerDate(etiquette, { mariage: d.a, mariageMois: d.m, mariageJour: d.j }, "mariage");
      const dateDiv = creerDate(etiquette.replace("mariage", "divorce"),
        { divorce: d.da, divorceMois: d.dm, divorceJour: d.dj }, "divorce");
      const ligneDiv = document.createElement("label");
      ligneDiv.style.cssText = "display:block;margin:4px 0";
      const case_ = document.createElement("input");
      case_.type = "checkbox";
      case_.style.cssText = "width:auto;margin-right:8px";
      case_.checked = !!d.div;
      ligneDiv.append(case_, "Divorcés");
      const majDiv = () => { dateDiv.conteneur.style.display = case_.checked ? "block" : "none"; };
      case_.onchange = majDiv;
      majDiv();
      const enveloppe = document.createElement("div");
      enveloppe.append(champ.conteneur, ligneDiv, dateDiv.conteneur);
      champ.conteneur = enveloppe;
      champ.lire = () => {
        const tmp = {};
        appliquerDate(tmp, "mariage", champ.jour.value, champ.mois.value, champ.annee.value);
        const r = { j: tmp.mariageJour, m: tmp.mariageMois, a: tmp.mariage };
        if (case_.checked) {
          appliquerDate(tmp, "divorce", dateDiv.jour.value, dateDiv.mois.value, dateDiv.annee.value);
          r.div = 1; r.dj = tmp.divorceJour; r.dm = tmp.divorceMois; r.da = tmp.divorce;
        }
        return r;
      };
      champ.vider = () => {
        for (const c of [champ, dateDiv]) { c.jour.value = ""; c.mois.value = ""; c.annee.value = ""; }
        case_.checked = false; majDiv();
      };
      return champ;
    }

    function conjointDe(p) {
      return conjointsDe(p)[0] || null;
    }

    function dates(p) {
      if (p.deces) return (p.naissance || "?") + "–" + p.deces;
      return p.naissance || "";
    }

    function chiffre(v, max) {
      const n = parseInt(v, 10);
      return (n >= 1 && n <= max) ? String(n) : "";
    }

    function formatDate(j, m, a) {
      if (!m && !a) return "";
      const p2 = x => String(x).padStart(2, "0");
      return (m && j ? p2(j) + "/" : "") + (m ? p2(m) + "/" : "") + (a || "?");
    }

    function dateComplete(p, qui) {
      return formatDate(p[qui + "Jour"], p[qui + "Mois"], p[qui]);
    }

    function ageInfo(p) {
      const n = parseInt(p.naissance, 10);
      if (isNaN(n)) return null;
      let f, fm, fj;
      if (p.deces) {
        f = parseInt(p.deces, 10);
        fm = parseInt(p.decesMois, 10) || 0;
        fj = parseInt(p.decesJour, 10) || 0;
      } else {
        const now = new Date();
        f = now.getFullYear(); fm = now.getMonth() + 1; fj = now.getDate();
      }
      if (isNaN(f)) return null;
      const bm = parseInt(p.naissanceMois, 10) || 0;
      const bj = parseInt(p.naissanceJour, 10) || 0;
      let ans = f - n;
      let exact = false;
      if (bm && fm) {
        if (fm < bm) { ans--; exact = true; }
        else if (fm > bm) { exact = true; }
        else if (bj && fj) { if (fj < bj) ans--; exact = true; }
      }
      return (ans >= 0 && ans <= 130) ? { ans: ans, exact: exact } : null;
    }

    function age(p) {
      const i = ageInfo(p);
      return i ? i.ans : null;
    }

    function reduirePhoto(fichier, quand) {
      const lecteur = new FileReader();
      lecteur.onload = () => {
        const img = new Image();
        img.onload = () => ouvrirRecadrage(img, quand);
        img.onerror = () => alert("Image illisible.");
        img.src = lecteur.result;
      };
      lecteur.readAsDataURL(fichier);
    }

    // fenêtre de recadrage : déplacer, zoomer, ou garder l'image entière avec des bandes
    function ouvrirRecadrage(img, quand) {
      const T = 256;
      const contenir = T / Math.max(img.width, img.height);
      const remplir = T / Math.min(img.width, img.height);
      const etat = { echelle: contenir, ox: 0, oy: 0, fond: "#000000" };

      const voile = document.createElement("div");
      voile.style.cssText = "position:fixed;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,0.65);z-index:1000;display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box";
      const boite = document.createElement("div");
      boite.style.cssText = "background:#fff;border-radius:16px;padding:14px;width:100%;max-width:310px;text-align:center;max-height:100%;overflow:auto";

      const consigne = document.createElement("div");
      consigne.textContent = "Glisse l'image pour la placer, zoome avec le curseur.";
      consigne.style.cssText = "font-size:0.9em;margin-bottom:8px";

      const canvas = document.createElement("canvas");
      canvas.width = T;
      canvas.height = T;
      canvas.style.cssText = "width:" + T + "px;height:" + T + "px;max-width:100%;border:2px solid #2e7d32;border-radius:12px;touch-action:none;cursor:grab";

      function dessiner(ctx, k) {
        const w = img.width * etat.echelle * k;
        const h = img.height * etat.echelle * k;
        ctx.fillStyle = etat.fond;
        ctx.fillRect(0, 0, T * k, T * k);
        ctx.drawImage(img, T * k / 2 + etat.ox * k - w / 2, T * k / 2 + etat.oy * k - h / 2, w, h);
      }
      const maj = () => dessiner(canvas.getContext("2d"), 1);

      let doigt = null;
      canvas.addEventListener("pointerdown", e => {
        doigt = { x: e.clientX, y: e.clientY, ox: etat.ox, oy: etat.oy };
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener("pointermove", e => {
        if (!doigt) return;
        const r = canvas.getBoundingClientRect().width / T;
        etat.ox = doigt.ox + (e.clientX - doigt.x) / r;
        etat.oy = doigt.oy + (e.clientY - doigt.y) / r;
        maj();
      });
      const fin = () => { doigt = null; };
      canvas.addEventListener("pointerup", fin);
      canvas.addEventListener("pointercancel", fin);

      const curseur = document.createElement("input");
      curseur.type = "range";
      curseur.min = "0";
      curseur.max = "100";
      curseur.style.cssText = "width:100%;margin:8px 0";
      const min = contenir * 0.5, max = Math.max(remplir, contenir) * 4;
      const versCurseur = () => Math.round((etat.echelle - min) / (max - min) * 100);
      curseur.value = versCurseur();
      curseur.oninput = () => {
        etat.echelle = min + (max - min) * curseur.value / 100;
        maj();
      };
      const regler = ech => {
        etat.echelle = ech;
        etat.ox = 0;
        etat.oy = 0;
        curseur.value = versCurseur();
        maj();
      };

      const ligneCadrage = document.createElement("div");
      const entiere = document.createElement("button");
      entiere.textContent = "Image entière (bandes)";
      entiere.onclick = () => regler(contenir);
      const carre = document.createElement("button");
      carre.textContent = "Remplir le carré";
      carre.onclick = () => regler(remplir);
      ligneCadrage.append(entiere, carre);

      const ligneFond = document.createElement("div");
      ligneFond.append("Bandes : ");
      for (const [nom, couleur] of [["Noir", "#000000"], ["Blanc", "#ffffff"], ["Gris", "#9e9e9e"]]) {
        const b = document.createElement("button");
        b.textContent = nom;
        b.style.background = couleur;
        b.style.color = couleur === "#000000" ? "#fff" : "#000";
        b.style.border = "1px solid #888";
        b.onclick = () => { etat.fond = couleur; maj(); };
        ligneFond.appendChild(b);
      }

      const ligneFin = document.createElement("div");
      ligneFin.style.marginTop = "10px";
      const ok = document.createElement("button");
      ok.textContent = "✔ Valider";
      ok.onclick = () => {
        const sortie = document.createElement("canvas");
        sortie.width = 128;
        sortie.height = 128;
        dessiner(sortie.getContext("2d"), 128 / T);
        document.body.removeChild(voile);
        quand(sortie.toDataURL("image/jpeg", 0.75));
      };
      const non = document.createElement("button");
      non.textContent = "Annuler";
      non.style.background = "#9e9e9e";
      non.onclick = () => document.body.removeChild(voile);
      ligneFin.append(ok, non);

      boite.append(consigne, canvas, curseur, ligneCadrage, ligneFond, ligneFin);
      voile.appendChild(boite);
      document.body.appendChild(voile);
      maj();
    }

    function creerPhoto(initiale) {
      const etat = { data: initiale || "" };
      const conteneur = document.createElement("div");
      conteneur.className = "bloc-photo";
      const titre = document.createElement("div");
      titre.textContent = "Photo (facultative)";
      const apercu = document.createElement("img");
      apercu.className = "portrait";
      const choisir = document.createElement("button");
      choisir.type = "button";
      choisir.textContent = "📷 Choisir une photo";
      const retirer = document.createElement("button");
      retirer.type = "button";
      retirer.textContent = "Retirer";
      const fichier = document.createElement("input");
      fichier.type = "file";
      fichier.accept = "image/*";
      fichier.style.display = "none";
      const maj = () => {
        apercu.style.display = etat.data ? "block" : "none";
        apercu.src = etat.data;
        retirer.style.display = etat.data ? "inline-block" : "none";
      };
      choisir.onclick = () => fichier.click();
      retirer.onclick = () => { etat.data = ""; maj(); };
      fichier.onchange = () => {
        if (fichier.files[0]) reduirePhoto(fichier.files[0], data => { etat.data = data; maj(); });
        fichier.value = "";
      };
      maj();
      conteneur.append(titre, apercu, choisir, retirer, fichier);
      return { conteneur: conteneur, etat: etat };
    }

    function creerDate(etiquette, p, cle) {
      const conteneur = document.createElement("div");
      conteneur.className = "bloc-date";
      const titre = document.createElement("div");
      titre.textContent = etiquette + " (jour et mois facultatifs)";
      const ligne = document.createElement("div");
      ligne.className = "ligne-date";
      const mk = (cls, ph, val) => {
        const i = document.createElement("input");
        i.className = cls;
        i.placeholder = ph;
        i.value = val || "";
        i.inputMode = "numeric";
        i.autocomplete = "off";
        return i;
      };
      const jour = mk("j", "Jour", p[cle + "Jour"]);
      const mois = mk("m", "Mois", p[cle + "Mois"]);
      const annee = mk("", "Année", p[cle]);
      jour.maxLength = 2;
      mois.maxLength = 2;
      ligne.append(jour, mois, annee);
      conteneur.append(titre, ligne);
      return { conteneur: conteneur, jour: jour, mois: mois, annee: annee };
    }

    function appliquerDate(p, cle, jour, mois, annee) {
      const m = chiffre(mois, 12);
      p[cle] = annee.trim();
      p[cle + "Mois"] = m;
      p[cle + "Jour"] = m ? chiffre(jour, 31) : "";
    }

    function libelle(p) {
      let texte = (p.prenom + " " + p.nom).trim();
      if (p.nomJeuneFille) texte += " (née " + p.nomJeuneFille + ")";
      const d = dates(p);
      if (d) texte += ", " + d;
      return texte;
    }

    function normaliser(texte) {
      return (texte || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    function creerChoix(etiquette, valeurId, exclus, quandChoisi, vider) {
      let choisiId = valeurId;

      const conteneur = document.createElement("div");
      conteneur.className = "choix";

      const nomChamp = document.createElement("span");
      nomChamp.textContent = etiquette;

      const champ = document.createElement("input");
      champ.placeholder = "taper un nom";
      champ.autocomplete = "off";
      const actuel = trouver(choisiId);
      champ.value = actuel ? libelle(actuel) : "";

      const zone = document.createElement("div");
      zone.className = "suggestions";

      champ.onfocus = () => champ.select();

      champ.oninput = () => {
        zone.innerHTML = "";
        const saisie = normaliser(champ.value.trim());
        if (saisie === "") {
          if (choisiId !== "") {
            choisiId = "";
            quandChoisi(null);
          }
          return;
        }
        const mots = saisie.split(" ");
        const trouves = personnes
          .filter(p => !exclus.includes(p))
          .filter(p => {
            const texte = normaliser(p.prenom + " " + p.nom + " " + (p.nomJeuneFille || ""));
            return mots.every(mot => texte.includes(mot));
          })
          .slice(0, 6);
        for (const p of trouves) {
          const bouton = document.createElement("button");
          bouton.textContent = libelle(p);
          bouton.onclick = () => {
            zone.innerHTML = "";
            if (vider) {
              choisiId = "";
              champ.value = "";
            } else {
              choisiId = p.id;
              champ.value = libelle(p);
            }
            quandChoisi(p);
          };
          zone.appendChild(bouton);
        }
      };

      champ.onblur = () => setTimeout(() => {
        zone.innerHTML = "";
        const p = trouver(choisiId);
        champ.value = p ? libelle(p) : "";
      }, 200);

      conteneur.append(nomChamp, champ, zone);

      // pour remplir ou proposer automatiquement une personne depuis l'extérieur
      conteneur.estVide = () => !trouver(choisiId);
      conteneur.definir = p => {
        choisiId = p.id;
        champ.value = libelle(p);
        zone.innerHTML = "";
        quandChoisi(p);
      };
      conteneur.proposer = (liste, titre) => {
        zone.innerHTML = "";
        const t = document.createElement("div");
        t.textContent = titre;
        t.style.cssText = "font-size:0.85em;color:#555;margin:4px 0 2px";
        zone.appendChild(t);
        for (const p of liste) {
          const b = document.createElement("button");
          b.textContent = libelle(p);
          b.onclick = () => conteneur.definir(p);
          zone.appendChild(b);
        }
        const f = document.createElement("button");
        f.className = "fermer";
        f.textContent = "✕ Fermer (ou taper un autre nom)";
        f.onclick = () => { zone.innerHTML = ""; };
        zone.appendChild(f);
      };
      return conteneur;
    }

    // père choisi → propose sa ou ses conjointes comme mère (et inversement)
    function autoCompleterParent(parent, cible) {
      if (!parent || !cible || !cible.estVide()) return;
      const cs = conjointsDe(parent);
      if (cs.length === 1) cible.definir(cs[0]);
      else if (cs.length > 1) cible.proposer(cs, "Conjoints de " + parent.prenom + " " + parent.nom + " :");
    }

    function creerChampEtiquete(etiquette, valeur) {
      const conteneur = document.createElement("div");
      conteneur.className = "choix";
      const nom = document.createElement("span");
      nom.textContent = etiquette;
      const input = document.createElement("input");
      input.value = valeur || "";
      input.autocomplete = "off";
      conteneur.append(nom, input);
      return { conteneur: conteneur, input: input };
    }

    function remplirChoix() {
      const modeles = [
        ["pere", "Père"],
        ["mere", "Mère"],
        ["conjoint", "Conjoint"],
        ["conjoint2", "2e conjoint (si remarié)"]
      ];
      for (const [cle, etiquette] of modeles) {
        if (!trouver(choixAjout[cle])) choixAjout[cle] = "";
        const zone = document.getElementById("choix-" + cle);
        zone.innerHTML = "";
        const el = creerChoix(etiquette, choixAjout[cle], [], p => {
          choixAjout[cle] = p ? p.id : "";
          if (p && cle === "pere") autoCompleterParent(p, champsAjout.mere);
          if (p && cle === "mere") autoCompleterParent(p, champsAjout.pere);
        });
        champsAjout[cle] = el;
        zone.appendChild(el);
      }
      if (!datesMariage) {
        datesMariage = [
          creerDateMariage("Date du mariage"),
          creerDateMariage("Date du 2e mariage")
        ];
        for (const [i, id] of ["date-mariage1", "date-mariage2"].entries()) {
          const z = document.getElementById(id);
          z.innerHTML = "";
          z.appendChild(datesMariage[i].conteneur);
        }
      }
      if (!selecteurPhoto) {
        selecteurPhoto = creerPhoto("");
        const zonePhoto = document.getElementById("choix-photo");
        zonePhoto.innerHTML = "";
        zonePhoto.appendChild(selecteurPhoto.conteneur);
      }
      if (!selecteurEnfants) {
        selecteurEnfants = creerEnfants([]);
        const zoneEnfants = document.getElementById("choix-enfants");
        zoneEnfants.innerHTML = "";
        zoneEnfants.appendChild(selecteurEnfants.conteneur);
      }
    }

    function ajouter() {
      const prenom = majusculesNom(document.getElementById("prenom").value);
      if (prenom === "") return;
      const personne = {
        id: Date.now(),
        prenom: prenom,
        nom: majusculesNom(document.getElementById("nom").value),
        nomJeuneFille: majusculesNom(document.getElementById("jeunefille").value),
        pereId: choixAjout.pere,
        mereId: choixAjout.mere,
        conjoints: [],
        photo: selecteurPhoto ? selecteurPhoto.etat.data : ""
      };
      for (const [cle, prefixe] of [["naissance", "naissance"], ["deces", "deces"]]) {
        appliquerDate(personne, cle,
          document.getElementById(prefixe + "-jour").value,
          document.getElementById(prefixe + "-mois").value,
          document.getElementById(prefixe).value);
      }
      selecteurPhoto = null;
      personnes.push(personne);
      const idsConj = [choixAjout.conjoint, choixAjout.conjoint2].filter(x => x !== "" && x !== undefined);
      if (idsConj.length > 0) {
        definirConjoints(personne, idsConj);
        idsConj.forEach((id, i) => {
          const c = trouver(id);
          if (c && datesMariage && conjointsDe(personne).includes(c)) {
            ecrireMariage(personne, c, datesMariage[i === 0 ? 0 : 1].lire());
          }
        });
      }
      if (datesMariage) { datesMariage[0].vider(); datesMariage[1].vider(); }
      if (selecteurEnfants) rattacherEnfants(personne, selecteurEnfants.etat);
      selecteurEnfants = null;
      sauvegarder();
      document.getElementById("message").textContent =
        "✔ " + (personne.prenom + " " + personne.nom).trim() + " ajouté(e).";
      document.getElementById("prenom").value = "";
      document.getElementById("nom").value = "";
      document.getElementById("jeunefille").value = "";
      for (const id of ["naissance", "deces", "naissance-jour", "naissance-mois", "deces-jour", "deces-mois"]) {
        document.getElementById(id).value = "";
      }
      choixAjout = { pere: "", mere: "", conjoint: "", conjoint2: "" };
      cacherSuggestions("suggestions");
      cacherSuggestions("suggestions-jf");
      afficher();
    }

    function supprimer(personne) {
      derniereSuppression = {
        personne: personne,
        position: personnes.indexOf(personne)
      };
      personnes = personnes.filter(x => x !== personne);
      sauvegarder();
      afficher();
    }

    function annuler() {
      if (!derniereSuppression) return;
      personnes.splice(derniereSuppression.position, 0, derniereSuppression.personne);
      derniereSuppression = null;
      sauvegarder();
      afficher();
      rechercher();
    }

    function exporter() {
      const texte = JSON.stringify(personnes, null, 2);
      const blob = new Blob([texte], { type: "application/json" });
      const lien = document.createElement("a");
      lien.href = URL.createObjectURL(blob);
      lien.download = (window.ARBRE ? "arbre-" + (window.ARBRE.nom.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sans-nom") : "arbre") + ".json";
      lien.click();
    }

    function reinitialiserArbre() {
      racineArbre = null;
      ouverts = null;
      personneCentrale = null;
      historiqueArbre = [];
    }

    function importer(event) {
      const fichier = event.target.files[0];
      if (!fichier) return;
      const lecteur = new FileReader();
      lecteur.onload = () => {
        try {
          const donnees = JSON.parse(lecteur.result);
          if (!Array.isArray(donnees)) throw new Error("format");
          const enLigne = window.synchro && window.synchro.actif();
          if (!confirm(enLigne
            ? "ATTENTION : l'arbre est partagé en ligne avec toute la famille.\n\nRemplacer l'arbre actuel — y compris l'arbre en ligne — par ce fichier ?"
            : "Remplacer l'arbre actuel par ce fichier ?")) return;
          personnes = donnees;
          preparer();
          derniereSuppression = null;
          reinitialiserArbre();
          sauvegarder();
          afficher();
          rechercher();
        } catch (e) {
          alert("Fichier invalide.");
        }
      };
      lecteur.readAsText(fichier);
      event.target.value = "";
    }

    function enfantsDe(parent) {
      return personnes.filter(p =>
        String(p.pereId) === String(parent.id) ||
        String(p.mereId) === String(parent.id)
      );
    }

    function descendants(personne) {
      let resultat = [];
      for (const enfant of enfantsDe(personne)) {
        resultat.push(enfant);
        resultat = resultat.concat(descendants(enfant));
      }
      return resultat;
    }

    function ancetres(p, vus) {
      vus = vus || new Set();
      for (const id of [p.pereId, p.mereId]) {
        const parent = trouver(id);
        if (parent && !vus.has(parent)) {
          vus.add(parent);
          ancetres(parent, vus);
        }
      }
      return Array.from(vus);
    }

    function fratrie(personne) {
      const meme = (a, b) => a !== "" && a !== undefined && String(a) === String(b);
      const res = [];
      for (const p of personnes) {
        if (p === personne) continue;
        const pere = meme(personne.pereId, p.pereId);
        const mere = meme(personne.mereId, p.mereId);
        if (pere || mere) res.push({ personne: p, complet: pere && mere });
      }
      return res;
    }

    function creerEnfants(exclusDepart) {
      const etat = { role: "pere", ids: [] };
      const exclus = exclusDepart.slice();

      const conteneur = document.createElement("div");
      conteneur.className = "choix";
      conteneur.style.marginTop = "10px";

      const ligne = document.createElement("div");
      ligne.append("Enfants déjà enregistrés, rattachés comme : ");
      const role = document.createElement("select");
      role.innerHTML = '<option value="pere">Père</option><option value="mere">Mère</option>';
      role.onchange = () => { etat.role = role.value; };
      ligne.appendChild(role);

      const liste = document.createElement("div");
      const dessiner = () => {
        liste.innerHTML = "";
        for (const id of etat.ids) {
          const e = trouver(id);
          if (!e) continue;
          const d = document.createElement("div");
          d.append("• " + libelle(e) + " ");
          const x = document.createElement("button");
          x.textContent = "✕";
          x.onclick = () => {
            etat.ids = etat.ids.filter(i => i !== id);
            const k = exclus.indexOf(e);
            if (k >= 0) exclus.splice(k, 1);
            dessiner();
          };
          d.appendChild(x);
          liste.appendChild(d);
        }
      };

      const champ = creerChoix("Ajouter un enfant", "", exclus, p => {
        if (p && !etat.ids.includes(p.id)) {
          etat.ids.push(p.id);
          exclus.push(p);
          dessiner();
        }
      }, true);

      conteneur.append(ligne, liste, champ);
      return { conteneur: conteneur, etat: etat };
    }

    function rattacherEnfants(parent, etat) {
      const cle = etat.role === "pere" ? "pereId" : "mereId";
      const nomRole = etat.role === "pere" ? "un père" : "une mère";
      for (const id of etat.ids) {
        const enfant = trouver(id);
        if (!enfant || enfant === parent) continue;
        if (descendants(enfant).includes(parent)) {
          alert(libelle(enfant) + " ne peut pas être enfant de " + libelle(parent) + " (déjà son ancêtre).");
          continue;
        }
        const ancien = trouver(enfant[cle]);
        if (ancien && ancien !== parent) {
          if (!confirm(libelle(enfant) + " a déjà " + nomRole + " (" + libelle(ancien) + "). Remplacer ?")) continue;
        }
        enfant[cle] = parent.id;
      }
    }

    function creerLien(personne) {
      const bouton = document.createElement("button");
      bouton.textContent = libelle(personne);
      bouton.onclick = () => afficherFiche(personne);
      return bouton;
    }

    function effacerRecherche() {
      const champ = document.getElementById("recherche");
      champ.value = "";
      rechercher();
      champ.focus();
    }

    function rechercher() {
      document.getElementById("effacer-recherche").style.display =
        document.getElementById("recherche").value !== "" ? "block" : "none";
      const saisie = normaliser(document.getElementById("recherche").value.trim());
      const zone = document.getElementById("resultats");
      zone.innerHTML = "";
      document.getElementById("fiche").innerHTML = "";
      if (saisie === "") return;

      const mots = saisie.split(" ");
      const trouves = personnes.filter(p => {
        const texte = normaliser(p.prenom + " " + p.nom + " " + (p.nomJeuneFille || ""));
        return mots.every(mot => texte.includes(mot));
      });

      if (trouves.length === 0) {
        zone.textContent = "Aucun résultat.";
        return;
      }
      for (const p of trouves) {
        const div = document.createElement("div");
        div.appendChild(creerLien(p));
        zone.appendChild(div);
      }
    }

    function ajouterParent(fiche, etiquette, id) {
      const ligne = document.createElement("p");
      ligne.textContent = etiquette + " : ";
      const parent = trouver(id);
      if (parent) {
        ligne.appendChild(creerLien(parent));
      } else {
        ligne.append("non renseigné");
      }
      fiche.appendChild(ligne);
    }

    function afficherFiche(personne) {
      document.getElementById("resultats").innerHTML = "";
      const fiche = document.getElementById("fiche");
      fiche.innerHTML = "";

      if (personne.photo) {
        const img = document.createElement("img");
        img.className = "portrait";
        img.src = personne.photo;
        fiche.appendChild(img);
      }
      const titre = document.createElement("h3");
      titre.textContent = (personne.prenom + " " + personne.nom).trim();
      fiche.appendChild(titre);

      if (personne.nomJeuneFille) {
        const p = document.createElement("p");
        p.textContent = "Nom de jeune fille : " + personne.nomJeuneFille;
        fiche.appendChild(p);
      }
      const dn = dateComplete(personne, "naissance");
      if (dn) {
        const p = document.createElement("p");
        p.textContent = "Naissance : " + dn;
        fiche.appendChild(p);
      }
      const dd = dateComplete(personne, "deces");
      if (dd) {
        const p = document.createElement("p");
        p.textContent = "Décès : " + dd;
        fiche.appendChild(p);
      }

      const info = ageInfo(personne);
      if (info) {
        const p = document.createElement("p");
        p.textContent = (personne.deces ? "Âge au décès : " : "Âge actuel : ") +
          (info.exact ? "" : "environ ") + info.ans + " an" + (info.ans > 1 ? "s" : "");
        fiche.appendChild(p);
      }
      if (personne.note) {
        const p = document.createElement("p");
        p.style.whiteSpace = "pre-wrap";
        p.style.background = "#fff8e1";
        p.style.padding = "8px 10px";
        p.style.borderRadius = "10px";
        p.textContent = "📝 " + personne.note;
        fiche.appendChild(p);
      }

      ajouterParent(fiche, "Père", personne.pereId);
      ajouterParent(fiche, "Mère", personne.mereId);
      const epoux = conjointsDe(personne);
      if (epoux.length <= 1) {
        ajouterParent(fiche, "Conjoint", epoux.length ? epoux[0].id : "");
      } else {
        ajouterParent(fiche, "Conjoint (1er mariage)", epoux[0].id);
        ajouterParent(fiche, "Conjoint (2e mariage)", epoux[1].id);
      }
      // date de mariage à la suite de chaque ligne de conjoint
      const lignesConj = Array.from(fiche.children).slice(-epoux.length);
      if (epoux.length > 0) {
        epoux.forEach((c, i) => {
          const t = texteMariage(personne, c);
          const div = estDivorce(personne, c);
          const td = texteDivorce(personne, c);
          let txt = t ? " — marié(e) le " + t : (div ? " — marié(e)" : "");
          if (div) txt += ", divorcé(e)" + (td ? " le " + td : "");
          if (txt) lignesConj[epoux.length === 1 ? 0 : i].append(txt);
        });
      }

      const freres = fratrie(personne);
      const titreFreres = document.createElement("p");
      titreFreres.textContent = freres.length === 0 ? "Frères et sœurs : aucun enregistré" : "Frères et sœurs :";
      fiche.appendChild(titreFreres);
      if (freres.length > 0) {
        const ulF = document.createElement("ul");
        for (const f of freres) {
          const li = document.createElement("li");
          li.appendChild(creerLien(f.personne));
          if (!f.complet) li.append(" (demi-frère/sœur)");
          ulF.appendChild(li);
        }
        fiche.appendChild(ulF);
      }

      const enfants = enfantsDe(personne);
      const titreEnfants = document.createElement("p");
      titreEnfants.textContent = enfants.length === 0 ? "Enfants : aucun enregistré" : "Enfants :";
      fiche.appendChild(titreEnfants);

      if (enfants.length > 0) {
        const ul = document.createElement("ul");
        for (const enfant of enfants) {
          const li = document.createElement("li");
          li.appendChild(creerLien(enfant));
          ul.appendChild(li);
        }
        fiche.appendChild(ul);
      }

      const modifier = document.createElement("button");
      modifier.textContent = "Modifier";
      modifier.onclick = () => modifierFiche(personne);

      const voir = document.createElement("button");
      voir.textContent = "Voir dans l'arbre";
      voir.onclick = () => voirDansArbre(personne);

      const sup = document.createElement("button");
      sup.textContent = "Supprimer";
      sup.onclick = () => {
        if (!confirm("Supprimer " + (personne.prenom + " " + personne.nom).trim() + " ?")) return;
        supprimer(personne);
        rechercher();
      };

      const depart = document.createElement("button");
      depart.textContent = "🎯 Point de départ";
      depart.title = "Ouvrir l'arbre centré sur cette personne (pour ton compte)";
      depart.onclick = () => {
        arbres.definirCentre(personne);
        alert(libelle(personne) + " est maintenant le point de départ de cet arbre pour ton compte.");
      };

      const actions = document.createElement("div");
      actions.append(modifier, voir, depart, sup);
      fiche.appendChild(actions);
    }

    function modifierFiche(personne) {
      const fiche = document.getElementById("fiche");
      fiche.innerHTML = "";

      const titre = document.createElement("h3");
      titre.textContent = "Modifier " + (personne.prenom + " " + personne.nom).trim();

      const prenom = creerChampEtiquete("Prénom", personne.prenom);
      const nom = creerChampEtiquete("Nom", personne.nom);
      const jeunefille = creerChampEtiquete("Jeune fille", personne.nomJeuneFille);
      const naissance = creerDate("Naissance", personne, "naissance");
      const deces = creerDate("Décès", personne, "deces");
      const photo = creerPhoto(personne.photo);

      fiche.append(titre, prenom.conteneur, nom.conteneur, jeunefille.conteneur,
        naissance.conteneur, deces.conteneur, photo.conteneur);

      const zoneNote = document.createElement("textarea");
      zoneNote.placeholder = "Note (anecdote, métier, lieu de vie…)";
      zoneNote.value = personne.note || "";
      zoneNote.rows = 4;
      zoneNote.style.cssText = "display:block;width:100%;box-sizing:border-box;padding:8px;margin:6px 0;font:inherit;border:1px solid #bcc9b8;border-radius:12px";
      fiche.appendChild(zoneNote);

      const actuels = conjointsDe(personne);
      const brouillon = {
        pere: personne.pereId || "",
        mere: personne.mereId || "",
        conjoint: actuels[0] ? actuels[0].id : "",
        conjoint2: actuels[1] ? actuels[1].id : ""
      };
      const exclus = [personne].concat(descendants(personne));

      let elMere = null, elPere = null;
      elPere = creerChoix("Père", brouillon.pere, exclus, p => {
        brouillon.pere = p ? p.id : "";
        if (p) autoCompleterParent(p, elMere);
      });
      elMere = creerChoix("Mère", brouillon.mere, exclus, p => {
        brouillon.mere = p ? p.id : "";
        if (p) autoCompleterParent(p, elPere);
      });
      fiche.append(elPere, elMere);
      fiche.appendChild(creerChoix("Conjoint", brouillon.conjoint, [personne], p => {
        brouillon.conjoint = p ? p.id : "";
      }));
      const dateM1 = creerDateMariage("Date du mariage", personne, actuels[0]);
      fiche.appendChild(dateM1.conteneur);
      fiche.appendChild(creerChoix("2e conjoint", brouillon.conjoint2, [personne], p => {
        brouillon.conjoint2 = p ? p.id : "";
      }));
      const dateM2 = creerDateMariage("Date du 2e mariage", personne, actuels[1]);
      fiche.appendChild(dateM2.conteneur);

      const exclusEnfants = [personne].concat(ancetres(personne), enfantsDe(personne));
      const selEnfants = creerEnfants(exclusEnfants);
      fiche.appendChild(selEnfants.conteneur);

      const ok = document.createElement("button");
      ok.textContent = "Enregistrer";
      ok.onclick = () => {
        if (prenom.input.value === "") return;
        personne.prenom = majusculesNom(prenom.input.value);
        personne.nom = majusculesNom(nom.input.value);
        personne.nomJeuneFille = majusculesNom(jeunefille.input.value);
        appliquerDate(personne, "naissance", naissance.jour.value, naissance.mois.value, naissance.annee.value);
        appliquerDate(personne, "deces", deces.jour.value, deces.mois.value, deces.annee.value);
        personne.photo = photo.etat.data;
        personne.note = zoneNote.value.trim();
        personne.pereId = brouillon.pere;
        personne.mereId = brouillon.mere;
        rattacherEnfants(personne, selEnfants.etat);
        const nouveaux = [brouillon.conjoint, brouillon.conjoint2].filter(x => x !== "" && x !== undefined);
        const avant = conjointsDe(personne).map(c => String(c.id));
        if (nouveaux.map(String).join(",") !== avant.join(",")) {
          definirConjoints(personne, nouveaux);
        }
        [[brouillon.conjoint, dateM1], [brouillon.conjoint2, dateM2]].forEach(([id, champ]) => {
          const c = id !== "" && id !== undefined ? trouver(id) : null;
          if (c && conjointsDe(personne).includes(c)) ecrireMariage(personne, c, champ.lire());
        });
        sauvegarder();
        afficher();
        afficherFiche(personne);
      };

      const non = document.createElement("button");
      non.textContent = "Annuler";
      non.onclick = () => afficherFiche(personne);

      fiche.append(ok, non);
    }

    function suggerer(champ, zoneId, suivantId) {
      const zone = document.getElementById(zoneId);
      zone.innerHTML = "";
      const saisie = normaliser(champ.value.trim());
      if (saisie === "") return;

      const noms = [];
      for (const p of personnes) {
        for (const nom of [p.nom, p.nomJeuneFille]) {
          if (nom && normaliser(nom).startsWith(saisie) && !noms.includes(nom)) {
            noms.push(nom);
          }
        }
      }
      noms.sort();

      let nb = 0;
      for (const nom of noms.slice(0, 6)) {
        if (nom === champ.value) continue;
        const bouton = document.createElement("button");
        bouton.textContent = nom;
        bouton.onclick = () => {
          champ.value = nom;
          cacherSuggestions(zoneId);
          document.getElementById(suivantId).focus();
        };
        zone.appendChild(bouton);
        nb++;
      }
      if (nb > 0) {
        const fermer = document.createElement("button");
        fermer.className = "fermer";
        fermer.textContent = "✕ Fermer les suggestions";
        fermer.onclick = () => cacherSuggestions(zoneId);
        zone.appendChild(fermer);
      }
    }

    function cacherSuggestions(zoneId) {
      document.getElementById(zoneId).innerHTML = "";
    }

    const PARTICULES = ["de", "du", "des", "le", "la", "les", "van", "von", "der", "den", "di", "da", "dos", "del", "al", "el", "y", "et", "ter", "ten"];

    function majusculesNom(texte) {
      const mots = texte.trim().split(/\s+/).filter(m => m !== "");
      return mots.map((mot, i) => {
        const bas = mot.toLowerCase();
        if (PARTICULES.includes(bas)) {
          // particule tapée en minuscules : on la garde ; sinon majuscule initiale
          return (mot === bas) ? bas : bas.charAt(0).toUpperCase() + bas.slice(1);
        }
        // gérer les tirets et apostrophes : jean-pierre → Jean-Pierre, d'artagnan → d'Artagnan
        return bas.split("-").map(partie => {
          const morceaux = partie.split(/(['’])/);
          return morceaux.map((m, k) => {
            if (m === "'" || m === "’" || m === "") return m;
            if (k === 0 && morceaux.length > 1 && ["d", "l"].includes(m) && mot.charAt(0) === mot.charAt(0).toLowerCase()) return m;
            return m.charAt(0).toUpperCase() + m.slice(1);
          }).join("");
        }).join("-");
      }).join(" ");
    }

    // définit les conjoints (1er et 2e mariage) de façon réciproque
    // quand deux personnes forment un couple : les enfants de l'une sans second parent sont proposés à l'autre
    function completerEnfants(a, b) {
      const aFaire = [];
      for (const [parent, autre] of [[a, b], [b, a]]) {
        for (const e of enfantsDe(parent)) {
          const cle = String(e.pereId) === String(parent.id) ? "mereId" : "pereId";
          if (!trouver(e[cle]) && e !== autre && !descendants(e).includes(autre)) {
            aFaire.push({ enfant: e, cle: cle, autre: autre, parent: parent });
          }
        }
      }
      if (aFaire.length === 0) return;
      const lignes = aFaire.slice(0, 10).map(x =>
        "• " + (x.enfant.prenom + " " + x.enfant.nom).trim() + " (enfant de " + x.parent.prenom + " " + x.parent.nom +
        ") → avec " + x.autre.prenom + " " + x.autre.nom);
      if (aFaire.length > 10) lignes.push("… et " + (aFaire.length - 10) + " autre(s)");
      if (!confirm("Ces enfants n'ont pas encore de second parent enregistré. Les rattacher au nouveau couple ?\n\n" + lignes.join("\n"))) return;
      for (const x of aFaire) x.enfant[x.cle] = x.autre.id;
    }

    function definirConjoints(personne, ids) {
      const dejaConjoints = conjointsDe(personne);
      const voulus = [];
      for (const id of ids) {
        const c = trouver(id);
        if (c && c !== personne && !voulus.includes(c)) voulus.push(c);
      }
      voulus.splice(2);

      for (const ancien of conjointsDe(personne)) {
        if (!voulus.includes(ancien)) {
          ancien.conjoints = (ancien.conjoints || []).filter(x => String(x) !== String(personne.id));
          ecrireMariage(personne, ancien, null);
        }
      }
      personne.conjoints = voulus.map(c => c.id);

      for (const c of voulus) {
        let liste = (c.conjoints || []).filter(x => String(x) !== String(personne.id));
        const autres = conjointsDe(c).filter(x => x !== personne);
        if (autres.length >= 2) {
          if (!confirm(libelle(c) + " a déjà deux conjoints. Remplacer le 2e (" + libelle(autres[1]) + ") ?")) {
            personne.conjoints = personne.conjoints.filter(x => String(x) !== String(c.id));
            continue;
          }
          autres[1].conjoints = (autres[1].conjoints || []).filter(x => String(x) !== String(c.id));
          liste = liste.filter(x => String(x) !== String(autres[1].id));
        }
        const dejaLie = (c.conjoints || []).map(String).includes(String(personne.id));
        if (dejaLie) continue;
        liste.push(personne.id);
        c.conjoints = liste;
        if (!dejaConjoints.includes(c)) completerEnfants(personne, c);
      }
      sauvegarder();
      afficher();
    }

    function afficher() {
      const n = personnes.length;
      document.getElementById("compteur").textContent =
        n === 0 ? "Aucune personne enregistrée" : "👥 " + n + " personne" + (n > 1 ? "s" : "") + " enregistrée" + (n > 1 ? "s" : "");
      afficherArbre();
      if (window.arbres) { arbres.majAccueil(); arbres.verifierCentre(); }
      const visible = derniereSuppression ? "inline" : "none";
      document.getElementById("annuler").style.display = visible;
      document.getElementById("annuler-recherche").style.display = visible;
      remplirChoix();
    }

    function construireAretes() {
      const index = new Map();
      for (const p of personnes) index.set(String(p.id), p);
      const aretes = [];
      const groupes = new Map();
      for (const p of personnes) groupes.set(p, { haut: [], bas: [], cote: [] });
      const vus = new Set();

      const ajouter = (cle, a, b, ga, gb) => {
        if (vus.has(cle)) return;
        vus.add(cle);
        const e = { cle: cle, a: a, b: b };
        aretes.push(e);
        groupes.get(a)[ga].push(e);
        groupes.get(b)[gb].push(e);
      };

      for (const p of personnes) {
        for (const id of [p.pereId, p.mereId]) {
          const parent = index.get(String(id));
          if (parent && parent !== p) ajouter("e" + p.id + ">" + parent.id, p, parent, "haut", "bas");
        }
        for (const id of (p.conjoints || [])) {
          const c = index.get(String(id));
          if (c && c !== p && (c.conjoints || []).map(String).includes(String(p.id))) {
            const cle = String(p.id) < String(c.id) ? "c" + p.id + "-" + c.id : "c" + c.id + "-" + p.id;
            ajouter(cle, p, c, "cote", "cote");
          }
        }
      }
      return { aretes: aretes, groupes: groupes };
    }

    function autre(e, p) {
      return e.a === p ? e.b : e.a;
    }

    function toutesAretes(graphe, p) {
      const g = graphe.groupes.get(p);
      return g.haut.concat(g.bas, g.cote);
    }

    function parcourir(graphe, ouvertes) {
      const profondeur = new Map();
      const arrivee = new Map();
      profondeur.set(racineArbre, 0);
      const ordre = [racineArbre];
      for (let i = 0; i < ordre.length; i++) {
        const p = ordre[i];
        for (const e of toutesAretes(graphe, p)) {
          if (!ouvertes.has(e.cle)) continue;
          const v = autre(e, p);
          if (!profondeur.has(v)) {
            profondeur.set(v, profondeur.get(p) + 1);
            arrivee.set(v, e);
            ordre.push(v);
          }
        }
      }
      const rang = new Map(personnes.map((p, i) => [p, i]));
      ordre.sort((x, y) => rang.get(x) - rang.get(y));
      return { ordre: ordre, profondeur: profondeur, arrivee: arrivee };
    }

    function calculerVisibles() {
      const graphe = construireAretes();
      if (!ouverts) {
        ouverts = new Set();
        for (const e of toutesAretes(graphe, racineArbre)) ouverts.add(e.cle);
      }
      const r = parcourir(graphe, ouverts);
      return { visibles: r.ordre, profondeur: r.profondeur, arrivee: r.arrivee, graphe: graphe };
    }

    function calculerCarte(liste) {
      const index = new Map();
      for (const p of liste) index.set(String(p.id), p);
      const lire = id => index.get(String(id));
      const conjointsLocaux = p => (p.conjoints || []).map(lire).filter(c =>
        c && c !== p && (c.conjoints || []).map(String).includes(String(p.id)));
      const parentsDe = p => [lire(p.pereId), lire(p.mereId)].filter(x => x && x !== p);

      const enfantsParPersonne = new Map();
      for (const p of liste) {
        for (const parent of parentsDe(p)) {
          if (!enfantsParPersonne.has(parent)) enfantsParPersonne.set(parent, []);
          const enfants = enfantsParPersonne.get(parent);
          if (!enfants.includes(p)) enfants.push(p);
        }
      }

      // Générations : un enfant est toujours une ligne sous ses parents.
      // Deux conjoints sans ancêtre commun sont alignés sur la même ligne (on descend la famille la plus courte) ;
      // s'ils ont un ancêtre commun (ex. oncle et nièce), chacun garde sa génération.
      const racineDe = new Map();
      for (const p of liste) racineDe.set(p, 0);
      const genDe = new Map();
      function calculerGen() {
        genDe.clear();
        const calcul = (p, pile) => {
          if (genDe.has(p)) return genDe.get(p);
          if (pile.has(p)) return racineDe.get(p);
          pile.add(p);
          const par = parentsDe(p);
          const g = par.length ? Math.max(...par.map(q => calcul(q, pile))) + 1 : racineDe.get(p);
          pile.delete(p);
          genDe.set(p, g);
          return g;
        };
        for (const p of liste) calcul(p, new Set());
      }
      const ancetresListe = (p, vus) => {
        vus = vus || new Set();
        for (const q of parentsDe(p)) {
          if (!vus.has(q)) { vus.add(q); ancetresListe(q, vus); }
        }
        return vus;
      };
      const racinesDe = p => {
        const anc = ancetresListe(p);
        anc.add(p);
        return Array.from(anc).filter(q => parentsDe(q).length === 0);
      };
      const partagentAncetre = (a, b) => {
        const A = ancetresListe(a);
        for (const q of ancetresListe(b)) if (A.has(q)) return true;
        return A.has(b) || ancetresListe(b).has(a);
      };
      for (let tour = 0; tour < liste.length * 3 + 50; tour++) {
        calculerGen();
        let change = false;
        for (const a of liste) {
          for (const b of conjointsLocaux(a)) {
            if (liste.indexOf(b) < liste.indexOf(a)) continue;
            const ga = genDe.get(a), gb = genDe.get(b);
            if (ga === gb) continue;
            const bas = ga < gb ? a : b;
            const ecart = Math.abs(ga - gb);
            const sansParents = parentsDe(bas).length === 0;
            const autreSansParents = parentsDe(bas === a ? b : a).length === 0;
            if (!sansParents && !autreSansParents && partagentAncetre(a, b)) continue;
            for (const rac of racinesDe(bas)) racineDe.set(rac, racineDe.get(rac) + ecart);
            change = true;
            break;
          }
          if (change) break;
        }
        if (!change) break;
      }
      calculerGen();
      const gen = new Map(genDe);

      // chaque groupe de personnes reliées commence à la ligne 0
      const vuG = new Set();
      for (const depart of liste) {
        if (vuG.has(depart)) continue;
        const groupe = [depart];
        vuG.add(depart);
        for (let i = 0; i < groupe.length; i++) {
          const p = groupe[i];
          const voisins = parentsDe(p).concat(enfantsParPersonne.get(p) || [], conjointsLocaux(p));
          for (const v of voisins) if (!vuG.has(v)) { vuG.add(v); groupe.push(v); }
        }
        const mini = Math.min(...groupe.map(p => gen.get(p)));
        for (const p of groupe) gen.set(p, gen.get(p) - mini);
      }

      // 3) unités : conjoints de même génération côte à côte (1er mariage à gauche, 2e à droite)
      const memeGen = (a, b) => gen.get(a) === gen.get(b);
      const voisinsG = (q, groupe) => conjointsLocaux(q).filter(x => groupe.includes(x) && memeGen(q, x));
      const rangMariage = (p, c) => (p.conjoints || []).map(String).indexOf(String(c.id));
      const uniteDe = new Map();
      const unites = [];
      for (const p of liste) {
        if (uniteDe.has(p)) continue;
        const groupe = [p];
        for (let i = 0; i < groupe.length; i++) {
          for (const x of conjointsLocaux(groupe[i])) {
            if (memeGen(groupe[i], x) && !groupe.includes(x) && !uniteDe.has(x)) groupe.push(x);
          }
        }
        let depart = groupe.find(q => voisinsG(q, groupe).length <= 1) || groupe[0];
        if (groupe.length === 3) {
          const milieu = groupe.find(q => voisinsG(q, groupe).length === 2);
          if (milieu) {
            const fins = voisinsG(milieu, groupe).slice();
            fins.sort((x, y) => rangMariage(milieu, x) - rangMariage(milieu, y));
            depart = fins[0];
          }
        }
        const membres = [depart];
        for (let i = 0; i < membres.length; i++) {
          const suivant = voisinsG(membres[i], groupe).find(x => !membres.includes(x));
          if (suivant) membres.push(suivant);
        }
        for (const q of groupe) if (!membres.includes(q)) membres.push(q);

        const unite = { membres: membres, parent: null, ancre: null, enfants: [], largeurSous: 0 };
        for (const m of membres) uniteDe.set(m, unite);
        unites.push(unite);
      }

      for (const u of unites) {
        if (u.membres.length === 2 &&
            parentsDe(u.membres[0]).length === 0 &&
            parentsDe(u.membres[1]).length > 0) {
          u.membres.reverse();
        }
        // l'unité se place sous les parents d'un seul de ses membres (le « milieu » s'il y a deux mariages)
        const candidats = u.membres.length === 3 ? [u.membres[1], u.membres[0], u.membres[2]] : u.membres;
        for (const m of candidats) {
          const parents = parentsDe(m);
          if (parents.length === 0) continue;
          parents.sort((x, y) => gen.get(y) - gen.get(x));
          const uniteParente = uniteDe.get(parents[0]);
          if (uniteParente && uniteParente !== u) {
            u.parent = uniteParente;
            u.ancre = m;
          }
          break;
        }
      }

      for (const u of unites) {
        const vus = new Set();
        let v = u;
        while (v && !vus.has(v)) {
          vus.add(v);
          v = v.parent;
        }
        if (v) u.parent = null;
      }

      for (const u of unites) {
        if (u.parent) u.parent.enfants.push(u);
      }

      // mariage entre générations différentes : une étiquette à côté de chaque conjoint
      const fantomes = [];
      const fantomeParCouple = new Map();
      if (modeMariage === "etiquette") {
        const vusCouples = new Set();
        for (const p of liste) {
          for (const s of conjointsLocaux(p)) {
            if (memeGen(p, s)) continue;
            const cle = String(p.id) < String(s.id) ? p.id + "|" + s.id : s.id + "|" + p.id;
            if (vusCouples.has(cle)) continue;
            vusCouples.add(cle);
            const bas = gen.get(p) > gen.get(s) ? p : s;
            const haut = bas === p ? s : p;
            for (const [proprio, ref, principal] of [[bas, haut, true], [haut, bas, false]]) {
              const f = { fantome: true, ref: ref, proprio: proprio, principal: principal, cle: cle };
              gen.set(f, gen.get(proprio));
              uniteDe.get(proprio).membres.push(f);
              fantomes.push(f);
              if (principal) fantomeParCouple.set(cle, f);
            }
          }
        }
      }
      const annee = u => {
        const n = parseInt((u.ancre || u.membres[0]).naissance, 10);
        return isNaN(n) ? 99999 : n;
      };
      // enfants rangés par mariage (parents de gauche d'abord), puis par année de naissance
      const rang = (u, enfant) => {
        const idx = parentsDe(enfant.ancre || enfant.membres[0]).map(q => u.membres.indexOf(q)).filter(i => i >= 0);
        return idx.length ? idx.reduce((x, y) => x + y, 0) / idx.length : 0;
      };
      for (const u of unites) {
        u.enfants.sort((x, y) => (rang(u, x) - rang(u, y)) || (annee(x) - annee(y)));
      }

      const largeurUnite = u =>
        u.membres.length * LARGEUR_BOITE + (u.membres.length - 1) * ECART_COUPLE;

      function largeurEnfants(u) {
        let total = 0;
        for (const e of u.enfants) total += e.largeurSous;
        if (u.enfants.length > 1) total += (u.enfants.length - 1) * ESPACE;
        return total;
      }

      function mesurer(u) {
        for (const e of u.enfants) mesurer(e);
        u.largeurSous = Math.max(largeurUnite(u), largeurEnfants(u));
      }

      // placement relatif d'un arbre de familles (une racine et ses descendants)
      function arbreRelatif(racine) {
        const pos = new Map();
        const intervalles = [];
        (function placer(u, xGauche) {
          const xUnite = xGauche + (u.largeurSous - largeurUnite(u)) / 2;
          u.membres.forEach((m, i) => {
            const x = xUnite + LARGEUR_BOITE / 2 + i * (LARGEUR_BOITE + ECART_COUPLE);
            pos.set(m, { x: x, y: 20 + gen.get(m) * HAUTEUR_LIGNE });
            intervalles.push({ rang: gen.get(m), g: x - LARGEUR_BOITE / 2, d: x + LARGEUR_BOITE / 2 });
          });
          let x = xGauche + (u.largeurSous - largeurEnfants(u)) / 2;
          for (const e of u.enfants) {
            placer(e, x);
            x += e.largeurSous + ESPACE;
          }
        })(racine, 0);
        const unitesArbre = [];
        (function collecter(u) { unitesArbre.push(u); u.enfants.forEach(collecter); })(racine);
        return { pos: pos, intervalles: intervalles, unites: unitesArbre };
      }

      const positions = new Map();
      const occupe = new Map();
      const posees = new Set();
      let droite = 0;

      function enregistrer(arbre, dx) {
        for (const [m, p] of arbre.pos) positions.set(m, { x: p.x + dx, y: p.y });
        for (const iv of arbre.intervalles) {
          if (!occupe.has(iv.rang)) occupe.set(iv.rang, []);
          occupe.get(iv.rang).push([iv.g + dx, iv.d + dx]);
          droite = Math.max(droite, iv.d + dx);
        }
        for (const u of arbre.unites) posees.add(u);
      }

      // les parents d'un conjoint (autre que celui sous lequel l'unité est rangée) sont placés au-dessus de lui
      const parentsSatellites = u => {
        const res = [];
        for (const m of u.membres) {
          if (m === u.ancre) continue;
          const parents = parentsDe(m);
          if (parents.length === 0) continue;
          parents.sort((x, y) => gen.get(y) - gen.get(x));
          const pu = uniteDe.get(parents[0]);
          if (pu && pu !== u && !pu.parent && !posees.has(pu)) res.push({ membre: m, unite: pu });
        }
        return res;
      };

      for (const racine of unites) {
        if (racine.parent || posees.has(racine)) continue;
        mesurer(racine);
        const premier = arbreRelatif(racine);
        enregistrer(premier, droite > 0 ? droite + 3 * ESPACE : 20);
        const file = [premier];
        for (let k = 0; k < file.length; k++) {
          for (const u of file[k].unites) {
            for (const sat of parentsSatellites(u)) {
              if (posees.has(sat.unite)) continue;
              mesurer(sat.unite);
              const rel = arbreRelatif(sat.unite);
              const centre = rel.pos.get(sat.unite.membres[0]).x +
                (largeurUnite(sat.unite) - LARGEUR_BOITE) / 2;
              const cible = positions.get(sat.membre).x;
              let dx = cible - centre;
              const versDroite = sat.unite.membres.length > 0 &&
                u.membres.indexOf(sat.membre) > (u.ancre ? u.membres.indexOf(u.ancre) : -1);
              for (let essai = 0; essai < 60; essai++) {
                let decale = false;
                for (const iv of rel.intervalles) {
                  for (const [og, od] of (occupe.get(iv.rang) || [])) {
                    if (iv.g + dx < od + ESPACE && iv.d + dx > og - ESPACE) {
                      dx = versDroite ? od + ESPACE - iv.g : og - ESPACE - iv.d;
                      decale = true;
                    }
                  }
                }
                if (!decale) break;
              }
              enregistrer(rel, dx);
              file.push(rel);
            }
          }
        }
      }

      let minX = Infinity;
      for (const p of positions.values()) minX = Math.min(minX, p.x - LARGEUR_BOITE / 2);
      if (isFinite(minX)) {
        for (const p of positions.values()) p.x += 20 - minX;
        droite += 20 - minX;
      }
      const xCourant = droite + 0;

      let genMax = 0;
      for (const g of gen.values()) genMax = Math.max(genMax, g);

      return {
        positions: positions,
        unites: unites,
        lire: lire,
        conjointsLocaux: conjointsLocaux,
        fantomes: fantomes,
        fantomeParCouple: fantomeParCouple,
        largeur: xCourant + 20,
        hauteur: 20 + (genMax + 1) * HAUTEUR_LIGNE
      };
    }

    function defiler(personne, doux) {
      const position = positionsArbre.get(personne);
      if (!position) return;
      const zone = document.getElementById("arbre-zone");
      zone.scrollTo({
        left: MARGE_ARBRE + position.x * zoom - zone.clientWidth / 2,
        top: MARGE_ARBRE + (position.y + HAUTEUR_BOITE / 2) * zoom - zone.clientHeight / 2,
        behavior: doux ? "smooth" : "auto"
      });
    }

    function mettreCentre(personne, doux) {
      const boite = boitesArbre.get(personne);
      if (!boite) {
        racineArbre = personne;
        ouverts = null;
        personneCentrale = personne;
        afficherArbre();
        return;
      }
      // la personne touchée devient le nouveau centre : les + / − se règlent à partir d'elle
      const pos = positionsArbre.get(personne);
      const zone = document.getElementById("arbre-zone");
      if (pos) {
        ancreArbre = { personne: personne, dx: MARGE_ARBRE + pos.x * zoom - zone.scrollLeft, dy: MARGE_ARBRE + pos.y * zoom - zone.scrollTop };
      }
      racineArbre = personne;
      personneCentrale = personne;
      afficherArbre();
      defiler(personne, doux);
    }

    function centrer(personne) {
      if (personneCentrale && personneCentrale !== personne) {
        historiqueArbre.push(personneCentrale);
      }
      mettreCentre(personne, true);
    }

    function retourArbre() {
      while (historiqueArbre.length > 0) {
        const precedente = historiqueArbre.pop();
        if (personnes.includes(precedente)) {
          mettreCentre(precedente, true);
          return;
        }
      }
    }

    function voirDansArbre(personne) {
      if (personneCentrale && personneCentrale !== personne) {
        historiqueArbre.push(personneCentrale);
      }
      racineArbre = personne;
      ouverts = null;
      personneCentrale = personne;
      aller("arbre");
    }

    function allerAPersonne(personne) {
      if (boitesArbre.has(personne)) {
        centrer(personne);
        return;
      }
      if (personneCentrale && personneCentrale !== personne) {
        historiqueArbre.push(personneCentrale);
      }
      racineArbre = personne;
      ouverts = null;
      personneCentrale = personne;
      afficherArbre();
    }

    function ouvrirFiche(personne) {
      aller("rechercher");
      document.getElementById("recherche").value = "";
      document.getElementById("effacer-recherche").style.display = "none";
      document.getElementById("resultats").innerHTML = "";
      afficherFiche(personne);
    }

    function appuiLong(personne) {
      if (confirm("Ouvrir la fiche de " + libelle(personne) + " ?")) {
        ouvrirFiche(personne);
      }
    }

    function basculerMariage() {
      modeMariage = modeMariage === "etiquette" ? "trait" : "etiquette";
      try { localStorage.setItem("modeMariage", modeMariage); } catch (e) {}
      afficherArbre();
    }

    function modifierLiens(personne, action) {
      const pos = positionsArbre.get(personne);
      const zone = document.getElementById("arbre-zone");
      if (pos) {
        ancreArbre = {
          personne: personne,
          dx: MARGE_ARBRE + pos.x * zoom - zone.scrollLeft,
          dy: MARGE_ARBRE + pos.y * zoom - zone.scrollTop
        };
      }
      action();
      afficherArbre();
    }

    function elargir() {
      if (personnes.length === 0 || !racineArbre) return;
      const etat = calculerVisibles();
      for (const p of etat.visibles) {
        for (const e of toutesAretes(etat.graphe, p)) ouverts.add(e.cle);
      }
      afficherArbre();
    }

    function reduire() {
      if (personnes.length === 0 || !racineArbre) return;
      const etat = calculerVisibles();
      let max = 0;
      for (const d of etat.profondeur.values()) max = Math.max(max, d);
      if (max === 0) return;
      for (const p of etat.visibles) {
        if (etat.profondeur.get(p) !== max) continue;
        for (const e of toutesAretes(etat.graphe, p)) {
          if (etat.profondeur.get(autre(e, p)) < max) ouverts.delete(e.cle);
        }
      }
      afficherArbre();
    }

    function toutAfficher() {
      if (personnes.length === 0) return;
      ouverts = new Set(construireAretes().aretes.map(e => e.cle));
      afficherArbre();
    }

    function appliquerZoom(nouveau) {
      nouveau = Math.min(2, Math.max(0.05, nouveau));
      if (!enveloppeArbre) {
        zoom = nouveau;
        return;
      }
      const zone = document.getElementById("arbre-zone");
      const cx = (zone.scrollLeft + zone.clientWidth / 2 - MARGE_ARBRE) / zoom;
      const cy = (zone.scrollTop + zone.clientHeight / 2 - MARGE_ARBRE) / zoom;
      zoom = nouveau;
      enveloppeArbre.style.width = (largeurArbre * zoom) + "px";
      enveloppeArbre.style.height = (hauteurArbre * zoom) + "px";
      planArbre.style.transform = "scale(" + zoom + ")";
      fondArbre.style.width = (largeurArbre * zoom) + "px";
      fondArbre.style.height = (hauteurArbre * zoom) + "px";
      zone.scrollLeft = MARGE_ARBRE + cx * zoom - zone.clientWidth / 2;
      zone.scrollTop = MARGE_ARBRE + cy * zoom - zone.clientHeight / 2;
    }

    function changerZoom(facteur) {
      appliquerZoom(zoom * facteur);
    }

    function ajusterZoom() {
      if (!enveloppeArbre) return;
      const zone = document.getElementById("arbre-zone");
      appliquerZoom(Math.min(
        1,
        (zone.clientWidth - 4) / largeurArbre,
        (zone.clientHeight - 4) / hauteurArbre
      ));
    }

    function remplirApercu(p) {
      const zone = document.getElementById("apercu");
      zone.innerHTML = "";
      if (!p) return;
      if (p.photo) {
        const img = document.createElement("img");
        img.className = "portrait";
        img.style.width = img.style.height = "56px";
        img.style.float = "left";
        img.style.margin = "0 10px 4px 0";
        img.src = p.photo;
        zone.appendChild(img);
      }
      const titre = document.createElement("strong");
      titre.textContent = (p.prenom + " " + p.nom).trim();
      zone.appendChild(titre);
      const details = [];
      if (p.nomJeuneFille) details.push("née " + p.nomJeuneFille);
      const dn = dateComplete(p, "naissance");
      const dd = dateComplete(p, "deces");
      if (dn || dd) details.push((dn || "?") + (dd ? " – " + dd : ""));
      const info = ageInfo(p);
      if (info) details.push((p.deces ? "décédé(e) à " : "") + (info.exact ? "" : "environ ") + info.ans + " ans");
      if (details.length) zone.append(" — " + details.join(", "));
      const note = document.createElement("div");
      if (p.note) {
        note.className = "note";
        note.textContent = "📝 " + p.note;
      } else {
        note.textContent = "Pas de note.";
        note.style.color = "#777";
        note.style.margin = "6px 0";
      }
      zone.appendChild(note);
      const b = document.createElement("button");
      b.textContent = "Ouvrir la fiche / modifier la note";
      b.onclick = () => ouvrirFiche(p);
      zone.appendChild(b);
    }

    function afficherArbre() {
      const zone = document.getElementById("arbre-zone");
      const zoneAller = document.getElementById("choix-aller");
      zone.innerHTML = "";
      zoneAller.innerHTML = "";
      document.getElementById("apercu").innerHTML = "";
      document.getElementById("btn-mariage").textContent =
        "Mariages entre générations : " + (modeMariage === "etiquette" ? "étiquettes" : "traits");
      enveloppeArbre = null;
      boitesArbre = new Map();
      positionsArbre = new Map();

      if (personnes.length === 0) {
        racineArbre = null;
        ouverts = null;
        zone.textContent = "Aucune personne enregistrée.";
        return;
      }
      if (!racineArbre || !personnes.includes(racineArbre)) {
        racineArbre = (window.arbres && arbres.centreDepart()) || personnes[0];
        ouverts = null;
        personneCentrale = null;
      }

      const etat = calculerVisibles();
      const visibles = etat.visibles;
      const profondeur = etat.profondeur;
      const graphe = etat.graphe;
      const arrivee = etat.arrivee;
      if (!personneCentrale || !profondeur.has(personneCentrale)) {
        personneCentrale = racineArbre;
      }

      zoneAller.appendChild(creerChoix("Aller à", "", [], p => {
        if (p) allerAPersonne(p);
      }));

      const carte = calculerCarte(visibles);
      const positions = carte.positions;
      positionsArbre = positions;
      const largeur = carte.largeur;
      const hauteur = carte.hauteur;

      const plan = document.createElement("div");
      plan.style.position = "relative";
      plan.style.width = largeur + "px";
      plan.style.height = hauteur + "px";
      plan.style.transformOrigin = "0 0";
      plan.style.transform = "scale(" + zoom + ")";

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("width", largeur);
      svg.setAttribute("height", hauteur);
      svg.style.position = "absolute";
      svg.style.left = "0";
      svg.style.top = "0";
      plan.appendChild(svg);

      function tracer(x1, y1, x2, y2, couleur) {
        const milieu = y2 - 25 > y1 ? y2 - 25 : (y1 + y2) / 2;
        const ligne = document.createElementNS(svgNS, "polyline");
        ligne.setAttribute("points",
          x1 + "," + y1 + " " + x1 + "," + milieu + " " +
          x2 + "," + milieu + " " + x2 + "," + y2);
        ligne.setAttribute("fill", "none");
        ligne.setAttribute("stroke", couleur || "#2e7d32");
        ligne.setAttribute("stroke-width", "2");
        svg.appendChild(ligne);
      }

      // paires de conjoints côte à côte (même unité, voisins)
      const adjacents = new Set();
      const cleCouple = (a, b) => String(a.id) < String(b.id) ? a.id + "|" + b.id : b.id + "|" + a.id;
      for (const u of carte.unites) {
        for (let i = 0; i + 1 < u.membres.length; i++) {
          const a = u.membres[i], b = u.membres[i + 1];
          if (carte.conjointsLocaux(a).includes(b)) adjacents.add(cleCouple(a, b));
        }
      }

      // géométrie du lien de mariage entre deux personnes affichées
      function geoLien(a, b) {
        const fant = carte.fantomeParCouple.get(cleCouple(a, b));
        if (fant) {
          const po = positions.get(fant.proprio), pf = positions.get(fant);
          const y = po.y + HAUTEUR_BOITE / 2;
          return { adj: true, x1: po.x + LARGEUR_BOITE / 2, y1: y, x2: pf.x - LARGEUR_BOITE / 2, y2: y,
                   mx: (po.x + pf.x) / 2, my: y, bas: y + 25, bx: (po.x + pf.x) / 2 };
        }
        const pa = positions.get(a), pb = positions.get(b);
        if (adjacents.has(cleCouple(a, b))) {
          const gauche = pa.x < pb.x ? pa : pb;
          const droite = pa.x < pb.x ? pb : pa;
          const y = pa.y + HAUTEUR_BOITE / 2;
          return { adj: true, x1: gauche.x + LARGEUR_BOITE / 2, y1: y, x2: droite.x - LARGEUR_BOITE / 2, y2: y,
                   mx: (pa.x + pb.x) / 2, my: y, bas: y + 25, bx: (pa.x + pb.x) / 2 };
        }
        const haut = pa.y <= pb.y ? pa : pb;
        const bas = pa.y <= pb.y ? pb : pa;
        const dx = bas.x - haut.x;
        let chemin, mx, my;
        if (Math.abs(dx) >= LARGEUR_BOITE / 2 + 20) {
          // part du bas de la case du haut, rejoint le côté de la case du bas
          const sens = dx > 0 ? 1 : -1;
          const xs = haut.x, ya = haut.y + HAUTEUR_BOITE;
          const xe = bas.x - sens * LARGEUR_BOITE / 2, yb = bas.y + HAUTEUR_BOITE / 2;
          chemin = "M" + xs + "," + ya + " C" + xs + "," + yb + " " + xs + "," + yb + " " + xe + "," + yb;
          mx = (7 * xs + xe) / 8; my = (ya + 7 * yb) / 8;
        } else {
          const ya = haut.y + HAUTEUR_BOITE, yb = bas.y;
          const ym = (ya + yb) / 2;
          chemin = "M" + haut.x + "," + ya + " C" + haut.x + "," + ym + " " + bas.x + "," + ym + " " + bas.x + "," + yb;
          mx = (haut.x + bas.x) / 2; my = ym;
        }
        return { adj: false, chemin: chemin, mx: mx, my: my, bas: my + 26, bx: mx - 26 };
      }

      function numeroMariage(a, b) {
        const na = conjointsDe(a).length, nb = conjointsDe(b).length;
        if (na > 1) return String((a.conjoints || []).map(String).indexOf(String(b.id)) + 1);
        if (nb > 1) return String((b.conjoints || []).map(String).indexOf(String(a.id)) + 1);
        return "";
      }

      function texteSvg(x, y, contenu, taille, couleur) {
        const t = document.createElementNS(svgNS, "text");
        t.setAttribute("x", x);
        t.setAttribute("y", y);
        t.setAttribute("text-anchor", "middle");
        t.setAttribute("font-size", taille);
        t.setAttribute("font-weight", "bold");
        t.setAttribute("fill", couleur);
        t.textContent = contenu;
        svg.appendChild(t);
      }

      const dejaMaries = new Set();
      for (const p of visibles) {
        for (const c of carte.conjointsLocaux(p)) {
          if (!positions.has(c)) continue;
          const cle = cleCouple(p, c);
          if (dejaMaries.has(cle)) continue;
          dejaMaries.add(cle);
          const geo = geoLien(p, c);
          const num = numeroMariage(p, c);
          const div = estDivorce(p, c);
          if (geo.adj) {
            const l = document.createElementNS(svgNS, "line");
            l.setAttribute("x1", geo.x1); l.setAttribute("y1", geo.y1);
            l.setAttribute("x2", geo.x2); l.setAttribute("y2", geo.y2);
            l.setAttribute("stroke", div ? "#757575" : "#c2185b");
            l.setAttribute("stroke-width", "2");
            if (div) l.setAttribute("stroke-dasharray", "6 4");
            svg.appendChild(l);
            const dm = texteMariage(p, c);
            const anM = dm ? dm.split("/").pop() : "";
            let haut = geo.my - 16;
            if (anM && anM !== "?") { texteSvg(geo.mx, haut, anM, 10, "#c2185b"); haut -= 13; }
            if (num) texteSvg(geo.mx, haut, num, 13, "#c2185b");
            if (div) {
              const td = texteDivorce(p, c);
              const anD = td ? td.split("/").pop() : "";
              texteSvg(geo.mx, geo.my + 14, "div." + (anD && anD !== "?" ? " " + anD : ""), 10, "#757575");
            }
            if (dm || div) {
              const tip = document.createElementNS(svgNS, "title");
              tip.textContent = (dm ? "Mariage : " + dm : "Mariage") + (div ? " — divorce" + (texteDivorce(p, c) ? " : " + texteDivorce(p, c) : "") : "");
              svg.lastChild.appendChild(tip);
            }
          } else {
            const ch = document.createElementNS(svgNS, "path");
            ch.setAttribute("d", geo.chemin);
            ch.setAttribute("fill", "none");
            ch.setAttribute("stroke", div ? "#757575" : "#c2185b");
            ch.setAttribute("stroke-width", "2");
            ch.setAttribute("stroke-dasharray", div ? "2 5" : "7 4");
            svg.appendChild(ch);
            const rond = document.createElementNS(svgNS, "circle");
            rond.setAttribute("cx", geo.mx); rond.setAttribute("cy", geo.my); rond.setAttribute("r", 11);
            rond.setAttribute("fill", "white");
            rond.setAttribute("stroke", div ? "#757575" : "#c2185b");
            rond.setAttribute("stroke-width", "2");
            svg.appendChild(rond);
            if (div) texteSvg(geo.mx, geo.my + 3, "div", 9, "#757575");
            else texteSvg(geo.mx, geo.my + 5, num ? num : "♥", 13, "#c2185b");
          }
        }
      }

      for (const p of visibles) {
        const pos = positions.get(p);
        const pere = carte.lire(p.pereId);
        const mere = carte.lire(p.mereId);
        if (pere && mere && pere !== mere && positions.has(pere) && positions.has(mere) &&
            carte.conjointsLocaux(pere).includes(mere)) {
          const geo = geoLien(pere, mere);
          tracer(geo.mx, geo.my, pos.x, pos.y);
        } else {
          for (const q of [pere, mere]) {
            if (q && q !== p) {
              const a = positions.get(q);
              tracer(a.x, a.y + HAUTEUR_BOITE, pos.x, pos.y);
            }
          }
        }
      }

      for (const p of visibles) {
        const pos = positions.get(p);
        const div = document.createElement("div");
        div.className = p === personneCentrale ? "boite centre" : "boite";
        div.style.left = (pos.x - LARGEUR_BOITE / 2) + "px";
        div.style.top = pos.y + "px";
        div.style.width = LARGEUR_BOITE + "px";
        div.style.height = HAUTEUR_BOITE + "px";
        div.title = libelle(p);

        const texte = document.createElement("div");
        texte.className = "texte";

        const nomComplet = (p.prenom + " " + p.nom).trim();
        const nom = document.createElement("strong");
        nom.textContent = nomComplet;
        texte.appendChild(nom);

        const details = [];
        if (p.nomJeuneFille) details.push("née " + p.nomJeuneFille);
        const d = dates(p);
        const a = age(p);
        if (d) details.push(a !== null ? d + " (" + a + " ans)" : d);
        for (const ligne of details) {
          const petit = document.createElement("span");
          petit.textContent = ligne;
          texte.appendChild(petit);
        }

        const longueur = Math.max(nomComplet.length, ...details.map(l => l.length));
        texte.style.fontSize = longueur > 26 ? "0.68em" : longueur > 18 ? "0.74em" : "0.8em";
        if (p.photo) {
          texte.style.paddingLeft = "52px";
          texte.style.fontSize = longueur > 22 ? "0.64em" : longueur > 14 ? "0.7em" : "0.78em";
          const vignette = document.createElement("img");
          vignette.className = "vignette";
          vignette.src = p.photo;
          div.appendChild(vignette);
        }
        div.appendChild(texte);

        let minuteur = null;
        let appuiLongFait = false;
        const arreterMinuteur = () => {
          if (minuteur) {
            clearTimeout(minuteur);
            minuteur = null;
          }
        };
        div.addEventListener("pointerdown", () => {
          appuiLongFait = false;
          minuteur = setTimeout(() => {
            minuteur = null;
            appuiLongFait = true;
            appuiLong(p);
          }, 600);
        });
        div.addEventListener("pointerup", arreterMinuteur);
        div.addEventListener("pointercancel", arreterMinuteur);
        div.addEventListener("pointerleave", arreterMinuteur);
        div.addEventListener("contextmenu", e => e.preventDefault());
        div.onclick = () => {
          if (appuiLongFait) {
            appuiLongFait = false;
            return;
          }
          centrer(p);
        };

        boitesArbre.set(p, div);
        plan.appendChild(div);
      }

      for (const f of carte.fantomes) {
        const pf = positions.get(f);
        if (!pf) continue;
        if (!f.principal) {
          const po = positions.get(f.proprio);
          const l = document.createElementNS(svgNS, "line");
          const y = po.y + HAUTEUR_BOITE / 2;
          l.setAttribute("x1", po.x + LARGEUR_BOITE / 2); l.setAttribute("y1", y);
          l.setAttribute("x2", pf.x - LARGEUR_BOITE / 2); l.setAttribute("y2", y);
          l.setAttribute("stroke", "#c2185b");
          l.setAttribute("stroke-width", "2");
          l.setAttribute("stroke-dasharray", "5 3");
          svg.appendChild(l);
        }
        const d = document.createElement("div");
        d.className = "boite fantome";
        d.style.left = (pf.x - LARGEUR_BOITE / 2) + "px";
        d.style.top = pf.y + "px";
        d.style.width = LARGEUR_BOITE + "px";
        d.style.height = HAUTEUR_BOITE + "px";
        d.title = (estDivorce(f.proprio, f.ref) ? "Divorcé(e) de " : "Marié(e) à ") + libelle(f.ref) + " — toucher pour y aller";
        const t = document.createElement("div");
        t.className = "texte";
        const petit = document.createElement("span");
        petit.textContent = estDivorce(f.proprio, f.ref) ? "divorcé(e) de" : "⚭ marié(e) à";
        const nm = document.createElement("strong");
        nm.textContent = (f.ref.prenom + " " + f.ref.nom).trim();
        t.append(petit, nm);
        d.appendChild(t);
        d.onclick = () => centrer(f.ref);
        plan.appendChild(d);
      }

      // + et − sur les traits
      function stub(x1, y1, x2, y2) {
        const l = document.createElementNS(svgNS, "line");
        l.setAttribute("x1", x1); l.setAttribute("y1", y1);
        l.setAttribute("x2", x2); l.setAttribute("y2", y2);
        l.setAttribute("stroke", "#9e9e9e");
        l.setAttribute("stroke-width", "2");
        l.setAttribute("stroke-dasharray", "4 3");
        svg.appendChild(l);
      }

      function masque(cles) {
        if (visibles.length > 300) return true;
        const copie = new Set(ouverts);
        for (const c of cles) copie.delete(c);
        return parcourir(graphe, copie).ordre.length < visibles.length;
      }

      function poser(cx, cy, symbole, titre, personne, action) {
        const b = document.createElement("button");
        b.className = "pm " + (symbole === "+" ? "plus" : "moins");
        b.textContent = symbole;
        b.title = titre;
        b.style.left = (cx - 12) + "px";
        b.style.top = (cy - 12) + "px";
        b.addEventListener("pointerdown", ev => ev.stopPropagation());
        b.onclick = ev => {
          ev.stopPropagation();
          modifierLiens(personne, action);
        };
        plan.appendChild(b);
      }

      // un groupe de traits : + si quelqu'un est caché, sinon − si replier masque quelque chose
      function boutonGroupe(E, proprietaires, cx, cy, titre, ancre, stubs) {
        if (E.length === 0) return;
        const cache = E.some(e => !profondeur.has(e.a) || !profondeur.has(e.b));
        if (cache) {
          if (stubs) stub(stubs[0], stubs[1], stubs[2], stubs[3]);
          poser(cx, cy, "+", "Afficher " + titre, ancre, () => {
            for (const e of E) ouverts.add(e.cle);
          });
          return;
        }
        const exclus = new Set();
        for (const q of proprietaires) {
          const a = arrivee.get(q);
          if (a) exclus.add(a.cle);
        }
        const cles = E.filter(e => ouverts.has(e.cle) && !exclus.has(e.cle)).map(e => e.cle);
        if (cles.length > 0 && masque(cles)) {
          poser(cx, cy, "−", "Replier " + titre, ancre, () => {
            for (const c of cles) ouverts.delete(c);
          });
        }
      }

      const aPourParent = (parent, enfant) =>
        String(enfant.pereId) === String(parent.id) || String(enfant.mereId) === String(parent.id);

      for (const p of visibles) {
        const pos = positions.get(p);
        const g = graphe.groupes.get(p);

        // parents : au-dessus
        boutonGroupe(g.haut, [p], pos.x, pos.y - 13, "les parents", p,
          [pos.x, pos.y, pos.x, pos.y - 13]);

        // conjoints (1er et 2e mariage) et enfants de chaque couple
        const partages = new Set();
        g.cote.forEach((e, k) => {
          const conj = autre(e, p);
          if (!profondeur.has(conj)) {
            const ym = pos.y + HAUTEUR_BOITE / 2;
            const sens = g.cote.length === 2 ? (k === 0 ? -1 : 1) : 1;
            const x0 = pos.x + sens * LARGEUR_BOITE / 2;
            boutonGroupe([e], [p], x0 + sens * 9, ym, "le conjoint", p,
              [x0, ym, x0 + sens * 9, ym]);
            return;
          }
          const geo = geoLien(p, conj);
          const communs = g.bas.filter(x => aPourParent(conj, x.a)).concat(
            graphe.groupes.get(conj).bas.filter(x => aPourParent(p, x.a) && !g.bas.includes(x)));
          for (const x of communs) partages.add(x.cle);
          if (e.a === p) {
            boutonGroupe([e], [p, conj], geo.bx, geo.my, "le conjoint", p, null);
            boutonGroupe(communs, [p, conj], geo.mx, geo.bas, "les enfants du couple", p,
              [geo.mx, geo.my, geo.mx, geo.bas]);
          }
        });

        // enfants sans autre parent affiché
        const reste = g.bas.filter(x => !partages.has(x.cle));
        boutonGroupe(reste, [p], pos.x, pos.y + HAUTEUR_BOITE + 13, "les enfants", p,
          [pos.x, pos.y + HAUTEUR_BOITE, pos.x, pos.y + HAUTEUR_BOITE + 13]);
      }

      const enveloppe = document.createElement("div");
      enveloppe.style.position = "relative";
      enveloppe.style.overflow = "hidden";
      enveloppe.style.width = (largeur * zoom) + "px";
      enveloppe.style.height = (hauteur * zoom) + "px";
      enveloppe.appendChild(plan);
      const fond = document.createElement("div");
      fond.style.padding = MARGE_ARBRE + "px";
      fond.style.boxSizing = "content-box";
      fond.style.width = (largeur * zoom) + "px";
      fond.style.height = (hauteur * zoom) + "px";
      fond.appendChild(enveloppe);
      zone.appendChild(fond);
      fondArbre = fond;

      enveloppeArbre = enveloppe;
      planArbre = plan;
      largeurArbre = largeur;
      hauteurArbre = hauteur;

      remplirApercu(personneCentrale);

      if (ancreArbre && positions.has(ancreArbre.personne)) {
        const q = positions.get(ancreArbre.personne);
        zone.scrollLeft = MARGE_ARBRE + q.x * zoom - ancreArbre.dx;
        zone.scrollTop = MARGE_ARBRE + q.y * zoom - ancreArbre.dy;
      } else {
        defiler(personneCentrale, false);
      }
      ancreArbre = null;
    }

    const zoneArbre = document.getElementById("arbre-zone");
    let distanceDepart = 0;
    let zoomDepart = 1;

    function distanceDoigts(touches) {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.sqrt(dx * dx + dy * dy);
    }

    zoneArbre.addEventListener("touchstart", e => {
      if (e.touches.length === 2) {
        distanceDepart = distanceDoigts(e.touches);
        zoomDepart = zoom;
      }
    }, { passive: true });

    zoneArbre.addEventListener("touchmove", e => {
      if (e.touches.length === 2 && distanceDepart > 0) {
        appliquerZoom(zoomDepart * distanceDoigts(e.touches) / distanceDepart);
      }
    }, { passive: true });

    zoneArbre.addEventListener("touchend", () => {
      distanceDepart = 0;
    }, { passive: true });

    afficher();
    if (window.arbres) arbres.demarrer();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js");
    }
