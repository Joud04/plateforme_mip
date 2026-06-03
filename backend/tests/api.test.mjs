// 🧪 Tests FONCTIONNELS contre le serveur en cours d'exécution (serveur unifié).
//    Pré-requis : le backend tourne (npm start) et le compte de test admin@mip.test existe.
//    Si le serveur est injoignable, les tests sont SKIPPÉS (pas d'échec bloquant).
//    Lancement : npm test
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL || 'http://localhost:5000';
let serveurUp = false;

before(async () => {
    try {
        const r = await fetch(`${BASE}/api/health`);
        serveurUp = r.ok;
    } catch {
        serveurUp = false;
    }
    if (!serveurUp) {
        console.warn(`⚠️  Serveur injoignable sur ${BASE} — tests fonctionnels skippés (lance 'npm start').`);
    }
});

test('GET /api/health → 200, status ok, et flags WeClever absents', async (t) => {
    if (!serveurUp) return t.skip('serveur non démarré');
    const r = await fetch(`${BASE}/api/health`);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.status, 'ok');
    assert.ok(body.features && typeof body.features === 'object');
    assert.equal('apiKeysTable' in body.features, false);
    assert.equal('externalIdMapping' in body.features, false);
    assert.equal('patientConsent' in body.features, false);
});

test('GET / → 200 HTML (serveur unifié sert l’interface)', async (t) => {
    if (!serveurUp) return t.skip('serveur non démarré');
    const r = await fetch(`${BASE}/`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') || '', /text\/html/);
});

test('Route SPA inconnue (/patients) → 200 HTML (fallback index.html)', async (t) => {
    if (!serveurUp) return t.skip('serveur non démarré');
    const r = await fetch(`${BASE}/patients`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') || '', /text\/html/);
});

test('Endpoints WeClever supprimés → 404', async (t) => {
    if (!serveurUp) return t.skip('serveur non démarré');
    const r1 = await fetch(`${BASE}/api/integrations/weclever/patients`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(r1.status, 404);
    const r2 = await fetch(`${BASE}/api/admin/api-keys`);
    assert.equal(r2.status, 404);
});

test('GET /api/me sans session → 401', async (t) => {
    if (!serveurUp) return t.skip('serveur non démarré');
    const r = await fetch(`${BASE}/api/me`);
    assert.equal(r.status, 401);
});

test('POST /api/login mauvais identifiants → 401', async (t) => {
    if (!serveurUp) return t.skip('serveur non démarré');
    const r = await fetch(`${BASE}/api/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'inexistant@mip.test', password: 'mauvais' }),
    });
    assert.equal(r.status, 401);
});

test('POST /api/login admin de test → 200 + cookie de session', async (t) => {
    if (!serveurUp) return t.skip('serveur non démarré');
    const r = await fetch(`${BASE}/api/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@mip.test', password: 'AdminTest2026!' }),
    });
    assert.equal(r.status, 200);
    const cookies = (r.headers.getSetCookie && r.headers.getSetCookie()) || [r.headers.get('set-cookie') || ''];
    assert.ok(cookies.some((c) => /token=/.test(c)), 'un cookie de session "token" doit être posé');
});
