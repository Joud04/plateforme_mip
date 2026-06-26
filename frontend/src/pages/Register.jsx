import { useState, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon';
import { Button, Input, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function Register() {
  const navigate = useNavigate();
  const { push } = useToast();
  const [searchParams] = useSearchParams();
  const [errorMsg, setErrorMsg] = useState('');

  // 🔀 Plateforme uniquement accessible par paiement : toute inscription docteur DOIT
  //    passer par /abonnement/inscription (wizard atomique compte + mandat). On
  //    redirige systématiquement, avec le plan en query si présent. Les patients sont
  //    gérés via /activate (lien magique reçu par email du praticien).
  const planChoisi = searchParams.get('plan') || '';
  useEffect(() => {
    if (planChoisi) {
      navigate(`/abonnement/inscription?plan=${encodeURIComponent(planChoisi)}`, { replace: true });
    } else {
      navigate('/abonnement', { replace: true });
    }
  }, [planChoisi, navigate]);

  // 🩺 Cette page ne gère plus que l'inscription Docteur.
  //    Les patients reçoivent un lien magique (`/activate?token=...`) de leur praticien.
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    role: 'docteur',
    civility: '1',
    medical_assoc_number: '',
    f_country: '1',
  });
  // ✅ Consentement RGPD obligatoire — checkbox séparée du formData
  //    (envoyée séparément au backend pour rester explicite).
  const [consentement, setConsentement] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!consentement) {
      setErrorMsg("Veuillez accepter les CGU et la politique de confidentialité.");
      return;
    }
    try {
      const reponse = await fetch(`${API_URL}/api/register`, { credentials: 'include', method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, consent_cgu: true }), });
      const data = await reponse.json();

      if (!reponse.ok) {
        setErrorMsg(data.message || 'Erreur lors de la création du compte.');
        return;
      }

      // 🔑 Auto-login : on enchaîne avec /api/login pour récupérer le cookie de session
      //    et le token, puis on redirige vers /abonnement/paiement avec le plan choisi
      //    (ou /login en cas d'échec inattendu de l'auto-login).
      try {
        const resLogin = await fetch(`${API_URL}/api/login`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: formData.email, password: formData.password }),
        });
        if (resLogin.ok) {
          const loginData = await resLogin.json();
          localStorage.setItem('token', loginData.token);
          localStorage.setItem('user', JSON.stringify(loginData.user));
          push('Compte créé. Tu es connecté.', { tone: 'success' });
          // Si un plan était choisi en amont → on enchaîne vers le formulaire de paiement.
          if (planChoisi) {
            window.location.assign(`/abonnement/paiement?plan=${encodeURIComponent(planChoisi)}`);
          } else {
            window.location.assign('/abonnement');
          }
          return;
        }
      } catch { /* fallback ci-dessous */ }

      // Auto-login KO (cas rare) : on bascule vers /login pour que l'utilisateur retape.
      push('Compte créé. Connecte-toi pour continuer.', { tone: 'success' });
      navigate(planChoisi ? `/login?next=${encodeURIComponent(`/abonnement/paiement?plan=${planChoisi}`)}` : '/login');
    } catch (erreur) {
      console.error('Erreur de connexion :', erreur);
      setErrorMsg('Impossible de contacter le serveur.');
    }
  };

  const selectStyle = {
    width: '100%', padding: '10px 12px',
    background: 'var(--surface)', color: 'var(--ink-1)',
    border: '1px solid var(--border-2)', borderRadius: 8,
    fontSize: 13, outline: 'none', cursor: 'pointer',
  };

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6, letterSpacing: '-0.005em' };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg)' }}>
      <div style={{ flex: '1 1 50%', overflowY: 'auto', padding: '48px 32px' }}>
        <div style={{ maxWidth: 460, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 40 }}>
            <Icon name="logo-mark" size={32} />
            <div style={{ fontWeight: 600, letterSpacing: '-0.01em', fontSize: 14 }}>
              MIP <span style={{ color: 'var(--ink-3)', fontWeight: 400 }}>· My Implant Passport</span>
            </div>
          </div>

          <h1 className="serif" style={{ fontSize: 36, fontWeight: 500, color: 'var(--ink-1)', margin: '0 0 10px', letterSpacing: '-0.02em' }}>
            Création de compte
          </h1>
          <p style={{ color: 'var(--ink-3)', fontSize: 14, marginBottom: 32 }}>
            Rejoignez MIP pour gérer votre traçabilité implantaire.
          </p>


          <form onSubmit={handleSubmit}>
            <div style={{
              background: 'var(--accent-bg)',
              border: '1px solid var(--accent-border)',
              borderRadius: 'var(--radius)',
              padding: 12, marginBottom: 18,
              fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5,
              display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <Icon name="info" size={14} stroke="var(--accent)" />
              <span>
                Vous êtes patient ? Utilisez le lien d'activation envoyé par votre praticien.
              </span>
            </div>

            {formData.role === 'docteur' && (
              <div style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
                padding: 18, marginBottom: 18,
              }}>
                <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 14 }}>
                  Informations médicales
                </div>

                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12, marginBottom: 14 }}>
                  <div>
                    <label style={labelStyle}>Civilité</label>
                    <select name="civility" value={formData.civility} onChange={handleChange} style={selectStyle}>
                      <option value="1">Dr.</option>
                      <option value="2">Pr.</option>
                      <option value="3">M.</option>
                      <option value="4">Mme</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>N° d'Ordre / RPPS</label>
                    <Input name="medical_assoc_number" required value={formData.medical_assoc_number} onChange={handleChange} placeholder="Ex: 10012345678" style={{ height: 40 }} />
                  </div>
                </div>

                <label style={labelStyle}>Pays d'exercice</label>
                <select name="f_country" value={formData.f_country} onChange={handleChange} style={selectStyle}>
                  <option value="1">France</option>
                  <option value="2">Belgique</option>
                  <option value="3">Suisse</option>
                  <option value="4">Canada</option>
                </select>
              </div>
            )}

            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Nom complet (ou d'utilisateur)</label>
              <Input name="username" required value={formData.username} onChange={handleChange} placeholder="Ex: Jean Dupont" leading={<Icon name="user" size={15} />} style={{ height: 42 }} />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={labelStyle}>Email professionnel</label>
              <Input type="email" name="email" required value={formData.email} onChange={handleChange} placeholder="contact@clinique.com" leading={<Icon name="mail" size={15} />} style={{ height: 42 }} />
            </div>

            <div style={{ marginBottom: 22 }}>
              <label style={labelStyle}>Mot de passe</label>
              <Input type="password" name="password" required value={formData.password} onChange={handleChange} placeholder="••••••••" leading={<Icon name="lock" size={15} />} style={{ height: 42 }} />
            </div>

            <label style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              marginBottom: 18, fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5,
              cursor: 'pointer',
            }}>
              <input
                type="checkbox"
                checked={consentement}
                onChange={(e) => setConsentement(e.target.checked)}
                style={{ marginTop: 2, accentColor: 'var(--accent)', cursor: 'pointer' }}
              />
              <span>
                J'accepte les <Link to="/cgu" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>Conditions Générales d'Utilisation</Link>{' '}
                et la <Link to="/politique-confidentialite" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>politique de confidentialité</Link>{' '}
                (hébergement HDS, RGPD).
              </span>
            </label>

            {errorMsg && (
              <div style={{
                padding: '10px 12px', marginBottom: 16,
                background: 'var(--danger-bg)', color: 'var(--danger)',
                border: '1px solid var(--border-2)', borderRadius: 8,
                fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <Icon name="alert" size={14} />
                {errorMsg}
              </div>
            )}

            <Button type="submit" size="lg" style={{ width: '100%', height: 44 }}>Créer le compte</Button>
          </form>

          <div style={{ marginTop: 22, fontSize: 13, color: 'var(--ink-3)', textAlign: 'center' }}>
            Déjà un compte ? <Link to="/login" style={{ color: 'var(--accent)', fontWeight: 500 }}>Se connecter</Link>
          </div>

          <div style={{ marginTop: 20, display: 'flex', gap: 14, fontSize: 11.5, color: 'var(--ink-4)', justifyContent: 'center' }}>
            <Link to="/mentions-legales" style={{ color: 'var(--ink-4)', textDecoration: 'none' }}>Mentions légales</Link>
            <span>·</span>
            <Link to="/cgu" style={{ color: 'var(--ink-4)', textDecoration: 'none' }}>CGU</Link>
            <span>·</span>
            <Link to="/politique-confidentialite" style={{ color: 'var(--ink-4)', textDecoration: 'none' }}>Confidentialité</Link>
          </div>
        </div>
      </div>

      <div style={{
        flex: '1 1 50%',
        position: 'relative', overflow: 'hidden',
        background: 'linear-gradient(160deg, var(--sage-800) 0%, var(--sage-600) 60%, var(--sage-500) 100%)',
        color: 'white',
      }}>
        <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, opacity: 0.12 }}>
          <defs>
            <pattern id="g2" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M32 0H0V32" fill="none" stroke="white" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#g2)" />
        </svg>
        <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 48, maxWidth: 520, margin: '0 auto' }}>
          <div className="serif" style={{ fontSize: 48, lineHeight: 1.05, letterSpacing: '-0.02em', fontWeight: 500, marginBottom: 24 }}>
            La traçabilité implantaire,<br />
            <em style={{ fontStyle: 'italic', color: '#cdebd9' }}>réinventée</em>.
          </div>
          <p style={{ fontSize: 15, lineHeight: 1.55, opacity: 0.85 }}>
            MIP centralise vos dossiers patients, sécurise la traçabilité de vos biomatériaux et optimise le suivi de vos implants en une seule interface intelligente.
          </p>
        </div>
      </div>
    </div>
  );
}
