# 🚀 Déploiement sur Render.com — plateforme MIP

Déploiement d'une **première version de test** via GitHub + Render, en **image Docker
combinée** (frontend buildé + API Node + OCR Python/Tesseract, servis par un seul
Web Service sur le serveur unifié `server.js`).

---

## ⚠️ À lire avant de commencer — 3 contraintes Render

1. **Pas de MySQL managé sur Render** (PostgreSQL uniquement). La base MySQL doit être
   **externe et joignable depuis Internet**. Ton MySQL local (sur ton PC) **n'est pas
   accessible** depuis le cloud → il faut migrer ta base de test vers un MySQL cloud
   gratuit (voir étape 1).
2. **Disque éphémère (plan free)** : le dossier `backend/uploads/` (documents patients
   PDF) est **effacé à chaque redéploiement/redémarrage**. Acceptable pour un test ;
   pour conserver les fichiers, ajouter un **Render Disk** (plan payant) monté sur
   `/app/uploads`.
3. **Le service free s'endort** après 15 min d'inactivité → la 1ère requête après veille
   prend ~50 s (cold start). Normal.

> 🔒 Rappel HDS : Render free **n'est pas un hébergement de santé conforme**. À réserver
> au test/démo avec des **données fictives**. La prod réelle reste sur Secure4all (natif).

---

## Étape 1 — Migrer la base de test vers un MySQL cloud gratuit

### 1.1 Exporter ta base locale (dump)

Depuis ta machine (PowerShell ou bash), remplace `mip` par le nom réel de ta base de test :

```bash
mysqldump -u root -p --databases mip \
  --routines --events --single-transaction --no-tablespaces \
  > mip_dump.sql
```

### 1.2 Créer un MySQL cloud gratuit

Au choix (free tier) :
- **Aiven for MySQL** (https://aiven.io) — 1 mois gratuit puis plan free limité, SSL obligatoire.
- **Railway** (https://railway.app) — crédit gratuit mensuel, MySQL en 1 clic.
- **Clever Cloud** (https://clever-cloud.com) — add-on MySQL, petit plan gratuit.

Récupère : **host, port, user, password, database**, et le fait que **SSL** est requis.

### 1.3 Importer le dump dans le MySQL cloud

```bash
mysql -h <HOST_CLOUD> -P <PORT_CLOUD> -u <USER_CLOUD> -p <DB_CLOUD> < mip_dump.sql
```

> Les migrations applicatives tournent **automatiquement au démarrage** du conteneur
> (`docker-entrypoint.sh` → `apply-all-migrations.cjs`, idempotent), donc un dump du
> schéma de base suffit ; les colonnes/tables manquantes seront ajoutées au boot.

---

## Étape 2 — Pousser le code sur GitHub

Déjà fait par cette préparation (Dockerfile, render.yaml, .dockerignore, .env.example).
Vérifie juste que le dépôt GitHub est à jour (`git push`).

Fichiers ajoutés pour Render :
- `Dockerfile` (racine) — image combinée frontend + API + OCR.
- `render.yaml` — blueprint du Web Service Docker.
- `.dockerignore` — contexte de build allégé.
- `backend/.env.example` — variables à renseigner (mises à jour).

---

## Étape 3 — Créer le service sur Render (checklist clic-à-clic)

### Option A — via le Blueprint `render.yaml` (recommandé)

1. Va sur **https://dashboard.render.com** → connecte-toi avec GitHub.
2. Clique **New +** (en haut à droite) → **Blueprint**.
3. **Connect a repository** → autorise Render sur ton GitHub → choisis
   le dépôt `plateforme_mip`.
4. Render détecte `render.yaml` → clique **Apply** / **Create new resources**.
5. Le service `mip-platform` est créé. Le 1er build va échouer ou rester en attente
   tant que les variables DB ne sont pas remplies → c'est normal, passe à l'étape 4.

### Option B — service Docker manuel (si tu n'utilises pas le blueprint)

1. **New +** → **Web Service**.
2. **Build and deploy from a Git repository** → connecte le dépôt `plateforme_mip`.
3. Renseigne :
   - **Name** : `mip-platform`
   - **Region** : Frankfurt (EU, proche RGPD)
   - **Branch** : `main`
   - **Runtime / Language** : **Docker**
   - **Dockerfile Path** : `./Dockerfile`
   - **Docker Build Context Directory** : `.` (racine)
   - **Instance Type** : **Free**
   - **Health Check Path** : `/api/health`
4. Clique **Create Web Service**.

---

## Étape 4 — Renseigner les variables d'environnement

Dans le service → onglet **Environment** → **Add Environment Variable**, ajoute :

| Clé | Valeur |
|-----|--------|
| `NODE_ENV` | `production` *(déjà mis par le blueprint)* |
| `JWT_SECRET` | *(généré auto par le blueprint ; sinon `openssl rand -hex 32`)* |
| `DB_HOST` | hôte du MySQL cloud (étape 1.2) |
| `DB_PORT` | port du MySQL cloud (souvent `3306`, Aiven ≠) |
| `DB_USER` | user du MySQL cloud |
| `DB_PASSWORD` | mot de passe du MySQL cloud |
| `DB_NAME` | nom de la base |
| `DB_SSL` | `true` *(obligatoire sur la plupart des MySQL cloud)* |
| `CORS_ORIGIN` | *(voir étape 5)* |
| `FRONTEND_URL` | *(voir étape 5)* |
| `GMAIL_USER` | *(optionnel — reset mot de passe)* |
| `GMAIL_APP_PASSWORD` | *(optionnel)* |

> Si ton MySQL cloud a un certificat auto-signé et que la connexion TLS échoue, ajoute
> `DB_SSL_REJECT_UNAUTHORIZED` = `false` (à éviter sinon).

---

## Étape 5 — URL publique (chicken-and-egg)

`CORS_ORIGIN` et `FRONTEND_URL` doivent valoir l'URL Render, connue **après** la création :

1. Une fois le service créé, copie son URL en haut de page :
   `https://mip-platform.onrender.com` (le nom peut varier).
2. Mets `CORS_ORIGIN` **et** `FRONTEND_URL` = cette URL exacte (sans `/` final).
3. Clique **Save Changes** → Render redéploie automatiquement.

---

## Étape 6 — Premier admin + vérification

1. Attends que le déploiement passe **Live** (logs : `🚀 Serveur démarré`,
   `✅ Base joignable`, `✅ Toutes les migrations sont appliquées`).
2. Teste la santé : ouvre `https://<ton-service>.onrender.com/api/health`
   → doit renvoyer `{"status":"ok","db":"ok",...}`.
3. Si ton dump ne contient pas de compte admin, ouvre le **Shell** du service
   (onglet **Shell** dans Render) et lance :
   ```bash
   node scripts/create-admin.cjs admin@mip.test admin "MotDePasseFort123!"
   ```
4. Ouvre `https://<ton-service>.onrender.com` → connecte-toi → le dashboard s'affiche.

---

## Dépannage rapide

| Symptôme | Cause probable | Fix |
|----------|----------------|-----|
| Build échoue tôt | contexte/Dockerfile mal réglés | Dockerfile Path `./Dockerfile`, Context `.` |
| `Variables d'environnement manquantes` au boot | DB_*/CORS/FRONTEND non remplis | étapes 4-5 |
| `Base injoignable après 120s` | DB_HOST/port faux, ou MySQL cloud refuse l'IP | vérifier creds + autoriser connexions externes |
| Connexion TLS MySQL échoue | SSL non activé | `DB_SSL=true` (et au besoin `DB_SSL_REJECT_UNAUTHORIZED=false`) |
| Login KO (cookie absent) | OK en prod : HTTPS Render → cookie `secure` posé | rien à faire |
| Documents disparus après redeploy | disque éphémère free | ajouter un Render Disk (payant) sur `/app/uploads` |
| 1ère requête très lente | cold start du plan free | normal après 15 min de veille |
