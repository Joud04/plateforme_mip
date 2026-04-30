-- Migration : système de tickets / feedback utilisateurs

CREATE TABLE tickets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    f_user INT NOT NULL,
    type ENUM('bug', 'question', 'avis', 'autre') NOT NULL DEFAULT 'autre',
    subject VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    status ENUM('ouvert', 'en_cours', 'resolu', 'ferme') NOT NULL DEFAULT 'ouvert',
    admin_response TEXT NULL,
    datetime_insert DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    datetime_update DATETIME NULL,
    INDEX idx_user (f_user),
    INDEX idx_status (status),
    FOREIGN KEY (f_user) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ROLLBACK
-- DROP TABLE tickets;
