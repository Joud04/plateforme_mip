import { useState } from 'react';
import Icon from './Icon';
import { Badge } from './primitives';

/**
 * 🐍 Badge de conformité d'un document de traçabilité.
 *    Lit le résultat de verify_document.py stocké en BDD (champ doc_verification).
 *
 *    statusMap :
 *      - "ok"          → vert "Vérifié"
 *      - "partial"     → vert "Vérifié" si confidence=1, sinon "Partiel"
 *      - "incoherent"  → rouge "Incohérent" + détails au survol
 *      - "non_lisible" → gris "Non lisible"
 *      - "erreur"      → gris "Non vérifié"
 *      - aucun verif   → ne rien afficher
 */
export function DocVerificationBadge({ verification, compact = false }) {
  const [open, setOpen] = useState(false);
  if (!verification) return null;

  // mysql2 retourne le JSON déjà parsé pour les colonnes JSON, mais sécurité
  const v = typeof verification === 'string' ? safeParse(verification) : verification;
  if (!v || !v.status) return null;

  const tone = toneFor(v);
  const label = labelFor(v, compact);
  const icon = iconFor(v);

  return (
    <span
      style={{ display: 'inline-flex', position: 'relative', cursor: 'help' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <Badge tone={tone} dot>
        {icon && <Icon name={icon} size={11} style={{ marginRight: 3 }} />}
        {label}
      </Badge>
      {open && <VerificationPopover verification={v} />}
    </span>
  );
}

function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }

function toneFor(v) {
  if (v.status === 'ok') return 'accent';
  if (v.status === 'partial' && v.confidence === 1) return 'accent';
  if (v.status === 'partial') return 'warn';
  if (v.status === 'incoherent') return 'danger';
  return 'default';
}

function labelFor(v, compact) {
  if (v.status === 'ok' || (v.status === 'partial' && v.confidence === 1)) return compact ? 'Vérifié' : 'Document vérifié';
  if (v.status === 'partial') return compact ? 'Partiel' : `Partiel (${Math.round((v.confidence || 0) * 100)}%)`;
  if (v.status === 'incoherent') return compact ? 'Incohérent' : 'Document incohérent';
  if (v.status === 'non_lisible') return compact ? 'Non lisible' : 'Document non lisible';
  return compact ? 'Non vérifié' : 'Vérification indisponible';
}

function iconFor(v) {
  if (v.status === 'ok' || (v.status === 'partial' && v.confidence === 1)) return 'check';
  if (v.status === 'incoherent') return 'alert';
  return null;
}

const FIELD_LABEL = {
  batch_number: 'N° de lot',
  expiry_date: 'Péremption',
  reference: 'Référence implant',
  tooth: 'Dent',
};

function VerificationPopover({ verification: v }) {
  const fields = ['batch_number', 'expiry_date', 'reference', 'tooth'];
  return (
    <div
      style={{
        position: 'absolute',
        top: '100%',
        right: 0,
        marginTop: 6,
        width: 320,
        background: 'var(--surface)',
        border: '1px solid var(--border-2)',
        borderRadius: 8,
        boxShadow: 'var(--shadow-pop)',
        padding: 14,
        zIndex: 100,
        fontSize: 12.5,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
        <div style={{ fontWeight: 600, color: 'var(--ink-1)' }}>Vérification automatique</div>
        <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-3)' }}>
          {v.method || '—'}
        </div>
      </div>

      {fields.map((f) => {
        const ext = v.extracted?.[f];
        const exp = v.expected?.[f];
        const m   = v.matches?.[f];
        if (!ext && !exp) return null;
        const matchColor = m === true ? 'var(--accent)' : m === false ? 'var(--danger)' : 'var(--ink-3)';
        const matchIcon  = m === true ? 'check' : m === false ? 'alert' : null;
        return (
          <div key={f} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 14px', gap: 8, alignItems: 'center', padding: '5px 0' }}>
            <div style={{ color: 'var(--ink-3)', fontSize: 11.5 }}>{FIELD_LABEL[f]}</div>
            <div style={{ minWidth: 0 }}>
              <div className="mono" style={{ fontSize: 11.5, color: matchColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {ext || <span style={{ color: 'var(--ink-4)' }}>non détecté</span>}
              </div>
              {m === false && exp && (
                <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-4)' }}>
                  saisi : {exp}
                </div>
              )}
            </div>
            <div style={{ color: matchColor }}>
              {matchIcon && <Icon name={matchIcon} size={11} />}
            </div>
          </div>
        );
      })}

      {v.warnings && v.warnings.length > 0 && (
        <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 11, color: 'var(--ink-3)' }}>
          {v.warnings.slice(0, 2).map((w, i) => <div key={i}>· {w}</div>)}
        </div>
      )}

      <div style={{ marginTop: 10, fontSize: 10, color: 'var(--ink-4)' }}>
        Confiance : {Math.round((v.confidence || 0) * 100)}% · Vérifié le {v.checked_at ? new Date(v.checked_at).toLocaleString('fr-FR') : '—'}
      </div>
    </div>
  );
}
