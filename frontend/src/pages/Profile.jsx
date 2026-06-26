import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Avatar, Input, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function Profile({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [profile, setProfile] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const user = JSON.parse(localStorage.getItem('user') || 'null');

  useEffect(() => {
    const token = localStorage.getItem('token');
    fetch(`${API_URL}/api/user/profile`, {
      credentials: 'include',
      headers: { 'Authorization': `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => setProfile({ ...data, password: '' }))
      .catch(() => push('Impossible de charger le profil', { tone: 'danger' }));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/user/profile`, {
        credentials: 'include',
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(profile),
      });

      if (res.ok) {
        const updatedUser = { ...user, username: profile.username, email: profile.email };
        localStorage.setItem('user', JSON.stringify(updatedUser));
        push('Profil mis à jour avec succès', { tone: 'success' });
        setTimeout(() => window.location.reload(), 800);
      } else {
        const data = await res.json().catch(() => ({}));
        push(data.message || 'Erreur lors de la sauvegarde', { tone: 'danger' });
      }
    } catch {
      push('Impossible de joindre le serveur', { tone: 'danger' });
    } finally {
      setIsSaving(false);
    }
  };

  if (!profile) {
    return (
      <div>
        <Header onOpenCmdK={onOpenCmdK} />
        <div style={{ padding: 60, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement…</div>
      </div>
    );
  }

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };
  const selectStyle = {
    width: '100%', padding: '10px 12px',
    background: 'var(--surface)', color: 'var(--ink-1)',
    border: '1px solid var(--border-2)', borderRadius: 8,
    fontSize: 13, outline: 'none', height: 36,
  };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Mon profil"
        subtitle="Gérez vos informations personnelles et de sécurité"
        breadcrumbs={['Compte', 'Profil']}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate(-1)}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32, maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, paddingBottom: 16, borderBottom: '1px solid var(--border)', marginBottom: 24 }}>
            <Avatar name={profile.username || 'U'} size={56} />
            <div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.02em', color: 'var(--ink-1)' }}>{profile.username || 'Utilisateur'}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{profile.email}</div>
            </div>
          </div>

          <form onSubmit={handleSave}>
            <SectionTitle icon="user" title="Informations générales" />

            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 24 }}>
              <div>
                <label style={labelStyle}>Nom d'utilisateur</label>
                <Input value={profile.username || ''} onChange={(e) => setProfile({ ...profile, username: e.target.value })} required />
              </div>
              <div>
                <label style={labelStyle}>Email</label>
                <Input type="email" value={profile.email || ''} onChange={(e) => setProfile({ ...profile, email: e.target.value })} required leading={<Icon name="mail" size={14} />} />
              </div>
            </div>

            <SectionTitle icon="shield-check" title="Sécurité" />

            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 24 }}>
              <div>
                <label style={labelStyle}>Mot de passe actuel</label>
                <Input
                  type="password"
                  value={profile.currentPassword || ''}
                  onChange={(e) => setProfile({ ...profile, currentPassword: e.target.value })}
                  placeholder="Requis pour changer le mot de passe"
                  leading={<Icon name="lock" size={14} />}
                />
              </div>
              <div>
                <label style={labelStyle}>Nouveau mot de passe</label>
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={profile.password || ''}
                  onChange={(e) => setProfile({ ...profile, password: e.target.value })}
                  placeholder="12 car. min, lettre + chiffre"
                  leading={<Icon name="lock" size={14} />}
                  trailing={
                    <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', display: 'flex' }}>
                      <Icon name={showPassword ? 'eye-off' : 'eye'} size={14} />
                    </button>
                  }
                />
              </div>
            </div>

            <SectionTitle icon="folder" title={profile.type === 'docteur' ? 'Informations professionnelles' : 'Informations personnelles'} />

            {profile.type === 'docteur' ? (
              <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 14, marginBottom: 24 }}>
                <div>
                  <label style={labelStyle}>Civilité</label>
                  <select value={profile.civility || '1'} onChange={(e) => setProfile({ ...profile, civility: e.target.value })} style={selectStyle}>
                    <option value="1">Dr.</option>
                    <option value="2">Pr.</option>
                    <option value="3">M.</option>
                    <option value="4">Mme</option>
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Numéro RPPS / Ordre</label>
                  <Input value={profile.medical_assoc_number || ''} onChange={(e) => setProfile({ ...profile, medical_assoc_number: e.target.value })} />
                </div>
              </div>
            ) : (
              <div style={{ marginBottom: 24, maxWidth: 320 }}>
                <label style={labelStyle}>Téléphone</label>
                <Input value={profile.phone || ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} leading={<Icon name="phone" size={14} />} />
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
              <Button type="button" variant="secondary" onClick={() => navigate(-1)}>Annuler</Button>
              <Button type="submit" disabled={isSaving} leading={<Icon name="check" size={14} />}>
                {isSaving ? 'Enregistrement…' : 'Mettre à jour'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

function SectionTitle({ icon, title }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
      <Icon name={icon} size={14} stroke="var(--accent)" />
      <span style={{ fontSize: 12, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>{title}</span>
    </div>
  );
}
