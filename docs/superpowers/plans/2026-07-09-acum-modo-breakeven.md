# Plan de Acumulación — Modo Breakeven Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar un segundo modo al Plan de Acumulación Inteligente (`modules/analisis/analisis.js`) que plantea los niveles de compra escalonada como % de drawdown desde el **breakeven actual** en vez de desde el ATH, más dos extensiones: alerta automática por nivel y una métrica de "mejora vs comprar todo hoy".

**Architecture:** Todo vive en `modules/analisis/analisis.js` (más 2 líneas de import desde `core/api-precio.js` para reusar el sistema de alertas ya existente). `calcAcumPlan(m, cfg)` pasa a ser mode-aware (`cfg.mode: 'ath' | 'breakeven'`), seleccionando `referencePrice` y la lista de niveles (`levelsAth` / `levelsBreakeven`) según el modo. El gate "todo el plan dormido hasta cruzar breakeven" se mantiene solo en modo `ath` — en modo `breakeven` cada nivel se activa individualmente al cruzarlo. Config persiste en el mismo `localStorage['btc-acum-config']`, con migración automática desde el formato viejo (`levels` flat → `levelsAth`).

**Tech Stack:** Vanilla JS ES Modules, sin build step, sin framework de testing. Verificación manual vía `serve.bat` → `http://localhost:8888` → tab Análisis → subtab "📈 Plan de Acumulación", revisando la consola del browser (F12) por errores.

**No existe test runner en este proyecto** (confirmado en `CLAUDE.md`: "No hay build step... Para testear: abrir F12 → Console"). Cada task termina con verificación manual en el browser en vez de un test automatizado, siguiendo el mismo patrón que el plan original (`docs/superpowers/plans/2026-06-04-acumulacion-inteligente.md`).

**Spec:** `docs/superpowers/specs/2026-07-09-acum-modo-breakeven-design.md`

---

## Archivos a modificar

| Archivo | Cambio |
|---|---|
| `modules/analisis/analisis.js` | Todo el trabajo — ver tasks abajo |
| `assets/base.css` | 2 reglas nuevas: `.acum-alert-btn`, ajuste de `.acum-results` a `auto-fit` |

**NO tocar:** `core/engine.js`, `core/store.js`, `modules/dashboard/dashboard.js`. `core/api-precio.js` solo se importa, no se modifica.

---

## Task 1: Config — `mode` + `levelsAth`/`levelsBreakeven` + migración

**Files:**
- Modify: `modules/analisis/analisis.js:7-33` (bloque `ACUM_KEY`/`ACUM_DEF`/`loadAcumConfig`)

- [ ] **Step 1: Reemplazar `ACUM_DEF` y `loadAcumConfig()`**

Buscar este bloque (líneas 7-33):

```js
const ACUM_KEY = 'btc-acum-config';
const ACUM_DEF = {
  ath: 126100,
  btcGoal: 10,
  capitalSource: 'combined', // 'portfolio' | 'onchain' | 'manual' | 'combined'
  capitalManual: 0,
  levels: [
    { drawdown: 10, capitalPct: 5,  active: true  },
    { drawdown: 20, capitalPct: 8,  active: true  },
    { drawdown: 30, capitalPct: 10, active: true  },
    { drawdown: 40, capitalPct: 10, active: true  },
    { drawdown: 50, capitalPct: 12, active: true  },
    { drawdown: 55, capitalPct: 10, active: true  },
    { drawdown: 60, capitalPct: 10, active: true  },
    { drawdown: 65, capitalPct: 12, active: true  },
    { drawdown: 70, capitalPct: 15, active: true  },
    { drawdown: 80, capitalPct: 5,  active: false },
  ],
};

export function loadAcumConfig() {
  try {
    const s = JSON.parse(localStorage.getItem(ACUM_KEY));
    if (s) return { ...ACUM_DEF, ...s, levels: s.levels || ACUM_DEF.levels };
  } catch {}
  return { ...ACUM_DEF, levels: ACUM_DEF.levels.map(l => ({ ...l })) };
}
```

Reemplazar por:

```js
const ACUM_KEY = 'btc-acum-config';
const ACUM_DEF = {
  ath: 126100,
  btcGoal: 10,
  mode: 'ath', // 'ath' | 'breakeven'
  capitalSource: 'combined', // 'portfolio' | 'onchain' | 'manual' | 'combined'
  capitalManual: 0,
  levelsAth: [
    { drawdown: 10, capitalPct: 5,  active: true  },
    { drawdown: 20, capitalPct: 8,  active: true  },
    { drawdown: 30, capitalPct: 10, active: true  },
    { drawdown: 40, capitalPct: 10, active: true  },
    { drawdown: 50, capitalPct: 12, active: true  },
    { drawdown: 55, capitalPct: 10, active: true  },
    { drawdown: 60, capitalPct: 10, active: true  },
    { drawdown: 65, capitalPct: 12, active: true  },
    { drawdown: 70, capitalPct: 15, active: true  },
    { drawdown: 80, capitalPct: 5,  active: false },
  ],
  levelsBreakeven: [
    { drawdown: 5,  capitalPct: 8,  active: true },
    { drawdown: 10, capitalPct: 10, active: true },
    { drawdown: 15, capitalPct: 12, active: true },
    { drawdown: 20, capitalPct: 15, active: true },
    { drawdown: 25, capitalPct: 15, active: true },
    { drawdown: 30, capitalPct: 15, active: true },
    { drawdown: 35, capitalPct: 10, active: true },
    { drawdown: 40, capitalPct: 15, active: true },
  ],
};

export function loadAcumConfig() {
  try {
    const s = JSON.parse(localStorage.getItem(ACUM_KEY));
    if (s) {
      const merged = { ...ACUM_DEF, ...s };
      merged.mode = s.mode === 'breakeven' ? 'breakeven' : 'ath';
      merged.levelsAth = s.levelsAth || s.levels || ACUM_DEF.levelsAth;
      merged.levelsBreakeven = s.levelsBreakeven || ACUM_DEF.levelsBreakeven;
      delete merged.levels;
      return merged;
    }
  } catch {}
  return {
    ...ACUM_DEF,
    levelsAth: ACUM_DEF.levelsAth.map(l => ({ ...l })),
    levelsBreakeven: ACUM_DEF.levelsBreakeven.map(l => ({ ...l })),
  };
}
```

- [ ] **Step 2: Verificar migración en el browser**

Abrir `serve.bat`, ir a `http://localhost:8888`, F12 → Console → correr:

```js
JSON.parse(localStorage.getItem('btc-acum-config'))
```

Si ya tenías un config guardado (`levels` flat), no debería tirar error todavía porque `calcAcumPlan` aún no fue actualizado (Task 2) — este step solo confirma que no hay errores de sintaxis. Expected: la consola no muestra errores rojos al cargar la página (el tab Análisis puede seguir roto hasta Task 2, es esperado).

- [ ] **Step 3: Commit**

```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum config mode + levelsAth/levelsBreakeven with migration"
```

---

## Task 2: `calcAcumPlan(m, cfg)` — mode-aware + métrica de mejora

**Files:**
- Modify: `modules/analisis/analisis.js` (función `calcAcumPlan`, actualmente líneas ~39-90)

- [ ] **Step 1: Reemplazar la función completa**

Buscar (empieza en `export function calcAcumPlan`):

```js
export function calcAcumPlan(m, cfg) {
  const oc = window.ocGlobalData;
  let capitalEfectivo;
  switch (cfg.capitalSource) {
    case 'portfolio': capitalEfectivo = Math.max(0, m.usdtLibre); break;
    case 'onchain':   capitalEfectivo = (oc?.valid || oc?.partial) ? (oc.stableUSD || 0) : 0; break;
    case 'manual':    capitalEfectivo = cfg.capitalManual || 0; break;
    default:          capitalEfectivo = Math.max(0, m.usdtLibre) + (oc?.stableUSD || 0);
  }

  const currentDrawdown = cfg.ath > 0 ? (cfg.ath - m.precio) / cfg.ath * 100 : 0;
  const aboveBreakeven  = !m.breakeven || m.precio >= m.breakeven;

  const levels = cfg.levels.map(l => {
    const targetPrice = cfg.ath * (1 - l.drawdown / 100);
    const usdtAmount  = capitalEfectivo * l.capitalPct / 100;
    const btcAmount   = targetPrice > 0 ? usdtAmount / targetPrice : 0;
    let rowStatus;
    if (!l.active)           rowStatus = 'off';
    else if (aboveBreakeven) rowStatus = 'available';
    else if (targetPrice >= m.precio) rowStatus = 'active';
    else                     rowStatus = 'next';
    return { ...l, targetPrice, usdtAmount, btcAmount, rowStatus };
  });

  const actives      = levels.filter(l => l.active);
  const totalUsdt    = actives.reduce((s, l) => s + l.usdtAmount, 0);
  const totalBtc     = actives.reduce((s, l) => s + l.btcAmount,  0);
  const pctAllocated = actives.reduce((s, l) => s + l.capitalPct, 0);

  const invActiva    = (m.breakeven || 0) * (m.btcDispTotal || 0);
  const btcAfterPlan = (m.btcDispTotal || 0) + totalBtc;
  const blendedBE    = btcAfterPlan > 0 ? (invActiva + totalUsdt) / btcAfterPlan : 0;

  const btcGoalGap    = cfg.btcGoal - btcAfterPlan;
  const avgPlanPrice  = totalBtc > 0 ? totalUsdt / totalBtc : m.precio;
  const capitalNeeded = btcGoalGap > 0 ? btcGoalGap * avgPlanPrice : 0;

  const status = !m.breakeven ? 'no_data'
    : aboveBreakeven ? 'above_breakeven' : 'active';

  const activeLevelIdx = levels.reduce((best, l, i) =>
    l.rowStatus === 'active' && (best === null || l.drawdown > levels[best].drawdown) ? i : best
  , null);

  return {
    capitalEfectivo, currentDrawdown, status, activeLevelIdx,
    levels,
    totals: { usdtPlan: totalUsdt, btcPlan: totalBtc, pctAllocated, activeCount: actives.length },
    blendedBE, btcAfterPlan, btcGoalGap, capitalNeeded,
  };
}
```

Reemplazar por:

```js
export function calcAcumPlan(m, cfg) {
  const oc = window.ocGlobalData;
  let capitalEfectivo;
  switch (cfg.capitalSource) {
    case 'portfolio': capitalEfectivo = Math.max(0, m.usdtLibre); break;
    case 'onchain':   capitalEfectivo = (oc?.valid || oc?.partial) ? (oc.stableUSD || 0) : 0; break;
    case 'manual':    capitalEfectivo = cfg.capitalManual || 0; break;
    default:          capitalEfectivo = Math.max(0, m.usdtLibre) + (oc?.stableUSD || 0);
  }

  const mode = cfg.mode === 'breakeven' ? 'breakeven' : 'ath';
  const referencePrice = mode === 'breakeven' ? (m.breakeven || 0) : cfg.ath;
  const sourceLevels   = mode === 'breakeven' ? cfg.levelsBreakeven : cfg.levelsAth;

  if (mode === 'breakeven' && !m.breakeven) {
    const btcAfterPlan = m.btcDispTotal || 0;
    return {
      mode, capitalEfectivo, currentDrawdown: 0, status: 'no_data', activeLevelIdx: null,
      referencePrice: 0, levels: [],
      totals: { usdtPlan: 0, btcPlan: 0, pctAllocated: 0, activeCount: 0 },
      blendedBE: 0, btcAfterPlan, btcGoalGap: cfg.btcGoal - btcAfterPlan, capitalNeeded: 0,
      beIfNow: 0, improvementPct: 0,
    };
  }

  const currentDrawdown = referencePrice > 0 ? (referencePrice - m.precio) / referencePrice * 100 : 0;
  const aboveBreakeven  = !m.breakeven || m.precio >= m.breakeven; // gate — solo aplica en modo ath

  const levels = sourceLevels.map(l => {
    const targetPrice = referencePrice * (1 - l.drawdown / 100);
    const usdtAmount  = capitalEfectivo * l.capitalPct / 100;
    const btcAmount   = targetPrice > 0 ? usdtAmount / targetPrice : 0;
    let rowStatus;
    if (!l.active)                            rowStatus = 'off';
    else if (mode === 'ath' && aboveBreakeven) rowStatus = 'available';
    else if (targetPrice >= m.precio)          rowStatus = 'active';
    else                                       rowStatus = 'next';
    return { ...l, targetPrice, usdtAmount, btcAmount, rowStatus };
  });

  const actives      = levels.filter(l => l.active);
  const totalUsdt    = actives.reduce((s, l) => s + l.usdtAmount, 0);
  const totalBtc     = actives.reduce((s, l) => s + l.btcAmount,  0);
  const pctAllocated = actives.reduce((s, l) => s + l.capitalPct, 0);

  const invActiva    = (m.breakeven || 0) * (m.btcDispTotal || 0);
  const btcAfterPlan = (m.btcDispTotal || 0) + totalBtc;
  const blendedBE    = btcAfterPlan > 0 ? (invActiva + totalUsdt) / btcAfterPlan : 0;

  const btcGoalGap    = cfg.btcGoal - btcAfterPlan;
  const avgPlanPrice  = totalBtc > 0 ? totalUsdt / totalBtc : m.precio;
  const capitalNeeded = btcGoalGap > 0 ? btcGoalGap * avgPlanPrice : 0;

  // Extensión 2: mejora vs desplegar el mismo monto total (totalUsdt) de una sola vez hoy
  const btcIfNow       = m.precio > 0 ? totalUsdt / m.precio : 0;
  const btcAfterIfNow  = (m.btcDispTotal || 0) + btcIfNow;
  const beIfNow        = btcAfterIfNow > 0 ? (invActiva + totalUsdt) / btcAfterIfNow : 0;
  const improvementPct = (beIfNow > 0 && totalUsdt > 0) ? (beIfNow - blendedBE) / beIfNow * 100 : 0;

  const activeLevelIdx = levels.reduce((best, l, i) =>
    l.rowStatus === 'active' && (best === null || l.drawdown > levels[best].drawdown) ? i : best
  , null);

  let status;
  if (!m.breakeven)      status = 'no_data';
  else if (mode === 'ath') status = aboveBreakeven ? 'above_breakeven' : 'active';
  else                    status = activeLevelIdx !== null ? 'active' : 'waiting';

  return {
    mode, capitalEfectivo, currentDrawdown, status, activeLevelIdx, referencePrice,
    levels,
    totals: { usdtPlan: totalUsdt, btcPlan: totalBtc, pctAllocated, activeCount: actives.length },
    blendedBE, btcAfterPlan, btcGoalGap, capitalNeeded,
    beIfNow, improvementPct,
  };
}
```

- [ ] **Step 2: Verificar en consola del browser**

Con `serve.bat` corriendo, F12 → Console:

```js
import('./modules/analisis/analisis.js').then(m => {
  const cfg = m.loadAcumConfig();
  console.log('mode:', cfg.mode, 'levelsAth:', cfg.levelsAth.length, 'levelsBreakeven:', cfg.levelsBreakeven.length);
});
```

Expected: `mode: ath levelsAth: 10 levelsBreakeven: 8` sin errores.

- [ ] **Step 3: Commit**

```bash
git add modules/analisis/analisis.js
git commit -m "feat: calcAcumPlan mode-aware (ath/breakeven) + mejora vs comprar hoy"
```

---

## Task 3: `_acumStatusHTML` — selector de modo + labels dinámicos

**Files:**
- Modify: `modules/analisis/analisis.js` (función `_acumStatusHTML`, actualmente líneas ~92-137)

- [ ] **Step 1: Reemplazar la función completa**

Buscar (empieza en `function _acumStatusHTML`):

```js
function _acumStatusHTML(m, cfg, plan) {
  const ddStr = plan.currentDrawdown > 0
    ? `−${plan.currentDrawdown.toFixed(1)}%`
    : `+${Math.abs(plan.currentDrawdown).toFixed(1)}% sobre ATH`;
  const statusColor = plan.status === 'active' ? 'green' : 'amber';
  const statusText  = plan.status === 'above_breakeven'
    ? `⚠️ Precio sobre breakeven (${fu(m.breakeven)}). Activación al bajar de ${fu(m.breakeven)}.`
    : plan.status === 'active'
    ? `✓ Bajo breakeven — nivel ${plan.activeLevelIdx !== null ? cfg.levels[plan.activeLevelIdx].drawdown + '% activo' : 'activo'}`
    : '— Portafolio sin datos de breakeven';
  const btcProg = cfg.btcGoal > 0 ? Math.min(100, (m.btcDispTotal / cfg.btcGoal) * 100).toFixed(1) : 0;
  const srcLabels = { portfolio: 'Portafolio', onchain: 'On-chain', manual: 'Manual', combined: 'Combinado' };
  const manualInput = cfg.capitalSource === 'manual'
    ? `<div style="margin-top:7px"><input class="acum-cfg-input" type="number" value="${cfg.capitalManual || 0}" placeholder="USDT" style="width:110px" onchange="acumSetCapitalManual(this.value)"></div>`
    : '';
  return `
  <div class="acum-status-grid">
    <div class="acum-status-card">
      <div class="acum-sc-label">Drawdown desde ATH</div>
      <div class="acum-sc-value" style="color:var(--gold)">${ddStr}</div>
      <div class="acum-sc-sub">ATH referencia: ${fu(cfg.ath)}</div>
    </div>
    <div class="acum-status-card ${statusColor}">
      <div class="acum-sc-label">Estado del sistema</div>
      <div class="acum-sc-value" style="font-size:11px;line-height:1.4;color:${plan.status === 'active' ? 'var(--green)' : 'var(--gold)'}">${statusText}</div>
    </div>
    <div class="acum-status-card">
      <div class="acum-sc-label">Capital disponible</div>
      <div class="acum-sc-value" style="color:var(--blue)">${fu(plan.capitalEfectivo)}</div>
      <div class="acum-source-row">
        ${['portfolio','onchain','manual','combined'].map(s =>
          `<button class="acum-source-btn${cfg.capitalSource===s?' active':''}" onclick="acumSetCapitalSource('${s}')">${srcLabels[s]}</button>`
        ).join('')}
      </div>
      ${manualInput}
    </div>
    <div class="acum-status-card">
      <div class="acum-sc-label">Progreso al objetivo</div>
      <div class="acum-sc-value">${fbtc(m.btcDispTotal)} <span style="color:var(--muted);font-size:11px">/ ${cfg.btcGoal} ₿</span></div>
      <div style="margin-top:8px;height:4px;background:rgba(255,255,255,.07);border-radius:2px;overflow:hidden">
        <div style="height:100%;width:${btcProg}%;background:var(--green);border-radius:2px"></div>
      </div>
      <div class="acum-sc-sub" style="margin-top:4px">Faltan ${fbtc(Math.max(0, cfg.btcGoal - m.btcDispTotal))}</div>
    </div>
  </div>`;
}
```

Reemplazar por:

```js
function _acumStatusHTML(m, cfg, plan) {
  const mode = plan.mode === 'breakeven' ? 'breakeven' : 'ath';
  const refLabel = mode === 'breakeven' ? 'tu breakeven' : 'ATH';
  const ddStr = plan.currentDrawdown > 0
    ? `−${plan.currentDrawdown.toFixed(1)}%`
    : `+${Math.abs(plan.currentDrawdown).toFixed(1)}% sobre ${refLabel}`;
  const statusColor = plan.status === 'active' ? 'green' : 'amber';

  let statusText;
  if (plan.status === 'no_data') {
    statusText = '— Portafolio sin datos de breakeven';
  } else if (plan.status === 'above_breakeven') {
    statusText = `⚠️ Precio sobre breakeven (${fu(m.breakeven)}). Activación al bajar de ${fu(m.breakeven)}.`;
  } else if (plan.status === 'active') {
    const lvl = plan.activeLevelIdx !== null ? plan.levels[plan.activeLevelIdx] : null;
    statusText = lvl ? `✓ Nivel −${lvl.drawdown}% activo` : '✓ Bajo breakeven';
  } else {
    const next = plan.levels.filter(l => l.rowStatus === 'next').sort((a, b) => a.drawdown - b.drawdown)[0];
    statusText = next
      ? `— Esperando caída. Próximo nivel −${next.drawdown}% en ${fu(next.targetPrice)}`
      : '— Sin niveles configurados';
  }

  const btcProg = cfg.btcGoal > 0 ? Math.min(100, (m.btcDispTotal / cfg.btcGoal) * 100).toFixed(1) : 0;
  const srcLabels = { portfolio: 'Portafolio', onchain: 'On-chain', manual: 'Manual', combined: 'Combinado' };
  const manualInput = cfg.capitalSource === 'manual'
    ? `<div style="margin-top:7px"><input class="acum-cfg-input" type="number" value="${cfg.capitalManual || 0}" placeholder="USDT" style="width:110px" onchange="acumSetCapitalManual(this.value)"></div>`
    : '';
  const ddLabel = mode === 'breakeven' ? 'Drawdown desde tu breakeven' : 'Drawdown desde ATH';
  const ddSub   = mode === 'breakeven' ? `Breakeven actual: ${fu(m.breakeven || 0)}` : `ATH referencia: ${fu(cfg.ath)}`;
  const modeSwitcher = `
    <div class="acum-source-row" style="margin-top:8px">
      <button class="acum-source-btn${mode === 'ath' ? ' active' : ''}" onclick="acumSetMode('ath')">Desde ATH</button>
      <button class="acum-source-btn${mode === 'breakeven' ? ' active' : ''}" onclick="acumSetMode('breakeven')">Desde Breakeven</button>
    </div>`;
  return `
  <div class="acum-status-grid">
    <div class="acum-status-card">
      <div class="acum-sc-label">${ddLabel}</div>
      <div class="acum-sc-value" style="color:var(--gold)">${ddStr}</div>
      <div class="acum-sc-sub">${ddSub}</div>
      ${modeSwitcher}
    </div>
    <div class="acum-status-card ${statusColor}">
      <div class="acum-sc-label">Estado del sistema</div>
      <div class="acum-sc-value" style="font-size:11px;line-height:1.4;color:${plan.status === 'active' ? 'var(--green)' : 'var(--gold)'}">${statusText}</div>
    </div>
    <div class="acum-status-card">
      <div class="acum-sc-label">Capital disponible</div>
      <div class="acum-sc-value" style="color:var(--blue)">${fu(plan.capitalEfectivo)}</div>
      <div class="acum-source-row">
        ${['portfolio','onchain','manual','combined'].map(s =>
          `<button class="acum-source-btn${cfg.capitalSource===s?' active':''}" onclick="acumSetCapitalSource('${s}')">${srcLabels[s]}</button>`
        ).join('')}
      </div>
      ${manualInput}
    </div>
    <div class="acum-status-card">
      <div class="acum-sc-label">Progreso al objetivo</div>
      <div class="acum-sc-value">${fbtc(m.btcDispTotal)} <span style="color:var(--muted);font-size:11px">/ ${cfg.btcGoal} ₿</span></div>
      <div style="margin-top:8px;height:4px;background:rgba(255,255,255,.07);border-radius:2px;overflow:hidden">
        <div style="height:100%;width:${btcProg}%;background:var(--green);border-radius:2px"></div>
      </div>
      <div class="acum-sc-sub" style="margin-top:4px">Faltan ${fbtc(Math.max(0, cfg.btcGoal - m.btcDispTotal))}</div>
    </div>
  </div>`;
}
```

- [ ] **Step 2: Commit**

```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum status card mode selector + dynamic labels"
```

---

## Task 4: `_acumCfgHTML` — referencia mode-aware + iterar `plan.levels`

**Files:**
- Modify: `modules/analisis/analisis.js` (función `_acumCfgHTML`, actualmente líneas ~196-245)

- [ ] **Step 1: Reemplazar la función completa**

Buscar (empieza en `function _acumCfgHTML`):

```js
function _acumCfgHTML(cfg, plan) {
  const pct = plan.totals.pctAllocated;
  const allocClass = pct > 100 ? 'over' : pct > 90 ? 'warn' : '';
  const allocColor = pct > 100 ? 'var(--red)' : pct > 90 ? 'var(--gold)' : 'var(--green)';
  const nOptions = [3, 4, 5, 6, 8, 10];
  const levelRows = cfg.levels.map((l, i) => `
    <tr>
      <td><input class="acum-level-input" type="number" min="1" max="99" value="${l.drawdown}"
          onchange="acumUpdateLevelDrawdown(${i}, this.value)">%</td>
      <td>${fu(cfg.ath * (1 - l.drawdown / 100))}</td>
      <td><input class="acum-level-input" type="number" min="0" max="100" value="${l.capitalPct}"
          onchange="acumUpdateLevelPct(${i}, this.value)">%</td>
      <td>
        <label class="acum-toggle" onclick="acumToggleLevel(${i})">
          <span class="acum-toggle-track${l.active ? ' on' : ''}"><span class="acum-toggle-dot"></span></span>
          ${l.active ? 'On' : 'Off'}
        </label>
      </td>
      <td><button class="acum-remove-btn" onclick="acumRemoveLevel(${i})">×</button></td>
    </tr>`).join('');
  return `
  <div class="acum-cfg-row">
    <span class="acum-cfg-label">ATH referencia</span>
    <input class="acum-cfg-input" type="number" value="${cfg.ath}" onchange="acumSetAth(this.value)">
  </div>
  <div class="acum-cfg-row">
    <span class="acum-cfg-label">Objetivo BTC</span>
    <input class="acum-cfg-input" type="number" value="${cfg.btcGoal}" onchange="acumSetGoal(this.value)">
  </div>
  <div class="acum-cfg-row">
    <span class="acum-cfg-label">Nro. de niveles</span>
    <div class="acum-n-pills">
      ${nOptions.map(n => `<button class="acum-n-pill${cfg.levels.length === n ? ' active' : ''}" onclick="acumSetNumLevels(${n})">${n}</button>`).join('')}
    </div>
  </div>
  <div class="acum-alloc-bar-wrap">
    <div class="acum-alloc-label">
      <span>Capital asignado</span>
      <span style="color:${allocColor};font-weight:700">${pct}% — ${fu(plan.totals.usdtPlan)}</span>
    </div>
    <div class="acum-alloc-track">
      <div class="acum-alloc-fill ${allocClass}" style="width:${Math.min(100, pct)}%"></div>
    </div>
  </div>
  <table class="acum-levels-table">
    <thead><tr><th>Drawdown %</th><th>Precio objetivo</th><th>% Capital</th><th>Activo</th><th></th></tr></thead>
    <tbody>${levelRows}</tbody>
  </table>
  <button class="btn btn-outline" style="margin-top:10px;font-size:10px" onclick="acumAddLevel()">+ Agregar nivel</button>`;
}
```

Reemplazar por:

```js
function _acumCfgHTML(cfg, plan) {
  const pct = plan.totals.pctAllocated;
  const allocClass = pct > 100 ? 'over' : pct > 90 ? 'warn' : '';
  const allocColor = pct > 100 ? 'var(--red)' : pct > 90 ? 'var(--gold)' : 'var(--green)';
  const nOptions = [3, 4, 5, 6, 8, 10];
  const levelRows = plan.levels.map((l, i) => `
    <tr>
      <td><input class="acum-level-input" type="number" min="1" max="99" value="${l.drawdown}"
          onchange="acumUpdateLevelDrawdown(${i}, this.value)">%</td>
      <td>${fu(l.targetPrice)}</td>
      <td><input class="acum-level-input" type="number" min="0" max="100" value="${l.capitalPct}"
          onchange="acumUpdateLevelPct(${i}, this.value)">%</td>
      <td>
        <label class="acum-toggle" onclick="acumToggleLevel(${i})">
          <span class="acum-toggle-track${l.active ? ' on' : ''}"><span class="acum-toggle-dot"></span></span>
          ${l.active ? 'On' : 'Off'}
        </label>
      </td>
      <td><button class="acum-remove-btn" onclick="acumRemoveLevel(${i})">×</button></td>
    </tr>`).join('');
  const refRow = plan.mode === 'breakeven'
    ? `<div class="acum-cfg-row">
        <span class="acum-cfg-label">Breakeven actual</span>
        <span style="color:var(--gold);font-weight:700">${fu(plan.referencePrice)}</span>
        <span style="color:var(--muted);font-size:10px">automático, según lotes activos</span>
      </div>`
    : `<div class="acum-cfg-row">
        <span class="acum-cfg-label">ATH referencia</span>
        <input class="acum-cfg-input" type="number" value="${cfg.ath}" onchange="acumSetAth(this.value)">
      </div>`;
  return `
  ${refRow}
  <div class="acum-cfg-row">
    <span class="acum-cfg-label">Objetivo BTC</span>
    <input class="acum-cfg-input" type="number" value="${cfg.btcGoal}" onchange="acumSetGoal(this.value)">
  </div>
  <div class="acum-cfg-row">
    <span class="acum-cfg-label">Nro. de niveles</span>
    <div class="acum-n-pills">
      ${nOptions.map(n => `<button class="acum-n-pill${plan.levels.length === n ? ' active' : ''}" onclick="acumSetNumLevels(${n})">${n}</button>`).join('')}
    </div>
  </div>
  <div class="acum-alloc-bar-wrap">
    <div class="acum-alloc-label">
      <span>Capital asignado</span>
      <span style="color:${allocColor};font-weight:700">${pct}% — ${fu(plan.totals.usdtPlan)}</span>
    </div>
    <div class="acum-alloc-track">
      <div class="acum-alloc-fill ${allocClass}" style="width:${Math.min(100, pct)}%"></div>
    </div>
  </div>
  <table class="acum-levels-table">
    <thead><tr><th>Drawdown %</th><th>Precio objetivo</th><th>% Capital</th><th>Activo</th><th></th></tr></thead>
    <tbody>${levelRows}</tbody>
  </table>
  <button class="btn btn-outline" style="margin-top:10px;font-size:10px" onclick="acumAddLevel()">+ Agregar nivel</button>`;
}
```

- [ ] **Step 2: Commit**

```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum config panel mode-aware reference row"
```

---

## Task 5: Window globals — `_levelsKey` + redirigir mutators + `acumSetMode`

**Files:**
- Modify: `modules/analisis/analisis.js` (bloque de window globals, actualmente líneas ~570-667)

- [ ] **Step 1: Agregar el helper `_levelsKey` justo antes de `window.acumToggleGuide`**

Buscar:

```js
window.acumToggleGuide = function() {
```

Insertar antes:

```js
function _levelsKey(cfg) {
  return cfg.mode === 'breakeven' ? 'levelsBreakeven' : 'levelsAth';
}

window.acumSetMode = function(mode) {
  const cfg = loadAcumConfig();
  cfg.mode = mode === 'breakeven' ? 'breakeven' : 'ath';
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumToggleGuide = function() {
```

- [ ] **Step 2: Reemplazar `acumSetNumLevels`, `acumToggleLevel`, `acumUpdateLevelDrawdown`, `acumUpdateLevelPct`, `acumRemoveLevel`, `acumAddLevel`**

Buscar (bloque completo, en orden):

```js
window.acumSetNumLevels = function(n) {
  const cfg = loadAcumConfig();
  if (cfg.levels.length < n) {
    while (cfg.levels.length < n) {
      const last = cfg.levels[cfg.levels.length - 1] || { drawdown: 0, capitalPct: 5 };
      const newDrawdown = Math.min(99, last.drawdown + 5);
      cfg.levels.push({ drawdown: newDrawdown, capitalPct: 5, active: true });
    }
  } else {
    cfg.levels = cfg.levels.slice(0, n);
  }
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumToggleLevel = function(idx) {
  const cfg = loadAcumConfig();
  if (!cfg.levels[idx]) return;
  cfg.levels[idx].active = !cfg.levels[idx].active;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumUpdateLevelDrawdown = function(idx, value) {
  const v = parseInt(value, 10);
  if (!v || v <= 0 || v >= 100) return;
  const cfg = loadAcumConfig();
  if (!cfg.levels[idx]) return;
  cfg.levels[idx].drawdown = v;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumUpdateLevelPct = function(idx, value) {
  const v = parseFloat(value);
  if (isNaN(v) || v < 0) return;
  const cfg = loadAcumConfig();
  if (!cfg.levels[idx]) return;
  cfg.levels[idx].capitalPct = v;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumRemoveLevel = function(idx) {
  const cfg = loadAcumConfig();
  cfg.levels.splice(idx, 1);
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumAddLevel = function() {
  const cfg = loadAcumConfig();
  const last = cfg.levels[cfg.levels.length - 1] || { drawdown: 0, capitalPct: 5 };
  const newDrawdown = Math.min(99, last.drawdown + 5);
  cfg.levels.push({ drawdown: newDrawdown, capitalPct: 5, active: true });
  saveAcumConfig(cfg);
  _acumRefresh();
};
```

Reemplazar por:

```js
window.acumSetNumLevels = function(n) {
  const cfg = loadAcumConfig();
  const key = _levelsKey(cfg);
  const arr = cfg[key];
  if (arr.length < n) {
    while (arr.length < n) {
      const last = arr[arr.length - 1] || { drawdown: 0, capitalPct: 5 };
      const newDrawdown = Math.min(99, last.drawdown + 5);
      arr.push({ drawdown: newDrawdown, capitalPct: 5, active: true });
    }
  } else {
    cfg[key] = arr.slice(0, n);
  }
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumToggleLevel = function(idx) {
  const cfg = loadAcumConfig();
  const key = _levelsKey(cfg);
  if (!cfg[key][idx]) return;
  cfg[key][idx].active = !cfg[key][idx].active;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumUpdateLevelDrawdown = function(idx, value) {
  const v = parseInt(value, 10);
  if (!v || v <= 0 || v >= 100) return;
  const cfg = loadAcumConfig();
  const key = _levelsKey(cfg);
  if (!cfg[key][idx]) return;
  cfg[key][idx].drawdown = v;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumUpdateLevelPct = function(idx, value) {
  const v = parseFloat(value);
  if (isNaN(v) || v < 0) return;
  const cfg = loadAcumConfig();
  const key = _levelsKey(cfg);
  if (!cfg[key][idx]) return;
  cfg[key][idx].capitalPct = v;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumRemoveLevel = function(idx) {
  const cfg = loadAcumConfig();
  const key = _levelsKey(cfg);
  cfg[key].splice(idx, 1);
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumAddLevel = function() {
  const cfg = loadAcumConfig();
  const key = _levelsKey(cfg);
  const last = cfg[key][cfg[key].length - 1] || { drawdown: 0, capitalPct: 5 };
  const newDrawdown = Math.min(99, last.drawdown + 5);
  cfg[key].push({ drawdown: newDrawdown, capitalPct: 5, active: true });
  saveAcumConfig(cfg);
  _acumRefresh();
};
```

- [ ] **Step 3: Verificar en el browser**

`serve.bat` → tab Análisis → subtab "📈 Plan de Acumulación". Clickear "⚙ Configurar", clickear "Desde Breakeven" en el card de drawdown. Expected: la tabla de niveles cambia a los 8 niveles breakeven (−5% a −40%), el input "ATH referencia" desaparece y se reemplaza por "Breakeven actual: $X".

- [ ] **Step 4: Commit**

```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum window globals mode-aware level mutators + acumSetMode"
```

---

## Task 6: Guía — párrafo de los dos modos

**Files:**
- Modify: `modules/analisis/analisis.js` (función `_guideHTML`, actualmente líneas ~247-284)

- [ ] **Step 1: Insertar un párrafo nuevo después de "Zona de activación"**

Buscar:

```js
      <div style="color:var(--text);font-weight:600;margin:10px 0 4px">Zona de activación</div>
      <p>El plan se activa solo cuando el precio está <strong style="color:var(--gold)">por debajo de tu Breakeven</strong>. Si el precio supera el breakeven, todos los niveles cambian a estado "DISPONIBLE" (no se ejecuta nada aún). Esto evita comprar en zona de ganancias cuando no es necesario.</p>
```

Reemplazar por:

```js
      <div style="color:var(--text);font-weight:600;margin:10px 0 4px">Zona de activación</div>
      <p>El plan se activa solo cuando el precio está <strong style="color:var(--gold)">por debajo de tu Breakeven</strong>. Si el precio supera el breakeven, todos los niveles cambian a estado "DISPONIBLE" (no se ejecuta nada aún). Esto evita comprar en zona de ganancias cuando no es necesario.</p>

      <div style="color:var(--text);font-weight:600;margin:10px 0 4px">Modo ATH vs Modo Breakeven</div>
      <p><strong style="color:var(--gold)">Desde ATH</strong>: los niveles se miden como % de caída desde tu máximo histórico configurado — pensado para grandes caídas de ciclo. <strong style="color:var(--gold)">Desde Breakeven</strong>: los niveles se miden como % de caída desde tu costo promedio actual — una grilla más ajustada para seguir promediando cerca de tu posición real. En este modo no hay "zona de activación" separada: cada nivel ya está definido bajo tu breakeven, así que se activa apenas el precio lo cruza.</p>
```

- [ ] **Step 2: Commit**

```bash
git add modules/analisis/analisis.js
git commit -m "docs: acum guide explains ath vs breakeven mode"
```

---

## Task 7: Extensión 1 — botón de alerta por nivel

**Files:**
- Modify: `modules/analisis/analisis.js:1-2` (imports)
- Modify: `modules/analisis/analisis.js` (función `_acumTableHTML`, actualmente líneas ~139-168)
- Modify: `modules/analisis/analisis.js` (bloque de window globals, después de `acumSetMode`)

- [ ] **Step 1: Actualizar imports**

Buscar (líneas 1-2):

```js
import { getMetrics } from '../../core/engine.js';
import { fu, fbtc, fpct } from '../../core/utils.js';
```

Reemplazar por:

```js
import { getMetrics } from '../../core/engine.js';
import { fu, fbtc, fpct, sN } from '../../core/utils.js';
import { getAlertas, saveAlertas } from '../../core/api-precio.js';
```

- [ ] **Step 2: Agregar el botón de alerta en `_acumTableHTML`**

Buscar (función completa):

```js
function _acumTableHTML(plan) {
  const rowClass = { active: 'acum-row-active', next: 'acum-row-next', available: 'acum-row-available', off: 'acum-row-off' };
  const badge    = { active: '● ACTIVO', next: '◎ PRÓXIMO', available: '○ DISPONIBLE', off: '✗ INACTIVO' };
  const rows = plan.levels.map((l, i) => `
    <tr class="${rowClass[l.rowStatus] || ''}">
      <td style="color:var(--muted)">${i + 1}</td>
      <td style="color:var(--gold);font-weight:600">−${l.drawdown}%</td>
      <td style="color:var(--gold)">${fu(l.targetPrice)}</td>
      <td style="color:var(--muted)">${l.capitalPct}%</td>
      <td style="color:var(--green);font-weight:600">${fu(l.usdtAmount)}</td>
      <td style="color:var(--blue)">${fbtc(l.btcAmount)}</td>
      <td><span class="acum-badge ${l.rowStatus}">${badge[l.rowStatus]}</span></td>
    </tr>`).join('');
```

Reemplazar por:

```js
function _acumTableHTML(plan) {
  const rowClass = { active: 'acum-row-active', next: 'acum-row-next', available: 'acum-row-available', off: 'acum-row-off' };
  const badge    = { active: '● ACTIVO', next: '◎ PRÓXIMO', available: '○ DISPONIBLE', off: '✗ INACTIVO' };
  const rows = plan.levels.map((l, i) => {
    const alertBtn = (l.rowStatus === 'next' || l.rowStatus === 'available')
      ? `<button class="acum-alert-btn" onclick="acumCreateAlert(${i})" title="Crear alerta en ${fu(l.targetPrice)}">🔔</button>`
      : '';
    return `
    <tr class="${rowClass[l.rowStatus] || ''}">
      <td style="color:var(--muted)">${i + 1}</td>
      <td style="color:var(--gold);font-weight:600">−${l.drawdown}%</td>
      <td style="color:var(--gold)">${fu(l.targetPrice)}</td>
      <td style="color:var(--muted)">${l.capitalPct}%</td>
      <td style="color:var(--green);font-weight:600">${fu(l.usdtAmount)}</td>
      <td style="color:var(--blue)">${fbtc(l.btcAmount)}</td>
      <td><span class="acum-badge ${l.rowStatus}">${badge[l.rowStatus]}</span>${alertBtn}</td>
    </tr>`;
  }).join('');
```

(El resto de la función — `const t = plan.totals; return ...` — no cambia.)

- [ ] **Step 3: Agregar `window.acumCreateAlert`**

Buscar (ya insertado en Task 5, justo antes de `window.acumToggleGuide`):

```js
window.acumSetMode = function(mode) {
  const cfg = loadAcumConfig();
  cfg.mode = mode === 'breakeven' ? 'breakeven' : 'ath';
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumToggleGuide = function() {
```

Insertar entre ambas:

```js
window.acumSetMode = function(mode) {
  const cfg = loadAcumConfig();
  cfg.mode = mode === 'breakeven' ? 'breakeven' : 'ath';
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumCreateAlert = function(idx) {
  const m = getMetrics();
  if (!m) return;
  const cfg  = loadAcumConfig();
  const plan = calcAcumPlan(m, cfg);
  const lvl  = plan.levels[idx];
  if (!lvl) return;

  const alertas = getAlertas();
  const dup = alertas.some(a => !a.disparada && a.tipo === 'below' && Math.abs(a.precio - lvl.targetPrice) < 0.01);
  if (dup) { sN('Ya existe una alerta en ese precio', 'warn'); return; }

  const create = () => {
    alertas.push({ id: 'A-' + Date.now(), precio: lvl.targetPrice, tipo: 'below', disparada: false, ts: Date.now() });
    saveAlertas(alertas);
    sN(`Alerta creada en ${fu(lvl.targetPrice)}`, 'ok');
  };
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    Notification.requestPermission().then(create);
  } else {
    create();
  }
};

window.acumToggleGuide = function() {
```

- [ ] **Step 4: Verificar en el browser**

Tab Análisis → subtab Acumulación → clickear 🔔 en una fila PRÓXIMO o DISPONIBLE. Expected: toast "Alerta creada en $X" (usar `sN`, ver `#toast` en `index.html`). Ir a tab Datos → sección Alertas → confirmar que aparece la alerta nueva con el precio correcto. Clickear 🔔 de nuevo en la misma fila → toast "Ya existe una alerta en ese precio", no se duplica.

- [ ] **Step 5: Commit**

```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum crear alerta de precio por nivel"
```

---

## Task 8: Extensión 2 — card "Mejora vs comprar todo hoy"

**Files:**
- Modify: `modules/analisis/analisis.js` (función `_acumResultsHTML`, actualmente líneas ~170-194)

- [ ] **Step 1: Reemplazar la función completa**

Buscar:

```js
function _acumResultsHTML(m, cfg, plan) {
  const gapClass = plan.btcGoalGap > 0 ? 'gap' : 'surplus';
  const gapContent = plan.btcGoalGap > 0
    ? `<div class="acum-result-value" style="color:var(--red)">${fu(plan.capitalNeeded)}</div>
       <div class="acum-result-sub">para llegar a ${cfg.btcGoal} ₿ (+${fbtc(plan.btcGoalGap)} ₿ faltantes)</div>`
    : `<div class="acum-result-value" style="color:var(--green)">Objetivo cubierto</div>
       <div class="acum-result-sub">Superávit ${fbtc(Math.abs(plan.btcGoalGap))} ₿</div>`;
  return `
  <div class="acum-results">
    <div class="acum-result-card">
      <div class="acum-result-label">BTC acumulado (plan completo)</div>
      <div class="acum-result-value" style="color:var(--blue)">${fbtc(plan.btcAfterPlan)}</div>
      <div class="acum-result-sub">actual + todos los niveles activos</div>
    </div>
    <div class="acum-result-card">
      <div class="acum-result-label">Breakeven blended resultante</div>
      <div class="acum-result-value" style="color:var(--gold)">${fu(plan.blendedBE)}</div>
      <div class="acum-result-sub">vs breakeven actual ${fu(m.breakeven)}</div>
    </div>
    <div class="acum-result-card ${gapClass}">
      <div class="acum-result-label">Capital adicional para objetivo</div>
      ${gapContent}
    </div>
  </div>`;
}
```

Reemplazar por:

```js
function _acumResultsHTML(m, cfg, plan) {
  const gapClass = plan.btcGoalGap > 0 ? 'gap' : 'surplus';
  const gapContent = plan.btcGoalGap > 0
    ? `<div class="acum-result-value" style="color:var(--red)">${fu(plan.capitalNeeded)}</div>
       <div class="acum-result-sub">para llegar a ${cfg.btcGoal} ₿ (+${fbtc(plan.btcGoalGap)} ₿ faltantes)</div>`
    : `<div class="acum-result-value" style="color:var(--green)">Objetivo cubierto</div>
       <div class="acum-result-sub">Superávit ${fbtc(Math.abs(plan.btcGoalGap))} ₿</div>`;
  const improvCard = plan.totals.usdtPlan > 0
    ? `<div class="acum-result-card">
        <div class="acum-result-label">Mejora vs comprar todo hoy</div>
        <div class="acum-result-value" style="color:${plan.improvementPct > 0 ? 'var(--green)' : 'var(--muted)'}">
          ${plan.improvementPct > 0 ? '−' + plan.improvementPct.toFixed(2) + '%' : 'Sin diferencia'}
        </div>
        <div class="acum-result-sub">${fu(plan.blendedBE)} escalonado vs ${fu(plan.beIfNow)} de una vez</div>
      </div>`
    : '';
  return `
  <div class="acum-results">
    <div class="acum-result-card">
      <div class="acum-result-label">BTC acumulado (plan completo)</div>
      <div class="acum-result-value" style="color:var(--blue)">${fbtc(plan.btcAfterPlan)}</div>
      <div class="acum-result-sub">actual + todos los niveles activos</div>
    </div>
    <div class="acum-result-card">
      <div class="acum-result-label">Breakeven blended resultante</div>
      <div class="acum-result-value" style="color:var(--gold)">${fu(plan.blendedBE)}</div>
      <div class="acum-result-sub">vs breakeven actual ${fu(m.breakeven)}</div>
    </div>
    <div class="acum-result-card ${gapClass}">
      <div class="acum-result-label">Capital adicional para objetivo</div>
      ${gapContent}
    </div>
    ${improvCard}
  </div>`;
}
```

- [ ] **Step 2: Commit**

```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum resultados incluye mejora vs comprar todo hoy"
```

---

## Task 9: CSS — botón de alerta + grid de resultados a `auto-fit`

**Files:**
- Modify: `assets/base.css` (sección `/* ── Acumulación Inteligente ── */`)

- [ ] **Step 1: Ajustar el grid de `.acum-results`**

Buscar:

```css
.acum-results { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 14px 0; }
```

Reemplazar por:

```css
.acum-results { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 14px 0; }
```

- [ ] **Step 2: Agregar `.acum-alert-btn`**

Buscar:

```css
.acum-badge.off       { background: rgba(107,143,168,.08); color: var(--muted2); }
```

Insertar después:

```css
.acum-badge.off       { background: rgba(107,143,168,.08); color: var(--muted2); }
.acum-alert-btn { background: none; border: none; color: var(--muted); cursor: pointer; font-size: 11px; margin-left: 6px; padding: 0 2px; }
.acum-alert-btn:hover { color: var(--gold); }
```

- [ ] **Step 3: Verificar visualmente**

`serve.bat` → tab Análisis → subtab Acumulación. Expected: el panel de Resultados muestra 4 cards (o 3+1 con wrap a 2×2 en pantalla angosta), la 4ª card "Mejora vs comprar todo hoy" solo aparece si hay niveles activos con capital asignado. El botón 🔔 se ve alineado a la derecha del badge de estado en las filas PRÓXIMO/DISPONIBLE.

- [ ] **Step 4: Commit**

```bash
git add assets/base.css
git commit -m "feat: acum CSS para boton de alerta y grid de resultados auto-fit"
```

---

## Task 10: Verificación manual completa (ambos modos)

**Files:** ninguno — solo QA manual, sin commit si todo pasa.

- [ ] **Step 1:** `serve.bat` → `http://localhost:8888` → tab Análisis → subtab "📈 Plan de Acumulación". F12 → Console abierta, sin errores rojos al cargar.

- [ ] **Step 2 — Modo ATH (comportamiento preexistente, no debe haber roto nada):**
  - Card 1 dice "Drawdown desde ATH" con sub "ATH referencia: $X"
  - Botón "Desde ATH" resaltado, "Desde Breakeven" no
  - Tabla muestra los 10 niveles ATH originales (10% a 80%)
  - Si el precio actual está sobre tu breakeven: todas las filas dicen "○ DISPONIBLE" y el card de Estado muestra el mensaje de warning con el breakeven

- [ ] **Step 3 — Cambiar a Modo Breakeven:**
  - Clickear "Desde Breakeven"
  - Card 1 pasa a "Drawdown desde tu breakeven" con sub "Breakeven actual: $X"
  - Tabla cambia a los 8 niveles nuevos (−5% a −40%)
  - Ninguna fila muestra "○ DISPONIBLE" (ese estado ya no existe en este modo) — solo ACTIVO/PRÓXIMO/INACTIVO
  - Panel de Config: el input "ATH referencia" desaparece, aparece "Breakeven actual: $X — automático"

- [ ] **Step 4 — Extensión 1 (alertas):** clickear 🔔 en una fila PRÓXIMO → toast de confirmación → verificar en tab Datos que la alerta se creó con el precio correcto. Clickear 🔔 de nuevo en la misma fila → toast de "ya existe".

- [ ] **Step 5 — Extensión 2 (mejora):** con al menos un nivel activo con capitalPct > 0, confirmar que aparece la 4ª card "Mejora vs comprar todo hoy" con un % o "Sin diferencia", y que el sub muestra ambos breakeven comparados.

- [ ] **Step 6 — Persistencia:** recargar la página (F5). Confirmar que el modo elegido (`breakeven`) y los niveles editados se mantienen (leídos de `localStorage['btc-acum-config']`).

- [ ] **Step 7 — Dashboard KPI:** ir a tab Dashboard, confirmar que la card "Plan Acumulación" sigue funcionando sin errores en consola (usa `loadAcumConfig`/`calcAcumPlan` sin cambios en `dashboard.js`).

- [ ] **Step 8 — Volver a modo ATH:** clickear "Desde ATH" de nuevo, confirmar que los niveles ATH originales (con cualquier edición previa) siguen intactos — no se pisaron con los de breakeven.

---

## Self-Review

**Spec coverage:**
- ✓ `mode: 'ath'|'breakeven'` + `levelsAth`/`levelsBreakeven` (Task 1)
- ✓ Migración desde `levels` flat (Task 1)
- ✓ `calcAcumPlan` mode-aware, gate solo en ath, status `waiting` nuevo (Task 2)
- ✓ Card 1 dinámico + selector de modo (Task 3)
- ✓ Panel de config: referencia editable/read-only por modo, tabla itera `plan.levels` (Task 4)
- ✓ Window globals redirigidos a `cfg[_levelsKey(cfg)]` + `acumSetMode` (Task 5)
- ✓ Guía actualizada (Task 6)
- ✓ Extensión 1 — alerta por nivel, con dedupe (Task 7)
- ✓ Extensión 2 — métrica de mejora (Task 8)
- ✓ CSS nuevo (Task 9)
- ✓ QA manual ambos modos + persistencia + dashboard (Task 10)

**Placeholder scan:** ninguno — todo el código en cada task es completo y copiable tal cual.

**Type/nombre consistency:**
- `calcAcumPlan` retorna `{ mode, capitalEfectivo, currentDrawdown, status, activeLevelIdx, referencePrice, levels, totals, blendedBE, btcAfterPlan, btcGoalGap, capitalNeeded, beIfNow, improvementPct }` — usado consistentemente en `_acumStatusHTML`, `_acumTableHTML`, `_acumResultsHTML`, `_acumCfgHTML`.
- `_levelsKey(cfg)` definido en Task 5, usado en los 6 mutators de nivel del mismo task.
- `window.acumSetMode`, `window.acumCreateAlert` definidos una sola vez (Task 5/7), sin duplicados.
- `getAlertas`/`saveAlertas` importados desde `core/api-precio.js` (ya exportados ahí, confirmado por lectura directa del archivo) — no se modifica ese archivo.
- `sN` importado desde `core/utils.js` (ya exportado ahí) — usado en `window.acumCreateAlert`.
