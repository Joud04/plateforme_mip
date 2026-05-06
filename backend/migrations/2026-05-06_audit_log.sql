-- Migration : table d'audit pour la traçabilité HDS
--
-- Trace les accès et modifications sur les données de santé : qui, quand, quoi, depuis où.
-- Conservation conseillée : 3 ans minimum (à adapter selon la politique de l'hébergeur HDS).
-- Recommandation prod : refuser UPDATE et DELETE sur cette table au niveau MySQL grants
--   pour respecter l'immutabilité des journaux d'audit.

CREATE TABLE IF NOT EXISTS audit_log (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    datetime_action DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Auteur de l'action
    f_user INT,
    user_email VARCHAR(120),
    user_role VARCHAR(20),

    -- Nature de l'action
    action VARCHAR(40) NOT NULL,
    target_type VARCHAR(40),
    target_id VARCHAR(64),

    -- Contexte de la requête HTTP
    http_method VARCHAR(10),
    http_path VARCHAR(255),
    ip_address VARCHAR(45),
    status_code SMALLINT,

    -- Métadonnées contextuelles (jamais de données médicales en clair ici)
    metadata JSON,

    INDEX idx_audit_user (f_user),
    INDEX idx_audit_target (target_type, target_id),
    INDEX idx_audit_datetime (datetime_action),
    INDEX idx_audit_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ROLLBACK
-- DROP TABLE audit_log;
