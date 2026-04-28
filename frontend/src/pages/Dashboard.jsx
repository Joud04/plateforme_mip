import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header'; 

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({ patientsTotal: 0, stockCritique: 0 });
  const [chargement, setChargement] = useState(true);
  
  const [menuOuvert, setMenuOuvert] = useState(false);

  const userStr = localStorage.getItem('user');
  const currentUser = userStr ? JSON.parse(userStr) : null;
  const role = currentUser?.f_sysdoctor ? 'Praticien' : 'Administrateur';

  const handleLogout = () => {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      
      localStorage.clear(); 
      
      window.location.href = '/login'; 
    };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = localStorage.getItem('token');
        const doctorId = currentUser?.f_sysdoctor || '';
        const [resP, resS] = await Promise.all([
          fetch('http://localhost:5000/api/patients', { 
              headers: { 'f-sysdoctor': doctorId, 'Authorization': `Bearer ${token}` } // 🌟 AJOUT DU TOKEN
          }),
          fetch('http://localhost:5000/api/biomateriaux', {
              headers: { 'Authorization': `Bearer ${token}` } // 🌟 AJOUT DU TOKEN
          })
        ]);
        const pData = resP.ok ? await resP.json() : [];
        const sData = resS.ok ? await resS.json() : [];
        setStats({
          patientsTotal: pData.length,
          stockCritique: sData.filter(item => item.quantite_stock <= 5).length
        });
      } finally { setChargement(false); }
    };
    fetchData();
  }, []);

  return (
    <div style={{ animation: 'fadeIn 0.3s', position: 'relative' }}>
      
      <Header title="Accueil" />

      <div 
        onClick={() => setMenuOuvert(!menuOuvert)}
        style={{
          position: 'absolute',
          top: '20px',
          right: '60px',
          width: '45px',
          height: '45px',
          cursor: 'pointer',
          zIndex: 10,
          borderRadius: '50%'
        }}
      />

      {menuOuvert && (
        <div style={{ 
          position: 'absolute', 
          top: '80px', 
          right: '50px', 
          zIndex: 1000,
          backgroundColor: '#ffffff', 
          borderRadius: '12px', 
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
          border: '1px solid #e2e8f0', 
          minWidth: '240px',
          overflow: 'hidden'
        }}>
          
          <div style={{ padding: '16px 20px', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
            <div style={{ fontWeight: '700', color: '#0f172a', fontSize: '16px' }}>
              {currentUser?.username || 'Utilisateur'}
            </div>
            <div style={{ fontSize: '13px', color: '#64748b', marginTop: '4px', fontWeight: '500' }}>
              {role}
            </div>
          </div>

          <div style={{ padding: '8px 0' }}>
            
            <div 
              onClick={() => navigate('/profil')}
              style={{ padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#475569', transition: 'all 0.2s' }}
              onMouseOver={(e) => { e.currentTarget.style.backgroundColor = '#f1f5f9'; e.currentTarget.style.color = '#0f172a'; }}
              onMouseOut={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#475569'; }}
            >
              <i className="fa-solid fa-user" style={{ width: '24px', fontSize: '16px', color: '#94a3b8' }}></i>
              <span style={{ fontWeight: '600', fontSize: '14px' }}>Mon Profil</span>
            </div>

            <div style={{ height: '1px', backgroundColor: '#f1f5f9', margin: '4px 0' }}></div>

            <div 
              onClick={handleLogout} 
              style={{ padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: '#ef4444', transition: 'all 0.2s' }}
              onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#fef2f2'}
              onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <i className="fa-solid fa-arrow-right-from-bracket" style={{ width: '24px', fontSize: '16px' }}></i>
              <span style={{ fontWeight: '600', fontSize: '14px' }}>Déconnexion</span>
            </div>

          </div>
        </div>
      )}

      <div className="kpi-container" style={{ gridTemplateColumns: 'repeat(2, 1fr)', marginTop: '20px' }}>
        <div className="kpi-card kpi-blue">
          <div className="icon-box"><i className="fa-solid fa-user-group"></i></div>
          <div className="kpi-info">
            <h3>Total Patients</h3>
            <span>{chargement ? '...' : stats.patientsTotal}</span>
          </div>
        </div>
        <div className="kpi-card kpi-orange">
          <div className="icon-box"><i className="fa-solid fa-triangle-exclamation"></i></div>
          <div className="kpi-info">
            <h3>Stock Critique (≤ 5)</h3>
            <span>{chargement ? '...' : stats.stockCritique}</span>
          </div>
        </div>
      </div>

      <h2 className="section-title">Quick Actions</h2>
      <div className="actions-grid">
        <div className="action-card" onClick={() => navigate('/ajouter-patient')}>
          <div className="action-icon"><i className="fa-solid fa-user-plus"></i></div>
          <div className="action-text">Ajouter Patient</div>
        </div>
        <div className="action-card" onClick={() => navigate('/scanner-implant')}>
          <div className="action-icon"><i className="fa-solid fa-qrcode"></i></div>
          <div className="action-text">Scanner Implant</div>
        </div>
        <div className="action-card" onClick={() => navigate('/ajouter-documents')}>
          <div className="action-icon"><i className="fa-solid fa-file-medical"></i></div>
          <div className="action-text">Traçabilité</div>
        </div>
      </div>
    </div>
  );
}