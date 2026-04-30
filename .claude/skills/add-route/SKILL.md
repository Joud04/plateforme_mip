---
name: add-route
description: Ajouter une nouvelle route au projet MIP — endpoint Express dans backend/server.js + page React dans frontend/src/pages/ + filtrage par rôle (Docteur/Patient/Admin) selon les conventions du repo. À utiliser quand l'utilisateur demande d'ajouter une fonctionnalité qui implique une nouvelle URL ou un nouvel écran.
---

# Ajouter une route MIP (backend + frontend)

Toute nouvelle fonctionnalité passe en général par : un endpoint Express, une page React, et un filtrage par rôle. Suivre cet ordre pour rester cohérent avec le reste du repo.

## 1. Backend — endpoint Express

Dans `backend/server.js` :

- **Toujours** placer le middleware `authenticateToken` en premier argument après le path.
- **Toujours** filtrer par rôle depuis `req.user` (jamais depuis un header client).
- **Toujours** SQL paramétré (`?`).

Squelette type :

```js
// 🛡️ <description>
app.<method>('/api/<path>', authenticateToken, async (req, res) => {
  try {
    const { id, f_sysdoctor, f_syspatient } = req.user;

    // Filtrage rôle :
    if (f_sysdoctor) {
      // Docteur : ne voit que ses patients liés via patient_allx_doctor
      const [rows] = await pool.query(
        `SELECT ... FROM ... WHERE doctor_id = ?`,
        [f_sysdoctor]
      );
      return res.json(rows);
    }
    if (f_syspatient) {
      // Patient : voit uniquement son propre dossier
      const [rows] = await pool.query(
        `SELECT ... FROM ... WHERE patient_id = ?`,
        [f_syspatient]
      );
      return res.json(rows);
    }
    // Admin (ni f_sysdoctor ni f_syspatient) : voit tout
    const [rows] = await pool.query(`SELECT ...`);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
```

Pour les INSERT/UPDATE : noter que `f_user_insert` / `f_user_update` sont actuellement hardcodés à `1` dans le repo (dette technique connue). Si tu touches à une zone, mets `req.user.id` à la place.

## 2. Frontend — page React

Dans `frontend/src/pages/<NomPage>.jsx` :

- Récupérer le token : `const token = localStorage.getItem('token');`
- Appel API : `fetch('http://localhost:5000/api/<path>', { headers: { Authorization: \`Bearer ${token}\` } })`
- Si 401/403 → rediriger vers `/login` (cohérent avec les pages existantes).
- Suivre le style des pages voisines (styles inline + CSS dans `App.css` / `index.css`).

Ajouter la route dans `frontend/src/App.jsx`.

## 3. Sidebar / navigation

Si la nouvelle page doit apparaître dans la nav, l'ajouter dans `frontend/src/components/Sidebar.jsx` en respectant la visibilité par rôle déjà en place.

## Checklist finale

- [ ] Endpoint protégé par `authenticateToken`
- [ ] Filtrage rôle côté backend (Docteur / Patient / Admin)
- [ ] SQL paramétré (`?`)
- [ ] Page React ajoutée à `App.jsx`
- [ ] Token lu depuis `localStorage`, gestion du 401
- [ ] Commentaires en français
- [ ] (si pertinent) lien dans `Sidebar.jsx`
