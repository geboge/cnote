'use strict';
/* Cnote – GitHub-Sync und Ablage (Teil B der Auftragsliste).
   Einträge liegen zusätzlich in einem privaten Daten-Repo: hefte/<id>/heft.json, hefte/<id>/seiten/<seite>.json,
   quellen/<sha256>.pdf, ordner.json, paletten.json, ablage/**, index/**. Abgeglichen wird über die GitHub-REST-Schnittstelle.
   Regel bei Konflikten: Der Stand im Repo gewinnt, die lokale Fassung wird nie verworfen. */
(function () {
const C = window.CnoteCore; if (!C) return;
const { DB, LS, S, saveS, el, icon, modal, popover, overlay, toast, busy, confirmBox, promptBox, uid, fmtSize, fmtDT, W, NATIVE, SEP, pkey, pname } = C;
const HK = C.hooks, enc = new TextEncoder(), dec = new TextDecoder();
// Zum Testen im Browser lässt sich eine lokale Nachbildung der Schnittstelle eintragen; die App selbst lässt ohnehin nur api.github.com durch.
const DEV = (() => { try { const v = localStorage.getItem('cnote.devapi') || ''; return /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(v) && !window.Android ? v : ''; } catch (e) { return ''; } })();
const API = DEV || 'https://api.github.com';
const svg = (path, cls) => el('span', { html: '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24">' + path + '</svg>' }).firstChild;
const CLOUD = '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 9.6 4.5 4.5 0 0 0 7 18.5z"/>';
const cloudIcon = () => svg(CLOUD), repoIcon = () => svg('<path d="M4 6.5h6l2 2h8v10H4z"/><path d="M8 13.5h8"/>');

// ───────────────────────── Einrichtung und Schlüssel ─────────────────────────
let memTok = '';
const secret = {
  // App: app-private Einstellungen (von Sicherungen ausgenommen). Browser am PC: eigener Schlüssel im Speicher dieses Browsers,
  // getrennt von Einstellungen und .heft-Sicherung.
  get() { try { if (NATIVE && NATIVE.secretGet) return NATIVE.secretGet('token') || ''; } catch (e) { /* Browser */ } return memTok || localStorage.getItem('cnote.secret.token') || ''; },
  set(v) { try { if (NATIVE && NATIVE.secretSet) { NATIVE.secretSet('token', v); return; } } catch (e) { /* Browser */ } memTok = v; if (v) localStorage.setItem('cnote.secret.token', v); else localStorage.removeItem('cnote.secret.token'); },
};
const cfg = () => S.sync || {};
const openUrl = u => { if (NATIVE && NATIVE.openUrl) NATIVE.openUrl(u); else window.open(u, '_blank', 'noopener'); };
if (!NATIVE) document.addEventListener('visibilitychange', () => { if (document.hidden) { if (window.onAppPause) window.onAppPause(); } else if (window.onAppResume) window.onAppResume(); });
const configured = () => !!(cfg().owner && cfg().repo && secret.get());
function Err(status, msg) { const e = new Error(msg); e.status = status; return e; }
async function gh(method, path, body, raw) {
  const c = cfg();
  let r;
  try {
    r = await fetch(API + '/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + path, {
      method, cache: 'no-store',
      headers: Object.assign({ Authorization: 'Bearer ' + secret.get(), Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) { throw Err(0, 'kein Netz'); }
  if (!r.ok) { let m = ''; try { m = (await r.json()).message || ''; } catch (e) { /* egal */ } throw Err(r.status, m || 'HTTP ' + r.status); }
  return raw ? new Uint8Array(await r.arrayBuffer()) : r.json();
}
const blob = sha => gh('GET', '/git/blobs/' + sha, null, true);

// ───────────────────────── Gemerkter Stand ─────────────────────────
let ST = null;
async function loadState() {
  if (!ST) ST = Object.assign({ id: 'state', commit: null, shas: {}, sizes: {}, synced: {}, lists: {}, known: [], ops: [], a256: {}, ablage: [], last: 0, err: '' }, await DB.get('sync', 'state') || {});
  return ST;
}
const saveState = () => DB.put('sync', ST);

// ───────────────────────── Dateiformat ─────────────────────────
const r3 = v => Math.round(v * 1000) / 1000;
function serItem(s) {
  if (s.pts) return { t: s.t, c: s.c, s: s.s, th: s.th, sm: s.sm, o: s.o, g: s.g, gs: s.gs, pts: C.f32b64(s.pts) };
  if (s.t === 'i') return { t: 'i', x: s.x, y: s.y, w: s.w, h: s.h, d: s.d };
  if (s.t === 'w') return { t: 'w', x: s.x, y: s.y, w: s.w, h: s.h, c: s.c, p: s.p };
  if (s.t === 'x') return { t: 'x', x: s.x, y: s.y, w: s.w, text: s.text, sz: s.sz, sp: s.sp, f: s.f, c: s.c, b: s.b, i: s.i, lines: s.lines };
  return s;
}
const deItem = s => typeof s.pts === 'string' ? Object.assign({}, s, { pts: C.b64f32(s.pts) }) : s;
const pageBytes = (id, items) => enc.encode(JSON.stringify({ id, items: items.map(serItem) }));
function heftBytes(nb) {
  const sources = {};
  for (const p of nb.pages) if (p.src && !sources[p.src]) sources[p.src] = { sha: nb.sh && nb.sh[p.src], name: p.sn, size: nb.ss && nb.ss[p.src] };
  return enc.encode(JSON.stringify({
    format: 1, id: nb.id, name: nb.name, color: nb.color, path: nb.path || [], fmt: nb.fmt, tpl: nb.tpl, bg: nb.bg, ml: nb.ml, mlc: nb.mlc,
    head: !!nb.head, headDate: !!nb.headDate, created: nb.created, modified: nb.modified,
    pages: nb.pages.map(p => ({ id: p.id, k: p.k, tpl: p.tpl, w: p.w, h: p.h, bg: p.bg, ml: p.ml, mlc: p.mlc, src: p.src, n: p.n, sn: p.sn, sc: p.sc, cf: p.cf })),
    sources,
  }, null, 1));
}
function metaToNb(m, loc) {
  const nb = { id: m.id, name: m.name, color: m.color, path: m.path || [], fmt: m.fmt, tpl: m.tpl, bg: m.bg, ml: m.ml, mlc: m.mlc, head: !!m.head, headDate: !!m.headDate,
    created: m.created, modified: m.modified, pos: loc ? loc.pos || 0 : 0, pages: m.pages.map(p => { const o = {}; for (const k in p) if (p[k] != null) o[k] = p[k]; return o; }), ss: {}, sh: {}, ink: null };
  for (const k in m.sources || {}) { if (m.sources[k].size != null) nb.ss[k] = m.sources[k].size; if (m.sources[k].sha) nb.sh[k] = m.sources[k].sha; }
  return nb;
}
// Git-Blob-SHA (SHA-1 über „blob <Länge>\0“ + Inhalt): damit lässt sich ohne Hochladen sehen, ob eine Datei schon so im Repo liegt.
async function gitSha(bytes) {
  const head = enc.encode('blob ' + bytes.length + '\0'), all = new Uint8Array(head.length + bytes.length);
  all.set(head); all.set(bytes, head.length);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', all)); let s = '';
  for (const b of h) s += b.toString(16).padStart(2, '0');
  return s;
}
const device = () => { const m = /;\s*([^;)]+?)\s+Build\//.exec(navigator.userAgent); return m ? m[1] : 'dieses Gerät'; };

// ───────────────────────── Herunterladen ─────────────────────────
async function getHead() {
  let ref;
  try { ref = await gh('GET', '/git/ref/heads/main'); }
  catch (e) {
    if (e.status !== 404 && e.status !== 409) throw e;                       // leeres Repo: zuerst format.json anlegen
    await gh('PUT', '/contents/format.json', { message: 'Cnote: Daten-Repo einrichten', content: btoa('{"format": 1}\n'), branch: 'main' });
    ref = await gh('GET', '/git/ref/heads/main');
  }
  const t = await gh('GET', '/git/trees/' + ref.object.sha + '?recursive=1'), files = {};
  for (const x of t.tree) if (x.type === 'blob') files[x.path] = { sha: x.sha, size: x.size || 0 };
  return { commit: ref.object.sha, treeSha: t.sha, files };
}
async function pull(files) {
  const base = ST.shas, touched = new Set(); let conflicts = 0;
  const changed = p => files[p] ? files[p].sha !== base[p] : !!base[p];
  const getJson = async p => JSON.parse(dec.decode(await blob(files[p].sha)));
  const local = new Map((await DB.all('notebooks')).map(n => [n.id, n])), remoteIds = new Set();
  for (const p in files) { const m = /^hefte\/([^/]+)\/heft\.json$/.exec(p); if (m) remoteIds.add(m[1]); }
  for (const id of remoteIds) {
    const pre = 'hefte/' + id + '/', hp = pre + 'heft.json', loc = local.get(id);
    let any = !loc;
    if (!any) { for (const p in files) if (p.startsWith(pre) && changed(p)) { any = true; break; } }
    if (!any) { for (const p in base) if (p.startsWith(pre) && !files[p]) { any = true; break; } }
    if (!any) continue;
    const meta = await getJson(hp), ops = [], pagePath = pid => pre + 'seiten/' + pid + '.json';
    const theirs = async pid => files[pagePath(pid)] ? (await getJson(pagePath(pid))).items.map(deItem) : [];
    const putPage = (pid, items) => ops.push(items.length ? { s: 'pages', v: { id: pid, nb: id, strokes: items } } : { s: 'pages', del: true, k: pid });
    let nb;
    if (!loc) {                                                             // neu im Repo
      nb = metaToNb(meta);
      for (const pg of nb.pages) putPage(pg.id, await theirs(pg.id));
      ST.synced[id] = nb.modified; ST.lists[id] = nb.pages.map(p => p.id);
    } else if (loc.modified === ST.synced[id]) {                           // nur im Repo geändert → übernehmen
      nb = metaToNb(meta, loc);
      const keep = new Set(nb.pages.map(p => p.id));
      for (const pg of loc.pages) if (!keep.has(pg.id)) ops.push({ s: 'pages', del: true, k: pg.id });
      for (const pg of nb.pages) if (changed(pagePath(pg.id))) putPage(pg.id, await theirs(pg.id));
      ST.synced[id] = nb.modified; ST.lists[id] = nb.pages.map(p => p.id);
    } else {                                                                // beides geändert
      const mineOf = new Map((await DB.byNb('pages', id)).map(r => [r.id, r.strokes])), baseList = ST.lists[id] || [];
      nb = metaToNb(meta, loc);
      let list = nb.pages;
      if (changed(hp)) {                                                    // Seitenliste des Repos; lokal neue Seiten hinter ihrem Vorgänger
        const have = new Set(list.map(p => p.id));
        loc.pages.forEach((pg, i) => {
          if (have.has(pg.id) || baseList.includes(pg.id)) return;
          const prev = loc.pages[i - 1], at = prev ? list.findIndex(p => p.id === prev.id) : -1;
          list.splice(prev ? (at < 0 ? list.length : at + 1) : 0, 0, pg); have.add(pg.id);
        });
        if (loc.modified > (meta.modified || 0)) Object.assign(nb, { name: loc.name, color: loc.color, path: loc.path || [] });
      } else list = nb.pages = loc.pages.slice();
      Object.assign(nb.ss, loc.ss || {}); Object.assign(nb.sh, loc.sh || {});
      for (const pg of list.slice()) {
        const p = pagePath(pg.id); if (!changed(p)) continue;
        const mine = mineOf.get(pg.id) || [], mineSha = mine.length ? await gitSha(pageBytes(pg.id, mine)) : null;
        if (mineSha !== (base[p] || null) && mine.length) {                 // Seite auf beiden Seiten geändert → Konfliktkopie dahinter
          const i = list.indexOf(pg), cp = Object.assign({}, pg, { id: uid(), cf: 'Konfliktkopie von Seite ' + (i + 1) + ' (' + device() + ', ' + new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ')' });
          list.splice(i + 1, 0, cp); ops.push({ s: 'pages', v: { id: cp.id, nb: id, strokes: mine } }); conflicts++;
        }
        putPage(pg.id, await theirs(pg.id));
      }
      nb.modified = Date.now();                                             // gilt als lokal geändert → wird gleich hochgeladen
    }
    ops.push({ s: 'notebooks', v: nb });
    await DB.batch(ops); touched.add(id);
  }
  for (const [id, loc] of local) {                                           // im Repo gelöscht
    if (remoteIds.has(id) || !base['hefte/' + id + '/heft.json']) continue;
    if (loc.modified !== ST.synced[id]) continue;                           // lokal geändert → behalten, wird wieder hochgeladen
    const ops = [{ s: 'notebooks', del: true, k: id }, { s: 'text', del: true, k: 't:' + id }];
    for (const k of await DB.keysByNb('pages', id)) ops.push({ s: 'pages', del: true, k });
    for (const k of await DB.keysByNb('sources', id)) ops.push({ s: 'sources', del: true, k }, { s: 'text', del: true, k });
    await DB.batch(ops); delete ST.synced[id]; delete ST.lists[id]; touched.add(id);
  }
  if (files['ordner.json'] && changed('ordner.json')) {                      // Ordnerlisten vereinigen
    const o = await getJson('ordner.json'), have = C.lsFolders(), keys = new Set(have.map(pkey));
    for (const f of o.folders || []) if (Array.isArray(f) && f.length && !keys.has(pkey(f))) { have.push(f); keys.add(pkey(f)); }
    LS.set('heft.folders', have);
    const fo = C.fopts(); for (const k in o.opts || {}) if (o.opts[k] && o.opts[k].merge && !(fo[k] && fo[k].merge)) fo[k] = Object.assign(fo[k] || {}, { merge: true });
    LS.set('heft.folderopts', fo);
  }
  if (files['paletten.json'] && changed('paletten.json')) {                  // je Palette gewinnt die jüngere Änderung
    const rp = await getJson('paletten.json'), l = C.palettes();
    for (const q of Array.isArray(rp) ? rp : []) { const i = l.findIndex(x => x.name === q.name); if (i < 0) l.push(q); else if ((q.mod || 0) > (l[i].mod || 0)) l[i] = q; }
    C.savePalettes(l);
  }
  if (files['index/ablage.json'] && changed('index/ablage.json')) {          // Verzeichnis der Ablage (vom Workflow im Repo)
    try { const a = await getJson('index/ablage.json'); ST.ablage = Array.isArray(a) ? a : a.files || []; for (const x of ST.ablage) if (x.sha256) ST.a256[x.sha256] = x.path; } catch (e) { /* bleibt beim alten */ }
  }
  const haveText = new Set(await DB.keys('text')); let n = 0;
  for (const p in files) {
    const m = /^index\/text\/([0-9a-f]{40})\.json$/.exec(p); if (!m || haveText.has('a:' + m[1]) || n >= 150) continue;
    const path = Object.keys(files).find(q => q.startsWith('ablage/') && files[q].sha === m[1]); if (!path) continue;
    try { const t = await getJson(p); await DB.put('text', { id: 'a:' + m[1], nb: '', pages: t.pages || [], ablage: { path } }); n++; } catch (e) { /* nächstes Mal */ }
  }
  if (n) C.resetIndex();
  return { touched, conflicts };
}

// ───────────────────────── Hochladen ─────────────────────────
async function collectLocal(files) {
  const changes = [], dones = [], add = async (path, bytes) => { const sha = await gitSha(bytes); if (!files[path] || files[path].sha !== sha) changes.push({ path, bytes }); };
  const nbs = await DB.all('notebooks'), ids = new Set(nbs.map(n => n.id)), refs = new Set(); let refsOk = true;
  for (const nb of nbs) {
    const pre = 'hefte/' + nb.id + '/', used = [...new Set(nb.pages.map(p => p.src).filter(Boolean))];
    nb.sh = nb.sh || {}; nb.ss = nb.ss || {};
    let fixed = false;
    for (const s of used) if (!nb.sh[s]) { const rec = await DB.get('sources', s); if (rec) { const h = await C.sha256(rec.data); if (h) { nb.sh[s] = h; nb.ss[s] = rec.data.byteLength; fixed = true; } } }
    if (fixed) { await DB.put('notebooks', nb); const o = C.state().NB; if (o && o.id === nb.id) { o.sh = nb.sh; o.ss = nb.ss; } }
    for (const s of used) { if (nb.sh[s]) refs.add(nb.sh[s]); else refsOk = false; }
    if (nb.modified === ST.synced[nb.id] && files[pre + 'heft.json']) continue;
    const pages = new Map((await DB.byNb('pages', nb.id)).map(r => [r.id, r.strokes])), want = new Set();
    await add(pre + 'heft.json', heftBytes(nb));
    for (const pg of nb.pages) { const it = pages.get(pg.id); if (it && it.length) { const p = pre + 'seiten/' + pg.id + '.json'; want.add(p); await add(p, pageBytes(pg.id, it)); } }
    for (const p in files) if (p.startsWith(pre + 'seiten/') && !want.has(p)) changes.push({ path: p, del: true });
    for (const s of used) {
      const p = nb.sh[s] && 'quellen/' + nb.sh[s] + '.pdf';
      if (p && !files[p] && !changes.some(c => c.path === p)) { const rec = await DB.get('sources', s); if (rec) changes.push({ path: p, bytes: new Uint8Array(rec.data) }); }
    }
    dones.push(() => { ST.synced[nb.id] = nb.modified; ST.lists[nb.id] = nb.pages.map(p => p.id); });
  }
  for (const id of ST.known) if (!ids.has(id)) for (const p in files) if (p.startsWith('hefte/' + id + '/')) changes.push({ path: p, del: true });   // lokal gelöschte Einträge
  if (refsOk) for (const p in files) { const m = /^quellen\/([0-9a-f]{64})\.pdf$/.exec(p); if (m && !refs.has(m[1])) changes.push({ path: p, del: true }); }   // PDFs ohne Verweis
  const fo = C.fopts(), opts = {}; for (const k of Object.keys(fo).sort()) if (fo[k].merge) opts[k] = { merge: true };
  await add('ordner.json', enc.encode(JSON.stringify({ folders: C.lsFolders().slice().sort((a, b) => pkey(a) < pkey(b) ? -1 : 1), opts }, null, 1)));
  await add('paletten.json', enc.encode(JSON.stringify(C.palettes(), null, 1)));
  const ups = [];
  for (const k of await DB.keys('sync')) if (String(k).startsWith('up:')) { const rec = await DB.get('sync', k); if (rec && !files[rec.path]) changes.push({ path: rec.path, bytes: new Uint8Array(rec.data) }); ups.push(k); }
  for (const op of ST.ops) {                                                  // Umbenennen, Verschieben, Löschen in der Ablage
    if (op.del && files[op.del]) changes.push({ path: op.del, del: true });
    if (op.mv && files[op.mv[0]] && !files[op.mv[1]]) changes.push({ path: op.mv[1], sha: files[op.mv[0]].sha, size: files[op.mv[0]].size }, { path: op.mv[0], del: true });
  }
  return { changes, async done() { dones.forEach(f => f()); ST.known = [...ids]; ST.ops = []; for (const k of ups) await DB.del('sync', k); } };
}
async function push(head, changes) {
  const entries = [];
  for (const c of changes) {
    if (c.del) { entries.push({ path: c.path, mode: '100644', type: 'blob', sha: null }); continue; }
    if (!c.sha) c.sha = (await gh('POST', '/git/blobs', { content: C.b64(c.bytes), encoding: 'base64' })).sha;
    entries.push({ path: c.path, mode: '100644', type: 'blob', sha: c.sha });
  }
  const tree = await gh('POST', '/git/trees', { base_tree: head.treeSha, tree: entries });
  const commit = await gh('POST', '/git/commits', { message: 'Cnote: ' + changes.length + (changes.length === 1 ? ' Datei' : ' Dateien') + ' (' + device() + ')', tree: tree.sha, parents: [head.commit] });
  await gh('PATCH', '/git/refs/heads/main', { sha: commit.sha });             // ohne force: scheitert, wenn main inzwischen weiter ist
  return commit.sha;
}
async function syncNow() {
  await C.flushSave(); await loadState();
  let conflicts = 0, uploaded = 0; const touched = new Set();
  for (let round = 0; ; round++) {
    const head = await getHead();
    if (head.commit !== ST.commit) {
      const r = await pull(head.files); conflicts += r.conflicts; r.touched.forEach(x => touched.add(x));
      ST.commit = head.commit; ST.shas = {}; ST.sizes = {};
      for (const p in head.files) { ST.shas[p] = head.files[p].sha; ST.sizes[p] = head.files[p].size; }
      await saveState();
    }
    const loc = await collectLocal(head.files);
    if (!loc.changes.length) { await loc.done(); break; }
    try {
      const sha = await push(head, loc.changes);
      for (const c of loc.changes) { if (c.del) { delete ST.shas[c.path]; delete ST.sizes[c.path]; } else { ST.shas[c.path] = c.sha; ST.sizes[c.path] = c.bytes ? c.bytes.length : c.size || 0; } }
      ST.commit = sha; uploaded += loc.changes.length; await loc.done(); break;
    } catch (e) { if ((e.status === 422 || e.status === 409) && round < 3) continue; throw e; }   // main ist weiter → erst herunterladen
  }
  ST.last = Date.now(); ST.err = ''; await saveState();
  const st = C.state();
  if (st.NB && touched.has(st.NB.id)) await C.openNotebook(st.NB.id, st.curIdx);
  if (conflicts) toast(conflicts === 1 ? '1 Seite lag in zwei Fassungen vor, beide sind erhalten.' : conflicts + ' Seiten lagen in zwei Fassungen vor, alle sind erhalten.');
  return { uploaded, pulled: touched.size, conflicts };
}

// ───────────────────────── Warteschlange und Auslöser ─────────────────────────
let running = null, again = false, timer = 0, retry = 0, status = 'off', homeCtx = null, opening = false;
const WAIT = [5000, 30000, 120000];
const LABEL = { off: 'nicht eingerichtet', ok: 'abgeglichen', pending: 'Änderungen ausstehend', running: 'Abgleich läuft', offline: 'kein Netz', error: 'Fehler' };
function setStatus(s) { status = s; for (const b of document.querySelectorAll('.cloudbtn')) { b.dataset.s = s; b.title = 'Sync: ' + LABEL[s]; } }
function request(ms) { if (!configured()) return; if (status !== 'running') setStatus('pending'); clearTimeout(timer); timer = setTimeout(run, ms); }
function run() {
  if (!configured()) return Promise.resolve(null);
  if (running) { again = true; return running; }
  clearTimeout(timer); setStatus('running');
  running = (async () => {
    let res = null;
    try { res = await syncNow(); retry = 0; setStatus('ok'); }
    catch (e) {
      await loadState(); ST.err = (e.status === 401 || e.status === 403) ? 'Schlüssel prüfen (' + e.status + ': ' + e.message + ')' : e.status === 0 ? 'kein Netz' : (e.status ? e.status + ': ' : '') + e.message;
      try { await saveState(); } catch (x) { /* egal */ }
      if (e.status === 0) setStatus('offline');
      else { setStatus('error'); if (e.status !== 401 && e.status !== 403 && retry < WAIT.length) timer = setTimeout(run, WAIT[retry++]); }
      res = { error: ST.err };
    }
    running = null;
    if (again) { again = false; request(1000); }
    else if (res && !res.error && (res.pulled || res.uploaded) && homeCtx && !opening && !C.state().NB && !document.querySelector('#layer').children.length) homeCtx.update();   // offene Fenster nicht wegräumen
    return res;
  })();
  return running;
}
HK.changed = () => request(20000);                                             // 20 s Schreibpause
window.addEventListener('online', () => request(1000));
window.addEventListener('offline', () => { if (configured()) setStatus('offline'); });
window.onAppPause = () => { if (configured() && status === 'pending') run(); };
window.onAppResume = () => request(1500);
HK.beforeOpen = async id => {
  if (!configured()) return;
  opening = true;
  try { await beforeOpen(id); } finally { opening = false; busy(null); }
};
async function beforeOpen(id) {
  await loadState();
  if (navigator.onLine !== false && !running) {                               // kurz nachsehen, ob das Repo weiter ist
    try { const ref = await Promise.race([gh('GET', '/git/ref/heads/main'), new Promise((_, rej) => setTimeout(() => rej(Err(0, 'Zeit')), 4000))]);
      if (ref.object.sha !== ST.commit) { busy('Abgleich mit dem Repo …'); await run(); busy(null); } } catch (e) { busy(null); }
  }
  const nb = await DB.get('notebooks', id); if (!nb) return;
  const have = new Set(await DB.keysByNb('sources', id));
  for (const pg of nb.pages) {                                                // eingefügte PDFs erst jetzt holen
    if (!pg.src || have.has(pg.src)) continue; have.add(pg.src);
    const p = nb.sh && nb.sh[pg.src] && 'quellen/' + nb.sh[pg.src] + '.pdf';
    if (!p || !ST.shas[p]) continue;
    try {
      busy('„' + (pg.sn || 'PDF') + '“ wird geladen …');
      const data = (await blob(ST.shas[p])).buffer;
      await DB.put('sources', { id: pg.src, nb: id, name: pg.sn || 'PDF', data });
      try { const doc = await C.PDFJS.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false }).promise; await DB.put('text', { id: pg.src, nb: id, pages: await C.extractText(doc) }); doc.destroy(); C.resetIndex(); } catch (e) { /* ohne Suchtext */ }
    } catch (e) { toast('„' + (pg.sn || 'PDF') + '“ konnte nicht geladen werden (' + e.message + ').'); }
    busy(null);
  }
};

// ───────────────────────── Anzeige: Wolke, Schaltflächen ─────────────────────────
function statusPop(anchor) {
  let o;
  const line = (a, b) => el('p', { style: { margin: '4px 0' } }, el('b', null, a + ' '), b);
  o = popover(anchor, el('div', { style: { minWidth: '260px' } }, el('h4', null, 'GitHub-Sync'),
    line('Stand:', LABEL[status]), line('Letzter Erfolg:', ST && ST.last ? fmtDT(ST.last) : '–'), ST && ST.err ? line('Letzter Fehler:', ST.err) : null,
    el('button', { class: 'btn primary', style: { marginTop: '8px' }, onclick: async () => { o.close(); const r = await run(); if (r) toast(r.error ? 'Abgleich fehlgeschlagen: ' + r.error : 'Abgeglichen: ' + r.uploaded + ' hochgeladen, ' + r.pulled + ' ' + W.entries + ' aktualisiert.'); } }, 'Jetzt abgleichen')));
}
const cloudBtn = () => { const b = el('button', { class: 'ib cloudbtn', 'aria-label': 'GitHub-Sync', onclick: e => statusPop(e.currentTarget) }, cloudIcon()); b.dataset.s = status; b.title = 'Sync: ' + LABEL[status]; return b; };
HK.barButton = () => configured() ? el('button', { class: 'ib cloudbtn', 'aria-label': 'Jetzt hochladen', 'data-s': status, title: 'Jetzt hochladen', onclick: async () => { const r = await run(); if (r) toast(r.error ? 'Hochladen fehlgeschlagen: ' + r.error : r.uploaded ? r.uploaded + (r.uploaded === 1 ? ' Datei' : ' Dateien') + ' hochgeladen.' : 'Alles ist schon im Repo.'); } }, cloudIcon()) : null;
HK.homeButtons = () => [
  el('button', { class: 'btn', onclick: () => configured() ? repoView('ablage', true) : needSetup() }, repoIcon(), 'Ablage'),
  el('button', { class: 'btn', onclick: () => configured() ? repoView('', false) : needSetup() }, repoIcon(), 'Repo'),
  extList().length ? el('button', { class: 'btn', onclick: e => { const l = extList(); if (l.length === 1) extView(l[0]); else { let m; m = popover(e.currentTarget, el('div', { class: 'menu' }, l.map(x => el('button', { onclick: () => { m.close(); extView(x); } }, repoIcon(), x.label)))); } } }, repoIcon(), 'Fächer') : null,
  configured() ? cloudBtn() : null];
HK.rowBadge = nb => configured() && ST ? el('span', { class: 'cloudmark', 'data-s': nb.modified === ST.synced[nb.id] ? 'ok' : 'pending', title: nb.modified === ST.synced[nb.id] ? 'abgeglichen' : 'Änderungen ausstehend' }, cloudIcon()) : null;
HK.home = ctx => { homeCtx = ctx; if (!configured()) return; if (status === 'off') setStatus('pending'); request(ctx.wasOpen ? 300 : 1500); };
function needSetup() { toast('Zuerst unter Einstellungen → „GitHub-Sync“ Besitzer, Repo und Schlüssel eintragen.'); }

// ───────────────────────── Einstellungen „GitHub-Sync“ ─────────────────────────
HK.settings = reopen => {
  const c = cfg(), has = !!secret.get();
  const owner = el('input', { type: 'text', value: c.owner || '', placeholder: 'GitHub-Benutzername', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const repo = el('input', { type: 'text', value: c.repo || '', placeholder: 'z. B. heft-notizen', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const tok = el('input', { type: 'text', class: 'tokfield', value: secret.get(), placeholder: 'github_pat_…', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
  const paste = NATIVE && NATIVE.clipboardText ? el('button', { class: 'btn', onclick: () => { const t = String(NATIVE.clipboardText() || '').trim(); if (t) { tok.value = t; toast('Aus der Zwischenablage eingefügt.'); } else toast('Die Zwischenablage ist leer.'); } }, icon('paste'), 'Aus Zwischenablage einfügen') : null;
  const copy = NATIVE && NATIVE.clipboardSet ? el('button', { class: 'btn', onclick: () => { if (tok.value.trim()) { NATIVE.clipboardSet(tok.value.trim()); toast('Schlüssel kopiert.'); } } }, icon('copy'), 'Kopieren') : null;
  const out = el('p', { class: 'note' }, configured() ? 'Stand: ' + LABEL[status] + (ST && ST.last ? ' · letzter Erfolg ' + fmtDT(ST.last) : '') + (ST && ST.err ? ' · ' + ST.err : '') : 'Noch nicht eingerichtet.');
  const store = () => { S.sync = { owner: owner.value.trim(), repo: repo.value.trim() }; saveS(); if (tok.value.trim()) secret.set(tok.value.trim()); };
  return [
    el('p', { class: 'note', style: { marginTop: 0 } }, 'Einträge, Ordner und Paletten werden mit einem privaten Daten-Repo abgeglichen. Der Zugriffsschlüssel braucht nur „Contents: Read and write“ für dieses eine Repo.' + (NATIVE ? '' : ' Am PC liegt er im Speicher dieses Browsers; am besten einen eigenen Schlüssel für den PC anlegen.')),
    el('label', { class: 'field' }, el('span', null, 'Besitzer'), owner),
    el('label', { class: 'field' }, el('span', null, 'Repo-Name'), repo),
    el('div', { class: 'field' }, el('span', null, 'Zugriffsschlüssel'), tok, paste || copy ? el('div', { class: 'choices', style: { marginTop: '8px' } }, paste, copy) : null),
    el('div', { class: 'choices' },
      el('button', { class: 'btn', onclick: async () => {
        store(); if (!configured()) { out.textContent = 'Besitzer, Repo-Name und Schlüssel werden gebraucht.'; return; }
        out.textContent = 'Verbindung wird geprüft …';
        try { const r = await gh('GET', ''); out.textContent = 'Verbunden mit ' + r.full_name + (r.private ? ' (privat)' : ' (ÖFFENTLICH – bitte auf privat stellen)') + '. Schreibrecht: ' + (r.permissions && r.permissions.push ? 'ja' : 'nein – Schlüssel braucht „Contents: Read and write“') + '.'; }
        catch (e) { out.textContent = e.status === 401 ? 'Schlüssel ungültig oder abgelaufen (401).' : e.status === 404 ? 'Repo nicht gefunden – Besitzer und Name prüfen, und ob der Schlüssel für dieses Repo gilt (404).' : e.status === 403 ? 'Zugriff verweigert (403): ' + e.message : e.status === 0 ? 'Kein Netz.' : 'Fehler ' + e.status + ': ' + e.message; }
      } }, 'Speichern und Verbindung prüfen'),
      el('button', { class: 'btn primary', onclick: async () => { store(); if (!configured()) return; out.textContent = 'Abgleich läuft …'; const r = await run(); out.textContent = r && r.error ? 'Fehlgeschlagen: ' + r.error : r ? 'Abgeglichen: ' + r.uploaded + ' Dateien hochgeladen, ' + r.pulled + ' ' + W.entries + ' aktualisiert.' : ''; } }, 'Jetzt abgleichen'),
      has ? el('button', { class: 'btn danger', onclick: async () => { if (await confirmBox('Sync ausschalten', 'Der Schlüssel wird von diesem Gerät entfernt. Alle Daten bleiben lokal und im Repo erhalten.', 'Ausschalten', true)) { secret.set(''); setStatus('off'); reopen(); } } }, 'Sync ausschalten') : null),
    out, extSettings(reopen)];
};

// ───────────────────────── Ablage: Suche ─────────────────────────
const ablageFiles = () => ST ? Object.keys(ST.shas).filter(p => p.startsWith('ablage/') && /\.pdf$/i.test(p)).sort() : [];
const baseName = p => p.slice(p.lastIndexOf('/') + 1);
HK.searchSection = (r, hit) => {
  const a = ablageSection(r, hit), b = extSection(r, hit);
  return { count: (a ? a.count : 0) + b.count, nodes: (a ? a.nodes : []).concat(b.nodes) };
};
function ablageSection(r, hit) {
  if (!configured() || !ST) return null;
  const names = [], texts = [], all = t => r.terms.every(term => C.matchTerm(t, term));
  for (const p of ablageFiles()) { const n = C.norm(baseName(p).replace(/\.pdf$/i, '')); if (all(n)) names.push(hit('#7a7a7a', baseName(p), fmtSize(ST.sizes[p] || 0), p.slice(7, p.lastIndexOf('/') + 1) || null, () => openAblage(p))); }
  const bySha = {}; for (const p of ablageFiles()) bySha[ST.shas[p]] = p;      // nach Inhalt zuordnen: übersteht Umbenennen und Verschieben
  for (const [id, d] of r.ix.docs) {
    if (!d.ablage) continue;
    const path = bySha[id.slice(2)] || (ST.shas[d.ablage.path] ? d.ablage.path : null); if (!path) continue;
    d.ablage.path = path;
    d.n.forEach((t, i) => {
      if (texts.length >= 60 || !all(t)) return;
      const m = C.matchTerm(t, r.terms[0]);
      texts.push(hit('#7a7a7a', baseName(d.ablage.path), 'S. ' + (i + 1), C.snippet(d.raw[i], t, m ? m.pos : 0, r.terms), () => openAblage(d.ablage.path)));
    });
  }
  const nodes = names.concat(texts);
  if (nodes.length) nodes.unshift(el('h4', { class: 'reshead' }, 'Ablage'));
  return { count: names.length + texts.length, nodes };
}
async function ablageBytes(path) {
  const up = await DB.get('sync', 'up:' + path); if (up) return new Uint8Array(up.data);
  if (!ST.shas[path]) throw Err(404, 'Datei nicht im Repo');
  return blob(ST.shas[path]);
}
// Treffer oder Datei antippen: Vorschau der ersten Seite, einfügen, herunterladen, teilen.
async function openAblage(path, ext) {
  let bytes;
  try { busy('„' + baseName(path) + '“ wird geladen …'); bytes = ext ? await glBlob(ext.x, ext.sha) : await ablageBytes(path); busy(null); } catch (e) { busy(null); toast('Laden fehlgeschlagen: ' + e.message); return; }
  const name = baseName(path), cv = el('canvas', { class: 'abprev' }), st = C.state(), isPdf = /\.pdf$/i.test(name), mime = isPdf ? 'application/pdf' : 'application/octet-stream';
  const list = (await DB.all('notebooks')).sort((a, b) => b.modified - a.modified);
  const item = () => [{ name, read: async () => bytes.slice().buffer }];
  let o;
  const into = async (id, at) => { o.close(); if (!C.state().NB || C.state().NB.id !== id) await C.openNotebook(id); const nb = C.state().NB; if (nb) await C.importPdfs(item(), at == null ? nb.pages.length : at); };
  const menu = el('div', { class: 'menu' });
  const it = (label, fn) => menu.append(el('button', { onclick: fn }, label));
  if (isPdf && st.NB) it('Hier in „' + st.NB.name + '“, nach Seite ' + (st.curIdx + 1), () => into(st.NB.id, st.curIdx + 1));
  for (const nb of isPdf ? list.slice(0, 8) : []) if (!st.NB || nb.id !== st.NB.id) it('Ans Ende von „' + nb.name + '“', () => into(nb.id));
  for (const f of isPdf ? st.FOLDERS.slice(0, 12) : []) it('Neuer ' + W.entry + ' daraus in „' + pname(f) + '“', async () => {
    const n = { id: uid(), name: name.replace(/\.pdf$/i, '').slice(0, 60), color: '#1f3f8f', fmt: 'a4p', tpl: 'grid', path: f, created: Date.now(), modified: Date.now(), pos: 0, pages: [] };
    await DB.put('notebooks', n); await into(n.id, 0);
  });
  it('Speichern …', async () => { await C.deliver(bytes, name, mime, 'save'); });
  it('Teilen …', async () => { await C.deliver(bytes, name, mime, 'share'); });
  o = modal('„' + name + '“', el('div', null, cv, el('p', { class: 'note' }, (ext ? ext.x.label + ' › ' : '') + path + ' · ' + fmtSize(bytes.length)), menu), [{ label: 'Schließen' }]);
  if (!isPdf) { cv.remove(); return; }
  try { const doc = await C.PDFJS.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise, pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1 }), sc = 520 / vp.width;
    cv.width = 520; cv.height = Math.round(vp.height * sc); await pg.render({ canvasContext: cv.getContext('2d'), viewport: pg.getViewport({ scale: sc }) }).promise; doc.destroy(); } catch (e) { cv.remove(); }
}

// ───────────────────────── Ablage befüllen, Repo-Ansicht ─────────────────────────
const picker = el('input', { type: 'file', accept: 'application/pdf', multiple: true, hidden: true });
document.body.append(picker);
let pickDir = 'ablage', pickDone = null;
picker.addEventListener('change', async () => {
  const fs = [...picker.files]; if (!fs.length) return;
  await loadState(); let n = 0;
  for (const f of fs) {
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { toast('„' + f.name + '“ ist keine PDF.'); continue; }
    if (f.size > 100 * 1024 * 1024) { toast('„' + f.name + '“ ist größer als 100 MB und wird nicht hochgeladen.'); continue; }
    busy('„' + f.name + '“ wird aufgenommen …');
    const data = await f.arrayBuffer(), h = await C.sha256(data);
    if (h && ST.a256[h] && (ST.shas[ST.a256[h]] || await DB.get('sync', 'up:' + ST.a256[h]))) { toast('„' + f.name + '“ liegt schon in der Ablage (' + ST.a256[h].slice(7) + ').'); continue; }
    const stem = f.name.replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Dokument';
    let path = pickDir + '/' + stem + '.pdf', k = 2;
    while (ST.shas[path] || await DB.get('sync', 'up:' + path)) path = pickDir + '/' + stem + ' (' + k++ + ').pdf';
    await DB.put('sync', { id: 'up:' + path, path, data });
    if (h) ST.a256[h] = path;
    try {                                                                     // Text gleich lokal lesen, damit die Suche nicht auf den Workflow warten muss
      const doc = await C.PDFJS.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false }).promise;
      await DB.put('text', { id: 'a:' + await gitSha(new Uint8Array(data)), nb: '', pages: await C.extractText(doc), ablage: { path } }); doc.destroy(); C.resetIndex();
    } catch (e) { /* kein durchsuchbarer Text */ }
    n++;
  }
  busy(null); await saveState();
  if (n) { toast(n + (n === 1 ? ' PDF' : ' PDFs') + ' vorgemerkt – wird jetzt hochgeladen.'); const r = await run(); if (r && r.error) toast('Hochladen steht aus: ' + r.error); }
  if (pickDone) pickDone();
});
function repoView(startDir, flat) {
  let dir = startDir, sort = 'name';
  const back = el('div', { class: 'backdrop overview' }), listEl = el('div', { class: 'repolist' }), head = el('header', { class: 'ovhead repohead' });
  const o = overlay(back);
  back.append(head, listEl);
  const names = new Map();
  const editable = p => p === 'ablage' || p.startsWith('ablage/');
  const queue = async op => { await loadState(); ST.ops.push(op); await saveState(); busy('Wird im Repo geändert …'); const r = await run(); busy(null); if (r && r.error) toast('Steht aus: ' + r.error); render(); };
  const menuAt = (anchor, items) => { let m; m = popover(anchor, el('div', { class: 'menu' }, items.map(([ic, label, fn, cls]) => el('button', { class: cls || '', onclick: () => { m.close(); fn(); } }, icon(ic), label)))); };
  async function render() {
    await loadState();
    names.clear();
    for (const nb of await DB.all('notebooks')) { names.set('hefte/' + nb.id, (nb.path && nb.path.length ? pname(nb.path) + ' › ' : '') + nb.name); for (const p of nb.pages) if (p.src && nb.sh && nb.sh[p.src]) names.set('quellen/' + nb.sh[p.src] + '.pdf', p.sn + '.pdf'); }
    const paths = Object.keys(ST.shas), total = paths.reduce((n, p) => n + (ST.sizes[p] || 0), 0);
    head.textContent = '';
    const crumbs = el('div', { class: 'crumbs' }, el('button', { onclick: () => { dir = ''; flat = false; render(); } }, cfg().repo));
    let acc = ''; for (const part of dir ? dir.split('/') : []) { acc += (acc ? '/' : '') + part; const here = acc; crumbs.append(' / ', el('button', { onclick: () => { dir = here; flat = false; render(); } }, names.get(here) || part)); }
    head.append(el('h3', null, flat ? 'Ablage' : 'Repo'), crumbs, el('span', { class: 'spacer' }),
      el('span', { class: 'ovcount' }, (ST.last ? 'abgeglichen ' + fmtDT(ST.last) + ' · ' : '') + fmtSize(total)),
      editable(dir) ? el('button', { class: 'btn', onclick: () => { pickDir = dir; pickDone = render; picker.value = ''; picker.click(); } }, icon('up'), 'PDF hierher hochladen') : null,
      editable(dir) ? el('button', { class: 'btn', onclick: async () => { const n = await promptBox('Unterordner in der Ablage', 'Name', '', 'Öffnen'); if (n) { dir = dir + '/' + n.replace(/[\\/:*?"<>|]+/g, ' ').trim(); flat = false; render(); toast('Der Ordner entsteht mit der ersten PDF, die du hier hochlädst.'); } } }, icon('plus'), 'Unterordner') : null,
      flat ? el('button', { class: 'btn', onclick: () => { sort = sort === 'name' ? 'size' : 'name'; render(); } }, 'Sortiert nach ' + (sort === 'name' ? 'Name' : 'Größe')) : null,
      el('button', { class: 'ib', 'aria-label': 'Aktualisieren', title: 'Aktualisieren', onclick: async () => { busy('Abgleich …'); const r = await run(); busy(null); if (r && r.error) toast(r.error); render(); } }, icon('redo')),
      true ? el('button', { class: 'ib', 'aria-label': 'Auf github.com öffnen', title: 'Auf github.com öffnen', onclick: () => openUrl('https://github.com/' + cfg().owner + '/' + cfg().repo + (dir ? '/tree/main/' + dir.split('/').map(encodeURIComponent).join('/') : '')) }, icon('exp')) : null,
      el('button', { class: 'ib', 'aria-label': 'Schließen', onclick: () => o.close() }, icon('x')));
    listEl.textContent = '';
    const pre = dir ? dir + '/' : '', rows = [];
    if (flat) { for (const p of paths) if (p.startsWith(pre) && /\.pdf$/i.test(p)) rows.push({ p, file: true, size: ST.sizes[p] || 0, label: p.slice(pre.length) }); }
    else {
      const dirs = new Map();
      for (const p of paths) { if (!p.startsWith(pre)) continue; const rest = p.slice(pre.length), i = rest.indexOf('/'); if (i < 0) rows.push({ p, file: true, size: ST.sizes[p] || 0, label: names.get(p) || rest }); else { const d = pre + rest.slice(0, i); dirs.set(d, (dirs.get(d) || 0) + (ST.sizes[p] || 0)); } }
      for (const [d, size] of dirs) rows.push({ p: d, file: false, size, label: names.get(d) || d.slice(pre.length) });
    }
    rows.sort((a, b) => (a.file - b.file) || (flat && sort === 'size' ? b.size - a.size : a.label.localeCompare(b.label, 'de', { numeric: true })));
    if (!rows.length) listEl.append(el('p', { class: 'empty' }, editable(dir) ? 'Hier liegt noch nichts. Über „PDF hierher hochladen“ oder auf github.com in den Ordner ablage/ legen.' : 'Leer.'));
    const idx = new Map((ST.ablage || []).map(x => [x.path, x]));
    for (const r of rows) {
      const info = idx.get(r.p), isPdf = r.file && /\.pdf$/i.test(r.p);
      const open = () => {
        if (!r.file) { const m = /^hefte\/([^/]+)$/.exec(r.p); if (m && names.has(r.p)) { o.close(); C.openNotebook(m[1]); } else { dir = r.p; flat = false; render(); } }
        else if (isPdf && editable(r.p)) openAblage(r.p);
      };
      listEl.append(el('div', { class: 'reporow' },
        el('button', { class: 'entry', onclick: open }, r.file ? icon(isPdf ? 'pdf' : 'blank') : repoIcon(), el('span', { class: 'name' }, r.label),
          el('span', { class: 'meta' }, (info ? info.pages + ' S.' + (info.text === false ? ' · kein durchsuchbarer Text' : '') + ' · ' : '') + fmtSize(r.size))),
        r.file && editable(r.p) ? el('button', { class: 'ib', 'aria-label': 'Menü', onclick: e => menuAt(e.currentTarget, [
          ['plus', 'In einen ' + W.entry + ' einfügen …', () => openAblage(r.p)],
          ['edit', 'Umbenennen', async () => { const n = await promptBox('Umbenennen', 'Name', baseName(r.p).replace(/\.pdf$/i, ''), 'Übernehmen'); if (n) { const to = r.p.slice(0, r.p.lastIndexOf('/') + 1) + n.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.pdf'; if (to !== r.p && !ST.shas[to]) queue({ mv: [r.p, to] }); } }],
          ['copy', 'Verschieben …', async () => { const n = await promptBox('Verschieben', 'Unterordner der Ablage (leer = oberste Ebene)', r.p.slice(7, Math.max(7, r.p.lastIndexOf('/'))), 'Verschieben'); if (n != null) { const to = 'ablage/' + (n.trim() ? n.trim().replace(/^\/+|\/+$/g, '') + '/' : '') + baseName(r.p); if (to !== r.p && !ST.shas[to]) queue({ mv: [r.p, to] }); } }],
          ['trash', 'Aus der Ablage löschen', async () => { if (await confirmBox('Löschen', '„' + baseName(r.p) + '“ aus der Ablage im Repo löschen? In Einträge eingefügte Kopien bleiben erhalten.', 'Löschen', true)) queue({ del: r.p }); }, 'danger']]) }, icon('more')) : null));
    }
    if (!editable(dir) && dir) listEl.append(el('p', { class: 'note', style: { padding: '10px 18px' } }, 'Dieser Bereich gehört der App und lässt sich hier nur ansehen.'));
  }
  render();
}


// ───────────────────────── Fach-Repos: fremde GitLab-Projekte, nur lesen ─────────────────────────
// Für Unterlagen, die jemand anderes in einem GitLab-Projekt bereitstellt (z. B. das Repo einer Vorlesung).
// Die App liest nur: Ordner ansehen, Dateien öffnen, PDFs in einen Eintrag einfügen. Geschrieben wird dort nie.
const sec2 = {
  get(k) { try { if (NATIVE && NATIVE.secretGet) return NATIVE.secretGet(k) || ''; } catch (e) { /* Browser */ } return localStorage.getItem('cnote.secret.' + k) || ''; },
  set(k, v) { try { if (NATIVE && NATIVE.secretSet) { NATIVE.secretSet(k, v); return; } } catch (e) { /* Browser */ } if (v) localStorage.setItem('cnote.secret.' + k, v); else localStorage.removeItem('cnote.secret.' + k); },
};
const extList = () => Array.isArray(S.ext) ? S.ext : [];
const DEVGL = (() => { try { const v = localStorage.getItem('cnote.devgl') || ''; return /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(v) && !window.Android ? v : ''; } catch (e) { return ''; } })();
// git@host:gruppe/projekt.git oder https://host/gruppe/projekt(.git) → { host, path }
function parseRepo(v) {
  v = String(v || '').trim();
  let m = /^git@([^:\s]+):(.+?)(?:\.git)?\/?$/.exec(v) || /^https?:\/\/([^/\s]+)\/(.+?)(?:\.git)?\/?$/.exec(v);
  return m && /^[a-z0-9.-]+$/i.test(m[1]) ? { host: m[1].toLowerCase(), path: m[2].replace(/^\/+/, '') } : null;
}
async function gl(x, path, raw) {
  let r;
  try { r = await fetch((DEVGL || 'https://' + x.host) + '/api/v4/projects/' + encodeURIComponent(x.path) + path, { cache: 'no-store', headers: { 'PRIVATE-TOKEN': sec2.get('gl:' + x.host) } }); }
  catch (e) { throw Err(0, 'kein Netz oder Server nicht erreichbar'); }
  if (!r.ok) { let m = ''; try { m = (await r.json()).message || ''; } catch (e) { /* egal */ } throw Err(r.status, typeof m === 'string' && m ? m : 'HTTP ' + r.status); }
  return raw ? new Uint8Array(await r.arrayBuffer()) : { data: await r.json(), next: r.headers.get('X-Next-Page') };
}
const glBlob = (x, sha) => gl(x, '/repository/blobs/' + sha + '/raw', true);
const glErr = e => e.status === 401 ? 'Zugriffsschlüssel ungültig oder abgelaufen (401).' : e.status === 404 ? 'Projekt nicht gefunden oder kein Zugriff (404) – Adresse und Schlüssel prüfen.' : e.status === 403 ? 'Zugriff verweigert (403) – der Schlüssel braucht „read_api“.' : e.status === 0 ? 'Server nicht erreichbar – evtl. nur im Hochschulnetz oder per VPN.' : 'Fehler ' + e.status + ': ' + e.message;
const EXT = new Map();                 // id → { files: [{ path, sha }], at, seen: [Pfade beim letzten Besuch] }
async function extLoad(x) { let c = EXT.get(x.id); if (!c) { c = await DB.get('sync', 'gl:' + x.id) || null; if (c) EXT.set(x.id, c); } return c; }
async function extRefresh(x) {
  const info = (await gl(x, '')).data, ref = info.default_branch || 'main', files = [];
  for (let page = '1', n = 0; page && n < 60; n++) {
    const r = await gl(x, '/repository/tree?recursive=true&per_page=100&page=' + page + '&ref=' + encodeURIComponent(ref));
    for (const t of r.data) if (t.type === 'blob') files.push({ path: t.path, sha: t.id });
    page = r.next;
  }
  const old = await extLoad(x), c = { id: 'gl:' + x.id, files, at: Date.now(), ref, name: info.name_with_namespace || x.path, seen: old ? old.seen || old.files.map(f => f.path) : null };
  await DB.put('sync', c); EXT.set(x.id, c);
  extIndex(x, c).catch(() => {});
  return c;
}
// Inhalt durchsuchbar machen: PDFs und Textdateien einmal laden, Text je Seite in den Suchspeicher (Kennung g:<blob>).
const TXT = /\.(txt|md|markdown|tex|py|m|c|cc|cpp|h|hpp|java|js|ts|csv|json|ya?ml|r|ipynb|sh|html?)$/i;
const isDoc = p => /\.pdf$/i.test(p) || TXT.test(p);
const extIdx = new Map();              // id → { done, total, run }
function extIndex(x, c) {
  const cur = extIdx.get(x.id); if (cur && cur.run) return cur.run;
  const st = { done: 0, total: 0, run: null }; extIdx.set(x.id, st);
  st.run = (async () => {
    const have = new Set(await DB.keys('text')), todo = c.files.filter(f => isDoc(f.path) && !have.has('g:' + f.sha));
    st.total = todo.length;
    for (const f of todo) {
      try {
        const b = await glBlob(x, f.sha); let pages;
        if (/\.pdf$/i.test(f.path)) {
          if (b.length > 80 * 1024 * 1024) { st.done++; continue; }
          const doc = await C.PDFJS.getDocument({ data: b, isEvalSupported: false, cMapUrl: 'lib/cmaps/', cMapPacked: true, standardFontDataUrl: 'lib/standard_fonts/' }).promise;
          pages = await C.extractText(doc); doc.destroy();
        } else {
          let t = dec.decode(b);
          if (/\.ipynb$/i.test(f.path)) { try { t = JSON.parse(t).cells.map(z => [].concat(z.source).join('')).join('\n\n'); } catch (e) { /* roh */ } }
          pages = [t.slice(0, 300000)];
        }
        await DB.put('text', { id: 'g:' + f.sha, nb: '', pages, ext: { id: x.id, path: f.path } });
        C.resetIndex();
      } catch (e) { if (e.status === 401 || e.status === 403 || e.status === 0) break; }
      st.done++;
      if (finderUpd) finderUpd();
    }
  })();
  st.run.finally(() => { st.run = null; if (finderUpd) finderUpd(); });
  return st.run;
}
const idxNote = () => { const l = []; for (const x of extList()) { const st = extIdx.get(x.id); if (st && st.run) l.push('„' + x.label + '“: Inhalt wird gelesen, ' + st.done + ' von ' + st.total + ' Dateien'); } return l.join(' · '); };
function extView(x) {
  let dir = '', c = null, fresh = new Set();
  const back = el('div', { class: 'backdrop overview' }), listEl = el('div', { class: 'repolist' }), head = el('header', { class: 'ovhead repohead' });
  const o = overlay(back, () => { if (c) { c.seen = c.files.map(f => f.path); DB.put('sync', c).catch(() => {}); } });
  back.append(head, listEl);
  const reload = async () => { try { busy('„' + x.label + '“ wird gelesen …'); c = await extRefresh(x); busy(null); mark(); } catch (e) { busy(null); toast(glErr(e)); } render(); };
  const mark = () => { fresh = new Set(); if (c && c.seen) { const s = new Set(c.seen); for (const f of c.files) if (!s.has(f.path)) fresh.add(f.path); } };
  function render() {
    head.textContent = '';
    const crumbs = el('div', { class: 'crumbs' }, el('button', { onclick: () => { dir = ''; render(); } }, x.label));
    let acc = ''; for (const part of dir ? dir.split('/') : []) { acc += (acc ? '/' : '') + part; const here = acc; crumbs.append(' / ', el('button', { onclick: () => { dir = here; render(); } }, part)); }
    head.append(el('h3', null, 'Fach-Repo'), crumbs, el('span', { class: 'spacer' }),
      el('span', { class: 'ovcount' }, c ? c.files.length + ' Dateien · gelesen ' + fmtDT(c.at) + (fresh.size ? ' · ' + fresh.size + ' neu' : '') : 'noch nicht gelesen'),
      el('span', { class: 'ovcount' }, 'nur lesen'),
      el('button', { class: 'ib', 'aria-label': 'Aktualisieren', title: 'Aktualisieren', onclick: reload }, icon('redo')),
      true ? el('button', { class: 'ib', 'aria-label': 'Im Browser öffnen', title: 'Im Browser öffnen', onclick: () => openUrl('https://' + x.host + '/' + x.path + (dir ? '/-/tree/' + encodeURIComponent(c ? c.ref : 'main') + '/' + dir.split('/').map(encodeURIComponent).join('/') : '')) }, icon('exp')) : null,
      el('button', { class: 'ib', 'aria-label': 'Schließen', onclick: () => o.close() }, icon('x')));
    listEl.textContent = '';
    if (!c) { listEl.append(el('p', { class: 'empty' }, 'Noch nichts gelesen. Oben auf „Aktualisieren“ tippen.')); return; }
    const pre = dir ? dir + '/' : '', rows = [], dirs = new Map();
    for (const f of c.files) {
      if (!f.path.startsWith(pre)) continue;
      const rest = f.path.slice(pre.length), i = rest.indexOf('/');
      if (i < 0) rows.push({ file: true, label: rest, f, neu: fresh.has(f.path) });
      else { const d = pre + rest.slice(0, i), e = dirs.get(d) || { n: 0, neu: 0 }; e.n++; if (fresh.has(f.path)) e.neu++; dirs.set(d, e); }
    }
    for (const [d, e] of dirs) rows.push({ file: false, label: d.slice(pre.length), d, n: e.n, neu: e.neu });
    rows.sort((a, b) => (a.file - b.file) || a.label.localeCompare(b.label, 'de', { numeric: true }));
    if (!rows.length) listEl.append(el('p', { class: 'empty' }, 'Leer.'));
    for (const r of rows) listEl.append(el('div', { class: 'reporow' },
      el('button', { class: 'entry', onclick: () => { if (r.file) openAblage(r.f.path, { x, sha: r.f.sha }); else { dir = r.d; render(); } } },
        r.file ? icon(/\.pdf$/i.test(r.label) ? 'pdf' : 'blank') : repoIcon(), el('span', { class: 'name' }, r.label),
        el('span', { class: 'meta' }, (r.neu ? (r.file ? 'neu' : r.neu + ' neu') + (r.file ? '' : ' · ') : '') + (r.file ? '' : r.n + (r.n === 1 ? ' Datei' : ' Dateien'))))));
  }
  extLoad(x).then(v => { c = v; mark(); render(); if (!c || Date.now() - c.at > 10 * 60 * 1000) reload(); });
}
function extSection(r, hit) {
  const nodes = [];
  for (const h of extHits(r).slice(0, 40)) nodes.push(hit('#7a7a7a', h.name, h.x.label + (h.page != null ? ' · S. ' + (h.page + 1) : ''), h.snip, () => openAblage(h.path, { x: h.x, sha: h.sha })));
  for (const x of extList()) {
    const c = EXT.get(x.id); if (!c) continue;
    for (const f of c.files) {
      if (nodes.length >= 60) break;
      const n = C.norm(f.path.replace(/\.[a-z0-9]+$/i, ''));
      if (r.terms.every(term => C.matchTerm(n, term))) nodes.push(hit('#7a7a7a', baseName(f.path), x.label, f.path.slice(0, f.path.lastIndexOf('/') + 1) || null, () => openAblage(f.path, { x, sha: f.sha })));
    }
  }
  const count = nodes.length;
  if (count) nodes.unshift(el('h4', { class: 'reshead' }, 'Fach-Repos'));
  return { count, nodes };
}
function extSettings(reopen) {
  const addr = el('input', { type: 'text', class: 'tokfield', placeholder: 'git@gitlab.beispiel.de:gruppe/projekt.git oder https://…', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const label = el('input', { type: 'text', placeholder: 'z. B. Kognitive Systeme', autocomplete: 'off' });
  const tok = el('input', { type: 'text', class: 'tokfield', placeholder: 'glpat-… (GitLab-Zugriffsschlüssel mit „read_api“)', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const out = el('p', { class: 'note' }, '');
  const paste = NATIVE && NATIVE.clipboardText ? el('button', { class: 'btn', onclick: () => { const t = String(NATIVE.clipboardText() || '').trim(); if (t) tok.value = t; } }, icon('paste'), 'Schlüssel aus Zwischenablage einfügen') : null;
  addr.addEventListener('change', () => { const p = parseRepo(addr.value); if (p) { if (!label.value) label.value = p.path.split('/').pop().replace(/[_-]+/g, ' '); if (!tok.value) tok.value = sec2.get('gl:' + p.host); } });
  const rows = extList().map(x => el('div', { class: 'profrow' }, el('b', null, x.label), el('span', { class: 'note' }, x.host + ' / ' + x.path), el('span', { style: { flex: 1 } }),
    el('button', { class: 'ib sm', 'aria-label': 'Entfernen', title: 'Entfernen', onclick: async () => { if (await confirmBox('Fach-Repo entfernen', '„' + x.label + '“ aus der App entfernen? Im Repo selbst ändert sich nichts.', 'Entfernen', true)) { S.ext = extList().filter(y => y.id !== x.id); saveS(); EXT.delete(x.id); DB.del('sync', 'gl:' + x.id).catch(() => {}); reopen(); } } }, icon('trash'))));
  return el('div', { style: { marginTop: '18px' } },
    el('div', { class: 'lab' }, 'Fach-Repos (GitLab, nur lesen)'),
    el('p', { class: 'note', style: { marginTop: 0 } }, 'Für Unterlagen aus dem GitLab-Projekt einer Vorlesung: ansehen, durchsuchen (Dateinamen) und PDFs in einen ' + W.entry + ' einfügen. Die App schreibt dort nichts.'),
    rows,
    el('label', { class: 'field', style: { marginTop: '10px' } }, el('span', null, 'Adresse des Projekts'), addr),
    el('label', { class: 'field' }, el('span', null, 'Name in der App'), label),
    el('div', { class: 'field' }, el('span', null, 'Zugriffsschlüssel für diesen Server'), tok, paste ? el('div', { class: 'choices', style: { marginTop: '8px' } }, paste) : null),
    el('button', { class: 'btn', onclick: async () => {
      const p = parseRepo(addr.value);
      if (!p) { out.textContent = 'Adresse nicht erkannt. Erwartet wird z. B. git@gitlab.oth-regensburg.de:gruppe/projekt.git.'; return; }
      const x = { id: uid(), label: label.value.trim() || p.path.split('/').pop(), host: p.host, path: p.path };
      if (extList().some(y => y.host === p.host && y.path === p.path)) { out.textContent = 'Dieses Projekt ist schon verbunden.'; return; }
      if (tok.value.trim()) sec2.set('gl:' + p.host, tok.value.trim());
      try { if (NATIVE && NATIVE.allowHost) NATIVE.allowHost(p.host); } catch (e) { /* Browser */ }
      out.textContent = 'Verbindung wird geprüft …';
      try { const c = await extRefresh(x); S.ext = extList().concat([x]); saveS(); toast('„' + x.label + '“ verbunden: ' + c.files.length + ' Dateien.'); reopen(); }
      catch (e) { EXT.delete(x.id); DB.del('sync', 'gl:' + x.id).catch(() => {}); out.textContent = glErr(e); }
    } }, icon('plus'), 'Verbinden und prüfen'),
    out);
}

// ───────────────────────── Suche im Editor: Unterlagen finden und direkt einfügen ─────────────────────────
// Treffer im Inhalt (Folien, Skripte, Übungsblätter, Textdateien) der Fach-Repos und der eigenen Ablage.
function extHits(r) {
  const out = [];
  for (const x of extList()) {
    const c = EXT.get(x.id); if (!c) continue;
    const bySha = {}; for (const f of c.files) bySha[f.sha] = f.path;
    for (const [id, d] of r.ix.docs) {
      if (!d.ext) continue;                       // nach Inhalt (Blob) zuordnen, nicht nach Verbindung: übersteht Neu-Verbinden
      const sha = id.slice(2), path = bySha[sha]; if (!path) continue;
      const pdf = /\.pdf$/i.test(path);
      d.n.forEach((t, i) => {
        let sc = 0, pos = -1;
        for (const term of r.terms) { const m = C.matchTerm(t, term); if (!m) return; sc += m.sc; if (pos < 0) pos = m.pos; }
        if (r.terms.length > 1 && t.includes(r.nq)) sc += 4;
        out.push({ x, path, sha, name: baseName(path), page: pdf ? i : null, pdf, sc, snip: C.snippet(d.raw[i], t, pos, r.terms), text: pdf ? null : d.raw[i] });
      });
    }
  }
  return out.sort((a, b) => b.sc - a.sc);
}
let finderUpd = null;
const bytesCache = new Map();
async function bytesOf(h) {
  const k = h.sha || h.path; let b = bytesCache.get(k);
  if (!b) { b = h.x ? await glBlob(h.x, h.sha) : await ablageBytes(h.path); bytesCache.set(k, b); if (bytesCache.size > 6) bytesCache.delete(bytesCache.keys().next().value); }
  return b;
}
function finder(startAt) {
  const st = C.state(); if (!st.NB) return;
  let fixed = startAt == null ? null : startAt, scope = null;
  const inp = el('input', { type: 'search', class: 'q', placeholder: 'Aus Repo einfügen: suchen oder unten blättern …', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  const res = el('div', { class: 'fres' }), note = el('p', { class: 'note', style: { margin: '6px 12px' } });
  const back = el('div', { class: 'backdrop' }), panel = el('div', { class: 'finder' },
    el('header', null, icon('search'), inp, el('button', { class: 'ib', 'aria-label': 'Schließen', onclick: () => o.close() }, icon('x'))), note, res);
  back.append(panel);
  const o = overlay(back, () => { finderUpd = null; });
  back.addEventListener('pointerdown', e => { if (e.target === back) o.close(); });
  // Einfügestelle: hinter der aktuellen Seite bzw. der aus dem „+“-Menü; weitere Treffer kommen jeweils dahinter.
  const at = () => fixed != null ? fixed : C.state().curIdx + 1;
  const track = async fn => { const pos = at(), n0 = C.state().NB.pages.length; await fn(pos); fixed = pos + (C.state().NB.pages.length - n0); };
  const insertPdf = async (h, pages) => {
    try { busy('„' + h.name + '“ wird geladen …'); const b = await bytesOf(h); busy(null);
      await track(pos => C.importPdfs([{ name: h.name.replace(/\.pdf$/i, ''), read: async () => b.slice().buffer, only: pages == null ? null : [].concat(pages) }], pos));
    } catch (e) { busy(null); toast('Einfügen fehlgeschlagen: ' + (e.message || e)); }
  };
  const insertText = async h => {
    try { let t = h.text; if (t == null) { busy('„' + h.name + '“ wird geladen …'); t = dec.decode(await bytesOf(h)); busy(null); } await track(pos => C.insertTextPages(t, h.name, pos)); }
    catch (e) { busy(null); toast('Einfügen fehlgeschlagen: ' + (e.message || e)); }
  };
  // Seiten einer PDF als Vorschaubilder; antippen wählt aus, dann gemeinsam einfügen.
  const pickPages = async (h, box) => {
    if (box.firstChild) { box.textContent = ''; return; }
    const grid = el('div', { class: 'fpages' }), sel = new Set();
    const go = el('button', { class: 'btn primary', disabled: true, onclick: () => insertPdf(h, [...sel].sort((a, b) => a - b)) }, icon('plus'), el('span', null, 'Auswahl einfügen'));
    const allBtn = el('button', { class: 'btn', onclick: () => { const on = sel.size < grid.children.length; sel.clear(); [...grid.children].forEach((t, i) => { if (on) sel.add(i); t.classList.toggle('on', on); }); upd(); } }, 'Alle');
    const upd = () => { go.disabled = !sel.size; go.lastChild.textContent = sel.size ? (sel.size === 1 ? '1 Seite' : sel.size + ' Seiten') + ' einfügen' : 'Auswahl einfügen'; };
    box.append(el('p', { class: 'note', style: { margin: '8px 0 0' } }, 'Seiten antippen, dann einfügen.'), grid, el('div', { class: 'facts' }, go, allBtn));
    try {
      busy('„' + h.name + '“ wird geladen …'); const b = await bytesOf(h); busy(null);
      const doc = await C.PDFJS.getDocument({ data: b.slice(), isEvalSupported: false }).promise, n = Math.min(doc.numPages, 150);
      for (let i = 0; i < n; i++) { const t = el('button', { class: 'fpg', onclick: () => { if (sel.has(i)) sel.delete(i); else sel.add(i); t.classList.toggle('on', sel.has(i)); upd(); } }, el('canvas'), el('span', null, String(i + 1))); grid.append(t); }
      for (let i = 0; i < n && box.isConnected; i++) {
        const pg = await doc.getPage(i + 1), vp = pg.getViewport({ scale: 1 }), sc = 120 / vp.width, cv = grid.children[i].firstChild;
        cv.width = 120; cv.height = Math.round(vp.height * sc);
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: pg.getViewport({ scale: sc }) }).promise;
      }
      doc.destroy();
    } catch (e) { busy(null); box.textContent = 'Seiten konnten nicht geladen werden (' + (e.message || e) + ').'; }
  };
  // Durchblättern: Quellen → Ordner → Dateien
  const dirRow = (name, meta, fn) => el('button', { class: 'fdir', onclick: fn }, repoIcon(), el('span', { class: 'fname' }, name), el('span', { class: 'fpage' }, meta));
  async function browse() {
    const my = ++seq; res.textContent = '';
    const go = sc => { scope = sc; browse(); }, bar = el('div', { class: 'fcrumbs' }, el('button', { onclick: () => go(null) }, 'Alle Quellen'));
    if (scope) {
      bar.append(' › ', el('button', { onclick: () => go({ x: scope.x, dir: '' }) }, scope.x ? scope.x.label : 'Ablage'));
      let acc = ''; for (const part of scope.dir ? scope.dir.split('/') : []) { acc += (acc ? '/' : '') + part; const here = acc; bar.append(' › ', el('button', { onclick: () => go({ x: scope.x, dir: here }) }, part)); }
    }
    res.append(bar);
    if (!scope) {
      for (const x of extList()) { const c = EXT.get(x.id) || await extLoad(x); if (my !== seq) return; res.append(dirRow(x.label, c ? c.files.length + ' Dateien' : 'noch nicht gelesen', () => go({ x, dir: '' }))); }
      if (configured()) res.append(dirRow('Ablage (eigenes Repo)', ablageFiles().length + ' PDFs', () => go({ x: null, dir: '' })));
      if (!res.querySelector('.fdir')) res.append(el('p', { class: 'empty' }, 'Noch kein Repo verbunden: Einstellungen → „GitHub-Sync“ (eigene Ablage) oder „Fach-Repos“.'));
      else res.append(el('p', { class: 'note' }, 'Oder oben ein Suchwort eingeben – gesucht wird in Dateinamen und im Text aller Folien, Skripte und Übungen. Eingefügt wird hinter Seite ' + (at()) + '.'));
      return;
    }
    let files;
    if (scope.x) {
      let c = EXT.get(scope.x.id) || await extLoad(scope.x);
      if (!c) { try { busy('„' + scope.x.label + '“ wird gelesen …'); c = await extRefresh(scope.x); busy(null); } catch (e) { busy(null); res.append(el('p', { class: 'note' }, glErr(e))); return; } }
      files = c.files.map(f => ({ rel: f.path, path: f.path, sha: f.sha }));
    } else files = ablageFiles().map(pth => ({ rel: pth.slice(7), path: pth, sha: null }));
    if (my !== seq) return;
    const pre = scope.dir ? scope.dir + '/' : '', dirs = new Map(), list = [];
    for (const f of files) { if (!f.rel.startsWith(pre)) continue; const rest = f.rel.slice(pre.length), i = rest.indexOf('/'); if (i < 0) list.push(f); else { const d = pre + rest.slice(0, i); dirs.set(d, (dirs.get(d) || 0) + 1); } }
    for (const d of [...dirs.keys()].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }))) res.append(dirRow(d.slice(pre.length), dirs.get(d) + (dirs.get(d) === 1 ? ' Datei' : ' Dateien'), () => go({ x: scope.x, dir: d })));
    list.sort((a, b) => a.rel.localeCompare(b.rel, 'de', { numeric: true }));
    for (const f of list) {
      const name = baseName(f.rel);
      if (isDoc(f.path)) res.append(row({ x: scope.x, path: f.path, sha: f.sha, name, page: null, pdf: /\.pdf$/i.test(f.path), sc: 0, snip: '', text: null }));
      else res.append(el('div', { class: 'fhit muted' }, el('div', { class: 'fhead' }, el('span', { class: 'fname' }, name), el('span', { class: 'fpage' }, 'nicht einfügbar'))));
    }
    if (!dirs.size && !list.length) res.append(el('p', { class: 'empty' }, 'Leer.'));
  }
  const preview = async (h, box) => {
    if (box.firstChild) { box.textContent = ''; return; }
    const cv = el('canvas'); box.append(cv);
    try { const b = await bytesOf(h), doc = await C.PDFJS.getDocument({ data: b.slice(), isEvalSupported: false }).promise, pg = await doc.getPage((h.page || 0) + 1), vp = pg.getViewport({ scale: 1 }), sc = 440 / vp.width;
      cv.width = 440; cv.height = Math.round(vp.height * sc); await pg.render({ canvasContext: cv.getContext('2d'), viewport: pg.getViewport({ scale: sc }) }).promise; doc.destroy(); }
    catch (e) { box.textContent = 'Vorschau nicht möglich.'; }
  };
  const row = h => {
    const box = el('div');
    const acts = el('div', { class: 'facts' });
    if (h.pdf) {
      if (h.page != null) acts.append(el('button', { class: 'btn primary', onclick: () => insertPdf(h, h.page) }, icon('plus'), 'Seite ' + (h.page + 1) + ' einfügen'));
      acts.append(el('button', { class: 'btn' + (h.page == null ? ' primary' : ''), onclick: () => insertPdf(h, null) }, icon('pdf'), 'Ganze PDF einfügen'));
      acts.append(el('button', { class: 'btn', onclick: () => pickPages(h, box) }, 'Seiten wählen …'));
      if (h.page != null) acts.append(el('button', { class: 'btn', onclick: () => preview(h, box) }, 'Ansehen'));
    } else acts.append(el('button', { class: 'btn primary', onclick: () => insertText(h) }, icon('plus'), 'Als Text einfügen'));
    return el('div', { class: 'fhit' },
      el('div', { class: 'fhead' }, el('span', { class: 'fname' }, h.name), el('span', { class: 'fpage' }, (h.x ? h.x.label : 'Ablage') + (h.page != null ? ' · S. ' + (h.page + 1) : ''))),
      h.snip ? el('span', { class: 'rtext' }, h.snip) : h.snip === '' ? null : el('span', { class: 'rtext' }, h.path),
      acts, box);
  };
  let seq = 0, qT = 0;
  async function search() {
    const my = ++seq, q = inp.value.trim();
    note.textContent = idxNote();
    if (!q) { browse(); return; }
    const r = await C.searchAll(q, []); if (my !== seq || !r) return;
    const hits = extHits(r), seen = new Set(hits.map(h => h.sha + ':' + h.page));
    for (const x of extList()) { const c = EXT.get(x.id); if (!c) continue;       // Dateinamen
      for (const f of c.files) { if (!isDoc(f.path)) continue; const n = C.norm(f.path.replace(/\.[a-z0-9]+$/i, ''));
        if (r.terms.every(t => C.matchTerm(n, t)) && ![...seen].some(k => k.startsWith(f.sha))) hits.push({ x, path: f.path, sha: f.sha, name: baseName(f.path), page: null, pdf: /\.pdf$/i.test(f.path), sc: 0, snip: null, text: null }); } }
    if (configured() && ST) {                                                      // eigene Ablage
      const bySha = {}; for (const p of ablageFiles()) bySha[ST.shas[p]] = p;
      for (const [id, d] of r.ix.docs) { if (!d.ablage) continue; const path = bySha[id.slice(2)] || (ST.shas[d.ablage.path] ? d.ablage.path : null); if (!path) continue;
        d.n.forEach((t, i) => { let sc = 0, pos = -1; for (const term of r.terms) { const m = C.matchTerm(t, term); if (!m) return; sc += m.sc; if (pos < 0) pos = m.pos; }
          hits.push({ x: null, path, sha: null, name: baseName(path), page: i, pdf: true, sc, snip: C.snippet(d.raw[i], t, pos, r.terms) }); }); }
    }
    res.textContent = '';
    if (!hits.length) { res.append(el('p', { class: 'empty' }, 'Nichts gefunden.' + (idxNote() ? ' Der Inhalt wird noch gelesen – gleich noch einmal versuchen.' : ''))); return; }
    for (const h of hits.slice(0, 60)) res.append(row(h));
  }
  finderUpd = () => { note.textContent = idxNote(); };
  inp.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(search, 160); });
  search(); setTimeout(() => inp.focus(), 60);
  for (const x of extList()) extLoad(x).then(c => { if (c) extIndex(x, c).catch(() => {}); });
}
HK.barSearch = () => extList().length || configured() ? el('button', { class: 'ib', 'aria-label': 'Aus Repo einfügen', title: 'Aus Repo einfügen: Folien, Skripte, Übungen suchen oder durchblättern', onclick: () => finder() }, repoIcon()) : null;
HK.fromRepo = at => finder(at);
HK.fromRepo.ok = () => !!(extList().length || configured());
for (const x of extList()) {
  try { if (NATIVE && NATIVE.allowHost) NATIVE.allowHost(x.host); } catch (e) { /* Browser */ }
  extLoad(x).then(c => { if (!c || Date.now() - c.at > 6 * 3600 * 1000) extRefresh(x).catch(() => {}); else extIndex(x, c).catch(() => {}); });   // alle 6 Stunden neu lesen
}

loadState().then(() => { if (configured()) setStatus('pending'); }, () => {});
})();
