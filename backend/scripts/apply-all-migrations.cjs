// 🌟 Applique TOUTES les migrations du dossier backend/migrations/ dans l'ordre.
//    Utile pour initialiser une BDD prod en une commande.
//    Usage : node scripts/apply-all-migrations.cjs
//
//    Ordre d'application : tri alphanumérique des fichiers .sql
//      - 000_schema_initial.sql  (en premier, si BDD vierge)
//      - 2026-04-30_*.sql        (migrations historiques)
//      - 2026-05-*.sql
//      - 2026-05-27_external_integrations.sql
//      - 2026-05-28_user_consent_cgu.sql
//
//    Idempotent : les colonnes/index/tables déjà présents sont silencieusement skippés.

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const TOLERABLE_CODES = [
    'ER_DUP_FIELDNAME',
    'ER_DUP_KEYNAME',
    'ER_TABLE_EXISTS_ERROR',
    'ER_CANT_DROP_FIELD_OR_KEY',
    'ER_FK_DUP_NAME',
    'ER_DUP_ENTRY', // pour les INSERT IGNORE du seed
];

(async () => {
    const migrationsDir = path.join(__dirname, '..', 'migrations');
    const fichiers = fs.readdirSync(migrationsDir)
        .filter(f => f.endsWith('.sql'))
        .sort();

    if (fichiers.length === 0) {
        console.error("Aucun fichier .sql trouvé dans backend/migrations/");
        process.exit(1);
    }

    // 🔒 SSL optionnel (DB_SSL=true) — aligné sur server.js. Indispensable pour les
    //    MySQL cloud (Aiven) qui imposent TLS. rejectUnauthorized=false accepte le
    //    certificat de l'hébergeur sans fichier CA local (DB_SSL_REJECT_UNAUTHORIZED).
    const dbSsl = process.env.DB_SSL === 'true'
        ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' }
        : undefined;

    const pool = await mysql.createPool({
        host: process.env.DB_HOST,
        // ⚠️ Sans le port, on tape 3306 par défaut → ETIMEDOUT sur un MySQL cloud
        //    qui écoute sur un port custom (ex. Aiven 13770).
        port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        multipleStatements: false,
        ...(dbSsl ? { ssl: dbSsl } : {}),
    });

    console.log(`\n📦 Application de ${fichiers.length} migrations sur la BDD ${process.env.DB_NAME}@${process.env.DB_HOST}\n`);

    let totalOk = 0;
    let totalSkipped = 0;

    for (const fichier of fichiers) {
        const sql = fs.readFileSync(path.join(migrationsDir, fichier), 'utf-8');
        const statements = sql
            .split(/\r?\n/)
            .filter(l => !l.trim().startsWith('--'))
            .join('\n')
            .split(';')
            .map(s => s.trim())
            .filter(s => s.length > 0);

        console.log(`\n→ ${fichier} (${statements.length} statements)`);
        let ok = 0;
        let skipped = 0;

        for (const [i, stmt] of statements.entries()) {
            try {
                await pool.query(stmt);
                ok++;
            } catch (err) {
                const code = err.code || '';
                if (TOLERABLE_CODES.includes(code)) {
                    skipped++;
                } else {
                    console.error(`  ✗ [statement ${i + 1}] ${err.message}`);
                    console.error(`     SQL : ${stmt.slice(0, 200)}`);
                    await pool.end();
                    process.exit(1);
                }
            }
        }
        console.log(`  ✓ ${ok} appliqués, ⏩ ${skipped} ignorés (déjà présents)`);
        totalOk += ok;
        totalSkipped += skipped;
    }

    await pool.end();
    console.log(`\n✅ TOUTES les migrations sont appliquées (total : ${totalOk} appliqués, ${totalSkipped} ignorés)`);
    console.log(`\nProchaine étape : node scripts/create-admin.cjs <email> <username> <password>\n`);
})();
