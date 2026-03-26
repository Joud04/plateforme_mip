import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';

export default function Login({ onLogin }) {
  const navigate = useNavigate();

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
      // On enverra les données à la route /api/login du backend (qu'on va créer juste après)
      const reponse = await fetch('http://localhost:5000/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });

      const data = await reponse.json();

      if (reponse.ok) {
        // On stocke le token dans le navigateur
        localStorage.setItem('token', data.token);
        
        //On déclenche la fonction qui débloque App.jsx
        onLogin();
        
        //On redirige vers le Dashboard
        navigate('/'); 
      } else {
        alert(`Erreur : ${data.message}`);
      }
    } catch (erreur) {
      console.error("Erreur de connexion :", erreur);
      alert('Impossible de contacter le serveur.');
    }
  };

  return (
    <div style={{ animation: 'fadeIn 0.3s', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F5F7' }}>
      
      <div className="form-container" style={{ maxWidth: '400px', width: '100%', padding: '40px', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)', backgroundColor: 'white' }}>
        <h2 style={{ textAlign: 'center', marginBottom: '30px', color: '#2C3E50' }}>Connexion MIP</h2>
        
        <form onSubmit={handleSubmit}>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                
                <div className="form-group">
                    <label>Email professionnel</label>
                    <input 
                        type="email" 
                        className="form-input" 
                        name="email" 
                        required
                        value={formData.email} 
                        onChange={handleChange} 
                        placeholder="contact@clinique.com" 
                    />
                </div>

                <div className="form-group">
                    <label>Mot de passe</label>
                    <input 
                        type="password" 
                        className="form-input" 
                        name="password" 
                        required
                        value={formData.password} 
                        onChange={handleChange} 
                        placeholder="••••••••" 
                    />
                </div>
            </div>
            
            <button type="submit" className="btn-primary" style={{ width: '100%', marginTop: '20px', padding: '12px' }}>
                <i className="fa-solid fa-right-to-bracket" style={{ marginRight: '8px' }}></i>
                Se connecter
            </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '20px', fontSize: '14px' }}>
          Pas encore de compte ? <Link to="/register" style={{ color: '#3498db', textDecoration: 'none' }}>Créer un administrateur</Link>
        </div>
      </div>
    </div>
  );
}