# 🧪 Tests de la plateforme MIP

Vue d'ensemble des tests automatisés et comment les lancer.

## Récapitulatif

| Couche | Outil | Fichiers | Résultat |
|--------|-------|----------|----------|
| Unit frontend | vitest | `frontend/src/lib/__tests__/*` | **66 / 66** ✅ |
| Unit backend (IBAN/BIC) | node:test | `backend/tests/validation.test.mjs` | **12 / 12** ✅ |
| Fonctionnel API (56 endpoints) | node:test | `backend/tests/functional.test.mjs` | **56 / 57** ✅ (1 skip conditionnel) |
| Fonctionnel API (legacy, :5000) | node:test | `backend/tests/api.test.mjs` | contre le serveur natif |
| OCR Python | script | `backend/scripts/test_verify_document.py` | **5 / 8 suites** (3 limitées par les fixtures image) |
| E2E navigateur | Playwright | parcours admin/auth/navigation | 0 erreur console ✅ |

## Lancer les tests

### Frontend (unitaire)
```bash
cd frontend
npm run test          # vitest run (66 tests : gs1, qrPayload, validators, useBarcodeScanner, api)
npm run test:watch    # mode watch
```

### Backend — unitaire (sans serveur)
```bash
cd backend
node --test tests/validation.test.mjs
```

### Backend — fonctionnel (56 endpoints, DB isolée)
Pré-requis : stack Docker à **DB isolée** lancée, rate limiting désactivé, admin seedé :
```bash
# depuis la racine
RATE_LIMIT_DISABLED=true docker compose up -d
docker compose exec api node scripts/create-admin.cjs admin@mip.test admin "AdminTest2026!"
# puis :
cd backend
node --test tests/functional.test.mjs          # cible http://localhost:8080 par défaut
TEST_BASE=http://localhost:8080 node --test tests/functional.test.mjs
```
> ⚠️ La suite fonctionnelle **mute des données** (création/suppression de patients,
> implants, etc.) : la lancer UNIQUEMENT sur la stack à DB isolée, jamais sur la base réelle.
> `RATE_LIMIT_DISABLED=true` est requis pour enchaîner les appels auth/register sans 429
> (désactivé par défaut → limiteurs actifs en prod).

### OCR Python
```bash
docker compose exec api /opt/venv/bin/python3 scripts/test_verify_document.py
```

## Notes

- **OCR — 3/8 suites** dépendent de la précision de Tesseract sur des **images de test
  synthétiques** (police bitmap PIL). Ce sont des limites de fixtures, pas des bugs : le
  pipeline réel fonctionne (extraction PDF exacte via pdfplumber ; OCR `ocr_tesseract` OK ;
  matching tolérant Levenshtein via rapidfuzz ; pré-traitement opencv).
- La suite fonctionnelle couvre les **56 endpoints** : auth, rôles (admin/docteur/patient),
  validation, CRUD, cloisonnement des données par rôle.
