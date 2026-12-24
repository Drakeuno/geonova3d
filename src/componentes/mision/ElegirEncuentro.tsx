import { useState } from 'react'
import { Bot, Handshake, UserPlus } from 'lucide-react'
import { abrirEncuentro, cancelarEncuentro, unirseAEncuentro, useEncuentrosAbiertos } from '@/servidor/encuentro'
import { rellenar } from '@/textos/rellenar'
import textos from '@/textos/es-CL.json'

// 2.3 con cuentas: abrir un encuentro, sumarse al de otra cuadrilla o jugar con una simulada.

const t = textos.servidor.encuentro
const motivos: Record<string, string> = t.errores

function useAccion() {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const hacer = async (accion: () => Promise<string | null>) => {
    setOcupado(true)
    setError(null)
    const motivo = await accion()
    setError(motivo && (motivos[motivo] ?? motivos.otro))
    setOcupado(false)
  }
  return { ocupado, error, hacer }
}

export function ElegirEncuentro({ onSimulada }: { onSimulada: () => void }) {
  const abiertos = useEncuentrosAbiertos()
  const { ocupado, error, hacer } = useAccion()
  return (
    <section className="card mt-6 space-y-5 p-5" aria-labelledby="titulo-modo">
      <div>
        <h2 id="titulo-modo" className="text-xl font-bold text-tierra-900">
          {textos.cooperativa.modoTitulo}
        </h2>
        <p className="mt-1 text-tierra-700">{textos.cooperativa.modoBajada}</p>
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-granate-100 p-3 text-sm font-semibold text-granate-700">
          {error}
        </p>
      )}
      <div>
        <h3 className="font-display text-lg font-bold text-tierra-900">{t.esperan}</h3>
        <div role="status">
          {!abiertos ? (
            <p className="mt-1 text-sm text-tierra-600">{textos.servidor.cargando}</p>
          ) : abiertos.length === 0 ? (
            <p className="mt-1 text-sm text-tierra-600">{t.nadieEspera}</p>
          ) : null}
        </div>
        {!!abiertos?.length && (
          <ul className="mt-2 divide-y divide-tierra-100">
            {abiertos.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-tierra-900">{x.nombre}</span> <span className="text-tierra-600">· {x.cuadrilla}</span>
                </span>
                <button type="button" className="btn-primario" disabled={ocupado} onClick={() => void hacer(() => unirseAEncuentro(x.id))}>
                  <UserPlus size={16} aria-hidden /> {t.sumarme} <span className="sr-only">{rellenar(t.conQuien, { nombre: x.nombre })}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <button type="button" disabled={ocupado} onClick={() => void hacer(abrirEncuentro)} className="card flex items-start gap-3 p-4 text-left transition hover:border-bosque-300 hover:shadow-pop">
          <Handshake size={28} className="shrink-0 text-poncho-700" aria-hidden />
          <span>
            <span className="block font-display text-lg font-bold text-tierra-900">{t.abrir}</span>
            <span className="block text-sm text-tierra-600">{t.abrirBajada}</span>
          </span>
        </button>
        <button type="button" disabled={ocupado} onClick={onSimulada} className="card flex items-start gap-3 p-4 text-left transition hover:border-bosque-300 hover:shadow-pop">
          <Bot size={28} className="shrink-0 text-bosque-700" aria-hidden />
          <span>
            <span className="block font-display text-lg font-bold text-tierra-900">{textos.cooperativa.simulada}</span>
            <span className="block text-sm text-tierra-600">{textos.cooperativa.simuladaBajada}</span>
          </span>
        </button>
      </div>
    </section>
  )
}

/** Mientras nadie se suma y la libreta está en blanco, se puede volver a elegir. */
export function DejarDeEsperar() {
  const { ocupado, error, hacer } = useAccion()
  return (
    <div>
      <button type="button" className="btn-neutro" disabled={ocupado} onClick={() => void hacer(cancelarEncuentro)}>
        {t.cancelar}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-sm font-semibold text-granate-700">
          {error}
        </p>
      )}
    </div>
  )
}
