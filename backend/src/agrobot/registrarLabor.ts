import { orm } from '../shared/db/orm.js'
import { Lote } from '../lote/lote.entity.js'
import { LoteSemillaCampania } from '../loteSemillaCampania/loteSemillaCampania.entity.js'
import { LaborMantenimiento } from '../laborMantenimiento/laborMantenimiento.entity.js'
import { Insumo } from '../insumo/insumo.entity.js'
import { normalizar, pesos, type Resolucion } from './accion.js'
import type { Herramienta } from '../chat/groq.js'

// Acción "registrar labor" (forma común en accion.ts). El resolver traduce lo que propuso
// el modelo ("lote 5", "Fumigación") a los ids que espera POST /api/mantenimientos, que es
// quien valida las reglas de negocio.

export const herramienta: Herramienta = {
  type: 'function',
  function: {
    name: 'registrarLabor',
    description:
      'Prepara el registro de una labor del catálogo (por ejemplo una fumigación) sobre un lote, en una fecha. No carga nada: arma un borrador que el usuario tiene que confirmar.',
    parameters: {
      type: 'object',
      properties: {
        lote: { type: 'integer', description: 'Número de lote (nroLote), por ejemplo 5.' },
        labor: { type: 'string', description: 'Nombre exacto de la labor del catálogo.' },
        fecha: { type: 'string', description: 'Fecha de la labor en formato yyyy-MM-dd.' },
        insumos: {
          type: 'array',
          description: 'Insumos que se usan, solo si el usuario los mencionó.',
          items: {
            type: 'object',
            properties: {
              nombre: { type: 'string', description: 'Nombre exacto del insumo.' },
              cantidad: { type: 'integer', description: 'Cantidad entera mayor a 0.' },
            },
            required: ['nombre', 'cantidad'],
          },
        },
      },
      required: ['lote', 'labor', 'fecha'],
    },
  },
}

export const exito = (respuesta: any) =>
  `Listo, quedó registrado.${respuesta?.costoTotal != null ? ` Costo total: ${pesos(Math.round(respuesta.costoTotal))}.` : ''}`

const fechaLarga = (iso: string) => iso.split('-').reverse().join('/')

export async function resolver(argumentos: Record<string, unknown>): Promise<Resolucion> {
  const em = orm.em.fork()
  const nroLote = Number(argumentos.lote)
  const nombreLabor = typeof argumentos.labor === 'string' ? argumentos.labor : ''
  const fecha = typeof argumentos.fecha === 'string' ? argumentos.fecha : ''
  const insumosPedidos = Array.isArray(argumentos.insumos) ? argumentos.insumos : []

  // Datos obligatorios de la acción (no son reglas de negocio: sin ellos no hay qué mandar).
  if (!Number.isInteger(nroLote) || !nombreLabor || !fecha) {
    return { ok: false, mensaje: 'Me falta algún dato para preparar la carga. ¿En qué lote, qué labor y para qué fecha?' }
  }

  // Lote -> su cultivo más reciente (lote + semilla + campaña), que es lo que pide la API.
  const cultivos = await em.find(
    LoteSemillaCampania,
    { lote: { nroLote } },
    { populate: ['lote', 'semilla', 'campania'], orderBy: { campania: { fecha: 'desc' }, id: 'desc' } },
  )
  const cultivo = cultivos[0]
  if (!cultivo) {
    const existe = await em.findOne(Lote, { nroLote })
    return {
      ok: false,
      mensaje: existe
        ? `El lote ${nroLote} no tiene ningún cultivo asignado, así que no se le puede registrar una labor.`
        : `No encontré el lote ${nroLote}. ¿Qué número de lote es?`,
    }
  }

  const labores = await em.find(LaborMantenimiento, {})
  const labor = labores.find((l) => normalizar(l.descripcion) === normalizar(nombreLabor))
  if (!labor) {
    return {
      ok: false,
      mensaje: `No encontré la labor "${nombreLabor}" en el catálogo. Las disponibles son: ${labores.map((l) => l.descripcion).join(', ')}.`,
    }
  }

  const todos = await em.find(Insumo, {})
  const insumos = []
  for (const pedido of insumosPedidos) {
    const nombre = typeof pedido?.nombre === 'string' ? pedido.nombre : ''
    const insumo = todos.find((i) => normalizar(i.nombre) === normalizar(nombre))
    if (!insumo) return { ok: false, mensaje: `No encontré el insumo "${nombre}". ¿Cuál es?` }
    insumos.push({ insumoId: insumo.id, cantidad: pedido.cantidad, nombre: insumo.nombre })
  }

  const campania = `${cultivo.campania.temporada} ${new Date(cultivo.campania.fecha).getFullYear()}`
  const resumen = [
    `Voy a registrar ${labor.descripcion} en el lote ${nroLote} (${cultivo.semilla.nombre}, campaña ${campania}) el ${fechaLarga(fecha)}.`,
    insumos.length ? `Insumos: ${insumos.map((i) => `${i.nombre} x ${i.cantidad}`).join(', ')}.` : 'Sin insumos.',
    '¿Lo confirmás?',
  ].join('\n')

  return {
    ok: true,
    metodo: 'POST',
    endpoint: '/api/mantenimientos',
    cuerpo: {
      loteSemillaCampaniaId: cultivo.id,
      laborId: labor.id,
      fecha,
      insumos: insumos.map(({ insumoId, cantidad }) => ({ insumoId, cantidad })),
    },
    resumen,
  }
}
