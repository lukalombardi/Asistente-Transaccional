// Carga datos de ejemplo INVENTADOS en la base de pruebas.
// Uso: pnpm seed   (lee DB_URL del .env; nunca apuntarlo a producción)
//
// Arma un escenario para probar al Agrobot con los tres casos:
//   - Lote 5: soja sembrada en la campaña abierta  -> la labor se carga bien.
//   - Lote 1: maíz sembrado en la campaña abierta  -> ya tiene una fumigación el 15/12 (labor repetida).
//   - Lote 3: trigo cosechado                      -> "El lote no está Sembrado".
//   - Lote 4: sembrado en una campaña cerrada      -> "La campaña no está Abierta".
//   - Lote 2: libre, sin sembrar.
//   - Labor "Rastreo" está inactiva                -> "La labor está inactiva".

import bcrypt from 'bcryptjs'
import { orm } from '../src/shared/db/orm.js'
import { Rol } from '../src/rol/rol.entity.js'
import { Usuario } from '../src/usuario/usuario.entity.js'
import { Campania } from '../src/campania/campania.entity.js'
import { Semilla } from '../src/semilla/semilla.entity.js'
import { Lote } from '../src/lote/lote.entity.js'
import { LoteSemillaCampania } from '../src/loteSemillaCampania/loteSemillaCampania.entity.js'
import { Siembra } from '../src/siembra/siembra.entity.js'
import { Cosecha } from '../src/cosecha/cosecha.entity.js'
import { LaborMantenimiento } from '../src/laborMantenimiento/laborMantenimiento.entity.js'
import { Insumo } from '../src/insumo/insumo.entity.js'
import { DetalleMantenimiento } from '../src/detalleMantenimiento/detalleMantenimiento.entity.js'

const PASSWORD = 'prueba123'
const fecha = (iso: string) => iso // las columnas date de MikroORM 7 se manejan como texto yyyy-MM-dd

async function main() {
  // Crea o ajusta las tablas igual que el backend al arrancar.
  await orm.schema.update()
  const em = orm.em.fork()

  if ((await em.count(Usuario)) > 0) {
    console.log('La base ya tiene datos: no se carga nada. Vaciala primero si querés empezar de cero.')
    return
  }

  // Roles con ids fijos: el backend decide permisos por id (1 Admin, 2 Ingeniero, 3 Productor).
  const roles = ['Administrador', 'Ingeniero', 'Productor'].map((descripcion, i) =>
    em.create(Rol, { id: i + 1, descripcion }),
  )
  await em.flush()
  // Como los ids se pusieron a mano, se adelanta el contador para que el próximo rol sea el 4.
  await em.execute(`select setval(pg_get_serial_sequence('rol', 'id'), 3)`)

  const hash = await bcrypt.hash(PASSWORD, 10)
  em.create(Usuario, { nombre: 'Admin Prueba', email: 'admin@prueba.com', password: hash, rol: roles[0] })
  em.create(Usuario, { nombre: 'Ingeniero Prueba', email: 'ingeniero@prueba.com', password: hash, rol: roles[1] })
  em.create(Usuario, { nombre: 'Productor Prueba', email: 'productor@prueba.com', password: hash, rol: roles[2] })

  const verano = em.create(Campania, { fecha: fecha('2026-10-01'), temporada: 'Verano', estado: 'Abierta' })
  const invierno = em.create(Campania, { fecha: fecha('2026-05-01'), temporada: 'Invierno', estado: 'Cerrada' })

  const semilla = (nombre: string, estacion: string, precioUnitario: number) =>
    em.create(Semilla, { nombre, stock: 500, estado: 'Activa', estacion, precioUnitario })
  const soja = semilla('Soja', 'Verano', 450)
  const maiz = semilla('Maíz', 'Verano', 380)
  const trigo = semilla('Trigo', 'Invierno', 300)

  const lote = (nroLote: number, superficie: number, zona: string, estado: string) =>
    em.create(Lote, { nroLote, superficie, distanciaSurcos: 0.52, zona, estado })
  const lote1 = lote(1, 45, 'Norte', 'Sembrado')
  lote(2, 30.5, 'Norte', 'Libre')
  const lote3 = lote(3, 52, 'Sur', 'Cosechado')
  const lote4 = lote(4, 28, 'Oeste', 'Sembrado')
  const lote5 = lote(5, 38.75, 'Este', 'Sembrado')

  // Cada cultivo es un lote + semilla + campaña, con su siembra.
  const cultivo = (l: typeof lote1, s: typeof soja, c: typeof verano, fechaSiembra: string, cantidad: number) => {
    const lsc = em.create(LoteSemillaCampania, { lote: l, semilla: s, campania: c })
    const siembra = em.create(Siembra, { loteSemillaCampania: lsc, fechaSiembra: fecha(fechaSiembra), cantidadSembrada: cantidad })
    return { lsc, siembra }
  }
  const maizLote1 = cultivo(lote1, maiz, verano, '2026-10-20', 900)
  cultivo(lote5, soja, verano, '2026-11-05', 750)
  cultivo(lote4, trigo, invierno, '2026-05-15', 600)
  const trigoLote3 = cultivo(lote3, trigo, verano, '2026-10-10', 1000)
  em.create(Cosecha, { siembra: trigoLote3.siembra, kilosHectarea: 3200, porcentajeHumedad: 13.5, fechaCosecha: fecha('2026-12-10') })

  // Catálogo de labores
  const labor = (descripcion: string, costeBase: number, estado: 'Activa' | 'Inactiva' = 'Activa') =>
    em.create(LaborMantenimiento, { descripcion, costeBase, estado })
  const fumigacion = labor('Fumigación', 15000)
  labor('Fertilización', 12000)
  labor('Riego', 8000)
  labor('Desmalezado', 10000)
  labor('Rastreo', 9000, 'Inactiva')

  // Insumos (el stock es entero)
  em.create(Insumo, { nombre: 'Glifosato', stock: 200, estado: 'Activa', precioUnitario: '6500' })
  em.create(Insumo, { nombre: 'Urea', stock: 1000, estado: 'Activa', precioUnitario: '900' })
  em.create(Insumo, { nombre: 'Atrazina', stock: 80, estado: 'Activa', precioUnitario: '7200' })

  // Una labor ya registrada, para probar "labor repetida".
  em.create(DetalleMantenimiento, { loteSemillaCampania: maizLote1.lsc, labor: fumigacion, fecha: fecha('2026-12-15') })

  await em.flush()
  console.log(`Datos de ejemplo cargados. Usuarios: admin@, ingeniero@ y productor@prueba.com, contraseña "${PASSWORD}".`)
}

try {
  await main()
} finally {
  await orm.close()
}
