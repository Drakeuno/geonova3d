import { Suspense, lazy, useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom'
import { useSesion, useUsuario } from '@/estado/sesion'
import { MODO_SERVIDOR } from '@/servidor/cliente'
import { rutaInicial, type Rol } from '@/datos/usuariosDemo'
import { Marco } from '@/componentes/layout/Marco'
import Inicio from '@/paginas/Inicio'
import MapaViaje from '@/paginas/MapaViaje'
import PanelDocente from '@/paginas/PanelDocente'
import PracticaLibreta from '@/paginas/PracticaLibreta'
import Cutscene from '@/paginas/Cutscene'
import Cuadrilla from '@/paginas/Cuadrilla'
import Clasificacion from '@/paginas/Clasificacion'
import AbriendoCuenta from '@/paginas/AbriendoCuenta'
import textos from '@/textos/es-CL.json'

// Las páginas con terreno 3D (y three.js) se descargan solo cuando se abren.
const CampoPractica = lazy(() => import('@/paginas/CampoPractica'))
const Mision = lazy(() => import('@/paginas/Mision'))
// Solo con servidor.
const MiCurso = lazy(() => import('@/paginas/MiCurso'))
const CursosDocente = lazy(() => import('@/paginas/CursosDocente'))
const PanelCurso = lazy(() => import('@/paginas/PanelCurso'))

/** `sinCurso`: también para quien aún no se inscribe en un curso (solo pasa con servidor). */
function SoloRol({ rol, sinCurso = false, children }: { rol: Rol; sinCurso?: boolean; children: ReactNode }) {
  const usuario = useUsuario()
  if (!usuario) return <Navigate to="/" replace />
  if (usuario.rol !== rol || (usuario.curso === null && !sinCurso)) return <Navigate to={rutaInicial(usuario)} replace />
  return <>{children}</>
}

/** Cualquier rol: la clasificación también se proyecta desde la sesión docente. */
function ConSesion({ children }: { children: ReactNode }) {
  const usuario = useUsuario()
  const [parametros] = useSearchParams()
  if (!usuario) return <Navigate to="/" replace />
  // Con servidor hace falta un curso: el propio, o el que elige el docente desde Mis cursos.
  const sinCurso = MODO_SERVIDOR && (usuario.rol === 'docente' ? !parametros.get('curso') : !usuario.curso)
  return sinCurso ? <Navigate to={rutaInicial(usuario)} replace /> : <>{children}</>
}

/** Con servidor: la lista de cursos, o el panel del que se elige (`?curso=`). */
function PanelServidor() {
  const [parametros] = useSearchParams()
  const curso = parametros.get('curso')
  return curso ? <PanelCurso key={curso} /> : <CursosDocente />
}

function SoloSinSesion() {
  const usuario = useUsuario()
  return usuario ? <Navigate to={rutaInicial(usuario)} replace /> : <Inicio />
}

export default function App() {
  const modoProyector = useSesion((s) => s.modoProyector)
  const carga = useSesion((s) => s.carga)
  useEffect(() => {
    document.documentElement.toggleAttribute('data-proyector', modoProyector)
  }, [modoProyector])
  if (carga !== 'lista') return <AbriendoCuenta error={carga === 'error'} />

  return (
    <Routes>
      <Route path="/" element={<SoloSinSesion />} />
      <Route element={<Marco />}>
        <Route path="/viaje" element={<SoloRol rol="estudiante"><MapaViaje /></SoloRol>} />
        <Route path="/practica" element={<SoloRol rol="estudiante"><PracticaLibreta /></SoloRol>} />
        <Route
          path="/campo"
          element={
            <SoloRol rol="estudiante">
              <Suspense fallback={<p className="mx-auto max-w-7xl px-4 py-8 text-tierra-600">{textos.campo.cargando}</p>}>
                <CampoPractica />
              </Suspense>
            </SoloRol>
          }
        />
        <Route
          path="/mision/:id"
          element={
            <SoloRol rol="estudiante">
              <Suspense fallback={<p className="mx-auto max-w-7xl px-4 py-8 text-tierra-600">{textos.mision.cargando}</p>}>
                <Mision />
              </Suspense>
            </SoloRol>
          }
        />
        <Route path="/acto/:acto" element={<SoloRol rol="estudiante"><Cutscene /></SoloRol>} />
        <Route path="/cuadrilla" element={<SoloRol rol="estudiante"><Cuadrilla /></SoloRol>} />
        <Route path="/clasificacion" element={<ConSesion><Clasificacion /></ConSesion>} />
        {MODO_SERVIDOR ? (
          <>
            <Route path="/curso" element={<SoloRol rol="estudiante" sinCurso><Suspense><MiCurso /></Suspense></SoloRol>} />
            <Route path="/panel" element={<SoloRol rol="docente"><Suspense><PanelServidor /></Suspense></SoloRol>} />
          </>
        ) : (
          <Route path="/panel" element={<SoloRol rol="docente"><PanelDocente /></SoloRol>} />
        )}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
