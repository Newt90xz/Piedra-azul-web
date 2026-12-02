// Patio del recreo: zonas que se recorren como salas separadas (estilo Club
// Penguin). En cada zona caminan los niños que están en ella y se ven en tiempo
// real; se pasa de una a otra por los letreros de los bordes. Cada juego tiene su
// zona: al entrar se abre el juego y al volver el niño aparece otra vez en el
// patio, junto al juego, con sus compañeros. Para sumar un juego basta agregar
// su zona a ZONAS y un letrero en la plaza que lleve a ella.
//
// Todo va en porcentaje del mapa (16:9): así se ve igual en cualquier pantalla.
// Los dibujos están en public/parque/.

export interface Punto {
  x: number
  y: number
}

export type ZonaId = 'plaza' | 'dibujo' | 'globos' | 'musica' | 'futbol'
// Lo que se abre a pantalla completa desde el patio.
export type JuegoPatio = 'tienda' | 'dibujo' | 'globos' | 'musica'

interface Objeto extends Punto {
  img: string
  ancho: number
  // Lo que ocupa en el suelo [ancho, alto]: por ahí no se camina.
  pie?: [number, number]
  // Dibujado al revés (un letrero que apunta a la derecha).
  voltear?: boolean
  // Arco de fútbol: los niños no lo atraviesan, pero la pelota sí entra.
  porteria?: boolean
}

// Lo que se puede tocar: el niño camina hasta `puesto` y, al llegar, entra al
// juego o pasa a la otra zona.
export interface Lugar extends Objeto {
  id: string
  voz: string
  icono: string
  // Color del círculo del ícono flotante.
  color: string
  // Dónde va el ícono flotante.
  marca: Punto
  puesto: Punto
  // Un juego que se abre, o la zona a la que lleva un letrero.
  abre?: JuegoPatio
  lleva?: ZonaId
  // Letrero: dónde aparece quien llega a esta zona por él (desde la zona a la que lleva).
  llegada?: Punto
}

export interface Zona {
  id: ZonaId
  nombre: string
  // Lo que dice al llegar.
  voz: string
  icono: string
  color: string
  fondo: string
  decorado: Objeto[]
  lugares: Lugar[]
  // Dónde parte la pelota, si la zona tiene (ver pelota.ts).
  pelota?: Punto
  // Arcos de fútbol: si la pelota entra a uno de estos rectángulos, es gol.
  arcos?: Arco[]
  // Caballetes donde se ven los dibujos de quienes están en la zona, en orden de llegada.
  lienzos?: Objeto[]
}

export interface Arco {
  x0: number
  x1: number
  y0: number
  y1: number
}

// Dónde va la hoja dentro de caballete_vacio.svg, en % del dibujo.
export const HOJA_CABALLETE = { left: 19.4, top: 17, width: 61.2, height: 44.8 }

// Un % del alto del mapa mide 9/16 de uno del ancho.
export const ASPECTO = 9 / 16

export const LIMITES = { xMin: 2, xMax: 98, yMin: 37, yMax: 92 }

// Quien está más lejos se ve más chico: esto da la profundidad.
export const escalaEn = (y: number) => 0.6 + ((y - LIMITES.yMin) / (LIMITES.yMax - LIMITES.yMin)) * 0.55

// Árboles del fondo, iguales en todas las zonas: el patio se ve como un solo lugar.
const HORIZONTE: Objeto[] = [
  { img: 'arbol_2', x: 3, y: 38, ancho: 5 },
  { img: 'arbol_1', x: 9, y: 37, ancho: 5.5 },
  { img: 'arbol_2', x: 27, y: 36, ancho: 4 },
  { img: 'arbol_1', x: 47, y: 36, ancho: 5 },
  { img: 'arbol_2', x: 68, y: 36, ancho: 4.5 },
  { img: 'arbol_1', x: 76, y: 37, ancho: 6 },
  { img: 'arbol_2', x: 96, y: 38, ancho: 5.5 },
]

const COLOR = { plaza: '#4fb783', dibujo: '#f2789a', globos: '#5ba8e6', musica: '#f2a13c', futbol: '#2e9d5b', tienda: '#e8674d' }

// Arco de fútbol de costado (dibujo de Alonso): el de la izquierda y el mismo en
// espejo a la derecha, con la boca sobre la línea del costado de la cancha.
const ARCO = { x: 4.36, y: 74, ancho: 10.66 }

// Letrero del borde izquierdo o derecho que lleva a otra zona. El niño camina
// hasta el borde y aparece en la otra zona junto a su letrero de vuelta.
function letrero(lado: 'izq' | 'der', lleva: ZonaId, voz: string, icono: string): Lugar {
  const x = lado === 'izq' ? 7 : 93
  return {
    id: `a-${lleva}`,
    img: 'letrero',
    voltear: lado === 'der',
    x,
    y: 61,
    ancho: 6,
    pie: [1.5, 1],
    voz,
    icono,
    color: COLOR[lleva],
    marca: { x, y: 42 },
    puesto: { x: lado === 'izq' ? 3 : 97, y: 66 },
    lleva,
    llegada: { x: lado === 'izq' ? 9 : 91, y: 70 },
  }
}

export const ZONAS: Record<ZonaId, Zona> = {
  plaza: {
    id: 'plaza',
    nombre: 'Plaza',
    voz: 'La plaza',
    icono: 'plaza',
    color: COLOR.plaza,
    fondo: 'fondo',
    decorado: [
      ...HORIZONTE,
      { img: 'arbusto', x: 25, y: 41, ancho: 5 },
      { img: 'arbusto', x: 71, y: 42, ancho: 5 },
      { img: 'arbol_1', x: 6, y: 52, ancho: 10, pie: [3, 3] },
      { img: 'arbol_2', x: 72, y: 52, ancho: 9, pie: [3, 3] },
      { img: 'pileta', x: 49, y: 58, ancho: 11, pie: [9, 4] },
      { img: 'banca', x: 30, y: 60, ancho: 6, pie: [5, 2] },
      { img: 'banca', x: 89, y: 85, ancho: 8, pie: [7, 2.5] },
      { img: 'flores', x: 65, y: 55, ancho: 6 },
      { img: 'flores', x: 18, y: 88, ancho: 8 },
      { img: 'flores', x: 20, y: 52, ancho: 6 },
    ],
    lugares: [
      {
        id: 'tienda',
        img: 'kiosko',
        x: 85,
        y: 53,
        ancho: 13,
        pie: [12, 4],
        voz: 'Tienda',
        icono: 'tienda',
        color: COLOR.tienda,
        marca: { x: 85, y: 24 },
        puesto: { x: 85, y: 56.5 },
        abre: 'tienda',
      },
      letrero('izq', 'dibujo', 'Zona de dibujo', 'dibujo'),
      letrero('der', 'globos', 'Zona de globos', 'globos'),
      // Al fondo, por el camino que sube hacia el cerro.
      {
        id: 'a-musica',
        img: 'letrero_arriba',
        x: 61,
        y: 44,
        ancho: 5,
        pie: [1.5, 1],
        voz: 'Zona de música',
        icono: 'musica',
        color: COLOR.musica,
        marca: { x: 61, y: 27 },
        puesto: { x: 55, y: 38.5 },
        lleva: 'musica',
        llegada: { x: 55, y: 45 },
      },
      // Junto a la cancha pintada en la plaza: la de verdad, con arcos, es otra zona.
      {
        id: 'a-futbol',
        img: 'letrero',
        voltear: true,
        x: 25,
        y: 76,
        ancho: 5,
        pie: [1.5, 1],
        voz: 'Cancha de fútbol',
        icono: 'cancha',
        color: COLOR.futbol,
        marca: { x: 25, y: 59 },
        puesto: { x: 27.5, y: 81 },
        lleva: 'futbol',
        llegada: { x: 27, y: 84 },
      },
    ],
  },
  dibujo: {
    id: 'dibujo',
    nombre: 'Zona de dibujo',
    voz: 'La zona de dibujo',
    icono: 'dibujo',
    color: COLOR.dibujo,
    fondo: 'fondo_dibujo',
    lienzos: [
      // Primero los de adelante, que se ven más grandes.
      { img: 'caballete_vacio', x: 21, y: 68, ancho: 7.5, pie: [4.5, 1.5] },
      { img: 'caballete_vacio', x: 74, y: 68, ancho: 7.5, pie: [4.5, 1.5] },
      { img: 'caballete_vacio', x: 13, y: 77, ancho: 8.5, pie: [5, 1.5] },
      { img: 'caballete_vacio', x: 83, y: 78, ancho: 8.5, pie: [5, 1.5] },
      { img: 'caballete_vacio', x: 31, y: 61, ancho: 6.5, pie: [4, 1.5] },
      { img: 'caballete_vacio', x: 64, y: 61, ancho: 6.5, pie: [4, 1.5] },
    ],
    decorado: [
      ...HORIZONTE,
      { img: 'arbusto', x: 20, y: 44, ancho: 5 },
      { img: 'arbusto', x: 80, y: 43, ancho: 5 },
      { img: 'mesa_pinturas', x: 28, y: 84, ancho: 9, pie: [8, 2] },
      { img: 'mesa_pinturas', x: 68, y: 86, ancho: 9, pie: [8, 2] },
      { img: 'flores', x: 8, y: 80, ancho: 7 },
      { img: 'arbol_1', x: 6, y: 56, ancho: 10, pie: [3, 3] },
      { img: 'banca', x: 88, y: 84, ancho: 8, pie: [7, 2.5] },
    ],
    lugares: [
      {
        id: 'dibujar',
        img: 'caballete',
        x: 47,
        y: 70,
        ancho: 10,
        pie: [7, 2],
        voz: 'Dibujar',
        icono: 'dibujo',
        color: COLOR.dibujo,
        marca: { x: 47, y: 38 },
        puesto: { x: 47, y: 75 },
        abre: 'dibujo',
      },
      letrero('der', 'plaza', 'Volver a la plaza', 'plaza'),
    ],
  },
  globos: {
    id: 'globos',
    nombre: 'Zona de globos',
    voz: 'La zona de globos',
    icono: 'globos',
    color: COLOR.globos,
    fondo: 'fondo_globos',
    decorado: [
      ...HORIZONTE,
      { img: 'arbusto', x: 22, y: 43, ancho: 5 },
      { img: 'arbusto', x: 84, y: 44, ancho: 5 },
      { img: 'racimo_globos', x: 30, y: 63, ancho: 4, pie: [1, 1] },
      { img: 'racimo_globos', x: 80, y: 62, ancho: 4, pie: [1, 1] },
      { img: 'racimo_globos', x: 78, y: 86, ancho: 4.5, pie: [1, 1] },
      { img: 'racimo_globos', x: 30, y: 88, ancho: 4.5, pie: [1, 1] },
      { img: 'flores', x: 92, y: 78, ancho: 7 },
      { img: 'arbol_2', x: 94, y: 56, ancho: 10, pie: [3, 3] },
      { img: 'banca', x: 12, y: 84, ancho: 8, pie: [7, 2.5] },
    ],
    lugares: [
      {
        id: 'globos',
        img: 'puesto_globos',
        x: 54,
        y: 70,
        ancho: 11,
        pie: [9, 3],
        voz: 'Globos',
        icono: 'globos',
        color: COLOR.globos,
        marca: { x: 54, y: 34 },
        puesto: { x: 54, y: 75 },
        abre: 'globos',
      },
      letrero('izq', 'plaza', 'Volver a la plaza', 'plaza'),
    ],
  },
  musica: {
    id: 'musica',
    nombre: 'Zona de música',
    voz: 'La zona de música',
    icono: 'musica',
    color: COLOR.musica,
    fondo: 'fondo_musica',
    decorado: [
      ...HORIZONTE,
      { img: 'arbusto', x: 22, y: 44, ancho: 5 },
      { img: 'arbusto', x: 80, y: 44, ancho: 5 },
      { img: 'tambor', x: 31, y: 70, ancho: 6, pie: [4.5, 1.5] },
      { img: 'xilofono', x: 69, y: 71, ancho: 8, pie: [6.5, 1.5] },
      { img: 'arbol_1', x: 6, y: 56, ancho: 10, pie: [3, 3] },
      { img: 'arbol_2', x: 94, y: 58, ancho: 10, pie: [3, 3] },
      { img: 'banca', x: 86, y: 86, ancho: 8, pie: [7, 2.5] },
      { img: 'flores', x: 9, y: 78, ancho: 7 },
      { img: 'flores', x: 62, y: 89, ancho: 7 },
    ],
    lugares: [
      {
        id: 'tocar',
        img: 'glorieta',
        x: 50,
        y: 64,
        ancho: 15,
        pie: [12, 3],
        voz: 'Tocar música',
        icono: 'musica',
        color: COLOR.musica,
        marca: { x: 50, y: 30 },
        puesto: { x: 50, y: 69 },
        abre: 'musica',
      },
      // De vuelta, por el camino que baja a la izquierda.
      {
        id: 'a-plaza',
        img: 'letrero_abajo',
        x: 27,
        y: 86,
        ancho: 5,
        pie: [1.5, 1],
        voz: 'Volver a la plaza',
        icono: 'plaza',
        color: COLOR.plaza,
        marca: { x: 27, y: 69 },
        puesto: { x: 19, y: 91 },
        lleva: 'plaza',
        llegada: { x: 21, y: 84 },
      },
    ],
  },
  // La cancha de fútbol de Alonso (rama rediseno-plan-y-camino): pelota y dos arcos que cuentan goles.
  futbol: {
    id: 'futbol',
    nombre: 'Cancha de fútbol',
    voz: 'La cancha de fútbol',
    icono: 'cancha',
    color: COLOR.futbol,
    fondo: 'cancha',
    pelota: { x: 50, y: 68 },
    decorado: [
      { img: 'arbol_2', x: 5, y: 40, ancho: 6 },
      { img: 'arbol_1', x: 22, y: 38, ancho: 5 },
      { img: 'arbol_2', x: 78, y: 38, ancho: 5 },
      { img: 'arbol_1', x: 95, y: 40, ancho: 6 },
      { img: 'arco_lado', ...ARCO, pie: [6, 12], porteria: true },
      { img: 'arco_lado', ...ARCO, x: 100 - ARCO.x, pie: [6, 12], voltear: true, porteria: true },
    ],
    // Detrás de la boca de cada arco.
    arcos: [
      { x0: 0, x1: 6.8, y0: 62, y1: 74 },
      { x0: 93.2, x1: 100, y0: 62, y1: 74 },
    ],
    lugares: [
      {
        id: 'a-plaza',
        img: 'letrero_abajo',
        x: 50,
        y: 42,
        ancho: 5,
        pie: [3, 1.5],
        voz: 'Volver a la plaza',
        icono: 'plaza',
        color: COLOR.plaza,
        marca: { x: 50, y: 26 },
        puesto: { x: 50, y: 43.6 },
        lleva: 'plaza',
        llegada: { x: 50, y: 48 },
      },
    ],
  },
}

// ¿La pelota entró a un arco? Devuelve cuál (0 izquierda, 1 derecha) o -1.
export const arcoCon = (zona: Zona, p: Punto) => (zona.arcos ?? []).findIndex((a) => p.x > a.x0 && p.x < a.x1 && p.y > a.y0 && p.y < a.y1)

export const LISTA_ZONAS = Object.values(ZONAS)

// Dónde aparece quien llega a `zona` desde `desde`: junto al letrero que vuelve
// hacia allá, un poco hacia adentro. Si no hay letrero directo (de una zona de
// juego a otra), junto al letrero que lleva a la plaza. Un poco al azar: si
// llegan dos a la vez, no quedan uno encima del otro.
export function llegadaA(zona: ZonaId, desde: ZonaId, azar = Math.random): Punto {
  const z = ZONAS[zona]
  const puerta = z.lugares.find((l) => l.lleva === desde) ?? z.lugares.find((l) => l.lleva)
  const p = puerta?.llegada ?? { x: 50, y: 80 }
  return dentroDelMapa({ x: p.x + (azar() - 0.5) * 4, y: p.y + (azar() - 0.5) * 6 })
}

// Qué caballete le toca a cada uno (índice en `lienzos`). Depende solo de quiénes
// dibujan, no del orden en que llegaron a cada pantalla: así todos ven el mismo
// dibujo en el mismo caballete. Cada ficha tiene un caballete preferido (por su
// código) y, si está tomado, usa el siguiente libre. Los que no caben quedan fuera.
export function caballetesDe(fichas: string[], cantidad: number): Map<string, number> {
  const asignados = new Map<string, number>()
  const tomados = new Set<number>()
  for (const f of [...new Set(fichas)].sort()) {
    if (tomados.size >= cantidad) break
    let i = [...f].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % cantidad
    while (tomados.has(i)) i = (i + 1) % cantidad
    tomados.add(i)
    asignados.set(f, i)
  }
  return asignados
}

export const dentroDelMapa = ({ x, y }: Punto): Punto => ({
  x: Math.min(LIMITES.xMax, Math.max(LIMITES.xMin, x)),
  y: Math.min(LIMITES.yMax, Math.max(LIMITES.yMin, y)),
})

const COLUMNAS = 96
const FILAS = 54
const celdaX = 100 / COLUMNAS
const celdaY = 100 / FILAS

interface Caja {
  x0: number
  x1: number
  y0: number
  y1: number
  porteria: boolean
}

const obstaculos = new Map<ZonaId, Caja[]>()
function obstaculosDe(zona: ZonaId) {
  let o = obstaculos.get(zona)
  if (!o) {
    const z = ZONAS[zona]
    o = [...z.decorado, ...(z.lienzos ?? []), ...z.lugares].flatMap((x) =>
      x.pie ? [{ x0: x.x - x.pie[0] / 2, x1: x.x + x.pie[0] / 2, y0: x.y - x.pie[1], y1: x.y, porteria: !!('porteria' in x && x.porteria) }] : [],
    )
    obstaculos.set(zona, o)
  }
  return o
}

const dentroDeLimites = (x: number, y: number) => x >= LIMITES.xMin && x <= LIMITES.xMax && y >= LIMITES.yMin && y <= LIMITES.yMax

export const libre = (x: number, y: number, zona: ZonaId = 'plaza') => dentroDeLimites(x, y) && !obstaculosDe(zona).some((o) => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1)

// Por dónde rueda la pelota: choca con todo, menos con los arcos, donde entra.
export const libreBalon = (x: number, y: number, zona: ZonaId = 'plaza') =>
  dentroDeLimites(x, y) && !obstaculosDe(zona).some((o) => !o.porteria && x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1)

const grillas = new Map<ZonaId, boolean[]>()
function grillaDe(zona: ZonaId) {
  let g = grillas.get(zona)
  if (!g) {
    g = Array.from({ length: COLUMNAS * FILAS }, (_, i) => libre((i % COLUMNAS) * celdaX + celdaX / 2, Math.floor(i / COLUMNAS) * celdaY + celdaY / 2, zona))
    grillas.set(zona, g)
  }
  return g
}

const indice = ({ x, y }: Punto) => Math.min(FILAS - 1, Math.max(0, Math.floor(y / celdaY))) * COLUMNAS + Math.min(COLUMNAS - 1, Math.max(0, Math.floor(x / celdaX)))
const centro = (i: number): Punto => ({ x: (i % COLUMNAS) * celdaX + celdaX / 2, y: Math.floor(i / COLUMNAS) * celdaY + celdaY / 2 })

function celdaLibreCerca(p: Punto, libres: boolean[]) {
  const i = indice(p)
  if (libres[i]) return i
  let mejor = -1
  let menor = Infinity
  libres.forEach((l, k) => {
    if (!l) return
    const c = centro(k)
    const d = (c.x - p.x) ** 2 + (((c.y - p.y) * 9) / 16) ** 2
    if (d < menor) {
      menor = d
      mejor = k
    }
  })
  return mejor
}

// ¿Se puede ir en línea recta? Se revisa el camino a pasos cortos.
function hayVista(a: Punto, b: Punto, zona: ZonaId) {
  const pasos = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.5)
  for (let k = 1; k < pasos; k++) {
    if (!libre(a.x + ((b.x - a.x) * k) / pasos, a.y + ((b.y - a.y) * k) / pasos, zona)) return false
  }
  return true
}

// Puntos por donde pasar para ir de `a` a `b` rodeando lo que haya en medio
// (búsqueda A* sobre una grilla). Si `b` está sobre un objeto, llega hasta el
// lado y da el último paso directo.
export function rutaEntre(a: Punto, b: Punto, zona: ZonaId = 'plaza'): Punto[] {
  if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) return []
  if (hayVista(a, b, zona)) return [b]
  const libres = grillaDe(zona)
  const inicio = celdaLibreCerca(a, libres)
  const fin = celdaLibreCerca(b, libres)
  const previo = new Map<number, number>()
  const costo = new Map([[inicio, 0]])
  const abiertos = new Set([inicio])
  const estimado = (i: number) => {
    const c = centro(i)
    const f = centro(fin)
    return Math.hypot(c.x - f.x, ((c.y - f.y) * 9) / 16)
  }
  while (abiertos.size) {
    let i = -1
    let menor = Infinity
    for (const k of abiertos) {
      const v = costo.get(k)! + estimado(k)
      if (v < menor) {
        menor = v
        i = k
      }
    }
    if (i === fin) break
    abiertos.delete(i)
    const cx = i % COLUMNAS
    const cy = Math.floor(i / COLUMNAS)
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx
        const ny = cy + dy
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= COLUMNAS || ny >= FILAS) continue
        const n = ny * COLUMNAS + nx
        if (!libres[n]) continue
        const total = costo.get(i)! + Math.hypot(dx * celdaX, (dy * celdaY * 9) / 16)
        if (total < (costo.get(n) ?? Infinity)) {
          costo.set(n, total)
          previo.set(n, i)
          abiertos.add(n)
        }
      }
    }
  }
  if (inicio !== fin && !previo.has(fin)) return [b]
  const celdas = [fin]
  while (celdas[0] !== inicio) celdas.unshift(previo.get(celdas[0])!)
  // Se quitan los puntos intermedios innecesarios para que no camine en zigzag.
  const ruta: Punto[] = []
  let desde = a
  let k = 0
  while (k < celdas.length) {
    let lejos = k
    for (let j = celdas.length - 1; j > k; j--) {
      if (hayVista(desde, centro(celdas[j]), zona)) {
        lejos = j
        break
      }
    }
    desde = centro(celdas[lejos])
    ruta.push(desde)
    k = lejos + 1
  }
  ruta.push(b)
  return ruta
}

// Si ya hay alguien parado justo ahí, se corre un poco para no quedar encimados.
export function puestoLibre(lugar: Lugar, ocupados: Punto[]): Punto {
  const corridos = [0, -2.5, 2.5, -5, 5].map((dx) => ({ x: lugar.puesto.x + dx, y: lugar.puesto.y }))
  return corridos.find((p) => !ocupados.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 1)) ?? lugar.puesto
}

// ¿Está parado en el puesto de este lugar (o muy cerca)?
export const estaEn = (lugar: Lugar, p: Punto) => Math.abs(p.x - lugar.puesto.x) < 5.5 && Math.abs(p.y - lugar.puesto.y) < 1

export const capaDe = (o: Punto) => Math.round(o.y * 10)

// Qué tapa a quién (z-index): quien está más abajo en el mapa queda delante.
export const profundidad = (p: Punto) => capaDe(p) + 1
