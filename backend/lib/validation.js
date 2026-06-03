// 🔐 Validateurs purs (sans I/O) — réutilisables et testables unitairement.

// Valide un IBAN selon la norme ISO 13616 (contrôle mod 97 = 1 après réarrangement).
// Retourne l'IBAN nettoyé (majuscules, sans espaces) si valide, sinon null.
export function validerIBAN(brut) {
    const clean = String(brut || '').replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(clean)) return null;
    if (clean.length < 15 || clean.length > 34) return null;
    // Déplace les 4 premiers caractères à la fin, convertit lettres → chiffres (A=10).
    const rearranged = clean.slice(4) + clean.slice(0, 4);
    const digits = rearranged.split('').map(c => {
        if (/\d/.test(c)) return c;
        return (c.charCodeAt(0) - 55).toString(); // A=10, B=11, ..., Z=35
    }).join('');
    // mod 97 itératif pour éviter l'overflow sur un grand nombre.
    let reste = 0;
    for (const d of digits) reste = (reste * 10 + parseInt(d, 10)) % 97;
    return reste === 1 ? clean : null;
}

// Valide un BIC/SWIFT (ISO 9362, 8 ou 11 caractères). Retourne le BIC nettoyé
// (majuscules, sans espaces) si valide, sinon null. Une chaîne vide renvoie null :
// le BIC étant optionnel, c'est au caller de distinguer « absent » de « présent mais invalide ».
export function validerBIC(brut) {
    const clean = String(brut || '').replace(/\s/g, '').toUpperCase();
    if (!clean) return null;
    return /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(clean) ? clean : null;
}
