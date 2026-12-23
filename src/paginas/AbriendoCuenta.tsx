import { LogoAnteojo } from '@/componentes/ui/LogoAnteojo'
import { cerrarCuenta, reintentarCuenta } from '@/servidor/cuentas'
import textos from '@/textos/es-CL.json'

const t = textos.servidor

/** Mientras el servidor dice quién está, o si no se pudo saber. */
export default function AbriendoCuenta({ error }: { error: boolean }) {
  return (
    <main className="grid min-h-full place-items-center p-6 text-center">
      <div className="flex flex-col items-center gap-4">
        <LogoAnteojo size={44} />
        <h1 className="text-2xl font-bold text-tierra-900">{textos.app.nombre}</h1>
        {error ? (
          <>
            <p role="alert" className="rounded-xl bg-granate-100 p-3 text-granate-700">
              {t.errorCuenta}
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn-primario" onClick={() => void reintentarCuenta()}>
                {t.reintentar}
              </button>
              <button type="button" className="btn-neutro" onClick={() => void cerrarCuenta()}>
                {t.salir}
              </button>
            </div>
          </>
        ) : (
          <p role="status" className="text-tierra-600">
            {t.abriendo}
          </p>
        )}
      </div>
    </main>
  )
}
