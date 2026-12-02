import { contextoAudio } from './audio.ts'

// Sonidos de la zona de música (paginas/aula/Musica.tsx), generados con Web
// Audio: sin archivos y al instante. Volumen moderado (RNF-08, bajo estímulo).
// Respetan «silenciar efectos» de la docente: quien llama no toca si está silenciado.

export type Instrumento = 'tambor' | 'xilofono' | 'maracas' | 'campana'

// Xilófono en pentatónica de do (do re mi sol la do): cualquier combinación suena bien.
export const NOTAS_XILOFONO = [
  { nombre: 'do', hz: 523.25, color: '#f2789a' },
  { nombre: 're', hz: 587.33, color: '#ff9f5a' },
  { nombre: 'mi', hz: 659.25, color: '#ffd25e' },
  { nombre: 'sol', hz: 783.99, color: '#8fd9b0' },
  { nombre: 'la', hz: 880.0, color: '#7fc2ef' },
  { nombre: 'do alto', hz: 1046.5, color: '#b79be8' },
]

const VOLUMEN = 0.35

function envolvente(ctx: AudioContext, t: number, pico: number, duracion: number) {
  const vol = ctx.createGain()
  vol.gain.setValueAtTime(0.0001, t)
  vol.gain.exponentialRampToValueAtTime(pico * VOLUMEN, t + 0.005)
  vol.gain.exponentialRampToValueAtTime(0.0001, t + duracion)
  vol.connect(ctx.destination)
  return vol
}

function ruido(ctx: AudioContext, duracion: number) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duracion), ctx.sampleRate)
  const datos = buffer.getChannelData(0)
  for (let i = 0; i < datos.length; i++) datos[i] = Math.random() * 2 - 1
  const fuente = ctx.createBufferSource()
  fuente.buffer = buffer
  return fuente
}

export function tocar(instrumento: Instrumento, hz = NOTAS_XILOFONO[0].hz) {
  try {
    const ctx = contextoAudio()
    const t = ctx.currentTime
    if (instrumento === 'tambor') {
      // Golpe grave que cae de tono, con un poco de parche.
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(150, t)
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.25)
      osc.connect(envolvente(ctx, t, 1, 0.45))
      osc.start(t)
      osc.stop(t + 0.5)
      const parche = ruido(ctx, 0.08)
      const filtro = ctx.createBiquadFilter()
      filtro.type = 'lowpass'
      filtro.frequency.value = 900
      parche.connect(filtro).connect(envolvente(ctx, t, 0.25, 0.08))
      parche.start(t)
    } else if (instrumento === 'xilofono') {
      // Tono limpio con un armónico corto: suena a madera.
      for (const [mult, pico, dur] of [
        [1, 0.8, 0.9],
        [4, 0.15, 0.12],
      ] as const) {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.value = hz * mult
        osc.connect(envolvente(ctx, t, pico, dur))
        osc.start(t)
        osc.stop(t + dur + 0.05)
      }
    } else if (instrumento === 'maracas') {
      // Dos sacudidas de ruido agudo.
      for (const dt of [0, 0.11]) {
        const sacudida = ruido(ctx, 0.09)
        const filtro = ctx.createBiquadFilter()
        filtro.type = 'highpass'
        filtro.frequency.value = 4000
        sacudida.connect(filtro).connect(envolvente(ctx, t + dt, 0.5, 0.09))
        sacudida.start(t + dt)
      }
    } else {
      // Campana: agudo y largo, con un armónico que no es entero.
      for (const [mult, pico] of [
        [1, 0.5],
        [2.76, 0.2],
      ] as const) {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.value = 1318.5 * mult
        osc.connect(envolvente(ctx, t, pico, 1.6))
        osc.start(t)
        osc.stop(t + 1.7)
      }
    }
  } catch {
    // Sin Web Audio no hay sonido; los instrumentos igual se mueven.
  }
}
