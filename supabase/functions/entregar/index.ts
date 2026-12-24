import { createClient } from '@supabase/supabase-js'
import { evaluar } from './motor.generado.js'

// Entrega de una misión: identifica a la persona, lee lo que tiene guardado, lo evalúa con el motor del
// juego y registra el resultado. Del navegador llega solo qué intento se entrega.

const CABECERAS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const responder = (estado: number, cuerpo: unknown) => Response.json(cuerpo, { status: estado, headers: CABECERAS })

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  db: { schema: 'app' },
  auth: { persistSession: false, autoRefreshToken: false },
})

Deno.serve(async (pedido) => {
  if (pedido.method === 'OPTIONS') return new Response('ok', { headers: CABECERAS })
  if (pedido.method !== 'POST') return responder(405, { error: 'metodo' })
  try {
    const token = pedido.headers.get('Authorization')?.replace(/^Bearer /i, '') ?? ''
    const { data: sesion } = await admin.auth.getUser(token)
    if (!sesion.user) return responder(401, { error: 'sin_sesion' })
    const intento = (await pedido.json().catch(() => null))?.intento
    if (typeof intento !== 'string') return responder(400, { error: 'pedido' })
    const quien = { p_intento: intento, p_estudiante: sesion.user.id }

    // Si algo se guardó mientras se evaluaba, se evalúa de nuevo con lo último.
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const datos = await admin.rpc('datos_entrega', quien)
      if (datos.error) return rechazo(datos.error)
      const r = evaluar(datos.data)
      if (r.tipo === 'bloqueada') return responder(200, r)
      const registro = await admin.rpc('registrar_entrega', {
        ...quien,
        p_huella: datos.data.huella,
        p_resultado: r.evaluacion,
        p_evaluacion_docente: r.evaluacionDocente,
        p_recompensa: r.recompensa,
      })
      if (!registro.error) return responder(200, { tipo: 'evaluada' })
      if (registro.error.message !== 'intento_cambio') return rechazo(registro.error)
    }
    return responder(409, { error: 'intento_cambio' })
  } catch (e) {
    console.error(e)
    return responder(500, { error: 'interno' })
  }
})

function rechazo(error: { code?: string; message: string }) {
  if (error.message === 'intento_ajeno') return responder(403, { error: error.message })
  if (error.message === 'intento_cerrado') return responder(409, { error: error.message })
  console.error(error)
  return responder(500, { error: 'interno' })
}
