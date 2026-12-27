// Syndic Clair : fichiers statiques + un Durable Object par immeuble.
// Deux rôles, portés par un lien secret : « syndic » (tout voir, écrire) et « voisin » (la caisse et SON appartement).
// Le tri se fait ici : un voisin ne reçoit jamais les noms ni les soldes des autres.
import { DurableObject } from 'cloudflare:workers';
import { CATEGORIES, MODES, SUIVI, depouiller, MAX, moisValide, dateValide, aujourdhui, moisDus, moisSuivant, nomMois, solde, caisse } from '../public/regles.js';

const MAX_PHOTO = 1.9e6, MAX_TOTAL = 300e6, OUBLI = 400 * 864e5, MAX_LOTS = 200, MAX_LIGNES = 20000;
const ID = /^[a-f0-9]{32}$/, JETON = /^[a-f0-9]{64}$/;
const alea = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const hex = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const registre = (env) => env.REGISTRE.get(env.REGISTRE.idFromName('registre'));
const refus = (erreur, code = 400) => ({ code, erreur });
const txt = (t, n) => typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, n) : '';
const entier = (n, min = 1) => Number.isSafeInteger(n) && n >= min && n <= MAX;

export class Immeuble extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; }
  l(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  async creer(id, { nom, depart, montant }) {
    this.sql.exec(`CREATE TABLE acces(hash TEXT PRIMARY KEY, role TEXT NOT NULL, lot INTEGER, le TEXT NOT NULL);
      CREATE TABLE lots(id INTEGER PRIMARY KEY, nom TEXT NOT NULL, occupant TEXT NOT NULL, montant INTEGER NOT NULL, prochain TEXT NOT NULL, retire TEXT);
      CREATE TABLE dus(id INTEGER PRIMARY KEY, lot INTEGER NOT NULL, libelle TEXT NOT NULL, montant INTEGER NOT NULL, le TEXT NOT NULL, groupe TEXT, annule TEXT);
      CREATE TABLE paiements(id INTEGER PRIMARY KEY, lot INTEGER NOT NULL, montant INTEGER NOT NULL, le TEXT NOT NULL, mode TEXT NOT NULL, note TEXT NOT NULL, annule TEXT);
      CREATE TABLE depenses(id INTEGER PRIMARY KEY, libelle TEXT NOT NULL, categorie TEXT NOT NULL, montant INTEGER NOT NULL, le TEXT NOT NULL, photo TEXT, annule TEXT);
      CREATE TABLE annonces(id INTEGER PRIMARY KEY, texte TEXT NOT NULL, le TEXT NOT NULL);
      CREATE TABLE photos(id TEXT PRIMARY KEY, data BLOB NOT NULL, le INTEGER NOT NULL);
      CREATE TABLE vus(cle TEXT PRIMARY KEY) WITHOUT ROWID;`);
    const jeton = alea(32); this.sql.exec('INSERT INTO acces VALUES(?,?,NULL,?)', await hex(jeton), 'syndic', aujourdhui());
    await this.ctx.storage.put({ id, nom, depart, montant, cle: '' }); await this.vivant(); return jeton;
  }
  // Tables ajoutées après la première version : créées aussi dans les immeubles existants
  completer() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS signalements(id INTEGER PRIMARY KEY, lot INTEGER NOT NULL, texte TEXT NOT NULL, le TEXT NOT NULL, etat TEXT NOT NULL, reponse TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sondages(id INTEGER PRIMARY KEY, question TEXT NOT NULL, choix TEXT NOT NULL, le TEXT NOT NULL, clos TEXT);
      CREATE TABLE IF NOT EXISTS votes(sondage INTEGER NOT NULL, lot INTEGER NOT NULL, choix INTEGER NOT NULL, par TEXT NOT NULL, PRIMARY KEY(sondage, lot)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS contacts(id INTEGER PRIMARY KEY, metier TEXT NOT NULL, nom TEXT NOT NULL, tel TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS declarations(id INTEGER PRIMARY KEY, lot INTEGER NOT NULL, montant INTEGER NOT NULL, le TEXT NOT NULL, mode TEXT NOT NULL, note TEXT NOT NULL, etat TEXT NOT NULL, reponse TEXT NOT NULL);`);
  }
  async vivant() { const vu = await this.ctx.storage.get('vu') || 0; if (Date.now() - vu > 864e5) { await this.ctx.storage.put('vu', Date.now()); await this.ctx.storage.setAlarm(Date.now() + OUBLI); } }
  async qui(jeton) { return await this.ctx.storage.get('id') ? this.l('SELECT role, lot FROM acces WHERE hash=?', await hex(jeton))[0] || null : undefined; }
  // Une ligne par mois et par appartement : changer le montant ne modifie jamais les mois passés.
  facturer() {
    const courant = aujourdhui().slice(0, 7);
    this.ctx.storage.transactionSync(() => {
      for (const l of this.l('SELECT * FROM lots WHERE retire IS NULL AND prochain<=?', courant)) {
        for (const m of moisDus(l.prochain, courant)) if (l.montant) this.sql.exec('INSERT INTO dus(lot,libelle,montant,le) VALUES(?,?,?,?)', l.id, 'Cotisation ' + nomMois(m), l.montant, m + '-01');
        this.sql.exec('UPDATE lots SET prochain=? WHERE id=?', moisSuivant(courant), l.id);
      }
    });
  }
  async formule() {
    const cle = await this.ctx.storage.get('cle'), lic = cle ? await registre(this.env).verifier(cle) : null, gratuits = Number(this.env.LOTS_GRATUITS) || 0;
    const n = this.l('SELECT count(*) n FROM lots WHERE retire IS NULL')[0].n;
    return { fin: lic?.fin || '', cle: cle ? '…' + cle.slice(-4) : '', gratuits, max: lic ? MAX_LOTS : gratuits, bloque: !lic && n > gratuits };
  }
  async etat(moi) {
    this.facturer();
    const { nom, depart, montant } = Object.fromEntries(await this.ctx.storage.get(['nom', 'depart', 'montant']));
    const lots = this.l('SELECT * FROM lots ORDER BY id'), dus = this.l('SELECT * FROM dus ORDER BY le DESC, id DESC'), paiements = this.l('SELECT * FROM paiements ORDER BY le DESC, id DESC'), depenses = this.l('SELECT * FROM depenses ORDER BY le DESC, id DESC'), annonces = this.l('SELECT * FROM annonces ORDER BY id DESC');
    const de = (l, id) => l.filter((x) => x.lot === id), vifs = lots.filter((x) => !x.retire), par = (l) => { const m = new Map(); for (const x of l) if (!x.annule) m.set(x.lot, (m.get(x.lot) || 0) + x.montant); return m; }, pd = par(dus), pp = par(paiements);
    const s = (id) => (pp.get(id) || 0) - (pd.get(id) || 0);
    const voix = this.l('SELECT * FROM votes'), sondages = this.l('SELECT * FROM sondages ORDER BY id DESC').map((q) => {
      const v = voix.filter((x) => x.sondage === q.id), mien = moi.lot ? v.find((x) => x.lot === moi.lot) : null, choix = JSON.parse(q.choix);
      // un voisin ne voit les totaux qu'après avoir voté, ou une fois le vote clos ; personne ne reçoit le choix des autres
      return { ...q, choix, n: v.length, syndic: v.filter((x) => x.par === 'syndic').length, mien: mien ? mien.choix : null, comptes: moi.role === 'syndic' || mien || q.clos ? depouiller(choix, v) : null, ...(moi.role === 'syndic' ? { lots: v.map((x) => x.lot) } : {}) };
    }), signalements = moi.role === 'syndic' ? this.l('SELECT * FROM signalements ORDER BY id DESC') : this.l('SELECT * FROM signalements WHERE lot=? ORDER BY id DESC', moi.lot);
    const contacts = this.l('SELECT * FROM contacts ORDER BY id'), declarations = moi.role === 'syndic' ? this.l("SELECT * FROM declarations WHERE etat='attente' ORDER BY id") : this.l('SELECT * FROM declarations WHERE lot=? ORDER BY id DESC LIMIT 5', moi.lot);
    const commun = { contacts, declarations, sondages, signalements, role: moi.role, nom, depart, caisse: caisse(depart, paiements, depenses), lotsN: vifs.length, aJour: vifs.filter((x) => s(x.id) >= 0).length, depenses, annonces };
    // totaux par année, sans nom : le voisin peut vérifier la caisse sans voir qui a payé
    const recus = {}; for (const p of paiements) if (!p.annule) { const a = p.le.slice(0, 4); recus[a] = (recus[a] || 0) + p.montant; }
    if (moi.role === 'voisin') { const l = lots.find((x) => x.id === moi.lot); return { ...commun, recus, lot: { ...l, solde: s(l.id) }, dus: de(dus, l.id), paiements: de(paiements, l.id) }; }
    const n = Object.fromEntries(this.l("SELECT coalesce(lot,0) lot, count(*) n FROM acces GROUP BY lot").map((x) => [x.lot, x.n]));
    return { ...commun, recus, montant, lots: lots.map((x) => ({ ...x, solde: s(x.id), acces: n[x.id] || 0 })), dus, paiements, syndics: n[0] || 0, formule: await this.formule() };
  }
  async demande(jeton, b) {
    const moi = await this.qui(jeton); if (moi === undefined) return refus('Immeuble introuvable', 404); if (!moi) return refus('Accès refusé', 403);
    await this.vivant(); this.completer();
    if (b.a !== 'etat') {
      const ouvert = ['signaler', 'voter', 'declarer'].includes(b.a);
      if (moi.role !== 'syndic' && !ouvert) return refus('Réservé au syndic', 403);
      const r = ouvert ? this.participer(b, moi) : await this.agir(b, await hex(jeton)); if (r?.code) return r;
      if (r?.efface) return { code: 200, efface: true };
      return { code: 200, etat: await this.etat(moi), ...r };
    }
    return { code: 200, etat: await this.etat(moi) };
  }
  participer(b, moi) {
    // « J'ai payé » : une simple déclaration. La caisse ne change que si le syndic confirme.
    if (b.a === 'declarer') {
      if (moi.role !== 'voisin') return refus('Réservé aux voisins', 403); if (!ID.test(b.cleEnvoi)) return refus('Demande invalide');
      if (this.l('SELECT 1 FROM vus WHERE cle=?', b.cleEnvoi).length) return {};
      if (!entier(b.montant) || !dateValide(b.le) || b.le > aujourdhui() || !Object.hasOwn(MODES, b.mode)) return refus('Montant ou date invalide');
      if (this.l("SELECT count(*) n FROM declarations WHERE lot=? AND etat='attente'", moi.lot)[0].n >= 3) return refus('Vous avez déjà 3 paiements en attente de confirmation.', 409);
      this.ctx.storage.transactionSync(() => { this.sql.exec("INSERT INTO declarations(lot,montant,le,mode,note,etat,reponse) VALUES(?,?,?,?,?,'attente','')", moi.lot, b.montant, b.le, b.mode, txt(b.note, 140)); this.sql.exec("DELETE FROM declarations WHERE etat<>'attente' AND id NOT IN (SELECT id FROM declarations ORDER BY id DESC LIMIT 1000)"); this.sql.exec('INSERT INTO vus VALUES(?)', b.cleEnvoi); }); return {};
    }
    if (b.a === 'signaler') {
      const t = typeof b.texte === 'string' ? b.texte.trim().slice(0, 400) : ''; if (moi.role !== 'voisin') return refus('Réservé aux voisins', 403); if (!t || !ID.test(b.cleEnvoi)) return refus('Message vide');
      if (this.l('SELECT 1 FROM vus WHERE cle=?', b.cleEnvoi).length) return {};
      if (this.l("SELECT count(*) n FROM signalements WHERE lot=? AND etat<>'regle'", moi.lot)[0].n >= 10) return refus('Vous avez déjà 10 signalements en attente.', 409);
      this.ctx.storage.transactionSync(() => { this.sql.exec("INSERT INTO signalements(lot,texte,le,etat,reponse) VALUES(?,?,?,'recu','')", moi.lot, t, aujourdhui()); this.sql.exec("DELETE FROM signalements WHERE etat='regle' AND id NOT IN (SELECT id FROM signalements ORDER BY id DESC LIMIT 500)"); this.sql.exec('INSERT INTO vus VALUES(?)', b.cleEnvoi); }); return {};
    }
    const q = this.l('SELECT * FROM sondages WHERE id=?', Number(b.id))[0], lot = moi.role === 'voisin' ? moi.lot : Number(b.lot);
    if (!q) return refus('Vote introuvable'); if (q.clos) return refus('Ce vote est terminé.', 409);
    if (!Number.isInteger(b.choix) || b.choix < 0 || b.choix >= JSON.parse(q.choix).length || !this.l('SELECT 1 FROM lots WHERE id=? AND retire IS NULL', lot).length) return refus('Choix invalide');
    const v = this.l('SELECT par FROM votes WHERE sondage=? AND lot=?', q.id, lot)[0];
    if (moi.role === 'syndic' && v?.par === 'voisin') return refus('Cet appartement a déjà voté lui-même.', 409);
    this.sql.exec('INSERT INTO votes VALUES(?,?,?,?) ON CONFLICT(sondage,lot) DO UPDATE SET choix=excluded.choix, par=excluded.par', q.id, lot, b.choix, moi.role); return {};
  }
  async agir(b, hash) {
    const { a } = b, st = this.ctx.storage, lot = () => this.l('SELECT * FROM lots WHERE id=?', Number(b.lot))[0], un = (t) => this.l(`SELECT * FROM ${t} WHERE id=?`, Number(b.id))[0];
    const libre = ['exceptionnel', 'cle', 'couper', 'couperSyndics', 'annuler', 'supprimer', 'oterAnnonce', 'suivre', 'clore', 'refuser', 'oterContact'];
    const f = await this.formule(); if (f.bloque && !libre.includes(a)) return refus('Clé d’accès expirée. La lecture et l’export restent ouverts ; enregistrez une clé pour continuer à écrire.', 402);
    // Un envoi répété après une coupure de réseau ne doit pas compter deux fois
    const unique = ['lots', 'paiement', 'depense', 'exceptionnel', 'annonce', 'sondage', 'contact'].includes(a);
    if (unique) { if (!ID.test(b.cleEnvoi)) return refus('Demande invalide'); if (this.l('SELECT 1 FROM vus WHERE cle=?', b.cleEnvoi).length) return {}; }
    const noter = () => this.sql.exec('INSERT INTO vus VALUES(?)', b.cleEnvoi), plein = (t) => this.l(`SELECT count(*) n FROM ${t}`)[0].n >= MAX_LIGNES;
    if (f.bloque && a === 'exceptionnel') return refus('Clé d’accès expirée.', 402);
    if (a === 'infos') { const nom = txt(b.nom, 60); if (!nom || !entier(b.montant, 0) || !Number.isSafeInteger(b.depart) || Math.abs(b.depart) > MAX) return refus('Nom ou montant invalide'); await st.put({ nom, montant: b.montant, depart: b.depart }); return {}; }
    if (a === 'lots') {
      const l = Array.isArray(b.lots) ? b.lots.map((x) => ({ nom: txt(x?.nom, 20), occupant: txt(x?.occupant, 60) })) : [];
      if (!l.length || l.some((x) => !x.nom) || !entier(b.montant, 0) || !moisValide(b.depuis) || !Number.isSafeInteger(b.dette) || Math.abs(b.dette) > MAX) return refus('Appartement ou montant invalide');
      const deja = new Set(this.l('SELECT nom FROM lots WHERE retire IS NULL').map((x) => x.nom.toLowerCase())); for (const x of l) { const k = x.nom.toLowerCase(); if (deja.has(k)) return refus(`L’appartement ${x.nom} existe déjà`); deja.add(k); }
      if (deja.size > f.max) return refus(f.fin ? `Limite de ${f.max} appartements atteinte.` : `La formule gratuite va jusqu’à ${f.gratuits} appartements. Enregistrez une clé pour en ajouter.`, 402);
      st.transactionSync(() => { for (const x of l) { const id = this.sql.exec('INSERT INTO lots(nom,occupant,montant,prochain) VALUES(?,?,?,?) RETURNING id', x.nom, x.occupant, b.montant, b.depuis).one().id; if (b.dette > 0) this.sql.exec('INSERT INTO dus(lot,libelle,montant,le) VALUES(?,?,?,?)', id, 'Reste à payer avant Syndic Clair', b.dette, aujourdhui()); } noter(); });
      return {};
    }
    if (a === 'lot') { const l = lot(), nom = txt(b.nom, 20); if (!l || !nom || !entier(b.montant, 0)) return refus('Appartement ou montant invalide'); if (this.l('SELECT id FROM lots WHERE lower(nom)=lower(?) AND retire IS NULL AND id<>?', nom, l.id).length) return refus(`L’appartement ${nom} existe déjà`); this.facturer(); this.sql.exec('UPDATE lots SET nom=?, occupant=?, montant=? WHERE id=?', nom, txt(b.occupant, 60), b.montant, l.id); return {}; }
    if (a === 'retirer') { const l = lot(); if (!l || l.retire) return refus('Appartement introuvable'); this.facturer(); st.transactionSync(() => { this.sql.exec('UPDATE lots SET retire=? WHERE id=?', aujourdhui(), l.id); this.sql.exec('DELETE FROM acces WHERE lot=?', l.id); this.sql.exec("UPDATE declarations SET etat='refuse', reponse='Appartement retiré' WHERE lot=? AND etat='attente'", l.id); }); return {}; }
    if (a === 'paiement') { const l = lot(); if (!l || !entier(b.montant) || !dateValide(b.le) || b.le > aujourdhui() || !Object.hasOwn(MODES, b.mode)) return refus('Montant ou date invalide'); if (plein('paiements')) return refus('Trop de lignes', 413); const id = st.transactionSync(() => { noter(); return this.sql.exec('INSERT INTO paiements(lot,montant,le,mode,note) VALUES(?,?,?,?,?) RETURNING id', l.id, b.montant, b.le, b.mode, txt(b.note, 140)).one().id; }); return { id }; }
    if (a === 'confirmer' || a === 'refuser') {
      const x = un('declarations'); if (!x) return refus('Déclaration introuvable'); if (x.etat !== 'attente') return refus('Ce paiement a déjà été traité.', 409);
      if (a === 'refuser') { this.sql.exec("UPDATE declarations SET etat='refuse', reponse=? WHERE id=?", txt(b.reponse, 140), x.id); return {}; }
      if (plein('paiements')) return refus('Trop de lignes', 413);
      st.transactionSync(() => { this.sql.exec('INSERT INTO paiements(lot,montant,le,mode,note) VALUES(?,?,?,?,?)', x.lot, x.montant, x.le, x.mode, x.note); this.sql.exec("UPDATE declarations SET etat='accepte' WHERE id=?", x.id); }); return {};
    }
    if (a === 'contact') { const metier = txt(b.metier, 40), nom = txt(b.nom, 60), tel = txt(b.tel, 20); if (!metier || !/^\+?\d[\d ]{1,18}$/.test(tel)) return refus('Il faut un métier et un numéro de téléphone valide'); if (this.l('SELECT count(*) n FROM contacts')[0].n >= 30) return refus('30 contacts au maximum.', 409); st.transactionSync(() => { this.sql.exec('INSERT INTO contacts(metier,nom,tel) VALUES(?,?,?)', metier, nom, tel); noter(); }); return {}; }
    if (a === 'oterContact') { this.sql.exec('DELETE FROM contacts WHERE id=?', Number(b.id)); return {}; }
    if (a === 'depense') { const libelle = txt(b.libelle, 100); if (!libelle || !entier(b.montant) || !dateValide(b.le) || b.le > aujourdhui() || !Object.hasOwn(CATEGORIES, b.categorie)) return refus('Libellé, montant ou date invalide'); if (b.photo && !this.l('SELECT 1 FROM photos WHERE id=?', String(b.photo)).length) return refus('La photo n’est pas arrivée, réessayez'); if (plein('depenses')) return refus('Trop de lignes', 413); st.transactionSync(() => { this.sql.exec('INSERT INTO depenses(libelle,categorie,montant,le,photo) VALUES(?,?,?,?,?)', libelle, b.categorie, b.montant, b.le, b.photo ? String(b.photo) : null); noter(); }); return {}; }
    if (a === 'exceptionnel') { const libelle = txt(b.libelle, 100), l = this.l('SELECT id FROM lots WHERE retire IS NULL'); if (!libelle || !entier(b.montant) || !l.length) return refus('Libellé ou montant invalide'); if (plein('dus')) return refus('Trop de lignes', 413); const g = alea(8); st.transactionSync(() => { for (const x of l) this.sql.exec('INSERT INTO dus(lot,libelle,montant,le,groupe) VALUES(?,?,?,?,?)', x.id, libelle, b.montant, aujourdhui(), g); noter(); }); return {}; }
    // Rien ne s'efface : une ligne annulée reste visible, avec sa date d'annulation.
    if (a === 'annuler') { if (!['paiements', 'depenses', 'dus'].includes(b.table)) return refus('Demande invalide'); const x = un(b.table); if (!x || x.annule) return refus('Ligne introuvable ou déjà annulée'); if (x.groupe && b.tous) this.sql.exec('UPDATE dus SET annule=? WHERE groupe=? AND annule IS NULL', aujourdhui(), x.groupe); else this.sql.exec(`UPDATE ${b.table} SET annule=? WHERE id=?`, aujourdhui(), x.id); return {}; }
    if (a === 'annonce') { const t = typeof b.texte === 'string' ? b.texte.trim().slice(0, 600) : ''; if (!t) return refus('Annonce vide'); st.transactionSync(() => { this.sql.exec('INSERT INTO annonces(texte,le) VALUES(?,?)', t, aujourdhui()); this.sql.exec('DELETE FROM annonces WHERE id NOT IN (SELECT id FROM annonces ORDER BY id DESC LIMIT 100)'); noter(); }); return {}; }
    if (a === 'sondage') { const question = txt(b.question, 200), choix = Array.isArray(b.choix) ? b.choix.map((x) => txt(x, 60)).filter(Boolean) : []; if (!question || choix.length < 2 || choix.length > 6 || new Set(choix.map((x) => x.toLowerCase())).size !== choix.length) return refus('Il faut une question et de 2 à 6 réponses différentes'); if (this.l('SELECT count(*) n FROM sondages WHERE clos IS NULL')[0].n >= 10) return refus('Déjà 10 votes ouverts. Terminez-en un d’abord.', 409); st.transactionSync(() => { this.sql.exec('INSERT INTO sondages(question,choix,le) VALUES(?,?,?)', question, JSON.stringify(choix), aujourdhui()); noter(); }); return {}; }
    if (a === 'clore') { this.sql.exec('UPDATE sondages SET clos=? WHERE id=? AND clos IS NULL', aujourdhui(), Number(b.id)); return {}; }
    if (a === 'suivre') { if (!un('signalements') || !Object.hasOwn(SUIVI, b.etat)) return refus('Signalement introuvable'); this.sql.exec('UPDATE signalements SET etat=?, reponse=? WHERE id=?', b.etat, txt(b.reponse, 300), Number(b.id)); return {}; }
    if (a === 'oterAnnonce') { this.sql.exec('DELETE FROM annonces WHERE id=?', Number(b.id)); return {}; }
    if (a === 'inviter') { const l = b.lot ? lot() : null; if (b.lot && (!l || l.retire)) return refus('Appartement introuvable'); if (this.l('SELECT count(*) n FROM acces WHERE lot IS ?', l?.id ?? null)[0].n >= 10) return refus('Déjà 10 liens. Coupez les anciens d’abord.', 409); const j = alea(32); this.sql.exec('INSERT INTO acces VALUES(?,?,?,?)', await hex(j), l ? 'voisin' : 'syndic', l?.id ?? null, aujourdhui()); return { jeton: j }; }
    if (a === 'couper') { this.sql.exec('DELETE FROM acces WHERE lot=?', Number(b.lot)); return {}; }
    if (a === 'couperSyndics') { this.sql.exec("DELETE FROM acces WHERE role='syndic' AND hash<>?", hash); return {}; }
    if (a === 'cle') { const cle = txt(b.cle, 19).toUpperCase(), id = await st.get('id'); if (!await registre(this.env).prendre(cle, id)) return refus('Clé inconnue, expirée ou déjà utilisée par un autre immeuble'); await st.put('cle', cle); return {}; }
    if (a === 'supprimer') { if (b.nom !== await st.get('nom')) return refus('Le nom ne correspond pas'); await this.effacer(); return { efface: true }; }
    return refus('Action inconnue');
  }
  async poser(jeton, data) {
    const moi = await this.qui(jeton); if (moi?.role !== 'syndic') return refus('Accès refusé', 403);
    if (this.l('SELECT coalesce(sum(length(data)),0) n FROM photos')[0].n + data.byteLength > MAX_TOTAL) return refus('Plus de place pour les photos', 413);
    this.sql.exec('DELETE FROM photos WHERE le<? AND id NOT IN (SELECT photo FROM depenses WHERE photo IS NOT NULL)', Date.now() - 864e5);
    const id = alea(16); this.sql.exec('INSERT INTO photos VALUES(?,?,?)', id, data, Date.now()); return { code: 200, id };
  }
  // Les factures sont communes : syndic et voisins les voient, sauf celles d'une photo jamais enregistrée
  async prendre(jeton, id) { if (!await this.qui(jeton)) return null; return this.l('SELECT data FROM photos WHERE id=? AND id IN (SELECT photo FROM depenses)', id)[0]?.data || null; }
  async effacer() { const id = await this.ctx.storage.get('id'); await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); if (id) await registre(this.env).liberer(id); }
  alarm() { return this.effacer(); }
}

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export class Registre extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; this.sql.exec('CREATE TABLE IF NOT EXISTS cles(cle TEXT PRIMARY KEY, nom TEXT NOT NULL, fin TEXT NOT NULL, immeuble TEXT); CREATE TABLE IF NOT EXISTS immeubles(id TEXT PRIMARY KEY);'); }
  reserver(id, max) { if (this.sql.exec('SELECT count(*) n FROM immeubles').one().n >= max) return false; this.sql.exec('INSERT INTO immeubles VALUES(?)', id); return true; }
  liberer(id) { this.sql.exec('DELETE FROM immeubles WHERE id=?', id); this.sql.exec('UPDATE cles SET immeuble=NULL WHERE immeuble=?', id); }
  verifier(cle) { return this.sql.exec('SELECT fin FROM cles WHERE cle=? AND fin>=?', cle, aujourdhui()).toArray()[0] || null; }
  prendre(cle, id) { return this.sql.exec('UPDATE cles SET immeuble=? WHERE cle=? AND fin>=? AND (immeuble IS NULL OR immeuble=?) RETURNING cle', id, cle, aujourdhui(), id).toArray().length > 0; }
  lister() { return { immeubles: this.sql.exec('SELECT count(*) n FROM immeubles').one().n, cles: this.sql.exec('SELECT cle, nom, fin, immeuble IS NOT NULL AS utilisee FROM cles ORDER BY fin').toArray() }; }
  creer(nom, fin) { const cle = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => ALPHA[b % ALPHA.length]).join('').match(/.{4}/g).join('-'); this.sql.exec('INSERT INTO cles VALUES(?,?,?,NULL)', cle, nom, fin); return cle; }
  changerFin(cle, fin) { return this.sql.exec('UPDATE cles SET fin=? WHERE cle=?', fin, cle).rowsWritten > 0; }
  supprimer(cle) { this.sql.exec('DELETE FROM cles WHERE cle=?', cle); return true; }
}

const json = (o, status = 200) => Response.json(o, { status, headers: { 'cache-control': 'no-store' } });
const porteur = (req) => (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
async function corps(req, max) { if (Number(req.headers.get('content-length') || 0) > max) return null; const t = await req.text(); if (t.length > max) return null; try { const j = JSON.parse(t); return j && typeof j === 'object' ? j : null; } catch { return null; } }
async function admin(req, env) {
  if (!env.ADMIN_KEY) return json({ erreur: 'ADMIN_KEY non configurée' }, 503);
  if (await hex(porteur(req)) !== await hex(env.ADMIN_KEY)) return json({ erreur: 'Clé refusée' }, 401);
  const b = await corps(req, 5000), r = registre(env), nom = txt(b?.nom, 60);
  if (b?.action === 'lister') return json(await r.lister());
  if (b?.action === 'creer' && nom && dateValide(b.fin)) return json({ cle: await r.creer(nom, b.fin) });
  if (b?.action === 'fin' && dateValide(b.fin)) return json({ ok: await r.changerFin(String(b.cle), b.fin) });
  if (b?.action === 'supprimer') return json({ ok: await r.supprimer(String(b.cle)) });
  return json({ erreur: 'Demande invalide' }, 400);
}
export default {
  async fetch(req, env) {
    const u = new URL(req.url), post = req.method === 'POST', im = (id) => env.IMMEUBLES.get(env.IMMEUBLES.idFromName(id));
    if (u.pathname === '/api/admin' && post) return admin(req, env);
    if (u.pathname === '/api/nouveau' && post) {
      const b = await corps(req, 5000), nom = txt(b?.nom, 60); if (!nom || !entier(b.montant, 0) || !entier(b.depart, 0)) return json({ erreur: 'Nom ou montant invalide' }, 400);
      const id = alea(16); if (!await registre(env).reserver(id, Number(env.IMMEUBLES_MAX) || 0)) return json({ erreur: 'Plus de place pour le moment' }, 503);
      return json({ id, jeton: await im(id).creer(id, { nom, montant: b.montant, depart: b.depart }) });
    }
    const m = u.pathname.match(/^\/api\/i\/([a-f0-9]{32})(?:\/photo(?:\/([a-f0-9]{32}))?)?$/); if (!m) return json({ erreur: 'Introuvable' }, 404);
    const jeton = porteur(req); if (!JETON.test(jeton)) return json({ erreur: 'Accès refusé' }, 403);
    if (m[2]) { const d = req.method === 'GET' ? await im(m[1]).prendre(jeton, m[2]) : null; return d ? new Response(d, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' } }) : json({ erreur: 'Photo introuvable' }, 404); }
    if (!post) return json({ erreur: 'Méthode refusée' }, 405);
    if (u.pathname.endsWith('/photo')) {
      if (Number(req.headers.get('content-length') || 0) > MAX_PHOTO) return json({ erreur: 'Photo trop lourde' }, 413);
      const d = await req.arrayBuffer(), o = new Uint8Array(d); if (d.byteLength > MAX_PHOTO || o[0] !== 0xff || o[1] !== 0xd8) return json({ erreur: 'Photo invalide' }, 400);
      const r = await im(m[1]).poser(jeton, d); return json(r, r.code);
    }
    const b = await corps(req, 60000); if (!b) return json({ erreur: 'Demande invalide' }, 400);
    const r = await im(m[1]).demande(jeton, b); return json(r, r.code);
  },
};
