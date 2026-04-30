---
name: db-migration
description: Créer ou modifier une table MySQL du projet MIP en cohérence avec le schéma existant (users/doctors/patients/implants + tables de jointure allx). Génère le SQL, propose la mise à jour des endpoints concernés et liste les impacts. À utiliser quand l'utilisateur veut ajouter une colonne, une table, ou modifier le schéma.
---

# Migration de schéma MIP

Le projet n'a **pas** d'outil de migration formel (pas de Knex, Prisma, etc.). Les changements de schéma se font à la main en SQL puis le code est mis à jour. Suivre la même approche pour rester cohérent.

## Conventions du schéma existant

- **Préfixes de colonnes système** : `f_user_insert`, `f_date_insert`, `f_user_update`, `f_date_update` sur la plupart des tables.
- **Flags de rôle** : `f_sysdoctor`, `f_syspatient` (NULL si pas applicable).
- **Tables de jointure** nommées `<a>_allx_<b>` : ex `patient_allx_doctor`, `patient_allx_implant`, `implant_allx_stock`.
- **Clés étrangères** : `<table>_id` (ex `patient_id`, `doctor_id`, `implant_id`).
- **IDs** : `INT AUTO_INCREMENT PRIMARY KEY`.
- **Timestamps** : `DATETIME` (pas `TIMESTAMP`).
- **Booléens** : `TINYINT(1)`.

## Marche à suivre

### 1. Décrire le besoin

Demander (ou inférer) :
- Nouvelle table ou modification d'existante ?
- Quelles colonnes, quels types ?
- Relations avec quelles tables existantes ?
- Données à backfiller ?

### 2. Générer le SQL

Toujours fournir :
- Le `CREATE TABLE` ou `ALTER TABLE` complet
- Les `INDEX` / `FOREIGN KEY` nécessaires
- Une requête de rollback (`DROP` ou `ALTER … DROP`)

Exemple — ajout d'une colonne :

```sql
-- Forward
ALTER TABLE patients
  ADD COLUMN date_naissance DATE NULL AFTER prenom;

-- Rollback
ALTER TABLE patients DROP COLUMN date_naissance;
```

Exemple — nouvelle table de jointure :

```sql
CREATE TABLE patient_allx_document (
  id INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT NOT NULL,
  document_path VARCHAR(255) NOT NULL,
  f_user_insert INT NOT NULL,
  f_date_insert DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  f_user_update INT NULL,
  f_date_update DATETIME NULL,
  FOREIGN KEY (patient_id) REFERENCES patients(id),
  INDEX idx_patient (patient_id)
) ENGINE=InnoDB;
```

### 3. Lister les impacts code

Lister explicitement :
- Les requêtes SQL à mettre à jour dans `backend/server.js` (rechercher la table par nom)
- Les pages frontend qui affichent ou postent vers ces données
- Les types/payloads à ajuster côté React

### 4. Proposer un script d'application

Pas de framework de migration, donc :
- Soit l'utilisateur exécute le SQL à la main dans son client MySQL
- Soit on crée un fichier `backend/migrations/<date>_<description>.sql` (à introduire si pas encore en place)

### 5. Checklist

- [ ] SQL forward + rollback fournis
- [ ] Convention `f_user_insert` / `f_date_insert` respectée
- [ ] Foreign keys explicites
- [ ] Index sur les colonnes utilisées en `WHERE` ou `JOIN`
- [ ] Liste des endpoints à mettre à jour
- [ ] Liste des pages React à mettre à jour
- [ ] Données existantes : plan de backfill si la colonne est `NOT NULL`
