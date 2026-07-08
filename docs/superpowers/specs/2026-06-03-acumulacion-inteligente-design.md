# Acumulación Inteligente — Design Spec
**Fecha:** 2026-06-03  
**Estado:** Aprobado para implementación  
**Ubicación:** Sub-sección del tab Análisis

---

## Contexto

El usuario acumula BTC comprando a la baja usando capital en USDT. Necesita una herramienta que:
1. Lea su situación real del portafolio (breakeven, BTC disponible, capital)
2. Le muestre un plan de compras escalonadas configurables según drawdown desde ATH
3. Le calcule si tiene suficiente capital para llegar a su objetivo de BTC
4. Le recomiende cuándo y cuánto comprar según el nivel de caída del mercado

---

## Schema de configuración

`localStorage['btc-acum-config']` — JSON:

```json
{
  "ath": 126100,
  "btcGoal": 10,
  "numLevels": 10,
  "capitalSource": "combined",
  "capitalManual": 0,
  "levels": [
    { "drawdown": 10,  "capitalPct": 5,  "active": true },
    { "drawdown": 20,  "capitalPct": 8,  "active": true },
    { "drawdown": 30,  "capitalPct": 10, "active": true },
    { "drawdown": 40,  "capitalPct": 10, "active": true },
    { "drawdown": 50,  "capitalPct": 12, "active": true },
    { "drawdown": 55,  "capitalPct": 10, "active": true },
    { "drawdown": 60,  "capitalPct": 10, "active": true },
    { "drawdown": 65,  "capitalPct": 12, "active": true },
    { "drawdown": 70,  "capitalPct": 15, "active": true },
    { "drawdown": 80,  "capitalPct": 5,  "active": false }
  ]
}
```

**Defaults:** los valores del JSON de arriba.  
**`capitalSource`:** `'portfolio'` | `'onchain'` | `'manual'` | `'combined'`  
**`combined`:** suma `usdtLibre` del portafolio + `ocGlobalData.stableUSD` (si disponible)

---

## Cálculos principales

```js
// Capital efectivo según fuente seleccionada
capitalEfectivo =
  source === 'portfolio' ? m.usdtLibre :
  source === 'onchain'   ? (ocGlobalData?.stableUSD || 0) :
  source === 'manual'    ? cfg.capitalManual :
  /* combined */           m.usdtLibre + (ocGlobalData?.stableUSD || 0)

// Por cada nivel activo:
targetPrice[i]  = cfg.ath * (1 - level.drawdown / 100)
usdtLevel[i]    = capitalEfectivo * level.capitalPct / 100
btcLevel[i]     = usdtLevel[i] / targetPrice[i]

// Totales del plan
totalUsdtPlan   = Σ usdtLevel[i]           // solo niveles activos
totalBtcPlan    = Σ btcLevel[i]            // solo niveles activos
btcGoalGap      = cfg.btcGoal - (m.btcDispTotal + totalBtcPlan)
capitalNeeded   = btcGoalGap > 0 ? btcGoalGap * precio_promedio_estimado : 0

// Breakeven blended si se ejecuta plan completo
blendedBE = (m.invTotal_activa + totalUsdtPlan) / (m.btcDispTotal + totalBtcPlan)
// donde invTotal_activa = m.breakeven * m.btcDispTotal

// Drawdown actual
currentDrawdown = cfg.ath > 0 ? (cfg.ath - m.precio) / cfg.ath * 100 : 0

// Nivel activo actual (el nivel de drawdown más cercano por debajo del precio actual)
activeLevel = levels.filter(l => l.active && (cfg.ath * (1 - l.drawdown/100)) >= m.precio)
              .sort((a,b) => b.drawdown - a.drawdown)[0]  // el más profundo que ya cruzó
```

---

## UI — Secciones

### 1. Header de la sub-sección

```
📈 Plan de Acumulación Inteligente        [⚙ Configurar]
```

El botón `⚙ Configurar` expande/colapsa el panel de configuración inline.

---

### 2. Panel de Situación Actual (siempre visible)

4 cards en grilla 2×2:

| Card | Contenido |
|------|-----------|
| Drawdown actual | `−18.2%` desde ATH `$126.100` |
| Estado del sistema | 🔴 "Sobre breakeven — sin compras recomendadas" / 🟢 "Bajo breakeven — nivel X activo" |
| Capital disponible | Suma según fuente + selector de fuente (radio: Portafolio / On-chain / Manual / Combinado) |
| Progreso al objetivo | `1.45 ₿ de 10 ₿` con barra de progreso |

**Lógica del estado:**
- Si `m.precio >= m.breakeven` → estado rojo, texto "El precio está sobre tu breakeven ($X). El plan se activa cuando el precio baje a $X."
- Si `m.precio < m.breakeven` → estado verde, muestra qué nivel está activo ahora

---

### 3. Tabla del Plan (siempre visible)

Columnas: `#` | `Drawdown` | `Precio objetivo` | `% capital` | `USDT a desplegar` | `BTC estimado` | `Estado`

**Columna Estado por fila:**
- `● ACTIVO` (verde) — precio ya cruzó este nivel Y está bajo breakeven
- `◎ PRÓXIMO` (amarillo) — precio está sobre este nivel pero lo alcanzará si sigue cayendo
- `○ DISPONIBLE` (gris) — precio sobre breakeven, nivel disponible cuando active
- `✗ INACTIVO` — toggle apagado por el usuario

La fila del nivel actualmente cruzado se resalta con borde izquierdo de color.

**Fila de totales:**
```
TOTAL (N activos) | — | — | Σ% | Σ USDT | Σ BTC | —
```

---

### 4. Panel de Resultados del Plan

Tres métricas destacadas:

```
BTC acumulado si plan completo:  X.XX ₿
Breakeven blended resultante:    $XX.XXX
Capital necesario para objetivo: $XX.XXX  ← si falta capital, en rojo con recomendación
```

Si `btcGoalGap > 0`:
> ⚠️ Con este plan acumulás X.XX ₿ de tu objetivo de Y ₿.  
> Necesitás **$XX.XXX adicionales** para completar el objetivo.

---

### 5. Panel de Configuración (colapsable)

**Inputs principales:**
- ATH de referencia: `input[type=number]` — `$126.100`
- Objetivo BTC: `input[type=number]` — `10 ₿`
- Número de niveles: pills 3 / 4 / 5 / 6 / 8 / 10 (al cambiar, ajusta la tabla)
- Fuente de capital: radio buttons (Portafolio USDT libre / Stablecoins On-chain / Combinado / Manual)
  - Si manual → input para ingresar monto

**Tabla de niveles editables:**
Igual al mockup aprobado — por cada nivel:
- Input drawdown %
- Input capital %
- Toggle activo/inactivo
- Botón × eliminar

Indicador de asignación total:
```
[████████████░░] 87% — $174.000 asignados de $200.000
```
Color verde si ≤ 100%, amarillo si > 90%, rojo si > 100%.

---

## Funciones JS a implementar

Todas en `modules/analisis/analisis.js`:

```js
// Config
function loadAcumConfig()              // lee localStorage, aplica defaults
function saveAcumConfig(cfg)           // escribe localStorage

// Cálculo puro (sin side-effects)
function calcAcumPlan(m, cfg)          // retorna { levels, totals, status, gap }
  // status: 'above_breakeven' | 'active' | 'no_data'

// Render
function renderAcumPlanner(m)          // genera HTML de toda la sub-sección
function renderAcumPlanConfig()        // re-renderiza solo el panel de config (inline collapse)
function renderAcumPlanTable(plan)     // re-renderiza solo la tabla del plan

// Window-exposed (para onclick handlers)
window.acumSetCapitalSource(source)
window.acumSetAth(value)
window.acumSetGoal(value)
window.acumSetNumLevels(n)
window.acumSetCapitalManual(value)
window.acumToggleLevel(idx)
window.acumUpdateLevelDrawdown(idx, value)
window.acumUpdateLevelPct(idx, value)
window.acumRemoveLevel(idx)
window.acumAddLevel()
window.acumToggleConfig()             // expand/collapse panel config
```

---

## Integración con el módulo Análisis existente

En `analisis.js`, al final de `render()`, agregar:

```js
html += renderAcumPlanner(m);
```

No se requiere ningún cambio en `app.js`, `engine.js` ni `store.js`.

---

## CSS nuevo (en `assets/base.css` sección analisis, o crear `modules/analisis/analisis.css`)

Clases nuevas:
- `.acum-section` — contenedor principal
- `.acum-status-grid` — grilla 2×2 de situación
- `.acum-status-card` — card individual
- `.acum-status-card.green` / `.acum-status-card.amber` — colores de estado
- `.acum-table` — tabla del plan (similar a `.levels-table` del mockup)
- `.acum-row-active` / `.acum-row-next` / `.acum-row-off` — estados de fila
- `.acum-results` — panel de resultados
- `.acum-cfg-panel` — panel colapsable de config
- `.acum-n-pills` — selector N compras
- `.acum-alloc-bar` — barra de asignación de capital
- `.acum-cfg-table` — tabla editable de niveles

---

## Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `modules/analisis/analisis.js` | Agregar `loadAcumConfig`, `saveAcumConfig`, `calcAcumPlan`, `renderAcumPlanner`, funciones de config y window globals |
| `assets/base.css` | Nuevos estilos `.acum-*` al final |

**NO tocar:** `core/`, `engine.js`, `store.js`, `modules/dashboard/`, ni ningún otro módulo.

---

## Orden de implementación

```
1. loadAcumConfig / saveAcumConfig + defaults en analisis.js
2. calcAcumPlan(m, cfg) — función pura con todos los cálculos
3. renderAcumPlanner(m) — HTML de situación actual (4 cards) + tabla del plan
4. Panel de resultados (BTC acumulado, breakeven blended, gap)
5. Panel de configuración colapsable (ATH, goal, N levels, capital source)
6. Tabla editable de niveles + window globals
7. CSS en base.css
```
