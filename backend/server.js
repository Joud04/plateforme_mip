import express from 'express';
import cors from 'cors';
import mysql from 'mysql2/promise'; 
import dotenv from 'dotenv'; 
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config(); 

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

//Configuration de la connexion à la base de données
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Autoriser le navigateur à lire les fichiers du dossier uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Configuration de Multer pour nommer et ranger les fichiers
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/'); 
    },
    filename: (req, file, cb) => {
        // On donne un nom unique basé sur la date pour éviter d'écraser des fichiers
        cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// Route pour uploader un document de traçabilité
app.post('/api/upload-document', upload.single('fichier'), async (req, res) => {
    try {
        const { id_patient, type_document } = req.body; 
        
        // On récupère le docteur qui a envoyé le fichier
        const sysdoctor = req.headers['f-sysdoctor'];
        const docId = (sysdoctor && sysdoctor !== 'null' && sysdoctor.trim() !== '') ? sysdoctor : 1; // 1 par défaut si Admin
        
        if (!req.file) {
            return res.status(400).json({ message: "Aucun fichier n'a été envoyé." });
        }

        const fileUrl = `/uploads/${req.file.filename}`;

        // On essaie de mettre à jour le dernier implant du patient
        const sqlUpdate = `
            UPDATE patient_allx_implant 
            SET attached_doc_url = ?, attached_doc_datetime = NOW() 
            WHERE f_syspatient = ? 
            ORDER BY id DESC LIMIT 1
        `;
        const [result] = await pool.query(sqlUpdate, [fileUrl, id_patient]);

//On crée la ligne
        if (result.affectedRows === 0) {
            
            //On cherche un vrai ID d'implant qui existe dans le catalogue
            const [implantExiste] = await pool.query("SELECT id FROM implants LIMIT 1");
            
            // Sécurité : Si le catalogue d'implants est vide on bloque 
            if (implantExiste.length === 0) {
                return res.status(400).json({ message: "Impossible d'ajouter le document : votre catalogue d'implants est totalement vide en base de données." });
            }
            
            const vraiImplantId = implantExiste[0].id; // On récupère l'ID qui existe vraiment

            // On insère avec ce vrai ID (vraiImplantId)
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

//Route d'accueil
app.get('/', (req, res) => {
    res.send("Serveur Backend opérationnel");
});

// Le test de connexion MySQL 
app.get('/api/test-db', async (req, res) => {
    try {
        // Test de calcul SQL pour voir si ça marche
        const [rows] = await pool.query('SELECT 1 + 1 AS solution');
        res.json({ 
            message: "Connexion à MySQL réussie", 
            resultat: rows[0].solution 
        });
    } catch (error) {
        console.error("Erreur de connexion à la BDD :", error);
        res.status(500).json({ erreur: "Impossible de se connecter à MySQL. Vérifie ton fichier .env !" });
    }
});

// Récupérer la liste de tous les patients
app.get('/api/patients', async (req, res) => {
    try {
        // On regarde si un numéro de docteur est envoyé par React
        const sysdoctor = req.headers['f-sysdoctor'];
        let sql = 'SELECT * FROM patients';
        let params = [];

        // Si f-sysdoctor existe et n'est pas vide (donc ce n'est PAS un admin)
        if (sysdoctor && sysdoctor !== 'null' && sysdoctor.trim() !== '') {
            sql = `
                SELECT p.* FROM patients p
                JOIN patient_allx_doctor pad ON p.id = pad.f_syspatient
                WHERE pad.f_sysdoctor = ?
            `;
            params.push(sysdoctor);
        }

        const [patients] = await pool.query(sql, params);
        res.json(patients);
    } catch (error) {
        console.error("Erreur lors de la récupération des patients :", error);
        res.status(500).json({ erreur: "Impossible de récupérer les patients" });
    }
});

// Ajouter un nouveau patient
app.post('/api/patients', async (req, res) => {
    const { prenom, nom, email, civility } = req.body; 
    
    // On récupère le badge du docteur qui crée ce patient
    const sysdoctor = req.headers['f-sysdoctor']; 

    try {
        // On insère le patient avec toutes les colonnes de traçabilité obligatoires
        const requetePatient = `
            INSERT INTO patients (
                first_name, last_name, email, civility,
                datetime_insert, f_user_insert, datetime_update, f_user_update
            ) VALUES (?, ?, ?, ?, NOW(), 1, NOW(), 1)
        `;
        const valeursPatient = [prenom, nom, email, civility]; 

        const [resultat] = await pool.query(requetePatient, valeursPatient);
        const newPatientId = resultat.insertId;

// Lier le patient au docteur seulement si c'est un docteur qui le crée
        if (sysdoctor && sysdoctor !== 'null' && sysdoctor.trim() !== '') {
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

        //On crypte le mot de passe avant de l'envoyer à la base
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);

        if (role === 'patient') {
            //On vérifie si le docteur a bien créé un dossier avec cet email
            const [dossiersExistants] = await pool.query('SELECT id FROM patients WHERE email = ?', [email]);
            
            if (dossiersExistants.length === 0) {
                return res.status(400).json({ message: "Aucun dossier trouvé avec cet email. Votre praticien doit d'abord créer votre fiche." });
            }
            
            const patientId = dossiersExistants[0].id; // On récupère son ID dans la table patients

            //On lui crée ses accès de connexion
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

            //On utilise "hashedPassword" 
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

    // Vérification 
    if (!email || !password) {
        return res.status(400).json({ message: "Veuillez fournir un email et un mot de passe." });
    }

    try {
        const sql = "SELECT * FROM users WHERE email = ?";
        const [results] = await pool.query(sql, [email]);

        // Si on ne trouve personne avec cet email
        if (results.length === 0) {
            return res.status(401).json({ message: "Email ou mot de passe incorrect." });
        }

        const user = results[0];

        // On compare le mot de passe tapé avec le mot de passe crypté en BDD
        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res.status(401).json({ message: "Email ou mot de passe incorrect." });
        }

        // On crée le Token
        const token = jwt.sign(
            { id: user.id, email: user.email }, 
            "MA_CLE_SECRETE_TRES_SECURISEE_POUR_MIP", 
            { expiresIn: '24h' }
        );

// On renvoie le succès et le token au frontend
        res.status(200).json({
            message: "Connexion réussie",
            token: token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                f_sysdoctor: user.f_sysdoctor, //Renvoyer si c'est un docteur
                f_syspatient: user.f_syspatient //Renvoyer si c'est un patient
            }
        });

    } catch (error) {
        console.error("Erreur de vérification (Login) :", error);
        res.status(500).json({ message: "Erreur lors de la vérification du mot de passe." });
    }
});

// Route pour récupérer les biomatériaux (Catalogue + Stock)
app.get('/api/biomateriaux', async (req, res) => {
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
app.get('/api/tracabilite', async (req, res) => {
    try {
        const sysdoctor = req.headers['f-sysdoctor'];
        const syspatient = req.headers['f-syspatient']; 
        
        let sql = `
            SELECT p.first_name, p.last_name, pi.date_treatment, pi.tooth_palmer_number, 
                   pi.batch_number, pi.expiry_date, pi.b_failureswitch, pi.comment,
                   pi.attached_doc_url 
            FROM patient_allx_implant pi
            JOIN patients p ON pi.f_syspatient = p.id
        `;
        let params = [];

        //Si c'est un patient, il ne voit QUE LUI
        if (syspatient && syspatient !== 'null' && syspatient.trim() !== '') {
            sql += ` WHERE pi.f_syspatient = ?`;
            params.push(syspatient);
        }
        // Sinon, si c'est un docteur, il voit ses patients
        else if (sysdoctor && sysdoctor !== 'null' && sysdoctor.trim() !== '') {
            sql += ` WHERE pi.f_sysdoctor = ?`;
            params.push(sysdoctor);
        }
        
        sql += ` ORDER BY pi.date_treatment DESC`;

        const [registre] = await pool.query(sql, params);
        res.status(200).json(registre);
    } catch (error) {
        console.error("Erreur lors de la récupération de la traçabilité :", error);
        res.status(500).json({ erreur: "Impossible de récupérer le registre de traçabilité." });
    }
});

app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
});