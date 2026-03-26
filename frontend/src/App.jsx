import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import AddPatient from './pages/AddPatient'; 
import AddImplant from './pages/AddImplant';
import PatientList from './pages/PatientList';

function App() {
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
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;