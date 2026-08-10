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
 *      - "lecture"     → bleu info "Lecture OCR" (doc général sans comparaison)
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

// 🧮 Compte ce qui a été saisi vs vraiment comparé. Crucial pour ne pas afficher
//    "Vérifié" en vert quand on a en réalité juste matché 1 champ sur les 3 saisis.
function counts(v) {
  const expected = Object.values(v.expected || {}).filter((x) => x).length;
  const matched  = Object.values(v.matches  || {}).filter((x) => x === true).length;
  const failed   = Object.values(v.matches  || {}).filter((x) => x === false).length;
  return { expected, matched, failed };
}

function toneFor(v) {
  const { expected, matched } = counts(v);
  // Vert seulement si TOUS les champs saisis ont été retrouvés et matchés
  if (v.status === 'ok') return 'accent';
  if (v.status === 'partial' && v.confidence === 1 && matched === expected && expected > 0) return 'accent';
  if (v.status === 'lecture') return 'info';
  if (v.status === 'partial') return 'warn';   // couvre aussi "1/3 matché, 2/3 introuvables"
  if (v.status === 'incoherent') return 'danger';
  return 'default';
}

function labelFor(v, compact) {
  const { expected, matched, failed } = counts(v);
  if (v.status === 'ok') return compact ? 'Vérifié' : `Vérifié (${matched}/${expected})`;
  // Cas "tous les comparables matchent" — on précise X/Y pour ne pas mentir
  if (v.status === 'partial' && v.confidence === 1) {
    if (matched === expected && expected > 0) return compact ? 'Vérifié' : `Vérifié (${matched}/${expected})`;
    return compact ? `Vérifié ${matched}/${expected}` : `Vérifié partiellement (${matched}/${expected} champs)`;
  }
  if (v.status === 'lecture') return compact ? 'Lecture OCR' : `Lecture OCR (${Math.round((v.confidence || 0) * 100)}%)`;
  if (v.status === 'partial') return compact ? `Partiel ${matched}/${expected}` : `Partiel (${matched}/${expected} matchés)`;
  if (v.status === 'incoherent') return compact ? `Incohérent ${failed}` : `Document incohérent (${failed} divergence${failed > 1 ? 's' : ''})`;

  // 🔬 Pour "non_lisible", on précise selon la méthode pour ne pas faire passer une image
  //    sans texte (radio, photo clinique) pour un échec OCR
  if (v.status === 'non_lisible') {
    const m = v.method || '';
    const hasText = !!(v.raw_text && v.raw_text.trim().length > 5);
    if (m === 'unsupported') return compact ? 'Format ignoré' : 'Format non supporté pour OCR';
    if (m === 'image_meta_only') return compact ? 'OCR indispo' : 'OCR non disponible (Tesseract absent)';
    if ((m === 'ocr_tesseract' || m === 'pdf_text') && !hasText) {
      return compact ? 'Sans texte' : 'Aucun texte détecté dans l\'image';
    }
    if ((m === 'ocr_tesseract' || m === 'pdf_text') && hasText) {
      return compact ? 'Texte non structuré' : 'Texte lu mais pas dans le format attendu';
    }
    return compact ? 'Non lisible' : 'Document non lisible';
  }

  return compact ? 'Non vérifié' : 'Vérification indisponible';
}

function iconFor(v) {
  const { expected, matched } = counts(v);
  if (v.status === 'ok') return 'check';
  if (v.status === 'partial' && v.confidence === 1 && matched === expected && expected > 0) return 'check';
  if (v.status === 'incoherent') return 'alert';
  if (v.status === 'lecture') return 'file';
  return null;
}

const FIELD_LABEL = {
  batch_number: 'N° de lot',
  expiry_date: 'Péremption',
  reference: 'Référence implant',
  tooth: 'Dent',
};

// 📖 Phrase d'explication du statut affiché — le badge seul était ambigu
//    (« non vérifié » était lu comme « document invalide » par les praticiens).
function explicationFor(v) {
  switch (v.status) {
    case 'ok':
      return "Les informations lues sur le document correspondent à la saisie. Aucune action requise.";
    case 'partial':
      return "Une partie seulement des informations a pu être relue automatiquement. Le document reste valide : vérifiez visuellement les champs non confirmés.";
    case 'lecture':
      return "Document lu par OCR sans comparaison possible (aucune pose associée). Il est bien enregistré et conservé.";
    case 'incoherent':
      return "⚠️ Une information lue sur le document diffère de la saisie. Contrôlez le lot et la péremption avant de valider l'acte.";
    case 'non_lisible':
      return "Le contenu n'a pas pu être lu (scan de faible qualité, photo floue ou document manuscrit). Le document est conservé tel quel — la lecture automatique n'a simplement pas abouti.";
    default:
      // status 'erreur' → badge « Non vérifié »
      return "Aucun contrôle automatique n'a pu être effectué (service d'analyse indisponible au moment du dépôt). Cela ne remet pas en cause la validité du document : il est archivé et opposable. Utilisez « Revérifier » pour relancer l'analyse.";
  }
}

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

      {/* 📖 Clarification du statut — « non vérifié » ne veut PAS dire « document refusé ».
             Demande client : lever l'ambiguïté sur ce que le badge signifie réellement. */}
      <div style={{ marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid var(--border)', fontSize: 11.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
        {explicationFor(v)}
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

      {/* 🔍 Texte brut OCR : utile pour comprendre pourquoi rien n'a été extrait */}
      {v.raw_text && v.raw_text.trim() && (
        <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 10.5, color: 'var(--ink-3)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Texte lu par l'OCR
          </div>
          <div className="mono" style={{
            fontSize: 10.5, color: 'var(--ink-2)', maxHeight: 80, overflowY: 'auto',
            background: 'var(--surface-2)', padding: '5px 7px', borderRadius: 4,
            whiteSpace: 'pre-wrap', wordBreak: 'break-word',
          }}>
            {v.raw_text.length >= 500 ? v.raw_text + '…' : v.raw_text}
          </div>
        </div>
      )}

      <div style={{ marginTop: 10, fontSize: 10, color: 'var(--ink-4)' }}>
        Confiance : {Math.round((v.confidence || 0) * 100)}% · Vérifié le {v.checked_at ? new Date(v.checked_at).toLocaleString('fr-FR') : '—'}
      </div>
    </div>
  );
}
