import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon';
import { useToast } from './primitives';

export default function CmdK({ open, onClose }) {
  const [q, setQ] = useState('');
  const inputRef = useRef();
  const navigate = useNavigate();
  const { push } = useToast();

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 50); }, [open]);

  if (!open) return null;

  const userStr = localStorage.getItem('user');
  const currentUser = userStr ? JSON.parse(userStr) : null;
  const isAdmin = currentUser && !currentUser.f_sysdoctor && !currentUser.f_syspatient;

  const allItems = [
    { group: 'Navigation', icon: 'home',     label: 'Accueil',                 action: () => navigate('/') },
    { group: 'Navigation', icon: 'users',    label: 'Patients',                action: () => navigate('/patients') },
    { group: 'Navigation', icon: 'package',  label: 'Biomatériaux',            action: () => navigate('/biomateriaux') },
    { group: 'Navigation', icon: 'scan',     label: 'Traçabilité',             action: () => navigate('/tracabilite') },
    ...(isAdmin ? [{ group: 'Navigation', icon: 'shield', label: 'Administration', action: () => navigate('/admin') }] : []),
    { group: 'Actions',    icon: 'plus',     label: 'Nouveau patient',         shortcut: 'N', action: () => navigate('/ajouter-patient') },
    { group: 'Actions',    icon: 'qr',       label: 'Scanner un implant',     shortcut: 'S', action: () => navigate('/scanner-implant') },
    { group: 'Actions',    icon: 'file',     label: 'Ajouter un document',     action: () => navigate('/ajouter-documents') },
    { group: 'Réglages',   icon: 'user',     label: 'Mon profil',              action: () => navigate('/profil') },
    { group: 'Réglages',   icon: 'settings', label: 'Paramètres',              action: () => navigate('/parametres') },
  ];

  const items = q ? allItems.filter(i => i.label.toLowerCase().includes(q.toLowerCase())) : allItems;
  const groups = {};
  items.forEach(it => { (groups[it.group] = groups[it.group] || []).push(it); });

  const runItem = (it) => {
    it.action();
    onClose();
    setQ('');
  };

  return (
    <div className="cmdk-overlay" onClick={onClose}>
      <div className="cmdk" onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: '16px 18px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="search" size={16} stroke="var(--ink-3)" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher patients, biomatériaux, actions…"
            style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 14, color: 'var(--ink-1)' }} />
          <span className="mono" style={{ fontSize: 10.5, padding: '2px 6px', background: 'var(--surface-3)', borderRadius: 4, color: 'var(--ink-3)' }}>ESC</span>
        </div>
        <div style={{ maxHeight: '50vh', overflowY: 'auto', padding: 6 }}>
          {Object.keys(groups).map(g => (
            <div key={g}>
              <div style={{ fontSize: 10.5, color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 500, padding: '10px 12px 4px' }}>{g}</div>
              {groups[g].map((it, i) => (
                <button key={i} onClick={() => runItem(it)} style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                  padding: '8px 12px', border: 'none', background: 'transparent',
                  cursor: 'pointer', borderRadius: 6, textAlign: 'left',
                  color: 'var(--ink-1)', fontSize: 13,
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-3)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                >
                  <Icon name={it.icon} size={14} stroke="var(--ink-3)" />
                  <span style={{ flex: 1 }}>{it.label}</span>
                  {it.shortcut && <span className="mono" style={{ fontSize: 10.5, padding: '1px 6px', background: 'var(--surface-3)', borderRadius: 4, color: 'var(--ink-3)' }}>{it.shortcut}</span>}
                </button>
              ))}
            </div>
          ))}
          {items.length === 0 && (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>Aucun résultat</div>
          )}
        </div>
        <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border)', display: 'flex', gap: 14, fontSize: 11, color: 'var(--ink-4)' }}>
          <span><span className="mono" style={{ padding: '1px 5px', background: 'var(--surface-3)', borderRadius: 3 }}>↵</span> Sélectionner</span>
          <span><span className="mono" style={{ padding: '1px 5px', background: 'var(--surface-3)', borderRadius: 3 }}>↑↓</span> Naviguer</span>
          <span style={{ marginLeft: 'auto' }}>⌘K · Plateforme MIP</span>
        </div>
      </div>
    </div>
  );
}
