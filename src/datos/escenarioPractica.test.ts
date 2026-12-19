import { describe, expect, it } from 'vitest'
import practicaJson from '../../public/datos/escenarios/patio-practica.json'
import textos from '@/textos/es-CL.json'
import { ESCENARIO_PRACTICA } from '@/estado/escenarios'
import { todasLasConfiguraciones } from '@/misiones/definiciones'
import { crearRng } from '@/motor/azar'
import { leerEscenario, planificarRecorrido } from '@/motor/escenarios'
import { rangoDesdeParametros } from '@/motor/lecturas'

const rango = rangoDesdeParametros({ minimaM: 0.5, maximaM: 2.5 })

// La práctica /campo muestra el error de cada lectura: con él se despejan las cotas verdaderas del
// terreno. Por eso tiene un terreno propio que ninguna misión usa (hallazgo del 18-dic-2026).
describe('terreno de la práctica /campo', () => {
  const practica = leerEscenario(practicaJson, rango)

  it('es el patio de práctica y ninguna misión lo usa', () => {
    expect(practica.escenario).toBe(ESCENARIO_PRACTICA)
    const usados = new Set(todasLasConfiguraciones().map((c) => c.escenario))
    expect(usados.has(ESCENARIO_PRACTICA)).toBe(false)
  })

  it('cada recorrido tiene su nombre en pantalla y lecturas dentro de la mira', () => {
    const nombres = textos.campo.recorridos as Record<string, string>
    for (const r of practica.recorridos) {
      expect(nombres[r.id], r.id).toBeTruthy()
      for (let semilla = 1; semilla <= 50; semilla++) {
        for (const l of planificarRecorrido(practica, r.id, rango, crearRng(semilla))) {
          expect(l.verdaderaMm).toBeGreaterThanOrEqual(500)
          expect(l.verdaderaMm).toBeLessThanOrEqual(2500)
        }
      }
    }
  })
})
