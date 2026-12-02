// Mapas del recreo: el parque y la cancha de fútbol, cada uno una escena. Todo
// va en porcentaje del mapa (16:9): así se ve igual en cualquier pantalla. Los
// dibujos están en public/parque/.

export interface Punto {
  x: number
  y: number
}

export type Escena = 'parque' | 'cancha'

export type TipoJuego = 'tienda' | 'columpio' | 'resbalin' | 'balancin' | 'cama' | 'banca' | 'cancha' | 'parque'

interface Objeto extends Punto {
  img: string
  ancho: number
  // Lo que ocupa en el suelo [ancho, alto]: por ahí no se camina.
  pie?: [number, number]
  // Dibujado al revés (el arco de la derecha es el de la izquierda en espejo).
  espejo?: boolean
}

// Lo que se puede tocar: el niño camina hasta un puesto libre y juega ahí.
export interface JuegoParque extends Objeto {
  // Único en su mapa (hay dos bancas).
  id: string
  tipo: TipoJuego
  voz: string
  icono: string
  // Dónde va el ícono flotante.
  marca: Punto
  puestos: Punto[]
  // Mientras está en él, el niño no se ordena por su altura en el mapa sino
  // tantas capas sobre el juego: así queda arriba de la lona, y en el columpio
  // entre las cadenas (detrás) y el asiento (delante).
  capa?: number
  // Barra del columpio o perno del balancín: en torno a eso gira lo que se mueve.
  eje?: Punto
  // Resbalín: por dónde pasa desde su puesto (al pie de la escalera), en % del
  // mapa y relativo al puesto: sube, se tira y vuelve caminando.
  recorrido?: Punto[]
  // Banca: cuánto más arriba que su base está el asiento, en % del alto.
  asiento?: number
  // Letreros: a qué escena lleva.
  destino?: Escena
}

// El arco: si la pelota entra a este rectángulo, es gol.
export interface Arco {
  x0: number
  x1: number
  y0: number
  y1: number
}

// Cuánto se mueve cada juego. Los dibujos y los niños usan las mismas cifras
// para ir a la par.
export const COLUMPIO = { grados: 20, ms: 1100 }
export const BALANCIN = { grados: 12, reposo: -9, ms: 1000 }

// Un % del alto del mapa mide 9/16 de uno del ancho.
export const ASPECTO = 9 / 16

export const LIMITES = { xMin: 2, xMax: 98, yMin: 37, yMax: 92 }

// Quien está más lejos se ve más chico: esto da la profundidad.
export const escalaEn = (y: number) => 0.6 + ((y - LIMITES.yMin) / (LIMITES.yMax - LIMITES.yMin)) * 0.55

export const capaDe = (o: Punto) => Math.round(o.y * 10)

export function puestoLibre(juego: JuegoParque, ocupados: Punto[]) {
  return juego.puestos.find((p) => !ocupados.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 0.3)) ?? juego.puestos[0]
}

export interface Mapa {
  escena: Escena
  fondo: string
  decorado: Objeto[]
  juegos: JuegoParque[]
  // Dónde aparece quien llega desde la otra escena.
  llegada: Punto
  // Dónde parte la pelota (solo la cancha tiene) y los arcos.
  pelota?: Punto
  arcos: Arco[]
  libre: (x: number, y: number) => boolean
  // La pelota choca con los juegos, pero entra a los arcos.
  libreBalon: (x: number, y: number) => boolean
  rutaEntre: (a: Punto, b: Punto) => Punto[]
  juegoEn: (p: Punto) => { tipo: TipoJuego; puesto: number; juego: JuegoParque } | null
  profundidad: (p: Punto) => number
}

const COLUMNAS = 96
const FILAS = 54
const celdaX = 100 / COLUMNAS
const celdaY = 100 / FILAS

const dentroDeLimites = (x: number, y: number) => x >= LIMITES.xMin && x <= LIMITES.xMax && y >= LIMITES.yMin && y <= LIMITES.yMax

export const dentroDelMapa = ({ x, y }: Punto): Punto => ({
  x: Math.min(LIMITES.xMax, Math.max(LIMITES.xMin, x)),
  y: Math.min(LIMITES.yMax, Math.max(LIMITES.yMin, y)),
})

function crearMapa(def: { escena: Escena; fondo: string; decorado: Objeto[]; juegos: JuegoParque[]; llegada: Punto; pelota?: Punto; arcos?: Arco[] }): Mapa {
  const obstaculos = [...def.decorado, ...def.juegos].flatMap((o) =>
    o.pie ? [{ x0: o.x - o.pie[0] / 2, x1: o.x + o.pie[0] / 2, y0: o.y - o.pie[1], y1: o.y, arco: o.img === 'arco_lado' }] : [],
  )
  const libre = (x: number, y: number) => dentroDeLimites(x, y) && !obstaculos.some((o) => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1)
  const libreBalon = (x: number, y: number) => dentroDeLimites(x, y) && !obstaculos.some((o) => !o.arco && x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1)

  const libres = Array.from({ length: COLUMNAS * FILAS }, (_, i) => libre((i % COLUMNAS) * celdaX + celdaX / 2, Math.floor(i / COLUMNAS) * celdaY + celdaY / 2))
  const indice = ({ x, y }: Punto) => Math.min(FILAS - 1, Math.max(0, Math.floor(y / celdaY))) * COLUMNAS + Math.min(COLUMNAS - 1, Math.max(0, Math.floor(x / celdaX)))
  const centro = (i: number): Punto => ({ x: (i % COLUMNAS) * celdaX + celdaX / 2, y: Math.floor(i / COLUMNAS) * celdaY + celdaY / 2 })

  function celdaLibreCerca(p: Punto) {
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
  function hayVista(a: Punto, b: Punto) {
    const pasos = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.5)
    for (let k = 1; k < pasos; k++) {
      if (!libre(a.x + ((b.x - a.x) * k) / pasos, a.y + ((b.y - a.y) * k) / pasos)) return false
    }
    return true
  }

  // Puntos por donde pasar para ir de `a` a `b` rodeando lo que haya en medio
  // (búsqueda A* sobre una grilla). Si `b` está sobre un objeto, como un asiento
  // del columpio, llega hasta el lado y da el último paso directo.
  function rutaEntre(a: Punto, b: Punto): Punto[] {
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) return []
    if (hayVista(a, b)) return [b]
    const inicio = celdaLibreCerca(a)
    const fin = celdaLibreCerca(b)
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
        if (hayVista(desde, centro(celdas[j]))) {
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

  // Si está parado en un puesto de un juego, qué juego es y en cuál.
  function juegoEn(p: Punto) {
    for (const j of def.juegos) {
      const i = j.puestos.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.3)
      if (i >= 0) return { tipo: j.tipo, puesto: i, juego: j }
    }
    return null
  }

  const pisa = (p: Punto, o: Objeto) => !!o.pie && p.x > o.x - o.pie[0] / 2 && p.x < o.x + o.pie[0] / 2 && p.y > o.y - o.pie[1] && p.y < o.y

  // Qué tapa a quién (z-index). En general, quien está más abajo en el mapa queda
  // delante; pero quien juega en un juego (o se está subiendo) va sobre él.
  function profundidad(p: Punto) {
    const j = juegoEn(p)?.juego ?? def.juegos.find((o) => pisa(p, o))
    return j?.capa ? capaDe(j) + j.capa : capaDe(p) + 1
  }

  return { ...def, arcos: def.arcos ?? [], libre, libreBalon, rutaEntre, juegoEn, profundidad }
}

// ---------- El parque ----------

export const PARQUE = crearMapa({
  escena: 'parque',
  fondo: 'fondo',
  llegada: { x: 18, y: 83 },
  decorado: [
    { img: 'arbol_2', x: 3, y: 38, ancho: 5 },
    { img: 'arbol_1', x: 9, y: 37, ancho: 5.5 },
    { img: 'arbol_2', x: 27, y: 36, ancho: 4 },
    { img: 'arbol_1', x: 47, y: 36, ancho: 5 },
    { img: 'arbol_2', x: 68, y: 36, ancho: 4.5 },
    { img: 'arbol_1', x: 76, y: 37, ancho: 6 },
    { img: 'arbol_2', x: 96, y: 38, ancho: 5.5 },
    { img: 'arbusto', x: 25, y: 41, ancho: 5 },
    { img: 'arbusto', x: 71, y: 42, ancho: 5 },
    { img: 'arbol_1', x: 4, y: 58, ancho: 11, pie: [3, 3] },
    { img: 'arbol_2', x: 96, y: 66, ancho: 11, pie: [3, 3] },
    // La fuente: con agua que corre (ver Playground: pileta_agua).
    { img: 'pileta', x: 49, y: 58, ancho: 11, pie: [9, 4] },
    { img: 'flores', x: 65, y: 55, ancho: 6 },
    { img: 'flores', x: 26, y: 88, ancho: 8 },
    { img: 'flores', x: 8, y: 63, ancho: 6 },
    { img: 'flores', x: 52, y: 86, ancho: 7 },
    { img: 'arbusto', x: 38, y: 84, ancho: 6 },
  ],
  juegos: [
    {
      id: 'columpio',
      tipo: 'columpio',
      voz: 'Columpio',
      icono: 'columpio',
      img: 'columpio',
      x: 16,
      y: 49,
      ancho: 13,
      pie: [12, 2],
      marca: { x: 16, y: 25 },
      // Bajo cada asiento, con la cadera a su altura y los pies colgando. Se
      // puede usar uno solo o los dos a la vez: cada asiento se mece con quien lo use.
      puestos: [{ x: 13.83, y: 47.35 }, { x: 18.17, y: 47.35 }],
      capa: 2,
      eje: { x: 16, y: 32.72 },
    },
    {
      id: 'resbalin',
      tipo: 'resbalin',
      voz: 'Resbalín',
      icono: 'resbalin',
      img: 'resbalin',
      x: 36,
      y: 47,
      ancho: 13,
      pie: [12, 3],
      marca: { x: 32, y: 26 },
      // Al pie de la escalera.
      puestos: [{ x: 32.6, y: 47.4 }],
      // Sube por la escalera, se tira por la curva del resbalín, baja al pasto
      // y vuelve caminando a la escalera (medido del dibujo resbalin.svg).
      recorrido: [
        { x: 0, y: -13.6 },
        { x: 1.14, y: -13.52 },
        { x: 3.02, y: -11.38 },
        { x: 4.75, y: -7.68 },
        { x: 6.8, y: -4.04 },
        { x: 9.67, y: -2.07 },
        { x: 9.8, y: 0 },
      ],
    },
    {
      id: 'balancin',
      tipo: 'balancin',
      voz: 'Balancín',
      icono: 'balancin',
      img: 'balancin',
      x: 60,
      y: 46,
      ancho: 12,
      pie: [11, 2],
      marca: { x: 60, y: 33 },
      // En cada punta de la tabla, por fuera de las manillas, sentado a horcajadas.
      puestos: [{ x: 55, y: 43.55 }, { x: 65, y: 43.55 }],
      capa: 1,
      eje: { x: 60, y: 41.8 },
    },
    {
      id: 'tienda',
      tipo: 'tienda',
      voz: 'Tienda',
      icono: 'tienda',
      img: 'kiosko',
      x: 85,
      y: 53,
      ancho: 13,
      pie: [12, 4],
      marca: { x: 85, y: 24 },
      puestos: [{ x: 85, y: 56.5 }],
    },
    {
      id: 'cama',
      tipo: 'cama',
      voz: 'Cama elástica',
      icono: 'cama',
      img: 'cama',
      x: 75,
      y: 75,
      ancho: 14,
      // Toda la lona: quien pase por detrás no la pisa.
      pie: [13, 11],
      marca: { x: 75, y: 49 },
      // Sobre la lona, no en el borde de adelante: caben cinco saltando.
      puestos: [
        { x: 71, y: 68.5 },
        { x: 75, y: 66.5 },
        { x: 79, y: 68.5 },
        { x: 72.5, y: 70.3 },
        { x: 77.5, y: 70.3 },
      ],
      capa: 1,
    },
    {
      id: 'banca-1',
      tipo: 'banca',
      voz: 'Banca',
      icono: 'banca',
      img: 'banca',
      x: 30,
      y: 60,
      ancho: 6,
      pie: [5, 2],
      // A la izquierda: arriba queda la escalera del resbalín.
      marca: { x: 24.5, y: 50 },
      // Delante del respaldo, a lo largo del asiento.
      puestos: [{ x: 28.8, y: 60.4 }, { x: 31.2, y: 60.4 }],
      asiento: 2.72,
    },
    {
      id: 'banca-2',
      tipo: 'banca',
      voz: 'Banca',
      icono: 'banca',
      img: 'banca',
      x: 89,
      y: 83,
      ancho: 8,
      pie: [7, 2.5],
      marca: { x: 89, y: 66 },
      puestos: [{ x: 86.6, y: 83.4 }, { x: 89, y: 83.4 }, { x: 91.4, y: 83.4 }],
      asiento: 3.63,
    },
    {
      id: 'cancha',
      tipo: 'cancha',
      voz: 'Cancha de fútbol',
      icono: 'cancha',
      img: 'letrero',
      x: 14,
      y: 80,
      ancho: 6,
      pie: [3, 2],
      marca: { x: 14, y: 64 },
      puestos: [{ x: 14, y: 81.6 }],
      destino: 'cancha',
    },
  ],
})

// ---------- La cancha ----------

// Los arcos: el de la izquierda y el mismo en espejo a la derecha. Su boca va
// sobre la línea del costado de la cancha.
const ARCO = { x: 4.36, y: 74, ancho: 10.66 }

export const CANCHA = crearMapa({
  escena: 'cancha',
  fondo: 'cancha',
  llegada: { x: 50, y: 46 },
  pelota: { x: 50, y: 68 },
  decorado: [
    { img: 'arbol_2', x: 5, y: 40, ancho: 6 },
    { img: 'arbol_1', x: 22, y: 38, ancho: 5 },
    { img: 'arbol_2', x: 78, y: 38, ancho: 5 },
    { img: 'arbol_1', x: 95, y: 40, ancho: 6 },
    { img: 'arco_lado', ...ARCO, pie: [6, 12] },
    { img: 'arco_lado', ...ARCO, x: 100 - ARCO.x, pie: [6, 12], espejo: true },
  ],
  juegos: [
    {
      id: 'parque',
      tipo: 'parque',
      voz: 'Volver al parque',
      icono: 'parque',
      img: 'letrero',
      x: 50,
      y: 42,
      ancho: 6,
      pie: [3, 1.5],
      marca: { x: 50, y: 27 },
      puestos: [{ x: 50, y: 43.6 }],
      destino: 'parque',
    },
  ],
  // Detrás de la boca de cada arco.
  arcos: [
    { x0: 0, x1: 6.8, y0: 62, y1: 74 },
    { x0: 93.2, x1: 100, y0: 62, y1: 74 },
  ],
})

export const MAPAS: Record<Escena, Mapa> = { parque: PARQUE, cancha: CANCHA }

// ¿La pelota entró a un arco? Devuelve cuál (0 izquierda, 1 derecha) o -1.
export const arcoCon = (mapa: Mapa, p: Punto) => mapa.arcos.findIndex((a) => p.x > a.x0 && p.x < a.x1 && p.y > a.y0 && p.y < a.y1)

// Lo del parque, como antes (lo usan las pruebas y la pelota por omisión).
export const DECORADO = PARQUE.decorado
export const JUEGOS_PARQUE = PARQUE.juegos
export const libre = PARQUE.libre
export const rutaEntre = PARQUE.rutaEntre
export const juegoEn = PARQUE.juegoEn
export const profundidad = PARQUE.profundidad
export const INICIO_PELOTA = CANCHA.pelota!
