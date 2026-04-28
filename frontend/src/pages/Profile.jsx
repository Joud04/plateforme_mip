import React, { useState, useEffect } from 'react';
import Header from '../components/Header';
import { useNavigate } from 'react-router-dom';

export default function Profile() {
    const navigate = useNavigate();
    const [profile, setProfile] = useState(null);
    const [isSaving, setIsSaving] = useState(false);
    const [showPassword, setShowPassword] = useState(false); // Gérer l'affichage du mot de passe

    const user = JSON.parse(localStorage.getItem('user'));

    useEffect(() => {
        const token = localStorage.getItem('token');
        fetch('http://localhost:5000/api/user/profile', {
            headers: { 
                'user-info': JSON.stringify(user),
                'Authorization': `Bearer ${token}` // 🌟 AJOUT DU TOKEN
            }
        })
        .then(res => res.json())
        .then(data => {
            // On ajoute un champ password vide par défaut
            setProfile({ ...data, password: '' });
        });
    }, []);

    const handleSave = async (e) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            const token = localStorage.getItem('token'); // 🌟 AJOUT
            const res = await fetch('http://localhost:5000/api/user/profile', {
                method: 'PUT',
                headers: { 
                    'Content-Type': 'application/json',
                    'user-info': JSON.stringify(user),
                    'Authorization': `Bearer ${token}` // 🌟 AJOUT DU TOKEN
                },
                body: JSON.stringify(profile)
            });

            if (res.ok) {
                // Mettre à jour le localStorage si le nom/email change
                const updatedUser = { ...user, username: profile.username, email: profile.email };
                localStorage.setItem('user', JSON.stringify(updatedUser));
                
                alert("Profil mis à jour avec succès !");
                window.location.reload(); 
            } else {
                alert("Erreur lors de la sauvegarde.");
            }
        } catch (err) {
            alert("Impossible de joindre le serveur.");
        } finally {
            setIsSaving(false);
        }
    };

    if (!profile) return <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>Chargement des données...</div>;

    return (
        <div style={{ backgroundColor: '#F3F5F7', minHeight: '100vh' }}>
            <Header title="Mon Profil" />
            
            <div style={{ padding: '0 40px' }}>
                <button className="btn-back" onClick={() => navigate(-1)}>
                    <i className="fa-solid fa-arrow-left"></i> Retour
                </button>

                <div className="form-container" style={{ maxWidth: '650px', margin: '0 auto', padding: '40px', borderRadius: '16px', boxShadow: '0 4px 15px rgba(0,0,0,0.03)' }}>
                    
                    <div style={{ display: 'flex', alignItems: 'center', marginBottom: '30px', borderBottom: '1px solid #e2e8f0', paddingBottom: '20px' }}>
                        <div style={{ width: '60px', height: '60px', borderRadius: '50%', backgroundColor: '#10b981', color: 'white', display: 'flex', justifyContent: 'center', alignItems: 'center', fontSize: '24px', fontWeight: 'bold', marginRight: '20px' }}>
                            {profile.username ? profile.username.charAt(0).toUpperCase() : 'U'}
                        </div>
                        <div>
                            <h2 style={{ margin: 0, color: '#1e293b', fontSize: '22px' }}>Paramètres du compte</h2>
                            <p style={{ margin: 0, color: '#64748b', fontSize: '14px' }}>Gérez vos informations personnelles et de sécurité.</p>
                        </div>
                    </div>

                    <form onSubmit={handleSave}>
                        <h3 style={{ fontSize: '16px', color: '#475569', marginBottom: '15px' }}>
                            <i className="fa-solid fa-user" style={{ marginRight: '8px', color: '#06b6d4' }}></i> Informations Générales
                        </h3>
                        
                        <div className="form-grid">
                            <div className="form-group">
                                <label>Nom complet d'utilisateur</label>
                                <input className="form-input" value={profile.username || ''} onChange={e => setProfile({...profile, username: e.target.value})} required />
                            </div>
                            <div className="form-group">
                                <label>Email de connexion</label>
                                <input type="email" className="form-input" value={profile.email || ''} onChange={e => setProfile({...profile, email: e.target.value})} required />
                            </div>
                        </div>

                        <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '25px 0' }} />

                        <h3 style={{ fontSize: '16px', color: '#475569', marginBottom: '15px' }}>
                            <i className="fa-solid fa-shield-halved" style={{ marginRight: '8px', color: '#10b981' }}></i> Sécurité
                        </h3>

                        <div className="form-group" style={{ position: 'relative', maxWidth: '100%' }}>
                            <label>Nouveau mot de passe</label>
                            <input 
                                type={showPassword ? "text" : "password"} 
                                className="form-input" 
                                placeholder="•••••••• (Laissez vide pour ne rien changer)"
                                value={profile.password || ''} 
                                onChange={e => setProfile({...profile, password: e.target.value})} 
                                style={{ paddingRight: '45px' }}
                            />
                            <i 
                                className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`} 
                                onClick={() => setShowPassword(!showPassword)}
                                style={{ 
                                    position: 'absolute', right: '15px', top: '38px', 
                                    cursor: 'pointer', color: '#94a3b8', fontSize: '16px' 
                                }}
                                title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                            ></i>
                        </div>

                        <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '25px 0' }} />

                        <h3 style={{ fontSize: '16px', color: '#475569', marginBottom: '15px' }}>
                            <i className="fa-solid fa-stethoscope" style={{ marginRight: '8px', color: '#f59e0b' }}></i> 
                            Informations {profile.type === 'docteur' ? 'Professionnelles' : 'Personnelles'}
                        </h3>
                        
                        {profile.type === 'docteur' ? (
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Civilité</label>
                                    <select className="form-input" value={profile.civility || '1'} onChange={e => setProfile({...profile, civility: e.target.value})}>
                                        <option value="1">Dr.</option>
                                        <option value="2">Pr.</option>
                                        <option value="3">M.</option>
                                        <option value="4">Mme</option>
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Numéro RPPS / Ordre</label>
                                    <input className="form-input" value={profile.medical_assoc_number || ''} onChange={e => setProfile({...profile, medical_assoc_number: e.target.value})} />
                                </div>
                            </div>
                        ) : (
                            <div className="form-group" style={{ maxWidth: '50%' }}>
                                <label>Téléphone</label>
                                <input className="form-input" value={profile.phone || ''} onChange={e => setProfile({...profile, phone: e.target.value})} />
                            </div>
                        )}
                        
                        <div style={{ marginTop: '35px', display: 'flex', justifyContent: 'flex-end' }}>
                            <button type="submit" className="btn-primary" disabled={isSaving} style={{ width: 'auto', padding: '12px 30px' }}>
                                {isSaving ? (
                                    <span><i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '8px' }}></i> Enregistrement...</span>
                                ) : (
                                    <span><i className="fa-solid fa-check" style={{ marginRight: '8px' }}></i> Mettre à jour mon profil</span>
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}