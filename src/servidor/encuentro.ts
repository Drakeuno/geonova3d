import { useCallback, useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import type { CompaneroReal } from '@/estado/sesionCooperativa'
import type { Tramo } from '@/motor/cooperativa'
import { obtenerCliente } from './cliente'
import { esquemaCompanero, libretaDelCompanero } from './formas'
import { cambiarEnServidor, intentoGuardado } from './viaje'

// 2.3 entre dos cuadrillas reales (fase B5). Se consulta cada pocos segundos mientras la página está a la
// vista: la confrontación en M no necesita más, y así no depende de un canal que las redes suelen cortar.

const CADA_MS = 4000

/** Llama a `leer` al empezar, cada `cadaMs` y al volver a la pestaña. */
export function useConsulta(leer: () => Promise<void>, activa: boolean, cadaMs = CADA_MS) {
  useEffect(() => {
    if (!activa) return
    const consultar = () => {
      // Sin red queda lo último que se vio; la próxima consulta lo pone al día.
      if (document.visibilityState === 'visible') void leer().catch(() => undefined)
    }
    consultar()
    const reloj = window.setInterval(consultar, cadaMs)
    document.addEventListener('visibilitychange', consultar)
    return () => {
      window.clearInterval(reloj)
      document.removeEventListener('visibilitychange', consultar)
    }
  }, [leer, activa, cadaMs])
}

const esquemaAbiertos = z.array(z.object({ id: z.string(), nombre: z.string(), cuadrilla: z.string() }))
export type EncuentroAbierto = z.infer<typeof esquemaAbiertos>[number]

/** Encuentros de otras cuadrillas que esperan compañía. Null mientras se leen. */
export function useEncuentrosAbiertos() {
  const [abiertos, setAbiertos] = useState<EncuentroAbierto[] | null>(null)
  const leer = useCallback(async () => {
    const donde = intentoGuardado('2.3')
    if (!donde) return
    const sb = await obtenerCliente()
    const { data, error } = await sb.rpc('encuentros_abiertos', { p_curso: donde.cursoId })
    if (error) throw error
    setAbiertos(esquemaAbiertos.parse(data))
  }, [])
  useConsulta(leer, true)
  return abiertos
}

const enCurso = (funcion: string) => async () => {
  const donde = intentoGuardado('2.3')
  return donde ? cambiarEnServidor(funcion, { p_curso: donde.cursoId }) : 'red'
}
export const abrirEncuentro = enCurso('abrir_encuentro')
export const cancelarEncuentro = enCurso('cancelar_encuentro')
export const unirseAEncuentro = (id: string) => cambiarEnServidor('unirse_encuentro', { p_encuentro: id })

/** La otra cuadrilla del encuentro en curso. `tramo`: el propio, o null si no hay encuentro. */
export function useCompaneroReal(tramo: Tramo | null): CompaneroReal | null {
  const [companero, setCompanero] = useState<CompaneroReal | null>(null)
  const ultimo = useRef('')
  const leer = useCallback(async () => {
    const donde = intentoGuardado('2.3')
    if (!donde || !tramo) return
    const sb = await obtenerCliente()
    const { data, error } = await sb.rpc('companero_encuentro', { p_intento: donde.intento })
    if (error) throw error
    // Sin novedades no se vuelve a dibujar la misión.
    const nuevo = JSON.stringify([donde.intento, data])
    if (nuevo === ultimo.current) return
    ultimo.current = nuevo
    const c = esquemaCompanero.nullable().parse(data)
    setCompanero(
      c && { nombre: c.nombre, cuadrilla: c.cuadrilla ?? '', vigentes: c.vigentes, abandono: c.abandono, libreta: libretaDelCompanero(c.filas, tramo), formulario: c.formulario ?? {} },
    )
  }, [tramo])
  useConsulta(leer, tramo !== null)
  return tramo ? companero : null
}
