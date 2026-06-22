# 🐳 Image unique pour Render — plateforme MIP complète (frontend + API + OCR).
#
# Pourquoi une image combinée plutôt que l'image API seule (backend/Dockerfile) :
# sur Render on déploie UN seul Web Service. Le serveur unifié (server.js) sert le
# frontend buildé sur le même port que l'API. On build donc le frontend ici et on
# le dépose là où server.js le cherche (path __dirname/../frontend/dist → /frontend/dist).
#
# Runtime Docker choisi (vs Node natif) pour embarquer Python + Tesseract : la
# vérification OCR des documents de traçabilité a besoin du binaire Tesseract.
#
# Contexte de build attendu : RACINE du dépôt (frontend/ et backend/ accessibles).

# --- Stage 1 : build du frontend (Vite) ---
FROM node:24-slim AS frontend
WORKDIR /fe
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# 🧪 Raccourci testeur : lu par Vite AU BUILD (import.meta.env.VITE_*). Passé en
#    build-arg ; vide par défaut → code testeur éliminé du bundle. Render fournit
#    automatiquement les variables d'env du service comme build-args.
ARG VITE_ENABLE_TEST_SHORTCUTS=""
ENV VITE_ENABLE_TEST_SHORTCUTS=$VITE_ENABLE_TEST_SHORTCUTS
# VITE_API_URL vide en prod → API same-origin (cf. frontend/src/lib/api.js).
RUN npm run build

# --- Stage 2 : deps Node de l'API (sans devDependencies) ---
FROM node:24-slim AS deps
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# --- Stage 3 : runtime ---
FROM node:24-slim
WORKDIR /app

# 🔤 Dépendances OCR : Tesseract + packs FR/EN/OSD, + Python (venv) pour verify_document.py.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-venv python3-pip \
      tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng tesseract-ocr-osd \
      libglib2.0-0 libgl1 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# 🐍 venv Python isolé (Debian = environnement géré → pas de pip global).
COPY backend/scripts/requirements.txt ./scripts/requirements.txt
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir -r scripts/requirements.txt

# 🔒 Utilisateur non-root.
RUN groupadd -r mip && useradd -r -g mip mip

COPY --from=deps /app/node_modules ./node_modules
COPY --chown=mip:mip backend/server.js backend/package.json ./
COPY --chown=mip:mip backend/lib ./lib
COPY --chown=mip:mip backend/scripts ./scripts
COPY --chown=mip:mip backend/migrations ./migrations
COPY --chown=mip:mip backend/docker-entrypoint.sh ./

# 🖥️ Frontend buildé déposé là où le serveur unifié le cherche (__dirname/../frontend/dist).
COPY --from=frontend --chown=mip:mip /fe/dist /frontend/dist

RUN chmod +x docker-entrypoint.sh && mkdir -p uploads && chown mip:mip uploads

USER mip

# Render injecte PORT dynamiquement ; server.js lit process.env.PORT (fallback 5000).
EXPOSE 5000
ENV NODE_ENV=production \
    PYTHON_BIN=/opt/venv/bin/python3

# Healthcheck adaptatif au PORT injecté par Render.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "const p=process.env.PORT||5000;fetch('http://localhost:'+p+'/api/health').then(r=>r.json()).then(j=>process.exit(j.status==='ok'?0:1)).catch(()=>process.exit(1))"

# L'entrypoint attend la base, applique les migrations (idempotentes) puis lance le serveur.
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "server.js"]
