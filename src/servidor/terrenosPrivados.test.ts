import { crearRng } from '@/motor/azar'
import { describe, expect, it } from 'vitest'
import auditoriaJson from '../../public/datos/auditoria.json'
import parametrosJson from '../../public/datos/parametros.json'
import { esquemaParametros } from '@/datos/parametros'
import type { Escenario } from '@/motor/escenarios'
import { tablaDeCotas, variarTerrenos } from './terrenosPrivados'

const archivos = import.meta.glob<unknown>('../../public/datos/escenarios/*.json', { eager: true, import: 'default' })
const escenarios = Object.fromEntries(Object.values(archivos).map((e) => [(e as Escenario).escenario, e]))
delete escenarios['patio-practica']
const base = { escenarios, auditoria: auditoriaJson }
const parametros = esquemaParametros.parse(parametrosJson)

describe('terrenos privados', () => {
  it('cambian las cotas y no los puntos de referencia, y las misiones se siguen resolviendo igual', () => {
    // variarTerrenos ya comprueba las nueve misiones; aquí, con varias semillas.
    for (const semilla of [1, 2, 3, 4, 5]) {
      const t = variarTerrenos(base, parametros, crearRng(semilla))
      for (const [id, e] of Object.entries(t.escenarios as Record<string, Escenario>)) {
        const antes = (escenarios[id] as Escenario).puntos
        const iguales = e.puntos.filter((p, i) => p.cota === antes[i].cota)
        expect(iguales.filter((p) => !p.pr).length, id).toBeLessThanOrEqual(1)
        expect(iguales.length, id).toBeGreaterThanOrEqual(antes.filter((p) => p.pr).length)
      }
    }
  })

  it('no se repiten entre semillas y el docente tiene su tabla', () => {
    const [a, b] = [10, 11].map((s) => variarTerrenos(base, parametros, crearRng(s)))
    expect(a).not.toEqual(b)
    expect(tablaDeCotas(a)).toContain('| PR-1 | 100,000 |')
  })
})
