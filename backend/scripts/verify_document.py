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
    # 🔤 Sur Windows, Tesseract n'est pas toujours dans le PATH (cf. install winget).
    #    On respecte la var d'env TESSERACT_CMD pour pointer vers le binaire exact.
    _tess_cmd = os.environ.get("TESSERACT_CMD")
    if _tess_cmd and os.path.exists(_tess_cmd):
        pytesseract.pytesseract.tesseract_cmd = _tess_cmd
except Exception:
    HAS_TESSERACT_LIB = False

try:
    from dateutil import parser as date_parser  # type: ignore
    HAS_DATEUTIL = True
except Exception:
    HAS_DATEUTIL = False

# 🖼️ OpenCV pour le pre-processing d'image (greyscale, upscale, binarize) avant OCR.
#    Optionnel : si absent, on tombe sur l'image brute (Tesseract gère, juste moins bien).
try:
    import cv2  # type: ignore
    import numpy as np  # type: ignore
    HAS_OPENCV = True
except Exception:
    HAS_OPENCV = False

# 🎯 rapidfuzz pour matching tolérant aux fautes OCR (O ↔ 0, l ↔ 1, etc.)
try:
    from rapidfuzz import fuzz  # type: ignore
    HAS_RAPIDFUZZ = True
except Exception:
    HAS_RAPIDFUZZ = False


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


def preprocess_image_for_ocr(pil_img: "Image.Image") -> tuple["Image.Image", list[str]]:
    """
    Améliore une image avant OCR : greyscale, upscale, binarisation Otsu.

    Tesseract est optimisé pour ~300 DPI (texte 25-30 px), N&B haut contraste.
    Une photo smartphone moderne fait souvent 4000x3000 mais avec contraste irrégulier
    et résolution insuffisante du texte. Sans cette étape, beaucoup d'images
    "lisibles à l'œil" donnent zéro résultat OCR.

    Si OpenCV est absent, on retourne l'image telle quelle (dégradation gracieuse).
    """
    notes: list[str] = []
    if not HAS_OPENCV:
        return pil_img, notes

    try:
        # PIL → numpy array
        arr = np.array(pil_img.convert("RGB"))
        gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)

        # Upscale x2 si l'image est petite (Tesseract a du mal sous 300 DPI)
        h, w = gray.shape
        if max(h, w) < 1600:
            scale = 2 if max(h, w) < 800 else 1.5
            gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
            notes.append(f"upscale x{scale}")

        # Débruitage léger (préserve les contours)
        gray = cv2.bilateralFilter(gray, d=5, sigmaColor=30, sigmaSpace=30)

        # Binarisation Otsu (seuil auto) — fond blanc, texte noir
        _, binary = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

        # Si l'image est majoritairement noire, on inverse (texte blanc sur fond noir)
        if (binary == 0).sum() > (binary == 255).sum():
            binary = cv2.bitwise_not(binary)
            notes.append("inversion couleurs")

        notes.append("binarisation Otsu")
        return Image.fromarray(binary), notes
    except Exception as e:
        notes.append(f"preprocess échoué : {e}")
        return pil_img, notes


def autorotate_image(pil_img: "Image.Image") -> tuple["Image.Image", Optional[int]]:
    """
    Détecte l'orientation via Tesseract OSD (Orientation & Script Detection)
    et retourne l'image redressée + l'angle appliqué (0/90/180/270).

    Couvre les photos prises en portrait/paysage qui inversent le texte.
    Si OSD échoue (image trop pauvre en texte), on retourne l'image telle quelle.
    """
    if not HAS_TESSERACT_LIB:
        return pil_img, None
    try:
        # OSD demande au minimum quelques caractères ; sur une radio sans texte
        # ça lève une exception qu'on capture proprement.
        osd = pytesseract.image_to_osd(pil_img, config="--psm 0")
        # Format de sortie : "...\nRotate: 90\n..."
        rotate = 0
        for line in osd.split("\n"):
            if line.startswith("Rotate:"):
                rotate = int(line.split(":")[1].strip())
                break
        if rotate in (90, 180, 270):
            # PIL.rotate() est anti-horaire ; OSD donne l'angle horaire à appliquer
            return pil_img.rotate(-rotate, expand=True, fillcolor=(255, 255, 255)), rotate
        return pil_img, 0
    except Exception:
        return pil_img, None


def extract_text_image(path: str) -> tuple[str, str, list[str]]:
    """
    OCR sur une image avec pré-traitement (greyscale, upscale, binarisation, autorotate).
    Si Tesseract n'est pas installé, retourne vide.
    """
    warnings: list[str] = []
    if not HAS_PIL:
        return "", "unsupported", ["Pillow non installé"]
    if not HAS_TESSERACT_LIB:
        return "", "image_meta_only", ["pytesseract non installé"]

    try:
        with Image.open(path) as img:
            # 1️⃣ Auto-rotation via OSD (couvre photos portrait/paysage)
            rotated, angle = autorotate_image(img)
            if angle and angle != 0:
                warnings.append(f"image redressée de {angle}°")

            # 2️⃣ Pre-processing : améliore radicalement les photos floues / petites
            processed, notes = preprocess_image_for_ocr(rotated)
            if notes:
                warnings.append("preprocess : " + ", ".join(notes))

            # 3️⃣ OCR sur l'image processée (haute qualité)
            text = pytesseract.image_to_string(processed, lang="fra+eng")

            # 4️⃣ Si texte vide après preprocess, fallback sur image brute
            #    (le preprocess peut parfois dégrader des images très simples)
            if not text.strip() and processed is not rotated:
                warnings.append("fallback image brute (preprocess vide)")
                text = pytesseract.image_to_string(rotated, lang="fra+eng")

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
    # Couvre : "n° lot", "n° de lot", "lot", "lot n°", "batch", "batch n°",
    #          "batch number", "numéro de lot", "numero de lot" (accent optionnel)
    # ⚠️ Entre label et valeur : [ \t]* (PAS \s*) pour ne pas franchir les sauts de ligne.
    #    Sinon les PDF "rapport machine" (label seul sur une ligne, valeur sur la suivante)
    #    capturent le LABEL suivant à la place de la valeur (ex: "Numéro de lot\nDensité" → "DENSIT").
    # ⚠️ \b après le label pour ne PAS matcher au milieu d'un mot
    #    (ex: "lot" ne doit pas matcher "Loto" et capter "TO" comme valeur).
    # 🌟 Caractère § autorisé dans la valeur : vu en DB ("241219§028/P") sur des lots
    #    importés depuis ancienne app. Idem pour _ : certaines référence ID utilisent _.
    r"(?:n[°ºo]?\s*(?:de\s+)?lot|lot(?:\s*n[°ºo]?)?|batch(?:\s*(?:no\.?|n[°ºo]?|number))?|num[ée]ro\s+(?:de\s+)?lot)\b"
    r"[ \t]*[:\-#]?[ \t]*([A-Z0-9][A-Z0-9\-\./§_]{2,29})",
    re.IGNORECASE,
)
# 🛡️ Mots fréquents en en-têtes de tableaux ou labels — à ignorer comme valeur capturée.
#    Empêche le regex de prendre "DENSITY", "TYPE", "REFERENCE"... à la place du vrai
#    contenu quand le PDF est en layout tabulaire (ex : fiche de pose en colonnes).
_LABEL_BLACKLIST = {
    "TYPE", "TYPES", "REF", "RÉF", "REFERENCE", "RÉFÉRENCE", "REFERENCES",
    "DENSITY", "DENSITE", "DENSITÉ",
    "MANUFACTURER", "FABRICANT",
    "PRODUCT", "PRODUIT",
    "LENGTH", "LONGUEUR", "DIAMETER", "DIAMETRE", "DIAMÈTRE",
    "BATCH", "LOT", "LOTS",
    "EXPIRY", "EXPIRATION", "PEREMPTION", "PÉREMPTION",
    "DESCRIPTION", "DESC",
    "SIZE", "TAILLE",
    "MODEL", "MODELE", "MODÈLE",
    "BRAND", "MARQUE",
    "DATE", "DATES",
    "QTE", "QTY", "QUANTITE", "QUANTITÉ", "QUANTITY",
    "MM", "CM", "G", "MG", "ML",
    "PATIENT", "DOCTOR", "DENTIST", "PRATICIEN",
    "DENT", "TOOTH",
    "TOTAL", "SUBTOTAL",
    "ARTICLE", "ITEM", "ITEMS",
    "CATALOGUE", "CATALOG",
    "ORDER", "COMMANDE", "INVOICE", "FACTURE",
    "NUMBER", "NUMERO", "NUMÉRO", "NO", "N",
}


def _find_first_non_label(pattern: re.Pattern, text: str) -> Optional[str]:
    """
    Itère sur tous les matches du pattern et retourne le premier dont
    la valeur capturée n'est PAS un mot-label (cf. _LABEL_BLACKLIST).

    Utile pour les PDF tabulaires : la 1re occurrence après "Lot" peut être
    l'en-tête de colonne suivante ("DENSITY"), la vraie valeur arrive après.
    """
    for m in pattern.finditer(text):
        candidate = m.group(1).strip().upper()
        if candidate in _LABEL_BLACKLIST:
            continue
        return candidate
    return None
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
    # Idem : [ \t]* pour ne pas franchir un \n + \b pour frontière de mot
    r"(?:péremption|peremption|expir(?:ation|y|e)?|use\s+by|exp\.?|à\s+utiliser\s+avant|"
    r"date\s+limite|date\s+d['']expiration|valable\s+jusqu['']?au)\b"
    r"[ \t]*[:\-]?[ \t]*" + _DATE_TOKEN,
    re.IGNORECASE,
)
_REF_RE = re.compile(
    # \b après les labels courts (ref, reference) pour ne pas matcher dans un mot plus long
    # § et _ acceptés dans la valeur pour les ID systèmes anciens
    r"(?:réf(?:érence)?|r[ée]f|reference|catalog(?:ue)?|cat\.?\s*n[°ºo]?|article|product\s+code|gtin|udi)\b"
    r"[ \t]*[:\-#]?[ \t]*([A-Z0-9][A-Z0-9\-\./§_]{2,29})",
    re.IGNORECASE,
)
_TOOTH_RE = re.compile(
    r"(?:dent|tooth|tooth\s+number|position\s+dentaire|n[°ºo]\s+de\s+dent)\b"
    r"[ \t]*[:\-#]?[ \t]*(\d{1,2})",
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


def normaliser_texte(text: str) -> str:
    """
    Normalise un texte avant extraction.
    - NFKC : équivalences de caractères composés (ç → ç, ﬁ → fi, n° → n°)
    - Remplace les caractères de contrôle invisibles (sauf \n/\t) par espace
    - Remplace les guillemets typographiques par des droits

    Solidifie l'extraction sur des PDF avec encodage exotique (souvent pdfplumber
    sort \x00 ou des accents en surrogate qui font foirer les regex).
    """
    if not text:
        return ""
    import unicodedata
    t = unicodedata.normalize("NFKC", text)
    # Caractères de contrôle (sauf saut de ligne, tab) → espace
    t = "".join(c if (c == "\n" or c == "\t" or unicodedata.category(c)[0] != "C") else " " for c in t)
    # Guillemets typographiques → simple
    t = t.translate({0x2018: 0x27, 0x2019: 0x27, 0x201C: 0x22, 0x201D: 0x22, 0x00A0: 0x20})
    return t


def extract_fields(text: str) -> dict:
    """Extrait lot, péremption, ref, dent depuis un texte brut."""
    fields = {"batch_number": None, "expiry_date": None, "reference": None, "tooth": None}
    if not text:
        return fields
    text = normaliser_texte(text)

    # Lot et référence : on saute les en-têtes de colonnes (DENSITY, TYPE, ...)
    fields["batch_number"] = _find_first_non_label(_LOT_RE, text)

    m = _EXPIRY_RE.search(text)
    if m:
        fields["expiry_date"] = normalize_date(m.group(1))

    ref_candidate = _find_first_non_label(_REF_RE, text)
    # Évite que le mot "LOT" dans la ligne suivante soit pris comme ref
    if ref_candidate and ref_candidate != fields.get("batch_number"):
        fields["reference"] = ref_candidate

    m = _TOOTH_RE.search(text)
    if m:
        fields["tooth"] = m.group(1).strip()

    # 🔬 FALLBACK rapport-machine : si certains champs sont encore null,
    #    tenter le parser ligne-par-ligne (cf. extract_fields_orphan_labels).
    if any(fields[k] is None for k in ("batch_number", "expiry_date", "reference")):
        fallback = extract_fields_orphan_labels(text)
        for k in ("batch_number", "expiry_date", "reference", "tooth"):
            if fields[k] is None and fallback.get(k):
                fields[k] = fallback[k]

    return fields


# Mots-labels qui apparaissent souvent SEULS sur une ligne dans les rapports machine
# (Bien Air, etc.). Quand on en voit un, on cherche la valeur sur les lignes suivantes.
_ORPHAN_LOT_LABELS = (
    "numéro de lot", "numero de lot", "n° de lot", "no de lot", "n de lot",
    "lot n°", "batch number", "batch no", "batch n°",
)
_ORPHAN_EXPIRY_LABELS = (
    "date d'expiration", "date d expiration", "date de péremption", "date de peremption",
    "péremption", "peremption", "expiration", "use by", "valable jusqu'au",
)
_ORPHAN_REF_LABELS = (
    "référence", "reference", "ref.", "réf.", "catalog", "catalogue",
    "product code", "n° catalogue", "no catalogue",
)
_ORPHAN_TOOTH_LABELS = (
    "numéro de dent", "numero de dent", "n° de dent", "position dentaire",
)
# Tous les labels confondus, pour détecter si une ligne est elle-même un label
# (et donc être sautée comme "valeur potentielle")
_ALL_ORPHAN_LABELS = (_ORPHAN_LOT_LABELS + _ORPHAN_EXPIRY_LABELS
                      + _ORPHAN_REF_LABELS + _ORPHAN_TOOTH_LABELS)


def _ligne_est_label_seul(ligne: str, labels: tuple) -> bool:
    """La ligne contient EXACTEMENT un label connu (à la casse près) sans valeur."""
    norme = ligne.strip().lower().rstrip(":-#")
    return norme in [l.lower() for l in labels]


def _ligne_est_un_label_quelconque(ligne: str) -> bool:
    """La ligne ressemble à un label connu (peut avoir une valeur après — on regarde le début)."""
    n = ligne.strip().lower()
    return any(n.startswith(l.lower()) for l in _ALL_ORPHAN_LABELS)


def _premier_token_valeur(ligne: str, kind: str) -> Optional[str]:
    """
    Extrait le premier "token utile" d'une ligne candidate à être une valeur.

    kind : "alphanum" (lot/ref) | "date" | "tooth"
    Retourne None si rien d'exploitable.

    🛡️ Conservateur : pour lot/ref, on EXIGE au moins un chiffre dans le candidat.
       Évite de capter "BIEN AIR" / "COUPLE" / "RAPPORT" comme un n° de lot dans
       les PDF rapport-machine où le vrai lot n'apparaît jamais.
    """
    s = ligne.strip()
    if not s:
        return None
    if kind == "date":
        m = re.search(_DATE_TOKEN, s)
        return normalize_date(m.group(0)) if m else None
    if kind == "tooth":
        m = re.search(r"\b(\d{1,2})\b", s)
        return m.group(1) if m else None
    # alphanum (lot, ref) : on prend le 1er token qui ressemble à une référence
    # Doit contenir AU MOINS UN CHIFFRE (un vrai lot/ref est quasi-toujours alphanumérique)
    for m in re.finditer(r"\b([A-Z0-9§][A-Z0-9§\-\./_]{2,29})\b", s, re.IGNORECASE):
        candidat = m.group(1).upper()
        if candidat in _LABEL_BLACKLIST:
            continue
        if not any(c.isdigit() for c in candidat):
            continue  # mot purement alphabétique → probable label/mot technique
        return candidat
    return None


def extract_fields_orphan_labels(text: str) -> dict:
    """
    Parser fallback pour PDF "rapport machine" où les labels sont seuls sur leur
    ligne et leurs valeurs apparaissent sur des lignes ultérieures (intercalées
    avec d'autres labels).

    Exemple (fiche Bien Air / MIS) :
        Numéro de lot               ← label orphelin
        Densité osseuse 1            ← ligne suivante = autre label, on saute
        Date d'expiration            ← label orphelin
        Couple à l'insertion 4.9 Ncm ← ligne suivante = autre label, on saute

    Stratégie : pour chaque label orphelin, chercher dans les ~5 lignes suivantes
    la première qui n'est pas un label connu et en extraire un token compatible.
    """
    fields = {"batch_number": None, "expiry_date": None, "reference": None, "tooth": None}
    if not text:
        return fields
    lignes = [l for l in text.split("\n")]  # garde les blanches pour l'index

    mappings = (
        ("batch_number", _ORPHAN_LOT_LABELS,    "alphanum"),
        ("expiry_date",  _ORPHAN_EXPIRY_LABELS, "date"),
        ("reference",    _ORPHAN_REF_LABELS,    "alphanum"),
        ("tooth",        _ORPHAN_TOOTH_LABELS,  "tooth"),
    )

    for i, ligne in enumerate(lignes):
        for champ, labels, kind in mappings:
            if fields[champ] is not None:
                continue
            if not _ligne_est_label_seul(ligne, labels):
                continue
            # Cherche dans les 2 lignes suivantes seulement (au-delà → trop loin du label,
            # risque élevé de capter une valeur sans rapport)
            for offset in range(1, 3):
                if i + offset >= len(lignes):
                    break
                ligne_cand = lignes[i + offset]
                if _ligne_est_un_label_quelconque(ligne_cand):
                    continue  # c'est encore un label, on cherche plus loin
                valeur = _premier_token_valeur(ligne_cand, kind)
                if valeur:
                    fields[champ] = valeur
                    break
    return fields


def extract_pdf_tables_as_pairs(path: str) -> str:
    """
    Détecte les tableaux d'un PDF et les sérialise en paires "label: valeur".

    Les fiches de pose mettent souvent les infos en colonnes :
        | Lot     | Density | Reference  |
        | 2026-009| 1.5     | MF7-06420  |

    Le `extract_text()` standard donne :
        Lot Density Reference
        2026-009 1.5 MF7-06420
    → le regex capture "Density" comme valeur de "Lot" (faux positif).

    Cette fonction reconvertit chaque cellule en "<header>: <valeur>" pour
    que le regex retombe sur ses pieds. Retourne "" si aucun tableau lisible.
    """
    if not HAS_PDFPLUMBER:
        return ""
    pairs: list[str] = []
    try:
        with pdfplumber.open(path) as pdf:
            for page in pdf.pages:
                for table in (page.extract_tables() or []):
                    if not table or len(table) < 2:
                        continue
                    headers = [(c or "").strip() for c in table[0]]
                    for row in table[1:]:
                        cells = [(c or "").strip() for c in row]
                        for h, v in zip(headers, cells):
                            # Évite les doublons header=header et les cellules vides
                            if h and v and h.lower() != v.lower():
                                pairs.append(f"{h}: {v}")
    except Exception:
        pass
    return "\n".join(pairs)


# ============================================================
# Comparaison extracted vs expected
# ============================================================

def compare_value(extracted: Optional[str], expected: Optional[str], is_date: bool = False) -> Optional[bool]:
    """
    Retourne :
      - None  : non comparable (l'un des deux manque)
      - True  : match (exact OU tolérance OCR : O↔0, l↔1, S↔5, etc.)
      - False : différent
    """
    if extracted is None or expected is None or extracted == "" or expected == "":
        return None
    if is_date:
        e_norm = normalize_date(expected) or expected
        x_norm = normalize_date(extracted) or extracted
        return e_norm == x_norm

    a = extracted.strip().upper()
    b = expected.strip().upper()
    if a == b:
        return True

    # 🎯 Tolérance erreurs OCR fréquentes : O↔0, I↔1, L↔1, S↔5, B↔8, Z↔2
    #    Normalise les deux côtés vers une forme canonique avant comparaison.
    a_norm = _normaliser_caracteres_ocr(a)
    b_norm = _normaliser_caracteres_ocr(b)
    if a_norm == b_norm:
        return True

    # 🎯 Distance Levenshtein : tolère 1 caractère faux pour 8+ caractères
    if HAS_RAPIDFUZZ and len(b) >= 8:
        ratio = fuzz.ratio(a, b)
        if ratio >= 90:  # max ~1 erreur sur 10
            return True

    return False


# Table de confusion OCR : caractères visuellement proches souvent confondus.
# Tous mappés vers la version chiffre (plus restrictive — un lot/ref a presque
# toujours plus de chiffres que de lettres ambiguës).
_CONFUSION_OCR = str.maketrans({
    "O": "0", "Q": "0", "D": "0",
    "I": "1", "L": "1", "|": "1",
    "Z": "2",
    "S": "5",
    "B": "8",
})


def _normaliser_caracteres_ocr(s: str) -> str:
    """Remplace les caractères ambigus visuellement par leur équivalent chiffre."""
    return s.translate(_CONFUSION_OCR)


def build_status(matches: dict, extracted: Optional[dict] = None, expected: Optional[dict] = None) -> tuple[str, float]:
    """
    Calcule status global + score de confiance.

    3 modes :
      - "lecture"   : aucune valeur attendue fournie (doc hors Fiche de Pose) →
                      l'OCR sert juste à extraire pour affichage, pas à comparer
      - "non_lisible": rien d'extrait, rien à comparer
      - "ok|partial|incoherent" : comparaison avec les valeurs saisies
    """
    has_expected = bool(expected) and any(v for v in expected.values())

    # Mode lecture seule : pas de saisie à confronter
    if not has_expected:
        if not extracted:
            return "non_lisible", 0.0
        nb_extracted = sum(1 for v in extracted.values() if v)
        if nb_extracted == 0:
            return "non_lisible", 0.0
        return "lecture", round(nb_extracted / 4, 2)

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
        "raw_text": "",   # extrait du texte brut (max 500 chars) pour debug visuel côté UI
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

        # 🔬 Pour les PDF, on tente aussi d'extraire les tableaux et de les sérialiser
        #    en "label: valeur" → corrige les fiches de pose en layout colonnes où
        #    extract_text() colle l'en-tête de colonne juste après le label.
        if ext == ".pdf":
            table_pairs = extract_pdf_tables_as_pairs(args.file)
            if table_pairs:
                text = table_pairs + "\n" + text
                result["warnings"].append("tableaux détectés — extraction enrichie")

        result["extracted"] = extract_fields(text)
        # 🔍 Préserve un extrait du texte brut pour que l'UI puisse afficher
        #    "voici ce que l'OCR a vraiment lu" — utile pour diagnostiquer un échec.
        if text:
            result["raw_text"] = text.strip()[:500]

        result["matches"]["batch_number"] = compare_value(result["extracted"]["batch_number"], result["expected"]["batch_number"])
        result["matches"]["expiry_date"] = compare_value(result["extracted"]["expiry_date"], result["expected"]["expiry_date"], is_date=True)
        result["matches"]["reference"]   = compare_value(result["extracted"]["reference"],   result["expected"]["reference"])
        result["matches"]["tooth"]       = compare_value(result["extracted"]["tooth"],       result["expected"]["tooth"])

        result["status"], result["confidence"] = build_status(
            result["matches"], result["extracted"], result["expected"]
        )

    except Exception as e:
        result["status"] = "erreur"
        result["warnings"].append(f"exception : {e}")
        result["warnings"].append(traceback.format_exc().splitlines()[-1])

    # Toujours imprimer un JSON valide
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result["status"] != "erreur" else 1


if __name__ == "__main__":
    sys.exit(main())
