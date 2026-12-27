// Immeuble inventé, pour essayer sans rien créer. Même forme que la réponse du serveur.
import { aujourdhui, moisSuivant, nomMois, solde, caisse } from './regles.js';
export function exemple(role) {
  const j = aujourdhui(), mois = []; let m = `${Number(j.slice(0, 4)) - 1}-${j.slice(5, 7)}`; while (mois.length < 5) { m = moisSuivant(m); if (m > (() => { const [a, n] = j.split('-').map(Number), t = a * 12 + n - 1 - 5; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; })()) mois.push(m); }
  const lots = ['Mme Trabelsi', 'M. Ben Ali', 'Famille Gharbi', 'Mme Jaziri', 'M. Mansour', 'Famille Ayari', 'Mme Chebbi', 'M. Hamdi'].map((occupant, i) => ({ id: i + 1, nom: 'ABCD'[Math.floor(i / 2)] + (i % 2 + 1), occupant, montant: 30000, prochain: '', retire: null, acces: i < 5 ? 1 : 0 }));
  const dus = [], paiements = []; let id = 0;
  for (const x of mois) for (const l of lots) { dus.unshift({ id: ++id, lot: l.id, libelle: 'Cotisation ' + nomMois(x), montant: 30000, le: x + '-01' }); if (!(l.id === 4 && x >= mois[3]) && !(l.id === 7 && x >= mois[2])) paiements.unshift({ id, lot: l.id, montant: 30000, le: x + (x === j.slice(0, 7) ? '-01' : '-05'), mode: l.id % 2 ? 'especes' : 'virement', note: '' }); }
  const depenses = [[4, 'Ménage de l’escalier', 'menage', 120000], [4, 'Facture STEG', 'electricite', 48350], [3, 'Réparation de la porte d’entrée', 'reparation', 185000], [3, 'Ménage de l’escalier', 'menage', 120000], [2, 'Eau des parties communes', 'eau', 36200], [1, 'Entretien de l’ascenseur', 'ascenseur', 210000]].map(([k, libelle, categorie, montant], i) => ({ id: 6 - i, libelle, categorie, montant, le: mois[k] + '-01' }));
  const s = (n) => solde(dus.filter((x) => x.lot === n), paiements.filter((x) => x.lot === n)), recus = {}; for (const p of paiements) recus[p.le.slice(0, 4)] = (recus[p.le.slice(0, 4)] || 0) + p.montant;
  lots.forEach((l) => { l.solde = s(l.id); });
  const c = { role, nom: 'Résidence Yasmine', depart: 400000, caisse: caisse(400000, paiements, depenses), lotsN: 8, aJour: lots.filter((l) => l.solde >= 0).length, depenses, annonces: [{ id: 2, le: j, texte: 'Assemblée générale samedi à 17 h, dans le hall. Ordre du jour : peinture de la façade.' }, { id: 1, le: mois[3] + '-01', texte: 'L’ascenseur sera arrêté mardi matin pour l’entretien.' }], recus };
  return role === 'voisin' ? { ...c, lot: lots[3], dus: dus.filter((x) => x.lot === 4), paiements: paiements.filter((x) => x.lot === 4) } : { ...c, montant: 30000, lots, dus, paiements, syndics: 1, formule: { fin: '', cle: '', gratuits: 6, max: 200, bloque: false } };
}
