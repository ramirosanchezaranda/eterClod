import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as files from './files.mjs';
import { Terminals, agents } from './terminals.mjs';
import { Account } from './account.mjs';
import { VENDOR } from './vendor.mjs';

const { HttpError } = files;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, 'public');
const MODULES = path.join(HERE, 'node_modules');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache',
};
const FS_ERRORS = {
  ENOENT: [404, 'Ya no existe'], EEXIST: [409, 'Ya existe algo con ese nombre'],
  EACCES: [403, 'La computadora no dio permiso'], EPERM: [403, 'La computadora no dio permiso'],
  ENOTDIR: [400, 'No es una carpeta'], EISDIR: [400, 'Es una carpeta'],
};

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 8 * 1024 * 1024) throw new HttpError(413, 'Demasiado grande');
    chunks.push(c);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (v && typeof v === 'object') return v;
  } catch {}
  throw new HttpError(400, 'Pedido inválido');
}

/** `web`: origen de la interfaz publicada (Vercel), que se conecta desde otro dominio. */
export function createApp({ root, key, web }) {
  const terms = new Terminals(root);
  const account = new Account();
  // La cookie deriva de la clave: cambiar la clave cierra todas las sesiones.
  const session = crypto.createHmac('sha256', key).update('eterclod-session').digest('base64url');

  const loggedIn = (req) => {
    // La cookie sirve en la propia página. La web usa un token, porque los navegadores bloquean cookies de otro dominio.
    const m = /(?:^|;\s*)eterclod=([^;]+)/.exec(req.headers.cookie || '')
      ?? /^Bearer (.+)$/.exec(req.headers.authorization || '')
      ?? /^eterclod, ?t\.([\w-]+)$/.exec(req.headers['sec-websocket-protocol'] || '');
    return Boolean(m) && same(m[1], session);
  };
  const fromWeb = (req) => Boolean(web) && req.headers.origin === web;
  // Impide que otra página abierta en tu navegador use tu sesión (CSRF y WebSocket ajeno).
  const trusted = (req) => {
    if (fromWeb(req)) return true;
    try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
  };

  const api = {
    'GET /api/state': () => ({ root: path.basename(root) || root, path: root, terms: terms.list(), agents: agents() }),
    'GET /api/ls': (q) => files.list(root, q.get('path') ?? ''),
    'GET /api/find': (q) => files.find(root, q.get('q')),
    'GET /api/file': (q) => files.read(root, q.get('path')),
    'GET /api/mtime': async (q) => ({ mtime: await files.mtime(root, q.get('path')) }),
    'PUT /api/file': (_, b) => {
      if (b.mtime !== null && typeof b.mtime !== 'number') throw new HttpError(400, 'Falta mtime');
      return files.write(root, b.path, b.text, b.mtime);
    },
    'DELETE /api/file': (q) => files.remove(root, q.get('path')),
    'POST /api/mkdir': (_, b) => files.mkdir(root, b.path),
    'POST /api/rename': (_, b) => files.rename(root, b.from, b.to),
    'POST /api/terms': (_, b) => {
      const t = terms.create(b.agent);
      if (!t) throw new HttpError(400, 'Ese agente no está instalado');
      return t;
    },
    // Para pasar la clave a la app instalada en iPhone, que no comparte la sesión con Safari.
    // No da más poder: con sesión ya hay una terminal que puede leerla.
    'POST /api/key': () => ({ key }),
    'GET /api/account': () => account.status(),
    'POST /api/account/login': (_, b) => account.start(b.kind),
    'POST /api/account/code': (_, b) => account.code(b.code),
    'POST /api/account/cancel': () => account.cancel(),
    'POST /api/account/logout': () => account.logout(),
    'DELETE /api/terms': (q) => { terms.close(q.get('id')); },
  };

  /** Atiende un pedido y convierte los errores en algo que se pueda mostrar. */
  async function run(name, query, b) {
    try {
      const handler = Object.hasOwn(api, name) && api[name];
      if (!handler) throw new HttpError(404, 'No existe');
      return { status: 200, data: (await handler(query, b)) ?? {} };
    } catch (e) { return failure(e); }
  }
  function failure(e) {
    const [status, message] = e instanceof HttpError ? [e.status, e.message]
      : e instanceof URIError ? [400, 'Ruta inválida']
      : FS_ERRORS[e.code] ?? [500, 'Falló en la computadora: ' + e.message];
    if (status === 500) console.error(e);
    return { status, data: { error: message } };
  }

  function serveStatic(req, res, pathname) {
    let file;
    if (VENDOR[pathname]) file = path.join(MODULES, VENDOR[pathname]);
    else {
      const cm = pathname.startsWith('/vendor/cm/');
      const base = cm ? path.join(MODULES, 'codemirror') : PUBLIC;
      file = files.resolveIn(base, '.' + (cm ? pathname.slice(10) : pathname === '/' ? '/index.html' : pathname));
    }
    const type = TYPES[path.extname(file)];
    const stream = type && fs.createReadStream(file);
    if (!stream) { res.writeHead(404, HEADERS).end(); return; }
    stream.once('open', () => {
      // Comprimido: por el celular se nota.
      const gzip = !/^(font|image\/png)/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      res.writeHead(200, { ...HEADERS, 'Content-Type': type, Vary: 'Accept-Encoding', ...(gzip && { 'Content-Encoding': 'gzip' }) });
      if (gzip) stream.pipe(zlib.createGzip()).pipe(res); else stream.pipe(res);
    });
    stream.once('error', () => { if (!res.headersSent) res.writeHead(404, HEADERS); res.end(); });
  }

  const server = http.createServer(async (req, res) => {
    if (fromWeb(req)) {
      res.setHeader('Access-Control-Allow-Origin', web);
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, fromWeb(req) ? {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Allow-Headers': 'authorization',
        'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600',
      } : {}).end();
      return;
    }
    const send = (status, data, extra) => {
      res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json', ...extra });
      res.end(JSON.stringify(data ?? {}));
    };
    try {
      const url = new URL(req.url, 'http://x');
      const pathname = decodeURIComponent(url.pathname);
      if (!pathname.startsWith('/api/')) {
        if (req.method !== 'GET') throw new HttpError(405, 'Método no permitido');
        return serveStatic(req, res, pathname);
      }
      if (req.method !== 'GET' && !trusted(req)) throw new HttpError(403, 'Origen no permitido');
      if (pathname === '/api/login' && req.method === 'POST') {
        const b = await body(req);
        if (!same(b.key ?? '', key)) throw new HttpError(401, 'La clave no es correcta');
        if (fromWeb(req)) return send(200, { token: session });
        const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
        return send(200, {}, { 'Set-Cookie': `eterclod=${session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${secure}` });
      }
      if (!loggedIn(req)) throw new HttpError(401, 'Hace falta la clave');
      if (pathname === '/api/logout' && req.method === 'POST') {
        return send(200, {}, { 'Set-Cookie': 'eterclod=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' });
      }
      const b = req.method === 'POST' || req.method === 'PUT' ? await body(req) : null;
      const out = await run(`${req.method} ${pathname}`, url.searchParams, b);
      send(out.status, out.data);
    } catch (e) {
      const { status, data } = failure(e);
      if (!res.headersSent) send(status, data);
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const m = /^\/ws\/term\/(\d+)$/.exec(req.url);
    if (!m || !trusted(req) || !loggedIn(req)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.alive = true;
      ws.on('pong', () => { ws.alive = true; });
      ws.on('error', () => {});
      terms.attach(m[1], ws);
    });
  });
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 25_000);
  server.on('close', () => { clearInterval(beat); terms.closeAll(); account.cancel(); });

  return {
    server,
    // Para los dispositivos que entran con código. La clave maestra no sale por ahí.
    async handle(method, path, b) {
      try {
        const url = new URL('/api/' + path, 'http://x');
        if (url.pathname === '/api/key') throw new HttpError(404, 'No existe');
        if ((method === 'POST' || method === 'PUT') && (!b || typeof b !== 'object')) b = {};
        return await run(`${method} ${url.pathname}`, url.searchParams, b);
      } catch (e) { return failure(e); }
    },
    attach: (id, ws) => terms.attach(id, ws),
    stop() { terms.closeAll(); account.cancel(); for (const ws of wss.clients) ws.terminate(); server.closeAllConnections(); server.close(); },
  };
}
