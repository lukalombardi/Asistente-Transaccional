import { Component, lazy, Suspense, useEffect, useState } from 'react'

const Logo3D = lazy(() => import('./Logo3D.jsx'))

const hayWebGL = () => {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'))
  } catch {
    return false
  }
}

// El mismo logo, quieto y hecho con CSS.
function LogoPlano({ alEmpezar }) {
  useEffect(() => alEmpezar(), [alEmpezar])
  return ['barra', 'arriba', 'abajo'].map((pieza) => <span key={pieza} className={`ac-logo__pieza ac-logo__pieza--${pieza}`} />)
}

// El logo es un adorno: si el 3D no carga o falla, se muestra el plano y se puede iniciar sesión igual.
class SiFalla extends Component {
  state = { fallo: false }

  static getDerivedStateFromError() {
    return { fallo: true }
  }

  render() {
    return this.state.fallo ? this.props.mostrar : this.props.children
  }
}

// Ícono de tres piezas del login. En 3D si el navegador puede; si no, plano.
// alEmpezar: se llama cuando el logo ya se ve, para que el resto de la animación arranque a la par.
export default function LogoAnimado({ trabajando = false, alEmpezar }) {
  const [en3D] = useState(hayWebGL)
  const [reducido] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const plano = <LogoPlano alEmpezar={alEmpezar} />

  return (
    <div className="ac-logo" aria-hidden="true">
      {en3D ? (
        <SiFalla mostrar={plano}>
          <Suspense fallback={null}>
            <Logo3D trabajando={trabajando} reducido={reducido} alEmpezar={alEmpezar} />
          </Suspense>
        </SiFalla>
      ) : (
        plano
      )}
    </div>
  )
}
