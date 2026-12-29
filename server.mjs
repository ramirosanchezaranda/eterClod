#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { parseArgs } from 'node:util';
import qr from 'qrcode-terminal';
import { createApp } from './app.mjs';
import { Remote } from './remote.mjs';

const WEB = 'https://eterclod.vercel.app';
const HELP = `Uso: node server.mjs [carpeta] [opciones]

  --port <n>       Puerto (7777)
  --local          Sin código: sólo se entra desde esta computadora o tu túnel
  --url <https://> Dirección de tu túnel, si preferís no usar código; muestra un QR
  --web <https://> Dirección de la interfaz publicada (${WEB})
  --new-key        Genera otra clave y desconecta todos los dispositivos
  --host <ip>      Escuchar en otra interfaz (127.0.0.1). Sin HTTPS la clave viaja sin cifrar`;

let opts;
try {
  opts = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: 'string', default: '7777' }, host: { type: 'string', default: '127.0.0.1' },
      url: { type: 'string' }, web: { type: 'string', default: WEB }, 'new-key': { type: 'boolean' }, local: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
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

const keyFile = path.join(os.homedir(), '.eterclod', 'key');
let key = !values['new-key'] && fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : '';
if (!key) {
  key = crypto.randomBytes(16).toString('base64url');
  fs.mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 });
  fs.writeFileSync(keyFile, key, { mode: 0o600 });
}

let web, tunnel;
try {
  web = new URL(values.web).origin;
  tunnel = values.url && new URL(values.url).origin;
} catch { console.error('--url y --web tienen que ser direcciones completas, con https://'); process.exit(1); }

const data = path.join(os.homedir(), '.eterclod');
const devices = path.join(data, 'devices.json');
if (values['new-key']) for (const f of [devices, path.join(data, 'push.json')]) fs.rmSync(f, { force: true });
const app = createApp({ root, key, web, data });
const say = (s) => console.log('\n' + s);

/* La ventana: Enter da otro código, y cada dispositivo nuevo se acepta acá. */
const keyboard = readline.createInterface({ input: process.stdin });
let question = null;
keyboard.on('line', (line) => {
  if (!question) { if (remote) showCode(); return; }
  if (!/^\s*(s|si|sí|n|no)\s*$/i.test(line)) { console.log('Escribí s o n y apretá Enter.'); return; }
  question(/^\s*s/i.test(line));
});
keyboard.on('close', () => question?.(false));
function approve(name) {
  if (keyboard.closed) return false;
  say(`Quiere conectarse: ${name}\nVa a poder usar toda la computadora. ¿Lo dejás entrar? (s/n)`);
  return new Promise((r) => {
    const timer = setTimeout(() => question?.(false), 110_000);
    question = (ok) => { clearTimeout(timer); question = null; if (!ok) say('No entró. Enter para otro código.'); r(ok); };
  });
}
const remote = values.local ? null : new Remote({ app, file: devices, approve, log: (s) => say(s + ' Enter para conectar otro.'), relay: process.env.ETERCLOD_RELAY && { url: process.env.ETERCLOD_RELAY, quiet: true } });
let asking = false;
async function showCode() {
  if (asking) return;
  asking = true;
  const code = await remote.code().finally(() => { asking = false; });
  say(code
    ? `Desde el celular u otra PC, abrí ${web} y escribí este código:\n\n      ${code}\n\nSirve una vez y vence en 10 minutos. Enter para ver otro.`
    : 'No pude pedir un código. Revisá internet y apretá Enter para reintentar.');
}

app.server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `El puerto ${values.port} está ocupado. Cerrá el otro eterClod o probá con --port 7778` : e.message);
  process.exit(1);
});
app.server.listen(Number(values.port), values.host, async () => {
  // La clave va después del #: el navegador no la manda al túnel ni queda en sus logs.
  const link = (base) => `${base.replace(/\/+$/, '')}/#key=${key}`;
  say(`eterClod abierto en ${root}\n\nEn esta computadora:\n  ${link(`http://localhost:${values.port}`)}\nEse enlace da control total. No lo compartas.`);
  if (tunnel) {
    const direct = `${web}/#pc=${encodeURIComponent(tunnel)}&key=${key}`;
    say(`Por tu túnel:\n  ${direct}\n`);
    qr.generate(direct, { small: true });
  }
  if (!['127.0.0.1', 'localhost', '::1'].includes(values.host)) say('Atención: sin HTTPS, cualquiera en tu red podría leer la clave.');
  if (remote) {
    remote.start();
    if (remote.devices.length) say(`Ya pueden entrar: ${remote.devices.map((d) => d.name).join(', ')}.`);
    await showCode();
  }
  say('Dejá esta ventana abierta. Ctrl+C para cerrar.');
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await remote?.stop(); app.stop(); process.exit(0); });
