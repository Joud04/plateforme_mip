import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Avatar, Input, IconButton, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

const PAGE_SIZE = 20;

export default function Patients({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [patients, setPatients] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState([]);
  const [tri, setTri] = useState('recent'); // 'recent' | 'alpha'
  const [page, setPage] = useState(1);
  const [importEnCours, setImportEnCours] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const fetchPatients = async () => {
      try {
        const token = localStorage.getItem('token');
        const reponse = await fetch(`${API_URL}/api/patients`, {
          credentials: 'include',
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (reponse.ok) {
          const data = await reponse.json();
          setPatients(data);
        }
      } catch (error) {
        console.error('Erreur réseau :', error);
      } finally {
        setChargement(false);
      }
    };
    fetchPatients();
  }, []);

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Êtes-vous sûr de vouloir supprimer le dossier de ${name} ?`)) return;
    const token = localStorage.getItem('token');
    const res = await fetch(`${API_URL}/api/patients/${id}`, {
      credentials: 'include',
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` },
    });
    if (res.ok) {
      setPatients(patients.filter((p) => p.id !== id));
      push('Dossier supprimé', { tone: 'success' });
    } else {
      push('Suppression impossible', { tone: 'danger' });
    }
  };

  const filtered = patients
    .filter((p) => {
      if (!q) return true;
      const haystack = [p.first_name, p.last_name, p.email, p.id].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q.toLowerCase());
    })
    .sort((a, b) => {
      if (tri === 'alpha') {
        return `${a.last_name || ''}`.localeCompare(`${b.last_name || ''}`, 'fr');
      }
      return (b.id || 0) - (a.id || 0); // 'recent' = id décroissant
    });

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const debut = (pageSafe - 1) * PAGE_SIZE;
  const fin = debut + PAGE_SIZE;
  const visibles = filtered.slice(debut, fin);

  // Reset page si la recherche change
  useEffect(() => { setPage(1); }, [q, tri]);

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  // ✉️ Email groupé via mailto: avec les patients sélectionnés en BCC
  const envoyerEmailGroupe = () => {
    const emails = patients.filter((p) => selected.includes(p.id) && p.email).map((p) => p.email);
    if (emails.length === 0) {
      push("Aucun email disponible parmi les patients sélectionnés.", { tone: 'warn' });
      return;
    }
    const url = `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${encodeURIComponent('Information importante')}`;
    window.location.href = url;
  };

  // 📥 Export CSV de la sélection (ou de tout si rien n'est sélectionné)
  const exporterCSV = () => {
    const cibles = selected.length > 0 ? patients.filter((p) => selected.includes(p.id)) : filtered;
    if (cibles.length === 0) {
      push("Aucun patient à exporter.", { tone: 'warn' });
      return;
    }
    const lignes = [
      ['ID', 'Civilité', 'Prénom', 'Nom', 'Email', 'Téléphone', 'Date naissance', 'Adresse', 'Ville', 'CP'],
      ...cibles.map((p) => [
        p.id, p.civility || '', p.first_name || '', p.last_name || '',
        p.email || '', p.phone || '',
        p.date_birth ? String(p.date_birth).slice(0, 10) : '',
        p.address || '', p.city || '', p.zip_code || '',
      ]),
    ];
    const csv = lignes.map((r) => r.map((c) => {
      const s = String(c).replaceAll('"', '""');
      return /[",;\n]/.test(s) ? `"${s}"` : s;
    }).join(';')).join('\n');
    const blob = new Blob(["﻿" + csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `patients-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    push(`${cibles.length} patient(s) exporté(s).`, { tone: 'success' });
  };

  // 📤 Import CSV : parse + POST chaque ligne via /api/patients
  const onCsvFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permettre de re-sélectionner le même fichier ensuite
    if (!file) return;
    setImportEnCours(true);
    try {
      const texte = await file.text();
      // Parser ; ou , comme séparateur
      const sep = texte.includes(';') ? ';' : ',';
      const lignes = texte.split(/\r?\n/).filter((l) => l.trim());
      const entetes = lignes.shift().split(sep).map((s) => s.trim().toLowerCase().replace(/^"|"$/g, ''));
      const idx = (n) => entetes.indexOf(n);
      const iPrenom = idx('prénom') !== -1 ? idx('prénom') : idx('prenom');
      const iNom = idx('nom');
      const iEmail = idx('email');
      const iTel = idx('téléphone') !== -1 ? idx('téléphone') : idx('telephone');
      const iDate = idx('date naissance') !== -1 ? idx('date naissance') : idx('date_naissance');
      if (iPrenom === -1 || iNom === -1) {
        push("CSV invalide : colonnes 'Prénom' et 'Nom' obligatoires.", { tone: 'danger' });
        return;
      }
      const token = localStorage.getItem('token');
      let ok = 0, fail = 0;
      for (const ligne of lignes) {
        const cols = ligne.split(sep).map((s) => s.replace(/^"|"$/g, '').trim());
        const payload = {
          prenom: cols[iPrenom],
          nom: cols[iNom],
          email: iEmail !== -1 ? cols[iEmail] : '',
          telephone: iTel !== -1 ? cols[iTel] : '',
          date_naissance: iDate !== -1 ? cols[iDate] : '',
          civility: '1',
        };
        if (!payload.prenom || !payload.nom) { fail++; continue; }
        try {
          const res = await fetch(`${API_URL}/api/patients`, {
            credentials: 'include',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify(payload),
          });
          if (res.ok) ok++; else fail++;
        } catch {
          fail++;
        }
      }
      push(`Import terminé : ${ok} patient(s) ajouté(s)${fail ? ', ' + fail + ' échec(s)' : ''}.`, { tone: ok > 0 ? 'success' : 'warn' });
      // Recharger la liste
      const res2 = await fetch(`${API_URL}/api/patients`, { credentials: 'include', headers: { 'Authorization': `Bearer ${token}` } });
      if (res2.ok) setPatients(await res2.json());
    } catch (err) {
      console.error(err);
      push("Erreur lors de l'import CSV.", { tone: 'danger' });
    } finally {
      setImportEnCours(false);
    }
  };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Patients"
        subtitle={`${patients.length} dossier${patients.length > 1 ? 's' : ''}`}
        breadcrumbs={['Espace clinique', 'Patients']}
        actions={
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={onCsvFile}
              style={{ display: 'none' }}
            />
            <Button
              variant="secondary"
              leading={<Icon name="upload" size={13} />}
              onClick={() => fileInputRef.current?.click()}
              disabled={importEnCours}
            >
              {importEnCours ? 'Import…' : 'Importer CSV'}
            </Button>
            <Button leading={<Icon name="plus" size={14} />} onClick={() => navigate('/ajouter-patient')}>Nouveau patient</Button>
          </>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
          <Input
            value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un patient (Nom, ID, Email)…"
            leading={<Icon name="search" size={14} />}
            style={{ width: 320 }}
          />
          <Button
            variant="secondary"
            leading={<Icon name="filter" size={13} />}
            onClick={() => setTri((t) => (t === 'recent' ? 'alpha' : 'recent'))}
            title="Changer le tri"
          >
            Tri : {tri === 'recent' ? 'Récents' : 'A → Z'}
          </Button>
        </div>

        {selected.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 8 }}>
            <Icon name="check-circle" size={14} stroke="var(--accent)" />
            <div style={{ fontSize: 12.5, color: 'var(--ink-1)', fontWeight: 500 }}>
              {selected.length} patient{selected.length > 1 ? 's' : ''} sélectionné{selected.length > 1 ? 's' : ''}
            </div>
            <Button variant="ghost" size="sm" leading={<Icon name="mail" size={12} />} onClick={envoyerEmailGroupe}>Email groupé</Button>
            <Button variant="ghost" size="sm" leading={<Icon name="download" size={12} />} onClick={exporterCSV}>Exporter</Button>
            <div style={{ flex: 1 }} />
            <button onClick={() => setSelected([])} style={{ background: 'none', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', fontSize: 12 }}>Tout désélectionner</button>
          </div>
        )}

        <Card padded={false}>
          <div style={{
            display: 'grid',
            gridTemplateColumns: '36px 80px 2fr 2fr 1fr 110px',
            padding: '12px 20px',
            fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface-2)',
          }}>
            <div>
              <input type="checkbox" style={{ accentColor: 'var(--accent)' }}
                checked={selected.length === filtered.length && filtered.length > 0}
                onChange={(e) => setSelected(e.target.checked ? filtered.map((p) => p.id) : [])} />
            </div>
            <div>ID</div>
            <div>Patient</div>
            <div>Email</div>
            <div>Téléphone</div>
            <div style={{ textAlign: 'right' }}>Actions</div>
          </div>

          {chargement ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>
              Chargement des données…
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>
              Aucun patient trouvé.
            </div>
          ) : visibles.map((p, i) => {
            const fullName = `${p.first_name || ''} ${p.last_name || ''}`.trim() || 'Sans nom';
            return (
              <div key={p.id}
                onClick={() => navigate(`/patients/${p.id}`)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '36px 80px 2fr 2fr 1fr 110px',
                  padding: '14px 20px',
                  fontSize: 13, color: 'var(--ink-1)',
                  borderBottom: i === visibles.length - 1 ? 'none' : '1px solid var(--border)',
                  cursor: 'pointer', alignItems: 'center',
                  transition: 'background .12s',
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-2)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <div onClick={(e) => { e.stopPropagation(); toggle(p.id); }}>
                  <input type="checkbox" checked={selected.includes(p.id)} onChange={() => {}} style={{ accentColor: 'var(--accent)' }} />
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>#{p.id}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <Avatar name={fullName} size={28} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fullName}</div>
                    {p.date_birth && (
                      <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>né(e) {String(p.date_birth).slice(0, 10)}</div>
                    )}
                  </div>
                </div>
                <div style={{ color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12.5 }}>{p.email || '—'}</div>
                <div className="num" style={{ color: 'var(--ink-2)', fontSize: 12.5 }}>{p.phone || '—'}</div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                  <IconButton tooltip="Ouvrir dossier" onClick={() => navigate(`/patients/${p.id}`)}><Icon name="folder" size={14} /></IconButton>
                  <IconButton tooltip="Modifier" onClick={() => navigate(`/patients/${p.id}?edit=true`)}><Icon name="edit" size={14} /></IconButton>
                  <IconButton tooltip="Supprimer" onClick={() => handleDelete(p.id, fullName)}><Icon name="trash" size={14} /></IconButton>
                </div>
              </div>
            );
          })}

          <div style={{ padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-3)', borderTop: '1px solid var(--border)' }}>
            <div>
              Affichage <span className="num">{filtered.length === 0 ? 0 : debut + 1}–{Math.min(fin, filtered.length)}</span> sur <span className="num">{filtered.length}</span>
              {filtered.length !== patients.length && <span> (filtré de {patients.length})</span>}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="num" style={{ marginRight: 8 }}>Page {pageSafe} / {totalPages}</span>
              <Button
                variant="secondary"
                size="sm"
                leading={<Icon name="arrow-left" size={12} />}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={pageSafe <= 1}
              >Précédent</Button>
              <Button
                variant="secondary"
                size="sm"
                trailing={<Icon name="arrow-right" size={12} />}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={pageSafe >= totalPages}
              >Suivant</Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
