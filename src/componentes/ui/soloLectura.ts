import { createContext, useContext } from 'react'

// Con cuentas, una misión aprobada o en manos de la comisión ya no se edita: queda como se entregó.
// Los campos leen este aviso y se desactivan; exportar y mirar el terreno siguen disponibles.

export const SoloLectura = createContext(false)
export const useSoloLectura = () => useContext(SoloLectura)
