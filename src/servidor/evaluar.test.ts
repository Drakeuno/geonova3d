import { describe, expect, it } from 'vitest'
import parametrosJson from '../../public/datos/parametros.json'
import campusJson from '../../public/datos/escenarios/campus-uct.json'
import conduccionJson from '../../public/datos/escenarios/rural-conduccion.json'
import { esquemaParametros, PIELES_ACTO2, type PielActo2 } from '@/datos/parametros'
import auditoriaJson from '../../public/datos/auditoria.json'
import nielolJson from '../../public/datos/escenarios/nielol.json'
import { esquemaAuditoria, estacionesAuditoria } from '@/datos/auditoria'
import { claveMarca, prepararAuditoria } from '@/misiones/m31'
import { crearRng, derivarSemilla } from '@/motor/azar'
import { cotaVerdaderaMm, leerEscenario, planificarRecorrido, type LecturaPlanificada } from '@/motor/escenarios'
import { rangoDesdeParametros } from '@/motor/lecturas'
import { corregirEnLineaNueva, registrarFila, registroVacio, tacharCelda, type RegistroLibreta } from '@/motor/libreta'
import { formatearMm } from '@/motor/numeros'
import { cotaDeM, desplazamientoDelEvento, prepararSesion } from '@/misiones/m23'
import { resolverMision, TERRENOS_DEMO, type Solucion } from '@/misiones/solucionDePrueba'
import { configMision, MISIONES_JUGABLES } from '@/misiones/definiciones'
import type { IdMisionJugable } from '@/misiones/tipos'
import { evaluar } from './motorEntregar'
import { registroDesdeServidor, type FilaServidor } from './formas'

// La función `entregar` evalúa solo con lo guardado en la base. Aquí, con la misma forma en que la base
// lo entrega.

const parametros = esquemaParametros.parse(parametrosJson)
const rango = rangoDesdeParametros(parametros.lectura)
const campus = leerEscenario(campusJson, rango)
const nielol = leerEscenario(nielolJson, rango)
const conduccion = leerEscenario(conduccionJson, rango)

/** Libreta guardada con las cuentas bien hechas; `error` cambia una lectura. */
function filas(lecturas: LecturaPlanificada[], cotaPr: number, parte: string, lee = (l: LecturaPlanificada, _i: number) => l.verdaderaMm): FilaServidor[] {
  let anterior = 0
  let cota = cotaPr
  return lecturas.map((l, i) => {
    const lectura = lee(l, i)
    const dh = anterior - lectura
    if (l.tipo === 'LA') cota += dh
    anterior = lectura
    return {
      id: `${parte}-${i + 1}`, parte, numero: i + 1, estacion: l.estacion, punto: l.punto, tipo: l.tipo, lectura_mm: lectura,
      distancia_m: l.tipo === 'LA' ? l.distanciaM! : null, desnivel_mm: l.tipo === 'LA' ? dh : null, cota_mm: l.tipo === 'LA' ? cota : null,
      observaciones: '', corrige_a: null, en: i, tachaduras: [],
    }
  })
}
/** Como lo arma `app.datos_entrega`: la 3.1 y la 3.2 llevan solo los puntos de cota conocida. */
function terrenoDe(id: IdMisionJugable, piel: PielActo2) {
  const e = TERRENOS_DEMO.escenario(configMision(id, { piel }).escenario, rango)
  return id === '3.1' || id === '3.2' ? { escenario: e.escenario, puntos: e.puntos.filter((p) => p.pr) } : e
}
const datos = (mision_id: IdMisionJugable, f: FilaServidor[], estado: object = {}, semilla = 424242, piel: PielActo2 | null = null) => ({
  huella: 'x',
  parametros: parametrosJson,
  terreno: terrenoDe(mision_id, piel ?? 'red-del-agua'),
  auditoria: mision_id === '3.1' || mision_id === '3.2' ? auditoriaJson : null,
  intento: { id: 'i1', mision_id, numero: 1, semilla, piel, estado, filas: f, borradores: {} },
})
const lecturas11 = planificarRecorrido(campus, '1.1', rango, crearRng(424242))
const pr11 = cotaVerdaderaMm(campus, lecturas11[0].punto)

describe('evaluar una entrega en el servidor', () => {
  it('1.1 bien hecha: aprueba y calcula la recompensa', () => {
    const r = evaluar(datos('1.1', filas(lecturas11, pr11, '_')))
    expect(r).toMatchObject({ tipo: 'evaluada', evaluacionDocente: false, evaluacion: { aprobada: true, desempeno: { lecturasExactas: 2 } } })
    expect(r.tipo === 'evaluada' && r.recompensa.map((m) => [m.tipo, m.xp])).toEqual([
      ['mision', parametros.xp.porInsignia.bronce],
      ['lecturas-exactas', 2 * parametros.xp.lecturaExacta],
      ['bonus-primera-sin-errores', parametros.xp.bonusPrimeraSinErrores],
    ])
  })

  it('1.1 con una lectura mala: rechaza y no hay recompensa', () => {
    const r = evaluar(datos('1.1', filas(lecturas11, pr11, '_', (l, i) => l.verdaderaMm + (i === 1 ? 40 : 0))))
    expect(r).toMatchObject({ tipo: 'evaluada', evaluacion: { aprobada: false }, recompensa: [] })
  })

  it('la semilla es la guardada: las lecturas de otro intento no sirven', () => {
    const r = evaluar(datos('1.1', filas(lecturas11, pr11, '_'), {}, 7))
    expect(r.tipo === 'evaluada' && r.evaluacion.desempeno.lecturasExactas).toBe(0)
  })

  it('libreta vacía: se bloquea sin evaluar', () => {
    expect(evaluar(datos('1.1', []))).toMatchObject({ tipo: 'bloqueada' })
  })

  it('3.2: con los materiales listos pasa al docente; sin ellos se bloquea', () => {
    const listo = Object.fromEntries(['perfil', 'libreta', 'presentacion', 'ensayo'].map((m) => [`listo:${m}`, 'si']))
    expect(evaluar(datos('3.2', [], { formularios: { _: listo } }))).toMatchObject({ tipo: 'evaluada', evaluacionDocente: true, evaluacion: { aprobada: true } })
    expect(evaluar(datos('3.2', []))).toMatchObject({ tipo: 'bloqueada' })
  })

  it('2.3 con la cuadrilla simulada: aprueba con el diagnóstico correcto y no con otro', () => {
    for (const semilla of [1, 2, 3, 4]) {
      const prep = prepararSesion(conduccion, rango, semilla, ['A'], parametros.errorGroseroMm)
      const lecturas = prep.lecturas.A
      const f = filas(lecturas, cotaVerdaderaMm(conduccion, lecturas[0].punto), 'a', (l) => l.verdaderaMm + desplazamientoDelEvento(prep, 'A', l))
      const registro = registroDesdeServidor(f, 'a', { punto: lecturas[0].punto, cotaMm: cotaVerdaderaMm(conduccion, lecturas[0].punto) })
      expect(cotaDeM(registro, lecturas)).not.toBeNull()
      const formulario = {
        tramo: prep.evento.tramo as string,
        estacion: prep.estacionDelEvento,
        causa: prep.evento.causa,
        cotaComun: formatearMm(cotaVerdaderaMm(conduccion, 'M')),
        procedimiento: 'Repetimos la postura con problemas y comparamos ida y vuelta de cada tramo.',
      }
      const r = evaluar(datos('2.3', f, { formularios: { A: formulario } }, semilla))
      expect(r.tipo === 'evaluada' && r.evaluacion.criterios.filter((c) => !c.ok)).toEqual([])
      const otro = { ...formulario, tramo: formulario.tramo === 'A' ? 'B' : 'A' }
      expect(evaluar(datos('2.3', f, { formularios: { A: otro } }, semilla))).toMatchObject({ evaluacion: { aprobada: false, motivo: 'tramo' } })
    }
  })
})

describe('las nueve misiones, bien resueltas y guardadas en la base', () => {
  const guardada = (sol: Solucion, mision: string) =>
    sol.libretas.flatMap(({ parte, registro }) =>
      registro.filas.map((f): FilaServidor => ({
        id: `${parte}-${f.numero}`, parte: mision === '2.3' ? 'a' : parte, numero: f.numero, estacion: f.estacion, punto: f.punto, tipo: f.tipo, lectura_mm: f.lecturaMm,
        distancia_m: f.distanciaM, desnivel_mm: f.desnivelMm, cota_mm: f.cotaMm, observaciones: '', corrige_a: null, en: f.numero, tachaduras: [],
      })),
    )
  const casos = MISIONES_JUGABLES.flatMap((id) => (id === '2.1' ? PIELES_ACTO2 : [null]).map((piel) => ({ id, piel })))
  it.each(casos)('$id ($piel)', ({ id, piel }) => {
    for (const semilla of [3, 424242, 2_000_000_011]) {
      const sol = resolverMision(id, semilla, parametros, TERRENOS_DEMO, piel ?? undefined)
      const estado = { compensacion: sol.compensacion, perfil: sol.perfil, formularios: { [id === '2.3' ? 'A' : '_']: sol.formulario } }
      const r = evaluar(datos(id, guardada(sol, id), estado, semilla, piel))
      expect(r.tipo === 'bloqueada' ? r.motivos : r.evaluacion.criterios.filter((c) => !c.ok)).toEqual([])
      expect(r).toMatchObject({ evaluacionDocente: id === '3.2' || id === '3.3' })
    }
  })
})

describe('2.3 entre dos cuadrillas reales', () => {
  const lado = (semilla: number, tramo: 'A' | 'B') => {
    const sol = resolverMision('2.3', semilla, parametros, TERRENOS_DEMO, undefined, tramo)
    const { registro } = sol.libretas[0]
    const f = registro.filas.map((x): FilaServidor => ({
      id: `${tramo}-${x.numero}`, parte: tramo.toLowerCase(), numero: x.numero, estacion: x.estacion, punto: x.punto, tipo: x.tipo, lectura_mm: x.lecturaMm,
      distancia_m: x.distanciaM, desnivel_mm: x.desnivelMm, cota_mm: x.cotaMm, observaciones: '', corrige_a: null, en: x.numero, tachaduras: [],
    }))
    return { sol, f }
  }
  const entrega = (semilla: number, tramo: 'A' | 'B', companero: object | null) => {
    const { sol, f } = lado(semilla, tramo)
    const d = datos('2.3', f, { formularios: { [tramo]: sol.formulario } }, semilla)
    return evaluar({ ...d, intento: { ...d.intento, encuentro: { tramo } }, companero })
  }
  const visto = (semilla: number, tramo: 'A' | 'B', cambios = {}) => {
    const { sol, f } = lado(semilla, tramo)
    return { nombre: 'Antonia', cuadrilla: 'Dos', vigentes: f.length, abandono: false, filas: f, formulario: sol.formulario, ...cambios }
  }

  it('cada una entrega su tramo y aprueba si las dos resolvieron lo mismo', () => {
    for (const semilla of [3, 4, 5, 424242]) {
      for (const [mio, otro] of [['A', 'B'], ['B', 'A']] as const) {
        const r = entrega(semilla, mio, visto(semilla, otro))
        expect(r.tipo === 'bloqueada' ? r.motivos : r.evaluacion.criterios.filter((c) => !c.ok)).toEqual([])
      }
    }
  })
  it('sin la otra cuadrilla, o con su tramo a medias, no se evalúa', () => {
    expect(entrega(3, 'A', null)).toMatchObject({ tipo: 'bloqueada' })
    const { f } = lado(3, 'B')
    expect(entrega(3, 'A', visto(3, 'B', { filas: f.slice(0, 5) }))).toMatchObject({ tipo: 'bloqueada' })
  })
  it('si no acuerdan la cota, no aprueba', () => {
    const { sol } = lado(3, 'B')
    expect(entrega(3, 'A', visto(3, 'B', { formulario: { ...sol.formulario, cotaComun: '90,000' } }))).toMatchObject({ evaluacion: { aprobada: false, motivo: 'acuerdo' } })
    expect(entrega(3, 'A', visto(3, 'B', { formulario: {} }))).toMatchObject({ evaluacion: { aprobada: false, motivo: 'acuerdo' } })
  })
})

describe('misiones sin libreta o con dos', () => {
  it('3.1: corregir los 5 errores sembrados con esa semilla aprueba; con 4, no', () => {
    const a = prepararAuditoria(estacionesAuditoria(esquemaAuditoria.parse(auditoriaJson)), rango, 424242, parametros.errorGroseroMm)
    const marcas = Object.fromEntries(
      a.errores.map((e) => {
        const v = a.correcta[e.fila][e.columna]!
        return [claveMarca(e.fila, e.columna), e.columna === 'distanciaAcumuladaM' ? String(v) : formatearMm(v)]
      }),
    )
    expect(evaluar(datos('3.1', [], { formularios: { _: marcas } }))).toMatchObject({ tipo: 'evaluada', evaluacion: { aprobada: true } })
    const cuatro = Object.fromEntries(Object.entries(marcas).slice(1))
    expect(evaluar(datos('3.1', [], { formularios: { _: cuatro } }))).toMatchObject({ evaluacion: { aprobada: false, motivo: 'deteccion' } })
  })

  it('3.3: lee sus dos libretas por separado, cada una con sus lecturas', () => {
    const parte = (id: string) => {
      const lecturas = planificarRecorrido(nielol, `3.3-${id}`, rango, crearRng(derivarSemilla(424242, id)))
      return filas(lecturas, cotaVerdaderaMm(nielol, lecturas[0].punto), id)
    }
    const motivos = (f: FilaServidor[]) => {
      const r = evaluar(datos('3.3', f))
      return r.tipo === 'bloqueada' ? r.motivos.join(' ') : ''
    }
    expect(motivos(parte('circuito'))).toMatch(/^Perfil: la libreta no tiene filas$/i)
    // Con las dos completas, lo que falta es la compensación y la planilla.
    expect(motivos([...parte('perfil'), ...parte('circuito')])).not.toMatch(/libreta|recorrido/)
    expect(motivos([...parte('perfil'), ...parte('circuito')])).not.toBe('')
  })
})

describe('libreta leída de la base', () => {
  it('queda igual que la escrita en el navegador, con su corrección y su tachadura', () => {
    const base = { estacion: 'E1', distanciaM: null, desnivelMm: null, cotaMm: null, observaciones: '' }
    const pr = { punto: 'PR-1', cotaMm: 100000 }
    let local: RegistroLibreta = registroVacio(pr)
    local = registrarFila(local, { ...base, punto: 'PR-1', tipo: 'LT', lecturaMm: 1598 }, 1)
    local = registrarFila(local, { ...base, punto: 'P1', tipo: 'LA', lecturaMm: 1611, distanciaM: 31 }, 2)
    local = corregirEnLineaNueva(local, 'f2', { ...base, punto: 'P1', tipo: 'LA', lecturaMm: 1161, distanciaM: 31 }, 3)
    local = tacharCelda(local, 'f1', 'lecturaMm', 1597, 4)
    local = tacharCelda(local, 'f1', 'lecturaMm', 1599, 5)
    const comun = { parte: '_', estacion: 'E1', desnivel_mm: null, cota_mm: null, observaciones: '', tachaduras: [] }
    const guardada: FilaServidor[] = [
      { ...comun, id: 'c', numero: 3, punto: 'P1', tipo: 'LA', lectura_mm: 1161, distancia_m: 31, corrige_a: 'b', en: 3 },
      { ...comun, id: 'a', numero: 1, punto: 'PR-1', tipo: 'LT', lectura_mm: 1598, distancia_m: null, corrige_a: null, en: 1,
        tachaduras: [{ campo: 'lecturaMm', valor_anterior: 1598, valor_nuevo: 1597, en: 4 }, { campo: 'lecturaMm', valor_anterior: 1597, valor_nuevo: 1599, en: 5 }] },
      { ...comun, id: 'b', numero: 2, punto: 'P1', tipo: 'LA', lectura_mm: 1611, distancia_m: 31, corrige_a: null, en: 2 },
    ]
    expect(registroDesdeServidor(guardada, '_', pr)).toEqual(local)
  })
})
