// 🔐 Helpers de validation utilisés sur le formulaire de mandat SEPA.
//    Côté frontend → feedback temps réel ; côté backend → même logique (les
//    règles doivent rester strictement équivalentes pour éviter les divergences).

/**
 * Valide un IBAN selon la norme ISO 13616 (mod 97 = 1 après réarrangement).
 * Retourne l'IBAN normalisé (majuscules, sans espaces) ou null si invalide.
 */
export function validerIBAN(brut) {
    const clean = String(brut || '').replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(clean)) return null;
    if (clean.length < 15 || clean.length > 34) return null;
    const rearranged = clean.slice(4) + clean.slice(0, 4);
    const digits = rearranged.split('').map(c => {
        if (/\d/.test(c)) return c;
        return (c.charCodeAt(0) - 55).toString();
    }).join('');
    let reste = 0;
    for (const d of digits) reste = (reste * 10 + parseInt(d, 10)) % 97;
    return reste === 1 ? clean : null;
}

/**
 * Valide un BIC (Business Identifier Code) — norme ISO 9362.
 * 8 ou 11 caractères : 6 lettres (banque + pays) + 2 alphanum (location)
 * + 3 alphanum optionnels (branche).
 */
export function validerBIC(brut) {
    if (!brut) return null;
    const clean = String(brut).replace(/\s/g, '').toUpperCase();
    if (/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(clean)) return clean;
    return null;
}

/**
 * Valide un nom de titulaire de compte : lettres, espaces, tirets, apostrophes,
 * accents et caractères français. PAS de chiffres ni de caractères spéciaux.
 * Longueur 2 à 120.
 */
export function validerTitulaire(brut) {
    const s = String(brut || '').trim();
    if (s.length < 2 || s.length > 120) return null;
    if (!/^[a-zA-ZÀ-ÖØ-öø-ÿ\s'\-.]+$/.test(s)) return null;
    return s.replace(/\s+/g, ' '); // normalise les espaces multiples
}

/**
 * Valide un code postal selon le pays.
 *   - France : exactement 5 chiffres
 *   - Suisse, Belgique, Luxembourg : 4 chiffres
 *   - Autres : 3 à 10 caractères alphanumériques
 */
export function validerCodePostal(brut, pays = 'France') {
    const s = String(brut || '').trim();
    const p = String(pays || '').toLowerCase();
    if (p.includes('france') || p === 'fr') {
        return /^\d{5}$/.test(s) ? s : null;
    }
    if (p.includes('suisse') || p === 'ch' || p.includes('belgique') || p === 'be' || p.includes('luxembourg') || p === 'lu') {
        return /^\d{4}$/.test(s) ? s : null;
    }
    return /^[A-Z0-9\s\-]{3,10}$/i.test(s) ? s.toUpperCase() : null;
}

/**
 * Valide une ville : lettres, espaces, tirets, apostrophes, accents.
 * Pas de chiffres. Longueur 1 à 80.
 */
export function validerVille(brut) {
    const s = String(brut || '').trim();
    if (s.length < 1 || s.length > 80) return null;
    if (!/^[a-zA-ZÀ-ÖØ-öø-ÿ\s'\-.]+$/.test(s)) return null;
    return s;
}

/**
 * Valide une adresse : alphanumérique + accents + ponctuation usuelle. Min 5 chars.
 */
export function validerAdresse(brut) {
    const s = String(brut || '').trim();
    if (s.length < 5 || s.length > 200) return null;
    if (!/^[a-zA-ZÀ-ÖØ-öø-ÿ0-9\s,'\-.°/]+$/.test(s)) return null;
    return s;
}
