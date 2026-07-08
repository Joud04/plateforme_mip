import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';

import { fetchCurrentUser, fetchSubscription } from './lib/api';
import Sidebar from './components/Sidebar';
import CmdK from './components/CmdK';
import { ToastProvider } from './components/primitives';

import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import AddPatient from './pages/AddPatient';
import PatientList from './pages/PatientList';
import GestionStock from './pages/GestionStock';
import ScannerImplant from './pages/ScannerImplant';
import Tracabilite from './pages/Tracabilite';
import Fabricants from './pages/Fabricants';
import AjouterDocuments from './pages/AjouterDoc';
import PatientPortal from './pages/PatientPortal';
import Profile from './pages/Profile';
import Settings from './pages/Settings';
import PatientDetail from './pages/PatientDetail';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Register from './pages/Register';
import Activate from './pages/Activate';
import AdminPanel from './pages/AdminPanel';
import AdminAbonnements from './pages/AdminAbonnements';
import Abonnement from './pages/Abonnement';
import AbonnementInscription from './pages/AbonnementInscription';
import AbonnementPaiement from './pages/AbonnementPaiement';
import Feedback from './pages/Feedback';
import Contact from './pages/Contact';
import Articles from './pages/Articles';
import ArticleDetail from './pages/ArticleDetail';
import Login from './pages/Login';
import PassportView from './pages/PassportView';
import { MentionsLegales, CGU, Confidentialite } from './pages/Legal';

function App() {
  // Init optimiste depuis localStorage 'user' (rendu rapide), puis validation via /api/me (cookie httpOnly).
  const [isAuthenticated, setIsAuthenticated] = useState(!!localStorage.getItem('user'));
  const [authChecked, setAuthChecked] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  // 💳 Statut d'abonnement : null = pas chargé, sinon objet {enabled, actif, status, plan, ...}
  const [subscription, setSubscription] = useState(null);

  // 🍪 Vérifie la session + charge l'abonnement. Appelé au mount ET après login
  //    (via le handler onLogin de la page Login) pour que la subscription soit à
  //    jour avant le premier rendu post-authentification.
  const rechargerAuth = async () => {
    const u = await fetchCurrentUser();
    if (u) {
      setIsAuthenticated(true);
      localStorage.setItem('user', JSON.stringify(u));
      const sub = await fetchSubscription();
      setSubscription(sub);
    } else {
      setIsAuthenticated(false);
      setSubscription(null);
      localStorage.removeItem('user');
      localStorage.removeItem('token');
    }
    setAuthChecked(true);
  };

  useEffect(() => {
    rechargerAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Applique le thème (light/dark) au document — par défaut clair
  useEffect(() => {
    const savedTheme = localStorage.getItem('app-theme') || 'light';
    document.documentElement.dataset.theme = savedTheme;
    const savedDensity = localStorage.getItem('app-density') || 'normal';
    document.documentElement.dataset.density = savedDensity;
  }, []);

  // Raccourci ⌘K / Ctrl+K
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen((o) => !o);
      }
      if (e.key === 'Escape') setCmdkOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 📱 Passeport implantaire (cible du QR) — route AUTONOME montée AVANT toute logique
  //    d'auth : un mobile qui scanne sans session desktop n'est PAS renvoyé vers
  //    /abonnement. PassportView gère sa propre connexion (Patient / Praticien /
  //    Laboratoire) et révèle le passeport en place. Vérif au montage (entrée directe
  //    par QR = chargement frais), suffisant pour cette landing.
  if (window.location.pathname.startsWith('/passport/view/')) {
    return (
      <ToastProvider>
        <Router>
          <Routes>
            <Route path="/passport/view/:patientId" element={<PassportView onAuthChange={rechargerAuth} />} />
            <Route path="*" element={<Navigate to="/abonnement" />} />
          </Routes>
        </Router>
      </ToastProvider>
    );
  }

  // Zone publique
  if (!isAuthenticated) {
    return (
      <ToastProvider>
        <Router>
          <Routes>
            {/* 🌍 Page d'entrée de la plateforme : catalogue d'abonnements.
                Plateforme uniquement accessible par paiement → /abonnement est la
                page racine pour tout visiteur non authentifié. */}
            <Route path="/abonnement" element={<Abonnement />} />
            <Route path="/abonnement/inscription" element={<AbonnementInscription />} />
            <Route path="/login" element={<Login onLogin={rechargerAuth} />} />
            <Route path="/register" element={<Register />} />
            <Route path="/activate" element={<Activate />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/mentions-legales" element={<MentionsLegales />} />
            <Route path="/cgu" element={<CGU />} />
            <Route path="/politique-confidentialite" element={<Confidentialite />} />
            {/* Tout ce qui n'est pas matché → on envoie sur /abonnement (et pas /login)
                car la plateforme n'est accessible que par paiement préalable.
                Les admins/Gabriel utilisent /login directement dans la barre d'URL. */}
            <Route path="*" element={<Navigate to="/abonnement" />} />
          </Routes>
        </Router>
      </ToastProvider>
    );
  }

  // Zone privée (connectée)
  const userStr = localStorage.getItem('user');
  const currentUser = userStr ? JSON.parse(userStr) : null;
  const isPatient = currentUser && currentUser.f_syspatient;

  // Patient : portail dédié
  if (isPatient) {
    return (
      <ToastProvider>
        <Router>
          <Routes>
            <Route path="/" element={<PatientPortal />} />
            <Route path="/profil" element={<Profile />} />
            <Route path="/parametres" element={<Settings />} />
            <Route path="/feedback" element={<Feedback />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/articles" element={<Articles />} />
            <Route path="/articles/:id" element={<ArticleDetail />} />
            <Route path="/mentions-legales" element={<MentionsLegales />} />
            <Route path="/cgu" element={<CGU />} />
            <Route path="/politique-confidentialite" element={<Confidentialite />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Router>
      </ToastProvider>
    );
  }

  // 💳 Blocage abonnement docteur :
  //    - Admin (pas de f_sysdoctor) → toujours OK
  //    - Subscription pas encore chargée → on attend (évite un flash redirect)
  //    - feature flag désactivé OU actif/exempt → OK
  //    - sinon → on force la page /abonnement (sauf si déjà dessus ou pages neutres)
  const estDocteur = !!currentUser?.f_sysdoctor;
  const abonnementBloquant = estDocteur
    && subscription
    && subscription.enabled
    && !subscription.actif;

  // Docteur / Admin
  return (
    <ToastProvider>
      <Router>
        <div className="app-shell" style={{ display: 'flex', minHeight: '100vh', width: '100%', background: 'var(--bg)' }}>
          {!abonnementBloquant && <Sidebar />}
          <main className="app-main" style={{ flex: 1, minWidth: 0, background: 'var(--bg)', overflowY: 'auto' }}>
            {abonnementBloquant ? (
              // 🚫 Bloqué tant que l'abonnement n'est pas actif : seules les pages neutres
              //    et la page d'abonnement sont accessibles.
              <Routes>
                <Route path="/abonnement" element={<Abonnement onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/abonnement/paiement" element={<AbonnementPaiement onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/profil" element={<Profile onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/parametres" element={<Settings onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/mentions-legales" element={<MentionsLegales />} />
                <Route path="/cgu" element={<CGU />} />
                <Route path="/politique-confidentialite" element={<Confidentialite />} />
                <Route path="*" element={<Navigate to="/abonnement" />} />
              </Routes>
            ) : (
              <Routes>
                <Route path="/" element={<Dashboard onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/patients" element={<Patients onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/ajouter-patient" element={<AddPatient onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/patients/liste" element={<PatientList onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/gestion-stock" element={<GestionStock onOpenCmdK={() => setCmdkOpen(true)} />} />
                {/* Redirection de l'ancienne route /biomateriaux → /gestion-stock (compat liens) */}
                <Route path="/biomateriaux" element={<Navigate to="/gestion-stock" replace />} />
                <Route path="/scanner-implant" element={<ScannerImplant onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/tracabilite" element={<Tracabilite onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/fabricants" element={<Fabricants onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/ajouter-documents" element={<AjouterDocuments onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/profil" element={<Profile onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/parametres" element={<Settings onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/patients/:id" element={<PatientDetail onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/admin" element={<AdminPanel onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/admin/abonnements" element={<AdminAbonnements onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/abonnement" element={<Abonnement onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/abonnement/paiement" element={<AbonnementPaiement onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/feedback" element={<Feedback onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/contact" element={<Contact onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/articles" element={<Articles onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/articles/:id" element={<ArticleDetail onOpenCmdK={() => setCmdkOpen(true)} />} />
                <Route path="/mentions-legales" element={<MentionsLegales />} />
                <Route path="/cgu" element={<CGU />} />
                <Route path="/politique-confidentialite" element={<Confidentialite />} />
                <Route path="/login" element={<Navigate to="/" />} />
                <Route path="/register" element={<Navigate to="/" />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            )}
          </main>
          {!abonnementBloquant && <CmdK open={cmdkOpen} onClose={() => setCmdkOpen(false)} />}
        </div>
      </Router>
    </ToastProvider>
  );
}

export default App;
