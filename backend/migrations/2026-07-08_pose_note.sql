-- 2026-07-08 : commentaire libre du praticien sur la fiche de pose.
--   Le champ `comment` existant stocke le TYPE du document ("Fiche de Pose"),
--   on ajoute donc une colonne dédiée `note_pose` pour la note saisie par le
--   praticien lors de la validation d'une pose. Nullable, non bloquant.
--   Détecté au boot via featureFlags.poseNote (SHOW COLUMNS).

ALTER TABLE `patient_allx_implant`
  ADD COLUMN `note_pose` varchar(500)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    DEFAULT NULL AFTER `comment`;
