import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

const TYPES = [
  { k: 'bug',      label: 'Signaler un bug',     icon: 'alert' },
  { k: 'question', label: 'Poser une question',  icon: 'help' },
  { k: 'avis',     label: 'Donner un avis',      icon: 'star' },
  { k: 'autre',    label: 'Autre',               icon: 'edit' },
];

const STATUS_TONE = {
  ouvert:    { tone: 'info',    label: 'Ouvert' },
  en_cours:  { tone: 'warn',    label: 'En cours' },
  resolu:    { tone: 'accent',  label: 'Résolu' },
  ferme:     { tone: 'default', label: 'Fermé' },
};

export default function Feedback({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [type, setType] = useState('bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState(0);       // ⭐ note 1-5, uniquement pour un avis
  const [hoverRating, setHoverRating] = useState(0);
  const [envoiEnCours, setEnvoiEnCours] = useState(false);
  const [tickets, setTickets] = useState([]);
  const [chargement, setChargement] = useState(true);

  const charger = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/tickets/me`, {
        credentials: 'include',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) setTickets(await res.json());
    } catch (err) {
      console.error('Erreur chargement tickets', err);
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => { charger(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) {
      push('Sujet et message requis.', { tone: 'warn' });
      return;
    }
    setEnvoiEnCours(true);
    try {
      const token = localStorage.getItem('token');
      // ⭐ La note n'est transmise que pour un avis (1-5).
      const payload = { type, subject, message };
      if (type === 'avis' && rating > 0) payload.rating = rating;
      const res = await fetch(`${API_URL}/api/tickets`, {
        credentials: 'include',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        push('Message envoyé. Notre équipe vous répondra rapidement.', { tone: 'success' });
        setSubject(''); setMessage(''); setRating(0);
        charger();
      } else {
        push('Erreur lors de l\'envoi', { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setEnvoiEnCours(false);
    }
  };

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Aide & Feedback"
        subtitle="Signalez un bug, posez une question ou donnez votre avis sur l'application"
        breadcrumbs={['Système', 'Feedback']}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate('/')}>Retour</Button>}
      />

      <div className="page-fade grid-2" style={{ padding: 32, display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 16, alignItems: 'flex-start' }}>
        <Card>
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Nouveau message</div>
            <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Écrire à l'équipe MIP</div>
          </div>

          <form onSubmit={handleSubmit}>
            <label style={labelStyle}>Type</label>
            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6, marginBottom: 14 }}>
              {TYPES.map((t) => (
                <button type="button" key={t.k} onClick={() => setType(t.k)} style={{
                  padding: '8px 10px',
                  borderRadius: 7,
                  border: '1px solid ' + (type === t.k ? 'var(--accent)' : 'var(--border-2)'),
                  background: type === t.k ? 'var(--accent-bg)' : 'var(--surface)',
                  color: type === t.k ? 'var(--accent)' : 'var(--ink-2)',
                  cursor: 'pointer',
                  fontSize: 12.5, fontWeight: 500,
                  display: 'inline-flex', alignItems: 'center', gap: 8, justifyContent: 'flex-start',
                }}>
                  <Icon name={t.icon} size={13} />
                  {t.label}
                </button>
              ))}
            </div>

            {/* ⭐ Notation par étoiles — affichée uniquement pour « Donner un avis » */}
            {type === 'avis' && (
              <div style={{ marginBottom: 14 }}>
                <label style={labelStyle}>Votre note</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} role="radiogroup" aria-label="Note de 1 à 5 étoiles">
                  {[1, 2, 3, 4, 5].map((n) => {
                    const actif = (hoverRating || rating) >= n;
                    return (
                      <button
                        type="button"
                        key={n}
                        onClick={() => setRating(n === rating ? 0 : n)}
                        onMouseEnter={() => setHoverRating(n)}
                        onMouseLeave={() => setHoverRating(0)}
                        aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
                        aria-checked={rating === n}
                        role="radio"
                        style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', lineHeight: 0, color: actif ? '#f5a623' : 'var(--ink-4)' }}
                      >
                        <Icon name="star" size={26} fill={actif ? '#f5a623' : 'none'} stroke={actif ? '#f5a623' : 'currentColor'} />
                      </button>
                    );
                  })}
                  <span style={{ marginLeft: 8, fontSize: 12.5, color: 'var(--ink-3)' }}>
                    {rating > 0 ? `${rating}/5` : 'Cliquez pour noter'}
                  </span>
                </div>
              </div>
            )}

            <label style={labelStyle}>Sujet</label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Résumé en une ligne…" maxLength={200} required style={{ marginBottom: 12 }} />

            <label style={labelStyle}>Message</label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Décrivez votre demande, le contexte, les étapes pour reproduire…"
              required
              maxLength={5000}
              rows={6}
              style={{
                width: '100%',
                padding: '10px 12px',
                background: 'var(--surface)',
                color: 'var(--ink-1)',
                border: '1px solid var(--border-2)',
                borderRadius: 8,
                fontSize: 13,
                fontFamily: 'inherit',
                resize: 'vertical',
                outline: 'none',
                marginBottom: 16,
              }}
            />

            {/* 📬 Destinataire explicite : l'utilisateur sait qui reçoit sa demande. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--ink-3)', marginBottom: 12 }}>
              <Icon name="mail" size={12} />
              Votre message est transmis à l'équipe support MIP — <span className="mono">contact@myimplantpassport.com</span>
            </div>

            <Button type="submit" disabled={envoiEnCours} leading={<Icon name="check" size={14} />} style={{ width: '100%' }}>
              {envoiEnCours ? 'Envoi…' : 'Envoyer'}
            </Button>
          </form>
        </Card>

        <Card padded={false}>
          <div style={{ padding: '18px 20px', borderBottom: tickets.length > 0 ? '1px solid var(--border)' : 'none' }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Historique</div>
            <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2 }}>Mes demandes</div>
          </div>

          {chargement ? (
            <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement…</div>
          ) : tickets.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
              Aucune demande pour le moment.
            </div>
          ) : tickets.map((t) => {
            const s = STATUS_TONE[t.status] || STATUS_TONE.ouvert;
            return (
              <div key={t.id} style={{ padding: '16px 20px', borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{t.subject}</div>
                  <Badge tone={s.tone} dot>{s.label}</Badge>
                </div>
                {t.rating > 0 && (
                  <div style={{ display: 'flex', gap: 1, marginBottom: 6, color: '#f5a623' }} aria-label={`Note ${t.rating} sur 5`}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Icon key={n} name="star" size={14} fill={n <= t.rating ? '#f5a623' : 'none'} stroke={n <= t.rating ? '#f5a623' : 'var(--ink-4)'} />
                    ))}
                  </div>
                )}
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 8, whiteSpace: 'pre-wrap' }}>{t.message}</div>
                {t.admin_response && (
                  <div style={{ marginTop: 8, padding: 10, background: 'var(--accent-bg)', borderRadius: 6, fontSize: 12.5, color: 'var(--ink-2)', borderLeft: '3px solid var(--accent)' }}>
                    <div style={{ fontWeight: 500, color: 'var(--accent)', marginBottom: 4 }}>Réponse de l'équipe</div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{t.admin_response}</div>
                  </div>
                )}
                <div className="num" style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 6 }}>
                  {new Date(t.datetime_insert).toLocaleString('fr-FR')}
                </div>
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}
