import { useState, useEffect, useRef } from 'react';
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

  // 🔑 Détection auth : la page est servie aussi bien depuis la zone publique (visiteur
  //    non connecté venant du site marketing) que depuis la zone privée (docteur déjà
  //    inscrit). Le rendu et les fetch s'adaptent.
  const userStr = typeof window !== 'undefined' ? localStorage.getItem('user') : null;
  const utilisateurConnecte = !!userStr;

  const [plans, setPlans] = useState({});
  const [sub, setSub] = useState(null);
  const [mandat, setMandat] = useState(null);
  const [chargement, setChargement] = useState(true);

  // 🧪 Raccourci testeurs (phase de test) — gardé derrière VITE_ENABLE_TEST_SHORTCUTS.
  //    Vite remplace la variable au build : si elle ne vaut pas 'true', toute la
  //    branche est éliminée du bundle (pas de porte de contournement en prod public).
  const TEST_SHORTCUTS = import.meta.env.VITE_ENABLE_TEST_SHORTCUTS === 'true';
  const [testOuvert, setTestOuvert] = useState(false);
  const [testForm, setTestForm] = useState({ username: '', email: '', password: '', role: 'docteur' });
  const [testEnvoi, setTestEnvoi] = useState(false);

  useEffect(() => {
    const charger = async () => {
      try {
        // Les plans sont toujours publics. Les routes /me/* ne sont appelées que si auth.
        const reqs = [fetch(`${API_URL}/api/subscription/plans`, { credentials: 'include' })];
        if (utilisateurConnecte) {
          reqs.push(fetch(`${API_URL}/api/me/subscription`, { credentials: 'include' }));
          reqs.push(fetch(`${API_URL}/api/me/subscription/mandate`, { credentials: 'include' }));
        }
        const [resPlans, resSub, resMandat] = await Promise.all(reqs);
        if (resPlans?.ok) setPlans(await resPlans.json());
        if (resSub?.ok) setSub(await resSub.json());
        if (resMandat?.ok) setMandat(await resMandat.json());
      } catch {
        push('Impossible de charger les abonnements.', { tone: 'danger' });
      } finally {
        setChargement(false);
      }
    };
    charger();
  }, [push, utilisateurConnecte]);

  // Clic "Acheter" :
  //   - Non connecté → wizard atomique /abonnement/inscription qui crée compte + mandat
  //     en une seule transaction. C'est le SEUL chemin d'inscription docteur.
  //   - Déjà connecté (docteur existant sans mandat) → page paiement classique qui
  //     ajoute juste le mandat à son compte existant.
  const allerVersPaiement = (planKey) => {
    if (utilisateurConnecte) {
      navigate(`/abonnement/paiement?plan=${encodeURIComponent(planKey)}`);
    } else {
      navigate(`/abonnement/inscription?plan=${encodeURIComponent(planKey)}`);
    }
  };

  const deconnexion = async () => {
    await apiLogout();
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    window.location.assign('/login');
  };

  // 🧪 Crée un compte testeur exempté d'abonnement puis entre directement dans la
  //    plateforme. N'appelle l'API que si le raccourci testeur est activé au build.
  const champTesteurStyle = {
    padding: '9px 11px', borderRadius: 8, border: '1px solid var(--border-2)',
    background: 'var(--surface)', color: 'var(--ink-1)', fontSize: 13, outline: 'none',
  };
  const creerCompteTesteur = async (e) => {
    e.preventDefault();
    if (!TEST_SHORTCUTS) return;
    setTestEnvoi(true);
    try {
      const res = await fetch(`${API_URL}/api/test/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(testForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        push(data.message || 'Création du compte testeur impossible.', { tone: 'danger' });
        setTestEnvoi(false);
        return;
      }
      if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
      push('Compte testeur créé — accès en cours…', { tone: 'success' });
      // Rechargement complet → App relit /api/me (cookie posé) et entre dans la plateforme.
      window.location.assign('/');
    } catch {
      push('Erreur réseau.', { tone: 'danger' });
      setTestEnvoi(false);
    }
  };

  // 🔐 Accès admin discret (visiteur non connecté uniquement) :
  //    - Triple-clic sur le titre "Abonnement" → ouvre /login
  //    - Raccourci clavier Ctrl+Shift+L → ouvre /login
  //    Aucun élément visible pour le visiteur lambda. Les admins/Gabriel mémorisent
  //    la convention. Comportement sans effet pour les utilisateurs déjà connectés.
  const compteurClics = useRef(0);
  const timerClics = useRef(null);
  const titreClickStaff = () => {
    if (utilisateurConnecte) return;
    compteurClics.current += 1;
    if (compteurClics.current >= 3) {
      compteurClics.current = 0;
      navigate('/login');
      return;
    }
    if (timerClics.current) clearTimeout(timerClics.current);
    timerClics.current = setTimeout(() => { compteurClics.current = 0; }, 800);
  };
  useEffect(() => {
    if (utilisateurConnecte) return undefined;
    const onKeyDown = (e) => {
      // Ctrl+Shift+L (ou Cmd+Shift+L sur Mac)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
        e.preventDefault();
        navigate('/login');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [utilisateurConnecte, navigate]);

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
      {/* Header avatar/menu uniquement pour les utilisateurs connectés — la version
          publique a un PageHeader simple avec les boutons Connexion / Créer un compte. */}
      {utilisateurConnecte && <Header onOpenCmdK={onOpenCmdK} />}
      <PageHeader
        title={
          utilisateurConnecte ? (
            'Abonnement'
          ) : (
            // 🔐 Triple-clic sur le titre = porte d'accès admin (cf. titreClickStaff).
            <span
              onClick={titreClickStaff}
              style={{ cursor: 'default', userSelect: 'none' }}
              title=""  /* tooltip vide : pas de hint pour le visiteur */
            >
              Abonnement
            </span>
          )
        }
        subtitle={utilisateurConnecte
          ? "Choisis ton plan, l'administrateur active ton compte après réception du paiement."
          : "Découvre les tarifs de la plateforme MIP et crée ton compte praticien."}
        breadcrumbs={['Abonnement']}
        // 🔐 Aucun bouton de connexion visible pour les visiteurs : la plateforme
        //    est strictement réservée aux comptes ayant signé un mandat. Les admins
        //    et le compte de démo (Gabriel) utilisent /login directement via l'URL.
        actions={utilisateurConnecte ? (
          <Button variant="ghost" leading={<Icon name="x" size={13} />} onClick={deconnexion}>
            Se déconnecter
          </Button>
        ) : null}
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
              <>
                <div style={{ marginTop: 14, padding: 12, background: 'var(--accent-bg)', borderRadius: 8, fontSize: 12.5, color: 'var(--accent)' }}>
                  ✓ Mandat SEPA reçu le {formatDate(mandat.datetime_insert)} (réf. <span className="mono">{mandat.rum}</span>). En attente du premier prélèvement et de l'activation par l'administrateur.
                </div>
                {/* 🔖 Rappel URL de connexion : il n'y a aucun bouton "Se connecter"
                    visible sur la plateforme publique. Le docteur doit conserver l'URL
                    /login pour revenir quand son abonnement sera activé. */}
                <div style={{ marginTop: 12, padding: 12, background: 'var(--surface-2)', borderRadius: 8, fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 500, color: 'var(--ink-1)', marginBottom: 4 }}>
                    📌 Note ton URL de connexion
                  </div>
                  <div>
                    Pour revenir sur la plateforme une fois ton compte activé :
                    {' '}<span className="mono" style={{ background: 'var(--surface)', padding: '2px 8px', borderRadius: 4, color: 'var(--accent)', fontWeight: 500 }}>{typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login'}</span>
                  </div>
                </div>
              </>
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

        {/* 🧪 Déclencheur discret du compte testeur — visible uniquement quand le
            raccourci est activé au build (VITE_ENABLE_TEST_SHORTCUTS=true) et pour
            un visiteur non connecté. Éliminé du bundle prod public sinon. */}
        {TEST_SHORTCUTS && !utilisateurConnecte && (
          <div style={{ marginTop: 18, textAlign: 'center' }}>
            <button
              type="button"
              onClick={() => setTestOuvert(true)}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 11, color: 'var(--ink-3)', opacity: 0.5, letterSpacing: '0.04em',
              }}
            >
              · accès testeur ·
            </button>
          </div>
        )}
      </div>

      {/* 🧪 Modale de création de compte testeur (exempté d'abonnement). */}
      {TEST_SHORTCUTS && testOuvert && (
        <div
          onClick={() => !testEnvoi && setTestOuvert(false)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16,
          }}
        >
          <Card onClick={(e) => e.stopPropagation()} style={{ padding: 24, width: '100%', maxWidth: 380 }}>
            <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginBottom: 4 }}>Compte testeur</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 16 }}>
              Création rapide d'un compte exempté d'abonnement (phase de test).
            </div>
            <form onSubmit={creerCompteTesteur} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select
                value={testForm.role}
                onChange={(e) => setTestForm((f) => ({ ...f, role: e.target.value }))}
                style={champTesteurStyle}
              >
                <option value="docteur">Docteur</option>
                <option value="patient">Patient</option>
                <option value="admin">Admin</option>
              </select>
              <input
                required placeholder="Nom" value={testForm.username}
                onChange={(e) => setTestForm((f) => ({ ...f, username: e.target.value }))}
                style={champTesteurStyle}
              />
              <input
                required type="email" placeholder="Email" value={testForm.email}
                onChange={(e) => setTestForm((f) => ({ ...f, email: e.target.value }))}
                style={champTesteurStyle}
              />
              <input
                required type="password" placeholder="Mot de passe (8+ caractères)" value={testForm.password}
                onChange={(e) => setTestForm((f) => ({ ...f, password: e.target.value }))}
                style={champTesteurStyle}
              />
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <Button type="button" variant="ghost" onClick={() => setTestOuvert(false)} disabled={testEnvoi} style={{ flex: 1 }}>
                  Annuler
                </Button>
                <Button type="submit" disabled={testEnvoi} style={{ flex: 1 }}>
                  {testEnvoi ? 'Création…' : 'Créer & entrer'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
