import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';

import { fetchCurrentUser } from './lib/api';
import Sidebar from './components/Sidebar';
import CmdK from './components/CmdK';
import { ToastProvider } from './components/primitives';

import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import AddPatient from './pages/AddPatient';
import PatientList from './pages/PatientList';
import Biomateriaux from './pages/Biomateriaux';
import ScannerImplant from './pages/ScannerImplant';
import Tracabilite from './pages/Tracabilite';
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
import Feedback from './pages/Feedback';
import Articles from './pages/Articles';
import ArticleDetail from './pages/ArticleDetail';
import Login from './pages/Login';
import { MentionsLegales, CGU, Confidentialite } from './pages/Legal';

function App() {
  // Init optimiste depuis localStorage 'user' (rendu rapide), puis validation via /api/me (cookie httpOnly).
  const [isAuthenticated, setIsAuthenticated] = useState(!!localStorage.getItem('user'));
  const [authChecked, setAuthChecked] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);

  // 🍪 Vérifie que la session cookie est encore valide auprès du backend.
  //    Si elle ne l'est plus, on nettoie le localStorage et on bascule sur la page de login.
  useEffect(() => {
    fetchCurrentUser().then((u) => {
      if (u) {
        setIsAuthenticated(true);
        localStorage.setItem('user', JSON.stringify(u));
      } else {
        setIsAuthenticated(false);
        localStorage.removeItem('user');
        localStorage.removeItem('token');
      }
      setAuthChecked(true);
    });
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

  // Zone publique
  if (!isAuthenticated) {
    return (
      <ToastProvider>
        <Router>
          <Routes>
            <Route path="/login" element={<Login onLogin={() => setIsAuthenticated(true)} />} />
            <Route path="/register" element={<Register />} />
            <Route path="/activate" element={<Activate />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/mentions-legales" element={<MentionsLegales />} />
            <Route path="/cgu" element={<CGU />} />
            <Route path="/politique-confidentialite" element={<Confidentialite />} />
            <Route path="*" element={<Navigate to="/login" />} />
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

  // Docteur / Admin
  return (
    <ToastProvider>
      <Router>
        <div style={{ display: 'flex', minHeight: '100vh', width: '100%', background: 'var(--bg)' }}>
          <Sidebar />
          <main style={{ flex: 1, minWidth: 0, background: 'var(--bg)', overflowY: 'auto' }}>
            <Routes>
              <Route path="/" element={<Dashboard onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/patients" element={<Patients onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/ajouter-patient" element={<AddPatient onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/patients/liste" element={<PatientList onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/biomateriaux" element={<Biomateriaux onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/scanner-implant" element={<ScannerImplant onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/tracabilite" element={<Tracabilite onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/ajouter-documents" element={<AjouterDocuments onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/profil" element={<Profile onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/parametres" element={<Settings onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/patients/:id" element={<PatientDetail onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/admin" element={<AdminPanel onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/feedback" element={<Feedback onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/articles" element={<Articles onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/articles/:id" element={<ArticleDetail onOpenCmdK={() => setCmdkOpen(true)} />} />
              <Route path="/mentions-legales" element={<MentionsLegales />} />
              <Route path="/cgu" element={<CGU />} />
              <Route path="/politique-confidentialite" element={<Confidentialite />} />
              <Route path="/login" element={<Navigate to="/" />} />
              <Route path="/register" element={<Navigate to="/" />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </main>
          <CmdK open={cmdkOpen} onClose={() => setCmdkOpen(false)} />
        </div>
      </Router>
    </ToastProvider>
  );
}

export default App;
