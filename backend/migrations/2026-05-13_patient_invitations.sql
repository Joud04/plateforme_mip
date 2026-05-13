-- Migration : invitations patient via lien magique (token signé, usage unique, expiration)
-- Remplace progressivement le mécanisme `patients.activation_code` (méthode actuelle).
-- L'ancien champ est conservé pour rétrocompatibilité tant que des codes existent encore en BDD.

CREATE TABLE patient_invitations (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  -- Hash SHA-256 du token brut (le token brut ne touche jamais la BDD)
  token_hash        CHAR(64) NOT NULL,
  -- Patient cible
  f_syspatient      INT NOT NULL,
  -- Audit
  email             VARCHAR(255) NULL,
  created_by_user   INT NOT NULL,
  datetime_insert   DATETIME NOT NULL,
  -- Expiration
  expires_at        DATETIME NOT NULL,
  -- Consommation (NULL = encore valide)
  consumed_at       DATETIME NULL,
  consumed_ip       VARCHAR(45) NULL,
  -- Révocation (NULL = active)
  revoked_at        DATETIME NULL,

  UNIQUE INDEX idx_token_hash (token_hash),
  INDEX idx_patient (f_syspatient),
  INDEX idx_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ROLLBACK
-- DROP TABLE patient_invitations;
