import { useCallback, useEffect, useState } from 'react';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, Badge, BackButton, useToast } from '../components/primitives';
import { apiFetch } from '../lib/api';
import { TYPES_CONTACT, validerContact, libelleContact, sousTitreContact, filtrerContacts } from '../lib/contacts';

const MAX_MESSAGE = 1000;
const EMAIL_SUPPORT = 'contact@myimplantpassport.com';
// ⚙️ Numéro de support affiché sur la page Contact. Point de configuration unique :
//    remplacer par le numéro de FKH ici (le lien tel: est dérivé automatiquement).
const SUPPORT_PHONE = '+33 (0)1 84 80 00 00';
const SUPPORT_PHONE_TEL = SUPPORT_PHONE.replace(/[^0-9+]/g, '');

const CONTACT_VIDE = { type: 'laboratoire', first_name: '', last_name: '', company: '', email: '', phone: '', note: '' };

// 📇 Page Contact — deux usages complémentaires :
//    1. « Annuaire » : fiches contacts des laboratoires de prothèse et partenaires
//       du cabinet (nom, prénom, email, téléphone, cabinet / labo) — CRUD backend.
//    2. « Contacter MIP » : formulaire de support, transmis par le client mail de
//       l'utilisateur (mailto) — robuste même sans SMTP configuré.
export default function Contact({ onOpenCmdK }) {
  const { push } = useToast();
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;

  const [onglet, setOnglet] = useState('annuaire');

  // ── Annuaire ────────────────────────────────────────────────────────────
  const [contacts, setContacts] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [recherche, setRecherche] = useState('');
  const [fiche, setFiche] = useState(null);          // null = formulaire fermé
  const [erreurs, setErreurs] = useState({});
  const [busy, setBusy] = useState(false);

  const chargerContacts = useCallback(async () => {
    setChargement(true);
    try {
      const res = await apiFetch('/api/contacts');
      const data = res.ok ? await res.json() : [];
      setContacts(Array.isArray(data) ? data : []);
    } catch {
      setContacts([]);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => { chargerContacts(); }, [chargerContacts]);

  const ouvrirNouveau = () => { setErreurs({}); setFiche({ ...CONTACT_VIDE }); };
  const ouvrirEdition = (c) => {
    setErreurs({});
    setFiche({
      id: c.id, type: c.type || 'laboratoire',
      first_name: c.first_name || '', last_name: c.last_name || '',
      company: c.company || '', email: c.email || '', phone: c.phone || '', note: c.note || '',
    });
  };

  const enregistrerContact = async (e) => {
    e.preventDefault();
    const { ok, erreurs: errs } = validerContact(fiche);
    setErreurs(errs);
    if (!ok) { push(errs.identite || Object.values(errs)[0], { tone: 'warn' }); return; }

    setBusy(true);
    try {
      const corps = {
        type: fiche.type, first_name: fiche.first_name, last_name: fiche.last_name,
        company: fiche.company, email: fiche.email, phone: fiche.phone, note: fiche.note,
      };
      const res = await apiFetch(
        fiche.id ? `/api/contacts/${fiche.id}` : '/api/contacts',
        { method: fiche.id ? 'PUT' : 'POST', body: JSON.stringify(corps) }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { push(data.message || "Enregistrement impossible.", { tone: 'danger' }); return; }
      push(fiche.id ? 'Contact mis à jour.' : 'Contact ajouté à l\'annuaire.', { tone: 'success' });
      setFiche(null);
      await chargerContacts();
    } catch {
      push('Serveur injoignable.', { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const supprimerContact = async (c) => {
    if (!window.confirm(`Supprimer « ${libelleContact(c)} » de l'annuaire ?`)) return;
    try {
      const res = await apiFetch(`/api/contacts/${c.id}`, { method: 'DELETE' });
      if (!res.ok) { push('Suppression impossible.', { tone: 'danger' }); return; }
      push('Contact supprimé.', { tone: 'success' });
      await chargerContacts();
    } catch {
      push('Serveur injoignable.', { tone: 'danger' });
    }
  };

  // ── Formulaire support MIP ──────────────────────────────────────────────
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
  const visibles = filtrerContacts(contacts, recherche);

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Contact"
        subtitle="Annuaire des laboratoires et partenaires · support My Implant Passport."
        breadcrumbs={['Espace clinique', 'Contact']}
        actions={<BackButton />}
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 860, margin: '0 auto' }}>
        {/* Onglets */}
        <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--border)', paddingBottom: 2 }}>
          <Onglet actif={onglet === 'annuaire'} onClick={() => setOnglet('annuaire')} icon="users">Annuaire</Onglet>
          <Onglet actif={onglet === 'support'} onClick={() => setOnglet('support')} icon="mail">Contacter MIP</Onglet>
        </div>

        {onglet === 'annuaire' ? (
          <>
            {/* Barre d'actions annuaire */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <Input
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                placeholder="Rechercher un laboratoire, une personne, un email…"
                leading={<Icon name="search" size={14} />}
                style={{ flex: '1 1 260px' }}
              />
              <Button leading={<Icon name="plus" size={14} />} onClick={ouvrirNouveau}>Nouveau contact</Button>
            </div>

            {/* Formulaire de fiche contact */}
            {fiche && (
              <Card>
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Fiche contact</div>
                  <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.01em' }}>
                    {fiche.id ? 'Modifier le contact' : 'Nouveau contact'}
                  </div>
                </div>
                <form onSubmit={enregistrerContact}>
                  <div style={{ marginBottom: 14 }}>
                    <label style={labelStyle}>Type</label>
                    <select
                      value={fiche.type}
                      onChange={(e) => setFiche({ ...fiche, type: e.target.value })}
                      style={{
                        width: '100%', height: 38, padding: '0 10px', background: 'var(--surface)',
                        color: 'var(--ink-1)', border: '1px solid var(--border-2)', borderRadius: 8,
                        fontSize: 13, outline: 'none', fontFamily: 'inherit',
                      }}
                    >
                      {TYPES_CONTACT.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                  <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                    <div>
                      <label style={labelStyle}>Prénom</label>
                      <Input value={fiche.first_name} onChange={(e) => setFiche({ ...fiche, first_name: e.target.value })} placeholder="Camille" maxLength={60} leading={<Icon name="user" size={14} />} />
                    </div>
                    <div>
                      <label style={labelStyle}>Nom</label>
                      <Input value={fiche.last_name} onChange={(e) => setFiche({ ...fiche, last_name: e.target.value })} placeholder="Durand" maxLength={60} />
                    </div>
                  </div>
                  <div style={{ marginBottom: 14 }}>
                    <label style={labelStyle}>Cabinet / Laboratoire</label>
                    <Input value={fiche.company} onChange={(e) => setFiche({ ...fiche, company: e.target.value })} placeholder="Laboratoire Dental Pro" maxLength={120} leading={<Icon name="box" size={14} />} />
                  </div>
                  <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                    <div>
                      <label style={labelStyle}>Email</label>
                      <Input type="email" value={fiche.email} onChange={(e) => setFiche({ ...fiche, email: e.target.value })} placeholder="contact@labo.fr" maxLength={120} leading={<Icon name="mail" size={14} />} />
                      {erreurs.email && <div style={{ fontSize: 11.5, color: 'var(--danger)', marginTop: 4 }}>{erreurs.email}</div>}
                    </div>
                    <div>
                      <label style={labelStyle}>Téléphone</label>
                      <Input value={fiche.phone} onChange={(e) => setFiche({ ...fiche, phone: e.target.value })} placeholder="+33 1 23 45 67 89" maxLength={40} leading={<Icon name="phone" size={14} />} />
                      {erreurs.phone && <div style={{ fontSize: 11.5, color: 'var(--danger)', marginTop: 4 }}>{erreurs.phone}</div>}
                    </div>
                  </div>
                  <div style={{ marginBottom: 14 }}>
                    <label style={labelStyle}>Note interne</label>
                    <Input value={fiche.note} onChange={(e) => setFiche({ ...fiche, note: e.target.value })} placeholder="Délais, spécialités, référence client…" maxLength={500} />
                  </div>
                  {erreurs.identite && (
                    <div style={{ padding: '9px 12px', marginBottom: 14, background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--border-2)', borderRadius: 8, fontSize: 12.5 }}>
                      {erreurs.identite}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <Button type="button" variant="secondary" onClick={() => setFiche(null)}>Annuler</Button>
                    <Button type="submit" disabled={busy} leading={<Icon name="check" size={14} />}>
                      {busy ? 'Enregistrement…' : 'Enregistrer le contact'}
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            {/* Liste de l'annuaire */}
            {chargement ? (
              <Card><div style={{ padding: 8, fontSize: 13, color: 'var(--ink-3)' }}>Chargement de l'annuaire…</div></Card>
            ) : visibles.length === 0 ? (
              <Card>
                <div style={{ padding: 18, textAlign: 'center' }}>
                  <Icon name="users" size={26} stroke="var(--ink-3)" />
                  <div style={{ fontSize: 14, fontWeight: 500, marginTop: 10 }}>
                    {contacts.length === 0 ? 'Aucun contact enregistré' : 'Aucun résultat'}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 4 }}>
                    {contacts.length === 0
                      ? 'Ajoutez vos laboratoires de prothèse et partenaires pour les retrouver ici.'
                      : 'Affinez votre recherche.'}
                  </div>
                </div>
              </Card>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {visibles.map((c) => (
                  <Card key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--accent-bg)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Icon name={c.type === 'laboratoire' ? 'box' : 'user'} size={18} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 14.5, fontWeight: 500 }}>{libelleContact(c)}</span>
                        <Badge>{TYPES_CONTACT.find((t) => t.value === c.type)?.label || c.type}</Badge>
                      </div>
                      {sousTitreContact(c) && (
                        <div style={{ fontSize: 12.5, color: 'var(--ink-2)', marginTop: 2 }}>{sousTitreContact(c)}</div>
                      )}
                      <div style={{ display: 'flex', gap: 14, marginTop: 5, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--ink-3)' }}>
                        {c.email && (
                          <a href={`mailto:${c.email}`} style={{ color: 'var(--accent)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Icon name="mail" size={12} /> {c.email}
                          </a>
                        )}
                        {c.phone && (
                          <a href={`tel:${String(c.phone).replace(/\s/g, '')}`} style={{ color: 'var(--ink-2)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Icon name="phone" size={12} /> {c.phone}
                          </a>
                        )}
                      </div>
                      {c.note && <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 5 }}>{c.note}</div>}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <Button variant="ghost" size="sm" leading={<Icon name="edit" size={13} />} onClick={() => ouvrirEdition(c)} title="Modifier">Modifier</Button>
                      <Button variant="ghost" size="sm" leading={<Icon name="trash" size={13} />} onClick={() => supprimerContact(c)} title="Supprimer">Supprimer</Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {/* Coordonnées directes */}
            <div className="grid-quick" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
              <Coord icon="mail" label="Email" value={EMAIL_SUPPORT} href={`mailto:${EMAIL_SUPPORT}`} />
              <Coord icon="phone" label="Support téléphonique" value={SUPPORT_PHONE} href={`tel:${SUPPORT_PHONE_TEL}`} />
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
          </>
        )}
      </div>
    </div>
  );
}

function Onglet({ actif, onClick, icon, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 7,
        padding: '9px 14px', background: 'none', border: 'none',
        borderBottom: `2px solid ${actif ? 'var(--accent)' : 'transparent'}`,
        color: actif ? 'var(--ink-1)' : 'var(--ink-3)',
        fontSize: 13.5, fontWeight: actif ? 600 : 500, cursor: 'pointer', fontFamily: 'inherit',
      }}
    >
      <Icon name={icon} size={14} /> {children}
    </button>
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
