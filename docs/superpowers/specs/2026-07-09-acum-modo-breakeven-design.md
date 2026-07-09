# Plan de Acumulación — Modo Breakeven — Design Spec
**Fecha:** 2026-07-09
**Estado:** Aprobado para implementación
**Ubicación:** Extiende la sub-sección existente "📈 Plan de Acumulación" (tab Análisis), implementada en `modules/analisis/analisis.js`

---

## Contexto

El Plan de Acumulación Inteligente ya existe (ver `docs/superpowers/specs/2026-06-03-acumulacion-inteligente-design.md`) y calcula niveles de compra escalonados como % de drawdown **desde el ATH**. Funciona, pero el usuario quiere una segunda forma de plantear los niveles: **desde su breakeven actual** (costo promedio ponderado de todo el BTC activo sin vender), no desde el ATH.

Motivación: el objetivo real es mejorar el precio promedio de entrada (comprar más sats en caídas) y acercarse a una meta de BTC total (ej. 10 ₿). Anclar los niveles al ATH tiene sentido para "grandes caídas de ciclo", pero el usuario también quiere una grilla más ajustada al costo real que ya tiene adentro, con pasos más chicos, para promediar activamente cerca de su propia posición.

---

## Decisiones de diseño (confirmadas con el usuario)

1. **Un solo plan, config separada por modo.** Selector `mode: 'ath' | 'breakeven'`. Cada modo tiene su propia lista de niveles (`levelsAth` / `levelsBreakeven`) porque la escala de drawdown tiene sentido distinto en cada base (10-80% desde ATH vs 5-40% desde breakeven, que está mucho más cerca del precio actual).
2. **Sin gate adicional en modo Breakeven.** En modo ATH se mantiene el comportamiento actual: todo el plan queda "DISPONIBLE" (gris, sin ejecutar) hasta que el precio cae bajo el breakeven — es un gate de seguridad para no comprar en zona de ganancias. En modo Breakeven ese gate es redundante por diseño: cada nivel ya es un % por debajo del breakeven, así que un nivel "cruzado" siempre implica precio bajo breakeven. Cada nivel se activa individualmente al cruzarlo.
3. **Niveles default modo Breakeven:** 8 niveles, pasos de -5/-10/-15/-20/-25/-30/-35/-40%, capital 8/10/12/15/15/15/10/15% (suma 100%). Editables desde el panel de config igual que los de ATH.
4. **Objetivo BTC y capital disponible son compartidos entre ambos modos** — no dependen de la referencia usada para plantear los niveles.

---

## Schema de configuración (actualizado)

`localStorage['btc-acum-config']`:

```json
{
  "ath": 126100,
  "btcGoal": 10,
  "mode": "ath",
  "capitalSource": "combined",
  "capitalManual": 0,
  "levelsAth": [
    { "drawdown": 10, "capitalPct": 5,  "active": true },
    { "drawdown": 20, "capitalPct": 8,  "active": true },
    { "drawdown": 30, "capitalPct": 10, "active": true },
    { "drawdown": 40, "capitalPct": 10, "active": true },
    { "drawdown": 50, "capitalPct": 12, "active": true },
    { "drawdown": 55, "capitalPct": 10, "active": true },
    { "drawdown": 60, "capitalPct": 10, "active": true },
    { "drawdown": 65, "capitalPct": 12, "active": true },
    { "drawdown": 70, "capitalPct": 15, "active": true },
    { "drawdown": 80, "capitalPct": 5,  "active": false }
  ],
  "levelsBreakeven": [
    { "drawdown": 5,  "capitalPct": 8,  "active": true },
    { "drawdown": 10, "capitalPct": 10, "active": true },
    { "drawdown": 15, "capitalPct": 12, "active": true },
    { "drawdown": 20, "capitalPct": 15, "active": true },
    { "drawdown": 25, "capitalPct": 15, "active": true },
    { "drawdown": 30, "capitalPct": 15, "active": true },
    { "drawdown": 35, "capitalPct": 10, "active": true },
    { "drawdown": 40, "capitalPct": 15, "active": true }
  ]
}
```

**Migración desde el formato viejo (flat `levels`):** al leer una config existente sin `levelsAth`/`levelsBreakeven`, `loadAcumConfig()` mapea `s.levels → levelsAth` (preserva la personalización del usuario) y agrega `levelsBreakeven` con el default de arriba. `mode` default `'ath'` si no está presente. La key vieja `levels` se descarta del objeto devuelto para no dejar basura en el localStorage.

---

## Cálculos (`calcAcumPlan(m, cfg)` — reescritura)

```js
const mode          = cfg.mode === 'breakeven' ? 'breakeven' : 'ath';
const referencePrice = mode === 'breakeven' ? (m.breakeven || 0) : cfg.ath;
const sourceLevels   = mode === 'breakeven' ? cfg.levelsBreakeven : cfg.levelsAth;

// Si modo breakeven y no hay breakeven todavía (portafolio vacío) → early return status 'no_data'

currentDrawdown = referencePrice > 0 ? (referencePrice - m.precio) / referencePrice * 100 : 0
aboveBreakeven  = !m.breakeven || m.precio >= m.breakeven   // gate — solo se aplica en modo ath

// Por nivel:
targetPrice[i] = referencePrice * (1 - drawdown[i] / 100)
usdtLevel[i]   = capitalEfectivo * capitalPct[i] / 100
btcLevel[i]    = usdtLevel[i] / targetPrice[i]

rowStatus[i] =
  !active[i]                          → 'off'
  mode === 'ath' && aboveBreakeven    → 'available'   // gate ATH — igual que hoy
  targetPrice[i] >= precioActual      → 'active'       // ya cruzado
  else                                → 'next'

// Status global del card "Estado del sistema":
status =
  !m.breakeven                        → 'no_data'
  mode === 'ath'                      → aboveBreakeven ? 'above_breakeven' : 'active'   // sin cambios vs hoy
  /* mode breakeven */                  activeLevelIdx !== null ? 'active' : 'waiting'   // nuevo estado
```

El resto de los cálculos (`totales`, `blendedBE`, `btcGoalGap`, `capitalNeeded`, `avgPlanPrice`) no cambian de fórmula — solo consumen `levels`/`referencePrice` ya resueltos por modo.

**Nota de compatibilidad:** el modo `ath` reproduce exactamente el comportamiento actual (mismo gate, mismos 3 valores de `status` que existían antes: `no_data` / `above_breakeven` / `active`). El estado `waiting` solo puede aparecer en modo `breakeven`. `modules/dashboard/dashboard.js` (`_acumKpiHTML`) ya tiene un fallback genérico para "status activo pero sin nivel cruzado" (`if (!lvl) { ... }`), así que cubre `waiting` sin necesitar cambios.

---

## UI

### Selector de modo
Vive dentro del card "Drawdown desde ATH/Breakeven" (mismo patrón visual que el selector de fuente de capital: dos botones tipo pill, `Desde ATH` / `Desde Breakeven`, `onclick="acumSetMode('ath'|'breakeven')"`).

### Card 1 — dinámico según modo
| Campo | Modo ATH | Modo Breakeven |
|---|---|---|
| Label | "Drawdown desde ATH" | "Drawdown desde tu breakeven" |
| Sub | "ATH referencia: $X" | "Breakeven actual: $X" |

### Card 2 — "Estado del sistema"
Nuevo texto para `status === 'waiting'` (solo posible en modo breakeven):
> `— Esperando caída. Próximo nivel −X% en $Y`
(toma el nivel `next` con menor drawdown, es decir el más cercano al precio actual)

### Tabla del plan
Sin cambios estructurales — ya consume `plan.levels`, que trae los `targetPrice`/`rowStatus` correctos según el modo activo.

### Panel de configuración
- **Referencia:** en modo `ath` se muestra el input editable "ATH referencia" (como hoy). En modo `breakeven` se reemplaza por una línea de solo lectura "Breakeven actual: $X — automático, según lotes activos" (no editable, viene del portafolio real).
- **Tabla de niveles editable:** pasa a iterar sobre `plan.levels` (ya trae `targetPrice` resuelto) en vez de recalcular `cfg.ath * (1 - drawdown/100)` a mano.
- **Pills de Nro. de niveles:** comparan contra `plan.levels.length` (funciona igual en ambos modos).
- Los inputs/toggle/remove/add de niveles pasan a operar sobre `cfg.levelsAth` o `cfg.levelsBreakeven` según `cfg.mode` (helper `_levelsKey(cfg)`).

### Guía (`? Guía`)
Se agrega un párrafo breve explicando los dos modos y la diferencia del gate, sin reescribir toda la guía existente.

---

## Funciones modificadas en `modules/analisis/analisis.js`

| Función | Cambio |
|---|---|
| `ACUM_DEF` | `levels` → `levelsAth` + `levelsBreakeven` (nuevo default), agrega `mode: 'ath'` |
| `loadAcumConfig()` | Migración `s.levels → levelsAth`, default `levelsBreakeven`, default `mode` |
| `calcAcumPlan(m, cfg)` | Selecciona `referencePrice`/`sourceLevels` por modo, gate solo en `ath`, nuevo status `waiting`, retorna `mode` y `referencePrice` |
| `_acumStatusHTML(m, cfg, plan)` | Label/sub dinámicos por modo, selector de modo (pills), texto nuevo para `waiting` |
| `_acumCfgHTML(cfg, plan)` | Referencia editable solo en modo ath / solo-lectura en breakeven; itera `plan.levels` en vez de `cfg.levels` |
| `_guideHTML()` | Párrafo nuevo explicando los dos modos |
| Window globals `acumToggleLevel`, `acumUpdateLevelDrawdown`, `acumUpdateLevelPct`, `acumRemoveLevel`, `acumAddLevel`, `acumSetNumLevels` | Operan sobre `cfg[_levelsKey(cfg)]` en vez de `cfg.levels` |
| Nuevo: `window.acumSetMode(mode)` | Setea `cfg.mode`, guarda, `_acumRefresh()` |
| Nuevo helper interno: `_levelsKey(cfg)` | Retorna `'levelsBreakeven'` o `'levelsAth'` según `cfg.mode` |

**Sin cambios:** `_acumTableHTML`, `_acumResultsHTML`, `renderAcumPlanner`, `_acumRefresh` (ya son mode-agnostic, consumen `plan`), `core/`, `engine.js`, `store.js`, `modules/dashboard/dashboard.js`.

---

## Casos borde

- **Modo breakeven sin breakeven todavía** (portafolio sin lotes activos): `calcAcumPlan` retorna `status: 'no_data'`, `levels: []`. La UI ya maneja `no_data` con el mensaje "Portafolio sin datos de breakeven".
- **Cambio de modo con capital ya asignado:** cada modo tiene su propia asignación de % de capital independiente — cambiar de modo no altera la config del otro modo.
- **`btcGoal` y `capitalSource` compartidos:** cambiar de modo no resetea el objetivo BTC ni la fuente de capital.

---

## Archivos modificados

| Archivo | Cambio |
|---|---|
| `modules/analisis/analisis.js` | Ver tabla de funciones arriba |

**NO tocar:** `core/`, `engine.js`, `store.js`, `modules/dashboard/dashboard.js`, `assets/base.css` (los pills de modo reusan `.acum-source-btn` existente, no requiere CSS nuevo).
