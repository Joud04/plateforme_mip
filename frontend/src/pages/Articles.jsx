import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function Articles({ onOpenCmdK }) {
  const navigate = useNavigate();
  const [articles, setArticles] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [q, setQ] = useState('');

  useEffect(() => {
    const charger = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/api/articles`, {
          credentials: 'include',
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (res.ok) setArticles(await res.json());
      } catch (err) {
        console.error('Erreur chargement articles', err);
      } finally {
        setChargement(false);
      }
    };
    charger();
  }, []);

  const filtered = articles.filter((a) => {
    if (!q) return true;
    const haystack = `${a.title} ${a.excerpt || ''} ${a.category || ''}`.toLowerCase();
    return haystack.includes(q.toLowerCase());
  });

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Articles & Best Practices"
        subtitle="Guides, bonnes pratiques et actualités du secteur dentaire"
        breadcrumbs={['Espace clinique', 'Articles']}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate('/')}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher un article…"
          leading={<Icon name="search" size={14} />}
          style={{ maxWidth: 400 }}
        />

        {chargement ? (
          <Card style={{ padding: 60, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement des articles…</Card>
        ) : filtered.length === 0 ? (
          <Card style={{ padding: 60, textAlign: 'center', color: 'var(--ink-3)' }}>
            {articles.length === 0 ? "Aucun article publié pour le moment." : "Aucun résultat."}
          </Card>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
            {filtered.map((a) => (
              <Card
                key={a.id}
                onClick={() => navigate(`/articles/${a.id}`)}
                style={{ cursor: 'pointer', padding: 0, overflow: 'hidden', transition: 'transform .15s, box-shadow .15s' }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = 'var(--shadow-2)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = 'none'; }}
              >
                <div style={{ height: 80, background: 'linear-gradient(135deg, var(--accent-bg), var(--surface-3))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="file" size={28} stroke="var(--accent)" />
                </div>
                <div style={{ padding: 18 }}>
                  {a.category && <Badge tone="accent" style={{ marginBottom: 8 }}>{a.category}</Badge>}
                  <div className="serif" style={{ fontSize: 17, fontWeight: 500, marginBottom: 6, letterSpacing: '-0.01em', lineHeight: 1.3 }}>{a.title}</div>
                  {a.excerpt && (
                    <div style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.5, marginBottom: 10 }}>
                      {a.excerpt.length > 120 ? a.excerpt.slice(0, 120) + '…' : a.excerpt}
                    </div>
                  )}
                  <div className="num" style={{ fontSize: 11, color: 'var(--ink-4)' }}>{formatDate(a.datetime_insert)}</div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
