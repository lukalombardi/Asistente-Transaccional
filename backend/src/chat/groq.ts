// Cliente mínimo de Groq (API compatible con OpenAI). La clave vive solo en el servidor: GROQ_API_KEY.

const URL_GROQ = process.env.GROQ_URL ?? 'https://api.groq.com/openai/v1/chat/completions'
const ESPERA_MS = 20_000

export const MODELO_RESPUESTA = process.env.GROQ_MODELO_RESPUESTA ?? 'openai/gpt-oss-120b'
export const MODELO_AUDIO = process.env.GROQ_MODELO_AUDIO ?? 'whisper-large-v3-turbo'
const URL_AUDIO = process.env.GROQ_AUDIO_URL ?? 'https://api.groq.com/openai/v1/audio/transcriptions'

export const MODELO_VERIFICACION = process.env.GROQ_MODELO_VERIFICACION ?? 'openai/gpt-oss-20b'

export interface Mensaje {
  role: 'system' | 'user' | 'assistant'
  content: string
}

// Una herramienta que el modelo puede pedir (tool calling). El modelo solo PROPONE la llamada
// con sus argumentos: quien la ejecuta, y si la ejecuta, es nuestro código.
export interface Herramienta {
  type: 'function'
  function: { name: string; description: string; parameters: object }
}

export type Propuesta =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'llamada'; nombre: string; argumentos: Record<string, unknown> }

export class GroqError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status // 0 = sin conexión o tiempo agotado; 429 = cupo agotado
  }
}

export const groqConfigurado = () => Boolean(process.env.GROQ_API_KEY)

interface Opciones {
  esquema?: object
  herramientas?: Herramienta[]
  razonamiento?: 'low' | 'medium'
}

export async function pedirAGroq(modelo: string, messages: Mensaje[], maxTokens: number, opciones: Opciones = {}): Promise<string> {
  const mensaje = await llamarGroq(modelo, messages, maxTokens, opciones)
  const contenido = mensaje?.content
  if (typeof contenido !== 'string' || !contenido.trim()) throw new GroqError(502, 'respuesta vacía')
  return contenido.trim()
}

// Le ofrece herramientas al modelo. Devuelve su texto (por ejemplo, una repregunta)
// o la llamada que propone, con los argumentos ya parseados.
export async function proponerConHerramientas(modelo: string, messages: Mensaje[], herramientas: Herramienta[]): Promise<Propuesta> {
  const mensaje = await llamarGroq(modelo, messages, 1200, { herramientas })
  const llamada = mensaje?.tool_calls?.[0]?.function
  if (llamada?.name) {
    let argumentos: Record<string, unknown>
    try {
      argumentos = JSON.parse(llamada.arguments || '{}')
    } catch {
      throw new GroqError(502, 'argumentos inválidos')
    }
    return { tipo: 'llamada', nombre: llamada.name, argumentos }
  }
  const texto = mensaje?.content
  if (typeof texto !== 'string' || !texto.trim()) throw new GroqError(502, 'respuesta vacía')
  return { tipo: 'texto', texto: texto.trim() }
}

async function llamarGroq(modelo: string, messages: Mensaje[], maxTokens: number, opciones: Opciones): Promise<any> {
  const { esquema, herramientas, razonamiento = 'low' } = opciones
  let respuesta: Response
  let datos: any
  try {
    respuesta = await fetch(URL_GROQ, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({
        model: modelo,
        messages,
        temperature: 0.2,
        max_completion_tokens: maxTokens,
        reasoning_effort: razonamiento,
        include_reasoning: false,
        ...(esquema && { response_format: { type: 'json_schema', json_schema: { name: 'salida', strict: true, schema: esquema } } }),
        ...(herramientas && { tools: herramientas, tool_choice: 'auto' }),
      }),
      signal: AbortSignal.timeout(ESPERA_MS),
    })
    datos = await respuesta.json()
  } catch (error) {
    throw new GroqError(0, error instanceof Error ? error.message : 'sin conexión')
  }

  if (!respuesta.ok) throw new GroqError(respuesta.status, String(datos?.error?.message ?? respuesta.status))

  return datos?.choices?.[0]?.message
}

// Speech to text (Whisper). Recibe el audio grabado y devuelve el texto.
// `vocabulario` va como prompt de Whisper: no son instrucciones, es contexto que mejora el
// reconocimiento de palabras propias del sistema (nombres de labores, insumos, "lote").
export async function transcribir(audio: Buffer, tipo: string, vocabulario: string): Promise<string> {
  const extension = tipo.includes('ogg') ? 'ogg' : tipo.includes('mp4') || tipo.includes('m4a') ? 'm4a' : tipo.includes('wav') ? 'wav' : 'webm'
  const formulario = new FormData()
  formulario.append('file', new Blob([new Uint8Array(audio)], { type: tipo }), `mensaje.${extension}`)
  formulario.append('model', MODELO_AUDIO)
  formulario.append('language', 'es')
  formulario.append('temperature', '0')
  formulario.append('response_format', 'json')
  if (vocabulario) formulario.append('prompt', vocabulario.slice(0, 600))

  let respuesta: Response
  let datos: any
  try {
    respuesta = await fetch(URL_AUDIO, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: formulario,
      signal: AbortSignal.timeout(ESPERA_MS),
    })
    datos = await respuesta.json()
  } catch (error) {
    throw new GroqError(0, error instanceof Error ? error.message : 'sin conexión')
  }
  if (!respuesta.ok) throw new GroqError(respuesta.status, String(datos?.error?.message ?? respuesta.status))
  return typeof datos?.text === 'string' ? datos.text.trim() : ''
}
