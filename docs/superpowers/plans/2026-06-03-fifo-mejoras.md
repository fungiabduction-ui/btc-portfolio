# FIFO + Mejoras Inteligentes — Plan de Implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar FIFO automático multi-lote con preview en tiempo real, más 3 mejoras de inteligencia (reporte de ganancias, alertas de precio, antigüedad por lote).

**Architecture:** Motor puro en `engine.js` — `_buildConsumoMap()` abstrae la lectura de consumo de BTC por lote tanto para ventas FIFO como manuales. `calcFIFO()` es una función pura exportada que calcula el consumo FIFO sin side-effects. La UI en `operaciones.js` llama `calcFIFO()` en tiempo real para el preview. Backward-compatible: ventas existentes sin campo `modo` se tratan como `"manual"`.

**Tech Stack:** Vanilla JS ES Modules, localStorage, Chart.js 4.4.1, XLSX.js — sin build step, sin TypeScript.

---

## Nota sobre testing

Este proyecto no tiene framework de tests. Cada tarea incluye verificación manual en browser (F12 → Console).

---

## Task 1: `engine.js` — Refactor core + `calcFIFO()`

**Files:**
- Modify: `core/engine.js`

- [ ] **Step 1: Reemplazar el cálculo de `btcVendido` por lote con un mapa de consumo y agregar `calcFIFO()`**

Reemplazar el archivo completo con:

```js
import { getData } from './store.js';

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
    const estado        = btcDisponible < 0.000001 ? 'CERRADO'
                        : btcVendido    > 0.000001 ? 'PARCIAL'
                        : 'DISPONIBLE';
    return {...l, btcVendido, btcDisponible, invActiva, invActivaPct, hayVale, pnlLote, estado};
  });

  // ── VENTAS ──
  const ventas = (data.ventas||[]).map(v => {
    const bruto = v.btcVendido * v.precioVenta;
    const fee   = bruto * (v.feePct || 0.00035);
    const neto  = bruto - fee;
    let costoBase, dias;
    if (v.modo === 'fifo' && v.lotesConsumidos) {
      costoBase = v.lotesConsumidos.reduce((s, lc) => s + lc.costoBase, 0);
      const lotePrimero = lotes.find(l => l.id === v.lotesConsumidos[0]?.loteId) || {};
      dias = (lotePrimero.fecha && v.fecha)
        ? Math.round((new Date(v.fecha) - new Date(lotePrimero.fecha)) / 86400000) : 0;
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
    if (btcRestante < 1e-8) break;
    const disponible = lote.btcNeto - (consumo[lote.id] || 0);
    if (disponible < 1e-8) continue;
    const btcConsumido = Math.min(disponible, btcRestante);
    const costoBase    = lote.btcNeto > 0 ? (btcConsumido / lote.btcNeto) * lote.invNeta : 0;
    const neto         = btcConsumido * precioVenta * (1 - feePctDecimal);
    const ganancia     = neto - costoBase;
    const roi          = costoBase > 0 ? ganancia / costoBase : 0;
    lotesConsumidos.push({ loteId: lote.id, btcConsumido, costoBase, ganancia, roi });
    btcRestante -= btcConsumido;
  }

  if (btcRestante > 1e-8) {
    const disponibleTotal = lotesActivos.reduce((s, l) =>
      s + Math.max(0, l.btcNeto - (consumo[l.id] || 0)), 0);
    return { error: `BTC insuficiente — disponible: ${disponibleTotal.toFixed(8)}` };
  }

  return { lotesConsumidos };
}
```

- [ ] **Step 2: Verificar en browser**

Abrir `http://localhost:8080`, F12 → Console.
Ejecutar:
```js
import('/core/engine.js').then(m => {
  console.log('getMetrics OK:', !!m.getMetrics());
  console.log('calcFIFO export:', typeof m.calcFIFO);
  const r = m.calcFIFO(0.001, 65000, 0.00035);
  console.log('calcFIFO result:', r);
});
```
Esperado: `getMetrics OK: true`, `calcFIFO export: function`, resultado con `lotesConsumidos` o `error` según datos.

---

## Task 2: `index.html` — Modo toggle en formulario de venta

**Files:**
- Modify: `index.html`

- [ ] **Step 1: Agregar modo toggle y dar id al grupo lote y al botón confirmar**

Reemplazar el bloque del formulario de venta (desde `<div class="sec-head"><span>📤 Registrar Venta</span>` hasta `</div>` del btn-row) con:

```html
  <div style="height:36px"></div>
  <div class="sec-head"><span>📤 Registrar Venta</span></div>
  <div class="form-grid">
    <div class="form-group" style="grid-column:1/-1">
      <label>Modo de venta</label>
      <div class="modo-toggle">
        <label class="modo-opt"><input type="radio" name="v-modo" value="fifo" checked onchange="onModoVentaChange()"> ⚡ FIFO automático</label>
        <label class="modo-opt"><input type="radio" name="v-modo" value="manual" onchange="onModoVentaChange()"> 📌 Lote manual</label>
      </div>
    </div>
    <div class="form-group" id="v-lote-group" style="display:none"><label>Lote</label><select id="v-lote" onchange="prevV()"></select></div>
    <div class="form-group"><label>Fecha</label><input type="date" id="v-fecha"></div>
    <div class="form-group"><label>BTC a vender</label>
      <div style="display:flex;flex-direction:column;gap:4px">
        <input type="number" id="v-btc" step="0.000001" placeholder="0.5" oninput="prevV()">
        <div style="display:flex;gap:4px">
          <button class="btn btn-outline" style="padding:2px 6px;font-size:10px;flex:1" onclick="usarPctV(0.25)">25%</button>
          <button class="btn btn-outline" style="padding:2px 6px;font-size:10px;flex:1" onclick="usarPctV(0.50)">50%</button>
          <button class="btn btn-outline" style="padding:2px 6px;font-size:10px;flex:1" onclick="usarPctV(0.75)">75%</button>
          <button class="btn btn-outline" style="padding:2px 6px;font-size:10px;flex:1" onclick="usarPctV(1)">MAX</button>
        </div>
      </div>
    </div>
    <div class="form-group"><label>Precio Venta (USDT)</label>
      <div style="display:flex;gap:6px">
        <input type="number" id="v-pv" placeholder="100000" oninput="prevV()" style="flex:1">
        <button class="btn btn-outline" onclick="usarPrecioActual('v-pv')" style="padding:0 8px;font-size:11px;flex-shrink:0">↙ Live</button>
      </div>
    </div>
    <div class="form-group"><label>Fee % (default 0.035)</label><input type="number" id="v-fee" value="0.035" step="0.001" oninput="prevV()"></div>
    <div class="form-group"><label>Nota (opcional)</label><input type="text" id="v-nota" placeholder="DCA salida parcial"></div>
  </div>
  <div class="preview-box" id="prev-v"></div>
  <div class="btn-row">
    <button class="btn btn-g" id="btn-reg-venta" onclick="regVenta()">+ Registrar Venta</button>
    <button class="btn btn-outline" onclick="limpiarFormV()">↺ Limpiar</button>
  </div>
```

- [ ] **Step 2: Agregar panel de Reporte de Ganancias en tab-importar**

Después del bloque `<div class="sec-head"><span>⬇ Exportar datos</span></div>` y su gh-card, agregar:

```html
  <div class="sec-head"><span>📊 Reporte de Ganancias Realizadas</span></div>
  <div class="gh-card">
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap">
      <label style="font-size:11px;color:var(--muted)">Año:</label>
      <select id="rep-year" onchange="generarReporte()" style="background:var(--bg3);border:1px solid var(--border);color:var(--text);font-family:var(--font);font-size:11px;padding:4px 8px;border-radius:4px">
        <option value="">Todos</option>
      </select>
      <button class="btn btn-outline" onclick="generarReporte()">🔄 Actualizar</button>
      <button class="btn btn-outline" style="border-color:var(--green);color:var(--green)" onclick="exportarCSVReporte()">⬇ CSV</button>
    </div>
    <div id="reporte-content"></div>
  </div>
```

- [ ] **Step 3: Agregar panel de Alertas de Precio en tab-importar (o en dashboard si hay espacio)**

En `index.html`, dentro de `<div class="panel" id="tab-importar">`, agregar al final (antes del cierre `</div>`):

```html
  <div class="sec-head"><span>🔔 Alertas de Precio BTC</span></div>
  <div class="gh-card">
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap">
      <input type="number" id="alerta-precio" placeholder="Precio objetivo (USDT)" style="background:var(--bg3);border:1px solid var(--border);color:var(--text);font-family:var(--font);font-size:11px;padding:6px 10px;border-radius:4px;width:200px">
      <select id="alerta-tipo" style="background:var(--bg3);border:1px solid var(--border);color:var(--text);font-family:var(--font);font-size:11px;padding:6px 8px;border-radius:4px">
        <option value="above">Sube de</option>
        <option value="below">Baja de</option>
      </select>
      <button class="btn btn-outline" onclick="agregarAlerta()">+ Agregar Alerta</button>
    </div>
    <div id="alertas-list"></div>
  </div>
```

- [ ] **Step 4: Verificar HTML**

Abrir browser. Ir a tab Operaciones → ver radio buttons FIFO/Manual. Ver tab Datos → ver secciones nuevas sin errores de consola.

---

## Task 3: `operaciones.js` — Lógica FIFO completa

**Files:**
- Modify: `modules/operaciones/operaciones.js`

- [ ] **Step 1: Actualizar import para incluir `calcFIFO`**

Reemplazar línea 1-3:
```js
import { getData, saveData, emptyData } from '../../core/store.js';
import { getMetrics, invalidateCache, calcFIFO } from '../../core/engine.js';
import { fu, fbtc, fpct, hoy, d2s, sN } from '../../core/utils.js';
```

- [ ] **Step 2: Agregar helpers de modo y reemplazar `prevV()`, `usarPctV()`, `limpiarFormV()`, `regVenta()`**

Reemplazar **todas** las funciones afectadas con las versiones nuevas:

```js
// ── MODO ──
function getModoVenta() {
  return document.querySelector('input[name="v-modo"]:checked')?.value || 'fifo';
}

function onModoVentaChange() {
  const modo = getModoVenta();
  document.getElementById('v-lote-group').style.display = modo === 'manual' ? '' : 'none';
  document.getElementById('prev-v').style.display = 'none';
  prevV();
}

// ── PREVIOS ──
function prevC() {
  const inv = parseFloat(document.getElementById('c-inv').value) || 0;
  const pc = parseFloat(document.getElementById('c-pc').value) || 0;
  const fee = parseFloat(document.getElementById('c-fee').value) || 0.035;
  const prev = document.getElementById('prev-c');
  if (!inv || !pc) { prev.style.display = 'none'; return; }
  const feeV = inv * (fee / 100), invNeta = inv - feeV, btcNeto = invNeta / pc;
  prev.style.display = 'block';
  prev.innerHTML = `Fee: <b style="color:var(--red)">${fu(feeV)}</b> &nbsp;|&nbsp; Inv. Neta: <b style="color:var(--gold)">${fu(invNeta)}</b> &nbsp;|&nbsp; BTC neto: <b style="color:var(--green)">${fbtc(btcNeto)}</b>`;
}

function prevV() {
  const modo = getModoVenta();
  const btcV = parseFloat(document.getElementById('v-btc').value) || 0;
  const pv   = parseFloat(document.getElementById('v-pv').value) || 0;
  const fee  = parseFloat(document.getElementById('v-fee').value) || 0.035;
  const prev = document.getElementById('prev-v');
  const btnReg = document.getElementById('btn-reg-venta');
  if (!btcV || !pv) { prev.style.display = 'none'; return; }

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
    // Manual: comportamiento original
    const bruto = btcV * pv, feeV = bruto * (fee / 100), neto = bruto - feeV;
    const loteId = document.getElementById('v-lote').value;
    const m = getMetrics();
    const lote = m?.lotes?.find(l => l.id === loteId);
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

function limpiarFormV() {
  ['v-btc', 'v-pv', 'v-nota'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('v-fecha').value = hoy();
  document.getElementById('prev-v').style.display = 'none';
  const fifoRadio = document.querySelector('input[name="v-modo"][value="fifo"]');
  if (fifoRadio) { fifoRadio.checked = true; onModoVentaChange(); }
}

function regVenta() {
  const modo  = getModoVenta();
  const fecha = document.getElementById('v-fecha').value || hoy();
  const btcV  = parseFloat(document.getElementById('v-btc').value) || 0;
  const pv    = parseFloat(document.getElementById('v-pv').value) || 0;
  const fee   = parseFloat(document.getElementById('v-fee').value) || 0.035;
  const nota  = document.getElementById('v-nota').value || '';
  if (!btcV || !pv) { sN('Completá BTC y precio', 'err'); return; }

  let ventaObj;
  const bruto = btcV * pv, feeV = bruto * (fee / 100), neto = bruto - feeV;

  if (modo === 'fifo') {
    const res = calcFIFO(btcV, pv, fee / 100);
    if (res.error) { sN(res.error, 'err'); return; }
    ventaObj = {
      id: nVId(), fecha, fechaDisplay: d2s(fecha),
      modo: 'fifo', loteId: null,
      btcVendido: btcV, precioVenta: pv, feePct: fee / 100, nota, ts: Date.now(),
      lotesConsumidos: res.lotesConsumidos
    };
  } else {
    const loteId = document.getElementById('v-lote').value;
    if (!loteId) { sN('Seleccioná un lote', 'err'); return; }
    const m = getMetrics();
    const lote = m?.lotes?.find(l => l.id === loteId);
    if (!lote) { sN('Lote no encontrado', 'err'); return; }
    if (btcV > lote.btcDisponible + 0.000001) { sN(`Máximo: ${fbtc(lote.btcDisponible)}`, 'err'); return; }
    ventaObj = {
      id: nVId(), fecha, fechaDisplay: d2s(fecha),
      modo: 'manual', loteId, btcVendido: btcV,
      precioVenta: pv, feePct: fee / 100, nota, ts: Date.now()
    };
  }

  const d = getData() || emptyData();
  d.ventas.push(ventaObj);
  saveData(d);
  _app.onDataChanged();
  fillSelectLotes();
  fillSelectVentas();
  sN(`${ventaObj.id} (${modo.toUpperCase()}) — ${fu(neto)} USDT`, 'ok');
  limpiarFormV();
}
```

- [ ] **Step 3: Actualizar `fillSelectVentas()` para mostrar modo en el dropdown**

Reemplazar la función `fillSelectVentas`:
```js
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
```

- [ ] **Step 4: Exponer `onModoVentaChange` en window**

Al final del archivo, agregar a la sección `window.*`:
```js
window.onModoVentaChange = onModoVentaChange;
```

- [ ] **Step 5: Verificar en browser**

1. Ir a tab Operaciones → Registrar Venta
2. Modo FIFO seleccionado por defecto, sin selector de lote
3. Tipear un número en "BTC a vender" y un precio → ver tabla FIFO preview
4. Cambiar a modo Manual → ver selector de lote aparecer
5. Confirmar una venta FIFO → verificar en Lotes de Compra que los BTC disponibles bajaron correctamente

---

## Task 4: `operaciones.css` — Estilos tabla FIFO preview

**Files:**
- Modify: `modules/operaciones/operaciones.css`

- [ ] **Step 1: Agregar estilos al final del archivo**

```css
/* FIFO Preview Table */
.fifo-preview-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
  margin-top: 6px;
}
.fifo-preview-table th {
  background: var(--bg3);
  color: var(--muted);
  padding: 5px 8px;
  text-align: left;
  font-weight: 500;
  letter-spacing: 0.5px;
  font-size: 9px;
  text-transform: uppercase;
  border-bottom: 1px solid var(--border);
}
.fifo-preview-table td {
  padding: 5px 8px;
  border-bottom: 1px solid rgba(26,58,82,.3);
  font-family: var(--font);
}
.fifo-preview-table tfoot .fifo-total-row td {
  background: var(--bg3);
  font-weight: 700;
  border-top: 1px solid var(--border);
  border-bottom: none;
}

/* Modo toggle */
.modo-toggle {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}
.modo-opt {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-size: 12px;
  color: var(--text);
}
.modo-opt input[type="radio"] {
  accent-color: var(--gold);
}
```

- [ ] **Step 2: Verificar**

Preview FIFO debe mostrarse como tabla limpia. Modo toggle alineado horizontalmente.

---

## Task 5: `lotes.js` + `lotes.css` — Columna Antigüedad

**Files:**
- Modify: `modules/lotes/lotes.js`
- Modify: `modules/lotes/lotes.css`

- [ ] **Step 1: Agregar columna Antigüedad en `lotes.js`**

En `lotes.js`, dentro de `render()`, en el header de la tabla:

Cambiar:
```js
      <th>ID</th><th>Fecha</th><th>Exchange</th><th>Inv. (USDT)</th><th>Fee</th>
      <th>Inv. Neta</th><th>P. Compra</th><th>BTC Neto</th><th>BTC Vendido</th>
      <th>BTC Disp.</th><th>Inv. Activa</th><th>Hoy Vale</th><th>PNL %</th><th>Estado</th><th></th>
```
Por:
```js
      <th>ID</th><th>Fecha</th><th>Edad</th><th>Exchange</th><th>Inv. (USDT)</th><th>Fee</th>
      <th>Inv. Neta</th><th>P. Compra</th><th>BTC Neto</th><th>BTC Vendido</th>
      <th>BTC Disp.</th><th>Inv. Activa</th><th>Hoy Vale</th><th>PNL %</th><th>Estado</th><th></th>
```

Y en el map de filas, agregar la columna Edad después de `<td>${d2s(l.fecha)}</td>`:

Cambiar:
```js
      <td>${d2s(l.fecha)}</td><td class="mu">${l.exchange||'—'}</td>
```
Por:
```js
      <td>${d2s(l.fecha)}</td>
      <td class="mu edad-cell">${Math.floor((Date.now()-new Date(l.fecha))/86400000)}d</td>
      <td class="mu">${l.exchange||'—'}</td>
```

Y en el tfoot, agregar `<td>—</td>` después del segundo `<td>` de columnas (después de TOTAL count):

Cambiar:
```js
    <td colspan="3">TOTAL (${m.lotesActivos.length})</td>
```
Por:
```js
    <td colspan="2">TOTAL (${m.lotesActivos.length})</td><td>—</td>
```

- [ ] **Step 2: Agregar estilo en `lotes.css`**

```css
.edad-cell { color: var(--muted2); font-size: 10px; }
```

- [ ] **Step 3: Verificar**

Tab Lotes de Compra → columna "Edad" visible con días en texto muted.

---

## Task 6: `ventas.js` — Mostrar FIFO badge en columna Lote

**Files:**
- Modify: `modules/ventas/ventas.js`

- [ ] **Step 1: Actualizar la celda de Lote para FIFO ventas**

En `ventas.js`, dentro del `forEach(cv => ...)`, cambiar:
```js
      <td><span class="lote-id">${cv.loteId}</span></td>
```
Por:
```js
      <td>${cv.modo === 'fifo'
        ? `<span class="badge badge-blue" style="font-size:9px">FIFO</span> <span class="mu" style="font-size:9px">${cv.lotesConsumidos?.length||1}L</span>`
        : `<span class="lote-id">${cv.loteId}</span>`
      }</td>
```

- [ ] **Step 2: Verificar**

Tab Lotes de Venta → ventas FIFO muestran badge "FIFO 2L" (ej: 2 lotes consumidos).

---

## Task 7: `datos.js` + `datos.css` — Reporte de Ganancias

**Files:**
- Modify: `modules/datos/datos.js`
- Modify: `modules/datos/datos.css`

- [ ] **Step 1: Agregar función `generarReporte()` en `datos.js`**

Al final de `datos.js`, antes de `window.*`, agregar:

```js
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
```

- [ ] **Step 2: Agregar imports faltantes en `datos.js`**

Al inicio de `datos.js`, agregar `d2s`, `fpct`, y `fbtc` al import de utils (si no están):

Cambiar:
```js
import { d2s, sN } from '../../core/utils.js';
```
Por:
```js
import { d2s, sN, fu, fbtc, fpct } from '../../core/utils.js';
```

Y añadir import de `getMetrics`:

Después de `import { getData, saveData, emptyData } from '../../core/store.js';`, agregar:
```js
import { getMetrics } from '../../core/engine.js';
```

- [ ] **Step 3: Exponer en window**

Agregar al bloque `window.*` al final de `datos.js`:
```js
window.generarReporte    = generarReporte;
window.exportarCSVReporte = exportarCSVReporte;
```

- [ ] **Step 4: Agregar estilos en `datos.css`**

```css
.rep-table { width: 100%; border-collapse: collapse; font-size: 11px; }
.rep-table th { background: var(--bg3); color: var(--muted); padding: 5px 8px;
  text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: .5px;
  border-bottom: 1px solid var(--border); }
.rep-table td { padding: 5px 8px; border-bottom: 1px solid rgba(26,58,82,.3); }
.rep-table tfoot td { background: var(--bg3); font-weight: 700; border-top: 1px solid var(--border); }
```

- [ ] **Step 5: Verificar**

Tab Datos → Reporte → ver tabla. Seleccionar año → filtrar. Botón CSV → descargar archivo.

---

## Task 8: `api-precio.js` — Alertas de precio

**Files:**
- Modify: `core/api-precio.js`

- [ ] **Step 1: Agregar lógica de alertas al final de `fetchPrecio()`**

Reemplazar el archivo completo:

```js
import { getData, emptyData, SK } from './store.js';
import { fbil } from './utils.js';

const AK = 'btc-alerts-v1';

export function getAlertas() {
  try { return JSON.parse(localStorage.getItem(AK)) || []; } catch { return []; }
}

export function saveAlertas(arr) {
  localStorage.setItem(AK, JSON.stringify(arr));
}

function _checkAlertas(precioActual) {
  const alertas = getAlertas();
  let changed = false;
  alertas.forEach(a => {
    if (a.disparada) return;
    const disparar = (a.tipo === 'above' && precioActual >= a.precio)
                  || (a.tipo === 'below' && precioActual <= a.precio);
    if (disparar) {
      a.disparada = true;
      changed = true;
      const tipoLabel = a.tipo === 'above' ? '↑ Subió de' : '↓ Bajó de';
      if (Notification.permission === 'granted') {
        new Notification('₿ BTC Alert', {
          body: `${tipoLabel} $${a.precio.toLocaleString()} — precio actual: $${precioActual.toLocaleString()}`,
          icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">₿</text></svg>'
        });
      }
      window.dispatchEvent(new CustomEvent('alerta:disparada', { detail: a }));
    }
  });
  if (changed) {
    saveAlertas(alertas);
    window.dispatchEvent(new CustomEvent('alertas:updated'));
  }
}

export async function fetchPrecio() {
  try {
    const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=false');
    const data = await r.json();
    if (data?.bitcoin?.usd) {
      const d = getData() || emptyData();
      d.precioAnterior = d.precioActual;
      d.precioActual   = data.bitcoin.usd;
      d.precioChg24    = data.bitcoin.usd_24h_change || 0;
      d.vol24          = data.bitcoin.usd_24h_vol || 0;
      localStorage.setItem(SK, JSON.stringify({...d, updatedAt: new Date().toISOString()}));
      updHeader();
      _checkAlertas(data.bitcoin.usd);
      window.dispatchEvent(new CustomEvent('precio:updated'));
    }
  } catch(e) {}

  try {
    const r2 = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin&order=market_cap_desc&per_page=1&page=1');
    const data2 = await r2.json();
    if (data2?.[0]) {
      const d = getData() || emptyData();
      d.precioHigh24 = data2[0].high_24h || 0;
      d.precioLow24  = data2[0].low_24h || 0;
      localStorage.setItem(SK, JSON.stringify({...d, updatedAt: new Date().toISOString()}));
      document.getElementById('hdr-high').textContent = '$' + (data2[0].high_24h||0).toLocaleString();
      document.getElementById('hdr-low').textContent  = '$' + (data2[0].low_24h||0).toLocaleString();
      document.getElementById('hdr-vol').textContent  = fbil(data2[0].total_volume||0);
    }
  } catch(e) {}
}

export function updHeader() {
  const d = getData(); if (!d) return;
  const p = d.precioActual || 0, ch = d.precioChg24 || 0;
  document.getElementById('hdr-price').textContent = '$' + (p||0).toLocaleString();
  const cel = document.getElementById('hdr-chg');
  cel.textContent = (ch>=0?'+':'') + ch.toFixed(2) + '%';
  cel.className = 'up'; if (ch < 0) cel.className = 'dn';
  document.getElementById('hdr-update').textContent = 'Act: ' + new Date().toLocaleTimeString('es-AR');
}
```

---

## Task 9: `dashboard.js` — UI de alertas de precio

**Files:**
- Modify: `modules/dashboard/dashboard.js`

- [ ] **Step 1: Agregar import y funciones de alertas**

Al inicio de `dashboard.js`, agregar import:
```js
import { getAlertas, saveAlertas } from '../../core/api-precio.js';
```

Al final de `dashboard.js`, antes de `function renderChartPrice(m)`, agregar:

```js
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

function _crearAlerta(precio, tipo) {
  const alertas = getAlertas();
  alertas.push({ id: 'A-' + Date.now(), precio, tipo, disparada: false, ts: Date.now() });
  saveAlertas(alertas);
  renderAlertas();
  document.getElementById('alerta-precio').value = '';
  sN(`Alerta creada: BTC ${tipo === 'above' ? '↑' : '↓'} $${precio.toLocaleString()}`, 'ok');
}

function borrarAlerta(idx) {
  const alertas = getAlertas();
  alertas.splice(idx, 1);
  saveAlertas(alertas);
  renderAlertas();
}
```

- [ ] **Step 2: Llamar `renderAlertas()` al final de `render()`**

Al final de la función `render()` en `dashboard.js`, antes del cierre, agregar:
```js
  renderAlertas();
```

- [ ] **Step 3: Exponer funciones en window**

Al final de `dashboard.js` (no hay sección window actual, agregar):
```js
window.agregarAlerta = agregarAlerta;
window.borrarAlerta  = borrarAlerta;
```

- [ ] **Step 4: También escuchar `alertas:updated` para re-render del panel**

En `init()` de `dashboard.js`:
```js
export function init(app) {
  _app = app;
  window.addEventListener('alertas:updated', renderAlertas);
}
```

Y en `destroy()`:
```js
export function destroy() {
  window.removeEventListener('alertas:updated', renderAlertas);
  Object.values(_charts).forEach(c => { try { c.destroy(); } catch(e) {} });
  Object.keys(_charts).forEach(k => delete _charts[k]);
}
```

- [ ] **Step 5: Verificar**

1. Tab Datos → sección Alertas → agregar alerta "BTC sube de $999999"
2. Verificar que aparece en lista como ACTIVA
3. Borrarla → desaparece
4. Crear alerta con precio actual del mercado para probar que se dispara en el próximo ciclo de fetch

---

## Self-Review completado

**Cobertura de spec:**
- ✅ Task 1: Schema FIFO ventas + backward compat
- ✅ Task 1: `calcFIFO()` puro con lotes en cadena
- ✅ Task 2+3: Modo toggle por venta (FIFO default / manual)
- ✅ Task 3: Preview en tiempo real con tabla por lote
- ✅ Task 3: `regVenta()` guarda con `modo`, `loteId: null`, `lotesConsumidos[]`
- ✅ Task 5: Columna Antigüedad en tabla lotes
- ✅ Task 7: Reporte de ganancias realizadas + CSV
- ✅ Task 8+9: Alertas de precio con Notification API

**Sin placeholders ni TBDs.**
