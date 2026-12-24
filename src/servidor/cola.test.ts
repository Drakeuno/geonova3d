import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { crearCola, type Resultado } from './cola'
import { resultadoDe } from './viaje'

interface C { clave?: string; n: number }
const armar = (respuestas: Resultado[], inicial: C[] = []) => {
  const enviados: number[] = []
  const estados: string[] = []
  const alRechazar = vi.fn()
  const cola = crearCola<C>({
    enviar: async (c) => { enviados.push(c.n); return respuestas.shift() ?? 'ok' },
    alCambiar: (e) => estados.push(e),
    alRechazar, esperaMs: 100, reintentosMs: [1000],
  }, inicial)
  return { cola, enviados, estados, alRechazar }
}
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('cola de guardado', () => {
  it('envía en orden, de a uno, y junta lo que se está escribiendo', async () => {
    const { cola, enviados, estados } = armar([])
    cola.agregar({ clave: 'b', n: 1 })
    cola.agregar({ clave: 'b', n: 2 })
    cola.agregar({ n: 3 })
    await vi.advanceTimersByTimeAsync(100)
    expect(enviados).toEqual([2, 3])
    expect(estados[estados.length - 1]).toBe('guardado')
  })

  it('sin red conserva lo pendiente, avisa y reintenta solo, sin saltarse el orden', async () => {
    const { cola, enviados, estados } = armar(['red'])
    cola.agregar({ n: 1 }, { pronto: true })
    await vi.advanceTimersByTimeAsync(0)
    cola.agregar({ n: 2 }, { pronto: true })
    expect(estados[estados.length - 1]).toBe('sin-conexion')
    expect(enviados).toEqual([1])
    await vi.advanceTimersByTimeAsync(1000)
    expect(enviados).toEqual([1, 1, 2])
    expect(cola.hayPendientes()).toBe(false)
  })

  it('si el servidor rechaza un cambio, descarta los que venían detrás y avisa para releer', async () => {
    const { cola, enviados, alRechazar } = armar(['rechazo'], [{ n: 1 }, { n: 2 }])
    expect(await cola.vaciar()).toBe(false)
    expect(enviados).toEqual([1])
    expect(alRechazar).toHaveBeenCalledOnce()
    expect(cola.hayPendientes()).toBe(false)
  })

  it('cerrada no envía nada más', async () => {
    const { cola, enviados } = armar([])
    cola.agregar({ n: 1 })
    cola.cerrar()
    await vi.advanceTimersByTimeAsync(5000)
    expect(enviados).toEqual([])
  })
})

describe('qué significa cada respuesta', () => {
  const r = (status: number, code = '', message = '') => resultadoDe({ status, error: status > 0 && status < 300 ? null : { code, message } })
  it('distingue guardado, sin red y rechazo', () => {
    expect(r(201)).toBe('ok')
    expect(r(409, '23505', 'duplicate key value violates unique constraint "filas_libreta_pkey"')).toBe('ok')
    expect(r(409, '23505', 'duplicate key value violates unique constraint "filas_libreta_una_correccion"')).toBe('rechazo')
    expect(r(403, '42501')).toBe('rechazo')
    expect([r(0), r(401), r(503)]).toEqual(['red', 'red', 'red'])
  })
})
