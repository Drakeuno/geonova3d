import { CheckCircle2, CloudOff, LoaderCircle } from 'lucide-react'
import { useGuardado } from '@/servidor/viaje'
import textos from '@/textos/es-CL.json'

// Con cuentas: si lo escrito ya está en el servidor. Los problemas se avisan arriba, en toda página.

const t = textos.servidor.guardado

export function ChipGuardado() {
  const { estado } = useGuardado()
  const [clase, icono] = {
    guardado: ['bg-bosque-100 text-bosque-800', <CheckCircle2 key="g" size={13} aria-hidden />],
    guardando: ['bg-tierra-100 text-tierra-800', <LoaderCircle key="e" size={13} aria-hidden />],
    'sin-conexion': ['bg-granate-100 text-granate-700', <CloudOff key="s" size={13} aria-hidden />],
  }[estado]
  return (
    <span className={`chip ${clase}`}>
      {icono} {t[estado]}
    </span>
  )
}

export function AvisoGuardado() {
  const { estado, rechazo } = useGuardado()
  return (
    <div role="status">
      {estado === 'sin-conexion' && (
        <p className="bg-granate-100 px-4 py-2 text-center text-sm font-semibold text-granate-700">{t.sinConexionTexto}</p>
      )}
      {rechazo && (
        <p className="bg-buey-100 px-4 py-2 text-center text-sm font-semibold text-buey-800">
          {t.rechazo}{' '}
          <button type="button" className="underline" onClick={() => useGuardado.setState({ rechazo: false })}>
            {t.entendido}
          </button>
        </p>
      )}
    </div>
  )
}
