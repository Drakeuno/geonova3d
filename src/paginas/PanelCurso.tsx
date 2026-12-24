import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { aplicarAjustes } from '@/datos/configuracion'
import { useParametros } from '@/estado/parametros'
import { useUsuario } from '@/estado/sesion'
import { Comision } from '@/componentes/docente/Comision'
import { Configuracion } from '@/componentes/docente/Configuracion'
import { DescargaConMotivo } from '@/componentes/privacidad/DescargaConMotivo'
import { PestanasPanel } from '@/componentes/docente/PestanasPanel'
import { Seguimiento } from '@/componentes/docente/Seguimiento'
import { TodasAbiertas } from '@/componentes/docente/TodasAbiertas'
import { abrirTodas, descargarEvidencia, EVIDENCIA_MAXIMA, guardarAjustes, registrarVeredicto, usePanelCurso } from '@/servidor/panel'
import { anotarExportacion } from '@/servidor/privacidad'
import textos from '@/textos/es-CL.json'

// Panel docente de un curso real (`/panel?curso=`): las mismas secciones de la demo, con los datos del
// servidor.

const t = textos.servidor.panel

export default function PanelCurso() {
  const [busqueda] = useSearchParams()
  const cursoId = busqueda.get('curso')!
  const usuario = useUsuario()
  const { base } = useParametros()
  const { panel, revision, error, ocupado, leer, hacer } = usePanelCurso(cursoId)
  const [aviso, setAviso] = useState<string | null>(null)
  const [fallo, setFallo] = useState(false)
  const vigentes = base && panel ? aplicarAjustes(base, panel.ajustes) : null

  const accion = async (tarea: () => Promise<void>) => {
    const bien = await hacer(tarea)
    setFallo(!bien)
    return bien
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Link to="/panel" className="inline-flex items-center gap-1 text-sm font-semibold text-bosque-700 hover:underline">
        <ArrowLeft size={16} aria-hidden /> {textos.servidor.navCursos}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-3xl font-bold text-tierra-900">{panel ? `${panel.nombre} · ${panel.periodo}` : textos.panel.titulo}</h1>
        <button type="button" className="btn-neutro" disabled={ocupado} onClick={() => void leer()}>
          <RefreshCw size={16} aria-hidden /> {textos.servidor.cursos.actualizar}
        </button>
      </div>
      <p className="mt-2 text-tierra-600">{textos.panel.bajada}</p>
      {(error || fallo) && (
        <p role="alert" className="mt-4 rounded-xl bg-granate-100 p-3 text-granate-700">
          {error ? textos.servidor.errorCarga : textos.servidor.errorAccion}
        </p>
      )}
      {!panel || !base || !vigentes ? (
        !error && <p className="mt-6 text-tierra-600">{textos.servidor.cargando}</p>
      ) : (
        <PestanasPanel defensas={panel.defensas.filter((d) => !d.veredicto).length}>
          {(seccion, ir) =>
            seccion === 'seguimiento' ? (
              panel.curso.cuadrillas.length ? (
                <Seguimiento real descarga={(descargar) => <DescargaConMotivo onAnotar={(motivo) => anotarExportacion(cursoId, motivo)} onDescargar={descargar} />} curso={panel.curso} viajes={panel.viajes} fallasAntesDePista={vigentes.parametros.reintentos.fallasAntesDePista} onIrComision={() => ir('comision')} />
              ) : (
                <p className="text-tierra-800">{textos.servidor.cursos.sinEstudiantes}</p>
              )
            ) : seccion === 'comision' ? (
              <Comision
                parametros={vigentes.parametros}
                defensas={panel.defensas}
                docente={usuario?.nombre ?? ''}
                maximoArchivo={EVIDENCIA_MAXIMA}
                onRegistrar={(d, r) => accion(() => registrarVeredicto(d, r))}
                onDescargar={(d) => {
                  const { rutaEvidencia } = panel.defensas.find((x) => x.id === d.id)!
                  if (rutaEvidencia) descargarEvidencia(d.id, rutaEvidencia, d.veredicto?.evidencia ?? 'evidencia').catch(() => setFallo(true))
                }}
              />
            ) : (
              <>
                <TodasAbiertas abiertas={panel.todasAbiertas} titulo={t.orden} texto={t.todasAbiertas} ocupado={ocupado} onAlternar={() => void accion(() => abrirTodas(cursoId, !panel.todasAbiertas))} />
                <div className="mt-6">
                  <Configuracion
                    key={revision}
                    base={base}
                    ajustes={panel.ajustes}
                    ajustesInvalidos={vigentes.invalidos}
                    aviso={aviso}
                    bajada={t.configuracion}
                    notas={t.notas}
                    onEditar={() => setAviso(null)}
                    onGuardar={(a) => void accion(() => guardarAjustes(cursoId, a)).then((bien) => setAviso(bien ? textos.configuracion.guardado : null))}
                    onRestablecer={() => void accion(() => guardarAjustes(cursoId, {})).then((bien) => setAviso(bien ? textos.configuracion.restablecido : null))}
                  />
                </div>
              </>
            )
          }
        </PestanasPanel>
      )}
    </div>
  )
}
