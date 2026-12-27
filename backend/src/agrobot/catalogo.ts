import { orm } from '../shared/db/orm.js'
import { Insumo } from '../insumo/insumo.entity.js'
import { Semilla } from '../semilla/semilla.entity.js'
import { normalizar, pesos, type Accion, type Resolucion } from './accion.js'

// Acciones sobre el catálogo de insumos y semillas: crear uno nuevo o sumarle stock.
// Cada una llama al mismo endpoint que usa la app (ver insumo.routes.ts y semilla.routes.ts),
// así que la validación la hace la API, igual que para las labores.

type Tipo = 'insumo' | 'semilla'

const ENTIDAD = { insumo: Insumo, semilla: Semilla }
const RUTA = { insumo: '/api/insumos', semilla: '/api/semillas' }
const ESTACIONES = ['Verano', 'Invierno']

const entero = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null)
const precio = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null)

// Busca por nombre sin tildes ni mayúsculas. No es una validación: es para saber a qué registro
// se refiere el usuario (y no crear un duplicado de algo que ya existe).
async function buscar(tipo: Tipo, nombre: string) {
  const todos: { id: number; nombre: string; stock: number }[] = await orm.em.fork().find(ENTIDAD[tipo] as any, {})
  return todos.find((x) => normalizar(x.nombre) === normalizar(nombre)) ?? null
}

function crear(tipo: Tipo): Accion {
  const esSemilla = tipo === 'semilla'
  return {
    herramienta: {
      type: 'function',
      function: {
        name: esSemilla ? 'crearSemilla' : 'crearInsumo',
        description: `Prepara el alta de ${esSemilla ? 'una semilla nueva' : 'un insumo nuevo'} en el catálogo, con su stock inicial y precio unitario. Solo si NO existe todavía en el catálogo. No carga nada: arma un borrador que el usuario confirma.`,
        parameters: {
          type: 'object',
          properties: {
            nombre: { type: 'string', description: `Nombre ${esSemilla ? 'de la semilla' : 'del insumo'}.` },
            stock: { type: 'integer', description: 'Stock inicial, entero mayor a 0.' },
            precioUnitario: { type: 'number', description: 'Precio unitario en pesos, mayor a 0.' },
            ...(esSemilla && { estacion: { type: 'string', enum: ESTACIONES, description: 'Estación de siembra.' } }),
          },
          required: ['nombre', 'stock', 'precioUnitario', ...(esSemilla ? ['estacion'] : [])],
        },
      },
    },

    async resolver(args): Promise<Resolucion> {
      const nombre = typeof args.nombre === 'string' ? args.nombre.trim() : ''
      const stock = entero(args.stock)
      const precioUnitario = precio(args.precioUnitario)
      const estacion = ESTACIONES.find((e) => normalizar(e) === normalizar(String(args.estacion ?? '')))
      if (!nombre || !stock || !precioUnitario || (esSemilla && !estacion)) {
        return {
          ok: false,
          mensaje: `Para dar de alta ${esSemilla ? 'la semilla' : 'el insumo'} necesito nombre, stock inicial (entero), precio unitario${esSemilla ? ' y estación (Verano o Invierno)' : ''}. ¿Me pasás lo que falta?`,
        }
      }
      const existente = await buscar(tipo, nombre)
      if (existente) {
        return { ok: false, mensaje: `${existente.nombre} ya existe (stock ${existente.stock}). ¿Querés sumarle stock en vez de crearlo?` }
      }
      return {
        ok: true,
        metodo: 'POST',
        endpoint: RUTA[tipo],
        cuerpo: { nombre, stock, precioUnitario, ...(esSemilla && { estacion }) },
        resumen: [
          `Voy a dar de alta ${esSemilla ? 'la semilla' : 'el insumo'} ${nombre}${esSemilla ? ` (${estacion})` : ''}.`,
          `Stock inicial: ${stock}. Precio unitario: ${pesos(precioUnitario)}.`,
          '¿Lo confirmás?',
        ].join('\n'),
      }
    },

    exito: (r) => (r?.nombre ? `Listo, ${r.nombre} quedó dado de alta con stock ${r.stock}.` : 'Listo, quedó dado de alta.'),
  }
}

function sumarStock(tipo: Tipo): Accion {
  const esSemilla = tipo === 'semilla'
  return {
    herramienta: {
      type: 'function',
      function: {
        name: esSemilla ? 'agregarStockSemilla' : 'agregarStockInsumo',
        description: `Prepara una reposición: suma stock a ${esSemilla ? 'una semilla' : 'un insumo'} que ya existe en el catálogo (por ejemplo una compra). No carga nada: arma un borrador que el usuario confirma.`,
        parameters: {
          type: 'object',
          properties: {
            nombre: { type: 'string', description: `Nombre exacto ${esSemilla ? 'de la semilla' : 'del insumo'} del catálogo.` },
            cantidad: { type: 'integer', description: 'Cantidad a sumar, entero mayor a 0.' },
          },
          required: ['nombre', 'cantidad'],
        },
      },
    },

    async resolver(args): Promise<Resolucion> {
      const nombre = typeof args.nombre === 'string' ? args.nombre : ''
      const cantidad = entero(args.cantidad)
      if (!nombre || !cantidad) {
        return { ok: false, mensaje: `¿${esSemilla ? 'A qué semilla' : 'A qué insumo'} y cuánto stock le sumo? La cantidad tiene que ser un número entero.` }
      }
      const existente = await buscar(tipo, nombre)
      if (!existente) {
        return { ok: false, mensaje: `No encontré ${esSemilla ? 'la semilla' : 'el insumo'} "${nombre}" en el catálogo. ¿Querés darlo de alta?` }
      }
      return {
        ok: true,
        metodo: 'PATCH',
        endpoint: `${RUTA[tipo]}/${existente.id}/stock`,
        cuerpo: { cantidad },
        resumen: `Voy a sumar ${cantidad} al stock de ${existente.nombre} (hoy tiene ${existente.stock}, quedaría en ${existente.stock + cantidad}).\n¿Lo confirmás?`,
      }
    },

    exito: (r) => `Listo, ${r?.nombre ?? 'el stock se actualizó'}${r?.stock != null ? ` ahora tiene ${r.stock} de stock` : ''}.`,
  }
}

export const crearInsumo = crear('insumo')
export const crearSemilla = crear('semilla')
export const agregarStockInsumo = sumarStock('insumo')
export const agregarStockSemilla = sumarStock('semilla')
