import React, { useState, useEffect } from 'react';
import Header from '../components/Header';
import { useNavigate } from 'react-router-dom';

export default function Settings() {
    const navigate = useNavigate();
    const [theme, setTheme] = useState(localStorage.getItem('app-theme') || 'light');
    const [emailNotifs, setEmailNotifs] = useState(true);
    const [stockAlerts, setStockAlerts] = useState(true);

    const toggleTheme = () => {
        const newTheme = theme === 'light' ? 'dark' : 'light';
        setTheme(newTheme);
        localStorage.setItem('app-theme', newTheme);
        document.body.className = newTheme + "-theme";
    };

    return (
        <div style={{ padding: '30px', animation: 'fadeIn 0.3s' }}>
            <Header title="Préférences générales" />
            
            <button className="btn-back" onClick={() => navigate(-1)}>
                <i className="fa-solid fa-arrow-left"></i> Retour
            </button>

            <div className="form-container" style={{ maxWidth: '800px', margin: '20px auto', padding: '40px' }}>
                
                <h3 style={{ borderBottom: '2px solid #e2e8f0', paddingBottom: '10px', marginBottom: '30px', color: '#06b6d4' }}>
                    <i className="fa-solid fa-desktop" style={{ marginRight: '10px' }}></i>
                    Apparence
                </h3>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '40px' }}>
                    <div>
                        <h4 style={{ margin: 0, fontSize: '16px' }}>Thème de l'application</h4>
                        <p style={{ margin: '5px 0 0 0', fontSize: '13px', color: 'var(--text-gray)' }}>
                            Actuellement : <strong>{theme === 'light' ? 'Mode Clair' : 'Mode Sombre'}</strong>
                        </p>
                    </div>
                    <button onClick={toggleTheme} className="btn-primary" style={{ width: 'auto', backgroundColor: theme === 'light' ? '#1e293b' : '#f8fafc', color: theme === 'light' ? 'white' : '#1e293b' }}>
                        <i className={`fa-solid ${theme === 'light' ? 'fa-moon' : 'fa-sun'}`} style={{ marginRight: '8px' }}></i>
                        Basculer en mode {theme === 'light' ? 'Sombre' : 'Clair'}
                    </button>
                </div>

                <h3 style={{ borderBottom: '2px solid #e2e8f0', paddingBottom: '10px', marginBottom: '30px', color: '#10b981' }}>
                    <i className="fa-solid fa-bell" style={{ marginRight: '10px' }}></i>
                    Notifications
                </h3>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '15px 0', borderBottom: '1px solid #e2e8f0' }}>
                    <div>
                        <h4 style={{ margin: 0, fontSize: '15px' }}>Alertes de Stock Critique</h4>
                        <p style={{ margin: '5px 0 0 0', fontSize: '13px', color: 'var(--text-gray)' }}>Recevoir une notification lorsque le stock d'un biomatériau passe sous la barre des 5 unités.</p>
                    </div>
                    <input 
                        type="checkbox" 
                        checked={stockAlerts} 
                        onChange={() => setStockAlerts(!stockAlerts)} 
                        style={{ transform: 'scale(1.5)', cursor: 'pointer', accentColor: '#10b981' }} 
                    />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '15px 0' }}>
                    <div>
                        <h4 style={{ margin: 0, fontSize: '15px' }}>Résumé hebdomadaire par e-mail</h4>
                        <p style={{ margin: '5px 0 0 0', fontSize: '13px', color: 'var(--text-gray)' }}>Recevoir un e-mail tous les lundis avec le résumé de vos implants posés.</p>
                    </div>
                    <input 
                        type="checkbox" 
                        checked={emailNotifs} 
                        onChange={() => setEmailNotifs(!emailNotifs)} 
                        style={{ transform: 'scale(1.5)', cursor: 'pointer', accentColor: '#10b981' }} 
                    />
                </div>

            </div>
        </div>
    );
}