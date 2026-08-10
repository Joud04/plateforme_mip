// 🎭 Scénario E2E « live » — parcours praticien/admin sur une fiche patient.
//    Démontre visuellement (mode --headed --slowMo) les 4 tickets « À valider » :
//      1. Actes tracés visibles sur la fiche patient.
//      2. Scan implant EN CONTEXTE (modale, pas de redirection) + pré-remplissage marque.
//      3. Bouton « Document » (icône d'upload) sur la traçabilité.
//      4. Vue passeport global du patient.
//
//    Pré-requis : stack Docker sur http://localhost:8080 + admin seedé
//      (admin@mip.test / AdminTest2026!).
//    Lancement : npx playwright test e2e/patient-flow.spec.js --headed
import { test, expect } from '@playwright/test';

const ADMIN = { email: 'admin@mip.test', password: 'AdminTest2026!' };

// 🔐 Authentifie via l'API puis injecte le token dans localStorage (login SPA).
async function connecter(page, creds) {
  await page.goto('/login');
  const user = await page.evaluate(async (c) => {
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
  return user;
}

// 📋 Récupère un patient de test (Claude Noujeim si présent, sinon le premier).
async function choisirPatient(page) {
  return await page.evaluate(async () => {
    const r = await fetch('/api/patients', {
      headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
      credentials: 'include',
    });
    const list = await r.json();
    if (!Array.isArray(list) || list.length === 0) return null;
    const cible = list.find((p) =>
      `${p.first_name} ${p.last_name}`.toLowerCase().includes('noujeim')) || list[0];
    return { id: cible.id, name: `${cible.first_name} ${cible.last_name}`.trim() };
  });
}

test('Parcours patient : actes tracés, scan en contexte, document, passeport', async ({ page }) => {
  // 1️⃣ Connexion admin/praticien
  const user = await connecter(page, ADMIN);
  expect(user).toBeTruthy();

  const patient = await choisirPatient(page);
  test.skip(!patient, 'Aucun patient de test disponible dans la base.');

  // 2️⃣ Fiche patient
  await page.goto(`/patients/${patient.id}`);
  await expect(page.getByText(/Actes tracés/i)).toBeVisible();

  // 3️⃣ Scan implant EN CONTEXTE — la modale s'ouvre, PAS de redirection.
  await page.getByRole('button', { name: /Scanner un implant/i }).click();
  // Sous-titre unique de la modale (« Fiche de pose · <Nom patient> ») → évite la
  // collision avec les actes « Fiche de Pose » listés dans le dossier.
  await expect(page.getByText(/Fiche de pose ·/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Valider la pose/i })).toBeVisible();
  // Champ Marque présent (pré-rempli après sélection d'un implant).
  await expect(page.getByText(/Marque de l'implant/i)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`/patients/${patient.id}`); // aucune navigation
  // Ferme la modale.
  await page.getByRole('button', { name: /^Annuler$/ }).first().click();

  // 4️⃣ Traçabilité : bouton « Document » (icône upload) + registre rendu sans crash.
  await page.goto('/tracabilite');
  await expect(page.getByRole('button', { name: /^Document$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Scanner$/ })).toBeVisible();

  // 5️⃣ Vue passeport global du patient (historique complet).
  await page.goto(`/passport/view/${patient.id}`);
  await expect(page.getByText(/[Pp]asseport/).first()).toBeVisible();
});

// 🚫 Accès patient : aucune auto-inscription proposée sur l'onglet Patient.
test('Connexion : l’onglet Patient ne propose pas de créer un compte', async ({ page }) => {
  await page.goto('/login');
  // Wording sobre et professionnel adapté à un portail de santé.
  await expect(page.getByText(/Espace sécurisé de traçabilité et de gestion des dispositifs médicaux/i)).toBeVisible();
  await page.getByRole('button', { name: /^Patient$/ }).click();
  await expect(page.getByRole('link', { name: /Créer un compte/i })).toHaveCount(0);
  await expect(page.getByText(/créé par votre praticien/i)).toBeVisible();
  // L'onglet Praticien conserve bien le lien d'inscription.
  await page.getByRole('button', { name: /^Praticien$/ }).click();
  await expect(page.getByRole('link', { name: /Créer un compte/i })).toBeVisible();
});

// 📷 Scanner : données de l'implant affichées, bloc « ajout stock » masqué par défaut,
//    rattachement patient accessible (3 correctifs du module scan).
test('Scanner : données affichées, stock masqué par défaut, relier patient visible', async ({ page }) => {
  await connecter(page, ADMIN);
  await page.goto('/scanner-implant');
  // Saisie manuelle d'un QR JSON → déclenche l'analyse.
  await page.getByPlaceholder(/"ref"/).fill('{"ref":"E2E-SCAN","lot":"L-E2E","exp":"2030-01-31"}');
  await page.getByRole('button', { name: /^Analyser$/ }).click();
  // Les données scannées sont visibles.
  await expect(page.getByText(/Données scannées/i)).toBeVisible();
  // Le bloc « Ajouter à mon stock » est MASQUÉ par défaut : bouton de dépliage présent,
  // champ « N° de lot » absent tant qu'on n'a pas déplié.
  await expect(page.getByRole('button', { name: /Réceptionner ce lot au stock/i })).toBeVisible();
  // « Quantité reçue » n'existe que dans le formulaire de réception → absent tant que replié.
  await expect(page.getByText(/Quantité reçue/i)).toHaveCount(0);
  // Action prioritaire : relier à un patient.
  await expect(page.getByRole('button', { name: /^Relier à un patient$/ })).toBeVisible();
  // Le dépliage optionnel révèle bien le formulaire de réception.
  await page.getByRole('button', { name: /Réceptionner ce lot au stock/i }).click();
  await expect(page.getByText(/Quantité reçue/i)).toBeVisible();
});

// 📄 Types de documents harmonisés : liste nettoyée (ancien « Certificat de Lot » retiré).
test('Ajout document : liste des types harmonisée', async ({ page }) => {
  await connecter(page, ADMIN);
  await page.goto('/ajouter-documents');
  const sel = page.locator('select').filter({ has: page.locator('option', { hasText: /Fiche de Pose/ }) }).first();
  await expect(sel.locator('option', { hasText: /Compte-rendu opératoire/i })).toHaveCount(1);
  await expect(sel.locator('option', { hasText: /^Certificat de Lot$/ })).toHaveCount(0);
});
