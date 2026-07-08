# BTC Portfolio — Diseño: FIFO + Mejoras Inteligentes

**Fecha:** 2026-06-03  
**Scope:** Motor FIFO, mejoras de dashboard y analytics

---

## 1. Contexto

El sistema actual asigna ventas manualmente a un lote específico (`loteId` único). Se implementa:
- Modo **FIFO automático** (default por venta) — consume lotes por orden de fecha de compra
- Modo **Manual** (por venta) — selección explícita de lote, comportamiento actual
- 3 mejoras de inteligencia: reporte de ganancias, alertas de precio, antigüedad+PNL por lote

---

## 2. Modelo de datos

### 2.1 Schema `ventas[]` extendido

```js
{
  id: "V-005",
  modo: "fifo",           // "fifo" | "manual" — nuevo. Registros viejos sin modo → tratar como "manual"
  loteId: null,           // null en fifo, loteId específico en manual (backward compat)
  fecha: "2024-06-15",
  btcVendido: 1.0,        // total vendido (suma de lotesConsumidos)
  precioVenta: 65000,
  feePct: 0.00035,
  nota: "",
  descontado: false,
  ts: 1718400000000,
  lotesConsumidos: [      // solo presente cuando modo === "fifo"
    { loteId: "BL-001", btcConsumido: 0.4, costoBase: 15800, ganancia: 10200, roi: 0.645 },
    { loteId: "BL-002", btcConsumido: 0.6, costoBase: 27000, ganancia: 12000, roi: 0.444 }
  ]
}
```

**Invariante:** Registros existentes sin campo `modo` son tratados como `"manual"` — sin migración de datos.

### 2.2 Alertas de precio (nuevo key localStorage)

```js
// key: "btc-alerts-v1"
[
  { id: "A-001", precio: 70000, tipo: "above" | "below", disparada: false, ts: ... }
]
```

---

## 3. Motor (`core/engine.js`)

### 3.1 `btcDisponible` por lote — cambio en cálculo

Reemplaza el filtro directo por `loteId` con un mapa de consumo que entiende ambos modos:

```js
// Paso 1: construir mapa consumo { loteId -> btcConsumido }
const consumo = {};
ventas.filter(v => !v.descontado).forEach(v => {
  if (v.modo === 'fifo' && v.lotesConsumidos) {
    v.lotesConsumidos.forEach(lc => {
      consumo[lc.loteId] = (consumo[lc.loteId] || 0) + lc.btcConsumido;
    });
  } else {
    // manual o legado
    if (v.loteId) consumo[v.loteId] = (consumo[v.loteId] || 0) + v.btcVendido;
  }
});

// Paso 2: btcDisponible de cada lote
lote.btcDisponible = lote.btcNeto - (consumo[lote.id] || 0);
```

### 3.2 Nueva función pura `calcFIFO(btcTotal, precioVenta, feePct, lotes, ventas)`

Exportada desde `engine.js`. Devuelve `{ lotesConsumidos, error }`.

**Algoritmo:**
1. Ordenar lotes activos (`!l.descontado`) por `fecha` ASC
2. Calcular `btcDisponible` por lote usando el mapa de consumo (reutiliza lógica 3.1)
3. Iterar lotes en orden, consumiendo `min(disponible, btcRestante)` por lote
4. Por cada lote consumido:
   - `costoBase = (btcConsumido / lote.btcNeto) × lote.invNeta`
   - `neto = btcConsumido × precioVenta × (1 - feePct)`
   - `ganancia = neto - costoBase`
   - `roi = ganancia / costoBase`
5. Si `btcRestante > 1e-8` al terminar → `error: "BTC insuficiente"`
6. Retornar `lotesConsumidos[]`

**Fórmulas consistentes con las existentes en `engine.js`.**

---

## 4. UI — Formulario de venta (`modules/operaciones/operaciones.js`)

### 4.1 Selector de modo

Radio buttons en el formulario de venta, encima del campo BTC:
```
● FIFO automático    ○ Lote manual
```
Default: FIFO. El selector de lote (dropdown) se muestra/oculta según el modo.

### 4.2 Preview FIFO en tiempo real

- Se activa en el evento `oninput` de los campos `btcVendido` y `precioVenta`
- Llama `calcFIFO()` con los valores actuales del formulario
- Renderiza tabla debajo del formulario:

```
┌──────────┬───────────┬──────────────┬───────────┬──────────┐
│ Lote     │ BTC       │ Costo base   │ Ganancia  │ ROI      │
├──────────┼───────────┼──────────────┼───────────┼──────────┤
│ BL-001   │ 0.4000    │ $15,800      │ +$10,200  │ +64.5%   │
│ BL-002   │ 0.6000    │ $27,000      │ +$12,000  │ +44.4%   │
├──────────┼───────────┼──────────────┼───────────┼──────────┤
│ TOTAL    │ 1.0000    │ $42,800      │ +$22,200  │ +51.9%   │
└──────────┴───────────┴──────────────┴───────────┴──────────┘
```

- Error en rojo si BTC insuficiente: `"BTC insuficiente — disponible: X.XXXX"`
- Botón "Confirmar" deshabilitado hasta que el preview sea válido y sin error

### 4.3 Guardar venta FIFO

Al confirmar, construye el objeto venta con `modo: "fifo"`, `loteId: null`, y `lotesConsumidos[]` del resultado de `calcFIFO()`. Llama `saveData()` + `_app.onDataChanged()` como siempre.

---

## 5. Mejora A — Reporte de ganancias realizadas

**Ubicación:** Nueva sub-sección dentro de `modules/datos/datos.js` — debajo del panel de Import/Export existente

**Datos:** Derivados de `calcular()` — sin cambios en el motor ni el schema.

**Columnas:**
```
Fecha | ID Venta | Modo | BTC vendido | Precio venta | Costo base | Ganancia bruta | ROI | 
```

**Features:**
- Filtro por año (dropdown)
- Total de ganancias realizadas del período
- Botón "Exportar CSV" — genera archivo descargable

---

## 6. Mejora B — Alertas de precio

**Dónde:** `core/api-precio.js` + UI en `modules/dashboard/dashboard.js`

**Flujo:**
1. Usuario crea alerta desde Dashboard (botón "+ Alerta", input precio + tipo above/below)
2. Alerta guardada en `btc-alerts-v1`
3. En cada ciclo de `fetchPrecio()`, después de actualizar precio, verifica alertas activas
4. Si `(tipo === "above" && precioActual >= alerta.precio) || (tipo === "below" && precioActual <= alerta.precio)`:
   - Dispara `new Notification("BTC Alert", { body: "BTC cruzó $X" })`
   - Marca `disparada: true` — no repite
5. Solicita permiso de notificación al crear la primera alerta (`Notification.requestPermission()`)

**Storage:** `btc-alerts-v1` en localStorage, NO se incluye en export JSON (es configuración local).

---

## 7. Mejora C — Antigüedad + PNL% en tabla de lotes

**Dónde:** `modules/lotes/lotes.js` — solo cambios de render, cero cambios en engine

**Columnas nuevas** en la tabla existente:
- **Antigüedad:** `Math.floor((Date.now() - new Date(lote.fecha)) / 86400000)` días
- **PNL%:** `(precioActual / lote.precioCompra) - 1`

**Color coding:**
- PNL% > 0 → clase CSS `pnl-pos` (verde)
- PNL% < 0 → clase CSS `pnl-neg` (rojo)

`precioActual` se lee de `store.getData().precioActual` — ya disponible en el módulo.

---

## 8. Archivos a modificar

| Archivo | Cambio |
|---|---|
| `core/engine.js` | Refactor `btcDisponible`, agregar `calcFIFO()` |
| `core/api-precio.js` | Lógica de verificación de alertas post-fetch |
| `modules/operaciones/operaciones.js` | Selector modo, preview FIFO en tiempo real |
| `modules/operaciones/operaciones.css` | Estilos tabla preview |
| `modules/lotes/lotes.js` | Columnas Antigüedad y PNL% |
| `modules/lotes/lotes.css` | `.pnl-pos`, `.pnl-neg` |
| `modules/datos/datos.js` | Reporte de ganancias + export CSV |
| `modules/datos/datos.css` | Estilos tabla reporte |
| `modules/dashboard/dashboard.js` | UI alertas de precio |
| `modules/dashboard/dashboard.css` | Estilos botón y lista de alertas |

**No se modifica:** `store.js`, `utils.js`, `api-github.js`, `app.js`, `index.html` (salvo que se agregue pestaña Reporte).

---

## 9. Invariantes que se mantienen

- `calcular()` sigue siendo pura — `calcFIFO()` también es pura
- `descontado` = soft-delete — no cambia
- IDs secuenciales — no cambia
- `saveData()` no hace push — no cambia
- Backward compat total — ventas viejas sin `modo` funcionan como antes
