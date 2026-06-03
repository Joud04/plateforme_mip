// 🧪 Tests UNITAIRES des validateurs purs (aucun serveur ni BDD requis).
//    Lancement : npm test  (ou : node --test tests/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validerIBAN, validerBIC } from '../lib/validation.js';

// --- validerIBAN ---

test('validerIBAN : IBAN FR valide (avec espaces) → nettoyé en majuscules', () => {
    assert.equal(validerIBAN('FR76 3000 6000 0112 3456 7890 189'), 'FR7630006000011234567890189');
});

test('validerIBAN : IBAN valide en minuscules → accepté', () => {
    assert.equal(validerIBAN('fr7630006000011234567890189'), 'FR7630006000011234567890189');
});

test('validerIBAN : IBAN allemand valide', () => {
    assert.equal(validerIBAN('DE89 3704 0044 0532 0130 00'), 'DE89370400440532013000');
});

test('validerIBAN : checksum mod97 faux → null', () => {
    assert.equal(validerIBAN('FR7630006000011234567890188'), null);
});

test('validerIBAN : trop court → null', () => {
    assert.equal(validerIBAN('FR76'), null);
});

test('validerIBAN : caractère invalide → null', () => {
    assert.equal(validerIBAN('FR76 3000 6000 0112 3456 7890 18@'), null);
});

test('validerIBAN : entrées vides → null', () => {
    assert.equal(validerIBAN(''), null);
    assert.equal(validerIBAN(null), null);
    assert.equal(validerIBAN(undefined), null);
});

// --- validerBIC ---

test('validerBIC : 8 caractères valide', () => {
    assert.equal(validerBIC('BNPAFRPP'), 'BNPAFRPP');
});

test('validerBIC : 11 caractères (espaces + minuscules) → nettoyé', () => {
    assert.equal(validerBIC('bnpa fr pp xxx'), 'BNPAFRPPXXX');
});

test('validerBIC : longueur invalide → null', () => {
    assert.equal(validerBIC('BNPA'), null);
});

test('validerBIC : code banque avec un chiffre (4 premiers doivent être des lettres) → null', () => {
    assert.equal(validerBIC('1NPAFRPP'), null);
});

test('validerBIC : entrée vide → null', () => {
    assert.equal(validerBIC(''), null);
    assert.equal(validerBIC(null), null);
});
