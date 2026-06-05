import { describe, it, expect } from 'vitest';
import { parserGS1, choisirCodeRecherche } from '../gs1.js';

describe('parserGS1', () => {
    it('parse le format humain avec parenthèses', () => {
        const r = parserGS1('(01)03701045271024(17)301201(10)L01234');
        expect(r).toEqual({
            ean14: '03701045271024',
            peremption: '2030-12-01',
            lot: 'L01234',
        });
    });

    it('parse le format brut concaténé (longueurs fixes)', () => {
        // 01 (14) + 17 (6) — pas de lot variable (pas de FNC1 fiable en test)
        const r = parserGS1('010370104527102417301201');
        expect(r.ean14).toBe('03701045271024');
        expect(r.peremption).toBe('2030-12-01');
    });

    it('gère le jour "00" comme premier du mois', () => {
        const r = parserGS1('(17)301200');
        expect(r.peremption).toBe('2030-12-01');
    });

    it('extrait la date de production (AI 11)', () => {
        const r = parserGS1('(01)03701045271024(11)240115');
        expect(r.production).toBe('2024-01-15');
    });

    it('retire le préfixe symbology ]d2', () => {
        const r = parserGS1(']d2(01)03701045271024(10)ABC');
        expect(r.ean14).toBe('03701045271024');
        expect(r.lot).toBe('ABC');
    });

    it('retourne null pour une chaîne non-GS1', () => {
        expect(parserGS1('REF-ABC-123')).toBeNull();
        expect(parserGS1('')).toBeNull();
        expect(parserGS1(null)).toBeNull();
    });

    it('retourne null si aucun champ utile (AI inconnus seulement)', () => {
        // AI 12 (longueur fixe 6) non mappé → aucun ean14/lot/peremption
        expect(parserGS1('12345678')).toBeNull();
    });
});

describe('choisirCodeRecherche', () => {
    it('préfère le lot quand présent', () => {
        const r = choisirCodeRecherche('(01)03701045271024(10)LOT99');
        expect(r.code).toBe('LOT99');
        expect(r.gs1).not.toBeNull();
    });
    it('tombe sur ean14 si pas de lot', () => {
        const r = choisirCodeRecherche('(01)03701045271024');
        expect(r.code).toBe('03701045271024');
    });
    it('retourne le code brut si non-GS1', () => {
        const r = choisirCodeRecherche('  ABC123  ');
        expect(r.code).toBe('ABC123');
        expect(r.gs1).toBeNull();
    });
});
