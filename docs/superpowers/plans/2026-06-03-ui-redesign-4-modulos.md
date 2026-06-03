# BTC Portfolio UI Redesign — 4 Módulos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mejorar la estética y usabilidad del BTC Portfolio sin tocar el motor de cálculo — 4 módulos independientes: Lotes (tabla responsive), Dashboard (jerarquía + deduplicación), Operaciones (formularios en cards), Gráfico (TradingView Lightweight Charts con datos reales).

**Architecture:** Vanilla JS ES Modules sin build step. Cada tarea modifica solo su módulo. El motor (`engine.js`, `store.js`, `calcular()`, todos los IDs de inputs de operaciones, todos los `window.xxx`) no se toca. Las 4 tareas son independientes — se pueden verificar abriendo `http://localhost:8080` tras cada una.

**Tech Stack:** Vanilla JS ES Modules, CSS Custom Properties, TradingView Lightweight Charts v4.2.0 (CDN), CoinGecko free API, Chart.js v4 se mantiene (lo usa `analisis.js`)

**Dev server:** doble click en `serve.bat` → `http://localhost:8080`

---

## File Map

| Archivo | Tarea | Tipo |
|---------|-------|------|
| `modules/lotes/lotes.css` | 1 | Modify |
| `modules/lotes/lotes.js` | 1 | Modify |
| `modules/dashboard/dashboard.css` | 2, 4 | Modify |
| `modules/dashboard/dashboard.js` | 2, 4 | Modify |
| `index.html` | 3, 4 | Modify |
| `modules/operaciones/operaciones.css` | 3 | Modify |
| `core/api-precio.js` | 4 | Modify |

**NO tocar:** `core/engine.js`, `core/store.js`, `core/utils.js`, `core/app.js`, `modules/analisis/`, `modules/ventas/`, `modules/retiros/`, `modules/onchain/`, `modules/sync/`, `modules/datos/`

---

## Task 1: Lotes — Tabla Responsive con Summary Bar

**Files:**
- Modify: `modules/lotes/lotes.css`
- Modify: `modules/lotes/lotes.js`

### Contexto
`lotes.js` renderiza todo como string en `el.innerHTML`. La tabla tiene 16 columnas y se corta en pantalla. El fix es: sticky en primera columna, highlight de fila por estado, summary bar arriba.

- [ ] **Step 1.1: Agregar estilos en lotes.css**

Reemplazar el contenido completo de `modules/lotes/lotes.css` con:

```css
/* lotes module */
.edad-cell { color: var(--muted2); font-size: 10px; }

/* Summary bar */
.lotes-summary {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 16px;
}
.lotes-summary-item {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px 16px;
}
.lotes-summary-label {
  font-size: 8px;
  text-transform: uppercase;
  letter-spacing: 1.2px;
  color: var(--muted);
  margin-bottom: 5px;
}
.lotes-summary-value {
  font-family: var(--sans);
  font-size: 20px;
  font-weight: 800;
  color: var(--text);
  line-height: 1;
}

/* Sticky primera columna */
.table-wrap table th:first-child,
.table-wrap table td:first-child {
  position: sticky;
  left: 0;
  z-index: 2;
  background: var(--card);
}
.table-wrap table thead th:first-child {
  z-index: 3;
  background: var(--bg3);
}

/* Row highlight por estado */
tbody tr.lote-row--disp td { background: rgba(0,229,160,.025); }
tbody tr.lote-row--disp td:first-child { border-left: 2px solid rgba(0,229,160,.5); background: rgba(0,229,160,.03); }
tbody tr.lote-row--parc td { background: rgba(245,166,35,.02); }
tbody tr.lote-row--parc td:first-child { border-left: 2px solid rgba(245,166,35,.4); background: rgba(245,166,35,.025); }

/* Age badge */
.edad-badge {
  display: inline-block;
  font-size: 9px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 3px;
  font-family: var(--font);
}
.edad-badge--new  { background: rgba(56,189,248,.1);  color: var(--blue);   border: 1px solid rgba(56,189,248,.2); }
.edad-badge--mid  { background: rgba(245,166,35,.1);  color: var(--gold);   border: 1px solid rgba(245,166,35,.2); }
.edad-badge--old  { background: rgba(0,229,160,.1);   color: var(--green);  border: 1px solid rgba(0,229,160,.2); }
```

- [ ] **Step 1.2: Actualizar lotes.js — summary bar + clases de fila + age badge**

Reemplazar el contenido completo de `modules/lotes/lotes.js` con:

```js
import { getMetrics } from '../../core/engine.js';
import { fu, fbtc, fpct, d2s } from '../../core/utils.js';

let _app = null;
export function init(app) { _app = app; }
export function destroy() {}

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
    <td colspan="2">TOTAL (${m.lotesActivos.length})</td><td>—</td>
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
```

- [ ] **Step 1.3: Verificar en browser**

Abrir `http://localhost:8080`, ir a tab "Lotes de compra". Verificar:
- Summary bar de 3 KPIs arriba de la tabla
- Filas DISPONIBLE con leve fondo verde y borde izquierdo
- Filas PARCIAL con leve fondo dorado y borde izquierdo
- Columna Edad muestra badges de colores (azul <90d, gold 90-365d, verde >365d)
- Al hacer scroll horizontal, la columna ID queda fija a la izquierda

- [ ] **Step 1.4: Commit**

```
git add "BTC PORTFOLIO/modules/lotes/lotes.css" "BTC PORTFOLIO/modules/lotes/lotes.js"
git commit -m "feat: lotes tabla — sticky col, row highlight por estado, summary bar, age badges"
```

---

## Task 2: Dashboard — Jerarquía, Deduplicación, Hero 4 KPIs

**Files:**
- Modify: `modules/dashboard/dashboard.js`
- Modify: `modules/dashboard/dashboard.css`

### Contexto
`dashboard.js` tiene la función `render()` que genera todo el HTML del dashboard. Problemas:
1. Hero tiene solo 2 stats con `grid-template-columns:1fr 1fr` y un divider — queremos 4 KPIs
2. La sección "Posición & Liquidez" (`dash-section` con `math-row`s) es duplicado de las métricas
3. Las `math-grid` / `math-card` al final duplican la misma info por tercera vez
4. El gráfico está al fondo — debe ir arriba, después de las métricas

- [ ] **Step 2.1: Actualizar CSS del hero en dashboard.css**

Leer el archivo `modules/dashboard/dashboard.css` para ver su contenido actual, luego agregar al final:

```css
/* Hero 4 KPIs */
.dash-hero-grid { grid-template-columns: repeat(4, 1fr); gap: 0; }
.dash-stat { border-right: 1px solid var(--border); }
.dash-stat:last-child { border-right: none; }
.dash-stat-divider { display: none; }
```

- [ ] **Step 2.2: Reemplazar la función render() en dashboard.js**

En `modules/dashboard/dashboard.js`, reemplazar el bloque que construye `html` dentro de `render()` (desde `let html = ...` hasta `el.innerHTML = html;` inclusive) con el siguiente código.

**IMPORTANTE:** No tocar `init()`, `destroy()`, `renderAlertas()`, `_crearAlerta()`, `agregarAlerta()`, `borrarAlerta()`, `renderChartPrice()`, ni los `window.xxx` al final. Solo reemplazar el bloque de construcción de HTML.

```js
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

  // 3. Métricas — grilla con jerarquía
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

  // 4. Gráfico BTC (arriba del fold)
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

  // 5. Tabla resumen lotes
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
```

- [ ] **Step 2.3: Verificar en browser**

Abrir `http://localhost:8080`, ir a tab "Dashboard". Verificar:
- Hero muestra 4 KPIs en fila: Portafolio / BTC Disponible / PNL Realizado / USDT Libre
- No hay "Posición & Liquidez" ni "math-cards" duplicadas al final
- Gráfico aparece justo después de las métricas (antes de las tablas de resumen)
- Breakeven y PPP aparecen en las métricas con `span 2` (más anchos que el resto)

- [ ] **Step 2.4: Commit**

```
git add "BTC PORTFOLIO/modules/dashboard/dashboard.js" "BTC PORTFOLIO/modules/dashboard/dashboard.css"
git commit -m "feat: dashboard — hero 4 KPIs, eliminar duplicados, gráfico arriba del fold"
```

---

## Task 3: Operaciones — Cards por Formulario, Segmented Control, Botones %

**Files:**
- Modify: `index.html` (solo la sección `#tab-operaciones`)
- Modify: `modules/operaciones/operaciones.css`

### Contexto
Los IDs de todos los inputs y los `window.xxx` expuestos por `operaciones.js` **no cambian**. Solo se reestructura el HTML contenedor y se reemplaza el CSS. Los `onclick`, `oninput`, y `onchange` attributes se preservan exactos.

- [ ] **Step 3.1: Reemplazar operaciones.css**

Reemplazar el contenido completo de `modules/operaciones/operaciones.css` con:

```css
/* operaciones module */

/* Cards de formulario */
.op-card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  margin-bottom: 24px;
  overflow: hidden;
}
.op-card-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--border);
  background: var(--bg2);
  border-top: 3px solid var(--border2);
}
.op-card--compra .op-card-header { border-top-color: var(--gold); }
.op-card--venta  .op-card-header { border-top-color: var(--blue); }
.op-card--retiro .op-card-header { border-top-color: var(--red); }
.op-card-icon { font-size: 16px; }
.op-card-title {
  font-family: var(--sans);
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 1.2px;
  color: var(--text);
}
.op-card-body { padding: 20px; }
.op-card-footer {
  padding: 0 20px 20px;
}

/* Botones de porcentaje */
.pct-row { display: flex; gap: 4px; margin-top: 6px; margin-bottom: 4px; }
.pct-btn {
  flex: 1;
  background: var(--bg3);
  border: 1px solid var(--border);
  color: var(--muted);
  font-family: var(--font);
  font-size: 10px;
  padding: 4px 0;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all .15s;
}
.pct-btn:hover { border-color: var(--gold); color: var(--gold); }

/* Segmented control FIFO/Manual */
.modo-switch {
  display: flex;
  background: var(--bg3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px;
  gap: 3px;
  width: fit-content;
  margin-top: 4px;
}
.modo-switch-opt {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 16px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
  transition: all .15s;
  user-select: none;
}
.modo-switch-opt input[type="radio"] { display: none; }
.modo-switch-opt:has(input:checked) {
  background: var(--gold);
  color: #000;
  font-weight: 700;
}

/* Preview box mejorado */
.preview-box {
  background: rgba(245,166,35,.04);
  border: 1px solid rgba(245,166,35,.2);
  border-radius: var(--radius-sm);
  padding: 12px 16px;
  margin-bottom: 14px;
  font-size: 11px;
  color: var(--muted);
  display: none;
  line-height: 2;
}

/* FIFO preview table */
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
```

- [ ] **Step 3.2: Reemplazar el HTML de #tab-operaciones en index.html**

En `index.html`, localizar el bloque `<div class="panel" id="tab-operaciones">` y reemplazarlo con:

```html
<!-- OPERACIONES -->
<div class="panel" id="tab-operaciones">

  <!-- COMPRA -->
  <div class="op-card op-card--compra">
    <div class="op-card-header">
      <span class="op-card-icon">📥</span>
      <span class="op-card-title">Registrar Compra</span>
    </div>
    <div class="op-card-body">
      <div class="form-grid">
        <div class="form-group"><label>Fecha</label><input type="date" id="c-fecha"></div>
        <div class="form-group">
          <label>Inversión (USDT)</label>
          <input type="number" id="c-inv" placeholder="30000" oninput="prevC()">
          <div class="pct-row">
            <button class="pct-btn" onclick="usarPctC(0.25)">25%</button>
            <button class="pct-btn" onclick="usarPctC(0.50)">50%</button>
            <button class="pct-btn" onclick="usarPctC(0.75)">75%</button>
            <button class="pct-btn" onclick="usarPctC(1)">MAX</button>
          </div>
        </div>
        <div class="form-group"><label>Precio BTC (USDT)</label>
          <div style="display:flex;gap:6px">
            <input type="number" id="c-pc" placeholder="68000" oninput="prevC()" style="flex:1">
            <button class="btn btn-outline" onclick="usarPrecioActual('c-pc')" style="padding:0 10px;font-size:11px;flex-shrink:0">↙ Live</button>
          </div>
        </div>
        <div class="form-group"><label>Fee % (default 0.035)</label><input type="number" id="c-fee" value="0.035" step="0.001" oninput="prevC()"></div>
        <div class="form-group"><label>Exchange</label><input type="text" id="c-exch" value="BINGX"></div>
        <div class="form-group"><label>Orden (opcional)</label><input type="text" id="c-ord"></div>
      </div>
    </div>
    <div class="op-card-footer">
      <div class="preview-box" id="prev-c"></div>
      <div class="btn-row">
        <button class="btn btn-g" onclick="regCompra()">+ Registrar Compra</button>
        <button class="btn btn-outline" onclick="limpiarFormC()">↺ Limpiar</button>
      </div>
    </div>
  </div>

  <!-- VENTA -->
  <div class="op-card op-card--venta">
    <div class="op-card-header">
      <span class="op-card-icon">📤</span>
      <span class="op-card-title">Registrar Venta</span>
    </div>
    <div class="op-card-body">
      <div class="form-group" style="margin-bottom:16px">
        <label>Modo de venta</label>
        <div class="modo-switch">
          <label class="modo-switch-opt">
            <input type="radio" name="v-modo" value="fifo" checked onchange="onModoVentaChange()">
            ⚡ FIFO automático
          </label>
          <label class="modo-switch-opt">
            <input type="radio" name="v-modo" value="manual" onchange="onModoVentaChange()">
            📌 Lote manual
          </label>
        </div>
      </div>
      <div class="form-grid">
        <div class="form-group" id="v-lote-group" style="display:none"><label>Lote</label><select id="v-lote" onchange="prevV()"></select></div>
        <div class="form-group"><label>Fecha</label><input type="date" id="v-fecha"></div>
        <div class="form-group">
          <label>BTC a vender</label>
          <input type="number" id="v-btc" step="0.000001" placeholder="0.5" oninput="prevV()">
          <div class="pct-row">
            <button class="pct-btn" onclick="usarPctV(0.25)">25%</button>
            <button class="pct-btn" onclick="usarPctV(0.50)">50%</button>
            <button class="pct-btn" onclick="usarPctV(0.75)">75%</button>
            <button class="pct-btn" onclick="usarPctV(1)">MAX</button>
          </div>
        </div>
        <div class="form-group"><label>Precio Venta (USDT)</label>
          <div style="display:flex;gap:6px">
            <input type="number" id="v-pv" placeholder="100000" oninput="prevV()" style="flex:1">
            <button class="btn btn-outline" onclick="usarPrecioActual('v-pv')" style="padding:0 10px;font-size:11px;flex-shrink:0">↙ Live</button>
          </div>
        </div>
        <div class="form-group"><label>Fee % (default 0.035)</label><input type="number" id="v-fee" value="0.035" step="0.001" oninput="prevV()"></div>
        <div class="form-group"><label>Nota (opcional)</label><input type="text" id="v-nota" placeholder="DCA salida parcial"></div>
      </div>
    </div>
    <div class="op-card-footer">
      <div class="preview-box" id="prev-v"></div>
      <div class="btn-row">
        <button class="btn btn-g" id="btn-reg-venta" onclick="regVenta()">+ Registrar Venta</button>
        <button class="btn btn-outline" onclick="limpiarFormV()">↺ Limpiar</button>
      </div>
    </div>
  </div>

  <!-- RETIRO -->
  <div class="op-card op-card--retiro">
    <div class="op-card-header">
      <span class="op-card-icon">💸</span>
      <span class="op-card-title">Registrar Retiro</span>
    </div>
    <div class="op-card-body">
      <div class="form-grid">
        <div class="form-group"><label>Venta Origen</label><select id="r-venta" onchange="prevR()"></select></div>
        <div class="form-group"><label>Fecha</label><input type="date" id="r-fecha"></div>
        <div class="form-group">
          <label>Monto a Retirar (USDT)</label>
          <input type="number" id="r-monto" placeholder="5000" oninput="prevR()">
          <div class="pct-row">
            <button class="pct-btn" onclick="usarPctR(0.25)">25%</button>
            <button class="pct-btn" onclick="usarPctR(0.50)">50%</button>
            <button class="pct-btn" onclick="usarPctR(0.75)">75%</button>
            <button class="pct-btn" onclick="usarPctR(1)">MAX</button>
          </div>
        </div>
        <div class="form-group"><label>Nota (opcional)</label><input type="text" id="r-nota" placeholder="Retiro ganancia bloque 4"></div>
      </div>
    </div>
    <div class="op-card-footer">
      <div class="preview-box" id="prev-r"></div>
      <div class="btn-row">
        <button class="btn btn-g" onclick="regRetiro()">+ Registrar Retiro</button>
        <button class="btn btn-outline" onclick="limpiarFormR()">↺ Limpiar</button>
      </div>
    </div>
  </div>

</div>
```

- [ ] **Step 3.3: Verificar en browser**

Abrir `http://localhost:8080`, ir a tab "Operaciones". Verificar:
- 3 cards separadas con header coloreado (gold/blue/red en el borde superior)
- Toggle FIFO/Manual como segmented control: la opción activa tiene fondo dorado con texto negro
- Botones 25/50/75/MAX están bajo el input, no dentro de él
- Al seleccionar "Lote manual" aparece el selector de lote
- Tipear valores en Compra y Venta dispara el preview correctamente (el JS no cambió)
- Registrar una compra de prueba y verificar que aparece en Lotes de compra

- [ ] **Step 3.4: Commit**

```
git add "BTC PORTFOLIO/index.html" "BTC PORTFOLIO/modules/operaciones/operaciones.css"
git commit -m "feat: operaciones — cards por formulario, segmented control FIFO/Manual, botones % separados"
```

---

## Task 4: Gráfico BTC — Lightweight Charts + CoinGecko Real Data

**Files:**
- Modify: `index.html` (agregar CDN Lightweight Charts)
- Modify: `core/api-precio.js` (agregar `getBtcHistory()`)
- Modify: `modules/dashboard/dashboard.js` (reemplazar `renderChartPrice()` y `destroy()`)
- Modify: `modules/dashboard/dashboard.css` (container del chart)

### Contexto
`renderChartPrice()` en dashboard.js actualmente usa Chart.js con el array `PH` hardcodeado. Se reemplaza por Lightweight Charts con datos reales de CoinGecko. Chart.js se mantiene en el CDN porque `analisis.js` lo usa. `getBtcHistory()` se agrega en `api-precio.js` y cachea en localStorage 1 hora.

- [ ] **Step 4.1: Agregar CDN de Lightweight Charts en index.html**

En `index.html`, después de la línea del script de Chart.js y antes del script de xlsx, agregar:

```html
<script src="https://unpkg.com/lightweight-charts@4.2.0/dist/lightweight-charts.standalone.production.js"></script>
```

El bloque de scripts CDN debe quedar:
```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>
<script src="https://unpkg.com/lightweight-charts@4.2.0/dist/lightweight-charts.standalone.production.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
```

- [ ] **Step 4.2: Agregar getBtcHistory() en api-precio.js**

Al final de `core/api-precio.js`, antes del último `}` o simplemente al final del archivo, agregar:

```js
const HISTORY_KEY = 'btc-history-v1';
const HISTORY_TTL = 3600000; // 1 hora en ms

export async function getBtcHistory() {
  try {
    const cached = JSON.parse(localStorage.getItem(HISTORY_KEY));
    if (cached && (Date.now() - cached.fetchedAt) < HISTORY_TTL) return cached.data;
  } catch {}
  try {
    const r = await fetch('https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=365&interval=daily');
    const json = await r.json();
    const data = (json.prices || []).map(([ts, price]) => ({
      time: new Date(ts).toISOString().slice(0, 10),
      value: price,
    }));
    localStorage.setItem(HISTORY_KEY, JSON.stringify({ data, fetchedAt: Date.now() }));
    return data;
  } catch {
    return [];
  }
}
```

- [ ] **Step 4.3: Actualizar CSS del chart container en dashboard.css**

En `modules/dashboard/dashboard.css`, agregar al final:

```css
/* Lightweight Charts container */
#chart-price-lw {
  height: 320px;
  border-radius: var(--radius-sm);
  overflow: hidden;
}
```

- [ ] **Step 4.4: Reemplazar renderChartPrice() y actualizar destroy() en dashboard.js**

**4.4a — Agregar import de getBtcHistory:**

En la primera línea de `modules/dashboard/dashboard.js`, el import de `api-precio.js` actualmente es:
```js
import { getAlertas, saveAlertas } from '../../core/api-precio.js';
```
Cambiarlo a:
```js
import { getAlertas, saveAlertas, getBtcHistory } from '../../core/api-precio.js';
```

**4.4b — Actualizar destroy():**

Reemplazar la función `destroy()` completa:
```js
export function destroy() {
  window.removeEventListener('alertas:updated', renderAlertas);
  window.removeEventListener('precio:updated', _onPrecioUpdated);
  if (_charts.price) {
    try { _charts.price.remove(); } catch(e) {}
    delete _charts.price;
  }
  if (_charts.priceSeries) delete _charts.priceSeries;
}
```

**4.4c — Actualizar init() para escuchar precio:updated:**

Reemplazar la función `init()` completa:
```js
export function init(app) {
  _app = app;
  window.addEventListener('alertas:updated', renderAlertas);
  window.addEventListener('precio:updated', _onPrecioUpdated);
}
```

**4.4d — Agregar helper _onPrecioUpdated (antes de init):**

Después de `const _charts = {};`, agregar:
```js
function _onPrecioUpdated() {
  if (!_charts.price || !_charts.priceSeries) return;
  const { getData } = window._store || {};
  const stored = localStorage.getItem('btc-motor-v5');
  if (!stored) return;
  try {
    const d = JSON.parse(stored);
    if (!d?.precioActual) return;
    const today = new Date().toISOString().slice(0, 10);
    _charts.priceSeries.update({ time: today, value: d.precioActual });
  } catch {}
}
```

**4.4e — Cambiar el canvas por div en el HTML generado:**

En la función `render()` (Task 2 ya la reemplazó), el bloque del gráfico tiene:
```html
<canvas id="chart-price" height="90"></canvas><div id="chart-tooltip" class="dash-tooltip"></div>
```
Reemplazar ese `dash-chart-wrap` por:
```html
<div class="dash-chart-wrap"><div id="chart-price-lw"></div></div>
```

El bloque completo del gráfico en `render()` queda:
```js
  html += `<div class="chart-card">
    <div class="chart-title">
      <span>📊 BTC/USDT — Historial + Operaciones</span>
      <div class="chart-legend">
        <div class="leg-item"><div class="leg-dot" style="background:var(--gold)"></div>Precio</div>
        <div class="leg-item"><div class="leg-dot" style="background:var(--green)"></div>Compra</div>
        <div class="leg-item"><div class="leg-dot" style="background:var(--red)"></div>Venta</div>
      </div>
    </div>
    <div class="dash-chart-wrap"><div id="chart-price-lw"></div></div>
  </div>`;
```

**4.4f — Reemplazar la función renderChartPrice() completa:**

Reemplazar desde `function renderChartPrice(m) {` hasta el cierre de esa función (`}`) con:

```js
async function renderChartPrice(m) {
  const container = document.getElementById('chart-price-lw');
  if (!container) return;

  const history = await getBtcHistory();
  if (!history.length) {
    container.innerHTML = '<p style="color:var(--muted);font-size:11px;padding:20px;text-align:center">Sin datos históricos — verificar conexión</p>';
    return;
  }

  // Override último punto con precio actual
  const today = new Date().toISOString().slice(0, 10);
  const data = history.map(p => ({ ...p }));
  const todayIdx = data.findIndex(p => p.time >= today);
  if (todayIdx >= 0) data[todayIdx] = { time: today, value: m.precio };
  else data.push({ time: today, value: m.precio });

  const chart = LightweightCharts.createChart(container, {
    layout: {
      background: { type: 'solid', color: 'transparent' },
      textColor: '#6b8fa8',
    },
    grid: {
      vertLines: { color: 'rgba(26,58,82,.3)' },
      horzLines: { color: 'rgba(26,58,82,.3)' },
    },
    rightPriceScale: { borderColor: '#1a3a52' },
    timeScale: { borderColor: '#1a3a52', timeVisible: false },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    handleScroll: true,
    handleScale: true,
    width: container.clientWidth,
    height: 320,
  });

  const series = chart.addAreaSeries({
    lineColor: 'rgba(245,166,35,.9)',
    topColor: 'rgba(245,166,35,.15)',
    bottomColor: 'rgba(245,166,35,0)',
    lineWidth: 2,
    priceFormat: { type: 'price', precision: 0, minMove: 1 },
    crosshairMarkerVisible: true,
    crosshairMarkerRadius: 5,
  });

  series.setData(data);

  // Markers en fecha exacta
  const markers = [];
  (m.lotesActivos || []).forEach(l => {
    if (l.fecha) markers.push({
      time: l.fecha,
      position: 'belowBar',
      color: '#00e5a0',
      shape: 'arrowUp',
      text: l.id,
      size: 1,
    });
  });
  (m.ventasActivas || []).forEach(v => {
    if (v.fecha) markers.push({
      time: v.fecha,
      position: 'aboveBar',
      color: '#ff4d6d',
      shape: 'arrowDown',
      text: v.id,
      size: 1,
    });
  });
  markers.sort((a, b) => a.time < b.time ? -1 : 1);
  series.setMarkers(markers);

  // Líneas horizontales
  if (m.breakeven > 0) {
    series.createPriceLine({
      price: m.breakeven,
      color: 'rgba(245,166,35,.7)',
      lineWidth: 1,
      lineStyle: LightweightCharts.LineStyle.Dashed,
      axisLabelVisible: true,
      title: 'BE',
    });
  }
  if (m.ppp > 0 && Math.abs(m.ppp - m.breakeven) > 100) {
    series.createPriceLine({
      price: m.ppp,
      color: 'rgba(56,189,248,.6)',
      lineWidth: 1,
      lineStyle: LightweightCharts.LineStyle.Dashed,
      axisLabelVisible: true,
      title: 'PPP',
    });
  }

  // Fit
  chart.timeScale().fitContent();

  // Responsive
  const ro = new ResizeObserver(() => {
    if (container.clientWidth > 0) chart.applyOptions({ width: container.clientWidth });
  });
  ro.observe(container);

  _charts.price = chart;
  _charts.priceSeries = series;
}
```

- [ ] **Step 4.5: Verificar en browser**

Abrir `http://localhost:8080`, ir a tab "Dashboard". Verificar:
- Gráfico carga con datos reales del último año (puede tardar 1-2s en el primer fetch)
- Línea suave de precio con gradiente dorado
- Markers verdes (↑) en cada fecha de compra con ID del lote
- Markers rojos (↓) en cada fecha de venta con ID de la venta
- Líneas punteadas horizontales para Breakeven (dorado) y PPP (azul)
- El gráfico es interactivo: se puede hacer scroll y zoom
- Al cambiar de tab y volver, el gráfico se recrea correctamente

- [ ] **Step 4.6: Verificar que analisis.js sigue funcionando**

Ir a tab "Análisis". Verificar que los gráficos de análisis (Chart.js) siguen renderizando correctamente. El hecho de que LightweightCharts esté cargado no debe afectar Chart.js.

- [ ] **Step 4.7: Commit**

```
git add "BTC PORTFOLIO/index.html" "BTC PORTFOLIO/core/api-precio.js" "BTC PORTFOLIO/modules/dashboard/dashboard.js" "BTC PORTFOLIO/modules/dashboard/dashboard.css"
git commit -m "feat: gráfico BTC — LightweightCharts + CoinGecko 365d + markers en fecha exacta + líneas BE/PPP"
```

---

## Self-Review

**Spec coverage check:**
- ✅ Lotes sticky col: Task 1.1 (CSS) + 1.2 (render)
- ✅ Lotes highlight por estado: Task 1.2 (clase `lote-row--disp/parc`)
- ✅ Lotes summary bar: Task 1.2
- ✅ Dashboard hero 4 KPIs: Task 2.2
- ✅ Dashboard eliminar duplicados: Task 2.2 (no math-grid, no segunda Posición & Liquidez)
- ✅ Dashboard gráfico arriba del fold: Task 2.2 (sección #4 del html)
- ✅ Operaciones cards: Task 3.2
- ✅ Operaciones segmented control: Task 3.1 + 3.2
- ✅ Operaciones pct-row: Task 3.1 + 3.2
- ✅ IDs de inputs preservados: Task 3.2 (todos los IDs están exactos)
- ✅ Lightweight Charts CDN: Task 4.1
- ✅ getBtcHistory() con cache 1h: Task 4.2
- ✅ Markers en fecha exacta: Task 4.4f
- ✅ Líneas BE + PPP: Task 4.4f
- ✅ Update en tiempo real: Task 4.4c + 4.4d
- ✅ Chart.js se mantiene para analisis: Task 4.1 (no se elimina)

**Type/name consistency:**
- `_charts.priceSeries` definido en 4.4f, usado en 4.4d ✅
- `getBtcHistory` exportado en 4.2, importado en 4.4a ✅
- `_onPrecioUpdated` definido en 4.4d, registrado en 4.4c, removido en destroy 4.4b ✅
- `LightweightCharts.LineStyle.Dashed` — API correcta de LW Charts v4 ✅
- `LightweightCharts.CrosshairMode.Normal` — API correcta de LW Charts v4 ✅
