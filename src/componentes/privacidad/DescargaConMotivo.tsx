import { useState, type FormEvent } from 'react'
import { Download } from 'lucide-react'
import general from '@/textos/es-CL.json'
import textos from '@/textos/privacidad.json'
import { Alerta, CampoLargo } from './comunes'

// La planilla del curso lleva nombres: antes de descargarla se escribe para qué, y queda anotado (RF-21).

const t = textos.exportar

export function DescargaConMotivo({ onAnotar, onDescargar }: { onAnotar: (motivo: string) => Promise<unknown>; onDescargar: () => void }) {
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    setFallo(false)
    try {
      await onAnotar(motivo)
      onDescargar()
      setAbierto(false)
      setMotivo('')
    } catch {
      setFallo(true)
    }
    setOcupado(false)
  }

  return (
    <>
      <button type="button" className="btn-neutro" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <Download size={15} aria-hidden /> {general.seguimiento.descargar}
      </button>
      {abierto && (
        <form onSubmit={enviar} className="card w-full space-y-3 p-4">
          <h3 className="font-bold text-tierra-900">{t.titulo}</h3>
          <CampoLargo etiqueta={t.motivo} nota={`${t.corto} ${t.nota}`} rows={2} required minLength={10} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          {fallo && <Alerta>{general.servidor.errorAccion}</Alerta>}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn-primario" disabled={ocupado || motivo.trim().length < 10}>
              {t.descargar}
            </button>
            <button type="button" className="btn-neutro" onClick={() => setAbierto(false)}>
              {t.cancelar}
            </button>
          </div>
        </form>
      )}
    </>
  )
}
