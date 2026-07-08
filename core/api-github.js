import { getData } from './store.js';
import { SK } from './store.js';
import { sN } from './utils.js';

const GH_KEY = 'btc-gh-config';

function ghCfg(){try{return JSON.parse(localStorage.getItem(GH_KEY)||'{}');}catch{return{};}}

function ghShowStatus(msg,ok=true){
  const el=document.getElementById('gh-status');
  if(!el)return;
  el.style.display='block';
  el.style.borderLeftColor=ok?'var(--green)':'var(--red)';
  el.style.color=ok?'var(--green)':'var(--red)';
  el.innerHTML=msg;
}

function ghSaveToken(){
  const token=(document.getElementById('gh-token').value||'').trim();
  const repo=(document.getElementById('gh-repo').value||'').trim();
  const file=(document.getElementById('gh-file').value||'btc-datos.json').trim();
  if(!token){ghShowStatus('ERROR: Token requerido',false);return;}
  if(!repo||!repo.includes('/')){ghShowStatus('ERROR: Repo debe ser usuario/repo',false);return;}
  localStorage.setItem(GH_KEY,JSON.stringify({token,repo,file}));
  ghShowStatus('✓ Config guardada en este dispositivo.',true);
  sN('GitHub config guardada','ok');
}

function ghLoadConfig(){
  const cfg=ghCfg();
  const tf=document.getElementById('gh-token'),rf=document.getElementById('gh-repo'),ff=document.getElementById('gh-file');
  if(tf&&cfg.token)tf.value=cfg.token;
  if(rf&&cfg.repo)rf.value=cfg.repo;
  if(ff&&cfg.file)ff.value=cfg.file;
  _ghShowFailBanner();
}

async function ghTest(){
  const cfg=ghCfg();
  if(!cfg.token||!cfg.repo){ghShowStatus('ERROR: Configura token y repo primero',false);return;}
  ghShowStatus('Probando conexión...',true);
  try{
    const r=await fetch('https://api.github.com/repos/'+cfg.repo,{headers:{'Authorization':'token '+cfg.token,'Accept':'application/vnd.github.v3+json'}});
    const d=await r.json();
    r.ok?ghShowStatus(`✓ Repo: <b>${d.full_name}</b> — ${d.private?'Privado':'Público'}`,true)
       :ghShowStatus(`ERROR ${r.status}: ${d.message||'Sin acceso'}`,false);
  }catch(e){ghShowStatus('ERROR de red: '+e.message,false);}
}

function b64e(str){const bytes=new TextEncoder().encode(str);let bin='';for(let i=0;i<bytes.byteLength;i++)bin+=String.fromCharCode(bytes[i]);return btoa(bin);}
function b64d(b64){const bin=atob(b64);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return new TextDecoder().decode(bytes);}

async function ghGetSha(cfg){
  try{const r=await fetch('https://api.github.com/repos/'+cfg.repo+'/contents/'+cfg.file+'?t='+Date.now(),{headers:{'Authorization':'token '+cfg.token,'Accept':'application/vnd.github.v3+json'}});return r.ok?(await r.json()).sha:null;}catch{return null;}
}

function _ghPayload(){
  const d = getData();
  let ocWallets = [];
  try { ocWallets = JSON.parse(localStorage.getItem('oc-wallets-v2')) || []; } catch {}
  let acumConfig = null;
  try { acumConfig = JSON.parse(localStorage.getItem('btc-acum-config')) || null; } catch {}
  return { ...d, _ocWallets: ocWallets, _acumConfig: acumConfig };
}

async function ghPush(showMsg){
  const cfg=ghCfg();
  if(!cfg.token||!cfg.repo){if(showMsg)ghShowStatus('ERROR: Configura GitHub primero',false);return;}
  if(showMsg)ghShowStatus('Guardando en GitHub...',true);
  try{
    const jsonStr=JSON.stringify(_ghPayload(),null,2);
    const sha=await ghGetSha(cfg);
    const body={message:'btc-motor sync '+new Date().toISOString().slice(0,16).replace('T',' '),content:b64e(jsonStr)};
    if(sha)body.sha=sha;
    const r=await fetch('https://api.github.com/repos/'+cfg.repo+'/contents/'+cfg.file,{
      method:'PUT',headers:{'Authorization':'token '+cfg.token,'Accept':'application/vnd.github.v3+json','Content-Type':'application/json'},
      body:JSON.stringify(body)
    });
    if(r.ok){
      const now=new Date().toLocaleTimeString('es-AR');
      localStorage.setItem('btc-gh-last',now);
      localStorage.removeItem('btc-gh-fail');
      const si=document.getElementById('gh-sync-info');if(si)si.textContent='Guardado: '+now;
      if(showMsg){ghShowStatus('✓ Guardado en GitHub: '+now,true);sN('Guardado en GitHub','ok');}
    } else {
      const resp=await r.json();
      const msg = 'ERROR '+r.status+': '+(resp.message||'Error');
      localStorage.setItem('btc-gh-fail', new Date().toLocaleTimeString('es-AR')+' — '+msg);
      _ghShowFailBanner();
      if(showMsg)ghShowStatus(msg,false);
    }
  }catch(e){
    localStorage.setItem('btc-gh-fail', new Date().toLocaleTimeString('es-AR')+' — '+e.message);
    _ghShowFailBanner();
    if(showMsg)ghShowStatus('ERROR: '+e.message,false);
  }
}

function _ghShowFailBanner(){
  const fail = localStorage.getItem('btc-gh-fail');
  const si = document.getElementById('gh-sync-info');
  if (si && fail) si.innerHTML = '<span style="color:var(--red)">⚠ Último auto-sync falló: '+fail+'</span>';
}

async function ghPull(showMsg){
  const cfg=ghCfg();
  if(!cfg.token||!cfg.repo){if(showMsg)ghShowStatus('ERROR: Configura GitHub primero',false);return;}
  if(showMsg)ghShowStatus('Cargando desde GitHub...',true);
  try{
    const r=await fetch('https://api.github.com/repos/'+cfg.repo+'/contents/'+cfg.file+'?t='+Date.now(),{headers:{'Authorization':'token '+cfg.token,'Accept':'application/vnd.github.v3+json'}});
    if(r.status===404){if(showMsg)ghShowStatus('Archivo no existe aún. Hacé un Push primero.',true);return;}
    if(!r.ok){const d=await r.json();if(showMsg)ghShowStatus('ERROR '+r.status+': '+(d.message||'Error'),false);return;}
    const meta=await r.json();
    const decoded=JSON.parse(b64d(meta.content.replace(/\n/g,'')));
    if(!decoded.lotes||!Array.isArray(decoded.lotes))throw new Error('Formato inválido: falta lotes[]');
    if(decoded.ventas!==undefined && !Array.isArray(decoded.ventas))throw new Error('Formato inválido: ventas no es un array');
    if(decoded.retiros!==undefined && !Array.isArray(decoded.retiros))throw new Error('Formato inválido: retiros no es un array');
    const hasWalletsField = Object.prototype.hasOwnProperty.call(decoded, '_ocWallets') && Array.isArray(decoded._ocWallets);
    if (hasWalletsField) {
      localStorage.setItem('oc-wallets-v2', JSON.stringify(decoded._ocWallets));
    }
    const hasAcumField = Object.prototype.hasOwnProperty.call(decoded, '_acumConfig');
    if (hasAcumField) {
      if (decoded._acumConfig && typeof decoded._acumConfig === 'object') {
        localStorage.setItem('btc-acum-config', JSON.stringify(decoded._acumConfig));
      } else {
        localStorage.removeItem('btc-acum-config');
      }
    }
    const { _ocWallets, _acumConfig, ...portfolioData } = decoded;
    localStorage.setItem(SK,JSON.stringify(portfolioData));
    localStorage.removeItem('btc-gh-fail');
    window.dispatchEvent(new CustomEvent('data:loaded'));
    const now=new Date().toLocaleTimeString('es-AR');
    const si=document.getElementById('gh-sync-info');if(si)si.textContent='Cargado: '+now;
    if(showMsg){ghShowStatus(`✓ Datos cargados — ${decoded.lotes.length} lotes · ${(decoded.ventas||[]).length} ventas`,true);sN('Datos cargados desde GitHub','ok');}
  }catch(e){if(showMsg)ghShowStatus('ERROR: '+e.message,false);}
}

function ghAutoPush(){
  const cfg=ghCfg();
  if(!cfg.token||!cfg.repo)return;
  ghPush(false).catch(()=>{});
}

async function ghBackup(){
  const cfg=ghCfg();
  if(!cfg.token||!cfg.repo){const el=document.getElementById('gh-backup-status');if(el){el.style.display='';el.style.color='var(--red)';el.textContent='ERROR: Configura GitHub primero';}return;}
  const el=document.getElementById('gh-backup-status');
  if(el){el.style.display='';el.style.color='var(--muted)';el.textContent='Guardando backup...';}
  try{
    const now=new Date();
    const ds=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
    const ts=String(now.getHours()).padStart(2,'0')+String(now.getMinutes()).padStart(2,'0');
    const bf='backups/backup_'+ds+'_'+ts+'.json';
    const r=await fetch('https://api.github.com/repos/'+cfg.repo+'/contents/'+bf,{
      method:'PUT',headers:{'Authorization':'token '+cfg.token,'Accept':'application/vnd.github.v3+json','Content-Type':'application/json'},
      body:JSON.stringify({message:'backup manual '+ds+' '+ts,content:b64e(JSON.stringify(getData(),null,2))})
    });
    r.ok
      ?(el&&(el.style.color='var(--green)',el.textContent=`✓ Backup: ${bf}`),sN('Backup guardado','ok'))
      :(el&&(el.style.color='var(--red)',el.textContent='ERROR al guardar backup'));
  }catch(e){if(el){el.style.color='var(--red)';el.textContent='ERROR: '+e.message;}}
}

async function ghListarBackups(){
  const cfg=ghCfg();
  if(!cfg.token||!cfg.repo){sN('Configura GitHub primero','err');return;}
  const el=document.getElementById('gh-backup-list');
  if(el)el.innerHTML='<p style="font-size:10px;color:var(--muted)">Buscando backups...</p>';
  try{
    const r=await fetch('https://api.github.com/repos/'+cfg.repo+'/contents/backups',{headers:{'Authorization':'token '+cfg.token,'Accept':'application/vnd.github.v3+json'}});
    if(r.status===404){if(el)el.innerHTML='<p style="font-size:10px;color:var(--muted)">No hay backups todavía.</p>';return;}
    if(!r.ok){if(el)el.innerHTML='<p style="font-size:10px;color:var(--red)">Error al listar.</p>';return;}
    const files=await r.json();
    if(!files.length){if(el)el.innerHTML='<p style="font-size:10px;color:var(--muted)">Sin backups.</p>';return;}
    let html=`<div style="font-size:9px;color:var(--muted2);margin-bottom:8px;text-transform:uppercase;letter-spacing:1px">${files.length} backups guardados</div>`;
    files.slice().reverse().forEach(f=>{
      html+=`<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:var(--bg3);border:1px solid var(--border);border-radius:4px;margin-bottom:4px">
        <span style="font-size:10px">${f.name}</span>
        <a href="${f.download_url}" target="_blank" style="font-size:9px;color:var(--blue);text-decoration:none">⬇ descargar</a>
      </div>`;
    });
    if(el)el.innerHTML=html;
  }catch(e){if(el)el.innerHTML='<p style="font-size:10px;color:var(--red)">ERROR: '+e.message+'</p>';}
}

export { ghCfg, ghShowStatus, ghSaveToken, ghLoadConfig, ghTest, ghPush, ghPull, ghAutoPush, ghBackup, ghListarBackups };
