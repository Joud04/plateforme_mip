# Déploiement MIP — Production HDS

> 📘 **Guide step-by-step pour notre hébergeur Secure4all (Hestia)** : voir [DEPLOY-HDS.md](./DEPLOY-HDS.md).
> Le présent document liste les conventions et la checklist sécurité ; **DEPLOY-HDS.md** te conduit clic-par-clic depuis le panneau Hestia.

Plateforme conçue pour un hébergement HDS (Hébergeur de Données de Santé). Ce document liste ce qu'il faut configurer avant la mise en production.

## 1. Variables d'environnement obligatoires

Côté **backend** (`.env`, jamais commité — voir `backend/.env.example`) :

| Variable | Rôle | Note |
|---|---|---|
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL managé | DB chiffrée au repos côté hébergeur HDS |
| `JWT_SECRET` | Clé de signature JWT | ≥ 32 caractères, généré aléatoirement (`openssl rand -hex 32`). À régénérer si fuite suspectée. |
| `CORS_ORIGIN` | Domaines frontend autorisés | Whitelist stricte, séparés par virgule |
| `FRONTEND_URL` | URL publique du frontend | Sert dans les liens des emails reset |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | SMTP transactionnel | À remplacer par SendGrid/Mailgun/Resend en prod |
| `NODE_ENV` | Environnement | **`production`** en HDS — masque les stack traces |
| `PORT` | Port d'écoute | Par défaut 5000 |

Côté **frontend** (`.env`) :

| Variable | Rôle |
|---|---|
| `VITE_API_URL` | URL publique du backend (ex. `https://api.myimplantpassport.com`) |

## 2. Migrations BDD

À appliquer dans l'ordre, dans `backend/migrations/` :

```bash
mysql -u <user> -p <db> < backend/migrations/2026-04-30_users_is_active.sql
mysql -u <user> -p <db> < backend/migrations/2026-04-30_stock_par_cabinet.sql
mysql -u <user> -p <db> < backend/migrations/2026-04-30_patient_activation_code.sql
mysql -u <user> -p <db> < backend/migrations/2026-04-30_tickets.sql
mysql -u <user> -p <db> < backend/migrations/2026-04-30_articles.sql
mysql -u <user> -p <db> < backend/migrations/2026-05-06_audit_log.sql
```

L'application détecte au démarrage les migrations manquantes et dégrade les fonctionnalités correspondantes (warning dans les logs).

## 3. Sécurité — checklist HDS

| Point | Statut | Comment vérifier |
|---|---|---|
| Helmet activé | ✅ | `curl -I https://api/.../api/health` doit montrer CSP, HSTS, X-Frame-Options |
| CORS whitelist | ✅ | `CORS_ORIGIN` ne contient que les domaines de production |
| JWT fort | ✅ | Validation au démarrage : ≥ 32 chars |
| Sessions httpOnly cookies | ✅ | Set-Cookie avec `HttpOnly; Secure; SameSite=Strict` (Strict en prod) |
| Rate limiting | ✅ | Login (10/15min), reset password (5/h) |
| Validation inputs (zod) | ✅ | Schémas sur login, register, patient, article, ticket |
| Politique mot de passe | ✅ | 12+ chars, lettre + chiffre, vérif old password sur changement |
| Audit log HDS | ✅ | Table `audit_log` avec login/access/modification |
| Stack traces masquées prod | ✅ | `NODE_ENV=production` |
| Uploads protégés JWT | ✅ | `/uploads/:filename` requiert un token |
| `.env` jamais commité | ✅ | Vérifier avec `git ls-files | grep -i env` |

## 4. Stockage des documents (uploads)

⚠️ Le code stocke actuellement les PDF dans `backend/uploads/` (filesystem local). En PaaS (Railway, Render, Fly), le disque est éphémère.

Options pour la prod HDS :
- **VPS dédié HDS** : disque persistant, backups planifiés.
- **Cloudflare R2 / S3 compatibles HDS** : externalisation. Nécessite refactoring de la route d'upload (multer-s3) — non implémenté.

## 5. Audit log — conservation

La table `audit_log` croît avec l'activité. Politique de rétention recommandée pour HDS :
- **3 ans minimum** pour les accès aux données de santé
- Ne pas autoriser UPDATE/DELETE sur cette table au niveau MySQL (immutabilité). Restreindre les grants au compte applicatif.
- Archivage périodique vers stockage froid (S3 Glacier équivalent) selon la politique de l'hébergeur.

## 6. Reverse proxy / TLS

Backend Express ne sert pas TLS lui-même. Devant lui :
- **Cloudflare** (DNS + TLS termination + WAF) → backend en HTTPS via tunnel ou IP whitelisting
- ou **nginx/Caddy** sur le VPS, avec Let's Encrypt

Tester `Strict-Transport-Security` est bien renvoyé en prod.

## 7. Build & lancement local

```bash
# Backend
cd backend
npm install
npm start  # ou: npm run dev (nodemon)

# Frontend
cd frontend
npm install
npm run dev      # serveur Vite, port 5173
npm run build    # bundle prod -> dist/
```

## 8. Build & lancement Docker

```bash
# Backend
docker build -t mip-backend ./backend
docker run --env-file backend/.env -p 5000:5000 mip-backend

# Frontend (build avec l'URL backend cible en arg)
docker build --build-arg VITE_API_URL=https://api.myimplantpassport.com -t mip-frontend ./frontend
docker run -p 8080:80 mip-frontend
```

## 9. Limites connues / TODO post-MVP

- Téléchargement document via `<a href ?token=...>` lit `localStorage.token` côté JS. Idéalement à remplacer par des **URLs signées courte durée** générées par le backend (le token JWT 24h ne devrait pas voyager dans une URL). Voir `frontend/src/pages/PatientDetail.jsx`, `PatientPortal.jsx`, `Tracabilite.jsx`.
- Bundle frontend : 1.3 Mo non gzippé — split via dynamic imports si performance critique.
- Pas de CI/CD configurée.
- Pas de monitoring (Sentry, Datadog) configuré.
- Pas de cron de purge automatique des `audit_log` au-delà de la rétention.
