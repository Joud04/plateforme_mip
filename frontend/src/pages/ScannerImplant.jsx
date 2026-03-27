import React, { useState } from 'react';
import Header from '../components/Header';
import { useNavigate } from 'react-router-dom';

export default function ScannerTracabilite() {
  const navigate = useNavigate();
  const [codeScan, setCodeScan] = useState('');
  const [isScanning, setIsScanning] = useState(true);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (codeScan) {
      alert(`Recherche de l'implant EAN14/Lot : ${codeScan}`);
      // Ici, plus tard, on fera un fetch vers le backend pour trouver l'implant
    }
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      <Header title="Scanner Traçabilité" />

      <div style={{ padding: '30px', maxWidth: '800px', margin: '0 auto', animation: 'fadeIn 0.3s' }}>
        
        <button onClick={() => navigate(-1)} style={{
          background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '16px', marginBottom: '20px', display: 'flex', alignItems: 'center'
        }}>
          <i className="fa-solid fa-arrow-left" style={{ marginRight: '8px' }}></i> Retour
        </button>

        <div style={{ display: 'flex', gap: '30px', flexWrap: 'wrap' }}>
          
          <div style={{ flex: '1 1 400px', backgroundColor: 'white', padding: '30px', borderRadius: '12px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)', textAlign: 'center' }}>
            <h3 style={{ marginTop: 0, color: '#1e293b' }}>Lecture de Code-barres</h3>
            <p style={{ color: '#64748b', fontSize: '14px', marginBottom: '20px' }}>
              Placez le code EAN14, Datamatrix ou GMDN de l'implant devant la caméra ou utilisez votre douchette.
            </p>

            <div style={{
              width: '100%', height: '250px', backgroundColor: '#0f172a', borderRadius: '8px',
              position: 'relative', overflow: 'hidden', display: 'flex', justifyContent: 'center', alignItems: 'center'
            }}>
              {isScanning ? (
                <>
                  <div style={{ position: 'absolute', width: '200px', height: '100px', border: '2px solid rgba(16, 185, 129, 0.8)', borderRadius: '10px' }}></div>
                  <div style={{ position: 'absolute', width: '200px', height: '2px', backgroundColor: '#10b981', boxShadow: '0 0 10px #10b981', top: '50%', transform: 'translateY(-50%)', animation: 'scan 2s infinite alternate' }}></div>
                </>
              ) : (
                <p style={{ color: 'white' }}>Caméra désactivée</p>
              )}
            </div>

            <button onClick={() => setIsScanning(!isScanning)} style={{
              marginTop: '20px', padding: '10px 20px', backgroundColor: isScanning ? '#ef4444' : '#10b981', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold'
            }}>
              <i className={`fa-solid ${isScanning ? 'fa-video-slash' : 'fa-video'}`} style={{ marginRight: '8px' }}></i>
              {isScanning ? 'Arrêter la caméra' : 'Activer la caméra'}
            </button>
          </div>

          <div style={{ flex: '1 1 300px', backgroundColor: 'white', padding: '30px', borderRadius: '12px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
            <h3 style={{ marginTop: 0, color: '#1e293b' }}>Saisie Manuelle</h3>
            <p style={{ color: '#64748b', fontSize: '14px', marginBottom: '20px' }}>
              En cas d'échec de lecture, saisissez les informations manuellement.
            </p>

            <form onSubmit={handleManualSubmit}>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>
                  Numéro de Lot ou Référence
                </label>
                <input 
                  type="text" 
                  value={codeScan}
                  onChange={(e) => setCodeScan(e.target.value)}
                  placeholder="Ex: L123456789"
                  style={{ width: '100%', padding: '12px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', boxSizing: 'border-box' }}
                  required
                />
              </div>
              <button type="submit" style={{ width: '100%', padding: '14px', backgroundColor: '#3498db', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>
                <i className="fa-solid fa-magnifying-glass" style={{ marginRight: '8px' }}></i> Rechercher l'implant
              </button>
            </form>
          </div>

        </div>
      </div>
      
      <style>{`
        @keyframes scan {
          0% { top: 25%; opacity: 0; }
          10% { opacity: 1; }
          90% { opacity: 1; }
          100% { top: 75%; opacity: 0; }
        }
      `}</style>
    </div>
  );
}