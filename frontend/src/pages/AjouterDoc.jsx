import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, useToast } from '../components/primitives';
import { DocVerificationBadge } from '../components/DocVerification';
import { API_URL } from '../lib/api';

export default function AjouterDocuments({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [patients, setPatients] = useState([]);
  const [poses, setPoses] = useState([]);
  const [posesLoading, setPosesLoading] = useState(false);
  const [formData, setFormData] = useState({ id_patient: '', pose_id: '', type_document: 'Certificat de Lot' });
  const [fichier, setFichier] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [verification, setVerification] = useState(null);

  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/api/patients`, {
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        });
        if (res.ok) setPatients(await res.json());
      } catch (err) {
        console.error('Erreur chargement patients', err);
      }
    };
    fetchPatients();
  }, []);

  // Charge les poses du patient sélectionné — exclut les anciennes lignes "Doc importé"
  useEffect(() => {
    if (!formData.id_patient) {
      setPoses([]);
      return;
    }
    const fetchPoses = async () => {
      setPosesLoading(true);
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/api/patients/${formData.id_patient}`, {
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          const vraiePoses = (data.implants || []).filter(p => p.comment !== 'Doc importé');
          setPoses(vraiePoses);
          setFormData(prev => ({ ...prev, pose_id: '' }));
        }
      } catch (err) {
        console.error('Erreur chargement poses', err);
      } finally {
        setPosesLoading(false);
      }
    };
    fetchPoses();
  }, [formData.id_patient]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fichier || !formData.id_patient || !formData.pose_id) {
      push('Veuillez sélectionner un patient, un implant et un fichier', { tone: 'warn' });
      return;
    }
    setIsUploading(true);

    const data = new FormData();
    data.append('fichier', fichier);
    data.append('id_patient', formData.id_patient);
    data.append('pose_id', formData.pose_id);
    data.append('type_document', formData.type_document);

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/api/upload-document`, {
        credentials: 'include',
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: data,
      });

      if (response.ok) {
        const data = await response.json().catch(() => ({}));
        if (data.verification) {
          setVerification(data.verification);
          // Si vérification problématique, on reste sur la page pour montrer le détail.
          if (data.verification.status === 'incoherent') {
            push("Document ajouté, mais incohérence détectée — vérifiez le détail.", { tone: 'warn' });
          } else {
            push('Document ajouté avec succès', { tone: 'success' });
            setTimeout(() => navigate('/tracabilite'), 1500);
          }
        } else {
          push('Document ajouté avec succès', { tone: 'success' });
          navigate('/tracabilite');
        }
      } else {
        push("Erreur lors de l'envoi", { tone: 'danger' });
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
        {verification && (
          <Card style={{ maxWidth: 640, margin: '0 auto 16px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <div style={{
                width: 38, height: 38, borderRadius: 9, flexShrink: 0,
                background: verification.status === 'incoherent' ? 'var(--danger-bg)' : 'var(--accent-bg)',
                color: verification.status === 'incoherent' ? 'var(--danger)' : 'var(--accent)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Icon name={verification.status === 'incoherent' ? 'alert' : 'shield-check'} size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <div className="serif" style={{ fontSize: 16, fontWeight: 500, marginBottom: 4 }}>
                  {verification.status === 'incoherent'
                    ? "Incohérence détectée dans le document"
                    : verification.status === 'non_lisible' || verification.status === 'erreur'
                      ? "Document non vérifiable automatiquement"
                      : "Document vérifié"}
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '0 0 10px', lineHeight: 1.5 }}>
                  Le contenu du PDF a été lu et comparé aux informations de l'implant. Survolez le badge pour voir les détails.
                </p>
                <DocVerificationBadge verification={verification} />
              </div>
            </div>
          </Card>
        )}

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
              <label style={labelStyle}>Implant concerné</label>
              <select
                value={formData.pose_id}
                onChange={(e) => setFormData({ ...formData, pose_id: e.target.value })}
                required
                disabled={!formData.id_patient || posesLoading}
                style={selectStyle}
              >
                <option value="">
                  {!formData.id_patient ? '— Sélectionnez d\'abord un patient —'
                    : posesLoading ? 'Chargement…'
                    : poses.length === 0 ? 'Aucun implant pour ce patient'
                    : '— Sélectionner un implant —'}
                </option>
                {poses.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.batch_number || 'Lot ?'} · dent {p.tooth_palmer_number || '?'} · {p.date_treatment ? new Date(p.date_treatment).toLocaleDateString('fr-FR') : 'date ?'}
                  </option>
                ))}
              </select>
              {formData.id_patient && !posesLoading && poses.length === 0 && (
                <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 6 }}>
                  Ajoutez d'abord une pose d'implant pour ce patient avant d'y attacher un document.
                </p>
              )}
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
