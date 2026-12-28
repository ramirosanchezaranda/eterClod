import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Account, findLoginUrl } from '../account.mjs';

test('sólo acepta enlaces de ingreso de Anthropic', () => {
  assert.equal(findLoginUrl('visit:\nhttps://claude.ai/oauth/authorize?a=1&b=2\nPaste'), 'https://claude.ai/oauth/authorize?a=1&b=2');
  assert.equal(findLoginUrl('https://claude.ai.evil.test/oauth/authorize'), null);
  assert.equal(findLoginUrl('https://evil.test/claude.ai/oauth'), null);
});

test('ingresar, código equivocado, conectar y salir', { skip: process.platform === 'win32' }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eterclod-claude-'));
  const old = process.env.PATH;
  await fs.copyFile(new URL('./fake-claude.mjs', import.meta.url), path.join(dir, 'claude'));
  await fs.chmod(path.join(dir, 'claude'), 0o755);
  process.env.PATH = dir + path.delimiter + old;
  process.env.FAKE_CLAUDE_STATE = path.join(dir, 'in');
  try {
    const a = new Account();
    assert.equal((await a.status()).loggedIn, false);
    await assert.rejects(a.code('abc#123'), { status: 409 });
    assert.match((await a.start('claudeai')).url, /^https:\/\/claude\.ai\/oauth/);
    assert.equal((await a.status()).pending, true);
    await assert.rejects(a.code('dos líneas\nmalas'), { status: 400 });
    await assert.rejects(a.code('incompleto'), { status: 400 });
    assert.deepEqual(await a.code('bueno#codigo'), { ok: true });
    const s = await a.status();
    assert.deepEqual([s.loggedIn, s.email, s.plan, s.pending], [true, 'ana@example.com', 'max', false]);
    await a.logout();
    assert.equal((await a.status()).loggedIn, false);
  } finally { process.env.PATH = old; delete process.env.FAKE_CLAUDE_STATE; await fs.rm(dir, { recursive: true }); }
});
