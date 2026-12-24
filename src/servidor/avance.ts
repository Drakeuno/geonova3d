import { useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { create } from 'zustand'
import { MISIONES } from '@/datos/misiones'
import { useUsuario } from '@/estado/sesion'
import { useViaje } from '@/estado/viaje'
import { idAyuda, type AyudaRegistrada, type CuadrillaCurso, type Curso, type EstadoAyuda, type IntegranteCurso } from '@/motor/cuadrillas'
import { clasificar, cumpleInsigniaEspecial, precisionNielolPct, promedioMasBonus, TIPOS_MOVIMIENTO, type MovimientoXp } from '@/motor/puntaje'
import textos from '@/textos/es-CL.json'
import { obtenerCliente } from './cliente'

// Cuadrilla y clasificación del curso real. La base entrega solo el resumen de cada persona (XP total y
// misiones aprobadas); aquí se arma la misma forma que usa la demo, para que las páginas sean las mismas.

export const esquemaAvance = z.object({
  cuadrillas: z.array(z.object({ id: z.string(), nombre: z.string() })),
  estudiantes: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      cuadrilla_id: z.string().nullable(),
      xp: z.number(),
      aprobadas: z.array(z.string()),
      /** A cuántos compañeros ayudó de forma válida. */
      ayudados: z.number(),
      pedido: z.object({ mision_id: z.string(), mensaje: z.string() }).nullable(),
    }),
  ),
  bonus_ayudas: z.array(z.object({ cuadrilla_id: z.string(), mision_id: z.string(), xp: z.number() })),
  grupales: z.array(
    z.object({
      cuadrilla_id: z.string(),
      mision_id: z.string(),
      desempeno: z.object({ errorCierreMm: z.number().optional(), toleranciaCierreMm: z.number().optional() }).nullable(),
      movimientos: z.array(z.object({ tipo: z.enum(TIPOS_MOVIMIENTO), xp: z.number() })),
    }),
  ),
})
export type AvanceCurso = z.infer<typeof esquemaAvance>

const ORDEN = MISIONES.map((m) => m.id)
const esGrupal = (id: string) => MISIONES.find((m) => m.id === id)?.insignia.grupal ?? false
const INTEGRADOR = MISIONES.find((m) => m.nivelXp === 'integrador')?.id

const SIN_CUADRILLA = { id: '', nombre: textos.servidor.cursos.sinCuadrilla }

/**
 * El curso real con la forma que usa la demo. Está "atascado" quien pidió ayuda, en la misión que indicó.
 * `conSinCuadrilla`: agrega al final a quienes aún no tienen cuadrilla (no entran a la clasificación).
 */
export function cursoReal(a: AvanceCurso, yo: string | null, { conSinCuadrilla = false } = {}): Curso {
  const cuadrillas = [...a.cuadrillas, ...(conSinCuadrilla ? [SIN_CUADRILLA] : [])].flatMap((q): CuadrillaCurso[] => {
    const personas = a.estudiantes.filter((e) => (e.cuadrilla_id ?? SIN_CUADRILLA.id) === q.id)
    if (!personas.length) return []
    const deGrupo = a.grupales.filter((g) => g.cuadrilla_id === q.id)
    const grupales = ORDEN.filter((id) => deGrupo.some((g) => g.mision_id === id))
    const movimientos = [
      ...deGrupo.flatMap((g) => g.movimientos.map((m): MovimientoXp => ({ ...m, ambito: 'cuadrilla', misionId: g.mision_id }))),
      ...a.bonus_ayudas.filter((b) => b.cuadrilla_id === q.id).map((b): MovimientoXp => ({ tipo: 'bonus-ayuda', xp: b.xp, ambito: 'cuadrilla', misionId: b.mision_id })),
    ]
    const integrantes = personas.map((p): IntegranteCurso => {
      const siguiente = ORDEN.find((id) => !p.aprobadas.includes(id))
      const insignias = ORDEN.filter((id) => (esGrupal(id) ? grupales : p.aprobadas).includes(id))
      return {
        id: p.id,
        nombre: p.nombre,
        jugador: p.id === yo,
        movimientos: [],
        xp: p.xp,
        aprobadas: ORDEN.filter((id) => p.aprobadas.includes(id) && !esGrupal(id)),
        insignias,
        ayudados: p.ayudados,
        especial: cumpleInsigniaEspecial(insignias, ORDEN, p.ayudados),
        situacion: p.pedido ? { tipo: 'atascado', mision: p.pedido.mision_id } : siguiente ? { tipo: 'en', mision: siguiente } : { tipo: 'completo' },
        pedido: p.pedido?.mensaje ?? null,
      }
    })
    const bonusXp = movimientos.reduce((s, m) => s + m.xp, 0)
    const puntos = promedioMasBonus(integrantes.map((i) => i.xp), movimientos)
    const cierre = deGrupo.find((g) => g.mision_id === INTEGRADOR)?.desempeno
    return [
      {
        ...q,
        integrantes,
        grupales,
        movimientos,
        promedioXp: puntos - bonusXp,
        bonusXp,
        puntos,
        completadas: ORDEN.filter((id) => (esGrupal(id) ? grupales.includes(id) : integrantes.every((i) => i.aprobadas.includes(id)))),
        insigniasPorIntegrante: integrantes.reduce((s, i) => s + i.insignias.length + (i.especial ? 1 : 0), 0) / integrantes.length,
        precisionNielolPct: cierre?.errorCierreMm !== undefined && cierre.toleranciaCierreMm ? precisionNielolPct(cierre.errorCierreMm, cierre.toleranciaCierreMm) : null,
      },
    ]
  })
  return {
    cuadrillas,
    clasificacion: clasificar(
      cuadrillas.filter((c) => c.id !== SIN_CUADRILLA.id).map((c) => ({ id: c.id, nombre: c.nombre, puntos: c.puntos, misionesCompletadas: c.completadas.length, insignias: c.insigniasPorIntegrante, precisionNielolPct: c.precisionNielolPct })),
    ),
    ayudas: {},
  }
}

const esquemaAyudas = z.array(
  z.object({
    id: z.string(),
    ayudante_id: z.string(),
    companero_id: z.string(),
    mision_id: z.string(),
    mensaje: z.string(),
    enviada_en: z.string(),
    aceptada_en: z.string().nullable(),
  }),
)
/** `fila`: su identificador en la base. */
export type AyudaReal = AyudaRegistrada & { fila: string }

/** Válida: aceptada, y el compañero ya aprobó (la base no deja aceptar después de aprobar). */
export const estadoAyudaReal = (x: AyudaRegistrada, a: AvanceCurso): EstadoAyuda =>
  x.aceptadaEn === null ? 'enviada' : a.estudiantes.find((e) => e.id === x.companeroId)?.aprobadas.includes(x.misionId) ? 'valida' : 'aceptada'

interface AlmacenCurso {
  cursoId: string | null
  avance: AvanceCurso | null
  /** Las que uno dio o recibió. */
  ayudas: AyudaReal[]
  error: string | null
}
const VACIO: AlmacenCurso = { cursoId: null, avance: null, ayudas: [], error: null }
export const useAvance = create<AlmacenCurso>()(() => VACIO)
export const olvidarAvance = () => useAvance.setState(VACIO)

export async function cargarCurso(cursoId: string) {
  if (useAvance.getState().cursoId !== cursoId) useAvance.setState({ ...VACIO, cursoId })
  try {
    const sb = await obtenerCliente()
    const [resumen, propias] = await Promise.all([
      sb.rpc('avance_curso', { p_curso: cursoId }),
      sb.from('ayudas').select('id, ayudante_id, companero_id, mision_id, mensaje, enviada_en, aceptada_en').eq('curso_id', cursoId).order('enviada_en'),
    ])
    if (resumen.error) throw resumen.error
    if (propias.error) throw propias.error
    const avance = esquemaAvance.parse(resumen.data)
    const ayudas = esquemaAyudas.parse(propias.data).map(
      (x): AyudaReal => ({
        fila: x.id,
        id: idAyuda(x.ayudante_id, x.companero_id, x.mision_id),
        ayudanteId: x.ayudante_id,
        companeroId: x.companero_id,
        misionId: x.mision_id,
        mensaje: x.mensaje,
        enviadaEn: Date.parse(x.enviada_en),
        aceptadaEn: x.aceptada_en && Date.parse(x.aceptada_en) || null,
        apruebaEn: null,
      }),
    )
    if (useAvance.getState().cursoId === cursoId) useAvance.setState({ avance, ayudas, error: null })
  } catch {
    // Con datos ya en pantalla, un corte de red no los borra.
    if (useAvance.getState().cursoId === cursoId && !useAvance.getState().avance) useAvance.setState({ error: textos.servidor.errorCarga })
  }
}

/** Curso del estudiante, o el que eligió el docente (`?curso=`). Se relee al abrir la página, al aprobar y cada 20 s. */
export function useCursoServidor() {
  const usuario = useUsuario()
  const [parametros] = useSearchParams()
  const cursoId = usuario?.rol === 'docente' ? parametros.get('curso') : (usuario?.curso?.id ?? null)
  const evaluaciones = useViaje((s) => s.evaluaciones)
  useEffect(() => {
    if (!cursoId) return
    void cargarCurso(cursoId)
    const reloj = window.setInterval(() => document.visibilityState === 'visible' && void cargarCurso(cursoId), 20_000)
    return () => window.clearInterval(reloj)
  }, [cursoId, evaluaciones])
  const s = useAvance()
  const avance = s.cursoId === cursoId ? s.avance : null
  const curso = useMemo(
    () => avance && { ...cursoReal(avance, usuario?.id ?? null), ayudas: Object.fromEntries(s.ayudas.map((x) => [x.id, estadoAyudaReal(x, avance)])) },
    [avance, s.ayudas, usuario?.id],
  )
  return { curso, ayudas: s.ayudas, error: s.error }
}
