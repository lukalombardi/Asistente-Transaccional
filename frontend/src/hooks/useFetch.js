import { useCallback, useEffect, useRef, useState } from 'react'

// Evento que avisa que los datos cambiaron fuera de la pantalla (por ejemplo, una carga
// confirmada en el chat del Agrobot). Todas las pantallas que usan useFetch se recargan solas.
export const DATOS_CAMBIADOS = 'agrocontrol:datos-cambiados'
export const avisarDatosCambiados = () => window.dispatchEvent(new Event(DATOS_CAMBIADOS))

// Ejecuta una función de servicio y expone { data, loading, error, recargar }.
// `fetcher` es una función que devuelve una promesa (ej.: lotesService.listar).
// Si `fetcher` es null no hace nada (útil para pedir el detalle recién cuando hay algo elegido).
export function useFetch(fetcher, deps = []) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(Boolean(fetcher))
  const [error, setError] = useState(null)
  const [version, setVersion] = useState(0)
  const silencioso = useRef(false) // recarga por aviso externo: sin estado de carga, para que la tabla no parpadee

  useEffect(() => {
    if (!fetcher) {
      setData(null)
      setLoading(false)
      setError(null)
      return
    }

    let cancelado = false
    if (!silencioso.current) setLoading(true)
    silencioso.current = false
    setError(null)

    fetcher()
      .then((resultado) => {
        if (!cancelado) setData(resultado)
      })
      .catch((err) => {
        if (!cancelado) setError(err)
      })
      .finally(() => {
        if (!cancelado) setLoading(false)
      })

    // Si el componente se desmonta o cambian las deps antes de que llegue la respuesta, se ignora.
    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version])

  const recargar = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    const alCambiar = () => {
      silencioso.current = true
      setVersion((v) => v + 1)
    }
    window.addEventListener(DATOS_CAMBIADOS, alCambiar)
    return () => window.removeEventListener(DATOS_CAMBIADOS, alCambiar)
  }, [])

  return { data, loading, error, recargar }
}
