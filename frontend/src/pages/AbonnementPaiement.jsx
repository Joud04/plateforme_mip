import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, useToast } from '../components/primitives';
import AdresseAutocomplete from '../components/AdresseAutocomplete';
import { API_URL } from '../lib/api';
import {
    validerIBAN, validerBIC, validerTitulaire,
    validerCodePostal, validerVille, validerAdresse,
} from '../lib/validators';

// 💳 Page de paiement : saisie RIB + acceptation du mandat SEPA.
//    Validation temps réel sur tous les champs (couleur verte/rouge) + autocomplete
//    adresse via l'API gouv.fr (BAN) qui auto-remplit code postal et ville.
export default function AbonnementPaiement({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [searchParams] = useSearchParams();
  const planChoisi = searchParams.get('plan') || '';

  const [plans, setPlans] = useState({});
  const [form, setForm] = useState({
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
  const [touche, setTouche] = useState({});  // champs visités (validation visible uniquement après)
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/api/subscription/plans`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : {}))
      .then(setPlans)
      .catch(() => {});
  }, []);

  // 🔤 Formate l'IBAN par groupes de 4 caractères pour la lisibilité.
  const formaterIBAN = (s) => s.replace(/\s/g, '').toUpperCase().match(/.{1,4}/g)?.join(' ') || s.toUpperCase();

  const plan = plans[form.plan];

  // ✅ États de validation calculés à chaque rendu.
  const validations = useMemo(() => ({
    holder_name:     validerTitulaire(form.holder_name),
    iban:            validerIBAN(form.iban),
    bic:             form.bic ? validerBIC(form.bic) : 'optional',
    billing_address: validerAdresse(form.billing_address),
    billing_city:    validerVille(form.billing_city),
    billing_zip:     validerCodePostal(form.billing_zip, form.billing_country),
  }), [form]);

  const formValide = validations.holder_name && validations.iban && validations.bic
    && validations.billing_address && validations.billing_city && validations.billing_zip
    && form.mandate_accepted;

  // 🎨 Helper : état d'un champ pour affichage (vert/rouge/neutre)
  const etatChamp = (champ) => {
    if (!touche[champ]) return null;                 // pas encore visité → neutre
    if (champ === 'bic' && !form.bic) return null;   // BIC optionnel et vide → neutre
    return validations[champ] ? 'ok' : 'erreur';
  };

  // Marque un champ comme "touché" au blur pour révéler la validation.
  const onBlur = (champ) => () => setTouche((t) => ({ ...t, [champ]: true }));

  // Auto-remplit CP et ville quand l'utilisateur choisit une suggestion d'adresse.
  const onAddressPick = ({ address, zip, city }) => {
    setForm((f) => ({ ...f, billing_address: address, billing_zip: zip, billing_city: city }));
    setTouche((t) => ({ ...t, billing_address: true, billing_zip: true, billing_city: true }));
  };

  const soumettre = async (e) => {
    e.preventDefault();
    // Marque tous les champs comme touchés pour révéler les erreurs.
    setTouche({
      holder_name: true, iban: true, bic: true,
      billing_address: true, billing_city: true, billing_zip: true,
    });
    if (!formValide) {
      push('Vérifie les champs en rouge avant de soumettre.', { tone: 'warn' });
      return;
    }
    setEnvoi(true);
    try {
      const res = await fetch(`${API_URL}/api/me/subscription/submit-mandate`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          iban: validations.iban,
          bic: validations.bic === 'optional' ? undefined : validations.bic,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push("Mandat enregistré. Tu seras activé sous 24h ouvrées.", { tone: 'success' });
        navigate('/abonnement');
      } else {
        push(data.message || "Erreur lors de l'enregistrement du mandat.", { tone: 'danger' });
      }
    } catch {
      push("Impossible de joindre le serveur.", { tone: 'danger' });
    } finally {
      setEnvoi(false);
    }
  };

  // Page de garde si pas de plan valide
  if (!planChoisi || (Object.keys(plans).length > 0 && !plan)) {
    return (
      <div>
        <Header onOpenCmdK={onOpenCmdK} />
        <PageHeader title="Paiement" breadcrumbs={['Abonnement', 'Paiement']} />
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
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Paiement"
        subtitle="Saisis ton RIB et signe le mandat SEPA — le compte sera activé après vérification."
        breadcrumbs={['Abonnement', 'Paiement']}
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate('/abonnement')}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32, maxWidth: 880, margin: '0 auto' }}>

        {/* 🧾 Récap plan choisi */}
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
          {/* 🏦 Coordonnées bancaires */}
          <Card style={{ padding: 22, marginBottom: 18 }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Étape 1 / 3</div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4 }}>Coordonnées bancaires</div>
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
              hint="Lettres, espaces, tirets et apostrophes uniquement (pas de chiffres)."
              erreur="Titulaire invalide — uniquement des lettres, espaces, tirets ou apostrophes."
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
              hint="Format ISO 13616 (zone SEPA). Vérifié en temps réel via le checksum mod 97."
              erreur="IBAN invalide — vérifie chaque chiffre et la longueur."
            />

            <ChampValide
              label={<>BIC <span style={{ color: 'var(--ink-4)', fontWeight: 400 }}>(optionnel en zone SEPA)</span></>}
              value={form.bic}
              onChange={(v) => setForm({ ...form, bic: v.toUpperCase() })}
              onBlur={onBlur('bic')}
              etat={etatChamp('bic')}
              placeholder="BNPAFRPP"
              maxLength={11}
              mono
              erreur="BIC invalide — 8 ou 11 caractères, format banque(4)+pays(2)+ville(2)[+branche(3)]."
              dernier
            />
          </Card>

          {/* 📮 Adresse de facturation */}
          <Card style={{ padding: 22, marginBottom: 18 }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Étape 2 / 3</div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4 }}>Adresse de facturation</div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
                Adresse
              </label>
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
                  ? 'Code postal invalide (5 chiffres requis en France).'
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
                erreur="Ville invalide — lettres uniquement."
                dernier
              />
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Pays</label>
                <select
                  value={form.billing_country}
                  onChange={(e) => setForm({ ...form, billing_country: e.target.value })}
                  style={{
                    width: '100%', padding: '10px 12px',
                    background: 'var(--surface)', color: 'var(--ink-1)',
                    border: '1px solid var(--border-2)', borderRadius: 8,
                    fontSize: 13, height: 38, outline: 'none',
                  }}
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

          {/* ✍️ Mandat SEPA */}
          <Card style={{ padding: 22, marginBottom: 18 }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Étape 3 / 3</div>
              <div className="serif" style={{ fontSize: 18, fontWeight: 500, marginTop: 4 }}>Mandat de prélèvement SEPA</div>
            </div>

            <div style={{
              padding: 16, background: 'var(--surface-2)', borderRadius: 8,
              fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 14,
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
              cursor: 'pointer',
            }}>
              <input
                type="checkbox"
                checked={form.mandate_accepted}
                onChange={(e) => setForm({ ...form, mandate_accepted: e.target.checked })}
                style={{ marginTop: 2, width: 16, height: 16, accentColor: 'var(--accent)' }}
              />
              <span style={{ fontSize: 12.5, color: 'var(--ink-1)', lineHeight: 1.5 }}>
                Je reconnais avoir lu et j'accepte le mandat SEPA ci-dessus. J'autorise
                My Implant Passport à prélever mensuellement le montant indiqué sur le compte
                bancaire dont j'ai fourni les coordonnées.
              </span>
            </label>
          </Card>

          {/* Bouton submit */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ fontSize: 12, color: formValide ? 'var(--accent)' : 'var(--ink-3)' }}>
              {formValide
                ? '✓ Tous les champs sont valides — tu peux signer.'
                : "Renseigne tous les champs requis pour activer le bouton."}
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
                {envoi ? 'Enregistrement…' : 'Signer le mandat et envoyer'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

// 🧩 Composant réutilisable : champ avec état de validation visible (bordure
//    verte/rouge), placeholder, hint d'aide et message d'erreur conditionnel.
function ChampValide({
    label, value, onChange, onBlur, etat,
    placeholder, required, maxLength, mono, hint, erreur, dernier,
}) {
    const borderCouleur = etat === 'ok' ? 'var(--accent)'
        : etat === 'erreur' ? 'var(--danger)'
        : 'var(--border-2)';
    return (
        <div style={{ marginBottom: dernier ? 0 : 12 }}>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
                {label}
            </label>
            <Input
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
