import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Logo del login en 3D: tres bloques de metal anodizado que salen del suelo. Se carga lazy desde
// LogoAnimado.jsx, así three queda fuera del bundle inicial. Medidas en "logos": el ícono mide 1 x 1.
// reducido: prefers-reduced-motion; el logo aparece armado y quieto.
// trabajando: mientras se espera al servidor, los tres bloques suben uno detrás de otro.
// alEmpezar: avisa que ya se ve, para que la luz del fondo arranque a la par.

// Tienen que coincidir con login.css
const CICLO = 9 // --ciclo: lo que tarda la luz en cruzar la pantalla
const INICIO = 1.7 // --inicio: lo que dura el armado
const LIENZO = 1.7 // --lienzo: lado del canvas, con lugar para las sombras y para los bloques levantados

const RADIO = 0.07
const BISEL = 0.016
const ALTURA = { reposo: 0.09, arriba: 0.3, trabajando: 0.2 }

const COLORES = { barra: '#6c9a35', arriba: '#b8d272', abajo: '#2b7f5b' }

// Caja [x izquierdo, x derecho, y abajo, y arriba] de cada bloque en los tres estados del armado
const CAJAS = {
  barra: { cuadrado: [-0.5, 0.5, -0.5, 0.5], dos: [-0.5, -0.19, -0.5, 0.5], logo: [-0.5, -0.19, -0.5, 0.5] },
  arriba: { cuadrado: [-0.13, 0.5, -0.5, 0.5], dos: [-0.13, 0.5, -0.5, 0.5], logo: [-0.13, 0.5, 0.03, 0.5] },
  abajo: { cuadrado: [-0.13, 0.5, -0.5, -0.03], dos: [-0.13, 0.5, -0.5, -0.03], logo: [-0.13, 0.5, -0.5, -0.03] },
}
const BLOQUES = ['barra', 'arriba', 'abajo']

const { clamp, lerp, smootherstep } = THREE.MathUtils
const tramo = (t, desde, hasta) => smootherstep(t, desde, hasta)

// Un bloque chico con esquinas y cantos redondeados. Después se estira moviendo sus cuatro esquinas,
// así los radios no se deforman y no hay que crear una geometría por cuadro.
function crearBloque() {
  const e = 0.001
  const forma = new THREE.Shape()
  forma.absarc(e, e, RADIO, 0, Math.PI / 2)
  forma.absarc(-e, e, RADIO, Math.PI / 2, Math.PI)
  forma.absarc(-e, -e, RADIO, Math.PI, Math.PI * 1.5)
  forma.absarc(e, -e, RADIO, Math.PI * 1.5, Math.PI * 2)
  const cruda = new THREE.ExtrudeGeometry(forma, {
    depth: 0.5,
    curveSegments: 14,
    bevelSize: BISEL,
    bevelOffset: -BISEL,
    bevelThickness: BISEL,
    bevelSegments: 7,
  })
  cruda.translate(0, 0, -0.5 - BISEL) // la cara de arriba queda en z = 0
  // toCreasedNormals une los vértices que están a menos de 0.01: se agranda para que no junte los del canto.
  cruda.scale(100, 100, 100)
  const geometria = toCreasedNormals(cruda, 0.6)
  geometria.scale(0.01, 0.01, 0.01)
  cruda.dispose()
  geometria.userData.base = geometria.attributes.position.array.slice()
  return geometria
}

function estirar(geometria, [x0, x1, y0, y1]) {
  const { base } = geometria.userData
  const { position, uv } = geometria.attributes
  for (let i = 0; i < position.count; i++) {
    const [bx, by, z] = [base[i * 3], base[i * 3 + 1], base[i * 3 + 2]]
    const x = bx > 0 ? x1 - RADIO + bx : x0 + RADIO + bx
    const y = by > 0 ? y1 - RADIO + by : y0 + RADIO + by
    position.setXY(i, x, y)
    uv.setXY(i, (x + z) * 1.6, (y - z) * 1.6)
  }
  position.needsUpdate = true
  uv.needsUpdate = true
  geometria.computeBoundingSphere()
}

// Textura de metal cepillado: rayitas horizontales muy finas.
function crearCepillado() {
  const lado = 512
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = lado
  const ctx = lienzo.getContext('2d')
  ctx.fillStyle = 'rgb(200, 200, 200)'
  ctx.fillRect(0, 0, lado, lado)
  for (let i = 0; i < 5000; i++) {
    const tono = 150 + Math.random() * 105
    ctx.fillStyle = `rgba(${tono}, ${tono}, ${tono}, .22)`
    const [x, y, largo] = [Math.random() * lado, Math.floor(Math.random() * lado), 60 + Math.random() * 320]
    ctx.fillRect(x, y, largo, 1)
    ctx.fillRect(x - lado, y, largo, 1) // lo que se sale por la derecha entra por la izquierda: no se nota la unión
  }
  const textura = new THREE.CanvasTexture(lienzo)
  textura.wrapS = textura.wrapT = THREE.RepeatWrapping
  textura.anisotropy = 8
  return textura
}

// Lo que refleja el metal: un estudio oscuro con paneles de luz. Sin algo para reflejar, el metal se ve plano.
function crearEstudio(gl) {
  const estudio = new THREE.Scene()
  estudio.background = new THREE.Color('#16261f')
  const panel = (acimut, elevacion, ancho, alto, intensidad, color = '#ffffff', lejos = 6) => {
    const malla = new THREE.Mesh(
      new THREE.PlaneGeometry(ancho, alto),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensidad), side: THREE.DoubleSide }),
    )
    const [a, e] = [THREE.MathUtils.degToRad(acimut), THREE.MathUtils.degToRad(elevacion)]
    malla.position.set(Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)).multiplyScalar(lejos)
    malla.up.set(0, 0, 1)
    malla.lookAt(0, 0, 0)
    estudio.add(malla)
  }
  panel(10, 62, 12, 9, 0.42, '#f3ffe9', 8) // luz pareja, para que en reposo no se apague el color
  panel(-38, 62, 1.5, 4.5, 2.1)
  panel(16, 66, 0.3, 4.5, 1.7, '#fff6d8')
  panel(75, 35, 3, 3, 1.6, '#dfffe9')
  panel(-100, 30, 3, 3, 1.4)
  panel(180, -68, 6, 3, 0.35, '#cfeedd') // costado que mira a la cámara
  panel(180, 15, 9, 0.7, 2.4, '#f4ffe6') // filo de abajo
  const generador = new THREE.PMREMGenerator(gl)
  const entorno = generador.fromScene(estudio, 0.02)
  generador.dispose()
  estudio.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
  return entorno
}

// La cámara mira derecho hacia abajo pero está corrida hacia el sur, con el encuadre corregido (como una
// lente descentrable de arquitectura). Así la base de los bloques calza justo con los lotes del fondo y
// igual se les ve el costado.
const CAMARA = { x: -0.2, y: -1.25, z: 2.6 }

function Camara() {
  const camara = useThree((s) => s.camera)
  const invalidar = useThree((s) => s.invalidate)
  useLayoutEffect(() => {
    const cerca = 0.5
    const k = cerca / CAMARA.z
    const m = LIENZO / 2
    camara.manual = true
    camara.position.set(CAMARA.x, CAMARA.y, CAMARA.z)
    camara.rotation.set(0, 0, 0)
    camara.projectionMatrix.makePerspective((-m - CAMARA.x) * k, (m - CAMARA.x) * k, (m - CAMARA.y) * k, (-m - CAMARA.y) * k, cerca, 10)
    camara.projectionMatrixInverse.copy(camara.projectionMatrix).invert()
    camara.updateMatrixWorld()
    invalidar()
  }, [camara, invalidar])
  return null
}

function alturaDe(i, t, trabajo) {
  const aparecer = tramo(t, 0, 0.45)
  const turno = Math.floor((t - INICIO) / CICLO) % BLOQUES.length
  const c = (t - INICIO) % CICLO
  const sube = t > INICIO && turno === i ? tramo(c, 2.4, 3.6) * (1 - tramo(c, 5, 6.1)) : 0
  const fase = clamp(((t * 0.9 - i * 0.15 + 3) % 1) / 0.6, 0, 1)
  const alturaTrabajo = ALTURA.reposo + (ALTURA.trabajando - ALTURA.reposo) * Math.sin(fase * Math.PI)
  return lerp(lerp(-0.01, ALTURA.reposo, aparecer) + (ALTURA.arriba - ALTURA.reposo) * sube, alturaTrabajo, trabajo)
}

function Escena({ reducido, trabajando, alEmpezar }) {
  const gl = useThree((s) => s.gl)
  const escena = useThree((s) => s.scene)
  const mallas = useRef([])
  const sol = useRef(null)
  const arranque = useRef(null)
  const trabajo = useRef(0)
  const armado = useRef(false)

  const recursos = useMemo(() => {
    const cepillado = crearCepillado()
    return {
      cepillado,
      entorno: crearEstudio(gl),
      geometrias: BLOQUES.map(crearBloque),
      materiales: BLOQUES.map(
        (nombre) =>
          new THREE.MeshPhysicalMaterial({
            color: COLORES[nombre],
            metalness: 1,
            roughness: 0.34,
            roughnessMap: cepillado,
            bumpMap: cepillado,
            bumpScale: 0.15,
            clearcoat: 0.35,
            clearcoatRoughness: 0.25,
          }),
      ),
    }
  }, [gl])

  useEffect(() => {
    escena.environment = recursos.entorno.texture
    return () => {
      escena.environment = null
      recursos.entorno.dispose()
      recursos.cepillado.dispose()
      recursos.geometrias.forEach((g) => g.dispose())
      recursos.materiales.forEach((m) => m.dispose())
    }
  }, [escena, recursos])

  useFrame((_, delta) => {
    const ahora = performance.now() / 1000
    if (arranque.current === null) {
      arranque.current = ahora
      alEmpezar()
    }
    const t = reducido ? INICIO : ahora - arranque.current
    trabajo.current = clamp(trabajo.current + (trabajando && !reducido ? delta : -delta) * 5, 0, 1)

    const partir = tramo(t, 0.45, 0.95)
    const cortar = tramo(t, 1.05, INICIO)
    BLOQUES.forEach((nombre, i) => {
      const { cuadrado, dos, logo } = CAJAS[nombre]
      const malla = mallas.current[i]
      if (!armado.current) estirar(malla.geometry, cuadrado.map((v, j) => lerp(lerp(v, dos[j], partir), logo[j], cortar)))
      // Hasta que se separan, cada pieza espera un poco por debajo de la que la tapa.
      const tapada = [0, 1 - partir, 1 - cortar][i] * 0.03
      malla.position.z = alturaDe(i, t, trabajo.current) - tapada
    })
    armado.current = t >= INICIO
    // Durante el armado las tres piezas son del mismo color; al cortarse, cada una toma el suyo.
    recursos.materiales.forEach((m, i) => m.color.set(COLORES.barra).lerp(new THREE.Color(COLORES[BLOQUES[i]]), cortar))
    mallas.current[1].visible = partir > 0
    mallas.current[2].visible = cortar > 0

    // La luz del fondo pasa sobre el logo al 40% del ciclo, y el reflejo cruza el metal a la par.
    // Seno y distancia circular: así no hay saltos cuando el ciclo vuelve a empezar.
    const c = reducido ? 0.4 : (t - INICIO) / CICLO
    const vaiven = Math.sin((c - 0.4) * Math.PI * 2)
    const lejos = THREE.MathUtils.euclideanModulo(c - 0.4 + 0.5, 1) - 0.5
    sol.current.position.set(vaiven * 4, 1.6, 3)
    sol.current.intensity = 0.4 * Math.exp(-((lejos * 5) ** 2))
    escena.environmentRotation.z = -vaiven * 0.32
  })

  return (
    <>
      <Camara />
      <directionalLight
        castShadow
        position={[-0.9, 1.5, 3]}
        intensity={0.35}
        shadow-mapSize={[1024, 1024]}
        shadow-radius={7}
        shadow-normalBias={0.015}
        shadow-camera-left={-1}
        shadow-camera-right={1}
        shadow-camera-top={1}
        shadow-camera-bottom={-1}
        shadow-camera-near={1}
        shadow-camera-far={5}
      />
      <directionalLight ref={sol} color="#fff3c4" intensity={0} />
      {BLOQUES.map((nombre, i) => (
        <mesh
          key={nombre}
          ref={(m) => {
            mallas.current[i] = m
          }}
          geometry={recursos.geometrias[i]}
          material={recursos.materiales[i]}
          castShadow
          receiveShadow
        />
      ))}
      {/* Suelo: uno invisible que tapa la parte enterrada de los bloques, y otro que solo recibe la sombra */}
      <mesh renderOrder={-1} position-z={-0.002}>
        <planeGeometry args={[4, 4]} />
        <meshBasicMaterial colorWrite={false} />
      </mesh>
      <mesh receiveShadow>
        <planeGeometry args={[4, 4]} />
        <shadowMaterial transparent opacity={0.6} />
      </mesh>
    </>
  )
}

export default function Logo3D(props) {
  return (
    <Canvas
      className="ac-logo__lienzo"
      frameloop={props.reducido ? 'demand' : 'always'}
      dpr={[1, 2]}
      shadows="percentage"
      gl={{ antialias: true, alpha: true, toneMapping: THREE.NeutralToneMapping }}
    >
      <Escena {...props} />
    </Canvas>
  )
}
