-- Migration : ajout d'un statut actif/suspendu sur les comptes utilisateur

ALTER TABLE users
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER password;

-- Tous les comptes existants sont actifs par défaut (is_active = 1).

-- ROLLBACK
-- ALTER TABLE users DROP COLUMN is_active;
