import { Link } from 'react-router-dom';

// 🌟 Pages légales — accessibles SANS authentification (route publique).
//    Trois pages : mentions légales, CGU, politique de confidentialité (RGPD/HDS).
//    Toutes utilisent ce même layout pour cohérence visuelle.

const LegalLayout = ({ title, lastUpdate, children }) => (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--ink-1)', padding: '40px 20px' }}>
        <div style={{ maxWidth: 800, margin: '0 auto' }}>
            <Link to="/abonnement" style={{ color: 'var(--accent)', fontSize: 14, textDecoration: 'none' }}>← Retour à l'accueil</Link>
            <h1 style={{ fontSize: 28, fontWeight: 600, marginTop: 24, marginBottom: 8 }}>{title}</h1>
            <p style={{ color: 'var(--ink-3)', fontSize: 13, marginBottom: 32 }}>Dernière mise à jour : {lastUpdate}</p>
            <div style={{ lineHeight: 1.7, fontSize: 14, color: 'var(--ink-2)' }}>
                {children}
            </div>
            <div style={{ marginTop: 48, paddingTop: 24, borderTop: '1px solid var(--border-2)', fontSize: 13, color: 'var(--ink-3)' }}>
                <Link to="/mentions-legales" style={{ color: 'var(--ink-3)', marginRight: 16 }}>Mentions légales</Link>
                <Link to="/cgu" style={{ color: 'var(--ink-3)', marginRight: 16 }}>CGU</Link>
                <Link to="/politique-confidentialite" style={{ color: 'var(--ink-3)' }}>Confidentialité</Link>
            </div>
        </div>
    </div>
);

// ----------------------------------------------------------------------
// Mentions légales
// ----------------------------------------------------------------------
export const MentionsLegales = () => (
    <LegalLayout title="Mentions légales" lastUpdate="28 mai 2026">
        <h2>Éditeur du site</h2>
        <p>
            <strong>My Implant Passport</strong><br />
            Plateforme de traçabilité d'implants dentaires.<br />
            Contact : <a href="mailto:contact@myimplantpassport.eu" style={{ color: 'var(--accent)' }}>contact@myimplantpassport.eu</a>
        </p>

        <h2>Directeur de la publication</h2>
        <p>Le directeur de la publication est l'éditeur du site.</p>

        <h2>Hébergeur</h2>
        <p>
            Les données du site et de l'application sont hébergées chez un <strong>Hébergeur de Données de Santé (HDS) certifié</strong> conformément
            au référentiel de certification HDS (article L.1111-8 du Code de la santé publique).<br />
            <strong>Secure4all</strong> — hébergeur HDS certifié, France.
        </p>

        <h2>Propriété intellectuelle</h2>
        <p>
            L'ensemble du contenu du site (textes, graphismes, logos, code) est protégé par le droit d'auteur et reste la propriété
            exclusive de l'éditeur, sauf mention contraire. Toute reproduction non autorisée est interdite.
        </p>

        <h2>Limitation de responsabilité</h2>
        <p>
            L'éditeur met tout en œuvre pour fournir des informations fiables et à jour. Il ne saurait toutefois être tenu responsable
            d'erreurs, d'une absence de disponibilité des informations ou de la présence de virus sur son site.
        </p>

        <h2>Droit applicable</h2>
        <p>Le présent site est soumis au droit français. Tout litige sera soumis aux tribunaux compétents.</p>
    </LegalLayout>
);

// ----------------------------------------------------------------------
// Conditions Générales d'Utilisation
// ----------------------------------------------------------------------
export const CGU = () => (
    <LegalLayout title="Conditions Générales d'Utilisation" lastUpdate="28 mai 2026">
        <h2>1. Objet</h2>
        <p>
            Les présentes Conditions Générales d'Utilisation (« CGU ») régissent l'accès et l'utilisation de la plateforme
            <strong> My Implant Passport (MIP)</strong>, service de traçabilité d'implants dentaires destiné aux praticiens dentaires
            et à leurs patients.
        </p>

        <h2>2. Accès au service</h2>
        <p>
            L'accès à la plateforme est réservé aux personnes disposant d'un compte valide :
        </p>
        <ul>
            <li><strong>Praticien dentaire</strong> : compte créé sur inscription, validation par l'administrateur de la plateforme.</li>
            <li><strong>Patient</strong> : compte activé uniquement via un lien d'invitation envoyé par son praticien.</li>
            <li><strong>Administrateur</strong> : accès de gestion réservé à l'équipe MIP.</li>
        </ul>

        <h2>3. Engagements de l'utilisateur</h2>
        <p>L'utilisateur s'engage à :</p>
        <ul>
            <li>Fournir des informations exactes lors de la création de son compte ;</li>
            <li>Conserver la confidentialité de ses identifiants (email + mot de passe) ;</li>
            <li>N'utiliser la plateforme qu'à des fins légitimes liées au suivi des implants ;</li>
            <li>Respecter le secret médical et la confidentialité des données patients.</li>
        </ul>

        <h2>4. Données traitées</h2>
        <p>
            Le service traite des données de santé (informations sur les implants posés, dossiers patients). Ces données sont
            hébergées chez un <strong>Hébergeur de Données de Santé (HDS) certifié</strong> et leur traitement respecte le RGPD.
            Voir notre <Link to="/politique-confidentialite" style={{ color: 'var(--accent)' }}>politique de confidentialité</Link>.
        </p>

        <h2>5. Disponibilité du service</h2>
        <p>
            L'éditeur s'efforce d'assurer la disponibilité du service 24/7, sans toutefois garantir une absence d'interruption
            (maintenance, incident technique, force majeure).
        </p>

        <h2>6. Suspension / résiliation</h2>
        <p>
            L'éditeur se réserve le droit de suspendre ou résilier tout compte en cas de manquement aux présentes CGU, notamment
            en cas d'usage frauduleux ou d'atteinte à la confidentialité des données patients.
        </p>

        <h2>7. Modifications</h2>
        <p>
            L'éditeur peut modifier les présentes CGU. Les utilisateurs en seront informés par email ou notification dans
            l'application. L'utilisation continue du service après modification vaut acceptation.
        </p>

        <h2>8. Contact</h2>
        <p>
            Pour toute question : <a href="mailto:contact@myimplantpassport.eu" style={{ color: 'var(--accent)' }}>contact@myimplantpassport.eu</a>
        </p>
    </LegalLayout>
);

// ----------------------------------------------------------------------
// Politique de confidentialité (RGPD + HDS)
// ----------------------------------------------------------------------
export const Confidentialite = () => (
    <LegalLayout title="Politique de confidentialité" lastUpdate="28 mai 2026">
        <p>
            My Implant Passport (« MIP ») accorde une importance particulière à la protection des données personnelles, et plus
            particulièrement des <strong>données de santé</strong>, conformément au Règlement Général sur la Protection des Données
            (RGPD — Règlement UE 2016/679) et à la certification HDS.
        </p>

        <h2>1. Responsable du traitement</h2>
        <p>My Implant Passport — <a href="mailto:contact@myimplantpassport.eu" style={{ color: 'var(--accent)' }}>contact@myimplantpassport.eu</a></p>

        <h2>2. Données collectées</h2>
        <ul>
            <li><strong>Praticien</strong> : nom, prénom, civilité, email, numéro d'inscription à l'Ordre, pays d'exercice.</li>
            <li><strong>Patient</strong> : nom, prénom, civilité, email, téléphone, date de naissance, adresse, dossier d'implants posés (référence, lot, date, dent, documents médicaux attachés).</li>
            <li><strong>Données techniques</strong> : adresse IP, logs d'accès (table audit_log), pour traçabilité réglementaire HDS.</li>
        </ul>

        <h2>3. Finalités et base légale</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
            <thead>
                <tr style={{ borderBottom: '1px solid var(--border-2)', textAlign: 'left' }}>
                    <th style={{ padding: '8px 4px' }}>Finalité</th>
                    <th style={{ padding: '8px 4px' }}>Base légale</th>
                </tr>
            </thead>
            <tbody>
                <tr style={{ borderBottom: '1px solid var(--border-2)' }}>
                    <td style={{ padding: '8px 4px' }}>Traçabilité des implants posés (obligation matériovigilance)</td>
                    <td style={{ padding: '8px 4px' }}>Obligation légale (art. R.5211-66 CSP)</td>
                </tr>
                <tr style={{ borderBottom: '1px solid var(--border-2)' }}>
                    <td style={{ padding: '8px 4px' }}>Gestion du compte utilisateur</td>
                    <td style={{ padding: '8px 4px' }}>Exécution du contrat (CGU)</td>
                </tr>
                <tr style={{ borderBottom: '1px solid var(--border-2)' }}>
                    <td style={{ padding: '8px 4px' }}>Partage avec partenaires (logiciel cabinet WeClever)</td>
                    <td style={{ padding: '8px 4px' }}>Consentement explicite du patient (opt-in)</td>
                </tr>
                <tr>
                    <td style={{ padding: '8px 4px' }}>Logs d'accès (audit HDS)</td>
                    <td style={{ padding: '8px 4px' }}>Obligation légale (HDS)</td>
                </tr>
            </tbody>
        </table>

        <h2>4. Hébergement HDS</h2>
        <p>
            Les données sont hébergées chez <strong>Secure4all</strong>, hébergeur certifié <strong>HDS</strong>
            (Hébergeur de Données de Santé) en France, conformément à l'article L.1111-8 du Code de la santé publique.
            Aucune donnée n'est transférée hors Union européenne.
        </p>

        <h2>5. Durée de conservation</h2>
        <ul>
            <li><strong>Données patient</strong> : 20 ans après la pose du dernier implant (durée minimale réglementaire pour les dispositifs médicaux implantables).</li>
            <li><strong>Logs d'accès (audit_log)</strong> : 3 ans (recommandation HDS).</li>
            <li><strong>Compte utilisateur inactif</strong> : suppression après 3 ans d'inactivité, après notification.</li>
        </ul>

        <h2>6. Vos droits</h2>
        <p>Conformément au RGPD, vous disposez à tout moment des droits suivants :</p>
        <ul>
            <li><strong>Accès</strong> à vos données ;</li>
            <li><strong>Rectification</strong> de données inexactes ;</li>
            <li><strong>Effacement</strong> (« droit à l'oubli ») sous réserve des obligations légales de conservation ;</li>
            <li><strong>Portabilité</strong> de vos données (export structuré, ex. passeport implantaire en PDF) ;</li>
            <li><strong>Opposition</strong> et <strong>limitation</strong> du traitement ;</li>
            <li><strong>Retrait du consentement</strong> au partage avec partenaires à tout moment.</li>
        </ul>
        <p>
            Pour exercer ces droits : <a href="mailto:dpo@myimplantpassport.eu" style={{ color: 'var(--accent)' }}>dpo@myimplantpassport.eu</a>
        </p>

        <h2>7. Sécurité</h2>
        <p>
            Toutes les communications sont chiffrées en TLS. Les mots de passe sont hachés (bcrypt). L'accès aux données patient
            est cloisonné par cabinet dentaire et filtré côté serveur. Les opérations sensibles sont tracées dans un journal d'audit.
        </p>

        <h2>8. Cookies</h2>
        <p>
            Un seul cookie est utilisé : le cookie de session (<code>token</code>), strictement nécessaire à l'authentification.
            Aucun cookie de tracking, publicité ou analytics n'est déposé.
        </p>

        <h2>9. Réclamation</h2>
        <p>
            En cas de désaccord sur le traitement de vos données, vous pouvez introduire une réclamation auprès de la
            <strong> CNIL</strong> (Commission Nationale de l'Informatique et des Libertés) : <a href="https://www.cnil.fr" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>www.cnil.fr</a>
        </p>
    </LegalLayout>
);
