export const SK = 'btc-motor-v5';  // exportado — lo usa api-precio.js para escribir sin ghAutoPush

export function getData() {
  let d;
  try { d = JSON.parse(localStorage.getItem(SK)) || null; } catch { d = null; }
  if (d && !d.seq) {
    // Migración: datos guardados antes de que existiera d.seq.
    // Se sembra AHORA (al primer load) y se persiste de inmediato — si no,
    // borrar luego el registro de mayor ID haría que el próximo nextXId() lo reuse.
    d.seq = {
      lote: _maxSeq('BL', d.lotes),
      venta: _maxSeq('V', d.ventas),
      retiro: _maxSeq('R', d.retiros),
    };
    saveData(d);
  }
  return d;
}

function _maxSeq(prefix, arr) {
  return (arr || []).reduce((max, x) => {
    const n = parseInt(String(x.id || '').replace(prefix + '-', ''), 10);
    return Number.isFinite(n) ? Math.max(max, n) : max;
  }, 0);
}

export function saveData(d) {
  d.updatedAt = new Date().toISOString();
  localStorage.setItem(SK, JSON.stringify(d));
}

export function emptyData() {
  return {
    lotes: [], ventas: [], retiros: [],
    precioActual: 0, precioAnterior: 0,
    precioHigh24: 0, precioLow24: 0, vol24: 0,
    seq: { lote: 0, venta: 0, retiro: 0 },
  };
}

// ── Generadores de ID persistentes (nunca reusan, incluso tras borrar un registro) ──
// Mutan d.seq in-place. El llamador es responsable de saveData(d) después.
function _nextSeqId(d, prefix, seqKey, arr) {
  d.seq = d.seq || { lote: 0, venta: 0, retiro: 0 };
  // Fallback defensivo: si d no vino de getData()/emptyData() (ej. construido a mano), sembrar igual.
  if (!d.seq[seqKey]) d.seq[seqKey] = _maxSeq(prefix, arr);
  d.seq[seqKey] += 1;
  return prefix + '-' + String(d.seq[seqKey]).padStart(3, '0');
}

export function nextLoteId(d)   { return _nextSeqId(d, 'BL', 'lote',   d.lotes); }
export function nextVentaId(d)  { return _nextSeqId(d, 'V',  'venta',  d.ventas); }
export function nextRetiroId(d) { return _nextSeqId(d, 'R',  'retiro', d.retiros); }
