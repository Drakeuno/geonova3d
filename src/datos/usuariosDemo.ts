// Quién usa el juego. En la demo (sin servidor) el ingreso solo elige uno de estos perfiles; con
// servidor, la persona sale de su cuenta (servidor/cuentas.ts).

export type Rol = 'estudiante' | 'docente'

export interface Usuario {
  id: string
  nombre: string
  rol: Rol
  cuadrilla?: string
  /** Solo con servidor: el curso del estudiante, o null si aún no se inscribe en ninguno. */
  curso?: { id: string; nombre: string } | null
  /** Solo con servidor: false hasta que confirma que recibió el aviso de privacidad vigente. */
  avisoLeido?: boolean
  /** Solo con servidor: docente a cargo de la protección de datos. */
  contactoDatos?: boolean
}

export interface UsuarioDemo extends Usuario {
  detalle: string
}

export const USUARIOS_DEMO: UsuarioDemo[] = [
  {
    id: 'est-1',
    nombre: 'Camila Reyes',
    rol: 'estudiante',
    detalle: 'Ing. en Construcción · 2° año',
    cuadrilla: 'Cuadrilla 1',
  },
  {
    id: 'doc-1',
    nombre: 'Claudio Gil',
    rol: 'docente',
    detalle: 'Docente responsable · Topografía',
  },
]

export const usuarioPorId = (id: string | null) => USUARIOS_DEMO.find((u) => u.id === id) ?? null

export const rutaInicial = (u: Usuario) => (u.rol === 'docente' ? '/panel' : u.curso === null ? '/curso' : '/viaje')

export const iniciales = (nombre: string) =>
  nombre
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
