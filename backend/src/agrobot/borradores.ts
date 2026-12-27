import { randomUUID } from 'node:crypto'

// Borradores de acciones propuestas por el Agrobot, a la espera de que el usuario confirme.
// Viven en memoria: alcanza para el prototipo (se pierden si el servidor se reinicia).
// El usuario confirma ESTE borrador por su id, nunca un texto nuevo del modelo.

const VIGENCIA_MS = 15 * 60_000

export interface Borrador {
  id: string
  usuarioId: number
  accion: string
  metodo: 'POST' | 'PATCH'
  endpoint: string // ruta de la API real que se va a llamar
  cuerpo: object // body ya resuelto con ids
  resumen: string
  pedido: string
  vence: number
}

const borradores = new Map<string, Borrador>()

export function guardarBorrador(datos: Omit<Borrador, 'id' | 'vence'>): Borrador {
  limpiarVencidos()
  const borrador = { ...datos, id: randomUUID(), vence: Date.now() + VIGENCIA_MS }
  borradores.set(borrador.id, borrador)
  return borrador
}

// Lo saca de la lista al tomarlo: un borrador se usa una sola vez (no hay doble carga
// aunque el usuario toque Confirmar dos veces).
export function tomarBorrador(id: string, usuarioId: number): Borrador | null {
  limpiarVencidos()
  const borrador = borradores.get(id)
  if (!borrador || borrador.usuarioId !== usuarioId) return null
  borradores.delete(id)
  return borrador
}

function limpiarVencidos() {
  const ahora = Date.now()
  for (const [id, b] of borradores) if (b.vence < ahora) borradores.delete(id)
}
