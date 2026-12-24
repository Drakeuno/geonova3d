// Genera los terrenos de las cuentas reales en `supabase/privado/` (fuera del repositorio):
//   terrenos.sql  los carga `supabase db reset` (o el administrador, antes de abrir un curso)
//   valores.md    cotas verdaderas, para el docente
// Si ya existen no los toca: cambiarlos invalida las libretas en curso. `--nuevos` los genera otra vez.
import { randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const DESTINO = 'supabase/privado'
if (existsSync(`${DESTINO}/terrenos.sql`) && !process.argv.includes('--nuevos')) {
  console.log(`Terrenos privados: se usan los de ${DESTINO}.`)
  process.exit(0)
}
const leer = (ruta) => JSON.parse(readFileSync(`public/datos/${ruta}`, 'utf8'))
const escenarios = Object.fromEntries(
  readdirSync('public/datos/escenarios')
    .filter((f) => f !== 'patio-practica.json')
    .map((f) => [f.replace('.json', ''), leer(`escenarios/${f}`)]),
)
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
try {
  const { variarTerrenos, tablaDeCotas } = await vite.ssrLoadModule('/src/servidor/terrenosPrivados.ts')
  const { esquemaParametros } = await vite.ssrLoadModule('/src/datos/parametros.ts')
  const t = variarTerrenos({ escenarios, auditoria: leer('auditoria.json') }, esquemaParametros.parse(leer('parametros.json')), () => randomInt(2 ** 47) / 2 ** 47)
  mkdirSync(DESTINO, { recursive: true })
  writeFileSync(`${DESTINO}/terrenos.sql`, `-- PRIVADO: contiene las respuestas de las misiones. No se sube al repositorio.\nselect app.cargar_terrenos($json$${JSON.stringify({ ...t.escenarios, auditoria: t.auditoria })}$json$);\n`)
  writeFileSync(`${DESTINO}/valores.md`, `# Cotas verdaderas de los terrenos con cuentas\n\nDocumento reservado del equipo docente: son las respuestas de las misiones.\n\n${tablaDeCotas(t)}`)
  console.log(`Terrenos privados nuevos en ${DESTINO}.`)
} finally {
  await vite.close()
}
