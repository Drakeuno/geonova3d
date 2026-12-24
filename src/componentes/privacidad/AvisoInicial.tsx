import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import { useUsuario } from '@/estado/sesion'
import { confirmarAviso, decidir, participaEnInvestigacion } from '@/servidor/privacidad'
import { rellenar } from '@/textos/rellenar'
import textos from '@/textos/privacidad.json'
import { Alerta, Provisorio } from './comunes'

// Primera vez que entra una cuenta (o cuando cambia el aviso): lo principal, y para estudiantes la opción de no
// participar en la investigación. Continuar deja constancia de la lectura; no es una autorización.

const t = textos.inicial

export default function AvisoInicial() {
  const usuario = useUsuario()!
  const esEstudiante = usuario.rol === 'estudiante'
  const [guardada, setGuardada] = useState<boolean | null>(null)
  const [participa, setParticipa] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(false)

  // Si ya había dicho que no (cambió el aviso), se respeta.
  useEffect(() => {
    if (!esEstudiante) return
    participaEnInvestigacion().then(
      (p) => {
        setGuardada(p)
        setParticipa(p)
      },
      () => setError(true),
    )
  }, [esEstudiante])

  const seguir = async () => {
    setOcupado(true)
    setError(false)
    try {
      if (esEstudiante) {
        const actual = guardada ?? (await participaEnInvestigacion())
        if (participa !== actual) await decidir('investigacion', participa)
        setGuardada(participa)
      }
      await confirmarAviso()
    } catch {
      setError(true)
      setOcupado(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="flex items-center gap-2 text-3xl font-bold text-tierra-900">
        <ShieldCheck size={28} className="shrink-0 text-bosque-700" aria-hidden /> {t.titulo}
      </h1>
      <p className="mt-2 text-tierra-700">{rellenar(t.bajada, { nombre: usuario.nombre.split(' ')[0] })}</p>
      <Provisorio />
      <ul className="card mt-4 list-disc space-y-2 p-5 pl-9 text-tierra-800">
        {(esEstudiante ? t.puntosEstudiante : t.puntosDocente).map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {esEstudiante && (
        <fieldset className="card mt-4 p-5">
          <legend className="float-left mb-2 w-full font-bold text-tierra-900">{t.pregunta}</legend>
          <div className="clear-both space-y-2">
            {[true, false].map((v) => (
              <label key={String(v)} className="flex items-center gap-2 text-tierra-800">
                <input type="radio" name="participa" className="h-5 w-5 accent-bosque-700" checked={participa === v} onChange={() => setParticipa(v)} />
                {v ? t.si : t.no}
              </label>
            ))}
          </div>
          <p className="mt-3 text-sm text-tierra-600">{t.notaPregunta}</p>
        </fieldset>
      )}
      {error && <Alerta>{t.error}</Alerta>}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button type="button" className="btn-primario" disabled={ocupado} onClick={() => void seguir()}>
          {t.seguir} <ArrowRight size={16} aria-hidden />
        </button>
        <Link to="/privacidad" className="font-semibold text-bosque-700 underline">
          {t.leerCompleto}
        </Link>
      </div>
    </div>
  )
}
