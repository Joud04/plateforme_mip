import { useState } from 'react';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, BackButton, useToast } from '../components/primitives';

const MAX_MESSAGE = 1000;
const EMAIL_SUPPORT = 'contact@myimplantpassport.com';

// 📇 Page Contact — coordonnées du support MIP + formulaire de prise de contact.
//    Le message est transmis par le client mail de l'utilisateur (mailto), sans
//    dépendance backend : robuste même si aucun SMTP n'est configuré.
export default function Contact({ onOpenCmdK }) {
  const { push } = useToast();
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;

  const [form, setForm] = useState({
    cabinet: user?.username || '',
    email: user?.email || '',
    sujet: '',
    message: '',
  });

  const envoyer = (e) => {
    e.preventDefault();
    if (!form.sujet.trim() || !form.message.trim()) {
      push('Sujet et message sont requis.', { tone: 'warn' });
      return;
    }
    const corps = encodeURIComponent(
      `Cabinet / Nom : ${form.cabinet || '—'}\nEmail : ${form.email || '—'}\n\n${form.message}`
    );
    const sujet = encodeURIComponent(`[Contact MIP] ${form.sujet}`);
    window.location.href = `mailto:${EMAIL_SUPPORT}?subject=${sujet}&body=${corps}`;
    push('Ouverture de votre client mail…', { tone: 'success' });
  };

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };
  const restant = MAX_MESSAGE - form.message.length;

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Contact"
        subtitle="Une question, un besoin ? L'équipe My Implant Passport vous répond."
        breadcrumbs={['Espace clinique', 'Contact']}
        actions={<BackButton />}
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 760, margin: '0 auto' }}>
        {/* Coordonnées directes */}
        <div className="grid-quick" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
          <Coord icon="mail" label="Email" value={EMAIL_SUPPORT} href={`mailto:${EMAIL_SUPPORT}`} />
          <Coord icon="phone" label="Support téléphonique" value="+33 (0)1 84 80 00 00" href="tel:+33184800000" />
        </div>

        {/* Formulaire de contact */}
        <Card>
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Formulaire</div>
            <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.01em' }}>Envoyer un message</div>
          </div>
          <form onSubmit={envoyer}>
            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              <div>
                <label style={labelStyle}>Cabinet / Nom</label>
                <Input value={form.cabinet} onChange={(e) => setForm({ ...form, cabinet: e.target.value })} placeholder="Cabinet dentaire…" leading={<Icon name="box" size={14} />} maxLength={120} />
              </div>
              <div>
                <label style={labelStyle}>Email de réponse</label>
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="vous@exemple.fr" leading={<Icon name="mail" size={14} />} maxLength={160} />
              </div>
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={labelStyle}>Sujet *</label>
              <Input value={form.sujet} onChange={(e) => setForm({ ...form, sujet: e.target.value })} placeholder="Objet de votre demande" required maxLength={140} />
            </div>
            <div style={{ marginBottom: 8 }}>
              <label style={labelStyle}>Message *</label>
              <textarea
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value.slice(0, MAX_MESSAGE) })}
                placeholder="Décrivez votre demande…"
                rows={6}
                required
                style={{
                  width: '100%', padding: '10px 12px',
                  background: 'var(--surface)', color: 'var(--ink-1)',
                  border: '1px solid var(--border-2)', borderRadius: 8,
                  fontSize: 13, outline: 'none', resize: 'vertical', fontFamily: 'inherit',
                }}
              />
              <div style={{ textAlign: 'right', fontSize: 11.5, color: restant < 50 ? 'var(--warn)' : 'var(--ink-3)', marginTop: 4 }}>
                {restant} caractère{restant > 1 ? 's' : ''} restant{restant > 1 ? 's' : ''}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button type="submit" leading={<Icon name="mail" size={14} />}>Envoyer le message</Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

function Coord({ icon, label, value, href }) {
  return (
    <a href={href} style={{ textDecoration: 'none' }}>
      <Card style={{ display: 'flex', alignItems: 'center', gap: 14, transition: 'border-color .15s' }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--accent-bg)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name={icon} size={18} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{label}</div>
          <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</div>
        </div>
      </Card>
    </a>
  );
}
