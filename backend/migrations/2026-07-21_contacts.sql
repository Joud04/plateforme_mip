-- Migration : annuaire de contacts (laboratoires de prothèse et partenaires).
-- Chaque contact appartient au cabinet qui l'a créé (f_sysdoctor). Les contacts
-- créés par un admin ont f_sysdoctor = NULL et sont visibles par les admins.
-- Champs demandés : Nom, Prénom, Email, Téléphone, Cabinet / Laboratoire.

CREATE TABLE contacts (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  -- Cloisonnement par cabinet (NULL = contact créé par un administrateur)
  f_sysdoctor       INT NULL,
  -- 'laboratoire' | 'partenaire' | 'fournisseur' | 'autre'
  type              VARCHAR(20) NOT NULL DEFAULT 'laboratoire',
  first_name        VARCHAR(60) NULL,
  last_name         VARCHAR(60) NULL,
  -- Nom du cabinet / du laboratoire
  company           VARCHAR(120) NULL,
  email             VARCHAR(120) NULL,
  phone             VARCHAR(40) NULL,
  note              VARCHAR(500) NULL,
  -- Audit (convention MIP)
  datetime_insert   DATETIME NOT NULL,
  f_user_insert     INT NULL,
  datetime_update   DATETIME NOT NULL,
  f_user_update     INT NULL,

  INDEX idx_contacts_doctor (f_sysdoctor),
  INDEX idx_contacts_company (company)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ROLLBACK
-- DROP TABLE contacts;
