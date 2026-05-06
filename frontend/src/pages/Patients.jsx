import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Avatar, Input, IconButton, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function Patients({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [patients, setPatients] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState([]);

  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const token = localStorage.getItem('token');
        const reponse = await fetch(`${API_URL}/api/patients`, {
          credentials: 'include',
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (reponse.ok) {
          const data = await reponse.json();
          setPatients(data);
        }
      } catch (error) {
        console.error('Erreur réseau :', error);
      } finally {
        setChargement(false);
      }
    };
    fetchPatients();
  }, []);

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Êtes-vous sûr de vouloir supprimer le dossier de ${name} ?`)) return;
    const token = localStorage.getItem('token');
    const res = await fetch(`${API_URL}/api/patients/${id}`, {
      credentials: 'include',
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` },
    });
    if (res.ok) {
      setPatients(patients.filter((p) => p.id !== id));
      push('Dossier supprimé', { tone: 'success' });
    } else {
      push('Suppression impossible', { tone: 'danger' });
    }
  };

  const filtered = patients.filter((p) => {
    if (!q) return true;
    const haystack = [
      p.first_name, p.last_name, p.email, p.id,
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q.toLowerCase());
  });

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Patients"
        subtitle={`${patients.length} dossier${patients.length > 1 ? 's' : ''}`}
        breadcrumbs={['Espace clinique', 'Patients']}
        actions={
          <>
            <Button variant="secondary" leading={<Icon name="upload" size={13} />} onClick={() => push('Import CSV bientôt disponible', { tone: 'default' })}>Importer CSV</Button>
            <Button leading={<Icon name="plus" size={14} />} onClick={() => navigate('/ajouter-patient')}>Nouveau patient</Button>
          </>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
          <Input
            value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un patient (Nom, ID, Email)…"
            leading={<Icon name="search" size={14} />}
            style={{ width: 320 }}
          />
          <Button variant="secondary" leading={<Icon name="filter" size={13} />}>Filtres</Button>
        </div>

        {selected.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 8 }}>
            <Icon name="check-circle" size={14} stroke="var(--accent)" />
            <div style={{ fontSize: 12.5, color: 'var(--ink-1)', fontWeight: 500 }}>
              {selected.length} patient{selected.length > 1 ? 's' : ''} sélectionné{selected.length > 1 ? 's' : ''}
            </div>
            <Button variant="ghost" size="sm" leading={<Icon name="mail" size={12} />}>Email groupé</Button>
            <Button variant="ghost" size="sm" leading={<Icon name="download" size={12} />}>Exporter</Button>
            <div style={{ flex: 1 }} />
            <button onClick={() => setSelected([])} style={{ background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', fontSize: 12 }}>Tout désélectionner</button>
          </div>
        )}

        <Card padded={false}>
          <div style={{
            display: 'grid',
            gridTemplateColumns: '36px 80px 2fr 2fr 1fr 110px',
            padding: '12px 20px',
            fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface-2)',
          }}>
            <div>
              <input type="checkbox" style={{ accentColor: 'var(--accent)' }}
                checked={selected.length === filtered.length && filtered.length > 0}
                onChange={(e) => setSelected(e.target.checked ? filtered.map((p) => p.id) : [])} />
            </div>
            <div>ID</div>
            <div>Patient</div>
            <div>Email</div>
            <div>Téléphone</div>
            <div style={{ textAlign: 'right' }}>Actions</div>
          </div>

          {chargement ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>
              Chargement des données…
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>
              Aucun patient trouvé.
            </div>
          ) : filtered.map((p, i) => {
            const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Sans nom';
            return (
              <div key={p.id}
                onClick={() => navigate(`/patients/${p.id}`)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '36px 80px 2fr 2fr 1fr 110px',
                  padding: '14px 20px',
                  fontSize: 13, color: 'var(--ink-1)',
                  borderBottom: i === filtered.length - 1 ? 'none' : '1px solid var(--border)',
                  cursor: 'pointer', alignItems: 'center',
                  transition: 'background .12s',
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-2)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <div onClick={(e) => { e.stopPropagation(); toggle(p.id); }}>
                  <input type="checkbox" checked={selected.includes(p.id)} onChange={() => {}} style={{ accentColor: 'var(--accent)' }} />
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>#{p.id}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <Avatar name={fullName} size={28} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fullName}</div>
                    {p.date_birth && (
                      <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>né(e) {String(p.date_birth).slice(0, 10)}</div>
                    )}
                  </div>
                </div>
                <div style={{ color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12.5 }}>{p.email || '—'}</div>
                <div className="num" style={{ color: 'var(--ink-2)', fontSize: 12.5 }}>{p.phone || '—'}</div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                  <IconButton tooltip="Ouvrir dossier" onClick={() => navigate(`/patients/${p.id}`)}><Icon name="folder" size={14} /></IconButton>
                  <IconButton tooltip="Modifier" onClick={() => navigate(`/patients/${p.id}?edit=true`)}><Icon name="edit" size={14} /></IconButton>
                  <IconButton tooltip="Supprimer" onClick={() => handleDelete(p.id, fullName)}><Icon name="trash" size={14} /></IconButton>
                </div>
              </div>
            );
          })}

          <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-3)', borderTop: '1px solid var(--border)' }}>
            <div>Affichage <span className="num">1–{filtered.length}</span> sur <span className="num">{patients.length}</span></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Button variant="secondary" size="sm" leading={<Icon name="arrow-left" size={12} />}>Précédent</Button>
              <Button variant="secondary" size="sm" trailing={<Icon name="arrow-right" size={12} />}>Suivant</Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
