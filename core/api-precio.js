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

// ── Shared update logic ───────────────────────────────────────────────
function _applyTicker(precio, chg24, vol, high, low) {
  const d = getData() || emptyData();
  d.precioAnterior = d.precioActual;
  d.precioActual   = precio;
  d.precioChg24    = chg24;
  d.vol24          = vol;
  d.precioHigh24   = high;
  d.precioLow24    = low;
  localStorage.setItem(SK, JSON.stringify({...d, updatedAt: new Date().toISOString()}));
  updHeader();
  const hi = document.getElementById('hdr-high'); if (hi) hi.textContent = '$' + high.toLocaleString();
  const lo = document.getElementById('hdr-low');  if (lo) lo.textContent = '$' + low.toLocaleString();
  const vo = document.getElementById('hdr-vol');  if (vo) vo.textContent = fbil(vol);
  _checkAlertas(precio);
  window.dispatchEvent(new CustomEvent('precio:updated'));
}

// ── REST fallback (llamado una sola vez al inicio) ────────────────────
export async function fetchPrecio() {
  try {
    const r = await fetch('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT');
    const t = await r.json();
    if (t?.lastPrice) {
      _applyTicker(
        parseFloat(t.lastPrice),
        parseFloat(t.priceChangePercent),
        parseFloat(t.quoteVolume),
        parseFloat(t.highPrice),
        parseFloat(t.lowPrice),
      );
    }
  } catch(e) {}
}

// ── WebSocket tiempo real ─────────────────────────────────────────────
let _ws = null;
let _wsTick = 0;

function _connectWS() {
  if (_ws && _ws.readyState < 2) return; // already open or connecting
  _ws = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@ticker');

  _ws.onmessage = (e) => {
    const now = Date.now();
    if (now - _wsTick < 1000) return; // throttle: 1 update/seg max
    _wsTick = now;
    try {
      const t = JSON.parse(e.data);
      _applyTicker(
        parseFloat(t.c),  // last price
        parseFloat(t.P),  // price change %
        parseFloat(t.q),  // quote volume
        parseFloat(t.h),  // 24h high
        parseFloat(t.l),  // 24h low
      );
    } catch {}
  };

  _ws.onclose  = () => setTimeout(_connectWS, 5000); // reconectar en 5s
  _ws.onerror  = () => { try { _ws.close(); } catch {} };
}

// fetch REST inmediato → luego conecta WS para tiempo real
export async function initPrecioWS() {
  await fetchPrecio();   // datos inmediatos al cargar
  _connectWS();          // luego WS toma el relevo
}

const HISTORY_KEY = 'btc-history-v3'; // v3 = OHLCV candlestick format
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
      .map(c => ({
        time:  new Date(c[0]).toISOString().slice(0, 10),
        open:  parseFloat(c[1]),
        high:  parseFloat(c[2]),
        low:   parseFloat(c[3]),
        close: parseFloat(c[4]),
      }))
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
