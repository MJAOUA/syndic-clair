const $ = (s) => document.querySelector(s), esc = (t) => String(t ?? '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
async function api(o) { const r = await fetch('api/admin', { method: 'POST', headers: { Authorization: 'Bearer ' + $('#cle').value }, body: JSON.stringify(o) }), j = await r.json(); if (!r.ok) throw new Error(j.erreur); return j; }
const essayer = (f) => async (e) => { if (e.type === 'submit') e.preventDefault(); try { await f(e); } catch (x) { $('#msg').textContent = 'Échec : ' + x.message; } };
async function lister() {
  const r = await api({ action: 'lister' });
  $('#liste').innerHTML = `<p class="note">Immeubles créés : <b>${r.immeubles}</b></p>` + r.cles.map((c) => `<form class="note pile" data-cle="${esc(c.cle)}"><b>${esc(c.nom)}</b><code>${esc(c.cle)}</code><p>${c.utilisee ? 'Utilisée par un immeuble' : 'Pas encore utilisée'}</p><label>Valable jusqu’au<input type="date" value="${esc(c.fin)}" required></label><button>Changer la date</button><button type="button" class="danger" data-sup>Supprimer</button></form>`).join('');
}
$('#voir').onclick = essayer(lister);
$('#f').onsubmit = essayer(async () => { const r = await api({ action: 'creer', nom: $('#nom').value, fin: $('#fin').value }); $('#msg').textContent = 'Clé créée : ' + r.cle; await lister(); });
$('#liste').addEventListener('submit', essayer(async (e) => { await api({ action: 'fin', cle: e.target.dataset.cle, fin: e.target.querySelector('input').value }); $('#msg').textContent = 'Date changée.'; await lister(); }));
$('#liste').addEventListener('click', essayer(async (e) => { const f = e.target.closest('[data-sup]')?.closest('form'); if (!f || !confirm('Supprimer cette clé ? L’immeuble repassera en formule gratuite.')) return; await api({ action: 'supprimer', cle: f.dataset.cle }); $('#msg').textContent = 'Clé supprimée.'; await lister(); }));
