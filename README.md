# eterClod

Un mini IDE web para tu computadora: carpetas, archivos, terminal y agentes (Claude Code, Codex, Gemini, OpenCode), desde el celular o desde otra PC.

## Usarlo

Necesitás Node 20 o más nuevo y, para usar Claude, [Claude Code](https://code.claude.com/docs) instalado en la misma computadora. En Linux también hace falta un compilador (`build-essential` y `python3`).

```bash
npm install
```

```bash
node server.mjs /ruta/a/tus/proyectos
```

Abrí el enlace que aparece en la ventana. En la terminal hay un botón por cada agente instalado.

## Tu cuenta de Claude

La primera vez, eterClod te pide conectar tu cuenta: tocá **Continuar con Claude**, entrá en claude.ai y pegá el código que te muestra. En la misma computadora puede conectarse solo. Después, tu cuenta aparece abajo a la izquierda y en Launchpad, **Cuenta**, para cambiarla o cerrar sesión.

Por detrás usa el comando oficial `claude auth`. Tu contraseña la escribís sólo en claude.ai y las credenciales las guarda Claude Code: eterClod le pasa el código y no lo guarda. Usa la cuenta de esta computadora, así que todos los dispositivos conectados a eterClod trabajan con ella.

## Entrar desde el celular u otra PC

1. Iniciá eterClod en tu computadora. La ventana muestra un código, por ejemplo `K7M4-92QX`.
2. En el celular o la otra PC, abrí **https://eterclod.vercel.app** y escribilo.
3. En la ventana de tu computadora, escribí `s` y apretá Enter para aceptar el dispositivo.

Ese dispositivo queda conectado y no vuelve a pedir código. Cada código sirve una vez y vence en 10 minutos; con Enter aparece otro. **Salir** le quita el acceso al dispositivo, y `--new-key` se lo quita a todos.

Los mensajes pasan por Supabase Realtime, cifrados de punta a punta: Supabase y Vercel no pueden leerlos. El plan gratis incluye 2 millones de mensajes por mes. Para gastar menos, la página se desconecta cuando no la estás mirando.

Supabase pausa los proyectos gratis con poca actividad. eterClod le hace una consulta cada 4 horas para evitarlo, pero si pasás días sin abrirlo puede pausarse: se reactiva desde el panel de Supabase.

Si hacés tu propia copia, creá un proyecto en Supabase, cambiá `RELAY` en `public/relay.js` y agregá la función `ping` de `supabase/ping.sql`.

### Con un túnel propio

Si preferís no pasar por Supabase, iniciá con `--local --url https://tu-pc.tu-red.ts.net` y escaneá el QR. Con [Tailscale](https://tailscale.com), la dirección la da `tailscale serve --bg 7777`.

### Instalarla como app

En eterclod.vercel.app, en Launchpad tocá **Instalar app**. En Android y en Chrome o Edge de escritorio aparece el cartel de instalación. En iPhone, eterClod te muestra los pasos: **Compartir → Agregar a inicio** y escribir un código nuevo una vez.

Se abre a pantalla completa, con su ícono. Si la computadora está apagada, la app abre igual y espera a que vuelva. En el dispositivo se guarda sólo la interfaz, nunca tus archivos.

La computadora tiene que estar prendida y sin suspenderse.

## Aprender a usarlo

- **Libro:** 8 capítulos cortos sobre cómo trabajar con agentes, con ejercicios y fuentes. Tiene buscador y se lee sin conexión, incluso antes de entrar.
- **Consejos:** aparecen según lo que estés haciendo. Se apagan en Ajustes.
- **Prompts:** 9 pedidos listos y los tuyos, que se guardan en la computadora.

El texto está en `public/libro.js`. Cada capítulo lista sus fuentes: al actualizarlo, revisalas y cambiá `CHECKED`.

## Preparar proyecto

Te hace unas preguntas y arma `CLAUDE.md` (o `AGENTS.md`), `.claude/settings.json`, un control para antes de terminar y `SPEC.md`. Ves y corregís todo antes de guardar. No usa IA: lo que no contestás queda afuera.

Lo que no admite excepciones va como permiso o hook, porque en un `.md` es sólo un pedido. Si ya tenés `settings.json`, suma reglas sin sacar las tuyas. También revisa tu `CLAUDE.md` y marca lo que sobra.

### Dos formas de trabajar

Se elige por proyecto y queda guardada en `~/.eterclod/modes.json`.

- **Carpeta:** un Claude y un `CLAUDE.md`, armado con el formulario o con una entrevista que te hace Claude.
- **Coordinador:** un Claude divide el trabajo y lo reparte en hilos. Usa subagentes de Claude Code con `isolation: worktree`, así cada uno trabaja en su copia y su rama. Necesita git y un commit. El primer Claude que abrís arranca como coordinador, y en **Cambios** ves qué hizo cada hilo. No son los Proyectos de claude.ai, que corren en la nube.

## Avisos, fotos y cambios

- **Avisos:** cada dispositivo los activa una vez. Llegan cuando Claude termina o espera tu respuesta, si no estás mirando. Los manda tu computadora, cifrados, al servicio de avisos del navegador (Google, Apple o Mozilla), y dicen sólo qué pasó y en qué carpeta. En iPhone hace falta instalar la app. Funcionan con Claude Code abierto desde su ícono: eterClod lo inicia con `--settings` y un archivo temporal, sin tocar tu configuración.
- **Fotos:** se achican y quedan en `.eterclod/fotos/`, dentro del proyecto y fuera de git. No se borran solas.
- **Cambios:** muestra qué cambió desde el último commit. Sólo lee.

## Seguridad

Un dispositivo conectado, o quien tenga la clave, controla tu computadora con tu usuario: la terminal no está limitada a la carpeta abierta.

- En **Ajustes, Dispositivos** ves quién puede entrar y lo sacás de a uno.
- Aceptá sólo dispositivos tuyos que estés conectando en ese momento.
- No compartas el enlace ni el QR. Para revocar todos los accesos, reinicialo con `--new-key`.
- Evitá túneles públicos y `--host 0.0.0.0`: sin HTTPS la clave viaja sin cifrar.
- La clave está en `~/.eterclod/key` y los dispositivos conectados en `~/.eterclod/devices.json`.

## Comportamiento

- Las terminales siguen corriendo si cerrás la página. Se cortan si cerrás eterClod.
- Si un agente cambia el archivo que mirás, se actualiza solo. Si tenías cambios sin guardar, te pregunta.
- Si abrís la misma terminal en dos pantallas, el tamaño lo define la última que la usó.
- El editor abre texto UTF-8 de hasta 2 MB. Las carpetas se borran desde la terminal.

## Diseño

El inicio es un Launchpad: tus agentes, las acciones y los archivos del proyecto, con un buscador que recorre todas las carpetas. El Dock abre cada cosa o la trae al frente; el punto debajo indica que está abierta y se enciende en ámbar mientras escribe. Escape vuelve del Launchpad al trabajo. En las ventanas, rojo cierra, amarillo oculta y verde agranda.

En **Ajustes** elegís paisaje, tema, acento, contraste, material (vidrio, esmerilado o sólido) y tamaño del código. Se guarda en cada dispositivo. Los colores salen de dos tonos definidos al principio de `public/style.css`. Íconos de apps: `public/apps/`. Paisajes: `public/wall/`.

Glifos: Phosphor (MIT). Tipografías: Hanken Grotesk y Commit Mono (SIL OFL).

## Código

`server.mjs` arranque, `app.mjs` HTTP, sesión y WebSocket, `files.mjs` archivos, `terminals.mjs` terminales, `account.mjs` cuenta de Claude, `notices.mjs` avisos, `photos.mjs` fotos, `changes.mjs` cambios de git, `remote.mjs` y `public/relay.js` conexión con código, `public/` la web (`extras.js` pantallas nuevas, `libro.js` contenido, `project.js` Preparar proyecto). Tests: `npm test`.
