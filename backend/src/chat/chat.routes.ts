import express, { Router } from 'express'
import { ChatController } from './chat.controller.js'

export const chatRouter = Router()
const controller = new ChatController()

chatRouter.post('/', controller.enviar.bind(controller))
// El audio llega crudo (no JSON). 5 MB alcanzan para varios minutos de voz comprimida.
chatRouter.post('/audio', express.raw({ type: 'audio/*', limit: '5mb' }), controller.transcribir.bind(controller))
chatRouter.post('/borradores/:id/confirmar', controller.confirmar.bind(controller))
chatRouter.delete('/borradores/:id', controller.cancelar.bind(controller))
