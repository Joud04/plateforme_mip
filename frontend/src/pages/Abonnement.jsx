import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, useToast } from '../components/primitives';
import { API_URL, apiLogout } from '../lib/api';

// 💳 Page d'abonnement docteur — affiche les 5 plans tarifaires et permet de
//    demander l'activation à l'administrateur (paiement hors-plateforme en V1).
//    Affichée OBLIGATOIREMENT pour tout docteur dont l'abonnement n'est pas actif
//    (statut pending / expired / cancelled). Reste accessible librement pour les
//    docteurs actifs qui veulent renouveler ou changer de plan.
export default function Abonnement({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();

  const [plans, setPlans] = useState({});
  const [sub, setSub] = useState(null);
  const [mandat, setMandat] = useState(null);
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    const charger = async () => {
      try {
        const [resPlans, resSub, resMandat] = await Promise.all([
          fetch(`${API_URL}/api/subscription/plans`, { credentials: 'include' }),
          fetch(`${API_URL}/api/me/subscription`, { credentials: 'include' }),
          fetch(`${API_URL}/api/me/subscription/mandate`, { credentials: 'include' }),
        ]);
        if (resPlans.ok) setPlans(await resPlans.json());
        if (resSub.ok) setSub(await resSub.json());
        if (resMandat.ok) setMandat(await resMandat.json());
      } catch {
        push('Impossible de charger les abonnements.', { tone: 'danger' });
      } finally {
        setChargement(false);
      }
    };
    charger();
  }, [push]);

  // Clic "Acheter" → redirige vers la page de paiement avec le plan en query.
  const allerVersPaiement = (planKey) => {
    navigate(`/abonnement/paiement?plan=${encodeURIComponent(planKey)}`);
  };

  const deconnexion = async () => {
    await apiLogout();
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    window.location.assign('/login');
  };

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

  const statutBadge = (statut) => {
    const tones = {
      active:    { tone: 'accent', label: 'Actif' },
      exempt:    { tone: 'accent', label: 'Exempté' },
      pending:   { tone: 'warn',   label: 'En attente d\'activation' },
      expired:   { tone: 'danger', label: 'Expiré' },
      cancelled: { tone: 'danger', label: 'Annulé' },
    };
    const c = tones[statut] || { tone: 'default', label: statut || '—' };
    return <Badge tone={c.tone} dot>{c.label}</Badge>;
  };

  // Ordre d'affichage souhaité : praticiens puis labo puis cliniques
  const ordrePlans = ['solo_s', 'solo_l', 'lab', 'clinic_s', 'clinic_l'];

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Abonnement"
        subtitle="Choisis ton plan, l'administrateur active ton compte après réception du paiement."
        breadcrumbs={['Abonnement']}
        actions={
          <Button variant="ghost" leading={<Icon name="x" size={13} />} onClick={deconnexion}>
            Se déconnecter
          </Button>
        }
      />

      <div className="page-fade" style={{ padding: 32, maxWidth: 1100, margin: '0 auto' }}>

        {/* 📋 Statut courant */}
        {!chargement && sub && (
          <Card style={{ padding: 18, marginBottom: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Ton statut actuel</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6 }}>
                  {statutBadge(sub.status)}
                  {sub.plan_label && <span style={{ fontSize: 13, color: 'var(--ink-2)' }}>· {sub.plan_label}</span>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 22, fontSize: 12, color: 'var(--ink-3)' }}>
                {sub.started_at && (
                  <div>
                    <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Activé le</div>
                    <div className="num" style={{ fontSize: 13, color: 'var(--ink-1)', marginTop: 2 }}>{formatDate(sub.started_at)}</div>
                  </div>
                )}
                {sub.expires_at && (
                  <div>
                    <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expire le</div>
                    <div className="num" style={{ fontSize: 13, color: 'var(--ink-1)', marginTop: 2 }}>{formatDate(sub.expires_at)}</div>
                  </div>
                )}
              </div>
            </div>
            {sub.status === 'pending' && !mandat && (
              <div style={{ marginTop: 14, padding: 12, background: 'var(--warn-bg)', borderRadius: 8, fontSize: 12.5, color: 'var(--warn)' }}>
                ⚠ Ton compte est en attente d'activation. Choisis un plan, signe le mandat SEPA — l'administrateur activera ton compte sous 24h ouvrées.
              </div>
            )}
            {sub.status === 'pending' && mandat?.status === 'pending' && (
              <div style={{ marginTop: 14, padding: 12, background: 'var(--accent-bg)', borderRadius: 8, fontSize: 12.5, color: 'var(--accent)' }}>
                ✓ Mandat SEPA reçu le {formatDate(mandat.datetime_insert)} (réf. <span className="mono">{mandat.rum}</span>). En attente du premier prélèvement et de l'activation par l'administrateur.
              </div>
            )}
            {(sub.status === 'expired' || sub.status === 'cancelled') && (
              <div style={{ marginTop: 14, padding: 12, background: 'var(--danger-bg)', borderRadius: 8, fontSize: 12.5, color: 'var(--danger)' }}>
                ⛔ Ton abonnement est {sub.status === 'expired' ? 'expiré' : 'annulé'}. Renouvelle ci-dessous pour retrouver l'accès à la plateforme.
              </div>
            )}
            {sub.actif && (
              <div style={{ marginTop: 14, padding: 12, background: 'var(--accent-bg)', borderRadius: 8, fontSize: 12.5, color: 'var(--accent)' }}>
                ✓ Ton abonnement est actif. Tu peux retourner à la plateforme via le bouton ci-dessous.
                <div style={{ marginTop: 10 }}>
                  <Button onClick={() => navigate('/')} leading={<Icon name="arrow-right" size={13} />}>
                    Aller au tableau de bord
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}

        {/* 💳 Grille des plans */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Choisis ton plan</div>
          <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 4, letterSpacing: '-0.02em' }}>Tarifs mensuels TTC</div>
        </div>

        {chargement ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement…</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            {ordrePlans.filter((k) => plans[k]).map((k) => {
              const plan = plans[k];
              const mandatEnAttente = mandat?.status === 'pending' && mandat?.plan === k;
              const estActif = sub?.status === 'active' && sub?.plan === k;
              return (
                <Card key={k} style={{
                  padding: 22,
                  border: estActif ? '2px solid var(--accent)' : mandatEnAttente ? '1px solid var(--accent)' : '1px solid var(--border-2)',
                  position: 'relative',
                }}>
                  {estActif && (
                    <div style={{ position: 'absolute', top: 12, right: 14 }}>
                      <Badge tone="accent" dot>Actuel</Badge>
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>{plan.cible}</div>
                  <div className="serif" style={{ fontSize: 16, fontWeight: 500, marginTop: 4, color: 'var(--ink-1)', minHeight: 38 }}>
                    {plan.label}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 18 }}>
                    <span className="serif num" style={{ fontSize: 38, fontWeight: 500, letterSpacing: '-0.03em' }}>€{plan.prix_eur}</span>
                    <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>/ mois</span>
                  </div>
                  <div style={{ marginTop: 20 }}>
                    {estActif ? (
                      <Button variant="secondary" disabled style={{ width: '100%' }}>Plan actuel</Button>
                    ) : mandatEnAttente ? (
                      <Button variant="accentSoft" disabled style={{ width: '100%' }} leading={<Icon name="check" size={13} />}>
                        Mandat reçu
                      </Button>
                    ) : (
                      <Button
                        onClick={() => allerVersPaiement(k)}
                        style={{ width: '100%' }}
                      >
                        Acheter
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        <Card style={{ padding: 18, marginTop: 22, background: 'var(--surface-2)' }}>
          <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.55 }}>
            <strong style={{ color: 'var(--ink-1)' }}>Comment ça marche ?</strong><br />
            1. Tu cliques <em>Acheter</em> sur le plan choisi.<br />
            2. Tu remplis tes coordonnées bancaires (RIB) et signes le mandat SEPA de prélèvement.<br />
            3. L'administrateur valide ton mandat et effectue le premier prélèvement.<br />
            4. Ton compte est activé pour 1 mois — tu retrouves l'accès complet à la plateforme.
          </div>
        </Card>
      </div>
    </div>
  );
}
