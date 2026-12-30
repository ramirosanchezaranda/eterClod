import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import pty from 'node-pty';

const require = createRequire(import.meta.url);
const { Terminal } = require('@xterm/headless');
const { SerializeAddon } = require('@xterm/addon-serialize');

const WIN = process.platform === 'win32';
const MAX_CLIENT_BACKLOG = 4 * 1024 * 1024;
const MAX_PARSE_BACKLOG = 1024 * 1024;

// node-pty 1.1 publica este binario sin permiso de ejecución y en Mac falla con "posix_spawnp failed".
if (process.platform === 'darwin') {
  const dir = path.dirname(require.resolve('node-pty/package.json'));
  try { fs.chmodSync(path.join(dir, 'prebuilds', `darwin-${process.arch}`, 'spawn-helper'), 0o755); } catch {}
}

const KNOWN_AGENTS = [
  { id: 'claude', name: 'Claude Code' },
  { id: 'codex', name: 'Codex' },
  { id: 'gemini', name: 'Gemini' },
  { id: 'opencode', name: 'OpenCode' },
];

function installed(cmd) {
  const exts = WIN ? ['.exe', '.cmd', '.ps1'] : [''];
  return (process.env.PATH || '').split(path.delimiter).filter(Boolean)
    .some((d) => exts.some((x) => fs.existsSync(path.join(d, cmd + x))));
}

export const agents = () => KNOWN_AGENTS.filter((a) => installed(a.id));

/** Las terminales viven en el servidor: cerrar el navegador no corta al agente. */
export class Terminals {
  #all = new Map();
  #next = 1;

  /** `command(agente, id)` arma lo que se escribe para abrirlo; `gone(id)` avisa que se cerró. */
  constructor(root, { command = (agent, _id, _start) => agent, gone = () => {} } = {}) { this.root = root; this.command = command; this.gone = gone; }

  list() { return [...this.#all.values()].map(({ id, name, agent, note }) => ({ id, name, agent, ...(note && { note }) })); }
  /** Deja anotado que el agente terminó o espera respuesta. Se borra cuando le escribís. */
  note(id, note) { const t = this.#all.get(id); if (t) t.note = note; return Boolean(t); }

  create(agentId, start) {
    const agent = agentId ? agents().find((a) => a.id === agentId) : null;
    if (agentId && !agent) return null;
    const shell = WIN ? 'powershell.exe' : process.env.SHELL || '/bin/bash';
    const size = { cols: 80, rows: 24 };
    const proc = pty.spawn(shell, process.platform === 'darwin' ? ['-l'] : [], {
      ...size, name: 'xterm-256color', cwd: this.root,
      env: { ...process.env, COLORTERM: 'truecolor', HOME: os.homedir() },
    });
    // Copia de la pantalla, para que quien se conecte después vea el estado actual.
    const screen = new Terminal({ ...size, scrollback: 2000, allowProposedApi: true });
    const serializer = new SerializeAddon();
    screen.loadAddon(serializer);

    const id = String(this.#next++);
    const t = { id, name: agent?.name ?? `Terminal ${id}`, agent: agent?.id ?? 'terminal', proc, screen, serializer, clients: new Set() };
    this.#all.set(id, t);

    // Las consultas de los programas (posición del cursor, etc.) las contesta sólo esta copia.
    screen.onData((d) => proc.write(d));
    let pending = 0;
    proc.onData((d) => {
      pending += d.length;
      if (pending > MAX_PARSE_BACKLOG) proc.pause();
      screen.write(d, () => {
        pending -= d.length;
        if (pending === 0) proc.resume();
        this.#broadcast(t, { t: 'out', d });
      });
    });
    proc.onExit(() => {
      this.#all.delete(id);
      this.gone(id);
      screen.write('', () => {
        this.#broadcast(t, { t: 'exit' });
        for (const ws of t.clients) ws.close(1000);
        screen.dispose();
      });
    });
    if (agent) {
      // Espera a que el shell muestre algo: si no, el comando se ve escrito dos veces.
      const launch = () => { clearTimeout(timer); first.dispose(); if (this.#all.get(id) === t) proc.write(this.command(agent.id, id, start) + '\r'); };
      const timer = setTimeout(launch, 3000);
      const first = proc.onData(() => { clearTimeout(timer); first.dispose(); setTimeout(launch, 50); });
    }
    return { id, name: t.name, agent: t.agent };
  }

  #broadcast(t, msg) {
    const s = JSON.stringify(msg);
    for (const ws of t.clients) {
      // Conexión muy lenta: la cortamos; al reconectar recibe la pantalla ya actualizada.
      if (ws.bufferedAmount > MAX_CLIENT_BACKLOG) ws.terminate();
      else ws.send(s);
    }
  }

  attach(id, ws) {
    const t = this.#all.get(id);
    if (!t) { ws.send('{"t":"exit"}'); ws.close(1000); return; }
    // Se encola detrás de lo ya recibido: ni se pierde ni se repite salida.
    t.screen.write('', () => {
      if (ws.readyState !== ws.OPEN) return;
      ws.send(JSON.stringify({ t: 'reset', d: t.serializer.serialize(), c: t.screen.cols, r: t.screen.rows }));
      t.clients.add(ws);
    });
    ws.on('close', () => t.clients.delete(ws));
    ws.on('message', (raw) => {
      if (this.#all.get(id) !== t) return;
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (m?.t === 'in' && typeof m.d === 'string') { t.note = null; t.proc.write(m.d); }
      if (m?.t === 'size' && [m.c, m.r].every((n) => Number.isInteger(n) && n > 1 && n < 1000)) {
        t.screen.resize(m.c, m.r);
        t.proc.resize(m.c, m.r);
      }
    });
  }

  close(id) {
    const t = this.#all.get(id);
    if (t) t.proc.kill();
    return Boolean(t);
  }

  closeAll() { for (const id of this.#all.keys()) this.close(id); }
}
