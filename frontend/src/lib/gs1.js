// 📦 Parser GS1 pour codes Datamatrix / GS1-128 des boîtes d'implants.
//    Une étiquette UDI typique encode plusieurs champs via "Application Identifiers" (AI) :
//      (01)EAN14            → identifiant produit (14 chiffres)
//      (17)YYMMDD           → date de péremption
//      (10)<lot>            → numéro de lot (alphanumérique, longueur variable)
//      (21)<serial>         → numéro de série (optionnel)
//
//    Le séparateur entre champs de longueur variable est FNC1 (caractère ASCII 0x1D,
//    parfois transmis par le scanner sous forme du préfixe "]d2" en tête de chaîne).
//    Certains scanners n'envoient pas FNC1 du tout — le parser tolère cette absence
//    en s'appuyant sur les longueurs fixes connues.

const FNC1 = '';

// Longueurs fixes connues (la valeur après l'AI fait exactement N caractères).
// Pour les AI non listés ici, on suppose une longueur variable terminée par FNC1.
const AI_LONGUEUR_FIXE = {
    '00': 18, '01': 14, '02': 14, '03': 14, '04': 16,
    '11': 6,  '12': 6,  '13': 6,  '14': 6,  '15': 6,  '16': 6,  '17': 6,  '18': 6,  '19': 6,
    '20': 2,
    '31': 10, '32': 10, '33': 10, '34': 10, '35': 10, '36': 10,
    '41': 13,
};

/**
 * Tente de parser une chaîne au format GS1-128 / Datamatrix UDI.
 * Retourne `null` si la chaîne ne ressemble pas à du GS1 (ex : EAN seul, n° de lot tapé).
 *
 * Formats acceptés :
 *   - Format brut sans parenthèses :  0103701045271024173012011226010110260116-033/P
 *     (séparateur FNC1 invisible entre champs de longueur variable)
 *   - Format humain AVEC parenthèses : (01)03701045271024(17)301201(11)260101(10)260116-033/P
 *     (utilisé par beaucoup de douchettes en sortie "lisible")
 *
 * @param {string} brut - chaîne reçue du scanner
 * @returns {{ ean14?: string, lot?: string, peremption?: string, serial?: string, production?: string } | null}
 */
export function parserGS1(brut) {
    if (!brut || typeof brut !== 'string') return null;

    // 🔖 Préfixes "symbology identifier" que certains scanners ajoutent en tête :
    //    ]d2 = Datamatrix GS1, ]C1 = GS1-128, ]Q1/]Q3 = QR avec GS1, ]e0 = autre GS1.
    let chaine = brut.replace(/^\](?:d2|C1|Q[13]|e0)/i, '');

    // 🪶 Format HUMAIN (AVEC parenthèses) — fréquent avec les douchettes médicales en
    //    mode "lisible". Ex : "(01)037...(17)301201(10)L01". On le détecte au premier
    //    caractère et on convertit les parenthèses en séparateur FNC1 entre AI.
    if (chaine.startsWith('(')) {
        chaine = chaine
            .replace(/\((\d{2,4})\)/g, (_, ai) => FNC1 + ai)   // (AI) → ⟨FNC1⟩AI
            .replace(new RegExp(`^${FNC1}`), '');               // on retire le FNC1 initial
    }

    // Heuristique : pour être considéré GS1, il faut commencer par un AI à 2 chiffres.
    if (!/^\d{2}/.test(chaine)) return null;

    const champs = {};
    let i = 0;

    while (i < chaine.length) {
        const ai = chaine.slice(i, i + 2);
        if (!/^\d{2}$/.test(ai)) break;
        i += 2;

        const longueurFixe = AI_LONGUEUR_FIXE[ai];
        let valeur;
        if (longueurFixe) {
            valeur = chaine.slice(i, i + longueurFixe);
            i += longueurFixe;
        } else {
            // Longueur variable : jusqu'au prochain FNC1 ou fin de chaîne.
            const finFNC1 = chaine.indexOf(FNC1, i);
            if (finFNC1 === -1) {
                valeur = chaine.slice(i);
                i = chaine.length;
            } else {
                valeur = chaine.slice(i, finFNC1);
                i = finFNC1 + 1;
            }
        }

        // Saute un FNC1 résiduel après un champ de longueur fixe.
        if (chaine[i] === FNC1) i += 1;

        switch (ai) {
            case '01': champs.ean14 = valeur; break;
            case '10': champs.lot = valeur; break;
            case '11': champs.production = formaterDateGS1(valeur); break;   // 🆕 date de fabrication
            case '17': champs.peremption = formaterDateGS1(valeur); break;
            case '21': champs.serial = valeur; break;
            default: /* AI ignoré pour V1 */ break;
        }
    }

    // Pas de champ utile reconnu → pas du GS1 exploitable.
    if (!champs.ean14 && !champs.lot && !champs.peremption) return null;

    return champs;
}

// YYMMDD → YYYY-MM-DD (fenêtre 2000-2099, suffisant pour les péremptions médicales)
function formaterDateGS1(yymmdd) {
    if (!/^\d{6}$/.test(yymmdd)) return yymmdd;
    const annee = 2000 + parseInt(yymmdd.slice(0, 2), 10);
    const mois = yymmdd.slice(2, 4);
    let jour = yymmdd.slice(4, 6);
    // Spécificité GS1 : si le jour vaut "00", la péremption est en fin de mois.
    if (jour === '00') jour = '01';
    return `${annee}-${mois}-${jour}`;
}

/**
 * À partir d'un code scanné, choisit la meilleure clé de recherche pour /api/scan/:code.
 *   - GS1 reconnu avec lot   → lot   (plus précis, identifie la boîte)
 *   - GS1 reconnu sans lot   → ean14 (identifie le produit)
 *   - Non GS1                → code brut tel quel
 */
export function choisirCodeRecherche(brut) {
    const gs1 = parserGS1(brut);
    if (gs1?.lot) return { code: gs1.lot, gs1 };
    if (gs1?.ean14) return { code: gs1.ean14, gs1 };
    return { code: brut.trim(), gs1: null };
}
