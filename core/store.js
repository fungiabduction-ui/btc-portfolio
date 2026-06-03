export const SK = 'btc-motor-v5';  // exportado — lo usa api-precio.js para escribir sin ghAutoPush

export function getData() {
  try { return JSON.parse(localStorage.getItem(SK)) || null; } catch { return null; }
}

export function saveData(d) {
  d.updatedAt = new Date().toISOString();
  localStorage.setItem(SK, JSON.stringify(d));
}

export function emptyData() {
  return {
    lotes: [], ventas: [], retiros: [],
    precioActual: 0, precioAnterior: 0,
    precioHigh24: 0, precioLow24: 0, vol24: 0
  };
}
