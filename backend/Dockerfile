# 🐳 Backend MIP — image production (API seule)
# Multi-stage : deps Node en stage 1, runtime Debian slim en stage 2.
# Base Debian (slim) plutôt qu'Alpine : Pillow / pdfplumber / pytesseract
# s'installent sans douleur (pas de musl, pas de compilation).

# --- Stage 1 : deps Node ---
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# --- Stage 2 : runtime ---
FROM node:24-slim
WORKDIR /app

# 🔤 Dépendances système OCR : binaire Tesseract + packs de langue FR/EN + OSD,
#    plus Python (venv) pour le script de vérification de documents.
#    Les packs apt placent les .traineddata là où Tesseract les attend → pas
#    besoin de jongler avec TESSDATA_PREFIX.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-venv python3-pip \
      tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng tesseract-ocr-osd \
      libglib2.0-0 libgl1 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# 🐍 venv Python isolé (Debian bookworm = environnement « géré » → interdit pip global)
COPY scripts/requirements.txt ./scripts/requirements.txt
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir -r scripts/requirements.txt

# 🔒 Utilisateur non-root (HDS : les services ne tournent pas en root)
RUN groupadd -r mip && useradd -r -g mip mip

COPY --from=deps /app/node_modules ./node_modules
COPY --chown=mip:mip server.js package.json ./
COPY --chown=mip:mip lib ./lib
COPY --chown=mip:mip scripts ./scripts
COPY --chown=mip:mip migrations ./migrations
COPY --chown=mip:mip docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh && mkdir -p uploads && chown mip:mip uploads

USER mip
EXPOSE 5000

# Par défaut : prod (cookie secure, pour K8s/prod derrière TLS).
# Le docker-compose local surcharge NODE_ENV=development (cookie OK en HTTP).
# PYTHON_BIN pointe le venv → utilisé par server.js pour lancer verify_document.py.
ENV NODE_ENV=production \
    PYTHON_BIN=/opt/venv/bin/python3

# Healthcheck via fetch natif (Node 24) — pas de curl/wget dans l'image slim.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:5000/api/health').then(r=>r.json()).then(j=>process.exit(j.status==='ok'?0:1)).catch(()=>process.exit(1))"

# L'entrypoint applique les migrations (idempotentes) puis lance la commande.
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "server.js"]
