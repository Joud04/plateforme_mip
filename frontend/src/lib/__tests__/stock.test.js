import { describe, it, expect } from 'vitest';
import { calculerRetraitStock } from '../stock.js';

describe('calculerRetraitStock — retrait de lot', () => {
  it('décrémente le stock du nombre retiré', () => {
    const r = calculerRetraitStock(5, 2);
    expect(r).toEqual({ ok: true, nouvelle: 3, retire: 2 });
  });

  it('accepte une quantité passée en chaîne', () => {
    expect(calculerRetraitStock('10', '4')).toEqual({ ok: true, nouvelle: 6, retire: 4 });
  });

  it('plafonne le stock à 0 (retrait supérieur au disponible)', () => {
    const r = calculerRetraitStock(3, 10);
    expect(r.ok).toBe(true);
    expect(r.nouvelle).toBe(0);
    expect(r.retire).toBe(3); // on ne sort que ce qui existe
  });

  it('retrait exact → stock à 0', () => {
    expect(calculerRetraitStock(4, 4)).toEqual({ ok: true, nouvelle: 4 - 4, retire: 4 });
  });

  it('refuse une quantité nulle, négative ou non numérique', () => {
    expect(calculerRetraitStock(5, 0).ok).toBe(false);
    expect(calculerRetraitStock(5, -3).ok).toBe(false);
    expect(calculerRetraitStock(5, 'abc').ok).toBe(false);
    // en cas de refus, le stock est laissé intact
    expect(calculerRetraitStock(5, 0).nouvelle).toBe(5);
  });

  it('stock actuel absent/invalide traité comme 0', () => {
    expect(calculerRetraitStock(undefined, 2)).toEqual({ ok: true, nouvelle: 0, retire: 0 });
    expect(calculerRetraitStock(null, 1).nouvelle).toBe(0);
  });
});
