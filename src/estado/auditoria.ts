import { useEffect, useState } from 'react'
import { cargarAuditoria, esquemaAuditoria, type DatosAuditoria } from '@/datos/auditoria'
import { MODO_SERVIDOR } from '@/servidor/cliente'
import { terrenoDeMision } from '@/servidor/viaje'

// Perfil de la contratista para la 3.1 (y su defensa en la 3.2): en la demo, `public/datos/auditoria.json`;
// con cuentas, el que entrega el servidor junto con la misión.

let publicos: Promise<DatosAuditoria> | null = null
const leer = (mision: string, escenario: string) =>
  MODO_SERVIDOR ? terrenoDeMision(mision, escenario).then((d) => esquemaAuditoria.parse(d.auditoria)) : (publicos ??= cargarAuditoria())

/** Con `activa` en falso no carga nada (las misiones que no la usan). */
export function useDatosAuditoria(activa: boolean, mision: string, escenario: string) {
  const [datos, setDatos] = useState<DatosAuditoria | null>(null)
  useEffect(() => {
    if (!activa) return
    let vigente = true
    leer(mision, escenario)
      .then((d) => vigente && setDatos(d))
      .catch(() => {
        publicos = null
      })
    return () => {
      vigente = false
    }
  }, [activa, mision, escenario])
  return { datos }
}
