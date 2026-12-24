import { esquemaAuditoria } from '@/datos/auditoria'
import { leerEscenario } from '@/motor/escenarios'
import auditoria from '../../public/datos/auditoria.json'
import { evaluarEntrega } from './evaluar'

// Entrada del paquete que usa la función `entregar` (`pnpm funciones` lo compila). Los terrenos van
// dentro: el servidor evalúa contra los suyos.

const escenarios = import.meta.glob<unknown>('../../public/datos/escenarios/*.json', { eager: true, import: 'default' })

export const evaluar = (datos: unknown) =>
  evaluarEntrega(datos, {
    escenario: (id, rango) => leerEscenario(escenarios[`../../public/datos/escenarios/${id}.json`], rango),
    auditoria: esquemaAuditoria.parse(auditoria),
  })
