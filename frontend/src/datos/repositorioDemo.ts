import { categoriaDe, contenidosDePlan, pasosDeContenidos, planDeSala } from '../contenido/contenidos.ts'
import { partidaConExigencia } from '../contenido/exigencia.ts'
import { nuevoId } from '../lib/id.ts'
import { claveAlAzar } from '../contenido/claves.ts'
import { PERSONAJES_BASE, personajeDesdeBase } from '../contenido/personaje.ts'
import { articulo } from '../contenido/tienda.ts'
import type {
  ClaveAlumno,
  Conectado,
  Curso,
  Docente,
  Estudiante,
  IntentoRonda,
  MensajeSala,
  MiembroSala,
  Observacion,
  PlantillaActividad,
  PosicionParque,
  ProgresoSala,
  RegistroEmocion,
  ResultadoActividad,
  Sala,
} from '../dominio/tipos.ts'
import { guardarCredencial, leerCredencial, olvidarCredencial } from './dispositivo.ts'
import { AJUSTES_POR_DEFECTO, type Repositorio } from './repositorio.ts'

// Implementación de demostración: guarda todo en localStorage del navegador.
// Sirve para diseñar y probar las pantallas antes de conectar Supabase.

// v5: plan por pasos y plantillas.
// v6: historial con las actividades actuales (antes, actividades retiradas).
const CLAVE = 'leer-para-todos/demo-v6'
const CLAVE_SESION = 'leer-para-todos/sesion'

interface Estado {
  docentes: Docente[]
  cursos: Curso[]
  estudiantes: Estudiante[]
  emociones: RegistroEmocion[]
  resultados: ResultadoActividad[]
  observaciones: Observacion[]
  salas: Sala[]
  miembros: MiembroSala[]
  conectados: Conectado[]
  progreso: ProgresoSala[]
  compras: { estudianteId: string; articuloId: string }[]
  plantillas: PlantillaActividad[]
  mensajes: (Omit<MensajeSala, 'nombre' | 'personaje' | 'color'> & { salaId: string })[]
}

// Igual que la base: un dispositivo sin señales por 10 minutos libera el perfil.
const SESION_VIGENTE_MS = 10 * 60_000
const vigente = (c: Conectado) => Date.now() - new Date(c.vistoEn).getTime() < SESION_VIGENTE_MS

const id = () => nuevoId()
const haceDias = (d: number, h = 10) => {
  const f = new Date()
  f.setDate(f.getDate() - d)
  f.setHours(h, 15, 0, 0)
  // Nunca en el futuro: si hoy aún no son las `h`, lo de hoy queda una hora antes de ahora.
  return new Date(Math.min(f.getTime(), Date.now() - 3600_000)).toISOString()
}

// Claves de emojis: aparte del estado demo (que tiene versión) y creadas al
// pedirlas, igual que la base crea la de cada perfil nuevo.
const CLAVE_CLAVES = 'leer-para-todos/demo-claves'
type ClaveDemo = ClaveAlumno & { fallos: number }

function leerClaves(): Record<string, ClaveDemo> {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_CLAVES) ?? '{}') as Record<string, ClaveDemo>
  } catch {
    return {}
  }
}

function guardarClaves(claves: Record<string, ClaveDemo>) {
  try {
    localStorage.setItem(CLAVE_CLAVES, JSON.stringify(claves))
  } catch {
    // Sin almacenamiento las claves cambian al recargar.
  }
}

function claveDemo(estudianteId: string, nueva = false): ClaveDemo {
  const claves = leerClaves()
  if (nueva || !claves[estudianteId]) {
    claves[estudianteId] = { estudianteId, clave: claveAlAzar(), generadaEn: new Date().toISOString(), bloqueadaHasta: null, fallos: 0 }
    guardarClaves(claves)
  }
  return claves[estudianteId]
}

function cambiarClave(estudianteId: string, cambios: Partial<ClaveDemo>) {
  const claves = leerClaves()
  claves[estudianteId] = { ...claveDemo(estudianteId), ...cambios }
  guardarClaves(claves)
}

const sinFallos = ({ fallos: _, ...c }: ClaveDemo): ClaveAlumno => c

// Cursos que piden clave (apagado por defecto, como en la base).
const CLAVE_PIDE = 'leer-para-todos/demo-pide-clave'

function cursosConClave(): string[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_PIDE) ?? '[]') as string[]
  } catch {
    return []
  }
}

function semilla(): Estado {
  const docente: Docente = { id: 'docente-demo', nombre: 'Educadora de ejemplo', email: 'educadora@piedraazul.cl' }
  const cursos: Curso[] = [
    { id: 'kinder-a', nombre: 'Kínder A', docenteId: docente.id },
    { id: 'prekinder-a', nombre: 'Pre-Kínder A', docenteId: docente.id },
  ]
  const ninos: [string, string, string][] = [
    ['Sofía', '🦊', '#fde2c8'],
    ['Tomás', '🦖', '#d3f2e3'],
    ['Martina', '🐬', '#cfe8fb'],
    ['Benjamín', '🚒', '#f6d1d1'],
    ['Isidora', '🦄', '#e4dcf7'],
    ['Lucas', '⚽', '#fff3c4'],
  ]
  const estudiantes: Estudiante[] = ninos.map(([nombre, avatar, color], i) => ({
    id: `est-${i + 1}`,
    cursoId: 'kinder-a',
    nombre,
    avatar,
    color,
    activo: true,
    monedas: 400 + i * 150,
    personaje: personajeDesdeBase(PERSONAJES_BASE[i * 2]),
    ajustes: { ...AJUSTES_POR_DEFECTO, reducirAnimaciones: i === 2 },
  }))

  // Historial inventado para que el avance tenga algo que mostrar: partidas de
  // las actividades actuales (armadas con sus generadores reales) de las
  // últimas 6 semanas. A cada niño le cuestan algunos ítems y lo antiguo sale
  // peor que lo reciente, para que se vea la evolución.
  const ACTIVIDADES_DEMO = [
    'vocales-2', 'vocales-3', 'silabas-m-2', 'rimas-1', 'escucho-1', 'silabas-m-3', 'rimas-3',
    'largas-cortas-1', 'formo-palabras-3', 'conciencia-lexica-1', 'categorias-1', 'vocales-1', 'escucho-2', 'escribo-1',
  ]
  const dificiles: Record<string, string[]> = { 'est-1': ['P', 'PA', 'ME'], 'est-2': ['L', 'S', 'E'], 'est-3': ['E', 'MA', 'MI'], 'est-6': ['T', 'U'] }
  const resultados: ResultadoActividad[] = []
  const emociones: RegistroEmocion[] = []
  const ciclo = ['alegria', 'calma', 'alegria', 'tristeza', 'alegria', 'enojo'] as const
  estudiantes.forEach((e, n) => {
    for (let d = 0, k = 0; d < 42; d += 1 + ((n + k) % 3), k++) {
      if (d < 9) emociones.push({ id: id(), estudianteId: e.id, emocion: ciclo[(n + d) % ciclo.length], fecha: haceDias(d, 9) })
      const actividadId = ACTIVIDADES_DEMO[(n + k) % ACTIVIDADES_DEMO.length]
      const paso = planDeSala([{ juego: actividadId }])[0]
      const generadas = partidaConExigencia(paso.generar, 'intermedio')
      // Antes de las últimas 4 semanas le iba peor.
      const aciertaAlPrimero = d >= 28 ? 0.55 : 0.82
      const rondas: IntentoRonda[] = generadas.map((r) => {
        const cuesta = dificiles[e.id]?.includes(r.item.replace(/^-/, ''))
        const intentos = cuesta ? 2 + Math.floor(Math.random() * 2) : Math.random() < aciertaAlPrimero ? 1 : 2
        const opciones = r.tipo === 'elegir' || r.tipo === 'oracion' ? r.opciones.filter((o) => o.id !== r.correctaId) : []
        const otra = opciones[Math.floor(Math.random() * opciones.length)]
        return {
          item: r.item,
          intentos,
          acertada: intentos === 1,
          error: intentos > 1 && otra ? (otra.texto && !/\p{Extended_Pictographic}/u.test(otra.texto) ? otra.texto : otra.audio) : undefined,
          categoria: categoriaDe(actividadId),
          tiempoMs: 2000 + Math.floor(Math.random() * 5000),
          revelada: intentos > 2,
        }
      })
      // Como en Partida.tsx (Medio): 3, 2 o 1 estrellas y 10, 5 o 2 monedas por ronda.
      const puntos = rondas.map((r) => Math.min(r.intentos, 3) - 1)
      const promedio = puntos.reduce((s, p) => s + [3, 2, 1][p], 0) / Math.max(1, puntos.length)
      resultados.push({
        id: id(),
        estudianteId: e.id,
        actividadId,
        fecha: haceDias(d, 10),
        duracionMs: 90_000 + ((n * 17 + d * 23) % 70) * 1000,
        rondas,
        estrellas: promedio >= 2.5 ? 3 : promedio >= 1.75 ? 2 : 1,
        monedas: puntos.reduce((s, p) => s + [10, 5, 2][p], 0),
        contexto: { contenidoId: paso.contenido.id, paso: paso.numero, mecanica: generadas[0]?.tipo, practica: false, version: 1 },
      })
    }
  })
  const observaciones: Observacion[] = [
    { id: id(), estudianteId: 'est-2', texto: 'Practicar la L y la S con canciones y rimas.', fecha: haceDias(3) },
  ]
  const salas: Sala[] = [
    {
      id: 'sala-silabas',
      cursoId: 'kinder-a',
      nombre: 'Grupo Sílabas',
      tipo: 'trabajo',
      actividad: 'parque',
      siguienteSala: 'sala-patio',
      plan: pasosDeContenidos(['vocales', 'silabas-m']),
      contenidos: ['vocales', 'silabas-m'],
      juegos: [],
      asignacion: id(),
    },
    { id: 'sala-patio', cursoId: 'kinder-a', nombre: 'Patio', tipo: 'recreo', actividad: 'parque', plan: [], contenidos: [], juegos: [], asignacion: id() },
  ]
  return {
    docentes: [docente],
    cursos,
    estudiantes,
    emociones,
    resultados,
    observaciones,
    salas,
    miembros: [],
    conectados: [],
    progreso: [],
    compras: [],
    plantillas: [],
    mensajes: [],
  }
}

function leer(): Estado {
  try {
    const crudo = localStorage.getItem(CLAVE)
    if (crudo) {
      const e = JSON.parse(crudo) as Estado
      if (cerrarVencidas(e)) escribir(e)
      return e
    }
  } catch {
    // Almacenamiento bloqueado o dañado: se vuelve a la semilla.
  }
  const inicial = semilla()
  escribir(inicial)
  return inicial
}

// Como en la base: las salas cuyo tiempo venció quedan vacías y sin límite.
// Se aplica en cada lectura. Devuelve si cambió algo.
function cerrarVencidas(e: Estado) {
  const ahora = new Date().toISOString()
  const vencidas = new Set(e.salas.filter((s) => s.cierraEn && s.cierraEn <= ahora).map((s) => s.id))
  if (vencidas.size === 0) return false
  e.miembros = e.miembros.filter((m) => !vencidas.has(m.salaId))
  e.salas = e.salas.map((s) => (vencidas.has(s.id) ? { ...s, cierraEn: undefined } : s))
  return true
}

function escribir(e: Estado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(e))
  } catch {
    // Sin almacenamiento disponible la demo sigue funcionando en memoria.
  }
}

function mutar(f: (e: Estado) => void) {
  const e = leer()
  f(e)
  escribir(e)
}

const porFecha = <T extends { fecha: string }>(a: T[]) => [...a].sort((x, y) => y.fecha.localeCompare(x.fecha))

export const repositorioDemo: Repositorio = {
  async iniciarSesion(email) {
    // Demostración: acepta cualquier credencial válida. La autenticación
    // real (RF-03) la hará Supabase Auth.
    const docente = { ...leer().docentes[0], email }
    sessionStorage.setItem(CLAVE_SESION, JSON.stringify(docente))
    return docente
  },
  async cerrarSesion() {
    sessionStorage.removeItem(CLAVE_SESION)
  },
  async esperarSesion() {
    // La sesión de la demo se lee al instante.
  },
  docenteActual() {
    try {
      const crudo = sessionStorage.getItem(CLAVE_SESION)
      return crudo ? (JSON.parse(crudo) as Docente) : null
    } catch {
      return null
    }
  },
  alCambiarSesion() {
    // La sesión de la demo no vence.
    return () => {}
  },

  async listarCursos() {
    return leer().cursos
  },
  async crearCurso(nombre) {
    const docente = repositorioDemo.docenteActual() ?? leer().docentes[0]
    const curso: Curso = { id: id(), nombre, docenteId: docente.id }
    mutar((e) => e.cursos.push(curso))
    return curso
  },
  async eliminarCurso(cursoId) {
    const ids = leer()
      .estudiantes.filter((x) => x.cursoId === cursoId)
      .map((x) => x.id)
    for (const estudianteId of ids) await repositorioDemo.eliminarEstudiante(estudianteId)
    mutar((e) => {
      const salas = new Set(e.salas.filter((s) => s.cursoId === cursoId).map((s) => s.id))
      e.salas = e.salas.filter((s) => !salas.has(s.id))
      e.miembros = e.miembros.filter((m) => !salas.has(m.salaId))
      e.cursos = e.cursos.filter((c) => c.id !== cursoId)
    })
  },
  async listarEstudiantes(cursoId) {
    return leer().estudiantes.filter((e) => e.cursoId === cursoId)
  },
  async obtenerEstudiante(estudianteId) {
    return leer().estudiantes.find((e) => e.id === estudianteId) ?? null
  },
  async guardarEstudiante(datos) {
    let guardado: Estudiante
    mutar((e) => {
      if ('id' in datos) {
        guardado = datos
        e.estudiantes = e.estudiantes.map((x) => (x.id === datos.id ? datos : x))
      } else {
        guardado = { ...datos, id: id(), monedas: 0 }
        e.estudiantes.push(guardado)
      }
    })
    return guardado!
  },

  async eliminarEstudiante(estudianteId) {
    mutar((e) => {
      e.estudiantes = e.estudiantes.filter((x) => x.id !== estudianteId)
      e.emociones = e.emociones.filter((x) => x.estudianteId !== estudianteId)
      e.resultados = e.resultados.filter((x) => x.estudianteId !== estudianteId)
      e.observaciones = e.observaciones.filter((x) => x.estudianteId !== estudianteId)
      e.miembros = e.miembros.filter((m) => m.estudianteId !== estudianteId)
      e.conectados = e.conectados.filter((c) => c.estudianteId !== estudianteId)
      e.progreso = e.progreso.filter((x) => x.estudianteId !== estudianteId)
      e.compras = e.compras.filter((x) => x.estudianteId !== estudianteId)
      e.mensajes = e.mensajes.filter((x) => x.estudianteId !== estudianteId)
    })
  },

  async registrarEmocion(estudianteId, emocion) {
    mutar((e) => e.emociones.push({ id: id(), estudianteId, emocion, fecha: new Date().toISOString() }))
  },
  async listarEmociones(estudianteId) {
    return porFecha(leer().emociones.filter((x) => x.estudianteId === estudianteId))
  },
  async ultimasEmociones(cursoId) {
    const e = leer()
    const ids = new Set(e.estudiantes.filter((x) => x.cursoId === cursoId).map((x) => x.id))
    const ultimas = new Map<string, RegistroEmocion>()
    for (const r of porFecha(e.emociones)) if (ids.has(r.estudianteId) && !ultimas.has(r.estudianteId)) ultimas.set(r.estudianteId, r)
    return [...ultimas.values()].map(({ estudianteId, emocion, fecha }) => ({ estudianteId, emocion, fecha }))
  },

  async guardarResultado(r) {
    mutar((e) => {
      if (e.resultados.some((x) => x.id === r.id)) return
      e.resultados.push(r)
      const est = e.estudiantes.find((x) => x.id === r.estudianteId)
      if (est) est.monedas += r.monedas
    })
  },
  async listarResultados({ estudianteId, cursoId, desde, sinRondas }) {
    const e = leer()
    const ids = cursoId ? new Set(e.estudiantes.filter((x) => x.cursoId === cursoId).map((x) => x.id)) : null
    const filas = porFecha(
      e.resultados.filter(
        (r) =>
          (!estudianteId || r.estudianteId === estudianteId) &&
          (!ids || ids.has(r.estudianteId)) &&
          (!desde || new Date(r.fecha) >= desde),
      ),
    )
    // Igual que la base: así la demo muestra si una pantalla necesitaba las rondas.
    return sinRondas ? filas.map((r) => ({ ...r, rondas: [] })) : filas
  },

  async agregarObservacion(estudianteId, texto) {
    mutar((e) => e.observaciones.push({ id: id(), estudianteId, texto, fecha: new Date().toISOString() }))
  },
  async listarObservaciones(estudianteId) {
    return porFecha(leer().observaciones.filter((x) => x.estudianteId === estudianteId))
  },

  async actualizarObservacion(obsId, texto) {
    mutar((e) => (e.observaciones = e.observaciones.map((o) => (o.id === obsId ? { ...o, texto } : o))))
  },
  async eliminarObservacion(obsId) {
    mutar((e) => (e.observaciones = e.observaciones.filter((o) => o.id !== obsId)))
  },

  async listarSalas(cursoId) {
    return leer().salas.filter((s) => s.cursoId === cursoId)
  },
  async crearSala(cursoId, nombre, tipo) {
    const e = leer()
    if (e.salas.some((s) => s.cursoId === cursoId && s.nombre === nombre)) throw new Error('duplicate key value')
    const sala: Sala = { id: id(), cursoId, nombre, tipo, actividad: 'parque', plan: [], contenidos: [], juegos: [], asignacion: id() }
    mutar((x) => x.salas.push(sala))
    return sala
  },
  async renombrarSala(salaId, nombre) {
    mutar((e) => (e.salas = e.salas.map((s) => (s.id === salaId ? { ...s, nombre } : s))))
  },
  async asignarPlan(salaId, plan) {
    mutar((e) => (e.salas = e.salas.map((s) => (s.id === salaId ? { ...s, plan, contenidos: contenidosDePlan(plan), asignacion: id() } : s))))
  },
  async listarPlantillas() {
    return leer().plantillas
  },
  async guardarPlantilla(datos) {
    if (leer().plantillas.some((p) => p.juegoId === datos.juegoId && p.nombre === datos.nombre)) throw new Error('duplicate key value')
    const plantilla: PlantillaActividad = { ...datos, id: id() }
    mutar((e) => e.plantillas.push(plantilla))
    return plantilla
  },
  async eliminarPlantilla(plantillaId) {
    mutar((e) => (e.plantillas = e.plantillas.filter((p) => p.id !== plantillaId)))
  },
  async cargarBanco() {
    // La demo usa las palabras incluidas en el código.
    return null
  },
  async configurarRecreo(salaId, actividad, juegos) {
    mutar((e) => (e.salas = e.salas.map((s) => (s.id === salaId ? { ...s, actividad, juegos } : s))))
  },
  async conectarSalas(salaId, destino) {
    mutar((e) => (e.salas = e.salas.map((s) => (s.id === salaId ? { ...s, siguienteSala: destino ?? undefined } : s))))
  },
  async programarCierre(salaId, minutos) {
    const cierraEn = minutos === null ? undefined : new Date(Date.now() + minutos * 60_000).toISOString()
    mutar((e) => (e.salas = e.salas.map((s) => (s.id === salaId ? { ...s, cierraEn } : s))))
  },
  async eliminarSala(salaId) {
    mutar((e) => {
      e.salas = e.salas.filter((s) => s.id !== salaId).map((s) => (s.siguienteSala === salaId ? { ...s, siguienteSala: undefined } : s))
      e.miembros = e.miembros.filter((m) => m.salaId !== salaId)
      e.progreso = e.progreso.filter((x) => x.salaId !== salaId)
      e.mensajes = e.mensajes.filter((x) => x.salaId !== salaId)
    })
  },
  async listarMiembros(cursoId) {
    const e = leer()
    const salas = new Set(e.salas.filter((s) => s.cursoId === cursoId).map((s) => s.id))
    return e.miembros.filter((m) => salas.has(m.salaId))
  },
  async conectarEstudiante(salaId, estudianteId) {
    mutar((e) => (e.miembros = [...e.miembros.filter((m) => m.estudianteId !== estudianteId), { estudianteId, salaId }]))
  },
  async desconectarEstudiante(estudianteId) {
    mutar((e) => (e.miembros = e.miembros.filter((m) => m.estudianteId !== estudianteId)))
  },
  async vaciarSala(salaId) {
    mutar((e) => (e.miembros = e.miembros.filter((m) => m.salaId !== salaId)))
  },
  async listarConectados(cursoId) {
    const e = leer()
    const ids = new Set(e.estudiantes.filter((x) => x.cursoId === cursoId).map((x) => x.id))
    return e.conectados.filter((c) => ids.has(c.estudianteId))
  },
  async cerrarDispositivo(estudianteId) {
    mutar((e) => (e.conectados = e.conectados.filter((c) => c.estudianteId !== estudianteId)))
  },
  async listarProgreso(cursoId) {
    const e = leer()
    const salas = new Set(e.salas.filter((s) => s.cursoId === cursoId).map((s) => s.id))
    return e.progreso.filter((x) => salas.has(x.salaId))
  },
  async marcarApoyado(estudianteId) {
    mutar((e) => (e.progreso = e.progreso.map((x) => (x.estudianteId === estudianteId ? { ...x, necesitaAyuda: false } : x))))
  },
  async mensajesSala(salaId) {
    return mensajesDe(leer(), salaId)
  },

  // La demo guarda todo en un solo navegador: la sesión del «dispositivo» es la
  // credencial local más una fila en `conectados` que la docente puede cerrar.
  async pideClaveCurso(cursoId) {
    return cursosConClave().includes(cursoId)
  },
  async configurarPideClave(cursoId, pedir) {
    const otros = cursosConClave().filter((c) => c !== cursoId)
    try {
      localStorage.setItem(CLAVE_PIDE, JSON.stringify(pedir ? [...otros, cursoId] : otros))
    } catch {
      // Sin almacenamiento el ajuste no se guarda.
    }
  },
  async clavesCurso(cursoId) {
    return leer()
      .estudiantes.filter((x) => x.cursoId === cursoId)
      .map((x) => sinFallos(claveDemo(x.id)))
  },
  async regenerarClave(estudianteId) {
    return sinFallos(claveDemo(estudianteId, true))
  },
  async desbloquearClave(estudianteId) {
    cambiarClave(estudianteId, { fallos: 0, bloqueadaHasta: null })
  },
  async perfilesAlumnos() {
    const e = leer()
    return e.estudiantes
      .filter((x) => x.activo)
      .sort((a, b) => a.nombre.localeCompare(b.nombre))
      .map((x) => {
        const c = e.conectados.find((c) => c.estudianteId === x.id)
        return { id: x.id, nombre: x.nombre, personaje: x.personaje, color: x.color, ocupado: !!c && vigente(c), pideClave: cursosConClave().includes(x.cursoId) }
      })
  },
  async entrarComoAlumno(estudianteId, clave) {
    const e = leer()
    const estudiante = e.estudiantes.find((x) => x.id === estudianteId && x.activo)
    if (!estudiante) throw new Error('perfil_invalido')
    // Mismas reglas que entrar_alumno en la base: sin clave solo si su curso no la pide.
    if (!clave) {
      if (cursosConClave().includes(estudiante.cursoId)) throw new Error('clave_requerida')
    } else {
      const guardada = claveDemo(estudianteId)
      if (guardada.bloqueadaHasta && new Date(guardada.bloqueadaHasta) > new Date()) throw new Error('perfil_bloqueado')
      if (guardada.clave.join() !== clave.join()) {
        const fallos = guardada.fallos + 1
        cambiarClave(estudianteId, fallos >= 3 ? { fallos: 0, bloqueadaHasta: new Date(Date.now() + 5 * 60_000).toISOString() } : { fallos })
        throw new Error('clave_incorrecta')
      }
    }
    const c = e.conectados.find((x) => x.estudianteId === estudianteId)
    if (c && vigente(c)) throw new Error('perfil_ocupado')
    const ahora = new Date().toISOString()
    mutar((x) => (x.conectados = [...x.conectados.filter((y) => y.estudianteId !== estudianteId), { estudianteId, desde: ahora, vistoEn: ahora }]))
    if (clave) cambiarClave(estudianteId, { fallos: 0, bloqueadaHasta: null })
    guardarCredencial({ estudianteId, token: 'demo' })
  },
  alumnoDelDispositivo() {
    return leerCredencial()?.estudianteId ?? null
  },
  async salirComoAlumno() {
    const c = leerCredencial()
    olvidarCredencial()
    if (c) await repositorioDemo.cerrarDispositivo(c.estudianteId)
  },
  olvidarAlumno() {
    olvidarCredencial()
  },
  async estadoAlumno() {
    const c = leerCredencial()
    if (!c) return null
    const e = leer()
    if (!e.conectados.some((x) => x.estudianteId === c.estudianteId)) return null
    mutar((x) => (x.conectados = x.conectados.map((y) => (y.estudianteId === c.estudianteId ? { ...y, vistoEn: new Date().toISOString() } : y))))
    const m = e.miembros.find((x) => x.estudianteId === c.estudianteId)
    const sala = m ? e.salas.find((s) => s.id === m.salaId) : undefined
    const p = e.progreso.find((x) => x.estudianteId === c.estudianteId)
    const vale = sala && p && p.salaId === sala.id && p.asignacion === sala.asignacion
    const estudiante = e.estudiantes.find((x) => x.id === c.estudianteId)
    if (!estudiante?.activo) return null
    return {
      estudiante,
      sala: sala
        ? {
            id: sala.id,
            nombre: sala.nombre,
            tipo: sala.tipo,
            actividad: sala.actividad,
            plan: sala.plan,
            siguienteSala: sala.siguienteSala,
            siguienteTipo: e.salas.find((s) => s.id === sala.siguienteSala)?.tipo,
            contenidos: sala.contenidos,
            juegos: sala.juegos,
            asignacion: sala.asignacion,
          }
        : null,
      progreso: vale ? { paso: p.paso, repeticiones: p.repeticiones } : { paso: 0, repeticiones: 0 },
      articulosComprados: e.compras.filter((x) => x.estudianteId === c.estudianteId).map((x) => x.articuloId),
    }
  },
  async registrarProgreso(asignacion, paso, aprobado) {
    const estudianteId = alumnoConectado()
    const e = leer()
    const m = e.miembros.find((x) => x.estudianteId === estudianteId)
    const sala = m && e.salas.find((s) => s.id === m.salaId && s.tipo === 'trabajo')
    if (!sala) throw new Error('sin_sala')
    if (sala.asignacion !== asignacion) throw new Error('plan_cambiado')
    const previo = e.progreso.find((x) => x.estudianteId === estudianteId)
    const p: ProgresoSala =
      previo && previo.salaId === sala.id && previo.asignacion === sala.asignacion
        ? { ...previo }
        : { estudianteId, salaId: sala.id, asignacion, paso: 0, repeticiones: 0, necesitaAyuda: false, actualizado: '' }
    if (p.paso === paso && p.paso < sala.plan.length) {
      if (aprobado) Object.assign(p, { paso: p.paso + 1, repeticiones: 0, necesitaAyuda: false })
      else Object.assign(p, { repeticiones: p.repeticiones + 1, necesitaAyuda: p.repeticiones + 1 >= 2 })
    }
    p.actualizado = new Date().toISOString()
    mutar((x) => (x.progreso = [...x.progreso.filter((y) => y.estudianteId !== estudianteId), p]))
    return { paso: p.paso, repeticiones: p.repeticiones }
  },
  async pasarSalaConectada() {
    const estudianteId = alumnoConectado()
    const e = leer()
    const sala = e.salas.find((s) => s.id === e.miembros.find((m) => m.estudianteId === estudianteId)?.salaId)
    if (!sala?.siguienteSala) throw new Error('sin_sala_conectada')
    const p = e.progreso.find((x) => x.estudianteId === estudianteId)
    const total = sala.plan.length
    if (!total || !p || p.salaId !== sala.id || p.asignacion !== sala.asignacion || p.paso < total) throw new Error('sin_terminar')
    await repositorioDemo.conectarEstudiante(sala.siguienteSala, estudianteId)
  },
  async comprarArticulo(articuloId) {
    const estudianteId = alumnoConectado()
    const precio = articulo(articuloId)?.precio
    if (!precio) throw new Error('articulo_invalido')
    mutar((e) => {
      const est = e.estudiantes.find((x) => x.id === estudianteId)
      if (!est) throw new Error('sin_sesion')
      if (e.compras.some((x) => x.estudianteId === estudianteId && x.articuloId === articuloId)) return
      if (est.monedas < precio) throw new Error('monedas_insuficientes')
      est.monedas -= precio
      e.compras.push({ estudianteId, articuloId })
    })
  },
  async guardarPersonaje(personaje) {
    const estudianteId = alumnoConectado()
    mutar((e) => {
      const tiene = (id: string) => !articulo(id)?.precio || e.compras.some((x) => x.estudianteId === estudianteId && x.articuloId === id)
      if (![personaje.pelo, personaje.ojos, ...Object.values(personaje.puestos)].every((id) => id && articulo(id) && tiene(id))) {
        throw new Error('personaje_invalido')
      }
      const est = e.estudiantes.find((x) => x.id === estudianteId)
      if (est) est.personaje = personaje
    })
  },
  async datosParque() {
    const estudianteId = alumnoConectado()
    const e = leer()
    const m = e.miembros.find((x) => x.estudianteId === estudianteId)
    const sala = m && e.salas.find((s) => s.id === m.salaId && s.tipo === 'recreo')
    if (!sala) return { canal: null, miembros: [] }
    const ids = e.miembros.filter((x) => x.salaId === sala.id).map((x) => x.estudianteId)
    return {
      canal: sala.id,
      miembros: e.estudiantes
        .filter((x) => ids.includes(x.id))
        .map((x) => ({ ficha: x.id, mia: x.id === estudianteId, nombre: x.nombre, color: x.color, personaje: x.personaje })),
    }
  },
  // La demo imita Presence entre pestañas del mismo navegador.
  conectarParque(canal, ficha, inicio, avisos) {
    const VENCE_MS = 3000
    const radio = new BroadcastChannel(`parque-demo/${canal}`)
    const vistos = new Map<string, PosicionParque & { visto: number }>()
    let posicion: { x: number; y: number; juego: string | null } = { ...inicio, juego: null }
    let lienzo: string | null = null
    const avisar = () =>
      avisos.alMoverse([...vistos.values()].filter((p) => Date.now() - p.visto < VENCE_MS).map(({ ficha: f, x, y, juego }) => ({ ficha: f, x, y, juego })))
    const anunciar = () => {
      vistos.set(ficha, { ficha, ...posicion, visto: Date.now() })
      radio.postMessage({ tipo: 'pos', ficha, ...posicion })
      avisar()
    }
    const mandarLienzo = () => radio.postMessage({ tipo: 'lienzo', ficha, imagen: lienzo })
    type Mensaje =
      | { tipo: 'pos'; ficha: string; x: number; y: number; juego: string | null }
      | { tipo: 'picto'; ficha: string; picto: string }
      | { tipo: 'lienzo'; ficha: string; imagen: string | null }
      | { tipo: 'pedir-lienzos' }
    radio.onmessage = ({ data }: MessageEvent<Mensaje>) => {
      if (data.tipo === 'picto') return avisos.alDecir(data.ficha, data.picto)
      if (data.tipo === 'lienzo') return avisos.alPintar?.(data.ficha, data.imagen)
      if (data.tipo === 'pedir-lienzos') return void (lienzo && mandarLienzo())
      vistos.set(data.ficha, { ficha: data.ficha, x: data.x, y: data.y, juego: data.juego, visto: Date.now() })
      avisar()
    }
    const latido = window.setInterval(anunciar, 1000)
    anunciar()
    radio.postMessage({ tipo: 'pedir-lienzos' })
    return {
      mover(x, y) {
        posicion = { ...posicion, x, y }
        anunciar()
      },
      jugar(juego) {
        posicion = { ...posicion, juego }
        anunciar()
      },
      decir(picto) {
        radio.postMessage({ tipo: 'picto', ficha, picto })
      },
      pintar(imagen) {
        lienzo = imagen
        mandarLienzo()
      },
      cerrar() {
        window.clearInterval(latido)
        radio.close()
      },
    }
  },
  async enviarMensaje(picto) {
    const estudianteId = alumnoConectado()
    const e = leer()
    const m = e.miembros.find((x) => x.estudianteId === estudianteId)
    const sala = m && e.salas.find((s) => s.id === m.salaId && s.tipo === 'recreo')
    if (!sala) throw new Error('sin_parque')
    const ultimo = e.mensajes.filter((x) => x.estudianteId === estudianteId).at(-1)
    if (ultimo && Date.now() - new Date(ultimo.enviadoEn).getTime() < 2000) return
    mutar((x) => x.mensajes.push({ id: x.mensajes.length + 1, salaId: sala.id, estudianteId, picto, enviadoEn: new Date().toISOString() }))
  },
}

function alumnoConectado() {
  const c = leerCredencial()
  if (!c) throw new Error('sin_sesion')
  return c.estudianteId
}

// Más recientes primero, como la base (máximo 40).
function mensajesDe(e: Estado, salaId: string): MensajeSala[] {
  return e.mensajes
    .filter((m) => m.salaId === salaId)
    .slice(-40)
    .reverse()
    .flatMap((m) => {
      const est = e.estudiantes.find((x) => x.id === m.estudianteId)
      return est ? [{ ...m, nombre: est.nombre, personaje: est.personaje, color: est.color }] : []
    })
}

export function reiniciarDemo() {
  escribir(semilla())
}
