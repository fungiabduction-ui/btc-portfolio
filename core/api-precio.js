import { getData, emptyData, SK } from './store.js';
import { fbil } from './utils.js';

const AK = 'btc-alerts-v1';

export function getAlertas() {
  try { return JSON.parse(localStorage.getItem(AK)) || []; } catch { return []; }
}

export function saveAlertas(arr) {
  localStorage.setItem(AK, JSON.stringify(arr));
}

function _checkAlertas(precioActual) {
  const alertas = getAlertas();
  let changed = false;
  alertas.forEach(a => {
    if (a.disparada) return;
    const disparar = (a.tipo === 'above' && precioActual >= a.precio)
                  || (a.tipo === 'below' && precioActual <= a.precio);
    if (disparar) {
      a.disparada = true;
      changed = true;
      const tipoLabel = a.tipo === 'above' ? '↑ Subió de' : '↓ Bajó de';
      if (Notification.permission === 'granted') {
        new Notification('₿ BTC Alert', {
          body: `${tipoLabel} $${a.precio.toLocaleString()} — precio actual: $${precioActual.toLocaleString()}`,
          icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">₿</text></svg>'
        });
      }
      window.dispatchEvent(new CustomEvent('alerta:disparada', { detail: a }));
    }
  });
  if (changed) {
    saveAlertas(alertas);
    window.dispatchEvent(new CustomEvent('alertas:updated'));
  }
}

export async function fetchPrecio() {
  try {
    const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=false');
    const data = await r.json();
    if (data?.bitcoin?.usd) {
      const d = getData() || emptyData();
      d.precioAnterior = d.precioActual;
      d.precioActual   = data.bitcoin.usd;
      d.precioChg24    = data.bitcoin.usd_24h_change || 0;
      d.vol24          = data.bitcoin.usd_24h_vol || 0;
      localStorage.setItem(SK, JSON.stringify({...d, updatedAt: new Date().toISOString()}));
      updHeader();
      _checkAlertas(data.bitcoin.usd);
      window.dispatchEvent(new CustomEvent('precio:updated'));
    }
  } catch(e) {}

  try {
    const r2 = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin&order=market_cap_desc&per_page=1&page=1');
    const data2 = await r2.json();
    if (data2?.[0]) {
      const d = getData() || emptyData();
      d.precioHigh24 = data2[0].high_24h || 0;
      d.precioLow24  = data2[0].low_24h || 0;
      localStorage.setItem(SK, JSON.stringify({...d, updatedAt: new Date().toISOString()}));
      document.getElementById('hdr-high').textContent = '$' + (data2[0].high_24h||0).toLocaleString();
      document.getElementById('hdr-low').textContent  = '$' + (data2[0].low_24h||0).toLocaleString();
      document.getElementById('hdr-vol').textContent  = fbil(data2[0].total_volume||0);
    }
  } catch(e) {}
}

const HISTORY_KEY = 'btc-history-v2'; // v2 = 900 days
const HISTORY_TTL = 3600000; // 1 hora en ms

export async function getBtcHistory() {
  try {
    const cached = JSON.parse(localStorage.getItem(HISTORY_KEY));
    if (cached && (Date.now() - cached.fetchedAt) < HISTORY_TTL) return cached.data;
  } catch {}
  try {
    const r = await fetch('https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=900&interval=daily');
    const json = await r.json();
    const seen = new Set();
    const data = (json.prices || [])
      .map(([ts, price]) => ({ time: new Date(ts).toISOString().slice(0, 10), value: price }))
      .filter(p => { if (seen.has(p.time)) return false; seen.add(p.time); return true; });
    if (data.length > 0) {
      localStorage.setItem(HISTORY_KEY, JSON.stringify({ data, fetchedAt: Date.now() }));
    }
    return data;
  } catch {
    return [];
  }
}

export function updHeader() {
  const d = getData(); if (!d) return;
  const p = d.precioActual || 0, ch = d.precioChg24 || 0;
  document.getElementById('hdr-price').textContent = '$' + (p||0).toLocaleString();
  const cel = document.getElementById('hdr-chg');
  cel.textContent = (ch>=0?'+':'') + ch.toFixed(2) + '%';
  cel.className = 'up'; if (ch < 0) cel.className = 'dn';
  document.getElementById('hdr-update').textContent = 'Act: ' + new Date().toLocaleTimeString('es-AR');
}
