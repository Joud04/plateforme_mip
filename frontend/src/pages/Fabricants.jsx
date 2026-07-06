import { useState, useEffect } from 'react';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Card, Badge, BackButton, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

// 🏭 Annuaire des fabricants d'implants indexés sur la plateforme + section "À venir".
export default function Fabricants({ onOpenCmdK }) {
  const { push } = useToast();
  const [indexed, setIndexed] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    const charger = async () => {
      try {
        const token = localStorage.getItem('token');
        const rep = await fetch(`${API_URL}/api/manufacturers`, {
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (rep.ok) {
          const data = await rep.json();
          setIndexed(data.indexed || []);
          setUpcoming(data.upcoming || []);
        } else {
          push("Impossible de charger l'annuaire des fabricants.", { tone: 'danger' });
        }
      } catch {
        push('Impossible de contacter le serveur.', { tone: 'danger' });
      } finally {
        setChargement(false);
      }
    };
    charger();
  }, [push]);

  const carte = (nom, indexe) => (
    <div key={nom} style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '14px 16px',
      border: '1px solid var(--border)', borderRadius: 10,
      background: 'var(--surface)',
    }}>
      <div style={{ width: 38, height: 38, borderRadius: 8, background: 'var(--accent-bg)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon name="box" size={17} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nom}</div>
        <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{indexe ? 'Indexé sur la plateforme' : 'Intégration à venir'}</div>
      </div>
      <Badge tone={indexe ? 'accent' : 'default'} dot>{indexe ? 'Actif' : 'À venir'}</Badge>
    </div>
  );

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Fabricants"
        subtitle="Registre des fabricants d'implants référencés sur la plateforme"
        breadcrumbs={['Espace clinique', 'Fabricants']}
        actions={<BackButton />}
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <Card>
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Indexés</div>
            <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.01em' }}>
              {indexed.length} fabricant{indexed.length > 1 ? 's' : ''} référencé{indexed.length > 1 ? 's' : ''}
            </div>
          </div>
          {chargement ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Chargement…</div>
          ) : indexed.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', padding: '8px 0' }}>Aucun fabricant indexé pour le moment.</div>
          ) : (
            <div className="grid-quick" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              {indexed.map((m) => carte(m, true))}
            </div>
          )}
        </Card>

        {upcoming.length > 0 && (
          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>À venir</div>
              <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.01em' }}>
                Prochaines intégrations
              </div>
            </div>
            <div className="grid-quick" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              {upcoming.map((m) => carte(m, false))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
