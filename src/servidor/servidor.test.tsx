// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Usuario } from '@/datos/usuariosDemo'

// Modo con servidor (fase B2): quién entra a dónde según la cuenta que entrega el servidor. Los
// permisos de verdad se prueban en supabase/tests; aquí, lo que ve la persona.

const falso = vi.hoisted(() => ({ ingresar: vi.fn(), inscribirse: vi.fn(), refrescar: vi.fn(), delEstudiante: vi.fn(), delDocente: vi.fn(), asignar: vi.fn(), participa: vi.fn(), decidir: vi.fn(), confirmar: vi.fn() }))
vi.mock('./cliente', () => ({ MODO_SERVIDOR: true, obtenerCliente: vi.fn() }))
vi.mock('./cuentas', () => ({ ingresar: falso.ingresar, refrescarCuenta: falso.refrescar, cerrarCuenta: vi.fn(), reintentarCuenta: vi.fn() }))
vi.mock('./cursos', async (original) => ({
  ...(await original<typeof import('./cursos')>()),
  inscribirse: falso.inscribirse,
  cursosDelEstudiante: falso.delEstudiante,
  cursosDelDocente: falso.delDocente,
  asignarCuadrilla: falso.asignar,
}))
vi.mock('./privacidad', async (original) => ({
  ...(await original<typeof import('./privacidad')>()),
  participaEnInvestigacion: falso.participa,
  decidir: falso.decidir,
  confirmarAviso: falso.confirmar,
}))

import App from '@/App'
import { useSesion } from '@/estado/sesion'
import { siguienteCuadrilla } from './cursos'

const camila: Usuario = { id: 'u1', nombre: 'Camila Reyes', rol: 'estudiante', curso: null }
const curso = { id: 'c1', nombre: 'Topografía', periodo: '2027-1' }
const abrir = (ruta: string, cuenta: Usuario | null) => {
  useSesion.setState({ cuenta, usuarioId: cuenta?.id ?? null, carga: 'lista' })
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <App />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
  Object.values(falso).forEach((f) => f.mockReset())
  falso.delEstudiante.mockResolvedValue([])
  falso.delDocente.mockResolvedValue([])
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ingreso', () => {
  it('sin cuenta, toda ruta lleva al ingreso con correo y clave, sin perfiles de demo', () => {
    abrir('/panel', null)
    expect(screen.getByLabelText('Correo')).toBeTruthy()
    expect(screen.queryByText('Camila Reyes')).toBeNull()
  })

  it('con la clave equivocada lo dice y deja reintentar', async () => {
    falso.ingresar.mockResolvedValue('credenciales')
    abrir('/', null)
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'a@b.cl' } })
    fireEvent.change(screen.getByLabelText('Clave'), { target: { value: 'mala' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect((await screen.findByRole('alert')).textContent).toBe('El correo o la clave no coinciden.')
    expect(screen.getByRole('button', { name: 'Ingresar' }).hasAttribute('disabled')).toBe(false)
  })

  it('si el servidor no responde, ofrece reintentar en vez de mandar al ingreso', () => {
    useSesion.setState({ cuenta: null, usuarioId: null, carga: 'error' })
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })
})

describe('estudiante', () => {
  it('sin curso no entra al juego: va a inscribirse', async () => {
    abrir('/viaje', camila)
    expect(await screen.findByLabelText('Código del curso')).toBeTruthy()
  })

  it('un código malo se explica; uno bueno lo inscribe y muestra el curso', async () => {
    falso.inscribirse.mockResolvedValueOnce('codigo').mockResolvedValueOnce('ok')
    abrir('/curso', camila)
    const campo = await screen.findByLabelText('Código del curso')
    fireEvent.change(campo, { target: { value: 'zzzz-zzzz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Inscribirme' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/no existe o la inscripción está cerrada/)

    falso.delEstudiante.mockResolvedValue([{ ...curso, docentes: ['Claudio Gil'], cuadrilla: null, integrantes: [] }])
    fireEvent.click(screen.getByRole('button', { name: 'Inscribirme' }))
    expect(await screen.findByRole('heading', { name: 'Topografía · 2027-1' })).toBeTruthy()
    expect(screen.getByText(/Aún no tienes cuadrilla/)).toBeTruthy()
    expect(falso.refrescar).toHaveBeenCalledTimes(2)
  })

  it('no entra al panel docente', async () => {
    abrir('/panel', { ...camila, curso })
    expect(await screen.findByRole('heading', { name: /viaje/i, level: 1 })).toBeTruthy()
    expect(falso.delDocente).not.toHaveBeenCalled()
  })
})

describe('docente', () => {
  it('ve el código, quién se inscribió y asigna la cuadrilla', async () => {
    falso.delDocente.mockResolvedValue([
      { ...curso, codigo: 'ABCD2345', cuadrillas: [{ id: 'q1', nombre: 'Cuadrilla 1' }], estudiantes: [{ id: 'u1', nombre: 'Camila Reyes', cuadrillaId: null }] },
    ])
    abrir('/viaje', { id: 'd1', nombre: 'Claudio Gil', rol: 'docente' })
    expect(await screen.findByText('ABCD-2345')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Cuadrilla de Camila Reyes'), { target: { value: 'q1' } })
    expect(falso.asignar).toHaveBeenCalledWith('c1', 'u1', 'q1')
  })

  it('propone el primer nombre de cuadrilla libre', () => {
    const q = (nombre: string) => ({ id: nombre, nombre })
    expect(siguienteCuadrilla([])).toBe('Cuadrilla 1')
    expect(siguienteCuadrilla([q('Cuadrilla 1'), q('Cuadrilla 3')])).toBe('Cuadrilla 4')
  })
})

describe('protección de datos', () => {
  const nueva: Usuario = { ...camila, avisoLeido: false }

  it('nadie sigue sin el aviso; decir que no a la investigación se guarda antes de continuar', async () => {
    falso.participa.mockResolvedValue(true)
    abrir('/curso', nueva)
    fireEvent.click(await screen.findByLabelText('No, prefiero no participar'))
    expect(screen.queryByLabelText('Código del curso')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Lo leí, continuar' }))
    await vi.waitFor(() => expect(falso.confirmar).toHaveBeenCalled())
    expect(falso.decidir).toHaveBeenCalledWith('investigacion', false)
  })

  it('si no se pudo guardar la decisión, no deja pasar', async () => {
    falso.participa.mockResolvedValue(true)
    falso.decidir.mockRejectedValue(new Error('sin red'))
    abrir('/curso', nueva)
    fireEvent.click(await screen.findByLabelText('No, prefiero no participar'))
    fireEvent.click(screen.getByRole('button', { name: 'Lo leí, continuar' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se pudo guardar/)
    expect(falso.confirmar).not.toHaveBeenCalled()
  })

  it('el aviso completo se lee sin sesión', async () => {
    abrir('/privacidad', null)
    expect(await screen.findByRole('heading', { name: 'Aviso de privacidad' })).toBeTruthy()
  })

  it('un docente que no es contacto de datos no entra a esa página', async () => {
    abrir('/proteccion-de-datos', { id: 'd1', nombre: 'Claudio Gil', rol: 'docente', avisoLeido: true, contactoDatos: false })
    expect(await screen.findByRole('heading', { name: 'Mis cursos', level: 1 })).toBeTruthy()
  })
})
