import Header from '../components/Header';
import { useNavigate } from 'react-router-dom'; 

export default function Dashboard() {
    const navigate = useNavigate();

  return (
    <div style={{ animation: 'fadeIn 0.3s' }}>
      <Header title="Accueil" />
      
      <div className="kpi-container">
          <div className="kpi-card kpi-blue">
              <div className="icon-box"><i className="fa-solid fa-users"></i></div>
              <div className="kpi-info">
                  <h3>Patients du jour</h3>
                  <span>5</span>
              </div>
          </div>
          <div className="kpi-card kpi-orange">
              <div className="icon-box"><i className="fa-solid fa-triangle-exclamation"></i></div>
              <div className="kpi-info">
                  <h3>Stock critique</h3>
                  <span>2</span>
              </div>
          </div>
          <div className="kpi-card kpi-yellow">
              <div className="icon-box"><i className="fa-solid fa-circle-info"></i></div>
              <div className="kpi-info">
                  <h3>Nouveautés</h3>
                  <span>0</span>
              </div>
          </div>
      </div>

      <h2 className="section-title">Quick Actions</h2>
      <div className="actions-grid">
          <div className="action-card" onClick={() => {navigate('/ajouter-patient')}}>
              <div className="action-icon"><i className="fa-solid fa-user-plus"></i></div>
              <div className="action-text">Ajouter Patient</div>
          </div>
            <div className="action-card" onClick={() => navigate('/scanner-implant')}>
            <div className="action-icon">
                <i className="fa-solid fa-qrcode"></i> 
            </div>
            <p>Scanner Implant</p>
            </div>
          <div className="action-card" onClick={() => navigate('/ajouter-documents')}>
              <div className="action-icon"><i className="fa-solid fa-tooth"></i></div>
              <div className="action-text">Traçabilité</div>
          </div>
      </div>
    </div>
  );
}