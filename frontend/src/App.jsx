import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';

import Sidebar from './components/Sidebar';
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

import Register from './pages/Register';
import Login from './pages/Login';

function App() {
  //On vérifie si l'utilisateur est déjà connecté au lieu de mettre false par défaut
  const [isAuthenticated, setIsAuthenticated] = useState(!!localStorage.getItem('token'));

  // Zone publique
  if (!isAuthenticated) {
    return (
      <Router>
        <Routes>
          <Route path="/login" element={<Login onLogin={() => setIsAuthenticated(true)} />} />
          <Route path="/register" element={<Register />} />
          {/* Si l'utilisateur essaie d'aller n'importe où ailleurs, on le force sur /login */}
          <Route path="*" element={<Navigate to="/login" />} />
        </Routes>
      </Router>
    );
  }

  // Zone privée (connectée)
  const userStr = localStorage.getItem('user');
  const currentUser = userStr ? JSON.parse(userStr) : null;
  const isPatient = currentUser && currentUser.f_syspatient; // On détecte si c'est un patient
  useEffect(() => {
    const savedTheme = localStorage.getItem('app-theme') || 'light';
    document.body.className = savedTheme + "-theme";
  }, []);

  // Route spécifique pour un patient
  if (isPatient) {
    return (
      <Router>
        <Routes>
          {/* Le patient n'a accès qu'à son portail. S'il tente une autre URL, il revient à la racine */}
          <Route path="/" element={<PatientPortal />} />
          <Route path="/profil" element={<Profile />} />
          <Route path="/parametres" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Router>
    );
  }

  // Route pour les docteurs et admins
  return (
    <Router>
      <div style={{ display: 'flex', height: '100vh', width: '100vw', backgroundColor: '#F3F5F7' }}>
        <Sidebar />
        <main className="main-content" style={{ flexGrow: 1, overflowY: 'auto' }}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/patients" element={<Patients />} />
            <Route path="/ajouter-patient" element={<AddPatient />} /> 
            <Route path="/patients/liste" element={<PatientList />} />
            <Route path="/biomateriaux" element={<Biomateriaux />} />
            <Route path="/scanner-implant" element={<ScannerImplant />} />
            <Route path="/tracabilite" element={<Tracabilite />} />
            <Route path="/ajouter-documents" element={<AjouterDocuments />} />
            <Route path="/profil" element={<Profile />} />
            <Route path="/parametres" element={<Settings />} />
            <Route path="/patients/:id" element={<PatientDetail />} />
            <Route path="/login" element={<Navigate to="/" />} />
            <Route path="/register" element={<Navigate to="/" />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;