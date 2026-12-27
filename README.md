# Syndic Clair
Les comptes de l'immeuble : cotisations, paiements, dépenses avec factures, annonces. Le syndic écrit, chaque voisin consulte avec son lien personnel.

- **Droits :** triés par le serveur (`src/worker.js`). Un voisin ne reçoit jamais les noms ni les soldes des autres.
- **Votes :** une voix par appartement ; le choix de chacun ne sort jamais du serveur. Les votes notés par le syndic sont comptés à part, à la vue de tous.
- **« J'ai payé » :** une déclaration du voisin (3 en attente au plus) ; la caisse ne change que si le syndic confirme.
- **Point du mois :** message sans nom ni appartement (`pointDuMois`). Prévision : moyenne des 6 derniers mois complets, à partir de 2.
- **Contact :** à remplir dans `public/config.js`.
- **Argent :** montants entiers en millimes (`public/regles.js`). Les cotisations sont créées chaque mois à la première ouverture ; changer le montant ne modifie pas le passé. Une ligne annulée reste visible.
- **Données :** un Durable Object par immeuble, non chiffré de bout en bout. Effacé après 400 jours sans visite.
- **Formules :** `LOTS_GRATUITS` (6) dans `wrangler.jsonc` ; au-delà, une clé créée sur `/admin`. Clé expirée = lecture et export seulement.

## Commandes
- `npm run dev` : http://localhost:8796 (admin local : `admin-local`)
- `npm test`, puis avec le serveur lancé `npm run test:api` et `npm run test:navigateur` (parties : `parcours`, `exemple`)
- `node outils/icones.mjs` : refait les PNG depuis `icone.svg`
- Mise en ligne : `npx wrangler secret put ADMIN_KEY`, puis `npm run deploy`
