import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export default function Header({ title }) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [user, setUser] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login'; 
  };

  const initial = user && user.username ? user.username.charAt(0).toUpperCase() : 'U';

  return (
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px 30px', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
      <h1 style={{ margin: 0, fontSize: '24px', color: '#1e293b' }}>{title || 'Accueil'}</h1>

      <div style={{ display: 'flex', alignItems: 'center', gap: '20px', position: 'relative' }}>
        
        <i className="fa-regular fa-bell" style={{ fontSize: '20px', color: '#64748b', cursor: 'pointer' }}></i>

        <div style={{ position: 'relative' }}>
          
          <div 
            style={{ width: '40px', height: '40px', borderRadius: '50%', backgroundColor: '#10b981', color: 'white', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', fontWeight: 'bold', fontSize: '18px', transition: 'box-shadow 0.2s', boxShadow: profileOpen ? '0 0 0 3px rgba(16, 185, 129, 0.3)' : 'none' }}
            onClick={() => { setProfileOpen(!profileOpen); setSettingsOpen(false); }}
          >
            {initial}
          </div>

          {profileOpen && (
            <div style={{ position: 'absolute', top: '55px', right: '0', width: '220px', backgroundColor: 'white', borderRadius: '8px', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)', border: '1px solid #e2e8f0', zIndex: 1000, overflow: 'hidden' }}>
              
              <div style={{ padding: '15px', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
                <p style={{ margin: 0, fontWeight: 'bold', color: '#1e293b', fontSize: '14px' }}>
                  {user ? user.username : 'Utilisateur'}
                </p>
                <p style={{ margin: 0, color: '#64748b', fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {user ? user.email : 'email@inconnu.com'}
                </p>
              </div>
              
              <div 
                style={{ padding: '12px 15px', cursor: 'pointer', fontSize: '14px', color: '#475569', display: 'flex', alignItems: 'center', transition: 'background-color 0.2s' }}
                onClick={() => { navigate('/profil'); setProfileOpen(false); }}
                onMouseOver={(e) => e.target.style.backgroundColor = '#f1f5f9'}
                onMouseOut={(e) => e.target.style.backgroundColor = 'transparent'}
              >
                <i className="fa-regular fa-id-badge" style={{ width: '20px', marginRight: '8px' }}></i> 
                Mon Profil
              </div>
              
              <div 
                style={{ padding: '12px 15px', cursor: 'pointer', fontSize: '14px', color: '#ef4444', borderTop: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', transition: 'background-color 0.2s' }}
                onClick={handleLogout}
                onMouseOver={(e) => e.target.style.backgroundColor = '#fef2f2'}
                onMouseOut={(e) => e.target.style.backgroundColor = 'transparent'}
              >
                <i className="fa-solid fa-arrow-right-from-bracket" style={{ width: '20px', marginRight: '8px' }}></i> 
                Se déconnecter
              </div>
            </div>
          )}
        </div>

        <div style={{ position: 'relative' }}>
          
          <i 
            className="fa-solid fa-gear" 
            style={{ fontSize: '20px', color: '#64748b', cursor: 'pointer', transform: settingsOpen ? 'rotate(45deg)' : 'none', transition: 'transform 0.3s' }}
            onClick={() => { setSettingsOpen(!settingsOpen); setProfileOpen(false); }}
          ></i>

          {settingsOpen && (
            <div style={{ position: 'absolute', top: '45px', right: '0', width: '220px', backgroundColor: 'white', borderRadius: '8px', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)', border: '1px solid #e2e8f0', zIndex: 1000, overflow: 'hidden' }}>
              
              <div 
                style={{ padding: '12px 15px', cursor: 'pointer', fontSize: '14px', color: '#475569', display: 'flex', alignItems: 'center', transition: 'background-color 0.2s' }}
                onClick={() => { navigate('/parametres'); setSettingsOpen(false); }}
                onMouseOver={(e) => e.target.style.backgroundColor = '#f1f5f9'}
                onMouseOut={(e) => e.target.style.backgroundColor = 'transparent'}
              >
                <i className="fa-solid fa-sliders" style={{ width: '20px', marginRight: '8px' }}></i> 
                Préférences générales
              </div>
              
              <div 
                style={{ padding: '12px 15px', cursor: 'pointer', fontSize: '14px', color: '#475569', display: 'flex', alignItems: 'center', transition: 'background-color 0.2s' }}
                onClick={() => { navigate('/utilisateurs'); setSettingsOpen(false); }}
                onMouseOver={(e) => e.target.style.backgroundColor = '#f1f5f9'}
                onMouseOut={(e) => e.target.style.backgroundColor = 'transparent'}
              >
                <i className="fa-solid fa-users-gear" style={{ width: '20px', marginRight: '8px' }}></i> 
                Gestion des utilisateurs
              </div>

            </div>
          )}
        </div>

      </div>
    </header>
  );
}