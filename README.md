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

Por detrás usa el comando oficial `claude auth`. Tu contraseña la escribís sólo en claude.ai y las credenciales las guarda Claude Code: eterClod le pasa el código y no lo guarda. Usa la cuenta de esta computadora, así que todos los que tengan la clave de eterClod trabajan con ella.

## Entrar desde el celular u otra PC

Entrás en **https://eterclod.vercel.app**. Esa página es sólo la interfaz: se conecta directo con tu computadora, donde están tus archivos y Claude Code. Por Vercel no pasan ni tus archivos ni la clave.

Para que la página llegue a tu computadora hace falta un túnel con HTTPS. El recomendado es [Tailscale](https://tailscale.com), porque sólo entran tus dispositivos:

1. Instalá Tailscale en la computadora y en el celular, con la misma cuenta.
2. En la computadora:

```bash
tailscale serve --bg 7777
```

3. Iniciá eterClod con la dirección `https://...ts.net` que te muestra:

```bash
node server.mjs /ruta/a/tus/proyectos --url https://tu-pc.tu-red.ts.net
```

4. Escaneá el QR. Se abre eterclod.vercel.app ya conectada, y la próxima vez entrás directo.

Si el navegador pide permiso para acceder a la red local, aceptalo: es la conexión con tu computadora.

Para entrar desde un dispositivo sin Tailscale podés usar `tailscale funnel --bg 7777` en vez de `serve`. Así la dirección de tu computadora queda abierta a internet y sólo la protege la clave.

### Instalarla como app

En eterclod.vercel.app, en Launchpad tocá **Instalar app**. En Android y en Chrome o Edge de escritorio aparece el cartel de instalación. En iPhone, eterClod te muestra los pasos: copiar el enlace, **Compartir → Agregar a inicio** y pegarlo una vez.

Se abre a pantalla completa, con su ícono. Si la computadora está apagada, la app abre igual y espera a que vuelva. En el dispositivo se guarda sólo la interfaz, nunca tus archivos.

La computadora tiene que estar prendida y sin suspenderse.

## Seguridad

Quien tenga la clave controla tu computadora con tu usuario: la terminal no está limitada a la carpeta abierta.

- No compartas el enlace ni el QR. Para revocar todos los accesos, reinicialo con `--new-key`.
- Evitá túneles públicos y `--host 0.0.0.0`: sin HTTPS la clave viaja sin cifrar.
- La clave está en `~/.eterclod/key`.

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

`server.mjs` arranque, `app.mjs` HTTP, sesión y WebSocket, `files.mjs` archivos, `terminals.mjs` terminales, `account.mjs` cuenta de Claude, `public/` la web. Tests: `npm test`.
