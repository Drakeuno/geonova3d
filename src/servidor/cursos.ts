import { z } from 'zod'
import { obtenerCliente } from './cliente'

// Cursos, cuadrillas e inscripción en el servidor. Qué puede ver y hacer cada quien lo deciden las
// políticas de la base (supabase/migrations); aquí solo se pide y se revisa la forma de la respuesta.

export interface IntegranteCurso {
  id: string
  nombre: string
  cuadrillaId: string | null
}
export interface CuadrillaCurso {
  id: string
  nombre: string
}
export interface CursoDocente {
  id: string
  nombre: string
  periodo: string
  /** Código vigente; null si la inscripción está cerrada. */
  codigo: string | null
  cuadrillas: CuadrillaCurso[]
  estudiantes: IntegranteCurso[]
}
export interface CursoEstudiante {
  id: string
  nombre: string
  periodo: string
  docentes: string[]
  cuadrilla: string | null
  /** Integrantes de la propia cuadrilla, con la persona misma. */
  integrantes: { id: string; nombre: string }[]
}

const porNombre = <T extends { nombre: string }>(a: T, b: T) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true })

const persona = z.object({ nombre: z.string() })
const esquemaCurso = z.object({
  id: z.string(),
  nombre: z.string(),
  periodo: z.string(),
  cuadrillas: z.array(z.object({ id: z.string(), nombre: z.string() })),
  inscripciones: z.array(z.object({ estudiante_id: z.string(), cuadrilla_id: z.string().nullable(), perfiles: persona })),
})
const esquemaDocente = z.array(esquemaCurso.extend({ codigos_inscripcion: z.object({ codigo: z.string() }).nullable() }))
const esquemaEstudiante = z.array(esquemaCurso.extend({ curso_docentes: z.array(z.object({ perfiles: persona })) }))

const COLUMNAS = 'id, nombre, periodo, cuadrillas(id, nombre), inscripciones(estudiante_id, cuadrilla_id, perfiles(nombre))'

export async function cursosDelDocente(): Promise<CursoDocente[]> {
  const sb = await obtenerCliente()
  const { data, error } = await sb.from('cursos').select(`${COLUMNAS}, codigos_inscripcion(codigo)`).order('creado_en', { ascending: false })
  if (error) throw error
  return esquemaDocente.parse(data).map((c) => ({
    id: c.id,
    nombre: c.nombre,
    periodo: c.periodo,
    codigo: c.codigos_inscripcion?.codigo ?? null,
    cuadrillas: c.cuadrillas.sort(porNombre),
    estudiantes: c.inscripciones
      .map((i) => ({ id: i.estudiante_id, nombre: i.perfiles.nombre, cuadrillaId: i.cuadrilla_id }))
      .sort(porNombre),
  }))
}

export async function cursosDelEstudiante(estudianteId: string): Promise<CursoEstudiante[]> {
  const sb = await obtenerCliente()
  const { data, error } = await sb.from('cursos').select(`${COLUMNAS}, curso_docentes(perfiles(nombre))`).order('creado_en', { ascending: false })
  if (error) throw error
  return esquemaEstudiante.parse(data).map((c) => {
    const mia = c.inscripciones.find((i) => i.estudiante_id === estudianteId)?.cuadrilla_id ?? null
    return {
      id: c.id,
      nombre: c.nombre,
      periodo: c.periodo,
      docentes: c.curso_docentes.map((d) => d.perfiles.nombre),
      cuadrilla: c.cuadrillas.find((q) => q.id === mia)?.nombre ?? null,
      integrantes: mia
        ? c.inscripciones
            .filter((i) => i.cuadrilla_id === mia)
            .map((i) => ({ id: i.estudiante_id, nombre: i.perfiles.nombre }))
            .sort(porNombre)
        : [],
    }
  })
}

export async function crearCurso(nombre: string, periodo: string) {
  const sb = await obtenerCliente()
  const { error } = await sb.from('cursos').insert({ nombre: nombre.trim(), periodo })
  if (error) throw error
}

export async function crearCuadrilla(cursoId: string, nombre: string) {
  const sb = await obtenerCliente()
  const { error } = await sb.from('cuadrillas').insert({ curso_id: cursoId, nombre })
  if (error) throw error
}

export async function asignarCuadrilla(cursoId: string, estudianteId: string, cuadrillaId: string | null) {
  const sb = await obtenerCliente()
  const { error } = await sb.from('inscripciones').update({ cuadrilla_id: cuadrillaId }).eq('curso_id', cursoId).eq('estudiante_id', estudianteId)
  if (error) throw error
}

export async function abrirInscripcion(cursoId: string) {
  const sb = await obtenerCliente()
  const { error } = await sb.rpc('abrir_inscripcion', { p_curso: cursoId })
  if (error) throw error
}

export async function cerrarInscripcion(cursoId: string) {
  const sb = await obtenerCliente()
  const { error } = await sb.rpc('cerrar_inscripcion', { p_curso: cursoId })
  if (error) throw error
}

export async function inscribirse(codigo: string): Promise<'ok' | 'codigo' | 'conexion'> {
  try {
    const sb = await obtenerCliente()
    const { error } = await sb.rpc('inscribirse', { p_codigo: codigo })
    if (!error) return 'ok'
    return error.message === 'codigo_invalido' ? 'codigo' : 'conexion'
  } catch {
    return 'conexion'
  }
}

/** ABCD2345 → ABCD-2345, para dictarlo o proyectarlo. */
export const codigoVisible = (codigo: string) => `${codigo.slice(0, 4)}-${codigo.slice(4)}`

/** Primer «Cuadrilla N» libre. */
export function siguienteCuadrilla(cuadrillas: CuadrillaCurso[]): string {
  let n = cuadrillas.length + 1
  while (cuadrillas.some((c) => c.nombre === `Cuadrilla ${n}`)) n++
  return `Cuadrilla ${n}`
}
