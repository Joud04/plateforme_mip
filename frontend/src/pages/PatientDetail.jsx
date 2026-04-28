import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import Header from '../components/Header';

export default function PatientDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    
    // On détecte si l'utilisateur a cliqué sur le crayon (?edit=true)
    const [searchParams] = useSearchParams();
    const [isEditing, setIsEditing] = useState(searchParams.get('edit') === 'true');
    
    const [patient, setPatient] = useState(null);
    const [loading, setLoading] = useState(true);
    const [formData, setFormData] = useState({});

    useEffect(() => {
        const fetchDetail = async () => {
            try {
                const userStr = localStorage.getItem('user');
                const currentUser = userStr ? JSON.parse(userStr) : null;
                const token = localStorage.getItem('token');
                
                const res = await fetch(`http://localhost:5000/api/patients/${id}`, {
                    headers: { 'f-sysdoctor': currentUser?.f_sysdoctor || '', 'Authorization': `Bearer ${token}`}
                });
                
                if (res.ok) {
                    const data = await res.json();
                    setPatient(data);
                    
                    // On pré-remplit le formulaire avec les données existantes
                    let formattedDate = '';
                    if (data.date_birth || data.date_naissance) {
                        formattedDate = new Date(data.date_birth || data.date_naissance).toISOString().split('T')[0];
                    }
                    
                    setFormData({
                        first_name: data.first_name || data.prenom || '',
                        last_name: data.last_name || data.nom || '',
                        email: data.email || '',
                        phone: data.phone || data.telephone || '',
                        address: data.address || '',
                        city: data.city || '',
                        zip_code: data.zip_code || '',
                        date_birth: formattedDate
                    });
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        fetchDetail();
    }, [id]);

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleSave = async (e) => {
        e.preventDefault();
        try {
            const token = localStorage.getItem('token');
            const res = await fetch(`http://localhost:5000/api/patients/${id}`, {
                method: 'PUT',
                headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}` // 🌟 AJOUT DU TOKEN
                },
                body: JSON.stringify(formData)
            });
            if (res.ok) {
                alert("Dossier mis à jour avec succès !");
                setPatient({ ...patient, ...formData });
                setIsEditing(false); // On repasse en mode lecture
                navigate(`/patients/${id}`, { replace: true }); // On nettoie l'URL
            } else {
                alert("Erreur lors de la mise à jour");
            }
        } catch (err) {
            console.error(err);
        }
    };

    if (loading) return <div style={{ padding: '40px', textAlign: 'center' }}>Chargement du dossier...</div>;
    if (!patient) return <div style={{ padding: '40px', textAlign: 'center', color: '#ef4444' }}><strong>Erreur :</strong> Patient introuvable.</div>;

    return (
        <div style={{ backgroundColor: '#F3F5F7', minHeight: '100vh', animation: 'fadeIn 0.3s' }}>
            <Header title={`Dossier : ${patient.first_name || patient.prenom} ${patient.last_name || patient.nom}`} />
            
            <div style={{ padding: '0 40px 40px 40px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                    <button className="btn-back" onClick={() => navigate('/patients/liste')}>
                        <i className="fa-solid fa-arrow-left"></i> Retour à la liste
                    </button>
                    
                    {/* Bouton pour basculer en mode édition si on ne l'est pas déjà */}
                    {!isEditing && (
                        <button className="btn-primary" style={{ width: 'auto' }} onClick={() => setIsEditing(true)}>
                            <i className="fa-solid fa-pen"></i> Modifier le dossier
                        </button>
                    )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '30px' }}>
                    
                    {/* COLONNE GAUCHE : État civil (Vue ou Formulaire) */}
                    <div className="form-container" style={{ margin: 0, height: 'fit-content' }}>
                        <h3 style={{ borderBottom: '2px solid #e2e8f0', paddingBottom: '10px', marginBottom: '20px', color: '#1e293b' }}>
                            <i className="fa-solid fa-address-card" style={{ color: '#10b981', marginRight: '10px' }}></i> 
                            État civil
                        </h3>
                        
                        {isEditing ? (
                            <form onSubmit={handleSave}>
                                <div className="form-group" style={{ marginBottom: '10px' }}>
                                    <label>Prénom</label>
                                    <input type="text" name="first_name" className="form-input" value={formData.first_name} onChange={handleChange} required />
                                </div>
                                <div className="form-group" style={{ marginBottom: '10px' }}>
                                    <label>Nom</label>
                                    <input type="text" name="last_name" className="form-input" value={formData.last_name} onChange={handleChange} required />
                                </div>
                                <div className="form-group" style={{ marginBottom: '10px' }}>
                                    <label>Email</label>
                                    <input type="email" name="email" className="form-input" value={formData.email} onChange={handleChange} />
                                </div>
                                <div className="form-group" style={{ marginBottom: '10px' }}>
                                    <label>Téléphone</label>
                                    <input type="text" name="phone" className="form-input" value={formData.phone} onChange={handleChange} />
                                </div>
                                <div className="form-group" style={{ marginBottom: '10px' }}>
                                    <label>Date de naissance</label>
                                    <input type="date" name="date_birth" className="form-input" value={formData.date_birth} onChange={handleChange} />
                                </div>
                                
                                <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                                    <button type="submit" className="btn-primary">Enregistrer</button>
                                    <button type="button" className="btn-primary" style={{ backgroundColor: '#94a3b8' }} onClick={() => setIsEditing(false)}>Annuler</button>
                                </div>
                            </form>
                        ) : (
                            <div style={{ lineHeight: '1.8', color: '#475569' }}>
                                <p><strong style={{ color: '#1e293b' }}>Email :</strong> {patient.email || 'N/A'}</p>
                                <p><strong style={{ color: '#1e293b' }}>Tel :</strong> {patient.phone || patient.telephone || 'N/A'}</p>
                                <p><strong style={{ color: '#1e293b' }}>Né(e) le :</strong> {patient.date_birth || patient.date_naissance ? new Date(patient.date_birth || patient.date_naissance).toLocaleDateString('fr-FR') : 'N/A'}</p>
                                <p><strong style={{ color: '#1e293b' }}>Adresse :</strong> {patient.address || 'Non renseignée'}</p>
                            </div>
                        )}
                    </div>

                    {/* COLONNE DROITE : Historique Implants */}
                    <div className="table-container" style={{ margin: 0, padding: '30px' }}>
                        <h3 style={{ borderBottom: '2px solid #e2e8f0', paddingBottom: '10px', marginBottom: '20px', color: '#1e293b' }}>
                            <i className="fa-solid fa-tooth" style={{ color: '#3498db', marginRight: '10px' }}></i> 
                            Historique de Traçabilité
                        </h3>
                        <table className="modern-table">
                            <thead>
                                <tr>
                                    <th>Date</th>
                                    <th>Dent</th>
                                    <th>N° Lot</th>
                                    <th>Docs</th>
                                </tr>
                            </thead>
                            <tbody>
                                {!patient.implants || patient.implants.length === 0 ? (
                                    <tr><td colSpan="4" style={{ textAlign: 'center', padding: '20px' }}>Aucun implant tracé.</td></tr>
                                ) : (
                                    patient.implants.map((imp, idx) => (
                                        <tr key={idx}>
                                            <td>{new Date(imp.date_treatment).toLocaleDateString('fr-FR')}</td>
                                            <td>{imp.tooth_palmer_number || '-'}</td>
                                            <td><span style={{ fontFamily: 'monospace' }}>{imp.batch_number || '-'}</span></td>
                                            <td>
                                                {imp.attached_doc_url ? (
                                                    <a href={`http://localhost:5000${imp.attached_doc_url}`} target="_blank" rel="noreferrer" style={{ color: '#10b981', fontSize: '18px' }} title="Voir le PDF">
                                                        <i className="fa-solid fa-file-pdf"></i>
                                                    </a>
                                                ) : '-'}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}