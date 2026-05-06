-- Migration : ajout des colonnes de contact / état civil sur la table patients
--
-- Le frontend (AddPatient, PatientDetail) saisit et affiche ces champs depuis le départ,
-- mais ils n'étaient pas en BDD : les saisies étaient perdues, les UPDATE plantaient
-- silencieusement en MySQL strict.

ALTER TABLE patients
  ADD COLUMN phone        VARCHAR(40)  NULL AFTER email,
  ADD COLUMN date_birth   DATE         NULL AFTER phone,
  ADD COLUMN address      VARCHAR(200) NULL AFTER date_birth,
  ADD COLUMN city         VARCHAR(80)  NULL AFTER address,
  ADD COLUMN zip_code     VARCHAR(20)  NULL AFTER city,
  ADD COLUMN gender       INT          NULL AFTER zip_code;

-- ROLLBACK
-- ALTER TABLE patients
--   DROP COLUMN phone,
--   DROP COLUMN date_birth,
--   DROP COLUMN address,
--   DROP COLUMN city,
--   DROP COLUMN zip_code,
--   DROP COLUMN gender;
