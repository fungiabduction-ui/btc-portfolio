# BTC Portfolio — UI Redesign: 4 Módulos
**Fecha:** 2026-06-03  
**Estado:** Aprobado para implementación  
**Alcance:** Estética y UX — sin cambios al motor (`engine.js`, `store.js`, `calcular()`)

---

## Contexto

El sistema funciona correctamente pero tiene 4 áreas de UX degradada identificadas por el usuario:

1. **Lotes de compra** — tabla se corta horizontalmente, sin sticky, sin jerarquía por estado
2. **Dashboard** — datos duplicados, sin jerarquía visual, gráfico al fondo
3. **Operaciones** — 3 formularios apilados sin separación visual, controles de % incómodos
4. **Gráfico BTC** — datos hardcodeados (PH estático), dots en slots de mes no en fecha exacta, Chart.js sin look TradingView

**Invariante global:** `engine.js`, `store.js`, `calcular()`, `calcFIFO()`, todos los IDs de inputs en `operaciones` (`c-inv`, `v-btc`, etc.) y todos los `window.xxx` expuestos por `operaciones.js` **NO se modifican**.

---

## Módulo 1 — Lotes de Compra (lotes.css + lotes.js)

### Problema
`table { min-width: 900px }` sin sticky columns hace que en pantallas <1200px las columnas se corten y no haya forma de ver ID + Fecha + datos al mismo tiempo.

### Solución

**Summary bar** (sobre la tabla, renderizada por `lotes.js`):
- 3 KPIs horizontales: BTC disponible total · Valor hoy · PNL latente %
- Mismos datos que ya existen en `getMetrics()` — solo presentación

**Tabla mejorada:**
- Primera columna (ID + Fecha) sticky: `position: sticky; left: 0; z-index: 2; background: var(--card)`
- Fondo de fila por estado:
  - `DISPONIBLE` → fondo verde muy sutil `rgba(0,229,160,.03)` + left border 2px verde
  - `PARCIAL` → fondo amarillo muy sutil `rgba(245,166,35,.03)` + left border 2px gold
  - `CERRADO` → sin cambio (ya tiene `opacity:.2` via `.descontado`)
- Columna Antigüedad: badge con días en lugar de texto plano (`<N>d` → badge con color por rango: <90d azul, 90-365d gold, >365d verde)
- `overflow-x: auto` en `.table-wrap` con scroll suave (ya existe — solo asegurar que sticky funcione)

**Archivos:** `modules/lotes/lotes.css`, `modules/lotes/lotes.js`

---

## Módulo 2 — Dashboard (dashboard.js + dashboard.css)

### Problema
- "Posición & Liquidez" aparece 2 veces (en `dash-section` y en `math-grid` al final)
- Las `math-cards` del final duplican info visible arriba
- Hero con solo 2 números muy grandes — luego grilla flat de 9 cards idénticas
- Gráfico queda abajo del fold

### Solución

**Nueva estructura de `render()`** (solo reordenamiento + eliminación de duplicados):

```
1. Hero section          ← 4 KPIs: Portafolio | BTC Disp | PNL Realizado | USDT Libre
2. On-Chain section      ← igual que hoy (condicional, si hay datos)
3. Gráfico BTC           ← SUBIR: ahora es sección #3, no la última
4. Métricas del portafolio ← grilla con tamaños jerárquicos (ver abajo)
5. Resumen lotes         ← tabla igual que hoy
6. Resumen ventas        ← tabla igual que hoy
```

**ELIMINAR:**
- La sección "Posición & Liquidez" (`dash-section` con math-rows) — es duplicado de las métricas
- Las `math-grid` + `math-card` al final — mismo dato, tercera vez

**Hero 4 KPIs** (en lugar de 2):
```
┌─────────────────┬──────────────────┬──────────────────┬──────────────────┐
│  PORTAFOLIO     │  BTC DISPONIBLE  │  PNL REALIZADO   │  USDT LIBRE      │
│  $449.874       │  2.2536 ₿        │  $224.310        │  $301.854        │
│  BTC + USDT     │  ≈ $148.019      │  ganancias       │  líquido         │
└─────────────────┴──────────────────┴──────────────────┴──────────────────┘
```

**Grilla métricas jerárquica** — 3 niveles de tamaño:
- Grande (span 2): Breakeven, PPP Global
- Normal: PNL Latente, BTC Operado
- Pequeño: Fees totales, Dinero extraído

**Archivos:** `modules/dashboard/dashboard.js`, `modules/dashboard/dashboard.css`

---

## Módulo 3 — Operaciones (index.html + operaciones.css)

### Problema
Los 3 formularios (Compra / Venta / Retiro) son `sec-head` + `form-grid` sin contenedor card. Los botones % están inline dentro del grupo del input. El toggle FIFO/Manual es un `<label>` de radio sin estilo prominente.

### Solución

**Cada formulario en su propia card** con header coloreado:
```html
<div class="op-card op-card--compra">
  <div class="op-card-header">
    <span class="op-card-icon">📥</span>
    <span class="op-card-title">Registrar Compra</span>
  </div>
  <div class="op-card-body">
    <!-- form-grid existente, IDs sin cambiar -->
  </div>
</div>
```
- Compra: border-top gold
- Venta: border-top blue  
- Retiro: border-top red

**Botones % como fila separada** (fuera del input, debajo del campo):
```html
<div class="pct-row">
  <button class="pct-btn" onclick="usarPctC(0.25)">25%</button>
  ...
</div>
```
Estilo: botones pequeños con gap, sin `flex:1`, sin estar dentro del `form-group`.

**Toggle FIFO/Manual** como segmented control:
```html
<div class="modo-switch">
  <label class="modo-switch-opt active" ...>⚡ FIFO</label>
  <label class="modo-switch-opt" ...>📌 Manual</label>
</div>
```
CSS: fondo `var(--bg3)`, opción activa con `background: var(--gold)`, `color: #000`.

**Preview box** más prominente: padding mayor, mostrar siempre en `table` para los datos clave (fee, neto, ganancia) — ya calculados por `prevC()`/`prevV()`.

**IDs de inputs preservados 100%:** `c-fecha`, `c-inv`, `c-pc`, `c-fee`, `c-exch`, `c-ord`, `v-fecha`, `v-btc`, `v-pv`, `v-fee`, `v-nota`, `v-lote`, `r-venta`, `r-fecha`, `r-monto`, `r-nota`.

**window globals preservados 100%:** `prevC`, `prevV`, `prevR`, `regCompra`, `regVenta`, `regRetiro`, `usarPctC`, `usarPctV`, `usarPctR`, `usarPrecioActual`, `limpiarFormC`, `limpiarFormV`, `limpiarFormR`, `onModoVentaChange`.

**Archivos:** `index.html` (solo sección `#tab-operaciones`), `modules/operaciones/operaciones.css`

---

## Módulo 4 — Gráfico BTC (dashboard.js + api-precio.js + index.html CDN)

### Problema
- `PH` array hardcodeado con precios mensuales hasta Mar 2026
- `fIdx()` mapea fecha → slot de mes, no día exacto → dots imprecisos
- Chart.js no tiene el look de TradingView
- Sin breakeven line visible en el gráfico
- Sin datos históricos reales

### Solución

**Librería:** agregar [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) v4.x via CDN en `index.html`, **después** del script de Chart.js (que se mantiene porque `analisis.js` lo usa).
```html
<script src="https://unpkg.com/lightweight-charts@4.2.0/dist/lightweight-charts.standalone.production.js"></script>
```
Chart.js **no se elimina** — conviven en la página. Lightweight Charts es adicional, no reemplazo global. En `dashboard.js`, `renderChartPrice()` deja de usar Chart.js y pasa a usar `LightweightCharts`.

**Datos históricos:** función `fetchBtcHistory()` en `api-precio.js`:
- Endpoint: `https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=365&interval=daily`
- Retorna `prices: [[timestamp, price], ...]`
- Cache en localStorage key `btc-history-v1` con TTL 1 hora (`{ data: [...], fetchedAt: timestamp }`)
- Si el fetch falla, usa últimos datos cacheados (graceful degradation)
- Formato de salida para Lightweight Charts: `[{ time: 'YYYY-MM-DD', value: number }]`

**Markers de operaciones:**
- Compras: marker verde `↑` en la fecha exacta del lote (`l.fecha`)
- Ventas: marker rojo `↓` en la fecha exacta de la venta (`v.fecha`)
- Si hay múltiples operaciones en el mismo día: solo un marker (el primero encontrado — edge case raro)
- Formato: `{ time: 'YYYY-MM-DD', position: 'belowBar'|'aboveBar', color, shape: 'arrowUp'|'arrowDown', text: 'BL-001' }`

**Price lines (horizontales):**
- Breakeven: línea `--gold` punteada con label "BE"
- PPP: línea `--blue` punteada con label "PPP"
- Se actualizan al recibir nuevo precio vía `_app.onDataChanged()`

**Update en tiempo real:**
- El chart instance se guarda en `_charts.price`
- Al recibir nuevo precio de `api-precio.js`, llama `series.update({ time: today, value: newPrice })`
- No re-fetch de histórico en cada tick — solo update del último punto

**Canvas container:**
```html
<div id="chart-price-lw" style="height:320px;"></div>
```
El `<canvas id="chart-price">` existente se reemplaza por este div.

**Tooltip:** el tooltip nativo de Lightweight Charts (crosshair) es suficiente para precio. Para los markers de operaciones, se agrega un listener `chart.subscribeCrosshairMove` que muestra un overlay custom con los datos del lote/venta al pasar por encima de un marker.

**Archivos:** `modules/dashboard/dashboard.js` (reemplazar `renderChartPrice()`), `core/api-precio.js` (agregar `fetchBtcHistory()`), `index.html` (CDN script), `modules/dashboard/dashboard.css` (container del chart)

---

## Orden de implementación

```
Paso 1: lotes.css + lotes.js          ← zero riesgo, solo CSS + render tweak
Paso 2: dashboard.js + dashboard.css  ← solo reordenamiento HTML, sin nuevas APIs
Paso 3: index.html + operaciones.css  ← solo HTML estático + CSS, IDs preservados
Paso 4: chart (LW Charts + CoinGecko) ← mayor complejidad, aislado en renderChartPrice()
```

Cada paso puede verificarse independientemente abriendo `http://localhost:8080`.

---

## Archivos que NO se tocan

- `core/engine.js`
- `core/store.js`
- `core/utils.js`
- `core/app.js`
- `modules/analisis/` (usa Chart.js — se mantiene intacto)
- `modules/ventas/`
- `modules/retiros/`
- `modules/onchain/`
- `modules/sync/`
- `modules/datos/`
