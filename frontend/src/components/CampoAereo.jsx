// Fondo del login: el campo visto desde arriba. Los lotes usan la misma grilla que el ícono
// (módulo de 250 con calles de 15), así el logo queda como un lote más, el que está encendido.
// Encima hay una segunda copia más clara, tapada por una máscara: solo se ve donde pasa la luz.
// Los colores y el movimiento están en login.css.

const LADO = 250
const CALLE = 15
const PASO = LADO + CALLE

// Celdas a dibujar alrededor del logo, que está en la (0, 0). Alcanza para pantallas ultra anchas
// (a la derecha) y para celulares, donde el logo va arriba (hacia abajo).
const COLUMNAS = [-3, 7]
const FILAS = [-3, 6]

const CHICO = (LADO - CALLE) / 2
const FINO = 78
const ANCHO = LADO - FINO - CALLE

// Formas de dividir una celda: [x, y, ancho, alto]
const DIVISIONES = [
  [[0, 0, LADO, LADO]],
  [[0, 0, LADO, CHICO], [0, CHICO + CALLE, LADO, CHICO]],
  [[0, 0, CHICO, LADO], [CHICO + CALLE, 0, CHICO, LADO]],
  [[0, 0, ANCHO, CHICO], [0, CHICO + CALLE, ANCHO, CHICO], [ANCHO + CALLE, 0, FINO, LADO]],
  [[0, 0, LADO, FINO], [0, FINO + CALLE, CHICO, ANCHO], [CHICO + CALLE, FINO + CALLE, CHICO, ANCHO]],
]

// Celdas con riego por pivote: el círculo que se ve en las fotos aéreas.
const PIVOTES = new Set(['1,-1', '2,1', '-1,1', '1,3'])

const SURCOS = [0, 90, 28, -40]

// Azar con semilla: el campo sale siempre igual.
function azar(semilla) {
  let s = semilla
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

function armarCampo() {
  const r = azar(41)
  const lotes = []
  const pivotes = []
  const ocupadas = new Set(['0,0'])

  for (let f = FILAS[0]; f <= FILAS[1]; f++) {
    for (let c = COLUMNAS[0]; c <= COLUMNAS[1]; c++) {
      if (ocupadas.has(`${c},${f}`)) continue
      const x = c * PASO - LADO / 2
      const y = f * PASO - LADO / 2
      const nuevo = (caja) => lotes.push({ caja, tono: Math.floor(r() * 4), surco: Math.floor(r() * SURCOS.length) })

      if (PIVOTES.has(`${c},${f}`)) {
        nuevo([x, y, LADO, LADO])
        lotes.at(-1).surco = null
        pivotes.push([x + LADO / 2, y + LADO / 2])
        continue
      }
      const vecina = `${c + 1},${f}`
      if (r() < 0.22 && c < COLUMNAS[1] && !ocupadas.has(vecina) && !PIVOTES.has(vecina)) {
        ocupadas.add(vecina)
        nuevo([x, y, LADO + PASO, LADO]) // lote grande: ocupa dos celdas
        continue
      }
      const division = DIVISIONES[Math.floor(r() * DIVISIONES.length)]
      division.forEach(([dx, dy, w, h]) => nuevo([x + dx, y + dy, w, h]))
    }
  }
  return { lotes, pivotes }
}

const CAMPO = armarCampo()

const VISTA = {
  x: COLUMNAS[0] * PASO - PASO / 2,
  y: FILAS[0] * PASO - PASO / 2,
  w: (COLUMNAS[1] - COLUMNAS[0] + 1) * PASO,
  h: (FILAS[1] - FILAS[0] + 1) * PASO,
}

// Medidas en "logos": login.css las multiplica por el tamaño del logo para que todo calce.
const MEDIDAS = {
  '--campo-x': VISTA.x / LADO,
  '--campo-y': VISTA.y / LADO,
  '--campo-ancho': VISTA.w / LADO,
  '--campo-alto': VISTA.h / LADO,
}

function Lotes({ id }) {
  return (
    <svg className="ac-campo__lotes" style={MEDIDAS} viewBox={`${VISTA.x} ${VISTA.y} ${VISTA.w} ${VISTA.h}`}>
      <defs>
        {SURCOS.map((angulo, i) => (
          <pattern key={angulo} id={`${id}-${i}`} width="12" height="12" patternUnits="userSpaceOnUse" patternTransform={`rotate(${angulo})`}>
            <path className="ac-campo__surco" d="M0 6h12" />
          </pattern>
        ))}
      </defs>
      {CAMPO.lotes.map(({ caja: [x, y, width, height], tono, surco }) => (
        <g key={`${x},${y}`}>
          <rect className={`ac-campo__lote ac-campo__lote--${tono}`} {...{ x, y, width, height }} rx="17" />
          {surco !== null && <rect {...{ x, y, width, height }} rx="17" fill={`url(#${id}-${surco})`} />}
        </g>
      ))}
      {CAMPO.pivotes.map(([cx, cy]) => (
        <g key={`${cx},${cy}`} className="ac-campo__pivote">
          {[108, 90, 72, 54, 36, 18].map((radio) => (
            <circle key={radio} cx={cx} cy={cy} r={radio} />
          ))}
          <path d={`M${cx} ${cy}l76 -76`} />
        </g>
      ))}
    </svg>
  )
}

export default function CampoAereo() {
  return (
    <div className="ac-campo" aria-hidden="true">
      <Lotes id="surco" />
      <div className="ac-campo__luz">
        <div className="ac-campo__iluminado">
          <Lotes id="surco-luz" />
        </div>
      </div>
    </div>
  )
}
