-- Migration : intégration API tierce (WeClever V1 et futurs partenaires).
--
-- Pose les fondations pour qu'un système externe (cabinet dentaire utilisant
-- WeClever, ou tout autre logiciel partenaire) puisse pousser des patients/actes
-- vers MIP et récupérer le passeport implantaire.
--
-- Composants :
--   1. Table `api_keys` — clés d'API machine-to-machine, une clé par cabinet partenaire
--   2. Colonnes `external_source` + `external_id` sur patients / patient_allx_implant /
--      patient_documents — pour dédoublonner et rejouer un envoi
--   3. Colonnes `consent_share_with_partners` + `consent_datetime` sur patients —
--      opt-in patient au partage des données via WeClever
--   4. Colonne `source` sur audit_log — distinguer mip_ui / weclever / ...
--   5. Rendre lot/péremption NULLABLE sur patient_allx_implant — pour les pré-actes
--      WeClever que le praticien complète ensuite

-- ==========================================
-- 1. Clés API machine-to-machine
-- ==========================================
CREATE TABLE api_keys (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  -- Préfixe lisible (ex: 'a1b2c3d4') stocké en clair pour retrouver la clé sans révéler le secret
  key_prefix      VARCHAR(16) NOT NULL,
  -- Hash SHA-256 du secret (le secret brut ne touche jamais la BDD après création)
  key_hash        CHAR(64) NOT NULL,
  -- Cabinet MIP propriétaire de la clé (les requêtes seront filtrées sur ce f_sysdoctor)
  f_sysdoctor     INT NOT NULL,
  -- Nom du partenaire (ex: 'weclever') — sert au routage et à l'audit
  partner_name    VARCHAR(64) NOT NULL,
  -- Libellé libre (ex: 'Cabinet Dr Dupont - prod')
  label           VARCHAR(120) NULL,
  -- Périmètre autorisé (CSV : 'patients:write,implants:write,passport:read')
  scopes          VARCHAR(255) NOT NULL,
  -- Audit
  created_by_user INT NOT NULL,
  datetime_insert DATETIME NOT NULL,
  last_used_at    DATETIME NULL,
  -- Expiration optionnelle
  expires_at      DATETIME NULL,
  -- Révocation (NULL = active)
  revoked_at      DATETIME NULL,
  revoked_by_user INT NULL,

  UNIQUE INDEX idx_prefix (key_prefix),
  INDEX idx_doctor (f_sysdoctor),
  INDEX idx_partner (partner_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================
-- 2. Mapping identifiants externes
-- ==========================================
ALTER TABLE patients
  ADD COLUMN external_source VARCHAR(32) NULL AFTER id,
  ADD COLUMN external_id     VARCHAR(128) NULL AFTER external_source,
  ADD UNIQUE INDEX idx_external (external_source, external_id);

ALTER TABLE patient_allx_implant
  ADD COLUMN external_source VARCHAR(32) NULL AFTER id,
  ADD COLUMN external_id     VARCHAR(128) NULL AFTER external_source,
  ADD UNIQUE INDEX idx_external (external_source, external_id);

ALTER TABLE patient_documents
  ADD COLUMN external_source VARCHAR(32) NULL AFTER id,
  ADD COLUMN external_id     VARCHAR(128) NULL AFTER external_source,
  ADD UNIQUE INDEX idx_external (external_source, external_id);

-- ==========================================
-- 3. Consentement patient au partage de données via partenaire
-- ==========================================
ALTER TABLE patients
  ADD COLUMN consent_share_with_partners TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN consent_datetime DATETIME NULL,
  ADD COLUMN consent_token_hash CHAR(64) NULL,
  ADD INDEX idx_consent_token (consent_token_hash);

-- ==========================================
-- 4. Source d'origine pour l'audit log
-- ==========================================
ALTER TABLE audit_log
  ADD COLUMN source VARCHAR(32) NOT NULL DEFAULT 'mip_ui' AFTER user_role;

-- ==========================================
-- 5. Pré-actes WeClever : lot/péremption deviennent NULL-able
-- ==========================================
-- Quand WeClever pousse un acte SANS lot ni péremption (car pas dans leur V1),
-- on crée un pré-acte que le praticien complète ensuite manuellement.
ALTER TABLE patient_allx_implant
  MODIFY COLUMN batch_number VARCHAR(30) NULL,
  MODIFY COLUMN expiry_date  DATE        NULL,
  MODIFY COLUMN f_sysimplant INT         NULL;

-- ROLLBACK
-- DROP TABLE api_keys;
-- ALTER TABLE patients DROP INDEX idx_external, DROP COLUMN external_source, DROP COLUMN external_id;
-- ALTER TABLE patient_allx_implant DROP INDEX idx_external, DROP COLUMN external_source, DROP COLUMN external_id;
-- ALTER TABLE patient_documents DROP INDEX idx_external, DROP COLUMN external_source, DROP COLUMN external_id;
-- ALTER TABLE patients DROP INDEX idx_consent_token, DROP COLUMN consent_share_with_partners, DROP COLUMN consent_datetime, DROP COLUMN consent_token_hash;
-- ALTER TABLE audit_log DROP COLUMN source;
-- ALTER TABLE patient_allx_implant MODIFY batch_number VARCHAR(30) NOT NULL, MODIFY expiry_date DATE NOT NULL, MODIFY f_sysimplant INT NOT NULL;
