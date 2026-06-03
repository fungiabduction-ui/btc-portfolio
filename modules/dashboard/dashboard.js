import { getMetrics } from '../../core/engine.js';
import { fu, fbtc, fpct, d2s, sN } from '../../core/utils.js';
import { getAlertas, saveAlertas } from '../../core/api-precio.js';

let _app = null;
const _charts = {};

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
  Object.values(_charts).forEach(c => { try { c.destroy(); } catch(e) {} });
  Object.keys(_charts).forEach(k => delete _charts[k]);
}

export function render() {
  destroy();
  const m = getMetrics();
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

  // Panel Hero
  let html = `<div class="dash-hero">
    <div class="dash-hero-grid">
      <div class="dash-stat">
        <div class="dash-stat-label">🏦 Portafolio Total</div>
        <div class="dash-stat-value">${fu(m.portafolio)}</div>
        <div class="dash-stat-sub">BTC + USDT libre</div>
      </div>
      <div class="dash-stat-divider"></div>
      <div class="dash-stat">
        <div class="dash-stat-label">₿ BTC Disponible</div>
        <div class="dash-stat-value green">${fbtc(m.btcDispTotal)}</div>
        <div class="dash-stat-sub">≈ ${fu(m.valorBtcHoy)}</div>
      </div>
    </div>
  </div>`;

  // On-Chain Panel
  const d = window.ocGlobalData;
  if (d && d.valid) {
    const diffUsd = d.totalUSD - m.portafolio;
    const diffBtc = d.totalBTC - m.btcDispTotal;
    const diffStables = d.stableUSD - m.usdtLibre;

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

  // Panel Métricas
  html += `<div class="dash-section">
    <div class="dash-section-title">📊 Métricas del Portafolio</div>
    <div class="dash-metric-grid">
      <div class="dash-metric"><div class="dash-metric-icon">₿</div><div class="dash-metric-label">BTC Disponible</div><div class="dash-metric-value">${fbtc(m.btcDispTotal)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">💵</div><div class="dash-metric-label">USDT Libre</div><div class="dash-metric-value" style="color:${m.usdtLibre>=0?'var(--green)':'var(--red)'}">${fu(m.usdtLibre)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">📈</div><div class="dash-metric-label">PNL Realizado</div><div class="dash-metric-value" style="color:${m.gananciaTotal>=0?'var(--green)':'var(--red)'}">${fu(m.gananciaTotal)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">📉</div><div class="dash-metric-label">PNL Latente</div><div class="dash-metric-value" style="color:${m.pnlLatente>=0?'var(--green)':'var(--red)'}">${fu(m.pnlLatente)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">⚖️</div><div class="dash-metric-label">Breakeven</div><div class="dash-metric-value">${fu(m.breakeven)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">📊</div><div class="dash-metric-label">PPP Global</div><div class="dash-metric-value" style="color:var(--blue)">${fu(m.ppp)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">🔄</div><div class="dash-metric-label">BTC Operado</div><div class="dash-metric-value">${fbtc(m.btcNetoTotal)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">💸</div><div class="dash-metric-label">Fees Totales</div><div class="dash-metric-value">${fu(m.feesTotal)}</div></div>
      <div class="dash-metric"><div class="dash-metric-icon">🏦</div><div class="dash-metric-label">Dinero Extraído</div><div class="dash-metric-value" style="color:${m.retirosTotales>0?'var(--gold)':'var(--muted)'}">${fu(m.retirosTotales)}</div></div>
    </div>
  </div>`;

  // Posición + Liquidez
  html += `<div class="dash-section">
    <div class="dash-section-title">📍 Posición & Liquidez</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">
      <div>
        <div style="font-size:9px;text-transform:uppercase;letter-spacing:1px;color:var(--muted);margin-bottom:10px">Posición Activa</div>
        <div class="math-row"><span class="math-key">BTC disponible</span><span class="math-val">${fbtc(m.btcDispTotal)}</span></div>
        <div class="math-row"><span class="math-key">Inversión activa</span><span class="math-val">${fu(m.invActivaTotal)}</span></div>
        <div class="math-row"><span class="math-key">Breakeven</span><span class="math-val">${fu(m.breakeven)}</span></div>
        <div class="math-row"><span class="math-key">PNL latente</span><span class="math-val" style="color:${m.pnlLatente>=0?'var(--green)':'var(--red)'}">${fu(m.pnlLatente)}</span></div>
      </div>
      <div>
        <div style="font-size:9px;text-transform:uppercase;letter-spacing:1px;color:var(--muted);margin-bottom:10px">Liquidez</div>
        <div class="math-row"><span class="math-key">Ventas cobradas</span><span class="math-val">${fu(m.netoVentasTotal)}</span></div>
        <div class="math-row"><span class="math-key">Reinversiones</span><span class="math-val">${fu(m.reinv)}</span></div>
        <div class="math-row"><span class="math-key">USDT libre</span><span class="math-val green">${fu(m.usdtLibre)}</span></div>
      </div>
    </div>
  </div>`;

  // Chart
  html += `<div class="chart-card">
    <div class="chart-title">
      <span>📊 BTC/USDT — Historial + Operaciones</span>
      <div class="chart-legend">
        <div class="leg-item"><div class="leg-dot" style="background:var(--gold)"></div>Precio</div>
        <div class="leg-item"><div class="leg-dot" style="background:var(--green)"></div>Compra</div>
        <div class="leg-item"><div class="leg-dot" style="background:var(--red)"></div>Venta</div>
      </div>
    </div>
    <div class="dash-chart-wrap"><canvas id="chart-price" height="90"></canvas><div id="chart-tooltip" class="dash-tooltip"></div></div>
  </div>`;

  // Tabla resumen lotes
  html += `<div class="sec-head"><span>Lotes de Compra</span></div>
  <div class="table-wrap"><table>
    <thead><tr>
      <th>ID</th><th>Fecha</th><th>Inversión</th><th>P. Compra</th>
      <th>BTC Neto</th><th>BTC Disp.</th><th>Hoy Vale</th><th>PNL %</th><th>Estado</th>
    </tr></thead><tbody>`;
  m.lotes.forEach(l => {
    const cls = l.pnlLote>=0?'pos':'neg';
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

  // Tabla resumen ventas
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
        <td><span class="lote-id">${v.loteId}</span></td>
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

  // Tarjetas matemáticas movidas desde Proyecciones
  html+=`<div class="math-grid">
    <div class="math-card">
      <div class="math-card-title">Posición Activa</div>
      <div class="math-row"><span class="math-key">BTC disponible</span><span class="math-val">${fbtc(m.btcDispTotal)}</span></div>
      <div class="math-row"><span class="math-key">Inversión activa</span><span class="math-val">${fu(m.invActivaTotal)}</span></div>
      <div class="math-row"><span class="math-key">Breakeven</span><span class="math-val">${fu(m.breakeven)}</span></div>
      <div class="math-row"><span class="math-key">PNL latente</span><span class="math-val ${m.pnlLatente>=0?'green':'red'}">${fu(m.pnlLatente)}</span></div>
      <div class="math-row"><span class="math-key">PNL latente %</span><span class="math-val ${m.pnlLatPct>=0?'green':'red'}">${fpct(m.pnlLatPct)}</span></div>
    </div>
    <div class="math-card">
      <div class="math-card-title">Liquidez</div>
      <div class="math-row"><span class="math-key">Ventas cobradas</span><span class="math-val">${fu(m.netoVentasTotal)}</span></div>
      <div class="math-row"><span class="math-key">Reinversiones</span><span class="math-val">${fu(m.reinv)}</span></div>
      <div class="math-row"><span class="math-key">USDT libre</span><span class="math-val green">${fu(m.usdtLibre)}</span></div>
      <div class="math-row"><span class="math-key">USDT → BTC ahora</span><span class="math-val blue">${fbtc(m.usdtLibre/(m.precio||1))}</span></div>
      <div class="math-row"><span class="math-key">Portafolio total</span><span class="math-val gold">${fu(m.portafolio)}</span></div>
    </div>
  </div>`;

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

function renderChartPrice(m) {
  const canvas=document.getElementById('chart-price');
  if(!canvas)return;
  const labels=PH.map(p=>p.l);
  const precios=PH.map(p=>p.y);
  precios[precios.length-1]=m.precio;
  const pC=new Array(labels.length).fill(null);
  const pV=new Array(labels.length).fill(null);
  m.lotesActivos.forEach(l=>{const i=fIdx(l.fecha);pC[i]=precios[i];});
  m.ventasActivas.forEach(v=>{const i=fIdx(v.fecha);pV[i]=precios[i];});
  const beData=new Array(labels.length).fill(m.breakeven>0?m.breakeven:null);

  // Datos para tooltips
  const lotepoints={};
  const ventapoints={};
  m.lotesActivos.forEach(l=>{const i=fIdx(l.fecha);lotepoints[i]={...l,type:'lote'};});
  m.ventasActivas.forEach(v=>{const i=fIdx(v.fecha);ventapoints[i]={...v,type:'venta'};});

  _charts.price = new Chart(canvas.getContext('2d'), {
    type:'line',
    data:{
      labels,
      datasets:[
        {label:'BTC/USDT',data:precios,borderColor:'rgba(245,166,35,.9)',borderWidth:2,
          backgroundColor:ctx=>{const g=ctx.chart.ctx.createLinearGradient(0,0,0,280);g.addColorStop(0,'rgba(245,166,35,.18)');g.addColorStop(1,'rgba(245,166,35,0)');return g;},
          fill:true,tension:.4,pointRadius:0,pointHoverRadius:4},
        {label:'Compra',data:pC,showLine:false,pointRadius:9,pointHoverRadius:12,
          pointBackgroundColor:'#00e5a0',pointBorderColor:'#050a0e',pointBorderWidth:2,_pt:lotepoints},
        {label:'Venta',data:pV,showLine:false,pointRadius:9,pointHoverRadius:12,
          pointBackgroundColor:'#ff4d6d',pointBorderColor:'#050a0e',pointBorderWidth:2,pointStyle:'triangle',_pt:ventapoints},
      ]
    },
    options:{
      responsive:true,interaction:{mode:'index',intersect:false},
      onHover:(e,els)=>{
        const tip=document.getElementById('chart-tooltip');
        if(!tip)return;
        if(els.length===0){tip.classList.remove('show');return;}
        const el=els[0];
        const ds=_charts.price.data.datasets[el.datasetIndex];
        if(el.datasetIndex===1&&ds._pt[el.index]){
          const d=ds._pt[el.index];
          tip.innerHTML=`<div class="dash-tooltip-title">${d.id}</div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">Fecha</span><span class="dash-tooltip-val">${d2s(d.fecha)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">BTC Neto</span><span class="dash-tooltip-val">${fbtc(d.btcNeto)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">BTC Disp.</span><span class="dash-tooltip-val" style="color:var(--green)">${fbtc(d.btcDisponible)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">Inversión</span><span class="dash-tooltip-val">${fu(d.inversion)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">P. Compra</span><span class="dash-tooltip-val" style="color:var(--blue)">${fu(d.precioCompra)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">Exchange</span><span class="dash-tooltip-val">${d.exchange||'—'}</span></div>`;
          tip.classList.add('show');
        }else if(el.datasetIndex===2&&ds._pt[el.index]){
          const d=ds._pt[el.index];
          tip.innerHTML=`<div class="dash-tooltip-title">${d.id}</div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">Fecha</span><span class="dash-tooltip-val">${d2s(d.fecha)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">Lote</span><span class="dash-tooltip-val">${d.loteId}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">BTC</span><span class="dash-tooltip-val" style="color:var(--red)">${fbtc(d.btcVendido)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">P. Venta</span><span class="dash-tooltip-val">${fu(d.precioVenta)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">Neto</span><span class="dash-tooltip-val">${fu(d.neto)}</span></div>
            <div class="dash-tooltip-row"><span class="dash-tooltip-key">Ganancia</span><span class="dash-tooltip-val" style="color:var(--green)">+${fu(d.ganancia)}</span></div>`;
          tip.classList.add('show');
        }else{
          tip.classList.remove('show');
        }
      },
      plugins:{legend:{display:false},tooltip:{enabled:false}},
      scales:{
        x:{ticks:{color:'#6b8fa8',maxTicksLimit:10,font:{size:10}},grid:{color:'rgba(26,58,82,.3)'}},
        y:{ticks:{color:'#6b8fa8',callback:v=>'$'+v.toLocaleString(),font:{size:10}},grid:{color:'rgba(26,58,82,.3)'}},
      }
    }
  });

  // Click para animación de venta
  canvas.onclick=function(e){
    const pts=_charts.price.getElementsAtEventForMode(e,'point',{intersect:true},false);
    if(pts.length>0&&pts[0].datasetIndex===1){
      const ring=document.createElement('div');
      ring.className='sold-ring';
      ring.style.left=(e.offsetX-12)+'px';
      ring.style.top=(e.offsetY-12)+'px';
      canvas.parentElement.style.position='relative';
      canvas.parentElement.appendChild(ring);
      setTimeout(()=>ring.remove(),1000);
      sN('🎉 ¡Lote vendido!', 'ok');
    }
  };
}

window.agregarAlerta = agregarAlerta;
window.borrarAlerta  = borrarAlerta;
