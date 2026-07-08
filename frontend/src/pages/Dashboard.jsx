import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, BarChart, Bar, CartesianGrid } from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Sparkline, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function Dashboard({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [stats, setStats] = useState({ patientsTotal: 0, posesTotal: 0, docsTotal: 0, docsVerifies: 0 });
  const [recentPatients, setRecentPatients] = useState([]);
  const [posesMensuelles, setPosesMensuelles] = useState([]);
  const [topImplants, setTopImplants] = useState([]);
  const [chargement, setChargement] = useState(true);

  const userStr = localStorage.getItem('user');
  const currentUser = userStr ? JSON.parse(userStr) : null;
  const isAdmin = currentUser && !currentUser.f_sysdoctor && !currentUser.f_syspatient;
  const role = currentUser?.f_sysdoctor ? 'Praticien' : (isAdmin ? 'Administrateur' : 'Patient');
  const displayName = currentUser?.username || 'utilisateur';

  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { 'Authorization': `Bearer ${token}` };
        // 🧹 Le stock et les alertes critiques ne sont plus chargés sur l'accueil
        //    (déplacés sur la page Gestion Stock pour désencombrer le tableau de bord).
        const [resP, resPoses, resTop, resTrac] = await Promise.all([
          fetch(`${API_URL}/api/patients`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/stats/poses-mensuelles`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/stats/top-implants`, { credentials: 'include', headers }),
          fetch(`${API_URL}/api/tracabilite`, { credentials: 'include', headers }),
        ]);
        const pData = resP.ok ? await resP.json() : [];
        const posesData = resPoses.ok ? await resPoses.json() : [];
        const topData = resTop.ok ? await resTop.json() : [];
        const tracData = resTrac.ok ? await resTrac.json() : [];

        const avecDoc = tracData.filter((t) => t.attached_doc_url);
        const docsVerifies = avecDoc.filter((t) => {
          if (!t.doc_verification) return false;
          const v = typeof t.doc_verification === 'string' ? JSON.parse(t.doc_verification) : t.doc_verification;
          return v && (v.status === 'ok' || v.status === 'partial');
        }).length;
        const posesTotal = posesData.reduce((sum, d) => sum + (d.nombre || 0), 0);

        setStats({
          patientsTotal: pData.length,
          posesTotal,
          docsTotal: avecDoc.length,
          docsVerifies,
        });
        setRecentPatients(pData.slice(0, 5));
        setPosesMensuelles(posesData.map((d) => ({
          mois: new Date(d.mois + '-01').toLocaleDateString('fr-FR', { month: 'short' }),
          poses: d.nombre,
        })));
        setTopImplants(topData);
      } finally {
        setChargement(false);
      }
    };
    fetchData();
  }, []);

  // 📈 Sparklines dérivées des vraies données (poses mensuelles renvoyées par l'API)
  const sparkPoses = posesMensuelles.map((p) => p.poses);

  // 📥 Export PDF du rapport synthétique (KPIs + top implants + poses mensuelles)
  const exporterRapport = () => {
    if (chargement) {
      push('Données encore en chargement, réessayez dans un instant.', { tone: 'warn' });
      return;
    }
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const dateExport = new Date().toLocaleString('fr-FR');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text("Rapport d'activité — My Implant Passport", 14, 18);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Édité le ${dateExport} · ${role} : ${displayName}`, 14, 24);
    doc.setTextColor(0);

    autoTable(doc, {
      startY: 32,
      head: [['Indicateur', 'Valeur']],
      body: [
        ['Patients suivis', String(stats.patientsTotal)],
        ["Poses d'implants (12 mois)", String(stats.posesTotal)],
        ['Documents tracés', String(stats.docsTotal)],
        ['Documents vérifiés OCR', String(stats.docsVerifies)],
      ],
      styles: { fontSize: 10, cellPadding: 3 },
      headStyles: { fillColor: [40, 80, 70], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 247, 246] },
    });

    if (posesMensuelles.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text("Poses d'implants — 12 derniers mois", 14, doc.lastAutoTable.finalY + 12);
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 16,
        head: [['Mois', 'Nombre de poses']],
        body: posesMensuelles.map((p) => [p.mois, String(p.poses)]),
        styles: { fontSize: 10, cellPadding: 2.5 },
        headStyles: { fillColor: [40, 80, 70], textColor: 255 },
      });
    }

    if (topImplants.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text("Top 5 références posées", 14, doc.lastAutoTable.finalY + 12);
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 16,
        head: [['Référence', 'Description', 'Poses']],
        body: topImplants.map((t) => [t.reference || '—', (t.summary || '').slice(0, 60), String(t.nombre)]),
        styles: { fontSize: 10, cellPadding: 2.5 },
        headStyles: { fillColor: [40, 80, 70], textColor: 255 },
      });
    }

    doc.save(`rapport-${new Date().toISOString().slice(0, 10)}.pdf`);
    push("Rapport PDF généré.", { tone: 'success' });
  };

  const today = new Date();
  const dayLabel = today.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title={`Bonjour, ${displayName}`}
        subtitle={`${dayLabel} · ${role}`}
        actions={
          <>
            <Button variant="secondary" leading={<Icon name="download" size={14} />} onClick={exporterRapport}>Exporter</Button>
            <Button variant="secondary" leading={<Icon name="scan" size={14} />} onClick={() => navigate('/scanner-implant')}>Scanner</Button>
            <Button leading={<Icon name="plus" size={14} />} onClick={() => navigate('/ajouter-patient')}>Nouveau patient</Button>
          </>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 24 }}>

        {/* Raccourcis — grandes cartes d'action à fort contraste, placées en tête
            pour un accès primaire immédiat (demande client : « remonter + rendre
            plus visibles les boutons d'actions rapides »). */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Raccourcis</div>
              <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2 }}>Actions rapides</div>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>⌘K pour la recherche</span>
          </div>
          <div className="grid-quick" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
            {[
              { label: 'Ajouter patient',  desc: 'Créer un dossier',        icon: 'users',   primaire: true,  action: () => navigate('/ajouter-patient') },
              { label: 'Scanner implant',  desc: 'Lecture QR / douchette',  icon: 'qr',      primaire: false, action: () => navigate('/scanner-implant') },
              { label: 'Ajouter document', desc: 'Fiche de pose, radio…',   icon: 'file',    primaire: false, action: () => navigate('/ajouter-documents') },
              { label: 'Voir le stock',    desc: 'Lots & réceptions',       icon: 'package', primaire: false, action: () => navigate('/gestion-stock') },
            ].map((q, i) => (
              <button key={i} onClick={q.action} style={{
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 14,
                padding: '22px 20px', minHeight: 130,
                background: q.primaire ? 'var(--accent)' : 'var(--surface)',
                border: q.primaire ? '1px solid var(--accent)' : '1px solid var(--border-2)',
                borderRadius: 'var(--radius)',
                color: q.primaire ? '#fff' : 'var(--ink-1)',
                cursor: 'pointer', textAlign: 'left',
                boxShadow: 'var(--shadow-1)',
                transition: 'transform .12s, box-shadow .15s, border-color .15s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-3px)'; e.currentTarget.style.boxShadow = 'var(--shadow-pop)'; if (!q.primaire) e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = 'var(--shadow-1)'; if (!q.primaire) e.currentTarget.style.borderColor = 'var(--border-2)'; }}
              >
                <div style={{
                  width: 46, height: 46, borderRadius: 12,
                  background: q.primaire ? 'rgba(255,255,255,0.18)' : 'var(--accent-bg)',
                  color: q.primaire ? '#fff' : 'var(--accent)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon name={q.icon} size={22} />
                </div>
                <div style={{ width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em' }}>{q.label}</span>
                    <Icon name="arrow-up-right" size={16} stroke={q.primaire ? '#fff' : 'var(--ink-3)'} />
                  </div>
                  <div style={{ fontSize: 12, marginTop: 3, color: q.primaire ? 'rgba(255,255,255,0.82)' : 'var(--ink-3)' }}>{q.desc}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* KPI row */}
        <div className="grid-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
          <KpiCard
            label="Patients suivis"
            value={chargement ? '…' : stats.patientsTotal.toLocaleString('fr-FR')}
            delta={chargement ? '' : 'Tous patients'}
            trend="up" spark={sparkPoses} icon="users"
          />
          <KpiCard
            label="Poses (12 mois)"
            value={chargement ? '…' : stats.posesTotal}
            delta="implants posés"
            trend="up" spark={sparkPoses} icon="scan"
          />
          <KpiCard
            label="Documents tracés"
            value={chargement ? '…' : stats.docsTotal}
            delta="dossiers patients"
            trend="up" spark={sparkPoses} icon="file"
          />
          <KpiCard
            label="Docs vérifiés OCR"
            value={chargement ? '…' : (stats.docsTotal > 0 ? `${Math.round((stats.docsVerifies / stats.docsTotal) * 100)}%` : '—')}
            delta={chargement ? '' : `${stats.docsVerifies}/${stats.docsTotal} document${stats.docsTotal > 1 ? 's' : ''}`}
            trend="up" spark={sparkPoses} icon="shield-check"
          />
        </div>

        {/* Bouton Admin */}
        {isAdmin && (
          <Card
            onClick={() => navigate('/admin')}
            style={{
              cursor: 'pointer',
              padding: 20,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              background: 'var(--accent-bg)',
              border: '1px solid var(--accent-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--surface)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="shield-check" size={18} />
              </div>
              <div>
                <div className="serif" style={{ fontSize: 18, fontWeight: 500, color: 'var(--ink-1)' }}>Panneau de Super-Administration</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>Gérer les utilisateurs et le catalogue mondial d'implants</div>
              </div>
            </div>
            <Icon name="arrow-right" size={16} stroke="var(--accent)" />
          </Card>
        )}

        {/* Graphiques d'activité */}
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16 }}>
          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>12 derniers mois</div>
              <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Poses d'implants</div>
            </div>
            {posesMensuelles.length === 0 ? (
              <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
                Aucune pose enregistrée sur les 12 derniers mois.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={posesMensuelles}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="mois" stroke="var(--ink-3)" fontSize={11} />
                  <YAxis stroke="var(--ink-3)" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }} />
                  <Line type="monotone" dataKey="poses" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </Card>

          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Classement</div>
              <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Top références</div>
            </div>
            {topImplants.length === 0 ? (
              <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
                Pas encore de données suffisantes.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={topImplants} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" stroke="var(--ink-3)" fontSize={11} allowDecimals={false} />
                  <YAxis type="category" dataKey="reference" stroke="var(--ink-3)" fontSize={11} width={70} />
                  <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }} />
                  <Bar dataKey="nombre" fill="var(--accent)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>
        </div>

        {/* Patients récents + Raccourcis */}
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
          <Card padded={false}>
            <div style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Vue rapide</div>
                <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Patients récents</div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/patients')}>Tout voir →</Button>
            </div>
            {chargement ? (
              <div style={{ padding: 28, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement…</div>
            ) : recentPatients.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center', color: 'var(--ink-3)' }}>Aucun patient pour le moment.</div>
            ) : (
              recentPatients.map((p) => (
                <div key={p.id} onClick={() => navigate(`/patients/${p.id}`)}
                  style={{
                    display: 'grid', gridTemplateColumns: 'auto 1fr auto auto',
                    gap: 14, alignItems: 'center',
                    padding: '12px 20px',
                    borderTop: '1px solid var(--border)',
                    cursor: 'pointer',
                    transition: 'background .12s',
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-2)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                >
                  <div style={{ width: 30, height: 30, borderRadius: 7, background: 'var(--surface-3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="user" size={14} stroke="var(--ink-2)" />
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-1)' }}>
                      {p.first_name} {p.last_name}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>
                      {p.email || '—'}
                    </div>
                  </div>
                  <div className="num" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                    ID #{p.id}
                  </div>
                  <Icon name="chevron-right" size={14} stroke="var(--ink-3)" />
                </div>
              ))
            )}
          </Card>

          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Aujourd'hui</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Activité</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Stat label="Patients dans la base" value={chargement ? '…' : stats.patientsTotal} />
              <Stat label="Poses d'implants (12 mois)" value={chargement ? '…' : stats.posesTotal} />
              <Stat label="Documents tracés" value={chargement ? '…' : stats.docsTotal} />
              <Stat label="Documents vérifiés OCR" value={chargement ? '…' : stats.docsVerifies} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, delta, trend, spark, icon, tone = 'accent', onClick }) {
  return (
    <Card
      onClick={onClick}
      style={{ padding: 18, cursor: onClick ? 'pointer' : 'default' }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--ink-3)' }}>
          <Icon name={icon} size={13} />
          {label}
        </div>
        <Icon name="more" size={14} stroke="var(--ink-4)" />
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div className="num serif" style={{ fontSize: 32, fontWeight: 500, letterSpacing: '-0.02em', lineHeight: 1, color: 'var(--ink-1)' }}>{value}</div>
          <div style={{ fontSize: 11.5, color: trend === 'warn' ? 'var(--warn)' : 'var(--ink-3)', marginTop: 8, display: 'flex', alignItems: 'center', gap: 4 }}>
            {trend === 'up' && <Icon name="trend-up" size={11} stroke="var(--accent)" />}
            {trend === 'warn' && <Icon name="alert" size={11} />}
            {delta}
          </div>
        </div>
        <Sparkline data={spark} color={tone === 'warn' ? 'var(--warn)' : 'var(--accent)'} width={88} height={32} />
      </div>
    </Card>
  );
}

function Stat({ label, value, tone = 'default' }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid var(--border)' }}>
      <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{label}</span>
      <span className="num" style={{ fontSize: 14, fontWeight: 600, color: tone === 'warn' ? 'var(--warn)' : 'var(--ink-1)' }}>{value}</span>
    </div>
  );
}
