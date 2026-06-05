#!/usr/bin/env python3
"""
Tests d'intégration pour verify_document.py.

Objectif : garantir qu'aucune amélioration ne casse les comportements existants.
Le script s'enrichit au fur et à mesure des phases de blindage de l'OCR.

Lancer : python test_verify_document.py
"""
from __future__ import annotations
import sys
import os
import json
import shutil
import tempfile
import subprocess
from pathlib import Path

SCRIPT = Path(__file__).parent / "verify_document.py"
PYTHON = sys.executable
# 🔤 Tesseract cross-plateforme : binaire système (Linux/conteneur via PATH) sinon
#    chemin Windows explicite. tessdata : fourni par les paquets apt sous Linux
#    (pas de prefix nécessaire), dossier local sous Windows.
TESS_CMD = os.environ.get("TESSERACT_CMD") or shutil.which("tesseract") or r"C:\Program Files\Tesseract-OCR\tesseract.exe"
TESSDATA = os.environ.get("TESSDATA_PREFIX") or r"C:\Users\User\OneDrive\Desktop\plateforme\backend\tessdata"

ANSI_OK = "\033[92m"
ANSI_KO = "\033[91m"
ANSI_END = "\033[0m"


def run_extract(text: str) -> dict:
    """Appelle extract_fields() directement (sans passer par un fichier)."""
    sys.path.insert(0, str(SCRIPT.parent))
    import importlib
    import verify_document
    importlib.reload(verify_document)
    return verify_document.extract_fields(text)


def run_script(file_path: str, **expected) -> dict:
    """Appelle le script complet sur un fichier réel (PDF/PNG)."""
    args = [PYTHON, str(SCRIPT), "--file", file_path]
    for k, v in expected.items():
        args.extend([f"--expected-{k.replace('_', '-')}", str(v)])
    env = os.environ.copy()
    # On ne pousse ces variables que si les chemins existent réellement (sinon on
    # laisse pytesseract trouver le binaire via le PATH et tessdata par défaut).
    if TESS_CMD and os.path.exists(TESS_CMD):
        env["TESSERACT_CMD"] = TESS_CMD
    if TESSDATA and os.path.isdir(TESSDATA):
        env["TESSDATA_PREFIX"] = TESSDATA
    env["PYTHONIOENCODING"] = "utf-8"
    proc = subprocess.run(args, capture_output=True, text=True, env=env, timeout=60, encoding="utf-8")
    out = proc.stdout.strip().split("\n")[-1]
    return json.loads(out)


# ============================================================
# Cas de tests
# ============================================================

def assertEqual(actual, expected, label):
    if actual == expected:
        print(f"  {ANSI_OK}OK{ANSI_END}  {label}")
        return True
    print(f"  {ANSI_KO}KO{ANSI_END}  {label}")
    print(f"        attendu : {expected!r}")
    print(f"        obtenu  : {actual!r}")
    return False


def test_regex_baseline():
    """Régression : les 5 cas qui marchaient avant le blindage."""
    print("\n=== REGRESSION extract_fields (sans fichier) ===")
    ok = True

    # Cas 1 : layout tabulaire brut (le bug DENSIT) - doit retourner None partout sauf
    # éventuellement des champs auto-extraits. La blacklist empêche les faux positifs.
    r = run_extract("Lot Density Reference Type\n2026-009 1.5 MF7-06420 Screw")
    ok &= assertEqual(r.get("batch_number"), None, "Cas 1 (tabulaire brut) : batch_number = None")
    ok &= assertEqual(r.get("reference"), None, "Cas 1 (tabulaire brut) : reference = None")

    # Cas 2 : avec paires extraites (simulation extract_pdf_tables_as_pairs)
    r = run_extract("Lot: 2026-009\nReference: MF7-06420\nDensity: 1.5\nType: Screw")
    ok &= assertEqual(r.get("batch_number"), "2026-009", "Cas 2 (paires extraites) : batch_number")
    ok &= assertEqual(r.get("reference"), "MF7-06420", "Cas 2 (paires extraites) : reference")

    # Cas 3 : layout normal sans accent
    r = run_extract("Numero de lot : ABC-12345\nReference : MF7-06420\nPeremption : 31/12/2027\nDent : 14")
    ok &= assertEqual(r.get("batch_number"), "ABC-12345", "Cas 3 (sans accent) : batch_number")
    ok &= assertEqual(r.get("expiry_date"), "2027-12-31", "Cas 3 (sans accent) : expiry_date")
    ok &= assertEqual(r.get("tooth"), "14", "Cas 3 (sans accent) : tooth")

    # Cas 4 : avec accents FR
    r = run_extract("N° de lot : XYZ789\nRéférence : ABC-001\nPéremption : 12/2028")
    ok &= assertEqual(r.get("batch_number"), "XYZ789", "Cas 4 (accents FR) : batch_number")
    ok &= assertEqual(r.get("reference"), "ABC-001", "Cas 4 (accents FR) : reference")

    # Cas 5 : lot court 5 chars
    r = run_extract("Lot: AB123\nReference: REF-99")
    ok &= assertEqual(r.get("batch_number"), "AB123", "Cas 5 (lot 5 chars) : batch_number")

    # Cas 6 : labels seuls sur ligne (PDF rapport machine type Bien Air, fix anti cross-line)
    r = run_extract("Numero de lot\nDensite osseuse 1\nDate d'expiration\nDent 14")
    ok &= assertEqual(r.get("batch_number"), None, "Cas 6 (label seul) : batch_number = None (anti DENSIT)")
    ok &= assertEqual(r.get("tooth"), "14", "Cas 6 (label seul) : tooth = 14 (label+valeur sur même ligne)")

    return ok


def test_build_status():
    """Régression sur build_status — les transitions de statut sont critiques."""
    print("\n=== REGRESSION build_status ===")
    sys.path.insert(0, str(SCRIPT.parent))
    import importlib
    import verify_document
    importlib.reload(verify_document)
    bs = verify_document.build_status

    ok = True

    nulls = {"batch_number": None, "expiry_date": None, "reference": None, "tooth": None}

    # A : aucune saisie, aucune extraction → non_lisible
    r = bs(nulls, nulls, nulls)
    ok &= assertEqual(r, ("non_lisible", 0.0), "A. aucune saisie + 0 extrait")

    # B : aucune saisie, 2 champs extraits → lecture 50%
    extracted = {"batch_number": "ABC", "expiry_date": "2027-01-01", "reference": None, "tooth": None}
    r = bs(nulls, extracted, nulls)
    ok &= assertEqual(r, ("lecture", 0.5), "B. aucune saisie + 2 extraits")

    # C : 1 saisie matchée → partial confidence 1
    matches = {"batch_number": True, "expiry_date": None, "reference": None, "tooth": None}
    extracted = {"batch_number": "ABC", "expiry_date": None, "reference": None, "tooth": None}
    expected = {"batch_number": "ABC", "expiry_date": None, "reference": None, "tooth": None}
    r = bs(matches, extracted, expected)
    ok &= assertEqual(r, ("partial", 1.0), "C. 1 saisie matchée")

    # D : 2 saisies, 1 OK 1 KO → incoherent 50%
    matches = {"batch_number": True, "expiry_date": False, "reference": None, "tooth": None}
    extracted = {"batch_number": "ABC", "expiry_date": "2025", "reference": None, "tooth": None}
    expected = {"batch_number": "ABC", "expiry_date": "2027", "reference": None, "tooth": None}
    r = bs(matches, extracted, expected)
    ok &= assertEqual(r, ("incoherent", 0.5), "D. 2 saisies, 1 KO")

    # E : aucune saisie, 4/4 extraits → lecture 100%
    extracted = {"batch_number": "X", "expiry_date": "Y", "reference": "Z", "tooth": "14"}
    r = bs(nulls, extracted, nulls)
    ok &= assertEqual(r, ("lecture", 1.0), "E. aucune saisie + 4 extraits")

    return ok


def _police(taille):
    """Charge une vraie police TrueType pour que Tesseract puisse lire l'image générée.
    La police bitmap par défaut de PIL est illisible par l'OCR : on essaie plusieurs
    polices courantes (Arial, DejaVu, Liberation) selon l'OS, avec repli bitmap."""
    from PIL import ImageFont
    for chemin in (
        "arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        "DejaVuSans.ttf",
        "C:\\Windows\\Fonts\\arial.ttf",
    ):
        try:
            return ImageFont.truetype(chemin, taille)
        except Exception:
            continue
    return ImageFont.load_default()


def test_full_pipeline_image():
    """Régression : pipeline complet sur une image PNG générée propre."""
    print("\n=== REGRESSION pipeline complet (PNG net) ===")
    ok = True

    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        print(f"  {ANSI_KO}SKIP{ANSI_END}  PIL absent — test ignoré")
        return True

    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as f:
        png_path = f.name

    try:
        img = Image.new("RGB", (700, 280), "white")
        d = ImageDraw.Draw(img)
        font = _police(22)
        for i, line in enumerate(["Fiche de pose", "N de lot : 2026-009",
                                  "Reference : MF7-06420", "Peremption : 31/12/2027",
                                  "Dent : 14"]):
            d.text((20, 20 + i * 45), line, fill="black", font=font)
        img.save(png_path)

        result = run_script(png_path, batch="2026-009", tooth="14")
        ok &= assertEqual(result["method"], "ocr_tesseract", "PNG net : method = ocr_tesseract")
        ok &= assertEqual(result["extracted"]["batch_number"], "2026-009", "PNG net : batch extrait")
        ok &= assertEqual(result["matches"]["batch_number"], True, "PNG net : batch matché")
        ok &= assertEqual(result["matches"]["tooth"], True, "PNG net : tooth matché")
    finally:
        try: os.unlink(png_path)
        except Exception: pass
    return ok


def test_phase2_photo_degradee():
    """Phase 2 : pre-processing OpenCV permet d'OCR-er des photos petites/bruitées."""
    print("\n=== PHASE 2 photo dégradée (pre-processing) ===")
    ok = True

    try:
        from PIL import Image, ImageDraw, ImageFont, ImageFilter
    except ImportError:
        print(f"  {ANSI_KO}SKIP{ANSI_END}  PIL absent")
        return True

    # Image volontairement petite (400x250) avec léger flou — sans pre-processing
    # Tesseract retourne souvent du texte tronqué ou rien
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as f:
        png_path = f.name

    try:
        img = Image.new("RGB", (400, 250), (245, 243, 235))
        d = ImageDraw.Draw(img)
        font = _police(14)
        for i, line in enumerate(["Fiche pose dentaire",
                                  "N de lot : LOT-PHOTO-789",
                                  "Reference : XYZ-12345",
                                  "Dent : 21"]):
            d.text((15, 25 + i * 30), line, fill=(60, 55, 50), font=font)
        # Flou léger pour simuler photo smartphone main levée
        img = img.filter(ImageFilter.GaussianBlur(radius=0.8))
        img.save(png_path)

        result = run_script(png_path, batch="LOT-PHOTO-789", tooth="21")
        # Au minimum on attend le batch ou la dent extraits
        extracted_count = sum(1 for v in result["extracted"].values() if v)
        ok &= assertEqual(
            extracted_count >= 1, True,
            f"Photo dégradée 400x250+flou : au moins 1 champ extrait (obtenu : {extracted_count})"
        )
        # On vérifie que le pre-processing a tourné via les warnings
        has_preprocess = any("preprocess" in w for w in result.get("warnings", []))
        ok &= assertEqual(has_preprocess, True, "Photo dégradée : pre-processing notifié dans warnings")
    finally:
        try: os.unlink(png_path)
        except Exception: pass

    return ok


def test_phase3_rotation():
    """Phase 3 : OSD détecte et corrige les rotations 90/180/270°."""
    print("\n=== PHASE 3 auto-rotation OSD ===")
    ok = True

    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        print(f"  {ANSI_KO}SKIP{ANSI_END}  PIL absent")
        return True

    # Image avec beaucoup de texte (OSD a besoin d'un minimum pour détecter)
    img = Image.new("RGB", (1000, 700), "white")
    d = ImageDraw.Draw(img)
    font = _police(28)
    lignes = [
        "FICHE DE POSE DENTAIRE",
        "Patient: Jean Dupont",
        "Date: 15/05/2026",
        "Numero de lot: LOT-ROTATE-456",
        "Reference implant: REF-XYZ-789",
        "Date d'expiration: 31/12/2028",
        "Position dent: 24",
        "Praticien: Dr Martin",
    ]
    for i, l in enumerate(lignes):
        d.text((50, 60 + i * 60), l, fill="black", font=font)

    # On tourne de 90° (image en paysage)
    img_rotated = img.rotate(-90, expand=True, fillcolor=(255, 255, 255))

    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as f:
        png_path = f.name
    try:
        img_rotated.save(png_path)
        result = run_script(png_path, batch="LOT-ROTATE-456", tooth="24")

        was_rotated = any("redressée" in w for w in result.get("warnings", []))
        ok &= assertEqual(was_rotated, True, "Image 90° : OSD a détecté et redressé")
        ok &= assertEqual(
            result["matches"]["batch_number"], True,
            f"Image 90° après redressement : batch matché (extrait : {result['extracted']['batch_number']!r})"
        )
    finally:
        try: os.unlink(png_path)
        except Exception: pass
    return ok


def test_phase4_orphan_labels():
    """Phase 4 : fallback ligne-par-ligne pour PDF rapport machine."""
    print("\n=== PHASE 4 labels orphelins (fallback) ===")
    ok = True

    # Cas A : label seul + valeur sur ligne suivante (PDF rapport bien formé)
    texte_a = """Numero de lot
ABC-12345
Date d'expiration
31/12/2027
Reference
MF7-06420"""
    r = run_extract(texte_a)
    ok &= assertEqual(r.get("batch_number"), "ABC-12345", "A. Label seul + valeur ligne suivante : batch")
    ok &= assertEqual(r.get("expiry_date"), "2027-12-31", "A. Label seul + valeur ligne suivante : expiry")
    ok &= assertEqual(r.get("reference"), "MF7-06420", "A. Label seul + valeur ligne suivante : ref")

    # Cas B : PDF Bien Air style — labels orphelins MAIS valeurs absentes ailleurs
    # → fallback ne doit RIEN inventer
    texte_b = """Numero de lot
Densite osseuse 1
Date d'expiration
Couple a l'insertion 4.9 Ncm
Bien Air France Rapport"""
    r = run_extract(texte_b)
    ok &= assertEqual(r.get("batch_number"), None, "B. PDF Bien Air style : batch reste None (pas BIEN ni COUPLE)")
    ok &= assertEqual(r.get("reference"), None,    "B. PDF Bien Air style : ref reste None")

    # Cas C : layout normal — fallback ne doit pas écraser ce que le regex a trouvé
    texte_c = "Numero de lot : VRAI-LOT-001\nReference : VRAI-REF-002"
    r = run_extract(texte_c)
    ok &= assertEqual(r.get("batch_number"), "VRAI-LOT-001", "C. Layout normal : regex prime sur fallback")
    ok &= assertEqual(r.get("reference"),    "VRAI-REF-002", "C. Layout normal : ref correcte")

    return ok


def test_phase5_regex_enrichies():
    """Phase 5 : caractères § / _, accents cassés, normalisation Unicode."""
    print("\n=== PHASE 5 regex enrichies + normalisation Unicode ===")
    ok = True

    # Cas A : lot avec § (vu en DB sur ancienne app)
    r = run_extract("Numero de lot : 241219§028/P\nReference : MF7-06420")
    ok &= assertEqual(r.get("batch_number"), "241219§028/P", "A. Lot avec § : extrait correctement")
    ok &= assertEqual(r.get("reference"), "MF7-06420", "A. Ref toujours OK")

    # Cas B : lot avec _ (ID systèmes)
    r = run_extract("Lot: BATCH_2026_001\nReference: REF_XYZ_01")
    ok &= assertEqual(r.get("batch_number"), "BATCH_2026_001", "B. Lot avec _ : extrait correctement")
    ok &= assertEqual(r.get("reference"), "REF_XYZ_01", "B. Ref avec _ : extrait correctement")

    # Cas C : variantes labels (Réf court, GTIN, UDI)
    r = run_extract("Réf : ABC-001\nUDI: GTIN12345")
    ok &= assertEqual(r.get("reference"), "ABC-001", "C. Réf court : extrait")

    # Cas D : caractères de contrôle (simule encodage pdfplumber cassé)
    texte_cassé = "Numero\x00de lot : LOT-CTRL-456\nReference\x07: REF\x00789"
    r = run_extract(texte_cassé)
    ok &= assertEqual(r.get("batch_number"), "LOT-CTRL-456", "D. Caractères de contrôle nettoyés : batch")

    # Cas E : guillemets typographiques (ex: « date d'expiration »)
    r = run_extract("Date d’expiration : 31/12/2027")
    ok &= assertEqual(r.get("expiry_date"), "2027-12-31", "E. Apostrophe typographique : expiry")

    # Cas F : espace insécable (NBSP, U+00A0) entre label et valeur
    # Fréquent dans les PDF générés par Word, pdfplumber le préserve, regex échoue
    r = run_extract("Numero de lot : NBSP-LOT-001")
    ok &= assertEqual(r.get("batch_number"), "NBSP-LOT-001", "F. NBSP normalisé en espace : batch")

    # Cas G : non-régression — sans § le test précédent
    r = run_extract("Numero de lot : ABC-12345\nReference : MF7-06420")
    ok &= assertEqual(r.get("batch_number"), "ABC-12345", "G. Non-régression sans §")

    return ok


def test_phase6_matching_tolerant():
    """Phase 6 : compare_value tolère les erreurs OCR fréquentes (O↔0, I↔1, ...)."""
    print("\n=== PHASE 6 matching tolérant aux fautes OCR ===")
    sys.path.insert(0, str(SCRIPT.parent))
    import importlib
    import verify_document
    importlib.reload(verify_document)
    cv = verify_document.compare_value

    ok = True

    # Cas exact : non-régression
    ok &= assertEqual(cv("MF7-06420", "MF7-06420"), True, "A. Match exact")

    # Confusion O ↔ 0 (Tesseract sur certaines polices)
    ok &= assertEqual(cv("MF7-O6420", "MF7-06420"), True, "B. O lu au lieu de 0")
    ok &= assertEqual(cv("MF7-O642O", "MF7-06420"), True, "C. Plusieurs O au lieu de 0")

    # Confusion I/L ↔ 1
    ok &= assertEqual(cv("LOT-I23-456", "LOT-123-456"), True, "D. I lu au lieu de 1")
    ok &= assertEqual(cv("LOT-L23", "LOT-123"), True, "E. L lu au lieu de 1")

    # Confusion S ↔ 5
    ok &= assertEqual(cv("ABC-S00-1", "ABC-500-1"), True, "F. S lu au lieu de 5")

    # Confusion B ↔ 8
    ok &= assertEqual(cv("XYZ-B00", "XYZ-800"), True, "G. B lu au lieu de 8")

    # Vraies différences : doivent rester False
    ok &= assertEqual(cv("MF7-06420", "MF7-99999"), False, "H. Vraies différences : False")
    ok &= assertEqual(cv("LOT-AAA", "LOT-BBB"), False, "I. Lots clairement différents : False")

    # Cas vides : None
    ok &= assertEqual(cv(None, "MF7"), None, "J. Extracted None → None")
    ok &= assertEqual(cv("MF7", None), None, "K. Expected None → None")

    # Levenshtein : 1 char faux sur 12+ acceptable
    ok &= assertEqual(cv("BATCH-2026-X09", "BATCH-2026-009"), True, "L. 1 char faux sur 14 (Levenshtein)")

    # Trop de fautes : refus
    ok &= assertEqual(cv("BATCH-AAAA", "BATCH-2026"), False, "M. Trop différent : False")

    return ok


# ============================================================
# Runner
# ============================================================

def main():
    print(f"\n{'='*60}")
    print(f"TESTS verify_document.py")
    print(f"{'='*60}")

    suites = [
        ("Régression extract_fields", test_regex_baseline),
        ("Régression build_status",   test_build_status),
        ("Régression pipeline image", test_full_pipeline_image),
        ("Phase 2 : photo dégradée",  test_phase2_photo_degradee),
        ("Phase 3 : auto-rotation",   test_phase3_rotation),
        ("Phase 4 : labels orphelins", test_phase4_orphan_labels),
        ("Phase 5 : regex enrichies",  test_phase5_regex_enrichies),
        ("Phase 6 : matching tolérant", test_phase6_matching_tolerant),
    ]

    total = 0
    failed = 0
    for name, suite in suites:
        try:
            ok = suite()
        except Exception as e:
            print(f"\n  {ANSI_KO}EXCEPTION dans {name}{ANSI_END}: {e}")
            ok = False
        total += 1
        if not ok:
            failed += 1

    print(f"\n{'='*60}")
    if failed == 0:
        print(f"{ANSI_OK}OK{ANSI_END}  {total}/{total} suites passent")
        return 0
    else:
        print(f"{ANSI_KO}KO{ANSI_END}  {failed}/{total} suites en échec")
        return 1


if __name__ == "__main__":
    sys.exit(main())
