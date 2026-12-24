import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { descargarArchivo } from '@/componentes/ui/descargar'
import type { Defensa, RegistroVeredicto } from '@/componentes/docente/Comision'
import type { Ajustes } from '@/datos/configuracion'
import type { Curso } from '@/motor/cuadrillas'
import type { Viaje } from '@/motor/progreso'
import { cursoReal, esquemaAvance } from './avance'
import { obtenerCliente } from './cliente'
import { anotarEvidencia } from './privacidad'
import { esquemaCriterio, esquemaProgreso, esquemaVeredicto, viajeDeAvance } from './formas'

// Panel docente con cuentas (fase B4). Lee y guarda por curso; quién puede hacerlo y qué valores se
// aceptan lo decide la base (supabase/migrations), no esta página.

const BUCKET = 'evidencias'
/** Tope del almacén de evidencias, en bytes (50 MB, el mismo de la migración). */
export const EVIDENCIA_MAXIMA = 52_428_800

const esquemaPanel = z.object({
  nombre: z.string(),
  periodo: z.string(),
  ajustes: z.record(z.string(), z.union([z.number(), z.string()])),
  todas_abiertas: z.boolean(),
  avance: z.record(z.string(), z.record(z.string(), esquemaProgreso)),
  defensas: z.array(
    z.object({
      id: z.string(),
      estudiante: z.string(),
      cuadrilla: z.string().nullable(),
      mision_id: z.string(),
      en: z.number(),
      criterios: z.array(esquemaCriterio),
      veredicto: esquemaVeredicto.extend({ evidencia_ruta: z.string().nullable(), evidencia_nombre: z.string().nullable() }).nullable(),
    }),
  ),
})

export interface PanelCurso {
  nombre: string
  periodo: string
  ajustes: Ajustes
  todasAbiertas: boolean
  curso: Curso
  viajes: Record<string, Viaje>
  defensas: (Defensa & { rutaEvidencia: string | null })[]
}

async function leerPanel(cursoId: string): Promise<PanelCurso> {
  const sb = await obtenerCliente()
  const [panel, avance] = await Promise.all([sb.rpc('panel_curso', { p_curso: cursoId }), sb.rpc('avance_curso', { p_curso: cursoId })])
  if (panel.error) throw panel.error
  if (avance.error) throw avance.error
  const p = esquemaPanel.parse(panel.data)
  return {
    nombre: p.nombre,
    periodo: p.periodo,
    ajustes: p.ajustes,
    todasAbiertas: p.todas_abiertas,
    curso: cursoReal(esquemaAvance.parse(avance.data), null, { conSinCuadrilla: true }),
    viajes: Object.fromEntries(Object.entries(p.avance).map(([id, a]) => [id, viajeDeAvance(a)])),
    defensas: p.defensas.map(({ mision_id, veredicto: v, ...d }) => ({
      ...d,
      misionId: mision_id,
      cuadrilla: d.cuadrilla ?? '',
      veredicto: v && { aprobada: v.aprobada, favor: v.favor, total: v.favor + v.contra, evidencia: v.evidencia_nombre },
      rutaEvidencia: v?.evidencia_ruta ?? null,
    })),
  }
}

/** Cada cambio va al servidor y se relee lo que quedó guardado. `revision` cambia con cada lectura. */
export function usePanelCurso(cursoId: string) {
  const [panel, setPanel] = useState<PanelCurso | null>(null)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const leer = useCallback(async () => {
    try {
      setPanel(await leerPanel(cursoId))
      setRevision((n) => n + 1)
      setError(false)
    } catch {
      setError(true)
    }
  }, [cursoId])
  useEffect(() => void leer(), [leer])

  /** Devuelve si el servidor aceptó el cambio. */
  const hacer = async (tarea: () => Promise<void>) => {
    setOcupado(true)
    let bien = true
    try {
      await tarea()
    } catch {
      bien = false
    }
    if (bien) await leer()
    setOcupado(false)
    return bien
  }
  return { panel, revision, error, ocupado, leer, hacer }
}

async function actualizarCurso(cursoId: string, cambios: { ajustes: Ajustes } | { todas_abiertas: boolean }) {
  const sb = await obtenerCliente()
  const { data, error } = await sb.from('cursos').update(cambios).eq('id', cursoId).select('id')
  if (error) throw error
  if (!data.length) throw new Error('sin permiso')
}
export const guardarAjustes = (cursoId: string, ajustes: Ajustes) => actualizarCurso(cursoId, { ajustes })
export const abrirTodas = (cursoId: string, abiertas: boolean) => actualizarCurso(cursoId, { todas_abiertas: abiertas })

/** Sube la evidencia y registra la rúbrica. El resultado lo calcula el servidor. */
export async function registrarVeredicto(defensa: Defensa, { evaluadores, archivo }: RegistroVeredicto) {
  const sb = await obtenerCliente()
  const almacen = sb.storage.from(BUCKET)
  // Sin el nombre del archivo en la ruta: suele traer nombres de personas.
  const ruta = `${defensa.id}/${crypto.randomUUID()}`
  const subida = await almacen.upload(ruta, archivo, { contentType: archivo.type || 'application/octet-stream' })
  if (subida.error) throw subida.error
  const { error } = await sb.rpc('registrar_veredicto', {
    p_evaluacion: defensa.id,
    p_evaluadores: evaluadores.map((e) => ({ nombre: e.evaluadorId, esDocente: e.esDocente, puntajes: e.puntajes })),
    p_evidencia_ruta: ruta,
    p_evidencia_nombre: archivo.name,
  })
  if (error) {
    await almacen.remove([ruta])
    throw error
  }
}

/** Queda anotado en la bitácora antes de entregar el archivo. */
export async function descargarEvidencia(evaluacion: string, ruta: string, nombre: string) {
  await anotarEvidencia(evaluacion)
  const sb = await obtenerCliente()
  const { data, error } = await sb.storage.from(BUCKET).download(ruta)
  if (error) throw error
  descargarArchivo(nombre, data)
}
