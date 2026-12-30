// Libro, tips, prompts, fotos, cambios, avisos, dispositivos y «Preparar proyecto».
import { BOOK, CHECKED, PROMPTS, TIPS } from './libro.js';
import { SKILL, TEMPLATES, build, buildCoordinator, detect, review } from './project.js';

const $ = (id) => document.getElementById(id);
const plain = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const store = { get(k) { try { return JSON.parse(localStorage[k]); } catch { return null; } }, set(k, v) { try { localStorage[k] = JSON.stringify(v); } catch {} } };

/** `app` trae lo que ya sabe hacer la interfaz: api, el, icon, ask, toast, act, openFile, refreshTree, place, launch, info. */
export function extras(app) {
  const { api, el, icon, ask, toast, act } = app;
  const q = encodeURIComponent;

  /* ---------- Panel ---------- */
  const page = $('page'), body = $('page-body'), back = page.querySelector('.back');
  let turn = 0;
  function show(title, back_, ...kids) {
    turn++;
    $('page-title').textContent = title;
    back.hidden = !back_;
    back.onclick = back_;
    body.replaceChildren(...kids);
    body.scrollTop = 0;
    if (!page.open) { for (const d of document.querySelectorAll('dialog.panel[open]')) d.close(); page.showModal(); }
    return turn;
  }
  const button = (label, main, job) => {
    const b = el('button', { type: 'button', className: 'big' + (main ? ' main' : ''), textContent: label });
    b.onclick = async () => { b.disabled = true; try { await job(b); } catch (e) { toast(e.message); } finally { b.disabled = false; } };
    return b;
  };
  function item(name, sub, run, { num, tag } = {}) {
    const text = el('span', {}, el('b', { textContent: name }));
    if (sub) text.append(el('small', { textContent: sub }));
    const b = el('button', { type: 'button' }, ...(num ? [el('i', { className: 'num', textContent: num, style: 'font-style:normal' })] : []), text, ...(tag ? [el('span', { className: 'kindtag', textContent: tag })] : []), icon('caret'));
    b.onclick = act(run);
    return b;
  }
  const items = (...kids) => el('div', { className: 'items' }, ...kids);
  const note = (text) => el('p', { className: 'note', textContent: text });
  const empty = (text) => el('p', { className: 'empty', textContent: text });
  const title = (text) => el('h3', { textContent: text });

  /* ---------- Libro ---------- */
  /** Markdown mínimo, armado con nodos: el texto nunca se interpreta como HTML. */
  function inline(text) {
    const out = [];
    for (const part of text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https:[^)]+\))/)) {
      if (!part) continue;
      const link = /^\[([^\]]+)\]\((https:[^)]+)\)$/.exec(part);
      if (link) out.push(el('a', { href: link[2], target: '_blank', rel: 'noopener', textContent: link[1] }));
      else if (/^`.+`$/.test(part)) out.push(el('code', { textContent: part.slice(1, -1) }));
      else if (/^\*\*.+\*\*$/.test(part)) out.push(el('strong', {}, ...inline(part.slice(2, -2))));
      else if (/^\*.+\*$/.test(part)) out.push(el('em', { textContent: part.slice(1, -1) }));
      else out.push(part);
    }
    return out;
  }
  function prose(text) {
    const box = el('div', { className: 'prose' });
    let list = null, pre = null;
    for (const row of text.trim().split('\n')) {
      if (/^```/.test(row)) { if (pre) { pre = null; } else { pre = el('code'); box.append(el('pre', {}, pre)); } list = null; continue; }
      if (pre) { pre.append((pre.textContent ? '\n' : '') + row); continue; }
      const li = /^(-|\d+\.) (.*)$/.exec(row);
      if (li) {
        const tag = li[1] === '-' ? 'UL' : 'OL';
        if (list?.tagName !== tag) { list = el(tag); box.append(list); }
        list.append(el('li', {}, ...inline(li[2])));
        continue;
      }
      list = null;
      if (!row.trim()) continue;
      if (row.startsWith('## ')) box.append(el('h3', { textContent: row.slice(3) }));
      else if (row.startsWith('> ')) box.append(el('blockquote', {}, ...inline(row.slice(2))));
      else box.append(el('p', {}, ...inline(row)));
    }
    return box;
  }
  const sections = BOOK.flatMap((c) => c.text.split(/^## /m).slice(1).map((s) => {
    const [head, ...rest] = s.split('\n');
    return { chapter: c, head, text: rest.join(' ').replace(/[`*>]/g, ''), key: plain(head + ' ' + rest.join(' ').replace(/[`*]/g, '')) };
  }));

  function openBook() {
    const seek = el('input', { type: 'search', className: 'seek', placeholder: 'Buscar en el libro' });
    seek.setAttribute('aria-label', 'Buscar en el libro');
    const list = el('div', { style: 'display:grid;gap:8px' });
    const all = () => [
      items(...BOOK.map((c, i) => item(c.title, c.goal, () => openChapter(c.id), { num: i + 1 }))),
      title('Más ayuda'),
      items(item('Todos los consejos', `${TIPS.length} ideas cortas`, openTips), item('Prompts', 'Pedidos listos para usar', openPrompts), item('Preparar proyecto', 'Arma CLAUDE.md, permisos y spec con tus respuestas', openProject)),
      note(`Verificado el ${CHECKED.date} con Claude Code ${CHECKED.version}. Claude Code cambia seguido: si un comando no aparece, escribí /help.`),
    ];
    seek.oninput = () => {
      const words = plain(seek.value).split(/\s+/).filter(Boolean);
      if (!words.length) { list.replaceChildren(...all()); return; }
      const found = sections.filter((s) => words.every((w) => s.key.includes(w))).slice(0, 25);
      list.replaceChildren(found.length ? items(...found.map((s) => {
        const at = Math.max(0, plain(s.text).indexOf(words[0]) - 30);
        return item(s.head, (at ? '…' : '') + s.text.slice(at, at + 110).trim() + '…', () => openChapter(s.chapter.id, s.head), { tag: s.chapter.title });
      })) : empty(`El libro no habla de “${seek.value.trim()}”.`));
    };
    list.append(...all());
    show('El libro', null, seek, list);
  }
  function openChapter(id, head) {
    const i = BOOK.findIndex((c) => c.id === id), c = BOOK[i], next = BOOK[i + 1];
    const text = prose(c.text);
    text.prepend(el('p', { className: 'goal', textContent: c.goal }));
    text.append(el('h3', { textContent: 'Fuentes' }), el('ul', { className: 'sources' }, ...c.sources.map(([kind, name, url]) =>
      el('li', {}, el('span', { className: 'kindtag', textContent: kind }), el('a', { href: url, target: '_blank', rel: 'noopener', textContent: name })))));
    show(c.title, openBook, text,
      ...(id === 'proyecto' && !app.away() ? [button('Preparar proyecto', true, openProject)] : []),
      ...(next ? [button('Siguiente: ' + next.title, id !== 'proyecto', () => openChapter(next.id))] : []),
      note(`Verificado el ${CHECKED.date} con Claude Code ${CHECKED.version}.`));
    if (head) [...text.querySelectorAll('h3')].find((h) => h.textContent === head)?.scrollIntoView();
  }
  const openTips = () => show('Consejos', openBook, items(...TIPS.map((t) => item(t.text, BOOK.find((c) => c.id === t.ch).title, () => openChapter(t.ch)))));
  for (const b of document.querySelectorAll('[data-book]')) b.onclick = openBook;

  /* ---------- Consejo del momento ---------- */
  const PAUSE = 6 * 60_000;
  const bar = el('div', { id: 'tip', hidden: true });
  bar.setAttribute('role', 'status');
  let shownAt = 0;
  function hideTip() { bar.hidden = true; }
  /** Muestra un consejo que no hayas visto para ese momento. Nunca dos seguidos. */
  function tip(when, where = 'term') {
    if (when === 'sin-instrucciones' && (store.get('tips') ?? []).includes(TIPS.findIndex((t) => t.when === when))) when = 'inicio';
    if (!window.look.get().tips || (when !== 'inicio' && Date.now() - shownAt < PAUSE && !bar.hidden)) return;
    if (shownAt && Date.now() - shownAt < (when === 'inicio' ? PAUSE : 60_000)) return;
    const seen = store.get('tips') ?? [], t = TIPS.find((x) => x.when === when && !seen.includes(TIPS.indexOf(x)));
    if (!t) return;
    store.set('tips', [...seen, TIPS.indexOf(t)]);
    shownAt = Date.now();
    const more = el('button', { type: 'button', textContent: 'Ver más' }), shut = el('button', { type: 'button', className: 'icon' }, icon('x'));
    more.onclick = () => { hideTip(); openChapter(t.ch); };
    shut.setAttribute('aria-label', 'Cerrar consejo');
    shut.onclick = hideTip;
    bar.replaceChildren(icon('bulb'), el('span', { textContent: t.text }), more, shut);
    if (where === 'home') $('search').after(bar); else if (where === 'editor') $('code').before(bar); else $('keys').before(bar);
    bar.hidden = false;
  }
  $('show-tips').onchange = () => { window.look.set('tips', $('show-tips').checked); hideTip(); };
  const paintTips = () => { $('show-tips').checked = window.look.get().tips; };
  addEventListener('look', paintTips);
  paintTips();

  /* ---------- Prompts ---------- */
  let mine = [];
  async function openPrompts() {
    show('Prompts', null, empty('Buscando tus prompts…'));
    const now = turn;
    mine = app.away() ? [] : await api('GET', 'prompts').catch(() => []);
    if (now !== turn || !page.open) return;
    show('Prompts', null,
      ...(mine.length ? [title('Tuyos'), items(...mine.map((p, i) => item(p.name, p.text.slice(0, 80), () => editPrompt(p, i))))] : []),
      title('De eterClod'), items(...PROMPTS.map((p) => item(p.name, p.text.replace(/\s+/g, ' ').slice(0, 80) + '…', () => editPrompt(p)))),
      ...(app.away() ? [] : [button('Escribir uno nuevo', false, () => editPrompt({ name: '', text: '' }))]));
  }
  function editPrompt(p, index = -1) {
    const text = el('textarea', { value: p.text, rows: 9 });
    text.setAttribute('aria-label', 'Texto del prompt');
    const save = async (list, msg) => { await api('PUT', 'prompts', { list }); toast(msg); await openPrompts(); };
    show(p.name || 'Prompt nuevo', openPrompts, el('div', { className: 'steps' }, text,
      ...(/\[[^\]]+\]/.test(p.text) ? [el('p', { className: 'note', textContent: 'Completá lo que está entre corchetes.' })] : []),
      button('Poner en el mensaje', true, async () => { if (text.value.trim()) { page.close(); await app.place(text.value.trim()); } }),
      ...(app.away() ? [] : [button(index < 0 ? 'Guardar como mío' : 'Guardar', false, async () => {
        const name = await ask({ title: 'Nombre del prompt', yes: 'Guardar', value: p.name });
        if (!name || !text.value.trim()) return;
        const entry = { name: name.slice(0, 80), text: text.value };
        await save(index < 0 ? [...mine, entry] : mine.with(index, entry), 'Guardado');
      })]),
      ...(index >= 0 ? [button('Borrar', false, async () => { if (await ask({ title: `¿Borrar ${p.name}?`, yes: 'Borrar' })) await save(mine.filter((_, i) => i !== index), 'Borrado'); })] : [])));
  }

  /* ---------- Fotos ---------- */
  const SIDE = 1600;
  async function shrink(file) {
    let img;
    try { img = await createImageBitmap(file); } catch { throw new Error(`No pude abrir ${file.name || 'la foto'}. Probá con JPG o PNG.`); }
    const k = Math.min(1, SIDE / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    const pen = c.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, c.width, c.height);
    pen.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    return c.toDataURL('image/jpeg', .88).split(',')[1];
  }
  async function sendPhotos(files) {
    toast(files.length > 1 ? 'Mandando las fotos…' : 'Mandando la foto…');
    const paths = [];
    for (const f of files) paths.push((await api('POST', 'photo', { data: await shrink(f) })).path);
    await app.place(paths.map((p) => '@' + p).join(' ') + ' ', false);
    toast('Listo. Contale a Claude qué mirar.');
    tip('foto');
  }
  $('tm-photo').onclick = () => $('photo-file').click();
  $('photo-file').onchange = act(async () => { const files = [...$('photo-file').files]; $('photo-file').value = ''; if (files.length) await sendPhotos(files.slice(0, 6)); });
  $('tm-prompts').onclick = act(openPrompts);

  /* ---------- Cambios ---------- */
  async function openChanges() {
    show('Cambios', null, empty('Mirando qué cambió…'));
    const now = turn, c = await api('GET', 'changes');
    if (now !== turn) return;
    if (!c.repo) { show('Cambios', null, empty('Esta carpeta no usa git, así que no hay con qué comparar. Para empezar, corré git init en la terminal y hacé un commit.')); return; }
    const threads = c.threads?.length ? [title('Hilos'), items(...c.threads.map((t) => item(t.id, t.branch, () => openThread(t.id))))] : [];
    const where = c.branch ? `En la rama ${c.branch}. ` : '';
    show('Cambios', null, ...(c.files.length ? [
      items(...c.files.map((f) => item(f.path.split('/').pop(), f.path.split('/').slice(0, -1).join('/'), () => openDiff(f), { tag: f.kind }))),
      ...(c.more ? [note(`Y ${c.more} más.`)] : []),
      button('Pedir una revisión', true, () => editPrompt(PROMPTS.find((p) => p.name === 'Revisar los cambios'))),
      note(where + 'Se compara con el último commit. Acá sólo se mira: nada se guarda ni se descarta.'),
    ] : [empty(where + 'No hay cambios desde el último commit.')]), ...threads);
    if (c.files.length) tip('cambios');
  }
  async function openThread(id) {
    show(id, openChanges, empty('Mirando qué hizo…'));
    const now = turn, c = await api('GET', 'changes?thread=' + q(id));
    if (now !== turn) return;
    show(id, openChanges, ...(c.files.length ? [items(...c.files.map((f) => item(f.path.split('/').pop(), f.path.split('/').slice(0, -1).join('/'), () => openDiff(f, { id, folder: c.folder }), { tag: f.kind })))] : [empty('Este hilo todavía no cambió nada.')]),
      ...(c.more ? [note(`Y ${c.more} más.`)] : []), note(`Rama ${c.branch}. Se compara con el punto en que se separó de tu proyecto. Para juntarla, pedíselo al coordinador.`));
  }
  async function openDiff(f, thread) {
    const name = f.path.split('/').pop(), up = thread ? () => openThread(thread.id) : openChanges;
    show(name, up, empty('Abriendo…'));
    const now = turn, d = await api('GET', 'diff?path=' + q(f.path) + (thread ? '&thread=' + q(thread.id) : ''));
    if (now !== turn) return;
    const box = el('div', { className: 'diff' });
    let started = false;
    for (const row of d.text.replace(/\n$/, '').split('\n')) {
      if (row.startsWith('@@')) { started = true; box.append(el('div', { className: 'at', textContent: 'Línea ' + (/\+(\d+)/.exec(row)?.[1] ?? '') })); continue; }
      if (!started) continue;
      box.append(el('div', { className: row[0] === '+' ? 'add' : row[0] === '-' ? 'del' : '', textContent: row || ' ' }));
    }
    show(name, up, el('p', { className: 'note', textContent: f.path }),
      started ? box : empty(d.big ? 'El archivo es muy grande para mostrarlo acá.' : /Binary files/.test(d.text) ? 'No es un archivo de texto.' : 'No hay líneas para mostrar.'),
      ...(d.cut ? [note('Es muy largo: se muestra sólo el principio.')] : []),
      ...(f.kind !== 'borrado' && started ? [button('Abrir en el editor', false, async () => { page.close(); await app.openFile((thread ? thread.folder + '/' : '') + f.path); })] : []));
  }
  $('tm-changes').onclick = act(openChanges);

  /* ---------- Avisos ---------- */
  let pushId = null;
  const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && isSecureContext;
  const bytes = (s) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  const sameKey = (a, b) => { const x = new Uint8Array(a ?? []); return x.length === b.length && x.every((v, i) => v === b[i]); };
  async function subscribe() {
    const { key } = await api('GET', 'push'), wanted = bytes(key), reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // Una suscripción hecha con otra computadora no sirve para esta.
    if (sub && !sameKey(sub.options.applicationServerKey, wanted)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
    pushId = (await api('POST', 'push', { sub: sub.toJSON() })).id;
    store.set('push', true);
  }
  function openNotices() {
    const say = (h, p) => el('div', { className: 'hero' }, el('img', { src: '/apps/bell.svg', alt: '' }), el('h3', { textContent: h }), el('p', { textContent: p }));
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    let kids;
    if (!canPush) kids = [say('Acá no se pueden activar', ios ? 'En iPhone los avisos funcionan sólo con eterClod instalado: tocá Compartir, “Agregar a inicio” y abrilo desde el ícono.' : 'Este navegador no los permite, o la dirección no es https. Probá con Chrome o Edge desde eterclod.vercel.app.')];
    else if (Notification.permission === 'denied') kids = [say('Están bloqueados', 'Antes elegiste no recibirlos. Permitilos en los ajustes del navegador para este sitio y volvé a entrar.')];
    else if (pushId) kids = [say('Avisos activados', 'Te llegan cuando Claude termina o te necesita, si no estás mirando eterClod en este dispositivo.'),
      button('Mandar uno de prueba', true, async () => { await api('POST', 'push/test', { id: pushId }); toast('Enviado. Tiene que llegar en segundos.'); }),
      button('Desactivar', false, async () => {
        await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe();
        await api('DELETE', 'push?id=' + q(pushId));
        pushId = null; store.set('push', false); openNotices();
      })];
    else kids = [say('Dejá de mirar la pantalla', 'Te avisamos en este dispositivo cuando Claude termina o te necesita.'),
      button('Activar avisos', true, async () => {
        if (await Notification.requestPermission() !== 'granted') { openNotices(); return; }
        try { await subscribe(); } catch (e) { throw new Error(e.status !== undefined ? e.message : 'El navegador no pudo activarlos. Revisá internet y probá de nuevo.'); }
        openNotices();
      })];
    show('Avisos', null, el('div', { className: 'steps' }, ...kids),
      note('El aviso dice qué pasó y en qué carpeta. No lleva código ni mensajes. Funciona con Claude Code abierto desde su ícono.'));
  }
  $('look-notices').onclick = openNotices;

  /* ---------- Dispositivos ---------- */
  async function openDevices() {
    show('Dispositivos', null, empty('Buscando…'));
    const now = turn, list = await api('GET', 'devices');
    if (now !== turn) return;
    const day = (d) => new Date(d).toLocaleDateString('es', { day: 'numeric', month: 'long' });
    show('Dispositivos', null, ...(list.length ? [items(...list.map((d) => item(d.name, `Desde el ${day(d.since)}` + (d.online ? ', conectado ahora' : ''), async () => {
      if (d.me) { toast('Para desconectar este dispositivo, usá Salir.'); return; }
      if (!await ask({ title: `¿Sacar ${d.name}?`, text: 'Deja de entrar y de recibir avisos. Para volver necesita un código nuevo.', yes: 'Sacar' })) return;
      await api('DELETE', 'devices?id=' + q(d.id));
      toast('Ya no puede entrar');
      await openDevices();
    }, { tag: d.me ? 'este' : '' })))] : [empty('Todavía no conectaste ninguno con código.')]),
    note('Tocá uno para sacarlo. Los que entran con el enlace o el QR no aparecen: a esos se los desconecta reiniciando eterClod con --new-key.'));
  }
  $('look-devices').onclick = act(openDevices);

  /* ---------- Preparar proyecto ---------- */
  const read = (path) => api('GET', 'file?path=' + q(path)).catch((e) => { if (e.status === 404) return null; throw e; });
  const draftKey = () => 'proyecto:' + app.info().path;

  async function openProject() {
    show('Preparar proyecto', null, empty('Mirando el proyecto…'));
    const now = turn;
    const [names, pkg] = await Promise.all([api('GET', 'ls?path=').then((l) => l.map((e) => e.name)), read('package.json')]);
    if (now !== turn) return;
    const has = names.filter((n) => n === 'CLAUDE.md' || n === 'AGENTS.md'), { mode } = app.info();
    const way = (id, name, sub, run) => item(name, sub, run, { tag: mode === id ? 'en uso' : '' });
    show('Preparar proyecto', null, title('¿Cómo querés trabajar?'),
      items(way('carpeta', 'Carpeta', 'Un Claude, una tarea por vez. Para empezar y para casi todo', () => openFolder(names, pkg?.text, has)),
        way('coordinador', 'Coordinador', 'Un Claude reparte y otros trabajan a la vez. Gasta más', () => openCoordinator(names, pkg?.text, has))),
      title('Otras cosas'),
      items(...has.map((n) => item(`Revisar mi ${n}`, 'Qué sobra y qué debería ser una regla', () => openReview(n))),
        item('Plantillas', 'Reglas por carpeta, skills y notas', openTemplates),
        item('Cuál me conviene', 'El capítulo del libro', () => openChapter('formas')),
        item('Por qué cada archivo', 'El capítulo del libro', () => openChapter('proyecto'))));
  }

  async function useMode(mode) { await api('PUT', 'mode', { mode }); app.info().mode = mode; }
  const start = async (kind) => { page.close(); await app.launch('claude', kind); };

  function openFolder(names, pkg, has) {
    const using = app.info().mode === 'carpeta';
    show('Carpeta', openProject, prose(`Claude lee \`CLAUDE.md\` al empezar cada charla, así no le explicás todo de nuevo. ${has.length ? 'Ya tenés ' + has.map((n) => '`' + n + '`').join(' y ') + '.' : 'Falta armarlo.'}

## Elegí cómo armarlo`),
      items(item('Contestar un formulario', 'Sin IA. También arma los permisos que bloquean de verdad', async () => { await useMode('carpeta'); form(names, pkg); }),
        item('Que Claude me entreviste', 'Pregunta de a una y lo escribe. Gasta de tu plan y no arma permisos', async () => { await useMode('carpeta'); await start('entrevista'); })),
      ...(has.length && !using ? [button('Usar Carpeta con lo que ya tengo', true, async () => { await useMode('carpeta'); toast('Listo: ahora trabajás con Carpeta'); await openProject(); })] : []),
      title('Después'),
      items(item('Probar si Claude lo entendió', 'En una charla nueva', () => editPrompt(PROMPTS.find((p) => p.name === 'Probar el CLAUDE.md'))),
        item('Convertir una corrección en regla', 'Para no repetirla', () => editPrompt(PROMPTS.find((p) => p.name === 'Convertir una corrección en regla')))));
  }

  async function openCoordinator(names, pkg, has) {
    show('Coordinador', openProject, empty('Mirando el repositorio…'));
    const now = turn, [c, skill] = await Promise.all([api('GET', 'changes'), read(SKILL)]);
    if (now !== turn) return;
    const using = app.info().mode === 'coordinador', found = pkg ? detect(pkg, names) : {}, draft = store.get(draftKey()) ?? {};
    const count = el('select', { className: 'seek' }, ...[1, 2, 3, 4].map((n) => el('option', { value: n, textContent: n === 1 ? '1 hilo a la vez' : `${n} hilos a la vez`, selected: n === 2 })));
    count.setAttribute('aria-label', 'Hilos a la vez');
    const ready = c.repo && c.commits;
    show('Coordinador', openProject, prose(`Le contás todo lo que hay que hacer. Te muestra cómo lo dividiría y, cuando le decís que sí, abre un hilo para cada parte. Cada uno trabaja en su propia copia, y nada se junta sin tu permiso.

Corre en esta computadora. No son los Proyectos de claude.ai.`),
      ...(!ready ? [el('blockquote', { className: 'note', textContent: c.repo ? 'Falta el primer commit: los hilos parten de ahí.' : 'Esta carpeta no usa git, y los hilos lo necesitan. Corré git init en la terminal y hacé un commit.' })] : []),
      ...(ready && !has.length ? [note('Todavía no hay CLAUDE.md. Conviene armar primero la Carpeta: los hilos leen lo mismo.')] : []),
      ...(ready && c.files.length ? [note('Tenés cambios sin commitear. Los hilos no los van a ver.')] : []),
      ...(ready ? [count, button(skill ? 'Volver a armar los archivos' : 'Ver los archivos', !skill, () => preview({ ...found, ...draft, threads: count.value }, () => openCoordinator(names, pkg, has), 'coordinador'))] : []),
      ...(ready && skill ? [button(using ? 'Abrir el Coordinador' : 'Usar Coordinador', true, async () => { if (!using) await useMode('coordinador'); await start('coordinador'); })] : []),
      note('Con el plan Pro, empezá con dos. Todos gastan del mismo plan.'));
  }

  function form(names, pkg) {
    const found = pkg ? detect(pkg, names) : {};
    const start = { name: app.info().root, ...found, noEnv: true, noForce: true, noMain: true, askPush: false, askInstall: true, askDelete: true, doneTest: Boolean(found.test), doneBuild: false, doneCheck: Boolean(found.check), donePhone: false, enforce: false, agents: names.includes('AGENTS.md'), ...store.get(draftKey()) };
    const box = el('form', { className: 'form' });
    const text = (key, label, hint, { rows, mono } = {}) => {
      const i = el(rows ? 'textarea' : 'input', { name: key, value: start[key] ?? '', placeholder: hint ?? '', autocomplete: 'off', ...(rows ? { rows } : { type: 'text' }), className: mono ? 'mono' : '' });
      if (mono) { i.autocapitalize = 'off'; i.spellcheck = false; }
      return el('label', {}, label, i);
    };
    const tick = (key, label, sub) => el('label', { className: 'tick' }, el('span', {}, label, ...(sub ? [el('small', { textContent: sub })] : [])), el('input', { type: 'checkbox', className: 'switch', name: key, checked: Boolean(start[key]) }));
    const group = (n, name, hint, ...kids) => el('fieldset', {}, el('legend', { textContent: `${n}. ${name}` }), ...(hint ? [el('p', { className: 'hint', textContent: hint })] : []), ...kids);
    box.append(
      group(1, 'Qué es', '', text('name', 'Nombre'), text('about', 'Qué hace y para quién', 'Tienda de ropa de trabajo para talleres', { rows: 2 })),
      group(2, 'Cómo se usa', pkg ? 'Lo saqué de package.json. Corregí lo que esté mal.' : 'Dejá vacío lo que no tengas.', ...[['install', 'Instalar'], ['dev', 'Abrir en desarrollo'], ['test', 'Tests'], ['build', 'Compilar'], ['check', 'Revisar tipos o estilo']].map(([k, l]) => text(k, l, '', { mono: true }))),
      group(3, 'Qué no puede hacer nunca', 'Estos se bloquean de verdad.', tick('noEnv', 'Leer las claves', 'Archivos .env'), tick('noMain', 'Subir directo a main', 'Bloquea el comando que la nombra. Protegela también en GitHub'), tick('noForce', 'Descartar trabajo', 'git push --force, reset --hard y clean'),
        text('paths', 'Archivos o carpetas que no puede editar, uno por línea', 'supabase/migrations/', { rows: 2, mono: true }), text('forbid', 'Otras prohibiciones, una por línea', 'No uses datos reales de clientes en los tests', { rows: 2 }), el('p', { className: 'hint', textContent: 'Las otras prohibiciones quedan escritas en CLAUDE.md. Es un pedido: puede fallar.' })),
      group(4, 'Qué te tiene que preguntar', '', tick('askPush', 'Antes de subir a GitHub'), tick('askInstall', 'Antes de sumar una dependencia'), tick('askDelete', 'Antes de borrar archivos'), text('askText', 'Algo más, uno por línea', 'Antes de cambiar un precio', { rows: 2 })),
      group(5, 'Cuándo está terminado', '', tick('doneTest', 'Pasan los tests'), tick('doneCheck', 'Pasa la revisión de tipos o estilo'), tick('doneBuild', 'Compila'), tick('donePhone', 'Lo miró en tamaño de celular'),
        tick('enforce', 'No dejarlo terminar si algo falla', 'Corre lo elegido después de cada respuesta, también de una pregunta')),
      group(6, 'Lo que ya aprendiste', '', text('prefs', 'Decisiones y preferencias, una por línea', 'Los precios se guardan en centavos', { rows: 3 }), text('lessons', 'Errores que no querés repetir, uno por línea', 'El total se calculaba en el navegador', { rows: 3 }), tick('agents', 'También uso otros agentes', 'Escribe AGENTS.md y hace que CLAUDE.md lo lea')),
      group(7, 'La primera tarea (opcional)', 'Si la completás, sale también SPEC.md.', text('task', 'Nombre', 'Cupones de descuento'), text('taskWhat', 'Qué tiene que hacer', '', { rows: 3 }), text('taskOut', 'Qué queda afuera', '', { rows: 2 }), text('taskEdge', 'Casos borde', '', { rows: 2 }), text('taskCheck', 'Cómo se comprueba', '', { rows: 2 })),
    );
    const answers = () => Object.fromEntries([...box.elements].filter((x) => x.name).map((x) => [x.name, x.type === 'checkbox' ? x.checked : x.value]));
    box.oninput = () => store.set(draftKey(), answers());
    box.onsubmit = (e) => e.preventDefault();
    show('Preparar proyecto', openProject, box, el('div', { className: 'stick' }, button('Ver los archivos', true, () => preview({ ...answers(), win: app.info().win }, () => form(names, pkg)))));
  }

  async function preview(answers, again, mode = 'carpeta') {
    const coordinator = mode === 'coordinador';
    const old = {}, times = {};
    for (const p of ['CLAUDE.md', 'AGENTS.md', '.claude/settings.json', '.claude/hooks/al-terminar.mjs', 'SPEC.md', SKILL, '.claude/agents/hilo.md', '.gitignore']) {
      const f = await read(p);
      if (f) { old[p] = f.text; times[p] = f.mtime; }
    }
    const cards = (coordinator ? buildCoordinator : build)(answers, old).map((f) => {
      const exists = f.path in old, equal = old[f.path] === f.text;
      const on = el('input', { type: 'checkbox', className: 'switch', checked: !f.broken && !equal && (!exists || Boolean(f.merged)), disabled: Boolean(f.broken) });
      on.setAttribute('aria-label', 'Guardar ' + f.path);
      const text = el('textarea', { value: f.text ?? '', spellcheck: false });
      text.setAttribute('aria-label', f.path);
      const warn = f.broken ? '' : equal ? 'Ya está igual.' : f.merged ? 'Ya existe: se suma lo nuevo y no se saca nada.' : exists ? 'Ya existe. Si lo activás, se reemplaza el tuyo.' : '';
      return { ...f, on, area: text, node: el('div', { className: 'filecard' }, el('header', {}, el('b', { textContent: f.path }), on), el('p', { textContent: f.why }), ...(warn ? [el('p', { className: 'warn', textContent: warn })] : []), ...(f.broken ? [] : [text])) };
    });
    show('Revisá los archivos', again, ...cards.map((c) => c.node), el('div', { className: 'stick' }, button('Guardar los elegidos', true, async () => {
      const chosen = cards.filter((c) => c.on.checked);
      if (!chosen.length) { toast('No elegiste ninguno'); return; }
      const settings = chosen.find((c) => c.path.endsWith('settings.json'));
      if (settings) try { JSON.parse(settings.area.value); } catch { throw new Error('settings.json quedó con un error de formato. Revisá comas y llaves.'); }
      const done = [];
      // Los permisos van al final: si el control no se guardó, no queda un hook que apunta a la nada.
      for (const c of chosen.toSorted((a, b) => Number(a === settings) - Number(b === settings))) {
        try { times[c.path] = (await api('PUT', 'file', { path: c.path, text: c.area.value, mtime: times[c.path] ?? null })).mtime; done.push(c.path); c.on.checked = false; }
        catch (e) { throw new Error(`${c.path}: ${e.message}.` + (done.length ? ` Sí se guardó ${done.join(', ')}.` : '')); }
      }
      await app.refreshTree();
      if (coordinator) {
        if (!await read(SKILL)) { toast('Falta guardar ' + SKILL); return; }
        await useMode('coordinador');
        show('Coordinador listo', null, prose(`Se guardó ${done.map((p) => '`' + p + '`').join(', ')}.

## Ahora

1. Hacé un commit con estos archivos.
2. Abrí el Coordinador y contale todo lo que hay que hacer.
3. Leé cómo lo divide antes de decirle que sí.

Mientras esta forma esté elegida, el primer Claude que abras arranca como coordinador.`), button('Abrir el Coordinador', true, () => start('coordinador')), button('Listo', false, () => page.close()));
        return;
      }
      show('Proyecto preparado', null, prose(`Se guardó ${done.map((p) => '`' + p + '`').join(', ')}.

## Ahora

1. Cerrá las sesiones de Claude abiertas y abrí una nueva, para que lea los archivos.
${settings && answers.noEnv ? '2. Pedile que abra `.env`: tiene que fallar.\n' : ''}${done.includes('SPEC.md') ? '3. Arrancá con «Construí lo que dice `SPEC.md`».\n' : ''}
Cuando lo corrijas dos veces por lo mismo, sumá una línea a \`CLAUDE.md\`.`),
        button('Abrir Claude', true, () => start('normal')), button('Listo', false, () => page.close()));
    })));
  }

  async function openReview(name) {
    show('Revisar ' + name, openProject, empty('Leyendo…'));
    const now = turn, f = await read(name);
    if (now !== turn) return;
    const found = f ? review(f.text) : [];
    const LABEL = { sobra: 'sobra', regla: 'hacer regla', falta: 'falta' };
    show('Revisar ' + name, openProject,
      found.length ? items(...found.map((x) => item(x.text || 'Todo el archivo', (x.line ? `Línea ${x.line}. ` : '') + x.message, async () => { page.close(); await app.openFile(name, x.line); }, { tag: LABEL[x.kind] }))) : empty('No encontré nada para corregir.'),
      button('Abrir el archivo', !found.length, async () => { page.close(); await app.openFile(name); }),
      button('Pedirle a Claude una revisión completa', Boolean(found.length), async () => { page.close(); await app.place('/doctor prompt-audit'); }),
      note('Esta revisión busca señales simples, sin IA. La de Claude también encuentra contradicciones, y gasta de tu plan.'));
  }

  const openTemplates = () => show('Plantillas', openProject, items(...TEMPLATES.map((t) => item(t.name, t.path, () => {
    const text = el('textarea', { value: t.text, rows: 14, spellcheck: false });
    text.setAttribute('aria-label', t.path);
    show(t.name, openTemplates, el('div', { className: 'filecard' }, el('b', { textContent: t.path }), text), button('Crear el archivo', true, async () => {
      try { await api('PUT', 'file', { path: t.path, text: text.value, mtime: null }); } catch (e) { throw e.status === 409 ? new Error('Ya existe ' + t.path) : e; }
      let extra = '';
      if (t.path === 'CLAUDE.local.md') {
        const g = await read('.gitignore');
        if (!g?.text.split(/\r?\n/).includes(t.path)) { await api('PUT', 'file', { path: '.gitignore', text: (g?.text ? g.text.replace(/\n?$/, '\n') : '') + t.path + '\n', mtime: g?.mtime ?? null }); extra = ' y lo sumé a .gitignore'; }
      }
      await app.refreshTree();
      toast('Creado' + extra);
      openTemplates();
    }));
  }))), note('Son ejemplos: cambialos por lo que hace tu proyecto.'));

  return {
    apps: () => [
      { name: 'Libro', art: 'book', run: openBook }, { name: 'Preparar proyecto', art: 'project', run: openProject },
      { name: 'Prompts', art: 'prompts', run: openPrompts }, { name: 'Cambios', art: 'changes', run: openChanges }, { name: 'Avisos', art: 'bell', run: openNotices },
    ],
    tip, hideTip,
    get pushId() { return pushId; },
    /** Al entrar: renueva la suscripción de este dispositivo, si la tenía. */
    async sync() { if (canPush && store.get('push') && Notification.permission === 'granted') await subscribe().catch(() => {}); },
  };
}
