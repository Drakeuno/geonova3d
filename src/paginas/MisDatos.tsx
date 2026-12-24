import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Download, Send } from 'lucide-react'
import { type Derecho } from '@/datos/privacidad'
import { Alerta, CampoLargo, fecha, fechaHora, Lista, Provisorio } from '@/componentes/privacidad/comunes'
import { descargarArchivo } from '@/componentes/ui/descargar'
import { decidir, leerMisDatos, pedir, useLectura, type Solicitud } from '@/servidor/privacidad'
import { rellenar } from '@/textos/rellenar'
import general from '@/textos/es-CL.json'
import textos from '@/textos/privacidad.json'

// Autoservicio de derechos (RF-19): ver y descargar lo propio, salir de la investigación, retirar la
// autorización de difusión e ingresar solicitudes.

const t = textos.mis
const acciones: Record<string, string> = textos.acciones

export default function MisDatos() {
  const { datos: d, error, ocupado, cargar, hacer } = useLectura(leerMisDatos)
  const [fallo, setFallo] = useState(false)
  const intentar = async (tarea: () => Promise<unknown>) => {
    const bien = await hacer(tarea)
    setFallo(!bien)
    return bien
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-3xl font-bold text-tierra-900">{t.titulo}</h1>
      <p className="mt-2 text-tierra-700">
        {t.bajada}{' '}
        <Link to="/privacidad" className="font-semibold text-bosque-700 underline">
          {textos.aviso.titulo}
        </Link>
      </p>
      <Provisorio />
      {(error || fallo) && <Alerta>{error ? general.servidor.errorCarga : general.servidor.errorAccion}</Alerta>}
      {!d ? (
        error ? (
          <button type="button" className="btn-neutro mt-4" onClick={() => void cargar()}>
            {general.servidor.reintentar}
          </button>
        ) : (
          <p className="mt-4 text-tierra-600">{general.servidor.cargando}</p>
        )
      ) : (
        <>
          <section className="card mt-6 p-5">
            <h2 className="text-xl font-bold text-tierra-900">{t.guardado}</h2>
            <dl className="mt-3 grid gap-x-4 gap-y-2 text-tierra-800 sm:grid-cols-[auto_1fr]">
              {[
                [t.cuenta, d.cuenta.nombre],
                [t.correo, d.cuenta.correo ?? ''],
                [t.cursos, [...d.cursos, ...d.cursos_docente].map((c) => `${c.curso} · ${c.periodo}`).join(', ') || t.ninguno],
                ...(d.cuenta.rol === 'estudiante'
                  ? [
                      [t.conteo.intentos, d.intentos.length],
                      [t.conteo.filas, d.intentos.reduce((s, i) => s + i.libreta.length, 0)],
                      [t.conteo.ayudas, d.ayudas.length + d.pedidos_de_ayuda.length],
                      [t.conteo.xp, d.xp.length],
                    ]
                  : []),
              ].map(([nombre, valor]) => (
                <div key={nombre} className="contents">
                  <dt className="font-semibold">{nombre}</dt>
                  <dd className="break-words">{valor}</dd>
                </div>
              ))}
            </dl>
            <button
              type="button"
              className="btn-primario mt-4"
              onClick={() =>
                descargarArchivo(
                  rellenar(t.archivo, { fecha: new Date().toISOString().slice(0, 10) }),
                  new Blob([JSON.stringify(d.completo, null, 2)], { type: 'application/json' }),
                )
              }
            >
              <Download size={16} aria-hidden /> {t.descargar}
            </button>
            <p className="mt-2 text-sm text-tierra-600">{t.descargarNota}</p>
          </section>

          {d.cuenta.rol === 'estudiante' && (
            <section className="card mt-4 p-5">
              <h2 className="text-xl font-bold text-tierra-900">{t.decisiones}</h2>
              {(
                [
                  ['investigacion', d.participa_en_investigacion, t.participa, t.noParticipa, t.dejar, t.volver],
                  ['difusion', d.autoriza_difusion, t.difunde, t.noDifunde, t.retirar, t.autorizar],
                ] as const
              ).map(([id, si, textoSi, textoNo, quitar, dar]) => (
                <div key={id} className="mt-4 border-t border-tierra-200 pt-4 first-of-type:border-0 first-of-type:pt-0">
                  <h3 className="font-bold text-tierra-900">{textos.finalidades[id].titulo}</h3>
                  <p className="text-sm text-tierra-700">{textos.finalidades[id].texto}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <p role="status" className="min-w-0 flex-1 basis-60 font-semibold text-tierra-900">
                      {si ? textoSi : textoNo}
                    </p>
                    <button type="button" className="btn-neutro" disabled={ocupado} onClick={() => void intentar(() => decidir(id, !si))}>
                      {si ? quitar : dar}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          <Solicitudes solicitudes={d.solicitudes} ocupado={ocupado} onPedir={(derecho, detalle) => intentar(() => pedir(derecho, detalle))} />

          {d.cuenta.rol === 'estudiante' && (
            <section className="card mt-4 p-5">
              <h2 className="text-xl font-bold text-tierra-900">{t.accesos}</h2>
              <p className="text-sm text-tierra-600">{t.accesosNota}</p>
              {d.accesos.length === 0 ? (
                <p className="mt-2 text-tierra-800">{t.sinAccesos}</p>
              ) : (
                <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto text-sm text-tierra-800" tabIndex={0} aria-label={t.accesos}>
                  {d.accesos.map((a) => (
                    <li key={a.en + a.accion}>
                      <span className="font-semibold">{fechaHora(a.en)}</span> · {a.quien ?? textos.administrador} · {acciones[a.accion] ?? a.accion}
                      {a.motivo && <span className="text-tierra-600"> · «{a.motivo}»</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

function Solicitudes({ solicitudes, ocupado, onPedir }: { solicitudes: Solicitud[]; ocupado: boolean; onPedir: (d: Derecho, detalle: string) => Promise<boolean> }) {
  const [derecho, setDerecho] = useState<Derecho>('rectificacion')
  const [detalle, setDetalle] = useState('')
  const [enviada, setEnviada] = useState(false)
  const abierta = solicitudes.some((s) => s.derecho === derecho && !s.respondida_en)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setEnviada(false)
    if (await onPedir(derecho, detalle)) {
      setDetalle('')
      setEnviada(true)
    }
  }

  return (
    <section className="card mt-4 p-5">
      <h2 className="text-xl font-bold text-tierra-900">{t.solicitudes}</h2>
      <p className="text-sm text-tierra-600">{t.solicitudesNota}</p>
      {solicitudes.length > 0 && (
        <ul className="mt-3 space-y-3">
          {solicitudes.map((s) => (
            <li key={s.id} className="rounded-xl bg-tierra-100 p-3 text-tierra-800">
              <p className="font-semibold">{t.derechos[s.derecho]}</p>
              <p className="whitespace-pre-line break-words text-sm">{s.detalle}</p>
              {s.motivo_prorroga && <p className="mt-1 text-sm">{rellenar(t.prorroga, { motivo: s.motivo_prorroga })}</p>}
              {s.resultado && s.respondida_en ? (
                <p className="mt-2 whitespace-pre-line break-words text-sm">
                  <span className="font-semibold">{rellenar(t.respondida, { resultado: textos.resultados[s.resultado], fecha: fecha(s.respondida_en) })}:</span> {s.respuesta}
                </p>
              ) : (
                <p className="mt-1 text-sm font-semibold">{rellenar(t.pendiente, { fecha: fecha(s.ingresada_en), vence: fecha(s.vence_en) })}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={enviar} className="mt-4 space-y-3">
        <Lista etiqueta={t.derecho} opciones={t.derechos} valor={derecho} onCambio={setDerecho} />
        {derecho === 'supresion' && <p className="text-sm text-tierra-700">{t.notaSupresion}</p>}
        <CampoLargo etiqueta={t.detalle} required minLength={10} maxLength={1000} value={detalle} onChange={(e) => setDetalle(e.target.value)} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primario" disabled={ocupado || abierta || detalle.trim().length < 10}>
            <Send size={16} aria-hidden /> {t.enviar}
          </button>
          <p role="status" className="text-sm font-semibold text-bosque-700">
            {enviada ? t.enviada : abierta ? t.abierta : ''}
          </p>
        </div>
      </form>
    </section>
  )
}
