import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input, BackButton, useToast } from '../components/primitives';
import { DocVerificationBadge } from '../components/DocVerification';
import { API_URL } from '../lib/api';

// 🛡️ Parse tolérant du champ doc_verification (peut arriver en objet, en JSON string,
//    ou en chaîne corrompue). Ne jette JAMAIS — renvoie null si illisible.
function parseVerification(v) {
  if (!v) return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return null; }
}

const wfSelectStyle = {
  width: '100%', padding: '10px 12px',
  background: 'var(--surface)', color: 'var(--ink-1)',
  border: '1px solid var(--border-2)', borderRadius: 8,
  fontSize: 13, height: 38, outline: 'none',
};

export default function Tracabilite({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [registre, setRegistre] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [q, setQ] = useState('');
  const [rechecking, setRechecking] = useState(null); // id de la pose en cours de re-vérif

  // 📤 Partage d'un acte vers un laboratoire de prothèse (ou un contact).
  const [shareItem, setShareItem] = useState(null);
  const [shareEmail, setShareEmail] = useState('');

  // 🔗 Workflow indépendant : relier une référence de stock à un patient (existant ou nouveau).
  const [stock, setStock] = useState([]);
  const [patients, setPatients] = useState([]);
  const [wfImplant, setWfImplant] = useState('');
  const [wfPatient, setWfPatient] = useState('');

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

  // Charge le stock (références reliables) + la liste patients pour le workflow.
  useEffect(() => {
    const charger = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };
        const [resStock, resPat] = await Promise.all([
          fetch(`${API_URL}/api/biomateriaux`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/patients`, { credentials: 'include', headers }),
        ]);
        if (resStock.ok) setStock(await resStock.json());
        if (resPat.ok) setPatients(await resPat.json());
      } catch (e) { console.error('Chargement workflow traçabilité', e); }
    };
    charger();
  }, []);

  // Références de stock dédupliquées (une entrée par implant) pour le sélecteur.
  const implantsStock = Array.from(
    new Map(stock.filter((s) => s.implant_id).map((s) => [s.implant_id, s])).values()
  );

  // ▶️ Relier la référence sélectionnée au patient choisi → écran d'enregistrement pré-rempli.
  const relierAuPatient = () => {
    if (!wfPatient) { push('Sélectionnez un patient (ou créez-en un).', { tone: 'warn' }); return; }
    const suffixe = wfImplant ? `&implant=${wfImplant}` : '';
    navigate(`/ajouter-documents?patient=${wfPatient}${suffixe}`);
  };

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
    } catch {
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
    } catch {
      push("Erreur réseau.", { tone: 'danger' });
    }
  };

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

  // 📤 Ouvre la modale de partage pré-remplie pour l'acte choisi.
  const ouvrirPartage = (item) => {
    setShareItem(item);
    setShareEmail('');
  };

  // 📤 Envoie l'acte au laboratoire via le client mail (aucune dépendance backend).
  //    Le corps inclut un résumé de l'acte + le lien sécurisé du passeport patient.
  const partagerAuLabo = (e) => {
    e.preventDefault();
    const email = shareEmail.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      push('Adresse email du laboratoire invalide.', { tone: 'warn' });
      return;
    }
    const it = shareItem;
    const patient = `${it.first_name || ''} ${it.last_name || ''}`.trim() || 'Patient';
    const lienPasseport = it.f_syspatient ? `${window.location.origin}/passport/view/${it.f_syspatient}` : null;
    const lignes = [
      `Bonjour,`,
      ``,
      `Dans le cadre d'un acte prothétique, voici les informations de traçabilité :`,
      `• Patient : ${patient}`,
      `• Dent (FDI) : ${it.tooth_palmer_number || '—'}`,
      `• Référence / lot : ${it.batch_number || '—'}`,
      `• Date de pose : ${formatDate(it.date_treatment)}`,
      lienPasseport ? `` : null,
      lienPasseport ? `Passeport implantaire sécurisé : ${lienPasseport}` : null,
      ``,
      `Cordialement,`,
    ].filter((l) => l !== null);
    const sujet = encodeURIComponent(`[MIP] Acte de traçabilité — ${patient}`);
    const corps = encodeURIComponent(lignes.join('\n'));
    window.location.href = `mailto:${email}?subject=${sujet}&body=${corps}`;
    push('Ouverture de votre client mail…', { tone: 'success' });
    setShareItem(null);
  };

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
            <BackButton />
            <Button variant="secondary" leading={<Icon name="download" size={13} />} onClick={exporterPDF}>Export PDF</Button>
            {/* 📎 Ancien « ajouter un événement » → icône d'upload explicite + libellé « Document ». */}
            <Button variant="secondary" leading={<Icon name="upload" size={14} />} onClick={() => navigate('/ajouter-documents')} title="Téléverser un document de traçabilité">Document</Button>
            {/* 🔦 Bouton "Scanner" = élément le plus visible : grand, accent, hover contrasté.
                 La couleur suit le thème de la section active (--accent). */}
            <button
              type="button"
              onClick={() => navigate('/scanner-implant')}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 10,
                padding: '13px 22px', fontSize: 15, fontWeight: 600,
                color: '#fff', background: 'var(--accent)',
                border: 'none', borderRadius: 10, cursor: 'pointer',
                boxShadow: '0 6px 18px -6px var(--accent)',
                transition: 'transform .12s, box-shadow .15s, filter .15s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-2px) scale(1.02)'; e.currentTarget.style.filter = 'brightness(1.08)'; e.currentTarget.style.boxShadow = '0 10px 24px -6px var(--accent)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.filter = 'none'; e.currentTarget.style.boxShadow = '0 6px 18px -6px var(--accent)'; }}
            >
              <Icon name="scan" size={18} stroke="#fff" />
              Scanner
            </button>
          </>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* 🔗 Module de traçabilité indépendant : relie une référence de STOCK à un patient.
             Double workflow : patient existant OU création d'un nouveau patient. */}
        <Card>
          <div style={{ marginBottom: 6 }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Nouvel événement de traçabilité</div>
            <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Relier un implant à un patient</div>
          </div>
          <p style={{ color: 'var(--ink-3)', fontSize: 13, margin: '0 0 16px', lineHeight: 1.55, maxWidth: 620 }}>
            Choisissez une référence de votre stock puis le patient concerné. Le patient n'existe pas encore ? Créez son dossier en un clic.
          </p>
          <div className="wf-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 12, alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Référence de stock</label>
              <select value={wfImplant} onChange={(e) => setWfImplant(e.target.value)} style={wfSelectStyle}>
                <option value="">— Choisir un implant —</option>
                {implantsStock.map((s) => (
                  <option key={s.implant_id} value={s.implant_id}>
                    {s.reference_implant}{s.marque ? ` · ${s.marque}` : ''}{s.description ? ` · ${String(s.description).slice(0, 30)}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Patient</label>
              <select value={wfPatient} onChange={(e) => setWfPatient(e.target.value)} style={wfSelectStyle}>
                <option value="">— Choisir un patient —</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button leading={<Icon name="arrow-right" size={13} />} onClick={relierAuPatient}>Relier</Button>
              <Button variant="secondary" leading={<Icon name="plus" size={13} />} onClick={() => navigate('/ajouter-patient')}>Nouveau patient</Button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <Button variant="ghost" size="sm" leading={<Icon name="qr" size={13} />} onClick={() => navigate('/scanner-implant')}>Scanner une étiquette</Button>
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
          <div className="table-scroll">
          <div style={{
            display: 'grid', gridTemplateColumns: '110px 1.5fr 80px 1fr 1fr 110px 130px 120px',
            padding: '12px 20px', minWidth: 860,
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
            <div>Actions</div>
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
                display: 'grid', gridTemplateColumns: '110px 1.5fr 80px 1fr 1fr 110px 130px 120px',
                padding: '14px 20px', fontSize: 13, alignItems: 'center', minWidth: 860,
                borderBottom: i === filtered.length - 1 ? 'none' : '1px solid var(--border)',
              }}>
                <div className="num" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{formatDate(item.date_treatment)}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.first_name} {item.last_name}
                  </div>
                  {/* Pour un doc général : on indique le type sous le nom (jamais dans la colonne Lot).
                      2ᵉ ligne strictement non-cliquable / non-sélectionnable (demande client). */}
                  {estDoc && (
                    <div style={{ fontSize: 11, color: 'var(--ink-3)', fontStyle: 'italic', marginTop: 2, pointerEvents: 'none', userSelect: 'none' }}>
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
                    // 🛡️ Parsing défensif : une chaîne doc_verification malformée ne doit JAMAIS
                    //    casser le rendu du registre (bug de scan/traçabilité). On tolère l'échec.
                    const v = parseVerification(item.doc_verification);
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
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6 }}>
                  {/* 📤 Partager l'acte avec un laboratoire de prothèse — sur CHAQUE entrée. */}
                  <button
                    type="button"
                    onClick={() => ouvrirPartage(item)}
                    title="Partager avec un laboratoire"
                    style={{
                      width: 30, height: 30, borderRadius: 7,
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      background: 'transparent', border: '1px solid var(--border-2)',
                      color: 'var(--accent)', cursor: 'pointer',
                      transition: 'background .12s, border-color .12s',
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--accent-bg)'; e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'var(--border-2)'; }}
                  >
                    <Icon name="share" size={13} stroke="var(--accent)" />
                  </button>
                  {/* 🔒 Documents immuables : pas de suppression. Le bouton n'apparaît que
                       pour les poses (kind='pose'). Pour un document → cadenas en lecture seule. */}
                  {estDoc ? (
                    <span title="Document définitif — non modifiable" style={{ color: 'var(--ink-4)', display: 'inline-flex' }}>
                      <Icon name="lock" size={13} />
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => supprimerPose(item)}
                      title="Supprimer cette pose"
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
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </Card>
      </div>

      {/* 📤 Modale de partage vers un laboratoire de prothèse */}
      {shareItem && (
        <div onClick={() => setShareItem(null)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
        }}>
          <Card onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460, width: '100%' }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Partage sécurisé</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Partager avec un laboratoire</div>
            </div>
            <div style={{
              background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8,
              padding: '10px 14px', marginBottom: 14, fontSize: 12.5, color: 'var(--ink-2)',
            }}>
              <div><strong>{shareItem.first_name} {shareItem.last_name}</strong></div>
              <div style={{ color: 'var(--ink-3)', marginTop: 2 }}>
                Dent {shareItem.tooth_palmer_number || '—'} · Lot {shareItem.batch_number || '—'} · {formatDate(shareItem.date_treatment)}
              </div>
            </div>
            <form onSubmit={partagerAuLabo}>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
                Email du laboratoire de prothèse *
              </label>
              <Input
                type="email"
                value={shareEmail}
                onChange={(e) => setShareEmail(e.target.value)}
                placeholder="labo@prothese.fr"
                leading={<Icon name="mail" size={14} />}
                list="labo-contacts"
                required
                autoFocus
                style={{ marginBottom: 6 }}
              />
              {/* Contacts pré-identifiés (suggestions) */}
              <datalist id="labo-contacts">
                <option value="labo@prothese.fr" />
                <option value="commandes@laboratoire-dentaire.fr" />
              </datalist>
              <p style={{ fontSize: 11.5, color: 'var(--ink-3)', margin: '0 0 16px' }}>
                Un email pré-rempli (résumé de l'acte + lien du passeport sécurisé) s'ouvrira dans votre messagerie.
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <Button type="button" variant="secondary" onClick={() => setShareItem(null)}>Annuler</Button>
                <Button type="submit" leading={<Icon name="share" size={14} />}>Partager</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
