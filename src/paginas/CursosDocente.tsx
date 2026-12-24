import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { LayoutDashboard, Plus, RefreshCw, Trophy } from 'lucide-react'
import { Campo } from '@/componentes/cuenta/Campo'
import {
  abrirInscripcion,
  asignarCuadrilla,
  cerrarInscripcion,
  codigoVisible,
  crearCuadrilla,
  crearCurso,
  cursosDelDocente,
  siguienteCuadrilla,
  type CursoDocente,
} from '@/servidor/cursos'
import { rellenar } from '@/textos/rellenar'
import textos from '@/textos/es-CL.json'

// Cursos del docente (solo con servidor): crear, abrir la inscripción con un código y armar cuadrillas.

const t = textos.servidor.cursos
type Accion = (tarea: () => Promise<void>) => Promise<boolean>

export default function CursosDocente() {
  const [cursos, setCursos] = useState<CursoDocente[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback(async () => {
    try {
      setCursos(await cursosDelDocente())
      setError(null)
    } catch {
      setError(textos.servidor.errorCarga)
    }
  }, [])
  useEffect(() => void cargar(), [cargar])

  // Cada cambio va al servidor y se relee lo que quedó guardado, no lo que se esperaba.
  const hacer: Accion = async (tarea) => {
    setOcupado(true)
    let bien = true
    try {
      await tarea()
    } catch {
      bien = false
    }
    await cargar()
    if (!bien) setError(textos.servidor.errorAccion)
    setOcupado(false)
    return bien
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-3xl font-bold text-tierra-900">{t.titulo}</h1>
        <button type="button" className="btn-neutro" onClick={() => void cargar()}>
          <RefreshCw size={16} aria-hidden /> {t.actualizar}
        </button>
      </div>
      <p className="mt-2 text-tierra-600">{t.bajada}</p>
      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-granate-100 p-3 text-granate-700">
          {error}
        </p>
      )}
      {!cursos && !error && <p className="mt-4 text-tierra-600">{textos.servidor.cargando}</p>}
      {cursos?.length === 0 && <p className="mt-4 text-tierra-800">{t.ninguno}</p>}
      {cursos?.map((c) => <FichaCurso key={c.id} curso={c} ocupado={ocupado} hacer={hacer} />)}
      {cursos && <NuevoCurso ocupado={ocupado} hacer={hacer} />}
    </div>
  )
}

function FichaCurso({ curso: c, ocupado, hacer }: { curso: CursoDocente; ocupado: boolean; hacer: Accion }) {
  const nueva = siguienteCuadrilla(c.cuadrillas)
  return (
    <section className="card mt-6 p-5" aria-labelledby={`curso-${c.id}`}>
      <h2 id={`curso-${c.id}`} className="text-xl font-bold text-tierra-900">
        {c.nombre} · {c.periodo}
      </h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link to={`/panel?curso=${c.id}`} className="btn-primario">
          <LayoutDashboard size={16} aria-hidden /> {t.panel} <span className="sr-only">{c.nombre}</span>
        </Link>
        <Link to={`/clasificacion?curso=${c.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-bosque-700 hover:underline">
          <Trophy size={15} aria-hidden /> {t.clasificacion} <span className="sr-only">{c.nombre}</span>
        </Link>
      </div>

      <h3 className="mt-4 font-bold text-tierra-900">{t.inscripcion}</h3>
      {c.codigo ? (
        <p className="text-tierra-800">
          {t.codigo}: <strong className="ml-1 whitespace-nowrap font-mono text-2xl text-bosque-800">{codigoVisible(c.codigo)}</strong>
        </p>
      ) : (
        <p className="text-tierra-800">{t.cerrada}</p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={ocupado} className={c.codigo ? 'btn-neutro' : 'btn-primario'} onClick={() => void hacer(() => abrirInscripcion(c.id))}>
          {c.codigo ? t.cambiar : t.abrir}
        </button>
        {c.codigo && (
          <button type="button" disabled={ocupado} className="btn-neutro" onClick={() => void hacer(() => cerrarInscripcion(c.id))}>
            {t.cerrar}
          </button>
        )}
      </div>

      <h3 className="mt-6 font-bold text-tierra-900">{rellenar(t.estudiantes, { n: c.estudiantes.length })}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {c.cuadrillas.map((q) => {
          const n = c.estudiantes.filter((e) => e.cuadrillaId === q.id).length
          const bien = n === 3 || n === 4
          return (
            <li key={q.id} className={`chip ${bien ? 'bg-bosque-100 text-bosque-800' : 'bg-buey-100 text-buey-800'}`}>
              {rellenar(bien ? t.integrantes : t.fueraDeRango, { nombre: q.nombre, n })}
            </li>
          )
        })}
      </ul>
      {c.estudiantes.length === 0 ? (
        <p className="mt-2 text-tierra-600">{t.sinEstudiantes}</p>
      ) : (
        <ul className="mt-3 divide-y divide-tierra-100">
          {c.estudiantes.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="min-w-[10rem] flex-1 text-tierra-900">{e.nombre}</span>
              <select
                aria-label={rellenar(t.cuadrillaDe, { nombre: e.nombre })}
                disabled={ocupado}
                value={e.cuadrillaId ?? ''}
                onChange={(ev) => {
                  const destino = ev.target.value || null
                  void hacer(() => asignarCuadrilla(c.id, e.id, destino))
                }}
                className="rounded-lg border border-tierra-500 bg-white px-2 py-1.5 text-sm text-tierra-900"
              >
                <option value="">{t.sinCuadrilla}</option>
                {c.cuadrillas.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.nombre}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
      <button type="button" disabled={ocupado} className="btn-neutro mt-3" onClick={() => void hacer(() => crearCuadrilla(c.id, nueva))}>
        <Plus size={16} aria-hidden /> {rellenar(t.crearCuadrilla, { nombre: nueva })}
      </button>
    </section>
  )
}

function NuevoCurso({ ocupado, hacer }: { ocupado: boolean; hacer: Accion }) {
  const [nombre, setNombre] = useState('')
  const [periodo, setPeriodo] = useState('')
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (await hacer(() => crearCurso(nombre, periodo))) {
      setNombre('')
      setPeriodo('')
    }
  }
  return (
    <form onSubmit={enviar} className="card mt-6 grid gap-4 p-5 sm:grid-cols-2">
      <h2 className="text-lg font-bold text-tierra-900 sm:col-span-2">{t.nuevo}</h2>
      <Campo etiqueta={t.nombre} required maxLength={120} pattern=".*\S.*" value={nombre} onChange={(e) => setNombre(e.target.value)} />
      <Campo etiqueta={t.periodo} ayuda={t.periodoAyuda} required pattern="[0-9]{4}-[12]" title={t.periodoAyuda} value={periodo} onChange={(e) => setPeriodo(e.target.value)} />
      <button type="submit" disabled={ocupado} className="btn-primario w-fit">
        <Plus size={16} aria-hidden /> {t.crear}
      </button>
    </form>
  )
}
