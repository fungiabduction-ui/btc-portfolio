# Chart EMA Configurable + Color Picker + Tooltip + Config Persistente — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar EMAs configurables (período + color libre), color pickers para velas y dots, tooltip al hover sobre dots de operaciones, y persistencia de toda la config en `localStorage['btc-chart-config']`.

**Architecture:** Todo en `dashboard.js` (lógica) + `dashboard.css` (estilos) + sección nueva en `#tab-config` de `index.html` (UI de configuración). La config se lee al arrancar `renderChartPrice()` y se escribe inmediatamente al cambiar cualquier parámetro. `_rebuildChart()` destruye y recrea solo el chart instance sin full re-render del dashboard.

**Tech Stack:** Vanilla JS ES Modules, Lightweight Charts v4.2.0 (global `LightweightCharts`), `<input type="color">` nativo, localStorage JSON

---

## File Map

| Archivo | Cambio |
|---------|--------|
| `modules/dashboard/dashboard.css` | Nuevas clases: chart-controls, ctrl-divider, ema-pill, cfg-btn, cfg-color-row, chart-op-tooltip |
| `modules/dashboard/dashboard.js` | Config system, calcEMA, _rebuildChart, _renderEMAPills, renderChartPrice actualizado, _showOpTooltip, window globals |
| `index.html` | Nueva sección "Configuración del Gráfico" en `#tab-config` |

**NO tocar:** `core/`, todos los módulos excepto dashboard.

---

## Task 1: CSS — Nuevas clases en dashboard.css

**Files:**
- Modify: `modules/dashboard/dashboard.css`

- [ ] **Step 1.1: Agregar CSS al final de dashboard.css**

```css
/* Chart controls (TF + EMA pills + config btn) */
.chart-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ctrl-divider   { width: 1px; height: 18px; background: var(--border2); flex-shrink: 0; }

/* EMA pills */
.ema-pills { display: flex; gap: 4px; flex-wrap: wrap; }
.ema-pill {
  display: flex; align-items: center; gap: 4px;
  padding: 3px 8px; border-radius: 4px;
  font-family: var(--font); font-size: 9px; font-weight: 700;
  cursor: pointer; letter-spacing: .3px;
  border: 1px solid var(--ema-color, #6b8fa8);
  color: var(--ema-color, #6b8fa8);
  background: transparent;
  transition: opacity .15s;
}
.ema-pill.active  { background: rgba(255,255,255,.04); }
.ema-pill.inactive{ opacity: .3; filter: grayscale(.6); }
.ema-pill .ema-swatch { width: 14px; height: 2px; border-radius: 1px; background: var(--ema-color, #6b8fa8); flex-shrink: 0; }

/* Config button */
.cfg-btn {
  background: var(--bg3); border: 1px solid var(--border);
  color: var(--muted); font-family: var(--font); font-size: 10px;
  padding: 3px 9px; border-radius: 4px; cursor: pointer; transition: all .15s;
}
.cfg-btn:hover { border-color: var(--gold); color: var(--gold); }

/* Operation tooltip */
.chart-op-tooltip {
  position: absolute;
  background: var(--card);
  border: 1px solid var(--gold);
  border-radius: var(--radius-sm);
  padding: 10px 14px;
  pointer-events: none;
  z-index: 100;
  min-width: 210px;
  font-size: 10px;
  box-shadow: 0 8px 24px rgba(0,0,0,.5);
  line-height: 1;
}
.cot-title { font-family: var(--sans); font-size: 11px; font-weight: 700; color: var(--gold); margin-bottom: 8px; }
.cot-row   { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; }
.cot-k     { color: var(--muted); }
.cot-v     { font-weight: 600; color: var(--text); }

/* Config panel — color pickers */
.cfg-color-row { display: flex; gap: 14px; flex-wrap: wrap; margin-bottom: 18px; }
.cfg-color-item { display: flex; flex-direction: column; gap: 6px; }
.cfg-color-item label { font-size: 9px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); }
.cfg-color-item input[type="color"] {
  width: 44px; height: 32px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  cursor: pointer;
  padding: 2px 3px;
  background: var(--bg3);
}

/* Config panel — EMA rows */
.cfg-ema-list  { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.cfg-ema-row   { display: flex; align-items: center; gap: 8px; background: var(--bg3); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 7px 12px; }
.cfg-ema-row label  { font-size: 9px; color: var(--muted); min-width: 36px; letter-spacing: .5px; text-transform: uppercase; }
.cfg-ema-row input[type="number"] { width: 60px; background: var(--bg); border: 1px solid var(--border); color: var(--text); font-family: var(--font); font-size: 11px; padding: 4px 8px; border-radius: 4px; text-align: center; }
.cfg-ema-row input[type="color"]  { width: 32px; height: 28px; border-radius: 4px; border: 1px solid var(--border); cursor: pointer; padding: 2px; background: var(--bg3); }
.cfg-ema-active { display: flex; align-items: center; gap: 5px; margin-left: auto; font-size: 9px; color: var(--muted); cursor: pointer; user-select: none; }
.cfg-ema-active input[type="checkbox"] { accent-color: var(--green); width: 13px; height: 13px; cursor: pointer; }
.cfg-ema-remove { background: none; border: none; color: var(--muted2); cursor: pointer; font-size: 14px; padding: 0 3px; line-height: 1; }
.cfg-ema-remove:hover { color: var(--red); }
```

- [ ] **Step 1.2: Verificar en browser**

Abrir `http://localhost:8080`, abrir DevTools Console — no debe haber errores CSS. Los estilos no rompen el layout existente porque todas las nuevas clases son aditivas.

- [ ] **Step 1.3: Commit**

```
git add "BTC PORTFOLIO/modules/dashboard/dashboard.css"
git commit -m "feat: dashboard CSS — chart-controls, ema-pill, cfg-btn, tooltip, cfg-color-row"
```

---

## Task 2: Config System + EMA + Tooltip en dashboard.js

**Files:**
- Modify: `modules/dashboard/dashboard.js`

Este task reemplaza y extiende dashboard.js. Hay 6 bloques de cambios quirúrgicos en orden.

### Contexto del archivo actual
- Línea 1-3: imports
- Línea 5-8: `let _app`, `const _charts`, `let _timeframe`, `let _lastMetrics`
- Línea 57-66: `function setChartTimeframe(tf)` — necesita actualización
- Línea 84-97: `export function init(app)` y `export function destroy()` — necesitan actualización
- Línea 178-196: bloque del gráfico en `render()` — necesita actualización (chart-controls + tooltip div)
- Línea 310-439: `async function renderChartPrice(m)` — necesita reemplazo completo
- Línea 441-443: window exports — necesita nuevas entradas

- [ ] **Step 2.1: Agregar config system + calcEMA + helpers DESPUÉS de `let _lastMetrics = null;` (línea 8)**

Insertar después de línea 8, antes de `// ── Aggregation helpers`:

```js
// ── Chart config ──────────────────────────────────────────────────────
const CHART_CONFIG_KEY = 'btc-chart-config';
const CHART_CFG_DEF = {
  timeframe: '1D',
  candleUp:   '#00e5a0',
  candleDown: '#ff4d6d',
  dotBuy:     '#38bdf8',
  dotSell:    '#fb923c',
  emas: [
    { period: 10,  color: '#22d3ee', active: true  },
    { period: 55,  color: '#fbbf24', active: true  },
    { period: 100, color: '#4ade80', active: false },
    { period: 200, color: '#a78bfa', active: true  },
  ],
};

function loadChartConfig() {
  try {
    const s = JSON.parse(localStorage.getItem(CHART_CONFIG_KEY));
    if (s) return { ...CHART_CFG_DEF, ...s, emas: s.emas || CHART_CFG_DEF.emas };
  } catch {}
  return { ...CHART_CFG_DEF, emas: [...CHART_CFG_DEF.emas] };
}

function saveChartConfig(cfg) {
  localStorage.setItem(CHART_CONFIG_KEY, JSON.stringify(cfg));
}

// ── EMA calculation ───────────────────────────────────────────────────
function calcEMA(ohlcvData, period) {
  if (period <= 0 || !ohlcvData.length) return [];
  const k = 2 / (period + 1);
  const result = [];
  let prev = null;
  ohlcvData.forEach(c => {
    const ema = prev === null ? c.close : c.close * k + prev * (1 - k);
    result.push({ time: c.time, value: ema });
    prev = ema;
  });
  return result;
}

// ── EMA pills HTML ────────────────────────────────────────────────────
function _renderEMAPills() {
  const cfg = loadChartConfig();
  return cfg.emas.map(e =>
    `<button class="ema-pill ${e.active ? 'active' : 'inactive'}"
       style="--ema-color:${e.color}"
       onclick="toggleEMA(${e.period})">
       <span class="ema-swatch"></span>EMA${e.period}
     </button>`
  ).join('');
}

// ── Rebuild chart (no full dashboard re-render) ───────────────────────
function _rebuildChart() {
  const pillsEl = document.getElementById('ema-pills');
  if (pillsEl) pillsEl.innerHTML = _renderEMAPills();
  if (_charts.ro)    { try { _charts.ro.disconnect(); }  catch {} delete _charts.ro; }
  if (_charts.price) { try { _charts.price.remove();  }  catch {} delete _charts.price; }
  Object.keys(_charts).forEach(k => {
    if (k.startsWith('ema_') || ['priceSeries','compraSeries','ventaSeries','_building'].includes(k))
      delete _charts[k];
  });
  if (_lastMetrics) renderChartPrice(_lastMetrics);
}

// ── Tooltip ───────────────────────────────────────────────────────────
function _showOpTooltip(tip, point, container, tipo, data) {
  let html;
  if (tipo === 'compra') {
    const l = data;
    const estado = l.estado === 'DISPONIBLE' ? '● DISP.' : l.estado === 'PARCIAL' ? '◑ PARC.' : '○ CERR.';
    html = `<div class="cot-title">📘 ${l.id} — Compra</div>
      <div class="cot-row"><span class="cot-k">Fecha</span><span class="cot-v">${d2s(l.fecha)}</span></div>
      <div class="cot-row"><span class="cot-k">Precio compra</span><span class="cot-v" style="color:var(--blue)">${fu(l.precioCompra)}</span></div>
      <div class="cot-row"><span class="cot-k">Inversión</span><span class="cot-v">${fu(l.inversion)}</span></div>
      <div class="cot-row"><span class="cot-k">BTC neto</span><span class="cot-v" style="color:var(--green)">${fbtc(l.btcNeto)}</span></div>
      <div class="cot-row"><span class="cot-k">BTC disp.</span><span class="cot-v" style="color:var(--green)">${fbtc(l.btcDisponible)}</span></div>
      <div class="cot-row"><span class="cot-k">Estado</span><span class="cot-v">${estado}</span></div>`;
  } else {
    const v = data;
    html = `<div class="cot-title">📕 ${v.id} — Venta</div>
      <div class="cot-row"><span class="cot-k">Fecha</span><span class="cot-v">${d2s(v.fecha)}</span></div>
      <div class="cot-row"><span class="cot-k">Precio venta</span><span class="cot-v" style="color:var(--red)">${fu(v.precioVenta)}</span></div>
      <div class="cot-row"><span class="cot-k">BTC vendido</span><span class="cot-v">${fbtc(v.btcVendido)}</span></div>
      <div class="cot-row"><span class="cot-k">Neto</span><span class="cot-v">${fu(v.neto)}</span></div>
      <div class="cot-row"><span class="cot-k">Ganancia</span><span class="cot-v" style="color:${v.ganancia>=0?'var(--green)':'var(--red)'}">${v.ganancia>=0?'+':''}${fu(v.ganancia)}</span></div>
      <div class="cot-row"><span class="cot-k">ROI</span><span class="cot-v" style="color:${v.roi>=0?'var(--green)':'var(--red)'}">${fpct(v.roi)}</span></div>`;
  }
  tip.innerHTML = html;
  const cw = container.clientWidth;
  const tw = 220;
  const left = (point.x + 12 + tw > cw) ? point.x - tw - 8 : point.x + 12;
  const top  = Math.max(4, Math.min(point.y - 60, container.clientHeight - 160));
  tip.style.left    = left + 'px';
  tip.style.top     = top + 'px';
  tip.style.display = 'block';
}
```

- [ ] **Step 2.2: Actualizar `setChartTimeframe` para guardar en config**

Reemplazar la función `setChartTimeframe` actual:
```js
function setChartTimeframe(tf) {
  _timeframe = tf;
  const cfg = loadChartConfig();
  cfg.timeframe = tf;
  saveChartConfig(cfg);
  _rebuildChart();
}
```

- [ ] **Step 2.3: Actualizar `init()` para cargar timeframe desde config**

Reemplazar `export function init(app)`:
```js
export function init(app) {
  _app = app;
  const cfg = loadChartConfig();
  _timeframe = cfg.timeframe || '1D';
  window.addEventListener('alertas:updated', renderAlertas);
}
```

- [ ] **Step 2.4: Actualizar `destroy()` para limpiar series EMA**

Reemplazar `export function destroy()`:
```js
export function destroy() {
  window.removeEventListener('alertas:updated', renderAlertas);
  if (_charts.ro)    { try { _charts.ro.disconnect(); } catch {} delete _charts.ro; }
  if (_charts.price) { try { _charts.price.remove();  } catch {} delete _charts.price; }
  Object.keys(_charts).forEach(k => {
    if (k.startsWith('ema_') || ['priceSeries','compraSeries','ventaSeries','_building'].includes(k))
      delete _charts[k];
  });
}
```

- [ ] **Step 2.5: Actualizar bloque del gráfico en `render()`**

Reemplazar el bloque del gráfico (el que empieza con `// 4. Gráfico BTC` y termina antes de `// 5. Tabla resumen lotes`):

```js
  // 4. Gráfico BTC
  html += `<div class="chart-card">
    <div class="chart-title">
      <span>📊 BTC/USDT — Historial + Operaciones</span>
      <div class="chart-controls">
        <div class="tf-selector">
          <button class="tf-btn ${_timeframe==='1D'?'active':''}" onclick="setChartTimeframe('1D')">1D</button>
          <button class="tf-btn ${_timeframe==='1W'?'active':''}" onclick="setChartTimeframe('1W')">1W</button>
          <button class="tf-btn ${_timeframe==='1M'?'active':''}" onclick="setChartTimeframe('1M')">1M</button>
        </div>
        <div class="ctrl-divider"></div>
        <div class="ema-pills" id="ema-pills">${_renderEMAPills()}</div>
        <div class="ctrl-divider"></div>
        <button class="cfg-btn" onclick="showTab('config',null)">⚙ Config</button>
      </div>
    </div>
    <div class="dash-chart-wrap" style="position:relative">
      <div id="chart-price-lw"></div>
      <div id="chart-op-tooltip" class="chart-op-tooltip" style="display:none"></div>
    </div>
  </div>`;
```

- [ ] **Step 2.6: Reemplazar `renderChartPrice()` completa**

Reemplazar desde `async function renderChartPrice(m) {` hasta el `}` de cierre de esa función con:

```js
async function renderChartPrice(m) {
  if (_charts._building) return;
  _charts._building = true;
  const container = document.getElementById('chart-price-lw');
  if (!container) { _charts._building = false; return; }

  const cfg = loadChartConfig();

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
    handleScroll: true, handleScale: true,
    width: container.clientWidth, height: 320,
  });

  // Velas con colores de config
  const series = chart.addCandlestickSeries({
    upColor:         cfg.candleUp,
    downColor:       cfg.candleDown,
    borderUpColor:   cfg.candleUp,
    borderDownColor: cfg.candleDown,
    wickUpColor:     cfg.candleUp,
    wickDownColor:   cfg.candleDown,
    priceFormat: { type: 'price', precision: 0, minMove: 1 },
  });
  series.setData(data);

  // EMAs activas
  cfg.emas.filter(e => e.active).forEach(e => {
    const emaData = calcEMA(data, e.period);
    if (!emaData.length) return;
    const emaSeries = chart.addLineSeries({
      color: e.color, lineWidth: 1,
      lastValueVisible: false, priceLineVisible: false,
      crosshairMarkerVisible: false,
    });
    emaSeries.setData(emaData);
    _charts[`ema_${e.period}`] = emaSeries;
  });

  // Dots de compras en precio exacto
  const compraData = (m.lotesActivos || [])
    .filter(l => l.fecha && l.precioCompra)
    .map(l => ({ time: opDateToBar(l.fecha, _timeframe), value: l.precioCompra }))
    .sort((a, b) => a.time < b.time ? -1 : 1);

  if (compraData.length) {
    const cs = chart.addLineSeries({
      color: cfg.dotBuy, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 5,
      lastValueVisible: false, priceLineVisible: false,
      crosshairMarkerVisible: true, crosshairMarkerRadius: 7,
      crosshairMarkerBorderColor: cfg.dotBuy, crosshairMarkerBackgroundColor: cfg.dotBuy,
    });
    cs.setData(compraData);
    _charts.compraSeries = cs;
  }

  // Dots de ventas en precio exacto
  const ventaData = (m.ventasActivas || [])
    .filter(v => v.fecha && v.precioVenta)
    .map(v => ({ time: opDateToBar(v.fecha, _timeframe), value: v.precioVenta }))
    .sort((a, b) => a.time < b.time ? -1 : 1);

  if (ventaData.length) {
    const vs = chart.addLineSeries({
      color: cfg.dotSell, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 5,
      lastValueVisible: false, priceLineVisible: false,
      crosshairMarkerVisible: true, crosshairMarkerRadius: 7,
      crosshairMarkerBorderColor: cfg.dotSell, crosshairMarkerBackgroundColor: cfg.dotSell,
    });
    vs.setData(ventaData);
    _charts.ventaSeries = vs;
  }

  // Líneas BE + PPP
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

  // Tooltip al hover sobre dots
  const tip = document.getElementById('chart-op-tooltip');
  if (tip) {
    chart.subscribeCrosshairMove(param => {
      if (!param.time || !param.point) { tip.style.display = 'none'; return; }
      const barTime = String(param.time);
      const compraVal = _charts.compraSeries ? param.seriesData.get(_charts.compraSeries) : undefined;
      const ventaVal  = _charts.ventaSeries  ? param.seriesData.get(_charts.ventaSeries)  : undefined;
      if (compraVal !== undefined && compraVal !== null) {
        const lote = (m.lotesActivos || []).find(l => opDateToBar(l.fecha, _timeframe) === barTime);
        if (lote) { _showOpTooltip(tip, param.point, container, 'compra', lote); return; }
      }
      if (ventaVal !== undefined && ventaVal !== null) {
        const venta = (m.ventasActivas || []).find(v => opDateToBar(v.fecha, _timeframe) === barTime);
        if (venta) { _showOpTooltip(tip, param.point, container, 'venta', venta); return; }
      }
      tip.style.display = 'none';
    });
  }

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
```

- [ ] **Step 2.7: Agregar window globals nuevos al final del archivo**

Reemplazar el bloque final de window exports:
```js
window.agregarAlerta     = agregarAlerta;
window.borrarAlerta      = borrarAlerta;
window.setChartTimeframe = setChartTimeframe;
window.toggleEMA         = toggleEMA;
window.saveChartColor    = saveChartColor;
window.addEMA            = addEMA;
window.removeEMA         = removeEMA;
window.updateEMAPeriod   = updateEMAPeriod;
window.updateEMAColor    = updateEMAColor;
window.renderEMAConfig   = renderEMAConfig;
```

**NOTA:** `toggleEMA`, `saveChartColor`, `addEMA`, `removeEMA`, `updateEMAPeriod`, `updateEMAColor`, `renderEMAConfig` se definen en Task 3. El orden de declaración no importa porque son `function` declarations (hoisted).

- [ ] **Step 2.8: Verificar en browser**

Abrir `http://localhost:8080`. Dashboard debe mostrar:
- Botones EMA10/EMA55/EMA100/EMA200 junto a 1D/1W/1M (EMA100 opaco porque inactive)
- Botón "⚙ Config" que navega a Config tab
- Velas japonesas con colores por defecto (verde/rojo)
- EMAs superpuestas (EMA10 cyan, EMA55 amarillo, EMA200 violeta)
- Al hacer hover sobre un dot verde/rojo → tooltip aparece con datos del lote/venta

- [ ] **Step 2.9: Commit**

```
git add "BTC PORTFOLIO/modules/dashboard/dashboard.js"
git commit -m "feat: chart config system, calcEMA, _rebuildChart, tooltip, EMA pills en header"
```

---

## Task 3: Config Panel + Window Globals en dashboard.js + index.html

**Files:**
- Modify: `modules/dashboard/dashboard.js` (agregar funciones de config)
- Modify: `index.html` (sección Configuración del Gráfico en #tab-config)

### 3.1 — Funciones de config en dashboard.js

- [ ] **Step 3.1: Agregar funciones de config ANTES del bloque `window.agregarAlerta`**

Insertar las siguientes funciones antes de la línea `window.agregarAlerta = agregarAlerta;`:

```js
// ── Chart config functions ────────────────────────────────────────────
function renderEMAConfig() {
  const cfg = loadChartConfig();
  // Set color picker values
  const cu = document.getElementById('cfg-candle-up');   if (cu) cu.value = cfg.candleUp;
  const cd = document.getElementById('cfg-candle-down'); if (cd) cd.value = cfg.candleDown;
  const db = document.getElementById('cfg-dot-buy');     if (db) db.value = cfg.dotBuy;
  const ds = document.getElementById('cfg-dot-sell');    if (ds) ds.value = cfg.dotSell;
  // Rebuild EMA list
  const el = document.getElementById('cfg-ema-list');
  if (!el) return;
  el.innerHTML = cfg.emas.map((e, i) => `
    <div class="cfg-ema-row">
      <label>Período</label>
      <input type="number" value="${e.period}" min="1" max="500"
        onchange="updateEMAPeriod(${e.period}, parseInt(this.value))"
        onblur="if(!this.value||this.value<1)this.value=${e.period}">
      <input type="color" value="${e.color}"
        oninput="updateEMAColor(${e.period}, this.value)">
      <label class="cfg-ema-active">
        <input type="checkbox" ${e.active ? 'checked' : ''}
          onchange="toggleEMA(${e.period})">
        activa
      </label>
      <button class="cfg-ema-remove" onclick="removeEMA(${e.period})">×</button>
    </div>`).join('');
}

function saveChartColor(key, value) {
  const cfg = loadChartConfig();
  cfg[key] = value;
  saveChartConfig(cfg);
  _rebuildChart();
}

function addEMA() {
  const cfg = loadChartConfig();
  const used = new Set(cfg.emas.map(e => e.period));
  // Find first unused common period
  const candidates = [10, 20, 21, 50, 55, 100, 150, 200, 300];
  const colors = ['#f472b6','#34d399','#fb923c','#60a5fa','#a3e635','#e879f9'];
  let period = 21;
  for (const c of candidates) { if (!used.has(c)) { period = c; break; } }
  const color = colors[cfg.emas.length % colors.length];
  cfg.emas.push({ period, color, active: true });
  saveChartConfig(cfg);
  renderEMAConfig();
  _rebuildChart();
}

function removeEMA(period) {
  const cfg = loadChartConfig();
  cfg.emas = cfg.emas.filter(e => e.period !== period);
  saveChartConfig(cfg);
  renderEMAConfig();
  _rebuildChart();
}

function updateEMAPeriod(oldPeriod, newPeriod) {
  if (!newPeriod || newPeriod < 1 || newPeriod > 500) return;
  const cfg = loadChartConfig();
  const ema = cfg.emas.find(e => e.period === oldPeriod);
  if (!ema) return;
  // Avoid duplicates
  if (cfg.emas.some(e => e.period === newPeriod && e.period !== oldPeriod)) return;
  ema.period = newPeriod;
  saveChartConfig(cfg);
  renderEMAConfig();
  _rebuildChart();
}

function updateEMAColor(period, color) {
  const cfg = loadChartConfig();
  const ema = cfg.emas.find(e => e.period === period);
  if (!ema) return;
  ema.color = color;
  saveChartConfig(cfg);
  _rebuildChart();
}

function toggleEMA(period) {
  const cfg = loadChartConfig();
  const ema = cfg.emas.find(e => e.period === period);
  if (!ema) return;
  ema.active = !ema.active;
  saveChartConfig(cfg);
  renderEMAConfig();
  _rebuildChart();
}
```

### 3.2 — Config panel en index.html

- [ ] **Step 3.2: Agregar sección "Configuración del Gráfico" en #tab-config**

En `index.html`, dentro de `#tab-config`, localizar la línea:
```html
  <!-- ── ZONA DE PELIGRO ── -->
```

Insertar ANTES de ese comentario:

```html
  <!-- ── CONFIG GRÁFICO ── -->
  <div class="sec-head"><span>📊 Configuración del Gráfico</span></div>
  <div class="gh-card">
    <p style="color:var(--muted);font-size:11px;margin-bottom:16px;line-height:1.8">
      Colores de velas, dots de operaciones y EMAs. Los cambios se aplican inmediatamente y se guardan de forma automática.
    </p>
    <div style="font-size:9px;text-transform:uppercase;letter-spacing:1px;color:var(--muted);margin-bottom:10px">Colores de velas y dots</div>
    <div class="cfg-color-row">
      <div class="cfg-color-item">
        <label>Vela alcista ↑</label>
        <input type="color" id="cfg-candle-up" value="#00e5a0" oninput="saveChartColor('candleUp',this.value)">
      </div>
      <div class="cfg-color-item">
        <label>Vela bajista ↓</label>
        <input type="color" id="cfg-candle-down" value="#ff4d6d" oninput="saveChartColor('candleDown',this.value)">
      </div>
      <div class="cfg-color-item">
        <label>Dot compra ●</label>
        <input type="color" id="cfg-dot-buy" value="#38bdf8" oninput="saveChartColor('dotBuy',this.value)">
      </div>
      <div class="cfg-color-item">
        <label>Dot venta ●</label>
        <input type="color" id="cfg-dot-sell" value="#fb923c" oninput="saveChartColor('dotSell',this.value)">
      </div>
    </div>
    <div style="height:1px;background:var(--border);margin:14px 0"></div>
    <div style="font-size:9px;text-transform:uppercase;letter-spacing:1px;color:var(--muted);margin-bottom:10px">EMAs configuradas</div>
    <div class="cfg-ema-list" id="cfg-ema-list"></div>
    <button class="btn btn-blue" onclick="addEMA()" style="font-size:10px;padding:6px 14px">+ Agregar EMA</button>
  </div>

```

- [ ] **Step 3.3: Llamar renderEMAConfig() cuando se abre Config tab**

En `modules/datos/datos.js`, localizar la función `render()` (o donde sea que se ejecute al abrir el tab). Buscar el export `render` y al inicio de la función agregar:

```js
  if (typeof window.renderEMAConfig === 'function') window.renderEMAConfig();
```

Si `datos.js` tiene estructura `export function render() { ... }`, la primera línea del cuerpo debe quedar:
```js
export function render() {
  if (typeof window.renderEMAConfig === 'function') window.renderEMAConfig();
  // ... resto del código existente
```

- [ ] **Step 3.4: Verificar en browser**

Ir al tab "⚙ Config". Debe verse la sección "Configuración del Gráfico" con:
- 4 color pickers (vela up/down, dot buy/sell) con sus colores por defecto
- Lista de 4 EMAs con período editable, color picker, checkbox, botón ×
- Botón "+ Agregar EMA"

Pruebas funcionales:
1. Cambiar color de "Vela alcista" → Dashboard se actualiza con el nuevo color inmediatamente
2. Desactivar EMA200 (desmarcar checkbox) → EMA200 desaparece del gráfico, pill queda opaca
3. Cambiar período de EMA10 a 21 → pill cambia a "EMA21", línea se recalcula
4. Click "× " en una EMA → desaparece de lista y del gráfico
5. Click "+ Agregar EMA" → nueva fila aparece con período y color por defecto
6. Recargar página → todas las configuraciones persisten

- [ ] **Step 3.5: Commit**

```
git add "BTC PORTFOLIO/modules/dashboard/dashboard.js" "BTC PORTFOLIO/index.html" "BTC PORTFOLIO/modules/datos/datos.js"
git commit -m "feat: chart config panel — color pickers, EMA list editable, config persistente localStorage"
```

---

## Self-Review

**Spec coverage:**
- ✅ EMA configurable (período + color): Steps 2.1 (calcEMA, config) + 2.6 (rendering) + 3.1 (CRUD)
- ✅ Color pickers velas y dots: Step 3.1 (saveChartColor) + 3.2 (HTML)
- ✅ Toggle EMA on/off: Step 3.1 (toggleEMA) + _renderEMAPills en 2.1
- ✅ Pills en header del chart: Step 2.5 (HTML) + _renderEMAPills en 2.1
- ✅ Tooltip hover dots: Step 2.6 (subscribeCrosshairMove + _showOpTooltip)
- ✅ Config persistente localStorage: Step 2.1 (loadChartConfig/saveChartConfig)
- ✅ Timeframe se guarda en config: Step 2.2
- ✅ Config se carga al arrancar: Step 2.3 (init) + 3.3 (datos.js render)
- ✅ Botón ⚙ Config navega a tab: Step 2.5 (onclick showTab)

**Type consistency:**
- `loadChartConfig()` retorna `{ timeframe, candleUp, candleDown, dotBuy, dotSell, emas[] }` — usado en 2.6, 3.1 ✅
- `cfg.emas[i]` tiene `{ period: number, color: string, active: boolean }` — consistente en calcEMA, renderEMAConfig, toggleEMA, removeEMA ✅
- `_rebuildChart()` definida en 2.1, llamada en 2.2 (setChartTimeframe) y 3.1 (todas las mutaciones) ✅
- `_renderEMAPills()` definida en 2.1, llamada en 2.5 (render HTML) y _rebuildChart ✅
- `_showOpTooltip(tip, point, container, tipo, data)` definida en 2.1, llamada en 2.6 ✅
- `window.renderEMAConfig` exportado en 2.7, llamado en 3.3 con guard `typeof === 'function'` ✅
