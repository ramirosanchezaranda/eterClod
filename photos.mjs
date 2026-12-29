import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from './files.mjs';

const MAX = 5 * 1024 * 1024;
const TYPES = [['jpg', [0xff, 0xd8, 0xff]], ['png', [0x89, 0x50, 0x4e, 0x47]], ['webp', [0x52, 0x49, 0x46, 0x46]]];

/** Guarda una foto dentro del proyecto, fuera de git, y devuelve su ruta. */
export async function savePhoto(root, data) {
  if (typeof data !== 'string' || data.length > MAX * 1.4) throw new HttpError(413, 'La foto es muy grande');
  const bytes = Buffer.from(data, 'base64');
  const ext = TYPES.find(([, magic]) => magic.every((b, i) => bytes[i] === b))?.[0];
  if (!ext) throw new HttpError(415, 'Sólo se pueden mandar fotos JPG, PNG o WebP');
  const own = path.join(root, '.eterclod'), dir = path.join(own, 'fotos');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(own, '.gitignore'), '*\n', { flag: 'wx' }).catch((e) => { if (e.code !== 'EEXIST') throw e; });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const name = `${stamp}-${crypto.randomBytes(2).toString('hex')}.${ext}`;
  await fs.writeFile(path.join(dir, name), bytes, { flag: 'wx' });
  return { path: '.eterclod/fotos/' + name };
}
