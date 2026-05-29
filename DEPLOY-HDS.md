# Déploiement MIP sur Secure4all (Hestia Control Panel)

Ce guide te conduit pas-à-pas pour déployer la plateforme MIP sur ton serveur HDS **Secure4all**.

**Pré-requis :**
- Compte Hestia : `mip-s4a-user` (panneau https://mip.gestion.clt.secure4all.tech/)
- Domaine : `www.myimplantpassport.eu` (IP `212.106.125.61`)
- Accès SSH activé sur le serveur
- Node.js 24 + npm sur ta machine locale (pour build le frontend)
- Un client SFTP (FileZilla, WinSCP) OU `scp` en ligne de commande

**Vue d'ensemble :**

```
              Internet (HTTPS via Let's Encrypt)
                        │
                ┌───────▼────────┐
                │  Apache (Hestia)│
                │   port 443/80  │
                └────────┬────────┘
                         │
        ┌────────────────┼─────────────────┐
        │                │                 │
        ▼ /              ▼ /api            ▼ /uploads
  ┌──────────┐    ┌────────────┐     (proxy aussi)
  │ Frontend │    │  Node.js   │
  │  (dist/) │    │  port 5000 │
  │  static  │    │  via pm2   │
  └──────────┘    └─────┬──────┘
                        │
                  ┌─────▼──────┐
                  │   MySQL    │
                  │ localhost  │
                  └────────────┘
```

---

## Étape 0 — Activer SSH (si pas déjà fait)

Dans Hestia → ton user → "Modifier" → champ "Coquille SSH" → choisir `bash` → Enregistrer.

Récupère l'IP/port SSH dans Hestia (par défaut `212.106.125.61:22`).

```bash
ssh mip-s4a-user@212.106.125.61
```

Vérifie la version de Node :
```bash
node -v   # doit être ≥ 18, idéalement 20 ou 24
```

Si Node n'est pas installé ou trop vieux, demande à Secure4all de l'installer, ou installe NVM en user :
```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
exec $SHELL
nvm install 24
```

Installe `pm2` globalement (gestionnaire de process Node) :
```bash
npm install -g pm2
```

---

## Étape 1 — Créer la BDD prod

1. Dans Hestia → onglet **BDD** → bouton **+ Ajouter une base de données**.
2. Renseigne :
   - **Nom de la base** : `prod` (sera préfixé → `mip-s4a-user_prod`)
   - **Utilisateur** : `prod` (sera préfixé → `mip-s4a-user_prod`)
   - **Mot de passe** : génère un mot de passe fort (clic icône baguette)
   - **Hôte** : `localhost`
   - **Encodage** : `UTF8MB4`
3. Clique sur **Ajouter**.
4. **Note de côté** les credentials générés — tu les mettras dans `.env`.

---

## Étape 2 — Importer le schéma de la BDD

1. Dans Hestia → BDD → clique sur le bouton **phpMyAdmin**.
2. Connexion : utilisateur `mip-s4a-user_prod`, mot de passe noté à l'étape 1.
3. Sélectionne la BDD `mip-s4a-user_prod` dans la sidebar.
4. Onglet **Importer**.
5. Choisis le fichier `backend/migrations/000_schema_initial.sql` depuis ton PC.
6. Coche **"Désactiver les vérifications de clés étrangères"**.
7. Clique sur **Importer**.

Tu dois voir : *"L'importation a été exécutée avec succès, 24 requêtes ont été exécutées."*

**Vérification** : tu dois voir toutes les tables (users, doctors, patients, implants, etc.) dans la sidebar. La table `countries` contient déjà 7 lignes (France, Suisse, etc.).

---

## Étape 3 — Cloner le repo sur le serveur

En SSH :
```bash
cd ~
git clone <URL_DU_REPO_MIP> mip
cd mip
```

Si le repo est privé, soit utilise une clé SSH GitHub, soit un token HTTPS. Soit envoie l'archive en SFTP et `unzip mip.zip`.

---

## Étape 4 — Installer les dépendances backend

```bash
cd ~/mip/backend
npm install --omit=dev    # n'installe pas nodemon (dev only)
```

---

## Étape 5 — Créer le fichier `.env` backend

```bash
cd ~/mip/backend
cp .env.example .env
nano .env
```

Renseigne **toutes** les variables :

```bash
# Base de données
DB_HOST=localhost
DB_USER=mip-s4a-user_prod
DB_PASSWORD=<mdp_noté_étape_1>
DB_NAME=mip-s4a-user_prod

# JWT — GÉNÈRE UN SECRET ALÉATOIRE, ne réutilise PAS celui de dev :
# openssl rand -hex 32
JWT_SECRET=<32+ caractères aléatoires>

# CORS — ton domaine de prod
CORS_ORIGIN=https://www.myimplantpassport.eu,https://myimplantpassport.eu

# URL publique frontend
FRONTEND_URL=https://www.myimplantpassport.eu

# SMTP transactionnel
GMAIL_USER=<email_smtp>
GMAIL_APP_PASSWORD=<app_password_gmail>

# Environnement
NODE_ENV=production

# Port (laisse 5000, Apache fera le proxy)
PORT=5000

# Python (pour la vérif OCR) — laisse vide si Tesseract pas installé
PYTHON_BIN=
```

**Sauvegarde** : `Ctrl+O`, `Enter`, `Ctrl+X`.

**Vérifie les permissions** (lisible seulement par toi) :
```bash
chmod 600 ~/mip/backend/.env
```

---

## Étape 6 — Appliquer les migrations (et seed le premier admin)

```bash
cd ~/mip/backend
node scripts/apply-all-migrations.cjs
```

Tu dois voir : `✅ TOUTES les migrations sont appliquées (...)`

Crée le premier compte admin :
```bash
node scripts/create-admin.cjs admin@myimplantpassport.eu admin "<MotDePasseSuperFort2026!>"
```

**Note ce mot de passe** — tu pourras le changer ensuite depuis `/profil`.

> ⚠️ **Important** : depuis le flow d'onboarding paid-first (v2026-05-29), l'inscription
> docteur via la page publique nécessite un mandat SEPA signé. Les admins (compte créé
> ci-dessus, sans `f_sysdoctor`) **ne sont pas concernés** par cette contrainte et accèdent
> normalement via `/login` (URL directe ou triple-clic / `Ctrl+Shift+L` sur le titre de la
> page d'accueil — cf. Étape 11 plus bas).
>
> Si tu veux ajouter un **compte de démo exempté** (équivalent au compte "Gabriel" en dev),
> inscris-le via le wizard `/abonnement/inscription`, puis depuis l'admin
> `/admin/abonnements` → action **"Exempter"** sur son profil.

---

## Étape 7 — Démarrer le backend avec pm2

```bash
cd ~/mip/backend
pm2 start server.js --name mip-backend --time
pm2 save
pm2 startup           # affiche une commande sudo à coller (active le démarrage au boot)
```

Vérifie que ça tourne :
```bash
pm2 status
pm2 logs mip-backend --lines 30
```

Tu dois voir :
```
🚀 Serveur démarré sur le port 5000 (env: production)
✅ Toutes les migrations sont appliquées.
```

Test rapide :
```bash
curl http://localhost:5000/api/health
```

Tu dois recevoir `{"status":"ok",...}`.

---

## Étape 8 — Build & uploader le frontend

**Sur ton PC local** :

```bash
cd frontend
# .env de build — l'API est sur le même domaine via reverse proxy
echo "VITE_API_URL=" > .env.production
npm run build
```

Tu obtiens un dossier `frontend/dist/` (≈ 1.3 Mo) avec :
- `index.html`
- `assets/` (CSS/JS hashés)
- `.htaccess` (config Apache)
- `favicon.svg`, `icons.svg`

**Upload** le contenu de `dist/` vers le webroot Apache du domaine. Avec FileZilla :
- Destination : `/home/mip-s4a-user/web/www.myimplantpassport.eu/public_html/`
- Vide d'abord ce dossier (sauf `.htaccess` s'il existe déjà — ou écrase)
- Upload tout `dist/*` ET `dist/.htaccess` (active "Afficher les fichiers cachés" sinon FileZilla l'oublie).

OU en SSH (si tu as `scp` configuré) :
```bash
scp -r dist/* dist/.htaccess mip-s4a-user@212.106.125.61:/home/mip-s4a-user/web/www.myimplantpassport.eu/public_html/
```

---

## Étape 9 — Configurer le reverse proxy Apache

Le frontend statique est servi par Apache, mais on doit dire à Apache de proxifier `/api/*` vers le backend Node sur `:5000`.

Dans Hestia → WEB → ton domaine `www.myimplantpassport.eu` → **Modifier** → section **Modèles Apache2 (avancé)** → champ **"Apache2 Additional Directives"**.

Colle ce contenu :

```apache
# Reverse proxy vers le backend Node
ProxyPreserveHost On
ProxyRequests Off

ProxyPass /api http://127.0.0.1:5000/api
ProxyPassReverse /api http://127.0.0.1:5000/api

ProxyPass /uploads http://127.0.0.1:5000/uploads
ProxyPassReverse /uploads http://127.0.0.1:5000/uploads

# Headers pour que le backend voie le vrai IP client
RequestHeader set X-Forwarded-Proto "https"
RequestHeader set X-Forwarded-For "%{REMOTE_ADDR}s"
```

Clique sur **Enregistrer**.

**Activer les modules requis** (si pas déjà actifs côté Hestia) — SSH :
```bash
sudo a2enmod proxy proxy_http headers 2>/dev/null || true
sudo systemctl restart apache2
```

Si tu n'as pas `sudo`, demande à Secure4all d'activer `mod_proxy`, `mod_proxy_http`, `mod_headers`. Ces modules sont normalement actifs par défaut sur Hestia.

---

## Étape 10 — Activer SSL (Let's Encrypt)

Dans Hestia → WEB → ton domaine → **Modifier** :
- Coche **Support SSL**
- Coche **Utiliser le certificat Let's Encrypt**
- (Optionnel) Coche **Forcer la redirection HTTPS** — *mais le `.htaccess` le fait déjà, doublon OK*.

Clique sur **Enregistrer**.

Hestia génère le certificat. Attends 30 secondes, puis teste :
```bash
curl -I https://www.myimplantpassport.eu/
```

Tu dois avoir `HTTP/2 200` avec un header `strict-transport-security`.

---

## Étape 11 — Tester la plateforme

> ℹ️ **Important — flow d'accès depuis la v2026-05-29** : la racine `/` n'affiche
> plus le login mais le **catalogue des plans d'abonnement**. La plateforme est
> strictement réservée aux comptes ayant signé un mandat SEPA. Aucun bouton
> « Se connecter » n'est visible publiquement.

Dans ton navigateur :

1. **Page d'accueil (visiteur)** : https://www.myimplantpassport.eu/ → catalogue des 5 plans (Praticien Solo S/L, Laboratoire, Centre dentaire S/L). Aucun moyen visible de se connecter.
2. **Pages légales** : https://www.myimplantpassport.eu/mentions-legales — doivent s'afficher sans erreur.
3. **Connexion admin (3 méthodes possibles)** :
   - **URL directe** : https://www.myimplantpassport.eu/login → l'admin tape l'URL dans la barre
   - **Triple-clic** sur le titre « Abonnement » de la page d'accueil → ouvre `/login`
   - **Raccourci clavier** `Ctrl+Shift+L` (`Cmd+Shift+L` sur Mac) sur la page d'accueil → ouvre `/login`
   Login : `admin@myimplantpassport.eu` / le mot de passe créé à l'étape 6.
4. **Health backend** : https://www.myimplantpassport.eu/api/health → JSON avec `status:"ok"`.
5. **Inscription docteur** : clic « Acheter » sur un plan → wizard `/abonnement/inscription?plan=xxx` → remplit infos compte + RIB + mandat SEPA → compte + mandat créés en transaction atomique → statut `pending` → admin active via `/admin/abonnements`.

Si erreur :
- `502 Bad Gateway` → backend Node pas accessible. Vérifie `pm2 status` et `pm2 logs mip-backend`.
- `404 sur /patients/123` → `.htaccess` pas pris en compte. Vérifie que `mod_rewrite` est actif.
- `CORS error` → CORS_ORIGIN dans `.env` ne matche pas le domaine appelé.

---

## Étape 12 — CRON : purge des anciens logs d'audit (≥ 3 ans)

Dans Hestia → CRON → **+ Ajouter une tâche** :

```
Commande : mysql -u mip-s4a-user_prod -p<MDP> mip-s4a-user_prod -e "DELETE FROM audit_log WHERE datetime_action < NOW() - INTERVAL 3 YEAR"
Minute :   0
Heure :    3
Jour :     1
Mois :     *
JdS :      *
```

(Exécution chaque 1er du mois à 3h du matin.)

---

## Sécurité : checklist post-déploiement

Avant de communiquer le lien à des utilisateurs, vérifie :

**Infrastructure / TLS**
- [ ] HTTPS fonctionne et les headers de sécurité sont là (`curl -I https://www.myimplantpassport.eu/`)
- [ ] `Strict-Transport-Security` présent (HSTS via Helmet)
- [ ] Certificat Let's Encrypt avec renouvellement auto Hestia
- [ ] `/api/health` répond `ok` et liste les `features` toutes à `true` (notamment `doctorSubscription`, `paymentMandates`, `userIsActive`, `auditLogTable`, `patientInvitations`)

**Auth & comptes**
- [ ] Login admin OK via `/login` direct (pas de bouton public)
- [ ] Triple-clic sur titre /abonnement et raccourci `Ctrl+Shift+L` ouvrent `/login`
- [ ] Inscription docteur via `/abonnement/inscription` fonctionne (compte + mandat créés ensemble)
- [ ] L'ancien `/api/register` rejette `role=docteur` (HTTP 400)
- [ ] "Se souvenir de moi" sur `/login` : cookie de 30 jours si coché, sinon 24h

**Configuration backend**
- [ ] Le backend ne loggue PAS de stack trace en cas d'erreur (`pm2 logs` → seul `"message":"Erreur serveur."` côté API)
- [ ] `.env` est en `chmod 600` et **pas** dans le webroot accessible publiquement
- [ ] `JWT_SECRET` est unique (différent de dev), ≥ 32 caractères, généré via `openssl rand -hex 32`
- [ ] `NODE_ENV=production` dans `.env`
- [ ] `BCRYPT_ROUNDS=12` minimum
- [ ] `CORS_ORIGIN` ne contient QUE les domaines de prod (pas de `localhost`)
- [ ] `backend/uploads/` existe, writable par le user Node, **pas servi directement par Apache** (passe par le proxy authentifié `/uploads/:filename`)

**Données sensibles**
- [ ] **IBAN/mandats SEPA** : stockés en clair en BDD (acceptable car chiffrement at-rest assuré au niveau **disque** par Secure4all HDS). Accès restreint aux admins via `/api/admin/mandates/:id` avec audit log. **Si tu veux un chiffrement applicatif supplémentaire** : voir section « Renforcement V2 » plus bas.
- [ ] `ICS SEPA` à renseigner dans `frontend/src/pages/AbonnementInscription.jsx` et `AbonnementPaiement.jsx` (placeholder actuel : `FR00ZZZ000000`) — obtenir auprès de ta banque pour les vrais prélèvements.

**BDD & migrations**
- [ ] Toutes les migrations appliquées : vérifier `/api/health` → `features` tous `true`
- [ ] Compte Gabriel (`f_sysdoctor=27` dans le seed initial) en `subscription_status='exempt'` si tu veux le garder comme compte de démo. À ajuster selon ton vrai compte fondateur.
- [ ] phpMyAdmin n'est accessible qu'aux admins (protection .htpasswd côté Hestia)
- [ ] La BDD `_test` est désactivée ou réservée à des tests

**RGPD & légal**
- [ ] Pages légales accessibles (`/mentions-legales`, `/cgu`, `/politique-confidentialite`)
- [ ] Email DPO renseigné (`dpo@myimplantpassport.eu`)
- [ ] Consentement CGU+RGPD obligatoire à l'inscription (case à cocher dans le wizard)
- [ ] Mandat SEPA conforme : ICS, RUM générée, IP d'acceptation horodatée
- [ ] CRON purge audit_log > 3 ans actif (Étape 12)
- [ ] Backup mysqldump quotidien actif (cf. bas du document)

---

## Renforcement V2 (optionnel)

### Chiffrement applicatif IBAN
Si tu veux ajouter une couche de chiffrement AES-256-GCM au-dessus du chiffrement disque HDS :
- Générer une clé : `openssl rand -hex 32` → variable env `IBAN_ENCRYPTION_KEY`
- Modifier `payment_mandates.iban` pour stocker le chiffré au lieu du clair
- Ajouter une colonne `iban_last4` (en clair) pour l'affichage docteur (`****1234`)
- Adapter `POST /api/me/subscription/submit-mandate` (chiffre à l'insert) et `GET /api/admin/mandates/:id` (déchiffre).

Le gain réel est limité (la clé doit être lisible par l'app, donc compromise si le serveur est compromis), mais peut être exigé par certaines certifications.

### Migration vers Stripe Checkout
Actuellement le paiement est **manuel** : le docteur signe le mandat SEPA, l'admin valide puis fait le prélèvement. Pour automatiser :
- Compte Stripe + Stripe Customer Portal + webhooks
- Endpoint `/api/webhooks/stripe` qui synchronise les statuts
- Suppression du formulaire RIB côté docteur (Stripe le collecte)

Chantier estimé 1–2 semaines.

---

## Mises à jour ultérieures

Pour déployer une nouvelle version :

```bash
# Sur le serveur (SSH)
cd ~/mip
git pull
cd backend
npm install --omit=dev
node scripts/apply-all-migrations.cjs   # idempotent
pm2 restart mip-backend

# Sur ton PC (build front)
cd frontend
npm run build
# puis upload du nouveau dist/ via SFTP
```

---

## Backup BDD (recommandé : quotidien)

Dans Hestia → CRON → **+ Ajouter une tâche** :

```
Commande : mysqldump -u mip-s4a-user_prod -p<MDP> mip-s4a-user_prod | gzip > /home/mip-s4a-user/backups/mip-$(date +\%Y\%m\%d).sql.gz
Minute :   0
Heure :    2
Jour :     *
Mois :     *
JdS :      *
```

Et crée le dossier :
```bash
mkdir -p ~/backups
chmod 700 ~/backups
```

Pour téléchargement off-site, Hestia propose aussi un module **"Sauvegardes utilisateur"** automatique.

---

## En cas de problème

- **`pm2 logs mip-backend`** — pour voir les erreurs Node
- **`/home/mip-s4a-user/web/www.myimplantpassport.eu/logs/`** — logs Apache (access + error)
- **phpMyAdmin** — pour inspecter la BDD
- **Hestia → Statistiques** — pour voir la charge serveur

Pour rollback rapide d'un déploiement frontend : garde une copie de l'ancien `dist/` dans `public_html.bak/`.
