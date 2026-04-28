import { useState, useEffect } from 'react';
import Header from '../components/Header';
import { useNavigate } from 'react-router-dom';

export default function PatientList() {
  const navigate = useNavigate();
  
  const [patients, setPatients] = useState([]);
  const [chargement, setLoading] = useState(true);
  const [recherche, setRecherche] = useState(''); 

  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const userStr = localStorage.getItem('user');
        const currentUser = userStr ? JSON.parse(userStr) : null;
        const doctorId = (currentUser && currentUser.f_sysdoctor) ? currentUser.f_sysdoctor : '';

        // 1. On récupère la clé (token) sauvegardée lors de la connexion
        const token = localStorage.getItem('token'); 

        // 2. On l'envoie au vigile
        const reponse = await fetch('http://localhost:5000/api/patients', {
          headers: {
            'Authorization': `Bearer ${token}` // ✅ SÉCURISÉ : Le serveur va le décrypter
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

  const handleDelete = async (id, name) => {
        if (window.confirm(`Êtes-vous sûr de vouloir supprimer le dossier de ${name} ?`)) {
            const token = localStorage.getItem('token'); // 🌟 AJOUT
            const res = await fetch(`http://localhost:5000/api/patients/${id}`, { 
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` } // 🌟 AJOUT DU TOKEN
            });
            if (res.ok) {
                setPatients(patients.filter(p => p.id !== id));
                alert("Dossier supprimé.");
            }
        }
    };

  // Filtrage 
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
                                
                                {/* 🌟 NOM CLIQUABLE POUR OUVRIR LE DOSSIER */}
                                <td 
                                    onClick={() => navigate(`/patients/${patient.id}`)}
                                    style={{ fontWeight: '600', color: '#10b981', cursor: 'pointer' }}
                                    title="Ouvrir le dossier détaillé"
                                >
                                    {patient.last_name || patient.nom} {patient.first_name || patient.prenom}
                                </td>
                              
                                <td>{patient.email || 'N/A'}</td>
                                
                                <td>
                                    {/* 🌟 BOUTON VOIR */}
                                    <button 
                                        className="action-btn" 
                                        title="Voir le dossier"
                                        onClick={() => navigate(`/patients/${patient.id}`)}
                                    >
                                        <i className="fa-solid fa-folder-open"></i>
                                    </button>

                                    {/* 🌟 BOUTON ÉDITER */}
                                    <button 
                                        className="action-btn" 
                                        title="Éditer"
                                        onClick={() => navigate(`/patients/${patient.id}?edit=true`)}
                                    >
                                        <i className="fa-solid fa-pen"></i>
                                    </button>

                                    {/* 🌟 BOUTON SUPPRIMER */}
                                    <button 
                                        className="action-btn delete" 
                                        title="Supprimer"
                                        onClick={() => handleDelete(patient.id, `${patient.first_name || patient.prenom} ${patient.last_name || patient.nom}`)}
                                    >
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