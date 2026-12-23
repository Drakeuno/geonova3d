import { z } from 'zod'
import type { Usuario } from '@/datos/usuariosDemo'
import { useSesion } from '@/estado/sesion'
import { obtenerCliente } from './cliente'

// Cuentas reales (fase B2). El nombre, el rol y el curso salen siempre del servidor, nunca de lo que
// guarde el navegador: aunque alguien altere la aplicación, RLS no le entrega más datos.

const esquemaPerfil = z.object({ nombre: z.string(), rol: z.enum(['estudiante', 'docente']) })
const esquemaInscripciones = z.array(
  z.object({
    curso_id: z.string(),
    cursos: z.object({ nombre: z.string() }),
    cuadrillas: z.object({ nombre: z.string() }).nullable(),
  }),
)

async function leerUsuario(id: string): Promise<Usuario> {
  const sb = await obtenerCliente()
  const perfil = await sb.from('perfiles').select('nombre, rol').eq('id', id).single()
  if (perfil.error) throw perfil.error
  const { nombre, rol } = esquemaPerfil.parse(perfil.data)
  if (rol === 'docente') return { id, nombre, rol }

  const inscripciones = await sb
    .from('inscripciones')
    .select('curso_id, cursos(nombre), cuadrillas(nombre)')
    .eq('estudiante_id', id)
    .order('inscrito_en', { ascending: false })
  if (inscripciones.error) throw inscripciones.error
  // Con más de un curso, se juega en el último al que se inscribió.
  const ultima = esquemaInscripciones.parse(inscripciones.data)[0]
  return {
    id,
    nombre,
    rol,
    curso: ultima ? { id: ultima.curso_id, nombre: ultima.cursos.nombre } : null,
    cuadrilla: ultima?.cuadrillas?.nombre,
  }
}

/** Cuenta con sesión abierta en esta pestaña. Sirve para descartar respuestas que llegan tarde. */
let cuentaActual: string | null = null

async function cargarCuenta(id: string) {
  try {
    const usuario = await leerUsuario(id)
    if (cuentaActual === id) useSesion.getState().abrirCuenta(usuario)
  } catch {
    if (cuentaActual === id) useSesion.setState({ carga: 'error' })
  }
}

/** Se llama una vez al abrir la aplicación: recupera la sesión de la pestaña y sigue sus cambios. */
export async function iniciarCuentas() {
  useSesion.setState({ carga: 'cargando' })
  try {
    const sb = await obtenerCliente()
    sb.auth.onAuthStateChange((_evento, sesion) => {
      const id = sesion?.user.id ?? null
      if (!id) {
        cuentaActual = null
        useSesion.getState().salir()
        useSesion.setState({ carga: 'lista' })
        return
      }
      // Supabase repite el aviso al volver a la pestaña y al renovar la sesión: no hay que recargar.
      if (id === cuentaActual) return
      cuentaActual = id
      useSesion.setState({ carga: 'cargando', cuenta: null, usuarioId: null })
      // Fuera del aviso: consultar aquí mismo dejaría a la biblioteca esperándose a sí misma.
      setTimeout(() => void cargarCuenta(id), 0)
    })
  } catch {
    useSesion.setState({ carga: 'error' })
  }
}

/** Tras un error al abrir la cuenta. */
export function reintentarCuenta() {
  if (!cuentaActual) return iniciarCuentas()
  useSesion.setState({ carga: 'cargando' })
  return cargarCuenta(cuentaActual)
}

/** Relee nombre, curso y cuadrilla (el docente pudo cambiarlos) sin interrumpir la pantalla. */
export async function refrescarCuenta() {
  const id = cuentaActual
  if (!id) return
  const usuario = await leerUsuario(id)
  if (cuentaActual === id) useSesion.getState().abrirCuenta(usuario)
}

export type ResultadoIngreso = 'ok' | 'credenciales' | 'demasiados' | 'conexion'

export async function ingresar(correo: string, clave: string): Promise<ResultadoIngreso> {
  try {
    const sb = await obtenerCliente()
    const { error } = await sb.auth.signInWithPassword({ email: correo.trim(), password: clave })
    if (!error) return 'ok'
    if (error.status === 429) return 'demasiados'
    return error.status === 400 ? 'credenciales' : 'conexion'
  } catch {
    return 'conexion'
  }
}

/** Cierra la sesión solo en este equipo. */
export async function cerrarCuenta() {
  cuentaActual = null
  try {
    const sb = await obtenerCliente()
    await sb.auth.signOut({ scope: 'local' })
  } finally {
    useSesion.getState().salir()
    useSesion.setState({ carga: 'lista' })
  }
}
