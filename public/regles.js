// Règles de l'argent. Tous les montants sont en millimes (1 DT = 1000), jamais en décimales.
export const CATEGORIES = { menage: ['🧹', 'Ménage'], electricite: ['💡', 'Électricité'], eau: ['🚰', 'Eau'], ascenseur: ['🛗', 'Ascenseur'], gardien: ['🔑', 'Gardien'], reparation: ['🔧', 'Réparation'], autre: ['📌', 'Autre'] };
export const MODES = { especes: 'Espèces', virement: 'Virement', cheque: 'Chèque', autre: 'Autre' };
export const SUIVI = { recu: '📨 Reçu', encours: '🔧 En cours', regle: '✅ Réglé' };
export const MAX = 1e9; // un million de dinars
export function lireMontant(t) {
  const s = String(t ?? '').replace(/[\s\u202f\u00a0]/g, '').replace(',', '.'); if (!/^\d{1,7}(\.\d{1,3})?$/.test(s)) return null;
  const [d, m = ''] = s.split('.'); return Number(d) * 1000 + Number(m.padEnd(3, '0'));
}
export function dt(m) {
  const a = Math.abs(m), r = a % 1000, d = String(Math.floor(a / 1000)).replace(/\B(?=(\d{3})+$)/g, '\u202f');
  return `${m < 0 ? '−' : ''}${d}${r ? ',' + String(r).padStart(3, '0') : ''}\u00a0DT`;
}
export const moisValide = (m) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
export function dateValide(d) { if (!/^20\d{2}-\d{2}-\d{2}$/.test(d)) return false; const x = new Date(d + 'T00:00:00Z'); return !Number.isNaN(+x) && x.toISOString().slice(0, 10) === d; }
export const aujourdhui = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const moisSuivant = (m) => { const [a, n] = m.split('-').map(Number); return n === 12 ? `${a + 1}-01` : `${a}-${String(n + 1).padStart(2, '0')}`; };
// Mois à facturer, du premier non facturé jusqu'au mois en cours inclus
export function moisDus(prochain, courant) { const l = []; for (let m = prochain; m <= courant && l.length < 600; m = moisSuivant(m)) l.push(m); return l; }
const NOMS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const nomMois = (m) => `${NOMS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const joli = (d) => d.split('-').reverse().join('/');
const somme = (l) => l.reduce((s, x) => s + (x.annule ? 0 : x.montant), 0);
// Solde d'un appartement : positif = avance, négatif = doit de l'argent
export const solde = (dus, paiements) => somme(paiements) - somme(dus);
export const caisse = (depart, paiements, depenses) => depart + somme(paiements) - somme(depenses);
export function bilan(annee, depart, paiements, depenses) {
  const vifs = (l) => l.filter((x) => !x.annule), avant = (l) => vifs(l).filter((x) => x.le < annee + '-01-01'), dans = (l) => vifs(l).filter((x) => x.le.startsWith(annee));
  const ouverture = caisse(depart, avant(paiements), avant(depenses)), recu = somme(dans(paiements)), parCat = {};
  for (const d of dans(depenses)) parCat[d.categorie] = (parCat[d.categorie] || 0) + d.montant;
  const depense = somme(dans(depenses)); return { ouverture, recu, depense, parCat, cloture: ouverture + recu - depense };
}
// Dépense moyenne des derniers mois complets (6 au plus) ; null s'il y a moins de 2 mois d'historique
export function prevision(depenses, enCaisse, jour) {
  const vifs = depenses.filter((x) => !x.annule), courant = jour.slice(0, 7), premier = vifs.map((x) => x.le.slice(0, 7)).sort()[0]; if (!premier) return null;
  const mois = moisDus(premier, courant).slice(0, -1).slice(-6); if (mois.length < 2) return null;
  const moyenne = Math.round(somme(vifs.filter((x) => mois.includes(x.le.slice(0, 7)))) / mois.length); return moyenne ? { moyenne, sur: mois.length, tient: Math.max(0, Math.floor(enCaisse / moyenne)) } : null;
}
// Message pour le groupe de l'immeuble : jamais de nom ni d'appartement
export function pointDuMois(langue, { immeuble, mois, caisse: c, aJour, lotsN, depenses }) {
  const vifs = depenses.filter((x) => !x.annule && x.le.startsWith(mois)), ar = langue === 'ar', m = (x) => ar ? dt(x).replace('DT', 'دينار') : dt(x), l = vifs.slice(0, 5).map((x) => `- ${x.libelle} : ${m(x.montant)}`); if (vifs.length > 5) l.push(ar ? `- مصاريف أخرى : ${m(somme(vifs.slice(5)))}` : `- Autres dépenses : ${m(somme(vifs.slice(5)))}`);
  return (ar ? [`${immeuble}، ${mois.slice(5)}/${mois.slice(0, 4)}`, `في الصندوق : ${m(c)}`, `الشقق التي سدّدت : ${aJour} من ${lotsN}`, l.length ? `مصاريف الشهر : ${m(somme(vifs))}` : 'لا مصاريف هذا الشهر.', ...l, 'شكرا للجميع.']
    : [`${immeuble}, ${nomMois(mois)}`, `En caisse : ${m(c)}`, `Appartements à jour : ${aJour} sur ${lotsN}`, l.length ? `Dépenses du mois : ${m(somme(vifs))}` : 'Aucune dépense ce mois-ci.', ...l, 'Merci à tous.']).join('\n');
}
// Totaux d'un vote : une voix par appartement
export function depouiller(choix, votes) { const c = choix.map(() => 0); for (const v of votes) if (v.choix in c) c[v.choix]++; return c; }
export function rappel(langue, { immeuble, lot, doit }) {
  return langue === 'ar'
    ? `السلام عليكم، تذكير ودّي من نقابة ${immeuble}: المبلغ المتبقّي على الشقة ${lot} هو ${dt(doit).replace('DT', 'دينار')}. شكرا على مساهمتكم في المحافظة على العمارة. إذا دفعتم مؤخّرا، الرجاء تجاهل هذه الرسالة.`
    : `Bonjour, petit rappel du syndic de ${immeuble} : il reste ${dt(doit)} à régler pour l’appartement ${lot}. Merci de votre aide pour l’entretien de l’immeuble. Si vous avez payé récemment, ne tenez pas compte de ce message.`;
}
