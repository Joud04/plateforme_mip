import { useState, useEffect, useMemo, useRef } from 'react';
import Icon from './Icon';
import { Button, Card, Input, useToast } from './primitives';
import DentalChart from './DentalChart';
import { API_URL } from '../lib/api';

// 🔍 Fiche de pose « en contexte » : ouverte en modale par-dessus la fiche patient
//    (aucune redirection vers Gestion Stock). Valider = enregistre l'acte au passeport
//    du patient ET décrémente automatiquement le stock (côté backend, endpoint upload-document).
export default function FichePoseModal({ open, patientId, patientName, onClose, onSuccess }) {
  const { push } = useToast();
  const [implants, setImplants] = useState([]);
  const [manufacturers, setManufacturers] = useState([]);   // 🏭 marques répertoriées + à venir
  const [isUploading, setIsUploading] = useState(false);
  const [fichier, setFichier] = useState(null);
  const [formData, setFormData] = useState({
    f_sysimplant: '',
    marque: '',
    batch_number: '',
    expiry_date: '',
    tooth_palmer_number: '',
    date_treatment: new Date().toISOString().slice(0, 10),
    commentaire: '',
  });

  // 🔍 Combobox implant
  const [implantQuery, setImplantQuery] = useState('');
  const [implantOpen, setImplantOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const comboRef = useRef(null);

  // Charge catalogue + stock (mêmes 2 sources que la page Ajouter un document).
  useEffect(() => {
    if (!open) return;
    const charger = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };
        const [resStock, resCat, resMan] = await Promise.all([
          fetch(`${API_URL}/api/biomateriaux`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/implants/catalog`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/manufacturers`, { credentials: 'include', headers }),
        ]);
        const stock = resStock.ok ? await resStock.json() : [];
        const cat = resCat.ok ? await resCat.json() : [];
        if (resMan.ok) {
          const m = await resMan.json();
          setManufacturers([...(m.indexed || []), ...(m.upcoming || [])]);
        }
        const stockByImplantId = new Map();
        for (const s of stock) {
          if (s.implant_id && !stockByImplantId.has(s.implant_id)) stockByImplantId.set(s.implant_id, s);
        }
        setImplants(cat.map((c) => {
          const lot = stockByImplantId.get(c.id);
          return {
            implant_id: c.id, reference_implant: c.reference, description: c.summary,
            marque: c.marque || '', EAN14: c.EAN14, famille: c.famille,
            lot: lot?.lot || null, peremption: lot?.peremption || null,
          };
        }));
      } catch (err) {
        console.error('Erreur chargement catalogue pose', err);
      }
    };
    charger();
  }, [open]);

  // 🪄 Sélection d'un implant → pré-remplit marque, lot, péremption depuis le stock.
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

  const implantsFiltres = useMemo(() => {
    const q = implantQuery.trim().toLowerCase();
    if (!q) return implants.slice(0, 60);
    return implants.filter((m) => {
      const hay = [m.reference_implant, m.description, m.EAN14, m.famille].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    }).slice(0, 60);
  }, [implantQuery, implants]);

  useEffect(() => {
    const onClickOutside = (e) => { if (comboRef.current && !comboRef.current.contains(e.target)) setImplantOpen(false); };
    if (implantOpen) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [implantOpen]);

  if (!open) return null;

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };

  const valider = async (e) => {
    e.preventDefault();
    if (!formData.f_sysimplant || !formData.marque || !formData.batch_number || !formData.expiry_date || !formData.tooth_palmer_number || !formData.date_treatment) {
      push('Marque, implant, lot, péremption, dent et date sont requis.', { tone: 'warn' });
      return;
    }
    setIsUploading(true);
    const data = new FormData();
    if (fichier) data.append('fichier', fichier);   // 📎 document optionnel
    data.append('id_patient', patientId);
    data.append('type_document', 'Fiche de Pose');
    data.append('f_sysimplant', formData.f_sysimplant);
    data.append('batch_number', formData.batch_number);
    data.append('expiry_date', formData.expiry_date);
    data.append('tooth_palmer_number', formData.tooth_palmer_number);
    data.append('date_treatment', formData.date_treatment);
    if (formData.commentaire) data.append('commentaire', formData.commentaire);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/upload-document`, {
        credentials: 'include', method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }, body: data,
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        push('Pose enregistrée — stock décrémenté automatiquement.', { tone: 'success' });
        onSuccess?.();
        onClose?.();
      } else {
        push(json.message || "Erreur lors de l'enregistrement.", { tone: 'danger' });
      }
    } catch (err) {
      console.error('Erreur réseau pose', err);
      push('Impossible de joindre le serveur.', { tone: 'danger' });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 1000, padding: 20, overflowY: 'auto',
    }}>
      <Card onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '100%', margin: '32px 0' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, flexShrink: 0, background: 'var(--accent-bg)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="qr" size={20} />
            </div>
            <div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500 }}>Scanner un implant</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Fiche de pose · {patientName || 'ce patient'}</div>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} leading={<Icon name="x" size={14} />}>Fermer</Button>
        </div>

        <form onSubmit={valider}>
          {/* Implant */}
          <div style={{ marginBottom: 16 }} ref={comboRef}>
            <label style={labelStyle}>Implant posé *</label>
            <div style={{ position: 'relative' }}>
              <Input
                value={implantQuery}
                onChange={(e) => { setImplantQuery(e.target.value); setImplantOpen(true); setHighlight(0); if (formData.f_sysimplant) setFormData((p) => ({ ...p, f_sysimplant: '' })); }}
                onFocus={() => setImplantOpen(true)}
                onKeyDown={(e) => {
                  if (!implantOpen) return;
                  if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight((h) => Math.min(h + 1, implantsFiltres.length - 1)); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
                  else if (e.key === 'Enter') { e.preventDefault(); const c = implantsFiltres[highlight]; if (c) onImplantChange(c.implant_id); }
                  else if (e.key === 'Escape') setImplantOpen(false);
                }}
                placeholder={implants.length === 0 ? 'Aucun implant en catalogue…' : 'Référence, description, EAN14…'}
                leading={<Icon name="search" size={14} />}
                disabled={implants.length === 0}
                autoComplete="off"
              />
              {implantOpen && implantsFiltres.length > 0 && (
                <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, background: 'var(--surface)', border: '1px solid var(--border-2)', borderRadius: 8, boxShadow: 'var(--shadow-pop)', zIndex: 100, maxHeight: 220, overflowY: 'auto' }}>
                  {implantsFiltres.map((m, i) => (
                    <button type="button" key={m.implant_id} onClick={() => onImplantChange(m.implant_id)} onMouseEnter={() => setHighlight(i)}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '9px 12px', border: 'none', background: i === highlight ? 'var(--surface-3)' : 'transparent', textAlign: 'left', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--border)' }}>
                      <span className="mono" style={{ fontWeight: 500, color: 'var(--ink-1)', minWidth: 90 }}>{m.reference_implant}</span>
                      <span style={{ flex: 1, color: 'var(--ink-2)', fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.description || '—'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Marque */}
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>Marque de l'implant *</label>
            <Input value={formData.marque} onChange={(e) => setFormData({ ...formData, marque: e.target.value })}
              placeholder="Ex : Straumann, Nobel Biocare…" leading={<Icon name="box" size={14} />} required maxLength={100}
              list="marques-datalist-pose" />
            {/* 🏭 Saisie assistée reliée aux fabricants répertoriés + à venir. */}
            <datalist id="marques-datalist-pose">
              {manufacturers.map((m) => <option key={m} value={m} />)}
            </datalist>
          </div>

          {/* Lot + péremption */}
          <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
            <div>
              <label style={labelStyle}>N° de lot *</label>
              <Input value={formData.batch_number} onChange={(e) => setFormData({ ...formData, batch_number: e.target.value })} placeholder="LOT-2026-001" required />
            </div>
            <div>
              <label style={labelStyle}>Péremption *</label>
              <Input type="date" value={formData.expiry_date} onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })} required />
            </div>
          </div>

          {/* Dent */}
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>Dent concernée — FDI / Palmer *</label>
            <DentalChart value={formData.tooth_palmer_number} onChange={(fdi) => setFormData({ ...formData, tooth_palmer_number: fdi })} />
          </div>

          {/* Date */}
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>Date de la pose *</label>
            <Input type="date" value={formData.date_treatment} onChange={(e) => setFormData({ ...formData, date_treatment: e.target.value })} required />
          </div>

          {/* Commentaire */}
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>Commentaire (optionnel)</label>
            <textarea value={formData.commentaire} onChange={(e) => setFormData({ ...formData, commentaire: e.target.value })}
              placeholder="Notes cliniques : technique, torque, greffe associée…" maxLength={500} rows={2}
              style={{ width: '100%', padding: '10px 12px', background: 'var(--surface)', color: 'var(--ink-1)', border: '1px solid var(--border-2)', borderRadius: 8, fontSize: 13, outline: 'none', resize: 'vertical', fontFamily: 'inherit' }} />
          </div>

          {/* Document optionnel */}
          <div style={{ marginBottom: 20, border: '2px dashed var(--border-2)', borderRadius: 'var(--radius)', padding: 20, textAlign: 'center', background: 'var(--surface-2)', position: 'relative' }}>
            <Icon name="upload" size={24} stroke="var(--ink-3)" />
            <p style={{ margin: '8px 0 0', color: 'var(--ink-2)', fontSize: 12.5, fontWeight: 500 }}>
              {fichier ? fichier.name : 'Joindre un document (optionnel)'}
            </p>
            <p style={{ margin: '2px 0 0', color: 'var(--ink-3)', fontSize: 11 }}>PDF, JPG, PNG · la pose peut être validée sans document</p>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFichier(e.target.files[0])} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <Button type="submit" disabled={isUploading} leading={<Icon name="check" size={14} />} style={{ flex: 1 }}>
              {isUploading ? 'Enregistrement…' : 'Valider la pose'}
            </Button>
            <Button type="button" variant="secondary" onClick={onClose} disabled={isUploading}>Annuler</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
