import auditoriaJson from '../../public/datos/auditoria.json'
import { esquemaAuditoria, estacionesAuditoria, type DatosAuditoria } from '@/datos/auditoria'
import type { Parametros, PielActo2 } from '@/datos/parametros'
import type { Tramo } from '@/motor/cooperativa'
import { pendientePct } from '@/motor/desniveles'
import { cotaVerdaderaMm, estacionesDelEje, leerEscenario, type Escenario, type LecturaPlanificada } from '@/motor/escenarios'
import { rangoDesdeParametros, type RangoLectura } from '@/motor/lecturas'
import { registrarFila, registroVacio, type RegistroLibreta } from '@/motor/libreta'
import { formatearMm, formatearNumero } from '@/motor/numeros'
import { claveTramo, emparejar, puntosDeLibreta } from './comunes'
import { partesDelIntento } from './contexto'
import { configMision, opcionesDelIntento } from './definiciones'
import { cierreDelCircuito } from './m12'
import { perfilDesdeLibreta, planillaEsperada } from './m13'
import { CASAS_CERO_COTA, lineaSeguridadMm, PUNTOS_AGUA, PUNTOS_PEHUEN } from './m21'
import { datosEstanque, PUNTO_ESTANQUE, VIVIENDAS_2_2 } from './m22'
import { desplazamientoDelEvento, prepararSesion } from './m23'
import { claveMarca, prepararAuditoria } from './m31'
import { MATERIALES_3_2 } from './m32'
import { PARTE_CIRCUITO, PARTE_PERFIL, tramosDelEje } from './m33'
import { perfilVacio, type EntradasCompensacion, type EntradasPerfil, type Formulario, type IdMisionJugable } from './tipos'

// Solo para pruebas (vitest y recorridos en el navegador): resuelve bien cualquier misión a partir de su
// semilla, escribiendo lo mismo que escribiría un estudiante. La aplicación no lo importa.

export interface Solucion {
  /** Libreta y lecturas por parte de terreno, en orden. */
  libretas: { parte: string; registro: RegistroLibreta; lecturas: LecturaPlanificada[] }[]
  formulario: Formulario
  compensacion: EntradasCompensacion
  perfil: EntradasPerfil
}

export interface TerrenosDePrueba {
  escenario: (id: string, rango: RangoLectura) => Escenario
  auditoria: DatosAuditoria
}

const escenarios = import.meta.glob<unknown>('../../public/datos/escenarios/*.json', { eager: true, import: 'default' })
/** Los terrenos de la demo. */
export const TERRENOS_DEMO: TerrenosDePrueba = {
  escenario: (id, rango) => leerEscenario(escenarios[`../../public/datos/escenarios/${id}.json`], rango),
  auditoria: esquemaAuditoria.parse(auditoriaJson),
}

const m = formatearMm
const pares = (ids: string[]) => ids.slice(1).map((b, i) => [ids[i], b] as const)

/** Libreta con las cuentas bien hechas a partir de lo que se lee en la mira. */
function libretaDe(lecturas: LecturaPlanificada[], pr: RegistroLibreta['pr'], lee: (l: LecturaPlanificada) => number): RegistroLibreta {
  let registro = registroVacio(pr)
  let anterior = 0
  let cota = pr.cotaMm
  lecturas.forEach((l, i) => {
    const lecturaMm = lee(l)
    const base = { estacion: l.estacion, punto: l.punto, tipo: l.tipo, lecturaMm, observaciones: '' }
    const dh = anterior - lecturaMm
    if (l.tipo === 'LA') cota += dh
    registro = registrarFila(registro, l.tipo === 'LT' ? { ...base, distanciaM: null, desnivelMm: null, cotaMm: null } : { ...base, distanciaM: l.distanciaM!, desnivelMm: dh, cotaMm: cota }, i)
    anterior = lecturaMm
  })
  return registro
}

export function resolverMision(id: IdMisionJugable, semilla: number, parametros: Parametros, terrenos: TerrenosDePrueba, piel?: PielActo2, encuentro?: Tramo): Solucion {
  // 2.3: el tramo del encuentro; sin él, el A con la otra cuadrilla simulada.
  const tramo = encuentro ?? 'A'
  const rango = rangoDesdeParametros(parametros.lectura)
  const config = configMision(id, opcionesDelIntento(parametros, { piel }, tramo))
  const escenario = terrenos.escenario(config.escenario, rango)
  const prep = config.etapa === 'cooperativa' ? prepararSesion(escenario, rango, semilla, encuentro ? ['A', 'B'] : ['A'], parametros.errorGroseroMm) : null
  const libretas = partesDelIntento(config, escenario, rango, semilla, prep, tramo).map((p) => ({
    parte: p.id,
    lecturas: p.lecturas,
    registro: libretaDe(p.lecturas, p.pr, (l) => l.verdaderaMm + (prep ? desplazamientoDelEvento(prep, tramo, l) : 0)),
  }))
  const s: Solucion = { libretas, formulario: {}, compensacion: {}, perfil: perfilVacio() }

  const lib = libretas[0] && puntosDeLibreta(emparejar(libretas[0].registro, libretas[0].lecturas), libretas[0].registro.pr)
  const cota = (p: string) => lib.get(p)!.cotaMm
  const distancia = (a: string, b: string) => lib.get(b)!.distanciaAcumuladaM - lib.get(a)!.distanciaAcumuladaM
  const compensar = (l: (typeof libretas)[number]) =>
    Object.fromEntries(
      cierreDelCircuito(l.registro, l.lecturas, parametros.toleranciaCierre.coeficienteMm).compensados.map((p) => [p.punto, { correccion: String(p.correccionMm), cota: m(p.cotaCompensadaMm) }]),
    )
  const planilla = (l: (typeof libretas)[number]) => planillaEsperada(perfilDesdeLibreta(l.registro, l.lecturas, estacionesDelEje(escenario).map((e) => e.id)))
  const dibujar = (l: (typeof libretas)[number]): EntradasPerfil => {
    const filas = planilla(l)
    return {
      filas: Object.fromEntries(
        filas.map((e) => [e.id, { progresiva: String(e.progresivaM), cota: m(e.cotaMm), parcial: e.parcialMm === null ? '' : m(e.parcialMm), acumulado: m(e.acumuladoMm) }]),
      ),
      escalaH: String(parametros.perfil.escalaHorizontal),
      escalaV: String(parametros.perfil.escalaVertical),
      planoComparacion: m(Math.floor((Math.min(...filas.map((e) => e.cotaMm)) - 1) / 1000) * 1000),
      ejeX: 'progresiva',
      ejeY: 'cota',
      titulo: 'Perfil longitudinal del sendero',
    }
  }

  switch (config.etapa) {
    case 'ninguna':
      break
    case 'compensacion':
      s.compensacion = compensar(libretas[0])
      break
    case 'perfil':
      s.perfil = dibujar(libretas[0])
      break
    case 'decision-agua': {
      const p = pendientePct(cota('F') - cota('V4'), distancia('F', 'V4'))
      s.formulario = {
        ...Object.fromEntries(pares(PUNTOS_AGUA).map(([a, b]) => [claveTramo('dh', a, b), m(cota(b) - cota(a))])),
        'cota:F': m(cota('F')),
        'cota:V4': m(cota('V4')),
        dist: String(distancia('F', 'V4')),
        pendiente: formatearNumero(p, 3),
        decision: p >= parametros.acto2.pendienteMinimaGravedadPct ? 'gravedad' : 'bombeo',
        justificacion: 'La decisión sale de comparar la pendiente medida con la mínima para escurrir.',
      }
      break
    }
    case 'decision-pehuen': {
      const tramos = pares(PUNTOS_PEHUEN).map(([a, b]) => [a, b, pendientePct(cota(b) - cota(a), distancia(a, b))] as const)
      const maxima = parametros.acto2.pendienteMaximaTransitablePct
      s.formulario = {
        ...Object.fromEntries(
          tramos.flatMap(([a, b, p]) => [
            [claveTramo('dh', a, b), m(cota(b) - cota(a))],
            [claveTramo('p', a, b), formatearNumero(p, 3)],
            [claveTramo('excede', a, b), Math.abs(p) > maxima ? 'si' : 'no'],
          ]),
        ),
        decision: tramos.some(([, , p]) => Math.abs(p) > maxima) ? 'no-transitable' : 'transitable',
        justificacion: 'La decisión sale de comparar cada tramo con la pendiente máxima transitable.',
      }
      break
    }
    case 'decision-cero-cota': {
      const linea = lineaSeguridadMm({ escenario })
      s.formulario = {
        ...Object.fromEntries(
          CASAS_CERO_COTA.flatMap((c) => [
            [`cota:${c}`, m(cota(c))],
            [`margen:${c}`, m(cota(c) - linea)],
            [`bajo:${c}`, cota(c) < linea ? 'si' : 'no'],
          ]),
        ),
        justificacion: 'Las casas bajo la línea de seguridad se deben trasladar o proteger.',
      }
      break
    }
    case 'detective': {
      const { radierPlanoMm, alturaTorreMm } = datosEstanque({ escenario })
      const estanque = cota(PUNTO_ESTANQUE) + alturaTorreMm
      const optima = Math.max(...VIVIENDAS_2_2.map(cota)) + parametros.acto2.presionMinimaMca * 1000
      s.formulario = {
        [`cota:${PUNTO_ESTANQUE}`]: m(cota(PUNTO_ESTANQUE)),
        dif: m(radierPlanoMm - cota(PUNTO_ESTANQUE)),
        alterado: 'si',
        cotaEstanque: m(estanque),
        ...Object.fromEntries(VIVIENDAS_2_2.flatMap((v) => [[`cota:${v}`, m(cota(v))], [`presion:${v}`, m(estanque - cota(v))]])),
        cotaOptima: m(optima),
        cotaPropuesta: m(optima),
        justificacion: 'El radier real está más abajo que en el plano: hay que subir el estanque.',
      }
      break
    }
    case 'cooperativa':
      s.formulario = {
        tramo: prep!.evento.tramo,
        estacion: prep!.estacionDelEvento,
        causa: prep!.evento.causa,
        cotaComun: m(cotaVerdaderaMm(escenario, 'M')),
        procedimiento: 'Repetimos la postura con problemas y adoptamos la cota del tramo que cierra.',
      }
      break
    case 'auditoria':
      s.formulario = Object.fromEntries(
        prepararAuditoria(estacionesAuditoria(terrenos.auditoria), rango, semilla, parametros.errorGroseroMm).errores.map((e) => [
          claveMarca(e.fila, e.columna),
          e.columna === 'distanciaAcumuladaM' ? String(e.valorCorrecto).replace('.', ',') : m(e.valorCorrecto),
        ]),
      )
      break
    case 'asamblea':
      s.formulario = Object.fromEntries(MATERIALES_3_2.map((x) => [`listo:${x}`, 'si']))
      break
    case 'integrador': {
      const perfil = libretas.find((l) => l.parte === PARTE_PERFIL)!
      const filas = planilla(perfil)
      const tramos = tramosDelEje({ escenario }).map(([a, b], i) => [a, b, pendientePct(filas[i + 1].cotaMm - filas[i].cotaMm, filas[i + 1].progresivaM - filas[i].progresivaM)] as const)
      const critico = tramos.find(([, , p]) => Math.abs(p) > parametros.acto2.pendienteMaximaTransitablePct)
      s.compensacion = compensar(libretas.find((l) => l.parte === PARTE_CIRCUITO)!)
      s.perfil = dibujar(perfil)
      s.formulario = {
        ...Object.fromEntries(tramos.map(([a, b, p]) => [claveTramo('p', a, b), formatearNumero(p, 3)])),
        tramoCritico: critico ? `${critico[0]}|${critico[1]}` : 'ninguno',
        tituloInforme: 'Informe técnico: nivelación del sendero principal del cerro Ñielol',
        conclusiones:
          'El circuito cierra dentro de la tolerancia y se compensó en proporción a las distancias. El tramo crítico no cumple el criterio de accesibilidad: se recomienda una rampa con descansos.',
      }
    }
  }
  return s
}
