import { describe, expect, it } from 'vitest'
import parametrosJson from '../../public/datos/parametros.json'
import { MISIONES } from '@/datos/misiones'
import { CAMPOS_EDITABLES } from '@/datos/configuracion'
import { CAMPOS_INVESTIGACION, VERSION_AVISO } from '@/datos/privacidad'
import { PIELES_ACTO2 } from '@/datos/parametros'
import { configMision, MISIONES_JUGABLES } from '@/misiones/definiciones'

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

  it('no se pide ayuda en las misiones grupales', () => {
    const grupales = migraciones.match(/p_mision <> all \(array\[([^\]]*)\]\)/)![1]
    expect([...grupales.matchAll(/\d\.\d/g)].map((m) => m[0])).toEqual(MISIONES.filter((m) => m.insignia.grupal).map((m) => m.id))
  })

  const jsonEntre = (marca: string) => JSON.parse(entreMarcas(marca).match(/'(\{[\s\S]*\})'::jsonb/)![1])

  it('cada misión usa el mismo terreno que en el juego', () => {
    const esperado = Object.fromEntries(
      MISIONES_JUGABLES.map((id) => {
        const de = (piel: (typeof PIELES_ACTO2)[number]) => configMision(id, { piel }).escenario
        return [id, id === '2.1' ? Object.fromEntries(PIELES_ACTO2.map((p) => [p, de(p)])) : de('red-del-agua')]
      }),
    )
    expect(jsonEntre('terrenos')).toEqual(esperado)
  })

  it('la base acepta los mismos ajustes que ofrece el panel docente', () => {
    expect(jsonEntre('editables')).toEqual(
      Object.fromEntries(CAMPOS_EDITABLES.map((c) => [c.ruta, c.tipo === 'opcion' ? [...c.opciones] : [c.min, c.max, c.entero ?? false]])),
    )
  })

  it('el aviso de privacidad vigente es el mismo', () => {
    expect(entreMarcas('version-aviso').trim()).toBe(`'${VERSION_AVISO}'`)
  })

  it('la exportación de investigación saca solo los campos declarados, y ninguno identifica', () => {
    const columnas = [...entreMarcas('campos-investigacion').matchAll(/^\s*(\w+) \w+/gm)].map((m) => m[1])
    expect(columnas).toEqual(CAMPOS_INVESTIGACION)
    expect(columnas.join(' ')).not.toMatch(/nombre|correo|usuario|estudiante|cuadrilla|curso|_en\b/)
  })
})
