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
        const { id_patient, type_document } = req.body; // Données envoyées avec le fichier
        
        if (!req.file) {
            return res.status(400).json({ message: "Aucun fichier n'a été envoyé." });
        }

        const fileUrl = `/uploads/${req.file.filename}`;

        // Exemple : On enregistre le lien du document dans le dossier du patient
        const sql = `
            UPDATE patient_allx_implant 
            SET attached_doc_url = ?, attached_doc_datetime = NOW() 
            WHERE f_syspatient = ? 
            ORDER BY id DESC LIMIT 1
        `; // Met à jour le dernier implant du patient
        
        await pool.query(sql, [fileUrl, id_patient]);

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
        // On demande à MySQL de lire toute la table des patients
        const [patients] = await pool.query('SELECT * FROM patients');
        
        // On renvoie le résultat au format JSON pour que React puisse le lire 
        res.json(patients);
    } catch (error) {
        console.error("Erreur lors de la récupération des patients :", error);
        res.status(500).json({ erreur: "Impossible de récupérer les patients" });
    }
});

// Ajouter un nouveau patient
app.post('/api/patients', async (req, res) => {
    const { nom, prenom, email, civility } = req.body;

    try {
        const requete = 'INSERT INTO patients (first_name, last_name, email, civility) VALUES (?, ?, ?, ?)';
        const valeurs = [nom, prenom, email, civility];

        // On envoie l'ordre à MySQL les ? protègent contre les injections SQL
        const [resultat] = await pool.query(requete, valeurs);
        
        res.status(201).json({ message: "Patient ajouté avec succès !", id: resultat.insertId });
    } catch (error) {
        console.error("Erreur lors de l'ajout du patient :", error);
        res.status(500).json({ erreur: "Impossible d'ajouter le patient." });
    }
});


// Route pour la création de compte (Register)
app.post('/api/register', async (req, res) => {
    try {
        // On récupère TOUTES les infos du formulaire
        const { username, email, password, role, civility, medical_assoc_number, f_country } = req.body;

        if (role === 'docteur') {
            const nomParts = username.split(' ');
            const firstName = nomParts[0];
            const lastName = nomParts.slice(1).join(' ') || 'Inconnu';

            // On utilise les VRAIES valeurs envoyées par le formulaire !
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
            await pool.query(sqlInsertUser, [username, email, password, newDoctorId]);

            return res.status(201).json({ message: 'Compte Docteur créé avec succès !' });

        } else {
            const sqlInsertAdmin = 'INSERT INTO users (username, email, password) VALUES (?, ?, ?)';
            await pool.query(sqlInsertAdmin, [username, email, password]);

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
app.post('/api/login', async (req, res) => { // Ajout de 'async' ici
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
                email: user.email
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
        const sql = `
            SELECT 
                p.first_name, 
                p.last_name, 
                pi.date_treatment, 
                pi.tooth_palmer_number, 
                pi.batch_number, 
                pi.expiry_date,
                pi.b_failureswitch,
                pi.comment
            FROM patient_allx_implant pi
            JOIN patients p ON pi.f_syspatient = p.id
            ORDER BY pi.date_treatment DESC
        `;
        
        const [registre] = await pool.query(sql);
        res.status(200).json(registre);
    } catch (error) {
        console.error("Erreur lors de la récupération de la traçabilité :", error);
        res.status(500).json({ erreur: "Impossible de récupérer le registre de traçabilité." });
    }
});

app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
});