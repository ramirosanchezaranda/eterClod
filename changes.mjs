import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { HttpError, resolveIn } from './files.mjs';

const EMPTY = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';   // árbol vacío de git: para repos sin commits
const MAX = 300 * 1024;

/** Sólo lee. La configuración de un repo ajeno no puede hacer correr programas al mirar sus cambios. */
function git(root, args, ok = [0]) {
  return new Promise((resolve, reject) => {
    execFile('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args],
      { cwd: root, maxBuffer: 32 * 1024 * 1024, windowsHide: true, timeout: 20_000 }, (e, out) => {
        if (!e || ok.includes(e.code)) return resolve(out);
        if (e.code === 'ENOENT') return reject(new HttpError(400, 'Falta instalar Git en la computadora'));
        reject(new HttpError(400, 'Git no pudo leer los cambios'));
      });
  });
}
const KIND = { M: 'cambió', A: 'nuevo', D: 'borrado', R: 'renombrado', C: 'copiado', T: 'cambió', U: 'conflicto', '?': 'nuevo' };

export async function changes(root) {
  const inside = await git(root, ['rev-parse', '--show-prefix']).catch((e) => { if (/Falta/.test(e.message)) throw e; return null; });
  if (inside === null) return { repo: false, files: [] };
  const prefix = inside.trim();
  const branch = (await git(root, ['symbolic-ref', '--short', '-q', 'HEAD'], [0, 1])).trim();
  const raw = (await git(root, ['status', '--porcelain=v1', '-z', '-uall', '--', '.'])).split('\0');
  const files = [];
  for (let i = 0; i < raw.length; i++) {
    if (!raw[i]) continue;
    const code = raw[i].slice(0, 2), full = raw[i].slice(3);
    if (/[RC]/.test(code)) i++;                                // después viene el nombre viejo
    const letter = /U|AA|DD/.test(code) ? 'U' : code.trim()[0];
    files.push({ path: full.slice(prefix.length), kind: KIND[letter] ?? 'cambió' });
  }
  return { repo: true, branch, files: files.slice(0, 500), more: Math.max(0, files.length - 500) };
}

export async function diff(root, rel) {
  resolveIn(root, rel);
  const base = (await git(root, ['rev-parse', '-q', '--verify', 'HEAD'], [0, 1, 128])).trim() ? 'HEAD' : EMPTY;
  const args = ['diff', '--no-ext-diff', '--no-textconv', '--no-color'];
  let text = await git(root, [...args, base, '--', `:(literal)${rel}`]);
  if (!text) {
    // Archivo que git todavía no sigue: se muestra entero como agregado.
    const size = await fs.stat(resolveIn(root, rel)).then((s) => s.size, () => 0);
    if (size > 4 * MAX) return { text: '', big: true };
    text = await git(root, [...args, '--no-index', '--', '/dev/null', rel], [0, 1]);
  }
  return { text: text.slice(0, MAX), cut: text.length > MAX };
}
