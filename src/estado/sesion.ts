import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { usuarioPorId, type Usuario } from '@/datos/usuariosDemo'
import { MODO_SERVIDOR } from '@/servidor/cliente'

interface Sesion {
  usuarioId: string | null
  /** Cuenta real, leída del servidor (servidor/cuentas.ts). En la demo es siempre null. */
  cuenta: Usuario | null
  /** Con servidor: si ya se sabe quién está. En la demo no hay nada que esperar. */
  carga: 'lista' | 'cargando' | 'error'
  /** Texto más grande y líneas más gruesas, para la sala con proyector. */
  modoProyector: boolean
  /** Demo: elige un perfil de prueba. */
  entrar: (usuarioId: string) => void
  abrirCuenta: (cuenta: Usuario) => void
  salir: () => void
  alternarProyector: () => void
}

export const useSesion = create<Sesion>()(
  persist(
    (set) => ({
      usuarioId: null,
      cuenta: null,
      carga: MODO_SERVIDOR ? 'cargando' : 'lista',
      modoProyector: false,
      entrar: (usuarioId) => set({ usuarioId }),
      abrirCuenta: (cuenta) => set({ cuenta, usuarioId: cuenta.id, carga: 'lista' }),
      salir: () => set({ usuarioId: null, cuenta: null }),
      alternarProyector: () => set((s) => ({ modoProyector: !s.modoProyector })),
    }),
    {
      // Con servidor, quién es la persona no se guarda aquí: lo dice el servidor cada vez.
      name: MODO_SERVIDOR ? 'gn3d_sesion_servidor_v1' : 'gn3d_sesion_v1',
      partialize: ({ usuarioId, modoProyector }) => (MODO_SERVIDOR ? { modoProyector } : { usuarioId, modoProyector }),
    },
  ),
)

/** Quien está usando el juego: la cuenta del servidor o el perfil elegido en la demo. */
export const useUsuario = (): Usuario | null => useSesion((s) => s.cuenta ?? usuarioPorId(s.usuarioId))
