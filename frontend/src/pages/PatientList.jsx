import { useState, useEffect } from 'react';
import Header from '../components/Header';
import { useNavigate } from 'react-router-dom';

export default function PatientList() {
  const navigate = useNavigate();
  
  const [patients, setPatients] = useState([]);
  const [chargement, setLoading] = useState(true);
  const [recherche, setRecherche] = useState(''); // CORRIGÉ : On part sur une recherche vide

  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const userStr = localStorage.getItem('user');
        const currentUser = userStr ? JSON.parse(userStr) : null;
        const doctorId = (currentUser && currentUser.f_sysdoctor) ? currentUser.f_sysdoctor : '';

        const reponse = await fetch('http://localhost:5000/api/patients', {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'f-sysdoctor': doctorId
          }
        });

        if (reponse.ok) {
          const data = await reponse.json();
          setPatients(data); 
        } else {
          console.error("Erreur lors de la récupération des patients");
        }
      } catch (error) {
        console.error("Erreur réseau :", error);
      } finally {
        setLoading(false); 
      }
    };

    fetchPatients();
  }, []);

  // Filtrage robuste
  const patientsFiltres = patients.filter(patient => {
    const nom = (patient.last_name || patient.nom || '').toLowerCase();
    const prenom = (patient.first_name || patient.prenom || '').toLowerCase();
    const motCle = recherche.toLowerCase();
    return nom.includes(motCle) || prenom.includes(motCle);
  });

  return (
    <div style={{ animation: 'fadeIn 0.3s' }}>
      <Header title="Liste des Patients" />
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <button className="btn-back" onClick={() => navigate(-1)} style={{ margin: 0 }}>
            <i className="fa-solid fa-arrow-left"></i> Retour
        </button>

        {/* 🌟 LA BARRE DE RECHERCHE */}
        <div style={{ display: 'flex', alignItems: 'center', backgroundColor: 'white', padding: '10px 15px', borderRadius: '8px', border: '1px solid #e2e8f0', width: '300px', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
          <i className="fa-solid fa-magnifying-glass" style={{ color: '#94a3b8', marginRight: '10px' }}></i>
          <input
              type="text"
              placeholder="Rechercher un patient (Nom, Prénom)..."
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              style={{ border: 'none', outline: 'none', width: '100%', fontSize: '14px', color: '#1e293b' }}
          />
        </div>
      </div>

      <div className="table-container">
        {chargement ? (
            <p style={{ padding: '20px', textAlign: 'center', color: '#64748b' }}>
              <i className="fa-solid fa-spinner fa-spin"></i> Chargement des données depuis MySQL...
            </p>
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
                    {patientsFiltres.length === 0 ? (
                        <tr>
                            <td colSpan="4" style={{ textAlign: 'center', padding: '30px', color: '#94a3b8' }}>
                                Aucun patient trouvé.
                            </td>
                        </tr>
                    ) : (
                        patientsFiltres.map((patient) => (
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
                        ))
                    )}
                </tbody>
            </table>
        )}
      </div>
    </div>
  );
}