import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import { z } from 'zod';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { validerIBAN, validerBIC } from './lib/validation.js';
import { storageS3Enabled, repliquerVersS3, fluxDepuisS3, supprimerDeS3, garantirFichierLocal } from './lib/storage.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// 🌐 Render fournit automatiquement RENDER_EXTERNAL_URL (URL publique du service,
//    ex. https://mip-platform.onrender.com). Comme le frontend est servi en
//    same-origin par ce même service, on l'utilise comme fallback pour CORS_ORIGIN
//    et FRONTEND_URL quand ils ne sont pas fournis explicitement. Évite l'œuf-poule
//    de devoir renseigner l'URL manuellement avant la 1ère création du service.
if (process.env.RENDER_EXTERNAL_URL) {
    if (!process.env.CORS_ORIGIN) process.env.CORS_ORIGIN = process.env.RENDER_EXTERNAL_URL;
    if (!process.env.FRONTEND_URL) process.env.FRONTEND_URL = process.env.RENDER_EXTERNAL_URL;
}

// 🛡️ Validation stricte des variables d'environnement au démarrage.
//    En prod, JAMAIS de valeur par défaut silencieuse — on échoue tôt et bruyamment.
//    (CORS_ORIGIN / FRONTEND_URL acceptent le fallback RENDER_EXTERNAL_URL ci-dessus.)
const REQUIRED_ENV = ['JWT_SECRET', 'DB_HOST', 'DB_USER', 'DB_NAME', 'CORS_ORIGIN', 'FRONTEND_URL'];
const manquantes = REQUIRED_ENV.filter(v => !process.env[v]);
if (manquantes.length > 0) {
    throw new Error(`Variables d'environnement manquantes : ${manquantes.join(', ')}. Voir backend/.env.example.`);
}
if (process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET trop court. Générer ≥ 32 caractères : openssl rand -hex 32");
}
const SECRET_KEY = process.env.JWT_SECRET;

// 🔒 Coût bcrypt — HDS recommande ≥ 12 (≈ 250 ms par hash, dissuade le brute-force).
//    Ne pas descendre en dessous en prod. Tunable via env BCRYPT_ROUNDS si besoin (tests).
const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12', 10);
if (IS_PRODUCTION && BCRYPT_ROUNDS < 12) {
    throw new Error(`BCRYPT_ROUNDS=${BCRYPT_ROUNDS} insuffisant en production HDS (≥ 12 requis).`);
}

// 🛡️ Headers de sécurité (XSS, clickjacking, MIME-sniffing, HSTS si HTTPS, etc.)
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // pour servir /uploads vers le frontend
}));

// 🛡️ CORS restreint aux origines autorisées (configurées dans .env, séparées par virgule)
const allowedOrigins = process.env.CORS_ORIGIN.split(',').map(o => o.trim());
app.use(cors({
    origin: allowedOrigins,
    credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// 🍪 Options du cookie de session (httpOnly + Secure en prod + SameSite Strict)
const COOKIE_OPTIONS = {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: IS_PRODUCTION ? 'strict' : 'lax',
    maxAge: 24 * 60 * 60 * 1000, // 24h, aligné sur la durée de vie du JWT
    path: '/',
};

// 🛡️ Rate limiters — protègent les endpoints sensibles contre brute-force et abus.
//    RATE_LIMIT_DISABLED=true désactive les limiteurs (UNIQUEMENT pour les tests
//    automatisés en environnement isolé). Par défaut, les limiteurs sont ACTIFS.
const RATE_LIMIT_DISABLED = process.env.RATE_LIMIT_DISABLED === 'true';
const sansLimite = (req, res, next) => next();
const limiteurAuth = RATE_LIMIT_DISABLED ? sansLimite : rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: "Trop de tentatives. Réessayez dans 15 minutes." },
});
const limiteurMotDePasse = RATE_LIMIT_DISABLED ? sansLimite : rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: "Trop de demandes. Réessayez dans 1 heure." },
});
if (RATE_LIMIT_DISABLED) console.warn('⚠️  RATE_LIMIT_DISABLED=true — rate limiting désactivé (réservé aux tests).');

// 🛡️ Schémas zod et middleware de validation des inputs
const motDePasseSchema = z.string()
    .min(12, "Mot de passe : 12 caractères minimum")
    .max(200, "Mot de passe trop long")
    .regex(/[a-zA-Z]/, "Mot de passe : au moins une lettre")
    .regex(/[0-9]/, "Mot de passe : au moins un chiffre");

const schemas = {
    login: z.object({
        email: z.string().email("Email invalide").max(120),
        password: z.string().min(1, "Mot de passe requis").max(200),
        remember_me: z.boolean().optional(),
    }),
    register: z.object({
        username: z.string().min(2, "Nom : 2 caractères minimum").max(25, "Nom d'utilisateur : 25 caractères maximum"),
        email: z.string().email("Email invalide").max(120),
        password: motDePasseSchema,
        role: z.enum(['patient', 'docteur'], { message: "Rôle invalide" }),
        civility: z.union([z.string(), z.number()]).optional().nullable(),
        medical_assoc_number: z.string().max(50).optional().nullable(),
        f_country: z.union([z.string(), z.number()]).optional().nullable(),
        activation_code: z.string().max(20).optional().nullable(),
        // ✅ RGPD — consentement obligatoire (le frontend ne doit jamais l'envoyer sans coché).
        //    Si absent ou false → 400. Stocké en BDD via colonne consent_cgu_datetime.
        consent_cgu: z.literal(true, { message: "Acceptation des CGU et de la politique de confidentialité requise." }),
    }),
    // ✏️ Mise à jour du profil utilisateur (PUT /api/user/profile). Tous les champs
    //    sont optionnels — l'endpoint n'update que ceux fournis. Les contraintes
    //    métiers (mot de passe fort, vérif ancien mot de passe) sont gérées en plus.
    profileUpdate: z.object({
        username: z.string().min(2).max(25, "Nom d'utilisateur : 25 caractères maximum").optional(),
        email: z.string().email().max(120).optional(),
        password: z.string().max(200).optional(),
        currentPassword: z.string().max(200).optional(),
        civility: z.union([z.string(), z.number()]).optional(),
        medical_assoc_number: z.string().max(50).optional().nullable(),
        first_name: z.string().max(50).optional(),
        last_name: z.string().max(50).optional(),
        phone: z.string().max(40).optional().nullable(),
    }).refine(
        // Si on change le mot de passe, il doit respecter la politique de sécurité.
        (d) => !d.password || d.password === '' || (d.password.length >= 12 && /[a-zA-Z]/.test(d.password) && /[0-9]/.test(d.password)),
        { message: "Mot de passe : 12 caractères minimum, au moins une lettre et un chiffre.", path: ['password'] }
    ),
    // 🌟 Inscription docteur ATOMIQUE — compte + plan + mandat SEPA en une transaction.
    //    Réutilise les mêmes règles que `register` (compte) et `submit-mandate` (mandat)
    //    afin que les validations côté frontend (validators.js) restent alignées.
    registerWithMandate: z.object({
        // Compte
        username: z.string().min(2, "Nom : 2 caractères minimum").max(25, "Nom d'utilisateur : 25 caractères maximum"),
        email: z.string().email("Email invalide").max(120),
        password: motDePasseSchema,
        civility: z.union([z.string(), z.number()]).optional().nullable(),
        medical_assoc_number: z.string().min(1, "Numéro d'ordre / RPPS requis").max(50),
        f_country: z.union([z.string(), z.number()]).optional().nullable(),
        // 🆕 Onboarding renforcé (demande client) : téléphone praticien obligatoire + pays.
        telephone: z.string().min(5, "Téléphone requis").max(40),
        pays: z.string().max(80).optional().nullable(),
        consent_cgu: z.literal(true, { message: "Acceptation des CGU et de la politique de confidentialité requise." }),
        // Plan + mandat
        plan: z.enum(['solo_s', 'solo_l', 'lab', 'clinic_s', 'clinic_l']),
        holder_name: z.string().min(2).max(120),
        iban: z.string().min(15).max(42),
        bic: z.union([z.string().max(11), z.literal('')]).optional().nullable(),
        billing_address: z.string().min(5).max(200),
        billing_city: z.string().min(1).max(80),
        billing_zip: z.string().min(3).max(20),
        billing_country: z.string().max(60).optional().nullable(),
        mandate_accepted: z.literal(true, { message: "Acceptation du mandat SEPA requise." }),
    }),
    forgotPassword: z.object({ email: z.string().email().max(120) }),
    resetPassword: z.object({ token: z.string().min(10).max(2000), newPassword: motDePasseSchema }),
    invitationConsume: z.object({
        token: z.string().min(32).max(200),
        username: z.string().min(2).max(25, "Nom d'utilisateur : 25 caractères maximum"),
        password: motDePasseSchema,
        // ✅ RGPD — consentement obligatoire pour l'activation patient
        consent_cgu: z.literal(true, { message: "Acceptation des CGU et de la politique de confidentialité requise." }),
    }),
    invitationPreview: z.object({ token: z.string().min(32).max(200) }),
    // 🛡️ Champs obligatoires (demande client) : nom, prénom, email, adresse, genre (civility).
    patientCreate: z.object({
        prenom: z.string().min(1, "Prénom requis").max(80),
        nom: z.string().min(1, "Nom requis").max(80),
        email: z.string().email("Email invalide").max(120),
        civility: z.union([z.string(), z.number()]).refine(
            (v) => v !== undefined && v !== null && String(v).trim() !== '',
            { message: "Genre requis" }
        ),
        adresse: z.string().min(1, "Adresse requise").max(200),
        // 🆕 Onboarding renforcé (demande client) : téléphone + date de naissance obligatoires.
        telephone: z.string().min(5, "Téléphone requis").max(40),
        date_naissance: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date de naissance requise"),
        pays: z.string().max(80).optional().nullable(),
        ville: z.string().max(80).optional().nullable(),
        code_postal: z.string().max(20).optional().nullable(),
    }),
    patientUpdate: z.object({
        first_name: z.string().min(1, "Prénom requis").max(80),
        last_name: z.string().min(1, "Nom requis").max(80),
        email: z.string().email("Email invalide").max(120),
        address: z.string().min(1, "Adresse requise").max(200),
        civility: z.union([z.string(), z.number()]).refine(
            (v) => v !== undefined && v !== null && String(v).trim() !== '',
            { message: "Genre requis" }
        ),
        phone: z.string().max(40).optional().nullable(),
        city: z.string().max(80).optional().nullable(),
        zip_code: z.string().max(20).optional().nullable(),
        gender: z.union([z.string(), z.number()]).optional().nullable(),
        date_birth: z.union([z.string(), z.null()]).optional(),
    }),
    implantCreate: z.object({
        reference: z.string().min(1).max(100),
        summary: z.string().max(255).optional().nullable(),
        EAN14: z.string().max(20).optional().nullable(),
        marque: z.string().max(100).optional().nullable(),
        taille: z.string().max(40).optional().nullable(),
        diametre: z.string().max(40).optional().nullable(),
        longueur: z.string().max(40).optional().nullable(),
    }),
    article: z.object({
        title: z.string().min(1).max(255),
        excerpt: z.string().max(500).optional().nullable(),
        content: z.string().min(1).max(50000),
        category: z.string().max(60).optional().nullable(),
        is_published: z.union([z.boolean(), z.number()]).optional(),
    }),
    ticket: z.object({
        type: z.enum(['bug', 'question', 'avis', 'autre']).optional(),
        subject: z.string().min(1).max(200),
        message: z.string().min(1).max(5000),
        rating: z.union([z.number().int().min(1).max(5), z.string().regex(/^[1-5]$/)]).optional(),
    }),
    stock: z.object({
        f_sysimplant: z.union([z.string(), z.number()]),
        batch_number: z.string().min(1).max(30),
        expiry_date: z.string().min(1).max(20),
        sterilization_date: z.union([z.string(), z.literal('')]).optional().nullable(),
        quantity: z.union([z.number(), z.string().regex(/^\d+$/)]),
        comment: z.string().max(200).optional().nullable(),
    }),
    // 📇 Annuaire de contacts (laboratoires / partenaires) — au moins une identité exploitable.
    contact: z.object({
        type: z.enum(['laboratoire', 'praticien', 'fournisseur', 'autre']).optional().default('laboratoire'),
        first_name: z.string().max(60).optional().nullable(),
        last_name: z.string().max(60).optional().nullable(),
        company: z.string().max(120).optional().nullable(),
        email: z.union([z.string().email("Email invalide").max(120), z.literal('')]).optional().nullable(),
        phone: z.string().max(40).optional().nullable(),
        note: z.string().max(500).optional().nullable(),
    }).refine(
        (c) => !!((c.last_name || '').trim() || (c.company || '').trim()),
        { message: "Renseignez au moins un nom ou un laboratoire / cabinet." }
    ),
    // 📧 Envoi du passeport implantaire par email.
    passportSend: z.object({
        email: z.string().email("Email invalide").max(120),
        message: z.string().max(1000).optional().nullable(),
    }),
};

const valider = (schema) => (req, res, next) => {
    const r = schema.safeParse(req.body);
    if (!r.success) {
        return res.status(400).json({ message: r.error.issues[0]?.message || "Données invalides." });
    }
    req.body = r.data;
    next();
};

// 📧 Helper d'envoi d'email — encapsule la conf Gmail.
//    Retourne true si l'email a pu être envoyé, false sinon (sans throw : on ne casse pas le flux principal).
// 📬 Destinataire unique des demandes d'aide / avis (page « Aide & Feedback ») —
//    configurable par variable d'environnement, valeur par défaut = support MIP.
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'contact@myimplantpassport.com';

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

// Configuration de la connexion à la base de données.
// 🔒 SSL optionnel : activer DB_SSL=true si le serveur MySQL exige TLS (HDS managé).
//    DB_SSL_REJECT_UNAUTHORIZED=false uniquement si certificat auto-signé (à éviter en prod).
const dbConfig = {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
};
if (process.env.DB_SSL === 'true') {
    dbConfig.ssl = {
        rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
    };
}
const pool = mysql.createPool(dbConfig);

// 🚦 Détection au démarrage des colonnes ajoutées par les migrations.
//    Permet à l'app de fonctionner avant ET après application des migrations.
const featureFlags = {
    userIsActive: false,        // users.is_active (migration users_is_active.sql)
    stockByDoctor: false,       // implant_allx_stock.f_sysdoctor (stock_par_cabinet.sql)
    patientActivationCode: false, // patients.activation_code (patient_activation_code.sql)
    ticketsTable: false,        // table tickets (tickets.sql)
    articlesTable: false,       // table articles (articles.sql)
    auditLogTable: false,       // table audit_log (audit_log.sql) — HDS
    docVerification: false,     // colonne patient_allx_implant.doc_verification (doc_verification.sql)
    patientInvitations: false,  // table patient_invitations (2026-05-13_patient_invitations.sql) — lien magique
    patientDocuments: false,    // table patient_documents (2026-05-13_patient_documents.sql) — docs hors pose
    auditLogSource: false,      // colonne audit_log.source — distinguer la provenance des écritures
    implantNullableLot: false,  // patient_allx_implant.batch_number rendu NULLABLE (création de pose sans lot)
    userConsentCgu: false,      // users.consent_cgu_datetime — RGPD (user_consent_cgu.sql)
    doctorSubscription: false,  // doctors.subscription_* (2026-05-29_doctor_subscription.sql)
    paymentMandates: false,     // table payment_mandates (2026-05-29_payment_mandates.sql)
    implantApproval: false,     // implants.status — workflow de validation admin (2026-06-23)
    implantExtraFields: false,  // implants.marque/taille/diametre/longueur (2026-06-23)
    stockSterilization: false,  // implant_allx_stock.sterilization_date (2026-06-23)
    patientOtp: false,          // table login_otp — connexion patient par code (2026-06-23)
    patientCountryName: false,  // patients.country_name (2026-07-06 onboarding) — pays auto-complété
    doctorContact: false,       // doctors.phone / doctors.country_name (2026-07-06 onboarding)
    poseNote: false,            // patient_allx_implant.note_pose — commentaire libre du praticien (2026-07-08)
    ticketsRating: false,       // tickets.rating — note 1-5 pour un avis (2026-07-09)
    contactsTable: false,       // table contacts — annuaire laboratoires/partenaires (2026-07-21)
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
    featureFlags.ticketsRating         = await detecterColonne('tickets', 'rating');
    featureFlags.articlesTable         = await detecterTable('articles');
    featureFlags.auditLogTable         = await detecterTable('audit_log');
    featureFlags.docVerification       = await detecterColonne('patient_allx_implant', 'doc_verification');
    featureFlags.patientInvitations    = await detecterTable('patient_invitations');
    featureFlags.patientDocuments      = await detecterTable('patient_documents');
    featureFlags.auditLogSource        = await detecterColonne('audit_log', 'source');
    featureFlags.userConsentCgu        = await detecterColonne('users', 'consent_cgu_datetime');
    featureFlags.doctorSubscription    = await detecterColonne('doctors', 'subscription_status');
    featureFlags.paymentMandates       = await detecterTable('payment_mandates');
    featureFlags.implantApproval       = await detecterColonne('implants', 'status');
    featureFlags.implantExtraFields    = await detecterColonne('implants', 'marque');
    featureFlags.stockSterilization    = await detecterColonne('implant_allx_stock', 'sterilization_date');
    featureFlags.patientOtp            = await detecterTable('login_otp');
    featureFlags.patientCountryName    = await detecterColonne('patients', 'country_name');
    featureFlags.doctorContact         = await detecterColonne('doctors', 'phone');
    featureFlags.poseNote              = await detecterColonne('patient_allx_implant', 'note_pose');
    featureFlags.contactsTable         = await detecterTable('contacts');
    {
        // Détecte si batch_number est NULLABLE (oui si la migration external_integrations est appliquée)
        try {
            const [rows] = await pool.query(`SHOW COLUMNS FROM patient_allx_implant LIKE 'batch_number'`);
            featureFlags.implantNullableLot = rows.length > 0 && rows[0].Null === 'YES';
        } catch { featureFlags.implantNullableLot = false; }
    }

    const desactivees = Object.entries(featureFlags).filter(([, v]) => !v).map(([k]) => k);
    if (desactivees.length > 0) {
        console.warn(`⚠️  Migrations non appliquées — fonctionnalités dégradées : ${desactivees.join(', ')}`);
        console.warn(`    Voir backend/migrations/ pour activer ces fonctionnalités.`);

        // 🛡️ En production HDS, refuser de démarrer si une migration critique manque.
        //    audit_log est obligatoire (traçabilité HDS), userIsActive est obligatoire
        //    (verrouillage de compte), patientInvitations aussi (workflow patient sécurisé).
        const MIGRATIONS_CRITIQUES = ['auditLogTable', 'userIsActive', 'patientInvitations'];
        const critiquesManquantes = MIGRATIONS_CRITIQUES.filter(m => !featureFlags[m]);
        if (IS_PRODUCTION && critiquesManquantes.length > 0) {
            console.error(`\n❌ Démarrage refusé en production : migrations critiques manquantes : ${critiquesManquantes.join(', ')}`);
            console.error(`   Appliquez TOUTES les migrations du dossier backend/migrations/ avant de relancer.`);
            console.error(`   Voir DEPLOY-HDS.md pour le détail.\n`);
            process.exit(1);
        }
    } else {
        console.log("✅ Toutes les migrations sont appliquées.");
    }
})();

// ==========================================
// 🛡️ MIDDLEWARE DE SÉCURITÉ (LE VIGILE)
// ==========================================
//   Cherche le JWT dans cet ordre :
//   1. Cookie httpOnly 'token' (recommandé HDS — résistant XSS)
//   2. Header 'Authorization: Bearer ...' (compat clients API / téléchargements)
const lireToken = (req) => {
    const fromCookie = req.cookies?.token;
    if (fromCookie) return fromCookie;
    const authHeader = req.headers['authorization'];
    const fromHeader = authHeader && authHeader.split(' ')[1];
    if (fromHeader && fromHeader !== 'null' && fromHeader !== 'undefined') return fromHeader;
    return null;
};

const authenticateToken = async (req, res, next) => {
    const token = lireToken(req);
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
// 📜 AUDIT LOG HDS — qui accède à quelle donnée patient, quand
// ==========================================
//   On enregistre après le finish de la réponse pour capter le code de retour.
//   Dégradé silencieusement si la migration audit_log.sql n'est pas appliquée.
function audit(action, targetType, getTargetId) {
    return (req, res, next) => {
        res.on('finish', () => {
            if (!featureFlags.auditLogTable) return;
            try {
                // Le handler peut poser req.auditTargetId pour capter l'id d'une ressource créée.
                let targetId = req.auditTargetId;
                if (targetId === undefined && typeof getTargetId === 'function') targetId = getTargetId(req);
                targetId = targetId == null ? null : String(targetId).slice(0, 64);
                const u = req.user || {};
                const role = u.f_sysdoctor ? 'docteur' : (u.f_syspatient ? 'patient' : (u.id ? 'admin' : 'anonyme'));
                const ip = (req.headers['x-forwarded-for']?.split(',')[0] || req.ip || '').slice(0, 45);

                pool.query(
                    `INSERT INTO audit_log
                       (f_user, user_email, user_role, action, target_type, target_id,
                        http_method, http_path, ip_address, status_code)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [u.id || null, u.email || null, role, action, targetType, targetId || null,
                     req.method, req.path.slice(0, 255), ip || null, res.statusCode]
                ).catch(err => console.error("📜 Erreur audit log :", err.message));
            } catch (err) {
                console.error("📜 Erreur audit log :", err.message);
            }
        });
        next();
    };
}

// Audit spécifique login : capte aussi les échecs (avant authenticateToken) en lisant req.body.email.
function auditLogin(req, res, next) {
    res.on('finish', () => {
        if (!featureFlags.auditLogTable) return;
        try {
            const ip = (req.headers['x-forwarded-for']?.split(',')[0] || req.ip || '').slice(0, 45);
            pool.query(
                `INSERT INTO audit_log
                   (user_email, user_role, action, target_type, http_method, http_path, ip_address, status_code)
                 VALUES (?, 'anonyme', ?, 'user', ?, ?, ?, ?)`,
                [req.body?.email?.slice(0, 120) || null,
                 res.statusCode === 200 ? 'login_ok' : 'login_fail',
                 req.method, req.path.slice(0, 255), ip || null, res.statusCode]
            ).catch(err => console.error("📜 Erreur audit login :", err.message));
        } catch (err) {
            console.error("📜 Erreur audit login :", err.message);
        }
    });
    next();
}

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

// 👑 Prédicat superutilisateur : l'admin (ni docteur ni patient) a un accès global à
//    toutes les fonctionnalités métier (stock, poses, inventaire). Il ne doit JAMAIS être
//    bloqué par un contrôle "Réservé aux praticiens". Utilisé pour lever le cloisonnement
//    cabinet sur les endpoints stock lorsqu'un admin agit.
const estAdmin = (user) => !!user && !user.f_sysdoctor && !user.f_syspatient;

// ==========================================
// 💳 VIGILE D'ABONNEMENT (RÉSERVÉ AUX DOCTEURS NON-ABONNÉS)
// ==========================================
//   Vérifie que le docteur connecté a un abonnement valide avant de lui laisser
//   accéder aux endpoints data métier (création patient, ajout stock, etc.).
//   Skip systématique pour : admin (pas de f_sysdoctor), patient (f_syspatient),
//   feature flag désactivé (migration non encore appliquée).
//   Statuts acceptés : 'exempt', 'active' (si non expiré).
//   Statuts refusés : 'pending', 'expired', 'cancelled' → 402 Payment Required.
const requireActiveSubscription = async (req, res, next) => {
    if (!featureFlags.doctorSubscription) return next();
    const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
    if (!sysdoctor || syspatient) return next(); // admin ou patient

    try {
        const [rows] = await pool.query(
            'SELECT subscription_status, subscription_expires_at FROM doctors WHERE id = ? LIMIT 1',
            [sysdoctor]
        );
        if (rows.length === 0) {
            return res.status(403).json({ message: "Profil docteur introuvable." });
        }
        const { subscription_status: statut, subscription_expires_at: expire } = rows[0];

        if (statut === 'exempt') return next();
        if (statut === 'active' && (!expire || new Date(expire) > new Date())) return next();

        // 🚫 Bloqué : retour 402 avec détails pour que le frontend redirige vers /abonnement.
        const messages = {
            pending:   "Abonnement en attente d'activation par l'administrateur.",
            active:    "Votre abonnement a expiré, merci de le renouveler.",
            expired:   "Votre abonnement a expiré, merci de le renouveler.",
            cancelled: "Votre abonnement a été annulé.",
        };
        return res.status(402).json({
            message: messages[statut] || "Abonnement requis pour accéder à cette fonctionnalité.",
            subscription_required: true,
            current_status: statut,
        });
    } catch (err) {
        console.error("Erreur vérification abonnement :", err);
        return res.status(500).json({ message: "Erreur serveur (vérification abonnement)." });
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
app.put('/api/admin/users/:id/status', authenticateToken, isAdmin, audit('admin_user_status', 'user', req => req.params.id), async (req, res) => {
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

// 3. Ajouter un nouvel implant au catalogue global (admin → directement approuvé)
app.post('/api/admin/implants', authenticateToken, isAdmin, valider(schemas.implantCreate), async (req, res) => {
    const { reference, summary, EAN14, marque, taille, diametre, longueur } = req.body;
    try {
        if (featureFlags.implantExtraFields) {
            await pool.query(
                `INSERT INTO implants (reference, summary, marque, taille, diametre, longueur, EAN14, ${featureFlags.implantApproval ? 'status, ' : ''}f_user_insert, datetime_insert)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ${featureFlags.implantApproval ? "'approved', " : ''}?, NOW())`,
                [reference, summary, marque || null, taille || null, diametre || null, longueur || null, EAN14, req.user.id]
            );
        } else {
            await pool.query(
                'INSERT INTO implants (reference, summary, EAN14, f_user_insert, datetime_insert) VALUES (?, ?, ?, ?, NOW())',
                [reference, summary, EAN14, req.user.id]
            );
        }
        res.json({ message: "Nouvel implant ajouté au catalogue avec succès !" });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: `Référence "${reference}" déjà utilisée.` });
        }
        res.status(500).json({ message: "Erreur lors de l'ajout." });
    }
});

// 4. Supprimer un implant du catalogue
app.delete('/api/admin/implants/:id', authenticateToken, isAdmin, audit('admin_delete_implant', 'implant', req => req.params.id), async (req, res) => {
    try {
        await pool.query('DELETE FROM implants WHERE id = ?', [req.params.id]);
        res.json({ message: "Implant retiré du catalogue." });
    } catch (error) {
        // L'erreur de clé étrangère (ER_ROW_IS_REFERENCED) se produit si l'implant est déjà utilisé
        res.status(400).json({ message: "Impossible de supprimer cet implant car il a déjà été posé sur des patients." });
    }
});

// 5. 🆕 Workflow de validation des implants ajoutés manuellement par les praticiens.
//    Liste des implants en attente de validation (status='pending').
app.get('/api/admin/implants/pending', authenticateToken, isAdmin, async (req, res) => {
    if (!featureFlags.implantApproval) return res.json([]);
    try {
        const extra = featureFlags.implantExtraFields ? ', i.marque, i.taille, i.diametre, i.longueur' : '';
        const [rows] = await pool.query(`
            SELECT i.id, i.reference, i.summary, i.EAN14, i.status, i.requested_by${extra},
                   d.first_name AS doctor_first_name, d.last_name AS doctor_last_name,
                   i.datetime_insert
            FROM implants i
            LEFT JOIN doctors d ON i.requested_by = d.id
            WHERE i.status = 'pending'
            ORDER BY i.datetime_insert DESC
        `);
        res.json(rows);
    } catch (err) {
        console.error("Erreur liste implants pending :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// Approuver un implant en attente.
app.post('/api/admin/implants/:id/approve', authenticateToken, isAdmin, audit('admin_approve_implant', 'implant', req => req.params.id), async (req, res) => {
    if (!featureFlags.implantApproval) return res.status(503).json({ message: "Workflow indisponible (migration manquante)." });
    try {
        const [r] = await pool.query(
            "UPDATE implants SET status = 'approved', reject_reason = NULL, f_user_update = ?, datetime_update = NOW() WHERE id = ?",
            [req.user.id, req.params.id]
        );
        if (r.affectedRows === 0) return res.status(404).json({ message: "Implant introuvable." });
        res.json({ message: "Implant approuvé et publié au catalogue." });
    } catch (err) {
        console.error("Erreur approve implant :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// Rejeter un implant en attente (avec motif optionnel).
app.post('/api/admin/implants/:id/reject', authenticateToken, isAdmin, audit('admin_reject_implant', 'implant', req => req.params.id), async (req, res) => {
    if (!featureFlags.implantApproval) return res.status(503).json({ message: "Workflow indisponible (migration manquante)." });
    const motif = String(req.body?.reason || '').slice(0, 255) || null;
    try {
        const [r] = await pool.query(
            "UPDATE implants SET status = 'rejected', reject_reason = ?, f_user_update = ?, datetime_update = NOW() WHERE id = ?",
            [motif, req.user.id, req.params.id]
        );
        if (r.affectedRows === 0) return res.status(404).json({ message: "Implant introuvable." });
        res.json({ message: "Implant rejeté." });
    } catch (err) {
        console.error("Erreur reject implant :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// ==========================================
// 💳 ABONNEMENTS DOCTEUR
// ==========================================

// 🌟 Catalogue des plans (référence partagée frontend/backend).
//    Modifier ici si les tarifs changent — la page /abonnement et l'admin lisent ce tableau.
const PLANS_ABONNEMENT = {
    solo_s:   { label: 'Praticien Solo (≤ 249 patients)', prix_eur: 65,  cible: 'Praticien' },
    solo_l:   { label: 'Praticien Solo (250+ patients)',  prix_eur: 90,  cible: 'Praticien' },
    lab:      { label: 'Laboratoire de prothèse',          prix_eur: 65,  cible: 'Laboratoire' },
    clinic_s: { label: 'Centre dentaire (≤ 15 praticiens)', prix_eur: 130, cible: 'Centre dentaire' },
    clinic_l: { label: 'Centre dentaire (16+ praticiens)', prix_eur: 200, cible: 'Centre dentaire' },
};
const DUREE_ABONNEMENT_MOIS = 1; // chaque activation/renouvellement donne 1 mois d'accès

// Catalogue public des plans (utilisé par la page /abonnement avant authentification).
app.get('/api/subscription/plans', (req, res) => {
    res.json(PLANS_ABONNEMENT);
});

// 🔐 validerIBAN / validerBIC : extraits dans ./lib/validation.js (purs, testés unitairement).

// 🎫 Génère une Référence Unique de Mandat (RUM) — format MIP-YYYYMMDD-XXXXXXXX.
function genererRUM() {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const random = Array.from({ length: 8 }, () =>
        'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]
    ).join('');
    return `MIP-${date}-${random}`;
}

// Statut d'abonnement du docteur connecté (lecture seule, le docteur voit son propre statut).
//    Endpoint NON protégé par requireActiveSubscription — un docteur en pending doit
//    pouvoir consulter son statut pour savoir qu'il doit payer.
app.get('/api/me/subscription', authenticateToken, async (req, res) => {
    if (!featureFlags.doctorSubscription) {
        return res.json({ enabled: false });
    }
    if (req.user.f_syspatient) {
        return res.status(403).json({ message: "Accès refusé." });
    }
    if (!req.user.f_sysdoctor) {
        // Admin : pas concerné par l'abonnement docteur
        return res.json({ enabled: true, exempt_role: 'admin' });
    }
    try {
        const [rows] = await pool.query(
            `SELECT subscription_plan, subscription_status, subscription_started_at, subscription_expires_at
             FROM doctors WHERE id = ? LIMIT 1`,
            [req.user.f_sysdoctor]
        );
        if (rows.length === 0) return res.status(404).json({ message: "Profil docteur introuvable." });
        const sub = rows[0];
        const expire = sub.subscription_expires_at ? new Date(sub.subscription_expires_at) : null;
        const actif = sub.subscription_status === 'exempt'
            || (sub.subscription_status === 'active' && (!expire || expire > new Date()));
        res.json({
            enabled: true,
            plan: sub.subscription_plan,
            plan_label: sub.subscription_plan ? PLANS_ABONNEMENT[sub.subscription_plan]?.label : null,
            status: sub.subscription_status,
            started_at: sub.subscription_started_at,
            expires_at: sub.subscription_expires_at,
            actif,
        });
    } catch (err) {
        console.error("Erreur /me/subscription :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// 💳 Soumission du mandat SEPA par le docteur (après clic "Acheter" sur /abonnement).
//    Enregistre l'IBAN, l'adresse de facturation, le consentement au mandat — puis
//    marque le docteur avec son plan choisi pour que l'admin puisse activer.
app.post('/api/me/subscription/submit-mandate', authenticateToken,
    audit('subscription_mandate', 'doctor', req => req.user.f_sysdoctor),
    async (req, res) => {
    if (!featureFlags.doctorSubscription || !featureFlags.paymentMandates) {
        return res.status(503).json({ message: "Fonctionnalité indisponible (migration non appliquée)." });
    }
    if (!req.user.f_sysdoctor) return res.status(403).json({ message: "Réservé aux praticiens." });

    const {
        plan, holder_name, iban, bic,
        billing_address, billing_city, billing_zip, billing_country,
        mandate_accepted,
    } = req.body || {};

    // 🛡️ Validations strictes — données financières, on ne fait pas confiance au client.
    //    Règles équivalentes à frontend/src/lib/validators.js — garder les deux alignés.
    if (!plan || !PLANS_ABONNEMENT[plan]) {
        return res.status(400).json({ message: "Plan invalide." });
    }
    const holderClean = String(holder_name || '').trim();
    if (holderClean.length < 2 || holderClean.length > 120
        || !/^[a-zA-ZÀ-ÖØ-öø-ÿ\s'\-.]+$/.test(holderClean)) {
        return res.status(400).json({ message: "Titulaire invalide — uniquement lettres, espaces, tirets et apostrophes (2 à 120 caractères)." });
    }
    const ibanValide = validerIBAN(iban);
    if (!ibanValide) {
        return res.status(400).json({ message: "IBAN invalide — vérifie chaque chiffre et la longueur." });
    }
    let bicValide = null;
    if (bic && String(bic).trim()) {
        bicValide = validerBIC(bic);
        if (!bicValide) {
            return res.status(400).json({ message: "BIC invalide — 8 ou 11 caractères, format ISO 9362." });
        }
    }
    const adresseClean = String(billing_address || '').trim();
    if (adresseClean.length < 5 || adresseClean.length > 200
        || !/^[a-zA-ZÀ-ÖØ-öø-ÿ0-9\s,'\-.°/]+$/.test(adresseClean)) {
        return res.status(400).json({ message: "Adresse invalide (5 à 200 caractères, caractères autorisés uniquement)." });
    }
    const villeClean = String(billing_city || '').trim();
    if (villeClean.length < 1 || villeClean.length > 80
        || !/^[a-zA-ZÀ-ÖØ-öø-ÿ\s'\-.]+$/.test(villeClean)) {
        return res.status(400).json({ message: "Ville invalide — lettres, espaces, tirets uniquement." });
    }
    const pays = String(billing_country || 'France').toLowerCase();
    const cpClean = String(billing_zip || '').trim();
    let cpRegex;
    if (pays.includes('france') || pays === 'fr') cpRegex = /^\d{5}$/;
    else if (pays.includes('suisse') || pays === 'ch' || pays.includes('belgique') || pays === 'be' || pays.includes('luxembourg') || pays === 'lu') cpRegex = /^\d{4}$/;
    else cpRegex = /^[A-Z0-9\s\-]{3,10}$/i;
    if (!cpRegex.test(cpClean)) {
        return res.status(400).json({ message: `Code postal invalide pour ${billing_country || 'France'}.` });
    }
    if (mandate_accepted !== true) {
        return res.status(400).json({ message: "Tu dois accepter le mandat SEPA pour continuer." });
    }

    try {
        // 🛡️ Sécurité : un seul mandat 'pending' par docteur — si déjà en attente, on l'écrase.
        await pool.query(
            `UPDATE payment_mandates SET status = 'rejected', rejection_reason = 'Remplacé par un nouveau mandat'
             WHERE f_sysdoctor = ? AND status = 'pending'`,
            [req.user.f_sysdoctor]
        );

        const rum = genererRUM();
        const ipClient = (req.headers['x-forwarded-for']?.split(',')[0] || req.ip || '').slice(0, 45);

        const [result] = await pool.query(
            `INSERT INTO payment_mandates
                (f_sysdoctor, plan, holder_name, iban, bic,
                 billing_address, billing_city, billing_zip, billing_country,
                 rum, mandate_accepted_at, mandate_accepted_ip)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)`,
            [
                req.user.f_sysdoctor, plan,
                holderClean.replace(/\s+/g, ' '),     // normalise espaces multiples
                ibanValide, bicValide,
                adresseClean, villeClean, cpClean,
                String(billing_country || 'France').slice(0, 60),
                rum, ipClient,
            ]
        );

        // Met à jour le plan demandé sur le docteur (vue admin).
        await pool.query(
            `UPDATE doctors SET subscription_plan = ?, subscription_updated_at = NOW(), subscription_updated_by = ?
             WHERE id = ?`,
            [plan, req.user.id, req.user.f_sysdoctor]
        );

        res.status(201).json({
            message: "Mandat enregistré. L'administrateur l'examinera et activera ton compte sous 24h ouvrées.",
            mandate_id: result.insertId,
            rum,
        });
    } catch (err) {
        console.error("Erreur submit-mandate :", err);
        res.status(500).json({ message: "Erreur lors de l'enregistrement du mandat." });
    }
});

// 📄 Détail du mandat le plus récent du docteur connecté (pour afficher "en attente" / "traité").
app.get('/api/me/subscription/mandate', authenticateToken, async (req, res) => {
    if (!featureFlags.paymentMandates) return res.json(null);
    if (!req.user.f_sysdoctor) return res.json(null);
    try {
        const [rows] = await pool.query(
            `SELECT id, plan, holder_name, status, rum, mandate_accepted_at, datetime_insert,
                    CONCAT('****', SUBSTRING(iban, -4)) AS iban_last4
             FROM payment_mandates
             WHERE f_sysdoctor = ?
             ORDER BY datetime_insert DESC
             LIMIT 1`,
            [req.user.f_sysdoctor]
        );
        res.json(rows[0] || null);
    } catch (err) {
        console.error("Erreur /me/subscription/mandate :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// Liste des abonnements (admin) — voir d'un coup d'œil qui est où.
//    Inclut le statut du mandat SEPA le plus récent quand la table est dispo.
app.get('/api/admin/subscriptions', authenticateToken, isAdmin, async (req, res) => {
    if (!featureFlags.doctorSubscription) return res.status(503).json({ message: "Migration souscription non appliquée." });
    try {
        const colonnesMandat = featureFlags.paymentMandates
            ? `, m.id AS mandate_id, m.status AS mandate_status, m.datetime_insert AS mandate_received_at`
            : '';
        const joinMandat = featureFlags.paymentMandates
            ? `LEFT JOIN (
                  SELECT pm.* FROM payment_mandates pm
                  INNER JOIN (
                      SELECT f_sysdoctor, MAX(datetime_insert) AS max_dt
                      FROM payment_mandates GROUP BY f_sysdoctor
                  ) latest ON latest.f_sysdoctor = pm.f_sysdoctor AND latest.max_dt = pm.datetime_insert
              ) m ON m.f_sysdoctor = d.id`
            : '';

        const [rows] = await pool.query(`
            SELECT d.id AS doctor_id, d.first_name, d.last_name, d.email,
                   u.id AS user_id, u.username,
                   d.subscription_plan, d.subscription_status,
                   d.subscription_started_at, d.subscription_expires_at,
                   d.subscription_updated_at, d.subscription_updated_by
                   ${colonnesMandat}
            FROM doctors d
            LEFT JOIN users u ON u.f_sysdoctor = d.id
            ${joinMandat}
            ORDER BY
                FIELD(d.subscription_status, 'pending','expired','cancelled','active','exempt'),
                d.subscription_expires_at ASC,
                d.id DESC
        `);
        res.json(rows);
    } catch (err) {
        console.error("Erreur admin/subscriptions :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// 📋 Détail d'un mandat SEPA (admin uniquement — l'IBAN complet est exposé ici).
app.get('/api/admin/mandates/:id', authenticateToken, isAdmin,
    audit('view_mandate', 'mandate', req => req.params.id),
    async (req, res) => {
    if (!featureFlags.paymentMandates) return res.status(503).json({ message: "Migration mandats non appliquée." });
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ message: "id invalide." });
    try {
        const [rows] = await pool.query(
            `SELECT m.*, d.first_name, d.last_name, d.email AS doctor_email
             FROM payment_mandates m
             JOIN doctors d ON d.id = m.f_sysdoctor
             WHERE m.id = ?`,
            [id]
        );
        if (rows.length === 0) return res.status(404).json({ message: "Mandat introuvable." });
        res.json(rows[0]);
    } catch (err) {
        console.error("Erreur GET mandate :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// Action admin : activer / renouveler un abonnement docteur.
//    Body : { plan?: string, duration_months?: number } — plan optionnel si déjà en BDD.
app.post('/api/admin/subscriptions/:doctorId/activate', authenticateToken, isAdmin,
    audit('subscription_activate', 'doctor', req => req.params.doctorId),
    async (req, res) => {
    if (!featureFlags.doctorSubscription) return res.status(503).json({ message: "Migration souscription non appliquée." });
    const doctorId = parseInt(req.params.doctorId, 10);
    if (!Number.isInteger(doctorId)) return res.status(400).json({ message: "doctorId invalide." });

    const { plan, duration_months } = req.body || {};
    if (plan && !PLANS_ABONNEMENT[plan]) {
        return res.status(400).json({ message: "Plan invalide." });
    }
    const duree = Number.isInteger(duration_months) && duration_months > 0 && duration_months <= 36
        ? duration_months
        : DUREE_ABONNEMENT_MOIS;

    try {
        // 🔄 Si déjà actif et non expiré, on prolonge depuis l'échéance actuelle.
        //    Sinon, on repart de NOW().
        const [actuels] = await pool.query(
            `SELECT subscription_status, subscription_expires_at FROM doctors WHERE id = ? LIMIT 1`,
            [doctorId]
        );
        if (actuels.length === 0) return res.status(404).json({ message: "Docteur introuvable." });

        const maintenant = new Date();
        const expireActuel = actuels[0].subscription_expires_at ? new Date(actuels[0].subscription_expires_at) : null;
        const baseDepart = (actuels[0].subscription_status === 'active' && expireActuel && expireActuel > maintenant)
            ? expireActuel
            : maintenant;
        const nouvelleExpiration = new Date(baseDepart);
        nouvelleExpiration.setMonth(nouvelleExpiration.getMonth() + duree);

        const champsPlan = plan ? ', subscription_plan = ?' : '';
        const paramsPlan = plan ? [plan] : [];

        await pool.query(
            `UPDATE doctors
             SET subscription_status = 'active',
                 subscription_started_at = IFNULL(subscription_started_at, NOW()),
                 subscription_expires_at = ?,
                 subscription_updated_at = NOW(),
                 subscription_updated_by = ?
                 ${champsPlan}
             WHERE id = ?`,
            [nouvelleExpiration, req.user.id, ...paramsPlan, doctorId]
        );

        // ✅ Marque le mandat en attente du docteur comme traité (audit + suivi admin).
        if (featureFlags.paymentMandates) {
            await pool.query(
                `UPDATE payment_mandates
                 SET status = 'processed', processed_by = ?, processed_at = NOW()
                 WHERE f_sysdoctor = ? AND status = 'pending'`,
                [req.user.id, doctorId]
            );
        }

        res.json({
            message: `Abonnement activé jusqu'au ${nouvelleExpiration.toISOString().slice(0, 10)}.`,
            expires_at: nouvelleExpiration,
        });
    } catch (err) {
        console.error("Erreur activate :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// Action admin : exempter un docteur (compte fondateur, démos, partenaire).
app.post('/api/admin/subscriptions/:doctorId/exempt', authenticateToken, isAdmin,
    audit('subscription_exempt', 'doctor', req => req.params.doctorId),
    async (req, res) => {
    if (!featureFlags.doctorSubscription) return res.status(503).json({ message: "Migration souscription non appliquée." });
    const doctorId = parseInt(req.params.doctorId, 10);
    if (!Number.isInteger(doctorId)) return res.status(400).json({ message: "doctorId invalide." });
    try {
        const [r] = await pool.query(
            `UPDATE doctors
             SET subscription_status = 'exempt',
                 subscription_expires_at = NULL,
                 subscription_updated_at = NOW(),
                 subscription_updated_by = ?
             WHERE id = ?`,
            [req.user.id, doctorId]
        );
        if (r.affectedRows === 0) return res.status(404).json({ message: "Docteur introuvable." });
        res.json({ message: "Docteur exempté d'abonnement." });
    } catch (err) {
        console.error("Erreur exempt :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// Action admin : annuler / suspendre un abonnement.
app.post('/api/admin/subscriptions/:doctorId/cancel', authenticateToken, isAdmin,
    audit('subscription_cancel', 'doctor', req => req.params.doctorId),
    async (req, res) => {
    if (!featureFlags.doctorSubscription) return res.status(503).json({ message: "Migration souscription non appliquée." });
    const doctorId = parseInt(req.params.doctorId, 10);
    if (!Number.isInteger(doctorId)) return res.status(400).json({ message: "doctorId invalide." });
    try {
        const [r] = await pool.query(
            `UPDATE doctors
             SET subscription_status = 'cancelled',
                 subscription_updated_at = NOW(),
                 subscription_updated_by = ?
             WHERE id = ?`,
            [req.user.id, doctorId]
        );
        if (r.affectedRows === 0) return res.status(404).json({ message: "Docteur introuvable." });
        res.json({ message: "Abonnement annulé." });
    } catch (err) {
        console.error("Erreur cancel :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// 🏭 Annuaire des fabricants/marques d'implants indexés sur la plateforme + liste "À venir".
//    Les marques indexées proviennent des DISTINCT `implants.marque` du catalogue global.
//    "À venir" = liste curée de fabricants pas encore indexés (éditable ci-dessous).
app.get('/api/manufacturers', authenticateToken, async (req, res) => {
    try {
        let marques = [];
        if (featureFlags.implantExtraFields) {
            const [rows] = await pool.query(
                "SELECT DISTINCT marque FROM implants WHERE marque IS NOT NULL AND marque <> '' ORDER BY marque"
            );
            marques = rows.map((r) => r.marque);
        }
        // Fabricants à venir (curés — à faire évoluer selon les partenariats).
        const aVenir = ['Straumann', 'Nobel Biocare', 'Dentsply Sirona', 'MIS Implants', 'BioHorizons', 'Zimmer Biomet'];
        const indexeesSet = new Set(marques.map((m) => m.toLowerCase()));
        const upcoming = aVenir.filter((m) => !indexeesSet.has(m.toLowerCase()));
        res.json({ indexed: marques, upcoming });
    } catch (e) {
        console.error('Erreur annuaire fabricants :', e);
        res.status(500).json({ message: 'Erreur serveur.' });
    }
});

// 📚 Catalogue d'implants (lecture seule, accessible docteurs + admin).
//    Le catalogue est GLOBAL — chaque docteur peut choisir n'importe quel implant
//    à recevoir en stock ou à poser. C'est le STOCK qui est cloisonné par cabinet,
//    pas le catalogue. Utilisé par les combobox de sélection (AjouterDoc, modal
//    "Recevoir un lot" dans Biomatériaux).
app.get('/api/implants/catalog', authenticateToken, requireActiveSubscription, async (req, res) => {
    if (req.user.f_syspatient) return res.status(403).json({ message: "Accès refusé." });
    try {
        // 🆕 Champs descriptifs (marque/taille/diamètre/longueur) si la migration est appliquée.
        const extraSelect = featureFlags.implantExtraFields
            ? ', i.marque, i.taille, i.diametre, i.longueur'
            : '';
        // 🛡️ Workflow de validation : on ne montre que les implants approuvés à tout le monde,
        //    PLUS les implants en attente ajoutés par le docteur lui-même (pour qu'il puisse
        //    continuer à travailler avec en attendant la validation admin).
        let whereStatus = '';
        const params = [];
        if (featureFlags.implantApproval) {
            const statutSelect = ', i.status';
            if (req.user.f_sysdoctor) {
                whereStatus = `WHERE (i.status = 'approved' OR (i.status = 'pending' AND i.requested_by = ?))`;
                params.push(req.user.f_sysdoctor);
            } else {
                // Admin : voit tout le catalogue (y compris pending) pour pouvoir le poser/recevoir.
                whereStatus = '';
            }
            const [implants] = await pool.query(`
                SELECT i.id, i.reference, i.summary, i.EAN14, f.reference AS famille${extraSelect}${statutSelect}
                FROM implants i
                LEFT JOIN implant_family f ON i.f_implantfamily = f.id
                ${whereStatus}
                ORDER BY i.reference
            `, params);
            return res.json(implants);
        }
        const [implants] = await pool.query(`
            SELECT i.id, i.reference, i.summary, i.EAN14, f.reference AS famille${extraSelect}
            FROM implants i
            LEFT JOIN implant_family f ON i.f_implantfamily = f.id
            ORDER BY i.reference
        `);
        res.json(implants);
    } catch (err) {
        console.error("Erreur catalogue implants :", err);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// 🆕 Upsert d'un implant depuis un scan QR/Datamatrix (docteur ou admin).
//    Cas d'usage : la douchette extrait un EAN14 inconnu du catalogue → le docteur
//    veut créer l'implant catalogue sans passer par l'admin.
//    Logique :
//      1. Si un implant avec ce EAN14 existe déjà → on retourne l'existant (idempotent).
//      2. Sinon, on crée un nouvel implant minimal et on retourne son id.
//    La table `implants` a un UNIQUE KEY sur EAN14 — on s'en sert pour la déduplication.
app.post('/api/implants/upsert', authenticateToken, requireActiveSubscription, valider(schemas.implantCreate), async (req, res) => {
    if (req.user.f_syspatient) return res.status(403).json({ message: "Accès refusé." });

    const { reference, summary, EAN14 } = req.body;
    if (!EAN14) {
        return res.status(400).json({ message: "EAN14 obligatoire pour l'upsert depuis scan." });
    }

    try {
        // 1. Implant déjà présent avec cet EAN14 ? → on le retourne tel quel.
        const [existant] = await pool.query(
            'SELECT id, reference, summary, EAN14 FROM implants WHERE EAN14 = ? LIMIT 1',
            [EAN14]
        );
        if (existant.length > 0) {
            return res.json({ ...existant[0], created: false });
        }

        // 2. Création. On suit le pattern de POST /api/admin/implants (colonnes FK
        //    optionnelles laissées à leurs valeurs SQL par défaut) mais on trace
        //    correctement l'auteur via f_user_insert pour l'audit HDS.
        //    🛡️ Workflow validation : un implant créé par un DOCTEUR part en 'pending'
        //       (validation admin requise). Créé par un admin → 'approved' direct.
        const estDocteur = !!req.user.f_sysdoctor;
        let r;
        if (featureFlags.implantApproval) {
            const status = estDocteur ? 'pending' : 'approved';
            const requestedBy = estDocteur ? req.user.f_sysdoctor : null;
            [r] = await pool.query(
                'INSERT INTO implants (reference, summary, EAN14, status, requested_by, f_user_insert, datetime_insert) VALUES (?, ?, ?, ?, ?, ?, NOW())',
                [reference, summary || '', EAN14, status, requestedBy, req.user.id]
            );
            return res.status(201).json({ id: r.insertId, reference, summary: summary || '', EAN14, status, created: true });
        }
        [r] = await pool.query(
            'INSERT INTO implants (reference, summary, EAN14, f_user_insert, datetime_insert) VALUES (?, ?, ?, ?, NOW())',
            [reference, summary || '', EAN14, req.user.id]
        );
        res.status(201).json({
            id: r.insertId,
            reference,
            summary: summary || '',
            EAN14,
            created: true,
        });
    } catch (err) {
        // 🚨 La référence catalogue a une UNIQUE KEY (f_supplier, reference) — si
        //    deux marques ont la même référence (ex : "L10"), le second insert plante.
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                message: `Référence "${reference}" déjà utilisée dans le catalogue — choisis une référence unique.`,
            });
        }
        console.error("Erreur upsert implant :", err);
        res.status(500).json({ message: "Erreur lors de l'enregistrement de l'implant." });
    }
});

// 🆕 Création MANUELLE d'une référence d'implant par un praticien (marque, nom, taille,
//    diamètre, longueur). Part en 'pending' → validation admin requise avant d'apparaître
//    dans le catalogue global. Le praticien la voit quand même (catalogue : own pending).
app.post('/api/implants/manual', authenticateToken, requireActiveSubscription, async (req, res) => {
    if (req.user.f_syspatient) return res.status(403).json({ message: "Accès refusé." });
    if (!featureFlags.implantExtraFields || !featureFlags.implantApproval) {
        return res.status(503).json({ message: "Ajout manuel indisponible (migration non appliquée)." });
    }
    const reference = String(req.body?.reference || '').trim();
    const nom = String(req.body?.nom || req.body?.summary || '').trim();
    const marque = String(req.body?.marque || '').trim();
    const taille = String(req.body?.taille || '').trim();
    const diametre = String(req.body?.diametre || '').trim();
    const longueur = String(req.body?.longueur || '').trim();
    const EAN14 = String(req.body?.EAN14 || '').trim() || null;

    if (!reference || reference.length > 30) {
        return res.status(400).json({ message: "Référence requise (≤ 30 caractères)." });
    }
    if (!nom || !marque) {
        return res.status(400).json({ message: "Marque et nom de l'implant requis." });
    }
    try {
        const estDocteur = !!req.user.f_sysdoctor;
        const status = estDocteur ? 'pending' : 'approved';
        const requestedBy = estDocteur ? req.user.f_sysdoctor : null;
        const [r] = await pool.query(
            `INSERT INTO implants (reference, summary, marque, taille, diametre, longueur, EAN14, status, requested_by, f_user_insert, datetime_insert)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [reference.slice(0, 30), nom.slice(0, 100), marque.slice(0, 100),
             taille.slice(0, 40) || null, diametre.slice(0, 40) || null, longueur.slice(0, 40) || null,
             EAN14, status, requestedBy, req.user.id]
        );
        return res.status(201).json({
            id: r.insertId, reference: reference.slice(0, 30), summary: nom.slice(0, 100),
            marque, taille, diametre, longueur, EAN14, status, created: true,
        });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: `Référence "${reference}" déjà utilisée — choisis une référence unique.` });
        }
        console.error("Erreur création manuelle implant :", err);
        return res.status(500).json({ message: "Erreur lors de l'enregistrement de l'implant." });
    }
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 🔒 Téléchargement de document : protégé par JWT + autorisation par dossier patient (HDS).
//    Token lu depuis : cookie httpOnly (par défaut, navigateur), header Authorization, ou query ?token=
//    (le query reste utilisé en fallback pour les <a href> qui ne peuvent pas porter Authorization
//     en cross-origin sans credentials — utiliser exclusivement en interne).
//    🛡️ HDS : on vérifie que le user connecté a bien le droit de voir CE document précis
//    (admin, OU docteur lié au patient via patient_allx_doctor, OU le patient lui-même).
//    Empêche un docteur authentifié de télécharger un document d'un autre cabinet en devinant le nom.
app.get('/uploads/:filename', audit('view_document', 'document', req => req.params.filename), async (req, res) => {
    const token = lireToken(req) || req.query.token;
    if (!token) return res.status(401).send("Authentification requise.");

    let decoded;
    try {
        decoded = jwt.verify(token, SECRET_KEY);
    } catch {
        return res.status(403).send("Jeton invalide ou expiré.");
    }

    // Anti-path-traversal : nom de fichier strictement alphanumérique + tirets/points
    const { filename } = req.params;
    if (!/^[A-Za-z0-9._-]+$/.test(filename)) {
        return res.status(400).send("Nom de fichier invalide.");
    }

    try {
        // 🔍 Récupérer le propriétaire (patient/docteur) du document :
        //    d'abord depuis les poses (patient_allx_implant), sinon depuis patient_documents.
        const docUrl = `/uploads/${filename}`;
        let ownerPatient = null;
        let ownerDoctor = null;
        let fromPose = false;   // vrai si le doc est attaché à une POSE (accès par acte strict)
        const [poses] = await pool.query(
            'SELECT f_syspatient, f_sysdoctor FROM patient_allx_implant WHERE attached_doc_url = ? LIMIT 1',
            [docUrl]
        );
        if (poses.length > 0) {
            ownerPatient = poses[0].f_syspatient;
            ownerDoctor  = poses[0].f_sysdoctor;
            fromPose = true;
        } else if (featureFlags.patientDocuments) {
            const [docs] = await pool.query(
                'SELECT f_syspatient, f_sysdoctor FROM patient_documents WHERE attached_doc_url = ? LIMIT 1',
                [docUrl]
            );
            if (docs.length > 0) {
                ownerPatient = docs[0].f_syspatient;
                ownerDoctor  = docs[0].f_sysdoctor;
            }
        }
        if (ownerPatient === null) {
            return res.status(404).send("Document introuvable.");
        }

        // Admin : tout est autorisé
        const isAdminUser = !decoded.f_sysdoctor && !decoded.f_syspatient;
        if (!isAdminUser) {
            // Patient : ne peut voir que ses propres documents
            if (decoded.f_syspatient && decoded.f_syspatient !== ownerPatient) {
                return res.status(403).send("Accès refusé.");
            }
            // Docteur : doit être le poseur OU lié au patient
            // 🛡️ Accès PAR ACTE : un document attaché à une POSE n'est visible que par
            //    le praticien poseur — pas de repli sur patient_allx_doctor (un confrère
            //    lié au patient ne doit pas ouvrir l'acte d'autrui). Les documents généraux
            //    (patient_documents) restent accessibles au praticien lié au patient.
            if (decoded.f_sysdoctor && decoded.f_sysdoctor !== ownerDoctor) {
                if (fromPose) {
                    return res.status(403).send("Accès refusé.");
                }
                const [link] = await pool.query(
                    'SELECT 1 FROM patient_allx_doctor WHERE f_syspatient = ? AND f_sysdoctor = ?',
                    [ownerPatient, decoded.f_sysdoctor]
                );
                if (link.length === 0) {
                    return res.status(403).send("Accès refusé.");
                }
            }
        }

        // 🔒 Données de santé (PHI) : jamais mises en cache par le navigateur/proxy.
        res.set('Cache-Control', 'no-store');

        // 🗄️ Stockage durable S3/R2 : on stream l'objet depuis le bucket (le disque Render
        //    est éphémère et peut avoir été effacé). Fallback disque local si S3 indisponible.
        if (storageS3Enabled) {
            try {
                const { stream, contentType, contentLength } = await fluxDepuisS3(filename);
                res.set('Content-Type', contentType);
                if (contentLength != null) res.set('Content-Length', String(contentLength));
                stream.on('error', () => { if (!res.headersSent) res.status(404).send("Document introuvable."); });
                return stream.pipe(res);
            } catch (e) {
                if (e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404) {
                    // Pas encore sur S3 → tente le disque local (upload très récent / migration).
                } else {
                    console.error("Erreur lecture S3 :", e);
                }
            }
        }
        // 🗄️ Fallback disque local. Le callback capture l'absence de fichier (disque
        //    éphémère / fichier supprimé) et renvoie un 404 propre plutôt que de laisser
        //    res.sendFile propager une ENOENT vers le handler d'erreur (→ 500).
        return res.sendFile(path.join(__dirname, 'uploads', filename), (err) => {
            if (err && !res.headersSent) {
                console.error("📄 Fichier introuvable sur le disque :", filename, err.message);
                res.status(404).send("Document introuvable (fichier absent du stockage).");
            }
        });
    } catch (err) {
        console.error("Erreur autorisation /uploads :", err);
        if (!res.headersSent) res.status(500).send("Erreur serveur.");
    }
});

// 🐍 Lance le script Python verify_document.py et retourne le JSON parsé.
//    Robuste : timeout 15s, ne lève jamais d'exception, retourne un objet "erreur" en cas de souci.
//    Configurable via PYTHON_BIN dans .env (par défaut : 'py' sur Windows, 'python3' ailleurs).
function lancerVerifDocument({ filePath, type, batch, expiry, ref, tooth }) {
    return new Promise((resolve) => {
        const pyBin = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'py' : 'python3');
        const scriptPath = path.join(__dirname, 'scripts', 'verify_document.py');
        const args = [scriptPath, '--file', filePath];
        if (type)   args.push('--type-document',     String(type));
        if (batch)  args.push('--expected-batch',    String(batch));
        if (expiry) args.push('--expected-expiry',   String(expiry).slice(0, 10));
        if (ref)    args.push('--expected-reference', String(ref));
        if (tooth != null && tooth !== 0 && tooth !== '0') args.push('--expected-tooth', String(tooth));

        let stdout = '';
        let stderr = '';
        let killed = false;

        let proc;
        try {
            proc = spawn(pyBin, args, { windowsHide: true });
        } catch (err) {
            return resolve({ status: 'erreur', warnings: [`Spawn Python échoué : ${err.message}`], checked_at: new Date().toISOString() });
        }

        const timer = setTimeout(() => {
            killed = true;
            try { proc.kill(); } catch { /* ignore */ }
        }, 15000);

        proc.stdout.on('data', (d) => { stdout += d.toString(); });
        proc.stderr.on('data', (d) => { stderr += d.toString(); });

        proc.on('error', (err) => {
            clearTimeout(timer);
            resolve({ status: 'erreur', warnings: [`Python introuvable (${pyBin}) : ${err.message}`], checked_at: new Date().toISOString() });
        });

        proc.on('close', () => {
            clearTimeout(timer);
            if (killed) {
                return resolve({ status: 'erreur', warnings: ['timeout vérification document (>15s)'], checked_at: new Date().toISOString() });
            }
            try {
                // Le JSON est sur la dernière ligne non vide
                const lines = stdout.trim().split('\n').filter(Boolean);
                resolve(JSON.parse(lines[lines.length - 1]));
            } catch (e) {
                resolve({
                    status: 'erreur',
                    warnings: [`parse JSON échoué : ${e.message}`, stderr.slice(0, 200)],
                    checked_at: new Date().toISOString(),
                });
            }
        });
    });
}

// 🛡️ Upload restreint : seuls les documents médicaux (PDF + images) sont acceptés,
//    taille plafonnée à 10 Mo pour éviter le DoS disque/mémoire.
const EXTENSIONS_AUTORISEES = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const MIMES_AUTORISES = new Set([
    'application/pdf',
    'image/jpeg', 'image/jpg',
    'image/png',
]);

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        // Extension préservée mais normalisée en minuscule pour rester dans la whitelist
        const ext = path.extname(file.originalname || '').toLowerCase();
        cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + ext);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024, files: 1 }, // 10 Mo, 1 seul fichier
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const mime = (file.mimetype || '').toLowerCase();
        if (!EXTENSIONS_AUTORISEES.has(ext) || !MIMES_AUTORISES.has(mime)) {
            const err = new Error("Format non autorisé. Acceptés : PDF, JPG, PNG.");
            err.status = 400;
            err.code = 'INVALID_FILE_TYPE';
            return cb(err, false);
        }
        cb(null, true);
    },
});

// 🧼 Échappe les caractères HTML pour empêcher l'injection dans les emails sortants.
//    Les valeurs viennent souvent du formulaire docteur ou de la BDD — on ne fait jamais confiance.
function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Route pour uploader un document de traçabilité.
//    Deux modes possibles :
//      - Mode "nouvelle pose" (par défaut) : le formulaire fournit les champs d'une pose
//        (f_sysimplant, batch_number, expiry_date, tooth_palmer_number, date_treatment).
//        On crée la ligne patient_allx_implant et on y attache le document.
//      - Mode "pose existante" : si pose_id est fourni, on attache le doc à cette pose
//        (utilisé depuis le dossier patient pour ajouter un doc sur une pose déjà créée).
app.post('/api/upload-document', authenticateToken, requireActiveSubscription, audit('upload_document', 'patient', req => req.body?.id_patient), upload.single('fichier'), async (req, res) => {
    try {
        const { id_patient, type_document, pose_id, commentaire,
                f_sysimplant, batch_number, expiry_date, tooth_palmer_number, date_treatment } = req.body;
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

        // 📎 Le fichier est désormais OPTIONNEL pour une Fiche de Pose : un praticien peut
        //    valider la pose d'un implant sans être forcé de joindre un document. Il reste
        //    requis pour un document général (dont c'est la raison d'être) et pour l'ajout
        //    d'un doc à une pose existante (pose_id) — contrôlé plus bas dans chaque branche.
        const fileUrl = req.file ? `/uploads/${req.file.filename}` : null;
        const typeSafe = (type_document || 'Document').toString().slice(0, 100);
        const noteSafe = commentaire ? String(commentaire).slice(0, 500) : null;
        let poseFinalId = null;

        // 🗄️ Persistance durable : réplique le document sur S3/R2 dès l'upload (disque Render
        //    éphémère). En cas d'échec, on bloque l'upload plutôt que de créer une ligne BDD
        //    pointant vers un fichier qui disparaîtra au prochain redéploiement.
        if (storageS3Enabled && req.file) {
            try {
                await repliquerVersS3(req.file.filename);
            } catch (e) {
                console.error("Échec réplication S3 du document :", e);
                return res.status(500).json({ message: "Stockage du document indisponible, réessayez." });
            }
        }

        // 📄 Mode "document général" : type ≠ Fiche de Pose ET aucun champ pose fourni
        //    → on stocke dans patient_documents (table dédiée), pas de pose créée.
        const estFicheDePose = typeSafe === 'Fiche de Pose';
        const aChampsPose = f_sysimplant || batch_number || expiry_date || tooth_palmer_number || date_treatment;
        if (!pose_id && !estFicheDePose && !aChampsPose) {
            // Un document général n'a de sens qu'avec un fichier joint.
            if (!req.file) {
                return res.status(400).json({ message: "Aucun fichier n'a été envoyé." });
            }
            if (!featureFlags.patientDocuments) {
                return res.status(503).json({ message: "Stockage des documents non-pose non disponible (migration manquante)." });
            }
            // f_sysdoctor : pour un admin, on utilise le docteur lié au patient
            let doctorId = sysdoctor;
            if (!doctorId) {
                const [linkDoc] = await pool.query(
                    'SELECT f_sysdoctor FROM patient_allx_doctor WHERE f_syspatient = ? LIMIT 1',
                    [id_patient]
                );
                doctorId = linkDoc.length > 0 ? linkDoc[0].f_sysdoctor : null;
            }
            if (!doctorId) {
                return res.status(400).json({ message: "Aucun praticien associé à ce patient." });
            }

            const [insDoc] = await pool.query(
                `INSERT INTO patient_documents
                    (f_syspatient, f_sysdoctor, type_document, attached_doc_url, comment, f_user_insert, datetime_insert)
                 VALUES (?, ?, ?, ?, ?, ?, NOW())`,
                [id_patient, doctorId, typeSafe, fileUrl, typeSafe, userId]
            );
            const docInsertedId = insDoc.insertId;

            // 🐍 OCR en lecture seule sur le document : extrait ce qu'il peut, sans valeurs
            //    attendues à comparer. Le résultat sert juste à montrer au docteur ce que le
            //    document contient (status="lecture"). Non bloquant : si OCR échoue, le doc
            //    est sauvé quand même.
            let docVerification = null;
            if (featureFlags.docVerification) {
                try {
                    const filePath = path.join(__dirname, 'uploads', req.file.filename);
                    docVerification = await lancerVerifDocument({ filePath, type: typeSafe });
                    await pool.query(
                        `UPDATE patient_documents SET doc_verification = ? WHERE id = ?`,
                        [JSON.stringify(docVerification), docInsertedId]
                    );
                } catch (ocrErr) { console.error("Erreur OCR doc général :", ocrErr); }
            }

            // 📧 Notification email patient — non bloquant
            try {
                const [patient] = await pool.query('SELECT email, first_name, last_name FROM patients WHERE id = ?', [id_patient]);
                if (patient.length > 0 && patient[0].email) {
                    envoyerEmail({
                        to: patient[0].email,
                        subject: "Un nouveau document a été ajouté à votre dossier",
                        html: `
                            <p>Bonjour ${escapeHtml(patient[0].first_name)} ${escapeHtml(patient[0].last_name)},</p>
                            <p>Un nouveau document de type <strong>${escapeHtml(typeSafe)}</strong> vient d'être ajouté à votre dossier sur My Implant Passport.</p>
                            <p>Vous pouvez le consulter en vous connectant à votre espace patient.</p>
                            <p style="color:#888;font-size:12px;">Email automatique — merci de ne pas répondre.</p>
                        `,
                    });
                }
            } catch (mailErr) { console.error("Erreur lookup patient pour notification email :", mailErr); }

            return res.status(200).json({ message: "Document sauvegardé avec succès !", url: fileUrl, kind: 'general', verification: docVerification });
        }

        if (pose_id) {
            // Attacher un doc à une pose existante suppose forcément un fichier.
            if (!req.file) {
                return res.status(400).json({ message: "Aucun fichier n'a été envoyé." });
            }
            // 🛡️ Mode "pose existante" : vérification que la pose appartient bien au patient
            const [poses] = await pool.query(
                'SELECT id FROM patient_allx_implant WHERE id = ? AND f_syspatient = ?',
                [pose_id, id_patient]
            );
            if (poses.length === 0) {
                return res.status(400).json({ message: "Implant introuvable pour ce patient." });
            }
            poseFinalId = pose_id;

            await pool.query(
                `UPDATE patient_allx_implant
                 SET attached_doc_url = ?, attached_doc_datetime = NOW(),
                     comment = ?, f_user_update = ?, datetime_update = NOW()
                 WHERE id = ? AND f_syspatient = ?`,
                [fileUrl, typeSafe, userId, pose_id, id_patient]
            );
        } else {
            // 🌟 Mode "nouvelle pose" : on crée la pose ET on y attache le document en une fois.
            //    Tous les champs métier de la pose sont obligatoires pour avoir des données comparables OCR.
            if (!f_sysimplant) {
                return res.status(400).json({ message: "Veuillez sélectionner l'implant utilisé." });
            }
            if (!batch_number || !String(batch_number).trim()) {
                return res.status(400).json({ message: "Numéro de lot requis." });
            }
            if (!expiry_date) {
                return res.status(400).json({ message: "Date de péremption requise." });
            }
            if (!tooth_palmer_number) {
                return res.status(400).json({ message: "Numéro de dent (palmer) requis." });
            }
            if (!date_treatment) {
                return res.status(400).json({ message: "Date de la pose requise." });
            }

            // 🛡️ Vérification que l'implant choisi existe au catalogue
            const [impCheck] = await pool.query('SELECT id FROM implants WHERE id = ? LIMIT 1', [f_sysimplant]);
            if (impCheck.length === 0) {
                return res.status(400).json({ message: "Implant introuvable au catalogue." });
            }

            // Création de la pose. f_sysdoctor : pour un admin, on utilise le docteur lié au patient.
            let doctorId = sysdoctor;
            if (!doctorId) {
                const [linkDoc] = await pool.query(
                    'SELECT f_sysdoctor FROM patient_allx_doctor WHERE f_syspatient = ? LIMIT 1',
                    [id_patient]
                );
                doctorId = linkDoc.length > 0 ? linkDoc[0].f_sysdoctor : null;
            }
            if (!doctorId) {
                return res.status(400).json({ message: "Aucun praticien associé à ce patient." });
            }

            const tooth = parseInt(tooth_palmer_number, 10);
            if (!Number.isInteger(tooth) || tooth < 1 || tooth > 99) {
                return res.status(400).json({ message: "Numéro de dent invalide." });
            }

            // 📝 Commentaire libre du praticien (note_pose) — stocké si la colonne existe.
            const noteCol = featureFlags.poseNote ? ', note_pose' : '';
            const notePlaceholder = featureFlags.poseNote ? ', ?' : '';
            const noteParam = featureFlags.poseNote ? [noteSafe] : [];
            const [insertRes] = await pool.query(
                `INSERT INTO patient_allx_implant
                    (f_syspatient, f_sysimplant, batch_number, expiry_date, f_sysdoctor,
                     tooth_palmer_number, date_treatment, comment,
                     attached_doc_url, attached_doc_datetime${noteCol},
                     f_user_insert, datetime_insert, f_user_update, datetime_update)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?${notePlaceholder}, ?, NOW(), ?, NOW())`,
                [id_patient, f_sysimplant, String(batch_number).trim(), expiry_date, doctorId,
                 tooth, date_treatment, typeSafe,
                 fileUrl, fileUrl ? new Date() : null, ...noteParam, userId, userId]
            );
            poseFinalId = insertRes.insertId;

            // 📉 Décrément automatique du stock : la pose consomme 1 unité du lot
            //    correspondant (implant + n° de lot) chez ce praticien. Les réceptions
            //    (ajouts) restent tracées par ailleurs. Non bloquant si le lot n'est pas
            //    en stock (une pose reste possible sans réception préalable).
            try {
                const whereDoctor = featureFlags.stockByDoctor ? 'AND f_sysdoctor = ?' : '';
                const doctorParam = featureFlags.stockByDoctor ? [doctorId] : [];
                await pool.query(
                    `UPDATE implant_allx_stock
                        SET quantity = quantity - 1, f_user_update = ?, datetime_update = NOW()
                      WHERE f_sysimplant = ? AND batch_number = ? AND quantity > 0 ${whereDoctor}
                      ORDER BY expiry_date ASC
                      LIMIT 1`,
                    [userId, f_sysimplant, String(batch_number).trim(), ...doctorParam]
                );
            } catch (stockErr) {
                console.error('Décrément stock lors de la pose :', stockErr);
            }
        }

        // 🐍 Vérification automatique du document : lecture Python (texte natif PDF + OCR fallback)
        //    On compare avec les valeurs saisies sur la pose pour flagger les incohérences.
        //    Sautée si aucun fichier n'a été joint (pose validée sans document).
        let verification = null;
        if (featureFlags.docVerification && req.file) {
            try {
                const [poseInfo] = await pool.query(
                    `SELECT pi.batch_number, pi.expiry_date, pi.tooth_palmer_number, i.reference
                     FROM patient_allx_implant pi
                     LEFT JOIN implants i ON i.id = pi.f_sysimplant
                     WHERE pi.id = ?`,
                    [poseFinalId]
                );
                const expected = poseInfo[0] || {};
                // mysql2 retourne les DATE comme objets Date à minuit local — toISOString décale d'1h en zone +1.
                // On extrait donc les composantes LOCALES (ou on slice la string si dateStrings est activé).
                const toLocalISODate = (d) => {
                    if (!d) return null;
                    if (typeof d === 'string') return d.slice(0, 10);
                    const yyyy = d.getFullYear();
                    const mm = String(d.getMonth() + 1).padStart(2, '0');
                    const dd = String(d.getDate()).padStart(2, '0');
                    return `${yyyy}-${mm}-${dd}`;
                };
                const expiryISO = toLocalISODate(expected.expiry_date);

                verification = await lancerVerifDocument({
                    filePath: path.join(__dirname, 'uploads', req.file.filename),
                    type: typeSafe,
                    batch: expected.batch_number,
                    expiry: expiryISO,
                    ref: expected.reference,
                    tooth: expected.tooth_palmer_number,
                });

                await pool.query(
                    `UPDATE patient_allx_implant SET doc_verification = ? WHERE id = ?`,
                    [JSON.stringify(verification), poseFinalId]
                );
            } catch (verifErr) {
                console.error("Erreur vérification document :", verifErr);
                // On ne casse pas l'upload pour ça
            }
        }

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
                        <p>Bonjour ${escapeHtml(patient[0].first_name)} ${escapeHtml(patient[0].last_name)},</p>
                        <p>Un nouveau document de type <strong>${escapeHtml(type_document || 'document médical')}</strong>
                           vient d'être ajouté à votre dossier sur My Implant Passport.</p>
                        <p>Vous pouvez le consulter en vous connectant à votre espace patient.</p>
                        <p style="color: #888; font-size: 12px;">Email automatique — merci de ne pas répondre.</p>
                    `,
                }); // fire-and-forget : on ne bloque pas la réponse
            }
        } catch (mailErr) {
            console.error("Erreur lookup patient pour notification email :", mailErr);
        }

        res.status(200).json({ message: "Document sauvegardé avec succès !", url: fileUrl, verification });
    } catch (error) {
        console.error("Erreur d'upload :", error);
        res.status(500).json({ message: "Erreur lors de l'enregistrement du document." });
    }
});

// 🔒 /api/test-db : route de debug — réservée admin (en prod elle est désactivée).
//    Avant : exposée publiquement, permettait à un attaquant de tester la santé MySQL.
//    Préférer /api/health (pas de stack DB exposée).
app.get('/api/test-db', authenticateToken, isAdmin, async (req, res) => {
    if (IS_PRODUCTION) return res.status(404).json({ message: "Route inactive." });
    try {
        const [rows] = await pool.query('SELECT 1 + 1 AS solution');
        res.json({ message: "Connexion à MySQL réussie", resultat: rows[0].solution });
    } catch (error) {
        console.error("Erreur BDD :", error);
        res.status(500).json({ erreur: "Impossible de se connecter à MySQL." });
    }
});

// 🔁 Re-déclencher manuellement la vérification OCR d'un document attaché à une pose.
//    Utile si la vérif initiale a échoué (Python pas trouvé, dépendance absente, etc.).
app.post('/api/poses/:id/recheck', authenticateToken, requireActiveSubscription, audit('recheck_document', 'pose', req => req.params.id), async (req, res) => {
    if (!featureFlags.docVerification) {
        return res.status(503).json({ message: "Vérification OCR non disponible (migration manquante)." });
    }
    const { id: userId, f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
    if (syspatient) return res.status(403).json({ message: "Accès refusé." });

    const poseId = parseInt(req.params.id, 10);
    if (!Number.isInteger(poseId)) return res.status(400).json({ message: "Identifiant invalide." });

    try {
        const [rows] = await pool.query(
            `SELECT pi.id, pi.f_syspatient, pi.f_sysdoctor, pi.batch_number, pi.expiry_date,
                    pi.tooth_palmer_number, pi.comment, pi.attached_doc_url, i.reference
               FROM patient_allx_implant pi
               LEFT JOIN implants i ON i.id = pi.f_sysimplant
              WHERE pi.id = ?`,
            [poseId]
        );
        if (rows.length === 0) return res.status(404).json({ message: "Pose introuvable." });
        const pose = rows[0];
        if (!pose.attached_doc_url) return res.status(400).json({ message: "Aucun document attaché à cette pose." });

        // Filtrage rôle : admin ok, sinon docteur lié au patient
        if (sysdoctor && pose.f_sysdoctor !== sysdoctor) {
            // 🛡️ Accès PAR ACTE : seul le praticien poseur (ou un admin) accède à cette pose.
            return res.status(403).json({ message: "Accès refusé." });
        }

        const filename = pose.attached_doc_url.replace('/uploads/', '');
        if (!/^[A-Za-z0-9._-]+$/.test(filename)) return res.status(400).json({ message: "URL document invalide." });
        // Re-matérialise depuis S3/R2 si le disque éphémère l'a effacé (OCR lit un chemin disque).
        const filePath = await garantirFichierLocal(filename);
        if (!filePath) return res.status(404).json({ message: "Fichier introuvable pour la re-vérification." });

        const toLocalISODate = (d) => {
            if (!d) return null;
            if (typeof d === 'string') return d.slice(0, 10);
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            return `${yyyy}-${mm}-${dd}`;
        };

        const verification = await lancerVerifDocument({
            filePath,
            type: pose.comment || 'Document',
            batch: pose.batch_number,
            expiry: toLocalISODate(pose.expiry_date),
            ref: pose.reference,
            tooth: pose.tooth_palmer_number,
        });

        await pool.query(
            `UPDATE patient_allx_implant SET doc_verification = ? WHERE id = ?`,
            [JSON.stringify(verification), poseId]
        );

        res.json({ message: "Vérification relancée.", verification });
    } catch (err) {
        console.error("Erreur recheck OCR :", err);
        res.status(500).json({ message: "Erreur lors de la re-vérification." });
    }
});

// 🔁 Re-lancer l'OCR sur un document général (patient_documents). Mode "lecture seule" :
//    aucune valeur attendue → le script extrait juste ce qu'il trouve.
app.post('/api/documents/:id/recheck', authenticateToken, requireActiveSubscription, audit('recheck_document', 'document', req => req.params.id), async (req, res) => {
    if (!featureFlags.docVerification) return res.status(503).json({ message: "Vérification OCR non disponible (migration manquante)." });
    if (!featureFlags.patientDocuments) return res.status(503).json({ message: "Table indisponible." });
    const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
    if (syspatient) return res.status(403).json({ message: "Accès refusé." });

    const docId = parseInt(req.params.id, 10);
    if (!Number.isInteger(docId)) return res.status(400).json({ message: "Identifiant invalide." });

    try {
        const [rows] = await pool.query(
            'SELECT id, f_syspatient, f_sysdoctor, type_document, attached_doc_url FROM patient_documents WHERE id = ? LIMIT 1',
            [docId]
        );
        if (rows.length === 0) return res.status(404).json({ message: "Document introuvable." });
        const docu = rows[0];
        if (!docu.attached_doc_url) return res.status(400).json({ message: "Aucun fichier attaché." });

        // 🛡️ Filtrage rôle : admin ok, sinon docteur lié au patient
        if (sysdoctor && docu.f_sysdoctor !== sysdoctor) {
            const [link] = await pool.query(
                'SELECT 1 FROM patient_allx_doctor WHERE f_syspatient = ? AND f_sysdoctor = ?',
                [docu.f_syspatient, sysdoctor]
            );
            if (link.length === 0) return res.status(403).json({ message: "Accès refusé." });
        }

        const filename = docu.attached_doc_url.replace('/uploads/', '');
        if (!/^[A-Za-z0-9._-]+$/.test(filename)) return res.status(400).json({ message: "URL document invalide." });
        // Re-matérialise le fichier depuis S/R2 si le disque éphémère l'a effacé (OCR lit un chemin disque).
        const filePath = await garantirFichierLocal(filename);
        if (!filePath) return res.status(404).json({ message: "Fichier introuvable pour la re-vérification." });

        const verification = await lancerVerifDocument({ filePath, type: docu.type_document || 'Document' });
        await pool.query('UPDATE patient_documents SET doc_verification = ? WHERE id = ?', [JSON.stringify(verification), docId]);

        res.json({ message: "Vérification relancée.", verification });
    } catch (err) {
        console.error("Erreur recheck OCR document :", err);
        res.status(500).json({ message: "Erreur lors de la re-vérification." });
    }
});

// 🗑️ Supprimer une pose (et son document attaché) — utile pour corriger une erreur de saisie.
//    Seul le docteur poseur, un docteur lié au patient, ou un admin peut supprimer.
app.delete('/api/poses/:id', authenticateToken, requireActiveSubscription, audit('delete_pose', 'pose', req => req.params.id), async (req, res) => {
    const { id: userId, f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
    if (syspatient) return res.status(403).json({ message: "Accès refusé." });

    const poseId = parseInt(req.params.id, 10);
    if (!Number.isInteger(poseId)) return res.status(400).json({ message: "Identifiant invalide." });

    try {
        const [rows] = await pool.query(
            'SELECT id, f_syspatient, f_sysdoctor, attached_doc_url FROM patient_allx_implant WHERE id = ? LIMIT 1',
            [poseId]
        );
        if (rows.length === 0) return res.status(404).json({ message: "Pose introuvable." });
        const pose = rows[0];

        // 🛡️ Filtrage rôle : admin OK, sinon docteur lié au patient
        if (sysdoctor && pose.f_sysdoctor !== sysdoctor) {
            // 🛡️ Accès PAR ACTE : seul le praticien poseur (ou un admin) accède à cette pose.
            return res.status(403).json({ message: "Accès refusé." });
        }

        // Supprime le fichier disque si présent (et stocké sous /uploads/)
        if (pose.attached_doc_url && pose.attached_doc_url.startsWith('/uploads/')) {
            const filename = pose.attached_doc_url.replace('/uploads/', '');
            if (/^[A-Za-z0-9._-]+$/.test(filename)) {
                const filePath = path.join(__dirname, 'uploads', filename);
                fs.unlink(filePath, (err) => {
                    if (err && err.code !== 'ENOENT') console.warn("Échec suppression fichier :", err.message);
                });
                // 🗄️ Supprime aussi la copie durable S3/R2 (best effort).
                supprimerDeS3(filename).catch((e) => console.warn("Échec suppression S3 :", e.message));
            }
        }

        await pool.query('DELETE FROM patient_allx_implant WHERE id = ?', [poseId]);
        res.json({ message: "Pose supprimée." });
    } catch (err) {
        console.error("Erreur suppression pose :", err);
        res.status(500).json({ message: "Erreur lors de la suppression." });
    }
});

// 🗑️ Supprimer un document général (table patient_documents).
// 🔒 IMMUTABILITÉ (demande client) : un document ajouté au dossier patient est DÉFINITIF.
//    Il ne peut être ni modifié ni supprimé — verrouillage côté serveur en plus du masquage
//    de l'action dans l'UI. La route est conservée pour répondre clairement 403.
app.delete('/api/documents/:id', authenticateToken, requireActiveSubscription, async (req, res) => {
    return res.status(403).json({ message: "Les documents ajoutés sont définitifs : ils ne peuvent être ni modifiés ni supprimés." });
});

// --- RÉCUPÉRER TOUS LES PATIENTS (SÉCURISÉ) ---
// --- RÉCUPÉRER TOUS LES PATIENTS (SÉCURISÉ POUR DOCTEUR ET ADMIN) ---
app.get('/api/patients', authenticateToken, requireActiveSubscription, audit('list_patients', 'patient'), async (req, res) => {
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
// 🔁 Conservé pour rétrocompatibilité : les anciens dossiers avec `patients.activation_code`
//    restent activables tant que `featureFlags.patientActivationCode` est actif.
function genererCodeActivation() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // pas de 0/O/1/I
    const buf = crypto.randomBytes(8);
    return Array.from(buf).map(b => alphabet[b % alphabet.length]).join('');
}

// 🔑 Lien magique d'invitation patient.
//    Token brut = 32 octets aléatoires encodés base64url (≈ 43 caractères).
//    Le token brut ne touche jamais la BDD : seul son hash SHA-256 est stocké.
//    Durée de vie : 7 jours par défaut.
const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
function genererTokenInvitation() {
    return crypto.randomBytes(32).toString('base64url');
}
function hashToken(tokenBrut) {
    return crypto.createHash('sha256').update(tokenBrut, 'utf8').digest('hex');
}
function urlInvitation(tokenBrut) {
    const base = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
    return `${base}/activate?token=${encodeURIComponent(tokenBrut)}`;
}

// 🔗 Lien public du passeport implantaire d'un patient (page /passport/view/:id).
function urlPasseport(patientId) {
    const base = (process.env.FRONTEND_URL || '').replace(/\/$/, '');
    return `${base}/passport/view/${patientId}`;
}

// 🔑 Provisionne le compte d'accès du patient AU MOMENT de la création du dossier.
//    ⚠️ Correctif « Accès patient : pas d'accès même avec fiche patient créée » :
//    auparavant la ligne `users` n'était créée qu'à la consommation du lien magique.
//    Si l'email d'invitation ne partait pas (SMTP absent), le patient restait sans
//    compte → connexion par code impossible (« aucun dossier associé »).
//    On crée donc immédiatement un compte SANS mot de passe (`password` NULL) :
//      • connexion par code (OTP) opérationnelle tout de suite ;
//      • connexion par mot de passe refusée tant que l'invitation n'est pas consommée
//        (cf. garde `!user.password` dans /api/login) ;
//      • l'invitation, quand elle est utilisée, se contente de poser le mot de passe.
//    Non bloquant : toute erreur est journalisée, la création du patient reste un succès.
async function provisionnerComptePatient({ patientId, email, prenom, nom }) {
    const mail = String(email || '').trim();
    if (!mail) return { cree: false, raison: 'email_absent' };
    // users.email est un VARCHAR(50) UNIQUE — au-delà, on laisse le flux d'invitation gérer.
    if (mail.length > 50) return { cree: false, raison: 'email_trop_long' };
    try {
        const [dejaPatient] = await pool.query(
            'SELECT id FROM users WHERE f_syspatient = ? LIMIT 1', [patientId]
        );
        if (dejaPatient.length > 0) return { cree: false, raison: 'deja_provisionne' };

        const [dejaEmail] = await pool.query(
            'SELECT id FROM users WHERE email = ? LIMIT 1', [mail]
        );
        if (dejaEmail.length > 0) return { cree: false, raison: 'email_deja_utilise' };

        // users.username est UNIQUE et limité à 25 caractères. Deux patients homonymes
        // sont fréquents → la 2e tentative suffixe avec l'id du dossier, qui est unique
        // par construction (un simple compteur finissait par épuiser ses essais).
        const base = `${prenom || ''} ${nom || ''}`.trim().slice(0, 25) || mail.split('@')[0].slice(0, 25);
        const suffixe = `-${patientId}`;
        const candidats = [
            base,
            `${base.slice(0, 25 - suffixe.length)}${suffixe}`,
            `patient${suffixe}`.slice(0, 25),
        ];
        for (const username of candidats) {
            try {
                await pool.query(
                    'INSERT INTO users (username, email, password, f_syspatient) VALUES (?, ?, NULL, ?)',
                    [username, mail, patientId]
                );
                return { cree: true, username };
            } catch (err) {
                if (err.code !== 'ER_DUP_ENTRY') throw err;
            }
        }
        return { cree: false, raison: 'username_indisponible' };
    } catch (err) {
        console.error('⚠️  Provisionnement du compte patient impossible :', err.message);
        return { cree: false, raison: 'erreur_serveur' };
    }
}

// Ajouter un nouveau patient
app.post('/api/patients', authenticateToken, requireActiveSubscription, audit('create_patient', 'patient'), valider(schemas.patientCreate), async (req, res) => {
    const { prenom, nom, email, civility, telephone, date_naissance, adresse, ville, code_postal } = req.body;
    const { id: userId, f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;

    // 🛡️ Un patient ne peut pas créer d'autres patients
    if (syspatient) {
        return res.status(403).json({ message: "Accès refusé." });
    }

    try {
        // 📧 Email unique (demande client) : on refuse clairement un doublon avant l'insert,
        //    pour afficher un message explicite au praticien plutôt qu'une erreur SQL générique.
        const [emailExistant] = await pool.query('SELECT id FROM patients WHERE email = ? LIMIT 1', [email]);
        if (emailExistant.length > 0) {
            return res.status(409).json({ message: "Un patient avec cette adresse email existe déjà." });
        }

        // Date vide → NULL pour MySQL
        const dateBirth = date_naissance && date_naissance.trim() ? date_naissance : null;
        const civilityNum = civility ? parseInt(civility, 10) : 1;

        // 🔁 Migration douce : si l'ancienne colonne `activation_code` existe encore,
        //    on continue à l'insérer (NULL) pour ne pas casser les contraintes éventuelles.
        const requetePatient = featureFlags.patientActivationCode
            ? `INSERT INTO patients (first_name, last_name, email, activation_code, civility,
                phone, date_birth, address, city, zip_code,
                datetime_insert, f_user_insert, datetime_update, f_user_update)
               VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NOW(), ?, NOW(), ?)`
            : `INSERT INTO patients (first_name, last_name, email, civility,
                phone, date_birth, address, city, zip_code,
                datetime_insert, f_user_insert, datetime_update, f_user_update)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, NOW(), ?)`;

        const valeursPatient = [prenom, nom, email, civilityNum, telephone || null, dateBirth, adresse || null, ville || null, code_postal || null, userId, userId];

        const [resultat] = await pool.query(requetePatient, valeursPatient);
        const newPatientId = resultat.insertId;
        req.auditTargetId = newPatientId;

        // 🌍 Pays (auto-complété) — stocké si la migration onboarding est appliquée.
        if (featureFlags.patientCountryName && req.body.pays) {
            await pool.query('UPDATE patients SET country_name = ? WHERE id = ?', [String(req.body.pays).slice(0, 80), newPatientId]);
        }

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

        // 🔑 Compte d'accès patient créé immédiatement (connexion par code opérationnelle
        //    sans attendre l'email d'invitation). Voir provisionnerComptePatient().
        const provision = await provisionnerComptePatient({
            patientId: newPatientId, email, prenom, nom,
        });

        // 🔑 Génère une invitation (lien magique) si la migration patient_invitations est en place.
        //    Le token brut est renvoyé une seule fois au docteur ; le hash est stocké en BDD.
        let lienInvitation = null;
        let expirationInvitation = null;
        let emailEnvoye = false;
        if (featureFlags.patientInvitations) {
            const tokenBrut = genererTokenInvitation();
            const tokenHash = hashToken(tokenBrut);
            const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
            await pool.query(
                `INSERT INTO patient_invitations
                    (token_hash, f_syspatient, email, created_by_user, datetime_insert, expires_at)
                 VALUES (?, ?, ?, ?, NOW(), ?)`,
                [tokenHash, newPatientId, email || null, userId, expiresAt]
            );
            lienInvitation = urlInvitation(tokenBrut);
            expirationInvitation = expiresAt.toISOString();

            // 📧 Envoi du lien magique au patient — non bloquant.
            //    Fallback robuste : si l'email ne part pas (SMTP absent en dev, ou erreur),
            //    on journalise clairement le lien d'activation côté serveur et on renvoie
            //    quand même un succès avec l'URL (le praticien peut la transmettre à la main).
            if (email) {
                emailEnvoye = await envoyerEmail({
                    to: email,
                    subject: "Activez votre espace patient — My Implant Passport",
                    html: `
                        <p>Bonjour ${escapeHtml(prenom)} ${escapeHtml(nom)},</p>
                        <p>Votre praticien a créé votre dossier sur My Implant Passport.</p>
                        <p>Pour activer votre espace personnel et choisir votre mot de passe,
                           cliquez sur le lien sécurisé ci-dessous :</p>
                        <p style="text-align: center; margin: 24px 0;">
                            <a href="${escapeHtml(lienInvitation)}"
                               style="display: inline-block; padding: 12px 24px; background: #2f6d59;
                                      color: white; text-decoration: none; border-radius: 8px;
                                      font-weight: 600;">
                                Activer mon espace
                            </a>
                        </p>
                        <p style="font-size: 12px; color: #666;">
                            Ou copiez-collez cette adresse : ${escapeHtml(lienInvitation)}<br>
                            Ce lien est strictement personnel et expire dans 7 jours.
                        </p>
                        <p style="color: #888; font-size: 12px;">Email automatique — merci de ne pas répondre.</p>
                    `,
                });
                if (!emailEnvoye) {
                    console.log(`🔗 [INVITATION] Email non envoyé (SMTP absent ou erreur). Lien d'activation pour ${email} : ${lienInvitation}`);
                }
            }
        }

        res.status(201).json({
            message: "Patient ajouté avec succès !",
            id: newPatientId,
            invitation_url: lienInvitation,        // affiché côté docteur pour transmission manuelle si email absent
            invitation_expires_at: expirationInvitation,
            email_sent: emailEnvoye,               // le front peut afficher le lien si false
            account_provisioned: provision.cree,   // compte d'accès patient prêt (connexion par code)
        });
    } catch (error) {
        console.error("Erreur lors de l'ajout du patient :", error);
        res.status(500).json({ erreur: "Impossible d'ajouter le patient." });
    }
});

// 🔑 GET /api/invitation/preview?token=...
//    Permet à la page /activate d'afficher le prénom du patient avant qu'il choisisse son mdp.
//    Ne révèle PAS d'email ni de date de naissance — uniquement de quoi rassurer l'utilisateur.
app.get('/api/invitation/preview', async (req, res) => {
    if (!featureFlags.patientInvitations) {
        return res.status(503).json({ message: "Mécanisme d'invitation non activé." });
    }
    const parse = schemas.invitationPreview.safeParse({ token: req.query.token });
    if (!parse.success) {
        return res.status(400).json({ message: "Lien invalide." });
    }
    try {
        const tokenHash = hashToken(parse.data.token);
        const [rows] = await pool.query(
            `SELECT pi.f_syspatient, pi.expires_at, pi.consumed_at, pi.revoked_at,
                    p.first_name, p.last_name
               FROM patient_invitations pi
               JOIN patients p ON p.id = pi.f_syspatient
              WHERE pi.token_hash = ?
              LIMIT 1`,
            [tokenHash]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: "Lien invalide ou expiré." });
        }
        const inv = rows[0];
        if (inv.consumed_at) {
            return res.status(410).json({ message: "Ce lien a déjà été utilisé." });
        }
        if (inv.revoked_at) {
            return res.status(410).json({ message: "Ce lien a été révoqué." });
        }
        if (new Date(inv.expires_at) < new Date()) {
            return res.status(410).json({ message: "Ce lien a expiré." });
        }
        return res.json({
            first_name: inv.first_name,
            last_name: inv.last_name,
            expires_at: inv.expires_at,
        });
    } catch (err) {
        console.error("Erreur invitation preview :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// 🔑 POST /api/invitation/consume
//    Le patient choisit son mot de passe via le lien magique → crée son compte `users`.
//    L'invitation est marquée comme consommée dans la même transaction logique.
app.post('/api/invitation/consume', limiteurMotDePasse, valider(schemas.invitationConsume), async (req, res) => {
    if (!featureFlags.patientInvitations) {
        return res.status(503).json({ message: "Mécanisme d'invitation non activé." });
    }
    const { token, username, password } = req.body;
    try {
        const tokenHash = hashToken(token);
        const [invs] = await pool.query(
            `SELECT id, f_syspatient, email, expires_at, consumed_at, revoked_at
               FROM patient_invitations
              WHERE token_hash = ?
              LIMIT 1`,
            [tokenHash]
        );
        if (invs.length === 0) {
            return res.status(404).json({ message: "Lien invalide ou expiré." });
        }
        const inv = invs[0];
        if (inv.consumed_at) return res.status(410).json({ message: "Ce lien a déjà été utilisé." });
        if (inv.revoked_at)  return res.status(410).json({ message: "Ce lien a été révoqué." });
        if (new Date(inv.expires_at) < new Date()) {
            return res.status(410).json({ message: "Ce lien a expiré. Demandez-en un nouveau à votre praticien." });
        }

        // 🛡️ Pré-vérif : un compte est-il déjà attaché à ce patient ?
        //    Deux cas distincts depuis le provisionnement automatique :
        //      • password NON NULL → espace déjà activé → 409 (comportement historique) ;
        //      • password NULL     → compte pré-provisionné à la création du dossier :
        //        l'invitation sert alors à POSER le mot de passe (UPDATE, pas INSERT).
        const [comptesExistants] = await pool.query(
            'SELECT id, password FROM users WHERE f_syspatient = ? LIMIT 1',
            [inv.f_syspatient]
        );
        if (comptesExistants.length > 0 && comptesExistants[0].password) {
            // On marque l'invitation comme consommée pour ne plus l'autoriser
            await pool.query(
                'UPDATE patient_invitations SET consumed_at = NOW(), consumed_ip = ? WHERE id = ?',
                [req.ip || null, inv.id]
            );
            return res.status(409).json({ message: "Un compte existe déjà pour ce dossier. Utilisez la page de connexion." });
        }
        const compteAComplet = comptesExistants.length > 0 ? comptesExistants[0] : null;

        // Récupère l'email du dossier patient pour le compte (on ne fait pas confiance à un email envoyé par le client)
        const [dossiers] = await pool.query(
            'SELECT email FROM patients WHERE id = ?',
            [inv.f_syspatient]
        );
        const emailCompte = (dossiers[0] && dossiers[0].email) || inv.email || null;
        if (!emailCompte) {
            return res.status(400).json({ message: "Email manquant sur le dossier patient. Contactez votre praticien." });
        }

        const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

        // Création (ou complétion) du compte utilisateur + consommation de l'invitation.
        // ✅ Stocke la date de consentement RGPD si la colonne existe.
        if (compteAComplet) {
            // Compte pré-provisionné : on pose le mot de passe choisi par le patient.
            // Le nom d'utilisateur est mis à jour si le nouveau est disponible (UNIQUE).
            const setConsentement = featureFlags.userConsentCgu ? ', consent_cgu_datetime = NOW()' : '';
            try {
                await pool.query(
                    `UPDATE users SET username = ?, password = ?${setConsentement} WHERE id = ?`,
                    [username, hashedPassword, compteAComplet.id]
                );
            } catch (err) {
                if (err.code !== 'ER_DUP_ENTRY') throw err;
                // Nom d'utilisateur déjà pris : on garde l'ancien, seul le mot de passe compte.
                await pool.query(
                    `UPDATE users SET password = ?${setConsentement} WHERE id = ?`,
                    [hashedPassword, compteAComplet.id]
                );
            }
        } else if (featureFlags.userConsentCgu) {
            await pool.query(
                'INSERT INTO users (username, email, password, f_syspatient, consent_cgu_datetime) VALUES (?, ?, ?, ?, NOW())',
                [username, emailCompte, hashedPassword, inv.f_syspatient]
            );
        } else {
            await pool.query(
                'INSERT INTO users (username, email, password, f_syspatient) VALUES (?, ?, ?, ?)',
                [username, emailCompte, hashedPassword, inv.f_syspatient]
            );
        }
        await pool.query(
            'UPDATE patient_invitations SET consumed_at = NOW(), consumed_ip = ? WHERE id = ?',
            [req.ip || null, inv.id]
        );

        return res.status(201).json({ message: "Espace patient activé avec succès !" });
    } catch (err) {
        console.error("Erreur invitation consume :", err);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ message: "Cet email est déjà rattaché à un autre compte." });
        }
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// Route pour la création de compte (Register)
app.post('/api/register', limiteurMotDePasse, valider(schemas.register), async (req, res) => {
    try {
        const { username, email, password, role, civility, medical_assoc_number, f_country } = req.body;

        const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

        if (role === 'patient') {
            // 🔑 Depuis la mise en place du lien magique (table patient_invitations),
            //    l'inscription patient se fait UNIQUEMENT via /api/invitation/consume.
            //    On bloque ici toute tentative d'auto-inscription par email seul (trou de sécu).
            if (featureFlags.patientInvitations) {
                return res.status(400).json({
                    message: "L'activation patient se fait via le lien envoyé par votre praticien.",
                });
            }
            // 🔁 Rétrocompat : si l'ancienne colonne `activation_code` est encore active sur ce déploiement,
            //    on conserve l'ancien chemin code court email + code.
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

            // 🛡️ Si ni la migration invitations ni la migration activation_code n'est en place,
            //    on refuse explicitement plutôt que de retomber sur un mode permissif.
            return res.status(503).json({ message: "Inscription patient temporairement indisponible (configuration serveur)." });
        }

        if (role === 'docteur') {
            // 🚫 L'inscription docteur DOIT passer par /api/register-with-mandate
            //    pour garantir qu'aucun compte praticien n'est créé sans paiement
            //    associé. Voir flow d'onboarding /abonnement → /abonnement/inscription.
            //    Si la feature flag est désactivée (migration non appliquée), on retombe
            //    sur l'ancien chemin pour ne pas casser le bootstrap initial.
            if (featureFlags.doctorSubscription && featureFlags.paymentMandates) {
                return res.status(400).json({
                    message: "L'inscription praticien passe par la page Abonnement (paiement requis).",
                });
            }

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

            // ✅ Insère le user en stockant la date de consentement RGPD si la migration est appliquée.
            if (featureFlags.userConsentCgu) {
                await pool.query(
                    'INSERT INTO users (username, email, password, f_sysdoctor, consent_cgu_datetime) VALUES (?, ?, ?, ?, NOW())',
                    [username, email, hashedPassword, newDoctorId]
                );
            } else {
                await pool.query(
                    'INSERT INTO users (username, email, password, f_sysdoctor) VALUES (?, ?, ?, ?)',
                    [username, email, hashedPassword, newDoctorId]
                );
            }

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

// 🌟 Inscription docteur ATOMIQUE : crée doctors + users + payment_mandates en
//    une transaction. C'est l'UNIQUE point d'entrée pour qu'un praticien
//    s'inscrive — garantit qu'il n'existe aucun compte sans mandat associé.
//    En cas d'échec à n'importe quel niveau, rollback complet.
app.post('/api/register-with-mandate', limiteurMotDePasse,
    valider(schemas.registerWithMandate),
    async (req, res) => {
    if (!featureFlags.doctorSubscription || !featureFlags.paymentMandates) {
        return res.status(503).json({ message: "Inscription temporairement indisponible (migration en cours)." });
    }

    const data = req.body;

    // 🛡️ Validations métier (alignées avec POST /api/me/subscription/submit-mandate).
    if (!PLANS_ABONNEMENT[data.plan]) {
        return res.status(400).json({ message: "Plan invalide." });
    }
    const holderClean = String(data.holder_name).trim();
    if (!/^[a-zA-ZÀ-ÖØ-öø-ÿ\s'\-.]{2,120}$/.test(holderClean)) {
        return res.status(400).json({ message: "Titulaire invalide — uniquement lettres, espaces, tirets et apostrophes." });
    }
    const ibanValide = validerIBAN(data.iban);
    if (!ibanValide) {
        return res.status(400).json({ message: "IBAN invalide — vérifie chaque chiffre." });
    }
    let bicValide = null;
    if (data.bic && String(data.bic).trim()) {
        bicValide = validerBIC(data.bic);
        if (!bicValide) {
            return res.status(400).json({ message: "BIC invalide." });
        }
    }
    const adresseClean = String(data.billing_address).trim();
    if (!/^[a-zA-ZÀ-ÖØ-öø-ÿ0-9\s,'\-.°/]{5,200}$/.test(adresseClean)) {
        return res.status(400).json({ message: "Adresse invalide." });
    }
    const villeClean = String(data.billing_city).trim();
    if (!/^[a-zA-ZÀ-ÖØ-öø-ÿ\s'\-.]{1,80}$/.test(villeClean)) {
        return res.status(400).json({ message: "Ville invalide." });
    }
    const pays = String(data.billing_country || 'France').toLowerCase();
    const cpClean = String(data.billing_zip).trim();
    let cpRegex;
    if (pays.includes('france') || pays === 'fr') cpRegex = /^\d{5}$/;
    else if (pays.includes('suisse') || pays === 'ch' || pays.includes('belgique') || pays === 'be' || pays.includes('luxembourg') || pays === 'lu') cpRegex = /^\d{4}$/;
    else cpRegex = /^[A-Z0-9\s\-]{3,10}$/i;
    if (!cpRegex.test(cpClean)) {
        return res.status(400).json({ message: `Code postal invalide pour ${data.billing_country || 'France'}.` });
    }

    // Pré-vérification email pour message d'erreur clair (la transaction le rejouera de toute façon).
    try {
        const [existant] = await pool.query('SELECT id FROM users WHERE email = ?', [data.email]);
        if (existant.length > 0) {
            return res.status(400).json({ message: "Cet email est déjà utilisé." });
        }
    } catch { /* on continue : la transaction tranchera */ }

    const hashedPassword = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    const rum = genererRUM();
    const ipClient = (req.headers['x-forwarded-for']?.split(',')[0] || req.ip || '').slice(0, 45);

    const nomParts = data.username.trim().split(/\s+/);
    const firstName = nomParts[0];
    const lastName = nomParts.slice(1).join(' ') || 'Inconnu';

    // 🔒 Transaction atomique : tout ou rien.
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        // 1. doctors — statut pending, plan choisi pré-renseigné
        const [doctorRes] = await conn.query(
            `INSERT INTO doctors (
                civility, first_name, last_name, email, medical_assoc_number, f_country,
                subscription_date, datetime_insert, f_user_insert,
                subscription_plan, subscription_status, subscription_updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, CURDATE(), NOW(), 1, ?, 'pending', NOW())`,
            [
                data.civility || 1, firstName, lastName, data.email,
                data.medical_assoc_number, data.f_country || 1,
                data.plan,
            ]
        );
        const newDoctorId = doctorRes.insertId;

        // 📞🌍 Contact praticien (téléphone + pays) si la migration onboarding est appliquée.
        if (featureFlags.doctorContact) {
            await conn.query(
                'UPDATE doctors SET phone = ?, country_name = ? WHERE id = ?',
                [data.telephone || null, data.pays || null, newDoctorId]
            );
        }

        // 2. users — lié au docteur, avec consentement RGPD si la colonne existe
        const sqlUser = featureFlags.userConsentCgu
            ? 'INSERT INTO users (username, email, password, f_sysdoctor, consent_cgu_datetime) VALUES (?, ?, ?, ?, NOW())'
            : 'INSERT INTO users (username, email, password, f_sysdoctor) VALUES (?, ?, ?, ?)';
        const [userRes] = await conn.query(sqlUser, [data.username, data.email, hashedPassword, newDoctorId]);
        const newUserId = userRes.insertId;

        // 3. payment_mandates — données bancaires + signature mandat
        await conn.query(
            `INSERT INTO payment_mandates (
                f_sysdoctor, plan, holder_name, iban, bic,
                billing_address, billing_city, billing_zip, billing_country,
                rum, mandate_accepted_at, mandate_accepted_ip
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)`,
            [
                newDoctorId, data.plan,
                holderClean.replace(/\s+/g, ' '), ibanValide, bicValide,
                adresseClean, villeClean, cpClean,
                String(data.billing_country || 'France').slice(0, 60),
                rum, ipClient,
            ]
        );

        await conn.commit();

        // ✅ Auto-login : génère le JWT comme /api/login pour que l'utilisateur soit
        //    immédiatement connecté et puisse accéder à sa page de statut.
        const token = jwt.sign(
            { id: newUserId, email: data.email, f_sysdoctor: newDoctorId, f_syspatient: null },
            SECRET_KEY,
            { expiresIn: '24h' }
        );
        res.cookie('token', token, COOKIE_OPTIONS);

        res.status(201).json({
            message: "Compte et mandat enregistrés. En attente d'activation par l'administrateur.",
            token,
            user: {
                id: newUserId,
                username: data.username,
                email: data.email,
                f_sysdoctor: newDoctorId,
                f_syspatient: null,
            },
            rum,
        });
    } catch (err) {
        await conn.rollback();
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ message: "Cet email, ce nom d'utilisateur ou ce N° d'ordre est déjà utilisé." });
        }
        console.error("Erreur register-with-mandate :", err);
        res.status(500).json({ message: "Erreur lors de l'inscription. Réessaie." });
    } finally {
        conn.release();
    }
});

// Route pour la connexion (Login)
app.post('/api/login', limiteurAuth, auditLogin, valider(schemas.login), async (req, res) => {
    const { email, password, remember_me } = req.body;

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

        // 🔒 Compte patient pré-provisionné mais sans mot de passe : la connexion par
        //    mot de passe est refusée tant que le lien d'activation n'a pas été utilisé.
        //    (bcrypt.compare lèverait une exception sur un hash NULL.)
        if (!user.password) {
            return res.status(403).json({
                needs_activation: true,
                message: "Votre espace n'est pas encore activé. Utilisez le lien d'activation reçu par email, ou connectez-vous par code à usage unique.",
            });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res.status(401).json({ message: "Email ou mot de passe incorrect." });
        }

        if (user.is_active !== undefined && user.is_active !== 1) {
            return res.status(403).json({ message: "Compte suspendu. Contactez l'administrateur." });
        }

        // 🔐 Session courte (24h) par défaut ; longue (30 jours) si "remember me" coché.
        //    Cohérence : la durée de vie du JWT et celle du cookie sont alignées pour
        //    éviter qu'un cookie reste valide alors que le JWT à l'intérieur est expiré.
        const dureeMs = remember_me === true
            ? 30 * 24 * 60 * 60 * 1000   // 30 jours
            : 24 * 60 * 60 * 1000;        // 24h (défaut)
        const expiresIn = remember_me === true ? '30d' : '24h';

        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                f_sysdoctor: user.f_sysdoctor,
                f_syspatient: user.f_syspatient
            },
            SECRET_KEY,
            { expiresIn }
        );

        // 🍪 Cookie httpOnly : la session vit dans le cookie, JS ne peut pas la lire (anti-XSS)
        res.cookie('token', token, { ...COOKIE_OPTIONS, maxAge: dureeMs });

        res.status(200).json({
            message: "Connexion réussie",
            // token: renvoyé en body pour rétrocompat (clients API). À retirer une fois la migration cookie complète côté frontend.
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

// 🔐 ============================================================
//    CONNEXION PATIENT PAR CODE (OTP) — sans mot de passe
//    Le patient saisit son email → reçoit un code à 6 chiffres par email →
//    le saisit pour ouvrir sa session (cookie httpOnly comme le login classique).
//    🧪 Si aucun SMTP n'est configuré (GMAIL_* absents), le code est renvoyé dans
//       la réponse (champ dev_code) afin que la connexion reste possible en
//       environnement de test/démonstration. En prod avec SMTP, le code part
//       uniquement par email.
// ============================================================
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
function genererCodeOTP() {
    return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

app.post('/api/patient/login/request-otp', limiteurAuth, async (req, res) => {
    if (!featureFlags.patientOtp) {
        return res.status(503).json({ message: "Connexion par code indisponible (migration non appliquée)." });
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return res.status(400).json({ message: "Email invalide." });
    }
    try {
        // 🛡️ On ne cible QUE les comptes patients (f_syspatient non NULL).
        const [users] = await pool.query(
            'SELECT id, f_syspatient, is_active FROM users WHERE email = ? AND f_syspatient IS NOT NULL LIMIT 1',
            [email]
        );
        const reponseGenerique = { message: "Si un compte patient existe pour cet email, un code vient d'être envoyé." };
        // ⚠️ Demande client : message explicite quand AUCUN dossier patient n'est associé
        //    à cet email (au lieu d'une réponse générique). Compromis sécurité assumé —
        //    cela rouvre l'énumération d'emails sur la connexion patient. Le rate-limit
        //    (limiteurAuth) reste la principale barrière contre l'abus.
        if (users.length === 0) {
            // 🩹 Compte patient NON encore activé : le dossier existe dans `patients` mais
            //    aucune ligne `users` n'est créée tant que l'invitation n'est pas consommée.
            //    On renvoie un message clair (compte non confirmé) plutôt qu'un "email
            //    inexistant" trompeur — sans crasher.
            const [dossier] = await pool.query('SELECT id FROM patients WHERE email = ? LIMIT 1', [email]);
            if (dossier.length > 0) {
                return res.status(409).json({
                    needs_activation: true,
                    message: "Votre dossier existe mais votre espace n'est pas encore activé. Utilisez le lien d'activation reçu par email (ou demandez-le à votre praticien).",
                });
            }
            return res.status(404).json({ message: "Aucun dossier patient n'est associé à cette adresse email." });
        }
        const u = users[0];
        if (featureFlags.userIsActive && u.is_active === 0) {
            return res.status(403).json({ message: "Compte suspendu. Contactez votre praticien." });
        }
        const code = genererCodeOTP();
        const codeHash = hashToken(code);
        const expiresAt = new Date(Date.now() + OTP_TTL_MS);
        await pool.query(
            `INSERT INTO login_otp (f_syspatient, email, code_hash, expires_at, datetime_insert)
             VALUES (?, ?, ?, ?, NOW())`,
            [u.f_syspatient, email, codeHash, expiresAt]
        );
        const envoye = await envoyerEmail({
            to: email,
            subject: "Votre code de connexion — My Implant Passport",
            html: `
                <p>Bonjour,</p>
                <p>Voici votre code de connexion à votre espace patient :</p>
                <p style="font-size:28px;font-weight:700;letter-spacing:6px;color:#2f6d59;">${code}</p>
                <p>Ce code est valable 10 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.</p>
                <p style="color:#888;font-size:12px;">Email automatique — merci de ne pas répondre.</p>
            `,
        });
        // 🧪 Mode test UNIQUEMENT : sans SMTP, on renvoie le code pour ne pas bloquer la
        //    connexion en démonstration. 🔒 Gardé derrière ENABLE_TEST_SIGNUP : sur un prod
        //    public (flag absent), on NE renvoie JAMAIS le code dans la réponse — sinon
        //    n'importe qui pourrait se connecter comme n'importe quel patient.
        const payload = { ...reponseGenerique, otp_sent: envoye };
        if (!envoye && process.env.ENABLE_TEST_SIGNUP === 'true') {
            payload.dev_code = code;
        }
        return res.json(payload);
    } catch (err) {
        console.error("Erreur request-otp :", err);
        return res.status(500).json({ message: "Erreur serveur." });
    }
});

app.post('/api/patient/login/verify-otp', limiteurAuth, async (req, res) => {
    if (!featureFlags.patientOtp) {
        return res.status(503).json({ message: "Connexion par code indisponible (migration non appliquée)." });
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    if (!email || !/^\d{6}$/.test(code)) {
        return res.status(400).json({ message: "Email ou code invalide." });
    }
    try {
        const [rows] = await pool.query(
            `SELECT * FROM login_otp
             WHERE email = ? AND consumed_at IS NULL AND expires_at > NOW()
             ORDER BY id DESC LIMIT 1`,
            [email]
        );
        if (rows.length === 0) {
            return res.status(401).json({ message: "Code expiré ou introuvable. Demandez un nouveau code." });
        }
        const otp = rows[0];
        if (otp.attempts >= 5) {
            return res.status(429).json({ message: "Trop de tentatives. Demandez un nouveau code." });
        }
        if (hashToken(code) !== otp.code_hash) {
            await pool.query('UPDATE login_otp SET attempts = attempts + 1 WHERE id = ?', [otp.id]);
            return res.status(401).json({ message: "Code incorrect." });
        }
        // ✅ Code valide → on le consomme (usage unique).
        await pool.query('UPDATE login_otp SET consumed_at = NOW() WHERE id = ?', [otp.id]);

        const [users] = await pool.query(
            'SELECT * FROM users WHERE f_syspatient = ? AND email = ? LIMIT 1',
            [otp.f_syspatient, email]
        );
        if (users.length === 0) {
            return res.status(401).json({ message: "Compte patient introuvable." });
        }
        const user = users[0];
        if (featureFlags.userIsActive && user.is_active === 0) {
            return res.status(403).json({ message: "Compte suspendu. Contactez votre praticien." });
        }
        const token = jwt.sign(
            { id: user.id, email: user.email, f_sysdoctor: user.f_sysdoctor, f_syspatient: user.f_syspatient },
            SECRET_KEY,
            { expiresIn: '24h' }
        );
        res.cookie('token', token, COOKIE_OPTIONS);
        return res.status(200).json({
            message: "Connexion réussie",
            token,
            user: {
                id: user.id, username: user.username, email: user.email,
                f_sysdoctor: user.f_sysdoctor, f_syspatient: user.f_syspatient,
            },
        });
    } catch (err) {
        console.error("Erreur verify-otp :", err);
        return res.status(500).json({ message: "Erreur serveur." });
    }
});

// 🧪 ============================================================
//    RACCOURCI TESTEURS — création de compte SANS paiement (PHASE DE TEST)
//    ⚠️ SÉCURITÉ : cet endpoint contourne le mur d'abonnement. Il n'est enregistré
//       QUE si ENABLE_TEST_SIGNUP === 'true'. Sur le prod public, laisser la variable
//       absente → la route n'existe pas (404), aucune porte de contournement.
//       À n'activer QUE sur un déploiement de test/staging restreint.
// ============================================================
if (process.env.ENABLE_TEST_SIGNUP === 'true') {
    console.warn("⚠️  ENABLE_TEST_SIGNUP=true — endpoint POST /api/test/signup ACTIF (réservé aux tests, crée des comptes exemptés d'abonnement).");

    const testSignupSchema = z.object({
        username: z.string().min(2, "Nom : 2 caractères minimum").max(25, "Nom d'utilisateur : 25 caractères maximum"),
        email: z.string().email("Email invalide").max(120),
        password: z.string().min(8, "Mot de passe : 8 caractères minimum").max(200),
        role: z.enum(['docteur', 'patient', 'admin'], { message: "Rôle invalide" }).optional().default('docteur'),
    });

    app.post('/api/test/signup', limiteurMotDePasse, valider(testSignupSchema), async (req, res) => {
        const { username, email, password, role } = req.body;
        try {
            const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);
            const nomParts = username.split(' ');
            const firstName = nomParts[0];
            const lastName = nomParts.slice(1).join(' ') || 'Test';
            const consentColumn = featureFlags.userConsentCgu;

            if (role === 'patient') {
                // 🧑‍🦽 Patient : fiche patients minimale + compte lié (f_syspatient).
                //    f_user_insert=1 (sentinel) car création hors session docteur.
                const requetePatient = featureFlags.patientActivationCode
                    ? `INSERT INTO patients (first_name, last_name, email, activation_code, civility,
                        datetime_insert, f_user_insert, datetime_update, f_user_update)
                       VALUES (?, ?, ?, NULL, 1, NOW(), 1, NOW(), 1)`
                    : `INSERT INTO patients (first_name, last_name, email, civility,
                        datetime_insert, f_user_insert, datetime_update, f_user_update)
                       VALUES (?, ?, ?, 1, NOW(), 1, NOW(), 1)`;
                const [patientResult] = await pool.query(requetePatient, [firstName, lastName, email]);
                const newPatientId = patientResult.insertId;
                await pool.query(
                    consentColumn
                        ? 'INSERT INTO users (username, email, password, f_syspatient, consent_cgu_datetime) VALUES (?, ?, ?, ?, NOW())'
                        : 'INSERT INTO users (username, email, password, f_syspatient) VALUES (?, ?, ?, ?)',
                    [username, email, hashedPassword, newPatientId]
                );
            } else if (role === 'admin') {
                // 👑 Admin : user SANS f_sysdoctor ni f_syspatient (cf. CLAUDE.md).
                await pool.query(
                    consentColumn
                        ? 'INSERT INTO users (username, email, password, consent_cgu_datetime) VALUES (?, ?, ?, NOW())'
                        : 'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
                    [username, email, hashedPassword]
                );
            } else {
                // 🩺 Docteur (défaut) : exempté d'abonnement → pas de mur de paiement.
                const [doctorResult] = await pool.query(
                    `INSERT INTO doctors (
                        civility, first_name, last_name, email, medical_assoc_number,
                        f_country, subscription_date, datetime_insert, f_user_insert, f_user_update, datetime_update
                     ) VALUES (?, ?, ?, ?, ?, ?, CURDATE(), NOW(), 1, 1, NOW())`,
                    [1, firstName, lastName, email, '', null]
                );
                const newDoctorId = doctorResult.insertId;

                // Exempte d'abonnement si la migration souscription est en place.
                if (featureFlags.doctorSubscription) {
                    await pool.query(
                        `UPDATE doctors
                         SET subscription_status = 'exempt', subscription_expires_at = NULL, subscription_updated_at = NOW()
                         WHERE id = ?`,
                        [newDoctorId]
                    );
                }

                await pool.query(
                    consentColumn
                        ? 'INSERT INTO users (username, email, password, f_sysdoctor, consent_cgu_datetime) VALUES (?, ?, ?, ?, NOW())'
                        : 'INSERT INTO users (username, email, password, f_sysdoctor) VALUES (?, ?, ?, ?)',
                    [username, email, hashedPassword, newDoctorId]
                );
            }

            // Auto-login : pose le cookie de session pour entrer directement.
            const [users] = await pool.query(
                'SELECT id, username, email, f_sysdoctor, f_syspatient FROM users WHERE email = ? LIMIT 1',
                [email]
            );
            const user = users[0];
            const token = jwt.sign(
                { id: user.id, email: user.email, f_sysdoctor: user.f_sysdoctor, f_syspatient: user.f_syspatient },
                SECRET_KEY,
                { expiresIn: '24h' }
            );
            res.cookie('token', token, COOKIE_OPTIONS);
            return res.status(201).json({
                message: `Compte testeur créé (rôle : ${role}).`,
                token,
                user: { id: user.id, username: user.username, email: user.email, f_sysdoctor: user.f_sysdoctor, f_syspatient: user.f_syspatient },
            });
        } catch (err) {
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ message: "Cet email est déjà utilisé." });
            }
            console.error("Erreur test signup :", err);
            return res.status(500).json({ message: "Erreur serveur." });
        }
    });
}

// Route pour récupérer les biomatériaux (réservée docteurs et admins)
// Le docteur ne voit que SON stock ; l'admin voit tout.
app.get('/api/biomateriaux', authenticateToken, requireActiveSubscription, async (req, res) => {
    try {
        const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
        if (syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }

        // 🛡️ Cloisonnement par cabinet :
        //   - Docteur : INNER JOIN sur SES lots uniquement (f_sysdoctor = lui)
        //   - Admin   : LEFT JOIN sans filtre (voit tout le stock de tous les cabinets,
        //               y compris quel docteur possède quel lot via stock_doctor)
        //
        // ⚠️ AVANT : "WHERE s.f_sysdoctor = ? OR s.f_sysdoctor IS NULL" était bugué —
        //    la colonne est NOT NULL, donc le IS NULL ne matchait JAMAIS un "stock
        //    global" mais matchait à tort les lignes LEFT JOIN sans correspondance,
        //    rendant tout le catalogue visible aux docteurs sans stock.
        const stockDoctorSelect = featureFlags.stockByDoctor ? ',\n                s.f_sysdoctor AS stock_doctor' : '';
        // 🆕 Champs additionnels (selon migrations appliquées)
        const marqueSelect = featureFlags.implantExtraFields
            ? ',\n                i.marque, i.taille, i.diametre, i.longueur'
            : '';
        const sterilisationSelect = featureFlags.stockSterilization
            ? ',\n                s.sterilization_date AS sterilisation'
            : '';
        // 🔔 Seuil critique personnalisé : stocké dans implant_doctor_stock.min_quantity (par cabinet).
        const seuilSelect = ',\n                ids.min_quantity AS seuil_critique';

        let sql, params = [];
        if (sysdoctor && featureFlags.stockByDoctor) {
            // Docteur : INNER JOIN — il ne voit QUE les implants pour lesquels il a un lot
            sql = `
                SELECT
                    i.id AS implant_id,
                    i.reference AS reference_implant,
                    i.summary AS description,
                    i.EAN14,
                    f.reference AS famille,
                    s.id AS stock_id,
                    s.batch_number AS lot,
                    s.expiry_date AS peremption,
                    s.quantity AS quantite_stock${stockDoctorSelect}${marqueSelect}${sterilisationSelect}${seuilSelect}
                FROM implant_allx_stock s
                JOIN implants i ON s.f_sysimplant = i.id
                LEFT JOIN implant_family f ON i.f_implantfamily = f.id
                LEFT JOIN implant_doctor_stock ids ON ids.f_sysimplant = i.id AND ids.f_sysdoctor = ?
                WHERE s.f_sysdoctor = ?
                ORDER BY i.reference, s.expiry_date
            `;
            params = [sysdoctor, sysdoctor];
        } else {
            // Admin (ni f_sysdoctor ni f_syspatient) : LEFT JOIN sans filtre
            //    → voit tout le catalogue + tous les lots de tous les cabinets
            sql = `
                SELECT
                    i.id AS implant_id,
                    i.reference AS reference_implant,
                    i.summary AS description,
                    i.EAN14,
                    f.reference AS famille,
                    s.id AS stock_id,
                    s.batch_number AS lot,
                    s.expiry_date AS peremption,
                    s.quantity AS quantite_stock${stockDoctorSelect}${marqueSelect}${sterilisationSelect}${seuilSelect}
                FROM implants i
                LEFT JOIN implant_family f ON i.f_implantfamily = f.id
                LEFT JOIN implant_allx_stock s ON s.f_sysimplant = i.id
                LEFT JOIN implant_doctor_stock ids ON ids.f_sysimplant = i.id AND ids.f_sysdoctor = s.f_sysdoctor
                ORDER BY i.reference, s.expiry_date
            `;
        }

        const [materiaux] = await pool.query(sql, params);
        res.status(200).json(materiaux);
    } catch (error) {
        console.error("Erreur lors de la récupération des biomatériaux :", error);
        res.status(500).json({ erreur: "Impossible de récupérer les données des biomatériaux." });
    }
});

// 📦 Recevoir un lot — ajoute une ligne de stock pour un docteur
app.post('/api/biomateriaux/stock', authenticateToken, requireActiveSubscription, audit('add_stock', 'implant', req => req.body?.f_sysimplant),
    valider(schemas.stock), async (req, res) => {
    const { f_sysimplant, batch_number, expiry_date, sterilization_date, quantity, comment } = req.body;
    const { id: userId, f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
    const sterilisation = sterilization_date && String(sterilization_date).trim() ? sterilization_date : null;

    if (syspatient) return res.status(403).json({ message: "Accès refusé." });
    // 👑 L'admin (superutilisateur) peut réceptionner du stock sans être rattaché à un cabinet.
    if (!sysdoctor && !estAdmin(req.user)) return res.status(400).json({ message: "La réception de stock se fait depuis un compte praticien." });

    const qty = parseInt(quantity, 10);
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
        return res.status(400).json({ message: "Quantité invalide (1 à 10000)." });
    }

    try {
        // Vérifier que l'implant existe
        const [imp] = await pool.query('SELECT id FROM implants WHERE id = ?', [f_sysimplant]);
        if (imp.length === 0) return res.status(400).json({ message: "Implant inconnu." });

        // 🔁 Consolidation : si un lot strictement identique (même implant, même numéro
        //    de lot, même péremption, même docteur) existe déjà, on incrémente la quantité
        //    au lieu de créer une nouvelle ligne. Sinon c'est physiquement le MÊME lot
        //    reçu en plusieurs fois et le docteur voyait deux lignes dupliquées (cf bug
        //    constaté sur l'écran Biomatériaux).
        //    On exige batch_number ET expiry_date non vides pour pouvoir dédupliquer
        //    sereinement — sans ces deux clés métier, on ne peut pas garantir l'unicité.
        if (batch_number && expiry_date) {
            const whereDoctor = featureFlags.stockByDoctor ? 'AND f_sysdoctor = ?' : '';
            const paramsDedup = featureFlags.stockByDoctor
                ? [f_sysimplant, batch_number, expiry_date, sysdoctor || null]
                : [f_sysimplant, batch_number, expiry_date];
            const [existants] = await pool.query(
                `SELECT id, quantity FROM implant_allx_stock
                 WHERE f_sysimplant = ? AND batch_number = ? AND expiry_date = ? ${whereDoctor}
                 LIMIT 1`,
                paramsDedup
            );
            if (existants.length > 0) {
                const ancien = existants[0];
                const nouvelleQuantite = (ancien.quantity || 0) + qty;
                await pool.query(
                    `UPDATE implant_allx_stock
                     SET quantity = ?, f_user_update = ?, datetime_update = NOW()
                     WHERE id = ?`,
                    [nouvelleQuantite, userId, ancien.id]
                );
                return res.status(200).json({
                    message: `Lot existant consolidé (${ancien.quantity} + ${qty} = ${nouvelleQuantite}).`,
                    id: ancien.id,
                    consolidated: true,
                    nouvelle_quantite: nouvelleQuantite,
                });
            }
        }

        // 🧱 Construction dynamique des colonnes selon les migrations appliquées
        //    (f_sysdoctor = cloisonnement cabinet, sterilization_date = stérilisation).
        const cols = ['date', 'f_sysimplant', 'batch_number', 'expiry_date'];
        const vals = ['CURDATE()', '?', '?', '?'];
        const params = [f_sysimplant, batch_number, expiry_date];
        if (featureFlags.stockSterilization) { cols.push('sterilization_date'); vals.push('?'); params.push(sterilisation); }
        if (featureFlags.stockByDoctor)      { cols.push('f_sysdoctor');        vals.push('?'); params.push(sysdoctor || null); }
        cols.push('quantity', 'comment', 'f_user_insert', 'datetime_insert');
        vals.push('?', '?', '?', 'NOW()');
        params.push(qty, comment || null, userId);

        const sql = `INSERT INTO implant_allx_stock (${cols.join(', ')}) VALUES (${vals.join(', ')})`;
        const [r] = await pool.query(sql, params);
        res.status(201).json({ message: "Lot enregistré.", id: r.insertId, consolidated: false });
    } catch (err) {
        console.error("Erreur add_stock :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// 🔔 Seuil critique personnalisé par référence (par cabinet) — demande client.
//    Stocké dans implant_doctor_stock.min_quantity (clé unique f_sysimplant + f_sysdoctor).
app.post('/api/biomateriaux/threshold', authenticateToken, requireActiveSubscription, async (req, res) => {
    const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
    if (syspatient) return res.status(403).json({ message: "Accès refusé." });
    // 👑 L'admin peut définir un seuil ; sans cabinet rattaché, il est stocké au niveau global (f_sysdoctor NULL).
    if (!sysdoctor && !estAdmin(req.user)) return res.status(400).json({ message: "Réservé aux praticiens." });
    const implantId = parseInt(req.body?.f_sysimplant, 10);
    const seuil = parseInt(req.body?.min_quantity, 10);
    if (!Number.isInteger(implantId)) return res.status(400).json({ message: "Implant invalide." });
    if (!Number.isInteger(seuil) || seuil < 0 || seuil > 100000) {
        return res.status(400).json({ message: "Seuil invalide (0 à 100000)." });
    }
    try {
        await pool.query(
            `INSERT INTO implant_doctor_stock (f_sysimplant, f_sysdoctor, min_quantity)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE min_quantity = VALUES(min_quantity)`,
            [implantId, sysdoctor || null, seuil]
        );
        res.json({ message: "Seuil critique mis à jour.", f_sysimplant: implantId, min_quantity: seuil });
    } catch (err) {
        console.error("Erreur seuil critique :", err);
        res.status(500).json({ message: "Erreur serveur." });
    }
});

// ✏️ Ajustement manuel du volume d'un lot de stock (demande client) — le praticien
//    corrige directement la quantité en stock d'un de ses lots (inventaire, casse, etc.).
app.put('/api/biomateriaux/stock/:id', authenticateToken, requireActiveSubscription,
    audit('update_stock', 'stock', req => req.params.id), async (req, res) => {
    const { id: userId, f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
    if (syspatient) return res.status(403).json({ message: "Accès refusé." });
    // 👑 L'admin (superutilisateur) peut ajuster N'IMPORTE quel lot, tous cabinets confondus.
    const admin = estAdmin(req.user);
    if (!sysdoctor && !admin) return res.status(400).json({ message: "Réservé aux praticiens." });
    const stockId = parseInt(req.params.id, 10);
    const qty = parseInt(req.body?.quantity, 10);
    if (!Number.isInteger(stockId)) return res.status(400).json({ message: "Lot invalide." });
    if (!Number.isInteger(qty) || qty < 0 || qty > 10000) {
        return res.status(400).json({ message: "Quantité invalide (0 à 10000)." });
    }
    try {
        // 🛡️ Cloisonnement cabinet : le docteur ne peut ajuster que ses propres lots.
        //    👑 L'admin n'est pas cloisonné : il édite le lot quel que soit le cabinet.
        const cloisonner = featureFlags.stockByDoctor && !admin;
        const whereDoctor = cloisonner ? 'AND f_sysdoctor = ?' : '';
        const params = cloisonner ? [stockId, sysdoctor] : [stockId];
        const [lot] = await pool.query(
            `SELECT id FROM implant_allx_stock WHERE id = ? ${whereDoctor} LIMIT 1`, params
        );
        if (lot.length === 0) return res.status(404).json({ message: "Lot introuvable dans votre stock." });
        await pool.query(
            'UPDATE implant_allx_stock SET quantity = ?, f_user_update = ?, datetime_update = NOW() WHERE id = ?',
            [qty, userId, stockId]
        );
        res.json({ message: "Stock mis à jour.", id: stockId, quantity: qty });
    } catch (err) {
        console.error("Erreur update_stock :", err);
        res.status(500).json({ message: "Erreur serveur." });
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
app.post('/api/admin/articles', authenticateToken, isAdmin, valider(schemas.article), async (req, res) => {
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
app.put('/api/admin/articles/:id', authenticateToken, isAdmin, valider(schemas.article), async (req, res) => {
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
app.post('/api/tickets', authenticateToken, valider(schemas.ticket), async (req, res) => {
    if (!featureFlags.ticketsTable) {
        return res.status(503).json({ message: "Migration tickets.sql non appliquée." });
    }
    const { type, subject, message, rating } = req.body;
    if (!subject || !message) {
        return res.status(400).json({ message: "Sujet et message requis." });
    }
    const validTypes = ['bug', 'question', 'avis', 'autre'];
    const ticketType = validTypes.includes(type) ? type : 'autre';
    // ⭐ Note 1-5 : uniquement pour un avis, et seulement si la colonne existe (migration appliquée).
    const note = parseInt(rating, 10);
    const noteValide = ticketType === 'avis' && Number.isInteger(note) && note >= 1 && note <= 5 ? note : null;

    try {
        const cols = ['f_user', 'type', 'subject', 'message'];
        const vals = ['?', '?', '?', '?'];
        const params = [req.user.id, ticketType, subject.slice(0, 200), message.slice(0, 5000)];
        if (featureFlags.ticketsRating) { cols.push('rating'); vals.push('?'); params.push(noteValide); }
        const [result] = await pool.query(
            `INSERT INTO tickets (${cols.join(', ')}) VALUES (${vals.join(', ')})`,
            params
        );
        // 📧 Notification de l'équipe support — destinataire explicite et configurable
        //    (SUPPORT_EMAIL), plus de zone d'ombre sur « qui reçoit quoi ».
        //    Envoi non bloquant : la demande est déjà enregistrée en base.
        const LIBELLE_TYPE = { bug: 'Bug signalé', question: 'Question', avis: 'Avis', autre: 'Autre demande' };
        envoyerEmail({
            to: SUPPORT_EMAIL,
            subject: `[MIP · ${LIBELLE_TYPE[ticketType]}] ${subject.slice(0, 120)}`,
            html: `
                <p><strong>${escapeHtml(LIBELLE_TYPE[ticketType])}</strong> — demande n°${result.insertId}</p>
                <p>De : ${escapeHtml(req.user.email || 'utilisateur inconnu')} (user #${req.user.id})</p>
                ${noteValide ? `<p>Note : ${noteValide}/5</p>` : ''}
                <p><strong>${escapeHtml(subject)}</strong></p>
                <p style="white-space:pre-wrap;">${escapeHtml(message.slice(0, 5000))}</p>
            `,
        }).then((envoye) => {
            if (!envoye) console.log(`📨 [SUPPORT] Demande #${result.insertId} (${ticketType}) de ${req.user.email} — email non envoyé, destinataire prévu : ${SUPPORT_EMAIL}`);
        }).catch(() => {});

        res.status(201).json({
            message: "Message envoyé. Notre équipe vous répondra rapidement.",
            id: result.insertId,
            notified_to: SUPPORT_EMAIL,      // le front peut afficher le destinataire
        });
    } catch (error) {
        console.error("Erreur création ticket :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// Mes tickets (utilisateur courant)
app.get('/api/tickets/me', authenticateToken, async (req, res) => {
    if (!featureFlags.ticketsTable) return res.json([]);
    try {
        const colRating = featureFlags.ticketsRating ? ', rating' : '';
        const [tickets] = await pool.query(
            `SELECT id, type, subject, message, status, admin_response, datetime_insert, datetime_update${colRating}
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
    const ticketId = parseInt(req.params.id, 10);
    if (!Number.isInteger(ticketId) || ticketId < 1) {
        return res.status(400).json({ message: "ID ticket invalide." });
    }
    const { status, admin_response } = req.body || {};
    const validStatuses = ['ouvert', 'en_cours', 'resolu', 'ferme'];
    if (status && !validStatuses.includes(status)) {
        return res.status(400).json({ message: "Statut invalide." });
    }
    if (admin_response !== undefined && typeof admin_response !== 'string') {
        return res.status(400).json({ message: "Réponse admin invalide." });
    }
    if (admin_response && admin_response.length > 5000) {
        return res.status(400).json({ message: "Réponse admin trop longue (max 5000 caractères)." });
    }

    try {
        // Les fragments SQL ci-dessous sont des constantes (hardcodés dans le code),
        // jamais issus du body utilisateur → pas d'injection possible. Les valeurs
        // dynamiques voyagent toujours via `params` et placeholders `?`.
        const updates = [];
        const params = [];
        if (status) { updates.push('status = ?'); params.push(status); }
        if (admin_response !== undefined) { updates.push('admin_response = ?'); params.push(admin_response); }
        updates.push('datetime_update = NOW()');
        params.push(ticketId);

        await pool.query(`UPDATE tickets SET ${updates.join(', ')} WHERE id = ?`, params);
        res.json({ message: "Ticket mis à jour." });
    } catch (error) {
        console.error("Erreur mise à jour ticket :", error);
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// 📊 Statistiques d'activité — poses d'implants par mois (12 derniers mois)
// 📇 ============================================================
//    ANNUAIRE DE CONTACTS — laboratoires de prothèse et partenaires
//    Cloisonnement : un praticien gère SES contacts (f_sysdoctor = le sien) et
//    consulte en plus l'annuaire commun publié par les admins (f_sysdoctor NULL).
//    🛡️ Un patient n'a aucun accès à l'annuaire du cabinet.
// ============================================================

// Portée de lecture selon le rôle (SQL paramétré, jamais de concaténation de valeurs).
function porteeContacts(user) {
    if (estAdmin(user)) return { where: '', params: [] };
    return { where: 'WHERE (f_sysdoctor = ? OR f_sysdoctor IS NULL)', params: [user.f_sysdoctor] };
}

app.get('/api/contacts', authenticateToken, async (req, res) => {
    if (!featureFlags.contactsTable) return res.json([]);
    if (req.user.f_syspatient) return res.status(403).json({ message: "Accès refusé." });
    try {
        const { where, params } = porteeContacts(req.user);
        const [rows] = await pool.query(
            `SELECT id, f_sysdoctor, type, first_name, last_name, company, email, phone, note,
                    datetime_insert, datetime_update
               FROM contacts ${where}
              ORDER BY company IS NULL, company ASC, last_name ASC, id DESC`,
            params
        );
        res.json(rows);
    } catch (err) {
        console.error('Erreur GET /api/contacts :', err);
        res.status(500).json({ message: "Impossible de charger l'annuaire." });
    }
});

app.post('/api/contacts', authenticateToken, audit('create_contact', 'contact'), valider(schemas.contact), async (req, res) => {
    if (!featureFlags.contactsTable) {
        return res.status(503).json({ message: "Annuaire indisponible (migration non appliquée)." });
    }
    if (req.user.f_syspatient) return res.status(403).json({ message: "Accès refusé." });
    const { type, first_name, last_name, company, email, phone, note } = req.body;
    try {
        const [r] = await pool.query(
            `INSERT INTO contacts
                (f_sysdoctor, type, first_name, last_name, company, email, phone, note,
                 datetime_insert, f_user_insert, datetime_update, f_user_update)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, NOW(), ?)`,
            [
                req.user.f_sysdoctor || null, type || 'laboratoire',
                first_name || null, last_name || null, company || null,
                email || null, phone || null, note || null,
                req.user.id, req.user.id,
            ]
        );
        req.auditTargetId = r.insertId;
        res.status(201).json({ message: "Contact enregistré.", id: r.insertId });
    } catch (err) {
        console.error('Erreur POST /api/contacts :', err);
        res.status(500).json({ message: "Impossible d'enregistrer le contact." });
    }
});

app.put('/api/contacts/:id', authenticateToken, audit('update_contact', 'contact', req => req.params.id), valider(schemas.contact), async (req, res) => {
    if (!featureFlags.contactsTable) {
        return res.status(503).json({ message: "Annuaire indisponible (migration non appliquée)." });
    }
    if (req.user.f_syspatient) return res.status(403).json({ message: "Accès refusé." });
    const { type, first_name, last_name, company, email, phone, note } = req.body;
    // 🛡️ Un praticien ne peut modifier que SES contacts ; l'admin n'est pas cloisonné.
    const cloisonner = !estAdmin(req.user);
    try {
        const [r] = await pool.query(
            `UPDATE contacts
                SET type = ?, first_name = ?, last_name = ?, company = ?, email = ?, phone = ?, note = ?,
                    datetime_update = NOW(), f_user_update = ?
              WHERE id = ?${cloisonner ? ' AND f_sysdoctor = ?' : ''}`,
            cloisonner
                ? [type || 'laboratoire', first_name || null, last_name || null, company || null, email || null, phone || null, note || null, req.user.id, req.params.id, req.user.f_sysdoctor]
                : [type || 'laboratoire', first_name || null, last_name || null, company || null, email || null, phone || null, note || null, req.user.id, req.params.id]
        );
        if (r.affectedRows === 0) return res.status(404).json({ message: "Contact introuvable." });
        res.json({ message: "Contact mis à jour." });
    } catch (err) {
        console.error('Erreur PUT /api/contacts :', err);
        res.status(500).json({ message: "Impossible de mettre à jour le contact." });
    }
});

app.delete('/api/contacts/:id', authenticateToken, audit('delete_contact', 'contact', req => req.params.id), async (req, res) => {
    if (!featureFlags.contactsTable) {
        return res.status(503).json({ message: "Annuaire indisponible (migration non appliquée)." });
    }
    if (req.user.f_syspatient) return res.status(403).json({ message: "Accès refusé." });
    const cloisonner = !estAdmin(req.user);
    try {
        const [r] = await pool.query(
            `DELETE FROM contacts WHERE id = ?${cloisonner ? ' AND f_sysdoctor = ?' : ''}`,
            cloisonner ? [req.params.id, req.user.f_sysdoctor] : [req.params.id]
        );
        if (r.affectedRows === 0) return res.status(404).json({ message: "Contact introuvable." });
        res.json({ message: "Contact supprimé." });
    } catch (err) {
        console.error('Erreur DELETE /api/contacts :', err);
        res.status(500).json({ message: "Impossible de supprimer le contact." });
    }
});

// 📧 ============================================================
//    ENVOI DU PASSEPORT IMPLANTAIRE PAR EMAIL
//    Le praticien (lié au patient), le patient lui-même ou l'admin peuvent
//    transmettre le lien sécurisé du passeport à une adresse (labo, patient…).
//    🧪 Sans SMTP, le lien est journalisé côté serveur et renvoyé dans la réponse
//       pour que l'envoi reste réalisable manuellement (jamais en prod publique).
// ============================================================
app.post('/api/patients/:id/passport/send', authenticateToken, audit('send_passport', 'patient', req => req.params.id), valider(schemas.passportSend), async (req, res) => {
    const patientId = parseInt(req.params.id, 10);
    if (!Number.isInteger(patientId)) return res.status(400).json({ message: "Identifiant patient invalide." });
    const { f_sysdoctor: sysdoctor, f_syspatient: syspatient } = req.user;
    const destinataire = String(req.body.email).trim();
    const motLibre = String(req.body.message || '').trim();

    try {
        // 🛡️ Contrôle d'accès identique à GET /api/patients/:id
        let rows;
        if (syspatient) {
            if (patientId !== syspatient) return res.status(403).json({ message: "Accès refusé." });
            [rows] = await pool.query('SELECT id, first_name, last_name FROM patients WHERE id = ?', [patientId]);
        } else if (sysdoctor) {
            [rows] = await pool.query(
                `SELECT p.id, p.first_name, p.last_name FROM patients p
                   JOIN patient_allx_doctor pad ON p.id = pad.f_syspatient
                  WHERE p.id = ? AND pad.f_sysdoctor = ?`,
                [patientId, sysdoctor]
            );
        } else {
            [rows] = await pool.query('SELECT id, first_name, last_name FROM patients WHERE id = ?', [patientId]);
        }
        if (!rows || rows.length === 0) return res.status(404).json({ message: "Patient non trouvé" });

        const p = rows[0];
        const lien = urlPasseport(patientId);
        const nomPatient = `${p.first_name || ''} ${p.last_name || ''}`.trim();

        const envoye = await envoyerEmail({
            to: destinataire,
            subject: `Passeport implantaire — ${nomPatient}`,
            html: `
                <p>Bonjour,</p>
                <p>Le passeport implantaire de <strong>${escapeHtml(nomPatient)}</strong> vous est transmis
                   via My Implant Passport.</p>
                ${motLibre ? `<p style="padding:10px 14px;background:#f4f6f5;border-radius:8px;">${escapeHtml(motLibre)}</p>` : ''}
                <p style="text-align:center;margin:24px 0;">
                    <a href="${escapeHtml(lien)}"
                       style="display:inline-block;padding:12px 24px;background:#2f6d59;color:#fff;
                              text-decoration:none;border-radius:8px;font-weight:600;">
                        Consulter le passeport
                    </a>
                </p>
                <p style="font-size:12px;color:#666;">Ou copiez-collez cette adresse : ${escapeHtml(lien)}</p>
                <p style="color:#888;font-size:12px;">Email automatique — merci de ne pas répondre.</p>
            `,
        });

        // 🧪 Repli hors production : le lien est journalisé pour rester exploitable sans SMTP.
        const reponse = { message: envoye ? "Passeport envoyé par email." : "Email indisponible — lien de repli fourni.", sent: envoye };
        if (!envoye) {
            console.log(`🔗 [PASSEPORT] Envoi email impossible (SMTP absent). Lien pour ${destinataire} : ${lien}`);
            if (!IS_PRODUCTION) reponse.fallback_link = lien;
        }
        return res.status(envoye ? 200 : 202).json(reponse);
    } catch (err) {
        console.error('Erreur envoi passeport :', err);
        return res.status(500).json({ message: "Impossible d'envoyer le passeport." });
    }
});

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
app.get('/api/scan/:code', authenticateToken, requireActiveSubscription, async (req, res) => {
    try {
        if (req.user.f_syspatient) {
            return res.status(403).json({ message: "Accès refusé." });
        }

        const code = (req.params.code || '').trim();
        if (!code) {
            return res.status(400).json({ message: "Code vide." });
        }

        // 🛡️ Cloisonnement stock par cabinet :
        //   - Catalogue (EAN14, reference) : toujours visible (catalogue global)
        //   - Stock (lot) : un docteur ne peut retrouver que SES propres lots
        //   - Admin : voit tout
        const { f_sysdoctor: sysdoctor } = req.user;
        const stockJoinCondition = (sysdoctor && featureFlags.stockByDoctor)
            ? `s.f_sysimplant = i.id AND s.f_sysdoctor = ?`
            : `s.f_sysimplant = i.id`;
        const stockJoinParams = (sysdoctor && featureFlags.stockByDoctor) ? [sysdoctor] : [];

        // Pour la recherche par lot : on doit s'assurer que le lot trouvé appartient
        // bien au docteur connecté (sinon il pourrait scanner un lot d'un autre cabinet).
        const lotCondition = (sysdoctor && featureFlags.stockByDoctor)
            ? `(s.batch_number = ? AND s.f_sysdoctor = ?)`
            : `s.batch_number = ?`;
        const lotConditionParams = (sysdoctor && featureFlags.stockByDoctor) ? [code, sysdoctor] : [code];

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
            LEFT JOIN implant_allx_stock s ON ${stockJoinCondition}
            WHERE i.EAN14 = ? OR i.reference = ? OR ${lotCondition}
        `;
        const params = [...stockJoinParams, code, code, ...lotConditionParams];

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
app.get('/api/tracabilite', authenticateToken, requireActiveSubscription, async (req, res) => {
    try {
        // 🔒 SÉCURISÉ : On lit l'identité depuis le vigile !
        const sysdoctor = req.user.f_sysdoctor;
        const syspatient = req.user.f_syspatient;

        // 🔑 pi.id requis côté frontend pour les actions Re-vérifier / Supprimer.
        // 📚 On retourne 2 sources unifiées :
        //    - kind='pose'     → patient_allx_implant (Fiche de Pose, OCR comparable)
        //    - kind='document' → patient_documents     (Carte Patient, Certificat de Lot, Autre)
        const poseVerif = featureFlags.docVerification ? 'pi.doc_verification' : 'NULL';

        // 🔧 COLLATE forcé : patient_allx_implant (utf8mb4_unicode_ci) et patient_documents
        //    (utf8mb4_0900_ai_ci) ont des collations différentes — sans cast, le UNION
        //    échoue avec ER_CANT_AGGREGATE_NCOLLATIONS.
        const COLL = 'COLLATE utf8mb4_unicode_ci';
        const sqlPoses = `
            SELECT 'pose' ${COLL} AS kind, pi.id,
                   CAST(NULL AS CHAR(100)) ${COLL} AS type_document,
                   p.first_name, p.last_name, pi.f_syspatient, pi.date_treatment,
                   pi.tooth_palmer_number, pi.batch_number, pi.expiry_date,
                   pi.b_failureswitch, pi.comment, pi.attached_doc_url,
                   ${poseVerif} AS doc_verification
            FROM patient_allx_implant pi
            JOIN patients p ON pi.f_syspatient = p.id
            ${syspatient ? 'WHERE pi.f_syspatient = ?' : sysdoctor ? 'WHERE pi.f_sysdoctor = ?' : ''}
        `;

        let sql;
        const params = [];
        if (sysdoctor || syspatient) params.push(syspatient || sysdoctor);

        if (featureFlags.patientDocuments) {
            const sqlDocs = `
                SELECT 'document' ${COLL} AS kind, pd.id,
                       CONVERT(pd.type_document USING utf8mb4) ${COLL} AS type_document,
                       p.first_name, p.last_name, pd.f_syspatient, pd.datetime_insert AS date_treatment,
                       CAST(NULL AS UNSIGNED) AS tooth_palmer_number,
                       CAST(NULL AS CHAR(50)) ${COLL} AS batch_number,
                       CAST(NULL AS DATE) AS expiry_date,
                       CAST(NULL AS SIGNED) AS b_failureswitch,
                       CONVERT(pd.comment USING utf8mb4) ${COLL} AS comment,
                       CONVERT(pd.attached_doc_url USING utf8mb4) ${COLL} AS attached_doc_url,
                       pd.doc_verification
                FROM patient_documents pd
                JOIN patients p ON pd.f_syspatient = p.id
                ${syspatient ? 'WHERE pd.f_syspatient = ?' : sysdoctor ? 'WHERE pd.f_sysdoctor = ?' : ''}
            `;
            sql = `(${sqlPoses}) UNION ALL (${sqlDocs}) ORDER BY date_treatment DESC`;
            if (sysdoctor || syspatient) params.push(syspatient || sysdoctor);
        } else {
            sql = `${sqlPoses} ORDER BY pi.date_treatment DESC`;
        }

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
app.put('/api/user/profile', authenticateToken, valider(schemas.profileUpdate), async (req, res) => {
    try {
        // 🔒 SÉCURISÉ : Identité lue depuis le token
        const { id, f_sysdoctor, f_syspatient } = req.user;
        const updates = req.body;  // déjà validé par Zod

        // username + email sont validés par Zod (formats + longueur), ici on update.
        if (updates.username || updates.email) {
            await pool.query(
                'UPDATE users SET username = COALESCE(?, username), email = COALESCE(?, email) WHERE id = ?',
                [updates.username || null, updates.email || null, id]
            );
        }

        if (updates.password && updates.password.trim() !== '') {
            // 🛡️ Vérifier l'ancien mot de passe avant de le changer (anti session-hijack)
            if (!updates.currentPassword) {
                return res.status(400).json({ message: "Mot de passe actuel requis pour le changer." });
            }
            const [rows] = await pool.query('SELECT password FROM users WHERE id = ?', [id]);
            if (rows.length === 0 || !(await bcrypt.compare(updates.currentPassword, rows[0].password))) {
                return res.status(403).json({ message: "Mot de passe actuel incorrect." });
            }
            const hashedPassword = await bcrypt.hash(updates.password, BCRYPT_ROUNDS);
            await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, id]);
        }

        if (f_sysdoctor && (updates.civility !== undefined || updates.medical_assoc_number !== undefined)) {
            await pool.query(
                'UPDATE doctors SET civility = COALESCE(?, civility), medical_assoc_number = COALESCE(?, medical_assoc_number) WHERE id = ?',
                [updates.civility ?? null, updates.medical_assoc_number ?? null, f_sysdoctor]
            );
        } else if (f_syspatient && (updates.first_name || updates.last_name || updates.phone !== undefined)) {
            await pool.query(
                'UPDATE patients SET first_name = COALESCE(?, first_name), last_name = COALESCE(?, last_name), phone = COALESCE(?, phone) WHERE id = ?',
                [updates.first_name || null, updates.last_name || null, updates.phone ?? null, f_syspatient]
            );
        }

        res.json({ message: "Profil mis à jour avec succès !" });
    } catch (error) {
        console.error("Erreur de mise à jour profil :", error);
        res.status(500).json({ message: "Erreur lors de la mise à jour" });
    }
});

// --- 1. RÉCUPÉRER UN PATIENT DÉTAILLÉ ---
app.get('/api/patients/:id', authenticateToken, requireActiveSubscription, audit('view_patient', 'patient', req => req.params.id), async (req, res) => {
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

        // 🛡️ Accès PAR ACTE : un praticien ne voit QUE les poses qu'il a réalisées
        //    (patient_allx_implant.f_sysdoctor = lui). Le patient voit tout son
        //    historique global ; l'admin voit tout. Le lien patient_allx_doctor ne
        //    donne accès qu'à l'IDENTITÉ du patient, jamais aux actes d'un confrère.
        // 🔬 Descriptif COMPLET de l'implant : on joint le catalogue (référence, marque,
        //    modèle/description, dimensions si migration présente, famille) + le praticien
        //    détenteur de l'acte (accès par acte) pour afficher les AUTORISATIONS octroyées.
        const extraSel = featureFlags.implantExtraFields
            ? ', i.marque, i.taille, i.diametre, i.longueur'
            : '';
        const selectImplants = `
            SELECT pai.*, i.reference, i.summary, i.EAN14, f.reference AS famille${extraSel},
                   TRIM(CONCAT(COALESCE(d.first_name, ''), ' ', COALESCE(d.last_name, ''))) AS praticien_acte
              FROM patient_allx_implant pai
              LEFT JOIN implants i        ON i.id = pai.f_sysimplant
              LEFT JOIN implant_family f  ON f.id = i.f_implantfamily
              LEFT JOIN doctors d         ON d.id = pai.f_sysdoctor
             WHERE pai.f_syspatient = ?`;
        let implants;
        if (sysdoctor) {
            [implants] = await pool.query(
                `${selectImplants} AND pai.f_sysdoctor = ? ORDER BY pai.date_treatment DESC`,
                [id, sysdoctor]
            );
        } else {
            [implants] = await pool.query(
                `${selectImplants} ORDER BY pai.date_treatment DESC`,
                [id]
            );
        }

        // 📄 Documents GÉNÉRAUX (hors pose) — stockés dans patient_documents. Ils doivent
        //    AUSSI remonter sur la fiche patient : sans ça, un document ajouté sans pose
        //    n'apparaissait NULLE PART (bug « documents ajoutés invisibles »).
        //    🔒 Cloisonnement identique aux actes : le praticien ne voit que ses propres
        //    dépôts (f_sysdoctor = lui) ; le patient et l'admin voient tout le dossier.
        let documents = [];
        if (featureFlags.patientDocuments) {
            if (sysdoctor) {
                [documents] = await pool.query(
                    'SELECT * FROM patient_documents WHERE f_syspatient = ? AND f_sysdoctor = ? ORDER BY datetime_insert DESC',
                    [id, sysdoctor]
                );
            } else {
                [documents] = await pool.query(
                    'SELECT * FROM patient_documents WHERE f_syspatient = ? ORDER BY datetime_insert DESC',
                    [id]
                );
            }
        }

        res.json({ ...patient[0], implants, documents });
    } catch (error) {
        res.status(500).json({ message: "Erreur serveur" });
    }
});

// MODIFIER UN PATIENT
app.put('/api/patients/:id', authenticateToken, requireActiveSubscription, audit('update_patient', 'patient', req => req.params.id), valider(schemas.patientUpdate), async (req, res) => {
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

        const civilityNum = data.civility ? parseInt(data.civility, 10) : 1;
        const dateBirth = data.date_birth && String(data.date_birth).trim() ? data.date_birth : null;

        // 🔒 Email immuable (demande client) : l'adresse renseignée à la création ne peut
        //    plus être modifiée. On l'exclut volontairement du UPDATE — toute valeur envoyée
        //    par le client est ignorée côté serveur (le front la grise aussi).
        const sql = `UPDATE patients SET
            first_name = ?, last_name = ?, civility = ?, phone = ?,
            address = ?, city = ?, zip_code = ?, gender = ?, date_birth = ?
            WHERE id = ?`;

        await pool.query(sql, [
            data.first_name, data.last_name, civilityNum, data.phone || null,
            data.address, data.city || null, data.zip_code || null, data.gender ?? null, dateBirth, id
        ]);
        res.json({ message: "Patient mis à jour" });
    } catch (error) {
        res.status(500).json({ message: "Erreur lors de la modification" });
    }
});

// SUPPRIMER UN PATIENT
app.delete('/api/patients/:id', authenticateToken, requireActiveSubscription, audit('delete_patient', 'patient', req => req.params.id), async (req, res) => {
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

        // 🧹 Suppression des dépendances AVANT le patient (sinon violation de clé
        //    étrangère). On nettoie poses, liens docteur, documents, invitations et
        //    le compte utilisateur du patient s'il a activé son espace.
        await pool.query('DELETE FROM patient_allx_implant WHERE f_syspatient = ?', [id]);
        await pool.query('DELETE FROM patient_allx_doctor WHERE f_syspatient = ?', [id]);
        if (featureFlags.patientDocuments) {
            await pool.query('DELETE FROM patient_documents WHERE f_syspatient = ?', [id]);
        }
        if (featureFlags.patientInvitations) {
            await pool.query('DELETE FROM patient_invitations WHERE f_syspatient = ?', [id]);
        }
        await pool.query('DELETE FROM users WHERE f_syspatient = ?', [id]);
        await pool.query('DELETE FROM patients WHERE id = ?', [id]);
        res.json({ message: "Patient supprimé avec succès" });
    } catch (error) {
        console.error("Erreur suppression patient :", error);
        res.status(500).json({ message: "Erreur lors de la suppression" });
    }
});

// ==========================================
// 📧 MOT DE PASSE OUBLIÉ
// ==========================================
app.post('/api/forgot-password', limiteurMotDePasse, valider(schemas.forgotPassword), async (req, res) => {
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
app.post('/api/reset-password', limiteurMotDePasse, valider(schemas.resetPassword), async (req, res) => {
    const { token, newPassword } = req.body;
    try {
        const decoded = jwt.verify(token, SECRET_KEY);
        const hashedPassword = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

        await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, decoded.id]);
        res.json({ message: "Mot de passe modifié avec succès !" });
    } catch (error) {
        res.status(400).json({ message: "Lien invalide ou expiré." });
    }
});

// 🍪 /api/logout : invalide la session côté serveur (efface le cookie)
app.post('/api/logout', (req, res) => {
    res.clearCookie('token', { ...COOKIE_OPTIONS, maxAge: 0 });
    res.json({ message: "Déconnecté." });
});

// 👤 /api/me : retourne l'utilisateur courant — utilisé par le frontend au démarrage
//    pour savoir si la session cookie est valide (remplace localStorage.token).
app.get('/api/me', authenticateToken, async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT id, username, email, f_sysdoctor, f_syspatient FROM users WHERE id = ?', [req.user.id]);
        if (rows.length === 0) return res.status(404).json({ message: "Utilisateur introuvable." });
        res.json(rows[0]);
    } catch (err) {
        console.error("Erreur /api/me :", err);
        res.status(500).json({ message: "Erreur serveur" });
    }
});


// 🏥 Healthcheck — utilisé par le load balancer / monitoring HDS.
//    Renvoie 200 si la DB répond, 503 sinon. Détails utiles pour le debug
//    (env, uptime, featureFlags actives) mais aucune info sensible (pas de creds, pas de versions précises).
app.get('/api/health', async (req, res) => {
    const start = Date.now();
    let dbOk = false;
    try {
        await pool.query('SELECT 1');
        dbOk = true;
    } catch (err) {
        console.error("/api/health : DB KO", err.code || err.message);
    }
    const payload = {
        status: dbOk ? 'ok' : 'degraded',
        env: IS_PRODUCTION ? 'production' : 'development',
        uptime_seconds: Math.round(process.uptime()),
        db: dbOk ? 'ok' : 'down',
        db_latency_ms: Date.now() - start,
        features: featureFlags,
        timestamp: new Date().toISOString(),
    };
    res.status(dbOk ? 200 : 503).json(payload);
});

// 🖥️ Serveur unifié : sert le frontend buildé (SPA) sur le même port que l'API.
//    Objectif : faire tourner toute la plateforme avec un seul process Node
//    (`node server.js`), sans serveur Vite séparé. Le bloc s'active dès que
//    frontend/dist existe (après `npm run build`). En développement pur (sans
//    build), il reste inactif et on utilise `npm run dev` (Vite + hot reload).
//    ⚠️ Doit être déclaré APRÈS toutes les routes /api et /uploads.
const cheminFrontend = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(cheminFrontend)) {
    app.use(express.static(cheminFrontend));
    // Fallback SPA : toute requête GET hors /api et /uploads renvoie index.html
    //    (le routing applicatif est géré côté React Router).
    app.use((req, res, next) => {
        if (req.method !== 'GET') return next();
        if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
        res.sendFile(path.join(cheminFrontend, 'index.html'));
    });
    console.log('🖥️  Frontend buildé servi depuis frontend/dist (serveur unifié)');
}

// 🛡️ Error handler global — masque les stack traces en prod, log côté serveur uniquement.
//    Attention : doit être déclaré APRÈS toutes les routes pour intercepter leurs erreurs.
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);

    // JSON malformé envoyé par le client
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ message: "JSON invalide." });
    }
    // Body trop gros
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ message: "Requête trop volumineuse." });
    }
    // CORS bloqué
    if (err.message && err.message.includes('CORS')) {
        return res.status(403).json({ message: "Origine non autorisée." });
    }
    // Multer : fichier trop gros
    if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ message: "Fichier trop volumineux (10 Mo maximum)." });
    }
    // Multer : type non autorisé (renvoyé par notre fileFilter)
    if (err.code === 'INVALID_FILE_TYPE') {
        return res.status(400).json({ message: err.message });
    }

    console.error("Erreur non capturée:", err);
    const message = IS_PRODUCTION ? "Erreur serveur." : (err.message || "Erreur serveur.");
    res.status(err.status || 500).json({ message });
});

app.listen(PORT, () => {
    console.log(`🚀 Serveur démarré sur le port ${PORT} (env: ${IS_PRODUCTION ? 'production' : 'développement'})`);
    if (fs.existsSync(cheminFrontend)) {
        console.log(`🌐 Plateforme accessible sur http://localhost:${PORT} (API + interface, serveur unifié)`);
    }
});

// 🛡️ Filets de sécurité au niveau process : une promesse rejetée non gérée ou une
//    exception non capturée ne doit jamais tuer le serveur silencieusement. On loggue
//    bruyamment pour la supervision HDS et on garde le process vivant (les erreurs
//    par requête sont déjà traitées par le gestionnaire d'erreurs Express ci-dessus).
process.on('unhandledRejection', (raison, promesse) => {
    console.error("⚠️  Rejet de promesse non géré :", raison);
});
process.on('uncaughtException', (err) => {
    console.error("⚠️  Exception non capturée :", err);
});