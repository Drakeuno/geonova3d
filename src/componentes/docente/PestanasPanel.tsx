import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import textos from '@/textos/es-CL.json'

// Pestañas del panel docente. La pestaña va en la dirección (?seccion=), para volver a ella.

const SECCIONES = ['seguimiento', 'comision', 'configuracion'] as const
export type Seccion = (typeof SECCIONES)[number]
const t = textos.panel.pestanas

/** `defensas`: cuántas esperan a la comisión. */
export function PestanasPanel({ defensas, children }: { defensas: number; children: (seccion: Seccion, ir: (s: Seccion) => void) => ReactNode }) {
  const [busqueda, setBusqueda] = useSearchParams()
  const pedida = busqueda.get('seccion') as Seccion | null
  const seccion: Seccion = pedida && SECCIONES.includes(pedida) ? pedida : 'seguimiento'
  const pestanas = useRef<Record<string, HTMLButtonElement | null>>({})
  const ir = (s: Seccion) => {
    setBusqueda({ ...Object.fromEntries(busqueda), seccion: s }, { replace: true })
    pestanas.current[s]?.focus()
  }

  // Flechas izquierda/derecha entre pestañas (patrón de pestañas de ARIA).
  const teclado = (e: KeyboardEvent) => {
    const i = SECCIONES.indexOf(seccion)
    if (e.key === 'ArrowRight') ir(SECCIONES[(i + 1) % SECCIONES.length])
    else if (e.key === 'ArrowLeft') ir(SECCIONES[(i + SECCIONES.length - 1) % SECCIONES.length])
  }

  return (
    <>
      <div role="tablist" aria-label={t.etiqueta} className="mt-6 flex gap-1 overflow-x-auto border-b border-tierra-200" onKeyDown={teclado}>
        {SECCIONES.map((s) => (
          <button
            key={s}
            ref={(b) => {
              pestanas.current[s] = b
            }}
            id={`pestana-${s}`}
            role="tab"
            type="button"
            aria-selected={seccion === s}
            aria-controls={`seccion-${s}`}
            tabIndex={seccion === s ? 0 : -1}
            onClick={() => ir(s)}
            className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              seccion === s ? 'border-bosque-700 text-bosque-800' : 'border-transparent text-tierra-700 hover:text-tierra-900'
            }`}
          >
            {t[s]}
            {s === 'comision' && defensas > 0 && <span className="chip bg-buey-100 px-2 py-0.5 text-buey-800">{defensas}</span>}
          </button>
        ))}
      </div>
      <div id={`seccion-${seccion}`} role="tabpanel" aria-labelledby={`pestana-${seccion}`} className="mt-6">
        {children(seccion, ir)}
      </div>
    </>
  )
}
