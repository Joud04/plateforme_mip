import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { Button, Input, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

// 🔑 Page d'activation patient via lien magique.
//    Le token brut arrive en query string (?token=...). Le backend le hash, vérifie expiration
//    et consomme l'invitation à la soumission du formulaire.
export default function Activate() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { push } = useToast();
    const token = params.get('token') || '';

    const [previewStatus, setPreviewStatus] = useState('loading'); // loading | ok | error
    const [previewError, setPreviewError] = useState('');
    const [patient, setPatient] = useState(null);

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [passwordConfirm, setPasswordConfirm] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState('');
    const [consentement, setConsentement] = useState(false);

    // 🔎 Au montage : vérifier la validité du token et récupérer le prénom/nom du patient.
    useEffect(() => {
        if (!token) {
            setPreviewStatus('error');
            setPreviewError("Lien d'activation manquant.");
            return;
        }
        let actif = true;
        (async () => {
            try {
                const res = await fetch(`${API_URL}/api/invitation/preview?token=${encodeURIComponent(token)}`, {
                    credentials: 'include',
                });
                const data = await res.json().catch(() => ({}));
                if (!actif) return;
                if (res.ok) {
                    setPatient(data);
                    setUsername(`${data.first_name || ''} ${data.last_name || ''}`.trim());
                    setPreviewStatus('ok');
                } else {
                    setPreviewError(data.message || "Lien invalide ou expiré.");
                    setPreviewStatus('error');
                }
            } catch (err) {
                if (!actif) return;
                setPreviewError("Impossible de contacter le serveur.");
                setPreviewStatus('error');
            }
        })();
        return () => { actif = false; };
    }, [token]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setFormError('');
        if (!consentement) {
            setFormError("Veuillez accepter les CGU et la politique de confidentialité.");
            return;
        }
        if (password.length < 12) {
            setFormError("Mot de passe : 12 caractères minimum.");
            return;
        }
        if (password !== passwordConfirm) {
            setFormError("Les deux mots de passe ne correspondent pas.");
            return;
        }
        setSubmitting(true);
        try {
            const res = await fetch(`${API_URL}/api/invitation/consume`, {
                credentials: 'include',
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, username, password, consent_cgu: true }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                push('Espace patient activé. Vous pouvez vous connecter.', { tone: 'success' });
                navigate('/login');
            } else {
                setFormError(data.message || "Impossible d'activer le compte.");
            }
        } catch (err) {
            setFormError("Impossible de contacter le serveur.");
        } finally {
            setSubmitting(false);
        }
    };

    const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };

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

                    {previewStatus === 'loading' && (
                        <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>
                            Vérification du lien…
                        </div>
                    )}

                    {previewStatus === 'error' && (
                        <>
                            <h1 className="serif" style={{ fontSize: 32, fontWeight: 500, color: 'var(--ink-1)', margin: '0 0 12px', letterSpacing: '-0.02em' }}>
                                Lien invalide
                            </h1>
                            <p style={{ color: 'var(--ink-2)', fontSize: 14, lineHeight: 1.55, marginBottom: 22 }}>
                                {previewError}
                            </p>
                            <p style={{ color: 'var(--ink-3)', fontSize: 13, marginBottom: 24 }}>
                                Demandez à votre praticien de vous générer un nouveau lien d'activation.
                            </p>
                            <Link to="/login" style={{ color: 'var(--accent)', fontWeight: 500 }}>
                                ← Retour à la page de connexion
                            </Link>
                        </>
                    )}

                    {previewStatus === 'ok' && (
                        <>
                            <h1 className="serif" style={{ fontSize: 36, fontWeight: 500, color: 'var(--ink-1)', margin: '0 0 10px', letterSpacing: '-0.02em' }}>
                                Bienvenue{patient?.first_name ? `, ${patient.first_name}` : ''}
                            </h1>
                            <p style={{ color: 'var(--ink-3)', fontSize: 14, marginBottom: 32, lineHeight: 1.5 }}>
                                Votre praticien a créé votre dossier. Choisissez un mot de passe pour activer votre espace patient.
                            </p>

                            <form onSubmit={handleSubmit}>
                                <div style={{ marginBottom: 14 }}>
                                    <label style={labelStyle}>Nom affiché</label>
                                    <Input
                                        required
                                        value={username}
                                        onChange={(e) => setUsername(e.target.value)}
                                        placeholder="Votre nom"
                                        leading={<Icon name="user" size={15} />}
                                        style={{ height: 42 }}
                                    />
                                </div>

                                <div style={{ marginBottom: 14 }}>
                                    <label style={labelStyle}>Mot de passe</label>
                                    <Input
                                        type="password"
                                        required
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="12 caractères min, lettre + chiffre"
                                        leading={<Icon name="lock" size={15} />}
                                        style={{ height: 42 }}
                                    />
                                </div>

                                <div style={{ marginBottom: 22 }}>
                                    <label style={labelStyle}>Confirmation du mot de passe</label>
                                    <Input
                                        type="password"
                                        required
                                        value={passwordConfirm}
                                        onChange={(e) => setPasswordConfirm(e.target.value)}
                                        placeholder="••••••••"
                                        leading={<Icon name="lock" size={15} />}
                                        style={{ height: 42 }}
                                    />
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
                                        J'accepte les <Link to="/cgu" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>CGU</Link>{' '}
                                        et la <Link to="/politique-confidentialite" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>politique de confidentialité</Link>{' '}
                                        (mes données de santé sont hébergées chez un hébergeur HDS certifié).
                                    </span>
                                </label>

                                {formError && (
                                    <div style={{
                                        padding: '10px 12px', marginBottom: 16,
                                        background: 'var(--danger-bg)', color: 'var(--danger)',
                                        border: '1px solid var(--border-2)', borderRadius: 8,
                                        fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 8,
                                    }}>
                                        <Icon name="alert" size={14} />
                                        {formError}
                                    </div>
                                )}

                                <Button type="submit" size="lg" disabled={submitting} style={{ width: '100%', height: 44 }}>
                                    {submitting ? 'Activation…' : 'Activer mon espace'}
                                </Button>
                            </form>

                            <div style={{ marginTop: 18, fontSize: 12, color: 'var(--ink-3)', textAlign: 'center', lineHeight: 1.5 }}>
                                Lien strictement personnel — valable jusqu'au{' '}
                                {patient?.expires_at
                                    ? new Date(patient.expires_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
                                    : '—'}.
                            </div>
                        </>
                    )}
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
                        <pattern id="g-act" width="32" height="32" patternUnits="userSpaceOnUse">
                            <path d="M32 0H0V32" fill="none" stroke="white" strokeWidth="0.5" />
                        </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill="url(#g-act)" />
                </svg>
                <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 48, maxWidth: 520, margin: '0 auto' }}>
                    <div className="serif" style={{ fontSize: 44, lineHeight: 1.05, letterSpacing: '-0.02em', fontWeight: 500, marginBottom: 24 }}>
                        Votre passeport implantaire,<br />
                        <em style={{ fontStyle: 'italic', color: '#cdebd9' }}>en toute sécurité</em>.
                    </div>
                    <p style={{ fontSize: 15, lineHeight: 1.55, opacity: 0.85 }}>
                        Activez votre espace personnel pour consulter vos implants, télécharger vos documents
                        et garder un historique de votre suivi dentaire.
                    </p>
                </div>
            </div>
        </div>
    );
}
