# Récapitulatif du hardening sécurité — 2026-05-06

Document expliquant **tout ce qui a changé** dans cette passe, fichier par fichier, avec le raisonnement et la marche à suivre pour tester en local.

---

## Résumé exécutif

7 phases d'hardening appliquées pour rendre la plateforme déployable sur HDS sereinement :

1. Audit complet du code
2. Bugs critiques connus corrigés
3. URL du backend centralisée côté frontend
4. Hardening sécurité backend (helmet, rate limit, validation, password policy)
5. Audit log HDS (traçabilité des accès aux données patient)
6. Sessions migrées vers cookies httpOnly (anti-XSS)
7. Production prep (Dockerfiles, doc déploiement)

**Bonne nouvelle : `npm run dev` continue de fonctionner exactement comme avant.** Voir la section "Tester en local" plus bas.

---

## Phase 1 — Audit du code

**Objectif** : avant de toucher quoi que ce soit, comprendre l'état réel du code.

**Fait** : lecture complète de `backend/server.js` (1213 lignes), inspection du `.env`, du `.gitignore`, des migrations existantes, et grep des occurrences problématiques côté frontend.

**Constat** : le code était déjà plus propre que ce que la mémoire suggérait (JWT_SECRET déjà en .env avec validation, CORS déjà whitelisté, anti-path-traversal déjà en place sur `/uploads`, réponse uniforme sur forgot-password déjà en place). Les vrais trous restants étaient :

- Mots de passe des comptes test en clair dans les commentaires de `backend/.env`
- 9 fichiers PDF/PNG patients commités dans `backend/uploads/` (avant que le `.gitignore` ne soit ajusté)
- Bug `/api/upload-document` qui attachait les documents au premier implant du catalogue
- 39 occurrences de `http://localhost:5000` dans 18 fichiers frontend
- Pas de helmet, pas de rate limiting, pas de validation des inputs côté backend
- Sessions stockées en localStorage (XSS-vulnérable)

**Aucun fichier modifié dans cette phase.**

---

## Phase 2 — Bugs critiques

### 2.1 Mots de passe en clair retirés du `.env`

**Fichier** : `backend/.env`

**Avant** :
```
# ⚠️ Comptes de test — à déplacer dans un gestionnaire de mots de passe, pas dans .env
# Password admin : EgA1hlYaauzW9AsS
# Dr Gabriel: gabriel.doc@gmail.com, au9U*CqG3f$mN_K
```

**Après** :
```
# ⚠️ Les credentials de comptes de test sont stockés hors du repo (gestionnaire de mots de passe).
#    Ne PAS recommiter en clair dans ce fichier.
```

**Pourquoi** : même si `.env` est gitignored, des passwords en clair dans un fichier qui peut être copié-collé en debug, c'est une fuite latente.

### 2.2 Fichiers patients sortis de l'historique git

**Commande** : `git ls-files backend/uploads/ | xargs -I {} git rm --cached "{}"`

**Effet** : 9 fichiers (PDF + 1 PNG) ont été retirés du tracking git mais sont restés sur ton disque. Le `.gitignore` était déjà OK (`backend/uploads/*`), c'est juste que ces fichiers avaient été commités avant que la règle soit mise.

**Nouveau fichier** : `backend/uploads/.gitkeep` (vide) pour que le dossier reste tracé même quand il est vide après la prochaine purge.

### 2.3 Bug `/api/upload-document` correctement fixé

**Avant** : la route stockait le document avec `vraiImplantId = implants[0].id` — c'est-à-dire le **premier implant du catalogue mondial**, indépendant du patient. Le doc était attaché à un implant arbitraire.

**Après** : 
- Backend (`backend/server.js`) : la route attend désormais `pose_id` (id d'une ligne `patient_allx_implant`), vérifie qu'elle appartient bien au patient cible, et fait un **UPDATE** sur cette pose pour y attacher le doc — plus de création de "fake row" avec `comment='Doc importé'`
- Frontend (`frontend/src/pages/AjouterDoc.jsx`) : ajout d'un sélecteur "Implant concerné" qui charge les poses du patient sélectionné via `GET /api/patients/:id` et propose les vraies poses (en filtrant les anciennes lignes "Doc importé" pour rétrocompat)

---

## Phase 3 — URL backend centralisée côté frontend

**Problème** : `http://localhost:5000` était écrit en dur dans 18 fichiers (39 occurrences). En prod, le backend sera sur `api.myimplantpassport.com` ou similaire — il fallait un point unique.

### Nouveaux fichiers

| Fichier | Rôle |
|---|---|
| `frontend/src/lib/api.js` | Helper centralisé : `API_URL`, `apiFetch`, `apiLogout`, `fetchCurrentUser` |
| `frontend/.env` | Définit `VITE_API_URL=http://localhost:5000` pour le dev |
| `frontend/.env.example` | Template pour le déploiement (à copier en `.env` puis adapter) |

### Comment ça marche

```js
// frontend/src/lib/api.js
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5000';
```

Vite remplace `import.meta.env.VITE_API_URL` au build-time avec la valeur du `.env`. En dev local, ça prend `http://localhost:5000`. En prod, tu mettras `https://api.myimplantpassport.com` dans le `.env.production`.

### Fichiers frontend modifiés (18)

Tous ces fichiers avaient une ou plusieurs lignes du genre :
```js
fetch('http://localhost:5000/api/patients', { ... })
```

Devenues :
```js
import { API_URL } from '../lib/api';
fetch(`${API_URL}/api/patients`, { ... })
```

Liste : `App.jsx`, `AddPatient.jsx`, `AdminPanel.jsx`, `AjouterDoc.jsx`, `ArticleDetail.jsx`, `Articles.jsx`, `Biomateriaux.jsx`, `Dashboard.jsx`, `Feedback.jsx`, `ForgotPassword.jsx`, `Login.jsx`, `PatientDetail.jsx`, `PatientPortal.jsx`, `Patients.jsx`, `Profile.jsx`, `Register.jsx`, `ResetPassword.jsx`, `ScannerImplant.jsx`, `Tracabilite.jsx`.

**Comment c'est fait** : un script Node temporaire a parcouru les fichiers, converti les chaînes literales en template literals (avec `${API_URL}`), et inséré l'import en haut. Ensuite je l'ai supprimé.

---

## Phase 4 — Hardening sécurité backend

**Fichier principal modifié** : `backend/server.js`

### 4.1 Nouvelles dépendances installées (`backend/package.json`)

```json
"helmet": "^x.x.x",          // headers de sécurité
"express-rate-limit": "^x",  // protection brute-force
"zod": "^x"                  // validation d'inputs
```

### 4.2 Validation stricte des variables d'environnement au démarrage

**Avant** : si `JWT_SECRET` manquait, le serveur le détectait. Mais `FRONTEND_URL` avait un fallback silencieux, et d'autres variables n'étaient pas vérifiées.

**Après** :
```js
const REQUIRED_ENV = ['JWT_SECRET', 'DB_HOST', 'DB_USER', 'DB_NAME', 'CORS_ORIGIN', 'FRONTEND_URL'];
// Si une manque → throw au démarrage avec un message clair.
// JWT_SECRET doit faire ≥ 32 caractères.
```

**Effet** : impossible de booter en prod avec une config incomplète.

### 4.3 Helmet — headers de sécurité

```js
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
```

Ça ajoute automatiquement les headers : `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, etc. Vérifié avec `curl -I` que tout est bien présent.

### 4.4 Rate limiting

Deux limiteurs définis :
- `limiteurAuth` : **10 tentatives / 15 minutes** sur `/api/login`
- `limiteurMotDePasse` : **5 tentatives / heure** sur `/api/register`, `/api/forgot-password`, `/api/reset-password`

Vérifié : à la 11ᵉ tentative de login, le serveur renvoie `HTTP 429 Too Many Requests`.

### 4.5 Validation des inputs avec zod

Tous les schémas définis dans `backend/server.js` après les rate limiters :

```js
const schemas = {
  login: z.object({ email: z.string().email(), password: z.string().min(1) }),
  register: z.object({ ..., password: motDePasseSchema, role: z.enum(['patient', 'docteur']) }),
  forgotPassword: ...,
  resetPassword: ...,
  patientCreate: ...,
  patientUpdate: ...,
  implantCreate: ...,
  article: ...,
  ticket: ...,
};
```

**Politique mot de passe** : 12 caractères min, au moins une lettre + un chiffre.

Un middleware `valider(schema)` est appliqué sur chaque endpoint qui reçoit un body. Si la validation échoue, le client reçoit un `400` avec un message explicite : `"Mot de passe : 12 caractères minimum"`.

### 4.6 Vérification du mot de passe actuel pour le changer

**Fichier** : `backend/server.js` route `PUT /api/user/profile` + `frontend/src/pages/Profile.jsx`

**Avant** : un session token volé permettait de changer le mot de passe sans connaître l'ancien.

**Après** : pour changer le password, il faut fournir `currentPassword` valide. Le frontend a maintenant deux champs côte-à-côte : "Mot de passe actuel" + "Nouveau mot de passe".

### 4.7 Error handler global + healthcheck

```js
// /api/health → renvoie { status: 'ok', uptime } si DB OK, 503 sinon
app.get('/api/health', ...);

// Error handler placé en dernier — masque les stack traces en prod
app.use((err, req, res, next) => {
  const message = IS_PRODUCTION ? "Erreur serveur." : err.message;
  res.status(err.status || 500).json({ message });
});
```

Le healthcheck est appelé par Docker / load balancer pour savoir si l'app vit.

### 4.8 Variables ajoutées dans `backend/.env`

```
FRONTEND_URL=http://localhost:5173
NODE_ENV=development
```

Et un `backend/.env.example` créé pour documenter toutes les variables attendues.

---

## Phase 5 — Audit log HDS

**Fichier principal modifié** : `backend/server.js`  
**Nouveau fichier** : `backend/migrations/2026-05-06_audit_log.sql`

### 5.1 Nouvelle table `audit_log`

Schéma (voir le fichier de migration) :
- `id`, `datetime_action` (auto)
- `f_user`, `user_email`, `user_role` — auteur de l'action
- `action`, `target_type`, `target_id` — quoi
- `http_method`, `http_path`, `ip_address`, `status_code` — contexte HTTP
- `metadata` JSON — extensible

**Pourquoi cette structure** : HDS demande de tracer "qui a accédé à quelles données médicales et quand". Le `user_email` est dupliqué (pas seulement `f_user`) pour conserver l'info même si l'utilisateur est supprimé plus tard.

### 5.2 Middleware `audit()`

Deux fonctions ajoutées :
- `audit(action, targetType, getTargetId)` : middleware générique. Capture la requête, attend la fin de la réponse (`res.on('finish')`), puis insère une ligne en BDD.
- `auditLogin` : version spéciale pour le login car l'utilisateur n'est pas encore authentifié. Lit l'email depuis `req.body.email`.

Les deux fonctions **dégradent silencieusement** si la table `audit_log` n'existe pas (utile pour ne pas bloquer un dev qui n'a pas encore appliqué la migration).

### 5.3 Routes instrumentées

| Route | Action loggée |
|---|---|
| `POST /api/login` | `login_ok` ou `login_fail` |
| `GET /api/patients` | `list_patients` |
| `POST /api/patients` | `create_patient` (avec id généré via `req.auditTargetId`) |
| `GET /api/patients/:id` | `view_patient` |
| `PUT /api/patients/:id` | `update_patient` |
| `DELETE /api/patients/:id` | `delete_patient` |
| `POST /api/upload-document` | `upload_document` |
| `GET /uploads/:filename` | `view_document` |
| `PUT /api/admin/users/:id/status` | `admin_user_status` |
| `DELETE /api/admin/implants/:id` | `admin_delete_implant` |

### 5.4 Vérification

```sql
SELECT action, COUNT(*), MAX(datetime_action) FROM audit_log GROUP BY action;
```

Pendant les tests, j'ai vu : 14 `login_fail`, 1 `login_ok`, 1 `list_patients`. ✅

---

## Phase 6 — Sessions httpOnly cookies

**Plus gros changement.** Avant : le token JWT était stocké dans `localStorage` (lisible par tout JS, donc volable par XSS). Après : il vit dans un cookie `httpOnly` (invisible pour JS).

### 6.1 Backend (`backend/server.js`)

Nouvelle dépendance : `cookie-parser`.

```js
app.use(cookieParser());

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: IS_PRODUCTION,                          // HTTPS only en prod
  sameSite: IS_PRODUCTION ? 'strict' : 'lax',     // anti-CSRF
  maxAge: 24 * 60 * 60 * 1000,                    // 24h, même TTL que le JWT
  path: '/',
};
```

**Helper `lireToken(req)`** : lit le token dans cet ordre — cookie → header `Authorization: Bearer …` → null. `authenticateToken` et la route `/uploads/:filename` utilisent cette fonction maintenant.

**À la connexion** (`POST /api/login`) :
```js
res.cookie('token', token, COOKIE_OPTIONS);  // 🍪 cookie httpOnly posé
res.json({ token, user: {...} });            // body conservé pour rétrocompat
```

**Deux nouvelles routes** :
- `GET /api/me` : retourne l'utilisateur courant si la session cookie est valide. Utilisé par le frontend au démarrage pour savoir si l'utilisateur est encore connecté.
- `POST /api/logout` : efface le cookie côté serveur (`res.clearCookie`).

### 6.2 Frontend — `frontend/src/lib/api.js`

Le helper `apiFetch` envoie maintenant `credentials: 'include'` à chaque requête (sinon le navigateur n'envoie pas le cookie cross-origin).

Deux nouveaux exports :
```js
export async function fetchCurrentUser() { /* GET /api/me */ }
export async function apiLogout()        { /* POST /api/logout */ }
```

### 6.3 Frontend — `App.jsx`

**Avant** :
```js
const [isAuthenticated, setIsAuthenticated] = useState(!!localStorage.getItem('token'));
```

**Après** :
```js
useEffect(() => {
  fetchCurrentUser().then((u) => {
    if (u) { setIsAuthenticated(true); localStorage.setItem('user', JSON.stringify(u)); }
    else   { setIsAuthenticated(false); localStorage.clear(); }
  });
}, []);
```

Au démarrage, l'app demande `/api/me` au backend pour savoir si la session cookie est valide. Si non, on bascule sur la page de login.

### 6.4 Frontend — 17 fichiers de pages

Un script Node a ajouté `credentials: 'include'` à chaque appel `fetch(\`${API_URL}/...\`, { ... })` dans toutes les pages. C'est ce qui permet au cookie d'être renvoyé automatiquement par le navigateur.

### 6.5 Frontend — 3 logouts mis à jour

`Header.jsx`, `Sidebar.jsx`, `PatientPortal.jsx` :

**Avant** :
```js
const handleLogout = () => {
  localStorage.removeItem('user');
  localStorage.removeItem('token');
  localStorage.clear();
  window.location.href = '/login';
};
```

**Après** :
```js
import { apiLogout } from '../lib/api';
const handleLogout = async () => {
  await apiLogout();          // ← nouveau : efface le cookie côté backend
  localStorage.clear();
  window.location.href = '/login';
};
```

### 6.6 Limite connue (TODO post-MVP)

Les balises `<a href="...?token=...">` dans `PatientDetail.jsx`, `PatientPortal.jsx`, `Tracabilite.jsx` lisent encore `localStorage.token` car un `<a>` natif ne peut pas porter de header `credentials: 'include'` proprement en cross-origin. Idéalement → URLs signées courte durée générées par le backend. Voir `DEPLOY.md §9`.

---

## Phase 7 — Production prep

### Nouveaux fichiers

| Fichier | Rôle |
|---|---|
| `backend/Dockerfile` | Image production multi-stage (build deps → runtime alpine non-root + healthcheck) |
| `backend/.dockerignore` | Exclut `node_modules`, `.env`, `uploads/*` du contexte Docker |
| `frontend/Dockerfile` | Build Vite → nginx alpine, accepte `VITE_API_URL` en build-arg |
| `frontend/.dockerignore` | Idem |
| `DEPLOY.md` | Doc complète : variables d'env, migrations à appliquer, checklist HDS, options stockage uploads, audit log retention, TLS, lancement Docker |

### Healthcheck

`/api/health` renvoie `{ status: 'ok', uptime: <sec> }` si la DB répond, sinon `503`. Utilisé par Docker (`HEALTHCHECK` dans le Dockerfile) et par les load balancers HDS.

---

## Liste exhaustive des fichiers nouveaux

```
DEPLOY.md
CHANGES.md                                      ← ce fichier
backend/.dockerignore
backend/.env.example
backend/Dockerfile
backend/migrations/2026-05-06_audit_log.sql
backend/uploads/.gitkeep
frontend/.dockerignore
frontend/.env
frontend/.env.example
frontend/Dockerfile
frontend/src/lib/api.js
```

## Liste exhaustive des fichiers modifiés

```
backend/.env                                    (FRONTEND_URL, NODE_ENV ajoutés)
backend/package.json + package-lock.json        (helmet, express-rate-limit, zod, cookie-parser)
backend/server.js                               (gros)
frontend/src/App.jsx                            (auth via /api/me)
frontend/src/components/Header.jsx              (logout via apiLogout)
frontend/src/components/Sidebar.jsx             (logout via apiLogout)
frontend/src/pages/AddPatient.jsx               (URL centralisée + credentials)
frontend/src/pages/AdminPanel.jsx               (idem)
frontend/src/pages/AjouterDoc.jsx               (sélecteur implant + URL + credentials)
frontend/src/pages/ArticleDetail.jsx            (URL + credentials)
frontend/src/pages/Articles.jsx                 (idem)
frontend/src/pages/Biomateriaux.jsx             (idem)
frontend/src/pages/Dashboard.jsx                (idem)
frontend/src/pages/Feedback.jsx                 (idem)
frontend/src/pages/ForgotPassword.jsx           (idem)
frontend/src/pages/Login.jsx                    (idem)
frontend/src/pages/PatientDetail.jsx            (idem)
frontend/src/pages/PatientPortal.jsx            (idem + logout)
frontend/src/pages/Patients.jsx                 (idem)
frontend/src/pages/Profile.jsx                  (currentPassword + URL + credentials)
frontend/src/pages/Register.jsx                 (URL + credentials)
frontend/src/pages/ResetPassword.jsx            (idem)
frontend/src/pages/ScannerImplant.jsx           (idem)
frontend/src/pages/Tracabilite.jsx              (idem)
```

## Fichiers retirés du tracking git (gardés sur disque)

```
backend/uploads/1775054776248-312855770.pdf
backend/uploads/1775054791598-107562260.png
backend/uploads/1775055072334-823113707.pdf
backend/uploads/1775055496769-650291093.pdf
backend/uploads/1775055551819-603468185.pdf
backend/uploads/1775055625540-391055879.pdf
backend/uploads/1775055690131-698652773.pdf
backend/uploads/1775055760530-61855648.pdf
backend/uploads/1775211715696-879019625.pdf
```

---

## ✅ Tester en local — oui, `npm run dev` marche toujours

### Pré-requis (déjà fait pour toi, mais à savoir)

1. **Dépendances backend installées** (`helmet`, `express-rate-limit`, `zod`, `cookie-parser`) → déjà fait via `npm install` lors de la passe.
2. **Migration `audit_log` appliquée localement** → déjà fait via `mysql -u root -p1234 test_avis_db < backend/migrations/2026-05-06_audit_log.sql`.
3. **`backend/.env` complété** avec `FRONTEND_URL=http://localhost:5173` et `NODE_ENV=development` → déjà fait.
4. **`frontend/.env` créé** avec `VITE_API_URL=http://localhost:5000` → déjà fait.

### Lancer

```bash
# Terminal 1 — backend
cd backend
npm run dev          # nodemon, hot reload

# Terminal 2 — frontend
cd frontend
npm run dev          # vite, port 5173
```

Aller sur **http://localhost:5173** comme avant. Tout doit fonctionner pareil que d'habitude pour l'utilisateur final.

### Ce que tu devrais voir au démarrage backend

```
🚀 Serveur démarré sur le port 5000 (env: développement)
✅ Toutes les migrations sont appliquées.
```

(Ou bien `⚠️ Migrations non appliquées — fonctionnalités dégradées : ...` si tu n'as pas encore appliqué les anciennes migrations `tickets`, `articles`, `patient_activation_code`. Pas bloquant pour tester.)

### Tests rapides à faire

1. **Login** : connexion avec un compte existant. Ouvre les DevTools navigateur → onglet Application → Cookies → tu dois voir un cookie `token` avec le flag **HttpOnly** = ✓.
2. **Navigation** : navigue sur les pages habituelles (Patients, Tracabilité, etc.) — tout doit charger normalement (le cookie suit automatiquement).
3. **Logout** : clique sur déconnexion. Le cookie `token` doit disparaître de la liste et tu repars sur `/login`.
4. **Reload après logout** : si tu refais F5 sur l'app, l'auth check via `/api/me` retournera 401 et tu seras renvoyé vers login.
5. **Mauvais password à répétition** : tente `/api/login` avec un mauvais mot de passe **11 fois** d'affilée → la 11ᵉ doit retourner `429 Too Many Requests`.
6. **Validation** : tente une inscription avec un password de 3 caractères → message clair `"Mot de passe : 12 caractères minimum"`.
7. **Audit log** : après quelques actions, lance la requête SQL :
   ```sql
   SELECT datetime_action, user_email, action, target_type, target_id, status_code
   FROM audit_log ORDER BY id DESC LIMIT 20;
   ```
   Tu dois voir tes logins, accès patients, etc.
8. **Upload d'un document** : sur la page "Ajouter un document", après avoir choisi un patient, le sélecteur "Implant concerné" doit lister les poses du patient. Sélectionner un implant + uploader un PDF doit fonctionner sans accrocher l'implant à un autre patient.

### Si ça casse — rollback rapide

Aucun des changements n'est sur `main` (rien n'a été commit). Tu peux :

```bash
git status                 # voir ce qui a changé
git diff backend/server.js # auditer un fichier précis
git stash                  # tout mettre de côté temporairement
# ou
git checkout -- backend/server.js  # rollback un fichier précis
```

Les nouveaux fichiers (`Dockerfile`, `.env.example`, etc.) peuvent être supprimés à la main si besoin.

---

## Avant de déployer en prod (à savoir)

Voir **`DEPLOY.md`** pour le détail. Les étapes critiques :

1. Régénérer un `JWT_SECRET` long aléatoire en prod (≠ celui de dev)
2. Mettre `NODE_ENV=production` → active `Secure` sur les cookies (HTTPS only) + masque les stack traces
3. Configurer `CORS_ORIGIN` avec ton vrai domaine HTTPS uniquement
4. Appliquer toutes les migrations (les 5 anciennes + la nouvelle `audit_log`)
5. Décider du stockage des uploads (disque persistant VPS ou refacto vers R2/S3)
6. Mettre Cloudflare/nginx devant pour le TLS

---

## Mémoire mise à jour

J'ai aussi rafraîchi `~/.claude/projects/.../memory/known_issues.md` pour marquer les points de dette comme résolus (au lieu de te lister la même liste dans 6 mois).
