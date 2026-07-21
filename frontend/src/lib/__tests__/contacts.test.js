import { describe, it, expect } from 'vitest';
import { validerContact, libelleContact, sousTitreContact, filtrerContacts, TYPES_CONTACT } from '../contacts';

describe('validerContact', () => {
  it('accepte une fiche laboratoire complète', () => {
    const r = validerContact({
      type: 'laboratoire', first_name: 'Camille', last_name: 'Durand',
      company: 'Laboratoire Dental Pro', email: 'contact@dentalpro.fr', phone: '+33 1 23 45 67 89',
    });
    expect(r.ok).toBe(true);
    expect(r.erreurs).toEqual({});
  });

  it('accepte une fiche avec uniquement le laboratoire', () => {
    expect(validerContact({ company: 'Labo Céramique' }).ok).toBe(true);
  });

  it('accepte une fiche avec uniquement le nom de famille', () => {
    expect(validerContact({ last_name: 'Durand' }).ok).toBe(true);
  });

  it('refuse une fiche sans nom ni laboratoire', () => {
    const r = validerContact({ first_name: 'Camille', email: 'c@labo.fr' });
    expect(r.ok).toBe(false);
    expect(r.erreurs.identite).toMatch(/nom ou un laboratoire/i);
  });

  it('refuse un email malformé', () => {
    const r = validerContact({ company: 'Labo', email: 'pas-un-email' });
    expect(r.ok).toBe(false);
    expect(r.erreurs.email).toMatch(/invalide/i);
  });

  it('accepte un email vide (champ facultatif)', () => {
    expect(validerContact({ company: 'Labo', email: '' }).ok).toBe(true);
  });

  it('refuse un numéro de téléphone trop court', () => {
    const r = validerContact({ company: 'Labo', phone: '12 3' });
    expect(r.ok).toBe(false);
    expect(r.erreurs.phone).toMatch(/trop court/i);
  });

  it('accepte un téléphone formaté avec espaces et indicatif', () => {
    expect(validerContact({ company: 'Labo', phone: '+33 (0)1 84 80 00 00' }).ok).toBe(true);
  });

  it('refuse un nom de laboratoire au-delà de 120 caractères', () => {
    const r = validerContact({ company: 'L'.repeat(121) });
    expect(r.ok).toBe(false);
    expect(r.erreurs.company).toMatch(/120/);
  });

  it('ne jette jamais sur une entrée nulle ou vide', () => {
    expect(() => validerContact(null)).not.toThrow();
    expect(() => validerContact(undefined)).not.toThrow();
    expect(validerContact(null).ok).toBe(false);
  });
});

describe('libelleContact / sousTitreContact', () => {
  it('affiche le laboratoire en titre et la personne en sous-titre', () => {
    const c = { company: 'Dental Pro', first_name: 'Camille', last_name: 'Durand' };
    expect(libelleContact(c)).toBe('Dental Pro');
    expect(sousTitreContact(c)).toBe('Camille Durand');
  });

  it('bascule sur la personne quand il n’y a pas de laboratoire', () => {
    const c = { first_name: 'Camille', last_name: 'Durand' };
    expect(libelleContact(c)).toBe('Camille Durand');
    expect(sousTitreContact(c)).toBe('');
  });

  it('a un repli lisible sur une fiche vide', () => {
    expect(libelleContact({})).toBe('Contact sans nom');
    expect(libelleContact(null)).toBe('Contact sans nom');
  });
});

describe('filtrerContacts', () => {
  const liste = [
    { id: 1, company: 'Dental Pro', last_name: 'Durand', email: 'c@dentalpro.fr', phone: '0102030405', type: 'laboratoire' },
    { id: 2, company: 'Céram Plus', last_name: 'Martin', email: 'martin@ceram.fr', phone: '0605040302', type: 'partenaire' },
  ];

  it('retourne toute la liste sans recherche', () => {
    expect(filtrerContacts(liste, '')).toHaveLength(2);
    expect(filtrerContacts(liste, null)).toHaveLength(2);
  });

  it('filtre sur le nom de laboratoire (insensible à la casse)', () => {
    expect(filtrerContacts(liste, 'dental')).toEqual([liste[0]]);
  });

  it('filtre sur l’email et le téléphone', () => {
    expect(filtrerContacts(liste, 'martin@')).toEqual([liste[1]]);
    expect(filtrerContacts(liste, '0102')).toEqual([liste[0]]);
  });

  it('retourne un tableau vide sans correspondance', () => {
    expect(filtrerContacts(liste, 'zzz')).toEqual([]);
  });

  it('tolère une entrée non tableau', () => {
    expect(filtrerContacts(null, 'a')).toEqual([]);
    expect(filtrerContacts(undefined, '')).toEqual([]);
  });
});

describe('TYPES_CONTACT', () => {
  it('expose les types alignés sur le schéma backend', () => {
    expect(TYPES_CONTACT.map((t) => t.value)).toEqual(['laboratoire', 'partenaire', 'fournisseur', 'autre']);
  });
});
