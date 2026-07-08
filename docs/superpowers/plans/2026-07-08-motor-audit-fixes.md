# Motor Audit Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the critical/alto/medio data-integrity bugs found in the full-codebase audit of the BTC Portfolio motor (2026-07-08), without breaking the documented invariants (soft-delete via `descontado`, sequential non-reused IDs, `calcular()`/`calcFIFO()` purity, `saveData()` never pushes).

**Architecture:** No build step, no test runner — this is vanilla ES Modules served by `server.py`. "Tests" in this plan are Playwright (Python) scripts that seed `localStorage`, drive the real UI in a headless Chromium against the local server, and assert on DOM/localStorage state. This mirrors how verification was already done successfully earlier in this project's session.

**Tech Stack:** Vanilla JS (ES Modules), localStorage, Playwright (Python, already installed) for verification.

**Global test preconditions (every task):** the local server must be running on port 8888.

```bash
cd "c:\Users\JET\Desktop\BTC PORTFOLIO"
(python server.py 8888 > /tmp/server.log 2>&1 &)
sleep 1.5
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8888/index.html   # expect 200
```

Kill it when done with the whole plan:
```bash
netstat -ano | grep ":8888" | awk '{print $5}' | sort -u | xargs -r -I{} taskkill //F //PID {}
```

---

### Task 1: Persistent monotonic ID counters (`core/store.js`)

**Why first:** every later task that touches deletion or bulk-import safety depends on IDs never being reused, even after a record is removed from the array. Today `nLId()/nVId()/nRId()` (in `modules/operaciones/operaciones.js`) compute `max(existing ids) + 1` — if the highest-numbered record is ever removed, the next generated ID collides with a dangling reference (a retiro's `ventaId`, a FIFO `lotesConsumidos[].loteId`, etc.).

**Files:**
- Modify: `core/store.js`
- Modify: `modules/operaciones/operaciones.js:10-25` (replace `nLId/nVId/nRId`)
- Modify: `modules/operaciones/operaciones.js:90-110` (`regCompra` — reorder so `d` exists before the id is generated)
- Modify: `modules/operaciones/operaciones.js:192-235` (`regVenta` — same reorder)
- Modify: `modules/operaciones/operaciones.js:266-284` (`regRetiro` — same reorder)

- [ ] **Step 1: Add persisted sequence counters to the data model in `core/store.js`**

Current file (full content, 19 lines):
```js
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
```

Replace with:
```js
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
    precioHigh24: 0, precioLow24: 0, vol24: 0,
    seq: { lote: 0, venta: 0, retiro: 0 },
  };
}

// ── Generadores de ID persistentes (nunca reusan, incluso tras borrar un registro) ──
// Mutan d.seq in-place. El llamador es responsable de saveData(d) después.
function _nextSeqId(d, prefix, seqKey, arr) {
  d.seq = d.seq || { lote: 0, venta: 0, retiro: 0 };
  if (!d.seq[seqKey]) {
    // Bootstrap desde datos viejos guardados antes de que existiera d.seq
    d.seq[seqKey] = (arr || []).reduce((max, x) => {
      const n = parseInt(String(x.id || '').replace(prefix + '-', ''), 10);
      return Number.isFinite(n) ? Math.max(max, n) : max;
    }, 0);
  }
  d.seq[seqKey] += 1;
  return prefix + '-' + String(d.seq[seqKey]).padStart(3, '0');
}

export function nextLoteId(d)   { return _nextSeqId(d, 'BL', 'lote',   d.lotes); }
export function nextVentaId(d)  { return _nextSeqId(d, 'V',  'venta',  d.ventas); }
export function nextRetiroId(d) { return _nextSeqId(d, 'R',  'retiro', d.retiros); }
```

- [ ] **Step 2: Update `modules/operaciones/operaciones.js` imports**

Current (line 1):
```js
import { getData, saveData, emptyData } from '../../core/store.js';
```
Replace with:
```js
import { getData, saveData, emptyData, nextLoteId, nextVentaId, nextRetiroId } from '../../core/store.js';
```

- [ ] **Step 3: Delete the old local ID generators**

Current (lines 10-25):
```js
// --- ID generators ---
function nLId() {
  const ls = getData()?.lotes || [];
  if (!ls.length) return 'BL-001';
  return 'BL-' + String(Math.max(...ls.map(l => parseInt(l.id.replace('BL-', '')) || 0)) + 1).padStart(3, '0');
}
function nVId() {
  const vs = getData()?.ventas || [];
  if (!vs.length) return 'V-001';
  return 'V-' + String(Math.max(...vs.map(v => parseInt(v.id.replace('V-', '')) || 0)) + 1).padStart(3, '0');
}
function nRId() {
  const rs = getData()?.retiros || [];
  if (!rs.length) return 'R-001';
  return 'R-' + String(Math.max(...rs.map(r => parseInt(r.id.replace('R-', '')) || 0)) + 1).padStart(3, '0');
}
```
Delete these three functions entirely (no replacement needed — `nextLoteId`/`nextVentaId`/`nextRetiroId` from `core/store.js` are used directly at call sites now).

- [ ] **Step 4: `regCompra` — fetch `d` first, then generate the id from it**

Current (lines 90-110):
```js
function regCompra() {
  const fecha = document.getElementById('c-fecha').value || hoy();
  const inv = parseFloat(document.getElementById('c-inv').value) || 0;
  const pc = parseFloat(document.getElementById('c-pc').value) || 0;
  const fee = parseFloat(document.getElementById('c-fee').value) || 0.035;
  const exch = document.getElementById('c-exch').value || 'BINGX';
  const ord = document.getElementById('c-ord').value || '';
  if (!inv || !pc) { sN('Completá inversión y precio', 'err'); return; }
  const feeV = inv * (fee / 100), invNeta = inv - feeV, btcNeto = invNeta / pc;
  const lote = {
    id: nLId(), fecha, fechaDisplay: d2s(fecha), exchange: exch,
    inversion: inv, fee: feeV, invNeta, precioCompra: pc, btcNeto, orden: ord, nota: '', ts: Date.now()
  };
  const d = getData() || emptyData();
  d.lotes.push(lote);
  saveData(d);
  _app.onDataChanged();
  fillSelectLotes();
  sN(`${lote.id} registrado — ${fbtc(btcNeto)}`, 'ok');
  limpiarFormC();
}
```
Replace with:
```js
function regCompra() {
  const fecha = document.getElementById('c-fecha').value || hoy();
  const inv = parseFloat(document.getElementById('c-inv').value) || 0;
  const pc = parseFloat(document.getElementById('c-pc').value) || 0;
  const fee = parseFloat(document.getElementById('c-fee').value) || 0.035;
  const exch = document.getElementById('c-exch').value || 'BINGX';
  const ord = document.getElementById('c-ord').value || '';
  if (!inv || !pc) { sN('Completá inversión y precio', 'err'); return; }
  const feeV = inv * (fee / 100), invNeta = inv - feeV, btcNeto = invNeta / pc;
  const d = getData() || emptyData();
  const lote = {
    id: nextLoteId(d), fecha, fechaDisplay: d2s(fecha), exchange: exch,
    inversion: inv, fee: feeV, invNeta, precioCompra: pc, btcNeto, orden: ord, nota: '', ts: Date.now()
  };
  d.lotes.push(lote);
  saveData(d);
  _app.onDataChanged();
  fillSelectLotes();
  sN(`${lote.id} registrado — ${fbtc(btcNeto)}`, 'ok');
  limpiarFormC();
}
```

- [ ] **Step 5: `regVenta` — same reorder, both modes**

Current (lines 192-235):
```js
function regVenta() {
  const modo  = getModoVenta();
  const fecha = document.getElementById('v-fecha').value || hoy();
  const btcV  = parseFloat(document.getElementById('v-btc').value) || 0;
  const pv    = parseFloat(document.getElementById('v-pv').value) || 0;
  const fee   = parseFloat(document.getElementById('v-fee').value) || 0.035;
  const nota  = document.getElementById('v-nota').value || '';
  if (!btcV || !pv) { sN('Completá BTC y precio', 'err'); return; }

  let ventaObj;
  const bruto = btcV * pv, feeV = bruto * (fee / 100), neto = bruto - feeV;

  if (modo === 'fifo') {
    const res = calcFIFO(btcV, pv, fee / 100);
    if (res.error) { sN(res.error, 'err'); return; }
    ventaObj = {
      id: nVId(), fecha, fechaDisplay: d2s(fecha),
      modo: 'fifo', loteId: null,
      btcVendido: btcV, precioVenta: pv, feePct: fee / 100, nota, ts: Date.now(),
      lotesConsumidos: res.lotesConsumidos
    };
  } else {
    const loteId = document.getElementById('v-lote').value;
    if (!loteId) { sN('Seleccioná un lote', 'err'); return; }
    const m = getMetrics();
    const lote = m?.lotes?.find(l => l.id === loteId);
    if (!lote) { sN('Lote no encontrado', 'err'); return; }
    if (btcV > lote.btcDisponible + 0.000001) { sN(`Máximo: ${fbtc(lote.btcDisponible)}`, 'err'); return; }
    ventaObj = {
      id: nVId(), fecha, fechaDisplay: d2s(fecha),
      modo: 'manual', loteId, btcVendido: btcV,
      precioVenta: pv, feePct: fee / 100, nota, ts: Date.now()
    };
  }

  const d = getData() || emptyData();
  d.ventas.push(ventaObj);
  saveData(d);
  _app.onDataChanged();
  fillSelectLotes();
  fillSelectVentas();
  sN(`${ventaObj.id} (${modo.toUpperCase()}) — ${fu(neto)} USDT`, 'ok');
  limpiarFormV();
}
```
Replace with (id generation moved after `d` is fetched; body otherwise unchanged — the manual-mode lote lookup/validation logic here is untouched by this task, Task 8 revisits it):
```js
function regVenta() {
  const modo  = getModoVenta();
  const fecha = document.getElementById('v-fecha').value || hoy();
  const btcV  = parseFloat(document.getElementById('v-btc').value) || 0;
  const pv    = parseFloat(document.getElementById('v-pv').value) || 0;
  const fee   = parseFloat(document.getElementById('v-fee').value) || 0.035;
  const nota  = document.getElementById('v-nota').value || '';
  if (!btcV || !pv) { sN('Completá BTC y precio', 'err'); return; }

  const d = getData() || emptyData();
  let ventaObj;
  const bruto = btcV * pv, feeV = bruto * (fee / 100), neto = bruto - feeV;

  if (modo === 'fifo') {
    const res = calcFIFO(btcV, pv, fee / 100);
    if (res.error) { sN(res.error, 'err'); return; }
    ventaObj = {
      id: nextVentaId(d), fecha, fechaDisplay: d2s(fecha),
      modo: 'fifo', loteId: null,
      btcVendido: btcV, precioVenta: pv, feePct: fee / 100, nota, ts: Date.now(),
      lotesConsumidos: res.lotesConsumidos
    };
  } else {
    const loteId = document.getElementById('v-lote').value;
    if (!loteId) { sN('Seleccioná un lote', 'err'); return; }
    const m = getMetrics();
    const lote = m?.lotes?.find(l => l.id === loteId);
    if (!lote) { sN('Lote no encontrado', 'err'); return; }
    if (btcV > lote.btcDisponible + 0.000001) { sN(`Máximo: ${fbtc(lote.btcDisponible)}`, 'err'); return; }
    ventaObj = {
      id: nextVentaId(d), fecha, fechaDisplay: d2s(fecha),
      modo: 'manual', loteId, btcVendido: btcV,
      precioVenta: pv, feePct: fee / 100, nota, ts: Date.now()
    };
  }

  d.ventas.push(ventaObj);
  saveData(d);
  _app.onDataChanged();
  fillSelectLotes();
  fillSelectVentas();
  sN(`${ventaObj.id} (${modo.toUpperCase()}) — ${fu(neto)} USDT`, 'ok');
  limpiarFormV();
}
```

- [ ] **Step 6: `regRetiro` — same reorder**

Current (lines 266-284):
```js
function regRetiro() {
  const ventaId = document.getElementById('r-venta').value;
  const fecha = document.getElementById('r-fecha').value || hoy();
  const monto = parseFloat(document.getElementById('r-monto').value) || 0;
  const nota = document.getElementById('r-nota').value || '';
  if (!ventaId || !monto) { sN('Completá todos los campos', 'err'); return; }
  const m = getMetrics();
  if (!m) { return; }
  if (monto > m.usdtLibre + 0.05) { sN(`Supera tu líquido total (${fu(m.usdtLibre)})`, 'err'); return; }
  const retiro = { id: nRId(), fecha, fechaDisplay: d2s(fecha), ventaId, montoUsdt: monto, nota, ts: Date.now() };
  const d = getData() || emptyData();
  d.retiros = d.retiros || [];
  d.retiros.push(retiro);
  saveData(d);
  _app.onDataChanged();
  fillSelectVentas();
  sN(`${retiro.id} registrado — ${fu(monto)} retirados`, 'ok');
  limpiarFormR();
}
```
Replace with (validation logic untouched here — Task 8 revisits it):
```js
function regRetiro() {
  const ventaId = document.getElementById('r-venta').value;
  const fecha = document.getElementById('r-fecha').value || hoy();
  const monto = parseFloat(document.getElementById('r-monto').value) || 0;
  const nota = document.getElementById('r-nota').value || '';
  if (!ventaId || !monto) { sN('Completá todos los campos', 'err'); return; }
  const m = getMetrics();
  if (!m) { return; }
  if (monto > m.usdtLibre + 0.05) { sN(`Supera tu líquido total (${fu(m.usdtLibre)})`, 'err'); return; }
  const d = getData() || emptyData();
  d.retiros = d.retiros || [];
  const retiro = { id: nextRetiroId(d), fecha, fechaDisplay: d2s(fecha), ventaId, montoUsdt: monto, nota, ts: Date.now() };
  d.retiros.push(retiro);
  saveData(d);
  _app.onDataChanged();
  fillSelectVentas();
  sN(`${retiro.id} registrado — ${fu(monto)} retirados`, 'ok');
  limpiarFormR();
}
```

- [ ] **Step 7: Verify — ID never reused after the highest-numbered record is removed**

Save as `scratchpad/verify_task1.py` and run `python scratchpad/verify_task1.py`:
```python
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate("""() => {
        localStorage.setItem('btc-motor-v5', JSON.stringify({
            lotes: [{id:'BL-001', fecha:'2024-01-01', fechaDisplay:'1/1/2024', exchange:'BINGX',
                     inversion:1000, fee:0.35, invNeta:999.65, precioCompra:50000, btcNeto:0.0199930,
                     orden:'', nota:'', ts:Date.now()}],
            ventas: [], retiros: [], precioActual: 60000,
        }));
    }""")
    pg.reload()
    pg.wait_for_timeout(500)
    # simulate hard-removing BL-001 the way old code did (array splice), bypassing d.seq bootstrap check
    pg.evaluate("""() => {
        const d = JSON.parse(localStorage.getItem('btc-motor-v5'));
        d.lotes = [];  // BL-001 removed
        localStorage.setItem('btc-motor-v5', JSON.stringify(d));
    }""")
    pg.reload()
    pg.wait_for_timeout(500)
    # register a new compra via the real form -> should NOT come back as BL-001
    pg.click("text=Operaciones")
    pg.fill("#c-inv", "500")
    pg.fill("#c-pc", "60000")
    pg.click("text=Registrar Compra")
    pg.wait_for_timeout(300)
    d = pg.evaluate("() => JSON.parse(localStorage.getItem('btc-motor-v5'))")
    new_id = d["lotes"][0]["id"]
    print("new lote id:", new_id, "seq:", d.get("seq"))
    assert new_id == "BL-002", f"expected BL-002 (no reuse), got {new_id}"
    b.close()

print("CONSOLE_ERRORS:", errors)
assert not errors
print("PASS")
```
Expected output: `new lote id: BL-002 seq: {'lote': 2, 'venta': 0, 'retiro': 0}` then `PASS`.

- [ ] **Step 8: Commit**

```bash
git add core/store.js modules/operaciones/operaciones.js
git commit -m "fix: persist monotonic ID counters so deleted records' IDs are never reused"
```

---

### Task 2: Guarded purge instead of unconditional hard-delete (`core/app.js`)

**Depends on:** Task 1 (uses the same `d.seq` model indirectly — no new ID is generated here, but purge must not re-open the reuse hole Task 1 closed).

**Why:** `delLote`/`delVenta`/`delRetiro` currently do `Array.filter()` — a real hard delete — directly contradicting the documented invariant ("descontado = soft-delete, nunca borrar filas"). The fix: the "×" button becomes a **purge**, only permitted once the record is already soft-deleted (`descontado:true`) via the existing "◉" toggle, and only if nothing else still actively references it.

**Files:**
- Modify: `core/app.js:155-175`

- [ ] **Step 1: Replace `delLote`/`delVenta`/`delRetiro` with guarded purge versions**

Current (lines 155-175):
```js
function delLote(id) {
  if (!confirm(`¿Eliminar lote ${id}? También se eliminarán sus ventas.`)) return;
  const d = getData();
  d.lotes = d.lotes.filter(l => l.id!==id);
  d.ventas = d.ventas.filter(v => v.loteId!==id);
  saveData(d); notifyDataChanged(); fillSelectLotes(); sN(`Lote ${id} eliminado`, 'ok');
}

function delVenta(id) {
  if (!confirm(`¿Eliminar venta ${id}?`)) return;
  const d = getData();
  d.ventas = d.ventas.filter(v => v.id!==id);
  saveData(d); notifyDataChanged(); sN(`Venta ${id} eliminada`, 'ok');
}

function delRetiro(id) {
  if (!confirm(`¿Eliminar retiro ${id}?`)) return;
  const d = getData();
  d.retiros = (d.retiros||[]).filter(r => r.id!==id);
  saveData(d); notifyDataChanged(); sN(`Retiro ${id} eliminado`, 'ok');
}
```
Replace with:
```js
function delLote(id) {
  const d = getData();
  const lote = d.lotes.find(l => l.id === id);
  if (!lote) return;
  if (!lote.descontado) { sN('Primero descontá el lote (◉) antes de eliminarlo', 'err'); return; }
  const refsFifo = d.ventas.some(v => !v.descontado && v.modo === 'fifo' &&
    (v.lotesConsumidos || []).some(lc => lc.loteId === id));
  const refsManual = d.ventas.some(v => !v.descontado && v.loteId === id);
  if (refsFifo || refsManual) { sN(`No se puede eliminar ${id}: tiene ventas activas asociadas`, 'err'); return; }
  if (!confirm(`¿Eliminar PERMANENTEMENTE el lote ${id}? Esta acción no tiene vuelta atrás.`)) return;
  d.lotes = d.lotes.filter(l => l.id !== id);
  saveData(d); notifyDataChanged(); fillSelectLotes(); sN(`Lote ${id} eliminado`, 'ok');
}

function delVenta(id) {
  const d = getData();
  const venta = d.ventas.find(v => v.id === id);
  if (!venta) return;
  if (!venta.descontado) { sN('Primero descontá la venta (◉) antes de eliminarla', 'err'); return; }
  const refsRetiro = (d.retiros || []).some(r => !r.descontado && r.ventaId === id);
  if (refsRetiro) { sN(`No se puede eliminar ${id}: tiene retiros activos asociados`, 'err'); return; }
  if (!confirm(`¿Eliminar PERMANENTEMENTE la venta ${id}? Esta acción no tiene vuelta atrás.`)) return;
  d.ventas = d.ventas.filter(v => v.id !== id);
  saveData(d); notifyDataChanged(); sN(`Venta ${id} eliminada`, 'ok');
}

function delRetiro(id) {
  const d = getData();
  const retiro = (d.retiros || []).find(r => r.id === id);
  if (!retiro) return;
  if (!retiro.descontado) { sN('Primero descontá el retiro (◉) antes de eliminarlo', 'err'); return; }
  if (!confirm(`¿Eliminar PERMANENTEMENTE el retiro ${id}? Esta acción no tiene vuelta atrás.`)) return;
  d.retiros = (d.retiros || []).filter(r => r.id !== id);
  saveData(d); notifyDataChanged(); sN(`Retiro ${id} eliminado`, 'ok');
}
```

- [ ] **Step 2: Verify — purge blocked while active, allowed once descontado and unreferenced**

`scratchpad/verify_task2.py`:
```python
from playwright.sync_api import sync_playwright

seed = """() => {
  localStorage.setItem('btc-motor-v5', JSON.stringify({
    lotes: [{id:'BL-001', fecha:'2024-01-01', fechaDisplay:'1/1/2024', exchange:'BINGX',
             inversion:1000, fee:0.35, invNeta:999.65, precioCompra:50000, btcNeto:0.019993,
             orden:'', nota:'', ts:Date.now(), descontado:false},
            {id:'BL-002', fecha:'2024-02-01', fechaDisplay:'1/2/2024', exchange:'BINGX',
             inversion:1000, fee:0.35, invNeta:999.65, precioCompra:50000, btcNeto:0.019993,
             orden:'', nota:'', ts:Date.now(), descontado:true}],
    ventas: [], retiros: [], precioActual: 60000, seq:{lote:2,venta:0,retiro:0},
  }));
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.on("dialog", lambda d: d.accept())
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate(seed)
    pg.reload()
    pg.wait_for_timeout(500)
    pg.click("text=Lotes de compra")
    pg.wait_for_timeout(300)

    # BL-001 is active (not descontado) -> purge must be blocked
    pg.evaluate("() => window.delLote('BL-001')")
    pg.wait_for_timeout(200)
    d = pg.evaluate("() => JSON.parse(localStorage.getItem('btc-motor-v5'))")
    assert any(l["id"] == "BL-001" for l in d["lotes"]), "BL-001 should NOT have been deleted (still active)"

    # BL-002 is descontado and unreferenced -> purge must succeed
    pg.evaluate("() => window.delLote('BL-002')")
    pg.wait_for_timeout(200)
    d = pg.evaluate("() => JSON.parse(localStorage.getItem('btc-motor-v5'))")
    assert not any(l["id"] == "BL-002" for l in d["lotes"]), "BL-002 should have been purged"
    print("PASS")
    b.close()
```

- [ ] **Step 3: Commit**

```bash
git add core/app.js
git commit -m "fix: require soft-delete + no active references before permanently purging a record"
```

---

### Task 3: Reject negative/invalid amounts in Operaciones forms

**Files:**
- Modify: `modules/operaciones/operaciones.js` (regCompra, regVenta, regRetiro — the `if (!inv || !pc)` style guards)

- [ ] **Step 1: `regCompra` — reject non-positive inversión/precio**

In the version produced by Task 1 Step 4, change:
```js
  if (!inv || !pc) { sN('Completá inversión y precio', 'err'); return; }
```
to:
```js
  if (!(inv > 0) || !(pc > 0)) { sN('Inversión y precio deben ser mayores a 0', 'err'); return; }
```
(`!(inv > 0)` catches `NaN`, `0`, and negatives in one check — `NaN > 0` is `false`, so `!(NaN > 0)` is `true`, correctly rejecting it too.)

- [ ] **Step 2: `regVenta` — reject non-positive BTC/precio**

In the version produced by Task 1 Step 5, change:
```js
  if (!btcV || !pv) { sN('Completá BTC y precio', 'err'); return; }
```
to:
```js
  if (!(btcV > 0) || !(pv > 0)) { sN('BTC y precio deben ser mayores a 0', 'err'); return; }
```

- [ ] **Step 3: `regRetiro` — reject non-positive monto**

In the version produced by Task 1 Step 6, change:
```js
  if (!ventaId || !monto) { sN('Completá todos los campos', 'err'); return; }
```
to:
```js
  if (!ventaId || !(monto > 0)) { sN('El monto debe ser mayor a 0', 'err'); return; }
```

- [ ] **Step 4: Apply the same guard to the live-preview functions so they don't render garbage math for invalid input**

`prevC` (around line 79-88), current guard:
```js
  if (!inv || !pc) { prev.style.display = 'none'; return; }
```
Change to:
```js
  if (!(inv > 0) || !(pc > 0)) { prev.style.display = 'none'; return; }
```

`prevV` (around line 126-133), current guard:
```js
  if (!btcV || !pv) { prev.style.display = 'none'; return; }
```
Change to:
```js
  if (!(btcV > 0) || !(pv > 0)) { prev.style.display = 'none'; return; }
```

- [ ] **Step 5: Verify — negative venta is rejected and does not create a record**

`scratchpad/verify_task3.py`:
```python
from playwright.sync_api import sync_playwright

seed = """() => {
  localStorage.setItem('btc-motor-v5', JSON.stringify({
    lotes: [{id:'BL-001', fecha:'2024-01-01', fechaDisplay:'1/1/2024', exchange:'BINGX',
             inversion:1000, fee:0.35, invNeta:999.65, precioCompra:50000, btcNeto:0.019993,
             orden:'', nota:'', ts:Date.now()}],
    ventas: [], retiros: [], precioActual: 60000, seq:{lote:1,venta:0,retiro:0},
  }));
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate(seed)
    pg.reload()
    pg.wait_for_timeout(500)
    pg.click("text=Operaciones")
    pg.wait_for_timeout(200)
    pg.check("input[name='v-modo'][value='manual']")
    pg.select_option("#v-lote", "BL-001")
    pg.fill("#v-btc", "-0.5")
    pg.fill("#v-pv", "60000")
    pg.click("text=Registrar Venta")
    pg.wait_for_timeout(300)
    d = pg.evaluate("() => JSON.parse(localStorage.getItem('btc-motor-v5'))")
    assert len(d["ventas"]) == 0, f"expected no venta created, got {d['ventas']}"
    print("PASS")
    b.close()
```

- [ ] **Step 6: Commit**

```bash
git add modules/operaciones/operaciones.js
git commit -m "fix: reject non-positive amounts in compra/venta/retiro forms"
```

---

### Task 4: Fix the "0 is falsy" fee bug (6 call sites)

**Why:** `x || 0.035` / `v.feePct || 0.00035` silently replaces a legitimate `0` (fee-free operation) with the default fee, corrupting `neto`/`ganancia`/`roi`. Fix: distinguish "value not provided / NaN" from "value is exactly 0" using `isNaN`.

**Files:**
- Modify: `core/engine.js:58`
- Modify: `modules/operaciones/operaciones.js:82,94,130,197` (post Task 1/3 line shifts — match by content, not line number)
- Modify: `core/app.js:138`
- Modify: `modules/datos/datos.js:161`

- [ ] **Step 1: `core/engine.js` — fix the derive-layer default**

Current (line 58):
```js
    const fee   = bruto * (v.feePct || 0.00035);
```
Replace with:
```js
    const fee   = bruto * (typeof v.feePct === 'number' && !isNaN(v.feePct) ? v.feePct : 0.00035);
```

- [ ] **Step 2: `modules/operaciones/operaciones.js` — fix all 4 input-parsing sites**

Each of these 4 lines currently reads:
```js
  const fee = parseFloat(document.getElementById('c-fee').value) || 0.035;
```
(×2, in `prevC` and `regCompra`) and:
```js
  const fee  = parseFloat(document.getElementById('v-fee').value) || 0.035;
```
(in `prevV`) and:
```js
  const fee   = parseFloat(document.getElementById('v-fee').value) || 0.035;
```
(in `regVenta`).

Replace each occurrence with the `isNaN`-safe form, keeping the rest of the line identical, e.g.:
```js
  const feeRaw = parseFloat(document.getElementById('c-fee').value);
  const fee = isNaN(feeRaw) ? 0.035 : feeRaw;
```
for the two `c-fee` sites, and:
```js
  const feeRaw = parseFloat(document.getElementById('v-fee').value);
  const fee = isNaN(feeRaw) ? 0.035 : feeRaw;
```
for the two `v-fee` sites. (Do this as a literal two-line replacement of the existing one-liner in each of the 4 functions: `prevC`, `regCompra`, `prevV`, `regVenta`.)

- [ ] **Step 3: `core/app.js` — fix `saveModal`'s venta fee edit**

Current (line 138):
```js
    d.ventas[idx].feePct = (parseFloat(document.getElementById('me-feepct').value)||0.035)/100;
```
Replace with:
```js
    const feeRaw = parseFloat(document.getElementById('me-feepct').value);
    d.ventas[idx].feePct = (isNaN(feeRaw) ? 0.035 : feeRaw) / 100;
```

- [ ] **Step 4: `modules/datos/datos.js` — fix the Excel formula string**

Current (line 161):
```js
        { v: v.fee, t: 'n', f: `F${r}*${v.feePct || 0.00035}` },
```
Replace with:
```js
        { v: v.fee, t: 'n', f: `F${r}*${(typeof v.feePct === 'number' && !isNaN(v.feePct)) ? v.feePct : 0.00035}` },
```

- [ ] **Step 5: Verify — a venta saved with feePct 0 keeps 0, not 0.00035**

`scratchpad/verify_task4.py`:
```python
from playwright.sync_api import sync_playwright

seed = """() => {
  localStorage.setItem('btc-motor-v5', JSON.stringify({
    lotes: [{id:'BL-001', fecha:'2024-01-01', fechaDisplay:'1/1/2024', exchange:'BINGX',
             inversion:1000, fee:0.35, invNeta:999.65, precioCompra:50000, btcNeto:0.019993,
             orden:'', nota:'', ts:Date.now()}],
    ventas: [{id:'V-001', modo:'manual', loteId:'BL-001', fecha:'2024-06-01', fechaDisplay:'1/6/2024',
               btcVendido:0.01, precioVenta:60000, feePct:0, nota:'', ts:Date.now()}],
    retiros: [], precioActual: 60000, seq:{lote:1,venta:1,retiro:0},
  }));
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate(seed)
    pg.reload()
    pg.wait_for_timeout(500)
    # neto for a 0-fee venta must equal bruto exactly (0.01 * 60000 = 600)
    m = pg.evaluate("() => window.getMetrics ? window.getMetrics() : null")
    # engine functions aren't on window; read via the ventas table render instead
    pg.click("text=Lotes de venta")
    pg.wait_for_timeout(300)
    html = pg.inner_text("#ventas-content") if pg.locator("#ventas-content").count() else pg.inner_text("body")
    print(html[:500])
    b.close()
print("Inspect output above: Neto for V-001 must be exactly $600,00 (0% fee), not $599,79 (0.035% fee)")
```
(This one is easiest to eyeball: with `feePct:0`, `neto` must equal `bruto` = 600.00 exactly. Before the fix it would show 599.79.)

- [ ] **Step 6: Commit**

```bash
git add core/engine.js modules/operaciones/operaciones.js core/app.js modules/datos/datos.js
git commit -m "fix: stop silently overriding an explicit 0% fee with the default fee"
```

---

### Task 5: GitHub sync — carry wallets/acum config, surface silent failures

**Files:**
- Modify: `core/api-github.js`
- Modify: `modules/datos/datos.js` (importarJSON — trigger a push after restore)

- [ ] **Step 1: `ghPush` — include `_ocWallets` and `_acumConfig`, mirroring `exportarJSON`**

Current (`core/api-github.js`, function `ghPush`, the body-building line):
```js
async function ghPush(showMsg){
  const cfg=ghCfg();
  if(!cfg.token||!cfg.repo){if(showMsg)ghShowStatus('ERROR: Configura GitHub primero',false);return;}
  if(showMsg)ghShowStatus('Guardando en GitHub...',true);
  try{
    const jsonStr=JSON.stringify(getData(),null,2);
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
      const si=document.getElementById('gh-sync-info');if(si)si.textContent='Guardado: '+now;
      if(showMsg){ghShowStatus('✓ Guardado en GitHub: '+now,true);sN('Guardado en GitHub','ok');}
    } else {
      const resp=await r.json();
      if(showMsg)ghShowStatus('ERROR '+r.status+': '+(resp.message||'Error'),false);
    }
  }catch(e){if(showMsg)ghShowStatus('ERROR: '+e.message,false);}
}
```
Replace with:
```js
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
```

- [ ] **Step 2: `ghPull` — restore `_ocWallets`/`_acumConfig` too, and validate `ventas`/`retiros` shape**

Current:
```js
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
    if(!decoded.lotes||!Array.isArray(decoded.lotes))throw new Error('Formato inválido');
    localStorage.setItem(SK,JSON.stringify(decoded));
    window.dispatchEvent(new CustomEvent('data:loaded'));
    const now=new Date().toLocaleTimeString('es-AR');
    const si=document.getElementById('gh-sync-info');if(si)si.textContent='Cargado: '+now;
    if(showMsg){ghShowStatus(`✓ Datos cargados — ${decoded.lotes.length} lotes · ${(decoded.ventas||[]).length} ventas`,true);sN('Datos cargados desde GitHub','ok');}
  }catch(e){if(showMsg)ghShowStatus('ERROR: '+e.message,false);}
}
```
Replace with:
```js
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
    if (Array.isArray(decoded._ocWallets) && decoded._ocWallets.length) {
      localStorage.setItem('oc-wallets-v2', JSON.stringify(decoded._ocWallets));
    }
    if (decoded._acumConfig && typeof decoded._acumConfig === 'object') {
      localStorage.setItem('btc-acum-config', JSON.stringify(decoded._acumConfig));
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
```

- [ ] **Step 3: Show the failure banner on load too (not just right after a failed push)**

In `core/api-github.js`, find `function ghLoadConfig(){` and add a call at the end of the function body:
```js
function ghLoadConfig(){
  const cfg=ghCfg();
  const tf=document.getElementById('gh-token'),rf=document.getElementById('gh-repo'),ff=document.getElementById('gh-file');
  if(tf&&cfg.token)tf.value=cfg.token;
  if(rf&&cfg.repo)rf.value=cfg.repo;
  if(ff&&cfg.file)ff.value=cfg.file;
  _ghShowFailBanner();
}
```
(This assumes `ghLoadConfig` currently ends without a trailing call — add the one new line `_ghShowFailBanner();` right before the closing `}`.)

- [ ] **Step 4: `modules/datos/datos.js` — `importarJSON` triggers a push after restoring**

Current (relevant block inside `importarJSON`'s `reader.onload`, after this session's earlier edit):
```js
      const { _ocWallets, _acumConfig, ...portfolioData } = d;
      saveData(portfolioData);
      window.dispatchEvent(new CustomEvent('data:loaded'));
```
Replace with:
```js
      const { _ocWallets, _acumConfig, ...portfolioData } = d;
      saveData(portfolioData);
      window.dispatchEvent(new CustomEvent('data:loaded'));
      if (_app && typeof _app.onDataChanged === 'function') _app.onDataChanged();
```

- [ ] **Step 5: Verify — push payload includes wallets and acum config**

`scratchpad/verify_task5.py`:
```python
from playwright.sync_api import sync_playwright
import json, base64

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    captured = {}
    def on_request(req):
        if 'api.github.com' in req.url and req.method == 'PUT':
            body = json.loads(req.post_data)
            content = json.loads(base64.b64decode(body['content']))
            captured['content'] = content
    pg.on("request", on_request)
    pg.route("https://api.github.com/**", lambda route: route.fulfill(
        status=200, content_type="application/json", body='{"content":"", "sha":"abc"}'
    ) if route.request.method == "GET" else route.fulfill(
        status=200, content_type="application/json", body='{"content":{"sha":"abc"}}'
    ))
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate("""() => {
        localStorage.setItem('btc-motor-v5', JSON.stringify({lotes:[{id:'BL-001',fecha:'2024-01-01',invNeta:100,btcNeto:0.01,precioCompra:10000,fee:0,inversion:100,ts:Date.now()}],ventas:[],retiros:[],precioActual:60000,seq:{lote:1,venta:0,retiro:0}}));
        localStorage.setItem('oc-wallets-v2', JSON.stringify([{addr:'bc1test',label:'Test',conn:'bitcoin'}]));
        localStorage.setItem('btc-gh-config', JSON.stringify({token:'fake',repo:'user/repo',file:'btc-datos.json'}));
    }""")
    pg.reload()
    pg.wait_for_timeout(800)
    pg.evaluate("() => window.ghPush ? window.ghPush(true) : null")
    pg.wait_for_timeout(1000)
    print("captured _ocWallets present:", '_ocWallets' in captured.get('content', {}))
    assert captured.get('content', {}).get('_ocWallets'), "push payload must include _ocWallets"
    print("PASS")
    b.close()
```
Note: if `ghPush` isn't exposed on `window`, check `modules/sync/sync.js` for how it's wired (likely `window.ghPush = ...`) and use that binding name instead.

- [ ] **Step 6: Commit**

```bash
git add core/api-github.js modules/datos/datos.js
git commit -m "fix: GitHub sync carries wallets/acum config and surfaces silent push/pull failures"
```

---

### Task 6: Fix Excel re-import (`procesarXlsx` in `modules/datos/datos.js`)

**Depends on:** Task 1 (`nextLoteId`/`nextVentaId` from `core/store.js`).

**Why:** today's ID scheme starts a row counter at 1 on every import and only advances on a successful add, so importing into an account that already has data collides on the very first row and every subsequent new row is discarded as a false duplicate.

**Files:**
- Modify: `modules/datos/datos.js:1,23-95`

- [ ] **Step 1: Update the import**

Current (line 1):
```js
import { getData, saveData, emptyData } from '../../core/store.js';
```
Replace with:
```js
import { getData, saveData, emptyData, nextLoteId, nextVentaId } from '../../core/store.js';
```

- [ ] **Step 2: Rewrite the LOTES block to use a real dedupe key (`Orden Compra`) and the persistent ID counter**

Current (lines 35-59):
```js
      // LOTES
      const shL = wb.SheetNames.find(n => n.includes('COMPRAS') || n.toLowerCase().includes('lotes'));
      if (shL) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[shL], { defval: '' });
        let idx = 1;
        rows.forEach(row => {
          if (!row['Fecha Compra'] || !row['Inversión (USDT)']) return;
          const idNum = parseFloat(row['Lote ID']) || idx;
          const id = 'BL-' + String(Math.round(idNum)).padStart(3, '0');
          if (existV.has(id)) { skipL++; return; }
          let fecha = '';
          const rf = row['Fecha Compra'];
          if (rf instanceof Date) fecha = rf.toISOString().split('T')[0];
          else if (typeof rf === 'string') fecha = rf.split('T')[0];
          const inv = parseFloat(row['Inversión (USDT)']) || 0;
          const fee = parseFloat(row['Fee Compra (USDT)']) || inv * 0.00035;
          const invNeta = parseFloat(row['Inversión Neta']) || inv - fee;
          const pc = parseFloat(row['Precio Compra']) || 0;
          const btcNeto = parseFloat(row['BTC Neto historico']) || parseFloat(row['BTC Neto']) || (invNeta / pc) || 0;
          if (!inv || !pc) return;
          existing.lotes.push({ id, fecha, fechaDisplay: d2s(fecha), exchange: String(row['Exchange'] || 'BINGX'),
            inversion: inv, fee, invNeta, precioCompra: pc, btcNeto, orden: String(row['Orden Compra'] || ''), nota: '', ts: fecha ? new Date(fecha).getTime() : Date.now() });
          existV.add(id); addL++; idx++;
        });
      }
```
Replace with:
```js
      // LOTES — dedupe por "Orden Compra" (id real del exchange), no por un contador de fila
      const shL = wb.SheetNames.find(n => n.includes('COMPRAS') || n.toLowerCase().includes('lotes'));
      if (shL) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[shL], { defval: '' });
        const existingOrdenes = new Set(existing.lotes.map(l => l.orden).filter(Boolean));
        rows.forEach(row => {
          if (!row['Fecha Compra'] || !row['Inversión (USDT)']) return;
          const orden = String(row['Orden Compra'] || '').trim();
          if (orden && existingOrdenes.has(orden)) { skipL++; return; }
          let fecha = '';
          const rf = row['Fecha Compra'];
          if (rf instanceof Date) fecha = rf.toISOString().split('T')[0];
          else if (typeof rf === 'string') fecha = rf.split('T')[0];
          const inv = parseFloat(row['Inversión (USDT)']) || 0;
          const fee = parseFloat(row['Fee Compra (USDT)']) || inv * 0.00035;
          const invNeta = parseFloat(row['Inversión Neta']) || inv - fee;
          const pc = parseFloat(row['Precio Compra']) || 0;
          const btcNeto = parseFloat(row['BTC Neto historico']) || parseFloat(row['BTC Neto']) || (invNeta / pc) || 0;
          if (!inv || !pc) return;
          const id = nextLoteId(existing);
          existing.lotes.push({ id, fecha, fechaDisplay: d2s(fecha), exchange: String(row['Exchange'] || 'BINGX'),
            inversion: inv, fee, invNeta, precioCompra: pc, btcNeto, orden, nota: '', ts: fecha ? new Date(fecha).getTime() : Date.now() });
          if (orden) existingOrdenes.add(orden);
          addL++;
        });
      }
```

- [ ] **Step 3: Rewrite the VENTAS block similarly — dedupe by `(loteId, fecha, btcVendido, precioVenta)`, use real fee, use the persistent ID counter**

Current (lines 61-82):
```js
      // VENTAS
      const shV = wb.SheetNames.find(n => n.includes('VENTAS'));
      if (shV) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[shV], { defval: '' });
        let vi = 1;
        rows.forEach(row => {
          const rawLote = row['Lote ID'];
          const btcV = parseFloat(row['BTC Vendido']) || 0;
          const pv = parseFloat(row['Precio Venta']) || 0;
          if (!rawLote || String(rawLote) === 'Global' || !btcV || !pv) return;
          const vid = 'V-' + String(vi).padStart(3, '0');
          if (existS.has(vid)) { skipV++; return; }
          let fecha = '';
          const rf = row['Fecha Venta'];
          if (rf instanceof Date) fecha = rf.toISOString().split('T')[0];
          else if (typeof rf === 'string') fecha = rf.split('T')[0];
          existing.ventas.push({ id: vid, fecha, fechaDisplay: d2s(fecha),
            loteId: 'BL-' + String(Math.round(parseFloat(rawLote))).padStart(3, '0'),
            btcVendido: btcV, precioVenta: pv, feePct: 0.00035, nota: '', ts: fecha ? new Date(fecha).getTime() : Date.now() });
          existS.add(vid); addV++; vi++;
        });
      }
```
Replace with:
```js
      // VENTAS — dedupe por (lote, fecha, btc, precio); fee real de la fila si está presente
      const shV = wb.SheetNames.find(n => n.includes('VENTAS'));
      if (shV) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[shV], { defval: '' });
        rows.forEach(row => {
          const rawLote = row['Lote ID'];
          const btcV = parseFloat(row['BTC Vendido']) || 0;
          const pv = parseFloat(row['Precio Venta']) || 0;
          if (!rawLote || String(rawLote) === 'Global' || !btcV || !pv) return;
          let fecha = '';
          const rf = row['Fecha Venta'];
          if (rf instanceof Date) fecha = rf.toISOString().split('T')[0];
          else if (typeof rf === 'string') fecha = rf.split('T')[0];
          const loteId = 'BL-' + String(Math.round(parseFloat(rawLote))).padStart(3, '0');
          const isDupe = existing.ventas.some(v =>
            v.loteId === loteId && v.fecha === fecha &&
            Math.abs(v.btcVendido - btcV) < 1e-9 && Math.abs(v.precioVenta - pv) < 1e-9);
          if (isDupe) { skipV++; return; }
          const bruto = btcV * pv;
          const feeUsdt = parseFloat(row['Fee Venta (USDT)']);
          const feePct = (!isNaN(feeUsdt) && bruto > 0) ? feeUsdt / bruto : 0.00035;
          existing.ventas.push({ id: nextVentaId(existing), fecha, fechaDisplay: d2s(fecha),
            loteId, modo: 'manual',
            btcVendido: btcV, precioVenta: pv, feePct, nota: '', ts: fecha ? new Date(fecha).getTime() : Date.now() });
          addV++;
        });
      }
```

- [ ] **Step 4: Remove the now-unused `existV`/`existS` sets**

Current (lines 31-32, inside `procesarXlsx`):
```js
      const existV = new Set(existing.lotes.map(l => l.id));
      const existS = new Set((existing.ventas || []).map(v => v.id));
```
Delete these two lines (superseded by `existingOrdenes` inside the LOTES block and the inline `.some(...)` dedupe inside the VENTAS block).

- [ ] **Step 5: Verify — reimporting adds only genuinely new rows, and doesn't get stuck on row 1**

`scratchpad/verify_task6.py` — build a tiny in-memory xlsx with `xlsx` via a page-side script (SheetJS is already loaded by the app):
```python
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate("""() => {
        localStorage.setItem('btc-motor-v5', JSON.stringify({
            lotes: [{id:'BL-001', fecha:'2024-01-01', fechaDisplay:'1/1/2024', exchange:'BINGX',
                     inversion:1000, fee:0.35, invNeta:999.65, precioCompra:50000, btcNeto:0.019993,
                     orden:'ORDER-A', nota:'', ts:Date.now()}],
            ventas: [], retiros: [], precioActual: 60000, seq:{lote:1,venta:0,retiro:0},
        }));
    }""")
    pg.reload()
    pg.wait_for_timeout(500)

    # Build an xlsx in-page: row 1 = existing order (ORDER-A, must be skipped), row 2 = new order (ORDER-B, must be added)
    result = pg.evaluate("""() => {
        const wb = XLSX.utils.book_new();
        const aoa = [
          ['Lote ID','Fecha Compra','Inversión (USDT)','Fee Compra (USDT)','Inversión Neta','Precio Compra','BTC Neto','Exchange','Orden Compra'],
          ['BL-001', new Date('2024-01-01'), 1000, 0.35, 999.65, 50000, 0.019993, 'BINGX', 'ORDER-A'],
          ['BL-002', new Date('2024-03-01'), 2000, 0.7, 1999.3, 55000, 0.036351, 'BINGX', 'ORDER-B'],
        ];
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        XLSX.utils.book_append_sheet(wb, ws, 'TABLA DE COMPRAS');
        const wbout = XLSX.write(wb, {bookType:'xlsx', type:'array'});
        const file = new File([wbout], 'test.xlsx', {type:'application/octet-stream'});
        return new Promise(resolve => {
            window.importarXlsx({ files: [file] });
            setTimeout(() => {
                const d = JSON.parse(localStorage.getItem('btc-motor-v5'));
                resolve({ count: d.lotes.length, ids: d.lotes.map(l=>l.id), ordenes: d.lotes.map(l=>l.orden) });
            }, 500);
        });
    }""")
    print(result)
    assert result["count"] == 2, f"expected 2 lotes (1 existing + 1 new), got {result}"
    assert "ORDER-B" in result["ordenes"], "the genuinely new row must have been imported"
    print("PASS")
    b.close()
```

- [ ] **Step 6: Commit**

```bash
git add modules/datos/datos.js
git commit -m "fix: Excel re-import no longer gets stuck on the first row collision"
```

---

### Task 7: Honest on-chain scan status (`modules/onchain/onchain.js` + dashboard/analisis badges)

**Files:**
- Modify: `modules/onchain/onchain.js` (around line 304-309, the `ocScanAll` totals block)
- Modify: `modules/dashboard/dashboard.js` (on-chain comparison section)
- Modify: `modules/analisis/analisis.js` (on-chain comparison section)

- [ ] **Step 1: Track partial failures in `ocScanAll`**

Current (around lines 304-309 of `modules/onchain/onchain.js`):
```js
  const totalUSD  = results.reduce((s, r) => s + (r.totalUSD || 0), 0);
  const totalBTC  = results.reduce((s, r) => s + (r.balances || []).filter(b => b.symbol === 'BTC').reduce((ss, b) => ss + (b.amount || 0), 0), 0);
  const stableUSD = results.reduce((s,r)=>s+(r.stables||[]).reduce((ss,b)=>ss+((b.amount||0)*(b.price||0)),0),0);
  const totalTxs  = results.filter(r=>r.conn==='bitcoin').reduce((s,r)=>s+(r.btcRaw?.txCount||0),0);

  window.ocGlobalData = { valid: true, totalUSD, totalBTC, stableUSD, totalTxs, wallets: results.length };
```
Replace with:
```js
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
```

- [ ] **Step 2: `modules/dashboard/dashboard.js` — show a partial-data badge instead of a false-confidence delta**

Find the on-chain section guard (around line 252-256):
```js
  const d = window.ocGlobalData;
  if (d && d.valid) {
```
Change to:
```js
  const d = window.ocGlobalData;
  if (d && (d.valid || d.partial)) {
```
Then find the section title line (around line 257):
```js
      <div class="dash-section-title">🔎 Liquidez On-Chain</div>
```
Replace with:
```js
      <div class="dash-section-title">🔎 Liquidez On-Chain${d.partial ? ` <span style="color:var(--red);font-size:10px;font-weight:400">⚠ escaneo parcial — falló: ${d.failedWallets.join(', ')}</span>` : ''}</div>
```

- [ ] **Step 3: `modules/analisis/analisis.js` — same treatment in the "Comparativa On-Chain vs Local" section**

Find (around line 407-408):
```js
  const d = window.ocGlobalData;
  if (d && d.valid) {
```
Change to:
```js
  const d = window.ocGlobalData;
  if (d && (d.valid || d.partial)) {
```
Then find the section header (around line 413):
```js
    html += `<div class="sec-head"><span>🔎 Comparativa On-Chain vs Local</span></div>
```
Replace with:
```js
    html += `<div class="sec-head"><span>🔎 Comparativa On-Chain vs Local${d.partial ? ` <span style="color:var(--red);font-size:10px;font-weight:400">⚠ escaneo parcial — falló: ${d.failedWallets.join(', ')}</span>` : ''}</span></div>
```

- [ ] **Step 4: `calcAcumPlan` (`modules/analisis/analisis.js`) — don't silently trust a partial on-chain scan for the acum plan's capital source**

Find (in `calcAcumPlan`, around line 44):
```js
    case 'onchain':   capitalEfectivo = oc?.stableUSD || 0; break;
```
Replace with:
```js
    case 'onchain':   capitalEfectivo = (oc?.valid || oc?.partial) ? (oc.stableUSD || 0) : 0; break;
```
(No functional change to the number itself — `oc.partial` wallets already report `stableUSD:0` for the failed ones, which is the best available estimate. This just documents that a partial scan is knowingly used rather than silently assumed complete; the visible badge from Step 3 is what actually protects the user here.)

- [ ] **Step 5: Verify — a wallet fetch failure marks the scan `partial`, not `valid`**

`scratchpad/verify_task7.py`:
```python
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate("""() => {
        localStorage.setItem('oc-wallets-v2', JSON.stringify([{addr:'bc1qinvalidwallet0000000000000000000000000', label:'Bad', conn:'bitcoin'}]));
    }""")
    pg.reload()
    pg.wait_for_timeout(3000)  # let the scan attempt & fail against the real (unreachable/invalid) address
    result = pg.evaluate("() => window.ocGlobalData")
    print(result)
    assert result is not None
    assert result.get("partial") is True or result.get("valid") is False, f"expected partial/invalid scan, got {result}"
    print("PASS")
    b.close()
```
Note: this hits real public APIs (mempool.space/blockstream.info) with a malformed address, which should fail fast. If it's flaky in a sandboxed/offline environment, this is acceptable to verify by code review of Step 1 instead — the important, deterministic thing is Step 1's `failedWallets`/`valid`/`partial` logic itself.

- [ ] **Step 6: Commit**

```bash
git add modules/onchain/onchain.js modules/dashboard/dashboard.js modules/analisis/analisis.js
git commit -m "fix: on-chain scan reports partial failures instead of claiming valid:true always"
```

---

### Task 8: Remaining ALTO-severity validation gaps

**Files:**
- Modify: `modules/operaciones/operaciones.js` (regRetiro, prevR, prevV/regVenta manual-mode lote lookup)
- Modify: `core/app.js` (toggleDesc, saveModal lote edit)

- [ ] **Step 1: `regRetiro` — validate against the specific venta's remaining neto, not global `usdtLibre`**

In the Task-1/3 version of `regRetiro`, current guard:
```js
  const m = getMetrics();
  if (!m) { return; }
  if (monto > m.usdtLibre + 0.05) { sN(`Supera tu líquido total (${fu(m.usdtLibre)})`, 'err'); return; }
```
Replace with:
```js
  const m = getMetrics();
  if (!m) { return; }
  const venta = m.ventasActivas.find(v => v.id === ventaId);
  if (!venta) { sN('La venta seleccionada ya no está activa', 'err'); return; }
  const retirosPrevios = (m.retirosActivos || []).filter(r => r.ventaId === ventaId).reduce((s, r) => s + r.montoUsdt, 0);
  const disponibleVenta = venta.neto - retirosPrevios;
  if (monto > disponibleVenta + 0.05) { sN(`Supera el neto disponible de ${ventaId} (${fu(disponibleVenta)})`, 'err'); return; }
  if (monto > m.usdtLibre + 0.05) { sN(`Supera tu líquido total (${fu(m.usdtLibre)})`, 'err'); return; }
```

- [ ] **Step 2: `toggleDesc('venta')` — block if it has active retiros**

Current (`core/app.js`):
```js
function toggleDesc(tipo, id) {
  const d = getData();
  if (tipo==='lote')       { const l=d.lotes.find(x=>x.id===id);       if(l) l.descontado=!l.descontado; }
  else if (tipo==='venta') { const v=d.ventas.find(x=>x.id===id);       if(v) v.descontado=!v.descontado; }
  else                     { const r=(d.retiros||[]).find(x=>x.id===id); if(r) r.descontado=!r.descontado; }
  saveData(d); notifyDataChanged();
}
```
Replace with:
```js
function toggleDesc(tipo, id) {
  const d = getData();
  if (tipo==='lote') {
    const l=d.lotes.find(x=>x.id===id); if(l) l.descontado=!l.descontado;
  } else if (tipo==='venta') {
    const v=d.ventas.find(x=>x.id===id);
    if (!v) return;
    if (!v.descontado) {
      const refsRetiro = (d.retiros||[]).some(r => !r.descontado && r.ventaId===id);
      if (refsRetiro) { sN('Descontá primero los retiros asociados a esta venta', 'err'); return; }
    }
    v.descontado=!v.descontado;
  } else {
    const r=(d.retiros||[]).find(x=>x.id===id); if(r) r.descontado=!r.descontado;
  }
  saveData(d); notifyDataChanged();
}
```

- [ ] **Step 3: `saveModal` (lote edit) — clamp `btcNeto` so it can't drop below what's already consumed**

Current (`core/app.js`, inside `saveModal`, the `lote` branch):
```js
  if (_modalType === 'lote') {
    const idx = d.lotes.findIndex(x => x.id===_modalId); if (idx<0) return;
    const fecha = document.getElementById('me-fecha').value;
    d.lotes[idx].fecha = fecha||d.lotes[idx].fecha;
    d.lotes[idx].fechaDisplay = d2s(d.lotes[idx].fecha);
    d.lotes[idx].inversion = parseFloat(document.getElementById('me-inv').value)||d.lotes[idx].inversion;
    d.lotes[idx].precioCompra = parseFloat(document.getElementById('me-pc').value)||d.lotes[idx].precioCompra;
    d.lotes[idx].fee = parseFloat(document.getElementById('me-fee').value)||d.lotes[idx].fee;
    d.lotes[idx].btcNeto = parseFloat(document.getElementById('me-btc').value)||d.lotes[idx].btcNeto;
    d.lotes[idx].invNeta = d.lotes[idx].inversion - d.lotes[idx].fee;
    d.lotes[idx].exchange = document.getElementById('me-exch').value||d.lotes[idx].exchange;
  } else if (_modalType === 'venta') {
```
Replace with:
```js
  if (_modalType === 'lote') {
    const idx = d.lotes.findIndex(x => x.id===_modalId); if (idx<0) return;
    const consumido = (d.ventas||[]).filter(v => !v.descontado).reduce((s, v) => {
      if (v.modo === 'fifo' && v.lotesConsumidos) {
        return s + v.lotesConsumidos.filter(lc => lc.loteId === _modalId).reduce((ss,lc)=>ss+lc.btcConsumido,0);
      }
      return s + (v.loteId === _modalId ? v.btcVendido : 0);
    }, 0);
    const newBtcNeto = parseFloat(document.getElementById('me-btc').value)||d.lotes[idx].btcNeto;
    if (newBtcNeto < consumido - 0.000001) {
      sN(`BTC Neto no puede ser menor al ya consumido (${consumido.toFixed(8)})`, 'err');
      return;
    }
    const fecha = document.getElementById('me-fecha').value;
    d.lotes[idx].fecha = fecha||d.lotes[idx].fecha;
    d.lotes[idx].fechaDisplay = d2s(d.lotes[idx].fecha);
    d.lotes[idx].inversion = parseFloat(document.getElementById('me-inv').value)||d.lotes[idx].inversion;
    d.lotes[idx].precioCompra = parseFloat(document.getElementById('me-pc').value)||d.lotes[idx].precioCompra;
    d.lotes[idx].fee = parseFloat(document.getElementById('me-fee').value)||d.lotes[idx].fee;
    d.lotes[idx].btcNeto = newBtcNeto;
    d.lotes[idx].invNeta = d.lotes[idx].inversion - d.lotes[idx].fee;
    d.lotes[idx].exchange = document.getElementById('me-exch').value||d.lotes[idx].exchange;
  } else if (_modalType === 'venta') {
```

- [ ] **Step 4: `prevV`/`regVenta` manual mode — only allow selling against an active (non-descontado) lote**

In `prevV` (manual branch), current:
```js
    const loteId = document.getElementById('v-lote').value;
    const m = getMetrics();
    const lote = m?.lotes?.find(l => l.id === loteId);
```
Replace with:
```js
    const loteId = document.getElementById('v-lote').value;
    const m = getMetrics();
    const lote = m?.lotesActivos?.find(l => l.id === loteId);
```

In `regVenta` (manual branch), current:
```js
    const loteId = document.getElementById('v-lote').value;
    if (!loteId) { sN('Seleccioná un lote', 'err'); return; }
    const m = getMetrics();
    const lote = m?.lotes?.find(l => l.id === loteId);
    if (!lote) { sN('Lote no encontrado', 'err'); return; }
```
Replace with:
```js
    const loteId = document.getElementById('v-lote').value;
    if (!loteId) { sN('Seleccioná un lote', 'err'); return; }
    const m = getMetrics();
    const lote = m?.lotesActivos?.find(l => l.id === loteId);
    if (!lote) { sN('Lote no encontrado o descontado', 'err'); return; }
```

- [ ] **Step 5: `editVenta`/`saveModal` — block editing amounts of a FIFO venta instead of desyncing `lotesConsumidos`**

Editing `btcVendido`/`precioVenta`/`feePct` of a FIFO-mode venta today leaves `lotesConsumidos[]` (which drives `btcDisponible` per lote) stale while the venta's own totals move — recomputing `lotesConsumidos` correctly would mean re-running FIFO against today's lot state, which can silently shift which lots get "credited" versus what happened at the real sale time. Simplest safe fix: only allow editing `fecha`/`nota` for FIFO ventas via this modal; editing amounts requires soft-delete + re-entering the sale.

Current (`core/app.js`, `editVenta`):
```js
function editVenta(id) {
  const d = getData(); const v = d.ventas.find(x => x.id===id); if (!v) return;
  _modalType = 'venta'; _modalId = id;
  document.getElementById('modal-title').textContent = '✏ Editar Venta '+id;
  document.getElementById('modal-fields').innerHTML = `
    <div class="form-group"><label>Fecha</label><input type="date" id="me-fecha" value="${v.fecha}"></div>
    <div class="form-group"><label>BTC Vendido</label><input type="number" id="me-btcv" value="${v.btcVendido}" step="0.000001"></div>
    <div class="form-group"><label>Precio Venta</label><input type="number" id="me-pv" value="${v.precioVenta}"></div>
    <div class="form-group"><label>Fee %</label><input type="number" id="me-feepct" value="${(v.feePct||0.00035)*100}" step="0.001"></div>`;
  document.getElementById('modal').classList.add('open');
}
```
Replace with:
```js
function editVenta(id) {
  const d = getData(); const v = d.ventas.find(x => x.id===id); if (!v) return;
  _modalType = 'venta'; _modalId = id;
  document.getElementById('modal-title').textContent = '✏ Editar Venta '+id;
  if (v.modo === 'fifo') {
    document.getElementById('modal-fields').innerHTML = `
      <div class="form-group"><label>Fecha</label><input type="date" id="me-fecha" value="${v.fecha}"></div>
      <p style="font-size:11px;color:var(--muted)">Venta FIFO: el monto/precio/fee no son editables acá (afectarían los lotes ya consumidos). Para corregirlos, descontá esta venta y volvé a registrarla.</p>`;
  } else {
    document.getElementById('modal-fields').innerHTML = `
      <div class="form-group"><label>Fecha</label><input type="date" id="me-fecha" value="${v.fecha}"></div>
      <div class="form-group"><label>BTC Vendido</label><input type="number" id="me-btcv" value="${v.btcVendido}" step="0.000001"></div>
      <div class="form-group"><label>Precio Venta</label><input type="number" id="me-pv" value="${v.precioVenta}"></div>
      <div class="form-group"><label>Fee %</label><input type="number" id="me-feepct" value="${(v.feePct||0.00035)*100}" step="0.001"></div>`;
  }
  document.getElementById('modal').classList.add('open');
}
```

And in `saveModal`, current (`venta` branch):
```js
  } else if (_modalType === 'venta') {
    const idx = d.ventas.findIndex(x => x.id===_modalId); if (idx<0) return;
    const fecha = document.getElementById('me-fecha').value;
    d.ventas[idx].fecha = fecha||d.ventas[idx].fecha;
    d.ventas[idx].fechaDisplay = d2s(d.ventas[idx].fecha);
    d.ventas[idx].btcVendido = parseFloat(document.getElementById('me-btcv').value)||d.ventas[idx].btcVendido;
    d.ventas[idx].precioVenta = parseFloat(document.getElementById('me-pv').value)||d.ventas[idx].precioVenta;
    const feeRaw = parseFloat(document.getElementById('me-feepct').value);
    d.ventas[idx].feePct = (isNaN(feeRaw) ? 0.035 : feeRaw) / 100;
  }
```
Replace with:
```js
  } else if (_modalType === 'venta') {
    const idx = d.ventas.findIndex(x => x.id===_modalId); if (idx<0) return;
    const fecha = document.getElementById('me-fecha').value;
    d.ventas[idx].fecha = fecha||d.ventas[idx].fecha;
    d.ventas[idx].fechaDisplay = d2s(d.ventas[idx].fecha);
    if (d.ventas[idx].modo !== 'fifo') {
      d.ventas[idx].btcVendido = parseFloat(document.getElementById('me-btcv').value)||d.ventas[idx].btcVendido;
      d.ventas[idx].precioVenta = parseFloat(document.getElementById('me-pv').value)||d.ventas[idx].precioVenta;
      const feeRaw = parseFloat(document.getElementById('me-feepct').value);
      d.ventas[idx].feePct = (isNaN(feeRaw) ? 0.035 : feeRaw) / 100;
    }
  }
```

- [ ] **Step 6: Verify — over-retiro on a specific venta is blocked even though global usdtLibre covers it**

`scratchpad/verify_task8.py`:
```python
from playwright.sync_api import sync_playwright

seed = """() => {
  localStorage.setItem('btc-motor-v5', JSON.stringify({
    lotes: [{id:'BL-001', fecha:'2024-01-01', fechaDisplay:'1/1/2024', exchange:'BINGX',
             inversion:1000, fee:0.35, invNeta:999.65, precioCompra:50000, btcNeto:0.019993,
             orden:'', nota:'', ts:Date.now()}],
    ventas: [
      {id:'V-001', modo:'manual', loteId:'BL-001', fecha:'2024-06-01', fechaDisplay:'1/6/2024',
       btcVendido:0.01, precioVenta:60000, feePct:0.00035, nota:'', ts:Date.now()},
      {id:'V-002', modo:'manual', loteId:'BL-001', fecha:'2024-06-02', fechaDisplay:'2/6/2024',
       btcVendido:0.009993, precioVenta:60000, feePct:0.00035, nota:'', ts:Date.now()}
    ],
    retiros: [], precioActual: 60000, seq:{lote:1,venta:2,retiro:0},
  }));
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate(seed)
    pg.reload()
    pg.wait_for_timeout(500)
    pg.click("text=Operaciones")
    pg.wait_for_timeout(200)
    pg.click("text=Retiros")  # switch to retiro sub-form if it's a separate tab/section — adjust selector to actual markup
    pg.select_option("#r-venta", "V-001")  # V-001 neto ~ $599.79
    pg.fill("#r-monto", "590")  # first retiro, within V-001's neto — should succeed
    pg.click("text=Registrar Retiro")
    pg.wait_for_timeout(300)
    pg.select_option("#r-venta", "V-001")
    pg.fill("#r-monto", "50")  # second retiro on SAME venta — 590+50 > V-001's ~599.79 neto, must fail even though usdtLibre (from both ventas) covers it
    pg.click("text=Registrar Retiro")
    pg.wait_for_timeout(300)
    d = pg.evaluate("() => JSON.parse(localStorage.getItem('btc-motor-v5'))")
    assert len(d["retiros"]) == 1, f"expected only the first retiro to go through, got {d['retiros']}"
    print("PASS")
    b.close()
```

- [ ] **Step 7: Commit**

```bash
git add modules/operaciones/operaciones.js core/app.js
git commit -m "fix: validate retiros/toggleDesc/lote-edit/editVenta against per-record state, not just global totals"
```

---

### Task 9: Engine precision & consistency (`core/engine.js`)

- [ ] **Step 1: Unify the epsilon threshold**

Current (line ~3, top of file, after imports):
```js
import { getData } from './store.js';

let _cache = null, _cacheKey = null;
```
Replace with:
```js
import { getData } from './store.js';

export const DUST_EPS = 1e-6; // por debajo de esto, un monto de BTC se considera cero/agotado

let _cache = null, _cacheKey = null;
```

Then in `calcular()`, current (line ~49):
```js
    const estado        = btcDisponible < 0.000001 ? 'CERRADO'
                        : btcVendido    > 0.000001 ? 'PARCIAL'
                        : 'DISPONIBLE';
```
Replace with:
```js
    const estado        = btcDisponible < DUST_EPS ? 'CERRADO'
                        : btcVendido    > DUST_EPS ? 'PARCIAL'
                        : 'DISPONIBLE';
```

Then in `calcFIFO()`, current (lines ~174-176, ~186, ~189-190):
```js
  for (const lote of lotesActivos) {
    if (btcRestante < 1e-8) break;
    const disponible = lote.btcNeto - (consumo[lote.id] || 0);
    if (disponible < 1e-8) continue;
```
Replace with:
```js
  for (const lote of lotesActivos) {
    if (btcRestante < DUST_EPS) break;
    const disponible = lote.btcNeto - (consumo[lote.id] || 0);
    if (disponible < DUST_EPS) continue;
```
And:
```js
  if (btcRestante > 1e-8) {
```
Replace with:
```js
  if (btcRestante > DUST_EPS) {
```

- [ ] **Step 2: `calcFIFO` rejects non-positive `btcTotal`**

Current (start of `calcFIFO`, after the `getData()`/`lotesActivos` setup, right before `let btcRestante = btcTotal;`):
```js
export function calcFIFO(btcTotal, precioVenta, feePctDecimal) {
  const data = getData();
  if (!data) return { error: 'Sin datos' };
  const { lotes = [], ventas = [] } = data;

  const consumo = _buildConsumoMap(ventas);

  const lotesActivos = lotes
    .filter(l => !l.descontado)
    .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

  let btcRestante = btcTotal;
```
Replace with:
```js
export function calcFIFO(btcTotal, precioVenta, feePctDecimal) {
  if (!(btcTotal > 0)) return { error: 'BTC a vender debe ser mayor a 0' };
  const data = getData();
  if (!data) return { error: 'Sin datos' };
  const { lotes = [], ventas = [] } = data;

  const consumo = _buildConsumoMap(ventas);

  const lotesActivos = lotes
    .filter(l => !l.descontado)
    .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));

  let btcRestante = btcTotal;
```

- [ ] **Step 3: FIFO `dias` — weight by BTC consumed per lot, not just the first lot**

Current (in `calcular()`, the ventas map, `fifo` branch):
```js
    if (v.modo === 'fifo' && v.lotesConsumidos) {
      costoBase = v.lotesConsumidos.reduce((s, lc) => s + lc.costoBase, 0);
      const lotePrimero = lotes.find(l => l.id === v.lotesConsumidos[0]?.loteId) || {};
      dias = (lotePrimero.fecha && v.fecha)
        ? Math.round((new Date(v.fecha) - new Date(lotePrimero.fecha)) / 86400000) : 0;
    } else {
```
Replace with:
```js
    if (v.modo === 'fifo' && v.lotesConsumidos) {
      costoBase = v.lotesConsumidos.reduce((s, lc) => s + lc.costoBase, 0);
      const btcTotalConsumido = v.lotesConsumidos.reduce((s, lc) => s + lc.btcConsumido, 0);
      dias = (btcTotalConsumido > 0 && v.fecha)
        ? Math.round(v.lotesConsumidos.reduce((s, lc) => {
            const lote = lotes.find(l => l.id === lc.loteId);
            if (!lote?.fecha) return s;
            const d = (new Date(v.fecha) - new Date(lote.fecha)) / 86400000;
            return s + d * (lc.btcConsumido / btcTotalConsumido);
          }, 0))
        : 0;
    } else {
```

- [ ] **Step 4: Verify — weighted `dias` for a mixed-age FIFO sale, and the epsilon constant is exported**

`scratchpad/verify_task9.py`:
```python
from playwright.sync_api import sync_playwright

# BL-001: 2024-01-01 (old), BL-002: 2024-01-11 (10 days later)
# Venta consumes 0.01 from BL-001 and 0.01 from BL-002 on 2024-01-21 (20 days after BL-001, 10 days after BL-002)
# Weighted dias = 20*0.5 + 10*0.5 = 15 (not 20, which the old "first-lot-only" logic would give)
seed = """() => {
  localStorage.setItem('btc-motor-v5', JSON.stringify({
    lotes: [
      {id:'BL-001', fecha:'2024-01-01', fechaDisplay:'1/1/2024', exchange:'BINGX', inversion:500,fee:0.175,invNeta:499.825,precioCompra:50000,btcNeto:0.0099965, orden:'',nota:'',ts:Date.now()},
      {id:'BL-002', fecha:'2024-01-11', fechaDisplay:'11/1/2024', exchange:'BINGX', inversion:500,fee:0.175,invNeta:499.825,precioCompra:50000,btcNeto:0.0099965, orden:'',nota:'',ts:Date.now()}
    ],
    ventas: [
      {id:'V-001', modo:'fifo', loteId:null, fecha:'2024-01-21', fechaDisplay:'21/1/2024',
       btcVendido:0.0199930, precioVenta:60000, feePct:0.00035, nota:'', ts:Date.now(),
       lotesConsumidos:[
         {loteId:'BL-001', btcConsumido:0.0099965, costoBase:499.825, ganancia:100, roi:0.2},
         {loteId:'BL-002', btcConsumido:0.0099965, costoBase:499.825, ganancia:100, roi:0.2}
       ]}
    ],
    retiros: [], precioActual: 60000, seq:{lote:2,venta:1,retiro:0},
  }));
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate(seed)
    pg.reload()
    pg.wait_for_timeout(500)
    pg.click("text=Lotes de venta")
    pg.wait_for_timeout(300)
    text = pg.inner_text("body")
    print([line for line in text.split("\n") if "15" in line or "20d" in line or "15d" in line])
    b.close()
print("Inspect above: V-001's 'Días' column must read 15d, not 20d")
```

- [ ] **Step 5: Commit**

```bash
git add core/engine.js
git commit -m "fix: unify dust epsilon, reject non-positive FIFO amounts, weight FIFO holding-period by BTC consumed"
```

---

### Task 10: `importarJSON` validation + explicit-empty restore fix (`modules/datos/datos.js`)

**Depends on:** none (independent of Task 5, though both touch `importarJSON` — do this one AFTER Task 5 to avoid re-deriving the same diff region twice).

- [ ] **Step 1: Validate `ventas`/`retiros` shape, and correctly distinguish "field absent" from "field present but empty"**

Current `importarJSON`'s `reader.onload` body (post Task 5's edit):
```js
  reader.onload = e => {
    try {
      const d = JSON.parse(e.target.result);
      if (!Array.isArray(d.lotes)) throw new Error('Formato inválido — falta campo "lotes"');
      // Restaurar wallets on-chain si estaban en el backup
      const walletsRestored = Array.isArray(d._ocWallets) && d._ocWallets.length;
      if (walletsRestored) {
        localStorage.setItem('oc-wallets-v2', JSON.stringify(d._ocWallets));
      }
      const acumRestored = d._acumConfig && typeof d._acumConfig === 'object';
      if (acumRestored) {
        localStorage.setItem('btc-acum-config', JSON.stringify(d._acumConfig));
      }
      const { _ocWallets, _acumConfig, ...portfolioData } = d;
      saveData(portfolioData);
      window.dispatchEvent(new CustomEvent('data:loaded'));
      if (_app && typeof _app.onDataChanged === 'function') _app.onDataChanged();
      // Re-escanear con las wallets restauradas (ocScanAll re-lee localStorage internamente)
      if (walletsRestored) setTimeout(() => { if (typeof window.ocScanAll === 'function') window.ocScanAll(); }, 300);
      const walletMsg = d._ocWallets?.length ? ` · ${d._ocWallets.length} wallets on-chain` : '';
      const acumMsg = acumRestored ? ' · plan de acumulación' : '';
      const msg = `✅ ${d.lotes.length} lotes · ${(d.ventas||[]).length} ventas · ${(d.retiros||[]).length} retiros${walletMsg}${acumMsg} importados`;
      if (st) { st.style.color = 'var(--green)'; st.textContent = msg; }
      sN('JSON importado', 'ok');
    } catch(err) {
      if (st) { st.style.color = 'var(--red)'; st.textContent = '❌ ' + err.message; }
      sN('Error: ' + err.message, 'err');
    }
    input.value = '';
  };
```
Replace with:
```js
  reader.onload = e => {
    try {
      const d = JSON.parse(e.target.result);
      if (!Array.isArray(d.lotes)) throw new Error('Formato inválido — falta campo "lotes"');
      if (d.ventas !== undefined && !Array.isArray(d.ventas)) throw new Error('Formato inválido — "ventas" no es un array');
      if (d.retiros !== undefined && !Array.isArray(d.retiros)) throw new Error('Formato inválido — "retiros" no es un array');

      // Restaurar wallets on-chain si el campo está presente (incluso [] explícito = "sin wallets")
      const hasWalletsField = Object.prototype.hasOwnProperty.call(d, '_ocWallets') && Array.isArray(d._ocWallets);
      if (hasWalletsField) {
        localStorage.setItem('oc-wallets-v2', JSON.stringify(d._ocWallets));
      }
      // Restaurar plan de acumulación si el campo está presente (incluso null explícito = "sin config")
      const hasAcumField = Object.prototype.hasOwnProperty.call(d, '_acumConfig');
      if (hasAcumField) {
        if (d._acumConfig && typeof d._acumConfig === 'object') {
          localStorage.setItem('btc-acum-config', JSON.stringify(d._acumConfig));
        } else {
          localStorage.removeItem('btc-acum-config');
        }
      }
      const { _ocWallets, _acumConfig, ...portfolioData } = d;
      saveData(portfolioData);
      window.dispatchEvent(new CustomEvent('data:loaded'));
      if (_app && typeof _app.onDataChanged === 'function') _app.onDataChanged();
      if (hasWalletsField && d._ocWallets.length) setTimeout(() => { if (typeof window.ocScanAll === 'function') window.ocScanAll(); }, 300);
      const walletMsg = hasWalletsField ? ` · ${d._ocWallets.length} wallets on-chain` : '';
      const acumMsg = hasAcumField && d._acumConfig ? ' · plan de acumulación' : '';
      const msg = `✅ ${d.lotes.length} lotes · ${(d.ventas||[]).length} ventas · ${(d.retiros||[]).length} retiros${walletMsg}${acumMsg} importados`;
      if (st) { st.style.color = 'var(--green)'; st.textContent = msg; }
      sN('JSON importado', 'ok');
    } catch(err) {
      if (st) { st.style.color = 'var(--red)'; st.textContent = '❌ ' + err.message; }
      sN('Error: ' + err.message, 'err');
    }
    input.value = '';
  };
```

- [ ] **Step 2: Verify — importing a backup with an explicit empty wallets array clears existing wallets**

`scratchpad/verify_task10.py`:
```python
from playwright.sync_api import sync_playwright
import json

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto("http://localhost:8888/index.html")
    pg.evaluate("""() => {
        localStorage.setItem('btc-motor-v5', JSON.stringify({lotes:[],ventas:[],retiros:[],precioActual:60000}));
        localStorage.setItem('oc-wallets-v2', JSON.stringify([{addr:'bc1old', label:'Old', conn:'bitcoin'}]));
    }""")
    pg.reload()
    pg.wait_for_timeout(500)

    backup = {"lotes": [], "ventas": [], "retiros": [], "precioActual": 60000, "_ocWallets": []}
    result = pg.evaluate("""(backupStr) => {
        const file = new File([backupStr], 'backup.json', {type:'application/json'});
        const dt = new DataTransfer(); dt.items.add(file);
        window.importarJSON({ files: dt.files, value: '' });
        return new Promise(resolve => setTimeout(() => resolve(localStorage.getItem('oc-wallets-v2')), 400));
    }""", json.dumps(backup))
    print("wallets after import:", result)
    assert result == "[]", f"expected wallets cleared to [], got {result}"
    print("PASS")
    b.close()
```

- [ ] **Step 3: Commit**

```bash
git add modules/datos/datos.js
git commit -m "fix: importarJSON validates ventas/retiros shape and honors explicit-empty wallets/acum backups"
```

---

## Post-plan full regression pass

- [ ] Run the Task 1-through-10 verification scripts in `scratchpad/` back-to-back and confirm all print `PASS`.
- [ ] Re-run the dashboard/Análisis Playwright screenshot check from earlier in this session (seed with `btc-portfolio-2026-06-05.json`) and confirm **zero console errors** and visually correct rendering (Breakeven, PNL Latente, Plan Acumulación tile, DCA Stats, Liquidez).
- [ ] `git log --oneline` should show one commit per task (10 commits + the earlier onchain secrets-scrub, not yet committed — commit that one too, separately, with its own message).
