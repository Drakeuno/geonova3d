import { z } from 'zod'
import { create } from 'zustand'
import type { Borrador } from '@/componentes/libreta/borrador'
import { esquemaParametros, PIELES_ACTO2 } from '@/datos/parametros'
import { useJuego } from '@/estado/juego'
import { useLibretas } from '@/estado/libretas'
import { fijarParametrosDelCurso } from '@/estado/parametros'
import { fijarRespaldo, type Respaldo } from '@/estado/respaldo'
import { claveMision, intentoVacio, useViaje, type EvaluacionGuardada, type IntentoMision, type Logro } from '@/estado/viaje'
import { iniciar } from '@/motor/progreso'
import type { RegistroLibreta } from '@/motor/libreta'
import { criterioComision } from '@/misiones/comunes'
import type { Evaluacion } from '@/misiones/tipos'
import textos from '@/textos/es-CL.json'
import { olvidarAvance } from './avance'
import { obtenerCliente } from './cliente'
import { crearCola, type EstadoGuardado, type Resultado } from './cola'
import { esquemaIntento, esquemaMovimiento, esquemaProgreso, esquemaVeredicto, idLocal, parteServidor, registroDesdeServidor, viajeDeAvance, type IntentoServidor } from './formas'

// El viaje en el servidor (fase B3). Al abrir la cuenta se lee completo y llena los mismos almacenes que
// usa la demo; después, cada cambio se guarda en la base al momento. La evaluación, el XP y la misión
// siguiente los decide el servidor: aquí solo se pide la entrega y se vuelve a leer.

interface AlmacenGuardado {
  estado: EstadoGuardado
  /** El servidor no aceptó un cambio (p. ej. se siguió en otro computador) y se releyó lo guardado. */
  rechazo: boolean
}
export const useGuardado = create<AlmacenGuardado>()(() => ({ estado: 'guardado', rechazo: false }))

type CambioViaje = { clave?: string } & (
  | { tipo: 'comenzar' | 'nuevo'; mision: string }
  | { tipo: 'fila'; numero: number; fila: Record<string, unknown> }
  | { tipo: 'tachadura'; tachadura: Record<string, unknown> }
  | { tipo: 'borrador'; intento: string; parte: string; datos: Borrador | null }
  | { tipo: 'estado'; intento: string; estado: Record<string, unknown> }
)

interface ViajeAbierto {
  usuarioId: string
  cursoId: string
  cola: ReturnType<typeof crearCola<CambioViaje>>
  /** Identificador en la base de cada intento ("misión:número") y de cada fila ("clave:f3"). */
  intentos: Map<string, string>
  filas: Map<string, string>
  /** Otra pestaña o computador escribió en la misma libreta: hay que releer. */
  desfasado: boolean
  leidoEn: number
}
let abierto: ViajeAbierto | null = null

// ── Leer ────────────────────────────────────────────────────────────────────────────────────────

const esquemaViaje = z.object({
  todas_abiertas: z.boolean(),
  parametros: esquemaParametros,
  avance: z.record(z.string(), esquemaProgreso),
  intentos: z.array(esquemaIntento),
  evaluaciones: z.array(
    z.object({
      mision_id: z.string(),
      intento: z.number(),
      en: z.number(),
      en_comision: z.boolean(),
      aprobada: z.boolean(),
      resultado: z.custom<Evaluacion>((v) => typeof v === 'object' && v !== null),
      recompensa: z.array(esquemaMovimiento),
      veredicto: esquemaVeredicto.nullable(),
    }),
  ),
  movimientos: z.array(esquemaMovimiento),
})

const intentoLocal = (i: Pick<IntentoServidor, 'numero' | 'semilla' | 'piel' | 'estado' | 'encuentro'>): IntentoMision => ({
  ...intentoVacio(i.numero, i.semilla),
  ...i.estado,
  ...(i.piel && { piel: i.piel }),
  ...(i.encuentro && { cooperativa: { modo: 'estudiantes' as const, codigo: null, tramo: i.encuentro.tramo } }),
})

const claveLibreta = (usuarioId: string, i: Pick<IntentoServidor, 'mision_id' | 'numero'>, parte: string) =>
  `${usuarioId}:${i.mision_id}:${i.numero}${parte === '_' ? '' : `:${i.mision_id === '2.3' ? parte.toUpperCase() : parte}`}`

function aplicar(v: ViajeAbierto, datos: z.infer<typeof esquemaViaje>) {
  const uid = v.usuarioId
  const intentos: Record<string, IntentoMision> = {}
  const registros: Record<string, RegistroLibreta> = {}
  const borradores: Record<string, Borrador> = {}
  v.intentos.clear()
  v.filas.clear()
  for (const i of datos.intentos) {
    v.intentos.set(`${i.mision_id}:${i.numero}`, i.id)
    intentos[claveMision(uid, i.mision_id)] = intentoLocal(i)
    for (const parte of new Set(i.filas.map((f) => f.parte))) {
      const clave = claveLibreta(uid, i, parte)
      // El PR sale siempre del terreno: lo pone la página de la misión.
      registros[clave] = registroDesdeServidor(i.filas, parte, { punto: '', cotaMm: 0 })
      i.filas.filter((f) => f.parte === parte).forEach((f) => v.filas.set(`${clave}:${idLocal(f.numero)}`, f.id))
    }
    for (const [parte, b] of Object.entries(i.borradores)) borradores[claveLibreta(uid, i, parte)] = b as unknown as Borrador
  }

  const evaluaciones: Record<string, EvaluacionGuardada> = {}
  const logros: Record<string, Logro> = {}
  for (const e of datos.evaluaciones) {
    const clave = claveMision(uid, e.mision_id)
    // En comisión, la parte automática aprobó: así la muestra la página (estado/viaje.ts, enviarAComision).
    const dictamen = e.veredicto && {
      motivo: e.veredicto.aprobada ? null : 'comision',
      criterios: [...e.resultado.criterios, criterioComision(e.veredicto)],
    }
    evaluaciones[clave] = { ...e.resultado, ...dictamen, aprobada: e.aprobada || e.en_comision, intento: e.intento, en: e.en, recompensa: e.recompensa, enComision: e.en_comision }
    if (e.aprobada) logros[clave] ??= { en: e.en, desempeno: e.resultado.desempeno }
  }
  const viaje = viajeDeAvance(datos.avance)

  fijarParametrosDelCurso(datos.parametros)
  useViaje.setState({ viajes: { [uid]: viaje }, intentos, evaluaciones, logros, todasAbiertas: datos.todas_abiertas })
  useJuego.setState({ movimientos: { [uid]: datos.movimientos }, ayudas: [] })
  // La práctica no se guarda en el servidor: se conserva la de esta visita.
  const dePractica = <T>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).filter(([k]) => k.startsWith(`${uid}:practica`)))
  useLibretas.setState((s) => ({ registros: { ...dePractica(s.registros), ...registros }, borradores: { ...dePractica(s.borradores), ...borradores } }))
  v.desfasado = false
  v.leidoEn = Date.now()
}

/** Relee el viaje. Lo pendiente se guarda antes, para no pisarlo con una copia sin esos cambios. */
async function releer(v: ViajeAbierto) {
  const sb = await obtenerCliente()
  do {
    if (!(await v.cola.vaciar()) && v.cola.hayPendientes()) throw new Error('sin conexión')
    const { data, error } = await sb.rpc('mi_viaje', { p_curso: v.cursoId })
    if (error) throw error
    if (abierto !== v) return
    if (!v.cola.hayPendientes()) return aplicar(v, esquemaViaje.parse(data))
  } while (abierto === v)
}

// ── Guardar ─────────────────────────────────────────────────────────────────────────────────────

type Respuesta = { error: { code?: string; message: string } | null; status: number }

export function resultadoDe({ error, status }: Respuesta): Resultado {
  if (!error) return 'ok'
  // Ya estaba guardado: se había perdido la respuesta, no el cambio.
  if (error.code === '23505' && /_pkey/.test(error.message)) return 'ok'
  return status === 0 || status === 401 || status === 408 || status === 429 || status >= 500 ? 'red' : 'rechazo'
}

const esquemaIntentoNuevo = z.object({ id: z.string(), mision_id: z.string(), numero: z.number(), semilla: z.number(), piel: z.enum(PIELES_ACTO2).nullable() })

async function enviar(v: ViajeAbierto, c: CambioViaje): Promise<Resultado> {
  const sb = await obtenerCliente()
  switch (c.tipo) {
    case 'comenzar':
    case 'nuevo': {
      const r = await sb.rpc(c.tipo === 'nuevo' ? 'nuevo_intento' : 'comenzar_mision', { p_curso: v.cursoId, p_mision: c.mision })
      if (!r.error && abierto === v) recibirIntento(v, esquemaIntentoNuevo.parse(r.data))
      return resultadoDe(r)
    }
    case 'fila': {
      const r = await sb.from('filas_libreta').insert(c.fila).select('numero').single()
      if (r.data && r.data.numero !== c.numero) v.desfasado = true
      return resultadoDe(r)
    }
    case 'tachadura':
      return resultadoDe(await sb.from('tachaduras').insert(c.tachadura))
    case 'borrador': {
      const donde = { intento_id: c.intento, parte: c.parte }
      return resultadoDe(
        c.datos
          ? await sb.from('borradores_libreta').upsert({ ...donde, datos: c.datos }, { onConflict: 'intento_id,parte' })
          : await sb.from('borradores_libreta').delete().match(donde),
      )
    }
    case 'estado': {
      // Sin permiso para editarlo, la política no encuentra la fila: se comprueba que haya cambiado una.
      const r = await sb.from('intentos').update({ estado: c.estado }).eq('id', c.intento).select('id')
      return !r.error && r.data.length === 0 ? 'rechazo' : resultadoDe(r)
    }
  }
}

function recibirIntento(v: ViajeAbierto, i: z.infer<typeof esquemaIntentoNuevo>) {
  v.intentos.set(`${i.mision_id}:${i.numero}`, i.id)
  const clave = claveMision(v.usuarioId, i.mision_id)
  useViaje.setState((s) => {
    const viaje = s.viajes[v.usuarioId]
    const p = viaje[i.mision_id]
    const nuevo = s.intentos[clave]?.numero !== i.numero
    return {
      viajes: { ...s.viajes, [v.usuarioId]: p.estado === 'aprobada' && !nuevo ? viaje : { ...viaje, [i.mision_id]: { ...p, estado: 'en_curso' } } },
      intentos: nuevo ? { ...s.intentos, [clave]: { ...intentoVacio(i.numero, i.semilla), ...(i.piel && { piel: i.piel }) } } : s.intentos,
    }
  })
}

function crearRespaldo(v: ViajeAbierto): Respaldo {
  const estadoDe = (mision: string) => useViaje.getState().viajes[v.usuarioId]?.[mision]?.estado
  const editable = (mision: string) => estadoDe(mision) === 'en_curso' || estadoDe(mision) === 'a_reintentar'
  /** Intento y parte de una libreta. Null si es de práctica o la misión ya no se edita. */
  const libreta = (clave: string) => {
    const [, mision, numero, parte = '_'] = clave.split(':')
    const intento = v.intentos.get(`${mision}:${numero}`)
    return intento && editable(mision) ? { intento, parte: parteServidor(parte) } : null
  }
  return {
    comenzar(mision) {
      const s = useViaje.getState()
      const clave = claveMision(v.usuarioId, mision)
      const estado = estadoDe(mision)
      if (s.intentos[clave] && estado !== 'disponible' && estado !== 'a_reintentar') return
      if (s.intentos[clave]) useViaje.setState({ viajes: { ...s.viajes, [v.usuarioId]: iniciar(s.viajes[v.usuarioId], mision) } })
      v.cola.agregar({ clave: `comenzar:${mision}`, tipo: 'comenzar', mision }, { pronto: true })
    },
    nuevoIntento: (mision) => v.cola.agregar({ clave: `nuevo:${mision}`, tipo: 'nuevo', mision }, { pronto: true }),
    intento(mision) {
      const i = useViaje.getState().intentos[claveMision(v.usuarioId, mision)]
      const id = i && v.intentos.get(`${mision}:${i.numero}`)
      if (!id || !editable(mision)) return
      const { burbujas, niveladas, compensacion, perfil, formularios } = i
      v.cola.agregar({ clave: `estado:${id}`, tipo: 'estado', intento: id, estado: { burbujas, niveladas, compensacion, perfil, formularios } })
    },
    fila(clave, f) {
      const l = libreta(clave)
      if (!l) return
      const id = crypto.randomUUID()
      const corrige = f.corrigeA ? v.filas.get(`${clave}:${f.corrigeA}`) : null
      v.filas.set(`${clave}:${f.id}`, id)
      v.cola.agregar(
        {
          tipo: 'fila',
          numero: f.numero,
          fila: {
            id,
            intento_id: l.intento,
            parte: l.parte,
            estacion: f.estacion,
            punto: f.punto,
            tipo: f.tipo,
            lectura_mm: f.lecturaMm,
            distancia_m: f.distanciaM,
            desnivel_mm: f.desnivelMm,
            cota_mm: f.cotaMm,
            observaciones: f.observaciones,
            corrige_a: corrige ?? null,
          },
        },
        { pronto: true },
      )
    },
    tachadura(clave, idFila, t) {
      const fila = v.filas.get(`${clave}:${idFila}`)
      if (!libreta(clave) || !fila) return
      v.cola.agregar({ tipo: 'tachadura', tachadura: { id: crypto.randomUUID(), fila_id: fila, campo: t.campo, valor_nuevo: t.valorNuevo } }, { pronto: true })
    },
    borrador(clave, datos) {
      const l = libreta(clave)
      if (l) v.cola.agregar({ clave: `borrador:${l.intento}:${l.parte}`, tipo: 'borrador', ...l, datos })
    },
  }
}

// ── Abrir y cerrar ──────────────────────────────────────────────────────────────────────────────

// Lo pendiente se anota también en la pestaña: si se recarga sin conexión, no se pierde.
const clavePendientes = (usuarioId: string, cursoId: string) => `gn3d_pendientes:${usuarioId}:${cursoId}`
function leerPendientes(clave: string): CambioViaje[] {
  try {
    return JSON.parse(sessionStorage.getItem(clave) ?? '[]')
  } catch {
    return []
  }
}
function anotarPendientes(clave: string, pendientes: CambioViaje[]) {
  try {
    if (pendientes.length) sessionStorage.setItem(clave, JSON.stringify(pendientes))
    else sessionStorage.removeItem(clave)
  } catch {
    // Sin almacenamiento por pestaña, lo pendiente vive solo en memoria (y se avisa antes de cerrar).
  }
}

/** Abre el viaje de esa persona en ese curso. Si ya está abierto, no hace nada. */
export async function abrirViaje(usuarioId: string, cursoId: string) {
  if (abierto?.usuarioId === usuarioId && abierto.cursoId === cursoId) return
  cerrarViaje()
  const anotados = clavePendientes(usuarioId, cursoId)
  const v: ViajeAbierto = { usuarioId, cursoId, intentos: new Map(), filas: new Map(), desfasado: false, leidoEn: 0, cola: null! }
  v.cola = crearCola<CambioViaje>(
    {
      enviar: (c) => enviar(v, c),
      alCambiar: (estado, pendientes) => {
        anotarPendientes(anotados, pendientes)
        useGuardado.setState({ estado })
        if (estado === 'guardado' && v.desfasado) void releer(v).catch(() => undefined)
      },
      alRechazar: () => {
        useGuardado.setState({ rechazo: true })
        void releer(v).catch(() => undefined)
      },
    },
    leerPendientes(anotados),
  )
  abierto = v
  try {
    await releer(v)
    if (abierto === v) fijarRespaldo(crearRespaldo(v))
  } catch (e) {
    if (abierto === v) cerrarViaje()
    throw e
  }
}

/** Olvida el viaje: en este navegador no queda nada de la persona. */
export function cerrarViaje() {
  abierto?.cola.cerrar()
  abierto = null
  fijarRespaldo(null)
  fijarParametrosDelCurso(null)
  olvidarAvance()
  terrenos.clear()
  useGuardado.setState({ estado: 'guardado', rechazo: false })
  useViaje.setState({ viajes: {}, intentos: {}, evaluaciones: {}, logros: {}, todasAbiertas: false })
  useJuego.setState({ movimientos: {}, ayudas: [] })
  useLibretas.setState({ registros: {}, borradores: {} })
}

/** Antes de salir: un último intento de guardar, sin hacer esperar más de unos segundos. */
export const guardarAntesDeSalir = () =>
  abierto?.cola.hayPendientes() ? Promise.race([abierto.cola.vaciar(), new Promise<false>((r) => setTimeout(() => r(false), 3000))]) : Promise.resolve(true)

/** Volver a tener red, volver a la pestaña o cerrarla con cambios sin guardar. Se llama una vez. */
export function vigilarConexion() {
  window.addEventListener('online', () => void abierto?.cola.vaciar())
  window.addEventListener('beforeunload', (e) => {
    if (abierto?.cola.hayPendientes()) e.preventDefault()
  })
  document.addEventListener('visibilitychange', () => {
    const v = abierto
    // Pudo seguir en otro computador: al volver, se parte de lo último.
    if (v && document.visibilityState === 'visible' && Date.now() - v.leidoEn > 60_000) void releer(v).catch(() => undefined)
  })
}

// ── Terreno ─────────────────────────────────────────────────────────────────────────────────────

// Se pide al abrir la misión y se olvida al salir: el sitio no trae ninguno.
const terrenos = new Map<string, Promise<{ terreno: unknown; auditoria: unknown }>>()

/** Terreno de una misión ya abierta. `escenario`: el que corresponde a la piel del intento. */
export function terrenoDeMision(mision: string, escenario: string) {
  const v = abierto
  if (!v) return Promise.reject(new Error(textos.servidor.errorCarga))
  const clave = `${mision}:${escenario}`
  let pedido = terrenos.get(clave)
  if (!pedido) {
    pedido = (async () => {
      const sb = await obtenerCliente()
      const { data, error } = await sb.rpc('terreno_mision', { p_curso: v.cursoId, p_mision: mision })
      if (error || !data?.terreno) throw new Error(textos.servidor.errorCarga)
      return data as { terreno: unknown; auditoria: unknown }
    })()
    terrenos.set(clave, pedido)
    pedido.catch(() => terrenos.delete(clave))
  }
  return pedido
}

// ── Encuentro de la 2.3 (servidor/encuentro.ts) ─────────────────────────────────────────────────

/** Curso y último intento guardado de una misión, para pedir algo sobre él. */
export function intentoGuardado(mision: string) {
  const v = abierto
  const numero = v && useViaje.getState().intentos[claveMision(v.usuarioId, mision)]?.numero
  const intento = v?.intentos.get(`${mision}:${numero}`)
  return v && intento ? { cursoId: v.cursoId, intento } : null
}

/** Cambia algo del viaje con una función de la base y relee cómo quedó. Devuelve el motivo si no se pudo. */
export async function cambiarEnServidor(funcion: string, argumentos: Record<string, string>): Promise<string | null> {
  const v = abierto
  if (!v) return 'red'
  try {
    if (!(await v.cola.vaciar()) && v.cola.hayPendientes()) return 'red'
    const sb = await obtenerCliente()
    const r = await sb.rpc(funcion, argumentos)
    const resultado = resultadoDe(r)
    if (resultado === 'red') return 'red'
    await releer(v)
    return r.error?.message ?? null
  } catch {
    return 'red'
  }
}

// ── Entregar ────────────────────────────────────────────────────────────────────────────────────

export type RespuestaEntrega = { tipo: 'evaluada' } | { tipo: 'bloqueada'; motivos: string[] } | { tipo: 'sin-conexion' }

const esquemaRespuesta = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('evaluada') }),
  z.object({ tipo: z.literal('bloqueada'), motivos: z.array(z.string()) }),
])

/** Pide al servidor que evalúe el intento en curso, con lo que tiene guardado, y relee el resultado. */
export async function entregarEnServidor(mision: string): Promise<RespuestaEntrega> {
  const v = abierto
  const numero = v && useViaje.getState().intentos[claveMision(v.usuarioId, mision)]?.numero
  const intento = v?.intentos.get(`${mision}:${numero}`)
  if (!v || !intento) return { tipo: 'sin-conexion' }
  try {
    if (!(await v.cola.vaciar()) && v.cola.hayPendientes()) return { tipo: 'sin-conexion' }
    const sb = await obtenerCliente()
    const { data, error } = await sb.functions.invoke('entregar', { body: { intento } })
    const r = error ? null : esquemaRespuesta.parse(data)
    if (r?.tipo === 'bloqueada') return r
    // También tras un error: pudo perderse solo la respuesta, con la entrega ya evaluada.
    const antes = useViaje.getState().evaluaciones[claveMision(v.usuarioId, mision)]?.en
    await releer(v)
    const cambio = useViaje.getState().evaluaciones[claveMision(v.usuarioId, mision)]?.en !== antes
    return r || cambio ? { tipo: 'evaluada' } : { tipo: 'sin-conexion' }
  } catch {
    return { tipo: 'sin-conexion' }
  }
}
