-- Migration : autoriser f_sysdoctor NULL sur le stock (correctif bug 500 admin).
-- Contexte : l'admin (superutilisateur) réceptionne du stock sans être rattaché à
-- un cabinet → l'INSERT met f_sysdoctor = NULL. La colonne était NOT NULL dans
-- certaines bases (l'ADD COLUMN ... NULL d'origine ayant été « déjà présent » et
-- donc ignoré), d'où « Column 'f_sysdoctor' cannot be null ».
-- Le design voulu (cf 2026-04-30_stock_par_cabinet.sql) est bien NULL = stock global
-- visible par l'admin. On force donc la nullabilité.
-- Idempotent : MODIFY vers NULL est sans effet si déjà nullable.

ALTER TABLE implant_allx_stock
  MODIFY COLUMN f_sysdoctor INT NULL;

-- ROLLBACK (à n'exécuter que si aucune ligne admin f_sysdoctor IS NULL) :
-- ALTER TABLE implant_allx_stock MODIFY COLUMN f_sysdoctor INT NOT NULL;
