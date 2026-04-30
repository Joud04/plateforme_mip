import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, useToast } from '../components/primitives';

export default function AjouterDocuments({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [patients, setPatients] = useState([]);
  const [formData, setFormData] = useState({ id_patient: '', type_document: 'Certificat de Lot' });
  const [fichier, setFichier] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch('http://localhost:5000/api/patients', {
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        });
        if (res.ok) setPatients(await res.json());
      } catch (err) {
        console.error('Erreur chargement patients', err);
      }
    };
    fetchPatients();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fichier || !formData.id_patient) {
      push('Veuillez sélectionner un patient et un fichier', { tone: 'warn' });
      return;
    }
    setIsUploading(true);

    const data = new FormData();
    data.append('fichier', fichier);
    data.append('id_patient', formData.id_patient);
    data.append('type_document', formData.type_document);

    try {
      const token = localStorage.getItem('token');
      const response = await fetch('http://localhost:5000/api/upload-document', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: data,
      });

      if (response.ok) {
        push('Document ajouté avec succès', { tone: 'success' });
        navigate('/tracabilite');
      } else {
        push('Erreur lors de l\'envoi', { tone: 'danger' });
      }
    } catch (error) {
      console.error('Erreur réseau', error);
      push('Impossible de joindre le serveur', { tone: 'danger' });
    } finally {
      setIsUploading(false);
    }
  };

  const labelStyle = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 };
  const selectStyle = {
    width: '100%', padding: '10px 12px',
    background: 'var(--surface)', color: 'var(--ink-1)',
    border: '1px solid var(--border-2)', borderRadius: 8,
    fontSize: 13, outline: 'none', height: 38,
  };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        breadcrumbs={['Traçabilité', 'Ajouter un document']}
        title="Ajouter un document de traçabilité"
        subtitle="Importez un PDF, certificat de lot ou fiche de pose au dossier d'un patient"
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate(-1)}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32 }}>
        <Card style={{ maxWidth: 640, margin: '0 auto' }}>
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle}>Patient concerné</label>
              <select value={formData.id_patient} onChange={(e) => setFormData({ ...formData, id_patient: e.target.value })} required style={selectStyle}>
                <option value="">— Sélectionner un patient —</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: 18 }}>
              <label style={labelStyle}>Type de document</label>
              <select value={formData.type_document} onChange={(e) => setFormData({ ...formData, type_document: e.target.value })} style={selectStyle}>
                <option value="Certificat de Lot">Certificat de Lot</option>
                <option value="Fiche de Pose">Fiche de Pose</option>
                <option value="Carte Patient">Carte Patient d'Implant</option>
                <option value="Autre">Autre document médical</option>
              </select>
            </div>

            <div style={{
              marginBottom: 24,
              border: '2px dashed var(--border-2)', borderRadius: 'var(--radius)',
              padding: 32, textAlign: 'center',
              background: 'var(--surface-2)', position: 'relative',
              transition: 'border-color .15s, background .15s',
            }}>
              <Icon name="upload" size={32} stroke="var(--ink-3)" />
              <p style={{ margin: '12px 0 0', color: 'var(--ink-2)', fontSize: 13, fontWeight: 500 }}>
                {fichier ? fichier.name : 'Cliquez pour sélectionner un fichier'}
              </p>
              <p style={{ margin: '4px 0 0', color: 'var(--ink-3)', fontSize: 11.5 }}>
                Formats acceptés : PDF, JPG, PNG
              </p>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setFichier(e.target.files[0])}
                style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
                required
              />
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <Button type="submit" disabled={isUploading} leading={<Icon name="check" size={14} />} style={{ flex: 1 }}>
                {isUploading ? 'Envoi en cours…' : 'Enregistrer le document'}
              </Button>
              <Button type="button" variant="secondary" onClick={() => navigate(-1)}>Annuler</Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
