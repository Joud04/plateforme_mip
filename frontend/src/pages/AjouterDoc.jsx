import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, useToast } from '../components/primitives';
import { DocVerificationBadge } from '../components/DocVerification';
import DentalChart from '../components/DentalChart';
import { API_URL } from '../lib/api';

// 📄 Liste canonique et harmonisée des types de documents (demande client : « revoir /
//    nettoyer la liste »). ⚠️ « Fiche de Pose » DOIT rester exact : le backend le traite
//    spécifiquement (création d'acte + décrément de stock).
const TYPES_DOCUMENT = [
  'Fiche de Pose',
  'Radiographie (panoramique / rétro-alvéolaire)',
  'Certificat de conformité / lot',
  'Compte-rendu opératoire',
  "Carte d'implant patient",
  'Autre document médical',
];

export default function AjouterDocuments({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [searchParams] = useSearchParams();
  // 🔗 Contexte patient : si on arrive depuis une fiche patient (?patient=ID), le
  //    dossier est pré-sélectionné et verrouillé (pas de re-sélection manuelle).
  const patientParam = searchParams.get('patient') || '';
  const [patients, setPatients] = useState([]);
  const [implants, setImplants] = useState([]);
  // 🏭 Fabricants (marques) répertoriés + à venir → alimente la saisie assistée du champ Marque.
  const [manufacturers, setManufacturers] = useState([]);
  // 🔒 Modal de double validation (immutabilité des documents).
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formData, setFormData] = useState({
    id_patient: patientParam,
    type_document: 'Certificat de conformité / lot',
    // Champs de la pose à créer
    f_sysimplant: '',
    marque: '',
    batch_number: '',
    expiry_date: '',
    tooth_palmer_number: '',
    date_treatment: new Date().toISOString().slice(0, 10),
    commentaire: '',
  });
  const [fichier, setFichier] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [verification, setVerification] = useState(null);

  // 🔍 Combobox implant : recherche + dropdown filtré
  const [implantQuery, setImplantQuery] = useState('');
  const [implantOpen, setImplantOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const comboRef = useRef(null);

  useEffect(() => {
    const charger = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };
        // 3 sources :
        //   - patients du docteur
        //   - son stock (pour pré-remplir lot/péremption lors d'une pose)
        //   - catalogue complet (pour permettre de saisir une pose même sans stock reçu)
        const [resP, resStock, resCat, resMan] = await Promise.all([
          fetch(`${API_URL}/api/patients`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/biomateriaux`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/implants/catalog`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/manufacturers`, { credentials: 'include', headers }),
        ]);
        if (resP.ok) setPatients(await resP.json());
        // 🏭 Marques : répertoriées (base) + à venir (curées) → saisie assistée du champ Marque.
        if (resMan.ok) {
          const m = await resMan.json();
          setManufacturers([...(m.indexed || []), ...(m.upcoming || [])]);
        }

        const stock = resStock.ok ? await resStock.json() : [];
        const cat   = resCat.ok   ? await resCat.json()   : [];
        // Merge : pour chaque implant du catalogue, on ajoute le premier lot du stock
        // s'il existe chez ce docteur. Permet la saisie de pose même sans stock reçu.
        const stockByImplantId = new Map();
        for (const s of stock) {
          if (s.implant_id && !stockByImplantId.has(s.implant_id)) {
            stockByImplantId.set(s.implant_id, s);
          }
        }
        const fusion = cat.map((c) => {
          const lot = stockByImplantId.get(c.id);
          return {
            implant_id: c.id,
            reference_implant: c.reference,
            description: c.summary,
            marque: c.marque || '',
            EAN14: c.EAN14,
            famille: c.famille,
            lot: lot?.lot || null,
            peremption: lot?.peremption || null,
          };
        });
        setImplants(fusion);
      } catch (err) {
        console.error('Erreur chargement initial', err);
      }
    };
    charger();
  }, []);

  // 🔗 Pré-sélection d'un implant depuis le module Traçabilité (?implant=ID) :
  //    on bascule en "Fiche de Pose" et on pré-remplit lot/péremption depuis le stock.
  useEffect(() => {
    const impParam = searchParams.get('implant');
    if (!impParam || implants.length === 0) return;
    const imp = implants.find((m) => String(m.implant_id) === String(impParam));
    if (!imp) return;
    setFormData((prev) => ({
      ...prev,
      type_document: 'Fiche de Pose',
      f_sysimplant: String(imp.implant_id),
      marque: imp.marque || prev.marque,
      batch_number: imp.lot || prev.batch_number,
      expiry_date: imp.peremption ? String(imp.peremption).slice(0, 10) : prev.expiry_date,
    }));
    setImplantQuery(`${imp.reference_implant} · ${(imp.description || '').slice(0, 40)}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [implants]);

  // 🪄 Quand on choisit un implant, pré-remplir n° de lot et date de péremption depuis le stock (si dispo).
  const onImplantChange = (id) => {
    const imp = implants.find((m) => String(m.implant_id) === String(id));
    setFormData((prev) => ({
      ...prev,
      f_sysimplant: id,
      marque: imp?.marque || prev.marque,
      batch_number: imp?.lot || prev.batch_number,
      expiry_date: imp?.peremption ? String(imp.peremption).slice(0, 10) : prev.expiry_date,
    }));
    setImplantQuery(imp ? `${imp.reference_implant} · ${(imp.description || '').slice(0, 40)}` : '');
    setImplantOpen(false);
  };

  // 🔍 Filtrage local des implants — match sur référence, description, EAN14, famille
  const implantsFiltres = useMemo(() => {
    const q = implantQuery.trim().toLowerCase();
    if (!q) return implants.slice(0, 60);
    return implants
      .filter((m) => {
        const hay = [m.reference_implant, m.description, m.EAN14, m.famille].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 60);
  }, [implantQuery, implants]);

  // Ferme le dropdown si on clique en dehors du combobox
  useEffect(() => {
    const onClickOutside = (e) => {
      if (comboRef.current && !comboRef.current.contains(e.target)) setImplantOpen(false);
    };
    if (implantOpen) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [implantOpen]);

  // 📄 Type "Fiche de Pose" = nouvelle pose d'implant à enregistrer (champs requis).
  //    Autres types = document général attaché au dossier patient (champs implant masqués).
  const requiertChampsImplant = formData.type_document === 'Fiche de Pose';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.id_patient) {
      push('Veuillez sélectionner un patient', { tone: 'warn' });
      return;
    }
    if (requiertChampsImplant) {
      if (!formData.f_sysimplant || !formData.marque || !formData.batch_number || !formData.expiry_date || !formData.tooth_palmer_number || !formData.date_treatment) {
        push("Marque, implant, lot, péremption, dent et date sont requis pour une Fiche de Pose", { tone: 'warn' });
        return;
      }
      // 📎 Le document n'est PLUS obligatoire pour valider une pose (demande client).
    } else if (!fichier) {
      // Document général : le fichier reste obligatoire.
      push('Veuillez sélectionner un fichier', { tone: 'warn' });
      return;
    }
    // 🔒 Double validation : l'enregistrement est définitif (document immuable).
    setConfirmOpen(true);
  };

  const envoyerDocument = async () => {
    setConfirmOpen(false);
    setIsUploading(true);

    const data = new FormData();
    if (fichier) data.append('fichier', fichier);   // 📎 optionnel pour une Fiche de Pose
    data.append('id_patient', formData.id_patient);
    data.append('type_document', formData.type_document);
    if (requiertChampsImplant) {
      data.append('f_sysimplant', formData.f_sysimplant);
      data.append('batch_number', formData.batch_number);
      data.append('expiry_date', formData.expiry_date);
      data.append('tooth_palmer_number', formData.tooth_palmer_number);
      data.append('date_treatment', formData.date_treatment);
      if (formData.commentaire) data.append('commentaire', formData.commentaire);
    }

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/upload-document`, {
        credentials: 'include',
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: data,
      });

      const respJson = await response.json().catch(() => ({}));

      // 🔙 Après ajout, on revient sur la FICHE PATIENT (et non sur la traçabilité globale)
      //    dès qu'un patient est ciblé — le document doit y être visible immédiatement.
      const retour = formData.id_patient ? `/patients/${formData.id_patient}` : '/tracabilite';
      if (response.ok) {
        if (respJson.verification) {
          setVerification(respJson.verification);
          if (respJson.verification.status === 'incoherent') {
            push("Document ajouté, mais incohérence détectée — vérifiez le détail.", { tone: 'warn' });
          } else {
            push('Document ajouté avec succès', { tone: 'success' });
            setTimeout(() => navigate(retour), 1500);
          }
        } else {
          push('Document ajouté avec succès', { tone: 'success' });
          navigate(retour);
        }
      } else {
        push(respJson.message || "Erreur lors de l'envoi", { tone: 'danger' });
      }
    } catch (error) {
      console.error('Erreur réseau', error);
      push('Impossible de joindre le serveur', { tone: 'danger' });
    } finally {
      setIsUploading(false);
    }
  };

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };
  const selectStyle = {
    width: '100%', padding: '10px 12px',
    background: 'var(--surface)', color: 'var(--ink-1)',
    border: '1px solid var(--border-2)', borderRadius: 8,
    fontSize: 13, outline: 'none', height: 38,
  };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        breadcrumbs={['Traçabilité', 'Ajouter un document']}
        title="Ajouter un document de traçabilité"
        subtitle="Renseignez l'implant posé et importez le document associé"
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate(-1)}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32 }}>
        {verification && (
          <Card style={{ maxWidth: 640, margin: '0 auto 16px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <div style={{
                width: 38, height: 38, borderRadius: 9, flexShrink: 0,
                background: verification.status === 'incoherent' ? 'var(--danger-bg)' : 'var(--accent-bg)',
                color: verification.status === 'incoherent' ? 'var(--danger)' : 'var(--accent)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Icon name={verification.status === 'incoherent' ? 'alert' : 'shield-check'} size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <div className="serif" style={{ fontSize: 16, fontWeight: 500, marginBottom: 4 }}>
                  {verification.status === 'incoherent'
                    ? "Incohérence détectée dans le document"
                    : verification.status === 'non_lisible' || verification.status === 'erreur'
                      ? "Document non vérifiable automatiquement"
                      : "Document vérifié"}
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '0 0 10px', lineHeight: 1.5 }}>
                  Le contenu du PDF a été lu et comparé aux informations de l'implant. Survolez le badge pour voir les détails.
                </p>
                <DocVerificationBadge verification={verification} />
              </div>
            </div>
          </Card>
        )}

        <Card style={{ maxWidth: 640, margin: '0 auto' }}>
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle}>Patient concerné</label>
              <select value={formData.id_patient} onChange={(e) => setFormData({ ...formData, id_patient: e.target.value })} required disabled={!!patientParam} style={{ ...selectStyle, ...(patientParam ? { background: 'var(--surface-3)', cursor: 'not-allowed' } : {}) }}>
                <option value="">— Sélectionner un patient —</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>
                ))}
              </select>
              {patientParam && (
                <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 6 }}>
                  Patient pré-sélectionné depuis sa fiche — le document lui sera automatiquement rattaché.
                </p>
              )}
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle}>Type de document</label>
              <select value={formData.type_document} onChange={(e) => setFormData({ ...formData, type_document: e.target.value })} style={selectStyle}>
                {TYPES_DOCUMENT.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 6, lineHeight: 1.45 }}>
                {requiertChampsImplant
                  ? "Renseignez les informations de l'implant posé ci-dessous."
                  : "Document général attaché au dossier du patient — aucune information d'implant requise."}
              </p>
            </div>

            {requiertChampsImplant && (
            <>
            <div style={{ marginBottom: 18 }} ref={comboRef}>
              <label style={labelStyle}>Implant posé</label>
              <div style={{ position: 'relative' }}>
                <Input
                  value={implantQuery}
                  onChange={(e) => {
                    setImplantQuery(e.target.value);
                    setImplantOpen(true);
                    setHighlight(0);
                    // Si on modifie le texte, on invalide la sélection précédente
                    if (formData.f_sysimplant) setFormData((prev) => ({ ...prev, f_sysimplant: '' }));
                  }}
                  onFocus={() => setImplantOpen(true)}
                  onKeyDown={(e) => {
                    if (!implantOpen) return;
                    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight((h) => Math.min(h + 1, implantsFiltres.length - 1)); }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
                    else if (e.key === 'Enter') {
                      e.preventDefault();
                      const choisi = implantsFiltres[highlight];
                      if (choisi) onImplantChange(choisi.implant_id);
                    }
                    else if (e.key === 'Escape') setImplantOpen(false);
                  }}
                  placeholder={implants.length === 0 ? 'Aucun implant en catalogue…' : 'Tapez une référence, description, EAN14…'}
                  leading={<Icon name="search" size={14} />}
                  disabled={implants.length === 0}
                  autoComplete="off"
                />
                {implantOpen && implantsFiltres.length > 0 && (
                  <div style={{
                    position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0,
                    background: 'var(--surface)',
                    border: '1px solid var(--border-2)', borderRadius: 8,
                    boxShadow: 'var(--shadow-pop)',
                    zIndex: 100,
                    maxHeight: 240, overflowY: 'auto',
                  }}>
                    {implantsFiltres.map((m, i) => (
                      <button
                        type="button"
                        key={m.implant_id}
                        onClick={() => onImplantChange(m.implant_id)}
                        onMouseEnter={() => setHighlight(i)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          width: '100%', padding: '9px 12px',
                          border: 'none', background: i === highlight ? 'var(--surface-3)' : 'transparent',
                          textAlign: 'left', cursor: 'pointer', fontSize: 13,
                          borderBottom: '1px solid var(--border)',
                        }}
                      >
                        <span className="mono" style={{ fontWeight: 500, color: 'var(--ink-1)', minWidth: 90 }}>{m.reference_implant}</span>
                        <span style={{ flex: 1, color: 'var(--ink-2)', fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {m.description || '—'}
                        </span>
                        {m.EAN14 && (
                          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>{m.EAN14}</span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
                {implantOpen && implantQuery && implantsFiltres.length === 0 && (
                  <div style={{
                    position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0,
                    background: 'var(--surface)',
                    border: '1px solid var(--border-2)', borderRadius: 8,
                    boxShadow: 'var(--shadow-pop)',
                    zIndex: 100, padding: 14,
                    fontSize: 12.5, color: 'var(--ink-3)', textAlign: 'center',
                  }}>
                    Aucun implant ne correspond à « {implantQuery} ».
                  </div>
                )}
              </div>
              {implants.length === 0 && (
                <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 6 }}>
                  Aucun implant dans votre catalogue. Ajoutez d'abord un lot depuis la page Gestion Stock.
                </p>
              )}
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle}>Marque de l'implant *</label>
              <Input
                value={formData.marque}
                onChange={(e) => setFormData({ ...formData, marque: e.target.value })}
                placeholder="Ex : Straumann, Nobel Biocare…"
                leading={<Icon name="box" size={14} />}
                required={requiertChampsImplant}
                maxLength={100}
                list="marques-datalist"
              />
              {/* 🏭 Saisie assistée reliée aux fabricants répertoriés + à venir. */}
              <datalist id="marques-datalist">
                {manufacturers.map((m) => <option key={m} value={m} />)}
              </datalist>
              <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 6 }}>
                Pré-remplie automatiquement d'après l'implant sélectionné — modifiable.
              </p>
            </div>

            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
              <div>
                <label style={labelStyle}>N° de lot</label>
                <Input
                  value={formData.batch_number}
                  onChange={(e) => setFormData({ ...formData, batch_number: e.target.value })}
                  placeholder="LOT-2026-001"
                  required
                />
              </div>
              <div>
                <label style={labelStyle}>Péremption</label>
                <Input
                  type="date"
                  value={formData.expiry_date}
                  onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
                  required
                />
              </div>
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle}>Dent concernée — FDI / Palmer *</label>
              <DentalChart
                value={formData.tooth_palmer_number}
                onChange={(fdi) => setFormData({ ...formData, tooth_palmer_number: fdi })}
              />
              <input type="hidden" name="tooth_palmer_number" value={formData.tooth_palmer_number} required />
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle}>Date de la pose *</label>
              <Input
                type="date"
                value={formData.date_treatment}
                onChange={(e) => setFormData({ ...formData, date_treatment: e.target.value })}
                required
              />
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle}>Commentaire (optionnel)</label>
              <textarea
                value={formData.commentaire}
                onChange={(e) => setFormData({ ...formData, commentaire: e.target.value })}
                placeholder="Notes cliniques : technique, torque, greffe associée, suites…"
                maxLength={500}
                rows={3}
                style={{
                  width: '100%', padding: '10px 12px',
                  background: 'var(--surface)', color: 'var(--ink-1)',
                  border: '1px solid var(--border-2)', borderRadius: 8,
                  fontSize: 13, outline: 'none', resize: 'vertical',
                  fontFamily: 'inherit',
                }}
              />
            </div>
            </>
            )}

            <div style={{
              marginBottom: 24,
              border: '2px dashed var(--border-2)', borderRadius: 'var(--radius)',
              padding: 32, textAlign: 'center',
              background: 'var(--surface-2)', position: 'relative',
              transition: 'border-color .15s, background .15s',
            }}>
              <Icon name="upload" size={32} stroke="var(--ink-3)" />
              <p style={{ margin: '12px 0 0', color: 'var(--ink-2)', fontSize: 13, fontWeight: 500 }}>
                {fichier
                  ? fichier.name
                  : requiertChampsImplant
                    ? 'Cliquez pour joindre un document (optionnel)'
                    : 'Cliquez pour sélectionner un fichier'}
              </p>
              <p style={{ margin: '4px 0 0', color: 'var(--ink-3)', fontSize: 11.5 }}>
                Formats acceptés : PDF, JPG, PNG
                {requiertChampsImplant && ' · la pose peut être validée sans document'}
              </p>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setFichier(e.target.files[0])}
                style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
                required={!requiertChampsImplant}
              />
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <Button type="submit" disabled={isUploading} leading={<Icon name="check" size={14} />} style={{ flex: 1 }}>
                {isUploading ? 'Envoi en cours…' : 'Enregistrer le document'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => navigate(-1)}>Annuler</Button>
            </div>
          </form>
        </Card>
      </div>

      {/* 🔒 Modal de double validation — document immuable après enregistrement */}
      {confirmOpen && (
        <div onClick={() => setConfirmOpen(false)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
        }}>
          <Card onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, marginBottom: 16 }}>
              <div style={{
                width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                background: 'var(--warn-bg)', color: 'var(--warn)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Icon name="alert" size={20} />
              </div>
              <div>
                <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginBottom: 6 }}>Confirmer l'enregistrement</div>
                <p style={{ fontSize: 13, color: 'var(--ink-2)', margin: 0, lineHeight: 1.55 }}>
                  Êtes-vous sûr de valider ? Les documents ajoutés ne seront plus modifiables ni ne pourront être supprimés.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <Button type="button" variant="secondary" onClick={() => setConfirmOpen(false)} disabled={isUploading}>Annuler</Button>
              <Button type="button" onClick={envoyerDocument} disabled={isUploading} leading={<Icon name="check" size={14} />}>
                {isUploading ? 'Envoi en cours…' : 'Valider définitivement'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
