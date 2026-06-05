#!/bin/sh
# 🐳 Entrypoint conteneur backend MIP.
#    1. Applique les migrations SQL (idempotentes — colonnes/tables déjà
#       présentes sont silencieusement ignorées, cf. apply-all-migrations.cjs).
#    2. Lance la commande passée (par défaut : node server.js).
set -e

echo "⏳ Application des migrations sur ${DB_NAME:-?}@${DB_HOST:-?}..."
node scripts/apply-all-migrations.cjs \
  || echo "⚠️  Migrations : des erreurs tolérées sont survenues (probablement déjà appliquées), on continue."

echo "🚀 Démarrage du serveur MIP"
exec "$@"
