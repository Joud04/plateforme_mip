import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export default function AjouterDocuments() {
  const navigate = useNavigate();
  const [patients, setPatients] = useState([]);
  const [formData, setFormData] = useState({
    id_patient: '',
    type_document: 'Certificat de Lot'
  });
  const [fichier, setFichier] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  // Charger la liste des patients pour le menu déroulant (SÉCURISÉ)
  useEffect(() => {
    const fetchPatients = async () => {
      try {
        // 1. Récupérer le badge du docteur connecté
        const userStr = localStorage.getItem('user');
        const currentUser = userStr ? JSON.parse(userStr) : null;
        const doctorId = (currentUser && currentUser.f_sysdoctor) ? currentUser.f_sysdoctor : '';

        // 2. Envoyer la requête avec le badge dans les headers
        const res = await fetch('http://localhost:5000/api/patients', {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'f-sysdoctor': doctorId
          }
        });
        
        if (res.ok) {
            setPatients(await res.json());
        }
      } catch (err) {
        console.error("Erreur chargement patients", err);
      }
    };
    fetchPatients();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fichier || !formData.id_patient) {
      alert("Veuillez sélectionner un patient et un fichier.");
      return;
    }

    setIsUploading(true);

    const data = new FormData();
    data.append('fichier', fichier);
    data.append('id_patient', formData.id_patient);
    data.append('type_document', formData.type_document);

try {
      // 🌟 NOUVEAU : On récupère le badge du docteur connecté
      const userStr = localStorage.getItem('user');
      const currentUser = userStr ? JSON.parse(userStr) : null;
      const doctorId = (currentUser && currentUser.f_sysdoctor) ? currentUser.f_sysdoctor : '';

      const response = await fetch('http://localhost:5000/api/upload-document', {
        method: 'POST',
        headers: {
          'f-sysdoctor': doctorId // 🌟 NOUVEAU : On envoie le badge (mais on ne met pas de Content-Type !)
        },
        body: data
      });

      if (response.ok) {
        alert("Document ajouté avec succès au dossier de traçabilité !");
        navigate('/tracabilite'); 
      } else {
        alert("Erreur lors de l'envoi.");
      }
    } catch (error) {
      console.error("Erreur réseau", error);
      alert("Impossible de joindre le serveur.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div style={{ padding: '30px', animation: 'fadeIn 0.3s', backgroundColor: '#f8fafc', minHeight: '100vh' }}>
      
      <button onClick={() => navigate(-1)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', marginBottom: '20px', display: 'flex', alignItems: 'center', fontSize: '15px' }}>
        <i className="fa-solid fa-arrow-left" style={{ marginRight: '8px' }}></i> Retour
      </button>

      <div style={{ maxWidth: '600px', margin: '0 auto', backgroundColor: 'white', padding: '40px', borderRadius: '12px', boxShadow: '0 4px 10px rgba(0,0,0,0.05)' }}>
        
        <h2 style={{ marginTop: 0, color: '#1e293b', marginBottom: '30px', textAlign: 'center' }}>
          <i className="fa-solid fa-file-medical" style={{ color: '#3498db', marginRight: '10px' }}></i>
          Ajouter un Document de Traçabilité
        </h2>

        <form onSubmit={handleSubmit}>
          
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Patient concerné</label>
            <select 
              value={formData.id_patient} 
              onChange={(e) => setFormData({...formData, id_patient: e.target.value})}
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', outline: 'none', backgroundColor: '#f8fafc' }}
              required
            >
              <option value="">-- Sélectionner un patient --</option>
              {patients.map(p => (
                <option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: '600', color: '#475569', marginBottom: '8px' }}>Type de document</label>
            <select 
              value={formData.type_document} 
              onChange={(e) => setFormData({...formData, type_document: e.target.value})}
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', outline: 'none', backgroundColor: '#f8fafc' }}
            >
              <option value="Certificat de Lot">Certificat de Lot</option>
              <option value="Fiche de Pose">Fiche de Pose</option>
              <option value="Carte Patient">Carte Patient d'Implant</option>
              <option value="Autre">Autre document médical</option>
            </select>
          </div>

          <div style={{ marginBottom: '30px', border: '2px dashed #cbd5e1', borderRadius: '8px', padding: '30px', textAlign: 'center', backgroundColor: '#f8fafc', position: 'relative' }}>
            <i className="fa-solid fa-cloud-arrow-up" style={{ fontSize: '40px', color: '#94a3b8', marginBottom: '15px' }}></i>
            <p style={{ margin: 0, color: '#64748b', fontSize: '14px', fontWeight: '500' }}>
              {fichier ? fichier.name : "Cliquez pour sélectionner un fichier (PDF, JPG, PNG)"}
            </p>
            <input 
              type="file" 
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={(e) => setFichier(e.target.files[0])}
              style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
              required
            />
          </div>

          <button type="submit" disabled={isUploading} style={{
            width: '100%', padding: '14px', borderRadius: '8px', backgroundColor: isUploading ? '#94a3b8' : '#10b981', color: 'white',
            fontWeight: 'bold', fontSize: '16px', border: 'none', cursor: isUploading ? 'not-allowed' : 'pointer', transition: 'background-color 0.2s'
          }}>
            {isUploading ? "Envoi en cours..." : "Enregistrer le document"}
          </button>

        </form>
      </div>
    </div>
  );
}