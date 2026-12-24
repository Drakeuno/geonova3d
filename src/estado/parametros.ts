import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { cargarParametros, type Parametros } from '@/datos/parametros'
import { aplicarAjustes, type Ajustes } from '@/datos/configuracion'
import { MODO_SERVIDOR } from '@/servidor/cliente'
import { persistencia } from './respaldo'

// Parámetros vigentes: los de `public/datos/parametros.json` con los ajustes que el docente hace
// desde su panel (RF-08). En la demo los ajustes se guardan en este navegador; con servidor, los
// parámetros vigentes de cada curso los entrega la base.

type EstadoCarga = 'inicial' | 'cargando' | 'listo' | 'error'

interface AlmacenParametros {
  estado: EstadoCarga
  /** Los del archivo, sin ajustes. */
  parametros: Parametros | null
  error: string | null
  cargar: () => Promise<void>
}

const useAlmacen = create<AlmacenParametros>()((set, get) => ({
  estado: 'inicial',
  parametros: null,
  error: null,
  cargar: async () => {
    if (get().estado === 'cargando' || get().estado === 'listo') return
    set({ estado: 'cargando', error: null })
    try {
      set({ estado: 'listo', parametros: await cargarParametros() })
    } catch (e) {
      set({ estado: 'error', error: e instanceof Error ? e.message : String(e) })
    }
  },
}))

/** Con servidor: los parámetros del curso que se está jugando, ya con los ajustes de su docente. */
const useDelCurso = create<{ parametros: Parametros | null }>()(() => ({ parametros: null }))
export const fijarParametrosDelCurso = (parametros: Parametros | null) => useDelCurso.setState({ parametros })

interface AlmacenAjustes {
  ajustes: Ajustes
  /** Cuándo se guardaron por última vez (null: nunca, rigen los del archivo). */
  guardadosEn: number | null
  guardar: (ajustes: Ajustes) => void
  restablecer: () => void
}

export const useAjustes = create<AlmacenAjustes>()(
  persist(
    (set) => ({
      ajustes: {},
      guardadosEn: null,
      guardar: (ajustes) => set({ ajustes, guardadosEn: Date.now() }),
      restablecer: () => set({ ajustes: {}, guardadosEn: Date.now() }),
    }),
    { name: 'gn3d_parametros_v1', ...persistencia },
  ),
)

export function useParametros() {
  const almacen = useAlmacen()
  const ajustes = useAjustes((s) => s.ajustes)
  const delCurso = useDelCurso((s) => s.parametros)
  useEffect(() => {
    if (almacen.estado === 'inicial') void almacen.cargar()
  }, [almacen])
  const vigentes = useMemo(() => (almacen.parametros ? aplicarAjustes(almacen.parametros, ajustes) : null), [almacen.parametros, ajustes])
  return {
    estado: almacen.estado,
    error: almacen.error,
    /** Los que usa el juego: archivo + ajustes del docente. */
    parametros: (MODO_SERVIDOR ? delCurso : null) ?? vigentes?.parametros ?? null,
    /** Los del archivo, para mostrar los valores por defecto. */
    base: almacen.parametros,
    ajustes,
    /** Los ajustes guardados no forman parámetros válidos: rigen los del archivo. */
    ajustesInvalidos: vigentes?.invalidos ?? false,
  }
}
