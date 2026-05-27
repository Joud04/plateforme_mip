// Petit utilitaire pour appliquer un fichier de migration .sql sur la BDD locale.
// Usage : node scripts/apply-migration.cjs <chemin/relatif.sql>
// (le MCP MySQL configuré dans .mcp.json est read-only, on a besoin de ce script
// pour pousser les ALTER/CREATE TABLE en dev local.)

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

(async () => {
    const fichier = process.argv[2];
    if (!fichier) {
        console.error("Usage : node scripts/apply-migration.cjs <fichier.sql>");
        process.exit(1);
    }
    const chemin = path.isAbsolute(fichier) ? fichier : path.join(__dirname, '..', fichier);
    if (!fs.existsSync(chemin)) {
        console.error(`Fichier introuvable : ${chemin}`);
        process.exit(1);
    }

    const sql = fs.readFileSync(chemin, 'utf-8');
    // Découpe en statements en ignorant les lignes commentaires et lignes vides.
    const statements = sql
        .split(/\r?\n/)
        .filter(l => !l.trim().startsWith('--'))
        .join('\n')
        .split(';')
        .map(s => s.trim())
        .filter(s => s.length > 0);

    const pool = await mysql.createPool({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        multipleStatements: false,
    });

    console.log(`📦 Application : ${path.basename(chemin)} (${statements.length} statements)`);
    let ok = 0;
    let skipped = 0;
    for (const [i, stmt] of statements.entries()) {
        try {
            await pool.query(stmt);
            ok++;
            console.log(`  ✓ [${i + 1}/${statements.length}] ${stmt.split('\n')[0].slice(0, 80)}...`);
        } catch (err) {
            // Tolère les erreurs idempotentes (colonne/index/table existe déjà)
            const code = err.code || '';
            if (['ER_DUP_FIELDNAME', 'ER_DUP_KEYNAME', 'ER_TABLE_EXISTS_ERROR', 'ER_CANT_DROP_FIELD_OR_KEY'].includes(code)) {
                skipped++;
                console.log(`  ⏩ [${i + 1}] déjà présent : ${code}`);
            } else {
                console.error(`  ✗ [${i + 1}] ${err.message}`);
                console.error(`     SQL : ${stmt.slice(0, 200)}`);
                await pool.end();
                process.exit(1);
            }
        }
    }
    await pool.end();
    console.log(`\n✅ Migration terminée : ${ok} appliqués, ${skipped} ignorés (idempotents)`);
})();
