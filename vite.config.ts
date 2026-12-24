/// <reference types="vitest" />
import { readdirSync, rmSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

/**
 * Con cuentas, los terrenos los entrega el servidor al abrir cada misión: los de la demo no se publican con
 * el sitio ni se sirven en desarrollo. Queda solo el patio de práctica, que ninguna misión usa.
 */
const SOLO_DEMO = /\/datos\/(escenarios\/(?!patio-practica)|auditoria|cuadrillas)/
const sinTerrenos = (): Plugin => {
  let salida = ''
  return {
    name: 'sin-terrenos',
    configResolved: (c) => void (salida = c.command === 'build' ? c.build.outDir : ''),
    configureServer: (s) =>
      void s.middlewares.use((pedido, respuesta, sigue) => {
        if (!SOLO_DEMO.test(pedido.url ?? '')) return sigue()
        respuesta.statusCode = 404
        respuesta.end()
      }),
    closeBundle() {
      if (!salida) return // `vite dev` también lo llama al cerrarse
      for (const f of readdirSync(`${salida}/datos/escenarios`)) if (f !== 'patio-practica.json') rmSync(`${salida}/datos/escenarios/${f}`)
      for (const f of ['auditoria.json', 'cuadrillas.json']) rmSync(`${salida}/datos/${f}`, { force: true })
    },
  }
}

export default defineConfig(({ mode }) => ({
  // Rutas relativas: el build funciona en cualquier subcarpeta o servidor (se usa HashRouter).
  base: './',
  plugins: [react(), ...(mode === 'servidor' ? [sinTerrenos()] : [])],
  build: {
    // three.js pesa ~800 kB sin comprimir. La división automática lo deja en un paquete aparte que
    // solo se descarga al abrir una vista 3D (no usar manualChunks: arrastra React a ese paquete y
    // la página de inicio lo cargaría de entrada).
    chunkSizeWarningLimit: 900,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
  },
}))
