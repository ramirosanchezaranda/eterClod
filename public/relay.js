// Une el navegador con tu computadora a través de Supabase Realtime. Lo usan los dos lados.
// Supabase sólo ve mensajes cifrados: las claves salen de un intercambio ECDH que cada lado firma
// con un secreto compartido (el código la primera vez, después el secreto de cada dispositivo).

export const RELAY = {
  url: 'https://qjrxnnszvsyzmrsrectr.supabase.co',
  key: 'sb_publishable_TI5QBz27AtF6HIwVh1l3xA_meFE8Ai6',   // pública: sólo permite pasar mensajes
};

const subtle = globalThis.crypto.subtle;
const text = new TextEncoder(), untext = new TextDecoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const topicName = (bytes) => 'e-' + [...bytes].map((x) => x.toString(16).padStart(2, '0')).join('');

/* ---------- Código y secretos ---------- */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   // sin 0/O ni 1/I/L
export function newCode() {
  let c = '';
  while (c.length < 8) { const [x] = random(1); if (x < 248) c += LETTERS[x % 31]; }
  return c.slice(0, 4) + '-' + c.slice(4);
}
/** Devuelve el código limpio, o null si no lo parece. */
export function readCode(s) {
  const c = s.toUpperCase().replace(/[\s-]/g, '');
  return c.length === 8 && [...c].every((x) => LETTERS.includes(x)) ? c : null;
}
/** Lento a propósito: el canal sale del código, y así no se puede probar códigos en masa. */
export async function fromCode(code) {
  const base = await subtle.importKey('raw', text.encode(readCode(code)), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('eterclod/codigo/1'), iterations: 600_000 }, base, 384));
  return { topic: topicName(bits.subarray(0, 16)), auth: bits.slice(16) };
}
export async function fromSecret(secret) {
  const base = await subtle.importKey('raw', unb64(secret), 'HKDF', false, ['deriveBits']);
  const bits = new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: text.encode('eterclod/dispositivo/1') }, base, 384));
  return { topic: topicName(bits.subarray(0, 16)), auth: bits.slice(16) };
}

/* ---------- Saludo ---------- */
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const macKey = (auth) => subtle.importKey('raw', auth, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const sign = async (auth, ...parts) => b64(new Uint8Array(await subtle.sign('HMAC', await macKey(auth), join(...parts))));
const check = async (auth, mac, ...parts) => { try { return await subtle.verify('HMAC', await macKey(auth), unb64(mac), join(...parts)); } catch { return false; } };
const pairOfKeys = async () => { const k = await subtle.generateKey(CURVE, false, ['deriveBits']); return { priv: k.privateKey, pub: new Uint8Array(await subtle.exportKey('raw', k.publicKey)) }; };
async function sessionKeys(priv, other, auth, c, s) {
  const pub = await subtle.importKey('raw', other, CURVE, false, []);
  const base = await subtle.importKey('raw', await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256), 'HKDF', false, ['deriveKey']);
  const key = (dir) => subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: auth, info: join(text.encode('eterclod/' + dir), c, s) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { up: await key('sube'), down: await key('baja') };
}
const UP = text.encode('c'), DOWN = text.encode('s');

/* ---------- Conexión con Supabase ---------- */
export class Wire {
  #o; #ws; #topics = new Map(); #ref = 0; #beat; #retry; #tries = 0; #on = false; #pulse = true;

  constructor(options) { this.#o = { Socket: globalThis.WebSocket, ...RELAY, ...options }; }
  start() { if (!this.#on) { this.#on = true; this.#open(); } }
  stop() { this.#on = false; clearTimeout(this.#retry); this.#ws?.close(); }

  #open() {
    const { url, key, Socket } = this.#o;
    const ws = this.#ws = new Socket(`${url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(key)}&vsn=1.0.0`);
    ws.onopen = () => {
      this.#pulse = true;
      for (const [name, t] of this.#topics) this.#join(name, t);
      clearInterval(this.#beat);
      this.#beat = setInterval(() => {
        if (!this.#pulse) { ws.close(); this.#down(ws); return; }
        this.#pulse = false;
        this.#push('phoenix', 'heartbeat', {});
      }, 25_000);
    };
    ws.onmessage = ({ data }) => {
      let m;
      try { m = JSON.parse(data); } catch { return; }
      this.#pulse = true;
      const t = this.#topics.get(String(m.topic).replace(/^realtime:/, ''));
      if (!t) return;
      if (m.event === 'broadcast' && m.payload?.payload) t.fn(m.payload.payload);
      if (m.event === 'phx_reply' && m.ref === t.ref) {
        if (m.payload?.status === 'ok') { this.#tries = 0; t.up = true; for (const f of t.wait.splice(0)) f(true); }
        else ws.close();
      }
      // El cierre de una entrada anterior al mismo canal no cuenta.
      if ((m.event === 'phx_error' || m.event === 'phx_close') && (m.ref ?? t.ref) === t.ref) { t.up = false; ws.close(); }
    };
    ws.onerror = () => {};
    ws.onclose = () => this.#down(ws);
  }
  #down(ws) {
    if (ws !== this.#ws) return;
    this.#ws = null;
    clearInterval(this.#beat);
    for (const t of this.#topics.values()) { t.up = false; t.down?.(); }
    if (this.#on) this.#retry = setTimeout(() => this.#open(), Math.min(30_000, 800 * 2 ** this.#tries++));
  }
  #push(topic, event, payload, ref = String(++this.#ref), join_ref) {
    if (this.#ws?.readyState !== 1) return false;
    this.#ws.send(JSON.stringify({ topic, event, payload, ref, join_ref }));
    return true;
  }
  #join(name, t) {
    t.ref = String(++this.#ref);
    this.#push('realtime:' + name, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: false } }, t.ref, t.ref);
  }

  /** Escucha un canal. Resuelve true cuando está listo o false si tarda demasiado. */
  join(name, fn, down, ms = 10_000) {
    const t = { fn, down, up: false, wait: [] };
    this.#topics.set(name, t);
    if (this.#ws?.readyState === 1) this.#join(name, t);
    return new Promise((r) => { const timer = setTimeout(() => r(false), ms); t.wait.push((v) => { clearTimeout(timer); r(v); }); });
  }
  leave(name) {
    const t = this.#topics.get(name);
    if (!t) return;
    this.#topics.delete(name);
    this.#push('realtime:' + name, 'phx_leave', {}, undefined, t.ref);
  }
  send(name, payload) {
    const t = this.#topics.get(name);
    return Boolean(t?.up) && this.#push('realtime:' + name, 'broadcast', { type: 'broadcast', event: 'm', payload }, undefined, t.ref);
  }
}

/* ---------- Canal cifrado ---------- */
const CHUNK = 140 * 1024;           // Supabase acepta hasta 256 KB por mensaje, ya en base64
const MAX = 40 * 1024 * 1024;
async function squeeze(bytes, Stream) {
  const reader = new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw')).getReader();
  const parts = [];
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) return join(...parts);
    if ((size += value.length) > MAX) throw new Error('Demasiado grande');
    parts.push(value);
  }
}
const iv = (n) => { const b = new Uint8Array(12); new DataView(b.buffer).setBigUint64(4, BigInt(n)); return b; };

/** Manda y recibe listas de mensajes en orden. Agrupa lo que sale seguido para gastar menos mensajes. */
export class Link {
  #send; #out; #in; #gap; #queue = []; #busy = false; #n = 0; #want = 0; #held = new Map(); #parts = []; #size = 0; #chain = Promise.resolve(); #late; #pace = 0; #sent = 0;
  closed = false; pending = 0; seen = Date.now(); onmessage = () => {}; onclose = () => {};

  constructor({ send, out, in: incoming, gap }) { this.#send = send; this.#out = out; this.#in = incoming; this.#gap = gap; }

  push(...msg) {
    if (this.closed) return;
    this.#queue.push(msg);
    this.pending += typeof msg.at(-1) === 'string' ? msg.at(-1).length : 0;
    if (!this.#busy) this.#drain();
  }
  async #drain() {
    this.#busy = true;
    try {
      await sleep(4);
      while (this.#queue.length && !this.closed) {
        const batch = this.#queue.splice(0);
        this.pending = 0;
        let data = text.encode(JSON.stringify(batch)), packed = 0;
        if (data.length > 600) { data = await squeeze(data, CompressionStream); packed = 2; }
        for (let at = 0; at < data.length; at += CHUNK) {
          const more = at + CHUNK < data.length ? 1 : 0;
          const n = this.#n++;
          const d = await subtle.encrypt({ name: 'AES-GCM', iv: iv(n) }, this.#out, join(Uint8Array.of(more | packed), data.subarray(at, at + CHUNK)));
          if (!this.#send({ n, d: b64(new Uint8Array(d)) })) return this.close();
          // Si la salida no para (un agente trabajando), manda cada vez más espaciado.
          this.#pace = Date.now() - this.#sent < 500 ? Math.min(250, this.#pace * 1.15) : this.#gap;
          this.#sent = Date.now();
          await sleep(this.#pace);
        }
      }
    } catch { this.close(); } finally { this.#busy = false; }
  }
  receive({ n, d }) {
    if (this.closed || !Number.isInteger(n) || n < this.#want || n > this.#want + 500 || typeof d !== 'string') return;
    this.#chain = this.#chain.then(async () => {
      if (n < this.#want || this.#held.has(n)) return;
      let plain;
      try { plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: iv(n) }, this.#in, unb64(d))); } catch { return; }
      this.seen = Date.now();
      this.#held.set(n, plain);
      while (this.#held.has(this.#want)) {
        const p = this.#held.get(this.#want);
        this.#held.delete(this.#want++);
        if ((this.#size += p.length) > MAX) return this.close();
        this.#parts.push(p.subarray(1));
        if (p[0] & 1) continue;
        let data = join(...this.#parts);
        this.#parts = []; this.#size = 0;
        if (p[0] & 2) data = await squeeze(data, DecompressionStream);
        for (const m of JSON.parse(untext.decode(data))) if (!this.closed) this.onmessage(m);
      }
      // Si se perdió un mensaje, conviene empezar de nuevo antes que mostrar algo incompleto.
      clearTimeout(this.#late);
      if (this.#held.size) this.#late = setTimeout(() => this.close(), 4000);
    }).catch(() => this.close());
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.#late);
    this.onclose();
  }
}

/** Lado de la computadora: contesta un saludo válido y arma el canal, o devuelve null. */
export async function answer(wire, topic, auth, m) {
  if (typeof m?.h !== 'string' || typeof m.m !== 'string' || m.h.length > 200) return null;
  let c;
  try { c = unb64(m.h); } catch { return null; }
  if (!await check(auth, m.m, UP, c)) return null;
  const me = await pairOfKeys();
  const keys = await sessionKeys(me.priv, c, auth, c, me.pub);
  const reply = { to: m.h, h: b64(me.pub), m: await sign(auth, DOWN, c, me.pub) };
  const link = new Link({ send: (x) => wire.send(topic, { to: m.h, ...x }), out: keys.down, in: keys.up, gap: 90 });
  return { id: m.h, link, hello: () => wire.send(topic, reply) };
}

/** Lado del navegador: saluda y espera a la computadora. Devuelve el canal, o null si no contesta. */
export async function greet(wire, { topic, auth }, ms = 9000) {
  const me = await pairOfKeys();
  const id = b64(me.pub);
  let link, done;
  const found = new Promise((r) => { done = r; });
  const early = [];
  const ready = await wire.join(topic, async (m) => {
    if (m.to !== id) return;
    if (typeof m.n === 'number') { if (link) link.receive(m); else early.push(m); return; }
    if (link || typeof m.h !== 'string') return;
    const s = unb64(m.h);
    if (!await check(auth, m.m, DOWN, me.pub, s) || link) return;
    const keys = await sessionKeys(me.priv, s, auth, me.pub, s);
    link ??= new Link({ send: (x) => wire.send(topic, { from: id, ...x }), out: keys.up, in: keys.down, gap: 35 });
    done(link);
    for (const x of early) link.receive(x);
  }, () => { link?.close(); done(null); });
  if (!ready) { wire.leave(topic); return null; }
  const hello = { h: id, m: await sign(auth, UP, me.pub) };
  wire.send(topic, hello);
  const again = setInterval(() => wire.send(topic, hello), 3000);
  const timer = setTimeout(() => done(null), ms);
  const got = await found;
  clearInterval(again); clearTimeout(timer);
  if (!got) wire.leave(topic);
  return got;
}

/* ---------- Navegador ---------- */
/** Cambia el código por un secreto propio de este dispositivo. */
export async function pair(code, name, onwait, options) {
  const wire = new Wire(options);
  wire.start();
  try {
    const link = await greet(wire, await fromCode(code), options?.patience);
    if (!link) throw new Error('El código no es correcto o venció. En tu computadora, apretá Enter para ver otro.');
    onwait();
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Nadie aceptó la conexión en la computadora.')), 120_000);
      link.onclose = () => reject(new Error('Se cortó la conexión. Pedí otro código.'));
      link.onmessage = ([t, secret, pcName]) => {
        clearTimeout(timer);
        if (t === 'yes') resolve({ secret, name: pcName });
        else reject(new Error('La computadora rechazó la conexión.'));
      };
      link.push('pair', name);
    });
  } finally { wire.stop(); }
}

/** Conexión con la computadora: pedidos y terminales por el canal cifrado. Se rearma sola. */
export class RemotePc {
  #secret; #wire; #link; #opening; #id = 0; #asks = new Map(); #socks = new Map(); #beat; #keys; #last = 0; #patience;
  constructor(secret, options) { this.#patience = options?.patience; this.#secret = secret; this.#wire = new Wire(options); }

  #ensure() {
    if (this.#link && !this.#link.closed) return Promise.resolve(this.#link);
    return this.#opening ??= this.#connect().finally(() => { this.#opening = null; });
  }
  async #connect() {
    await sleep(Math.max(0, this.#last + 2500 - Date.now()));   // sin apurarse si la computadora está apagada
    this.#last = Date.now();
    this.#wire.start();
    this.#keys ??= await fromSecret(this.#secret);
    const link = await greet(this.#wire, this.#keys, this.#patience);
    if (!link) throw new Error('sin respuesta');
    this.#link = link;
    this.#last = 0;
    link.onmessage = ([t, id, a, b]) => {
      if (t === 'r') { this.#asks.get(id)?.ok({ status: a, data: b }); this.#asks.delete(id); }
      if (t === 'w') this.#socks.get(id)?.onmessage?.({ data: a });
      if (t === 'x') this.#drop(id);
      if (t === 'b') link.close();   // la computadora avisa que cierra
    };
    link.onclose = () => {
      clearInterval(this.#beat);
      this.#wire.leave(this.#keys.topic);
      for (const a of this.#asks.values()) a.no(new Error('sin conexión'));
      this.#asks.clear();
      for (const id of [...this.#socks.keys()]) this.#drop(id);
    };
    this.#beat = setInterval(() => {
      if (Date.now() - link.seen > 45_000) link.close(); else link.push('p');
    }, 20_000);
    return link;
  }
  #drop(id) {
    const s = this.#socks.get(id);
    if (!s) return;
    this.#socks.delete(id);
    s.readyState = 3;
    s.onclose?.();
  }

  async request(method, url, body, ms = 60_000) {
    const link = await this.#ensure();
    const id = ++this.#id;
    return new Promise((ok, no) => {
      const timer = setTimeout(() => { this.#asks.delete(id); no(new Error('tardó demasiado')); }, ms);
      const end = (f) => (v) => { clearTimeout(timer); f(v); };
      this.#asks.set(id, { ok: end(ok), no: end(no) });
      link.push('q', id, method, url, body);
    });
  }
  /** Se usa igual que un WebSocket. */
  terminal(term) {
    const id = ++this.#id;
    const s = { readyState: 0, send: (d) => this.#link.push('w', id, d), close: () => { if (s.readyState === 1) this.#link.push('x', id); s.readyState = 3; this.#socks.delete(id); } };
    this.#socks.set(id, s);
    this.#ensure().then((link) => { if (s.readyState === 0) { s.readyState = 1; link.push('o', id, term); } }, () => this.#drop(id));
    return s;
  }
  /** Corta mientras nadie mira, para no gastar mensajes. El próximo pedido vuelve a conectar. */
  pause() {
    if (!this.#link || this.#link.closed) { this.#wire.stop(); return; }
    this.#link.push('b');
    const link = this.#link;
    setTimeout(() => { link.close(); if (this.#link === link && !this.#opening) this.#wire.stop(); }, 300);
  }
}
