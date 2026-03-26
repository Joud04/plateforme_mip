import Header from '../components/Header';
import { useNavigate } from 'react-router-dom'; 

export default function Patients() {
  const navigate = useNavigate();

  return (
    <div style={{ animation: 'fadeIn 0.3s' }}>
      <Header title="Gestion des Patients" />
      
      <div className="actions-grid">
          <div className="action-card" onClick={() => navigate('/patients/liste')}>
              <div className="action-icon"><i className="fa-solid fa-users-gear"></i></div>
              <div className="action-text">Gestion</div>
          </div>
          
          <div className="action-card" onClick={() => navigate('/ajouter-patient')}>
              <div className="action-icon"><i className="fa-solid fa-user-plus"></i></div>
              <div className="action-text">Ajouter Patient</div>
          </div>
          
          <div className="action-card" onClick={() => navigate('/ajouter-implant')}>
              <div className="action-icon"><i className="fa-solid fa-tooth"></i></div>
              <div className="action-text">Ajouter Implant</div>
          </div>
      </div>
    </div>
  );
}