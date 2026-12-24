import { MISIONES } from '@/datos/misiones'
import type { Parametros } from '@/datos/parametros'
import { USUARIOS_DEMO } from '@/datos/usuariosDemo'
import { claveEvidencia, descargarEvidencia, guardarEvidencia } from '@/estado/evidencias'
import { claveMision, useViaje } from '@/estado/viaje'
import { porcentajeEvaluador } from '@/motor/evaluacionOral'
import { recompensaPorAprobacion } from '@/motor/puntaje'
import { criterioComision } from '@/misiones/comunes'
import { Comision, type Defensa, type RegistroVeredicto } from './Comision'

// Comisión de la demo: las defensas y su evidencia están en este navegador.

const DEFENSAS = ['3.2', '3.3'] as const
const estudiantes = USUARIOS_DEMO.filter((u) => u.rol === 'estudiante')

/** Cuántas defensas esperan a la comisión. */
export const useDefensasPendientes = () =>
  useViaje((s) => estudiantes.reduce((n, u) => n + DEFENSAS.filter((m) => s.viajes[u.id]?.[m]?.estado === 'en_evaluacion').length, 0))

export function ComisionDemo({ parametros }: { parametros: Parametros }) {
  const { viajes, evaluaciones, registrarVeredicto } = useViaje()
  const defensas = estudiantes.flatMap((u) =>
    DEFENSAS.flatMap((m): Defensa[] => {
      const e = evaluaciones[claveMision(u.id, m)]
      const pendiente = viajes[u.id]?.[m]?.estado === 'en_evaluacion'
      if (!e || (!pendiente && !e.veredicto)) return []
      const v = pendiente ? undefined : e.veredicto
      return [
        {
          id: claveMision(u.id, m),
          estudiante: u.nombre,
          cuadrilla: u.cuadrilla ?? '',
          misionId: m,
          en: e.en,
          criterios: e.criterios,
          veredicto: v ? { aprobada: v.aprobada, favor: v.votosFavor, total: v.votosFavor + v.votosContra, evidencia: v.evidencia?.nombre ?? null } : null,
        },
      ]
    }),
  )
  const archivoDe = (d: Defensa) => claveEvidencia(d.id.split(':')[0], d.misionId, evaluaciones[d.id].intento)

  const registrar = async (d: Defensa, { evaluadores, veredicto, archivo }: RegistroVeredicto) => {
    await guardarEvidencia(archivoDe(d), archivo)
    registrarVeredicto(
      d.id.split(':')[0],
      d.misionId,
      {
        ...veredicto,
        evaluadores: evaluadores.map((e) => ({ nombre: e.evaluadorId, esDocente: e.esDocente, puntajes: e.puntajes, porcentaje: porcentajeEvaluador(e) })),
        evidencia: { nombre: archivo.name, tamano: archivo.size, tipo: archivo.type },
        en: Date.now(),
      },
      criterioComision({ aprobada: veredicto.aprobada, favor: veredicto.votosFavor, contra: veredicto.votosContra, desempate: veredicto.desempateDocente }),
      recompensaPorAprobacion({ mision: MISIONES.find((m) => m.id === d.misionId)!, ...evaluaciones[d.id].desempeno }, parametros.xp),
    )
    return true
  }

  return (
    <Comision
      parametros={parametros}
      defensas={defensas}
      docente={USUARIOS_DEMO.find((u) => u.rol === 'docente')?.nombre ?? ''}
      onRegistrar={registrar}
      onDescargar={(d) => void descargarEvidencia(archivoDe(d))}
    />
  )
}
