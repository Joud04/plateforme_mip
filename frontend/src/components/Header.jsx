import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon';
import { Avatar, IconButton } from './primitives';
import { apiLogout } from '../lib/api';

export default function Header({ title, subtitle, breadcrumbs, actions, onOpenCmdK }) {
  return (
    <>
      <TopBar onOpenCmdK={onOpenCmdK} />
      {(title || actions || breadcrumbs) && (
        <PageHeader title={title} subtitle={subtitle} breadcrumbs={breadcrumbs} actions={actions} />
      )}
    </>
  );
}

// 🧭 Fil d'Ariane cliquable : chaque segment parent renvoie vers son hub.
//    Les pages passent des libellés (string) → on résout la route via cette table ;
//    on accepte aussi des objets { label, to } pour une cible explicite.
const ROUTES_FIL_ARIANE = {
  'espace clinique': '/',
  'tableau de bord': '/',
  'accueil': '/',
  'patients': '/patients',
  'fiche patient': '/patients',
  'gestion stock': '/gestion-stock',
  'traçabilité': '/tracabilite',
  'tracabilite': '/tracabilite',
  'fabricants': '/fabricants',
  'articles': '/articles',
};

export function PageHeader({ title, subtitle, breadcrumbs, actions }) {
  const navigate = useNavigate();
  return (
    <div className="page-header" style={{
      display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
      padding: '24px 32px 20px',
      borderBottom: '1px solid var(--border)',
      background: 'var(--bg)',
      gap: 24,
    }}>
      <div style={{ minWidth: 0 }}>
        {breadcrumbs && (
          <nav aria-label="Fil d'Ariane" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: 12, color: 'var(--ink-3)', marginBottom: 8 }}>
            {breadcrumbs.map((b, i) => {
              const label = typeof b === 'string' ? b : b.label;
              const dernier = i === breadcrumbs.length - 1;
              const cible = typeof b === 'object' && b.to
                ? b.to
                : ROUTES_FIL_ARIANE[String(label).trim().toLowerCase()];
              const cliquable = !dernier && !!cible;
              return (
                <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {i > 0 && <Icon name="chevron-right" size={11} />}
                  {cliquable ? (
                    <button
                      type="button"
                      onClick={() => navigate(cible)}
                      style={{
                        background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                        font: 'inherit', color: 'var(--accent)',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                      onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                    >{label}</button>
                  ) : (
                    <span style={{ color: dernier ? 'var(--ink-2)' : 'var(--ink-3)', fontWeight: dernier ? 500 : 400 }}>{label}</span>
                  )}
                </span>
              );
            })}
          </nav>
        )}
        <h1 className="serif" style={{ margin: 0, fontSize: 30, fontWeight: 500, letterSpacing: '-0.02em', color: 'var(--ink-1)' }}>{title}</h1>
        {subtitle && <p style={{ margin: '4px 0 0', color: 'var(--ink-3)', fontSize: 13.5 }}>{subtitle}</p>}
      </div>
      {actions && <div className="page-header-actions" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{actions}</div>}
    </div>
  );
}

export function TopBar({ onOpenCmdK }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('app-theme') || 'light');
  const menuRef = useRef(null);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) setUser(JSON.parse(storedUser));
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('app-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setProfileOpen(false);
    };
    if (profileOpen) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [profileOpen]);

  const handleLogout = async () => {
    await apiLogout();
    localStorage.clear();
    window.location.href = '/login';
  };

  const initial = user?.username ? user.username.charAt(0).toUpperCase() : 'U';

  return (
    <div className="top-bar" style={{
      display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6,
      padding: '10px 32px',
      borderBottom: '1px solid var(--border)',
      background: 'var(--bg)',
    }}>
      {onOpenCmdK && (
        <IconButton tooltip="Recherche (⌘K)" onClick={onOpenCmdK}><Icon name="search" size={16} /></IconButton>
      )}
      <IconButton tooltip="Thème" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
      </IconButton>
      <div style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 6px' }} />

      <div ref={menuRef} style={{ position: 'relative' }}>
        <button
          onClick={() => setProfileOpen(!profileOpen)}
          style={{
            background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
            borderRadius: 999, display: 'flex',
            boxShadow: profileOpen ? '0 0 0 3px var(--accent-bg)' : 'none',
            transition: 'box-shadow .15s',
          }}
        >
          <Avatar name={user?.username || initial} size={28} />
        </button>

        {profileOpen && (
          <div style={{
            position: 'absolute', top: 38, right: 0, width: 240,
            background: 'var(--surface)', border: '1px solid var(--border-2)',
            borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-pop)',
            zIndex: 1000, overflow: 'hidden',
          }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-1)' }}>{user?.username || 'Utilisateur'}</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.email || ''}</div>
            </div>
            <MenuItem icon="user" label="Mon profil" onClick={() => { navigate('/profil'); setProfileOpen(false); }} />
            <MenuItem icon="settings" label="Paramètres" onClick={() => { navigate('/parametres'); setProfileOpen(false); }} />
            <div style={{ height: 1, background: 'var(--border)' }} />
            <MenuItem icon="logout" label="Se déconnecter" tone="danger" onClick={handleLogout} />
          </div>
        )}
      </div>
    </div>
  );
}

function MenuItem({ icon, label, onClick, tone }) {
  const isDanger = tone === 'danger';
  return (
    <button onClick={onClick} style={{
      width: '100%', display: 'flex', alignItems: 'center', gap: 10,
      padding: '10px 14px', border: 'none', background: 'transparent',
      cursor: 'pointer', textAlign: 'left', fontSize: 13,
      color: isDanger ? 'var(--danger)' : 'var(--ink-1)',
      transition: 'background .15s',
    }}
    onMouseEnter={(e) => e.currentTarget.style.background = isDanger ? 'var(--danger-bg)' : 'var(--surface-3)'}
    onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
    >
      <Icon name={icon} size={14} stroke={isDanger ? 'var(--danger)' : 'var(--ink-3)'} />
      <span>{label}</span>
    </button>
  );
}
