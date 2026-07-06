// 🧪 Tests de l'adaptateur de stockage documents (disque vs S3/R2).
//    On teste la sélection de backend et les helpers purs. Le chemin S3 réel exige
//    des identifiants R2/S3 (vérifié en staging) — ici on couvre le fallback disque.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Import après s'être assuré qu'aucune variable S3 n'est définie → backend disque.
delete process.env.S3_BUCKET;
delete process.env.S3_ACCESS_KEY_ID;
delete process.env.S3_SECRET_ACCESS_KEY;

const storage = await import('../lib/storage.js');

test('storageS3Enabled est false sans variables S3 → fallback disque local', () => {
    assert.equal(storage.storageS3Enabled, false);
});

test('contentTypePour mappe les extensions autorisées (insensible à la casse)', () => {
    assert.equal(storage.contentTypePour('doc.pdf'), 'application/pdf');
    assert.equal(storage.contentTypePour('IMG.PNG'), 'image/png');
    assert.equal(storage.contentTypePour('photo.JPG'), 'image/jpeg');
    assert.equal(storage.contentTypePour('scan.jpeg'), 'image/jpeg');
    assert.equal(storage.contentTypePour('inconnu.bin'), 'application/octet-stream');
});

test('repliquerVersS3 est un no-op (false) quand S3 est désactivé', async () => {
    const r = await storage.repliquerVersS3('nexiste-pas.pdf');
    assert.equal(r, false);
});

test('supprimerDeS3 ne lève pas quand S3 est désactivé', async () => {
    await storage.supprimerDeS3('nexiste-pas.pdf'); // ne doit pas throw
});

test('garantirFichierLocal renvoie null pour un fichier absent (disque, sans S3)', async () => {
    const p = await storage.garantirFichierLocal('fichier-inexistant-xyz.pdf');
    assert.equal(p, null);
});
