# My Implant Passport (MIP)

Plateforme web de **traçabilité d'implants dentaires**. Le docteur enregistre les implants posés sur ses patients (lots, dates, péremption, documents PDF), le patient consulte son dossier, l'admin gère le catalogue et les utilisateurs.

## Stack

- **Backend** : Node.js + Express 5, MySQL (`mysql2/promise`), JWT, bcrypt, multer (uploads), nodemailer (reset password). Monolithe `backend/server.js`. Port **5000**.
- **Frontend** : React 19 + Vite 8 + react-router-dom 7. Pas de framework UI — styles inline + CSS. Port **5173**.
- **BDD** : MySQL. Tables principales : `users`, `doctors`, `patients`, `implants`, `implant_family`, `implant_allx_stock`, `patient_allx_doctor`, `patient_allx_implant`.

## Commandes

```bash
# Backend
cd backend && npm install
npm start          # node server.js
npm run dev        # nodemon (hot reload)

# Frontend
cd frontend && npm install
npm run dev        # vite, port 5173
npm run build      # build prod
npm run lint       # eslint
npm run preview    # serveur statique du build
```

## Architecture

- **`backend/server.js`** : tous les endpoints REST, middleware `authenticateToken` (JWT), uploads dans `backend/uploads/`.
- **`frontend/src/pages/*`** : une page = une route (`Dashboard`, `Patients`, `PatientDetail`, `GestionStock` (ex-`Biomateriaux`, route `/gestion-stock`), `ScannerImplant`, `Tracabilite`, `AjouterDoc`, `PatientPortal`, `Profile`, `Settings`, `AdminPanel`, `Login`, `Register`, `ForgotPassword`, `ResetPassword`).
- **`frontend/src/components/*`** : `Header`, `Sidebar`, `CmdK`, `Icon`, `primitives`.

## Rôles & authentification

Le rôle est déterminé par les colonnes de `users` :

| Rôle    | Condition                                  | Accès                                            |
|---------|--------------------------------------------|--------------------------------------------------|
| Docteur | `f_sysdoctor` non-null                     | Ses patients liés via `patient_allx_doctor`      |
| Patient | `f_syspatient` non-null                    | Uniquement `PatientPortal`, son propre dossier   |
| Admin   | ni `f_sysdoctor` ni `f_syspatient`         | Tous les patients + `/admin` (catalogue implants) |

Le JWT contient `{ id, email, f_sysdoctor, f_syspatient }`. Côté frontend : stocké dans `localStorage` (`token` + `user`). Côté backend : lu depuis `req.user` après le middleware `authenticateToken`.

## Conventions

- **Langue** : commentaires, noms de variables, messages d'erreur **en français**.
- **SQL** : toujours paramétré (`?`), jamais de concaténation.
- **Rôle** : toujours filtrer côté backend depuis `req.user.f_sysdoctor` / `req.user.f_syspatient`. Ne jamais faire confiance à un header envoyé par le client.
- **Emojis dans les commentaires backend** : `🛡️`, `🔒`, `🌟` marquent les zones sécurité — garder cette convention si tu en ajoutes.

## Pièges connus (dette technique)

À connaître **avant** d'éditer (cf. memory `known_issues.md`) :

1. Credentials Gmail en dur dans `/api/forgot-password` (placeholders qui ne marchent pas).
2. `JWT_SECRET` a un fallback `'MIP_SECRET_KEY'` codé en dur.
3. `f_user_insert` / `f_user_update` hardcodés à `1` partout — devrait être `req.user.id`.
4. `app.use(cors())` sans whitelist.
5. **Bug fonctionnel** `/api/upload-document` : utilise `vraiImplantId = implants[0].id` au lieu de l'implant choisi.
6. PDF d'upload commités dans `backend/uploads/` — le `.gitignore` doit être ajusté.
7. `window.location.href = '/'` après login (recharge complète) au lieu de `navigate('/')`.
8. Validation backend des inputs quasi inexistante.

## À ne pas faire

- Ne pas refactorer spontanément des zones non demandées : la dette technique est connue, on la corrige seulement quand on touche à la zone concernée.
- Ne pas committer les fichiers de `backend/uploads/`.
- Ne pas dupliquer la logique de filtrage rôle côté frontend en se reposant uniquement dessus — le backend doit toujours re-filtrer.
- Ne pas casser la convention française (commentaires/variables) en introduisant du code en anglais.

## Outillage Claude Code

- Skills custom dans `.claude/skills/` : `add-route`, `audit-security`, `db-migration`, `fix-known-issue`.
- MCP MySQL configuré dans `.mcp.json` (lecture directe de la BDD).
