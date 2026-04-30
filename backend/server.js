import express from 'express';
import cors from 'cors';
import mysql from 'mysql2/promise'; 
import dotenv from 'dotenv'; 
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import crypto from 'crypto';

dotenv.config(); 

const app = express();
const PORT = 5000;

// La clé secrète partagée — OBLIGATOIRE dans .env (chaîne aléatoire ≥ 32 caractères)
if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET manquant dans .env. Générer une chaîne aléatoire (ex: openssl rand -hex 32) et l'y placer.");
}
const SECRET_KEY = process.env.JWT_SECRET;

// 🛡️ CORS restreint aux origines autorisées (configurées dans .env, séparées par virgule)
const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map(o => o.trim());
app.use(cors({
    origin: allowedOrigins,
    credentials: true,
}));
app.use(express.json());

// 📧 Helper d'envoi d'email — encapsule la conf Gmail.
//    Retourne true si l'email a pu être envoyé, false sinon (sans throw : on ne casse pas le flux principal).
async function envoyerEmail({ to, subject, html }) {
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        console.warn("📭 GMAIL_USER ou GMAIL_APP_PASSWORD manquant — email non envoyé.");
        return false;
    }
    try {
        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
        });
        await transporter.sendMail({
            from: `"My Implant Passport" <${process.env.GMAIL_USER}>`,
            to, subject, html,
        });
        return true;
    } catch (err) {
        console.error("📭 Erreur envoi email :", err);
        return false;
    }
}

// Configuration de la connexion à la base de données
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// 🚦 Détection au démarrage des colonnes ajoutées par les migrations.
//    Permet à l'app de fonctionner avant ET après application des migrations.
const featureFlags = {
    userIsActive: false,        // users.is_active (migration users_is_active.sql)
    stockByDoctor: false,       // implant_allx_stock.f_sysdoctor (stock_par_cabinet.sql)
    patientActivationCode: false, // patients.activation_code (patient_activation_code.sql)
    ticketsTable: false,        // table tickets (tickets.sql)
    articlesTable: false,       // table articles (articles.sql)
};

async function detecterColonne(table, colonne) {
    try {
        const [rows] = await pool.query(`SHOW COLUMNS FROM ${table} LIKE ?`, [colonne]);
        return rows.length > 0;
    } catch { return false; }
}
async function detecterTable(table) {
    try {
        const [rows] = await pool.query(`SHOW TABLES LIKE ?`, [table]);
        return rows.length > 0;
    } catch { return false; }
}

(async () => {
    featureFlags.userIsActive          = await detecterColonne('users', 'is_active');
    featureFlags.stockByDoctor         = await detecterColonne('implant_allx_stock', 'f_sysdoctor');
    featureFlags.patientActivationCode = await detecterColonne('patients', 'activation_code');
    featureFlags.ticketsTable          = await detecterTable('tickets');
    featureFlags.articlesTable         = await detecterTable('articles');

    const desactivees = Object.entries(featureFlags).filter(([, v]) => !v).map(([k]) => k);
    if (desactivees.length > 0) {
        console.warn(`⚠️  Migrations non appliquées — fonctionnalités dégradées : ${desactivees.join(', ')}`);
        console.warn(`    Voir backend/migrations/ pour activer ces fonctionnalités.`);
    } else {
        console.log("✅ Toutes les migrations sont appliquées.");
    }
})();

// ==========================================
// 🛡️ MIDDLEWARE DE SÉCURITÉ (LE VIGILE)
// ==========================================
const authenticateToken = async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ message: "Accès refusé. Aucun jeton de sécurité." });

    let decodedUser;
    try {
        decodedUser = jwt.verify(token, SECRET_KEY);
    } catch {
        return res.status(403).json({ message: "Jeton invalide ou expiré." });
    }

    // 🛡️ Vérification que le compte est toujours actif (si la migration is_active a été appliquée)
    if (featureFlags.userIsActive) {
        try {
            const [rows] = await pool.query('SELECT is_active FROM users WHERE id = ?', [decodedUser.id]);
            if (rows.length === 0 || rows[0].is_active !== 1) {
                return res.status(403).json({ message: "Compte suspendu ou inexistant." });
            }
        } catch (err) {
            console.error("Erreur vérif is_active :", err);
            return res.status(500).json({ message: "Erreur serveur." });
        }
    }

    req.user = decodedUser;
    next();
};

// ==========================================
// 👑 SUPER-VIGILE (RÉSERVÉ AUX ADMINS)
// ==========================================
const isAdmin = (req, res, next) => {
    // Un admin est quelqu'un qui n'est ni rattaché à un docteur, ni à un patient
    if (!req.user.f_sysdoctor && !req.user.f_syspatient) {
        next();
    } else {
        res.status(403).json({ message: "Accès refusé. Cette zone est réservée aux Administrateurs." });
    }
};

// --- ROUTES ADMINISTRATEUR ---

// 1. Voir tous les utilisateurs inscrits
app.get('/api/admin/users', authenticateToken, isAdmin, async (req, res) => {
    try {
        const isActiveCol = featureFlags.userIsActive ? 'u.is_active' : '1 AS is_active';
        const [users] = await pool.query(`
            SELECT u.id, u.username, u.email, ${isActiveCol},
                   IF(u.f_sysdoctor IS NOT NULL, 'Docteur',
                     IF(u.f_syspatient IS NOT NULL, 'Patient', 'Admin')) as role
            FROM users u
            ORDER BY u.id DESC
        `);
        res.json(users);
    } catch (error) {
        console.error("Erreur admin users :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Suspendre / réactiver un compte utilisateur
app.put('/api/admin/users/:id/status', authenticateToken, isAdmin, async (req, res) => {
    if (!featureFlags.userIsActive) {
        return res.status(503).json({ message: "Fonctionnalité indisponible — migration users_is_active.sql non appliquée." });
    }

    const { is_active } = req.body;
    const targetId = parseInt(req.params.id, 10);

    if (![0, 1].includes(is_active)) {
        return res.status(400).json({ message: "is_active doit valoir 0 ou 1." });
    }
    if (targetId === req.user.id) {
        return res.status(400).json({ message: "Impossible de modifier votre propre statut." });
    }

    try {
        const [result] = await pool.query('UPDATE users SET is_active = ? WHERE id = ?', [is_active, targetId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Utilisateur introuvable." });
        }
        res.json({ message: is_active ? "Compte réactivé." : "Compte suspendu." });
    } catch (error) {
        console.error("Erreur changement statut :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// 2. Voir le catalogue d'implants global (pas le stock, juste la liste de référence)
app.get('/api/admin/implants', authenticateToken, isAdmin, async (req, res) => {
    try {
        const [implants] = await pool.query('SELECT * FROM implants ORDER BY id DESC');
        res.json(implants);
    } catch (error) {
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// 3. Ajouter un nouvel implant au catalogue global
app.post('/api/admin/implants', authenticateToken, isAdmin, async (req, res) => {
    const { reference, summary, EAN14 } = req.body;
    try {
        await pool.query(
            'INSERT INTO implants (reference, summary, EAN14) VALUES (?, ?, ?)',
            [reference, summary, EAN14]
        );
        res.json({ message: "Nouvel implant ajouté au catalogue avec succès !" });
    } catch (error) {
        res.status(500).json({ message: "Erreur lors de l'ajout." });
    }
});

// 4. Supprimer un implant du catalogue
app.delete('/api/admin/implants/:id', authenticateToken, isAdmin, async (req, res) => {
    try {
        await pool.query('DELETE FROM implants WHERE id = ?', [req.params.id]);
        res.json({ message: "Implant retiré du catalogue." });
    } catch (error) {
        // L'erreur de clé étrangère (ER_ROW_IS_REFERENCED) se produit si l'implant est déjà utilisé
        res.status(400).json({ message: "Impossible de supprimer cet implant car il a déjà été posé sur des patients." });
    }
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 🔒 Téléchargement de document : protégé par JWT (token accepté en header OU en query string,
//    car les balises <a href> ne peuvent pas porter de header Authorization).
app.get('/uploads/:filename', (req, res) => {
    const token = (req.headers['authorization']?.split(' ')[1]) || req.query.token;
    if (!token) return res.status(401).send("Authentification requise.");

    try {
        jwt.verify(token, SECRET_KEY);
    } catch {
        return res.status(403).send("Jeton invalide ou expiré.");
    }

    // Anti-path-traversal : nom de fichier strictement alphanumérique + tirets/points
    const { filename } = req.params;
    if (!/^[A-Za-z0-9._-]+$/.test(filename)) {
        return res.status(400).send("Nom de fichier invalide.");
    }

    res.sendFile(path.join(__dirname, 'uploads', filename));
});

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/'); 
    },
    filename: (req, file, cb) => {
        cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// Route pour uploader un document de traçabilité
app.post('/api/upload-document', authenticateToken, upload.single('fichier'), async (req, res) => {
    try {
        const { id_patient, type_document } = req.body;
        const { id: userId, f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;

        // 🛡️ Filtrage rôle : seul un docteur lié au patient (ou un admin) peut ajouter un document
        if (syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }
        if (sysdoctor) {
            const [link] = await pool.query(
                'SELECT 1 FROM patient_allx_doctor WHERE f_syspatient = ? AND f_sysdoctor = ?',
                [id_patient, sysdoctor]
            );
            if (link.length === 0) {
                return res.status(403).json({ message: "Ce patient n'est pas dans votre fichier." });
            }
        }

        if (!req.file) {
            return res.status(400).json({ message: "Aucun fichier n'a été envoyé." });
        }

        const fileUrl = `/uploads/${req.file.filename}`;

        // ⚠️ TODO UX : la route stocke le document dans patient_allx_implant en l'attachant
        //    arbitrairement au PREMIER implant du catalogue (faute de sélecteur côté UI).
        //    Le fix complet implique d'ajouter un sélecteur d'implant dans AjouterDoc.jsx
        //    et de passer implant_id ici, puis vérifier qu'il appartient bien au patient.
        const [implantExiste] = await pool.query("SELECT id FROM implants LIMIT 1");
        if (implantExiste.length === 0) {
            return res.status(400).json({ message: "Impossible d'ajouter le document : catalogue d'implants vide." });
        }
        const vraiImplantId = implantExiste[0].id;

        // Pour un admin (sysdoctor null), on stocke 0 plutôt qu'un docteur arbitraire.
        const docId = sysdoctor || 0;

        const sqlInsert = `
            INSERT INTO patient_allx_implant (
                f_syspatient, f_sysdoctor, f_sysimplant, tooth_palmer_number, attached_doc_url, attached_doc_datetime,
                date_treatment, batch_number, expiry_date, comment,
                f_user_insert, datetime_insert, f_user_update, datetime_update
            )
            VALUES (?, ?, ?, 0, ?, NOW(), CURDATE(), 'Doc importé', CURDATE(), ?, ?, NOW(), ?, NOW())
        `;

        await pool.query(sqlInsert, [id_patient, docId, vraiImplantId, fileUrl, type_document, userId, userId]);

        // 📧 Notification email au patient (si on a son adresse) — non bloquant
        try {
            const [patient] = await pool.query(
                'SELECT email, first_name, last_name FROM patients WHERE id = ?',
                [id_patient]
            );
            if (patient.length > 0 && patient[0].email) {
                envoyerEmail({
                    to: patient[0].email,
                    subject: "Un nouveau document a été ajouté à votre dossier",
                    html: `
                        <p>Bonjour ${patient[0].first_name || ''} ${patient[0].last_name || ''},</p>
                        <p>Un nouveau document de type <strong>${type_document || 'document médical'}</strong>
                           vient d'être ajouté à votre dossier sur My Implant Passport.</p>
                        <p>Vous pouvez le consulter en vous connectant à votre espace patient.</p>
                        <p style="color: #888; font-size: 12px;">Email automatique — merci de ne pas répondre.</p>
                    `,
                }); // fire-and-forget : on ne bloque pas la réponse
            }
        } catch (mailErr) {
            console.error("Erreur lookup patient pour notification email :", mailErr);
        }

        res.status(200).json({ message: "Document sauvegardé avec succès !", url: fileUrl });
    } catch (error) {
        console.error("Erreur d'upload :", error);
        res.status(500).json({ message: "Erreur lors de l'enregistrement du document." });
    }
});

app.get('/', (req, res) => {
    res.send("Serveur Backend opérationnel");
});

app.get('/api/test-db', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT 1 + 1 AS solution');
        res.json({ message: "Connexion à MySQL réussie", resultat: rows[0].solution });
    } catch (error) {
        console.error("Erreur BDD :", error);
        res.status(500).json({ erreur: "Impossible de se connecter à MySQL." });
    }
});

// --- RÉCUPÉRER TOUS LES PATIENTS (SÉCURISÉ) ---
// --- RÉCUPÉRER TOUS LES PATIENTS (SÉCURISÉ POUR DOCTEUR ET ADMIN) ---
app.get('/api/patients', authenticateToken, async (req, res) => {
    try {
        const doctorId = req.user.f_sysdoctor;
        const patientId = req.user.f_syspatient;

        // CAS 1 : C'est un DOCTEUR
        if (doctorId) {
            const [patients] = await pool.query(
                `SELECT p.* FROM patients p 
                 JOIN patient_allx_doctor pad ON p.id = pad.f_syspatient 
                 WHERE pad.f_sysdoctor = ?`, 
                 [doctorId]
            );
            return res.json(patients);
        }

        // CAS 2 : C'est un ADMIN (Pas de doctorId et pas de patientId)
        if (!doctorId && !patientId) {
            // L'admin voit TOUS les patients de la base sans filtre
            const [allPatients] = await pool.query('SELECT * FROM patients');
            return res.json(allPatients);
        }

        // CAS 3 : C'est un PATIENT (Il n'a pas le droit de voir la liste des autres patients)
        res.status(403).json({ message: "Accès refusé." });

    } catch (error) {
        console.error("Erreur patients list:", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Génère un code d'activation patient (8 caractères alphanumériques sans ambiguïtés)
function genererCodeActivation() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // pas de 0/O/1/I
    const buf = crypto.randomBytes(8);
    return Array.from(buf).map(b => alphabet[b % alphabet.length]).join('');
}

// Ajouter un nouveau patient
app.post('/api/patients', authenticateToken, async (req, res) => {
    const { prenom, nom, email, civility } = req.body;
    const { id: userId, f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;

    // 🛡️ Un patient ne peut pas créer d'autres patients
    if (syspatient) {
        return res.status(403).json({ message: "Accès refusé." });
    }

    try {
        const codeActivation = featureFlags.patientActivationCode ? genererCodeActivation() : null;

        // Schéma adaptatif : insertion avec ou sans activation_code selon la migration
        const requetePatient = featureFlags.patientActivationCode
            ? `INSERT INTO patients (first_name, last_name, email, activation_code, civility,
                datetime_insert, f_user_insert, datetime_update, f_user_update)
               VALUES (?, ?, ?, ?, ?, NOW(), ?, NOW(), ?)`
            : `INSERT INTO patients (first_name, last_name, email, civility,
                datetime_insert, f_user_insert, datetime_update, f_user_update)
               VALUES (?, ?, ?, ?, NOW(), ?, NOW(), ?)`;

        const valeursPatient = featureFlags.patientActivationCode
            ? [prenom, nom, email, codeActivation, civility, userId, userId]
            : [prenom, nom, email, civility, userId, userId];

        const [resultat] = await pool.query(requetePatient, valeursPatient);
        const newPatientId = resultat.insertId;

        if (sysdoctor) {
            const requeteLiaison = `
                INSERT INTO patient_allx_doctor (
                    f_syspatient, f_sysdoctor,
                    datetime_insert, f_user_insert, datetime_update, f_user_update
                )
                VALUES (?, ?, NOW(), ?, NOW(), ?)
            `;
            await pool.query(requeteLiaison, [newPatientId, sysdoctor, userId, userId]);
        }

        // 📧 Envoi du code d'activation au patient (si email renseigné et code généré) — non bloquant
        if (email && codeActivation) {
            envoyerEmail({
                to: email,
                subject: "Activation de votre espace patient — My Implant Passport",
                html: `
                    <p>Bonjour ${prenom || ''} ${nom || ''},</p>
                    <p>Votre praticien a créé votre dossier sur My Implant Passport.</p>
                    <p>Pour activer votre espace personnel, rendez-vous sur la page d'inscription
                       et utilisez le code unique ci-dessous :</p>
                    <p style="font-size: 22px; font-family: monospace; letter-spacing: 4px; padding: 14px; background: #f3f5f4; text-align: center; border-radius: 8px;">
                        <strong>${codeActivation}</strong>
                    </p>
                    <p>Ce code est strictement personnel et ne doit pas être partagé.</p>
                    <p style="color: #888; font-size: 12px;">Email automatique — merci de ne pas répondre.</p>
                `,
            });
        }

        res.status(201).json({
            message: "Patient ajouté avec succès !",
            id: newPatientId,
            activation_code: codeActivation, // renvoyé au docteur pour qu'il puisse le communiquer si l'email échoue
        });
    } catch (error) {
        console.error("Erreur lors de l'ajout du patient :", error);
        res.status(500).json({ erreur: "Impossible d'ajouter le patient." });
    }
});

// Route pour la création de compte (Register)
app.post('/api/register', async (req, res) => {
    try {
        const { username, email, password, role, civility, medical_assoc_number, f_country } = req.body;

        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);

        if (role === 'patient') {
            // Si la migration activation_code est appliquée, on l'exige strictement.
            // Sinon, on retombe sur l'ancien comportement (juste vérifier que l'email existe).
            if (featureFlags.patientActivationCode) {
                const { activation_code } = req.body;
                if (!activation_code) {
                    return res.status(400).json({ message: "Code d'activation requis." });
                }
                const [dossiers] = await pool.query(
                    'SELECT id, activation_code FROM patients WHERE email = ?',
                    [email]
                );
                if (dossiers.length === 0 || !dossiers[0].activation_code) {
                    return res.status(400).json({ message: "Email ou code d'activation invalide." });
                }
                if (dossiers[0].activation_code !== activation_code.trim().toUpperCase()) {
                    return res.status(400).json({ message: "Email ou code d'activation invalide." });
                }

                const patientId = dossiers[0].id;
                await pool.query(
                    'INSERT INTO users (username, email, password, f_syspatient) VALUES (?, ?, ?, ?)',
                    [username, email, hashedPassword, patientId]
                );
                await pool.query('UPDATE patients SET activation_code = NULL WHERE id = ?', [patientId]);
                return res.status(201).json({ message: 'Espace Patient activé avec succès !' });
            }

            // Mode legacy (avant migration) : vérification email seulement
            const [dossiers] = await pool.query('SELECT id FROM patients WHERE email = ?', [email]);
            if (dossiers.length === 0) {
                return res.status(400).json({ message: "Aucun dossier trouvé avec cet email." });
            }
            await pool.query(
                'INSERT INTO users (username, email, password, f_syspatient) VALUES (?, ?, ?, ?)',
                [username, email, hashedPassword, dossiers[0].id]
            );
            return res.status(201).json({ message: 'Espace Patient activé avec succès !' });
        }

        if (role === 'docteur') {
            const nomParts = username.split(' ');
            const firstName = nomParts[0];
            const lastName = nomParts.slice(1).join(' ') || 'Inconnu';

            // Auto-inscription : pas d'utilisateur connecté → on utilise 1 (admin/sentinel)
            //    car le f_user_insert peut avoir une FK vers users.id.
            const sqlInsertDoctor = `
                INSERT INTO doctors (
                    civility, first_name, last_name, email, medical_assoc_number,
                    f_country, subscription_date, datetime_insert, f_user_insert, f_user_update, datetime_update
                )
                VALUES (?, ?, ?, ?, ?, ?, CURDATE(), NOW(), 1, 1, NOW())
            `;
            const [doctorResult] = await pool.query(sqlInsertDoctor, [civility, firstName, lastName, email, medical_assoc_number, f_country]);
            
            const newDoctorId = doctorResult.insertId;

            const sqlInsertUser = 'INSERT INTO users (username, email, password, f_sysdoctor) VALUES (?, ?, ?, ?)';
            await pool.query(sqlInsertUser, [username, email, hashedPassword, newDoctorId]);

            return res.status(201).json({ message: 'Compte Docteur créé avec succès !' });

        } else {
            // 🛡️ La création d'un compte Admin n'est PAS exposée publiquement.
            // Pour ajouter un admin, l'insérer manuellement en BDD ou via un endpoint admin dédié.
            return res.status(400).json({ message: "Rôle invalide. Choisir 'patient' ou 'docteur'." });
        }

    } catch (error) {
        console.error("Erreur lors de l'inscription :", error);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ message: 'Cet email est déjà utilisé.' });
        }
        res.status(500).json({ message: 'Erreur lors de la création du compte.' });
    }
});

// Route pour la connexion (Login)
app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ message: "Veuillez fournir un email et un mot de passe." });
    }

    try {
        const sql = "SELECT * FROM users WHERE email = ?";
        const [results] = await pool.query(sql, [email]);

        if (results.length === 0) {
            return res.status(401).json({ message: "Email ou mot de passe incorrect." });
        }

        const user = results[0];
        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res.status(401).json({ message: "Email ou mot de passe incorrect." });
        }

        if (user.is_active !== undefined && user.is_active !== 1) {
            return res.status(403).json({ message: "Compte suspendu. Contactez l'administrateur." });
        }

        // 🌟 CORRECTION DU JETON : On ajoute l'identité f_sysdoctor et f_syspatient
        const token = jwt.sign(
            { 
                id: user.id, 
                email: user.email,
                f_sysdoctor: user.f_sysdoctor,
                f_syspatient: user.f_syspatient 
            }, 
            SECRET_KEY, 
            { expiresIn: '24h' }
        );

        res.status(200).json({
            message: "Connexion réussie",
            token: token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                f_sysdoctor: user.f_sysdoctor, 
                f_syspatient: user.f_syspatient 
            }
        });

    } catch (error) {
        console.error("Erreur de vérification (Login) :", error);
        res.status(500).json({ message: "Erreur lors de la vérification du mot de passe." });
    }
});

// Route pour récupérer les biomatériaux (réservée docteurs et admins)
// Le docteur ne voit que SON stock ; l'admin voit tout.
app.get('/api/biomateriaux', authenticateToken, async (req, res) => {
    try {
        const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
        if (syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }

        // Si la migration stock_par_cabinet n'est pas appliquée, on utilise un schéma dégradé
        //    (pas de filtrage par docteur — tous voient tout le stock).
        const stockDoctorSelect = featureFlags.stockByDoctor ? ',\n                s.f_sysdoctor AS stock_doctor' : '';
        let sql = `
            SELECT
                i.id AS implant_id,
                i.reference AS reference_implant,
                i.summary AS description,
                i.EAN14,
                f.reference AS famille,
                s.batch_number AS lot,
                s.expiry_date AS peremption,
                s.quantity AS quantite_stock${stockDoctorSelect}
            FROM implants i
            LEFT JOIN implant_family f ON i.f_implantfamily = f.id
            LEFT JOIN implant_allx_stock s ON s.f_sysimplant = i.id
        `;
        const params = [];

        if (sysdoctor && featureFlags.stockByDoctor) {
            sql += ` WHERE s.f_sysdoctor = ? OR s.f_sysdoctor IS NULL`;
            params.push(sysdoctor);
        }

        const [materiaux] = await pool.query(sql, params);
        res.status(200).json(materiaux);
    } catch (error) {
        console.error("Erreur lors de la récupération des biomatériaux :", error);
        res.status(500).json({ erreur: "Impossible de récupérer les données des biomatériaux." });
    }
});

// ==========================================
// 📚 ARTICLES / BEST PRACTICES
// ==========================================

// Liste des articles publiés (tout utilisateur authentifié)
app.get('/api/articles', authenticateToken, async (req, res) => {
    if (!featureFlags.articlesTable) return res.json([]);
    try {
        const [articles] = await pool.query(`
            SELECT id, title, excerpt, category, datetime_insert
            FROM articles
            WHERE is_published = 1
            ORDER BY datetime_insert DESC
        `);
        res.json(articles);
    } catch (error) {
        console.error("Erreur liste articles :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Détail d'un article
app.get('/api/articles/:id', authenticateToken, async (req, res) => {
    if (!featureFlags.articlesTable) return res.status(404).json({ message: "Article introuvable." });
    try {
        const [rows] = await pool.query(
            'SELECT id, title, excerpt, content, category, datetime_insert FROM articles WHERE id = ? AND is_published = 1',
            [req.params.id]
        );
        if (rows.length === 0) return res.status(404).json({ message: "Article introuvable." });
        res.json(rows[0]);
    } catch (error) {
        console.error("Erreur détail article :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Liste complète (admin) — incluant les brouillons
app.get('/api/admin/articles', authenticateToken, isAdmin, async (req, res) => {
    if (!featureFlags.articlesTable) {
        return res.status(503).json({ message: "Migration articles.sql non appliquée." });
    }
    try {
        const [articles] = await pool.query(`
            SELECT id, title, excerpt, category, is_published, datetime_insert, datetime_update
            FROM articles
            ORDER BY datetime_insert DESC
        `);
        res.json(articles);
    } catch (error) {
        console.error("Erreur articles admin :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Créer un article (admin)
app.post('/api/admin/articles', authenticateToken, isAdmin, async (req, res) => {
    if (!featureFlags.articlesTable) {
        return res.status(503).json({ message: "Migration articles.sql non appliquée." });
    }
    const { title, excerpt, content, category, is_published } = req.body;
    if (!title || !content) {
        return res.status(400).json({ message: "Titre et contenu requis." });
    }
    try {
        const [result] = await pool.query(
            `INSERT INTO articles (title, excerpt, content, category, is_published, f_user_insert)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [title.slice(0, 255), (excerpt || '').slice(0, 500), content, (category || '').slice(0, 60) || null, is_published ? 1 : 0, req.user.id]
        );
        res.status(201).json({ message: "Article créé.", id: result.insertId });
    } catch (error) {
        console.error("Erreur création article :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Modifier un article (admin)
app.put('/api/admin/articles/:id', authenticateToken, isAdmin, async (req, res) => {
    const { title, excerpt, content, category, is_published } = req.body;
    try {
        await pool.query(
            `UPDATE articles
             SET title = ?, excerpt = ?, content = ?, category = ?, is_published = ?,
                 f_user_update = ?, datetime_update = NOW()
             WHERE id = ?`,
            [title, excerpt || null, content, category || null, is_published ? 1 : 0, req.user.id, req.params.id]
        );
        res.json({ message: "Article mis à jour." });
    } catch (error) {
        console.error("Erreur mise à jour article :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Supprimer un article (admin)
app.delete('/api/admin/articles/:id', authenticateToken, isAdmin, async (req, res) => {
    try {
        await pool.query('DELETE FROM articles WHERE id = ?', [req.params.id]);
        res.json({ message: "Article supprimé." });
    } catch (error) {
        console.error("Erreur suppression article :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// ==========================================
// 🎫 TICKETS / FEEDBACK
// ==========================================

// Créer un ticket (tout utilisateur authentifié)
app.post('/api/tickets', authenticateToken, async (req, res) => {
    if (!featureFlags.ticketsTable) {
        return res.status(503).json({ message: "Migration tickets.sql non appliquée." });
    }
    const { type, subject, message } = req.body;
    if (!subject || !message) {
        return res.status(400).json({ message: "Sujet et message requis." });
    }
    const validTypes = ['bug', 'question', 'avis', 'autre'];
    const ticketType = validTypes.includes(type) ? type : 'autre';

    try {
        const [result] = await pool.query(
            'INSERT INTO tickets (f_user, type, subject, message) VALUES (?, ?, ?, ?)',
            [req.user.id, ticketType, subject.slice(0, 200), message.slice(0, 5000)]
        );
        res.status(201).json({ message: "Ticket envoyé. Notre équipe vous répondra rapidement.", id: result.insertId });
    } catch (error) {
        console.error("Erreur création ticket :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Mes tickets (utilisateur courant)
app.get('/api/tickets/me', authenticateToken, async (req, res) => {
    if (!featureFlags.ticketsTable) return res.json([]);
    try {
        const [tickets] = await pool.query(
            `SELECT id, type, subject, message, status, admin_response, datetime_insert, datetime_update
             FROM tickets WHERE f_user = ? ORDER BY datetime_insert DESC`,
            [req.user.id]
        );
        res.json(tickets);
    } catch (error) {
        console.error("Erreur lecture tickets :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Tous les tickets (admin)
app.get('/api/admin/tickets', authenticateToken, isAdmin, async (req, res) => {
    if (!featureFlags.ticketsTable) {
        return res.status(503).json({ message: "Migration tickets.sql non appliquée." });
    }
    try {
        const [tickets] = await pool.query(`
            SELECT t.*, u.username, u.email
            FROM tickets t
            JOIN users u ON u.id = t.f_user
            ORDER BY FIELD(t.status, 'ouvert', 'en_cours', 'resolu', 'ferme'), t.datetime_insert DESC
        `);
        res.json(tickets);
    } catch (error) {
        console.error("Erreur tickets admin :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Mettre à jour un ticket (admin)
app.put('/api/admin/tickets/:id', authenticateToken, isAdmin, async (req, res) => {
    const { status, admin_response } = req.body;
    const validStatuses = ['ouvert', 'en_cours', 'resolu', 'ferme'];
    if (status && !validStatuses.includes(status)) {
        return res.status(400).json({ message: "Statut invalide." });
    }

    try {
        const updates = [];
        const params = [];
        if (status) { updates.push('status = ?'); params.push(status); }
        if (admin_response !== undefined) { updates.push('admin_response = ?'); params.push(admin_response); }
        updates.push('datetime_update = NOW()');
        params.push(req.params.id);

        await pool.query(`UPDATE tickets SET ${updates.join(', ')} WHERE id = ?`, params);
        res.json({ message: "Ticket mis à jour." });
    } catch (error) {
        console.error("Erreur mise à jour ticket :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// 📊 Statistiques d'activité — poses d'implants par mois (12 derniers mois)
app.get('/api/stats/poses-mensuelles', authenticateToken, async (req, res) => {
    try {
        const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
        if (syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }

        let sql = `
            SELECT DATE_FORMAT(date_treatment, '%Y-%m') AS mois,
                   COUNT(*) AS nombre
            FROM patient_allx_implant
            WHERE date_treatment >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
              AND comment != 'Doc importé'
        `;
        const params = [];
        if (sysdoctor) {
            sql += ` AND f_sysdoctor = ?`;
            params.push(sysdoctor);
        }
        sql += ` GROUP BY mois ORDER BY mois ASC`;

        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error("Erreur stats poses :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// 📊 Top des implants posés (filtré par docteur)
app.get('/api/stats/top-implants', authenticateToken, async (req, res) => {
    try {
        const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
        if (syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }

        let sql = `
            SELECT i.reference, i.summary, COUNT(*) AS nombre
            FROM patient_allx_implant pai
            JOIN implants i ON i.id = pai.f_sysimplant
            WHERE pai.comment != 'Doc importé'
        `;
        const params = [];
        if (sysdoctor) {
            sql += ` AND pai.f_sysdoctor = ?`;
            params.push(sysdoctor);
        }
        sql += ` GROUP BY i.id, i.reference, i.summary ORDER BY nombre DESC LIMIT 5`;

        const [rows] = await pool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error("Erreur stats top-implants :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Recherche d'un implant par code (EAN14, référence catalogue ou numéro de lot)
app.get('/api/scan/:code', authenticateToken, async (req, res) => {
    try {
        if (req.user.f_syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }

        const code = (req.params.code || '').trim();
        if (!code) {
            return res.status(400).json({ message: "Code vide." });
        }

        let sql = `
            SELECT
                i.id AS implant_id,
                i.reference AS reference_implant,
                i.summary AS description,
                i.EAN14,
                f.reference AS famille,
                s.batch_number AS lot,
                s.expiry_date AS peremption,
                s.quantity AS quantite_stock
            FROM implants i
            LEFT JOIN implant_family f ON i.f_implantfamily = f.id
            LEFT JOIN implant_allx_stock s ON s.f_sysimplant = i.id
            WHERE (i.EAN14 = ? OR i.reference = ? OR s.batch_number = ?)
        `;
        const params = [code, code, code];

        if (req.user.f_sysdoctor && featureFlags.stockByDoctor) {
            sql += ` AND (s.f_sysdoctor = ? OR s.f_sysdoctor IS NULL)`;
            params.push(req.user.f_sysdoctor);
        }

        const [resultats] = await pool.query(sql, params);

        if (resultats.length === 0) {
            return res.status(404).json({ message: "Aucun implant correspondant à ce code." });
        }

        res.json(resultats);
    } catch (error) {
        console.error("Erreur scan :", error);
        res.status(500).json({ message: "Erreur lors de la recherche." });
    }
});

// Route pour le registre de traçabilité
app.get('/api/tracabilite', authenticateToken, async (req, res) => {
    try {
        // 🔒 SÉCURISÉ : On lit l'identité depuis le vigile !
        const sysdoctor = req.user.f_sysdoctor;
        const syspatient = req.user.f_syspatient; 
        
        let sql = `
            SELECT p.first_name, p.last_name, pi.date_treatment, pi.tooth_palmer_number, 
                   pi.batch_number, pi.expiry_date, pi.b_failureswitch, pi.comment,
                   pi.attached_doc_url 
            FROM patient_allx_implant pi
            JOIN patients p ON pi.f_syspatient = p.id
        `;
        let params = [];

        if (syspatient) {
            sql += ` WHERE pi.f_syspatient = ?`;
            params.push(syspatient);
        } else if (sysdoctor) {
            sql += ` WHERE pi.f_sysdoctor = ?`;
            params.push(sysdoctor);
        }
        
        sql += ` ORDER BY pi.date_treatment DESC`;

        const [registre] = await pool.query(sql, params);
        res.status(200).json(registre);
    } catch (error) {
        console.error("Erreur traçabilité :", error);
        res.status(500).json({ erreur: "Impossible de récupérer le registre de traçabilité." });
    }
});

// --- RÉCUPÉRER LE PROFIL ---
app.get('/api/user/profile', authenticateToken, async (req, res) => {
    try {
        const { id, f_sysdoctor, f_syspatient } = req.user;

        let profileData = {};

        if (f_sysdoctor) {
            const [data] = await pool.query('SELECT * FROM doctors WHERE id = ?', [f_sysdoctor]);
            const [userData] = await pool.query('SELECT username, email FROM users WHERE id = ?', [id]);
            profileData = { ...data[0], username: userData[0].username, email: userData[0].email, type: 'docteur' };
        } else if (f_syspatient) {
            const [data] = await pool.query('SELECT * FROM patients WHERE id = ?', [f_syspatient]);
            const [userData] = await pool.query('SELECT username, email FROM users WHERE id = ?', [id]);
            profileData = { ...data[0], username: userData[0].username, email: userData[0].email, type: 'patient' };

            // 👨‍⚕️ Pour un patient, on joint aussi son médecin référent (si lié)
            const [docteurs] = await pool.query(`
                SELECT d.id, d.civility, d.first_name, d.last_name, d.email, d.medical_assoc_number
                FROM patient_allx_doctor pad
                JOIN doctors d ON d.id = pad.f_sysdoctor
                WHERE pad.f_syspatient = ?
                LIMIT 1
            `, [f_syspatient]);
            profileData.docteur = docteurs[0] || null;
        }

        res.json(profileData);
    } catch (error) {
        console.error("Erreur profil :", error);
        res.status(500).json({ message: "Erreur lors de la récupération du profil" });
    }
});

// --- METTRE À JOUR LE PROFIL ---
app.put('/api/user/profile', authenticateToken, async (req, res) => {
    try {
        // 🔒 SÉCURISÉ : Identité lue depuis le token
        const { id, f_sysdoctor, f_syspatient } = req.user;
        const updates = req.body;

        await pool.query('UPDATE users SET username = ?, email = ? WHERE id = ?', [updates.username, updates.email, id]);

        if (updates.password && updates.password.trim() !== '') {
            const saltRounds = 10;
            const hashedPassword = await bcrypt.hash(updates.password, saltRounds);
            await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, id]);
        }

        if (f_sysdoctor) {
            await pool.query(
                'UPDATE doctors SET civility = ?, medical_assoc_number = ? WHERE id = ?', 
                [updates.civility, updates.medical_assoc_number, f_sysdoctor] 
            );
        } else if (f_syspatient) {
            await pool.query(
                'UPDATE patients SET first_name = ?, last_name = ?, phone = ? WHERE id = ?', 
                [updates.first_name, updates.last_name, updates.phone || '', f_syspatient]
            );
        }

        res.json({ message: "Profil mis à jour avec succès !" });
    } catch (error) {
        console.error("Erreur de mise à jour profil :", error);
        res.status(500).json({ message: "Erreur lors de la mise à jour" });
    }
});

// --- 1. RÉCUPÉRER UN PATIENT DÉTAILLÉ ---
app.get('/api/patients/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;

        let patient;

        if (syspatient) {
            // 🛡️ Un patient ne peut consulter QUE son propre dossier
            if (parseInt(id, 10) !== syspatient) {
                return res.status(403).json({ message: "Accès refusé." });
            }
            const [rows] = await pool.query('SELECT * FROM patients WHERE id = ?', [id]);
            patient = rows;
        } else if (sysdoctor) {
            // 🛡️ Un docteur doit être lié au patient via patient_allx_doctor
            const [rows] = await pool.query(`
                SELECT p.* FROM patients p
                JOIN patient_allx_doctor pad ON p.id = pad.f_syspatient
                WHERE p.id = ? AND pad.f_sysdoctor = ?
            `, [id, sysdoctor]);
            patient = rows;
        } else {
            // 👑 Admin : voit n'importe quel patient
            const [rows] = await pool.query('SELECT * FROM patients WHERE id = ?', [id]);
            patient = rows;
        }

        if (patient.length === 0) return res.status(404).json({ message: "Patient non trouvé" });

        const [implants] = await pool.query(
            'SELECT * FROM patient_allx_implant WHERE f_syspatient = ? ORDER BY date_treatment DESC',
            [id]
        );

        res.json({ ...patient[0], implants });
    } catch (error) {
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// MODIFIER UN PATIENT
app.put('/api/patients/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const data = req.body;
        const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;

        // 🛡️ Filtrage rôle : un patient ne peut pas modifier ce dossier ici (route /api/user/profile),
        //    un docteur doit être lié, un admin peut tout faire.
        if (syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }
        if (sysdoctor) {
            const [link] = await pool.query(
                'SELECT 1 FROM patient_allx_doctor WHERE f_syspatient = ? AND f_sysdoctor = ?',
                [id, sysdoctor]
            );
            if (link.length === 0) {
                return res.status(403).json({ message: "Ce patient n'est pas dans votre fichier." });
            }
        }

        const sql = `UPDATE patients SET
            first_name = ?, last_name = ?, email = ?, phone = ?,
            address = ?, city = ?, zip_code = ?, gender = ?, date_birth = ?
            WHERE id = ?`;

        await pool.query(sql, [
            data.first_name, data.last_name, data.email, data.phone,
            data.address, data.city, data.zip_code, data.gender, data.date_birth, id
        ]);
        res.json({ message: "Patient mis à jour" });
    } catch (error) {
        res.status(500).json({ message: "Erreur lors de la modification" });
    }
});

// SUPPRIMER UN PATIENT
app.delete('/api/patients/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;

        // 🛡️ Filtrage rôle : seuls admin et docteur lié peuvent supprimer
        if (syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }
        if (sysdoctor) {
            const [link] = await pool.query(
                'SELECT 1 FROM patient_allx_doctor WHERE f_syspatient = ? AND f_sysdoctor = ?',
                [id, sysdoctor]
            );
            if (link.length === 0) {
                return res.status(403).json({ message: "Ce patient n'est pas dans votre fichier." });
            }
        }

        await pool.query('DELETE FROM patient_allx_implant WHERE f_syspatient = ?', [id]);
        await pool.query('DELETE FROM patient_allx_doctor WHERE f_syspatient = ?', [id]);
        await pool.query('DELETE FROM patients WHERE id = ?', [id]);
        res.json({ message: "Patient supprimé avec succès" });
    } catch (error) {
        res.status(500).json({ message: "Erreur lors de la suppression" });
    }
});

// ==========================================
// 📧 MOT DE PASSE OUBLIÉ
// ==========================================
app.post('/api/forgot-password', async (req, res) => {
    const { email } = req.body;
    // 🛡️ Réponse uniforme : on renvoie toujours le même message, qu'il existe ou non
    //    de compte avec cet email. Évite l'énumération.
    const reponseGenerique = { message: "Si un compte existe pour cet email, un lien de réinitialisation a été envoyé." };

    try {
        const [users] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
        if (users.length === 0) return res.json(reponseGenerique);

        const resetToken = jwt.sign({ id: users[0].id }, SECRET_KEY, { expiresIn: '15m' });
        const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173';
        const resetLink = `${frontendUrl}/reset-password?token=${resetToken}`;

        const envoye = await envoyerEmail({
            to: email,
            subject: 'Réinitialisation de votre mot de passe',
            html: `<p>Bonjour,</p><p>Cliquez sur le lien ci-dessous pour réinitialiser votre mot de passe (valable 15 minutes) :</p>
                   <a href="${resetLink}">Réinitialiser mon mot de passe</a>`,
        });
        if (!envoye) {
            return res.status(500).json({ message: "Service d'envoi d'email indisponible." });
        }

        res.json(reponseGenerique);
    } catch (error) {
        console.error("Erreur forgot-password :", error);
        res.status(500).json({ message: "Erreur lors de l'envoi de l'email." });
    }
});

// 🔓 PAS DE VIGILE ICI ! L'utilisateur n'est pas connecté quand il clique sur son email.
app.post('/api/reset-password', async (req, res) => {
    const { token, newPassword } = req.body;
    try {
        const decoded = jwt.verify(token, SECRET_KEY);
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        
        await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, decoded.id]);
        res.json({ message: "Mot de passe modifié avec succès !" });
    } catch (error) {
        res.status(400).json({ message: "Lien invalide ou expiré." });
    }
});

app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
});