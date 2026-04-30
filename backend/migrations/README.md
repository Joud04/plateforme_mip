# Migrations SQL

Pas d'outil de migration formel — chaque fichier `YYYY-MM-DD_description.sql` se lance à la main dans MySQL.

## Marche à suivre

```bash
mysql -u root -p test_avis_db < backend/migrations/2026-04-30_<nom>.sql
```

## Convention

- Fichier nommé `YYYY-MM-DD_<courte-description>.sql`
- Toujours fournir le SQL forward + un commentaire `-- ROLLBACK` indiquant la commande inverse
- Tester sur une copie locale avant de lancer en prod
