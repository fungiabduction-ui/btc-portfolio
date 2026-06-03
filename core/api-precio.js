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
    const r = await fetch('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT');
    const t = await r.json();
    if (t?.lastPrice) {
      const precio = parseFloat(t.lastPrice);
      const d = getData() || emptyData();
      d.precioAnterior = d.precioActual;
      d.precioActual   = precio;
      d.precioChg24    = parseFloat(t.priceChangePercent);
      d.vol24          = parseFloat(t.quoteVolume);
      d.precioHigh24   = parseFloat(t.highPrice);
      d.precioLow24    = parseFloat(t.lowPrice);
      localStorage.setItem(SK, JSON.stringify({...d, updatedAt: new Date().toISOString()}));
      updHeader();
      const hi = document.getElementById('hdr-high'); if (hi) hi.textContent = '$' + parseFloat(t.highPrice).toLocaleString();
      const lo = document.getElementById('hdr-low');  if (lo) lo.textContent = '$' + parseFloat(t.lowPrice).toLocaleString();
      const vo = document.getElementById('hdr-vol');  if (vo) vo.textContent = fbil(parseFloat(t.quoteVolume));
      _checkAlertas(precio);
      window.dispatchEvent(new CustomEvent('precio:updated'));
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
    const r = await fetch('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000');
    const json = await r.json();
    const seen = new Set();
    const data = (Array.isArray(json) ? json : [])
      .map(c => ({ time: new Date(c[0]).toISOString().slice(0, 10), value: parseFloat(c[4]) }))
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
