import { createJSONStorage } from 'zustand/middleware'
import type { Borrador } from '@/componentes/libreta/borrador'
import type { FilaLibreta, Tachadura } from '@/motor/libreta'
import { MODO_SERVIDOR } from '@/servidor/cliente'

// Dónde queda lo que se juega. En la demo, en este navegador (persist). Con servidor, los almacenes
// viven solo en memoria y avisan cada cambio a quien lo guarda en la base (servidor/viaje.ts): en un
// computador compartido no queda nada de la persona anterior.

export interface Respaldo {
  comenzar: (misionId: string) => void
  nuevoIntento: (misionId: string) => void
  /** Cambió lo que se escribe fuera de la libreta: burbujas, compensación, perfil, formularios. */
  intento: (misionId: string) => void
  /** Las libretas se identifican con su clave: persona:misión:intento[:parte]. */
  fila: (clave: string, fila: FilaLibreta) => void
  tachadura: (clave: string, idFila: string, t: Tachadura) => void
  borrador: (clave: string, borrador: Borrador | null) => void
}

/** Null en la demo, y con servidor mientras no haya un viaje abierto. */
let actual: Respaldo | null = null
export const respaldo = () => actual
export const fijarRespaldo = (r: Respaldo | null) => {
  actual = r
}

const nada = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }

/** Opciones de `persist`: con servidor no se escribe nada en el navegador. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const persistencia = MODO_SERVIDOR ? { storage: createJSONStorage<any>(() => nada) } : {}
