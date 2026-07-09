// 📉 Logique de stock — fonctions PURES et testables (aucune dépendance React/DOM).

/**
 * Calcule la quantité restante après retrait d'unités d'un lot.
 * Le stock ne descend jamais sous 0 (retrait plafonné à la quantité disponible).
 *
 * @param {number|string} actuel - stock actuel du lot
 * @param {number|string} retire - unités à retirer
 * @returns {{ ok: boolean, nouvelle: number, retire: number, raison?: string }}
 */
export function calculerRetraitStock(actuel, retire) {
  const dispo = Number.isFinite(actuel) ? actuel : (parseInt(actuel, 10) || 0);
  const q = typeof retire === 'number' ? retire : parseInt(retire, 10);
  if (!Number.isInteger(q) || q < 1) {
    return { ok: false, nouvelle: dispo, retire: 0, raison: 'quantite_invalide' };
  }
  const nouvelle = Math.max(0, dispo - q);
  // Unités réellement sorties (si on demande plus que le stock, on ne sort que le disponible).
  const retireReel = dispo - nouvelle;
  return { ok: true, nouvelle, retire: retireReel };
}
