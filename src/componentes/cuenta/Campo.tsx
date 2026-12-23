import { useId, type InputHTMLAttributes } from 'react'

/** Campo de texto con etiqueta, ayuda y error enlazados para lectores de pantalla. */
export function Campo({ etiqueta, ayuda, error, ...input }: { etiqueta: string; ayuda?: string; error?: string | null } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-tierra-800">
        {etiqueta}
      </label>
      <input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={ayuda || error ? `${id}-nota` : undefined}
        className={`mt-1 w-full rounded-xl border border-tierra-500 bg-white px-3 py-2.5 text-tierra-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-bosque-500 ${input.className ?? ''}`}
      />
      {(error || ayuda) && (
        <p id={`${id}-nota`} role={error ? 'alert' : undefined} className={`mt-1 text-sm ${error ? 'font-semibold text-granate-700' : 'text-tierra-600'}`}>
          {error || ayuda}
        </p>
      )}
    </div>
  )
}
