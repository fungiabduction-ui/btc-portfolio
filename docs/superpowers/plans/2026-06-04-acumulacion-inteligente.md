# Acumulación Inteligente — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar sub-sección "Plan de Acumulación Inteligente" al tab Análisis que lee el portafolio real, calcula compras escalonadas por drawdown desde ATH, y alerta si falta capital para el objetivo.

**Architecture:** Toda la lógica vive en `modules/analisis/analisis.js`. Se agrega `renderAcumPlanner(m)` que retorna HTML, `calcAcumPlan(m, cfg)` como función pura, y window globals para updates inline sin re-render de tab. Config persiste en `localStorage['btc-acum-config']`. CSS nuevo va al final de `assets/base.css`.

**Tech Stack:** Vanilla JS ES Modules, localStorage, CSS variables existentes del proyecto (`--gold`, `--green`, `--red`, `--blue`, `--muted`, etc.)

---

## Archivos a modificar

| Archivo | Tipo | Cambio |
|---------|------|--------|
| `modules/analisis/analisis.js` | Modificar | Agregar ~220 líneas al final antes de los window globals |
| `assets/base.css` | Modificar | Agregar ~80 líneas de clases `.acum-*` al final |

**NO tocar:** `core/`, `engine.js`, `store.js`, ningún otro módulo.

---

## Task 1: Config — loadAcumConfig / saveAcumConfig

**Files:**
- Modify: `modules/analisis/analisis.js` — agregar después de `let _app = null;`

- [ ] **Agregar constantes y funciones de config** al inicio del archivo, después de `let _app = null;`:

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

function loadAcumConfig() {
  try {
    const s = JSON.parse(localStorage.getItem(ACUM_KEY));
    if (s) return { ...ACUM_DEF, ...s, levels: s.levels || ACUM_DEF.levels };
  } catch {}
  return { ...ACUM_DEF, levels: ACUM_DEF.levels.map(l => ({ ...l })) };
}

function saveAcumConfig(cfg) {
  localStorage.setItem(ACUM_KEY, JSON.stringify(cfg));
}
```

- [ ] **Verificar** que el archivo no tiene errores de sintaxis abriendo la consola del browser en `http://localhost:8080`

- [ ] **Commit**
```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum config load/save + defaults"
```

---

## Task 2: calcAcumPlan(m, cfg) — función pura

**Files:**
- Modify: `modules/analisis/analisis.js` — agregar después de `saveAcumConfig`

- [ ] **Agregar la función** `calcAcumPlan` (no accede al DOM, retorna datos):

```js
function calcAcumPlan(m, cfg) {
  const oc = window.ocGlobalData;
  let capitalEfectivo;
  switch (cfg.capitalSource) {
    case 'portfolio': capitalEfectivo = Math.max(0, m.usdtLibre); break;
    case 'onchain':   capitalEfectivo = oc?.stableUSD || 0; break;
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
    if (!l.active)         rowStatus = 'off';
    else if (aboveBreakeven) rowStatus = 'available';
    else if (targetPrice >= m.precio) rowStatus = 'active';  // ya cruzó
    else                   rowStatus = 'next';               // aún no llegó
    return { ...l, targetPrice, usdtAmount, btcAmount, rowStatus };
  });

  const actives      = levels.filter(l => l.active);
  const totalUsdt    = actives.reduce((s, l) => s + l.usdtAmount, 0);
  const totalBtc     = actives.reduce((s, l) => s + l.btcAmount,  0);
  const pctAllocated = actives.reduce((s, l) => s + l.capitalPct, 0);

  const invActiva   = (m.breakeven || 0) * (m.btcDispTotal || 0);
  const btcAfterPlan = (m.btcDispTotal || 0) + totalBtc;
  const blendedBE   = btcAfterPlan > 0 ? (invActiva + totalUsdt) / btcAfterPlan : 0;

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

- [ ] **Commit**
```bash
git add modules/analisis/analisis.js
git commit -m "feat: calcAcumPlan pure function"
```

---

## Task 3: Funciones HTML helpers

**Files:**
- Modify: `modules/analisis/analisis.js` — agregar las 4 funciones después de `calcAcumPlan`

- [ ] **Agregar `_acumStatusHTML(m, cfg, plan)`** — retorna string HTML de las 4 cards de situación:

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

- [ ] **Agregar `_acumTableHTML(plan)`** — retorna string HTML de la tabla del plan:

```js
function _acumTableHTML(plan) {
  const rowClass = { active: 'acum-row-active', next: 'acum-row-next', available: 'acum-row-available', off: 'acum-row-off' };
  const badge = { active: '● ACTIVO', next: '◎ PRÓXIMO', available: '○ DISPONIBLE', off: '✗ INACTIVO' };
  const rows = plan.levels.map(l => `
    <tr class="${rowClass[l.rowStatus] || ''}">
      <td style="color:var(--muted)">${plan.levels.indexOf(l)+1}</td>
      <td style="color:var(--gold);font-weight:600">−${l.drawdown}%</td>
      <td style="color:var(--gold)">${fu(l.targetPrice)}</td>
      <td style="color:var(--muted)">${l.capitalPct}%</td>
      <td style="color:var(--green);font-weight:600">${fu(l.usdtAmount)}</td>
      <td style="color:var(--blue)">${fbtc(l.btcAmount)}</td>
      <td><span class="acum-badge ${l.rowStatus}">${badge[l.rowStatus]}</span></td>
    </tr>`).join('');
  const t = plan.totals;
  return `
  <table class="acum-table">
    <thead><tr>
      <th>#</th><th>Drawdown</th><th>Precio objetivo</th>
      <th>% capital</th><th>USDT</th><th>BTC estimado</th><th>Estado</th>
    </tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr>
      <td colspan="3" style="color:var(--muted);font-size:10px">TOTAL (${t.activeCount} activos)</td>
      <td style="color:var(--text)">${t.pctAllocated}%</td>
      <td style="color:var(--green);font-weight:700">${fu(t.usdtPlan)}</td>
      <td style="color:var(--blue);font-weight:700">${fbtc(t.btcPlan)}</td>
      <td></td>
    </tr></tfoot>
  </table>`;
}
```

- [ ] **Agregar `_acumResultsHTML(m, cfg, plan)`** — retorna string HTML del panel de resultados:

```js
function _acumResultsHTML(m, cfg, plan) {
  const gapCard = plan.btcGoalGap > 0
    ? `gap" title="Falta capital"`
    : `surplus" title="Objetivo alcanzable"`;
  const gapText = plan.btcGoalGap > 0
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
    <div class="acum-result-card ${gapCard}>
      <div class="acum-result-label">Capital adicional para objetivo</div>
      ${gapText}
    </div>
  </div>`;
}
```

- [ ] **Agregar `_acumCfgHTML(cfg, plan)`** — retorna string HTML del cuerpo del panel de configuración colapsable:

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
      <div class="acum-alloc-fill ${allocClass}" style="width:${Math.min(100,pct)}%"></div>
    </div>
  </div>
  <table class="acum-levels-table">
    <thead><tr><th>Drawdown %</th><th>Precio objetivo</th><th>% Capital</th><th>Activo</th><th></th></tr></thead>
    <tbody>${levelRows}</tbody>
  </table>
  <button class="btn btn-outline" style="margin-top:10px;font-size:10px" onclick="acumAddLevel()">+ Agregar nivel</button>`;
}
```

- [ ] **Commit**
```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum HTML helper functions"
```

---

## Task 4: renderAcumPlanner + _acumRefresh

**Files:**
- Modify: `modules/analisis/analisis.js` — agregar después de las helpers HTML

- [ ] **Agregar `renderAcumPlanner(m)`** — ensambla el HTML completo de la sub-sección:

```js
function renderAcumPlanner(m) {
  const cfg  = loadAcumConfig();
  const plan = calcAcumPlan(m, cfg);
  return `
  <div class="sec-head" style="display:flex;justify-content:space-between;align-items:center">
    <span>📈 Plan de Acumulación Inteligente</span>
    <button class="acum-cfg-toggle" onclick="acumToggleConfig()">⚙ Configurar</button>
  </div>
  <div class="acum-section">
    <div id="acum-status">${_acumStatusHTML(m, cfg, plan)}</div>
    <div class="table-wrap" style="margin-top:0" id="acum-table">${_acumTableHTML(plan)}</div>
    <div id="acum-results">${_acumResultsHTML(m, cfg, plan)}</div>
    <div class="acum-cfg-panel" id="acum-cfg-panel" style="display:none">
      <div id="acum-cfg-body">${_acumCfgHTML(cfg, plan)}</div>
    </div>
  </div>`;
}
```

- [ ] **Agregar `_acumRefresh()`** — re-renderiza partes del DOM sin re-render del tab completo:

```js
function _acumRefresh() {
  const m = getMetrics();
  if (!m) return;
  const cfg  = loadAcumConfig();
  const plan = calcAcumPlan(m, cfg);
  const st = document.getElementById('acum-status');
  const tb = document.getElementById('acum-table');
  const rs = document.getElementById('acum-results');
  const cb = document.getElementById('acum-cfg-body');
  if (st) st.innerHTML = _acumStatusHTML(m, cfg, plan);
  if (tb) tb.innerHTML = _acumTableHTML(plan);
  if (rs) rs.innerHTML = _acumResultsHTML(m, cfg, plan);
  if (cb) cb.innerHTML = _acumCfgHTML(cfg, plan);
}
```

- [ ] **Commit**
```bash
git add modules/analisis/analisis.js
git commit -m "feat: renderAcumPlanner + _acumRefresh"
```

---

## Task 5: Window globals

**Files:**
- Modify: `modules/analisis/analisis.js` — agregar al final del archivo

- [ ] **Agregar todas las funciones window-exposed** al final del archivo (antes del último `}`):

```js
window.acumToggleConfig = function() {
  const p = document.getElementById('acum-cfg-panel');
  if (!p) return;
  p.style.display = p.style.display === 'none' ? 'block' : 'none';
};

window.acumSetCapitalSource = function(source) {
  const cfg = loadAcumConfig();
  cfg.capitalSource = source;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumSetCapitalManual = function(value) {
  const v = parseFloat(value);
  if (isNaN(v) || v < 0) return;
  const cfg = loadAcumConfig();
  cfg.capitalManual = v;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumSetAth = function(value) {
  const v = parseFloat(value);
  if (!v || v <= 0) return;
  const cfg = loadAcumConfig();
  cfg.ath = v;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumSetGoal = function(value) {
  const v = parseFloat(value);
  if (!v || v <= 0) return;
  const cfg = loadAcumConfig();
  cfg.btcGoal = v;
  saveAcumConfig(cfg);
  _acumRefresh();
};

window.acumSetNumLevels = function(n) {
  const cfg = loadAcumConfig();
  const def = ACUM_DEF.levels;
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

- [ ] **Commit**
```bash
git add modules/analisis/analisis.js
git commit -m "feat: acum window globals"
```

---

## Task 6: Integrar en render()

**Files:**
- Modify: `modules/analisis/analisis.js:132-137` — la línea antes de `el.innerHTML = html`

- [ ] **Cambiar esta sección** en `render()`:

```js
  // ANTES (línea ~132-137):
  html += `<div class="sec-head"><span>PNL por lote</span></div>
  <div class="chart-card">
    <canvas id="chart-pnl" height="80"></canvas>
  </div>

  <div class="sec-head"><span>Proyección de portafolio</span></div>
  <div class="chart-card">
    <canvas id="chart-proy" height="80"></canvas>
  </div>`;

  el.innerHTML = html;
```

Reemplazar por:

```js
  html += `<div class="sec-head"><span>PNL por lote</span></div>
  <div class="chart-card">
    <canvas id="chart-pnl" height="80"></canvas>
  </div>

  <div class="sec-head"><span>Proyección de portafolio</span></div>
  <div class="chart-card">
    <canvas id="chart-proy" height="80"></canvas>
  </div>`;

  html += renderAcumPlanner(m);

  el.innerHTML = html;
```

- [ ] **Abrir el browser en http://localhost:8080**, ir al tab Análisis, verificar que aparece la sección "Plan de Acumulación Inteligente" al final

- [ ] **Verificar** que los 4 cards de situación muestran datos reales del portafolio (breakeven, capital, BTC disponible)

- [ ] **Verificar** que la tabla del plan se renderiza con los 10 niveles default y precios calculados

- [ ] **Commit**
```bash
git add modules/analisis/analisis.js
git commit -m "feat: wire acum planner into analisis render"
```

---

## Task 7: CSS en base.css

**Files:**
- Modify: `assets/base.css` — agregar al final del archivo

- [ ] **Agregar al final de `assets/base.css`**:

```css
/* ── Acumulación Inteligente ─────────────────────────────────────── */
.acum-section { margin-bottom: 32px; }
.acum-cfg-toggle { background: var(--bg3); border: 1px solid var(--border); color: var(--muted); font-family: var(--font); font-size: 10px; padding: 3px 9px; border-radius: var(--radius-sm); cursor: pointer; transition: all .15s; }
.acum-cfg-toggle:hover { border-color: var(--gold); color: var(--gold); }

/* Status cards */
.acum-status-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
.acum-status-card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 14px 16px; }
.acum-status-card.green { border-color: rgba(0,229,160,.35); background: rgba(0,229,160,.04); }
.acum-status-card.amber { border-color: rgba(245,166,35,.35); background: rgba(245,166,35,.04); }
.acum-sc-label { font-size: 9px; text-transform: uppercase; letter-spacing: .9px; color: var(--muted); margin-bottom: 6px; }
.acum-sc-value { font-size: 18px; font-weight: 700; margin-bottom: 2px; }
.acum-sc-sub { font-size: 10px; color: var(--muted); }

/* Capital source buttons */
.acum-source-row { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 8px; }
.acum-source-btn { background: var(--bg3); border: 1px solid var(--border); color: var(--muted); font-family: var(--font); font-size: 9px; padding: 2px 7px; border-radius: 3px; cursor: pointer; transition: all .15s; }
.acum-source-btn.active { background: rgba(56,189,248,.1); border-color: var(--blue); color: var(--blue); font-weight: 700; }

/* Plan table */
.acum-table { width: 100%; border-collapse: collapse; font-size: 11px; }
.acum-table th { text-align: left; padding: 7px 10px; color: var(--muted); font-size: 9px; text-transform: uppercase; letter-spacing: .8px; border-bottom: 1px solid var(--border); }
.acum-table td { padding: 7px 10px; border-bottom: 1px solid rgba(26,58,82,.5); border-left: 3px solid transparent; }
.acum-table tfoot td { border-top: 1px solid var(--border); border-bottom: none; padding-top: 9px; }
.acum-row-active td { border-left-color: var(--green) !important; }
.acum-row-next td { border-left-color: var(--gold) !important; }
.acum-row-available td { color: var(--muted2); }
.acum-row-off td { opacity: .35; }
.acum-badge { display: inline-flex; align-items: center; font-size: 9px; font-weight: 700; padding: 2px 6px; border-radius: 3px; letter-spacing: .3px; }
.acum-badge.active    { background: rgba(0,229,160,.12); color: var(--green); }
.acum-badge.next      { background: rgba(245,166,35,.12); color: var(--gold); }
.acum-badge.available { background: rgba(107,143,168,.1); color: var(--muted); }
.acum-badge.off       { background: rgba(107,143,168,.08); color: var(--muted2); }

/* Results */
.acum-results { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 14px 0; }
.acum-result-card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 14px 16px; }
.acum-result-card.gap     { border-color: rgba(255,77,109,.35); background: rgba(255,77,109,.04); }
.acum-result-card.surplus { border-color: rgba(0,229,160,.35);  background: rgba(0,229,160,.04);  }
.acum-result-label { font-size: 9px; text-transform: uppercase; letter-spacing: .9px; color: var(--muted); margin-bottom: 6px; }
.acum-result-value { font-size: 16px; font-weight: 700; }
.acum-result-sub   { font-size: 10px; color: var(--muted); margin-top: 3px; }

/* Config panel */
.acum-cfg-panel { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 18px 20px; margin-top: 14px; }
.acum-cfg-row   { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; flex-wrap: wrap; }
.acum-cfg-label { font-size: 9px; text-transform: uppercase; letter-spacing: .9px; color: var(--muted); min-width: 110px; }
.acum-cfg-input { background: var(--bg); border: 1px solid var(--border); color: var(--text); font-family: var(--font); font-size: 11px; padding: 5px 10px; border-radius: var(--radius-sm); width: 130px; }
.acum-n-pills   { display: flex; gap: 6px; flex-wrap: wrap; }
.acum-n-pill    { background: var(--bg3); border: 1px solid var(--border); color: var(--muted); font-family: var(--font); font-size: 10px; padding: 4px 14px; border-radius: 12px; cursor: pointer; transition: all .15s; }
.acum-n-pill.active { background: rgba(56,189,248,.1); border-color: var(--blue); color: var(--blue); font-weight: 700; }
.acum-alloc-bar-wrap { margin: 12px 0; }
.acum-alloc-label { display: flex; justify-content: space-between; font-size: 10px; color: var(--muted); margin-bottom: 5px; }
.acum-alloc-track { height: 6px; background: rgba(255,255,255,.06); border-radius: 3px; overflow: hidden; }
.acum-alloc-fill      { height: 100%; border-radius: 3px; background: var(--green); transition: width .2s; }
.acum-alloc-fill.warn { background: var(--gold); }
.acum-alloc-fill.over { background: var(--red); }

/* Config levels table */
.acum-levels-table { width: 100%; border-collapse: collapse; font-size: 11px; }
.acum-levels-table th { font-size: 9px; text-transform: uppercase; letter-spacing: .8px; color: var(--muted); padding: 5px 8px; border-bottom: 1px solid var(--border); text-align: left; }
.acum-levels-table td { padding: 5px 8px; border-bottom: 1px solid rgba(26,58,82,.3); }
.acum-level-input { background: var(--bg); border: 1px solid var(--border); color: var(--text); font-family: var(--font); font-size: 11px; padding: 3px 7px; border-radius: 4px; width: 55px; text-align: center; }
.acum-toggle { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; font-size: 10px; color: var(--muted); user-select: none; }
.acum-toggle-track { width: 28px; height: 16px; border-radius: 8px; display: inline-flex; align-items: center; padding: 2px; background: rgba(107,143,168,.2); }
.acum-toggle-track.on { background: rgba(0,229,160,.3); justify-content: flex-end; }
.acum-toggle-dot { width: 12px; height: 12px; border-radius: 50%; background: var(--muted); }
.acum-toggle-track.on .acum-toggle-dot { background: var(--green); }
.acum-remove-btn { background: none; border: none; color: var(--muted2); cursor: pointer; font-size: 15px; padding: 0 4px; line-height: 1; }
.acum-remove-btn:hover { color: var(--red); }
```

- [ ] **Abrir el browser**, ir al tab Análisis y verificar visualmente:
  - Cards de situación bien espaciadas con colores correctos
  - Tabla del plan con badges de color por estado de cada fila
  - Panel de resultados (3 cards)
  - Botón "⚙ Configurar" funciona (expand/collapse)
  - Dentro de Config: inputs de ATH, objetivo, pills de N niveles, barra de asignación, tabla editable de niveles

- [ ] **Verificar interactividad**:
  - Cambiar fuente de capital (Portafolio / On-chain / Combinado) → tabla y resultados se actualizan
  - Cambiar % de un nivel → barra de asignación cambia
  - Toggle on/off de un nivel → badge cambia y totales se recalculan
  - Botón × elimina fila
  - "+ Agregar nivel" agrega una fila nueva
  - Pills 3/4/5/6/8/10 cambian la cantidad de niveles

- [ ] **Commit final**
```bash
git add assets/base.css
git commit -m "feat: acum CSS styles"
```

---

## Self-Review

**Spec coverage check:**
- ✓ Config localStorage con defaults
- ✓ 4 fuentes de capital (portfolio, onchain, manual, combined)
- ✓ Breakeven como trigger (rowStatus: above_breakeven → 'available')
- ✓ 10 niveles default, selector 3-10
- ✓ Precios target calculados desde ATH
- ✓ USDT y BTC estimado por nivel
- ✓ Estado por fila (ACTIVO/PRÓXIMO/DISPONIBLE/INACTIVO)
- ✓ Panel resultados (BTC acumulado, blendedBE, capital gap)
- ✓ Config colapsable con tabla editable
- ✓ Window globals para todos los controles
- ✓ `_acumRefresh()` para updates parciales sin re-render del tab
- ✓ Vive en sub-sección de Análisis
- ✓ CSS completo

**Placeholder scan:** Ninguno encontrado — todo el código es completo y concreto.

**Type consistency:**
- `calcAcumPlan` retorna `{ levels, totals, blendedBE, btcAfterPlan, btcGoalGap, capitalNeeded, status, activeLevelIdx, capitalEfectivo, currentDrawdown }`
- `_acumStatusHTML` consume `plan.capitalEfectivo`, `plan.currentDrawdown`, `plan.status`, `plan.activeLevelIdx` ✓
- `_acumTableHTML` consume `plan.levels`, `plan.totals` ✓
- `_acumResultsHTML` consume `plan.btcAfterPlan`, `plan.blendedBE`, `plan.btcGoalGap`, `plan.capitalNeeded` ✓
- `_acumCfgHTML` consume `plan.totals.pctAllocated`, `plan.totals.usdtPlan` ✓
- `_acumRefresh` llama `getMetrics()` internamente ✓
- Todos los window globals llaman `loadAcumConfig()` → modifican → `saveAcumConfig()` → `_acumRefresh()` ✓
