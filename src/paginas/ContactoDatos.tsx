import { useState } from 'react'
import { Download } from 'lucide-react'
import { CAMPOS_INVESTIGACION, diasRestantes, type ResultadoSolicitud } from '@/datos/privacidad'
import { aCsv, descargarCsv } from '@/componentes/docente/csv'
import { Alerta, CampoLargo, fecha, fechaHora, Lista } from '@/componentes/privacidad/comunes'
import { Desplazable } from '@/componentes/ui/Desplazable'
import { exportarInvestigacion, leerPanelDatos, prorrogar, responder, useLectura, type PanelDatos } from '@/servidor/privacidad'
import { rellenar } from '@/textos/rellenar'
import general from '@/textos/es-CL.json'
import textos from '@/textos/privacidad.json'

// Página del contacto de datos: solicitudes con su plazo, exportación de investigación y bitácora.

const t = textos.contacto
const acciones: Record<string, string> = textos.acciones
type Intentar = (tarea: () => Promise<unknown>) => Promise<boolean>

export default function ContactoDatos() {
  const { datos: d, error, ocupado, hacer } = useLectura(leerPanelDatos)
  const [fallo, setFallo] = useState(false)
  const intentar: Intentar = async (tarea) => {
    const bien = await hacer(tarea)
    setFallo(!bien)
    return bien
  }
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-3xl font-bold text-tierra-900">{t.titulo}</h1>
      <p className="mt-2 text-tierra-700">{t.bajada}</p>
      {(error || fallo) && <Alerta>{error ? general.servidor.errorCarga : general.servidor.errorAccion}</Alerta>}
      {!d ? (
        !error && <p className="mt-4 text-tierra-600">{general.servidor.cargando}</p>
      ) : (
        <>
          <section className="mt-6">
            <h2 className="text-xl font-bold text-tierra-900">{t.solicitudes}</h2>
            {d.solicitudes.length === 0 && <p className="mt-1 text-tierra-700">{t.sinSolicitudes}</p>}
            <ul className="mt-3 space-y-3">
              {d.solicitudes.map((s) => (
                <li key={s.id}>
                  <TarjetaSolicitud solicitud={s} ocupado={ocupado} intentar={intentar} />
                </li>
              ))}
            </ul>
          </section>
          <Exportacion cursos={d.cursos} ocupado={ocupado} intentar={intentar} />
          <Bitacora filas={d.bitacora} />
        </>
      )}
    </div>
  )
}

function TarjetaSolicitud({ solicitud: s, ocupado, intentar }: { solicitud: PanelDatos['solicitudes'][number]; ocupado: boolean; intentar: Intentar }) {
  const [resultado, setResultado] = useState<ResultadoSolicitud>('acogida')
  const [respuesta, setRespuesta] = useState('')
  const [motivo, setMotivo] = useState('')
  const dias = diasRestantes(s.vence_en)
  return (
    <article className="card p-5">
      <h3 className="font-bold text-tierra-900">{textos.mis.derechos[s.derecho]}</h3>
      <p className="break-words text-sm text-tierra-600">{s.nombre ? `${s.nombre} · ${s.correo}` : t.suprimida}</p>
      <p className="mt-2 whitespace-pre-line break-words text-tierra-800">{s.detalle}</p>
      {s.motivo_prorroga && <p className="mt-1 text-sm text-tierra-700">{rellenar(textos.mis.prorroga, { motivo: s.motivo_prorroga })}</p>}
      {s.resultado && s.respondida_en ? (
        <p className="mt-3 whitespace-pre-line break-words rounded-xl bg-tierra-100 p-3 text-sm text-tierra-800">
          <span className="font-semibold">{rellenar(textos.mis.respondida, { resultado: textos.resultados[s.resultado], fecha: fecha(s.respondida_en) })}:</span> {s.respuesta}
        </p>
      ) : (
        <>
          <p className={`mt-2 text-sm font-semibold ${dias <= 7 ? 'text-granate-700' : 'text-tierra-800'}`}>
            {rellenar(dias > 0 ? t.plazo : t.vencida, { n: dias, fecha: fecha(s.vence_en) })}
          </p>
          <form
            className="mt-3 space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              void intentar(() => responder(s.id, resultado, respuesta))
            }}
          >
            <Lista etiqueta={t.resultado} opciones={textos.resultados} valor={resultado} onCambio={setResultado} />
            {s.derecho === 'supresion' && <p className="text-sm text-tierra-700">{t.notaSupresion}</p>}
            <CampoLargo etiqueta={t.respuesta} nota={t.respuestaNota} required minLength={10} maxLength={2000} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} />
            <button type="submit" className="btn-primario" disabled={ocupado || respuesta.trim().length < 10}>
              {t.responder}
            </button>
          </form>
          {!s.motivo_prorroga && dias > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-bosque-700">{t.ampliar}</summary>
              <form
                className="mt-2 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  void intentar(() => prorrogar(s.id, motivo))
                }}
              >
                <CampoLargo etiqueta={t.motivoProrroga} required minLength={10} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                <button type="submit" className="btn-neutro" disabled={ocupado || motivo.trim().length < 10}>
                  {t.ampliar}
                </button>
              </form>
            </details>
          )}
        </>
      )}
    </article>
  )
}

function Exportacion({ cursos, ocupado, intentar }: { cursos: PanelDatos['cursos']; ocupado: boolean; intentar: Intentar }) {
  const [motivo, setMotivo] = useState('')
  const descargar = (c: PanelDatos['cursos'][number]) =>
    intentar(async () => {
      const filas = await exportarInvestigacion(c.id, motivo)
      descargarCsv(rellenar(t.archivo, { periodo: c.periodo, fecha: new Date().toISOString().slice(0, 10) }), aCsv([...CAMPOS_INVESTIGACION], filas))
    })
  return (
    <section className="card mt-8 p-5">
      <h2 className="text-xl font-bold text-tierra-900">{t.investigacion}</h2>
      <p className="mt-1 text-sm text-tierra-700">{t.investigacionNota}</p>
      <details className="mt-2 text-sm text-tierra-800">
        <summary className="cursor-pointer font-semibold text-bosque-700">{t.campos}</summary>
        <dl className="mt-2 space-y-1">
          {CAMPOS_INVESTIGACION.map((c) => (
            <div key={c}>
              <dt className="inline break-words font-mono">{c}</dt>
              <dd className="inline"> — {textos.camposInvestigacion[c]}</dd>
            </div>
          ))}
        </dl>
      </details>
      <div className="mt-4">
        <CampoLargo etiqueta={t.motivo} nota={textos.exportar.corto} rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </div>
      <ul className="mt-3 divide-y divide-tierra-200">
        {cursos.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1 basis-60 text-tierra-900">
              <span className="font-semibold">
                {c.nombre} · {c.periodo}
              </span>
              {!c.exportable && <span className="block text-sm text-tierra-600">{t.pocas}</span>}
            </span>
            <button type="button" className="btn-neutro" disabled={ocupado || !c.exportable || motivo.trim().length < 10} onClick={() => void descargar(c)}>
              <Download size={15} aria-hidden /> {t.exportar} <span className="sr-only">{c.nombre}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Bitacora({ filas }: { filas: PanelDatos['bitacora'] }) {
  const c = t.columnas
  return (
    <section className="mt-8">
      <h2 className="text-xl font-bold text-tierra-900">{t.bitacora}</h2>
      <p className="text-sm text-tierra-600">{t.bitacoraNota}</p>
      <Desplazable etiqueta={t.bitacora} className="card mt-3">
        <table className="w-full text-left text-sm text-tierra-800">
          <thead className="bg-tierra-100">
            <tr>
              {[c.en, c.quien, c.accion, c.curso, c.personas, c.motivo].map((x) => (
                <th key={x} scope="col" className="whitespace-nowrap px-3 py-2">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-tierra-100">
            {filas.map((f) => (
              <tr key={f.id}>
                <td className="whitespace-nowrap px-3 py-2">{fechaHora(f.en)}</td>
                <td className="px-3 py-2">{f.quien ?? textos.administrador}</td>
                <td className="px-3 py-2">{acciones[f.accion] ?? f.accion}</td>
                <td className="px-3 py-2">{f.curso}</td>
                <td className="px-3 py-2">{f.personas}</td>
                <td className="px-3 py-2">{f.motivo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Desplazable>
    </section>
  )
}
