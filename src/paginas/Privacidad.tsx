import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { VERSION_AVISO } from '@/datos/privacidad'
import { useUsuario } from '@/estado/sesion'
import { Provisorio } from '@/componentes/privacidad/comunes'
import { rellenar } from '@/textos/rellenar'
import textos from '@/textos/privacidad.json'

// Aviso de privacidad (RF-15). Pública: se lee sin sesión.

const t = textos.aviso

export default function Privacidad() {
  const usuario = useUsuario()
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/" className="inline-flex items-center gap-1 text-sm font-semibold text-bosque-700 hover:underline">
        <ArrowLeft size={16} aria-hidden /> {textos.volver}
      </Link>
      <h1 className="mt-2 text-3xl font-bold text-tierra-900">{t.titulo}</h1>
      <p className="mt-2 text-tierra-700">{t.bajada}</p>
      <p className="mt-1 text-sm text-tierra-600">{rellenar(t.version, { version: VERSION_AVISO })}</p>
      <Provisorio />
      {usuario?.avisoLeido && (
        <Link to="/mis-datos" className="btn-neutro mt-4">
          {textos.misDatos}
        </Link>
      )}

      <section className="card mt-6 p-5">
        <h2 className="text-xl font-bold text-tierra-900">{t.finalidades}</h2>
        <dl className="mt-3 space-y-4">
          {Object.entries(textos.finalidades).map(([id, f]) => (
            <div key={id}>
              <dt className="font-bold text-tierra-900">{f.titulo}</dt>
              <dd className="text-tierra-800">{f.texto}</dd>
              <dd className="mt-1 text-sm text-tierra-600">{f.base}</dd>
            </div>
          ))}
        </dl>
      </section>
      {t.secciones.map((s) => (
        <section key={s.titulo} className="card mt-4 p-5">
          <h2 className="text-xl font-bold text-tierra-900">{s.titulo}</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-tierra-800">
            {s.puntos.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
