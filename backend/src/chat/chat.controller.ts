import { Request, Response } from 'express'
import { responder, type Modo, type Turno } from './chat.service.js'
import { cancelar, confirmar } from '../agrobot/agrobot.service.js'
import { GroqError, groqConfigurado, transcribir } from './groq.js'
import { catalogos as vocabularioDelCampo } from '../agrobot/contexto.js'

const MAX_MENSAJE = 500
const MAX_TURNO = 1200
const MAX_HISTORIAL = 6
const MAX_POR_MINUTO = 8

// Límite por usuario. Vive en memoria (en Vercel, por instancia): frena el abuso, no es un contador exacto.
const usos = new Map<number, number[]>()

function superaLimite(usuarioId: number) {
  const ahora = Date.now()
  const recientes = (usos.get(usuarioId) ?? []).filter((t) => ahora - t < 60_000)
  if (recientes.length >= MAX_POR_MINUTO) return true
  usos.set(usuarioId, [...recientes, ahora])
  return false
}

const esTurno = (t: any): t is Turno => (t?.role === 'user' || t?.role === 'assistant') && typeof t.content === 'string'

export class ChatController {
  // POST /api/chat  { message, history?: [{ role: 'user' | 'assistant', content }], route?: pantalla actual,
  //                  mode?: 'asistente' | 'transaccional' (por defecto asistente) }
  //   ->  { reply, borrador?: { id, resumen } }   (borrador: una carga propuesta que espera confirmación)
  // La conversación no se guarda: el front manda los últimos turnos para dar contexto.
  async enviar(req: Request, res: Response) {
    try {
      const { message, history = [], route, mode } = req.body ?? {}
      const modo: Modo = mode === 'transaccional' ? 'transaccional' : 'asistente'

      if (typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ message: 'El mensaje es obligatorio' })
      }
      if (message.length > MAX_MENSAJE) {
        return res.status(400).json({ message: `El mensaje no puede superar los ${MAX_MENSAJE} caracteres` })
      }
      if (!Array.isArray(history)) {
        return res.status(400).json({ message: 'history debe ser una lista' })
      }
      if (!groqConfigurado()) {
        return res.status(503).json({ message: 'El asistente no está configurado' })
      }

      const usuario = res.locals.authenticatedUser
      if (superaLimite(usuario.id)) {
        return res.status(429).json({ message: 'Enviaste muchos mensajes seguidos. Esperá un minuto y volvé a intentar.' })
      }

      const historial = history
        .filter(esTurno)
        .slice(-MAX_HISTORIAL)
        .map((t) => ({ role: t.role, content: t.content.slice(0, MAX_TURNO) }))

      const respuesta = await responder(message.trim(), historial, usuario.id, usuario.roleId, typeof route === 'string' ? route : null, modo)
      return res.status(200).json(respuesta)
    } catch (error) {
      console.error(error)
      if (error instanceof GroqError && error.status === 429) {
        return res.status(429).json({ message: 'El asistente llegó a su límite de consultas. Probá de nuevo en unos minutos.' })
      }
      return res.status(502).json({ message: 'El asistente no pudo responder. Probá de nuevo.' })
    }
  }

  // POST /api/chat/borradores/:id/confirmar  ->  { reply }
  // Ejecuta el borrador con la API real y el token de quien confirma. El status es el de la API
  // (201, 409, 403...) para que el front sepa si se cargó; el texto ya viene listo para mostrar.
  async confirmar(req: Request, res: Response) {
    try {
      const usuario = res.locals.authenticatedUser
      const { estado, reply } = await confirmar(String(req.params.id), usuario.id, req.headers.authorization ?? '')
      return res.status(estado >= 200 && estado < 300 ? 200 : estado).json({ reply, message: reply })
    } catch (error) {
      console.error(error)
      return res.status(500).json({ message: 'No pude confirmar la carga. Probá de nuevo.' })
    }
  }

  // DELETE /api/chat/borradores/:id
  async cancelar(req: Request, res: Response) {
    const usuario = res.locals.authenticatedUser
    const habia = cancelar(String(req.params.id), usuario.id)
    return res.status(200).json({ reply: habia ? 'Listo, no cargué nada.' : 'Ese borrador ya no estaba disponible.' })
  }

  // POST /api/chat/audio  (cuerpo: el audio crudo, Content-Type audio/webm, audio/ogg, audio/mp4...)  ->  { texto }
  // Solo transcribe: el texto vuelve al front para que el usuario lo revise y lo envíe como un mensaje más.
  async transcribir(req: Request, res: Response) {
    try {
      const audio = req.body
      const tipo = String(req.headers['content-type'] ?? '')
      if (!Buffer.isBuffer(audio) || audio.length === 0 || !tipo.startsWith('audio/')) {
        return res.status(400).json({ message: 'Mandá un audio (audio/webm, audio/ogg o audio/mp4)' })
      }
      if (!groqConfigurado()) {
        return res.status(503).json({ message: 'El asistente no está configurado' })
      }
      const usuario = res.locals.authenticatedUser
      if (superaLimite(usuario.id)) {
        return res.status(429).json({ message: 'Enviaste muchos mensajes seguidos. Esperá un minuto y volvé a intentar.' })
      }

      const texto = await transcribir(audio, tipo, await vocabularioDelCampo())
      if (!texto) return res.status(422).json({ message: 'No se entendió el audio. Probá hablar más cerca del micrófono.' })
      return res.status(200).json({ texto: texto.slice(0, MAX_MENSAJE) })
    } catch (error) {
      console.error(error)
      if (error instanceof GroqError && error.status === 429) {
        return res.status(429).json({ message: 'El asistente llegó a su límite de consultas. Probá de nuevo en unos minutos.' })
      }
      return res.status(502).json({ message: 'No pude pasar el audio a texto. Probá de nuevo o escribilo.' })
    }
  }
}
