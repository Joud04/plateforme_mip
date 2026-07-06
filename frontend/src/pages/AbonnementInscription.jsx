import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, useToast } from '../components/primitives';
import AdresseAutocomplete from '../components/AdresseAutocomplete';
import { API_URL } from '../lib/api';
import {
  validerIBAN, validerBIC, validerTitulaire,
  validerCodePostal, validerVille, validerAdresse,
} from '../lib/validators';

// 🌟 Inscription docteur atomique — compte + plan + mandat SEPA en une page.
//    Pas de création de compte sans paiement : tout est envoyé dans une seule
//    requête `/api/register-with-mandate` qui crée tout en transaction.
//    Atterri depuis /abonnement après clic sur "Acheter" — `?plan=xxx` requis.
export default function AbonnementInscription() {
  const navigate = useNavigate();
  const { push } = useToast();
  const [searchParams] = useSearchParams();
  const planChoisi = searchParams.get('plan') || '';

  const [plans, setPlans] = useState({});
  const [form, setForm] = useState({
    // Compte
    username: '',
    email: '',
    password: '',
    civility: '1',
    medical_assoc_number: '',
    telephone: '',
    f_country: '1',
    consent_cgu: false,
    // Plan + mandat
    plan: planChoisi,
    holder_name: '',
    iban: '',
    bic: '',
    billing_address: '',
    billing_city: '',
    billing_zip: '',
    billing_country: 'France',
    mandate_accepted: false,
  });
  const [touche, setTouche] = useState({});
  const [envoi, setEnvoi] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetch(`${API_URL}/api/subscription/plans`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : {}))
      .then(setPlans)
      .catch(() => {});
  }, []);

  const plan = plans[form.plan];
  const formaterIBAN = (s) => s.replace(/\s/g, '').toUpperCase().match(/.{1,4}/g)?.join(' ') || s.toUpperCase();

  // Validations temps réel calculées à chaque rendu (alignées backend).
  const validations = useMemo(() => ({
    username: form.username.trim().length >= 2 && form.username.trim().length <= 80,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email) && form.email.length <= 120,
    // Mot de passe : 12+ chars, au moins une lettre et un chiffre (cf. motDePasseSchema backend)
    password: form.password.length >= 12 && /[a-zA-Z]/.test(form.password) && /[0-9]/.test(form.password),
    medical_assoc_number: form.medical_assoc_number.trim().length >= 1 && form.medical_assoc_number.length <= 50,
    telephone:       form.telephone.trim().length >= 5 && form.telephone.length <= 40,
    holder_name:     validerTitulaire(form.holder_name),
    iban:            validerIBAN(form.iban),
    bic:             form.bic ? validerBIC(form.bic) : 'optional',
    billing_address: validerAdresse(form.billing_address),
    billing_city:    validerVille(form.billing_city),
    billing_zip:     validerCodePostal(form.billing_zip, form.billing_country),
  }), [form]);

  const formValide = validations.username && validations.email && validations.password
    && validations.medical_assoc_number && validations.telephone && validations.holder_name && validations.iban
    && validations.bic && validations.billing_address && validations.billing_city
    && validations.billing_zip && form.consent_cgu && form.mandate_accepted;

  const etatChamp = (champ) => {
    if (!touche[champ]) return null;
    if (champ === 'bic' && !form.bic) return null;
    return validations[champ] ? 'ok' : 'erreur';
  };
  const onBlur = (champ) => () => setTouche((t) => ({ ...t, [champ]: true }));

  const onAddressPick = ({ address, zip, city }) => {
    setForm((f) => ({ ...f, billing_address: address, billing_zip: zip, billing_city: city }));
    setTouche((t) => ({ ...t, billing_address: true, billing_zip: true, billing_city: true }));
  };

  const soumettre = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setTouche({
      username: true, email: true, password: true, medical_assoc_number: true,
      holder_name: true, iban: true, bic: true,
      billing_address: true, billing_city: true, billing_zip: true,
    });
    if (!formValide) {
      setErrorMsg('Vérifie les champs en rouge avant de soumettre.');
      return;
    }
    setEnvoi(true);
    try {
      const res = await fetch(`${API_URL}/api/register-with-mandate`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          iban: validations.iban,
          bic: validations.bic === 'optional' ? undefined : validations.bic,
          // 🌍 Pays praticien (nom) dérivé du pays d'exercice sélectionné.
          pays: ({ '1': 'France', '2': 'Belgique', '3': 'Suisse', '4': 'Canada' })[String(form.f_country)] || undefined,
          consent_cgu: true,
          mandate_accepted: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        // Le backend a déjà set le cookie httpOnly + auto-login.
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        push("Compte créé et mandat enregistré. En attente d'activation.", { tone: 'success' });
        window.location.assign('/abonnement');
      } else {
        setErrorMsg(data.message || "Erreur lors de l'inscription.");
      }
    } catch {
      setErrorMsg("Impossible de joindre le serveur.");
    } finally {
      setEnvoi(false);
    }
  };

  // Garde : plan invalide → retour /abonnement
  if (!planChoisi || (Object.keys(plans).length > 0 && !plan)) {
    return (
      <div>
        <PageHeader title="Inscription" breadcrumbs={['Abonnement', 'Inscription']} />
        <div style={{ padding: 32, maxWidth: 600, margin: '0 auto' }}>
          <Card style={{ padding: 24 }}>
            <p style={{ marginBottom: 16, color: 'var(--ink-2)' }}>Aucun plan n'a été sélectionné.</p>
            <Button onClick={() => navigate('/abonnement')}>Choisir un plan</Button>
          </Card>
        </div>
      </div>
    );
  }

  const aujourdhui = new Date().toLocaleDateString('fr-FR');

  return (
    <div>
      <PageHeader
        title="Créer mon compte"
        subtitle="Compte praticien + abonnement + mandat SEPA en une étape"
        breadcrumbs={['Abonnement', 'Inscription']}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate('/abonnement')}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32, maxWidth: 880, margin: '0 auto' }}>

        {/* 🧾 Récap plan */}
        {plan && (
          <Card style={{ padding: 20, marginBottom: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Plan sélectionné</div>
              <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 4 }}>{plan.label}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 4 }}>{plan.cible}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="serif num" style={{ fontSize: 32, fontWeight: 500, letterSpacing: '-0.02em' }}>€{plan.prix_eur}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>par mois</div>
            </div>
          </Card>
        )}

        <form onSubmit={soumettre}>
          {/* 👤 ÉTAPE 1 : INFORMATIONS DU COMPTE */}
          <Card style={{ padding: 22, marginBottom: 18 }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Étape 1 / 3</div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4 }}>Tes informations de praticien</div>
            </div>

            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12, marginBottom: 12 }}>
              <div>
                <label style={labelStyle}>Civilité</label>
                <select
                  value={form.civility}
                  onChange={(e) => setForm({ ...form, civility: e.target.value })}
                  style={selectStyle}
                >
                  <option value="1">Dr.</option>
                  <option value="2">Pr.</option>
                  <option value="3">M.</option>
                  <option value="4">Mme</option>
                </select>
              </div>
              <ChampValide
                label="N° d'ordre / RPPS"
                value={form.medical_assoc_number}
                onChange={(v) => setForm({ ...form, medical_assoc_number: v })}
                onBlur={onBlur('medical_assoc_number')}
                etat={etatChamp('medical_assoc_number')}
                placeholder="10012345678"
                required
                maxLength={50}
                erreur="N° d'ordre requis."
                dernier
              />
            </div>

            <ChampValide
              label="Nom complet"
              value={form.username}
              onChange={(v) => setForm({ ...form, username: v })}
              onBlur={onBlur('username')}
              etat={etatChamp('username')}
              placeholder="Jean Dupont"
              required
              maxLength={80}
              erreur="2 caractères minimum."
            />

            <ChampValide
              label="Email professionnel"
              type="email"
              value={form.email}
              onChange={(v) => setForm({ ...form, email: v })}
              onBlur={onBlur('email')}
              etat={etatChamp('email')}
              placeholder="contact@clinique.com"
              required
              maxLength={120}
              erreur="Email invalide."
            />

            <ChampValide
              label="Téléphone"
              type="tel"
              value={form.telephone}
              onChange={(v) => setForm({ ...form, telephone: v })}
              onBlur={onBlur('telephone')}
              etat={etatChamp('telephone')}
              placeholder="+33 6 12 34 56 78"
              required
              maxLength={40}
              erreur="Téléphone requis."
            />

            <ChampValide
              label="Mot de passe"
              type="password"
              value={form.password}
              onChange={(v) => setForm({ ...form, password: v })}
              onBlur={onBlur('password')}
              etat={etatChamp('password')}
              placeholder="••••••••"
              required
              hint="Au moins 12 caractères, avec une lettre et un chiffre."
              erreur="12 caractères minimum, avec au moins une lettre et un chiffre."
            />

            <div style={{ marginBottom: 0 }}>
              <label style={labelStyle}>Pays d'exercice</label>
              <select
                value={form.f_country}
                onChange={(e) => setForm({ ...form, f_country: e.target.value })}
                style={selectStyle}
              >
                <option value="1">France</option>
                <option value="2">Belgique</option>
                <option value="3">Suisse</option>
                <option value="4">Canada</option>
              </select>
            </div>
          </Card>

          {/* 📮 ÉTAPE 2 : ADRESSE DE FACTURATION */}
          <Card style={{ padding: 22, marginBottom: 18 }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Étape 2 / 3</div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4 }}>Adresse de facturation</div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={labelStyle}>Adresse</label>
              <AdresseAutocomplete
                value={form.billing_address}
                onChange={(v) => setForm({ ...form, billing_address: v })}
                onAddressPick={onAddressPick}
                pays={form.billing_country}
                placeholder="12 rue de la Paix"
                required
                etat={etatChamp('billing_address')}
              />
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 4 }}>
                {form.billing_country.toLowerCase().includes('france')
                  ? '💡 Suggestions via la Base Adresse Nationale — choisis une suggestion pour auto-remplir code postal et ville.'
                  : 'Saisie libre pour les adresses hors France.'}
              </div>
              {touche.billing_address && !validations.billing_address && (
                <div style={{ fontSize: 11.5, color: 'var(--danger)', marginTop: 4 }}>
                  Adresse invalide — minimum 5 caractères.
                </div>
              )}
            </div>

            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr', gap: 12 }}>
              <ChampValide
                label="Code postal"
                value={form.billing_zip}
                onChange={(v) => setForm({ ...form, billing_zip: v })}
                onBlur={onBlur('billing_zip')}
                etat={etatChamp('billing_zip')}
                placeholder={form.billing_country.toLowerCase().includes('france') ? '75000' : '0000'}
                required
                maxLength={20}
                erreur={form.billing_country.toLowerCase().includes('france')
                  ? 'Code postal invalide (5 chiffres).'
                  : 'Code postal invalide.'}
                dernier
              />
              <ChampValide
                label="Ville"
                value={form.billing_city}
                onChange={(v) => setForm({ ...form, billing_city: v })}
                onBlur={onBlur('billing_city')}
                etat={etatChamp('billing_city')}
                placeholder="Paris"
                required
                maxLength={80}
                erreur="Ville invalide."
                dernier
              />
              <div>
                <label style={labelStyle}>Pays</label>
                <select
                  value={form.billing_country}
                  onChange={(e) => setForm({ ...form, billing_country: e.target.value })}
                  style={selectStyle}
                >
                  <option value="France">France</option>
                  <option value="Belgique">Belgique</option>
                  <option value="Suisse">Suisse</option>
                  <option value="Luxembourg">Luxembourg</option>
                  <option value="Allemagne">Allemagne</option>
                  <option value="Espagne">Espagne</option>
                  <option value="Italie">Italie</option>
                  <option value="Portugal">Portugal</option>
                  <option value="Autre">Autre</option>
                </select>
              </div>
            </div>
          </Card>

          {/* 💳 ÉTAPE 3 : RIB + MANDAT */}
          <Card style={{ padding: 22, marginBottom: 18 }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Étape 3 / 3</div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4 }}>Coordonnées bancaires & mandat SEPA</div>
            </div>

            <ChampValide
              label="Titulaire du compte"
              value={form.holder_name}
              onChange={(v) => setForm({ ...form, holder_name: v })}
              onBlur={onBlur('holder_name')}
              etat={etatChamp('holder_name')}
              placeholder="Nom et prénom tel qu'inscrit sur le RIB"
              required
              maxLength={120}
              erreur="Lettres, espaces, tirets et apostrophes uniquement."
            />

            <ChampValide
              label="IBAN"
              value={formaterIBAN(form.iban)}
              onChange={(v) => setForm({ ...form, iban: v })}
              onBlur={onBlur('iban')}
              etat={etatChamp('iban')}
              placeholder="FR76 1234 5678 9012 3456 7890 123"
              required
              maxLength={42}
              mono
              hint="Vérifié en temps réel via le checksum ISO 13616 (mod 97)."
              erreur="IBAN invalide — vérifie chaque chiffre."
            />

            <ChampValide
              label={<>BIC <span style={{ color: 'var(--ink-4)', fontWeight: 400 }}>(optionnel)</span></>}
              value={form.bic}
              onChange={(v) => setForm({ ...form, bic: v.toUpperCase() })}
              onBlur={onBlur('bic')}
              etat={etatChamp('bic')}
              placeholder="BNPAFRPP"
              maxLength={11}
              mono
              erreur="BIC invalide (8 ou 11 caractères, format ISO 9362)."
            />

            <div style={{
              padding: 16, background: 'var(--surface-2)', borderRadius: 8,
              fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 14, marginTop: 6,
            }}>
              <div style={{ fontWeight: 500, color: 'var(--ink-1)', marginBottom: 8 }}>
                Autorisation de prélèvement SEPA
              </div>
              <p style={{ marginBottom: 8 }}>
                En signant ce mandat, j'autorise <strong>My Implant Passport</strong> à envoyer
                des instructions à ma banque pour débiter mon compte, et ma banque à débiter mon
                compte conformément aux instructions de My Implant Passport.
              </p>
              <p style={{ marginBottom: 8 }}>
                Type de paiement : <strong>récurrent mensuel</strong>. Montant : <strong>€{plan?.prix_eur ?? '—'}/mois</strong>.
              </p>
              <p style={{ marginBottom: 8 }}>
                Je bénéficie du droit d'être remboursé par ma banque selon les conditions décrites
                dans la convention que j'ai passée avec elle. Toute demande de remboursement doit
                être présentée dans les 8 semaines suivant la date de débit.
              </p>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <strong>Créancier</strong> : My Implant Passport — ICS : <em>FR00ZZZ000000</em> (à compléter par l'administrateur)<br />
                <strong>Date de signature</strong> : {aujourdhui}
              </div>
            </div>

            <label style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              padding: 12, background: 'var(--accent-bg)', borderRadius: 8,
              cursor: 'pointer', marginBottom: 10,
            }}>
              <input
                type="checkbox"
                checked={form.mandate_accepted}
                onChange={(e) => setForm({ ...form, mandate_accepted: e.target.checked })}
                style={{ marginTop: 2, width: 16, height: 16, accentColor: 'var(--accent)' }}
              />
              <span style={{ fontSize: 12.5, color: 'var(--ink-1)', lineHeight: 1.5 }}>
                Je reconnais avoir lu et j'accepte le mandat SEPA ci-dessus.
              </span>
            </label>

            <label style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              padding: 12, background: 'var(--surface-2)', borderRadius: 8,
              cursor: 'pointer',
            }}>
              <input
                type="checkbox"
                checked={form.consent_cgu}
                onChange={(e) => setForm({ ...form, consent_cgu: e.target.checked })}
                style={{ marginTop: 2, width: 16, height: 16, accentColor: 'var(--accent)' }}
              />
              <span style={{ fontSize: 12.5, color: 'var(--ink-1)', lineHeight: 1.5 }}>
                J'accepte les <Link to="/cgu" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>CGU</Link>{' '}
                et la <Link to="/politique-confidentialite" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>politique de confidentialité</Link>{' '}
                (hébergement HDS, RGPD).
              </span>
            </label>
          </Card>

          {errorMsg && (
            <div style={{
              padding: '12px 14px', marginBottom: 18,
              background: 'var(--danger-bg)', color: 'var(--danger)',
              border: '1px solid var(--border-2)', borderRadius: 8,
              fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <Icon name="alert" size={14} />
              {errorMsg}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ fontSize: 12, color: formValide ? 'var(--accent)' : 'var(--ink-3)' }}>
              {formValide
                ? '✓ Tous les champs sont valides — tu peux finaliser ton inscription.'
                : "Remplis tous les champs et coche les deux cases pour activer le bouton."}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Button type="button" variant="secondary" onClick={() => navigate('/abonnement')}>
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={envoi || !formValide}
                leading={<Icon name="check" size={14} />}
              >
                {envoi ? 'Création…' : 'Créer mon compte et signer'}
              </Button>
            </div>
          </div>

        </form>
      </div>
    </div>
  );
}

const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };
const selectStyle = {
  width: '100%', padding: '10px 12px',
  background: 'var(--surface)', color: 'var(--ink-1)',
  border: '1px solid var(--border-2)', borderRadius: 8,
  fontSize: 13, height: 38, outline: 'none',
};

function ChampValide({
    label, value, onChange, onBlur, etat,
    placeholder, required, maxLength, mono, hint, erreur, dernier, type,
}) {
    const borderCouleur = etat === 'ok' ? 'var(--accent)'
        : etat === 'erreur' ? 'var(--danger)'
        : 'var(--border-2)';
    return (
        <div style={{ marginBottom: dernier ? 0 : 12 }}>
            <label style={labelStyle}>{label}</label>
            <Input
                type={type || 'text'}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onBlur={onBlur}
                placeholder={placeholder}
                required={required}
                maxLength={maxLength}
                trailing={etat === 'ok' ? <span style={{ color: 'var(--accent)', fontSize: 14 }}>✓</span> : null}
                style={{
                    border: `1px solid ${borderCouleur}`,
                    fontFamily: mono ? 'var(--font-mono)' : undefined,
                }}
            />
            {etat === 'erreur' && erreur && (
                <div style={{ fontSize: 11.5, color: 'var(--danger)', marginTop: 4 }}>{erreur}</div>
            )}
            {etat !== 'erreur' && hint && (
                <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 4 }}>{hint}</div>
            )}
        </div>
    );
}
