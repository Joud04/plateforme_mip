# Faire tourner MIP en permanence (serveur unifié + service Windows)

Ce document explique comment faire tourner la plateforme **tout le temps**, sans laisser
de terminal ouvert. Deux notions :

1. **Serveur unifié** — un seul process Node sert à la fois l'API *et* l'interface.
2. **Service Windows** — ce process démarre automatiquement au boot et tourne en arrière-plan.

---

## 1. Le serveur unifié

En temps normal (développement) on lance **deux** serveurs :
- `backend` → `npm run dev` (API, port 5000)
- `frontend` → `npm run dev` (interface Vite, port 5173)

Pour la production / le « toujours actif », on n'en veut **qu'un seul**. Le backend sert
directement l'interface **buildée** : tout est servi sur **http://localhost:5000**.

### Comment ça marche
- On build le frontend une fois (`frontend/dist`).
- `backend/server.js` détecte `frontend/dist` et le sert (fichiers statiques + fallback SPA).
- Les appels API deviennent *same-origin* (`/api/...`) — pas de problème de CORS.

### Lancer le serveur unifié à la main
```bash
# 1. Builder l'interface (à refaire après chaque modif du frontend)
cd frontend
npm run build

# 2. Démarrer le serveur unifié
cd ../backend
npm start
```
Puis ouvrir **http://localhost:5000**.

> Raccourci : depuis `backend`, `npm run serve:unified` fait le build du frontend **puis**
> démarre le serveur, en une commande.

---

## 2. Le service Windows (démarrage automatique, sans terminal)

Pour que la plateforme tourne **en permanence** (au démarrage de Windows, en arrière-plan,
avec redémarrage auto en cas de plantage), on l'installe comme **service Windows**.

### Pré-requis
- Avoir buildé le frontend au moins une fois (`cd frontend && npm run build`).
- MySQL doit tourner (la plateforme s'y connecte au démarrage).

### Installer le service
Ouvrir un terminal **en tant qu'administrateur** (clic droit → « Exécuter en tant
qu'administrateur »), puis :
```bash
cd backend
npm run service:install
```
Le service **« MIP - My Implant Passport »** est créé, démarré, et se relancera tout seul
au prochain démarrage de Windows. La plateforme est sur **http://localhost:5000**.

### Gérer le service
- **Voir / arrêter / démarrer** : `services.msc` → service « MIP - My Implant Passport ».
- **Désinstaller** (terminal admin) :
  ```bash
  cd backend
  npm run service:uninstall
  ```

### Après une modification du code
- **Frontend** : rebuild (`cd frontend && npm run build`) puis redémarrer le service.
- **Backend** : redémarrer le service (via `services.msc` ou réinstallation).

---

## Notes importantes

- **Local en HTTP** : le service tourne avec `NODE_ENV=development` (valeur du `.env`),
  pour que les cookies de session fonctionnent en HTTP (`http://localhost`). En vraie
  production HDS (HTTPS), on utilisera `.env.production` (`NODE_ENV=production`, cookies
  `secure`).
- **Développement** : le mode deux-serveurs (`npm run dev` de chaque côté, hot reload)
  reste disponible et inchangé. Ne pas lancer le service en même temps que `npm run dev`
  (conflit de port 5000).
- **Port** : modifiable via la variable `PORT` du `.env`.
