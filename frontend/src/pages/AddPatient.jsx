import { useState } from 'react';
import Header from '../components/Header';
import { useNavigate } from 'react-router-dom';

export default function AddPatient() {
  const navigate = useNavigate();

  // On crée une "mémoire" pour stocker ce que l'utilisateur tape
  const [formData, setFormData] = useState({
    civility: '', 
    nom: '',
    prenom: '',
    date_naissance: '',
    email: '',
    telephone: ''
  });

  // Mettre à jour la mémoire à chaque touche pressée
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  // Fonction déclenchée quand on clique sur Enregistrer
  const handleSubmit = async (e) => {
    e.preventDefault(); // Empêche la page de se recharger

    try {
      // 🌟 NOUVEAU : On récupère l'ID du docteur connecté 🌟
      const userStr = localStorage.getItem('user');
      const currentUser = userStr ? JSON.parse(userStr) : null;
      const doctorId = (currentUser && currentUser.f_sysdoctor) ? currentUser.f_sysdoctor : '';

      const reponse = await fetch('http://localhost:5000/api/patients', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'f-sysdoctor': doctorId // 🌟 NOUVEAU : On envoie le badge à la base de données 🌟
        },
        body: JSON.stringify(formData) // On transforme nos données en texte JSON
      });

      if (reponse.ok) {
        alert('Patient ajouté avec succès !');
        navigate('/patients/liste'); // On redirige vers le tableau pour voir le résultat
      } else {
        alert('Erreur lors de l\'ajout.');
      }
    } catch (erreur) {
      console.error("Erreur de connexion :", erreur);
      alert('Impossible de contacter le serveur.');
    }
  };

  return (
    <div style={{ animation: 'fadeIn 0.3s' }}>
      <Header title="Ajouter un nouveau patient" />
      
      <button className="btn-back" onClick={() => navigate(-1)}>
          <i className="fa-solid fa-arrow-left"></i> Retour
      </button>

      <div className="form-container">
        <form onSubmit={handleSubmit}>
            <div className="form-grid">
                
                <div className="form-group">
                    <label>Civilité</label>
                    <select 
                        className="form-input" 
                        name="civility" 
                        value={formData.civility} 
                        onChange={handleChange} 
                        required
                    >
                        <option value="" disabled>Sélectionnez...</option>
                        <option value="1">M.</option>
                        <option value="3">Mme</option>
                        <option value="2">Autre</option>
                    </select>
                </div>

                <div className="form-group">
                    <label>Nom</label>
                    <input type="text" className="form-input" name="nom" required
                           value={formData.nom} onChange={handleChange} placeholder="Ex: Dupont" />
                </div>
                <div className="form-group">
                    <label>Prénom</label>
                    <input type="text" className="form-input" name="prenom" required
                           value={formData.prenom} onChange={handleChange} placeholder="Ex: Jean" />
                </div>
                <div className="form-group">
                    <label>Date de naissance</label>
                    <input type="date" className="form-input" name="date_naissance" 
                           value={formData.date_naissance} onChange={handleChange} />
                </div>
                <div className="form-group">
                    <label>Email</label>
                    <input type="email" className="form-input" name="email" 
                           value={formData.email} onChange={handleChange} placeholder="jean.dupont@email.com" />
                </div>
                <div className="form-group">
                    <label>Téléphone</label>
                    <input type="tel" className="form-input" name="telephone" 
                           value={formData.telephone} onChange={handleChange} placeholder="06 12 34 56 78" />
                </div>
            </div>
            
            <button type="submit" className="btn-primary">
                <i className="fa-solid fa-floppy-disk" style={{ marginRight: '8px' }}></i>
                Enregistrer le patient
            </button>
        </form>
      </div>
    </div>
  );
}