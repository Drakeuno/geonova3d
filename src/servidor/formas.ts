import { z } from 'zod'
import { TIPOS_MOVIMIENTO, type MovimientoXp } from '@/motor/puntaje'
import type { DatosFila, FilaLibreta, RegistroLibreta } from '@/motor/libreta'
import type { Burbuja } from '@/motor/burbuja'
import type { Tramo } from '@/motor/cooperativa'
import { PIELES_ACTO2 } from '@/datos/parametros'
import type { Viaje } from '@/motor/progreso'
import { perfilVacio, type EntradasPerfil } from '@/misiones/tipos'

// Forma de lo que entrega la base (supabase/migrations/…_viaje_en_el_servidor.sql) y su paso a los
// tipos del juego. Lo comparten el navegador y la función `entregar`, así que no depende de ninguno.

const texto = z.string()
const entero = z.number().int()

export const esquemaFila = z.object({
  id: texto,
  parte: texto,
  numero: entero,
  estacion: texto,
  punto: texto,
  tipo: z.enum(['LT', 'LA']),
  lectura_mm: entero,
  distancia_m: z.number().nullable(),
  desnivel_mm: entero.nullable(),
  cota_mm: entero.nullable(),
  observaciones: texto,
  corrige_a: texto.nullable(),
  en: z.number(),
  tachaduras: z.array(
    z.object({
      campo: z.enum(['lecturaMm', 'distanciaM', 'desnivelMm', 'cotaMm']),
      valor_anterior: z.number().nullable(),
      valor_nuevo: z.number().nullable(),
      en: z.number(),
    }),
  ),
})
export type FilaServidor = z.infer<typeof esquemaFila>

/** Lo que el estudiante escribe fuera de la libreta (`app.intentos.estado`). Lo que falte parte vacío. */
export const esquemaEstado = z.object({
  burbujas: z.record(texto, z.custom<Burbuja>((v) => typeof v === 'object' && v !== null)).default({}),
  niveladas: z.record(texto, z.number()).default({}),
  compensacion: z.record(texto, z.object({ correccion: texto, cota: texto })).default({}),
  perfil: z.custom<EntradasPerfil>((v) => typeof v === 'object' && v !== null).default(perfilVacio),
  formularios: z.record(texto, z.record(texto, texto)).default({}),
})
export type EstadoIntento = z.infer<typeof esquemaEstado>

export const esquemaIntento = z.object({
  id: texto,
  mision_id: texto,
  numero: entero,
  semilla: entero,
  piel: z.enum(PIELES_ACTO2).nullable(),
  /** 2.3 entre dos cuadrillas reales: qué tramo lleva este intento. */
  encuentro: z.object({ tramo: z.enum(['A', 'B']) }).nullish(),
  estado: esquemaEstado,
  filas: z.array(esquemaFila),
  borradores: z.record(texto, z.record(texto, z.unknown())),
})
export type IntentoServidor = z.infer<typeof esquemaIntento>

/** La otra cuadrilla de un encuentro (`app.companero_de`): su libreta llega recién con M anotada. */
export const esquemaCompanero = z.object({
  nombre: texto,
  cuadrilla: texto.nullable(),
  vigentes: entero,
  abandono: z.boolean(),
  filas: z.array(esquemaFila).nullable(),
  formulario: z.record(texto, texto).nullable(),
})

export const esquemaMovimiento = z
  .object({ tipo: z.enum(TIPOS_MOVIMIENTO), xp: entero, ambito: z.enum(['individual', 'cuadrilla']), mision_id: texto.nullish() })
  .transform(({ mision_id, ...m }): MovimientoXp => ({ ...m, ...(mision_id && { misionId: mision_id }) }))

/** Avance de una persona en una misión. */
export const esquemaProgreso = z.object({
  estado: z.enum(['bloqueada', 'disponible', 'en_curso', 'en_evaluacion', 'aprobada', 'a_reintentar']),
  fallas: z.number(),
  aprobada_en: z.number().nullable(),
})
export const viajeDeAvance = (avance: Record<string, z.infer<typeof esquemaProgreso>>): Viaje =>
  Object.fromEntries(Object.entries(avance).map(([id, a]) => [id, { estado: a.estado, fallas: a.fallas, aprobadaEn: a.aprobada_en }]))

export const esquemaCriterio = z.object({ id: texto, ok: z.boolean(), texto })
export const esquemaVeredicto = z.object({ aprobada: z.boolean(), favor: entero, contra: entero, desempate: z.boolean() })

/** Identificador de una fila dentro de su libreta: el mismo que le pone `motor/libreta.ts`. */
export const idLocal = (numero: number) => `f${numero}`

/** Arma la libreta de una parte: enlaza las correcciones y aplica las tachaduras en orden. */
export function registroDesdeServidor(filas: FilaServidor[], parte: string, pr: RegistroLibreta['pr']): RegistroLibreta {
  const propias = filas.filter((f) => f.parte === parte).sort((a, b) => a.numero - b.numero)
  const local = new Map(propias.map((f) => [f.id, idLocal(f.numero)]))
  const anulada = new Map(propias.flatMap((f) => (f.corrige_a ? [[f.corrige_a, idLocal(f.numero)]] : [])))
  return {
    pr,
    filas: propias.map((f): FilaLibreta => {
      const datos: DatosFila = {
        estacion: f.estacion,
        punto: f.punto,
        tipo: f.tipo,
        lecturaMm: f.lectura_mm,
        distanciaM: f.distancia_m,
        desnivelMm: f.desnivel_mm,
        cotaMm: f.cota_mm,
        observaciones: f.observaciones,
      }
      return {
        ...datos,
        ...Object.fromEntries(f.tachaduras.map((t) => [t.campo, t.valor_nuevo])),
        id: idLocal(f.numero),
        numero: f.numero,
        registradaEn: f.en,
        corrigeA: f.corrige_a ? (local.get(f.corrige_a) ?? null) : null,
        anuladaPor: anulada.get(f.id) ?? null,
        tachaduras: f.tachaduras.map((t) => ({ campo: t.campo, valorAnterior: t.valor_anterior, valorNuevo: t.valor_nuevo, en: t.en })),
      }
    }),
  }
}

/** Parte de una libreta en la base: minúsculas (la 2.3 usa el tramo, "A" o "B"). */
export const parteServidor = (parte: string) => parte.toLowerCase()

/** Libreta de la otra cuadrilla de un encuentro, vista desde `tramo`. */
export const libretaDelCompanero = (filas: FilaServidor[] | null | undefined, tramo: Tramo) =>
  filas ? (pr: RegistroLibreta['pr']) => registroDesdeServidor(filas, parteServidor(tramo === 'A' ? 'B' : 'A'), pr) : null
