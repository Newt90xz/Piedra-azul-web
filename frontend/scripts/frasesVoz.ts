// Catálogo de todo lo que la app puede decir en voz alta, para pregrabarlo con
// la voz neuronal (ver scripts/voz/README.md). Las frases se graban por trozos
// (src/lib/claveVoz.ts) y la app los encadena. Escribe scripts/voz/trozos.json
// con { clave, texto } por trozo.
//
//   node scripts/frasesVoz.ts
//
// Las actividades se arman al azar desde un banco: se generan muchas veces para
// juntar todas sus frases. Los nombres de los niños no se conocen de antemano;
// se agregan desde scripts/voz/nombres.txt (uno por línea), si existe.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ACTIVIDADES, COMO_SE_JUEGA, type Ronda } from '../src/contenido/actividades.ts'
import { ALFABETO, LETRAS as LETRAS_BANCO, fonemaDe, sonidosUnidos } from '../src/contenido/banco.ts'
import { CONTENIDOS } from '../src/contenido/contenidos.ts'
import { JUEGOS_CONFIGURABLES } from '../src/contenido/plantillas.ts'
import { COLORES, GROSORES, LETRAS } from '../src/contenido/dibujo.ts'
import { PICTOS_MENSAJE } from '../src/contenido/mensajes.ts'
import { JUEGOS_PARQUE } from '../src/contenido/parque.ts'
import { COLORES_PELO, EXPRESIONES, PIELES } from '../src/contenido/personaje.ts'
import { ARTICULOS, faltanMonedas } from '../src/contenido/tienda.ts'
import { EMOCIONES } from '../src/lib/avance.ts'
import { claveFrase, normalizarFrase, trozosFrase } from '../src/lib/claveVoz.ts'

const VECES_POR_GENERADOR = 2000
const MAX_MONEDAS = 60 // 5 rondas × (10 + 2 de racha)
const carpeta = join(dirname(fileURLToPath(import.meta.url)), 'voz')

const frases = new Set<string>()
const agregar = (...t: (string | undefined)[]) => t.forEach((x) => x && frases.add(normalizarFrase(x)))

// ---------- Actividades (actividades/Partida.tsx y actividades/rondas.tsx) ----------

function deRonda(r: Ronda) {
  agregar(r.instruccion, r.refuerzo)
  switch (r.tipo) {
    case 'elegir':
      agregar(r.pista, r.estimulo.audio, ...r.opciones.map((o) => o.audio), ...(r.estimulo.silabas ?? []).map((s) => s.toLowerCase()))
      break
    case 'construir':
      agregar(r.pista, ...r.fichas)
      break
    case 'aplausos':
      agregar(r.pista, ...r.palabra.silabas)
      break
    case 'explorar':
      agregar(r.fonema, r.ejemplo.texto)
      break
    case 'escribir':
      // Al teclear suena el fonema de cada letra (ver más abajo).
      agregar(r.pista, r.audio)
      break
    case 'globos':
      agregar(r.pista, ...r.fichas)
      break
    case 'choque':
      agregar(`${sonidosUnidos(r.consonante, r.vocal)}… ${r.consonante + r.vocal}`)
      break
  }
}

const generadores = [...ACTIVIDADES.map((a) => a.generar), ...CONTENIDOS.flatMap((c) => c.pasos.map((p) => p.generar))]
for (const generar of generadores) for (let i = 0; i < VECES_POR_GENERADOR; i++) generar().forEach(deRonda)

agregar('¡Mira! Es esta. ¡Tócala!', 'Escuchar otra vez', 'Volver a los juegos', 'Aplaudir', 'Juntar', 'Siguiente', '1', '2', '3', '4')

// «¿Cómo se juega?» antes de cada actividad, y el teclado de las de escribir.
agregar(
  '¿Cómo se juega?',
  '¡A jugar!',
  'Borrar',
  ...Object.values(COMO_SE_JUEGA),
  ...ACTIVIDADES.map((a) => a.instrucciones),
  ...CONTENIDOS.flatMap((c) => c.pasos.map((p) => p.instrucciones)),
  ...[...'ABCDEFGHIJLMNÑOPRSTUVZ'].map((l) => fonemaDe(l.toLowerCase())),
  ...LETRAS_BANCO.map((l) => l.fonema),
  // El sonido de cada letra del alfabeto: lo dice el teclado y «Escucha y toca la letra».
  ...ALFABETO.map((l) => l.fonema),
)

// Premio (Partida.tsx)
for (let n = 0; n <= MAX_MONEDAS; n++) {
  agregar(`¡Lo lograste! Ganaste ${n} monedas.`, `¡Ganaste ${n} monedas! Vamos a intentarlo otra vez.`, `¡Muy bien! Ganaste ${n} monedas.`)
}

// ---------- Sala de trabajo (paginas/aula/Secuencia.tsx) ----------

for (const c of CONTENIDOS) for (const p of c.pasos) agregar(`¡Vamos! ${p.titulo}.`, `¡Vamos otra vez! ${p.titulo}.`)
// Las configurables dicen el título de la actividad, no el de la plantilla.
for (const j of JUEGOS_CONFIGURABLES) agregar(`¡Vamos! ${j.titulo}.`, `¡Vamos otra vez! ${j.titulo}.`, j.instrucciones)
for (const j of ACTIVIDADES.filter((a) => a.juego)) agregar(j.titulo)
agregar('¡Empezar!', 'Seguir', 'Intentar otra vez', '¡Terminaste todo! Mira tus estrellas.', '¡A jugar!', '¡Elige un juego!', '¡Jugar otra vez!')

// ---------- Entrada, emoción, espera, tienda y patio ----------

agregar(
  '¿Quién eres? Toca tu foto.',
  'Ese perfil ya entró en otro computador. Pide ayuda a tu profe.',
  'Ese perfil no está disponible. Pide ayuda a tu profe.',
  'No se pudo entrar. Intenta otra vez.',
  '¡Hola!',
  '¿Cómo te sientes hoy?',
  ...Object.values(EMOCIONES).map((e) => e.texto),
  'Mientras esperas a tu profe, ¡revienta los globos!',
  'Globos',
  'Tienda',
  'Apagar la música',
  'Poner música',
  '¡La tienda! Toca algo para probártelo.',
  '¡Ya es tuyo!',
  'No se pudo cambiar. Intenta otra vez.',
  '¡Te faltan monedas!',
  'No se pudo comprar. Intenta otra vez.',
  'No, gracias',
  '¡Sí, comprar!',
  'Quitar',
  'Anteriores',
  'Siguientes',
  'Volver al parque',
  'Yo',
  'Piel',
  'Color de pelo',
  'Mi cara',
  'Lo que uso',
  'Cabeza',
  'Pelo',
  'Ojos',
  'Gorros y coronas',
  'Lentes y antifaces',
  'Ropa',
  'Poleras',
  'Trajes',
  'Zapatos',
  'Capas y alas',
  'Amigos y juguetes',
  'En la mano',
  'Mascotas',
  'Vehículos',
  'Levantar la mano',
  ...EXPRESIONES.map((x) => x.nombre),
  ...COLORES_PELO.map((c) => c.nombre),
  ...PIELES.map((_, i) => `Color de piel ${i + 1}`),
  '¡Llegaste al recreo! Toca el pasto para caminar.',
  '¡Al recreo!',
  '¡Seguimos!',
  '¡Es hora de recreo! ¡Revienta los globos!',
  ...JUEGOS_PARQUE.map((j) => j.voz),
  'Otros dibujos',
  ...PICTOS_MENSAJE.map((p) => p.voz),
  'Mi inicio',
  'Activar la voz',
  'Apagar la voz',
  'Salir',
)
for (let n = 10; n <= 300; n += 10) agregar(`¡Muy bien! ¡${n} globos!`)
const maxPrecio = Math.max(...ARTICULOS.map((a) => a.precio))
for (let n = 1; n <= maxPrecio; n++) agregar(faltanMonedas(n))
for (const a of ARTICULOS) {
  agregar(a.nombre)
  if (a.precio) agregar(`${a.nombre}, ${a.precio} monedas`)
}

// ---------- Sala de dibujo (paginas/aula/Dibujo.tsx) ----------

agregar(
  '¡La sala de dibujo! Elige un color y dibuja.',
  ...COLORES.map((c) => c.nombre),
  ...GROSORES.map((g) => g.nombre),
  'Goma',
  'Sellos',
  'Sello',
  'Repasar letras',
  'Sin letra',
  ...LETRAS.map((l) => `Letra ${l}`),
  'Sigue la letra con tu dedo.',
  'Deshacer',
  'Hoja nueva',
  '¡Hoja nueva!',
  'No, seguir dibujando',
  'Sí, hoja nueva',
)

// ---------- Nombres de los niños (opcional) ----------

const archivoNombres = join(carpeta, 'nombres.txt')
const nombres = existsSync(archivoNombres)
  ? readFileSync(archivoNombres, 'utf8')
      .split(/\r?\n/)
      .map((n) => n.trim())
      .filter(Boolean)
  : []
for (const n of nombres) {
  agregar(n, `¡Hola, ${n}!`, `${n} ya entró`, ...PICTOS_MENSAJE.map((p) => `${n} dice: ${p.voz}`))
}

// ---------- Salida ----------

const trozos = new Set([...frases].flatMap(trozosFrase))
const lista = [...trozos].sort().map((texto) => ({ clave: claveFrase(texto), texto }))
const claves = new Set(lista.map((f) => f.clave))
if (claves.size !== lista.length) throw new Error('Dos trozos dieron la misma clave: cambia el hash en src/lib/claveVoz.ts')
writeFileSync(join(carpeta, 'trozos.json'), JSON.stringify(lista, null, 1) + '\n')
console.log(`${frases.size} frases → ${lista.length} trozos (${nombres.length} nombres) → scripts/voz/trozos.json`)
console.log(`${lista.reduce((s, f) => s + f.texto.length, 0)} caracteres en total`)
