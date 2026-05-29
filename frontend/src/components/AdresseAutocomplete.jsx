import { useState, useEffect, useRef } from 'react';
import { Input } from './primitives';
import Icon from './Icon';

// 🗺️ Champ de saisie d'adresse avec auto-complétion via l'API officielle
//    française BAN (Base Adresse Nationale) — api-adresse.data.gouv.fr.
//    Gratuit, sans clé API, données validées par l'IGN. Idéal pour la France ;
//    pour les autres pays, l'utilisateur tape librement.
//
//    Props :
//      value          : valeur courante du champ adresse (string)
//      onChange       : (newValue) => void — appelé à chaque frappe
//      onAddressPick  : ({ address, zip, city }) => void — appelé quand l'utilisateur
//                       choisit une suggestion (permet d'auto-remplir CP/ville)
//      pays           : pays sélectionné (l'autocomplete s'active uniquement pour FR)
//      placeholder    : placeholder du champ
//      required       : booléen
//      style          : styles inline complémentaires
//      etat           : 'ok' | 'erreur' | null — pour le visuel de validation
export default function AdresseAutocomplete({
    value, onChange, onAddressPick, pays = 'France',
    placeholder = '12 rue de la Paix', required, etat,
}) {
    const [suggestions, setSuggestions] = useState([]);
    const [ouvert, setOuvert] = useState(false);
    const [chargement, setChargement] = useState(false);
    const [indexHover, setIndexHover] = useState(-1);
    const refTimer = useRef(null);
    const refContainer = useRef(null);

    // Active l'autocomplete uniquement pour la France (l'API BAN est française).
    const autocompleteActif = pays && (pays.toLowerCase().includes('france') || pays.toLowerCase() === 'fr');

    useEffect(() => {
        if (!autocompleteActif || !value || value.trim().length < 3) {
            setSuggestions([]);
            return;
        }
        if (refTimer.current) clearTimeout(refTimer.current);
        refTimer.current = setTimeout(async () => {
            setChargement(true);
            try {
                const url = `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(value)}&limit=5&autocomplete=1`;
                const res = await fetch(url);
                if (res.ok) {
                    const data = await res.json();
                    setSuggestions(data.features || []);
                    setOuvert(true);
                }
            } catch {
                // Échec silencieux : l'utilisateur peut toujours taper manuellement
            } finally {
                setChargement(false);
            }
        }, 300);
        return () => { if (refTimer.current) clearTimeout(refTimer.current); };
    }, [value, autocompleteActif]);

    // 🖱️ Ferme la dropdown si on clique en dehors
    useEffect(() => {
        const onClickExterieur = (e) => {
            if (refContainer.current && !refContainer.current.contains(e.target)) {
                setOuvert(false);
            }
        };
        document.addEventListener('mousedown', onClickExterieur);
        return () => document.removeEventListener('mousedown', onClickExterieur);
    }, []);

    const choisir = (feature) => {
        const props = feature.properties || {};
        // L'API BAN renvoie `name` = nom de la voie + numéro, `postcode`, `city`
        const adresse = props.name || feature.properties?.label || value;
        onChange(adresse);
        onAddressPick?.({
            address: adresse,
            zip: props.postcode || '',
            city: props.city || '',
        });
        setOuvert(false);
        setSuggestions([]);
        setIndexHover(-1);
    };

    const onKeyDown = (e) => {
        if (!ouvert || suggestions.length === 0) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setIndexHover((i) => Math.min(i + 1, suggestions.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIndexHover((i) => Math.max(i - 1, 0));
        } else if (e.key === 'Enter' && indexHover >= 0) {
            e.preventDefault();
            choisir(suggestions[indexHover]);
        } else if (e.key === 'Escape') {
            setOuvert(false);
        }
    };

    const borderCouleur = etat === 'ok' ? 'var(--accent)'
        : etat === 'erreur' ? 'var(--danger)'
        : 'var(--border-2)';

    return (
        <div ref={refContainer} style={{ position: 'relative' }}>
            <Input
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={onKeyDown}
                onFocus={() => suggestions.length > 0 && setOuvert(true)}
                placeholder={placeholder}
                required={required}
                maxLength={200}
                trailing={chargement ? <Icon name="search" size={13} /> : null}
                style={{ border: `1px solid ${borderCouleur}` }}
            />
            {ouvert && suggestions.length > 0 && (
                <div style={{
                    position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100,
                    marginTop: 4, background: 'var(--surface)',
                    border: '1px solid var(--border-2)', borderRadius: 8,
                    boxShadow: 'var(--shadow-2)', maxHeight: 240, overflowY: 'auto',
                }}>
                    {suggestions.map((f, i) => {
                        const p = f.properties || {};
                        return (
                            <button
                                key={f.properties.id || i}
                                type="button"
                                onClick={() => choisir(f)}
                                onMouseEnter={() => setIndexHover(i)}
                                style={{
                                    width: '100%', textAlign: 'left',
                                    padding: '10px 14px', border: 'none', background: indexHover === i ? 'var(--surface-3)' : 'transparent',
                                    cursor: 'pointer', fontSize: 13, color: 'var(--ink-1)',
                                    borderBottom: i === suggestions.length - 1 ? 'none' : '1px solid var(--border)',
                                    display: 'flex', alignItems: 'center', gap: 10,
                                }}
                            >
                                <Icon name="search" size={12} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 500, color: 'var(--ink-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {p.name || p.label}
                                    </div>
                                    <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 1 }}>
                                        {p.postcode} {p.city}{p.context ? ` · ${p.context.split(',').slice(-1)[0].trim()}` : ''}
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
