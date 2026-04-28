import React, { useState, useEffect } from 'react';

export default function Biomateriaux() {
  const [materiaux, setMateriaux] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [recherche, setRecherche] = useState('');

  useEffect(() => {
    const fetchMateriaux = async () => {
      try {
        const token = localStorage.getItem('token'); // 🌟 AJOUT
        const reponse = await fetch('http://localhost:5000/api/biomateriaux', {
            headers: { 'Authorization': `Bearer ${token}` } // 🌟 AJOUT DU TOKEN
        });
        if (reponse.ok) {
          const data = await reponse.json();
          setMateriaux(data);
        } else {
          console.error('Erreur de récupération');
        }
      } catch (erreur) {
        console.error('Erreur réseau:', erreur);
      } finally {
        setChargement(false);
      }
    };

    fetchMateriaux();
  }, []);

  const formatDate = (dateString) => {
    if (!dateString) return "Non définie";
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-FR');
  };

  const themeColor = '#10b981';

  //Filtrage par Référence ou Famille
  const materiauxFiltres = materiaux.filter(item => {
    const ref = (item.reference_implant || '').toLowerCase();
    const famille = (item.famille || '').toLowerCase();
    const motCle = recherche.toLowerCase();
    return ref.includes(motCle) || famille.includes(motCle);
  });

  return (
    <div style={{ padding: '30px', animation: 'fadeIn 0.3s', backgroundColor: '#f8fafc', minHeight: '100vh' }}>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
        <h2 style={{ color: '#1e293b', margin: 0, fontSize: '28px', display: 'flex', alignItems: 'center' }}>
          <i className="fa-solid fa-box-open" style={{ marginRight: '15px', color: themeColor }}></i>
          Stock des Biomatériaux
        </h2>
        
        <div style={{ display: 'flex', gap: '15px' }}>
          {/*La barre de recherche*/}
          <div style={{ display: 'flex', alignItems: 'center', backgroundColor: 'white', padding: '10px 15px', borderRadius: '8px', border: '1px solid #e2e8f0', width: '300px', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
            <i className="fa-solid fa-magnifying-glass" style={{ color: '#94a3b8', marginRight: '10px' }}></i>
            <input
                type="text"
                placeholder="Chercher référence, famille..."
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                style={{ border: 'none', outline: 'none', width: '100%', fontSize: '14px', color: '#1e293b' }}
            />
          </div>

          <button style={{
            padding: '10px 20px', backgroundColor: themeColor, color: 'white', border: 'none', 
            borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center',
            boxShadow: '0 4px 6px rgba(16, 185, 129, 0.2)'
          }}>
            <i className="fa-solid fa-plus" style={{ marginRight: '8px' }}></i>
            Ajouter au stock
          </button>
        </div>
      </div>

      {chargement ? (
        <div style={{ textAlign: 'center', padding: '50px', color: '#64748b' }}>
          <i className="fa-solid fa-spinner fa-spin fa-2x"></i>
          <p style={{ marginTop: '10px' }}>Chargement du catalogue...</p>
        </div>
      ) : (
        <div style={{ backgroundColor: 'white', borderRadius: '12px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Référence</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Description</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Famille</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Code EAN14</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Lot & Péremption</th>
                <th style={{ padding: '16px', color: '#475569', fontWeight: '600', fontSize: '14px' }}>Stock</th>
              </tr>
            </thead>
            <tbody>
              {materiauxFiltres.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
                    <i className="fa-solid fa-box-archive fa-3x" style={{ marginBottom: '15px', color: '#cbd5e1' }}></i>
                    <br/>
                    Aucun résultat trouvé dans le catalogue.
                  </td>
                </tr>
              ) : (
                materiauxFiltres.map((item, index) => (
                  <tr key={index} style={{ borderBottom: '1px solid #e2e8f0', transition: 'background-color 0.2s' }} onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#f8fafc'} onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'transparent'}>
                    
                    <td style={{ padding: '16px', fontWeight: 'bold', color: '#1e293b' }}>{item.reference_implant}</td>
                    <td style={{ padding: '16px', color: '#475569' }}>{item.description || '-'}</td>
                    <td style={{ padding: '16px' }}>
                      <span style={{ backgroundColor: '#e2e8f0', color: '#475569', padding: '4px 10px', borderRadius: '6px', fontSize: '13px' }}>
                        {item.famille || 'Non classé'}
                      </span>
                    </td>
                    <td style={{ padding: '16px', color: '#64748b', fontSize: '13px', fontFamily: 'monospace' }}>{item.EAN14 || '-'}</td>
                    <td style={{ padding: '16px', fontSize: '14px' }}>
                      {item.lot ? (
                        <>
                          <div style={{ fontWeight: '500', color: '#1e293b' }}>Lot: {item.lot}</div>
                          <div style={{ color: '#64748b', fontSize: '12px' }}>Exp: {formatDate(item.peremption)}</div>
                        </>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>Pas de lot actif</span>
                      )}
                    </td>
                    <td style={{ padding: '16px' }}>
                      {item.quantite_stock > 0 ? (
                        <span style={{ backgroundColor: '#d1fae5', color: '#065f46', padding: '6px 12px', borderRadius: '20px', fontSize: '13px', fontWeight: 'bold' }}>
                          {item.quantite_stock} en stock
                        </span>
                      ) : (
                        <span style={{ backgroundColor: '#fee2e2', color: '#991b1b', padding: '6px 12px', borderRadius: '20px', fontSize: '13px', fontWeight: 'bold' }}>
                          Rupture
                        </span>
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