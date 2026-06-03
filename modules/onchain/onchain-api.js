// ═══════════════════════════════════════════════════════════════════
// onchain-api.js — Pure API layer (no DOM)
// ═══════════════════════════════════════════════════════════════════

export const OC_PROXY = 'https://script.google.com/macros/s/AKfycbzPVxbpEGP0KF3WJKtGk6lQKIFVwfaaPl9LTic-KuW74-7iHUke4c2jZ56-Cx7TviSk/exec';

export const OC_MEMPOOL_NODES = [
  'https://mempool.space',
  'https://blockstream.info',  // mismo formato, fallback
];

export function ocFetchWithTimeout(url, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

export function ocIsXpub(addr) {
  return /^(zpub|xpub|ypub|Zpub|Xpub|Ypub)[a-zA-Z0-9]{50,}/.test(addr);
}

// Fetch dirección plain BTC + historial de txs via mempool.space
export async function ocFetchBtcAddress(addr) {
  let lastErr = '';
  for (const node of OC_MEMPOOL_NODES) {
    try {
      // Balance
      const rBalance = await ocFetchWithTimeout(`${node}/api/address/${addr}`, 9000);
      if (!rBalance.ok) { lastErr = `HTTP ${rBalance.status} en ${node}`; continue; }
      const d = await rBalance.json();
      const confirmed   = (d.chain_stats.funded_txo_sum   - d.chain_stats.spent_txo_sum);
      const unconfirmed = (d.mempool_stats.funded_txo_sum - d.mempool_stats.spent_txo_sum);
      const satoshis    = Math.max(0, confirmed);
      const satUnconf   = Math.max(0, unconfirmed);
      const txCount     = (d.chain_stats.tx_count || 0) + (d.mempool_stats.tx_count || 0);

      // Historial de txs — enriquecido con contrapartes y fees
      let txs = [];
      try {
        const rTxs = await ocFetchWithTimeout(`${node}/api/address/${addr}/txs`, 12000);
        if (rTxs.ok) {
          const rawTxs = await rTxs.json();
          txs = rawTxs.slice(0, 20).map(tx => {
            const myIns  = tx.vin.filter(v => v.prevout?.scriptpubkey_address === addr);
            const myOuts = tx.vout.filter(v => v.scriptpubkey_address === addr);
            const isSent = myIns.length > 0;

            const inSats  = myIns.reduce((s, v)  => s + (v.prevout?.value || 0), 0);
            const outSats= myOuts.reduce((s, v)  => s + (v.value || 0), 0);
            const netSats= isSent ? (outSats - inSats) : (inSats - outSats);

            const feeSats    = tx.fee || 0;
            const vsize      = tx.vsize || tx.weight / 4 || 0;
            const feePerVb   = vsize > 0 ? (feeSats / vsize) : 0;

            // Contrapartes de salida (destinatarios)
            const outPeers = isSent
              ? tx.vout.filter(v => v.scriptpubkey_address && v.scriptpubkey_address !== addr)
                        .map(v => ({ addr: v.scriptpubkey_address, sats: v.value }))
              : [];
            // Contrapartes de entrada (remitentes)
            const inPeers = !isSent
              ? myIns.map(v => ({ addr: v.prevout?.scriptpubkey_address, sats: v.prevout?.value || 0 }))
                      .filter(p => p.addr && p.addr !== addr)
              : [];

            return {
              txid:         tx.txid,
              dir:          isSent ? 'out' : 'in',
              netBTC:       Math.abs(netSats) / 1e8,
              inBTC:        isSent ? 0 : inSats / 1e8,
              outBTC:       isSent ? outSats / 1e8 : 0,
              feeSats,
              feeBTC:       feeSats / 1e8,
              feePerVb:     Math.round(feePerVb),
              vsize,
              date:         tx.status?.block_time ? new Date(tx.status.block_time * 1000) : null,
              confirmed:    tx.status?.confirmed ?? false,
              blockHeight:  tx.status?.block_height ?? null,
              outPeers,
              inPeers,
            };
          });
        }
      } catch(_) {}

      return { satoshis, satUnconf, txCount, addrUsed: 1, _source: node, txs };
    } catch(e) {
      lastErr = e.message || String(e);
    }
  }
  throw new Error(`mempool.space inaccesible — ${lastErr}`);
}

// Fetch zpub/xpub via Apps Script proxy → Blockbook con historial de txs enriquecido
export async function ocFetchBtcXpub(addr) {
  const url = OC_PROXY + '?action=btcXpub&address=' + encodeURIComponent(addr);
  const r = await ocFetchWithTimeout(url, 18000);
  if (!r.ok) throw new Error(`Proxy error HTTP ${r.status}`);
  const d = await r.json();
  if (d.error) throw new Error(d.error);

  // ── IMPORTANTE: usar los valores agregados que Blockbook calcula ──
  // NO sumar manualmente outputs — son incorrectos para xpub/ypub/zpub
  // Blockbook ya sabe qué outputs pertenecen a la wallet derivada
  const satoshis  = Math.max(0, parseInt(d.balance || '0', 10));
  const satUnconf = Math.max(0, parseInt(d.unconfirmedBalance || '0', 10));

  // Totales oficiales de Blockbook
  const totalReceivedSats = parseInt(d.totalReceived || '0', 10);
  const totalSentSats     = parseInt(d.totalSent || '0', 10);
  const btcTotal          = satoshis / 1e8;
  const totalReceivedBTC  = totalReceivedSats / 1e8;
  const totalSentBTC      = totalSentSats / 1e8;

  // ── Transacciones — inferir dirección desde inputs/outputs propios ──
  // Blockbook no siempre provee `direction`; hay que calcularlo.
  // Para xpub: si vin incluye outputs propios ya gastados → es SEND.
  // Si no → RECEIVE.
  const txs = (d.transactions || []).slice(0, 20).map(tx => {
    const feeSats    = parseInt(tx.fees || '0', 10);
    const vsize      = tx.size || 0;
    const feePerVb   = vsize > 0 ? Math.round(feeSats / vsize) : 0;

    // Detectar si es SEND: algún input es propio y ya fue gastado (spent en un tx posterior)
    // Si NO hay inputs propios → es RECEIVE
    // Para xpub con `isOwn`, los inputs propios del wallet indican envío
    const hasOwnInput = (tx.vin || []).some(i => i.isOwn === true);
    const hasOwnOutput = (tx.vout || []).some(o => o.isOwn === true);
    const isSent = hasOwnInput && hasOwnOutput;

    // amountBTC = lo que el wallet recibió netamente en esta tx
    // Blockbook tx.value ya está calculado: positivo = receive, negativo = send
    const valueRaw = parseFloat(tx.value || '0');
    const amountBTC = Math.abs(valueRaw) / 1e8;

    // Para receives: amountBTC es lo recibido
    // Para sends: amountBTC es lo enviado (neto, después de restar change)
    // Los send amounts en Blockbook ya restan el change output propio
    const dir    = isSent ? 'out' : 'in';
    const netBTC = amountBTC;

    // Contrapartes: para SEND → destinatarios (vout no propios)
    // Para RECEIVE → remitentes (vin no propios)
    const outPeers = isSent
      ? (tx.vout || [])
          .filter(o => o.isOwn !== true && o.addresses && o.addresses[0])
          .map(o => ({ addr: o.addresses[0], sats: parseInt(o.value || '0', 10) }))
      : [];
    const inPeers = !isSent
      ? (tx.vin || [])
          .filter(i => i.isOwn !== true && i.addresses && i.addresses[0])
          .map(i => ({ addr: i.addresses[0], sats: parseInt(i.prevOut?.value || '0', 10) }))
      : [];

    return {
      txid:        tx.txid,
      dir:         isSent ? 'out' : 'in',
      netBTC:      netBTC,
      amountBTC,
      feeSats,
      feeBTC:      feeSats / 1e8,
      feePerVb,
      vsize,
      date:        tx.blockTime ? new Date(tx.blockTime * 1000) : null,
      confirmed:   !!tx.blockHeight && tx.blockHeight > 0,
      blockHeight: tx.blockHeight || null,
      outPeers,
      inPeers,
    };
  });

  return {
    satoshis, satUnconf,
    txCount:  d.txs || 0,
    addrUsed: d.usedTokens || 0,
    _source:  d._node || 'Trezor Blockbook (proxy)',
    txs,
    // Totales oficiales — estos son los correctos
    _totalReceivedBTC: totalReceivedBTC,
    _totalSentBTC:     totalSentBTC,
    _btcTotal:         btcTotal,
  };
}

// Fetch via proxy (EVM / BingX)
export async function ocFetch(params) {
  const url = OC_PROXY + '?' + Object.entries(params).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
  const r = await fetch(url);
  return r.json();
}
