import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HOOK, SKILL, STARTS, build, buildCoordinator, detect, mergeSettings, review } from '../public/project.js';

const at = (files, p) => files.find((f) => f.path === p);

test('lee los comandos de package.json', () => {
  const pkg = JSON.stringify({ scripts: { dev: 'vite', test: 'vitest', build: 'vite build' }, devDependencies: { typescript: '5' } });
  assert.deepEqual(detect(pkg, ['pnpm-lock.yaml']), { install: 'pnpm install', dev: 'pnpm run dev', test: 'pnpm run test', build: 'pnpm run build', check: 'npx tsc --noEmit' });
  assert.equal(detect('{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}').test, '');
  assert.deepEqual(detect('roto'), {});
});

test('lo que no contestás no aparece', () => {
  const files = build({ name: 'Tienda' });
  assert.deepEqual(files.map((f) => f.path), ['CLAUDE.md']);
  assert.equal(files[0].text, '# Tienda\n');
});

test('una prohibición va al .md y también como permiso', () => {
  const files = build({ name: 'T', noEnv: true, noMain: true, paths: 'supabase/migrations/\nlegal.txt', askPush: true, win: true });
  const s = JSON.parse(at(files, '.claude/settings.json').text);
  assert.ok(s.permissions.deny.includes('Read(.env)'));
  assert.ok(s.permissions.deny.includes('Edit(./supabase/migrations/**)'));
  assert.ok(s.permissions.deny.includes('Edit(./legal.txt)'));
  assert.ok(s.permissions.deny.includes('PowerShell(git push * main)'));
  assert.deepEqual(s.permissions.ask, ['Bash(git push *)', 'PowerShell(git push *)']);
  assert.match(at(files, 'CLAUDE.md').text, /No toques `supabase\/migrations\/`/);
});

test('suma a los permisos que ya había y no rompe un archivo mal escrito', () => {
  const old = JSON.stringify({ model: 'x', permissions: { deny: ['Read(.env)', 'WebFetch'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mio' }] }] } });
  const a = { noEnv: true, enforce: true, doneTest: true, test: 'npm test' };
  const s = mergeSettings(old, a);
  assert.equal(s.model, 'x');
  assert.equal(s.permissions.deny.filter((x) => x === 'Read(.env)').length, 1);
  assert.ok(s.permissions.deny.includes('WebFetch'));
  assert.equal(s.hooks.Stop.length, 2);
  assert.equal(mergeSettings(JSON.stringify(s), a).hooks.Stop.length, 2);
  assert.equal(mergeSettings('{ roto', a), null);
  assert.ok(at(build(a, { '.claude/settings.json': '{ roto' }), '.claude/settings.json').broken);
});

test('con otros agentes, CLAUDE.md importa AGENTS.md', () => {
  const files = build({ name: 'T', agents: true });
  assert.equal(at(files, 'CLAUDE.md').text, '@AGENTS.md\n');
  assert.match(at(files, 'AGENTS.md').text, /# T/);
});

test('el control final frena si un comando falla y deja pasar si anda', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eterclod-hook-'));
  const run = async (command) => {
    const f = at(build({ enforce: true, doneTest: true, test: command }), HOOK);
    await fs.mkdir(path.join(dir, '.claude/hooks'), { recursive: true });
    await fs.writeFile(path.join(dir, HOOK), f.text);
    return spawnSync('node', [path.join(dir, HOOK)], { encoding: 'utf8', input: '{}', env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  };
  const bad = await run('node -e "console.log(\'rojo\');process.exit(1)"');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /rojo/);
  assert.equal((await run('node -e "0"')).status, 0);
  await fs.rm(dir, { recursive: true });
});

test('la revisión marca lo que sobra y lo que debería ser una regla', () => {
  const r = review('# X\n- Escribí código limpio\n- Nunca leas .env\n- Siempre corré los tests\n- Los precios van en centavos\n- Los precios van en centavos\n- Tests: `npm test`\n');
  assert.deepEqual(r.map((x) => [x.line, x.kind]), [[2, 'sobra'], [3, 'regla'], [4, 'regla'], [6, 'sobra']]);
  assert.deepEqual(review('# X\n- Tests: `npm test`\n- Los precios van en centavos\n'), []);
  assert.equal(review('# X\nHola\n')[0].kind, 'falta');
  assert.match(review('`npm test`\n' + 'linea distinta\n'.repeat(1) + Array.from({ length: 220 }, (_, i) => 'dato número ' + i).join('\n'))[0].message, /222 líneas/);
});

test('el Coordinador usa copias separadas, respeta el tope y suma a lo que había', () => {
  const files = buildCoordinator({ threads: 9, test: 'npm test', install: 'npm install' }, { '.claude/settings.json': '{"model":"x"}', '.gitignore': 'node_modules' });
  assert.match(at(files, SKILL).text, /Como mucho 4 a la vez/);
  assert.match(at(files, '.claude/agents/hilo.md').text, /^isolation: worktree$/m);
  assert.deepEqual(JSON.parse(at(files, '.claude/settings.json').text), { model: 'x', worktree: { baseRef: 'head' } });
  assert.equal(at(files, '.gitignore').text, 'node_modules\n.claude/worktrees/\n');
  assert.ok(at(buildCoordinator({}, { '.claude/settings.json': '[' }), '.claude/settings.json').broken);
});

test('los arranques se pueden escribir entre comillas en cualquier terminal', () => {
  for (const s of Object.values(STARTS)) assert.match(s, /^[\x20-\x7e]+$/), assert.ok(!/['"`$\\]/.test(s));
});
