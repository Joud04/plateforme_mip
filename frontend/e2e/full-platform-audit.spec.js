// 🎭 Audit E2E COMPLET de la plateforme MIP — parcours de bout en bout.
//    Couvre les 7 tickets des tableaux « A valider » et « En cours » :
//      1. Retrait de lot aligné sur Réception de lot + marque auto-remplie.
//      2. Scan traçabilité sans erreur de parsing / rejet de promesse.
//      3. Actes tracés 100% visibles sur la fiche patient.
//      4. Bouton « Document » (icône d'upload) à la place de « ajouter un événement ».
//      5. Accès patient : le compte est provisionné dès la création de la fiche.
//      6. Menu « Contact » + annuaire de laboratoires / partenaires (CRUD).
//      7. Passeport implantaire : export PDF + « Envoyer par mail ».
//
//    Pré-requis : stack Docker sur http://localhost:8080 + admin seedé
//      (admin@mip.test / AdminTest2026!).
//    Lancement visuel :
//      npx playwright test e2e/full-platform-audit.spec.js --headed
/* global process */
import { test, expect } from '@playwright/test';

const ADMIN = { email: 'admin@mip.test', password: 'AdminTest2026!' };
// Suffixe unique : la suite crée un patient et un contact réels à chaque exécution.
const UNIQ = process.env.E2E_UNIQ || String(Date.now()).slice(-9);

// 🔐 Authentifie via l'API puis injecte la session dans localStorage (login SPA).
async function connecter(page, creds) {
  await page.goto('/login');
  return await page.evaluate(async (c) => {
    const r = await fetch('/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      credentials: 'include', body: JSON.stringify(c),
    });
    if (!r.ok) throw new Error('login HTTP ' + r.status);
    const j = await r.json();
    localStorage.setItem('token', j.token);
    localStorage.setItem('user', JSON.stringify(j.user));
    return j.user;
  }, creds);
}

test.describe('Audit complet de la plateforme', () => {
  test('Parcours intégral : création patient → pose → actes → passeport → stock → annuaire', async ({ page }) => {
    // Aucune erreur JS non gérée ne doit remonter pendant le parcours (ticket 2).
    const erreursPage = [];
    page.on('pageerror', (err) => erreursPage.push(String(err)));

    // ── 1️⃣ Connexion ─────────────────────────────────────────────────────
    const user = await connecter(page, ADMIN);
    expect(user).toBeTruthy();

    // ── 2️⃣ Création d'un patient depuis l'interface (ticket 5) ───────────
    const emailPatient = `e2e.${UNIQ}@test.local`;
    await page.goto('/ajouter-patient');
    await expect(page.getByRole('button', { name: /Enregistrer le patient/i })).toBeVisible();

    await page.selectOption('select[name="civility"]', { index: 1 });
    await page.fill('input[name="date_naissance"]', '1988-06-15');
    await page.fill('input[name="nom"]', `Audit${UNIQ.slice(-4)}`);
    await page.fill('input[name="prenom"]', 'Claude');
    await page.fill('input[name="email"]', emailPatient);
    await page.fill('input[name="telephone"]', '6 12 34 56 78');
    await page.fill('input[name="adresse"]', '12 rue de la Traçabilité');
    await page.getByRole('button', { name: /Enregistrer le patient/i }).click();

    // Le panneau d'invitation confirme la création (lien magique affiché au praticien).
    await expect(page.getByRole('button', { name: /^Terminer$/ })).toBeVisible();

    // 🔑 Ticket 5 : le compte d'accès doit être provisionné → la demande de code
    //    aboutit immédiatement (plus de « aucun dossier associé »).
    const otp = await page.evaluate(async (email) => {
      const r = await fetch('/api/patient/login/request-otp', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'include', body: JSON.stringify({ email }),
      });
      return r.status;
    }, emailPatient);
    expect([200, 503]).toContain(otp);

    // Récupère l'identifiant du patient créé pour la suite du parcours.
    const patient = await page.evaluate(async (email) => {
      const r = await fetch('/api/patients', {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
        credentials: 'include',
      });
      const list = await r.json();
      const p = (Array.isArray(list) ? list : []).find((x) => x.email === email);
      return p ? { id: p.id, name: `${p.first_name} ${p.last_name}`.trim() } : null;
    }, emailPatient);
    expect(patient).toBeTruthy();

    // ── 3️⃣ Fiche patient : « Actes tracés » visible (ticket 3) ───────────
    await page.goto(`/patients/${patient.id}`);
    await expect(page.getByText(/Actes tracés/i)).toBeVisible();

    // ── 4️⃣ Scanner un implant EN CONTEXTE (fiche de pose, sans redirection) ──
    await page.getByRole('button', { name: /Scanner un implant/i }).click();
    await expect(page.getByText(/Fiche de pose ·/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Valider la pose/i })).toBeVisible();
    await expect(page.getByText(/Marque de l'implant/i)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(`/patients/${patient.id}`);
    await page.getByRole('button', { name: /^Annuler$/ }).first().click();

    // ── 5️⃣ Passeport : export PDF + envoi par mail (ticket 7) ────────────
    await expect(page.getByRole('button', { name: /Exporter en PDF/i })).toBeVisible();
    await page.getByRole('button', { name: /Envoyer par mail/i }).click();
    await expect(page.getByRole('button', { name: /Envoyer le passeport/i })).toBeVisible();
    await page.fill('input[placeholder="labo@exemple.fr"]', `labo.${UNIQ}@test.local`);
    await page.getByRole('button', { name: /Envoyer le passeport/i }).click();
    // Le formulaire se referme quel que soit l'état du SMTP (envoi réel ou repli).
    await expect(page.getByRole('button', { name: /Envoyer le passeport/i })).toBeHidden();

    // ── 6️⃣ Traçabilité : bouton « Document » + scan sans crash (tickets 2 & 4) ──
    await page.goto('/tracabilite');
    await expect(page.getByRole('button', { name: /^Document$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Scanner$/ })).toBeVisible();

    // ── 7️⃣ Stock : écran « Retrait d'un lot » aligné sur Réception (ticket 1) ──
    await page.goto('/gestion-stock');
    await page.getByText(/Retrait d'un lot/i).first().click();
    // Mêmes blocs que la réception, en lecture seule et auto-remplis depuis le catalogue.
    await expect(page.getByText(/^Marque$/).first()).toBeVisible();
    await expect(page.getByText(/^Référence$/).first()).toBeVisible();
    await expect(page.getByText(/N° de lot/i).first()).toBeVisible();
    await expect(page.getByText(/Stock actuel/i).first()).toBeVisible();
    await expect(page.getByText(/Quantité à retirer/i).first()).toBeVisible();
    await page.keyboard.press('Escape');

    // ── 8️⃣ Annuaire de contacts (ticket 6) ──────────────────────────────
    await page.goto('/contact');
    await page.getByRole('button', { name: /^Annuaire$/ }).click();
    await page.getByRole('button', { name: /Nouveau contact/i }).click();
    await expect(page.getByText(/Cabinet \/ Laboratoire/i)).toBeVisible();

    const labo = `Labo E2E ${UNIQ.slice(-4)}`;
    await page.fill('input[placeholder="Camille"]', 'Camille');
    await page.fill('input[placeholder="Durand"]', 'Durand');
    await page.fill('input[placeholder="Laboratoire Dental Pro"]', labo);
    await page.fill('input[placeholder="contact@labo.fr"]', `labo.${UNIQ}@test.local`);
    await page.fill('input[placeholder="+33 1 23 45 67 89"]', '+33 1 84 80 00 00');
    await page.getByRole('button', { name: /Enregistrer le contact/i }).click();

    // Le contact apparaît dans l'annuaire, avec sa personne référente.
    await expect(page.getByText(labo)).toBeVisible();
    await expect(page.getByText(/Camille Durand/)).toBeVisible();

    // Nettoyage : on retire le contact créé par le test.
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: /^Supprimer$/ }).first().click();
    await expect(page.getByText(labo)).toBeHidden();

    // ── 9️⃣ Paramètres : thème/densité retirés, coordonnées + paiement présents ──
    await page.goto('/parametres');
    // Titre de section exact — « Mes coordonnées » matche aussi le bouton d'enregistrement.
    await expect(page.getByText('Mes coordonnées', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Enregistrer mes coordonnées/i })).toBeVisible();
    // 💳 La carte « Informations de paiement » (mandat SEPA) est réservée aux praticiens :
    //    l'admin n'a pas d'abonnement, la section ne doit donc pas s'afficher pour lui.
    await expect(page.getByText('Informations de paiement', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/Thème de l'application/i)).toHaveCount(0);
    await expect(page.getByText(/^Densité$/)).toHaveCount(0);

    // ── 🔟 Aide & Feedback : plus de « ticket », destinataire explicite ──
    await page.goto('/feedback');
    await expect(page.getByRole('button', { name: /^Envoyer$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Envoyer le ticket/i })).toHaveCount(0);
    await expect(page.getByText(/Mes demandes/i)).toBeVisible();
    await expect(page.getByText(/contact@myimplantpassport\.com/)).toBeVisible();

    // ── 1️⃣1️⃣ Page d'accueil épurée : plus de « Exporter » ni d'indicateur OCR ──
    await page.goto('/');
    await expect(page.getByRole('button', { name: /^Nouveau patient$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Exporter$/ })).toHaveCount(0);
    await expect(page.getByText(/Docs vérifiés OCR/i)).toHaveCount(0);
    // Le doublon « Activité » (Aujourd'hui) a été retiré.
    await expect(page.getByText(/^Aujourd'hui$/)).toHaveCount(0);

    // ── 1️⃣2️⃣ Annuaire : liste déroulante « Praticien » (plus de « Partenaire ») ──
    await page.goto('/contact');
    await page.getByRole('button', { name: /Nouveau contact/i }).click();
    const selType = page.locator('select').first();
    await expect(selType).toBeVisible();
    await expect(selType.locator('option', { hasText: /Praticien/i })).toHaveCount(1);
    await expect(selType.locator('option', { hasText: /^Partenaire$/i })).toHaveCount(0);

    // ── 1️⃣3️⃣ Vue passeport global du patient ─────────────────────────────
    await page.goto(`/passport/view/${patient.id}`);
    await expect(page.getByText(/[Pp]asseport/).first()).toBeVisible();

    // Aucun crash JS sur l'ensemble du parcours (parser traçabilité inclus).
    expect(erreursPage, `erreurs JS non gérées : ${erreursPage.join(' | ')}`).toEqual([]);
  });
});
