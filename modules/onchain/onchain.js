// ═══════════════════════════════════════════════════════════════════
// onchain.js — UI layer
// ═══════════════════════════════════════════════════════════════════

import { sN } from '../../core/utils.js';
import { fu, fbtc } from '../../core/utils.js';
import { getData } from '../../core/store.js';
import { OC_PROXY, ocFetchBtcAddress, ocFetchBtcXpub, ocFetchWithTimeout, ocIsXpub, OC_MEMPOOL_NODES, ocFetch } from './onchain-api.js';

const OC_SK = 'oc-wallets-v2';
let ocWallets = [];
const _ocCharts = {};

const DEFAULT_WALLETS = [
  { addr: '0xdb4F10A01884528e0D8d286ecB2f2EC69c339370',                                                                                       label: 'BSC Trezor', conn: 'binancesmartchain' },
  { addr: 'zpub6qPG9bUzDypGgj2Y7nx9EbvbEH3TRxEiBaaSi6kRdY9Tai9mWT8yLiJQehgm35PMmduKfSRp9bvDCx6xXv4c8YJcaohh1PZzf9Hy7JWazsS', label: 'BTC Trezor', conn: 'bitcoin'            },
  { addr: 'gvhCVNrSHnnYLSzVxisID9DIBCZ5InxiD2G6hXMWjVxZ9eXHPIq8QIXlndiQ0yZBtTe20hwrWGSclkAmoSBIA',                                         label: 'Mi BingX',   conn: 'bingx'              },
];

export function init(app) {
  ocLoad();
  // Seed defaults if first run on this origin (localhost vs file://)
  if (!ocWallets.length) {
    ocWallets = DEFAULT_WALLETS.slice();
    ocSave();
  }
  // Auto-scan on startup so dashboard shows on-chain data without visiting the tab
  setTimeout(() => ocScanAll(), 1500);
}
export function destroy() {
  Object.values(_ocCharts).forEach(c => { try { c.destroy(); } catch(e) {} });
  Object.keys(_ocCharts).forEach(k => delete _ocCharts[k]);
}
export function render() {
  ocLoad();
  ocRenderWalletsBar();
  if (ocWallets.length) ocScanAll();
}

// ─── Detectar connectionId automático ───────────────────────────────
function ocDetectConn(addr) {
  if (addr.startsWith('GSF') && addr.length > 50) return 'bingx';
  if (/^0x[0-9a-fA-F]{40}$/.test(addr)) return 'binancesmartchain';
  if (/^(zpub|xpub|ypub)[a-zA-Z0-9]{80,}/.test(addr)) return 'bitcoin';
  if (/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(addr)) return 'bitcoin';
  return null;
}

// ─── Persistencia ────────────────────────────────────────────────────
function ocLoad() {
  try { ocWallets = JSON.parse(localStorage.getItem(OC_SK)) || []; } catch { ocWallets = []; }
}
function ocSave() {
  localStorage.setItem(OC_SK, JSON.stringify(ocWallets));
}

// ─── Agregar wallet ──────────────────────────────────────────────────
function ocAddWallet() {
  const addr  = document.getElementById('oc-addr-input').value.trim();
  const label = document.getElementById('oc-label-input').value.trim() || addr.slice(0,8)+'...';
  const conn  = ocDetectConn(addr);
  if (!addr) { sN('Ingresá una dirección','danger'); return; }
  if (!conn) { sN('Formato no reconocido — usá 0x... para BSC o zpub/bc1 para BTC','danger'); return; }
  if (ocWallets.find(w => w.addr === addr)) { sN('Wallet ya agregada',''); return; }
  ocWallets.push({ addr, label, conn });
  ocSave();
  document.getElementById('oc-addr-input').value = '';
  document.getElementById('oc-label-input').value = '';
  ocRenderWalletsBar();
  ocScanAll();
}

function ocQuickAdd(addr, label, conn) {
  if (ocWallets.find(w => w.addr === addr)) { ocScanAll(); return; }
  ocWallets.push({ addr, label, conn });
  ocSave();
  ocRenderWalletsBar();
  ocScanAll();
}

function ocRemoveWallet(idx) {
  ocWallets.splice(idx, 1);
  ocSave();
  ocRenderWalletsBar();
  ocScanAll();
}

function ocToggleHideToken(idx, symbol) {
  if (idx < 0 || idx >= ocWallets.length) return;
  if (!ocWallets[idx].hiddenTokens) ocWallets[idx].hiddenTokens = [];
  if (!ocWallets[idx].hiddenTokens.includes(symbol)) {
    ocWallets[idx].hiddenTokens.push(symbol);
    ocSave();
    ocScanAll();
  }
}

function ocUnhideAllTokens(idx) {
  if (idx < 0 || idx >= ocWallets.length) return;
  ocWallets[idx].hiddenTokens = [];
  ocSave();
  ocScanAll();
}

// ─── Barra de wallets guardadas + edición de etiqueta ─────────────────
function ocRenderWalletsBar() {
  const bar = document.getElementById('oc-wallets-bar');
  if (!bar) return;
  if (!ocWallets.length) { bar.innerHTML = ''; return; }
  bar.innerHTML = ocWallets.map((w,i) => `
    <div style="display:inline-flex;align-items:center;gap:5px;background:var(--bg3);border:1px solid var(--border);border-radius:6px;padding:4px 10px;font-size:10px">
      <span style="color:${w.conn==='bitcoin'?'var(--gold)':'var(--blue)'}">${w.conn==='bitcoin'?'₿':'⬡'}</span>
      <span id="oc-wlabel-${i}" style="color:var(--text);font-weight:600">${w.label}</span>
      <input id="oc-wedit-${i}" style="display:none;background:var(--bg2);border:1px solid var(--gold);color:var(--text);font-family:var(--font);font-size:10px;padding:1px 5px;border-radius:3px;width:90px;outline:none" value="${w.label}" onkeydown="if(event.key==='Enter')ocSaveLabel(${i});if(event.key==='Escape')ocCancelEdit(${i})">
      <span style="color:var(--muted2);font-size:8px">${w.addr.slice(0,8)}...</span>
      <button id="oc-weditbtn-${i}" onclick="ocStartEdit(${i})" style="background:none;border:none;color:var(--muted2);cursor:pointer;font-size:9px;padding:0 1px;line-height:1;opacity:.7" title="Editar nombre">✏️</button>
      <button id="oc-wsavebtn-${i}" onclick="ocSaveLabel(${i})" style="display:none;background:none;border:none;color:var(--green);cursor:pointer;font-size:12px;font-weight:700;padding:0 1px;line-height:1" title="Guardar">✓</button>
      <button onclick="ocRemoveWallet(${i})" style="background:none;border:none;color:var(--muted2);cursor:pointer;font-size:10px;padding:0 1px;line-height:1;opacity:.6" title="Eliminar">✕</button>
    </div>
  `).join('');
}

function ocStartEdit(idx) {
  document.getElementById('oc-wlabel-'+idx).style.display = 'none';
  const inp = document.getElementById('oc-wedit-'+idx);
  inp.style.display = 'inline-block';
  document.getElementById('oc-weditbtn-'+idx).style.display = 'none';
  document.getElementById('oc-wsavebtn-'+idx).style.display = 'inline';
  inp.focus(); inp.select();
}

function ocCancelEdit(idx) {
  document.getElementById('oc-wlabel-'+idx).style.display = 'inline';
  document.getElementById('oc-wedit-'+idx).style.display = 'none';
  document.getElementById('oc-weditbtn-'+idx).style.display = 'inline';
  document.getElementById('oc-wsavebtn-'+idx).style.display = 'none';
}

function ocSaveLabel(idx) {
  const val = (document.getElementById('oc-wedit-'+idx).value || '').trim();
  if (!val) { ocCancelEdit(idx); return; }
  ocWallets[idx].label = val;
  ocSave();
  ocRenderWalletsBar();
  const cardTitle = document.getElementById('oc-card-title-' + idx);
  if (cardTitle) cardTitle.textContent = val;
  sN('Etiqueta guardada', 'ok');
}

// ─── Fetch BTC unificado ──────────────────────────────────────────────
async function ocFetchBTC(w) {
  const appData = getData();
  const btcPriceUSD = (appData && appData.precioActual) ? appData.precioActual : 0;

  const isXpub = ocIsXpub(w.addr);
  const raw = isXpub
    ? await ocFetchBtcXpub(w.addr)
    : await ocFetchBtcAddress(w.addr);

  // Para xpub: usar totales oficiales de Blockbook
  // Para plain address: calcular desde transactions propias
  const btcTotal = isXpub
    ? (raw._btcTotal !== undefined ? raw._btcTotal : (raw.satoshis + raw.satUnconf) / 1e8)
    : (raw.satoshis + raw.satUnconf) / 1e8;

  const allTxs = raw.txs || [];

  // Para xpub → Blockbook da totalsReceived/totalSent oficiales
  // Para plain → calcular desde txs propias (netBTC = lo que el wallet netamente recibió/gastó)
  let totalInBTC, totalSentBTC;
  if (isXpub && raw._totalReceivedBTC !== undefined) {
    totalInBTC  = raw._totalReceivedBTC;
    totalSentBTC = raw._totalSentBTC !== undefined ? raw._totalSentBTC : 0;
  } else {
    // Plain address: netBTC de cada tx ya es lo que el wallet recibió/gastó
    totalInBTC  = allTxs.filter(tx => tx.dir === 'in').reduce((s, tx) => s + (tx.amountBTC || tx.netBTC), 0);
    totalSentBTC = allTxs.filter(tx => tx.dir === 'out').reduce((s, tx) => s + (tx.amountBTC || tx.netBTC), 0);
  }

  const usdTotal = btcTotal * btcPriceUSD;

  const balances = [{
    symbol: 'BTC',
    amount: btcTotal,
    price:  btcPriceUSD,
    pCh24h: 0,
  }];

  const priceWarn = btcPriceUSD === 0 && (raw.txCount > 0 || btcTotal > 0)
    ? '⚠️ Precio BTC no disponible — actualizá el precio en la pestaña Datos'
    : null;

  const totalFeeSats = allTxs.reduce((s, tx) => s + (tx.feeSats || 0), 0);

  return {
    ...w, balances,
    totalUSD: usdTotal,
    stables: [], native: balances, alts: [],
    error: null, priceWarn,
    txHistory: allTxs,
    btcRaw: {
      btcTotal,
      satoshis:  raw.satoshis,
      satUnconf: raw.satUnconf,
      txCount:   raw.txCount,
      addrUsed:  raw.addrUsed,
      source:    raw._source,
      totalFeeSats,
      totalFeeBTC:   totalFeeSats / 1e8,
      totalOutBTC:   totalSentBTC,
      totalInBTC:    totalInBTC,
    },
  };
}

// ─── Fetch wallet — router BTC vs EVM vs BingX ──────────────────────
async function ocFetchWallet(w) {
  // BTC: zpub/xpub/bc1/1/3 → rutas dedicadas
  if (w.conn === 'bitcoin') {
    try {
      return await ocFetchBTC(w);
    } catch(e) {
      return { ...w, balances: [{ symbol:'BTC', amount:0, price:0, pCh24h:0 }],
               totalUSD: 0, stables:[], native:[], alts:[], error: e.message,
               txHistory: [], btcRaw: null };
    }
  }

  // BingX → Apps Script proxy params
  if (w.conn === 'bingx') {
    try {
      const d = await ocFetch({ action:'bingx', apikey:w.addr });
      if (d.error) throw new Error(d.error);
      const appData = getData() || {};
      const btcP = parseFloat(appData.precioActual) || 0;

      let rawBals = Array.isArray(d) ? d : (d.data || []);

      // Asignar precios y 24h a cada moneda
      for (let b of rawBals) {
         let s = (b.symbol || '').toUpperCase();
         if (['USDT','USDC','BUSD','DAI','FDUSD'].includes(s)) b.price = 1.0;
         else if (s === 'BTC' && btcP > 0) b.price = btcP;
         else {
            // Intentar recuperar el precio de este Altcoin o moneda desde Binance Público
            try {
               let r = await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${s}USDT`);
               if (r.ok) { let j = await r.json(); b.price = parseFloat(j.price); }
               else b.price = 0;
            } catch(e) { b.price = 0; }
         }
         b.pCh24h = 0; // Se podría buscar un ticker 24h, pero por simplicidad el %24h queda estático
      }
      const balances = rawBals;
      const totalUSD = balances.reduce((s, b) => s + ((b.amount||0) * (b.price||0)), 0);
      const stables  = balances.filter(b => ['USDT','USDC','BUSD','DAI','BSC-USD'].includes(b.symbol));
      const native   = balances.filter(b => ['BNB','ETH','BTC'].includes(b.symbol));
      const alts     = balances.filter(b => !['USDT','USDC','BUSD','DAI','BSC-USD','BNB','ETH','BTC'].includes(b.symbol));
      return { ...w, balances, totalUSD, stables, native, alts, error: null, txHistory: [], btcRaw: null };
    } catch(e) {
      return { ...w, balances: [], totalUSD: 0, stables:[], native:[], alts:[], error: 'BingX requiere API y Secret Key (Server: '+e.message+')', txHistory: [], btcRaw: null };
    }
  }

  // EVM (BSC, ETH, etc.) → Apps Script proxy + CoinStats
  try {
    const d = await ocFetch({ action:'balance', address:w.addr, connectionId:w.conn });
    if (d.error) throw new Error(d.error);
    const balances = Array.isArray(d) ? d : (d.data || []);
    const totalUSD = balances.reduce((s, b) => s + ((b.amount||0) * (b.price||0)), 0);
    const stables  = balances.filter(b => ['USDT','USDC','BUSD','DAI','BSC-USD'].includes(b.symbol));
    const native   = balances.filter(b => ['BNB','ETH','BTC'].includes(b.symbol));
    const alts     = balances.filter(b => !['USDT','USDC','BUSD','DAI','BSC-USD','BNB','ETH','BTC'].includes(b.symbol));
    return { ...w, balances, totalUSD, stables, native, alts, error: null,
             txHistory: [], btcRaw: null };
  } catch(e) {
    return { ...w, balances: [], totalUSD: 0, stables:[], native:[], alts:[], error: e.message,
             txHistory: [], btcRaw: null };
  }
}

// ─── Scan todas las wallets ──────────────────────────────────────────
async function ocScanAll() {
  ocLoad(); // siempre re-leer desde localStorage — garantiza wallets frescas post-import
  const res = document.getElementById('oc-result');
  if (!ocWallets.length) {
    if (res) res.innerHTML = `<div class="oc-empty"><div class="oc-empty-icon">🔎</div><div>Agregá una wallet para comenzar</div></div>`;
    return;
  }
  if (res) res.innerHTML = `<div class="oc-loading"><div class="oc-spinner"></div><span>Escaneando ${ocWallets.length} wallet(s)...</span></div>`;

  Object.values(_ocCharts).forEach(c => { try { c.destroy(); } catch{} });
  Object.keys(_ocCharts).forEach(k => delete _ocCharts[k]);

  let results;
  try {
    results = await Promise.all(ocWallets.map(w => ocFetchWallet(w)));
  } catch(e) {
    if (res) res.innerHTML = `<div style="padding:20px;color:var(--red);font-size:11px">❌ Error en scan: ${e.message}</div>`;
    console.error('ocScanAll error:', e);
    return;
  }

  const totalUSD  = results.reduce((s, r) => s + (r.totalUSD || 0), 0);
  const totalBTC  = results.reduce((s, r) => s + (r.balances || []).filter(b => b.symbol === 'BTC').reduce((ss, b) => ss + (b.amount || 0), 0), 0);
  const stableUSD = results.reduce((s,r)=>s+(r.stables||[]).reduce((ss,b)=>ss+((b.amount||0)*(b.price||0)),0),0);
  const totalTxs  = results.filter(r=>r.conn==='bitcoin').reduce((s,r)=>s+(r.btcRaw?.txCount||0),0);
  const failedWallets = results.filter(r => r.error).map(r => r.label || r.addr);

  window.ocGlobalData = {
    valid: failedWallets.length === 0,
    partial: failedWallets.length > 0,
    failedWallets,
    totalUSD, totalBTC, stableUSD, totalTxs, wallets: results.length,
  };

  const threshElem = document.getElementById('oc-threshold');
  const threshold = (threshElem ? parseFloat(threshElem.value) : 500) || 500;

  if (res) {
    res.innerHTML = `
      ${ocRenderSummary(results, totalUSD)}
      ${results.map((r, i) => ocRenderWalletCard(r, i, threshold)).join('')}
    `;
    results.forEach((r, i) => {
      const walletIdx = ocWallets.findIndex(w => w.addr === r.addr);
      const hideZero = ocWallets[walletIdx]?.hideZero ?? false;
      const visible = hideZero ? r.balances.filter(b => (b.amount||0)*(b.price||0) > 0) : r.balances;
      if (visible && visible.length > 1) ocInitPie('oc-pie-'+i, visible);
    });
  }

  // Notificar a dashboard/analisis — siempre, independientemente del tab activo
  window.dispatchEvent(new CustomEvent('onchain:updated'));
}

function ocRenderSummary(results, totalUSD) {
  const d = window.ocGlobalData || { totalBTC:0, stableUSD:0, totalTxs:0 };
  return `
  <div class="oc-kpi-row" style="margin-bottom:16px">
    <div class="oc-kpi gold"><div class="oc-kpi-label">💰 Portfolio Total</div><div class="oc-kpi-value" style="color:var(--gold)">$${ocFmt(totalUSD)}</div><div class="oc-kpi-sub">${results.length} wallet(s)</div></div>
    <div class="oc-kpi blue"><div class="oc-kpi-label">🏦 Stablecoins</div><div class="oc-kpi-value" style="color:var(--blue)">$${ocFmt(d.stableUSD)}</div><div class="oc-kpi-sub">${totalUSD>0?((d.stableUSD/totalUSD)*100).toFixed(1):0}% del total</div></div>
    <div class="oc-kpi green"><div class="oc-kpi-label">₿ BTC Total</div><div class="oc-kpi-value" style="color:var(--gold)">${d.totalBTC.toFixed(8)}</div><div class="oc-kpi-sub">Bitcoin</div></div>
    <div class="oc-kpi purple"><div class="oc-kpi-label">🔗 Txs BTC</div><div class="oc-kpi-value" style="color:var(--purple)">${d.totalTxs.toLocaleString()}</div><div class="oc-kpi-sub">Registradas</div></div>
  </div>`;
}

// ─── Render card por wallet ──────────────────────────────────────────
function ocRenderWalletCard(r, idx, threshold) {
  if (r.error) return `<div class="oc-error-box" style="margin-bottom:14px">❌ ${r.label}: ${r.error}</div>`;

  const isBtc    = r.conn === 'bitcoin';
  const behavior = ocBehavior(r);
  const alerts   = ocAlerts(r, threshold);
  const walletIdx = ocWallets.findIndex(w => w.addr === r.addr);
  const hiddenTokens = ocWallets[walletIdx]?.hiddenTokens || [];

  // Filtrar balances según setting
  const visibleBalances = r.balances.filter(b => !hiddenTokens.includes(b.symbol));
  const hiddenCount = r.balances.length - visibleBalances.length;

  // ── Tabla de activos ──
  let noBalancesHtml = '';
  if (!visibleBalances.length && hiddenCount > 0) {
    noBalancesHtml = `<div style="text-align:center;padding:16px;color:var(--muted);font-size:10px">
      <div style="font-size:20px;margin-bottom:6px">👻</div>
      Todos los activos están ocultos — <a href="javascript:void(0)" onclick="ocUnhideAllTokens(${walletIdx})" style="color:var(--blue)">mostrar todos</a>
    </div>`;
  }

  const rows = visibleBalances.map(b => {
    const usd = (b.amount||0) * (b.price||0);
    const pct = r.totalUSD > 0 ? (usd/r.totalUSD*100).toFixed(1) : '0';
    const cat = ['USDT','USDC','BUSD','DAI','BSC-USD'].includes(b.symbol) ? '🟢 Stable' :
                ['BNB','ETH','BTC'].includes(b.symbol) ? '🔵 Nativo' : '🟡 Altcoin';
    const big = usd > threshold;
    const ch24 = isBtc
      ? '<span style="color:var(--muted2)">—</span>'
      : `<span style="color:${(b.pCh24h||0)>=0?'var(--green)':'var(--red)'}">${(b.pCh24h||0)>=0?'+':''}${(b.pCh24h||0).toFixed(2)}%</span>`;
    const rowBg = big ? 'background:rgba(245,166,35,.05)' : '';
    return `<tr style="${rowBg}">
      <td style="padding:6px 8px;font-weight:600;color:${usd===0?'var(--muted2)':'var(--text)'}">${b.symbol}</td>
      <td style="padding:6px 8px;color:var(--muted);font-size:9px">${cat}</td>
      <td style="padding:6px 8px;text-align:right;color:${usd===0?'var(--muted2)':'var(--text)'}">${(b.amount||0).toLocaleString('es-AR',{maximumFractionDigits:isBtc?8:6})}</td>
      <td style="padding:6px 8px;text-align:right;color:${big?'var(--gold)':(usd===0?'var(--muted2)':'var(--text)')}">$${ocFmt(usd)}</td>
      <td style="padding:6px 8px;text-align:right;color:var(--muted)">${pct}%</td>
      <td style="padding:6px 8px;text-align:right;font-size:9px">${ch24}</td>
      <td style="padding:6px 8px;text-align:right;width:20px"><button onclick="ocToggleHideToken(${walletIdx},'${b.symbol}')" style="background:transparent;border:none;cursor:pointer;font-size:10px;color:var(--muted2);padding:0" title="Ocultar" onmouseover="this.style.color='var(--red)'" onmouseout="this.style.color='var(--muted2)'">✕</button></td>
    </tr>`;
  }).join('');

  const hiddenNoteHtml = hiddenCount > 0 && visibleBalances.length > 0
    ? `<div style="text-align:center;font-size:9px;color:var(--muted2);padding-top:8px">
         👀 ${hiddenCount} activo(s) oculto(s) — <a href="javascript:void(0)" onclick="ocUnhideAllTokens(${walletIdx})" style="color:var(--blue);text-decoration:none">Ver todos</a>
       </div>`
    : '';

  // ── Panel metadata BTC ──
  let btcMetaPanel = '';
  if (isBtc && r.btcRaw) {
    const br = r.btcRaw;
    btcMetaPanel = `
    <div style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:12px;margin-top:10px">
      <div class="oc-card-title"><span>⛓ On-Chain BTC</span></div>
      <div class="oc-stat-row"><span class="oc-stat-label">Balance confirmado</span><span class="oc-stat-val" style="color:var(--gold)">${br.btcTotal.toFixed(8)} ₿</span></div>
      <div class="oc-stat-row"><span class="oc-stat-label">En satoshis</span><span class="oc-stat-val">${br.satoshis.toLocaleString()} sats</span></div>
      ${br.satUnconf > 0 ? `<div class="oc-stat-row"><span class="oc-stat-label">Sin confirmar</span><span class="oc-stat-val" style="color:var(--gold)">${(br.satUnconf/1e8).toFixed(8)} ₿</span></div>` : ''}
      ${br.totalInBTC > 0  ? `<div class="oc-stat-row"><span class="oc-stat-label">Total recibido</span><span class="oc-stat-val" style="color:var(--green)">+${br.totalInBTC.toFixed(8)} ₿</span></div>` : ''}
      ${br.totalOutBTC > 0 ? `<div class="oc-stat-row"><span class="oc-stat-label">Total enviado</span><span class="oc-stat-val" style="color:var(--red)">-${br.totalOutBTC.toFixed(8)} ₿</span></div>` : ''}
      ${br.totalFeeBTC > 0 ? `<div class="oc-stat-row"><span class="oc-stat-label">Fees pagados (total)</span><span class="oc-stat-val" style="color:var(--muted)">${br.totalFeeBTC.toFixed(8)} ₿</span></div>` : ''}
      <div class="oc-stat-row"><span class="oc-stat-label">Txs totales</span><span class="oc-stat-val">${(br.txCount||0).toLocaleString()}</span></div>
      ${br.addrUsed > 1 ? `<div class="oc-stat-row"><span class="oc-stat-label">Direcciones usadas (xpub)</span><span class="oc-stat-val">${br.addrUsed.toLocaleString()}</span></div>` : ''}
      <div class="oc-stat-row"><span class="oc-stat-label">Fuente</span><span class="oc-stat-val" style="color:var(--muted);font-size:9px">${br.source || 'mempool.space'}</span></div>
    </div>`;
  }

  // ── Aviso precio BTC ──
  const priceWarnHtml = r.priceWarn
    ? `<div class="oc-alert-item warn" style="margin-bottom:10px"><span>⚠️</span><span>${r.priceWarn}</span></div>`
    : '';

  // ── Historial de transacciones BTC Integrado ──
  let historyHtml = '';
  if (isBtc && r.txHistory && r.txHistory.length) {
    const txCount = r.txHistory.length;
    historyHtml = `
      <details style="margin-top:16px;border-top:1px solid var(--border);padding-top:12px">
        <summary style="font-family:var(--sans);font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:1px;color:var(--muted);display:flex;align-items:center;gap:8px;cursor:pointer;user-select:none">
          📋 Historial On-Chain <span style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:1px 7px;font-size:9px;color:var(--text)">${txCount} txs</span>
        </summary>
        <div style="margin-top:12px">
          ${ocRenderTxHistory(r.txHistory, r.btcRaw)}
        </div>
      </details>`;
  } else if (isBtc && r.btcRaw && r.btcRaw.txCount > 0) {
    historyHtml = `
      <div style="margin-top:16px;border-top:1px solid var(--border);padding-top:12px">
        <div class="oc-card-title"><span>📋 Historial On-Chain</span></div>
        <div style="font-size:10px;color:var(--muted);padding:8px 0;text-align:center">
          ℹ️ ${r.btcRaw.txCount} transacción(es) en la blockchain<br>
          <span style="font-size:9px;color:var(--muted2)">El historial completo requiere proxy/xpub</span>
        </div>
      </div>`;
  }

  // ── Construir card base ──
  let cardHtml = `
  <div class="oc-card" style="margin-bottom:16px">
    ${priceWarnHtml}
    <div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:14px">
      <div>
        <span id="oc-card-title-${walletIdx}" style="font-family:var(--sans);font-size:14px;font-weight:800;color:var(--text)">${r.label}</span>
        <span class="oc-badge ${isBtc?'btc':'evm'}" style="margin-left:8px">${isBtc?'BITCOIN':'BSC'}</span>
        <div class="oc-addr-pill" style="margin-top:4px">${r.addr.slice(0,20)}...${r.addr.slice(-6)}</div>
      </div>
      <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:4px">
        <div style="font-family:var(--sans);font-size:20px;font-weight:800;color:var(--gold)">$${ocFmt(r.totalUSD)}</div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end">${behavior.chip}</div>
      </div>
    </div>

    <div class="oc-row-2">
      <!-- Activos + metadata BTC -->
      <div>
        ${noBalancesHtml}
        <div style="overflow-x:auto;${noBalancesHtml?'display:none':''}" id="oc-bal-table-${idx}">
          <table style="width:100%;border-collapse:collapse;font-size:10px">
            <thead>
              <tr style="border-bottom:1px solid var(--border)">
                <th style="padding:4px 8px;text-align:left;color:var(--muted);font-weight:500">Token</th>
                <th style="padding:4px 8px;text-align:left;color:var(--muted);font-weight:500">Tipo</th>
                <th style="padding:4px 8px;text-align:right;color:var(--muted);font-weight:500">Balance</th>
                <th style="padding:4px 8px;text-align:right;color:var(--muted);font-weight:500">USD</th>
                <th style="padding:4px 8px;text-align:right;color:var(--muted);font-weight:500">%</th>
                <th style="padding:4px 8px;text-align:right;color:var(--muted);font-weight:500">24h</th>
                <th style="width:20px"></th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          ${hiddenNoteHtml}
        </div>
        ${btcMetaPanel}
      </div>

      <!-- Pie + alertas -->
      <div style="display:flex;flex-direction:column;gap:12px">
        ${visibleBalances.length > 1 ? `
        <div style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:12px">
          <div class="oc-card-title"><span>Distribución</span></div>
          <div style="display:flex;justify-content:center"><canvas id="oc-pie-${idx}" width="120" height="120"></canvas></div>
          <div id="oc-leg-${idx}" style="margin-top:8px"></div>
        </div>` : ''}
        ${alerts.length ? `
        <div style="background:var(--bg3);border:1px solid var(--border);border-radius:var(--radius);padding:12px">
          <div class="oc-card-title"><span>🚨 Alertas</span></div>
          ${alerts.map(a=>`<div class="oc-alert-item ${a.type}"><span>${a.icon}</span><span>${a.msg}</span></div>`).join('')}
        </div>` : ''}
      </div>
    </div>

    ${historyHtml}
  </div>`;

  return cardHtml;
}

// ─── Render historial de transacciones BTC — versión enriquecida ───────
function ocRenderTxHistory(txs, btcRaw) {
  if (!txs || !txs.length) return `<div style="text-align:center;padding:20px;color:var(--muted);font-size:10px">Sin transacciones registradas</div>`;

  // Usar totales oficiales de btcRaw cuando estén disponibles (xpub),
  // si no calcular desde txs
  const totalFeeSats = txs.reduce((s, tx) => s + (tx.feeSats || 0), 0);
  const totalInBTC   = btcRaw?.totalInBTC  ?? txs.filter(tx => tx.dir === 'in').reduce((s, tx) => s + (tx.amountBTC || tx.netBTC), 0);
  const totalOutBTC  = btcRaw?.totalOutBTC ?? txs.filter(tx => tx.dir === 'out').reduce((s, tx) => s + (tx.amountBTC || tx.netBTC), 0);
  const avgFeeVb     = txs.filter(tx => tx.vsize > 0).reduce((s, tx, _, a) => s + (tx.feePerVb || 0) / a.length, 0);

  const summaryRow = `
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;margin-bottom:12px">
    <div style="background:var(--bg3);border:1px solid var(--border);border-radius:6px;padding:8px 10px;text-align:center">
      <div style="font-size:8px;color:var(--muted);text-transform:uppercase;letter-spacing:.8px">Recibido</div>
      <div style="font-size:12px;font-weight:700;color:var(--green);margin-top:3px">+${totalInBTC.toFixed(6)} ₿</div>
    </div>
    <div style="background:var(--bg3);border:1px solid var(--border);border-radius:6px;padding:8px 10px;text-align:center">
      <div style="font-size:8px;color:var(--muted);text-transform:uppercase;letter-spacing:.8px">Enviado</div>
      <div style="font-size:12px;font-weight:700;color:var(--red);margin-top:3px">-${totalOutBTC.toFixed(6)} ₿</div>
    </div>
    <div style="background:var(--bg3);border:1px solid var(--border);border-radius:6px;padding:8px 10px;text-align:center">
      <div style="font-size:8px;color:var(--muted);text-transform:uppercase;letter-spacing:.8px">Fees Total</div>
      <div style="font-size:12px;font-weight:700;color:var(--muted);margin-top:3px">${(totalFeeSats/1e8).toFixed(8)} ₿</div>
    </div>
    <div style="background:var(--bg3);border:1px solid var(--border);border-radius:6px;padding:8px 10px;text-align:center">
      <div style="font-size:8px;color:var(--muted);text-transform:uppercase;letter-spacing:.8px">Avg Fee</div>
      <div style="font-size:12px;font-weight:700;color:var(--muted);margin-top:3px">${avgFeeVb > 0 ? avgFeeVb.toFixed(1) + ' sat/vB' : '—'}</div>
    </div>
  </div>`;

  // Limpiar movimientos automáticos/cambio con impacto neto nulo
  const filteredTxs = txs.filter(tx => (tx.amountBTC || tx.netBTC) > 0.00000010);

  if (!filteredTxs.length) return `<div style="text-align:center;padding:20px;color:var(--muted);font-size:10px">Transacciones descartadas (sólo movimientos de cambio/internos)</div>`;

  const rows = filteredTxs.map(tx => {
    const isIn     = tx.dir === 'in';
    const dirCol   = isIn ? 'var(--green)' : 'var(--red)';
    const dateStr  = tx.date
      ? tx.date.toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'2-digit'})
        + ' ' + tx.date.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})
      : '—';
    const confBadge = tx.confirmed
      ? `<span style="font-size:7px;background:rgba(0,229,160,.1);color:var(--green);border:1px solid rgba(0,229,160,.2);border-radius:3px;padding:1px 4px">✓ ${tx.blockHeight||'blk'}</span>`
      : `<span style="font-size:7px;background:rgba(245,166,35,.1);color:var(--gold);border:1px solid rgba(245,166,35,.2);border-radius:3px;padding:1px 4px">⏳ mempool</span>`;

    // amountBTC = lo que realmente recibió/envió el wallet (campo oficial de Blockbook)
    // Para xpub esto es correcto; para plain address se calcula de los UTXOs propios
    const amountBTC = tx.amountBTC || tx.netBTC;

    // Contrapartes: salida → receivers, entrada → senders
    const peers = isIn ? (tx.inPeers || []) : (tx.outPeers || []);
    const peerHtml = peers.length
      ? peers.map(p => {
          const short = p.addr && p.addr !== 'unknown'
            ? p.addr.slice(0,8) + '...' + p.addr.slice(-6)
            : (p.sats > 0 ? `${(p.sats/1e8).toFixed(6)} ₿` : '?');
          return `<div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:2px">
            <span style="color:var(--muted2);font-size:8px;font-family:var(--font)">${short}</span>
            ${p.sats > 0 ? `<span style="color:var(--muted);font-size:8px">${(p.sats/1e8).toFixed(6)} ₿</span>` : ''}
          </div>`;
        }).join('')
      : `<span style="color:var(--muted2);font-size:8px">${isIn ? 'coinbase / mining' : 'auto-move / self'}</span>`;

    const feeStr  = tx.feeSats > 0
      ? `${tx.feeSats.toLocaleString()} sats`
      : '—';
    const feeVbStr = tx.feePerVb > 0
      ? `<span style="color:var(--muted2);font-size:7px">(${tx.feePerVb} sat/vB)</span>`
      : '';
    const vsizeStr = tx.vsize > 0 ? `${tx.vsize} vB` : '';

    const txLink = tx.txid
      ? `<a href="https://mempool.space/tx/${tx.txid}" target="_blank" style="color:var(--blue);text-decoration:none;font-size:8px" title="Ver en mempool.space">⧉</a>`
      : '';
    const txShort = tx.txid ? `<span style="color:var(--muted2);font-size:8px">${tx.txid.slice(0,10)}...</span>` : '';

    return `<tr style="border-bottom:1px solid rgba(26,58,82,.12);transition:background .1s" onmouseover="this.style.background='rgba(56,189,248,.04)'" onmouseout="this.style.background=''">
      <td style="padding:7px 8px;text-align:center;font-size:16px;color:${dirCol};font-weight:700;width:32px;vertical-align:middle">${isIn?'↓':'↑'}</td>
      <td style="padding:7px 8px;vertical-align:middle">
        <div style="font-weight:600;font-size:12px;color:${dirCol}">${isIn?'+':'-'}${amountBTC.toFixed(8)} ₿</div>
        <div style="display:flex;align-items:center;gap:5px;margin-top:3px;flex-wrap:wrap">
          <span style="font-size:9px;color:var(--muted)">${dateStr}</span>
          ${confBadge}
        </div>
      </td>
      <td style="padding:7px 8px;vertical-align:middle;font-size:8px;color:var(--muted)">${peerHtml}</td>
      <td style="padding:7px 8px;text-align:right;vertical-align:middle">
        <div style="color:var(--muted);font-size:9px">${feeStr} ${feeVbStr}</div>
        ${vsizeStr ? `<div style="color:var(--muted2);font-size:7px;margin-top:1px">${vsizeStr}</div>` : ''}
        <div style="margin-top:3px">${txShort} ${txLink}</div>
      </td>
    </tr>`;
  }).join('');

  return summaryRow + `
  <div style="overflow-x:auto;max-height:600px;overflow-y:auto">
    <table style="width:100%;border-collapse:collapse;font-size:10px;min-width:600px">
      <thead style="position:sticky;top:0;z-index:1">
        <tr style="background:var(--bg2)">
          <th style="padding:5px 8px;text-align:center;color:var(--muted);font-weight:500;font-size:9px;width:32px;border-bottom:1px solid var(--border)">Dir</th>
          <th style="padding:5px 8px;text-align:left;color:var(--muted);font-weight:500;font-size:9px;border-bottom:1px solid var(--border)">Monto / Fecha</th>
          <th style="padding:5px 8px;text-align:left;color:var(--muted);font-weight:500;font-size:9px;border-bottom:1px solid var(--border)">Contraparte(s)</th>
          <th style="padding:5px 8px;text-align:right;color:var(--muted);font-weight:500;font-size:9px;border-bottom:1px solid var(--border)">Fee / TxID</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

// ─── Comportamiento ──────────────────────────────────────────────────
function ocBehavior(r) {
  const stablePct = r.totalUSD > 0 ? r.stables.reduce((s,b)=>s+(b.amount*b.price),0) / r.totalUSD : 0;
  const hasHistory = r.txHistory && r.txHistory.length > 0;
  let type, label;
  if (r.totalUSD === 0 && !hasHistory) { type='dormant';     label='💤 Vacía'; }
  else if (r.totalUSD === 0 && hasHistory) { type='dormant'; label='📭 Historial only'; }
  else if (stablePct > 0.7) { type='accumulator'; label='🏦 Acumulador Stable'; }
  else if (stablePct > 0.4) { type='trader';      label='🔄 Mixto'; }
  else                       { type='smart';       label='📈 Risk-On'; }
  return { chip: `<span class="oc-behavior-chip ${type}">${label}</span>` };
}

// ─── Alertas ─────────────────────────────────────────────────────────
function ocAlerts(r, threshold) {
  const alerts = [];
  if (!r.balances || !r.balances.length) return alerts;
  if (r.totalUSD > 100000) alerts.push({type:'warn',icon:'🐋',msg:`Portfolio >$100K — whale wallet`});
  r.balances.forEach(b => {
    const usd = (b.amount||0)*(b.price||0);
    const pct = r.totalUSD>0 ? usd/r.totalUSD : 0;
    if (pct > 0.9 && r.balances.length > 1) alerts.push({type:'warn',icon:'⚠️',msg:`${b.symbol} concentra el ${(pct*100).toFixed(0)}% del portfolio`});
    if ((b.pCh24h||0) < -15) alerts.push({type:'danger',icon:'📉',msg:`${b.symbol} cayó ${b.pCh24h.toFixed(1)}% en 24h`});
  });
  return alerts;
}

// ─── Pie chart ───────────────────────────────────────────────────────
function ocInitPie(canvasId, balances) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === 'undefined') return;
  try { if (_ocCharts[canvasId]) _ocCharts[canvasId].destroy(); } catch{}
  const COLORS = ['#f5a623','#38bdf8','#00e5a0','#a78bfa','#ff4d6d','#ffd166','#0ea5e9','#00c888'];
  const items = balances.map((b,i) => ({
    label: b.symbol,
    value: (b.amount||0)*(b.price||0),
    color: COLORS[i % COLORS.length]
  })).filter(i=>i.value>0);
  if (!items.length) return;
  _ocCharts[canvasId] = new Chart(canvas, {
    type:'doughnut',
    data:{ labels:items.map(i=>i.label), datasets:[{data:items.map(i=>i.value),backgroundColor:items.map(i=>i.color),borderWidth:0,hoverOffset:4}] },
    options:{ responsive:false, cutout:'60%', plugins:{ legend:{display:false}, tooltip:{callbacks:{label:ctx=>` ${ctx.label}: $${ocFmt(ctx.raw)}`}} } }
  });
  const leg = document.getElementById(canvasId.replace('oc-pie-','oc-leg-'));
  if (leg) leg.innerHTML = items.map(i=>`<div style="display:flex;align-items:center;gap:5px;font-size:9px;margin-bottom:2px"><div style="width:8px;height:8px;border-radius:2px;background:${i.color};flex-shrink:0"></div><span style="color:var(--muted)">${i.label}</span><span style="color:var(--text);margin-left:auto">$${ocFmt(i.value)}</span></div>`).join('');
}

// ─── Utils ───────────────────────────────────────────────────────────
const ocFmt = n => (n||0).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});

// ─── Expose on window ────────────────────────────────────────────────
window.ocAddWallet = ocAddWallet;
window.ocQuickAdd = ocQuickAdd;
window.ocRemoveWallet = ocRemoveWallet;
window.ocScanAll = ocScanAll;
window.ocStartEdit = ocStartEdit;
window.ocCancelEdit = ocCancelEdit;
window.ocSaveLabel = ocSaveLabel;
window.ocToggleHideToken = ocToggleHideToken;
window.ocUnhideAllTokens = ocUnhideAllTokens;
