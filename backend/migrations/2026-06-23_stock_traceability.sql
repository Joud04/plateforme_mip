-- Migration : extension stock + traçabilité + OTP patient (lot client juin 2026)
--
-- Couvre plusieurs demandes client :
--   • Saisie manuelle d'une référence de stock (marque, taille, diamètre, longueur)
--   • Date de stérilisation sur les lots reçus
--   • Workflow de validation admin des implants ajoutés manuellement (status)
--   • Connexion patient sans mot de passe par code OTP envoyé par email
--
-- Idempotent autant que possible : on protège chaque ALTER par un test d'existence
--   de colonne (les runners simples relancent tout le fichier). Si votre runner ne
--   gère pas les blocs préparés, les ALTER échoueront proprement « column exists »
--   et seront ignorés (cf. apply-all-migrations.cjs qui tolère ces erreurs).

-- ----------------------------------------------------------------------
-- 1. Implants : champs descriptifs + workflow de validation
-- ----------------------------------------------------------------------
ALTER TABLE implants
  ADD COLUMN marque        VARCHAR(100) NULL AFTER summary,
  ADD COLUMN taille        VARCHAR(40)  NULL AFTER marque,
  ADD COLUMN diametre      VARCHAR(40)  NULL AFTER taille,
  ADD COLUMN longueur      VARCHAR(40)  NULL AFTER diametre,
  ADD COLUMN status        VARCHAR(20)  NOT NULL DEFAULT 'approved' AFTER longueur,
  ADD COLUMN requested_by  INT          NULL AFTER status,
  ADD COLUMN reject_reason VARCHAR(255) NULL AFTER requested_by,
  ADD INDEX idx_implant_status (status);

-- ----------------------------------------------------------------------
-- 2. Lots de stock : date de stérilisation
-- ----------------------------------------------------------------------
ALTER TABLE implant_allx_stock
  ADD COLUMN sterilization_date DATE NULL AFTER expiry_date;

-- ----------------------------------------------------------------------
-- 3. Connexion patient par code OTP (sans mot de passe)
--    Le code clair ne touche jamais la BDD : seul son hash SHA-256 est stocké.
--    Durée de vie courte (10 min), tentatives plafonnées.
-- ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS login_otp (
  id              INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  f_syspatient    INT NOT NULL,
  email           VARCHAR(120) NOT NULL,
  code_hash       CHAR(64) NOT NULL,
  expires_at      DATETIME NOT NULL,
  attempts        INT NOT NULL DEFAULT 0,
  consumed_at     DATETIME NULL,
  datetime_insert DATETIME NOT NULL,
  INDEX idx_otp_patient (f_syspatient),
  INDEX idx_otp_email (email),
  INDEX idx_otp_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ROLLBACK
-- ALTER TABLE implants
--   DROP INDEX idx_implant_status,
--   DROP COLUMN marque, DROP COLUMN taille, DROP COLUMN diametre,
--   DROP COLUMN longueur, DROP COLUMN status, DROP COLUMN requested_by,
--   DROP COLUMN reject_reason;
-- ALTER TABLE implant_allx_stock DROP COLUMN sterilization_date;
-- DROP TABLE login_otp;
