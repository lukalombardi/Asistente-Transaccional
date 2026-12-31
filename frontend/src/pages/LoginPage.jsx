import { useCallback, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import CampoAereo from '../components/CampoAereo.jsx'
import LogoAnimado from '../components/LogoAnimado.jsx'
import PalabraBitti from '../components/PalabraBitti.jsx'
import { api } from '../services/api.js'
import { guardarSesion } from '../services/auth.js'

export default function LoginPage() {
  const [mostrarContrasena, setMostrarContrasena] = useState(false)
  const [recordar, setRecordar] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [enMarcha, setEnMarcha] = useState(false) // el logo ya se ve: arranca la luz del fondo
  const alEmpezar = useCallback(() => setEnMarcha(true), [])
  const navigate = useNavigate()
  const location = useLocation()

  async function alEnviar(evento) {
    evento.preventDefault()
    setError('')
    setCargando(true)

    const formulario = new FormData(evento.currentTarget)
    const email = String(formulario.get('email') ?? '').trim()
    const password = String(formulario.get('password') ?? '')

    try {
      const sesion = await api.post('/usuario/login', { email, password })
      if (!sesion?.token || !sesion?.usuario?.email || sesion?.usuario?.rolId == null) {
        throw new Error('El servidor no devolvió una sesión válida.')
      }

      guardarSesion(sesion, recordar)
      const destino = location.state?.from?.pathname ?? '/'
      navigate(destino, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.')
    } finally {
      setCargando(false)
    }
  }

  return (
    <main className={`ac-login${enMarcha ? ' ac-login--en-marcha' : ''}`}>
      <CampoAereo />
      <LogoAnimado trabajando={cargando} alEmpezar={alEmpezar} />
      <PalabraBitti className="ac-login__marca" />

      <section className="ac-login__tarjeta ac-cream ac-float">
        <h1 className="ac-login__frase ac-display">
          Tu campo, <br />
          desde donde estés.
        </h1>

        <form className="ac-login__form" aria-label="Iniciar sesión" onSubmit={alEnviar}>
          <div className="ac-field">
            <label htmlFor="login-email">Correo electrónico</label>
            <input
              className="ac-input"
              id="login-email"
              name="email"
              type="email"
              placeholder="nombre@empresa.com"
              autoComplete="username"
              required
            />
          </div>

          <div className="ac-field">
            <label htmlFor="login-contrasena">Contraseña</label>
            <div className="ac-login__contrasena">
              <input
                className="ac-input"
                id="login-contrasena"
                name="password"
                type={mostrarContrasena ? 'text' : 'password'}
                placeholder="Ingresá tu contraseña"
                autoComplete="current-password"
                required
              />
              <button
                className="ac-login__ver"
                type="button"
                aria-label={mostrarContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={mostrarContrasena}
                onClick={() => setMostrarContrasena((visible) => !visible)}
              >
                {mostrarContrasena ? 'Ocultar' : 'Ver'}
              </button>
            </div>
          </div>

          <label className="ac-login__recordar">
            <input
              type="checkbox"
              name="recordar"
              checked={recordar}
              onChange={(evento) => setRecordar(evento.target.checked)}
            />
            <span>Recordarme en este dispositivo</span>
          </label>

          {error && (
            <p className="ac-login__error" role="alert">
              {error}
            </p>
          )}

          <button className="ac-btn ac-btn--primary ac-login__enviar" type="submit" disabled={cargando}>
            {cargando ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
      </section>
    </main>
  )
}
