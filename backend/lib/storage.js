// 📦 Stockage des documents patients — disque local (dev/Docker) OU objet S3/R2 (prod durable).
//
//    🛡️ Problème résolu : sur Render (et tout PaaS à disque éphémère), `backend/uploads/`
//    est EFFACÉ à chaque redéploiement/redémarrage. La ligne BDD survit, le fichier disparaît
//    → les documents patients deviennent impossibles à ouvrir (404). On réplique donc chaque
//    document sur un bucket S3/R2 durable et on le sert depuis là.
//
//    Activation (sinon comportement disque local inchangé) : définir
//      S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
//      (+ S3_ENDPOINT pour Cloudflare R2 / MinIO, ex : https://<accountid>.r2.cloudflarestorage.com)
//      (+ S3_REGION, défaut 'auto' — R2 ; mettre la région AWS si S3 AWS)
//
//    Convention : la BDD stocke toujours `/uploads/<filename>`. La clé S3 = `<filename>` (sans
//    préfixe). Aucun changement BDD ni frontend requis.
import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

const S3_BUCKET = process.env.S3_BUCKET || '';

// ✅ Activé uniquement si les 3 variables essentielles sont présentes.
export const storageS3Enabled = !!(
    S3_BUCKET &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY
);

// Client S3 chargé paresseusement (import dynamique) : un déploiement 100 % disque local
// n'a pas besoin d'installer le SDK AWS.
let _client = null;
let _cmds = null;
async function s3() {
    if (_client) return { client: _client, ..._cmds };
    const mod = await import('@aws-sdk/client-s3');
    _cmds = {
        PutObjectCommand: mod.PutObjectCommand,
        GetObjectCommand: mod.GetObjectCommand,
        DeleteObjectCommand: mod.DeleteObjectCommand,
    };
    _client = new mod.S3Client({
        region: process.env.S3_REGION || 'auto',           // R2 : 'auto'
        endpoint: process.env.S3_ENDPOINT || undefined,    // R2/MinIO ; vide = AWS S3
        forcePathStyle: (process.env.S3_FORCE_PATH_STYLE || 'true') === 'true',
        credentials: {
            accessKeyId: process.env.S3_ACCESS_KEY_ID,
            secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
        },
    });
    return { client: _client, ..._cmds };
}

const CONTENT_TYPES = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
};

// Type MIME à partir de l'extension du fichier (whitelist upload : pdf/png/jpg/jpeg).
export function contentTypePour(filename) {
    return CONTENT_TYPES[path.extname(filename).toLowerCase()] || 'application/octet-stream';
}

// Réplique un fichier fraîchement écrit sur le disque local vers S3/R2.
// À appeler juste après multer. Lève en cas d'échec (l'appelant décide de bloquer l'upload).
export async function repliquerVersS3(filename) {
    if (!storageS3Enabled) return false;
    const { client, PutObjectCommand } = await s3();
    const body = await fs.promises.readFile(path.join(UPLOADS_DIR, filename));
    await client.send(new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: filename,
        Body: body,
        ContentType: contentTypePour(filename),
    }));
    return true;
}

// Renvoie un flux lisible + métadonnées pour servir le document depuis S3/R2.
export async function fluxDepuisS3(filename) {
    const { client, GetObjectCommand } = await s3();
    const out = await client.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: filename }));
    return {
        stream: out.Body,
        contentType: out.ContentType || contentTypePour(filename),
        contentLength: out.ContentLength,
    };
}

// Supprime l'objet S3/R2 (best effort — le disque local est géré séparément par l'appelant).
export async function supprimerDeS3(filename) {
    if (!storageS3Enabled) return;
    const { client, DeleteObjectCommand } = await s3();
    await client.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: filename }));
}

// Garantit une copie LOCALE du fichier (nécessaire pour l'OCR, qui lit un chemin disque).
// Sur disque éphémère effacé, re-télécharge depuis S3/R2. Renvoie le chemin local, ou
// null si le fichier est introuvable partout.
export async function garantirFichierLocal(filename) {
    const local = path.join(UPLOADS_DIR, filename);
    if (fs.existsSync(local)) return local;
    if (!storageS3Enabled) return null;
    try {
        const { stream } = await fluxDepuisS3(filename);
        await pipeline(stream, fs.createWriteStream(local));
        return local;
    } catch {
        return null;
    }
}
