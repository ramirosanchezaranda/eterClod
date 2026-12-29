import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import { HttpError } from './files.mjs';

const TEXT = {
  permiso: (project) => ({ title: 'Claude te necesita', body: `Espera tu respuesta en ${project}.` }),
  listo: (project) => ({ title: 'Claude terminó', body: `Ya podés revisar ${project}.` }),
  prueba: () => ({ title: 'Los avisos funcionan', body: 'Te va a llegar uno así cuando Claude termine o te necesite.' }),
};
// Un dispositivo que preguntó hace poco está mirando la pantalla: no hace falta avisarle.
const LOOKING = 14_000;
const read = (file, or) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return or; } };

/** Avisos al celular (Web Push). La computadora los manda directo al servicio del navegador, cifrados. */
export class Notices {
  #dir; #project; #keys; #subs; #seen = new Map(); #send;

  constructor({ dir, project, send = webpush.sendNotification }) {
    this.#dir = dir; this.#project = project; this.#send = send;
    this.#keys = read(path.join(dir, 'push-keys.json'), null);
    if (!this.#keys?.privateKey) { this.#keys = webpush.generateVAPIDKeys(); this.#save('push-keys.json', this.#keys); }
    this.#subs = read(path.join(dir, 'push.json'), []);
  }
  get publicKey() { return this.#keys.publicKey; }
  get count() { return this.#subs.length; }

  #save(name, data) {
    fs.mkdirSync(this.#dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(this.#dir, name), JSON.stringify(data, null, 2), { mode: 0o600 });
  }

  add(sub, device = 'clave') {
    let url;
    try { url = new URL(sub?.endpoint); } catch {}
    if (url?.protocol !== 'https:' || typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string') throw new HttpError(400, 'Suscripción inválida');
    const id = crypto.createHash('sha256').update(sub.endpoint).digest('base64url').slice(0, 16);
    this.#subs = [...this.#subs.filter((s) => s.id !== id), { id, device, endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }].slice(-30);
    this.#save('push.json', this.#subs);
    return { id };
  }
  remove(id) { this.#keep((s) => s.id !== id); }
  /** Al sacar un dispositivo, también deja de recibir avisos. */
  removeDevice(device) { this.#keep((s) => s.device !== device); }
  #keep(test) {
    const left = this.#subs.filter(test);
    if (left.length === this.#subs.length) return;
    this.#subs = left;
    this.#save('push.json', left);
  }

  looking(id) { if (this.#subs.some((s) => s.id === id)) this.#seen.set(id, Date.now()); }

  async test(id) {
    const sub = this.#subs.find((s) => s.id === id);
    if (!sub) throw new HttpError(404, 'Este dispositivo no tiene avisos activados');
    if (!await this.#push(sub, { ...TEXT.prueba(), tag: 'prueba' })) throw new HttpError(502, 'El aviso no salió. Desactivá los avisos y activalos otra vez.');
  }
  /** No lleva código ni mensajes de Claude: sólo qué pasó y en qué carpeta. */
  async tell(kind, term) {
    const now = Date.now();
    await Promise.all(this.#subs.filter((s) => now - (this.#seen.get(s.id) ?? 0) > LOOKING)
      .map((s) => this.#push(s, { ...TEXT[kind](this.#project), tag: 'terminal-' + term, term })));
  }
  async #push(sub, data) {
    try {
      await this.#send({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(data), {
        TTL: 3600, urgency: 'high', timeout: 10_000,
        vapidDetails: { subject: 'https://eterclod.vercel.app', ...this.#keys },
      });
      return true;
    } catch (e) {
      // 404 y 410: el navegador ya dio de baja esa suscripción.
      if (e.statusCode === 404 || e.statusCode === 410) this.remove(sub.id);
      else console.error('No salió un aviso: ' + e.message);
      return false;
    }
  }
}

/** Configuración que se suma a Claude Code sólo en las terminales de eterClod. No toca tus archivos. */
export const hookSettings = (url) => {
  const hooks = [{ type: 'http', url, timeout: 5 }];
  return { hooks: { Stop: [{ hooks }], UserPromptSubmit: [{ hooks }], Notification: [{ matcher: 'permission_prompt|elicitation_dialog|agent_needs_input', hooks }] } };
};
export const kindOf = (event) => ({ Stop: 'listo', Notification: 'permiso', UserPromptSubmit: null })[event];
