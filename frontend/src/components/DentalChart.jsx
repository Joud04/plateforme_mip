import { useState } from 'react';

/**
 * 🦷 Schéma dentaire interactif — sélection de la dent par clic.
 *
 * Supporte deux nomenclatures :
 *   - FDI (Fédération Dentaire Internationale / nomenclature française) : 11-48.
 *   - Palmer (nomenclature américaine) : quadrant (┘ └ ┌ ┐) + numéro 1-8.
 *
 * La valeur stockée/échangée reste le numéro FDI (entier), compatible avec la
 * colonne `tooth_palmer_number` existante. Cliquer une dent renseigne le champ
 * automatiquement pour éviter toute confusion de saisie.
 *
 * Props :
 *   - value       : numéro FDI sélectionné (string|number), '' si aucun.
 *   - onChange    : (fdiString) => void, appelé au clic d'une dent (mode saisie).
 *   - highlight   : liste de numéros FDI portant déjà une procédure (implant/couronne),
 *                   surlignés + pastille (mode lecture sur la fiche patient).
 *   - onToothClick: (fdiString) => void, appelé au clic — pour afficher les actes du tooth.
 */

// Dispositions vue praticien (droite du patient = gauche de l'écran).
const ARCADE_HAUT = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const ARCADE_BAS  = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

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

// Une dent cliquable du schéma. `marque` = porte déjà une procédure (surlignage + pastille).
function Dent({ fdi, active, marque, notation, onClick }) {
  const label = notation === 'palmer' ? fdiVersPalmer(fdi) : String(fdi);
  const bgRepos = marque ? 'var(--accent-bg)' : 'var(--surface-2)';
  return (
    <button
      type="button"
      onClick={() => onClick(String(fdi))}
      title={`Dent ${fdi} (FDI) · ${fdiVersPalmer(fdi)} (Palmer)${marque ? ' · procédure enregistrée' : ''}`}
      aria-pressed={active}
      style={{
        position: 'relative',
        flex: '1 0 auto',
        minWidth: 26,
        padding: '7px 2px',
        fontSize: notation === 'palmer' ? 12 : 11,
        fontWeight: active || marque ? 700 : 500,
        fontVariantNumeric: 'tabular-nums',
        background: active ? 'var(--accent)' : bgRepos,
        color: active ? '#fff' : marque ? 'var(--accent)' : 'var(--ink-2)',
        border: '1px solid ' + (active ? 'var(--accent)' : marque ? 'var(--accent-border)' : 'var(--border)'),
        borderRadius: 6,
        cursor: 'pointer',
        transition: 'background .12s, color .12s, transform .08s',
      }}
      onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = 'var(--surface-3)'; }}
      onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = bgRepos; }}
    >
      {label}
      {marque && !active && (
        <span style={{ position: 'absolute', top: 3, right: 3, width: 5, height: 5, borderRadius: 999, background: 'var(--accent)' }} />
      )}
    </button>
  );
}

// Une arcade (16 dents) découpée par l'axe médian en deux quadrants.
function Arcade({ dents, selectionnee, marques, notation, onClick }) {
  const rendre = (d) => (
    <Dent key={d} fdi={d} active={selectionnee === String(d)} marque={marques.has(String(d))} notation={notation} onClick={onClick} />
  );
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      <div style={{ display: 'flex', gap: 3, flex: 1 }}>{dents.slice(0, 8).map(rendre)}</div>
      <div style={{ width: 2, background: 'var(--border-2)', borderRadius: 2, alignSelf: 'stretch' }} />
      <div style={{ display: 'flex', gap: 3, flex: 1 }}>{dents.slice(8).map(rendre)}</div>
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
    <div
      style={{
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
        padding: 14,
        background: 'var(--surface)',
      }}
    >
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
                padding: '4px 10px',
                fontSize: 11.5,
                fontWeight: 500,
                border: 'none',
                cursor: 'pointer',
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
        <div style={{ minWidth: 300, display: 'flex', flexDirection: 'column', gap: 5 }}>
          <Arcade dents={ARCADE_HAUT} selectionnee={selectionnee} marques={marques} notation={notation} onClick={handleClick} />
          <div style={{ height: 1, background: 'var(--border)', margin: '1px 0' }} />
          <Arcade dents={ARCADE_BAS} selectionnee={selectionnee} marques={marques} notation={notation} onClick={handleClick} />
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--ink-3)', marginTop: 6 }}>
        <span>Maxillaire (haut)</span>
        <span>Mandibule (bas)</span>
      </div>
    </div>
  );
}
