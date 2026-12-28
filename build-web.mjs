// Arma dist/: la interfaz sola, para publicarla en Vercel. No lleva claves ni datos.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VENDOR } from './vendor.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, 'dist');
const modules = path.join(here, 'node_modules');

fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(here, 'public'), dist, { recursive: true });
for (const [url, file] of Object.entries(VENDOR)) {
  fs.mkdirSync(path.dirname(path.join(dist, url)), { recursive: true });
  fs.copyFileSync(path.join(modules, file), path.join(dist, url));
}
for (const dir of ['lib', 'mode', 'addon']) fs.cpSync(path.join(modules, 'codemirror', dir), path.join(dist, 'vendor/cm', dir), { recursive: true });

// Con esta marca la interfaz sabe que tiene que conectarse a otra computadora.
const index = path.join(dist, 'index.html');
fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="eterclod-web" content="1">'));
console.log('dist/ listo');
