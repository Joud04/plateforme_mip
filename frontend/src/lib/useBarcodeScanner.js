import { useEffect, useRef } from 'react';

// ⌨️ Hook "wedge" pour scanner code-barres HID (Bluetooth ou USB) qui se comporte
//    comme un clavier — typiquement Netum NT-1228BL, Symbol, Honeywell, etc.
//
//    Heuristique de détection : un scanner émet des caractères BEAUCOUP plus vite
//    qu'un humain (≈ 5-15 ms entre frappes contre 80-300 ms pour la frappe humaine),
//    et termine systématiquement par un suffixe configurable (Enter par défaut).
//
//    Le hook écoute en capture sur `document`, accumule un buffer, puis émet le
//    code via `onScan` quand il détecte un Enter clôturant une rafale rapide.
//
//    Pour éviter de capturer de la frappe légitime, on ignore l'événement quand un
//    champ texte (input, textarea, contenteditable) a déjà le focus — sauf si le
//    rythme est clairement non humain (rafale serrée).

const INTERVALLE_MAX_MS = 40;       // > cette durée entre 2 touches = humain
const LONGUEUR_MIN = 4;             // moins que ça = trop court pour être un code utile
const TIMEOUT_RESET_MS = 200;       // pas de touche depuis X ms → on vide le buffer

export default function useBarcodeScanner(onScan, options = {}) {
    const {
        actif = true,
        suffixe = 'Enter',           // touche de fin de scan (par défaut Enter)
    } = options;

    const refBuffer = useRef('');
    const refDerniereFrappe = useRef(0);
    const refTimeoutReset = useRef(null);

    // Garde une référence à jour du callback sans relancer l'effet à chaque rendu.
    const refOnScan = useRef(onScan);
    useEffect(() => { refOnScan.current = onScan; }, [onScan]);

    useEffect(() => {
        if (!actif) return undefined;

        const reinitialiser = () => {
            refBuffer.current = '';
            refDerniereFrappe.current = 0;
            if (refTimeoutReset.current) {
                clearTimeout(refTimeoutReset.current);
                refTimeoutReset.current = null;
            }
        };

        const onKeyDown = (e) => {
            // 🛑 Ne pas intercepter quand l'utilisateur tape dans un autre champ texte.
            //    On laisse le navigateur traiter l'événement normalement.
            const cible = e.target;
            const dansChamp = cible && (
                cible.tagName === 'INPUT' ||
                cible.tagName === 'TEXTAREA' ||
                cible.tagName === 'SELECT' ||
                cible.isContentEditable
            );

            // Combinaisons système : on ignore
            if (e.ctrlKey || e.altKey || e.metaKey) return;

            const maintenant = performance.now();
            const intervalle = refDerniereFrappe.current === 0
                ? 0
                : maintenant - refDerniereFrappe.current;

            // Fin de rafale → un scanner termine par Enter (ou suffixe configuré).
            if (e.key === suffixe) {
                const code = refBuffer.current;
                reinitialiser();
                if (code.length >= LONGUEUR_MIN) {
                    // On ne consomme l'événement (preventDefault) que si on a vraiment
                    // détecté une rafale rapide — sinon c'est juste un Enter humain.
                    e.preventDefault();
                    e.stopPropagation();
                    refOnScan.current?.(code);
                }
                return;
            }

            // Caractère imprimable uniquement (lettres, chiffres, ponctuation simple)
            if (e.key.length !== 1) return;

            // Si on est dans un champ texte ET que la cadence est humaine, on n'intercepte pas.
            if (dansChamp && intervalle > INTERVALLE_MAX_MS) {
                reinitialiser();
                return;
            }

            // Cadence trop lente alors qu'on est en dehors d'un champ : nouveau scan potentiel
            if (intervalle > INTERVALLE_MAX_MS && refBuffer.current.length > 0) {
                refBuffer.current = '';
            }

            refBuffer.current += e.key;
            refDerniereFrappe.current = maintenant;

            // Sécurité : si on n'a plus rien depuis 200 ms, vide le buffer.
            if (refTimeoutReset.current) clearTimeout(refTimeoutReset.current);
            refTimeoutReset.current = setTimeout(reinitialiser, TIMEOUT_RESET_MS);
        };

        document.addEventListener('keydown', onKeyDown, true);
        return () => {
            document.removeEventListener('keydown', onKeyDown, true);
            reinitialiser();
        };
    }, [actif, suffixe]);
}
