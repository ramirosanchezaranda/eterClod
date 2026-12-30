import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_BYTES = 2 * 1024 * 1024;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Traduce una ruta de la web ("src/a.js") a una absoluta dentro de root.
 *  Evita errores, no es una jaula: quien entra también tiene la terminal. */
export function resolveIn(root, rel) {
  if (typeof rel !== 'string' || rel.includes('\0')) throw new HttpError(400, 'Ruta inválida');
  const abs = path.resolve(root, rel);
  const back = path.relative(root, abs);
  if (back === '..' || back.startsWith('..' + path.sep) || path.isAbsolute(back)) {
    throw new HttpError(400, 'La ruta está fuera de la carpeta abierta');
  }
  return abs;
}

function notRoot(root, rel) {
  const abs = resolveIn(root, rel);
  if (abs === path.resolve(root)) throw new HttpError(400, 'Falta el nombre');
  return abs;
}

export async function list(root, rel) {
  const dir = resolveIn(root, rel);
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const out = await Promise.all(entries.map(async (e) => {
    let isDir = e.isDirectory();
    if (e.isSymbolicLink()) {
      isDir = await fs.stat(path.join(dir, e.name)).then((s) => s.isDirectory(), () => false);
    }
    return { name: e.name, dir: isDir };
  }));
  return out.sort((a, b) => b.dir - a.dir || a.name.localeCompare(b.name));
}

const SKIP = new Set(['node_modules', '.git', '.next', 'dist', 'build', '__pycache__', '.venv', 'venv']);

/** Busca por nombre en todo el proyecto, de lo más cercano a lo más profundo. */
export async function find(root, text, { limit = 35, maxSeen = 20000 } = {}) {
  const needle = String(text ?? '').trim().toLowerCase();
  const out = [], queue = [''];
  let seen = 0;
  for (let i = 0; needle && i < queue.length && out.length < limit && seen < maxSeen; i++) {
    const dir = queue[i];
    const entries = await fs.readdir(resolveIn(root, dir), { withFileTypes: true }).catch(() => []);
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      seen++;
      const p = dir ? dir + '/' + e.name : e.name;
      if (e.isDirectory()) { if (SKIP.has(e.name) || p === '.claude/worktrees') continue; queue.push(p); }
      if (e.name.toLowerCase().includes(needle) && out.length < limit) out.push({ name: e.name, dir: e.isDirectory(), path: p });
    }
  }
  return out;
}

export async function mtime(root, rel) {
  return (await fs.stat(resolveIn(root, rel))).mtimeMs;
}

export async function read(root, rel) {
  const abs = resolveIn(root, rel);
  const st = await fs.stat(abs);
  if (!st.isFile()) throw new HttpError(400, 'No es un archivo');
  if (st.size > MAX_BYTES) throw new HttpError(413, 'El archivo pesa más de 2 MB. Abrilo desde la terminal.');
  const buf = await fs.readFile(abs);
  try {
    if (buf.includes(0)) throw new Error();
    // fatal: si no es UTF-8 no lo abrimos, porque guardarlo lo rompería.
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf);
    return { text, mtime: st.mtimeMs };
  } catch {
    throw new HttpError(415, 'No es un archivo de texto UTF-8');
  }
}

/** known = mtime que vio el editor; null = archivo nuevo. Si un agente lo tocó en el medio, 409. */
export async function write(root, rel, text, known) {
  const abs = notRoot(root, rel);
  if (typeof text !== 'string') throw new HttpError(400, 'Falta el contenido');
  if (known === null) {
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, text, { flag: 'wx' });
  } else {
    const now = await fs.stat(abs).then((s) => s.mtimeMs, (e) => { if (e.code === 'ENOENT') return -1; throw e; });
    if (now !== known) throw new HttpError(409, 'El archivo cambió en la computadora');
    await fs.writeFile(abs, text);
  }
  return { mtime: (await fs.stat(abs)).mtimeMs };
}

export const mkdir = (root, rel) => fs.mkdir(notRoot(root, rel));

export async function rename(root, from, to) {
  const a = notRoot(root, from), b = notRoot(root, to);
  if (await fs.lstat(b).then(() => true, () => false)) throw new HttpError(409, 'Ya existe algo con ese nombre');
  await fs.rename(a, b);
}

export const remove = (root, rel) => fs.unlink(notRoot(root, rel));
