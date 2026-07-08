import { getData, saveData } from './store.js';
import { invalidateCache, getMetrics } from './engine.js';
import { fetchPrecio, updHeader, initPrecioWS } from './api-precio.js';
import { ghAutoPush, ghLoadConfig } from './api-github.js';
import { sN, d2s } from './utils.js';

import { init as dashInit, render as dashRender, destroy as dashDestroy, updatePrice as dashUpdatePrice } from '../modules/dashboard/dashboard.js';
import { init as lotesInit, render as lotesRender, destroy as lotesDestroy } from '../modules/lotes/lotes.js';
import { init as ventasInit, render as ventasRender, destroy as ventasDestroy } from '../modules/ventas/ventas.js';
import { init as opsInit, render as opsRender, destroy as opsDestroy, fillSelectLotes, fillSelectVentas } from '../modules/operaciones/operaciones.js';
import { init as retirosInit, render as retirosRender, destroy as retirosDestroy } from '../modules/retiros/retiros.js';
import { init as analisisInit, render as analisisRender, destroy as analisisDestroy, updatePrice as analisisUpdatePrice } from '../modules/analisis/analisis.js';
import { init as onchainInit, render as onchainRender, destroy as onchainDestroy } from '../modules/onchain/onchain.js';
import { init as syncInit, render as syncRender, destroy as syncDestroy } from '../modules/sync/sync.js';
import { init as datosInit, render as datosRender, destroy as datosDestroy } from '../modules/datos/datos.js';

const MODULES = {
  dashboard:   { init: dashInit,    render: dashRender,    destroy: dashDestroy },
  lotes:       { init: lotesInit,   render: lotesRender,   destroy: lotesDestroy },
  ventas:      { init: ventasInit,  render: ventasRender,  destroy: ventasDestroy },
  operaciones: { init: opsInit,     render: opsRender,     destroy: opsDestroy },
  retiros:     { init: retirosInit, render: retirosRender, destroy: retirosDestroy },
  analisis:    { init: analisisInit,render: analisisRender,destroy: analisisDestroy },
  onchain:     { init: onchainInit, render: onchainRender, destroy: onchainDestroy },
  config: {
    init:    (app) => { syncInit(app); datosInit(app); },
    render:  ()    => { syncRender(); datosRender(); },
    destroy: ()    => { syncDestroy(); datosDestroy(); },
  },
};

const APP = { openModal, onDataChanged: notifyDataChanged, showTab };

let _activeTab = 'dashboard';

// ── Init ──────────────────────────────────────────────────────────────
Object.entries(MODULES).forEach(([, m]) => m.init(APP));

updHeader();
MODULES.dashboard.render();
initPrecioWS();  // REST inmediato + WebSocket tiempo real (auto-reconecta)

const last = localStorage.getItem('btc-gh-last');
if (last) { const si = document.getElementById('gh-sync-info'); if (si) si.textContent = 'Último sync: '+last; }

// ── Tab switching ─────────────────────────────────────────────────────
export function showTab(name, btn) {
  if (MODULES[_activeTab]?.destroy) MODULES[_activeTab].destroy();

  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));

  const panel = document.getElementById('tab-' + name);
  if (panel) panel.classList.add('active');
  if (btn) {
    btn.classList.add('active');
  } else {
    const names = ['dashboard','lotes','ventas','operaciones','retiros','analisis','onchain','config'];
    const idx = names.indexOf(name);
    if (idx >= 0) document.querySelectorAll('.tab-btn')[idx]?.classList.add('active');
  }

  _activeTab = name;

  if (name === 'operaciones') { fillSelectLotes(); fillSelectVentas(); }
  if (name === 'retiros')     { fillSelectVentas(); }
  if (name === 'config')      { ghLoadConfig(); window.renderEMAConfig?.(); }

  if (MODULES[name]?.render) MODULES[name].render();
}

export function renderActiveTab() {
  if (MODULES[_activeTab]?.render) MODULES[_activeTab].render();
}

// ── Data changed ──────────────────────────────────────────────────────
export function notifyDataChanged() {
  invalidateCache();
  ghAutoPush();
  updHeader();
  renderActiveTab();
}

export function fillSelectsOperaciones() {
  fillSelectLotes();
  fillSelectVentas();
}

// ── Modal ─────────────────────────────────────────────────────────────
let _modalType = null, _modalId = null;

function editLote(id) {
  const d = getData(); const l = d.lotes.find(x => x.id===id); if (!l) return;
  _modalType = 'lote'; _modalId = id;
  document.getElementById('modal-title').textContent = '✏ Editar Lote '+id;
  document.getElementById('modal-fields').innerHTML = `
    <div class="form-group"><label>Fecha</label><input type="date" id="me-fecha" value="${l.fecha}"></div>
    <div class="form-group"><label>Inversión USDT</label><input type="number" id="me-inv" value="${l.inversion}"></div>
    <div class="form-group"><label>Precio Compra</label><input type="number" id="me-pc" value="${l.precioCompra}"></div>
    <div class="form-group"><label>Fee USDT</label><input type="number" id="me-fee" value="${l.fee}"></div>
    <div class="form-group"><label>BTC Neto</label><input type="number" id="me-btc" value="${l.btcNeto}" step="0.000001"></div>
    <div class="form-group"><label>Exchange</label><input type="text" id="me-exch" value="${l.exchange||''}"></div>`;
  document.getElementById('modal').classList.add('open');
}

function editVenta(id) {
  const d = getData(); const v = d.ventas.find(x => x.id===id); if (!v) return;
  _modalType = 'venta'; _modalId = id;
  document.getElementById('modal-title').textContent = '✏ Editar Venta '+id;
  if (v.modo === 'fifo') {
    document.getElementById('modal-fields').innerHTML = `
      <div class="form-group"><label>Fecha</label><input type="date" id="me-fecha" value="${v.fecha}"></div>
      <p style="font-size:11px;color:var(--muted)">Venta FIFO: el monto/precio/fee no son editables acá (afectarían los lotes ya consumidos). Para corregirlos, descontá esta venta y volvé a registrarla.</p>`;
  } else {
    document.getElementById('modal-fields').innerHTML = `
      <div class="form-group"><label>Fecha</label><input type="date" id="me-fecha" value="${v.fecha}"></div>
      <div class="form-group"><label>BTC Vendido</label><input type="number" id="me-btcv" value="${v.btcVendido}" step="0.000001"></div>
      <div class="form-group"><label>Precio Venta</label><input type="number" id="me-pv" value="${v.precioVenta}"></div>
      <div class="form-group"><label>Fee %</label><input type="number" id="me-feepct" value="${(typeof v.feePct === 'number' && !isNaN(v.feePct) ? v.feePct : 0.00035)*100}" step="0.001"></div>`;
  }
  document.getElementById('modal').classList.add('open');
}

function saveModal() {
  const d = getData(); if (!d) return;
  if (_modalType === 'lote') {
    const idx = d.lotes.findIndex(x => x.id===_modalId); if (idx<0) return;
    const consumido = (d.ventas||[]).filter(v => !v.descontado).reduce((s, v) => {
      if (v.modo === 'fifo' && v.lotesConsumidos) {
        return s + v.lotesConsumidos.filter(lc => lc.loteId === _modalId).reduce((ss,lc)=>ss+lc.btcConsumido,0);
      }
      return s + (v.loteId === _modalId ? v.btcVendido : 0);
    }, 0);
    const newBtcNeto = parseFloat(document.getElementById('me-btc').value)||d.lotes[idx].btcNeto;
    if (newBtcNeto < consumido - 0.000001) {
      sN(`BTC Neto no puede ser menor al ya consumido (${consumido.toFixed(8)})`, 'err');
      return;
    }
    const fecha = document.getElementById('me-fecha').value;
    d.lotes[idx].fecha = fecha||d.lotes[idx].fecha;
    d.lotes[idx].fechaDisplay = d2s(d.lotes[idx].fecha);
    d.lotes[idx].inversion = parseFloat(document.getElementById('me-inv').value)||d.lotes[idx].inversion;
    d.lotes[idx].precioCompra = parseFloat(document.getElementById('me-pc').value)||d.lotes[idx].precioCompra;
    d.lotes[idx].fee = parseFloat(document.getElementById('me-fee').value)||d.lotes[idx].fee;
    d.lotes[idx].btcNeto = newBtcNeto;
    d.lotes[idx].invNeta = d.lotes[idx].inversion - d.lotes[idx].fee;
    d.lotes[idx].exchange = document.getElementById('me-exch').value||d.lotes[idx].exchange;
  } else if (_modalType === 'venta') {
    const idx = d.ventas.findIndex(x => x.id===_modalId); if (idx<0) return;
    const fecha = document.getElementById('me-fecha').value;
    d.ventas[idx].fecha = fecha||d.ventas[idx].fecha;
    d.ventas[idx].fechaDisplay = d2s(d.ventas[idx].fecha);
    if (d.ventas[idx].modo !== 'fifo') {
      d.ventas[idx].btcVendido = parseFloat(document.getElementById('me-btcv').value)||d.ventas[idx].btcVendido;
      d.ventas[idx].precioVenta = parseFloat(document.getElementById('me-pv').value)||d.ventas[idx].precioVenta;
      const feeRaw = parseFloat(document.getElementById('me-feepct').value);
      d.ventas[idx].feePct = (isNaN(feeRaw) ? 0.035 : feeRaw) / 100;
    }
  }
  saveData(d);
  notifyDataChanged();
  closeModal();
  sN('Guardado', 'ok');
}

function closeModal() {
  document.getElementById('modal').classList.remove('open');
  _modalType = null; _modalId = null;
}

export function openModal(config) {
  // Reserved for future module-driven modal calls
}

function delLote(id) {
  const d = getData();
  const lote = d.lotes.find(l => l.id === id);
  if (!lote) return;
  if (!lote.descontado) { sN('Primero descontá el lote (◉) antes de eliminarlo', 'err'); return; }
  const refsFifo = d.ventas.some(v => !v.descontado && v.modo === 'fifo' &&
    (v.lotesConsumidos || []).some(lc => lc.loteId === id));
  const refsManual = d.ventas.some(v => !v.descontado && v.loteId === id);
  if (refsFifo || refsManual) { sN(`No se puede eliminar ${id}: tiene ventas activas asociadas`, 'err'); return; }
  if (!confirm(`¿Eliminar PERMANENTEMENTE el lote ${id}? Esta acción no tiene vuelta atrás.`)) return;
  d.lotes = d.lotes.filter(l => l.id !== id);
  saveData(d); notifyDataChanged(); fillSelectLotes(); sN(`Lote ${id} eliminado`, 'ok');
}

function delVenta(id) {
  const d = getData();
  const venta = d.ventas.find(v => v.id === id);
  if (!venta) return;
  if (!venta.descontado) { sN('Primero descontá la venta (◉) antes de eliminarla', 'err'); return; }
  const refsRetiro = (d.retiros || []).some(r => !r.descontado && r.ventaId === id);
  if (refsRetiro) { sN(`No se puede eliminar ${id}: tiene retiros activos asociados`, 'err'); return; }
  if (!confirm(`¿Eliminar PERMANENTEMENTE la venta ${id}? Esta acción no tiene vuelta atrás.`)) return;
  d.ventas = d.ventas.filter(v => v.id !== id);
  saveData(d); notifyDataChanged(); sN(`Venta ${id} eliminada`, 'ok');
}

function delRetiro(id) {
  const d = getData();
  const retiro = (d.retiros || []).find(r => r.id === id);
  if (!retiro) return;
  if (!retiro.descontado) { sN('Primero descontá el retiro (◉) antes de eliminarlo', 'err'); return; }
  if (!confirm(`¿Eliminar PERMANENTEMENTE el retiro ${id}? Esta acción no tiene vuelta atrás.`)) return;
  d.retiros = (d.retiros || []).filter(r => r.id !== id);
  saveData(d); notifyDataChanged(); sN(`Retiro ${id} eliminado`, 'ok');
}

function toggleDesc(tipo, id) {
  const d = getData();
  if (tipo==='lote') {
    const l=d.lotes.find(x=>x.id===id); if(l) l.descontado=!l.descontado;
  } else if (tipo==='venta') {
    const v=d.ventas.find(x=>x.id===id);
    if (!v) return;
    if (!v.descontado) {
      const refsRetiro = (d.retiros||[]).some(r => !r.descontado && r.ventaId===id);
      if (refsRetiro) { sN('Descontá primero los retiros asociados a esta venta', 'err'); return; }
    }
    v.descontado=!v.descontado;
  } else {
    const r=(d.retiros||[]).find(x=>x.id===id); if(r) r.descontado=!r.descontado;
  }
  saveData(d); notifyDataChanged();
}

function hardReset() {
  if (!confirm(
    '⚠️  HARD RESET\n\n' +
    'Esta acción eliminará ABSOLUTAMENTE TODO:\n\n' +
    '  • Lotes de compra\n' +
    '  • Ventas\n' +
    '  • Retiros\n' +
    '  • Wallets on-chain\n' +
    '  • Configuración de GitHub\n' +
    '  • Alertas de precio\n' +
    '  • Historial de precio (caché)\n\n' +
    '¿Confirmar borrado total?'
  )) return;
  if (!confirm('🔴 CONFIRMACIÓN FINAL\n\nEsta acción NO tiene vuelta atrás.\n¿Eliminar todo?')) return;
  localStorage.clear();
  location.reload();
}

// ── window globals (inline onclick handlers need these) ───────────────
window.showTab    = showTab;
window.saveModal  = saveModal;
window.closeModal = closeModal;
window.editLote   = editLote;
window.editVenta  = editVenta;
window.delLote    = delLote;
window.delVenta   = delVenta;
window.delRetiro  = delRetiro;
window.toggleDesc = toggleDesc;
window.hardReset  = hardReset;

// ── Cross-module event listeners ──────────────────────────────────────
window.addEventListener('precio:updated', () => {
  updHeader();
  if (_activeTab === 'dashboard') dashUpdatePrice();
  else if (_activeTab === 'analisis') analisisUpdatePrice();
});

// Scan on-chain completo — re-renderizar el tab activo si muestra datos on-chain
// Si el usuario está en otra tab, window.ocGlobalData ya queda seteado para el próximo navigate
window.addEventListener('onchain:updated', () => {
  if (_activeTab === 'dashboard' || _activeTab === 'analisis') renderActiveTab();
});

window.addEventListener('data:loaded', () => {
  invalidateCache();
  renderActiveTab();
  fillSelectsOperaciones();
});

document.getElementById('modal')?.addEventListener('click', e => {
  if (e.target === document.getElementById('modal')) closeModal();
});
