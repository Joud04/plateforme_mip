import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import JSZip from 'jszip';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Avatar, Input, IconButton, BackButton, useToast } from '../components/primitives';
import { DocVerificationBadge } from '../components/DocVerification';
import DentalChart from '../components/DentalChart';
import FichePoseModal from '../components/FichePoseModal';
import { API_URL } from '../lib/api';

export default function PatientDetail({ onOpenCmdK }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { push } = useToast();

  const [searchParams] = useSearchParams();
  const [isEditing, setIsEditing] = useState(searchParams.get('edit') === 'true');

  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [formData, setFormData] = useState({});
  const [selectionDocs, setSelectionDocs] = useState(new Set());
  const [exportEnCours, setExportEnCours] = useState(false);
  const [toothSel, setToothSel] = useState('');   // 🦷 dent sélectionnée sur le schéma interactif
  const [poseOpen, setPoseOpen] = useState(false); // 🔍 fiche de pose en contexte (pas de redirection)

  // 📧 Envoi du passeport par email (labo, patient, confrère…)
  const [mailOpen, setMailOpen] = useState(false);
  const [mailDest, setMailDest] = useState('');
  const [mailMot, setMailMot] = useState('');
  const [mailBusy, setMailBusy] = useState(false);

  // 🪪 QR du passeport : URL sécurisée vers le dossier dynamique du patient. Le périmètre
  //    (patient = vue globale / praticien = accès par acte) est appliqué côté backend au fetch.
  const qrCanvasRef = useRef(null);
  const passportUrl = `${window.location.origin}/passport/view/${id}`;
  // 🖼️ Rendu canvas haute lisibilité (quasi-noir sur blanc) dès que le dossier est chargé.
  useEffect(() => {
    if (!patient || !qrCanvasRef.current) return;
    QRCode.toCanvas(qrCanvasRef.current, passportUrl, {
      width: 188, margin: 1, errorCorrectionLevel: 'M',
      color: { dark: '#0b1f1a', light: '#ffffff' },
    }).catch(() => {});
  }, [patient, passportUrl]);

  const asterisque = { color: 'var(--danger)', fontWeight: 700 };
  const selectStyle = {
    width: '100%', padding: '8px 12px',
    background: 'var(--surface)', color: 'var(--ink-1)',
    border: '1px solid var(--border-2)', borderRadius: 8,
    fontSize: 13, outline: 'none', height: 36,
  };

  // 🔄 Rechargement du dossier — extrait pour pouvoir rafraîchir après une pose en contexte.
  const fetchDetail = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/patients/${id}`, {
        credentials: 'include',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPatient(data);

        let formattedDate = '';
        if (data.date_birth || data.date_naissance) {
          formattedDate = new Date(data.date_birth || data.date_naissance).toISOString().split('T')[0];
        }

        setFormData({
          first_name: data.first_name || data.prenom || '',
          last_name: data.last_name || data.nom || '',
          email: data.email || '',
          civility: data.civility != null ? String(data.civility) : '',
          phone: data.phone || data.telephone || '',
          address: data.address || '',
          city: data.city || '',
          zip_code: data.zip_code || '',
          date_birth: formattedDate,
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const toggleDoc = (url) => {
    setSelectionDocs((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url); else next.add(url);
      return next;
    });
  };

  const exporterDocsZip = async () => {
    if (selectionDocs.size === 0) return;
    setExportEnCours(true);
    try {
      const token = localStorage.getItem('token');
      const zip = new JSZip();

      for (const url of selectionDocs) {
        const res = await fetch(`${API_URL}${url}?token=${token}`, { credentials: 'include' });
        if (!res.ok) continue;
        const blob = await res.blob();
        const filename = url.split('/').pop() || 'document';
        zip.file(filename, blob);
      }

      const blob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `documents-${(patient.last_name || 'patient').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      URL.revokeObjectURL(link.href);
      push(`${selectionDocs.size} document(s) téléchargé(s).`, { tone: 'success' });
    } catch (err) {
      console.error('Erreur export ZIP :', err);
      push("Erreur lors de la génération du ZIP.", { tone: 'danger' });
    } finally {
      setExportEnCours(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/patients/${id}`, {
        credentials: 'include',
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        push('Dossier mis à jour avec succès', { tone: 'success' });
        setPatient({ ...patient, ...formData });
        setIsEditing(false);
        navigate(`/patients/${id}`, { replace: true });
      } else {
        push('Erreur lors de la mise à jour', { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div>
        <Header onOpenCmdK={onOpenCmdK} />
        <div style={{ padding: 60, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement du dossier…</div>
      </div>
    );
  }

  if (!patient) {
    return (
      <div>
        <Header onOpenCmdK={onOpenCmdK} />
        <div style={{ padding: 60, textAlign: 'center' }}>
          <Icon name="alert" size={32} stroke="var(--danger)" />
          <div style={{ marginTop: 12, color: 'var(--danger)', fontWeight: 500 }}>Patient introuvable.</div>
        </div>
      </div>
    );
  }

  const fullName = `${patient.first_name || patient.prenom || ''} ${patient.last_name || patient.nom || ''}`.trim();
  const implants = patient.implants || [];
  // 📄 Documents GÉNÉRAUX (hors pose) renvoyés par l'API — auparavant jamais affichés.
  const documentsGeneraux = patient.documents || [];
  // 📎 Liste unifiée pour le panneau « Documents » : documents attachés à un acte
  //    (patient_allx_implant) + documents généraux (patient_documents). Sans cette
  //    fusion, un document ajouté sans pose restait invisible sur la fiche patient.
  const docsListe = [
    ...implants
      .filter((im) => im.attached_doc_url)
      .map((im) => ({
        key: `acte-${im.id}`,
        url: im.attached_doc_url,
        label: im.comment || 'Document de pose',
        date: im.date_treatment,
      })),
    ...documentsGeneraux
      .filter((d) => d.attached_doc_url)
      .map((d) => ({
        key: `doc-${d.id}`,
        url: d.attached_doc_url,
        label: d.comment || d.type_document || 'Document',
        date: d.datetime_insert,
      })),
  ];
  // 🖼️ Documents de type image (panoramique / radio) → section imagerie en bas de page.
  //    On inclut les images qu'elles proviennent d'un acte OU d'un document général.
  const imageDocs = [...implants, ...documentsGeneraux].filter((im) => im.attached_doc_url && /\.(png|jpe?g)$/i.test(im.attached_doc_url));

  // 📧 Envoie le passeport implantaire (lien sécurisé) à une adresse email — labo, patient,
  //    confrère. Sans SMTP configuré, le backend renvoie un lien de repli exploitable
  //    manuellement (hors production uniquement).
  const envoyerPasseport = async (e) => {
    e.preventDefault();
    const dest = mailDest.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dest)) {
      push('Adresse email invalide.', { tone: 'warn' });
      return;
    }
    setMailBusy(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/patients/${id}/passport/send`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ email: dest, message: mailMot.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 202) {
        push(data.message || "Envoi impossible.", { tone: 'danger' });
        return;
      }
      if (data.sent) {
        push(`Passeport envoyé à ${dest}.`, { tone: 'success' });
      } else {
        // Repli : pas de SMTP → on informe et on journalise le lien pour transmission manuelle.
        push("Email indisponible — lien de partage affiché dans la console serveur.", { tone: 'warn' });
        if (data.fallback_link) console.log('🔗 Lien passeport :', data.fallback_link);
      }
      setMailOpen(false); setMailDest(''); setMailMot('');
    } catch {
      push('Serveur injoignable.', { tone: 'danger' });
    } finally {
      setMailBusy(false);
    }
  };

  // 🪪 Génère un passeport implantaire PDF avec QR code (lien vers le dossier) pour scan
  //    « on-the-go » par un praticien.
  const genererPasseport = async () => {
    try {
      const doc = new jsPDF();
      // 🏷️ Métadonnées PDF (conformité / archivage).
      doc.setProperties({
        title: `Passeport implantaire — ${fullName || 'patient'}`,
        subject: 'Traçabilité des dispositifs médicaux implantables (Règlement UE 2017/745 — MDR)',
        author: 'My Implant Passport',
        keywords: 'implant, dispositif médical, traçabilité, MDR, passeport',
        creator: 'My Implant Passport',
      });
      doc.setFontSize(18); doc.setTextColor(20); doc.text('Passeport Implantaire', 14, 22);
      doc.setFontSize(11); doc.setTextColor(60); doc.text(fullName || 'Patient', 14, 32);
      if (patient.date_birth) doc.text(`Né(e) le ${new Date(patient.date_birth).toLocaleDateString('fr-FR')}`, 14, 38);
      doc.setFontSize(9); doc.setTextColor(120); doc.text('My Implant Passport — document de traçabilité', 14, 46);
      // QR → dossier patient (consultation soumise à authentification).
      // 🪪 Réutilise EXACTEMENT le QR affiché à l'écran (canvas.toDataURL) pour un rendu
      //    identique dans le PDF ; repli sur une génération directe si le canvas est absent.
      const url = passportUrl;
      const qr = qrCanvasRef.current
        ? qrCanvasRef.current.toDataURL('image/png')
        : await QRCode.toDataURL(url, { margin: 1, width: 240 });
      doc.addImage(qr, 'PNG', 152, 12, 44, 44);
      doc.setFontSize(7.5); doc.setTextColor(120); doc.text('Scanner : ouvrir le dossier', 152, 59);
      autoTable(doc, {
        startY: 64,
        head: [['Dent (FDI)', 'Implant (marque / réf.)', 'Dimensions', 'Lot', 'Pose', 'Péremption']],
        body: implants.length
          ? implants.map((im) => [
              im.tooth_palmer_number || '—',
              [im.marque, im.reference].filter(Boolean).join(' ') || '—',
              [im.diametre ? `Ø${im.diametre}` : null, im.longueur ? `L${im.longueur}` : null, im.taille].filter(Boolean).join(' ') || '—',
              im.batch_number || '—',
              im.date_treatment ? new Date(im.date_treatment).toLocaleDateString('fr-FR') : '—',
              im.expiry_date ? new Date(im.expiry_date).toLocaleDateString('fr-FR') : '—',
            ])
          : [['—', 'Aucun implant tracé', '—', '—', '—', '—']],
        styles: { fontSize: 8.5 },
        headStyles: { fillColor: [47, 109, 89] },
      });
      // ⚖️ Mentions légales + horodatage d'édition en pied de document.
      const finalY = doc.lastAutoTable?.finalY || 64;
      doc.setFontSize(7.5); doc.setTextColor(130);
      doc.text('Dispositifs médicaux implantables — traçabilité conforme au Règlement (UE) 2017/745 (MDR).', 14, finalY + 10);
      doc.text('Données de santé hébergées chez un Hébergeur de Données de Santé (HDS) agréé — conforme RGPD.', 14, finalY + 15);
      doc.text(`Édité le ${new Date().toLocaleString('fr-FR')} · My Implant Passport`, 14, finalY + 20);
      doc.save(`passeport-implantaire-${(fullName || 'patient').replace(/\s+/g, '-')}.pdf`);
      push('Passeport implantaire généré.', { tone: 'success' });
    } catch (e) {
      console.error(e);
      push('Erreur lors de la génération du passeport.', { tone: 'danger' });
    }
  };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        breadcrumbs={['Espace clinique', 'Patients', fullName]}
        title={fullName || 'Patient'}
        subtitle={patient.date_birth ? <>né(e) {new Date(patient.date_birth).toLocaleDateString('fr-FR')}</> : undefined}
        actions={
          <>
            <BackButton to="/patients" />
            {!isEditing ? (
              <Button variant="secondary" leading={<Icon name="edit" size={13} />} onClick={() => setIsEditing(true)}>Modifier</Button>
            ) : null}
            {/* 🔍 Scanner un implant → fiche de pose EN CONTEXTE (modale), sans quitter le dossier. */}
            <Button variant="secondary" leading={<Icon name="qr" size={13} />} onClick={() => setPoseOpen(true)}>Scanner un implant</Button>
            {/* 🪪 Passeport implantaire PDF + QR (scan on-the-go). */}
            <Button variant="secondary" leading={<Icon name="download" size={13} />} onClick={genererPasseport}>Passeport</Button>
            {/* 🔗 Contexte patient : le dossier courant est pré-lié à l'upload (pas de re-sélection). */}
            <Button leading={<Icon name="plus" size={14} />} onClick={() => navigate(`/ajouter-documents?patient=${id}`)}>Nouveau document</Button>
          </>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* 👤 Identité & contact — placée en tête de page (demande client) */}
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <Avatar name={fullName} size={48} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{fullName}</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>Dossier patient</div>
            </div>
          </div>
          <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
            <DetailRow icon="mail" label="Email" value={patient.email || '—'} />
            <DetailRow icon="phone" label="Téléphone" value={patient.phone || patient.telephone || '—'} />
            <DetailRow icon="calendar" label="Naissance" value={patient.date_birth ? new Date(patient.date_birth).toLocaleDateString('fr-FR') : '—'} />
            <DetailRow icon="home" label="Adresse" value={patient.address || '—'} />
          </div>
        </Card>

        {/* 🪪 Passeport Implantaire — QR scannable en direct à l'écran (lecture « au coup d'œil ») */}
        <Card>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ background: '#fff', padding: 12, borderRadius: 12, border: '1px solid var(--border)', boxShadow: '0 1px 3px rgba(0,0,0,.08)', lineHeight: 0, flex: '0 0 auto' }}>
              <canvas ref={qrCanvasRef} width={188} height={188} style={{ display: 'block', width: 188, height: 188 }} aria-label={`QR code du passeport implantaire de ${fullName || 'ce patient'}`} />
            </div>
            <div style={{ flex: '1 1 260px', minWidth: 240 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Passeport Implantaire</div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4, letterSpacing: '-0.01em' }}>QR Code scannable</div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.55, marginTop: 8 }}>
                Scannez ce code pour ouvrir le passeport implantaire de {fullName || 'ce patient'}. L'accès est sécurisé :
                le <strong>patient</strong> voit son historique complet ; un <strong>praticien</strong> ou <strong>laboratoire</strong> ne voit que les actes qu'il a réalisés (<em>accès par acte</em>).
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#0d9488', background: 'rgba(20,184,166,0.12)', border: '1px solid rgba(20,184,166,0.35)', borderRadius: 999, padding: '2px 9px' }}>Lien sécurisé</span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--ink-3)', wordBreak: 'break-all' }}>{passportUrl}</span>
              </div>
              <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button variant="secondary" leading={<Icon name="download" size={13} />} onClick={genererPasseport}>Exporter en PDF</Button>
                {/* 📧 Transmission du passeport à un laboratoire, au patient ou à un confrère. */}
                <Button variant="secondary" leading={<Icon name="mail" size={13} />} onClick={() => { setMailDest(patient.email || ''); setMailOpen(true); }}>Envoyer par mail</Button>
              </div>

              {/* Formulaire d'envoi — affiché en contexte sous le passeport. */}
              {mailOpen && (
                <form onSubmit={envoyerPasseport} style={{ marginTop: 14, padding: 14, background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Destinataire</label>
                  <Input type="email" required value={mailDest} onChange={(e) => setMailDest(e.target.value)} placeholder="labo@exemple.fr" leading={<Icon name="mail" size={14} />} maxLength={120} />
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', margin: '12px 0 6px' }}>Message (facultatif)</label>
                  <Input value={mailMot} onChange={(e) => setMailMot(e.target.value)} placeholder="Prothèse à réaliser pour la 26…" maxLength={1000} />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                    <Button type="button" variant="secondary" onClick={() => setMailOpen(false)}>Annuler</Button>
                    <Button type="submit" disabled={mailBusy} leading={<Icon name="share" size={13} />}>
                      {mailBusy ? 'Envoi…' : 'Envoyer le passeport'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </Card>

        {/* 🦷 Schéma dentaire interactif — dents avec procédure surlignées, clic → actes du tooth */}
        <Card>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Schéma dentaire</div>
            <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4, letterSpacing: '-0.01em' }}>Cliquez une dent pour voir ses procédures</div>
          </div>
          <DentalChart
            value={toothSel}
            onToothClick={(fdi) => setToothSel(String(fdi) === toothSel ? '' : String(fdi))}
            highlight={implants.map((im) => im.tooth_palmer_number).filter(Boolean)}
          />
          {toothSel && (() => {
            const actes = implants.filter((im) => String(im.tooth_palmer_number) === String(toothSel));
            return (
              <div style={{ marginTop: 12, padding: 12, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface-2)' }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>Dent {toothSel}</div>
                {actes.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Aucune procédure enregistrée sur cette dent.</div>
                ) : actes.map((im, i) => (
                  <div key={i} style={{ fontSize: 12.5, color: 'var(--ink-2)', display: 'flex', gap: 10, flexWrap: 'wrap', padding: '4px 0' }}>
                    <span className="mono">Lot {im.batch_number || '—'}</span>
                    <span>Pose {im.date_treatment ? new Date(im.date_treatment).toLocaleDateString('fr-FR') : '—'}</span>
                    <span>Pérem. {im.expiry_date ? new Date(im.expiry_date).toLocaleDateString('fr-FR') : '—'}</span>
                  </div>
                ))}
              </div>
            );
          })()}
        </Card>

        {/* Dossier implantaire (gauche) + documents (droite) */}
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 16 }}>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card padded={false}>
            <div style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Actes tracés</div>
                <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>
                  {implants.length} implant{implants.length > 1 ? 's' : ''} tracé{implants.length > 1 ? 's' : ''}
                </div>
              </div>
            </div>

            {implants.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)', borderTop: '1px solid var(--border)' }}>
                Aucun implant tracé pour ce patient.
              </div>
            ) : (
              <div>
                {/* 🔬 Fiche riche par acte : descriptif COMPLET de l'implant (marque, modèle,
                       dimensions, famille, EAN14) + AUTORISATION octroyée (accès par acte). */}
                {implants.map((imp, i) => {
                  const dims = [
                    imp.diametre ? `Ø ${imp.diametre}` : null,
                    imp.longueur ? `L ${imp.longueur}` : null,
                    imp.taille || null,
                  ].filter(Boolean).join(' · ');
                  const titre = [imp.marque, imp.reference].filter(Boolean).join(' ') || 'Implant';
                  const acces = (imp.praticien_acte || '').trim();
                  const meta = [
                    ['N° de lot', imp.batch_number],
                    ['Dimensions', dims],
                    ['EAN14 / GTIN', imp.EAN14],
                    ['Date de pose', imp.date_treatment ? new Date(imp.date_treatment).toLocaleDateString('fr-FR') : null],
                    ['Péremption', imp.expiry_date ? new Date(imp.expiry_date).toLocaleDateString('fr-FR') : null],
                    ['Autorisation (accès par acte)', acces ? `Dr ${acces}` : (imp.f_sysdoctor != null ? 'Praticien du cabinet' : 'Non partagé')],
                  ];
                  return (
                    <div key={i} style={{ padding: '16px 20px', borderTop: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-1)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="num serif" style={{ color: 'var(--accent)' }}>Dent {imp.tooth_palmer_number || '—'}</span>
                            <span>{titre}</span>
                            {imp.famille && (
                              <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', background: 'var(--surface-3)', borderRadius: 6, padding: '2px 8px' }}>{imp.famille}</span>
                            )}
                          </div>
                          {imp.summary && <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 3 }}>{imp.summary}</div>}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', flexShrink: 0 }}>
                          {imp.attached_doc_url && (
                            <a href={`${API_URL}${imp.attached_doc_url}?token=${localStorage.getItem('token')}`} target="_blank" rel="noreferrer" title="Voir le document" style={{ color: 'var(--accent)', display: 'inline-flex' }}>
                              <Icon name="file" size={16} />
                            </a>
                          )}
                          <DocVerificationBadge verification={imp.doc_verification} compact />
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px 16px', marginTop: 12 }}>
                        {meta.map(([label, val]) => (
                          <div key={label}>
                            <div style={{ fontSize: 10.5, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
                            <div className="num" style={{ fontSize: 12.5, color: 'var(--ink-1)', marginTop: 2, wordBreak: 'break-word' }}>{val || '—'}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {isEditing && (
            <Card>
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Édition</div>
                <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Modifier le dossier</div>
              </div>
              <form onSubmit={handleSave}>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                  <FormField label={<>Prénom <span style={asterisque}>*</span></>}><Input name="first_name" value={formData.first_name} onChange={handleChange} required /></FormField>
                  <FormField label={<>Nom <span style={asterisque}>*</span></>}><Input name="last_name" value={formData.last_name} onChange={handleChange} required /></FormField>
                </div>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                  <FormField label={<>Email <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--ink-3)' }}>· non modifiable</span></>}>
                    {/* 🔒 Email immuable après création (front grisé + backend ignore toute modification). */}
                    <Input type="email" name="email" value={formData.email} disabled title="L'adresse email ne peut pas être modifiée après la création du dossier." style={{ background: 'var(--surface-3)', cursor: 'not-allowed' }} />
                  </FormField>
                  <FormField label={<>Civilité / Genre <span style={asterisque}>*</span></>}>
                    <select name="civility" value={formData.civility} onChange={handleChange} required style={selectStyle}>
                      <option value="" disabled>Sélectionnez…</option>
                      <option value="1">M.</option>
                      <option value="3">Mme</option>
                      <option value="2">Autre</option>
                    </select>
                  </FormField>
                </div>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                  <FormField label="Téléphone"><Input name="phone" value={formData.phone} onChange={handleChange} /></FormField>
                  <FormField label="Date de naissance"><Input type="date" name="date_birth" value={formData.date_birth} onChange={handleChange} /></FormField>
                </div>
                <FormField label={<>Adresse <span style={asterisque}>*</span></>}><Input name="address" value={formData.address} onChange={handleChange} required /></FormField>
                <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                  <Button type="submit">Enregistrer</Button>
                  <Button type="button" variant="secondary" onClick={() => setIsEditing(false)}>Annuler</Button>
                </div>
              </form>
            </Card>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10, gap: 8 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Documents</div>
                <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4, letterSpacing: '-0.01em' }}>
                  {docsListe.length} document(s)
                </div>
              </div>
              {selectionDocs.size > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  leading={<Icon name="download" size={12} />}
                  onClick={exporterDocsZip}
                  disabled={exportEnCours}
                >
                  {exportEnCours ? '…' : `ZIP (${selectionDocs.size})`}
                </Button>
              )}
            </div>
            {docsListe.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)', padding: '8px 0' }}>Aucun document attaché.</div>
            ) : (
              docsListe.map((d, i) => {
                const url = d.url;
                const selected = selectionDocs.has(url);
                return (
                  <div key={d.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: i === 0 ? 'none' : '1px solid var(--border)' }}>
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleDoc(url)}
                      style={{ cursor: 'pointer', accentColor: 'var(--accent)' }}
                    />
                    <a href={`${API_URL}${url}?token=${localStorage.getItem('token')}`} target="_blank" rel="noreferrer"
                      style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, color: 'inherit', minWidth: 0 }}>
                      <div style={{ width: 28, height: 28, borderRadius: 6, background: 'var(--surface-3)', color: 'var(--ink-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="file" size={13} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.label}</div>
                        <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{d.date ? new Date(d.date).toLocaleDateString('fr-FR') : ''}</div>
                      </div>
                      <Icon name="download" size={13} stroke="var(--ink-3)" />
                    </a>
                  </div>
                );
              })
            )}
          </Card>
        </div>
        </div>

        {/* 🖼️ Imagerie / panoramique — placée en bas de page (demande client) */}
        <Card>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Imagerie</div>
            <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4, letterSpacing: '-0.01em' }}>Panoramique & radiographies</div>
          </div>
          {imageDocs.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', padding: '8px 0' }}>Aucune imagerie disponible pour ce patient.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {imageDocs.map((im, i) => (
                <a key={i} href={`${API_URL}${im.attached_doc_url}?token=${localStorage.getItem('token')}`} target="_blank" rel="noreferrer"
                  style={{ display: 'block', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', width: 140 }}>
                  <img src={`${API_URL}${im.attached_doc_url}?token=${localStorage.getItem('token')}`} alt="Imagerie patient"
                    style={{ display: 'block', width: '100%', height: 100, objectFit: 'cover' }} />
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', padding: '6px 8px' }}>{im.date_treatment ? new Date(im.date_treatment).toLocaleDateString('fr-FR') : 'Image'}</div>
                </a>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* 🔍 Fiche de pose en contexte — validation = acte au passeport + décrément stock auto */}
      <FichePoseModal
        open={poseOpen}
        patientId={id}
        patientName={fullName}
        onClose={() => setPoseOpen(false)}
        onSuccess={fetchDetail}
      />
    </div>
  );
}

function FormField({ label, children }) {
  return (
    <div>
      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>{label}</label>
      {children}
    </div>
  );
}

function DetailRow({ icon, label, value }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: '1px solid var(--border)', fontSize: 12.5 }}>
      <Icon name={icon} size={13} stroke="var(--ink-3)" />
      <div style={{ color: 'var(--ink-3)', width: 80 }}>{label}</div>
      <div style={{ flex: 1, color: 'var(--ink-1)', textAlign: 'right', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</div>
    </div>
  );
}
