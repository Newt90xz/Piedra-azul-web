import { useEffect, useRef, useState } from 'react'
import { ECO, ECO_BIEN, ECO_ESCUCHA, ECO_OTRA_VEZ, ECO_TU_TURNO, SALUDO_MUSICA } from '../../contenido/frases.ts'
import { efecto, hablar } from '../../lib/audio.ts'
import { NOTAS_XILOFONO, tocar, type Instrumento } from '../../lib/instrumentos.ts'
import { BotonNino, useNino } from '../../ui/nino.tsx'

// Zona de música del patio: tambor, xilófono, maracas y campana grandes, que
// suenan al tocarlos y largan una nota que sube. Sin fallos posibles.
// «Eco»: el tambor toca de 2 a 4 golpes y el niño los repite. Contar golpes es
// la base de contar sílabas (aplausos silábicos); acertar suma una estrella.

const GOLPE_ECO_MS = 600
// Tras el último golpe del niño, cuánto se espera para ver si ya terminó.
const FIN_ECO_MS = 1400
const NOTA_MS = 900

type Eco = { fase: 'escucha' | 'turno'; golpes: number; hechos: number } | null

export default function Musica() {
  const { silenciado, estudiante } = useNino()
  const [notas, setNotas] = useState<{ id: number; x: number; color: string }[]>([])
  const [golpeando, setGolpeando] = useState<Instrumento | string | null>(null)
  const [eco, setEco] = useState<Eco>(null)
  const [estrellas, setEstrellas] = useState(0)
  const siguiente = useRef(0)
  const espera = useRef<number | undefined>(undefined)
  const reducido = estudiante.ajustes.reducirAnimaciones

  useEffect(() => hablar(SALUDO_MUSICA), [])
  useEffect(() => () => window.clearTimeout(espera.current), [])

  // Una nota que sube desde donde se tocó (en % del ancho de la pantalla).
  const soltarNota = (x: number, color: string) => {
    if (reducido) return
    const id = siguiente.current++
    setNotas((n) => [...n.slice(-12), { id, x, color }])
    window.setTimeout(() => setNotas((n) => n.filter((m) => m.id !== id)), NOTA_MS)
  }

  const sonar = (instrumento: Instrumento, clave: string, x: number, color: string, hz?: number) => {
    if (!silenciado) tocar(instrumento, hz)
    soltarNota(x, color)
    setGolpeando(clave)
    window.setTimeout(() => setGolpeando((g) => (g === clave ? null : g)), 140)
  }

  const golpeTambor = () => {
    sonar('tambor', 'tambor', 18, '#f2789a')
    if (eco?.fase !== 'turno') return
    const hechos = eco.hechos + 1
    setEco({ ...eco, hechos })
    window.clearTimeout(espera.current)
    espera.current = window.setTimeout(() => terminarEco(eco.golpes, hechos), FIN_ECO_MS)
  }

  // El tambor toca solo: el niño escucha y mira cómo salta.
  const empezarEco = (golpes = 2 + Math.floor(Math.random() * 3)) => {
    window.clearTimeout(espera.current)
    setEco({ fase: 'escucha', golpes, hechos: 0 })
    hablar(ECO_ESCUCHA, {
      alTerminar: () => {
        for (let i = 0; i < golpes; i++) window.setTimeout(() => sonar('tambor', 'tambor', 18, '#f2789a'), i * GOLPE_ECO_MS)
        espera.current = window.setTimeout(() => {
          setEco({ fase: 'turno', golpes, hechos: 0 })
          hablar(ECO_TU_TURNO)
        }, golpes * GOLPE_ECO_MS + 200)
      },
    })
  }

  const terminarEco = (golpes: number, hechos: number) => {
    if (hechos === golpes) {
      efecto('acierto', silenciado)
      setEstrellas((e) => e + 1)
      setEco(null)
      hablar(ECO_BIEN)
    } else {
      hablar(ECO_OTRA_VEZ, { alTerminar: () => empezarEco(golpes) })
      setEco({ fase: 'escucha', golpes, hechos: 0 })
    }
  }

  const apretado = (clave: string) => (golpeando === clave ? 'translate-y-1 scale-[0.97]' : '')

  return (
    <main className="relative flex h-full flex-col gap-4 overflow-hidden px-6 pt-2 pb-5">
      <div className="flex shrink-0 items-center justify-center gap-4">
        <BotonNino
          voz={ECO}
          disabled={eco !== null}
          onClick={() => empezarEco()}
          className="flex h-16 items-center gap-2 bg-nino-lila px-5 text-[1.3em] disabled:opacity-60"
        >
          <span aria-hidden="true">👂</span>
          <span aria-hidden="true">🥁</span>
        </BotonNino>
        <p aria-live="polite" aria-label={`${estrellas} estrellas`} className="flex items-center gap-2 rounded-full border-3 border-[#e6c84d] bg-nino-amarillo px-5 py-1 text-[1em] font-bold">
          <span aria-hidden="true">⭐</span> {estrellas}
        </p>
        {eco && (
          <p aria-hidden="true" className="flex gap-1.5 text-[1.4em]">
            {Array.from({ length: eco.golpes }, (_, i) => (
              <span key={i} className={eco.fase === 'turno' && i < eco.hechos ? '' : 'opacity-30'}>
                ●
              </span>
            ))}
          </p>
        )}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[1fr_2fr_1fr] items-center gap-6">
        {/* Tambor */}
        <BotonNino
          voz="Tambor"
          leerAlApuntar={!eco}
          onPointerDown={golpeTambor}
          className={`grid aspect-square w-full place-items-center rounded-full border-[#c4466b] bg-[#f2789a] transition-transform ${apretado('tambor')} ${eco?.fase === 'turno' ? 'ring-8 ring-nino-amarillo' : ''}`}
        >
          <span aria-hidden="true" className="grid size-[78%] place-items-center rounded-full border-4 border-[#4a3f55] bg-[#fff8e8] text-[3em]">
            🥁
          </span>
        </BotonNino>

        {/* Xilófono: barras de colores, de la más larga (grave) a la más corta (aguda). */}
        <div role="group" aria-label="Xilófono" className="flex h-full max-h-[22em] items-center justify-center gap-[3%] rounded-[2rem] border-3 border-nino-azul bg-white/60 px-[4%]">
          {NOTAS_XILOFONO.map((n, i) => (
            <BotonNino
              key={n.nombre}
              voz={n.nombre}
              leerAlApuntar={false}
              onPointerDown={() => sonar('xilofono', n.nombre, 35 + i * 6, n.color, n.hz)}
              className={`w-[13%] rounded-2xl border-[#4a3f55] transition-transform ${apretado(n.nombre)}`}
              style={{ background: n.color, height: `${92 - i * 9}%` }}
            />
          ))}
        </div>

        <div className="grid h-full max-h-[22em] grid-rows-2 gap-6">
          <BotonNino
            voz="Maracas"
            onPointerDown={() => sonar('maracas', 'maracas', 82, '#ffd25e')}
            className={`grid place-items-center bg-nino-amarillo text-[3em] transition-transform ${apretado('maracas')}`}
          >
            <span aria-hidden="true" className={golpeando === 'maracas' ? 'inline-block rotate-12' : 'inline-block'}>
              🪇
            </span>
          </BotonNino>
          <BotonNino
            voz="Campana"
            onPointerDown={() => sonar('campana', 'campana', 82, '#7fc2ef')}
            className={`grid place-items-center bg-nino-azul text-[3em] transition-transform ${apretado('campana')}`}
          >
            <span aria-hidden="true" className={golpeando === 'campana' ? 'inline-block -rotate-12' : 'inline-block'}>
              🔔
            </span>
          </BotonNino>
        </div>
      </div>

      {notas.map((n) => (
        <span key={n.id} aria-hidden="true" className="nota-sube pointer-events-none absolute bottom-[30%] text-[2.4em] font-bold" style={{ left: `${n.x}%`, color: n.color }}>
          ♪
        </span>
      ))}
    </main>
  )
}
