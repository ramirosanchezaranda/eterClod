import { spawn } from 'node:child_process';
import { HttpError } from './files.mjs';
import { agents } from './terminals.mjs';

// El ingreso lo hace el comando oficial (`claude auth`), que también guarda las credenciales.
// eterClod sólo muestra su enlace y le pasa el código; no lo guarda ni lo registra.
const LOGIN_LIMIT = 10 * 60_000;
// En Windows `claude` es un .cmd y necesita el shell. Los argumentos son siempre fijos.
const run = (args) => (process.platform === 'win32'
  ? spawn(['claude', 'auth', ...args].join(' '), { shell: true, stdio: 'pipe', windowsHide: true })
  : spawn('claude', ['auth', ...args], { stdio: 'pipe' }));
const str = (v) => (typeof v === 'string' && v ? v.slice(0, 200) : null);

function collect(args, ms = 15_000) {
  return new Promise((resolve, reject) => {
    const p = run(args);
    let out = '';
    const timer = setTimeout(() => p.kill(), ms);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.resume();
    p.stdin.end();
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ out, code }); });
  });
}

export function findLoginUrl(text) {
  for (const [raw] of text.matchAll(/https:\/\/[^\s\x1b\x07"'<>]+/g)) {
    try {
      const u = new URL(raw);
      if (/(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/.test(u.hostname) && /oauth|authorize|login/.test(u.pathname)) return u.href;
    } catch {}
  }
  return null;
}

export class Account {
  #login = null;

  async status() {
    if (!agents().some((a) => a.id === 'claude')) return { installed: false, loggedIn: false };
    const { out } = await collect(['status', '--json']);
    let s;
    try { s = JSON.parse(out); } catch { throw new HttpError(502, 'Claude Code no respondió. Actualizalo con “claude update” y probá otra vez.'); }
    return {
      installed: true, loggedIn: s.loggedIn === true, pending: Boolean(this.#login),
      email: str(s.email), org: str(s.orgName), plan: str(s.subscriptionType), method: str(s.authMethod),
    };
  }

  /** Arranca el ingreso y devuelve el enlace de Anthropic. */
  async start(kind) {
    this.cancel();
    const p = run(['login', kind === 'console' ? '--console' : '--claudeai']);
    const job = { p, out: '', closed: null };
    this.#login = job;
    job.done = new Promise((resolve) => {
      p.on('error', () => resolve(-1));
      p.on('close', (code) => resolve(code ?? -1));
    }).then((code) => {
      job.closed = code;
      clearTimeout(job.timer);
      if (this.#login === job) this.#login = null;
      job.poke?.();
      return code;
    });
    job.timer = setTimeout(() => p.kill(), LOGIN_LIMIT);
    p.stdin.on('error', () => {});
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { job.out = (job.out + d).slice(-20_000); job.poke?.(); });
    const url = await this.#until(job, () => findLoginUrl(job.out), 20_000);
    if (!url) {
      p.kill();
      throw new HttpError(502, 'Claude Code no dio el enlace para entrar. Probá con “claude auth login” en la terminal.');
    }
    return { url };
  }

  async code(value) {
    const job = this.#login;
    if (!job) throw new HttpError(409, 'El ingreso venció. Empezá de nuevo.');
    const code = typeof value === 'string' ? value.trim() : '';
    if (!/^[\x21-\x7e]{4,2000}$/.test(code)) throw new HttpError(400, 'Pegá el código completo, sin espacios.');
    job.out = '';
    job.p.stdin.write(code + '\n');
    // Termina bien, termina mal o vuelve a pedir el código.
    await this.#until(job, () => job.closed !== null || /full code|not the code|invalid|failed|error|only works/i.test(job.out), 40_000);
    if (job.closed === 0) return { ok: true };
    if (job.closed === null) throw new HttpError(400, 'Ese código no sirve. Copialo entero, con el # del medio.');
    throw new HttpError(400, 'Anthropic no aceptó el código. Empezá de nuevo para pedir otro.');
  }

  async logout() {
    this.cancel();
    const { code } = await collect(['logout']);
    if (code !== 0) throw new HttpError(502, 'Claude Code no pudo cerrar la sesión.');
  }

  cancel() { this.#login?.p.kill(); this.#login = null; }

  #until(job, test, ms) {
    return new Promise((resolve) => {
      const end = (v) => { clearTimeout(timer); job.poke = null; resolve(v); };
      const check = () => { const v = test(); if (v) end(v); else if (job.closed !== null) end(null); };
      const timer = setTimeout(() => end(null), ms);
      job.poke = check;
      check();
    });
  }
}
