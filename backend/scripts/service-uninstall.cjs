// 🪟 Désinstalle le service Windows de la plateforme MIP.
//    ⚠️ À lancer dans un terminal OUVERT EN ADMINISTRATEUR :
//        cd backend
//        npm run service:uninstall

const path = require('path');
const { Service } = require('node-windows');

const svc = new Service({
    name: 'MIP - My Implant Passport',
    script: path.join(__dirname, '..', 'server.js'),
});

svc.on('uninstall', () => {
    console.log("✅ Service désinstallé.");
    console.log("   Encore présent ?", svc.exists ? "oui" : "non");
});
svc.on('error', (e) => {
    console.error("❌ Erreur service :", e);
});

console.log("Désinstallation du service Windows MIP… (nécessite des droits administrateur)");
svc.uninstall();
