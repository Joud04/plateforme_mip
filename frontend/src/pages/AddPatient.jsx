import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';
import { COUNTRIES, DIAL_CODES } from '../lib/countries';

export default function AddPatient({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [searchParams] = useSearchParams();
  // 🔗 Flow "Relier au patient" depuis le scanner : ?implant=ID — après création, on
  //    enchaîne directement sur l'enregistrement de la pose pour relier l'implant scanné.
  const implantParam = searchParams.get('implant') || '';

  const [formData, setFormData] = useState({
    civility: '',
    nom: '',
    prenom: '',
    date_naissance: '',
    email: '',
    indicatif: '+33',   // 📞 indicatif international, fusionné au téléphone à l'envoi
    telephone: '',
    pays: '',           // 🌍 pays (auto-complétion)
    adresse: '',
    ville: '',
    code_postal: '',
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  // 🔑 Réponse d'invitation après création du patient : url du lien magique + date d'expiration.
  const [invitation, setInvitation] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('token');
      const reponse = await fetch(`${API_URL}/api/patients`, {
        credentials: 'include',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...formData,
          // 📞 Téléphone = indicatif + numéro (le champ backend attend une seule chaîne).
          telephone: `${formData.indicatif || ''} ${formData.telephone || ''}`.trim(),
        }),
      });
      const data = await reponse.json();
      if (reponse.ok) {
        push('Patient ajouté avec succès', { tone: 'success' });
        // 🔗 Flow scanner → relier l'implant scanné à ce patient fraîchement créé.
        if (implantParam && data.id) {
          navigate(`/ajouter-documents?patient=${data.id}&implant=${implantParam}`);
          return;
        }
        if (data.invitation_url) {
          // On affiche le lien au docteur (utile si l'email n'arrive pas)
          setInvitation({
            url: data.invitation_url,
            expires_at: data.invitation_expires_at,
            email: formData.email,
            email_sent: data.email_sent,
          });
        } else {
          navigate('/patients');
        }
      } else {
        // 📧 Surface le message précis du backend (ex: email déjà utilisé — code 409).
        push(data.message || data.erreur || "Erreur lors de l'ajout", { tone: 'danger' });
      }
    } catch (erreur) {
      console.error('Erreur de connexion :', erreur);
      push('Impossible de contacter le serveur', { tone: 'danger' });
    }
  };

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };
  const asterisque = { color: 'var(--danger)', fontWeight: 700 };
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
        breadcrumbs={['Patients', 'Ajouter']}
        title="Ajouter un nouveau patient"
        subtitle="Saisissez les informations du dossier patient"
        actions={
          <Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate(-1)}>Retour</Button>
        }
      />

      <div className="page-fade" style={{ padding: 32 }}>
        {invitation && (
          <Card style={{ maxWidth: 760, marginBottom: 16, background: 'var(--accent-bg)', border: '1px solid var(--accent-border)' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <div style={{ width: 38, height: 38, borderRadius: 9, background: 'var(--surface)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon name="check" size={18} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginBottom: 4 }}>
                  Patient enregistré · Lien d'activation généré
                </div>
                <p style={{ fontSize: 13, color: 'var(--ink-2)', margin: '0 0 12px', lineHeight: 1.5 }}>
                  {!invitation.email
                    ? <>Aucun email renseigné — transmettez ce lien directement au patient.</>
                    : invitation.email_sent
                      ? <>Un email contenant ce lien a été envoyé à <strong>{invitation.email}</strong>.</>
                      : <>L'email automatique n'a pas pu être envoyé à <strong>{invitation.email}</strong> (service email non configuré) — transmettez le lien ci-dessous manuellement.</>}
                  {' '}Vous pouvez toujours copier-coller l'adresse ci-dessous.
                </p>
                <div className="mono" style={{
                  fontSize: 12.5,
                  padding: '12px 14px',
                  background: 'var(--surface)',
                  border: '1px dashed var(--accent-border)',
                  borderRadius: 8,
                  marginBottom: 10,
                  wordBreak: 'break-all',
                  color: 'var(--ink-2)',
                }}>
                  {invitation.url}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginBottom: 12 }}>
                  Lien valable jusqu'au{' '}
                  {invitation.expires_at
                    ? new Date(invitation.expires_at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                    : '—'}.
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button onClick={() => navigate('/patients')} leading={<Icon name="check" size={13} />}>Terminer</Button>
                  <Button variant="secondary" onClick={() => { navigator.clipboard.writeText(invitation.url); push('Lien copié', { tone: 'success' }); }} leading={<Icon name="file" size={13} />}>
                    Copier le lien
                  </Button>
                  {invitation.email && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        const subject = encodeURIComponent("Activation de votre espace patient — My Implant Passport");
                        const body = encodeURIComponent(`Bonjour,\n\nVotre praticien a créé votre dossier sur My Implant Passport.\nPour activer votre espace patient, cliquez sur ce lien personnel :\n\n${invitation.url}\n\nCe lien expire le ${invitation.expires_at ? new Date(invitation.expires_at).toLocaleDateString('fr-FR') : 'sous 7 jours'}.`);
                        window.location.href = `mailto:${invitation.email}?subject=${subject}&body=${body}`;
                      }}
                      leading={<Icon name="mail" size={13} />}
                    >
                      Renvoyer par email
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>
        )}

        <Card style={{ maxWidth: 760 }}>
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div>
                <label style={labelStyle}>Civilité / Genre <span style={asterisque}>*</span></label>
                <select name="civility" value={formData.civility} onChange={handleChange} required style={selectStyle}>
                  <option value="" disabled>Sélectionnez…</option>
                  <option value="1">M.</option>
                  <option value="3">Mme</option>
                  <option value="2">Autre</option>
                </select>
              </div>

              <div>
                <label style={labelStyle}>Date de naissance <span style={asterisque}>*</span></label>
                <Input type="date" name="date_naissance" required value={formData.date_naissance} onChange={handleChange} />
              </div>

              <div>
                <label style={labelStyle}>Nom <span style={asterisque}>*</span></label>
                <Input name="nom" required value={formData.nom} onChange={handleChange} placeholder="Ex: Dupont" />
              </div>

              <div>
                <label style={labelStyle}>Prénom <span style={asterisque}>*</span></label>
                <Input name="prenom" required value={formData.prenom} onChange={handleChange} placeholder="Ex: Jean" />
              </div>

              <div>
                <label style={labelStyle}>Email <span style={asterisque}>*</span></label>
                <Input type="email" name="email" required value={formData.email} onChange={handleChange} placeholder="jean.dupont@email.com" leading={<Icon name="mail" size={14} />} />
              </div>

              <div>
                <label style={labelStyle}>Téléphone <span style={asterisque}>*</span></label>
                <Input
                  type="tel" name="telephone" required value={formData.telephone} onChange={handleChange}
                  placeholder="6 12 34 56 78"
                  leading={
                    <select
                      name="indicatif" value={formData.indicatif} onChange={handleChange}
                      aria-label="Indicatif pays"
                      style={{ border: 'none', background: 'transparent', color: 'var(--ink-2)', fontSize: 12.5, outline: 'none', cursor: 'pointer' }}
                    >
                      {DIAL_CODES.map((d) => <option key={d.iso} value={d.dial}>{d.iso} {d.dial}</option>)}
                    </select>
                  }
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle}>Adresse <span style={asterisque}>*</span></label>
                <Input name="adresse" required value={formData.adresse} onChange={handleChange} placeholder="12 rue de la Paix" leading={<Icon name="home" size={14} />} />
              </div>

              <div>
                <label style={labelStyle}>Ville</label>
                <Input name="ville" value={formData.ville} onChange={handleChange} placeholder="Paris" />
              </div>

              <div>
                <label style={labelStyle}>Code postal</label>
                <Input name="code_postal" value={formData.code_postal} onChange={handleChange} placeholder="75002" />
              </div>

              <div>
                <label style={labelStyle}>Pays</label>
                <Input name="pays" list="pays-list" value={formData.pays} onChange={handleChange} placeholder="France" leading={<Icon name="home" size={14} />} />
                <datalist id="pays-list">
                  {COUNTRIES.map((c) => <option key={c.iso} value={c.nom} />)}
                </datalist>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 24, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
              <Button type="submit" leading={<Icon name="check" size={14} />}>Enregistrer le patient</Button>
              <Button type="button" variant="secondary" onClick={() => navigate(-1)}>Annuler</Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
