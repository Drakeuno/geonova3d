import textos from '@/textos/privacidad.json'

// Registro de tratamiento de la V2 (PRD §16). El aviso publicado (`textos/privacidad.json`) y la exportación
// de investigación salen de aquí: un dato que no esté declarado no se exporta. Solo con cuentas: la demo
// no guarda datos personales.

/** Versión del aviso; la misma de `app.version_aviso()`. Mientras diga "borrador", no es para estudiantes reales. */
export const VERSION_AVISO = '2027-1-borrador'
export const AVISO_PROVISORIO = VERSION_AVISO.endsWith('borrador')

/** Lista blanca de la exportación de investigación, en el orden de las columnas. */
export const CAMPOS_INVESTIGACION = Object.keys(textos.camposInvestigacion) as (keyof typeof textos.camposInvestigacion)[]

export type Finalidad = 'investigacion' | 'difusion'
export const DERECHOS = ['rectificacion', 'supresion', 'bloqueo', 'otro'] as const
export type Derecho = (typeof DERECHOS)[number]
export const RESULTADOS = ['acogida', 'acogida-en-parte', 'denegada'] as const
export type ResultadoSolicitud = (typeof RESULTADOS)[number]

/** Días que faltan para la fecha límite, contando el de hoy como completo. Negativo: ya venció. */
export const diasRestantes = (venceEn: string, ahora = Date.now()) => Math.ceil((Date.parse(venceEn) - ahora) / 86_400_000)
