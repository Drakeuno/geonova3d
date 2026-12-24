// Cola de cambios por guardar: se envían de a uno y en orden. Si se corta la red, lo pendiente espera
// y se reintenta; si el servidor rechaza un cambio, se descarta el resto y se avisa para releer.

export type Resultado = 'ok' | 'red' | 'rechazo'
export type EstadoGuardado = 'guardado' | 'guardando' | 'sin-conexion'

/** Un cambio con clave reemplaza al anterior con la misma clave que siga esperando (p. ej. el borrador). */
export interface Cambio {
  clave?: string
}

export interface OpcionesCola<T extends Cambio> {
  enviar: (cambio: T) => Promise<Resultado>
  alCambiar: (estado: EstadoGuardado, pendientes: T[]) => void
  alRechazar: () => void
  /** Pausa antes de enviar lo que se está escribiendo: junta varias teclas en un solo envío. */
  esperaMs?: number
  reintentosMs?: number[]
}

export function crearCola<T extends Cambio>(o: OpcionesCola<T>, inicial: T[] = []) {
  let pendientes = [...inicial]
  let enviando: T | null = null
  let ronda: Promise<boolean> | null = null
  let temporizador: ReturnType<typeof setTimeout> | undefined
  let fallos = 0
  let cerrada = false

  const avisar = (estado: EstadoGuardado) => !cerrada && o.alCambiar(estado, pendientes)
  const programar = (ms: number) => {
    clearTimeout(temporizador)
    temporizador = setTimeout(() => void vaciar(), ms)
  }

  async function recorrer(): Promise<boolean> {
    while (pendientes.length && !cerrada) {
      const cambio = pendientes[0]
      enviando = cambio
      const r = await o.enviar(cambio).catch((): Resultado => 'red')
      enviando = null
      if (cerrada) return false
      if (r === 'red') {
        const esperas = o.reintentosMs ?? [2000, 5000, 10000, 20000]
        programar(esperas[Math.min(fallos++, esperas.length - 1)])
        avisar('sin-conexion')
        return false
      }
      fallos = 0
      if (r === 'rechazo') {
        pendientes = []
        avisar('guardado')
        o.alRechazar()
        return false
      }
      pendientes = pendientes.filter((c) => c !== cambio)
      avisar(pendientes.length ? 'guardando' : 'guardado')
    }
    return !cerrada
  }

  /** Envía todo ahora. Verdadero si no quedó nada pendiente. */
  function vaciar(): Promise<boolean> {
    clearTimeout(temporizador)
    ronda ??= recorrer().finally(() => {
      ronda = null
    })
    return ronda
  }

  return {
    vaciar,
    agregar(cambio: T, { pronto = false } = {}) {
      if (cerrada) return
      if (cambio.clave) pendientes = pendientes.filter((c) => c.clave !== cambio.clave || c === enviando)
      pendientes = [...pendientes, cambio]
      // Sin conexión se conserva ese aviso, y el reintento ya está programado.
      if (fallos) return avisar('sin-conexion')
      avisar('guardando')
      if (ronda) return
      if (pronto) void vaciar()
      else programar(o.esperaMs ?? 600)
    },
    hayPendientes: () => pendientes.length > 0,
    cerrar() {
      cerrada = true
      clearTimeout(temporizador)
    },
  }
}
