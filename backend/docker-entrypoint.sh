#!/bin/sh
# 🐳 Entrypoint conteneur backend MIP.
#    1. Applique les migrations SQL (idempotentes — colonnes/tables déjà
#       présentes sont silencieusement ignorées, cf. apply-all-migrations.cjs).
#    2. Lance la commande passée (par défaut : node server.js).
set -e

# 🔌 Attente active de la base : au premier boot, le healthcheck MySQL peut passer
#    (ping via socket pendant l'init) AVANT que le port TCP n'écoute. On boucle donc
#    jusqu'à une vraie connexion TCP applicative avant d'appliquer les migrations,
#    sinon le schéma ne serait pas créé.
echo "⏳ Attente de la base ${DB_NAME:-?}@${DB_HOST:-?}:${DB_PORT:-3306}..."
node -e "
const mysql = require('mysql2/promise');
const dbSsl = process.env.DB_SSL === 'true' ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' } : undefined;
const cfg = { host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, ...(dbSsl ? { ssl: dbSsl } : {}) };
(async () => {
  for (let i = 0; i < 60; i++) {
    try { const c = await mysql.createConnection(cfg); await c.end(); console.log('✅ Base joignable'); process.exit(0); }
    catch (e) { process.stdout.write('.'); await new Promise(r => setTimeout(r, 2000)); }
  }
  console.error('\\n❌ Base injoignable après 120s'); process.exit(1);
})();
"

echo "⏳ Application des migrations sur ${DB_NAME:-?}@${DB_HOST:-?}..."
node scripts/apply-all-migrations.cjs \
  || echo "⚠️  Migrations : des erreurs tolérées sont survenues (probablement déjà appliquées), on continue."

echo "🚀 Démarrage du serveur MIP"
exec "$@"
