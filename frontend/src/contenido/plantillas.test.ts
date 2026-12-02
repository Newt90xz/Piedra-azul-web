import { describe, expect, it } from 'vitest'
import type { Ronda } from './actividades.ts'
import { CONSONANTES_ALFABETO, actividad, choqueDicho, silabasDe } from './actividades.ts'
import { ALFABETO, PALABRAS, aplicarBanco, fonemaDe, sonidosUnidos } from './banco.ts'
import { bloquesDePlan, categoriaDe, contenidosDePlan, nombreActividad, pasosDeContenidos, planDe, planDeBloques, planDeSala } from './contenidos.ts'
import { PLANTILLAS_SISTEMA, juegoConfigurable, letrasDe } from './plantillas.ts'

const juego = juegoConfigurable('escucha-letra')!
const elegir = (r: Ronda) => {
  if (r.tipo !== 'elegir') throw new Error('Se esperaba una ronda de elegir')
  return r
}
const sonidoDe = (id: string) => ALFABETO.find((l) => l.id === id)!.sonido

const migraciones = Object.values(import.meta.glob<string>('../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true })).join('\n')

describe('alfabeto', () => {
  it('tiene las 27 letras, una vez cada una', () => {
    expect(ALFABETO).toHaveLength(27)
    expect(new Set(ALFABETO.map((l) => l.id)).size).toBe(27)
    expect(ALFABETO.map((l) => l.grafema)).toContain('Ñ')
  })

  it('cada letra dicha sola suena larga, nunca una consonante cortada', () => {
    for (const l of ALFABETO) expect(l.fonema.length, l.grafema).toBeGreaterThanOrEqual(4)
    expect(fonemaDe('b')).toBe('beeee')
    expect(fonemaDe('d')).toBe('deeee')
    expect(fonemaDe('m')).toBe('mmmm')
  })

  it('al unir con una vocal se usa la consonante pura', () => {
    expect(sonidosUnidos('p', 'a')).toBe('paaaa')
    expect(sonidosUnidos('m', 'a')).toBe('mmmmaaaa')
    expect(choqueDicho('p', 'a')).toBe('paaaa… ¡pa!')
    expect(choqueDicho('m', 'a')).toBe('mmmm… aaaa… ¡ma!')
  })

  it('una base sin la migración de sonidos largos no devuelve el sonido cortado', () => {
    aplicarBanco({ palabras: [], letras: [{ id: 'b', fonema: 'b' }, { id: 'p', fonema: 'p' }] })
    expect(fonemaDe('b')).toBe('beeee')
    expect(fonemaDe('p')).toBe('peeee')
  })
})

describe('Escucha y toca la letra', () => {
  it('solo usa las letras elegidas', () => {
    for (let i = 0; i < 50; i++) {
      for (const r of juego.generar({ letras: ['m', 'p', 's'] }).map(elegir)) {
        expect(['m', 'p', 's']).toContain(r.correctaId)
        for (const o of r.opciones) expect(['m', 'p', 's']).toContain(o.id)
      }
    }
  })

  it('da una partida completa aunque haya pocas letras', () => {
    expect(juego.generar({ letras: ['a', 'm'] })).toHaveLength(5)
  })

  it('cada ronda incluye la correcta, sin más de 4 opciones ni repetidas', () => {
    for (let i = 0; i < 100; i++) {
      for (const r of juego.generar({ letras: ALFABETO.map((l) => l.id) }).map(elegir)) {
        const ids = r.opciones.map((o) => o.id)
        expect(ids).toContain(r.correctaId)
        expect(new Set(ids).size).toBe(ids.length)
        expect(ids.length).toBeLessThanOrEqual(4)
      }
    }
  })

  it('nunca pone juntas dos letras que suenan igual', () => {
    for (let i = 0; i < 200; i++) {
      for (const r of juego.generar({ letras: ['b', 'v', 'c', 'k', 'q', 's', 'z', 'm'] }).map(elegir)) {
        const sonidos = r.opciones.map((o) => sonidoDe(o.id))
        expect(new Set(sonidos).size).toBe(sonidos.length)
      }
    }
  })

  it('no acepta configuraciones que no se pueden jugar', () => {
    expect(juego.validar({ letras: [] })).toBeTruthy()
    expect(juego.validar({ letras: ['m'] })).toBeTruthy()
    expect(juego.validar({ letras: ['b', 'v'] })).toMatch(/suenan igual/)
    expect(juego.validar({ letras: ['b', 'v', 'a'] })).toBeNull()
  })

  it('las plantillas del sistema se pueden jugar', () => {
    for (const p of PLANTILLAS_SISTEMA) {
      expect(juegoConfigurable(p.juegoId)!.validar(p.parametros), p.nombre).toBeNull()
      if (p.juegoId === 'escucha-letra') expect(letrasDe(p.parametros).length).toBeGreaterThan(1)
      expect(juegoConfigurable(p.juegoId)!.generar(p.parametros), p.nombre).toHaveLength(5)
    }
  })

  it('aparece en los reportes con su nombre y categoría', () => {
    expect(actividad('escucha-letra')?.juego).toBeFalsy()
    expect(nombreActividad('escucha-letra')).toBe('Escucha y toca la letra')
    expect(categoriaDe('escucha-letra')).toBe('letras')
  })
})

describe('Escucha y toca la sílaba', () => {
  const silabas = juegoConfigurable('escucha-silaba')!
  const todas = { consonantes: CONSONANTES_ALFABETO, vocales: ['a', 'e', 'i', 'o', 'u'] }
  const sonidoSilaba = (id: string) => silabasDe(todas.consonantes, todas.vocales).find((s) => s.id === id)!.sonido

  it('arma las sílabas como se escriben, con sus excepciones', () => {
    const ids = silabasDe(todas.consonantes, todas.vocales).map((s) => s.id)
    expect(ids).toHaveLength(107)
    expect(new Set(ids).size).toBe(107)
    expect(ids.filter((s) => s.startsWith('q'))).toEqual(['que', 'qui'])
    expect(sonidoSilaba('ce')).toBe(sonidoSilaba('ze'))
    expect(sonidoSilaba('ca')).toBe(sonidoSilaba('ka'))
    expect(sonidoSilaba('que')).toBe(sonidoSilaba('ke'))
    expect(sonidoSilaba('ge')).toBe(sonidoSilaba('je'))
    expect(sonidoSilaba('ga')).not.toBe(sonidoSilaba('ja'))
    expect(sonidoSilaba('ba')).toBe(sonidoSilaba('va'))
  })

  it('solo usa las sílabas de lo elegido', () => {
    const permitidas = ['ma', 'mo', 'pa', 'po']
    for (let i = 0; i < 50; i++) {
      for (const r of silabas.generar({ consonantes: ['m', 'p'], vocales: ['a', 'o'] }).map(elegir)) {
        expect(r.opciones.map((o) => o.id)).toContain(r.correctaId)
        for (const o of r.opciones) expect(permitidas).toContain(o.id)
      }
    }
  })

  it('nunca pone juntas dos sílabas que suenan igual, ni más de 4', () => {
    for (let i = 0; i < 200; i++) {
      const rondas = silabas.generar(todas).map(elegir)
      expect(rondas).toHaveLength(5)
      for (const r of rondas) {
        const sonidos = r.opciones.map((o) => sonidoSilaba(o.id))
        expect(new Set(sonidos).size).toBe(sonidos.length)
        expect(sonidos.length).toBeLessThanOrEqual(4)
        expect(r.opciones.map((o) => o.id)).toContain(r.correctaId)
      }
    }
  })

  it('obliga a distinguir la consonante y la vocal', () => {
    for (let i = 0; i < 100; i++) {
      for (const r of silabas.generar({ consonantes: ['m', 'p', 'l', 's', 't'], vocales: todas.vocales }).map(elegir)) {
        const otras = r.opciones.map((o) => o.id).filter((id) => id !== r.correctaId)
        expect(otras.some((id) => id[0] === r.correctaId[0])).toBe(true)
        expect(otras.some((id) => id[1] === r.correctaId[1])).toBe(true)
      }
    }
  })

  it('la sílaba se dice alargada y separada de la frase', () => {
    for (const r of silabas.generar({ consonantes: ['m', 'p'], vocales: ['a', 'o'] }).map(elegir)) {
      const larga = r.correctaId + r.correctaId.at(-1)!.repeat(3)
      expect(r.estimulo.audio).toBe(larga)
      expect(r.instruccion).toBe(`Escucha: ${larga}. Toca la sílaba… ${larga}.`)
      for (const o of r.opciones) expect(o.audio).toBe(o.id + o.id.at(-1)!.repeat(3))
    }
  })

  it('la pista nunca nombra una letra', () => {
    for (const r of silabas.generar({ consonantes: ['h', 'w'], vocales: todas.vocales }).map(elegir)) expect(r.pista).not.toMatch(/hache|doble/)
  })

  it('no acepta configuraciones que no se pueden jugar', () => {
    expect(silabas.validar({ consonantes: [], vocales: ['a'] })).toBeTruthy()
    expect(silabas.validar({ consonantes: ['m'], vocales: [] })).toBeTruthy()
    expect(silabas.validar({ consonantes: ['m'], vocales: ['a'] })).toBeTruthy()
    expect(silabas.validar({ consonantes: ['q'], vocales: ['a', 'o'] })).toBeTruthy()
    expect(silabas.validar({ consonantes: ['b', 'v'], vocales: ['a'] })).toMatch(/suenan igual/)
    expect(silabas.validar({ consonantes: ['m'], vocales: ['a', 'o'] })).toBeNull()
  })

  it('aparece en los reportes como sílabas', () => {
    expect(nombreActividad('escucha-silaba')).toBe('Escucha y toca la sílaba')
    expect(categoriaDe('escucha-silaba')).toBe('silabas')
    expect(silabas.resumen({ consonantes: ['m', 'p'], vocales: ['a', 'o'] })).toBe('M, P con A, O')
  })
})

describe('plan por pasos', () => {
  const conLetras = { juego: 'escucha-letra', parametros: { letras: ['m', 'p'] }, titulo: 'Mis letras' }

  it('los contenidos existentes siguen igual que antes', () => {
    const viejo = planDe(['vocales', 'silabas-m'])
    const nuevo = planDeSala(pasosDeContenidos(['vocales', 'silabas-m']))
    expect(nuevo.map((p) => p.actividadId)).toEqual(viejo.map((p) => p.actividadId))
    expect(nuevo.map((p) => p.actividadId).slice(0, 3)).toEqual(['vocales-1', 'vocales-2', 'vocales-3'])
  })

  it('mezcla contenidos y actividades configurables en orden', () => {
    const plan = planDeSala([...pasosDeContenidos(['vocales']), conLetras])
    expect(plan.map((p) => p.actividadId)).toEqual(['vocales-1', 'vocales-2', 'vocales-3', 'escucha-letra'])
    expect(plan[3].contenido.titulo).toBe('Mis letras')
    expect(plan[3].parametros).toEqual({ letras: ['m', 'p'] })
  })

  it('cada paso tiene su clave aunque se repita la actividad', () => {
    const plan = planDeSala([conLetras, conLetras])
    expect(new Set(plan.map((p) => p.clave)).size).toBe(2)
    expect(plan[0].contenido.id).not.toBe(plan[1].contenido.id)
  })

  it('se puede editar por bloques sin perder nada', () => {
    const pasos = [...pasosDeContenidos(['silabas-m']), conLetras, ...pasosDeContenidos(['vocales'])]
    const bloques = bloquesDePlan(pasos)
    expect(bloques).toHaveLength(3)
    expect(planDeBloques(bloques)).toEqual(pasos)
    expect(contenidosDePlan(pasos)).toEqual(['silabas-m', 'vocales'])
  })
})

describe('banco de la base', () => {
  it('la semilla incluye todo el banco del código', () => {
    for (const w of PALABRAS) expect(migraciones, w.id).toContain(`('${w.id}', '${w.texto}',`)
    for (const l of ALFABETO) expect(migraciones, l.id).toContain(`('${l.id}', '${l.grafema}', '${l.fonema}', '${l.sonido}',`)
  })

  it('agrega palabras nuevas, cambia las existentes e ignora lo inválido', () => {
    const pato = PALABRAS.find((w) => w.id === 'pato')!
    const copia = { ...pato, imagen: { ...pato.imagen } }
    const antes = PALABRAS.length
    aplicarBanco({
      palabras: [
        { id: 'prueba', texto: 'prueba', silabas: ['prue', 'ba'], emoji: '🧪' },
        { id: 'pato', texto: 'pato', silabas: ['pa', 'to'], emoji: '🦆', fotoUrl: 'https://x/pato.jpg' },
        { id: 'mala', texto: 'mala', silabas: [], emoji: '❌' },
      ],
      letras: [{ id: 'm', fonema: 'mmmmm' }, { id: 'no-existe', fonema: 'x' }],
    })
    expect(PALABRAS).toHaveLength(antes + 1)
    expect(PALABRAS.find((w) => w.id === 'prueba')?.silabas).toEqual(['prue', 'ba'])
    expect(PALABRAS.find((w) => w.id === 'pato')?.imagen.fotoUrl).toBe('https://x/pato.jpg')
    expect(PALABRAS.some((w) => w.id === 'mala')).toBe(false)
    expect(ALFABETO.find((l) => l.id === 'm')?.fonema).toBe('mmmmm')
    // Se deja el banco como estaba para las demás pruebas.
    PALABRAS.splice(PALABRAS.findIndex((w) => w.id === 'prueba'), 1)
    Object.assign(PALABRAS.find((w) => w.id === 'pato')!, copia)
    aplicarBanco({ palabras: [], letras: [{ id: 'm', fonema: 'mmmm' }] })
  })
})
