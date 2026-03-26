import { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';

import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import AddPatient from './pages/AddPatient'; 
import AddImplant from './pages/AddImplant';
import PatientList from './pages/PatientList';
import Register from './pages/Register';
import Login from './pages/Login'; 

function App() {
  // Cette variable va déterminer si on a le droit d'entrer ou non.
  // Plus tard, elle vérifiera si le token du backend est présent.
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  //ZONE PUBLIQUE (Non connecté)
  if (!isAuthenticated) {
    return (
      <Router>
        <Routes>
          /* Si l'utilisateur essaie d'aller n'importe où, on le force sur Register (ou Login plus tard) */
          <Route path="*" element={<Navigate to="/register" />} />
          <Route path="/register" element={<Register />} />
          {<Route path="/login" element={<Login onLogin={() => setIsAuthenticated(true)} />} />}
        </Routes>
      </Router>
    );
  }

  //ZONE PRIVÉE (Connecté)
  return (
    <Router>
      <div style={{ display: 'flex', height: '100vh', width: '100vw', backgroundColor: '#F3F5F7' }}>
        <Sidebar />
        <main className="main-content">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/patients" element={<Patients />} />
            <Route path="/ajouter-patient" element={<AddPatient />} /> 
            <Route path="/ajouter-implant" element={<AddImplant />} />
            <Route path="/patients/liste" element={<PatientList />} />
            <Route path="/biomateriaux" element={<h2 style={{ marginTop: '20px' }}>Biomatériaux</h2>} />
            <Route path="/tracabilite" element={<h2 style={{ marginTop: '20px' }}>Traçabilité</h2>} />
            
            {/* Si un utilisateur connecté essaie d'aller sur register, on le renvoie à l'accueil */}
            <Route path="/register" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;