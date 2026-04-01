import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header'; // On utilise ton Header tel quel

export default function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({ patientsTotal: 0, stockCritique: 0 });
  const [chargement, setChargement] = useState(true);
  
  // Logique de déconnexion UNIQUE à l'accueil
  const [menuOuvert, setMenuOuvert] = useState(false);

  const userStr = localStorage.getItem('user');
  const currentUser = userStr ? JSON.parse(userStr) : null;
  const role = currentUser?.f_sysdoctor ? 'Praticien' : 'Administrateur';

  const handleLogout = () => {
    localStorage.removeItem('user');
    window.location.href = '/login';
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const doctorId = currentUser?.f_sysdoctor || '';
        const [resP, resS] = await Promise.all([
          fetch('http://localhost:5000/api/patients', { headers: { 'f-sysdoctor': doctorId } }),
          fetch('http://localhost:5000/api/biomateriaux')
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
      
      {/* 1. On affiche TON Header sans rien changer dedans */}
      <Header title="Accueil" />

      {/* 2. On place une zone invisible par-dessus la photo de profil pour détecter le clic */}
      <div 
        onClick={() => setMenuOuvert(!menuOuvert)}
        style={{
          position: 'absolute',
          top: '20px', // Ajuste selon la hauteur de ton header
          right: '60px', // Ajuste pour tomber pile sur la bulle verte
          width: '45px',
          height: '45px',
          cursor: 'pointer',
          zIndex: 10,
          borderRadius: '50%'
        }}
      />

      {/* 3. Le Menu de déconnexion (Apparaît sous la bulle) */}
      {menuOuvert && (
        <div className="dropdown-menu" style={{ 
          position: 'absolute', 
          top: '75px', 
          right: '50px', 
          zIndex: 1000,
          display: 'block' 
        }}>
          <div className="dropdown-header">
            <div style={{ fontWeight: 'bold' }}>{currentUser?.username}</div>
            <div style={{ fontSize: '12px', color: '#64748b' }}>{role}</div>
          </div>
          <div className="dropdown-item" style={{ cursor: 'pointer' }}>
            <i className="fa-solid fa-user" style={{ marginRight: '10px' }}></i> Profil
          </div>
          <div className="dropdown-item danger" onClick={handleLogout} style={{ cursor: 'pointer' }}>
            <i className="fa-solid fa-arrow-right-from-bracket" style={{ marginRight: '10px' }}></i> Déconnexion
          </div>
        </div>
      )}

      {/* KPI : Tes 2 colonnes */}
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