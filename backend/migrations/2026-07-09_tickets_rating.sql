-- ⭐ Note 1-5 attachée à un ticket de type « avis » (Aide & Feedback).
-- Nullable : les tickets bug/question/autre n'ont pas de note.
ALTER TABLE `tickets`
  ADD COLUMN `rating` tinyint unsigned DEFAULT NULL AFTER `message`;
