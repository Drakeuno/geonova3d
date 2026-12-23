import type { SupabaseClient } from '@supabase/supabase-js'

// Con dirección de servidor, el juego usa cuentas reales; sin ella, es la demo de siempre. La
// biblioteca de Supabase se descarga solo en el primer caso.

export const MODO_SERVIDOR = Boolean(import.meta.env.VITE_SUPABASE_URL)

type Cliente = SupabaseClient<any, 'app'> // eslint-disable-line @typescript-eslint/no-explicit-any

let cliente: Promise<Cliente> | null = null

export function obtenerCliente(): Promise<Cliente> {
  cliente ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(import.meta.env.VITE_SUPABASE_URL!, import.meta.env.VITE_SUPABASE_CLAVE!, {
      db: { schema: 'app' },
      auth: {
        // La sesión dura lo que la pestaña: en los computadores del laboratorio, cerrar la ventana
        // basta para que la siguiente persona no quede en la cuenta de otra.
        storage: window.sessionStorage,
        storageKey: 'gn3d_cuenta',
        flowType: 'pkce',
      },
    }),
  )
  // Si la descarga falla (sin red), el próximo intento parte de nuevo.
  cliente.catch(() => {
    cliente = null
  })
  return cliente
}
