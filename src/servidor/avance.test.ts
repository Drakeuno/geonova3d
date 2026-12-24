import { describe, expect, it } from 'vitest'
import { cursoReal, type AvanceCurso } from './avance'

const persona = (id: string, xp: number, aprobadas: string[], cuadrilla_id: string | null = 'q1') => ({ id, nombre: id, cuadrilla_id, xp, aprobadas, ayudados: 0, pedido: null as { mision_id: string; mensaje: string } | null })
const avance: AvanceCurso = {
  cuadrillas: [{ id: 'q1', nombre: 'Cuadrilla 1' }, { id: 'q2', nombre: 'Cuadrilla 2' }, { id: 'q3', nombre: 'Vacía' }],
  estudiantes: [
    persona('ana', 300, ['1.1', '1.2', '2.3']), persona('beto', 100, ['1.1']), persona('caro', 201, ['1.1', '1.2']),
    persona('dani', 500, ['1.1'], 'q2'), persona('sola', 900, ['1.1'], null),
  ],
  bonus_ayudas: [],
  grupales: [
    { cuadrilla_id: 'q1', mision_id: '2.3', desempeno: { }, movimientos: [{ tipo: 'mision', xp: 150 }, { tipo: 'bonus-cooperativa', xp: 100 }] },
    { cuadrilla_id: 'q1', mision_id: '3.3', desempeno: { errorCierreMm: 2, toleranciaCierreMm: 8 }, movimientos: [{ tipo: 'mision', xp: 300 }] },
  ],
}

describe('curso real', () => {
  const c = cursoReal(avance, 'beto')
  const q1 = c.cuadrillas[0]
  it('puntaje = promedio de XP + bonus de la cuadrilla, también con menos de 3 integrantes', () => {
    expect([q1.promedioXp, q1.bonusXp, q1.puntos]).toEqual([200, 550, 750])
    expect(c.clasificacion.map((f) => [f.nombre, f.puntos])).toEqual([['Cuadrilla 1', 750], ['Cuadrilla 2', 500]])
  })
  it('la insignia grupal es de toda la cuadrilla; las individuales, de cada uno', () => {
    expect(q1.integrantes.map((i) => i.insignias)).toEqual([['1.1', '1.2', '2.3', '3.3'], ['1.1', '2.3', '3.3'], ['1.1', '1.2', '2.3', '3.3']])
    expect(q1.completadas).toEqual(['1.1', '2.3', '3.3'])
    expect(q1.precisionNielolPct).toBe(75)
  })
  it('marca quién soy y en qué misión va cada uno', () => {
    expect(q1.integrantes.map((i) => [i.jugador, i.situacion])).toEqual([
      [false, { tipo: 'en', mision: '1.3' }], [true, { tipo: 'en', mision: '1.2' }], [false, { tipo: 'en', mision: '1.3' }],
    ])
  })
  it('quien pidió ayuda queda atascado en esa misión, y ayudar suma a la cuadrilla y a la insignia especial', () => {
    const todas = ['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '3.1', '3.2', '3.3']
    const estudiantes = avance.estudiantes.map((e) =>
      e.id === 'beto' ? { ...e, pedido: { mision_id: '1.2', mensaje: 'No me cierra el circuito' } } : e.id === 'ana' ? { ...e, aprobadas: todas, ayudados: 3 } : e,
    )
    const d = cursoReal({ ...avance, estudiantes, bonus_ayudas: [{ cuadrilla_id: 'q1', mision_id: '1.1', xp: 50 }] }, 'ana').cuadrillas[0]
    expect(d.integrantes[1]).toMatchObject({ situacion: { tipo: 'atascado', mision: '1.2' }, pedido: 'No me cierra el circuito' })
    expect([d.bonusXp, d.integrantes[0].especial, d.integrantes[1].especial]).toEqual([600, true, false])
  })
  it('para el docente, quien no tiene cuadrilla se ve aparte y no entra a la clasificación', () => {
    const d = cursoReal(avance, null, { conSinCuadrilla: true })
    expect(d.cuadrillas.map((q) => [q.nombre, q.integrantes.length])).toEqual([['Cuadrilla 1', 3], ['Cuadrilla 2', 1], ['Sin cuadrilla', 1]])
    expect(d.clasificacion.map((f) => f.nombre)).toEqual(['Cuadrilla 1', 'Cuadrilla 2'])
  })
})
