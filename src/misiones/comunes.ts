import type { LecturaPlanificada } from '@/motor/escenarios'
import { mismoNombre, type FilaCalculada } from '@/motor/desniveles'
import {
  calcularRegistro,
  revisarCalculosJugador,
  revisarParaEntrega,
  sinErroresRegistro,
  type FilaLibreta,
  type ModoCalculo,
  type RegistroLibreta,
} from '@/motor/libreta'
import { toleranciaCierreMm } from '@/motor/desniveles'
import { longitudRecorridoM } from '@/motor/escenarios'
import { formatearNumero, parsearMetrosAMm, parsearNumero, type Mm } from '@/motor/numeros'
import { rellenar } from '@/textos/rellenar'
import textos from '@/textos/es-CL.json'
import type { ContextoEntrega, Criterio, Evaluacion, Formulario } from './tipos'

// Revisiones que comparten las misiones con libreta: que siga el recorrido, que esté completa, que
// las cuentas del jugador cuadren con sus lecturas y que las distancias sean las de la cinta.

const t = textos.entrega

/** Tolerancia con que se compara la distancia anotada con la que marcó la cinta (m). */
export const TOLERANCIA_DISTANCIA_M = 0.05

const describirVisada = (l: LecturaPlanificada) => rellenar(t.visada, { tipo: l.tipo, punto: l.punto, estacion: l.estacion })

/** Resultado de la votación de la comisión (3.2 y 3.3), como se le muestra al estudiante. */
export const criterioComision = (v: { aprobada: boolean; favor: number; contra: number; desempate: boolean }): Criterio => ({
  id: 'comision',
  ok: v.aprobada,
  texto: rellenar(v.aprobada ? t.comision.aprobada : t.comision.rechazada, { favor: v.favor, total: v.favor + v.contra, desempate: v.desempate ? t.comision.desempate : '' }),
})

/** Motivos por los que la libreta todavía no se puede entregar. No cuentan como entrega fallida. */
export function bloqueosLibreta(registro: RegistroLibreta, modo: ModoCalculo, lecturas: LecturaPlanificada[]): string[] {
  const { vigentes } = calcularRegistro(registro)
  if (vigentes.length === 0) return [t.libretaVacia]
  const motivos: string[] = []
  for (const [i, l] of lecturas.entries()) {
    const f = vigentes[i]
    if (!f) {
      motivos.push(rellenar(t.faltanVisadas, { visadas: lecturas.slice(i).map(describirVisada).join('; ') }))
      break
    }
    if (!mismoNombre(f.estacion, l.estacion) || !mismoNombre(f.punto, l.punto) || f.tipo !== l.tipo) {
      motivos.push(rellenar(t.filaFueraDeRecorrido, { n: f.numero, esperada: describirVisada(l) }))
    }
  }
  if (vigentes.length > lecturas.length) {
    motivos.push(rellenar(t.sobranFilas, { filas: vigentes.slice(lecturas.length).map((f) => f.numero).join(', ') }))
  }
  const revision = revisarParaEntrega(registro, modo)
  // Problemas de secuencia (LT fuera de lugar, LA sin LT…), si el recorrido no los explicó ya.
  if (motivos.length === 0) motivos.push(...revision.problemas)
  if (revision.faltanDistancias.length) {
    motivos.push(rellenar(textos.libreta.revision.faltanDistancias, { filas: revision.faltanDistancias.join(', ') }))
  }
  if (revision.faltanCalculos.length) {
    motivos.push(rellenar(textos.libreta.revision.faltanCalculos, { filas: revision.faltanCalculos.join(', ') }))
  }
  return motivos
}

/** Cada fila vigente con su cálculo (desde las lecturas del jugador) y la lectura que le corresponde. */
export interface Par {
  fila: FilaLibreta
  calculo: FilaCalculada
  lectura: LecturaPlanificada
}

/** Supone una libreta sin bloqueos: una fila vigente por visada del recorrido, en orden. */
export function emparejar(registro: RegistroLibreta, lecturas: LecturaPlanificada[]): Par[] {
  const { vigentes, calculo } = calcularRegistro(registro)
  return lecturas.map((lectura, i) => ({ fila: vigentes[i], calculo: calculo.filas[i], lectura }))
}

/** Lecturas dentro de ±1 mm de la verdadera (+100 XP cada una, §6.2). */
export const contarLecturasExactas = (pares: Par[], toleranciaMm: number) =>
  pares.filter((p) => Math.abs(p.fila.lecturaMm - p.lectura.verdaderaMm) <= toleranciaMm).length

export const mmConSigno = (mm: Mm) => (mm > 0 ? `+${mm}` : mm < 0 ? `−${-mm}` : '0')
export const textoTolerancia = (toleranciaMm: number) => formatearNumero(toleranciaMm, 1)

/** Las cuentas que escribió el jugador (Δh y cota) cuadran con sus lecturas. En automático no aplica. */
export function criterioCalculos(registro: RegistroLibreta, modo: ModoCalculo): Criterio | null {
  if (modo === 'automatico') return null
  const malas = revisarCalculosJugador(registro)
    .filter((r) => r.desnivelOk === false || r.cotaOk === false)
    .map((r) => r.numero)
  return {
    id: 'calculos',
    ok: malas.length === 0,
    texto: malas.length === 0 ? t.calculosOk : rellenar(t.calculosMal, { filas: malas.join(', ') }),
  }
}

/** Cada distancia anotada coincide con la que marcó la cinta (±5 cm). */
export function criterioDistancias(pares: Par[]): Criterio {
  const malas = pares
    .filter((p) => p.lectura.distanciaM !== undefined)
    .filter((p) => p.fila.distanciaM === null || Math.abs(p.fila.distanciaM - p.lectura.distanciaM!) > TOLERANCIA_DISTANCIA_M)
    .map((p) => p.fila.numero)
  return {
    id: 'distancias',
    ok: malas.length === 0,
    texto: malas.length === 0 ? t.distanciasOk : rellenar(t.distanciasMal, { filas: malas.join(', ') }),
  }
}

/** Criterios comunes a toda misión con libreta, y los datos de desempeño para el XP. */
export function revisionComun(ctx: ContextoEntrega) {
  const pares = emparejar(ctx.registro, ctx.lecturas)
  const criterios = [criterioCalculos(ctx.registro, ctx.modo), criterioDistancias(pares)].filter((c): c is Criterio => c !== null)
  return {
    pares,
    criterios,
    lecturasExactas: contarLecturasExactas(pares, ctx.parametros.lectura.toleranciaExactaMm),
    sinErroresRegistro: sinErroresRegistro(ctx.registro),
  }
}

/** Aprobada si cumple todos los criterios. El motivo de rechazo es el primero que falla. */
export function cerrarEvaluacion(criterios: Criterio[], desempeno: Evaluacion['desempeno']): Evaluacion {
  const primeraFalla = criterios.find((c) => !c.ok)
  return { aprobada: !primeraFalla, criterios, motivo: primeraFalla?.id ?? null, desempeno }
}

// ── Etapas de formulario (2.1, 2.2, 2.3) ────────────────────────────────────────────────────────

/** Tolerancia del levantamiento: T = 12√K con el largo del recorrido de la misión. */
export const toleranciaRecorrido = (ctx: ContextoEntrega) =>
  toleranciaCierreMm(longitudRecorridoM(ctx.lecturas), ctx.parametros.toleranciaCierre.coeficienteMm)

/** Cota y distancia acumulada de cada punto según la libreta (con las lecturas del jugador). */
export function puntosDeLibreta(pares: Par[], pr: { punto: string; cotaMm: Mm }) {
  const puntos = new Map<string, { cotaMm: Mm; distanciaAcumuladaM: number }>([[pr.punto, { cotaMm: pr.cotaMm, distanciaAcumuladaM: 0 }]])
  for (const p of pares) {
    if (p.lectura.tipo === 'LA' && !puntos.has(p.lectura.punto)) {
      puntos.set(p.lectura.punto, { cotaMm: p.calculo.cotaMm, distanciaAcumuladaM: p.calculo.distanciaAcumuladaM })
    }
  }
  return puntos
}

/** Clave de un campo por tramo: "dh:F|V1". La barra separa porque los nombres de punto llevan guion. */
export const claveTramo = (campo: string, a: string, b: string) => `${campo}:${a}|${b}`

export const leerMm = (f: Formulario, clave: string) => parsearMetrosAMm(f[clave] ?? '')
export const leerNumero = (f: Formulario, clave: string) => parsearNumero(f[clave] ?? '')

/** El valor falta o se aleja de la referencia más que el margen. */
export const fueraDe = (valor: number | null, referencia: number, margen: number) => valor === null || Math.abs(valor - referencia) > margen

/** Nombre legible de un campo del formulario, para los avisos de bloqueo. */
export function nombreCampo(clave: string): string {
  const [campo, resto = ''] = clave.split(':')
  const [a, b = ''] = resto.split('|')
  const plantilla = (t.campos as Record<string, string>)[campo] ?? clave
  return rellenar(plantilla, { a, b })
}

/**
 * Campos que faltan o no se pueden leer. `mm` = metros escritos (cotas, Δh, presiones); `numero` =
 * cualquier número (pendientes, escalas); `texto` = no vacío; `opcion` = una de las opciones dadas.
 */
export function camposIncompletos(f: Formulario, campos: Record<string, 'mm' | 'numero' | 'texto' | readonly string[]>): string[] {
  return Object.entries(campos)
    .filter(([clave, tipo]) => {
      const v = (f[clave] ?? '').trim()
      if (tipo === 'mm') return parsearMetrosAMm(v) === null
      if (tipo === 'numero') return parsearNumero(v) === null
      if (tipo === 'texto') return v === ''
      return !tipo.includes(v)
    })
    .map(([clave]) => nombreCampo(clave))
}

/** Bloqueo por campos incompletos y por una justificación demasiado corta. */
export function bloqueosFormulario(
  f: Formulario,
  campos: Record<string, 'mm' | 'numero' | 'texto' | readonly string[]>,
  textoLargo?: { clave: string; minimo: number },
): string[] {
  const faltan = camposIncompletos(f, campos)
  const motivos = faltan.length ? [rellenar(t.faltanCampos, { campos: faltan.join(', ') })] : []
  if (textoLargo && (f[textoLargo.clave] ?? '').trim().length < textoLargo.minimo) {
    motivos.push(rellenar(t.textoCorto, { campo: nombreCampo(textoLargo.clave), n: textoLargo.minimo }))
  }
  return motivos
}

/** Criterio a partir de la lista de lo que falló: ok si está vacía. */
export const criterio = (id: string, malos: string[], textoOk: string, textoMal: string, valores: Record<string, string | number> = {}): Criterio => ({
  id,
  ok: malos.length === 0,
  texto: rellenar(malos.length === 0 ? textoOk : textoMal, { ...valores, lista: malos.join(', ') }),
})
