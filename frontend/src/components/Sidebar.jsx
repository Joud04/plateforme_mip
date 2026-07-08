import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import Icon from './Icon';
import { Avatar, IconButton } from './primitives';
import { apiLogout } from '../lib/api';

export default function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();

  const userStr = localStorage.getItem('user');
  const currentUser = userStr ? JSON.parse(userStr) : null;
  const isAdmin = currentUser && !currentUser.f_sysdoctor && !currentUser.f_syspatient;
  const role = currentUser?.f_sysdoctor ? 'Praticien' : (isAdmin ? 'Administrateur' : 'Patient');
  const cabinet = currentUser?.f_sysdoctor ? `Cabinet ${currentUser.username || ''}` : 'Plateforme MIP';

  const items = [
    { key: 'dashboard',    to: '/',             label: 'Accueil',      icon: 'home' },
    { key: 'patients',     to: '/patients',     label: 'Patients',     icon: 'users' },
    { key: 'gestion-stock', to: '/gestion-stock', label: 'Gestion Stock', icon: 'package' },
    { key: 'tracabilite',  to: '/tracabilite',  label: 'Traçabilité',  icon: 'scan' },
    { key: 'fabricants',   to: '/fabricants',   label: 'Fabricants',   icon: 'box' },
    { key: 'articles',     to: '/articles',     label: 'Articles',     icon: 'file' },
  ];

  const secondary = [
    ...(isAdmin ? [{ to: '/admin', label: 'Administration', icon: 'shield' }] : []),
    { to: '/contact',    label: 'Contact',         icon: 'mail' },
    { to: '/feedback',   label: 'Aide & Feedback', icon: 'help' },
    { to: '/parametres', label: 'Paramètres',      icon: 'settings' },
  ];

  const handleLogout = async () => {
    await apiLogout();
    localStorage.clear();
    window.location.href = '/login';
  };

  const isActive = (to) => {
    if (to === '/') return location.pathname === '/';
    return location.pathname === to || location.pathname.startsWith(to + '/');
  };

  return (
    <aside className="app-sidebar" style={{
      width: 248, flexShrink: 0,
      background: 'var(--surface-2)',
      borderRight: '1px solid var(--border)',
      display: 'flex', flexDirection: 'column',
      height: '100vh', position: 'sticky', top: 0,
    }}>
      <div className="sb-brand" style={{ padding: '20px 18px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <Icon name="logo-mark" size={28} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5, letterSpacing: '-0.01em' }}>MIP</div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{cabinet}</div>
        </div>
      </div>

      <nav className="sb-nav" style={{ flex: 1, padding: '6px 10px 0', overflowY: 'auto' }}>
        <div className="sb-section" style={{ fontSize: 10.5, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '8px 8px 6px', fontWeight: 500 }}>
          Espace
        </div>
        {items.map(it => (
          <NavItem key={it.key} active={isActive(it.to)} onClick={() => navigate(it.to)} icon={it.icon} label={it.label} />
        ))}
        <div className="sb-section" style={{ fontSize: 10.5, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '20px 8px 6px', fontWeight: 500 }}>
          Système
        </div>
        {secondary.map(it => (
          <NavItem key={it.to} active={isActive(it.to)} onClick={() => navigate(it.to)} icon={it.icon} label={it.label} />
        ))}
      </nav>

      <div className="sb-foot" style={{ borderTop: '1px solid var(--border)', padding: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
        <Avatar name={currentUser?.username || 'Utilisateur'} size={32} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{currentUser?.username || 'Utilisateur'}</div>
          <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{role}</div>
        </div>
        <IconButton tooltip="Déconnexion" onClick={handleLogout}><Icon name="logout" size={15} /></IconButton>
      </div>
    </aside>
  );
}

function NavItem({ active, onClick, icon, label, badge }) {
  return (
    <button onClick={onClick} style={{
      width: '100%', display: 'flex', alignItems: 'center', gap: 10,
      padding: '7px 10px',
      borderRadius: 7,
      border: 'none', background: active ? 'var(--surface)' : 'transparent',
      boxShadow: active ? 'inset 0 0 0 1px var(--border)' : 'none',
      color: active ? 'var(--ink-1)' : 'var(--ink-2)',
      fontSize: 13, fontWeight: active ? 500 : 400,
      cursor: 'pointer', textAlign: 'left',
      marginBottom: 1,
      transition: 'background .15s, color .15s',
    }}
    onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = 'var(--surface-3)'; }}
    onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = 'transparent'; }}
    >
      <Icon name={icon} size={15} stroke={active ? 'var(--accent)' : 'currentColor'} />
      <span style={{ flex: 1 }}>{label}</span>
      {badge && (
        <span className="num" style={{
          fontSize: 10.5, padding: '1px 6px',
          background: 'var(--surface-3)',
          color: 'var(--ink-3)',
          borderRadius: 4,
        }}>{badge}</span>
      )}
    </button>
  );
}
