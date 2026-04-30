-- Migration : code d'activation unique pour activer un compte patient

ALTER TABLE patients
  ADD COLUMN activation_code VARCHAR(8) NULL AFTER email,
  ADD INDEX idx_activation (activation_code);

-- Aux dossiers patients existants, on n'attribue pas de code (NULL = aucun compte à activer).
-- Les nouveaux patients créés via /api/patients reçoivent un code automatiquement.

-- ROLLBACK
-- ALTER TABLE patients DROP INDEX idx_activation, DROP COLUMN activation_code;
