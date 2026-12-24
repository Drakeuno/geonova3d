import { useEffect, useState } from 'react'
import { leerEscenario, type Escenario } from '@/motor/escenarios'
import { rangoDesdeParametros } from '@/motor/lecturas'
import { MODO_SERVIDOR } from '@/servidor/cliente'
import { terrenoDeMision } from '@/servidor/viaje'
import { useParametros } from './parametros'

// Carga de escenarios. En la demo, desde `public/datos/escenarios/` (editables sin recompilar); con
// cuentas, el de cada misión lo entrega el servidor al abrirla. Se validan al leerlos con el rango de mira
// vigente: un escenario incoherente falla con la lista de problemas.

/**
 * Terreno de la práctica `/campo`. Ninguna misión lo usa: la práctica muestra el error de cada
 * lectura, y con él se despejarían las cotas verdaderas del terreno que se practica.
 */
export const ESCENARIO_PRACTICA = 'patio-practica'

const cache = new Map<string, Escenario>()

async function descargar(id: string): Promise<unknown> {
  const r = await fetch(`${import.meta.env.BASE_URL}datos/escenarios/${id}.json`)
  if (!r.ok) throw new Error(`No se pudo leer el escenario ${id} (HTTP ${r.status})`)
  return r.json()
}

/** `mision`: la que lo usa. Sin misión es la práctica, cuyo terreno es público en los dos modos. */
export function useEscenario(id: string, mision?: string) {
  const { parametros, error: errorParametros } = useParametros()
  const delServidor = MODO_SERVIDOR && mision !== undefined
  // Los del servidor no quedan en esta memoria: son de quien tiene la sesión abierta.
  const guardado = delServidor ? undefined : cache.get(id)
  const [leido, setLeido] = useState<{ id: string; escenario: Escenario } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!parametros || guardado) return
    let vigente = true
    ;(delServidor ? terrenoDeMision(mision, id).then((d) => d.terreno) : descargar(id))
      .then((json) => {
        const escenario = leerEscenario(json, rangoDesdeParametros(parametros.lectura))
        if (!delServidor) cache.set(id, escenario)
        if (vigente) setLeido({ id, escenario })
      })
      .catch((e: unknown) => vigente && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      vigente = false
    }
  }, [id, mision, delServidor, guardado, parametros])

  return { escenario: guardado ?? (leido?.id === id ? leido.escenario : null), parametros, error: error ?? errorParametros }
}
