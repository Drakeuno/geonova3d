import { z } from 'zod'
import { esquemaAuditoria, estacionesAuditoria } from '@/datos/auditoria'
import { MISIONES } from '@/datos/misiones'
import { esquemaParametros } from '@/datos/parametros'
import { leerEscenario } from '@/motor/escenarios'
import { rangoDesdeParametros } from '@/motor/lecturas'
import { registroVacio } from '@/motor/libreta'
import { recompensaPorAprobacion, type MovimientoXp } from '@/motor/puntaje'
import { modoDelActo, partesDelIntento, sesionReal, sesionSimulada } from '@/misiones/contexto'
import { configMision, entregarMision, esJugable, opcionesDelIntento } from '@/misiones/definiciones'
import { prepararSesion } from '@/misiones/m23'
import { prepararAuditoria } from '@/misiones/m31'
import type { Evaluacion } from '@/misiones/tipos'
import { esquemaCompanero, esquemaIntento, libretaDelCompanero, parteServidor, registroDesdeServidor } from './formas'

// Evaluación de una entrega con lo que hay guardado en la base, y nada que venga del navegador. Es el
// mismo motor del juego: la función `entregar` (supabase/functions) solo lee, llama a esto y registra.

const esquemaDatos = z.object({
  intento: esquemaIntento,
  parametros: esquemaParametros,
  /** Terreno de la misión y, en la 3.1, el perfil de la contratista: los de la base, no los del sitio. */
  terreno: z.looseObject({}),
  auditoria: esquemaAuditoria.nullable(),
  /** 2.3 entre dos cuadrillas: la otra, si ya se sumó. */
  companero: esquemaCompanero.nullish(),
})

export type EntregaEvaluada =
  | { tipo: 'bloqueada'; motivos: string[] }
  | { tipo: 'evaluada'; evaluacion: Evaluacion; evaluacionDocente: boolean; recompensa: MovimientoXp[] }

export function evaluarEntrega(datos: unknown): EntregaEvaluada {
  const { intento, parametros, terreno, auditoria, companero } = esquemaDatos.parse(datos)
  const id = intento.mision_id
  const mision = MISIONES.find((m) => m.id === id)
  if (!mision || !esJugable(id)) throw new Error(`La misión ${id} no existe`)

  // 2.3: en un encuentro, el tramo que le tocó; con la cuadrilla simulada, siempre el A.
  const tramo = intento.encuentro?.tramo ?? 'A'
  const rango = rangoDesdeParametros(parametros.lectura)
  const config = configMision(id, opcionesDelIntento(parametros, { piel: intento.piel ?? undefined }, tramo))
  const escenario = leerEscenario(terreno, rango)
  if (escenario.escenario !== config.escenario) throw new Error(`La ${id} pide el terreno ${config.escenario} y llegó ${escenario.escenario}`)
  const cooperativa = config.etapa === 'cooperativa'
  const prep = cooperativa ? prepararSesion(escenario, rango, intento.semilla, intento.encuentro ? ['A', 'B'] : [tramo], parametros.errorGroseroMm) : null
  const partes = partesDelIntento(config, escenario, rango, intento.semilla, prep, tramo).map((p) => ({
    ...p,
    registro: registroDesdeServidor(intento.filas, parteServidor(cooperativa ? tramo : p.id), p.pr),
  }))
  const principal = partes[0]

  const r = entregarMision(config, {
    escenario,
    parametros,
    registro: principal?.registro ?? registroVacio({ punto: '', cotaMm: 0 }),
    modo: modoDelActo(parametros, mision.acto),
    lecturas: principal?.lecturas ?? [],
    partes: Object.fromEntries(partes.map((p) => [p.id, { registro: p.registro, lecturas: p.lecturas }])),
    auditoria:
      config.etapa === 'auditoria' && auditoria ? prepararAuditoria(estacionesAuditoria(auditoria), rango, intento.semilla, parametros.errorGroseroMm) : null,
    compensacion: intento.estado.compensacion,
    perfil: intento.estado.perfil,
    formulario: intento.estado.formularios[cooperativa ? tramo : '_'] ?? {},
    cooperativa: !prep || !principal
      ? null
      : intento.encuentro
        ? sesionReal(escenario, prep, tramo, libretaDelCompanero(companero?.filas, tramo), companero?.formulario ?? {})
        : sesionSimulada(escenario, prep, tramo, intento.semilla, principal.registro),
  })
  if (r.tipo === 'bloqueada') return r
  return {
    tipo: 'evaluada',
    evaluacion: r.evaluacion,
    evaluacionDocente: config.evaluacionDocente ?? false,
    recompensa: r.evaluacion.aprobada ? recompensaPorAprobacion({ mision, ...r.evaluacion.desempeno }, parametros.xp) : [],
  }
}
