import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/Header'; 

export default function Register() {
  const navigate = useNavigate();

  // L'état pour stocker les infos 
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: ''
  });

  // Gestion de la saisie 
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  // 3. Soumission du formulaire
  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      // On envoie les données à la nouvelle route backend qu'on vient de créer
      const reponse = await fetch('http://localhost:5000/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });

      const data = await reponse.json();

      if (reponse.ok) {
        alert('Utilisateur créé avec succès !');
        // On redirige vers la future page de connexion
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
    <div style={{ animation: 'fadeIn 0.3s' }}>
      <Header title="Création du compte Administrateur" />
      
      <div className="form-container" style={{ maxWidth: '500px', margin: '0 auto', marginTop: '40px' }}>
        <form onSubmit={handleSubmit}>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}> 
                
                <div className="form-group">
                    <label>Nom d'utilisateur</label>
                    <input 
                        type="text" 
                        className="form-input" 
                        name="username" 
                        required
                        value={formData.username} 
                        onChange={handleChange} 
                        placeholder="Ex: Dr. Dupont" 
                    />
                </div>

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
                        placeholder="Votre mot de passe sécurisé" 
                    />
                </div>
            </div>
            
            <button type="submit" className="btn-primary" style={{ width: '100%', marginTop: '20px' }}>
                <i className="fa-solid fa-user-plus" style={{ marginRight: '8px' }}></i>
                Créer le compte
            </button>
        </form>
      </div>
    </div>
  );
}