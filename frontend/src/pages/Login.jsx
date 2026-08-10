import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon';
import { Button, Input } from '../components/primitives';
import { API_URL } from '../lib/api';

const onglet = (active) => ({
  flex: 1, padding: '7px 10px', borderRadius: 6, border: 'none', cursor: 'pointer',
  background: active ? 'var(--surface)' : 'transparent',
  color: active ? 'var(--ink-1)' : 'var(--ink-2)',
  fontSize: 12.5, fontWeight: active ? 500 : 400,
  boxShadow: active ? 'var(--shadow-1)' : 'none',
});

export default function Login({ onLogin }) {
  const [searchParams] = useSearchParams();
  const [formData, setFormData] = useState({ email: '', password: '' });
  // 🔐 Se souvenir de moi : étend la durée du cookie/JWT de 24h à 30j côté backend.
  const [rememberMe, setRememberMe] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 🔑 Mode de connexion : 'password' (praticien/laboratoire) ou 'otp' (patient, code par email).
  const [mode, setMode] = useState('password');
  // 🗂️ Onglet affiché : praticien / laboratoire (tous deux en mode mot de passe) / patient (OTP).
  //    L'admin se connecte via l'onglet Praticien (non affiché publiquement).
  const [tab, setTab] = useState('praticien');
  const [otpStep, setOtpStep] = useState('email');  // 'email' → 'code'
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpInfo, setOtpInfo] = useState('');       // message d'info (code envoyé / code de test)
  const [otpLoading, setOtpLoading] = useState(false);

  // 1) Demande d'un code OTP par email (patient)
  const demanderCode = async (e) => {
    e.preventDefault();
    setErrorMsg(''); setOtpInfo(''); setOtpLoading(true);
    try {
      const rep = await fetch(`${API_URL}/api/patient/login/request-otp`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: otpEmail }),
      });
      const data = await rep.json().catch(() => ({}));
      if (rep.ok) {
        setOtpStep('code');
        // 🧪 Mode test : si le backend n'a pas de SMTP, il renvoie le code directement.
        if (data.dev_code) {
          setOtpCode(data.dev_code);
          setOtpInfo(`Mode test — votre code : ${data.dev_code}`);
        } else {
          setOtpInfo("Un code de connexion vient d'être envoyé à votre adresse email.");
        }
      } else {
        setErrorMsg(data.message || "Impossible d'envoyer le code.");
      }
    } catch {
      setErrorMsg("Impossible de contacter le serveur.");
    } finally {
      setOtpLoading(false);
    }
  };

  // 2) Vérification du code → ouverture de session patient
  const verifierCode = async (e) => {
    e.preventDefault();
    setErrorMsg(''); setOtpLoading(true);
    try {
      const rep = await fetch(`${API_URL}/api/patient/login/verify-otp`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: otpEmail, code: otpCode }),
      });
      const data = await rep.json().catch(() => ({}));
      if (rep.ok) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        onLogin && onLogin();
        window.location.assign('/');
      } else {
        setErrorMsg(data.message || "Code incorrect ou expiré.");
      }
    } catch {
      setErrorMsg("Impossible de contacter le serveur.");
    } finally {
      setOtpLoading(false);
    }
  };

  // 🔗 Cible de redirection post-login : ?next=/abonnement/paiement?... — utilisé
  //    quand l'utilisateur arrive depuis la page publique /abonnement et qu'il a
  //    déjà un compte. Sécurité : on n'accepte que des paths internes (commençant
  //    par '/'), pour éviter un open-redirect vers un domaine externe.
  const nextRaw = searchParams.get('next');
  const nextSafe = nextRaw && nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const reponse = await fetch(`${API_URL}/api/login`, { credentials: 'include', method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, remember_me: rememberMe }), });
      const data = await reponse.json();

      if (reponse.ok) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        onLogin && onLogin();
        // 🎯 Redirige vers `next` si fourni (ex: /abonnement/paiement?plan=solo_s),
        //    sinon vers la racine. window.location.assign force un reload qui re-trigger
        //    le chargement de la subscription dans App.jsx (état frais).
        //    ⚠️ On utilise window.location.assign même pour la racine (et pas navigate('/')) :
        //    au moment du clic, l'arbre est encore monté sur le Router PUBLIC (isAuthenticated
        //    pas encore basculé). Un navigate('/') y serait capté par le catch-all public et
        //    renverrait vers /abonnement. Le reload remonte App authentifié → '/' = Dashboard.
        window.location.assign(nextSafe || '/');
      } else {
        setErrorMsg(data.message || 'Email ou mot de passe incorrect.');
      }
    } catch (erreur) {
      console.error('Erreur de connexion :', erreur);
      setErrorMsg('Impossible de contacter le serveur.');
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg)' }}>
      {/* Formulaire (gauche) */}
      <div style={{ flex: '1 1 50%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 32px' }}>
        <div style={{ width: '100%', maxWidth: 380 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 64 }}>
            <Icon name="logo-mark" size={32} />
            <div style={{ fontWeight: 600, letterSpacing: '-0.01em', fontSize: 14 }}>
              MIP <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>· My Implant Passport</span>
            </div>
          </div>

          <div style={{ marginBottom: 36 }}>
            <h1 className="serif" style={{ fontSize: 40, lineHeight: 1.05, fontWeight: 500, color: 'var(--ink-1)', margin: '0 0 12px', letterSpacing: '-0.02em' }}>
              Connexion sécurisée
            </h1>
            <p style={{ color: 'var(--ink-3)', fontSize: 14.5, lineHeight: 1.55, margin: 0 }}>
              Espace sécurisé de traçabilité et de gestion des dispositifs médicaux implantables.
            </p>
          </div>

          {/* 🔀 Choix du type de compte */}
          <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8, marginBottom: 24 }}>
            <button type="button" onClick={() => { setTab('praticien'); setMode('password'); setErrorMsg(''); }} style={onglet(tab === 'praticien')}>Praticien</button>
            <button type="button" onClick={() => { setTab('labo'); setMode('password'); setErrorMsg(''); }} style={onglet(tab === 'labo')}>Laboratoire</button>
            <button type="button" onClick={() => { setTab('patient'); setMode('otp'); setErrorMsg(''); }} style={onglet(tab === 'patient')}>Patient</button>
          </div>

          {mode === 'password' && (
          <form onSubmit={handleSubmit}>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6, letterSpacing: '-0.005em' }}>
              Email professionnel
            </label>
            <Input
              type="email" name="email" required
              value={formData.email} onChange={handleChange}
              placeholder="contact@clinique.com"
              leading={<Icon name="mail" size={15} />}
              style={{ height: 42, marginBottom: 18 }}
            />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', letterSpacing: '-0.005em' }}>Mot de passe</label>
              <Link to="/forgot-password" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>Oublié ?</Link>
            </div>
            <Input
              type={showPwd ? 'text' : 'password'} name="password" required
              value={formData.password} onChange={handleChange}
              placeholder="••••••••"
              leading={<Icon name="lock" size={15} />}
              trailing={
                <button type="button" onClick={() => setShowPwd(!showPwd)} style={{ background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', display: 'flex' }}>
                  <Icon name={showPwd ? 'eye-off' : 'eye'} size={15} />
                </button>
              }
              style={{ height: 42, marginBottom: 14 }}
            />

            <label style={{
              display: 'flex', alignItems: 'center', gap: 8,
              marginBottom: 22, fontSize: 12.5, color: 'var(--ink-2)',
              cursor: 'pointer', userSelect: 'none',
            }}>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: 'var(--accent)', cursor: 'pointer' }}
              />
              <span>Se souvenir de moi <span style={{ color: 'var(--ink-4)', fontWeight: 400, fontSize: 11.5 }}>· session prolongée à 30 jours</span></span>
            </label>

            {errorMsg && (
              <div style={{
                padding: '10px 12px', marginBottom: 16,
                background: 'var(--danger-bg)', color: 'var(--danger)',
                border: '1px solid var(--border-2)', borderRadius: 8,
                fontSize: 12.5,
                display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <Icon name="alert" size={14} />
                {errorMsg}
              </div>
            )}

            <Button type="submit" size="lg" style={{ width: '100%', height: 44 }}>Se connecter →</Button>
          </form>
          )}

          {mode === 'otp' && (
          <form onSubmit={otpStep === 'email' ? demanderCode : verifierCode}>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
              Votre adresse email
            </label>
            <Input
              type="email" name="otpEmail" required
              value={otpEmail} onChange={(e) => setOtpEmail(e.target.value)}
              placeholder="vous@email.com"
              leading={<Icon name="mail" size={15} />}
              disabled={otpStep === 'code'}
              style={{ height: 42, marginBottom: 18 }}
            />

            {otpStep === 'code' && (
              <>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
                  Code reçu par email
                </label>
                <Input
                  name="otpCode" required inputMode="numeric"
                  value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  leading={<Icon name="lock" size={15} />}
                  style={{ height: 42, marginBottom: 14, letterSpacing: '0.3em' }}
                />
              </>
            )}

            {otpInfo && (
              <div style={{ padding: '10px 12px', marginBottom: 16, background: 'var(--accent-bg)', color: 'var(--accent)', border: '1px solid var(--accent-border)', borderRadius: 8, fontSize: 12.5 }}>
                {otpInfo}
              </div>
            )}
            {errorMsg && (
              <div style={{ padding: '10px 12px', marginBottom: 16, background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--border-2)', borderRadius: 8, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="alert" size={14} /> {errorMsg}
              </div>
            )}

            <Button type="submit" size="lg" disabled={otpLoading} style={{ width: '100%', height: 44 }}>
              {otpLoading ? 'Veuillez patienter…' : otpStep === 'email' ? 'Recevoir un code →' : 'Se connecter →'}
            </Button>

            {otpStep === 'code' && (
              <button type="button" onClick={() => { setOtpStep('email'); setOtpCode(''); setOtpInfo(''); setErrorMsg(''); }}
                style={{ marginTop: 14, background: 'none', border: 'none', color: 'var(--accent)', fontSize: 12.5, cursor: 'pointer', fontWeight: 500 }}>
                ← Changer d'email / renvoyer un code
              </button>
            )}
          </form>
          )}

          {/* 🚫 Accès patient : aucune auto-inscription. L'espace patient est créé par le
                praticien (lien d'activation) — la mention « Créer un compte » ne doit
                donc jamais apparaître sur cet onglet. */}
          <div style={{ marginTop: 32, fontSize: 13, color: 'var(--ink-3)' }}>
            {tab === 'patient' ? (
              <>Votre espace est créé par votre praticien : utilisez le lien d'activation reçu par email, ou connectez-vous ci-dessus avec un code.</>
            ) : (
              <>
                Pas encore de compte ?{' '}
                <Link to="/register" style={{ color: 'var(--accent)', fontWeight: 500 }}>Créer un compte</Link>
              </>
            )}
          </div>

          <div style={{ marginTop: 64, display: 'flex', gap: 16, fontSize: 11.5, color: 'var(--ink-4)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon name="shield" size={12} /> RGPD · HDS</span>
            <span>·</span>
            <span>ISO 27001</span>
          </div>

          <div style={{ marginTop: 16, display: 'flex', gap: 14, fontSize: 11.5, color: 'var(--ink-4)' }}>
            <Link to="/mentions-legales" style={{ color: 'var(--ink-4)', textDecoration: 'none' }}>Mentions légales</Link>
            <span>·</span>
            <Link to="/cgu" style={{ color: 'var(--ink-4)', textDecoration: 'none' }}>CGU</Link>
            <span>·</span>
            <Link to="/politique-confidentialite" style={{ color: 'var(--ink-4)', textDecoration: 'none' }}>Confidentialité</Link>
          </div>
        </div>
      </div>

      {/* Hero (droite) */}
      <div style={{
        flex: '1 1 50%',
        position: 'relative', overflow: 'hidden',
        background: 'linear-gradient(160deg, var(--sage-800) 0%, var(--sage-600) 60%, var(--sage-500) 100%)',
        color: 'white',
      }}>
        <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, opacity: 0.12 }}>
          <defs>
            <pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M32 0H0V32" fill="none" stroke="white" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#g)" />
        </svg>

        <div style={{ position: 'absolute', top: -120, right: -120, width: 360, height: 360, borderRadius: 999, background: 'radial-gradient(circle, rgba(255,255,255,0.15), transparent 60%)' }} />

        <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 48 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, opacity: 0.75, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: 999, background: '#9ee5c5' }} />
            Plateforme MIP
          </div>

          <div style={{ maxWidth: 460 }}>
            <div className="serif" style={{ fontSize: 56, lineHeight: 1.05, letterSpacing: '-0.02em', fontWeight: 500, marginBottom: 28 }}>
              La traçabilité implantaire,<br />
              <em style={{ fontStyle: 'italic', color: '#cdebd9' }}>réinventée</em>.
            </div>
            <p style={{ fontSize: 16, lineHeight: 1.55, opacity: 0.85, marginBottom: 36 }}>
              Centralisez vos dossiers patients, sécurisez vos lots de biomatériaux et automatisez vos rappels de contrôle — sur une seule plateforme.
            </p>

            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 28, paddingTop: 28, borderTop: '1px solid rgba(255,255,255,0.18)' }}>
              {[
                { k: '12k+', v: 'Praticiens' },
                { k: '480k', v: 'Implants suivis' },
                { k: '99.99%', v: 'Disponibilité' },
              ].map(s => (
                <div key={s.v}>
                  <div className="num" style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em' }}>{s.k}</div>
                  <div style={{ fontSize: 12, opacity: 0.7, marginTop: 2 }}>{s.v}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ fontSize: 12, opacity: 0.6 }}>
            « Un suivi qui rassure mes patients et un rappel automatique qui m'évite les oublis. »
            <div style={{ marginTop: 6, opacity: 0.8 }}>— Dr. Émilie Rambert, Lyon</div>
          </div>
        </div>
      </div>
    </div>
  );
}
