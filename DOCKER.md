# 🐳 MIP en conteneurs (Docker)

Ce document explique comment lancer la plateforme **My Implant Passport** avec Docker.
Architecture : **2 images** + une base de données.

```
   navigateur ──► web (nginx :8080)
                    ├── sert le SPA React (statique)
                    └── reverse-proxy /api et /uploads ──► api (Node :5000) ──► MySQL
```

- **web** (`nginx:alpine`) : sert le frontend buildé + proxifie `/api` et `/uploads` vers l'API (même origine → cookie de session OK, CORS neutralisé).
- **api** (`node:24-slim`) : l'API Express. Contient **Python + Tesseract** pour la vérification OCR des documents. Applique les **migrations** au démarrage (idempotentes).
- **db** (`mysql:8`) : la base, persistée dans un volume Docker (mode conteneur uniquement).

---

## Prérequis

- **Docker Desktop** installé et **démarré** (icône Docker active dans la barre des tâches).
- C'est tout. Pas besoin d'installer Node, MySQL, Python ou Tesseract sur la machine — tout est dans les images.

> 💡 Tu n'ouvres Docker Desktop qu'au moment de builder/lancer. Les fichiers de config sont déjà prêts dans le repo.

---

## Configuration (une seule fois)

Copier le gabarit d'environnement :

```powershell
Copy-Item backend\.env.docker.example backend\.env.docker
```

Les valeurs par défaut fonctionnent telles quelles en local. Pour la prod, remplacer au minimum `JWT_SECRET` (générer : `openssl rand -hex 32`) et renseigner `GMAIL_USER` / `GMAIL_APP_PASSWORD`.

> 🔒 `backend/.env.docker` est **gitignoré** — il ne sera jamais committé.

---

## Mode 1 — MySQL en conteneur (recommandé, isolé)

Base de données dans un conteneur, données dans un volume Docker. **Ne reprend pas** tes données MySQL Windows existantes (environnement vierge et reproductible).

```powershell
docker compose up --build
```

Puis ouvrir **http://localhost:8080**.

Créer un compte admin (dans un autre terminal, la stack tournant) :

```powershell
docker compose exec api node scripts/create-admin.cjs admin@mip.test admin "AdminTest2026!"
```

Arrêter : `Ctrl+C` puis `docker compose down` (ajouter `-v` pour **supprimer** aussi les données).

---

## Mode 2 — MySQL natif du host (tes vraies données)

L'API se connecte au MySQL **installé sur Windows** via `host.docker.internal`. Tu gardes toutes tes données actuelles (mêmes données que le service natif `:5000`).

Ce mode lit ses variables dans **`backend/.env.docker.host`** (DB_USER / DB_PASSWORD / DB_NAME = ceux de ta base native).

```powershell
docker compose -f docker-compose.host-db.yml up --build
```

Puis **http://localhost:8080** (mêmes comptes que sur `:5000`).

⚠️ **Pré-requis : un utilisateur MySQL autorisé depuis le conteneur.** `root@localhost` ne peut pas se connecter depuis un conteneur. Créer une fois un utilisateur dédié (autorisé depuis n'importe quelle IP, limité à ta base) — exemple pour la base `test_avis_db` :

```sql
CREATE USER IF NOT EXISTS 'mip_docker'@'%' IDENTIFIED BY 'motdepasse';
GRANT ALL PRIVILEGES ON test_avis_db.* TO 'mip_docker'@'%';
FLUSH PRIVILEGES;
```

Puis renseigner ce user/mdp dans `backend/.env.docker.host`. MySQL doit écouter sur le réseau (`bind_address=*`, déjà le cas par défaut) et le port 3306 doit être joignable (pare-feu Windows).

> 💡 En mode host-db, `:8080` (Docker) et `:5000` (service natif) partagent la **même** base : une modif faite sur l'un est visible sur l'autre.

---

## Commandes utiles

| Action | Commande |
|--------|----------|
| Build seul | `docker compose build` |
| Lancer en arrière-plan | `docker compose up -d` |
| Voir les logs | `docker compose logs -f api` |
| Statut / santé | `docker compose ps` |
| Test santé | `curl http://localhost:8080/api/health` |
| Shell dans l'API | `docker compose exec api sh` |
| Arrêter | `docker compose down` |
| Arrêter + purger données | `docker compose down -v` |

---

## Dépannage

- **Login qui échoue / déconnexion immédiate** : le cookie de session est `secure` en `NODE_ENV=production`. En local sur HTTP, le compose force `NODE_ENV=development` — vérifier que c'est bien le cas si tu modifies les fichiers compose.
- **Port 8080 déjà utilisé** : changer `"8080:80"` en `"8090:80"` dans le compose, et adapter `CORS_ORIGIN`/`FRONTEND_URL` dans `backend/.env.docker`.
- **`web` répond 502** : l'`api` n'est pas encore prête (migrations / connexion DB). Regarder `docker compose logs api`. nginx fonctionnera dès que l'API écoute.
- **Mode host-db : `ECONNREFUSED` / `Access denied`** : MySQL natif éteint, ou utilisateur non autorisé depuis `'%'`, ou pare-feu Windows bloquant le port 3306.
- **OCR « non lisible »** : normal pour un document illisible. Tesseract FR/EN est inclus dans l'image `api` — pas d'installation nécessaire.
- **Rebuild après changement de code** : `docker compose up --build` (le frontend est rebuildé à l'intérieur de l'image).

---

## Kubernetes (minikube) — phase 2

Les manifestes K8s (Deployments, Services, Ingress, Secret, PVC) seront ajoutés dans une seconde étape, une fois la stack Docker validée. Voir le plan. En K8s, l'ingress fournit TLS → on repassera `NODE_ENV=production` (cookie `secure` réactivé).
