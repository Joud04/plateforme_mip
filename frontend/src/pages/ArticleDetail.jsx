import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function ArticleDetail({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { id } = useParams();
  const [article, setArticle] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    const charger = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/api/articles/${id}`, {
          credentials: 'include',
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (res.ok) {
          setArticle(await res.json());
        } else {
          setErreur(true);
        }
      } catch (err) {
        console.error(err);
        setErreur(true);
      } finally {
        setChargement(false);
      }
    };
    charger();
  }, [id]);

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        breadcrumbs={['Espace clinique', 'Articles', article?.title || '']}
        title={article?.title || (chargement ? 'Chargement…' : 'Article')}
        subtitle={article?.category}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate('/articles')}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32, maxWidth: 720, margin: '0 auto' }}>
        {chargement ? (
          <Card style={{ padding: 60, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement…</Card>
        ) : erreur || !article ? (
          <Card style={{ padding: 60, textAlign: 'center', color: 'var(--ink-3)' }}>
            Article introuvable ou non publié.
          </Card>
        ) : (
          <Card>
            {article.category && <Badge tone="accent" style={{ marginBottom: 12 }}>{article.category}</Badge>}
            <div className="num" style={{ fontSize: 11.5, color: 'var(--ink-4)', marginBottom: 16 }}>
              Publié le {new Date(article.datetime_insert).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
            {article.excerpt && (
              <div style={{ fontSize: 15, color: 'var(--ink-2)', fontStyle: 'italic', marginBottom: 18, paddingBottom: 16, borderBottom: '1px solid var(--border)', lineHeight: 1.55 }}>
                {article.excerpt}
              </div>
            )}
            <div style={{ fontSize: 14.5, color: 'var(--ink-1)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
              {article.content}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
