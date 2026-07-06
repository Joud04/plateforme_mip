import { useState, useEffect } from 'react';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input, IconButton, BackButton, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

const STATUS_LABEL = { ouvert: 'Ouvert', en_cours: 'En cours', resolu: 'Résolu', ferme: 'Fermé' };
const STATUS_TONE  = { ouvert: 'info', en_cours: 'warn', resolu: 'accent', ferme: 'default' };

export default function AdminPanel({ onOpenCmdK }) {
  const { push } = useToast();
  const [activeTab, setActiveTab] = useState('utilisateurs');
  const [users, setUsers] = useState([]);
  const [implants, setImplants] = useState([]);
  const [pendingImplants, setPendingImplants] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [newImplant, setNewImplant] = useState({ reference: '', summary: '', marque: '', taille: '', diametre: '', longueur: '', EAN14: '' });
  const [loading, setLoading] = useState(true);
  const [responseDraft, setResponseDraft] = useState({});  // { ticketId: 'texte de réponse' }

  const fetchAdminData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { 'Authorization': `Bearer ${token}` };

      const [resUsers, resImplants, resPending, resTickets] = await Promise.all([
        fetch(`${API_URL}/api/admin/users`, { credentials: 'include', headers }),
        fetch(`${API_URL}/api/admin/implants`, { credentials: 'include', headers }),
        fetch(`${API_URL}/api/admin/implants/pending`, { credentials: 'include', headers }),
        fetch(`${API_URL}/api/admin/tickets`, { credentials: 'include', headers }),
      ]);

      if (resUsers.ok && resImplants.ok) {
        setUsers(await resUsers.json());
        setImplants(await resImplants.json());
      } else {
        push('Accès refusé. Droits administrateur requis.', { tone: 'danger' });
      }
      // Implants en attente de validation (workflow biocompatibilité)
      if (resPending.ok) setPendingImplants(await resPending.json());
      // Tickets : route 503 si migration tickets non appliquée — silencieux
      if (resTickets.ok) setTickets(await resTickets.json());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // 🎫 Mettre à jour un ticket (statut + réponse admin)
  const updateTicket = async (ticketId, payload) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/tickets/${ticketId}`, {
        credentials: 'include',
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        push('Ticket mis à jour.', { tone: 'success' });
        fetchAdminData();
      } else {
        push("Échec de la mise à jour.", { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchAdminData();
  }, []);

  const handleAddImplant = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/implants`, {
        credentials: 'include',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(newImplant),
      });

      if (res.ok) {
        push('Implant ajouté au catalogue', { tone: 'success' });
        setNewImplant({ reference: '', summary: '', marque: '', taille: '', diametre: '', longueur: '', EAN14: '' });
        fetchAdminData();
      } else {
        const d = await res.json().catch(() => ({}));
        push(d.message || "Ajout impossible.", { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
    }
  };

  // ✅ Validation des implants ajoutés manuellement par les praticiens
  const validerImplant = async (id, action, reason) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/implants/${id}/${action}`, {
        credentials: 'include', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(action === 'reject' ? { reason: reason || '' } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push(data.message || (action === 'approve' ? 'Implant approuvé.' : 'Implant rejeté.'), { tone: 'success' });
        fetchAdminData();
      } else {
        push(data.message || "Action impossible.", { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleStatus = async (user) => {
    const action = user.is_active ? 'suspendre' : 'réactiver';
    if (!window.confirm(`Voulez-vous ${action} le compte de ${user.username} ?`)) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/users/${user.id}/status`, {
        credentials: 'include',
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ is_active: user.is_active ? 0 : 1 }),
      });
      const data = await res.json();
      if (res.ok) {
        push(data.message, { tone: 'success' });
        fetchAdminData();
      } else {
        push(data.message || `Impossible de ${action} ce compte.`, { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteImplant = async (id) => {
    if (!window.confirm('Voulez-vous vraiment retirer cet implant du catalogue global ?')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/implants/${id}`, {
        credentials: 'include',
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      });

      if (res.ok) {
        push('Implant retiré', { tone: 'success' });
        fetchAdminData();
      } else {
        const errorData = await res.json();
        push(errorData.message || 'Suppression impossible', { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Super-Administration"
        subtitle="Gérer les utilisateurs et le catalogue mondial d'implants"
        breadcrumbs={['Système', 'Administration']}
        actions={
          <>
            <BackButton />
            <Button leading={<Icon name="shield-check" size={13} />} onClick={() => window.location.assign('/admin/abonnements')}>
              Gérer les abonnements
            </Button>
          </>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="grid-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          <MiniStat label="Utilisateurs totaux" value={users.length} icon="users" />
          <MiniStat label="Docteurs inscrits" value={users.filter((u) => u.role === 'Docteur').length} icon="shield-check" />
          <MiniStat label="Catalogue d'implants" value={implants.length} icon="database" />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8, alignSelf: 'flex-start' }}>
          {[
            { k: 'utilisateurs', label: 'Comptes utilisateurs', icon: 'users' },
            { k: 'catalogue',    label: 'Catalogue global',     icon: 'database' },
            { k: 'validations',  label: `Validations${pendingImplants.length>0 ? ' ('+pendingImplants.length+')' : ''}`, icon: 'shield-check' },
            { k: 'tickets',      label: `Tickets${tickets.filter(t=>t.status==='ouvert').length>0 ? ' ('+tickets.filter(t=>t.status==='ouvert').length+')' : ''}`, icon: 'help' },
          ].map((t) => (
            <button key={t.k} onClick={() => setActiveTab(t.k)} style={{
              padding: '6px 12px', borderRadius: 6, border: 'none', cursor: 'pointer',
              background: activeTab === t.k ? 'var(--surface)' : 'transparent',
              color: activeTab === t.k ? 'var(--ink-1)' : 'var(--ink-2)',
              fontSize: 12.5, fontWeight: activeTab === t.k ? 500 : 400,
              boxShadow: activeTab === t.k ? 'var(--shadow-1)' : 'none',
              display: 'inline-flex', alignItems: 'center', gap: 6,
            }}>
              <Icon name={t.icon} size={13} />
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <Card style={{ padding: 60, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement des données…</Card>
        ) : activeTab === 'validations' ? (
          <Card padded={false}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500 }}>Implants en attente de validation</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>
                Références ajoutées manuellement par les praticiens — à approuver ou rejeter avant publication au catalogue.
              </div>
            </div>
            {pendingImplants.length === 0 ? (
              <div style={{ padding: 50, textAlign: 'center', color: 'var(--ink-3)' }}>Aucun implant en attente. ✓</div>
            ) : pendingImplants.map((imp, i) => (
              <div key={imp.id} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                padding: '14px 20px', borderBottom: i === pendingImplants.length - 1 ? 'none' : '1px solid var(--border)',
              }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 500 }}>
                    <span className="mono">{imp.reference}</span>
                    {imp.marque ? <span style={{ color: 'var(--ink-2)' }}> · {imp.marque}</span> : null}
                    {imp.summary ? <span style={{ color: 'var(--ink-3)' }}> · {imp.summary}</span> : null}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>
                    {[imp.taille && `Taille ${imp.taille}`, imp.diametre && `Ø ${imp.diametre}`, imp.longueur && `L ${imp.longueur}`, imp.EAN14 && `EAN ${imp.EAN14}`].filter(Boolean).join(' · ') || '—'}
                    {(imp.doctor_first_name || imp.doctor_last_name) && (
                      <> · demandé par {imp.doctor_first_name || ''} {imp.doctor_last_name || ''}</>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <Button size="sm" leading={<Icon name="check" size={12} />} onClick={() => validerImplant(imp.id, 'approve')}>Approuver</Button>
                  <Button size="sm" variant="danger" leading={<Icon name="x" size={12} />} onClick={() => {
                    const reason = window.prompt("Motif du rejet (optionnel) :", '');
                    if (reason === null) return; // annulé
                    validerImplant(imp.id, 'reject', reason);
                  }}>Rejeter</Button>
                </div>
              </div>
            ))}
          </Card>
        ) : activeTab === 'tickets' ? (
          <Card padded={false}>
            {tickets.length === 0 ? (
              <div style={{ padding: 60, textAlign: 'center', color: 'var(--ink-3)' }}>
                Aucun ticket pour le moment.
              </div>
            ) : tickets.map((t, i) => (
              <div key={t.id} style={{ padding: 18, borderBottom: i === tickets.length - 1 ? 'none' : '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 12 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 500 }}>{t.subject}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>
                      <span className="mono">#{t.id}</span> · {t.username || 'Utilisateur'} ({t.email}) · {new Date(t.datetime_insert).toLocaleString('fr-FR')}
                    </div>
                  </div>
                  <Badge tone={STATUS_TONE[t.status] || 'default'} dot>{STATUS_LABEL[t.status] || t.status}</Badge>
                  <Badge tone="default">{t.type}</Badge>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-2)', whiteSpace: 'pre-wrap', padding: '8px 0', borderTop: '1px solid var(--border)' }}>
                  {t.message}
                </div>
                {t.admin_response && (
                  <div style={{ marginTop: 8, padding: 10, background: 'var(--accent-bg)', borderRadius: 6, fontSize: 12.5, borderLeft: '3px solid var(--accent)' }}>
                    <div style={{ fontWeight: 500, color: 'var(--accent)', marginBottom: 4 }}>Réponse :</div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{t.admin_response}</div>
                  </div>
                )}
                <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <textarea
                    rows={2}
                    placeholder="Répondre à l'utilisateur…"
                    value={responseDraft[t.id] !== undefined ? responseDraft[t.id] : (t.admin_response || '')}
                    onChange={(e) => setResponseDraft({ ...responseDraft, [t.id]: e.target.value })}
                    style={{
                      flex: 1, padding: '8px 10px',
                      background: 'var(--surface)', color: 'var(--ink-1)',
                      border: '1px solid var(--border-2)', borderRadius: 7,
                      fontSize: 12.5, fontFamily: 'inherit', resize: 'vertical', outline: 'none',
                    }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <Button
                      size="sm"
                      onClick={() => updateTicket(t.id, { admin_response: responseDraft[t.id] !== undefined ? responseDraft[t.id] : t.admin_response, status: 'resolu' })}
                      leading={<Icon name="check" size={12} />}
                    >Résolu</Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => updateTicket(t.id, { admin_response: responseDraft[t.id] !== undefined ? responseDraft[t.id] : t.admin_response, status: 'en_cours' })}
                    >En cours</Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => updateTicket(t.id, { status: 'ferme' })}
                    >Fermer</Button>
                  </div>
                </div>
              </div>
            ))}
          </Card>
        ) : activeTab === 'utilisateurs' ? (
          <Card padded={false}>
            <div style={{
              display: 'grid', gridTemplateColumns: '70px 1.4fr 1.8fr 110px 100px 110px',
              padding: '12px 20px',
              fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
              borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
            }}>
              <div>ID</div>
              <div>Nom d'utilisateur</div>
              <div>Email</div>
              <div>Rôle</div>
              <div>Statut</div>
              <div></div>
            </div>
            {users.map((u, i) => {
              const actif = u.is_active !== 0;
              return (
                <div key={u.id} style={{
                  display: 'grid', gridTemplateColumns: '70px 1.4fr 1.8fr 110px 100px 110px',
                  padding: '14px 20px', fontSize: 13, alignItems: 'center',
                  borderBottom: i === users.length - 1 ? 'none' : '1px solid var(--border)',
                  opacity: actif ? 1 : 0.55,
                }}>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>#{u.id}</div>
                  <div style={{ fontWeight: 500 }}>{u.username}</div>
                  <div style={{ color: 'var(--ink-2)', fontSize: 12.5 }}>{u.email}</div>
                  <div>
                    {u.role === 'Admin' && <Badge tone="info" dot>Admin</Badge>}
                    {u.role === 'Docteur' && <Badge tone="accent" dot>Docteur</Badge>}
                    {u.role === 'Patient' && <Badge tone="default" dot>Patient</Badge>}
                  </div>
                  <div>
                    {actif ? <Badge tone="accent" dot>Actif</Badge> : <Badge tone="danger" dot>Suspendu</Badge>}
                  </div>
                  <div>
                    <Button
                      variant={actif ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => handleToggleStatus({ ...u, is_active: actif ? 1 : 0 })}
                    >
                      {actif ? 'Suspendre' : 'Réactiver'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </Card>
        ) : (
          <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 16 }}>
            <Card>
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Catalogue</div>
                <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Ajouter un implant</div>
              </div>
              <form onSubmit={handleAddImplant}>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Référence</label>
                  <Input required value={newImplant.reference} onChange={(e) => setNewImplant({ ...newImplant, reference: e.target.value })} placeholder="Ex: NC1234" />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Description / Nom</label>
                  <Input required value={newImplant.summary} onChange={(e) => setNewImplant({ ...newImplant, summary: e.target.value })} placeholder="Implant Ø3.5 L10mm" />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Marque</label>
                  <Input value={newImplant.marque} onChange={(e) => setNewImplant({ ...newImplant, marque: e.target.value })} placeholder="Ex: Straumann" />
                </div>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 12 }}>
                  <div>
                    <label style={labelStyle}>Taille</label>
                    <Input value={newImplant.taille} onChange={(e) => setNewImplant({ ...newImplant, taille: e.target.value })} placeholder="—" />
                  </div>
                  <div>
                    <label style={labelStyle}>Diamètre</label>
                    <Input value={newImplant.diametre} onChange={(e) => setNewImplant({ ...newImplant, diametre: e.target.value })} placeholder="Ø4.1" />
                  </div>
                  <div>
                    <label style={labelStyle}>Longueur</label>
                    <Input value={newImplant.longueur} onChange={(e) => setNewImplant({ ...newImplant, longueur: e.target.value })} placeholder="L10" />
                  </div>
                </div>
                <div style={{ marginBottom: 18 }}>
                  <label style={labelStyle}>Code EAN14</label>
                  <Input value={newImplant.EAN14} onChange={(e) => setNewImplant({ ...newImplant, EAN14: e.target.value })} placeholder="03701045..." />
                </div>
                <Button type="submit" leading={<Icon name="plus" size={14} />} style={{ width: '100%' }}>Enregistrer</Button>
              </form>
            </Card>

            <Card padded={false}>
              <div className="table-scroll-inner" style={{
                display: 'grid', gridTemplateColumns: '1fr 1fr 2fr 1fr 60px',
                padding: '12px 20px',
                fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
                borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
              }}>
                <div>Référence</div>
                <div>Marque</div>
                <div>Description</div>
                <div>EAN14</div>
                <div></div>
              </div>
              {implants.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Catalogue vide.</div>
              ) : implants.map((imp, i) => (
                <div key={imp.id} style={{
                  display: 'grid', gridTemplateColumns: '1fr 1fr 2fr 1fr 60px',
                  padding: '14px 20px', fontSize: 13, alignItems: 'center',
                  borderBottom: i === implants.length - 1 ? 'none' : '1px solid var(--border)',
                }}>
                  <div className="mono" style={{ fontWeight: 500 }}>{imp.reference}</div>
                  <div style={{ color: 'var(--ink-2)', fontSize: 12.5 }}>{imp.marque || '—'}</div>
                  <div style={{ color: 'var(--ink-2)', fontSize: 12.5 }}>{imp.summary}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>{imp.EAN14 || '—'}</div>
                  <div>
                    <IconButton tooltip="Supprimer" onClick={() => handleDeleteImplant(imp.id)}><Icon name="trash" size={14} stroke="var(--danger)" /></IconButton>
                  </div>
                </div>
              ))}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

function MiniStat({ label, value, icon }) {
  return (
    <Card style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
      <div style={{
        width: 38, height: 38, borderRadius: 9,
        background: 'var(--accent-bg)', color: 'var(--accent)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>
        <Icon name={icon} size={16} />
      </div>
      <div>
        <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{label}</div>
        <div className="num serif" style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em', marginTop: 2 }}>{value}</div>
      </div>
    </Card>
  );
}
