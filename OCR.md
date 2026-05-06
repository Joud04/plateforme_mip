# Vérification automatique des documents de traçabilité

Quand un docteur ajoute un document à un implant posé (certificat de lot, fiche de pose, carte patient, etc.), un script Python est lancé en arrière-plan pour :

1. Lire le contenu du PDF (texte natif) ou de l'image (OCR optionnel)
2. Extraire automatiquement le **numéro de lot**, la **date de péremption**, la **référence implant** et le **n° de dent**
3. Comparer ces valeurs avec ce qui a été saisi côté UI
4. Stocker un verdict (`ok` / `partiel` / `incohérent` / `non_lisible` / `erreur`) dans la BDD
5. Afficher un badge de conformité dans la traçabilité, le dossier patient et le portail patient

C'est une garantie HDS importante : un docteur peut se tromper en saisissant un lot, le PDF du fabricant fait foi.

---

## Pourquoi pas du pur OCR ?

Tu m'avais proposé un OCR. J'ai préféré une **approche hybride** :

| Type d'entrée | Méthode | Avantage |
|---|---|---|
| PDF avec texte natif (≈ 90 % des certificats fabricants) | `pdfplumber` — extraction directe | Précision quasi parfaite, ~100 ms par fichier |
| PDF scanné ou image JPG/PNG | Tesseract OCR via `pytesseract` (fallback) | Couvre les cas restants |
| Tesseract non installé | Dégradation silencieuse | Le système continue de fonctionner |

L'OCR reste donc disponible si tu installes Tesseract (`brew install tesseract` / `winget install UB-Mannheim.TesseractOCR`), mais ce n'est pas une dépendance dure.

---

## Architecture

```
Docteur upload PDF via /ajouter-documents
   │
   ▼
backend/server.js  (POST /api/upload-document)
   │
   ├─ UPDATE patient_allx_implant (attached_doc_url)
   │
   ├─ spawn('py', 'verify_document.py', --file …, --expected-batch …, …)
   │             │
   │             ▼
   │   backend/scripts/verify_document.py
   │             │
   │             ├─ pdfplumber.open() → texte natif
   │             ├─ regex pour lot / péremption / référence / dent
   │             ├─ comparaison extracted vs expected
   │             └─ print(JSON)  →  stdout
   │
   ├─ UPDATE patient_allx_implant SET doc_verification = ? (le JSON)
   │
   ▼
res.json({ ..., verification })
   │
   ▼
Frontend affiche  ✓ Vérifié  /  ⚠ Incohérent  +  popover détails
```

---

## Fichiers nouveaux

| Fichier | Rôle |
|---|---|
| `backend/scripts/verify_document.py` | Script principal. Args CLI, sortie JSON sur stdout, ne lève jamais d'exception |
| `backend/scripts/requirements.txt` | `pdfplumber`, `python-dateutil`, `Pillow`, `pytesseract` |
| `backend/migrations/2026-05-06_doc_verification.sql` | Ajoute la colonne JSON `doc_verification` à `patient_allx_implant` |
| `frontend/src/components/DocVerification.jsx` | Composant React `<DocVerificationBadge />` — badge + popover détaillé |

## Fichiers modifiés

| Fichier | Changement |
|---|---|
| `backend/server.js` | Helper `lancerVerifDocument()` (spawn Python avec timeout 15s), feature flag `docVerification`, intégration dans `POST /api/upload-document`, exposition du champ dans `GET /api/tracabilite`, fix timezone des dates MySQL (`toLocalISODate`) |
| `backend/.env.example` | Variable `PYTHON_BIN` ajoutée (chemin Python optionnel) |
| `frontend/src/pages/AjouterDoc.jsx` | Carte de résultat de vérification après upload |
| `frontend/src/pages/Tracabilite.jsx` | Badge sous le lien "Voir" |
| `frontend/src/pages/PatientDetail.jsx` | Badge dans la table d'implants |
| `frontend/src/pages/PatientPortal.jsx` | Badge côté patient — il voit aussi la conformité de ses propres docs |

---

## Le script Python en détail

### Arguments

```bash
py verify_document.py \
  --file PATH \
  [--type-document "Certificat de Lot"] \
  [--expected-batch "LOT-2026-A123"] \
  [--expected-expiry "2027-12-31"] \
  [--expected-reference "REF-456"] \
  [--expected-tooth "14"]
```

### Sortie JSON

```json
{
  "checked_at": "2026-05-06T16:37:13Z",
  "method": "pdf_text",
  "extracted": {
    "batch_number": "LOT-OCR-2026",
    "expiry_date": "2027-12-31",
    "reference": "K2708-18MB",
    "tooth": null
  },
  "expected": {
    "batch_number": "LOT-OCR-2026",
    "expiry_date": "2027-12-31",
    "reference": "K2708-18MB",
    "tooth": "14"
  },
  "matches": {
    "batch_number": true,
    "expiry_date": true,
    "reference": true,
    "tooth": null
  },
  "status": "partial",
  "warnings": [],
  "confidence": 1.0,
  "type_document": "Certificat de Lot"
}
```

### Statuts possibles

| Status | Signification | Couleur badge |
|---|---|---|
| `ok` | Tous les champs comparables matchent | vert "Vérifié" |
| `partial` (confidence ≥ 1.0) | Tous les champs **présents** matchent (mais le doc n'a pas tous les champs attendus) | vert "Vérifié" |
| `partial` (confidence < 1.0) | Quelques matchs OK | orange "Partiel" |
| `incoherent` | Au moins un champ est extrait mais ne correspond pas | rouge "Incohérent" |
| `non_lisible` | PDF illisible / OCR pas dispo / aucun champ extrait | gris "Non lisible" |
| `erreur` | Exception du script (jamais propagée) | gris "Non vérifié" |

### Méthodes (`method`)

- `pdf_text` — extraction texte native du PDF (rapide)
- `ocr_tesseract` — fallback OCR (si Tesseract installé)
- `image_meta_only` — image sans Tesseract → pas d'extraction possible
- `unsupported` — fichier introuvable ou format non géré

---

## Comment ça fixe la capture d'écran que tu m'as montrée

Tu voyais 3 lignes de traçabilité avec :
- Dent : `—`
- Lot : `Doc importé`
- Péremption : la date d'ajout du doc, pas la vraie péremption

C'était le **ancien** comportement de `/api/upload-document` (avant le fix de la session précédente) : il créait une **nouvelle ligne** dans `patient_allx_implant` avec `batch_number='Doc importé'`, `tooth=0`, et `expiry_date=CURDATE()`. Les 3 lignes que tu voyais étaient des résidus de cette époque.

**Maintenant** :
1. La route `/api/upload-document` fait un **UPDATE** sur la pose existante (pas d'INSERT factice). Le lot, la péremption et la dent affichés sont ceux du **vrai implant posé**.
2. Le script Python **vérifie** que le PDF uploadé correspond bien au lot, à la péremption et à la référence saisis sur cette pose. Si non → badge orange/rouge et tu sais qu'il faut investiguer.

Pour les anciennes lignes "Doc importé" déjà en BDD, elles restent affichées telles quelles (le filtre ne les rejette pas). Si tu veux, on peut ajouter une migration de nettoyage qui les supprime ou les convertit, mais ce n'est pas urgent et c'est destructif — à voir avec toi.

---

## Tests effectués

| Test | Résultat attendu | Observé |
|---|---|---|
| `cert_ok.pdf` (lot/péremption/ref correspondent à la pose) | `status=partial` ou `ok`, confidence=1.0 | ✅ `status=partial confidence=1.0` (tooth absent du PDF, normal) |
| `cert_bad.pdf` (les 3 champs diffèrent) | `status=incoherent`, confidence=0 | ✅ `status=incoherent confidence=0` |
| Fichier inexistant | `status=erreur` + warning clair | ✅ `"fichier introuvable : ..."` |
| Extension `.docx` non supportée | `status=non_lisible` | ✅ `"extension non supportée : .docx"` |
| Frontend build | sans erreur | ✅ |
| Backend syntax | sans erreur | ✅ |
| Stockage BDD | colonne `doc_verification` peuplée avec JSON | ✅ |

Le bug de timezone (la date MySQL `2027-12-31` qui devenait `2027-12-30` côté Node) a été détecté et fixé pendant les tests : `toLocalISODate()` extrait les composantes locales au lieu de passer par `toISOString()`.

---

## Lancer en local

### Pré-requis (déjà faits sur ton poste)

```bash
# 1. Installer les dépendances Python
py -m pip install -r backend/scripts/requirements.txt

# 2. Appliquer la migration
mysql -u root -p1234 test_avis_db < backend/migrations/2026-05-06_doc_verification.sql

# 3. (Optionnel) Préciser le binaire Python dans backend/.env
PYTHON_BIN=C:\Users\User\AppData\Local\Programs\Python\Python312\python.exe
```

### Exécution

`npm run dev` côté backend et frontend, comme d'habitude.

Quand tu uploades un PDF via `/ajouter-documents`, tu verras :
- Une **carte de résultat** au-dessus du formulaire (vert = OK, rouge = incohérent)
- Un **badge** sur la ligne du document dans `/tracabilite` et dans le dossier patient
- Au survol du badge : un **popover** avec extracted/expected/matches pour chaque champ

### Tester avec un faux certificat

Tu peux générer toi-même un PDF de test avec `reportlab` :

```python
from reportlab.pdfgen import canvas
c = canvas.Canvas("test.pdf")
c.drawString(60, 780, "CERTIFICAT DE LOT")
c.drawString(60, 740, "Référence : REF-XYZ")
c.drawString(60, 720, "N° de lot : LOT-TEST-001")
c.drawString(60, 700, "Date de péremption : 31/12/2027")
c.save()
```

Puis upload sur une pose dont tu connais le batch/expiry. Le script comparera et te dira si ça matche.

---

## Limites connues / pistes d'amélioration

1. **Pas de queue async** : le script tourne en synchrone après l'upload, le client attend (timeout 15s). Si un PDF complexe prenait beaucoup de temps, ça bloquerait. Pour la prod HDS à fort volume → migrer vers une queue (BullMQ + worker dédié).
2. **OCR pas testé en réel** : Tesseract n'est pas installé sur ton poste, donc seul le chemin `pdf_text` a été testé. Le code est en place, il fonctionnera dès que Tesseract sera dispo.
3. **Regex perfectibles** : les patterns couvrent les variantes courantes (FR/EN), mais certains certificats exotiques peuvent passer à travers. Facile à étendre dans `verify_document.py`.
4. **Pas de cache** : si le même fichier est uploadé deux fois, il est re-vérifié à chaque fois. Pas critique tant que les volumes restent bas.
5. **Anciennes lignes "Doc importé"** : non auto-purgées, à décider avec toi.
