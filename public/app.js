import * as R from './regles.js';
import { exemple } from './exemple.js';
import { qrSvg } from './qr.js';
const { dt, joli } = R, $ = (s) => document.querySelector(s), d = $('#d'), app = $('#app');
const esc = (t) => String(t ?? '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const lire = (k, x) => { try { return JSON.parse(localStorage.getItem(k)) ?? x; } catch { return x; } }, garder = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const alea = () => crypto.randomUUID().replaceAll('-', '');
let acces = lire('sc-acces', []), moi = null, E = null, onglet = 'accueil', demo = '', enLigne = true, cherche = '', annee = '';
const pl = (n, m) => `${n} ${m}${n > 1 ? 's' : ''}`, syndic = () => E?.role === 'syndic', nomLot = (id) => E.lots?.find((l) => l.id === id)?.nom || E.lot?.nom || '';
function alerte(t) { const a = $('#alerte'); a.textContent = t; a.hidden = false; (d.open ? d : document.body).append(a); clearTimeout(alerte.h); alerte.h = setTimeout(() => { a.hidden = true; }, 6000); }

/* ----- Serveur ----- */
class Refus extends Error { constructor(m, code) { super(m); this.code = code; } }
async function requete(chemin, o = {}) {
  let r; try { r = await fetch(chemin, o); } catch { throw new Refus('Pas de connexion. Rien n’a été enregistré, réessayez.', 0); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Refus(j.erreur || 'Le serveur ne répond pas, réessayez.', r.status); return j;
}
const auth = () => ({ Authorization: 'Bearer ' + moi.jeton });
async function agir(o) {
  if (demo) throw new Refus('C’est un exemple : rien n’est enregistré. Créez votre immeuble pour commencer.', 0);
  const r = await requete('/api/i/' + moi.id, { method: 'POST', headers: auth(), body: JSON.stringify(o) });
  if (r.etat) { E = r.etat; enLigne = true; garder('sc-etat-' + moi.id, { etat: E, le: Date.now() }); const x = acces.find((a) => a.id === moi.id); if (x) { x.nom = E.nom; x.role = E.role; x.lot = E.lot?.nom || ''; garder('sc-acces', acces); } dessiner(); }
  return r;
}
async function charger() {
  if (demo || !moi) return dessiner();
  const c = lire('sc-etat-' + moi.id, null); if (c) { E = c.etat; enLigne = true; dessiner(); }
  const qui = moi;
  try { await agir({ a: 'etat' }); } catch (x) {
    if (moi !== qui) return;
    if (x.code === 403 || x.code === 404) { localStorage.removeItem('sc-etat-' + moi.id); E = null; app.innerHTML = `<div class="vide"><h2>Ce lien ne marche plus</h2><p>${x.code === 404 ? 'Cet immeuble a été supprimé.' : 'Le syndic a coupé cet accès. Demandez-lui un nouveau lien.'}</p><button class="pr" data-a="oublier">Retirer de cet appareil</button></div>`; $('.bas').hidden = true; return; }
    enLigne = false; if (E) dessiner(); else app.innerHTML = '<div class="vide"><h2>Pas de connexion</h2><p>Les comptes s’afficheront dès que le réseau revient.</p><button class="pr" data-a="recharger">Réessayer</button></div>';
  }
}
function entrer(a) { acces = [a, ...acces.filter((x) => x.id !== a.id)]; if (!garder('sc-acces', acces)) alerte('Ce navigateur ne garde pas l’accès : conservez bien votre lien.'); choisir(a); }
function choisir(a) { moi = a; E = null; demo = ''; onglet = 'accueil'; annee = ''; app.innerHTML = '<p>Chargement…</p>'; charger(); }
const lien = (jeton) => `${location.origin}/#i=${moi.id}&j=${jeton}`;

/* ----- Affichage ----- */
const etatSolde = (s) => s < 0 ? `<span class="fini">Doit ${dt(-s)}</span>` : s > 0 ? `<span class="ok">Avance de ${dt(s)}</span>` : '<span class="ok">✓ À jour</span>';
const note = (x) => x.annule ? `<small>Annulé le ${joli(x.annule)}</small>` : '';
const ligneDep = (x) => `<button class="carte note ligne ${x.annule ? 'annule' : ''}" data-a="depense" data-v="${x.id}"><span><span class="t">${R.CATEGORIES[x.categorie]?.[0] || ''} ${esc(x.libelle)}</span><small>${joli(x.le)}${x.photo ? ' · 📎 facture' : ''}</small>${note(x)}</span><b class="m">${dt(x.montant)}</b></button>`;
const ligneMvt = (x, signe) => `<button class="note ligne ${x.annule ? 'annule' : ''}" data-a="${signe > 0 ? 'recu' : 'du'}" data-v="${x.id}"><span><span class="t">${signe > 0 ? '💵 Paiement, ' + (R.MODES[x.mode] || '').toLowerCase() : esc(x.libelle)}</span><small>${joli(x.le)}${x.note ? ' · ' + esc(x.note) : ''}</small>${note(x)}</span><b class="m ${signe > 0 && !x.annule ? 'ok' : ''}">${signe > 0 ? '+' : '−'} ${dt(x.montant)}</b></button>`;
const mouvements = (id) => [...E.paiements.filter((x) => x.lot === id).map((x) => [x, 1]), ...E.dus.filter((x) => x.lot === id).map((x) => [x, -1])].sort((a, b) => b[0].le.localeCompare(a[0].le) || b[1] - a[1]).map(([x, s]) => ligneMvt(x, s)).join('') || '<p class="doux">Aucun mouvement.</p>';
const annonce = (x) => `<div class="note serre"><p class="doux">${joli(x.le)}</p><pre>${esc(x.texte)}</pre>${syndic() ? `<div><button class="danger" data-a="oterAnnonce" data-v="${x.id}">Supprimer</button></div>` : ''}</div>`;
const caisseCarte = () => `<section class="note serre"><p>Dans la caisse</p><p class="solde ${E.caisse < 0 ? 'fini' : ''}">${dt(E.caisse)}</p>${E.lotsN ? `<div class="jauge" role="img" aria-label="${E.aJour} sur ${E.lotsN} à jour"><i style="width:${E.aJour / E.lotsN * 100}%"></i></div><p>${E.aJour} appartement${E.aJour > 1 ? 's' : ''} sur ${E.lotsN} à jour</p>` : ''}</section>`;
const VUES = {
  accueil: () => {
    const dep = E.depenses.filter((x) => !x.annule).slice(0, 3), an = E.annonces[0];
    const mien = E.role === 'voisin' ? `<section class="note serre"><p>Appartement ${esc(E.lot.nom)}</p><p class="solde ${E.lot.solde < 0 ? 'fini' : 'ok'}">${E.lot.solde < 0 ? 'À payer : ' + dt(-E.lot.solde) : E.lot.solde > 0 ? 'Avance : ' + dt(E.lot.solde) : '✓ Vous êtes à jour'}</p></section>` : '';
    const debut = syndic() && !E.lotsN ? '<div class="note serre"><h2>Pour commencer</h2><p>Ajoutez vos appartements : les cotisations se calculeront seules chaque mois.</p></div>' : '';
    const retard = syndic() ? E.lots.filter((l) => !l.retire && l.solde < 0).sort((a, b) => a.solde - b.solde) : [];
    return `${mien}${debut}${caisseCarte()}${retard.length ? `<section class="serre"><h2>À relancer</h2>${retard.slice(0, 5).map(ligneLot).join('')}</section>` : ''}${an ? `<section class="serre"><h2>Dernière annonce</h2>${annonce(an).replace(/<div><button.*?<\/div>/, '')}</section>` : ''}<section class="serre"><h2>Dernières dépenses</h2>${dep.map(ligneDep).join('') || '<p class="doux">Aucune dépense pour l’instant.</p>'}</section>${E.role === 'voisin' ? `<section class="serre"><h2>Mes paiements et cotisations</h2>${mouvements(E.lot.id)}</section>` : ''}<button data-a="bilan">📄 Bilan de l’année</button>`;
  },
  lots: () => { const n = cherche.toLowerCase(), l = E.lots.filter((x) => !x.retire && (x.nom + ' ' + x.occupant).toLowerCase().includes(n)); return `${E.lotsN > 6 ? `<label class="sr" for="cherche">Chercher</label><input id="cherche" type="search" placeholder="Appartement ou nom" value="${esc(cherche)}">` : ''}<div id="listeLots" class="serre">${l.map(ligneLot).join('') || `<p class="vide">${E.lotsN ? 'Aucun appartement trouvé.' : 'Aucun appartement pour l’instant.'}</p>`}</div><div class="rang"><button data-a="ajouterLots">+ Appartements</button>${E.lotsN ? '<button data-a="exceptionnel">Demander un montant exceptionnel</button>' : ''}</div>${E.formule.fin || demo ? '' : `<p class="doux">Formule gratuite : jusqu’à ${E.formule.gratuits} appartements.</p>`}`; },
  depenses: () => E.depenses.map(ligneDep).join('') || '<div class="vide"><h2>Aucune dépense</h2><p>Chaque dépense notée ici est visible par tous les voisins, avec sa facture.</p></div>',
  annonces: () => E.annonces.map(annonce).join('') || '<div class="vide"><h2>Aucune annonce</h2><p>Coupure d’eau, réunion, travaux : tout le monde lira la même information.</p></div>',
};
const ligneLot = (l) => `<button class="note ligne" data-a="lot" data-v="${l.id}"><span><b>${esc(l.nom)}</b><small>${esc(l.occupant)}</small></span><span class="m">${etatSolde(l.solde)}</span></button>`;
const ACCUEIL = `<section class="serre"><h2>Les comptes de l’immeuble, clairs pour tous.</h2><p>Le syndic note les cotisations et les dépenses. Chaque voisin voit la caisse, les factures et ce qu’il doit, depuis un simple lien.</p></section><form id="fnouveau" class="note pile"><h2>Créer mon immeuble</h2><label>Nom de l’immeuble<input id="nom" maxlength="60" required placeholder="Résidence Yasmine"></label><div class="deux"><label>Cotisation par mois, en DT<input id="montant" inputmode="decimal" required placeholder="30"></label><label>Argent déjà en caisse, en DT<input id="depart" inputmode="decimal" value="0" required></label></div><button class="pr">Créer l’immeuble</button></form><section class="serre"><h2>Voir un exemple</h2><div class="rang"><button data-a="demo" data-v="syndic">Côté syndic</button><button data-a="demo" data-v="voisin">Côté voisin</button></div></section><p class="doux">Vous êtes voisin ? Ouvrez le lien envoyé par votre syndic.</p><p><a href="confidentialite">Confidentialité</a></p>`;
function dessiner() {
  $('#menu').hidden = !E; $('.bas').hidden = !E; $('#titre').textContent = E?.nom || 'Syndic Clair'; document.title = E ? E.nom + ' – Syndic Clair' : 'Syndic Clair';
  if (!E) { if ($('#fnouveau')) return; app.innerHTML = ACCUEIL + (acces.length ? '<button data-a="retour">Revenir à mes immeubles</button>' : ''); return; }
  const O = syndic() ? [['accueil', 'Accueil'], ['lots', 'Appart.'], ['depenses', 'Dépenses'], ['annonces', 'Annonces']] : [['accueil', 'Accueil'], ['depenses', 'Dépenses'], ['annonces', 'Annonces']];
  $('#onglets').innerHTML = O.map(([k, l]) => `<button data-a="onglet" data-v="${k}" ${k === onglet ? 'aria-current="page"' : ''}>${l}</button>`).join('');
  const p = $('#plus'); p.hidden = !syndic(); p.textContent = !E.lotsN && ['accueil', 'lots'].includes(onglet) ? '+ Ajouter les appartements' : { accueil: '+ Noter un paiement', lots: '+ Noter un paiement', depenses: '+ Noter une dépense', annonces: '+ Écrire une annonce' }[onglet];
  const f = document.activeElement?.id === 'cherche', bandeau = demo ? '<p class="note">Exemple avec des données inventées. <button data-a="quitterDemo">Quitter l’exemple</button></p>' : !enLigne ? `<p class="note bientot">Hors connexion. Comptes du ${new Date(lire('sc-etat-' + moi.id, {}).le || Date.now()).toLocaleString('fr', { dateStyle: 'short', timeStyle: 'short' })}.</p>` : syndic() && E.formule.bloque ? '<p class="note fini">Votre clé d’accès a expiré. Les comptes restent lisibles ; enregistrez une clé dans le menu pour continuer.</p>' : syndic() && !lire('sc-lien-' + moi.id, false) ? '<div class="note serre"><p><b>Gardez votre lien de syndic.</b> Sans lui, impossible de retrouver l’accès si vous changez de téléphone.</p><button data-a="monLien">Copier mon lien</button></div>' : '';
  app.innerHTML = bandeau + VUES[onglet](); if (f) { const c = $('#cherche'); c?.focus(); c?.setSelectionRange(c.value.length, c.value.length); }
}

/* ----- Fenêtres ----- */
let photo = null, urls = [];
const ouvrir = (t, h) => { document.body.append($('#alerte')); d.innerHTML = `<div class="pile"><div class="tete"><h2>${esc(t)}</h2><button data-a="fermer" aria-label="Fermer">✕</button></div>${h}</div>`; if (!d.open) d.showModal(); d.append($('#alerte')); d.scrollTop = 0; };
d.addEventListener('close', () => { document.body.append($('#alerte')); photo = null; urls.splice(0).forEach((u) => setTimeout(() => URL.revokeObjectURL(u), 5000)); });
const champ = (id, l, x) => `<label>${l}<input id="${id}" ${x}></label>`, optLots = (v) => E.lots.filter((l) => !l.retire).map((l) => `<option value="${l.id}" ${l.id === v ? 'selected' : ''}>${esc(l.nom)}${l.occupant ? ' – ' + esc(l.occupant) : ''}</option>`).join('');
const nu = (m) => String(m / 1000).replace('.', ',');
const F = {
  paiement: (id) => { const l = E.lots.find((x) => x.id === id) || E.lots.filter((x) => !x.retire).sort((a, b) => a.solde - b.solde)[0]; ouvrir('Noter un paiement', `<form id="fpaiement" class="pile"><label>Appartement<select id="lot">${optLots(l.id)}</select></label><p id="reste" class="doux"></p>${champ('montant', 'Montant reçu, en DT', 'inputmode="decimal" required')}<div class="deux">${champ('le', 'Date', `type="date" required max="${R.aujourdhui()}" value="${R.aujourdhui()}"`)}<label>Mode<select id="mode">${Object.entries(R.MODES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>${champ('note', 'Note, facultatif', 'maxlength="140"')}<button class="pr">Enregistrer le paiement</button></form>`); const maj = () => { const x = E.lots.find((y) => y.id === Number($('#lot').value)); $('#reste').innerHTML = etatSolde(x.solde); $('#montant').value = nu(x.solde < 0 ? -x.solde : x.montant); }; $('#lot').onchange = maj; maj(); },
  depense: () => { photo = null; ouvrir('Noter une dépense', `<form id="fdepense" class="pile">${champ('libelle', 'Quoi ?', 'required maxlength="100" placeholder="Ménage de l’escalier"')}<div class="deux"><label>Catégorie<select id="categorie">${Object.entries(R.CATEGORIES).map(([k, [i, l]]) => `<option value="${k}">${i} ${l}</option>`).join('')}</select></label>${champ('montant', 'Montant, en DT', 'inputmode="decimal" required')}</div>${champ('le', 'Date', `type="date" required max="${R.aujourdhui()}" value="${R.aujourdhui()}"`)}<label class="bouton">📷 Ajouter la facture<input id="fichier" class="sr" type="file" accept="image/*"></label><div id="apercu"></div><p class="doux">Tous les voisins verront cette dépense et sa facture. Cachez les informations privées avant de photographier.</p><button class="pr">Enregistrer la dépense</button></form>`); },
  annonce: () => ouvrir('Écrire une annonce', '<form id="fannonce" class="pile"><label>Message pour tous les voisins<textarea id="texte" rows="5" maxlength="600" required></textarea></label><button class="pr">Publier l’annonce</button></form>'),
  lots: () => ouvrir('Ajouter des appartements', `<form id="flots" class="pile"><label>Un appartement par ligne<textarea id="noms" rows="6" required placeholder="A1, Mme Trabelsi&#10;A2, M. Ben Ali&#10;B1"></textarea></label><p class="doux">Le nom après la virgule est facultatif. Seul le syndic le voit.</p>${champ('montant', 'Cotisation par mois, en DT', `inputmode="decimal" required value="${nu(E.montant)}"`)}${champ('depuis', 'Premier mois à compter', `type="month" required value="${R.aujourdhui().slice(0, 7)}"`)}${champ('dette', 'Reste à payer d’avant, en DT', 'inputmode="decimal" value="0" required')}<p class="doux">Ce reste s’ajoute à chaque appartement de la liste. S’il est différent, ajoutez-les séparément.</p><button class="pr">Ajouter</button></form>`),
  exceptionnel: () => ouvrir('Montant exceptionnel', `<form id="fexceptionnel" class="pile"><p>Il s’ajoute à ce que doit chacun des ${E.lotsN} appartements.</p>${champ('libelle', 'Pour quoi ?', 'required maxlength="100" placeholder="Peinture de la façade"')}${champ('montant', 'Montant par appartement, en DT', 'inputmode="decimal" required')}<button class="pr">Ajouter à tous</button></form>`),
};
function voirLot(id) {
  const l = E.lots.find((x) => x.id === id);
  ouvrir('Appartement ' + l.nom, `<section class="note serre"><p>${esc(l.occupant) || 'Occupant non renseigné'}</p><p class="solde">${etatSolde(l.solde)}</p><p class="doux">${dt(l.montant)} par mois</p></section><button class="pr" data-a="payer" data-v="${id}">Noter un paiement</button>${l.solde < 0 ? `<div class="rang"><button data-a="rappel" data-v="fr" data-lot="${id}">Rappel WhatsApp</button><button data-a="rappel" data-v="ar" data-lot="${id}" lang="ar">تذكير بالعربية</button></div>` : ''}<button data-a="inviter" data-v="${id}">Inviter ce voisin</button><p class="doux">${l.acces ? pl(l.acces, 'lien') + ' déjà créé' + (l.acces > 1 ? 's' : '') + '.' : 'Pas encore invité.'}</p>${l.acces ? `<button data-a="couper" data-v="${id}">Couper ses liens</button>` : ''}<section class="serre"><h2>Mouvements</h2>${mouvements(id)}</section><details><summary>Modifier l’appartement</summary><form id="flot" class="pile" data-lot="${id}">${champ('nom', 'Appartement', `required maxlength="20" value="${esc(l.nom)}"`)}${champ('occupant', 'Occupant', `maxlength="60" value="${esc(l.occupant)}"`)}${champ('montant', 'Cotisation par mois, en DT', `inputmode="decimal" required value="${nu(l.montant)}"`)}<p class="doux">Le nouveau montant compte à partir du mois prochain.</p><button>Enregistrer</button><button type="button" class="danger" data-a="retirer" data-v="${id}">Retirer l’appartement</button></form></details>`);
}
async function reduire(f) {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }), r = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * r); c.height = Math.round(b.height * r); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
  for (const q of [0.8, 0.55, 0.3]) { const x = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (x && x.size < 1.7e6) return x; } throw new Error('image');
}
async function voirDepense(id) {
  const x = E.depenses.find((y) => y.id === id); ouvrir('Dépense', `<dl><div><dt>Quoi</dt><dd>${esc(x.libelle)}</dd></div><div><dt>Catégorie</dt><dd>${R.CATEGORIES[x.categorie][1]}</dd></div><div><dt>Montant</dt><dd><b>${dt(x.montant)}</b></dd></div><div><dt>Date</dt><dd>${joli(x.le)}</dd></div></dl>${x.annule ? `<p class="fini">Annulée le ${joli(x.annule)}</p>` : ''}<div id="facture">${x.photo ? '<p>Chargement de la facture…</p>' : '<p class="doux">Pas de facture jointe.</p>'}</div>${syndic() && !x.annule ? `<button class="danger" data-a="annuler" data-t="depenses" data-v="${id}">Annuler cette dépense</button>` : ''}`);
  if (!x.photo) return; const z = $('#facture');
  try { const r = await fetch(`/api/i/${moi.id}/photo/${x.photo}`, { headers: auth() }); if (!r.ok) throw 0; const u = URL.createObjectURL(await r.blob()); urls.push(u); z.innerHTML = `<img class="apercu" src="${u}" alt="Facture">`; } catch { z.innerHTML = '<p>La facture n’a pas pu être chargée. Vérifiez la connexion.</p>'; }
}
function voirMvt(id, type) {
  const t = type === 'recu' ? 'paiements' : 'dus', x = E[t].find((y) => y.id === id);
  ouvrir(type === 'recu' ? 'Paiement' : 'Somme demandée', `<dl><div><dt>Appartement</dt><dd>${esc(nomLot(x.lot))}</dd></div><div><dt>Montant</dt><dd><b>${dt(x.montant)}</b></dd></div><div><dt>Date</dt><dd>${joli(x.le)}</dd></div>${type === 'recu' ? `<div><dt>Mode</dt><dd>${R.MODES[x.mode]}</dd></div><div><dt>Reçu n°</dt><dd>${x.id}</dd></div>` : `<div><dt>Pour</dt><dd>${esc(x.libelle)}</dd></div>`}${x.note ? `<div><dt>Note</dt><dd>${esc(x.note)}</dd></div>` : ''}</dl>${x.annule ? `<p class="fini">Annulé le ${joli(x.annule)}</p>` : `${type === 'recu' ? `<button class="pr" data-a="quittance" data-v="${id}">Imprimer le reçu ou l’enregistrer en PDF</button>` : ''}${syndic() ? `<button class="danger" data-a="annuler" data-t="${t}" data-v="${id}">Annuler cette ligne</button>${x.groupe ? `<button class="danger" data-a="annuler" data-t="dus" data-v="${id}" data-tous="1">Annuler pour tous les appartements</button>` : ''}` : ''}`}`);
}
function donnerLien(titre, jeton, texte) { const u = lien(jeton); ouvrir(titre, `<p>${texte}</p><div class="qrz">${qrSvg(u)}</div><a class="bouton pr" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Les comptes de ' + E.nom + ' sont ici, avec votre accès personnel : ' + u)}">Envoyer par WhatsApp</a><button data-a="copier" data-v="${esc(u)}">Copier le lien</button><p class="doux">Ce lien n’est affiché qu’une fois. En cas de perte, créez-en un autre.</p>`); }
async function copier(t) { try { await navigator.clipboard.writeText(t); alerte('Copié.'); return true; } catch { ouvrir('Copiez ce lien', `<code>${esc(t)}</code>`); return true; } }
function bilanDe(a) {
  // le voisin n'a que les totaux reçus par année : on refait des lignes équivalentes
  const p = Object.entries(E.recus).map(([an, montant]) => ({ le: an + '-06-01', montant })); return R.bilan(a, E.depart, p, E.depenses);
}
function voirBilan() {
  const ans = [...new Set([R.aujourdhui().slice(0, 4), ...Object.keys(E.recus), ...E.depenses.map((x) => x.le.slice(0, 4))])].sort().reverse(); if (!ans.includes(annee)) annee = ans[0]; const b = bilanDe(annee);
  ouvrir('Bilan de l’année', `<label>Année<select id="annee">${ans.map((a) => `<option ${a === annee ? 'selected' : ''}>${a}</option>`).join('')}</select></label>${tableBilan(b)}<button class="pr" data-a="imprimerBilan">Imprimer ou enregistrer en PDF</button>${syndic() ? '<button data-a="csv">Exporter pour Excel</button>' : ''}`);
}
const tableBilan = (b) => `<dl><div><dt>En caisse au début</dt><dd>${dt(b.ouverture)}</dd></div><div><dt>Cotisations reçues</dt><dd>+ ${dt(b.recu)}</dd></div>${Object.entries(b.parCat).sort((x, y) => y[1] - x[1]).map(([k, m]) => `<div><dt>${R.CATEGORIES[k][1]}</dt><dd>− ${dt(m)}</dd></div>`).join('')}<div><dt>Total des dépenses</dt><dd>− ${dt(b.depense)}</dd></div><div><dt><b>En caisse à la fin</b></dt><dd><b>${dt(b.cloture)}</b></dd></div></dl>`;
function imprimer(h) { $('#papier').innerHTML = h; const f = d.open; if (f) d.close(); window.print(); }
function telechargerCsv() {
  // une cellule qui commence par = + - @ serait lue comme une formule par Excel
  const c = (t) => { let s = String(t ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(,\d+)?$/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; }, l = [['Type', 'Date', 'Appartement', 'Libellé', 'Montant DT', 'Annulé le']];
  for (const x of E.paiements) l.push(['Paiement', joli(x.le), nomLot(x.lot), `${R.MODES[x.mode]} ${x.note}`.trim(), nu(x.montant), x.annule ? joli(x.annule) : '']); for (const x of E.dus) l.push(['Demandé', joli(x.le), nomLot(x.lot), x.libelle, nu(x.montant), x.annule ? joli(x.annule) : '']); for (const x of E.depenses) l.push(['Dépense', joli(x.le), '', x.libelle, nu(-x.montant), x.annule ? joli(x.annule) : '']);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + l.map((r) => r.map(c).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = `syndic-${R.aujourdhui()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function menu() {
  const f = E.formule;
  ouvrir('Menu', `${demo ? '' : `<button data-a="monLien">Copier mon lien d’accès</button>`}${acces.length > 1 ? `<label>Immeuble<select id="autre">${acces.map((a, i) => `<option value="${i}" ${a === moi || a.jeton === moi?.jeton ? 'selected' : ''}>${esc(a.nom || 'Immeuble')}${a.lot ? ', ' + esc(a.lot) : ''}</option>`).join('')}</select></label>` : ''}${syndic() ? `<details open><summary>Immeuble</summary><form id="finfos" class="pile">${champ('nom', 'Nom', `required maxlength="60" value="${esc(E.nom)}"`)}${champ('montant', 'Cotisation proposée pour les nouveaux appartements, en DT', `inputmode="decimal" required value="${nu(E.montant)}"`)}${champ('depart', 'Argent en caisse au départ, en DT', `inputmode="decimal" required value="${nu(E.depart)}"`)}<button>Enregistrer</button></form></details><section class="serre"><h2>Second syndic</h2><p class="doux">Il pourra tout voir et tout noter. ${pl(E.syndics, 'lien')} de syndic.</p><button data-a="inviter">Inviter un second syndic</button>${E.syndics > 1 ? '<button data-a="couperSyndics">Couper les autres liens de syndic</button>' : ''}</section><section class="serre"><h2>Clé d’accès</h2><p>${f.fin ? `Clé ${esc(f.cle)}, valable jusqu’au ${joli(f.fin)}.` : `Formule gratuite : ${f.gratuits} appartements.`}</p><form id="fcle" class="serre">${champ('cle', 'Nouvelle clé', 'required maxlength="19" autocomplete="off" placeholder="XXXX-XXXX-XXXX-XXXX"')}<button>Enregistrer la clé</button></form></section>` : ''}<button data-a="nouveau">Créer un autre immeuble</button><button data-a="oublier">Retirer cet immeuble de cet appareil</button>${syndic() && !demo ? '<button class="danger" data-a="supprimer">Supprimer l’immeuble pour tous</button>' : ''}<p><a href="confidentialite">Confidentialité</a></p>`);
}
const ok = (t) => { if (d.open) d.close(); alerte(t); };
const ACTIONS = {
  fermer: () => d.close(), onglet: (v) => { onglet = v; cherche = ''; dessiner(); scrollTo(0, 0); }, recharger: charger,
  demo: (v) => { demo = v; E = exemple(v); onglet = 'accueil'; dessiner(); scrollTo(0, 0); }, quitterDemo: () => { demo = ''; E = null; if (moi) charger(); else dessiner(); },
  retour: () => choisir(acces[0]), nouveau: () => { d.close(); demo = ''; E = null; moi = null; app.innerHTML = ''; dessiner(); },
  lot: (v) => voirLot(Number(v)), payer: (v) => F.paiement(Number(v)), ajouterLots: () => F.lots(), exceptionnel: () => F.exceptionnel(), depense: (v) => voirDepense(Number(v)), recu: (v) => voirMvt(Number(v), 'recu'), du: (v) => voirMvt(Number(v), 'du'), bilan: voirBilan, csv: telechargerCsv,
  imprimerBilan: () => imprimer(`<h1>${esc(E.nom)}</h1><h2>Bilan ${annee}</h2>${tableBilan(bilanDe(annee))}<h2>Dépenses</h2><table><tr><th>Date</th><th>Quoi</th><th>Montant</th></tr>${E.depenses.filter((x) => !x.annule && x.le.startsWith(annee)).map((x) => `<tr><td>${joli(x.le)}</td><td>${esc(x.libelle)}</td><td>${dt(x.montant)}</td></tr>`).join('')}</table>`),
  quittance: (v) => { const x = E.paiements.find((y) => y.id === Number(v)); imprimer(`<h1>Reçu n° ${x.id}</h1><p>${esc(E.nom)}</p><p>Le syndic a noté un paiement de <b>${dt(x.montant)}</b> pour l’appartement <b>${esc(nomLot(x.lot))}</b>, le ${joli(x.le)} (${R.MODES[x.mode].toLowerCase()}).</p>${x.note ? `<p>${esc(x.note)}</p>` : ''}<p>Édité le ${joli(R.aujourdhui())}.</p><p style="margin-top:20mm">Signature du syndic :</p>`); },
  rappel: (v, b) => { const l = E.lots.find((x) => x.id === Number(b.dataset.lot)); window.open('https://wa.me/?text=' + encodeURIComponent(R.rappel(v, { immeuble: E.nom, lot: l.nom, doit: -l.solde })), '_blank', 'noopener'); },
  inviter: async (v) => { const r = await agir({ a: 'inviter', lot: Number(v) || 0 }); donnerLien(v ? 'Inviter ' + nomLot(Number(v)) : 'Second syndic', r.jeton, v ? 'Ce lien montre la caisse, les dépenses et seulement cet appartement.' : 'Ce lien donne tous les droits du syndic. Ne l’envoyez qu’à une personne de confiance.'); },
  couper: async (v) => { if (!confirm('Couper tous les liens de cet appartement ?')) return; await agir({ a: 'couper', lot: Number(v) }); voirLot(Number(v)); alerte('Liens coupés.'); },
  couperSyndics: async () => { if (!confirm('Couper tous les autres liens de syndic ? Le vôtre continue de marcher.')) return; await agir({ a: 'couperSyndics' }); ok('Autres liens coupés.'); },
  retirer: async (v) => { if (!confirm('Retirer cet appartement ? Ses paiements passés restent dans la caisse et ses liens sont coupés.')) return; await agir({ a: 'retirer', lot: Number(v) }); ok('Appartement retiré.'); },
  annuler: async (v, b) => { if (!confirm('Annuler cette ligne ? Elle restera visible, barrée.')) return; await agir({ a: 'annuler', table: b.dataset.t, id: Number(v), tous: !!b.dataset.tous }); ok('Ligne annulée.'); },
  oterAnnonce: async (v) => { if (!confirm('Supprimer cette annonce ?')) return; await agir({ a: 'oterAnnonce', id: Number(v) }); alerte('Annonce supprimée.'); },
  monLien: async () => { if (demo) return alerte('C’est un exemple.'); if (await copier(lien(moi.jeton))) { garder('sc-lien-' + moi.id, true); dessiner(); } }, copier: (v) => copier(v),
  oublier: () => { if (demo) { d.close(); return ACTIONS.quitterDemo(); } if (!confirm('Retirer de cet appareil ? Pour revenir, il faudra votre lien.')) return; localStorage.removeItem('sc-etat-' + moi.id); localStorage.removeItem('sc-lien-' + moi.id); acces = acces.filter((x) => x.jeton !== moi.jeton); garder('sc-acces', acces); if (d.open) d.close(); moi = null; E = null; app.innerHTML = ''; if (acces[0]) choisir(acces[0]); else dessiner(); },
  supprimer: async () => { const n = prompt(`Tous les comptes et factures seront effacés pour tout le monde, sans retour possible. Écrivez « ${E.nom} » pour confirmer.`); if (n === null) return; await agir({ a: 'supprimer', nom: n }); localStorage.removeItem('sc-etat-' + moi.id); acces = acces.filter((x) => x.id !== moi.id); garder('sc-acces', acces); moi = null; E = null; app.innerHTML = ''; ok('Immeuble supprimé.'); dessiner(); },
};
$('#menu').onclick = menu;
$('#plus').onclick = () => (!E.lotsN && ['accueil', 'lots'].includes(onglet) ? F.lots : { accueil: F.paiement, lots: F.paiement, depenses: F.depense, annonces: F.annonce }[onglet])();
document.addEventListener('click', async (e) => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; b.disabled = true; try { await ACTIONS[b.dataset.a]?.(b.dataset.v, b); } catch (x) { alerte(x.message); } finally { b.disabled = false; } });
document.addEventListener('input', (e) => { if (e.target.id === 'cherche') { cherche = e.target.value; dessiner(); } });
document.addEventListener('change', async (e) => {
  if (e.target.id === 'annee') { annee = e.target.value; voirBilan(); }
  if (e.target.id === 'autre') { d.close(); choisir(acces[Number(e.target.value)]); }
  if (e.target.id === 'fichier' && e.target.files[0]) { const z = $('#apercu'); try { photo = await reduire(e.target.files[0]); const u = URL.createObjectURL(photo); urls.push(u); z.innerHTML = `<img class="apercu" src="${u}" alt="Facture à joindre">`; } catch { photo = null; z.innerHTML = '<p class="fini">Cette image ne peut pas être lue. Essayez une autre photo.</p>'; } }
});
const argent = (id, zero) => { const m = R.lireMontant($('#' + id).value); if (m === null || (!zero && m === 0)) { $('#' + id).focus(); throw new Error('Montant invalide. Exemple : 30 ou 30,500'); } return m; };
const FORMS = {
  fnouveau: async () => { const nom = $('#nom').value.trim(), r = await requete('/api/nouveau', { method: 'POST', body: JSON.stringify({ nom, montant: argent('montant', true), depart: argent('depart', true) }) }); app.innerHTML = ''; entrer({ id: r.id, jeton: r.jeton, nom, role: 'syndic' }); },
  fpaiement: async (o) => { const r = await agir({ a: 'paiement', ...o, lot: Number($('#lot').value), montant: argent('montant'), le: $('#le').value, mode: $('#mode').value, note: $('#note').value }); alerte('Paiement enregistré.'); if (r.id) voirMvt(r.id, 'recu'); else d.close(); },
  fdepense: async (o, f) => { const montant = argent('montant'); if (photo && !f.photoId && !demo) f.photoId = (await requete(`/api/i/${moi.id}/photo`, { method: 'POST', headers: auth(), body: photo })).id; await agir({ a: 'depense', ...o, libelle: $('#libelle').value, categorie: $('#categorie').value, montant, le: $('#le').value, photo: f.photoId }); ok('Dépense enregistrée.'); },
  fannonce: async (o) => { await agir({ a: 'annonce', ...o, texte: $('#texte').value }); ok('Annonce publiée.'); },
  flots: async (o) => { const lots = $('#noms').value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [nom, ...r] = l.split(','); return { nom, occupant: r.join(',') }; }); await agir({ a: 'lots', ...o, lots, montant: argent('montant', true), depuis: $('#depuis').value, dette: argent('dette', true) }); ok(pl(lots.length, 'appartement') + ' ajouté' + (lots.length > 1 ? 's.' : '.')); },
  flot: async (o, f) => { const id = Number(f.dataset.lot); await agir({ a: 'lot', lot: id, nom: d.querySelector('#nom').value, occupant: $('#occupant').value, montant: argent('montant', true) }); voirLot(id); alerte('Modifié.'); },
  fexceptionnel: async (o) => { await agir({ a: 'exceptionnel', ...o, libelle: $('#libelle').value, montant: argent('montant') }); ok('Ajouté à tous les appartements.'); },
  finfos: async () => { const s = $('#depart').value.trim(), neg = /^[-−]/.test(s), v = R.lireMontant(s.replace(/^[-−]/, '')); if (v === null) throw new Error('Montant de départ invalide.'); await agir({ a: 'infos', nom: d.querySelector('#nom').value, montant: argent('montant', true), depart: neg ? -v : v }); ok('Enregistré.'); },
  fcle: async () => { await agir({ a: 'cle', cle: $('#cle').value }); ok('Clé enregistrée.'); },
};
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, b = f.querySelector('button.pr, button:not([type=button])'); if (!FORMS[f.id] || b.disabled) return; b.disabled = true;
  // même numéro si l'on réessaie après une coupure : le serveur n'enregistre qu'une fois
  f.envoi ||= alea(); try { await FORMS[f.id]({ cleEnvoi: f.envoi }, f); } catch (x) { alerte(x.message); } finally { b.disabled = false; }
});
$('#d').addEventListener('change', (e) => { if (e.target.id === 'fichier') { const f = $('#fdepense'); if (f) f.photoId = null; } });

function lireLien() {
  const p = new URLSearchParams(location.hash.slice(1)), id = p.get('i'), jeton = p.get('j'); if (location.hash) history.replaceState(null, '', location.pathname);
  if (/^[a-f0-9]{32}$/.test(id) && /^[a-f0-9]{64}$/.test(jeton)) { const x = acces.find((a) => a.id === id); if (x?.role === 'syndic' && x.jeton !== jeton && !confirm('Vous êtes déjà syndic de cet immeuble sur cet appareil. Remplacer votre accès par ce lien ?')) { choisir(x); return true; } if (d.open) d.close(); entrer({ id, jeton, nom: x?.nom || '' }); return true; }
}
addEventListener('hashchange', lireLien);
addEventListener('online', () => { if (moi && !demo) charger(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && moi && !demo && !d.open && !$('#fnouveau')) charger(); });
if (!lireLien()) { if (acces[0]) choisir(acces[0]); else dessiner(); }
navigator.serviceWorker?.register('sw.js').catch(() => {});
