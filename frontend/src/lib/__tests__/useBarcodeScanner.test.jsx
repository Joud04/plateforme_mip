import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useBarcodeScanner from '../useBarcodeScanner.js';

// Horloge contrôlée : on pilote performance.now() pour simuler
// le rythme scanner (rafale serrée) vs humain (gros écarts).
let horloge = 0;
beforeEach(() => {
    horloge = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => horloge);
});
afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
});

function frappe(key, { gap = 5, target = document } = {}) {
    horloge += gap;
    const evt = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(evt);
    return evt;
}

describe('useBarcodeScanner', () => {
    it('émet le code sur une rafale rapide terminée par Enter', () => {
        const onScan = vi.fn();
        renderHook(() => useBarcodeScanner(onScan));

        for (const c of 'ABC123') frappe(c, { gap: 5 });
        frappe('Enter', { gap: 5 });

        expect(onScan).toHaveBeenCalledTimes(1);
        expect(onScan).toHaveBeenCalledWith('ABC123');
    });

    it("n'émet pas si le code est trop court (< 4)", () => {
        const onScan = vi.fn();
        renderHook(() => useBarcodeScanner(onScan));

        for (const c of 'AB') frappe(c, { gap: 5 });
        frappe('Enter', { gap: 5 });

        expect(onScan).not.toHaveBeenCalled();
    });

    it('ignore la frappe humaine dans un champ texte', () => {
        const onScan = vi.fn();
        renderHook(() => useBarcodeScanner(onScan));

        const input = document.createElement('input');
        document.body.appendChild(input);

        // Cadence humaine (gap > 40ms) dans un input → ignoré
        for (const c of 'HELLO') frappe(c, { gap: 120, target: input });
        frappe('Enter', { gap: 120, target: input });

        expect(onScan).not.toHaveBeenCalled();
    });

    it('ne fait rien quand actif=false', () => {
        const onScan = vi.fn();
        renderHook(() => useBarcodeScanner(onScan, { actif: false }));

        for (const c of 'ABC123') frappe(c, { gap: 5 });
        frappe('Enter', { gap: 5 });

        expect(onScan).not.toHaveBeenCalled();
    });

    it('respecte un suffixe personnalisé', () => {
        const onScan = vi.fn();
        renderHook(() => useBarcodeScanner(onScan, { suffixe: 'Tab' }));

        for (const c of 'WXYZ99') frappe(c, { gap: 5 });
        frappe('Tab', { gap: 5 });

        expect(onScan).toHaveBeenCalledWith('WXYZ99');
    });
});
