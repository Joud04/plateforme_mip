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

dotenv.config(); 

const app = express();
const PORT = 5000;

// La clé secrète partagée (Très important de toujours utiliser la même)
const SECRET_KEY = process.env.JWT_SECRET || 'MIP_SECRET_KEY';

app.use(cors());
app.use(express.json());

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

// ==========================================
// 🛡️ MIDDLEWARE DE SÉCURITÉ (LE VIGILE)
// ==========================================
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ message: "Accès refusé. Aucun jeton de sécurité." });

    jwt.verify(token, SECRET_KEY, (err, decodedUser) => {
        if (err) return res.status(403).json({ message: "Jeton invalide ou expiré." });
        
        req.user = decodedUser; 
        next(); 
    });
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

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
        
        // 🔒 SÉCURISÉ : On récupère l'identité depuis le vigile, pas depuis le header
        const docId = req.user.f_sysdoctor || 1; 
        
        if (!req.file) {
            return res.status(400).json({ message: "Aucun fichier n'a été envoyé." });
        }

        const fileUrl = `/uploads/${req.file.filename}`;

        const sqlUpdate = `
            UPDATE patient_allx_implant 
            SET attached_doc_url = ?, attached_doc_datetime = NOW() 
            WHERE f_syspatient = ? 
            ORDER BY id DESC LIMIT 1
        `;
        const [result] = await pool.query(sqlUpdate, [fileUrl, id_patient]);

        if (result.affectedRows === 0) {
            const [implantExiste] = await pool.query("SELECT id FROM implants LIMIT 1");
            
            if (implantExiste.length === 0) {
                return res.status(400).json({ message: "Impossible d'ajouter le document : catalogue d'implants vide." });
            }
            
            const vraiImplantId = implantExiste[0].id; 

            const sqlInsert = `
                INSERT INTO patient_allx_implant (
                    f_syspatient, f_sysdoctor, f_sysimplant, tooth_palmer_number, attached_doc_url, attached_doc_datetime, 
                    date_treatment, batch_number, expiry_date, comment,
                    f_user_insert, datetime_insert, f_user_update, datetime_update
                ) 
                VALUES (?, ?, ?, 0, ?, NOW(), CURDATE(), 'Doc importé', CURDATE(), ?, 1, NOW(), 1, NOW())
            `;
            
            await pool.query(sqlInsert, [id_patient, docId, vraiImplantId, fileUrl, type_document]);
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

// Ajouter un nouveau patient
app.post('/api/patients', authenticateToken, async (req, res) => {
    const { prenom, nom, email, civility } = req.body; 
    
    // 🔒 SÉCURISÉ : On récupère l'identité depuis le vigile
    const sysdoctor = req.user.f_sysdoctor; 

    try {
        const requetePatient = `
            INSERT INTO patients (
                first_name, last_name, email, civility,
                datetime_insert, f_user_insert, datetime_update, f_user_update
            ) VALUES (?, ?, ?, ?, NOW(), 1, NOW(), 1)
        `;
        const valeursPatient = [prenom, nom, email, civility]; 

        const [resultat] = await pool.query(requetePatient, valeursPatient);
        const newPatientId = resultat.insertId;

        if (sysdoctor) {
            const requeteLiaison = `
                INSERT INTO patient_allx_doctor (
                    f_syspatient, f_sysdoctor, 
                    datetime_insert, f_user_insert, datetime_update, f_user_update
                )
                VALUES (?, ?, NOW(), 1, NOW(), 1)
            `;
            await pool.query(requeteLiaison, [newPatientId, sysdoctor]);
        }

        res.status(201).json({ message: "Patient ajouté avec succès !", id: newPatientId });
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
            const [dossiersExistants] = await pool.query('SELECT id FROM patients WHERE email = ?', [email]);
            
            if (dossiersExistants.length === 0) {
                return res.status(400).json({ message: "Aucun dossier trouvé avec cet email." });
            }
            
            const patientId = dossiersExistants[0].id;

            const sqlInsertUser = 'INSERT INTO users (username, email, password, f_syspatient) VALUES (?, ?, ?, ?)';
            await pool.query(sqlInsertUser, [username, email, hashedPassword, patientId]);

            return res.status(201).json({ message: 'Espace Patient activé avec succès !' });
        }

        if (role === 'docteur') {
            const nomParts = username.split(' ');
            const firstName = nomParts[0];
            const lastName = nomParts.slice(1).join(' ') || 'Inconnu';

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
            const sqlInsertAdmin = 'INSERT INTO users (username, email, password) VALUES (?, ?, ?)';
            await pool.query(sqlInsertAdmin, [username, email, hashedPassword]);

            return res.status(201).json({ message: 'Compte Administrateur créé avec succès !' });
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

// Route pour récupérer les biomatériaux
app.get('/api/biomateriaux', authenticateToken, async (req, res) => {
    try {
        const sql = `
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
        `;
        
        const [materiaux] = await pool.query(sql);
        res.status(200).json(materiaux);
    } catch (error) {
        console.error("Erreur lors de la récupération des biomatériaux :", error);
        res.status(500).json({ erreur: "Impossible de récupérer les données des biomatériaux." });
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
        // 🔒 SÉCURISÉ : Identité lue depuis le token, plus besoin de 'user-info'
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
        }

        res.json(profileData);
    } catch (error) {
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
        const sysdoctor = req.user.f_sysdoctor;

        let patient;
        
        if (sysdoctor) {
            // Un docteur doit être lié au patient
            const [rows] = await pool.query(`
                SELECT p.* FROM patients p
                JOIN patient_allx_doctor pad ON p.id = pad.f_syspatient
                WHERE p.id = ? AND pad.f_sysdoctor = ?
            `, [id, sysdoctor]);
            patient = rows;
        } else {
            // Un Admin (ou autre) voit le patient sans condition de lien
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
        await pool.query('DELETE FROM patient_allx_implant WHERE f_syspatient = ?', [id]);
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
    try {
        const [users] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
        if (users.length === 0) return res.status(404).json({ message: "Aucun compte lié à cet email." });

        const resetToken = jwt.sign({ id: users[0].id }, SECRET_KEY, { expiresIn: '15m' });

        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: 'ton.email.mip@gmail.com', 
                pass: 'ton_mot_de_passe_d_application' 
            }
        });

        const resetLink = `http://localhost:5173/reset-password?token=${resetToken}`;

        await transporter.sendMail({
            from: '"My Implant Passport" <no-reply@mip.com>',
            to: email,
            subject: 'Réinitialisation de votre mot de passe',
            html: `<p>Bonjour,</p><p>Cliquez sur le lien ci-dessous pour réinitialiser votre mot de passe (valable 15 minutes) :</p>
                   <a href="${resetLink}">Réinitialiser mon mot de passe</a>`
        });

        res.json({ message: "Email de réinitialisation envoyé !" });
    } catch (error) {
        console.error(error);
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