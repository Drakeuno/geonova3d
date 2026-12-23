import { useState, type FormEvent } from 'react'
import { LogIn } from 'lucide-react'
import { ingresar, type ResultadoIngreso } from '@/servidor/cuentas'
import textos from '@/textos/es-CL.json'
import { Campo } from './Campo'

// Ingreso con correo y clave (cuentas de prueba). El ingreso institucional de la UCT se agrega aquí
// cuando se sepa el proveedor. Al entrar, la sesión cambia y App lleva a la página que corresponde.

const t = textos.servidor.ingreso

export function FormularioIngreso() {
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<Exclude<ResultadoIngreso, 'ok'> | null>(null)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    setError(null)
    const r = await ingresar(correo, clave)
    if (r !== 'ok') setError(r)
    setOcupado(false)
  }

  return (
    <form onSubmit={enviar}>
      <h2 className="text-2xl font-bold text-tierra-900">{t.titulo}</h2>
      <p className="mt-1 text-tierra-600">{t.ayuda}</p>
      <div className="mt-8 space-y-4">
        <Campo etiqueta={t.correo} type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
        <Campo etiqueta={t.clave} type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
        {error && (
          <p role="alert" className="rounded-xl bg-granate-100 p-3 text-granate-700">
            {t.errores[error]}
          </p>
        )}
        <button type="submit" disabled={ocupado} className="btn-primario w-full">
          <LogIn size={16} aria-hidden /> {ocupado ? t.entrando : t.entrar}
        </button>
      </div>
    </form>
  )
}
