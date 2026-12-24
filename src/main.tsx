import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import '@fontsource/bitter/600.css'
import '@fontsource/bitter/700.css'
import '@fontsource/source-sans-3/400.css'
import '@fontsource/source-sans-3/600.css'
import '@fontsource/source-sans-3/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/600.css'
import App from './App'
import { sincronizarPestanas } from './estado/sincronizarPestanas'
import { MODO_SERVIDOR } from './servidor/cliente'
import { iniciarCuentas } from './servidor/cuentas'
import { vigilarConexion } from './servidor/viaje'
import './index.css'

if (MODO_SERVIDOR) {
  vigilarConexion()
  void iniciarCuentas()
} else sincronizarPestanas()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
