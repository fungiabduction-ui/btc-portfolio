import { getData } from './store.js';

export const DUST_EPS = 1e-6; // por debajo de esto, un monto de BTC se considera cero/agotado

let _cache = null, _cacheKey = null;

export function getMetrics() {
  const key = getData()?.updatedAt;
  if (key && key === _cacheKey && _cache) return _cache;
  _cache = calcular();
  _cacheKey = getData()?.updatedAt;
  return _cache;
}

export function invalidateCache() {
  _cache = null;
  _cacheKey = null;
}

// Builds { loteId -> btcConsumido } from all active ventas.
// Handles "manual" (single loteId) and "fifo" (lotesConsumidos[]) modes.
function _buildConsumoMap(ventas) {
  const consumo = {};
  (ventas || []).filter(v => !v.descontado).forEach(v => {
    if (v.modo === 'fifo' && v.lotesConsumidos) {
      v.lotesConsumidos.forEach(lc => {
        consumo[lc.loteId] = (consumo[lc.loteId] || 0) + lc.btcConsumido;
      });
    } else if (v.loteId) {
      consumo[v.loteId] = (consumo[v.loteId] || 0) + v.btcVendido;
    }
  });
  return consumo;
}

export function calcular() {
  const data = getData();
  if (!data || !data.lotes || !data.lotes.length) return null;
  const precio = data.precioActual || 68000;

  const consumo = _buildConsumoMap(data.ventas);

  // ── LOTES ──
  const lotes = data.lotes.map(l => {
    const btcVendido    = consumo[l.id] || 0;
    const btcDisponible = l.btcNeto - btcVendido;
    const invActiva     = btcDisponible * l.precioCompra;
    const invActivaPct  = l.invNeta > 0 ? invActiva / l.invNeta : 0;
    const hayVale       = btcDisponible * precio;
    const pnlLote       = l.precioCompra > 0 ? (precio/l.precioCompra) - 1 : 0;
    const estado        = btcDisponible < DUST_EPS ? 'CERRADO'
                        : btcVendido    > DUST_EPS ? 'PARCIAL'
                        : 'DISPONIBLE';
    return {...l, btcVendido, btcDisponible, invActiva, invActivaPct, hayVale, pnlLote, estado};
  });

  // ── VENTAS ──
  const ventas = (data.ventas||[]).map(v => {
    const bruto = v.btcVendido * v.precioVenta;
    const fee   = bruto * (typeof v.feePct === 'number' && !isNaN(v.feePct) ? v.feePct : 0.00035);
    const neto  = bruto - fee;
    let costoBase, dias;
    if (v.modo === 'fifo' && v.lotesConsumidos) {
      costoBase = v.lotesConsumidos.reduce((s, lc) => s + lc.costoBase, 0);
      const btcTotalConsumido = v.lotesConsumidos.reduce((s, lc) => s + lc.btcConsumido, 0);
      dias = (btcTotalConsumido > 0 && v.fecha)
        ? Math.round(v.lotesConsumidos.reduce((s, lc) => {
            const lote = lotes.find(l => l.id === lc.loteId);
            if (!lote?.fecha) return s;
            const d = (new Date(v.fecha) - new Date(lote.fecha)) / 86400000;
            return s + d * (lc.btcConsumido / btcTotalConsumido);
          }, 0))
        : 0;
    } else {
      const lote = lotes.find(l => l.id === v.loteId) || {};
      costoBase = (lote.btcNeto > 0) ? (v.btcVendido / lote.btcNeto) * lote.invNeta : 0;
      dias = (lote.fecha && v.fecha)
        ? Math.round((new Date(v.fecha) - new Date(lote.fecha)) / 86400000) : 0;
    }
    const ganancia = neto - costoBase;
    const roi      = costoBase > 0 ? ganancia / costoBase : 0;
    return {...v, bruto, fee, neto, costoBase, ganancia, roi, dias};
  });

  // ── TOTALES LOTES ──
  const lotesActivos = lotes.filter(l => !l.descontado);
  const btcNetoTotal       = lotesActivos.reduce((s,l) => s+l.btcNeto, 0);
  const btcDispTotal       = lotesActivos.reduce((s,l) => s+l.btcDisponible, 0);
  const invTotal           = lotesActivos.reduce((s,l) => s+l.inversion, 0);
  const invNetaTotal       = lotesActivos.reduce((s,l) => s+l.invNeta, 0);
  const invActivaTotal     = lotesActivos.reduce((s,l) => s+l.invActiva, 0);
  const feeComprasTotal    = lotesActivos.reduce((s,l) => s+l.fee, 0);
  const valorBtcHoy        = btcDispTotal * precio;

  // ── TOTALES VENTAS ──
  const ventasActivas = ventas.filter(v => !v.descontado);
  const netoVentasTotal    = ventasActivas.reduce((s,v) => s+v.neto, 0);
  const gananciaTotal      = ventasActivas.reduce((s,v) => s+v.ganancia, 0);
  const costoVentasTotal   = ventasActivas.reduce((s,v) => s+v.costoBase, 0);
  const feeVentasTotal     = ventasActivas.reduce((s,v) => s+v.fee, 0);
  const roiRealizado       = costoVentasTotal > 0 ? gananciaTotal/costoVentasTotal : 0;

  // ── RETIROS ──
  const retiros = (data.retiros||[]).map(r => {
    const venta = ventas.find(v=>v.id===r.ventaId) || {};
    const lote = lotes.find(l=>l.id===venta.loteId) || {};
    return {...r, venta, lote};
  });
  const retirosActivos = retiros.filter(r=>!r.descontado);
  const retirosTotales = retirosActivos.reduce((s,r) => s+r.montoUsdt, 0);

  // ── USDT LIBRE ──
  const fechaMinV = ventasActivas.length ? ventasActivas.map(v=>v.fecha).sort()[0] : null;
  const reinv     = fechaMinV
    ? lotesActivos.filter(l=>l.fecha>fechaMinV).reduce((s,l)=>s+l.inversion,0) : 0;
  const usdtLibre = netoVentasTotal - reinv - retirosTotales;
  const portafolio= valorBtcHoy + usdtLibre;
  const pctUsado  = netoVentasTotal>0 ? Math.min(((reinv+retirosTotales)/netoVentasTotal)*100,100) : 0;

  // ── MÉTRICAS DE RIESGO ──
  const breakeven  = btcDispTotal > 0 ? invActivaTotal/btcDispTotal : 0;
  const ppp        = btcNetoTotal > 0 ? invNetaTotal/btcNetoTotal : 0;
  const pnlLatente = valorBtcHoy - invActivaTotal;
  const pnlLatPct  = invActivaTotal > 0 ? pnlLatente/invActivaTotal : 0;
  const feesTotal  = feeComprasTotal + feeVentasTotal;

  // ── DISTRIBUCIÓN POR ESTADO ──
  const porEstado = {
    DISPONIBLE: lotesActivos.filter(l=>l.estado==='DISPONIBLE').reduce((s,l)=>s+l.invActiva,0),
    PARCIAL:    lotesActivos.filter(l=>l.estado==='PARCIAL').reduce((s,l)=>s+l.invActiva,0),
    CERRADO:    lotesActivos.filter(l=>l.estado==='CERRADO').reduce((s,l)=>s+l.invNeta,0),
  };

  // ── DCA STATS ──
  const numCompras = lotesActivos.length;
  const dcaTotal   = invTotal / (numCompras||1);
  const mejorLote  = lotesActivos.reduce((a,l) => (l.pnlLote>a.pnlLote?l:a), lotesActivos[0]||{});
  const peorLote   = lotesActivos.reduce((a,l) => (l.pnlLote<a.pnlLote?l:a), lotesActivos[0]||{});
  const diasProm   = ventasActivas.length ? ventasActivas.reduce((s,v)=>s+v.dias,0)/ventasActivas.length : 0;

  // ── PROYECCIONES ──
  const targets = [50000,80000,100000,120000,150000,200000,300000,500000,1000000];
  const proyecciones = targets.map(p => ({
    precio:p,
    valorBtc:   btcDispTotal*p,
    portafolio: (btcDispTotal*p)+usdtLibre,
    ganancia:   (btcDispTotal*p)-invActivaTotal,
    x:          invTotal>0 ? ((btcDispTotal*p)+usdtLibre)/invTotal : 0,
    pnlPct:     invActivaTotal>0 ? ((btcDispTotal*p)-invActivaTotal)/invActivaTotal : 0,
  }));

  return {
    lotes, ventas, retiros, lotesActivos, ventasActivas, retirosActivos, retirosTotales, precio,
    precioHigh24:data.precioHigh24||0, precioLow24:data.precioLow24||0,
    btcNetoTotal, btcDispTotal, invTotal, invNetaTotal, invActivaTotal, feeComprasTotal, valorBtcHoy,
    netoVentasTotal, gananciaTotal, costoVentasTotal, feeVentasTotal, roiRealizado,
    reinv, usdtLibre, portafolio, pctUsado,
    breakeven, ppp, pnlLatente, pnlLatPct, feesTotal,
    porEstado, numCompras, dcaTotal, mejorLote, peorLote, diasProm,
    proyecciones,
  };
}

// Pure FIFO calculator — simulates consuming oldest lots first for a hypothetical sale.
// Returns { lotesConsumidos: [...] } or { error: string }.
// feePctDecimal: fee as decimal (e.g. 0.00035), same format as stored in ventas[].feePct
export function calcFIFO(btcTotal, precioVenta, feePctDecimal) {
  if (!(btcTotal > 0)) return { error: 'BTC a vender debe ser mayor a 0' };
  const data = getData();
  if (!data) return { error: 'Sin datos' };
  const { lotes = [], ventas = [] } = data;

  const consumo = _buildConsumoMap(ventas);

  const lotesActivos = lotes
    .filter(l => !l.descontado)
    .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

  let btcRestante = btcTotal;
  const lotesConsumidos = [];

  for (const lote of lotesActivos) {
    if (btcRestante < DUST_EPS) break;
    const disponible = lote.btcNeto - (consumo[lote.id] || 0);
    if (disponible < DUST_EPS) continue;
    const btcConsumido = Math.min(disponible, btcRestante);
    const costoBase    = lote.btcNeto > 0 ? (btcConsumido / lote.btcNeto) * lote.invNeta : 0;
    const neto         = btcConsumido * precioVenta * (1 - feePctDecimal);
    const ganancia     = neto - costoBase;
    const roi          = costoBase > 0 ? ganancia / costoBase : 0;
    lotesConsumidos.push({ loteId: lote.id, btcConsumido, costoBase, ganancia, roi });
    btcRestante -= btcConsumido;
  }

  if (btcRestante > DUST_EPS) {
    const disponibleTotal = lotesActivos.reduce((s, l) =>
      s + Math.max(0, l.btcNeto - (consumo[l.id] || 0)), 0);
    return { error: `BTC insuficiente — disponible: ${disponibleTotal.toFixed(8)}` };
  }

  return { lotesConsumidos };
}
