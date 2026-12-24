import { useState } from 'react'
import { CheckCircle2, Download, Gavel, Upload, XCircle } from 'lucide-react'
import { MISIONES } from '@/datos/misiones'
import type { Parametros } from '@/datos/parametros'
import type { Criterio as CriterioEntrega } from '@/misiones/tipos'
import { CRITERIOS, porcentajeEvaluador, veredictoComision, type Criterio, type EvaluacionEvaluador, type Veredicto } from '@/motor/evaluacionOral'
import { formatearNumero } from '@/motor/numeros'
import { rellenar } from '@/textos/rellenar'
import textos from '@/textos/es-CL.json'
import { Desplazable } from '@/componentes/ui/Desplazable'

// Panel docente: defensas orales de la 3.2 y la 3.3 ante la Comisión de Parques (§5, §14 y CP-07).
// El docente carga la evidencia y la rúbrica de cada evaluador (4 criterios, 1 a 4); el veredicto
// sale por mayoría y, si aprueba, otorga la insignia y el XP de la misión. De dónde salen las defensas y dónde
// quedan los archivos lo pone cada modo: ComisionDemo (este navegador) o PanelCurso (servidor).

const t = textos.comision

export interface Defensa {
  id: string
  estudiante: string
  cuadrilla: string
  misionId: string
  /** Cuándo se pidió. */
  en: number
  criterios: CriterioEntrega[]
  /** Null: espera a la comisión. `evidencia`: nombre del archivo, si se puede descargar. */
  veredicto: { aprobada: boolean; favor: number; total: number; evidencia: string | null } | null
}

export interface RegistroVeredicto {
  evaluadores: EvaluacionEvaluador[]
  veredicto: Veredicto
  archivo: File
}

interface Props {
  parametros: Parametros
  defensas: Defensa[]
  docente: string
  /** Tamaño máximo de la evidencia, en bytes. */
  maximoArchivo?: number
  /** Devuelve si quedó registrado. */
  onRegistrar: (d: Defensa, r: RegistroVeredicto) => Promise<boolean>
  onDescargar: (d: Defensa) => void
}

export function Comision({ defensas, onDescargar, ...p }: Props) {
  const pendientes = defensas.filter((d) => !d.veredicto)
  const resueltas = defensas.filter((d) => d.veredicto)

  return (
    <section className="card mt-6 overflow-hidden" aria-labelledby="titulo-comision">
      <header className="flex items-center gap-3 border-b border-tierra-200 bg-tierra-100/60 px-5 py-3">
        <Gavel size={22} className="text-poncho-700" aria-hidden />
        <div>
          <h2 id="titulo-comision" className="text-lg font-bold text-tierra-900">
            {t.titulo}
          </h2>
          <p className="text-xs text-tierra-600">{rellenar(t.bajada, { pct: p.parametros.evaluacionOral.aprobacionMinimaPct })}</p>
        </div>
      </header>
      <div className="space-y-5 p-5">
        {pendientes.length === 0 ? <p className="text-tierra-600">{t.sinPendientes}</p> : pendientes.map((d) => <FichaDefensa key={d.id} defensa={d} {...p} />)}

        {resueltas.length > 0 && (
          <div>
            <h3 className="font-display font-bold text-tierra-900">{t.historial}</h3>
            <ul className="mt-2 divide-y divide-tierra-100 text-sm">
              {resueltas.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  {d.veredicto!.aprobada ? <CheckCircle2 size={16} className="text-bosque-700" aria-hidden /> : <XCircle size={16} className="text-granate-600" aria-hidden />}
                  <span className="font-semibold">{d.estudiante}</span>
                  <span>
                    {d.misionId} · {MISIONES.find((x) => x.id === d.misionId)?.titulo}
                  </span>
                  <span className="text-tierra-600">{rellenar(t.votos, { favor: d.veredicto!.favor, total: d.veredicto!.total })}</span>
                  {d.veredicto!.evidencia && (
                    <button type="button" className="btn-neutro px-2 py-1 text-xs" onClick={() => onDescargar(d)}>
                      <Download size={14} aria-hidden /> <span className="break-all">{d.veredicto!.evidencia}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

interface Evaluador {
  nombre: string
  esDocente: boolean
  puntajes: Partial<Record<Criterio, number>>
}

function FichaDefensa({ defensa, docente, parametros, maximoArchivo = Infinity, onRegistrar }: { defensa: Defensa } & Omit<Props, 'defensas' | 'onDescargar'>) {
  const mision = MISIONES.find((m) => m.id === defensa.misionId)!
  const [archivo, setArchivo] = useState<File | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [evaluadores, setEvaluadores] = useState<Evaluador[]>(() =>
    Array.from({ length: parametros.evaluacionOral.evaluadores }, (_, i) => ({
      nombre: i === 0 ? rellenar(t.docente, { nombre: docente }) : rellenar(t.par, { n: i }),
      esDocente: i === 0,
      puntajes: {},
    })),
  )
  const completos = evaluadores.every((e) => CRITERIOS.every((c) => e.puntajes[c] !== undefined))
  const conPuntajes = evaluadores.map((e) => ({ evaluadorId: e.nombre, esDocente: e.esDocente, puntajes: e.puntajes as Record<Criterio, number> }))
  const veredicto = completos ? veredictoComision(conPuntajes, parametros.evaluacionOral.aprobacionMinimaPct) : null
  const puntuar = (i: number, c: Criterio, v: string) =>
    setEvaluadores(evaluadores.map((e, j) => (j === i ? { ...e, puntajes: { ...e.puntajes, [c]: v ? Number(v) : undefined } } : e)))

  const muyGrande = archivo !== null && archivo.size > maximoArchivo
  const registrar = async () => {
    if (!veredicto || !archivo || muyGrande) return
    setGuardando(true)
    // Si no quedó registrado, los puntajes siguen aquí para intentarlo de nuevo.
    if (!(await onRegistrar(defensa, { evaluadores: conPuntajes, veredicto, archivo }))) setGuardando(false)
  }

  return (
    <article className="rounded-2xl border border-tierra-200 p-4" aria-label={rellenar(t.defensaDe, { nombre: defensa.estudiante, mision: defensa.misionId })}>
      <h3 className="font-display text-lg font-bold text-tierra-900">
        {defensa.estudiante} · {defensa.misionId} {mision.titulo}
      </h3>
      <p className="text-sm text-tierra-600">
        {rellenar(t.solicitud, { cuadrilla: defensa.cuadrilla || textos.servidor.cursos.sinCuadrilla, fecha: new Date(defensa.en).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' }) })}
      </p>
      {defensa.criterios.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer font-semibold text-tierra-800">{t.parteAutomatica}</summary>
          <ul className="mt-1 space-y-0.5">
            {defensa.criterios.map((c) => (
              <li key={c.id} className="flex items-start gap-1.5">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-bosque-700" aria-hidden /> {c.texto}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-3">
        <label className="block text-xs font-semibold text-tierra-700">
          {t.evidencia}
          <input type="file" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
        </label>
        <p className="mt-1 flex items-center gap-1 text-xs text-tierra-600">
          <Upload size={12} aria-hidden /> {archivo ? rellenar(t.archivo, { nombre: archivo.name, kb: formatearNumero(archivo.size / 1024, 0) }) : t.evidenciaAyuda}
        </p>
        {muyGrande && (
          <p role="alert" className="mt-1 text-sm font-semibold text-granate-700">
            {rellenar(t.muyGrande, { mb: formatearNumero(maximoArchivo / 1_048_576, 0) })}
          </p>
        )}
      </div>

      <Desplazable etiqueta={textos.zonas.rubrica} className="mt-3">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b-2 border-tierra-300 text-left text-xs font-semibold text-tierra-700">
              <th scope="col" className="px-2 py-2">{t.criterio}</th>
              {evaluadores.map((e, i) => (
                <th key={i} scope="col" className="px-2 py-2">
                  <input
                    aria-label={rellenar(t.nombreEvaluador, { n: i + 1 })}
                    value={e.nombre}
                    onChange={(ev) => setEvaluadores(evaluadores.map((x, j) => (j === i ? { ...x, nombre: ev.target.value } : x)))}
                    className="w-full rounded border border-tierra-300 px-1.5 py-1 text-xs font-semibold"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-tierra-100">
            {CRITERIOS.map((c) => (
              <tr key={c}>
                <th scope="row" className="px-2 py-1.5 text-left font-semibold">
                  {textos.asamblea.criterios[c].nombre}
                </th>
                {evaluadores.map((e, i) => (
                  <td key={i} className="px-2 py-1.5">
                    <select
                      aria-label={rellenar(t.puntaje, { criterio: textos.asamblea.criterios[c].nombre, evaluador: e.nombre })}
                      value={e.puntajes[c] ?? ''}
                      onChange={(ev) => puntuar(i, c, ev.target.value)}
                      className="w-full rounded border border-tierra-300 bg-white px-1.5 py-1"
                    >
                      <option value="">—</option>
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </td>
                ))}
              </tr>
            ))}
            <tr className="bg-tierra-50 text-xs">
              <th scope="row" className="px-2 py-1.5 text-left">
                {t.promedio}
              </th>
              {evaluadores.map((e, i) => {
                const listo = CRITERIOS.every((c) => e.puntajes[c] !== undefined)
                const pct = listo ? porcentajeEvaluador(conPuntajes[i]) : null
                return (
                  <td key={i} className="px-2 py-1.5 font-mono">
                    {pct === null ? '·' : `${formatearNumero(pct, 0)} % · ${pct >= parametros.evaluacionOral.aprobacionMinimaPct ? t.aprueba : t.noAprueba}`}
                  </td>
                )
              })}
            </tr>
          </tbody>
        </table>
      </Desplazable>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p role="status" className={`text-sm font-semibold ${veredicto ? (veredicto.aprobada ? 'text-bosque-700' : 'text-granate-700') : 'text-tierra-600'}`}>
          {veredicto
            ? rellenar(veredicto.aprobada ? t.veredictoAprobada : t.veredictoRechazada, {
                favor: veredicto.votosFavor,
                total: veredicto.votosFavor + veredicto.votosContra,
                desempate: veredicto.desempateDocente ? textos.entrega.comision.desempate : '',
              })
            : t.faltanPuntajes}
        </p>
        <button type="button" className="btn-primario" disabled={!veredicto || !archivo || muyGrande || guardando} onClick={() => void registrar()}>
          <Gavel size={16} aria-hidden /> {t.registrar}
        </button>
      </div>
    </article>
  )
}
