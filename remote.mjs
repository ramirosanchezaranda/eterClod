import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import WebSocket from 'ws';
import { RELAY, Wire, answer, b64, fromCode, fromSecret, newCode, random } from './public/relay.js';

const CODE_LIFE = 10 * 60_000;
const SILENCE = 70_000;
const MAX_SESSIONS = 6;
// Lo que escribe el otro lado va a tu terminal: sin caracteres de control.
const clean = (s) => String(s ?? '').replace(/[^\p{L}\p{N} .,()-]/gu, '').trim().slice(0, 40) || 'Dispositivo sin nombre';

// Nombre público de un dispositivo: sale de su secreto, pero no permite reconstruirlo.
const idOf = (d) => crypto.createHash('sha256').update('id:' + d.secret).digest('base64url').slice(0, 16);

/** Lado de la computadora: da códigos, recuerda dispositivos y atiende sus pedidos. */
export class Remote {
  #app; #file; #approve; #log; #wire; #devices = []; #live = new Map(); #pairing; #sweep; #awake; #options;

  constructor({ app, file, approve, log = () => {}, relay }) {
    this.#app = app; this.#file = file; this.#approve = approve; this.#log = log;
    this.#options = { ...RELAY, ...relay };
    this.#wire = new Wire({ Socket: WebSocket, ...relay });
    try { this.#devices = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    app.devices = {
      list: (me) => this.#devices.map((d) => ({ id: idOf(d), name: d.name, since: d.since, me: idOf(d) === me, online: [...this.#live.values()].some((s) => s.device === d) })),
      remove: (id) => { const d = this.#devices.find((x) => idOf(x) === id); if (d) this.#forget(d); return Boolean(d); },
    };
  }
  get devices() { return this.#devices.map(({ name, since }) => ({ name, since })); }

  async start() {
    this.#wire.start();
    this.#sweep = setInterval(() => {
      for (const s of this.#live.values()) if (Date.now() - s.link.seen > SILENCE) s.link.close();
    }, 10_000);
    // Supabase pausa los proyectos gratis sin actividad.
    const ping = () => fetch(this.#options.url + '/rest/v1/rpc/ping', { method: 'POST', headers: { apikey: this.#options.key, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
    if (!this.#options.quiet) { ping(); this.#awake = setInterval(ping, 4 * 3600_000); }
    await Promise.all(this.#devices.map((d) => this.#listen(d)));
  }
  async stop() {
    clearInterval(this.#sweep); clearInterval(this.#awake);
    this.#endPairing();
    await this.#hangUp([...this.#live.values()]);
    this.#wire.stop();
  }
  /** Avisa antes de cortar, así el otro lado se entera enseguida. */
  async #hangUp(sessions) {
    if (!sessions.length) return;
    for (const s of sessions) s.link.push('b');
    await new Promise((r) => setTimeout(r, 200));
    for (const s of sessions) s.link.close();
  }

  #save() {
    fs.mkdirSync(path.dirname(this.#file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.#file, JSON.stringify(this.#devices, null, 2), { mode: 0o600 });
  }

  /** Genera un código de un solo uso. Devuelve null si no hay conexión. */
  async code() {
    this.#endPairing();
    const code = newCode();
    const { topic, auth } = await fromCode(code);
    const p = this.#pairing = { topic, used: false };
    p.timer = setTimeout(() => { if (this.#pairing === p) this.#endPairing(); }, CODE_LIFE);
    const ready = await this.#wire.join(topic, async (m) => {
      if (typeof m.n === 'number') { if (m.from === p.session?.id) p.session.link.receive(m); return; }
      if (p.session?.id === m.h) { p.session.hello(); return; }
      if (p.used) return;
      const s = await answer(this.#wire, topic, auth, m);
      if (!s || p.used) return;
      p.used = true;
      p.session = s;
      s.link.onmessage = ([t, name]) => { if (t === 'pair' && !p.asked) { p.asked = true; this.#admit(p, clean(name)); } };
      s.hello();
    });
    if (!ready) { if (this.#pairing === p) this.#endPairing(); return null; }
    return code;
  }
  #endPairing() {
    const p = this.#pairing;
    if (!p) return;
    this.#pairing = null;
    clearTimeout(p.timer);
    p.session?.link.close();
    this.#wire.leave(p.topic);
  }
  async #admit(p, name) {
    const { link } = p.session;
    if (!await this.#approve(name)) link.push('no');
    else if (!link.closed) {
      const d = { name, since: new Date().toISOString(), secret: b64(random(32)) };
      await this.#listen(d);
      this.#devices.push(d);
      this.#save();
      link.push('yes', d.secret, os.hostname());
      this.#log(`${name} quedó conectado.`);
    }
    setTimeout(() => { if (this.#pairing === p) this.#endPairing(); }, 3000);
  }

  async #listen(d) {
    const { topic, auth } = await fromSecret(d.secret);
    d = Object.defineProperty(d, 'topic', { value: topic, enumerable: false });
    await this.#wire.join(topic, async (m) => {
      if (typeof m.n === 'number') { this.#live.get(m.from)?.link.receive(m); return; }
      const known = this.#live.get(m.h);
      if (known) { known.hello(); return; }
      const s = await answer(this.#wire, topic, auth, m);
      if (!s || this.#live.has(s.id)) return;
      const mine = [...this.#live.values()].filter((x) => x.device === d);
      if (mine.length >= MAX_SESSIONS) mine[0].link.close();
      s.device = d;
      this.#live.set(s.id, s);
      this.#serve(s);
      s.hello();
    }, () => { for (const s of this.#live.values()) if (s.device === d) s.link.close(); });
  }

  #serve({ id, link, device }) {
    const socks = new Map();
    link.onclose = () => {
      this.#live.delete(id);
      for (const s of socks.values()) { s.readyState = 3; s.emit('close'); }
    };
    link.onmessage = async ([t, n, a, b, c]) => {
      if (t === 'p') link.push('p');
      if (t === 'b') link.close();
      if (t === 'q') {
        if (a === 'DELETE' && b === 'device') { link.push('r', n, 200, {}); this.#forget(device); return; }
        const { status, data } = await this.#app.handle(a, b, c, idOf(device));
        link.push('r', n, status, data);
      }
      if (t === 'o' && !socks.has(n) && socks.size < 40) {
        const s = new Pipe(link, n, () => socks.delete(n));
        socks.set(n, s);
        this.#app.attach(String(a), s);
      }
      if (t === 'w') socks.get(n)?.emit('message', a);
      if (t === 'x') { const s = socks.get(n); if (s) { socks.delete(n); s.readyState = 3; s.emit('close'); } }
    };
  }
  #forget(d) {
    this.#devices = this.#devices.filter((x) => x !== d);
    this.#save();
    this.#app.forgetDevice?.(idOf(d));
    this.#log(`${d.name} se desconectó y ya no tiene acceso.`);
    setTimeout(async () => {
      await this.#hangUp([...this.#live.values()].filter((s) => s.device === d));
      this.#wire.leave(d.topic);
    }, 200);
  }
}

/** Lo que Terminals espera de un WebSocket, sobre el canal cifrado. */
class Pipe extends EventEmitter {
  OPEN = 1; readyState = 1;
  #link; #id; #gone;
  constructor(link, id, gone) { super(); this.#link = link; this.#id = id; this.#gone = gone; }
  get bufferedAmount() { return this.#link.pending; }
  send(s) { if (this.readyState === 1) this.#link.push('w', this.#id, s); }
  close() { if (this.readyState !== 1) return; this.readyState = 3; this.#link.push('x', this.#id); this.#gone(); this.emit('close'); }
  terminate() { this.close(); }
}
