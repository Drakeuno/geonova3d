import { describe, expect, it } from 'vitest'
import parametrosJson from '../../public/datos/parametros.json'
import { MISIONES } from '@/datos/misiones'

// La base de datos (fase B) guarda su propia copia de los parámetros y del orden de las misiones,
// porque el servidor los usa para el XP y para abrir misiones. Esta prueba avisa si la copia de las
// migraciones deja de coincidir con la del juego.

const archivos = import.meta.glob<string>('../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true })
const migraciones = Object.keys(archivos)
  .sort()
  .map((ruta) => archivos[ruta])
  .join('\n')

/** Texto entre `-- marca:inicio` y `-- marca:fin` en las migraciones (la última vez que aparece). */
function entreMarcas(marca: string): string {
  const bloques = [...migraciones.matchAll(new RegExp(`-- ${marca}:inicio\\r?\\n([\\s\\S]*?)\\r?\\n\\s*-- ${marca}:fin`, 'g'))]
  expect(bloques.length, `falta el bloque ${marca} en las migraciones`).toBeGreaterThan(0)
  return bloques[bloques.length - 1][1]
}

describe('copias del juego en la base de datos', () => {
  it('los parámetros base son los de public/datos/parametros.json', () => {
    const json = entreMarcas('parametros').match(/\$json\$([\s\S]*)\$json\$/)?.[1]
    expect(json, 'no se encontró el JSON de los parámetros').toBeDefined()
    expect(JSON.parse(json!)).toEqual(parametrosJson)
  })

  it('las misiones están en el mismo orden que en el juego', () => {
    const ids = [...entreMarcas('misiones').matchAll(/'(\d\.\d)'/g)].map((m) => m[1])
    expect(ids).toEqual(MISIONES.map((m) => m.id))
  })
})
