#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import qr from 'qrcode-terminal';
import { createApp } from './app.mjs';

const HELP = `Uso: node server.mjs [carpeta] [opciones]

  --port <n>       Puerto (7777)
  --url <https://> Dirección pública de tu túnel; muestra un QR para el celular
  --new-key        Genera otra clave y cierra las sesiones de todos los dispositivos
  --host <ip>      Escuchar en otra interfaz (127.0.0.1). Sin HTTPS la clave viaja sin cifrar`;

let opts;
try {
  opts = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: 'string', default: '7777' }, host: { type: 'string', default: '127.0.0.1' },
      url: { type: 'string' }, 'new-key': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) { console.error(e.message + '\n\n' + HELP); process.exit(1); }
const { values, positionals } = opts;
if (values.help) { console.log(HELP); process.exit(0); }

const root = path.resolve(positionals[0] ?? '.');
if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(`No encuentro la carpeta ${root}`);
  process.exit(1);
}

const keyFile = path.join(os.homedir(), '.puente', 'key');
let key = !values['new-key'] && fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : '';
if (!key) {
  key = crypto.randomBytes(16).toString('base64url');
  fs.mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 });
  fs.writeFileSync(keyFile, key, { mode: 0o600 });
}

const app = createApp({ root, key });
app.server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `El puerto ${values.port} está ocupado. Probá con --port 7778` : e.message);
  process.exit(1);
});
app.server.listen(Number(values.port), values.host, () => {
  // La clave va después del #: el navegador no la manda al túnel ni queda en sus logs.
  const link = (base) => `${base.replace(/\/+$/, '')}/#key=${key}`;
  console.log(`\nPuente abierto en ${root}\n\nEn esta computadora:\n  ${link(`http://localhost:${values.port}`)}`);
  if (values.url) {
    console.log(`\nDesde el celular u otra PC:\n  ${link(values.url)}\n`);
    qr.generate(link(values.url), { small: true });
  }
  if (!['127.0.0.1', 'localhost', '::1'].includes(values.host)) {
    console.log('\nAtención: sin HTTPS, cualquiera en tu red podría leer la clave.');
  }
  console.log('\nEste enlace da control total de la computadora. No lo compartas.\nCtrl+C para cerrar.\n');
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { app.stop(); process.exit(0); });
