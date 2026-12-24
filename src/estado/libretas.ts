import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  cantidadTachaduras,
  corregirEnLineaNueva,
  registrarFila,
  registroVacio,
  tacharCelda,
  type CampoCorregible,
  type DatosFila,
  type RegistroLibreta,
} from '@/motor/libreta'
import type { Borrador } from '@/componentes/libreta/borrador'
import { persistencia, respaldo } from './respaldo'

// Libretas de campo guardadas fila a fila en el navegador: si se interrumpe la sesión, al volver
// la libreta está igual (§9, recuperación de sesión). Incluye la línea que se estaba escribiendo.

interface AlmacenLibretas {
  registros: Record<string, RegistroLibreta>
  borradores: Record<string, Borrador>
  abrir: (clave: string, pr: RegistroLibreta['pr']) => void
  registrar: (clave: string, datos: DatosFila) => void
  corregir: (clave: string, idOriginal: string, datos: DatosFila) => void
  tachar: (clave: string, idFila: string, campo: CampoCorregible, valor: number | null) => void
  guardarBorrador: (clave: string, borrador: Borrador | null) => void
  reiniciar: (clave: string) => void
}

const avance = (r: RegistroLibreta | undefined) => (r ? 1 + r.filas.length + cantidadTachaduras(r) : 0)

/**
 * Une lo guardado con lo que hay en memoria. Otra pestaña guarda todas las libretas juntas: si lo hizo con
 * una copia vieja (al abrirse, por ejemplo), en el navegador faltan las últimas filas de esta. Como una
 * libreta solo crece, vale la más completa. Las de práctica no: esas se reinician.
 */
export function unirRegistros(guardados: Record<string, RegistroLibreta>, enMemoria: Record<string, RegistroLibreta>): Record<string, RegistroLibreta> {
  const propias = Object.entries(enMemoria).filter(([clave, r]) => !clave.includes(':practica:') && avance(r) > avance(guardados[clave]))
  return propias.length > 0 ? { ...guardados, ...Object.fromEntries(propias) } : guardados
}

/** Libretas cuya línea a medio escribir es de esta pestaña: otra no la borra ni la cambia. */
const borradoresPropios = new Set<string>()

function unirBorradores(guardados: Record<string, Borrador>, enMemoria: Record<string, Borrador>): Record<string, Borrador> {
  const propios = (b: Record<string, Borrador>, si: boolean) => Object.entries(b).filter(([clave]) => borradoresPropios.has(clave) === si)
  return Object.fromEntries([...propios(guardados, false), ...propios(enMemoria, true)])
}

export const useLibretas = create<AlmacenLibretas>()(
  persist(
    (set, get) => {
      const cambiar = (clave: string, f: (r: RegistroLibreta) => RegistroLibreta) =>
        set((s) => ({ registros: { ...s.registros, [clave]: f(s.registros[clave]) } }))
      const avisarFila = (clave: string) => respaldo()?.fila(clave, get().registros[clave].filas.slice(-1)[0])
      return {
        registros: {},
        borradores: {},
        abrir: (clave, pr) =>
          set((s) => (s.registros[clave] ? s : { registros: { ...s.registros, [clave]: registroVacio(pr) } })),
        registrar: (clave, datos) => {
          cambiar(clave, (r) => registrarFila(r, datos, Date.now()))
          avisarFila(clave)
        },
        corregir: (clave, idOriginal, datos) => {
          cambiar(clave, (r) => corregirEnLineaNueva(r, idOriginal, datos, Date.now()))
          avisarFila(clave)
        },
        tachar: (clave, idFila, campo, valor) => {
          cambiar(clave, (r) => tacharCelda(r, idFila, campo, valor, Date.now()))
          respaldo()?.tachadura(clave, idFila, get().registros[clave].filas.find((f) => f.id === idFila)!.tachaduras.slice(-1)[0])
        },
        guardarBorrador: (clave, borrador) => {
          borradoresPropios.add(clave)
          set((s) => {
            const borradores = { ...s.borradores }
            if (borrador) borradores[clave] = borrador
            else delete borradores[clave]
            return { borradores }
          })
          respaldo()?.borrador(clave, borrador)
        },
        reiniciar: (clave) =>
          set((s) => {
            const registros = { ...s.registros }
            const borradores = { ...s.borradores }
            delete registros[clave]
            delete borradores[clave]
            return { registros, borradores }
          }),
      }
    },
    {
      name: 'gn3d_libretas_v1',
      ...persistencia,
      merge: (guardado, actual) => {
        const g = guardado as Partial<AlmacenLibretas> | undefined
        return {
          ...actual,
          ...g,
          registros: unirRegistros(g?.registros ?? {}, actual.registros),
          borradores: unirBorradores(g?.borradores ?? {}, actual.borradores),
        }
      },
    },
  ),
)
