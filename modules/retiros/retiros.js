import { getMetrics } from '../../core/engine.js';
import { fu, d2s } from '../../core/utils.js';

let _app = null;
export function init(app) { _app = app; }
export function destroy() {}

export function render() {
  const el = document.getElementById('retiros-content');
  if (!el) return;
  const m = getMetrics();
  if (!m.retiros?.length) { el.innerHTML = '<p style="color:var(--muted);padding:40px 0">Sin retiros registrados.</p>'; return; }
  let html = `<div class="sec-head"><span>Registro de Extracciones (${m.retiros.length})</span></div>
  <div class="table-wrap"><table>
    <thead><tr>
      <th>ID</th><th>Venta Origen</th><th>Bloque</th><th>Fecha</th><th>Monto Extraído</th>
      <th>Nota</th><th></th>
    </tr></thead><tbody>`;
  m.retiros.slice().reverse().forEach(r => {
    html += `<tr class="${r.descontado ? 'descontado' : ''}">
      <td class="mu" style="font-size:9px">${r.id}${r.descontado ? ' <span class="badge badge-gray" style="font-size:8px;margin-left:4px">DESC.</span>' : ''}</td>
      <td><span class="lote-id">${r.ventaId || '—'}</span></td>
      <td class="mu">${r.lote?.id || '—'}</td>
      <td>${d2s(r.fecha)}</td>
      <td class="neg">${fu(r.montoUsdt)}</td>
      <td class="mu">${r.nota || '—'}</td>
      <td class="ctr">
        <button class="act-btn desc ${r.descontado ? 'on' : ''}" onclick="toggleDesc('retiro','${r.id}')">◉</button>
        <button class="act-btn del" onclick="delRetiro('${r.id}')">×</button>
      </td>
    </tr>`;
  });
  html += `</tbody><tfoot><tr>
    <td colspan="4">TOTAL RETIRADO (ACTIVO)</td>
    <td class="neg">${fu(m.retirosTotales)}</td>
    <td colspan="2">—</td>
  </tr></tfoot></table></div>`;
  el.innerHTML = html;
}
