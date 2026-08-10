import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Input, Badge, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';
import useBarcodeScanner from '../lib/useBarcodeScanner';
import { parserQR, LIBELLES_CHAMPS } from '../lib/qrPayload';

// 📷 Page "Scanner réception" — flow QR code :
//    1. La douchette envoie le contenu décodé (texte clavier HID).
//    2. parserQR() détecte le format (JSON / URL / GS1 / clé=valeur) et extrait
//       les champs (référence, EAN14, lot, péremption, etc.).
//    3. On affiche TOUS les champs reconnus + le texte brut (pour traçabilité).
//    4. Auto-recherche dans le catalogue par EAN14 ou référence → pré-sélection.
//    5. Formulaire "Ajouter à mon stock" pré-rempli, éditable, envoyé sur
//       POST /api/biomateriaux/stock (cloisonné par cabinet côté backend).
export default function ScannerImplant({ onOpenCmdK }) {
  const navigate = useNavigate();
  const { push } = useToast();

  // 🔎 Catalogue d'implants chargé au mount (pour l'auto-match + la liste déroulante).
  const [catalogue, setCatalogue] = useState([]);
  const [catalogueChargement, setCatalogueChargement] = useState(true);

  const [codeManuel, setCodeManuel] = useState('');
  const [scannerActif, setScannerActif] = useState(true);

  // Résultat du dernier scan : { format, champs, extra, brut } | null
  const [donneesScan, setDonneesScan] = useState(null);
  const [horodatageScan, setHorodatageScan] = useState(null);

  // 📦 État du formulaire d'ajout au stock (pré-rempli depuis donneesScan).
  const [formStock, setFormStock] = useState({
    f_sysimplant: '',
    batch_number: '',
    expiry_date: '',
    quantity: '1',
    comment: '',
  });
  const [envoiStock, setEnvoiStock] = useState(false);

  // 🆕 Mode "Créer un implant à la volée" — activé quand l'EAN14 est connu mais
  //    absent du catalogue. Permet au docteur d'ajouter l'implant à son catalogue
  //    ET de l'ajouter à son stock en une seule action.
  const [modeCreation, setModeCreation] = useState(false);
  const [formNouvelImplant, setFormNouvelImplant] = useState({ reference: '', summary: '', marque: '' });

  // 🔗 Relier l'implant scanné à un patient — liste des patients + modal de sélection.
  const [patients, setPatients] = useState([]);
  const [lierModalOpen, setLierModalOpen] = useState(false);
  const [patientQuery, setPatientQuery] = useState('');
  const [lierEnCours, setLierEnCours] = useState(false);

  // 📦 Le bloc « Ajouter à mon stock » est MASQUÉ par défaut : le scan sert d'abord à
  //    relier l'implant à la fiche patient (demande client). La réception au stock reste
  //    accessible via un dépliage optionnel (le flux principal de réception est GestionStock).
  const [stockOuvert, setStockOuvert] = useState(false);

  // 🔄 Charge le catalogue une fois pour pouvoir auto-matcher l'implant scanné.
  useEffect(() => {
    const charger = async () => {
      try {
        const token = localStorage.getItem('token');
        const reponse = await fetch(`${API_URL}/api/implants/catalog`, {
          credentials: 'include',
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (reponse.ok) {
          setCatalogue(await reponse.json());
        } else {
          push("Catalogue d'implants indisponible.", { tone: 'danger' });
        }
        // 🔗 Patients du praticien (pour le flow "Relier à un patient").
        const repP = await fetch(`${API_URL}/api/patients`, {
          credentials: 'include',
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (repP.ok) setPatients(await repP.json());
      } catch {
        push("Impossible de charger le catalogue.", { tone: 'danger' });
      } finally {
        setCatalogueChargement(false);
      }
    };
    charger();
  }, [push]);

  // 🎯 Tente de trouver l'implant catalogue qui correspond aux champs scannés.
  //    Priorité : EAN14 (exact) → référence (exacte, insensible à la casse).
  const trouverImplantCatalogue = (champs) => {
    if (!champs) return null;
    if (champs.ean14) {
      const t = catalogue.find((c) => (c.EAN14 || '').trim() === champs.ean14.trim());
      if (t) return t;
    }
    if (champs.reference) {
      const ref = champs.reference.trim().toLowerCase();
      const t = catalogue.find((c) => (c.reference || '').trim().toLowerCase() === ref);
      if (t) return t;
    }
    return null;
  };

  // 🚀 Traite un scan (depuis la douchette OU la saisie manuelle).
  const traiterScan = (texteBrut) => {
    if (!texteBrut) return;
    const resultat = parserQR(texteBrut);
    setDonneesScan(resultat);
    setHorodatageScan(new Date());

    // Pré-remplit le formulaire d'ajout au stock avec ce qu'on a reconnu.
    const implant = trouverImplantCatalogue(resultat.champs);
    setFormStock({
      f_sysimplant: implant ? String(implant.id) : '',
      batch_number: resultat.champs.lot || '',
      expiry_date: resultat.champs.peremption || '',
      quantity: '1',
      comment: implant ? '' : (resultat.champs.reference ? `Référence scannée : ${resultat.champs.reference}` : ''),
    });

    // Pré-remplit le formulaire "Nouvel implant" : référence depuis le scan si dispo,
    //    sinon vide (le docteur la lit sur l'étiquette). Description optionnelle.
    setFormNouvelImplant({
      reference: resultat.champs.reference || '',
      summary: resultat.champs.description || '',
      marque: resultat.champs.fournisseur || '',
    });
    //    Active le mode création si on a un EAN14 mais qu'il n'est pas catalogué.
    setModeCreation(!implant && !!resultat.champs.ean14);

    if (implant) {
      push(`Implant reconnu : ${implant.reference}`, { tone: 'success' });
    } else if (resultat.champs.ean14) {
      push("EAN14 inconnu — tu peux créer cet implant dans ton catalogue.", { tone: 'warn' });
    } else if (Object.keys(resultat.champs).length > 0) {
      push(`Données extraites (${resultat.format}). Choisis l'implant dans la liste.`, { tone: 'warn' });
    } else {
      push("QR scanné mais format non reconnu. Texte brut affiché.", { tone: 'warn' });
    }
  };

  // 🔌 Wedge clavier : intercepte les rafales rapides de la douchette HID.
  useBarcodeScanner((codeBrut) => {
    traiterScan(codeBrut);
  }, { actif: scannerActif });

  const soumettreManuel = (e) => {
    e.preventDefault();
    traiterScan(codeManuel.trim());
    setCodeManuel('');
  };

  const reinitialiser = () => {
    setDonneesScan(null);
    setHorodatageScan(null);
    setFormStock({ f_sysimplant: '', batch_number: '', expiry_date: '', quantity: '1', comment: '' });
    setFormNouvelImplant({ reference: '', summary: '', marque: '' });
    setModeCreation(false);
  };

  // 🔧 Helper : crée (ou récupère) l'implant catalogue à partir des données scannées.
  //    Retourne l'id de l'implant catalogue à utiliser pour le stock, ou null si erreur.
  const upsertImplant = async (token) => {
    const ean14 = donneesScan?.champs?.ean14;
    if (!ean14) {
      push("EAN14 manquant — impossible de créer l'implant.", { tone: 'warn' });
      return null;
    }
    if (!formNouvelImplant.reference.trim()) {
      push("Saisis la référence de l'implant (lisible sur l'étiquette à côté de \"REF\").", { tone: 'warn' });
      return null;
    }
    const reponse = await fetch(`${API_URL}/api/implants/upsert`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({
        reference: formNouvelImplant.reference.trim().slice(0, 30),
        summary: formNouvelImplant.summary.trim().slice(0, 100) || null,
        marque: formNouvelImplant.marque.trim().slice(0, 100) || null,
        EAN14: ean14,
      }),
    });
    const data = await reponse.json().catch(() => ({}));
    if (!reponse.ok) {
      push(data.message || "Erreur lors de la création de l'implant.", { tone: 'danger' });
      return null;
    }
    if (data.created) {
      push(`Implant "${data.reference}" ajouté à ton catalogue.`, { tone: 'success' });
    }
    // 🔄 Recharge le catalogue pour que la liste déroulante reflète l'ajout.
    try {
      const cat = await fetch(`${API_URL}/api/implants/catalog`, {
        credentials: 'include',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (cat.ok) setCatalogue(await cat.json());
    } catch { /* non bloquant pour l'ajout au stock */ }
    return data.id;
  };

  const ajouterAuStock = async (e) => {
    e.preventDefault();
    if (!formStock.batch_number || !formStock.expiry_date || !formStock.quantity) {
      push("Lot, péremption et quantité sont obligatoires.", { tone: 'warn' });
      return;
    }
    setEnvoiStock(true);
    try {
      const token = localStorage.getItem('token');

      // 🆕 Mode création : on upserte l'implant catalogue d'abord, on récupère son id.
      let idImplant = formStock.f_sysimplant ? parseInt(formStock.f_sysimplant, 10) : null;
      if (modeCreation) {
        const nouvelId = await upsertImplant(token);
        if (!nouvelId) { setEnvoiStock(false); return; }
        idImplant = nouvelId;
      }

      if (!idImplant) {
        push("Choisis l'implant correspondant dans la liste, ou crée-le.", { tone: 'warn' });
        setEnvoiStock(false);
        return;
      }

      const reponse = await fetch(`${API_URL}/api/biomateriaux/stock`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          f_sysimplant: idImplant,
          batch_number: formStock.batch_number,
          expiry_date: formStock.expiry_date,
          quantity: parseInt(formStock.quantity, 10),
          comment: formStock.comment || null,
        }),
      });
      const data = await reponse.json().catch(() => ({}));
      if (reponse.ok) {
        if (data.consolidated) {
          push(`Lot existant mis à jour (stock : ${data.nouvelle_quantite} unités).`, { tone: 'success' });
        } else {
          push(`Lot ajouté à ton stock (${formStock.quantity} unité${formStock.quantity > 1 ? 's' : ''}).`, { tone: 'success' });
        }
        reinitialiser();
      } else {
        push(data.message || "Erreur lors de l'ajout au stock.", { tone: 'danger' });
      }
    } catch {
      push("Impossible de joindre le serveur.", { tone: 'danger' });
    } finally {
      setEnvoiStock(false);
    }
  };

  // 🔗 Résout l'id de l'implant catalogue à relier : implant reconnu, sinon création à la
  //    volée (upsert), sinon implant choisi manuellement dans la liste. Renvoie null sinon.
  const resoudreImplantId = async (token) => {
    const match = donneesScan ? trouverImplantCatalogue(donneesScan.champs) : null;
    if (match) return match.id;
    if (modeCreation) return await upsertImplant(token);   // crée + renvoie l'id (ou null)
    if (formStock.f_sysimplant) return parseInt(formStock.f_sysimplant, 10);
    // Aucun implant résolu : on NE bloque PLUS le rattachement. La fiche de pose
    // (AjouterDoc) laissera choisir l'implant dans sa propre liste — évite le
    // message « choisir l'implant » sans liste affichée côté scanner.
    return null;
  };

  // 🔗 Relie l'implant scanné à un patient EXISTANT → ouvre la fiche de pose pré-remplie.
  const relierPatientExistant = async (patientId) => {
    setLierEnCours(true);
    try {
      const token = localStorage.getItem('token');
      const iid = await resoudreImplantId(token);
      setLierModalOpen(false);
      // Implant reconnu → pré-sélection dans la fiche de pose ; sinon on laisse la fiche
      // de pose gérer le choix de l'implant (plus de dead-end « pas de liste »).
      navigate(iid
        ? `/ajouter-documents?patient=${patientId}&implant=${iid}`
        : `/ajouter-documents?patient=${patientId}`);
    } finally {
      setLierEnCours(false);
    }
  };

  // 🔗 Relie l'implant scanné à un NOUVEAU patient → formulaire de création, puis pose.
  const relierNouveauPatient = async () => {
    setLierEnCours(true);
    try {
      const token = localStorage.getItem('token');
      const iid = await resoudreImplantId(token);
      setLierModalOpen(false);
      navigate(iid ? `/ajouter-patient?implant=${iid}` : `/ajouter-patient`);
    } finally {
      setLierEnCours(false);
    }
  };

  const patientsFiltres = patients
    .filter((p) => {
      const q = patientQuery.trim().toLowerCase();
      if (!q) return true;
      return `${p.first_name || ''} ${p.last_name || ''} ${p.email || ''}`.toLowerCase().includes(q);
    })
    .slice(0, 50);

  // 📋 Construction de la liste des champs à afficher dans le panneau "Données scannées".
  const champsAffiches = useMemo(() => {
    if (!donneesScan) return [];
    const ordre = ['reference', 'ean14', 'lot', 'peremption', 'production', 'serial', 'fournisseur', 'description'];
    return ordre
      .filter((k) => donneesScan.champs[k])
      .map((k) => ({ cle: k, libelle: LIBELLES_CHAMPS[k] || k, valeur: donneesScan.champs[k] }));
  }, [donneesScan]);

  const implantMatch = useMemo(
    () => (donneesScan ? trouverImplantCatalogue(donneesScan.champs) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [donneesScan, catalogue]
  );

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        breadcrumbs={['Gestion Stock', 'Scanner réception']}
        title="Scanner un QR code"
        subtitle="Scanne la boîte d'implant pour l'ajouter à ton stock"
        actions={<Button variant="ghost" leading={<Icon name="arrow-left" size={13} />} onClick={() => navigate(-1)}>Retour</Button>}
      />

      <div className="page-fade" style={{ padding: 32 }}>
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16, maxWidth: 980, margin: '0 auto' }}>

          {/* 📡 Zone scanner visuelle */}
          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Lecture optique</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Douchette Bluetooth · QR code</div>
            </div>
            <p style={{ color: 'var(--ink-3)', fontSize: 13, marginBottom: 18 }}>
              Pointe la douchette sur le QR code de la boîte — les informations s'affichent automatiquement.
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
                  <div style={{ position: 'absolute', width: 180, height: 180, border: '2px solid rgba(180, 220, 200, 0.85)', borderRadius: 10 }} />
                  <div style={{
                    position: 'absolute', width: 180, height: 2,
                    background: '#9ee5c5', boxShadow: '0 0 12px #9ee5c5',
                    top: '50%', transform: 'translateY(-50%)',
                    animation: 'scan 2s infinite alternate',
                  }} />
                  <div style={{ position: 'absolute', top: 12, left: 14, fontSize: 10.5, fontFamily: 'var(--font-mono)', color: 'rgba(255,255,255,0.7)', letterSpacing: '0.08em' }}>SCANNER · LIVE</div>
                  <div style={{ position: 'absolute', bottom: 12, right: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 6, height: 6, borderRadius: 999, background: '#9ee5c5', animation: 'pulse 1.6s infinite' }} />
                    <span className="mono" style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.7)' }}>EN ATTENTE</span>
                  </div>
                  {donneesScan && (
                    <div style={{
                      position: 'absolute', top: 12, right: 14,
                      fontFamily: 'var(--font-mono)', fontSize: 10.5,
                      color: 'rgba(180, 220, 200, 0.95)',
                      background: 'rgba(0,0,0,0.35)', padding: '4px 8px', borderRadius: 6,
                      maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>
                      ✓ Format : {donneesScan.format}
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

          {/* ⌨️ Saisie manuelle (fallback / tests) */}
          <Card>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Alternative</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Saisie manuelle</div>
            </div>
            <p style={{ color: 'var(--ink-3)', fontSize: 13, marginBottom: 18 }}>
              Si la lecture échoue, colle ici le contenu du QR (JSON, URL, GS1, texte…).
            </p>

            <form onSubmit={soumettreManuel}>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>
                Contenu du QR
              </label>
              <Input
                value={codeManuel}
                onChange={(e) => setCodeManuel(e.target.value)}
                placeholder='{"ref":"XYZ","lot":"L01","exp":"2027-12-31"}'
                leading={<Icon name="qr" size={14} />}
                required
                style={{ marginBottom: 16 }}
              />
              <Button type="submit" leading={<Icon name="search" size={13} />} style={{ width: '100%' }}>
                Analyser
              </Button>
            </form>
          </Card>
        </div>

        {/* 🔗 Action prioritaire : relier l'implant scanné à un patient (avant l'option stock). */}
        {donneesScan && (
          <div style={{ maxWidth: 980, margin: '24px auto 0' }}>
            <Card style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap',
              background: 'var(--accent-bg)', border: '1px solid var(--accent-border)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, flexShrink: 0, background: 'var(--surface)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="users" size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="serif" style={{ fontSize: 18, fontWeight: 500, letterSpacing: '-0.01em' }}>Relier cet implant à un patient</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2 }}>Enregistrez la pose dans le dossier d'un patient existant ou nouveau.</div>
                </div>
              </div>
              <Button size="lg" leading={<Icon name="arrow-right" size={15} />} onClick={() => { setPatientQuery(''); setLierModalOpen(true); }}>
                Relier à un patient
              </Button>
            </Card>
            <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--ink-4)', textAlign: 'center' }}>
              ou ajoutez simplement l'implant à votre stock ci-dessous.
            </div>
          </div>
        )}

        {/* 📋 Panneau "Données scannées" + 📦 formulaire d'ajout au stock */}
        {donneesScan && (
          <div className="grid-2" style={{ maxWidth: 980, margin: '16px auto 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>

            <Card padded={false}>
              <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Données scannées</div>
                  <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2 }}>
                    {champsAffiches.length} champ{champsAffiches.length > 1 ? 's' : ''} reconnu{champsAffiches.length > 1 ? 's' : ''}
                  </div>
                </div>
                <Badge tone={donneesScan.format === 'inconnu' ? 'warn' : 'accent'}>{donneesScan.format}</Badge>
              </div>

              <div style={{ padding: '14px 20px' }}>
                {champsAffiches.length === 0 ? (
                  <div style={{ color: 'var(--ink-3)', fontSize: 13, padding: '8px 0' }}>
                    Aucun champ structuré détecté. Vérifie le texte brut ci-dessous.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 14, rowGap: 10 }}>
                    {champsAffiches.map((c) => (
                      <div key={c.cle} style={{ display: 'contents' }}>
                        <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em', alignSelf: 'center' }}>{c.libelle}</div>
                        <div className="mono" style={{ fontSize: 12.5, color: 'var(--ink-1)', wordBreak: 'break-all' }}>{c.valeur}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* ✅ Détails de l'implant reconnu dans le catalogue — sans ça, « on ne voyait
                       pas les données de l'implant » après un scan qui matche une référence. */}
                {implantMatch && (
                  <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', borderRadius: 8 }}>
                    <div style={{ fontSize: 11, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600, marginBottom: 4 }}>Implant reconnu</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-1)' }}>{implantMatch.reference}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 2 }}>
                      {[implantMatch.marque, implantMatch.summary].filter(Boolean).join(' · ') || 'Aucun détail catalogue enregistré'}
                    </div>
                  </div>
                )}

                {/* Texte brut intégral (audit / debug) — replié visuellement */}
                <details style={{ marginTop: 14 }}>
                  <summary style={{ fontSize: 11, color: 'var(--ink-3)', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Texte brut du QR
                  </summary>
                  <pre style={{
                    marginTop: 8, padding: 10, background: 'var(--surface-2)', borderRadius: 6,
                    fontSize: 11, color: 'var(--ink-2)', maxHeight: 120, overflow: 'auto',
                    whiteSpace: 'pre-wrap', wordBreak: 'break-all',
                  }}>{donneesScan.brut}</pre>
                </details>

                {horodatageScan && (
                  <div style={{ marginTop: 10, fontSize: 10.5, color: 'var(--ink-4)' }}>
                    Scanné à {horodatageScan.toLocaleTimeString('fr-FR')}
                  </div>
                )}
              </div>
            </Card>

            {/* 📦 Formulaire d'ajout au stock */}
            <Card>
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Réception</div>
                <div className="serif" style={{ fontSize: 20, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Ajouter à mon stock</div>
                {implantMatch ? (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--accent)' }}>
                    ✓ Implant reconnu dans le catalogue : <strong>{implantMatch.reference}</strong>
                    {implantMatch.marque ? <> · marque <strong>{implantMatch.marque}</strong></> : null}
                  </div>
                ) : donneesScan?.champs?.ean14 ? (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--warn)' }}>
                    ⚠ EAN14 inconnu (<span className="mono">{donneesScan.champs.ean14}</span>) — crée-le ci-dessous ou choisis-en un existant.
                  </div>
                ) : (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--warn)' }}>
                    ⚠ Aucun EAN14 détecté — choisis l'implant dans la liste.
                  </div>
                )}
              </div>

              {!stockOuvert && (
                <Button type="button" variant="secondary" leading={<Icon name="package" size={13} />} onClick={() => setStockOuvert(true)} style={{ width: '100%' }}>
                  Réceptionner ce lot au stock (optionnel)
                </Button>
              )}

              {stockOuvert && (
              <form onSubmit={ajouterAuStock}>
                {/* 🔀 Toggle entre "Choisir un implant existant" et "Créer un nouvel implant" — uniquement
                    si on a un EAN14 inconnu, sinon on garde le simple select. */}
                {donneesScan?.champs?.ean14 && !implantMatch && (
                  <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8, marginBottom: 12 }}>
                    <button type="button" onClick={() => setModeCreation(true)} style={{
                      flex: 1, padding: '6px 10px', borderRadius: 6, border: 'none', cursor: 'pointer',
                      background: modeCreation ? 'var(--surface)' : 'transparent',
                      color: modeCreation ? 'var(--ink-1)' : 'var(--ink-2)',
                      fontSize: 12, fontWeight: modeCreation ? 500 : 400,
                      boxShadow: modeCreation ? 'var(--shadow-1)' : 'none',
                    }}>Créer un nouvel implant</button>
                    <button type="button" onClick={() => setModeCreation(false)} style={{
                      flex: 1, padding: '6px 10px', borderRadius: 6, border: 'none', cursor: 'pointer',
                      background: !modeCreation ? 'var(--surface)' : 'transparent',
                      color: !modeCreation ? 'var(--ink-1)' : 'var(--ink-2)',
                      fontSize: 12, fontWeight: !modeCreation ? 500 : 400,
                      boxShadow: !modeCreation ? 'var(--shadow-1)' : 'none',
                    }}>Choisir un existant</button>
                  </div>
                )}

                {modeCreation ? (
                  // 🆕 Mode "Créer un nouvel implant"
                  <>
                    <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Référence catalogue</label>
                        <Input
                          value={formNouvelImplant.reference}
                          onChange={(e) => setFormNouvelImplant({ ...formNouvelImplant, reference: e.target.value })}
                          placeholder='Lis "REF" sur l’étiquette'
                          required={modeCreation}
                          maxLength={30}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>EAN14 (auto)</label>
                        <Input value={donneesScan?.champs?.ean14 || ''} disabled />
                      </div>
                    </div>
                    <div style={{ marginBottom: 12 }}>
                      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Marque (optionnel)</label>
                      <Input
                        value={formNouvelImplant.marque}
                        onChange={(e) => setFormNouvelImplant({ ...formNouvelImplant, marque: e.target.value })}
                        placeholder="Ex: Straumann, Nobel…"
                        maxLength={100}
                      />
                    </div>
                    <div style={{ marginBottom: 12 }}>
                      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Description (optionnel)</label>
                      <Input
                        value={formNouvelImplant.summary}
                        onChange={(e) => setFormNouvelImplant({ ...formNouvelImplant, summary: e.target.value })}
                        placeholder="Ø4 mm, L10 mm…"
                        maxLength={100}
                      />
                    </div>
                  </>
                ) : (
                  // 📋 Mode "Choisir un implant existant"
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Implant</label>
                    <select
                      value={formStock.f_sysimplant}
                      onChange={(e) => setFormStock({ ...formStock, f_sysimplant: e.target.value })}
                      required={!modeCreation}
                      disabled={catalogueChargement}
                      style={{
                        width: '100%', padding: '10px 12px',
                        background: 'var(--surface)', color: 'var(--ink-1)',
                        border: '1px solid var(--border-2)', borderRadius: 8,
                        fontSize: 13, height: 38, outline: 'none',
                      }}
                    >
                      <option value="">{catalogueChargement ? 'Chargement…' : '— Choisir un implant —'}</option>
                      {catalogue.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.reference}{c.marque ? ` · ${c.marque}` : ''}{c.summary ? ` · ${c.summary.slice(0, 40)}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>N° de lot</label>
                    <Input
                      value={formStock.batch_number}
                      onChange={(e) => setFormStock({ ...formStock, batch_number: e.target.value })}
                      placeholder="LOT-2026-001"
                      required
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Péremption</label>
                    <Input
                      type="date"
                      value={formStock.expiry_date}
                      onChange={(e) => setFormStock({ ...formStock, expiry_date: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Quantité reçue</label>
                  <Input
                    type="number"
                    min="1"
                    max="10000"
                    value={formStock.quantity}
                    onChange={(e) => setFormStock({ ...formStock, quantity: e.target.value })}
                    required
                  />
                </div>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>Commentaire (optionnel)</label>
                  <Input
                    value={formStock.comment}
                    onChange={(e) => setFormStock({ ...formStock, comment: e.target.value })}
                    placeholder="Fournisseur, n° BL…"
                  />
                </div>

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <Button type="button" variant="secondary" onClick={reinitialiser}>Annuler</Button>
                  <Button type="submit" disabled={envoiStock} leading={<Icon name="check" size={14} />}>
                    {envoiStock
                      ? 'Ajout en cours…'
                      : modeCreation
                        ? 'Créer + ajouter au stock'
                        : 'Ajouter au stock'}
                  </Button>
                </div>
              </form>
              )}
            </Card>
          </div>
        )}
      </div>

      {/* 🔗 Modal "Relier à un patient" — choisir un patient existant ou en créer un. */}
      {lierModalOpen && (
        <div onClick={() => setLierModalOpen(false)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
        }}>
          <Card onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520, width: '100%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Traçabilité</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Relier à un patient</div>
            </div>

            <Button variant="secondary" leading={<Icon name="plus" size={14} />} onClick={relierNouveauPatient} disabled={lierEnCours} style={{ width: '100%', marginBottom: 14 }}>
              Créer un nouveau patient
            </Button>

            <div style={{ fontSize: 11.5, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500, marginBottom: 8 }}>
              ou choisir un patient existant
            </div>
            <Input
              value={patientQuery}
              onChange={(e) => setPatientQuery(e.target.value)}
              placeholder="Rechercher par nom, prénom, email…"
              leading={<Icon name="search" size={14} />}
              style={{ marginBottom: 10 }}
            />
            <div style={{ overflowY: 'auto', flex: 1, border: '1px solid var(--border)', borderRadius: 8 }}>
              {patients.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>Aucun patient dans votre fichier.</div>
              ) : patientsFiltres.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>Aucun patient ne correspond.</div>
              ) : patientsFiltres.map((p, i) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => relierPatientExistant(p.id)}
                  disabled={lierEnCours}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, width: '100%',
                    padding: '11px 14px', border: 'none', background: 'transparent', cursor: 'pointer',
                    textAlign: 'left', borderTop: i === 0 ? 'none' : '1px solid var(--border)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-1)' }}>{p.first_name} {p.last_name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.email || '—'}</div>
                  </div>
                  <Icon name="arrow-right" size={14} stroke="var(--ink-3)" />
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <Button type="button" variant="ghost" onClick={() => setLierModalOpen(false)} disabled={lierEnCours}>Fermer</Button>
            </div>
          </Card>
        </div>
      )}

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
