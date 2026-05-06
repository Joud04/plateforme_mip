import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { Button, Input, Card } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage('');

    try {
      const reponse = await fetch(`${API_URL}/api/forgot-password`, { credentials: 'include', method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }), });
      const data = await reponse.json();

      if (reponse.ok) {
        setIsError(false);
        setMessage("Un e-mail contenant le lien de réinitialisation vous a été envoyé. Pensez à vérifier vos spams.");
        setEmail('');
      } else {
        setIsError(true);
        setMessage(data.message || 'Erreur lors de l\'envoi.');
      }
    } catch {
      setIsError(true);
      setMessage('Impossible de contacter le serveur.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Card style={{ maxWidth: 460, width: '100%', padding: 36 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ marginBottom: 16, display: 'inline-flex' }}>
            <Icon name="logo-mark" size={36} />
          </div>
          <h2 className="serif" style={{ fontSize: 26, fontWeight: 500, color: 'var(--ink-1)', margin: '0 0 8px', letterSpacing: '-0.02em' }}>
            Mot de passe oublié ?
          </h2>
          <p style={{ color: 'var(--ink-3)', fontSize: 13.5, lineHeight: 1.55, margin: 0 }}>
            Saisissez l'adresse e-mail associée à votre compte. Nous vous enverrons un lien sécurisé pour créer un nouveau mot de passe.
          </p>
        </div>

        {message && (
          <div style={{
            padding: '12px 14px', marginBottom: 18, borderRadius: 8,
            background: isError ? 'var(--danger-bg)' : 'var(--accent-bg)',
            color: isError ? 'var(--danger)' : 'var(--accent)',
            border: '1px solid var(--border-2)',
            fontSize: 12.5, display: 'flex', alignItems: 'flex-start', gap: 8,
          }}>
            <Icon name={isError ? 'alert' : 'check-circle'} size={14} />
            <span>{message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
            E-mail professionnel
          </label>
          <Input
            type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="contact@clinique.com"
            leading={<Icon name="mail" size={15} />}
            style={{ height: 42, marginBottom: 24 }}
          />

          <Button type="submit" disabled={isLoading} size="lg" style={{ width: '100%', height: 44, opacity: isLoading ? 0.7 : 1 }}>
            {isLoading ? 'Envoi en cours…' : 'Envoyer le lien'}
          </Button>
        </form>

        <div style={{ marginTop: 22, textAlign: 'center' }}>
          <Link to="/login" style={{ color: 'var(--ink-3)', fontSize: 13, fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon name="arrow-left" size={12} /> Retour à la connexion
          </Link>
        </div>
      </Card>
    </div>
  );
}
