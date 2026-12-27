import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { usePrefiereMenosMovimiento } from '../hooks/useMovimiento.js'
import { useLocation } from 'react-router-dom'
import { chatService, crearMensaje } from '../services/chat.js'
import { avisarDatosCambiados } from '../hooks/useFetch.js'
import { grabacionDisponible, useGrabadora } from '../hooks/useGrabadora.js'
import { puedeModificar } from '../services/auth.js'
import AgrobotFab from './AgrobotFab.jsx'

// Ficha: components/Chatbot.md
// Botón flotante + panel de chat. Se monta una vez en AppLayout (App.jsx).
// No tiene lógica de red: todo pasa por chatService (services/chat.js).

// Three.js se carga recién la primera vez que se abre el chat (chunk aparte).
const RobotAgro = lazy(() => import('./RobotAgro.jsx'))

const MAX_ALTO_INPUT = 120
const MARGEN_SCROLL = 16
const MAX_MENSAJE = 500 // mismo límite que el back (chat.controller.ts)

export default function Chatbot() {
  const { pathname } = useLocation()
  const [abierto, setAbierto] = useState(false)
  const [yaAbierto, setYaAbierto] = useState(false) // el robot se monta al primer open y queda montado (pausado)
  const [mensajes, setMensajes] = useState(/** @type {import('../services/chat.js').ChatMessage[]} */ ([]))
  const [texto, setTexto] = useState('')
  const [reaccion, setReaccion] = useState(0)
  const [esperando, setEsperando] = useState(false)
  const [anotacion, setAnotacion] = useState(0) // el robot anota cuando llega un borrador
  const [confirmacion, setConfirmacion] = useState(0) // y muestra un tilde cuando se confirma
  // Modo asistente: solo consulta. Modo transaccional: puede proponer cargas (siempre con confirmación).
  // Arranca siempre en asistente: cargar es una decisión explícita del usuario.
  const [modo, setModo] = useState(/** @type {'asistente' | 'transaccional'} */ ('asistente'))
  const transaccional = modo === 'transaccional'
  const puedeCargar = puedeModificar()
  // Cada modo tiene su propia conversación: los mensajes se guardan con su modo y solo se ven
  // (y se mandan como historial) los del modo activo. Al volver al otro modo, reaparecen.
  const visibles = mensajes.filter((m) => m.modo === modo)
  const grabadora = useGrabadora(async (audio) => {
    try {
      const transcripto = await chatService.transcribir(audio)
      // El texto va al cuadro, no se envía solo: el usuario lo revisa (un número de lote mal entendido se corrige acá).
      setTexto((actual) => (actual.trim() ? `${actual.trim()} ${transcripto}` : transcripto).slice(0, MAX_MENSAJE))
      input.current?.focus()
    } catch (err) {
      const aviso = err instanceof Error && err.message ? err.message : 'No pude pasar el audio a texto.'
      setMensajes((actuales) => [...actuales, { ...crearMensaje('bot', aviso), error: true, modo }])
    }
  })
  const reducido = usePrefiereMenosMovimiento()
  const altoTeclado = useAltoTeclado(abierto)

  const boton = useRef(null)
  const input = useRef(null)
  const lista = useRef(null)
  const idPanel = useId()
  const idTitulo = useId()

  function alternar() {
    setAbierto((valor) => !valor)
    setYaAbierto(true)
  }

  function cerrar() {
    setAbierto(false)
    boton.current?.focus()
  }

  // Foco en el input al abrir
  useEffect(() => {
    if (!abierto) return
    const frame = requestAnimationFrame(() => input.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [abierto])

  // Escape cierra el panel. Si hay un diálogo abierto (.ac-overlay), Escape es de él.
  useEffect(() => {
    if (!abierto) return
    const alTeclear = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.ac-overlay')) return
      setAbierto(false)
      boton.current?.focus()
    }
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [abierto])

  // Autoscroll
  useEffect(() => {
    const el = lista.current
    if (!el) return
    // Una respuesta larga se muestra desde su comienzo; lo demás baja hasta el final.
    const ultima = el.lastElementChild
    const desdeElComienzo = !esperando && visibles.at(-1)?.role === 'bot' && ultima
    const top = desdeElComienzo ? ultima.offsetTop - el.offsetTop - MARGEN_SCROLL : el.scrollHeight
    el.scrollTo({ top, behavior: reducido ? 'auto' : 'smooth' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mensajes, modo, esperando, reducido])

  // El textarea crece con el texto hasta MAX_ALTO_INPUT
  useEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_ALTO_INPUT)}px`
  }, [texto])

  async function enviar(e) {
    e?.preventDefault()
    const contenido = texto.trim()
    if (!contenido || esperando) return

    const previos = visibles // el historial que ve el Agrobot es solo el de este modo
    setMensajes((actuales) => [...actuales, { ...crearMensaje('user', contenido), modo }])
    setTexto('')
    setReaccion((n) => n + 1)
    setEsperando(true)
    input.current?.focus()

    try {
      const respuesta = await chatService.sendMessage(contenido, previos, pathname, modo)
      setMensajes((actuales) => [...actuales, { ...respuesta, modo }])
      if (respuesta.borrador) setAnotacion((n) => n + 1)
    } catch (err) {
      const aviso = err instanceof Error && err.message ? err.message : 'El asistente no pudo responder. Probá de nuevo.'
      setMensajes((actuales) => [...actuales, { ...crearMensaje('bot', aviso), error: true, modo }])
    } finally {
      setEsperando(false)
    }
  }

  // Confirmar o Cancelar una carga propuesta. El borrador se resuelve una sola vez.
  async function resolverBorrador(mensaje, confirma) {
    const marcar = (estadoBorrador) =>
      setMensajes((actuales) => actuales.map((m) => (m.id === mensaje.id ? { ...m, estadoBorrador } : m)))
    marcar('enviando')
    setEsperando(true)
    try {
      const respuesta = confirma
        ? await chatService.confirmar(mensaje.borrador.id)
        : await chatService.cancelar(mensaje.borrador.id)
      setMensajes((actuales) => [...actuales, { ...crearMensaje('bot', respuesta), modo: mensaje.modo }])
      // Se cargó: la pantalla abierta (labores, stock...) se actualiza sin recargar la página.
      if (confirma) {
        avisarDatosCambiados()
        setConfirmacion((n) => n + 1)
      }
    } catch (err) {
      const aviso = err instanceof Error && err.message ? err.message : 'No pude completar la carga. Probá de nuevo.'
      setMensajes((actuales) => [...actuales, { ...crearMensaje('bot', aviso), error: err?.status !== 409 && err?.status !== 403, modo: mensaje.modo }])
    } finally {
      marcar('resuelto')
      setEsperando(false)
      input.current?.focus()
    }
  }

  function alTeclearInput(e) {
    // Enter envía, Shift+Enter hace salto de línea (y no cortamos la composición de acentos del IME)
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) enviar(e)
  }

  const bloqueado = texto.trim() === '' || esperando || grabadora.estado !== 'libre'

  return (
    <div className="ac-chat" style={{ '--ac-chat-teclado': `${altoTeclado}px` }}>
      <section
        id={idPanel}
        className={`ac-chat__panel${abierto ? ' ac-chat__panel--abierto' : ''}${transaccional ? ' ac-chat__panel--transaccional' : ''}`}
        role="dialog"
        aria-labelledby={idTitulo}
        aria-hidden={!abierto}
        inert={!abierto}
      >
        <header className="ac-chat__escenario">
          {yaAbierto && (
            <Suspense fallback={<div className="ac-chat__canvas ac-chat__canvas--cargando" aria-hidden="true" />}>
              <RobotAgro
                activo={abierto}
                reaccion={reaccion}
                reducido={reducido}
                transaccional={transaccional}
                anotacion={anotacion}
                confirmacion={confirmacion}
              />
            </Suspense>
          )}
          <div className="ac-chat__titulo">
            <span className="ac-eyebrow">{transaccional ? 'Modo transaccional' : 'Asistente'}</span>
            <h2 id={idTitulo} className="ac-display">Agrobot</h2>
          </div>
          <button type="button" className="ac-chat__cerrar" aria-label="Cerrar chat" onClick={cerrar}>
            <IconoCerrar />
          </button>
        </header>

        <ol ref={lista} className="ac-chat__mensajes" aria-live="polite" aria-label="Mensajes">
          {visibles.length === 0 && (
            <li className="ac-chat__vacio">
              {transaccional
                ? 'Decime qué cargar: una labor ("mañana fumigá el lote 5 con 10 de glifosato"), una compra ("compré 50 de urea") o un insumo o semilla nuevo. Antes de cargar te muestro un resumen para confirmar.'
                : 'Preguntame cómo usar AgroControl o consultame tus datos: lotes, campañas, stock, labores o rinde.'}
            </li>
          )}
          {visibles.map((mensaje) => (
            <li
              key={mensaje.id}
              className={`ac-chat__burbuja ac-chat__burbuja--${mensaje.role}${mensaje.error ? ' ac-chat__burbuja--error' : ''}`}
            >
              {mensaje.content}
              {mensaje.borrador && mensaje.estadoBorrador !== 'resuelto' && (
                <div className="ac-chat__acciones">
                  <button
                    type="button"
                    className="ac-btn ac-btn--primary ac-btn--chico"
                    disabled={mensaje.estadoBorrador === 'enviando'}
                    onClick={() => resolverBorrador(mensaje, true)}
                  >
                    Confirmar carga
                  </button>
                  <button
                    type="button"
                    className="ac-btn ac-btn--outline ac-btn--chico"
                    disabled={mensaje.estadoBorrador === 'enviando'}
                    onClick={() => resolverBorrador(mensaje, false)}
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </li>
          ))}
          {esperando && (
            <li className="ac-chat__burbuja ac-chat__burbuja--bot ac-chat__espera">
              <span className="ac-oculto">El asistente está escribiendo</span>
              <i aria-hidden="true" />
              <i aria-hidden="true" />
              <i aria-hidden="true" />
            </li>
          )}
        </ol>

        <div className="ac-chat__modos">
          {/* Interruptor deslizante: un solo botón (role="switch") que alterna entre los dos modos. */}
          <button
            type="button"
            role="switch"
            aria-checked={transaccional}
            aria-label="Modo transaccional"
            className={`ac-chat__switch${transaccional ? ' ac-chat__switch--on' : ''}`}
            disabled={!puedeCargar}
            title={
              !puedeCargar
                ? 'Tu rol solo permite consultar'
                : transaccional
                  ? 'Volver al modo asistente (solo consultas)'
                  : 'Pasar al modo transaccional: el Agrobot puede cargar labores, siempre con tu confirmación'
            }
            onClick={() => setModo(transaccional ? 'asistente' : 'transaccional')}
          >
            <span className="ac-chat__switch-perilla" aria-hidden="true" />
            <span className="ac-chat__switch-icono ac-chat__switch-icono--asistente" aria-hidden="true">
              <IconoConversacion />
            </span>
            <span className="ac-chat__switch-icono ac-chat__switch-icono--transaccional" aria-hidden="true">
              <IconoLibreta />
            </span>
          </button>
          <span className="ac-chat__modo-texto" aria-hidden="true">
            {transaccional ? 'Transaccional' : 'Asistente'}
          </span>
        </div>
        {grabadora.error && (
          <p className="ac-chat__aviso" role="alert">
            {grabadora.error}
          </p>
        )}

        <form className="ac-chat__form" onSubmit={enviar}>
          <label className="ac-oculto" htmlFor={`${idPanel}-input`}>
            Mensaje
          </label>
          <textarea
            ref={input}
            id={`${idPanel}-input`}
            className="ac-input ac-chat__input"
            rows={1}
            maxLength={MAX_MENSAJE}
            placeholder={
              grabadora.estado === 'grabando'
                ? `Grabando… ${grabadora.segundos}s`
                : grabadora.estado === 'procesando'
                  ? 'Pasando el audio a texto…'
                  : transaccional
                    ? 'Decime qué cargar…'
                    : 'Escribí un mensaje…'
            }
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={alTeclearInput}
          />
          {grabacionDisponible() && (
            <button
              type="button"
              className={`ac-chat__microfono${grabadora.estado === 'grabando' ? ' ac-chat__microfono--grabando' : ''}`}
              aria-label={grabadora.estado === 'grabando' ? 'Terminar de grabar' : 'Grabar un mensaje de voz'}
              aria-pressed={grabadora.estado === 'grabando'}
              disabled={esperando || grabadora.estado === 'procesando'}
              onClick={grabadora.estado === 'grabando' ? grabadora.detener : grabadora.empezar}
            >
              <IconoMicrofono />
            </button>
          )}
          <button type="submit" className="ac-chat__enviar" aria-label="Enviar mensaje" disabled={bloqueado}>
            <IconoEnviar />
          </button>
        </form>
      </section>

      <AgrobotFab abierto={abierto} yaAbierto={yaAbierto} idPanel={idPanel} onAlternar={alternar} refBoton={boton} />
    </div>
  )
}

// En mobile el teclado achica el visual viewport pero no el layout (sobre todo en iOS),
// así que un position: fixed abajo queda tapado. Medimos cuánto ocupa y subimos el panel.
function useAltoTeclado(activo) {
  const [alto, setAlto] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!activo || !vv) return
    const medir = () => setAlto(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)))
    medir()
    vv.addEventListener('resize', medir)
    vv.addEventListener('scroll', medir)
    return () => {
      vv.removeEventListener('resize', medir)
      vv.removeEventListener('scroll', medir)
      setAlto(0)
    }
  }, [activo])
  return alto
}

function IconoCerrar() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}

// Modo asistente: dos burbujas de conversación.
function IconoConversacion() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3.5H6a3 3 0 0 0-3 3v4a3 3 0 0 0 3 3v3l3.5-3H14a3 3 0 0 0 3-3v-4a3 3 0 0 0-3-3Z" />
      <path d="M20 9.2a2.8 2.8 0 0 1 1.2 2.3V15a3 3 0 0 1-3 3v3l-3.5-3H12" />
    </svg>
  )
}

// Modo transaccional: libreta de tareas, a juego con el portapapeles del robot.
function IconoLibreta() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4.5" y="4.5" width="15" height="16.5" rx="2.5" />
      <path d="M9 2.5v4M15 2.5v4M8.5 11.8l2.2 2.2 4.6-4.6M8.5 17.3h7" />
    </svg>
  )
}

function IconoMicrofono() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  )
}

function IconoEnviar() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}
