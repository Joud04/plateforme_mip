import React, { useState, useEffect } from 'react';
import Header from '../components/Header';

export default function PatientPortal() {
  const [mesImplants, setMesImplants] = useState([]);
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    const fetchMaTracabilite = async () => {
      try {
        const userStr = localStorage.getItem('user');
        const currentUser = userStr ? JSON.parse(userStr) : null;
        const patientId = (currentUser && currentUser.f_syspatient) ? currentUser.f_syspatient : '';

        const token = localStorage.getItem('token'); // 🌟 AJOUT
        const reponse = await fetch('http://localhost:5000/api/tracabilite', {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'f-syspatient': patientId,
            'Authorization': `Bearer ${token}` // 🌟 AJOUT DU TOKEN
          }
        });

        if (reponse.ok) {
          const data = await reponse.json();
          setMesImplants(data);
        }
      } catch (erreur) {
        console.error("Erreur réseau :", erreur);
      } finally {
        setChargement(false);
      }
    };

    fetchMaTracabilite();
  }, []);

  const formatDate = (dateString) => {
    if (!dateString) return "-";
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-FR');
  };

  return (
    <div style={{ backgroundColor: '#F3F5F7', minHeight: '100vh', width: '100vw' }}>
      <Header title="Mon Espace Santé" />
      
      <div style={{ padding: '40px', maxWidth: '1000px', margin: '0 auto', animation: 'fadeIn 0.3s' }}>
        
        <div style={{ backgroundColor: 'white', padding: '30px', borderRadius: '16px', boxShadow: '0 4px 20px rgba(0,0,0,0.05)', marginBottom: '30px', borderLeft: '5px solid #10b981' }}>
          <h2 style={{ margin: '0 0 10px 0', color: '#1e293b' }}>Passeport Implantaire</h2>
          <p style={{ margin: 0, color: '#64748b' }}>Retrouvez ici toutes les informations légales et de traçabilité concernant vos interventions.</p>
        </div>

        {chargement ? (
          <p style={{ textAlign: 'center' }}>Chargement de votre dossier...</p>
        ) : (
          <div style={{ backgroundColor: 'white', borderRadius: '12px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '2px solid #e2e8f0' }}>
                  <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Date</th>
                  <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Dent (Palmer)</th>
                  <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>N° de Lot</th>
                  <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Mes Documents</th>
                </tr>
              </thead>
              <tbody>
                {mesImplants.length === 0 ? (
                  <tr>
                    <td colSpan="4" style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
                      Aucun implant n'est enregistré dans votre dossier.
                    </td>
                  </tr>
                ) : (
                  mesImplants.map((item, index) => (
                    <tr key={index} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '16px', fontWeight: 'bold' }}>{formatDate(item.date_treatment)}</td>
                      <td style={{ padding: '16px' }}><i className="fa-solid fa-tooth" style={{ marginRight: '8px', color: '#cbd5e1' }}></i> {item.tooth_palmer_number || '-'}</td>
                      <td style={{ padding: '16px', fontFamily: 'monospace' }}>{item.batch_number || '-'}</td>
                      <td style={{ padding: '16px' }}>
                        {item.attached_doc_url ? (
                          <a href={`http://localhost:5000${item.attached_doc_url}`} target="_blank" rel="noopener noreferrer" style={{ color: '#10b981', textDecoration: 'none', fontWeight: 'bold' }}>
                            <i className="fa-solid fa-file-pdf"></i> Télécharger
                          </a>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>Aucun document</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}