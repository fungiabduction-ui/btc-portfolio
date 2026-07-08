import { getMetrics } from '../../core/engine.js';
import { fu, fbtc, fpct, d2s } from '../../core/utils.js';

let _app = null;
export function init(app) { _app = app; }
export function destroy() {}

export function render() {
  const el = document.getElementById('ventas-content');
  if (!el) return;
  const m = getMetrics();
  if (!m.ventas?.length) { el.innerHTML = '<p style="color:var(--muted);padding:40px 0">Sin ventas registradas.</p>'; return; }
  let html = `<div class="sec-head"><span>Tabla Completa de Ventas (${m.ventas.length})</span></div>
  <div class="table-wrap"><table>
    <thead><tr>
      <th>ID</th><th>Lote</th><th>Fecha</th><th>BTC Vendido</th><th>P. Venta</th>
      <th>Bruto</th><th>Fee</th><th>Neto</th><th>Costo Base</th><th>Ganancia</th><th>ROI</th><th>Días</th><th></th>
    </tr></thead><tbody>`;
  m.ventas.forEach(cv => {
    const descontado = cv.descontado;
    html += `<tr class="${descontado ? 'descontado' : ''}">
      <td class="mu" style="font-size:9px">${cv.id}${descontado ? ' <span class="badge badge-gray">DESC.</span>' : ''}</td>
      <td>${cv.modo === 'fifo'
        ? `<span class="badge badge-blue" style="font-size:9px">FIFO</span> <span class="mu" style="font-size:9px">${cv.lotesConsumidos?.length||1}L</span>`
        : `<span class="lote-id">${cv.loteId}</span>`
      }</td>
      <td>${d2s(cv.fecha)}</td><td class="mu">${fbtc(cv.btcVendido)}</td>
      <td class="or">${fu(cv.precioVenta)}</td>
      <td>${fu(cv.bruto || 0)}</td><td class="mu">${fu(cv.fee || 0)}</td>
      <td class="gr">${fu(cv.neto || 0)}</td>
      <td class="mu">${fu(cv.costoBase || 0)}</td>
      <td class="pos">+${fu(cv.ganancia || 0)}</td>
      <td class="${(cv.roi || 0) >= 0 ? 'pos' : 'neg'}">${fpct(cv.roi || 0)}</td>
      <td class="mu">${cv.dias || 0}d</td>
      <td class="ctr">
        <button class="act-btn desc ${descontado ? 'on' : ''}" onclick="toggleDesc('venta','${cv.id}')">◉</button>
        <button class="act-btn edit" onclick="editVenta('${cv.id}')">✏</button>
        <button class="act-btn del" onclick="delVenta('${cv.id}')">×</button>
      </td>
    </tr>`;
  });
  html += `</tbody><tfoot><tr>
    <td colspan="7">TOTAL</td>
    <td class="gr">${fu(m.netoVentasTotal)}</td>
    <td class="mu">${fu(m.costoVentasTotal)}</td>
    <td class="pos">+${fu(m.gananciaTotal)}</td>
    <td class="pos">${fpct(m.roiRealizado)}</td>
    <td colspan="2">—</td>
  </tr></tfoot></table></div>`;
  el.innerHTML = html;
}
