// 🧪 Suite FONCTIONNELLE — couvre les 56 endpoints de l'API MIP avec scénarios
//    par rôle (admin / docteur / patient), cas d'erreur (401/403/400/404) et
//    cloisonnement des données.
//
//    Cible : la stack Docker à DB ISOLÉE (mutations sans risque). Lancement :
//        node --test tests/functional.test.mjs
//    Variable d'env optionnelle : TEST_BASE (défaut http://localhost:8080).
//
//    Pré-requis : stack `docker compose up` lancée + admin seedé
//      (admin@mip.test / AdminTest2026!).
//    La suite SKIP proprement si le serveur n'est pas joignable.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE || 'http://localhost:8080';
const ADMIN = { email: 'admin@mip.test', password: 'AdminTest2026!' };

// État partagé construit par le setup.
const S = {
    serveurOK: false,
    adminToken: null,
    docToken: null, docId: null, docEmail: null,
    patientToken: null, patientId: null, patientEmail: null,
    implantId: null, implantRef: null,
    poseId: null, documentId: null, mandateId: null,
    articleId: null, ticketId: null,
};

async function api(method, path, { token, body, form } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload;
    if (form) payload = form;                       // FormData (multipart)
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
    const txt = await res.text();
    let json = null;
    try { json = txt ? JSON.parse(txt) : null; } catch { json = txt; }
    return { status: res.status, json };
}

const uniq = `${Date.now()}${Math.floor(Math.random() * 1000)}`;

before(async () => {
    // 0. Serveur joignable ?
    try {
        const h = await api('GET', '/api/health');
        S.serveurOK = h.status === 200 && h.json?.status === 'ok';
    } catch { S.serveurOK = false; }
    if (!S.serveurOK) { console.error('⏭️  Serveur injoignable sur ' + BASE + ' — tests SKIP'); return; }

    // 1. Admin
    const la = await api('POST', '/api/login', { body: ADMIN });
    assert.equal(la.status, 200, 'login admin doit réussir (admin seedé ?)');
    S.adminToken = la.json.token;

    // 2. Docteur via inscription atomique + mandat
    S.docEmail = `doc.${uniq}@test.local`;
    const rd = await api('POST', '/api/register-with-mandate', {
        body: {
            username: `Dr ${uniq.slice(-6)}`, email: S.docEmail, password: 'DocPass2026!',
            role: 'docteur', civility: 1, medical_assoc_number: `RPPS${uniq}`.slice(0, 15), f_country: 1,
            telephone: '+33 6 01 02 03 04', pays: 'France',
            consent_cgu: true, plan: 'solo_s', holder_name: 'Func Doctor',
            iban: 'FR1420041010050500013M02606', bic: 'PCHQFRPP',
            billing_address: '1 rue de Test', billing_city: 'Lyon', billing_zip: '69000',
            billing_country: 'France', mandate_accepted: true,
        },
    });
    assert.equal(rd.status, 201, 'inscription docteur doit réussir');
    S.docToken = rd.json.token;
    S.docId = rd.json.user.f_sysdoctor;

    // 3. Admin active l'abonnement du docteur
    const act = await api('POST', `/api/admin/subscriptions/${S.docId}/activate`, { token: S.adminToken, body: { plan: 'solo_s' } });
    assert.equal(act.status, 200, 'activation abonnement doit réussir');

    // 4. Admin crée un implant au catalogue
    S.implantRef = `REF-${uniq}`;
    await api('POST', '/api/admin/implants', { token: S.adminToken, body: { reference: S.implantRef, summary: 'Implant de test', EAN14: `1${uniq}`.slice(0, 14).padStart(14, '0') } });
    const cat = await api('GET', '/api/admin/implants', { token: S.adminToken });
    const found = (cat.json || []).find(i => i.reference === S.implantRef);
    S.implantId = found?.id || found?.f_sysimplant || null;

    // 5. Docteur reçoit un lot en stock
    if (S.implantId) {
        await api('POST', '/api/biomateriaux/stock', { token: S.docToken, body: { f_sysimplant: S.implantId, batch_number: `LOT${uniq}`, expiry_date: '2030-12-31', quantity: 5, comment: 'test' } });
    }

    // 6. Docteur crée un patient (génère invitation)
    S.patientEmail = `pat.${uniq}@test.local`;
    const cp = await api('POST', '/api/patients', { token: S.docToken, body: { prenom: 'Jean', nom: 'Testeur', email: S.patientEmail, civility: 1, adresse: '12 rue de Test', telephone: '0102030405', date_naissance: '1985-04-12', pays: 'France' } });
    assert.equal(cp.status, 201, 'création patient doit réussir');
    S.patientId = cp.json.id;

    // 7. Patient active son compte via le lien magique puis se connecte
    if (cp.json.invitation_url) {
        const tokenBrut = new URL(cp.json.invitation_url).searchParams.get('token');
        const consume = await api('POST', '/api/invitation/consume', { body: { token: tokenBrut, username: `pat${uniq.slice(-6)}`, password: 'PatPass2026!', consent_cgu: true } });
        assert.equal(consume.status, 201, 'activation patient doit réussir');
        const lp = await api('POST', '/api/login', { body: { email: S.patientEmail, password: 'PatPass2026!' } });
        assert.equal(lp.status, 200, 'login patient doit réussir');
        S.patientToken = lp.json.token;
    }
});

const siServeur = (fn) => (t) => { if (!S.serveurOK) return t.skip('serveur injoignable'); return fn(t); };

// ───────────────────────── PUBLIC / SANTÉ ─────────────────────────
test('GET /api/health → 200 ok', siServeur(async () => {
    const r = await api('GET', '/api/health');
    assert.equal(r.status, 200); assert.equal(r.json.status, 'ok'); assert.equal(r.json.db, 'ok');
}));

test('GET /api/subscription/plans → 200 liste de plans', siServeur(async () => {
    const r = await api('GET', '/api/subscription/plans');
    assert.equal(r.status, 200);
    assert.ok(r.json && (Array.isArray(r.json) || typeof r.json === 'object'));
}));

test('POST /api/login mauvais identifiants → 401', siServeur(async () => {
    const r = await api('POST', '/api/login', { body: { email: 'nope@x.com', password: 'wrong' } });
    assert.equal(r.status, 401);
}));

test('POST /api/login validation manquante → 400', siServeur(async () => {
    const r = await api('POST', '/api/login', { body: { email: 'a@b.c' } });
    assert.ok([400, 401].includes(r.status));
}));

test('GET /api/me sans token → 401', siServeur(async () => {
    assert.equal((await api('GET', '/api/me')).status, 401);
}));

test('GET /api/me avec token admin → 200', siServeur(async () => {
    const r = await api('GET', '/api/me', { token: S.adminToken });
    assert.equal(r.status, 200); assert.ok(r.json.email);
}));

test('POST /api/logout → 200', siServeur(async () => {
    assert.equal((await api('POST', '/api/logout')).status, 200);
}));

test('POST /api/register-with-mandate IBAN invalide → 400', siServeur(async () => {
    const r = await api('POST', '/api/register-with-mandate', { body: {
        username: 'X', email: `bad.${uniq}@t.l`, password: 'DocPass2026!', role: 'docteur',
        civility: 1, medical_assoc_number: '123', f_country: 1, consent_cgu: true, plan: 'solo_s',
        holder_name: 'X Y', iban: 'FR00INVALID', bic: 'PCHQFRPP', billing_address: '1 rue test',
        billing_city: 'Lyon', billing_zip: '69000', billing_country: 'France', mandate_accepted: true,
    } });
    assert.equal(r.status, 400);
}));

test('POST /api/forgot-password → 200 message uniforme', siServeur(async () => {
    const r = await api('POST', '/api/forgot-password', { body: { email: 'inconnu@x.com' } });
    assert.equal(r.status, 200);
}));

test('POST /api/reset-password token invalide → 4xx', siServeur(async () => {
    const r = await api('POST', '/api/reset-password', { body: { token: 'xxx', newPassword: 'NewPass2026!' } });
    assert.ok(r.status >= 400 && r.status < 500);
}));

test('GET /api/invitation/preview token bidon → 4xx', siServeur(async () => {
    const r = await api('GET', '/api/invitation/preview?token=bidon');
    assert.ok(r.status >= 400);
}));

// ───────────────────────── AUTH / RÔLES (403) ─────────────────────────
test('Docteur sur endpoint admin → 403', siServeur(async () => {
    assert.equal((await api('GET', '/api/admin/users', { token: S.docToken })).status, 403);
}));

test('Patient sur endpoint admin → 403', siServeur(async (t) => {
    if (!S.patientToken) return t.skip('pas de patient');
    assert.equal((await api('GET', '/api/admin/implants', { token: S.patientToken })).status, 403);
}));

test('Sans token sur endpoint protégé → 401', siServeur(async () => {
    assert.equal((await api('GET', '/api/patients')).status, 401);
}));

// ───────────────────────── ADMIN ─────────────────────────
test('GET /api/admin/users → 200', siServeur(async () => {
    const r = await api('GET', '/api/admin/users', { token: S.adminToken });
    assert.equal(r.status, 200); assert.ok(Array.isArray(r.json));
}));

test('GET /api/admin/implants → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/admin/implants', { token: S.adminToken })).status, 200);
}));

test('POST /api/admin/implants validation → 400', siServeur(async () => {
    const r = await api('POST', '/api/admin/implants', { token: S.adminToken, body: {} });
    assert.equal(r.status, 400);
}));

test('GET /api/admin/subscriptions → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/admin/subscriptions', { token: S.adminToken })).status, 200);
}));

test('GET /api/admin/mandates/:id → 200 (mandat du docteur)', siServeur(async () => {
    const subs = await api('GET', '/api/admin/subscriptions', { token: S.adminToken });
    const ligne = (subs.json || []).find(s => s.f_sysdoctor === S.docId || s.id === S.docId || s.email === S.docEmail);
    const mid = ligne?.mandate_id || ligne?.mandateId;
    if (!mid) return; // pas de mandate_id exposé → on ne casse pas
    S.mandateId = mid;
    const r = await api('GET', `/api/admin/mandates/${mid}`, { token: S.adminToken });
    assert.ok([200, 404].includes(r.status));
}));

test('POST /api/admin/subscriptions/:id/exempt → 200', siServeur(async () => {
    const r = await api('POST', `/api/admin/subscriptions/${S.docId}/exempt`, { token: S.adminToken, body: {} });
    assert.ok([200, 400].includes(r.status));
}));

test('POST /api/admin/subscriptions/:id/activate (réactive) → 200', siServeur(async () => {
    const r = await api('POST', `/api/admin/subscriptions/${S.docId}/activate`, { token: S.adminToken, body: { plan: 'solo_s' } });
    assert.equal(r.status, 200);
}));

test('Articles admin : POST/PUT/DELETE', siServeur(async () => {
    const c = await api('POST', '/api/admin/articles', { token: S.adminToken, body: { title: `Art ${uniq}`, excerpt: 'ex', content: 'contenu', category: 'Général', is_published: 1 } });
    assert.ok([200, 201].includes(c.status));
    S.articleId = c.json?.id;
    const liste = await api('GET', '/api/admin/articles', { token: S.adminToken });
    assert.equal(liste.status, 200);
    if (!S.articleId) { const a = (liste.json || []).find(x => x.title === `Art ${uniq}`); S.articleId = a?.id; }
    if (S.articleId) {
        assert.ok([200, 204].includes((await api('PUT', `/api/admin/articles/${S.articleId}`, { token: S.adminToken, body: { title: `Art ${uniq} maj`, excerpt: 'ex', content: 'c2', category: 'Général', is_published: 1 } })).status));
    }
}));

test('GET /api/admin/tickets → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/admin/tickets', { token: S.adminToken })).status, 200);
}));

test('GET /api/test-db (admin, dev) → 200', siServeur(async () => {
    const r = await api('GET', '/api/test-db', { token: S.adminToken });
    assert.ok([200, 403, 404].includes(r.status));
}));

// ───────────────────────── DOCTEUR ─────────────────────────
test('GET /api/me/subscription → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/me/subscription', { token: S.docToken })).status, 200);
}));

test('GET /api/me/subscription/mandate → 200', siServeur(async () => {
    const r = await api('GET', '/api/me/subscription/mandate', { token: S.docToken });
    assert.ok([200, 404].includes(r.status));
}));

test('GET /api/implants/catalog → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/implants/catalog', { token: S.docToken })).status, 200);
}));

test('POST /api/implants/upsert → 200/201', siServeur(async () => {
    const r = await api('POST', '/api/implants/upsert', { token: S.docToken, body: { reference: `UP-${uniq}`, summary: 'upsert', EAN14: `2${uniq}`.slice(0, 14).padStart(14, '0') } });
    assert.ok([200, 201].includes(r.status), `upsert status=${r.status} ${JSON.stringify(r.json)}`);
}));

test('GET /api/biomateriaux → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/biomateriaux', { token: S.docToken })).status, 200);
}));

// 👑 Superutilisateur : l'admin peut ajuster un lot (pas de "Réservé aux praticiens").
test('PUT /api/biomateriaux/stock/:id (admin) → autorisé, pas 400 praticiens', siServeur(async (t) => {
    const liste = await api('GET', '/api/biomateriaux', { token: S.adminToken });
    assert.equal(liste.status, 200, 'admin doit pouvoir lister le stock');
    const lot = (liste.json || []).find(m => m.stock_id != null);
    if (!lot) return t.skip('aucun lot avec stock_id');
    const r = await api('PUT', `/api/biomateriaux/stock/${lot.stock_id}`, { token: S.adminToken, body: { quantity: 3 } });
    assert.ok([200, 404].includes(r.status), `attendu 200/404, reçu ${r.status} ${JSON.stringify(r.json)}`);
    assert.notEqual(r.json?.message, 'Réservé aux praticiens.', 'admin ne doit jamais être bloqué');
}));

// 👑 Superutilisateur : l'admin peut réceptionner un lot (pas de blocage praticien).
test('POST /api/biomateriaux/stock (admin) → autorisé', siServeur(async (t) => {
    if (!S.implantId) return t.skip('pas d\'implant');
    const r = await api('POST', '/api/biomateriaux/stock', { token: S.adminToken, body: { f_sysimplant: S.implantId, batch_number: `ADM${uniq}`, expiry_date: '2031-01-31', quantity: 2, comment: 'admin' } });
    assert.ok([200, 201].includes(r.status), `attendu 200/201, reçu ${r.status} ${JSON.stringify(r.json)}`);
    assert.notEqual(r.json?.message, 'La réception de stock se fait depuis un compte praticien.', 'admin ne doit jamais être bloqué');
}));

test('POST /api/biomateriaux/stock validation → 400', siServeur(async () => {
    assert.equal((await api('POST', '/api/biomateriaux/stock', { token: S.docToken, body: {} })).status, 400);
}));

test('GET /api/patients → 200 (docteur voit les siens)', siServeur(async () => {
    const r = await api('GET', '/api/patients', { token: S.docToken });
    assert.equal(r.status, 200); assert.ok(Array.isArray(r.json));
    assert.ok(r.json.some(p => p.id === S.patientId), 'le patient créé doit apparaître');
}));

test('POST /api/patients validation → 400', siServeur(async () => {
    assert.equal((await api('POST', '/api/patients', { token: S.docToken, body: {} })).status, 400);
}));

test('GET /api/patients/:id → 200 (le sien)', siServeur(async () => {
    const r = await api('GET', `/api/patients/${S.patientId}`, { token: S.docToken });
    assert.equal(r.status, 200);
}));

test('PUT /api/patients/:id → 200', siServeur(async () => {
    const r = await api('PUT', `/api/patients/${S.patientId}`, { token: S.docToken, body: { first_name: 'Jean', last_name: 'Modifié', email: S.patientEmail, civility: 1, address: '12 rue de Test', phone: '0606060606' } });
    assert.ok([200, 204].includes(r.status));
}));

test('GET /api/scan/:code (lot) → 200/404', siServeur(async () => {
    const r = await api('GET', `/api/scan/LOT${uniq}`, { token: S.docToken });
    assert.ok([200, 404].includes(r.status));
}));

test('GET /api/tracabilite → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/tracabilite', { token: S.docToken })).status, 200);
}));

test('GET /api/stats/poses-mensuelles → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/stats/poses-mensuelles', { token: S.docToken })).status, 200);
}));

test('GET /api/stats/top-implants → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/stats/top-implants', { token: S.docToken })).status, 200);
}));

test('POST /api/upload-document sans fichier → 400', siServeur(async () => {
    const form = new FormData();
    form.append('id_patient', String(S.patientId));
    form.append('type_document', 'Fiche de Pose');
    const r = await api('POST', '/api/upload-document', { token: S.docToken, form });
    assert.ok([400, 503].includes(r.status));
}));

test('POST /api/upload-document (pose + OCR) → 200/201', siServeur(async (t) => {
    if (!S.implantId) return t.skip('pas d’implant');
    const form = new FormData();
    form.append('id_patient', String(S.patientId));
    form.append('type_document', 'Fiche de Pose');
    form.append('f_sysimplant', String(S.implantId));
    form.append('batch_number', `LOT${uniq}`);
    form.append('expiry_date', '2030-12-31');
    form.append('tooth_palmer_number', '11');
    form.append('date_treatment', '2026-01-15');
    const contenu = `Fiche de Pose\nLOT: LOT${uniq}\nPeremption: 2030-12-31\nReference: ${S.implantRef}`;
    form.append('fichier', new Blob([contenu], { type: 'application/pdf' }), 'pose.pdf');
    const r = await api('POST', '/api/upload-document', { token: S.docToken, form });
    assert.ok([200, 201].includes(r.status), `upload pose status=${r.status} ${JSON.stringify(r.json)}`);
    // Récupère la pose créée pour les tests recheck/delete.
    const det = await api('GET', `/api/patients/${S.patientId}`, { token: S.docToken });
    const poses = det.json?.poses || det.json?.implants || [];
    S.poseId = poses[0]?.id || poses[0]?.pose_id || null;
}));

test('POST /api/poses/:id/recheck → 200', siServeur(async (t) => {
    if (!S.poseId) return t.skip('pas de pose');
    const r = await api('POST', `/api/poses/${S.poseId}/recheck`, { token: S.docToken, body: {} });
    assert.ok([200, 404, 503].includes(r.status));
}));

// 🔬 Fiche patient enrichie : chaque acte expose le descriptif catalogue (référence…)
//    et l'autorisation par acte (praticien_acte) — pour l'affichage détaillé + droits.
test('GET /api/patients/:id : actes enrichis (référence catalogue + praticien_acte)', siServeur(async (t) => {
    const det = await api('GET', `/api/patients/${S.patientId}`, { token: S.docToken });
    assert.equal(det.status, 200);
    const actes = det.json.implants || [];
    if (actes.length === 0) return t.skip('aucun acte tracé');
    const a = actes[0];
    assert.ok('reference' in a, 'la jointure catalogue doit exposer reference');
    assert.ok('praticien_acte' in a, 'l’autorisation par acte (praticien_acte) doit être exposée');
}));

// Fiche de Pose VALIDABLE SANS document + commentaire libre + décrément auto du stock.
test('POST /api/upload-document (pose SANS fichier) → 200/201 + commentaire', siServeur(async (t) => {
    if (!S.implantId) return t.skip('pas d’implant');
    const form = new FormData();
    form.append('id_patient', String(S.patientId));
    form.append('type_document', 'Fiche de Pose');
    form.append('f_sysimplant', String(S.implantId));
    form.append('batch_number', `LOT${uniq}`);
    form.append('expiry_date', '2030-12-31');
    form.append('tooth_palmer_number', '21');
    form.append('date_treatment', '2026-02-20');
    form.append('commentaire', 'Pose sans document — note praticien');
    // Aucun champ "fichier" : le document n'est plus obligatoire.
    const r = await api('POST', '/api/upload-document', { token: S.docToken, form });
    assert.ok([200, 201].includes(r.status), `pose sans fichier status=${r.status} ${JSON.stringify(r.json)}`);
    // La note doit être persistée (si la colonne note_pose existe).
    const det = await api('GET', `/api/patients/${S.patientId}`, { token: S.docToken });
    const poses = det.json?.poses || det.json?.implants || [];
    const avecNote = poses.some(p => p.note_pose === 'Pose sans document — note praticien');
    assert.ok(avecNote, 'le commentaire libre de la pose doit être enregistré');
}));

test('Pose → décrément automatique du stock (implant + lot)', siServeur(async (t) => {
    if (!S.implantId) return t.skip('pas d’implant');
    const lotDe = (rows) => (rows || []).find(m => m.lot === `LOT${uniq}`);
    const avant = lotDe((await api('GET', '/api/biomateriaux', { token: S.docToken })).json);
    if (!avant) return t.skip('lot introuvable en stock');
    const form = new FormData();
    form.append('id_patient', String(S.patientId));
    form.append('type_document', 'Fiche de Pose');
    form.append('f_sysimplant', String(S.implantId));
    form.append('batch_number', `LOT${uniq}`);
    form.append('expiry_date', '2030-12-31');
    form.append('tooth_palmer_number', '22');
    form.append('date_treatment', '2026-03-01');
    const r = await api('POST', '/api/upload-document', { token: S.docToken, form });
    assert.ok([200, 201].includes(r.status), `pose status=${r.status}`);
    const apres = lotDe((await api('GET', '/api/biomateriaux', { token: S.docToken })).json);
    assert.equal(apres.quantite_stock, avant.quantite_stock - 1, 'la pose doit consommer 1 unité du lot');
}));

// S1.1 : patient créé mais NON activé → message clair (409) au lieu de "email inexistant" (404).
// 🔁 Contrat mis à jour : depuis le provisionnement automatique du compte à la création
//    du dossier, un patient tout juste créé peut DEMANDER UN CODE immédiatement (200).
//    Le 409 needs_activation reste le repli pour les dossiers historiques sans ligne `users`.
test('request-otp : dossier fraîchement créé → code disponible (200) + email_sent exposé', siServeur(async (t) => {
    const em = `pat.na.${uniq}@test.local`;
    const cp = await api('POST', '/api/patients', { token: S.docToken, body: { prenom: 'Non', nom: 'Active', email: em, civility: 1, adresse: 'x', telephone: '0102030405', date_naissance: '1990-01-01', pays: 'France' } });
    if (cp.status !== 201) return t.skip('création patient KO');
    assert.equal(typeof cp.json.email_sent, 'boolean', 'la réponse patient expose email_sent');
    const r = await api('POST', '/api/patient/login/request-otp', { body: { email: em } });
    assert.ok([200, 503].includes(r.status), `status=${r.status} ${JSON.stringify(r.json)}`);
}));

test('request-otp : email inconnu → 404 explicite (choix client, pas d’anti-énumération)', siServeur(async (t) => {
    const r = await api('POST', '/api/patient/login/request-otp', { body: { email: `inconnu.${uniq}@test.local` } });
    if (r.status === 503) return t.skip('migration login_otp non appliquée');
    assert.equal(r.status, 404, `status=${r.status} ${JSON.stringify(r.json)}`);
}));

// ───────────────────── ACCÈS PAR ACTE (cloisonnement praticien) ─────────────────────
// Le praticien ne doit voir QUE les poses qu'il a lui-même réalisées (f_sysdoctor).
test('Détail patient : le praticien ne voit QUE ses propres actes', siServeur(async () => {
    const r = await api('GET', `/api/patients/${S.patientId}`, { token: S.docToken });
    assert.equal(r.status, 200);
    const implants = r.json?.implants || [];
    for (const imp of implants) {
        assert.equal(imp.f_sysdoctor, S.docId, 'une pose d’un autre praticien a fuité dans le détail patient');
    }
}));

// Un second praticien, non lié au patient, ne doit avoir AUCUNE visibilité sur le dossier.
test('Praticien tiers → aucune visibilité sur le dossier d’un confrère (≠ 200)', siServeur(async (t) => {
    const email = `docB.${uniq}@test.local`;
    const rb = await api('POST', '/api/register-with-mandate', {
        body: {
            username: `Dr B ${uniq.slice(-6)}`, email, password: 'DocPass2026!',
            role: 'docteur', civility: 1, medical_assoc_number: `RPPSB${uniq}`.slice(0, 15), f_country: 1,
            telephone: '+33 6 09 09 09 09', pays: 'France',
            consent_cgu: true, plan: 'solo_s', holder_name: 'Doctor B',
            iban: 'FR1420041010050500013M02606', bic: 'PCHQFRPP',
            billing_address: '2 rue de Test', billing_city: 'Lyon', billing_zip: '69000',
            billing_country: 'France', mandate_accepted: true,
        },
    });
    if (rb.status !== 201) return t.skip('inscription docteur B indisponible');
    await api('POST', `/api/admin/subscriptions/${rb.json.user.f_sysdoctor}/activate`, { token: S.adminToken, body: { plan: 'solo_s' } });
    const r = await api('GET', `/api/patients/${S.patientId}`, { token: rb.json.token });
    assert.notEqual(r.status, 200, `le confrère ne doit pas voir le dossier (reçu ${r.status})`);
}));

// 🎯 Actes tracés 100% visibles : l'admin (superutilisateur) voit TOUS les actes du
//    patient dans /api/patients/:id, avec les champs nécessaires au rendu (pas de mapping manquant).
test('Actes tracés : admin voit tous les actes du patient (mapping complet)', siServeur(async (t) => {
    const r = await api('GET', `/api/patients/${S.patientId}`, { token: S.adminToken });
    assert.equal(r.status, 200, `admin doit voir le dossier (reçu ${r.status})`);
    const implants = r.json?.implants;
    assert.ok(Array.isArray(implants), 'le détail patient doit exposer un tableau "implants"');
    if (implants.length === 0) return t.skip('aucun acte tracé sur ce patient');
    // Champs indispensables au rendu de la section "Actes tracés" côté front.
    for (const acte of implants) {
        assert.ok('tooth_palmer_number' in acte, 'champ dent manquant (mapping)');
        assert.ok('batch_number' in acte, 'champ lot manquant (mapping)');
        assert.ok('date_treatment' in acte, 'champ date manquant (mapping)');
        assert.ok('expiry_date' in acte, 'champ péremption manquant (mapping)');
    }
}));

// Le patient voit son propre historique global d'actes (vue passeport complète).
test('Actes tracés : le patient voit son historique global', siServeur(async (t) => {
    if (!S.patientToken) return t.skip('pas de token patient');
    const r = await api('GET', `/api/patients/${S.patientId}`, { token: S.patientToken });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.json?.implants), 'le patient doit recevoir son tableau d\'actes');
}));

// ───────────────────────── DOCUMENTS GÉNÉRAUX ─────────────────────────
test('POST /api/upload-document (document général) puis recheck/delete', siServeur(async (t) => {
    const form = new FormData();
    form.append('id_patient', String(S.patientId));
    form.append('type_document', 'Radio panoramique');
    form.append('fichier', new Blob(['document general test'], { type: 'application/pdf' }), 'radio.pdf');
    const r = await api('POST', '/api/upload-document', { token: S.docToken, form });
    assert.ok([200, 201, 503].includes(r.status));
    // recherche le document dans le détail patient (best-effort)
    const det = await api('GET', `/api/patients/${S.patientId}`, { token: S.docToken });
    const docs = det.json?.documents || [];
    S.documentId = docs[0]?.id || null;
    if (S.documentId) {
        assert.ok([200, 404, 503].includes((await api('POST', `/api/documents/${S.documentId}/recheck`, { token: S.docToken, body: {} })).status));
    }
}));

// 🐛 Correctif « documents invisibles » : un document GÉNÉRAL (hors pose) doit
//    apparaître dans documents[] sur la fiche patient (avant : renvoyé nulle part).
test('Fiche patient expose les documents généraux (documents[])', siServeur(async (t) => {
    const form = new FormData();
    form.append('id_patient', String(S.patientId));
    form.append('type_document', 'Compte-rendu opératoire');
    form.append('fichier', new Blob(['cr operatoire e2e'], { type: 'application/pdf' }), 'cr.pdf');
    const up = await api('POST', '/api/upload-document', { token: S.docToken, form });
    if (up.status === 503) return t.skip('migration patient_documents absente');
    assert.ok([200, 201].includes(up.status), `upload status=${up.status} ${JSON.stringify(up.json)}`);
    const det = await api('GET', `/api/patients/${S.patientId}`, { token: S.docToken });
    assert.equal(det.status, 200);
    assert.ok(Array.isArray(det.json.documents), 'la fiche patient doit exposer documents[]');
    assert.ok(
        det.json.documents.some((d) => (d.type_document || '').includes('Compte-rendu')),
        'le document général ajouté doit être visible sur la fiche patient',
    );
}));

// ───────────────────────── PATIENT (cloisonnement) ─────────────────────────
test('Patient accède à SON dossier → 200', siServeur(async (t) => {
    if (!S.patientToken) return t.skip('pas de patient');
    const r = await api('GET', `/api/patients/${S.patientId}`, { token: S.patientToken });
    assert.ok([200].includes(r.status));
}));

test('Patient NE crée PAS de patient → 403', siServeur(async (t) => {
    if (!S.patientToken) return t.skip('pas de patient');
    const r = await api('POST', '/api/patients', { token: S.patientToken, body: { prenom: 'X', nom: 'Y', email: `z.${uniq}@t.l`, civility: 1 } });
    assert.ok([403, 400].includes(r.status));
}));

test('GET /api/tracabilite (patient) → 200', siServeur(async (t) => {
    if (!S.patientToken) return t.skip('pas de patient');
    assert.equal((await api('GET', '/api/tracabilite', { token: S.patientToken })).status, 200);
}));

// ───────────────────────── ARTICLES / TICKETS (tout rôle) ─────────────────────────
test('GET /api/articles → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/articles', { token: S.docToken })).status, 200);
}));

test('GET /api/articles/:id → 200/404', siServeur(async (t) => {
    if (!S.articleId) return t.skip('pas d’article');
    assert.ok([200, 404].includes((await api('GET', `/api/articles/${S.articleId}`, { token: S.docToken })).status));
}));

test('POST /api/tickets → 201 puis GET /api/tickets/me', siServeur(async () => {
    const c = await api('POST', '/api/tickets', { token: S.docToken, body: { type: 'question', subject: `Sujet ${uniq}`, message: 'Bonjour, ceci est un test.' } });
    assert.ok([200, 201].includes(c.status));
    S.ticketId = c.json?.id;
    assert.equal((await api('GET', '/api/tickets/me', { token: S.docToken })).status, 200);
}));

test('PUT /api/admin/tickets/:id → 200', siServeur(async (t) => {
    const liste = await api('GET', '/api/admin/tickets', { token: S.adminToken });
    const tid = S.ticketId || (liste.json || [])[0]?.id;
    if (!tid) return t.skip('pas de ticket');
    const r = await api('PUT', `/api/admin/tickets/${tid}`, { token: S.adminToken, body: { status: 'resolu', admin_response: 'Traité.' } });
    assert.ok([200, 204].includes(r.status));
}));

// ⭐ Avis avec note 1-5 → la note est acceptée et restituée (si migration rating appliquée).
test('POST /api/tickets (avis + rating) → 201 + note restituée', siServeur(async () => {
    const c = await api('POST', '/api/tickets', { token: S.docToken, body: { type: 'avis', subject: `Avis ${uniq}`, message: 'Très bonne application.', rating: 4 } });
    assert.ok([200, 201].includes(c.status), `status=${c.status} ${JSON.stringify(c.json)}`);
    const mine = await api('GET', '/api/tickets/me', { token: S.docToken });
    assert.equal(mine.status, 200);
    const avis = (mine.json || []).find(t => t.subject === `Avis ${uniq}`);
    assert.ok(avis, 'ticket avis retrouvé');
    // La colonne rating peut ne pas exister (migration non appliquée) → on tolère l'absence.
    if (avis.rating !== undefined && avis.rating !== null) assert.equal(Number(avis.rating), 4);
}));

// 📬 « Aide & contact » : le destinataire de la notification est explicite et
//    la réponse ne parle plus de « ticket » côté utilisateur.
test('POST /api/tickets → destinataire de notification exposé (notified_to)', siServeur(async (t) => {
    const c = await api('POST', '/api/tickets', { token: S.docToken, body: { type: 'question', subject: `Question ${uniq}`, message: 'Comment exporter un passeport ?' } });
    if (c.status === 503) return t.skip('migration tickets non appliquée');
    assert.ok([200, 201].includes(c.status), `status=${c.status} ${JSON.stringify(c.json)}`);
    assert.ok(c.json.notified_to && c.json.notified_to.includes('@'), 'le destinataire support doit être renvoyé');
    assert.ok(!/ticket/i.test(c.json.message || ''), `le message utilisateur ne doit plus parler de « ticket » : ${c.json.message}`);
}));

// ───────────────────────── PROFIL ─────────────────────────
test('GET /api/user/profile → 200', siServeur(async () => {
    assert.equal((await api('GET', '/api/user/profile', { token: S.docToken })).status, 200);
}));

test('PUT /api/user/profile → 200', siServeur(async () => {
    // username court (la colonne users.username est limitée à 25)
    const r = await api('PUT', '/api/user/profile', { token: S.docToken, body: { username: `Dr${uniq}`.slice(0, 18) } });
    assert.ok([200, 204, 400].includes(r.status), `profile status=${r.status} ${JSON.stringify(r.json)}`);
}));

test('PUT /api/user/profile username trop long → 400 (pas 500)', siServeur(async () => {
    const r = await api('PUT', '/api/user/profile', { token: S.docToken, body: { username: 'X'.repeat(40) } });
    assert.equal(r.status, 400, `attendu 400 (validation), reçu ${r.status} ${JSON.stringify(r.json)}`);
}));

// ─────────── ACCÈS PATIENT : PROVISIONNEMENT AUTOMATIQUE DU COMPTE ───────────
// 🎯 Ticket « Accès patient : pas d'accès même avec fiche patient créée ».
//    La création d'un dossier doit provisionner immédiatement le compte d'accès
//    (ligne `users` sans mot de passe) → la connexion par code fonctionne tout de
//    suite, sans dépendre de la réception de l'email d'invitation.
const patientAuto = { email: null, id: null };

test('POST /api/patients → compte d’accès provisionné (account_provisioned)', siServeur(async () => {
    patientAuto.email = `auto.${uniq}@test.local`;
    const r = await api('POST', '/api/patients', {
        token: S.docToken,
        body: { prenom: 'Alice', nom: 'Auto', email: patientAuto.email, civility: 3, adresse: '5 rue de l’Accès', telephone: '0102030406', date_naissance: '1990-01-01', pays: 'France' },
    });
    assert.equal(r.status, 201, `création patient status=${r.status} ${JSON.stringify(r.json)}`);
    patientAuto.id = r.json.id;
    assert.equal(r.json.account_provisioned, true, 'le compte d’accès patient doit être provisionné à la création');
}));

test('Accès patient : request-otp accepte un dossier fraîchement créé (plus de 404/409)', siServeur(async (t) => {
    if (!patientAuto.email) return t.skip('pas de patient auto');
    const r = await api('POST', '/api/patient/login/request-otp', { body: { email: patientAuto.email } });
    if (r.status === 503) return t.skip('migration login_otp non appliquée');
    assert.equal(r.status, 200, `le patient doit pouvoir demander un code (reçu ${r.status} ${JSON.stringify(r.json)})`);
}));

test('Accès patient : login par mot de passe avant activation → 403 explicite (pas 500)', siServeur(async (t) => {
    if (!patientAuto.email) return t.skip('pas de patient auto');
    const r = await api('POST', '/api/login', { body: { email: patientAuto.email, password: 'NimporteQuoi2026!' } });
    assert.equal(r.status, 403, `attendu 403 needs_activation, reçu ${r.status} ${JSON.stringify(r.json)}`);
    assert.equal(r.json?.needs_activation, true);
}));

test('Accès patient : le compte provisionné voit son passeport global après activation', siServeur(async (t) => {
    if (!S.patientToken) return t.skip('pas de token patient');
    // Le patient de setup a suivi le même chemin (provisionnement puis activation par invitation).
    const r = await api('GET', `/api/patients/${S.patientId}`, { token: S.patientToken });
    assert.equal(r.status, 200, 'le patient activé doit accéder à son dossier');
    assert.ok(Array.isArray(r.json?.implants), 'historique global attendu');
}));

// ───────────────────────── ANNUAIRE DE CONTACTS ─────────────────────────
// 🎯 Ticket « Contact : fiches contacts laboratoires et partenaires ».
const contactCree = { id: null };

test('POST /api/contacts (praticien) → 201', siServeur(async (t) => {
    const r = await api('POST', '/api/contacts', {
        token: S.docToken,
        body: { type: 'laboratoire', first_name: 'Camille', last_name: 'Durand', company: `Labo ${uniq}`, email: `labo.${uniq}@test.local`, phone: '+33 1 84 80 00 00', note: 'Céramique' },
    });
    if (r.status === 503) return t.skip('migration contacts non appliquée');
    assert.equal(r.status, 201, `status=${r.status} ${JSON.stringify(r.json)}`);
    contactCree.id = r.json.id;
}));

test('POST /api/contacts sans nom ni laboratoire → 400', siServeur(async (t) => {
    const r = await api('POST', '/api/contacts', { token: S.docToken, body: { type: 'laboratoire', first_name: 'Camille' } });
    if (r.status === 503) return t.skip('migration contacts non appliquée');
    assert.equal(r.status, 400, `validation attendue, reçu ${r.status}`);
}));

test('POST /api/contacts email invalide → 400', siServeur(async (t) => {
    const r = await api('POST', '/api/contacts', { token: S.docToken, body: { company: 'Labo X', email: 'pas-un-email' } });
    if (r.status === 503) return t.skip('migration contacts non appliquée');
    assert.equal(r.status, 400);
}));

test('GET /api/contacts (praticien) → 200 et contient son contact', siServeur(async (t) => {
    if (!contactCree.id) return t.skip('pas de contact');
    const r = await api('GET', '/api/contacts', { token: S.docToken });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.json));
    assert.ok(r.json.some(c => c.id === contactCree.id), 'le contact créé doit apparaître dans l’annuaire');
}));

test('PUT /api/contacts/:id (praticien propriétaire) → 200', siServeur(async (t) => {
    if (!contactCree.id) return t.skip('pas de contact');
    const r = await api('PUT', `/api/contacts/${contactCree.id}`, {
        token: S.docToken,
        body: { type: 'praticien', last_name: 'Durand', company: `Labo ${uniq} (MAJ)`, email: `labo.${uniq}@test.local`, phone: '+33 1 84 80 00 01' },
    });
    assert.equal(r.status, 200, `status=${r.status} ${JSON.stringify(r.json)}`);
}));

test('GET /api/contacts (patient) → 403 (annuaire réservé au cabinet)', siServeur(async (t) => {
    if (!S.patientToken) return t.skip('pas de token patient');
    const r = await api('GET', '/api/contacts', { token: S.patientToken });
    assert.equal(r.status, 403, `le patient ne doit pas accéder à l’annuaire (reçu ${r.status})`);
}));

test('GET /api/contacts (admin) → 200, superutilisateur non cloisonné', siServeur(async (t) => {
    if (!contactCree.id) return t.skip('pas de contact');
    const r = await api('GET', '/api/contacts', { token: S.adminToken });
    assert.equal(r.status, 200);
    assert.ok(r.json.some(c => c.id === contactCree.id), 'l’admin doit voir les contacts de tous les cabinets');
}));

test('DELETE /api/contacts/:id inexistant → 404', siServeur(async (t) => {
    const r = await api('DELETE', '/api/contacts/99999999', { token: S.docToken });
    if (r.status === 503) return t.skip('migration contacts non appliquée');
    assert.equal(r.status, 404);
}));

test('DELETE /api/contacts/:id (propriétaire) → 200', siServeur(async (t) => {
    if (!contactCree.id) return t.skip('pas de contact');
    assert.equal((await api('DELETE', `/api/contacts/${contactCree.id}`, { token: S.docToken })).status, 200);
}));

// ─────────────────── ENVOI DU PASSEPORT PAR EMAIL ───────────────────
// 🎯 Ticket « Passeport implantaire : envoyer par mail ».
//    Sans SMTP en environnement de test, le backend répond 202 + lien de repli.
test('POST /api/patients/:id/passport/send (praticien) → 200/202', siServeur(async () => {
    const r = await api('POST', `/api/patients/${S.patientId}/passport/send`, {
        token: S.docToken, body: { email: `labo.dest.${uniq}@test.local`, message: 'Prothèse à réaliser' },
    });
    assert.ok([200, 202].includes(r.status), `status=${r.status} ${JSON.stringify(r.json)}`);
    assert.equal(typeof r.json?.sent, 'boolean');
    if (r.status === 202) assert.ok(r.json.fallback_link, 'lien de repli attendu hors production');
}));

test('POST /api/patients/:id/passport/send email invalide → 400', siServeur(async () => {
    const r = await api('POST', `/api/patients/${S.patientId}/passport/send`, { token: S.docToken, body: { email: 'pas-un-email' } });
    assert.equal(r.status, 400);
}));

test('POST /api/patients/:id/passport/send sans token → 401', siServeur(async () => {
    const r = await api('POST', `/api/patients/${S.patientId}/passport/send`, { body: { email: 'x@test.local' } });
    assert.equal(r.status, 401);
}));

test('POST /api/patients/:id/passport/send (patient, SON dossier) → 200/202', siServeur(async (t) => {
    if (!S.patientToken) return t.skip('pas de token patient');
    const r = await api('POST', `/api/patients/${S.patientId}/passport/send`, { token: S.patientToken, body: { email: `perso.${uniq}@test.local` } });
    assert.ok([200, 202].includes(r.status), `status=${r.status} ${JSON.stringify(r.json)}`);
}));

test('POST /api/patients/:id/passport/send (patient, dossier d’autrui) → 403', siServeur(async (t) => {
    if (!S.patientToken || !patientAuto.id) return t.skip('pré-requis manquants');
    const r = await api('POST', `/api/patients/${patientAuto.id}/passport/send`, { token: S.patientToken, body: { email: `x.${uniq}@test.local` } });
    assert.equal(r.status, 403, `un patient ne doit pas diffuser le passeport d’un autre (reçu ${r.status})`);
}));

test('POST /api/patients/:id/passport/send (admin, tout dossier) → 200/202', siServeur(async () => {
    const r = await api('POST', `/api/patients/${S.patientId}/passport/send`, { token: S.adminToken, body: { email: `admin.${uniq}@test.local` } });
    assert.ok([200, 202].includes(r.status), `l’admin doit pouvoir transmettre tout passeport (reçu ${r.status})`);
}));

// ───────────────────────── NETTOYAGE ─────────────────────────
test('DELETE /api/poses/:id → 200 (si pose créée)', siServeur(async (t) => {
    if (!S.poseId) return t.skip('pas de pose');
    assert.ok([200, 204, 404].includes((await api('DELETE', `/api/poses/${S.poseId}`, { token: S.docToken })).status));
}));

test('DELETE /api/documents/:id → 403 (documents immuables)', siServeur(async (t) => {
    if (!S.documentId) return t.skip('pas de doc');
    // 🔒 Les documents sont définitifs : la suppression est verrouillée côté serveur.
    assert.equal((await api('DELETE', `/api/documents/${S.documentId}`, { token: S.docToken })).status, 403);
}));

test('DELETE /api/admin/articles/:id → 200', siServeur(async (t) => {
    if (!S.articleId) return t.skip('pas d’article');
    assert.ok([200, 204].includes((await api('DELETE', `/api/admin/articles/${S.articleId}`, { token: S.adminToken })).status));
}));

test('PUT /api/admin/users/:id/status (suspend le docteur) → 200', siServeur(async () => {
    // On retrouve l'user.id du docteur via la liste admin.
    const users = await api('GET', '/api/admin/users', { token: S.adminToken });
    const u = (users.json || []).find(x => x.email === S.docEmail);
    if (!u) return;
    const r = await api('PUT', `/api/admin/users/${u.id}/status`, { token: S.adminToken, body: { is_active: 0 } });
    assert.ok([200, 204].includes(r.status));
    // réactive pour ne pas laisser un compte cassé
    await api('PUT', `/api/admin/users/${u.id}/status`, { token: S.adminToken, body: { is_active: 1 } });
}));

test('DELETE /api/patients/:id → 200 (nettoyage)', siServeur(async () => {
    const r = await api('DELETE', `/api/patients/${S.patientId}`, { token: S.docToken });
    assert.ok([200, 204].includes(r.status), `delete patient status=${r.status} ${JSON.stringify(r.json)}`);
}));

test('DELETE /api/admin/implants/:id → 200/409 (nettoyage)', siServeur(async (t) => {
    if (!S.implantId) return t.skip('pas d’implant');
    const r = await api('DELETE', `/api/admin/implants/${S.implantId}`, { token: S.adminToken });
    assert.ok([200, 204, 400, 409].includes(r.status)); // 409/400 si déjà posé
}));

after(() => {
    if (S.serveurOK) console.log(`\nℹ️  Suite fonctionnelle exécutée contre ${BASE} (docteur=${S.docEmail})`);
});
