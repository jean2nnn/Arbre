  // ===== Plusieurs arbres + point de départ de chaque personne =====
  // Chargé AVANT app.js : il choisit l'arbre ouvert (donc les clés de stockage) puis fournit le menu « Mes arbres ».
  // Changer d'arbre = recharger la page avec un autre arbre ouvert : tout repart proprement.
  (function () {
    "use strict";
    const PRINCIPAL = "principal";   // l'arbre d'origine : il garde ses clés locales et sa collection « personnes »
    const CLES_ARBRE = ["personnes", "baseSynchro", "syncInit", "sauvegardeAvantSynchro"];

    const lire = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const ecrire = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
    const retirer = k => { try { localStorage.removeItem(k); } catch (e) {} };
    const json = (k, defaut) => { try { const v = JSON.parse(lire(k)); return v === null || v === undefined ? defaut : v; } catch (e) { return defaut; } };
    const el = id => document.getElementById(id);

    // ---------- liste des arbres (copie locale de la liste en ligne) ----------
    let liste = json("listeArbres", []);
    if (!Array.isArray(liste)) liste = [];
    liste = liste.filter(t => t && t.id && typeof t.nom === "string");
    if (!liste.some(t => t.id === PRINCIPAL)) liste.unshift({ id: PRINCIPAL, nom: "Arbre principal", date: "" });
    const sauverListe = () => ecrire("listeArbres", JSON.stringify(liste));
    sauverListe();

    let ouvert = null;
    try { ouvert = sessionStorage.getItem("arbreOuvert"); } catch (e) {}
    const courant = liste.find(t => t.id === ouvert) || null;
    window.ARBRE = courant;   // null = on est dans le menu « Mes arbres »
    window.cleArbre = base => !courant ? base + "_aucun" : (courant.id === PRINCIPAL ? base : base + "_" + courant.id);

    const triees = () => liste.slice().sort((a, b) =>
      (a.id === PRINCIPAL ? -1 : b.id === PRINCIPAL ? 1 : String(a.date).localeCompare(String(b.date))));

    function quitter() {
      const attente = window.synchro && window.synchro.avantQuitter ? window.synchro.avantQuitter() : Promise.resolve();
      attente.then(() => location.reload(), () => location.reload());
    }
    function ouvrir(id) {
      try { sessionStorage.setItem("arbreOuvert", id); } catch (e) {}
      quitter();
    }
    function menu() {
      try { sessionStorage.removeItem("arbreOuvert"); } catch (e) {}
      quitter();
    }

    const pousses = new Set();
    // seul le propriétaire écrit la liste des arbres en ligne
    const proprio = () => !!(window.synchro && window.synchro.estProprietaire && window.synchro.estProprietaire());
    function pousser() {
      if (!window.synchro || !window.synchro.pousserArbres || !proprio()) return;
      const a = liste.filter(t => t.aPousser && !pousses.has(t.id));
      if (!a.length) return;
      a.forEach(t => pousses.add(t.id));
      Promise.resolve(window.synchro.pousserArbres(a.map(t => ({ id: t.id, nom: t.nom, date: t.date }))))
        .catch(() => a.forEach(t => pousses.delete(t.id)));
    }

    function creer() {
      if (!peutGerer()) {
        alert("Seul le propriétaire de l'arbre peut créer un nouvel arbre. Si c'est toi et que tu es bien connecté, patiente quelques secondes puis réessaie.");
        return;
      }
      const nom = (prompt("Nom du nouvel arbre (par exemple « Famille Dupont ») :", "") || "").trim().slice(0, 80);
      if (!nom) return;
      const t = { id: "a" + Date.now().toString(36), nom: nom, date: new Date().toISOString(), aPousser: true };
      liste.push(t);
      sauverListe();
      pousser();
      ouvrir(t.id);
    }

    function renommer(t) {
      const nom = (prompt("Nouveau nom de l'arbre :", t.nom) || "").trim().slice(0, 80);
      if (!nom || nom === t.nom) return;
      t.nom = nom;
      t.aPousser = true;
      if (!t.date) t.date = new Date().toISOString();
      pousses.delete(t.id);
      sauverListe();
      pousser();
      rendreMenu();
    }

    function oublier(id) {
      for (const k of CLES_ARBRE) retirer(id === PRINCIPAL ? k : k + "_" + id);
      const i = liste.findIndex(t => t.id === id);
      if (i >= 0) liste.splice(i, 1);
      sauverListe();
    }

    async function supprimer(t) {
      if (t.id === PRINCIPAL) return;
      if (!window.synchro || !window.synchro.connecte() || !navigator.onLine) {
        alert("Pour supprimer un arbre, connecte-toi et sois en ligne : il est supprimé pour toute la famille.");
        return;
      }
      const saisie = prompt("Supprimer définitivement l'arbre « " + t.nom + " » pour TOUTE la famille ?\n\n" +
        "C'est irréversible. Pour confirmer, retape son nom exactement :");
      if (saisie === null) return;
      if (saisie.trim() !== t.nom) { alert("Le nom ne correspond pas : rien n'a été supprimé."); return; }
      try { await window.synchro.supprimerArbre(t.id); }
      catch (e) { alert("Suppression impossible (" + ((e && e.code) || "erreur") + ")."); return; }
      oublier(t.id);
      rendreMenu();
    }

    // les arbres vus par le serveur : on met la liste locale à jour
    function majDistante(docs, serveur) {
      const dist = new Map(docs.map(d => [d.id, d]));
      let change = false;
      for (const d of docs) {
        const t = liste.find(x => x.id === d.id);
        if (!t) { liste.push({ id: d.id, nom: d.nom || "Arbre", date: d.date || "" }); change = true; continue; }
        if (t.aPousser) {
          if (serveur && !d.enAttente && d.nom === t.nom) { delete t.aPousser; change = true; }
          continue;
        }
        if (d.nom && t.nom !== d.nom) { t.nom = d.nom; change = true; }
        if (d.date && t.date !== d.date) { t.date = d.date; change = true; }
      }
      if (serveur) {
        for (const t of liste.slice()) {
          if (t.id === PRINCIPAL || dist.has(t.id) || t.aPousser) continue;
          const etaitOuvert = courant && courant.id === t.id;
          oublier(t.id);
          change = true;
          if (etaitOuvert) { alert("Cet arbre a été supprimé par son propriétaire."); menu(); return; }
        }
        const p = liste.find(t => t.id === PRINCIPAL);
        if (p && !dist.has(PRINCIPAL) && !p.aPousser) { p.aPousser = true; change = true; }
      }
      if (change) { sauverListe(); rendreMenu(); majAccueil(); }
      pousser();
    }

    // hors connexion, on gère ses arbres librement ; connecté, seul le propriétaire le peut
    const peutGerer = () => !(window.synchro && window.synchro.connecte()) || proprio();

    // ---------- arbres que ce compte a le droit de voir (null = tous) ----------
    let autorisees = null;
    const cleAcces = email => "accesArbres:" + (email || "local");
    function chargerAcces(email) { const v = json(cleAcces(email), null); autorisees = Array.isArray(v) ? v : null; }

    function accesRecus(email, liste, serveur) {
      if (email !== emailCourant) return;
      autorisees = Array.isArray(liste) ? liste : null;
      ecrire(cleAcces(email), JSON.stringify(autorisees));
      if (autorisees && serveur) {
        // les copies locales des arbres qu'on ne peut plus voir sont effacées de cet appareil
        for (const t of triees()) {
          if (!autorisees.includes(t.id) && !(courant && courant.id === t.id)) {
            for (const k of CLES_ARBRE) retirer(t.id === PRINCIPAL ? k : k + "_" + t.id);
          }
        }
      }
      if (courant && autorisees && !autorisees.includes(courant.id)) { arbreInterdit(); return; }
      rendreMenu();
    }
    function arbreInterdit() {
      for (const k of CLES_ARBRE) retirer(courant.id === PRINCIPAL ? k : k + "_" + courant.id);
      alert("Tu n'as pas (ou plus) accès à l'arbre « " + courant.nom + " ». Retour au menu.");
      menu();
    }

    // ---------- affichage du menu ----------
    let comptes = null;
    function compter() {
      comptes = {};
      for (const t of liste) {
        const v = json(t.id === PRINCIPAL ? "personnes" : "personnes_" + t.id, null);
        comptes[t.id] = Array.isArray(v) ? v.length : null;
      }
    }

    function rendreMenu() {
      const zone = el("liste-arbres");
      if (!zone || courant) return;
      if (!comptes) compter();
      zone.innerHTML = "";
      const gere = peutGerer();
      for (const t of triees().filter(x => !autorisees || autorisees.includes(x.id))) {
        const ligne = document.createElement("div");
        ligne.className = "ligne-arbre";
        const ouvrirBtn = document.createElement("button");
        ouvrirBtn.className = "ouvrir";
        const n = comptes[t.id];
        ouvrirBtn.textContent = "🌳 " + t.nom + (n ? "  (" + n + ")" : "");
        ouvrirBtn.onclick = () => ouvrir(t.id);
        const nomBtn = document.createElement("button");
        nomBtn.className = "petit secondaire";
        nomBtn.textContent = "✏️";
        nomBtn.title = "Renommer";
        nomBtn.setAttribute("aria-label", "Renommer " + t.nom);
        nomBtn.onclick = () => renommer(t);
        ligne.appendChild(ouvrirBtn);
        if (gere) ligne.appendChild(nomBtn);
        if (gere && t.id !== PRINCIPAL && window.synchro && window.synchro.connecte()) {
          const sup = document.createElement("button");
          sup.className = "petit danger";
          sup.textContent = "🗑";
          sup.title = "Supprimer pour tous";
          sup.setAttribute("aria-label", "Supprimer " + t.nom);
          sup.onclick = () => supprimer(t);
          ligne.appendChild(sup);
        }
        zone.appendChild(ligne);
      }
    }

    // le bloc « statut / connexion / accès » suit l'écran affiché (accueil de l'arbre ou menu)
    function placerCompte(nom) {
      const bloc = el("barre-compte");
      const hote = el(nom === "arbres" ? "hote-compte-arbres" : "hote-compte-accueil");
      if (bloc && hote && bloc.parentNode !== hote && (nom === "arbres" || nom === "accueil")) hote.appendChild(bloc);
    }

    // ---------- point de départ de l'arbre, pour chaque compte et chaque arbre ----------
    let emailCourant = lire("dernierEmail") || "";
    let centres = {};
    let centresConnus = false;
    let plusTard = false;
    const cleCentres = () => "centres:" + (emailCourant || "local");
    function chargerCentres() { const v = json(cleCentres(), {}); centres = v && typeof v === "object" ? v : {}; }
    chargerCentres();
    chargerAcces(emailCourant);

    function centreDepart() {
      if (!courant || centres[courant.id] === undefined) return null;
      return trouver(centres[courant.id]) || null;
    }

    function pageArbreVisible() {
      const e = el("page-arbre");
      return !!(e && e.style.display !== "none");
    }

    // place l'arbre sur le point de départ (sans bousculer quelqu'un qui est en train de regarder l'arbre)
    function appliquerCentre(force) {
      const p = centreDepart();
      if (!p) return;
      if (!force && pageArbreVisible()) return;
      racineArbre = p;
      personneCentrale = p;
      ouverts = null;
      historiqueArbre = [];
      afficherArbre();
    }

    // bouton de la page Arbre : la personne actuellement au centre devient le point de départ
    function centreActuelDevient() {
      if (!courant || !personneCentrale) return;
      definirCentre(personneCentrale);
      alert((personneCentrale.prenom + " " + personneCentrale.nom).trim() + " est maintenant le point de départ de cet arbre pour ton compte.");
    }

    function definirCentre(p) {
      if (!courant || !p) return;
      centres[courant.id] = p.id;
      ecrire(cleCentres(), JSON.stringify(centres));
      if (window.synchro && window.synchro.enregistrerCentre) window.synchro.enregistrerCentre(courant.id, p.id);
      appliquerCentre(true);
      majAccueil();
    }

    function fermerChoix() { el("ecran-centre").style.display = "none"; }

    function choisirCentre() {
      if (!courant || !personnes.length) return;
      let choisi = centreDepart();
      const zone = el("centre-choix");
      zone.innerHTML = "";
      zone.appendChild(creerChoix("Personne", choisi ? choisi.id : "", [], p => { choisi = p; }));
      el("centre-ok").onclick = () => {
        if (!choisi) { alert("Tape un nom, puis choisis la personne dans la liste."); return; }
        fermerChoix();
        definirCentre(choisi);
      };
      el("centre-plus-tard").onclick = () => { plusTard = true; fermerChoix(); };
      el("ecran-centre").style.display = "flex";
    }

    function ecranVisible(id) {
      const e = el(id);
      return !!(e && getComputedStyle(e).display !== "none");
    }

    // première ouverture d'un arbre avec ce compte : on demande sur qui centrer
    function verifierCentre() {
      if (!courant || plusTard || !personnes.length) return;
      if (centreDepart()) return;
      if (emailCourant && !centresConnus) return;   // on attend de savoir si un point de départ existe déjà en ligne
      if (window.regles && !window.regles.pret()) return;   // d'abord le message d'accueil
      if (ecranVisible("ecran-centre") || ecranVisible("ecran-connexion") || ecranVisible("ecran-admin") || ecranVisible("ecran-regles")) return;
      choisirCentre();
    }

    function majAccueil() {
      if (!courant) return;
      const t = el("titre-arbre");
      if (t) t.textContent = courant.nom;
      const l = el("ligne-centre");
      if (!l) return;
      const p = centreDepart();
      l.style.display = personnes.length ? "inline-block" : "none";
      l.textContent = p ? "🎯 Point de départ : " + (p.prenom + " " + p.nom).trim() + " (changer)" : "🎯 Choisir le point de départ de l'arbre";
    }

    function utilisateurChange(email) {
      if (email === emailCourant) return;
      emailCourant = email;
      if (email) ecrire("dernierEmail", email);
      centresConnus = false;
      chargerCentres();
      chargerAcces(email);
      majAccueil();
      verifierCentre();
    }

    // le serveur nous envoie les points de départ de ce compte
    function centresRecus(email, data, serveur) {
      if (email !== emailCourant) return;
      const distant = (data && data.centres && typeof data.centres === "object") ? data.centres : {};
      for (const k of Object.keys(distant)) centres[k] = distant[k];
      ecrire(cleCentres(), JSON.stringify(centres));
      if (serveur || data) centresConnus = true;
      if (serveur && window.synchro && window.synchro.enregistrerCentre) {
        for (const k of Object.keys(centres)) if (!(k in distant)) window.synchro.enregistrerCentre(k, centres[k]);
      }
      appliquerCentre(false);
      majAccueil();
      verifierCentre();
    }

    function effacerLocal() {
      for (const t of liste) for (const k of CLES_ARBRE) retirer(t.id === PRINCIPAL ? k : k + "_" + t.id);
      retirer("listeArbres");
      retirer("dernierEmail");
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && (k.indexOf("centres:") === 0 || k.indexOf("accesArbres:") === 0)) localStorage.removeItem(k);
        }
      } catch (e) {}
      try { sessionStorage.removeItem("arbreOuvert"); } catch (e) {}
    }

    function demarrer() {
      if (!courant) aller("arbres");
      else majAccueil();
      rendreMenu();
      verifierCentre();
    }

    window.arbres = {
      demarrer: demarrer, menu: menu, ouvrir: ouvrir, creer: creer,
      rendreMenu: rendreMenu, majDistante: majDistante, placerCompte: placerCompte,
      choisirCentre: choisirCentre, definirCentre: definirCentre, centreActuelDevient: centreActuelDevient, centreDepart: centreDepart,
      majAccueil: majAccueil, verifierCentre: verifierCentre,
      utilisateurChange: utilisateurChange, centresRecus: centresRecus, effacerLocal: effacerLocal,
      accesRecus: accesRecus, arbreInterdit: arbreInterdit, pousser: pousser,
      liste: () => triees().map(t => ({ id: t.id, nom: t.nom })),
      nomPrincipal: () => (liste.find(t => t.id === PRINCIPAL) || {}).nom || "Arbre principal"
    };
  })();
