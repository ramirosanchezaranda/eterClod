import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createApp } from '../app.mjs';

let app, base, dir, root, cookie, sent = [], failWith = null, oldPath;
const call = async (method, url, data, headers = {}) => {
  const r = await fetch(base + '/api/' + url, { method, body: data && JSON.stringify(data), headers: { origin: base, cookie, ...headers } });
  return { status: r.status, data: await r.json() };
};
const git = (...a) => execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@a', ...a], { cwd: root });
const sub = (n) => ({ endpoint: 'https://push.test/' + n, keys: { p256dh: 'p', auth: 'a' } });
const until = async (f) => { for (let i = 0; i < 80; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } throw new Error('no pasó'); };

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eterclod-extras-'));
  root = path.join(dir, 'proyecto');
  await fs.mkdir(root);
  // Un `claude` falso que sólo muestra con qué lo abrieron.
  await fs.mkdir(path.join(dir, 'bin'));
  await fs.writeFile(path.join(dir, 'bin/claude'), '#!/bin/sh\necho "args:$*"\nsleep 60\n', { mode: 0o755 });
  oldPath = process.env.PATH;
  process.env.PATH = path.join(dir, 'bin') + path.delimiter + oldPath;
  app = createApp({ root, key: 'k', data: path.join(dir, 'datos'), send: async (s, body) => { if (failWith) throw Object.assign(new Error('x'), { statusCode: failWith }); sent.push({ to: s.endpoint, ...JSON.parse(body) }); } });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + app.server.address().port;
  const res = await fetch(base + '/api/login', { method: 'POST', body: '{"key":"k"}', headers: { origin: base } });
  cookie = res.headers.get('set-cookie').split(';')[0];
});
after(async () => { app.stop(); process.env.PATH = oldPath; await fs.rm(dir, { recursive: true, force: true }); });

test('los cambios se ven sin tocar nada', async () => {
  assert.deepEqual((await call('GET', 'changes')).data, { repo: false, files: [] });
  git('init', '-q', '-b', 'main');
  await fs.writeFile(path.join(root, 'a.txt'), 'uno\n');
  assert.match((await call('GET', 'diff?path=a.txt')).data.text, /^\+uno$/m);
  git('add', '.'); git('commit', '-qm', 'x');
  await fs.writeFile(path.join(root, 'a.txt'), 'dos\n');
  await fs.mkdir(path.join(root, 'con espacio'));
  await fs.writeFile(path.join(root, 'con espacio/ñ.txt'), 'nuevo\n');
  const c = (await call('GET', 'changes')).data;
  assert.equal(c.branch, 'main');
  assert.deepEqual(c.files, [{ path: 'a.txt', kind: 'cambió' }, { path: 'con espacio/ñ.txt', kind: 'nuevo' }]);
  const d = (await call('GET', 'diff?path=a.txt')).data.text;
  assert.match(d, /^-uno$/m); assert.match(d, /^\+dos$/m);
  assert.match((await call('GET', 'diff?path=' + encodeURIComponent('con espacio/ñ.txt'))).data.text, /^\+nuevo$/m);
  assert.equal((await call('GET', 'diff?path=../x')).status, 400);
});

test('mirar cambios no ejecuta programas configurados en el repo', async () => {
  const mark = path.join(dir, 'ejecutado');
  git('config', 'diff.external', `touch ${mark}; true`);
  git('config', 'core.fsmonitor', `touch ${mark}; true`);
  await call('GET', 'changes'); await call('GET', 'diff?path=a.txt');
  await assert.rejects(fs.access(mark));
});

test('una foto queda en el proyecto y fuera de git', async () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  const { data } = await call('POST', 'photo', { data: jpg.toString('base64') });
  assert.match(data.path, /^\.eterclod\/fotos\/[\d-]+-[0-9a-f]{4}\.jpg$/);
  assert.deepEqual(await fs.readFile(path.join(root, data.path)), jpg);
  assert.ok(!(await call('GET', 'changes')).data.files.some((f) => f.path.startsWith('.eterclod')));
  assert.equal((await call('POST', 'photo', { data: Buffer.from('<svg/>').toString('base64') })).status, 415);
  assert.equal((await call('POST', 'photo', {})).status, 413);
});

test('los prompts propios se guardan en la computadora', async () => {
  assert.deepEqual((await call('GET', 'prompts')).data, []);
  assert.equal((await call('PUT', 'prompts', { list: [{ name: 'Mío', text: 'hola', otro: 1 }] })).status, 200);
  assert.deepEqual((await call('GET', 'prompts')).data, [{ name: 'Mío', text: 'hola' }]);
  assert.equal((await call('PUT', 'prompts', { list: [{ name: '', text: 'x' }] })).status, 400);
});

test('Claude avisa cuando termina o necesita algo', { skip: process.platform === 'win32' }, async () => {
  const { id } = (await call('POST', 'push', { sub: sub(1) })).data;
  await call('POST', 'push', { sub: sub(2) });
  assert.equal((await call('POST', 'push', { sub: { endpoint: 'http://x' } })).status, 400);
  const t = (await call('POST', 'terms', { agent: 'claude' })).data;
  const run = path.join(dir, 'datos/run');
  const file = await until(async () => (await fs.readdir(run).catch(() => []))[0]);
  const settings = JSON.parse(await fs.readFile(path.join(run, file), 'utf8'));
  assert.equal((await fs.stat(path.join(run, file))).mode & 0o777, 0o600);
  const { url } = settings.hooks.Stop[0].hooks[0];
  const fire = (u, hook_event_name) => fetch(u, { method: 'POST', body: JSON.stringify({ hook_event_name, last_assistant_message: 'SECRETO' }) });

  assert.equal((await fire(url.slice(0, -3) + 'xxx', 'Stop')).status, 404);
  assert.equal(sent.length, 0);
  await call('GET', 'state?push=' + id);            // el dispositivo 1 está mirando
  const r = await fire(url, 'Stop');
  assert.equal(r.status, 204); assert.equal(await r.text(), '');
  await until(() => sent.length);
  assert.deepEqual(sent.map((s) => s.to), ['https://push.test/2']);
  assert.equal(sent[0].title, 'Claude terminó');
  assert.ok(!JSON.stringify(sent).includes('SECRETO'));
  assert.equal((await call('GET', 'state')).data.terms[0].note, 'listo');
  await fire(url, 'Notification');
  assert.equal((await call('GET', 'state')).data.terms[0].note, 'permiso');
  await fire(url, 'UserPromptSubmit');
  assert.equal((await call('GET', 'state')).data.terms[0].note, undefined);

  await call('DELETE', 'terms?id=' + t.id);
  await until(async () => !(await fs.readdir(run)).length);
  assert.equal((await fire(url, 'Stop')).status, 404);
});

test('una suscripción vencida se borra y la prueba lo dice', async () => {
  const { id } = (await call('POST', 'push', { sub: sub(9) })).data;
  sent = [];
  assert.equal((await call('POST', 'push/test', { id })).status, 200);
  assert.equal(sent[0].title, 'Los avisos funcionan');
  failWith = 410;
  assert.equal((await call('POST', 'push/test', { id })).status, 502);
  failWith = null;
  assert.equal((await call('POST', 'push/test', { id })).status, 404);
});
