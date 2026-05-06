#!/usr/bin/env python3
"""
Vérificateur de document de traçabilité pour MIP.

Lit un PDF ou une image, extrait :
  - le numéro de lot (batch_number)
  - la date de péremption (expiry_date)
  - la référence implant (reference)
  - le numéro de dent (tooth, optionnel)

Puis compare avec les valeurs attendues (passées en arguments) et retourne
un JSON structuré sur stdout.

Méthodes utilisées dans l'ordre :
  1. PDF avec texte natif → pdfplumber (rapide, précis)
  2. PDF scanné ou image → pytesseract (OCR), si Tesseract installé
  3. Image sans Tesseract → metadata seulement (status: non_lisible)

Le script ne lève JAMAIS d'exception non capturée : il imprime toujours un
JSON valide, même en cas d'erreur, pour ne pas casser le flux d'upload.

Usage :
  py verify_document.py --file PATH [options]

Options :
  --file PATH                  Chemin du document (obligatoire)
  --type-document TEXT         Type ('Certificat de Lot', 'Fiche de Pose', ...)
  --expected-batch TEXT        Lot saisi côté UI à comparer
  --expected-expiry YYYY-MM-DD Péremption saisie côté UI
  --expected-reference TEXT    Référence implant saisie
  --expected-tooth N           Numéro de dent (Palmer ou FDI) saisi

Sortie JSON sur stdout :
  {
    "checked_at": "2026-05-06T15:30:00Z",
    "method": "pdf_text|ocr_tesseract|image_meta_only|unsupported|erreur",
    "extracted": {"batch_number": "...", "expiry_date": "2027-12-31", "reference": "...", "tooth": null},
    "expected":  {"batch_number": "...", "expiry_date": "...",        "reference": "...", "tooth": "..."},
    "matches":   {"batch_number": true|false|null, ...},
    "status":    "ok|incoherent|partial|non_lisible|erreur",
    "warnings":  ["..."],
    "confidence": 0.85
  }
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import traceback
from datetime import datetime, timezone
from typing import Optional

# Imports lourds dans des try : on dégrade si manquants
try:
    import pdfplumber  # type: ignore
    HAS_PDFPLUMBER = True
except Exception:
    HAS_PDFPLUMBER = False

try:
    from PIL import Image  # type: ignore
    HAS_PIL = True
except Exception:
    HAS_PIL = False

try:
    import pytesseract  # type: ignore
    HAS_TESSERACT_LIB = True
except Exception:
    HAS_TESSERACT_LIB = False

try:
    from dateutil import parser as date_parser  # type: ignore
    HAS_DATEUTIL = True
except Exception:
    HAS_DATEUTIL = False


# ============================================================
# Extraction du texte selon le type de fichier
# ============================================================

def extract_text_pdf(path: str) -> tuple[str, str, list[str]]:
    """
    Tente d'abord pdfplumber. Si le texte extrait est vide ou très court
    (PDF scanné), tente Tesseract sur les pages converties en images.

    Retourne (texte, méthode, warnings).
    """
    warnings: list[str] = []
    if not HAS_PDFPLUMBER:
        return "", "unsupported", ["pdfplumber non installé"]

    try:
        with pdfplumber.open(path) as pdf:
            pages_text = [p.extract_text() or "" for p in pdf.pages]
        full = "\n".join(pages_text).strip()
        if len(full) >= 30:
            return full, "pdf_text", warnings
        warnings.append("texte natif court — PDF probablement scanné, fallback OCR")
    except Exception as e:
        warnings.append(f"pdfplumber a échoué : {e}")

    # Fallback OCR
    if HAS_TESSERACT_LIB and HAS_PIL:
        try:
            with pdfplumber.open(path) as pdf:
                ocr_chunks = []
                for page in pdf.pages:
                    img = page.to_image(resolution=200).original
                    ocr_chunks.append(pytesseract.image_to_string(img, lang="fra+eng"))
            return "\n".join(ocr_chunks), "ocr_tesseract", warnings
        except pytesseract.TesseractNotFoundError:
            warnings.append("Tesseract non installé sur le système — OCR sauté")
        except Exception as e:
            warnings.append(f"OCR PDF a échoué : {e}")

    return "", "non_lisible", warnings


def extract_text_image(path: str) -> tuple[str, str, list[str]]:
    """
    OCR direct sur une image. Si Tesseract n'est pas installé, retourne vide.
    """
    warnings: list[str] = []
    if not HAS_PIL:
        return "", "unsupported", ["Pillow non installé"]
    if not HAS_TESSERACT_LIB:
        return "", "image_meta_only", ["pytesseract non installé"]

    try:
        with Image.open(path) as img:
            text = pytesseract.image_to_string(img, lang="fra+eng")
        return text, "ocr_tesseract", warnings
    except pytesseract.TesseractNotFoundError:
        warnings.append("Tesseract non installé sur le système — OCR sauté")
        return "", "image_meta_only", warnings
    except Exception as e:
        warnings.append(f"OCR image a échoué : {e}")
        return "", "non_lisible", warnings


# ============================================================
# Extraction des champs depuis un texte brut
# ============================================================

# Caractères autorisés pour un n° de lot : alphanumériques, tirets, slash, points
_LOT_RE = re.compile(
    r"(?:n[°ºo]?\s*(?:de\s+)?lot|lot\s*n[°ºo]?|batch\s*(?:no\.?|n[°ºo]?|number)?|numéro\s+de\s+lot)"
    r"\s*[:\-#]?\s*([A-Z0-9][A-Z0-9\-\./]{2,29})",
    re.IGNORECASE,
)
# Format date assez tolérant : 31/12/2027, 31-12-2027, 2027-12-31, 12/2027, "31 décembre 2027"
_DATE_TOKEN = (
    r"(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|"
    r"\d{4}[\/\-\.]\d{1,2}[\/\-\.]\d{1,2}|"
    r"\d{1,2}[\/\-\.]\d{4}|"
    r"\d{1,2}\s+(?:janv(?:ier)?|févr(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|"
    r"août|aout|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|déc(?:embre)?|"
    r"jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\.?\s+\d{2,4})"
)
_EXPIRY_RE = re.compile(
    r"(?:péremption|peremption|expir(?:ation|y|e)?|use\s+by|exp\.?|à\s+utiliser\s+avant|"
    r"date\s+limite|date\s+d['']expiration|valable\s+jusqu['']?au)"
    r"\s*[:\-]?\s*" + _DATE_TOKEN,
    re.IGNORECASE,
)
_REF_RE = re.compile(
    r"(?:réf(?:érence)?|reference|ref|catalog(?:ue)?|cat\.?\s*n[°ºo]?|article|product\s+code)"
    r"\s*[:\-#]?\s*([A-Z0-9][A-Z0-9\-\./]{2,29})",
    re.IGNORECASE,
)
_TOOTH_RE = re.compile(
    r"(?:dent|tooth|tooth\s+number|position\s+dentaire|n[°ºo]\s+de\s+dent)"
    r"\s*[:\-#]?\s*(\d{1,2})",
    re.IGNORECASE,
)


def normalize_date(raw: str) -> Optional[str]:
    """Convertit une date variée en YYYY-MM-DD. Retourne None si parse échoue."""
    if not raw or not HAS_DATEUTIL:
        return None
    raw = raw.strip()
    try:
        # dayfirst=True pour le format français 31/12/2027
        d = date_parser.parse(raw, dayfirst=True, fuzzy=True)
        return d.date().isoformat()
    except Exception:
        return None


def extract_fields(text: str) -> dict:
    """Extrait lot, péremption, ref, dent depuis un texte brut."""
    fields = {"batch_number": None, "expiry_date": None, "reference": None, "tooth": None}
    if not text:
        return fields

    m = _LOT_RE.search(text)
    if m:
        fields["batch_number"] = m.group(1).strip().upper()

    m = _EXPIRY_RE.search(text)
    if m:
        fields["expiry_date"] = normalize_date(m.group(1))

    m = _REF_RE.search(text)
    if m:
        ref_candidate = m.group(1).strip().upper()
        # Évite que le mot "LOT" dans la ligne suivante soit pris comme ref
        if ref_candidate != fields.get("batch_number"):
            fields["reference"] = ref_candidate

    m = _TOOTH_RE.search(text)
    if m:
        fields["tooth"] = m.group(1).strip()

    return fields


# ============================================================
# Comparaison extracted vs expected
# ============================================================

def compare_value(extracted: Optional[str], expected: Optional[str], is_date: bool = False) -> Optional[bool]:
    """
    Retourne :
      - None  : non comparable (l'un des deux manque)
      - True  : match
      - False : différent
    """
    if extracted is None or expected is None or extracted == "" or expected == "":
        return None
    if is_date:
        e_norm = normalize_date(expected) or expected
        x_norm = normalize_date(extracted) or extracted
        return e_norm == x_norm
    return extracted.strip().upper() == expected.strip().upper()


def build_status(matches: dict) -> tuple[str, float]:
    """Calcule status global + score de confiance."""
    values = [v for v in matches.values() if v is not None]
    if not values:
        return "non_lisible", 0.0
    nb_ok = sum(1 for v in values if v is True)
    nb_total = len(values)
    confidence = round(nb_ok / nb_total, 2)
    if any(v is False for v in values):
        return "incoherent", confidence
    if nb_total == 4:  # tous les champs comparables ont matché
        return "ok", 1.0
    return "partial", confidence


# ============================================================
# Main
# ============================================================

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--type-document", default=None)
    ap.add_argument("--expected-batch", default=None)
    ap.add_argument("--expected-expiry", default=None)
    ap.add_argument("--expected-reference", default=None)
    ap.add_argument("--expected-tooth", default=None)
    args = ap.parse_args()

    result = {
        "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "method": "unsupported",
        "extracted": {"batch_number": None, "expiry_date": None, "reference": None, "tooth": None},
        "expected": {
            "batch_number": args.expected_batch or None,
            "expiry_date": args.expected_expiry or None,
            "reference": args.expected_reference or None,
            "tooth": args.expected_tooth or None,
        },
        "matches": {"batch_number": None, "expiry_date": None, "reference": None, "tooth": None},
        "status": "erreur",
        "warnings": [],
        "confidence": 0.0,
        "type_document": args.type_document,
    }

    try:
        if not os.path.exists(args.file):
            result["status"] = "erreur"
            result["warnings"].append(f"fichier introuvable : {args.file}")
            print(json.dumps(result, ensure_ascii=False))
            return 1

        ext = os.path.splitext(args.file)[1].lower()
        if ext == ".pdf":
            text, method, warnings = extract_text_pdf(args.file)
        elif ext in (".jpg", ".jpeg", ".png", ".gif", ".bmp", ".tiff", ".webp"):
            text, method, warnings = extract_text_image(args.file)
        else:
            text, method, warnings = "", "unsupported", [f"extension non supportée : {ext}"]

        result["method"] = method
        result["warnings"].extend(warnings)

        result["extracted"] = extract_fields(text)

        result["matches"]["batch_number"] = compare_value(result["extracted"]["batch_number"], result["expected"]["batch_number"])
        result["matches"]["expiry_date"] = compare_value(result["extracted"]["expiry_date"], result["expected"]["expiry_date"], is_date=True)
        result["matches"]["reference"]   = compare_value(result["extracted"]["reference"],   result["expected"]["reference"])
        result["matches"]["tooth"]       = compare_value(result["extracted"]["tooth"],       result["expected"]["tooth"])

        result["status"], result["confidence"] = build_status(result["matches"])

    except Exception as e:
        result["status"] = "erreur"
        result["warnings"].append(f"exception : {e}")
        result["warnings"].append(traceback.format_exc().splitlines()[-1])

    # Toujours imprimer un JSON valide
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result["status"] != "erreur" else 1


if __name__ == "__main__":
    sys.exit(main())
