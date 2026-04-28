import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';

import logoMIP from '../assets/logo.jpg'; 

export default function Login({ onLogin }) {
  const navigate = useNavigate();

  // Pour la connexion, on n'a besoin QUE de l'email et du mot de passe
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const reponse = await fetch('http://localhost:5000/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      const data = await reponse.json();

      if (reponse.ok) {
        // Stocker le token de sécurité
        localStorage.setItem('token', data.token);
        
        // Stocker les infos du profil (Le backend nous dit si c'est un docteur ou un admin ici)
        localStorage.setItem('user', JSON.stringify(data.user));
        
        // Débloque l'application et navigue vers l'accueil
        window.location.href = '/';
        onLogin();
        navigate('/'); 
      } else {
        alert(`Erreur : ${data.message}`);
      }
    } catch (erreur) {
      console.error("Erreur de connexion :", erreur);
      alert('Impossible de contacter le serveur.');
    }
  };

  const greenMain = '#10b981'; 
  const greenHover = '#059669'; 
  const greenDark = '#064e3b';

  return (
    <div style={{ display: 'flex', minHeight: '100vh', width: '100vw', margin: 0, padding: 0, fontFamily: '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif' }}>
      
      <div style={{ flex: '1', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundColor: '#ffffff' }}>
        <div style={{ maxWidth: '400px', width: '100%', padding: '40px' }}>
          
          <div style={{ marginBottom: '30px', display: 'flex', justifyContent: 'flex-start' }}>
            <img 
                src={logoMIP} 
                alt="Logo MIP" 
                style={{ height: '60px', width: 'auto', objectFit: 'contain' }} 
                onError={(e) => {
                    e.target.style.display = 'none';
                    e.target.parentElement.innerHTML = `<span style="color: ${greenMain}; font-weight: bold; font-size: 24px;">MIP</span>`;
                }}
            />
          </div>
          
          <h1 style={{ fontSize: '32px', fontWeight: 'bold', color: '#1e293b', marginBottom: '8px' }}>
            Bon retour,
          </h1>
          <p style={{ color: '#64748b', marginBottom: '32px', fontSize: '15px' }}>
            Veuillez entrer vos identifiants pour accéder à votre espace MIP.
          </p>
          
          <form onSubmit={handleSubmit}>
              <div style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>
                    Email professionnel
                  </label>
                  <input 
                      type="email" name="email" required value={formData.email} onChange={handleChange} 
                      placeholder="contact@clinique.com" 
                      style={{
                        width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', 
                        fontSize: '15px', color: '#1e293b', transition: 'border-color 0.2s', boxSizing: 'border-box',
                        outline: 'none'
                      }}
                      onFocus={(e) => e.target.style.borderColor = greenMain}
                      onBlur={(e) => e.target.style.borderColor = '#cbd5e1'}
                  />
              </div>

              <div style={{ marginBottom: '30px' }}>
                  <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>
                    Mot de passe
                  </label>
                  <input 
                      type="password" name="password" required value={formData.password} onChange={handleChange} 
                      placeholder="••••••••" 
                      style={{
                        width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', 
                        fontSize: '15px', color: '#1e293b', transition: 'border-color 0.2s', boxSizing: 'border-box',
                        outline: 'none'
                      }}
                      onFocus={(e) => e.target.style.borderColor = greenMain}
                      onBlur={(e) => e.target.style.borderColor = '#cbd5e1'}
                  />
              </div>
              
              <button type="submit" style={{
                width: '100%', padding: '14px', borderRadius: '8px', backgroundColor: greenMain, color: 'white',
                fontWeight: '600', fontSize: '16px', border: 'none', cursor: 'pointer', transition: 'background-color 0.2s, transform 0.1s',
                display: 'flex', justifyContent: 'center', alignItems: 'center'
              }}
              onMouseOver={(e) => e.target.style.backgroundColor = greenHover}
              onMouseOut={(e) => e.target.style.backgroundColor = greenMain}
              >
                  Se connecter
              </button>
          </form>

          <div style={{ marginTop: '32px', fontSize: '14px', color: '#64748b' }}>
            Pas encore de compte ? 
            <Link to="/register" style={{ color: greenMain, textDecoration: 'none', fontWeight: '600', marginLeft: '5px' }}>
              Créer un compte
            </Link>
          </div>
        </div>
      </div>

      <div style={{ 
        flex: '1', 
        background: `linear-gradient(135deg, ${greenDark} 0%, ${greenMain} 100%)`, 
        display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', 
        color: 'white', padding: '60px', textAlign: 'center' 
      }}>
        <i className="fa-solid fa-laptop-medical" style={{ fontSize: '100px', marginBottom: '40px', color: 'rgba(255,255,255,0.9)' }}></i>
        
        <h2 style={{ fontSize: '36px', fontWeight: 'bold', marginBottom: '24px', letterSpacing: '-0.5px' }}>
          La traçabilité implantaire digitalisée
        </h2>
        <p style={{ fontSize: '18px', maxWidth: '80%', lineHeight: '1.6', color: 'rgba(255,255,255,0.8)' }}>
          MIP centralise vos dossiers patients, sécurise la traçabilité de vos biomatériaux et optimise le suivi de vos implants en une seule interface intelligente.
        </p>
      </div>

    </div>
  );
}