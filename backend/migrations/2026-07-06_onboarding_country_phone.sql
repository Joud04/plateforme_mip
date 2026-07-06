-- Migration : onboarding renforcé (lot client juillet 2026)
--
-- Demandes client (Bloc 4 · vue patient & onboarding) :
--   • Date de naissance + téléphone obligatoires à la création (validation applicative)
--   • Champ "pays" avec auto-complétion, stocké en clair (country_name)
--   • Indicatif téléphonique international : le préfixe est fusionné dans `phone`
--     (varchar déjà présent), pas de colonne dédiée.
--   • Téléphone praticien : la table doctors n'avait pas de colonne phone → ajout.
--
-- Idempotent : le runner tolère les erreurs « column exists » sur re-passage
--   (cf. apply-all-migrations.cjs). On ajoute uniquement des colonnes NULLables,
--   donc sans impact sur les lignes existantes.

-- ----------------------------------------------------------------------
-- 1. Pays (auto-complétion) — patients & doctors
-- ----------------------------------------------------------------------
ALTER TABLE patients
  ADD COLUMN country_name VARCHAR(80) NULL AFTER f_country;

ALTER TABLE doctors
  ADD COLUMN country_name VARCHAR(80) NULL AFTER f_country;

-- ----------------------------------------------------------------------
-- 2. Téléphone praticien (préfixe indicatif inclus dans la chaîne)
-- ----------------------------------------------------------------------
ALTER TABLE doctors
  ADD COLUMN phone VARCHAR(40) NULL AFTER country_name;

-- ROLLBACK
-- ALTER TABLE patients DROP COLUMN country_name;
-- ALTER TABLE doctors  DROP COLUMN country_name, DROP COLUMN phone;
