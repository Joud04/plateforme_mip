import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import Icon from '../components/Icon';
import { Button, Card, Badge, Avatar, IconButton, useToast } from '../components/primitives';
import { DocVerificationBadge } from '../components/DocVerification';
import { API_URL, apiLogout } from '../lib/api';

const CIVILITY_LABEL = { 1: 'M.', 2: 'Pr.', 3: 'Mme', 4: 'Dr.' };

export default function PatientPortal() {
  const navigate = useNavigate();
  const { push } = useToast();
  const [mesImplants, setMesImplants] = useState([]);
  const [profile, setProfile] = useState(null);
  const [articles, setArticles] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [theme, setTheme] = useState(() => localStorage.getItem('app-theme') || 'light');
  const [selectionDocs, setSelectionDocs] = useState(new Set());
  const [exportEnCours, setExportEnCours] = useState(false);

  const userStr = localStorage.getItem('user');
  const currentUser = userStr ? JSON.parse(userStr) : null;

  // 📧 Envoi de mon passeport implantaire par email (ex. : à un laboratoire ou un confrère).
  const [mailOpen, setMailOpen] = useState(false);
  const [mailDest, setMailDest] = useState('');
  const [mailBusy, setMailBusy] = useState(false);

  const envoyerMonPasseport = async (e) => {
    e.preventDefault();
    const dest = mailDest.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dest)) {
      push('Adresse email invalide.', { tone: 'warn' });
      return;
    }
    setMailBusy(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/patients/${currentUser?.f_syspatient}/passport/send`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ email: dest }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 202) {
        push(data.message || "Envoi impossible.", { tone: 'danger' });
        return;
      }
      push(data.sent ? `Passeport envoyé à ${dest}.` : "Email indisponible pour le moment.", { tone: data.sent ? 'success' : 'warn' });
      setMailOpen(false); setMailDest('');
    } catch {
      push('Serveur injoignable.', { tone: 'danger' });
    } finally {
      setMailBusy(false);
    }
  };

  useEffect(() => {
    const charger = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };

        const [resTrac, resProfile, resArt] = await Promise.all([
          fetch(`${API_URL}/api/tracabilite`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/user/profile`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/articles`, { credentials: 'include', headers }),
        ]);

        if (resTrac.ok) setMesImplants(await resTrac.json());
        if (resProfile.ok) setProfile(await resProfile.json());
        if (resArt.ok) setArticles(await resArt.json());
      } catch (err) {
        console.error('Erreur chargement portail :', err);
      } finally {
        setChargement(false);
      }
    };
    charger();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('app-theme', theme);
  }, [theme]);

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

  const handleLogout = async () => {
    await apiLogout();
    localStorage.clear();
    window.location.href = '/login';
  };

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
        zip.file(url.split('/').pop() || 'document', blob);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `mes-documents-${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      URL.revokeObjectURL(link.href);
      push(`${selectionDocs.size} document(s) téléchargé(s).`, { tone: 'success' });
      setSelectionDocs(new Set());
    } catch (err) {
      console.error(err);
      push("Erreur lors de la génération du ZIP.", { tone: 'danger' });
    } finally {
      setExportEnCours(false);
    }
  };

  const exporterCarteImplant = () => {
    if (mesImplants.length === 0) {
      push("Aucun implant à inclure dans la carte.", { tone: 'warn' });
      return;
    }
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const dateExport = new Date().toLocaleDateString('fr-FR');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text("Carte de Passeport Implantaire", 14, 18);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text("Document personnel — à conserver et présenter en cas de soins dentaires", 14, 24);
    doc.setTextColor(0);

    const fullName = `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() || currentUser?.username;
    const dob = profile?.date_birth ? new Date(profile.date_birth).toLocaleDateString('fr-FR') : '—';

    let y = 36;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text("Identité du patient", 14, y); y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Nom : ${fullName}`, 14, y); y += 5;
    doc.text(`Date de naissance : ${dob}`, 14, y); y += 5;
    doc.text(`Email : ${profile?.email || '—'}`, 14, y); y += 5;
    doc.text(`Téléphone : ${profile?.phone || '—'}`, 14, y); y += 8;

    if (profile?.docteur) {
      doc.setFont('helvetica', 'bold');
      doc.text("Praticien référent", 14, y); y += 6;
      doc.setFont('helvetica', 'normal');
      const civ = CIVILITY_LABEL[profile.docteur.civility] || '';
      doc.text(`${civ} ${profile.docteur.first_name || ''} ${profile.docteur.last_name || ''}`, 14, y); y += 5;
      if (profile.docteur.medical_assoc_number) { doc.text(`N° RPPS : ${profile.docteur.medical_assoc_number}`, 14, y); y += 5; }
      if (profile.docteur.email) { doc.text(`Email : ${profile.docteur.email}`, 14, y); y += 5; }
      y += 4;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text("Implants posés", 14, y); y += 4;

    autoTable(doc, {
      startY: y,
      head: [['Date pose', 'Dent (palmer)', 'N° de lot', 'Péremption', 'Statut']],
      body: mesImplants.map((im) => [
        formatDate(im.date_treatment),
        im.tooth_palmer_number || '—',
        im.batch_number || '—',
        formatDate(im.expiry_date),
        im.b_failureswitch === 1 ? 'Échec' : 'Succès',
      ]),
      styles: { fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [40, 80, 70], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 247, 246] },
    });

    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Édité le ${dateExport} · My Implant Passport`, 14, pageHeight - 10);

    doc.save(`carte-implant-${new Date().toISOString().slice(0, 10)}.pdf`);
    push("Carte téléchargée.", { tone: 'success' });
  };

  // === Calculs / agrégations ===
  const documents = mesImplants.filter((i) => i.attached_doc_url);
  const prochainePeremption = mesImplants
    .filter((i) => i.expiry_date)
    .map((i) => new Date(i.expiry_date))
    .sort((a, b) => a - b)[0];
  const joursAvantPeremption = prochainePeremption
    ? Math.ceil((prochainePeremption - new Date()) / 86400000)
    : null;
  const nbEchecs = mesImplants.filter((i) => i.b_failureswitch === 1).length;

  const fullName = profile
    ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim()
    : (currentUser?.username || '');

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '14px 32px', borderBottom: '1px solid var(--border)',
        background: 'var(--surface-2)', position: 'sticky', top: 0, zIndex: 10,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="logo-mark" size={28} />
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>MIP <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>· Mon espace santé</span></div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {articles.length > 0 && (
            <IconButton tooltip="Articles" onClick={() => navigate('/articles')}><Icon name="file" size={16} /></IconButton>
          )}
          <IconButton tooltip="Aide & contact" onClick={() => navigate('/feedback')}><Icon name="help" size={16} /></IconButton>
          <IconButton tooltip="Thème" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
          </IconButton>
          <IconButton tooltip="Profil" onClick={() => navigate('/profil')}><Icon name="user" size={16} /></IconButton>
          <IconButton tooltip="Paramètres" onClick={() => navigate('/parametres')}><Icon name="settings" size={16} /></IconButton>
          <IconButton tooltip="Déconnexion" onClick={handleLogout}><Icon name="logout" size={16} /></IconButton>
        </div>
      </div>

      <div className="page-fade" style={{ padding: 32, maxWidth: 1100, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* Bandeau de bienvenue */}
        <Card style={{ padding: 28, display: 'flex', alignItems: 'center', gap: 18, background: 'var(--accent-bg)', border: '1px solid var(--accent-border)' }}>
          <Avatar name={fullName || 'M'} size={60} />
          <div style={{ flex: 1 }}>
            <h1 className="serif" style={{ margin: 0, fontSize: 28, fontWeight: 500, letterSpacing: '-0.02em', color: 'var(--ink-1)' }}>
              Bonjour, {fullName.split(' ')[0] || 'cher patient'}
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--ink-2)', fontSize: 13.5 }}>
              Votre espace santé personnel — suivi d'implants, documents et passeport implantaire.
            </p>
          </div>
          <Icon name="shield-check" size={36} stroke="var(--accent)" />
        </Card>

        {/* KPIs */}
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
          <PatientKpi label="Implants posés" value={chargement ? '…' : mesImplants.filter((i) => i.b_failureswitch !== 1).length} icon="package" />
          <PatientKpi label="Documents" value={chargement ? '…' : documents.length} icon="file" />
          <PatientKpi
            label="Prochaine péremption"
            value={chargement ? '…' : (joursAvantPeremption !== null ? (joursAvantPeremption > 0 ? `${joursAvantPeremption}j` : 'Dépassée') : '—')}
            icon="calendar"
            tone={joursAvantPeremption !== null && joursAvantPeremption < 60 ? 'warn' : 'default'}
          />
          <PatientKpi label="Échecs reportés" value={chargement ? '…' : nbEchecs} icon="alert" tone={nbEchecs > 0 ? 'danger' : 'default'} />
        </div>

        {/* Mon profil + Mon dentiste */}
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <Card>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Identité</div>
                <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 2 }}>Mon profil</div>
              </div>
              <Button variant="ghost" size="sm" leading={<Icon name="edit" size={12} />} onClick={() => navigate('/profil')}>Modifier</Button>
            </div>
            <ProfileRow icon="user" label="Nom" value={fullName || '—'} />
            <ProfileRow icon="mail" label="Email" value={profile?.email || currentUser?.email || '—'} />
            <ProfileRow icon="phone" label="Téléphone" value={profile?.phone || '—'} />
            <ProfileRow icon="calendar" label="Naissance" value={profile?.date_birth ? formatDate(profile.date_birth) : '—'} />
            <ProfileRow icon="home" label="Adresse" value={[profile?.address, profile?.city].filter(Boolean).join(', ') || '—'} />
          </Card>

          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Suivi</div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 2 }}>Mon praticien référent</div>
            </div>
            {profile?.docteur ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, padding: 12, background: 'var(--surface-2)', borderRadius: 10 }}>
                  <Avatar name={`${profile.docteur.first_name || ''} ${profile.docteur.last_name || ''}`} size={42} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 500 }}>
                      {CIVILITY_LABEL[profile.docteur.civility] || ''} {profile.docteur.first_name} {profile.docteur.last_name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Praticien référent</div>
                  </div>
                </div>
                <ProfileRow icon="mail" label="Email" value={profile.docteur.email || '—'} />
                <ProfileRow icon="shield" label="N° RPPS" value={profile.docteur.medical_assoc_number || '—'} />
              </>
            ) : (
              <div style={{ padding: '20px 0', textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
                Aucun praticien référent associé à votre dossier.
              </div>
            )}
          </Card>
        </div>

        {/* Passeport implantaire */}
        <div>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Mon dossier</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Passeport implantaire</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="secondary" leading={<Icon name="download" size={13} />} onClick={exporterCarteImplant}>Télécharger ma carte</Button>
              {/* 📧 Transmettre mon passeport à un laboratoire, un praticien ou un proche. */}
              <Button variant="secondary" leading={<Icon name="mail" size={13} />} onClick={() => setMailOpen(true)}>Envoyer par mail</Button>
            </div>
          </div>

          {mailOpen && (
            <form onSubmit={envoyerMonPasseport} style={{ marginBottom: 12, padding: 14, background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="email" required value={mailDest} onChange={(e) => setMailDest(e.target.value)}
                placeholder="destinataire@exemple.fr" maxLength={120}
                style={{ flex: '1 1 240px', height: 36, padding: '0 12px', background: 'var(--surface)', color: 'var(--ink-1)', border: '1px solid var(--border-2)', borderRadius: 8, fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
              />
              <Button type="submit" disabled={mailBusy} leading={<Icon name="share" size={13} />}>{mailBusy ? 'Envoi…' : 'Envoyer'}</Button>
              <Button type="button" variant="secondary" onClick={() => setMailOpen(false)}>Annuler</Button>
            </form>
          )}

          <Card padded={false}>
            <div style={{
              display: 'grid', gridTemplateColumns: '110px 80px 1fr 1fr 100px 110px',
              padding: '12px 20px',
              fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
              borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
            }}>
              <div>Date</div>
              <div>Dent</div>
              <div>Lot</div>
              <div>Péremption</div>
              <div>Statut</div>
              <div>Document</div>
            </div>

            {chargement ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement de votre dossier…</div>
            ) : mesImplants.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Aucun implant n'est enregistré dans votre dossier.</div>
            ) : mesImplants.map((item, i) => {
              const failed = item.b_failureswitch === 1;
              return (
                <div key={i} style={{
                  display: 'grid', gridTemplateColumns: '110px 80px 1fr 1fr 100px 110px',
                  padding: '14px 20px', fontSize: 13, alignItems: 'center',
                  borderBottom: i === mesImplants.length - 1 ? 'none' : '1px solid var(--border)',
                }}>
                  <div className="num" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{formatDate(item.date_treatment)}</div>
                  <div className="num serif" style={{ fontSize: 18, fontWeight: 500, color: 'var(--accent)' }}>{item.tooth_palmer_number || '—'}</div>
                  <div className="mono" style={{ fontSize: 12 }}>{item.batch_number || '—'}</div>
                  <div className="num" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{formatDate(item.expiry_date)}</div>
                  <div>{failed ? <Badge tone="danger" dot>Échec</Badge> : <Badge tone="accent" dot>Succès</Badge>}</div>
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
                  </div>
                </div>
              );
            })}
          </Card>
        </div>

        {/* Documents */}
        {documents.length > 0 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Archives</div>
                <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Mes documents</div>
              </div>
              {selectionDocs.size > 0 && (
                <Button variant="secondary" leading={<Icon name="download" size={13} />} onClick={exporterDocsZip} disabled={exportEnCours}>
                  {exportEnCours ? 'Génération…' : `Télécharger ZIP (${selectionDocs.size})`}
                </Button>
              )}
            </div>

            <Card padded={false}>
              {documents.map((d, i) => {
                const url = d.attached_doc_url;
                const selected = selectionDocs.has(url);
                return (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '14px 20px',
                    borderTop: i === 0 ? 'none' : '1px solid var(--border)',
                  }}>
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleDoc(url)}
                      style={{ cursor: 'pointer', accentColor: 'var(--accent)', width: 16, height: 16 }}
                    />
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: 'var(--surface-3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="file" size={16} stroke="var(--ink-2)" />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>{d.comment || 'Document médical'}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>
                        {formatDate(d.date_treatment)} · Lot {d.batch_number || '—'}
                      </div>
                    </div>
                    <a href={`${API_URL}${url}?token=${localStorage.getItem('token')}`} target="_blank" rel="noopener noreferrer"
                       style={{ color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 500 }}>
                      <Icon name="download" size={13} /> Télécharger
                    </a>
                  </div>
                );
              })}
            </Card>
          </div>
        )}

        {/* Articles / conseils */}
        {articles.length > 0 && (
          <div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Ressources</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Conseils & best practices</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
              {articles.slice(0, 3).map((a) => (
                <Card
                  key={a.id}
                  onClick={() => navigate(`/articles/${a.id}`)}
                  style={{ cursor: 'pointer', padding: 16, transition: 'transform .15s, box-shadow .15s' }}
                  onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; }}
                >
                  {a.category && <Badge tone="accent" style={{ marginBottom: 8 }}>{a.category}</Badge>}
                  <div className="serif" style={{ fontSize: 16, fontWeight: 500, marginBottom: 6, lineHeight: 1.3 }}>{a.title}</div>
                  {a.excerpt && (
                    <div style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.5 }}>
                      {a.excerpt.length > 90 ? a.excerpt.slice(0, 90) + '…' : a.excerpt}
                    </div>
                  )}
                </Card>
              ))}
            </div>
            {articles.length > 3 && (
              <div style={{ marginTop: 10, textAlign: 'center' }}>
                <Button variant="ghost" size="sm" onClick={() => navigate('/articles')}>Voir tous les articles ({articles.length}) →</Button>
              </div>
            )}
          </div>
        )}

        {/* Bloc aide */}
        <Card style={{ padding: 22, background: 'var(--surface-2)', border: '1px dashed var(--border-2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 42, height: 42, borderRadius: 10, background: 'var(--accent-bg)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon name="help" size={20} />
            </div>
            <div style={{ flex: 1 }}>
              <div className="serif" style={{ fontSize: 16, fontWeight: 500 }}>Une question, un souci ?</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>L'équipe MIP est à votre écoute pour toute question liée à votre dossier.</div>
            </div>
            <Button variant="primary" leading={<Icon name="mail" size={13} />} onClick={() => navigate('/feedback')}>Contacter l'équipe</Button>
          </div>
        </Card>

        <div style={{ textAlign: 'center', padding: '20px 0', fontSize: 11.5, color: 'var(--ink-4)' }}>
          My Implant Passport · Vos données sont stockées de façon sécurisée et conforme HDS.
        </div>
      </div>
    </div>
  );
}

function PatientKpi({ label, value, icon, tone = 'default' }) {
  const tones = {
    default: { bg: 'var(--accent-bg)', fg: 'var(--accent)' },
    warn:    { bg: 'var(--warn-bg)',   fg: 'var(--warn)' },
    danger:  { bg: 'var(--danger-bg)', fg: 'var(--danger)' },
  };
  const t = tones[tone] || tones.default;
  return (
    <Card style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 36, height: 36, borderRadius: 9, background: t.bg, color: t.fg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon name={icon} size={16} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{label}</div>
        <div className="num serif" style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em', marginTop: 2, color: tone !== 'default' ? t.fg : 'var(--ink-1)' }}>
          {value}
        </div>
      </div>
    </Card>
  );
}

function ProfileRow({ icon, label, value }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: '1px solid var(--border)', fontSize: 12.5 }}>
      <Icon name={icon} size={13} stroke="var(--ink-3)" />
      <div style={{ color: 'var(--ink-3)', width: 90 }}>{label}</div>
      <div style={{ flex: 1, color: 'var(--ink-1)', textAlign: 'right', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</div>
    </div>
  );
}
