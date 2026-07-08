import { getData, saveData, emptyData, nextLoteId, nextVentaId } from '../../core/store.js';
import { d2s, sN, fu, fbtc, fpct } from '../../core/utils.js';
import { getMetrics } from '../../core/engine.js';

let _app = null;

export function init(app) {
  _app = app;
  setupDrop();
}
export function destroy() {}
export function render() {}

function setupDrop() {
  const dz = document.getElementById('drop-zone');
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag-over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('drag-over'); const f = e.dataTransfer.files[0]; if (f) procesarXlsx(f); });
}

function importarXlsx(input) { const f = input.files[0]; if (f) procesarXlsx(f); }

function procesarXlsx(file) {
  const st = document.getElementById('xlsx-status');
  if (st) st.textContent = '⏳ Leyendo...';
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: true, cellFormula: true });
      const existing = getData() || emptyData();
      let addL = 0, addV = 0, skipL = 0, skipV = 0;

      // LOTES — dedupe por "Orden Compra" (id real del exchange), no por un contador de fila
      const shL = wb.SheetNames.find(n => n.includes('COMPRAS') || n.toLowerCase().includes('lotes'));
      if (shL) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[shL], { defval: '' });
        const existingOrdenes = new Set(existing.lotes.map(l => l.orden).filter(Boolean));
        rows.forEach(row => {
          if (!row['Fecha Compra'] || !row['Inversión (USDT)']) return;
          const orden = String(row['Orden Compra'] || '').trim();
          if (orden && existingOrdenes.has(orden)) { skipL++; return; }
          let fecha = '';
          const rf = row['Fecha Compra'];
          if (rf instanceof Date) fecha = rf.toISOString().split('T')[0];
          else if (typeof rf === 'string') fecha = rf.split('T')[0];
          const inv = parseFloat(row['Inversión (USDT)']) || 0;
          const fee = parseFloat(row['Fee Compra (USDT)']) || inv * 0.00035;
          const invNeta = parseFloat(row['Inversión Neta']) || inv - fee;
          const pc = parseFloat(row['Precio Compra']) || 0;
          const btcNeto = parseFloat(row['BTC Neto historico']) || parseFloat(row['BTC Neto']) || (invNeta / pc) || 0;
          if (!inv || !pc) return;
          const id = nextLoteId(existing);
          existing.lotes.push({ id, fecha, fechaDisplay: d2s(fecha), exchange: String(row['Exchange'] || 'BINGX'),
            inversion: inv, fee, invNeta, precioCompra: pc, btcNeto, orden, nota: '', ts: fecha ? new Date(fecha).getTime() : Date.now() });
          if (orden) existingOrdenes.add(orden);
          addL++;
        });
      }

      // VENTAS — dedupe por (lote, fecha, btc, precio); fee real de la fila si está presente
      const shV = wb.SheetNames.find(n => n.includes('VENTAS'));
      if (shV) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[shV], { defval: '' });
        rows.forEach(row => {
          const rawLote = row['Lote ID'];
          const btcV = parseFloat(row['BTC Vendido']) || 0;
          const pv = parseFloat(row['Precio Venta']) || 0;
          if (!rawLote || String(rawLote) === 'Global' || !btcV || !pv) return;
          let fecha = '';
          const rf = row['Fecha Venta'];
          if (rf instanceof Date) fecha = rf.toISOString().split('T')[0];
          else if (typeof rf === 'string') fecha = rf.split('T')[0];
          const rawLoteStr = String(rawLote).trim();
          const loteMatch = rawLoteStr.match(/^BL-(\d+)$/);
          const loteNum = loteMatch ? parseInt(loteMatch[1], 10) : Math.round(parseFloat(rawLoteStr));
          if (!Number.isFinite(loteNum)) return; // no se pudo resolver el lote de esta fila, se ignora
          const loteId = 'BL-' + String(loteNum).padStart(3, '0');
          const isDupe = existing.ventas.some(v =>
            v.loteId === loteId && v.fecha === fecha &&
            Math.abs(v.btcVendido - btcV) < 1e-9 && Math.abs(v.precioVenta - pv) < 1e-9);
          if (isDupe) { skipV++; return; }
          const bruto = btcV * pv;
          const feeUsdt = parseFloat(row['Fee Venta (USDT)']);
          const feePct = (!isNaN(feeUsdt) && bruto > 0) ? feeUsdt / bruto : 0.00035;
          existing.ventas.push({ id: nextVentaId(existing), fecha, fechaDisplay: d2s(fecha),
            loteId, modo: 'manual',
            btcVendido: btcV, precioVenta: pv, feePct, nota: '', ts: fecha ? new Date(fecha).getTime() : Date.now() });
          addV++;
        });
      }

      localStorage.setItem('btc-motor-v5', JSON.stringify({ ...existing, updatedAt: new Date().toISOString() }));
      window.dispatchEvent(new CustomEvent('data:loaded'));
      const msg = `✅ ${addL} lotes y ${addV} ventas importados. ${skipL + skipV} ignorados.`;
      if (st) { st.textContent = msg; st.style.color = 'var(--green)'; }
      sN(msg.replace('✅ ', ''), 'ok');
    } catch (err) {
      if (st) { st.textContent = '❌ ' + err.message; st.style.color = 'var(--red)'; }
      sN('Error: ' + err.message, 'err');
    }
  };
  reader.readAsArrayBuffer(file);
}

function setPrecioManual() {
  const p = parseFloat(document.getElementById('precio-manual').value) || 0;
  if (!p) { sN('Precio inválido', 'err'); return; }
  const d = getData() || emptyData();
  d.precioAnterior = d.precioActual; d.precioActual = p;
  localStorage.setItem('btc-motor-v5', JSON.stringify({ ...d, updatedAt: new Date().toISOString() }));
  _app.onDataChanged();
  sN(`Precio actualizado: $${p.toLocaleString()}`, 'ok');
}

async function exportarJSON() {
  const d = getData(); if (!d) { sN('Sin datos', 'err'); return; }
  let ocWallets = [];
  try { ocWallets = JSON.parse(localStorage.getItem('oc-wallets-v2')) || []; } catch {}
  let acumConfig = null;
  try { acumConfig = JSON.parse(localStorage.getItem('btc-acum-config')) || null; } catch {}
  const export_ = { ...d, _ocWallets: ocWallets, _acumConfig: acumConfig };
  const json = JSON.stringify(export_, null, 2);
  // Guardar en carpeta btcportfolio_backup via servidor local
  try {
    const res = await fetch('/save-backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json });
    if (res.ok) sN('Backup guardado en btcportfolio_backup/', 'ok');
  } catch {}
  // Descarga en el browser también
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'btc-portfolio-' + new Date().toISOString().split('T')[0] + '.json'; a.click();
}

function exportarExcel() {
  const m = getMetrics();
  if (!m || !m.lotes.length) { sN('Sin datos para exportar', 'err'); return; }

  const wb = XLSX.utils.book_new();

  // ── HOJA COMPRAS ──
  const aoaLotes = [['Lote ID', 'Fecha Compra', 'Inversión (USDT)', 'Fee Compra (USDT)', 'Inversión Neta', 'Precio Compra', 'BTC Neto', 'Exchange', 'Orden Compra', 'BTC Vendido', 'BTC Disponible', 'Inv. Activa', 'Inv Activa %', 'Hay vale', 'PNL Lote', 'Estado']];
  m.lotes.forEach((l, i) => {
    const r = i + 2;
    aoaLotes.push([
      l.id, d2s(l.fecha),
      { v: l.inversion, t: 'n' }, { v: l.fee, t: 'n' }, { v: l.invNeta, t: 'n', f: `C${r}-D${r}` },
      { v: l.precioCompra, t: 'n' }, { v: l.btcNeto, t: 'n', f: `IF(F${r}>0,E${r}/F${r},0)` },
      l.exchange, l.orden,
      { v: l.btcVendido, t: 'n' }, { v: l.btcDisponible, t: 'n', f: `G${r}-J${r}` },
      { v: l.invActiva, t: 'n', f: `K${r}*F${r}` },
      { v: l.invActivaPct, t: 'n', f: `IF(E${r}>0,L${r}/E${r},0)` },
      { v: l.hayVale, t: 'n', f: `K${r}*${m.precio || 0}` },
      { v: l.pnlLote, t: 'n', f: `IF(F${r}>0,((${m.precio || 0}/F${r})-1),0)` },
      l.estado
    ]);
  });
  const wsLotes = XLSX.utils.aoa_to_sheet(aoaLotes);
  XLSX.utils.book_append_sheet(wb, wsLotes, '📘 TABLA DE COMPRAS');

  // ── HOJA VENTAS ──
  if (m.ventas.length) {
    const aoaVentas = [['Venta ID', 'Fecha Venta', 'Lote ID', 'BTC Vendido', 'Precio Venta', 'Bruto USDT', 'Fee Venta (USDT)', 'Neto USDT', 'Costo Base USDT', 'Ganancia USDT', 'ROI %', 'Días', 'Nota']];
    m.ventas.forEach((v, i) => {
      const r = i + 2;
      aoaVentas.push([
        v.id, d2s(v.fecha), v.loteId,
        { v: v.btcVendido, t: 'n' }, { v: v.precioVenta, t: 'n' },
        { v: v.bruto, t: 'n', f: `D${r}*E${r}` },
        { v: v.fee, t: 'n', f: `F${r}*${(typeof v.feePct === 'number' && !isNaN(v.feePct)) ? v.feePct : 0.00035}` },
        { v: v.neto, t: 'n', f: `F${r}-G${r}` },
        { v: v.costoBase, t: 'n' }, { v: v.ganancia, t: 'n', f: `H${r}-I${r}` },
        { v: v.roi, t: 'n', f: `IF(I${r}>0,J${r}/I${r},0)` },
        { v: v.dias, t: 'n' }, v.nota
      ]);
    });
    const wsVentas = XLSX.utils.aoa_to_sheet(aoaVentas);
    XLSX.utils.book_append_sheet(wb, wsVentas, '📕 TABLA DE VENTAS');
  }

  // ── HOJA RETIROS ──
  if (m.retiros.length) {
    const aoaRetiros = [['Retiro ID', 'Fecha Retiro', 'Venta ID', 'Monto (USDT)', 'Nota']];
    m.retiros.forEach(ret => { aoaRetiros.push([ret.id, d2s(ret.fecha), ret.ventaId, { v: ret.montoUsdt, t: 'n' }, ret.nota]); });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoaRetiros), '💸 RETIROS');
  }

  XLSX.writeFile(wb, 'BTC_CONTABLE_' + new Date().toISOString().split('T')[0] + '.xlsx');
}

function importarJSON(input) {
  const f = input.files[0]; if (!f) return;
  const st = document.getElementById('json-status');
  if (st) { st.style.display = ''; st.style.color = 'var(--muted)'; st.textContent = '⏳ Leyendo...'; }
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const d = JSON.parse(e.target.result);
      if (!Array.isArray(d.lotes)) throw new Error('Formato inválido — falta campo "lotes"');
      if (d.ventas !== undefined && !Array.isArray(d.ventas)) throw new Error('Formato inválido — "ventas" no es un array');
      if (d.retiros !== undefined && !Array.isArray(d.retiros)) throw new Error('Formato inválido — "retiros" no es un array');

      // Restaurar wallets on-chain si el campo está presente (incluso [] explícito = "sin wallets")
      const hasWalletsField = Object.prototype.hasOwnProperty.call(d, '_ocWallets') && Array.isArray(d._ocWallets);
      if (hasWalletsField) {
        localStorage.setItem('oc-wallets-v2', JSON.stringify(d._ocWallets));
      }
      // Restaurar plan de acumulación si el campo está presente (incluso null explícito = "sin config")
      const hasAcumField = Object.prototype.hasOwnProperty.call(d, '_acumConfig');
      if (hasAcumField) {
        if (d._acumConfig && typeof d._acumConfig === 'object') {
          localStorage.setItem('btc-acum-config', JSON.stringify(d._acumConfig));
        } else {
          localStorage.removeItem('btc-acum-config');
        }
      }
      const { _ocWallets, _acumConfig, ...portfolioData } = d;
      saveData(portfolioData);
      window.dispatchEvent(new CustomEvent('data:loaded'));
      if (_app && typeof _app.onDataChanged === 'function') _app.onDataChanged();
      if (hasWalletsField && d._ocWallets.length) setTimeout(() => { if (typeof window.ocScanAll === 'function') window.ocScanAll(); }, 300);
      const walletMsg = hasWalletsField ? ` · ${d._ocWallets.length} wallets on-chain` : '';
      const acumMsg = hasAcumField && d._acumConfig && typeof d._acumConfig === 'object' ? ' · plan de acumulación' : '';
      const msg = `✅ ${d.lotes.length} lotes · ${(d.ventas||[]).length} ventas · ${(d.retiros||[]).length} retiros${walletMsg}${acumMsg} importados`;
      if (st) { st.style.color = 'var(--green)'; st.textContent = msg; }
      sN('JSON importado', 'ok');
    } catch(err) {
      if (st) { st.style.color = 'var(--red)'; st.textContent = '❌ ' + err.message; }
      sN('Error: ' + err.message, 'err');
    }
    input.value = '';
  };
  reader.readAsText(f);
}

// ── REPORTE DE GANANCIAS ──
function _poblarAñosReporte() {
  const m = getMetrics();
  const sel = document.getElementById('rep-year');
  if (!sel || !m) return;
  const años = [...new Set((m.ventasActivas || []).map(v => v.fecha?.slice(0,4)).filter(Boolean))].sort().reverse();
  const actual = sel.value;
  sel.innerHTML = '<option value="">Todos</option>' +
    años.map(a => `<option value="${a}" ${a===actual?'selected':''}>${a}</option>`).join('');
}

function generarReporte() {
  const m = getMetrics();
  const el = document.getElementById('reporte-content');
  if (!el) return;
  _poblarAñosReporte();
  if (!m || !m.ventasActivas.length) {
    el.innerHTML = '<p style="color:var(--muted);font-size:11px">Sin ventas registradas.</p>';
    return;
  }
  const año = document.getElementById('rep-year')?.value || '';
  const ventas = m.ventasActivas.filter(v => !año || v.fecha?.startsWith(año));
  if (!ventas.length) {
    el.innerHTML = '<p style="color:var(--muted);font-size:11px">Sin ventas para el período seleccionado.</p>';
    return;
  }
  const totalGan = ventas.reduce((s, v) => s + v.ganancia, 0);
  const totalCosto = ventas.reduce((s, v) => s + v.costoBase, 0);
  const roiTotal = totalCosto > 0 ? totalGan / totalCosto : 0;
  let html = `<div class="table-wrap"><table class="rep-table">
    <thead><tr>
      <th>Fecha</th><th>ID</th><th>Modo</th><th>BTC</th>
      <th>P. Venta</th><th>Costo Base</th><th>Ganancia</th><th>ROI</th>
    </tr></thead><tbody>`;
  ventas.forEach(v => {
    const modoLabel = v.modo === 'fifo'
      ? `<span style="color:var(--gold);font-size:9px">FIFO</span>`
      : `<span style="font-size:9px;color:var(--muted)">${v.loteId}</span>`;
    html += `<tr>
      <td>${d2s(v.fecha)}</td>
      <td class="mu" style="font-size:9px">${v.id}</td>
      <td>${modoLabel}</td>
      <td class="mu">${fbtc(v.btcVendido)}</td>
      <td class="or">${fu(v.precioVenta)}</td>
      <td class="mu">${fu(v.costoBase)}</td>
      <td class="${v.ganancia>=0?'pos':'neg'}">${v.ganancia>=0?'+':''}${fu(v.ganancia)}</td>
      <td class="${v.roi>=0?'pos':'neg'}">${fpct(v.roi)}</td>
    </tr>`;
  });
  html += `</tbody><tfoot><tr>
    <td colspan="5">TOTAL (${ventas.length} ventas)</td>
    <td class="mu">${fu(totalCosto)}</td>
    <td class="${totalGan>=0?'pos':'neg'}">${totalGan>=0?'+':''}${fu(totalGan)}</td>
    <td class="${roiTotal>=0?'pos':'neg'}">${fpct(roiTotal)}</td>
  </tr></tfoot></table></div>`;
  el.innerHTML = html;
}

function exportarCSVReporte() {
  const m = getMetrics();
  if (!m || !m.ventasActivas.length) { sN('Sin datos', 'err'); return; }
  const año = document.getElementById('rep-year')?.value || '';
  const ventas = m.ventasActivas.filter(v => !año || v.fecha?.startsWith(año));
  const cabecera = 'Fecha,ID,Modo,Lote/Lotes,BTC Vendido,Precio Venta,Costo Base,Ganancia,ROI\n';
  const filas = ventas.map(v => {
    const loteInfo = v.modo === 'fifo'
      ? v.lotesConsumidos?.map(lc => lc.loteId).join('|') || 'FIFO'
      : v.loteId;
    return [v.fecha, v.id, v.modo||'manual', loteInfo,
      v.btcVendido, v.precioVenta, v.costoBase.toFixed(2),
      v.ganancia.toFixed(2), (v.roi*100).toFixed(2)+'%'
    ].join(',');
  }).join('\n');
  const blob = new Blob([cabecera + filas], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `reporte-ganancias${año?'-'+año:''}-${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  sN('CSV exportado', 'ok');
}

// Expose on window
window.importarXlsx    = importarXlsx;
window.importarJSON    = importarJSON;
window.exportarJSON    = exportarJSON;
window.exportarExcel   = exportarExcel;
window.setPrecioManual = setPrecioManual;
window.generarReporte     = generarReporte;
window.exportarCSVReporte = exportarCSVReporte;
