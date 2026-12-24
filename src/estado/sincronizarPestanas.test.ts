// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Borrador } from '@/componentes/libreta/borrador'
import type { DatosFila } from '@/motor/libreta'
import { useLibretas } from './libretas'
import { sincronizarPestanas } from './sincronizarPestanas'

const NOMBRE = 'gn3d_libretas_v1'
const PR = { punto: 'C', cotaMm: 101_800 }
const fila = (lecturaMm: number): DatosFila => ({ estacion: 'S1', punto: 'C', tipo: 'LT', lecturaMm, distanciaM: null, desnivelMm: null, cotaMm: null, observaciones: '' })
const guardado = () => JSON.parse(localStorage.getItem(NOMBRE)!).state.registros

/** Lo que hace otra pestaña: guarda y el navegador avisa a esta. */
function otraPestanaGuarda(valor: string) {
  localStorage.setItem(NOMBRE, valor)
  window.dispatchEvent(new StorageEvent('storage', { key: NOMBRE, newValue: valor }))
}

describe('dos pestañas con la misma libreta', () => {
  beforeAll(sincronizarPestanas)
  beforeEach(() => useLibretas.setState({ registros: {}, borradores: {} }))

  it('una copia vieja de la otra pestaña no borra las filas de esta', () => {
    const { abrir, registrar } = useLibretas.getState()
    abrir('e:2.3:1:A', PR)
    const vieja = JSON.parse(localStorage.getItem(NOMBRE)!)
    registrar('e:2.3:1:A', fila(1216))
    vieja.state.registros['e:2.3:1:B'] = { ...vieja.state.registros['e:2.3:1:A'] }
    otraPestanaGuarda(JSON.stringify(vieja))
    expect(useLibretas.getState().registros['e:2.3:1:A'].filas).toHaveLength(1)
    expect(guardado()['e:2.3:1:A'].filas).toHaveLength(1)
    expect(guardado()['e:2.3:1:B'].filas).toHaveLength(0)
  })

  it('recibe las filas nuevas de la otra', () => {
    useLibretas.getState().abrir('e:2.3:1:A', PR)
    const antes = localStorage.getItem(NOMBRE)!
    useLibretas.getState().registrar('e:2.3:1:A', fila(1216))
    const nueva = localStorage.getItem(NOMBRE)!
    useLibretas.setState(JSON.parse(antes).state)
    otraPestanaGuarda(nueva)
    expect(useLibretas.getState().registros['e:2.3:1:A'].filas).toHaveLength(1)
  })

  it('no pierde la línea que se está escribiendo aquí', () => {
    const { abrir, guardarBorrador } = useLibretas.getState()
    abrir('e:2.3:1:A', PR)
    const vieja = localStorage.getItem(NOMBRE)!
    const borrador = { lectura: '1,2' } as unknown as Borrador
    guardarBorrador('e:2.3:1:A', borrador)
    otraPestanaGuarda(vieja)
    expect(useLibretas.getState().borradores['e:2.3:1:A']).toEqual(borrador)
  })

  it('una libreta de práctica reiniciada en otra pestaña no revive', () => {
    const clave = 'e:practica:asistido'
    useLibretas.getState().abrir(clave, PR)
    const vacia = localStorage.getItem(NOMBRE)!
    useLibretas.getState().registrar(clave, fila(1216))
    otraPestanaGuarda(vacia)
    expect(useLibretas.getState().registros[clave].filas).toHaveLength(0)
  })
})
