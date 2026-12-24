import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// Compila el motor del juego para la función `entregar` de Supabase (`pnpm funciones`). El resultado
// es un archivo generado: no se edita ni se sube al repositorio.
export default defineConfig({
  publicDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    outDir: 'supabase/functions/entregar',
    emptyOutDir: false,
    minify: false,
    lib: { entry: 'src/servidor/motorEntregar.ts', formats: ['es'], fileName: () => 'motor.generado.js' },
  },
})
