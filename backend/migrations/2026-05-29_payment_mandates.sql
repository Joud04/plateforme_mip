-- 💳 Mandats SEPA pour le prélèvement des abonnements docteurs (V1 manuel admin).
--
-- Logique métier :
--   - Le docteur choisit un plan sur /abonnement → clic "Acheter" → /abonnement/paiement
--   - Il saisit son IBAN + adresse de facturation + accepte le mandat SEPA
--   - Un enregistrement est créé ici avec statut 'pending'
--   - L'admin voit le mandat dans /admin/abonnements, effectue le prélèvement manuel,
--     puis active l'abonnement (le mandat passe en 'processed')
--
-- ⚠️ Données sensibles : l'IBAN est stocké tel quel pour V1 mais l'accès est
--    restreint aux admins via les routes /api/admin/*. À chiffrer en V2 (AES-256)
--    avant exposition prod HDS large.

CREATE TABLE IF NOT EXISTS `payment_mandates` (
    `id` INT NOT NULL AUTO_INCREMENT,
    `f_sysdoctor` INT NOT NULL,
    `plan` ENUM('solo_s','solo_l','lab','clinic_s','clinic_l') NOT NULL
        COMMENT 'Plan demandé au moment de la soumission du mandat',
    `holder_name` VARCHAR(120) NOT NULL
        COMMENT 'Titulaire du compte bancaire',
    `iban` VARCHAR(34) NOT NULL
        COMMENT 'IBAN complet (norme ISO 13616, max 34 chars)',
    `bic` VARCHAR(11) DEFAULT NULL
        COMMENT 'Optionnel en zone SEPA depuis 2016 (IBAN-only)',
    `billing_address` VARCHAR(200) NOT NULL,
    `billing_city` VARCHAR(80) NOT NULL,
    `billing_zip` VARCHAR(20) NOT NULL,
    `billing_country` VARCHAR(60) NOT NULL DEFAULT 'France',
    `rum` VARCHAR(35) NOT NULL
        COMMENT 'Référence Unique du Mandat — généré côté serveur, identifie ce mandat',
    `mandate_accepted_at` DATETIME NOT NULL
        COMMENT 'Date et heure de l''acceptation électronique du mandat',
    `mandate_accepted_ip` VARCHAR(45) DEFAULT NULL
        COMMENT 'IP de l''acceptation (audit preuve)',
    `status` ENUM('pending','processed','rejected') NOT NULL DEFAULT 'pending'
        COMMENT 'pending = en attente prélèvement, processed = activé, rejected = refusé',
    `processed_by` INT DEFAULT NULL
        COMMENT 'Admin qui a traité ce mandat',
    `processed_at` DATETIME DEFAULT NULL,
    `rejection_reason` VARCHAR(200) DEFAULT NULL,
    `datetime_insert` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `unique_rum` (`rum`),
    KEY `idx_doctor_status` (`f_sysdoctor`, `status`),
    KEY `idx_status_date` (`status`, `datetime_insert`),
    CONSTRAINT `fk_mandate_doctor` FOREIGN KEY (`f_sysdoctor`) REFERENCES `doctors` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
