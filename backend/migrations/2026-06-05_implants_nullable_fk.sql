-- 🩹 Correctif : la création d'implants (POST /api/admin/implants et
--    POST /api/implants/upsert) échouait en 500 sur un schéma fraîchement
--    migré (ER_NO_DEFAULT_FOR_FIELD), car ces colonnes FK étaient NOT NULL
--    sans valeur par défaut alors qu'elles sont optionnelles côté métier
--    (un implant peut être créé depuis un scan sans fournisseur/catégorie/famille).
--    On les rend nullables et on donne un défaut à datetime_insert.
--    Découvert via les tests fonctionnels (2026-06-05).

ALTER TABLE implants MODIFY COLUMN f_supplier INT NULL;
ALTER TABLE implants MODIFY COLUMN f_implantcategory INT NULL;
ALTER TABLE implants MODIFY COLUMN f_implantfamily INT NULL;
ALTER TABLE implants MODIFY COLUMN datetime_insert DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
