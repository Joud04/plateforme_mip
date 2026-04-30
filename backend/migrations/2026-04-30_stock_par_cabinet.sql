-- Migration : isolation du stock par cabinet (par docteur)
-- Chaque ligne de stock appartient à UN docteur ; un admin voit tout.

ALTER TABLE implant_allx_stock
  ADD COLUMN f_sysdoctor INT NULL AFTER f_sysimplant,
  ADD INDEX idx_stock_doctor (f_sysdoctor);

-- Backfill : si vous avez un docteur "principal" avec id 1, attribuez-lui les lignes existantes.
-- Sinon laissez NULL et l'admin verra ces lignes en "stock global".
-- UPDATE implant_allx_stock SET f_sysdoctor = 1 WHERE f_sysdoctor IS NULL;

-- ROLLBACK
-- ALTER TABLE implant_allx_stock DROP INDEX idx_stock_doctor, DROP COLUMN f_sysdoctor;
