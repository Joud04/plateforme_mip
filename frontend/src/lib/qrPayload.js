// 📦 Parser tolérant pour le contenu d'un QR code scanné sur une boîte d'implant.
//    On ne connaît PAS à l'avance le format utilisé par les fournisseurs : selon les
//    fabricants, on peut tomber sur :
//      - du JSON               → {"ref":"XYZ","lot":"L01","exp":"2027-12-31","ean":"..."}
//      - une URL                → https://fournisseur.com/?ref=XYZ&lot=L01&exp=2027-12
//      - du GS1 Datamatrix     → (01)03701045123456(17)271231(10)L01234
//      - du HIBC                → +H17231/$$172712311DL01234       (norme ANSI HIBC.1)
//      - du clé=valeur          → REF=XYZ;LOT=L01;EXP=2027-12-31;EAN=...
//      - du texte multi-lignes  → "REF: XYZ\nLOT: L01\nEXP: 2027-12-31"
//      - un EAN14, EAN13 ou UPC seul (code-barres 1D classique)
//      - du texte libre        → on retourne tel quel (mode "créer manuellement")
//
//    Le parser essaye chaque format dans l'ordre et retourne TOUJOURS un objet
//    `{ format, champs, brut }` afin que l'UI puisse afficher les champs reconnus
//    + le texte brut pour traçabilité (et debug si rien ne match).

import { parserGS1 } from './gs1.js';

// 🔤 Synonymes acceptés pour chaque champ canonique. Tout est insensible à la casse.
//    Ajouter ici quand on découvre un nouveau format fournisseur.
const SYNONYMES = {
    reference: ['ref', 'reference', 'référence', 'product', 'product_ref', 'productref', 'code', 'item', 'sku', 'cat', 'catalog', 'catalogue'],
    ean14:     ['ean', 'ean14', 'gtin', 'gtin14', 'udi', 'udi_di', 'udi-di'],
    lot:       ['lot', 'batch', 'batch_number', 'batchnumber', 'lotnumber', 'lot_number', 'numlot'],
    peremption:['exp', 'expiry', 'expiration', 'peremption', 'péremption', 'use_by', 'useby', 'expdate', 'expiry_date', 'expirationdate'],
    production:['production', 'production_date', 'mfg_date', 'mfgdate', 'fabrication', 'date_fabrication', 'datemfg'],
    serial:    ['serial', 'sn', 'serial_number', 'serialnumber', 'numserie'],
    fournisseur:['supplier', 'fournisseur', 'vendor', 'manufacturer', 'mfg', 'fabricant', 'marque', 'brand'],
    description:['description', 'desc', 'name', 'nom', 'label', 'libelle', 'libellé'],
};

/**
 * Normalise un objet plat {clé: valeur} vers les noms canoniques attendus.
 * Les clés non reconnues sont conservées dans `extra` pour qu'on n'en perde rien.
 */
function normaliserChamps(objetBrut) {
    const champs = {};
    const extra = {};

    for (const [cleBrute, valeurBrute] of Object.entries(objetBrut)) {
        if (valeurBrute == null || valeurBrute === '') continue;
        const cle = String(cleBrute).toLowerCase().trim().replace(/[\s_-]+/g, '_');
        const valeur = String(valeurBrute).trim();

        let canonique = null;
        for (const [nom, alias] of Object.entries(SYNONYMES)) {
            if (alias.includes(cle)) { canonique = nom; break; }
        }

        if (canonique && !champs[canonique]) {
            champs[canonique] = valeur;
        } else if (!canonique) {
            extra[cleBrute] = valeur;
        }
    }

    // 📅 Normalise les dates de péremption au format ISO YYYY-MM-DD si possible.
    if (champs.peremption) champs.peremption = normaliserDate(champs.peremption);

    return { champs, extra };
}

/**
 * Tente de transformer une chaîne de date arbitraire en YYYY-MM-DD.
 * Tolère : YYYY-MM-DD, YYYY/MM/DD, DD/MM/YYYY, DD-MM-YYYY, YYMMDD, YYYY-MM (fin de mois).
 */
function normaliserDate(brut) {
    const s = brut.trim();
    let m;

    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if ((m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/))) {
        return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    }
    if ((m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/))) {
        return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    if ((m = s.match(/^(\d{4})-(\d{2})$/))) {
        // YYYY-MM → on met le dernier jour du mois
        const annee = parseInt(m[1], 10);
        const mois = parseInt(m[2], 10);
        const dernierJour = new Date(annee, mois, 0).getDate();
        return `${m[1]}-${m[2]}-${String(dernierJour).padStart(2, '0')}`;
    }
    if (/^\d{6}$/.test(s)) {
        // YYMMDD (GS1)
        const annee = 2000 + parseInt(s.slice(0, 2), 10);
        const mois = s.slice(2, 4);
        let jour = s.slice(4, 6);
        if (jour === '00') jour = '01';
        return `${annee}-${mois}-${jour}`;
    }
    return s;
}

/**
 * Essaye chaque format dans l'ordre. Retourne le PREMIER qui produit au moins un
 * champ exploitable (reference, ean14, lot ou peremption). Sinon retourne le
 * texte brut tel quel, sans champ reconnu.
 *
 * @param {string} contenuBrut - chaîne reçue de la douchette
 * @returns {{ format: string, champs: object, extra: object, brut: string }}
 */
export function parserQR(contenuBrut) {
    // 🧹 Trim défensif : espaces/contrôles standards + caractères parasites courants
    //    (le retour chariot \r initial est fréquent quand la douchette est en mode
    //    "CR+LF" terminator). On préserve FNC1 (0x1D) qui est crucial pour GS1.
    const brut = String(contenuBrut || '')
        .replace(/^[\s\x00-\x1C\x1E-\x1F\x7F]+|[\s\x00-\x1C\x1E-\x1F\x7F]+$/g, '');
    if (!brut) return { format: 'vide', champs: {}, extra: {}, brut: '' };

    // 1️⃣ Tentative JSON (le plus structuré, à privilégier).
    if (brut.startsWith('{') || brut.startsWith('[')) {
        try {
            const objet = JSON.parse(brut);
            const plat = aplatirObjet(objet);
            const { champs, extra } = normaliserChamps(plat);
            if (Object.keys(champs).length > 0) {
                return { format: 'json', champs, extra, brut };
            }
        } catch { /* pas du JSON valide, on continue */ }
    }

    // 2️⃣ Tentative URL — extrait query params et éventuellement le path.
    if (/^https?:\/\//i.test(brut)) {
        try {
            const url = new URL(brut);
            const params = {};
            url.searchParams.forEach((v, k) => { params[k] = v; });
            const { champs, extra } = normaliserChamps(params);
            if (Object.keys(champs).length > 0) {
                return { format: 'url', champs, extra: { ...extra, _url: brut }, brut };
            }
            // URL sans param utile → on garde l'URL comme info brute
            return { format: 'url', champs: {}, extra: { _url: brut }, brut };
        } catch { /* URL malformée, on continue */ }
    }

    // 3️⃣ Tentative GS1 (réutilise le parser existant — supporte parenthèses ou non).
    const gs1 = parserGS1(brut);
    if (gs1) {
        const champs = {};
        if (gs1.ean14) champs.ean14 = gs1.ean14;
        if (gs1.lot) champs.lot = gs1.lot;
        if (gs1.peremption) champs.peremption = gs1.peremption;
        if (gs1.serial) champs.serial = gs1.serial;
        if (gs1.production) champs.production = gs1.production;
        return { format: 'gs1', champs, extra: {}, brut };
    }

    // 4️⃣ Tentative HIBC (Health Industry Bar Code, ANSI HIBC.1).
    //    Format primary : +Labeler(4)Product(N)UoM(1)
    //    Format secondary : commence par $$ ou /$$, contient lot et péremption.
    //    On extrait le primary entier comme référence ; on essaye d'attraper lot et
    //    date dans le secondary mais c'est best-effort (norme complexe). Suffit pour
    //    que le docteur puisse créer l'implant et compléter à la main si besoin.
    if (/^\+[A-Z0-9]{5,}/.test(brut)) {
        const champs = parserHIBC(brut);
        if (Object.keys(champs).length > 0) {
            return { format: 'hibc', champs, extra: {}, brut };
        }
    }

    // 5️⃣ Tentative clé=valeur, séparée par ;, &, |, \n ou tab. Tolère aussi un
    //    espace après le séparateur (ex : "REF: XYZ\nLOT: ABC").
    if (/[=:]/.test(brut) && /[;\n&|\t]/.test(brut)) {
        const paires = brut.split(/[;\n&|\t]+/).filter(Boolean);
        const objet = {};
        for (const paire of paires) {
            const sep = paire.indexOf('=') !== -1 ? '=' : paire.indexOf(':') !== -1 ? ':' : null;
            if (!sep) continue;
            const i = paire.indexOf(sep);
            const k = paire.slice(0, i).trim();
            const v = paire.slice(i + 1).trim();
            if (k && v) objet[k] = v;
        }
        const { champs, extra } = normaliserChamps(objet);
        if (Object.keys(champs).length > 0) {
            return { format: 'keyvalue', champs, extra, brut };
        }
    }

    // 6️⃣ Fallback codes-barres 1D classiques (EAN14, EAN13, UPC-A, EAN8).
    //    Normalisation vers EAN14 (padding zéros à gauche) car la table `implants`
    //    a une colonne EAN14 unique.
    if (/^\d{14}$/.test(brut)) {
        return { format: 'ean14', champs: { ean14: brut }, extra: {}, brut };
    }
    if (/^\d{13}$/.test(brut)) {
        return { format: 'ean13', champs: { ean14: '0' + brut }, extra: { _original: brut }, brut };
    }
    if (/^\d{12}$/.test(brut)) {
        return { format: 'upc-a', champs: { ean14: '00' + brut }, extra: { _original: brut }, brut };
    }
    if (/^\d{8}$/.test(brut)) {
        return { format: 'ean8', champs: { ean14: '000000' + brut }, extra: { _original: brut }, brut };
    }

    // 7️⃣ Texte libre : aucun champ reconnu, on retourne le brut. Le docteur peut
    //    encore créer manuellement l'implant via le mode "Créer un nouvel implant".
    return { format: 'inconnu', champs: {}, extra: {}, brut };
}

/**
 * Parser HIBC minimaliste — extrait référence + lot + péremption quand possible.
 * Le format complet est complexe (HIBC.1 primary + HIBC.2 secondary + flags) ;
 * on couvre les cas les plus fréquents sans viser l'exhaustivité.
 */
function parserHIBC(brut) {
    const champs = {};

    // Sépare primary (avant /$$ ou $$ standalone) du secondary.
    const idxSecondary = brut.search(/\/\$\$|\$\$/);
    const primary = idxSecondary > 0 ? brut.slice(1, idxSecondary) : brut.slice(1);
    const secondary = idxSecondary > 0 ? brut.slice(idxSecondary).replace(/^\/?\$\$/, '') : '';

    // Primary : tout sauf le dernier caractère (UoM = Unit of Measure check digit) = référence.
    if (primary.length >= 4) {
        champs.reference = primary.length > 1 ? primary.slice(0, -1) : primary;
    }

    // Secondary best-effort. Marqueurs HIBC connus :
    //   $$14YYMMDD, $$17YYMMDD : date péremption (préfixes les plus fréquents)
    //   $$+XXXX                : serial (à la fin)
    //   Le lot suit ou précède la date sans marqueur fixe → on prend "ce qui reste"
    //   après extraction de la date et du serial.
    if (secondary) {
        let reste = secondary;

        // 1. Date péremption (préfixe 14 ou 17 + YYMMDD)
        let m = reste.match(/(?:^|[^0-9])(14|17)(\d{6})/);
        if (m) {
            champs.peremption = normaliserDate(m[2]);
            const debut = m.index + m[0].length - 8; // position du "14YYMMDD"
            reste = reste.slice(0, debut) + reste.slice(debut + 8);
        }

        // 2. Serial après "+" (à la fin)
        m = reste.match(/\+([A-Z0-9-]+)$/i);
        if (m) {
            champs.serial = m[1];
            reste = reste.slice(0, m.index);
        }

        // 3. Ce qui reste = lot. On retire les préfixes de quantité 8/10/5D si présents.
        reste = reste.replace(/^(?:8|10|5D)/, '').trim();
        if (reste) champs.lot = reste.slice(0, 30);
    }

    return champs;
}

/**
 * Aplatit un objet imbriqué en préfixant les clés enfants par le nom du parent.
 * Ex: { batch: { number: 'L01', expiry: '2027' } } → { batch_number: 'L01', batch_expiry: '2027' }
 *   Cette stratégie permet de retomber sur les synonymes canoniques (batch_number ∈ SYNONYMES.lot).
 *   On conserve AUSSI la clé enfant nue pour le cas où le parent n'a pas de sémantique
 *   (ex: { data: { ref: 'X' } } → { data_ref: 'X', ref: 'X' }).
 */
function aplatirObjet(obj, prefixe = '', profondeur = 0) {
    const plat = {};
    if (profondeur > 3 || obj == null || typeof obj !== 'object') return plat;
    for (const [k, v] of Object.entries(obj)) {
        if (v == null) continue;
        const cleComposee = prefixe ? `${prefixe}_${k}` : k;
        if (typeof v === 'object' && !Array.isArray(v)) {
            Object.assign(plat, aplatirObjet(v, cleComposee, profondeur + 1));
            // Variante sans préfixe : on tente aussi avec la clé enfant nue.
            Object.assign(plat, aplatirObjet(v, '', profondeur + 1));
        } else {
            plat[cleComposee] = Array.isArray(v) ? v.join(', ') : v;
            if (prefixe) plat[k] = Array.isArray(v) ? v.join(', ') : v;
        }
    }
    return plat;
}

/**
 * Étiquettes lisibles pour l'affichage UI (ordre = ordre d'affichage souhaité).
 */
export const LIBELLES_CHAMPS = {
    reference:   'Référence',
    ean14:       'EAN14 / GTIN',
    lot:         'N° de lot',
    peremption:  'Date de péremption',
    production:  'Date de fabrication',
    serial:      'N° de série',
    fournisseur: 'Fournisseur',
    description: 'Description',
};
