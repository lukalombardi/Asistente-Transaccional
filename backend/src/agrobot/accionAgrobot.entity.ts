import { defineEntity, p } from '@mikro-orm/core'
import { BaseEntity } from '../shared/db/baseEntity.entity.js'

// Auditoría: cada acción que el Agrobot ejecutó (o intentó) después de que el usuario confirmó.
export const AccionAgrobot = defineEntity({
  name: 'AccionAgrobot',
  extends: BaseEntity,
  properties: {
    usuarioId: p.integer(),
    accion: p.string(),
    pedido: p.text(), // lo que escribió el usuario
    datos: p.json(), // lo que se le mandó a la API
    estadoHttp: p.integer(), // lo que respondió la API: 201, 409, 403...
    respuesta: p.json(),
    fecha: p.datetime(),
  },
})
