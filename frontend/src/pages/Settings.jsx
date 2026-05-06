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
  const [emailNotifs, setEmailNotifs] = useState(localStorage.getItem('app-notif-email') !== 'false');
  const [stockAlerts, setStockAlerts] = useState(localStorage.getItem('app-notif-stock') !== 'false');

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
          <SectionTitle icon="bell" title="Notifications" />

          <SettingRow
            title="Alertes de stock critique"
            subtitle="Recevoir une notification lorsque le stock d'un biomatériau passe sous 5 unités."
            control={<Toggle checked={stockAlerts} onChange={() => { const v = !stockAlerts; setStockAlerts(v); localStorage.setItem('app-notif-stock', v); }} />}
          />

          <SettingRow
            title="Résumé hebdomadaire par e-mail"
            subtitle="Recevoir un e-mail tous les lundis avec le résumé de vos implants posés."
            control={<Toggle checked={emailNotifs} onChange={() => { const v = !emailNotifs; setEmailNotifs(v); localStorage.setItem('app-notif-email', v); }} />}
            last
          />
        </Card>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button leading={<Icon name="check" size={14} />} onClick={() => {
            localStorage.setItem('app-theme', theme);
            localStorage.setItem('app-density', density);
            localStorage.setItem('app-notif-email', emailNotifs);
            localStorage.setItem('app-notif-stock', stockAlerts);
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

function Toggle({ checked, onChange }) {
  return (
    <button type="button" onClick={onChange} style={{
      width: 38, height: 22, borderRadius: 999,
      background: checked ? 'var(--accent)' : 'var(--surface-3)',
      border: '1px solid ' + (checked ? 'var(--accent)' : 'var(--border-2)'),
      position: 'relative', cursor: 'pointer',
      transition: 'background .15s, border-color .15s',
    }}>
      <span style={{
        position: 'absolute', top: 1, left: checked ? 17 : 1,
        width: 18, height: 18, borderRadius: 999,
        background: 'var(--surface)',
        boxShadow: 'var(--shadow-1)',
        transition: 'left .15s',
      }} />
    </button>
  );
}
