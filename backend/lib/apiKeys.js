// 🔑 Gestion des clés API machine-to-machine pour les intégrations partenaires (WeClever, etc.)
//
//    Format de la clé : `mip_<prefix>_<secret>`
//      - prefix : 8 caractères hex stockés en clair → permet de retrouver la clé en BDD
//                 sans révéler le secret
//      - secret : 32 caractères hex (128 bits d'entropie) → seul son hash SHA-256 est stocké
//
//    La clé brute n'est affichée qu'UNE seule fois à la création, jamais re-récupérable ensuite.

import crypto from 'crypto';

const PREFIX_LEN_BYTES = 4;   // 4 octets → 8 hex chars
const SECRET_LEN_BYTES = 16;  // 16 octets → 32 hex chars

/**
 * Génère une nouvelle clé API.
 * @returns {{ prefix: string, secret: string, full: string, hash: string }}
 */
export function genererApiKey() {
    const prefix = crypto.randomBytes(PREFIX_LEN_BYTES).toString('hex');
    const secret = crypto.randomBytes(SECRET_LEN_BYTES).toString('hex');
    const full = `mip_${prefix}_${secret}`;
    const hash = hashApiKey(secret);
    return { prefix, secret, full, hash };
}

/**
 * Hash un secret de clé API. Utilise SHA-256 directement : pas besoin de bcrypt
 * car le secret a déjà 128 bits d'entropie (résistant au brute-force).
 */
export function hashApiKey(secret) {
    return crypto.createHash('sha256').update(secret).digest('hex');
}

/**
 * Parse une clé API au format `mip_<prefix>_<secret>`.
 * @returns {{ prefix: string, secret: string } | null}
 */
export function parserApiKey(brut) {
    if (!brut || typeof brut !== 'string') return null;
    const m = brut.match(/^mip_([0-9a-f]{8})_([0-9a-f]{32})$/i);
    if (!m) return null;
    return { prefix: m[1].toLowerCase(), secret: m[2].toLowerCase() };
}

/**
 * Construit le middleware d'authentification API key. Injecté avec le pool MySQL.
 *
 * Sur succès, pose sur `req` :
 *   - req.partner = { f_sysdoctor, partner_name, label, scopes: string[], key_id }
 *
 * Sur échec : 401 (clé manquante / invalide), 403 (révoquée / expirée / scope manquant).
 *
 * @param {import('mysql2/promise').Pool} pool
 * @param {{ scope?: string }} options - scope requis (ex: 'patients:write')
 */
export function construireAuthApiKey(pool, options = {}) {
    const scopeRequis = options.scope || null;

    return async (req, res, next) => {
        const brut = req.headers['x-api-key'];
        if (!brut) {
            return res.status(401).json({ message: "Clé API manquante (header X-API-Key)." });
        }
        const parsed = parserApiKey(brut);
        if (!parsed) {
            return res.status(401).json({ message: "Format de clé API invalide." });
        }

        try {
            const [rows] = await pool.query(
                `SELECT id, key_hash, f_sysdoctor, partner_name, label, scopes, expires_at, revoked_at
                   FROM api_keys
                  WHERE key_prefix = ?
                  LIMIT 1`,
                [parsed.prefix]
            );
            if (rows.length === 0) {
                return res.status(401).json({ message: "Clé API inconnue." });
            }
            const cle = rows[0];

            // Vérification du hash en temps constant
            const hashFourni = hashApiKey(parsed.secret);
            const valide = crypto.timingSafeEqual(
                Buffer.from(cle.key_hash, 'hex'),
                Buffer.from(hashFourni, 'hex')
            );
            if (!valide) {
                return res.status(401).json({ message: "Clé API invalide." });
            }

            if (cle.revoked_at) {
                return res.status(403).json({ message: "Clé API révoquée." });
            }
            if (cle.expires_at && new Date(cle.expires_at) < new Date()) {
                return res.status(403).json({ message: "Clé API expirée." });
            }

            const scopes = (cle.scopes || '').split(',').map(s => s.trim()).filter(Boolean);
            if (scopeRequis && !scopes.includes(scopeRequis)) {
                return res.status(403).json({ message: `Scope manquant : ${scopeRequis}` });
            }

            // Met à jour last_used_at de manière non bloquante
            pool.query(`UPDATE api_keys SET last_used_at = NOW() WHERE id = ?`, [cle.id])
                .catch(err => console.error("⚠️ Maj last_used_at API key :", err.message));

            req.partner = {
                key_id: cle.id,
                f_sysdoctor: cle.f_sysdoctor,
                partner_name: cle.partner_name,
                label: cle.label,
                scopes,
            };
            next();
        } catch (err) {
            console.error("Erreur auth API key :", err);
            return res.status(500).json({ message: "Erreur serveur." });
        }
    };
}
