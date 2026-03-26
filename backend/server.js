import express from 'express';
import cors from 'cors';
import mysql from 'mysql2/promise'; 
import dotenv from 'dotenv'; 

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

app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
});