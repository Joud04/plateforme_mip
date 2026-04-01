import { useState } from 'react';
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

import Register from './pages/Register';
import Login from './pages/Login';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);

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