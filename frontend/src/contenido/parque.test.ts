import { describe, expect, it } from 'vitest'
import { LIMITES, LISTA_ZONAS, ZONAS, caballetesDe, escalaEn, estaEn, llegadaA, libre, profundidad, puestoLibre, rutaEntre, type Punto, type ZonaId } from './parque.ts'

const pisa = (zona: ZonaId) => (p: Punto) =>
  [...ZONAS[zona].decorado, ...ZONAS[zona].lugares].some(
    (o) => o.pie && p.x > o.x - o.pie[0] / 2 + 0.6 && p.x < o.x + o.pie[0] / 2 - 0.6 && p.y > o.y - o.pie[1] + 0.6 && p.y < o.y - 0.6,
  )

function camino(a: Punto, ruta: Punto[]) {
  const puntos = []
  let desde = a
  for (const b of ruta) {
    for (let k = 0; k <= 20; k++) puntos.push({ x: desde.x + ((b.x - desde.x) * k) / 20, y: desde.y + ((b.y - desde.y) * k) / 20 })
    desde = b
  }
  return puntos
}

describe('patio por zonas', () => {
  it('lo lejano se ve más chico que lo cercano', () => {
    expect(escalaEn(LIMITES.yMin)).toBeLessThan(escalaEn(LIMITES.yMax))
  })

  it('una ruta sin nada al medio va directo', () => {
    expect(rutaEntre({ x: 40, y: 90 }, { x: 60, y: 90 })).toEqual([{ x: 60, y: 90 }])
  })

  it('rodea lo que hay al medio (la pileta de la plaza)', () => {
    const a = { x: 49, y: 50 }
    const b = { x: 49, y: 66 }
    const ruta = rutaEntre(a, b, 'plaza')
    expect(ruta.length).toBeGreaterThan(1)
    expect(ruta.at(-1)).toEqual(b)
    expect(camino(a, ruta).some(pisa('plaza'))).toBe(false)
  })

  it('cada juego tiene su propia zona', () => {
    const juegos = LISTA_ZONAS.flatMap((z) => z.lugares.flatMap((l) => (l.abre && l.abre !== 'tienda' ? [{ juego: l.abre, zona: z.id }] : [])))
    expect(juegos).toEqual([
      { juego: 'dibujo', zona: 'dibujo' },
      { juego: 'globos', zona: 'globos' },
      { juego: 'musica', zona: 'musica' },
    ])
  })

  it('desde la plaza se llega a cada zona, y de cada zona se vuelve a la plaza', () => {
    for (const z of LISTA_ZONAS) {
      if (z.id === 'plaza') continue
      expect(ZONAS.plaza.lugares.some((l) => l.lleva === z.id), z.id).toBe(true)
      expect(z.lugares.some((l) => l.lleva === 'plaza'), z.id).toBe(true)
    }
  })

  it('se puede caminar hasta todos los lugares desde donde se aparece', () => {
    for (const z of LISTA_ZONAS) {
      for (const desde of z.lugares.flatMap((l) => (l.lleva ? [l.lleva] : []))) {
        for (const extremo of [0, 0.999]) {
          const p = llegadaA(z.id, desde, () => extremo)
          expect(libre(p.x, p.y, z.id), `${desde} → ${z.id} aparece en un lugar libre`).toBe(true)
        }
      }
      const inicio = llegadaA(z.id, 'plaza')
      for (const l of z.lugares) {
        expect(rutaEntre(inicio, l.puesto, z.id).at(-1), `${z.id} → ${l.id}`).toEqual(l.puesto)
        expect(estaEn(l, l.puesto)).toBe(true)
      }
    }
  })

  it('al volver de otra zona aparece junto al letrero de vuelta', () => {
    const vuelta = ZONAS.plaza.lugares.find((l) => l.lleva === 'dibujo')!
    const llegada = llegadaA('plaza', 'dibujo')
    expect(Math.abs(llegada.x - vuelta.puesto.x)).toBeLessThan(10)
  })

  it('no deja a dos niños encimados en el mismo puesto', () => {
    const caballete = ZONAS.dibujo.lugares.find((l) => l.abre === 'dibujo')!
    const segundo = puestoLibre(caballete, [caballete.puesto])
    expect(segundo).not.toEqual(caballete.puesto)
    expect(estaEn(caballete, segundo)).toBe(true)
  })

  it('quien está más abajo en el mapa queda delante', () => {
    expect(profundidad({ x: 50, y: 88 })).toBeGreaterThan(profundidad({ x: 50, y: 80 }))
  })

  it('todos ven el mismo dibujo en el mismo caballete, sin importar quién llegó primero', () => {
    const a = caballetesDe(['f3', 'f1', 'f2'], 6)
    const b = caballetesDe(['f2', 'f3', 'f1'], 6)
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort())
    expect(new Set(a.values()).size).toBe(3)
  })

  it('si hay más dibujos que caballetes, los que sobran quedan fuera', () => {
    const a = caballetesDe(['a', 'b', 'c', 'd'], 2)
    expect(a.size).toBe(2)
    expect(new Set(a.values())).toEqual(new Set([0, 1]))
  })
})
