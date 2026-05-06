# 🐳 Backend MIP — image production
# Multi-stage : build deps en stage 1, runtime minimal en stage 2.

# --- Stage 1 : install deps ---
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# --- Stage 2 : runtime ---
FROM node:24-alpine
WORKDIR /app

# Utilisateur non-root (HDS : les services ne tournent pas en root)
RUN addgroup -S mip && adduser -S mip -G mip

COPY --from=deps /app/node_modules ./node_modules
COPY --chown=mip:mip server.js package.json ./
COPY --chown=mip:mip migrations ./migrations
RUN mkdir -p uploads && chown mip:mip uploads

USER mip
EXPOSE 5000

# Healthcheck : renvoie 200 si DB OK, 503 sinon
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:5000/api/health | grep -q '"status":"ok"' || exit 1

ENV NODE_ENV=production
CMD ["node", "server.js"]
