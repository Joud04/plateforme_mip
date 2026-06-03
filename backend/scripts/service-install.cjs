// 🪟 Installe la plateforme MIP comme SERVICE WINDOWS.
//    → démarre automatiquement au boot, tourne en arrière-plan, redémarre si crash.
//    Aucune fenêtre de terminal à laisser ouverte.
//
//    ⚠️ À lancer dans un terminal OUVERT EN ADMINISTRATEUR :
//        cd backend
//        npm run service:install
//
//    Pré-requis : avoir buildé le frontend au moins une fois (cd frontend && npm run build)
//    pour que le serveur unifié serve l'interface sur http://localhost:5000.

const path = require('path');
const fs = require('fs');
const { Service } = require('node-windows');

const racineBackend = path.join(__dirname, '..');
const scriptServeur = path.join(racineBackend, 'server.js');

// Garde-fou : prévenir si le frontend n'a pas encore été buildé.
const distFront = path.join(racineBackend, '..', 'frontend', 'dist');
if (!fs.existsSync(distFront)) {
    console.warn("⚠️  frontend/dist introuvable : l'interface ne sera pas servie tant que tu n'auras pas fait `cd frontend && npm run build`. Le service démarrera quand même l'API.");
}

const svc = new Service({
    name: 'MIP - My Implant Passport',
    description: "Plateforme MIP — serveur unifié (API + interface) sur le port 5000.",
    script: scriptServeur,
    workingDirectory: racineBackend,
    // Redémarrages automatiques en cas de crash (valeurs par défaut node-windows raisonnables).
    wait: 2,
    grow: 0.5,
    maxRestarts: 10,
    // NODE_ENV est laissé sur la valeur du fichier .env (development en local) :
    //    en HTTP local, les cookies de session ne doivent PAS être `secure`.
});

svc.on('install', () => {
    console.log("✅ Service installé. Démarrage…");
    svc.start();
});
svc.on('start', () => {
    console.log("🚀 Service 'MIP - My Implant Passport' démarré. Plateforme sur http://localhost:5000");
    console.log("   Géré dans : services.msc (nom : « MIP - My Implant Passport »).");
});
svc.on('alreadyinstalled', () => {
    console.log("ℹ️  Le service est déjà installé. Pour réinstaller : npm run service:uninstall puis service:install.");
});
svc.on('error', (e) => {
    console.error("❌ Erreur service :", e);
});

console.log("Installation du service Windows MIP… (nécessite des droits administrateur)");
svc.install();
