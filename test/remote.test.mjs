import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import WebSocket, { WebSocketServer } from 'ws';
import { createApp } from '../app.mjs';
import { Remote } from '../remote.mjs';
import { RemotePc, Wire, fromCode, newCode, pair, readCode } from '../public/relay.js';

// Imita Supabase Realtime: reparte cada mensaje a los demás del mismo canal, y guarda todo lo que ve.
let hub, seen = [], tamper = null, dir, app, remote, options, allow = true, asked = [];
function startHub() {
  hub = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  hub.on('connection', (ws) => {
    ws.topics = new Set();
    ws.on('message', (raw) => {
      let m = JSON.parse(raw);
      const reply = (event, payload) => ws.send(JSON.stringify({ topic: m.topic, event, payload, ref: m.ref }));
      if (m.event === 'phx_join') ws.topics.add(m.topic);
      if (m.event === 'phx_leave') { ws.topics.delete(m.topic); reply('phx_close', {}); }
      if (m.event !== 'broadcast') { reply('phx_reply', { status: 'ok' }); return; }
      seen.push(JSON.stringify(m));
      if (tamper) m = tamper(m);
      for (const other of hub.clients) if (m && other !== ws && other.topics.has(m.topic)) other.send(JSON.stringify({ topic: m.topic, event: 'broadcast', payload: m.payload, ref: null }));
    });
  });
  return new Promise((r) => hub.on('listening', r));
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const connect = async () => (await pair(await remote.code(), 'Teléfono\x1b[2J de Ana', () => {}, options)).secret;

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eterclod-remoto-'));
  await fs.mkdir(path.join(dir, 'p'));
  await fs.writeFile(path.join(dir, 'p', 'secreto.txt'), 'contenido-privado');
  await startHub();
  options = { url: 'http://127.0.0.1:' + hub.address().port, key: 'x', Socket: WebSocket, patience: 1500 };
  app = createApp({ root: path.join(dir, 'p'), key: 'clave-maestra' });
  remote = new Remote({ app, file: path.join(dir, 'devices.json'), approve: async (n) => { asked.push(n); return allow; }, relay: { ...options, quiet: true } });
  await remote.start();
});
after(async () => { await remote.stop(); app.stop(); for (const c of hub.clients) c.terminate(); hub.close(); await fs.rm(dir, { recursive: true }); });

test('códigos', () => {
  for (let i = 0; i < 50; i++) assert.match(newCode(), /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  assert.equal(readCode(' k7m4 92qx '), 'K7M492QX');
  for (const bad of ['K7M4', 'K7M4-92Q0', 'https://x.ts.net/#key=a']) assert.equal(readCode(bad), null);
});

test('con el código se usan archivos y terminal, y el intermediario no ve nada', async () => {
  seen = []; asked = [];
  const pc = new RemotePc(await connect(), options);
  assert.deepEqual(asked, ['Teléfono2J de Ana']);
  assert.equal((await pc.request('GET', 'file?path=secreto.txt')).data.text, 'contenido-privado');
  assert.equal((await pc.request('GET', 'file?path=../devices.json')).status >= 400, true);
  assert.equal((await pc.request('POST', 'key', {})).status, 404);
  assert.equal((await pc.request('GET', 'constructor')).status, 404);
  const big = 'ñandú 🙂 ' + Array.from({ length: 60_000 }, () => Math.random().toString(36)).join('');
  const put = await pc.request('PUT', 'file', { path: 'grande.txt', text: big, mtime: null });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.equal((await pc.request('GET', 'file?path=grande.txt')).data.text.length, big.length);
  assert.ok(seen.every((m) => m.length < 250_000));

  const { data: t } = await pc.request('POST', 'terms', {});
  let out = '';
  const s = pc.terminal(t.id);
  s.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.d) out += m.d; };
  await wait(400);
  s.send(JSON.stringify({ t: 'in', d: 'echo eco-$((40+2))\r' }));
  for (let i = 0; i < 40 && !out.includes('eco-42'); i++) await wait(100);
  assert.match(out, /eco-42/);
  assert.ok(!seen.some((m) => /contenido-privado|eco-|secreto\.txt|de Ana/.test(m)));

  pc.pause();
  await wait(500);
  assert.equal((await pc.request('GET', 'state')).status, 200);   // vuelve sola
  await pc.request('DELETE', 'device');
  pc.pause();
});

test('un código sirve una sola vez y sin aprobación no se entra', async () => {
  allow = false;
  const code = await remote.code();
  await assert.rejects(pair(code, 'x', () => {}, options), /rechazó/);
  allow = true;
  assert.equal(remote.devices.length, 0);
  const wire = new Wire(options);
  wire.start();
  const { topic } = await fromCode(code);
  let answered = false;
  await wire.join(topic, () => { answered = true; });
  wire.send(topic, { h: 'AAAA', m: 'AAAA' });
  await wait(300);
  assert.equal(answered, false);
  wire.stop();
  await assert.rejects(pair(newCode(), 'x', () => {}, options), /no es correcto/);
});

test('mensajes repetidos o alterados no hacen nada', async () => {
  const pc = new RemotePc(await connect(), options);
  assert.equal((await pc.request('GET', 'state')).status, 200);
  // Cada mensaje llega dos veces: crear la carpeta por segunda vez daría error.
  const send = hub.clients;
  tamper = (m) => { for (const c of send) if (c.topics.has(m.topic)) c.send(JSON.stringify({ topic: m.topic, event: 'broadcast', payload: m.payload })); return m; };
  assert.equal((await pc.request('POST', 'mkdir', { path: 'una' })).status, 200);
  tamper = (m) => { const p = m.payload.payload; if (p.d) p.d = 'AAAA' + p.d.slice(4); return m; };
  await assert.rejects(pc.request('POST', 'mkdir', { path: 'otra' }, 1500));
  tamper = null;
  await assert.rejects(fs.stat(path.join(dir, 'p', 'otra')));
  pc.pause();
});

test('recuerda los dispositivos y al quitarlos dejan de entrar', async () => {
  const secret = await connect();
  const file = path.join(dir, 'devices.json');
  if (process.platform !== 'win32') assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  await remote.stop();
  remote = new Remote({ app, file, approve: async () => true, relay: { ...options, quiet: true } });
  await remote.start();
  const pc = new RemotePc(secret, options);
  assert.equal((await pc.request('GET', 'state')).status, 200);
  assert.equal((await pc.request('DELETE', 'device')).status, 200);
  await wait(700);
  await assert.rejects(pc.request('GET', 'state'));
  pc.pause();
});

test('una foto pesada llega entera por el canal cifrado', async () => {
  allow = true;
  const pc = new RemotePc(await connect(), options);
  const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.getRandomValues(Buffer.alloc(60_000)), Buffer.alloc(900_000, crypto.randomUUID())]);
  const { status, data } = await pc.request('POST', 'photo', { data: photo.toString('base64') });
  assert.equal(status, 200);
  assert.deepEqual(await fs.readFile(path.join(dir, 'p', data.path)), photo);
  pc.pause();
});

test('desde un dispositivo se puede sacar a otro', async () => {
  allow = true;
  const mine = new RemotePc(await connect(), options), other = new RemotePc(await connect(), options);
  await other.request('GET', 'state');
  const list = (await mine.request('GET', 'devices')).data;
  assert.equal(list.filter((d) => d.me).length, 1);
  assert.ok(!JSON.stringify(list).includes('secret'));
  const target = list.at(-1);
  assert.equal(target.me, false);
  assert.equal(target.online, true);
  assert.equal((await mine.request('DELETE', 'devices?id=' + target.id)).status, 200);
  await wait(600);
  await assert.rejects(other.request('GET', 'state', undefined, 2500));
  assert.equal((await mine.request('GET', 'state')).status, 200);
  assert.equal((await mine.request('DELETE', 'devices?id=' + target.id)).status, 404);
  mine.pause(); other.pause();
});
