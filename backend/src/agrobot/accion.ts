import type { Herramienta } from '../chat/groq.js'

// Forma común de todas las acciones del Agrobot. Cada acción tiene:
//   herramienta: lo que ve el modelo (nombre, descripción, datos obligatorios).
//   resolver: traduce lo que propuso el modelo a una llamada concreta a la API real
//             (método, ruta y body con ids). NO valida reglas de negocio: eso lo hace la API.
//   exito: el texto que se muestra cuando la API respondió bien.
export interface Accion {
  herramienta: Herramienta
  resolver(argumentos: Record<string, unknown>): Promise<Resolucion>
  exito(respuesta: any): string
}

export type Resolucion =
  | { ok: true; metodo: 'POST' | 'PATCH'; endpoint: string; cuerpo: object; resumen: string }
  | { ok: false; mensaje: string } // falta algo o no existe: el Agrobot lo dice y pide que se aclare

// Compara sin mayúsculas ni tildes: "fumigacion" == "Fumigación".
export const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()

export const pesos = (n: number) => `$${Number(n).toLocaleString('es-AR')}`
