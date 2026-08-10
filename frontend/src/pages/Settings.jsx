import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, Badge, useToast } from '../components/primitives';
import { apiFetch } from '../lib/api';
import { validerIBAN, validerBIC, validerTitulaire, validerCodePostal, validerVille, validerAdresse } from '../lib/validators';

// ⚙️ Page Paramètres.
//    🗑️ Thème et densité retirés (demande client) : l'application impose désormais
//       une seule apparence, cohérente pour tous les utilisateurs.
//    ➕ La section Sécurité permet maintenant de modifier ses COORDONNÉES et ses
//       INFORMATIONS DE PAIEMENT (mandat SEPA) sans passer par le support.
export default function Settings({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();

  // ── Coordonnées ────────────────────────────────────────────────────────
  const [profil, setProfil] = useState(null);
  const [coord, setCoord] = useState({ username: '', email: '', phone: '' });
  const [coordBusy, setCoordBusy] = useState(false);

  // ── Informations de paiement ───────────────────────────────────────────
  const [abonnement, setAbonnement] = useState(null);
  const [mandat, setMandat] = useState(null);
  const [banqueOuvert, setBanqueOuvert] = useState(false);
  const [banqueBusy, setBanqueBusy] = useState(false);
  const [banque, setBanque] = useState({
    holder_name: '', iban: '', bic: '',
    billing_address: '', billing_city: '', billing_zip: '', billing_country: 'France',
  });

  const charger = useCallback(async () => {
    try {
      const [rp, ra, rm] = await Promise.all([
        apiFetch('/api/user/profile'),
        apiFetch('/api/me/subscription'),
        apiFetch('/api/me/subscription/mandate'),
      ]);
      if (rp.ok) {
        const p = await rp.json();
        setProfil(p);
        setCoord({ username: p.username || '', email: p.email || '', phone: p.phone || '' });
      }
      if (ra.ok) setAbonnement(await ra.json());
      if (rm.ok) {
        const m = await rm.json();
        setMandat(m);
        if (m?.holder_name) setBanque((b) => ({ ...b, holder_name: m.holder_name }));
      }
    } catch {
      /* affichage dégradé : les sections restent utilisables */
    }
  }, []);

  useEffect(() => { charger(); }, [charger]);

  const enregistrerCoordonnees = async (e) => {
    e.preventDefault();
    if (!coord.username.trim() || !coord.email.trim()) {
      push('Nom d’utilisateur et email sont requis.', { tone: 'warn' });
      return;
    }
    setCoordBusy(true);
    try {
      const res = await apiFetch('/api/user/profile', {
        method: 'PUT',
        body: JSON.stringify({ username: coord.username.trim(), email: coord.email.trim(), phone: coord.phone.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { push(data.message || 'Mise à jour impossible.', { tone: 'danger' }); return; }
      push('Coordonnées mises à jour.', { tone: 'success' });
      await charger();
    } catch {
      push('Serveur injoignable.', { tone: 'danger' });
    } finally {
      setCoordBusy(false);
    }
  };

  const enregistrerBanque = async (e) => {
    e.preventDefault();
    // 🛡️ Validation locale identique au backend (lib/validators.js) — retour immédiat.
                 if (!validerTitulaire(banque.holder_name)) { push('Titulaire invalide.', { tone: 'warn' }); return; }
    if (!validerIBAN(banque.iban)) { push('IBAN invalide — vérifiez chaque caractère.', { tone: 'warn' }); return; }
    if (banque.bic.trim() && !validerBIC(banque.bic)) { push('BIC invalide (8 ou 11 caractères).', { tone: 'warn' }); return; }
    if (!validerAdresse(banque.billing_address)) { push('Adresse de facturation invalide.', { tone: 'warn' }); return; }
    if (!validerVille(banque.billing_city)) { push('Ville invalide.', { tone: 'warn' }); return; }
    if (!validerCodePostal(banque.billing_zip, banque.billing_country)) { push('Code postal invalide.', { tone: 'warn' }); return; }

    const plan = abonnement?.plan || mandat?.plan;
    if (!plan) { push('Aucun plan actif — contactez le support.', { tone: 'warn' }); return; }

    setBanqueBusy(true);
    try {
      const res = await apiFetch('/api/me/subscription/submit-mandate', {
        method: 'POST',
        body: JSON.stringify({ ...banque, plan, mandate_accepted: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { push(data.message || 'Enregistrement impossible.', { tone: 'danger' }); return; }
      push('Nouvelles informations bancaires enregistrées.', { tone: 'success' });
      setBanqueOuvert(false);
      setBanque((b) => ({ ...b, iban: '', bic: '' }));
      await charger();
    } catch {
      push('Serveur injoignable.', { tone: 'danger' });
    } finally {
      setBanqueBusy(false);
    }
  };

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };
  const estPraticien = !!profil && profil.type === 'docteur';

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Paramètres"
        subtitle="Coordonnées, informations de paiement et sécurité"
        breadcrumbs={['Compte', 'Paramètres']}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate(-1)}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32, maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* 📇 Coordonnées — modifiables directement depuis les paramètres. */}
        <Card>
          <SectionTitle icon="user" title="Mes coordonnées" />
          <form onSubmit={enregistrerCoordonnees}>
            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div>
                <label style={labelStyle}>Nom d'utilisateur</label>
                <Input value={coord.username} onChange={(e) => setCoord({ ...coord, username: e.target.value })} maxLength={25} required />
              </div>
              <div>
                <label style={labelStyle}>Email</label>
                <Input type="email" value={coord.email} onChange={(e) => setCoord({ ...coord, email: e.target.value })} maxLength={120} required leading={<Icon name="mail" size={14} />} />
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Téléphone</label>
              <Input value={coord.phone} onChange={(e) => setCoord({ ...coord, phone: e.target.value })} maxLength={40} placeholder="+33 6 12 34 56 78" leading={<Icon name="phone" size={14} />} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                Le mot de passe se modifie depuis la page profil.
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button type="button" variant="secondary" size="sm" leading={<Icon name="lock" size={12} />} onClick={() => navigate('/profil')}>Mot de passe</Button>
                <Button type="submit" disabled={coordBusy} leading={<Icon name="check" size={13} />}>
                  {coordBusy ? 'Enregistrement…' : 'Enregistrer mes coordonnées'}
                </Button>
              </div>
            </div>
          </form>
        </Card>

        {/* 💳 Informations de paiement — mandat SEPA en cours + remplacement. */}
        {estPraticien && (
          <Card>
            <SectionTitle icon="database" title="Informations de paiement" />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '4px 0 16px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink-1)' }}>
                  {abonnement?.plan_label || abonnement?.plan || 'Aucun plan'}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>
                  {mandat
                    ? <>Mandat SEPA · IBAN <span className="mono">{mandat.iban_last4}</span> · titulaire {mandat.holder_name}</>
                    : "Aucun mandat SEPA enregistré."}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {mandat?.status && <Badge tone={mandat.status === 'active' ? 'accent' : 'default'}>{mandat.status}</Badge>}
                <Button variant="secondary" size="sm" leading={<Icon name="edit" size={12} />} onClick={() => setBanqueOuvert((v) => !v)}>
                  {banqueOuvert ? 'Fermer' : 'Modifier'}
                </Button>
              </div>
            </div>

            {banqueOuvert && (
              <form onSubmit={enregistrerBanque} style={{ paddingTop: 16 }}>
                <p style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.55, marginBottom: 14 }}>
                  Un nouveau mandat SEPA remplace le précédent. L'IBAN n'est jamais réaffiché en clair :
                  seuls les 4 derniers caractères sont conservés à l'écran.
                </p>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Titulaire du compte *</label>
                  <Input value={banque.holder_name} onChange={(e) => setBanque({ ...banque, holder_name: e.target.value })} placeholder="Marie Dupont" maxLength={120} required />
                </div>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={labelStyle}>IBAN *</label>
                    <Input value={banque.iban} onChange={(e) => setBanque({ ...banque, iban: e.target.value.toUpperCase() })} placeholder="FR14 2004 1010 0505 0001 3M02 606" maxLength={42} required />
                  </div>
                  <div>
                    <label style={labelStyle}>BIC</label>
                    <Input value={banque.bic} onChange={(e) => setBanque({ ...banque, bic: e.target.value.toUpperCase() })} placeholder="PCHQFRPP" maxLength={11} />
                  </div>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Adresse de facturation *</label>
                  <Input value={banque.billing_address} onChange={(e) => setBanque({ ...banque, billing_address: e.target.value })} placeholder="12 rue de la Paix" maxLength={200} required leading={<Icon name="home" size={14} />} />
                </div>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
                  <div>
                    <label style={labelStyle}>Ville *</label>
                    <Input value={banque.billing_city} onChange={(e) => setBanque({ ...banque, billing_city: e.target.value })} placeholder="Paris" maxLength={80} required />
                  </div>
                  <div>
                    <label style={labelStyle}>Code postal *</label>
                    <Input value={banque.billing_zip} onChange={(e) => setBanque({ ...banque, billing_zip: e.target.value })} placeholder="75002" maxLength={20} required />
                  </div>
                  <div>
                    <label style={labelStyle}>Pays *</label>
                    <Input value={banque.billing_country} onChange={(e) => setBanque({ ...banque, billing_country: e.target.value })} maxLength={80} required />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <Button type="button" variant="secondary" onClick={() => setBanqueOuvert(false)}>Annuler</Button>
                  <Button type="submit" disabled={banqueBusy} leading={<Icon name="shield-check" size={13} />}>
                    {banqueBusy ? 'Enregistrement…' : 'Valider le nouveau mandat'}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        )}

        {/* 🔒 Sécurité */}
        <Card>
          <SectionTitle icon="shield-check" title="Sécurité" />

          <SettingRow
            title="Changer mon mot de passe"
            subtitle="Modifier votre mot de passe depuis la page profil."
            control={<Button variant="secondary" size="sm" leading={<Icon name="lock" size={12} />} onClick={() => navigate('/profil')}>Aller au profil</Button>}
          />

          <SettingRow
            title="Déconnexion de toutes les sessions"
            subtitle="Conformité HDS — utilisez la déconnexion classique depuis le menu utilisateur."
            control={<span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Voir le menu utilisateur</span>}
            last
          />
        </Card>
      </div>
    </div>
  );
}

function SectionTitle({ icon, title }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
      <Icon name={icon} size={14} stroke="var(--accent)" />
      <span style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>{title}</span>
    </div>
  );
}

function SettingRow({ title, subtitle, control, last }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '16px 0', borderBottom: last ? 'none' : '1px solid var(--border)' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink-1)' }}>{title}</div>
        <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>{subtitle}</div>
      </div>
      {control}
    </div>
  );
}
