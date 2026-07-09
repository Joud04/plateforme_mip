import { describe, it, expect } from 'vitest';
import { parserQR, LIBELLES_CHAMPS } from '../qrPayload.js';

describe('parserQR — formats structurés', () => {
    it('parse du JSON et normalise les synonymes', () => {
        const r = parserQR('{"ref":"XYZ","lot":"L01","exp":"2027-12-31","ean":"03701045271024"}');
        expect(r.format).toBe('json');
        expect(r.champs).toMatchObject({
            reference: 'XYZ', lot: 'L01', peremption: '2027-12-31', ean14: '03701045271024',
        });
    });

    it('parse du JSON imbriqué (aplatissement)', () => {
        const r = parserQR('{"batch":{"number":"L42"},"product":"REF9"}');
        expect(r.format).toBe('json');
        expect(r.champs.lot).toBe('L42');
        expect(r.champs.reference).toBe('REF9');
    });

    it('parse une URL avec query params + complète la date YYYY-MM', () => {
        const r = parserQR('https://fournisseur.com/?ref=ABC&lot=L1&exp=2027-12');
        expect(r.format).toBe('url');
        expect(r.champs.reference).toBe('ABC');
        expect(r.champs.lot).toBe('L1');
        expect(r.champs.peremption).toBe('2027-12-31'); // fin de mois
    });

    it('reconnaît du GS1 via parenthèses', () => {
        const r = parserQR('(01)03701045271024(17)271231(10)L01234');
        expect(r.format).toBe('gs1');
        expect(r.champs.ean14).toBe('03701045271024');
        expect(r.champs.peremption).toBe('2027-12-31');
        expect(r.champs.lot).toBe('L01234');
    });

    it('parse du clé=valeur (séparateur ;)', () => {
        const r = parserQR('REF=XYZ;LOT=L01;EXP=2027-12-31');
        expect(r.format).toBe('keyvalue');
        expect(r.champs).toMatchObject({ reference: 'XYZ', lot: 'L01', peremption: '2027-12-31' });
    });

    it('parse du clé:valeur multi-lignes', () => {
        const r = parserQR('REF: XYZ\nLOT: L01\nEXP: 2027-12-31');
        expect(r.format).toBe('keyvalue');
        expect(r.champs.reference).toBe('XYZ');
        expect(r.champs.lot).toBe('L01');
    });
});

describe('parserQR — codes-barres 1D', () => {
    it('EAN14 (14 chiffres)', () => {
        const r = parserQR('03701045271024');
        expect(r.format).toBe('ean14');
        expect(r.champs.ean14).toBe('03701045271024');
    });
    it('EAN13 → padding en EAN14', () => {
        const r = parserQR('3701045271024');
        expect(r.format).toBe('ean13');
        expect(r.champs.ean14).toBe('03701045271024');
    });
    it('UPC-A (12 chiffres) → padding', () => {
        const r = parserQR('370104527102');
        expect(r.format).toBe('upc-a');
        expect(r.champs.ean14).toBe('00370104527102');
    });
    it('EAN8 (8 chiffres) → padding', () => {
        const r = parserQR('37010452');
        expect(r.format).toBe('ean8');
        expect(r.champs.ean14).toBe('00000037010452');
    });
});

describe('parserQR — cas limites', () => {
    it('chaîne vide → format vide', () => {
        expect(parserQR('').format).toBe('vide');
        expect(parserQR(null).format).toBe('vide');
    });
    it('texte libre non reconnu → format inconnu, champs vides', () => {
        const r = parserQR('Boite implant Nobel rose');
        expect(r.format).toBe('inconnu');
        expect(Object.keys(r.champs)).toHaveLength(0);
        expect(r.brut).toContain('Boite');
    });
    it('trim défensif des caractères de contrôle (CR initial)', () => {
        const r = parserQR('\r03701045271024');
        expect(r.format).toBe('ean14');
        expect(r.champs.ean14).toBe('03701045271024');
    });
    it('HIBC : reconnaît le préfixe + et extrait une référence', () => {
        const r = parserQR('+H123456789');
        expect(r.format).toBe('hibc');
        expect(r.champs.reference).toBeTruthy();
    });

    // 🛡️ Ticket "Scan Traçabilité" : le parser ne doit JAMAIS lever d'exception
    //    (JSON malformé, types inattendus) — il retombe proprement sur un format lisible.
    it('JSON malformé → ne jette pas, bascule sur un autre format ou inconnu', () => {
        expect(() => parserQR('{"ref":"XYZ", lot:}')).not.toThrow();
        const r = parserQR('{"ref":"XYZ", lot:}');
        expect(r).toHaveProperty('format');
        expect(r).toHaveProperty('champs');
        expect(r).toHaveProperty('brut');
    });
    it('entrées non-string (number/objet/undefined) → ne jettent pas', () => {
        expect(() => parserQR(42)).not.toThrow();
        expect(() => parserQR({})).not.toThrow();
        expect(() => parserQR(undefined)).not.toThrow();
        expect(parserQR(undefined).format).toBe('vide');
    });
    it('accolade ouvrante seule → pas de crash, format inconnu', () => {
        const r = parserQR('{');
        expect(r.format).toBe('inconnu');
    });
});

describe('LIBELLES_CHAMPS', () => {
    it('expose des libellés pour les champs canoniques', () => {
        expect(LIBELLES_CHAMPS.reference).toBe('Référence');
        expect(LIBELLES_CHAMPS.ean14).toMatch(/EAN14/);
        expect(LIBELLES_CHAMPS.lot).toBeTruthy();
    });
});
