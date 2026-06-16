# 🧪 Tests de la plateforme MIP

Vue d'ensemble des tests automatisés et comment les lancer.

## Récapitulatif

| Couche | Outil | Fichiers | Résultat |
|--------|-------|----------|----------|
| Unit frontend | vitest | `frontend/src/lib/__tests__/*` | **66 / 66** ✅ |
| Unit backend (IBAN/BIC) | node:test | `backend/tests/validation.test.mjs` | **12 / 12** ✅ |
| Fonctionnel API (56 endpoints) | node:test | `backend/tests/functional.test.mjs` | **57 / 57** ✅ (1 skip conditionnel) |
| Fonctionnel API (legacy, :5000) | node:test | `backend/tests/api.test.mjs` | contre le serveur natif |
| OCR Python | script | `backend/scripts/test_verify_document.py` | **8 / 8 suites** ✅ |
| E2E navigateur | Playwright | parcours admin/auth/navigation | 0 erreur console ✅ |

## Audit complet — 2026-06-16

Audit QA + perf + sécurité (4 phases) sur la stack Docker DB-isolée.

- **Phase 1 — Unit & perf** : frontend 66/66 (3.2s), backend 12/12 (100ms).
  Aucun hang, aucune fuite mémoire, suites rapides.
- **Phase 2 — Fonctionnel & E2E** : 57/57 (1 skip), OCR 8/8, E2E Playwright
  (login admin → dashboard `:8080`) 0 erreur console.
- **Phase 3 — Sécurité (`backend/server.js`)** : déjà solide (CORS whitelist,
  helmet, rate limiting, JWT env-only ≥32 char, SQL 100% paramétré, multer
  filtré ext+MIME, `/uploads` avec JWT + anti-path-traversal + contrôle de rôle,
  erreurs masquées en prod, pas de `dangerouslySetInnerHTML`/`eval` côté front).
  **2 gaps corrigés** (commit `5cf5355`) :
  1. Filets process `unhandledRejection` / `uncaughtException` — une promesse
     rejetée ou exception non capturée ne tue plus le serveur en silence.
  2. `Cache-Control: no-store` sur le streaming `/uploads/:filename` — les
     documents patient (PHI) ne sont plus mis en cache (HDS).
  Reco non bloquante (non appliquée) : `/uploads` accepte `?token=` en query
  (peut fuiter via logs/referrer ; nécessaire pour l'affichage inline PDF, sévérité basse).
- **Phase 4 — Intégration** : rebuild de l'image api avec les fixes →
  re-vérif fonctionnel 57/57, 0 régression, démarrage propre.

**Verdict : RAS.** Toutes les couches passent. Plateforme stable.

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

- **OCR — 8/8 suites** : le test est cross-plateforme (binaire Tesseract via le PATH sous
  Linux/conteneur, chemins Windows seulement s'ils existent) et génère ses images avec une
  vraie police TrueType (DejaVu dans l'image, fallback Arial sous Windows). Couvre :
  extraction PDF/texte, OCR `ocr_tesseract`, pré-traitement opencv (photo dégradée, rotation
  OSD) et matching tolérant Levenshtein (rapidfuzz).
- La suite fonctionnelle couvre les **56 endpoints** : auth, rôles (admin/docteur/patient),
  validation, CRUD, cloisonnement des données par rôle.
