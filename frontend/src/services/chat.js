import { api } from './api.js'

// Servicio del chatbot: POST /api/chat. El componente Chatbot solo habla con este servicio.
// La conversación no se guarda en el servidor: se mandan los últimos mensajes para dar contexto.

/**
 * @typedef {'user' | 'bot'} ChatRole
 *
 * @typedef {Object} ChatMessage
 * @property {string} id
 * @property {ChatRole} role
 * @property {string} content
 * @property {string} createdAt  Fecha ISO 8601.
 * @property {boolean} [error]   true si es un aviso de error y no una respuesta.
 * @property {{ id: string, resumen: string }} [borrador]  Carga propuesta por el Agrobot que espera Confirmar / Cancelar.
 * @property {'pendiente' | 'enviando' | 'resuelto'} [estadoBorrador]
 * @property {'asistente' | 'transaccional'} [modo]  Conversación a la que pertenece (cada modo tiene la suya).
 */

const MAX_HISTORIAL = 6

/** @param {ChatRole} role @param {string} content @returns {ChatMessage} */
export function crearMensaje(role, content) {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    role,
    content,
    createdAt: new Date().toISOString(),
  }
}

export const chatService = {
  /**
   * Envía un mensaje del usuario al asistente y devuelve su respuesta.
   * @param {string} message
   * @param {ChatMessage[]} [previos]  Conversación anterior al mensaje.
   * @param {string} [route]  Ruta de la pantalla actual, para que entienda "acá".
   * @param {'asistente' | 'transaccional'} [mode]  Solo en modo transaccional el Agrobot puede proponer cargas.
   * @returns {Promise<ChatMessage>}
   */
  sendMessage: async (message, previos = [], route, mode = 'asistente') => {
    const history = previos
      .filter((m) => !m.error)
      .slice(-MAX_HISTORIAL)
      .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content }))
    const { reply, borrador } = await api.post('/chat', { message, history, route, mode })
    const mensaje = crearMensaje('bot', reply)
    return borrador ? { ...mensaje, borrador, estadoBorrador: 'pendiente' } : mensaje
  },

  /**
   * Confirma una carga propuesta. El backend la ejecuta con la API real y sus validaciones:
   * si el sistema la rechaza (409, 403) llega como ApiError con el motivo ya redactado.
   * @param {string} id
   * @returns {Promise<string>}
   */
  confirmar: async (id) => {
    const { reply } = await api.post(`/chat/borradores/${id}/confirmar`)
    return reply
  },

  /**
   * Pasa un audio grabado a texto (Whisper, en el backend). No lo envía: el texto vuelve
   * al cuadro de mensaje para que el usuario lo revise.
   * @param {Blob} audio
   * @returns {Promise<string>}
   */
  transcribir: async (audio) => {
    const { texto } = await api.postArchivo('/chat/audio', audio)
    return texto
  },

  /** @param {string} id @returns {Promise<string>} */
  cancelar: async (id) => {
    const { reply } = await api.delete(`/chat/borradores/${id}`)
    return reply
  },
}
