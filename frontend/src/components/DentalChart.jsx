import { useState } from 'react';

/**
 * 🦷 Schéma dentaire anatomique interactif — dents en SVG cliquables.
 *
 * Deux arcades (nomenclature FDI / française) rendues en formes de dents (paths SVG) :
 *   - Arcade supérieure (maxillaire) : 18→11 | 21→28  (crowns tournées vers le bas)
 *   - Arcade inférieure (mandibule)  : 48→41 | 31→38  (crowns tournées vers le haut)
 *
 * Une dent portant un implant actif est remplie d'un teal médical vif pour une
 * lecture instantanée. La valeur échangée reste le numéro FDI (entier), compatible
 * avec la colonne `tooth_palmer_number`.
 *
 * Props :
 *   - value       : numéro FDI sélectionné (string|number), '' si aucun.
 *   - onChange    : (fdiString) => void — clic d'une dent (mode saisie).
 *   - highlight   : liste de numéros FDI portant une procédure → dent remplie + lisible.
 *   - onToothClick: (fdiString) => void — clic (ouvre le tiroir des actes de la dent).
 */

// Dispositions vue praticien (droite du patient = gauche de l'écran).
const ARCADE_HAUT = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const ARCADE_BAS  = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

// Teal médical vif pour les dents porteuses d'un implant (lecture « au coup d'œil »).
const TEAL = '#14b8a6';
const TEAL_STROKE = '#0d9488';

// Silhouette de dent (couronne bombée + deux racines), viewBox 0 0 36 52, couronne en haut.
const TOOTH_PATH =
  'M18 3 C11 3 6 7 5 15 C4 21 6 26 8 32 C9 37 10 45 12 48 C13 50 15 50 15.6 47 ' +
  'C16.2 43 16.6 39 18 39 C19.4 39 19.8 43 20.4 47 C21 50 23 50 24 48 ' +
  'C26 45 27 37 28 32 C30 26 32 21 31 15 C30 7 25 3 18 3 Z';

// FDI -> libellé Palmer (numéro 1-8 + crochet de quadrant ouvert vers le milieu).
function fdiVersPalmer(fdi) {
  const n = parseInt(fdi, 10);
  if (!n) return '';
  const quadrant = Math.floor(n / 10);
  const unite = n % 10;
  switch (quadrant) {
    case 1: return `${unite}┘`; // quadrant supérieur droit  ┘
    case 2: return `└${unite}`; // quadrant supérieur gauche └
    case 3: return `┌${unite}`; // quadrant inférieur gauche ┌
    case 4: return `${unite}┐`; // quadrant inférieur droit  ┐
    default: return String(n);
  }
}

// Une dent SVG cliquable. `marque` = implant actif (remplissage teal), `flip` = arcade haute.
function Dent({ fdi, active, marque, notation, flip, onClick }) {
  const [hover, setHover] = useState(false);
  const label = notation === 'palmer' ? fdiVersPalmer(fdi) : String(fdi);

  const fill = marque ? TEAL : (hover ? 'var(--surface-3)' : 'var(--surface-2)');
  const stroke = active ? 'var(--ink-1)' : marque ? TEAL_STROKE : 'var(--border-2)';
  const strokeWidth = active ? 2.6 : 1.4;
  const labelColor = marque ? '#fff' : active ? 'var(--ink-1)' : 'var(--ink-3)';

  return (
    <button
      type="button"
      onClick={() => onClick(String(fdi))}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      title={`Dent ${fdi} (FDI) · ${fdiVersPalmer(fdi)} (Palmer)${marque ? ' · implant actif' : ''}`}
      aria-pressed={active}
      aria-label={`Dent ${fdi}${marque ? ', implant actif' : ''}`}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
        flex: '1 0 auto', minWidth: 30, padding: '4px 1px 2px',
        background: 'transparent', border: 'none', cursor: 'pointer',
        transform: active ? 'translateY(-2px)' : 'none',
        transition: 'transform .1s',
      }}
    >
      <svg
        width={30} height={40} viewBox="0 0 36 52"
        style={{ transform: flip ? 'scaleY(-1)' : 'none', overflow: 'visible', filter: marque ? 'drop-shadow(0 1px 2px rgba(20,184,166,.45))' : 'none' }}
        aria-hidden="true"
      >
        <path d={TOOTH_PATH} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      </svg>
      <span style={{ fontSize: notation === 'palmer' ? 11.5 : 10.5, fontWeight: active || marque ? 700 : 500, fontVariantNumeric: 'tabular-nums', color: labelColor, background: marque ? TEAL : 'transparent', borderRadius: 4, padding: marque ? '0 4px' : 0, lineHeight: 1.5 }}>
        {label}
      </span>
    </button>
  );
}

// Une arcade (16 dents) découpée par l'axe médian en deux quadrants.
function Arcade({ dents, selectionnee, marques, notation, flip, onClick }) {
  const rendre = (d) => (
    <Dent key={d} fdi={d} active={selectionnee === String(d)} marque={marques.has(String(d))} notation={notation} flip={flip} onClick={onClick} />
  );
  return (
    <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end' }}>
      <div style={{ display: 'flex', gap: 2, flex: 1 }}>{dents.slice(0, 8).map(rendre)}</div>
      <div style={{ width: 2, background: 'var(--border-2)', borderRadius: 2, alignSelf: 'stretch' }} />
      <div style={{ display: 'flex', gap: 2, flex: 1 }}>{dents.slice(8).map(rendre)}</div>
    </div>
  );
}

export default function DentalChart({ value, onChange, highlight = [], onToothClick }) {
  const [notation, setNotation] = useState('fdi'); // 'fdi' | 'palmer'
  const selectionnee = String(value || '');
  const marques = new Set((highlight || []).map(String));
  // Clic dent : renseigne le champ (saisie) et/ou remonte le tooth (lecture).
  const handleClick = (fdi) => { if (onChange) onChange(fdi); if (onToothClick) onToothClick(fdi); };

  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: 14, background: 'var(--surface)' }}>
      {/* En-tête : bascule de nomenclature + dent sélectionnée */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
          {selectionnee
            ? <>Dent sélectionnée : <strong style={{ color: 'var(--ink-1)' }}>{selectionnee}</strong> (FDI) · <strong style={{ color: 'var(--ink-1)' }}>{fdiVersPalmer(selectionnee)}</strong> (Palmer)</>
            : 'Cliquez une dent sur le schéma'}
        </div>
        <div style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
          {['fdi', 'palmer'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setNotation(n)}
              style={{
                padding: '4px 10px', fontSize: 11.5, fontWeight: 500, border: 'none', cursor: 'pointer',
                background: notation === n ? 'var(--accent)' : 'var(--surface-2)',
                color: notation === n ? '#fff' : 'var(--ink-2)',
              }}
            >
              {n === 'fdi' ? 'FDI' : 'Palmer'}
            </button>
          ))}
        </div>
      </div>

      {/* Le schéma scrolle horizontalement sur très petits écrans (pas de débordement page) */}
      <div className="table-scroll" style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 470, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontSize: 9.5, color: 'var(--ink-3)', textAlign: 'center', letterSpacing: '0.04em' }}>Maxillaire (haut)</div>
          <Arcade dents={ARCADE_HAUT} selectionnee={selectionnee} marques={marques} notation={notation} flip onClick={handleClick} />
          <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
          <Arcade dents={ARCADE_BAS} selectionnee={selectionnee} marques={marques} notation={notation} onClick={handleClick} />
          <div style={{ fontSize: 9.5, color: 'var(--ink-3)', textAlign: 'center', letterSpacing: '0.04em' }}>Mandibule (bas)</div>
        </div>
      </div>

      {/* Légende */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: 'var(--ink-3)', marginTop: 8 }}>
        <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: TEAL, border: `1px solid ${TEAL_STROKE}` }} />
        Dent porteuse d'un implant actif
      </div>
    </div>
  );
}
