import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, Badge, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';
import useBarcodeScanner from '../lib/useBarcodeScanner';
import { choisirCodeRecherche } from '../lib/gs1';

export default function ScannerImplant({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();
  const [codeScan, setCodeScan] = useState('');
  const [scannerActif, setScannerActif] = useState(true);
  const [dernierScan, setDernierScan] = useState(null); // { code, gs1, when }
  const [resultats, setResultats] = useState(null);
  const [recherche, setRecherche] = useState(false);

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

  const lancerRecherche = async (codeBrut) => {
    if (!codeBrut) return;

    // 📦 Si on reconnaît du GS1 (Datamatrix UDI), on extrait la clé la plus précise.
    const { code, gs1 } = choisirCodeRecherche(codeBrut);
    setDernierScan({ code: codeBrut, gs1, when: Date.now() });
    setCodeScan(code);

    setRecherche(true);
    setResultats(null);
    try {
      const token = localStorage.getItem('token');
      const reponse = await fetch(`${API_URL}/api/scan/${encodeURIComponent(code)}`, {
        credentials: 'include',
        headers: { 'Authorization': `Bearer ${token}` },
      });

      if (reponse.ok) {
        const data = await reponse.json();
        setResultats(data);
        push(`${data.length} résultat(s) trouvé(s)`, { tone: 'success' });
      } else if (reponse.status === 404) {
        setResultats([]);
        push("Aucun implant correspondant", { tone: 'warn' });
      } else {
        push('Erreur lors de la recherche', { tone: 'danger' });
      }
    } catch (err) {
      console.error('Erreur scan :', err);
      push('Impossible de joindre le serveur', { tone: 'danger' });
    } finally {
      setRecherche(false);
    }
  };

  // 🔌 Wedge clavier : intercepte les rafales rapides du scanner Bluetooth HID.
  useBarcodeScanner((codeBrut) => {
    lancerRecherche(codeBrut);
  }, { actif: scannerActif });

  const handleManualSubmit = (e) => {
    e.preventDefault();
    lancerRecherche(codeScan.trim());
  };

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        breadcrumbs={['Traçabilité', 'Scanner']}
        title="Scanner un implant"
        subtitle="Utilisez votre douchette Bluetooth ou saisissez le code manuellement"
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate(-1)}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16, maxWidth: 980, margin: '0 auto' }}>

          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Lecture optique</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Douchette Bluetooth</div>
            </div>
            <p style={{ color: 'var(--ink-3)', fontSize: 13, marginBottom: 18 }}>
              Scannez le code-barres ou le Datamatrix UDI de la boîte d'implant — le résultat s'affiche automatiquement.
            </p>

            <div style={{
              width: '100%', height: 260, borderRadius: 12,
              position: 'relative', overflow: 'hidden',
              background: scannerActif
                ? 'linear-gradient(135deg, oklch(0.20 0.04 165), oklch(0.16 0.012 240))'
                : 'linear-gradient(135deg, oklch(0.20 0.012 240), oklch(0.16 0.012 240))',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: '1px solid var(--border)',
            }}>
              {scannerActif ? (
                <>
                  <div style={{ position: 'absolute', width: 220, height: 130, border: '2px solid rgba(180, 220, 200, 0.85)', borderRadius: 10 }} />
                  <div style={{
                    position: 'absolute', width: 220, height: 2,
                    background: '#9ee5c5', boxShadow: '0 0 12px #9ee5c5',
                    top: '50%', transform: 'translateY(-50%)',
                    animation: 'scan 2s infinite alternate',
                  }} />
                  <div style={{ position: 'absolute', top: 12, left: 14, fontSize: 10.5, fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.7)', letterSpacing: '0.08em' }}>SCANNER · LIVE</div>
                  <div style={{ position: 'absolute', bottom: 12, right: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 6, height: 6, borderRadius: 999, background: '#9ee5c5', animation: 'pulse 1.6s infinite' }} />
                    <span className="mono" style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.7)' }}>EN ATTENTE</span>
                  </div>
                  {dernierScan && (
                    <div style={{
                      position: 'absolute', top: 12, right: 14,
                      fontFamily: 'var(--font-mono)', fontSize: 10.5,
                      color: 'rgba(180, 220, 200, 0.95)',
                      background: 'rgba(0,0,0,0.35)', padding: '4px 8px', borderRadius: 6,
                      maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      ✓ {dernierScan.code}
                    </div>
                  )}
                  {dernierScan?.gs1 && (
                    <div style={{
                      position: 'absolute', bottom: 12, left: 14,
                      fontFamily: 'var(--font-mono)', fontSize: 10,
                      color: 'rgba(255,255,255,0.7)',
                      background: 'rgba(0,0,0,0.35)', padding: '4px 8px', borderRadius: 6,
                    }}>
                      GS1 reconnu
                      {dernierScan.gs1.ean14 && ` · EAN ${dernierScan.gs1.ean14}`}
                      {dernierScan.gs1.lot && ` · Lot ${dernierScan.gs1.lot}`}
                      {dernierScan.gs1.peremption && ` · Exp ${dernierScan.gs1.peremption}`}
                    </div>
                  )}
                </>
              ) : (
                <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>Scanner désactivé</p>
              )}
            </div>

            <div style={{ marginTop: 18 }}>
              <Button
                onClick={() => setScannerActif(!scannerActif)}
                variant={scannerActif ? 'danger' : 'primary'}
                leading={<Icon name={scannerActif ? 'x' : 'qr'} size={13} />}
              >
                {scannerActif ? 'Désactiver le scanner' : 'Activer le scanner'}
              </Button>
            </div>
          </Card>

          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Alternative</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Saisie manuelle</div>
            </div>
            <p style={{ color: 'var(--ink-3)', fontSize: 13, marginBottom: 18 }}>
              En cas d'échec de lecture, saisissez les informations manuellement.
            </p>

            <form onSubmit={handleManualSubmit}>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
                EAN14, référence ou numéro de lot
              </label>
              <Input
                autoFocus
                value={codeScan}
                onChange={(e) => setCodeScan(e.target.value)}
                placeholder="Ex: 03701045... ou L123456789"
                leading={<Icon name="qr" size={14} />}
                required
                style={{ marginBottom: 16 }}
              />
              <Button type="submit" leading={<Icon name="search" size={13} />} style={{ width: '100%' }} disabled={recherche}>
                {recherche ? 'Recherche…' : "Rechercher l'implant"}
              </Button>
            </form>
          </Card>
        </div>

        {/* Résultats de la recherche */}
        {resultats !== null && (
          <div style={{ maxWidth: 980, margin: '24px auto 0' }}>
            <Card padded={false}>
              <div style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: resultats.length > 0 ? '1px solid var(--border)' : 'none' }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Résultats</div>
                  <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2 }}>
                    {resultats.length} implant(s) trouvé(s)
                  </div>
                </div>
                {resultats.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => navigate('/biomateriaux')}>Voir le catalogue →</Button>
                )}
              </div>

              {resultats.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: 'var(--ink-3)' }}>
                  Aucun implant ne correspond à ce code.
                </div>
              ) : (
                <div style={{
                  display: 'grid', gridTemplateColumns: '1fr 1.6fr 1fr 1fr 1fr 90px',
                  padding: '12px 20px',
                  fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
                  borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
                }}>
                  <div>Référence</div>
                  <div>Description</div>
                  <div>EAN14</div>
                  <div>Lot</div>
                  <div>Péremption</div>
                  <div>Stock</div>
                </div>
              )}

              {resultats.map((r, i) => (
                <div key={i} style={{
                  display: 'grid', gridTemplateColumns: '1fr 1.6fr 1fr 1fr 1fr 90px',
                  padding: '14px 20px', fontSize: 13, alignItems: 'center',
                  borderBottom: i === resultats.length - 1 ? 'none' : '1px solid var(--border)',
                }}>
                  <div className="mono" style={{ fontWeight: 500 }}>{r.reference_implant || '—'}</div>
                  <div style={{ color: 'var(--ink-2)', fontSize: 12.5 }}>{r.description || '—'}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>{r.EAN14 || '—'}</div>
                  <div className="mono" style={{ fontSize: 12 }}>{r.lot || '—'}</div>
                  <div className="num" style={{ fontSize: 12, color: 'var(--ink-2)' }}>{formatDate(r.peremption)}</div>
                  <div>
                    {r.quantite_stock == null ? (
                      <Badge tone="default">—</Badge>
                    ) : r.quantite_stock === 0 ? (
                      <Badge tone="danger" dot>Rupture</Badge>
                    ) : r.quantite_stock <= 5 ? (
                      <Badge tone="warn" dot>{r.quantite_stock}</Badge>
                    ) : (
                      <Badge tone="accent" dot>{r.quantite_stock}</Badge>
                    )}
                  </div>
                </div>
              ))}
            </Card>
          </div>
        )}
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
