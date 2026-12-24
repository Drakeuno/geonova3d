import { useId, type TextareaHTMLAttributes } from 'react'
import { TriangleAlert } from 'lucide-react'
import { AVISO_PROVISORIO } from '@/datos/privacidad'
import textos from '@/textos/privacidad.json'

export const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-CL')
export const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })

/** Marca de texto provisorio: desaparece sola cuando la versión del aviso deja de ser un borrador. */
export function Provisorio() {
  if (!AVISO_PROVISORIO) return null
  return (
    <p className="mt-4 flex items-start gap-2 rounded-xl bg-buey-100 p-3 text-sm font-semibold text-buey-800">
      <TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> {textos.provisorio}
    </p>
  )
}

export function Alerta({ children }: { children: string }) {
  return (
    <p role="alert" className="mt-4 rounded-xl bg-granate-100 p-3 text-sm font-semibold text-granate-700">
      {children}
    </p>
  )
}

export function CampoLargo({ etiqueta, nota, ...area }: { etiqueta: string; nota?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-tierra-800">
        {etiqueta}
      </label>
      <textarea
        rows={3}
        {...area}
        id={id}
        aria-describedby={nota ? `${id}-nota` : undefined}
        className="mt-1 w-full rounded-xl border border-tierra-500 bg-white px-3 py-2 text-tierra-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-bosque-500"
      />
      {nota && (
        <p id={`${id}-nota`} className="mt-1 text-sm text-tierra-600">
          {nota}
        </p>
      )}
    </div>
  )
}

export function Lista<T extends string>({ etiqueta, opciones, valor, onCambio }: { etiqueta: string; opciones: Record<T, string>; valor: T; onCambio: (v: T) => void }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-tierra-800">
        {etiqueta}
      </label>
      <select
        id={id}
        value={valor}
        onChange={(e) => onCambio(e.target.value as T)}
        className="mt-1 w-full max-w-md rounded-xl border border-tierra-500 bg-white px-3 py-2.5 text-tierra-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-bosque-500"
      >
        {Object.entries<string>(opciones).map(([v, nombre]) => (
          <option key={v} value={v}>
            {nombre}
          </option>
        ))}
      </select>
    </div>
  )
}
