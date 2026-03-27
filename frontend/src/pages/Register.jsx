import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';

const Logo = () => (
  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
    <div style={{
      width: '60px', height: '60px', borderRadius: '50%', backgroundColor: '#3498db',
      display: 'flex', justifyContent: 'center', alignItems: 'center',
      color: 'white', fontWeight: 'bold', fontSize: '24px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
    }}>
      MIP
    </div>
  </div>
);

function Register() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    username: '',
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
      // Appel au backend 
      const reponse = await fetch('http://localhost:5000/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });

      const data = await reponse.json();

      if (reponse.ok) {
        alert('Compte créé avec succès ! Vous pouvez maintenant vous connecter.');
        navigate('/login'); 
      } else {
        alert(`Erreur : ${data.message}`);
      }
    } catch (erreur) {
      console.error("Erreur de connexion :", erreur);
      alert('Impossible de contacter le serveur.');
    }
  };

  return (
    <div style={{
      display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh',
      backgroundColor: '#f8fafc', fontFamily: '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif'
    }}>
      <div style={{
        maxWidth: '400px', width: '100%', padding: '40px', borderRadius: '12px',
        boxShadow: '0 8px 16px rgba(0,0,0,0.05)', backgroundColor: 'white', border: '1px solid #e2e8f0'
      }}>
        <Logo />
        <h1 style={{
          textAlign: 'center', fontSize: '28px', fontWeight: 'bold', color: '#1e293b',
          marginBottom: '30px', textTransform: 'uppercase', letterSpacing: '1px'
        }}>
          Création de compte
        </h1>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', color: '#64748b', marginBottom: '8px' }}>Nom d'utilisateur</label>
            <input type="text" name="username" required value={formData.username} onChange={handleChange} placeholder="Ex: Dr. Dupont" 
              style={{ width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', boxSizing: 'border-box' }} />
          </div>

          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', color: '#64748b', marginBottom: '8px' }}>Email professionnel</label>
            <input type="email" name="email" required value={formData.email} onChange={handleChange} placeholder="contact@clinique.com" 
              style={{ width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', boxSizing: 'border-box' }} />
          </div>

          <div style={{ marginBottom: '30px' }}>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '500', color: '#64748b', marginBottom: '8px' }}>Mot de passe</label>
            <input type="password" name="password" required value={formData.password} onChange={handleChange} placeholder="••••••••" 
              style={{ width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', boxSizing: 'border-box' }} />
          </div>
          
          <button type="submit" style={{
            width: '100%', padding: '12px', borderRadius: '8px', backgroundColor: '#3498db', color: 'white',
            fontWeight: 'bold', fontSize: '16px', border: 'none', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center'
          }}>
            <i className="fa-solid fa-user-plus" style={{ marginRight: '8px' }}></i> Créer le compte
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '25px', fontSize: '14px', color: '#64748b' }}>
          Vous avez déjà un compte ? <Link to="/login" style={{ color: '#3498db', textDecoration: 'none', fontWeight: 'bold', marginLeft: '5px' }}>Se connecter</Link>
        </div>
      </div>
    </div>
  );
}

export default Register;