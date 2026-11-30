'use strict';
/* Heft – Notizhefte als wachsende PDF-Seitenfolge. Alles läuft lokal im Gerät. */
(function () {
const PF = window.PerfectFreehand;
const PDFJS = window.pdfjsLib;
PDFJS.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
const NATIVE = window.Android || null;
// Sichtbare Bezeichnungen: App-Name und die Wörter für Schreibdokument und Ordner stehen nur hier.
const APP = 'Cnote';
const W = { entry: 'Eintrag', entries: 'Einträge', entryGen: 'Eintrags', folder: 'Ordner' };
const nEntries = n => n + ' ' + (n === 1 ? W.entry : W.entries);
document.title = APP;
const HK = {};                        // Einhängepunkte für sync.js (GitHub-Sync, Ablage); ohne sync.js bleibt alles leer

// ───────────────────────── Hilfen ─────────────────────────
const $ = (s, r) => (r || document).querySelector(s);
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k === 'html') e.innerHTML = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const ICONS = {
  back: '<path d="M14.5 5l-7 7 7 7"/>',
  pen: '<path d="M4 20l1.2-4.6L16.4 4.2a1.7 1.7 0 0 1 2.4 0l1 1a1.7 1.7 0 0 1 0 2.4L8.6 18.8z"/><path d="M14.5 6.1l3.4 3.4"/>',
  hl: '<path d="M9 14.5l6.8-9.3 3.2 2.3-6.8 9.3z"/><path d="M9 14.5l-1.2 3.6 4.4-1.3"/><path d="M4 20.5h16"/>',
  eraser: '<path d="M8.5 19.5L3.7 14.7a1.4 1.4 0 0 1 0-2L12.3 4.1a1.4 1.4 0 0 1 2 0l5.6 5.6a1.4 1.4 0 0 1 0 2l-7.8 7.8z"/><path d="M8.2 8.2l7.6 7.6"/><path d="M8.5 19.5H20"/>',
  undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5.5 5.5 0 0 1 0 11H9"/>',
  redo: '<path d="M16 5l4 4-4 4"/><path d="M20 9H10a5.5 5.5 0 0 0 0 11h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  exp: '<path d="M12 15V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/><path d="M5 13v6.5h14V13"/>',
  gear: '<path d="M10.33 2.55L13.67 2.55L13.77 4.92L15.76 5.74L17.51 4.14L19.86 6.49L18.26 8.24L19.08 10.23L21.45 10.33L21.45 13.67L19.08 13.77L18.26 15.76L19.86 17.51L17.51 19.86L15.76 18.26L13.77 19.08L13.67 21.45L10.33 21.45L10.23 19.08L8.24 18.26L6.49 19.86L4.14 17.51L5.74 15.76L4.92 13.77L2.55 13.67L2.55 10.33L4.92 10.23L5.74 8.24L4.14 6.49L6.49 4.14L8.24 5.74L10.23 4.92Z"/><circle cx="12" cy="12" r="3.1"/>',
  more: '<circle cx="5.5" cy="12" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="18.5" cy="12" r=".8"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7"/>',
  copy: '<rect x="8" y="8" width="11" height="12"/><path d="M5 16V4h10"/>',
  pdf: '<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4"/><path d="M9.5 13h5M9.5 16h5"/>',
  blank: '<rect x="6" y="3.5" width="12" height="17"/>',
  save: '<path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
  edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
  sel: '<path d="M4 7V4h3M10.5 4h3M17 4h3v3M20 10.5v3M20 17v3h-3M13.5 20h-3M7 20H4v-3M4 13.5v-3"/>',
  paste: '<rect x="6" y="5" width="12" height="15"/><path d="M9.5 5V3.5h5V5M9 11h6M9 14.5h6"/>',
  cut: '<circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M8.3 15.7L18 4M15.7 15.7L6 4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
  minus: '<path d="M5 12h14"/>',
  chev: '<path d="M6 9.5l6 6 6-6"/>',
  text: '<path d="M5 6.5V4.5h14v2M12 4.5v15M9 19.5h6"/>',
  pencil: '<path d="M5 19l.8-3.6L15.5 5.7l2.8 2.8L8.6 18.2z"/><path d="M5 19l2.2-.5M13.6 7.6l2.8 2.8"/><path d="M4 21.5h7" stroke-dasharray="1.2 1.8"/>',
  setup: '<rect x="5" y="3.5" width="14" height="17"/><path d="M9 3.5v17M5 8.5h14M5 13h14M5 17h14"/>',
};
const icon = n => el('span', { html: '<svg class="ic" viewBox="0 0 24 24">' + ICONS[n] + '</svg>' }).firstChild;
let _uid = 0;
const uid = () => Date.now().toString(36) + (_uid++).toString(36) + Math.random().toString(36).slice(2, 6);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const tick = () => new Promise(r => setTimeout(r, 0));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* voll */ } },
};
const fmtDT = t => { const d = new Date(t); return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
const fmtSize = b => b == null ? '…' : b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' kB' : (b / 1048576).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' MB';
const isoDate = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// ───────────────────────── Einstellungen ─────────────────────────
const S = Object.assign({ thinning: 0.6, curve: 0, streamline: 0.3, fingerDraw: false, penButton: true, holdLine: true, exportTpl: true, keepOn: true, selShape: 'rect' }, LS.get('heft.settings', {}));
const T = Object.assign({ tool: 'pen', penColor: '#1a1a1a', penSize: 1.8, hlColor: '#ffe14d', hlSize: 14, eraserSize: 22,
  pcColor: '#3b3b3b', pcSize: 2.6, pcOp: 0.85, pcGrain: 0.6, pcGs: 0.55, pcThin: 0.35,
  txF: 'serif', txSz: 2, txColor: '#1a1a1a', txB: false, txI: false }, LS.get('heft.tools', {}));
const PAPERS = ['#ffffff', '#fbf6e6', '#f3e6c2', '#ecdfc0', '#eeeeea', '#e8f0e2', '#e6edf6', '#f6e8ea'];
const MARGIN_COLORS = ['#d9534f', '#2f7fd1', '#7a7a7a', '#1e7b3c'];
const saveS = () => LS.set('heft.settings', S);
const saveT = () => LS.set('heft.tools', T);
const gamma = () => Math.pow(2, -S.curve * 1.5);
const PEN_COLORS = ['#1a1a1a', '#55524c', '#1f3f8f', '#2f7fd1', '#a3241c', '#d6457a', '#1e7b3c', '#6aa51e', '#c96a00', '#7a4a1e', '#6a3fb5', '#0e8a8a'];
const HL_COLORS = ['#ffe14d', '#9be36b', '#7fd4ff', '#ffa8d0', '#ffb766', '#c9b3ff'];
const NB_COLORS = ['#1f3f8f', '#a3241c', '#1e7b3c', '#c96a00', '#6a3fb5', '#0e8a8a', '#55524c', '#d6457a'];
const QUICK = PEN_COLORS.filter((c, i) => [0, 2, 4, 6, 8].includes(i));
const TPL = { grid: 'Kariert', lined: 'Liniert', dots: 'Punkte', plain: 'Blanko' };
const A4 = { w: 595.28, h: 841.89 };
const MM = 72 / 25.4;

// ───────────────────────── Datenbank ─────────────────────────
const DB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('heft', 4);
    r.onupgradeneeded = () => {
      const d = r.result, has = n => d.objectStoreNames.contains(n);
      if (!has('notebooks')) d.createObjectStore('notebooks', { keyPath: 'id' });
      if (!has('pages')) d.createObjectStore('pages', { keyPath: 'id' }).createIndex('nb', 'nb');
      if (!has('sources')) d.createObjectStore('sources', { keyPath: 'id' }).createIndex('nb', 'nb');
      if (!has('text')) d.createObjectStore('text', { keyPath: 'id' }).createIndex('nb', 'nb');   // Suchtext je PDF-Quelle
      if (!has('merged')) d.createObjectStore('merged', { keyPath: 'id' });                       // zwischengespeicherte Gesamt-PDF je Ordner
      if (!has('sync')) d.createObjectStore('sync', { keyPath: 'id' });                           // Stand des GitHub-Abgleichs, vorgemerkte Uploads
    };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); };
    r.onerror = () => rej(r.error);
  }));
  const run = async (stores, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(stores, mode);
      let r = null;
      t.oncomplete = () => res(r ? r.result : undefined);
      t.onerror = t.onabort = () => rej(t.error || new Error('Datenbankfehler'));
      r = fn(t);
    });
  };
  return {
    get: (s, k) => run([s], 'readonly', t => t.objectStore(s).get(k)),
    all: s => run([s], 'readonly', t => t.objectStore(s).getAll()),
    byNb: (s, nb) => run([s], 'readonly', t => t.objectStore(s).index('nb').getAll(nb)),
    keysByNb: (s, nb) => run([s], 'readonly', t => t.objectStore(s).index('nb').getAllKeys(nb)),
    keys: s => run([s], 'readonly', t => t.objectStore(s).getAllKeys()),
    put: (s, v) => run([s], 'readwrite', t => t.objectStore(s).put(v)),
    del: (s, k) => run([s], 'readwrite', t => t.objectStore(s).delete(k)),
    batch: ops => run(['notebooks', 'pages', 'sources', 'text', 'sync'], 'readwrite', t => {
      for (const o of ops) { const st = t.objectStore(o.s); if (o.del) st.delete(o.k); else st.put(o.v); }
      return null;
    }),
  };
})();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ───────────────────────── Meldungen, Dialoge ─────────────────────────
const layer = $('#layer');
let toastT = 0;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3200);
}
function busy(msg) { $('#busy').hidden = !msg; if (msg) $('#busytext').textContent = msg; }
const overlays = [];
function closeTop() { const o = overlays[overlays.length - 1]; if (o) { o.close(); return true; } return false; }
function closeAll() { while (overlays.length) overlays[overlays.length - 1].close(); }
function overlay(node, onClose) {
  layer.append(node);
  const o = { close() { const i = overlays.indexOf(o); if (i < 0) return; overlays.splice(i, 1); node.remove(); if (onClose) onClose(); } };
  overlays.push(o);
  return o;
}
function popover(anchor, content, cls) {
  const back = el('div', { class: 'backdrop' });
  const pop = el('div', { class: 'pop ' + (cls || '') }, content);
  back.append(pop);
  const o = overlay(back);
  back.addEventListener('pointerdown', e => {
    if (e.target !== back) return;
    o.close();
    // Landet dieser Tipp auf dem Auslöser, darf der folgende Klick das Fenster nicht wieder öffnen.
    const eat = ev => { if (anchor.contains && anchor.contains(ev.target)) { ev.stopPropagation(); ev.preventDefault(); } };
    document.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', eat, true), 400);
  });
  const a = anchor.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let x = clamp(a.left + a.width / 2 - pw / 2, 8, W - pw - 8);
  let y = a.bottom + 8;
  if (y + ph > H - 8) y = Math.max(8, a.top - ph - 8);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
  return o;
}
function modal(title, body, buttons, cls) {
  const back = el('div', { class: 'backdrop dim' });
  const foot = el('footer');
  const box = el('div', { class: 'modal ' + (cls || '') }, el('header', null, el('h3', null, title)), el('div', { class: 'body' }, body), foot);
  back.append(box);
  const o = overlay(back);
  back.addEventListener('pointerdown', e => { if (e.target === back) o.close(); });
  for (const b of buttons || [{ label: 'Schließen' }]) {
    foot.append(el('button', { class: 'btn ' + (b.kind || ''), onclick: async () => { if (b.run && (await b.run()) === false) return; o.close(); } }, b.label));
  }
  return o;
}
function confirmBox(title, text, okLabel, danger) {
  return new Promise(res => {
    let done = false;
    const back = modal(title, el('p', { style: { margin: '4px 0' } }, text), [
      { label: 'Abbrechen' },
      { label: okLabel || 'OK', kind: danger ? 'danger' : 'primary', run() { done = true; res(true); } },
    ]);
    const c = back.close; back.close = () => { c(); if (!done) res(false); };
  });
}
function choiceRow(options, value, onPick) {
  const row = el('div', { class: 'choices' });
  for (const [val, label] of options) {
    const b = el('button', { class: 'choice' + (val === value ? ' on' : ''), onclick() { for (const c of row.children) c.classList.remove('on'); b.classList.add('on'); onPick(val); } }, label);
    row.append(b);
  }
  return row;
}
function colorGrid(colors, value, onPick) {
  const g = el('div', { class: 'colors' });
  for (const c of colors) {
    const b = el('button', { class: c === value ? 'on' : '', 'aria-label': 'Farbe ' + c, onclick() { for (const x of g.children) x.classList.remove('on'); b.classList.add('on'); onPick(c); } }, el('i', { style: { background: c } }));
    g.append(b);
  }
  return g;
}
function tplRow(value, onPick) {
  const row = el('div', { class: 'tplrow' });
  for (const k in TPL) {
    const b = el('button', { class: 'tpl' + (k === value ? ' on' : ''), onclick() { for (const x of row.children) x.classList.remove('on'); b.classList.add('on'); onPick(k); } }, el('i', { class: k }), TPL[k]);
    row.append(b);
  }
  return row;
}
function slider(min, max, step, value, fmt, onInput) {
  const val = el('span', { class: 'val' }, fmt(value));
  const inp = el('input', { type: 'range', min, max, step, value });
  inp.addEventListener('input', () => { const v = +inp.value; val.textContent = fmt(v); onInput(v); });
  return el('div', { class: 'sliderrow' }, inp, val);
}
function check(label, hint, value, onChange) {
  const b = el('button', { class: 'check' + (value ? ' on' : ''), onclick() { value = !value; b.classList.toggle('on', value); onChange(value); } },
    el('span', { class: 'box' }), el('span', null, label, hint ? el('small', null, hint) : null));
  return b;
}

// ───────────────────────── Zustand des offenen Hefts ─────────────────────────
let NB = null;
const P = new Map();                  // Seiten-ID → Striche (Array, wird nur an Ort und Stelle verändert)
const strokesOf = id => { let a = P.get(id); if (!a) P.set(id, a = []); return a; };
const dirtyPages = new Set(), deadPages = new Set();
const inkB = new Map();               // Seiten-ID → Speicherbedarf der Notizen (für die Größenanzeige)
let typedSaved = '{}';                // zuletzt gespeicherter getippter Text des offenen Eintrags (für die Suche)
const itemsBytes = a => { let n = 0; for (const s of a) n += s.pts ? s.pts.byteLength + 64 : s.d ? s.d.length : 96; return n; };
function nbSize(nb) {
  if (nb.ink == null) return null;
  let n = nb.ink; const seen = new Set();
  for (const p of nb.pages) if (p.src && !seen.has(p.src)) { seen.add(p.src); const z = nb.ss && nb.ss[p.src]; if (z == null) return null; n += z; }
  return n;
}
// Summe über mehrere Einträge; eine PDF mit gleichem Inhalt (SHA-256, sonst Quell-ID) zählt nur einmal.
function groupSize(nbs) {
  let n = 0; const seen = new Set();
  for (const nb of nbs) {
    if (nb.ink == null) return null;
    n += nb.ink; const own = new Set();
    for (const p of nb.pages) if (p.src && !own.has(p.src)) {
      own.add(p.src);
      const z = nb.ss && nb.ss[p.src]; if (z == null) return null;
      const k = (nb.sh && nb.sh[p.src]) || p.src;
      if (!seen.has(k)) { seen.add(k); n += z; }
    }
  }
  return n;
}
async function sha256(buf) {
  try { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf)); let s = ''; for (const b of h) s += b.toString(16).padStart(2, '0'); return s; }
  catch (e) { return null; }
}
const needsHash = nb => nb.pages.some(p => p.src && !(nb.sh && nb.sh[p.src]));
let nbDirty = false, saveTimer = 0, saving = Promise.resolve();
let undoStack = [], redoStack = [];

function touchNb(soft) {
  if (!NB) return;
  nbDirty = true; if (!soft) { NB.modified = Date.now(); if (HK.changed) HK.changed(); }
  clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, soft ? 1500 : 500);
}
function touchPage(id) { dirtyPages.add(id); deadPages.delete(id); touchNb(); }
function flushSave() {
  clearTimeout(saveTimer);
  if (!NB || (!nbDirty && !dirtyPages.size && !deadPages.size)) return saving;
  const nb = NB, ops = [];
  for (const id of dirtyPages) { ops.push({ s: 'pages', v: { id, nb: nb.id, strokes: strokesOf(id) } }); inkB.set(id, itemsBytes(strokesOf(id))); }
  for (const id of deadPages) ops.push({ s: 'pages', del: true, k: id });
  nb.ink = 0; for (const pg of nb.pages) nb.ink += inkB.get(pg.id) || 0;
  const typed = {};
  for (const pg of nb.pages) { const t = strokesOf(pg.id).filter(x => x.t === 'x').map(x => x.text).join(' \n '); if (t) typed[pg.id] = t.replace(/\s+/g, ' '); }
  const tj = JSON.stringify(typed);
  if (tj !== typedSaved) { typedSaved = tj; IDX = null; if (tj === '{}') ops.push({ s: 'text', del: true, k: 't:' + nb.id }); else ops.push({ s: 'text', v: { id: 't:' + nb.id, nb: nb.id, pages: [], typed } }); }
  ops.push({ s: 'notebooks', v: nb });
  dirtyPages.clear(); deadPages.clear(); nbDirty = false;
  saving = saving.then(() => DB.batch(ops)).catch(e => toast('Speichern fehlgeschlagen: ' + (e && e.message)));
  return saving;
}
window.flushSave = flushSave;
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
window.addEventListener('pagehide', flushSave);

// ───────────────────────── PDF-Quellen ─────────────────────────
const docs = new Map();
function getDoc(srcId) {
  let d = docs.get(srcId);
  if (!d) {
    d = DB.get('sources', srcId).then(s => {
      if (!s) throw new Error('PDF-Quelle fehlt');
      return PDFJS.getDocument({ data: new Uint8Array(s.data), isEvalSupported: false, cMapUrl: 'lib/cmaps/', cMapPacked: true, standardFontDataUrl: 'lib/standard_fonts/' }).promise;
    });
    docs.set(srcId, d);
    d.catch(() => docs.delete(srcId));
  }
  return d;
}
function closeDocs() { for (const d of docs.values()) d.then(x => x.destroy(), () => {}); docs.clear(); }

// ───────────────────────── Geometrie der Striche ─────────────────────────
const GEO = new WeakMap();
const pfOpts = (st, last) => ({ size: st.s, thinning: st.t === 'h' ? 0 : st.th, smoothing: 0.5, streamline: st.sm, simulatePressure: false, last });
function geo(st) {
  let g = GEO.get(st);
  if (!g) {
    const a = st.pts, pts = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < a.length; i += 3) {
      pts.push([a[i], a[i + 1], a[i + 2]]);
      if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i];
      if (a[i + 1] < y0) y0 = a[i + 1]; if (a[i + 1] > y1) y1 = a[i + 1];
    }
    g = { o: PF.getStroke(pts, pfOpts(st, true)), path: null, box: [x0 - st.s, y0 - st.s, x1 + st.s, y1 + st.s] };
    GEO.set(st, g);
  }
  return g;
}
function outlinePath(o) {
  const p = new Path2D(), n = o.length;
  if (n < 3) return p;
  p.moveTo((o[0][0] + o[1][0]) / 2, (o[0][1] + o[1][1]) / 2);
  for (let i = 1; i <= n; i++) {
    const q = o[i % n], r = o[(i + 1) % n];
    p.quadraticCurveTo(q[0], q[1], (q[0] + r[0]) / 2, (q[1] + r[1]) / 2);
  }
  p.closePath();
  return p;
}
const pathOf = st => { const g = geo(st); return g.path || (g.path = outlinePath(g.o)); };
// Bleistift: Füllung aus einem Körnungsmuster, das am Papier haftet (zoomt mit).
const PAT = new Map();
function pencilFill(ctx, st) {
  const g = Math.round((st.g || 0) * 20) / 20, gs = Math.round((st.gs || 0.5) * 100) / 100, key = st.c + '|' + g + '|' + gs;
  let p = PAT.get(key);
  if (!p) {
    const n = 128, cv = el('canvas'); cv.width = cv.height = n;
    const c = cv.getContext('2d'), id = c.createImageData(n, n), d = id.data;
    const r = parseInt(st.c.slice(1, 3), 16), gg = parseInt(st.c.slice(3, 5), 16), b = parseInt(st.c.slice(5, 7), 16);
    let seed = 20240607;
    for (let i = 0; i < n * n; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const q = seed / 4294967296;
      d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = b; d[i * 4 + 3] = Math.round(255 * clamp(1 - g * 1.15 * q, 0.04, 1));
    }
    c.putImageData(id, 0, 0);
    p = ctx.createPattern(cv, 'repeat');
    if (p.setTransform) p.setTransform(new DOMMatrix().scale(gs));
    if (PAT.size > 60) PAT.clear();
    PAT.set(key, p);
  }
  return p;
}
const alphaOf = st => st.t === 'h' ? 0.35 : st.t === 'b' ? (st.o == null ? 0.85 : st.o) : 1;
function inkStyle(ctx, st) { ctx.globalAlpha = alphaOf(st); ctx.fillStyle = st.t === 'b' && st.g > 0 ? pencilFill(ctx, st) : st.c; }
// Eingefügte Bildausschnitte (t:'i') und Abdeckungen (t:'w') liegen in derselben Liste wie die Striche.
const IMGC = new WeakMap();
function imgOf(st, onload) {
  let im = IMGC.get(st);
  if (!im) { im = new Image(); im.src = st.d; IMGC.set(st, im); }
  if (im.complete && im.naturalWidth) return im;
  if (onload) im.addEventListener('load', onload, { once: true });
  return null;
}
function paintStroke(ctx, st, redraw) {
  if (st.t === 'w') {
    ctx.fillStyle = st.c || '#ffffff';
    if (st.p) { ctx.beginPath(); for (let i = 0; i < st.p.length; i += 2) { if (i) ctx.lineTo(st.p[i], st.p[i + 1]); else ctx.moveTo(st.p[i], st.p[i + 1]); } ctx.closePath(); ctx.fill(); }
    else ctx.fillRect(st.x, st.y, st.w, st.h);
    return;
  }
  if (st.t === 'i') { const im = imgOf(st, redraw); if (im) ctx.drawImage(im, st.x, st.y, st.w, st.h); return; }
  if (st.t === 'x') {
    const row = xRow(st), font = xFont(st, xSize(st));
    if (redraw && !fontTried.has(font) && document.fonts && !document.fonts.check(font)) { fontTried.add(font); document.fonts.load(font).then(redraw, () => {}); }
    ctx.font = font; ctx.fillStyle = st.c; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'start';
    (st.lines || []).forEach((l, k) => { if (l) ctx.fillText(l, st.x, st.y + k * row + xBase * st.sp); });
    return;
  }
  inkStyle(ctx, st);
  ctx.fill(pathOf(st));
  ctx.globalAlpha = 1;
}
const cloneItem = st => { const c = Object.assign({}, st); if (st.pts) c.pts = new Float32Array(st.pts); if (st.p) c.p = st.p.slice(); if (st.lines) c.lines = st.lines.slice(); return c; };
// Getippter Text (t:'x'): sitzt im 5-mm-Raster. sp = Kästchenbreite der Seite, sz = Zeilenhöhe in Kästchen (1 oder 2),
// lines = die in der App umbrochenen Zeilen (so gehen sie auch ins PDF).
const xRow = st => st.sz * st.sp;
const xSize = st => 1.025 * st.sp;                     // Großbuchstaben füllen ein Kästchen, ohne die Linien zu berühren (bei 1 und 2 Kästchen Zeilenhöhe)
const xBase = 0.85;                                   // Grundlinie: 15 % über der unteren Linie des ersten Kästchens jeder Zeile
const xFam = f => f === 'mono' ? '"CMU Typewriter", monospace' : '"CMU Serif", serif';
const xFont = (st, size) => (st.i ? 'italic ' : '') + (st.b ? '700 ' : '400 ') + size + 'px ' + xFam(st.f);
const fontTried = new Set();
function loadXFont(st) { try { return document.fonts.load(xFont(st, 20)).catch(() => {}); } catch (e) { return Promise.resolve(); } }
const itemBox = st => st.pts ? geo(st).box : st.t === 'x' ? [st.x, st.y, st.x + st.w, st.y + Math.max(1, (st.lines || []).length) * xRow(st)] : [st.x, st.y, st.x + st.w, st.y + st.h];
// Seiten, die kein A4 sind (Folien), werden auf Bildschirmbreite eingepasst – Strichstärke und Raster skalieren mit.
function unit(pg) {
  const a = Math.min(pg.w, pg.h), b = Math.max(pg.w, pg.h);
  return (Math.abs(a - A4.w) < 3 && Math.abs(b - A4.h) < 3) ? 1 : pg.w / A4.w;
}
function tplGeom(pg) {
  // Ein gemeinsames 5-mm-Raster, das in der Ecke oben links beginnt: Karos, Punkte (auf den Kreuzungen)
  // und Linien (jede zweite Rasterzeile) liegen deckungsgleich – beim Wechsel der Vorlage verschiebt sich nichts.
  const u = unit(pg), w = pg.w, hh = pg.h, lines = [], dots = [], sp = 5 * MM * u;
  if (pg.tpl === 'grid') {
    for (let x = sp; x < w - 0.01; x += sp) lines.push([x, 0, x, hh]);
    for (let y = sp; y < hh - 0.01; y += sp) lines.push([0, y, w, y]);
  } else if (pg.tpl === 'lined') {
    for (let y = 4 * sp; y < hh - sp; y += 2 * sp) lines.push([0, y, w, y]);
  } else if (pg.tpl === 'dots') {
    for (let y = sp; y < hh - 0.01; y += sp) for (let x = sp; x < w - 0.01; x += sp) dots.push([x, y]);
  }
  const margin = pg.ml > 0 && pg.ml * sp < w ? [pg.ml * sp, 0, pg.ml * sp, hh] : null;
  return { lines, dots, u, margin };
}
const TPL_LINE = '#c6d2e6', TPL_DOT = '#a3adbf';
// Überschrift wie \maketitle: Titel zentriert in Computer Modern oben auf der ersten Seite, darunter das Anlagedatum.
// Sie gehört zur Vorlage (nicht radierbar, nicht auswählbar) und erscheint nur auf einer leeren ersten Seite.
function headOf(nb, i) {
  if (!nb || !nb.head || i !== 0 || !nb.pages[0] || nb.pages[0].k !== 'b') return null;
  return { title: nb.name, date: nb.headDate ? new Date(nb.created || nb.modified).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : null };
}
const HEAD_FONT = '"CMU Serif", serif';
let measCtx = null;
// Zeilen mit Schriftgröße und Grundlinie: Titel auf Rasterzeile 3 (bei Umbruch auch 5), Datum zwei Zeilen darunter.
function headLayout(pg, head) {
  const u = unit(pg), sp = 5 * MM * u, maxW = pg.w - 6 * sp;
  if (!measCtx) measCtx = el('canvas').getContext('2d');
  const mw = (t, sz) => { measCtx.font = sz + 'px ' + HEAD_FONT; return measCtx.measureText(t).width; };
  let size = 17 * u, lines = [head.title];
  if (mw(head.title, size) > maxW) {
    const words = head.title.split(' '); let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), m = Math.max(mw(a, size), mw(b, size));
      if (!best || m < best.m) best = { m, l: [a, b] };
    }
    if (best) lines = best.l;
    const widest = Math.max(...lines.map(t => mw(t, size)));
    if (widest > maxW) size *= maxW / widest;
  }
  const out = lines.map((t, i) => ({ t, size, y: (3 + 2 * i) * sp }));
  if (head.date) out.push({ t: head.date, size: 11 * u, y: (3 + 2 * lines.length) * sp });
  return out;
}
const paperOf = pg => (pg.k === 'b' && pg.bg) || '#ffffff';
function drawTemplate(ctx, pg, sc, head) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = paperOf(pg); ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const g = tplGeom(pg);
  ctx.setTransform(sc, 0, 0, sc, 0, 0);
  if (g.margin) {
    ctx.strokeStyle = pg.mlc || MARGIN_COLORS[0]; ctx.lineWidth = Math.max(0.9 * g.u, 1.2 / sc);
    ctx.beginPath(); ctx.moveTo(g.margin[0], g.margin[1]); ctx.lineTo(g.margin[2], g.margin[3]); ctx.stroke();
  }
  if (g.lines.length) {
    ctx.strokeStyle = TPL_LINE; ctx.lineWidth = Math.max(0.5 * g.u, 1 / sc);
    ctx.beginPath();
    for (const l of g.lines) { ctx.moveTo(l[0], l[1]); ctx.lineTo(l[2], l[3]); }
    ctx.stroke();
  }
  if (g.dots.length) {
    ctx.fillStyle = TPL_DOT; const r = Math.max(0.6 * g.u, 0.8 / sc);
    ctx.beginPath();
    for (const d of g.dots) { ctx.moveTo(d[0] + r, d[1]); ctx.arc(d[0], d[1], r, 0, 6.2832); }
    ctx.fill();
  }
  if (head) {
    ctx.fillStyle = '#000000'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (const l of headLayout(pg, head)) { ctx.font = l.size + 'px ' + HEAD_FONT; ctx.fillText(l.t, pg.w / 2, l.y); }
    ctx.textAlign = 'start';
  }
}

// ───────────────────────── Seitenansicht ─────────────────────────
const scroller = $('#scroller'), pagesEl = $('#pages'), bar = $('#bar');
let views = [], zoom = 1, baseW = 800, io = null, curIdx = 0;
let pindBtn = null, undoBtn = null, redoBtn = null;

function computeBase() { baseW = clamp(scroller.clientWidth - 28, 200, 1500); }
function applyZoom() { pagesEl.style.setProperty('--pw', Math.round(baseW * zoom) + 'px'); if (textEd) layoutText(); }
function pageLabel(pg, i) {
  return [el('b', null, String(i + 1)), pg.cf ? pg.cf : pg.k === 'p' ? pg.sn + ' · Seite ' + (pg.n + 1) + ' von ' + pg.sc : TPL[pg.tpl] || ''];
}
function currentAnchor() {
  const v = views[curIdx]; if (!v) return null;
  const r = v.el.getBoundingClientRect(), s = scroller.getBoundingClientRect();
  return { id: v.pg.id, frac: (s.top - r.top) / (r.height || 1) };
}
function restoreAnchor(a) {
  if (!a) return;
  const v = views.find(x => x.pg.id === a.id); if (!v) return;
  const r = v.el.getBoundingClientRect(), s = scroller.getBoundingClientRect();
  scroller.scrollTop += r.top + a.frac * r.height - s.top;
}
function buildPages(anchor) {
  if (anchor === undefined) anchor = currentAnchor();
  commitText(); clearSel();
  if (io) io.disconnect();
  for (const v of views) releaseView(v);
  pagesEl.textContent = '';
  views = [];
  io = new IntersectionObserver(onIO, { root: scroller, rootMargin: '120% 0px 120% 0px' });
  const frag = document.createDocumentFragment();
  NB.pages.forEach((pg, i) => {
    const head = el('div', { class: 'phead' }, el('span', { class: 'plabel' }, pageLabel(pg, i)),
      el('button', { class: 'ib sm', 'aria-label': 'Seitenmenü', onclick: e => pageMenu(e.currentTarget, i) }, icon('more')));
    const pe = el('div', { class: 'page', 'data-i': i, style: { aspectRatio: pg.w + ' / ' + pg.h } });
    const foot = el('div', { class: 'pfoot' }, i < NB.pages.length - 1
      ? el('button', { class: 'addbtn', 'aria-label': 'Hier einfügen', onclick: e => insertMenu(e.currentTarget, i + 1) }, icon('plus'), 'einfügen') : null);
    frag.append(head, pe, foot);
    views.push({ pg, i, el: pe, bg: null, ink: null, near: false, token: 0, task: null, bgW: 0, inkRaf: 0 });
    io.observe(pe);
  });
  frag.append(el('div', { class: 'endbar' },
    el('button', { class: 'btn', onclick: () => doOp(insertOp(NB.pages.length, [newBlank(NB.tpl, NB.pages[NB.pages.length - 1])]), NB.pages.length) }, icon('plus'), 'Neue Seite'),
    el('button', { class: 'btn', onclick: () => pickPdf(NB.pages.length) }, icon('pdf'), 'PDF anfügen')));
  pagesEl.append(frag);
  restoreAnchor(anchor);
  updateCurrent(true);
}
function onIO(entries) {
  for (const e of entries) {
    const v = views[+e.target.dataset.i]; if (!v || v.el !== e.target) continue;
    v.near = e.isIntersecting;
    if (v.near) renderView(v); else releaseView(v);
  }
  updateCurrent();
}
function pxSize(v) {
  const cw = v.el.clientWidth || 1, dpr = Math.min(window.devicePixelRatio || 1, 3);
  let w = cw * dpr, hh = w * v.pg.h / v.pg.w;
  const k = Math.min(1, 4096 / w, 4096 / hh, Math.sqrt(12e6 / (w * hh)));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(hh * k)) };
}
function drawInk(v) {
  if (!v.ink) return;
  const ctx = v.ink.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, v.ink.width, v.ink.height);
  const sc = v.ink.width / v.pg.w; ctx.setTransform(sc, 0, 0, sc, 0, 0);
  const again = () => scheduleInk(v);
  for (const st of strokesOf(v.pg.id)) if (!selHidden.has(st)) paintStroke(ctx, st, again);
}
function scheduleInk(v) { if (!v.inkRaf) v.inkRaf = requestAnimationFrame(() => { v.inkRaf = 0; drawInk(v); }); }
async function renderView(v, force) {
  if (!v.near) return;
  if (!v.bg) { v.bg = el('canvas'); v.ink = el('canvas'); v.el.append(v.bg, v.ink); v.bgW = 0; }
  const { w, h } = pxSize(v);
  if (v.ink.width !== w || v.ink.height !== h) { v.ink.width = w; v.ink.height = h; }
  drawInk(v);
  if (!force && v.bgW === w) return;
  const tok = ++v.token, pg = v.pg;
  if (v.task) { try { v.task.cancel(); } catch (e) { /* egal */ } v.task = null; }
  if (pg.k === 'b') { v.bg.width = w; v.bg.height = h; drawTemplate(v.bg.getContext('2d'), pg, w / pg.w, headOf(NB, v.i)); v.bgW = w; return; }
  try {
    const doc = await getDoc(pg.src); if (tok !== v.token) return;
    const page = await doc.getPage(pg.n + 1); if (tok !== v.token) return;
    const off = el('canvas'); off.width = w; off.height = h;
    const task = page.render({ canvasContext: off.getContext('2d', { alpha: false }), viewport: page.getViewport({ scale: w / pg.w }) });
    v.task = task;
    await task.promise;
    if (tok !== v.token || !v.bg) return;
    v.bg.width = w; v.bg.height = h; v.bg.getContext('2d').drawImage(off, 0, 0);
    off.width = 0; v.bgW = w; v.task = null;
  } catch (e) {
    if (e && e.name === 'RenderingCancelledException') return;
    if (tok !== v.token || !v.bg) return;
    v.bg.width = w; v.bg.height = h;
    const c = v.bg.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#a3241c'; c.font = Math.round(w / 40) + 'px serif'; c.fillText('PDF-Seite konnte nicht dargestellt werden', w / 20, h / 10);
    v.bgW = w;
  }
}
function releaseView(v) {
  v.token++;
  if (v.task) { try { v.task.cancel(); } catch (e) { /* egal */ } v.task = null; }
  if (liveV === v) { liveCv.remove(); liveV = null; }
  if (v.bg) { v.bg.width = 0; v.ink.width = 0; v.bg.remove(); v.ink.remove(); v.bg = v.ink = null; v.bgW = 0; }
}
let rerT = 0;
function rerenderSoon(ms) { clearTimeout(rerT); rerT = setTimeout(() => { for (const v of views) if (v.near) renderView(v); }, ms || 140); }
function redrawPage(id) { const v = views.find(x => x.pg.id === id); if (v) drawInk(v); }
function updateCurrent(force) {
  if (!NB || !views.length) return;
  const s = scroller.getBoundingClientRect(), mid = s.top + s.height * 0.4;
  let best = clamp(curIdx, 0, views.length - 1), bd = Infinity, any = false;
  for (const v of views) {
    if (!v.near) continue; any = true;
    const r = v.el.getBoundingClientRect();
    const d = mid < r.top ? r.top - mid : mid > r.bottom ? mid - r.bottom : 0;
    if (d < bd) { bd = d; best = v.i; }
  }
  if (!any && !force) return;
  if (best !== curIdx || force) {
    curIdx = best;
    if (pindBtn) pindBtn.textContent = 'S. ' + (curIdx + 1) + '/' + NB.pages.length;
    if (NB.pos !== curIdx) { NB.pos = curIdx; touchNb(true); }
  }
}
let scrRaf = 0;
scroller.addEventListener('scroll', () => { if (!scrRaf) scrRaf = requestAnimationFrame(() => { scrRaf = 0; updateCurrent(); }); }, { passive: true });
window.addEventListener('resize', () => {
  if (!NB) return;
  const a = currentAnchor(); computeBase(); applyZoom(); restoreAnchor(a); rerenderSoon(200);
  if (textEd) setTimeout(() => { if (textEd) textEd.ta.scrollIntoView({ block: 'center' }); }, 260);   // Schreibstelle über der Tastatur halten
});
function scrollToPage(i) {
  const v = views[clamp(i, 0, views.length - 1)]; if (!v) return;
  scroller.scrollTop += v.el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 36;
  updateCurrent();
}

// ───────────────────────── Stift, Radierer, Finger ─────────────────────────
let stroke = null;
let liveCv = el('canvas'), liveV = null, liveRaf = 0, liveBox = null;
const eraserEl = $('#eraser');
const touches = new Map();
let pan = null, pinch = null, momRaf = 0;

function ensureLive(v) {
  if (liveV !== v || liveCv.width !== v.ink.width || liveCv.height !== v.ink.height) { liveCv.width = v.ink.width; liveCv.height = v.ink.height; liveBox = null; }
  if (liveCv.parentNode !== v.el) v.el.append(liveCv);
  liveV = v;
}
function clearLive() {
  if (!liveBox) return;
  const ctx = liveCv.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(liveBox[0], liveBox[1], liveBox[2], liveBox[3]); liveBox = null;
}
function drawLive() {
  liveRaf = 0;
  const s = stroke; if (!s || !s.st || !s.pts.length) return;
  clearLive();
  const ctx = liveCv.getContext('2d'), sc = liveCv.width / s.v.pg.w;
  const o = PF.getStroke(s.pts, pfOpts(s.st, !!s.line));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of o) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  liveBox = [Math.floor(x0 * sc) - 4, Math.floor(y0 * sc) - 4, Math.ceil((x1 - x0) * sc) + 8, Math.ceil((y1 - y0) * sc) + 8];
  ctx.setTransform(sc, 0, 0, sc, 0, 0);
  inkStyle(ctx, s.st); ctx.fill(outlinePath(o)); ctx.globalAlpha = 1;
}
const scheduleLive = () => { if (!liveRaf) liveRaf = requestAnimationFrame(drawLive); };
const samplesOf = e => { const c = e.getCoalescedEvents ? e.getCoalescedEvents() : null; return c && c.length ? c : [e]; };

// Seitentaste des S Pen: gehalten = radieren, Doppelklick und dann gehalten = auswählen.
// Die Android-Hülle meldet den Tastenzustand selbst (window.Android.penButton), weil der WebView
// Stiftereignisse mit gedrückter Taste sonst als Mausereignisse zur Textauswahl umdeutet.
const pbtn = { down: false, at: 0, dbl: false };
function feedBtn(p, t) { if (p && !pbtn.down) { pbtn.dbl = t - pbtn.at < 550; pbtn.at = t; } pbtn.down = p; }
const penBtn = e => e.pointerType === 'pen' && !!((e.buttons & 2) || (e.buttons & 32) || e.button === 2 || e.button === 5);
document.addEventListener('pointermove', e => { if (e.pointerType === 'pen' && !stroke) feedBtn(penBtn(e), e.timeStamp); }, { passive: true, capture: true });
function penMode(e) {
  let m = 0;
  if (e && e.pointerType === 'pen') { feedBtn(penBtn(e), e.timeStamp); if (pbtn.down) m = pbtn.dbl ? 2 : 1; }
  if (NATIVE && NATIVE.penButton && (!e || e.pointerType !== 'touch')) { try { m = Math.max(m, NATIVE.penButton() | 0); } catch (err) { /* egal */ } }
  return m;
}
// Schreibgeräusch: gefiltertes Rauschen, Lautstärke und Klangfarbe folgen der Schreibgeschwindigkeit.
const SND = (() => {
  let ac = null, gain, filt, last = 0, lx = 0, ly = 0, idle = 0;
  function init() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC();
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.7 * b + 0.3 * w; d[i] = w * 0.55 + b * 0.9; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    filt = ac.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 1800; filt.Q.value = 0.6;
    gain = ac.createGain(); gain.gain.value = 0;
    src.connect(filt); filt.connect(gain); gain.connect(ac.destination); src.start();
  }
  const quiet = () => { if (ac) gain.gain.setTargetAtTime(0, ac.currentTime, 0.035); };
  return {
    start(x, y) { try { init(); if (!ac) return; if (ac.state === 'suspended') ac.resume(); lx = x; ly = y; last = performance.now(); } catch (e) { /* kein Ton */ } },
    move(x, y, p) {
      if (!ac) return;
      const t = performance.now(), dt = t - last; if (dt < 4) return;
      const lvl = Math.min(1, Math.hypot(x - lx, y - ly) / dt / 1.4);
      lx = x; ly = y; last = t;
      gain.gain.setTargetAtTime((S.soundVol == null ? 0.5 : S.soundVol) * 0.6 * Math.pow(lvl, 0.75) * (0.55 + 0.45 * p), ac.currentTime, 0.03);
      filt.frequency.setTargetAtTime(1100 + 3000 * lvl, ac.currentTime, 0.05);
      clearTimeout(idle); idle = setTimeout(quiet, 70);
    },
    stop() { clearTimeout(idle); quiet(); },
  };
})();

function beginStroke(e) {
  const pe = e.target.closest('.page'); if (!pe) { clearSel(); return; }
  const v = views[+pe.dataset.i]; if (!v) return;
  if (!v.ink) { v.near = true; renderView(v); }
  e.preventDefault();
  try { scroller.setPointerCapture(e.pointerId); } catch (err) { /* egal */ }
  const rect = pe.getBoundingClientRect();
  let tool = T.tool;
  const pm = S.penButton ? penMode(e) : 0;
  if (pm) tool = pm === 2 ? 'select' : 'eraser';
  stroke = { id: e.pointerId, type: e.pointerType, v, rect, k: v.pg.w / rect.width, tool, pts: [], erased: [], st: null, line: false, anchor: null, holdT: 0, x0: e.clientX, y0: e.clientY };
  if (sel) {                                           // bestehende Auswahl: anfassen oder aufheben
    const h = sel.v === v ? selHit(e, rect) : null;
    if (h) { stroke.tool = 'select'; startManip(h, e); return; }
    clearSel();
    if (tool !== 'select') { stroke.tool = 'none'; return; }
  }
  if (tool === 'select') { stroke.mode = 'region'; stroke.shape = S.selShape; stroke.pts = [pagePt(stroke, e)]; ensureLive(v); return; }
  if (tool === 'text') return;                       // erst beim Loslassen: Textfeld setzen oder vorhandenes bearbeiten
  if (tool === 'eraser') { eraserEl.style.width = eraserEl.style.height = T.eraserSize + 'px'; eraserEl.hidden = false; eraseAt(e); return; }
  const u = unit(v.pg), hl = tool === 'hl';
  if (tool === 'pc') stroke.st = { t: 'b', c: T.pcColor, s: T.pcSize * u, th: T.pcThin, sm: S.streamline, o: T.pcOp, g: T.pcGrain, gs: T.pcGs * u, pts: null };
  else stroke.st = { t: hl ? 'h' : 'p', c: hl ? T.hlColor : T.penColor, s: (hl ? T.hlSize : T.penSize) * u, th: S.thinning, sm: hl ? 0.2 : S.streamline, pts: null };
  stroke.snd = S.sound === 'all' || (S.sound === 'pc' && tool === 'pc');
  if (stroke.snd) SND.start(e.clientX, e.clientY);
  ensureLive(v);
  addSamples(e); scheduleLive();
}
function addSamples(e) {
  const s = stroke;
  if (s.snd) SND.move(e.clientX, e.clientY, s.type === 'pen' ? e.pressure || 0.5 : 0.6);
  for (const ev of samplesOf(e)) {
    const x = (ev.clientX - s.rect.left) * s.k, y = (ev.clientY - s.rect.top) * s.k;
    let p = 0.5;
    if (s.type === 'pen') p = Math.pow(clamp(ev.pressure || 0, 0.02, 1), gamma());
    if (s.line) { s.pts[1] = [x, y, s.pts[0][2]]; continue; }
    const n = s.pts.length;
    if (n) { const q = s.pts[n - 1]; if (Math.hypot(x - q[0], y - q[1]) < 0.25 * s.k) { if (p > q[2]) q[2] = p; continue; } }
    s.pts.push([x, y, p]);
  }
  if (S.holdLine && !s.line && s.pts.length) {
    const lp = s.pts[s.pts.length - 1];
    if (!s.anchor || Math.hypot(lp[0] - s.anchor[0], lp[1] - s.anchor[1]) > 3 * s.k) {
      s.anchor = lp; clearTimeout(s.holdT); s.holdT = setTimeout(() => toLine(s), 600);
    }
  }
}
// Stift am Ende einer annähernd geraden Linie ruhig halten → wird zur exakten Geraden.
function toLine(s) {
  if (stroke !== s || s.line || s.pts.length < 3) return;
  const a = s.pts[0], b = s.pts[s.pts.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 40 * s.k) return;
  let dev = 0, ps = 0;
  for (const p of s.pts) { dev = Math.max(dev, Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len); ps += p[2]; }
  if (dev > 0.07 * len) return;
  const pr = ps / s.pts.length;
  s.pts = [[a[0], a[1], pr], [b[0], b[1], pr]]; s.line = true; scheduleLive();
}
function hitStroke(st, x, y, r) {
  if (!st.pts) return false;
  const g = geo(st); if (x < g.box[0] - r || x > g.box[2] + r || y < g.box[1] - r || y > g.box[3] + r) return false;
  const a = st.pts, rr = r + st.s / 2;
  if (a.length === 3) return Math.hypot(x - a[0], y - a[1]) <= rr;
  for (let i = 3; i < a.length; i += 3) {
    const x1 = a[i - 3], y1 = a[i - 2], dx = a[i] - x1, dy = a[i + 1] - y1, l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - x1) * dx + (y - y1) * dy) / l2, 0, 1) : 0;
    if (Math.hypot(x - x1 - t * dx, y - y1 - t * dy) <= rr) return true;
  }
  return false;
}
function eraseAt(e) {
  const s = stroke, list = strokesOf(s.v.pg.id), r = T.eraserSize / 2 * s.k;
  let hit = false;
  for (const ev of samplesOf(e)) {
    const x = (ev.clientX - s.rect.left) * s.k, y = (ev.clientY - s.rect.top) * s.k;
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      let h = hitStroke(it, x, y, r);
      if (!h && S.eraseText && it.t === 'x') { const q = itemBox(it); h = x >= q[0] - r && x <= q[2] + r && y >= q[1] - r && y <= q[3] + r; }
      if (h) { s.erased.push({ i, st: it }); list.splice(i, 1); hit = true; }
    }
  }
  eraserEl.style.left = e.clientX + 'px'; eraserEl.style.top = e.clientY + 'px';
  if (hit) { touchPage(s.v.pg.id); scheduleInk(s.v); }
}
function finishStroke(discard) {
  const s = stroke; stroke = null; clearTimeout(s.holdT);
  const id = s.v.pg.id;
  if (s.snd) SND.stop();
  if (s.tool === 'none') return;
  if (s.tool === 'text') {
    if (!discard && Math.hypot((s.x1 == null ? s.x0 : s.x1) - s.x0, (s.y1 == null ? s.y0 : s.y1) - s.y0) < 10) textTap(s.v, (s.x0 - s.rect.left) * s.k, (s.y0 - s.rect.top) * s.k);
    return;
  }
  if (s.tool === 'select') { selEnd(s, discard); return; }
  if (s.tool === 'eraser') {
    eraserEl.hidden = true;
    if (s.erased.length) {
      const er = s.erased;
      pushUndo({
        undo() { const l = strokesOf(id); for (let k = er.length - 1; k >= 0; k--) l.splice(Math.min(er[k].i, l.length), 0, er[k].st); touchPage(id); redrawPage(id); },
        redo() { const l = strokesOf(id); for (const x of er) { const j = l.indexOf(x.st); if (j >= 0) l.splice(j, 1); } touchPage(id); redrawPage(id); },
      });
    }
    return;
  }
  if (liveRaf) { cancelAnimationFrame(liveRaf); liveRaf = 0; }
  clearLive();
  if (discard || !s.pts.length) return;
  const arr = new Float32Array(s.pts.length * 3);
  s.pts.forEach((p, i) => { arr[i * 3] = p[0]; arr[i * 3 + 1] = p[1]; arr[i * 3 + 2] = p[2]; });
  const st = s.st; st.pts = arr;
  strokesOf(id).push(st);
  if (s.v.ink) { const ctx = s.v.ink.getContext('2d'), sc = s.v.ink.width / s.v.pg.w; ctx.setTransform(sc, 0, 0, sc, 0, 0); paintStroke(ctx, st); }
  touchPage(id);
  pushUndo({
    undo() { const l = strokesOf(id), j = l.indexOf(st); if (j >= 0) l.splice(j, 1); touchPage(id); redrawPage(id); },
    redo() { strokesOf(id).push(st); touchPage(id); redrawPage(id); },
  });
}

function stopMomentum() { if (momRaf) { cancelAnimationFrame(momRaf); momRaf = 0; } }
function startMomentum(sm) {
  const now = performance.now(), rec = sm.filter(q => now - q.t < 110);
  if (rec.length < 2) return;
  const a = rec[0], b = rec[rec.length - 1], dt = b.t - a.t; if (dt < 8) return;
  let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
  if (Math.hypot(vx, vy) < 0.12) return;
  let last = now;
  const step = t => {
    const d = Math.min(40, t - last); last = t;
    scroller.scrollLeft -= vx * d; scroller.scrollTop -= vy * d;
    const f = Math.exp(-d / 330); vx *= f; vy *= f;
    momRaf = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(step) : 0;
  };
  momRaf = requestAnimationFrame(step);
}
function startPinch() {
  const [a, b] = [...touches.values()];
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  let best = null, bd = Infinity;
  for (const v of views) {
    if (!v.near) continue;
    const r = v.el.getBoundingClientRect();
    const d = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0;
    if (d < bd) { bd = d; best = { v, fx: (cx - r.left) / r.width, fy: clamp((cy - r.top) / r.height, 0, 1) }; }
  }
  pinch = { d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), z0: zoom, anc: best };
}
function updatePinch() {
  const [a, b] = [...touches.values()];
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  zoom = clamp(pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, 0.4, 4);
  applyZoom();
  const an = pinch.anc;
  if (an) {
    const r = an.v.el.getBoundingClientRect();
    scroller.scrollLeft += r.left + an.fx * r.width - cx;
    scroller.scrollTop += r.top + an.fy * r.height - cy;
  }
}
function touchDown(e) {
  stopMomentum();
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 1) pan = { x: e.clientX, y: e.clientY, sm: [{ t: performance.now(), x: e.clientX, y: e.clientY }], x0: e.clientX, y0: e.clientY, t0: performance.now(), far: 0, pe: e.target.closest('.page') };
  else if (touches.size === 2) { pan = null; startPinch(); }
}
function touchMove(e) {
  const t = touches.get(e.pointerId); if (!t) return;
  t.x = e.clientX; t.y = e.clientY;
  if (pinch && touches.size >= 2) updatePinch();
  else if (pan && touches.size === 1) {
    scroller.scrollLeft -= e.clientX - pan.x; scroller.scrollTop -= e.clientY - pan.y;
    pan.x = e.clientX; pan.y = e.clientY;
    if (pan.x0 != null) pan.far = Math.max(pan.far, Math.hypot(e.clientX - pan.x0, e.clientY - pan.y0));
    pan.sm.push({ t: performance.now(), x: e.clientX, y: e.clientY }); if (pan.sm.length > 24) pan.sm.shift();
  }
}
function touchUp(e) {
  if (!touches.delete(e.pointerId)) return;
  if (pinch) {
    if (touches.size < 2) {
      pinch = null; rerenderSoon(120);
      if (touches.size === 1) { const t = [...touches.values()][0]; pan = { x: t.x, y: t.y, sm: [] }; }
    }
  } else if (pan && touches.size === 0) {
    const p = pan; pan = null;
    // Fingertipp mit dem Textwerkzeug setzt ein Textfeld (Wischen verschiebt weiterhin).
    if (T.tool === 'text' && p.pe && p.far < 10 && performance.now() - p.t0 < 450 && performance.now() - textDoneAt > 350) {
      const v = views[+p.pe.dataset.i], r = p.pe.getBoundingClientRect();
      if (v) { const k = v.pg.w / r.width; textTap(v, (p.x0 - r.left) * k, (p.y0 - r.top) * k); return; }
    }
    startMomentum(p.sm);
  }
}
function onDown(e) {
  if (e.target.closest('button')) return;
  if (e.target.closest('.xbox')) return;                                 // Eingabefeld: der Browser kümmert sich
  if (textEd) { commitText(); if (e.pointerType !== 'touch') return; }   // Tipp daneben übernimmt den Text
  if (e.pointerType === 'touch') {
    if (stroke && stroke.type !== 'touch') return;                       // Handballen, während der Stift schreibt
    if (S.fingerDraw && !stroke && touches.size === 0 && e.target.closest('.page')) {
      stopMomentum(); touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); beginStroke(e); return;
    }
    if (stroke) finishStroke(true);                                      // zweiter Finger → Geste statt Strich
    touchDown(e); return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (stroke) return;
  touches.clear(); pan = null; if (pinch) { pinch = null; rerenderSoon(120); }
  stopMomentum();
  beginStroke(e);
}
function onMove(e) {
  if (stroke && e.pointerId === stroke.id) {
    if (stroke.type === 'touch') { const t = touches.get(e.pointerId); if (t) { t.x = e.clientX; t.y = e.clientY; } }
    if (stroke.tool === 'eraser') eraseAt(e); else if (stroke.tool === 'select') selMove(e); else if (stroke.tool === 'text') { stroke.x1 = e.clientX; stroke.y1 = e.clientY; } else if (stroke.tool !== 'none') { addSamples(e); scheduleLive(); }
    e.preventDefault(); return;
  }
  if (e.pointerType === 'touch') touchMove(e);
}
function onUp(e) {
  if (stroke && e.pointerId === stroke.id) { touches.delete(e.pointerId); finishStroke(false); return; }
  if (e.pointerType === 'touch') touchUp(e);
}
scroller.addEventListener('pointerdown', onDown);
scroller.addEventListener('pointermove', onMove);
scroller.addEventListener('pointerup', onUp);
scroller.addEventListener('pointercancel', onUp);
scroller.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });

// ───────────────────────── Auswahl: verschieben, skalieren, kopieren, PDF-Ausschnitt ─────────────────────────
let sel = null, selEl = null, selBar = null, CLIP = null;
const selHidden = new Set();          // Elemente, die gerade gezogen werden (liegen solange auf der Live-Ebene)
const pagePt = (s, e) => [(e.clientX - s.rect.left) * s.k, (e.clientY - s.rect.top) * s.k];
function unionBox(items) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const it of items) { const q = itemBox(it); b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); }
  return b;
}
function ptsBox(pts) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }
  return b;
}
function inPoly(x, y, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function pickItems(list, test) {
  const out = [];
  for (const st of list) {
    if (st.t === 'w') continue;
    if (!st.pts) { const q = itemBox(st); if (test((q[0] + q[2]) / 2, (q[1] + q[3]) / 2)) out.push(st); continue; }
    const a = st.pts; let n = 0;
    for (let i = 0; i < a.length; i += 3) if (test(a[i], a[i + 1])) n++;
    if (n >= a.length / 3 * 0.6) out.push(st);
  }
  return out;
}
const snap = st => st.pts ? { pts: new Float32Array(st.pts), s: st.s, gs: st.gs } : { x: st.x, y: st.y, w: st.w, h: st.h, p: st.p ? st.p.slice() : null };
function restore(items, snaps) {
  items.forEach((st, i) => {
    const q = snaps[i];
    if (st.pts) { st.pts = new Float32Array(q.pts); st.s = q.s; if (q.gs != null) st.gs = q.gs; GEO.delete(st); }
    else { st.x = q.x; st.y = q.y; st.w = q.w; st.h = q.h; if (q.p) st.p = q.p.slice(); }
  });
}
// Skaliert um (ax, ay) mit Faktor f und verschiebt danach um (dx, dy).
function xform(items, f, ax, ay, dx, dy) {
  for (const st of items) {
    if (st.pts) {
      const a = st.pts;
      for (let i = 0; i < a.length; i += 3) { a[i] = ax + (a[i] - ax) * f + dx; a[i + 1] = ay + (a[i + 1] - ay) * f + dy; }
      st.s *= f; if (st.gs) st.gs *= f; GEO.delete(st);
    } else if (st.t === 'x') {                       // Text: nur versetzen, dann wieder ins Raster
      st.x = Math.round((ax + (st.x - ax) * f + dx) / st.sp) * st.sp; st.y = Math.round((ay + (st.y - ay) * f + dy) / st.sp) * st.sp;
    } else {
      st.x = ax + (st.x - ax) * f + dx; st.y = ay + (st.y - ay) * f + dy; st.w *= f; st.h *= f;
      if (st.p) for (let i = 0; i < st.p.length; i += 2) { st.p[i] = ax + (st.p[i] - ax) * f + dx; st.p[i + 1] = ay + (st.p[i + 1] - ay) * f + dy; }
    }
  }
}
const scaleBox = (b, f, ax, ay) => { const x0 = ax + (b[0] - ax) * f, x1 = ax + (b[2] - ax) * f, y0 = ay + (b[1] - ay) * f, y1 = ay + (b[3] - ay) * f; return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]; };
function placeSel(b) {
  const pg = sel.v.pg;
  Object.assign(selEl.style, { left: b[0] / pg.w * 100 + '%', top: b[1] / pg.h * 100 + '%', width: (b[2] - b[0]) / pg.w * 100 + '%', height: (b[3] - b[1]) / pg.h * 100 + '%' });
}
function clearSel() {
  if (!sel) return;
  sel = null; selEl.remove(); selEl = null;
  if (selBar) { selBar.remove(); selBar = null; }
}
function setSel(v, items, rbox, poly) {
  clearSel();
  const region = rbox && v.pg.k === 'p' && rbox[2] - rbox[0] > 4 && rbox[3] - rbox[1] > 4;
  if (!items.length && !region) return;
  sel = { v, items, box: items.length ? unionBox(items) : rbox.slice(), rbox: region ? rbox : null, poly: region ? poly || null : null };
  selEl = el('div', { class: 'selbox' + (items.length ? '' : ' region') }, el('i', { class: 'nw' }), el('i', { class: 'ne' }), el('i', { class: 'sw' }), el('i', { class: 'se' }));
  v.el.append(selEl); placeSel(sel.box); buildSelBar();
}
function selHit(e, rect) {
  if (!sel.items.length) return null;
  const k = sel.v.pg.w / rect.width, x = (e.clientX - rect.left) * k, y = (e.clientY - rect.top) * k, b = sel.box, r = 18 * k;
  for (const c of [[b[0], b[1], b[2], b[3]], [b[2], b[1], b[0], b[3]], [b[0], b[3], b[2], b[1]], [b[2], b[3], b[0], b[1]]])
    if (Math.hypot(x - c[0], y - c[1]) <= r) return { mode: 'scale', ax: c[2], ay: c[3], d0: Math.max(1, Math.hypot(c[0] - c[2], c[1] - c[3])) };
  if (x >= b[0] - r / 2 && x <= b[2] + r / 2 && y >= b[1] - r / 2 && y <= b[3] + r / 2) return { mode: 'move', ax: 0, ay: 0 };
  return null;
}
function wipeLive() {
  const ctx = liveCv.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, liveCv.width, liveCv.height);
  liveCv.style.transform = ''; liveBox = null;
}
function startManip(h, e) {
  const s = stroke, v = s.v;
  s.mode = h.mode; s.h = h; s.p0 = pagePt(s, e); s.f = 1; s.dx = 0; s.dy = 0;
  for (const it of sel.items) selHidden.add(it);
  drawInk(v); ensureLive(v); wipeLive();
  const ctx = liveCv.getContext('2d'), sc = liveCv.width / v.pg.w;
  ctx.setTransform(sc, 0, 0, sc, 0, 0);
  for (const it of sel.items) paintStroke(ctx, it);
  liveCv.style.transformOrigin = '0 0';
}
function drawRegion() {
  liveRaf = 0;
  const s = stroke; if (!s || s.mode !== 'region' || s.pts.length < 2) return;
  const ctx = liveCv.getContext('2d'), sc = liveCv.width / s.v.pg.w;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, liveCv.width, liveCv.height); liveBox = null;
  ctx.setTransform(sc, 0, 0, sc, 0, 0);
  ctx.beginPath();
  if (s.shape === 'rect') { const a = s.pts[0], b = s.pts[s.pts.length - 1]; ctx.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
  else { s.pts.forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); }
  const ac = (window.Theme && window.Theme.accentPage) || '#1f3f8f';
  ctx.fillStyle = ac; ctx.globalAlpha = 0.08; ctx.fill(); ctx.globalAlpha = 1;
  ctx.lineWidth = 1.4 * s.k; ctx.setLineDash([6 * s.k, 4 * s.k]); ctx.strokeStyle = ac; ctx.stroke(); ctx.setLineDash([]);
}
function selMove(e) {
  const s = stroke, p = pagePt(s, e);
  if (s.mode === 'region') {
    if (s.shape === 'rect') s.pts[1] = p;
    else { const q = s.pts[s.pts.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.5 * s.k) s.pts.push(p); }
    if (!liveRaf) liveRaf = requestAnimationFrame(drawRegion);
    return;
  }
  const c = 1 / s.k, h = s.h;
  if (s.mode === 'move') {
    s.dx = p[0] - s.p0[0]; s.dy = p[1] - s.p0[1];
    liveCv.style.transform = 'translate(' + s.dx * c + 'px,' + s.dy * c + 'px)';
    const b = sel.box; placeSel([b[0] + s.dx, b[1] + s.dy, b[2] + s.dx, b[3] + s.dy]);
  } else {
    s.f = clamp(Math.hypot(p[0] - h.ax, p[1] - h.ay) / h.d0, 0.08, 15);
    liveCv.style.transform = 'translate(' + h.ax * c + 'px,' + h.ay * c + 'px) scale(' + s.f + ') translate(' + -h.ax * c + 'px,' + -h.ay * c + 'px)';
    placeSel(scaleBox(sel.box, s.f, h.ax, h.ay));
  }
}
function selEnd(s, discard) {
  if (liveRaf) { cancelAnimationFrame(liveRaf); liveRaf = 0; }
  const v = s.v, id = v.pg.id;
  if (s.mode === 'region') {
    wipeLive(); if (discard) return;
    const list = strokesOf(id), a = s.pts[0], rb = ptsBox(s.pts);
    if (s.pts.length < 2 || Math.hypot(rb[2] - rb[0], rb[3] - rb[1]) < 8 * s.k) {      // nur getippt
      let hit = null;
      for (let i = list.length - 1; i >= 0 && !hit; i--) {
        const st = list[i]; if (st.t === 'w') continue;
        const q = st.pts ? null : itemBox(st);
        if (st.pts ? hitStroke(st, a[0], a[1], 7 * s.k) : (a[0] >= q[0] && a[0] <= q[2] && a[1] >= q[1] && a[1] <= q[3])) hit = st;
      }
      if (hit) setSel(v, [hit]); else if (CLIP) pasteMenu(v, a, s.x0, s.y0);
      return;
    }
    const poly = s.shape === 'rect' ? null : s.pts;
    const inBox = (x, y) => x >= rb[0] && x <= rb[2] && y >= rb[1] && y <= rb[3];
    setSel(v, pickItems(list, poly ? (x, y) => inBox(x, y) && inPoly(x, y, poly) : inBox), rb, poly);
    return;
  }
  selHidden.clear();
  if (sel && !discard && (s.f !== 1 || s.dx || s.dy)) {
    const items = sel.items, before = items.map(snap);
    xform(items, s.f, s.h.ax, s.h.ay, s.dx, s.dy);
    const after = items.map(snap);
    touchPage(id);
    pushUndo({
      undo() { restore(items, before); touchPage(id); redrawPage(id); },
      redo() { restore(items, after); touchPage(id); redrawPage(id); },
    });
    sel.box = unionBox(items);
    if (sel.rbox) { sel.rbox = sel.poly = null; buildSelBar(); }
  }
  wipeLive(); drawInk(v);
  if (sel) placeSel(sel.box);
}
function addItemsOp(id, items) {
  return {
    redo() { strokesOf(id).push(...items); touchPage(id); redrawPage(id); },
    undo() { const l = strokesOf(id); for (const it of items) { const j = l.indexOf(it); if (j >= 0) l.splice(j, 1); } touchPage(id); redrawPage(id); },
  };
}
function delItemsOp(id, items) {
  let pos = [];
  return {
    redo() {
      const l = strokesOf(id); pos = [];
      for (const it of items) { const j = l.indexOf(it); if (j >= 0) pos.push([j, it]); }
      pos.sort((a, b) => b[0] - a[0]);
      for (const q of pos) l.splice(q[0], 1);
      touchPage(id); redrawPage(id);
    },
    undo() { const l = strokesOf(id); for (let k = pos.length - 1; k >= 0; k--) l.splice(Math.min(pos[k][0], l.length), 0, pos[k][1]); touchPage(id); redrawPage(id); },
  };
}
function selDelete() { if (!sel) return; const id = sel.v.pg.id, items = sel.items; clearSel(); doOp(delItemsOp(id, items)); }
function selCopy(quiet) {
  if (!sel) return;
  CLIP = { items: sel.items.map(cloneItem), box: sel.box.slice(), u: unit(sel.v.pg) };
  if (quiet !== true) toast('Kopiert. Zum Einfügen mit dem Auswahlwerkzeug auf die gewünschte Stelle tippen.');
}
function selCut() { selCopy(true); selDelete(); toast('Ausgeschnitten. Zum Einfügen mit dem Auswahlwerkzeug auf die gewünschte Stelle tippen.'); }
function selDuplicate() {
  if (!sel) return;
  const v = sel.v, items = sel.items.map(cloneItem), off = 14 * unit(v.pg);
  xform(items, 1, 0, 0, off, off);
  doOp(addItemsOp(v.pg.id, items)); setSel(v, items);
}
function pasteAt(v, x, y) {
  if (!CLIP || !v) return;
  const f = unit(v.pg) / CLIP.u, items = CLIP.items.map(cloneItem), b = CLIP.box, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  xform(items, f, cx, cy, x - cx, y - cy);
  const nb = unionBox(items);
  const fx = nb[2] - nb[0] <= v.pg.w ? clamp(0, -nb[0], v.pg.w - nb[2]) : 0, fy = nb[3] - nb[1] <= v.pg.h ? clamp(0, -nb[1], v.pg.h - nb[3]) : 0;
  if (fx || fy) xform(items, 1, 0, 0, fx, fy);
  doOp(addItemsOp(v.pg.id, items)); setSel(v, items);
}
function pasteMenu(v, pt, cx, cy) {
  let o;
  const anchor = { getBoundingClientRect: () => ({ left: cx, top: cy, width: 0, height: 0, bottom: cy }) };
  o = popover(anchor, el('div', { class: 'menu' }, el('button', { onclick: () => { o.close(); pasteAt(v, pt[0], pt[1]); } }, icon('paste'), 'Hier einfügen')));
}
function buildSelBar() {
  if (selBar) { selBar.remove(); selBar = null; }
  if (!sel) return;
  const b = (ic, label, fn, cls) => el('button', { class: 'btn ' + (cls || ''), onclick: () => fn() }, icon(ic), label);
  const kids = [];
  if (sel.items.length) kids.push(b('copy', 'Duplizieren', selDuplicate), b('paste', 'Kopieren', selCopy), b('cut', 'Ausschneiden', selCut), b('trash', 'Löschen', selDelete, 'danger'));
  if (sel.rbox) kids.push(b('pdf', 'PDF-Ausschnitt kopieren', () => cropPdf(false)), b('cut', 'PDF-Ausschnitt ausschneiden', () => cropPdf(true)));
  kids.push(el('button', { class: 'ib', 'aria-label': 'Auswahl aufheben', title: 'Auswahl aufheben', onclick: () => clearSel() }, icon('x')));
  selBar = el('div', { class: 'selbar' }, kids);
  $('#editor').append(selBar);
}
// Schneidet den gewählten Bereich aus der PDF-Seite als Bild aus; beim Ausschneiden deckt Weiß die Stelle ab.
async function cropPdf(cut) {
  const s = sel; if (!s || !s.rbox) return;
  const v = s.v, pg = v.pg;
  const x0 = clamp(s.rbox[0], 0, pg.w), y0 = clamp(s.rbox[1], 0, pg.h), x1 = clamp(s.rbox[2], 0, pg.w), y1 = clamp(s.rbox[3], 0, pg.h), w = x1 - x0, h = y1 - y0;
  if (w < 4 || h < 4) return;
  try {
    busy('Ausschnitt wird erstellt …'); await tick();
    const page = await (await getDoc(pg.src)).getPage(pg.n + 1);
    const sc = Math.min(4, 2200 / Math.max(w, h));
    const cv = el('canvas'); cv.width = Math.max(1, Math.round(w * sc)); cv.height = Math.max(1, Math.round(h * sc));
    const ctx = cv.getContext('2d');
    await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: sc, offsetX: -x0 * sc, offsetY: -y0 * sc }) }).promise;
    if (s.poly) {
      ctx.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc); ctx.globalCompositeOperation = 'destination-in';
      ctx.beginPath(); s.poly.forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.fill();
    }
    const d = s.poly ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.92); cv.width = 0;
    const img = { t: 'i', x: x0, y: y0, w, h, d };
    const items = cut ? [s.poly ? { t: 'w', x: x0, y: y0, w, h, c: '#ffffff', p: s.poly.flat() } : { t: 'w', x: x0, y: y0, w, h, c: '#ffffff' }, img] : [img];
    await new Promise(r => { const im = imgOf(img, r); if (im) r(); });
    busy(null);
    doOp(addItemsOp(pg.id, items)); setSel(v, [img]);
    toast(cut ? 'Ausschnitt herausgelöst – jetzt verschieben, skalieren oder ausschneiden und woanders einfügen.' : 'Ausschnitt kopiert – jetzt verschieben, skalieren oder auf eine andere Seite bringen.');
  } catch (e) { busy(null); toast('Ausschnitt fehlgeschlagen: ' + (e && e.message)); }
}

// ───────────────────────── Textwerkzeug: getippter Text im Raster ─────────────────────────
let textEd = null, textDoneAt = 0;
const textStyle = () => ({ f: T.txF, sz: T.txSz, c: T.txColor, b: !!T.txB, i: !!T.txI });
// Umbruch am Wortende auf die Breite des Felds; ein überlanges Wort wird hart geteilt.
function xWrap(st) {
  if (!measCtx) measCtx = el('canvas').getContext('2d');
  measCtx.font = xFont(st, xSize(st));
  const mw = t => measCtx.measureText(t).width, out = [];
  for (const para of st.text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (line && mw(t) > st.w) { out.push(line); line = word; } else line = t;
      while (line.length > 1 && mw(line) > st.w) { let n = line.length - 1; while (n > 1 && mw(line.slice(0, n)) > st.w) n--; out.push(line.slice(0, n)); line = line.slice(n); }
    }
    out.push(line);
  }
  return out;
}
function textTap(v, x, y) {
  const list = strokesOf(v.pg.id);
  for (let i = list.length - 1; i >= 0; i--) {
    const it = list[i]; if (it.t !== 'x') continue;
    const q = itemBox(it);
    if (x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]) { startText(v, x, y, it); return; }
  }
  startText(v, x, y, null);
}
function layoutText() {
  const e = textEd; if (!e) return;
  const st = e.st, k = e.v.el.clientWidth / e.v.pg.w, row = xRow(st), size = xSize(st);
  if (!measCtx) measCtx = el('canvas').getContext('2d');
  measCtx.font = xFont(st, size);
  const m = measCtx.measureText('Hg'), A = m.fontBoundingBoxAscent || size * 0.9, D = m.fontBoundingBoxDescent || size * 0.25;
  const shift = xBase * st.sp - ((row - (A + D)) / 2 + A);            // Grundlinie des Eingabefelds auf die des fertigen Textes legen
  Object.assign(e.box.style, { left: st.x * k + 'px', top: (st.y + shift) * k + 'px', width: st.w * k + 'px' });
  e.ta.style.font = xFont(st, size * k); e.ta.style.lineHeight = row * k + 'px'; e.ta.style.color = st.c;
  e.ta.style.height = 'auto'; e.ta.style.height = Math.max(e.ta.scrollHeight, row * k) + 'px';
}
function startText(v, x, y, item) {
  commitText(); clearSel();
  const pg = v.pg, sp = 5 * MM * unit(pg);
  let st;
  if (item) { st = cloneItem(item); Object.assign(T, { txF: st.f, txSz: st.sz, txColor: st.c, txB: !!st.b, txI: !!st.i }); saveT(); }
  else {
    const gx = clamp(Math.floor(x / sp + 0.3) * sp, 0, Math.max(0, pg.w - 4 * sp)), gy = clamp(Math.floor(y / sp) * sp, 0, Math.max(0, pg.h - T.txSz * sp));
    st = Object.assign({ t: 'x', x: gx, y: gy, w: Math.max(4, Math.floor((pg.w - gx) / sp + 0.01) - 1) * sp, text: '', sp, lines: [''] }, textStyle());
  }
  const ta = el('textarea', { class: 'xedit', spellcheck: 'false', rows: 1 });
  ta.value = st.text;
  const handle = el('div', { class: 'xhandle', title: 'Breite ändern' });
  const box = el('div', { class: 'xbox' }, ta, handle);
  v.el.append(box);
  textEd = { v, st, item, ta, box };
  if (item) { selHidden.add(item); drawInk(v); }
  ta.addEventListener('input', layoutText);
  handle.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation(); handle.setPointerCapture(e.pointerId);
    const mv = ev => { const r = v.el.getBoundingClientRect(), px = (ev.clientX - r.left) * pg.w / r.width; st.w = clamp(Math.round((px - st.x) / sp), 2, Math.max(2, Math.floor((pg.w - st.x) / sp + 0.01))) * sp; layoutText(); };
    const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); ta.focus(); };
    handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
  layoutText(); loadXFont(st).then(layoutText);
  ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) { /* egal */ }
}
function applyTextStyle() { if (!textEd) return; Object.assign(textEd.st, textStyle()); layoutText(); loadXFont(textEd.st).then(layoutText); }
const xSnap = it => ({ x: it.x, y: it.y, w: it.w, text: it.text, lines: it.lines.slice(), f: it.f, sz: it.sz, c: it.c, b: it.b, i: it.i });
// Übernimmt das Eingabefeld als Element der Seite; leerer Text wird verworfen bzw. löscht das Feld.
function commitText() {
  const e = textEd; if (!e) return false;
  textEd = null; textDoneAt = performance.now();
  const v = e.v, st = e.st, item = e.item, id = v.pg.id;
  st.text = e.ta.value.replace(/\s+$/, '');
  e.box.remove();
  if (item) selHidden.delete(item);
  if (!st.text.trim()) { if (item) doOp(delItemsOp(id, [item])); else drawInk(v); return true; }
  st.lines = xWrap(st);
  if (!item) { doOp(addItemsOp(id, [st])); return true; }
  const before = xSnap(item), after = xSnap(st);
  if (JSON.stringify(before) === JSON.stringify(after)) { drawInk(v); return true; }
  const put = q => { Object.assign(item, q, { lines: q.lines.slice() }); touchPage(id); redrawPage(id); };
  doOp({ redo() { put(after); }, undo() { put(before); } });
  return true;
}

// ───────────────────────── Rückgängig ─────────────────────────
function updUndo() { if (undoBtn) { undoBtn.disabled = !undoStack.length; redoBtn.disabled = !redoStack.length; } }
function pushUndo(op) { undoStack.push(op); if (undoStack.length > 300) undoStack.shift(); redoStack.length = 0; updUndo(); }
function undo() { commitText(); clearSel(); const op = undoStack.pop(); if (op) { op.undo(); redoStack.push(op); updUndo(); } }
function redo() { commitText(); clearSel(); const op = redoStack.pop(); if (op) { op.redo(); undoStack.push(op); updUndo(); } }
// Tastatur am PC: Strg+Z/Y, Strg+C/X/V und Entf für die Auswahl, Esc schließt; Buchstaben wählen das Werkzeug.
const KEYTOOLS = { p: 'pen', b: 'pc', m: 'hl', t: 'text', r: 'eraser', a: 'select' };
document.addEventListener('keydown', e => {
  const t = e.target;
  if (t && t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
  const k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (k === 'escape') { if (!closeTop()) clearSel(); return; }
  if (!NB || overlays.length) return;
  const has = sel && sel.items.length;
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
  else if (mod && k === 'c' && has) { e.preventDefault(); selCopy(); }
  else if (mod && k === 'x' && has) { e.preventDefault(); selCut(); }
  else if (mod && k === 'd' && has) { e.preventDefault(); selDuplicate(); }
  else if (mod && k === 'v' && CLIP) { e.preventDefault(); const v = views[curIdx]; if (v) { if (!v.ink) { v.near = true; renderView(v); } pasteAt(v, v.pg.w / 2, v.pg.h / 2); } }
  else if ((k === 'delete' || k === 'backspace') && has) { e.preventDefault(); selDelete(); }
  else if (!mod && !e.altKey && KEYTOOLS[k]) { e.preventDefault(); if (KEYTOOLS[k] !== 'select') clearSel(); setTool(KEYTOOLS[k]); }
});
scroller.addEventListener('wheel', e => {                     // Strg + Mausrad oder Zwei-Finger-Geste am Touchpad: zoomen
  if (!e.ctrlKey || !NB) return;
  e.preventDefault();
  const a = currentAnchor();
  zoom = clamp(zoom * Math.exp(-e.deltaY * 0.0025), 0.4, 4);
  applyZoom(); restoreAnchor(a); rerenderSoon(160);
}, { passive: false });
function doOp(op, scrollTo) { op.redo(); pushUndo(op); if (scrollTo != null) scrollToPage(scrollTo); }

// ───────────────────────── Seitenoperationen ─────────────────────────
// Fügt Text (z. B. eine Textdatei aus dem Fach-Repo) als getippten Text auf neuen Seiten hinter Seite „at“ ein.
async function insertTextPages(text, title, at) {
  if (!NB) return;
  const ref = NB.pages[Math.max(0, at - 1)] || NB.pages[0];
  const proto = newBlank(NB.tpl, ref), sp = 5 * MM * unit(proto);
  const st0 = { t: 'x', x: 2 * sp, y: 2 * sp, w: Math.floor((proto.w - 4 * sp) / sp) * sp, sp, f: 'mono', sz: 1, c: '#1a1a1a', b: false, i: false };
  try { await document.fonts.load(xFont(st0, 20)); } catch (e) { /* Ersatzschrift */ }
  const body = (title ? title + '\n\n' : '') + String(text).replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  const all = xWrap(Object.assign({}, st0, { text: body })), per = Math.max(4, Math.floor((proto.h - 4 * sp) / sp));
  const pgs = [];
  for (let k = 0; k < all.length && pgs.length < 40; k += per) {
    const pg = k ? newBlank(NB.tpl, ref) : proto, lines = all.slice(k, k + per);
    P.set(pg.id, [Object.assign({}, st0, { text: lines.join('\n'), lines })]);
    pgs.push(pg);
  }
  if (all.length > per * 40) toast('Der Text war sehr lang; eingefügt wurden die ersten 40 Seiten.');
  doOp(insertOp(at, pgs), at);
  toast(pgs.length + (pgs.length === 1 ? ' Seite' : ' Seiten') + ' mit Text eingefügt');
}
function newBlank(tpl, ref) {
  let w, hh;
  if (ref) { w = ref.w; hh = ref.h; } else if (NB && NB.fmt === 'a4l') { w = A4.h; hh = A4.w; } else { w = A4.w; hh = A4.h; }
  const pg = { id: uid(), k: 'b', tpl: tpl || 'grid', w, h: hh };
  if (NB) { if (NB.bg) pg.bg = NB.bg; if (NB.ml) pg.ml = NB.ml; if (NB.mlc) pg.mlc = NB.mlc; }
  return pg;
}
function reorderOp(i, j) {
  return {
    redo() { const p = NB.pages.splice(i, 1)[0]; NB.pages.splice(j, 0, p); structural(); },
    undo() { const p = NB.pages.splice(j, 1)[0]; NB.pages.splice(i, 0, p); structural(); },
  };
}
// Vorlage, Papierfarbe und Randlinie – für eine Seite oder für alle leeren Seiten (und künftige).
function pageSetup(i) {
  const pg = NB.pages[i], blank = pg.k === 'b';
  const d = blank ? { tpl: pg.tpl, bg: pg.bg || PAPERS[0], ml: pg.ml || 0, mlc: pg.mlc || MARGIN_COLORS[0] }
    : { tpl: NB.tpl, bg: NB.bg || PAPERS[0], ml: NB.ml || 0, mlc: NB.mlc || MARGIN_COLORS[0] };
  const set = (p, v) => { p.tpl = v.tpl; p.bg = v.bg; p.ml = v.ml; p.mlc = v.mlc; };
  const get = p => ({ tpl: p.tpl, bg: p.bg, ml: p.ml, mlc: p.mlc });
  const apply = all => {
    const targets = all ? NB.pages.filter(p => p.k === 'b') : [pg], old = targets.map(get), oldNb = get(NB), val = Object.assign({}, d);
    doOp({
      redo() { targets.forEach(p => set(p, val)); if (all) set(NB, val); structural(); },
      undo() { targets.forEach((p, k) => set(p, old[k])); if (all) set(NB, oldNb); structural(); },
    });
  };
  const body = el('div', null,
    el('div', { class: 'field' }, el('span', null, 'Vorlage'), tplRow(d.tpl, k => { d.tpl = k; })),
    el('div', { class: 'field' }, el('span', null, 'Papierfarbe'), colorGrid(PAPERS, d.bg, c => { d.bg = c; })),
    el('div', { class: 'lab' }, 'Randlinie links'),
    slider(0, 12, 1, d.ml, v => v ? v + ' Kästchen' : 'keine', v => { d.ml = v; }),
    el('div', { class: 'field' }, el('span', null, 'Farbe der Randlinie'), colorGrid(MARGIN_COLORS, d.mlc, c => { d.mlc = c; })),
    el('p', { class: 'note' }, 'Das Raster beginnt immer in der Ecke oben links; Karos, Punkte und Linien liegen deckungsgleich. „Alle Seiten“ gilt für alle leeren Seiten dieses ' + W.entryGen + ' und für neue Seiten – eingefügte PDF-Seiten bleiben unverändert.'));
  const btns = [{ label: 'Abbrechen' }, { label: 'Für alle Seiten', kind: blank ? '' : 'primary', run: () => apply(true) }];
  if (blank) btns.push({ label: 'Nur Seite ' + (i + 1), kind: 'primary', run: () => apply(false) });
  modal('Seite einrichten', body, btns);
}
function structural() { touchNb(); buildPages(); }
function insertOp(at, pgs) {
  return {
    redo() { NB.pages.splice(at, 0, ...pgs); for (const pg of pgs) if (P.has(pg.id) && P.get(pg.id).length) touchPage(pg.id); structural(); },
    undo() { NB.pages.splice(at, pgs.length); for (const pg of pgs) { deadPages.add(pg.id); dirtyPages.delete(pg.id); } structural(); },
  };
}
function removeOp(idxs) {
  idxs = idxs.slice().sort((a, b) => a - b);
  const rem = idxs.map(i => ({ i, pg: NB.pages[i] }));
  const filler = rem.length === NB.pages.length ? newBlank(NB.tpl) : null;
  return {
    redo() {
      for (let k = rem.length - 1; k >= 0; k--) { NB.pages.splice(rem[k].i, 1); deadPages.add(rem[k].pg.id); dirtyPages.delete(rem[k].pg.id); }
      if (filler) NB.pages.push(filler);
      structural();
    },
    undo() {
      if (filler) { NB.pages.length = 0; }
      for (const r of rem) { NB.pages.splice(r.i, 0, r.pg); if (strokesOf(r.pg.id).length) touchPage(r.pg.id); else deadPages.delete(r.pg.id); }
      structural();
    },
  };
}
function moveOp(i, j) {
  const sw = () => { const a = NB.pages[i]; NB.pages[i] = NB.pages[j]; NB.pages[j] = a; structural(); };
  return { redo: sw, undo: sw };
}
function insertMenu(anchor, at) {
  let o;
  const ref = NB.pages[at - 1] || NB.pages[at];
  const add = tpl => { o.close(); doOp(insertOp(at, [newBlank(tpl, ref)]), at); };
  const row = el('div', { class: 'tplrow' });
  for (const k in TPL) row.append(el('button', { class: 'tpl', onclick: () => add(k) }, el('i', { class: k }), TPL[k]));
  o = popover(anchor, [
    el('h4', null, at >= NB.pages.length ? 'Am Ende einfügen' : at === 0 ? 'Am Anfang einfügen' : 'Nach Seite ' + at + ' einfügen'),
    el('div', { class: 'lab' }, 'Leere Seite'), row,
    el('div', { style: { height: '10px' } }),
    el('button', { class: 'btn', style: { width: '100%', justifyContent: 'center' }, onclick: () => { o.close(); pickPdf(at); } }, icon('pdf'), 'PDF-Datei einfügen …'),
    HK.fromRepo && HK.fromRepo.ok() ? el('button', { class: 'btn', style: { width: '100%', justifyContent: 'center', marginTop: '8px' }, onclick: () => { o.close(); HK.fromRepo(at); } }, icon('pdf'), 'Aus Repo einfügen …') : null,
  ]);
}
function pageMenu(anchor, i) {
  const pg = NB.pages[i];
  let o;
  const item = (ic, label, fn, cls, dis) => el('button', { class: cls || '', disabled: dis, onclick: () => { o.close(); fn(); } }, icon(ic), label);
  const items = [
    item('plus', 'Seite davor einfügen …', () => insertMenu(views[i].el.previousSibling.lastChild, i)),
    item('copy', 'Seite duplizieren', () => {
      const cp = Object.assign({}, pg, { id: uid() });
      P.set(cp.id, strokesOf(pg.id).map(cloneItem));
      doOp(insertOp(i + 1, [cp]), i + 1);
    }),
    item('up', 'Nach oben schieben', () => doOp(moveOp(i, i - 1), i - 1), '', i === 0),
    item('down', 'Nach unten schieben', () => doOp(moveOp(i, i + 1), i + 1), '', i === NB.pages.length - 1),
    item('eraser', 'Notizen dieser Seite löschen', () => clearPage(pg.id), '', !strokesOf(pg.id).length),
  ];
  items.push(item('setup', 'Seite einrichten (Vorlage, Farbe, Rand) …', () => pageSetup(i)));
  items.push(item('trash', 'Seite löschen', () => doOp(removeOp([i])), 'danger'));
  if (pg.k === 'p') {
    const all = NB.pages.map((p, k) => p.src === pg.src ? k : -1).filter(k => k >= 0);
    if (all.length > 1) items.push(item('trash', 'Ganze PDF entfernen (' + all.length + ' Seiten)', async () => {
      if (await confirmBox('PDF entfernen', 'Alle ' + all.length + ' Seiten aus „' + pg.sn + '“ samt Notizen darauf entfernen?', 'Entfernen', true)) doOp(removeOp(all));
    }, 'danger'));
  }
  o = popover(anchor, el('div', { class: 'menu' }, items));
}
function clearPage(id) {
  let old = [];
  doOp({
    redo() { old = strokesOf(id).splice(0); touchPage(id); redrawPage(id); },
    undo() { strokesOf(id).push(...old); touchPage(id); redrawPage(id); },
  });
}

// ───────────────────────── PDF einfügen ─────────────────────────
let pickAt = 0, pickNew = false, pickPath = [];
const pickPdfEl = $('#pickPdf'), pickHeftEl = $('#pickHeft');
function pickPdf(at, path) { pickAt = at; pickNew = at === 'new'; pickPath = path || []; pickPdfEl.value = ''; pickPdfEl.click(); }
pickPdfEl.addEventListener('change', () => {
  const f = [...pickPdfEl.files]; if (!f.length) return;
  const items = f.map(x => ({ name: x.name, read: () => x.arrayBuffer() }));
  if (pickNew) newFromPdfs(items); else if (NB) importPdfs(items, pickAt);
});
// „PDF öffnen“ auf der Startseite: legt ein Heft mit dem Namen der Datei an.
async function newFromPdfs(items) {
  const n = { id: uid(), name: items[0].name.replace(/\.pdf$/i, '').slice(0, 60) || 'PDF', color: NB_COLORS[0], fmt: 'a4p', tpl: 'grid', path: pickPath, created: Date.now(), modified: Date.now(), pos: 0, pages: [] };
  await DB.put('notebooks', n);
  await openNotebook(n.id);
  await importPdfs(items, 0);
  if (NB && NB.pages.length > 1) {
    const last = NB.pages[NB.pages.length - 1];
    if (last.k === 'b' && !strokesOf(last.id).length) { NB.pages.pop(); deadPages.add(last.id); }
    undoStack = []; redoStack = []; updUndo(); structural(); scrollToPage(0);
  }
}
// Liest den Text jeder PDF-Seite für die Suche (Silbentrennung am Zeilenende wird zusammengezogen).
async function extractText(doc) {
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    try {
      const tc = await (await doc.getPage(i)).getTextContent();
      let s = '';
      for (const it of tc.items) { s += it.str || ''; if (it.hasEOL) s += s.endsWith('-') ? '\u0002' : ' '; }
      out.push(s.replace(/-\u0002(?!(?:und|oder|bzw)\b)(?=\p{Ll})/gu, '').replace(/\u0002/g, ' ').replace(/\s+/g, ' ').trim());
    } catch (e) { out.push(''); }
  }
  return out;
}
async function importPdfs(items, at) {
  const pgs = [];
  try {
    for (const it of items) {
      busy('„' + it.name + '“ wird eingelesen …');
      await tick();
      const buf = await it.read();
      const src = { id: uid(), nb: NB.id, name: it.name.replace(/\.pdf$/i, ''), data: buf };
      await DB.put('sources', src);
      let doc;
      try { doc = await getDoc(src.id); } catch (e) {
        await DB.del('sources', src.id);
        toast(e && e.name === 'PasswordException' ? '„' + it.name + '“ ist passwortgeschützt.' : '„' + it.name + '“ konnte nicht gelesen werden.');
        continue;
      }
      NB.ss = NB.ss || {}; NB.ss[src.id] = buf.byteLength;
      { const h = await sha256(buf); if (h) { NB.sh = NB.sh || {}; NB.sh[src.id] = h; } }
      busy('„' + it.name + '“: Text wird für die Suche gelesen …');
      try { await DB.put('text', { id: src.id, nb: NB.id, pages: await extractText(doc) }); IDX = null; } catch (e) { /* Suche dann ohne diesen Text */ }
      for (let i = 0; i < doc.numPages; i++) {
        if (it.only && !it.only.includes(i)) continue;                 // nur ausgewählte Seiten (z. B. ein Suchtreffer)
        const vp = (await doc.getPage(i + 1)).getViewport({ scale: 1 });
        pgs.push({ id: uid(), k: 'p', src: src.id, n: i, w: Math.round(vp.width * 100) / 100, h: Math.round(vp.height * 100) / 100, sn: src.name, sc: doc.numPages });
      }
    }
  } catch (e) { toast('Einfügen fehlgeschlagen: ' + (e && e.message)); }
  busy(null);
  if (pgs.length) { at = clamp(at, 0, NB.pages.length); doOp(insertOp(at, pgs), at); toast(pgs.length + (pgs.length === 1 ? ' Seite' : ' Seiten') + ' eingefügt'); }
}

// ───────────────────────── Export ─────────────────────────
const hexRgb = c => PDFLib.rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);
const r2 = v => Math.round(v * 100) / 100;
function strokeOps(st) {
  const L = PDFLib, o = geo(st).o, n = o.length, ops = [];
  if (n < 3) return ops;
  let px = (o[0][0] + o[1][0]) / 2, py = (o[0][1] + o[1][1]) / 2;
  ops.push(L.moveTo(r2(px), r2(py)));
  for (let i = 1; i <= n; i++) {
    const q = o[i % n], r = o[(i + 1) % n], ex = (q[0] + r[0]) / 2, ey = (q[1] + r[1]) / 2;
    ops.push(L.appendBezierCurve(r2(px + (q[0] - px) * 2 / 3), r2(py + (q[1] - py) * 2 / 3), r2(ex + (q[0] - ex) * 2 / 3), r2(ey + (q[1] - ey) * 2 / 3), r2(ex), r2(ey)));
    px = ex; py = ey;
  }
  ops.push(L.closePath(), L.fill());
  return ops;
}
function pushOps(page, ops) { for (let i = 0; i < ops.length; i += 4000) page.pushOperators(...ops.slice(i, i + 4000)); }
// Abbildung „Ansicht (Ursprung oben links, y nach unten)“ → PDF-Benutzerraum, je nach Seitendrehung.
function viewMatrix(page) {
  const b = page.getCropBox(), x0 = b.x, y0 = b.y, x1 = b.x + b.width, y1 = b.y + b.height;
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  if (rot === 90) return [0, 1, 1, 0, x0, y0];
  if (rot === 180) return [-1, 0, 0, 1, x1, y0];
  if (rot === 270) return [0, -1, -1, 0, x1, y1];
  return [1, 0, 0, -1, x0, y1];
}
// Schrift für echten Text im PDF (Überschrift): CMU Serif als TTF, nur die benutzten Zeichen eingebettet.
// Schnitte: rm/ti/bx/bi = CMU Serif normal/kursiv/fett/fett-kursiv, tt/it/tb/tx = Schreibmaschine entsprechend.
const pdfFonts = new WeakMap(), ttfBytes = {};
async function pdfFont(out, key) {
  let m = pdfFonts.get(out);
  if (!m) { m = {}; pdfFonts.set(out, m); out.registerFontkit(window.fontkit); }
  if (!m[key]) {
    if (!ttfBytes[key]) { const r = await fetch('fonts/cmun' + key + '.ttf'); if (!r.ok) throw new Error('Schrift fehlt'); ttfBytes[key] = await r.arrayBuffer(); }
    m[key] = await out.embedFont(ttfBytes[key], { subset: true });
  }
  return m[key];
}
const headFont = out => pdfFont(out, 'rm');
const xKey = st => st.f === 'mono' ? (st.b ? (st.i ? 'tx' : 'tb') : (st.i ? 'it' : 'tt')) : (st.b ? (st.i ? 'bi' : 'bx') : (st.i ? 'ti' : 'rm'));
async function annotate(out, page, pg, withTpl, items, head) {
  const L = PDFLib, ops = [L.pushGraphicsState(), L.concatTransformationMatrix(...viewMatrix(page))];
  const quad = (x, y, w, h) => [L.moveTo(r2(x), r2(y)), L.lineTo(r2(x + w), r2(y)), L.lineTo(r2(x + w), r2(y + h)), L.lineTo(r2(x), r2(y + h)), L.closePath(), L.fill()];
  if (pg.k === 'b' && withTpl) {
    const g = tplGeom(pg);
    if (paperOf(pg).toLowerCase() !== '#ffffff') ops.push(L.setFillingColor(hexRgb(paperOf(pg))), ...quad(0, 0, pg.w, pg.h));
    if (g.margin) ops.push(L.setStrokingColor(hexRgb(pg.mlc || MARGIN_COLORS[0])), L.setLineWidth(r2(0.9 * g.u)), L.moveTo(r2(g.margin[0]), 0), L.lineTo(r2(g.margin[2]), r2(g.margin[3])), L.stroke());
    if (g.lines.length) {
      ops.push(L.setStrokingColor(hexRgb(TPL_LINE)), L.setLineWidth(r2(0.5 * g.u)));
      for (const l of g.lines) ops.push(L.moveTo(r2(l[0]), r2(l[1])), L.lineTo(r2(l[2]), r2(l[3])));
      ops.push(L.stroke());
    }
    if (g.dots.length) {
      ops.push(L.setStrokingColor(hexRgb(TPL_DOT)), L.setLineWidth(r2(1.2 * g.u)), L.setLineCap(L.LineCapStyle.Round));
      for (const d of g.dots) ops.push(L.moveTo(r2(d[0]), r2(d[1])), L.lineTo(r2(d[0]), r2(d[1])));
      ops.push(L.stroke());
    }
  }
  if (head) {                                  // Überschrift liegt wie die Vorlage unter den Strichen
    ops.push(L.popGraphicsState()); pushOps(page, ops); ops.length = 0;
    try {
      const font = await headFont(out);
      for (const l of headLayout(pg, head)) page.drawText(l.t, { x: pg.w / 2 - font.widthOfTextAtSize(l.t, l.size) / 2, y: pg.h - l.y, size: l.size, font, color: L.rgb(0, 0, 0) });
    } catch (e) { /* ohne Überschrift weiter */ }
    ops.push(L.pushGraphicsState(), L.concatTransformationMatrix(...viewMatrix(page)));
  }
  // Deckkraft je Strich (Textmarker, Bleistift) über ExtGState; die Bleistiftkörnung wird im PDF als gleichmäßiger Ton ausgegeben.
  const states = new Map(), fontKeys = new Map();
  let alpha = 1;
  const setA = a => {
    a = Math.round(a * 100) / 100; if (a === alpha) return;
    if (alpha !== 1) ops.push(L.popGraphicsState());
    if (a !== 1) {
      let gs = states.get(a);
      if (!gs) states.set(a, gs = page.node.newExtGState('HeftA', out.context.obj({ Type: 'ExtGState', ca: a, CA: a })));
      ops.push(L.pushGraphicsState(), L.setGraphicsState(gs));
    }
    alpha = a;
  };
  for (const st of items) {
    if (st.t === 'w') {
      setA(1); ops.push(L.setFillingColor(hexRgb(st.c || '#ffffff')));
      if (st.p) { for (let i = 0; i < st.p.length; i += 2) ops.push(i ? L.lineTo(r2(st.p[i]), r2(st.p[i + 1])) : L.moveTo(r2(st.p[i]), r2(st.p[i + 1]))); ops.push(L.closePath(), L.fill()); }
      else ops.push(...quad(st.x, st.y, st.w, st.h));
      continue;
    }
    if (st.t === 'x') {                              // getippter Text: zeilenweise wie in der App, als echter Text
      setA(1);
      try {
        const font = await pdfFont(out, xKey(st));
        let fk = fontKeys.get(font); if (!fk) fontKeys.set(font, fk = page.node.newFontDictionary(font.name, font.ref));
        const row = xRow(st);
        ops.push(L.setFillingColor(hexRgb(st.c)), L.beginText(), L.setFontAndSize(fk, r2(xSize(st))));
        (st.lines || []).forEach((ln, k) => { if (ln) ops.push(L.setTextMatrix(1, 0, 0, -1, r2(st.x), r2(st.y + k * row + xBase * st.sp)), L.showText(font.encodeText(ln))); });
        ops.push(L.endText());
      } catch (e) { /* Schrift nicht verfügbar */ }
      continue;
    }
    if (st.t === 'i') {
      setA(1);
      try {
        const im = await (st.d.startsWith('data:image/png') ? out.embedPng(st.d) : out.embedJpg(st.d));
        const name = page.node.newXObject('HeftImg', im.ref);
        ops.push(L.pushGraphicsState(), L.concatTransformationMatrix(r2(st.w), 0, 0, r2(-st.h), r2(st.x), r2(st.y + st.h)), L.drawObject(name), L.popGraphicsState());
      } catch (e) { /* Bild lässt sich nicht einbetten */ }
      continue;
    }
    setA(st.t === 'b' ? alphaOf(st) * (1 - 0.45 * (st.g || 0)) : alphaOf(st));
    ops.push(L.setFillingColor(hexRgb(st.c)), ...strokeOps(st));
  }
  setA(1);
  ops.push(L.popGraphicsState());
  pushOps(page, ops);
}
async function rasterPage(out, pg) {
  const doc = await getDoc(pg.src), page = await doc.getPage(pg.n + 1);
  const sc = Math.min(2.5, 3200 / Math.max(pg.w, pg.h));
  const cv = el('canvas'); cv.width = Math.round(pg.w * sc); cv.height = Math.round(pg.h * sc);
  await page.render({ canvasContext: cv.getContext('2d', { alpha: false }), viewport: page.getViewport({ scale: sc }) }).promise;
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.88));
  const img = await out.embedJpg(await blob.arrayBuffer()); cv.width = 0;
  const p = out.addPage([pg.w, pg.h]); p.drawImage(img, { x: 0, y: 0, width: pg.w, height: pg.h });
  return p;
}
// Baut ein PDF aus einem oder mehreren Teilen (Teil = Seitenliste eines Eintrags + Zugriff auf deren Elemente).
// Liefert das noch nicht gespeicherte Dokument und je Teil die Nummer seiner ersten Seite.
async function composePdf(parts, title, withTpl, progress) {
  const L = PDFLib, out = await L.PDFDocument.create();
  out.setTitle(title); out.setCreator(APP); out.setProducer(APP + ' (pdf-lib)');
  const sel = [];
  for (const pt of parts) for (const pg of pt.pages) sel.push(pg);
  const pool = new Map();                       // Quelle → { Seitennummer → [kopierte Seiten] }
  for (const srcId of new Set(sel.filter(p => p.k === 'p').map(p => p.src))) {
    progress('Vorlesungs-PDF wird übernommen …'); await tick();
    const entry = { doc: null, pages: new Map() };
    pool.set(srcId, entry);
    try {
      const rec = await DB.get('sources', srcId);
      const doc = await L.PDFDocument.load(rec.data, { ignoreEncryption: true, updateMetadata: false });
      if (doc.isEncrypted) continue;                // verschlüsselt → wird als Bild übernommen
      const nums = [...new Set(sel.filter(p => p.src === srcId).map(p => p.n))];
      const copied = await out.copyPages(doc, nums);
      nums.forEach((n, k) => entry.pages.set(n, [copied[k]]));
      entry.doc = doc;
    } catch (e) { /* Rückfall: Bild */ }
  }
  let k = 0; const starts = [];
  for (const pt of parts) {
    starts.push(k);
    for (const pg of pt.pages) {
      if (k % 5 === 0) { progress('Seite ' + (k + 1) + ' von ' + sel.length + ' …'); await tick(); }
      k++;
      let page;
      if (pg.k === 'b') page = out.addPage([pg.w, pg.h]);
      else {
        const entry = pool.get(pg.src), stack = entry.pages.get(pg.n);
        if (stack && stack.length) page = out.addPage(stack.pop());
        else if (entry.doc) page = out.addPage((await out.copyPages(entry.doc, [pg.n]))[0]);
        else page = await rasterPage(out, pg);
      }
      await annotate(out, page, pg, withTpl, pt.items(pg.id), pt.head && pg === pt.pages[0] ? pt.head : null);
    }
  }
  progress('PDF wird geschrieben …'); await tick();
  return { out, starts };
}
async function buildPdf(from, to, withTpl, progress) {
  const r = await composePdf([{ pages: NB.pages.slice(from, to + 1), items: strokesOf, head: from === 0 ? headOf(NB, 0) : null }], NB.name, withTpl, progress);
  return r.out.save();
}

// ───────────────────────── Gesamt-PDF eines Ordners ─────────────────────────
// Je Ordner einschaltbar (heft.folderopts). Die fertige Datei liegt im Speicher „merged“; ob sie noch aktuell ist,
// zeigt ein Vergleich der Kennung (Einträge in ihrer Reihenfolge samt Änderungszeit).
const fopts = () => LS.get('heft.folderopts', {});
function setFopt(key, patch) { const o = fopts(); if (patch === null) delete o[key]; else o[key] = Object.assign(o[key] || {}, patch); LS.set('heft.folderopts', o); }
// Reihenfolge wie im Inhaltsverzeichnis: erst die Einträge des Ordners, dann jeder Unterordner vollständig.
function mergePlan(f, list) {
  const nbs = [];
  const walk = g => {
    const nodes = [];
    for (const nb of list) if (pkey(nb.path) === pkey(g)) { nodes.push({ title: nb.name, part: nbs.length }); nbs.push(nb); }
    for (const sub of FOLDERS) if (sub.length === g.length + 1 && isUnder(sub, g)) { const kids = walk(sub); if (kids.length) nodes.push({ title: sub[sub.length - 1], kids }); }
    return nodes;
  };
  const nodes = walk(f);
  return { nodes, nbs, sig: nbs.map(n => n.id + ':' + n.modified).join('|') };
}
// Lesezeichen: je Eintrag eines, Unterordner als übergeordnete Lesezeichen.
function addOutline(out, nodes, starts) {
  const L = PDFLib, ctx = out.context, pages = out.getPages(), N = L.PDFName;
  const firstPage = n => n.part != null ? starts[n.part] : firstPage(n.kids[0]);
  const make = (list, parentRef) => {
    const refs = list.map(() => ctx.nextRef()); let count = 0;
    list.forEach((n, i) => {
      const d = { Title: L.PDFHexString.fromText(n.title), Parent: parentRef, Dest: [pages[firstPage(n)].ref, N.of('Fit')] };
      if (i > 0) d.Prev = refs[i - 1];
      if (i < list.length - 1) d.Next = refs[i + 1];
      count++;
      if (n.kids && n.kids.length) { const c = make(n.kids, refs[i]); d.First = c.first; d.Last = c.last; d.Count = c.count; count += c.count; }
      ctx.assign(refs[i], ctx.obj(d));
    });
    return { first: refs[0], last: refs[refs.length - 1], count };
  };
  if (!nodes.length) return;
  const root = ctx.nextRef(), c = make(nodes, root);
  ctx.assign(root, ctx.obj({ Type: 'Outlines', First: c.first, Last: c.last, Count: c.count }));
  out.catalog.set(N.of('Outlines'), root); out.catalog.set(N.of('PageMode'), N.of('UseOutlines'));
}
async function mergedPdf(f, list, force) {
  const key = pkey(f), m = mergePlan(f, list);
  if (!m.nbs.length) { toast('In „' + f[f.length - 1] + '“ liegt noch kein ' + W.entry + '.'); return null; }
  const o = fopts()[key] || {};
  if (!force && o.sig === m.sig) { const rec = await DB.get('merged', key); if (rec) return new Uint8Array(rec.data); }
  try {
    busy('Gesamt-PDF wird erstellt …'); await tick();
    const parts = [];
    for (const nb of m.nbs) {
      const map = new Map();
      for (const r of await DB.byNb('pages', nb.id)) map.set(r.id, r.strokes);
      parts.push({ pages: nb.pages, items: id => map.get(id) || [], head: headOf(nb, 0) });
    }
    const r = await composePdf(parts, f[f.length - 1], S.exportTpl, busy);
    addOutline(r.out, m.nodes, r.starts);
    const bytes = await r.out.save();
    closeDocs();
    await DB.put('merged', { id: key, data: bytes.slice().buffer });
    setFopt(key, { built: Date.now(), pages: r.out.getPageCount(), size: bytes.length, sig: m.sig });
    busy(null);
    return bytes;
  } catch (e) { busy(null); closeDocs(); toast('Gesamt-PDF fehlgeschlagen: ' + (e && e.message)); return null; }
}
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
async function deliver(u8, name, mime, mode) {
  if (NATIVE && NATIVE.fileBegin) {
    if (!NATIVE.fileBegin(name, mime)) throw new Error('Datei konnte nicht angelegt werden');
    const CH = 3 * 160 * 1024;
    for (let i = 0; i < u8.length; i += CH) { if (!NATIVE.fileChunk(b64(u8.subarray(i, i + CH)))) throw new Error('Schreiben fehlgeschlagen'); await tick(); }
    NATIVE.fileEnd(mode);
    return;
  }
  const file = new File([u8], name, { type: mime });
  if (mode === 'share' && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const a = el('a', { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
window.onFileSaved = ok => toast(ok ? 'Gespeichert.' : 'Speichern abgebrochen.');
const safeName = s => (s || APP).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || APP;
function exportDialog() {
  const n = NB.pages.length;
  let mode = 'all', a = 1, b = n, withTpl = S.exportTpl;
  const fa = el('input', { type: 'number', min: 1, max: n, value: curIdx + 1, inputmode: 'numeric' });
  const fb = el('input', { type: 'number', min: 1, max: n, value: n, inputmode: 'numeric' });
  const range = el('div', { class: 'field', hidden: true, style: { marginTop: '12px' } }, el('span', null, 'Seiten'),
    el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, fa, 'bis', fb));
  const body = el('div', null,
    el('div', { class: 'lab' }, 'Umfang'),
    choiceRow([['all', 'Ganzer ' + W.entry + ' (' + n + ' S.)'], ['cur', 'Nur Seite ' + (curIdx + 1)], ['from', 'Ab Seite ' + (curIdx + 1)], ['range', 'Bereich …']], mode, v => { mode = v; range.hidden = v !== 'range'; }),
    range,
    el('div', { style: { height: '14px' } }),
    check('Linien, Karos und Punkte mit ausgeben', 'Ausschalten für reinweiße Notizseiten im PDF.', withTpl, v => { withTpl = v; S.exportTpl = v; saveS(); }),
    el('p', { class: 'note' }, 'Die Vorlesungsfolien bleiben im PDF echte Vektorseiten mit auswählbarem Text; deine Schrift liegt als Vektorgrafik darüber.'));
  const go = async how => {
    if (mode === 'cur') a = b = curIdx + 1;
    else if (mode === 'from') { a = curIdx + 1; b = n; }
    else if (mode === 'range') { a = clamp(parseInt(fa.value, 10) || 1, 1, n); b = clamp(parseInt(fb.value, 10) || n, a, n); }
    else { a = 1; b = n; }
    try {
      busy('Export wird vorbereitet …'); await flushSave();
      const bytes = await buildPdf(a - 1, b - 1, withTpl, busy);
      const name = safeName(NB.name) + ' ' + isoDate() + (a === 1 && b === n ? '' : ' S' + a + (b > a ? '-' + b : '')) + '.pdf';
      busy(null);
      await deliver(bytes, name, 'application/pdf', how);
    } catch (e) { busy(null); toast('Export fehlgeschlagen: ' + (e && e.message)); return false; }
  };
  modal('PDF exportieren', body, [{ label: 'Abbrechen' }, { label: 'Teilen …', run: () => go('share') }, { label: 'Speichern …', kind: 'primary', run: () => go('save') }]);
}

// ───────────────────────── Sicherung (.heft) ─────────────────────────
const f32b64 = f => b64(new Uint8Array(f.buffer, f.byteOffset, f.byteLength));
const b64f32 = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Float32Array(u.buffer); };
async function backupNotebook(id) {
  try {
    busy('Sicherung wird erstellt …'); await flushSave();
    const nb = await DB.get('notebooks', id), pages = await DB.byNb('pages', id), sources = await DB.byNb('sources', id);
    const used = new Set(nb.pages.map(p => p.src).filter(Boolean)), src = sources.filter(s => used.has(s.id));
    const meta = { v: 1, nb, strokes: {}, sources: src.map(s => ({ id: s.id, name: s.name, size: s.data.byteLength })), palettes: palettes() };
    for (const p of pages) meta.strokes[p.id] = p.strokes.map(s => s.pts ? Object.assign({}, s, { pts: f32b64(s.pts) }) : s);
    const json = new TextEncoder().encode(JSON.stringify(meta));
    const total = 10 + json.length + src.reduce((n, s) => n + s.data.byteLength, 0);
    const u8 = new Uint8Array(total); u8.set(new TextEncoder().encode('HEFT1\n'), 0);
    new DataView(u8.buffer).setUint32(6, json.length, true); u8.set(json, 10);
    let off = 10 + json.length; for (const s of src) { u8.set(new Uint8Array(s.data), off); off += s.data.byteLength; }
    busy(null);
    await deliver(u8, safeName(nb.name) + ' ' + isoDate() + '.heft', 'application/octet-stream', 'save');
  } catch (e) { busy(null); toast('Sicherung fehlgeschlagen: ' + (e && e.message)); }
}
pickHeftEl.addEventListener('change', async () => {
  const f = pickHeftEl.files[0]; if (!f) return;
  try {
    busy('Sicherung wird eingelesen …');
    const buf = await f.arrayBuffer(), u8 = new Uint8Array(buf);
    if (new TextDecoder().decode(u8.subarray(0, 6)) !== 'HEFT1\n') throw new Error('keine Sicherung aus ' + APP);
    const jl = new DataView(buf).getUint32(6, true), meta = JSON.parse(new TextDecoder().decode(u8.subarray(10, 10 + jl)));
    const nb = meta.nb, map = new Map(), ops = [];
    if (Array.isArray(meta.palettes)) {                // Paletten ergänzen, gleichnamige vorhandene bleiben
      const have = palettes();
      for (const q of meta.palettes) if (q && q.name && Array.isArray(q.colors) && !have.some(x => x.name === q.name)) have.push(q);
      savePalettes(have);
    }
    const oldSh = nb.sh || {};
    nb.id = uid(); nb.modified = Date.now(); nb.ss = {}; nb.sh = {}; nb.ink = 0;
    let off = 10 + jl;
    for (const s of meta.sources) { const id = uid(); map.set(s.id, id); nb.ss[id] = s.size; if (oldSh[s.id]) nb.sh[id] = oldSh[s.id]; ops.push({ s: 'sources', v: { id, nb: nb.id, name: s.name, data: buf.slice(off, off + s.size) } }); off += s.size; }
    for (const pg of nb.pages) {
      const old = pg.id; pg.id = uid(); if (pg.src) pg.src = map.get(pg.src);
      const st = meta.strokes[old];
      if (st && st.length) {
        const items = st.map(s => typeof s.pts === 'string' ? Object.assign({}, s, { pts: b64f32(s.pts) }) : s);
        nb.ink += itemsBytes(items);
        ops.push({ s: 'pages', v: { id: pg.id, nb: nb.id, strokes: items } });
      }
    }
    ops.push({ s: 'notebooks', v: nb });
    await DB.batch(ops);
    busy(null); toast('„' + nb.name + '“ wurde eingelesen.'); showHome();
  } catch (e) { busy(null); toast('Einlesen fehlgeschlagen: ' + (e && e.message)); }
});

// ───────────────────────── Werkzeugleiste ─────────────────────────
// ───────────────────────── Eigene Farbpaletten und Farbwähler ─────────────────────────
// Unabhängig von den Profilen: ein Palettenwechsel ändert keine Stifteinstellung.
const palettes = () => LS.get('heft.palettes', []);
const savePalettes = l => LS.set('heft.palettes', l);
const activePalette = () => palettes().find(p => p.name === S.palette) || null;
const quickColors = () => { const p = activePalette(); return p && p.colors.length ? p.colors.slice(0, 5) : QUICK; };
function editPalette(name, fn) { const l = palettes(), p = l.find(x => x.name === name); if (!p) return; fn(p, l); p.mod = Date.now(); savePalettes(l); }
function hsv2hex(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + f(5) + f(3) + f(1);
}
function hex2hsv(c) {
  const r = parseInt(c.slice(1, 3), 16) / 255, g = parseInt(c.slice(3, 5), 16) / 255, b = parseInt(c.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0;
  if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return [h, mx ? d / mx : 0, mx];
}
// Eigenes Fenster statt <input type=color>: Fläche für Sättigung/Helligkeit, Farbton-Schieber, Hex-Feld, alt/neu, Probestrich.
function colorPicker(initial, onDone) {
  const start = /^#[0-9a-f]{6}$/i.test(initial || '') ? initial.toLowerCase() : '#1f3f8f';
  let [h, sa, v] = hex2hsv(start);
  const sv = el('div', { class: 'cp-sv' }, el('i')), hue = el('div', { class: 'cp-hue' }, el('i'));
  const hexIn = el('input', { type: 'text', maxlength: 7, autocomplete: 'off', spellcheck: 'false' });
  const oldB = el('span', { style: { background: start } }), newB = el('span');
  const cv = el('canvas', { class: 'cp-probe', width: 560, height: 96 });
  const cur = () => hsv2hex(h, sa, v);
  const probe = c => {
    const x = cv.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#ffffff'; x.fillRect(0, 0, cv.width, cv.height);
    const pts = []; for (let i = 0; i <= 60; i++) pts.push([30 + i * 8.3, 48 + Math.sin(i / 4.5) * 22, 0.25 + 0.6 * Math.abs(Math.sin(i / 9))]);
    x.fillStyle = c; x.fill(outlinePath(PF.getStroke(pts, { size: 9, thinning: 0.6, smoothing: 0.5, streamline: 0.3, simulatePressure: false, last: true })));
  };
  const upd = fromHex => {
    const c = cur();
    sv.style.background = 'linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, ' + hsv2hex(h, 1, 1) + ')';
    sv.firstChild.style.left = sa * 100 + '%'; sv.firstChild.style.top = (1 - v) * 100 + '%'; sv.firstChild.style.background = c;
    hue.firstChild.style.left = h / 360 * 100 + '%';
    newB.style.background = c; if (!fromHex) hexIn.value = c; probe(c);
  };
  const drag = (node, fn) => node.addEventListener('pointerdown', e => {
    e.preventDefault(); try { node.setPointerCapture(e.pointerId); } catch (err) { /* egal */ }
    const mv = ev => { const r = node.getBoundingClientRect(); fn(clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)); upd(); };
    const up = () => { node.removeEventListener('pointermove', mv); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up); };
    mv(e); node.addEventListener('pointermove', mv); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
  });
  drag(sv, (x, y) => { sa = x; v = 1 - y; });
  drag(hue, x => { h = Math.min(359.9, x * 360); });
  hexIn.addEventListener('input', () => { const m = /^#?([0-9a-f]{6})$/i.exec(hexIn.value.trim()); if (m) { [h, sa, v] = hex2hsv('#' + m[1].toLowerCase()); upd(true); } });
  modal('Farbe wählen', el('div', { class: 'cp' }, sv, hue,
    el('div', { class: 'cp-row' }, el('label', { class: 'field' }, el('span', null, 'Hex-Wert'), hexIn),
      el('div', { class: 'cp-prev' }, el('div', null, oldB, newB), el('small', null, 'alt / neu'))),
    cv), [{ label: 'Abbrechen' }, { label: 'Übernehmen', kind: 'primary', run() { onDone(cur()); } }]);
  upd();
}
// Abschnitt „Eigene Palette“ für Werkzeugfenster und Einstellungen. onPick fehlt in den Einstellungen (nur Verwaltung).
function paletteSection(value, onPick, again) {
  const list = palettes(), act = activePalette();
  const use = n => { S.palette = n; saveS(); if (NB) buildBar(); again(); };
  const row = el('div', { class: 'choices' },
    list.map(p => el('button', { class: 'choice' + (act && act.name === p.name ? ' on' : ''), onclick: () => use(act && act.name === p.name ? '' : p.name) }, p.name)),
    el('button', { class: 'choice', onclick: async () => {
      const n = await promptBox('Neue Palette', 'Name', '', 'Anlegen'); if (!n) return;
      if (!palettes().some(p => p.name === n)) savePalettes(palettes().concat([{ name: n, colors: [], mod: Date.now() }]));
      use(n);
    } }, '+ Neue Palette'));
  const kids = [el('div', { class: 'lab', style: { marginTop: '12px' } }, 'Eigene Palette'), row];
  if (!act) return kids;
  const menuAt = (anchor, items) => { let o; o = popover(anchor, el('div', { class: 'menu' }, items.map(([ic, label, fn, cls]) => el('button', { class: cls || '', onclick: () => { o.close(); fn(); } }, icon(ic), label)))); };
  const grid = el('div', { class: 'colors', style: { marginTop: '8px' } });
  act.colors.forEach((c, idx) => {
    let timer = 0, held = false;
    const b = el('button', { class: c === value ? 'on' : '', 'aria-label': 'Farbe ' + c, title: 'Antippen: wählen · lange drücken: ändern oder entfernen' }, el('i', { style: { background: c } }));
    const hold = () => { held = true; menuAt(b, [
      ['edit', 'Farbe ändern', () => colorPicker(c, nc => { editPalette(act.name, p => { p.colors[idx] = nc; }); if (NB) buildBar(); again(); })],
      ['trash', 'Entfernen', () => { editPalette(act.name, p => { p.colors.splice(idx, 1); }); if (NB) buildBar(); again(); }, 'danger']]); };
    b.addEventListener('pointerdown', () => { held = false; clearTimeout(timer); timer = setTimeout(hold, 550); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearTimeout(timer));
    b.addEventListener('click', () => { if (held) { held = false; return; } if (onPick) { onPick(c); again(); } else hold(); });
    grid.append(b);
  });
  if (act.colors.length < 24) grid.append(el('button', { class: 'addcolor', 'aria-label': 'Farbe hinzufügen', title: 'Farbe hinzufügen',
    onclick: () => colorPicker(value || '#1f3f8f', nc => { editPalette(act.name, p => { if (p.colors.length < 24) p.colors.push(nc); }); if (NB) buildBar(); if (onPick) onPick(nc); again(); }) }, icon('plus')));
  kids.push(grid, el('div', { style: { marginTop: '6px' } },
    el('button', { class: 'btn ghost', style: { paddingLeft: 0 }, onclick: e => menuAt(e.currentTarget, [
      ['edit', 'Palette umbenennen', async () => { const n = await promptBox('Palette umbenennen', 'Name', act.name, 'Übernehmen'); if (!n || n === act.name || palettes().some(p => p.name === n)) return; editPalette(act.name, p => { p.name = n; }); use(n); }],
      ['copy', 'Palette duplizieren', () => { let n = act.name + ' (Kopie)'; while (palettes().some(p => p.name === n)) n += ' 2'; savePalettes(palettes().concat([{ name: n, colors: act.colors.slice(), mod: Date.now() }])); use(n); }],
      ['trash', 'Palette löschen', async () => { if (await confirmBox('Palette löschen', '„' + act.name + '“ mit ' + act.colors.length + ' Farben löschen? Bereits Geschriebenes behält seine Farbe.', 'Löschen', true)) { savePalettes(palettes().filter(p => p.name !== act.name)); use(''); } }, 'danger']]) },
      icon('more'), 'Palette „' + act.name + '“ …')));
  return kids;
}

function setTool(t) { commitText(); T.tool = t; saveT(); refreshBar(); }
// Profile: gespeicherte Sätze aus Druck-, Glättungs- und Werkzeugeinstellungen.
const PROFILE_S = ['thinning', 'curve', 'streamline'], PROFILE_T = ['penSize', 'hlSize', 'eraserSize', 'pcSize', 'pcOp', 'pcGrain', 'pcGs', 'pcThin'];
const profiles = () => LS.get('heft.profiles', []);
function saveProfile(name) {
  const p = { name, s: {}, t: {} };
  for (const k of PROFILE_S) p.s[k] = S[k];
  for (const k of PROFILE_T) p.t[k] = T[k];
  LS.set('heft.profiles', profiles().filter(x => x.name !== name).concat([p]));
}
function applyProfile(p) {
  Object.assign(S, p.s); Object.assign(T, p.t); saveS(); saveT(); S.profile = p.name; saveS(); refreshBar();
  toast('Profil „' + p.name + '“ aktiv.');
}
function profileChips(after) {
  const list = profiles(); if (!list.length) return null;
  return [el('div', { class: 'lab' }, 'Profil'), el('div', { class: 'choices', style: { marginBottom: '10px' } },
    list.map(p => el('button', { class: 'choice' + (S.profile === p.name ? ' on' : ''), onclick: () => { applyProfile(p); if (after) after(); } }, p.name)))];
}
let toolBtns = {}, swBtns = [];
function refreshBar() {
  for (const k in toolBtns) toolBtns[k].classList.toggle('on', T.tool === k);
  for (const b of swBtns) b.classList.toggle('on', T.tool === 'pen' && b.dataset.c === T.penColor);
}
function toolPop(anchor, t) {
  const body = [];
  let po;
  const again = () => { if (po) po.close(); toolPop(anchor, t); };
  const pct = v => Math.round(v * 100) + ' %';
  if (t === 'pen') body.push(el('h4', null, 'Stift'), profileChips(again), el('div', { class: 'lab' }, 'Strichstärke'),
    slider(0.6, 8, 0.2, T.penSize, v => v.toFixed(1) + ' pt', v => { T.penSize = v; saveT(); }),
    el('div', { class: 'lab' }, 'Farbe'), colorGrid(PEN_COLORS, T.penColor, c => { T.penColor = c; saveT(); refreshBar(); }),
    paletteSection(T.penColor, c => { T.penColor = c; saveT(); refreshBar(); }, again));
  else if (t === 'pc') body.push(el('h4', null, 'Bleistift'), profileChips(again),
    el('div', { class: 'lab' }, 'Strichstärke'), slider(0.8, 12, 0.2, T.pcSize, v => v.toFixed(1) + ' pt', v => { T.pcSize = v; saveT(); }),
    el('div', { class: 'lab' }, 'Deckkraft (weich – hart)'), slider(0.2, 1, 0.05, T.pcOp, pct, v => { T.pcOp = v; saveT(); }),
    el('div', { class: 'lab' }, 'Körnung'), slider(0, 1, 0.05, T.pcGrain, pct, v => { T.pcGrain = v; saveT(); }),
    el('div', { class: 'lab' }, 'Korngröße'), slider(0.2, 1.6, 0.05, T.pcGs, v => v.toFixed(2), v => { T.pcGs = v; saveT(); }),
    el('div', { class: 'lab' }, 'Druck verändert die Breite'), slider(0, 1, 0.05, T.pcThin, pct, v => { T.pcThin = v; saveT(); }),
    el('div', { class: 'lab' }, 'Farbe'), colorGrid(PEN_COLORS, T.pcColor, c => { T.pcColor = c; saveT(); }),
    paletteSection(T.pcColor, c => { T.pcColor = c; saveT(); }, again),
    el('p', { class: 'note' }, 'Im exportierten PDF erscheint der Bleistift als gleichmäßiger Grauton ohne Körnung.'));
  else if (t === 'text') body.push(el('h4', null, 'Text'),
    el('div', { class: 'lab' }, 'Schrift'), choiceRow([['serif', 'Computer Modern'], ['mono', 'Schreibmaschine']], T.txF, v => { T.txF = v; saveT(); applyTextStyle(); }),
    el('div', { class: 'lab', style: { marginTop: '10px' } }, 'Zeilenhöhe'), choiceRow([[1, '1 Kästchen'], [2, '2 Kästchen']], T.txSz, v => { T.txSz = v; saveT(); applyTextStyle(); }),
    el('div', { style: { height: '8px' } }),
    check('Fett', null, !!T.txB, v => { T.txB = v; saveT(); applyTextStyle(); }),
    check('Kursiv', null, !!T.txI, v => { T.txI = v; saveT(); applyTextStyle(); }),
    el('div', { class: 'lab', style: { marginTop: '8px' } }, 'Farbe'), colorGrid(PEN_COLORS, T.txColor, c => { T.txColor = c; saveT(); applyTextStyle(); }),
    paletteSection(T.txColor, c => { T.txColor = c; saveT(); applyTextStyle(); }, again),
    el('p', { class: 'note' }, 'Auf die Seite tippen und schreiben; der Text sitzt im 5-mm-Raster. Breite am rechten Rand des Felds ziehen. Tipp daneben übernimmt, Tipp auf vorhandenen Text bearbeitet ihn.'));
  else if (t === 'select') {
    body.push(el('h4', null, 'Auswahl'), el('div', { class: 'lab' }, 'Form'),
      choiceRow([['rect', 'Rechteck'], ['lasso', 'Freiform']], S.selShape, v => { S.selShape = v; saveS(); }),
      el('p', { class: 'note', style: { margin: '10px 0' } }, 'Bereich aufziehen oder einen Strich antippen. Die Auswahl in der Mitte verschieben, an den Ecken skalieren. Auf PDF-Seiten lässt sich der Bereich auch als Bild herauslösen.'),
      el('button', { class: 'btn', disabled: !CLIP, onclick: () => { po.close(); const v = views[curIdx]; if (v) { pasteAt(v, v.pg.w / 2, v.pg.h / 2); scrollToPage(curIdx); } } }, icon('paste'), 'Auf Seite ' + (curIdx + 1) + ' einfügen'));
  }
  else if (t === 'hl') body.push(el('h4', null, 'Textmarker'), el('div', { class: 'lab' }, 'Breite'),
    slider(6, 30, 1, T.hlSize, v => v.toFixed(0) + ' pt', v => { T.hlSize = v; saveT(); }),
    el('div', { class: 'lab' }, 'Farbe'), colorGrid(HL_COLORS, T.hlColor, c => { T.hlColor = c; saveT(); }),
    paletteSection(T.hlColor, c => { T.hlColor = c; saveT(); }, again));
  else {
    let o;
    body.push(el('h4', null, 'Radierer'), el('div', { class: 'lab' }, 'Größe'),
      slider(10, 70, 2, T.eraserSize, v => v.toFixed(0) + ' px', v => { T.eraserSize = v; saveT(); }),
      el('p', { class: 'note', style: { marginBottom: '10px' } }, 'Löscht ganze Striche, die er berührt.'),
      el('button', { class: 'btn danger', onclick: () => { o.close(); clearPage(NB.pages[curIdx].id); } }, 'Notizen auf Seite ' + (curIdx + 1) + ' löschen'));
    o = popover(anchor, body); return;
  }
  po = popover(anchor, body);
}
function buildBar() {
  bar.textContent = ''; toolBtns = {}; swBtns = [];
  const ib = (ic, label, fn) => el('button', { class: 'ib', 'aria-label': label, title: label, onclick: fn }, icon(ic));
  const tb = (k, ic, label) => (toolBtns[k] = ib(ic, label, e => { if (T.tool === k) toolPop(e.currentTarget, k); else { if (k !== 'select') clearSel(); setTool(k); } }));
  const sw = el('div', { class: 'grp swatches' });
  for (const c of quickColors()) { const b = el('button', { class: 'sw', 'data-c': c, 'aria-label': 'Farbe', onclick: () => { T.penColor = c; T.tool = 'pen'; saveT(); refreshBar(); } }, el('i', { style: { background: c } })); swBtns.push(b); sw.append(b); }
  undoBtn = ib('undo', 'Rückgängig', undo); redoBtn = ib('redo', 'Wiederholen', redo);
  pindBtn = el('button', { class: 'pind', 'aria-label': 'Seitenübersicht', onclick: openOverview }, '');
  bar.append(
    ib('back', 'Zur Übersicht', showHome),
    el('button', { class: 'title', onclick: () => notebookDialog(NB) }, NB.name),
    el('div', { class: 'grp' }, tb('pen', 'pen', 'Stift'), tb('pc', 'pencil', 'Bleistift'), tb('hl', 'hl', 'Textmarker'), tb('text', 'text', 'Text'), tb('eraser', 'eraser', 'Radierer'), tb('select', 'sel', 'Auswahl')),
    sw,
    el('div', { class: 'grp' }, undoBtn, redoBtn),
    el('div', { class: 'spacer' }),
    pindBtn,
    ib('plus', 'Einfügen', e => insertMenu(e.currentTarget, curIdx + 1)),
    HK.barSearch ? HK.barSearch() : null,
    HK.barButton ? HK.barButton() : null,
    ib('exp', 'PDF exportieren', exportDialog),
    ib('gear', 'Einstellungen', settingsDialog));
  refreshBar(); updUndo();
}

// ───────────────────────── Seitenübersicht ─────────────────────────
async function renderThumb(cv, pg, w) {
  w = w || 240;
  const hh = Math.round(w * pg.h / pg.w), sc = w / pg.w;
  cv.width = w; cv.height = hh;
  const ctx = cv.getContext('2d');
  if (pg.k === 'b') drawTemplate(ctx, pg, sc, headOf(NB, NB.pages.indexOf(pg)));
  else { try { const page = await (await getDoc(pg.src)).getPage(pg.n + 1); await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: sc }) }).promise; } catch (e) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh); } }
  if (cv.width !== w) return;                        // inzwischen neu angefordert
  ctx.setTransform(sc, 0, 0, sc, 0, 0);
  const again = () => { if (cv.isConnected && cv.width === w) renderThumb(cv, pg, w); };
  for (const st of strokesOf(pg.id)) paintStroke(ctx, st, again);
}
// Ganze Fläche: alle Seiten als Raster. Größe per Regler, Zwei-Finger-Geste oder Strg+Mausrad;
// Seiten durch Ziehen umsortieren (Finger: kurz halten), über den Papierkorb löschen, Antippen springt zur Seite.
function openOverview() {
  let tw = clamp(LS.get('heft.thumbw', 150), 60, 520), tio = null, zT = 0, drag = null, pz = null;
  const grid = el('div', { class: 'thumbs' });
  const back = el('div', { class: 'backdrop overview' });
  const o = overlay(back, () => { if (tio) tio.disconnect(); });
  const count = el('span', { class: 'ovcount' });
  const range = el('input', { type: 'range', min: 60, max: 520, step: 5, value: tw, 'aria-label': 'Größe der Vorschau' });
  const ub = el('button', { class: 'ib', 'aria-label': 'Rückgängig', title: 'Rückgängig', onclick: () => { undo(); fill(); } }, icon('undo'));
  const setW = (w, fromRange) => {
    tw = clamp(Math.round(w), 60, 520); grid.style.setProperty('--tw', tw + 'px'); LS.set('heft.thumbw', tw);
    if (!fromRange) range.value = tw;
    clearTimeout(zT); zT = setTimeout(sharpen, 220);
  };
  range.addEventListener('input', () => setW(+range.value, true));
  const want = cv => Math.min(900, Math.max(120, Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1))));
  const draw = cv => { const w = want(cv); if (+cv.dataset.r !== w) { cv.dataset.r = w; renderThumb(cv, NB.pages[+cv.dataset.i], w); } };
  const sharpen = () => { const g = grid.getBoundingClientRect(); for (const t of grid.children) { const r = t.getBoundingClientRect(); if (r.bottom > g.top - 300 && r.top < g.bottom + 300) draw(t.firstChild); } };
  function fill() {
    if (tio) tio.disconnect();
    tio = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) draw(e.target); }, { root: grid, rootMargin: '400px' });
    const st = grid.scrollTop; grid.textContent = '';
    NB.pages.forEach((pg, i) => {
      const cv = el('canvas', { 'data-i': i, style: { aspectRatio: pg.w + ' / ' + pg.h } });
      grid.append(el('div', { class: 'thumb' + (i === curIdx ? ' on' : ''), 'data-i': i }, cv,
        el('div', { class: 'tfoot' }, el('span', null, String(i + 1)),
          el('button', { class: 'ib sm', 'aria-label': 'Seite ' + (i + 1) + ' löschen', title: 'Seite löschen', onclick: () => { doOp(removeOp([i])); fill(); } }, icon('trash')))));
      tio.observe(cv);
    });
    grid.scrollTop = st;
    count.textContent = NB.pages.length + (NB.pages.length === 1 ? ' Seite' : ' Seiten');
    ub.disabled = !undoStack.length;
  }
  back.append(el('header', { class: 'ovhead' },
    el('h3', null, 'Seitenübersicht'), count, el('span', { class: 'spacer' }),
    el('button', { class: 'ib', 'aria-label': 'Kleiner', title: 'Mehr Seiten zeigen', onclick: () => setW(tw / 1.25) }, icon('minus')), range,
    el('button', { class: 'ib', 'aria-label': 'Größer', title: 'Weniger Seiten zeigen', onclick: () => setW(tw * 1.25) }, icon('plus')),
    ub, el('button', { class: 'ib', 'aria-label': 'Schließen', onclick: () => o.close() }, icon('x'))),
    grid,
    el('p', { class: 'ovhint' }, 'Antippen: zur Seite springen · Ziehen: umsortieren (mit dem Finger kurz halten) · zwei Finger: Größe ändern'));
  grid.style.setProperty('--tw', tw + 'px');
  fill();

  const unmark = () => { for (const c of grid.querySelectorAll('.dropL,.dropR')) c.classList.remove('dropL', 'dropR'); };
  const startDrag = d => { d.on = true; d.s0 = grid.scrollTop; d.t.classList.add('drag'); try { grid.setPointerCapture(d.id); } catch (e) { /* egal */ } };
  const stopDrag = () => { const d = drag; if (!d) return null; drag = null; clearTimeout(d.timer); unmark(); d.t.style.transform = ''; d.t.classList.remove('drag'); return d; };
  grid.addEventListener('pointerdown', e => {
    if (drag || pz || e.target.closest('button')) return;
    const t = e.target.closest('.thumb'); if (!t) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const d = drag = { id: e.pointerId, t, i: +t.dataset.i, x: e.clientX, y: e.clientY, on: false, to: -1, timer: 0, touch: e.pointerType === 'touch', s0: 0 };
    if (d.touch) d.timer = setTimeout(() => { if (drag === d) startDrag(d); }, 280);
  });
  grid.addEventListener('pointermove', e => {
    const d = drag; if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.hypot(dx, dy) < 8) return;
      if (d.touch) { stopDrag(); return; }             // Finger bewegt sich sofort → normales Scrollen
      startDrag(d);
    }
    const g = grid.getBoundingClientRect();
    if (e.clientY < g.top + 50) grid.scrollTop -= 16; else if (e.clientY > g.bottom - 50) grid.scrollTop += 16;
    d.t.style.transform = 'translate(' + dx + 'px,' + (dy + grid.scrollTop - d.s0) + 'px) scale(1.04)';
    let best = null, bd = Infinity;
    for (const c of grid.children) {
      if (c === d.t) continue;
      const r = c.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const off = Math.abs(e.clientY - cy) - r.height / 2, dist = (off > 0 ? 1e5 + off * 10 : 0) + Math.abs(e.clientX - cx);
      if (dist < bd) { bd = dist; best = { c, after: e.clientX > cx }; }
    }
    unmark();
    if (best) { best.c.classList.add(best.after ? 'dropR' : 'dropL'); d.to = +best.c.dataset.i + (best.after ? 1 : 0); }
  });
  const up = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = stopDrag();
    if (e.type === 'pointercancel') return;
    if (!d.on) { o.close(); scrollToPage(d.i); return; }
    let to = d.to; if (to < 0) return;
    if (to > d.i) to--;
    if (to !== d.i) { doOp(reorderOp(d.i, to)); fill(); }
  };
  grid.addEventListener('pointerup', up); grid.addEventListener('pointercancel', up);
  const span = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  grid.addEventListener('touchstart', e => { if (e.touches.length === 2) { stopDrag(); pz = { d: Math.max(10, span(e.touches)), w: tw }; } }, { passive: true });
  grid.addEventListener('touchmove', e => {
    if (pz && e.touches.length === 2) { if (e.cancelable) e.preventDefault(); setW(pz.w * span(e.touches) / pz.d); }
    else if (drag && drag.on && e.cancelable) e.preventDefault();
  }, { passive: false });
  grid.addEventListener('touchend', e => { if (e.touches.length < 2) pz = null; });
  grid.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setW(tw * (e.deltaY < 0 ? 1.12 : 1 / 1.12)); } }, { passive: false });
  const cur = grid.children[curIdx]; if (cur) cur.scrollIntoView({ block: 'center' });
}

// ───────────────────────── Einstellungen ─────────────────────────
function settingsDialog() {
  let secN = 0;                        // Abschnitte zählen sich selbst durch
  const sec = (n, title, ...kids) => el('div', { class: 'section' }, el('h5', null, el('span', { class: 'n' }, String(++secN)), title), kids);
  // Testfeld
  const cv = el('canvas'), meter = el('span', { class: 'meter' }, 'Druck –');
  const pad = el('div', { class: 'testpad' }, cv, el('span', { class: 'hint' }, 'Testfeld – hier mit dem S Pen schreiben'), meter);
  let pts = null, done = [];
  const draw = () => {
    const r = pad.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(r.width * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, r.width, r.height); c.fillStyle = '#1a1a1a';
    const o = { size: T.penSize * 2.1, thinning: S.thinning, smoothing: 0.5, streamline: S.streamline, simulatePressure: false };
    for (const raw of done.concat(pts ? [pts] : [])) c.fill(outlinePath(PF.getStroke(raw.map(p => [p[0], p[1], Math.pow(p[2], gamma())]), Object.assign({ last: raw !== pts }, o))));
  };
  pad.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; pad.setPointerCapture(e.pointerId); pts = []; e.preventDefault(); });
  pad.addEventListener('pointermove', e => {
    if (!pts) return; const r = pad.getBoundingClientRect();
    for (const ev of samplesOf(e)) pts.push([ev.clientX - r.left, ev.clientY - r.top, e.pointerType === 'pen' ? clamp(ev.pressure || 0, 0.02, 1) : 0.5]);
    meter.textContent = 'Druck ' + Math.round((e.pointerType === 'pen' ? e.pressure : 0.5) * 100) + ' %' + keyNote(e); draw();
  });
  // Zeigt, ob die Seitentaste erkannt wird (auch beim Schweben über dem Feld).
  const keyNote = e => { const m = penMode(e); return ' · Taste: ' + (m === 2 ? 'Doppelklick (Auswahl)' : m === 1 ? 'gehalten (Radierer)' : '–'); };
  pad.addEventListener('pointermove', e => { if (!pts && e.pointerType === 'pen') meter.textContent = 'Stift schwebt' + keyNote(e); });
  let sd;
  const reopen = () => { sd.close(); settingsDialog(); };
  const profList = () => {
    const list = profiles();
    return el('div', null,
      list.length ? list.map(p => el('div', { class: 'profrow' },
        el('button', { class: 'choice' + (S.profile === p.name ? ' on' : ''), onclick: () => { applyProfile(p); reopen(); } }, p.name),
        el('span', { class: 'note' }, 'Druck ' + Math.round(p.s.thinning * 100) + ' % · Stift ' + p.t.penSize.toFixed(1) + ' pt · Bleistift ' + p.t.pcSize.toFixed(1) + ' pt'),
        el('span', { style: { flex: 1 } }),
        el('button', { class: 'ib sm', 'aria-label': 'Mit aktuellen Werten überschreiben', title: 'Mit aktuellen Werten überschreiben', onclick: () => { saveProfile(p.name); S.profile = p.name; saveS(); toast('Profil „' + p.name + '“ aktualisiert.'); reopen(); } }, icon('save')),
        el('button', { class: 'ib sm', 'aria-label': 'Profil löschen', title: 'Profil löschen', onclick: () => { LS.set('heft.profiles', profiles().filter(x => x.name !== p.name)); reopen(); } }, icon('trash'))))
        : el('p', { class: 'note', style: { margin: '0 0 10px' } }, 'Noch kein Profil gespeichert.'),
      el('button', { class: 'btn', style: { marginTop: '8px' }, onclick: async () => { const n = await promptBox('Profil speichern', 'Name (z. B. Mitschrift, Skizze, Fein)', '', 'Speichern'); if (n) { saveProfile(n); S.profile = n; saveS(); reopen(); } } }, icon('plus'), 'Aktuelle Einstellungen als Profil speichern …'),
      el('p', { class: 'note' }, 'Ein Profil merkt sich Druckempfindlichkeit, Druckkurve, Glättung sowie Stärken und Bleistift-Werte. Umschalten geht auch im Stift- und Bleistiftmenü.'));
  };
  const end = () => { if (pts) { if (pts.length) done.push(pts); if (done.length > 12) done.shift(); pts = null; draw(); } };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  const ends = (a, b) => el('div', { class: 'sliderrow ends', style: { marginTop: '-12px', justifyContent: 'space-between' } }, el('span', null, a), el('span', null, b));
  // Erscheinungsbild: wirkt nur auf die Oberfläche (CSS-Variablen in theme.js), nicht auf Seiten und PDF-Export.
  const look = () => {
    const TH = window.Theme, t = TH.compute(S), set = fn => { fn(); saveS(); TH.apply(S); reopen(); };
    const accents = PEN_COLORS.concat(['#9db4f0', '#f0b35a', '#7fd4b0']).filter(c => TH.contrast(c, t.paper) >= 3);
    if (!accents.includes(t.accent)) accents.unshift(t.accent);
    return [
      el('div', { class: 'lab' }, 'Darstellung'),
      choiceRow([['system', 'wie System'], ['light', 'Hell'], ['dark', 'Dunkel']], S.theme || 'system', v => set(() => { S.theme = v; })),
      el('div', { class: 'lab', style: { marginTop: '12px' } }, 'Akzentfarbe'),
      colorGrid(accents, t.accent, c => set(() => { S.accent = c; })),
      el('button', { class: 'btn ghost', style: { paddingLeft: 0 }, onclick: () => colorPicker(t.accent, c => {
        if (TH.contrast(c, t.paper) < 3) { toast('Diese Farbe hebt sich zu wenig vom Hintergrund ab.'); return; }
        set(() => { S.accent = c; });
      }) }, icon('plus'), 'Eigene Akzentfarbe …'),
      el('div', { class: 'lab', style: { marginTop: '8px' } }, 'Hintergrundton (' + (t.mode === 'dark' ? 'dunkle' : 'helle') + ' Darstellung)'),
      colorGrid(TH.TONES[t.mode], t.paper, c => set(() => { S[t.mode === 'dark' ? 'bgDark' : 'bgLight'] = c; })),
      el('div', { class: 'lab', style: { marginTop: '12px' } }, 'Schrift der Oberfläche'),
      choiceRow([['cm', 'Computer Modern'], ['system', 'Systemschrift']], S.uiFont || 'cm', v => set(() => { S.uiFont = v; })),
      el('button', { class: 'btn', style: { marginTop: '12px' }, onclick: () => set(() => { for (const k of ['theme', 'accent', 'bgLight', 'bgDark', 'uiFont']) delete S[k]; }) }, 'Auf Standard zurücksetzen'),
      el('p', { class: 'note' }, 'Gilt nur für die Oberfläche. Seiten, Papierfarben und der PDF-Export bleiben unverändert.')];
  };
  const body = el('div', null,
    sec('', 'Erscheinungsbild', look()),
    sec('', 'Farbpaletten', paletteSection(null, null, () => reopen()),
      el('p', { class: 'note' }, 'Paletten erscheinen in den Fenstern von Stift, Bleistift, Textmarker und Text; die ersten fünf Farben der aktiven Palette sind die Schnellfarben in der Werkzeugleiste.')),
    sec('1', 'Druckstärke des S Pen',
      el('div', { class: 'lab' }, 'Druckempfindlichkeit'),
      slider(0, 1, 0.05, S.thinning, v => Math.round(v * 100) + ' %', v => { S.thinning = v; saveS(); draw(); }),
      ends('gleichmäßiger Strich', 'starker Unterschied dünn/dick'),
      el('div', { class: 'lab' }, 'Druckkurve'),
      slider(-1, 1, 0.05, S.curve, v => (v > 0 ? '+' : '') + v.toFixed(2), v => { S.curve = v; saveS(); draw(); }),
      ends('fester Druck nötig', 'leichter Druck genügt'),
      el('div', { class: 'lab' }, 'Glättung'),
      slider(0, 0.8, 0.05, S.streamline, v => Math.round(v * 100) + ' %', v => { S.streamline = v; saveS(); draw(); }),
      ends('direkt', 'ruhiger Strich'),
      pad,
      el('p', { class: 'note' }, 'Die Werte gelten für neue Striche; bereits Geschriebenes bleibt unverändert.')),
    sec('2', 'Profile', profList()),
    sec('3', 'Eingabe',
      check('Mit dem Finger zeichnen', 'Aus: Finger verschiebt und zoomt, nur der Stift schreibt (Handballen wird ignoriert).', S.fingerDraw, v => { S.fingerDraw = v; saveS(); }),
      check('Seitentaste des S Pen benutzen', 'Taste halten und aufsetzen: radieren. Taste doppelt klicken, beim zweiten Mal halten und aufsetzen: auswählen. Das Testfeld oben zeigt, was erkannt wird.', S.penButton, v => { S.penButton = v; saveS(); }),
      check('Gerade Linie durch Halten', 'Stift am Ende eines geraden Strichs kurz ruhig halten.', S.holdLine, v => { S.holdLine = v; saveS(); }),
      check('Radierer löscht auch getippten Text', 'Aus: Textfelder lassen sich nur mit dem Auswahlwerkzeug oder durch Leeren löschen.', !!S.eraseText, v => { S.eraseText = v; saveS(); }),
      el('div', { class: 'lab', style: { marginTop: '10px' } }, 'Form der Auswahl (gilt überall)'),
      choiceRow([['rect', 'Rechteck'], ['lasso', 'Freiform']], S.selShape, v => { S.selShape = v; saveS(); })),
    sec('4', 'Schreibgeräusch',
      choiceRow([['off', 'Aus'], ['pc', 'Nur Bleistift'], ['all', 'Alle Stifte']], S.sound || 'off', v => { S.sound = v; saveS(); }),
      el('div', { class: 'lab', style: { marginTop: '10px' } }, 'Lautstärke'),
      slider(0.05, 1, 0.05, S.soundVol == null ? 0.5 : S.soundVol, v => Math.round(v * 100) + ' %', v => { S.soundVol = v; saveS(); }),
      el('p', { class: 'note' }, 'Ein leises Kratzen wie Graphit auf Papier; je schneller du schreibst, desto lauter und heller. Die Medienlautstärke des Tablets muss an sein.')),
    sec('5', 'Anzeige',
      check('Bildschirm beim Schreiben anlassen', null, S.keepOn, v => { S.keepOn = v; saveS(); if (NATIVE && NATIVE.keepScreenOn) NATIVE.keepScreenOn(v); })),
    HK.settings ? sec('', 'GitHub-Sync', HK.settings(() => reopen())) : null);
  sd = modal('Einstellungen', body, [{ label: 'Fertig', kind: 'primary' }], 'wide');
  requestAnimationFrame(draw);
}

// ───────────────────────── Ordner (z. B. Uni › 3. Semester) ─────────────────────────
const SEP = '\u0001';
const pkey = p => (p || []).join(SEP);
const pname = p => (p || []).join(' › ');
const isUnder = (p, f) => (p || []).length >= f.length && f.every((x, i) => p[i] === x);
let FOLDERS = [];
const lsFolders = () => LS.get('heft.folders', []);
function folderList(nbs) {
  const m = new Map();
  const add = p => { for (let i = 1; i <= (p || []).length; i++) m.set(pkey(p.slice(0, i)), p.slice(0, i)); };
  lsFolders().forEach(add); nbs.forEach(n => add(n.path));
  return [...m.values()].sort((a, b) => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = a[i].localeCompare(b[i], 'de', { numeric: true }); if (c) return c; }
    return a.length - b.length;
  });
}
function promptBox(title, label, value, okLabel) {
  return new Promise(res => {
    let done = false;
    const inp = el('input', { type: 'text', value: value || '', maxlength: 40, autocomplete: 'off' });
    const o = modal(title, el('label', { class: 'field' }, el('span', null, label), inp), [{ label: 'Abbrechen' }, {
      label: okLabel || 'OK', kind: 'primary', run() { const v = inp.value.trim(); if (!v) { inp.focus(); return false; } done = true; res(v); },
    }]);
    const c = o.close; o.close = () => { c(); if (!done) res(null); };
    setTimeout(() => inp.focus(), 60);
  });
}
async function addFolder(parent) {
  const name = await promptBox(parent.length ? W.folder + ' in „' + pname(parent) + '“' : 'Neuer ' + W.folder, 'Name', '', 'Anlegen');
  if (!name) return;
  makeFolder(parent.concat([name]));
}
function makeFolder(path) {
  const l = lsFolders(); l.push(path); LS.set('heft.folders', l);
  const c = new Set(LS.get('heft.collapsed', [])); for (let i = 1; i <= path.length; i++) c.delete(pkey(path.slice(0, i))); LS.set('heft.collapsed', [...c]);
  showHome();
}
// Benennt einen Ordner um bzw. löst ihn auf (to = übergeordneter Pfad); Inhalt wandert mit.
async function moveFolder(from, to, keep) {
  const ops = [];
  for (const n of await DB.all('notebooks')) if (isUnder(n.path, from)) { n.path = to.concat(n.path.slice(from.length)); ops.push({ s: 'notebooks', v: n }); }
  if (ops.length) await DB.batch(ops);
  const l = lsFolders().filter(p => pkey(p) !== pkey(from)).map(p => isUnder(p, from) ? to.concat(p.slice(from.length)) : p).filter(p => p.length);
  if (keep) l.push(to);
  const fo = fopts(), fn = {};
  for (const k in fo) {
    const pth = k.split(SEP);
    if (!isUnder(pth, from)) { fn[k] = fo[k]; continue; }
    DB.del('merged', k).catch(() => {});
    if (pth.length === from.length && !keep) continue;                       // aufgelöster Ordner
    fn[pkey(to.concat(pth.slice(from.length)))] = { merge: !!fo[k].merge };
  }
  LS.set('heft.folderopts', fn);
  LS.set('heft.folders', l); showHome();
}

// ───────────────────────── Hefte: anlegen, öffnen, Übersicht ─────────────────────────
// Neuer Eintrag: fragt nur den Titel ab (Vorschlag: heutiges Datum); Farbe, Vorlage und Papier kommen vom
// zuletzt angelegten Eintrag im selben Ordner. Bestehender Eintrag: „Eintrag bearbeiten“.
async function notebookDialog(nb, after, defPath) {
  const isNew = !nb;
  if (isNew && !defPath && !FOLDERS.length) { toast('Lege zuerst einen ' + W.folder + ' an – ' + W.entries + ' liegen immer in einem ' + W.folder + '.'); return; }
  const all = isNew ? await DB.all('notebooks') : [];
  const inherit = path => {
    const last = all.filter(n => pkey(n.path) === pkey(path)).sort((x, y) => (y.created || 0) - (x.created || 0))[0];
    return last ? { color: last.color, fmt: last.fmt, tpl: last.tpl, bg: last.bg, ml: last.ml, mlc: last.mlc } : { color: NB_COLORS[0], fmt: 'a4p', tpl: 'grid' };
  };
  const d = nb ? { name: nb.name, color: nb.color, fmt: nb.fmt, tpl: nb.tpl, path: nb.path || [], head: !!nb.head, headDate: !!nb.headDate }
    : Object.assign({ name: isoDate() + ' ', path: defPath || FOLDERS[0], head: true, headDate: true }, inherit(defPath || FOLDERS[0]));
  // Überschrift (A9): für Neues an, für Vorhandenes aus; nur auf einer leeren ersten Seite.
  let frontPage = false;
  const pdfFirst = !isNew && nb.pages[0] && nb.pages[0].k === 'p';
  const dateChk = check('Datum darunter', null, d.headDate, v => { d.headDate = v; });
  dateChk.hidden = !d.head;
  const frontBtn = el('button', { class: 'btn', onclick: () => { frontPage = !frontPage; frontBtn.classList.toggle('primary', frontPage); frontBtn.lastChild.textContent = frontPage ? 'Leere Titelseite wird vorangestellt' : 'Leere Titelseite voranstellen'; } }, icon('blank'), 'Leere Titelseite voranstellen');
  const pdfNote = el('div', { hidden: !(pdfFirst && d.head), style: { margin: '4px 0 12px' } },
    el('p', { class: 'note', style: { margin: '0 0 8px' } }, 'Erste Seite ist eine PDF-Seite – die Überschrift erscheint, sobald eine leere Seite vorn steht.'), frontBtn);
  const headBox = el('div', { style: { margin: '-6px 0 12px' } },
    check('Titel als Überschrift auf der ersten Seite', null, d.head, v => { d.head = v; dateChk.hidden = !v; pdfNote.hidden = !(pdfFirst && v); }), dateChk, pdfNote);
  let touched = false;
  const sel = el('select', { class: 'sel' }, !isNew && !d.path.length ? el('option', { value: '' }, '– kein ' + W.folder + ' –') : null);
  for (const f of FOLDERS) sel.append(el('option', { value: pkey(f), selected: pkey(f) === pkey(d.path) }, pname(f)));
  const more = el('div', { hidden: isNew });
  const fillMore = () => {
    more.textContent = '';
    more.append(
      el('div', { class: 'field' }, el('span', null, 'Kennfarbe'), colorGrid(NB_COLORS, d.color, c => { d.color = c; touched = true; })),
      el('div', { class: 'field' }, el('span', null, 'Standardvorlage für neue Seiten'), tplRow(d.tpl, k => { d.tpl = k; touched = true; })));
    if (isNew) more.append(el('div', { class: 'field' }, el('span', null, 'Seitenformat'), choiceRow([['a4p', 'A4 hoch'], ['a4l', 'A4 quer']], d.fmt, v => { d.fmt = v; touched = true; })));
  };
  fillMore();
  sel.addEventListener('change', () => {
    d.path = sel.value ? sel.value.split(SEP) : [];
    if (isNew && !touched) { Object.assign(d, { bg: undefined, ml: undefined, mlc: undefined }, inherit(d.path)); fillMore(); }
  });
  const name = el('input', { type: 'text', value: d.name, placeholder: 'z. B. 2026-10-12 Vorlesung 1', maxlength: 60, autocomplete: 'off' });
  const folderField = FOLDERS.length ? el('label', { class: 'field' }, el('span', null, W.folder), sel) : null;
  const moreBtn = isNew ? el('button', { class: 'btn ghost', style: { paddingLeft: 0 }, onclick: () => { more.hidden = false; moreBtn.hidden = true; } }, 'Mehr …') : null;
  const body = el('div', null,
    el('label', { class: 'field' }, el('span', null, 'Titel'), name),
    headBox,
    isNew && defPath ? el('p', { class: 'note', style: { margin: '-6px 0 12px' } }, 'in „' + pname(defPath) + '“') : folderField,
    moreBtn, more);
  modal(isNew ? 'Neuer ' + W.entry : W.entry + ' bearbeiten', body, [{ label: 'Abbrechen' }, {
    label: isNew ? 'Anlegen' : 'Übernehmen', kind: 'primary', async run() {
      d.name = name.value.trim(); if (!d.name) { name.focus(); return false; }
      if (isNew) {
        const n = { id: uid(), name: d.name, color: d.color, fmt: d.fmt, tpl: d.tpl, path: d.path, created: Date.now(), modified: Date.now(), pos: 0, pages: [], head: d.head, headDate: d.headDate };
        const pg = { id: uid(), k: 'b', tpl: d.tpl, w: d.fmt === 'a4l' ? A4.h : A4.w, h: d.fmt === 'a4l' ? A4.w : A4.h };
        for (const k of ['bg', 'ml', 'mlc']) if (d[k]) { n[k] = d[k]; pg[k] = d[k]; }
        n.pages.push(pg);
        await DB.put('notebooks', n);
        if (after) after(n); else openNotebook(n.id);
      } else {
        Object.assign(nb, { name: d.name, color: d.color, tpl: d.tpl, path: d.path, head: d.head, headDate: d.headDate });
        const front = frontPage && d.head && pdfFirst;
        if (NB && NB.id === nb.id) {
          if (front) doOp(insertOp(0, [newBlank(NB.tpl)]), 0);
          touchNb(); buildBar(); buildPages(); updateCurrent(true);
        } else {
          if (front) { const b = { id: uid(), k: 'b', tpl: nb.tpl || 'grid', w: nb.fmt === 'a4l' ? A4.h : A4.w, h: nb.fmt === 'a4l' ? A4.w : A4.h }; for (const k of ['bg', 'ml', 'mlc']) if (nb[k]) b[k] = nb[k]; nb.pages.unshift(b); }
          nb.modified = Date.now(); await DB.put('notebooks', nb); showHome();
        }
      }
    },
  }]);
  if (isNew) setTimeout(() => { name.focus(); const n = name.value.length; try { name.setSelectionRange(n, n); } catch (e) { /* egal */ } }, 60);
}
async function openNotebook(id, pos) {
  closeAll();
  if (HK.beforeOpen) { try { await HK.beforeOpen(id); } catch (e) { /* ohne Netz lokal öffnen */ } }
  const nb = await DB.get('notebooks', id); if (!nb) { toast(W.entry + ' nicht gefunden.'); return; }
  NB = nb; P.clear(); dirtyPages.clear(); deadPages.clear(); nbDirty = false; undoStack = []; redoStack = [];
  const ids = new Set(nb.pages.map(p => p.id)), gc = [];
  inkB.clear(); nb.ink = 0;
  for (const r of await DB.byNb('pages', id)) {
    if (ids.has(r.id)) { P.set(r.id, r.strokes); const z = itemsBytes(r.strokes); inkB.set(r.id, z); nb.ink += z; }
    else gc.push({ s: 'pages', del: true, k: r.id });
  }
  const used = new Set(nb.pages.map(p => p.src).filter(Boolean));
  for (const k of await DB.keysByNb('sources', id)) if (!used.has(k)) { gc.push({ s: 'sources', del: true, k }, { s: 'text', del: true, k }); IDX = null; }
  if (gc.length) DB.batch(gc).catch(() => {});
  if (!nb.pages.length) nb.pages.push(newBlank(nb.tpl));
  $('#home').hidden = true; $('#editor').hidden = false;
  zoom = 1; curIdx = clamp(pos != null ? pos : nb.pos || 0, 0, nb.pages.length - 1);
  { const ty = {}; for (const pg of nb.pages) { const t = strokesOf(pg.id).filter(x => x.t === 'x').map(x => x.text).join(' \n '); if (t) ty[pg.id] = t.replace(/\s+/g, ' '); } typedSaved = JSON.stringify(ty); }
  try { const fs = new Set(); for (const a of P.values()) for (const it of a) if (it.t === 'x') fs.add(xFont(it, 20)); await Promise.all([...fs].map(f => document.fonts.load(f).catch(() => {}))); } catch (e) { /* Ersatzschrift */ }
  if (nb.head && document.fonts && document.fonts.load) { try { await document.fonts.load('17px ' + HEAD_FONT); } catch (e) { /* dann mit Ersatzschrift */ } }
  buildBar(); computeBase(); applyZoom(); scroller.scrollTop = 0; scroller.scrollLeft = 0;
  buildPages(null);
  if (curIdx > 0) scrollToPage(curIdx);
  updateCurrent(true);
  if (NATIVE && NATIVE.keepScreenOn) NATIVE.keepScreenOn(!!S.keepOn);
}
async function deleteNotebook(nb) {
  if (!await confirmBox(W.entry + ' löschen', '„' + nb.name + '“ mit allen ' + nb.pages.length + ' Seiten endgültig löschen? Das lässt sich nicht rückgängig machen.', 'Löschen', true)) return;
  const ops = [{ s: 'notebooks', del: true, k: nb.id }];
  for (const k of await DB.keysByNb('pages', nb.id)) ops.push({ s: 'pages', del: true, k });
  for (const k of await DB.keysByNb('sources', nb.id)) ops.push({ s: 'sources', del: true, k }, { s: 'text', del: true, k });
  ops.push({ s: 'text', del: true, k: 't:' + nb.id });
  await DB.batch(ops); IDX = null; showHome();
}
// ───────────────────────── Suche ─────────────────────────
// Gleiche Länge wie das Original (Zeichen für Zeichen), damit Fundstellen im Originaltext markiert werden können.
const norm = s => String(s || '').replace(/[A-Z\u0080-￿]/g, c => { const l = c.toLowerCase().normalize('NFD')[0]; return l && l.length === 1 ? l : c; });
const WORD = /[\p{L}\p{N}]{3,}/gu;
const isW = c => /[\p{L}\p{N}]/u.test(c);
let IDX = null, indexing = null;
async function loadIndex() {
  if (IDX) return IDX;
  const docs = new Map(), vocab = new Map();
  for (const r of await DB.all('text')) {
    const n = r.pages.map(norm);
    docs.set(r.id, { raw: r.pages, n, typed: r.typed || null, ablage: r.ablage || null, ext: r.ext || null });
    if (r.typed) for (const k in r.typed) for (const w of norm(r.typed[k]).match(WORD) || []) vocab.set(w, (vocab.get(w) || 0) + 1);
    for (const t of n) for (const w of t.match(WORD) || []) vocab.set(w, (vocab.get(w) || 0) + 1);
  }
  return (IDX = { docs, vocab });
}
// Liest den Text von PDF-Dateien nach, die vor Einführung der Suche eingefügt wurden.
function ensureIndex(progress) {
  if (indexing) return indexing;
  indexing = (async () => {
    const have = new Set(await DB.keys('text')), todo = (await DB.keys('sources')).filter(k => !have.has(k));
    let k = 0;
    for (const id of todo) {
      if (progress) progress(k, todo.length);
      k++;
      const s = await DB.get('sources', id); if (!s) continue;
      let pages = [];
      try {
        const doc = await PDFJS.getDocument({ data: new Uint8Array(s.data), isEvalSupported: false, cMapUrl: 'lib/cmaps/', cMapPacked: true, standardFontDataUrl: 'lib/standard_fonts/' }).promise;
        pages = await extractText(doc); doc.destroy();
      } catch (e) { /* nicht lesbar → ohne Text */ }
      await DB.put('text', { id, nb: s.nb, pages }); IDX = null;
    }
    return todo.length;
  })();
  indexing.then(() => { indexing = null; }, () => { indexing = null; });
  return indexing;
}
// Damerau-Levenshtein-Abstand mit Abbruch, sobald max überschritten ist (für Tippfehler).
function editDist(a, b, max) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let p2 = null, p1 = [];
  for (let j = 0; j <= lb; j++) p1[j] = j;
  for (let i = 1; i <= la; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= lb; j++) {
      let v = Math.min(p1[j] + 1, cur[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      cur[j] = v; if (v < best) best = v;
    }
    if (best > max) return max + 1;
    p2 = p1; p1 = cur;
  }
  return p1[lb];
}
// Bewertet einen Begriff in einem Text: ganzes Wort > Wortanfang > Wortteil; Häufigkeit zählt gedämpft mit.
function matchTerm(text, term) {
  let best = null;
  for (const [alt, wgt] of term.alts) {
    let pos = text.indexOf(alt), n = 0, q = 0; const first = pos;
    while (pos >= 0 && n < 40) {
      n++;
      const a = pos === 0 || !isW(text[pos - 1]), b = pos + alt.length >= text.length || !isW(text[pos + alt.length]);
      q = Math.max(q, a && b ? 3 : a ? 2 : 1);
      pos = text.indexOf(alt, pos + alt.length);
    }
    if (n) { const sc = (q + Math.log2(1 + n) * 0.5) * wgt; if (!best || sc > best.sc) best = { sc, pos: first }; }
  }
  return best;
}
function snippet(raw, n, pos, terms) {
  const a = Math.max(0, pos - 55), b = Math.min(raw.length, pos + 130), marks = [];
  for (const term of terms) for (const [alt] of term.alts) { let p = n.indexOf(alt, a); while (p >= 0 && p < b) { marks.push([p, Math.min(b, p + alt.length)]); p = n.indexOf(alt, p + alt.length); } }
  marks.sort((x, y) => x[0] - y[0]);
  const out = [a > 0 ? '… ' : '']; let c = a;
  for (const [s, e] of marks) { if (s < c) continue; out.push(raw.slice(c, s), el('mark', null, raw.slice(s, e))); c = e; }
  out.push(raw.slice(c, b) + (b < raw.length ? ' …' : ''));
  return out;
}
// Mehrere Wörter = alle müssen vorkommen; "…" = wörtliche Wortfolge; Groß-/Kleinschreibung und Akzente egal;
// findet ein Wort nichts, werden ähnlich geschriebene Wörter aus dem Bestand genommen (Tippfehler).
async function searchAll(q, list) {
  const ix = await loadIndex(), nq = norm(q).trim(), terms = [];
  // Umlaute: „strömung“ findet auch „stroemung“ und umgekehrt, „ß“ auch „ss“.
  const UML = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' };
  q.toLowerCase().replace(/"([^"]+)"|(\S+)/g, (m, a, b) => {
    const raw = (a || b).replace(/"/g, '').trim(), t = norm(raw); if (!t) return '';
    const alts = [[t, 1]], add = v => { if (v && !alts.some(x => x[0] === v)) alts.push([v, 0.95]); };
    add(norm(raw.replace(/[äöüß]/g, c => UML[c])));
    add(t.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'));
    add(t.replace(/ss/g, 'ß'));
    terms.push({ t, alts, phrase: !!a });
    return '';
  });
  if (!terms.length) return null;
  const nbs = list.map(nb => ({ nb, n: norm(nb.name + ' ' + pname(nb.path)) }));
  const srcs = [];
  for (const x of nbs) { const seen = new Map(); x.nb.pages.forEach((p, i) => { if (!p.src) return; let s = seen.get(p.src); if (!s) { seen.set(p.src, s = { nb: x.nb, ctx: x.n, name: p.sn || 'PDF', n: norm(p.sn), i, cnt: 0 }); srcs.push(s); } s.cnt++; }); }
  const fuzzy = [];
  for (const term of terms) {
    if (term.phrase || term.t.length < 4) continue;
    const has = s => term.alts.some(a => s.includes(a[0]));
    let found = nbs.some(x => has(x.n)) || srcs.some(x => has(x.n));
    if (!found) for (const d of ix.docs.values()) { if (d.n.some(has) || (d.typed && Object.values(d.typed).some(v => has(norm(v))))) { found = true; break; } }
    if (found) continue;
    const max = term.t.length >= 11 ? 3 : term.t.length >= 7 ? 2 : 1, cand = new Map(), words = new Map(ix.vocab);
    for (const x of nbs.concat(srcs)) for (const w of x.n.match(WORD) || []) words.set(w, (words.get(w) || 0) + 5);
    for (const [w, c] of words) {
      if (w.length < term.t.length - max) continue;
      const cut = w.length > term.t.length + max ? w.slice(0, term.t.length) : w, d = editDist(term.t, cut, max);
      if (d <= max) { const o = cand.get(cut); if (!o || o[0] > d) cand.set(cut, [d, c + (o ? o[1] : 0), w]); else o[1] += c; }
    }
    const top = [...cand.entries()].sort((a, b) => a[1][0] - b[1][0] || b[1][1] - a[1][1]).slice(0, 6);
    if (top.length) { term.alts = top.map(([w, v]) => [w, v[0] === 1 ? 0.7 : 0.5]); fuzzy.push(top[0][1][2]); }
  }
  const res = { nbs: [], docs: [], pages: [], fuzzy, terms };
  for (const x of nbs) { let sc = 0, ok = true; for (const term of terms) { const m = matchTerm(x.n, term); if (!m) { ok = false; break; } sc += m.sc; } if (ok) res.nbs.push({ nb: x.nb, sc }); }
  for (const s of srcs) {
    let sc = 0, own = 0, ok = true;
    for (const term of terms) { let m = matchTerm(s.n, term); if (m) { own++; sc += m.sc; } else { m = matchTerm(s.ctx, term); if (!m) { ok = false; break; } sc += 0.3; } }
    if (ok && own) res.docs.push({ nb: s.nb, i: s.i, name: s.name, cnt: s.cnt, sc });
  }
  for (const x of nbs) {                             // getippter Text auf den Seiten
    const td = ix.docs.get('t:' + x.nb.id); if (!td || !td.typed) continue;
    x.nb.pages.forEach((p, i) => {
      const raw = td.typed[p.id]; if (!raw) return;
      const t = norm(raw); let sc = 0, first = -1;
      for (const term of terms) { let m = matchTerm(t, term); if (m) { sc += m.sc; if (first < 0) first = m.pos; } else { m = matchTerm(x.n, term); if (!m) return; sc += 0.3; } }
      if (first < 0) return;
      res.pages.push({ nb: x.nb, i, pg: p, sc: sc + 0.5, raw, n: t, pos: first, typed: true });
    });
  }
  for (const x of nbs) x.nb.pages.forEach((p, i) => {
    if (p.k !== 'p') return;
    const d = ix.docs.get(p.src), t = d && d.n[p.n]; if (!t) return;
    const ctx = x.n + ' ' + norm(p.sn);
    let sc = 0, inText = 0, first = -1, lo = Infinity, hi = -1;
    for (const term of terms) {
      let m = matchTerm(t, term);
      if (m) { inText++; sc += m.sc; if (first < 0) first = m.pos; lo = Math.min(lo, m.pos); hi = Math.max(hi, m.pos); }
      else { m = matchTerm(ctx, term); if (!m) return; sc += 0.3; }
    }
    if (!inText) return;
    if (terms.length > 1 && inText === terms.length) { sc += 2 / (1 + (hi - lo) / 60); if (t.includes(nq)) sc += 4; }
    res.pages.push({ nb: x.nb, i, pg: p, sc, raw: d.raw[p.n], n: t, pos: first });
  });
  const by = (a, b) => b.sc - a.sc;
  res.nbs.sort(by); res.docs.sort(by); res.pages.sort(by);
  res.total = res.pages.length; res.pages = res.pages.slice(0, 80); res.ix = ix; res.nq = nq;
  return res;
}

// ───────────────────────── Startseite ─────────────────────────
let homeTok = 0, clockT = 0, homeQ = '', homeSearchClose = null;
// Rechnet für ältere Hefte einmalig die Größe nach (PDF-Dateien + Notizen).
async function fillSizes(list, tok, done) {
  for (const nb of list) {
    if (nbSize(nb) != null && !needsHash(nb)) continue;
    try {
      const ss = {}, sh = {}; let ink = 0;
      for (const k of await DB.keysByNb('sources', nb.id)) { const s = await DB.get('sources', k); if (s) { ss[k] = s.data.byteLength; const h = await sha256(s.data); if (h) sh[k] = h; } }
      for (const p of await DB.byNb('pages', nb.id)) ink += itemsBytes(p.strokes);
      if (tok !== homeTok || NB) return;
      const cur = await DB.get('notebooks', nb.id); if (!cur || NB) continue;
      cur.ss = Object.assign({}, cur.ss, ss); cur.sh = Object.assign({}, cur.sh, sh); cur.ink = ink; await DB.put('notebooks', cur);
      nb.ss = cur.ss; nb.sh = cur.sh; nb.ink = ink; done();
    } catch (e) { /* Größe bleibt offen */ }
  }
}
async function showHome() {
  closeAll();
  commitText();
  if (stroke) finishStroke(false);
  clearSel();
  const wasOpen = !!NB;
  await flushSave();
  if (io) io.disconnect();
  for (const v of views) releaseView(v);
  views = []; pagesEl.textContent = ''; closeDocs(); NB = null; P.clear(); inkB.clear();
  if (NATIVE && NATIVE.keepScreenOn) NATIVE.keepScreenOn(false);
  const tok = ++homeTok;
  const home = $('#home'); $('#editor').hidden = true; home.hidden = false;
  const list = (await DB.all('notebooks')).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  if (tok !== homeTok) return;
  FOLDERS = folderList(list);
  const collapsed = new Set(LS.get('heft.collapsed', []));
  const menuOf = (anchor, items) => {
    let o;
    o = popover(anchor, el('div', { class: 'menu' }, items.map(([ic, label, fn, cls]) => el('button', { class: cls || '', onclick: () => { o.close(); fn(); } }, icon(ic), label))));
  };
  const nbMenu = nb => e => menuOf(e.currentTarget, [
    ['exp', 'Als PDF exportieren …', async () => { await openNotebook(nb.id); exportDialog(); }],
    ['save', 'Als .heft-Datei sichern', () => backupNotebook(nb.id)],
    ['edit', 'Umbenennen, Ordner, Farbe …', () => notebookDialog(nb)],
    ['trash', W.entry + ' löschen', () => deleteNotebook(nb), 'danger']]);
  const addRow = (f, depth) => el('li', { class: 'addrow', style: { paddingLeft: depth * 30 + 'px' } },
    el('button', { onclick: () => notebookDialog(null, null, f) }, '+ ' + W.entry + ' in „' + f[f.length - 1] + '“'),
    el('button', { onclick: () => addFolder(f) }, '+ ' + W.folder + ' in „' + f[f.length - 1] + '“'));
  const nbRow = (nb, depth) => el('li', { style: { paddingLeft: depth * 30 + 'px' } },
    el('button', { class: 'entry', onclick: () => openNotebook(nb.id) },
      el('span', { class: 'mark', style: { background: nb.color } }),
      el('span', { class: 'name' }, nb.name), el('span', { class: 'dots' }),
      el('span', { class: 'meta' }, fmtDT(nb.modified)), el('span', { class: 'pp' }, nb.pages.length + ' S.'),
      el('span', { class: 'size' }, fmtSize(nbSize(nb))), HK.rowBadge ? HK.rowBadge(nb) : null),
    el('button', { class: 'ib', 'aria-label': 'Menü', onclick: nbMenu(nb) }, icon('more')));

  const body = el('div', { class: 'homebody' }), stats = el('p', { class: 'stats' });
  let flipped = null;                 // Ordner, der gerade umgeklappt wurde (für die Drehung des Pfeils)
  // Antippen der Gesamt-PDF: bei Bedarf neu bauen, dann speichern oder teilen wie beim normalen Export.
  async function openMerged(f) {
    const bytes = await mergedPdf(f, list, false);
    if (tok !== homeTok || NB) return;
    renderToc();
    if (!bytes) return;
    const o = fopts()[pkey(f)] || {}, name = safeName(f[f.length - 1]) + ' gesamt ' + isoDate() + '.pdf';
    const go = async how => { try { await deliver(bytes, name, 'application/pdf', how); } catch (e) { toast('Export fehlgeschlagen: ' + (e && e.message)); return false; } };
    modal('Gesamt-PDF „' + f[f.length - 1] + '“', el('div', null,
      el('p', { style: { margin: '4px 0' } }, o.pages + ' Seiten · ' + fmtSize(o.size) + ' · Stand ' + fmtDT(o.built)),
      el('p', { class: 'note' }, 'Alle ' + W.entries + ' dieses Ordners hintereinander, mit einem Lesezeichen je ' + W.entry + '. Geschrieben wird weiterhin in den einzelnen ' + W.entries + 'n.')),
      [{ label: 'Abbrechen' }, { label: 'Teilen …', run: () => go('share') }, { label: 'Speichern …', kind: 'primary', run: () => go('save') }]);
  }
  const setStats = () => {
    let pages = 0; for (const nb of list) pages += nb.pages.length;
    const bytes = groupSize(list);
    stats.textContent = nEntries(list.length) + ' · ' + pages + (pages === 1 ? ' Seite · ' : ' Seiten · ') + (bytes == null ? 'Größe wird berechnet …' : fmtSize(bytes));
  };
  function renderToc() {
    const toc = el('ul', { class: 'toc' });
    for (const nb of list) if (!(nb.path || []).length) toc.append(nbRow(nb, 0));
    const cnt = [], pend = [];          // aufgeklappte Ordner, deren „+“-Zeile noch aussteht (kommt hinter allem darin)
    const flush = f => { while (pend.length && !(f && isUnder(f, pend[pend.length - 1]))) { pend.pop(); } };
    for (const f of FOLDERS) {
      flush(f);
      const d = f.length, key = pkey(f);
      cnt.length = d; cnt[d - 1] = (cnt[d - 1] || 0) + 1;
      if (f.some((x, i) => i > 0 && collapsed.has(pkey(f.slice(0, i))))) continue;
      const shut = collapsed.has(key), under = list.filter(n => isUnder(n.path, f)), total = under.length, num = cnt.join('.');
      const mg = fopts()[key] || {};
      // Pfeil: zugeklappt nach unten, aufgeklappt nach oben; nach einem Tipp dreht er sich sichtbar um.
      const chev = el('span', { class: 'chev' + ((key === flipped ? shut : !shut) ? ' open' : '') }, icon('chev'));
      if (key === flipped) { flipped = null; setTimeout(() => chev.classList.toggle('open', !shut), 30); }
      toc.append(el('li', { class: 'folder d' + Math.min(d, 3), style: { paddingLeft: (d - 1) * 30 + 'px' } },
        el('button', { class: 'entry', 'aria-expanded': shut ? 'false' : 'true', onclick: () => { if (shut) collapsed.delete(key); else collapsed.add(key); LS.set('heft.collapsed', [...collapsed]); flipped = key; renderToc(); } },
          el('span', { class: 'num' }, num), el('span', { class: 'name' }, f[d - 1]), chev, el('span', { class: 'fill' }),
          el('span', { class: 'meta' }, nEntries(total) + ' · ' + fmtSize(groupSize(under)))),
        el('button', { class: 'ib', 'aria-label': 'In „' + f[d - 1] + '“ anlegen', title: 'Hier anlegen', onclick: e => menuOf(e.currentTarget, [
          ['plus', 'Neuer ' + W.entry, () => notebookDialog(null, null, f)],
          ['copy', 'Neuer ' + W.folder, () => addFolder(f)],
          ['pdf', 'PDF als ' + W.entry + ' öffnen …', () => pickPdf('new', f)]]) }, icon('plus')),
        el('button', { class: 'ib', 'aria-label': 'Ordnermenü', onclick: e => menuOf(e.currentTarget, [
          ['plus', W.entry + ' in „' + f[d - 1] + '“', () => notebookDialog(null, null, f)],
          ['copy', W.folder + ' in „' + f[d - 1] + '“', () => addFolder(f)],
          ['pdf', 'PDF als ' + W.entry + ' öffnen …', () => pickPdf('new', f)],
          ['exp', (mg.merge ? '✓ ' : '') + W.entries + ' zu einer PDF zusammenfassen', () => {
            if (mg.merge) { setFopt(key, null); DB.del('merged', key).catch(() => {}); } else { setFopt(key, { merge: true }); collapsed.delete(key); LS.set('heft.collapsed', [...collapsed]); }
            renderToc();
          }],
          ...(mg.merge ? [['redo', 'Gesamt-PDF jetzt aktualisieren', async () => { await mergedPdf(f, list, true); renderToc(); }]] : []),
          ['edit', 'Ordner umbenennen', async () => { const n = await promptBox('Ordner umbenennen', 'Name', f[d - 1], 'Übernehmen'); if (n && n !== f[d - 1]) moveFolder(f, f.slice(0, -1).concat([n]), true); }],
          ...(d === 1 ? [['down', 'Alle aufklappen', () => { collapsed.clear(); LS.set('heft.collapsed', []); renderToc(); }],
            ['up', 'Alle zuklappen', () => { for (const x of FOLDERS) collapsed.add(pkey(x)); LS.set('heft.collapsed', [...collapsed]); renderToc(); }]] : []),
          ['trash', 'Ordner auflösen', async () => { if (await confirmBox('Ordner auflösen', '„' + pname(f) + '“ entfernen? ' + W.entries + ' und Unterordner darin bleiben erhalten und rücken eine Ebene nach oben.', 'Auflösen', true)) moveFolder(f, f.slice(0, -1), false); }, 'danger']]) }, icon('more'))));
      if (!shut) {
        if (mg.merge) {                       // erste Zeile im Ordner: die Gesamt-PDF (nur Ausgabe)
          const stale = mg.sig !== mergePlan(f, list).sig;
          toc.append(el('li', { class: 'mergedrow', style: { paddingLeft: d * 30 + 'px' } },
            el('button', { class: 'entry', onclick: () => openMerged(f) },
              icon('pdf'), el('span', { class: 'name' }, 'Gesamt-PDF ' + f[d - 1]), el('span', { class: 'dots' }),
              el('span', { class: 'meta' }, mg.built ? fmtDT(mg.built) + (stale ? ' · nicht aktuell' : '') : 'noch nicht erstellt'),
              el('span', { class: 'pp' }, mg.built ? mg.pages + ' S.' : ''), el('span', { class: 'size' }, mg.built ? fmtSize(mg.size) : ''))));
        }
        for (const nb of list) if (pkey(nb.path) === key) toc.append(nbRow(nb, d));
        pend.push(f);
      }
    }
    flush(null);
    body.textContent = '';
    body.append(el('div', { class: 'tochead' }, el('h2', null, 'Inhaltsverzeichnis'), stats), el('hr', { class: 'midrule' }),
      list.length || FOLDERS.length ? toc : el('div', { class: 'firstbox' },
        el('button', { class: 'firstbtn', onclick: () => addFolder([]) }, icon('plus'), 'Ersten ' + W.folder + ' anlegen'),
        el('p', { class: 'note' }, 'oder gleich einen dieser Vorschläge:'),
        el('div', { class: 'choices' }, ['Studium', 'Arbeit', 'Privat'].map(n => el('button', { class: 'choice', onclick: () => makeFolder([n]) }, n)))));
  }
  let seq = 0, idxNote = '';
  // Trefferzeile, auch für Abschnitte aus sync.js (Ablage)
  const hit0 = (color, head, right, text, fn) => el('button', { class: 'result', onclick: fn },
    el('span', { class: 'rhead' }, el('span', { class: 'mark', style: { background: color } }), el('span', { class: 'rname' }, head), el('span', { class: 'rpage' }, right)),
    text ? el('span', { class: 'rtext' }, text) : null);
  async function renderResults() {
    const my = ++seq, q = homeQ;
    let r;
    try { r = await searchAll(q, list); } catch (e) { r = null; }
    if (my !== seq || tok !== homeTok || !homeQ.trim()) return;
    body.textContent = '';
    const ex = r && HK.searchSection ? HK.searchSection(r, hit0) : null;
    const n = (r ? r.nbs.length + r.docs.length + r.total : 0) + (ex ? ex.count : 0);
    body.append(el('div', { class: 'tochead' }, el('h2', null, 'Suchergebnisse'),
      el('p', { class: 'stats' }, n + (n === 1 ? ' Treffer' : ' Treffer') + (r && r.total > r.pages.length ? ' (die besten ' + r.pages.length + ' Seiten)' : ''))), el('hr', { class: 'midrule' }));
    if (idxNote) body.append(el('p', { class: 'note' }, idxNote));
    if (r && r.fuzzy.length) body.append(el('p', { class: 'note' }, 'Kein genauer Treffer – gesucht wurde auch nach ähnlichen Wörtern, z. B. „' + r.fuzzy.join('“, „') + '“.'));
    if (!n) { body.append(el('p', { class: 'empty' }, 'Nichts gefunden. Durchsucht werden die Namen von ' + W.entries + 'n und Ordnern, PDF-Namen und der Text eingefügter PDF-Seiten – Handschrift nicht.')); return; }
    if (r.nbs.length) {
      const ul = el('ul', { class: 'toc' });
      for (const x of r.nbs) ul.append(nbRow(x.nb, 0));
      body.append(el('h4', { class: 'reshead' }, W.entries), ul);
    }
    const hit = (nb, i, head, right, text) => el('button', { class: 'result', onclick: () => openNotebook(nb.id, i) },
      el('span', { class: 'rhead' }, el('span', { class: 'mark', style: { background: nb.color } }), el('span', { class: 'rname' }, head), el('span', { class: 'rpage' }, right)),
      text ? el('span', { class: 'rtext' }, text) : null);
    if (r.docs.length) {
      body.append(el('h4', { class: 'reshead' }, 'PDF-Dateien'));
      for (const x of r.docs) body.append(hit(x.nb, x.i, [x.nb.name, ' › ', el('b', null, x.name)], x.cnt + ' S. · ab S. ' + (x.i + 1)));
    }
    if (ex && ex.nodes.length) body.append(...ex.nodes);
    if (r.pages.length) {
      body.append(el('h4', { class: 'reshead' }, 'Im Text der Seiten'));
      for (const x of r.pages) body.append(x.typed
        ? hit(x.nb, x.i, [x.nb.name, ' › getippter Text'], 'S. ' + (x.i + 1), snippet(x.raw, x.n, x.pos, r.terms))
        : hit(x.nb, x.i, [x.nb.name, ' › ', x.pg.sn || 'PDF'], 'PDF-S. ' + (x.pg.n + 1) + ' · S. ' + (x.i + 1) + ' im ' + W.entry, snippet(x.raw, x.n, x.pos, r.terms)));
    }
  }
  const update = () => { if (homeQ.trim()) renderResults(); else { seq++; renderToc(); } };

  const clock = el('p', { class: 'clock' });
  const tickClock = () => { const d = new Date(); clock.textContent = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr'; };
  clearInterval(clockT); tickClock(); clockT = setInterval(tickClock, 5000);
  const inp = el('input', { type: 'search', class: 'q', placeholder: 'Suchen: ' + W.entries + ', Ordner, PDF-Namen und Text in PDF-Seiten …', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  inp.value = homeQ;
  // Die Suchleiste klappt erst beim Tipp auf die Lupe auf; mit Suchbegriff bleibt sie offen (auch nach der Rückkehr).
  let qT = 0;
  const searchRow = el('div', { class: 'searchrow', hidden: !homeQ });
  const lupe = el('button', { class: 'ib' + (homeQ ? ' on' : ''), 'aria-label': 'Suchen', title: 'Suchen', onclick: () => { if (searchRow.hidden) openSearch(); else closeSearch(); } }, icon('search'));
  const openSearch = () => { searchRow.hidden = false; lupe.classList.add('on'); inp.focus(); };
  const closeSearch = () => {
    if (searchRow.hidden) return false;
    clearTimeout(qT); inp.value = homeQ = ''; inp.blur(); searchRow.hidden = true; lupe.classList.remove('on'); update();
    return true;
  };
  homeSearchClose = closeSearch;
  const clr = el('button', { class: 'ib', 'aria-label': 'Suche schließen', title: 'Suche schließen', onclick: closeSearch }, icon('x'));
  searchRow.append(icon('search'), inp, clr);
  inp.addEventListener('input', () => { homeQ = inp.value; clearTimeout(qT); qT = setTimeout(update, 130); });
  home.textContent = '';
  home.append(el('div', { class: 'titlepage' },
    el('h1', { class: 'apptitle' }, APP),
    clock,
    el('div', { class: 'tocactions' },
      el('button', { class: 'btn primary', onclick: () => addFolder([]) }, icon('plus'), 'Neuer ' + W.folder),
      el('button', { class: 'btn', onclick: e => {
        if (!FOLDERS.length) { toast('Lege zuerst einen ' + W.folder + ' an – ' + W.entries + ' liegen immer in einem ' + W.folder + '.'); return; }
        if (FOLDERS.length === 1) pickPdf('new', FOLDERS[0]);
        else menuOf(e.currentTarget, FOLDERS.map(f => ['pdf', 'in „' + pname(f) + '“', () => pickPdf('new', f)]));
      } }, icon('pdf'), 'PDF öffnen'),
      el('span', { style: { flex: 1 } }), HK.homeButtons ? HK.homeButtons() : null, lupe,
      el('button', { class: 'ib', 'aria-label': 'Einstellungen', title: 'Einstellungen', onclick: settingsDialog }, icon('gear')),
      el('button', { class: 'ib', 'aria-label': 'Weitere Funktionen', title: 'Weitere Funktionen', onclick: e => menuOf(e.currentTarget, [
        ['up', 'Sicherung einlesen (.heft) …', () => { pickHeftEl.value = ''; pickHeftEl.click(); }],
        ['down', 'Alle ' + W.folder + ' aufklappen', () => { collapsed.clear(); LS.set('heft.collapsed', []); renderToc(); }],
        ['up', 'Alle ' + W.folder + ' zuklappen', () => { for (const x of FOLDERS) collapsed.add(pkey(x)); LS.set('heft.collapsed', [...collapsed]); renderToc(); }]]) }, icon('more'))),
    searchRow,
    el('hr', { class: 'toprule' }),
    body,
    el('hr', { class: 'toprule' }),
    el('p', { class: 'colophon' }, 'Alle Daten liegen nur auf diesem Gerät. Gesetzt in Computer Modern.')));
  setStats(); update();
  if (HK.home) HK.home({ update: () => { if (tok === homeTok && !NB) showHome(); }, wasOpen });
  fillSizes(list, tok, () => { if (tok === homeTok && !NB) { setStats(); if (!homeQ.trim()) renderToc(); } });
  ensureIndex((k, n) => { if (tok === homeTok && !NB) { idxNote = 'Suchindex wird aufgebaut: PDF ' + (k + 1) + ' von ' + n + ' …'; if (homeQ.trim()) renderResults(); } })
    .then(n => { idxNote = ''; if (n && tok === homeTok && !NB && homeQ.trim()) renderResults(); }, () => { idxNote = ''; });
  checkIncoming();
}

// ───────────────────────── PDF von außen („Öffnen mit“ / „Teilen“) ─────────────────────────
let incomingBusy = false;
async function checkIncoming() {
  if (!NATIVE || !NATIVE.incomingName || incomingBusy) return;
  const name = NATIVE.incomingName(); if (!name) return;
  incomingBusy = true;
  const read = async () => { const r = await fetch('incoming?t=' + Date.now()); if (!r.ok) throw new Error('Datei nicht lesbar'); return r.arrayBuffer(); };
  const finish = () => { NATIVE.incomingDone(); incomingBusy = false; };
  const into = async (id, at) => {
    if (!NB || NB.id !== id) await openNotebook(id);
    await importPdfs([{ name, read }], at == null ? NB.pages.length : at); finish();
  };
  const list = (await DB.all('notebooks')).sort((a, b) => b.modified - a.modified);
  const menu = el('div', { class: 'menu' });
  let o, picked = false;
  const it = (label, fn) => el('button', { onclick: () => { picked = true; o.close(); fn(); } }, label);
  if (NB) menu.append(it('Hier in „' + NB.name + '“, nach Seite ' + (curIdx + 1), () => into(NB.id, curIdx + 1)));
  for (const nb of list) if (!NB || nb.id !== NB.id) menu.append(it('Ans Ende von „' + nb.name + '“', () => into(nb.id)));
  menu.append(it('In einen neuen ' + W.entry + ' …', () => { incomingBusy = false; notebookDialog(null, n => into(n.id, 1)); }));
  o = modal('„' + name + '“ einfügen', menu, [{ label: 'Abbrechen' }]);
  const c = o.close; o.close = () => { c(); if (!picked) finish(); };
}
window.onIncomingPdf = checkIncoming;
window.onAndroidBack = () => {
  if (closeTop()) return true;
  if (textEd) { commitText(); return true; }                   // Zurück übernimmt zuerst den getippten Text
  if (NB) { showHome(); return true; }
  if (homeSearchClose && homeSearchClose()) return true;      // Zurück schließt zuerst die Suche
  return false;
};

// Schnittstelle für sync.js; gestartet wird von index.html aus, wenn alle Skripte geladen sind.
window.CnoteCore = {
  DB, LS, S, saveS, el, icon, modal, popover, overlay, toast, busy, confirmBox, promptBox, choiceRow, check, uid, clamp, tick,
  fmtSize, fmtDT, isoDate, W, APP, NATIVE, SEP, pkey, pname, isUnder, lsFolders, fopts, palettes, savePalettes, sha256, b64, f32b64, b64f32,
  extractText, PDFJS, norm, matchTerm, snippet, loadIndex, resetIndex() { IDX = null; }, flushSave, openNotebook, showHome, importPdfs,
  deliver, itemsBytes, safeName, closeDocs, hooks: HK, searchAll, insertTextPages,
  state: () => ({ NB, curIdx, FOLDERS }),
};
window.CnoteStart = showHome;
})();
