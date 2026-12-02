import { describe, expect, it } from 'vitest'
import { CANCHA, DECORADO, JUEGOS_PARQUE, LIMITES, MAPAS, PARQUE, arcoCon, capaDe, escalaEn, profundidad, puestoLibre, rutaEntre } from './parque.ts'

const pisa = (p: { x: number; y: number }) =>
  [...DECORADO, ...JUEGOS_PARQUE].some((o) => o.pie && p.x > o.x - o.pie[0] / 2 + 0.6 && p.x < o.x + o.pie[0] / 2 - 0.6 && p.y > o.y - o.pie[1] + 0.6 && p.y < o.y - 0.6)

function camino(a: { x: number; y: number }, ruta: { x: number; y: number }[]) {
  const puntos = []
  let desde = a
  for (const b of ruta) {
    for (let k = 0; k <= 20; k++) puntos.push({ x: desde.x + ((b.x - desde.x) * k) / 20, y: desde.y + ((b.y - desde.y) * k) / 20 })
    desde = b
  }
  return puntos
}

describe('mapa del parque', () => {
  it('lo lejano se ve más chico que lo cercano', () => {
    expect(escalaEn(LIMITES.yMin)).toBeLessThan(escalaEn(LIMITES.yMax))
  })

  it('una ruta sin nada al medio va directo', () => {
    expect(rutaEntre({ x: 40, y: 90 }, { x: 60, y: 90 })).toEqual([{ x: 60, y: 90 }])
  })

  it('rodea lo que hay al medio', () => {
    const a = { x: 49, y: 50 }
    const b = { x: 49, y: 66 }
    const ruta = rutaEntre(a, b)
    expect(ruta.length).toBeGreaterThan(1)
    expect(ruta.at(-1)).toEqual(b)
    expect(camino(a, ruta).some(pisa)).toBe(false)
  })

  it('en cada escena se puede llegar a todos los puestos de todos los juegos', () => {
    for (const mapa of Object.values(MAPAS)) {
      for (const j of mapa.juegos) {
        for (const p of j.puestos) {
          expect(mapa.rutaEntre(mapa.llegada, p).at(-1), `${mapa.escena}/${j.id}`).toEqual(p)
          expect(mapa.juegoEn(p)?.juego, `${mapa.escena}/${j.id}`).toBe(j)
        }
      }
    }
  })

  it('los ids de los juegos no se repiten en un mapa (hay dos bancas)', () => {
    for (const mapa of Object.values(MAPAS)) expect(new Set(mapa.juegos.map((j) => j.id)).size).toBe(mapa.juegos.length)
  })

  it('cada escena tiene un letrero hacia la otra, y se llega a un lugar libre', () => {
    for (const mapa of Object.values(MAPAS)) {
      expect(mapa.libre(mapa.llegada.x, mapa.llegada.y), mapa.escena).toBe(true)
      expect(mapa.juegos.some((j) => j.destino && j.destino !== mapa.escena), mapa.escena).toBe(true)
    }
  })

  it('el parque ya no tiene arenero ni arcos: la pelota está en la cancha', () => {
    expect(PARQUE.juegos.some((j) => (j.tipo as string) === 'arenero')).toBe(false)
    expect(PARQUE.decorado.some((d) => d.img.startsWith('arco'))).toBe(false)
    expect(PARQUE.pelota).toBeUndefined()
    expect(CANCHA.pelota).toBeDefined()
  })

  it('en la cancha la pelota entra al arco y cuenta como gol; los niños no se meten', () => {
    expect(arcoCon(CANCHA, { x: 4, y: 68 })).toBe(0)
    expect(arcoCon(CANCHA, { x: 96, y: 68 })).toBe(1)
    expect(arcoCon(CANCHA, CANCHA.pelota!)).toBe(-1)
    expect(CANCHA.libreBalon(4, 68)).toBe(true)
    expect(CANCHA.libre(4, 68)).toBe(false)
  })

  it('el columpio se usa con uno o con dos, y la cama elástica con cinco', () => {
    expect(PARQUE.juegos.find((j) => j.tipo === 'columpio')!.puestos).toHaveLength(2)
    expect(PARQUE.juegos.find((j) => j.tipo === 'cama')!.puestos.length).toBeGreaterThanOrEqual(5)
  })

  it('el resbalín parte al pie de la escalera y su recorrido vuelve a la base', () => {
    const r = PARQUE.juegos.find((j) => j.tipo === 'resbalin')!
    expect(r.recorrido!.length).toBe(7)
    // Sube (más arriba que el puesto) y termina en el pasto, a la altura del puesto.
    expect(r.recorrido![0].y).toBeLessThan(-10)
    expect(r.recorrido!.at(-1)!.y).toBe(0)
  })

  it('elige un puesto libre', () => {
    const columpio = JUEGOS_PARQUE.find((j) => j.id === 'columpio')!
    expect(puestoLibre(columpio, [columpio.puestos[0]])).toEqual(columpio.puestos[1])
  })

  it('quien juega en la cama, el columpio, el balancín o la banca queda encima, no detrás', () => {
    for (const id of ['cama', 'columpio', 'balancin', 'banca-1', 'banca-2']) {
      const j = JUEGOS_PARQUE.find((o) => o.id === id)!
      for (const p of j.puestos) expect(profundidad(p), id).toBeGreaterThan(capaDe(j))
    }
  })

  it('quien pasa lejos de los juegos se ordena por su altura en el mapa', () => {
    expect(profundidad({ x: 50, y: 88 })).toBeGreaterThan(profundidad({ x: 50, y: 80 }))
  })
})
