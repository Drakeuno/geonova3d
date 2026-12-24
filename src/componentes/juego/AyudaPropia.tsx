import { useId, useState } from 'react'
import { CheckCircle2, HandHelping, Send } from 'lucide-react'
import { esGrupal } from '@/datos/cuadrillas'
import { MISIONES } from '@/datos/misiones'
import { useUsuario } from '@/estado/sesion'
import { useViajeDe } from '@/estado/viaje'
import { buscarIntegrante } from '@/motor/cuadrillas'
import { useCursoServidor } from '@/servidor/avance'
import { useAccionesAyuda } from '@/servidor/ayudas'
import { rellenar } from '@/textos/rellenar'
import textos from '@/textos/es-CL.json'

// Con cuentas (§14): pedir ayuda en una misión, y leer y aceptar la que mandan los compañeros.

const t = textos.servidor.ayuda
const MINIMO = 10
const MAXIMO = 500
const titulo = (id: string) => `${id} · ${MISIONES.find((m) => m.id === id)?.titulo ?? ''}`

function Fallo({ hay }: { hay: boolean }) {
  return hay ? (
    <p role="alert" className="mt-2 text-sm font-semibold text-granate-700">
      {textos.servidor.errorAccion}
    </p>
  ) : null
}

export function MiPedido() {
  const usuario = useUsuario()!
  const viaje = useViajeDe(usuario.id)
  const { curso } = useCursoServidor()
  const { pedir, retirar, ocupado, fallo } = useAccionesAyuda()
  const id = useId()
  const [mision, setMision] = useState('')
  const [mensaje, setMensaje] = useState('')
  const yo = curso && buscarIntegrante(curso, usuario.id)?.integrante
  if (!yo || !viaje) return null

  // Solo misiones abiertas, sin aprobar, que se resuelven de a uno.
  const opciones = MISIONES.filter((m) => !esGrupal(m.id) && viaje[m.id]?.aprobadaEn == null && ['en_curso', 'a_reintentar'].includes(viaje[m.id]?.estado))
  const elegida = opciones.some((m) => m.id === mision) ? mision : (opciones[0]?.id ?? '')
  return (
    <section className="card p-4" aria-labelledby={`${id}-titulo`}>
      <h3 id={`${id}-titulo`} className="font-bold text-tierra-900">
        {t.miPedido}
      </h3>
      {yo.pedido && yo.situacion.tipo === 'atascado' ? (
        <>
          <p className="mt-1 text-sm text-tierra-700">{rellenar(t.pedidoVigente, { mision: titulo(yo.situacion.mision) })}</p>
          <blockquote className="mt-2 rounded-lg bg-tierra-50 px-3 py-2 text-sm text-tierra-800">«{yo.pedido}»</blockquote>
          <button type="button" className="btn-neutro mt-3" disabled={ocupado} onClick={() => void retirar()}>
            {t.retirar}
          </button>
        </>
      ) : opciones.length === 0 ? (
        <p className="mt-1 text-sm text-tierra-600">{t.sinMisiones}</p>
      ) : (
        <form
          className="mt-1 space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void pedir(elegida, mensaje).then(() => setMensaje(''))
          }}
        >
          <p className="text-sm text-tierra-600">{t.pedirBajada}</p>
          <label className="block text-sm font-semibold text-tierra-800">
            {t.enQue}
            <select value={elegida} onChange={(e) => setMision(e.target.value)} className="mt-1 block w-full rounded-xl border border-tierra-300 bg-white px-3 py-2 font-normal sm:w-auto">
              {opciones.map((m) => (
                <option key={m.id} value={m.id}>
                  {titulo(m.id)}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={`${id}-mensaje`} className="block text-sm font-semibold text-tierra-800">
            {t.quePasa}
          </label>
          <textarea
            id={`${id}-mensaje`}
            rows={2}
            maxLength={MAXIMO}
            value={mensaje}
            placeholder={t.ejemplo}
            onChange={(e) => setMensaje(e.target.value)}
            className="w-full rounded-xl border border-tierra-300 bg-white px-3 py-2 text-sm text-tierra-900 focus:border-bosque-500 focus:outline-none focus:ring-2 focus:ring-bosque-200"
          />
          <button type="submit" className="btn-primario" disabled={ocupado || mensaje.trim().length < MINIMO}>
            <Send size={15} aria-hidden /> {t.pedir}
          </button>
        </form>
      )}
      <Fallo hay={fallo} />
    </section>
  )
}

/** Mensajes recibidos. Con `mision`, solo los de esa misión. */
export function AyudasRecibidas({ mision }: { mision?: string }) {
  const usuario = useUsuario()!
  const { curso, ayudas } = useCursoServidor()
  const { aceptar, ocupado, fallo } = useAccionesAyuda()
  const recibidas = curso ? ayudas.filter((x) => x.companeroId === usuario.id && (!mision || x.misionId === mision) && curso.ayudas[x.id] !== 'valida') : []
  if (!recibidas.length) return null
  const aprobadas = (curso && buscarIntegrante(curso, usuario.id)?.integrante.aprobadas) ?? []
  return (
    <section className="card p-4" aria-label={t.recibidas}>
      <h3 className="flex items-center gap-2 font-bold text-tierra-900">
        <HandHelping size={18} className="text-bosque-700" aria-hidden /> {t.recibidas}
      </h3>
      <ul className="mt-2 divide-y divide-tierra-100">
        {recibidas.map((x) => (
          <li key={x.id} className="py-2">
            <p className="text-sm text-tierra-700">
              {rellenar(t.de, { nombre: buscarIntegrante(curso!, x.ayudanteId)?.integrante.nombre ?? t.alguien, mision: titulo(x.misionId) })}
            </p>
            <blockquote className="mt-1 whitespace-pre-line break-words rounded-lg bg-tierra-50 px-3 py-2 text-sm text-tierra-900">{x.mensaje}</blockquote>
            {x.aceptadaEn !== null ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-bosque-700">
                <CheckCircle2 size={15} aria-hidden /> {t.aceptada}
              </p>
            ) : aprobadas.includes(x.misionId) ? null : (
              <button type="button" className="btn-primario mt-2" disabled={ocupado} onClick={() => void aceptar(x.fila)}>
                {t.aceptar}
              </button>
            )}
          </li>
        ))}
      </ul>
      <Fallo hay={fallo} />
    </section>
  )
}
