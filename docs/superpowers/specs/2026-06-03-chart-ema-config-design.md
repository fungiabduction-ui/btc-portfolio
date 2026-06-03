# Chart — EMA Configurable + Color Picker + Tooltip + Config Persistente
**Fecha:** 2026-06-03  
**Estado:** Aprobado para implementación

---

## Contexto

El gráfico BTC usa `addCandlestickSeries` de Lightweight Charts v4. Los dots de compras/ventas son `addLineSeries` con `pointMarkersVisible: true`. Los colores actuales (verde/rojo velas, verde/rojo dots) generan confusión visual. Se necesita:

1. **EMA configurable**: período libre + color picker libre, toggle on/off por EMA
2. **Color pickers para velas y dots** via `<input type="color">`
3. **Tooltip** al hacer hover sobre un dot de operación
4. **Config persistente** en `localStorage['btc-chart-config']`

**Archivos NO tocados:** `engine.js`, `store.js`, todos los módulos excepto `dashboard.js`, `dashboard.css`, y la sección de Config en `index.html`.

---

## Schema de configuración

`localStorage['btc-chart-config']` — JSON:

```json
{
  "timeframe": "1D",
  "candleUp":   "#00e5a0",
  "candleDown": "#ff4d6d",
  "dotBuy":     "#38bdf8",
  "dotSell":    "#fb923c",
  "emas": [
    { "period": 10,  "color": "#22d3ee", "active": true  },
    { "period": 55,  "color": "#fbbf24", "active": true  },
    { "period": 100, "color": "#4ade80", "active": false },
    { "period": 200, "color": "#a78bfa", "active": true  }
  ]
}
```

**Defaults** (cuando no existe la key): los valores del JSON de arriba.

Funciones en `dashboard.js`:
```js
function loadChartConfig()  // lee localStorage, aplica defaults
function saveChartConfig()  // escribe localStorage
```

---

## Módulo 1 — EMA (dashboard.js)

### Cálculo

EMA se calcula sobre los precios de cierre (`close`) del array de datos ya agregado según timeframe (1D/1W/1M). Fórmula estándar:

```
k = 2 / (period + 1)
ema[i] = close[i] * k + ema[i-1] * (1 - k)
```

Seed: `ema[0] = close[0]` (primer punto).

La función retorna `[{ time, value }]` — mismo formato que `addLineSeries`.

```js
function calcEMA(ohlcvData, period) {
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
```

### Renderizado

Por cada EMA activa en config:
```js
const emaSeries = chart.addLineSeries({
  color: ema.color,
  lineWidth: 1,
  lineVisible: true,
  lastValueVisible: false,
  priceLineVisible: false,
  crosshairMarkerVisible: false,
});
emaSeries.setData(calcEMA(data, ema.period));
_charts[`ema_${ema.period}`] = emaSeries;
```

Cleanup en `destroy()`: iterar `Object.keys(_charts)` y eliminar los que empiezan con `ema_`.

### Toggle en header del chart

Cada EMA activa/inactiva en config genera un pill en el HTML del chart:
```html
<button class="ema-pill ${active?'active':'inactive'}" 
        style="--ema-color: ${color}"
        onclick="toggleEMA(${period})">
  <span class="ema-swatch"></span> EMA${period}
</button>
```

`window.toggleEMA(period)` — busca la EMA en config, invierte `active`, guarda config, llama `_rebuildChart()`.

`_rebuildChart()` — NO hace full re-render del dashboard. Solo:
1. Actualiza el HTML del `#ema-pills` container (DOM update directo)
2. Destruye el chart instance actual (`_charts.price.remove()`, desconecta ResizeObserver, borra series EMA del `_charts` object)
3. Llama `renderChartPrice(_lastMetrics)`

```js
function _rebuildChart() {
  const pillsEl = document.getElementById('ema-pills');
  if (pillsEl) pillsEl.innerHTML = _renderEMAPills();
  if (_charts.ro)    { try { _charts.ro.disconnect(); } catch {} delete _charts.ro; }
  if (_charts.price) { try { _charts.price.remove();  } catch {} delete _charts.price; }
  Object.keys(_charts).forEach(k => {
    if (k.startsWith('ema_') || ['priceSeries','compraSeries','ventaSeries','_building'].includes(k))
      delete _charts[k];
  });
  if (_lastMetrics) renderChartPrice(_lastMetrics);
}
```

CSS `.ema-pill` usa `--ema-color` para border, background tint y texto.

---

## Módulo 2 — Color pickers (index.html + dashboard.js)

### En el render del chart (HTML generado por dashboard.js)

El bloque del chart incluye los pills de EMA + botón Config:
```html
<div class="chart-controls">
  <div class="tf-selector">...</div>
  <div class="ctrl-divider"></div>
  <div class="ema-pills" id="ema-pills"><!-- generado dinámicamente --></div>
  <div class="ctrl-divider"></div>
  <button class="cfg-btn" onclick="showTab('config',null)">⚙ Config</button>
</div>
```

### En Config tab (index.html — sección nueva dentro de #tab-config)

Nueva sección antes de la Zona de Peligro:

```html
<div class="sec-head"><span>📊 Configuración del Gráfico</span></div>
<div class="gh-card" id="chart-config-panel">
  <!-- Candle colors -->
  <div class="cfg-color-row">
    <div class="cfg-color-item">
      <label>Vela alcista</label>
      <input type="color" id="cfg-candle-up"   oninput="saveChartColor('candleUp',this.value)">
    </div>
    <div class="cfg-color-item">
      <label>Vela bajista</label>
      <input type="color" id="cfg-candle-down" oninput="saveChartColor('candleDown',this.value)">
    </div>
    <div class="cfg-color-item">
      <label>Dot compra</label>
      <input type="color" id="cfg-dot-buy"     oninput="saveChartColor('dotBuy',this.value)">
    </div>
    <div class="cfg-color-item">
      <label>Dot venta</label>
      <input type="color" id="cfg-dot-sell"    oninput="saveChartColor('dotSell',this.value)">
    </div>
  </div>
  <!-- EMA list -->
  <div id="cfg-ema-list"></div>
  <button class="btn btn-blue" onclick="addEMA()">+ Agregar EMA</button>
</div>
```

`id="cfg-ema-list"` es renderizado dinámicamente por `renderEMAConfig()` (llamado cuando se abre el tab Config).

### Funciones window-exposed

```js
window.saveChartColor    // (key, value) → actualiza config + re-renderiza chart
window.addEMA            // () → agrega EMA con defaults, re-renderiza lista y chart
window.removeEMA         // (period) → elimina de config, re-renderiza
window.updateEMAPeriod   // (oldPeriod, newPeriod) → valida int > 0, actualiza config
window.updateEMAColor    // (period, color) → actualiza color en config
window.toggleEMA         // (period) → activa/desactiva EMA
```

Cada función llama `saveChartConfig()` y luego `_rebuildChart()`.

`_rebuildChart()` — destruye el chart actual y llama `renderChartPrice(_lastMetrics)` sin full re-render del dashboard.

### CSS nuevo (dashboard.css)

```css
.chart-controls   { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.ctrl-divider     { width:1px; height:18px; background:var(--border2); }
.ema-pill {
  display:flex; align-items:center; gap:4px;
  padding:3px 8px; border-radius:4px; font-size:9px; font-weight:700;
  cursor:pointer; border:1px solid; transition:all .15s; letter-spacing:.3px;
  /* --ema-color se setea inline en el HTML */
  border-color: var(--ema-color, #6b8fa8);
  color: var(--ema-color, #6b8fa8);
  background: transparent;
}
.ema-pill.active  { background: rgba(0,0,0,0); /* tint via JS o inline style */ }
.ema-pill.inactive{ opacity:.3; filter:grayscale(.7); }
.ema-swatch       { width:14px; height:2px; background:var(--ema-color,#6b8fa8); border-radius:1px; }
.cfg-btn          { background:var(--bg3); border:1px solid var(--border); color:var(--muted); font-family:var(--font); font-size:10px; padding:3px 8px; border-radius:4px; cursor:pointer; }

/* Config panel */
.cfg-color-row    { display:flex; gap:16px; flex-wrap:wrap; margin-bottom:16px; }
.cfg-color-item   { display:flex; flex-direction:column; gap:6px; }
.cfg-color-item label { font-size:9px; text-transform:uppercase; letter-spacing:1px; color:var(--muted); }
.cfg-color-swatch { width:36px; height:36px; border-radius:var(--radius-sm); cursor:pointer; border:1px solid var(--border); }
.cfg-ema-row      { display:flex; align-items:center; gap:8px; ... }
```

`input[type="color"]` nativo del browser — oculto detrás de un swatch div que hace `click()` en el input al ser clickeado.

---

## Módulo 3 — Tooltip en dots (dashboard.js)

### Comportamiento

Al hacer hover sobre un dot (compra o venta), aparece un overlay absolutamente posicionado sobre el chart con los datos del lote/venta.

LW Charts expone `chart.subscribeCrosshairMove(handler)` que recibe `{ time, point, seriesData }`. Se usa para detectar proximidad a los dots.

### Implementación

```js
chart.subscribeCrosshairMove(param => {
  const tip = document.getElementById('chart-op-tooltip');
  if (!tip) return;

  if (!param.time || !param.point) { tip.style.display = 'none'; return; }

  // Buscar si el cursor está sobre un dot de compra o venta
  const compraVal = param.seriesData.get(_charts.compraSeries);
  const ventaVal  = param.seriesData.get(_charts.ventaSeries);

  if (compraVal !== undefined) {
    const lote = m.lotesActivos.find(l => opDateToBar(l.fecha, _timeframe) === param.time);
    if (lote) { _showOpTooltip(tip, param.point, 'compra', lote); return; }
  }
  if (ventaVal !== undefined) {
    const venta = m.ventasActivas.find(v => opDateToBar(v.fecha, _timeframe) === param.time);
    if (venta) { _showOpTooltip(tip, param.point, 'venta', venta); return; }
  }
  tip.style.display = 'none';
});
```

`_showOpTooltip(tip, point, tipo, data)` — posiciona y rellena el tooltip:

**Para compra:**
```
BL-005 — Compra
Fecha:        1/5/2024
Precio compra: $57.500
Inversión:    $25.999,80
BTC neto:     0.45201218 ₿
BTC disp.:    0.10798663 ₿
Estado:       ◑ PARCIAL
```

**Para venta:**
```
V-003 — Venta
Fecha:        15/6/2024
Precio venta: $67.000
BTC vendido:  0.24729343 ₿
Neto:         $16.568,66
Ganancia:     +$1.224,10
ROI:          +7.97%
```

El tooltip tiene `pointer-events: none` y se posiciona evitando salirse del contenedor.

### HTML del tooltip (en render() del dashboard)

```js
html += `<div class="dash-chart-wrap">
  <div id="chart-price-lw"></div>
  <div id="chart-op-tooltip" class="chart-op-tooltip" style="display:none"></div>
</div>`;
```

### CSS

```css
.chart-op-tooltip {
  position: absolute;
  background: var(--card);
  border: 1px solid var(--gold);
  border-radius: var(--radius-sm);
  padding: 10px 14px;
  pointer-events: none;
  z-index: 100;
  min-width: 200px;
  font-size: 10px;
  box-shadow: 0 8px 24px rgba(0,0,0,.4);
}
```

---

## Orden de implementación

```
1. loadChartConfig / saveChartConfig + defaults
2. Aplicar config a colores de velas y dots en renderChartPrice()
3. calcEMA() + renderizado de series EMA
4. Pills EMA en header del chart + window.toggleEMA
5. Config panel en index.html (color pickers + EMA list)
6. window.saveChartColor, addEMA, removeEMA, updateEMAPeriod, updateEMAColor
7. Tooltip subscribeCrosshairMove
8. CSS dashboard.css (chart-controls, ema-pill, cfg-color, tooltip)
```

---

## Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `modules/dashboard/dashboard.js` | loadChartConfig, saveChartConfig, calcEMA, renderChartPrice actualizado, tooltip, window globals |
| `modules/dashboard/dashboard.css` | chart-controls, ema-pill, cfg-color-row, chart-op-tooltip |
| `index.html` | Nueva sección "Configuración del Gráfico" en #tab-config |

**NO tocar:** `core/`, `modules/lotes/`, `modules/operaciones/`, `modules/ventas/`, `modules/retiros/`, `modules/analisis/`, `modules/onchain/`
