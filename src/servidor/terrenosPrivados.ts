import { esquemaAuditoria, estacionesAuditoria } from '@/datos/auditoria'
import { PIELES_ACTO2, type Parametros } from '@/datos/parametros'
import { MISIONES_JUGABLES } from '@/misiones/definiciones'
import { PUNTOS_PEHUEN } from '@/misiones/m21'
import { prepararAuditoria } from '@/misiones/m31'
import { resolverMision, type TerrenosDePrueba } from '@/misiones/solucionDePrueba'
import type { Formulario } from '@/misiones/tipos'
import type { Rng } from '@/motor/azar'
import { distanciaEntre, leerEscenario, type Escenario } from '@/motor/escenarios'
import { rangoDesdeParametros } from '@/motor/lecturas'

// Terrenos de las cuentas reales. Los de `public/datos` son públicos (demo y repositorio), así que sus
// cotas son respuestas a la vista. Aquí se genera una variante: mismos lugares, distancias y decisiones,
// con otras cotas. Lo usa `pnpm terrenos`; el resultado va a la base y nunca al repositorio.

/** Cuánto puede subir o bajar cada punto, en mm. */
const VARIACION_MM = 180
/** Holgura mínima respecto de un límite: la decisión no puede depender de un error de lectura. */
const HOLGURA_PENDIENTE_PCT = 0.3
const HOLGURA_COTA_M = 0.03
const SEMILLAS_DE_PRUEBA = [1, 424242, 999_999_999]

export interface Terrenos {
  escenarios: Record<string, unknown>
  auditoria: unknown
}

const mover = (cota: number, rng: Rng) => Math.round(cota * 1000 + (rng() * 2 - 1) * VARIACION_MM) / 1000

/** Las elecciones de cada misión (decisión, qué tramo excede, qué casa queda bajo la línea…). */
const elecciones = (f: Formulario) =>
  JSON.stringify(Object.entries(f).filter(([k]) => /^(decision|alterado|excede|bajo|tramoCritico)/.test(k)).sort())

/** Tramos o casas que pasan el límite que decide la misión. Null si alguno queda demasiado cerca de él. */
function pasanElLimite(e: Escenario, p: Parametros): string | null {
  const cota = (id: string) => e.puntos.find((x) => x.id === id)!.cota
  const enFila = e.sendero?.eje ?? (e.escenario === 'rural-pehuen' ? PUNTOS_PEHUEN : [])
  const pendientes = enFila.slice(1).map((b, i) => {
    const exceso = (Math.abs(cota(b) - cota(enFila[i])) / distanciaEntre(e, enFila[i], b)) * 100 - p.acto2.pendienteMaximaTransitablePct
    return { id: b, exceso, holgura: HOLGURA_PENDIENTE_PCT }
  })
  const linea = e.datos.lineaSeguridad
  const casas = linea === undefined ? [] : e.puntos.filter((x) => !x.pr).map((x) => ({ id: x.id, exceso: linea - x.cota, holgura: HOLGURA_COTA_M }))
  const todos = [...pendientes, ...casas]
  return todos.some((x) => Math.abs(x.exceso) < x.holgura) ? null : todos.filter((x) => x.exceso > 0).map((x) => x.id).join()
}

/**
 * `rng` debe ser azar del sistema, no una semilla: este código es público, y con una semilla bastaría abrir
 * una misión para despejarla y calcular los demás terrenos.
 */
export function variarTerrenos(base: Terrenos, parametros: Parametros, rng: Rng): Terrenos {
  const rango = rangoDesdeParametros(parametros.lectura)
  const originales = Object.fromEntries(Object.entries(base.escenarios).map(([id, json]) => [id, leerEscenario(json, rango)]))
  const auditoriaOriginal = esquemaAuditoria.parse(base.auditoria)
  const deBase: TerrenosDePrueba = { escenario: (id) => originales[id], auditoria: auditoriaOriginal }

  const intentar = <T>(que: string, probar: () => T | null): T => {
    for (let i = 0; i < 20_000; i++) {
      const r = probar()
      if (r) return r
    }
    throw new Error(`No se encontró una variante válida de ${que}`)
  }
  const variantes: Record<string, Escenario> = {}
  for (const [id, e] of Object.entries(originales)) {
    variantes[id] = intentar(id, () => {
      const v = { ...e, puntos: e.puntos.map((p) => (p.pr ? p : { ...p, cota: mover(p.cota, rng) })) }
      try {
        return pasanElLimite(leerEscenario(v, rango), parametros) === pasanElLimite(e, parametros) ? v : null
      } catch {
        return null // Alguna postura no alcanza a leer sus puntos con la mira.
      }
    })
  }
  const auditoria = intentar('la auditoría', () => {
    const v = { ...auditoriaOriginal, estaciones: auditoriaOriginal.estaciones.map((x) => ({ ...x, cota: mover(x.cota, rng) })) }
    try {
      SEMILLAS_DE_PRUEBA.forEach((s) => prepararAuditoria(estacionesAuditoria(v), rango, s, parametros.errorGroseroMm))
      return v
    } catch {
      return null
    }
  })

  // Las misiones siguen siendo las mismas: se resuelven, y con las mismas decisiones que en la demo.
  const nuevos: TerrenosDePrueba = { escenario: (id) => variantes[id], auditoria }
  for (const id of MISIONES_JUGABLES) {
    for (const piel of id === '2.1' ? PIELES_ACTO2 : [undefined]) {
      for (const s of SEMILLAS_DE_PRUEBA) {
        const [a, b] = [deBase, nuevos].map((t) => elecciones(resolverMision(id, s, parametros, t, piel).formulario))
        if (id !== '3.1' && a !== b) throw new Error(`La variante cambia la decisión de la ${id}`)
      }
    }
  }
  return { escenarios: variantes, auditoria }
}

/** Cotas verdaderas, para el docente. */
export function tablaDeCotas(t: Terrenos): string {
  const fila = (id: string, cota: number) => `| ${id} | ${cota.toFixed(3).replace('.', ',')} |`
  const tabla = (titulo: string, puntos: { id: string; cota: number }[]) => `## ${titulo}\n\n| Punto | Cota (m) |\n|---|---|\n${puntos.map((p) => fila(p.id, p.cota)).join('\n')}\n`
  return [
    ...Object.entries(t.escenarios as Record<string, Escenario>).map(([id, e]) => tabla(`${e.nombre ?? id} (${id})`, e.puntos)),
    tabla('Perfil de la contratista (3.1)', esquemaAuditoria.parse(t.auditoria).estaciones),
  ].join('\n')
}
