// «Preparar proyecto»: convierte tus respuestas en archivos. No usa IA: lo que no contestás no aparece.
// Un .md es un pedido que el agente puede pasar por alto; lo que no admite excepciones va en settings.json.

const lines = (s) => String(s ?? '').split('\n').map((x) => x.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const list = (title, items) => items.length ? `## ${title}\n\n${items.map((x) => '- ' + x).join('\n')}\n` : '';
const code = (s) => '`' + one(s).replaceAll('`', '') + '`';

/** Los comandos que ya están en package.json, para no escribirlos. */
export function detect(pkg, names = []) {
  let scripts = {}, deps = {};
  try { const p = JSON.parse(pkg); scripts = p.scripts ?? {}; deps = { ...p.dependencies, ...p.devDependencies }; } catch { return {}; }
  const pm = names.includes('pnpm-lock.yaml') ? 'pnpm' : names.includes('yarn.lock') ? 'yarn' : names.some((n) => /^bun\.lockb?$/.test(n)) ? 'bun' : 'npm';
  const run = (...keys) => { const k = keys.find((x) => scripts[x] && !/no test specified/.test(scripts[x])); return k ? `${pm} run ${k}` : ''; };
  return { install: pm + ' install', dev: run('dev', 'start'), test: run('test'), build: run('build'), check: run('typecheck', 'check', 'lint') || (deps.typescript ? 'npx tsc --noEmit' : '') };
}

function instructions(a) {
  const done = [
    a.test && a.doneTest && `${code(a.test)} termina sin errores.`,
    a.build && a.doneBuild && `${code(a.build)} termina sin errores.`,
    a.check && a.doneCheck && `${code(a.check)} termina sin errores.`,
    a.donePhone && 'Lo miraste en un navegador, en tamaño de celular y de escritorio.',
  ].filter(Boolean);
  if (done.length) done.push('Mostrame qué comando corriste y qué contestó. “Ya está” no alcanza.');
  const limits = [
    ...(a.paths ?? []).map((p) => `No toques ${code(p)}.`),
    a.noMain && 'No subas cambios a `main`: usá una rama y una pull request.',
    ...lines(a.forbid),
  ].filter(Boolean);
  const ask = [
    a.askPush && 'Antes de subir cambios a GitHub.', a.askInstall && 'Antes de agregar una dependencia.',
    a.askDelete && 'Antes de borrar archivos que ya existían.', ...lines(a.askText),
  ].filter(Boolean);
  return [
    `# ${one(a.name) || 'Proyecto'}\n`,
    one(a.about) && one(a.about) + '\n',
    list('Comandos', [['Instalar', a.install], ['Abrir en desarrollo', a.dev], ['Tests', a.test], ['Compilar', a.build], ['Revisar tipos o estilo', a.check]].filter(([, c]) => one(c)).map(([n, c]) => `${n}: ${code(c)}`)),
    list('Límites', limits),
    list('Preguntame antes', ask),
    list('Una tarea está terminada cuando', done),
    list('Decisiones y preferencias', lines(a.prefs)),
    list('Errores que ya pasaron', lines(a.lessons)),
  ].filter(Boolean).join('\n');
}

const unique = (x) => [...new Set(x)];
/** Reglas para settings.json. En Windows Claude Code también puede usar PowerShell. */
function permissions(a) {
  const sh = (...c) => c.flatMap((x) => a.win ? [`Bash(${x})`, `PowerShell(${x})`] : [`Bash(${x})`]);
  const deny = [
    ...(a.noEnv ? ['.env', '.env.local', '.env.production', '.env.*.local'].map((f) => `Read(${f})`) : []),
    ...(a.paths ?? []).flatMap((p) => { const x = './' + p.replace(/^\.?\/+/, '').replace(/\/+$/, '') + (/\/$/.test(p) ? '/**' : ''); return [`Edit(${x})`]; }),
    ...(a.noMain ? sh('git push * main', 'git push *:main', 'git push * master', 'git push *:master') : []),
    ...(a.noForce ? sh('git push --force*', 'git push * --force*', 'git push -f *', 'git reset --hard*', 'git clean *') : []),
  ];
  const ask = [
    ...(a.askPush ? sh('git push *') : []),
    ...(a.askInstall ? sh('npm install *', 'npm i *', 'pnpm add *', 'yarn add *', 'bun add *', 'pip install *') : []),
    ...(a.askDelete ? [...sh('rm *'), ...(a.win ? ['PowerShell(Remove-Item *)'] : [])] : []),
  ];
  return { deny: unique(deny), ask: unique(ask) };
}

export const HOOK = '.claude/hooks/al-terminar.mjs';
const script = (commands) => `// Corre cada vez que Claude quiere terminar. Si algo falla, le muestra el error y lo hace seguir.
import { spawnSync } from 'node:child_process';

for (const command of ${JSON.stringify(commands)}) {
  const r = spawnSync(command, { shell: true, encoding: 'utf8', cwd: process.env.CLAUDE_PROJECT_DIR || process.cwd(), maxBuffer: 32 * 1024 * 1024 });
  if (r.status === 0) continue;
  const out = [r.stdout, r.stderr, r.error?.message].filter(Boolean).join('\\n').trim().split('\\n').slice(-60).join('\\n');
  console.error('Todavía no está terminado: falló ' + command + '\\n\\n' + out);
  process.exit(2);
}
`;
const ourHook = { type: 'command', command: 'node', args: ['${CLAUDE_PROJECT_DIR}/' + HOOK], timeout: 600 };

/** Suma a lo que ya había en settings.json, sin sacar nada. Devuelve null si el archivo está roto. */
export function mergeSettings(old, a) {
  let s = {};
  if (old?.trim()) { try { s = JSON.parse(old); } catch { return null; } if (!s || typeof s !== 'object' || Array.isArray(s)) return null; }
  const { deny, ask } = permissions(a), p = { ...s.permissions };
  if (ask.length) p.ask = unique([...(p.ask ?? []), ...ask]);
  if (deny.length) p.deny = unique([...(p.deny ?? []), ...deny]);
  if (Object.keys(p).length) s = { ...s, permissions: p };
  if (enforced(a).length && !JSON.stringify(s.hooks?.Stop ?? '').includes(HOOK)) s = { ...s, hooks: { ...s.hooks, Stop: [...(s.hooks?.Stop ?? []), { hooks: [ourHook] }] } };
  return s;
}
const enforced = (a) => a.enforce ? [a.doneCheck && one(a.check), a.doneTest && one(a.test), a.doneBuild && one(a.build)].filter(Boolean) : [];

function spec(a) {
  return [
    `# ${one(a.task)}\n`,
    list('Qué tiene que hacer', lines(a.taskWhat)), list('Qué queda afuera', lines(a.taskOut)),
    list('Casos borde', lines(a.taskEdge)), list('Cómo se comprueba', lines(a.taskCheck)),
  ].filter(Boolean).join('\n');
}

/** Devuelve los archivos: { path, text, why, note }. `old` trae lo que ya existe, por ruta. */
export function build(a, old = {}) {
  a = { ...a, paths: lines(a.paths) };
  const out = [], text = instructions(a);
  if (a.agents) {
    out.push({ path: 'AGENTS.md', text, why: 'Lo leen Codex, OpenCode y otros agentes.' });
    out.push({ path: 'CLAUDE.md', text: '@AGENTS.md\n', why: 'Le dice a Claude que lea AGENTS.md, así no lo mantenés dos veces.' });
  } else out.push({ path: 'CLAUDE.md', text, why: 'Lo que el código no dice. Claude lo lee al empezar cada sesión.' });
  const settings = mergeSettings(old['.claude/settings.json'], a);
  if (!settings) out.push({ path: '.claude/settings.json', broken: true, why: 'El que ya tenés tiene un error de formato. Corregilo antes de sumar reglas.' });
  else if (Object.keys(settings).length) out.push({ path: '.claude/settings.json', text: JSON.stringify(settings, null, 2) + '\n', merged: Boolean(old['.claude/settings.json']), why: 'Los límites de verdad: Claude Code los aplica siempre.' });
  const run = enforced(a);
  if (run.length && settings) out.push({ path: HOOK, text: script(run), why: 'No deja terminar a Claude si esto falla. Corre después de cada respuesta.' });
  if (one(a.task)) out.push({ path: 'SPEC.md', text: spec(a), why: 'La primera tarea, para empezarla en una sesión nueva.' });
  return out;
}

/* ---------- Formas de trabajo ---------- */
export const MODES = ['carpeta', 'coordinador'];
export const SKILL = '.claude/skills/coordinar/SKILL.md';
/** Con qué arranca Claude. Se escribe entre comillas simples en la terminal: sin comillas ni tildes. */
export const STARTS = {
  coordinador: `Lee ${SKILL} y seguilo en esta charla. Presentate en una frase y preguntame en que trabajamos.`,
  entrevista: 'Quiero armar el CLAUDE.md de este proyecto. Mira primero los archivos, sin abrir los .env. Despues haceme preguntas, de a una: que es y para quien, cual es mi proceso, donde va cada cosa, que reglas hay que respetar y como se comprueba que algo esta terminado. No preguntes lo que ya se ve en los archivos. Escribilo corto, en menos de 200 lineas; lo largo va en su propio archivo y CLAUDE.md dice cuando leerlo. Mostramelo antes de guardar.',
};

/** Archivos del Coordinador: un Claude reparte y otros trabajan, cada uno en su copia del repositorio. */
export function buildCoordinator(a, old = {}) {
  const max = Math.min(4, Math.max(1, Number(a.threads) || 2));
  const checks = [a.check, a.test].map(one).filter(Boolean);
  const out = [
    { path: SKILL, why: 'Lo que hace el coordinador: dividir, repartir, revisar y juntar.', text: `---
name: coordinar
description: Divide un trabajo en hilos, los reparte y junta los resultados.
disable-model-invocation: true
---

# Coordinador

Repartís el trabajo. No editás el código vos: lo hacen los hilos.

## 1. Dividir

- Dividí sólo si las partes se pueden hacer sin esperarse y no tocan los mismos archivos. Si no, usá un solo hilo y decilo.
- Mostrame una lista corta: nombre del hilo, qué entrega, qué archivos toca y cómo se comprueba.
- **Esperá mi confirmación** antes de abrir los hilos.

## 2. Repartir

- Abrí cada hilo con el agente \`hilo\`. Como mucho ${max} a la vez: gastan del mismo plan.
- El hilo no ve esta charla. Dale el objetivo, los archivos, los límites y la comprobación.
- Los hilos parten del último commit. Si hay cambios sin commitear que necesitan, avisame antes.

## 3. Revisar

Cuando un hilo termina, mirá sus cambios y la salida de sus comprobaciones. Contame en tres líneas qué hizo, en qué rama quedó y qué riesgo ves. Si le falta algo, devolvéselo.

## 4. Juntar

- Preguntame antes de juntar cada rama. De a una.
- Después de cada una${checks.length ? ` corré ${checks.map(code).join(' y ')}` : ' corré las comprobaciones del proyecto'}. Si falla, frená y avisame.
- No subas nada a GitHub ni borres ramas sin que te lo pida.
` },
    { path: '.claude/agents/hilo.md', why: 'Cada hilo. Trabaja en una copia aparte, así no se pisan.', text: `---
name: hilo
description: Hace una parte acotada del trabajo en su propia copia del repositorio. Lo usa el coordinador.
isolation: worktree
---

Hacés una sola parte del trabajo, en una copia separada del proyecto.

- Hacé sólo lo que te pidieron. Si hace falta tocar otra cosa, anotalo en el informe.
${one(a.install) ? `- Tu copia no trae las dependencias. Si las necesitás, corré ${code(a.install)}.
` : ''}- Comprobá el resultado${checks.length ? ` con ${checks.map(code).join(' y ')}` : ''}. Si algo falla y no lo podés resolver, decilo.
- Commiteá en tu rama. No la juntes con otra ni la subas a GitHub.

Terminá con un informe corto: rama, archivos que cambiaste, qué comando corriste y qué contestó, y qué quedó sin hacer.
` },
  ];
  let s = {};
  const raw = old['.claude/settings.json'];
  try { if (raw?.trim()) s = JSON.parse(raw); if (!s || typeof s !== 'object' || Array.isArray(s)) throw 0; } catch { s = null; }
  if (!s) out.push({ path: '.claude/settings.json', broken: true, why: 'El que ya tenés tiene un error de formato. Corregilo antes de seguir.' });
  else out.push({ path: '.claude/settings.json', merged: Boolean(raw), why: 'Hace que los hilos partan de tu último commit, aunque no esté en GitHub.', text: JSON.stringify({ ...s, worktree: { baseRef: 'head', ...s.worktree } }, null, 2) + '\n' });
  const ignore = old['.gitignore'] ?? '', line = '.claude/worktrees/';
  out.push({ path: '.gitignore', merged: Boolean(ignore), why: 'Para que las copias de los hilos no aparezcan como archivos nuevos.', text: ignore.split(/\r?\n/).includes(line) ? ignore : (ignore ? ignore.replace(/\n?$/, '\n') : '') + line + '\n' });
  return out;
}

/** Revisión rápida de un CLAUDE.md. No encuentra contradicciones de sentido: para eso está /doctor prompt-audit. */
export function review(text) {
  const rows = text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, '')).split('\n'), found = [], seen = new Map();
  const add = (line, kind, message) => found.push({ line, kind, message, text: rows[line - 1]?.trim().slice(0, 140) ?? '' });
  const used = rows.filter((r) => r.trim()).length;
  if (used > 200) found.push({ line: 0, kind: 'sobra', message: `Tiene ${used} líneas. Lo recomendado es menos de 200: pasá lo que sirve para una sola parte a .claude/rules/ y los procedimientos a una skill.`, text: '' });
  if (used && !/`[^`]*(test|pytest|vitest|jest|cargo|go |npm|pnpm|yarn|bun|make|php|gradle|tsc)[^`]*`|^\s{4,}\S|^```/mi.test(text) && !/^@\S+/m.test(text)) found.push({ line: 0, kind: 'falta', message: 'No encontré comandos. El dato más útil es cómo correr los tests.', text: '' });
  let fence = false, tree = 0;
  rows.forEach((row, i) => {
    const n = i + 1, t = row.trim();
    if (/^```/.test(t)) { fence = !fence; tree = 0; return; }
    if (/[├└]──/.test(t)) { if (++tree === 4) add(n, 'sobra', 'Un árbol de carpetas envejece rápido, y Claude lo ve solo. Dejá sólo lo que engaña.'); return; }
    if (fence || !t || t.startsWith('#')) return;
    const key = t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (key.length > 12) { if (seen.has(key)) { add(n, 'sobra', `Repite la línea ${seen.get(key)}.`); return; } seen.set(key, n); }
    if (/\b(nunca|jam[aá]s|prohibido|never|must not|no\s+(?:leas|toques|edites|abras|borres|subas|modifiques|hagas))\b|do not|don't/i.test(t) && /\.env|secret|clave|credencial|migra|main|master|push|deploy|producci[oó]n|production|\brm\b/i.test(t)) add(n, 'regla', 'Si no admite excepciones, sumale un permiso deny en .claude/settings.json: acá es sólo un pedido.');
    else if (/\b(siempre|always|obligatorio)\b/i.test(t) && /\b(test|tests|lint|format\w*|prettier|tsc|typecheck|build|compil\w*)\b/i.test(t)) add(n, 'regla', 'Si tiene que pasar siempre, conviene un hook: Claude puede olvidarse de esta línea.');
    else if (/c[oó]digo limpio|buenas pr[aá]cticas|clean code|best practices|s[eé] cuidadoso|be careful|senior|experto|paso a paso|step by step/i.test(t)) add(n, 'sobra', 'Es demasiado general para cambiar algo. Escribí una regla que se pueda comprobar, o borrala.');
    else if (/\b(IMPORTANTE|IMPORTANT|CR[IÍ]TICO|CRITICAL|MUST|OBLIGATORIO)\b/.test(t)) add(n, 'regla', 'Las mayúsculas no la vuelven obligatoria. Si Claude la ignora, acortá el archivo o pasala a un hook.');
  });
  return found.sort((a, b) => a.line - b.line);
}

export const TEMPLATES = [
  { path: '.claude/rules/base-de-datos.md', name: 'Regla para una parte', text: `---
paths:
  - "supabase/**"
  - "src/db/**"
---

# Base de datos

- Cada cambio de tablas va en una migración nueva. No edites una que ya se aplicó.
- Toda tabla nueva lleva RLS y al menos una política.
` },
  { path: '.claude/skills/publicar/SKILL.md', name: 'Skill: pasos que repetís', text: `---
name: publicar
description: Publica una versión nueva del proyecto.
disable-model-invocation: true
---

1. Fijate que estés en una rama limpia. Si hay cambios sin guardar, frená y avisame.
2. Corré los tests y la compilación. Si algo falla, no sigas.
3. Mostrame qué cambió desde la última versión, en lenguaje simple.
4. Esperá mi confirmación antes de subir.
` },
  { path: 'CLAUDE.local.md', name: 'Tus gustos, fuera de git', text: `# Sólo para mí

- Explicame en español rioplatense, corto.
- Antes de un cambio grande, contame las opciones en tres líneas.
` },
  { path: 'NOTES.md', name: 'Notas entre sesiones', text: `# Notas

## Hecho

## Falta

## Cuidado con
` },
];
