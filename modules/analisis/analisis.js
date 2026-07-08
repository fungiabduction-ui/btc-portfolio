import { getMetrics } from '../../core/engine.js';
import { fu, fbtc, fpct } from '../../core/utils.js';

let _app = null;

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

function calcAcumPlan(m, cfg) {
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

const _charts = {};

export function init(app) { _app = app; }

export function destroy() {
  Object.values(_charts).forEach(c => { try { c.destroy(); } catch(e) {} });
  Object.keys(_charts).forEach(k => delete _charts[k]);
}

export function render() {
  const el = document.getElementById('analisis-content');
  if (!el) return;
  destroy();
  const m = getMetrics();
  if (!m) { el.innerHTML = '<p style="color:var(--muted);padding:40px;text-align:center">Sin datos.</p>'; return; }

  // Allocation bars
  const invTotal2 = m.invTotal || 1;
  const dispPct  = (m.porEstado.DISPONIBLE / invTotal2 * 100).toFixed(1);
  const parcPct  = (m.porEstado.PARCIAL    / invTotal2 * 100).toFixed(1);
  const cerrPct  = (m.porEstado.CERRADO    / invTotal2 * 100).toFixed(1);
  const btcAlloc  = (m.valorBtcHoy / (m.portafolio || 1) * 100).toFixed(1);
  const usdtAlloc = (Math.max(0, m.usdtLibre) / (m.portafolio || 1) * 100).toFixed(1);

  let html = `
  <div class="math-grid">
    <div class="math-card">
      <div class="math-card-title">DCA Stats</div>
      <div class="math-row"><span class="math-key">Nro. de compras</span><span class="math-val">${m.numCompras}</span></div>
      <div class="math-row"><span class="math-key">Inversión prom. por compra</span><span class="math-val gold">${fu(m.dcaTotal)}</span></div>
      <div class="math-row"><span class="math-key">PPP global</span><span class="math-val">${fu(m.ppp)}</span></div>
      <div class="math-row"><span class="math-key">Breakeven activo</span><span class="math-val">${fu(m.breakeven)}</span></div>
      <div class="math-row"><span class="math-key">Mejor lote (PNL)</span><span class="math-val green">${m.mejorLote?.id || '—'} ${fpct(m.mejorLote?.pnlLote)}</span></div>
      <div class="math-row"><span class="math-key">Peor lote (PNL)</span><span class="math-val ${(m.peorLote?.pnlLote || 0) >= 0 ? 'green' : 'red'}">${m.peorLote?.id || '—'} ${fpct(m.peorLote?.pnlLote)}</span></div>
    </div>
    <div class="math-card">
      <div class="math-card-title">Rentabilidad</div>
      <div class="math-row"><span class="math-key">PNL realizado</span><span class="math-val green">+${fu(m.gananciaTotal)}</span></div>
      <div class="math-row"><span class="math-key">ROI realizado</span><span class="math-val green">${fpct(m.roiRealizado)}</span></div>
      <div class="math-row"><span class="math-key">PNL latente</span><span class="math-val ${m.pnlLatente >= 0 ? 'green' : 'red'}">${fu(m.pnlLatente)}</span></div>
      <div class="math-row"><span class="math-key">PNL latente %</span><span class="math-val ${m.pnlLatPct >= 0 ? 'green' : 'red'}">${fpct(m.pnlLatPct)}</span></div>
      <div class="math-row"><span class="math-key">Ventas realizadas</span><span class="math-val">${m.ventasActivas.length}</span></div>
      <div class="math-row"><span class="math-key">Días prom. en posición</span><span class="math-val">${m.diasProm.toFixed(0)}d</span></div>
    </div>
    <div class="math-card">
      <div class="math-card-title">Liquidez</div>
      <div class="math-row"><span class="math-key">Ventas cobradas</span><span class="math-val">${fu(m.netoVentasTotal)}</span></div>
      <div class="math-row"><span class="math-key">Reinversiones</span><span class="math-val">${fu(m.reinv)}</span></div>
      <div class="math-row"><span class="math-key">USDT libre</span><span class="math-val green">${fu(m.usdtLibre)}</span></div>
      <div class="math-row"><span class="math-key">Equiv. BTC a precio actual</span><span class="math-val blue">${fbtc(m.usdtLibre / (m.precio || 1))}</span></div>
      <div class="math-row"><span class="math-key">Fees totales pagados</span><span class="math-val">${fu(m.feesTotal)}</span></div>
      <div class="math-row"><span class="math-key">Portafolio total</span><span class="math-val gold">${fu(m.portafolio)}</span></div>
    </div>
    </div>
  </div>`;

  const d = window.ocGlobalData;
  if (d && (d.valid || d.partial)) {
    const diffUsd    = d.totalUSD - m.portafolio;
    const diffBtc    = d.totalBTC - m.btcDispTotal;
    const diffStables = d.stableUSD - m.usdtLibre;

    html += `<div class="sec-head"><span>🔎 Comparativa On-Chain vs Local${d.partial ? ` <span style="color:var(--red);font-size:10px;font-weight:400">⚠ escaneo parcial — falló: ${d.failedWallets.join(', ')}</span>` : ''}</span></div>
    <div class="oc-kpi-row" style="margin-bottom:24px">
      <div class="oc-kpi gold">
        <div class="oc-kpi-label">💰 Portfolio Total</div>
        <div class="oc-kpi-value" style="color:var(--gold)">${fu(d.totalUSD)}</div>
        <div class="oc-kpi-sub" style="color:${diffUsd >= 0 ? 'var(--green)' : 'var(--red)'}">Δ ${diffUsd >= 0 ? '+' : ''}${diffUsd.toLocaleString('es-AR', {minimumFractionDigits:2, maximumFractionDigits:2})} USD</div>
      </div>
      <div class="oc-kpi blue">
        <div class="oc-kpi-label">🏦 Stablecoins</div>
        <div class="oc-kpi-value" style="color:var(--blue)">${fu(d.stableUSD)}</div>
        <div class="oc-kpi-sub" style="color:${diffStables >= 0 ? 'var(--green)' : 'var(--red)'}">Δ ${diffStables >= 0 ? '+' : ''}${diffStables.toLocaleString('es-AR', {minimumFractionDigits:2, maximumFractionDigits:2})} USD</div>
      </div>
      <div class="oc-kpi green">
        <div class="oc-kpi-label">₿ BTC Total</div>
        <div class="oc-kpi-value" style="color:var(--green)">${d.totalBTC.toFixed(8)} ₿</div>
        <div class="oc-kpi-sub" style="color:${diffBtc >= 0 ? 'var(--green)' : 'var(--red)'}">Δ ${diffBtc >= 0 ? '+' : ''}${diffBtc.toFixed(8)} ₿</div>
      </div>
      <div class="oc-kpi purple">
        <div class="oc-kpi-label">🔗 Txs Auditadas</div>
        <div class="oc-kpi-value" style="color:var(--purple)">${d.totalTxs.toLocaleString()}</div>
        <div class="oc-kpi-sub">${d.wallets} wallet(s) registradas</div>
      </div>
    </div>`;
  } else {
    html += `<div class="sec-head"><span>🔎 Comparativa On-Chain vs Local</span></div>
    <div style="margin-bottom:24px;background:var(--card);border:1px dashed var(--border);border-radius:var(--radius);padding:18px;text-align:center;color:var(--muted);font-size:11px">
      <i>⏳ Consultando en la Blockchain... u operando fuera de línea.</i>
    </div>`;
  }

  html += `<div class="sec-head"><span>Allocation del Portafolio</span></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:24px">
    <div class="math-card">
      <div class="math-card-title" style="margin-bottom:14px">Por tipo de activo</div>
      <div class="alloc-bar-wrap">
        <div class="alloc-label"><span>₿ BTC</span><span class="or">${btcAlloc}%</span></div>
        <div class="alloc-bar"><div class="alloc-fill" style="width:${btcAlloc}%;background:var(--gold)"></div></div>
      </div>
      <div class="alloc-bar-wrap" style="margin-top:10px">
        <div class="alloc-label"><span>💵 USDT libre</span><span class="gr">${usdtAlloc}%</span></div>
        <div class="alloc-bar"><div class="alloc-fill" style="width:${usdtAlloc}%;background:var(--green)"></div></div>
      </div>
    </div>
    <div class="math-card">
      <div class="math-card-title" style="margin-bottom:14px">Lotes por estado</div>
      <div class="alloc-bar-wrap">
        <div class="alloc-label"><span>● Disponibles</span><span class="gr">${dispPct}%</span></div>
        <div class="alloc-bar"><div class="alloc-fill" style="width:${dispPct}%;background:var(--green)"></div></div>
      </div>
      <div class="alloc-bar-wrap" style="margin-top:10px">
        <div class="alloc-label"><span>◑ Parciales</span><span class="or">${parcPct}%</span></div>
        <div class="alloc-bar"><div class="alloc-fill" style="width:${parcPct}%;background:var(--gold)"></div></div>
      </div>
      <div class="alloc-bar-wrap" style="margin-top:10px">
        <div class="alloc-label"><span>○ Cerrados</span><span class="mu">${cerrPct}%</span></div>
        <div class="alloc-bar"><div class="alloc-fill" style="width:${cerrPct}%;background:var(--muted)"></div></div>
      </div>
    </div>
  </div>

  <div class="sec-head"><span>PNL por lote</span></div>
  <div class="chart-card">
    <canvas id="chart-pnl" height="80"></canvas>
  </div>

  <div class="sec-head"><span>Proyección de portafolio</span></div>
  <div class="chart-card">
    <canvas id="chart-proy" height="80"></canvas>
  </div>`;

  el.innerHTML = `
  <div class="analisis-subtabs">
    <button class="analisis-subtab active" onclick="analisisShowTab('dashboard',this)">📊 Análisis</button>
    <button class="analisis-subtab" onclick="analisisShowTab('acum',this)">📈 Plan de Acumulación</button>
  </div>
  <div id="analisis-sub-dashboard">${html}</div>
  <div id="analisis-sub-acum" style="display:none"></div>`;

  // Chart PNL por lote
  const lotesData = m.lotesActivos.slice(0, 12);
  _charts.pnl = new Chart(document.getElementById('chart-pnl').getContext('2d'), {
    type: 'bar',
    data: {
      labels: lotesData.map(l => l.id),
      datasets: [{
        label: 'PNL %',
        data: lotesData.map(l => parseFloat((l.pnlLote * 100).toFixed(2))),
        backgroundColor: lotesData.map(l => l.pnlLote >= 0 ? 'rgba(0,229,160,.7)' : 'rgba(255,77,109,.7)'),
        borderColor: lotesData.map(l => l.pnlLote >= 0 ? '#00e5a0' : '#ff4d6d'),
        borderWidth: 1, borderRadius: 4,
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: { backgroundColor: '#0d1e2d', borderColor: '#1a3a52', borderWidth: 1, titleColor: '#f5a623', bodyColor: '#e2f0fa' }
      },
      scales: {
        x: { ticks: { color: '#6b8fa8', font: { size: 10 } }, grid: { display: false } },
        y: {
          ticks: { color: '#6b8fa8', callback: v => v + '%', font: { size: 10 } },
          grid: { color: 'rgba(26,58,82,.3)' },
          title: { display: true, text: 'PNL %', color: '#6b8fa8', font: { size: 9 } }
        },
      }
    }
  });

  // Chart proyección de portafolio
  _charts.proy = new Chart(document.getElementById('chart-proy').getContext('2d'), {
    type: 'line',
    data: {
      labels: m.proyecciones.map(p => '$' + p.precio.toLocaleString()),
      datasets: [
        {
          label: 'Portafolio Total',
          data: m.proyecciones.map(p => p.portafolio),
          borderColor: '#f5a623', backgroundColor: 'rgba(245,166,35,.1)', fill: true, tension: .3, pointRadius: 4, borderWidth: 2
        },
        {
          label: 'Solo BTC',
          data: m.proyecciones.map(p => p.valorBtc),
          borderColor: '#38bdf8', backgroundColor: 'rgba(56,189,248,.06)', fill: true, tension: .3, pointRadius: 4, borderWidth: 1, borderDash: [4, 4]
        },
      ]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: '#6b8fa8', font: { size: 10 } } },
        tooltip: {
          backgroundColor: '#0d1e2d', borderColor: '#1a3a52', borderWidth: 1, titleColor: '#f5a623', bodyColor: '#e2f0fa',
          callbacks: { label: ctx => '  ' + ctx.dataset.label + ': $' + ctx.parsed.y.toLocaleString() }
        }
      },
      scales: {
        x: { ticks: { color: '#6b8fa8', maxRotation: 30, font: { size: 9 } }, grid: { color: 'rgba(26,58,82,.3)' } },
        y: { ticks: { color: '#6b8fa8', callback: v => '$' + v.toLocaleString(), font: { size: 9 } }, grid: { color: 'rgba(26,58,82,.3)' } },
      }
    }
  });

  // Render acum planner into its sub-tab (isolated so errors don't break dashboard)
  try {
    const acumEl = document.getElementById('analisis-sub-acum');
    if (acumEl) acumEl.innerHTML = renderAcumPlanner(m);
  } catch(e) { console.error('acum planner error:', e); }
}

window.analisisShowTab = function(tab, btn) {
  document.querySelectorAll('.analisis-subtab').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const dash = document.getElementById('analisis-sub-dashboard');
  const acum = document.getElementById('analisis-sub-acum');
  if (dash) dash.style.display = tab === 'dashboard' ? '' : 'none';
  if (acum) acum.style.display = tab === 'acum' ? '' : 'none';
};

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
