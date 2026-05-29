-- 💳 Gestion de l'abonnement des docteurs (V1 : activation manuelle par admin).
--
-- Logique métier :
--   - Statut 'pending'   : nouvellement inscrit, en attente du paiement et de
--                          l'activation manuelle par un admin → bloqué partout
--                          sauf /abonnement.
--   - Statut 'active'    : abonnement payé et activé → accès complet jusqu'à
--                          subscription_expires_at.
--   - Statut 'expired'   : abonnement échu (date dépassée) → bloqué, doit
--                          renouveler.
--   - Statut 'cancelled' : annulation volontaire ou par admin → bloqué.
--   - Statut 'exempt'    : compte exonéré (ex : compte fondateur, démos,
--                          docteur partenaire commercial) → accès permanent
--                          sans contrôle de date.
--
-- Les admins (users sans f_sysdoctor ni f_syspatient) ne sont pas concernés.
-- Les patients (f_syspatient non null) reçoivent l'accès via leur docteur.

ALTER TABLE `doctors`
    ADD COLUMN `subscription_plan` ENUM('solo_s','solo_l','lab','clinic_s','clinic_l') DEFAULT NULL
        COMMENT 'Plan choisi : solo_s/solo_l praticien, lab labo prothèse, clinic_s/clinic_l centre dentaire',
    ADD COLUMN `subscription_status` ENUM('pending','active','expired','cancelled','exempt') NOT NULL DEFAULT 'pending'
        COMMENT 'Statut d''abonnement courant (pending = en attente d''activation admin)',
    ADD COLUMN `subscription_started_at` DATETIME DEFAULT NULL
        COMMENT 'Date d''activation initiale (NULL tant que pending)',
    ADD COLUMN `subscription_expires_at` DATETIME DEFAULT NULL
        COMMENT 'Date d''expiration (NULL si exempt, sinon active+1 mois)',
    ADD COLUMN `subscription_updated_by` INT DEFAULT NULL
        COMMENT 'Dernier admin ayant modifié le statut (audit HDS)',
    ADD COLUMN `subscription_updated_at` DATETIME DEFAULT NULL
        COMMENT 'Date du dernier changement de statut';

-- 🌟 Seed : Gabriel (docteur fondateur, id=27) est exempté. À ajuster en prod
--    selon les comptes réels. INSERT IGNORE-style via WHERE pour idempotence.
UPDATE `doctors`
    SET `subscription_status` = 'exempt',
        `subscription_updated_at` = NOW()
    WHERE id = 27 AND subscription_status = 'pending';

-- Index pour les requêtes admin (liste filtrée par statut + tri par échéance).
ALTER TABLE `doctors`
    ADD INDEX `idx_subscription_status` (`subscription_status`),
    ADD INDEX `idx_subscription_expires` (`subscription_expires_at`);
