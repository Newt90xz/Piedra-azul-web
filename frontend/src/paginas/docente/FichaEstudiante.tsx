import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSesion } from '../../app/Sesion.tsx'
import { OA, nombreActividad, type CodigoOA } from '../../contenido/contenidos.ts'
import { repo } from '../../datos/index.ts'
import {
  DIAS_RECIENTES,
  EMOCIONES,
  MIN_RONDAS,
  avanceConEvolucion,
  avancePorContenido,
  corteReciente,
  deEstaSemana,
  estadoItem,
  fechaCorta,
  minutos,
  porCategoria,
  primerIntento,
  tendencia,
} from '../../lib/avance.ts'
import { enQueVa, type EnQueVa } from '../../lib/clase.ts'
import { capitalizar } from '../../lib/texto.ts'
import { useConsulta } from '../../lib/useConsulta.ts'
import { Avatar } from '../../ui/Avatar.tsx'
import { Antetitulo, AvisoError, Boton, BotonEnlace, Encabezado, Tarjeta, claseEntrada } from '../../ui/aula.tsx'
import { BotonInforme } from './BotonInforme.tsx'
import { SeccionClave } from './Claves.tsx'
import { DetalleItem } from './DetalleItem.tsx'
import { FormEstudiante } from './FormEstudiante.tsx'

const PESTANAS = [
  { id: 'avance', texto: 'Avance' },
  { id: 'perfil', texto: 'Perfil y apoyos' },
  { id: 'observaciones', texto: 'Observaciones' },
] as const

export function NuevoEstudiante() {
  const { cursoId } = useSesion()
  const navegar = useNavigate()
  return (
    <>
      <BotonEnlace to="/docente/estudiantes" variante="suave" className="mb-5">← Volver a estudiantes</BotonEnlace>
      <Encabezado antetitulo="Estudiantes / Nuevo" titulo="Añadir estudiante" />
      <FormEstudiante
        cursoId={cursoId}
        alGuardar={async (datos) => {
          const e = await repo.guardarEstudiante(datos)
          navegar(`/docente/estudiantes/${e.id}?pestana=perfil`, { replace: true })
        }}
      />
    </>
  )
}

export default function FichaEstudiante() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const pestana = params.get('pestana') ?? 'avance'
  const { cursoId } = useSesion()
  const navegar = useNavigate()
  const [falloSala, setFalloSala] = useState(false)
  const { datos: estudiante, error, recargar } = useConsulta(() => repo.obtenerEstudiante(id), [id])
  const { datos: enSala, recargar: recargarSala } = useConsulta(async () => {
    const [miembros, salas, progreso] = await Promise.all([repo.listarMiembros(cursoId), repo.listarSalas(cursoId), repo.listarProgreso(cursoId)])
    const miembro = miembros.find((m) => m.estudianteId === id)
    const sala = (miembro && salas.find((x) => x.id === miembro.salaId)) ?? null
    return sala && { sala, progreso: progreso.find((p) => p.estudianteId === id) }
  }, [id, cursoId])
  const sala = enSala?.sala

  if (error && !estudiante) return <AvisoError alReintentar={recargar} />
  if (estudiante === undefined) return null
  if (estudiante === null) return <p>No se encontró el estudiante. <Link to="/docente/estudiantes" className="underline">Volver</Link></p>

  return (
    <>
      <BotonEnlace to="/docente/estudiantes" variante="suave" className="mb-5">← Volver a estudiantes</BotonEnlace>
      <div className="mb-6 flex flex-wrap items-center gap-5">
        <Avatar estudiante={estudiante} className="size-20 text-5xl" />
        <div className="min-w-0 flex-1">
          <Antetitulo>Ficha del estudiante</Antetitulo>
          <h1 className="text-3xl font-bold tracking-tight">{estudiante.nombre}</h1>
          <p className="text-tinta-suave">
            {estudiante.monedas} monedas{!estudiante.activo && ' · Desactivado'}
          </p>
          {sala && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-menta-oscuro">
              <span className="size-2.5 rounded-full bg-menta" aria-hidden="true" />
              En la sala «{sala.nombre}»
              <Boton
                variante="suave"
                onClick={async () => {
                  setFalloSala(false)
                  await repo.desconectarEstudiante(id).catch(() => setFalloSala(true))
                  recargarSala()
                }}
              >
                Sacar de la sala
              </Boton>
              {falloSala && <span role="alert" className="text-[#b42318]">No se pudo sacar. Intenta otra vez.</span>}
            </p>
          )}
          {enSala && <EnQueVaAhora estado={enQueVa(enSala.sala, enSala.progreso, estudiante)} />}
        </div>
        <BotonInforme estudiante={estudiante} />
      </div>

      <div role="tablist" aria-label="Secciones de la ficha" className="mb-6 flex gap-2 border-b border-borde">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={pestana === p.id}
            onClick={() => setParams({ pestana: p.id }, { replace: true })}
            className={`-mb-px border-b-3 px-4 py-2.5 font-semibold ${pestana === p.id ? 'border-menta text-tinta' : 'border-transparent text-tinta-suave hover:text-tinta'}`}
          >
            {p.texto}
          </button>
        ))}
      </div>

      {pestana === 'avance' && <Avance estudianteId={id} />}
      {pestana === 'perfil' && (
        <>
          <SeccionClave estudianteId={id} nombre={estudiante.nombre} />
          <FormEstudiante
            inicial={estudiante}
            cursoId={cursoId}
            alGuardar={async (e) => {
              await repo.guardarEstudiante(e)
              recargar()
            }}
          />
          <ZonaEliminar nombre={estudiante.nombre} alEliminar={async () => {
            await repo.eliminarEstudiante(id)
            navegar('/docente/estudiantes', { replace: true })
          }} />
        </>
      )}
      {pestana === 'observaciones' && <Observaciones estudianteId={id} />}
    </>
  )
}

// Lo mismo que se ve de este niño en Salas: en qué actividad va, en qué intento
// y con qué dificultad. Solo lectura.
function EnQueVaAhora({ estado }: { estado: EnQueVa }) {
  if (estado.tipo === 'recreo') return <p className="mt-1 text-sm text-tinta-suave">Está en el recreo.</p>
  if (estado.tipo === 'sin-plan') return <p className="mt-1 text-sm text-tinta-suave">La sala aún no tiene actividades.</p>
  if (estado.tipo === 'termino')
    return <p className="mt-1 text-sm font-semibold text-menta-oscuro">✓ Terminó las actividades de la sala{estado.pasa ? ' y pasa a la siguiente.' : '; espera la siguiente sala.'}</p>
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-tinta-suave">
      <span>
        Va en <b className="text-tinta">{estado.contenido} · {estado.actividad}</b> (actividad {estado.numero} de {estado.total})
      </span>
      {estado.intento > 1 && <span>· intento {estado.intento}</span>}
      <span>
        · Dificultad {estado.dificultad}
        {estado.dificultadPropia ? ' (fijada para este estudiante)' : ' (la de la sala)'}
      </span>
      {estado.necesitaAyuda && <b className="rounded-full bg-[#fdf1e4] px-2 text-[#9a4d00]">🙋 Necesita apoyo</b>}
    </p>
  )
}

const FLECHA = { sube: '↑', baja: '↓', igual: '=' } as const

function Avance({ estudianteId }: { estudianteId: string }) {
  // Ítem abierto («categoria|item»): muestra con qué se confundió y sus últimas rondas.
  const [abierto, setAbierto] = useState<string | null>(null)
  // Categorías en que la docente desplegó los ítems de pocas rondas.
  const [conPocas, setConPocas] = useState<Set<string>>(() => new Set())
  const { datos, error, recargar } = useConsulta(
    async () => {
      const [resultados, emociones] = await Promise.all([repo.listarResultados({ estudianteId }), repo.listarEmociones(estudianteId)])
      return { resultados, emociones }
    },
    [estudianteId],
  )
  if (error) return <AvisoError alReintentar={recargar} />
  if (!datos) return null
  const items = avanceConEvolucion(datos.resultados)
  const soloAntiguas = items.length === 0 && datos.resultados.length > 0
  // El detalle de un ítem cuenta las mismas rondas que su porcentaje.
  const corte = corteReciente()
  const recientes = datos.resultados.filter((r) => new Date(r.fecha) >= corte)
  const semana = deEstaSemana(datos.resultados)
  const resumenSemana = primerIntento(semana)
  const contenidos = avancePorContenido(datos.resultados)

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      {/* Arriba: es lo primero que la docente quiere ver al abrir la ficha. */}
      <Tarjeta className="lg:col-span-2">
        <h2 className="text-lg font-bold">¿Cómo llegó a la sesión?</h2>
        {datos.emociones.length === 0 ? (
          <p className="mt-2 text-tinta-suave">Aún no registra emociones.</p>
        ) : (
          <ul className="mt-4 flex flex-wrap gap-2">
            {datos.emociones.slice(0, 8).map((e) => (
              <li key={e.id} className="flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm" style={{ background: EMOCIONES[e.emocion].color }}>
                <span aria-hidden="true">{EMOCIONES[e.emocion].cara}</span>
                {EMOCIONES[e.emocion].texto} · {fechaCorta(e.fecha)}
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta>
        <h2 className="text-lg font-bold">Avance por categoría</h2>
        <p className="mb-5 text-sm text-tinta-suave">
          Últimas {DIAS_RECIENTES / 7} semanas: % de rondas resueltas al primer intento, de lo más difícil a lo más fácil. Con menos de {MIN_RONDAS} rondas aún no se
          sabe si le cuesta. Toca una palabra, sílaba o sonido para ver con qué se confunde.
        </p>
        {items.length === 0 && (
          <p className="text-tinta-suave">
            {soloAntiguas ? `No jugó en las últimas ${DIAS_RECIENTES / 7} semanas. El informe PDF trae todo su historial.` : 'Todavía no hay partidas registradas.'}
          </p>
        )}
        {/* Columnas compartidas (subgrid) por todos los grupos: la del ítem toma el
            ancho del más largo («La más larga», «unicornio») y las barras quedan
            alineadas. En pantallas angostas «Le cuesta» baja de línea antes que partir palabras. */}
        <div className="grid grid-cols-[minmax(5.5rem,max-content)_minmax(4rem,1fr)_auto] gap-x-3 gap-y-5">
          {porCategoria(items).map((g) => {
            // Los de pocas rondas (van al final) quedan plegados: aún no dicen nada.
            const pocas = g.items.filter((a) => estadoItem(a) === 'pocas').length
            const verPocas = conPocas.has(g.categoria)
            const visibles = verPocas ? g.items : g.items.filter((a) => estadoItem(a) !== 'pocas')
            return (
              <section key={g.categoria} aria-labelledby={`avance-${g.categoria}`} className="col-span-3 grid grid-cols-subgrid gap-y-3">
                <h3 id={`avance-${g.categoria}`} className="col-span-3 text-sm font-bold text-tinta-suave">
                  {g.titulo}
                </h3>
                <ul className="col-span-3 grid grid-cols-subgrid items-center gap-y-3">
                  {visibles.map((a) => {
                    const estado = estadoItem(a)
                    const cuesta = estado === 'cuesta'
                    const cambio = tendencia(a)
                    const clave = `${a.categoria}|${a.item}`
                    const verDetalle = abierto === clave
                    return (
                      <li key={a.item} className="col-span-3 grid grid-cols-subgrid items-center gap-y-2">
                        <button
                          type="button"
                          aria-expanded={verDetalle}
                          onClick={() => setAbierto(verDetalle ? null : clave)}
                          className={`max-w-44 rounded-lg text-left font-escolar font-bold break-words underline decoration-borde decoration-2 underline-offset-4 hover:decoration-menta ${a.item.length > 3 ? 'text-lg leading-tight' : 'text-2xl'}`}
                        >
                          {capitalizar(a.item)}
                        </button>
                        <span className="h-3.5 overflow-hidden rounded-full bg-fondo" aria-hidden="true">
                          <span
                            className={`block h-full rounded-full ${cuesta ? 'bg-[#e8a35c]' : estado === 'pocas' ? 'bg-borde' : 'bg-menta'}`}
                            style={{ width: `${Math.max(4, a.tasa * 100)}%` }}
                          />
                        </span>
                        <span className="text-sm">
                          <span className="whitespace-nowrap">
                            <b>{Math.round(a.tasa * 100)}%</b> <span className="text-tinta-suave">de {a.rondas}</span>
                          </span>
                          {cuesta && (
                            <span className="ml-1 inline-block rounded-md bg-[#fdf1e4] px-1.5 py-0.5 text-xs font-bold whitespace-nowrap text-[#9a4d00]">Le cuesta</span>
                          )}
                          {estado === 'pocas' && <span className="ml-1 inline-block text-xs whitespace-nowrap text-tinta-suave">pocas rondas</span>}
                          {cambio && a.antes !== undefined && (
                            <span
                              className={`ml-1 inline-block text-xs font-semibold whitespace-nowrap ${cambio === 'sube' ? 'text-menta-oscuro' : cambio === 'baja' ? 'text-[#9a4d00]' : 'text-tinta-suave'}`}
                              title={`Antes de las últimas ${DIAS_RECIENTES / 7} semanas: ${Math.round(a.antes * 100)} %`}
                            >
                              {FLECHA[cambio]} antes {Math.round(a.antes * 100)}%
                            </span>
                          )}
                        </span>
                        {verDetalle && (
                          <div className="col-span-3">
                            <DetalleItem resultados={recientes} item={a} />
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {pocas > 0 && (
                  <button
                    type="button"
                    aria-expanded={verPocas}
                    onClick={() =>
                      setConPocas((s) => {
                        const n = new Set(s)
                        if (verPocas) n.delete(g.categoria)
                        else n.add(g.categoria)
                        return n
                      })
                    }
                    className="col-span-3 justify-self-start rounded-lg text-sm font-semibold text-tinta-suave underline decoration-borde underline-offset-4 hover:text-tinta"
                  >
                    {verPocas ? 'Ocultar los de pocas rondas' : `${pocas} más con menos de ${MIN_RONDAS} rondas`}
                  </button>
                )}
              </section>
            )
          })}
        </div>
      </Tarjeta>

      <div className="grid content-start gap-6">
        <Tarjeta>
          <h2 className="text-lg font-bold">Esta semana</h2>
          <p className="mt-1 text-tinta-suave">
            {semana.length === 0 ? (
              'Aún no juega esta semana.'
            ) : (
              <>
                <b className="text-tinta">{semana.length}</b> {semana.length === 1 ? 'partida' : 'partidas'} ·{' '}
                <b className="text-tinta">{minutos(semana.reduce((s, r) => s + r.duracionMs, 0))}</b> min
                {resumenSemana.rondas > 0 && (
                  <>
                    {' '}
                    · <b className="text-tinta">{Math.round(resumenSemana.tasa * 100)}%</b> de {resumenSemana.rondas} rondas al primer intento
                  </>
                )}
              </>
            )}
          </p>
          <h3 className="mt-5 text-sm font-bold text-tinta-suave">Últimas partidas</h3>
          {datos.resultados.length === 0 && <p className="mt-2 text-sm text-tinta-suave">Sin partidas.</p>}
          <ul className="mt-2 grid gap-2">
            {datos.resultados.slice(0, 6).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-fondo px-3 py-2 text-sm">
                <span className="truncate">
                  <b>{nombreActividad(r.actividadId)}</b>
                  <span className="block text-tinta-suave">{fechaCorta(r.fecha)} · {minutos(r.duracionMs)} min</span>
                </span>
                <span aria-label={`${r.estrellas} de 3 estrellas`} className="shrink-0 tracking-tight">
                  {'★'.repeat(r.estrellas)}
                  <span className="text-borde">{'★'.repeat(3 - r.estrellas)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Tarjeta>

        <Tarjeta>
          <h2 className="text-lg font-bold">Por contenido</h2>
          <p className="mb-4 text-sm text-tinta-suave">Todo su historial, con los objetivos de aprendizaje (OA) que trabaja cada contenido.</p>
          {contenidos.length === 0 && <p className="text-sm text-tinta-suave">Todavía no hay partidas de los contenidos actuales.</p>}
          <ul className="grid gap-3">
            {contenidos.map((c) => (
              <li key={c.clave} className="rounded-xl bg-fondo px-3 py-2 text-sm">
                <span className="flex items-start justify-between gap-2">
                  <b className="text-tinta">
                    <span aria-hidden="true">{c.icono}</span> {c.titulo}
                  </b>
                  <span className="shrink-0 whitespace-nowrap">
                    <b>{Math.round(c.tasa * 100)}%</b> <span className="text-tinta-suave">de {c.rondas}</span>
                  </span>
                </span>
                <span className="mt-0.5 block text-tinta-suave">
                  {c.oa.map((o) => (
                    <abbr key={o} title={OA[o as CodigoOA] ?? o} className="mr-1.5 font-semibold no-underline">
                      {o}
                    </abbr>
                  ))}
                  · {c.partidas} {c.partidas === 1 ? 'partida' : 'partidas'} · última {fechaCorta(c.ultima)}
                </span>
                {c.actividades.length > 0 && <span className="mt-0.5 block text-xs text-tinta-suave">Jugó: {c.actividades.join(', ')}</span>}
              </li>
            ))}
          </ul>
        </Tarjeta>
      </div>
    </div>
  )
}

function ZonaEliminar({ nombre, alEliminar }: { nombre: string; alEliminar: () => Promise<void> }) {
  const [confirmar, setConfirmar] = useState(false)
  const [error, setError] = useState(false)
  return (
    <Tarjeta className="mt-6 border-[#f0c9c4]">
      <h2 className="text-lg font-bold text-[#b42318]">Eliminar perfil</h2>
      <p className="mt-1 text-tinta-suave">
        Borra a {nombre} y todo su historial: partidas, emociones y observaciones. No se puede deshacer. Si solo quieres que no aparezca en las salas, desactívalo arriba.
      </p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-[#b42318]">No se pudo eliminar. Intenta otra vez.</p>}
      {confirmar ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="font-semibold">¿Seguro que quieres eliminar a {nombre}?</span>
          <Boton
            variante="secundario"
            onClick={() => {
              setError(false)
              alEliminar().catch(() => setError(true))
            }}
          >
            Sí, eliminar
          </Boton>
          <Boton variante="suave" onClick={() => setConfirmar(false)}>Cancelar</Boton>
        </div>
      ) : (
        <Boton variante="suave" className="mt-4" onClick={() => setConfirmar(true)}>Eliminar perfil</Boton>
      )}
    </Tarjeta>
  )
}

function Observaciones({ estudianteId }: { estudianteId: string }) {
  const [texto, setTexto] = useState('')
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null)
  const [borrando, setBorrando] = useState<string | null>(null)
  const [fallo, setFallo] = useState(false)
  const { datos, error, recargar } = useConsulta(() => repo.listarObservaciones(estudianteId), [estudianteId])

  const ejecutar = async (accion: () => Promise<void>) => {
    setFallo(false)
    try {
      await accion()
    } catch {
      setFallo(true)
    }
    recargar()
  }

  const agregar = () => {
    if (!texto.trim()) return
    void ejecutar(async () => {
      await repo.agregarObservacion(estudianteId, texto.trim())
      setTexto('')
    })
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Tarjeta>
        <h2 className="text-lg font-bold">Nueva observación</h2>
        <label className="mt-3 block">
          <span className="sr-only">Observación</span>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} className={claseEntrada} placeholder="Ej.: practicar la R con canciones y rimas." />
        </label>
        <Boton onClick={agregar} className="mt-3">Guardar observación</Boton>
      </Tarjeta>
      <Tarjeta>
        <h2 className="text-lg font-bold">Historial</h2>
        {error && (
          <p className="mt-2 text-sm text-[#b42318]">
            No se pudo cargar el historial.{' '}
            <button onClick={recargar} className="font-semibold underline">Reintentar</button>
          </p>
        )}
        {fallo && <p role="alert" className="mt-2 text-sm font-semibold text-[#b42318]">No se pudo completar la acción. Intenta otra vez.</p>}
        {datos?.length === 0 && <p className="mt-2 text-tinta-suave">Sin observaciones todavía.</p>}
        <ul className="mt-3 grid gap-3">
          {datos?.map((o) => (
            <li key={o.id} className="rounded-xl bg-fondo px-4 py-3">
              {editando?.id === o.id ? (
                <>
                  <label>
                    <span className="sr-only">Editar observación</span>
                    <textarea
                      value={editando.texto}
                      onChange={(e) => setEditando({ id: o.id, texto: e.target.value })}
                      rows={3}
                      className={claseEntrada}
                      autoFocus
                    />
                  </label>
                  <div className="mt-2 flex gap-2">
                    <Boton
                      disabled={!editando.texto.trim()}
                      onClick={() =>
                        void ejecutar(async () => {
                          await repo.actualizarObservacion(o.id, editando.texto.trim())
                          setEditando(null)
                        })
                      }
                    >
                      Guardar cambios
                    </Boton>
                    <Boton variante="suave" onClick={() => setEditando(null)}>Cancelar</Boton>
                  </div>
                </>
              ) : (
                <>
                  <p>{o.texto}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="mr-auto text-xs text-tinta-suave">{fechaCorta(o.fecha)}</span>
                    {borrando === o.id ? (
                      <>
                        <span className="text-sm font-semibold">¿Borrar?</span>
                        <Boton
                          variante="secundario"
                          onClick={() =>
                            void ejecutar(async () => {
                              await repo.eliminarObservacion(o.id)
                              setBorrando(null)
                            })
                          }
                        >
                          Sí, borrar
                        </Boton>
                        <Boton variante="suave" onClick={() => setBorrando(null)}>No</Boton>
                      </>
                    ) : (
                      <>
                        <Boton variante="suave" onClick={() => setEditando({ id: o.id, texto: o.texto })}>Editar</Boton>
                        <Boton variante="suave" onClick={() => setBorrando(o.id)}>Borrar</Boton>
                      </>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </Tarjeta>
    </div>
  )
}
