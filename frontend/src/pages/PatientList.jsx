import { useState, useEffect } from 'react';
import Header from '../components/Header';
import { useNavigate } from 'react-router-dom';

export default function PatientList() {
  const navigate = useNavigate();
  
  // Initialiser une boîte vide pour stocker les patients
  const [patients, setPatients] = useState([]);
  const [chargement, setChargement] = useState(true);

  // Fetch qui appelle le Backend
  useEffect(() => {
    fetch('http://localhost:5000/api/patients')
      .then((reponse) => reponse.json()) // Lire le JSON
      .then((donnees) => {
        setPatients(donnees); // Ranger les données
        setChargement(false); 
      })
      .catch((erreur) => {
        console.error("Erreur de récupération :", erreur);
        setChargement(false);
      });
  }, []); // Tableau vide [] charge uniquement au chargement de la page

  return (
    <div style={{ animation: 'fadeIn 0.3s' }}>
      <Header title="Liste des Patients" />
      
      <button className="btn-back" onClick={() => navigate(-1)}>
          <i className="fa-solid fa-arrow-left"></i> Retour
      </button>

      <div className="table-container">
        {chargement ? (
            <p style={{ padding: '20px', textAlign: 'center' }}>Chargement des données depuis MySQL...</p>
        ) : (
            <table className="modern-table">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Nom & Prénom</th>
                        <th>Email</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    {patients.map((patient) => (
                        <tr key={patient.id}>
                            <td style={{ fontWeight: 'bold', color: '#64748b' }}>#{patient.id}</td>
                            
                            <td style={{ fontWeight: '500' }}>
                                {patient.last_name || patient.nom} {patient.first_name || patient.prenom}
                            </td>
                            
                            <td>{patient.date_of_birth || patient.date_naissance || 'N/A'}</td>
                            <td>{patient.email || 'N/A'}</td>
                            
                            <td>
                                <button className="action-btn" title="Voir le dossier">
                                    <i className="fa-solid fa-folder-open"></i>
                                </button>
                                <button className="action-btn" title="Éditer">
                                    <i className="fa-solid fa-pen"></i>
                                </button>
                                <button className="action-btn delete" title="Supprimer">
                                    <i className="fa-solid fa-trash"></i>
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        )}
      </div>
    </div>
  );
}