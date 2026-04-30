-- Migration : page articles / best practices

CREATE TABLE articles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    excerpt VARCHAR(500) NULL,
    content TEXT NOT NULL,
    category VARCHAR(60) NULL,
    is_published TINYINT(1) NOT NULL DEFAULT 1,
    f_user_insert INT NOT NULL,
    datetime_insert DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    f_user_update INT NULL,
    datetime_update DATETIME NULL,
    INDEX idx_published (is_published),
    INDEX idx_category (category)
) ENGINE=InnoDB;

-- ROLLBACK
-- DROP TABLE articles;
