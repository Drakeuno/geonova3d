import { useMemo, useState } from 'react'
import type { Tramo } from '@/motor/cooperativa'
import { mismoNombre } from '@/motor/desniveles'
import { cotaVerdaderaMm, type Escenario, type LecturaPlanificada } from '@/motor/escenarios'
import { calcularRegistro, registrarFila, registroVacio, type DatosFila, type RegistroLibreta } from '@/motor/libreta'
import type { Mm } from '@/motor/numeros'
import { cotaDeM, desplazamientoDelEvento, idaDe, libretaSimulada, otroTramo, PUNTO_ENCUENTRO, resolucionDe, type PreparacionSesion } from '@/misiones/m23'
import type { Formulario, ResolucionPublica, SesionCooperativa } from '@/misiones/tipos'
import { useCanalCooperativo, type EstadoCuadrilla } from './canalCooperativo'

// Estado de la 2.3 visto desde una ventana: la cuadrilla propia, la compañera (simulada o la otra
// ventana) y lo que se confronta en M.

/** Cuadrilla que juega esta ventana. Se guarda por pestaña: dos ventanas, dos cuadrillas. */
export function useTramoVentana(clave: string): [Tramo | null, (t: Tramo | null) => void] {
  const leer = (): Tramo | null => {
    try {
      const v = sessionStorage.getItem(clave)
      return v === 'A' || v === 'B' ? v : null
    } catch {
      return null
    }
  }
  const [tramo, setTramo] = useState<Tramo | null>(leer)
  const guardar = (t: Tramo | null) => {
    try {
      if (t) sessionStorage.setItem(clave, t)
      else sessionStorage.removeItem(clave)
    } catch {
      // Sin almacenamiento por pestaña, vale solo mientras la página esté abierta.
    }
    setTramo(t)
  }
  return [tramo, guardar]
}

/** Con quién se juega: el juego, otra ventana de este equipo u otra cuadrilla del curso (con cuentas). */
export type ModoSesion = 'simulada' | 'ventanas' | 'estudiantes'

const prDe = (escenario: Escenario, lecturas: LecturaPlanificada[]) => ({ punto: lecturas[0].punto, cotaMm: cotaVerdaderaMm(escenario, lecturas[0].punto) })

/** Arma una libreta a partir de las filas que anunció la otra ventana. */
function registroDesdeFilas(pr: RegistroLibreta['pr'], filas: DatosFila[]): RegistroLibreta {
  return filas.reduce((r, f, i) => registrarFila(r, f, i), registroVacio(pr))
}

export interface Companero {
  tramo: Tramo
  simulado: boolean
  /** Hay señal de la otra ventana, o alguien se sumó al encuentro. La simulada siempre está. */
  conectada: boolean
  /** Llegó a su última postura de ida: ya puede leer M. */
  enM: boolean
  /** Su libreta, visible desde la confrontación en M (antes, null). */
  registro: RegistroLibreta | null
  lecturas: LecturaPlanificada[]
  resolucion: ResolucionPublica | null
  /** Con estudiantes reales: quién lleva el otro tramo. */
  quien?: { nombre: string; cuadrilla: string }
  /** Con estudiantes reales: empezó otro intento y ya no terminará este tramo. */
  abandono?: boolean
}

/** La otra cuadrilla según el servidor (`servidor/encuentro.ts`). Sin libreta hasta anotar M. */
export interface CompaneroReal {
  nombre: string
  cuadrilla: string
  vigentes: number
  abandono: boolean
  libreta: ((pr: RegistroLibreta['pr']) => RegistroLibreta) | null
  formulario: Formulario
}

export interface EstadoSesion {
  companero: Companero
  cotaMPropia: Mm | null
  cotaMCompanero: Mm | null
  /** Las dos cuadrillas ya tienen su cota de M: se confrontan. */
  confrontada: boolean
  sesion: SesionCooperativa
  bloqueo: (l: LecturaPlanificada) => string | null
  desplazamiento: (l: LecturaPlanificada) => number
}

interface Opciones {
  activa: boolean
  escenario: Escenario
  prep: PreparacionSesion | null
  tramo: Tramo
  modo: ModoSesion
  /** Con estudiantes reales, la otra cuadrilla (null: aún nadie se suma). */
  real?: CompaneroReal | null
  codigo: string | null
  semilla: number
  registroPropio: RegistroLibreta
  formulario: Formulario
  textoBloqueoM: string
}

export function useEstadoSesion(o: Opciones): EstadoSesion | null {
  const otro = otroTramo(o.tramo)
  const vigentes = calcularRegistro(o.registroPropio).vigentes
  const propio: EstadoCuadrilla | null =
    o.activa && o.modo === 'ventanas'
      ? {
          tramo: o.tramo,
          filas: vigentes.map(({ estacion, punto, tipo, lecturaMm, distanciaM, desnivelMm, cotaMm, observaciones }) => ({
            estacion,
            punto,
            tipo,
            lecturaMm,
            distanciaM,
            desnivelMm,
            cotaMm,
            observaciones,
          })),
          resolucion: resolucionDe(o.formulario),
        }
      : null
  const deLaVentana = useCanalCooperativo(o.activa && o.modo === 'ventanas' ? o.codigo : null, propio)

  const simulada = useMemo(
    () =>
      o.activa && o.prep && o.modo === 'simulada'
        ? libretaSimulada(o.prep.lecturas[otro], prDe(o.escenario, o.prep.lecturas[otro]), o.prep.evento, otro, o.semilla)
        : null,
    [o.activa, o.prep, o.modo, o.escenario, otro, o.semilla],
  )

  if (!o.activa || !o.prep) return null
  const prep = o.prep
  const lecturasPropias = prep.lecturas[o.tramo]
  const lecturasOtro = prep.lecturas[otro]
  const paradaAntesDeM = idaDe(lecturasOtro).length - 1
  const cotaMPropia = cotaDeM(o.registroPropio, lecturasPropias)

  let companero: Companero
  if (o.modo === 'simulada') {
    // La simulada avanza al ritmo de quien juega: llega a M cuando uno llega a su última postura de ida.
    const enM = vigentes.length >= idaDe(lecturasPropias).length - 1
    companero = {
      tramo: otro,
      simulado: true,
      conectada: true,
      enM,
      registro: cotaMPropia !== null ? simulada : null,
      lecturas: lecturasOtro,
      resolucion: null,
    }
  } else if (o.modo === 'estudiantes') {
    const r = o.real ?? null
    companero = {
      tramo: otro,
      simulado: false,
      conectada: r !== null,
      enM: (r?.vigentes ?? 0) >= paradaAntesDeM,
      registro: cotaMPropia !== null && r?.libreta ? r.libreta(prDe(o.escenario, lecturasOtro)) : null,
      lecturas: lecturasOtro,
      resolucion: r ? resolucionDe(r.formulario) : null,
      ...(r && { quien: { nombre: r.nombre, cuadrilla: r.cuadrilla }, abandono: r.abandono }),
    }
  } else {
    const registro = deLaVentana ? registroDesdeFilas(prDe(o.escenario, lecturasOtro), deLaVentana.filas) : null
    companero = {
      tramo: otro,
      simulado: false,
      conectada: deLaVentana !== null,
      enM: (deLaVentana?.filas.length ?? 0) >= paradaAntesDeM,
      registro: cotaMPropia !== null ? registro : null,
      lecturas: lecturasOtro,
      resolucion: deLaVentana?.resolucion ?? null,
    }
  }

  const cotaMCompanero = companero.registro ? cotaDeM(companero.registro, lecturasOtro) : null
  const sesion: SesionCooperativa = {
    tramo: o.tramo,
    evento: prep.evento,
    estacionDelEvento: prep.estacionDelEvento,
    companero: { simulado: companero.simulado, registro: companero.registro, lecturas: lecturasOtro, resolucion: companero.resolucion },
  }
  return {
    companero,
    cotaMPropia,
    cotaMCompanero,
    confrontada: cotaMPropia !== null && cotaMCompanero !== null,
    sesion,
    // M se lee recién cuando las dos cuadrillas llegan (§14).
    bloqueo: (l) => (mismoNombre(l.punto, PUNTO_ENCUENTRO) && !companero.enM ? o.textoBloqueoM : null),
    desplazamiento: (l) => desplazamientoDelEvento(prep, o.tramo, l),
  }
}
