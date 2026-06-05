import { describe, it, expect } from 'vitest';
import {
    validerIBAN, validerBIC, validerTitulaire,
    validerCodePostal, validerVille, validerAdresse,
} from '../validators.js';

describe('validerIBAN', () => {
    it('accepte un IBAN allemand valide', () => {
        expect(validerIBAN('DE89370400440532013000')).toBe('DE89370400440532013000');
    });
    it('accepte un IBAN français valide', () => {
        expect(validerIBAN('FR1420041010050500013M02606')).toBe('FR1420041010050500013M02606');
    });
    it('nettoie les espaces et met en majuscules', () => {
        expect(validerIBAN('de89 3704 0044 0532 0130 00')).toBe('DE89370400440532013000');
    });
    it('rejette un checksum mod97 invalide', () => {
        expect(validerIBAN('DE89370400440532013001')).toBeNull();
    });
    it('rejette une chaîne trop courte', () => {
        expect(validerIBAN('FR761234')).toBeNull();
    });
    it('rejette un format invalide (pas 2 lettres au début)', () => {
        expect(validerIBAN('1289370400440532013000')).toBeNull();
    });
    it('rejette vide / null / undefined', () => {
        expect(validerIBAN('')).toBeNull();
        expect(validerIBAN(null)).toBeNull();
        expect(validerIBAN(undefined)).toBeNull();
    });
});

describe('validerBIC', () => {
    it('accepte un BIC 8 caractères', () => {
        expect(validerBIC('PCHQFRPP')).toBe('PCHQFRPP');
    });
    it('accepte un BIC 11 caractères (avec espaces/minuscules)', () => {
        expect(validerBIC('deutdeff 500')).toBe('DEUTDEFF500');
    });
    it('rejette une longueur invalide (9 ou 10)', () => {
        expect(validerBIC('PCHQFRPPX')).toBeNull();
        expect(validerBIC('PCHQFRPPXY')).toBeNull();
    });
    it('rejette un chiffre dans les 6 premiers caractères', () => {
        expect(validerBIC('1CHQFRPP')).toBeNull();
    });
    it('rejette vide', () => {
        expect(validerBIC('')).toBeNull();
        expect(validerBIC(null)).toBeNull();
    });
});

describe('validerTitulaire', () => {
    it('accepte un nom simple', () => {
        expect(validerTitulaire('Jean Dupont')).toBe('Jean Dupont');
    });
    it('accepte accents, tirets, apostrophes', () => {
        expect(validerTitulaire("Élodie d'Côté-Marie")).toBe("Élodie d'Côté-Marie");
    });
    it('normalise les espaces multiples', () => {
        expect(validerTitulaire('Jean   Dupont')).toBe('Jean Dupont');
    });
    it('rejette les chiffres', () => {
        expect(validerTitulaire('Jean123')).toBeNull();
    });
    it('rejette trop court (< 2) ou trop long (> 120)', () => {
        expect(validerTitulaire('X')).toBeNull();
        expect(validerTitulaire('A'.repeat(121))).toBeNull();
    });
});

describe('validerCodePostal', () => {
    it('France : 5 chiffres', () => {
        expect(validerCodePostal('75001', 'France')).toBe('75001');
        expect(validerCodePostal('750', 'France')).toBeNull();
    });
    it('France par défaut quand pays absent', () => {
        expect(validerCodePostal('69000')).toBe('69000');
    });
    it('Suisse/Belgique/Luxembourg : 4 chiffres', () => {
        expect(validerCodePostal('1000', 'Suisse')).toBe('1000');
        expect(validerCodePostal('1000', 'Belgique')).toBe('1000');
        expect(validerCodePostal('12345', 'Suisse')).toBeNull();
    });
    it('autres pays : alphanumérique 3-10, mis en majuscules', () => {
        expect(validerCodePostal('sw1a 1aa', 'Royaume-Uni')).toBe('SW1A 1AA');
        expect(validerCodePostal('ab', 'Royaume-Uni')).toBeNull();
    });
});

describe('validerVille', () => {
    it('accepte une ville avec tiret et accent', () => {
        expect(validerVille('Saint-Étienne')).toBe('Saint-Étienne');
    });
    it('rejette les chiffres', () => {
        expect(validerVille('Lyon2')).toBeNull();
    });
    it('rejette vide', () => {
        expect(validerVille('')).toBeNull();
    });
});

describe('validerAdresse', () => {
    it('accepte une adresse avec ponctuation usuelle', () => {
        expect(validerAdresse('12 Rue de la Paix, Bât. A')).toBe('12 Rue de la Paix, Bât. A');
    });
    it('rejette trop court (< 5)', () => {
        expect(validerAdresse('abc')).toBeNull();
    });
    it('rejette caractères interdits', () => {
        expect(validerAdresse('12 rue @#$ test')).toBeNull();
    });
});
