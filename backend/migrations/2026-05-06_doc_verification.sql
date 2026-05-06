-- Migration : ajout d'une colonne JSON pour stocker le résultat de la vérification
-- automatique du document de traçabilité (extraction texte + OCR + comparaison
-- avec les champs saisis lors de la pose).
--
-- Format JSON typique stocké :
-- {
--   "checked_at": "2026-05-06T15:30:00Z",
--   "method": "pdf_text" | "ocr_tesseract" | "image_meta_only",
--   "extracted": { "batch_number": "...", "expiry_date": "2027-12-31", "reference": "...", "tooth": null },
--   "expected":  { "batch_number": "...", "expiry_date": "...", "reference": "...", "tooth": "..." },
--   "matches":   { "batch_number": true, "expiry_date": false, "reference": true, "tooth": null },
--   "status":    "ok" | "incoherent" | "partial" | "non_lisible" | "erreur",
--   "warnings":  ["..."],
--   "confidence": 0.85
-- }

ALTER TABLE patient_allx_implant
  ADD COLUMN doc_verification JSON NULL AFTER attached_doc_url;

-- ROLLBACK
-- ALTER TABLE patient_allx_implant DROP COLUMN doc_verification;
