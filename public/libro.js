// El libro, los tips y los prompts de eterClod. Texto propio: explica con otras palabras y enlaza cada fuente.
// Al actualizar un capítulo, revisá sus fuentes y cambiá CHECKED.
export const CHECKED = { date: '29/12/2026', version: '2.1.358' };

const DOC = 'https://code.claude.com/docs/en/';
const S = {
  practicas: ['oficial', 'Buenas prácticas de Claude Code', DOC + 'best-practices'],
  modos: ['oficial', 'Modos de permiso', DOC + 'permission-modes'],
  permisos: ['oficial', 'Reglas de permisos', DOC + 'permissions'],
  memoria: ['oficial', 'CLAUDE.md, AGENTS.md y reglas', DOC + 'memory'],
  hooks: ['oficial', 'Hooks', DOC + 'hooks-guide'],
  skills: ['oficial', 'Skills', DOC + 'skills'],
  sandbox: ['oficial', 'Sandbox', DOC + 'sandboxing'],
  comandos: ['oficial', 'Lista de comandos', DOC + 'commands'],
  puntos: ['oficial', 'Puntos de restauración', DOC + 'checkpointing'],
  remoto: ['oficial', 'Remote Control', DOC + 'remote-control'],
  contexto: ['oficial', 'Ingeniería de contexto, de Anthropic (29/9/2025)', 'https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents'],
  aprender: ['estudio', 'Cómo afecta la IA a aprender a programar, de Anthropic (29/1/2026)', 'https://www.anthropic.com/research/AI-assistance-coding-skills'],
  eth: ['estudio', '¿Sirven los archivos AGENTS.md?, Gloaguen y otros (12/2/2026)', 'https://arxiv.org/abs/2602.11988'],
  metr: ['estudio', 'Productividad con IA en proyectos reales, de METR (10/7/2025)', 'https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/'],
  willison: ['opinión', 'Simon Willison: tests primero con agentes (23/2/2026)', 'https://simonwillison.net/guides/agentic-engineering-patterns/red-green-tdd/'],
  beck: ['opinión', 'Kent Beck: programar con IA sin soltar el código', 'https://newsletter.kentbeck.com/p/augmented-coding-beyond-the-vibes'],
  cherny: ['opinión', 'Boris Cherny, creador de Claude Code: cómo lo usa (2/1/2026)', 'https://threadreaderapp.com/thread/2007179832300581177'],
  bockeler: ['opinión', 'Birgitta Böckeler: tres herramientas para trabajar con specs', 'https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html'],
  proyectos: ['oficial', 'Proyectos de Claude Code (beta pública)', DOC + 'claude-projects'],
  copias: ['oficial', 'Copias separadas del repositorio (worktrees)', DOC + 'worktrees'],
  subagentes: ['oficial', 'Subagentes', DOC + 'sub-agents'],
  mendoza: ['opinión', 'Esteban Mendoza: carpeta o proyecto con hilos (videos, diciembre de 2026)', 'https://www.instagram.com/estebanmendoz4/'],
  academia: ['oficial', 'Cursos gratuitos de Anthropic', 'https://anthropic.skilljar.com/'],
};

export const BOOK = [
  { id: 'primer-dia', title: 'El primer día', goal: 'Entender qué hace un agente y pedirle bien lo primero.', sources: [S.practicas, S.modos, S.comandos, S.academia], text: `
## Qué es un agente

Es un modelo de IA que además puede usar herramientas: lee archivos, los edita y corre comandos. Trabaja en vueltas. Mira algo, hace un cambio, ve qué pasó y sigue. Termina cuando le parece que está listo, y ahí aparece casi todo lo que sale mal: **que le parezca no quiere decir que esté**.

Por eso este libro insiste con cuatro cosas:

- Contale lo que no puede ver en el código.
- Dale una forma de comprobar su trabajo.
- Poné en la configuración lo que nunca puede pasar.
- Empezá limpio cuando cambiás de tarea.

## Cómo pedir

Decí dónde mirar, qué pasa hoy y cómo se ve cuando esté bien.

- Flojo: «arreglá el login».
- Mejor: «si dejo la página abierta una hora, el login falla. Mirá \`src/auth\`. Escribí un test que lo reproduzca y después arreglalo».

Si querés la versión completa y no la mínima, decilo: pedí los casos vacíos, los errores y el teclado. Claude suele hacer lo más chico que cumple el pedido.

Frases como «pensá paso a paso» no le suben el esfuerzo. Para eso está \`/effort\`.

## Quién aprueba

Claude Code arranca en **modo automático**: otro modelo revisa cada acción y frena las peligrosas, sin preguntarte. No garantiza que todo sea seguro. Por ejemplo, puede leer tu \`.env\` y subir cambios a una rama de tu repo.

Con **⇧Tab** cambiás de modo:

- **Manual:** te pregunta antes de casi todo. Usalo en código que no conocés.
- **Acepta ediciones:** edita solo.
- **Plan:** investiga y propone, sin tocar nada.

Lo que no querés que haga nunca va como regla. Está en el capítulo «Armar el proyecto».

## Cursos para seguir

Anthropic tiene cursos gratuitos; piden crear una cuenta. Este orden te sirve si programás:

1. Claude Code 101
2. Claude Code in Action
3. Introduction to subagents
4. Introduction to agent skills
5. Introduction to Model Context Protocol
6. Building with the Claude API, si vas a hacer productos con IA

Este libro no copia su contenido: se apoya en la documentación pública.

## Probalo

Abrí Claude y escribí: «Sin editar nada, contame en diez líneas qué hace este proyecto». Después corré \`/context\` y mirá cuánto ocupó.

## Errores comunes

- Empezar por una función enorme.
- Aceptar un «ya está» sin ver ninguna prueba.
- Creer que el modo automático reemplaza tus reglas.
` },
  { id: 'explorar', title: 'Explorar un proyecto', goal: 'Entender código que no escribiste, sin romperlo.', sources: [S.practicas, S.aprender, S.metr], text: `
## Preguntá antes de cambiar

Claude lee un proyecto muy rápido. Aprovechalo para hacer las preguntas que le harías a un compañero:

- «¿Por dónde entra un pedido y dónde se guarda?»
- «¿Qué se rompe si cambio esta función?»
- «¿Qué parte de esto te parece rara?»

Pedile que diga en qué archivo y línea se basa. Después **abrí uno o dos**: es la forma más barata de detectar una respuesta inventada.

## Pedí que separe lo que sabe de lo que supone

Una frase alcanza: «si algo no lo podés confirmar en el código, decímelo».

## Aprender sin delegar todo

Anthropic probó qué pasa cuando alguien aprende una librería nueva con ayuda de IA. En la prueba de comprensión, quienes la usaron sacaron 50% en promedio y quienes programaron a mano, 67%. Tampoco terminaron mucho más rápido: la diferencia fue de unos dos minutos y no alcanza para sacar conclusiones.

Es un solo estudio y usó un chat, no un agente. Igual deja una regla útil para cuando estás aprendiendo:

1. Escribí vos el primer intento.
2. Pedile a Claude que lo revise y te explique por qué.
3. Contá con tus palabras cómo funciona. Si no podés, todavía no lo sabés.

En Prompts tenés **Modo aprendizaje**, que hace justamente eso.

## Sentirse rápido no es ser rápido

En un estudio de METR con 16 programadores expertos, la IA los hizo tardar 19% más, pero ellos creían haber ido 20% más rápido. Fue con herramientas de principios de 2025 y en proyectos que conocían de memoria, así que no vale para todos. Sirve para esto: si te importa saberlo, medí.

## Probalo

Elegí un archivo que no entiendas. Pedí que te lo explique, y después explicáselo vos y preguntale qué te faltó.

## Errores comunes

- Creerle el resumen sin abrir ningún archivo.
- Pedir un cambio cuando todavía estás tratando de entender.
` },
  { id: 'proyecto', title: 'Armar el proyecto', goal: 'Decidir qué escribir, dónde, y qué límites poner de verdad.', sources: [S.memoria, S.practicas, S.permisos, S.modos, S.hooks, S.skills, S.sandbox, S.eth], text: `
> La app **Preparar proyecto** arma estos archivos con tus respuestas. Este capítulo te explica por qué cada cosa va donde va.

## La pregunta que ordena todo

**¿Puede haber una excepción?**

- **Sí:** es una preferencia. Va escrita en un \`.md\`, y Claude decide cómo aplicarla.
- **No:** es una regla. Va en la configuración, y se cumple siempre.

Un límite escrito en \`CLAUDE.md\` es un pedido. Claude lo respeta casi siempre, y ese «casi» es el problema. Ponerlo en mayúsculas no lo cambia.

## Qué va en cada archivo

- \`CLAUDE.md\`: lo que el código no dice. Se lee al empezar cada sesión.
- \`AGENTS.md\`: lo mismo, para varios agentes. Si también tenés \`CLAUDE.md\`, Claude lee sólo ese, salvo que adentro diga \`@AGENTS.md\`.
- \`CLAUDE.local.md\`: tus gustos. Agregalo a \`.gitignore\`. Si está solo, sin \`CLAUDE.md\`, Claude deja de leer \`AGENTS.md\`.
- \`.claude/rules/\`: reglas para una parte del proyecto. Con \`paths\` se cargan sólo cuando Claude trabaja ahí.
- \`.claude/skills/\`: pasos que repetís, como publicar.
- \`SPEC.md\`: una función concreta.
- \`.claude/settings.json\`: permisos y hooks.

## CLAUDE.md: corto y comprobable

Antes de escribir una línea, preguntate si Claude la encontraría leyendo el código. Si la respuesta es sí, sacala.

**Sí va:**

- Cómo correr los tests, y cómo correr uno solo.
- Código que engaña: «\`src/viejo\` sigue en uso, pero no copies su estilo».
- Decisiones: «los precios se guardan en centavos».
- Lo que ya tuviste que corregir dos veces.

**No va:**

- «Escribí código limpio». No se puede comprobar.
- El árbol de carpetas. Lo ve solo, y envejece.
- Un procedimiento largo. Va en una skill.

Lo recomendado es menos de 200 líneas. Hay evidencia a favor de lo corto: en un estudio de febrero de 2026, los archivos de contexto tendieron a bajar la cantidad de tareas resueltas y subieron el costo más de 20%. Los autores aconsejan escribir sólo lo mínimo.

\`\`\`
# Tienda

## Comandos
- Tests: \`npm test\`
- Un solo test: \`npx vitest run ruta/al/archivo\`

## Decisiones
- Los precios se guardan en centavos.
- \`src/viejo\` sigue en uso, pero no copies su estilo.
\`\`\`

\`/init\` te da un borrador; tu trabajo es borrar. \`/doctor prompt-audit\` busca líneas viejas o que se contradicen.

## Permisos: lo que no puede hacer

Van en \`.claude/settings.json\`. Gana siempre \`deny\`, después \`ask\` y al final \`allow\`.

\`\`\`
{
  "permissions": {
    "ask": ["Bash(git push *)"],
    "deny": ["Read(.env)", "Edit(./supabase/migrations/**)"]
  }
}
\`\`\`

- \`deny\` vale en todos los modos, también en el automático.
- \`ask\` te pregunta aunque estés en modo automático.

**Hasta dónde llegan:** comparan el texto del comando. \`Bash(git push *)\` no frena \`git -C . push\`, y \`Read(.env)\` no frena un script que abra el archivo por su cuenta. Son una buena barrera contra descuidos, no contra un ataque. Lo que de verdad importa se protege en otro lado: la rama \`main\` en GitHub, y las claves de producción fuera de esta computadora.

El sandbox limita lo que hacen los comandos, pero no funciona en Windows, salvo con WSL2.

## Hooks: lo que tiene que pasar siempre

Un hook corre un comando tuyo en un momento fijo. El más útil es \`Stop\`: cuando Claude quiere terminar, corre los tests. Si fallan, le devuelve el error y lo hace seguir.

Tené en cuenta que corre después de **cada respuesta**, también de una pregunta. Si tus tests tardan mucho, poné ahí sólo la revisión de tipos.

## Skills: pasos que repetís

Claude ve el nombre y la descripción, y lee el resto cuando hace falta. Si la skill hace algo que no se deshace, como publicar, agregale \`disable-model-invocation: true\`: así arranca sólo cuando vos escribís su nombre.

## Probalo

Abrí **Preparar proyecto** y contestá sólo lo que sepas. Después pedile a Claude que abra \`.env\`: tiene que fallar.

## Errores comunes

- Escribir reglas en mayúsculas en vez de pasarlas a permisos.
- Llenar el archivo «por las dudas».
- Repetir lo mismo en \`CLAUDE.md\` y \`AGENTS.md\`.
` },
  { id: 'formas', title: 'Dos formas de trabajar', goal: 'Elegir entre hacer una cosa por vez o repartir el trabajo.', sources: [S.mendoza, S.proyectos, S.copias, S.subagentes, S.memoria], text: `
> Se eligen en **Preparar proyecto** y las podés cambiar cuando quieras.

## Cuál te conviene

**Carpeta** es la de siempre: un Claude, una tarea, y un \`CLAUDE.md\` que le cuenta cómo trabajás.

**Coordinador** suma un Claude que divide el pedido y lo reparte en hilos. Cada hilo hace su parte y le informa.

Preguntate dos cosas:

- ¿Las partes se pueden hacer sin esperarse?
- ¿Tocan archivos distintos?

Si las dos respuestas son sí, usá Coordinador. Si dudás, **usá Carpeta**: gasta menos y es más fácil de revisar.

## Carpeta, paso a paso

1. **Una carpeta por proyecto.** Abrí eterClod ahí, no en una carpeta con todo mezclado.
2. **Armá el \`CLAUDE.md\`.** Con el formulario, que no usa IA, o dejando que Claude te entreviste, que gasta de tu plan.
3. **Sacá lo largo.** Una guía de estilo va en su propio archivo. En \`CLAUDE.md\` dejá una línea que diga cuándo leerla. No la pongas con \`@\`: así se carga entera en cada sesión.
4. **Probalo.** En una charla nueva preguntá «¿qué es este proyecto y qué sabés de cómo trabajo?». Lo que conteste mal es lo que falta escribir.
5. **Convertí las correcciones en reglas.** Si lo corregís y va a volver a pasar, pedile que lo anote.

La entrevista arma las instrucciones. Los permisos que bloquean de verdad salen del formulario.

## Coordinador, paso a paso

1. Prepará primero la Carpeta: los hilos leen el mismo \`CLAUDE.md\`.
2. Hacé un commit. Los hilos parten de ahí y no ven lo que quedó sin guardar.
3. Abrí Claude y contale todo lo que hay que hacer.
4. Te muestra cómo lo dividiría. **Leelo**: es el momento más barato para corregir.
5. Cada hilo trabaja en su propia copia y en su propia rama. En **Cambios** mirás qué hizo cada uno.
6. El coordinador te pregunta antes de juntar cada rama.

## Un buen reparto

- **Bien:** el correo de confirmación, la página de preguntas y un error del buscador.
- **Mal:** «el botón», «la pantalla del botón» y «los tests del botón». Es una sola tarea.

## Lo que cuesta

Cada hilo gasta de tu plan. Con Pro, empezá con dos a la vez.

Cada copia arranca sin dependencias y sin \`.env\`. Las dependencias las instala el hilo. Si los tests necesitan una clave, usá una de prueba.

## Los Proyectos de Anthropic

La app de Claude tiene algo parecido y más completo: **Proyectos**, en claude.ai/code y en la app de escritorio. También hay una charla que coordina e hilos en paralelo, pero corren en la nube y trabajan con repositorios de GitHub. Está en beta y puede que tu cuenta todavía no lo tenga.

El Coordinador de eterClod no es ese producto. Trabaja en tu compu, con el Claude Code que ya usás.

## Probalo

Con el Coordinador, pedí dos arreglos chicos que no se crucen. Compará cuánto tardaste en revisar contra hacerlos de a uno.

## Errores comunes

- Dividir una tarea que era una sola.
- Abrir más hilos de los que podés revisar.
- Empezar con cambios sin commitear.
` },
  { id: 'planificar', title: 'Planificar un cambio grande', goal: 'Corregir la idea antes de corregir el código.', sources: [S.practicas, S.comandos, S.bockeler], text: `
## Cuándo vale la pena

Planificá si el cambio toca varias partes, si es difícil de deshacer o si todavía no sabés bien qué querés. Para un texto o un color, pedilo directo: revisar el plan te llevaría más que el cambio.

## Que te entreviste

Si la idea está verde, no la escribas entera. Pedile:

«Quiero sumar cupones de descuento, pero no lo pensé del todo. Haceme preguntas hasta que puedas escribir la spec, y guardala en \`SPEC.md\`».

Te va a preguntar por los casos que no viste: si se acumulan, si vencen, qué pasa con un reembolso.

## Qué tiene una buena spec

- **Qué tiene que hacer**, en frases que se puedan comprobar.
- **Qué queda afuera.** Es lo que más trabajo de más evita.
- **Casos borde.**
- **Cómo se comprueba.**

Una página alcanza. Birgitta Böckeler probó tres herramientas para trabajar con specs y encontró que cada una entiende algo distinto por ese nombre. No necesitás ninguna para empezar: con un archivo de texto alcanza.

## Construir en otra sesión

Cuando la spec esté lista, corré \`/clear\` y arrancá con «Construí lo que dice \`SPEC.md\`». Empieza sin las idas y vueltas de la charla.

## Leé el plan

Con \`/plan\` Claude investiga y propone antes de tocar nada. Mirá tres cosas: qué archivos va a cambiar, qué supuso sin preguntarte y cómo lo va a probar. Si algo no cierra, corregilo ahí.

## Probalo

Elegí una función chica que tengas pendiente y usá el prompt **Planificar una función**.

## Errores comunes

- Aprobar el plan sin leerlo.
- Una spec que describe el código en vez del resultado.
- No escribir qué queda afuera.
` },
  { id: 'verificar', title: 'Verificar el trabajo', goal: 'Que «está listo» signifique algo.', sources: [S.practicas, S.comandos, S.cherny, S.willison, S.beck], text: `
## Dale algo que diga sí o no

Un test, una compilación, una revisión de tipos o una captura de pantalla. Con eso Claude prueba, ve el error y lo corrige solo. Sin eso, el que encuentra los errores sos vos.

Es el consejo en el que más coinciden todos. Boris Cherny, que creó Claude Code, lo pone como el más importante de los suyos.

De menos a más estricto:

1. En el pedido: «corré los tests y seguí hasta que pasen».
2. Con \`/goal\`: Claude sigue hasta que se cumpla una condición.
3. Con un hook \`Stop\`: no puede terminar si falla.

## Pedí la prueba, no la promesa

«Mostrame qué comando corriste y qué contestó». Leer esa salida lleva segundos.

## Primero el test que falla

Simon Willison usa una frase corta: *use red/green TDD*. Significa:

1. Escribir el test.
2. Ver que falla. Si pasa de entrada, no está probando nada.
3. Hacer el cambio.
4. Ver que pasa.

Para arreglar un error es lo mejor que hay, porque además no vuelve.

## Que lo revise otro

\`/code-review\` revisa los cambios con un agente que no vio cómo se escribieron. Si escribís tu propio pedido de revisión, agregá «ignorá el estilo»: a quien le pedís problemas, siempre encuentra alguno.

\`/verify\` abre la app y mira si hace lo que tiene que hacer.

## Cuándo frenarlo

Kent Beck cuenta tres señales de que el agente se fue de tema:

- Da vueltas sobre lo mismo.
- Agrega cosas que no pediste.
- Borra o desactiva tests para que «pasen».

Con la tercera, frená siempre.

## Mirá los cambios vos

La app **Cambios** te muestra qué tocó, archivo por archivo. Empezá por los que no esperabas ver en la lista.

## Probalo

Pedí el arreglo de un error con el prompt **Arreglar un error** y fijate que el test falle primero.

## Errores comunes

- Aceptar «todos los tests pasan» sin ver la salida.
- Corregir cada detalle que encuentra la revisión.
` },
  { id: 'contexto', title: 'Contexto y sesiones', goal: 'Que Claude no se maree ni gaste de más.', sources: [S.contexto, S.comandos, S.puntos, S.practicas], text: `
## Por qué importa

Todo lo que pasó en la sesión viaja con cada mensaje: archivos, salidas, intentos fallidos. A medida que se llena, el modelo recuerda peor lo que hay adentro. Y gastás más de tu plan.

## Los comandos que vas a usar

- \`/clear\`: empieza de cero. Usalo **al cambiar de tarea**. La charla anterior queda guardada.
- \`/compact\`: resume y sigue en la misma tarea. Podés decirle qué cuidar: \`/compact guardá los cambios de la API\`.
- \`/context\`: muestra qué está ocupando lugar.
- \`/usage\`: muestra cuánto usaste de tu plan.
- \`/resume\`: vuelve a una charla anterior. Desde la terminal, \`claude --continue\` retoma la última.
- \`/btw\`: hace una pregunta al costado sin sumarla a la charla.

## Volver atrás

\`/rewind\`, o Esc dos veces con el mensaje vacío, vuelve a un punto anterior. Podés restaurar el código, la charla o las dos cosas.

**No reemplaza a git.** Sólo sigue los archivos que Claude editó con sus herramientas. Si un comando borró o movió otro archivo, no lo recupera. Antes de algo grande, hacé un commit.

## Dos correcciones y a empezar de nuevo

Si lo corregiste dos veces y sigue mal, la charla ya está llena de intentos fallidos. Corré \`/clear\` y escribí un pedido mejor con lo que aprendiste.

## Notas para trabajos largos

La memoria de la charla se pierde; un archivo no. Antes de cerrar, pedile que guarde en \`NOTES.md\` qué hizo, qué falta y con qué tener cuidado. Tenés un prompt listo: **Cerrar la sesión**.

## Subagentes

Sirven para buscar mucho o revisar sin llenar tu charla: trabajan aparte y te traen un resumen. También gastan de tu plan.

## Probalo

En una sesión larga corré \`/context\`, después \`/compact\`, y otra vez \`/context\`.

## Errores comunes

- Usar una sola sesión para todo el día.
- Confiar en \`/rewind\` como si fuera una copia de seguridad.
` },
  { id: 'celular', title: 'Trabajar desde el celular', goal: 'Avanzar sin estar en la compu y sin aprobar a ciegas.', sources: [S.remoto, S.modos, S.permisos], text: `
> Los consejos de este capítulo son del uso de eterClod, no de una guía oficial.

## Qué conviene y qué no

**Va bien:**

- Preguntar cosas del proyecto.
- Una tarea chica con un final claro.
- Mirar cambios y aprobar permisos.
- Mandar la captura de un error.

**Mejor en la compu:**

- Cambios grandes, que hay que leer con calma.
- Migraciones y publicaciones.
- Todo lo que no se pueda deshacer.

## Largalo y soltalo

1. Activá **Avisos** una vez en cada dispositivo.
2. Pedí la tarea con su comprobación.
3. Bloqueá el celular.
4. Volvé cuando te llegue «Claude terminó» o «Claude te necesita».

Los avisos salen con Claude Code abierto desde su ícono. Si escribís \`claude\` a mano en una terminal, no.

## Pedí respuestas cortas

«Contestame en cinco líneas: qué cambiaste, qué comando corriste y qué dio». Si la salida es larga, pedile que la guarde en un archivo y abrilo en el editor.

## Mandá fotos

Con el botón de la imagen, la foto se guarda en el proyecto, fuera de git, y su ruta aparece en el mensaje. Sirve para un error en pantalla o un dibujo en papel. Fijate que no se vean claves ni datos de clientes.

## Dictá y confirmá

El micrófono del teclado funciona en la caja de mensaje. Con los nombres de archivos se equivoca, así que terminá con «antes de empezar, repetime qué entendiste».

## Aprobá sólo lo que podés leer entero

Si el comando no entra en la pantalla o no lo entendés, preguntá qué hace. Decir que no y pedir una explicación no rompe nada.

## Cuidá la puerta

Quien entra a eterClod controla tu computadora.

- Aceptá un dispositivo sólo si lo estás conectando vos en ese momento.
- En **Ajustes, Dispositivos**, sacá los que ya no usás.
- Si perdés el celular, sacalo desde otro dispositivo o reiniciá con \`--new-key\`.

## Cuándo usar el control oficial

Claude Code tiene **Remote Control**: escribís \`/rc\` y seguís la sesión desde la app de Claude. Si sólo usás Claude, es muy cómodo. eterClod te sirve cuando querés varios agentes, una terminal de verdad o el editor.

## Probalo

Activá los avisos, pedí «corré los tests y resumime el resultado», bloqueá el celular y esperá.

## Errores comunes

- Aprobar todo para sacarse el aviso de encima.
- Empezar desde el celular un cambio que después no podés revisar.
` },
];

/** `when`: el momento en que aparece. `ch`: capítulo donde se explica. */
export const TIPS = [
  { when: 'claude', ch: 'explorar', text: 'Antes de pedir un cambio, preguntale cómo funciona. Entender primero ahorra correcciones.' },
  { when: 'claude', ch: 'primer-dia', text: 'Decile cómo se ve cuando esté bien: un test, un comando o una captura.' },
  { when: 'claude', ch: 'primer-dia', text: 'Claude arranca en modo automático y aprueba muchas cosas solo. Con ⇧Tab cambiás de modo.' },
  { when: 'claude', ch: 'contexto', text: '¿Cambiás de tarea? Escribí /clear. Claude rinde mejor con la charla limpia.' },
  { when: 'claude', ch: 'planificar', text: 'Si la idea está verde, pedile que te haga preguntas y escriba SPEC.md.' },
  { when: 'listo', ch: 'verificar', text: '¿Dice que terminó? Pedile qué comando corrió y qué contestó.' },
  { when: 'listo', ch: 'verificar', text: 'Abrí Cambios y mirá primero los archivos que no esperabas.' },
  { when: 'listo', ch: 'verificar', text: '/code-review revisa los cambios con un agente que no vio cómo se hicieron.' },
  { when: 'listo', ch: 'contexto', text: 'Antes de cerrar, pedile que deje en NOTES.md qué hizo y qué falta.' },
  { when: 'permiso', ch: 'celular', text: 'Aprobá sólo lo que podés leer entero. Si no lo entendés, preguntá qué hace.' },
  { when: 'permiso', ch: 'proyecto', text: '¿Te pregunta siempre lo mismo? Sumalo como permiso en Preparar proyecto.' },
  { when: 'largo', ch: 'contexto', text: 'La sesión ya es larga. /context muestra qué ocupa lugar y /compact la resume.' },
  { when: 'largo', ch: 'contexto', text: '/usage muestra cuánto usaste de tu plan.' },
  { when: 'largo', ch: 'contexto', text: 'Si lo corregiste dos veces y sigue mal, usá /clear y escribí un pedido mejor.' },
  { when: 'cambios', ch: 'contexto', text: 'Antes de un cambio grande hacé un commit: /rewind no recupera todo.' },
  { when: 'cambios', ch: 'verificar', text: 'Si borró o desactivó un test para que pase, frenalo.' },
  { when: 'cambios', ch: 'verificar', text: 'Al pedir una revisión, agregá «ignorá el estilo». Si no, te llena de detalles.' },
  { when: 'instrucciones', ch: 'proyecto', text: '¿Claude encontraría esta línea leyendo el código? Entonces sacala.' },
  { when: 'instrucciones', ch: 'proyecto', text: 'Las mayúsculas no hacen cumplir una regla. Un permiso deny o un hook, sí.' },
  { when: 'instrucciones', ch: 'proyecto', text: 'Si lo corregiste dos veces por lo mismo, escribilo acá.' },
  { when: 'dispositivo', ch: 'celular', text: 'Aceptá sólo dispositivos que estés conectando vos. En Ajustes podés sacarlos.' },
  { when: 'dispositivo', ch: 'celular', text: 'Activá Avisos y dejá de mirar la pantalla: te escribe cuando termina.' },
  { when: 'foto', ch: 'celular', text: 'Decile qué mirar en la foto: «el botón de abajo se corta».' },
  { when: 'foto', ch: 'celular', text: 'Fijate que en la captura no se vean claves ni datos de clientes.' },
  { when: 'paralelo', ch: 'formas', text: 'Dos agentes en la misma carpeta se pisan. Usalos en paralelo sólo si tocan cosas distintas.' },
  { when: 'sin-instrucciones', ch: 'proyecto', text: '¿Todavía no hay CLAUDE.md? Preparar proyecto te lo arma con seis preguntas.' },
  { when: 'inicio', ch: 'explorar', text: 'Si estás aprendiendo, escribí vos el primer intento y pedile que lo revise.' },
  { when: 'inicio', ch: 'primer-dia', text: 'Para que piense más, usá /effort. «Pensá paso a paso» no alcanza.' },
  { when: 'inicio', ch: 'celular', text: 'Desde el celular pedí respuestas de cinco líneas: qué cambió, qué corrió y qué dio.' },
  { when: 'inicio', ch: 'proyecto', text: '¿Repetís los mismos pasos? Guardalos en una skill y llamala por su nombre.' },
  { when: 'cambios', ch: 'formas', text: 'Si no llegás a revisar lo que hacen, bajá la cantidad de hilos.' },
  { when: 'instrucciones', ch: 'formas', text: '¿Hay una parte muy larga? Pasala a su propio archivo y decí acá cuándo leerlo.' },
];

export const PROMPTS = [
  { name: 'Explorar un proyecto', text: `Sin editar nada: explicame en diez líneas qué hace este proyecto, cuáles son los cinco archivos más importantes y cómo se corren los tests. Decime en qué archivo te basás. Si algo no lo podés confirmar, avisame.` },
  { name: 'Planificar una función', text: `Quiero sumar: [qué].
Todavía no lo pensé del todo. Haceme preguntas, de a pocas, hasta que puedas escribir la spec. Después guardala en SPEC.md con cuatro partes: qué tiene que hacer, qué queda afuera, casos borde y cómo se comprueba. No escribas código todavía.` },
  { name: 'Arreglar un error', text: `Qué pasa: [síntoma].
Qué debería pasar: [resultado].
Dónde mirar: [carpeta o pantalla].
Primero escribí un test que reproduzca el error y mostrame que falla. Después arreglalo y mostrame la salida con el test pasando. No cambies nada que no haga falta.` },
  { name: 'Revisar los cambios', text: `Usá un subagente para revisar los cambios sin commitear. Si existe SPEC.md, comparalos con lo que pide. Marcá sólo errores y requisitos que falten, ignorá el estilo. Ordenalos de más a menos grave, con archivo y línea.` },
  { name: 'Escribir tests', text: `Escribí tests para [archivo o función]: el caso normal, los bordes y los errores. No modifiques el código que estás probando. Si un test muestra un error real, dejalo fallando y contámelo. Corrélos y mostrame la salida.` },
  { name: 'Modo aprendizaje', text: `Estoy aprendiendo [tema]. No me des la solución: haceme una pregunta o dame una pista, esperá mi intento y revisalo explicando por qué. Al final, haceme tres preguntas para ver si lo entendí.` },
  { name: 'Cerrar la sesión', text: `Antes de cerrar: guardá en NOTES.md, con la fecha de hoy, qué cambiaste, qué falta y con qué hay que tener cuidado. Después proponeme el mensaje del commit, sin commitear.` },
  { name: 'Probar el CLAUDE.md', text: `Sin abrir más archivos: ¿qué es este proyecto, cómo trabajo y qué reglas tenés que respetar? Decime también qué te falta saber.` },
  { name: 'Convertir una corrección en regla', text: `Te acabo de corregir esto: [corrección]. Si va a volver a pasar, sumá una sola línea a CLAUDE.md, concreta y comprobable. Si ya hay una parecida, cambiala en vez de repetirla. Mostrame la línea antes de guardarla.` },
];
