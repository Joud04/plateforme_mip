-- Migration : table dédiée aux documents médicaux non liés à une pose d'implant.
-- Permet de stocker certificats, cartes, autres documents généraux du dossier patient
-- indépendamment du registre des poses (patient_allx_implant).

CREATE TABLE patient_documents (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  f_syspatient      INT NOT NULL,
  f_sysdoctor       INT NOT NULL,
  type_document     VARCHAR(100) NOT NULL,
  attached_doc_url  VARCHAR(255) NOT NULL,
  comment           VARCHAR(200) NULL,
  doc_verification  JSON NULL,
  f_user_insert     INT NOT NULL,
  datetime_insert   DATETIME NOT NULL,

  INDEX idx_patient (f_syspatient),
  INDEX idx_doctor (f_sysdoctor),
  INDEX idx_inserted (datetime_insert)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ROLLBACK
-- DROP TABLE patient_documents;
