# BTC Portfolio — Motor Financiero

## Qué es esto

Sistema personal de gestión de inversiones en Bitcoin. El dueño compra BTC en exchanges (principalmente BingX), organiza cada compra en **lotes**, registra ventas parciales o totales por lote, retira ganancias, y monitorea liquidez on-chain en wallets reales (Trezor + BingX).

**No es un exchange ni un bot.** Es un sistema contable/analítico que refleja operaciones reales hechas manualmente en exchanges.

---

## Mentalidad de trabajo obligatoria

Este es un motor contable con trazabilidad financiera real, no un frontend decorativo. Todo cambio debe tratarse como cambio a un sistema crítico:

- **Integridad de datos por encima de todo.** Ningún cambio puede arriesgar corrupción silenciosa de `btc-motor-v5`, `oc-wallets-v2` o `btc-alerts-v1`.
- **No hay parches visuales para bugs de datos.** Si el síntoma es visual pero la causa es de estado o cálculo, arreglar la causa, no el síntoma.
- **Detectar race conditions antes de escribir.** localStorage no es transaccional: pensar qué pasa si `saveData()`, `ghAutoPush()` o un render se disparan a mitad de una mutación.
- **Respetar las invariantes críticas** (tabla más abajo: soft-delete vía `descontado`, IDs secuenciales, `calcular()` pura, campos derivados nunca persistidos, etc.) antes de proponer una alternativa.
- **Entender el pipeline real antes de tocarlo:** raw data → `calcular()` / `calcFIFO()` → `getMetrics()` (cache por `updatedAt`) → render de módulo → `_app.onDataChanged()`. No asumir side-effects — leerlos en el código.
- **Nada de refactors estéticos ni abstracciones nuevas** sin pedido explícito.
- **Antes de tocar el modelo de datos o `engine.js`, evaluar impacto cross-module:** qué módulos leen ese campo, si rompe export/import JSON, si rompe sync a GitHub, si rompe compatibilidad backward con registros viejos (ej. ventas sin `modo`, lotes sin campos nuevos).
- **Si el flujo no está 100% claro, auditar primero** (leer `engine.js`, `store.js`, el módulo relevante) — no inventar semántica, no asumir.

---

## Cómo correrlo

```bat
serve.bat        ← doble click, abre http://localhost:8888
```

Requiere Python instalado. Es una SPA vanilla sin build step.

---

## Repos y deploy

El código y los datos financieros viven en **repos separados** — nunca mezclar:

| Repo | Visibilidad | Contenido |
|---|---|---|
| `fungiabduction-ui/btc-portfolio` | **Público** | Todo el código (index.html, core/, modules/, assets/). Sirve como GitHub Pages. |
| `fungiabduction-ui/btc-portfolio-data` | **Privado** | Solo `btc-datos.json` (backup real del usuario). Nunca código. |

**Acceso desde internet:** https://fungiabduction-ui.github.io/btc-portfolio/ (GitHub Pages, rama `main`, root `/`).

**Config → GitHub Sync** en la app debe apuntar al repo de **datos** (`btc-portfolio-data`), no al de código — es ahí donde vive `btc-datos.json` que restaura `ghPull()`. El PAT necesita scope `repo`.

`.gitignore` excluye de por vida del repo de código: `btc-datos.json`, `btc-portfolio-*.json`, `btcportfolio_backup/`, `token*.txt`/`*.token`/`.env*`/`secrets*`, `OLD/`, imágenes sueltas, y `.superpowers/` (estado interno de Claude Code).

⚠️ **Incidente conocido:** antes de publicar el repo de código, se encontraron xpubs/API keys reales del usuario hardcodeados en `modules/onchain/onchain.js` (array `DEFAULT_WALLETS`) y en botones "quick add" de `index.html` — arrastrados desde el commit inicial del proyecto. Se limpiaron y el historial de git se rehizo desde cero (squash a un solo commit) antes de publicar. **Ver la invariante de seguridad más abajo.**

---

## Arquitectura

```
BTC PORTFOLIO/
├── index.html              # Shell HTML — tabs, panels, modal, toast
├── assets/base.css         # Todos los estilos globales
├── core/
│   ├── engine.js           # calcular() + calcFIFO() — motor puro + getMetrics() con cache
│   ├── store.js            # localStorage key: btc-motor-v5
│   ├── utils.js            # fu(), fbtc(), fpct(), sN(), etc.
│   ├── api-precio.js       # CoinGecko — precio BTC en tiempo real
│   ├── api-github.js       # Sync/backup a GitHub
│   └── app.js              # Orquestador: tabs, modal, eventos, window globals
└── modules/
    ├── dashboard/          # KPIs, gráfico precio, resumen lotes/ventas
    ├── lotes/              # Tabla de lotes de compra
    ├── ventas/             # Tabla de ventas realizadas
    ├── operaciones/        # Formularios: registrar compra, venta, retiro
    ├── retiros/            # Tabla de retiros de ganancia
    ├── analisis/           # Gráficos PNL, proyecciones, allocation
    ├── onchain/            # Scanner de wallets BTC/BSC/BingX en vivo
    ├── sync/               # GitHub sync UI
    └── datos/              # Import/export JSON y Excel
```

**Patrón de comunicación:** Orquestador directo. Los módulos no se conocen entre sí. Importan de `core/` y llaman `_app.onDataChanged()` después de mutar datos.

**Cache del motor:** `getMetrics()` en `engine.js` memoriza por `updatedAt`. Solo recalcula cuando los datos cambian, no en cada cambio de tab.

---

## Modelo de datos — localStorage `btc-motor-v5`

```js
{
  lotes: [
    {
      id: "BL-001",           // secuencial, nunca reusar
      fecha: "2024-01-23",    // ISO date
      exchange: "BINGX",
      inversion: 67150,       // USDT pagados (bruto)
      fee: 23.50,             // fee de compra en USDT
      invNeta: 67126.50,      // inversion - fee
      precioCompra: 39500,    // precio BTC al momento
      btcNeto: 1.699405,      // invNeta / precioCompra
      orden: "...",           // ID de orden en exchange (opcional)
      nota: "",
      descontado: false,      // soft-delete — nunca borrar, solo descontar
      ts: 1705968000000
    }
  ],
  ventas: [
    // ── Venta manual (modo legacy o explícito) ──
    {
      id: "V-001",
      modo: "manual",          // "manual" | "fifo" — omitido en registros viejos → tratar como "manual"
      loteId: "BL-001",        // referencia al lote de origen (null cuando modo === "fifo")
      fecha: "2024-06-15",
      btcVendido: 0.5,
      precioVenta: 65000,
      feePct: 0.00035,         // 0.035% en decimal
      nota: "",
      descontado: false,
      ts: ...
    },
    // ── Venta FIFO (consume múltiples lotes automáticamente) ──
    {
      id: "V-002",
      modo: "fifo",
      loteId: null,            // siempre null en modo fifo
      fecha: "2024-06-20",
      btcVendido: 1.0,         // total vendido (suma de lotesConsumidos)
      precioVenta: 67000,
      feePct: 0.00035,
      nota: "",
      descontado: false,
      ts: ...,
      lotesConsumidos: [       // solo presente cuando modo === "fifo"
        { loteId: "BL-001", btcConsumido: 0.4, costoBase: 15800, ganancia: 10200, roi: 0.645 },
        { loteId: "BL-002", btcConsumido: 0.6, costoBase: 27000, ganancia: 12000, roi: 0.444 }
      ]
    }
  ],
  retiros: [
    {
      id: "R-001",
      ventaId: "V-001",       // ganancia retirada de esta venta
      fecha: "2024-06-16",
      montoUsdt: 5000,
      nota: "",
      descontado: false,
      ts: ...
    }
  ],
  precioActual: 67000,
  precioAnterior: 66500,
  precioHigh24: 67500,
  precioLow24: 65800,
  precioChg24: 1.2,
  vol24: 28000000000,
  updatedAt: "2024-06-15T12:00:00.000Z"
}
```

**Wallets on-chain** se guardan separado en `oc-wallets-v2`:
```js
[{ addr: "zpub6...", label: "WE", conn: "bitcoin" }, ...]
```

**Alertas de precio** se guardan en `btc-alerts-v1`:
```js
[{ id: "A-001", precio: 70000, tipo: "above" | "below", disparada: false, ts: ... }]
```
Las alertas NO se incluyen en el export JSON (son configuración local del browser).

---

## Invariantes críticas — NO romper

| Invariante | Descripción |
|---|---|
| `descontado` = soft-delete | Nunca borrar filas, solo `descontado: true`. Los filtros usan `!l.descontado`. |
| IDs secuenciales | BL-001, V-001, R-001 — sin gaps, sin reusar. Generados por `nextLoteId()`, `nextVentaId()`, `nextRetiroId()` (core/store.js) desde un contador persistido en `d.seq`, no desde `max(ids)+1`. |
| `calcular()` es pura | Sin side-effects. Deriva todo desde raw data. No llama render ni API. |
| `btcDisponible` derivado | Nunca se guarda. Se calcula via `_buildConsumoMap()`: suma BTC consumido por lote desde ventas manuales (`loteId`) y FIFO (`lotesConsumidos[]`). |
| `usdtLibre` derivado | `netoVentas - reinversiones - retiros`. Puede ser negativo si se reinvirtió más de lo vendido. |
| `saveData()` no hace push | `ghAutoPush()` lo llama `app.notifyDataChanged()`, no `saveData()`. El precio tampoco dispara push. |
| Export JSON incluye wallets | `_ocWallets` se embebe en el JSON para portabilidad entre orígenes (localhost vs file://) |
| Nunca hardcodear secretos reales en el código | Ni xpubs, ni API keys, ni tokens como "default" o "quick add". El repo de código es **público** — cualquier wallet/credencial real solo vive en `localStorage` del usuario o en el repo privado `btc-portfolio-data`. Ya pasó una vez (ver "Repos y deploy" arriba); no repetir. |

---

## Fórmulas clave del motor (`engine.js`)

```
// ── Lotes ──
consumo[loteId]  = Σ btcConsumido desde ventas activas (manual + fifo)   ← _buildConsumoMap()
btcDisponible    = btcNeto - consumo[loteId]
invActiva        = btcDisponible × precioCompra
hayVale          = btcDisponible × precioActual
pnlLote          = (precioActual / precioCompra) - 1

// ── Ventas manual ──
costoBase        = (btcVendido / btcNeto) × invNeta del lote
gananciaVenta    = neto - costoBase
roi              = ganancia / costoBase

// ── Ventas FIFO (por cada lote consumido en lotesConsumidos[]) ──
costoBase_lc     = (btcConsumido / lote.btcNeto) × lote.invNeta
costoBase_total  = Σ costoBase_lc                                         ← lo usa calcular()
gananciaVenta    = neto_global - costoBase_total

// ── Portafolio ──
breakeven        = Σ invActiva / Σ btcDisponible    (precio al que el portafolio no pierde)
ppp              = Σ invNeta / Σ btcNeto            (precio promedio ponderado de compra)
usdtLibre        = netoVentas - reinversiones - retirosTotales
portafolio       = valorBtcHoy + usdtLibre
```

**`calcFIFO(btcTotal, precioVenta, feePctDecimal)`** — función pura exportada desde `engine.js`:
- Ordena lotes activos por `fecha` ASC (más viejos primero)
- Consume lotes en cadena hasta cubrir `btcTotal`
- Retorna `{ lotesConsumidos: [...] }` o `{ error: string }` si BTC insuficiente
- La llama `operaciones.js` para el preview en tiempo real y para construir el objeto venta antes de guardar

---

## APIs externas

| API | Uso | Clave |
|---|---|---|
| CoinGecko (free) | Precio BTC en tiempo real, high/low 24h | Sin auth |
| GitHub REST API | Backup/sync de datos a `btc-portfolio-data` (repo privado) | PAT en localStorage `btc-gh-config` |
| mempool.space / blockstream.info | Balance y txs BTC on-chain para addresses y zpubs | Sin auth |
| Google Apps Script proxy | Balance de wallets BSC y BingX (evita CORS) | URL hardcodeada en `onchain-api.js` |

---

## Módulo on-chain

Las wallets soportadas son:
- **bitcoin**: direcciones `bc1`/`1`/`3` y xpubs `zpub`/`xpub`/`ypub`
- **binancesmartchain**: direcciones `0x...`
- **bingx**: API key del exchange (formato `GSF...`)

Detección automática por formato en `ocDetectConn()`.

Wallets del usuario (guardadas en `oc-wallets-v2`):
- **BingX** — exchange principal
- **Trezor BSC** — wallet hardware BSC
- **WE / WO1 / WO2 / WO3** — wallets Bitcoin Trezor (zpubs)

`window.ocGlobalData` es el puente entre onchain y dashboard/analisis. Se setea después de cada scan exitoso.

---

## Flujo típico de operación

```
1. El usuario compra BTC en BingX
   → Operaciones → Registrar Compra → crea BL-XXX en lotes[]

2. El precio sube, decide vender
   → Operaciones → Registrar Venta
   → Modo FIFO (default): elige BTC + precio → preview muestra qué lotes se consumen → confirma → crea V-XXX con `modo:"fifo"` y `lotesConsumidos[]`
   → Modo Manual: selecciona lote específico → crea V-XXX con `modo:"manual"` y `loteId`
   → btcDisponible de los lotes consumidos se reduce

3. Retira la ganancia a su cuenta bancaria
   → Operaciones → Registrar Retiro → crea R-XXX ligado a V-XXX
   → usdtLibre se reduce

4. Monitorea posición en Dashboard
   → Ve portafolio total, breakeven, PNL latente/realizado

5. Verifica que los fondos on-chain coincidan con el registro
   → On-Chain → escanea wallets → compara con datos locales
```

---

## Features implementadas (Phase 2)

### FIFO automático
- Modo por venta: **FIFO** (default) o **Manual** (radio buttons en el form)
- Preview en tiempo real al tipear BTC + precio — tabla con lotes a consumir, ganancia y ROI por lote
- FIFO consume lotes en cadena (oldest-first) hasta cubrir la cantidad
- Schema: venta FIFO tiene `modo:"fifo"`, `loteId:null`, `lotesConsumidos:[...]`
- Backward compatible: ventas sin `modo` se tratan como `"manual"` en el motor

### Columna Antigüedad en tabla de Lotes
- Muestra días transcurridos desde la fecha de compra de cada lote

### Reporte de Ganancias Realizadas (tab Datos)
- Tabla filtrable por año con todas las ventas: costo base, ganancia, ROI por venta
- Exportable a CSV

### Alertas de Precio BTC (tab Datos + Dashboard)
- El usuario configura un precio objetivo (arriba o abajo del mercado)
- Al precio cruzar el target, dispara una `Notification` del browser
- Persistidas en `btc-alerts-v1` en localStorage (no se exportan al JSON)

---

## Notas para el desarrollador

- **No hay build step.** Es ES Modules puro. Todos los imports son rutas relativas.
- **No hay TypeScript.** El proyecto es vanilla JS intencional.
- **El monolito original** (`btc(wallet).html` y variantes) vive en `OLD/` — gitignored, no se sube al repo público.
- **Para testear:** abrir F12 → Console. Si hay errores de módulos o de APIs, aparecen ahí.
- **GitHub sync** usa un PAT (Personal Access Token) guardado en localStorage, nunca viaja al servidor salvo a la API de GitHub. El token nunca se incluye en exports JSON. Nunca pegar el PAT en la URL de un remoto git (`git remote add origin https://TOKEN@...`) — queda en texto plano en `.git/config`.
