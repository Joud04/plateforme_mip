import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { Button, Input, Card } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage('');

    if (!token) {
      setMessage('Lien invalide. Aucun jeton de sécurité détecté.');
      setIsLoading(false);
      return;
    }

    try {
      const reponse = await fetch(`${API_URL}/api/reset-password`, { credentials: 'include', method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }), });
      const data = await reponse.json();

      if (reponse.ok) {
        setIsSuccess(true);
        setMessage('Votre mot de passe a été modifié avec succès !');
        setTimeout(() => navigate('/login'), 3000);
      } else {
        setMessage(data.message || 'Erreur lors de la modification.');
      }
    } catch {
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
            Nouveau mot de passe
          </h2>
          <p style={{ color: 'var(--ink-3)', fontSize: 13.5, lineHeight: 1.55, margin: 0 }}>
            Veuillez choisir un nouveau mot de passe fort pour sécuriser votre compte.
          </p>
        </div>

        {message && (
          <div style={{
            padding: '12px 14px', marginBottom: 18, borderRadius: 8,
            background: isSuccess ? 'var(--accent-bg)' : 'var(--danger-bg)',
            color: isSuccess ? 'var(--accent)' : 'var(--danger)',
            border: '1px solid var(--border-2)',
            fontSize: 12.5, display: 'flex', alignItems: 'flex-start', gap: 8,
          }}>
            <Icon name={isSuccess ? 'check-circle' : 'alert'} size={14} />
            <span>{message}</span>
          </div>
        )}

        {!isSuccess && (
          <form onSubmit={handleSubmit}>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
              Nouveau mot de passe
            </label>
            <Input
              type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
              leading={<Icon name="lock" size={15} />}
              style={{ height: 42, marginBottom: 24 }}
            />
            <Button type="submit" disabled={isLoading} size="lg" style={{ width: '100%', height: 44, opacity: isLoading ? 0.7 : 1 }}>
              {isLoading ? 'Modification…' : 'Enregistrer'}
            </Button>
          </form>
        )}

        <div style={{ marginTop: 22, textAlign: 'center' }}>
          <Link to="/login" style={{ color: 'var(--ink-3)', fontSize: 13, fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon name="arrow-left" size={12} /> Retour à la connexion
          </Link>
        </div>
      </Card>
    </div>
  );
}
