import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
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

/** Copias del proyecto donde trabajan los hilos. Git sabe cuáles son: el nombre que llega no arma rutas. */
async function threads(root, prefix) {
  const out = [], main = path.resolve(root, ...prefix.split('/').filter(Boolean).map(() => '..'));
  const real = await fs.realpath(main).catch(() => main);
  for (const block of (await git(root, ['worktree', 'list', '--porcelain'])).split(/\r?\n\r?\n/)) {
    const dir = /^worktree (.+)$/m.exec(block)?.[1];
    if (!dir || /^prunable/m.test(block)) continue;
    const rel = path.relative(real, path.resolve(dir)).replaceAll(path.sep, '/');
    if (!/^\.claude\/worktrees\/[^/]+$/.test(rel)) continue;
    out.push({ id: rel.split('/').pop(), branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] ?? '', dir: path.join(real, rel, prefix) });
  }
  return out;
}
/** Dónde mirar y contra qué comparar: el proyecto contra su último commit, un hilo contra el punto en que se separó. */
async function place(root, prefix, id) {
  if (!id) {
    const has = (await git(root, ['rev-parse', '-q', '--verify', 'HEAD'], [0, 1, 128])).trim();
    return { dir: root, base: has ? 'HEAD' : EMPTY };
  }
  const t = (await threads(root, prefix)).find((x) => x.id === id);
  if (!t) throw new HttpError(404, 'Ese hilo ya no está');
  const [mine, its] = await Promise.all([root, t.dir].map((d) => git(d, ['rev-parse', 'HEAD'])));
  return { ...t, base: (await git(root, ['merge-base', mine.trim(), its.trim()], [0, 1])).trim() || EMPTY };
}

export async function changes(root, thread) {
  const inside = await git(root, ['rev-parse', '--show-prefix']).catch((e) => { if (/Falta/.test(e.message)) throw e; return null; });
  if (inside === null) return { repo: false, files: [] };
  const prefix = inside.trim(), at = await place(root, prefix, thread);
  const branch = at.branch ?? (await git(root, ['symbolic-ref', '--short', '-q', 'HEAD'], [0, 1])).trim();
  const files = [];
  if (thread) {
    const raw = (await git(at.dir, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--name-status', '--relative', '-z', at.base, '--', '.'])).split('\0');
    for (let i = 0; i + 1 < raw.length; i += 2) files.push({ path: raw[i + 1], kind: KIND[raw[i][0]] ?? 'cambió' });
    for (const p of (await git(at.dir, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.'])).split('\0')) if (p) files.push({ path: p, kind: 'nuevo' });
    return { repo: true, branch, files: files.slice(0, 500), more: Math.max(0, files.length - 500), folder: path.relative(await fs.realpath(root), at.dir).replaceAll(path.sep, '/') };
  }
  const raw = (await git(root, ['status', '--porcelain=v1', '-z', '-uall', '--', '.'])).split('\0');
  for (let i = 0; i < raw.length; i++) {
    if (!raw[i]) continue;
    const code = raw[i].slice(0, 2), full = raw[i].slice(3);
    if (/[RC]/.test(code)) i++;                                // después viene el nombre viejo
    if (full.startsWith(prefix + '.claude/worktrees/')) continue;
    const letter = /U|AA|DD/.test(code) ? 'U' : code.trim()[0];
    files.push({ path: full.slice(prefix.length), kind: KIND[letter] ?? 'cambió' });
  }
  return { repo: true, branch, commits: at.base === 'HEAD', files: files.slice(0, 500), more: Math.max(0, files.length - 500), threads: (await threads(root, prefix)).map(({ id, branch: b }) => ({ id, branch: b })) };
}

export async function diff(root, rel, thread) {
  resolveIn(root, rel);
  const prefix = (await git(root, ['rev-parse', '--show-prefix'])).trim(), { dir, base } = await place(root, prefix, thread);
  const args = ['diff', '--no-ext-diff', '--no-textconv', '--no-color'];
  let text = await git(dir, [...args, base, '--', `:(literal)${rel}`]);
  if (!text) {
    // Archivo que git todavía no sigue: se muestra entero como agregado.
    const size = await fs.stat(resolveIn(dir, rel)).then((s) => s.size, () => 0);
    if (size > 4 * MAX) return { text: '', big: true };
    text = await git(dir, [...args, '--no-index', '--', '/dev/null', rel], [0, 1]);
  }
  return { text: text.slice(0, MAX), cut: text.length > MAX };
}
