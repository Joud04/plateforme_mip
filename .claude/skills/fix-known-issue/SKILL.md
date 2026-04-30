---
name: fix-known-issue
description: Corrige proprement un point précis de la dette technique connue du projet MIP (credentials en dur, JWT secret fallback, bug upload-document, CORS ouvert, f_user_insert hardcodé, etc.). À utiliser quand l'utilisateur dit "corrige le bug X" ou "passe les credentials Gmail en .env" — chaque fix est cadré pour ne pas déborder.
---

# Corriger un point de dette technique MIP

Liste des problèmes connus dans le repo (cf. memory `known_issues.md`). Chaque entrée ci-dessous donne **où, comment, et le scope à ne pas dépasser**.

## Règle générale

- **Ne pas refactorer au-delà du fix demandé.** La dette est connue ; on la résorbe ciblé, pas en bloc.
- Tester le fix : démarrer le backend, tester l'endpoint concerné.
- Commit séparé par fix avec message clair (`fix: passage credentials Gmail en .env`).

---

## 1. Credentials Gmail en dur (`/api/forgot-password`)

**Où** : `backend/server.js` ~ lignes 572-575
**Symptôme** : envoi de mail de reset échoue (placeholders `'ton.email.mip@gmail.com'`).
**Fix** :
- Lire `process.env.GMAIL_USER` et `process.env.GMAIL_APP_PASSWORD`.
- Ajouter les deux dans le `.env` local + `.env.example` sans valeurs réelles.
- Si `GMAIL_USER` absent : log un warning et retourner 500 propre, ne pas crasher.

**Ne pas** : changer le provider mail ni introduire un service tiers (sendgrid, etc.) à cette occasion.

---

## 2. JWT secret fallback hardcodé

**Où** : `backend/server.js`, recherche `MIP_SECRET_KEY`.
**Symptôme** : si `JWT_SECRET` absent, le code utilise `'MIP_SECRET_KEY'` — risque catastrophique en prod.
**Fix** :
- Au démarrage : `if (!process.env.JWT_SECRET) { throw new Error('JWT_SECRET manquant'); }`.
- Supprimer le fallback partout (`jwt.sign(..., process.env.JWT_SECRET, ...)` sans `||`).

**Ne pas** : changer l'algo de signature ni le payload du token.

---

## 3. `f_user_insert` / `f_user_update` hardcodés à `1`

**Où** : tous les `INSERT` et `UPDATE` de `backend/server.js`.
**Symptôme** : impossible de tracer qui a inséré/modifié un enregistrement.
**Fix** :
- Remplacer `f_user_insert = 1` par `f_user_insert = ?` avec `req.user.id` dans les params.
- Idem pour `f_user_update`.

**Ne pas** : changer la structure des tables ; juste les requêtes.

---

## 4. CORS ouvert

**Où** : `backend/server.js`, `app.use(cors())`.
**Fix** :
```js
app.use(cors({
  origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:5173'],
  credentials: true,
}));
```
Ajouter `CORS_ORIGIN` au `.env`.

**Ne pas** : ajouter `helmet`, CSP, ou autres durcissements à cette occasion (faire un fix séparé).

---

## 5. Bug `/api/upload-document` — implant arbitraire

**Où** : `backend/server.js`, route POST `/api/upload-document`. Ligne `vraiImplantId = implants[0].id`.
**Symptôme** : le document est lié au premier implant trouvé, pas à celui choisi par l'utilisateur.
**Fix** :
- Lire l'implant ID depuis `req.body.implant_id` (déjà envoyé par le frontend, à vérifier).
- Vérifier que cet implant appartient bien au patient ET au docteur courant avant d'attacher le document.
- Renvoyer 403 sinon.

Vérifier côté frontend (`AjouterDoc.jsx` ?) que le champ est bien envoyé.

---

## 6. PDF d'upload commités dans le repo

**Où** : `backend/uploads/*.pdf` apparaissent dans `git status`.
**Fix** :
- Ajouter `backend/uploads/*` (sauf `.gitkeep`) au `.gitignore`.
- `git rm --cached backend/uploads/*.pdf` (ne pas supprimer les fichiers locaux).
- Créer `backend/uploads/.gitkeep` vide pour préserver le dossier.

---

## 7. `window.location.href = '/'` après login

**Où** : `frontend/src/pages/Login.jsx`.
**Fix** : remplacer par `navigate('/')` (déjà importé via `useNavigate`).
**Bénéfice** : pas de reload complet, état React préservé.

---

## 8. Validation inputs backend

**Trop large pour un seul fix** — découper :
- Valider email (regex) sur `/api/register` et `/api/forgot-password`
- Valider longueur password sur `/api/register` et `/api/reset-password`
- Limites de taille sur les textareas (anamnèse, notes)

Faire **un fix par endpoint**, pas un méga-PR.

---

## Format de réponse attendu

Quand l'utilisateur demande un fix :
1. Confirmer le point concerné dans la liste.
2. Montrer le diff précis.
3. Pointer le fichier:ligne.
4. Lister les tests manuels à faire.
5. Proposer le message de commit.
