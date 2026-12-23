/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Dirección de Supabase. Sin ella, el juego funciona como demo (perfiles de prueba, sin cuentas). */
  readonly VITE_SUPABASE_URL?: string
  /** Clave pública (publishable): identifica a la aplicación; los permisos los pone RLS. */
  readonly VITE_SUPABASE_CLAVE?: string
}
