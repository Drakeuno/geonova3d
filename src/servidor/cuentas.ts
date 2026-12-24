import { z } from 'zod'
import { VERSION_AVISO } from '@/datos/privacidad'
import type { Usuario } from '@/datos/usuariosDemo'
import { useSesion } from '@/estado/sesion'
import { obtenerCliente } from './cliente'
import { abrirViaje, cerrarViaje, guardarAntesDeSalir } from './viaje'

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
  const [perfil, aviso] = await Promise.all([
    sb.from('perfiles').select('nombre, rol').eq('id', id).single(),
    sb.from('avisos_leidos').select('version').eq('version', VERSION_AVISO),
  ])
  if (perfil.error) throw perfil.error
  if (aviso.error) throw aviso.error
  const avisoLeido = aviso.data.length > 0
  const { nombre, rol } = esquemaPerfil.parse(perfil.data)
  if (rol === 'docente') {
    const contacto = await sb.rpc('es_contacto_de_datos')
    if (contacto.error) throw contacto.error
    return { id, nombre, rol, avisoLeido, contactoDatos: contacto.data === true }
  }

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
    avisoLeido,
    curso: ultima ? { id: ultima.curso_id, nombre: ultima.cursos.nombre } : null,
    cuadrilla: ultima?.cuadrillas?.nombre,
  }
}

/** Con curso, el viaje se lee antes de mostrar nada: la página parte con el avance real. */
async function abrir(id: string) {
  const usuario = await leerUsuario(id)
  if (cuentaActual !== id) return
  if (usuario.curso) await abrirViaje(id, usuario.curso.id)
  if (cuentaActual === id) useSesion.getState().abrirCuenta(usuario)
}

/** Cuenta con sesión abierta en esta pestaña. Sirve para descartar respuestas que llegan tarde. */
let cuentaActual: string | null = null

async function cargarCuenta(id: string) {
  try {
    await abrir(id)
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
        cerrarViaje()
        useSesion.getState().salir()
        useSesion.setState({ carga: 'lista' })
        return
      }
      // Supabase repite el aviso al volver a la pestaña y al renovar la sesión: no hay que recargar.
      if (id === cuentaActual) return
      cuentaActual = id
      cerrarViaje()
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
  await abrir(id)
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
  await guardarAntesDeSalir()
  cuentaActual = null
  cerrarViaje()
  try {
    const sb = await obtenerCliente()
    await sb.auth.signOut({ scope: 'local' })
  } finally {
    useSesion.getState().salir()
    useSesion.setState({ carga: 'lista' })
  }
}
