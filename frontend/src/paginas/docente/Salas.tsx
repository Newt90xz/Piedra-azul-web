import { Fragment, createContext, use, useEffect, useState, type DragEvent, type FormEvent, type ReactNode } from 'react'
import { useSesion } from '../../app/Sesion.tsx'
import { palabrasDelTema } from '../../contenido/banco.ts'
import {
  AREAS,
  CONTENIDOS,
  ETAPAS,
  bloqueContenido,
  bloquesDePlan,
  contenido,
  etiquetaPaso,
  ordenSugerido,
  planDeBloques,
  planDeSala,
  usaTema,
  type Area,
  type BloquePlan,
  type Contenido,
} from '../../contenido/contenidos.ts'
import { JUEGOS_CONFIGURABLES, juegoConfigurable } from '../../contenido/plantillas.ts'
import { TEMAS, TEMAS_FILTRO, type Tema } from '../../contenido/temas.ts'
import { EXIGENCIAS, META, masDificil, masFacil } from '../../contenido/exigencia.ts'
import { pictoMensaje } from '../../contenido/mensajes.ts'
import { repo } from '../../datos/index.ts'
import type { Conectado, Emocion, Estudiante, Exigencia, MiembroSala, ProgresoSala, ResultadoActividad, Sala, TipoSala } from '../../dominio/tipos.ts'
import { EMOCIONES, inicioDia, minutos } from '../../lib/avance.ts'
import { avanceEn, enLinea } from '../../lib/clase.ts'
import { capitalizar } from '../../lib/texto.ts'
import { useConsulta } from '../../lib/useConsulta.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { IconoParque } from '../../ui/Dibujos.tsx'
import { Icono } from '../../ui/Icono.tsx'
import { Antetitulo, AvisoError, Boton, Desplegable, claseEntrada, claseItemMenu, claseTarjeta, useDialogo } from '../../ui/aula.tsx'
import { ConfigurarActividad } from './ConfigurarActividad.tsx'

const REFRESCO_MS = 5000
const TIPOS: Record<TipoSala, { nombre: string; icono: string; color: string }> = {
  trabajo: { nombre: 'Actividades', icono: '📚', color: 'text-menta-oscuro' },
  recreo: { nombre: 'Recreo', icono: '🌳', color: 'text-[#7a5b00]' },
}
// Tamaño de cada tarjeta dentro de una ruta. Con ancho, la ruta va en fila y la
// sala de actividades ocupa el doble que el recreo; si no, se apilan a lo ancho.
const CLASE_EN_RUTA: Record<TipoSala, string> = {
  trabajo: 'w-full @min-[52rem]:w-auto @min-[52rem]:min-w-0 @min-[52rem]:flex-[2_1_0%]',
  recreo: 'w-full @min-[52rem]:w-auto @min-[52rem]:min-w-0 @min-[52rem]:max-w-sm @min-[52rem]:flex-[1_1_0%]',
}
// Rótulo pequeño en mayúsculas sobre cada bloque de una tarjeta.
const claseRotulo = 'text-[11px] font-bold tracking-[0.12em] text-tinta-suave uppercase'
// Contadores del encabezado.
const claseDato = 'flex min-h-10 items-center gap-2 rounded-full border border-borde bg-white px-3.5 text-sm text-tinta-suave'
// Destino «Sin sala»: soltar ahí saca al niño de su sala (en su tablet ve la espera con globos).
const ESPERA = ''
// Si el servidor nunca confirma un movimiento, el aviso «Conectándolo…» se quita igual.
const OLVIDAR_PENDIENTE_MS = 20_000

interface Datos {
  salas: Sala[]
  miembros: MiembroSala[]
  estudiantes: Estudiante[]
  resultadosHoy: ResultadoActividad[]
  emocionDe: Map<string, Emocion>
  conectados: Map<string, Conectado>
  progresoDe: Map<string, ProgresoSala>
}

type Ejecutar = (accion: () => Promise<unknown>) => Promise<void>

// Salas de una ruta en orden: cada una seguida de la sala a la que pasan al terminar.
// Un recreo al que llegan varias rutas se muestra entero solo en la primera.
function armarRutas(salas: Sala[]) {
  const porId = new Map(salas.map((s) => [s.id, s]))
  const destinos = new Set(salas.map((s) => s.siguienteSala))
  const vistas = new Set<string>()
  const rutas: { salas: Sala[]; compartida?: Sala }[] = []
  const inicios = [...salas.filter((s) => s.tipo === 'trabajo' && !destinos.has(s.id)), ...salas.filter((s) => s.tipo === 'trabajo')]
  for (const inicio of inicios) {
    if (vistas.has(inicio.id)) continue
    const ruta: Sala[] = []
    let actual: Sala | undefined = inicio
    while (actual && !vistas.has(actual.id)) {
      vistas.add(actual.id)
      ruta.push(actual)
      actual = actual.siguienteSala ? porId.get(actual.siguienteSala) : undefined
    }
    rutas.push({ salas: ruta, compartida: actual })
  }
  return { rutas, sueltas: salas.filter((s) => !vistas.has(s.id)) }
}

// ¿Conectar `origen` con `destino` cerraría un círculo?
function hariaCirculo(salas: Sala[], origen: string, destino: string) {
  for (let id: string | undefined = destino, n = 0; id && n <= salas.length; n++) {
    if (id === origen) return true
    id = salas.find((s) => s.id === id)?.siguienteSala
  }
  return false
}

// Mover niños entre salas: se arrastra su ficha a la caja de una sala (o a «Sin
// sala»). En pantallas táctiles, donde arrastrar no siempre funciona, se toca la
// ficha y luego la caja de destino. El niño aparece al instante en su destino
// con «Conectándolo…» hasta que el servidor lo confirma; si falla, vuelve.
interface ValorMover {
  elegido: Estudiante | null
  elegir: (e: Estudiante | null) => void
  // Sala donde se ve al niño (la pedida, si el movimiento aún no se confirma).
  salaDe: (estudianteId: string) => string
  // Destino de un movimiento sin confirmar, o undefined.
  pendiente: (estudianteId: string) => string | undefined
  mover: (estudianteId: string, destino: string) => void
}

const MoverContexto = createContext<ValorMover | null>(null)

function useMover() {
  const v = use(MoverContexto)
  if (!v) throw new Error('useMover debe usarse dentro de <Salas>')
  return v
}

export default function Salas() {
  const { cursoId } = useSesion()
  const [accionError, setAccionError] = useState<string | null>(null)
  const [elegido, setElegido] = useState<Estudiante | null>(null)
  // Movimientos pedidos: estudianteId → sala de destino.
  const [pedidos, setPedidos] = useState<Record<string, string>>({})
  // Sala a la que se le está creando un recreo: se ve su esqueleto hasta que llega.
  const [creandoRecreo, setCreandoRecreo] = useState<string | null>(null)
  const [ayuda, setAyuda] = useState(false)
  // Dónde se abrió el formulario de sala nueva: con el botón de arriba o el del final.
  const [nuevaSala, setNuevaSala] = useState<'arriba' | 'abajo' | null>(null)
  const { datos, error, recargar } = useConsulta(async (): Promise<Datos> => {
    // Vista en vivo: se repite cada pocos segundos, así que solo trae lo de hoy
    // y la última emoción de cada niño (no el historial completo).
    const [salas, miembros, estudiantes, resultadosHoy, emociones, conectados, progreso] = await Promise.all([
      repo.listarSalas(cursoId),
      repo.listarMiembros(cursoId),
      repo.listarEstudiantes(cursoId),
      // Solo se cuentan partidas y minutos: no hacen falta sus rondas.
      repo.listarResultados({ cursoId, desde: inicioDia(), sinRondas: true }),
      repo.ultimasEmociones(cursoId),
      repo.listarConectados(cursoId),
      repo.listarProgreso(cursoId),
    ])
    return {
      salas,
      miembros,
      estudiantes: estudiantes.filter((e) => e.activo),
      resultadosHoy,
      emocionDe: new Map(emociones.map((e) => [e.estudianteId, e.emocion])),
      conectados: new Map(conectados.map((c) => [c.estudianteId, c])),
      progresoDe: new Map(progreso.map((p) => [p.estudianteId, p])),
    }
  }, [cursoId])

  // Los alumnos entran, avanzan y salen solos: se refresca para que la docente lo vea.
  // Con la pestaña oculta no se consulta; al volver a ella se refresca de inmediato.
  useEffect(() => {
    const t = window.setInterval(() => !document.hidden && recargar(), REFRESCO_MS)
    const alVolver = () => !document.hidden && recargar()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [recargar])

  // Escape suelta al niño elegido sin moverlo.
  useEffect(() => {
    if (!elegido) return
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && setElegido(null)
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [elegido])

  const ejecutar: Ejecutar = async (accion) => {
    setAccionError(null)
    try {
      await accion()
    } catch (e) {
      setAccionError(e instanceof Error ? e.message : 'No se pudo completar la acción.')
    }
    recargar()
  }

  const salaServidor = (id: string) => datos?.miembros.find((m) => m.estudianteId === id)?.salaId ?? ESPERA
  // Un pedido deja de estar pendiente en cuanto los datos del servidor lo muestran hecho.
  const pendiente = (id: string) => (id in pedidos && salaServidor(id) !== pedidos[id] ? pedidos[id] : undefined)
  const salaDe = (id: string) => pendiente(id) ?? salaServidor(id)

  const quitarPedido = (id: string, destino: string) =>
    setPedidos((p) => {
      if (p[id] !== destino) return p
      const resto = { ...p }
      delete resto[id]
      return resto
    })

  const mover = (estudianteId: string, destino: string) => {
    setElegido(null)
    if (salaDe(estudianteId) === destino) return
    setAccionError(null)
    setPedidos((p) => ({ ...p, [estudianteId]: destino }))
    const accion = destino === ESPERA ? repo.desconectarEstudiante(estudianteId) : repo.conectarEstudiante(destino, estudianteId)
    accion.then(
      () => {
        recargar()
        window.setTimeout(() => quitarPedido(estudianteId, destino), OLVIDAR_PENDIENTE_MS)
      },
      (e: unknown) => {
        quitarPedido(estudianteId, destino)
        setAccionError(e instanceof Error ? e.message : 'No se pudo mover al niño.')
        recargar()
      },
    )
  }

  const enDestino = (destino: string) => datos?.estudiantes.filter((e) => salaDe(e.id) === destino) ?? []
  const sinSala = enDestino(ESPERA)
  const enSalas = (datos?.estudiantes.length ?? 0) - sinSala.length
  const { rutas, sueltas } = armarRutas(datos?.salas ?? [])
  const anuncio = useAnuncioCambios(datos)

  // Ya llegó el recreo conectado: el esqueleto deja su lugar a la tarjeta real.
  if (creandoRecreo && datos?.salas.find((s) => s.id === creandoRecreo)?.siguienteSala) setCreandoRecreo(null)

  const crearRecreo = async (sala: Sala) => {
    setCreandoRecreo(sala.id)
    let listo = false
    await ejecutar(async () => {
      const nombres = new Set(datos?.salas.map((s) => s.nombre))
      // Un recreo nuevo empieza con el parque (caminar con su personaje): se llama así.
      let nombre = 'Parque'
      for (let n = 2; nombres.has(nombre); n++) nombre = `Parque ${n}`
      const recreo = await repo.crearSala(sala.cursoId, nombre, 'recreo')
      await repo.conectarSalas(sala.id, recreo.id)
      listo = true
    })
    if (!listo) setCreandoRecreo(null)
  }

  const tarjeta = (s: Sala, className = CLASE_EN_RUTA[s.tipo]) =>
    datos &&
    (s.tipo === 'recreo' ? (
      <TarjetaRecreo key={s.id} sala={s} dentro={enDestino(s.id)} datos={datos} ejecutar={ejecutar} className={className} />
    ) : (
      <TarjetaSala key={s.id} sala={s} dentro={enDestino(s.id)} datos={datos} ejecutar={ejecutar} className={className} />
    ))
  const conector = (desde: Sala) =>
    datos && <Conector desde={desde} datos={datos} ejecutar={ejecutar} creandoRecreo={creandoRecreo === desde.id} alCrearRecreo={() => void crearRecreo(desde)} />
  const conDispositivo = datos ? [...datos.conectados.values()].filter(enLinea).length : 0
  const necesitanApoyo = datos ? avisosDe(datos).length : 0
  const formSala = (donde: 'arriba' | 'abajo') =>
    nuevaSala === donde && (
      <CrearSala
        cursoId={cursoId}
        alCrear={async (nombre, tipo) => {
          await ejecutar(() => repo.crearSala(cursoId, nombre, tipo))
          setNuevaSala(null)
        }}
        alCerrar={() => setNuevaSala(null)}
      />
    )

  return (
    <MoverContexto value={{ elegido, elegir: setElegido, salaDe, pendiente, mover }}>
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-[1_1_26rem]">
          <Antetitulo>Trabajo en aula</Antetitulo>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-tinta">Salas</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-tinta-suave">
            Cada fila es una ruta: al terminar su plan, los niños pasan solos a la sala siguiente.
            <button
              type="button"
              aria-expanded={ayuda}
              aria-controls="ayuda-salas"
              onClick={() => setAyuda((x) => !x)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 text-sm font-bold text-menta-oscuro underline hover:bg-menta-fondo"
            >
              <Icono nombre="ayuda" className="size-4" /> ¿Cómo funciona?
            </button>
          </p>
        </div>
        {datos && (
          <ul aria-label="Resumen de la clase" className="flex flex-wrap gap-2">
            <li className={claseDato}>
              <span className={`size-2.5 rounded-full ${conDispositivo ? 'bg-menta' : 'bg-borde'}`} aria-hidden="true" />
              <b className="text-base text-tinta">{conDispositivo}</b> con dispositivo
            </li>
            <li className={claseDato}>
              <b className="text-base text-tinta">{enSalas}</b> en salas
            </li>
            <li className={claseDato}>
              <b className="text-base text-tinta">{sinSala.length}</b> sin sala
            </li>
            {necesitanApoyo > 0 && (
              <li className={`${claseDato} border-[#f0b97a] bg-[#fdf1e4] text-[#9a4d00]`}>
                <b className="text-base">{necesitanApoyo}</b> {necesitanApoyo === 1 ? 'necesita' : 'necesitan'} apoyo
              </li>
            )}
          </ul>
        )}
        <Boton onClick={() => setNuevaSala('arriba')}>
          <Icono nombre="mas" /> Nueva sala
        </Boton>
      </div>
      {ayuda && <AyudaSalas alCerrar={() => setAyuda(false)} />}
      {formSala('arriba')}
      {accionError && (
        <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {accionError.includes('duplicate') ? 'Ya existe una sala con ese nombre.' : accionError}
        </p>
      )}
      {/* Lo que cambió con el último refresco, para lectores de pantalla. */}
      <p role="status" aria-live="polite" className="sr-only">
        {anuncio}
      </p>
      {error && !datos && <AvisoError alReintentar={recargar} />}
      {error && datos && (
        <p role="status" className="mb-4 rounded-xl bg-[#fdf1e4] px-4 py-3 text-sm font-semibold text-[#9a4d00]">
          No se pudo actualizar: se muestran los últimos datos. Se reintenta solo.
        </p>
      )}

      {datos && (
        <>
          {/* Los dos avisos lado a lado: una sola franja en vez de dos. */}
          <div className="mb-5 grid gap-4 empty:hidden lg:grid-cols-[repeat(auto-fit,minmax(min(100%,26rem),1fr))]">
            <Avisos datos={datos} ejecutar={ejecutar} />
            <VanMuyBien datos={datos} ejecutar={ejecutar} />
          </div>
          {/* Rutas a todo el ancho y, en pantallas anchas, «Sin sala» como columna fija a la derecha. */}
          <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
            <SinSala ninos={sinSala} datos={datos} />
            <div className="grid min-w-0 flex-1 gap-6 xl:order-1">
              {rutas.map((r) => {
                const ultima = r.salas[r.salas.length - 1]
                return (
                  // Con poco ancho la ruta se apila (sala, flecha hacia abajo, recreo).
                  <section key={r.salas[0].id} aria-label={`Ruta de ${r.salas[0].nombre}`} className="@container relative has-[[role=menu]]:z-30">
                    <div className="flex flex-col gap-3 @min-[52rem]:flex-row @min-[52rem]:items-stretch">
                      {r.salas.map((s, i) => (
                        <Fragment key={s.id}>
                          {i > 0 && conector(r.salas[i - 1])}
                          {tarjeta(s)}
                        </Fragment>
                      ))}
                      {creandoRecreo === ultima.id ? (
                        <>
                          <Conector />
                          <EsqueletoRecreo />
                        </>
                      ) : r.compartida ? (
                        <>
                          {conector(ultima)}
                          <p className={`${CLASE_EN_RUTA.recreo} self-center rounded-2xl border-2 border-dashed border-borde px-4 py-3 text-sm font-semibold text-tinta`}>
                            <span aria-hidden="true">{TIPOS[r.compartida.tipo].icono}</span> {r.compartida.nombre}
                            <span className="block text-xs font-normal text-tinta-suave">Compartida con otra ruta</span>
                          </p>
                        </>
                      ) : (
                        ultima.tipo === 'trabajo' &&
                        !ultima.siguienteSala && <FinRuta sala={ultima} datos={datos} ejecutar={ejecutar} alCrearRecreo={() => void crearRecreo(ultima)} />
                      )}
                    </div>
                  </section>
                )
              })}
              {sueltas.length > 0 && (
                <section aria-labelledby="titulo-sueltas" className="relative grid gap-3 has-[[role=menu]]:z-30">
                  <h2 id="titulo-sueltas" className="text-sm font-bold text-tinta-suave">Recreos sin conectar</h2>
                  <div className="flex flex-wrap items-start gap-4">{sueltas.map((s) => tarjeta(s, 'w-80'))}</div>
                </section>
              )}
              {formSala('abajo') || (
                <button
                  type="button"
                  onClick={() => setNuevaSala('abajo')}
                  className="flex min-h-14 items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-borde text-sm font-bold text-tinta-suave hover:border-menta hover:text-menta-oscuro"
                >
                  <Icono nombre="mas" className="size-4" /> Nueva sala (empieza una ruta nueva)
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </MoverContexto>
  )
}

// Los niños entran, avanzan y salen solos y la vista se refresca sin aviso:
// esto dice en una frase quién cambió de sala o necesita apoyo desde el último
// refresco, para quien usa lector de pantalla.
function useAnuncioCambios(datos: Datos | undefined) {
  const [anuncio, setAnuncio] = useState('')
  // Los datos ya comparados: al llegar otros se compara durante el render, sin efecto.
  const [vistos, setVistos] = useState(datos)
  if (datos !== vistos) {
    setVistos(datos)
    const frase = datos && vistos ? cambiosEntre(vistos, datos) : ''
    if (frase) setAnuncio(frase)
  }
  return anuncio
}

function cambiosEntre(antes: Datos, datos: Datos) {
  const salaEn = (d: Datos, id: string) => d.miembros.find((m) => m.estudianteId === id)?.salaId ?? ESPERA
  const ayuda = (d: Datos, id: string) => Boolean(d.progresoDe.get(id)?.necesitaAyuda)
  const frases: string[] = []
  for (const e of datos.estudiantes) {
    const [desde, hacia] = [salaEn(antes, e.id), salaEn(datos, e.id)]
    if (desde !== hacia) frases.push(hacia === ESPERA ? `${e.nombre} quedó sin sala` : `${e.nombre} pasó a ${datos.salas.find((s) => s.id === hacia)?.nombre ?? 'otra sala'}`)
    if (ayuda(datos, e.id) && !ayuda(antes, e.id)) frases.push(`${e.nombre} necesita apoyo`)
  }
  if (frases.length === 0) return ''
  return frases.length > 4 ? `${frases.slice(0, 3).join('. ')}. Y ${frases.length - 3} cambios más.` : `${frases.join('. ')}.`
}

// La tarjeta del recreo mientras se crea: mismo tamaño, para que nada salte al llegar.
function EsqueletoRecreo() {
  return (
    <div role="status" aria-label="Creando el recreo" className={`${claseTarjeta} ${CLASE_EN_RUTA.recreo} grid animate-pulse content-start gap-3 p-4`}>
      <div className="grid gap-2">
        <span className="h-5 w-32 rounded-lg bg-borde" />
        <span className="h-3 w-24 rounded-lg bg-borde/70" />
      </div>
      <div className="grid gap-2">
        <span className="h-3 w-44 rounded-lg bg-borde/70" />
        <div className="grid grid-cols-4 gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-14 rounded-xl bg-fondo" />
          ))}
        </div>
      </div>
      <span className="h-20 rounded-2xl bg-fondo" />
    </div>
  )
}

// Entre dos salas de una ruta: la flecha (hacia abajo si la ruta está apilada) y,
// si la sala de origen es de actividades, a dónde pasan al terminar, para cambiarlo ahí.
function Conector({ desde, datos, ejecutar, creandoRecreo = false, alCrearRecreo }: { desde?: Sala; datos?: Datos; ejecutar?: Ejecutar; creandoRecreo?: boolean; alCrearRecreo?: () => void }) {
  return (
    <div className="flex shrink-0 items-center justify-center gap-3 @min-[52rem]:w-28 @min-[52rem]:flex-col @min-[52rem]:gap-1.5">
      <Icono nombre="flecha" className="size-8 rotate-90 text-menta-oscuro [stroke-width:2.4] @min-[52rem]:rotate-0" />
      {desde?.tipo === 'trabajo' && datos && ejecutar && alCrearRecreo && (
        <MenuDestino sala={desde} datos={datos} ejecutar={ejecutar} creandoRecreo={creandoRecreo} alCrearRecreo={alCrearRecreo} />
      )}
    </div>
  )
}

// A dónde pasan los niños al terminar el plan, como menú. Lo más común, un
// recreo, se crea y conecta de una vez.
function MenuDestino({
  sala,
  datos,
  ejecutar,
  creandoRecreo,
  alCrearRecreo,
  enlace = false,
}: {
  sala: Sala
  datos: Datos
  ejecutar: Ejecutar
  creandoRecreo: boolean
  alCrearRecreo: () => void
  enlace?: boolean
}) {
  const opciones = datos.salas.filter((s) => !hariaCirculo(datos.salas, sala.id, s.id))
  const destino = datos.salas.find((s) => s.id === sala.siguienteSala)
  const conectar = (id: string | null) => void ejecutar(() => repo.conectarSalas(sala.id, id))
  return (
    <Desplegable
      alinear={enlace ? 'izquierda' : 'centro'}
      boton={({ abierto, alternar }) =>
        enlace ? (
          <button type="button" aria-haspopup="menu" aria-expanded={abierto} onClick={alternar} className="min-h-10 rounded-lg px-2 text-sm font-bold text-menta-oscuro underline hover:bg-menta-fondo">
            o enviarlos a otra sala
          </button>
        ) : (
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={abierto}
            disabled={creandoRecreo}
            onClick={alternar}
            aria-label={`Al terminar pasan a ${destino?.nombre ?? 'nadie: esperan a la docente'}. Cambiar`}
            className={`flex min-h-12 max-w-40 flex-col items-center rounded-2xl border bg-white px-3 py-1 text-sm leading-tight font-semibold text-tinta hover:border-menta disabled:opacity-60 ${abierto ? 'border-menta' : 'border-borde'}`}
          >
            <span className="text-[11px] font-bold text-tinta-suave">Al terminar</span>
            <span className="flex items-center gap-1 text-center">
              {destino?.nombre ?? 'Esperan a la docente'}
              <Icono nombre="abajo" className="size-3.5 shrink-0 [stroke-width:2.6]" />
            </span>
          </button>
        )
      }
    >
      {(cerrar) => (
        <>
          <p className={`${claseRotulo} px-3 pt-1.5 pb-1`}>Al terminar pasan a</p>
          {[{ id: null as string | null, texto: 'Nadie: esperan a la docente' }, ...opciones.map((s) => ({ id: s.id as string | null, texto: `${TIPOS[s.tipo].icono} ${s.nombre}` }))].map((o) => {
            const marcada = (sala.siguienteSala ?? null) === o.id
            return (
              <button
                key={o.id ?? 'nadie'}
                type="button"
                role="menuitemradio"
                aria-checked={marcada}
                className={`${claseItemMenu} justify-between ${marcada ? 'bg-menta-fondo' : ''}`}
                onClick={() => {
                  cerrar()
                  if (!marcada) conectar(o.id)
                }}
              >
                {o.texto}
                {marcada && <Icono nombre="check" className="size-4 text-menta-oscuro [stroke-width:2.6]" />}
              </button>
            )
          })}
          {!sala.siguienteSala && (
            <>
              <span aria-hidden="true" className="mx-1.5 my-1 h-px bg-borde" />
              <button
                type="button"
                role="menuitem"
                className={`${claseItemMenu} text-menta-oscuro`}
                onClick={() => {
                  cerrar()
                  alCrearRecreo()
                }}
              >
                <Icono nombre="mas" className="size-4" /> Crear un recreo y conectarlo
              </button>
            </>
          )}
        </>
      )}
    </Desplegable>
  )
}

// Final de una ruta cuya sala de actividades no lleva a ninguna parte.
function FinRuta({ sala, datos, ejecutar, alCrearRecreo }: { sala: Sala; datos: Datos; ejecutar: Ejecutar; alCrearRecreo: () => void }) {
  return (
    <>
      <span aria-hidden="true" className="flex shrink-0 items-center justify-center @min-[52rem]:w-28">
        <span className="h-8 border-l-[3px] border-dashed border-nino-borde @min-[52rem]:h-0 @min-[52rem]:w-16 @min-[52rem]:border-t-[3px] @min-[52rem]:border-l-0" />
      </span>
      <div className={`${CLASE_EN_RUTA.recreo} flex flex-col justify-center gap-2.5 rounded-3xl border-2 border-dashed border-borde p-5`}>
        <p className="text-sm font-bold text-tinta-suave">Al terminar: esperan a la docente</p>
        <Boton variante="suave" onClick={alCrearRecreo}>
          <Icono nombre="mas" /> Crear un recreo y conectarlo
        </Boton>
        <span className="self-center">
          <MenuDestino sala={sala} datos={datos} ejecutar={ejecutar} creandoRecreo={false} alCrearRecreo={alCrearRecreo} enlace />
        </span>
      </div>
    </>
  )
}

// «¿Cómo funciona?»: la instrucción larga, fuera del encabezado y a un toque.
function AyudaSalas({ alCerrar }: { alCerrar: () => void }) {
  const pasos = [
    'Cada fila es una ruta: una sala de actividades y, a su derecha, la sala a la que pasan al terminar.',
    'Para mover a un niño, arrástralo desde «Sin sala» hasta una sala. En tablet, toca su manilla ⠿ y luego toca la sala.',
    'Al terminar su plan, el niño pasa solo a la sala que indica la flecha. Puedes cambiarla tocando la flecha.',
  ]
  return (
    <section id="ayuda-salas" aria-labelledby="titulo-ayuda-salas" className="mb-5 grid max-w-3xl gap-3 rounded-3xl bg-celeste-fondo p-5">
      <div className="flex items-center gap-2">
        <h2 id="titulo-ayuda-salas" className="flex-1 font-bold text-tinta">
          Cómo funcionan las salas
        </h2>
        <button type="button" aria-label="Cerrar la ayuda" onClick={alCerrar} className="grid size-10 place-items-center rounded-xl text-tinta hover:bg-white">
          <Icono nombre="cerrar" className="size-4 [stroke-width:2.4]" />
        </button>
      </div>
      <ol className="grid gap-2.5 text-sm text-tinta">
        {pasos.map((p, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-marino text-xs font-bold text-white">{i + 1}</span>
            {p}
          </li>
        ))}
      </ol>
    </section>
  )
}

// La dificultad con que juega un niño ahora: la de su perfil o la del plan.
const dificultadDe = (e: Estudiante, exigencia?: Exigencia): Exigencia => e.ajustes.dificultad ?? exigencia ?? 'intermedio'
// Le fija una dificultad propia (o solo reinicia desde cuándo se mira, con la misma).
const conDificultad = (e: Estudiante, dificultad: Exigencia | undefined): Estudiante => ({
  ...e,
  ajustes: { ...e.ajustes, dificultad, dificultadDesde: new Date().toISOString() },
})

// Niños que repitieron 2 veces la misma actividad sin lograr la meta. Se le
// sugiere a la docente bajarle la dificultad (solo a ese niño).
function avisosDe(datos: Datos) {
  return datos.miembros.flatMap((m) => {
    const sala = datos.salas.find((s) => s.id === m.salaId)
    const p = sala && avanceEn(sala, datos.progresoDe.get(m.estudianteId))
    const e = datos.estudiantes.find((x) => x.id === m.estudianteId)
    if (!sala || !p?.necesitaAyuda || !e) return []
    return [{ sala, p, e, paso: planDeSala(sala.plan)[p.paso] }]
  })
}

function Avisos({ datos, ejecutar }: { datos: Datos; ejecutar: Ejecutar }) {
  const avisos = avisosDe(datos)
  if (avisos.length === 0) return null

  return (
    <section aria-labelledby="titulo-avisos" className="rounded-3xl border-2 border-[#f0b97a] bg-[#fdf1e4] p-4">
      <h2 id="titulo-avisos" className="mb-2 flex items-center gap-2 font-bold text-[#9a4d00]">
        <span aria-hidden="true">🙋</span> Necesitan tu apoyo ({avisos.length})
      </h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-2">
        {avisos.map(({ sala, p, e, paso }) => (
          <li key={e.id} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2">
            <Avatar estudiante={e} className="size-10 text-2xl" />
            <span className="min-w-0 flex-1 text-sm">
              <b className="text-tinta">{e.nombre}</b> <span className="text-tinta-suave">· {sala.nombre}</span>
              <span className="flex flex-wrap items-center gap-1.5 text-tinta-suave">
                {paso && <IconoContenido c={paso.contenido} className="size-5 text-xs" />}
                {paso ? `${paso.contenido.titulo} · ${etiquetaPaso(paso.contenido, paso.numero)}` : 'Actividad actual'} ·{' '}
                <b className="text-[#9a4d00]">intento {p.repeticiones + 1}</b>
              </span>
            </span>
            <span className="grid shrink-0 gap-1">
              {dificultadDe(e, paso?.exigencia) !== 'inicial' && (
                <Boton
                  variante="suave"
                  title={`Solo para ${e.nombre}. ${EXIGENCIAS[masFacil(dificultadDe(e, paso?.exigencia))].descripcion}`}
                  onClick={() =>
                    void ejecutar(async () => {
                      await repo.guardarEstudiante(conDificultad(e, masFacil(dificultadDe(e, paso?.exigencia))))
                      await repo.marcarApoyado(e.id)
                    })
                  }
                >
                  Bajar a {EXIGENCIAS[masFacil(dificultadDe(e, paso?.exigencia))].nombre}
                </Boton>
              )}
              <Boton variante="secundario" onClick={() => void ejecutar(() => repo.marcarApoyado(e.id))}>
                <Icono nombre="check" /> Listo
              </Boton>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Partidas seguidas, todas las rondas al primer intento, para sugerir subirle la dificultad.
const SEGUIDAS_SIN_ERRORES = 3
// La vista en vivo trae las partidas de hoy sin rondas (se repite cada 5 s);
// esta sugerencia necesita las rondas y se revisa con menos frecuencia.
const REFRESCO_VAN_BIEN_MS = 30_000

// Niños a los que les va muy bien con su dificultad: sus últimas partidas de la
// sala (desde que rige su dificultad) fueron todas sin un error. Se le sugiere a
// la docente subírsela; «Ahora no» vuelve a mirar desde cero.
function VanMuyBien({ datos, ejecutar }: { datos: Datos; ejecutar: Ejecutar }) {
  const { cursoId } = useSesion()
  const { datos: hoy, recargar } = useConsulta(() => repo.listarResultados({ cursoId, desde: inicioDia() }), [cursoId])
  useEffect(() => {
    const t = window.setInterval(() => !document.hidden && recargar(), REFRESCO_VAN_BIEN_MS)
    return () => window.clearInterval(t)
  })
  const sugeridos = datos.miembros.flatMap((m) => {
    const sala = datos.salas.find((s) => s.id === m.salaId)
    const e = datos.estudiantes.find((x) => x.id === m.estudianteId)
    if (!sala || sala.tipo !== 'trabajo' || !e) return []
    const plan = planDeSala(sala.plan)
    const actual = plan[avanceEn(sala, datos.progresoDe.get(e.id))?.paso ?? 0]
    if (!actual) return []
    const dificultad = dificultadDe(e, actual.exigencia)
    if (dificultad === 'avanzado') return []
    // Como fecha y no como texto: el servidor puede devolver «+00:00» en vez de «Z».
    const desde = new Date(e.ajustes.dificultadDesde ?? 0).getTime()
    const ultimas = (hoy ?? [])
      .filter((r) => r.estudianteId === e.id && new Date(r.fecha).getTime() > desde && plan.some((x) => x.actividadId === r.actividadId))
      .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
      .slice(0, SEGUIDAS_SIN_ERRORES)
    if (ultimas.length < SEGUIDAS_SIN_ERRORES || !ultimas.every((r) => r.rondas.length > 0 && r.rondas.every((x) => x.intentos === 1))) return []
    return [{ e, sala, dificultad }]
  })
  if (sugeridos.length === 0) return null

  return (
    <section aria-labelledby="titulo-van-bien" className="rounded-3xl border-2 border-menta bg-menta-fondo/50 p-4">
      <h2 id="titulo-van-bien" className="mb-2 flex items-center gap-2 font-bold text-menta-oscuro">
        <span aria-hidden="true">🚀</span> Van muy bien ({sugeridos.length})
      </h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-2">
        {sugeridos.map(({ e, sala, dificultad }) => (
          <li key={e.id} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2">
            <Avatar estudiante={e} className="size-10 text-2xl" />
            <span className="min-w-0 flex-1 text-sm">
              <b className="text-tinta">{e.nombre}</b> <span className="text-tinta-suave">· {sala.nombre}</span>
              <span className="block text-tinta-suave">
                {SEGUIDAS_SIN_ERRORES} actividades seguidas sin errores en {EXIGENCIAS[dificultad].nombre}.
              </span>
            </span>
            <span className="grid shrink-0 gap-1">
              <Boton
                variante="secundario"
                title={`Solo para ${e.nombre}. ${EXIGENCIAS[masDificil(dificultad)].descripcion}`}
                onClick={() => void ejecutar(() => repo.guardarEstudiante(conDificultad(e, masDificil(dificultad))))}
              >
                Subir a {EXIGENCIAS[masDificil(dificultad)].nombre}
              </Boton>
              <Boton variante="suave" onClick={() => void ejecutar(() => repo.guardarEstudiante(conDificultad(e, e.ajustes.dificultad)))}>
                Ahora no
              </Boton>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// Caja donde se suelta a un niño: una sala o «Sin sala». Resalta al arrastrar
// encima y, si hay un niño elegido con un toque, ofrece moverlo aquí.
function ZonaSoltar({ destino, nombre, className = '', children }: { destino: string; nombre: string; className?: string; children: ReactNode }) {
  const { elegido, salaDe, mover } = useMover()
  const [encima, setEncima] = useState(false)
  const puedeRecibir = elegido && salaDe(elegido.id) !== destino

  const alSoltar = (ev: DragEvent) => {
    ev.preventDefault()
    setEncima(false)
    const id = ev.dataTransfer.getData('text/plain')
    if (id) mover(id, destino)
  }

  return (
    <section
      aria-label={nombre}
      onDragOver={(ev) => {
        ev.preventDefault()
        ev.dataTransfer.dropEffect = 'move'
        setEncima(true)
      }}
      onDragLeave={(ev) => {
        if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setEncima(false)
      }}
      onDrop={alSoltar}
      className={`${claseTarjeta} transition-shadow has-[[role=menu]]:z-30 ${encima ? 'ring-3 ring-menta ring-offset-2' : puedeRecibir ? 'ring-2 ring-menta/50' : ''} ${className}`}
    >
      {puedeRecibir && (
        <button
          type="button"
          onClick={() => mover(elegido.id, destino)}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-menta bg-menta-fondo px-3 py-2 text-sm font-bold text-menta-oscuro hover:bg-[#d3f0e2]"
        >
          <Avatar estudiante={elegido} className="size-7 text-base" />
          Mover aquí a {elegido.nombre}
        </button>
      )}
      {children}
    </section>
  )
}

// Asa de la ficha de un niño: se arrastra o se toca para elegirlo.
function useArrastrable(e: Estudiante, compacta = false) {
  const { elegido, elegir } = useMover()
  const activo = elegido?.id === e.id
  return {
    activo,
    fila: {
      draggable: true,
      onDragStart: (ev: DragEvent) => {
        ev.dataTransfer.setData('text/plain', e.id)
        ev.dataTransfer.effectAllowed = 'move'
        elegir(null)
      },
    },
    asa: (
      <button
        type="button"
        aria-pressed={activo}
        aria-label={activo ? `Soltar a ${e.nombre}` : `Mover a ${e.nombre}`}
        title="Arrastra a otra sala, o toca aquí y luego toca la sala"
        onClick={() => elegir(activo ? null : e)}
        className={`grid shrink-0 cursor-grab place-items-center rounded-lg active:cursor-grabbing ${compacta ? 'h-11 w-8' : 'size-11'} ${activo ? 'bg-menta text-white' : 'text-tinta-suave hover:bg-white'}`}
      >
        <Icono nombre="arrastrar" className="size-5 [stroke-width:3.2]" />
      </button>
    ),
  }
}

// Mientras el servidor no confirma el movimiento.
function Conectando({ destino }: { destino: string }) {
  return (
    <span role="status" className="flex items-center gap-1.5 text-xs font-semibold text-menta-oscuro">
      <span aria-hidden="true" className="size-3 animate-spin rounded-full border-2 border-menta border-t-transparent" />
      {destino === ESPERA ? 'Sacándolo de la sala…' : 'Conectándolo…'}
    </span>
  )
}

// «Sin sala»: los que no están en ninguna sala, en una franja que queda a la
// vista al bajar por las salas: así siempre hay dónde soltar. No confundir con
// las salas de recreo (Parque, Dibujo…). Primero los que tienen dispositivo.
function SinSala({ ninos, datos }: { ninos: Estudiante[]; datos: Datos }) {
  const [todos, setTodos] = useState(false)
  const online = (e: Estudiante) => enLinea(datos.conectados.get(e.id))
  const con = ninos.filter(online)
  const sin = ninos.filter((e) => !online(e))
  const contador = <span className="grid h-6 min-w-7 place-items-center rounded-full bg-celeste-fondo px-1.5 text-sm">{ninos.length}</span>
  return (
    <ZonaSoltar
      destino={ESPERA}
      nombre="Sin sala"
      className="sticky top-2 z-20 px-4 py-3 xl:order-2 xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:w-72 xl:shrink-0 xl:overflow-y-auto xl:p-4"
    >
      {/* Pantalla angosta: una sola línea fija arriba, que se desliza de lado o se despliega. */}
      <div className="flex items-center gap-3 xl:hidden">
        <h2 className="flex shrink-0 items-center gap-2 font-bold text-tinta">Sin sala {contador}</h2>
        {ninos.length === 0 ? (
          <p className="text-sm text-tinta-suave">Todos están en una sala. Arrastra aquí a quien quieras sacar.</p>
        ) : (
          <>
            <ul className={`flex min-w-0 flex-1 gap-2 ${todos ? 'flex-wrap' : 'overflow-x-auto'}`}>
              {[...con, ...sin].map((e) => (
                <FichaSinSala key={e.id} e={e} online={online(e)} forma="chip" />
              ))}
            </ul>
            <button
              type="button"
              aria-expanded={todos}
              onClick={() => setTodos((x) => !x)}
              className="flex min-h-10 shrink-0 items-center gap-1 self-start rounded-full border border-borde bg-white px-3 text-sm font-semibold text-tinta hover:border-menta"
            >
              {todos ? 'Ver menos' : 'Ver todos'}
              <Icono nombre="abajo" className={`size-3.5 [stroke-width:2.6] ${todos ? 'rotate-180' : ''}`} />
            </button>
          </>
        )}
      </div>

      {/* Pantalla ancha: columna fija a la derecha, siempre a la vista para soltar. */}
      <div className="hidden gap-3 xl:grid">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-tinta">Sin sala {contador}</h2>
          <p className="mt-1 text-sm text-tinta-suave">Arrastra a una sala, o toca la manilla ⠿ y luego la sala.</p>
        </div>
        {ninos.length === 0 && <p className="text-sm text-tinta-suave">Todos están en una sala.</p>}
        {con.length > 0 && (
          <div className="grid gap-1.5">
            <p className={`${claseRotulo} flex items-center gap-1.5`}>
              <span aria-hidden="true" className="size-2 rounded-full bg-menta" /> Con dispositivo · {con.length}
            </p>
            <ul className="grid gap-1">
              {con.map((e) => (
                <FichaSinSala key={e.id} e={e} online forma="fila" />
              ))}
            </ul>
          </div>
        )}
        {sin.length > 0 && (
          <div className="grid gap-1.5">
            <p className={`${claseRotulo} flex items-center gap-1.5`}>
              <span aria-hidden="true" className="size-2 rounded-full bg-borde" /> Sin dispositivo · {sin.length}
            </p>
            <ul className="grid grid-cols-2 gap-1">
              {sin.map((e) => (
                <FichaSinSala key={e.id} e={e} online={false} forma="mini" />
              ))}
            </ul>
          </div>
        )}
        <p className="rounded-2xl border-2 border-dashed border-borde px-3 py-3.5 text-center text-xs text-tinta-suave">Suelta aquí para sacar a un niño de su sala</p>
      </div>
    </ZonaSoltar>
  )
}

// Ficha de un niño sin sala: «fila» (con dispositivo, en la columna), «mini»
// (sin dispositivo, de a dos por fila) o «chip» (la franja de pantallas angostas).
function FichaSinSala({ e, online, forma }: { e: Estudiante; online: boolean; forma: 'fila' | 'mini' | 'chip' }) {
  const { activo, fila, asa } = useArrastrable(e, forma === 'mini')
  const { pendiente } = useMover()
  const destino = pendiente(e.id)
  const fondo = activo ? 'bg-menta-fondo ring-2 ring-menta' : online ? 'bg-fondo' : 'bg-[#f7fafc]'
  const nombre = online ? 'text-tinta' : 'text-tinta-suave'
  if (forma === 'mini')
    return (
      <li {...fila} title={`${e.nombre} · sin dispositivo`} className={`flex min-w-0 items-center gap-1 rounded-xl pr-2 ${fondo} ${destino !== undefined ? 'animate-pulse' : ''}`}>
        {asa}
        <Avatar estudiante={e} className="size-6 shrink-0 text-sm opacity-70" />
        <span className={`min-w-0 truncate text-[13px] font-semibold ${nombre}`}>{e.nombre}</span>
      </li>
    )
  return (
    <li {...fila} className={`flex shrink-0 items-center gap-1.5 pr-3 ${forma === 'chip' ? 'rounded-full' : 'rounded-xl'} ${fondo}`}>
      {asa}
      <EnLinea e={e} online={online} className={forma === 'chip' ? 'size-7 text-base' : 'size-8 text-lg'} />
      <span className={`min-w-0 flex-1 truncate text-sm font-semibold ${nombre}`}>{e.nombre}</span>
      {destino !== undefined ? <Conectando destino={destino} /> : forma === 'fila' && <span className="text-xs text-tinta-suave">Esperando</span>}
    </li>
  )
}

function EnLinea({ e, online, className = 'size-9 text-xl' }: { e: Estudiante; online: boolean; className?: string }) {
  return (
    <span className="relative shrink-0" title={online ? 'Con dispositivo' : 'Sin dispositivo'}>
      <Avatar estudiante={e} className={className} />
      <span aria-hidden="true" className={`absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-white ${online ? 'bg-menta' : 'bg-borde'}`} />
      <span className="sr-only">{online ? 'Con dispositivo' : 'Sin dispositivo'}</span>
    </span>
  )
}

// Una sala de actividades nueva empieza una ruta nueva. Se abre con «Nueva sala».
function CrearSala({ cursoId, alCrear, alCerrar }: { cursoId: string; alCrear: (nombre: string, tipo: TipoSala) => Promise<void>; alCerrar: () => void }) {
  const [nombre, setNombre] = useState('')
  const [tipo, setTipo] = useState<TipoSala>('trabajo')
  useEffect(() => setNombre(''), [cursoId])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!nombre.trim()) return
    await alCrear(capitalizar(nombre.trim()), tipo)
    setNombre('')
  }

  return (
    <form
      onSubmit={(e) => void enviar(e)}
      onKeyDown={(e) => e.key === 'Escape' && alCerrar()}
      className="mb-5 flex flex-wrap items-center gap-3 rounded-3xl border-2 border-dashed border-menta bg-white p-4"
    >
      <h2 className="font-bold text-tinta">Nueva sala</h2>
      <label className="min-w-56 flex-1 text-sm font-semibold text-tinta">
        <span className="sr-only">Nombre de la sala</span>
        <input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} placeholder="Nombre, ej.: Grupo Sílabas" className={claseEntrada} />
      </label>
      <fieldset className="flex gap-2 text-sm font-semibold text-tinta">
        <legend className="sr-only">Tipo</legend>
        {(Object.keys(TIPOS) as TipoSala[]).map((valor) => (
          <label
            key={valor}
            className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 ${tipo === valor ? 'border-menta bg-menta-fondo' : 'border-borde bg-white'}`}
          >
            <span aria-hidden="true">{TIPOS[valor].icono}</span>
            <input type="radio" name="tipo-sala" value={valor} checked={tipo === valor} onChange={() => setTipo(valor)} className="sr-only" />
            {TIPOS[valor].nombre}
          </label>
        ))}
      </fieldset>
      <Boton type="submit" disabled={!nombre.trim()}>
        <Icono nombre="mas" /> Crear sala
      </Boton>
      <Boton type="button" variante="suave" onClick={alCerrar}>
        Cancelar
      </Boton>
    </form>
  )
}

function EncabezadoSala({ sala, n, ejecutar }: { sala: Sala; n: number; ejecutar: Ejecutar }) {
  const [modo, setModo] = useState<'ver' | 'renombrar' | 'eliminar'>('ver')
  const [nombre, setNombre] = useState(sala.nombre)
  if (modo === 'eliminar')
    return (
      <div className="grid gap-2 rounded-xl bg-red-50 p-3 text-sm font-semibold text-tinta">
        ¿Eliminar «{sala.nombre}»? Los niños quedan sin sala.
        <span className="flex gap-2">
          <button
            type="button"
            onClick={() => void ejecutar(() => repo.eliminarSala(sala.id))}
            className="inline-flex min-h-11 items-center rounded-xl bg-[#b42318] px-4 text-sm font-semibold text-white hover:bg-[#912018]"
          >
            Sí, eliminar
          </button>
          <Boton variante="suave" onClick={() => setModo('ver')}>
            Cancelar
          </Boton>
        </span>
      </div>
    )

  const renombrar = async (e: FormEvent) => {
    e.preventDefault()
    const limpio = capitalizar(nombre.trim())
    if (limpio && limpio !== sala.nombre) await ejecutar(() => repo.renombrarSala(sala.id, limpio))
    setModo('ver')
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-[1_1_9rem]">
        {modo === 'renombrar' ? (
          <form onSubmit={(e) => void renombrar(e)} onKeyDown={(e) => e.key === 'Escape' && setModo('ver')} className="flex gap-1.5">
            <input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} aria-label="Nuevo nombre de la sala" className={`${claseEntrada} py-1.5`} />
            <Boton type="submit" className="px-3" disabled={!nombre.trim()}>
              Guardar
            </Boton>
          </form>
        ) : (
          <h2 className="truncate text-lg font-bold text-tinta" title={sala.nombre}>
            {sala.nombre}
          </h2>
        )}
        <p className={`text-xs font-bold ${TIPOS[sala.tipo].color}`}>
          <span aria-hidden="true">{TIPOS[sala.tipo].icono}</span> {TIPOS[sala.tipo].nombre} · {n} {n === 1 ? 'niño' : 'niños'}
        </p>
      </div>
      <TiempoSala sala={sala} ejecutar={ejecutar} />
      {/* Renombrar y eliminar, dentro de un menú: ya no hay una ✕ junto al nombre. */}
      <Desplegable
        alinear="derecha"
        boton={({ abierto, alternar }) => (
          <button
            type="button"
            aria-label={`Más opciones de ${sala.nombre}`}
            title="Renombrar o eliminar"
            aria-haspopup="menu"
            aria-expanded={abierto}
            onClick={alternar}
            className={`grid size-11 shrink-0 place-items-center rounded-xl text-tinta-suave hover:bg-fondo hover:text-tinta ${abierto ? 'bg-celeste-fondo text-tinta' : ''}`}
          >
            <Icono nombre="puntos" className="size-6 [stroke-width:3.4]" />
          </button>
        )}
      >
        {(cerrar) => (
          <>
            <button
              type="button"
              role="menuitem"
              className={claseItemMenu}
              onClick={() => {
                cerrar()
                setNombre(sala.nombre)
                setModo('renombrar')
              }}
            >
              <Icono nombre="lapiz" className="size-4" /> Renombrar sala
            </button>
            <span aria-hidden="true" className="mx-1.5 my-1 h-px bg-borde" />
            <button
              type="button"
              role="menuitem"
              className={`${claseItemMenu} text-[#b42318]`}
              onClick={() => {
                cerrar()
                setModo('eliminar')
              }}
            >
              <Icono nombre="basura" className="size-4" /> Eliminar sala…
            </button>
          </>
        )}
      </Desplegable>
    </div>
  )
}

// Sala de actividades: con espacio, dos columnas (el plan y los niños).
function TarjetaSala({ sala, dentro, datos, ejecutar, className = '' }: { sala: Sala; dentro: Estudiante[]; datos: Datos; ejecutar: Ejecutar; className?: string }) {
  const { pendiente } = useMover()
  const [editando, setEditando] = useState(false)
  const pasoDe = (id: string) => avanceEn(sala, datos.progresoDe.get(id))?.paso ?? 0
  const conAvance = dentro.filter((e) => pasoDe(e.id) > 0).length
  const actividades = planDeSala(sala.plan).length

  return (
    <ZonaSoltar destino={sala.id} nombre={sala.nombre} className={`@container relative flex flex-col gap-3.5 p-4 ${className}`}>
      <EncabezadoSala sala={sala} n={dentro.length} ejecutar={ejecutar} />
      <div className="grid gap-4 @min-[34rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] @min-[34rem]:gap-5">
        <div className="grid content-start gap-2.5 @min-[34rem]:border-r @min-[34rem]:border-borde @min-[34rem]:pr-5">
          <p className={claseRotulo}>Plan{actividades > 0 && ` · ${actividades} ${actividades === 1 ? 'actividad' : 'actividades'}`}</p>
          <CaminoSala sala={sala} dentro={dentro} pasoDe={pasoDe} alEditar={() => setEditando(true)} />
          {sala.plan.length > 0 && (
            <Boton variante="suave" className="min-h-10" onClick={() => setEditando(true)}>
              <Icono nombre="lapiz" /> Editar plan
            </Boton>
          )}
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <p className={claseRotulo}>Niños ({dentro.length})</p>
          <ListaNinos sala={sala} dentro={dentro} datos={datos} ejecutar={ejecutar} vacia="Arrastra aquí a los niños desde «Sin sala»." conHoy>
            {(e) => {
              const destino = pendiente(e.id)
              return destino !== undefined ? <Conectando destino={destino} /> : <EstadoAvance sala={sala} p={avanceEn(sala, datos.progresoDe.get(e.id))} />
            }}
          </ListaNinos>
        </div>
      </div>
      {editando && (
        <EditorPlan
          sala={sala}
          destino={datos.salas.find((s) => s.id === sala.siguienteSala)?.nombre}
          conAvance={conAvance}
          ejecutar={ejecutar}
          alCerrar={() => setEditando(false)}
        />
      )}
    </ZonaSoltar>
  )
}

const MINUTOS_SALA = [5, 10, 15, 20, 30, 45, 60]

// Cuánto dura abierta la sala, como chip en el encabezado. Al vencer, el servidor
// saca a todos a la espera (ver migración 20261124120000) y la sala queda otra vez sin límite.
function TiempoSala({ sala, ejecutar }: { sala: Sala; ejecutar: Ejecutar }) {
  const cierra = sala.cierraEn ? Date.parse(sala.cierraEn) : null
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (cierra === null) return
    const tic = () => setAhora(Date.now())
    tic()
    const t = window.setInterval(tic, 1000)
    return () => window.clearInterval(t)
  }, [cierra])
  const programar = (minutos: number | null) => void ejecutar(() => repo.programarCierre(sala.id, minutos))

  if (cierra === null)
    return (
      <Desplegable
        alinear="derecha"
        boton={({ abierto, alternar }) => (
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={abierto}
            aria-label="Tiempo de la sala: sin límite. Cambiar"
            onClick={alternar}
            className={`flex min-h-10 items-center gap-1.5 rounded-full border bg-white px-3 text-sm font-semibold whitespace-nowrap text-tinta hover:border-menta ${abierto ? 'border-menta' : 'border-borde'}`}
          >
            <Icono nombre="reloj" className="size-4" /> Sin límite <Icono nombre="abajo" className="size-3.5 [stroke-width:2.6]" />
          </button>
        )}
      >
        {(cerrar) => (
          <div className="w-56">
            <p className={`${claseRotulo} px-2 pt-1.5 pb-1`}>Se cierra en… (min)</p>
            <div className="grid grid-cols-4 gap-1 p-1">
              {MINUTOS_SALA.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="menuitem"
                  aria-label={`Se cierra en ${m} minutos`}
                  onClick={() => {
                    cerrar()
                    programar(m)
                  }}
                  className="min-h-10 rounded-full border border-borde bg-white text-sm font-semibold text-tinta hover:border-menta hover:bg-menta-fondo"
                >
                  {m}
                </button>
              ))}
            </div>
            <p className="px-2 pt-1 pb-1.5 text-xs text-tinta-suave">Al terminar el tiempo, todos vuelven a «Sin sala».</p>
          </div>
        )}
      </Desplegable>
    )

  const resta = Math.max(0, cierra - ahora)
  const min = Math.floor(resta / 60_000)
  const seg = Math.floor((resta % 60_000) / 1000)
  const poco = resta < 60_000
  return (
    <span className={`flex min-h-10 items-center gap-1 rounded-full py-1 pr-1 pl-3 text-sm font-bold ${poco ? 'bg-[#fdf1e4] text-[#9a4d00]' : 'bg-menta-fondo text-tinta'}`}>
      <Icono nombre="reloj" className="size-4 shrink-0" />
      <span className="tabular-nums whitespace-nowrap" title="Al terminar el tiempo, todos vuelven a «Sin sala».">
        {resta === 0 ? 'Cerrando…' : `${min}:${String(seg).padStart(2, '0')}`}
      </span>
      <button
        type="button"
        onClick={() => programar(Math.min(480, Math.ceil(resta / 60_000) + 5))}
        className="min-h-8 rounded-full bg-white px-2 text-xs font-bold hover:bg-fondo"
      >
        +5 min
      </button>
      <button type="button" onClick={() => programar(null)} className="min-h-8 rounded-full px-2 text-xs font-bold underline hover:bg-white/60">
        Quitar límite
      </button>
    </span>
  )
}
// Cómo se muestra un bloque del plan: un contenido o una actividad configurada.
function datosBloque(b: BloquePlan) {
  if ('contenido' in b) {
    const c = contenido(b.contenido)
    return {
      titulo: c?.titulo ?? b.contenido,
      descripcion: c?.descripcion ?? '',
      icono: c?.icono ?? '❔',
      color: c?.color ?? 'var(--color-fondo)',
      resumen: undefined as string | undefined,
    }
  }
  const j = juegoConfigurable(b.paso.juego)
  return {
    titulo: b.paso.titulo ?? j?.titulo ?? b.paso.juego,
    descripcion: j?.descripcion ?? '',
    icono: j?.icono ?? '❔',
    color: j?.color ?? 'var(--color-fondo)',
    resumen: j?.resumen(b.paso.parametros ?? j.porDefecto) ?? '',
  }
}

// Qué pasos del plan (desde, hasta) corresponden a cada bloque.
function tramosDe(plan: Sala['plan']) {
  let desde = 0
  return bloquesDePlan(plan).map((b) => {
    const largo = planDeSala(planDeBloques([b])).length
    const tramo = { b, desde, hasta: desde + largo }
    desde += largo
    return tramo
  })
}

// El plan de la sala como el camino del niño: una estación por contenido, y
// sobre cada una los niños que van ahí ahora. Al final, la meta con los que
// terminaron.
function CaminoSala({ sala, dentro, pasoDe, alEditar }: { sala: Sala; dentro: Estudiante[]; pasoDe: (id: string) => number; alEditar: () => void }) {
  if (sala.plan.length === 0)
    return (
      <button
        type="button"
        onClick={alEditar}
        className="min-h-11 rounded-xl border-2 border-dashed border-borde px-3 py-2.5 text-sm font-semibold text-tinta-suave hover:border-menta hover:text-menta-oscuro"
      >
        Sin actividades · armar el plan
      </button>
    )
  const tramos = tramosDe(sala.plan)
  const total = tramos.at(-1)?.hasta ?? 0
  return (
    <ol className="grid" aria-label="Plan de la sala">
      {tramos.map(({ b, desde, hasta }, i) => {
        const { titulo, icono, color, resumen } = datosBloque(b)
        const actividades = hasta - desde
        const exigencia = exigenciaDe(b)
        const detalle = [
          resumen || `${actividades} ${actividades === 1 ? 'actividad' : 'actividades'}`,
          exigencia && EXIGENCIAS[exigencia].nombre,
          'contenido' in b && b.tema && TEMAS[b.tema].nombre,
          sinPalabraDe(b) && 'Sin palabra',
        ].filter(Boolean)
        return (
          <Estacion key={i} icono={icono} color={color} titulo={titulo} detalle={detalle.join(' · ')} ninos={dentro.filter((e) => pasoDe(e.id) >= desde && pasoDe(e.id) < hasta)} />
        )
      })}
      <Estacion icono="🏁" color="var(--color-fondo)" titulo="Meta" ninos={dentro.filter((e) => pasoDe(e.id) >= total)} ultima />
    </ol>
  )
}

// Hasta 4 caras por estación; el resto se cuenta.
const CARAS_POR_ESTACION = 4

function Estacion({ icono, color, titulo, detalle, ninos, ultima }: { icono: string; color: string; titulo: string; detalle?: string; ninos: Estudiante[]; ultima?: boolean }) {
  const resto = ninos.length - CARAS_POR_ESTACION
  return (
    <li className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] gap-x-2.5">
      <span className="flex flex-col items-center">
        <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full ${ultima ? 'size-7 text-sm' : 'size-9 text-lg'}`} style={{ background: color }}>
          {icono}
        </span>
        {!ultima && <span aria-hidden="true" className="min-h-2 flex-1 border-l-[3px] border-dotted border-nino-borde" />}
      </span>
      <span className={`min-w-0 self-start leading-tight ${ultima ? 'pt-1' : 'pt-0.5 pb-3'}`}>
        <span className={`block truncate font-semibold ${ultima ? 'text-xs text-tinta-suave' : 'text-sm text-tinta'}`}>{titulo}</span>
        {detalle && <span className="block truncate text-xs text-tinta-suave">{detalle}</span>}
      </span>
      {ninos.length > 0 && (
        <span className="flex self-start pt-0.5 -space-x-2" title={ninos.map((e) => e.nombre).join(', ')}>
          {ninos.slice(0, CARAS_POR_ESTACION).map((e) => (
            <Avatar key={e.id} estudiante={e} className="size-7 text-sm ring-2 ring-white" />
          ))}
          {resto > 0 && <span className="grid size-7 place-items-center rounded-full bg-menta-fondo text-xs font-bold text-menta-oscuro ring-2 ring-white">+{resto}</span>}
          <span className="sr-only">Aquí: {ninos.map((e) => e.nombre).join(', ')}</span>
        </span>
      )}
    </li>
  )
}

function ListaNinos({
  sala,
  dentro,
  datos,
  ejecutar,
  vacia,
  conHoy = false,
  children,
}: {
  sala: Sala
  dentro: Estudiante[]
  datos: Datos
  ejecutar: Ejecutar
  vacia: string
  conHoy?: boolean
  children: (e: Estudiante) => ReactNode
}) {
  const { mover } = useMover()
  const [confirmar, setConfirmar] = useState(false)
  if (dentro.length === 0) return <p className="rounded-2xl border-2 border-dashed border-borde px-4 py-6 text-center text-sm text-tinta-suave">{vacia}</p>
  return (
    <div className="grid gap-2">
      {/* Sin scroll interno: la tarjeta crece y se baja con la página. */}
      <ul className="grid gap-1.5">
        {dentro.map((e) => (
          <FilaNino key={e.id} e={e} datos={datos} ejecutar={ejecutar} conHoy={conHoy}>
            {children(e)}
          </FilaNino>
        ))}
      </ul>
      {/* Mueve a todo el grupo: se confirma antes. */}
      {confirmar ? (
        <div role="group" aria-label="Confirmar" className="grid gap-2 rounded-xl bg-[#fdf1e4] p-3 text-sm font-semibold text-tinta">
          ¿Sacar a {dentro.length === 1 ? 'el niño' : `los ${dentro.length} niños`} de «{sala.nombre}»? Quedan sin sala.
          <span className="flex flex-wrap gap-2">
            <Boton
              variante="secundario"
              className="min-h-11"
              onClick={() => {
                dentro.forEach((e) => mover(e.id, ESPERA))
                setConfirmar(false)
              }}
            >
              Sí, sacarlos
            </Boton>
            <Boton variante="suave" className="min-h-11" onClick={() => setConfirmar(false)}>
              Cancelar
            </Boton>
          </span>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmar(true)}
          className="min-h-11 justify-self-end rounded-xl px-3 text-xs font-semibold text-tinta-suave underline hover:bg-fondo hover:text-tinta"
          aria-label={`Sacar a todos de ${sala.nombre}`}
        >
          Sacar a todos de la sala
        </button>
      )}
    </div>
  )
}

function EstadoAvance({ sala, p }: { sala: Sala; p: ProgresoSala | undefined }) {
  const plan = planDeSala(sala.plan)
  const paso = p?.paso ?? 0
  if (plan.length === 0) return <span className="text-xs text-tinta-suave">Sin contenidos</span>
  if (paso >= plan.length) return <span className="text-xs font-semibold text-menta-oscuro">✓ Terminó{sala.siguienteSala ? ' · pasando' : ' · esperando'}</span>
  const actual = plan[paso]
  const actividad = `${actual.contenido.titulo} · ${etiquetaPaso(actual.contenido, actual.numero)}`
  return (
    <span className="grid gap-0.5 text-xs text-tinta-suave" title={actividad}>
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="inline-block h-1.5 w-12 overflow-hidden rounded-full bg-white" aria-hidden="true">
          <span className="block h-full rounded-full bg-menta" style={{ width: `${(paso / plan.length) * 100}%` }} />
        </span>
        {actual.contenido.titulo} · Actividad {paso + 1} de {plan.length}
        {p?.necesitaAyuda ? (
          <b className="rounded-full bg-[#fdf1e4] px-1.5 text-[#9a4d00]">🙋 Necesita apoyo · intento {p.repeticiones + 1}</b>
        ) : (
          p && p.repeticiones > 0 && <b>· intento {p.repeticiones + 1}</b>
        )}
      </span>
    </span>
  )
}

function FilaNino({ e, datos, ejecutar, conHoy, children }: { e: Estudiante; datos: Datos; ejecutar: Ejecutar; conHoy: boolean; children: ReactNode }) {
  const { activo, fila, asa } = useArrastrable(e)
  const { pendiente } = useMover()
  const partidas = datos.resultadosHoy.filter((r) => r.estudianteId === e.id)
  const emocion = datos.emocionDe.get(e.id)
  const conectado = datos.conectados.get(e.id)
  const online = enLinea(conectado)
  const hoy =
    partidas.length === 0
      ? 'Aún no juega hoy'
      : `Hoy: ${partidas.length} ${partidas.length === 1 ? 'partida' : 'partidas'} · ${minutos(partidas.reduce((n, r) => n + r.duracionMs, 0))} min`
  return (
    <li {...fila} className={`flex items-center gap-2 rounded-xl py-1.5 pr-2 pl-1 ${activo ? 'bg-menta-fondo ring-2 ring-menta' : 'bg-fondo'} ${pendiente(e.id) !== undefined ? 'animate-pulse' : ''}`}>
      {asa}
      <EnLinea e={e} online={online} className="size-9 text-xl" />
      {/* El dispositivo se ve en el punto del avatar (con su texto al pasar el mouse): el nombre no se corta. */}
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-semibold text-tinta">{e.nombre}</span>
        {children}
        {conHoy && <span className="block text-xs text-tinta-suave">{hoy}</span>}
      </span>
      {emocion && (
        <span title={`Se siente: ${EMOCIONES[emocion].texto}`} className="grid size-8 shrink-0 place-items-center rounded-lg" style={{ background: EMOCIONES[emocion].color }}>
          <span aria-hidden="true">{EMOCIONES[emocion].cara}</span>
          <span className="sr-only">Se siente {EMOCIONES[emocion].texto}</span>
        </span>
      )}
      {conectado && (
        <button
          type="button"
          aria-label={`Cerrar el dispositivo de ${e.nombre}`}
          title="Cerrar dispositivo: el niño vuelve a elegir su perfil"
          onClick={() => void ejecutar(() => repo.cerrarDispositivo(e.id))}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-tinta-suave hover:bg-white hover:text-tinta"
        >
          <Icono nombre="salir" className="size-4" />
        </button>
      )}
    </li>
  )
}

function IconoContenido({ c, className = 'size-10 text-xl' }: { c: Contenido; className?: string }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full ${className}`} style={{ background: c.color }}>
      {c.icono}
    </span>
  )
}

// Plan de la sala, en una ventana aparte: a la izquierda la biblioteca, por
// etapas del orden sugerido; a la derecha el plan en orden, como el camino que
// recorre el niño. Guardar un plan nuevo reinicia el avance.
function EditorPlan({ sala, destino, conAvance, ejecutar, alCerrar }: { sala: Sala; destino?: string; conAvance: number; ejecutar: Ejecutar; alCerrar: () => void }) {
  const [bloques, setBloques] = useState(() => bloquesDePlan(sala.plan))
  // Abre en la etapa del último contenido del plan: lo que suele seguir está ahí.
  const [estante, setEstante] = useState<Estante>(() => {
    const ultimo = bloques.findLast((b) => 'contenido' in b)
    const c = ultimo && 'contenido' in ultimo ? contenido(ultimo.contenido) : undefined
    return c?.area ?? ESTANTES[0]
  })
  const dialogo = useDialogo<HTMLDivElement>()
  // La actividad que se está configurando: nueva, o una del plan si trae `indice`.
  const [configurando, setConfigurando] = useState<{ juegoId: string; indice?: number } | null>(null)

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar()
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [alCerrar])

  const cambiar = (i: number, b: BloquePlan) => setBloques((x) => x.map((y, k) => (k === i ? b : y)))
  const mover = (i: number, d: -1 | 1) =>
    setBloques((c) => {
      const r = [...c]
      ;[r[i], r[i + d]] = [r[i + d], r[i]]
      return r
    })
  const alternar = (id: string) =>
    setBloques((x) => (x.some((b) => 'contenido' in b && b.contenido === id) ? x.filter((b) => !('contenido' in b && b.contenido === id)) : [...x, bloqueContenido(id)]))
  const guardar = async () => {
    await ejecutar(() => repo.asignarPlan(sala.id, planDeBloques(bloques)))
    alCerrar()
  }

  const enPlan = new Set(bloques.flatMap((b) => ('contenido' in b ? [b.contenido] : [])))
  const sugerido = ordenSugerido(bloques)
  const ordenado = bloques.every((b, i) => b === sugerido[i])
  const editado = configurando?.indice !== undefined ? bloques[configurando.indice] : undefined

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-tinta/40 p-4" onClick={(e) => e.target === e.currentTarget && alCerrar()}>
      <div
        ref={dialogo}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`plan-${sala.id}`}
        className="grid max-h-[90dvh] w-full max-w-5xl gap-5 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl outline-none"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id={`plan-${sala.id}`} className="text-xl font-bold text-tinta">
              Plan de «{sala.nombre}»
            </h2>
            <p className="text-sm text-tinta-suave">Toca una ficha de la biblioteca para sumarla al camino.</p>
          </div>
          <button type="button" aria-label="Cerrar" onClick={alCerrar} className="grid size-11 place-items-center rounded-xl text-tinta-suave hover:bg-fondo">
            ✕
          </button>
        </div>

        <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <section aria-labelledby={`biblioteca-${sala.id}`} className="grid gap-3">
            <h3 id={`biblioteca-${sala.id}`} className="font-bold text-tinta">
              Biblioteca
            </h3>
            {configurando ? (
              <ConfigurarActividad
                key={`${configurando.juegoId}-${configurando.indice ?? 'nueva'}`}
                juegoId={configurando.juegoId}
                inicial={editado && 'paso' in editado ? editado.paso : undefined}
                alListo={(paso) => {
                  setBloques((x) => (configurando.indice === undefined ? [...x, { paso }] : x.map((b, k) => (k === configurando.indice ? { paso } : b))))
                  setConfigurando(null)
                }}
                alCancelar={() => setConfigurando(null)}
              />
            ) : (
              <Biblioteca estante={estante} alElegirEstante={setEstante} enPlan={enPlan} alAlternar={alternar} alConfigurar={(juegoId) => setConfigurando({ juegoId })} />
            )}
          </section>

          <section aria-labelledby={`camino-${sala.id}`} className="grid gap-3 rounded-2xl bg-fondo p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id={`camino-${sala.id}`} className="flex-1 font-bold text-tinta">
                El camino <span className="font-normal text-tinta-suave">({planDeSala(planDeBloques(bloques)).length} actividades)</span>
              </h3>
              {bloques.length > 1 &&
                (ordenado ? (
                  <span className="text-xs font-semibold text-menta-oscuro" title="El orden que sugirió el equipo PIE: las etapas 1 a 5">
                    ✓ Sigue el orden sugerido
                  </span>
                ) : (
                  <Boton variante="suave" className="min-h-9 text-xs" title="El orden que sugirió el equipo PIE: las etapas 1 a 5" onClick={() => setBloques(sugerido)}>
                    Ordenar como se sugiere
                  </Boton>
                ))}
            </div>
            {bloques.length === 0 ? (
              <p className="rounded-2xl border-2 border-dashed border-borde bg-white px-4 py-8 text-center text-sm text-tinta-suave">Aún no hay actividades. Elige una en la biblioteca.</p>
            ) : (
              <ol className="grid">
                {bloques.map((b, i) => (
                  <EstacionPlan
                    // Un contenido puede quedar en dos bloques (con otra dificultad o sin palabra): la posición desempata.
                    key={`${'contenido' in b ? b.contenido : 'paso'}-${i}`}
                    bloque={b}
                    numero={i + 1}
                    primera={i === 0}
                    ultima={i === bloques.length - 1}
                    alCambiar={(nuevo) => cambiar(i, nuevo)}
                    alMover={(d) => mover(i, d)}
                    alQuitar={() => setBloques((x) => x.filter((_, k) => k !== i))}
                    alConfigurar={'paso' in b && juegoConfigurable(b.paso.juego) ? () => setConfigurando({ juegoId: b.paso.juego, indice: i }) : undefined}
                  />
                ))}
                <li className="flex items-center gap-2.5 pt-1 text-xs font-semibold text-tinta-suave">
                  <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center text-xl">
                    🏁
                  </span>
                  {destino ? `Al terminar pasan a ${destino}` : 'Al terminar esperan a la docente'}
                </li>
              </ol>
            )}
          </section>
        </div>

        {conAvance > 0 && (
          <p className="rounded-xl bg-[#fdf1e4] px-3 py-2 text-sm font-semibold text-[#9a4d00]">
            Al guardar, {conAvance} {conAvance === 1 ? 'niño vuelve' : 'niños vuelven'} a empezar.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Boton onClick={() => void guardar()}>
            <Icono nombre="check" /> Guardar plan
          </Boton>
          <Boton variante="suave" onClick={alCerrar}>
            Cancelar
          </Boton>
        </div>
      </div>
    </div>
  )
}

// Estantes de la biblioteca: las etapas del orden sugerido (equipo PIE,
// contenido/contenidos.ts: AREAS), lo que se suma cuando se quiera y las
// actividades que configura la docente.
type Estante = Area | 'configurables'
const ESTANTES: Estante[] = [...ETAPAS, ...(Object.keys(AREAS) as Area[]).filter((a) => !AREAS[a].etapa), 'configurables']

// Fichas con solo su nombre; su resumen, a la vista con «i» (en tablet no hay tooltip).
function Biblioteca({
  estante,
  alElegirEstante,
  enPlan,
  alAlternar,
  alConfigurar,
}: {
  estante: Estante
  alElegirEstante: (e: Estante) => void
  enPlan: Set<string>
  alAlternar: (contenidoId: string) => void
  alConfigurar: (juegoId: string) => void
}) {
  const [abierta, setAbierta] = useState<string | null>(null)
  const configurables = estante === 'configurables'
  const fichas = configurables
    ? JUEGOS_CONFIGURABLES.map((j) => ({ id: j.id, titulo: j.titulo, icono: j.icono, color: j.color, resumen: undefined as string | undefined, descripcion: j.descripcion }))
    : CONTENIDOS.filter((c) => c.area === estante)

  return (
    <div className="grid gap-3">
      <div role="group" aria-label="Etapas" className="flex flex-wrap gap-1.5">
        {ESTANTES.map((e) => {
          const elegido = e === estante
          const etapa = e !== 'configurables' && AREAS[e].etapa
          const delEstante = e === 'configurables' ? [] : CONTENIDOS.filter((c) => c.area === e)
          const puestas = delEstante.filter((c) => enPlan.has(c.id)).length
          return (
            <button
              key={e}
              type="button"
              aria-pressed={elegido}
              onClick={() => {
                alElegirEstante(e)
                setAbierta(null)
              }}
              className={`flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                elegido ? 'border-marino bg-marino text-white' : 'border-borde bg-white text-tinta hover:border-menta'
              }`}
            >
              {etapa && <span className={`grid size-4.5 place-items-center rounded-full text-[10px] ${elegido ? 'bg-white text-marino' : 'bg-menta text-white'}`}>{etapa}</span>}
              {e === 'configurables' ? 'Las configuras tú' : AREAS[e].corto}
              {puestas > 0 && (
                <span className={`rounded-full px-1.5 text-[10px] ${elegido ? 'bg-white/20' : 'bg-menta-fondo text-menta-oscuro'}`} title="En el plan / total">
                  {puestas}/{delEstante.length}
                  <span className="sr-only"> en el plan</span>
                </span>
              )}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-tinta-suave">{configurables ? 'Tú eliges las letras o los temas. Se pueden poner varias veces.' : AREAS[estante].descripcion}</p>
      <ul className="grid gap-1.5">
        {fichas.map((f) => {
          const puesta = !configurables && enPlan.has(f.id)
          return (
            <li key={f.id} className={`rounded-xl border transition-colors ${puesta ? 'border-menta bg-menta-fondo' : 'border-borde bg-white'}`}>
              <div className="flex items-center">
                <button
                  type="button"
                  aria-pressed={configurables ? undefined : puesta}
                  onClick={() => (configurables ? alConfigurar(f.id) : alAlternar(f.id))}
                  className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-l-xl py-1.5 pr-1 pl-2 text-left hover:bg-menta-fondo/60"
                >
                  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full text-lg" style={{ background: f.color }}>
                    {f.icono}
                  </span>
                  <b className="min-w-0 flex-1 text-sm text-tinta">{f.titulo}</b>
                  <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full ${puesta ? 'bg-menta text-white' : 'bg-fondo text-tinta-suave'}`}>
                    <Icono nombre={puesta ? 'check' : configurables ? 'lapiz' : 'mas'} className="size-4" />
                  </span>
                </button>
                <button
                  type="button"
                  aria-expanded={abierta === f.id}
                  aria-label={`De qué trata ${f.titulo}`}
                  onClick={() => setAbierta(abierta === f.id ? null : f.id)}
                  className="grid size-11 shrink-0 place-items-center rounded-r-xl text-tinta-suave hover:text-tinta"
                >
                  <span aria-hidden="true" className="grid size-5 place-items-center rounded-full border-2 border-current font-serif text-[11px] font-bold italic">
                    i
                  </span>
                </button>
              </div>
              {abierta === f.id && <p className="px-3 pb-2.5 text-xs text-tinta-suave">{f.resumen ?? f.descripcion}</p>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Un contenido (o actividad configurada) en el camino del plan, con sus
// actividades y, plegados, la dificultad y el tema.
function EstacionPlan({
  bloque,
  numero,
  primera,
  ultima,
  alCambiar,
  alMover,
  alQuitar,
  alConfigurar,
}: {
  bloque: BloquePlan
  numero: number
  primera: boolean
  ultima: boolean
  alCambiar: (b: BloquePlan) => void
  alMover: (d: -1 | 1) => void
  alQuitar: () => void
  alConfigurar?: () => void
}) {
  const [ajustando, setAjustando] = useState(false)
  const { titulo, icono, color, resumen } = datosBloque(bloque)
  const exigencia = exigenciaDe(bloque)
  const conTema = 'contenido' in bloque && admiteTema(bloque)
  const conDibujos = usaDibujos(bloque)
  const ajustes = [
    EXIGENCIAS[exigencia ?? 'intermedio'].nombre,
    conTema && ('contenido' in bloque && bloque.tema ? TEMAS[bloque.tema].nombre : 'Todos los temas'),
    conDibujos && (sinPalabraDe(bloque) ? 'Sin palabra' : 'Con palabra'),
  ]
    .filter(Boolean)
    .join(' · ')
  const claseMini = 'grid size-9 shrink-0 place-items-center rounded-lg text-tinta-suave hover:bg-white hover:text-tinta disabled:opacity-30 disabled:hover:bg-transparent'

  return (
    <li className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-2.5">
      <span className="flex flex-col items-center">
        <span aria-hidden="true" className="relative grid size-11 shrink-0 place-items-center rounded-full border-2 border-white text-xl" style={{ background: color }}>
          {icono}
          <span className="absolute -top-1 -left-1 grid size-5 place-items-center rounded-full bg-marino text-[10px] font-bold text-white">{numero}</span>
        </span>
        <span aria-hidden="true" className={`min-h-3 flex-1 border-l-[3px] border-dotted border-nino-borde ${ultima ? 'max-h-6' : ''}`} />
      </span>
      <div className="grid min-w-0 gap-1.5 pb-4">
        <div className="flex items-center gap-0.5">
          <b className="min-w-0 flex-1 truncate text-sm text-tinta" title={titulo}>
            {titulo}
          </b>
          {alConfigurar && (
            <button type="button" className={claseMini} aria-label={`Configurar ${titulo}`} onClick={alConfigurar}>
              <Icono nombre="lapiz" className="size-4" />
            </button>
          )}
          <button type="button" className={claseMini} aria-label={`Subir ${titulo}`} disabled={primera} onClick={() => alMover(-1)}>
            ↑
          </button>
          <button type="button" className={claseMini} aria-label={`Bajar ${titulo}`} disabled={ultima} onClick={() => alMover(1)}>
            ↓
          </button>
          <button type="button" className={`${claseMini} hover:text-[#b42318]`} aria-label={`Quitar ${titulo}`} onClick={alQuitar}>
            ✕
          </button>
        </div>
        {'contenido' in bloque ? <ElegirPasos bloque={bloque} alCambiar={(pasos) => alCambiar({ ...bloque, pasos })} /> : resumen && <span className="text-xs text-tinta-suave">{resumen}</span>}
        <div>
          <button
            type="button"
            aria-expanded={ajustando}
            aria-label={`Dificultad y tema de ${titulo}: ${ajustes}`}
            onClick={() => setAjustando((x) => !x)}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-borde bg-white px-2.5 text-xs font-semibold text-tinta-suave hover:text-tinta"
          >
            {ajustes}
            <Icono nombre="derecha" className={`size-3.5 transition-transform ${ajustando ? '-rotate-90' : 'rotate-90'}`} />
          </button>
          {ajustando && (
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1.5 rounded-xl bg-white p-2">
              <ElegirDificultad valor={exigencia} alCambiar={(e) => alCambiar(conExigencia(bloque, e))} />
              {'contenido' in bloque && conTema && <ElegirTema valor={bloque.tema} alCambiar={(t) => alCambiar({ ...bloque, tema: t })} />}
              {conDibujos && <ElegirPalabra sinPalabra={sinPalabraDe(bloque)} alCambiar={(sin) => alCambiar(conSinPalabra(bloque, sin))} />}
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

// Las actividades de un contenido, en el orden en que se juegan. Tocar una
// encendida la quita; tocar una apagada la agrega al final. Así «Escucha y toca»
// puede ir al final o no ir. Siempre queda al menos una.
function ElegirPasos({ bloque, alCambiar }: { bloque: { contenido: string; pasos: number[] }; alCambiar: (pasos: number[]) => void }) {
  const c = contenido(bloque.contenido)
  if (!c || c.pasos.length < 2) return null
  const apagadas = c.pasos.map((_, k) => k + 1).filter((n) => !bloque.pasos.includes(n))
  const ficha = (n: number) => {
    const orden = bloque.pasos.indexOf(n)
    const encendida = orden >= 0
    const unica = encendida && bloque.pasos.length === 1
    return (
      <li key={n}>
        <button
          type="button"
          aria-pressed={encendida}
          disabled={unica}
          title={`${c.pasos[n - 1].titulo}. ${unica ? 'Debe quedar al menos una actividad.' : encendida ? 'Toca para quitarla.' : 'Toca para agregarla al final.'}`}
          onClick={() => alCambiar(encendida ? bloque.pasos.filter((x) => x !== n) : [...bloque.pasos, n])}
          className={`flex min-h-8 items-center gap-1 rounded-full border px-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
            encendida ? 'border-menta bg-white text-tinta hover:bg-menta-fondo' : 'border-dashed border-borde bg-transparent text-tinta-suave line-through hover:text-tinta'
          }`}
        >
          <span aria-hidden="true" className={`grid size-4 place-items-center rounded-full text-[10px] ${encendida ? 'bg-menta text-white' : 'bg-borde text-white'}`}>
            {encendida ? orden + 1 : '+'}
          </span>
          {etiquetaPaso(c, n)}
        </button>
      </li>
    )
  }
  return (
    <ol className="flex flex-wrap gap-1" aria-label={`Actividades de ${c.titulo}, en orden`}>
      {bloque.pasos.map(ficha)}
      {apagadas.map(ficha)}
    </ol>
  )
}

// Dificultad de un contenido o actividad en esta sala (intermedia si no se elige otra).
const exigenciaDe = (b: BloquePlan) => ('paso' in b ? b.paso.exigencia : b.exigencia)
const admiteTema = (b: { contenido: string; pasos: number[] }) => {
  const c = contenido(b.contenido)
  return Boolean(c && usaTema(c, b.pasos))
}
const conExigencia = (b: BloquePlan, exigencia?: Exigencia): BloquePlan => ('paso' in b ? { paso: { ...b.paso, exigencia } } : { ...b, exigencia })

// Palabra bajo el dibujo de las tarjetas de pictograma. No aplica donde no hay
// dibujos para elegir: escribir (la palabra es la respuesta) y las letras.
const sinPalabraDe = (b: BloquePlan) => Boolean('paso' in b ? b.paso.sinPalabra : b.sinPalabra)
const usaDibujos = (b: BloquePlan) => ('paso' in b ? b.paso.juego !== 'escucha-letra' : contenido(b.contenido)?.area !== 'escritura')
const conSinPalabra = (b: BloquePlan, sin: boolean): BloquePlan => {
  const valor = sin ? { sinPalabra: true as const } : {}
  if ('paso' in b) {
    const { sinPalabra: _, ...paso } = b.paso
    return { paso: { ...paso, ...valor } }
  }
  const { sinPalabra: _, ...resto } = b
  return { ...resto, ...valor }
}

function ElegirPalabra({ sinPalabra, alCambiar }: { sinPalabra: boolean; alCambiar: (sin: boolean) => void }) {
  return (
    <label
      className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-tinta-suave"
      title="Las tarjetas de pictograma muestran la palabra bajo el dibujo. Sin ella es más difícil: la palabra sale solo como ayuda después de un error."
    >
      Palabra bajo el dibujo
      <select
        value={sinPalabra ? 'sin' : ''}
        onChange={(e) => alCambiar(e.target.value === 'sin')}
        className="min-h-9 rounded-lg border border-borde bg-white px-2 text-xs font-semibold text-tinta"
      >
        <option value="">Con palabra</option>
        <option value="sin">Sin palabra (más difícil)</option>
      </select>
    </label>
  )
}

function ElegirDificultad({ valor, alCambiar }: { valor?: Exigencia; alCambiar: (e?: Exigencia) => void }) {
  return (
    <label className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-tinta-suave" title={`${EXIGENCIAS[valor ?? 'intermedio'].descripcion} ${META}`}>
      Dificultad
      <select
        value={valor ?? ''}
        onChange={(e) => alCambiar((e.target.value || undefined) as Exigencia | undefined)}
        className="min-h-9 rounded-lg border border-borde bg-white px-2 text-xs font-semibold text-tinta"
      >
        {(Object.keys(EXIGENCIAS) as Exigencia[]).map((e) => (
          <option key={e} value={e === 'intermedio' ? '' : e}>
            {EXIGENCIAS[e].nombre}
          </option>
        ))}
      </select>
    </label>
  )
}

// Tema de las palabras de un contenido: primero salen las de ese tema y, si
// no alcanzan para lo que pide la actividad, se completa con otras.
function ElegirTema({ valor, alCambiar }: { valor?: Tema; alCambiar: (t?: Tema) => void }) {
  return (
    <label className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-tinta-suave" title="Si el tema no alcanza para una actividad, se completa con otras palabras.">
      Tema de las palabras
      <select
        value={valor ?? ''}
        onChange={(e) => alCambiar((e.target.value || undefined) as Tema | undefined)}
        className="min-h-9 rounded-lg border border-borde bg-white px-2 text-xs font-semibold text-tinta"
      >
        <option value="">Todas</option>
        {TEMAS_FILTRO.map((t) => (
          <option key={t} value={t}>
            {TEMAS[t].icono} {TEMAS[t].nombre} ({palabrasDelTema(t).length})
          </option>
        ))}
      </select>
    </label>
  )
}

// Recreo: el patio con zonas de juegos (paginas/aula/Playground.tsx).
function TarjetaRecreo({ sala, dentro, datos, ejecutar, className = '' }: { sala: Sala; dentro: Estudiante[]; datos: Datos; ejecutar: Ejecutar; className?: string }) {
  const { pendiente } = useMover()
  const origenes = datos.salas.filter((s) => s.siguienteSala === sala.id).length
  return (
    <ZonaSoltar destino={sala.id} nombre={sala.nombre} className={`relative flex flex-col gap-3.5 p-4 ${className}`}>
      <EncabezadoSala sala={sala} n={dentro.length} ejecutar={ejecutar} />
      <p className="flex items-start gap-2 text-xs text-tinta-suave">
        <IconoParque className="mt-0.5 size-[1.25em] shrink-0" />
        Patio compartido: caminan con su personaje, se saludan y entran a los juegos de cada zona (dibujo, globos, música y fútbol).
      </p>
      <UltimosSaludos sala={sala} />
      <div className="grid gap-2">
        <p className={claseRotulo}>Niños ({dentro.length})</p>
        <ListaNinos sala={sala} dentro={dentro} datos={datos} ejecutar={ejecutar} vacia={origenes ? 'Aquí llegan solos al terminar.' : 'Conecta una sala a este recreo o arrastra niños aquí.'}>
          {(e) => {
            const destino = pendiente(e.id)
            return destino !== undefined ? <Conectando destino={destino} /> : <span className="text-xs text-tinta-suave">En el patio</span>
          }}
        </ListaNinos>
      </div>
    </ZonaSoltar>
  )
}

function UltimosSaludos({ sala }: { sala: Sala }) {
  const { datos: mensajes, recargar } = useConsulta(() => repo.mensajesSala(sala.id), [sala.id])
  useEffect(() => {
    const t = window.setInterval(() => !document.hidden && recargar(), REFRESCO_MS)
    return () => window.clearInterval(t)
  }, [recargar])
  if (!mensajes?.length) return null
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Últimos saludos">
      {mensajes.slice(0, 6).map((m) => (
        <li key={m.id} className="flex items-center gap-1 rounded-full bg-white py-0.5 pr-2 pl-0.5 text-sm" title={`${m.nombre} · ${new Date(m.enviadoEn).toLocaleTimeString('es-CL')}`}>
          <Avatar estudiante={m} className="size-6 text-sm" />
          <span aria-label={pictoMensaje(m.picto)?.voz}>{pictoMensaje(m.picto)?.emoji}</span>
        </li>
      ))}
    </ul>
  )
}
