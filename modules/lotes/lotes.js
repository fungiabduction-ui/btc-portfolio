import { getMetrics } from '../../core/engine.js';
import { fu, fbtc, fpct, d2s } from '../../core/utils.js';

let _app = null;
export function init(app) { _app = app; }
export function destroy() {}

window.toggleLotesEdit = function() {
  const el = document.getElementById('lotes-content');
  if (!el) return;
  el.classList.toggle('edit-mode');
  const btn = document.getElementById('lotes-edit-btn');
  if (btn) btn.textContent = el.classList.contains('edit-mode') ? '✕ Cerrar' : '✏ Editar';
};

function ageBadge(fechaStr) {
  const dias = Math.floor((Date.now() - new Date(fechaStr)) / 86400000);
  const cls = dias < 90 ? 'edad-badge--new' : dias < 365 ? 'edad-badge--mid' : 'edad-badge--old';
  return `<span class="edad-badge ${cls}">${dias}d</span>`;
}

export function render() {
  const el = document.getElementById('lotes-content');
  if (!el) return;
  const m = getMetrics();
  if (!m.lotes?.length) { el.innerHTML='<p style="color:var(--muted);padding:40px 0">Sin lotes registrados.</p>'; return; }

  const bm = {
    DISPONIBLE: '<span class="badge badge-green">● DISP.</span>',
    PARCIAL:    '<span class="badge badge-yellow">◑ PARC.</span>',
    CERRADO:    '<span class="badge badge-red">○ CERR.</span>',
  };

  const pnlColor = m.pnlLatPct >= 0 ? 'var(--green)' : 'var(--red)';

  let html = `
  <div class="lotes-summary">
    <div class="lotes-summary-item">
      <div class="lotes-summary-label">₿ BTC Disponible</div>
      <div class="lotes-summary-value" style="color:var(--green)">${fbtc(m.btcDispTotal)}</div>
    </div>
    <div class="lotes-summary-item">
      <div class="lotes-summary-label">💰 Valor Hoy</div>
      <div class="lotes-summary-value" style="color:var(--gold)">${fu(m.valorBtcHoy)}</div>
    </div>
    <div class="lotes-summary-item">
      <div class="lotes-summary-label">📈 PNL Latente</div>
      <div class="lotes-summary-value" style="color:${pnlColor}">${fpct(m.pnlLatPct)}</div>
    </div>
    <div class="lotes-summary-actions">
      <button class="btn btn-outline" id="lotes-edit-btn" onclick="toggleLotesEdit()" style="font-size:10px;padding:6px 12px">✏ Editar</button>
    </div>
  </div>
  <div class="sec-head"><span>Tabla Completa de Lotes (${m.lotes.length})</span></div>
  <div class="table-wrap"><table>
    <thead><tr>
      <th>ID</th><th>Fecha</th><th>Edad</th><th>Exchange</th><th>Inv. (USDT)</th><th>Fee</th>
      <th>Inv. Neta</th><th>P. Compra</th><th>BTC Neto</th><th>BTC Vendido</th>
      <th>BTC Disp.</th><th>Inv. Activa</th><th>Hoy Vale</th><th>PNL %</th><th>Estado</th><th></th>
    </tr></thead><tbody>`;

  m.lotes.forEach(l => {
    let pv = l.pnlLote || 0;
    if (l.estado === 'CERRADO') {
      const vl = m.ventas.filter(v => v.loteId === l.id);
      const n = vl.reduce((s,v) => s+v.neto, 0), c = vl.reduce((s,v) => s+v.costoBase, 0);
      pv = c > 0 ? (n-c)/c : 0;
    }
    const estadoClass = l.descontado ? 'descontado'
      : l.estado === 'DISPONIBLE' ? 'lote-row--disp'
      : l.estado === 'PARCIAL'    ? 'lote-row--parc'
      : '';
    html += `<tr class="${estadoClass}">
      <td><span class="lote-id">${l.id}</span>${l.descontado?' <span class="badge badge-gray">DESC.</span>':''}</td>
      <td>${d2s(l.fecha)}</td>
      <td class="edad-cell">${ageBadge(l.fecha)}</td>
      <td class="mu">${l.exchange||'—'}</td>
      <td>${fu(l.inversion)}</td><td class="mu">${fu(l.fee)}</td><td>${fu(l.invNeta)}</td>
      <td class="bl">${fu(l.precioCompra)}</td><td class="mu">${fbtc(l.btcNeto)}</td>
      <td class="mu">${fbtc(l.btcVendido||0)}</td><td class="gr">${fbtc(l.btcDisponible||0)}</td>
      <td>${l.invActiva>0?fu(l.invActiva):'<span class="mu">—</span>'}</td>
      <td>${l.hayVale>0?fu(l.hayVale):'<span class="mu">—</span>'}</td>
      <td class="${pv>=0?'pos':'neg'}">${fpct(pv)}</td>
      <td>${bm[l.estado]||l.estado}</td>
      <td class="ctr">
        <button class="act-btn desc ${l.descontado?'on':''}" onclick="toggleDesc('lote','${l.id}')" title="${l.descontado?'Activar':'Descontar'}">◉</button>
        <button class="act-btn edit" onclick="editLote('${l.id}')" title="Editar">✏</button>
        <button class="act-btn del" onclick="delLote('${l.id}')" title="Eliminar">×</button>
      </td>
    </tr>`;
  });

  html += `</tbody><tfoot><tr>
    <td colspan="2">TOTAL (${m.lotesActivos.length})</td><td>—</td><td>—</td>
    <td>${fu(m.invTotal)}</td><td class="mu">${fu(m.feeComprasTotal)}</td>
    <td>${fu(m.invNetaTotal)}</td><td>—</td>
    <td class="mu">${fbtc(m.btcNetoTotal)}</td>
    <td class="mu">${fbtc(m.lotesActivos.reduce((s,l)=>s+l.btcVendido,0))}</td>
    <td class="gr">${fbtc(m.btcDispTotal)}</td>
    <td>${fu(m.invActivaTotal)}</td>
    <td class="or">${fu(m.valorBtcHoy)}</td>
    <td class="${m.pnlLatPct>=0?'pos':'neg'}">${fpct(m.pnlLatPct)}</td>
    <td colspan="2">—</td>
  </tr></tfoot></table></div>`;

  el.innerHTML = html;
}
