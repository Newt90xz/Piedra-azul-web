import { CATEGORIAS, actividad, type Categoria } from '../contenido/actividades.ts'
import { categoriaDe, origenActividad } from '../contenido/contenidos.ts'
import type { Emocion, ResultadoActividad } from '../dominio/tipos.ts'
import { capitalizar } from './texto.ts'

export interface AvanceItem {
  item: string
  categoria: Categoria
  rondas: number
  primerIntento: number
  tasa: number
}

// RF-13: tasa de acierto al primer intento por letra, sílaba, rima o palabra.
// La categoría sale de la actividad que generó la ronda, no del texto del ítem.
// «Largas y cortas» se guarda con rótulos fijos («Más larga», «La más larga»):
// no dicen qué palabra cuesta, pero sí si al niño le cuesta comparar largos.

// Con menos rondas un solo error o acierto decide el porcentaje: no se rotula
// «Le cuesta» ni «Logrado», solo «pocas rondas».
export const MIN_RONDAS = 3
export const UMBRAL_LE_CUESTA = 0.6

export type EstadoItem = 'pocas' | 'cuesta' | 'logrado'
export const estadoItem = (a: { rondas: number; tasa: number }): EstadoItem =>
  a.rondas < MIN_RONDAS ? 'pocas' : a.tasa < UMBRAL_LE_CUESTA ? 'cuesta' : 'logrado'
export const leCuesta = (a: { rondas: number; tasa: number }) => estadoItem(a) === 'cuesta'

// Las partidas antiguas de «¿Terminan igual?» y «¿Empiezan con el mismo
// sonido?» guardaban la pareja escuchada («-SA y -PO», «M y S»), que casi
// nunca se repite. Se cuentan por la primera, como las guardan ahora.
const PAREJA = /^(-?[A-ZÑ]{1,4}) y -?[A-ZÑ]{1,4}$/
export const itemNormal = (item: string) => PAREJA.exec(item)?.[1] ?? item

const esPractica = (r: ResultadoActividad) => r.contexto?.practica ?? actividad(r.actividadId)?.practica ?? false

export function avancePorItem(resultados: ResultadoActividad[]): AvanceItem[] {
  const mapa = new Map<string, AvanceItem>()
  for (const r of resultados) {
    // En la práctica siempre se acierta al primer intento: inflaría la tasa.
    if (esPractica(r)) continue
    for (const ronda of r.rondas) {
      // La de la ronda; las partidas antiguas no la traen y se deduce del catálogo.
      // Sin categoría (cuentos, actividades desconocidas) no hay letra o sílaba que medir.
      const categoria = ronda.categoria ?? categoriaDe(r.actividadId)
      if (!categoria) continue
      const item = itemNormal(ronda.item)
      const clave = `${categoria}|${item}`
      const a = mapa.get(clave) ?? { item, categoria, rondas: 0, primerIntento: 0, tasa: 0 }
      a.rondas += 1
      if (ronda.intentos === 1) a.primerIntento += 1
      a.tasa = a.primerIntento / a.rondas
      mapa.set(clave, a)
    }
  }
  // De más difícil a más fácil; los de pocas rondas al final (aún no dicen nada).
  return [...mapa.values()].sort((x, y) => Number(x.rondas < MIN_RONDAS) - Number(y.rondas < MIN_RONDAS) || x.tasa - y.tasa)
}

// Rondas al primer intento de un grupo de partidas (sin práctica), para los
// resúmenes: «72 % de 40 rondas».
export function primerIntento(resultados: ResultadoActividad[]) {
  let rondas = 0
  let primer = 0
  for (const r of resultados) {
    if (esPractica(r)) continue
    rondas += r.rondas.length
    primer += r.rondas.filter((x) => x.intentos === 1).length
  }
  return { rondas, primer, tasa: rondas ? primer / rondas : 0 }
}

// ---------- Evolución ----------

// La ficha mira lo reciente: un niño que ya aprendió la P no debe seguir
// saliendo «Le cuesta» por errores de hace un mes. Lo anterior queda como
// referencia («antes 30 %») y el informe PDF trae todo el historial.
export const DIAS_RECIENTES = 28

export interface AvanceConEvolucion extends AvanceItem {
  // Tasa en las partidas anteriores a la ventana, si alcanzó MIN_RONDAS.
  antes?: number
}

export function corteReciente(hoy = new Date()) {
  const f = inicioDia(hoy)
  f.setDate(f.getDate() - DIAS_RECIENTES)
  return f
}

export function avanceConEvolucion(resultados: ResultadoActividad[], hoy = new Date()): AvanceConEvolucion[] {
  const corte = corteReciente(hoy)
  const recientes = resultados.filter((r) => new Date(r.fecha) >= corte)
  const anteriores = resultados.filter((r) => new Date(r.fecha) < corte)
  const antes = new Map(
    avancePorItem(anteriores)
      .filter((a) => a.rondas >= MIN_RONDAS)
      .map((a) => [`${a.categoria}|${a.item}`, a.tasa]),
  )
  return avancePorItem(recientes).map((a) => {
    const previa = antes.get(`${a.categoria}|${a.item}`)
    return previa === undefined ? a : { ...a, antes: previa }
  })
}

// Cambio que se rotula como mejora o retroceso (15 puntos): menos es ruido.
export const CAMBIO_NOTABLE = 0.15
export function tendencia(a: AvanceConEvolucion): 'sube' | 'baja' | 'igual' | undefined {
  if (a.antes === undefined || a.rondas < MIN_RONDAS) return undefined
  const d = a.tasa - a.antes
  return d >= CAMBIO_NOTABLE ? 'sube' : d <= -CAMBIO_NOTABLE ? 'baja' : 'igual'
}

// ---------- Por contenido ----------

export interface AvanceContenido {
  clave: string
  titulo: string
  icono: string
  oa: string[]
  partidas: number
  rondas: number
  primerIntento: number
  tasa: number
  // Actividades del contenido que jugó (sus títulos cortos), en orden.
  actividades: string[]
  ultima: string
}

// Partidas agrupadas por el contenido (o la actividad configurable) que las
// generó, con sus OA: lo que la docente reporta a PIE o al apoderado.
export function avancePorContenido(resultados: ResultadoActividad[]): AvanceContenido[] {
  const mapa = new Map<string, AvanceContenido>()
  // Números de actividad jugados por contenido, para listarlas en orden.
  const numeros = new Map<string, Set<number>>()
  for (const r of resultados) {
    if (esPractica(r)) continue
    const origen = origenActividad(r.actividadId)
    if (!origen) continue
    const g = mapa.get(origen.clave) ?? {
      clave: origen.clave,
      titulo: origen.titulo,
      icono: origen.icono,
      oa: origen.oa,
      partidas: 0,
      rondas: 0,
      primerIntento: 0,
      tasa: 0,
      actividades: [],
      ultima: r.fecha,
    }
    g.partidas += 1
    g.rondas += r.rondas.length
    g.primerIntento += r.rondas.filter((x) => x.intentos === 1).length
    g.tasa = g.rondas ? g.primerIntento / g.rondas : 0
    if (new Date(r.fecha) > new Date(g.ultima)) g.ultima = r.fecha
    const jugadas = numeros.get(origen.clave) ?? new Set<number>()
    if (origen.numero !== undefined && !jugadas.has(origen.numero)) {
      jugadas.add(origen.numero)
      numeros.set(origen.clave, jugadas)
      g.actividades = [...jugadas].sort((a, b) => a - b).map((n) => origen.actividadDe(n))
    }
    mapa.set(origen.clave, g)
  }
  return [...mapa.values()].sort((a, b) => new Date(b.ultima).getTime() - new Date(a.ultima).getTime())
}

// Los ítems agrupados por categoría, en el orden de CATEGORIAS y sin grupos vacíos.
// Dentro de cada grupo se respeta el orden recibido (de más difícil a más fácil).
export function porCategoria<T extends AvanceItem>(items: T[]) {
  return (Object.keys(CATEGORIAS) as Categoria[])
    .map((categoria) => ({ categoria, titulo: CATEGORIAS[categoria], items: items.filter((a) => a.categoria === categoria) }))
    .filter((g) => g.items.length > 0)
}

// Detalle de un ítem (palabra, sílaba o sonido) al tocarlo en el avance: qué
// respondió el niño cuando se equivocó y cómo le fue en cada ronda.
export interface DetalleItem {
  rondas: number
  primerIntento: number
  // Última respuesta equivocada de cada ronda, de la más repetida a la menos.
  errores: { respuesta: string; veces: number }[]
  // Rondas de ese ítem, de la más reciente a la más antigua.
  historial: { fecha: string; actividadId: string; estudianteId: string; intentos: number; error?: string; revelada?: boolean }[]
}

// Lo que respondió el niño, para leerlo: en el conteo de sílabas y de palabras
// el error es un número («3» → «3 sílabas»); en «marca con una X», un resumen
// («2 mal, 1 faltan»); las partidas antiguas de sí/no guardaban el emoji del botón.
export function respuestaLegible(r: string, categoria?: Categoria) {
  if (/^\d+$/.test(r)) {
    const uno = r === '1'
    if (categoria === 'conteo') return `${r} ${uno ? 'sílaba' : 'sílabas'}`
    if (categoria === 'oraciones') return `${r} ${uno ? 'palabra' : 'palabras'}`
  }
  if (r === '👍') return 'Sí'
  if (r === '👎') return 'No'
  const marcar = /^(\d+) mal, (\d+) faltan$/.exec(r)
  if (marcar) {
    const [mal, faltan] = [Number(marcar[1]), Number(marcar[2])]
    const partes = [
      mal > 0 && `marcó ${mal} que no ${mal === 1 ? 'iba' : 'iban'}`,
      faltan > 0 && `le ${faltan === 1 ? 'faltó' : 'faltaron'} ${faltan}`,
    ].filter(Boolean)
    return capitalizar(partes.join(' y ') || r)
  }
  return capitalizar(r)
}

export function detalleItem(resultados: ResultadoActividad[], categoria: Categoria, item: string): DetalleItem {
  const historial: DetalleItem['historial'] = []
  for (const r of resultados) {
    if (esPractica(r)) continue
    for (const ronda of r.rondas) {
      if (itemNormal(ronda.item) !== item || (ronda.categoria ?? categoriaDe(r.actividadId)) !== categoria) continue
      historial.push({
        fecha: r.fecha,
        actividadId: r.actividadId,
        estudianteId: r.estudianteId,
        intentos: ronda.intentos,
        error: ronda.error,
        revelada: ronda.revelada,
      })
    }
  }
  historial.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
  const veces = new Map<string, number>()
  for (const h of historial) if (h.error) veces.set(h.error, (veces.get(h.error) ?? 0) + 1)
  return {
    rondas: historial.length,
    primerIntento: historial.filter((h) => h.intentos === 1).length,
    errores: [...veces].map(([respuesta, n]) => ({ respuesta, veces: n })).sort((a, b) => b.veces - a.veces),
    historial,
  }
}

export function inicioDia(d = new Date()) {
  const f = new Date(d)
  f.setHours(0, 0, 0, 0)
  return f
}

export function inicioSemana(d = new Date()) {
  const f = inicioDia(d)
  f.setDate(f.getDate() - ((f.getDay() + 6) % 7))
  return f
}

// Se compara como fecha y no como texto: el servidor puede devolver otro huso
// u otro formato ("+00:00" en vez de "Z").
export function deEstaSemana<T extends { fecha: string }>(filas: T[], hoy = new Date()) {
  const desde = inicioSemana(hoy)
  return filas.filter((f) => new Date(f.fecha) >= desde)
}

export const EMOCIONES: Record<Emocion, { cara: string; texto: string; color: string }> = {
  alegria: { cara: '😄', texto: 'Feliz', color: '#ffe58a' },
  calma: { cara: '😌', texto: 'Tranquilo', color: '#bfe8d2' },
  tristeza: { cara: '😢', texto: 'Triste', color: '#bcd8f5' },
  enojo: { cara: '😠', texto: 'Enojado', color: '#f6b5b5' },
}

export const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })

export const minutos = (ms: number) => Math.max(1, Math.round(ms / 60000))
