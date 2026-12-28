import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createApp } from '../app.mjs';

let app, base, root, cookie;
const call = (method, url, data, headers = {}) => fetch(base + '/api/' + url, {
  method, body: data && JSON.stringify(data), headers: { origin: base, cookie, ...headers },
});

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'eterclod-'));
  await fs.writeFile(path.join(root, 'a.txt'), 'hola\r\n');
  app = createApp({ root, key: 'secreta', web: 'https://web.test' });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + app.server.address().port;
  const res = await fetch(base + '/api/login', { method: 'POST', body: '{"key":"secreta"}', headers: { origin: base } });
  assert.equal(res.status, 200);
  cookie = res.headers.get('set-cookie').split(';')[0];
});
after(async () => { app.stop(); await fs.rm(root, { recursive: true }); });

const wsStatus = (headers) => new Promise((r) => {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws/term/1', { headers });
  ws.on('open', () => { ws.close(); r('open'); });
  ws.on('unexpected-response', (_, res) => r(res.statusCode));
  ws.on('error', () => {});
});

test('sin sesión no se entra', async () => {
  for (const u of ['state', 'ls', 'file?path=a.txt']) assert.equal((await call('GET', u, null, { cookie: '' })).status, 401);
  assert.equal((await call('POST', 'terms', {}, { cookie: 'eterclod=x' })).status, 401);
  assert.equal((await call('POST', 'login', { key: 'mala' })).status, 401);
  assert.equal(await wsStatus({ origin: base }), 403);
});

test('otra página no puede usar tu sesión', async () => {
  assert.equal((await call('POST', 'terms', {}, { origin: 'http://localhost:3000' })).status, 403);
  assert.equal((await call('POST', 'terms', {}, { origin: 'null' })).status, 403);
  assert.equal(await wsStatus({ origin: 'https://evil.test', cookie }), 403);
});

test('no se sale de la carpeta', async () => {
  for (const p of ['../x', '/etc/passwd', 'a/../../x']) assert.equal((await call('GET', 'file?path=' + encodeURIComponent(p))).status, 400, p);
  assert.equal((await call('PUT', 'file', { path: '../x', text: '', mtime: null })).status, 400);
  assert.notEqual((await fetch(base + '/vendor/cm/%2e%2e%2f%2e%2e%2fapp.mjs')).status, 200);
});

test('guardar detecta cambios ajenos y no pisa', async () => {
  const f = await (await call('GET', 'file?path=a.txt')).json();
  assert.equal(f.text, 'hola\r\n');
  const ok = await call('PUT', 'file', { path: 'a.txt', text: 'uno', mtime: f.mtime });
  assert.equal(ok.status, 200);
  assert.equal((await call('PUT', 'file', { path: 'a.txt', text: 'dos', mtime: f.mtime - 1 })).status, 409);
  assert.equal((await call('PUT', 'file', { path: 'a.txt', text: 'dos' })).status, 400);
  assert.equal((await call('PUT', 'file', { path: 'a.txt', text: 'dos', mtime: null })).status, 409);
  assert.equal(await fs.readFile(path.join(root, 'a.txt'), 'utf8'), 'uno');
});

test('crear, renombrar sin pisar y borrar', async () => {
  assert.equal((await call('POST', 'mkdir', { path: 'd' })).status, 200);
  assert.equal((await call('PUT', 'file', { path: 'd/b', text: 'b', mtime: null })).status, 200);
  assert.equal((await call('POST', 'rename', { from: 'd/b', to: 'a.txt' })).status, 409);
  assert.equal((await call('POST', 'rename', { from: 'd/b', to: 'd/c' })).status, 200);
  assert.equal((await call('DELETE', 'file?path=d/c')).status, 200);
  assert.deepEqual(await (await call('GET', 'ls?path=d')).json(), []);
});

test('buscar por nombre, sin entrar en node_modules', async () => {
  await fs.mkdir(path.join(root, 'x/y'), { recursive: true });
  await fs.mkdir(path.join(root, 'node_modules'));
  await fs.writeFile(path.join(root, 'x/y/Caja.ts'), '');
  await fs.writeFile(path.join(root, 'node_modules/caja.js'), '');
  assert.deepEqual(await (await call('GET', 'find?q=caja')).json(), [{ name: 'Caja.ts', dir: false, path: 'x/y/Caja.ts' }]);
  assert.deepEqual(await (await call('GET', 'find?q=')).json(), []);
});

test('no abre binarios', async () => {
  await fs.writeFile(path.join(root, 'bin'), Buffer.from([0xff, 0xfe, 0x41]));
  assert.equal((await call('GET', 'file?path=bin')).status, 415);
});

test('la terminal sigue viva al desconectarse y muestra lo que pasó', async () => {
  const t = await (await call('POST', 'terms', {})).json();
  const open = () => new WebSocket(`${base.replace('http', 'ws')}/ws/term/${t.id}`, { headers: { origin: base, cookie } });
  const until = (ws, re) => new Promise((resolve, reject) => {
    let all = '';
    const timer = setTimeout(() => reject(new Error('no llegó ' + re + ' en ' + JSON.stringify(all))), 15000);
    ws.on('message', (m) => { all += JSON.parse(m).d ?? JSON.parse(m).t; if (re.test(all)) { clearTimeout(timer); resolve(all); } });
  });
  const a = open();
  await new Promise((r) => a.on('open', r));
  const sum = process.platform === 'win32' ? 'echo "r=$(40+2)"' : 'echo r=$((40+2))';
  a.send(JSON.stringify({ t: 'in', d: sum + '\r' }));
  await until(a, /r=42/);
  a.close();
  const b = open();
  await until(b, /r=42/);
  const bye = until(b, /exit$/);
  await call('DELETE', 'terms?id=' + t.id);
  await bye;
  assert.deepEqual((await (await call('GET', 'state')).json()).terms, []);
});

test('se puede instalar como app', async () => {
  const m = await (await fetch(base + '/app.webmanifest')).json();
  assert.equal(m.display, 'standalone');
  for (const i of m.icons) {
    const r = await fetch(base + i.src);
    assert.equal(r.headers.get('content-type'), 'image/png');
    const png = Buffer.from(await r.arrayBuffer());
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, i.sizes);
  }
  assert.match((await fetch(base + '/sw.js')).headers.get('content-type'), /javascript/);
});

test('la clave sólo se copia con sesión y desde eterClod', async () => {
  assert.equal((await call('POST', 'key', {}, { cookie: '' })).status, 401);
  assert.equal((await call('POST', 'key', {}, { origin: 'https://otra.test' })).status, 403);
  assert.deepEqual(await (await call('POST', 'key', {})).json(), { key: 'secreta' });
});

test('la web publicada entra con token y las demás no', async () => {
  const web = { origin: 'https://web.test', cookie: '' }, evil = { origin: 'https://otra.test', cookie: '' };
  const pre = await fetch(base + '/api/state', { method: 'OPTIONS', headers: web });
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://web.test');
  const no = await fetch(base + '/api/state', { method: 'OPTIONS', headers: evil });
  assert.equal(no.headers.get('access-control-allow-origin'), null);
  assert.equal((await call('POST', 'login', { key: 'secreta' }, evil)).status, 403);
  assert.equal((await call('POST', 'login', { key: 'mala' }, web)).status, 401);
  const res = await call('POST', 'login', { key: 'secreta' }, web);
  assert.equal(res.headers.get('set-cookie'), null);
  const { token } = await res.json();
  assert.equal((await call('GET', 'state', null, web)).status, 401);
  assert.equal((await call('GET', 'state', null, { ...web, authorization: 'Bearer ' + token })).status, 200);
  const ws = (origin, t) => new Promise((r) => {
    const s = new WebSocket(base.replace('http', 'ws') + '/ws/term/99', ['eterclod', 't.' + t], { origin });
    s.on('open', () => { r(s.protocol); s.close(); });
    s.on('unexpected-response', (_, x) => r(x.statusCode));
    s.on('error', () => {});
  });
  assert.equal(await ws('https://web.test', token), 'eterclod');
  assert.equal(await ws('https://web.test', 'x'), 403);
  assert.equal(await ws('https://otra.test', token), 403);
});
