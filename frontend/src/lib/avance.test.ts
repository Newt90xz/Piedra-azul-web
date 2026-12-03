import { describe, expect, it } from 'vitest'
import type { ResultadoActividad } from '../dominio/tipos.ts'
import {
  MIN_RONDAS,
  avanceConEvolucion,
  avancePorContenido,
  avancePorItem,
  deEstaSemana,
  detalleItem,
  estadoItem,
  inicioSemana,
  itemNormal,
  leCuesta,
  porCategoria,
  primerIntento,
  respuestaLegible,
  tendencia,
} from './avance.ts'

const resultado = (actividadId: string, rondas: [item: string, intentos: number][]): ResultadoActividad => ({
  id: crypto.randomUUID(),
  estudianteId: 'e1',
  actividadId,
  fecha: '2026-10-20T12:00:00Z',
  duracionMs: 60_000,
  estrellas: 3,
  monedas: 10,
  rondas: rondas.map(([item, intentos]) => ({ item, intentos, acertada: intentos < 3 })),
})

describe('avancePorItem', () => {
  it('calcula la tasa al primer intento y ordena de más difícil a más fácil', () => {
    const items = avancePorItem([resultado('caza-letras', [['P', 2], ['P', 1], ['M', 1]])])
    expect(items).toEqual([
      { item: 'P', categoria: 'letras', rondas: 2, primerIntento: 1, tasa: 0.5 },
      { item: 'M', categoria: 'letras', rondas: 1, primerIntento: 1, tasa: 1 },
    ])
  })

  it('ignora la práctica, donde siempre se acierta al primer intento', () => {
    const items = avancePorItem([
      resultado('caza-letras', [['P', 2]]),
      resultado('explorar-sonido', [['P', 1], ['P', 1], ['P', 1]]),
      resultado('choque-sonidos', [['PA', 1]]),
    ])
    expect(items).toEqual([{ item: 'P', categoria: 'letras', rondas: 1, primerIntento: 0, tasa: 0 }])
  })

  it('ignora las preguntas de comprensión del cuento y las actividades desconocidas', () => {
    expect(avancePorItem([resultado('cuento-tito', [['comprension', 1]]), resultado('no-existe', [['X', 2]])])).toEqual([])
  })

  it('toma la categoría de la actividad, no del texto del ítem', () => {
    const items = avancePorItem([
      resultado('vocales-2', [['A', 2]]),
      resultado('silabas-m-1', [['MA', 2]]),
      resultado('rimas-3', [['-TO', 2]]),
      resultado('aplausos', [['elefante', 2]]),
      resultado('constructor', [['mano', 2]]),
    ])
    expect(Object.fromEntries(items.map((a) => [a.item, a.categoria]))).toEqual({
      A: 'letras',
      MA: 'silabas',
      '-TO': 'rimas',
      elefante: 'conteo',
      mano: 'palabras',
    })
  })
})

describe('porCategoria', () => {
  it('agrupa en orden fijo, sin grupos vacíos, y conserva el orden de dificultad', () => {
    const grupos = porCategoria(
      avancePorItem([
        resultado('rimas-1', [['-TO', 2]]),
        resultado('caza-letras', [['P', 1], ['M', 2], ['M', 2]]),
      ]),
    )
    expect(grupos.map((g) => [g.titulo, g.items.map((a) => a.item)])).toEqual([
      ['Vocales y letras', ['M', 'P']],
      ['Rimas', ['-TO']],
    ])
  })
})

describe('deEstaSemana', () => {
  const miercoles = new Date(2026, 9, 21, 15)

  it('la semana parte el lunes a medianoche, también si hoy es domingo', () => {
    const lunes = inicioSemana(miercoles)
    expect([lunes.getDay(), lunes.getDate(), lunes.getHours()]).toEqual([1, 19, 0])
    expect(inicioSemana(new Date(2026, 9, 25, 20)).getTime()).toBe(lunes.getTime())
  })

  it('compara como fecha aunque el servidor no use el formato de toISOString', () => {
    const lunes = inicioSemana(miercoles)
    // PostgREST devuelve "+00:00" y no "Z": como texto quedaba antes del lunes.
    const justoElLunes = { fecha: lunes.toISOString().replace('.000Z', '+00:00') }
    const domingoAnterior = { fecha: new Date(lunes.getTime() - 1000).toISOString() }
    expect(deEstaSemana([justoElLunes, domingoAnterior], miercoles)).toEqual([justoElLunes])
  })
})

describe('rótulos de «Largas y cortas»', () => {
  it('se muestran en «Conteo de sílabas»: dicen si le cuesta comparar largos', () => {
    const items = avancePorItem([resultado('largas-cortas-1', [['Más larga', 2], ['Más larga', 1], ['Más larga', 2]])])
    expect(items).toEqual([{ item: 'Más larga', categoria: 'conteo', rondas: 3, primerIntento: 1, tasa: 1 / 3 }])
  })
})

describe('mínimo de rondas', () => {
  it('con menos de 3 rondas no se rotula «Le cuesta» ni «Logrado»', () => {
    expect(estadoItem({ rondas: 1, tasa: 0 })).toBe('pocas')
    expect(estadoItem({ rondas: 2, tasa: 1 })).toBe('pocas')
    expect(estadoItem({ rondas: MIN_RONDAS, tasa: 0.5 })).toBe('cuesta')
    expect(estadoItem({ rondas: MIN_RONDAS, tasa: 0.6 })).toBe('logrado')
    expect(leCuesta({ rondas: 1, tasa: 0 })).toBe(false)
  })

  it('los de pocas rondas van al final aunque su porcentaje sea más bajo', () => {
    const items = avancePorItem([resultado('caza-letras', [['P', 2], ['M', 2], ['M', 1], ['M', 1]])])
    expect(items.map((a) => a.item)).toEqual(['M', 'P'])
  })
})

describe('parejas de las partidas antiguas de sí o no', () => {
  it('«-SA y -PO» se cuenta como «-SA» y «M y S» como «M»', () => {
    const items = avancePorItem([
      resultado('rimas-3', [['-SA y -PO', 2], ['-SA y -TO', 1], ['-SA', 1]]),
      resultado('escucho-2', [['M y S', 1], ['M y M', 2]]),
    ])
    expect(items.map((a) => [a.item, a.rondas])).toEqual([
      ['-SA', 3],
      ['M', 2],
    ])
    expect(detalleItem([resultado('rimas-3', [['-SA y -PO', 2]])], 'rimas', '-SA').rondas).toBe(1)
  })

  it('no toca otros ítems con «y»', () => {
    expect(itemNormal('Palabra y dibujo')).toBe('Palabra y dibujo')
    expect(itemNormal('La más larga')).toBe('La más larga')
  })
})

describe('respuestaLegible', () => {
  it('lee números, emoji de sí o no y el resumen de «marca con una X»', () => {
    expect(respuestaLegible('3', 'conteo')).toBe('3 sílabas')
    expect(respuestaLegible('1', 'oraciones')).toBe('1 palabra')
    expect(respuestaLegible('4', 'oraciones')).toBe('4 palabras')
    expect(respuestaLegible('👍')).toBe('Sí')
    expect(respuestaLegible('👎')).toBe('No')
    expect(respuestaLegible('2 mal, 1 faltan', 'vocabulario')).toBe('Marcó 2 que no iban y le faltó 1')
    expect(respuestaLegible('0 mal, 3 faltan', 'vocabulario')).toBe('Le faltaron 3')
    expect(respuestaLegible('mano', 'palabras')).toBe('Mano')
  })
})

describe('evolución', () => {
  const hoy = new Date(2026, 11, 3, 12)
  const en = (dias: number, r: ResultadoActividad) => ({ ...r, fecha: new Date(hoy.getTime() - dias * 86_400_000).toISOString() })

  it('mira solo lo reciente y compara con lo anterior si tuvo rondas suficientes', () => {
    const items = avanceConEvolucion(
      [
        en(40, resultado('caza-letras', [['P', 2], ['P', 2], ['P', 2], ['M', 2]])),
        en(2, resultado('caza-letras', [['P', 1], ['P', 1], ['P', 1], ['M', 1]])),
      ],
      hoy,
    )
    expect(items.find((a) => a.item === 'P')).toMatchObject({ tasa: 1, antes: 0 })
    expect(tendencia(items.find((a) => a.item === 'P')!)).toBe('sube')
    // M tuvo una sola ronda antes: no hay con qué comparar.
    expect(items.find((a) => a.item === 'M')?.antes).toBeUndefined()
  })

  it('sin partidas recientes queda vacío', () => {
    expect(avanceConEvolucion([en(60, resultado('caza-letras', [['P', 1]]))], hoy)).toEqual([])
  })
})

describe('por contenido', () => {
  it('agrupa por contenido con sus OA y las actividades que jugó, sin la práctica', () => {
    const grupos = avancePorContenido([
      resultado('vocales-2', [['A', 1], ['E', 2]]),
      resultado('vocales-1', [['I', 1]]),
      resultado('choque-sonidos', [['PA', 1]]),
      resultado('caza-letras', [['P', 1]]),
    ])
    expect(grupos).toHaveLength(1)
    expect(grupos[0]).toMatchObject({ clave: 'vocales', partidas: 2, rondas: 3, primerIntento: 2, oa: ['OA 7', 'OA 3'] })
    expect(grupos[0].actividades).toEqual(['Escucha y toca', '¿Con qué vocal?'])
  })

  it('primerIntento suma todas las rondas sin la práctica', () => {
    expect(primerIntento([resultado('vocales-2', [['A', 1], ['E', 2]]), resultado('choque-sonidos', [['PA', 1]])])).toEqual({ rondas: 2, primer: 1, tasa: 0.5 })
  })
})
