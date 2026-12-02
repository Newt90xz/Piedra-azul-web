import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { CERRAR_DIBUJO, DE_VUELTA_EN_EL_PATIO, GOL, SALUDO_RECREO_GLOBOS, VOLVER_AL_PATIO, dibujoDe, estasEnZona, irAZona } from '../../contenido/frases.ts'
import { PICTOS_MENSAJE, pictoMensaje, type PictoMensaje } from '../../contenido/mensajes.ts'
import {
  ASPECTO,
  HOJA_CABALLETE,
  arcoCon,
  caballetesDe,
  LISTA_ZONAS,
  ZONAS,
  capaDe,
  dentroDelMapa,
  escalaEn,
  estaEn,
  llegadaA,
  profundidad,
  puestoLibre,
  rutaEntre,
  type JuegoPatio,
  type Lugar,
  type Punto,
  type ZonaId,
} from '../../contenido/parque.ts'
import { RADIO_PELOTA, moverPelota, pelotaEn, quieta, type Pie } from '../../contenido/pelota.ts'
import { personajePorDefecto } from '../../contenido/personaje.ts'
import { articulo } from '../../contenido/tienda.ts'
import { repo } from '../../datos/index.ts'
import type { ConexionParque, MiembroParque, Personaje, PosicionParque } from '../../dominio/tipos.ts'
import { efecto, hablar } from '../../lib/audio.ts'
import { useConsulta } from '../../lib/useConsulta.ts'
import { DibujoPersonaje } from '../../ui/Personaje.tsx'
import { BotonNino, useNino, useVozAlApuntar } from '../../ui/nino.tsx'
import { MiniJuego } from '../alumno/MiniJuego.tsx'
import Dibujo from './Dibujo.tsx'
import Musica from './Musica.tsx'
import { Tienda } from './Tienda.tsx'

// Patio del recreo: un mundo compartido en zonas (contenido/parque.ts). En cada
// zona caminan los niños que están en ella con su personaje y se ven en tiempo
// real; se pasa de una zona a otra por los letreros de los bordes o con el mapa
// de arriba. Cada juego tiene su zona: al entrar se abre a pantalla completa y
// los demás lo ven parado junto al juego (con 🎨, 🎈, 🎵 o 🛍️ sobre la cabeza); al
// volver sigue ahí, con sus compañeros. En la zona de dibujo, lo que pinta cada
// uno aparece en un caballete para todos. Se conversa solo con pictogramas predefinidos que suenan al
// tocarlos: nada que leer ni escribir, y nada que moderar.

const REFRESCO_MS = 5000
const VELOCIDAD = 14 // % del mapa por segundo, a tamaño normal
const BURBUJA_MS = 3500
const PASO_TECLA = 6
const PICTOS_POR_PAGINA = 4
const SOBRE_TODO = 2000
// Ancho del niño a escala 1, en % del mapa.
const ANCHO_NINO = 6.2
// Más rápido que esto no se camina: es alguien que apareció o saltó de lugar, y no patea.
const PASO_MAXIMO = 60
// Tras un gol, cuánto se celebra antes de que la pelota vuelva al centro.
const GOL_MS = 1800

const imagen = (n: string) => `${import.meta.env.BASE_URL}parque/${n}.svg`
// Sobre la cabeza de quien está dentro de un juego: así se sabe qué hace.
const EMOJI_JUEGO: Record<string, string> = { dibujo: '🎨', globos: '🎈', musica: '🎵', tienda: '🛍️' }
const inicioAlAzar = (): Punto => ({ x: 30 + Math.random() * 36, y: 62 + Math.random() * 6 })

export default function Playground() {
  const { estudiante, silenciado, estado } = useNino()
  const { datos, recargar } = useConsulta(() => repo.datosParque(), [])
  const [zona, setZona] = useState<ZonaId>('plaza')
  // El juego abierto a pantalla completa; null mientras camina por el patio.
  const [abierto, setAbierto] = useState<JuegoPatio | null>(null)
  const [yo, setYo] = useState(inicioAlAzar)
  const [otros, setOtros] = useState<PosicionParque[]>([])
  const [dichos, setDichos] = useState<Record<string, string>>({})
  const [paginaPictos, setPaginaPictos] = useState(0)
  const [marca, setMarca] = useState<(Punto & { n: number }) | null>(null)
  const conexion = useRef<ConexionParque | null>(null)
  // Dónde parte al conectarse o reconectarse (mover ya avisa los cambios).
  const posicion = useRef(yo)
  // El lugar al que va caminando: al llegar entra al juego o pasa de zona.
  const destino = useRef<Lugar | null>(null)
  // Dónde pisa cada niño, cuadro a cuadro: con esto patean la pelota.
  const [pies] = useState(() => new Map<string, Punto>())
  // Los dibujos de la zona, por ficha (el propio es 'yo').
  const [lienzos, setLienzos] = useState<Record<string, string>>({})
  const miLienzo = useRef<string | null>(null)
  const [mirando, setMirando] = useState<{ nombre: string; imagen: string } | null>(null)
  const juegoActual = useRef(abierto)
  const [gol, setGol] = useState(0)

  const canal = datos?.canal ?? null
  const miembros = datos?.miembros
  const ficha = miembros?.find((m) => m.mia)?.ficha ?? null
  const reducido = estudiante.ajustes.reducirAnimaciones
  const z = ZONAS[zona]

  useEffect(() => hablar('¡Llegaste al recreo! Toca el pasto para caminar.'), [])
  // Con dependencias: con 20 niños moviéndose hay renders seguidos que, sin ellas,
  // reiniciarían el temporizador antes de que alcance a dispararse.
  useEffect(() => {
    const t = window.setInterval(recargar, REFRESCO_MS)
    return () => window.clearInterval(t)
  }, [recargar])

  const decirEnPantalla = (quien: string, picto: string) => {
    setDichos((d) => ({ ...d, [quien]: picto }))
    window.setTimeout(() => setDichos((d) => (d[quien] === picto ? Object.fromEntries(Object.entries(d).filter(([k]) => k !== quien)) : d)), BURBUJA_MS)
  }

  const anotarLienzo = (quien: string, img: string | null) =>
    setLienzos((l) => {
      if (!img) return Object.fromEntries(Object.entries(l).filter(([k]) => k !== quien))
      return { ...l, [quien]: img }
    })

  // Un canal por zona: cada uno ve solo a quienes están en su zona. Dentro de un
  // juego sigue conectado: los demás lo ven parado junto al juego. Sin canal (sin
  // conexión o aún cargando) el niño igual camina solo.
  useEffect(() => {
    if (!canal || !ficha) return
    const c = repo.conectarParque(`${canal}/${zona}`, ficha, posicion.current, {
      alMoverse: (lista) => setOtros(lista.filter((p) => p.ficha !== ficha)),
      alDecir: decirEnPantalla,
      alPintar: (quien, img) => {
        if (quien !== ficha) anotarLienzo(quien, img)
      },
    })
    conexion.current = c
    // Para comparar entre computadores: misma versión, misma zona, distinta ficha.
    console.info(`[patio] versión ${__VERSION_APP__} · zona ${zona} · ficha ${ficha}`)
    if (juegoActual.current) c.jugar(juegoActual.current)
    if (ZONAS[zona].lienzos && miLienzo.current) c.pintar(miLienzo.current)
    return () => {
      conexion.current = null
      c.cerrar()
    }
  }, [canal, ficha, zona])

  const cuantos = otros.length
  useEffect(() => {
    if (canal) console.info(`[patio] compañeros en la zona: ${cuantos}`)
  }, [canal, cuantos])

  useEffect(() => {
    juegoActual.current = abierto
    conexion.current?.jugar(abierto)
  }, [abierto])

  // Lo que pinta: a su caballete y, en la zona de dibujo, a los demás.
  const alDibujar = (img: string | null) => {
    miLienzo.current = img
    anotarLienzo('yo', img)
    if (z.lienzos) conexion.current?.pintar(img)
  }

  const caminarA = (punto: Punto) => {
    posicion.current = punto
    setYo(punto)
    conexion.current?.mover(punto.x, punto.y)
  }

  // Aparece en otro lugar sin caminar (otra zona, o de vuelta de un juego).
  const aparecerEn = (punto: Punto) => {
    destino.current = null
    setMarca(null)
    posicion.current = punto
    setYo(punto)
    conexion.current?.mover(punto.x, punto.y)
  }

  const irAZona = (nueva: ZonaId) => {
    if (nueva === zona) return
    hablar(ZONAS[nueva].voz)
    // Los de la zona anterior no se ven en la nueva: el canal nuevo avisa quiénes están.
    setOtros([])
    setLienzos((l): Record<string, string> => (l.yo ? { yo: l.yo } : {}))
    aparecerEn(llegadaA(nueva, zona))
    setZona(nueva)
  }

  const tocarPasto = (e: MouseEvent<HTMLButtonElement>) => {
    // Enter o espacio sobre el botón no traen un punto: se camina con las flechas.
    if (e.detail === 0) return
    const r = e.currentTarget.getBoundingClientRect()
    const punto = dentroDelMapa({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 })
    destino.current = null
    setMarca({ ...punto, n: (marca?.n ?? 0) + 1 })
    caminarA(punto)
  }

  // Quien usa teclado también puede caminar.
  const conFlechas = (e: KeyboardEvent<HTMLElement>) => {
    const pasos: Record<string, [number, number]> = {
      ArrowLeft: [-PASO_TECLA, 0],
      ArrowRight: [PASO_TECLA, 0],
      ArrowUp: [0, -PASO_TECLA],
      ArrowDown: [0, PASO_TECLA],
    }
    const paso = pasos[e.key]
    if (!paso) return
    e.preventDefault()
    destino.current = null
    caminarA(dentroDelMapa({ x: yo.x + paso[0], y: yo.y + paso[1] }))
  }

  const usar = (l: Lugar) => {
    destino.current = null
    if (l.lleva) return irAZona(l.lleva)
    if (l.abre) setAbierto(l.abre)
  }

  const tocarLugar = (l: Lugar) => {
    efecto('toque', silenciado)
    hablar(l.voz)
    // Si ya está ahí (o tiene las animaciones reducidas), entra de una vez.
    if (estaEn(l, yo)) return usar(l)
    destino.current = l
    setMarca(null)
    caminarA(puestoLibre(l, otros))
  }

  const alLlegar = () => {
    const l = destino.current
    if (l && estaEn(l, posicion.current)) usar(l)
  }

  const volverAlPatio = () => {
    const l = z.lugares.find((x) => x.abre === abierto)
    if (l) aparecerEn(puestoLibre(l, otros))
    setAbierto(null)
    hablar(DE_VUELTA_EN_EL_PATIO)
  }

  const alGol = () => {
    setGol((n) => n + 1)
    efecto('premio', silenciado)
    hablar(GOL)
  }

  const enviar = (p: PictoMensaje) => {
    hablar(p.voz)
    efecto('toque', silenciado)
    decirEnPantalla('yo', p.id)
    conexion.current?.decir(p.id)
    // Queda en la base para que la docente vea los últimos en su panel.
    void repo.enviarMensaje(p.id).catch(() => {})
  }

  const paginasPictos = Math.ceil(PICTOS_MENSAJE.length / PICTOS_POR_PAGINA)
  const pictos = PICTOS_MENSAJE.slice(paginaPictos * PICTOS_POR_PAGINA, (paginaPictos + 1) * PICTOS_POR_PAGINA)

  if (abierto === 'tienda') return <Tienda alCerrar={volverAlPatio} />
  if (abierto === 'dibujo') return <PantallaJuego alVolver={volverAlPatio}><Dibujo alCambiar={alDibujar} /></PantallaJuego>
  if (abierto === 'musica') return <PantallaJuego alVolver={volverAlPatio}><Musica /></PantallaJuego>
  if (abierto === 'globos') return <PantallaJuego alVolver={volverAlPatio}><MiniJuego saludo={SALUDO_RECREO_GLOBOS} /></PantallaJuego>

  // Un caballete por dibujo, solo de quienes están en la zona. El propio va con su
  // ficha real: así cae en el mismo caballete que ven los demás.
  const nombreDe = (f: string) => (f === 'yo' ? estudiante.nombre : (miembros?.find((m) => m.ficha === f)?.nombre ?? ''))
  // Quien está dibujando ocupa su caballete aunque la hoja siga en blanco.
  const dibujando = [
    ...new Set([...Object.keys(lienzos).filter((f) => f === 'yo' || otros.some((o) => o.ficha === f)), ...otros.filter((o) => o.juego === 'dibujo').map((o) => o.ficha)]),
  ]
  const fichaDe = (f: string) => (f === 'yo' ? (ficha ?? 'yo') : f)
  const lugarDe = caballetesDe(dibujando.map(fichaDe), z.lienzos?.length ?? 0)
  const colgados = new Map(dibujando.flatMap((f) => (lugarDe.has(fichaDe(f)) ? [[lugarDe.get(fichaDe(f))!, f] as const] : [])))

  const propio: MiembroParque = {
    ficha: 'yo',
    mia: true,
    nombre: estudiante.nombre,
    color: estudiante.color,
    personaje: estudiante.personaje,
  }

  return (
    <main className="h-full px-3 pb-3" aria-label={`Recreo ${estado.sala?.nombre ?? ''}, ${z.nombre}`}>
      {/* El mapa es 16:9 y usa el mayor tamaño que quepa, sin scroll. */}
      <div className="flex size-full items-center justify-center" style={{ containerType: 'size' }}>
        <div
          key={zona}
          className="animate-pantalla relative aspect-video overflow-hidden rounded-[1.5rem] border-3 border-nino-azul"
          onKeyDown={conFlechas}
          style={{ containerType: 'size', width: 'min(100cqw, calc(100cqh * 16 / 9))' }}
        >
          <img src={imagen(z.fondo)} alt="" className="absolute inset-0 size-full" />
          <button aria-label="Caminar por el patio. También puedes usar las flechas." onClick={tocarPasto} className="absolute inset-0 size-full cursor-pointer" />
          {marca && <span key={marca.n} aria-hidden="true" className="parque-destino absolute" style={{ left: `${marca.x}%`, top: `${marca.y}%` }} />}
          {z.decorado.map((d, i) => (
            <img
              key={i}
              src={imagen(d.img)}
              alt=""
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-[97%] ${d.voltear ? '-scale-x-100' : ''}`}
              style={{ left: `${d.x}%`, top: `${d.y}%`, width: `${d.ancho}%`, zIndex: capaDe(d) }}
            />
          ))}
          {z.lugares.map((l) => (
            <LugarPatio key={l.id} lugar={l} alTocar={() => tocarLugar(l)} />
          ))}
          {z.lienzos?.map((c, i) => {
            const quien = colgados.get(i)
            const dibujo = quien ? lienzos[quien] : undefined
            return (
              <Caballete
                key={i}
                caballete={c}
                dibujo={dibujo}
                nombre={quien ? nombreDe(quien) : undefined}
                alMirar={() => quien && dibujo && setMirando({ nombre: nombreDe(quien), imagen: dibujo })}
              />
            )
          })}
          {z.pelota && <Pelota zona={zona} inicio={z.pelota} pies={pies} reducido={reducido} alGol={alGol} />}
          {gol > 0 && (
            <span key={gol} aria-hidden="true" className="parque-gol pointer-events-none absolute inset-x-0 top-[30%] text-center text-[7cqw] font-bold text-white" style={{ zIndex: SOBRE_TODO + 2 }}>
              ¡GOL!
            </span>
          )}
          {miembros
            ?.filter((m) => !m.mia)
            .flatMap((m) => {
              const p = otros.find((o) => o.ficha === m.ficha)
              return p ? [<Monito key={m.ficha} zona={zona} miembro={m} destino={p} picto={dichos[m.ficha]} juego={p.juego} reducido={reducido} pies={pies} />] : []
            })}
          <Monito zona={zona} miembro={propio} destino={yo} picto={dichos.yo} reducido={reducido} alLlegar={alLlegar} pies={pies} />
          {/* Lo más cercano: tapa un poco el borde y hace ver el mapa más hondo. */}
          <img src={imagen('primer_plano')} alt="" className="pointer-events-none absolute bottom-0 left-0 w-[20%]" style={{ zIndex: SOBRE_TODO }} />
          <img src={imagen('primer_plano')} alt="" className="pointer-events-none absolute right-0 bottom-0 w-[20%] -scale-x-100" style={{ zIndex: SOBRE_TODO }} />
          <MapaZonas actual={zona} alElegir={irAZona} />
          {mirando && <VerDibujo {...mirando} alCerrar={() => setMirando(null)} />}
          <div className="absolute inset-x-0 bottom-2 flex items-center justify-center gap-2" style={{ zIndex: SOBRE_TODO + 1 }} role="group" aria-label="Saludar">
            {pictos.map((p) => (
              <BotonNino key={p.id} voz={p.voz} onClick={() => enviar(p)} className="grid h-16 w-24 place-content-center justify-items-center gap-0.5 text-[1.1em] leading-none">
                <span aria-hidden="true">{p.emoji}</span>
                <span aria-hidden="true" className="text-[0.42em] leading-none font-bold">{palabraPicto(p.voz)}</span>
              </BotonNino>
            ))}
            <BotonNino voz="Otros dibujos" onClick={() => setPaginaPictos((paginaPictos + 1) % paginasPictos)} className="centro-emoji size-16 bg-nino-lila text-[1em]">
              <span aria-hidden="true">🔄</span>
            </BotonNino>
          </div>
        </div>
      </div>
    </main>
  )
}

// Un juego abierto desde el patio, con el botón para volver arriba a la izquierda.
function PantallaJuego({ alVolver, children }: { alVolver: () => void; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 px-4 pt-2">
        <BotonNino voz={VOLVER_AL_PATIO} onClick={alVolver} className="grid h-16 w-32 place-items-center bg-nino-menta">
          <span aria-hidden="true" className="flex items-center gap-1 text-[1.4em] leading-none">
            ⬅️ <span>🌳</span>
          </span>
        </BotonNino>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )
}

// Mapa chico: una burbuja por zona; tocarla lleva directo a esa zona.
function MapaZonas({ actual, alElegir }: { actual: ZonaId; alElegir: (z: ZonaId) => void }) {
  return (
    <nav aria-label="Zonas del patio" className="absolute top-2 left-2 flex gap-1.5 rounded-full border-3 border-white/80 bg-white/55 p-1.5" style={{ zIndex: SOBRE_TODO + 1 }}>
      {LISTA_ZONAS.map((zona) => {
        const aqui = zona.id === actual
        return (
          <BotonNino
            key={zona.id}
            voz={aqui ? estasEnZona(zona.voz) : irAZona(zona.voz)}
            aria-current={aqui ? 'location' : undefined}
            onClick={() => alElegir(zona.id)}
            className={`grid size-16 place-items-center rounded-full p-0 ${aqui ? 'ring-4 ring-[#ffc93c]' : 'opacity-80'}`}
            style={{ background: zona.color }}
          >
            <img src={imagen(`iconos/${zona.icono}`)} alt="" className="size-[62%]" />
          </BotonNino>
        )
      })}
    </nav>
  )
}

// Un caballete de la zona de dibujo: vacío, o con el dibujo de alguien que está
// en la zona. Tocar el dibujo lo muestra en grande.
function Caballete({
  caballete,
  dibujo,
  nombre,
  alMirar,
}: {
  caballete: { x: number; y: number; ancho: number; img: string }
  dibujo?: string
  nombre?: string
  alMirar: () => void
}) {
  const voz = useVozAlApuntar(nombre ? dibujoDe(nombre) : '')
  const hoja = { left: `${HOJA_CABALLETE.left}%`, top: `${HOJA_CABALLETE.top}%`, width: `${HOJA_CABALLETE.width}%`, height: `${HOJA_CABALLETE.height}%` }
  return (
    <div
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-[97%]"
      style={{ left: `${caballete.x}%`, top: `${caballete.y}%`, width: `${caballete.ancho}%`, zIndex: capaDe(caballete) }}
    >
      <img src={imagen(caballete.img)} alt="" className="block w-full" />
      {nombre && (
        <>
          {dibujo ? (
            <button {...voz} aria-label={dibujoDe(nombre)} onClick={alMirar} className="pointer-events-auto absolute cursor-zoom-in overflow-hidden bg-white" style={hoja}>
              <img src={dibujo} alt="" className="size-full object-contain" />
            </button>
          ) : (
            // Ya la ocupó y todavía no pinta: un pincel esperando.
            <span aria-hidden="true" className="absolute grid place-items-center bg-white text-[1.6cqw]" style={hoja}>
              🖌️
            </span>
          )}
          <span className="absolute top-[99%] left-1/2 -translate-x-1/2 rounded-full bg-white/90 px-[0.4cqw] text-[1.05cqw] leading-tight font-bold whitespace-nowrap">
            {nombre}
          </span>
        </>
      )}
    </div>
  )
}

// El dibujo de un compañero en grande, sobre el patio.
function VerDibujo({ nombre, imagen: dibujo, alCerrar }: { nombre: string; imagen: string; alCerrar: () => void }) {
  useEffect(() => hablar(dibujoDe(nombre)), [nombre])
  return (
    <div className="absolute inset-0 grid place-items-center bg-nino-tinta/35" style={{ zIndex: SOBRE_TODO + 2 }}>
      <figure className="animate-pop relative grid w-[min(60%,100cqh)] gap-[1cqw] rounded-[1.5rem] border-3 border-nino-azul bg-white p-[1.5cqw]">
        <img src={dibujo} alt={dibujoDe(nombre)} className="max-h-[70cqh] w-full rounded-xl border-2 border-nino-borde object-contain" />
        <figcaption className="text-center text-[1.8cqw] font-bold">{nombre}</figcaption>
        <BotonNino voz={CERRAR_DIBUJO} onClick={alCerrar} className="absolute -top-4 -right-4 grid size-16 place-items-center bg-[#f6d1d1]">
          <span aria-hidden="true" className="text-[1.3em]">✖️</span>
        </BotonNino>
      </figure>
    </div>
  )
}

// La palabra del pictograma, en mayúscula y sin signos: «¡Te quiero!» → «TE QUIERO».
function palabraPicto(voz: string) {
  return voz.replace(/[¡!¿?,]/g, '').toUpperCase()
}

function LugarPatio({ lugar, alTocar }: { lugar: Lugar; alTocar: () => void }) {
  const voz = useVozAlApuntar(lugar.voz)
  return (
    <>
      <img
        src={imagen(lugar.img)}
        alt=""
        className={`pointer-events-none absolute -translate-x-1/2 -translate-y-[97%] ${lugar.voltear ? '-scale-x-100' : ''}`}
        style={{ left: `${lugar.x}%`, top: `${lugar.y}%`, width: `${lugar.ancho}%`, zIndex: capaDe(lugar) }}
      />
      {/* El ícono flota sobre el lugar y es lo que se toca: al menos 64 px (RNF-02). */}
      <button
        {...voz}
        aria-label={lugar.voz}
        onClick={alTocar}
        className={`parque-icono absolute grid size-[max(64px,5.4cqw)] -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center ${lugar.lleva ? 'parque-icono-puerta' : ''}`}
        style={{ left: `${lugar.marca.x}%`, top: `${lugar.marca.y}%`, zIndex: SOBRE_TODO - 1 }}
      >
        <span className="grid size-[78%] place-items-center rounded-full border-[3px] border-white shadow-[0_3px_0_rgba(60,50,80,0.35)]" style={{ background: lugar.color }}>
          <img src={imagen(`iconos/${lugar.icono}`)} alt="" className="size-[72%]" />
        </span>
      </button>
    </>
  )
}

const ubicar = (p: Punto) => `translate(calc(${p.x}cqw - 50%), calc(${p.y}cqh - 100%)) scale(${escalaEn(p.y)})`

const pintar = (el: HTMLElement, p: Punto) => {
  el.style.transform = ubicar(p)
  el.style.zIndex = String(profundidad(p))
}

// Con vestido, cola, vehículo o silla no hay dos piernas que mover: se balancea entero.
const tienePiernas = (p: Personaje) =>
  !p.puestos.vehiculo && !p.apoyos.includes('silla_ruedas') && !['vestido_princesa', 'vestido_estrellas', 'cola_sirena'].includes(articulo(p.puestos.traje)?.id ?? '')

function Monito({
  zona,
  miembro,
  destino,
  picto,
  juego,
  reducido,
  alLlegar,
  pies,
}: {
  zona: ZonaId
  miembro: MiembroParque
  destino: Punto
  picto?: string
  juego?: string | null
  reducido: boolean
  alLlegar?: () => void
  pies: Map<string, Punto>
}) {
  const nodo = useRef<HTMLDivElement>(null)
  const actual = useRef(destino)
  // La posición la lleva cuadro a cuadro el efecto de abajo, sin pasar por React.
  const [inicial] = useState(() => ({ transform: ubicar(destino), zIndex: profundidad(destino) }))
  const [caminando, setCaminando] = useState(false)
  const [mirada, setMirada] = useState(1)
  const voz = useVozAlApuntar(miembro.nombre)
  const avisar = useRef(alLlegar)
  useEffect(() => {
    avisar.current = alLlegar
  })

  const { ficha } = miembro
  useEffect(() => {
    pies.set(ficha, actual.current)
    return () => {
      pies.delete(ficha)
    }
  }, [pies, ficha])

  const { x, y } = destino
  useEffect(() => {
    const el = nodo.current
    if (!el) return
    const objetivo = { x, y }
    if (reducido) {
      actual.current = objetivo
      pintar(el, objetivo)
      pies.set(ficha, objetivo)
      avisar.current?.()
      return
    }
    const ruta = rutaEntre(actual.current, objetivo, zona)
    if (ruta.length === 0) return
    let i = 0
    let antes = performance.now()
    let cuadro = 0
    setCaminando(true)
    const avanzar = (ahora: number) => {
      let queda = VELOCIDAD * escalaEn(actual.current.y) * Math.min(0.05, (ahora - antes) / 1000)
      antes = ahora
      while (queda > 0 && i < ruta.length) {
        const meta = ruta[i]
        const dx = meta.x - actual.current.x
        const dy = meta.y - actual.current.y
        // Un % de alto mide menos que uno de ancho: 9/16 mantiene pareja la velocidad.
        const d = Math.hypot(dx, (dy * 9) / 16)
        if (Math.abs(dx) > 0.05) setMirada(Math.sign(dx))
        if (d <= queda) {
          actual.current = meta
          i++
          queda -= d
        } else {
          actual.current = { x: actual.current.x + (dx / d) * queda, y: actual.current.y + (dy / d) * queda }
          queda = 0
        }
      }
      pintar(el, actual.current)
      pies.set(ficha, actual.current)
      if (i < ruta.length) {
        cuadro = requestAnimationFrame(avanzar)
      } else {
        setCaminando(false)
        avisar.current?.()
      }
    }
    cuadro = requestAnimationFrame(avanzar)
    return () => {
      cancelAnimationFrame(cuadro)
      setCaminando(false)
    }
  }, [x, y, reducido, pies, ficha, zona])

  const personaje = miembro.personaje ?? personajePorDefecto(miembro.nombre)
  const dicho = picto ? pictoMensaje(picto) : undefined
  const conPiernas = caminando && tienePiernas(personaje)

  return (
    <div ref={nodo} className="group pointer-events-none absolute top-0 left-0 origin-bottom" style={{ ...inicial, width: `${ANCHO_NINO}cqw` }}>
      {dicho && (
        <span aria-label={`${miembro.nombre} dice: ${dicho.voz}`} role="status" className="animate-pop absolute bottom-[88%] left-1/2 grid size-[52%] -translate-x-1/2 place-items-center rounded-full border-3 border-nino-azul bg-white text-[2cqw]">
          <span aria-hidden="true">{dicho.emoji}</span>
        </span>
      )}
      {miembro.mia && !dicho && <span aria-hidden="true" className="parque-yo absolute bottom-[92%] left-1/2" />}
      {!dicho && juego && EMOJI_JUEGO[juego] && (
        <span
          aria-label={`${miembro.nombre} está jugando`}
          role="img"
          className="absolute bottom-[90%] left-1/2 grid size-[42%] -translate-x-1/2 place-items-center rounded-full border-2 border-nino-azul bg-white/90 text-[1.6cqw]"
        >
          <span aria-hidden="true">{EMOJI_JUEGO[juego]}</span>
        </span>
      )}
      <span aria-hidden="true" className="monito-sombra absolute bottom-[2%] left-1/2 h-[10%] w-[58%] -translate-x-1/2 rounded-[50%]" />
      {/* Tocar a un compañero dice su nombre; el propio no tapa el pasto. */}
      <div
        {...(miembro.mia ? {} : voz)}
        onClick={miembro.mia ? undefined : () => hablar(miembro.nombre)}
        className={`relative ${miembro.mia ? '' : 'pointer-events-auto'} ${caminando ? (conPiernas ? 'monito-camina' : 'monito-desliza') : ''}`}
      >
        <div style={{ transform: `scaleX(${mirada})` }}>
          {conPiernas ? (
            <div className="relative">
              <DibujoPersonaje personaje={personaje} color={miembro.color} className="monito-parte-arriba relative" />
              <DibujoPersonaje personaje={personaje} color={miembro.color} className="monito-pierna-izq absolute inset-0" />
              <DibujoPersonaje personaje={personaje} color={miembro.color} className="monito-pierna-der absolute inset-0" />
            </div>
          ) : (
            <DibujoPersonaje personaje={personaje} color={miembro.color} />
          )}
        </div>
      </div>
      <span
        className={`absolute top-[97%] left-1/2 -translate-x-1/2 rounded-full px-[0.5cqw] text-[1.25cqw] leading-tight font-bold whitespace-nowrap ${miembro.mia ? 'bg-nino-amarillo' : 'bg-white/90 opacity-0 group-hover:opacity-100'}`}
        style={{ transition: 'opacity 0.15s' }}
      >
        {miembro.nombre}
      </span>
    </div>
  )
}

// La pelota: la física está en pelota.ts; aquí se le pasa dónde pisa cada niño y
// a qué velocidad va, y se dibuja cuadro a cuadro sin pasar por React. Cada
// pantalla la mueve por su cuenta con los niños que ve.
function Pelota({ zona, inicio, pies, reducido, alGol }: { zona: ZonaId; inicio: Punto; pies: Map<string, Punto>; reducido: boolean; alGol: () => void }) {
  const avisarGol = useRef(alGol)
  useEffect(() => {
    avisarGol.current = alGol
  })
  const nodo = useRef<HTMLDivElement>(null)
  const bola = useRef<HTMLDivElement>(null)
  const sombra = useRef<HTMLSpanElement>(null)
  const [inicial] = useState(() => ({ transform: ubicar(inicio), zIndex: capaDe(inicio) + 1 }))

  useEffect(() => {
    let pelota = pelotaEn(inicio)
    // Tras un gol, la pelota vuelve al centro un rato después.
    let celebrando = false
    let volver = 0
    const antes = new Map<string, Punto>()
    let previo = performance.now()
    let cuadro = 0
    const paso = (ahora: number) => {
      const dt = Math.min(0.05, Math.max(0, (ahora - previo) / 1000))
      previo = ahora
      const lista: Pie[] = []
      for (const [ficha, p] of pies) {
        const a = antes.get(ficha) ?? p
        antes.set(ficha, p)
        let vx = dt > 0 ? (p.x - a.x) / dt : 0
        let vy = dt > 0 ? ((p.y - a.y) * ASPECTO) / dt : 0
        // Con animaciones reducidas solo se corre del camino, sin salir rodando.
        if (reducido || Math.hypot(vx, vy) > PASO_MAXIMO) vx = vy = 0
        lista.push({ x: p.x, y: p.y, vx, vy })
      }
      const antesDelPaso = pelota
      pelota = moverPelota(pelota, lista, dt, zona)
      if (reducido) pelota = { ...pelota, vx: 0, vy: 0, alto: 0, vAlto: 0 }
      if (!celebrando && arcoCon(ZONAS[zona], pelota) >= 0) {
        celebrando = true
        avisarGol.current()
        volver = window.setTimeout(() => {
          pelota = pelotaEn(inicio)
          celebrando = false
        }, GOL_MS)
      }
      const el = nodo.current
      if (el && !(quieta(pelota) && quieta(antesDelPaso) && pelota.x === antesDelPaso.x && pelota.y === antesDelPaso.y)) {
        const escala = escalaEn(pelota.y)
        el.style.transform = ubicar(pelota)
        el.style.zIndex = String(capaDe(pelota) + 1)
        // Sube sin mover la sombra, que se achica mientras más alto va.
        if (bola.current) bola.current.style.transform = `translateY(${-pelota.alto / escala}cqw) rotate(${pelota.giro}deg)`
        if (sombra.current) sombra.current.style.transform = `scale(${1 / (1 + pelota.alto * 0.5)})`
      }
      cuadro = requestAnimationFrame(paso)
    }
    cuadro = requestAnimationFrame(paso)
    return () => {
      cancelAnimationFrame(cuadro)
      window.clearTimeout(volver)
    }
  }, [zona, inicio, pies, reducido])

  return (
    <div ref={nodo} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 origin-bottom" style={{ ...inicial, width: `${RADIO_PELOTA * 2}cqw` }}>
      <span ref={sombra} className="monito-sombra absolute -bottom-[12%] left-1/2 h-[28%] w-[95%] -translate-x-1/2 rounded-[50%]" />
      <div ref={bola}>
        <svg viewBox="0 0 100 100" className="block">
          <circle cx="50" cy="50" r="44" fill="#fff" stroke="#4a3f55" strokeWidth="6" />
          <path d="M50 30 L69 44 L62 66 L38 66 L31 44Z" fill="#4a3f55" />
          <path d="M50 30 L50 8 M69 44 L90 37 M62 66 L75 85 M38 66 L25 85 M31 44 L10 37" stroke="#4a3f55" strokeWidth="5" />
        </svg>
      </div>
    </div>
  )
}
