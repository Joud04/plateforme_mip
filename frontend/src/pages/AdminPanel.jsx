import { useState, useEffect } from 'react';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input, IconButton, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

const STATUS_LABEL = { ouvert: 'Ouvert', en_cours: 'En cours', resolu: 'Résolu', ferme: 'Fermé' };
const STATUS_TONE  = { ouvert: 'info', en_cours: 'warn', resolu: 'accent', ferme: 'default' };

export default function AdminPanel({ onOpenCmdK }) {
  const { push } = useToast();
  const [activeTab, setActiveTab] = useState('utilisateurs');
  const [users, setUsers] = useState([]);
  const [implants, setImplants] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [apiKeys, setApiKeys] = useState([]);
  const [newImplant, setNewImplant] = useState({ reference: '', summary: '', EAN14: '' });
  const [newApiKey, setNewApiKey] = useState({ f_sysdoctor: '', partner_name: 'weclever', label: '' });
  const [createdKey, setCreatedKey] = useState(null); // { api_key, key_prefix } — affiché une seule fois
  const [loading, setLoading] = useState(true);
  const [responseDraft, setResponseDraft] = useState({});  // { ticketId: 'texte de réponse' }

  const fetchAdminData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { 'Authorization': `Bearer ${token}` };

      const [resUsers, resImplants, resTickets, resKeys] = await Promise.all([
        fetch(`${API_URL}/api/admin/users`, { credentials: 'include', headers }),
        fetch(`${API_URL}/api/admin/implants`, { credentials: 'include', headers }),
        fetch(`${API_URL}/api/admin/tickets`, { credentials: 'include', headers }),
        fetch(`${API_URL}/api/admin/api-keys`, { credentials: 'include', headers }),
      ]);

      if (resUsers.ok && resImplants.ok) {
        setUsers(await resUsers.json());
        setImplants(await resImplants.json());
      } else {
        push('Accès refusé. Droits administrateur requis.', { tone: 'danger' });
      }
      // Tickets : route 503 si migration tickets non appliquée — silencieux
      if (resTickets.ok) setTickets(await resTickets.json());
      // API keys : route 503 si migration external_integrations non appliquée
      if (resKeys.ok) setApiKeys(await resKeys.json());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // 🔑 Créer une nouvelle clé API d'intégration partenaire (WeClever, etc.)
  const handleCreateApiKey = async (e) => {
    e.preventDefault();
    if (!newApiKey.f_sysdoctor || !newApiKey.partner_name) {
      push("Docteur cible et nom du partenaire requis.", { tone: 'warn' });
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/api-keys`, {
        credentials: 'include',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          ...newApiKey,
          f_sysdoctor: parseInt(newApiKey.f_sysdoctor, 10),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setCreatedKey(data); // affiche le modal avec la clé en clair (visible une seule fois)
        setNewApiKey({ f_sysdoctor: '', partner_name: 'weclever', label: '' });
        fetchAdminData();
      } else {
        const err = await res.json().catch(() => ({}));
        push(err.message || "Échec de la création.", { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
      push("Erreur réseau.", { tone: 'danger' });
    }
  };

  // 🔑 Révoquer une clé API (action irréversible : la clé devient invalide)
  const handleRevokeApiKey = async (id) => {
    if (!window.confirm("Révoquer cette clé API ? Le partenaire perdra immédiatement l'accès.")) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/admin/api-keys/${id}`, {
        credentials: 'include',
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) {
        push("Clé révoquée.", { tone: 'success' });
        fetchAdminData();
      } else {
        push("Échec de la révocation.", { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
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
        setNewImplant({ reference: '', summary: '', EAN14: '' });
        fetchAdminData();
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
          <Button leading={<Icon name="shield-check" size={13} />} onClick={() => window.location.assign('/admin/abonnements')}>
            Gérer les abonnements
          </Button>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          <MiniStat label="Utilisateurs totaux" value={users.length} icon="users" />
          <MiniStat label="Docteurs inscrits" value={users.filter((u) => u.role === 'Docteur').length} icon="shield-check" />
          <MiniStat label="Catalogue d'implants" value={implants.length} icon="database" />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8, alignSelf: 'flex-start' }}>
          {[
            { k: 'utilisateurs', label: 'Comptes utilisateurs', icon: 'users' },
            { k: 'catalogue',    label: 'Catalogue global',     icon: 'database' },
            { k: 'tickets',      label: `Tickets${tickets.filter(t=>t.status==='ouvert').length>0 ? ' ('+tickets.filter(t=>t.status==='ouvert').length+')' : ''}`, icon: 'help' },
            { k: 'integrations', label: 'Intégrations API',     icon: 'shield-check' },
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
        ) : activeTab === 'integrations' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 16 }}>
            <Card>
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Partenaire</div>
                <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Nouvelle clé API</div>
              </div>
              <p style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 14 }}>
                Génère une clé pour qu'un logiciel tiers (WeClever, ...) accède à MIP en M2M, scopée à un cabinet donné.
              </p>
              <form onSubmit={handleCreateApiKey}>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Cabinet / docteur (id)</label>
                  <Input required value={newApiKey.f_sysdoctor} onChange={(e) => setNewApiKey({ ...newApiKey, f_sysdoctor: e.target.value })} placeholder="Ex: 27" type="number" />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Partenaire</label>
                  <Input required value={newApiKey.partner_name} onChange={(e) => setNewApiKey({ ...newApiKey, partner_name: e.target.value })} placeholder="weclever" />
                </div>
                <div style={{ marginBottom: 18 }}>
                  <label style={labelStyle}>Libellé (optionnel)</label>
                  <Input value={newApiKey.label} onChange={(e) => setNewApiKey({ ...newApiKey, label: e.target.value })} placeholder="Cabinet Dr Dupont - prod" />
                </div>
                <Button type="submit" leading={<Icon name="plus" size={14} />} style={{ width: '100%' }}>Générer la clé</Button>
              </form>
            </Card>

            <Card padded={false}>
              <div style={{
                display: 'grid', gridTemplateColumns: '110px 1fr 1.2fr 1.2fr 120px 60px',
                padding: '12px 20px',
                fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
                borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
              }}>
                <div>Préfixe</div>
                <div>Partenaire</div>
                <div>Cabinet</div>
                <div>Libellé</div>
                <div>Statut</div>
                <div></div>
              </div>
              {apiKeys.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Aucune clé API émise.</div>
              ) : apiKeys.map((k, i) => {
                const revoked = !!k.revoked_at;
                const expired = k.expires_at && new Date(k.expires_at) < new Date();
                return (
                  <div key={k.id} style={{
                    display: 'grid', gridTemplateColumns: '110px 1fr 1.2fr 1.2fr 120px 60px',
                    padding: '14px 20px', fontSize: 13, alignItems: 'center',
                    borderBottom: i === apiKeys.length - 1 ? 'none' : '1px solid var(--border)',
                    opacity: revoked ? 0.5 : 1,
                  }}>
                    <div className="mono" style={{ fontWeight: 500 }}>mip_{k.key_prefix}_…</div>
                    <div style={{ color: 'var(--ink-2)', fontSize: 12.5 }}>{k.partner_name}</div>
                    <div style={{ fontSize: 12 }}>{k.doctor_name || `#${k.f_sysdoctor}`}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>{k.label || '—'}</div>
                    <div>
                      {revoked ? <Badge tone="default" dot>Révoquée</Badge>
                        : expired ? <Badge tone="warn" dot>Expirée</Badge>
                        : k.last_used_at ? <Badge tone="accent" dot>Active</Badge>
                        : <Badge tone="info" dot>Émise</Badge>}
                    </div>
                    <div>
                      {!revoked && (
                        <IconButton tooltip="Révoquer" onClick={() => handleRevokeApiKey(k.id)}>
                          <Icon name="trash" size={14} stroke="var(--danger)" />
                        </IconButton>
                      )}
                    </div>
                  </div>
                );
              })}
            </Card>

            {/* Modal d'affichage unique de la clé créée */}
            {createdKey && (
              <div style={{
                position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 999,
                display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
              }} onClick={() => setCreatedKey(null)}>
                <Card style={{ maxWidth: 580, width: '100%' }} onClick={(e) => e.stopPropagation()}>
                  <div style={{ fontSize: 11, color: 'var(--warn)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>
                    À copier maintenant
                  </div>
                  <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, marginBottom: 12 }}>
                    Clé API générée
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--ink-2)', marginBottom: 14 }}>
                    Cette clé n'est affichée qu'<strong>une seule fois</strong>. Copie-la maintenant et transmets-la
                    au partenaire — MIP n'en conserve qu'un hash, elle ne pourra plus être récupérée.
                  </p>
                  <div style={{
                    padding: 14, background: 'var(--surface-2)', border: '1px solid var(--border)',
                    borderRadius: 8, fontFamily: 'var(--font-mono)', fontSize: 13,
                    wordBreak: 'break-all', userSelect: 'all',
                  }}>
                    {createdKey.api_key}
                  </div>
                  <div style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <Button variant="ghost" onClick={() => {
                      navigator.clipboard?.writeText(createdKey.api_key);
                      push("Clé copiée dans le presse-papier.", { tone: 'success' });
                    }}>Copier</Button>
                    <Button onClick={() => setCreatedKey(null)}>J'ai copié la clé</Button>
                  </div>
                </Card>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 16 }}>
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
                  <label style={labelStyle}>Description</label>
                  <Input required value={newImplant.summary} onChange={(e) => setNewImplant({ ...newImplant, summary: e.target.value })} placeholder="Implant Ø3.5 L10mm" />
                </div>
                <div style={{ marginBottom: 18 }}>
                  <label style={labelStyle}>Code EAN14</label>
                  <Input value={newImplant.EAN14} onChange={(e) => setNewImplant({ ...newImplant, EAN14: e.target.value })} placeholder="03701045..." />
                </div>
                <Button type="submit" leading={<Icon name="plus" size={14} />} style={{ width: '100%' }}>Enregistrer</Button>
              </form>
            </Card>

            <Card padded={false}>
              <div style={{
                display: 'grid', gridTemplateColumns: '1fr 2fr 1fr 60px',
                padding: '12px 20px',
                fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
                borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
              }}>
                <div>Référence</div>
                <div>Description</div>
                <div>EAN14</div>
                <div></div>
              </div>
              {implants.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Catalogue vide.</div>
              ) : implants.map((imp, i) => (
                <div key={imp.id} style={{
                  display: 'grid', gridTemplateColumns: '1fr 2fr 1fr 60px',
                  padding: '14px 20px', fontSize: 13, alignItems: 'center',
                  borderBottom: i === implants.length - 1 ? 'none' : '1px solid var(--border)',
                }}>
                  <div className="mono" style={{ fontWeight: 500 }}>{imp.reference}</div>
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
