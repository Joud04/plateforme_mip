// 🌟 Crée le premier compte ADMIN de la plateforme MIP.
//    Usage : node scripts/create-admin.cjs <email> <username> <password>
//    Exemple : node scripts/create-admin.cjs admin@example.com admin "MotDePasseSecuriseLong2026!"
//
//    Un admin est un user SANS f_sysdoctor ni f_syspatient (cf. CLAUDE.md).
//    Ce script n'est nécessaire qu'à l'initialisation du serveur, après import du schema.
//    Refuse de créer un user qui existe déjà (email ou username).

const path = require('path');
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

(async () => {
    const [email, username, password] = process.argv.slice(2);

    if (!email || !username || !password) {
        console.error("Usage : node scripts/create-admin.cjs <email> <username> <password>");
        process.exit(1);
    }
    if (password.length < 12 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
        console.error("❌ Mot de passe : 12 caractères minimum, au moins une lettre et un chiffre.");
        process.exit(1);
    }

    const pool = mysql.createPool({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
    });

    try {
        const [existant] = await pool.query(
            'SELECT id FROM users WHERE email = ? OR username = ?',
            [email, username]
        );
        if (existant.length > 0) {
            console.error(`❌ Un user existe déjà avec cet email ou username (id=${existant[0].id}).`);
            await pool.end();
            process.exit(1);
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        // Insertion avec consent_cgu_datetime si la colonne existe (migration appliquée).
        const [colonnes] = await pool.query("SHOW COLUMNS FROM users LIKE 'consent_cgu_datetime'");
        if (colonnes.length > 0) {
            await pool.query(
                'INSERT INTO users (email, username, password, consent_cgu_datetime) VALUES (?, ?, ?, NOW())',
                [email, username, hashedPassword]
            );
        } else {
            await pool.query(
                'INSERT INTO users (email, username, password) VALUES (?, ?, ?)',
                [email, username, hashedPassword]
            );
        }

        console.log(`✅ Admin créé avec succès :`);
        console.log(`   Email    : ${email}`);
        console.log(`   Username : ${username}`);
        console.log(`   Rôle     : admin (pas de f_sysdoctor ni f_syspatient)`);
        console.log(`\n👉 Connecte-toi via l'interface : /login`);
    } catch (err) {
        console.error("❌ Erreur :", err.message);
        process.exit(1);
    } finally {
        await pool.end();
    }
})();
