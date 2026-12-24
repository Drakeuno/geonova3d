# GeoNova3D — Misión Topógrafo · Parte 1

**🔗 Demo en vivo: https://drakeuno.github.io/geonova3d/**

Juego web de la Parte 1, **"El Viaje del Cochayuyero"**: nivelación geométrica con nivel de
ingeniero, por el método de los desniveles (PID 2026, UC Temuco). Se construye según la
especificación técnica v1.1 (octubre 2026), documento interno del proyecto. Datos simulados: no
guarda nada fuera del navegador de quien lo usa.

Estado: **Parte 1 completa (fases F0 a F9)**: las 9 misiones jugables en sus tres actos, con las
escenas del Cochayuyero; libreta de campo; terreno 3D; gamificación por cuadrilla (XP, insignias,
ayuda entre compañeros, clasificación); panel docente con seguimiento, comisión evaluadora y
configuración; accesibilidad WCAG 2.1 AA. Pendiente para el piloto (fase B): servidor con cuentas
reales y control de acceso por rol.

## Guion de demostración (5 minutos)

Desde un navegador limpio (o tras borrar los datos del sitio). Los valores de la misión 1.1 están en
el documento interno de [valores verdaderos](#valores-verdaderos).

| Minuto | Qué hacer | Qué mostrar |
|---|---|---|
| 0:00 | Entrar como **Camila Reyes**. | El viaje en tres actos, el XP, el puntaje y el lugar de la Cuadrilla 1, las 10 insignias por ganar. |
| 0:30 | **Jugar** la 1.1. Leer el encargo del Cochayuyero. Calar la burbuja con los tres tornillos (o Q/A, W/S, E/D) y **Listo**. | Sin calar la burbuja, la cruz se corre y la lectura sale con error (CP-01). |
| 1:00 | **LT a PR-1**: leer la mira por el anteojo (número = decímetro, barras de la E = centímetros, milímetros estimados) y anotarla. **LA a P1**, **Medir con cinta**, anotar lectura, distancia, Δh = LT − LA y cota. | Libreta del método de los desniveles: no existe la altura instrumental (CP-08). Lo registrado no se borra: se corrige en línea nueva (CP-03). |
| 2:00 | **Entregar al Cochayuyero**. | Insignia Bronce, XP por misión y +100 por cada lectura exacta (±1 mm). |
| 2:30 | **Mi cuadrilla** y **Clasificación**. | Puntaje = promedio del XP de la cuadrilla + bonus grupal; compañeros que piden ayuda; tabla del curso. |
| 3:15 | **Salir** y entrar como **Claudio Gil**. **Seguimiento**: la 1.1 de Camila aprobada; descargar el CSV. **Configuración**: cambiar la piel del Acto 2 a Camino del Pehuén y guardar. | El docente ajusta tolerancias, XP, pendientes y escalas sin recompilar (RF-08, RF-12). |
| 4:30 | Botón del **proyector** en la barra. | Texto 25 % más grande para la sala. |

Para una demostración larga: en **Configuración → Demostración**, **Abrir todas las misiones**.

## Probar el instrumento en 3D

Entra como **Camila Reyes** → **Probar el instrumento en 3D**. Cala la burbuja con los tres tornillos,
visa la mira y léela por el anteojo: decímetro (número), centímetros (barras de la E) y milímetros
estimados. Esta práctica muestra el error de cada lectura; por eso tiene un terreno propio, el patio
de práctica, que ninguna misión usa. `#/campo?semilla=424242` repite siempre el mismo intento.

## Probar la libreta

Entra como **Camila Reyes** → **Practicar con la libreta**. El portamira dicta un circuito de 4 puntos
(A–B–C–D–A, 210 m); regístralo en el modo que elijas. Con las lecturas dictadas el circuito cierra en
−4 mm (tolerancia 5,5 mm). Para ver el bloqueo, haz clic en un valor ya registrado: puedes corregir en
línea nueva (sin costo) o tachar (−20 XP).

## Probar la cuadrilla y la clasificación

Entra como **Camila Reyes** → **Mi cuadrilla**. El resto del curso es simulado
(`public/datos/cuadrillas.json`): los compañeros de la Cuadrilla 1 aprueban lo mismo que Camila,
salvo en la misión donde se atascan y piden ayuda (Diego en la 1.2, Antonia en la 1.3, Matías en la
2.1). Para ayudar hay que haber aprobado esa misión. El compañero acepta el mensaje a los 4 s y
aprueba a los 15 s: ahí la ayuda es válida y cuenta para la insignia especial; si es de otra
cuadrilla, suma +50 XP a la de Camila. **Clasificación** (también desde la sesión docente) ordena por
puntos, misiones completadas por toda la cuadrilla, insignias (promedio por integrante) y % de
precisión del Ñielol.

## Probar el panel docente

Entra como **Claudio Gil**. **Seguimiento**: cada integrante en cada misión, lo que requiere atención
(defensas por evaluar, pistas ya ofrecidas, pedidos de ayuda) y descarga en CSV. **Comisión**: las
defensas de la 3.2 y la 3.3. **Configuración**: los parámetros de la §11 sobre `parametros.json`;
se guardan en este navegador y rigen para las entregas siguientes (p. ej., con el coeficiente en 6, un
circuito de la 1.2 que cerraba en +4 mm ya no aprueba). La piel del Acto 2 rige desde el próximo
intento de la 2.1. Desde ahí también se abren todas las misiones para una demostración.

## Accesibilidad y equipos de la sala

- **WCAG 2.1 AA**: axe-core no encuentra violaciones en las 22 páginas (estudiante y docente), en
  escritorio, tablet, celular y modo proyector. El contraste de cada par de colores que usa la
  interfaz lo comprueba una prueba automática de la paleta.
- **Teclado**: todo el juego se juega sin mouse. En el terreno 3D, Tab lo selecciona; las flechas
  giran la cámara y + y − la acercan. El nivel esférico responde a Q/A, W/S y E/D. Las tablas anchas
  se recorren con las flechas cuando no caben.
- **Diálogos** del Cochayuyero en texto (cuando llegue la voz, el texto queda como subtítulo).
- **Sin WebGL**: el terreno 3D se reemplaza por un aviso y el anteojo se dibuja en 2D; las misiones
  se juegan igual.
- **Rendimiento**: con la CPU cuatro veces más lenta y el 3D por software, cada acción de lectura
  (visar, registrar, medir con cinta) responde en menos de 2 s (la más lenta, 1,5 s). Abrir una
  misión con el terreno 3D tarda unos 4 s en esas condiciones.

## Ejecutar

```bash
pnpm install
pnpm dev         # http://localhost:5173
pnpm test        # pruebas (vitest)
pnpm typecheck
pnpm build       # genera dist/ (rutas relativas: sirve en cualquier carpeta)
```

Para reiniciar la demo, borra el almacenamiento local del navegador (claves `gn3d_sesion_v1`,
`gn3d_viaje_v1`, `gn3d_libretas_v1`, `gn3d_juego_v1` y `gn3d_parametros_v1`).

## Dónde está cada cosa

```
public/arte/      imágenes del Cochayuyero (provisorias, hasta el arte final)
public/datos/     archivos editables sin recompilar: parametros.json (§11), cuadrillas.json
                  (curso simulado), diálogos del Cochayuyero, tabla de la auditoría 3.1
src/datos/        catálogo de misiones y actos, esquema de parámetros, usuarios demo
src/estado/       sesión, parámetros, viaje, libretas, XP y ayudas, curso (zustand)
src/misiones/     reglas de cada misión (1.1 a 3.3) sobre un shell común
src/estilos/      paleta: única fuente de colores (Tailwind, 3D y prueba de contraste AA)
src/escena3d/     escena 3D (three.js): terreno, nivel, mira tipo E, anteojo, cinta, cámaras
public/datos/escenarios/  terrenos de las misiones (campus UCT, parada rural, Ñielol) y de la práctica
src/motor/        núcleo de cálculo puro, sin interfaz: método de los desniveles, cierre y
                  compensación, lecturas simuladas, perfiles, escenarios, decisiones del Acto 2,
                  misión cooperativa, auditoría, puntaje, cuadrillas y clasificación, estados de
                  misión y evaluación oral
src/textos/       textos de la interfaz en español de Chile
supabase/         base de datos de la fase B: migraciones, pruebas pgTAP y datos de demostración
```

## Base de datos local (fase B, en desarrollo)

La demo publicada guarda todo en el navegador. Para el piloto, el progreso irá a un servidor
PostgreSQL con [Supabase](https://supabase.com), que es de código abierto: el mismo código sirve con
un proveedor externo o instalado en servidores de la Universidad. Por ahora corre solo en el equipo
de desarrollo, con Docker y datos ficticios.

```bash
pnpm db:start     # levanta Postgres, cuentas y API en Docker (la primera vez descarga las imágenes)
pnpm db:reset     # reconstruye la base desde las migraciones y carga supabase/seed.sql
pnpm db:test      # pruebas de permisos (pgTAP)
pnpm db:stop
```

El panel de Supabase queda en `http://127.0.0.1:54323`. Lo que ya garantiza la base, con pruebas:

- Tres esquemas: `app` (datos identificados, todo con RLS), `research` (analítica con seudónimo) y
  `keys` (persona ↔ seudónimo). La aplicación no llega a `research` ni a `keys`.
- Sin sesión no se ve nada. Cada estudiante ve lo suyo; cada docente, solo sus cursos.
- Toda cuenta nace estudiante y nadie se cambia el rol. El seudónimo es al azar.
- El estudiante no escribe su avance, sus evaluaciones ni su XP: lo hace el servidor. La semilla
  de cada intento también la elige el servidor.
- La libreta es de solo agregar: lo registrado no se edita ni se borra. Tachar cuesta el XP que
  fija el curso, en el momento.
- Los eventos de investigación quedan con el seudónimo y se dejan de registrar si la persona se opone.
- El docente abre la inscripción de su curso y obtiene un código; cada estudiante se inscribe con él.
  El código anterior deja de servir al cambiarlo, y ninguno sirve con la inscripción cerrada.

### Jugar con cuentas

```bash
pnpm db:start
pnpm dev:servidor   # el juego con ingreso por cuenta (.env.servidor); `pnpm dev` sigue siendo la demo
```

Las cuentas de prueba están en `supabase/seed.sql` (`docente@demo.test`, `camila@demo.test`…). Nadie
se registra solo. El rol docente lo da el administrador, con la cuenta ya creada:
`select app.hacer_docente('persona@ejemplo.cl');`.

Con cuentas, la libreta, los formularios, el avance y el XP quedan en el servidor, y se puede seguir
desde otro computador. En el navegador solo quedan la sesión y lo que esté esperando a guardarse,
hasta cerrar la pestaña:

- Cada anotación se envía en orden. Si se corta la red, el juego avisa, deja seguir y guarda al
  volver la conexión, sin repetir filas. Para entregar sí hace falta conexión.
- **Evalúa el servidor.** El navegador solo dice qué intento entrega; la función
  `supabase/functions/entregar` relee la libreta en la base y la corrige con el mismo motor del
  juego. Si algo cambió mientras se evaluaba, no registra nada y pide entregar de nuevo.
- Una misión aprobada queda en solo lectura; para rejugarla se empieza un intento nuevo.
- La cuadrilla y la clasificación usan datos reales. De los compañeros se ve el nombre, el XP total
  y las misiones aprobadas, no sus fallas. Una misión grupal vale una vez por cuadrilla.

- **Panel por curso.** Desde «Mis cursos», el docente abre el seguimiento, la comisión y la
  configuración de ese curso. La base revisa que cada ajuste esté en su rango.
- **Comisión (3.2 y 3.3).** El docente sube la evidencia (hasta 50 MB) y la rúbrica; el resultado lo
  calcula la base y no se edita. El estudiante ve los votos; la evidencia, solo los docentes del curso.
  El XP de la defensa queda fijado cuando el estudiante la pide.

- **2.3 entre dos cuadrillas.** Un estudiante abre un encuentro (tramo A) y otro, de otra cuadrilla del
  curso, se suma desde la lista (tramo B). Cada uno nivela en su computador y entrega lo suyo. Antes de
  anotar M solo se sabe cuántas lecturas lleva la otra cuadrilla; después se ven su libreta y su
  diagnóstico. Si nadie más está jugando, se puede jugar con la cuadrilla simulada.
- **Ayudas.** Quien está atascado lo pide en «Mi cuadrilla», y el pedido lo ve el curso. Responde quien ya
  aprobó esa misión. La ayuda vale si el compañero la acepta antes de aprobar; si viene de otra
  cuadrilla, le da a esa cuadrilla el bonus.

Estas páginas consultan al servidor cada pocos segundos (4 en el encuentro, 20 en la cuadrilla): no hace
falta recargar ni un canal en tiempo real.

#### Protección de datos

Solo con cuentas: la demo no guarda datos personales. **Los textos son provisorios** (`src/textos/privacidad.json`)
y la aplicación lo advierte mientras la versión del aviso diga `borrador`. Falta la revisión de Jurídica y del
Comité de Ética, y definir cuánto tiempo se guardan los datos: hasta entonces nada se borra solo.

- **Aviso.** Nadie sigue sin haberlo recibido. Al cambiar el texto se cambia la versión en
  `src/datos/privacidad.ts` y en `app.version_aviso()`, y todos lo vuelven a leer.
- **Investigación.** Se participa por defecto y se sale con un clic, al entrar o en «Mis datos». La difusión
  (nombre, imagen o citas) es al revés: solo con autorización.
- **Mis datos.** Ver y descargar todo lo propio, cambiar las decisiones, pedir correcciones o borrado, y ver
  quién consultó los datos del curso.
- **Contacto de datos.** Un docente que nombra el administrador: `select app.hacer_contacto_de_datos('persona@ejemplo.cl');`.
  Responde las solicitudes (30 días, prorrogables una vez), ve la bitácora y descarga los datos de investigación.
- **Exportación de investigación.** Lleva un código al azar en vez del nombre y solo las columnas declaradas; no
  se entrega con menos de 5 participantes. Es seudónima, no anónima: quien además vea el panel del curso podría
  reconocer a alguien por sus resultados.
- **Bitácora.** Anota abrir el panel (una vez al día), bajar una evidencia y toda exportación, que exige un
  motivo. Cubre lo que se hace con la aplicación, no las consultas directas a la base.
- **Borrar una cuenta.** Acogida la solicitud, lo ejecuta el administrador: `select * from app.suprimir_cuenta('persona@ejemplo.cl');`.
  Devuelve los archivos de evidencia que hay que borrar aparte del almacén `evidencias`.

#### Terrenos con cuentas

Los terrenos de `public/datos` son los de la demo, y cualquiera puede leer sus cotas. Con cuentas se usan
otros: `pnpm terrenos` genera una variante con otras cotas en `supabase/privado/`, que **no se sube al
repositorio** (`db:start` y `db:reset` la crean si falta y la cargan). Ahí mismo queda `valores.md`, con
las respuestas para el docente.

- El sitio con cuentas se publica sin terrenos de misión ni datos de la auditoría. El servidor entrega el
  terreno de una misión solo a quien ya la abrió.
- Una vez que hay intentos, los terrenos no se pueden cambiar: dejarían sin sentido las libretas en curso.
  `node scripts/terrenos.mjs --nuevos` genera otros antes de abrir un curso.
- Límite conocido: para dibujar el terreno, el navegador recibe las cotas de la misión abierta. Quien sepa
  programar podría leerlas ahí; el servidor revisa igual la libreta completa.

El motor que usa la función se genera con `pnpm funciones` (`db:start` ya lo hace). Hay que repetirlo
después de cambiar `src/motor`, `src/misiones` o `public/datos`.

## Valores verdaderos

Las cotas verdaderas de cada terreno y la respuesta esperada de cada misión están en un documento
interno del equipo del proyecto, para que no queden a la vista de los estudiantes. Quien presente la
demo puede pedírselo al equipo.
