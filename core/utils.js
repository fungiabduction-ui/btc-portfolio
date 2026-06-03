export const fu   = n => '$' + (n||0).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
export const fbtc = n => parseFloat((n||0).toFixed(8)) + ' ₿';
export const fpct = n => (isNaN(n)||n==null) ? '—' : ((n>=0?'+':'')+((n*100).toFixed(2))+'%');
export const fnum = n => (n||0).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
export const fbil = n => {
  const a = Math.abs(n||0);
  if (a>=1e9) return '$'+(a/1e9).toFixed(2)+'B';
  if (a>=1e6) return '$'+(a/1e6).toFixed(2)+'M';
  if (a>=1e3) return '$'+(a/1e3).toFixed(1)+'K';
  return fu(n);
};
export const hoy = () => new Date().toISOString().split('T')[0];
export const d2s = d => d ? new Date(d+'T12:00:00').toLocaleDateString('es-AR') : '—';

export function sN(msg, type='') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = 'show ' + (type||'');
  clearTimeout(window._nt);
  window._nt = setTimeout(() => el.classList.remove('show'), 3500);
}