import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import logoMIP from '../assets/logo.jpg'; 

export default function Register() {
  const navigate = useNavigate();
  
  // On ajoute les nouveaux champs avec des valeurs par défaut pour les listes déroulantes
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    role: 'docteur',
    civility: '1', // 1 = Dr, par exemple
    medical_assoc_number: '',
    f_country: '1' // 1 = France, par exemple
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const reponse = await fetch('http://localhost:5000/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });

      const data = await reponse.json();

      if (reponse.ok) {
        alert('🎉 Compte créé avec succès ! Vous pouvez maintenant vous connecter.');
        navigate('/login'); 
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
    // 1. Le conteneur principal prend exactement 100% de l'écran et on bloque le scroll global
    <div style={{ display: 'flex', height: '100vh', width: '100vw', margin: 0, padding: 0, fontFamily: '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif', overflow: 'hidden' }}>
      
      {/* 2. PARTIE GAUCHE : C'est elle qui gère le scroll avec 'overflowY: auto' */}
      <div style={{ flex: '1', height: '100vh', overflowY: 'auto', backgroundColor: '#ffffff', display: 'flex', flexDirection: 'column' }}>
        
        {/* 3. Le 'margin: auto' remplace le 'alignItems: center' pour centrer sans bloquer le scroll ! */}
        <div style={{ maxWidth: '450px', width: '100%', margin: 'auto', padding: '40px' }}>
          
          <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'flex-start' }}>
            <img src={logoMIP} alt="Logo MIP" style={{ height: '50px', width: 'auto', objectFit: 'contain' }} 
                 onError={(e) => { e.target.style.display = 'none'; e.target.parentElement.innerHTML = `<span style="color: ${greenMain}; font-weight: bold; font-size: 24px;">MIP</span>`; }} />
          </div>
          
          <h1 style={{ fontSize: '28px', fontWeight: 'bold', color: '#1e293b', marginBottom: '8px' }}>Création de compte</h1>
          <p style={{ color: '#64748b', marginBottom: '24px', fontSize: '15px' }}>Rejoignez MIP pour gérer votre traçabilité implantaire.</p>

          <form onSubmit={handleSubmit}>
              
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Type de compte</label>
                <select name="role" value={formData.role} onChange={handleChange} 
                  style={{ width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', color: '#1e293b', backgroundColor: '#f8fafc', outline: 'none', cursor: 'pointer' }}>
                  <option value="docteur">Praticien / Docteur</option>
                  <option value="admin">Administrateur</option>
                </select>
              </div>

              {formData.role === 'docteur' && (
                <div style={{ backgroundColor: '#f1f5f9', padding: '20px', borderRadius: '8px', marginBottom: '20px', border: '1px solid #e2e8f0' }}>
                  <p style={{ margin: '0 0 15px 0', fontSize: '13px', fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase' }}>Informations Médicales</p>
                  
                  <div style={{ display: 'flex', gap: '15px', marginBottom: '15px' }}>
                    <div style={{ flex: '1' }}>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Civilité</label>
                      <select name="civility" value={formData.civility} onChange={handleChange} style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none' }}>
                        <option value="1">Dr.</option>
                        <option value="2">Pr.</option>
                        <option value="3">M.</option>
                        <option value="4">Mme</option>
                      </select>
                    </div>
                    <div style={{ flex: '2' }}>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>N° d'Ordre / RPPS</label>
                      <input type="text" name="medical_assoc_number" required value={formData.medical_assoc_number} onChange={handleChange} placeholder="Ex: 10012345678" style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', boxSizing: 'border-box', outline: 'none' }} />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Pays d'exercice</label>
                    <select name="f_country" value={formData.f_country} onChange={handleChange} style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none' }}>
                      <option value="1">France</option>
                      <option value="2">Belgique</option>
                      <option value="3">Suisse</option>
                      <option value="4">Canada</option>
                    </select>
                  </div>
                </div>
              )}

              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Nom complet (ou d'utilisateur)</label>
                <input type="text" name="username" required value={formData.username} onChange={handleChange} placeholder="Ex: Jean Dupont" style={{ width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', boxSizing: 'border-box', outline: 'none' }} />
              </div>

              <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Email professionnel</label>
                <input type="email" name="email" required value={formData.email} onChange={handleChange} placeholder="contact@clinique.com" style={{ width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', boxSizing: 'border-box', outline: 'none' }} />
              </div>

              <div style={{ marginBottom: '25px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Mot de passe</label>
                <input type="password" name="password" required value={formData.password} onChange={handleChange} placeholder="••••••••" style={{ width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', boxSizing: 'border-box', outline: 'none' }} />
              </div>
              
              <button type="submit" style={{ width: '100%', padding: '14px', borderRadius: '8px', backgroundColor: greenMain, color: 'white', fontWeight: '600', fontSize: '16px', border: 'none', cursor: 'pointer', transition: 'background-color 0.2s' }}>
                Créer le compte
              </button>
          </form>

          <div style={{ marginTop: '20px', fontSize: '14px', color: '#64748b', textAlign: 'center' }}>
            Déjà un compte ? <Link to="/login" style={{ color: greenMain, textDecoration: 'none', fontWeight: '600' }}>Se connecter</Link>
          </div>
        </div>
      </div>

      {/* PARTIE DROITE : Fixe et non scrollable */}
      <div style={{ flex: '1', height: '100vh', background: `linear-gradient(135deg, ${greenDark} 0%, ${greenMain} 100%)`, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: 'white', padding: '60px', textAlign: 'center' }}>
        <i className="fa-solid fa-laptop-medical" style={{ fontSize: '100px', marginBottom: '40px', color: 'rgba(255,255,255,0.9)' }}></i>
        <h2 style={{ fontSize: '36px', fontWeight: 'bold', marginBottom: '24px', letterSpacing: '-0.5px' }}>La traçabilité implantaire digitalisée</h2>
        <p style={{ fontSize: '18px', maxWidth: '80%', lineHeight: '1.6', color: 'rgba(255,255,255,0.8)' }}>MIP centralise vos dossiers patients, sécurise la traçabilité de vos biomatériaux et optimise le suivi de vos implants en une seule interface intelligente.</p>
      </div>
    </div>
  );
}