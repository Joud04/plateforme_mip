# ☸️ Déploiement Kubernetes (minikube)

Déploiement de MIP sur un cluster **minikube** local. Architecture :

```
  mip.local ──► Ingress (nginx) ──► Service web ──► Pod web (nginx)
                                                       ├── SPA statique
                                                       └── proxy /api,/uploads ──► Service api ──► Pod api (Node+OCR) ──► Service mysql ──► StatefulSet MySQL (PVC)
```

| Composant | Type | Notes |
|-----------|------|-------|
| `mysql` | StatefulSet + Service headless | Données dans un PVC (2Gi) |
| `api` | Deployment + Service + PVC uploads | initContainer attend MySQL ; entrypoint applique les migrations |
| `web` | Deployment + Service | nginx, sert le SPA + reverse-proxy vers `api` |
| `mip` (ingress) | Ingress | Expose `web` sur `http://mip.local` |
| `mip-secrets` / `mip-config` | Secret / ConfigMap | Identifiants DB, JWT, NODE_ENV, CORS… |

> Les manifestes utilisent `NODE_ENV=development` (ingress HTTP → cookie de session non-secure). Pour une prod derrière TLS, passer `NODE_ENV=production` dans `02-configmap.yaml` et configurer un certificat sur l'ingress.

---

## Prérequis

- **minikube** et **kubectl** installés.
- Les images Docker buildées localement (depuis la racine du repo) :
  ```powershell
  docker compose build      # crée plateforme-api:latest et plateforme-web:latest
  ```

---

## Déploiement pas à pas

### 1. Démarrer le cluster + activer l'ingress
```powershell
minikube start --driver=docker
minikube addons enable ingress
```

### 2. Charger les images locales dans minikube
minikube a son propre démon : il faut y injecter les images (sinon `ErrImageNeverPull`).
```powershell
minikube image load plateforme-api:latest
minikube image load plateforme-web:latest
```
> Après chaque rebuild d'image, recharger puis redémarrer le déploiement concerné :
> `kubectl -n mip rollout restart deploy/api` (ou `deploy/web`).

### 3. Appliquer les manifestes
```powershell
kubectl apply -k k8s/
```

### 4. Suivre le démarrage
```powershell
kubectl -n mip get pods -w
```
Attendre que `mysql-0`, `api-…` et `web-…` soient `Running` / `Ready`.

### 5. Créer un compte admin (base in-cluster vierge)
```powershell
kubectl -n mip exec deploy/api -- node scripts/create-admin.cjs admin@mip.test admin "AdminTest2026!"
```
> Alternative : `kubectl apply -f k8s/50-seed-admin-job.yaml`

### 6. Accéder à l'application

**Avec le driver Docker (Windows/Mac)**, l'ingress n'est pas joignable directement via l'IP minikube : ouvrir un tunnel (laisser tourner dans un terminal) :
```powershell
minikube tunnel
```
Puis mapper `mip.local` vers `127.0.0.1` dans le fichier hosts
(`C:\Windows\System32\drivers\etc\hosts`, à éditer **en administrateur**) :
```
127.0.0.1   mip.local
```
Ouvrir **http://mip.local** et se connecter.

> Linux (driver natif) : utiliser plutôt `minikube ip` et mapper `mip.local` vers cette IP, sans tunnel.

---

## Vérifications

```powershell
kubectl -n mip get pods,svc,ingress,pvc        # vue d'ensemble
kubectl -n mip logs deploy/api                  # logs migrations + serveur
kubectl -n mip exec deploy/api -- node -e "fetch('http://localhost:5000/api/health').then(r=>r.text()).then(console.log)"
curl http://mip.local/api/health                # via l'ingress (tunnel actif)
```

---

## Opérations courantes

| Action | Commande |
|--------|----------|
| Mettre à jour après rebuild | `minikube image load plateforme-api:latest` puis `kubectl -n mip rollout restart deploy/api` |
| Voir les events (debug) | `kubectl -n mip get events --sort-by=.lastTimestamp` |
| Shell dans l'API | `kubectl -n mip exec -it deploy/api -- sh` |
| Supprimer la stack (garde les PVC) | `kubectl delete -k k8s/` |
| Tout supprimer (PVC inclus) | `kubectl delete namespace mip` |

---

## Dépannage

- **`ErrImageNeverPull` / `ImagePullBackOff`** : image absente du démon minikube → relancer `minikube image load …`. (`imagePullPolicy: IfNotPresent` exige l'image en local.)
- **`web` en CrashLoopBackOff au tout début** : nginx résout `api` au démarrage ; si le Service `api` n'existe pas encore, il redémarre et se stabilise ensuite. Vérifier après 1 min.
- **`api` non prêt** : regarder `kubectl -n mip logs deploy/api` (l'initContainer `wait-mysql` attend MySQL ; les migrations s'appliquent ensuite).
- **`mip.local` injoignable (driver Docker)** : vérifier que `minikube tunnel` tourne et que le fichier hosts pointe vers `127.0.0.1`.
- **Login refusé / déconnexion** : sur HTTP, garder `NODE_ENV=development` (cookie non-secure). En `production`, il faut du TLS sur l'ingress.

---

## Pointer vers une base externe (au lieu du MySQL in-cluster)

Pour utiliser une base MySQL hors cluster (ex. ton MySQL natif) : supprimer `10-mysql.yaml` de `kustomization.yaml`, mettre `DB_HOST`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` du serveur cible dans la ConfigMap/Secret, et s'assurer que ce MySQL est joignable depuis les pods (réseau + utilisateur autorisé).
