import { RemotePc, pair, readCode } from './relay.js';
import { extras } from './extras.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const phone = matchMedia('(max-width: 760px)');
const touch = matchMedia('(pointer: coarse)');
const installed = matchMedia('(display-mode: standalone)');

// En la web publicada (Vercel) la interfaz se conecta a tu computadora; servida por eterClod, es la misma dirección.
const hosted = Boolean(document.querySelector('meta[name=eterclod-web]'));
let pc = null;                    // { secret, name } con código, o { url, token } con túnel
if (hosted) try { pc = JSON.parse(localStorage.pc ?? 'null'); } catch {}
let remote = pc?.secret ? new RemotePc(pc.secret) : null;
function savePc(v) {
  if (v?.secret !== pc?.secret) { remote?.pause(); remote = v?.secret ? new RemotePc(v.secret) : null; }
  pc = v;
  try { localStorage.pc = JSON.stringify(v); } catch {}
}

function deviceName() {
  const ua = navigator.userAgent;
  const find = (list) => list.find(([re]) => re.test(ua))?.[1];
  return [find([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']]) ?? 'Dispositivo',
    installed.matches || navigator.standalone ? 'app instalada' : find([[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])].filter(Boolean).join(', ');
}
async function connectCode(code) {
  const hint = $('login-hint'), before = hint.textContent;
  hint.textContent = 'Buscando tu computadora…';
  try { savePc(await pair(code, deviceName(), () => { hint.textContent = 'Ahora aceptá la conexión en tu computadora: escribí s y apretá Enter.'; })); }
  finally { hint.textContent = before; }
  return true;
}

/** Entiende el enlace del QR, el enlace directo de la computadora o la clave sola. */
function readLink(text) {
  const [, before, hash] = /^([^#]*)#(.*)$/.exec(text) ?? [];
  if (hash === undefined) return { url: pc?.url, key: text };
  const p = new URLSearchParams(hash);
  try {
    const u = new URL(p.get('pc') ?? before);
    if (u.protocol === 'https:' || u.hostname === 'localhost') return { url: u.origin, key: p.get('key') };
  } catch {}
  return {};
}
async function connectPc(text) {
  const { url, key } = readLink(text);
  if (!url || !key) throw new Error('Escribí las 8 letras y números que muestra eterClod en tu computadora.');
  // Un enlace ajeno podría llevarte a la computadora de otra persona.
  if (url !== pc?.url && !await ask({ title: '¿Conectar con esta computadora?', text: new URL(url).host + '. Seguí sólo si es la tuya: ahí van a parar los comandos y archivos que escribas.', yes: 'Conectar' })) return false;
  const old = pc;
  remote = null;
  pc = { url, token: null };
  try { savePc({ url, token: (await api('POST', 'login', { key })).token }); } catch (e) { pc = old; throw e; }
  return true;
}

let toastTimer;
function toast(msg) {
  $('toast').textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4500);
}

function online(ok) {
  $('link').textContent = ok ? 'Conectado' : 'Sin conexión';
  $('link').classList.toggle('off', !ok);
  $('offline').hidden = ok || app.hidden;
}

function icon(name, cls = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '/icons.svg#' + name);
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

/** Reemplaza prompt() y confirm(). Con `value` pide un texto; devuelve null si se cancela. */
function ask({ title, text = '', yes, value }) {
  const box = $('ask'), input = $('ask-input');
  if (box.open) return Promise.resolve(null);
  $('ask-title').textContent = title;
  $('ask-text').textContent = text;
  $('ask-yes').textContent = yes;
  input.hidden = value === undefined;
  input.disabled = input.hidden;
  input.value = value ?? '';
  box.returnValue = '';
  box.showModal();
  if (input.hidden) $('ask-no').focus();
  else { input.focus(); input.setSelectionRange(value.lastIndexOf('/') + 1, value.length); }
  return new Promise((done) => {
    box.addEventListener('close', () => {
      const ok = box.returnValue === 'yes';
      done(!ok ? null : value === undefined ? true : input.value.trim() || null);
    }, { once: true });
  });
}
$('ask-no').onclick = () => $('ask').close();

async function api(method, url, data) {
  let res;
  try {
    if (remote) { const r = await remote.request(method, url, data); res = { ok: r.status === 200, status: r.status, json: async () => r.data }; }
    else res = await fetch((pc?.url ?? '') + '/api/' + url, { method, body: data && JSON.stringify(data), headers: pc?.token ? { Authorization: 'Bearer ' + pc.token } : {} });
  } catch {
    online(false);
    throw Object.assign(new Error('No hay conexión con la computadora'), { status: 0 });
  }
  const out = await res.json().catch(() => ({}));
  if (res.ok) { online(true); return out; }
  if (res.status === 401 && url !== 'login') showLogin();
  throw Object.assign(new Error(out.error || 'La computadora no responde'), { status: res.status });
}
const q = encodeURIComponent;
const act = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };

/** Vistas: home (Launchpad), files, editor, term. En PC las tres últimas conviven. */
function go(view) {
  const was = app.dataset.view;
  app.dataset.view = view;
  if (view === 'editor' && app.dataset.solo === 'term') setSolo(null);
  if (view === 'term' && app.dataset.solo === 'editor') setSolo(null);
  if (view === 'home') { if (was !== 'home' || !$('pad').children.length) openPad(''); }
  else { cm?.refresh(); fit(); }
  drawDock();
}
/** Qué ventana ocupa todo el lugar: 'editor', 'term' o ninguna. */
function setSolo(which) {
  if (which) app.dataset.solo = which; else delete app.dataset.solo;
  cm?.refresh();
}
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => go(b.dataset.go);

/* ---------- Libro, avisos, fotos y proyecto ---------- */
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
let info = { root: '', path: '', win: false };
const more = extras({
  api, el, icon, ask, toast, act, place,
  launch: (a, start) => launch(a, start), refreshTree: () => refreshTree(), info: () => info, away: () => app.hidden,
  async openFile(path, line) { await openFile(path); if (line && file?.path === path) { cm.setCursor(line - 1, 0); cm.scrollIntoView(null, 120); cm.focus(); } },
});

/* ---------- Archivos ---------- */
const open = new Set(['']);       // carpetas desplegadas
const listing = new Map();        // carpeta -> entradas
let folder = '';                  // carpeta donde se crea lo nuevo
let shownTree = '';

const TONES = { js: '#d9a514', ts: '#4a8fd6', css: '#9a78d6', html: '#e2683c', py: '#4f9bc4', md: '#6fa08a', sql: '#c77d4a', vue: '#48ad7f', rs: '#c4704a', image: '#c76b98', pdf: '#d4533c' };
const KINDS = {
  js: 'js', mjs: 'js', cjs: 'js', ts: 'ts', jsx: 'jsx', tsx: 'tsx', css: 'css', scss: 'css', html: 'html', htm: 'html', py: 'py', md: 'md', sql: 'sql', vue: 'vue', rs: 'rs', csv: 'csv',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image', ico: 'image', zip: 'zip', gz: 'zip', pdf: 'pdf',
  json: 'code', yml: 'code', yaml: 'code', toml: 'code', xml: 'code', sh: 'code', go: 'code', java: 'code', c: 'code', cpp: 'code', php: 'code', rb: 'code', swift: 'code',
};
const kindOf = (name) => KINDS[name.split('.').pop().toLowerCase()] ?? 'text';
const toneOf = (name) => TONES[kindOf(name).replace(/x$/, '')];
function fileIcon(name) {
  const kind = kindOf(name);
  const el = icon('f-' + kind, 'kind');
  const tone = toneOf(name);
  if (tone) el.style.setProperty('--tone', tone);
  return el;
}

async function refreshTree() {
  await Promise.all([...open].map(async (d) => {
    try { listing.set(d, await api('GET', 'ls?path=' + q(d))); } catch (e) {
      if (!e.status) throw e;
      if (d === '') throw e;
      open.delete(d); listing.delete(d);
      if (e.status !== 404) toast(e.message);
    }
  }));
  drawTree();
}

function drawTree() {
  const state = JSON.stringify([[...open], [...listing], file?.path]);
  if (state === shownTree) return;
  shownTree = state;
  const focused = document.activeElement?.dataset?.path;
  const rows = [];
  (function walk(dir, depth) {
    for (const e of listing.get(dir) ?? []) {
      const p = dir ? dir + '/' + e.name : e.name;
      const b = document.createElement('button');
      b.title = e.name;
      const label = document.createElement('span');
      label.textContent = e.name;
      if (e.dir) b.append(icon('caret', 'caret'), icon(open.has(p) ? 'folder-open' : 'folder', 'kind'), label);
      else b.append(fileIcon(e.name), label);
      b.dataset.path = p;
      b.style.setProperty('--d', depth);
      b.className = e.dir ? 'dir' : 'file';
      if (e.dir) b.setAttribute('aria-expanded', open.has(p));
      if (p === file?.path) b.classList.add('on');
      b.onclick = act(e.dir ? () => toggle(p) : () => openFile(p));
      rows.push(b);
      if (e.dir && open.has(p)) walk(p, depth + 1);
    }
  })('', 0);
  $('tree').replaceChildren(...rows);
  if (focused !== undefined) rows.find((r) => r.dataset.path === focused)?.focus({ preventScroll: true });
}

async function toggle(p) {
  folder = p;
  if (open.has(p)) { open.delete(p); folder = p.split('/').slice(0, -1).join('/'); drawTree(); return; }
  open.add(p);
  await refreshTree();
}

async function askPath(title) {
  const name = await ask({ title, text: 'En ' + (folder || $('root').textContent), yes: 'Crear', value: '' });
  return name && (folder ? folder + '/' + name : name);
}
$('new-file').onclick = act(async () => {
  const p = await askPath('Nuevo archivo');
  if (!p || !await leaveFile()) return;
  await api('PUT', 'file', { path: p, text: '', mtime: null });
  await openFile(p, true);
  await refreshTree();
});
$('new-dir').onclick = act(async () => {
  const p = await askPath('Nueva carpeta');
  if (!p) return;
  await api('POST', 'mkdir', { path: p });
  await refreshTree();
  if (app.dataset.view === 'home') await openPad(padDir);
});

/* ---------- Editor ---------- */
let file = null;                  // { path, mtime, eol, clean }
let cm = null;
CodeMirror.modeURL = '/vendor/cm/mode/%N/%N.js';

const dirty = () => Boolean(file) && !cm.isClean(file.clean);
const leaveFile = async () => !dirty() || await ask({ title: `¿Descartar los cambios de ${file.path.split('/').pop()}?`, text: 'Todavía no los guardaste.', yes: 'Descartar' });

function paintEditor() {
  const parts = file?.path.split('/') ?? [''];
  const dir = document.createElement('small');
  dir.textContent = parts.slice(0, -1).map((x) => x + ' / ').join('');
  $('file-name').replaceChildren(dir, parts.at(-1));
  $('file-name').title = file?.path ?? '';
  $('file-icon').replaceChildren(...(file ? [fileIcon(parts.at(-1))] : []));
  if (app.classList.toggle('has-file', Boolean(file)) === false && app.dataset.solo === 'editor') setSolo(null);
  drawDock();
  $('file-name').classList.toggle('dirty', dirty());
  $('save').disabled = !dirty();
}

function load(path, { text, mtime }) {
  if (!cm) {
    cm = CodeMirror($('code'), {
      lineNumbers: true, lineWrapping: phone.matches, inputStyle: touch.matches ? 'contenteditable' : 'textarea',
      extraKeys: {
        'Ctrl-S': () => save(), 'Cmd-S': () => save(),
        Tab: (c) => c.somethingSelected() ? c.indentSelection('add') : c.execCommand('insertSoftTab'),
      },
    });
    cm.on('change', () => { if (file) paintEditor(); });
  }
  const reload = file?.path === path;
  const at = cm.getCursor(), scroll = cm.getScrollInfo();
  file = null;
  cm.setValue(text);
  if (reload) { cm.setCursor(at, null, { scroll: false }); cm.scrollTo(scroll.left, scroll.top); } else cm.clearHistory();
  // CodeMirror normaliza los saltos de línea; guardamos el original para no cambiar un archivo de Windows.
  file = { path, mtime, eol: text.includes('\r\n') ? '\r\n' : '\n', clean: cm.changeGeneration(true) };
  const info = CodeMirror.findModeByFileName(path.split('/').pop());
  cm.setOption('mode', info?.mime ?? null);
  if (info) CodeMirror.autoLoadMode(cm, info.mode);
  $('conflict').hidden = true;
  paintEditor();
  drawTree();
  cm.refresh();
}

let opening = 0;
async function openFile(path, discard = false) {
  if (!discard && file?.path !== path && !await leaveFile()) return;
  if (file?.path !== path) {
    const mine = ++opening;
    const data = await api('GET', 'file?path=' + q(path));
    if (mine !== opening) return;
    load(path, data);
    folder = path.split('/').slice(0, -1).join('/');
    // Que la barra lateral muestre dónde está.
    path.split('/').slice(0, -1).forEach((_, i, parts) => open.add(parts.slice(0, i + 1).join('/')));
    refreshTree().catch(() => {});
  }
  go('editor');
  cm.refresh();
  if (/(^|\/)(CLAUDE|AGENTS)(\.local)?\.md$/.test(path)) more.tip('instrucciones', 'editor');
}

let saving = false;
const save = act(async (force = false) => {
  if (!file || saving || (!dirty() && !force)) return;
  saving = true;
  const f = file, gen = cm.changeGeneration(true);
  try {
    if (force) f.mtime = (await api('GET', 'mtime?path=' + q(f.path)).catch((e) => { if (e.status === 404) return { mtime: null }; throw e; })).mtime;
    const { mtime } = await api('PUT', 'file', { path: f.path, text: cm.getValue(f.eol), mtime: f.mtime });
    f.mtime = mtime;
    f.clean = gen;
    if (file === f) { $('conflict').hidden = true; paintEditor(); }
    toast('Guardado');
  } catch (e) {
    if (e.status !== 409) throw e;
    if (file === f) $('conflict').hidden = false;
  } finally { saving = false; }
});
$('save').onclick = () => save();
$('keep-mine').onclick = () => save(true);
$('take-theirs').onclick = act(async () => load(file.path, await api('GET', 'file?path=' + q(file.path))));

function closeFile() {
  file = null;
  $('conflict').hidden = true;
  paintEditor();
  drawTree();
}
$('close-file').onclick = act(async () => {
  if (!await leaveFile()) return;
  closeFile();
  if (phone.matches) go('files'); else if (!current) go('home');
});
$('ed-red').onclick = () => $('close-file').click();
$('ed-yellow').onclick = () => current ? setSolo('term') : go('home');
$('ed-green').onclick = () => setSolo(app.dataset.solo === 'editor' ? null : 'editor');

$('rename').onclick = act(async () => {
  const f = file, to = await ask({ title: 'Renombrar', text: 'Podés cambiar también la carpeta.', yes: 'Renombrar', value: f.path });
  if (!to || to === f.path) return;
  await api('POST', 'rename', { from: f.path, to });
  f.path = to;
  paintEditor();
  await refreshTree();
});
$('delete').onclick = act(async () => {
  const f = file;
  if (!await ask({ title: `¿Borrar ${f.path.split('/').pop()}?`, text: 'Se borra de la computadora y no va a la papelera.', yes: 'Borrar' })) return;
  await api('DELETE', 'file?path=' + q(f.path));
  if (file === f) closeFile();
  await refreshTree();
  if (phone.matches) go('files'); else if (!file && !current) go('home');
});
addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });

/** Los agentes cambian archivos mientras mirás: seguimos el disco. */
async function followFile() {
  const f = file;
  if (!f || saving) return;
  let now;
  try { now = (await api('GET', 'mtime?path=' + q(f.path))).mtime; } catch (e) { if (e.status === 404) now = -1; else throw e; }
  if (file !== f || saving || now === f.mtime) return;
  if (now === -1 || dirty()) { $('conflict').hidden = now === -1 && !dirty(); return; }
  const data = await api('GET', 'file?path=' + q(f.path));
  if (file === f && !dirty() && !saving) load(f.path, data);
}

/* ---------- Terminales ---------- */
const terms = new Map();          // id -> { id, name, xterm, fit, el, ws }
let current = null;
let ctrl = false;

function setCtrl(on) { ctrl = on; $('ctrl')?.setAttribute('aria-pressed', on); }

/** Enciende el farol de la pestaña mientras llega salida. */
function light(t) {
  t.lamp.classList.add('lit');
  lightDock(t.agent);
  clearTimeout(t.dim);
  t.dim = setTimeout(() => { t.lamp.classList.remove('lit'); lightDock(t.agent); }, 1400);
}

function connect(t) {
  clearTimeout(t.retry);
  const ws = remote ? remote.terminal(t.id) : new WebSocket((pc?.url ?? location.origin).replace(/^http/, 'ws') + '/ws/term/' + t.id, pc ? ['eterclod', 't.' + pc.token] : []);
  t.ws = ws;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.t === 'out') { t.xterm.write(m.d); light(t); }
    if (m.t === 'reset') {
      t.xterm.reset();
      t.xterm.resize(m.c, m.r);
      t.xterm.write(m.d, () => { if (t === current) fit(true); });
      online(true);
    }
    if (m.t === 'exit') drop(t.id);
  };
  ws.onclose = () => {
    if (t.ws !== ws || !terms.has(t.id)) return;
    online(false);
    t.retry = setTimeout(() => connect(t), 1500);
  };
}

const wire = (t, msg) => {
  if (t.ws.readyState !== WebSocket.OPEN) { toast('No se envió: no hay conexión'); return false; }
  t.ws.send(JSON.stringify(msg));
  return true;
};

const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
/** xterm sólo entiende colores simples: resuelve cualquier color CSS a #rrggbb. */
function hex(name) {
  const probe = document.createElement('i');
  probe.style.color = `var(${name})`;
  $('term').append(probe);
  pen.fillStyle = getComputedStyle(probe).color;
  probe.remove();
  pen.fillRect(0, 0, 1, 1);
  return '#' + [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join('');
}
const termSize = () => look.get().code - (phone.matches ? 1 : 0);
function termTheme() {
  const bg = hex('--night');
  return {
    background: bg, foreground: hex('--ink-on-night'), cursor: hex('--accent'), cursorAccent: bg, selectionBackground: '#4a6a94',
    scrollbarSliderBackground: 'rgba(255,255,255,.14)', scrollbarSliderHoverBackground: 'rgba(255,255,255,.26)', scrollbarSliderActiveBackground: 'rgba(255,255,255,.34)', overviewRulerBorder: bg,
    black: '#1d3150', brightBlack: hex('--mute-on-night'), red: '#ff7d66', brightRed: '#ffa28f', green: '#8fd49a', brightGreen: '#b0e6b4', yellow: '#ffc37a', brightYellow: '#ffdba6',
    blue: '#7db5ee', brightBlue: '#a5cef6', magenta: '#d8a0d8', brightMagenta: '#ebc0ea', cyan: '#7dd3cf', brightCyan: '#a9e8e2', white: '#d3dde8', brightWhite: '#ffffff',
  };
}
function repaint() {
  const theme = termTheme();
  for (const t of terms.values()) { t.xterm.options.theme = theme; t.xterm.options.fontSize = termSize(); }
  document.querySelector('meta[name=theme-color]').content = theme.background;
  fit();
  cm?.refresh();
}
addEventListener('look', repaint);

function add({ id, name, agent }) {
  const el = document.createElement('div');
  el.className = 'screen';
  el.hidden = true;
  $('screens').append(el);
  const xterm = new Terminal({
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono'),
    fontSize: termSize(), scrollback: 2000, cursorBlink: true, macOptionIsMeta: true, overviewRuler: { width: 8 },
    theme: termTheme(),
  });
  const fitter = new FitAddon.FitAddon();
  xterm.loadAddon(fitter);
  xterm.loadAddon(new WebLinksAddon.WebLinksAddon());
  // El servidor ya contesta estas consultas; si también lo hiciéramos acá, aparecería texto basura.
  for (const id of [{ final: 'c' }, { prefix: '>', final: 'c' }, { final: 'n' }, { prefix: '?', final: 'n' },
    { intermediates: '$', final: 'p' }, { prefix: '?', intermediates: '$', final: 'p' }]) {
    xterm.parser.registerCsiHandler(id, () => true);
  }
  const lamp = document.createElement('i');
  lamp.className = 'lamp';
  const t = { id, name, agent, xterm, fitter, el, lamp, born: Date.now() };
  xterm.onData((d) => {
    if (ctrl && d.length === 1) { d = String.fromCharCode(d.toUpperCase().charCodeAt(0) & 31); setCtrl(false); }
    wire(t, { t: 'in', d });
  });
  terms.set(id, t);
  xterm.open(el);
  connect(t);
  return t;
}

function drop(id) {
  const t = terms.get(id);
  if (!t) return;
  terms.delete(id);
  clearTimeout(t.retry);
  t.ws.close();
  t.xterm.dispose();
  t.el.remove();
  if (current === t) { current = null; show([...terms.keys()].pop()); } else drawTabs();
  if (!current && app.dataset.solo === 'term') setSolo(null);
  if (!current && (phone.matches ? app.dataset.view === 'term' : !file && app.dataset.view !== 'files')) go('home');
}

function show(id) {
  current = terms.get(id) ?? null;
  for (const t of terms.values()) t.el.hidden = t !== current;
  app.classList.toggle('has-term', Boolean(current));
  $('keys').hidden = $('say').hidden = !current || !(touch.matches || phone.matches);
  drawTabs();
  fit();
  if (current && !touch.matches && app.dataset.view !== 'home') current.xterm.focus();
}

function drawTabs() {
  drawDock();
  $('tabs').replaceChildren(...[...terms.values()].map((t) => {
    const tab = document.createElement('div');
    tab.className = 'tab' + (t === current ? ' on' : '');
    const name = document.createElement('button');
    name.className = 'name';
    name.append(t.lamp, t.name);
    name.setAttribute('aria-pressed', t === current);
    name.onclick = () => show(t.id);
    if (t === current) $('tm-red').onclick = () => close.click();
    const close = document.createElement('button');
    close.className = 'shut';
    close.append(icon('x'));
    close.setAttribute('aria-label', 'Cerrar ' + t.name);
    close.onclick = act(async () => {
      if (!await ask({ title: `¿Cerrar ${t.name}?`, text: 'Se corta lo que esté corriendo.', yes: 'Cerrar' })) return;
      await api('DELETE', 'terms?id=' + t.id);
    });
    tab.append(name, close);
    return tab;
  }));
}

/** El tamaño lo define el dispositivo que se está usando. */
function fit(force = false) {
  const t = current;
  if (!t || !t.el.offsetHeight) return;
  const { cols, rows } = t.xterm;
  t.fitter.fit();
  if ((force || cols !== t.xterm.cols || rows !== t.xterm.rows) && t.ws.readyState === WebSocket.OPEN) {
    wire(t, { t: 'size', c: t.xterm.cols, r: t.xterm.rows });
  }
}
let fitTimer;
new ResizeObserver(() => { clearTimeout(fitTimer); fitTimer = setTimeout(fit, 60); }).observe($('screens'));

/** Lo que avisó Claude: terminó o espera respuesta. */
function setNote(t, note) {
  if (t.note === note) return;
  t.note = note;
  t.lamp.classList.toggle('permiso', note === 'permiso');
  t.lamp.classList.toggle('listo', note === 'listo');
  t.lamp.title = { permiso: 'Espera tu respuesta', listo: 'Terminó' }[note] ?? '';
  if (note) more.tip(note);
}

async function syncTerms(state) {
  const ids = new Set(state.terms.map((t) => t.id));
  for (const id of [...terms.keys()]) if (!ids.has(id)) drop(id);
  for (const t of state.terms) if (!terms.has(t.id)) { add(t); if (!current) show(t.id); else drawTabs(); }
  for (const t of state.terms) if (terms.has(t.id)) setNote(terms.get(t.id), t.note);
  if ([...terms.values()].some((t) => t.agent === 'claude' && Date.now() - t.born > 40 * 60_000)) more.tip('largo');
}

$('tm-yellow').onclick = () => file ? setSolo('editor') : go('home');
$('tm-green').onclick = () => setSolo(app.dataset.solo === 'term' ? null : 'term');

async function launch(agent, start) {
  if (agent === 'claude' && account && !account.loggedIn) { openAccount(true); return; }
  const t = await api('POST', 'terms', { agent: agent === 'terminal' ? undefined : agent, start });
  if (!terms.has(t.id)) add(t);
  go('term');
  show(t.id);
  if (agent !== 'terminal') more.tip([...terms.values()].filter((x) => x.agent !== 'terminal').length > 1 ? 'paralelo' : 'claude');
}
/** Como en una Mac: si ya está abierto lo trae al frente, si no lo abre. */
async function focusApp(agent) {
  const mine = [...terms.values()].filter((t) => t.agent === agent);
  if (!mine.length) return launch(agent);
  const at = app.dataset.view === 'term' ? mine.indexOf(current) : -1;
  const next = mine[(at + 1) % mine.length] ?? mine[0];
  const target = app.dataset.view !== 'term' && mine.includes(current) ? current : next;
  go('term');
  show(target.id);
}

function art(src) {
  const box = document.createElement('span');
  box.className = 'art';
  if (typeof src === 'string') {
    const img = new Image();
    img.src = `/apps/${src}.svg`;
    img.alt = '';
    img.draggable = false;
    box.append(img);
  } else box.append(src);
  return box;
}
function docArt(name) {
  const d = document.createElement('span'), ext = name.includes('.') ? name.split('.').pop() : '';
  d.className = 'doc';
  const tone = toneOf(name);
  if (tone) d.style.setProperty('--tone', tone);
  const em = document.createElement('em');
  em.textContent = ext.length <= 4 ? ext.toUpperCase() : '';
  d.append(document.createElement('u'), em);
  return d;
}
function packArt(entries) {
  const d = document.createElement('span');
  d.className = 'pack';
  for (const e of entries.filter((x) => !x.name.startsWith('.')).slice(0, 9)) {
    const i = document.createElement('i');
    if (e.dir) i.className = 'sub'; else if (toneOf(e.name)) i.style.setProperty('--tone', toneOf(e.name));
    d.append(i);
  }
  return d;
}

/* ---------- Launchpad ---------- */
let agentList = [];
let padDir = '';
let padTurn = 0;

const apps = () => [
  ...agentList.map((a) => ({ name: a.name, art: a.id, run: () => focusApp(a.id) })),
  { name: 'Terminal', art: 'terminal', run: () => focusApp('terminal') },
  { name: 'Archivos', art: 'files', run: () => { app.classList.remove('no-side'); go('files'); } },
  ...more.apps(),
  { name: 'Nuevo archivo', art: 'new-file', run: () => { folder = padDir; $('new-file').click(); } },
  { name: 'Nueva carpeta', art: 'new-folder', run: () => { folder = padDir; $('new-dir').click(); } },
  { name: 'Cuenta', art: 'account', run: () => openAccount() },
  { name: 'Ajustes', art: 'settings', run: openLook },
  ...(installed.matches || navigator.standalone ? [] : [{ name: 'Instalar app', art: 'install', run: act(openInstall) }]),
  { name: 'Salir', art: 'exit', run: () => $('logout').click() },
];

function padItem({ name, sub, art: a, run }) {
  const b = document.createElement('button'), label = document.createElement('span');
  label.textContent = name;
  b.title = name;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; label.append(s); }
  b.append(art(a), label);
  b.onclick = act(run);
  return b;
}
const entryItem = (e, path, sub, inside = []) => padItem({
  name: e.name, sub, art: e.dir ? packArt(inside) : docArt(e.name), run: () => e.dir ? openPad(path) : openFile(path),
});

function fillPad(items, empty) {
  $('pad').replaceChildren(...items);
  $('pad-empty').hidden = items.length > 0;
  $('pad-empty').textContent = empty;
}

async function openPad(dir) {
  const turn = ++padTurn;
  padDir = dir;
  $('search-text').value = '';
  $('pad-back').hidden = !dir;
  $('pad-back').lastElementChild.textContent = dir.split('/').pop();
  if (!touch.matches && app.dataset.view === 'home' && !document.querySelector('dialog[open]')) $('search-text').focus({ preventScroll: true });
  try {
    const entries = (await api('GET', 'ls?path=' + q(dir))).filter((e) => !e.name.startsWith('.'));
    const at = (e) => dir ? dir + '/' + e.name : e.name;
    const inside = await Promise.all(entries.map((e, i) => e.dir && i < 24 ? api('GET', 'ls?path=' + q(at(e))).catch(() => []) : []));
    if (turn !== padTurn) return;
    const items = entries.map((e, i) => entryItem(e, at(e), '', inside[i]));
    fillPad(dir ? items : [...apps().map(padItem), ...items], 'Esta carpeta está vacía.');
    $('pad').scrollTop = 0;
  } catch (e) {
    if (turn === padTurn) { if (dir) openPad(''); else fillPad(apps().map(padItem), ''); toast(e.message); }
  }
}
$('pad-back').onclick = () => openPad(padDir.split('/').slice(0, -1).join('/'));

let searchTimer;
$('search-text').oninput = () => {
  const text = $('search-text').value.trim();
  clearTimeout(searchTimer);
  if (!text) { openPad(padDir); return; }
  const turn = ++padTurn;
  searchTimer = setTimeout(act(async () => {
    const plain = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const found = await api('GET', 'find?q=' + q(text));
    if (turn !== padTurn) return;
    $('pad-back').hidden = true;
    fillPad([...apps().filter((a) => plain(a.name).includes(plain(text))).map(padItem),
      ...found.map((e) => entryItem(e, e.path, e.path.split('/').slice(0, -1).join('/')))], `No hay nada que se llame “${text}”.`);
  }), 140);
};
$('search-text').onkeydown = (e) => {
  if (e.key === 'Enter' && $('search-text').value.trim()) $('pad').firstElementChild?.click();
  if (e.key === 'ArrowDown') { e.preventDefault(); $('pad').firstElementChild?.focus(); }
};
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || app.dataset.view !== 'home' || app.hidden || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  if ($('search-text').value || padDir) openPad($('search-text').value ? padDir : '');
  else if (file || current) go(current ? 'term' : 'editor');
});

/* ---------- Dock ---------- */
let shownDock = '';
function drawDock() {
  const view = app.dataset.view, running = new Set([...terms.values()].map((t) => t.agent));
  const items = [
    { id: 'launchpad', name: 'Launchpad', on: view === 'home', run: () => go(view === 'home' && (file || current) && !phone.matches ? (current ? 'term' : 'editor') : 'home') },
    { id: 'files', name: 'Archivos', on: phone.matches ? view === 'files' : view !== 'home' && !app.classList.contains('no-side'), run: () => {
      const showing = app.dataset.view !== 'home' && !app.classList.contains('no-side');
      app.classList.toggle('no-side', showing && !phone.matches);
      if (phone.matches || !showing) go('files'); else drawDock();
    } },
    { id: 'editor', name: 'Editor', cls: 'phone', on: view === 'editor', run: () => go('editor') },
    ...agentList.map((a) => ({ id: a.id, name: a.name, on: running.has(a.id), run: () => focusApp(a.id) })),
    { id: 'terminal', name: 'Terminal', on: running.has('terminal'), run: () => focusApp('terminal') },
    ...(file ? [null, { id: 'file', name: file.path.split('/').pop(), cls: 'wide', doc: true, on: true, run: () => go('editor') }] : []),
  ];
  const state = JSON.stringify([items, phone.matches]);
  if (state === shownDock) return;
  shownDock = state;
  $('dock').replaceChildren(...items.map((it) => {
    if (!it) { const hr = document.createElement('hr'); hr.className = 'wide'; return hr; }
    const b = document.createElement('button'), dot = document.createElement('i'), tip = document.createElement('span');
    b.className = [it.cls, it.on && 'on'].filter(Boolean).join(' ');
    b.dataset.app = it.id;
    b.setAttribute('aria-label', it.name);
    dot.className = 'dot';
    tip.className = 'tip';
    tip.textContent = it.name;
    b.append(art(it.doc ? docArt(it.name) : it.id), dot, tip);
    b.onclick = act(() => {
      const opening = it.id !== 'file' && !it.on && !['launchpad', 'files', 'editor'].includes(it.id);
      const job = it.run();
      if (opening) $('dock').querySelector(`[data-app=${it.id}]`)?.classList.add('hop');
      return job;
    });
    return b;
  }));
  for (const a of running) lightDock(a);
}
function lightDock(agent) {
  const lit = [...terms.values()].some((t) => t.agent === agent && t.lamp.classList.contains('lit'));
  $('dock').querySelector(`[data-app=${agent}]`)?.classList.toggle('lit', lit);
}
// Agrandado según la distancia al mouse, sobre las posiciones en reposo.
let rest = null;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
$('dock').onpointermove = (e) => {
  if (e.pointerType !== 'mouse' || phone.matches || calm.matches || !look.get().magnify) return;
  const box = $('dock').getBoundingClientRect(), mid = box.left + box.width / 2;
  const kids = [...$('dock').querySelectorAll('button')].filter((b) => b.offsetWidth);
  if (rest?.length !== kids.length) {
    let x = 9; const centers = [];
    for (const k of $('dock').children) { if (!k.offsetWidth) continue; const w = k.tagName === 'HR' ? 7 : 50; if (w === 50) centers.push(x + 25); x += w + 7; }
    rest = { length: kids.length, centers, width: x + 2 };
  }
  $('dock').classList.add('live');
  // Pasa el mouse a coordenadas del Dock en reposo, para que no tiemble al crecer.
  const px = (e.clientX - mid) * (rest.width / box.width) + rest.width / 2;
  kids.forEach((k, i) => {
    const d = Math.min(Math.abs(px - rest.centers[i]) / 150, 1);
    k.firstElementChild.style.setProperty('--zoom', 1 + .5 * Math.cos(d * Math.PI / 2) ** 2);
  });
};
$('dock').onpointerleave = () => {
  $('dock').classList.remove('live');
  rest = null;
  for (const a of $('dock').querySelectorAll('.art')) a.style.removeProperty('--zoom');
};
phone.addEventListener('change', () => drawDock());

$('menu').addEventListener('beforetoggle', (e) => {
  if (e.newState !== 'open') return;
  const at = $('add-term').getBoundingClientRect();
  $('menu').style.top = at.bottom + 6 + 'px';
  $('menu').style.left = Math.max(12, Math.min(at.left - 8, innerWidth - 224)) + 'px';
});

const arrow = (c) => () => `\x1b${current.xterm.modes.applicationCursorKeysMode ? 'O' : '['}${c}`;
const KEYS = [
  ['Esc', '\x1b'], ['Ctrl', null], ['Tab', '\t'], ['⇧Tab', '\x1b[Z', 'Shift Tab'], ['↑', arrow('A'), 'Arriba'], ['↓', arrow('B'), 'Abajo'],
  ['←', arrow('D'), 'Izquierda'], ['→', arrow('C'), 'Derecha'], ['Enter', '\r'], ['^C', '\x03', 'Interrumpir'],
];
for (const [label, seq, aria] of KEYS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (aria) b.setAttribute('aria-label', aria);
  b.onpointerdown = (e) => e.preventDefault();   // no cierra el teclado del celular
  if (seq === null) { b.id = 'ctrl'; b.setAttribute('aria-pressed', 'false'); b.onclick = () => { setCtrl(!ctrl); if (ctrl) current.xterm.focus(); }; }
  else b.onclick = () => wire(current, { t: 'in', d: typeof seq === 'function' ? seq() : seq });
  $('keys').append(b);
}

const say = $('say-text');
const grow = () => { say.style.height = 'auto'; say.style.height = say.scrollHeight + 2 + 'px'; };
say.oninput = grow;
say.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch.matches) { e.preventDefault(); $('say').requestSubmit(); }
};
$('say').onsubmit = (e) => {
  e.preventDefault();
  const t = current, text = say.value;
  if (t.ws.readyState !== WebSocket.OPEN) { toast('No se envió: no hay conexión'); return; }
  setCtrl(false);
  if (text) t.xterm.paste(text);
  // Enter separado: pegado junto al texto, los agentes lo toman como salto de línea.
  setTimeout(() => wire(t, { t: 'in', d: '\r' }), text ? 120 : 0);
  say.value = '';
  grow();
};

/** Deja un texto listo para mandar, sin mandarlo. Sin terminal abierta, lo copia. */
async function place(text, end = true) {
  if (!current) {
    await navigator.clipboard.writeText(text).then(() => toast('Copiado. Abrí un agente y pegalo.'), () => toast('Abrí un agente primero y probá de nuevo.'));
    return;
  }
  go('term');
  if ($('say').hidden) { current.xterm.paste(text); current.xterm.focus(); return; }
  say.value = end ? [say.value.trimEnd(), text].filter(Boolean).join('\n') : text + say.value;
  grow();
  say.focus();
}

/* ---------- Pantalla ---------- */
$('split').onpointerdown = (e) => {
  $('split').setPointerCapture(e.pointerId);
  $('split').onpointermove = (m) => {
    const h = Math.min(Math.max(app.clientHeight - 18 - m.clientY, 130), app.clientHeight - 200);
    app.style.setProperty('--term-h', h + 'px');
  };
  $('split').onpointerup = $('split').onpointercancel = () => { $('split').onpointermove = null; cm?.refresh(); };
};
// En iPhone el teclado tapa la página en vez de achicarla.
function viewport() {
  const v = window.visualViewport;
  if (!v || v.scale > 1.01) return;
  document.documentElement.style.setProperty('--vh', v.height + 'px');
  app.classList.toggle('typing', touch.matches && v.height < screen.height * 0.6 && innerHeight > innerWidth * 0.5);
  scrollTo(0, 0);
}
window.visualViewport?.addEventListener('resize', viewport);

/* ---------- Inicio ---------- */
let running = false;
function showLogin() { running = false; $('asleep').hidden = true; app.hidden = true; $('offline').hidden = true; $('login').hidden = false; }

function clock() {
  const now = new Date();
  $('time').textContent = now.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit', hour12: false });
  $('date').textContent = now.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
}
clock();
setInterval(clock, 5000);

/* ---------- Ajustes ---------- */
function paintLook() {
  const p = look.get();
  for (const g of document.querySelectorAll('[data-pref]')) for (const b of g.children) b.setAttribute('aria-pressed', b.value === p[g.dataset.pref]);
  $('code-size').textContent = p.code + ' px';
  $('code-less').disabled = p.code <= 10;
  $('code-more').disabled = p.code >= 20;
  $('magnify').checked = p.magnify;
}
for (const g of document.querySelectorAll('[data-pref]')) for (const b of g.children) b.onclick = () => look.set(g.dataset.pref, b.value);
$('code-less').onclick = () => look.set('code', look.get().code - 1);
$('code-more').onclick = () => look.set('code', look.get().code + 1);
$('magnify').onchange = () => look.set('magnify', $('magnify').checked);
$('look-reset').onclick = () => look.reset();
addEventListener('look', paintLook);
paintLook();
document.querySelector('meta[name=theme-color]').content = hex('--night');
function openLook() { if ($('look').open) return; $('look').showModal(); $('look').querySelector('.scroll').scrollTop = 0; }
$('open-look').onclick = openLook;
for (const d of document.querySelectorAll('.panel')) {
  d.querySelector('.close').onclick = () => d.close();
  d.addEventListener('pointerdown', (e) => {   // tocar afuera cierra
    const r = d.getBoundingClientRect();
    if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close();
  });
}

/* ---------- Instalar como app ---------- */
async function openInstall() {
  if (window.installer) { const e = window.installer; window.installer = null; await e.prompt(); return; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const step = (title, text, ...more) => el('div', { className: 'step' }, el('b', { textContent: title }), el('p', { textContent: text }), ...more);
  let steps;
  if (!isSecureContext) steps = [step('Hace falta una dirección https', 'Los navegadores sólo instalan páginas seguras. Entrá con la dirección https de Tailscale; los pasos están en el README.')];
  else if (ios && remote) {
    steps = [
      step('1. Agregala al inicio', 'Tocá Compartir y después “Agregar a inicio”.'),
      step('2. Pedí otro código', 'En iPhone la app no comparte la sesión con Safari. En tu computadora, apretá Enter en la ventana de eterClod.'),
      step('3. Abrí eterClod desde el ícono', 'Escribí el código. Te lo pide una sola vez.'),
    ];
  } else if (ios) {
    const copy = el('button', { className: 'big', textContent: hosted ? 'Copiar enlace' : 'Copiar clave' });
    copy.onclick = act(async () => {
      // Safari exige que el portapapeles se pida dentro del toque.
      const text = api('POST', 'key', {}).then((r) => new Blob([hosted ? `${location.origin}/#pc=${encodeURIComponent(pc.url)}&key=${r.key}` : r.key], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]);
      copy.textContent = 'Copiado';
    });
    steps = [
      step(hosted ? '1. Copiá el enlace de tu computadora' : '1. Copiá tu clave', 'En iPhone la app no comparte la sesión con Safari: te lo pide una sola vez.', copy),
      step('2. Agregala al inicio', 'Tocá Compartir y después “Agregar a inicio”.'),
      step('3. Abrí eterClod desde el ícono', 'Pegá lo que copiaste y listo.'),
    ];
  } else steps = [step('Desde el menú del navegador', 'Elegí “Instalar app” o “Agregar a la pantalla principal”. Si no aparece, puede que ya esté instalada o que el navegador no lo permita: probá con Chrome o Edge.')];
  $('install-body').replaceChildren(el('div', { className: 'steps' }, ...steps));
  $('install').showModal();
}

/* ---------- Cuenta de Claude ---------- */
let account = null;               // lo que informa `claude auth status`
let afterLogin = false;           // abrir Claude Code al terminar
const PLANS = { pro: 'Plan Pro', max: 'Plan Max', team: 'Plan Team', enterprise: 'Plan Enterprise', free: 'Plan gratuito' };

function describe() {
  if (!account) return ['Cuenta de Claude', 'Consultando…'];
  if (!account.installed) return ['Claude Code', 'No está instalado'];
  if (!account.loggedIn) return ['Entrar con Claude', 'Sin cuenta conectada'];
  return [account.email ?? 'Cuenta conectada', PLANS[account.plan?.toLowerCase()] ?? account.org ?? (account.method === 'api_key' ? 'Clave de API' : 'Claude Code')];
}
function paintAccount() {
  const [name, plan] = describe();
  for (const box of [$('me'), $('look-me')]) {
    box.querySelector('b').textContent = name;
    box.querySelector('small').textContent = plan;
    const face = box.querySelector('.face');
    face.classList.toggle('out', !account?.loggedIn);
    face.replaceChildren(account?.loggedIn && account.email ? account.email[0].toUpperCase() : icon('user'));
  }
}
async function loadAccount() {
  account = await api('GET', 'account');
  paintAccount();
}

function hero(title, text) {
  const img = new Image();
  img.src = '/apps/account.svg';
  img.alt = '';
  return el('div', { className: 'hero' }, img, el('h3', { textContent: title }), el('p', { textContent: text }));
}
/** Botón que se bloquea mientras trabaja y muestra el error al lado. */
function doButton(label, main, job) {
  const b = el('button', { className: 'big' + (main ? ' main' : ''), textContent: label });
  b.onclick = async () => {
    const oops = $('account-body').querySelector('.oops');
    oops.textContent = '';
    b.disabled = true;
    try { await job(b); } catch (e) { oops.textContent = e.message; } finally { b.disabled = false; }
  };
  return b;
}
const drawAccount = (...kids) => $('account-body').replaceChildren(el('div', { className: 'steps' }, ...kids, el('p', { className: 'oops', role: 'alert' })));

function accountHome() {
  if (!account) return drawAccount(hero('Consultando tu cuenta', 'Le preguntamos a Claude Code en tu computadora.'));
  if (!account.installed) {
    return drawAccount(hero('Falta instalar Claude Code', 'Instalalo en la computadora donde corre eterClod y volvé a intentar.'),
      el('a', { className: 'big main', href: 'https://code.claude.com/docs/en/setup', target: '_blank', rel: 'noopener', textContent: 'Ver cómo instalarlo' }),
      doButton('Ya lo instalé', false, async () => { await loadAccount(); accountHome(); }));
  }
  if (!account.loggedIn) {
    return drawAccount(hero('Entrá con tu cuenta de Claude', 'Así Claude Code trabaja con tu plan en esta computadora. Tu contraseña la escribís sólo en claude.ai.'),
      doButton('Continuar con Claude', true, () => beginLogin('claudeai')),
      doButton('Usar una cuenta de Console (API)', false, () => beginLogin('console')));
  }
  const [name, plan] = describe();
  return drawAccount(hero(name, [plan, account.org].filter((x, i, l) => x && l.indexOf(x) === i).join(', ')),
    doButton('Abrir Claude Code', true, async () => { $('account').close(); await focusApp('claude'); }),
    doButton('Cambiar de cuenta', false, () => beginLogin('claudeai')),
    doButton('Cerrar sesión', false, async () => {
      if (!await ask({ title: '¿Cerrar la sesión de Claude?', text: 'Claude Code deja de funcionar en esta computadora hasta que vuelvas a entrar.', yes: 'Cerrar sesión' })) return;
      await api('POST', 'account/logout', {});
      await loadAccount();
      accountHome();
    }));
}

async function beginLogin(kind) {
  const { url } = await api('POST', 'account/login', { kind });
  const input = el('input', { type: 'text', placeholder: 'Pegá el código', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  input.setAttribute('aria-label', 'Código de claude.ai');
  const send = doButton('Conectar', true, async (b) => {
    if (!input.value.trim()) { input.focus(); return; }
    b.textContent = 'Conectando…';
    try { await api('POST', 'account/code', { code: input.value }); } finally { b.textContent = 'Conectar'; input.value = ''; }
    await finishLogin();
  });
  input.onkeydown = (e) => { if (e.key === 'Enter') send.click(); };
  drawAccount(
    el('div', { className: 'step' }, el('b', { textContent: '1. Entrá en claude.ai' }), el('p', { textContent: 'Se abre en otra pestaña. Iniciá sesión y autorizá Claude Code.' }),
      el('a', { className: 'big main', href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir claude.ai', icon('out'))),
    el('div', { className: 'step' }, el('b', { textContent: '2. Pegá el código que te muestra' }), el('p', { textContent: 'Si estás en la misma computadora, puede conectarse solo, sin código.' }), input, send),
    doButton('Volver', false, async () => { await api('POST', 'account/cancel', {}); accountHome(); }));
  watchLogin();
}
/** En la misma computadora el navegador completa el ingreso sin pedir código. */
let watching = 0;
async function watchLogin() {
  const mine = ++watching;
  while (mine === watching && $('account').open) {
    await new Promise((r) => setTimeout(r, 2500));
    if (mine !== watching || !$('account').open || document.hidden) continue;
    const now = await api('GET', 'account').catch(() => null);
    if (mine !== watching) return;
    if (now && !now.pending) { if (now.loggedIn) await finishLogin(); return; }
  }
}
async function finishLogin() {
  watching++;
  await loadAccount();
  if (!account.loggedIn) { accountHome(); throw new Error('No se completó el ingreso. Probá de nuevo.'); }
  if (afterLogin) { afterLogin = false; $('account').close(); await launch('claude'); } else accountHome();
  toast('Cuenta conectada');
}
function openAccount(thenLaunch = false) {
  afterLogin = thenLaunch;
  $('look').close();
  accountHome();
  if (!$('account').open) $('account').showModal();
  loadAccount().then(() => { if (!$('account-body').querySelector('input')) accountHome(); }, (e) => toast(e.message));
}
$('account').addEventListener('close', () => { if ($('account-body').querySelector('input')) api('POST', 'account/cancel', {}).catch(() => {}); watching++; });
$('me').onclick = () => openAccount();
$('look-me').onclick = () => openAccount();
paintAccount();

async function start() {
  const state = await api('GET', stateUrl());
  info = state;
  $('login').hidden = true;
  app.hidden = false;
  $('root').textContent = state.root;
  $('root').title = state.path;
  document.title = state.root + ' en eterClod';
  $('search-text').placeholder = 'Buscar en ' + state.root;
  agentList = state.agents;
  $('menu').replaceChildren(...[...agentList, { id: 'terminal', name: 'Terminal' }].map((a) => {
    const b = document.createElement('button');
    b.append(art(a.id), a.name);
    b.onclick = act(() => { $('menu').hidePopover(); return launch(a.id); });
    return b;
  }));
  viewport();
  await syncTerms(state);
  go(state.terms.length ? 'term' : 'home');
  await refreshTree();
  running = true;
  more.sync();
  // El aviso abre la terminal que lo mandó.
  const wanted = /^#term=(\d+)$/.exec(location.hash)?.[1];
  if (wanted) { history.replaceState(null, '', '/'); openTerm(wanted); }
  else if (remote && !state.terms.length) more.tip('dispositivo', 'home');
  if (app.dataset.view === 'home') more.tip((listing.get('') ?? []).some((e) => e.name === 'CLAUDE.md' || e.name === 'AGENTS.md') ? 'inicio' : 'sin-instrucciones', 'home');
  // La primera vez, lo primero es conectar la cuenta.
  loadAccount().then(() => { if (account.installed && !account.loggedIn && !document.querySelector('dialog[open]')) openAccount(); }, (e) => { if (e.status) { account = null; paintAccount(); } });
}

const stateUrl = () => 'state' + (more.pushId ? '?push=' + q(more.pushId) : '');
function openTerm(id) { if (terms.has(String(id))) { for (const d of document.querySelectorAll('dialog[open]')) d.close(); go('term'); show(String(id)); } }
navigator.serviceWorker?.addEventListener('message', async ({ data }) => { if (!running || !data?.term) return; if (!terms.has(data.term)) await tick(); openTerm(data.term); });

let busy = false;
let ticked = 0;
async function tick() {
  // Con código cada consulta gasta mensajes: se pregunta menos seguido.
  if (remote && Date.now() - ticked < 8500) return;
  ticked = Date.now();
  if (!running || busy || document.hidden) return;
  busy = true;
  try { const state = await api('GET', stateUrl()); info.mode = state.mode; await syncTerms(state); await refreshTree(); await followFile(); } catch {} finally { busy = false; }
}
setInterval(tick, 3000);
let resting;
document.addEventListener('visibilitychange', () => {
  clearTimeout(resting);
  if (document.hidden) { if (remote) resting = setTimeout(() => remote?.pause(), 30_000); return; }
  ticked = 0;
  for (const t of terms.values()) if (t.ws.readyState > 1) connect(t);
  fit(true);
  tick();
});

$('login').onsubmit = async (e) => {
  e.preventDefault();
  $('login-error').textContent = '';
  $('login').classList.remove('wrong');
  const text = $('key').value.trim();
  try {
    if (!hosted) await api('POST', 'login', { key: text });
    else if (readCode(text)) { const b = $('login').querySelector('.field button'); b.disabled = $('key').disabled = true; try { await connectCode(text); } finally { b.disabled = $('key').disabled = false; } }
    else if (!await connectPc(text)) return;
    $('key').value = '';
    await start();
  }
  catch (err) { $('login-error').textContent = err.message; $('login').classList.add('wrong'); $('key').select(); }
};
$('logout').onclick = act(async () => {
  if (!await leaveFile()) return;
  file = null;
  if (remote) { await api('DELETE', 'device'); savePc(null); }
  else if (hosted) savePc({ url: pc.url, token: null });
  else await api('POST', 'logout');
  location.reload();
});

await Promise.race([document.fonts.load('13px Commit'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});

if (hosted) {
  Object.assign($('key'), { type: 'text', placeholder: 'Código', autocomplete: 'one-time-code', autocapitalize: 'characters', spellcheck: false, className: 'code' });
  $('key').setAttribute('aria-label', 'Código de tu computadora');
  $('login-hint').textContent = 'Iniciá eterClod en tu computadora y escribí el código que muestra.';
  $('asleep').querySelector('p').textContent = pc?.url
    ? 'Este dispositivo guardó una conexión anterior, por túnel. Tocá el botón y escribí el código que muestra eterClod en tu computadora.'
    : 'Fijate que esté prendida, con internet y con eterClod abierto. Si le quitaste el acceso a este dispositivo, conectalo de nuevo con un código.';
  $('other-pc').hidden = false;
  $('other-pc').onclick = () => { savePc(null); location.reload(); };
}
const fromLink = /^#key=(.+)$/.exec(location.hash)?.[1];
const fromQr = hosted && /^#pc=/.test(location.hash) ? location.href : null;
if (fromLink || fromQr) history.replaceState(null, '', '/');
if (fromQr) await connectPc(fromQr).catch((e) => { $('login-error').textContent = e.message; });
else if (fromLink && !hosted) {
  await api('POST', 'login', { key: fromLink }).catch((e) => { $('login-error').textContent = e.message; });
}
/** Abre la app; si la computadora está apagada, espera a que vuelva. */
async function boot() {
  if (hosted && !pc?.token && !remote) return showLogin();
  try { await start(); $('asleep').hidden = true; }
  catch (e) {
    if (e.status === 401) return showLogin();
    if (e.status !== 0 && !(e.status >= 502)) { showLogin(); $('login-error').textContent = e.message; return; }
    app.hidden = true;
    $('asleep').hidden = false;
    setTimeout(boot, 3000);
  }
}
await boot();

if ('serviceWorker' in navigator && isSecureContext) {
  navigator.serviceWorker.register('/sw.js').then(async () => {
    // La primera visita todavía no pasó por el service worker: guarda lo que ya se cargó.
    const urls = performance.getEntriesByType('resource').map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && !u.pathname.startsWith('/api/')).map((u) => u.pathname);
    const cache = await caches.open('eterclod');
    await Promise.allSettled([...new Set(['/', '/app.js', '/extras.js', '/libro.js', '/project.js', '/icon.svg', '/icons.svg', ...urls])].map((u) => cache.add(u)));
  }).catch(() => {});
}
