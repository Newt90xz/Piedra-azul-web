import { useEffect, useRef, useState } from 'react'
import { ESTACIONES, estacionDe } from '../contenido/estaciones.ts'
import type { Tematica } from '../dominio/tipos.ts'
import { efecto } from '../lib/audio.ts'

// Fondos vivos para la vista del niño. Pocos personajes y lentos (RNF-08, bajo
// estímulo), siempre a los costados para no competir con la actividad. Tocar uno
// lo hace rebotar. Con «reducir animaciones» no se dibujan.

export const PERSONAJES: Record<Exclude<Tematica, 'estaciones'>, string[]> = {
  animales: ['🦊', '🐰', '🐻', '🐼', '🦉', '🐸'],
  dinosaurios: ['🦖', '🦕', '🥚', '🌿', '🦴', '🌋'],
  futbol: ['⚽', '🥅', '🏆', '👟', '🎽', '🏟️'],
  oceano: ['🐠', '🐙', '🐳', '🐚', '⭐', '🦀'],
  vehiculos: ['🚒', '🚓', '🚌', '🚜', '✈️', '🚀'],
  piratas: ['🦜', '⚓', '💎', '🗺️', '🧭', '🏴‍☠️'],
}

// Con «Estaciones del año», los de la estación de hoy.
const personajesDe = (tematica: Tematica) => (tematica === 'estaciones' ? ESTACIONES[estacionDe()].personajes : PERSONAJES[tematica])

// Posición, tamaño y ritmo fijos: el fondo no cambia entre recargas.
const SITIOS = [
  { izq: '3%', tam: 3.2, dur: 38, ret: 0 },
  { izq: '90%', tam: 3.6, dur: 44, ret: 6 },
  { izq: '8%', tam: 2.6, dur: 52, ret: 18 },
  { izq: '84%', tam: 2.8, dur: 41, ret: 24 },
  { izq: '1%', tam: 3.4, dur: 47, ret: 31 },
  { izq: '93%', tam: 2.6, dur: 56, ret: 12 },
]

export function FondoNino({ tematica, silenciado = false }: { tematica: Tematica; silenciado?: boolean }) {
  const personajes = personajesDe(tematica)
  const estacion = tematica === 'estaciones' ? ESTACIONES[estacionDe()] : null
  const [saltando, setSaltando] = useState<number | null>(null)

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      {estacion && (
        // Cielo y pasto teñidos de la estación, sobre el fondo de siempre.
        <span
          className="absolute inset-0 opacity-70"
          style={{
            background: `radial-gradient(130% 22% at 50% 100%, ${estacion.suelo} 0 60%, transparent 61%), linear-gradient(180deg, ${estacion.cielo} 0%, transparent 70%)`,
          }}
        />
      )}
      <span className="nube" style={{ top: '14%', left: '-10rem', animationDuration: '90s' }} />
      <span className="nube" style={{ top: '38%', left: '-10rem', animationDuration: '130s', animationDelay: '-50s', scale: '0.7' }} />
      {SITIOS.map((s, i) => (
        <button
          key={i}
          tabIndex={-1}
          // Hojas y nieve caen desde arriba; lo demás sube desde abajo.
          className={`${estacion?.caen ? 'cae -top-16' : 'flota top-full'} pointer-events-auto absolute leading-none select-none`}
          style={{ left: s.izq, fontSize: `${s.tam}rem`, animationDuration: `${s.dur}s`, animationDelay: `-${s.ret}s` }}
          onPointerDown={() => {
            setSaltando(i)
            efecto('toque', silenciado)
          }}
        >
          <span key={saltando === i ? 'rebota' : 'quieto'} className={`block ${saltando === i ? 'animate-pop' : 'balanceo'}`}>
            {personajes[i % personajes.length]}
          </span>
        </button>
      ))}
    </div>
  )
}

// Protector de pantalla: tras un rato sin tocar, los personajes andan sueltos
// por la pantalla, rebotan en los bordes y chocan entre ellos por su contorno
// (como el logo del DVD).
// Cualquier toque lo cierra sin activar lo que hay debajo.
export function ProtectorPantalla({ tematica, esperaMs = 90_000 }: { tematica: Tematica; esperaMs?: number }) {
  const [activo, setActivo] = useState(false)
  const temporizador = useRef<number | undefined>(undefined)

  useEffect(() => {
    const reiniciar = () => {
      window.clearTimeout(temporizador.current)
      temporizador.current = window.setTimeout(() => setActivo(true), esperaMs)
    }
    reiniciar()
    const eventos = ['pointerdown', 'pointermove', 'keydown'] as const
    // Mientras está activo, el toque lo cierra el propio velo; aquí solo se reinicia la espera.
    const alMover = () => !activo && reiniciar()
    eventos.forEach((e) => window.addEventListener(e, alMover))
    return () => {
      window.clearTimeout(temporizador.current)
      eventos.forEach((e) => window.removeEventListener(e, alMover))
    }
  }, [esperaMs, activo])

  if (!activo) return null
  return (
    <button
      aria-label="Toca para seguir jugando"
      onClick={() => setActivo(false)}
      className="protector fixed inset-0 z-50 cursor-pointer overflow-hidden"
    >
      <PersonajesSueltos personajes={personajesDe(tematica)} />
      <span className="absolute inset-x-0 bottom-[12%] text-center text-[1.2em] font-bold text-white drop-shadow-lg">👆 Toca para jugar</span>
    </button>
  )
}

// Cuántos personajes y su tamaño (todos iguales), como parte del lado corto de la pantalla.
const CANTIDAD = 9
const TAMANO = 0.21
// Lados de pantalla por segundo.
const RAPIDEZ = 0.16
// Resolución de la silueta con que se calculan los choques.
const MASCARA = 48
// El emoji ocupa esta parte de su caja (en el canvas y en pantalla, igual).
const LETRA = 0.86

interface Silueta {
  // Puntos del dibujo (en celdas de MASCARA), para recorrerlos al chocar.
  puntos: [number, number][]
  lleno: Uint8Array
  // Lo que ocupa el dibujo dentro de su caja, de 0 a 1: para tocar los bordes con el dibujo.
  izq: number
  der: number
  arr: number
  aba: number
}

// La silueta de un emoji: se dibuja en un canvas y se guardan los píxeles que
// tienen color. Si el canvas no puede dibujarlo, un círculo.
function siluetaDe(emoji: string, circulo = false): Silueta {
  const lleno = new Uint8Array(MASCARA * MASCARA)
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  let datos: Uint8ClampedArray | null = null
  if (ctx && !circulo) {
    ctx.canvas.width = ctx.canvas.height = MASCARA
    ctx.font = `${MASCARA * LETRA}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(emoji, MASCARA / 2, MASCARA / 2)
    datos = ctx.getImageData(0, 0, MASCARA, MASCARA).data
  }
  for (let i = 0; i < lleno.length; i++) {
    const x = (i % MASCARA) + 0.5 - MASCARA / 2
    const y = Math.floor(i / MASCARA) + 0.5 - MASCARA / 2
    lleno[i] = datos ? Number(datos[i * 4 + 3] > 60) : Number(Math.hypot(x, y) < MASCARA * 0.42)
  }
  if (!lleno.some(Boolean)) return siluetaDe(emoji, true)
  const puntos: [number, number][] = []
  let [izq, der, arr, aba] = [MASCARA, 0, MASCARA, 0]
  lleno.forEach((v, i) => {
    if (!v) return
    const [x, y] = [i % MASCARA, Math.floor(i / MASCARA)]
    puntos.push([x, y])
    ;[izq, der, arr, aba] = [Math.min(izq, x), Math.max(der, x + 1), Math.min(arr, y), Math.max(aba, y + 1)]
  })
  return { puntos, lleno, izq: izq / MASCARA, der: der / MASCARA, arr: arr / MASCARA, aba: aba / MASCARA }
}

interface Cuerpo {
  // Centro de su caja y lado de la caja, en píxeles.
  x: number
  y: number
  vx: number
  vy: number
  lado: number
  silueta: Silueta
}

// ¿Se tocan los dibujos? Cada punto de la silueta de `a` se busca en la de `b`.
function seTocan(a: Cuerpo, b: Cuerpo) {
  const ea = a.lado / MASCARA
  const eb = b.lado / MASCARA
  for (const [px, py] of a.silueta.puntos) {
    const mx = a.x + (px + 0.5 - MASCARA / 2) * ea
    const my = a.y + (py + 0.5 - MASCARA / 2) * ea
    const bx = Math.floor((mx - b.x) / eb + MASCARA / 2)
    const by = Math.floor((my - b.y) / eb + MASCARA / 2)
    if (bx >= 0 && by >= 0 && bx < MASCARA && by < MASCARA && b.silueta.lleno[by * MASCARA + bx]) return true
  }
  return false
}

// Física simple: cada personaje avanza en línea recta, rebota en los bordes con
// su dibujo (no con una caja invisible) y, cuando su dibujo toca el de otro,
// chocan como bolas de pool. Se mueve el DOM directo
// en cada cuadro, sin volver a dibujar con React.
function PersonajesSueltos({ personajes }: { personajes: string[] }) {
  const caja = useRef<HTMLSpanElement>(null)
  const nodos = useRef<(HTMLSpanElement | null)[]>([])

  useEffect(() => {
    const el = caja.current
    if (!el) return
    let ancho = el.clientWidth
    let alto = el.clientHeight
    const base = Math.min(ancho, alto)
    const siluetas = new Map<string, Silueta>()
    const siluetaCon = (e: string) => siluetas.get(e) ?? siluetas.set(e, siluetaDe(e)).get(e)!
    // Repartidos en una grilla para que no partan encimados.
    const columnas = Math.ceil(Math.sqrt(CANTIDAD * (ancho / alto)))
    const filas = Math.ceil(CANTIDAD / columnas)
    const cuerpos: Cuerpo[] = Array.from({ length: CANTIDAD }, (_, i) => {
      const angulo = i * 2.39996 + 0.6
      return {
        lado: TAMANO * base,
        x: ((i % columnas) + 0.5) * (ancho / columnas),
        y: (Math.floor(i / columnas) + 0.5) * (alto / filas),
        vx: Math.cos(angulo) * RAPIDEZ * base,
        vy: Math.sin(angulo) * RAPIDEZ * base,
        silueta: siluetaCon(personajes[i % personajes.length]),
      }
    })

    const dibujar = () =>
      cuerpos.forEach((c, i) => {
        const n = nodos.current[i]
        if (!n) return
        n.style.width = n.style.height = `${c.lado}px`
        n.style.fontSize = `${c.lado * LETRA}px`
        n.style.transform = `translate(${c.x - c.lado / 2}px, ${c.y - c.lado / 2}px)`
      })

    const paso = (dt: number) => {
      for (const c of cuerpos) {
        c.x += c.vx * dt
        c.y += c.vy * dt
        // Bordes: donde empieza y termina el dibujo dentro de su caja.
        const { izq, der, arr, aba } = c.silueta
        const [mitad, l] = [c.lado / 2, c.lado]
        if (c.x - mitad + izq * l < 0) [c.x, c.vx] = [mitad - izq * l, Math.abs(c.vx)]
        if (c.x - mitad + der * l > ancho) [c.x, c.vx] = [ancho + mitad - der * l, -Math.abs(c.vx)]
        if (c.y - mitad + arr * l < 0) [c.y, c.vy] = [mitad - arr * l, Math.abs(c.vy)]
        if (c.y - mitad + aba * l > alto) [c.y, c.vy] = [alto + mitad - aba * l, -Math.abs(c.vy)]
      }
      for (let i = 0; i < cuerpos.length; i++) {
        for (let j = i + 1; j < cuerpos.length; j++) {
          const a = cuerpos[i]
          const b = cuerpos[j]
          const dx = b.x - a.x
          const dy = b.y - a.y
          // Lejos: ni se revisan las siluetas.
          if (Math.abs(dx) > (a.lado + b.lado) / 2 || Math.abs(dy) > (a.lado + b.lado) / 2) continue
          const [chico, grande] = a.lado <= b.lado ? [a, b] : [b, a]
          if (!seTocan(chico, grande)) continue
          const distancia = Math.hypot(dx, dy) || 0.01
          const [nx, ny] = [dx / distancia, dy / distancia]
          const acercamiento = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
          // Ya se alejan: no se vuelven a empujar (si no, quedarían pegados).
          if (acercamiento >= 0) continue
          const [ma, mb] = [a.lado * a.lado, b.lado * b.lado]
          const impulso = (-2 * acercamiento) / (1 / ma + 1 / mb)
          a.vx -= (impulso * nx) / ma
          a.vy -= (impulso * ny) / ma
          b.vx += (impulso * nx) / mb
          b.vy += (impulso * ny) / mb
        }
      }
    }

    dibujar()
    // Con «reducir animaciones» quedan quietos.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const alCambiarTamano = () => {
      ancho = el.clientWidth
      alto = el.clientHeight
    }
    window.addEventListener('resize', alCambiarTamano)
    let cuadro = 0
    let antes = performance.now()
    const animar = (ahora: number) => {
      // Tope: si la pestaña estuvo oculta, no saltan de golpe.
      paso(Math.min((ahora - antes) / 1000, 0.05))
      antes = ahora
      dibujar()
      cuadro = requestAnimationFrame(animar)
    }
    cuadro = requestAnimationFrame(animar)
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('resize', alCambiarTamano)
    }
  }, [personajes])

  return (
    <span ref={caja} aria-hidden="true" className="absolute inset-0">
      {Array.from({ length: CANTIDAD }, (_, i) => (
        <span
          key={i}
          ref={(n) => {
            nodos.current[i] = n
          }}
          className="absolute top-0 left-0 grid place-items-center leading-none will-change-transform"
        >
          {personajes[i % personajes.length]}
        </span>
      ))}
    </span>
  )
}
