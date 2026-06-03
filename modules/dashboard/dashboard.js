import { getMetrics } from '../../core/engine.js';
import { fu, fbtc, fpct, d2s, sN } from '../../core/utils.js';
import { getAlertas, saveAlertas, getBtcHistory } from '../../core/api-precio.js';

let _app = null;
const _charts = {};
let _timeframe = '1D';
let _lastMetrics = null;

// ── Aggregation helpers (OHLCV) ────────────────────────────────────────
function aggregateWeekly(data) {
  const map = new Map();
  data.forEach(c => {
    const key = opDateToBar(c.time, '1W');
    if (!map.has(key)) {
      map.set(key, { time: key, open: c.open, high: c.high, low: c.low, close: c.close });
    } else {
      const b = map.get(key);
      b.high  = Math.max(b.high, c.high);
      b.low   = Math.min(b.low,  c.low);
      b.close = c.close; // última vela del período
    }
  });
  return [...map.values()].sort((a, b) => a.time < b.time ? -1 : 1);
}

function aggregateMonthly(data) {
  const map = new Map();
  data.forEach(c => {
    const key = c.time.slice(0, 7) + '-01';
    if (!map.has(key)) {
      map.set(key, { time: key, open: c.open, high: c.high, low: c.low, close: c.close });
    } else {
      const b = map.get(key);
      b.high  = Math.max(b.high, c.high);
      b.low   = Math.min(b.low,  c.low);
      b.close = c.close;
    }
  });
  return [...map.values()].sort((a, b) => a.time < b.time ? -1 : 1);
}

function opDateToBar(dateStr, tf) {
  if (!dateStr) return dateStr;
  if (tf === '1W') {
    const d = new Date(dateStr + 'T12:00:00Z');
    const dow = d.getUTCDay();
    const diff = dow === 0 ? -6 : 1 - dow;
    const mon = new Date(d);
    mon.setUTCDate(d.getUTCDate() + diff);
    return mon.toISOString().slice(0, 10);
  }
  if (tf === '1M') return dateStr.slice(0, 7) + '-01';
  return dateStr;
}

function setChartTimeframe(tf) {
  _timeframe = tf;
  if (_charts.ro)   { try { _charts.ro.disconnect(); } catch {} delete _charts.ro; }
  if (_charts.price){ try { _charts.price.remove();  } catch {} delete _charts.price; }
  delete _charts.priceSeries;
  delete _charts.compraSeries;
  delete _charts.ventaSeries;
  delete _charts._building;
  if (_lastMetrics) renderChartPrice(_lastMetrics);
}

const PH = [
  {l:'Ene 24',y:39500},{l:'Feb 24',y:47000},{l:'Mar 24',y:63800},{l:'Abr 24',y:63000},
  {l:'May 24',y:61500},{l:'Jun 24',y:67000},{l:'Jul 24',y:66000},{l:'Ago 24',y:59000},
  {l:'Sep 24',y:63000},{l:'Oct 24',y:68000},{l:'Nov 24',y:95000},{l:'Dic 24',y:97000},
  {l:'Ene 25',y:102000},{l:'Feb 25',y:95000},{l:'Mar 25',y:87000},{l:'Abr 25',y:83000},
  {l:'May 25',y:95000},{l:'Jun 25',y:105000},{l:'Jul 25',y:119000},{l:'Ago 25',y:125000},
  {l:'Sep 25',y:110000},{l:'Oct 25',y:107000},{l:'Nov 25',y:100000},{l:'Dic 25',y:92000},
  {l:'Ene 26',y:85000},{l:'Feb 26',y:78000},{l:'Mar 26',y:68000},
];

function fIdx(fecha) {
  if(!fecha)return 0;
  const d=new Date(fecha+'T12:00:00');
  return Math.max(0,Math.min((d.getFullYear()-2024)*12+d.getMonth(),PH.length-1));
}

export function init(app) {
  _app = app;
  window.addEventListener('alertas:updated', renderAlertas);
}

export function destroy() {
  window.removeEventListener('alertas:updated', renderAlertas);
  if (_charts.ro)   { try { _charts.ro.disconnect(); } catch {} delete _charts.ro; }
  if (_charts.price){ try { _charts.price.remove();  } catch {} delete _charts.price; }
  delete _charts.priceSeries;
  delete _charts.compraSeries;
  delete _charts.ventaSeries;
  delete _charts._building;
}

export function render() {
  destroy();
  const m = getMetrics();
  _lastMetrics = m;
  const el = document.getElementById('dash-content');
  if (!el) return;
  if (!m) {
    el.innerHTML = `<div class="welcome">
      <h1>₿ BTC Portfolio</h1>
      <p>Importá tu Excel BTC_CONTABLE.xlsx o registrá tu primera compra manualmente para comenzar.</p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <button class="btn btn-g" onclick="showTab('operaciones',document.querySelectorAll('.tab-btn')[3])">⚡ Registrar Compra</button>
        <button class="btn btn-outline" onclick="showTab('importar',document.querySelectorAll('.tab-btn')[8])">📥 Importar Excel</button>
      </div>
    </div>`;
    return;
  }

  const bm = {
    DISPONIBLE:'<span class="badge badge-green">● DISP.</span>',
    PARCIAL:'<span class="badge badge-yellow">◑ PARC.</span>',
    CERRADO:'<span class="badge badge-red">○ CERR.</span>',
  };

  // 1. Hero — 4 KPIs
  let html = `<div class="dash-hero">
    <div class="dash-hero-grid">
      <div class="dash-stat">
        <div class="dash-stat-label">🏦 Portafolio Total</div>
        <div class="dash-stat-value">${fu(m.portafolio)}</div>
        <div class="dash-stat-sub">BTC + USDT libre</div>
      </div>
      <div class="dash-stat">
        <div class="dash-stat-label">₿ BTC Disponible</div>
        <div class="dash-stat-value green">${fbtc(m.btcDispTotal)}</div>
        <div class="dash-stat-sub">≈ ${fu(m.valorBtcHoy)}</div>
      </div>
      <div class="dash-stat">
        <div class="dash-stat-label">📈 PNL Realizado</div>
        <div class="dash-stat-value" style="color:${m.gananciaTotal>=0?'var(--green)':'var(--red)'}">${fu(m.gananciaTotal)}</div>
        <div class="dash-stat-sub">ganancias cobradas</div>
      </div>
      <div class="dash-stat">
        <div class="dash-stat-label">💵 USDT Libre</div>
        <div class="dash-stat-value" style="color:${m.usdtLibre>=0?'var(--green)':'var(--red)'}">${fu(m.usdtLibre)}</div>
        <div class="dash-stat-sub">líquido disponible</div>
      </div>
    </div>
  </div>`;

  // 2. On-Chain (condicional)
  const d = window.ocGlobalData;
  if (d && d.valid) {
    const diffUsd = d.totalUSD - m.portafolio;
    const diffBtc = d.totalBTC - m.btcDispTotal;
    html += `<div class="dash-section">
      <div class="dash-section-title">🔎 Liquidez On-Chain</div>
      <div class="dash-metric-grid">
        <div class="dash-metric"><div class="dash-metric-icon">💰</div><div class="dash-metric-label">Portfolio Total</div><div class="dash-metric-value" style="color:var(--gold)">${fu(d.totalUSD)}</div><div class="dash-metric-sub" style="color:${diffUsd>=0?'var(--green)':'var(--red)'}">Δ ${diffUsd>=0?'+':''}$${Math.abs(diffUsd).toFixed(0)}</div></div>
        <div class="dash-metric"><div class="dash-metric-icon">🏦</div><div class="dash-metric-label">Stablecoins</div><div class="dash-metric-value" style="color:var(--blue)">${fu(d.stableUSD)}</div><div class="dash-metric-sub">${d.wallets} wallets</div></div>
        <div class="dash-metric"><div class="dash-metric-icon">₿</div><div class="dash-metric-label">BTC Total</div><div class="dash-metric-value" style="color:var(--green)">${d.totalBTC.toFixed(6)}</div><div class="dash-metric-sub" style="color:${diffBtc>=0?'var(--green)':'var(--red)'}">Δ ${diffBtc>=0?'+':''}${diffBtc.toFixed(6)}</div></div>
        <div class="dash-metric"><div class="dash-metric-icon">🔗</div><div class="dash-metric-label">Txs BTC</div><div class="dash-metric-value">${d.totalTxs.toLocaleString()}</div></div>
      </div>
    </div>`;
  }

  // 3. Métricas — grilla con jerarquía (Breakeven y PPP span 2)
  html += `<div class="dash-section">
    <div class="dash-section-title">📊 Métricas del Portafolio</div>
    <div class="dash-metric-grid">
      <div class="dash-metric" style="grid-column:span 2"><div class="dash-metric-icon">⚖️</div><div class="dash-metric-label">Breakeven</div><div class="dash-metric-value" style="color:var(--gold)">${fu(m.breakeven)}</div><div class="dash-metric-sub">precio al que la posición no pierde</div></div>
      <div class="dash-metric" style="grid-column:span 2"><div class="dash-metric-icon">📊</div><div class="dash-metric-label">PPP Global</div><div class="dash-metric-value" style="color:var(--blue)">${fu(m.ppp)}</div><div class="dash-metric-sub">precio promedio ponderado de compra</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">📉</div><div class="dash-metric-label">PNL Latente</div><div class="dash-metric-value" style="color:${m.pnlLatente>=0?'var(--green)':'var(--red)'}">${fu(m.pnlLatente)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">🔄</div><div class="dash-metric-label">BTC Operado</div><div class="dash-metric-value">${fbtc(m.btcNetoTotal)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">💸</div><div class="dash-metric-label">Fees Totales</div><div class="dash-metric-value">${fu(m.feesTotal)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">🏦</div><div class="dash-metric-label">Dinero Extraído</div><div class="dash-metric-value" style="color:${m.retirosTotales>0?'var(--gold)':'var(--muted)'}">${fu(m.retirosTotales)}</div></div>
    </div>
  </div>`;

  // 4. Gráfico BTC
  html += `<div class="chart-card">
    <div class="chart-title">
      <span>📊 BTC/USDT — Historial + Operaciones</span>
      <div style="display:flex;align-items:center;gap:12px">
        <div class="tf-selector">
          <button class="tf-btn ${_timeframe==='1D'?'active':''}" onclick="setChartTimeframe('1D')">1D</button>
          <button class="tf-btn ${_timeframe==='1W'?'active':''}" onclick="setChartTimeframe('1W')">1W</button>
          <button class="tf-btn ${_timeframe==='1M'?'active':''}" onclick="setChartTimeframe('1M')">1M</button>
        </div>
        <div class="chart-legend">
          <div class="leg-item"><div class="leg-dot" style="background:var(--gold)"></div>Precio</div>
          <div class="leg-item"><div class="leg-dot" style="background:var(--green)"></div>Compra</div>
          <div class="leg-item"><div class="leg-dot" style="background:var(--red)"></div>Venta</div>
        </div>
      </div>
    </div>
    <div class="dash-chart-wrap"><div id="chart-price-lw"></div></div>
  </div>`;

  // 5. Tabla resumen lotes
  html += `<div class="sec-head"><span>Lotes de Compra</span></div>
  <div class="table-wrap"><table>
    <thead><tr>
      <th>ID</th><th>Fecha</th><th>Inversión</th><th>P. Compra</th>
      <th>BTC Neto</th><th>BTC Disp.</th><th>Hoy Vale</th><th>PNL %</th><th>Estado</th>
    </tr></thead><tbody>`;
  m.lotes.forEach(l => {
    let pnlV = l.pnlLote;
    if (l.estado==='CERRADO') {
      const vl = m.ventas.filter(v=>v.loteId===l.id);
      const n=vl.reduce((s,v)=>s+v.neto,0), c=vl.reduce((s,v)=>s+v.costoBase,0);
      pnlV = c>0?(n-c)/c:0;
    }
    html += `<tr class="${l.descontado?'descontado':''}">
      <td><span class="lote-id">${l.id}</span>${l.descontado?' <span class="badge badge-gray" style="font-size:8px;margin-left:4px">DESC.</span>':''}</td>
      <td>${d2s(l.fecha)}</td><td>${fu(l.inversion)}</td>
      <td class="bl">${fu(l.precioCompra)}</td>
      <td class="mu">${fbtc(l.btcNeto)}</td>
      <td class="gr">${fbtc(l.btcDisponible)}</td>
      <td>${l.hayVale>0?fu(l.hayVale):'<span class="mu">—</span>'}</td>
      <td class="${pnlV>=0?'pos':'neg'}">${fpct(pnlV)}</td>
      <td>${bm[l.estado]||l.estado}</td>
    </tr>`;
  });
  html += `</tbody><tfoot><tr>
    <td colspan="2">TOTAL (${m.lotesActivos.length})</td>
    <td>${fu(m.invTotal)}</td><td>—</td>
    <td class="mu">${fbtc(m.btcNetoTotal)}</td>
    <td class="gr">${fbtc(m.btcDispTotal)}</td>
    <td class="or">${fu(m.valorBtcHoy)}</td>
    <td class="${m.pnlLatPct>=0?'pos':'neg'}">${fpct(m.pnlLatPct)}</td><td>—</td>
  </tr></tfoot></table></div>`;

  // 6. Tabla resumen ventas
  if (m.ventas.length) {
    html += `<div class="sec-head"><span>Ventas Realizadas</span></div>
    <div class="table-wrap"><table>
      <thead><tr>
        <th>ID</th><th>Lote</th><th>Fecha</th><th>BTC</th><th>P. Venta</th>
        <th>Neto</th><th>Costo</th><th>Ganancia</th><th>ROI</th><th>Días</th>
      </tr></thead><tbody>`;
    m.ventas.forEach(v => {
      html += `<tr class="${v.descontado?'descontado':''}">
        <td class="mu" style="font-size:9px">${v.id}${v.descontado?' <span class="badge badge-gray" style="font-size:8px;margin-left:4px">DESC.</span>':''}</td>
        <td><span class="lote-id">${v.loteId||'FIFO'}</span></td>
        <td>${d2s(v.fecha)}</td>
        <td class="mu">${fbtc(v.btcVendido)}</td>
        <td class="or">${fu(v.precioVenta)}</td>
        <td>${fu(v.neto)}</td>
        <td class="mu">${fu(v.costoBase)}</td>
        <td class="pos">+${fu(v.ganancia)}</td>
        <td class="pos">${fpct(v.roi)}</td>
        <td class="mu">${v.dias}d</td>
      </tr>`;
    });
    html += `</tbody><tfoot><tr>
      <td colspan="5">TOTAL</td>
      <td>${fu(m.netoVentasTotal)}</td>
      <td class="mu">${fu(m.costoVentasTotal)}</td>
      <td class="pos">+${fu(m.gananciaTotal)}</td>
      <td class="pos">${fpct(m.roiRealizado)}</td><td>—</td>
    </tr></tfoot></table></div>`;
  }

  el.innerHTML = html;
  renderChartPrice(m);
  renderAlertas();
}

function renderAlertas() {
  const el = document.getElementById('alertas-list');
  if (!el) return;
  const alertas = getAlertas();
  if (!alertas.length) { el.innerHTML = '<p style="color:var(--muted);font-size:11px">Sin alertas configuradas.</p>'; return; }
  el.innerHTML = alertas.map((a, i) => `
    <div style="display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid var(--border);font-size:11px;${a.disparada?'opacity:.5':''}">
      <span style="color:var(--gold)">${a.tipo === 'above' ? '↑' : '↓'}</span>
      <span>$${a.precio.toLocaleString()}</span>
      ${a.disparada ? '<span class="badge badge-gray" style="font-size:9px">DISPARADA</span>' : '<span class="badge badge-green" style="font-size:9px">ACTIVA</span>'}
      <button onclick="borrarAlerta(${i})" style="margin-left:auto;background:none;border:none;color:var(--red);cursor:pointer;font-size:12px">×</button>
    </div>`).join('');
}

function _crearAlerta(precio, tipo) {
  const alertas = getAlertas();
  alertas.push({ id: 'A-' + Date.now(), precio, tipo, disparada: false, ts: Date.now() });
  saveAlertas(alertas);
  renderAlertas();
  const el = document.getElementById('alerta-precio');
  if (el) el.value = '';
  sN(`Alerta: BTC ${tipo === 'above' ? '↑' : '↓'} $${precio.toLocaleString()}`, 'ok');
}

function agregarAlerta() {
  const precio = parseFloat(document.getElementById('alerta-precio')?.value) || 0;
  const tipo   = document.getElementById('alerta-tipo')?.value || 'above';
  if (!precio) { sN('Ingresá un precio objetivo', 'err'); return; }
  if (Notification.permission === 'default') {
    Notification.requestPermission().then(() => _crearAlerta(precio, tipo));
  } else {
    _crearAlerta(precio, tipo);
  }
}

function borrarAlerta(idx) {
  const alertas = getAlertas();
  alertas.splice(idx, 1);
  saveAlertas(alertas);
  renderAlertas();
}

async function renderChartPrice(m) {
  if (_charts._building) return;
  _charts._building = true;
  const container = document.getElementById('chart-price-lw');
  if (!container) { _charts._building = false; return; }

  const history = await getBtcHistory();
  if (!history.length) {
    container.innerHTML = '<p style="color:var(--muted);font-size:11px;padding:20px;text-align:center">Sin datos históricos — verificar conexión</p>';
    _charts._building = false;
    return;
  }

  // Actualizar vela de hoy con precio actual
  const today = new Date().toISOString().slice(0, 10);
  const raw = history.map(c => ({ ...c }));
  const todayIdx = raw.findIndex(c => c.time === today);
  if (todayIdx >= 0) {
    const c = raw[todayIdx];
    raw[todayIdx] = { time: today, open: c.open, high: Math.max(c.high, m.precio), low: Math.min(c.low, m.precio), close: m.precio };
  } else {
    const futureIdx = raw.findIndex(c => c.time > today);
    if (futureIdx >= 0) raw.splice(futureIdx);
    raw.push({ time: today, open: m.precio, high: m.precio, low: m.precio, close: m.precio });
  }

  // Agregar data según temporalidad
  let data;
  if (_timeframe === '1W')      data = aggregateWeekly(raw);
  else if (_timeframe === '1M') data = aggregateMonthly(raw);
  else                          data = raw;

  const chart = LightweightCharts.createChart(container, {
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#6b8fa8' },
    grid: { vertLines: { color: 'rgba(26,58,82,.3)' }, horzLines: { color: 'rgba(26,58,82,.3)' } },
    rightPriceScale: { borderColor: '#1a3a52', scaleMargins: { top: 0.12, bottom: 0.08 } },
    timeScale: { borderColor: '#1a3a52', timeVisible: false },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    handleScroll: true,
    handleScale: true,
    width: container.clientWidth,
    height: 320,
  });

  // Serie de velas japonesas
  const series = chart.addCandlestickSeries({
    upColor:          '#00e5a0',
    downColor:        '#ff4d6d',
    borderUpColor:    '#00e5a0',
    borderDownColor:  '#ff4d6d',
    wickUpColor:      '#00e5a0',
    wickDownColor:    '#ff4d6d',
    priceFormat: { type: 'price', precision: 0, minMove: 1 },
  });
  series.setData(data);

  // Serie de compras — puntos en precio exacto
  const compraData = (m.lotesActivos || [])
    .filter(l => l.fecha && l.precioCompra)
    .map(l => ({ time: opDateToBar(l.fecha, _timeframe), value: l.precioCompra }))
    .sort((a, b) => a.time < b.time ? -1 : 1);

  if (compraData.length) {
    const cs = chart.addLineSeries({
      color: '#00e5a0',
      lineVisible: false,
      pointMarkersVisible: true,
      pointMarkersRadius: 5,
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 7,
      crosshairMarkerBorderColor: '#00e5a0',
      crosshairMarkerBackgroundColor: '#00e5a0',
    });
    cs.setData(compraData);
    _charts.compraSeries = cs;
  }

  // Serie de ventas — puntos en precio exacto
  const ventaData = (m.ventasActivas || [])
    .filter(v => v.fecha && v.precioVenta)
    .map(v => ({ time: opDateToBar(v.fecha, _timeframe), value: v.precioVenta }))
    .sort((a, b) => a.time < b.time ? -1 : 1);

  if (ventaData.length) {
    const vs = chart.addLineSeries({
      color: '#ff4d6d',
      lineVisible: false,
      pointMarkersVisible: true,
      pointMarkersRadius: 5,
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 7,
      crosshairMarkerBorderColor: '#ff4d6d',
      crosshairMarkerBackgroundColor: '#ff4d6d',
    });
    vs.setData(ventaData);
    _charts.ventaSeries = vs;
  }

  // Líneas horizontales BE + PPP
  if (m.breakeven > 0) {
    series.createPriceLine({
      price: m.breakeven, color: 'rgba(245,166,35,.7)', lineWidth: 1,
      lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: 'BE',
    });
  }
  if (m.ppp > 0 && Math.abs(m.ppp - m.breakeven) > 100) {
    series.createPriceLine({
      price: m.ppp, color: 'rgba(56,189,248,.6)', lineWidth: 1,
      lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: 'PPP',
    });
  }

  chart.timeScale().fitContent();

  _charts.ro = new ResizeObserver(() => {
    if (container.clientWidth > 0) {
      chart.applyOptions({ width: container.clientWidth });
      chart.timeScale().fitContent();
    }
  });
  _charts.ro.observe(container);

  _charts._building = false;
  _charts.price = chart;
  _charts.priceSeries = series;
}

window.agregarAlerta    = agregarAlerta;
window.borrarAlerta     = borrarAlerta;
window.setChartTimeframe = setChartTimeframe;
