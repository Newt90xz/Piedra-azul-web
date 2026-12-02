import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Partida, Premio, type FinPartida } from '../../actividades/Partida.tsx'
import { JUEGOS, type Actividad, type Ronda } from '../../contenido/actividades.ts'
import { contextoDePaso, gruposDePlan, planDeSala, type PasoPlan } from '../../contenido/contenidos.ts'
import { aprobo, metaDe, nivelDe, partidaConExigencia } from '../../contenido/exigencia.ts'
import { personajePorDefecto } from '../../contenido/personaje.ts'
import { SALUDO_RECREO_GLOBOS, fraseCamino } from '../../contenido/frases.ts'
import { repo } from '../../datos/index.ts'
import type { EstadoAlumno } from '../../dominio/tipos.ts'
import { hablar } from '../../lib/audio.ts'
import { Icono } from '../../ui/Icono.tsx'
import { DibujoPersonaje } from '../../ui/Personaje.tsx'
import { BotonNino, useNino } from '../../ui/nino.tsx'
import { MiniJuego } from '../alumno/MiniJuego.tsx'

type SalaTrabajo = NonNullable<EstadoAlumno['sala']>

// Sala de trabajo: el niño recorre en orden las actividades de los contenidos
// que asignó la docente. Si logra la meta (exigencia.ts: metaDe) pasa a la
// siguiente; si no, la repite con otras rondas del mismo pool. Al terminar todas ve un resumen y pasa solo a
// la sala conectada. El niño nunca elige qué contenido trabajar.
export default function Secuencia({ sala }: { sala: SalaTrabajo }) {
  const { estado, recargar } = useNino()
  const plan = planDeSala(sala.plan)
  // El servidor manda; lo local evita esperar al próximo refresco tras terminar.
  const [pasoLocal, setPasoLocal] = useState(0)
  const paso = Math.max(pasoLocal, estado.progreso.paso)
  const [fase, setFase] = useState<'camino' | 'jugando' | 'premio'>('camino')
  const [intento, setIntento] = useState(0)
  const [rondas, setRondas] = useState<Ronda[]>([])
  const [ultimo, setUltimo] = useState<{ monedas: number; logrado: boolean } | null>(null)
  // Estrellas de cada actividad lograda en esta sesión, para el resumen final.
  const [estrellas, setEstrellas] = useState<Record<string, number>>({})
  const [verResumen, setVerResumen] = useState(false)
  // Dónde quedó parado el personaje en el camino: al volver tras lograr una
  // actividad, camina desde ahí hasta la siguiente.
  const [pasoVisto, setPasoVisto] = useState(paso)
  if (pasoVisto > paso) setPasoVisto(paso)

  const actual: PasoPlan | undefined = plan[paso]

  const terminar = useCallback(
    (fin: FinPartida) => {
      if (!actual) return
      const logrado = aprobo(fin.rondas, metaDe(rondas))
      setUltimo({ monedas: fin.monedas, logrado })
      setFase('premio')
      if (logrado) {
        setEstrellas((e) => ({ ...e, [actual.clave]: fin.estrellas }))
        setPasoLocal(paso + 1)
        if (paso + 1 === plan.length) setVerResumen(true)
      }
      void registrar(sala.asignacion, paso, logrado, fin.resultadoId).then(recargar)
    },
    [actual, paso, plan.length, sala.asignacion, recargar, rondas],
  )

  // La dificultad: la que la docente fijó para este niño en su perfil o, si no,
  // la de esta actividad en el plan de la sala.
  const desafio = nivelDe(estado.estudiante.ajustes.dificultad ?? actual?.exigencia)

  const empezar = () => {
    if (!actual) return
    // Opciones, rondas y ayudas según la dificultad de la sala.
    setRondas(partidaConExigencia(actual.generar, desafio))
    setIntento((n) => n + 1)
    setFase('jugando')
  }

  if (plan.length === 0) return <SinPlan />

  if (fase === 'jugando' && actual) {
    return (
      <Partida
        key={intento}
        actividadId={actual.actividadId}
        rondas={rondas}
        alTerminar={terminar}
        objetivo={actual.contenido.pasos[actual.numero - 1].titulo}
        instrucciones={actual.instrucciones}
        icono={actual.contenido.icono}
        contexto={contextoDePaso(actual, sala)}
        desafio={desafio}
        palabra={!actual.sinPalabra}
      />
    )
  }

  if (fase === 'premio' && ultimo) {
    return (
      <Premio monedas={ultimo.monedas} variante={ultimo.logrado ? 'logrado' : 'repetir'}>
        <BotonNino
          voz={ultimo.logrado ? 'Seguir' : 'Intentar otra vez'}
          onClick={() => setFase('camino')}
          className="grid size-28 place-items-center border-[#e6c84d] bg-nino-amarillo"
        >
          {ultimo.logrado ? <Icono nombre="derecha" className="size-14" /> : <span aria-hidden="true" className="text-[1.6em]">🔁</span>}
        </BotonNino>
      </Premio>
    )
  }

  if (!actual) {
    if (verResumen) return <Resumen plan={plan} estrellas={estrellas} recreo={sala.siguienteTipo === 'recreo'} alSeguir={() => setVerResumen(false)} />
    // Sin sala conectada: terminó y espera a la docente.
    if (!sala.siguienteSala) return <MiniJuego />
    return <PasarDeSala recreo={sala.siguienteTipo === 'recreo'} avanceGuardado={estado.progreso.paso >= plan.length} />
  }

  return (
    <Camino
      plan={plan}
      paso={paso}
      desde={pasoVisto}
      estrellas={estrellas}
      repeticion={estado.progreso.paso === paso ? estado.progreso.repeticiones : 0}
      alEmpezar={empezar}
      alLlegar={() => setPasoVisto(paso)}
    />
  )
}

// Reintenta unas veces: si no llega, el avance queda en el dispositivo hasta el
// próximo refresco y el niño repetiría la actividad (nunca salta una).
async function registrar(asignacion: string, paso: number, logrado: boolean, resultadoId: string) {
  for (let i = 0; i < 3; i++) {
    try {
      await repo.registrarProgreso(asignacion, paso, logrado, resultadoId)
      return
    } catch (e) {
      if ((e as Error).message === 'plan_cambiado') return
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
  console.warn('[progreso] No se pudo registrar el avance.')
}

// El camino: un sendero punteado que ondula de izquierda a derecha, con una
// parada por actividad. Lo hecho queda atrás con ✓ (y sus estrellas, si se
// lograron en esta sesión); el personaje del niño está parado en la actividad
// que toca y, al lograr una, camina por el sendero hasta la siguiente. Cada
// contenido empieza con su banderín. La vista sigue al personaje.
// Medidas en em del sendero (su letra se achica en pantallas bajas).
const SEPARACION = 5.5
const ALTO = 14.5
const CENTRO = 7.2
const ONDA = 1.9
const MARGEN = 3.5
const CAMINATA_POR_PARADA_MS = 900
const MAX_PARADAS_CAMINANDO = 3
const RETRASO_CAJA_MS = 140

type Punto = [number, number]
const parada = (i: number): Punto => [MARGEN + i * SEPARACION, CENTRO + ONDA * Math.sin(i * 1.15)]

// Tramo entre las paradas i e i+1 como curva de Bézier (Catmull-Rom): el
// sendero pasa suave por todas las paradas.
function tramo(i: number, n: number): [Punto, Punto, Punto, Punto] {
  const p0 = parada(Math.max(i - 1, 0))
  const p1 = parada(i)
  const p2 = parada(i + 1)
  const p3 = parada(Math.min(i + 2, n - 1))
  return [p1, [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2]
}

function enCurva([a, b, c, d]: [Punto, Punto, Punto, Punto], t: number): Punto {
  const u = 1 - t
  const f = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]
  return [f(0), f(1)]
}

function sendero(n: number) {
  const [x, y] = parada(0)
  let d = `M${x} ${y}`
  for (let i = 0; i < n - 1; i++) {
    const [, b, c, p] = tramo(i, n)
    d += ` C${b[0]} ${b[1]} ${c[0]} ${c[1]} ${p[0]} ${p[1]}`
  }
  return d
}

const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Camino({
  plan,
  paso,
  desde: visto,
  estrellas,
  repeticion,
  alEmpezar,
  alLlegar,
}: {
  plan: PasoPlan[]
  paso: number
  // Dónde estaba el personaje: si es antes de `paso`, camina hasta allá.
  desde: number
  estrellas: Record<string, number>
  repeticion: number
  alEmpezar: () => void
  alLlegar: () => void
}) {
  const { estado } = useNino()
  const actual = plan[paso]
  const grupos = gruposDePlan(plan)
  const inicios = new Map(grupos.map((g) => [g.inicio, g.contenido]))
  const vista = useRef<HTMLDivElement>(null)
  // Si avanzó mucho de una vez (otra tablet, un plan nuevo), camina solo las últimas paradas.
  const desde = Math.max(visto, paso - MAX_PARADAS_CAMINANDO)
  // Camina si viene de una actividad anterior (y el sistema no pide menos movimiento).
  const caminando = desde < paso && !sinMovimiento()
  const [andando, setAndando] = useState<Punto | null>(null)
  const pos = andando ?? parada(caminando ? desde : paso)
  const ancho = MARGEN * 2 + (plan.length - 1) * SEPARACION

  // Depende del texto y no de `actual`: el plan se arma de nuevo en cada refresco
  // del estado (cada pocos segundos) y la frase se repetía en bucle.
  const titulo = actual.contenido.pasos[actual.numero - 1].titulo
  useEffect(() => {
    hablar(fraseCamino(titulo, repeticion > 0))
  }, [titulo, repeticion])

  // La caminata: tramo a tramo por el sendero, hasta la actividad que toca.
  // `alLlegar` cambia en cada render del padre: se lee de una ref.
  const llegar = useRef(alLlegar)
  useEffect(() => {
    llegar.current = alLlegar
  })
  useEffect(() => {
    if (!caminando) {
      if (visto !== paso) llegar.current()
      return
    }
    const total = (paso - desde) * CAMINATA_POR_PARADA_MS
    let inicio: number | undefined
    let cuadro = 0
    const avanzar = (ahora: number) => {
      inicio ??= ahora
      const avance = Math.min((ahora - inicio) / total, 1) * (paso - desde)
      const i = Math.min(desde + Math.floor(avance), paso - 1)
      setAndando(enCurva(tramo(i, plan.length), avance - (i - desde)))
      if (avance < paso - desde) cuadro = requestAnimationFrame(avanzar)
      else llegar.current()
    }
    // Un respiro para que el niño vea dónde estaba antes de partir.
    const espera = window.setTimeout(() => (cuadro = requestAnimationFrame(avanzar)), 500)
    return () => {
      window.clearTimeout(espera)
      cancelAnimationFrame(cuadro)
    }
  }, [caminando, desde, visto, paso, plan.length])

  // La vista sigue al personaje: queda un poco a la izquierda del centro, con
  // lo hecho atrás y lo que viene adelante.
  useLayoutEffect(() => {
    const v = vista.current
    if (!v) return
    const em = parseFloat(getComputedStyle(v).fontSize)
    v.scrollLeft = pos[0] * em - v.clientWidth * 0.4
  }, [pos])

  const personaje = estado.estudiante.personaje ?? personajePorDefecto(estado.estudiante.nombre)

  return (
    <main className="mx-auto grid h-full w-full max-w-6xl content-center justify-items-center gap-8 py-6">
      <div
        ref={vista}
        role="img"
        aria-label={`Actividad ${paso + 1} de ${plan.length}`}
        className="caja-entra w-full overflow-x-auto overflow-y-hidden text-[min(1.2em,3.2dvh)] [scrollbar-width:none]"
      >
        <div className="relative mx-auto" style={{ width: `${ancho}em`, height: `${ALTO}em` }}>
          <svg aria-hidden="true" viewBox={`0 0 ${ancho} ${ALTO}`} className="absolute inset-0 size-full overflow-visible">
            <path d={sendero(plan.length)} fill="none" stroke="var(--color-nino-pista)" strokeWidth="1.5" strokeLinecap="round" />
            <path d={sendero(plan.length)} fill="none" stroke="var(--color-contorno)" strokeWidth="0.32" strokeLinecap="round" strokeDasharray="0.01 0.75" />
          </svg>

          {plan.map((p, i) => {
            const [x, y] = parada(i)
            const hecho = i < paso
            const aqui = i === paso
            const inicio = inicios.get(i)
            const n = estrellas[p.clave]
            return (
              <Fragment key={p.clave}>
                <span
                  aria-hidden="true"
                  className={`absolute grid -translate-1/2 place-items-center rounded-full border-[0.12em] transition-colors duration-500 ${
                    aqui
                      ? 'camino-aqui size-[3.3em] border-nino-borde bg-nino-amarillo text-[1em]'
                      : hecho
                        ? 'size-[2.5em] border-nino-ok bg-nino-ok font-bold text-white'
                        : 'size-[2.5em] border-nino-borde bg-white'
                  }`}
                  style={{ left: `${x}em`, top: `${y}em` }}
                >
                  {aqui ? <span className="text-[1.4em] leading-none">{p.contenido.icono}</span> : hecho && <span className="text-[0.9em]">✓</span>}
                </span>
                {hecho && n !== undefined && (
                  <span aria-hidden="true" className="absolute -translate-x-1/2 text-[0.5em] leading-none whitespace-nowrap" style={{ left: `${x * 2}em`, top: `${(y + 1.45) * 2}em` }}>
                    {'⭐'.repeat(n)}
                    <span className="opacity-25 grayscale">{'⭐'.repeat(3 - n)}</span>
                  </span>
                )}
                {inicio && (
                  <span aria-hidden="true" className="absolute flex -translate-x-[0.1em] items-start" style={{ left: `${x}em`, top: `${y + 2.3}em` }}>
                    <span className="h-[2.4em] w-[0.14em] rounded-full bg-[var(--color-contorno)]" />
                    <span
                      className="grid h-[1.6em] w-[2.1em] place-items-center rounded-r-[0.5em] border-[0.1em] border-[var(--color-contorno)] text-[0.95em]"
                      style={{ background: inicio.color }}
                    >
                      {inicio.icono}
                    </span>
                  </span>
                )}
              </Fragment>
            )
          })}

          {/* El personaje, parado sobre su parada. */}
          <span aria-hidden="true" className="absolute z-10 -translate-x-1/2" style={{ left: `${pos[0]}em`, top: `${pos[1] - 5.3}em` }}>
            <DibujoPersonaje personaje={personaje} color={estado.estudiante.color} className={`h-[4.2em] w-[4.1em] ${caminando ? 'camino-caminar' : ''}`} />
          </span>
        </div>
      </div>

      <BotonNino
        voz="¡Empezar!"
        onClick={alEmpezar}
        disabled={caminando}
        className="caja-entra grid size-44 place-items-center rounded-full border-nino-ok"
        style={{ background: actual.contenido.color, animationDelay: `${RETRASO_CAJA_MS + 100}ms` }}
      >
        <span aria-hidden="true" className="grid justify-items-center gap-1 leading-none">
          <span className="text-[2.6em]">{actual.contenido.icono}</span>
          <span className="text-[1.4em]">▶</span>
        </span>
      </BotonNino>
    </main>
  )
}

// Retroalimentación breve al terminar el plan: cada contenido con sus estrellas.
// Sin números ni texto; el detalle (tiempos, intentos) queda para la docente.
function Resumen({ plan, estrellas, recreo, alSeguir }: { plan: PasoPlan[]; estrellas: Record<string, number>; recreo: boolean; alSeguir: () => void }) {
  const grupos = gruposDePlan(plan)

  useEffect(() => hablar('¡Terminaste todo! Mira tus estrellas.'), [])

  return (
    <main className="mx-auto grid h-full max-w-4xl content-center justify-items-center gap-10 px-6 py-6">
      <span role="img" aria-label="¡Terminaste!" className="animate-pop text-[4em] leading-none">🏆</span>
      <ul className="grid w-full gap-4 sm:grid-cols-2">
        {grupos.map(({ contenido: c, pasos }, ci) => {
          const propias = pasos.map((p) => estrellas[p.clave]).filter((e) => e !== undefined)
          // Si recargó a mitad de camino no hay estrellas guardadas aquí: se muestran las 3 por haberlo logrado.
          const n = propias.length ? Math.round(propias.reduce((s, e) => s + e, 0) / propias.length) : 3
          return (
            <li
              key={`${c.id}-${ci}`}
              className="tarjeta-nino animate-aparecer flex items-center gap-4 rounded-[1.75rem] border-3 border-nino-azul bg-white px-5 py-3"
              style={{ animationDelay: `${ci * 150}ms`, animationFillMode: 'backwards' }}
              aria-label={`${n} de 3 estrellas`}
            >
              <span aria-hidden="true" className="grid size-16 place-items-center rounded-full text-[1.6em]" style={{ background: c.color }}>
                {c.icono}
              </span>
              <span aria-hidden="true" className="text-[1.3em] tracking-wider">
                {'⭐'.repeat(n)}
                <span className="opacity-25 grayscale">{'⭐'.repeat(3 - n)}</span>
              </span>
            </li>
          )
        })}
      </ul>
      <BotonNino voz={recreo ? '¡Al recreo!' : 'Seguir'} onClick={alSeguir} className="grid size-28 place-items-center border-[#e6c84d] bg-nino-amarillo">
        <Icono nombre="derecha" className="size-14" />
      </BotonNino>
    </main>
  )
}

// Pasa a la sala conectada; el estado del niño lo lleva allá en cuanto el servidor
// lo confirma. Se reintenta porque su último avance puede venir aún en camino.
const REINTENTO_PASAR_MS = 2500
function PasarDeSala({ recreo, avanceGuardado }: { recreo: boolean; avanceGuardado: boolean }) {
  const { recargar } = useNino()

  useEffect(() => hablar(recreo ? '¡Al recreo!' : '¡Seguimos!'), [recreo])

  useEffect(() => {
    if (!avanceGuardado) return
    const pasar = () => void repo.pasarSalaConectada().then(recargar, (e: unknown) => console.warn('[sala] Aún no puede pasar.', e))
    pasar()
    const t = window.setInterval(pasar, REINTENTO_PASAR_MS)
    return () => window.clearInterval(t)
  }, [avanceGuardado, recargar])

  return (
    <main className="grid h-full place-items-center">
      <span role="img" aria-label={recreo ? 'Al recreo' : 'Seguimos'} className="animate-pop text-[5em] leading-none">
        {recreo ? '🌳' : '🚀'}
      </span>
    </main>
  )
}

// Juegos del recreo: se juegan las veces que quiera, siempre con rondas nuevas
// del pool, hasta que la docente lo mueva de sala.
export function Juegos({ ids }: { ids: string[] }) {
  const juegos = JUEGOS.filter((j) => ids.includes(j.id))
  const [jugando, setJugando] = useState<{ juego: Actividad; rondas: Ronda[]; n: number } | null>(null)
  const [premio, setPremio] = useState<number | null>(null)
  const solo = juegos.length === 1 ? juegos[0] : null

  const jugar = (juego: Actividad) => {
    setPremio(null)
    setJugando((j) => ({ juego, rondas: partidaConExigencia(juego.generar, nivelDe(undefined)), n: (j?.n ?? 0) + 1 }))
  }

  useEffect(() => {
    if (!jugando && juegos.length > 1) hablar('¡Elige un juego!')
  }, [jugando, juegos.length])

  const terminar = useCallback((fin: FinPartida) => setPremio(fin.monedas), [])

  // La docente aún no elige juegos para este recreo.
  if (juegos.length === 0) return <MiniJuego saludo={SALUDO_RECREO_GLOBOS} />

  if (jugando && premio !== null) {
    return (
      <Premio monedas={premio} variante="juego">
        {!solo && (
          <BotonNino voz="Volver a los juegos" onClick={() => setJugando(null)} className="grid size-28 place-items-center bg-nino-lila">
            <Icono nombre="izquierda" className="size-12" />
          </BotonNino>
        )}
        <BotonNino voz="¡Jugar otra vez!" onClick={() => jugar(jugando.juego)} className="grid size-28 place-items-center border-[#e6c84d] bg-nino-amarillo">
          <span aria-hidden="true" className="text-[1.6em]">🔁</span>
        </BotonNino>
      </Premio>
    )
  }

  if (jugando) {
    return (
      <Partida
        key={jugando.n}
        actividadId={jugando.juego.id}
        rondas={jugando.rondas}
        alTerminar={terminar}
        alSalir={solo ? undefined : () => setJugando(null)}
      />
    )
  }

  return (
    <main className="mx-auto grid h-full max-w-4xl content-center justify-items-center gap-8 px-6 py-6">
      <div className={`grid w-full gap-6 ${solo ? 'max-w-sm' : 'sm:grid-cols-2'}`}>
        {juegos.map((j, i) => (
          <span key={j.id} className="caja-entra" style={{ animationDelay: `${i * RETRASO_CAJA_MS}ms` }}>
            <TarjetaJuego juego={j} alTocar={() => jugar(j)} />
          </span>
        ))}
      </div>
    </main>
  )
}

function TarjetaJuego({ juego, alTocar }: { juego: Actividad; alTocar: () => void }) {
  return (
    <BotonNino voz={juego.titulo} onClick={alTocar} className="grid min-h-[6em] w-full min-w-[8em] place-items-center gap-2 bg-nino-menta p-6">
      <span aria-hidden="true" className="text-[3em] leading-none">{juego.icono}</span>
      <span aria-hidden="true" className="text-[1.2em]">▶</span>
    </BotonNino>
  )
}

// La docente creó la sala pero aún no le asigna contenidos.
function SinPlan() {
  return <MiniJuego />
}
