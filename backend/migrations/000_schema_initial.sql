-- ======================================================================
-- MIP — Schéma initial de la base de données
-- ======================================================================
-- Ce script crée TOUTES les tables nécessaires au fonctionnement de MIP.
-- À importer EN PREMIER sur une BDD vierge (via phpMyAdmin ou mysql CLI),
-- avant les autres migrations 2026-*.sql qui ajoutent colonnes/tables.
--
-- ⚠️  Si la BDD contient déjà des tables MIP, NE PAS importer ce fichier :
--     il échouerait sur les CREATE TABLE existantes.
--
-- Usage Hestia :
--   1. Aller dans phpMyAdmin, sélectionner la BDD prod
--   2. Onglet "Importer" → choisir ce fichier
--   3. Cocher "Désactiver les vérifications de clés étrangères"
--   4. Cliquer "Exécuter"
-- ======================================================================

SET FOREIGN_KEY_CHECKS = 0;
SET NAMES utf8mb4;

-- ----------------------------------------------------------------------
-- 1. Tables de référence (pays, régions, villes)
-- ----------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `countries` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `summary` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `photo_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reference` (`reference`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `regions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `summary` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `f_country` int NOT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reference` (`reference`),
  KEY `f_country` (`f_country`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cities` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `summary` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `f_region` int NOT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reference` (`reference`),
  KEY `f_region` (`f_region`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------
-- 2. Référentiels métier (catégories, familles d'implants, fournisseurs)
-- ----------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `implant_category` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `summary` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(7) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `comment` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reference` (`reference`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `implant_family` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `summary` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `comment` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reference` (`reference`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `suppliers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `summary` varchar(1000) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `website_url` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fax` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `f_city` int NOT NULL,
  `address` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `address_ext` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `zipcode` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reference` (`reference`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`),
  KEY `f_city` (`f_city`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `implants` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `EAN14` varchar(14) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `GMDN` varchar(5) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `f_supplier` int NOT NULL,
  `f_implantcategory` int NOT NULL,
  `f_implantfamily` int NOT NULL,
  `summary` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `f_supplier_2` (`f_supplier`,`reference`),
  UNIQUE KEY `EAN14` (`EAN14`),
  KEY `f_supplier` (`f_supplier`),
  KEY `f_implantcategory` (`f_implantcategory`),
  KEY `f_implantfamily` (`f_implantfamily`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------
-- 3. Acteurs (utilisateurs, employés, docteurs, patients, sites)
-- ----------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `subsidiaries` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reference` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `summary` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(7) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email_manager` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  `f_city` int NOT NULL,
  `address` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `address_ext` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `zipcode` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reference` (`reference`),
  KEY `f_city` (`f_city`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `employees` (
  `id` int NOT NULL AUTO_INCREMENT,
  `civility` int NOT NULL,
  `first_name` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_name` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `mobile_phone` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `phone` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `photo_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `address` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `address_ext` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `zipcode` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `f_city` int NOT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `first_name` (`first_name`,`last_name`),
  KEY `last_name` (`last_name`),
  KEY `first_name_2` (`first_name`),
  KEY `f_city` (`f_city`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `doctors` (
  `id` int NOT NULL AUTO_INCREMENT,
  `civility` int NOT NULL,
  `first_name` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_name` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `f_country` int DEFAULT NULL,
  `medical_assoc_number` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `subscription_date` date NOT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `last_name_2` (`last_name`,`first_name`,`medical_assoc_number`),
  KEY `f_country` (`f_country`),
  KEY `last_name` (`last_name`),
  KEY `first_name` (`first_name`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patients` (
  `id` int NOT NULL AUTO_INCREMENT,
  `civility` int NOT NULL,
  `first_name` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `last_name` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `f_country` int DEFAULT NULL,
  `email` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `date_birth` date DEFAULT NULL,
  `address` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `city` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `zip_code` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `gender` int DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `f_country` (`f_country`),
  KEY `last_name` (`last_name`),
  KEY `first_name` (`first_name`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `email` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(25) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `password` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `f_employee` int DEFAULT NULL,
  `f_syspatient` int DEFAULT NULL,
  `f_sysdoctor` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `f_employee` (`f_employee`),
  UNIQUE KEY `f_syspatient` (`f_syspatient`),
  UNIQUE KEY `f_sysdoctor` (`f_sysdoctor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------
-- 4. Lien patient ↔ docteur, implants posés, stock cabinet
-- ----------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `patient_allx_doctor` (
  `id` int NOT NULL AUTO_INCREMENT,
  `f_syspatient` int NOT NULL,
  `f_sysdoctor` int NOT NULL,
  `f_sysoriginuser` int DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_patient_doctor` (`f_syspatient`,`f_sysdoctor`),
  KEY `f_syspatient` (`f_syspatient`),
  KEY `f_sysdoctor` (`f_sysdoctor`),
  KEY `f_sysoriginuser` (`f_sysoriginuser`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patient_allx_implant` (
  `id` int NOT NULL AUTO_INCREMENT,
  `f_syspatient` int NOT NULL,
  `f_sysimplant` int NOT NULL,
  `batch_number` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `expiry_date` date NOT NULL,
  `f_sysdoctor` int NOT NULL,
  `tooth_palmer_number` int NOT NULL,
  `date_treatment` date NOT NULL,
  `comment` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attached_doc_url` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attached_doc_datetime` datetime DEFAULT NULL,
  `b_failureswitch` tinyint DEFAULT NULL,
  `failure_date` date DEFAULT NULL,
  `failure_cause` int DEFAULT NULL,
  `failure_comment` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `b_reminderswitch` tinyint DEFAULT NULL,
  `reminder_date` date DEFAULT NULL,
  `reminder_comment` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `f_syspatient` (`f_syspatient`),
  KEY `f_sysimplant` (`f_sysimplant`),
  KEY `f_sysdoctor` (`f_sysdoctor`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `implant_allx_stock` (
  `id` int NOT NULL AUTO_INCREMENT,
  `date` date NOT NULL,
  `f_sysimplant` int NOT NULL,
  `batch_number` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `expiry_date` date DEFAULT NULL,
  `quantity` int NOT NULL,
  `comment` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `f_sysimplant` (`f_sysimplant`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `implant_doctor_stock` (
  `id` int NOT NULL AUTO_INCREMENT,
  `f_sysimplant` int NOT NULL,
  `f_sysdoctor` int NOT NULL,
  `quantity` int DEFAULT NULL,
  `min_quantity` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `implantdoctor` (`f_sysimplant`,`f_sysdoctor`) USING BTREE,
  KEY `f_sysimplant` (`f_sysimplant`),
  KEY `f_sysdoctor` (`f_sysdoctor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `patient_allx_tracking` (
  `id` int NOT NULL AUTO_INCREMENT,
  `f_syspatient` int NOT NULL,
  `f_sysdoctor` int NOT NULL,
  `tooth_palmer_number` int NOT NULL,
  `date_treatment` date NOT NULL,
  `comment` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attached_doc_url` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `attached_doc_datetime` datetime DEFAULT NULL,
  `f_user_insert` int NOT NULL,
  `datetime_insert` datetime NOT NULL,
  `f_user_update` int DEFAULT NULL,
  `datetime_update` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `f_syspatient` (`f_syspatient`),
  KEY `f_sysdoctor` (`f_sysdoctor`),
  KEY `f_user_insert` (`f_user_insert`),
  KEY `f_user_update` (`f_user_update`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------
-- 5. Avis (legacy, conservé pour rétrocompatibilité)
-- ----------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `reviews` (
  `id` int NOT NULL AUTO_INCREMENT,
  `client_name` varchar(100) NOT NULL,
  `clinic_name` varchar(150) DEFAULT NULL,
  `rating` int NOT NULL,
  `comment` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `is_visible` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`),
  CONSTRAINT `reviews_chk_1` CHECK (((`rating` >= 1) and (`rating` <= 5)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `patient_reviews` (
  `id` int NOT NULL AUTO_INCREMENT,
  `simplicite` int DEFAULT NULL,
  `comprehension` int DEFAULT NULL,
  `utilite` int DEFAULT NULL,
  `confiance` int DEFAULT NULL,
  `recommandation` int DEFAULT NULL,
  `partage_praticien` varchar(20) DEFAULT NULL,
  `envoi_lien` varchar(20) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `is_visible` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `practitioner_reviews` (
  `id` int NOT NULL AUTO_INCREMENT,
  `simplicite` int DEFAULT NULL,
  `integration` int DEFAULT NULL,
  `tracabilite` int DEFAULT NULL,
  `gestion_stock` int DEFAULT NULL,
  `materiovigilance` int DEFAULT NULL,
  `valeur_patient` int DEFAULT NULL,
  `recommandation` int DEFAULT NULL,
  `utilisation_future` varchar(20) DEFAULT NULL,
  `commentaire` text,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `is_visible` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ----------------------------------------------------------------------
-- 6. Foreign keys (ajoutées en fin pour ignorer l'ordre de création)
-- ----------------------------------------------------------------------

ALTER TABLE `regions`
  ADD CONSTRAINT `regions_ibfk_1` FOREIGN KEY (`f_country`) REFERENCES `countries` (`id`),
  ADD CONSTRAINT `regions_ibfk_2` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `regions_ibfk_3` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `cities`
  ADD CONSTRAINT `cities_ibfk_2` FOREIGN KEY (`f_region`) REFERENCES `regions` (`id`),
  ADD CONSTRAINT `cities_ibfk_3` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `cities_ibfk_4` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `countries`
  ADD CONSTRAINT `countries_ibfk_1` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `countries_ibfk_2` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `implant_category`
  ADD CONSTRAINT `implant_category_ibfk_1` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `implant_category_ibfk_2` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `implant_family`
  ADD CONSTRAINT `implant_family_ibfk_1` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `implant_family_ibfk_2` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `suppliers`
  ADD CONSTRAINT `suppliers_ibfk_5` FOREIGN KEY (`f_city`) REFERENCES `cities` (`id`),
  ADD CONSTRAINT `suppliers_ibfk_7` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `suppliers_ibfk_8` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `implants`
  ADD CONSTRAINT `implants_ibfk_1` FOREIGN KEY (`f_supplier`) REFERENCES `suppliers` (`id`),
  ADD CONSTRAINT `implants_ibfk_2` FOREIGN KEY (`f_implantcategory`) REFERENCES `implant_category` (`id`),
  ADD CONSTRAINT `implants_ibfk_3` FOREIGN KEY (`f_implantfamily`) REFERENCES `implant_family` (`id`),
  ADD CONSTRAINT `implants_ibfk_4` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `implants_ibfk_5` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `subsidiaries`
  ADD CONSTRAINT `subsidiaries_ibfk_1` FOREIGN KEY (`f_city`) REFERENCES `cities` (`id`),
  ADD CONSTRAINT `subsidiaries_ibfk_2` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `subsidiaries_ibfk_3` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `employees`
  ADD CONSTRAINT `employees_ibfk_6` FOREIGN KEY (`f_city`) REFERENCES `cities` (`id`),
  ADD CONSTRAINT `employees_ibfk_7` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `employees_ibfk_8` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `doctors`
  ADD CONSTRAINT `doctors_ibfk_1` FOREIGN KEY (`f_country`) REFERENCES `countries` (`id`),
  ADD CONSTRAINT `doctors_ibfk_2` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `doctors_ibfk_3` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `patients`
  ADD CONSTRAINT `patients_ibfk_1` FOREIGN KEY (`f_country`) REFERENCES `countries` (`id`),
  ADD CONSTRAINT `patients_ibfk_2` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `patients_ibfk_3` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `users`
  ADD CONSTRAINT `users_ibfk_1` FOREIGN KEY (`f_employee`) REFERENCES `employees` (`id`),
  ADD CONSTRAINT `users_ibfk_7` FOREIGN KEY (`f_syspatient`) REFERENCES `patients` (`id`),
  ADD CONSTRAINT `users_ibfk_8` FOREIGN KEY (`f_sysdoctor`) REFERENCES `doctors` (`id`);

ALTER TABLE `patient_allx_doctor`
  ADD CONSTRAINT `patient_allx_doctor_ibfk_1` FOREIGN KEY (`f_syspatient`) REFERENCES `patients` (`id`),
  ADD CONSTRAINT `patient_allx_doctor_ibfk_2` FOREIGN KEY (`f_sysdoctor`) REFERENCES `doctors` (`id`),
  ADD CONSTRAINT `patient_allx_doctor_ibfk_3` FOREIGN KEY (`f_sysoriginuser`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `patient_allx_doctor_ibfk_4` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `patient_allx_doctor_ibfk_5` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `patient_allx_implant`
  ADD CONSTRAINT `patient_allx_implant_ibfk_1` FOREIGN KEY (`f_syspatient`) REFERENCES `patients` (`id`),
  ADD CONSTRAINT `patient_allx_implant_ibfk_2` FOREIGN KEY (`f_sysimplant`) REFERENCES `implants` (`id`),
  ADD CONSTRAINT `patient_allx_implant_ibfk_3` FOREIGN KEY (`f_sysdoctor`) REFERENCES `doctors` (`id`),
  ADD CONSTRAINT `patient_allx_implant_ibfk_4` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `patient_allx_implant_ibfk_5` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `implant_allx_stock`
  ADD CONSTRAINT `implant_allx_stock_ibfk_1` FOREIGN KEY (`f_sysimplant`) REFERENCES `implants` (`id`),
  ADD CONSTRAINT `implant_allx_stock_ibfk_3` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `implant_allx_stock_ibfk_4` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

ALTER TABLE `implant_doctor_stock`
  ADD CONSTRAINT `_nssys_implant_stock_ibfk_1` FOREIGN KEY (`f_sysimplant`) REFERENCES `implants` (`id`),
  ADD CONSTRAINT `_nssys_implant_stock_ibfk_2` FOREIGN KEY (`f_sysdoctor`) REFERENCES `doctors` (`id`);

ALTER TABLE `patient_allx_tracking`
  ADD CONSTRAINT `patient_allx_tracking_ibfk_1` FOREIGN KEY (`f_syspatient`) REFERENCES `patients` (`id`),
  ADD CONSTRAINT `patient_allx_tracking_ibfk_2` FOREIGN KEY (`f_sysdoctor`) REFERENCES `doctors` (`id`),
  ADD CONSTRAINT `patient_allx_tracking_ibfk_3` FOREIGN KEY (`f_user_insert`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `patient_allx_tracking_ibfk_4` FOREIGN KEY (`f_user_update`) REFERENCES `users` (`id`);

-- ----------------------------------------------------------------------
-- 7. Données de référence (seed minimal)
-- ----------------------------------------------------------------------
-- ⚠️  f_user_insert = 1 mais aucun user n'existe encore → on l'autorise
--     temporairement en désactivant les FK checks (déjà désactivées en haut).
--     Le premier admin sera créé via backend/scripts/create-admin.cjs
--     après import de ce schéma. Ce premier user aura id=1 et tout sera cohérent.
--     Si tu importes ce schéma sur une BDD qui a déjà un admin, RIEN ne casse :
--     les seeds sont en INSERT IGNORE (skippés si déjà présents).
-- ----------------------------------------------------------------------

INSERT IGNORE INTO `countries` (`id`, `reference`, `summary`, `f_user_insert`, `datetime_insert`) VALUES
  (1, 'FR',  'France',     1, NOW()),
  (2, 'CH',  'Switzerland',1, NOW()),
  (3, 'USA', 'Etats Unis', 1, NOW()),
  (4, 'DE',  'Allemagne',  1, NOW()),
  (5, 'LU',  'Luxembourg', 1, NOW()),
  (6, 'ES',  'Espagne',    1, NOW()),
  (7, 'PT',  'Portugal',   1, NOW());

INSERT IGNORE INTO `implant_category` (`id`, `reference`, `summary`, `f_user_insert`, `datetime_insert`) VALUES
  (1, 'IMPLANT DENTAIRE', 'implant dentaire',        1, NOW()),
  (2, 'DEF_CATEGORY',     'Catégorie par défaut',    1, NOW());

INSERT IGNORE INTO `implant_family` (`id`, `reference`, `summary`, `f_user_insert`, `datetime_insert`) VALUES
  (1, 'IMPLANT',           'Implant',           1, NOW()),
  (3, 'XENOGREFFE',        'Xénogreffe',        1, NOW()),
  (4, 'PUTTY',             'PUTTY',             1, NOW()),
  (5, 'MEMBRANE',          'Membrane',          1, NOW()),
  (6, 'BLOC DE COLLAGÈNE', 'Bloc de collagène', 1, NOW()),
  (7, 'GRANULES',          'Granules',          1, NOW()),
  (8, 'ECHAFFAUDAGE',      'Echaffaudage',      1, NOW());

-- ----------------------------------------------------------------------
-- Fin
-- ----------------------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 1;

-- 🎉 Schéma importé.
--    Suite : appliquer dans l'ordre les migrations 2026-* du dossier
--    backend/migrations/ pour ajouter les colonnes/tables HDS, audit, etc.
--    Voir DEPLOY-HDS.md pour le détail.
