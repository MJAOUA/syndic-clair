import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../public/regles.js';
test('montants', () => { for (const [t, v] of [['25', 25000], ['25,5', 25500], ['1 250.075', 1250075], ['0', 0], ['-5', null], ['1,2345', null], ['', null], ['12abc', null]]) assert.equal(R.lireMontant(t), v, t); assert.equal(R.dt(1250075), '1\u202f250,075\u00a0DT'); assert.equal(R.dt(-25000), '−25\u00a0DT'); });
test('mois dus, passage d’année', () => { assert.deepEqual(R.moisDus('2026-11', '2027-01'), ['2026-11', '2026-12', '2027-01']); assert.deepEqual(R.moisDus('2027-02', '2027-01'), []); });
test('dates', () => { assert.equal(R.dateValide('2026-02-30'), false); assert.equal(R.dateValide('2028-02-29'), true); assert.equal(R.aujourdhui(new Date('2026-12-31T23:30:00Z')), '2027-01-01'); });
test('soldes : les lignes annulées ne comptent pas', () => { assert.equal(R.solde([{ montant: 30 }, { montant: 5, annule: 'x' }], [{ montant: 20 }, { montant: 9, annule: 'x' }]), -10); assert.equal(R.caisse(100, [{ montant: 50 }], [{ montant: 30 }, { montant: 7, annule: 'x' }]), 120); });
test('bilan annuel', () => { const b = R.bilan('2026', 100, [{ le: '2025-12-31', montant: 10 }, { le: '2026-01-01', montant: 50 }, { le: '2027-01-01', montant: 99 }], [{ le: '2026-05-01', montant: 20, categorie: 'eau' }, { le: '2026-06-01', montant: 5, categorie: 'eau' }]); assert.deepEqual(b, { ouverture: 110, recu: 50, depense: 25, parCat: { eau: 25 }, cloture: 135 }); });
test('rappel', () => { for (const l of ['fr', 'ar']) assert.ok(R.rappel(l, { immeuble: 'Yasmine', lot: 'A1', doit: 25000 }).includes('25')); });
