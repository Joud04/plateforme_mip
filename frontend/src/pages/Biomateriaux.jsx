import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Header, { PageHeader } from '../components/Header';
import Icon from '../components/Icon';
import { Button, Card, Badge, Input, IconButton, useToast } from '../components/primitives';
import { API_URL } from '../lib/api';

export default function Biomateriaux({ onOpenCmdK }) {
  const { push } = useToast();
  const [searchParams] = useSearchParams();
  const [materiaux, setMateriaux] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(searchParams.get('filter') || 'all');

  useEffect(() => {
    const fetchMateriaux = async () => {
      try {
        const token = localStorage.getItem('token');
        const reponse = await fetch(`${API_URL}/api/biomateriaux`, {
          credentials: 'include',
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (reponse.ok) {
          const data = await reponse.json();
          setMateriaux(data);
        }
      } catch (erreur) {
        console.error('Erreur réseau:', erreur);
      } finally {
        setChargement(false);
      }
    };
    fetchMateriaux();
  }, []);

  const formatDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

  const computeStatus = (qty) => {
    if (!qty || qty === 0) return 'rupture';
    if (qty <= 5) return 'critical';
    return 'ok';
  };

  const totalUnits = materiaux.reduce((sum, m) => sum + (m.quantite_stock || 0), 0);
  const ruptures = materiaux.filter((m) => computeStatus(m.quantite_stock) === 'rupture').length;
  const critical = materiaux.filter((m) => computeStatus(m.quantite_stock) === 'critical').length;

  const familles = Array.from(new Set(materiaux.map((m) => m.famille).filter(Boolean)));

  const exporterBonCommande = () => {
    const aRecommander = materiaux.filter((m) => {
      const status = computeStatus(m.quantite_stock);
      return status === 'critical' || status === 'rupture';
    });

    if (aRecommander.length === 0) {
      push("Aucun produit en stock critique ou en rupture.", { tone: 'success' });
      return;
    }

    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const userStr = localStorage.getItem('user');
    const user = userStr ? JSON.parse(userStr) : null;
    const dateExport = new Date().toLocaleString('fr-FR');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text("Bon de commande — Biomatériaux", 14, 18);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Praticien : ${user?.username || '—'}`, 14, 26);
    doc.text(`Édité le : ${dateExport}`, 14, 31);
    doc.text(`Produits à réapprovisionner : ${aRecommander.length}`, 14, 36);

    autoTable(doc, {
      startY: 44,
      head: [['Référence', 'Description', 'Famille', 'EAN14', 'Stock actuel', 'Qté commandée']],
      body: aRecommander.map((m) => [
        m.reference_implant || '—',
        m.description || '—',
        m.famille || '—',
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

    const filename = `bon-commande-${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(filename);
    push(`Bon de commande généré (${aRecommander.length} produit${aRecommander.length > 1 ? 's' : ''}).`, { tone: 'success' });
  };

  const filtered = materiaux.filter((b) => {
    const status = computeStatus(b.quantite_stock);
    if (filter === 'critical' && !(status === 'critical' || status === 'rupture')) return false;
    if (filter === 'rupture' && status !== 'rupture') return false;
    if (filter !== 'all' && filter !== 'critical' && filter !== 'rupture' && b.famille !== filter) return false;
    if (!q) return true;
    const haystack = [b.reference_implant, b.description, b.EAN14, b.famille].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(q.toLowerCase());
  });

  return (
    <div>
      <Header onOpenCmdK={onOpenCmdK} />
      <PageHeader
        title="Biomatériaux"
        subtitle={`${materiaux.length} référence${materiaux.length > 1 ? 's' : ''} · ${totalUnits} unité${totalUnits > 1 ? 's' : ''} en stock`}
        breadcrumbs={['Espace clinique', 'Biomatériaux']}
        actions={
          <>
            <Button variant="secondary" leading={<Icon name="qr" size={13} />} onClick={() => push('Scanner réception bientôt disponible', { tone: 'default' })}>Scanner réception</Button>
            <Button variant="secondary" leading={<Icon name="alert" size={13} />} onClick={exporterBonCommande}>Bon de commande</Button>
            <Button leading={<Icon name="plus" size={14} />} onClick={() => push('Réception de lot bientôt disponible', { tone: 'default' })}>Recevoir un lot</Button>
          </>
        }
      />

      <div className="page-fade" style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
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
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence, EAN14, famille…" leading={<Icon name="search" size={14} />} style={{ width: 320 }} />
        </div>

        <Card padded={false}>
          <div style={{
            display: 'grid', gridTemplateColumns: '1fr 2.4fr 110px 1fr 1fr 120px',
            padding: '12px 20px',
            fontSize: 11, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 500,
            borderBottom: '1px solid var(--border)', background: 'var(--surface-2)',
          }}>
            <div>Référence</div>
            <div>Description</div>
            <div>Famille</div>
            <div>EAN14</div>
            <div>Lot · Péremption</div>
            <div>Stock</div>
          </div>

          {chargement ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Chargement du catalogue…</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)' }}>Aucun résultat trouvé.</div>
          ) : filtered.map((b, i) => {
            const status = computeStatus(b.quantite_stock);
            return (
              <div key={i} style={{
                display: 'grid', gridTemplateColumns: '1fr 2.4fr 110px 1fr 1fr 120px',
                padding: '14px 20px', fontSize: 13, alignItems: 'center',
                borderBottom: i === filtered.length - 1 ? 'none' : '1px solid var(--border)',
              }}>
                <div className="mono" style={{ fontWeight: 500 }}>{b.reference_implant || '—'}</div>
                <div style={{ color: 'var(--ink-2)', fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.description || '—'}</div>
                <div><Badge tone="default">{b.famille || 'Non classé'}</Badge></div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>{b.EAN14 || '—'}</div>
                <div>
                  <div className="mono" style={{ fontSize: 11.5, color: b.lot ? 'var(--ink-2)' : 'var(--ink-4)' }}>{b.lot || 'Pas de lot actif'}</div>
                  {b.lot && <div className="num" style={{ fontSize: 10.5, color: 'var(--ink-4)' }}>{formatDate(b.peremption)}</div>}
                </div>
                <div>
                  {status === 'rupture' && <Badge tone="danger" dot>Rupture</Badge>}
                  {status === 'critical' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Badge tone="warn" dot>Critique</Badge>
                      <span className="num" style={{ fontSize: 11, color: 'var(--ink-3)' }}>{b.quantite_stock}</span>
                    </div>
                  )}
                  {status === 'ok' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="num" style={{ fontSize: 13, fontWeight: 500 }}>{b.quantite_stock}</span>
                      <StockBar value={b.quantite_stock} max={32} />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      </div>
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
