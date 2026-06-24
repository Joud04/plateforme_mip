# 🐳 Frontend MIP — image production (nginx)
# Stage 1 : build du bundle Vite. Stage 2 : nginx sert le statique + reverse-proxy /api.

# --- Stage 1 : build Vite ---
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# En build prod, import.meta.env.DEV=false → API_URL='' (same-origin) ;
# c'est nginx qui proxifie /api vers le backend (cf. frontend/src/lib/api.js).
# VITE_API_URL surchargeable si l'API est sur un autre domaine (laisser vide par défaut).
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
# 🧪 Raccourcis testeurs (3-clics titre abonnement + "accès testeur"). VIDE par défaut
#    → désactivé en prod. À ne passer à "true" QUE pour un build de test/staging.
ARG VITE_ENABLE_TEST_SHORTCUTS=
ENV VITE_ENABLE_TEST_SHORTCUTS=$VITE_ENABLE_TEST_SHORTCUTS
RUN npm run build

# --- Stage 2 : nginx ---
FROM nginx:alpine
# Config : SPA fallback + reverse-proxy /api et /uploads vers le service "api".
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost/ > /dev/null || exit 1
