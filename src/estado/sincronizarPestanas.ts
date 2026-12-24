import { useJuego } from './juego'
import { unirRegistros, useLibretas } from './libretas'
import { useAjustes } from './parametros'
import { useViaje } from './viaje'

// Dos pestañas del mismo navegador comparten el almacenamiento local, pero cada una tiene su copia en
// memoria. Si una escribe, la otra relee lo guardado: así no se pisan (2.3 con dos ventanas, o un
// estudiante que abre la misión dos veces, o el panel docente que ajusta parámetros en otra pestaña).
// Entre que una escribe y la otra relee hay un instante; en las libretas, además, nunca se pierden filas.

const ALMACENES = {
  gn3d_libretas_v1: useLibretas,
  gn3d_viaje_v1: useViaje,
  gn3d_juego_v1: useJuego,
  gn3d_parametros_v1: useAjustes,
} as const

/** Si la otra pestaña guardó una copia con menos filas que la nuestra, se vuelve a guardar completa. */
function reponerFilas(guardado: string | null) {
  if (!guardado) return
  const registros = JSON.parse(guardado).state?.registros ?? {}
  if (unirRegistros(registros, useLibretas.getState().registros) !== registros) useLibretas.setState({})
}

export function sincronizarPestanas() {
  if (typeof window === 'undefined') return
  window.addEventListener('storage', (e) => {
    const almacen = e.key ? ALMACENES[e.key as keyof typeof ALMACENES] : undefined
    if (!almacen) return
    void almacen.persist.rehydrate()
    if (almacen === useLibretas) reponerFilas(e.newValue)
  })
}
