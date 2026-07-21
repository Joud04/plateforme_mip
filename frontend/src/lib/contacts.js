// 📇 Helpers purs de l'annuaire de contacts (laboratoires / partenaires).
//    Logique métier isolée de React → testable unitairement et réutilisable.
//    Les règles doivent rester alignées sur le schéma zod `contact` du backend.

export const TYPES_CONTACT = [
    { value: 'laboratoire', label: 'Laboratoire de prothèse' },
    { value: 'partenaire', label: 'Partenaire' },
    { value: 'fournisseur', label: 'Fournisseur' },
    { value: 'autre', label: 'Autre' },
];

const RE_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Valide une fiche contact avant envoi au backend.
 * Règle métier : il faut au moins un nom OU un cabinet/laboratoire — un contact
 * sans identité exploitable est inutilisable dans l'annuaire.
 * @returns {{ ok: boolean, erreurs: Record<string,string> }}
 */
export function validerContact(contact) {
    const c = contact || {};
    const erreurs = {};
    const nom = String(c.last_name || '').trim();
    const societe = String(c.company || '').trim();

    if (!nom && !societe) {
        erreurs.identite = "Renseignez au moins un nom ou un laboratoire / cabinet.";
    }
    const email = String(c.email || '').trim();
    if (email && !RE_EMAIL.test(email)) {
        erreurs.email = "Adresse email invalide.";
    }
    if (email.length > 120) erreurs.email = "Email : 120 caractères maximum.";
    const tel = String(c.phone || '').trim();
    if (tel && tel.replace(/[\s.\-()+]/g, '').length < 6) {
        erreurs.phone = "Numéro de téléphone trop court.";
    }
    if (nom.length > 60) erreurs.last_name = "Nom : 60 caractères maximum.";
    if (String(c.first_name || '').trim().length > 60) erreurs.first_name = "Prénom : 60 caractères maximum.";
    if (societe.length > 120) erreurs.company = "Cabinet / laboratoire : 120 caractères maximum.";

    return { ok: Object.keys(erreurs).length === 0, erreurs };
}

/**
 * Libellé principal affiché dans la liste : le laboratoire prime sur la personne,
 * car l'annuaire est d'abord un annuaire de structures.
 */
export function libelleContact(contact) {
    const c = contact || {};
    const societe = String(c.company || '').trim();
    const personne = `${String(c.first_name || '').trim()} ${String(c.last_name || '').trim()}`.trim();
    return societe || personne || 'Contact sans nom';
}

/** Ligne secondaire : la personne si le libellé principal est la structure. */
export function sousTitreContact(contact) {
    const c = contact || {};
    const societe = String(c.company || '').trim();
    const personne = `${String(c.first_name || '').trim()} ${String(c.last_name || '').trim()}`.trim();
    return societe && personne ? personne : '';
}

/** Filtre plein texte sur nom, prénom, société, email et téléphone. */
export function filtrerContacts(contacts, recherche) {
    const q = String(recherche || '').trim().toLowerCase();
    const liste = Array.isArray(contacts) ? contacts : [];
    if (!q) return liste;
    return liste.filter((c) =>
        ['first_name', 'last_name', 'company', 'email', 'phone', 'type']
            .some((k) => String(c?.[k] || '').toLowerCase().includes(q))
    );
}
