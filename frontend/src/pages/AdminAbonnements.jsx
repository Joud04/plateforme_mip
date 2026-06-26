import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

// 👑 Page admin /admin/abonnements — gestion centralisée des abonnements docteurs.
//    L'admin voit la liste de tous les praticiens avec leur statut, peut activer
//    un abonnement (après réception du paiement bancaire), exempter un compte,
//    ou annuler un abonnement.
export default function AdminAbonnements({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [rows, setRows] = useState([]);
  const [plans, setPlans] = useState({});
  const [chargement, setChargement] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [actionEnCours, setActionEnCours] = useState(null);
  const [mandatDetail, setMandatDetail] = useState(null);  // mandat affiché dans la modal

  const charger = async () => {
    setChargement(true);
    try {
      const [resRows, resPlans] = await Promise.all([
        fetch(`${API_URL}/api/admin/subscriptions`, { credentials: 'include' }),
        fetch(`${API_URL}/api/subscription/plans`, { credentials: 'include' }),
      ]);
      if (resRows.ok) setRows(await resRows.json());
      else push('Accès admin requis.', { tone: 'danger' });
      if (resPlans.ok) setPlans(await resPlans.json());
    } catch {
      push('Impossible de charger les abonnements.', { tone: 'danger' });
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => { charger(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const appeler = async (doctorId, action, body) => {
    setActionEnCours(`${doctorId}:${action}`);
    try {
      const res = await fetch(`${API_URL}/api/admin/subscriptions/${doctorId}/${action}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push(data.message || 'Opération réussie.', { tone: 'success' });
        await charger();
      } else {
        push(data.message || 'Erreur.', { tone: 'danger' });
      }
    } catch {
      push('Erreur réseau.', { tone: 'danger' });
    } finally {
      setActionEnCours(null);
    }
  };

  const activer = (r) => {
    // Si l'admin n'a pas encore choisi de plan pour ce docteur, demande lequel.
    const plansCles = Object.keys(plans);
    let plan = r.subscription_plan;
    if (!plan) {
      const choix = window.prompt(`Quel plan activer pour ${r.first_name} ${r.last_name} ?\n${plansCles.map((k) => `${k} = ${plans[k].label} (€${plans[k].prix_eur})`).join('\n')}\n\nTape la clé (ex: solo_s)`);
      if (!choix || !plans[choix]) return;
      plan = choix;
    }
    const moisStr = window.prompt('Combien de mois (1 par défaut) ?', '1');
    const mois = parseInt(moisStr, 10);
    appeler(r.doctor_id, 'activate', { plan, duration_months: Number.isInteger(mois) && mois > 0 ? mois : 1 });
  };

  const exempter = (r) => {
    if (!window.confirm(`Exempter ${r.first_name} ${r.last_name} d'abonnement ? Il aura un accès permanent gratuit.`)) return;
    appeler(r.doctor_id, 'exempt');
  };

  const annuler = (r) => {
    if (!window.confirm(`Annuler l'abonnement de ${r.first_name} ${r.last_name} ? Il sera bloqué jusqu'à réactivation.`)) return;
    appeler(r.doctor_id, 'cancel');
  };

  // 📄 Charge et affiche le détail complet d'un mandat (IBAN complet visible).
  const ouvrirMandat = async (mandateId) => {
    try {
      const res = await fetch(`${API_URL}/api/admin/mandates/${mandateId}`, { credentials: 'include' });
      if (res.ok) setMandatDetail(await res.json());
      else push('Mandat introuvable.', { tone: 'danger' });
    } catch {
      push('Erreur réseau.', { tone: 'danger' });
    }
  };

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

  const statutBadge = (statut) => {
    const tones = {
      active:    { tone: 'accent', label: 'Actif' },
      exempt:    { tone: 'accent', label: 'Exempté' },
      pending:   { tone: 'warn',   label: 'En attente' },
      expired:   { tone: 'danger', label: 'Expiré' },
      cancelled: { tone: 'danger', label: 'Annulé' },
    };
    const c = tones[statut] || { tone: 'default', label: statut || '—' };
    return <Badge tone={c.tone} dot>{c.label}</Badge>;
  };

  // Statistiques rapides
  const stats = useMemo(() => {
    const compter = (st) => rows.filter((r) => r.subscription_status === st).length;
    return {
      total: rows.length,
      pending: compter('pending'),
      active: compter('active'),
      expired: compter('expired') + compter('cancelled'),
      exempt: compter('exempt'),
    };
  }, [rows]);

  const filtered = rows.filter((r) => {
    if (filter !== 'all' && r.subscription_status !== filter) return false;
    if (!q) return true;
    const haystack = [r.first_name, r.last_name, r.email, r.username, r.subscription_plan].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q.toLowerCase());
  });

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Abonnements"
        subtitle="Activer, exempter ou annuler les abonnements des praticiens"
        breadcrumbs={['Admin', 'Abonnements']}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate('/admin')}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 16 }}>
          <MiniStat label="Total docteurs" value={stats.total} icon="database" />
          <MiniStat label="En attente" value={stats.pending} icon="alert" tone="warn" />
          <MiniStat label="Actifs" value={stats.active} icon="check" />
          <MiniStat label="Expirés / annulés" value={stats.expired} icon="x" tone="danger" />
          <MiniStat label="Exemptés" value={stats.exempt} icon="check" />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8, flexWrap: 'wrap' }}>
            {[
              { k: 'all',       label: 'Tous',         n: stats.total },
              { k: 'pending',   label: 'En attente',   n: stats.pending },
              { k: 'active',    label: 'Actifs',       n: stats.active },
              { k: 'expired',   label: 'Expirés',      n: rows.filter((r) => r.subscription_status === 'expired').length },
              { k: 'cancelled', label: 'Annulés',      n: rows.filter((r) => r.subscription_status === 'cancelled').length },
              { k: 'exempt',    label: 'Exemptés',     n: stats.exempt },
            ].map((t) => (
              <button key={t.k} onClick={() => setFilter(t.k)} style={{
                padding: '5px 12px', borderRadius: 6, border: 'none', cursor: 'pointer',
                background: filter === t.k ? 'var(--surface)' : 'transparent',
                color: filter === t.k ? 'var(--ink-1)' : 'var(--ink-2)',
                fontSize: 12.5, fontWeight: filter === t.k ? 500 : 400,
                boxShadow: filter === t.k ? 'var(--shadow-1)' : 'none',
                display: 'inline-flex', alignItems: 'center', gap: 6,
              }}>
                {t.label}
                <span className="num" style={{ fontSize: 10.5, color: 'var(--ink-4)' }}>{t.n}</span>
              </button>
            ))}
          </div>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, email, plan…" leading={<Icon name="search" size={14} />} style={{ width: 280 }} />
        </div>

        <Card padded={false}>
          <div style={{
            display: 'grid', gridTemplateColumns: '1.3fr 1.4fr 110px 130px 95px 95px 110px 240px',
            padding: '12px 18px',
            fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
            borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
          }}>
            <div>Docteur</div>
            <div>Email</div>
            <div>Statut</div>
            <div>Plan</div>
            <div>Activé</div>
            <div>Expire</div>
            <div>Mandat SEPA</div>
            <div>Actions</div>
          </div>

          {chargement ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement…</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Aucun docteur ne correspond.</div>
          ) : filtered.map((r, i) => (
            <div key={r.doctor_id} style={{
              display: 'grid', gridTemplateColumns: '1.3fr 1.4fr 110px 130px 95px 95px 110px 240px',
              padding: '14px 18px', fontSize: 13, alignItems: 'center',
              borderBottom: i === filtered.length - 1 ? 'none' : '1px solid var(--border)',
            }}>
              <div>
                <div style={{ fontWeight: 500, color: 'var(--ink-1)' }}>
                  {r.first_name} {r.last_name}
                </div>
                <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-4)' }}>#{r.doctor_id}</div>
              </div>
              <div style={{ color: 'var(--ink-2)', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.email || '—'}</div>
              <div>{statutBadge(r.subscription_status)}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                {r.subscription_plan ? (plans[r.subscription_plan]?.label?.slice(0, 25) || r.subscription_plan) : '—'}
              </div>
              <div className="num" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{formatDate(r.subscription_started_at)}</div>
              <div className="num" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{formatDate(r.subscription_expires_at)}</div>
              <div>
                {r.mandate_id ? (
                  <button
                    type="button"
                    onClick={() => ouvrirMandat(r.mandate_id)}
                    style={{
                      background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
                      color: r.mandate_status === 'pending' ? 'var(--warn)' : r.mandate_status === 'processed' ? 'var(--accent)' : 'var(--danger)',
                      fontSize: 12, fontWeight: 500, textDecoration: 'underline',
                    }}
                  >
                    {r.mandate_status === 'pending' && 'À traiter'}
                    {r.mandate_status === 'processed' && 'Traité'}
                    {r.mandate_status === 'rejected' && 'Refusé'}
                  </button>
                ) : (
                  <span style={{ color: 'var(--ink-4)', fontSize: 12 }}>—</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {r.subscription_status !== 'active' && r.subscription_status !== 'exempt' && (
                  <Button size="sm" onClick={() => activer(r)} disabled={actionEnCours === `${r.doctor_id}:activate`}>
                    Activer
                  </Button>
                )}
                {r.subscription_status === 'active' && (
                  <Button size="sm" variant="secondary" onClick={() => activer(r)} disabled={actionEnCours === `${r.doctor_id}:activate`}>
                    Renouveler
                  </Button>
                )}
                {r.subscription_status !== 'exempt' && (
                  <Button size="sm" variant="ghost" onClick={() => exempter(r)} disabled={actionEnCours === `${r.doctor_id}:exempt`}>
                    Exempter
                  </Button>
                )}
                {(r.subscription_status === 'active' || r.subscription_status === 'exempt') && (
                  <Button size="sm" variant="danger" onClick={() => annuler(r)} disabled={actionEnCours === `${r.doctor_id}:cancel`}>
                    Annuler
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Card>
      </div>

      {/* 📄 Modal détail mandat SEPA (affiche l'IBAN complet — données sensibles) */}
      {mandatDetail && (
        <div
          onClick={() => setMandatDetail(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 1000, padding: 20,
          }}
        >
          <Card onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '100%', padding: 24 }}>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Mandat SEPA</div>
              <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 4, letterSpacing: '-0.02em' }}>
                {mandatDetail.first_name} {mandatDetail.last_name}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 4 }}>{mandatDetail.doctor_email}</div>
            </div>

            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <Field label="Plan demandé" value={mandatDetail.plan} />
              <Field label="Statut" value={mandatDetail.status} />
              <Field label="RUM" value={mandatDetail.rum} mono />
              <Field label="Signé le" value={formatDate(mandatDetail.mandate_accepted_at)} />
            </div>

            <div style={{ padding: 14, background: 'var(--surface-2)', borderRadius: 8, marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                Coordonnées bancaires
              </div>
              <div style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 10.5, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Titulaire</div>
                <div style={{ fontSize: 13.5, color: 'var(--ink-1)', marginTop: 2 }}>{mandatDetail.holder_name}</div>
              </div>
              <div style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 10.5, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>IBAN</div>
                <div className="mono" style={{ fontSize: 13.5, color: 'var(--ink-1)', marginTop: 2, letterSpacing: '0.05em' }}>
                  {(mandatDetail.iban || '').match(/.{1,4}/g)?.join(' ')}
                </div>
              </div>
              {mandatDetail.bic && (
                <div>
                  <div style={{ fontSize: 10.5, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>BIC</div>
                  <div className="mono" style={{ fontSize: 13.5, color: 'var(--ink-1)', marginTop: 2 }}>{mandatDetail.bic}</div>
                </div>
              )}
            </div>

            <div style={{ padding: 14, background: 'var(--surface-2)', borderRadius: 8, marginBottom: 18 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
                Adresse de facturation
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-1)', lineHeight: 1.5 }}>
                {mandatDetail.billing_address}<br />
                {mandatDetail.billing_zip} {mandatDetail.billing_city}<br />
                {mandatDetail.billing_country}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button onClick={() => setMandatDetail(null)}>Fermer</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, mono }) {
  return (
    <div>
      <div style={{ fontSize: 10.5, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div className={mono ? 'mono' : ''} style={{ fontSize: 13, color: 'var(--ink-1)', marginTop: 2 }}>{value || '—'}</div>
    </div>
  );
}

function MiniStat({ label, value, icon, tone }) {
  const colors = { warn: 'var(--warn)', danger: 'var(--danger)' };
  return (
    <Card style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
      <div style={{
        width: 38, height: 38, borderRadius: 9,
        background: tone === 'warn' ? 'var(--warn-bg)' : tone === 'danger' ? 'var(--danger-bg)' : 'var(--accent-bg)',
        color: colors[tone] || 'var(--accent)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>
        <Icon name={icon} size={16} />
      </div>
      <div>
        <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{label}</div>
        <div className="num serif" style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em', marginTop: 2 }}>{value}</div>
      </div>
    </Card>
  );
}
