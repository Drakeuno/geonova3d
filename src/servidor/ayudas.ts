import { useCallback, useState } from 'react'
import { useUsuario } from '@/estado/sesion'
import { cargarCurso } from './avance'
import { obtenerCliente } from './cliente'

// Pedir, dar y aceptar ayuda con cuentas (§14). Qué se permite lo decide la base; aquí se pide y se relee.

type Cliente = Awaited<ReturnType<typeof obtenerCliente>>

export function useAccionesAyuda() {
  const cursoId = useUsuario()?.curso?.id
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState(false)
  const hacer = useCallback(
    async (accion: (sb: Cliente, curso: string) => PromiseLike<{ error: unknown }>) => {
      if (!cursoId) return
      setOcupado(true)
      setFallo(false)
      try {
        const { error } = await accion(await obtenerCliente(), cursoId)
        if (error) setFallo(true)
      } catch {
        setFallo(true)
      }
      // También si falló: lo más probable es que el curso haya cambiado.
      await cargarCurso(cursoId)
      setOcupado(false)
    },
    [cursoId],
  )
  return {
    ocupado,
    fallo,
    pedir: (mision: string, mensaje: string) => hacer((sb, curso_id) => sb.from('pedidos_ayuda').insert({ curso_id, mision_id: mision, mensaje: mensaje.trim() })),
    retirar: () => hacer((sb, curso) => sb.from('pedidos_ayuda').delete().eq('curso_id', curso)),
    /** La hora la pone el servidor. */
    aceptar: (fila: string) => hacer((sb) => sb.from('ayudas').update({ aceptada_en: new Date().toISOString() }).eq('id', fila)),
    enviar: (companero: string, mision: string, mensaje: string) =>
      hacer((sb, curso_id) => sb.from('ayudas').insert({ curso_id, companero_id: companero, mision_id: mision, mensaje: mensaje.trim() })),
  }
}
