import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { create } from 'zustand'
import { MISIONES } from '@/datos/misiones'
import { useUsuario } from '@/estado/sesion'
import { useViaje } from '@/estado/viaje'
import type { CuadrillaCurso, Curso, IntegranteCurso } from '@/motor/cuadrillas'
import { clasificar, precisionNielolPct, promedioMasBonus, TIPOS_MOVIMIENTO, type MovimientoXp } from '@/motor/puntaje'
import textos from '@/textos/es-CL.json'
import { obtenerCliente } from './cliente'

// Cuadrilla y clasificación del curso real. La base entrega solo el resumen de cada persona (XP total y
// misiones aprobadas); aquí se arma la misma forma que usa la demo, para que las páginas sean las mismas.

export const esquemaAvance = z.object({
  cuadrillas: z.array(z.object({ id: z.string(), nombre: z.string() })),
  estudiantes: z.array(z.object({ id: z.string(), nombre: z.string(), cuadrilla_id: z.string().nullable(), xp: z.number(), aprobadas: z.array(z.string()) })),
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
 * Las ayudas entre estudiantes reales llegan en la B5: hasta entonces, nadie suma por ellas.
 * `conSinCuadrilla`: agrega al final a quienes aún no tienen cuadrilla (no entran a la clasificación).
 */
export function cursoReal(a: AvanceCurso, yo: string | null, { conSinCuadrilla = false } = {}): Curso {
  const cuadrillas = [...a.cuadrillas, ...(conSinCuadrilla ? [SIN_CUADRILLA] : [])].flatMap((q): CuadrillaCurso[] => {
    const personas = a.estudiantes.filter((e) => (e.cuadrilla_id ?? SIN_CUADRILLA.id) === q.id)
    if (!personas.length) return []
    const deGrupo = a.grupales.filter((g) => g.cuadrilla_id === q.id)
    const grupales = ORDEN.filter((id) => deGrupo.some((g) => g.mision_id === id))
    const movimientos = deGrupo.flatMap((g) => g.movimientos.map((m): MovimientoXp => ({ ...m, ambito: 'cuadrilla', misionId: g.mision_id })))
    const integrantes = personas.map((p): IntegranteCurso => {
      const siguiente = ORDEN.find((id) => !p.aprobadas.includes(id))
      return {
        id: p.id,
        nombre: p.nombre,
        jugador: p.id === yo,
        movimientos: [],
        xp: p.xp,
        aprobadas: ORDEN.filter((id) => p.aprobadas.includes(id) && !esGrupal(id)),
        insignias: ORDEN.filter((id) => (esGrupal(id) ? grupales : p.aprobadas).includes(id)),
        ayudados: 0,
        especial: false,
        situacion: siguiente ? { tipo: 'en', mision: siguiente } : { tipo: 'completo' },
        pedido: null,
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
        insigniasPorIntegrante: integrantes.reduce((s, i) => s + i.insignias.length, 0) / integrantes.length,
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

interface AlmacenCurso {
  cursoId: string | null
  avance: AvanceCurso | null
  error: string | null
}
const VACIO: AlmacenCurso = { cursoId: null, avance: null, error: null }
export const useAvance = create<AlmacenCurso>()(() => VACIO)
export const olvidarAvance = () => useAvance.setState(VACIO)

async function cargar(cursoId: string) {
  if (useAvance.getState().cursoId !== cursoId) useAvance.setState({ cursoId, avance: null, error: null })
  try {
    const sb = await obtenerCliente()
    const { data, error } = await sb.rpc('avance_curso', { p_curso: cursoId })
    if (error) throw error
    const avance = esquemaAvance.parse(data)
    if (useAvance.getState().cursoId === cursoId) useAvance.setState({ avance, error: null })
  } catch {
    // Con datos ya en pantalla, un corte de red no los borra.
    if (useAvance.getState().cursoId === cursoId && !useAvance.getState().avance) useAvance.setState({ error: textos.servidor.errorCarga })
  }
}

/** Curso del estudiante, o el que eligió el docente (`?curso=`). Se relee al abrir la página y al aprobar. */
export function useCursoServidor() {
  const usuario = useUsuario()
  const [parametros] = useSearchParams()
  const cursoId = usuario?.rol === 'docente' ? parametros.get('curso') : (usuario?.curso?.id ?? null)
  const evaluaciones = useViaje((s) => s.evaluaciones)
  useEffect(() => {
    if (cursoId) void cargar(cursoId)
  }, [cursoId, evaluaciones])
  const s = useAvance()
  const avance = s.cursoId === cursoId ? s.avance : null
  return { curso: avance && cursoReal(avance, usuario?.id ?? null), ayudas: [], error: s.error }
}
