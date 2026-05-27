import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input, useToast } from '../components/primitives';
import { DocVerificationBadge } from '../components/DocVerification';
import { API_URL } from '../lib/api';

export default function Tracabilite({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [registre, setRegistre] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [q, setQ] = useState('');
  const [rechecking, setRechecking] = useState(null); // id de la pose en cours de re-vérif

  const fetchRegistre = async () => {
    try {
      const token = localStorage.getItem('token');
      const reponse = await fetch(`${API_URL}/api/tracabilite`, {
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      });
      if (reponse.ok) setRegistre(await reponse.json());
    } catch (erreur) {
      console.error('Erreur réseau :', erreur);
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => { fetchRegistre(); }, []);

  // 🔁 Relancer la vérification OCR. Route choisie selon le type d'entrée (pose ou document).
  const relancerVerif = async (item) => {
    setRechecking(item.id);
    try {
      const token = localStorage.getItem('token');
      const url = item.kind === 'document'
        ? `${API_URL}/api/documents/${item.id}/recheck`
        : `${API_URL}/api/poses/${item.id}/recheck`;
      const res = await fetch(url, {
        credentials: 'include',
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push(`Vérification : ${data.verification?.status || 'mise à jour'}`, { tone: 'success' });
        await fetchRegistre();
      } else {
        push(data.message || "Re-vérification impossible.", { tone: 'danger' });
      }
    } catch (err) {
      push("Erreur réseau.", { tone: 'danger' });
    } finally {
      setRechecking(null);
    }
  };

  // 🗑️ Supprimer une entrée (pose OU document général). Route choisie selon item.kind.
  const supprimerPose = async (item) => {
    const estDoc = item.kind === 'document';
    const ref = estDoc
      ? (item.type_document || `doc #${item.id}`)
      : (item.batch_number || `pose #${item.id}`);
    const patient = `${item.first_name || ''} ${item.last_name || ''}`.trim();
    const libelle = estDoc ? `le document "${ref}"` : `la pose "${ref}"`;
    if (!window.confirm(`Supprimer ${libelle} du dossier de ${patient || 'ce patient'} ?\n\nLe fichier attaché sera également supprimé. Action irréversible.`)) {
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const url = estDoc ? `${API_URL}/api/documents/${item.id}` : `${API_URL}/api/poses/${item.id}`;
      const res = await fetch(url, {
        credentials: 'include',
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push(estDoc ? 'Document supprimé.' : 'Pose supprimée.', { tone: 'success' });
        await fetchRegistre();
      } else {
        push(data.message || "Suppression impossible.", { tone: 'danger' });
      }
    } catch (err) {
      push("Erreur réseau.", { tone: 'danger' });
    }
  };

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

  const filtered = registre.filter((item) => {
    if (!q) return true;
    const haystack = `${item.first_name || ''} ${item.last_name || ''} ${item.batch_number || ''}`.toLowerCase();
    return haystack.includes(q.toLowerCase());
  });

  const exporterPDF = () => {
    if (filtered.length === 0) {
      push("Aucune entrée à exporter.", { tone: 'warn' });
      return;
    }

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const userStr = localStorage.getItem('user');
    const user = userStr ? JSON.parse(userStr) : null;
    const dateExport = new Date().toLocaleString('fr-FR');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text("Registre de traçabilité — My Implant Passport", 14, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Praticien : ${user?.username || '—'}`, 14, 23);
    doc.text(`Édité le : ${dateExport}`, 14, 28);
    doc.text(`Nombre d'entrées : ${filtered.length}`, 14, 33);

    autoTable(doc, {
      startY: 40,
      head: [['Date pose', 'Patient', 'Dent', 'Lot', 'Péremption', 'Statut', 'Document']],
      body: filtered.map((item) => [
        formatDate(item.date_treatment),
        `${item.first_name || ''} ${item.last_name || ''}`.trim() || '—',
        item.tooth_palmer_number || '—',
        item.batch_number || '—',
        formatDate(item.expiry_date),
        item.b_failureswitch === 1 ? 'Échec' : 'Succès',
        item.attached_doc_url ? 'Oui' : 'Non',
      ]),
      styles: { fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [40, 80, 70], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 247, 246] },
    });

    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text(
        `Page ${i} / ${totalPages} · Document confidentiel — usage médical réglementé`,
        14,
        doc.internal.pageSize.getHeight() - 8
      );
    }

    const filename = `tracabilite-${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(filename);
    push("Export PDF généré.", { tone: 'success' });
  };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Traçabilité"
        subtitle="Journal réglementaire des poses, réceptions et contrôles · Conforme HDS"
        breadcrumbs={['Espace clinique', 'Traçabilité']}
        actions={
          <>
            <Button variant="secondary" leading={<Icon name="download" size={13} />} onClick={exporterPDF}>Export PDF</Button>
            <Button variant="secondary" leading={<Icon name="qr" size={13} />} onClick={() => navigate('/scanner-implant')}>Scanner code-barres</Button>
            <Button leading={<Icon name="plus" size={14} />} onClick={() => navigate('/ajouter-documents')}>Enregistrer un événement</Button>
          </>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Carte scanner décorative */}
        <Card>
          <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 28, alignItems: 'center' }}>
            <div style={{
              position: 'relative', aspectRatio: '4/3',
              background: 'var(--surface-3)',
              borderRadius: 12, overflow: 'hidden',
              border: '1px solid var(--border)',
            }}>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="qr" size={56} stroke="var(--ink-4)" />
              </div>
              <div style={{ position: 'absolute', inset: 18, border: '1.5px dashed var(--accent)', borderRadius: 8 }}>
                <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, background: 'var(--accent)', opacity: 0.6 }} />
              </div>
              <div style={{ position: 'absolute', top: 10, left: 10, fontSize: 10, fontFamily: 'var(--font-mono)', color: 'var(--ink-3)', letterSpacing: '0.05em' }}>SCAN · LIVE</div>
              <div style={{ position: 'absolute', bottom: 10, right: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 6, height: 6, borderRadius: 999, background: 'var(--accent)', animation: 'pulse 1.6s infinite' }} />
                <span className="mono" style={{ fontSize: 10, color: 'var(--ink-3)' }}>READY</span>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500, marginBottom: 4 }}>Saisie temps réel</div>
              <div className="serif" style={{ fontSize: 26, fontWeight: 500, letterSpacing: '-0.02em', marginBottom: 8 }}>Scannez l'étiquette UDI</div>
              <p style={{ color: 'var(--ink-3)', fontSize: 13.5, marginBottom: 18, lineHeight: 1.55, maxWidth: 480 }}>
                Pointez la caméra sur le code Datamatrix de l'emballage. La référence, le lot et la date de péremption sont reconnus automatiquement et reliés au dossier patient ouvert.
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button leading={<Icon name="qr" size={13} />} onClick={() => navigate('/scanner-implant')}>Activer la caméra</Button>
                <Button variant="secondary" leading={<Icon name="edit" size={13} />} onClick={() => navigate('/ajouter-documents')}>Saisie manuelle</Button>
              </div>
            </div>
          </div>
        </Card>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un patient ou un lot…" leading={<Icon name="search" size={14} />} style={{ width: 320 }} />
          <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
            <span className="mono" style={{ color: 'var(--accent)' }}>● </span>
            {chargement ? 'Synchronisation…' : `${filtered.length} entrée${filtered.length > 1 ? 's' : ''}`}
          </div>
        </div>

        <Card padded={false}>
          <div style={{
            display: 'grid', gridTemplateColumns: '110px 1.5fr 80px 1fr 1fr 110px 130px 50px',
            padding: '12px 20px',
            fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
            borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
          }}>
            <div>Date</div>
            <div>Patient</div>
            <div>Dent</div>
            <div>Lot</div>
            <div>Péremption</div>
            <div>Statut</div>
            <div>Document</div>
            <div></div>
          </div>

          {chargement ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement du registre…</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Aucun résultat trouvé.</div>
          ) : filtered.map((item, i) => {
            const estDoc = item.kind === 'document';
            const failed = item.b_failureswitch === 1;
            return (
              <div key={`${item.kind || 'pose'}-${item.id}-${i}`} style={{
                display: 'grid', gridTemplateColumns: '110px 1.5fr 80px 1fr 1fr 110px 130px 50px',
                padding: '14px 20px', fontSize: 13, alignItems: 'center',
                borderBottom: i === filtered.length - 1 ? 'none' : '1px solid var(--border)',
              }}>
                <div className="num" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{formatDate(item.date_treatment)}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.first_name} {item.last_name}
                  </div>
                  {/* Pour un doc général : on indique le type sous le nom (jamais dans la colonne Lot) */}
                  {estDoc && (
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', fontStyle: 'italic', marginTop: 2 }}>
                      {item.type_document || 'Document'}
                    </div>
                  )}
                </div>
                <div className="num serif" style={{ fontSize: 16, fontWeight: 500, color: 'var(--accent)' }}>{item.tooth_palmer_number || '—'}</div>
                <div className="mono" style={{ fontSize: 12 }}>
                  {item.batch_number === 'À COMPLÉTER'
                    ? <span style={{ color: 'var(--warn)', fontStyle: 'italic' }}>—</span>
                    : (item.batch_number || '—')}
                </div>
                <div className="num" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{formatDate(item.expiry_date)}</div>
                <div>
                  {estDoc
                    ? <Badge tone="default" dot>Document</Badge>
                    : item.batch_number === 'À COMPLÉTER'
                      ? <Badge tone="warn" dot>À compléter</Badge>
                      : failed ? <Badge tone="danger" dot>Échec</Badge> : <Badge tone="accent" dot>Succès</Badge>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {item.attached_doc_url ? (
                    <a href={`${API_URL}${item.attached_doc_url}?token=${localStorage.getItem('token')}`} target="_blank" rel="noopener noreferrer"
                       style={{ color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 500 }}>
                      <Icon name="file" size={13} /> Voir
                    </a>
                  ) : (
                    <span style={{ color: 'var(--ink-4)', fontSize: 12 }}>—</span>
                  )}
                  <DocVerificationBadge verification={item.doc_verification} compact />
                  {item.attached_doc_url && (() => {
                    const v = item.doc_verification && (typeof item.doc_verification === 'string' ? JSON.parse(item.doc_verification) : item.doc_verification);
                    const aBesoinRecheck = !v || v.status === 'erreur' || v.status === 'non_lisible';
                    if (!aBesoinRecheck) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => relancerVerif(item)}
                        disabled={rechecking === item.id}
                        style={{
                          marginTop: 2, padding: '3px 7px', fontSize: 11,
                          color: 'var(--accent)', background: 'transparent',
                          border: '1px solid var(--accent-border)', borderRadius: 5,
                          cursor: rechecking === item.id ? 'wait' : 'pointer',
                          alignSelf: 'flex-start',
                        }}
                      >
                        {rechecking === item.id ? 'Vérification…' : '↻ Re-vérifier'}
                      </button>
                    );
                  })()}
                </div>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <button
                    type="button"
                    onClick={() => supprimerPose(item)}
                    title={estDoc ? "Supprimer ce document" : "Supprimer cette pose"}
                    style={{
                      width: 30, height: 30, borderRadius: 7,
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      background: 'transparent', border: '1px solid var(--border-2)',
                      color: 'var(--danger)', cursor: 'pointer',
                      transition: 'background .12s, border-color .12s',
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--danger-bg)'; e.currentTarget.style.borderColor = 'var(--danger)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'var(--border-2)'; }}
                  >
                    <Icon name="trash" size={13} stroke="var(--danger)" />
                  </button>
                </div>
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}
