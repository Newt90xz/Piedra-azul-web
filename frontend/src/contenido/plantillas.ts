import type { ParametrosJuego, PlantillaActividad } from '../dominio/tipos.ts'
import { ALFABETO } from './banco.ts'
import { CONSONANTES_ALFABETO, escuchaLaLetra, escuchaLaSilaba, silabasDe, type Categoria, type Ronda } from './actividades.ts'
import type { Area, CodigoOA } from './contenidos.ts'

// Actividades que configura la docente: la mecánica está en código y ella elige
// con qué se juega (RF-15). Cada configuración se puede guardar como plantilla y
// reutilizar. Para sumar otra actividad configurable basta agregarla a esta lista.

export interface JuegoConfigurable {
  id: string
  titulo: string
  descripcion: string
  // Debajo del título, al elegirla en el plan: «Elige las letras o usa una plantilla».
  ayuda: string
  // Ejemplo de nombre para guardar la plantilla.
  ejemploNombre: string
  instrucciones: string
  icono: string
  color: string
  categoria: Categoria
  area: Area
  oa: CodigoOA[]
  porDefecto: ParametrosJuego
  // Qué falta para poder jugarla; null si está lista.
  validar: (p: ParametrosJuego) => string | null
  generar: (p: ParametrosJuego) => Ronda[]
  // Lo elegido, en corto, para el plan de la docente: «M, P, S».
  resumen: (p: ParametrosJuego) => string
}

// Una lista de letras de los parámetros («letras», «consonantes», «vocales»), limpia.
export function listaDe(p: ParametrosJuego, clave: string) {
  const lista = p[clave]
  return Array.isArray(lista) ? lista.filter((l): l is string => typeof l === 'string') : []
}
export const letrasDe = (p: ParametrosJuego) => listaDe(p, 'letras')

export const TODAS_LAS_LETRAS = ALFABETO.map((l) => l.id)
export const VOCALES_ALFABETO = ['a', 'e', 'i', 'o', 'u']

export const JUEGOS_CONFIGURABLES: JuegoConfigurable[] = [
  {
    id: 'escucha-letra',
    titulo: 'Escucha y toca la letra',
    descripcion: 'Suena una letra y el niño toca cuál es, entre las letras que elijas.',
    ayuda: 'Elige las letras o usa una plantilla',
    ejemploNombre: 'Letras de la semana',
    instrucciones: 'Escucha el sonido y toca la letra.',
    icono: '🔤',
    color: 'var(--color-nino-amarillo)',
    categoria: 'letras',
    area: 'letras',
    oa: ['OA 7'],
    porDefecto: { letras: TODAS_LAS_LETRAS },
    validar: (p) => {
      const letras = ALFABETO.filter((l) => letrasDe(p).includes(l.id))
      if (letras.length < 2) return 'Elige al menos 2 letras.'
      // Con solo B y V, o solo C, K y Q, no habría forma de distinguirlas de oído.
      if (new Set(letras.map((l) => l.sonido)).size < 2) return 'Esas letras suenan igual: agrega una que suene distinto.'
      return null
    },
    generar: (p) => escuchaLaLetra(letrasDe(p)),
    resumen: (p) => {
      const letras = letrasDe(p)
      if (letras.length === ALFABETO.length) return 'Todas las letras'
      return ALFABETO.filter((l) => letras.includes(l.id))
        .map((l) => l.grafema)
        .join(', ')
    },
  },
  {
    id: 'escucha-silaba',
    titulo: 'Escucha y toca la sílaba',
    descripcion: 'Suena una sílaba y el niño toca cuál es, con las consonantes y vocales que elijas.',
    ayuda: 'Elige consonantes y vocales o usa una plantilla',
    ejemploNombre: 'Sílabas de la semana',
    instrucciones: 'Escucha la sílaba y tócala.',
    icono: '🔡',
    color: 'var(--color-nino-menta)',
    categoria: 'silabas',
    area: 'silabas',
    oa: ['OA 7', 'OA 3'],
    porDefecto: { consonantes: ['m', 'p', 'l', 's', 't'], vocales: VOCALES_ALFABETO },
    validar: (p) => {
      if (listaDe(p, 'consonantes').length === 0) return 'Elige al menos una consonante.'
      if (listaDe(p, 'vocales').length === 0) return 'Elige al menos una vocal.'
      const silabas = silabasDe(listaDe(p, 'consonantes'), listaDe(p, 'vocales'))
      if (silabas.length < 2) return 'Se necesitan al menos 2 sílabas: elige más consonantes o vocales.'
      // Con B y V y una sola vocal quedan BA y VA, que de oído no se distinguen.
      if (new Set(silabas.map((s) => s.sonido)).size < 2) return 'Esas sílabas suenan igual: agrega una que suene distinto.'
      return null
    },
    generar: (p) => escuchaLaSilaba(listaDe(p, 'consonantes'), listaDe(p, 'vocales')),
    resumen: (p) => {
      const mayus = (clave: string) => ALFABETO.filter((l) => listaDe(p, clave).includes(l.id)).map((l) => l.grafema).join(', ')
      const consonantes = listaDe(p, 'consonantes').length === CONSONANTES_ALFABETO.length ? 'Todas las consonantes' : mayus('consonantes')
      return listaDe(p, 'vocales').length === VOCALES_ALFABETO.length ? consonantes : `${consonantes} con ${mayus('vocales')}`
    },
  },
]

export const juegoConfigurable = (id: string) => JUEGOS_CONFIGURABLES.find((j) => j.id === id)

// Plantillas listas para usar, iguales para todas las docentes. Las propias se
// guardan en la base (plantillas_actividad).
export const PLANTILLAS_SISTEMA: PlantillaActividad[] = [
  { id: 'sistema-todas', nombre: 'Todas las letras', juegoId: 'escucha-letra', parametros: { letras: TODAS_LAS_LETRAS }, sistema: true },
  { id: 'sistema-vocales', nombre: 'Vocales', juegoId: 'escucha-letra', parametros: { letras: VOCALES_ALFABETO }, sistema: true },
  { id: 'sistema-consonantes', nombre: 'Consonantes', juegoId: 'escucha-letra', parametros: { letras: TODAS_LAS_LETRAS.filter((l) => !VOCALES_ALFABETO.includes(l)) }, sistema: true },
  { id: 'sistema-mplst', nombre: 'M, P, L, S, T', juegoId: 'escucha-letra', parametros: { letras: ['m', 'p', 'l', 's', 't'] }, sistema: true },
  { id: 'sistema-silabas-mplst', nombre: 'Sílabas con M, P, L, S, T', juegoId: 'escucha-silaba', parametros: { consonantes: ['m', 'p', 'l', 's', 't'], vocales: VOCALES_ALFABETO }, sistema: true },
  { id: 'sistema-silabas-mp', nombre: 'Sílabas con M y P', juegoId: 'escucha-silaba', parametros: { consonantes: ['m', 'p'], vocales: VOCALES_ALFABETO }, sistema: true },
  { id: 'sistema-silabas-todas', nombre: 'Todas las consonantes', juegoId: 'escucha-silaba', parametros: { consonantes: CONSONANTES_ALFABETO, vocales: VOCALES_ALFABETO }, sistema: true },
]
