// Droits, calculs et clés, directement sur le serveur. Lancer « npm run dev » avant. L'immeuble créé est supprimé à la fin.
import assert from 'node:assert/strict';
import { aujourdhui, moisSuivant } from '../public/regles.js';
const U = process.env.URL_TEST || 'http://localhost:8796', CLE_ADMIN = process.env.CLE_ADMIN || 'admin-local', cle = () => crypto.randomUUID().replaceAll('-', '');
const poste = async (c, o, jeton, brut) => { const r = await fetch(U + c, { method: 'POST', headers: jeton ? { Authorization: 'Bearer ' + jeton } : {}, body: brut || JSON.stringify(o) }); return { s: r.status, ...(await r.json()) }; };
const n = await poste('/api/nouveau', { nom: 'Test <b>API</b>', montant: 30000, depart: 100000 }); assert.equal(n.s, 200);
const C = '/api/i/' + n.id, syn = (o) => poste(C, { cleEnvoi: cle(), ...o }, n.jeton); let k;
try {
  assert.equal((await poste(C, { a: 'etat' }, 'a'.repeat(64))).s, 403); assert.equal((await poste('/api/i/' + 'a'.repeat(32), { a: 'etat' }, n.jeton)).s, 404); assert.equal((await poste('/api/nouveau', { nom: '', montant: 1, depart: 0 })).s, 400);
  // il y a deux mois -> trois cotisations
  const j = aujourdhui(), [a, m] = j.split('-').map(Number), t = a * 12 + m - 3, depuis = `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; assert.equal(moisSuivant(moisSuivant(depuis)), j.slice(0, 7));
  const base = { a: 'lots', montant: 30000, depuis, dette: 0 };
  let r = await syn({ ...base, lots: [{ nom: 'A1', occupant: 'Secret Un' }, { nom: 'A2', occupant: 'Secret Deux' }] }); assert.equal(r.s, 200); assert.deepEqual(r.etat.lots.map((l) => l.solde), [-90000, -90000]); const [l1, l2] = r.etat.lots;
  assert.equal((await syn({ ...base, lots: [{ nom: 'a1' }] })).s, 400, 'doublon'); assert.equal((await syn({ ...base, lots: 'BCDEF'.split('').map((nom) => ({ nom })) })).s, 402, 'limite gratuite');
  // paiement envoyé deux fois avec la même clé : compté une fois
  const p = { a: 'paiement', cleEnvoi: cle(), lot: l1.id, montant: 95000, le: j, mode: 'especes', note: '' }; const [x, y] = await Promise.all([syn(p), syn(p)]); assert.deepEqual([x.s, y.s], [200, 200]); r = await syn({ a: 'etat' }); assert.equal(r.etat.paiements.length, 1); assert.equal(r.etat.lots[0].solde, 5000); assert.equal(r.etat.caisse, 195000);
  for (const mauvais of [{ montant: 0 }, { montant: -5 }, { montant: 1.5 }, { le: '2026-02-30' }, { le: '2099-01-01' }, { mode: 'toString' }, { lot: 999 }]) assert.equal((await syn({ ...p, cleEnvoi: cle(), ...mauvais })).s, 400, JSON.stringify(mauvais));
  // photo et dépense
  assert.equal((await poste(C + '/photo', null, n.jeton, '<svg/>')).s, 400); const jpg = new Uint8Array([0xff, 0xd8, 1, 2, 3]), ph = await poste(C + '/photo', null, n.jeton, jpg); assert.equal(ph.s, 200);
  r = await syn({ a: 'depense', libelle: 'Ménage', categorie: 'menage', montant: 45000, le: j, photo: ph.id }); assert.equal(r.etat.caisse, 150000);
  // voisin : son appartement seulement, aucune écriture
  const v = (await syn({ a: 'inviter', lot: l2.id })).jeton, e = await poste(C, { a: 'etat' }, v); assert.equal(e.s, 200); const brut = JSON.stringify(e); assert.ok(!brut.includes('Secret Un') && !brut.includes('"A1"') && !('lots' in e.etat) && !('formule' in e.etat)); assert.equal(e.etat.lot.solde, -90000); assert.equal(e.etat.paiements.length, 0); assert.deepEqual([e.etat.aJour, e.etat.lotsN, e.etat.caisse], [1, 2, 150000]);
  for (const act of ['paiement', 'infos', 'inviter', 'supprimer', 'annuler', 'cle']) assert.equal((await poste(C, { a: act }, v)).s, 403); assert.equal((await poste(C + '/photo', null, v, jpg)).s, 403);
  const im = await fetch(U + C + '/photo/' + ph.id, { headers: { Authorization: 'Bearer ' + v } }); assert.deepEqual(new Uint8Array(await im.arrayBuffer()), jpg); assert.equal((await fetch(U + C + '/photo/' + ph.id, { headers: { Authorization: 'Bearer ' + 'b'.repeat(64) } })).status, 404);
  // signalements et votes
  assert.equal((await poste(C, { a: 'signaler', cleEnvoi: cle(), texte: ' ' }, v)).s, 400); let z = await poste(C, { a: 'signaler', cleEnvoi: cle(), texte: 'Fuite' }, v); assert.equal(z.etat.signalements.length, 1); assert.equal((await syn({ a: 'signaler', texte: 'x' })).s, 403);
  r = await syn({ a: 'suivre', id: z.etat.signalements[0].id, etat: 'encours', reponse: 'Jeudi' }); assert.equal(r.etat.signalements[0].lot, l2.id); assert.equal((await syn({ a: 'suivre', id: 1, etat: 'toString' })).s, 400); const v1 = (await syn({ a: 'inviter', lot: l1.id })).jeton; assert.equal((await poste(C, { a: 'etat' }, v1)).etat.signalements.length, 0, 'signalement privé');
  assert.equal((await syn({ a: 'sondage', question: 'Q', choix: ['Pour', 'pour'] })).s, 400); r = await syn({ a: 'sondage', question: 'Façade ?', choix: ['Pour', 'Contre'] }); const q = r.etat.sondages[0].id; assert.equal((await poste(C, { a: 'sondage' }, v)).s, 403);
  z = await poste(C, { a: 'etat' }, v1); assert.equal(z.etat.sondages[0].comptes, null, 'totaux cachés avant de voter'); z = await poste(C, { a: 'voter', id: q, choix: 0, lot: l1.id }, v); assert.deepEqual([z.etat.sondages[0].comptes, z.etat.sondages[0].mien], [[1, 0], 0]); z = await poste(C, { a: 'voter', id: q, choix: 1 }, v); assert.deepEqual(z.etat.sondages[0].comptes, [0, 1], 'une seule voix, modifiable'); for (const choix of [2, -1, '0', 0.5]) assert.equal((await poste(C, { a: 'voter', id: q, choix }, v)).s, 400);
  assert.equal((await syn({ a: 'voter', id: q, lot: l2.id, choix: 0 })).s, 409, 'le syndic ne remplace pas un vote'); r = await syn({ a: 'voter', id: q, lot: l1.id, choix: 0 }); assert.deepEqual([r.etat.sondages[0].comptes, r.etat.sondages[0].syndic], [[1, 1], 1]); assert.ok(!JSON.stringify(r.etat.sondages).includes('"par"')); z = await poste(C, { a: 'voter', id: q, choix: 1 }, v1); assert.deepEqual([z.etat.sondages[0].comptes, z.etat.sondages[0].syndic], [[0, 2], 0], 'le voisin reprend la main'); await syn({ a: 'clore', id: q }); assert.equal((await poste(C, { a: 'voter', id: q, choix: 0 }, v)).s, 409);
  // montant changé : le passé ne bouge pas ; exceptionnel puis annulation groupée ; annulation d'un paiement
  r = await syn({ a: 'lot', lot: l2.id, nom: 'A2', occupant: '', montant: 50000 }); assert.equal(r.etat.lots[1].solde, -90000);
  r = await syn({ a: 'exceptionnel', libelle: 'Façade', montant: 10000 }); assert.deepEqual(r.etat.lots.map((l) => l.solde), [-5000, -100000]); r = await syn({ a: 'annuler', table: 'dus', id: r.etat.dus.find((d) => d.groupe).id, tous: true }); assert.deepEqual(r.etat.lots.map((l) => l.solde), [5000, -90000]);
  r = await syn({ a: 'annuler', table: 'paiements', id: r.etat.paiements[0].id }); assert.equal(r.etat.caisse, 55000); assert.equal(r.etat.paiements.length, 1, 'la ligne reste visible'); assert.equal((await syn({ a: 'annuler', table: 'acces', id: 1 })).s, 400);
  // paiement déclaré : la caisse ne bouge qu'à la confirmation, une seule fois
  const dec = { a: 'declarer', cleEnvoi: cle(), montant: 30000, le: j, mode: 'especes', note: '' }; assert.equal((await syn(dec)).s, 403); await poste(C, dec, v); z = await poste(C, dec, v); assert.equal(z.etat.declarations.length, 1, 'renvoi compté une fois'); assert.equal(z.etat.caisse, 55000); assert.equal((await poste(C, { a: 'etat' }, v1)).etat.declarations.length, 0, 'privé'); for (const x of [{ montant: 0 }, { le: '2099-01-01' }, { mode: 'toString' }]) assert.equal((await poste(C, { ...dec, cleEnvoi: cle(), ...x }, v)).s, 400);
  const di = z.etat.declarations[0].id; assert.equal((await poste(C, { a: 'confirmer', id: di }, v)).s, 403, 'un voisin ne confirme pas'); const cc = await Promise.all([syn({ a: 'confirmer', id: di }), syn({ a: 'confirmer', id: di })]); assert.deepEqual(cc.map((x) => x.s).sort(), [200, 409]); r = await syn({ a: 'etat' }); assert.equal(r.etat.caisse, 85000); assert.equal(r.etat.declarations.length, 0);
  for (let i = 0; i < 3; i++) await poste(C, { ...dec, cleEnvoi: cle() }, v); z = await poste(C, { ...dec, cleEnvoi: cle() }, v); assert.equal(z.s, 409); r = await syn({ a: 'etat' }); for (const x of r.etat.declarations) r = await syn({ a: 'refuser', id: x.id, reponse: 'Rien reçu' }); assert.deepEqual([r.etat.declarations.length, r.etat.caisse], [0, 85000]); assert.equal((await poste(C, { a: 'etat' }, v)).etat.declarations[0].reponse, 'Rien reçu');
  // contacts
  assert.equal((await poste(C, { a: 'contact' }, v)).s, 403); assert.equal((await syn({ a: 'contact', metier: 'X', tel: 'javascript:1' })).s, 400); await syn({ a: 'contact', metier: 'Plombier', nom: '', tel: '+216 00 000 000' }); z = await poste(C, { a: 'etat' }, v); assert.equal(z.etat.contacts[0].metier, 'Plombier'); r = await syn({ a: 'oterContact', id: z.etat.contacts[0].id }); assert.equal(r.etat.contacts.length, 0);
  // liens coupés
  await syn({ a: 'couper', lot: l2.id }); assert.equal((await poste(C, { a: 'etat' }, v)).s, 403); const s2 = (await syn({ a: 'inviter' })).jeton; assert.equal((await poste(C, { a: 'etat' }, s2)).etat.role, 'syndic'); await syn({ a: 'couperSyndics' }); assert.equal((await poste(C, { a: 'etat' }, s2)).s, 403);
  // clé : une par immeuble ; expirée, l'écriture se ferme et la lecture reste
  if (CLE_ADMIN !== 'non') {
    const adm = (o) => poste('/api/admin', o, CLE_ADMIN); assert.equal((await poste('/api/admin', { action: 'lister' }, 'faux')).s, 401); k = (await adm({ action: 'creer', nom: 'Test', fin: '2099-01-01' })).cle; assert.equal((await syn({ a: 'cle', cle: 'FAUX' })).s, 400); assert.equal((await syn({ a: 'cle', cle: k.toLowerCase() })).s, 200); r = await syn({ ...base, lots: 'BCDEFGH'.split('').map((nom) => ({ nom })) }); assert.equal(r.etat.lots.length, 9);
    const n2 = await poste('/api/nouveau', { nom: 'Autre', montant: 0, depart: 0 }); assert.equal((await poste('/api/i/' + n2.id, { a: 'cle', cle: k }, n2.jeton)).s, 400, 'clé déjà prise'); await poste('/api/i/' + n2.id, { a: 'supprimer', nom: 'Autre' }, n2.jeton);
    await adm({ action: 'fin', cle: k, fin: '2020-01-01' }); assert.equal((await syn(p)).s, 402); r = await syn({ a: 'etat' }); assert.ok(r.s === 200 && r.etat.formule.bloque);
  }
  console.log('PASS api');
} catch (e) { console.log('ÉCHEC', e); process.exitCode = 1; } finally {
  if (k) await poste('/api/admin', { action: 'supprimer', cle: k }, CLE_ADMIN);
  assert.equal((await syn({ a: 'supprimer', nom: 'x' })).s, 400); const f = await syn({ a: 'supprimer', nom: 'Test <b>API</b>' }); assert.ok(f.efface, 'immeuble de test non supprimé'); assert.equal((await syn({ a: 'etat' })).s, 404);
}
