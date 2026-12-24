import { LockOpen } from 'lucide-react'
import textos from '@/textos/es-CL.json'

const d = textos.panel.demo

/** Interruptor que abre todas las misiones, para mostrarlas sin jugarlas en orden. */
export function TodasAbiertas({ abiertas, texto, titulo = d.titulo, ocupado = false, onAlternar }: { abiertas: boolean; texto: string; titulo?: string; ocupado?: boolean; onAlternar: () => void }) {
  return (
    <section className="card flex flex-wrap items-center gap-4 p-5">
      <LockOpen size={22} className="text-poncho-700" aria-hidden />
      <div className="min-w-[14rem] flex-1">
        <h2 className="text-lg font-bold text-tierra-900">{titulo}</h2>
        <p className="text-sm text-tierra-600">{texto}</p>
        <p className="mt-1 text-sm font-semibold text-tierra-800" role="status">
          {abiertas ? d.abiertas : d.enOrden}
        </p>
      </div>
      <button type="button" disabled={ocupado} aria-pressed={abiertas} className={abiertas ? 'btn-neutro' : 'btn-primario'} onClick={onAlternar}>
        {abiertas ? d.desactivar : d.activar}
      </button>
    </section>
  )
}
