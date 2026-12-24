import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { CAMPOS_INVESTIGACION, DERECHOS, RESULTADOS, VERSION_AVISO, type Derecho, type Finalidad, type ResultadoSolicitud } from '@/datos/privacidad'
import { useSesion } from '@/estado/sesion'
import { obtenerCliente } from './cliente'

// Protección de datos con cuentas (fase B6). Quién puede ver, pedir o sacar algo lo decide la base.

const esquemaSolicitud = z.object({
  id: z.string(),
  derecho: z.enum(DERECHOS),
  detalle: z.string(),
  ingresada_en: z.string(),
  vence_en: z.string(),
  motivo_prorroga: z.string().nullable(),
  resultado: z.enum(RESULTADOS).nullable(),
  respuesta: z.string().nullable(),
  respondida_en: z.string().nullable(),
})
export type Solicitud = z.infer<typeof esquemaSolicitud>
const acceso = { accion: z.string(), quien: z.string().nullable(), curso: z.string().nullable(), motivo: z.string().nullable(), en: z.string() }
const lista = z.array(z.unknown())

/** Solo lo que muestra la página; la descarga lleva la respuesta completa. */
const esquemaMisDatos = z.object({
  cuenta: z.object({ nombre: z.string(), rol: z.string(), correo: z.string().nullable() }),
  cursos: z.array(z.object({ curso: z.string(), periodo: z.string() })),
  cursos_docente: z.array(z.object({ curso: z.string(), periodo: z.string() })),
  intentos: z.array(z.object({ libreta: lista })),
  xp: lista,
  ayudas: lista,
  pedidos_de_ayuda: lista,
  participa_en_investigacion: z.boolean(),
  autoriza_difusion: z.boolean(),
  solicitudes: z.array(esquemaSolicitud),
  accesos: z.array(z.object(acceso)),
})
export type MisDatos = z.infer<typeof esquemaMisDatos> & { completo: unknown }

const esquemaPanelDatos = z.object({
  solicitudes: z.array(esquemaSolicitud.extend({ nombre: z.string().nullable(), correo: z.string().nullable() })),
  cursos: z.array(z.object({ id: z.string(), nombre: z.string(), periodo: z.string(), exportable: z.boolean() })),
  bitacora: z.array(z.object({ ...acceso, id: z.number(), personas: z.number() })),
})
export type PanelDatos = z.infer<typeof esquemaPanelDatos>

async function rpc(funcion: string, argumentos?: Record<string, unknown>): Promise<unknown> {
  const sb = await obtenerCliente()
  const { data, error } = await sb.rpc(funcion, argumentos)
  if (error) throw error
  return data
}

export async function leerMisDatos(): Promise<MisDatos> {
  const completo = await rpc('mis_datos')
  return { ...esquemaMisDatos.parse(completo), completo }
}
export const leerPanelDatos = async () => esquemaPanelDatos.parse(await rpc('panel_datos'))

/** Lee al abrir y después de cada cambio. `hacer` devuelve si resultó. */
export function useLectura<T>(leer: () => Promise<T>) {
  const [datos, setDatos] = useState<T | null>(null)
  const [error, setError] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const cargar = useCallback(async () => {
    try {
      setDatos(await leer())
      setError(false)
    } catch {
      setError(true)
    }
  }, [leer])
  useEffect(() => void cargar(), [cargar])
  const hacer = async (tarea: () => Promise<unknown>) => {
    setOcupado(true)
    let bien = true
    try {
      await tarea()
    } catch {
      bien = false
    }
    await cargar()
    setOcupado(false)
    return bien
  }
  return { datos, error, ocupado, cargar, hacer }
}

export async function participaEnInvestigacion(): Promise<boolean> {
  const sb = await obtenerCliente()
  const { data, error } = await sb.from('consentimientos').select('otorgado').eq('finalidad', 'investigacion').order('registrado_en', { ascending: false }).limit(1)
  if (error) throw error
  return data[0]?.otorgado ?? true
}

export async function decidir(finalidad: Finalidad, otorgado: boolean) {
  const sb = await obtenerCliente()
  const { error } = await sb.from('consentimientos').insert({ finalidad, otorgado, version_aviso: VERSION_AVISO })
  if (error) throw error
}

/** Deja constancia de que la persona recibió el aviso, y la deja entrar. */
export async function confirmarAviso() {
  const sb = await obtenerCliente()
  const { error } = await sb.from('avisos_leidos').insert({ version: VERSION_AVISO })
  // Ya estaba: lo confirmó en otra pestaña.
  if (error && error.code !== '23505') throw error
  const { cuenta } = useSesion.getState()
  if (cuenta) useSesion.setState({ cuenta: { ...cuenta, avisoLeido: true } })
}

export async function pedir(derecho: Derecho, detalle: string) {
  const sb = await obtenerCliente()
  const { error } = await sb.from('solicitudes').insert({ derecho, detalle: detalle.trim() })
  if (error) throw error
}

export const responder = (id: string, resultado: ResultadoSolicitud, respuesta: string) =>
  rpc('responder_solicitud', { p_solicitud: id, p_resultado: resultado, p_respuesta: respuesta })
export const prorrogar = (id: string, motivo: string) => rpc('prorrogar_solicitud', { p_solicitud: id, p_motivo: motivo })
export const anotarExportacion = (curso: string, motivo: string) => rpc('anotar_exportacion', { p_curso: curso, p_justificacion: motivo })
export const anotarEvidencia = (evaluacion: string) => rpc('anotar_evidencia', { p_evaluacion: evaluacion })

/** Filas en el orden de la lista blanca. Una columna no declarada no pasa. */
export async function exportarInvestigacion(curso: string, motivo: string): Promise<unknown[][]> {
  const filas = z.array(z.record(z.string(), z.unknown())).parse(await rpc('exportar_investigacion', { p_curso: curso, p_justificacion: motivo }))
  return filas.map((f) => CAMPOS_INVESTIGACION.map((c) => f[c]))
}
