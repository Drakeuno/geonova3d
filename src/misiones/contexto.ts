import type { Parametros } from '@/datos/parametros'
import { crearRng, derivarSemilla } from '@/motor/azar'
import type { Tramo } from '@/motor/cooperativa'
import { cotaVerdaderaMm, planificarRecorrido, type Escenario, type LecturaPlanificada } from '@/motor/escenarios'
import type { RangoLectura } from '@/motor/lecturas'
import type { ModoCalculo, RegistroLibreta } from '@/motor/libreta'
import type { ConfigMision } from './definiciones'
import { cotaDeM, libretaSimulada, otroTramo, resolucionDe, type PreparacionSesion } from './m23'
import type { Formulario, SesionCooperativa } from './tipos'

// Lo que un intento determina por su semilla: sus lecturas y sus libretas. Lo usan la página de la
// misión y la función del servidor que evalúa la entrega, para que las dos vean exactamente lo mismo.

export interface ParteIntento {
  id: string
  recorrido: string
  /** Lecturas verdaderas del intento (dato interno). */
  lecturas: LecturaPlanificada[]
  pr: RegistroLibreta['pr']
}

const prDe = (escenario: Escenario, lecturas: LecturaPlanificada[]) => ({ punto: lecturas[0].punto, cotaMm: cotaVerdaderaMm(escenario, lecturas[0].punto) })

/**
 * Partes de terreno: ninguna (3.1, 3.2), una, o dos (3.3: circuito y perfil). En la 2.3 las lecturas
 * salen de la sesión (`prep`), que cubre ambos tramos.
 */
export function partesDelIntento(config: ConfigMision, escenario: Escenario, rango: RangoLectura, semilla: number, prep: PreparacionSesion | null, tramo: Tramo): ParteIntento[] {
  const varias = config.partes.length > 1
  return config.partes.map(({ id, recorrido }) => {
    const lecturas = prep ? prep.lecturas[tramo] : planificarRecorrido(escenario, recorrido, rango, crearRng(varias ? derivarSemilla(semilla, id) : semilla))
    return { id, recorrido, lecturas, pr: prDe(escenario, lecturas) }
  })
}

/** Modo de cálculo de la libreta que rige en el acto de la misión. */
export const modoDelActo = (parametros: Parametros, acto: number): ModoCalculo =>
  parametros.modoDesnivel[`acto${acto}` as keyof Parametros['modoDesnivel']] ?? 'manual'

/** Libreta completa de la cuadrilla simulada de la 2.3. */
export const registroSimulado = (escenario: Escenario, prep: PreparacionSesion, tramo: Tramo, semilla: number) => {
  const otro = otroTramo(tramo)
  return libretaSimulada(prep.lecturas[otro], prDe(escenario, prep.lecturas[otro]), prep.evento, otro, semilla)
}

/** 2.3 con cuadrilla simulada: su libreta se ve cuando la propia llega a M. */
export function sesionSimulada(escenario: Escenario, prep: PreparacionSesion, tramo: Tramo, semilla: number, propio: RegistroLibreta): SesionCooperativa {
  const llego = cotaDeM(propio, prep.lecturas[tramo]) !== null
  return {
    tramo,
    evento: prep.evento,
    estacionDelEvento: prep.estacionDelEvento,
    companero: { simulado: true, registro: llego ? registroSimulado(escenario, prep, tramo, semilla) : null, lecturas: prep.lecturas[otroTramo(tramo)], resolucion: null },
  }
}

/** 2.3 entre dos cuadrillas reales. `libreta`: la de la otra, que se arma con la cota conocida de su tramo. */
export function sesionReal(
  escenario: Escenario,
  prep: PreparacionSesion,
  tramo: Tramo,
  libreta: ((pr: RegistroLibreta['pr']) => RegistroLibreta) | null,
  formulario: Formulario,
): SesionCooperativa {
  const lecturas = prep.lecturas[otroTramo(tramo)]
  return {
    tramo,
    evento: prep.evento,
    estacionDelEvento: prep.estacionDelEvento,
    companero: { simulado: false, registro: libreta ? libreta(prDe(escenario, lecturas)) : null, lecturas, resolucion: resolucionDe(formulario) },
  }
}
