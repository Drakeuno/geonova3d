import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Users } from 'lucide-react'
import { Campo } from '@/componentes/cuenta/Campo'
import { useUsuario } from '@/estado/sesion'
import { refrescarCuenta } from '@/servidor/cuentas'
import { cursosDelEstudiante, inscribirse, type CursoEstudiante } from '@/servidor/cursos'
import { rellenar } from '@/textos/rellenar'
import textos from '@/textos/es-CL.json'

// Curso y cuadrilla del estudiante (solo con servidor). Se inscribe con el código del docente.

const t = textos.servidor.curso

export default function MiCurso() {
  const usuario = useUsuario()
  const id = usuario?.id
  const [cursos, setCursos] = useState<CursoEstudiante[] | null>(null)
  const [fallo, setFallo] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<'codigo' | 'conexion' | null>(null)
  const [listo, setListo] = useState(false)

  const cargar = useCallback(async () => {
    if (!id) return
    try {
      const [lista] = await Promise.all([cursosDelEstudiante(id), refrescarCuenta()])
      setCursos(lista)
      setFallo(false)
    } catch {
      setFallo(true)
    }
  }, [id])
  useEffect(() => void cargar(), [cargar])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setOcupado(true)
    setError(null)
    setListo(false)
    const r = await inscribirse(codigo)
    if (r === 'ok') {
      setCodigo('')
      setListo(true)
      await cargar()
    } else setError(r)
    setOcupado(false)
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-3xl font-bold text-tierra-900">{t.titulo}</h1>
      {fallo && (
        <p role="alert" className="mt-4 rounded-xl bg-granate-100 p-3 text-granate-700">
          {textos.servidor.errorCarga}{' '}
          <button type="button" className="font-semibold underline" onClick={() => void cargar()}>
            {textos.servidor.reintentar}
          </button>
        </p>
      )}
      {!cursos && !fallo && <p className="mt-4 text-tierra-600">{textos.servidor.cargando}</p>}
      <p role="status" className="font-semibold text-bosque-700">
        {listo && t.inscrito}
      </p>

      {cursos?.map((c) => (
        <section key={c.id} className="card mt-4 p-5">
          <h2 className="text-xl font-bold text-tierra-900">
            {c.nombre} · {c.periodo}
          </h2>
          <p className="text-sm text-tierra-600">{rellenar(t.docente, { nombres: c.docentes.join(', ') })}</p>
          {c.cuadrilla ? (
            <>
              <h3 className="mt-4 flex items-center gap-2 font-bold text-tierra-900">
                <Users size={18} aria-hidden /> {c.cuadrilla}
              </h3>
              <ul className="mt-1 list-disc pl-6 text-tierra-800">
                {c.integrantes.map((i) => (
                  <li key={i.id}>
                    {i.nombre}
                    {i.id === id && ` (${t.tu})`}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-4 text-tierra-800">{t.sinCuadrilla}</p>
          )}
        </section>
      ))}

      {usuario?.curso && (
        <Link to="/viaje" className="btn-primario mt-4">
          {t.irViaje} <ArrowRight size={16} aria-hidden />
        </Link>
      )}

      {cursos && (
        <form onSubmit={enviar} className="card mt-6 space-y-4 p-5">
          {cursos.length > 0 ? <h2 className="text-lg font-bold text-tierra-900">{t.otro}</h2> : <p className="text-tierra-800">{t.sinCurso}</p>}
          <Campo
            etiqueta={t.codigo}
            ayuda={t.codigoAyuda}
            error={error && t.errores[error]}
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            className="font-mono uppercase"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
          />
          <button type="submit" disabled={ocupado} className="btn-primario">
            {ocupado ? t.inscribiendo : t.inscribirme}
          </button>
        </form>
      )}
    </div>
  )
}
