-- ======================================================================
-- Migration : ajout colonne users.consent_cgu_datetime
-- ======================================================================
-- Stocke la date à laquelle l'utilisateur a accepté les CGU et la politique
-- de confidentialité (RGPD/HDS). Renseignée par /api/register et
-- /api/invitation/consume. NULL = consentement jamais donné (compte créé
-- avant la mise en place de la checkbox, ou import direct).
--
-- À appliquer : node scripts/apply-migration.cjs migrations/2026-05-28_user_consent_cgu.sql
-- ======================================================================

ALTER TABLE `users`
    ADD COLUMN `consent_cgu_datetime` datetime DEFAULT NULL
    COMMENT 'Date d''acceptation des CGU + politique de confidentialité (RGPD)';
