import { useEffect, useRef, useState } from 'react'

// Graba un mensaje de voz con el micrófono del navegador (MediaRecorder).
// estado: 'libre' | 'grabando' | 'procesando'. `alTerminar(blob)` recibe el audio al detener.
// Corta sola a los MAX_SEGUNDOS para no mandar audios enormes.

const MAX_SEGUNDOS = 60

// El primer formato que soporte el navegador (Chrome/Firefox: webm/opus; Safari: mp4).
const FORMATOS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']

export const grabacionDisponible = () =>
  typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof window.MediaRecorder !== 'undefined'

export function useGrabadora(alTerminar) {
  const [estado, setEstado] = useState('libre')
  const [segundos, setSegundos] = useState(0)
  const [error, setError] = useState(null)
  const grabador = useRef(null)
  const reloj = useRef(null)
  const callback = useRef(alTerminar)
  callback.current = alTerminar

  async function empezar() {
    setError(null)
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setError('No tengo permiso para usar el micrófono. Habilitalo en el navegador y probá de nuevo.')
      return
    }

    const tipo = FORMATOS.find((f) => MediaRecorder.isTypeSupported(f)) ?? ''
    const rec = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined)
    const partes = []
    rec.ondataavailable = (e) => e.data.size > 0 && partes.push(e.data)
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()) // apaga el micrófono (y el ícono rojo del navegador)
      clearInterval(reloj.current)
      const audio = new Blob(partes, { type: (rec.mimeType || 'audio/webm').split(';')[0] })
      if (audio.size === 0) return setEstado('libre')
      setEstado('procesando')
      try {
        await callback.current(audio)
      } finally {
        setEstado('libre')
      }
    }

    grabador.current = rec
    rec.start()
    setSegundos(0)
    setEstado('grabando')
    reloj.current = setInterval(() => {
      setSegundos((s) => {
        if (s + 1 >= MAX_SEGUNDOS) detener()
        return s + 1
      })
    }, 1000)
  }

  function detener() {
    if (grabador.current?.state === 'recording') grabador.current.stop()
  }

  // Si se desmonta grabando, se corta y se libera el micrófono.
  useEffect(() => () => {
    clearInterval(reloj.current)
    if (grabador.current?.state === 'recording') {
      grabador.current.onstop = null
      grabador.current.stream.getTracks().forEach((t) => t.stop())
      grabador.current.stop()
    }
  }, [])

  return { estado, segundos, error, empezar, detener, limpiarError: () => setError(null) }
}
