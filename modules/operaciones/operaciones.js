import { getData, saveData, emptyData, nextLoteId, nextVentaId, nextRetiroId } from '../../core/store.js';
import { getMetrics, invalidateCache, calcFIFO } from '../../core/engine.js';
import { fu, fbtc, fpct, hoy, d2s, sN } from '../../core/utils.js';

let _app = null;
export function init(app) { _app = app; }
export function destroy() {}
export function render() {}  // Operaciones HTML is static in index.html

function usarPctC(pct) {
  const m = getMetrics(); if (!m) return;
  if (m.usdtLibre > 0) {
    document.getElementById('c-inv').value = (m.usdtLibre * pct).toFixed(2);
    prevC();
  } else sN('No hay USDT libre', 'err');
}
function getModoVenta() {
  return document.querySelector('input[name="v-modo"]:checked')?.value || 'fifo';
}

function onModoVentaChange() {
  const modo = getModoVenta();
  document.getElementById('v-lote-group').style.display = modo === 'manual' ? '' : 'none';
  document.getElementById('prev-v').style.display = 'none';
  prevV();
}

function usarPctV(pct) {
  const modo = getModoVenta();
  if (modo === 'fifo') {
    const m = getMetrics();
    if (m?.btcDispTotal > 0) {
      document.getElementById('v-btc').value = (m.btcDispTotal * pct).toFixed(8);
      prevV();
    }
  } else {
    const loteId = document.getElementById('v-lote').value;
    const m = getMetrics(); const l = m?.lotesActivos?.find(x => x.id === loteId);
    if (l) {
      document.getElementById('v-btc').value = (l.btcDisponible * pct).toFixed(8);
      prevV();
    }
  }
}
function usarPctR(pct) {
  const ventaId = document.getElementById('r-venta').value;
  const m = getMetrics(); const v = m?.ventasActivas?.find(x => x.id === ventaId);
  if (v) {
    document.getElementById('r-monto').value = (v.neto * pct).toFixed(2);
    prevR();
  }
}

function usarPrecioActual(id) {
  const d = getData();
  if (d?.precioActual) {
    document.getElementById(id).value = d.precioActual;
    prevC(); prevV();
  } else sN('No hay precio cargado', 'err');
}

function prevC() {
  const inv = parseFloat(document.getElementById('c-inv').value) || 0;
  const pc = parseFloat(document.getElementById('c-pc').value) || 0;
  const feeRaw = parseFloat(document.getElementById('c-fee').value);
  const fee = isNaN(feeRaw) ? 0.035 : feeRaw;
  const prev = document.getElementById('prev-c');
  if (!(inv > 0) || !(pc > 0)) { prev.style.display = 'none'; return; }
  const feeV = inv * (fee / 100), invNeta = inv - feeV, btcNeto = invNeta / pc;
  prev.style.display = 'block';
  prev.innerHTML = `Fee: <b style="color:var(--red)">${fu(feeV)}</b> &nbsp;|&nbsp; Inv. Neta: <b style="color:var(--gold)">${fu(invNeta)}</b> &nbsp;|&nbsp; BTC neto: <b style="color:var(--green)">${fbtc(btcNeto)}</b>`;
}

function regCompra() {
  const fecha = document.getElementById('c-fecha').value || hoy();
  const inv = parseFloat(document.getElementById('c-inv').value) || 0;
  const pc = parseFloat(document.getElementById('c-pc').value) || 0;
  const feeRaw = parseFloat(document.getElementById('c-fee').value);
  const fee = isNaN(feeRaw) ? 0.035 : feeRaw;
  const exch = document.getElementById('c-exch').value || 'BINGX';
  const ord = document.getElementById('c-ord').value || '';
  if (!(inv > 0) || !(pc > 0)) { sN('Inversión y precio deben ser mayores a 0', 'err'); return; }
  const feeV = inv * (fee / 100), invNeta = inv - feeV, btcNeto = invNeta / pc;
  const d = getData() || emptyData();
  const lote = {
    id: nextLoteId(d), fecha, fechaDisplay: d2s(fecha), exchange: exch,
    inversion: inv, fee: feeV, invNeta, precioCompra: pc, btcNeto, orden: ord, nota: '', ts: Date.now()
  };
  d.lotes.push(lote);
  saveData(d);
  _app.onDataChanged();
  fillSelectLotes();
  sN(`${lote.id} registrado — ${fbtc(btcNeto)}`, 'ok');
  limpiarFormC();
}

function limpiarFormC() {
  ['c-inv', 'c-pc', 'c-ord'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('c-fecha').value = hoy();
  document.getElementById('prev-c').style.display = 'none';
}

function limpiarFormV() {
  ['v-btc', 'v-pv', 'v-nota'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('v-fecha').value = hoy();
  document.getElementById('prev-v').style.display = 'none';
  const fifoRadio = document.querySelector('input[name="v-modo"][value="fifo"]');
  if (fifoRadio) { fifoRadio.checked = true; onModoVentaChange(); }
}

function prevV() {
  const modo = getModoVenta();
  const btcV = parseFloat(document.getElementById('v-btc').value) || 0;
  const pv   = parseFloat(document.getElementById('v-pv').value) || 0;
  const feeRaw = parseFloat(document.getElementById('v-fee').value);
  const fee = isNaN(feeRaw) ? 0.035 : feeRaw;
  const prev = document.getElementById('prev-v');
  const btnReg = document.getElementById('btn-reg-venta');
  if (!(btcV > 0) || !(pv > 0)) { prev.style.display = 'none'; return; }

  if (modo === 'fifo') {
    const res = calcFIFO(btcV, pv, fee / 100);
    prev.style.display = 'block';
    if (res.error) {
      prev.innerHTML = `<span style="color:var(--red);font-size:11px">${res.error}</span>`;
      if (btnReg) btnReg.disabled = true;
      return;
    }
    if (btnReg) btnReg.disabled = false;
    const lc = res.lotesConsumidos;
    const totalCosto = lc.reduce((s, x) => s + x.costoBase, 0);
    const totalGan   = lc.reduce((s, x) => s + x.ganancia, 0);
    const totalRoi   = totalCosto > 0 ? totalGan / totalCosto : 0;
    const rows = lc.map(x => `<tr>
      <td>${x.loteId}</td>
      <td>${fbtc(x.btcConsumido)}</td>
      <td>${fu(x.costoBase)}</td>
      <td class="${x.ganancia>=0?'pos':'neg'}">${x.ganancia>=0?'+':''}${fu(x.ganancia)}</td>
      <td class="${x.roi>=0?'pos':'neg'}">${fpct(x.roi)}</td>
    </tr>`).join('');
    prev.innerHTML = `<table class="fifo-preview-table">
      <thead><tr><th>Lote</th><th>BTC</th><th>Costo Base</th><th>Ganancia</th><th>ROI</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr class="fifo-total-row">
        <td>TOTAL</td><td>${fbtc(btcV)}</td><td>${fu(totalCosto)}</td>
        <td class="${totalGan>=0?'pos':'neg'}">${totalGan>=0?'+':''}${fu(totalGan)}</td>
        <td class="${totalRoi>=0?'pos':'neg'}">${fpct(totalRoi)}</td>
      </tr></tfoot>
    </table>`;
  } else {
    const bruto = btcV * pv, feeV = bruto * (fee / 100), neto = bruto - feeV;
    const loteId = document.getElementById('v-lote').value;
    const m = getMetrics();
    const lote = m?.lotesActivos?.find(l => l.id === loteId);
    const costo = lote?.btcNeto > 0 ? (btcV / lote.btcNeto) * lote.invNeta : 0;
    const gan = neto - costo, roi = costo > 0 ? (gan / costo) * 100 : 0;
    const maxBtc = lote ? lote.btcDisponible : 0;
    if (btnReg) btnReg.disabled = false;
    prev.style.display = 'block';
    prev.innerHTML = `Máx disponible: <b style="color:var(--blue)">${fbtc(maxBtc)}</b><br>
      Bruto: <b>${fu(bruto)}</b> &nbsp;|&nbsp; Fee: <b style="color:var(--red)">${fu(feeV)}</b> &nbsp;|&nbsp; Neto: <b style="color:var(--gold)">${fu(neto)}</b><br>
      Costo base: <b class="mu">${fu(costo)}</b> &nbsp;|&nbsp;
      Ganancia: <b style="color:${gan >= 0 ? 'var(--green)' : 'var(--red)'}">${fu(gan)}</b> &nbsp;|&nbsp;
      ROI: <b style="color:${roi >= 0 ? 'var(--green)' : 'var(--red)'}">${roi.toFixed(2)}%</b>`;
  }
}

export function fillSelectLotes() {
  const sel = document.getElementById('v-lote');
  if (!sel) return;
  const m = getMetrics();
  const disp = m ? m.lotesActivos.filter(l => l.btcDisponible > 0.000001) : [];
  sel.innerHTML = disp.length
    ? disp.map(l => `<option value="${l.id}">${l.id} — ${fbtc(l.btcDisponible)} @ ${fu(l.precioCompra)}</option>`).join('')
    : '<option value="">Sin lotes disponibles</option>';
}

function regVenta() {
  const modo  = getModoVenta();
  const fecha = document.getElementById('v-fecha').value || hoy();
  const btcV  = parseFloat(document.getElementById('v-btc').value) || 0;
  const pv    = parseFloat(document.getElementById('v-pv').value) || 0;
  const feeRaw = parseFloat(document.getElementById('v-fee').value);
  const fee = isNaN(feeRaw) ? 0.035 : feeRaw;
  const nota  = document.getElementById('v-nota').value || '';
  if (!(btcV > 0) || !(pv > 0)) { sN('BTC y precio deben ser mayores a 0', 'err'); return; }

  const d = getData() || emptyData();
  let ventaObj;
  const bruto = btcV * pv, feeV = bruto * (fee / 100), neto = bruto - feeV;

  if (modo === 'fifo') {
    const res = calcFIFO(btcV, pv, fee / 100);
    if (res.error) { sN(res.error, 'err'); return; }
    ventaObj = {
      id: nextVentaId(d), fecha, fechaDisplay: d2s(fecha),
      modo: 'fifo', loteId: null,
      btcVendido: btcV, precioVenta: pv, feePct: fee / 100, nota, ts: Date.now(),
      lotesConsumidos: res.lotesConsumidos
    };
  } else {
    const loteId = document.getElementById('v-lote').value;
    if (!loteId) { sN('Seleccioná un lote', 'err'); return; }
    const m = getMetrics();
    const lote = m?.lotesActivos?.find(l => l.id === loteId);
    if (!lote) { sN('Lote no encontrado o descontado', 'err'); return; }
    if (btcV > lote.btcDisponible + 0.000001) { sN(`Máximo: ${fbtc(lote.btcDisponible)}`, 'err'); return; }
    ventaObj = {
      id: nextVentaId(d), fecha, fechaDisplay: d2s(fecha),
      modo: 'manual', loteId, btcVendido: btcV,
      precioVenta: pv, feePct: fee / 100, nota, ts: Date.now()
    };
  }

  d.ventas.push(ventaObj);
  saveData(d);
  _app.onDataChanged();
  fillSelectLotes();
  fillSelectVentas();
  sN(`${ventaObj.id} (${modo.toUpperCase()}) — ${fu(neto)} USDT`, 'ok');
  limpiarFormV();
}

export function fillSelectVentas() {
  const sel = document.getElementById('r-venta');
  if (!sel) return;
  const m = getMetrics();
  const acts = m ? m.ventasActivas : [];
  sel.innerHTML = acts.length
    ? acts.slice().reverse().map(v => {
        const loteLabel = v.modo === 'fifo'
          ? `FIFO (${v.lotesConsumidos?.length || 1} lotes)`
          : v.loteId;
        return `<option value="${v.id}">${v.fechaDisplay} — ${loteLabel} (Gan.: ${fu(v.ganancia)} | Neto: ${fu(v.neto)})</option>`;
      }).join('')
    : '<option value="">Sin ventas disponibles</option>';
}

function prevR() {
  const monto = parseFloat(document.getElementById('r-monto').value) || 0;
  const prev = document.getElementById('prev-r');
  if (!monto) { prev.style.display = 'none'; return; }
  const ventaId = document.getElementById('r-venta').value;
  const m = getMetrics();
  const v = m?.ventasActivas?.find(x => x.id === ventaId);
  if (!v) { prev.style.display = 'none'; return; }
  const l = m.lotes.find(x => x.id === v.loteId) || {};
  prev.style.display = 'block';
  prev.innerHTML = `De la venta <b>${v.id}</b> asociada al bloque <b>${l.id || '—'}</b> (${fbtc(v.btcVendido)} a ${fu(v.precioVenta)} = ${fu(v.neto)} neto hoy).<br>
  Extrayendo: <b style="color:var(--red)">${fu(monto)}</b> (${((monto / v.neto) * 100).toFixed(1)}% del neto vendido de esta posición)`;
}

function regRetiro() {
  const ventaId = document.getElementById('r-venta').value;
  const fecha = document.getElementById('r-fecha').value || hoy();
  const monto = parseFloat(document.getElementById('r-monto').value) || 0;
  const nota = document.getElementById('r-nota').value || '';
  if (!ventaId || !(monto > 0)) { sN('El monto debe ser mayor a 0', 'err'); return; }
  const m = getMetrics();
  if (!m) { return; }
  const venta = m.ventasActivas.find(v => v.id === ventaId);
  if (!venta) { sN('La venta seleccionada ya no está activa', 'err'); return; }
  const retirosPrevios = (m.retirosActivos || []).filter(r => r.ventaId === ventaId).reduce((s, r) => s + r.montoUsdt, 0);
  const disponibleVenta = venta.neto - retirosPrevios;
  if (monto > disponibleVenta + 0.05) { sN(`Supera el neto disponible de ${ventaId} (${fu(disponibleVenta)})`, 'err'); return; }
  if (monto > m.usdtLibre + 0.05) { sN(`Supera tu líquido total (${fu(m.usdtLibre)})`, 'err'); return; }
  const d = getData() || emptyData();
  d.retiros = d.retiros || [];
  const retiro = { id: nextRetiroId(d), fecha, fechaDisplay: d2s(fecha), ventaId, montoUsdt: monto, nota, ts: Date.now() };
  d.retiros.push(retiro);
  saveData(d);
  _app.onDataChanged();
  fillSelectVentas();
  sN(`${retiro.id} registrado — ${fu(monto)} retirados`, 'ok');
  limpiarFormR();
}

function limpiarFormR() {
  ['r-monto', 'r-nota'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('r-fecha').value = hoy();
  document.getElementById('prev-r').style.display = 'none';
}

// Expose on window for static HTML onclick handlers
window.prevC = prevC;
window.prevV = prevV;
window.prevR = prevR;
window.regCompra = regCompra;
window.regVenta = regVenta;
window.regRetiro = regRetiro;
window.usarPctC = usarPctC;
window.usarPctV = usarPctV;
window.usarPctR = usarPctR;
window.usarPrecioActual = usarPrecioActual;
window.limpiarFormC = limpiarFormC;
window.limpiarFormV = limpiarFormV;
window.limpiarFormR = limpiarFormR;
window.onModoVentaChange = onModoVentaChange;
