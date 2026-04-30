---
name: audit-security
description: Audit de sécurité ciblé sur le projet MIP — vérifie SQL params, filtrage par rôle, JWT, CORS, secrets, validation inputs, uploads. À utiliser quand l'utilisateur demande une revue de sécurité, avant un déploiement, ou quand on touche à une zone sensible (auth, uploads, accès patient).
---

# Audit de sécurité MIP

Checklist spécifique au projet. Faire un balayage complet ou cibler la zone modifiée.

## 1. Authentification & JWT

- [ ] `JWT_SECRET` est lu depuis `process.env.JWT_SECRET` **sans fallback hardcodé**. Le repo a actuellement `'MIP_SECRET_KEY'` en fallback — à supprimer avant prod.
- [ ] Toutes les routes protégées passent par le middleware `authenticateToken`.
- [ ] Le token n'est jamais loggué (pas de `console.log(req.headers.authorization)`).
- [ ] Durée de vie du token raisonnable (pas illimitée).

## 2. Filtrage par rôle

- [ ] Aucune route ne lit le rôle depuis un header client (`req.headers['f-sysdoctor']`) — toujours `req.user`.
- [ ] Chaque endpoint qui retourne des données patient filtre explicitement :
  - Docteur → `WHERE doctor_id = req.user.f_sysdoctor`
  - Patient → `WHERE patient_id = req.user.f_syspatient`
  - Admin → pas de filtre, mais bien vérifier que `f_sysdoctor` ET `f_syspatient` sont null
- [ ] Pas d'IDOR : l'ID de patient passé en paramètre est croisé avec le rôle de l'utilisateur connecté.

## 3. SQL

- [ ] Toutes les requêtes utilisent des placeholders `?` (jamais de template literals avec variables utilisateur).
- [ ] Pas de `LIKE '%${input}%'` non échappé.

## 4. Secrets

- [ ] Aucun credential en dur : DB, Gmail, JWT. Tout vient de `.env`.
- [ ] `.env` est dans `.gitignore` (✓ déjà le cas).
- [ ] Le repo ne contient pas de `.env.example` avec de vrais secrets.
- [ ] Credentials Gmail dans `/api/forgot-password` : actuellement `'ton.email.mip@gmail.com'` — à migrer vers `process.env.GMAIL_USER` / `process.env.GMAIL_PASS`.

## 5. CORS

- [ ] `app.use(cors())` est ouvert à toutes les origines — restreindre à `http://localhost:5173` en dev et au domaine prod en prod via `cors({ origin: [...] })`.

## 6. Uploads (multer)

- [ ] Limite de taille : `multer({ limits: { fileSize: ... } })`.
- [ ] Filtre par type MIME (`fileFilter`).
- [ ] Nom de fichier : ne jamais utiliser le `originalname` brut, toujours générer un nom unique côté serveur (déjà fait via timestamp).
- [ ] Le dossier `backend/uploads/` n'est pas servi en statique sans contrôle d'accès — vérifier qui peut télécharger un PDF.
- [ ] Bug connu `/api/upload-document` : `vraiImplantId = implants[0].id` au lieu de l'implant choisi → à corriger.

## 7. Validation inputs

- [ ] Email : format vérifié backend (pas seulement HTML5).
- [ ] Mot de passe : longueur min, complexité.
- [ ] Tailles max sur tous les `req.body.*` insérés en BDD.

## 8. Bcrypt

- [ ] `saltRounds >= 10` (défaut 10 OK).
- [ ] Comparaison via `bcrypt.compare`, jamais `===`.

## 9. Frontend

- [ ] Pas de `dangerouslySetInnerHTML` avec du contenu utilisateur.
- [ ] Token stocké en `localStorage` (acceptable pour ce POC, mais noter le risque XSS) — éviter d'injecter du HTML brut.
- [ ] Logout efface bien `token` ET `user` de `localStorage`.

## 10. Headers HTTP

- [ ] Ajouter `helmet()` côté backend (pas encore en place).
- [ ] `Cache-Control: no-store` sur les réponses contenant des données patient.

## Sortie attendue

Pour chaque point coché ✓ ou ✗, donner :
- Le fichier:ligne concerné
- Le risque concret (ex : « un docteur peut lire le dossier d'un autre cabinet »)
- Le fix proposé
