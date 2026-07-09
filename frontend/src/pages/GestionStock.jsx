import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input, BackButton, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';
import { calculerRetraitStock } from '../lib/stock';

// 📦 Page "Gestion Stock" (ex-Biomatériaux) — stock cloisonné par cabinet.
//    Fonctions : réception de lots (référence existante OU saisie manuelle d'une
//    nouvelle référence soumise à validation admin), seuil critique personnalisable
//    par référence, bon de commande PDF.
const SEUIL_DEFAUT = 5;

export default function GestionStock({ onOpenCmdK }) {
  const { push } = useToast();
  const [searchParams] = useSearchParams();
  const [materiaux, setMateriaux] = useState([]);   // stock du docteur connecté (cloisonné)
  const [catalogue, setCatalogue] = useState([]);   // catalogue global d'implants (pour la modal)
  const [chargement, setChargement] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(searchParams.get('filter') || 'all');
  const [modalOpen, setModalOpen] = useState(false);
  const [modeManuel, setModeManuel] = useState(false);
  const [modalForm, setModalForm] = useState({ f_sysimplant: '', batch_number: '', expiry_date: '', sterilization_date: '', quantity: '', comment: '' });
  const [manualForm, setManualForm] = useState({ marque: '', nom: '', reference: '', taille: '', diametre: '', longueur: '' });
  const [modalSaving, setModalSaving] = useState(false);
  // Édition du seuil critique en ligne : { [implant_id]: valeur }
  const [seuilEdit, setSeuilEdit] = useState({});
  // Ajustement manuel du volume en ligne : { [stock_id]: valeur }
  const [qtyEdit, setQtyEdit] = useState({});
  // Modal "Bon de commande" — choix de la marque à extraire.
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poMarque, setPoMarque] = useState('');
  // Modal "Retrait d'un lot" — sortie d'unités du stock.
  const [retraitOpen, setRetraitOpen] = useState(false);
  const [retraitForm, setRetraitForm] = useState({ stock_id: '', quantity: '', reason: '' });
  const [retraitSaving, setRetraitSaving] = useState(false);

  const charger = async () => {
    try {
      const token = localStorage.getItem('token');
      const [resStock, resCat] = await Promise.all([
        fetch(`${API_URL}/api/biomateriaux`, { credentials: 'include', headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/api/implants/catalog`, { credentials: 'include', headers: { 'Authorization': `Bearer ${token}` } }),
      ]);
      if (resStock.ok) setMateriaux(await resStock.json());
      if (resCat.ok)   setCatalogue(await resCat.json());
    } catch (erreur) {
      console.error('Erreur réseau:', erreur);
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => { charger(); }, []);

  const ouvrirModalLot = (implantPreselected) => {
    setModeManuel(false);
    setModalForm({
      f_sysimplant: implantPreselected?.implant_id || '',
      batch_number: '', expiry_date: '', sterilization_date: '', quantity: '', comment: '',
    });
    setManualForm({ marque: '', nom: '', reference: '', taille: '', diametre: '', longueur: '' });
    setModalOpen(true);
  };

  const soumettreLot = async (e) => {
    e.preventDefault();
    // Validation commune lot
    if (!modalForm.batch_number || !modalForm.expiry_date || !modalForm.quantity) {
      push('Lot, péremption et quantité sont requis.', { tone: 'warn' });
      return;
    }
    setModalSaving(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };
      let implantId = modalForm.f_sysimplant;

      // 🆕 Saisie manuelle : on crée d'abord la référence (en attente de validation admin)
      if (modeManuel) {
        if (!manualForm.marque || !manualForm.nom || !manualForm.reference) {
          push('Marque, nom et référence sont requis pour une saisie manuelle.', { tone: 'warn' });
          setModalSaving(false);
          return;
        }
        const resImp = await fetch(`${API_URL}/api/implants/manual`, {
          credentials: 'include', method: 'POST', headers,
          body: JSON.stringify({
            reference: manualForm.reference, nom: manualForm.nom, marque: manualForm.marque,
            taille: manualForm.taille, diametre: manualForm.diametre, longueur: manualForm.longueur,
          }),
        });
        const dataImp = await resImp.json().catch(() => ({}));
        if (!resImp.ok) {
          push(dataImp.message || "Création de la référence impossible.", { tone: 'danger' });
          setModalSaving(false);
          return;
        }
        implantId = dataImp.id;
        push("Référence créée — en attente de validation par l'administrateur.", { tone: 'success' });
      } else if (!implantId) {
        push('Choisissez un implant.', { tone: 'warn' });
        setModalSaving(false);
        return;
      }

      const res = await fetch(`${API_URL}/api/biomateriaux/stock`, {
        credentials: 'include', method: 'POST', headers,
        body: JSON.stringify({
          f_sysimplant: implantId,
          batch_number: modalForm.batch_number,
          expiry_date: modalForm.expiry_date,
          sterilization_date: modalForm.sterilization_date || null,
          quantity: parseInt(modalForm.quantity, 10),
          comment: modalForm.comment || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push('Lot enregistré dans votre stock.', { tone: 'success' });
        setModalOpen(false);
        charger();
      } else {
        push(data.message || "Erreur lors de l'enregistrement.", { tone: 'danger' });
      }
    } catch (err) {
      console.error(err);
      push("Erreur réseau.", { tone: 'danger' });
    } finally {
      setModalSaving(false);
    }
  };

  // 🔔 Enregistre un seuil critique personnalisé pour une référence.
  const enregistrerSeuil = async (implantId) => {
    const valeur = parseInt(seuilEdit[implantId], 10);
    if (!Number.isInteger(valeur) || valeur < 0) {
      push('Seuil invalide.', { tone: 'warn' });
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/biomateriaux/threshold`, {
        credentials: 'include', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ f_sysimplant: implantId, min_quantity: valeur }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push('Seuil critique mis à jour.', { tone: 'success' });
        setSeuilEdit((prev) => { const n = { ...prev }; delete n[implantId]; return n; });
        charger();
      } else {
        push(data.message || "Mise à jour impossible.", { tone: 'danger' });
      }
    } catch {
      push("Erreur réseau.", { tone: 'danger' });
    }
  };

  // 📤 Retrait d'un lot : sort des unités du stock (réutilise le PUT quantité absolue).
  const retirerLot = async (e) => {
    e.preventDefault();
    const lot = materiaux.find((m) => String(m.stock_id) === String(retraitForm.stock_id));
    if (!lot) { push('Sélectionnez un lot.', { tone: 'warn' }); return; }
    // 📉 Calcul pur (cf lib/stock.js) — plafonne à 0, valide la quantité.
    const calc = calculerRetraitStock(lot.quantite_stock || 0, retraitForm.quantity);
    if (!calc.ok) { push('Quantité à retirer invalide.', { tone: 'warn' }); return; }
    const { nouvelle, retire } = calc;
    setRetraitSaving(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/biomateriaux/stock/${retraitForm.stock_id}`, {
        credentials: 'include', method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ quantity: nouvelle }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push(`Retrait enregistré : ${retire} unité(s). Reste ${nouvelle}.`, { tone: 'success' });
        setRetraitOpen(false);
        setRetraitForm({ stock_id: '', quantity: '', reason: '' });
        charger();
      } else {
        push(data.message || 'Retrait impossible.', { tone: 'danger' });
      }
    } catch {
      push('Impossible de contacter le serveur.', { tone: 'danger' });
    } finally {
      setRetraitSaving(false);
    }
  };

  // ✏️ Ajuste manuellement le volume d'un lot de stock (inventaire, casse…).
  const ajusterQuantite = async (stockId) => {
    const valeur = parseInt(qtyEdit[stockId], 10);
    if (!Number.isInteger(valeur) || valeur < 0) {
      push('Quantité invalide.', { tone: 'warn' });
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/biomateriaux/stock/${stockId}`, {
        credentials: 'include', method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ quantity: valeur }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        push('Volume de stock mis à jour.', { tone: 'success' });
        setQtyEdit((prev) => { const n = { ...prev }; delete n[stockId]; return n; });
        charger();
      } else {
        push(data.message || "Mise à jour impossible.", { tone: 'danger' });
      }
    } catch {
      push("Erreur réseau.", { tone: 'danger' });
    }
  };

  const implantsCatalogue = catalogue.map((c) => ({
    implant_id: c.id,
    reference_implant: c.reference,
    description: c.summary,
    marque: c.marque,
    status: c.status,
  }));

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');
  const seuilDe = (m) => (m.seuil_critique != null ? m.seuil_critique : SEUIL_DEFAUT);

  const computeStatus = (m) => {
    const qty = m.quantite_stock;
    const seuil = seuilDe(m);
    if (!qty || qty === 0) return 'rupture';
    if (qty <= seuil) return 'critical';
    return 'ok';
  };

  const totalUnits = materiaux.reduce((sum, m) => sum + (m.quantite_stock || 0), 0);
  const ruptures = materiaux.filter((m) => computeStatus(m) === 'rupture').length;
  const critical = materiaux.filter((m) => computeStatus(m) === 'critical').length;
  const familles = Array.from(new Set(materiaux.map((m) => m.famille).filter(Boolean)));

  // Marques distinctes présentes dans le stock (pour le bon de commande filtré).
  const marquesStock = Array.from(new Set(materiaux.map((m) => m.marque).filter(Boolean))).sort();

  // 📄 Bon de commande PDF. Si `marque` est fournie → toutes les références de cette
  //    marque (PO fournisseur). Sinon → uniquement le stock critique/rupture, toutes marques.
  const exporterBonCommande = (marque = '') => {
    const aRecommander = marque
      ? materiaux.filter((m) => (m.marque || '') === marque)
      : materiaux.filter((m) => {
          const status = computeStatus(m);
          return status === 'critical' || status === 'rupture';
        });
    if (aRecommander.length === 0) {
      push(marque ? `Aucune référence pour la marque « ${marque} ».` : "Aucun produit en stock critique ou en rupture.", { tone: 'warn' });
      return;
    }
    setPoModalOpen(false);
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const userStr = localStorage.getItem('user');
    const user = userStr ? JSON.parse(userStr) : null;
    const dateExport = new Date().toLocaleString('fr-FR');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text("Bon de commande — Gestion Stock", 14, 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Praticien : ${user?.username || '—'}`, 14, 26);
    doc.text(`Marque : ${marque || 'Toutes (stock critique)'}`, 14, 31);
    doc.text(`Édité le : ${dateExport}`, 14, 36);
    doc.text(`Produits listés : ${aRecommander.length}`, 14, 41);

    autoTable(doc, {
      startY: 48,
      head: [['Référence', 'Marque', 'Description', 'EAN14', 'Stock actuel', 'Qté commandée']],
      body: aRecommander.map((m) => [
        m.reference_implant || '—',
        m.marque || '—',
        m.description || '—',
        m.EAN14 || '—',
        m.quantite_stock ?? 0,
        '_______',
      ]),
      styles: { fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [40, 80, 70], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 247, 246] },
    });
    const finalY = doc.lastAutoTable.finalY + 15;
    doc.setFontSize(10);
    doc.text("Signature et tampon du praticien :", 14, finalY);
    doc.line(14, finalY + 22, 90, finalY + 22);
    const suffixe = marque ? `-${marque.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : '';
    doc.save(`bon-commande${suffixe}-${new Date().toISOString().slice(0, 10)}.pdf`);
    push(`Bon de commande généré (${aRecommander.length} produit${aRecommander.length > 1 ? 's' : ''}).`, { tone: 'success' });
  };

  const filtered = materiaux.filter((b) => {
    const status = computeStatus(b);
    if (filter === 'critical' && !(status === 'critical' || status === 'rupture')) return false;
    if (filter === 'rupture' && status !== 'rupture') return false;
    if (filter !== 'all' && filter !== 'critical' && filter !== 'rupture' && b.famille !== filter) return false;
    if (!q) return true;
    const haystack = [b.reference_implant, b.description, b.marque, b.EAN14, b.famille].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q.toLowerCase());
  });

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Gestion Stock"
        subtitle={`${materiaux.length} référence${materiaux.length > 1 ? 's' : ''} · ${totalUnits} unité${totalUnits > 1 ? 's' : ''} en stock`}
        breadcrumbs={['Espace clinique', 'Gestion Stock']}
        actions={
          <>
            <BackButton />
            <Button variant="secondary" leading={<Icon name="qr" size={13} />} onClick={() => window.location.assign('/scanner-implant')}>Scanner réception</Button>
            <Button variant="secondary" leading={<Icon name="alert" size={13} />} onClick={() => { setPoMarque(''); setPoModalOpen(true); }}>Bon de commande</Button>
            <Button leading={<Icon name="plus" size={14} />} onClick={() => ouvrirModalLot()}>Recevoir un lot</Button>
          </>
        }
      />

      <div className="page-fade page-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* 🎯 3 actions principales du stock (demande client). */}
        <div className="grid-quick" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          <CtaCard icon="alert" titre="Bon de commande" desc="Générer un bon par marque ou stock critique" onClick={() => { setPoMarque(''); setPoModalOpen(true); }} />
          <CtaCard icon="plus" titre="Réception d'un lot" desc="Enregistrer un lot reçu (scan ou saisie manuelle)" onClick={() => ouvrirModalLot()} />
          <CtaCard icon="upload" titre="Retrait d'un lot" desc="Sortir des unités du stock (casse, péremption…)" onClick={() => setRetraitOpen(true)} />
        </div>

        <div className="grid-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
          <MiniStat label="Total références" value={materiaux.length} icon="database" />
          <MiniStat label="Unités totales" value={totalUnits} icon="box" />
          <MiniStat label="Stock critique" value={critical} icon="alert" tone="warn" />
          <MiniStat label="En rupture" value={ruptures} icon="x" tone="danger" />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8, flexWrap: 'wrap' }}>
            {[
              { k: 'all',      label: 'Tous',     n: materiaux.length },
              ...familles.map((f) => ({ k: f, label: f, n: materiaux.filter((m) => m.famille === f).length })),
              { k: 'critical', label: 'Critique', n: critical + ruptures },
            ].map((t) => (
              <button key={t.k} onClick={() => setFilter(t.k)} style={{
                padding: '5px 12px', borderRadius: 6, border: 'none', cursor: 'pointer',
                background: filter === t.k ? 'var(--surface)' : 'transparent',
                color: filter === t.k ? 'var(--ink-1)' : 'var(--ink-2)',
                fontSize: 12.5, fontWeight: filter === t.k ? 500 : 400,
                boxShadow: filter === t.k ? 'var(--shadow-1)' : 'none',
                display: 'inline-flex', alignItems: 'center', gap: 6,
              }}>
                {t.label}
                <span className="num" style={{ fontSize: 10.5, color: 'var(--ink-4)' }}>{t.n}</span>
              </button>
            ))}
          </div>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence, marque, EAN14…" leading={<Icon name="search" size={14} />} style={{ width: 320, maxWidth: '100%' }} />
        </div>

        <Card padded={false}>
          <div className="table-scroll">
          <div className="stock-row" style={{
            display: 'grid', gridTemplateColumns: '1fr 1fr 2fr 1fr 1fr 150px',
            padding: '12px 20px', minWidth: 760,
            fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
            borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
          }}>
            <div>Référence</div>
            <div>Marque</div>
            <div>Description</div>
            <div>Lot · Péremption</div>
            <div>Seuil critique</div>
            <div>Stock</div>
          </div>

          {chargement ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement du stock…</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Aucun résultat trouvé.</div>
          ) : filtered.map((b, i) => {
            const status = computeStatus(b);
            const enEdition = seuilEdit[b.implant_id] !== undefined;
            const enEditionQty = b.stock_id != null && qtyEdit[b.stock_id] !== undefined;
            return (
              <div key={i} className="stock-row" style={{
                display: 'grid', gridTemplateColumns: '1fr 1fr 2fr 1fr 1fr 150px',
                padding: '14px 20px', fontSize: 13, alignItems: 'center', minWidth: 760,
                borderBottom: i === filtered.length - 1 ? 'none' : '1px solid var(--border)',
              }}>
                <div className="mono" style={{ fontWeight: 500 }}>
                  {b.reference_implant || '—'}
                  {b.status === 'pending' && <span style={{ marginLeft: 6 }}><Badge tone="warn">en attente</Badge></span>}
                </div>
                <div style={{ color: 'var(--ink-2)', fontSize: 12.5 }}>{b.marque || '—'}</div>
                <div style={{ color: 'var(--ink-2)', fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.description || '—'}</div>
                <div>
                  <div className="mono" style={{ fontSize: 11.5, color: b.lot ? 'var(--ink-2)' : 'var(--ink-4)' }}>{b.lot || 'Pas de lot actif'}</div>
                  {b.lot && <div className="num" style={{ fontSize: 10.5, color: 'var(--ink-4)' }}>{formatDate(b.peremption)}</div>}
                </div>
                <div>
                  {enEdition ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="number" min="0"
                        value={seuilEdit[b.implant_id]}
                        onChange={(e) => setSeuilEdit({ ...seuilEdit, [b.implant_id]: e.target.value })}
                        style={{ width: 56, padding: '4px 6px', border: '1px solid var(--border-2)', borderRadius: 6, fontSize: 12 }}
                      />
                      <button onClick={() => enregistrerSeuil(b.implant_id)} title="Enregistrer"
                        style={{ border: 'none', background: 'var(--accent)', color: '#fff', borderRadius: 6, width: 26, height: 26, cursor: 'pointer' }}>
                        <Icon name="check" size={13} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setSeuilEdit({ ...seuilEdit, [b.implant_id]: String(seuilDe(b)) })}
                      style={{ border: '1px solid var(--border-2)', background: 'transparent', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontSize: 12, color: 'var(--ink-2)', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      title="Définir le seuil critique"
                    >
                      <span className="num">{seuilDe(b)}</span>
                      <Icon name="edit" size={11} stroke="var(--ink-3)" />
                    </button>
                  )}
                </div>
                <div>
                  {enEditionQty ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="number" min="0" max="10000"
                        value={qtyEdit[b.stock_id]}
                        onChange={(e) => setQtyEdit({ ...qtyEdit, [b.stock_id]: e.target.value })}
                        style={{ width: 60, padding: '4px 6px', border: '1px solid var(--border-2)', borderRadius: 6, fontSize: 12 }}
                      />
                      <button onClick={() => ajusterQuantite(b.stock_id)} title="Enregistrer la quantité"
                        style={{ border: 'none', background: 'var(--accent)', color: '#fff', borderRadius: 6, width: 26, height: 26, cursor: 'pointer' }}>
                        <Icon name="check" size={13} />
                      </button>
                      <button onClick={() => setQtyEdit((prev) => { const n = { ...prev }; delete n[b.stock_id]; return n; })} title="Annuler"
                        style={{ border: '1px solid var(--border-2)', background: 'transparent', color: 'var(--ink-3)', borderRadius: 6, width: 26, height: 26, cursor: 'pointer' }}>
                        <Icon name="x" size={13} />
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {status === 'rupture' && <Badge tone="danger" dot>Rupture</Badge>}
                      {status === 'critical' && (
                        <>
                          <Badge tone="warn" dot>Critique</Badge>
                          <span className="num" style={{ fontSize: 11, color: 'var(--ink-3)' }}>{b.quantite_stock}</span>
                        </>
                      )}
                      {status === 'ok' && (
                        <>
                          <span className="num" style={{ fontSize: 13, fontWeight: 500 }}>{b.quantite_stock}</span>
                          <StockBar value={b.quantite_stock} max={32} />
                        </>
                      )}
                      {b.stock_id != null && (
                        <button
                          onClick={() => setQtyEdit({ ...qtyEdit, [b.stock_id]: String(b.quantite_stock ?? 0) })}
                          title="Ajuster le volume de stock"
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', display: 'inline-flex', padding: 2 }}
                        >
                          <Icon name="edit" size={11} stroke="var(--ink-3)" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </Card>
      </div>

      {/* 📄 Modal "Bon de commande" — extraction filtrée par marque */}
      {poModalOpen && (
        <div onClick={() => setPoModalOpen(false)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
        }}>
          <Card onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460, width: '100%' }}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Réapprovisionnement</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Bon de commande</div>
            </div>
            <div style={{ marginBottom: 16 }}>
              <Champ label="Marque à commander">
                <select value={poMarque} onChange={(e) => setPoMarque(e.target.value)} style={selectStyle}>
                  <option value="">Toutes marques — stock critique uniquement</option>
                  {marquesStock.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </Champ>
              <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 8, lineHeight: 1.45 }}>
                {poMarque
                  ? `Toutes les références de la marque « ${poMarque} » seront listées.`
                  : "Seules les références en stock critique ou en rupture (toutes marques) seront listées."}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <Button type="button" variant="secondary" onClick={() => setPoModalOpen(false)}>Annuler</Button>
              <Button type="button" leading={<Icon name="download" size={14} />} onClick={() => exporterBonCommande(poMarque)}>Générer le PDF</Button>
            </div>
          </Card>
        </div>
      )}

      {/* 📦 Modal "Recevoir un lot" */}
      {modalOpen && (
        <div onClick={() => setModalOpen(false)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
        }}>
          <Card onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '100%', maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Réception</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Recevoir un lot</div>
            </div>

            {/* Toggle référence existante / saisie manuelle */}
            <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--surface-3)', borderRadius: 8, marginBottom: 16 }}>
              <button type="button" onClick={() => setModeManuel(false)} style={toggleStyle(!modeManuel)}>Référence existante</button>
              <button type="button" onClick={() => setModeManuel(true)} style={toggleStyle(modeManuel)}>Saisie manuelle</button>
            </div>

            <form onSubmit={soumettreLot}>
              {modeManuel ? (
                <>
                  <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                    <Champ label="Marque *"><Input value={manualForm.marque} onChange={(e) => setManualForm({ ...manualForm, marque: e.target.value })} placeholder="Ex: Straumann" required /></Champ>
                    <Champ label="Nom de l'implant *"><Input value={manualForm.nom} onChange={(e) => setManualForm({ ...manualForm, nom: e.target.value })} placeholder="Ex: BLX Roxolid" required /></Champ>
                  </div>
                  <div style={{ marginBottom: 14 }}>
                    <Champ label="Référence catalogue *"><Input value={manualForm.reference} onChange={(e) => {
                      const ref = e.target.value;
                      setManualForm({ ...manualForm, reference: ref });
                      // 🔁 Si la référence existe déjà au catalogue → bascule auto en "référence existante" pré-remplie.
                      const match = implantsCatalogue.find((m) => (m.reference_implant || '').toLowerCase() === ref.trim().toLowerCase());
                      if (match && ref.trim().length >= 2) {
                        setModeManuel(false);
                        setModalForm((f) => ({ ...f, f_sysimplant: String(match.implant_id) }));
                        push(`Référence « ${ref.trim()} » déjà au catalogue — sélectionnée automatiquement.`, { tone: 'success' });
                      }
                    }} placeholder='Lisible sur l’étiquette ("REF")' maxLength={30} required /></Champ>
                  </div>
                  {/* Diamètre + Longueur obligatoires (float borné), unité mm verrouillée. Taille retirée. */}
                  <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                    <Champ label="Diamètre (mm) *"><Input type="number" step="0.1" min="1" max="10" value={manualForm.diametre} onChange={(e) => setManualForm({ ...manualForm, diametre: e.target.value })} placeholder="4.1" required={modeManuel} trailing={<span style={{ fontSize: 12, color: 'var(--ink-3)' }}>mm</span>} /></Champ>
                    <Champ label="Longueur (mm) *"><Input type="number" step="0.1" min="1" max="30" value={manualForm.longueur} onChange={(e) => setManualForm({ ...manualForm, longueur: e.target.value })} placeholder="10" required={modeManuel} trailing={<span style={{ fontSize: 12, color: 'var(--ink-3)' }}>mm</span>} /></Champ>
                  </div>
                  <p style={{ fontSize: 11.5, color: 'var(--ink-3)', marginBottom: 14, lineHeight: 1.45 }}>
                    La nouvelle référence sera <strong>soumise à validation</strong> par un administrateur avant d'apparaître dans le catalogue global.
                  </p>
                </>
              ) : (
                <div style={{ marginBottom: 14 }}>
                  <Champ label="Implant">
                    <select
                      value={modalForm.f_sysimplant}
                      onChange={(e) => setModalForm({ ...modalForm, f_sysimplant: e.target.value })}
                      required={!modeManuel}
                      style={selectStyle}
                    >
                      <option value="">— Choisir un implant —</option>
                      {implantsCatalogue.map((m) => (
                        <option key={m.implant_id} value={m.implant_id}>
                          {m.reference_implant}{m.marque ? ` · ${m.marque}` : ''} · {m.description?.slice(0, 30) || ''}{m.status === 'pending' ? ' (en attente)' : ''}
                        </option>
                      ))}
                    </select>
                  </Champ>
                </div>
              )}

              <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                <Champ label="N° de lot *"><Input value={modalForm.batch_number} onChange={(e) => setModalForm({ ...modalForm, batch_number: e.target.value })} placeholder="LOT-2026-001" required /></Champ>
                <Champ label="Date de péremption *"><Input type="date" value={modalForm.expiry_date} onChange={(e) => setModalForm({ ...modalForm, expiry_date: e.target.value })} required /></Champ>
              </div>
              <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                <Champ label="Date de fabrication"><Input type="date" value={modalForm.sterilization_date} onChange={(e) => setModalForm({ ...modalForm, sterilization_date: e.target.value })} /></Champ>
                <Champ label="Quantité *"><Input type="number" min="1" max="10000" value={modalForm.quantity} onChange={(e) => setModalForm({ ...modalForm, quantity: e.target.value })} placeholder="10" required /></Champ>
              </div>
              <div style={{ marginBottom: 18 }}>
                <Champ label="Commentaire"><Input value={modalForm.comment} onChange={(e) => setModalForm({ ...modalForm, comment: e.target.value })} placeholder="Fournisseur, n° BL…" /></Champ>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Annuler</Button>
                <Button type="submit" disabled={modalSaving} leading={<Icon name="check" size={14} />}>
                  {modalSaving ? 'Enregistrement…' : 'Enregistrer le lot'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* 📤 Modal "Retrait d'un lot" */}
      {retraitOpen && (
        <div onClick={() => setRetraitOpen(false)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20,
        }}>
          <Card onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '100%', maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500 }}>Sortie de stock</div>
              <div className="serif" style={{ fontSize: 22, fontWeight: 500, marginTop: 2, letterSpacing: '-0.02em' }}>Retrait d'un lot</div>
            </div>
            <form onSubmit={retirerLot}>
              {/* 🧩 Structure alignée sur "Recevoir un lot" : sélection puis champs
                   Marque / Référence auto-remplis (lecture seule), puis lot/quantité. */}
              <div style={{ marginBottom: 14 }}>
                <Champ label="Lot à retirer *">
                  <select value={retraitForm.stock_id} onChange={(e) => setRetraitForm({ ...retraitForm, stock_id: e.target.value })} required style={selectStyle}>
                    <option value="">— Choisir un lot en stock —</option>
                    {materiaux.filter((m) => m.stock_id != null && (m.quantite_stock || 0) > 0).map((m) => (
                      <option key={m.stock_id} value={m.stock_id}>
                        {m.reference_implant}{m.marque ? ` · ${m.marque}` : ''} · Lot {m.lot || '—'} · {m.quantite_stock} en stock
                      </option>
                    ))}
                  </select>
                </Champ>
              </div>
              {(() => {
                const lotSel = materiaux.find((m) => String(m.stock_id) === String(retraitForm.stock_id));
                return (
                  <>
                    {/* Marque auto-remplie depuis le catalogue si la référence est déjà enregistrée. */}
                    <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                      <Champ label="Marque"><Input value={lotSel?.marque || ''} placeholder="—" disabled readOnly /></Champ>
                      <Champ label="Référence"><Input value={lotSel?.reference_implant || ''} placeholder="—" disabled readOnly /></Champ>
                    </div>
                    <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                      <Champ label="N° de lot"><Input value={lotSel?.lot || ''} placeholder="—" disabled readOnly /></Champ>
                      <Champ label="Stock actuel"><Input value={lotSel ? String(lotSel.quantite_stock ?? 0) : ''} placeholder="—" disabled readOnly /></Champ>
                    </div>
                  </>
                );
              })()}
              <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
                <Champ label="Quantité à retirer *"><Input type="number" min="1" max="10000" value={retraitForm.quantity} onChange={(e) => setRetraitForm({ ...retraitForm, quantity: e.target.value })} placeholder="1" required /></Champ>
                <Champ label="Motif"><Input value={retraitForm.reason} onChange={(e) => setRetraitForm({ ...retraitForm, reason: e.target.value })} placeholder="Casse, péremption…" /></Champ>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <Button type="button" variant="secondary" onClick={() => setRetraitOpen(false)}>Annuler</Button>
                <Button type="submit" variant="danger" disabled={retraitSaving} leading={<Icon name="upload" size={14} />}>
                  {retraitSaving ? 'Retrait…' : 'Confirmer le retrait'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

// 🎯 Grande carte d'action (call-to-action) du tableau de bord stock.
function CtaCard({ icon, titre, desc, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        textAlign: 'left', cursor: 'pointer',
        background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)',
        padding: 18, display: 'flex', alignItems: 'flex-start', gap: 14,
        transition: 'border-color .15s',
      }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border)'; }}
    >
      <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--accent-bg)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon name={icon} size={19} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 3 }}>{titre}</div>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.4 }}>{desc}</div>
      </div>
    </button>
  );
}

const selectStyle = {
  width: '100%', padding: '10px 12px',
  background: 'var(--surface)', color: 'var(--ink-1)',
  border: '1px solid var(--border-2)', borderRadius: 8,
  fontSize: 13, height: 38, outline: 'none',
};
const toggleStyle = (active) => ({
  flex: 1, padding: '6px 10px', borderRadius: 6, border: 'none', cursor: 'pointer',
  background: active ? 'var(--surface)' : 'transparent',
  color: active ? 'var(--ink-1)' : 'var(--ink-2)',
  fontSize: 12.5, fontWeight: active ? 500 : 400,
  boxShadow: active ? 'var(--shadow-1)' : 'none',
});

function Champ({ label, children }) {
  return (
    <div>
      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-2)', marginBottom: 6 }}>{label}</label>
      {children}
    </div>
  );
}

function MiniStat({ label, value, icon, tone }) {
  const colors = { warn: 'var(--warn)', danger: 'var(--danger)' };
  return (
    <Card style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
      <div style={{
        width: 38, height: 38, borderRadius: 9,
        background: tone === 'warn' ? 'var(--warn-bg)' : tone === 'danger' ? 'var(--danger-bg)' : 'var(--accent-bg)',
        color: colors[tone] || 'var(--accent)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>
        <Icon name={icon} size={16} />
      </div>
      <div>
        <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{label}</div>
        <div className="num serif" style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.01em', marginTop: 2 }}>{value}</div>
      </div>
    </Card>
  );
}

function StockBar({ value, max }) {
  const ratio = Math.min(value / max, 1);
  return (
    <div style={{ width: 38, height: 4, background: 'var(--surface-3)', borderRadius: 4, overflow: 'hidden' }}>
      <div style={{ width: `${ratio * 100}%`, height: '100%', background: ratio < 0.25 ? 'var(--warn)' : 'var(--accent)' }} />
    </div>
  );
}
