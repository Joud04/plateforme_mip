import React, { useState, useEffect } from 'react';

export default function Tracabilite() {
  const [registre, setRegistre] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [recherche, setRecherche] = useState('');

  useEffect(() => {
    const fetchTracabilite = async () => {
      try {
        setChargement(true);
        const userStr = localStorage.getItem('user');
        const currentUser = userStr ? JSON.parse(userStr) : null;
        const doctorId = (currentUser && currentUser.f_sysdoctor) ? currentUser.f_sysdoctor : '';

        const token = localStorage.getItem('token'); // 🌟 AJOUT
        const reponse = await fetch('http://localhost:5000/api/tracabilite', {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'f-sysdoctor': doctorId,
            'Authorization': `Bearer ${token}` // 🌟 AJOUT DU TOKEN
          }
        });

        if (reponse.ok) {
          const data = await reponse.json();
          setRegistre(data);
        } else {
          console.error("Impossible de charger le registre");
        }
      } catch (erreur) {
        console.error("Erreur réseau :", erreur);
      } finally {
        setChargement(false);
      }
    };

    fetchTracabilite();
  }, []);

  const formatDate = (dateString) => {
    if (!dateString) return "-";
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-FR');
  };

  //Filtrage par Patient ou par Lot
  const registreFiltre = registre.filter(item => {
    const nomComplet = `${item.first_name || ''} ${item.last_name || ''}`.toLowerCase();
    const lot = (item.batch_number || '').toLowerCase();
    const motCle = recherche.toLowerCase();
    return nomComplet.includes(motCle) || lot.includes(motCle);
  });

  return (
    <div style={{ padding: '30px', animation: 'fadeIn 0.3s', backgroundColor: '#f8fafc', minHeight: '100vh' }}>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
        <h2 style={{ color: '#1e293b', margin: 0, fontSize: '28px', display: 'flex', alignItems: 'center' }}>
          <i className="fa-solid fa-shield-halved" style={{ marginRight: '15px', color: '#10b981' }}></i>
          Registre de Traçabilité
        </h2>
        
        <div style={{ display: 'flex', gap: '15px' }}>
          <div style={{ display: 'flex', alignItems: 'center', backgroundColor: 'white', padding: '10px 15px', borderRadius: '8px', border: '1px solid #e2e8f0', width: '300px', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
            <i className="fa-solid fa-magnifying-glass" style={{ color: '#94a3b8', marginRight: '10px' }}></i>
            <input
                type="text"
                placeholder="Chercher un patient ou un lot..."
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                style={{ border: 'none', outline: 'none', width: '100%', fontSize: '14px', color: '#1e293b' }}
            />
          </div>

          <button style={{
            padding: '10px 20px', backgroundColor: '#3498db', color: 'white', border: 'none', 
            borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center',
            boxShadow: '0 4px 6px rgba(52, 152, 219, 0.2)'
          }}>
            <i className="fa-solid fa-file-export" style={{ marginRight: '8px' }}></i>
            Exporter PDF
          </button>
        </div>
      </div>

      {chargement ? (
        <div style={{ textAlign: 'center', padding: '50px', color: '#64748b' }}>
          <i className="fa-solid fa-spinner fa-spin fa-2x"></i>
          <p style={{ marginTop: '10px' }}>Chargement du registre...</p>
        </div>
      ) : (
        <div style={{ backgroundColor: 'white', borderRadius: '12px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Date</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Patient</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Dent (Palmer)</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>N° de Lot</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Péremption</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Statut Clinique</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Document</th>
              </tr>
            </thead>
            <tbody>
              {registreFiltre.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
                    <i className="fa-solid fa-clipboard-list fa-3x" style={{ marginBottom: '15px', color: '#cbd5e1' }}></i>
                    <br/>
                    Aucun résultat trouvé dans le registre.
                  </td>
                </tr>
              ) : (
                registreFiltre.map((item, index) => (
                  <tr key={index} style={{ borderBottom: '1px solid #e2e8f0', transition: 'background-color 0.2s' }} onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#f8fafc'} onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'transparent'}>
                    
                    <td style={{ padding: '16px', color: '#1e293b', fontWeight: '500' }}>{formatDate(item.date_treatment)}</td>
                    <td style={{ padding: '16px', fontWeight: 'bold', color: '#3498db' }}>{item.first_name} {item.last_name}</td>
                    <td style={{ padding: '16px', color: '#475569' }}>
                      <div style={{ display: 'flex', alignItems: 'center' }}>
                        <i className="fa-solid fa-tooth" style={{ marginRight: '8px', color: '#cbd5e1' }}></i>
                        {item.tooth_palmer_number || '-'}
                      </div>
                    </td>
                    <td style={{ padding: '16px', color: '#1e293b', fontFamily: 'monospace', fontSize: '14px' }}>{item.batch_number || '-'}</td>
                    <td style={{ padding: '16px', color: '#64748b', fontSize: '14px' }}>{formatDate(item.expiry_date)}</td>
                    <td style={{ padding: '16px' }}>
                      {item.b_failureswitch === 1 ? (
                        <span style={{ backgroundColor: '#fee2e2', color: '#991b1b', padding: '6px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' }}>
                          <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '5px' }}></i> Échec
                        </span>
                      ) : (
                        <span style={{ backgroundColor: '#d1fae5', color: '#065f46', padding: '6px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 'bold' }}>
                          <i className="fa-solid fa-check" style={{ marginRight: '5px' }}></i> Succès
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '16px' }}>
                      {item.attached_doc_url ? (
                        <a href={`http://localhost:5000${item.attached_doc_url}`} target="_blank" rel="noopener noreferrer" style={{ color: '#10b981', textDecoration: 'none', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <i className="fa-solid fa-file-pdf"></i> Voir le doc
                        </a>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '13px' }}>Aucun</span>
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
  );
}