import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, useToast } from '../components/primitives';

export default function Settings({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [theme, setTheme] = useState(localStorage.getItem('app-theme') || 'light');
  const [density, setDensity] = useState(localStorage.getItem('app-density') || 'normal');

  const applyTheme = (next) => {
    setTheme(next);
    localStorage.setItem('app-theme', next);
    document.documentElement.dataset.theme = next;
  };

  const applyDensity = (next) => {
    setDensity(next);
    localStorage.setItem('app-density', next);
    document.documentElement.dataset.density = next;
  };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Paramètres"
        subtitle="Préférences d'affichage, notifications et sécurité"
        breadcrumbs={['Compte', 'Paramètres']}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate(-1)}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32, maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Card>
          <SectionTitle icon="sliders" title="Apparence" />

          <SettingRow
            title="Thème de l'application"
            subtitle={`Actuellement : ${theme === 'light' ? 'Clair' : 'Sombre'}`}
            control={
              <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8 }}>
                {[{ k: 'light', label: 'Clair' }, { k: 'dark', label: 'Sombre' }].map((opt) => (
                  <button key={opt.k} onClick={() => applyTheme(opt.k)} style={{
                    padding: '6px 12px', borderRadius: 6, border: 'none', cursor: 'pointer',
                    background: theme === opt.k ? 'var(--surface)' : 'transparent',
                    color: theme === opt.k ? 'var(--ink-1)' : 'var(--ink-2)',
                    fontSize: 12.5, fontWeight: theme === opt.k ? 500 : 400,
                    boxShadow: theme === opt.k ? 'var(--shadow-1)' : 'none',
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                  }}>
                    <Icon name={opt.k === 'light' ? 'sun' : 'moon'} size={13} />
                    {opt.label}
                  </button>
                ))}
              </div>
            }
          />

          <SettingRow
            title="Densité"
            subtitle="Espace entre les éléments d'interface"
            control={
              <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8 }}>
                {[{ k: 'compact', label: 'Compact' }, { k: 'normal', label: 'Équilibré' }, { k: 'cozy', label: 'Aéré' }].map((opt) => (
                  <button key={opt.k} onClick={() => applyDensity(opt.k)} style={{
                    padding: '6px 12px', borderRadius: 6, border: 'none', cursor: 'pointer',
                    background: density === opt.k ? 'var(--surface)' : 'transparent',
                    color: density === opt.k ? 'var(--ink-1)' : 'var(--ink-2)',
                    fontSize: 12.5, fontWeight: density === opt.k ? 500 : 400,
                    boxShadow: density === opt.k ? 'var(--shadow-1)' : 'none',
                  }}>{opt.label}</button>
                ))}
              </div>
            }
          />
        </Card>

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

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button leading={<Icon name="check" size={14} />} onClick={() => {
            localStorage.setItem('app-theme', theme);
            localStorage.setItem('app-density', density);
            push('Préférences enregistrées', { tone: 'success' });
          }}>Enregistrer les préférences</Button>
        </div>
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

