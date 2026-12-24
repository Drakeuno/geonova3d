import { Link, Outlet } from 'react-router-dom'
import { BarraSuperior } from './BarraSuperior'
import { AvisoGuardado } from './EstadoGuardado'
import { BandaPoncho } from '@/componentes/ui/BandaPoncho'
import { useUsuario } from '@/estado/sesion'
import { MODO_SERVIDOR } from '@/servidor/cliente'
import textos from '@/textos/es-CL.json'

export function Marco() {
  const conCuenta = useUsuario()?.avisoLeido ?? false
  return (
    <div className="flex min-h-full flex-col">
      <BarraSuperior />
      <BandaPoncho />
      {MODO_SERVIDOR && <AvisoGuardado />}
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-tierra-200 bg-white py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-tierra-600">
          <span>
            <span className="font-semibold text-tierra-800">
              {textos.app.nombre} — {textos.app.subtitulo}
            </span>{' '}
            · {textos.app.pie}
          </span>
          {MODO_SERVIDOR && (
            <span className="flex gap-4 font-semibold">
              <Link to="/privacidad" className="underline">
                {textos.servidor.navPrivacidad}
              </Link>
              {conCuenta && (
                <Link to="/mis-datos" className="underline">
                  {textos.servidor.navMisDatos}
                </Link>
              )}
            </span>
          )}
          <span>{MODO_SERVIDOR ? textos.servidor.aviso : textos.app.aviso}</span>
        </div>
      </footer>
    </div>
  )
}
