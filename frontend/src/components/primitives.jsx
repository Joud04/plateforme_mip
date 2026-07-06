import { useState, createContext, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon';

export const Button = ({ variant = 'primary', size = 'md', children, leading, trailing, style, ...props }) => {
  const sizes = {
    sm: { padding: '6px 10px', fontSize: 12.5, height: 28, gap: 6 },
    md: { padding: '8px 14px', fontSize: 13, height: 36, gap: 8 },
    lg: { padding: '12px 18px', fontSize: 14, height: 44, gap: 10 },
  }[size];
  const variants = {
    primary:    { background: 'var(--accent)', color: 'white', border: '1px solid transparent' },
    secondary:  { background: 'var(--surface)', color: 'var(--ink-1)', border: '1px solid var(--border-2)' },
    ghost:      { background: 'transparent', color: 'var(--ink-2)', border: '1px solid transparent' },
    danger:     { background: 'var(--surface)', color: 'var(--danger)', border: '1px solid var(--border-2)' },
    accentSoft: { background: 'var(--accent-bg)', color: 'var(--accent)', border: '1px solid var(--accent-border)' },
  };
  const baseStyle = {
    ...sizes,
    ...(variants[variant] || variants.primary),
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    borderRadius: 8,
    fontWeight: 500,
    letterSpacing: '-0.005em',
    transition: 'background .15s, border-color .15s, transform .05s',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  };
  return (
    <button {...props} style={{ ...baseStyle, ...(style || {}) }}>
      {leading}
      {children}
      {trailing}
    </button>
  );
};

export const IconButton = ({ children, tooltip, style, ...props }) => (
  <button title={tooltip} {...props} style={{
    width: 32, height: 32, borderRadius: 8,
    border: '1px solid transparent',
    background: 'transparent',
    color: 'var(--ink-2)',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer',
    transition: 'background .15s, color .15s, border-color .15s',
    ...(style || {}),
  }}
  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface-3)'; e.currentTarget.style.color = 'var(--ink-1)'; }}
  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--ink-2)'; }}
  >{children}</button>
);

// 🔙 Bouton de retour réutilisable (Liens retour). Par défaut revient à l'écran
//    précédent (navigate(-1)) ; passer `to` pour une destination fixe.
export const BackButton = ({ to, label = 'Retour', style, ...props }) => {
  const navigate = useNavigate();
  return (
    <Button
      variant="ghost"
      leading={<Icon name="arrow-left" size={13} />}
      onClick={() => (to ? navigate(to) : navigate(-1))}
      style={{ paddingLeft: 8, ...(style || {}) }}
      {...props}
    >{label}</Button>
  );
};

export const Badge = ({ tone = 'default', children, dot = false, style }) => {
  const tones = {
    default: { bg: 'var(--surface-3)', fg: 'var(--ink-2)',  dot: 'var(--ink-3)' },
    accent:  { bg: 'var(--accent-bg)', fg: 'var(--accent)', dot: 'var(--accent)' },
    warn:    { bg: 'var(--warn-bg)',   fg: 'var(--warn)',   dot: 'var(--warn)' },
    danger:  { bg: 'var(--danger-bg)', fg: 'var(--danger)', dot: 'var(--danger)' },
    info:    { bg: 'var(--info-bg)',   fg: 'var(--info)',   dot: 'var(--info)' },
  };
  const t = tones[tone] || tones.default;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '2px 8px',
      borderRadius: 999,
      background: t.bg,
      color: t.fg,
      fontSize: 11.5,
      fontWeight: 500,
      letterSpacing: '-0.005em',
      lineHeight: 1.6,
      ...style,
    }}>
      {dot && <span style={{ width: 6, height: 6, borderRadius: 999, background: t.dot }} />}
      {children}
    </span>
  );
};

export const Avatar = ({ name = '', size = 32, tone = 'accent' }) => {
  const initials = (name || '').split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase();
  const tones = {
    accent: { bg: 'var(--accent-bg)', fg: 'var(--accent)' },
    warn:   { bg: 'var(--warn-bg)',   fg: 'var(--warn)' },
    info:   { bg: 'var(--info-bg)',   fg: 'var(--info)' },
    danger: { bg: 'var(--danger-bg)', fg: 'var(--danger)' },
  };
  const t = tones[tone] || tones.accent;
  return (
    <div style={{
      width: size, height: size, borderRadius: 999,
      background: t.bg, color: t.fg,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      fontWeight: 600,
      fontSize: size * 0.4,
      letterSpacing: '-0.01em',
      flexShrink: 0,
    }}>{initials || '—'}</div>
  );
};

export const Card = ({ children, style, padded = true, ...rest }) => (
  <div {...rest} style={{
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: padded ? 20 : 0,
    ...(style || {}),
  }}>{children}</div>
);

export const Input = ({ leading, trailing, style, inputStyle, ...props }) => (
  <div style={{
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '0 12px',
    background: 'var(--surface)',
    border: '1px solid var(--border-2)',
    borderRadius: 8,
    height: 36,
    transition: 'border-color .15s, box-shadow .15s',
    ...(style || {}),
  }}>
    {leading && <span style={{ color: 'var(--ink-3)', display: 'flex' }}>{leading}</span>}
    <input {...props} style={{
      flex: 1, border: 'none', outline: 'none',
      background: 'transparent',
      fontSize: 13, color: 'var(--ink-1)',
      width: '100%',
      ...(inputStyle || {}),
    }}
    onFocus={(e) => {
      const wrap = e.currentTarget.parentElement;
      if (wrap) { wrap.style.borderColor = 'var(--accent)'; wrap.style.boxShadow = '0 0 0 3px var(--accent-bg)'; }
      props.onFocus && props.onFocus(e);
    }}
    onBlur={(e) => {
      const wrap = e.currentTarget.parentElement;
      if (wrap) { wrap.style.borderColor = 'var(--border-2)'; wrap.style.boxShadow = 'none'; }
      props.onBlur && props.onBlur(e);
    }}
    />
    {trailing}
  </div>
);

export const Sparkline = ({ data, color = 'var(--accent)', width = 120, height = 32, fill = true }) => {
  if (!data || data.length === 0) return null;
  const min = Math.min(...data), max = Math.max(...data);
  const range = max - min || 1;
  const stepX = width / (data.length - 1 || 1);
  const pts = data.map((v, i) => [i * stepX, height - ((v - min) / range) * (height - 2) - 1]);
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const fillD = `${d} L ${width} ${height} L 0 ${height} Z`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {fill && <path d={fillD} fill={color} opacity="0.10" />}
      <path d={d} stroke={color} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length-1][0]} cy={pts[pts.length-1][1]} r="2.5" fill={color} />
    </svg>
  );
};

// ============== Toasts ==============
const ToastCtx = createContext({ push: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = (msg, opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(t => [...t, { id, msg, tone: opts.tone || 'default' }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), opts.duration || 3200);
  };
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="toast-stack">
        {toasts.map(t => {
          const tones = {
            default: { icon: <Icon name="check-circle" size={16} stroke="var(--accent)" /> },
            success: { icon: <Icon name="check-circle" size={16} stroke="var(--accent)" /> },
            warn:    { icon: <Icon name="alert" size={16} stroke="var(--warn)" /> },
            danger:  { icon: <Icon name="alert" size={16} stroke="var(--danger)" /> },
          };
          const tt = tones[t.tone] || tones.default;
          return (
            <div key={t.id} className="toast">
              {tt.icon}
              <span>{t.msg}</span>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
