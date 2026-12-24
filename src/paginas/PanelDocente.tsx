import { useState } from 'react'
import { useCurso } from '@/estado/cuadrillas'
import { useAjustes, useParametros } from '@/estado/parametros'
import { useViaje } from '@/estado/viaje'
import { ComisionDemo, useDefensasPendientes } from '@/componentes/docente/ComisionDemo'
import { Configuracion } from '@/componentes/docente/Configuracion'
import { PestanasPanel } from '@/componentes/docente/PestanasPanel'
import { Seguimiento } from '@/componentes/docente/Seguimiento'
import { TodasAbiertas } from '@/componentes/docente/TodasAbiertas'
import textos from '@/textos/es-CL.json'

// Panel docente de la demo (RF-08): seguimiento por cuadrilla, comisión de las defensas orales (3.2 y 3.3)
// y configuración del juego, con lo guardado en este navegador. Con cuentas, PanelCurso.

const t = textos.panel

export default function PanelDocente() {
  const { estado, parametros, base, ajustes, ajustesInvalidos, error } = useParametros()
  const { guardar, restablecer, guardadosEn } = useAjustes()
  const { todasAbiertas, alternarTodasAbiertas } = useViaje()
  const defensas = useDefensasPendientes()
  const [aviso, setAviso] = useState<string | null>(null)

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-bold text-tierra-900">{t.titulo}</h1>
      <p className="mt-2 text-tierra-600">{t.bajada}</p>
      <PestanasPanel defensas={defensas}>
        {(seccion, ir) =>
          estado === 'error' ? (
            <p role="alert" className="rounded-xl bg-granate-100 p-3 text-granate-700">
              {t.error}: {error}
            </p>
          ) : !parametros || !base ? (
            <p className="text-tierra-600">{t.cargando}</p>
          ) : seccion === 'seguimiento' ? (
            <SeguimientoDemo fallasAntesDePista={parametros.reintentos.fallasAntesDePista} onIrComision={() => ir('comision')} />
          ) : seccion === 'comision' ? (
            <ComisionDemo parametros={parametros} />
          ) : (
            <>
              <TodasAbiertas abiertas={todasAbiertas} texto={t.demo.texto} onAlternar={alternarTodasAbiertas} />
              <div className="mt-6">
                {/* Si otra pestaña guarda ajustes, el formulario parte de nuevo desde lo guardado. */}
                <Configuracion
                  key={guardadosEn ?? 0}
                  base={base}
                  ajustes={ajustes}
                  ajustesInvalidos={ajustesInvalidos}
                  aviso={aviso}
                  onEditar={() => setAviso(null)}
                  onGuardar={(a) => {
                    guardar(a)
                    setAviso(textos.configuracion.guardado)
                  }}
                  onRestablecer={() => {
                    restablecer()
                    setAviso(textos.configuracion.restablecido)
                  }}
                />
              </div>
            </>
          )
        }
      </PestanasPanel>
    </div>
  )
}

function SeguimientoDemo(p: { fallasAntesDePista: number; onIrComision: () => void }) {
  const { curso, error } = useCurso()
  const viajes = useViaje((s) => s.viajes)
  if (error)
    return (
      <p role="alert" className="rounded-xl bg-granate-100 p-3 text-granate-700">
        {textos.cuadrilla.error}: {error}
      </p>
    )
  return curso ? <Seguimiento curso={curso} viajes={viajes} {...p} /> : <p className="text-tierra-600">{textos.seguimiento.cargando}</p>
}
