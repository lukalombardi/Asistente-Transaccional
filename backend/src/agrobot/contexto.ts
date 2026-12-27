import { orm } from '../shared/db/orm.js'
import { Lote } from '../lote/lote.entity.js'
import { LaborMantenimiento } from '../laborMantenimiento/laborMantenimiento.entity.js'
import { Insumo } from '../insumo/insumo.entity.js'
import { Semilla } from '../semilla/semilla.entity.js'

// Nombres válidos del sistema. Se le pasan al modelo para que hable con esos nombres
// y a Whisper como vocabulario. Son solo nombres: no incluyen stock, precios ni estados.
export async function catalogos() {
  const em = orm.em.fork()
  const [lotes, labores, insumos, semillas] = await Promise.all([
    em.find(Lote, {}, { orderBy: { nroLote: 'asc' } }),
    em.find(LaborMantenimiento, {}, { orderBy: { descripcion: 'asc' } }),
    em.find(Insumo, {}, { orderBy: { nombre: 'asc' } }),
    em.find(Semilla, {}, { orderBy: { nombre: 'asc' } }),
  ])
  return [
    `Lotes: ${lotes.map((l) => l.nroLote).join(', ') || '(ninguno)'}`,
    `Labores del catálogo: ${labores.map((l) => l.descripcion).join(', ') || '(ninguna)'}`,
    `Insumos: ${insumos.map((i) => i.nombre).join(', ') || '(ninguno)'}`,
    `Semillas: ${semillas.map((s) => s.nombre).join(', ') || '(ninguna)'}`,
  ].join('\n')
}
